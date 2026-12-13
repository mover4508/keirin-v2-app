// 探索ループ（回数の上限なし）：①改善②改良③実装④自己分析⑤再実装⑥メタループ を1周ずつ回す。
// 1) 選別：変数を少し変えた案を、これまでの全レースで（予想時点の情報だけで）試す。ここでは採用しない。
// 2) 検証：選別で良かった案だけを「検証中」に加え、その後に結果が出たレースだけで、今の方式と比べる（後から選んだ有利を消す）。
// 3) 採用：検証で、何回試しても誤採用が全体で5%を超えない基準を下回ったときだけ、自動で切り替える。
import {replay,settled} from './brain.mjs';
import {decide} from './policy.mjs';
import {engines} from './engines.mjs';
import {pairedLess,signTest,alphaFor,pText,binomUpper} from './stats.mjs';

export function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
const pick=(r,a)=>a[Math.floor(r()*a.length)];
const r2=x=>Math.round(x*1000)/1000;

export function proposeModel(cfg,r){
  const next=structuredClone(cfg),f=r()<.5?1.3:1/1.3,what=r();
  if(what<.6){const id=pick(r,Object.keys(next.beta));const old=next.beta[id];next.beta[id]=r2(old*f);
    return {value:next,change:'「'+engines[id-1].name+'」の効き '+old+'→'+next.beta[id]}}
  if(what<.8){const old=next.smooth;next.smooth=r2(Math.min(50,Math.max(.5,old*(f>1?2:.5))));return {value:next,change:'学習データの控えめさ '+old+'→'+next.smooth}}
  if(what<.9){const old=next.lineBonus;next.lineBonus=r2(Math.min(3,old*f));return {value:next,change:'同じラインの上乗せ '+old+'→'+next.lineBonus}}
  const old=next.pop;next.pop=r2(Math.min(.97,Math.max(.3,old*(f>1?1.05:.95))));return {value:next,change:'人気順の減り方 '+old+'→'+next.pop};
}
export function proposePolicy(pol,r){
  const next=structuredClone(pol),what=r();
  if(what<.6){const i=r()<.5?0:1,old=next.bands[i],d=(r()<.5?-1:1)*.05;
    next.bands[i]=r2(Math.min(.9,Math.max(.1,old+d)));if(next.bands[0]>=next.bands[1])return proposePolicy(pol,r);
    return {value:next,change:(i?'標準と荒れ':'堅めと標準')+'の帯の境目 '+r2(old)+'→'+next.bands[i]}}
  const old=next.tau;next.tau=r2(Math.min(2,Math.max(.5,old*(r()<.5?1.1:1/1.1))));
  return {value:next,change:'買う基準（市場の何倍以上） '+old+'→'+next.tau};
}
// 買い方だけを変えたときの、各レースの的中と収支（予想の確率は同じものを使う）。
export function policyOutcome(derived,pol,ids){
  const out=new Map();
  for(const id of ids){
    const d=derived.get(id);if(!d?.lite)continue;
    const L=d.lite,dec=decide(L,L.q,d.type,pol),hit=dec.tickets.some(t=>t.k===L.result.k);
    out.set(id,{hit,profit:(hit?L.result.pay:0)-dec.stake});
  }
  return out;
}
export function compareModel(baseLoss,candLoss,ids){
  const b=new Map(baseLoss.map(x=>[x.id,x.model])),c=new Map(candLoss.map(x=>[x.id,x.model]));
  const diffs=ids.filter(id=>b.has(id)&&c.has(id)).map(id=>c.get(id)-b.get(id));
  const mean=diffs.length?diffs.reduce((a,x)=>a+x,0)/diffs.length:0;
  return {n:diffs.length,mean,p:pairedLess(diffs)};
}
export function comparePolicy(base,cand,ids){
  let a=0,b=0,pa=0,pb=0,n=0;
  for(const id of ids){const x=base.get(id),y=cand.get(id);if(!x||!y)continue;n++;
    if(y.hit&&!x.hit)a++;if(x.hit&&!y.hit)b++;pa+=y.profit;pb+=x.profit}
  return {n,candOnly:a,baseOnly:b,candProfit:pa,baseProfit:pb,p:signTest(a,b)};
}
// 符号検定で、全部が片方の勝ちでも基準を下回れない件数か
export const cannotPass=(m,alpha)=>binomUpper(m,m,.5)>=alpha;
export {pText,alphaFor};
