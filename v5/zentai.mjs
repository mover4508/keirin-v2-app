// 4つの競技をまとめて見る（6.64.0）：今日の成績・次の締切・これまでの合計を、競技ごとの1行と、全部の合計にする。
//  前は、競技を1つずつ切り替えないと、「次に締切が来るのはどの競技か」「今日は全部でいくらか」が分からなかった。
//  数え方は成績の画面と同じ：出した買い目を、全部1点100円で買ったときの計算。中止などの、数えないレースは入れない
const zero=()=>({n:0,hit:0,stake:0,back:0}),put=(x,v)=>{x.n++;x.hit+=v.status==='的中'?1:0;x.stake+=v.stake;x.back+=v.back||0},add=(a,b)=>Object.fromEntries(Object.keys(a).map(k=>[k,a[k]+b[k]]));
// 1つの競技：画面用のレースの並びから、その日の成績（left＝結果待ち）・これまでの成績・これから締切が来る買い目
export function hitotsu(views,day){
  const today={...zero(),left:0},all=zero(),ahead=[];
  for(const v of views){if(v.source!=='v5'||!v.tickets.length)continue;
    if(['的中','不的中'].includes(v.status)){put(all,v);if(v.date===day)put(today,v)}
    else if(v.status==='結果待ち'&&v.date===day){today.left++;if(v.close)ahead.push({venue:v.venue,round:v.round,close:v.close})}}
  return {today,all,ahead:ahead.sort((a,b)=>Date.parse(a.close)-Date.parse(b.close))};
}
// kinds：[{k,name,on:自動取得が入か,x:hitotsu の答え}]、t：今
export function zentai({day,t,kinds}){
  const rows=kinds.map(({k,name,on,x})=>({k,name,on:!!on,today:x.today,all:x.all,next:x.ahead.find(r=>Date.parse(r.close)>t)||null}));
  return {day,rows,today:rows.reduce((a,r)=>add(a,r.today),{...zero(),left:0}),all:rows.reduce((a,r)=>add(a,r.all),zero())};
}
