// 画面の上に出すお知らせ（6.66.1）：取得で起きたことのうち、いまも続いていることだけを出す。済んだことは出さない
//  前は、起きたことを1〜2日そのまま出していた。おとといの「今日の上限に達したので、あすまで休みます」が、今日のことのように残っていた
//   stop（休む）：3時間の休みの間と、今日の分を使い切った日だけ　ban（見に行かないと決めた）：その間だけ
//   net（つながらない）：もう一度試す時刻のころまで（長くて15分）　ほか（1つのページが読めないなど）：1時間（競輪の画面と同じ）
const MIN=60e3,jst=x=>new Date(Date.parse(x)+9*3600e3).toISOString().slice(0,10);
// F：取得の様子（errors・rest・ban・count・max）、now：今
export function shirase(F,now){
  const t=Date.parse(now),today=jst(now),full=F.max>0&&F.count>=F.max;
  return (F.errors||[]).filter(e=>{const old=t-Date.parse(e.at);
    if(e.key==='stop')return full&&jst(e.at)===today||!!F.rest&&old<=181*MIN;
    if(e.key==='ban')return (!!F.ban||!!F.rest)&&old<864e5;
    return old<(e.key==='net'?15:60)*MIN}).map(e=>e.text+'。');
}
// 1日に見に行く回数を使い切ったときの文（3つの競技で共通）
export const tsukaikitta=max=>'1日に見に行くのは'+max+'回までです。今日の分は使い切ったので、続きはあす、自動で取ります';
