// 予想の作り方を、過去の全レースで比べる（6.57.0、競艇・中央競馬）
//  前は、買ったレース（1日に数十）だけで案を比べていた。手元には、公式が配っている全レースの成績が数千あるので、学習のループ（core/loop.mjs）が、そちらで比べるようにする。
//  ・古い日から順に「その日より前の成績だけで材料を作る」ので、先の結果は1つも混ざらない。初めの warm 日は、学ぶだけで数えない
//  ・使うレースの組は、7日ごとの腕試しと同じ日までで止める（1件ごとに中身が変わると、いつまでも調べ終わらないため）
//  ・名前は入れない。スマホの記憶を使いすぎないように、新しい方から ZEN.days 日分だけ
export const ZEN={days:45,min:300};
export async function createZenbu({kako,days,X,warm=10,breath=()=>new Promise(r=>setImmediate(r))}){
  const {Techo,studyRace,resultK}=X,fan=kako.fan?.newest?.id||null,T=new Techo(),races=[],L=days.slice(-(X.zenDays||ZEN.days));let used=0,from=null;
  for(const day of L){
    const G=X.read(kako,day),K=G?.K;if(!K)continue;
    if(G.C){if(used===warm)from=day;used++;
      for(const p of G.C.places)for(const race of p.races){const k=K.places.find(q=>q.code===p.code)?.races.find(q=>q.no===race.no);if(!k?.boats.length||race.riders.length<X.min||X.skip?.(race))continue;
        const r=studyRace({day,venue:p.venue,race,k,res:resultK(k),techo:T,fan:kako.fan});if(!r)continue;delete r.fetched;for(const b of r.riders){delete b.name;delete b.jn;delete b.code}races.push(r);if(races.length%40===0)await breath()}}
    T.add(K,G.C);await breath();
  }
  const n=from?races.filter(r=>r.date>=from).length:0;
  return n<ZEN.min?null:{key:[X.key,X.rev,L[0],L.at(-1),races.length,...(fan?[fan]:[])].join('|'),races,n,from,until:L.at(-1),fan};
}
