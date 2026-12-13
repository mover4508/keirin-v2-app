// Ver.4の記録（競輪予想ノートの書き出しJSON）を、Ver.5のレースに直す。
// Ver.4の買い目と結果はそのまま残し、Ver.5の予想（凍結）は作らない（後から作ると、予想時点では分からない情報が混ざるため）。
import {readCard} from './card.mjs';

export function fromV4(json){
  const list=Array.isArray(json)?json:json?.races;
  if(!Array.isArray(list))throw Error('Ver.4の記録JSONではありません（races がありません）。');
  const out=[],skipped=[];
  for(const r of list){
    try{
      if(!r.id||!Array.isArray(r.odds)||!Array.isArray(r.riders)||!r.sourcePages?.card)throw Error('項目不足');
      const card=readCard(r.sourcePages.card);
      const byN=new Map(card.riders.map(x=>[x.n,x]));
      if(card.riders.length!==r.riders.length||r.riders.some(x=>!byN.has(x.n)))throw Error('出走表の読み直しが一致しません');
      const riders=r.riders.map(x=>({...byN.get(x.n),name:x.name}));
      const res=r.result;
      out.push({id:r.id,source:'v4',venue:r.venue,date:r.date,round:r.round,grade:r.grade,div:r.div,
        riders,groups:card.groups,odds:r.odds.map(o=>({k:o.k,odds:o.odds})),at:r.at,close:r.close||null,weather:null,
        sourcePages:r.sourcePages,
        v4:{version:r.version,type:r.type,tickets:(r.tickets||[]).map(t=>({k:t.k,odds:t.odds}))},
        result:res?{kind:res.kind,reason:res.reason??null,k:res.k??null,pay:res.pay??null,finish:res.finish||[],observedWeather:res.observedWeather||null,at:res.at,officialClose:res.officialClose||null}:null});
    }catch(e){skipped.push((r?.id||'?')+'：'+e.message)}
  }
  return {races:out,skipped};
}
