// The "Add song" screen: paste chords, or fill the box from an Ultimate Guitar link, then check and save.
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
  const head=t.match(/^\[([^\]]{1,40})\]$/)||t.match(/^((?:pre-?chorus|chorus|verse|bridge|intro|outro|interlude|refrain|tag|ending|instrumental)\b[^a-z]{0,12}):?$/i);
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

const draft=()=>textSong($('newTitle').value.trim(),$('newText').value,$('newKey').value,+$('newCapo').value);
function preview(){
 const box=$('newPreview'),song=draft(),title=$('newTitle').value.trim();
 box.textContent='';box.hidden=!song;
 if(song){drawSong({...song,title:title||'(no title yet)'},{shift:0,capo:song.capo,level:0},box);fit(box)}
 $('saveSong').disabled=!song||!title;
 $('saveLabel').textContent=title&&sameTitle(title)>=0?'Replace song in library':'Save song';
}
const note=t=>$('addNote').textContent=t;

const openAdd=()=>{
 $('link').value=$('newTitle').value=$('newText').value='';$('newKey').value='';$('newCapo').value=0;
 note('');preview();$('addDlg').showModal();
};
$('addSong').onclick=()=>$('addPickDlg').showModal();
$('pickAdd').onclick=()=>{$('addPickDlg').close();openAdd()};
$('cancelPick').onclick=()=>$('addPickDlg').close();
$('cancelAdd').onclick=()=>$('addDlg').close();
for(const id of ['newTitle','newText','newKey','newCapo'])$(id).oninput=preview;
$('getLink').onclick=async()=>{
 const url=$('link').value.match(LINK)?.[0];
 if(!url){note('Paste a link that starts with https://tabs.ultimate-guitar.com/');return}
 $('getLink').disabled=true;note('Getting the song…');
 try{
  const s=pageSong(await fetchPage(url));
  $('newTitle').value=s.title;$('newText').value=s.text;$('newKey').value=s.key;$('newCapo').value=s.capo;
  preview();note('Check the preview, then save.');
 }catch(e){console.error(e);note('Could not get that song. Check the internet connection and the link, or copy the chords from the page and paste them below.')}
 $('getLink').disabled=false;
};
$('saveSong').onclick=()=>{
 const song=draft();if(!song||!song.title)return;
 const added=storeSong(song);
 $('addDlg').close();
 tab='songs';detail=true;$('search').value='';save();render();
 toast(added?`Saved “${song.title}” to the library.`:`Updated “${song.title}”.`);
};
$('newKey').append(new Option('Key: automatic',''),...KEYS.map(k=>new Option('Written in '+k,k)));
$('newCapo').append(...[...Array(10).keys()].map(i=>new Option(i?'Capo '+i:'No capo',i)));
