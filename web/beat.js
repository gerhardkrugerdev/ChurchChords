// The beat in Play mode: a box that flashes on each beat at the song's BPM and counts the bar. Tapping it in
// time, four or more times, works out the BPM and saves it to the song. Metronome adds a click and a marker
// that swings from side to side.
(()=>{
const GAP=2100; // ms without a tap that ends a run (a little over the slowest beat)
const button=document.createElement('button');
const flash=add('span','flash','',button),count=add('span','count','',button),label=add('b','','',button);
const swing=add('span','swing','',button),bob=add('i','','',swing);
button.id='beat';document.body.append(button);
let metro=null,clicker; // the click's AudioContext while Metronome is on

let run=null,timer; // the taps now coming in: {song, times, bpm, taps}
let origin=0,showing=''; // a moment that was on beat 1, and the song being counted
let period=0,beats=4,last=null,frame=0;

// The BPM belongs to the library song. A band member's copy of the leader's song is found by its title.
const owner=()=>{const v=view();return v&&(following()?songs[sameTitle(v.song.title)]:v.song)};

function tick(){
 frame=0;
 if(!period||!document.body.classList.contains('play')){count.textContent='';last=null;return}
 const n=Math.floor((performance.now()-origin)/period);
 if(n!==last){
  last=n;const at=(n%beats+beats)%beats;
  count.textContent=at+1;
  flash.animate([{opacity:at?.35:.85},{opacity:0}],{duration:Math.min(period*.6,at?180:300)});
 }
 // the marker reaches one side on each beat
 if(metro)bob.style.left=50-50*Math.cos(Math.PI*((performance.now()-origin)/period%2))+'%';
 frame=requestAnimationFrame(tick);
}
function face(){
 const song=owner(),bpm=run?.song===song?run.bpm:song?.bpm,[bar,parts]=SIGS[song?.sig]||SIGS['4/4'];
 label.textContent=run?.song===song?bpm?`${bpm} BPM`:`Keep tapping… ${run.times.length}`:bpm?`${bpm} BPM`:'Tap tempo';
 button.setAttribute('aria-label',bpm?`${bpm} beats a minute, ${song.sig||'4/4'}. Tap in time to change it.`:'Tap in time to set the tempo');
 Object.assign(button.dataset,{bpm:song?.bpm||'',song:song?.id||'',parts}); // for timing.js
 period=bpm?60000/bpm:0;beats=bar;last=null;
 button.classList.toggle('going',!!bpm);
 swing.hidden=!metro||!bpm;
 if(!frame)tick();
}

// Clicks are handed to the audio clock a little ahead, and counted along it, so they stay even when the page
// is busy. They are pitched above the notes that Follow listens for.
let aim='',due=0,nth=0; // what the clicks are lined up with, and the next one's audio time and beat number
function schedule(){
 if(!period||metro.state!=='running'||!metro.currentTime)return;
 const now=performance.now(),key=`${origin} ${period} ${beats}`;
 if(key!==aim){ // a new song or tempo, or tapped into line
  const lead=(metro.outputLatency||metro.baseLatency||0)*1000; // heard this much later
  aim=key;nth=Math.ceil((now+lead+20-origin)/period);
  due=metro.currentTime+(origin+nth*period-lead-now)/1000;
 }
 for(;due<metro.currentTime+.15;due+=period/1000,nth++){
  if(due<metro.currentTime)continue; // missed while the page was held up
  const first=!((nth%beats+beats)%beats),tone=metro.createOscillator(),loud=metro.createGain();
  tone.frequency.value=first?3200:2300;
  loud.gain.setValueAtTime(first?.9:.55,due);loud.gain.exponentialRampToValueAtTime(.001,due+.05);
  tone.connect(loud).connect(metro.destination);tone.start(due);tone.stop(due+.06);
 }
}
function quiet(){
 if(!metro)return;
 clearInterval(clicker);metro.close();metro=null;
 $('metro').setAttribute('aria-pressed',false);face();
}
$('metro').onclick=()=>{
 if(metro){quiet();return}
 if(!owner()?.bpm){toast('Set the tempo first: tap the beat box in time, or use Edit song.');return}
 // Beat check would hear the click and call that your playing
 if($('timing').getAttribute('aria-pressed')==='true'){$('timing').click();toast('Beat check is off while the metronome clicks.')}
 metro=new AudioContext();metro.resume();
 origin=performance.now()+200;aim=''; // start on beat 1
 clicker=setInterval(schedule,25);
 $('metro').setAttribute('aria-pressed',true);face();
};
$('timing').addEventListener('click',quiet);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')quiet()});

// the run is over: save what it came to
function commit(){
 clearTimeout(timer);
 const done=run;run=null;
 if(!done?.bpm){face();return} // too few taps: show the tempo as it was
 const {song,bpm}=done,was={bpm:song.bpm,bpmAt:song.bpmAt};
 if(bpm!==was.bpm){
  Object.assign(song,{bpm,bpmAt:Date.now()});save();render();
  toast(`Saved ${bpm} BPM for “${song.title}”.`,()=>Object.assign(song,{bpm:was.bpm||0,bpmAt:Date.now()}));
 }else face();
}
function tap(){
 const song=owner(),now=performance.now();if(!song)return;
 if(run&&(run.song!==song||now-run.times[run.times.length-1]>GAP))commit();
 run||={song,times:[],bpm:0,taps:0};
 run.times=[...run.times,now].slice(-9); // the last eight beats
 run.taps++;
 const beats=run.times.length-1;
 if(beats>=3){
  const bpm=Math.round(60000*beats/(now-run.times[0]));
  if(bpm>=BPM_LOW&&bpm<=BPM_HIGH)run.bpm=bpm;
 }
 // the first tap of a run is beat 1
 const [bar]=SIGS[song.sig]||SIGS['4/4'];
 origin=now-(run.taps-1)%bar*(run.bpm?60000/run.bpm:song.bpm?60000/song.bpm:0);face();
 clearTimeout(timer);timer=setTimeout(commit,GAP);
}
// timed from the touch itself: a click comes only when the finger lifts
button.addEventListener('pointerdown',e=>{if(e.button===0)tap()});
button.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&!e.repeat){e.preventDefault();tap()}});

// after every redraw, show the song now on screen
const draw=render;
render=()=>{
 draw();
 const song=owner();
 if(!document.body.classList.contains('play')||!song){quiet();return}
 if(song.id!==showing){showing=song.id;origin=performance.now()}
 face();
 // the time signature, in the strip beside the capo
 const head=$('playhead'),sig=el('span','sig',head,song.sig||'4/4');
 head.querySelector('.capo')?.after(sig);
};
})();
