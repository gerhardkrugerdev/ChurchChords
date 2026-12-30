// Reads a .docx into the same {t, xs} lines that the PDF reader produces.
// A .docx has no positions, so x is measured from the fonts to keep chords above their words.

async function unzip(buf,wanted){
 const v=new DataView(buf),out={};
 let end=buf.byteLength-22;
 while(end>=0&&v.getUint32(end,true)!==0x06054b50)end--;
 if(end<0)throw new Error('not a zip');
 let p=v.getUint32(end+16,true);
 for(let n=v.getUint16(end+10,true);n>0;n--){
  const method=v.getUint16(p+10,true),size=v.getUint32(p+20,true),nl=v.getUint16(p+28,true),at=v.getUint32(p+42,true);
  const file=new TextDecoder().decode(new Uint8Array(buf,p+46,nl));
  p+=46+nl+v.getUint16(p+30,true)+v.getUint16(p+32,true);
  if(!wanted.includes(file))continue;
  let data=new Blob([new Uint8Array(buf,at+30+v.getUint16(at+26,true)+v.getUint16(at+28,true),size)]);
  if(method===8)data=await new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
  out[file]=await data.text();
 }
 return out;
}

async function readDocxLines(file){
 const zip=await unzip(await file.arrayBuffer(),['word/document.xml','word/styles.xml']);
 const xml=s=>new DOMParser().parseFromString(s,'application/xml');
 const kids=(e,n)=>e?[...e.children].filter(c=>c.localName===n):[];
 const kid=(e,n)=>kids(e,n)[0];
 const val=(e,a='val')=>e?[...e.attributes].find(x=>x.localName===a)?.value:undefined;
 const fontOf=rPr=>({name:val(kid(rPr,'rFonts'),'ascii'),size:+val(kid(rPr,'sz'))/2||undefined,bold:kid(rPr,'b')?val(kid(rPr,'b'))!=='0':undefined});
 const over=(...f)=>f.reduce((a,b)=>{for(const k in b)if(b[k]!==undefined)a[k]=b[k];return a},{});

 const styles={};let base={name:'Calibri',size:11,bold:false},normal='';
 if(zip['word/styles.xml']){
  const root=xml(zip['word/styles.xml']).documentElement;
  base=over(base,fontOf(kid(kid(kid(root,'docDefaults'),'rPrDefault'),'rPr')));
  for(const s of kids(root,'style')){
   const id=val(s,'styleId');
   styles[id]={parent:val(kid(s,'basedOn')),font:fontOf(kid(s,'rPr'))};
   if(val(s,'type')==='paragraph'&&val(s,'default')==='1')normal=id;
  }
 }
 const styleFont=(id,depth=0)=>styles[id]&&depth<10?over(styleFont(styles[id].parent,depth+1),styles[id].font):{};

 const ctx=document.createElement('canvas').getContext('2d');
 const doc=xml(zip['word/document.xml']),out=[];
 for(const p of doc.getElementsByTagNameNS('*','p')){
  if(inFallback(p))continue;
  const pPr=kid(p,'pPr'),para=over({},base,styleFont(val(kid(pPr,'pStyle'))||normal));
  const stops=kids(kid(pPr,'tabs'),'tab').filter(t=>val(t)!=='clear').map(t=>val(t,'pos')/15).sort((a,b)=>a-b);
  const ind=kid(pPr,'ind'),left=(+val(ind,'left')||+val(ind,'start')||0)/15;
  let t='',xs=[],x=left;
  const push=()=>{out.push({t:t.replace(/♯/g,'#').replace(/♭/g,'b'),xs});t='';xs=[];x=left};
  const put=(c,w)=>{t+=c;xs.push(x);x+=w};
  const walk=(e,font)=>{
   for(const c of e.children){
    const n=c.localName;
    if(n==='pPr'||n==='rPr'||n==='p'||n==='Fallback'||n==='del')continue;
    if(n==='r'){const rPr=kid(c,'rPr');walk(c,over({},para,styleFont(val(kid(rPr,'rStyle'))),fontOf(rPr)))}
    else if(n==='t'){
     ctx.font=`${font.bold?'bold ':''}${font.size*4/3}px "${font.name}"`;
     for(const ch of c.textContent)for(const u of ch.split(''))put(u,ctx.measureText(u).width);
    }
    // default tab stops are every half inch (48px)
    else if(n==='tab')put(' ',(stops.find(s=>s>x+1)??(Math.floor(x/48+.01)+1)*48)-x);
    else if(n==='br'||n==='cr')push();
    else walk(c,font);
   }
  };
  walk(p,para);
  push();
 }
 return out.filter(l=>l.t.trim());

 function inFallback(e){for(;e;e=e.parentElement)if(e.localName==='Fallback')return true;return false}
}
