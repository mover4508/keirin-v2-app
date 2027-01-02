// 見送りの証拠の点検。仮想予想を消さず、実購入を勧めない。新しい賭け方の閾値を学ばせない。
// 既存の回収率95%の範囲（bootstrapROI）と、100円に対する元本という物差しだけを使用する。
import {seisan} from './houshiki.mjs';
import {haraiAri} from './hantei.mjs';
import {validPointStudy,validSkip,validTrio,isSkipKind,SKIP_LOW,SKIP_KATA,SKIP_UNI} from './hou.mjs';
import {bootstrapROI} from './money.mjs';
export const MI_OK='見送り判定-v1';
// 表示だけの更新では、7.1.11からの同じ判定の履歴を分断しない。
export const MI_POLICY_ID='7.1.11';
// 7.1.12: 明示的な見送りだけを個別一覧から外す。購入保留だけ・旧予想・未取得は見送りに読み替えない。
//  7.2.0: 組を選んだレースは「記録だけ」と判定する。前は、100円あたりの見込みが100円以下なら「見送り」と判定していて、競輪ではどのレースも当てはまるため、予想が1つも表示されなかった。
//   見送りは、買う組を1つも選ばなかったレースだけ（hou.mjs の skipDecision）。前の版が「見送り」と記録したレースは、そのまま一覧に出さない
export const skipHidden=(v,sport=null)=>!!v&&(!sport||sport==='rin'||sport==='keirin')&&(!v.sport||v.sport==='rin')&&v.source==='v5'&&!v.legacyForecast&&(
  isSkipKind(v.miokuri?.kind)&&v.stake===0&&v.tickets?.length===0||
  v.reviewGate?.kind===MI_OK&&v.reviewGate.decision==='見送り'&&v.reviewGate.actualStake===0);
export const MI_REASON={
  NO_CANDIDATE:'対象3帯の候補なし',
  LOW_CHANCE:'どの組も、当たる見込みが下限に届かない',
  FIRM_RACE:'本命で決まりそうな、堅いレース',
  LOW_ANY:'どれか1つでも当たる見込みが、線に届かない',
  ESTIMATE_UNAVAILABLE:'払戻見込みを確認できない',
  ESTIMATE_NOT_ABOVE_COST:'100円あたりの戻りの見込みが、100円以下',
  INSUFFICIENT_HISTORY:'同じ買い方の結果が、まだ足りない',
  HISTORICAL_RETURN_NOT_ABOVE_COST:'これまでの結果でも、戻りが使った額以下',
  UNCERTAINTY_CROSSES_COST:'戻りが使った額を超えるとは、まだ言い切れない',
  RESEARCH_ONLY:'記録を比べるための資料で、買うことをすすめるものではない'
};
// 点数と穴系3帯の内訳が同じものだけを集める。人気・オッズは使わない。
//  4点以上（7.11.0、点数の上限なし）は、点数をそろえずに、帯の組み合わせだけで同じ買い方とみなす
export const aimOf=f=>{const L=(f.tickets||[]).map(t=>t.band||'?').sort();return L.length>3?'4点以上：'+[...new Set(L)].join('・'):L.join('・')};
export function evidenceRows(races,policy,at,aim){
  const time=Date.parse(at),out=[],seen=new Set();if(!Number.isFinite(time))return out;
  for(const r of races){const f=r.frozen,res=r.result;
    if(r.sport&&r.sport!=='rin'||r.source!=='v5'||seen.has(r.id)||f?.reviewGate?.kind!==MI_OK||f.reviewGate.policy!==policy||f.reviewGate.aim!==aim||aimOf(f)!==aim||!validPointStudy(f)||res?.kind!=='normal'||res.refund&&(!Array.isArray(res.refund)||res.refund.length)||!validTrio(res.k)||!Number.isSafeInteger(res.pay)||res.pay<100||!haraiAri(res,f.tickets))continue;
    const ft=Date.parse(f.at),rt=Date.parse(res.at),cl=[r.close,res.officialClose].filter(x=>x!=null).map(Date.parse);
    if(!Number.isFinite(ft)||!Number.isFinite(rt)||!(rt<time)||!cl.length||cl.some(x=>!Number.isFinite(x)||ft>=x||rt<x))continue;
    seen.add(r.id);out.push({id:r.id,stake:100*f.tickets.length,back:seisan(res,f.tickets).back});
  }
  return out;
}
export function reviewGate(races,policy,at,f,cache={},boot=5000){
  const aim=aimOf(f),rows=evidenceRows(races,policy,at,aim),key=policy+'|'+aim+'|'+rows.map(x=>[x.id,x.stake,x.back].join(':')).join('|');
  if(cache.key!==key){cache.key=key;cache.v={n:rows.length,stake:rows.reduce((s,x)=>s+x.stake,0),back:rows.reduce((s,x)=>s+x.back,0),ci:bootstrapROI(rows,{n:Math.max(400,Math.min(boot,Math.round(5e6/Math.max(1,rows.length))))})}}
  const e=cache.v,reasons=[];
  const skip=validSkip(f);if(skip)reasons.push({[SKIP_LOW]:'LOW_CHANCE',[SKIP_KATA]:'FIRM_RACE',[SKIP_UNI]:'LOW_ANY'}[f.miokuri.kind]||'NO_CANDIDATE');
  else if(!validPointStudy(f)||!Number.isFinite(f.E))reasons.push('ESTIMATE_UNAVAILABLE');
  else if(f.E<=100)reasons.push('ESTIMATE_NOT_ABOVE_COST');
  if(!e.ci)reasons.push('INSUFFICIENT_HISTORY');
  else{if(e.back<=e.stake)reasons.push('HISTORICAL_RETURN_NOT_ABOVE_COST');if(e.ci[0]<=1)reasons.push('UNCERTAINTY_CROSSES_COST')}
  if(!reasons.length)reasons.push('RESEARCH_ONLY');
  return {kind:MI_OK,policy,aim,at,decision:skip?'見送り':reasons[0]==='RESEARCH_ONLY'?'比較専用':'記録だけ',reasons,observed:{...e},actualStake:0};
}
