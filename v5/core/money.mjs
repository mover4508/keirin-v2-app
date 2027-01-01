// 期待値・確率・資金管理。
// 確率は「補正した確率」＝市場の確率を γ 乗して正規化（人気薄の過大評価の補正。γ はそれまでの勝った組で最も当てはまる値）。
// 払戻の見込みは、予想時のオッズ×締切までの下がり（それまでの結果の中央）。どれも、その時点より前の記録だけで決める。
// 固定は1点100円と見送りなし（点数は変数で、学習のループが決める）。資金管理は「どれだけ減りうるか」を確率で示し、投資を増やさない判断に使う。
import {rng} from './explore.mjs';

export function calProbs(pm,gamma=1){const w=pm.map(p=>p**gamma),z=w.reduce((a,b)=>a+b,0);return w.map(x=>x/z)}
// 1点ごとの期待値（100円あたりの払戻の見込み）とケリー基準の割合（マイナスなら賭けない方がよい）
export function ticketEV(p,odds,drift=1){
  const pay=odds*drift,ev=p*pay,b=pay-1,kelly=b>0?(p*b-(1-p))/b:-1;
  return {p,pay:pay*100,ev,kelly};
}
const q=(x,t)=>{if(!x.length)return null;const i=(x.length-1)*t,lo=Math.floor(i),hi=Math.ceil(i);return x[lo]+(x[hi]-x[lo])*(i-lo)};
// レースの集まり（各レースの買い目：確率と払戻の見込み）を何回も試して、収支の散らばりを出す。決まった種で、何度計算しても同じ値。
export function simulate(races,{n=20000,seed=1}={}){
  if(!races.length)return null;
  const R=rng(seed),out=[],stake=races.reduce((a,r)=>a+100*r.length,0);let any=0,plus=0;
  for(let s=0;s<n;s++){let b=0,hit=false;
    for(const ts of races){const u=R();let c=0;for(const t of ts){c+=t.p;if(u<c){b+=t.pay;hit=true;break}}}
    out.push(b-stake);if(hit)any++;if(b-stake>0)plus++}
  out.sort((a,b)=>a-b);
  return {races:races.length,stake,mean:out.reduce((a,b)=>a+b,0)/n,q05:q(out,.05),q50:q(out,.5),q95:q(out,.95),pAny:any/n,pPlus:plus/n};
}
// 回収率の95%の範囲（レースを選び直して何度も計算する方法。決まった種）
export function bootstrapROI(rows,{n=5000,seed=2}={}){
  if(rows.length<5)return null;
  // レースが多いときは、選び直しを何千回も試す代わりに、式で出す（7.2.0。答えは、選び直したときとほぼ同じ）：回収率の、1レースごとのずれの散らばりから
  if(rows.length>400){const S=rows.reduce((a,x)=>a+x.stake,0),r=rows.reduce((a,x)=>a+x.back,0)/S,m=rows.length;if(!(S>0))return null;const se=Math.sqrt(rows.reduce((a,x)=>a+(x.back-r*x.stake)**2,0)*m/(m-1))/S;return [Math.max(0,r-1.96*se),r+1.96*se]}
  const R=rng(seed),v=[];
  for(let s=0;s<n;s++){let st=0,bk=0;for(let i=0;i<rows.length;i++){const x=rows[Math.floor(R()*rows.length)];st+=x.stake;bk+=x.back}v.push(st?bk/st:0)}
  v.sort((a,b)=>a-b);return [q(v,.025),q(v,.975)];
}
// これまでの収支の流れ：最大の落ち込み、最長の連続不的中
export function drawdown(rows){
  let net=0,peak=0,dd=0,streak=0,longest=0;
  for(const x of rows){if(!x.stake)continue;net+=x.back-x.stake;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);if(x.back>0)streak=0;else longest=Math.max(longest,++streak)}
  return {maxDrawdown:dd,longestMiss:longest,net};
}
// 今の買い方を続けた場合の見通し：直近のレース（その時点の買い目）を選び直して n レース分を何度も試し、収支と最大の落ち込みを出す
export function outlook(races,{n=100,sims=4000,seed=3}={}){
  if(races.length<10)return null;
  const R=rng(seed),nets=[],dds=[];let plus=0;
  for(let s=0;s<sims;s++){let net=0,peak=0,dd=0;
    for(let k=0;k<n;k++){const ts=races[Math.floor(R()*races.length)];const u=R();let c=0,b=0;for(const t of ts){c+=t.p;if(u<c){b=t.pay;break}}
      net+=b-100*ts.length;peak=Math.max(peak,net);dd=Math.max(dd,peak-net)}
    nets.push(net);dds.push(dd);if(net>0)plus++}
  nets.sort((a,b)=>a-b);dds.sort((a,b)=>a-b);
  return {n,mean:nets.reduce((a,b)=>a+b,0)/sims,q05:q(nets,.05),q95:q(nets,.95),pPlus:plus/sims,dd95:q(dds,.95)};
}
