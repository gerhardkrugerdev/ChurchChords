// Follow (test): listens while a song is played and highlights the line it thinks you are on, scrolling
// to keep that line in view. It knows the song's chords in order, so it only judges whether you are still on one or have moved
// on. Nothing is recorded or sent anywhere. The microphone code and note picking are keyfinder.js's.
(()=>{
const EVERY=200; // ms between listens
const STAY=.9,ON=.08,SKIP=.015; // chance per listen of being on the same chord, the next, or the one after
const SHARP=9; // how strongly one good or bad match counts
const AHEAD=4; // never looks further than this many chords past the highlighted one

// The notes of a sounding chord as 12 weights of length 1, or null for something that is not a chord.
function notesOf(name,up){
 const m=name.match(CH);if(!m)return null;
 const root=(num(m[1])+up)%12,q=m[2],w=new Array(12).fill(0),put=(n,v)=>w[(root+n)%12]=Math.max(w[(root+n)%12],v);
 const minor=/^(m(?!aj)|min|dim|°)/.test(q),sus=q.match(/sus(2|4)?/);
 put(0,1);
 put(sus?sus[1]==='2'?2:5:minor?3:4,.8);
 put(/^(dim|°)/.test(q)?6:/^(aug|\+)/.test(q)?8:7,.8);
 if(/maj7|maj9/.test(q))put(11,.4);else if(/7|9|11|13/.test(q))put(10,.4);
 if(m[3])put((num(m[3])+up-root+24)%12,.6);
 const size=Math.hypot(...w);return w.map(v=>v/size);
}
const match=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)/(Math.hypot(...a)||1);

let on=false,mic,sound,timer,turn=0;
let states=[],belief=[],at=0,song='',heard='';
let pick=-1; // the line tapped, as one chord can carry on over several lines
let line=-1; // the line last scrolled to, so scrolling by hand is left alone until the highlight moves on
const total=new Float32Array(12*FINE); // everything heard, to find how far the band is tuned from A440

// The chords on screen in order. A chord repeated straight away cannot be heard as new, so it is joined.
function read(){
 const v=view(),out=[];if(!v)return out;
 for(const row of $('sheet').querySelectorAll('.row'))
  for(const c of row.querySelectorAll('.c'))
   for(const name of c.textContent.split(' ')){
    const notes=notesOf(name,v.opt.capo);if(!notes)continue; // on screen are shapes; the capo raises them
    const key=notes.join();
    if(out.length&&out[out.length-1].key===key)out[out.length-1].places.push({row,c});
    else out.push({key,name,notes,places:[{row,c}]});
   }
 return out;
}
function show(){
 for(const e of $('sheet').querySelectorAll('.here,.now'))e.classList.remove('here','now');
 const s=states[at],rows=[...$('sheet').querySelectorAll('.row')];
 if(on&&s){
  const p=s.places.find(p=>rows.indexOf(p.row)===pick)||s.places[0];
  p.row.classList.add('here');p.c.classList.add('now');bring(p.row,rows.indexOf(p.row));
 }
 $('followSay').hidden=!on;
 if(on)$('followSay').textContent=!states.length?'Follow: no chords in this song':
  `Follow (test): chord ${at+1} of ${states.length}${heard?` · hears ${heard}`:''}`;
}
// puts a newly highlighted line a third of the way down, with what comes next below it
function bring(row,now){
 if(now===line||holding)return; // a finger on the chart holds it still
 line=now;
 scrollBy({top:row.getBoundingClientRect().top-innerHeight*.3,behavior:'smooth'});
}
function jump(to){at=to;belief=states.map((s,i)=>i===to?1:0);show()}

// one listen: move the chances on by what might have been played, then weigh them by what was heard
function weigh(notes){
 const next=states.map(()=>0);
 belief.forEach((p,i)=>{
  if(!p)return;
  [STAY,ON,SKIP].forEach((chance,n)=>{if(i+n<states.length)next[i+n]+=p*chance});
 });
 let sum=0;
 states.forEach((s,i)=>{next[i]*=i>at+AHEAD?0:Math.exp(SHARP*match(notes,s.notes));sum+=next[i]});
 if(!sum)return;
 belief=next.map(v=>v/sum);
 const best=belief.indexOf(Math.max(...belief));
 if(best>at&&belief[best]>.5)at=best; // only forwards, and only when fairly sure
 // what the song's chords sound most like, to see what the microphone is picking up
 heard=states.reduce((a,s)=>match(notes,s.notes)>match(notes,a.notes)?s:a).name;
 show();
}
function listen(analyser,db,wave){
 if(!states.length||document.querySelector('dialog[open]'))return;
 analyser.getFloatTimeDomainData(wave);
 let level=0;for(const v of wave)level+=v*v;
 if(Math.sqrt(level/wave.length)<.003)return; // too quiet
 analyser.getFloatFrequencyData(db);
 const frame=new Float32Array(total.length);
 if(!addNotes(db,sound.sampleRate,frame))return;
 frame.forEach((v,i)=>total[i]+=v);
 let x=0,y=0;total.forEach((v,i)=>{const a=2*Math.PI*i/FINE;x+=v*Math.cos(a);y+=v*Math.sin(a)});
 const off=Math.round(Math.atan2(y,x)/(2*Math.PI)*FINE),notes=new Array(12).fill(0);
 frame.forEach((v,i)=>notes[Math.floor((i-off+FINE/2+total.length)/FINE)%12]+=v);
 weigh(notes);
}

function stop(){
 turn++;on=false;clearInterval(timer);
 mic?.getTracks().forEach(t=>t.stop());
 sound?.close();
 mic=sound=null;song='';heard='';
 $('follow').setAttribute('aria-pressed',false);
 show();
}
async function start(){
 const mine=++turn;
 const fail=text=>{stop();toast(text)};
 if(!navigator.mediaDevices?.getUserMedia)return fail('The microphone only works in the app, or over https.');
 let got;
 try{
  got=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
 }catch(e){
  if(mine===turn)fail(e.name==='NotAllowedError'?'Microphone access is off. Allow it for Church Chords in the device settings.':'No microphone could be opened.');
  return;
 }
 if(mine!==turn||!document.body.classList.contains('play')){got.getTracks().forEach(t=>t.stop());return}
 mic=got;sound=new AudioContext();sound.resume();
 const analyser=sound.createAnalyser();analyser.fftSize=16384;analyser.smoothingTimeConstant=0;
 sound.createMediaStreamSource(mic).connect(analyser);
 autoScroll(false); // the two would fight over the page
 on=true;line=-1;total.fill(0);
 $('follow').setAttribute('aria-pressed',true);
 closeTools(); // the song should be in view while it follows
 render();
 timer=setInterval(listen,EVERY,analyser,new Float32Array(analyser.frequencyBinCount),new Float32Array(analyser.fftSize));
}

// Auto takes over the scrolling: stop listening when it is pressed
$('pAuto').addEventListener('click',()=>{if(on)stop()});
$('follow').onclick=()=>{if(on)stop();else start()};
// tap a chord, or anywhere on a line, to say "I am here"
$('sheet').addEventListener('click',e=>{
 const row=e.target.closest('.row');if(!on||!row)return;
 const c=e.target.closest('.c'),rows=[...$('sheet').querySelectorAll('.row')],tapped=rows.indexOf(row);
 let to=states.findIndex(s=>s.places.some(p=>p.c===c));
 if(to<0)to=states.findIndex(s=>s.places.some(p=>p.row===row));
 // a line without chords: the last chord before it is still sounding
 if(to<0)to=states.findLastIndex(s=>s.places.some(p=>rows.indexOf(p.row)<tapped));
 if(to<0)return;
 pick=tapped;jump(to);
});
// every redraw replaces the chords: find them again, and start at the top for another song
const draw=render;
render=()=>{
 draw();
 if(!on)return;
 if(!document.body.classList.contains('play')){stop();return}
 const v=view(),[place0]=place(),now=v?`${v.song.id} ${place0}`:'';
 states=read();
 if(now!==song){song=now;heard='';line=-1;pick=-1;jump(0)}else jump(Math.min(at,Math.max(0,states.length-1)));
};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&(on||mic))stop()});
})();
