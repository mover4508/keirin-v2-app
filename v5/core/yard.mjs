// 物差し（6.18.0）：買い方の良し悪しを、当たり外れの運に左右されにくい形で測る。
//  買った組の「見込みの払戻」＝その組が来る確率 × 確定オッズ × 100円。確率は、締切後の3連複と3連単のオッズから出す。
//  実際の払戻で比べると、穴の組は数十レースに1回しか当たらないので、買い方の違いが分かるまでに千レース以上かかる。見込みで比べれば、数十レースで分かる。
//  ・締切後のオッズは、買う時には分からない。だから予想にも買い目選びにも使わず、後から測るためだけに使う。
//  ・確率の出し方（3連複と3連単のどちらをどれだけ信じるか）は、これまでの結果から学ぶ。自分の予想は入れない（自分の予想をひいきしないため）。
//  ・物差しそのものも、見込みの当たりと実際の当たりがずれていないかを点検する（check）。
import {Combiner} from './stat.mjs';
import {comboSet} from './combos.mjs';
import {poissonBinomLower,pairedLess,tooFewHits,upperTail} from './stats.mjs';

const index=new WeakMap();
const at=(keys,k)=>{let m=index.get(keys);if(!m)index.set(keys,m=new Map(keys.map((x,i)=>[x,i])));return m.get(k)};
export class Yard{
  get real(){return true} // 締切後のオッズから出す、運を除いた見込み（オートの物差しは、実際の払戻だけなので false）
  constructor(){this.comb=new Combiner({lam:10,tan:.9});this.by=new Map()}
  // 1レース分：それまでの結果で学んだ重みで見込みを出してから、このレースの結果で重みを直す
  add(r){
    const c=r?.result?.closing;if(r?.result?.kind!=='normal'||!c?.odds||!c.p)return null;
    const cars=[...new Set(Object.keys(c.odds).flatMap(k=>k.split('-').map(Number)))].sort((a,b)=>a-b),keys=comboSet(cars).keys,odds=keys.map(k=>c.odds[k]||0);
    const f=odds.map(o=>o>0&&o<9999?1/o:1e-6),F=f.reduce((a,b)=>a+b,0),g=keys.map(k=>c.p[k]||1e-6),G=g.reduce((a,b)=>a+b,0),pf=f.map(x=>x/F),pt=g.map(x=>x/G),flat=keys.map(()=>1/keys.length);
    const p=this.comb.probs(flat,pf,pt),y=at(keys,r.result.k),e={keys,rate:F>0?100/F:75,share:Float32Array.from(pf),p:Float32Array.from(p),ev:Float32Array.from(p,(x,i)=>odds[i]>0&&odds[i]<9999?100*x*odds[i]:0)};
    this.by.set(r.id,e);if(y!=null)this.comb.update(flat,pf,y,pt);
    return e;
  }
  // 同じ仲間の組（zone(k) が真の組）を、売れ方どおりに買ったときの見込み（100円あたり）
  zoneEV(id,zone){const e=this.by.get(id);let w=0,v=0;for(let i=0;i<e.keys.length;i++)if(zone(e.keys[i])){w+=e.share[i];v+=e.share[i]*e.ev[i]}return w?v/w:null}
  has(id){return this.by.has(id)}
  // 買った組（['1-2-3',…]）の、見込みの払戻の合計（円。1点100円）と、どれかが当たる確率
  value(id,tickets){const e=this.by.get(id);let ev=0,p=0;for(const k of tickets){const i=at(e.keys,k);if(i!=null){ev+=e.ev[i];p+=e.p[i]}}return {ev,p}}
}
const split=tk=>tk?tk.split(' '):[];
// 2つの買い方を、見込みの回収率で比べる（base・cand は policyOutcome の答え）。
//  点数や買うレースの数が違うこともあるので、「今の回収率と同じなら0」になる差を、レースごとに出して検定する（点数を減らすだけで勝つことがないように）
export function compareEV(yard,base,cand,ids){
  const rows=[];let wide=0;
  for(const id of ids){const x=base.get(id),y=cand.get(id);if(!x||!y||(!x.stake&&!y.stake)||!yard.has(id))continue;
    const b=yard.value(id,split(x.tk)),c=yard.value(id,split(y.tk));if(yard.real===false){const p=split(x.tk),q=split(y.tk);wide+=yard.spread(id,[...p.filter(k=>!q.includes(k)),...q.filter(k=>!p.includes(k))])}rows.push({sb:x.stake,sc:y.stake,eb:b.ev,ec:c.ev,pb:b.p,pc:c.p,hb:+!!x.hit,hc:+!!y.hit,same:x.tk===y.tk})}
  const sum=f=>rows.reduce((a,r)=>a+f(r),0),SB=sum(r=>r.sb),SC=sum(r=>r.sc),R=SB?sum(r=>r.eb)/SB:0,d=rows.map(r=>(r.ec-R*r.sc)-(r.eb-R*r.sb)),n=d.length,mean=n?d.reduce((a,b)=>a+b,0)/n:0,seen=n>1?Math.sqrt(d.reduce((a,x)=>a+(x-mean)**2,0)/(n-1)):0,sd=yard.real!==false?seen:Math.max(seen,n?Math.sqrt(wide/n):0),h=n>>1,avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
  // real：実際の払戻で比べた値（オート。オッズを取らないので、運を除いた見込みは出せない）。
  //  たまたま当たらなかった組を外すだけの案は、差のばらつきが小さく見えて、はっきり良く見えてしまう。変わる組が当たったときの払戻の幅（予想から計算）で、ばらつきを見積もり直す
  const z0=sd>0?mean/(sd/Math.sqrt(n)):0;
  return {n,mean,sd,...(yard.real===false?{real:true}:{}),z:z0,p:yard.real!==false?pairedLess(d.map(x=>-x)):upperTail(z0),pWorse:yard.real!==false?pairedLess(d):upperTail(-z0),base:R,cand:SC?sum(r=>r.ec)/SC:0,buysBase:rows.filter(r=>r.sb).length,buysCand:rows.filter(r=>r.sc).length,half:[avg(d.slice(0,h)),avg(d.slice(h))],stake:[SB,SC],ev:[sum(r=>r.eb),sum(r=>r.ec)],hits:[sum(r=>r.pb)/Math.max(1,rows.filter(r=>r.sb).length),sum(r=>r.pc)/Math.max(1,rows.filter(r=>r.sc).length)],won:[sum(r=>r.hb),sum(r=>r.hc),sum(r=>r.hb!==r.hc)],same:rows.every(r=>r.same)};
}
// 物差しの点検：見込みの当たりと実際の当たり。list：[{id,tickets:['1-2-3',…],back}]
export function checkYard(yard,list){
  const rows=list.filter(x=>x.tickets.length&&yard.has(x.id)).map(x=>({...yard.value(x.id,x.tickets),stake:100*x.tickets.length,back:x.back})),n=rows.length;if(!n)return null;
  const ps=rows.map(r=>Math.min(1,r.p)),hits=rows.filter(r=>r.back>0).length,sum=k=>rows.reduce((a,r)=>a+r[k],0),low=poissonBinomLower(ps,hits),high=hits?1-poissonBinomLower(ps,hits-1):1;
  return {n,hits,expected:sum('p'),stake:sum('stake'),ev:sum('ev'),back:sum('back'),low,high,few:tooFewHits(ps)};
}
