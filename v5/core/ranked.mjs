// 並べた記録（6.18.0）：値を足すたびに、大きさの順の場所へ入れておく。割合の境目・まん中・順位を、毎回全部を並べ直さずに出す。
// 前は、1レース予想するたびに過去の全レースを何度も並べ直していて、レースが増えるほど1レースあたりの計算も重くなっていた（記録が4倍で、全体の計算は7倍）。
// 使い方は普通の配列と同じ（足した順に並ぶ）。大きさの順は .s に持つ。
export class Ranked extends Array{
  static get [Symbol.species](){return Array} // slice・filter などは普通の配列を返す
  constructor(){super();Object.defineProperty(this,'s',{value:[],writable:true,enumerable:false})}
  push(...vals){for(const v of vals){super.push(v);const s=this.s,i=upper(s,v);if(i===s.length)s.push(v);else s.splice(i,0,v)}return this.length}
  copy(){const c=new Ranked(),add=Array.prototype.push;for(let i=0;i<this.length;i++)add.call(c,this[i]);c.s=this.s.slice();return c}
}
// 並んだ配列での位置：lower＝x より小さい数、upper＝x 以下の数
export function lower(s,x){let lo=0,hi=s.length;while(lo<hi){const m=(lo+hi)>>1;if(s[m]<x)lo=m+1;else hi=m}return lo}
export function upper(s,x){let lo=0,hi=s.length;while(lo<hi){const m=(lo+hi)>>1;if(s[m]<=x)lo=m+1;else hi=m}return lo}
export const sorted=a=>a.s||[...a].sort((p,q)=>p-q);
// 下から p の割合の値（間は直線でつなぐ）。空なら null
export function quant(a,p){const x=sorted(a);if(!x.length)return null;const i=(x.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return x[lo]+(x[hi]-x[lo])*(i-lo)}
export function median(a){const x=sorted(a);if(!x.length)return null;const m=x.length>>1;return x.length%2?x[m]:(x[m-1]+x[m])/2}

const NONE=new Ranked();
// 分け方（車立て・組など）ごとの記録。分け方の見出しは文字か数
export class Hist{
  constructor(){this.all=new Ranked();this.by=new Map()}
  add(v,...groups){this.all.push(v);for(const g of groups){let a=this.by.get(g);if(!a)this.by.set(g,a=new Ranked());a.push(v)}return this}
  of(g){return this.by.get(g)||NONE}
  get length(){return this.all.length}
  copy(){const c=new Hist();c.all=this.all.copy();for(const [k,v] of this.by)c.by.set(k,v.copy());return c}
}
