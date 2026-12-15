// 探索ループ（回数の上限なし）：①改善②改良③実装④自己分析⑤再実装⑥メタループ を1周ずつ回す。
// 1) 選別：変数を少し変えた案を、これまでの全レースで（予想時点の情報だけで）試す。ここでは採用しない。
// 2) 検証：選別で良かった案だけを「検証中」に加え、その後に結果が出たレースだけで、今の方式と比べる（後から選んだ有利を消す）。
// 3) 採用：検証で、何回試しても誤採用が全体で5%を超えない基準を下回ったときだけ、自動で切り替える。
import {replay,settled} from './brain.mjs';
import {decide,driftFactor,addDrift,stars,classify,payCuts,payClass} from './policy.mjs';
import {engines,withDefaults} from './engines.mjs';
import {grid} from './meta.mjs';
import {pairedLess,signTest,alphaFor,pText,binomUpper} from './stats.mjs';

export function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
const pick=(r,a)=>a[Math.floor(r()*a.length)];
const r2=x=>Math.round(x*1000)/1000;

export function proposeModel(cfg,r){
  const next=withDefaults(cfg),f=r()<.5?1.3:1/1.3,what=r();
  // メタループそのものの変数（初めの重み・戻り・確信の強さ・直す速さ）も試す（すべての変数化）
  if(r()<.25){
    const m={...grid,...next.meta},k=r();
    if(k<.3){const old=m.prior,v=r2(Math.min(.97,Math.max(.5,old+(f>1?.05:-.05))));next.meta.prior=v;return {value:next,change:'初めに市場へ置く重み '+old+'→'+v}}
    if(k<.5){const old=m.share,v=r2(Math.min(.05,Math.max(.0005,old*(f>1?2:.5))));next.meta.share=v;return {value:next,change:'信じなくなった学習者へ戻す割合 '+old+'→'+v}}
    if(k<.8){const old=[...m.sharp],v=f>1?[...old,r2(Math.max(...old)*1.25)]:old.length>2?old.slice(0,-1):[...old,r2(Math.min(...old)*.8)];next.meta.sharp=v;return {value:next,change:'確信の強さの候補 '+old.join('/')+'→'+v.join('/')}}
    const old=[...m.eta],v=f>1?[...old,r2(Math.max(...old)*2)]:[r2(Math.min(...old)/2),...old];next.meta.eta=v;return {value:next,change:'直す速さの候補 '+old.join('/')+'→'+v.join('/')};
  }
  if(what<.6){const id=pick(r,Object.keys(next.beta));const old=next.beta[id];next.beta[id]=r2(old*f);
    return {value:next,change:'「'+engines[id-1].name+'」の効き '+old+'→'+next.beta[id]}}
  if(what<.8){const old=next.smooth;next.smooth=r2(Math.min(50,Math.max(.5,old*(f>1?2:.5))));return {value:next,change:'学習データの控えめさ '+old+'→'+next.smooth}}
  if(what<.9){const old=next.lineBonus;next.lineBonus=r2(Math.min(3,old*f));return {value:next,change:'同じラインの上乗せ '+old+'→'+next.lineBonus}}
  const old=next.pop;next.pop=r2(Math.min(.97,Math.max(.3,old*(f>1?1.05:.95))));return {value:next,change:'人気順の減り方 '+old+'→'+next.pop};
}
// 買い方の案。どの変数を試すかは、評価（PDCAのC）で差の大きかった原因ほど多く選ぶ（focus：原因ごとの重み）。
export const POLICY_KINDS=['basis','gami','bands','tau','pts','rank','type','bandBy'];
export function proposePolicy(pol,r,focus={}){
  const next={bandBasis:'市場',...structuredClone(pol)};
  // 払戻の帯のときは、確率の帯の変数（帯の境目・3等分する確率）は効かないので試さない
  const off=new Set(next.bandBy==='払戻'?['basis','bands']:[]);
  const w=POLICY_KINDS.map(k=>off.has(k)?0:Math.max(.01,focus[k]??1)),tot=w.reduce((a,b)=>a+b,0);
  let x=r()*tot,kind=POLICY_KINDS.at(-1);for(const [i,k] of POLICY_KINDS.entries()){if(x<w[i]){kind=k;break}x-=w[i]}
  if(kind==='basis'){const old=next.bandBasis;next.bandBasis=old==='市場'?'予想':'市場';return {value:next,change:'帯を3等分する確率 「'+old+'」→「'+next.bandBasis+'」'}}
  if(kind==='gami'){const old=next.gamiQ??.05,v=r2(Math.min(.5,Math.max(.01,old*(r()<.5?2:.5))));next.gamiQ=v;return {value:next,change:'取りガミ防止で見込むオッズの下がり幅（下から） '+old+'→'+v}}
  if(kind==='bands'){const i=r()<.5?0:1,old=next.bands[i],d=(r()<.5?-1:1)*.05;
    next.bands[i]=r2(Math.min(.9,Math.max(.1,old+d)));if(next.bands[0]>=next.bands[1])return proposePolicy(pol,r,focus);
    return {value:next,change:(i?'標準と荒れ':'堅めと標準')+'の帯の境目 '+r2(old)+'→'+next.bands[i]}}
  if(kind==='bandBy'){const old=next.bandBy||'確率';next.bandBy=old==='確率'?'払戻':'確率';return {value:next,change:'買う帯の決め方 「'+old+'」→「'+next.bandBy+'」'}}
  if(kind==='type'){const old=next.typeBasis||'混戦度';next.typeBasis=old==='混戦度'?'荒れ具合':'混戦度';return {value:next,change:'①区分の決め方 「'+old+'」→「'+next.typeBasis+'」'}}
  if(kind==='rank'){const old=next.rankBasis||'予想',opts=['予想','市場','補正','期待値'].filter(x=>x!==old);next.rankBasis=opts[Math.floor(r()*opts.length)];return {value:next,change:'帯の中の並べ方 「'+old+'」→「'+next.rankBasis+'」'}}
  if(kind==='pts'){
    const lo=[...(next.ptsMin||[1,1,1,1,1])],hi=[...(next.ptsMax||[3,3,3,3,3])],s=Math.floor(r()*5),up=r()<.5;
    const was=lo[s]+'〜'+hi[s]+'点';
    if(up){if(hi[s]<3)hi[s]++;else if(lo[s]<3)lo[s]++;else hi[s]=lo[s]=2}
    else{if(lo[s]>1)lo[s]--;else if(hi[s]>1)hi[s]--;else hi[s]=2}
    next.ptsMin=lo;next.ptsMax=hi;
    return {value:next,change:'自信度★'+(s+1)+'の点数 '+was+'→'+lo[s]+'〜'+hi[s]+'点'};
  }
  const old=next.tau;next.tau=r2(Math.min(2,Math.max(.5,old*(r()<.5?1.1:1/1.1))));
  return {value:next,change:'買う基準（市場の何倍以上） '+old+'→'+next.tau};
}
// 買い方だけを変えたときの、各レースの的中と収支（予想の確率は同じものを使う）。
export function policyOutcome(derived,pol,ids){
  const out=new Map(),want=new Set(ids),pools=new Map(),edges=[],histO=[],pays=[];
  const T=['堅め','標準','荒れ'];
  // 記録の順（予想した順）にたどり、区分・オッズの動き・自信度・払戻の3等分も、その時点までの記録だけで決める
  for(const [id,d] of derived){
    if(!d||d.error)continue;
    // ①区分：決め方が「荒れ具合」なら見込みの値で分け直す（見込みの値そのものは買い方によらない）
    const type=pol.typeBasis==='荒れ具合'&&d.o!=null&&histO.length>=9?classify(d.o,histO,d.field,null).type:pol.typeBasis==='荒れ具合'||d.by!=='荒れ具合'?d.type:null;
    let e0=d.edge0??d.decision?.edge;
    if(d.lite&&type){
      const L=d.lite,drift=driftFactor(pools,d.votes,pol.gamiQ??.05),first=decide(L,L.q,type,pol,drift);e0=first.edge;
      if(want.has(id)){const dec=decide(L,L.q,type,pol,drift,stars(first.edge,edges)),hit=dec.tickets.some(t=>t.k===L.result.k);
        const c=payClass(+L.result.pay,payCuts(pays,d.field));
        out.set(id,{hit,profit:(hit?L.result.pay:0)-dec.stake,agree:c==null?null:T.indexOf(type)===c})}
    }
    if(d.lite)pays.push({field:d.field,pay:+d.lite.result.pay});
    if(d.o!=null)histO.push({field:d.field,h:d.o});
    if(d.samples)addDrift(pools,d.votes,d.samples);
    if(e0!=null)edges.push(e0);
  }
  return out;
}
export function compareModel(baseLoss,candLoss,ids){
  const b=new Map(baseLoss.map(x=>[x.id,x.model])),c=new Map(candLoss.map(x=>[x.id,x.model]));
  const diffs=ids.filter(id=>b.has(id)&&c.has(id)).map(id=>c.get(id)-b.get(id));
  const mean=diffs.length?diffs.reduce((a,x)=>a+x,0)/diffs.length:0;
  return {n:diffs.length,mean,p:pairedLess(diffs)};
}
// mode='agree'：区分の決め方の比較。的中ではなく「区分と結果の荒れ具合の一致」で比べる（収支は下回らないこと）
export function comparePolicy(base,cand,ids,mode='hit'){
  let a=0,b=0,pa=0,pb=0,n=0;
  for(const id of ids){const x=base.get(id),y=cand.get(id);if(!x||!y)continue;
    if(mode==='agree'&&(x.agree==null||y.agree==null))continue;n++;
    const X=mode==='agree'?x.agree:x.hit,Y=mode==='agree'?y.agree:y.hit;
    if(Y&&!X)a++;if(X&&!Y)b++;pa+=y.profit;pb+=x.profit}
  return {n,mode,candOnly:a,baseOnly:b,candProfit:pa,baseProfit:pb,p:signTest(a,b)};
}
export const compareMode=(base,cand)=>(cand.typeBasis||'混戦度')!==(base.typeBasis||'混戦度')?'agree':'hit';
export const better=cmp=>cmp.candOnly>cmp.baseOnly&&(cmp.mode==='agree'?cmp.candProfit>=cmp.baseProfit:cmp.candProfit>cmp.baseProfit);
// 符号検定で、全部が片方の勝ちでも基準を下回れない件数か
export const cannotPass=(m,alpha)=>binomUpper(m,m,.5)>=alpha;
export {pText,alphaFor};
