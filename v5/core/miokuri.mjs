// 見送りの証拠の点検。仮想予想を消さず、実購入を勧めない。新しい賭け方の閾値を学ばせない。
// 既存の回収率95%の範囲（bootstrapROI）と、100円に対する元本という物差しだけを使用する。
import {validPointStudy,validSkip,validTrio,SKIP_KIND} from './hou.mjs';
import {bootstrapROI} from './money.mjs';
export const MI_OK='見送り判定-v1';
// 表示だけの更新では、7.1.11からの同じ判定の履歴を分断しない。
export const MI_POLICY_ID='7.1.11';
// 7.1.12: 明示的な見送りだけを個別一覧から外す。購入保留だけ・旧予想・未取得は見送りに読み替えない。
export const skipHidden=(v,sport=null)=>!!v&&(!sport||sport==='rin'||sport==='keirin')&&(!v.sport||v.sport==='rin')&&v.source==='v5'&&!v.legacyForecast&&(
  v.miokuri?.kind===SKIP_KIND&&v.stake===0&&v.tickets?.length===0||
  v.reviewGate?.kind===MI_OK&&v.reviewGate.decision==='見送り'&&v.reviewGate.actualStake===0);
export const MI_REASON={
  NO_CANDIDATE:'対象3帯の候補なし',
  ESTIMATE_UNAVAILABLE:'払戻見込みを確認できない',
  ESTIMATE_NOT_ABOVE_COST:'100円あたりの推定払戻が元本以下',
  INSUFFICIENT_HISTORY:'同じ方式・同じ設定の締切前記録による確定実績が不足',
  HISTORICAL_RETURN_NOT_ABOVE_COST:'確認済みの仮想収支は元本以下',
  UNCERTAINTY_CROSSES_COST:'回収率の95％の推定範囲で元本超えを確認できない',
  RESEARCH_ONLY:'比較用の資料であり、実購入を推奨する根拠ではない'
};
// 点数と穴系3帯の内訳が同じものだけを集める。人気・オッズは使わない。
export const aimOf=f=>(f.tickets||[]).map(t=>t.band||'?').sort().join('・');
export function evidenceRows(races,policy,at,aim){
  const time=Date.parse(at),out=[],seen=new Set();if(!Number.isFinite(time))return out;
  for(const r of races){const f=r.frozen,res=r.result;
    if(r.sport&&r.sport!=='rin'||r.source!=='v5'||seen.has(r.id)||f?.reviewGate?.kind!==MI_OK||f.reviewGate.policy!==policy||f.reviewGate.aim!==aim||aimOf(f)!==aim||!validPointStudy(f)||res?.kind!=='normal'||res.refund&&(!Array.isArray(res.refund)||res.refund.length)||!validTrio(res.k)||!Number.isSafeInteger(res.pay)||res.pay<100)continue;
    const ft=Date.parse(f.at),rt=Date.parse(res.at),cl=[r.close,res.officialClose].filter(x=>x!=null).map(Date.parse);
    if(!Number.isFinite(ft)||!Number.isFinite(rt)||!(rt<time)||!cl.length||cl.some(x=>!Number.isFinite(x)||ft>=x||rt<x))continue;
    seen.add(r.id);out.push({id:r.id,stake:100*f.tickets.length,back:f.tickets.some(t=>t.k===res.k)?res.pay:0});
  }
  return out;
}
export function reviewGate(races,policy,at,f,cache={},boot=5000){
  const aim=aimOf(f),rows=evidenceRows(races,policy,at,aim),key=policy+'|'+aim+'|'+rows.map(x=>[x.id,x.stake,x.back].join(':')).join('|');
  if(cache.key!==key){cache.key=key;cache.v={n:rows.length,stake:rows.reduce((s,x)=>s+x.stake,0),back:rows.reduce((s,x)=>s+x.back,0),ci:bootstrapROI(rows,{n:Math.max(400,Math.min(boot,Math.round(5e6/Math.max(1,rows.length))))})}}
  const e=cache.v,reasons=[];
  if(validSkip(f))reasons.push('NO_CANDIDATE');
  else if(!validPointStudy(f)||!Number.isFinite(f.E))reasons.push('ESTIMATE_UNAVAILABLE');
  else if(f.E<=100)reasons.push('ESTIMATE_NOT_ABOVE_COST');
  if(!e.ci)reasons.push('INSUFFICIENT_HISTORY');
  else{if(e.back<=e.stake)reasons.push('HISTORICAL_RETURN_NOT_ABOVE_COST');if(e.ci[0]<=1)reasons.push('UNCERTAINTY_CROSSES_COST')}
  if(!reasons.length)reasons.push('RESEARCH_ONLY');
  return {kind:MI_OK,policy,aim,at,decision:reasons[0]==='RESEARCH_ONLY'?'比較専用':'見送り',reasons,observed:{...e},actualStake:0};
}
