// 予想の頭脳：記録をレース順に「予想→結果で学習」とたどり直して（再現）、今の状態を作る。
// 同じ記録からは必ず同じ状態になる。予想の時点より後の結果は、その予想に使わない。
import {context,runEngines,Memory,defaults,remember,withDefaults} from './engines.mjs';
import {Meta} from './meta.mjs';
import {classify,decide,stars,policyDefaults,withPolicyDefaults,driftFactor,addDrift} from './policy.mjs';
import {review} from './review.mjs';

// 区分の境目の初期値（Ver.4の記録87件の混戦度を、車立てごとに3等分して計算した値）。過去のレースが9件たまれば、その実データに切り替わる。
export const SEED=Object.freeze({all:[.8249,.8625],5:[.8249,.8625],6:[.8249,.8625],7:[.8152,.858],9:[.8621,.8933]});
export const timeOf=r=>Date.parse(r.close||r.result?.officialClose||r.at);
export const settled=r=>r.result?.kind==='normal';
// 天候：予想の時に取得した値。Ver.4から引き継いだレースは予想時の天候がないため、結果表の天候で代える（参考）。
export const weatherOf=r=>r.weather?.sky?r.weather:r.source==='v4'&&r.result?.observedWeather?{...r.result.observedWeather,source:'結果表'}:null;

function step(r,B){
  const ctx=context(r,weatherOf(r)),logs=runEngines(ctx,B.mem,B.cfg);
  const cls=classify(ctx.h,B.hist,ctx.field,B.seed),tags={...ctx.tagsBase,type:cls.type};
  const trace=B.meta.predict(logs,r,tags),q=trace.q;
  // ②自信度は、まず指針どおり（1〜3点）に選んだときの有利さで決め、③その自信度に合わせて点数と買い目を決める
  const drift=driftFactor(B.pools,ctx.votes,B.pol.gamiQ),first=decide(ctx,q,cls.type,B.pol,drift),star=stars(first.edge,B.edges);
  const decision=decide(ctx,q,cls.type,B.pol,drift,star);
  return {ctx,logs,trace,q,cls,tags,decision,star,edge0:first.edge};
}
const topOf=(ctx,q,n=10)=>[...q.keys()].sort((a,b)=>q[b]-q[a]).slice(0,n).map(i=>({k:ctx.keys[i],q:q[i],pm:ctx.pm[i],odds:ctx.odds[i]}));

export function replay(races,{cfg=defaults,pol=policyDefaults,seed=SEED,keep=true}={}){
  cfg=withDefaults(cfg);pol=withPolicyDefaults(pol);
  const list=[...races].sort((a,b)=>timeOf(a)-timeOf(b)||a.id.localeCompare(b.id));
  const B={mem:new Memory(),meta:new Meta(cfg.meta),hist:[],edges:[],cfg,pol,seed,derived:new Map(),loss:[],pools:new Map()};
  for(const r of list){
    let s;
    try{s=step(r,B)}catch(e){B.derived.set(r.id,{error:e.message});continue}
    const {ctx,logs,trace,q,cls,tags,decision,star,edge0}=s;
    const d={type:cls.type,bounds:cls.bounds,h:ctx.h,decision,stars:star,field:ctx.field,tags,votes:ctx.votes};
    if(settled(r)){
      const y=ctx.keys.indexOf(r.result.k);
      if(y>=0){
        const weights=B.meta.engineWeights(r,tags);
        const tickets=r.frozen?.tickets||decision.tickets;
        d.review=review({ctx,logs,weights,q,tickets,type:r.frozen?.type||cls.type,bands:r.frozen?.bands||pol.bands,result:r.result,pol:r.frozen?{bandBasis:r.frozen.bandBasis||'市場'}:pol});
        d.hit=decision.tickets.some(t=>t.k===r.result.k);
        d.back=d.hit?r.result.pay*1:0;d.stake=decision.stake;
        d.qY=q[y];d.pmY=ctx.pm[y];d.rankY=ctx.rank[y];
        B.loss.push({id:r.id,model:-Math.log(q[y]),market:-Math.log(ctx.pm[y])});
        B.meta.update(trace,logs,y,ctx.pm[y]);
        remember(B.mem,ctx,r.result.k);
      }
    }
    // 締切までのオッズの動き（的中組の 確定の払戻÷予想時のオッズ）。同着も含む。
    const wins=r.result?.kind==='normal'?[{k:r.result.k,pay:r.result.pay}]:r.result?.kind==='deadheat'?r.result.wins:[];
    d.samples=wins.map(w=>{const i=ctx.keys.indexOf(w.k);return i>=0?w.pay/100/ctx.odds[i]:null}).filter(x=>x!=null&&Number.isFinite(x));
    addDrift(B.pools,ctx.votes,d.samples);
    if(keep)d.top=topOf(ctx,q);
    // 買い方の検証用に、全組の予想と市場の値を残す（探索ループが同じ予想で買い方だけを比べる）
    if(settled(r))d.lite={keys:ctx.keys,odds:ctx.odds,pm:ctx.pm,cum:ctx.cum,q,result:r.result};
    d.edge0=edge0;
    B.hist.push({field:ctx.field,h:ctx.h});B.edges.push(edge0);
    B.derived.set(r.id,d);
  }
  return B;
}
// 新しいレースの予想（学習はしない）。返す値はそのまま「予想時の記録（凍結）」になる。
export function predict(B,race){
  const {ctx,logs,q,cls,tags,decision,star}=step(race,B);
  const weights=B.meta.engineWeights(race,tags);
  const lead=[...weights.keys()].sort((a,b)=>weights[b]-weights[a]).slice(0,5).map(i=>({id:i+1,w:weights[i]}));
  return {type:cls.type,bounds:cls.bounds,basis:cls.basis,h:ctx.h,bands:B.pol.bands,tau:B.pol.tau,bandBasis:B.pol.bandBasis,votes:ctx.votes,tags,
    tickets:decision.tickets,P:decision.P,edge:decision.edge,stars:star,expected:decision.expected,stake:decision.stake,
    candidates:decision.candidates,drift:decision.drift,pts:[B.pol.ptsMin?.[star-1]??1,Math.max(B.pol.ptsMin?.[star-1]??1,B.pol.ptsMax?.[star-1]??3)],top:topOf(ctx,q),lead,levels:B.meta.levels.length+1,learned:B.meta.n};
}
