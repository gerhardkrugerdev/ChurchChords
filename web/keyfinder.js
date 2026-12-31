// Find key: listens to music and says which key it is in. Nothing is recorded or sent anywhere.
// How much of each note is heard is added up, then compared with what each of the 24 keys usually sounds like.

// How strongly each note of the scale belongs to a key, counting up from the key note (Krumhansl and Kessler).
const MAJOR=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const MINOR=[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
const MINORS='Cm C#m Dm Ebm Em Fm F#m Gm G#m Am Bbm Bm'.split(' ');
const FINE=10; // steps per semitone, so a band or recording tuned a little off A440 still lands on its notes

// Adds the notes in one spectrum (decibels, from an AnalyserNode) to the total. False when there is no clear note.
function addNotes(db,rate,total){
 const hz=rate/(db.length*2),from=Math.ceil(65/hz),to=Math.floor(2000/hz);
 let top=-Infinity;for(let i=from;i<=to;i++)top=Math.max(top,db[i]);
 const floor=Math.max(top-35,-90),frame=new Float32Array(total.length);let sum=0;
 for(let i=from;i<=to;i++){
  const a=db[i-1],b=db[i],c=db[i+1];
  if(b<floor||b<=a||b<c)continue; // only the peaks: drums and noise are spread out
  const f=(i+(a-c)/(2*(a-2*b+c)||1))*hz,weight=10**(b/20);
  const at=Math.round((12*Math.log2(f/440)+69)*FINE)%total.length; // 0 is C
  frame[at]+=weight;sum+=weight;
 }
 if(!sum)return false;
 for(let i=0;i<total.length;i++)total[i]+=frame[i]/sum; // loud moments count no more than soft ones
 return true;
}

// The 24 keys, best match first, as {name, score}; score is a correlation, at most 1.
function likelyKeys(total){
 let x=0,y=0;total.forEach((v,i)=>{const turn=2*Math.PI*i/FINE;x+=v*Math.cos(turn);y+=v*Math.sin(turn)});
 const off=Math.round(Math.atan2(y,x)/(2*Math.PI)*FINE); // how far the music is tuned from A440
 const notes=new Array(12).fill(0);
 total.forEach((v,i)=>notes[Math.floor((i-off+FINE/2+total.length)/FINE)%12]+=v);
 const middle=a=>{const mean=a.reduce((s,v)=>s+v)/a.length;return a.map(v=>v-mean)};
 const size=a=>Math.hypot(...a)||1,heard=middle(notes),keys=[];
 for(const [profile,names] of [[MAJOR,KEYS],[MINOR,MINORS]]){
  const want=middle(profile);
  names.forEach((name,k)=>keys.push({name,score:heard.reduce((s,v,n)=>s+v*want[(n-k+12)%12],0)/size(heard)/size(want)}));
 }
 return keys.sort((a,b)=>b.score-a.score);
}

const STEP=200; // ms between listens
let ear,earAudio,earTimer,notesHeard,moments=0,earTurn=0;

function showKey(){
 const seconds=Math.floor(moments*STEP/1000),enough=seconds>=5;
 let name='–',say=ear?moments?'Listening…':'Play or sing the song':'',also='';
 if(enough){
  const [first,second]=likelyKeys(notesHeard),sure=seconds>=20&&first.score>.6&&first.score-second.score>.08;
  name=first.name;
  say=sure?'Fairly sure':seconds<20?'First guess, still listening…':'Not certain';
  also=`Could also be ${second.name}`;
 }
 $('keyName').textContent=name;$('keySay').textContent=say;$('keyAlso').textContent=also;
 $('keyTime').textContent=moments?`Heard ${seconds} seconds of music`:'';
}

function hear(analyser,db,wave){
 analyser.getFloatTimeDomainData(wave);
 let level=0;for(const v of wave)level+=v*v;
 if(Math.sqrt(level/wave.length)<.003)return; // too quiet
 analyser.getFloatFrequencyData(db);
 if(addNotes(db,earAudio.sampleRate,notesHeard)){moments++;showKey()}
}

async function startEar(){
 const mine=++earTurn;
 stopEar();
 $('keyRetry').hidden=true;
 const fail=text=>{$('keySay').textContent=text;$('keyRetry').hidden=false};
 if(!navigator.mediaDevices?.getUserMedia)return fail('The microphone only works in the app, or over https.');
 $('keySay').textContent='Starting the microphone…';
 let got;
 try{
  // the phone-call clean-up filters would treat music as noise
  got=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
 }catch(e){
  if(mine===earTurn)fail(e.name==='NotAllowedError'?'Microphone access is off. Allow it for Church Chords in the device settings.':'No microphone could be opened.');
  return;
 }
 if(mine!==earTurn||!$('keyDlg').open){got.getTracks().forEach(t=>t.stop());return} // closed while we waited
 ear=got;earAudio=new AudioContext();earAudio.resume();
 const analyser=earAudio.createAnalyser();analyser.fftSize=16384;analyser.smoothingTimeConstant=0; // fine enough to tell low notes apart
 earAudio.createMediaStreamSource(ear).connect(analyser);
 showKey();
 earTimer=setInterval(hear,STEP,analyser,new Float32Array(analyser.frequencyBinCount),new Float32Array(analyser.fftSize));
}
function stopEar(){
 clearInterval(earTimer);
 ear?.getTracks().forEach(t=>t.stop());
 earAudio?.close();
 ear=earAudio=null;
}
function forget(){notesHeard=new Float32Array(12*FINE);moments=0;showKey()}

function openKeyFinder(){
 autoScroll(false);
 $('keyDlg').showModal();forget();startEar();
}
$('tabKey').onclick=$('openKey').onclick=openKeyFinder;
$('keyAgain').onclick=()=>{forget();if(!ear)startEar()};
$('keyRetry').onclick=startEar;
$('closeKey').onclick=()=>$('keyDlg').close();
$('keyDlg').addEventListener('close',()=>{earTurn++;stopEar()});
// let go of the microphone when the app is put away
document.addEventListener('visibilitychange',()=>{
 if(!$('keyDlg').open)return;
 if(document.visibilityState==='hidden'){earTurn++;stopEar()}else startEar();
});
