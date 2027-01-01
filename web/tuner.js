// Guitar tuner. The sound is measured on the device and is never recorded or sent anywhere.
const STRINGS=[['E',82.41],['A',110],['D',146.83],['G',196],['B',246.94],['E',329.63]]; // low to high
const cents=(f,to)=>1200*Math.log2(f/to);

// The pitch of the samples in Hz, or 0 when there is no clear note (the YIN method).
function pitch(buf,rate){
 const max=Math.floor(rate/60),min=Math.floor(rate/700),n=buf.length-max;
 let level=0;for(let i=0;i<buf.length;i++)level+=buf[i]*buf[i];
 if(Math.sqrt(level/buf.length)<.003)return 0; // too quiet
 const d=new Float32Array(max+1);let sum=0;
 for(let lag=1;lag<=max;lag++){
  let x=0;for(let i=0;i<n;i++){const e=buf[i]-buf[i+lag];x+=e*e}
  sum+=x;d[lag]=sum?x*lag/sum:1;
 }
 for(let lag=min;lag<max;lag++){
  if(d[lag]>.15)continue;
  while(lag+1<max&&d[lag+1]<d[lag])lag++;
  const a=d[lag-1],b=d[lag],c=d[lag+1],bend=a-2*b+c; // the true dip lies between samples
  return rate/(lag+(bend?(a-c)/(2*bend):0));
 }
 return 0;
}

// What a pitch means: which note to aim for, and how far off it is. want is a string number, 'auto' or 'any'.
function reading(f,want){
 if(want==='any'){
  const n=Math.round(cents(f,440)/100)+69; // MIDI note number
  return {note:SH[n%12],off:cents(f,440)-(n-69)*100};
 }
 let i=want;
 if(i==='auto')i=STRINGS.reduce((best,s,j)=>Math.abs(cents(f,s[1]))<Math.abs(cents(f,STRINGS[best][1]))?j:best,0);
 // a chosen string: a reading an octave out is the same note
 else while(Math.abs(cents(f,STRINGS[i][1]))>600)f*=cents(f,STRINGS[i][1])>0?.5:2;
 return {note:STRINGS[i][0],string:i,off:cents(f,STRINGS[i][1])};
}

let want='auto',mic,audio,timer,recent=[],heard=0,turn=0;

const stringButtons=STRINGS.map(([note],i)=>btn($('strings'),note,()=>choose(want===i?'auto':i),'',`String ${6-i}, ${note}`));
function choose(w){
 want=w;recent=[];
 stringButtons.forEach((b,i)=>b.setAttribute('aria-pressed',want===i));
 $('anyNote').setAttribute('aria-pressed',want==='any');
 quiet();
}
$('anyNote').onclick=()=>choose(want==='any'?'auto':'any');

function quiet(){
 $('note').textContent='–';$('tuneSay').textContent=mic?'Pluck one string':'';
 $('needle').hidden=true;$('tuner').classList.remove('good');
 stringButtons.forEach(b=>b.classList.remove('near'));
}

function listen(analyser,buf){
 analyser.getFloatTimeDomainData(buf);
 const f=pitch(buf,audio.sampleRate),now=performance.now();
 if(!f){if(recent.length&&now-heard>1500){recent=[];quiet()}return} // the last reading stays up as a string fades
 if(now-heard>400)recent=[];
 heard=now;recent=[...recent,f].slice(-5);
 if(recent.length<3)return;
 const r=reading([...recent].sort((a,b)=>a-b)[recent.length>>1],want),good=Math.abs(r.off)<=5,off=Math.round(r.off);
 $('note').textContent=r.note;
 $('tuneSay').textContent=want==='auto'&&Math.abs(off)>150?'Far from every string – tap the one you are tuning':good?'In tune':off<0?`Too low (${-off}) – tighten`:`Too high (${off}) – loosen`;
 $('needle').hidden=false;$('needle').style.left=50+Math.max(-50,Math.min(50,r.off))+'%';
 $('tuner').classList.toggle('good',good);
 stringButtons.forEach((b,i)=>b.classList.toggle('near',i===r.string));
}

async function startMic(){
 const mine=++turn;
 stopMic();
 $('tuneRetry').hidden=true;
 const fail=text=>{$('tuneSay').textContent=text;$('tuneRetry').hidden=false};
 if(!navigator.mediaDevices?.getUserMedia)return fail('The microphone only works in the app, or over https.');
 $('tuneSay').textContent='Starting the microphone…';
 let got;
 try{
  // the phone-call clean-up filters would treat a held note as noise
  got=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
 }catch(e){
  if(mine===turn)fail(e.name==='NotAllowedError'?'Microphone access is off. Allow it for Church Chords in the device settings.':'No microphone could be opened.');
  return;
 }
 if(mine!==turn||!$('tuner').open){got.getTracks().forEach(t=>t.stop());return} // closed while we waited
 mic=got;audio=new AudioContext();audio.resume();
 const analyser=audio.createAnalyser();analyser.fftSize=4096;
 audio.createMediaStreamSource(mic).connect(analyser);
 const buf=new Float32Array(analyser.fftSize);
 quiet();
 timer=setInterval(listen,60,analyser,buf);
}
function stopMic(){
 clearInterval(timer);
 mic?.getTracks().forEach(t=>t.stop());
 audio?.close();
 mic=audio=null;recent=[];
}

function openTuner(){
 autoScroll(false);
 $('tuner').showModal();choose(want);startMic();
}
$('tabTuner').onclick=$('openTuner').onclick=openTuner;
$('tuneRetry').onclick=startMic;
$('closeTuner').onclick=()=>$('tuner').close();
$('tuner').addEventListener('close',()=>{turn++;stopMic()});
// let go of the microphone when the app is put away
document.addEventListener('visibilitychange',()=>{
 if(!$('tuner').open)return;
 if(document.visibilityState==='hidden'){turn++;stopMic()}else startMic();
});
