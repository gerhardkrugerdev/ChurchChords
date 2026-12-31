// Guitar chord shapes for Play mode. A shape is six frets from the low E string to the high E; x is not played.

// The usual first-position fingerings.
const OPEN_SHAPES={
 C:'x32010',C7:'x32310',Cmaj7:'x32000',Cadd9:'x32033',Csus2:'x30033',Csus4:'x33011',
 D:'xx0232',Dm:'xx0231',D7:'xx0212',Dm7:'xx0211',Dmaj7:'xx0222',Dsus2:'xx0230',Dsus4:'xx0233',
 E:'022100',Em:'022000',E7:'020100',Em7:'022030',Emaj7:'021100',Esus4:'022200',
 Fmaj7:'xx3210',Fsus2:'xx3011',
 G:'320003',G7:'320001',Gmaj7:'320002',Gsus4:'330013',Gadd9:'320203',
 A:'x02220',Am:'x02210',A7:'x02020',Am7:'x02010',Amaj7:'x02120',Asus2:'x02200',Asus4:'x02230',A7sus4:'x02030',
 B7:'x21202',
 'C/E':'032010','C/G':'332010','D/F#':'200232','D/A':'x00232','E/G#':'4x2100','F/A':'x03211','F/C':'x33211',
 'G/B':'x20003','G/D':'xx0003','A/C#':'x42220','Am/G':'302210','Em/D':'xx0000'
};
// Movable shapes, written for the open E and A chords: [root on the low E string, root on the A string].
const MOVABLE={
 '':['022100','x02220'],m:['022000','x02210'],7:['020100','x02020'],m7:['020000','x02010'],maj7:['021100','x02120'],
 sus2:[null,'x02200'],sus4:['022200','x02230'],'7sus4':['020200','x02030'],6:['022120','x02222'],m6:['022020','x02212'],
 add9:['024100','x02420'],madd9:['024000','x02410'],9:[null,'x02423'],5:['022xxx','x022xx'],
 dim:[null,'x0121x'],dim7:[null,'x01212'],m7b5:[null,'x01013'],aug:[null,'x03221']
};
const PITCH={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const pitchClass=n=>(PITCH[n[0]]+(n[1]==='#'?1:n[1]==='b'?11:0))%12;
const SHAPE_NOTES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

// A chord's shape as {frets, plain, bass}, or null. plain: a simpler chord's shape is shown;
// bass: the note after the slash, when the shape leaves it out.
function shapeFor(name){
 const m=name.match(/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?)(m7?)?)?$/);if(!m)return null;
 const root=pitchClass(m[1]),bass=m[3]||'';
 let q=m[2].replace(/[()]/g,'').replace(/^min/,'m').replace('°','dim').replace('+','aug');
 q={maj:'',sus:'sus4',2:'sus2',4:'sus4',add2:'add9',madd2:'madd9'}[q]??q;
 const open=n=>OPEN_SHAPES[SHAPE_NOTES[root]+n];
 if(bass){
  const slash=OPEN_SHAPES[SHAPE_NOTES[root]+q+'/'+SHAPE_NOTES[pitchClass(bass)]];
  if(slash)return {frets:slash,plain:false,bass:''};
 }
 let use=q;
 if(!(use in MOVABLE)&&!open(use)) // no shape for this one: the nearest simpler chord
  use=/^maj/.test(q)?'maj7':/^m(?!aj)/.test(q)?(/7|9|11|13/.test(q)?'m7':'m'):/sus/.test(q)?'sus4':/^(7|9|11|13)/.test(q)?'7':/^dim/.test(q)?'dim':'';
 let frets=open(use);
 if(!frets){
  const at=[(root+8)%12,(root+3)%12]; // the fret of the root on the E and A strings
  const [fret,shape]=MOVABLE[use].map((s,i)=>[at[i],s]).filter(x=>x[1]).sort((a,b)=>a[0]-b[0])[0];
  frets=[...shape].map(c=>c==='x'?'x':(+c+fret).toString(36)).join(''); // base 36 keeps one character per string
 }
 return {frets,plain:use!==q,bass};
}

// The chord box, as SVG.
function diagram(frets){
 const at=[...frets].map(c=>c==='x'?-1:parseInt(c,36)),held=at.filter(f=>f>0);
 const first=Math.max(0,...held)<=4?1:Math.min(...held),x=i=>14+i*12,y=f=>18+(f-first+.5)*14;
 let out=`<svg viewBox="-8 0 104 92" aria-hidden="true"><path fill="none" stroke="currentColor" d="`;
 for(let i=0;i<6;i++)out+=`M${x(i)} 18v70`;
 for(let f=0;f<6;f++)out+=`M14 ${18+f*14}h60`;
 out+=`"/>`+(first===1?'<path stroke="currentColor" stroke-width="4" d="M13 17h62"/>':`<text x="76" y="29">${first}fr</text>`);
 at.forEach((f,i)=>out+=f>0?`<circle cx="${x(i)}" cy="${y(f)}" r="5"/>`:`<text x="${x(i)}" y="12" text-anchor="middle">${f?'×':'○'}</text>`);
 return out+'</svg>';
}
