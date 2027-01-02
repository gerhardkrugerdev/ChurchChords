// A band session over Bluetooth. The leader shares a set, the current song and its key.
// Members see the same key and choose their own capo. `live` is declared in index.html.
const radio=window.Android&&Android.sessionHost?Android:null;
const found=new Map(); // nearby sessions by address

const myName=()=>$('myName').value.trim()||me||radio.deviceName();

function sessionDialog(){
 delete $('leave').dataset.was;$('leave').classList.remove('confirm');
 $('myName').value=me||radio.deviceName();
 found.clear();drawSession();
 $('sessionDlg').showModal();
 if(!live)radio.sessionScan();
}
$('sessionDlg').onclose=()=>{if(!live)radio.sessionStop()};
$('myName').onchange=e=>{me=e.target.value.trim();save()};

function drawSession(){
 const set=curSet(),box=$('found');box.textContent='';
 $('leadStart').hidden=!!live;
 $('leadStart').disabled=!set?.items.length;
 $('leadStart').textContent=set?.items.length?`Lead “${set.name}”, ${set.date}`:'Add songs to a set to lead a session';
 $('leave').hidden=!live;
 if(!$('leave').dataset.was)$('leave').textContent=live?.role==='lead'?'End session':'Leave session';
 $('myName').disabled=!!live;
 if(!live){
  $('sessionSay').textContent=found.size?'Sessions nearby:':'Looking for sessions nearby… Bluetooth must be on, here and on the leader’s device.';
  for(const [address,s] of found)btn(box,`Join ${s.name}`,()=>join(address,s),'primary');
 }else if(live.role==='lead'){
  $('sessionSay').textContent=live.on?`You are leading. ${live.members} joined.`:'Starting…';
 }else $('sessionSay').textContent=live.lost?`Lost ${live.name}. Looking again…`:live.set?`Following ${live.name}.`:`Connecting to ${live.name}…`;
}

function lead(){
 const set=curSet();if(!set?.items.length)return;
 me=myName();save();
 live={role:'lead',setId:set.id,members:0,on:false,sent:'',at:pos};
 radio.sessionHost(me);
 render();
}
function join(address,s){
 me=myName();save();
 live={role:'join',name:s.name,set:null,songs:null,at:0,lead:0,follow:true,lost:false};
 radio.sessionJoin(address,s.port);
 drawSession();
}
// leaves or ends the session and keeps the screen as it is
function leaveSession(){
 if(!live)return;
 if(live.role==='lead')radio.sessionSend(JSON.stringify({t:'end'}));
 else if(live.set)pos=live.at;
 live=null;radio.sessionStop();
}

// Sends the leader's changes. Capo, chord level and speed stay on each device.
function broadcast(){
 const set=sets.find(x=>x.id===live.setId);
 if(!set){leaveSession();toast('The session ended because its set was deleted.');return}
 if(curSet()===set)live.at=Math.max(0,Math.min(pos,set.items.length-1));
 if(!live.members)return;
 const content=JSON.stringify({
  set:{id:set.id,name:set.name,date:set.date,items:set.items.map(i=>({id:i.id,shift:i.shift}))},
  songs:set.items.map(i=>byId(i.id)).map(s=>({id:s.id,title:s.title,key:s.key,rows:s.rows,keyAt:s.keyAt,bpm:s.bpm,bpmAt:s.bpmAt,sig:s.sig,sigAt:s.sigAt}))
 });
 if(content!==live.sent)radio.sessionSend(JSON.stringify({t:'set',at:live.at,members:live.members,...JSON.parse(content)}));
 else if(live.at!==live.sentAt)radio.sessionSend(JSON.stringify({t:'at',at:live.at}));
 live.sent=content;live.sentAt=live.at;
}

// What a member receives comes from another device, so check it before using it.
function takeSet(m){
 const list=new Map();
 for(const s of m.songs)if(typeof s?.id==='string'&&typeof s.title==='string'&&num(s.key)>=0&&Array.isArray(s.rows)&&s.rows.every(goodRow))list.set(s.id,{id:s.id,title:s.title,key:s.key,rows:s.rows,...keyed(s),...timed(s)});
 const set={id:String(m.set.id),name:String(m.set.name),date:String(m.set.date),items:m.set.items.filter(i=>list.has(i?.id)).map(i=>({id:i.id,shift:int(i.shift,11)}))};
 const showing=live.set?.items[live.at]?.id;
 live.set=set;live.songs=list;live.lost=live.joining=false;
 live.members=int(m.members,99); // the leader sends the set again whenever someone joins or leaves
 // keep a copy on this device; songs already in the library are not replaced
 importData({format:'churchchords',version:1,songs:[...list.values()],sets:[set]});
 for(const it of sets.find(x=>x.id===set.id).items)Object.assign(it,mine[byId(it.id).title.trim().toLowerCase()]);
 const same=set.items.findIndex(i=>i.id===showing);
 if(!live.follow&&same>=0)live.at=same;else live.follow=true;
}

function received(m){
 if(m.t==='beat'){takeBeat(m);return}
 if(m.t==='cue'){takeCue(m);return}
 if(m.t==='end'){
  leaveSession();stopPlay();$('sessionDlg').close();render();
  toast('The leader ended the session. The set is saved on this device.');return;
 }
 const showing=live.set?.items[live.at]?.id,first=!live.set;
 if(m.t==='set')takeSet(m);
 else if(m.t!=='at'||!live.set)return;
 live.lead=int(m.at,live.set.items.length-1);
 if(live.follow)live.at=live.lead;
 save();
 if(first){$('sessionDlg').close();before='sets';detail=false}
 const playing=document.body.classList.contains('play');
 if(!playing&&live.set.items.length){document.body.classList.add('play');$('msg').textContent=''}
 const moved=live.set.items[live.at]?.id!==showing;
 if(moved)autoScroll(false);
 render();
 if(moved)scrollTo(0,0);
}

// Called by the Android app.
function sessionEvent(e){
 if(e.type==='found'){
  if(live?.role==='join'&&live.lost&&!live.joining&&e.name===live.name){live.joining=true;radio.sessionJoin(e.address,e.port)}
  else if(!live&&found.get(e.address)?.port!==e.port){found.set(e.address,e);drawSession()}
  return;
 }
 if(e.type==='error'){
  live=null;$('sessionDlg').close();render();toast(e.text);return;
 }
 if(!live)return;
 if(live.role==='lead'){
  if(e.type==='hosting'){live.on=true;$('sessionDlg').close();render();toast('Session started. Band members tap Session, then Join.')}
  if(e.type==='members'){live.members=e.count;live.on=true;live.sent='';render()} // a newcomer needs the whole set
 }else if(e.type==='data'){
  try{received(JSON.parse(e.text))}catch(err){console.error(err)}
 }else if(e.type==='lost'){
  if(!live.set){live=null;toast('Could not connect. Try again.');if($('sessionDlg').open){found.clear();radio.sessionScan()}drawSession();render();return}
  live.lost=true;live.joining=false;radio.sessionScan();render();
 }
 if($('sessionDlg').open)drawSession();
}

if(radio){
 $('sessionBtn').hidden=$('startSession').hidden=false;
 $('sessionBtn').onclick=sessionDialog;
 $('startSession').onclick=()=>{if(live)sessionDialog();else if(curSet().items.length)lead();else toast('Add songs to the set first.')};
 $('leadStart').onclick=()=>{lead();drawSession()};
 // two taps: one slip would end the session for the whole band
 $('leave').onclick=()=>sure($('leave'),()=>{
  const member=live?.role==='join';
  leaveSession();if(member)stopPlay();
  $('sessionDlg').close();
 });
 $('closeSession').onclick=()=>$('sessionDlg').close();

 // after every redraw: show the session, and send the leader's changes
 const draw=render;
 render=()=>{
  draw();
  if(live?.role==='lead')broadcast();
  $('sessionLabel').textContent=!live?'Session':live.role==='lead'?`Live · ${live.members}`:'Following';
  $('sessionBtn').setAttribute('aria-pressed',!!live);
  const count=live&&!live.lost?live.members:undefined;
  $('joined').hidden=count===undefined;
  $('joinedCount').textContent=`${count} joined`;
  if(!live||!document.body.classList.contains('play'))return;
  const head=$('playhead');
  if(live.role==='lead')head.append(' · Leading');
  else if(live.lost)head.append(` · Lost ${live.name}, looking again…`);
  else if(live.follow)head.append(` · Following ${live.name}`);
  else btn(head,`Back to ${live.name}’s song`,()=>{live.follow=true;live.at=live.lead;autoScroll(false);render();scrollTo(0,0)},'primary follow');
 };
}
