// Add song from a photo: Tesseract.js (vendored in ocr/, runs offline) reads the words and where every
// letter is, and the chords are put over the letter they sit above, as in pasted text. What comes out
// goes into the Add song box to be checked by hand. Uses helpers from index.html and add.js, which must be loaded first.

const OCR_SIDE=2400; // longest side in pixels: more is slow on a tablet and reads no better

// Grey, with the darkest and lightest 1% stretched to black and white, so a dim photo reads like a scan.
async function sheetImage(file){
 const bmp=await createImageBitmap(file); // also turns the picture upright
 const k=Math.min(1,OCR_SIDE/Math.max(bmp.width,bmp.height));
 const w=Math.round(bmp.width*k),h=Math.round(bmp.height*k);
 const cv=document.createElement('canvas');cv.width=w;cv.height=h;
 const g=cv.getContext('2d',{willReadFrequently:true});
 g.drawImage(bmp,0,0,w,h);bmp.close();
 const px=g.getImageData(0,0,w,h),d=px.data,grey=new Uint8Array(w*h),hist=new Uint32Array(256);
 for(let i=0,j=0;i<d.length;i+=4,j++)hist[grey[j]=(d[i]*77+d[i+1]*151+d[i+2]*28)>>8]++;
 const cut=step=>{let v=step>0?0:255,sum=0;while(v>0&&v<255&&(sum+=hist[v])<w*h*.01)v+=step;return v};
 const lo=cut(1),hi=cut(-1);
 const lut=Uint8Array.from({length:256},(_,v)=>hi-lo<20?v:Math.max(0,Math.min(255,(v-lo)*255/(hi-lo))));
 for(let i=0,j=0;i<d.length;i+=4,j++){d[i]=d[i+1]=d[i+2]=lut[grey[j]];d[i+3]=255}
 g.putImageData(px,0,0);
 return new Promise(done=>cv.toBlob(done,'image/png'));
}

// langs: 'eng', 'afr' or 'eng+afr'. A new worker for each photo, so its memory is given back afterwards.
async function readSheet(blob,langs,progress){
 const base=new URL('ocr/',location.href).href;
 const worker=await Tesseract.createWorker(langs,1,{ // 1: the LSTM engine, which is all the files in ocr/ hold
  workerPath:base+'worker.min.js',corePath:base,langPath:base,
  workerBlobURL:false,cacheMethod:'none',
  logger:m=>m.status==='recognizing text'&&progress(m.progress)});
 try{
  // one block of text: chord lines are spread wide, and page analysis would cut them up
  await worker.setParameters({tessedit_pageseg_mode:Tesseract.PSM.SINGLE_BLOCK});
  return (await worker.recognize(blob,{},{blocks:true})).data;
 }finally{await worker.terminate()}
}

// The lines of a Tesseract result as {t, xs} like readLines gives for a PDF (an x for every letter), plus
// the line's top, height and widest gap between words.
function ocrLines(data){
 const lines=[],widths=[];
 for(const b of data.blocks||[])for(const p of b.paragraphs)for(const l of p.lines){
  let t='',xs=[],end=null,gap=0,h=0;
  for(const w of l.words){
   const s=w.text.trim();if(!s)continue;
   if(end!==null){gap=Math.max(gap,w.bbox.x0-end);t+=' ';xs.push(end)}
   const box=w.bbox,syms=w.symbols||[];
   if(syms.map(y=>y.text).join('')===s)for(const y of syms)for(let k=0;k<y.text.length;k++){
    t+=y.text[k];xs.push(y.bbox.x0+(y.bbox.x1-y.bbox.x0)*k/y.text.length);
   }else for(let k=0;k<s.length;k++){t+=s[k];xs.push(box.x0+(box.x1-box.x0)*k/s.length)}
   if(s.length>2)widths.push((box.x1-box.x0)/s.length);
   h=Math.max(h,box.y1-box.y0);end=box.x1;
  }
  if(t)lines.push({t,xs,y:l.bbox.y0,h,wide:gap/(h||1)});
 }
 lines.sort((a,b)=>a.y-b.y);
 widths.sort((a,b)=>a-b);
 return {lines,unit:widths[widths.length>>1]||10,left:Math.min(...lines.map(l=>l.xs[0]))};
}

// Mistakes OCR often makes that do not change how many letters there are, so every x stays right.
const fixChord=s=>s.replace(/^([A-G][#b♯♭]?(?:maj|min|sus|dim|aug|add|m|\d|\+)*)[Il|!\\]([A-G][#b♯♭]?)$/,'$1/$2');
const fixWords=t=>t.replace(/(^|\s)[|!l](?=\s|$)/g,'$1I').replace(/(^|\s)[|!](?=['’]\w)/g,'$1I');

// The chords of a line that is a chord line, or null. Mostly chords with a scrap or two among them
// (OCR cannot read every chord) counts if the gaps are as wide as chords are spaced; the scraps are kept for the person to fix.
function chordsOf(l){
 // a lone lowercase letter among chords is a chord whose capital was read small
 const tk=[...l.t.matchAll(/\S+/g)].map(r=>({s:fixChord(r[0]),x:l.xs[r.index]}));
 const isChord=c=>chordTokens({t:c.s,xs:[0]});
 const chords=tk.filter(isChord);
 if(!chords.length)return null;
 for(const c of tk)if(!isChord(c)&&/^[a-g][#b]?$/.test(c.s)){c.s=c.s[0].toUpperCase()+c.s.slice(1);chords.push(c)}
 const scrap=tk.filter(c=>!chords.includes(c)&&!/^[|x\-–\d()]+$/.test(c.s)); // bar lines and "x2" are not scraps
 if(!scrap.length)return {tk,scraps:0};
 return l.wide>1&&chords.length>=scrap.length&&scrap.every(c=>c.s.length<=6)?{tk,scraps:scrap.length}:null;
}

// The text for the Add song box: chords on the line above the words, each at the position of the letter it sits over.
function sheetText({lines,unit,left}){
 const out=[];let title='',pend=null,scraps=0,prev=null;
 const gaps=lines.slice(1).map((l,i)=>l.y-lines[i].y).sort((a,b)=>a-b),pitch=gaps[gaps.length>>1]||0;
 const row=(tk,col)=>{let s='';for(const c of tk)s=s.padEnd(Math.max(col(c.x),s.length?s.length+1:0))+c.s;return s};
 const flush=()=>{if(pend){out.push(row(pend,x=>Math.round((x-left)/unit)));pend=null}};
 for(const l of lines){
  if(prev&&pitch&&l.y-prev.y>pitch*1.6){flush();if(out.length)out.push('')} // the gap between stanzas
  prev=l;
  const c=chordsOf(l);
  if(c){flush();scraps+=c.scraps;pend=c.tk;continue}
  const t=fixWords(l.t);
  if(pend){
   out.push(row(pend,x=>{const i=l.xs.findIndex(v=>v>x+2);return i<0?t.length+1:Math.max(0,i-1)}));
   pend=null;
  }else if(!out.length&&!title&&t.length<=60&&!/^(key\s*:|\[|(pre-?)?chorus|verse|bridge|intro|outro|interlude|refrain)/i.test(t)){title=t.replace(/^\*+\s*/,'');continue} // a title above everything
  out.push(t);
 }
 flush();
 while(out[out.length-1]==='')out.pop();
 return {title,text:out.join('\n'),scraps};
}

let scanning=false;
async function readPhoto(file){
 if(!file||scanning)return;
 scanning=true;
 const asked=opened;
 const buttons=document.querySelectorAll('#photoCam,#photoPick,#ocrLang');
 buttons.forEach(b=>b.disabled=true);
 note('Getting ready…');
 try{
  const blob=await sheetImage(file);
  if(window.Android)Android.discardPhoto(); // the camera's own copy is no longer needed
  const data=await readSheet(blob,$('ocrLang').value,p=>note(`Reading the photo… ${Math.round(p*100)}%`));
  const {title,text,scraps}=sheetText(ocrLines(data));
  if(!$('addDlg').open||asked!==opened)return;
  if(!/[A-Za-z]/.test(text)){note('No text found in that photo. Try again in better light, with the sheet flat and filling the picture.');return}
  $('newText').value=text;
  if(!$('newTitle').value.trim())$('newTitle').value=title;
  preview();
  note('Reading photos is a beta feature and makes mistakes: compare each line with the sheet, chords especially.'
   +(scraps?` ${scraps} chord${scraps>1?'s':''} could not be read: look for them in the box and type them in.`:''));
 }catch(e){
  console.error(e);
  note('Could not read that photo. Try again, or paste the chords below.');
 }finally{
  if(window.Android)Android.discardPhoto();
  buttons.forEach(b=>b.disabled=false);scanning=false;
 }
}
for(const id of ['photoCam','photoPick'])$(id).onchange=e=>readPhoto(e.target.files[0]).finally(()=>e.target.value='');
