// 全部の競技をまとめて見る（6.64.0）：今日の成績・次の締切・これまでの合計を、競技ごとの1行と、全部の合計にする。
//  前は、競技を1つずつ切り替えないと、「次に締切が来るのはどの競技か」「今日は全部でいくらか」が分からなかった。
//  数え方は成績の画面と同じ：出した買い目を、全部1点100円で買ったときの計算。中止などの、数えないレースは入れない
import {skipHidden} from './core/miokuri.mjs';
const zero=()=>({n:0,hit:0,stake:0,back:0}),put=(x,v)=>{x.n++;x.hit+=v.status==='的中'?1:0;x.stake+=v.stake;x.back+=v.back||0},add=(a,b)=>Object.fromEntries(Object.keys(a).map(k=>[k,a[k]+b[k]]));
// 1つの競技：画面用のレースの並びから、その日の成績（left＝結果待ち）・これまでの成績・これから締切が来る買い目
//  hou（7.0.0）：方式と区分を判別した予想だけを数える（前の買い方の成績は、分けて見せる）
export function hitotsu(views,day,hou=false,sport=null){
  const today={...zero(),left:0},all=zero(),ahead=[];
  for(const v of views){if(v.source!=='v5'||!v.tickets.length||hou&&!v.hou)continue;
    if(['的中','不的中'].includes(v.status)){put(all,v);if(v.date===day)put(today,v)}
    else if(v.status==='結果待ち'&&v.date===day){today.left++;if(v.close&&!skipHidden(v,sport))ahead.push({venue:v.venue,round:v.round,close:v.close})}}
  return {today,all,ahead:ahead.sort((a,b)=>Date.parse(a.close)-Date.parse(b.close))};
}
// これからの予定（6.64.1）：取得の様子（どの競技も同じ形）から、まだ買うか決まっていないレース・開催の無い日・休みを取り出す
//  前は「締切前の買い目が無い」だけで「今日は終わりました」と出していた。締切が近づいてから買うか決める競技では、これからのレースがあるのに終わったことになっていた
export const yotei=F=>F&&{next:F.nextFirst||null,known:F.known??!!F.today?.races,none:F.off?!!F.off.all:!!F.known&&Array.isArray(F.places)&&!F.places.length,nextDay:F.nextDay||null,rest:F.pausedUntil||null,study:!!F.study,ng:!!F.noB,
  // pick：開催は分かったが、今日のレースをまだ選び終わっていない（競艇・中央競馬の朝）
  pick:'all' in F&&F.all==null&&!!F.known&&!(Array.isArray(F.places)&&!F.places.length)&&!F.noB};
// kinds：[{k,name,on:自動取得が入か,x:hitotsu の答え,plan:yotei の答え}]、t：今
export function zentai({day,t,kinds}){
  const rows=kinds.map(({k,name,on,x,plan=null})=>({k,name,on:!!on,today:x.today,all:x.all,plan,next:x.ahead.find(r=>Date.parse(r.close)>t)||null}));
  return {day,rows,today:rows.reduce((a,r)=>add(a,r.today),{...zero(),left:0}),all:rows.reduce((a,r)=>add(a,r.all),zero())};
}
