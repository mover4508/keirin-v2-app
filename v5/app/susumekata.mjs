// 進め方（6.43.0で、競輪とオートの共通にした）：場面ごとに、8つの進め方を使い分ける。見出しは「何のためか」、右に今の様子、開くと順番と中身。
//  名前と順番はここだけに書く。中身（今の数字）は、競輪は gakushu.mjs、オートは auto.mjs が渡す。どちらかに中身の無い進め方があれば、試験で止まる
import {el,fold,panel,section,table,facts,num,yen} from './parts.mjs';
export const WAYS={
  pdca:['長い目の見直し','計画 → 実行 → 評価 → 改善。目標と実際の差を見て、買い方を少しずつ直します。'],
  ooda:['締切前の決め直し','観察 → 状況判断 → 意思決定 → 実行。締切が近いと時間が無いので、見てすぐ決めます。'],
  stpd:['外れの原因さがし','観察 → 分析 → 計画 → 実行。先に事実を集めて、原因を見きわめてから直します。'],
  capd:['変えたことの点検','現状評価 → 改善 → 計画 → 実行。変えたあとを先に点検し、悪ければ前の値に戻します。'],
  dcap:['まずやって学ぶ','実行 → 評価 → 改善 → 計画。良い案は、待たずに使って確かめます。'],
  pdr:['毎日の振り返り','準備 → 実行 → 振り返り。1日を、短い3つで回します。'],
  pds:['1レースごとの学び','計画 → 実行 → 見直し。結果が1つ出るたびに、すぐ見直します。'],
  sdca:['決まりを守る','決まり → 実行 → 評価 → 改善。決めたことが守れているかを、本物の予想で点検します。']};
// data：{進め方: [右に出す今の様子, 中身（4つの順番の並び、または描く関数）]}
export function ways(m,pre,data){
  const p=panel(section(m,'進め方',{note:'場面に合わせて、8つを使い分けています。'}));
  for(const [key,[title,steps]] of Object.entries(WAYS)){const [note,body]=data[key];
    fold(p,pre+key,title,{note,lazy:b=>{b.append(el('p','note',steps));typeof body==='function'?body(b):b.append(facts(body,'stack'))}})}
}
const times=n=>n?num(n)+'回当たり':'当たり無し';
// 締切前の決め直し：同じレースを、はじめの買い目のまま買った場合と比べる。R：{n,changed,hit:[前,後],stake,back,ev:[前,後]（あれば、100円あたりの見込み）}
export const redoFacts=(R,watch,look)=>[['観察',watch],['状況判断',look],
  ['意思決定',R?.n?num(R.n)+'レースを決め直し、'+num(R.changed)+'レースで買い目が変わりました。':'結果が入ると、ここに出ます。'],
  ['実行',!R?.n?null:R.ev?'100円あたりの見込みは、はじめの買い目のままなら'+yen(R.ev[0])+'、決め直して'+yen(R.ev[1])+'です。'+(R.ev[1]>R.ev[0]?'決め直した方が、良くなっています。':'決め直しても、良くなっていません。'):'はじめの買い目のままなら'+times(R.hit[0])+'、決め直して'+times(R.hit[1])+'です。']];
// 決まりを守る（core/kimari.mjs）。L：その競技の決まりだけ
export const rulesNote=L=>{const bad=L.reduce((a,r)=>a+r.bad.length,0);return !L.length?'まだ':bad?bad+'件の外れ':'守れています'};
export function rulesBox(b,L){
  if(!L.length){b.append(el('p',null,'予想が入ると、ここで点検します。'));return}
  b.append(table(['決まり','点検','外れ'],L.map(r=>[r.name,num(r.n),r.bad.length?r.bad.length+'件':'なし']),{num:[1,2]}));
  for(const r of L)if(r.bad.length)b.append(el('p','note',r.name+'：'+r.bad.slice(-5).map(x=>x.label).join('・')+'。'));
  b.append(el('p','note','外れが出たら、予想の画面と朝のまとめで知らせます。新しい版は、同じ点検に通ったときだけ切り替えます。'));
}
// 決まりを外れた予想が、きのうから今日にあれば、予想の画面のいちばん上で知らせる
// 自己点検で外れが続いているときも、短く知らせる（6.51.0）
export function tenkenAlert(m,T){const B=(T?.list||[]).filter(x=>x.ok===false);if(B.length)m.append(el('p','msg due','自己点検で、決まりから外れた所を見つけました（'+B.map(x=>x.name).join('、')+'）。直せるものは自動で直しています。くわしくは「学習」の「自己点検」にあります。'))}
export function rulesAlert(m,rules,of,now){
  const from=new Date(now+9*3600e3-864e5).toISOString().slice(0,10),B=(rules||[]).filter(r=>r.of===of&&r.bad.some(x=>x.date>=from));
  if(B.length)m.append(el('p','msg due','決まりを外れた予想があります（'+B.map(r=>r.name).join('、')+'）。「学習」の「決まりを守る」に、レースを出しています。'));
}
export const lookback=(x)=>x?.n?'昨日は、'+num(x.n)+'レースで'+times(x.hit)+'でした。':null;
