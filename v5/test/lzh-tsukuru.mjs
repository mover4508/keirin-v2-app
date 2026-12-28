// 試験用：LZH に詰め込む側（LHA の lh5 の決まりどおり。ほどく側の fune/lzh.mjs とは別に書いたもの）
const crc=b=>{let c=0;for(const x of b){c^=x;for(let k=0;k<8;k++)c=c&1?c>>1^0xA001:c>>1}return c};
const count=L=>{const m=new Map();for(const x of L)m.set(x,(m.get(x)||0)+1);return m};
function lengths(freq){ // 符号の長さ（16まで）
  let f=new Map([...freq].filter(([,v])=>v));if(f.size===1)return new Map([[[...f.keys()][0],0]]);
  for(;;){const L=new Map([...f.keys()].map(k=>[k,0]));let h=[...f].map(([k,v])=>[v,[k]]);while(h.length>1){h.sort((a,b)=>a[0]-b[0]);const [a,b]=h.splice(0,2),k=[...a[1],...b[1]];for(const x of k)L.set(x,L.get(x)+1);h.push([a[0]+b[0],k])}
    if(Math.max(...L.values())<=16)return L;f=new Map([...f].map(([k,v])=>[k,(v>>1)+1]))}
}
const codes=L=>{let c=0;const out=new Map();for(let l=1;l<=16;l++){for(const s of [...L.keys()].filter(k=>L.get(k)===l).sort((a,b)=>a-b))out.set(s,[c++,l]);c*=2}return out};
class W{constructor(){this.b=[]}put(v,n){for(let i=n-1;i>=0;i--)this.b.push(Math.floor(v/2**i)&1)}bytes(){const o=new Uint8Array(Math.ceil(this.b.length/8));this.b.forEach((x,i)=>{if(x)o[i>>3]|=128>>(i&7)});return o}}
function tokens(d){
  const last=new Map(),out=[];let i=0;const key=q=>d[q]*65536+(d[q+1]??0)*256+(d[q+2]??0);
  while(i<d.length){let bn=0,bp=0;const c=last.get(key(i))||[];for(let k=c.length-1;k>=0&&k>c.length-20;k--){const j=c[k];if(i-j>8190)break;let n=0;while(n<256&&i+n<d.length&&d[j+n]===d[i+n])n++;if(n>bn){bn=n;bp=i-j-1}}
    const n=bn>=3?bn:1;out.push(n===1?[d[i],null]:[253+n,bp]);for(let q=i;q<i+n;q++){const k=key(q);(last.get(k)||last.set(k,[]).get(k)).push(q)}i+=n}
  return out;
}
const slot=p=>p?32-Math.clz32(p):0;
function ptlen(w,L,bit,special){
  if(L.size===1){w.put(0,bit);w.put([...L.keys()][0],bit);return}const n=Math.max(...L.keys())+1;w.put(n,bit);
  for(let i=0;i<n;){const k=L.get(i++)||0;if(k<=6)w.put(k,3);else w.put(2**(k-3)-2,k-3);if(i-1===special){let z=0;while(z<3&&i<n&&!(L.get(i)||0)){i++;z++}w.put(z,2)}}
}
function block(w,T){
  const C=lengths(count(T.map(t=>t[0]))),S=T.filter(t=>t[1]!=null).map(t=>slot(t[1])),P=S.length?lengths(count(S)):new Map([[0,0]]);w.put(T.length,16);
  if(C.size===1){w.put(0,5);w.put(0,5);w.put(0,9);w.put([...C.keys()][0],9)}
  else{const n=Math.max(...C.keys())+1,R=[];for(let i=0;i<n;){const k=C.get(i++)||0;if(k){R.push([k+2,0,0]);continue}let z=1;while(i<n&&!(C.get(i)||0)){i++;z++}while(z>0){if(z<=2){for(;z;z--)R.push([0,0,0])}else if(z<=18){R.push([1,z-3,4]);z=0}else if(z===19){R.push([0,0,0],[1,15,4]);z=0}else{const q=Math.min(z,531);R.push([2,q-20,9]);z-=q}}}
    const TL=lengths(count(R.map(r=>r[0]))),tc=codes(TL);ptlen(w,TL,5,2);w.put(n,9);for(const [s,v,b] of R){if(tc.size)w.put(...tc.get(s));if(b)w.put(v,b)}}
  ptlen(w,P,4,-1);const cc=codes(C),pc=codes(P);for(const [c,p] of T){if(cc.size)w.put(...cc.get(c));if(p!=null){const s=slot(p);if(pc.size)w.put(...pc.get(s));if(s>1)w.put(p-2**(s-1),s-1)}}
}
const le=(v,n)=>Array.from({length:n},(_,i)=>Math.floor(v/256**i)&255),str=s=>[...s].map(c=>c.charCodeAt(0));
export function lzh(name,d,{level=0,store=false}={}){
  let body;if(store)body=d;else{const w=new W(),T=tokens(d);for(let i=0;i<T.length;i+=16000)block(w,T.slice(i,i+16000));body=w.bytes()}
  const n=str(name),m=str(store?'-lh0-':'-lh5-'),sum=h=>h.reduce((a,b)=>a+b,0)&255,out=(...p)=>Uint8Array.from(p.flatMap(x=>Array.from(x)));
  if(level===0){const h=[...m,...le(body.length,4),...le(d.length,4),...le(0,4),0x20,0,n.length,...n,...le(crc(d),2)];return out([h.length,sum(h)],h,body,[0])}
  if(level===1){const h=[...m,...le(body.length+5,4),...le(d.length,4),...le(0,4),0x20,1,n.length,...n,...le(crc(d),2),85,...le(5,2)];return out([h.length,sum(h)],h,[0x40,1,2,0,0],body,[0])}
  const e=[1,...n],h=[...m,...le(body.length,4),...le(d.length,4),...le(0,4),0x20,2,...le(crc(d),2),85,...le(e.length+2,2),...e,0,0];return out(le(h.length+2,2),h,body,[0]);
}
