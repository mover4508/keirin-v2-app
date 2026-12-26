// 決まりの点検（6.34.0）：標準 → 実行 → 評価 → 改善。利用者が決めた決まりが、実際の予想で守られているかを、記録から数える。
//  ・決まりの方を結果に合わせて緩めない。外れが見つかったら、画面のいちばん上と朝のまとめで知らせ、直すべきものに載せる。
//  ・新しい版へ切り替える前にも、同じ点検をする（tameshi.mjs）。決まりを外れる買い方をする版には、切り替えない。
export const SINCE='6.24.0'; // 今の決まり（穴と大穴だけ・1点から上限まで）がそろった版。それより前の予想は、前の決まりなので点検しない
const size=v=>String(v||'0').split('.').slice(0,3).reduce((a,x)=>a*1000+(+x||0),0);
export const since=(v,from=SINCE)=>size(v)>=size(from);
const rule=(name,rows,bad)=>({name,n:rows.length,bad:rows.filter(bad).map(r=>({label:r.label,date:r.date}))});
// rows：[{label,date,are,pays:[1点ごとの払戻の見込み],ana,cap,stake,late}]
export function keirinRules(rows){
  const buys=rows.filter(r=>r.pays.length);
  return [rule('1点は100円',buys,r=>r.stake!==100*r.pays.length),rule('点数は、1点から上限まで',buys,r=>r.pays.length>r.cap),rule('荒れそうなレースは、見送らない',rows.filter(r=>r.are),r=>!r.pays.length),rule('荒れそうでないレースは、買わない',rows.filter(r=>!r.are),r=>r.pays.length>0),
    rule('穴と大穴だけを買う',buys,r=>r.ana!=null&&r.pays.some(p=>p<r.ana-.5)),rule('締切より前に決める',rows.filter(r=>r.late!=null),r=>r.late)];
}
// rows：[{label,date,picks:[その組が来る確率],line（穴の境目の確率）,cap,odds（オッズが入っているか）,late}]
export function autoRules(rows){return [rule('点数は、1点から上限まで',rows,r=>r.picks.length>r.cap),rule('どのレースも見送らない',rows,r=>!r.picks.length),rule('来にくい組（穴）だけを買う',rows,r=>r.picks.some(p=>p>r.line+1e-4)),rule('オッズを使わない',rows,r=>r.odds),rule('締切より前に決める',rows,r=>r.late)]}
export const broken=list=>list.reduce((a,r)=>a+r.bad.length,0);
// 新しい版の試し：今までのレースを新しい版で決め直して、決まりを外れる数が多ければ、その理由を返す（1つだけなら、知らせるだけにして止めない）
export function refuse(list){const B=list.filter(r=>r.bad.length>Math.max(1,.01*r.n));return B.length?'決まりを外れる買い方になります（'+B.map(r=>r.name+' '+r.bad.length+'レース').join('、')+'）':null}
