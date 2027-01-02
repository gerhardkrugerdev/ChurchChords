// Beat check (test): listens for strums and says whether they keep the song's tempo: arrows in the beat box,
// up to play faster and down to slow down (two when well off), or a tick. It judges tempo and evenness,
// not whether a strum lands on a flash: the delay from the microphone differs between devices and is not
// known. Nothing is recorded or sent anywhere.

// hits: times of strums in ms. Finds the tempo near bpm whose parts of a beat they fit best. Null until
// there is enough to go on.
function judgeTiming(hits,bpm,parts=4){
 const n=hits.length;
 if(n<6||hits[n-1]-hits[0]<3000)return null;
 let fit=0,ratio=1;
 for(let r=.85;r<=1.1501;r+=.005){
  const step=60000/parts/(bpm*r);let x=0,y=0;
  for(const t of hits){const a=2*Math.PI*(t-hits[0])/step;x+=Math.cos(a);y+=Math.sin(a)}
  const how=Math.hypot(x,y)/n;
  if(how>fit){fit=how;ratio=r}
 }
 if(fit<.45)return{state:'uneven',arrow:'~',say:'Uneven'};
 // what is being played, and what to do about it
 const off=ratio-1,way=off>0?'down':'up',arrow=off>0?'▼':'▲',say=`you ${Math.round(bpm*ratio)}`;
 if(Math.abs(off)>.07)return{state:'far-'+way,arrow:arrow+arrow,say};
 if(Math.abs(off)>.03)return{state:'near-'+way,arrow,say};
 return fit<.6?{state:'loose',arrow:'~',say:'Loose'}:{state:'good',arrow:'✓',say:'In time'};
}

(()=>{
const KEEP=8000; // ms of playing judged
const HOLD=1500; // ms a new arrow must last before it is shown, so one odd strum changes nothing
let mic,sound,node,on=false,turn=0;
let hits=[],clock=0,usual=0,song='';
let held='',wants='',since=0; // the verdict shown, and the one waiting to replace it
const verdict=document.createElement('small'),pointer=document.createElement('span');
pointer.className='arrow';

function show(arrow,say){
 const button=$('beat');if(!button)return;
 pointer.textContent=arrow;verdict.textContent=say;verdict.hidden=!say;
 if(verdict.parentNode!==button){button.querySelector('.count').after(pointer);button.append(verdict)}
}
function judged(v){
 const state=v?.state||'';
 if(state!==wants){wants=state;since=clock}
 if(!held||state===held||clock-since>=HOLD){held=state;show(v?.arrow||'',v?.say||'Listening')}
}
function rest(say){held=wants='';show('',say)}
// one block of sound, about 11 ms: a strum is a sudden rise in the higher frequencies
function block(e){
 const wave=e.inputBuffer.getChannelData(0);
 let power=0;for(let i=1;i<wave.length;i++)power+=(wave[i]-wave[i-1])**2;
 power=Math.sqrt(power/wave.length);
 clock+=wave.length*1000/sound.sampleRate; // counted in samples, so a busy page does not shift the times
 const struck=power>.004&&power>usual*1.7&&(!hits.length||clock-hits[hits.length-1]>110);
 usual+=(power-usual)*.15;
 const bpm=+$('beat')?.dataset.bpm||0,now=$('beat')?.dataset.song||'';
 if(now!==song){song=now;hits=[];held=wants=''}
 if(!bpm){rest('Set BPM');return}
 if(struck){
  hits=[...hits.filter(t=>clock-t<KEEP),clock];
  judged(judgeTiming(hits,bpm,+$('beat').dataset.parts));
 }else if(!hits.length||clock-hits[hits.length-1]>2500){hits=[];rest('Listening')}
}

function stop(){
 turn++;on=false;
 if(node)node.onaudioprocess=null;
 mic?.getTracks().forEach(t=>t.stop());
 sound?.close();
 mic=sound=node=null;hits=[];
 $('timing').setAttribute('aria-pressed',false);
 show('','');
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
 hits=[];clock=usual=0;held=wants='';on=true;
 node=sound.createScriptProcessor(512,1,1);node.onaudioprocess=block;
 sound.createMediaStreamSource(mic).connect(node);
 node.connect(sound.destination); // it only runs when connected; it writes silence
 $('timing').setAttribute('aria-pressed',true);
 show('','Listening');
}

$('timing').onclick=()=>{if(on)stop();else start()};
const draw=render;
render=()=>{
 draw();
 if(on&&!document.body.classList.contains('play'))stop();
};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&(on||mic))stop()});
})();
