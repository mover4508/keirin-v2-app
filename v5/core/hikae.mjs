// 控えをつなぐ（6.20.0）：「全部の控え」と「そのあとに増えた分だけの控え（差分）」、大きくて分けた控えを、1つの記録に戻す。
// どの控えも、出来事（events）の from 件目から後ろを、順番どおりに持つ。つながるかどうかは、1件前の出来事の指紋（hash）で確かめる。
export const RECORD='keirin-v5',PART='keirin-v5-part',SET='keirin-v5-set';
export const isRecord=j=>(j?.format===RECORD||j?.format===PART)&&Array.isArray(j.events);
export function join(list){
  if(!list.every(isRecord))throw Error('記録の控えではないファイルが入っています。');
  const all=list.map(j=>({j,from:j.from||1,n:j.events.length})).sort((a,b)=>a.from-b.from||b.n-a.n),at=x=>Date.parse(x.exportedAt||'')||0;
  if(all[0].from!==1)throw Error('この控えには、'+all[0].from+'件目より後の記録しか入っていません。名前に zenbu が付く、いちばん新しい控えもいっしょに選んでください。');
  let ev=all[0].j.events,top=all[0].j;
  for(const {j,from,n} of all.slice(1)){
    if(from===1){if(j.events[0]?.hash!==ev[0]?.hash)throw Error('別の記録の控えが混ざっています。1つずつ取り込んでください。');continue}
    if(from-1>ev.length)throw Error((ev.length+1)+'〜'+(from-1)+'件目の記録が入った控えが足りません。名前に zenbu が付く、いちばん新しい控えもいっしょに選んでください。');
    // つながらない差分（前の「全部」に付いていたもの）は使わない
    if(n?j.events[0].prev!==ev[from-2].hash:j.base!==ev[from-2].hash)continue;
    const end=from-1+n;if(end>ev.length||(end===ev.length&&at(j)>=at(top))){ev=ev.slice(0,from-1).concat(j.events);top=j}
  }
  const latest=k=>[top,...list.filter(j=>j[k]).sort((a,b)=>at(b)-at(a))].find(j=>j[k])?.[k];
  return {format:RECORD,version:top.version,exportedAt:top.exportedAt,events:ev,loop:latest('loop'),drafts:top.drafts||{}};
}
