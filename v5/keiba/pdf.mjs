// PDFから、文字とその場所を取り出す（6.58.0）。JRA公式が配っている「年度別全成績」を読むための部品。通信はしない。ほかの道具（poppler など）は使わない
//  できること：縮めてあるもの（FlateDecode）・まとめてある部品（ObjStm）・文字の対応表（ToUnicode）・日本語の決まった並び（90ms-RKSJ・UniJIS-UTF16/UCS2・Identity）
//  文字の対応表が無いときは、番号のまま返す（u:false）。同じ書体の中では同じ番号なので、見分けるのには使える
import fs from 'node:fs';
import zlib from 'node:zlib';
// 日本語の決まった番号表（moji.txt）。使うときに1回だけ読む。画数の多い字も、使いやすい形（NFKC）にそろえる
let MOJI=null;
export function mojiOf(c){if(!MOJI){MOJI=new Map();for(const l of fs.readFileSync(new URL('./moji.txt',import.meta.url),'utf8').split('\n')){const i=l.indexOf('\t');if(l[0]==='#'||i<1)continue;const a=+l.slice(0,i);[...l.slice(i+1)].forEach((x,k)=>MOJI.set(a+k,x))}}return MOJI.get(c)??null}
const WS=/[\0\t\n\f\r ]/,DEL=/[\0\t\n\f\r ()<>[\]{}/%]/;
class Name{constructor(v){this.v=v}}
class Ref{constructor(n){this.n=n}}
class Op{constructor(v){this.v=v}}
// 1つずつ読む（数・名前・文字列・並び・表・命令）。s は1文字＝1バイトの文字列
class Lexer{
  constructor(s,i=0){this.s=s;this.i=i}
  skip(){const s=this.s;for(;;){while(this.i<s.length&&WS.test(s[this.i]))this.i++;if(s[this.i]==='%'){while(this.i<s.length&&s[this.i]!=='\n'&&s[this.i]!=='\r')this.i++}else return}}
  next(){this.skip();const s=this.s,c=s[this.i];if(c===undefined)return undefined;
    if(c==='/'){let j=++this.i;while(j<s.length&&!DEL.test(s[j]))j++;const v=s.slice(this.i,j).replace(/#([0-9a-fA-F]{2})/g,(_,h)=>String.fromCharCode(parseInt(h,16)));this.i=j;return new Name(v)}
    if(c==='(')return this.str();
    if(c==='<'){if(s[this.i+1]==='<'){this.i+=2;const d={};for(;;){this.skip();if(s.startsWith('>>',this.i)){this.i+=2;return d}const k=this.next();if(k===undefined)return d;if(!(k instanceof Name))continue;d[k.v]=this.obj()}}
      const j=s.indexOf('>',this.i);let h=s.slice(this.i+1,j<0?s.length:j).replace(/[^0-9a-fA-F]/g,'');this.i=j<0?s.length:j+1;if(h.length%2)h+='0';let o='';for(let k=0;k<h.length;k+=2)o+=String.fromCharCode(parseInt(h.substr(k,2),16));return o}
    if(c==='['){this.i++;const a=[];for(;;){this.skip();if(s[this.i]===']'){this.i++;return a}const v=this.obj();if(v===undefined)return a;a.push(v)}}
    if(c===']'||c==='}'||c==='{'||c===')'||c==='>'){this.i++;return new Op(c)}
    let j=this.i;while(j<s.length&&!DEL.test(s[j]))j++;const t=s.slice(this.i,j);this.i=j;return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)?+t:t==='true'?true:t==='false'?false:t==='null'?null:new Op(t)}
  // 「12 0 R」（ほかの部品を指す）をまとめて読む
  obj(){const v=this.next();if(typeof v==='number'&&Number.isInteger(v)&&v>=0){const m=/^[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+R(?![A-Za-z0-9])/.exec(this.s.substr(this.i,24));if(m){this.i+=m[0].length;return new Ref(v)}}return v}
  str(){const s=this.s;let o='',d=1;this.i++;while(this.i<s.length){const c=s[this.i++];if(c==='\\'){const e=s[this.i++];if(e==='n')o+='\n';else if(e==='r')o+='\r';else if(e==='t')o+='\t';else if(e==='b')o+='\b';else if(e==='f')o+='\f';else if(e>='0'&&e<='7'){let q=e;while(q.length<3&&s[this.i]>='0'&&s[this.i]<='7')q+=s[this.i++];o+=String.fromCharCode(parseInt(q,8)&255)}else if(e==='\r'){if(s[this.i]==='\n')this.i++}else if(e!=='\n')o+=e}else if(c==='('){d++;o+=c}else if(c===')'){if(!--d)return o;o+=c}else o+=c}return o}
}
const bytes=s=>Buffer.from(s,'latin1');
function inflate(b){try{return zlib.inflateSync(b,{maxOutputLength:80e6})}catch{return zlib.inflateSync(b,{finishFlush:zlib.constants.Z_SYNC_FLUSH,maxOutputLength:80e6})}}
export class Pdf{
  constructor(buf){
    const s=this.s=Buffer.from(buf).toString('latin1');if(!s.startsWith('%PDF-'))throw Error('PDFではありません');if(/\/Encrypt\s+\d+\s+\d+\s+R/.test(s))throw Error('暗号のかかったPDFです');
    this.at=new Map();this.memo=new Map();const re=/(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj\b/g;let m;while(m=re.exec(s))this.at.set(+m[1],{i:re.lastIndex});
    // まとめてある部品をほどく
    for(const [n] of [...this.at]){const e=this.at.get(n);if(e.v!==undefined)continue;const h=s.substr(e.i,300);if(!/\/ObjStm/.test(h))continue;const o=this.load(n);if(o?.stream===undefined||o.d.Type?.v!=='ObjStm')continue;const t=this.data(o).toString('latin1'),L=new Lexer(t),N=this.get(o.d.N),first=this.get(o.d.First),idx=[];for(let k=0;k<N;k++)idx.push([L.next(),L.next()]);
      for(const [num,off] of idx)if(!this.at.has(num))this.at.set(num,{v:new Lexer(t,first+off).obj()})}
  }
  get(x){let k=0;while(x instanceof Ref&&k++<20)x=this.load(x.n);return x}
  load(n){if(this.memo.has(n))return this.memo.get(n);const e=this.at.get(n);if(!e)return null;if(e.v!==undefined)return e.v;this.memo.set(n,null);const L=new Lexer(this.s,e.i),v=L.obj();let r=v;L.skip();
    if(v&&typeof v==='object'&&this.s.startsWith('stream',L.i)){let i=L.i+6;if(this.s[i]==='\r')i++;if(this.s[i]==='\n')i++;let len=v.Length instanceof Ref?this.load(v.Length.n):v.Length;if(!(len>=0)||!/^\s*endstream/.test(this.s.substr(i+len,20))){const j=this.s.indexOf('endstream',i);len=(j<0?this.s.length:j)-i}r={d:v,stream:[i,len]}}
    this.memo.set(n,r);return r}
  data(o){let b=bytes(this.s.substr(o.stream[0],o.stream[1]));const F=[this.get(o.d.Filter)??[]].flat().map(f=>this.get(f)?.v),P=[this.get(o.d.DecodeParms)??[]].flat().map(p=>this.get(p));
    F.forEach((f,i)=>{if(f==='FlateDecode'||f==='Fl')b=unpredict(inflate(b),P[i],this);else if(f==='ASCIIHexDecode')b=Buffer.from(b.toString('latin1').replace(/>[\s\S]*$/,'').replace(/[^0-9a-fA-F]/g,''),'hex');else if(f==='ASCII85Decode')b=a85(b.toString('latin1'));else throw Error('ほどけない縮め方です（'+f+'）')});return b}
  dict(o){o=this.get(o);return o?.stream?o.d:o}
  pages(){const root=[...this.at.keys()].map(n=>this.dict(new Ref(n))).filter(d=>d?.Type?.v==='Catalog').at(-1),out=[],walk=(r,inh)=>{const d=this.dict(r);if(!d)return;const I={Resources:d.Resources??inh.Resources,MediaBox:d.MediaBox??inh.MediaBox,Rotate:d.Rotate??inh.Rotate};if(d.Kids){if(out.length<500)for(const k of this.get(d.Kids)||[])walk(k,I)}else if(d.Type?.v==='Page')out.push({...d,...I})};if(root)walk(root.Pages,{});return out}
  // 1ページの文字：[{t:文字, x, y（上が大きい）, w:幅, s:大きさ, f:書体の番号, u:対応表があったか}]
  text(page){const out=[],C=this.get(page.Contents),L=(Array.isArray(C)?C:[page.Contents]).map(c=>this.get(c)).filter(c=>c?.stream);this.run(L.map(c=>this.data(c).toString('latin1')).join('\n'),this.dict(page.Resources)||{},[1,0,0,1,0,0],out,0);return out}
  font(res,name){const r=this.dict(res.Font)?.[name],key=r instanceof Ref?r.n:null;this.fonts??=new Map();if(key!=null&&this.fonts.has(key))return this.fonts.get(key);const f=makeFont(this,this.dict(r)||{},key??name);if(key!=null)this.fonts.set(key,f);return f}
  run(src,res,ctm,out,depth){
    const X=new Lexer(src),st=[],Q=[];let tm=[1,0,0,1,0,0],lm=tm,F=null,g={ctm,fs:0,tc:0,tw:0,th:1,tl:0,rise:0,F:null};
    const show=t=>{F=g.F;if(!F||typeof t!=='string')return;for(const c of F.split(t)){const w=(c.w*g.fs+g.tc+(c.space?g.tw:0))*g.th,M=mul(tm,g.ctm),p=apply(M,0,g.rise),e=apply(M,w,g.rise),k=Math.hypot(M[2],M[3])*g.fs;if(c.t)out.push({t:c.t,x:p[0],y:p[1],w:e[0]-p[0],h:e[1]-p[1],s:k,f:F.id,u:c.u});tm=mul([1,0,0,1,F.v?0:w,F.v?-g.fs*1-g.tc:0],tm)}};
    for(let v,n=0;(v=X.next())!==undefined&&n<3e6;n++){if(!(v instanceof Op)){st.push(v);if(st.length>200)st.shift();continue}const a=st;
      switch(v.v){
        case 'q':Q.push({...g});break;case 'Q':if(Q.length)g=Q.pop();break;case 'cm':if(a.length>=6)g.ctm=mul(a.slice(-6),g.ctm);break;
        case 'BT':tm=lm=[1,0,0,1,0,0];break;case 'Tf':g.fs=+a.at(-1);g.F=this.font(res,a.at(-2)?.v);break;case 'Tc':g.tc=+a.at(-1);break;case 'Tw':g.tw=+a.at(-1);break;case 'Tz':g.th=a.at(-1)/100;break;case 'TL':g.tl=+a.at(-1);break;case 'Ts':g.rise=+a.at(-1);break;
        case 'Td':tm=lm=mul([1,0,0,1,+a.at(-2),+a.at(-1)],lm);break;case 'TD':g.tl=-a.at(-1);tm=lm=mul([1,0,0,1,+a.at(-2),+a.at(-1)],lm);break;case 'Tm':if(a.length>=6)tm=lm=a.slice(-6);break;case 'T*':tm=lm=mul([1,0,0,1,0,-g.tl],lm);break;
        case 'Tj':show(a.at(-1));break;case "'":tm=lm=mul([1,0,0,1,0,-g.tl],lm);show(a.at(-1));break;case '"':g.tw=+a.at(-3);g.tc=+a.at(-2);tm=lm=mul([1,0,0,1,0,-g.tl],lm);show(a.at(-1));break;
        case 'TJ':for(const e of a.at(-1)||[])if(typeof e==='number'){const d=-e/1000*g.fs*g.th;tm=mul([1,0,0,1,g.F?.v?0:d,g.F?.v?-e/1000*g.fs:0],tm)}else show(e);break;
        case 'gs':{const G=this.dict(this.dict(res.ExtGState)?.[a.at(-1)?.v]),f=G&&this.get(G.Font);if(f){g.fs=+f[1];g.F=makeFont(this,this.dict(f[0])||{},f[0]?.n??'gs')}break}
        case 'Do':{const o=this.get(this.dict(res.XObject)?.[a.at(-1)?.v]);if(o?.stream&&o.d.Subtype?.v==='Form'&&depth<8)this.run(this.data(o).toString('latin1'),this.dict(o.d.Resources)||res,mul((this.get(o.d.Matrix)||[1,0,0,1,0,0]).map(Number),g.ctm),out,depth+1);break}
        case 'BI':{const j=src.slice(X.i).search(/\sEI[\s]/);X.i=j<0?src.length:X.i+j+4;break}
      }st.length=0}
  }
}
const mul=(a,b)=>[a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]],apply=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
function unpredict(b,p,P){const pr=p&&P.get(p.Predictor);if(!(pr>=10))return b;const col=P.get(p.Columns)||1,n=Math.max(1,Math.ceil((P.get(p.Colors)||1)*(P.get(p.BitsPerComponent)||8)/8)),w=Math.ceil(col*(P.get(p.Colors)||1)*(P.get(p.BitsPerComponent)||8)/8),R=Math.floor(b.length/(w+1)),o=Buffer.alloc(R*w);
  for(let r=0;r<R;r++){const f=b[r*(w+1)];for(let i=0;i<w;i++){const x=b[r*(w+1)+1+i],a=i>=n?o[r*w+i-n]:0,u=r?o[(r-1)*w+i]:0,c=r&&i>=n?o[(r-1)*w+i-n]:0;let v=x;if(f===1)v+=a;else if(f===2)v+=u;else if(f===3)v+=(a+u)>>1;else if(f===4){const q=a+u-c,A=Math.abs(q-a),U=Math.abs(q-u),D=Math.abs(q-c);v+=A<=U&&A<=D?a:U<=D?u:c}o[r*w+i]=v}}return o}
function a85(s){const o=[];let t=[];for(const c of s.replace(/~>[\s\S]*$/,'').replace(/\s/g,'')){if(c==='z'&&!t.length){o.push(0,0,0,0);continue}t.push(c.charCodeAt(0)-33);if(t.length===5){let v=0;for(const x of t)v=v*85+x;o.push(v>>>24&255,v>>>16&255,v>>>8&255,v&255);t=[]}}if(t.length>1){const n=t.length;while(t.length<5)t.push(84);let v=0;for(const x of t)v=v*85+x;for(let i=0;i<n-1;i++)o.push(Math.floor(v/256**(3-i))&255)}return Buffer.from(o)}
// 文字の対応表（ToUnicode）：番号 → 文字
const uni=s=>{let o='';for(let i=0;i+1<s.length;i+=2)o+=String.fromCharCode(s.charCodeAt(i)<<8|s.charCodeAt(i+1));return o},code=s=>[...s].reduce((a,c)=>a*256+c.charCodeAt(0),0);
export function cmap(src){const M=new Map(),L=new Lexer(src),st=[];let wide=0;for(let v;(v=L.next())!==undefined;){if(!(v instanceof Op)){st.push(v);continue}
  if(v.v==='endcodespacerange')for(let i=0;i+1<st.length;i+=2){if(typeof st[i]==='string')wide=Math.max(wide,st[i].length)}
  else if(v.v==='endbfchar'){const a=st.filter(x=>typeof x==='string');for(let i=0;i+1<a.length;i+=2)M.set(code(a[i]),uni(a[i+1]))}
  else if(v.v==='endbfrange'){const a=st.filter(x=>typeof x==='string'||Array.isArray(x));for(let i=0;i+2<a.length;i+=3){const lo=code(a[i]),hi=Math.min(code(a[i+1]),lo+65535),t=a[i+2];for(let c=lo;c<=hi;c++)M.set(c,Array.isArray(t)?uni(String(t[c-lo]??'')):uni(t.slice(0,-2))+String.fromCharCode((t.charCodeAt(t.length-2)<<8|t.charCodeAt(t.length-1))+c-lo))}}
  st.length=0}
  return {M,wide}}
function makeFont(P,d,id){
  const T=P.get(d.ToUnicode),U=T?.stream?cmap(P.data(T).toString('latin1')):null,two=d.Subtype?.v==='Type0';
  if(!two){const first=P.get(d.FirstChar)||0,W=(P.get(d.Widths)||[]).map(x=>P.get(x)),enc=P.dict(d.Encoding),diff=new Map();if(enc?.Differences){let c=0;for(const x of P.get(enc.Differences))if(typeof x==='number')c=x;else diff.set(c++,glyph(x.v))}
    return {id,v:false,split:s=>[...s].map(ch=>{const c=ch.charCodeAt(0),t=U?.M.get(c)??diff.get(c);return {t:t??(c>=32?new TextDecoder('windows-1252').decode(new Uint8Array([c])):''),u:t!=null||c<127,w:(W[c-first]??500)/1000,space:c===32}})}}
  const D=P.dict((P.get(d.DescendantFonts)||[])[0])||{},E=P.get(d.Encoding),en=E instanceof Name?E.v:E?.stream?'embedded':'',dw=P.get(D.DW)??1000,W=new Map(),w=P.get(D.W)||[],v=/-V$/.test(en);
  for(let i=0;i<w.length;){const a=P.get(w[i]),b=P.get(w[i+1]);if(Array.isArray(b)){b.forEach((x,k)=>W.set(a+k,P.get(x)));i+=2}else{const x=P.get(w[i+2]);for(let c=a;c<=Math.min(b,a+70000);c++)W.set(c,x);i+=3}}
  const sj=/RKSJ/.test(en),u16=/UTF16|UCS2/.test(en),jis=!sj&&!u16&&/^(H|V|EUC)/.test(en);const japan=P.get(P.dict(D.CIDSystemInfo)?.Ordering)==='Japan1'&&/^Identity|^$/.test(en),known=!!U||sj||u16||japan;
  return {id,v,known,name:P.get(d.BaseFont)?.v,enc:en,split(s){const o=[];for(let i=0;i<s.length;){const a=s.charCodeAt(i);
    if(sj){const n=(a>=0x81&&a<=0x9f||a>=0xe0&&a<=0xfc)&&i+1<s.length?2:1,b=bytes(s.substr(i,n)),c=code(s.substr(i,n));i+=n;o.push({t:U?.M.get(c)??new TextDecoder('shift_jis').decode(b),u:true,w:n===1?.5:1,space:n===1&&a===32});continue}
    const c=a<<8|(s.charCodeAt(i+1)||0);i+=2;const t=U?.M.get(c)??(u16?String.fromCharCode(c):japan?mojiOf(c):null);o.push({t:t??'〔'+c+'〕',u:t!=null,w:(W.get(c)??dw)/1000,space:false})}return o}};
}
const GL={space:' ',zero:'0',one:'1',two:'2',three:'3',four:'4',five:'5',six:'6',seven:'7',eight:'8',nine:'9',period:'.',comma:',',hyphen:'-',minus:'-',colon:':',parenleft:'(',parenright:')',plus:'+',slash:'/',percent:'%'};
const glyph=n=>GL[n]??(/^[A-Za-z]$/.test(n)?n:/^uni([0-9A-F]{4})$/.test(n)?String.fromCharCode(parseInt(n.slice(3),16)):undefined);
// 文字を、行と欄に並べる。行：高さがほぼ同じもの。欄：間があいたら分ける（gap：文字の大きさの何倍か）
export function lines(items,{gap=.6,same=.45}={}){
  const L=[...items].sort((a,b)=>b.y-a.y||a.x-b.x),rows=[];for(const c of L){const r=rows.at(-1);if(r&&Math.abs(r.y-c.y)<=same*Math.max(r.s,c.s)){r.c.push(c);r.y=(r.y*(r.c.length-1)+c.y)/r.c.length;r.s=Math.max(r.s,c.s)}else rows.push({y:c.y,s:c.s,c:[c]})}
  return rows.map(r=>{r.c.sort((a,b)=>a.x-b.x);const cells=[];let p=null;for(const c of r.c){if(c.t===' '){continue}if(p&&c.x-(p.x+p.w)<=gap*Math.max(p.s,c.s)*.9){cells.at(-1).t+=c.t;cells.at(-1).w=c.x+c.w-cells.at(-1).x}else cells.push({t:c.t,x:c.x,w:c.w,s:c.s});p=c}return {y:r.y,s:r.s,cells}});
}
export const readPdf=buf=>{const P=new Pdf(buf);return P.pages().map(p=>P.text(p))};
