// The "Add song" screen: paste chords, or fill the box from an Ultimate Guitar link, then check and save.
// The same screen edits a library song: its title, chords, words and original key.
// Uses the helpers in index.html, which must be loaded first.

const LINK=/https:\/\/tabs\.ultimate-guitar\.com\/\S+/;

// Turns typed or pasted text (chords on the line above the words) into a song.
// capo: the chords are written as shapes to be played with a capo on that fret.
function textSong(title,text,key,capo){
 const rows=[];let pending=null,written=key;
 const flush=()=>{if(pending){rows.push({l:'',c:pending});pending=null}};
 for(const raw of text.replace(/\r/g,'').split('\n')){
  const line=raw.replace(/[^\t\n]*\t/g,m=>m.slice(0,-1).padEnd(Math.floor((m.length-1)/8+1)*8))
   .replace(/♯/g,'#').replace(/♭/g,'b').replace(/\s+$/,'');
  const t=line.trim();
  if(!t){flush();continue}
  if(/^[eEBGDA]?\s*\|[-\d|hpbrx\/\\~ ]*$/.test(t))continue; // guitar tab, not chords or words
  const k=t.match(/^Key\s*:\s*([A-G][#b]?)/i);
  if(k){written||=k[1];continue}
  const head=t.match(/^\[([^\[\]]{1,80})\]$/)||t.match(/^((?:pre-?chorus|chorus|verse|bridge|intro|outro|interlude|refrain|tag|ending|instrumental)\b[^a-z]{0,12}):?$/i);
  if(head){flush();rows.push({sec:head[1]});continue}
  // repeat marks and "no chord" would otherwise make a chord line look like words
  const bare=line.replace(/\(?\b(?:x\d+|\d+x|N\.?C\.?)(?!\w)\)?/g,m=>' '.repeat(m.length));
  const found=chordTokens({t:bare,xs:[...bare].map((c,i)=>i)});
  if(found){
   flush();if(found.label)rows.push({sec:found.label});
   pending=found.tk.map(c=>[c.x,c.s]); // in pasted text the column is the position
  }else{rows.push({l:line,c:pending||[]});pending=null}
 }
 flush();
 const chords=rows.flatMap(r=>r.c||[]).map(c=>c[1]).filter(c=>CH.test(c));
 if(!chords.length)return null;
 written||=chords[0].match(CH)[1];
 // the library stores sounding chords, so a capo song is moved up and remembers its capo
 const sounds=(num(written)+capo)%12;
 if(capo)for(const r of rows)if(r.c)r.c=r.c.map(([i,c])=>[i,chord(c,capo,sounds,0)]);
 return {title,key:KEYS[sounds],rows,shift:0,capo,level:0};
}

// A library song written out again as pasted text, the reverse of textSong.
function songText(song){
 const out=[];let alone=false; // the row above was chords without words
 for(const r of song.rows){
  if(r.sec!==undefined){if(out.length)out.push('');out.push(`[${r.sec.replace(/\[/g,'(').replace(/\]/g,')')}]`);alone=false;continue}
  if(alone)out.push(''); // or the chords above would be read as this line's
  let line='';
  for(const [i,c] of r.c)line=line.padEnd(Math.max(i,line?line.length+1:0))+c;
  if(line)out.push(line);
  if(r.l)out.push(r.l);
  alone=!r.l;
 }
 return out.join('\n');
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

let fetched; // waiting for the Android app to hand back a page
function pageFetched(html){if(fetched){fetched(html);fetched=null}}
async function fetchPage(url){
 const html=await new Promise(done=>{fetched=done;Android.fetchPage(url)}); // a WebView page may not read other sites
 if(html===null)throw new Error('not fetched');
 return html;
}

let editing=null,loaded=''; // the library song being edited, and its text as first shown
let picked=false; // the key was chosen by hand
let opened=0; // counts openings, so a slow link or photo cannot fill in a later one
function draft(){
 const title=$('newTitle').value.trim(),text=$('newText').value;
 // untouched text keeps the song's rows exactly: writing them out and reading them back may shift a chord
 if(editing&&text===loaded)return {title,key:$('newKey').value,rows:editing.rows,capo:0};
 return textSong(title,text,$('newKey').value,+$('newCapo').value);
}
function preview(){
 const box=$('newPreview'),song=draft(),title=$('newTitle').value.trim();
 box.textContent='';box.hidden=!song;
 if(song){drawSong({...song,title:title||'(no title yet)'},{shift:0,capo:song.capo,level:0},box);fit(box)}
 const same=title?songs[sameTitle(title)]:undefined,taken=!!editing&&!!same&&same.id!==editing.id;
 $('saveSong').disabled=!song||!title||taken;
 $('saveLabel').textContent=editing?'Save changes':same?'Replace song in library':'Save song';
 if(editing)note(taken?'Another song already has that title.':'Original key names the key of the chords below, without a capo. Changing it leaves the chords as they are.');
}
const note=t=>$('addNote').textContent=t;

// song: the library song to edit, or nothing to add one
function openSong(song){
 editing=song||null;picked=false;opened++;
 for(const e of $('addDlg').querySelectorAll('.addOnly'))e.hidden=!!song;
 $('addDlg').setAttribute('aria-label',song?'Edit song':'Add song');
 [...$('newKey').options].forEach((o,i)=>{if(i)o.text=(song?'Original key: ':'Written in ')+KEYS[i-1];else o.disabled=!!song});
 $('link').value='';$('getLink').disabled=false;$('newCapo').value=0;
 $('newTitle').value=song?song.title:'';$('newText').value=song?songText(song):'';
 $('newKey').value=song?KEYS[num(song.key)]:'';
 loaded=$('newText').value;
 note('');preview();$('addDlg').showModal();
}
$('addSong').onclick=()=>$('addPickDlg').showModal();
$('pickAdd').onclick=()=>{$('addPickDlg').close();openSong()};
$('editSong').onclick=()=>{const v=view();if(v&&!following())openSong(v.song)};
$('cancelPick').onclick=()=>$('addPickDlg').close();
$('cancelAdd').onclick=()=>$('addDlg').close();
for(const id of ['newTitle','newText','newCapo'])$(id).oninput=preview;
$('newKey').oninput=()=>{picked=true;preview()};
$('getLink').onclick=async()=>{
 const url=$('link').value.match(LINK)?.[0];
 if(!url){note('Paste a link that starts with https://tabs.ultimate-guitar.com/');return}
 $('getLink').disabled=true;note('Getting the song…');
 const asked=opened;
 try{
  const s=pageSong(await fetchPage(url));
  if(asked!==opened)return;
  $('newTitle').value=s.title;$('newText').value=s.text;$('newKey').value=s.key;$('newCapo').value=s.capo;
  preview();note('Check the preview, then save.');
 }catch(e){console.error(e);if(asked!==opened)return;note('Could not get that song. Check the internet connection and the link, or copy the chords from the page and paste them below.')}
 $('getLink').disabled=false;
};
// Saves over the song being edited. Its id and its key, capo and speed settings stay, here and in sets.
function saveEdit({title,key,rows}){
 const song=byId(editing.id),was=song.title.trim().toLowerCase(),now=title.toLowerCase();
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
 const added=storeSong(song);
 $('addDlg').close();
 tab='songs';detail=true;$('search').value='';save();render();
 toast(added?`Saved “${song.title}” to the library.`:`Updated “${song.title}”.`);
};
$('newKey').append(new Option('Key: automatic',''),...KEYS.map(k=>new Option('Written in '+k,k)));
$('newCapo').append(...[...Array(10).keys()].map(i=>new Option(i?'Capo '+i:'No capo',i)));
