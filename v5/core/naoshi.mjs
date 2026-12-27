// 見込みの直し（6.40.0）：買う時に出した見込み（100円あたり）が、締切後に計算し直した見込みとどれだけずれるかを、前のレースから学んで直す。
//  良く見えたレースを選ぶと、たまたま良く見えただけのレースが混ざるので、見込みは必ず甘くなる。とくに票が少ないレースで甘い。
//  12/27までの221レース：買うレースは、見込み92円に対して本当は85円。票が少ないレースでは93円→81円、多いレースでは94円→89円
//  ・ずれ＝人の手で決めた値を使わず、見込みの大きさ・3連単の票数・1番人気の集まりから、ベイズの線形回帰で出す。記録が無いうちは直さない（ずれ0から始まる）
//  ・使うのは買う側だけ。予想には使わない
import {solve} from './stat.mjs';
const K=3;
export const naoX=(said,votes,fav)=>[said/10-8,Math.log((votes>0?votes:1.2e5)/1.2e5),5*(fav-.25)];
export class Naoshi{
  constructor(lam=10){this.lam=lam;this.n=0;this.m=[0,0,0];this.e=0;this.S=[0,1,2].map(()=>[0,0,0]);this.b=[0,0,0]}
  copy(){return Object.assign(Object.create(Naoshi.prototype),this,{m:[...this.m],S:this.S.map(r=>[...r]),b:[...this.b]})}
  // 1レース分を学ぶ。x：買う時の様子、said：買う時の見込み（円）、real：締切後に計算し直した見込み（円）
  add(x,said,real){
    if(!Number.isFinite(said)||!Number.isFinite(real))return;const y=real-said,n=++this.n,d=x.map((v,i)=>v-this.m[i]),dy=y-this.e;for(let i=0;i<K;i++)this.m[i]+=d[i]/n;this.e+=dy/n;
    for(let i=0;i<K;i++){this.b[i]+=d[i]*(y-this.e);for(let j=0;j<K;j++)this.S[i][j]+=d[i]*(x[j]-this.m[j])}this.w=null;
  }
  // 直した見込み（円）
  say(x,said){
    if(!this.n)return said;const w=this.w||(this.w=[...solve(this.S.map((r,i)=>Float64Array.from(r,(v,j)=>v+(i===j?this.lam:0))),Float64Array.from(this.b))]);
    return Math.max(1,said+this.e*this.n/(this.n+this.lam)+x.reduce((a,v,i)=>a+w[i]*(v-this.m[i]),0));
  }
}
