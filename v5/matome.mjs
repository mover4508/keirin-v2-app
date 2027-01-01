// 昨日のまとめ（6.32.0）：毎朝、前の日の結果を、競輪とオートの両方で短くまとめて、スマホに知らせる。
//  利用者が総評を頼まなくても、毎日の「評価」が自動で届くようにする（計画→実行→評価→改善の、評価の所）。
//  数え方は成績の画面と同じ：出した買い目を、全部1点100円で買ったときの計算。結果の出ていないレースは数えず、残りの数を添える
const yen=n=>Math.round(n).toLocaleString('ja-JP')+'円',md=d=>+d.slice(5,7)+'月'+ +d.slice(8,10)+'日';
export const dayBefore=day=>new Date(Date.parse(day+'T00:00:00Z')-864e5).toISOString().slice(0,10);
export function count(list){const x={n:0,hit:0,stake:0,back:0,left:0,miss:{}};for(const v of list){if(!v.picks)continue;if(!v.done){x.left++;continue}x.n++;x.hit+=v.hit?1:0;x.stake+=v.stake;x.back+=v.back;if(v.miss)x.miss[v.miss]=(x.miss[v.miss]||0)+1}return x}
// keirin：競輪の画面用のレースの並び。auto：オートの画面用のレースの並び。どちらも無ければ null
export function matome({day,keirin=[],auto=[],fune=[],keiba=[],chihou=[],stops=[],broken=0,hou=false}){
  // 競輪もオートも、画面用のレースは同じ形（6.45.0）。中止など、数えないレース（対象外）は、結果待ちにも入れない
  const pick=L=>count(L.filter(v=>v.date===day&&v.source==='v5'&&v.status!=='対象外'&&(!hou||v.hou&&!v.legacyForecast)).map(v=>({picks:v.tickets?.length,done:['的中','不的中'].includes(v.status),hit:v.status==='的中',stake:v.stake,back:v.back,miss:v.miss}))),K=pick(keirin),A=pick(auto),U=pick(fune),B=pick(keiba),C=pick(chihou),
    say=(name,x)=>x.n?name+' '+x.n+'レースで'+(x.hit?x.hit+'回当たり':'当たり無し')+'、'+yen(x.stake)+'→'+yen(x.back)+(x.left?'（結果待ち'+x.left+'）':''):null,
    // 止まっていた時間（日本の日付で、その日に始まったもの）。30分より短いものは言わない
    off=stops.filter(s=>new Date(Date.parse(s.from)+9*3600e3).toISOString().slice(0,10)===day&&!/更新|keirin stop/.test(s.how||'')).reduce((a,s)=>a+(s.min||0),0),
    lines=[say('競輪',K),say('オート',A),say('競艇',U),say('中央競馬',B),say('地方競馬',C)].filter(Boolean);
  if(!lines.length)return null;
  if(off>=30)lines.push('止まっていた時間 '+off+'分');
  if(broken)lines.push('決まりを外れたもの '+broken+'件');
  return {day,title:'昨日のまとめ（'+md(day)+'）',text:lines.join('／'),keirin:K,auto:A,...(U.n||U.left?{fune:U}:{}),...(B.n||B.left?{keiba:B}:{}),...(C.n||C.left?{chihou:C}:{}),off,...(broken?{broken}:{})};
}
