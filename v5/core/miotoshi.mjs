// 見落としの学び（6.39.0）：「結果を当てる」のではなく「オッズが見落とした所を当てる」ための学び。買う側だけで使い、予想には使わない。
//  ・みんなの予想（オッズ）の来やすさを土台に置き、出走表の項目・並びの形・新しい材料（選手コメント・総評・走り評・好気合）で、来やすさがどれだけ上下するかを結果から学ぶ。
//    組の来やすさ ∝ 土台 × exp(選手3人の項目の重みの和 ＋ 組の形の重みの和)。重みは0から始め、ベイズの逐次更新で動かす
//  ・使う強さも、証拠で決める。「見落としは無い」（土台のまま）という説と、学びの強さが違ういくつかの説を並べ、結果を当てるたびに、当てた説の信用を上げる（信用の合計は1）。
//    見落としが無ければ、信用は「無い」に集まり、買い目は変わらない。見落としがあれば、レースの数を待たずに、当てた分だけ効き始める
//  ・土台は、買う時には買う側の来やすさ、学ぶ時には締切後のオッズ（無ければ買う時のオッズ）。どのレースも、それより前の結果だけで決める
import {statFeatures,StatModel,STAT_FEATURES,TRIO_FEATURES,solve} from './stat.mjs';
import {ZAIRYO,zairyoOf} from './zairyo.mjs';

//  lams：学びの強さの説（大きいほど、ゆっくり動く）。どの強さが良いかも、結果で決まる　start：初めの信用（全部の説の合計）　share：1レースごとに、初めの信用へ少し戻す割合（あとから当たり始めた説が、また効けるように）
export const MIO=Object.freeze({lams:[100,500,3000],start:.1,share:.002,newton:2});
// 覚えておいた直し方（tilt）を、別の来やすさに掛ける
export const tilted=(p,t)=>{if(!t)return p;let z=0;const v=Float64Array.from(p,(x,i)=>{const u=x*t[i];z+=u;return u});for(let i=0;i<v.length;i++)v[i]/=z;return v};
export const MIO_NAMES=[...STAT_FEATURES,...ZAIRYO,...TRIO_FEATURES];
const DR=STAT_FEATURES.length+ZAIRYO.length,DK=DR+TRIO_FEATURES.length,LEN=TRIO_FEATURES.length;
// 組ごとの項目：選手3人の項目の和と、組の形
export function mioFeatures(race,combos,weather){
  const X=statFeatures(race,weather),Z=zairyoOf(race.riders),at=new Map(race.riders.map((r,i)=>[r.n,i])),T=StatModel.prototype.trioFeatures(race,combos,combos.map(()=>1));
  return combos.map((c,k)=>{const f=new Float64Array(DK);for(const n of c){const i=at.get(+n);if(i==null)continue;for(let j=0;j<STAT_FEATURES.length;j++)f[j]+=X[i][j];for(let j=0;j<ZAIRYO.length;j++)f[STAT_FEATURES.length+j]+=Z[i][j]}for(let j=0;j<LEN;j++)f[DR+j]=T[k][j+1];return f});
}
const tiltBy=(F,lp,th)=>{let m=-Infinity,z=0;const v=Float64Array.from(F,(f,i)=>{let u=lp[i];for(let j=0;j<th.length;j++)u+=th[j]*f[j];if(u>m)m=u;return u});for(let i=0;i<v.length;i++){v[i]=Math.exp(v[i]-m);z+=v[i]}for(let i=0;i<v.length;i++)v[i]/=z;return v};
const logs=p=>Float64Array.from(p,x=>Math.log(Math.max(x,1e-7)));
export class Mio{
  constructor(o={}){this.o={...MIO,...o};const DK=this.o.dim||MIO_NAMES.length;this.L=this.o.lams.map(lam=>({lam,mu:Float64Array.from({length:DK},(_,i)=>this.o.mu0?.[i]||0),P:Array.from({length:DK},(_,i)=>{const r=new Float64Array(DK);r[i]=lam;return r})}));
    this.w=[1-this.o.start,...this.o.lams.map(()=>this.o.start/this.o.lams.length)];this.w0=[...this.w];this.n=0;this.gain=0}
  copy(){return Object.assign(Object.create(Mio.prototype),this,{w:[...this.w],L:this.L.map(x=>({...x,mu:x.mu.slice(),P:x.P.map(r=>r.slice())}))})}
  // 買う側の来やすさ p を、見落としの学びで直す
  mix(p,F){const lp=logs(p),S=this.L.map(x=>tiltBy(F,lp,x.mu));let z=0;for(const x of p)z+=x;return Float64Array.from(p,(x,i)=>this.w[0]*x/z+S.reduce((a,q,j)=>a+this.w[j+1]*q[i],0))}
  // 結果で学ぶ。base：土台の来やすさ、y：来た組
  learn(base,F,y){
    if(y<0)return;const lp=logs(base);let z=0;for(const v of lp)z+=Math.exp(v);const p0=Math.exp(lp[y])/z,S=this.L.map(x=>tiltBy(F,lp,x.mu)),q=[p0,...S.map(s=>Math.max(s[y],1e-9))],tot=q.reduce((a,v,j)=>a+v*this.w[j],0);
    this.gain+=Math.log(tot/p0);this.w=this.w.map((w,j)=>(1-this.o.share)*w*q[j]/tot+this.o.share*this.w0[j]);this.n++;
    for(const x of this.L)this.step(x,F,lp,y);
  }
  step(x,F,lp,y){
    //  7.5.0：どの組でも0の項目は、合計に入らないので飛ばす（答えは1けたも変わらない）
    const v=Float64Array.from(x.mu),DK=v.length,N=F.length,A=[];for(let j=0;j<DK;j++)for(let i=0;i<N;i++)if(F[i][j]!==0){A.push(j);break}
    const K=A.length,e=new Float64Array(K);let H;
    for(let it=0;it<this.o.newton;it++){const p=tiltBy(F,lp,v),m=new Float64Array(DK),g=new Float64Array(DK);H=Array.from({length:DK},()=>new Float64Array(DK));
      for(let i=0;i<N;i++){const f=F[i],w=p[i];for(let k=0;k<K;k++){const j=A[k];m[j]+=w*f[j]}}
      for(let i=0;i<N;i++){const f=F[i],w=p[i];for(let k=0;k<K;k++)e[k]=f[A[k]]-m[A[k]];for(let k=0;k<K;k++){const d=w*e[k];if(d){const h=H[A[k]];for(let q=0;q<=k;q++)h[A[q]]+=d*e[q]}}}
      for(let a=0;a<DK;a++)for(let b=0;b<a;b++)H[b][a]=H[a][b];
      for(let a=0;a<DK;a++){let s=F[y][a]-m[a];for(let b=0;b<DK;b++)s-=x.P[a][b]*(v[b]-x.mu[b]);g[a]=s}
      const st=solve(H.map((r,a)=>r.map((h,b)=>h+x.P[a][b])),g);for(let a=0;a<DK;a++)v[a]+=st[a]}
    for(let a=0;a<DK;a++)for(let b=0;b<DK;b++)x.P[a][b]+=H[a][b];x.mu=v;
  }
  // 画面に出す：いまの信用（見落としがある、という説の合計）と、はっきりしてきた項目
  summary(names=MIO_NAMES){const x=this.L.find((_,i)=>this.o.lams[i]===100)||this.L[0],use=1-this.w[0];return {n:this.n,use,gain:this.gain,top:names.map((name,j)=>({name,w:x.mu[j],z:x.mu[j]*Math.sqrt(x.P[j][j])})).sort((a,b)=>Math.abs(b.z)-Math.abs(a.z)).slice(0,5)}}
}
