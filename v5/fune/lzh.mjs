// LZH（LHA）をほどく（6.53.0）：公式サイトが配っている番組表・競走成績のファイルを読むため。外の部品は使わない。
//  対応する縮め方：-lh0-（そのまま）・-lh4-〜-lh7-。書庫の見出しは、形0・1・2。
//  ほどいた中身は、ファイルに書かれた検査の数（CRC）と合わなければ使わない（途中で切れた・壊れた・読み方がちがう、のどれでも気づける）
const CRC=(()=>{const t=new Uint16Array(256);for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=c&1?c>>>1^0xA001:c>>>1;t[i]=c}return t})();
export const crc16=b=>{let c=0;for(let i=0;i<b.length;i++)c=c>>>8^CRC[(c^b[i])&255];return c};
const MAX=8e6; // ほどいた大きさの上限（1日分は1MBほど）
// 1ビットずつ、上の桁から読む。終わりを過ぎたら0
class Bits{
  constructor(b){this.b=b;this.p=0;this.v=0;this.n=0}
  fill(k){while(this.n<k){this.v=(this.v<<8|(this.p<this.b.length?this.b[this.p]:0))>>>0;this.p++;this.n+=8;if(this.p>this.b.length+8)throw Error('途中で切れています')}}
  peek(k){if(!k)return 0;this.fill(k);return this.v>>>this.n-k&(1<<k)-1}
  skip(k){this.fill(k);this.n-=k;this.v&=(2**this.n-1)}
  get(k){const x=this.peek(k);this.skip(k);return x}
}
// 符号の長さの並び → 読み取りの木
function tree(len){
  const count=new Array(17).fill(0);for(const l of len)if(l)count[l]++;let code=0;const next=new Array(18).fill(0);for(let i=1;i<=16;i++){code=code+count[i-1]*(i>1)<<1;next[i]=code}
  let sum=0;for(let i=1;i<=16;i++)sum+=count[i]*2**(16-i);if(sum!==65536)throw Error('符号の表が合いません');
  const T=[[null,null]];len.forEach((l,s)=>{if(!l)return;const c=next[l]++;let at=0;for(let i=l-1;i>=0;i--){const b=c>>i&1;if(i===0)T[at][b]=-1-s;else{if(T[at][b]==null){T.push([null,null]);T[at][b]=T.length-1}at=T[at][b]}}});return T;
}
const read=(B,t)=>{if(typeof t==='number')return t;let at=0;for(;;){at=t[at][B.get(1)];if(at==null)throw Error('符号が読めません');if(at<0)return -1-at}};
const only=len=>{const u=len.reduce((n,l)=>n+(l>0),0);return u};
function lens(B,nn,bit,special){ // 位置と、文字の符号の「長さ」の表
  const n=B.get(bit);if(!n)return B.get(bit);if(n>nn)throw Error('符号の表が大きすぎます');
  const L=new Array(nn).fill(0);let i=0;while(i<n){let c=B.peek(3);if(c===7){let k=3;B.skip(3);while(B.get(1))if(++k,++c>16)throw Error('符号の表が合いません');}else B.skip(3);L[i++]=c;if(i===special){let z=B.get(2);while(z-->0)L[i++]=0}}
  return tree(L);
}
function chars(B,pt){
  const n=B.get(9);if(!n)return B.get(9);if(n>510)throw Error('符号の表が大きすぎます');
  const L=new Array(510).fill(0);let i=0;while(i<n){const c=read(B,pt);if(c<=2){let z=c===0?1:c===1?B.get(4)+3:B.get(9)+20;i+=z}else L[i++]=c-2}if(i>510)throw Error('符号の表が合いません');
  return tree(L);
}
function lh(data,size,dic){
  const B=new Bits(data),out=new Uint8Array(size),np=dic>=15?dic===16?17:16:14,pb=dic>=15?5:4;let at=0,left=0,C=0,P=0;
  while(at<size){
    if(!left){left=B.get(16);if(!left)throw Error('区切りの大きさが0です');C=chars(B,lens(B,19,5,3));P=lens(B,np,pb,-1)}
    left--;const c=read(B,C);if(c<256){out[at++]=c;continue}
    let n=c-253,j=read(B,P);if(j>1)j=(1<<j-1)+B.get(j-1);let from=at-j-1;while(n-->0&&at<size){out[at]=from<0?32:out[from];at++;from++}
  }
  return out;
}
const DIC={'-lh4-':12,'-lh5-':13,'-lh6-':15,'-lh7-':16};
// 書庫の中のファイルを、順に返す：[{name,data}]
export function unlzh(buf){
  const b=buf instanceof Uint8Array?buf:new Uint8Array(buf),u16=p=>b[p]|b[p+1]<<8,u32=p=>(u16(p)|u16(p+2)<<16)>>>0,out=[],latin=(p,n)=>String.fromCharCode(...b.subarray(p,p+n));let p=0;
  while(p<b.length&&b[p]!==0){
    const method=latin(p+2,5),level=b[p+20];if(!/^-l[hz][0-9ds]-$/.test(method))throw Error('LZH の形ではありません');
    let packed=u32(p+7),size=u32(p+11),name='',crc,start;
    if(level===0||level===1){const h=b[p]+2,k=b[p+21];name=latin(p+22,k);crc=u16(p+22+k);start=p+h;if(level===1){let e=u16(start-2);while(e){if(b[start]===1)name=latin(start+1,e-3);start+=e;packed-=e;e=u16(start-2)}}}
    else if(level===2){crc=u16(p+21);start=p+u16(p);let q=p+24,e=u16(q);while(e){if(b[q+2]===1)name=latin(q+3,e-3);q+=e;e=u16(q)}}
    else throw Error('この形の見出し（'+level+'）は読めません');
    if(size>MAX||packed<0||start+packed>b.length)throw Error('ファイルが途中で切れています');
    const body=b.subarray(start,start+packed);let data;
    if(method==='-lh0-'||method==='-lz4-')data=body.slice();else if(DIC[method])data=lh(body,size,DIC[method]);else if(method==='-lhd-'){p=start+packed;continue}else throw Error('この縮め方（'+method+'）は読めません');
    if(data.length!==size||crc16(data)!==crc)throw Error('ほどいた中身が、検査の数と合いません');
    out.push({name:name.replace(/^.*[\\/]/,''),data});p=start+packed;
  }
  if(!out.length)throw Error('中身がありません');return out;
}
// ほどいて、日本語（シフトJIS）の文字にする
export function textOf(buf){let D;try{D=new TextDecoder('shift_jis')}catch{throw Error('この端末では、日本語（シフトJIS）の文字を読めません')}return unlzh(buf).map(f=>D.decode(f.data)).join('\n')}
