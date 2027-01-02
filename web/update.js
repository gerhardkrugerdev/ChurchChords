// Updating from GitHub. The app looks every time it starts, and asks whether to update now or
// later; coming back to it looks once a day, and Settings has a button. Updater.java does the network and the installing. Nothing here runs outside the APK.
const UPDATE_KEY='chords-update',UPDATE_DAY=864e5; // kept apart from the library, so not in backups
let updateAsked=false,updateBusy=false; // asked: the button was pressed, so say how it went
let updateStarting=false; // the look made as the app starts, which may ask

function updateState(){try{return JSON.parse(localStorage.getItem(UPDATE_KEY))||{}}catch(e){return{}}}
function keepUpdate(more){try{localStorage.setItem(UPDATE_KEY,JSON.stringify({...updateState(),...more}))}catch(e){}}
// version names are yyyy.MM.dd.xx, so they sort as text
const newerVersion=()=>{const v=updateState().found;return v&&v>Android.appVersion()?v:''};
const since=t=>t>0&&t<=Date.now()?Date.now()-t:Infinity;

function showUpdate(){
 const found=newerVersion();
 $('updateBar').hidden=!found||(!updateBusy&&since(updateState().later)<UPDATE_DAY);
 $('updateGet').hidden=!found;
 if(found&&!updateBusy)$('updateSay').textContent=$('updateStatus').textContent=`A new version is available: ${found}`;
 for(const b of [$('updateNow'),$('updateGet')])b.disabled=updateBusy;
 $('updateLater').hidden=updateBusy;
}
function updateText(text){$('updateSay').textContent=$('updateStatus').textContent=text}

// only over a quiet screen: never in the middle of Play or another dialog (the bar still offers it)
function askUpdate(){
 const found=newerVersion();
 if(!found||document.body.classList.contains('play')||document.querySelector('dialog[open]'))return;
 $('updateAskSay').textContent=`Version ${found} is ready. Your songs and sets are kept.`;
 $('updateDlg').showModal();
}

function checkUpdates(asked){
 if(!asked&&since(updateState().at)<UPDATE_DAY)return;
 if(asked){updateAsked=true;updateText('Checking…')}
 Android.updateCheck();
}

// Called by Updater.java.
function updateEvent(e){
 if(e.type==='latest'){
  updateBusy=false;
  keepUpdate({at:Date.now(),found:e.version,...(updateAsked?{later:0}:{})});
  showUpdate();
  if(updateStarting&&e.version)askUpdate();
  updateStarting=false;
  if(!e.version&&updateAsked)updateText('You have the latest version.');
  updateAsked=false;
 }else if(e.type==='failed'){
  // an automatic look says nothing: there is often no internet, and it tries again next time
  if(updateAsked)updateText('Could not check. Is this device on the internet?');
  updateAsked=updateStarting=false;
 }else if(e.type==='progress'){
  updateText(`Downloading… ${e.percent}%`);
 }else if(e.type==='installing'){
  updateBusy=false;showUpdate(); // if Android's question never shows, Update can be tapped again
  updateText('Tap Update when Android asks. The app closes when it is done; open it again.');
 }else{
  updateBusy=false;showUpdate();
  updateText(e.type==='permission'?'Allow Church Chords to install apps, come back, then tap Update again.':e.text);
 }
}

function startUpdate(){
 keepUpdate({later:0}); // keep the bar up to show how it goes, and to try again
 updateBusy=true;showUpdate();updateText('Downloading…');
 Android.updateInstall();
}

if(window.Android){
 $('updateNow').onclick=$('updateGet').onclick=startUpdate;
 const later=()=>{keepUpdate({later:Date.now()});showUpdate()};
 $('updateLater').onclick=later;
 $('updateAskLater').onclick=()=>{$('updateDlg').close();later()};
 $('updateAskNow').onclick=()=>{$('updateDlg').close();startUpdate()};
 $('updateDlg').addEventListener('cancel',later);
 $('updateCheck').onclick=()=>checkUpdates(true);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkUpdates(false)});
 showUpdate();
 updateStarting=true;
 Android.updateCheck();
}else $('updates').hidden=true;
