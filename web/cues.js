// Live cues in a band session: the leader taps what comes next and it shows large on every member's screen.
// Only the words in CUES are ever sent or shown.
(()=>{
const CUES=['Intro','Verse','Chorus','Bridge','Again','Last time','Soft','Build','Full','Voices only','Stop','End'];
const SHOW=5000,FADE=2000; // ms a cue stays up, then takes to fade away
const make=(tag,id,to=document.body)=>{const e=add(tag,'','',to);e.id=id;return e};
const open=make('button','cueBtn'),pad=make('div','cuePad'),banner=make('div','cue');
let fading;
open.textContent='Cues';pad.hidden=banner.hidden=open.hidden=true;
banner.setAttribute('role','alert');pad.setAttribute('aria-label','Send a cue to the band');

function show(cue){
 fading?.cancel();
 banner.textContent=cue;banner.hidden=false;
 fading=banner.animate([{opacity:1},{opacity:1,offset:SHOW/(SHOW+FADE)},{opacity:0}],{duration:SHOW+FADE,fill:'forwards'});
 fading.onfinish=()=>banner.hidden=true;
}
for(const cue of CUES)btn(pad,cue,()=>{
 pad.hidden=true;
 if(live?.role!=='lead')return;
 radio.sessionSend(JSON.stringify({t:'cue',cue}));
 show(cue); // the leader sees what the band sees
 if(!live.members)toast('Nobody has joined the session yet.');
});
open.onclick=()=>pad.hidden=!pad.hidden;
document.addEventListener('click',e=>{if(!e.target.closest('#cuePad,#cueBtn'))pad.hidden=true});
// from session.js: what the leader sent
window.takeCue=m=>{if(following()&&CUES.includes(m.cue))show(m.cue)};

const draw=render;
render=()=>{
 draw();
 const playing=document.body.classList.contains('play');
 open.hidden=!(playing&&live?.role==='lead');
 if(open.hidden)pad.hidden=true;
 if(!playing||!live){fading?.cancel();banner.hidden=true}
};
})();
