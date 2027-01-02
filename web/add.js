// The "Add song" screen: paste chords, or fill the box from an Ultimate Guitar link, then check and save.
// The same screen edits a library song: its title, chords, words, original key and section order.
// Uses the helpers in index.html, which must be loaded first.

const LINK=/https:\/\/tabs\.ultimate-guitar\.com\/\S+/;
const SAVED=/\.(?:mhtml|mht|html?)$/i; // a web page saved from a browser
const HEADING=/^((?:pre-?chorus|chorus|verse|bridge|intro|outro|interlude|refrain|tag|ending|instrumental|vers|koor|refrein|brug)\b[^a-z]{0,12}):?$/i;

// A blank line between stanzas is stored as a line with no words and no chords.
const isBreak=r=>r.sec===undefined&&!r.l&&!r.c.length;
const tidy=raw=>raw.replace(/[^\t\n]*\t/g,m=>m.slice(0,-1).padEnd(Math.floor((m.length-1)/8+1)*8))
 .replace(/♯/g,'#').replace(/♭/g,'b').replace(/\s+$/,'');

// Reads typed or pasted lines (chords on the line above the words) into rows, one line at a time.
// known: chord lines of the song being edited, as written out, with the chords they came from.
function rowReader(known=new Map()){
 const rows=[];let pending=null,gap=false,alone=false; // alone: the last row is chords without words
 const push=r=>{rows.push(r);alone=r.sec===undefined&&!r.l&&r.c.length>0};
 const flush=()=>{if(pending){push({l:'',c:pending});pending=null}};
 // a blank line was passed: keep it, unless a heading does its job or it only ends a line of chords
 const space=words=>{
  if(gap&&rows.length&&rows[rows.length-1].sec===undefined&&!(words&&alone))push({l:'',c:[]});
  gap=false;
 };
 const reader={
  rows,key:'',
  waiting:()=>!!pending,
  line(raw){
   const line=tidy(raw),t=line.trim();
   if(!t){flush();gap=true;return}
   if(/^[eEBGDA]?\s*\|[-\d|hpbrx\/\\~ ]*$/.test(t))return; // guitar tab, not chords or words
   const k=t.match(/^Key\s*:\s*([A-G][#b]?)/i);
   if(k){reader.key||=k[1];return}
   const head=t.match(/^\[([^\[\]]{1,80})\]$/)||t.match(HEADING);
   if(head){flush();gap=false;push({sec:head[1]});return}
   if(known.has(line)){flush();space();pending=known.get(line);return}
   // repeat marks and "no chord" would otherwise make a chord line look like words
   const marks=[];
   const bare=line.replace(/\(?\b(?:x\d+|\d+x|N\.?C\.?)(?!\w)\)?/g,(m,i)=>{marks.push([i,m]);return ' '.repeat(m.length)});
   const found=chordTokens({t:bare,xs:[...bare].map((c,i)=>i)});
   if(found){
    flush();space();if(found.label)push({sec:found.label});
    pending=[...found.tk.map(c=>[c.x,c.s]),...marks].sort((a,b)=>a[0]-b[0]); // in pasted text the column is the position
    return;
   }
   if(!pending)space(true);
   push({l:line,c:pending||[]});pending=null;
  },
  // a row of the edited song whose lines were not touched goes in exactly as it was
  keep(r){
   flush();
   if(r.sec!==undefined)gap=false;else space(!r.c.length);
   push(r);
  },
  end:()=>{flush();return rows}
 };
 return reader;
}
const hasChords=rows=>rows.some(r=>r.c&&r.c.some(c=>CH.test(c[1])));

// Turns typed or pasted text into a song.
// capo: the chords are written as shapes to be played with a capo on that fret.
function textSong(title,text,key,capo){
 const reader=rowReader();
 for(const raw of text.replace(/\r/g,'').split('\n'))reader.line(raw);
 const rows=reader.end();
 if(!hasChords(rows))return null;
 const written=key||reader.key||rows.flatMap(r=>r.c||[]).map(c=>c[1]).find(c=>CH.test(c)).match(CH)[1];
 // the library stores sounding chords, so a capo song is moved up and remembers its capo
 const sounds=(num(written)+capo)%12;
 if(capo)for(const r of rows)if(r.c)r.c=r.c.map(([i,c])=>[i,chord(c,capo,sounds,0)]);
 return {title,key:KEYS[sounds],rows,shift:0,capo,level:0};
}

// The lines one row is written out as: a heading, a blank line, or chords above words.
function rowLines(r){
 if(r.sec!==undefined)return[`[${r.sec.replace(/\[/g,'(').replace(/\]/g,')')}]`];
 if(isBreak(r))return[''];
 let line='';
 for(const [i,c] of r.c)line=line.padEnd(Math.max(i,line?line.length+1:0))+c;
 return [line,r.l.replace(/\s+$/,'')].filter(x=>x);
}
// A song's rows written out again, each line with the row it came from (-1 for added spacing).
function songLines(rows){
 const out=[];let alone=false; // the row above was chords without words
 const blank=()=>{if(out.length&&out[out.length-1].text)out.push({text:'',row:-1})};
 rows.forEach((r,row)=>{
  const words=r.sec===undefined&&!!r.l&&!r.c.length;
  if(r.sec!==undefined||words&&alone)blank(); // or the chords above would be read as this line's
  for(const text of rowLines(r))out.push({text,row});
  alone=r.sec===undefined&&!r.l&&r.c.length>0;
 });
 return out;
}
// A library song written out again as pasted text, the reverse of textSong.
const songText=song=>songLines(song.rows).map(x=>x.text).join('\n');

// For each line of a, the line of b it survives as (longest common subsequence), or -1.
function matchLines(a,b){
 const n=a.length,m=b.length,len=Array.from({length:n+1},()=>new Array(m+1).fill(0)),at=new Array(n).fill(-1);
 for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)len[i][j]=a[i]===b[j]?len[i+1][j+1]+1:Math.max(len[i+1][j],len[i][j+1]);
 for(let i=0,j=0;i<n&&j<m;){
  if(a[i]===b[j])at[i++]=j++;
  else if(len[i+1][j]>=len[i][j+1])i++;
  else j++;
 }
 return at;
}
// The rows of an edited song. Only the lines that changed are read again, so chord positions,
// repeat marks and anything else the text cannot show exactly are kept everywhere else.
function editRows(rows,text){
 const was=songLines(rows),now=text.replace(/\r/g,'').split('\n').map(tidy);
 const at=matchLines(was.map(x=>tidy(x.text)),now);
 const spans=new Map(),known=new Map();
 was.forEach((x,i)=>{if(x.row>=0){if(!spans.has(x.row))spans.set(x.row,[]);spans.get(x.row).push(i)}});
 const whole=new Map(); // new line number to the untouched row that starts there
 for(const [row,lines] of spans){
  const r=rows[row];
  if(r.sec===undefined&&r.c.length){const line=tidy(rowLines(r)[0]);if(!known.has(line))known.set(line,r.c)}
  if(!isBreak(r)&&lines.every((i,k)=>at[i]>=0&&at[i]===at[lines[0]]+k))whole.set(at[lines[0]],{r,size:lines.length});
 }
 const reader=rowReader(known);
 for(let j=0;j<now.length;j++){
  const same=whole.get(j);
  // words with no chords of their own take the ones just typed above them
  if(same&&!(reader.waiting()&&same.r.sec===undefined&&!same.r.c.length)){reader.keep(same.r);j+=same.size-1}
  else reader.line(now[j]);
 }
 return reader.end();
}

// The song held in an Ultimate Guitar page. The page is only read as data, never run.
function pageSong(html){
 const store=new DOMParser().parseFromString(html,'text/html').querySelector('.js-store');
 const data=JSON.parse(store.getAttribute('data-content')).store.page.data;
 const text=data.tab_view.wiki_tab.content.replace(/\[\/?(?:ch|tab)\]/g,'').replace(/\r/g,'');
 const artist=data.tab.artist_name,key=(data.tab_view.meta?.tonality||data.tab.tonality_name||'').match(/^[A-G][#b]?/)?.[0];
 const capo=int(data.tab_view.meta?.capo,9);
 return {title:data.tab.song_name+(artist?` (${artist})`:''),text,capo,
  // with a capo, the page's key is that of the shapes as written, which is what the box wants
  key:key&&num(key)>=0?KEYS[num(key)]:''};
}

// A Worship Together song page saved from a browser (that site refuses the app, so Get cannot be
// used). Chrome saves one as MHTML: the page is its first HTML part. Only ever read as data.
function savedPage(file){
 const edge=file.match(/boundary="([^"]+)"/)?.[1];
 if(!edge||!/^Content-Type:\s*multipart/mi.test(file.slice(0,2000)))return file; // plain HTML
 for(const part of file.split('--'+edge)){
  const end=part.search(/\r?\n\r?\n/),head=part.slice(0,end),body=part.slice(end).trim();
  if(end<0||!/Content-Type:\s*text\/html/i.test(head))continue;
  if(!/quoted-printable/i.test(head))return body;
  const bytes=body.replace(/=\r?\n/g,'').replace(/=([0-9A-F]{2})/gi,(m,h)=>String.fromCharCode(parseInt(h,16)));
  return new TextDecoder().decode(Uint8Array.from(bytes,c=>c.charCodeAt(0)));
 }
 return '';
}
// The song on such a page, as pasted text. Each line of the chart is a row of chord and word pairs.
// null when the page has no chart.
function siteSong(file){
 const page=new DOMParser().parseFromString(savedPage(file),'text/html'),chart=page.getElementById('chordPro'),out=[];
 for(const line of chart?.querySelectorAll('.chord-pro-line')||[]){
  let chords='',words='';
  for(const part of line.querySelectorAll('.chord-pro-segment')){
   const c=(part.querySelector('[data-original-chord]')?.dataset.originalChord||'').trim();
   if(c){
    if(chords&&words.length<=chords.length)words=words.padEnd(chords.length+1); // keep two chords apart
    chords=chords.padEnd(words.length)+c;
   }
   words+=(part.querySelector('.chord-pro-lyric')?.textContent||'').replace(/\s/g,' ');
  }
  words=words.trimEnd();
  if(!chords&&HEADING.test(words.trim()))out.push('',`[${words.trim()}]`);
  else{if(chords)out.push(chords);if(words)out.push(words)}
 }
 if(!out.length)return null;
 const key=(chart.dataset.originalKey||'').match(/^[A-G][#b]?/)?.[0];
 const title=(page.querySelector('h1')?.textContent||'').replace(/\s+/g,' ').trim();
 return {title,text:out.join('\n').trim(),key:key&&num(key)>=0?KEYS[num(key)]:'',capo:0};
}
function fillSong(s){
 $('newTitle').value=s.title;$('newText').value=s.text;$('newKey').value=s.key;$('newCapo').value=s.capo;
 preview();note('Check the preview, then save.');
}

let fetched; // waiting for the Android app to hand back a page
function pageFetched(html){if(fetched){fetched(html);fetched=null}}
async function fetchPage(url){
 const html=await new Promise(done=>{fetched=done;Android.fetchPage(url)}); // a WebView page may not read other sites
 if(html===null)throw new Error('not fetched');
 return html;
}

let editing=null,loaded=''; // the library song being edited, and base written out as text
let base=null; // its rows, including any reordering not yet saved
let opening=''; // the fields as first shown, to tell whether closing would lose anything
let past=[],openBlock=-1; // Order view: earlier orders for Undo, and the section that is open
let picked=false; // the key was chosen by hand
let opened=0; // counts openings, so a slow link or photo cannot fill in a later one

const editedRows=()=>$('newText').value===loaded?base:editRows(base,$('newText').value);
function draft(){
 const title=$('newTitle').value.trim(),text=$('newText').value;
 if(!editing)return textSong(title,text,$('newKey').value,+$('newCapo').value);
 const rows=editedRows();
 if(rows!==base&&!hasChords(rows))return null;
 return {title,key:$('newKey').value,rows,capo:0};
}
function preview(){
 const box=$('newPreview'),song=draft(),title=$('newTitle').value.trim();
 box.textContent='';box.hidden=!song;
 if(song){drawSong({...song,title:title||'(no title yet)'},{shift:0,capo:song.capo,level:0},box);fit(box)}
 const same=title?songs[sameTitle(title)]:undefined,taken=!!editing&&!!same&&same.id!==editing.id;
 $('saveSong').disabled=!song||!title||taken||badBpm();
 $('saveLabel').textContent=editing?'Save changes':same?'Replace song in library':'Save song';
 // say why Save is greyed out, but not before anything has been typed
 $('saveWhy').textContent=!(editing||title||$('newText').value.trim())?''
  :!title?'Enter a title.':!song?'Add at least one chord line.':taken?'Another song already has that title.':badBpm()?`BPM must be from ${BPM_LOW} to ${BPM_HIGH}, or empty.`:'';
}
const badBpm=()=>!$('newBpm').validity.valid||!!$('newBpm').value&&!goodBpm(+$('newBpm').value);
const note=t=>$('addNote').textContent=t;

const fields=()=>JSON.stringify([$('newTitle').value,$('newText').value,$('newKey').value,$('newCapo').value,$('newBpm').value,$('newSig').value]);
const unsaved=()=>fields()!==opening||!!editing&&JSON.stringify(base)!==JSON.stringify(editing.rows);
// Cancel, Escape and the Android back button: changes are only thrown away on a second tap
function closeAdd(){
 if(!unsaved()){$('addDlg').close();return}
 sure($('cancelAdd'),()=>$('addDlg').close(),'Discard changes?');
}

// Sections, as the Order view moves them: each starts at a heading or after a blank line.
function blocksOf(rows){
 const out=[];let open=null;
 for(const r of rows){
  if(r.sec!==undefined)out.push(open={sec:r.sec,rows:[]});
  else if(isBreak(r))open=null;
  else{if(!open)out.push(open={rows:[]});open.rows.push(r)}
 }
 return out;
}
const rowsOf=blocks=>blocks.flatMap((b,i)=>[...(b.sec!==undefined?[{sec:b.sec}]:i?[{l:'',c:[]}]:[]),...b.rows]);
const blockName=b=>b.sec!==undefined?b.sec:'No heading';
const blockStart=b=>{const r=b.rows.find(r=>r.l.trim())||b.rows[0];return r?r.l.trim()||r.c.map(c=>c[1]).join(' '):'(heading only)'};

function setBase(rows){
 base=rows;loaded=$('newText').value=songText({rows});
 $('undoOrder').disabled=!past.length;
 preview();
}
// every button reads the sections afresh, so a name typed just before the tap is not lost
function arrange(f){
 const blocks=blocksOf(base);f(blocks);
 past.push(base);setBase(rowsOf(blocks));drawOrder();
}
function drawOrder(){
 const box=$('blocks'),blocks=blocksOf(base);box.textContent='';
 blocks.forEach((b,i)=>{
  const card=el('div','block',box),top=el('div','top',card);
  const head=btn(top,'',()=>{openBlock=openBlock===i?-1:i;drawOrder()},'section');
  head.setAttribute('aria-expanded',openBlock===i);
  const title=el('b','',head,blockName(b));el('small','',head,blockStart(b));
  const label=(name=blockName(b))=>[...top.children].slice(1).forEach((x,j)=>x.setAttribute('aria-label',`Move ${name} ${j?'down':'up'}`));
  const move=by=>arrange(all=>{const j=i+by;[all[i],all[j]]=[all[j],all[i]];openBlock=openBlock===i?j:-1});
  iconBtn(top,'up',()=>move(-1)).disabled=!i;
  iconBtn(top,'down',()=>move(1)).disabled=i===blocks.length-1;
  label();
  if(openBlock!==i)return;
  const name=el('input','',card);name.value=b.sec||'';name.maxLength=80;
  name.placeholder='Section name';name.setAttribute('aria-label','Section name');
  const rename=value=>{
   const sec=value.replace(/\[/g,'(').replace(/\]/g,')').trim();
   if(sec===(blocksOf(base)[i].sec||''))return;
   const all=blocksOf(base);
   if(sec)all[i].sec=sec;else delete all[i].sec;
   past.push(base);setBase(rowsOf(all));
   if(!sec&&!all[i].rows.length){openBlock=-1;drawOrder()}else{title.textContent=blockName(all[i]);label(title.textContent)}
  };
  name.onchange=()=>rename(name.value);
  const names=el('div','acts',card);
  for(const n of ['Verse','Chorus','Bridge','Intro','Outro'])btn(names,n,()=>{name.value=n;rename(n)});
  const acts=el('div','acts',card);
  btn(acts,'Repeat this section',()=>arrange(all=>{all.splice(i+1,0,{...all[i],rows:[...all[i].rows]});openBlock=-1}));
  btn(acts,'Remove section',()=>arrange(all=>{all.splice(i,1);openBlock=-1}));
  if(b.rows.length>1){
   el('p','',card,'To split it, tap the first line of the new section:');
   b.rows.forEach((r,j)=>{
    const line=btn(card,r.l.trim()||r.c.map(c=>c[1]).join(' '),()=>arrange(all=>{
     all.splice(i+1,0,{rows:all[i].rows.splice(j)});openBlock=i+1;
    }),'line');
    line.disabled=!j;
   });
  }
 });
}
$('undoOrder').onclick=()=>{if(past.length){openBlock=-1;setBase(past.pop());drawOrder()}};

// which part of the screen shows: the words, the section order or (on narrow screens) the preview
function showPane(pane){
 if(pane==='order'&&$('newText').value!==loaded){
  const rows=editedRows();
  if(!hasChords(rows))return; // the footer says what is missing
  past=[];setBase(rows);
 }
 $('addDlg').dataset.pane=pane;
 for(const b of $('panes').children)b.setAttribute('aria-pressed',b.dataset.pane===pane);
 if(pane==='order'){openBlock=-1;drawOrder()}
 preview(); // chords can only be spaced while the preview is showing
}
for(const b of $('panes').children)b.onclick=()=>showPane(b.dataset.pane);
const wide=matchMedia('(min-width:900px)');
addEventListener('resize',()=>{
 if(!$('addDlg').open)return;
 // a wide screen shows the preview beside the words, so it is not a view of its own there
 if(wide.matches&&$('addDlg').dataset.pane==='preview')showPane('text');else preview();
});

// song: the library song to edit, or nothing to add one
function openSong(song){
 editing=song||null;picked=false;opened++;past=[];
 const dlg=$('addDlg'),heading=song?'Edit song':'Add song';
 for(const e of dlg.querySelectorAll('.addOnly'))e.hidden=!!song;
 dlg.setAttribute('aria-label',heading);$('addHeading').textContent=heading;
 dlg.classList.toggle('adding',!song);
 $('panes').querySelector('[data-pane=order]').hidden=!song;
 [...$('newKey').options].forEach((o,i)=>{if(i)o.text=(song?'Original key: ':'Written in ')+KEYS[i-1];else o.disabled=!!song});
 $('link').value='';$('getLink').disabled=false;$('newCapo').value=0;
 $('newBpm').value=song?.bpm||'';
 $('newSig').value=song?.sig||'4/4';
 $('newTitle').value=song?song.title:'';$('newText').value=song?songText(song):'';
 $('newKey').value=song?KEYS[num(song.key)]:'';
 base=song?song.rows:null;loaded=$('newText').value;opening=fields();
 $('undoOrder').disabled=true;
 const cancel=$('cancelAdd');delete cancel.dataset.was;cancel.textContent='Cancel';cancel.classList.remove('confirm');
 let say='';
 if(song){
  const o=view().opt,key=KEYS[num(song.key)];
  if(o.shift||o.capo||o.level)say=`These are the original chords, in ${key}, not the key, capo or simple chords you have on screen. `;
  say+='Chords stay in their column, so check them after changing words. Original key only renames the key; the chords stay as they are.';
 }
 note(say);
 dlg.showModal();
 showPane('text'); // after showModal, so the preview has a size to lay chords out in
 $('newText').scrollTop=0;$('paneText').scrollTop=0;
 dlg.focus(); // not the title, which would bring up the keyboard
}
$('addSong').onclick=()=>$('addPickDlg').showModal();
$('pickAdd').onclick=()=>{$('addPickDlg').close();openSong()};
$('editSong').onclick=()=>{const v=view();if(v&&!following())openSong(v.song)};
$('cancelPick').onclick=()=>$('addPickDlg').close();
$('cancelAdd').onclick=closeAdd;
$('addDlg').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeAdd()}});
for(const id of ['newTitle','newCapo','newBpm'])$(id).oninput=preview;
$('newText').oninput=()=>{past=[];$('undoOrder').disabled=true;preview()};
$('newKey').oninput=()=>{picked=true;preview()};
$('getLink').onclick=async()=>{
 if(/worshiptogether\.com/i.test($('link').value)){
  note('Worship Together links cannot be fetched. Open the song in Chrome, use ⋮ and then Download, and add the saved page with Add, then Import files.');return;
 }
 const url=$('link').value.match(LINK)?.[0];
 if(!url){note('Paste a link that starts with https://tabs.ultimate-guitar.com/');return}
 $('getLink').disabled=true;note('Getting the song…');
 const asked=opened;
 try{
  const s=pageSong(await fetchPage(url));
  if(asked!==opened)return;
  fillSong(s);
 }catch(e){console.error(e);if(asked!==opened)return;note('Could not get that song. Check the internet connection and the link, or copy the chords from the page and paste them below.')}
 $('getLink').disabled=false;
};
// Saves over the song being edited. Its id and its key, capo and speed settings stay, here and in sets.
function saveEdit({title,key,rows}){
 const song=byId(editing.id),was=song.title.trim().toLowerCase(),now=title.toLowerCase();
 const bpm=+$('newBpm').value;
 if(bpm!==(song.bpm||0))Object.assign(song,{bpm,bpmAt:Date.now()});
 const sig=$('newSig').value;
 if(sig!==(song.sig||'4/4'))Object.assign(song,{sig,sigAt:Date.now()});
 if(num(key)!==num(song.key))song.keyAt=Date.now();
 Object.assign(song,{title,key,rows});
 if(was!==now&&mine[was]){mine[now]=mine[was];delete mine[was]} // session settings go by title
 $('addDlg').close();save();render();
 toast(`Saved “${title}”.`);
}
$('saveSong').onclick=()=>{
 const song=draft();if(!song||!song.title)return;
 if(editing){saveEdit(song);return}
 if(picked&&$('newKey').value)song.keyAt=Date.now();
 if($('newBpm').value)Object.assign(song,{bpm:+$('newBpm').value,bpmAt:Date.now()});
 if($('newSig').value!=='4/4')Object.assign(song,{sig:$('newSig').value,sigAt:Date.now()});
 const added=storeSong(song);
 $('addDlg').close();
 tab='songs';detail=true;$('search').value='';save();render();
 toast(added?`Saved “${song.title}” to the library.`:`Updated “${song.title}”.`);
};
$('newSig').append(...Object.keys(SIGS).map(s=>new Option(s+' time',s)));
$('newKey').append(new Option('Key: automatic',''),...KEYS.map(k=>new Option('Written in '+k,k)));
$('newCapo').append(...[...Array(10).keys()].map(i=>new Option(i?'Capo '+i:'No capo',i)));
