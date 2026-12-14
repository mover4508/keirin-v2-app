// PDCA（計画・実行・評価・改善）と、システム全体のOODA（観察・状況判断・意思決定・実行）。
// 計画（目標）は人が決めた数字ではなく、予想そのものが出した見込み（当たる確率・払戻の見込み）にする。
// 評価は「計画と実績の差」を原因ごとに円で分ける：
//   実績の払戻 ＝ 計画の払戻 ＋ 的中のずれ（当たる・外れるの差） ＋ オッズの下がり（貼った後に締切までにオッズが下がった分）
// 改善は、差の大きい原因から「使う人がすること」と「システムが優先して検証すること」を決め、次の計画（探索ループの重点）へ入れる。
import {poissonBinomLower,pText,tooFewHits} from './stats.mjs';

const pct=x=>(100*x).toFixed(1)+'%';
const yenS=x=>(x>=0?'+':'−')+Math.abs(Math.round(x)).toLocaleString('ja-JP')+'円';
const med=a=>{if(!a.length)return null;const x=[...a].sort((p,q)=>p-q),m=x.length>>1;return x.length%2?x[m]:(x[m-1]+x[m])/2};
export const TYPES3=['堅め','標準','荒れ'];

// 1レース分の、計画と実績の内訳
export function raceLedger(r,winsOf,closeAt){
  const f=r.frozen,w=winsOf(r.result);
  const plan=f.tickets.reduce((s,t)=>s+(t.q??0)*t.odds*100,0);
  let atOdds=0,back=0;
  for(const t of f.tickets){const x=w.find(v=>v.k===t.k);if(x){atOdds+=t.odds*100;back+=x.pay}}
  const hit=back>0,mins=closeAt?(Date.parse(closeAt)-Date.parse(r.at))/60e3:null;
  return {id:r.id,date:r.date,type:f.type,stars:f.stars,P:Math.min(1,f.P??0),plan,stake:f.stake,hit,back,
    luck:atOdds-plan,drop:back-atOdds,gami:hit&&back<=f.stake,mins,repaste:r.versions?.length||0};
}
// 的中数が計画（予想の確率の合計）と比べて多いか少ないか
export function hitCheck(ps,k){
  if(!ps.length)return {text:'まだ確定した予想がありません',low:1,high:1};
  const low=poissonBinomLower(ps,k),high=k>0?1-poissonBinomLower(ps,k-1):1;
  if(tooFewHits(ps))return {text:'データ不足：計画より少ないか判断できません',low,high};
  const text=low<.05?'計画より少ない（少ない方向の片側検定 '+pText(low)+'）':high<.05?'計画より多い（多い方向の片側検定 '+pText(high)+'）':'計画の範囲内（少ない方向 '+pText(low)+'）';
  return {text,low,high};
}
function sum(rows,f){return rows.reduce((s,x)=>s+f(x),0)}

// rows: raceLedger の配列、gap: 前後のレースの締切の間隔（分、記録から求めた値）、pendingLate: 締切を過ぎて結果待ちのレース数
export function pdca(rows,{gap=null,pendingLate=0,trials=[],adoptions=[],lossCheck=null}={}){
  const n=rows.length,stake=sum(rows,x=>x.stake),plan=sum(rows,x=>x.plan),back=sum(rows,x=>x.back);
  const luck=sum(rows,x=>x.luck),drop=sum(rows,x=>x.drop),hits=rows.filter(x=>x.hit).length,gami=rows.filter(x=>x.gami).length;
  const hc=hitCheck(rows.map(x=>x.P),hits);
  const timed=rows.filter(x=>x.mins!=null),near=gap?timed.filter(x=>x.mins<=gap):[],far=gap?timed.filter(x=>x.mins>gap):[];
  const dropOf=a=>{const h=a.filter(x=>x.hit);const atOdds=sum(h,x=>x.back-x.drop);return atOdds?sum(h,x=>x.back)/atOdds:null};
  const typeRows=TYPES3.map(t=>{const a=rows.filter(x=>x.type===t);return {type:t,n:a.length,hits:a.filter(x=>x.hit).length,planHits:sum(a,x=>x.P),
    stake:sum(a,x=>x.stake),plan:sum(a,x=>x.plan),back:sum(a,x=>x.back),luck:sum(a,x=>x.luck),drop:sum(a,x=>x.drop)}});
  // ── 計画（目標とKPI）
  const kpi=[
    {name:'的中率',plan:n?pct(sum(rows,x=>x.P)/n)+'（予想の確率の平均）':'—',actual:n?pct(hits/n)+'（'+hits+'/'+n+'R）':'—',check:hc.text},
    {name:'回収率',plan:stake?pct(plan/stake)+'（予想の払戻の見込み）':'—',actual:stake?pct(back/stake):'—',
      check:n?'差 '+yenS(back-plan)+'＝的中のずれ '+yenS(luck)+'・オッズの下がり '+yenS(drop):'—'},
    {name:'取りガミ',plan:'0回',actual:gami+'回',check:gami?'取りガミ防止の見込みを検証します':'○'},
    {name:'貼る時刻',plan:gap?'締切の直前（あと'+Math.round(gap)+'分以内）':'締切の直前',
      actual:timed.length?'締切の中央'+Math.round(med(timed.map(x=>x.mins)))+'分前・直前は'+near.length+'/'+timed.length+'R':'—',
      check:near.length&&far.length&&dropOf(near)!=null&&dropOf(far)!=null?'的中の払戻÷予想時のオッズ：直前 '+dropOf(near).toFixed(2)+'倍・早め '+dropOf(far).toFixed(2)+'倍':
        far.length?'早く貼るほど、締切までにオッズが動きます（貼り直すと最新のオッズで予想し直します）':'○'}
  ];
  if(lossCheck)kpi.push(lossCheck);
  // ── 評価：日ごと（計画と実績）と、原因の内訳（円）
  const days=[...new Set(rows.map(x=>x.date))].sort().map(date=>{const a=rows.filter(x=>x.date===date);
    const t=TYPES3.map(type=>({type,v:sum(a.filter(x=>x.type===type),x=>x.luck)})).sort((p,q)=>p.v-q.v)[0];
    const parts=[{name:'的中のずれ（'+t.type+'）',v:t.v},{name:'オッズの下がり',v:sum(a,x=>x.drop)}].sort((p,q)=>p.v-q.v);
    return {date,n:a.length,hits:a.filter(x=>x.hit).length,planHits:sum(a,x=>x.P),stake:sum(a,x=>x.stake),back:sum(a,x=>x.back),plan:sum(a,x=>x.plan),
      cause:parts[0].v<0?parts[0].name+' '+yenS(parts[0].v):'計画どおり以上'}});
  const causes=[...typeRows.map(t=>({name:'的中のずれ・'+t.type,yen:t.luck,key:'band',type:t.type})),{name:'オッズの下がり',yen:drop,key:'gami'}];
  // ── 改善：差の大きい原因から、することを決める
  const avg=n?stake/n:100,weight=y=>1+Math.sqrt(Math.max(0,-y)/avg);
  const worst=[...typeRows].sort((a,b)=>a.luck-b.luck)[0];
  const focus={basis:1,gami:weight(drop)+gami,bands:worst?weight(worst.luck):1,tau:1,pts:worst?weight(worst.luck):1};
  const actions=[];
  if(far.length)actions.push({who:'使う人',text:'締切の直前'+(gap?'（あと'+Math.round(gap)+'分以内）':'')+'に、オッズ表を貼り直す。最新のオッズで予想し直します（前の予想も記録に残ります）。'+(drop<0?'貼った後のオッズの下がり：これまで '+yenS(drop):'')});
  if(pendingLate)actions.push({who:'使う人',text:'締切を過ぎたレースの結果表を貼る（'+pendingLate+'R）。評価と学習に使います。'});
  if(drop<0||gami)actions.push({who:'システム',text:'取りガミ防止の見込み（締切までのオッズの下がり）を優先して検証'});
  if(worst&&worst.luck<0)actions.push({who:'システム',text:'「'+worst.type+'」の差が最大（'+yenS(worst.luck)+'）。帯の境目と、自信度ごとの点数を優先して検証'});
  if(hc.low<.05)actions.push({who:'システム',text:'的中が計画より少ないため、予想の確率を直す案も検証'});
  const act=[...adoptions.slice(-3).reverse().map(a=>'採用：'+a.change),...trials.map(t=>'検証中：'+t.change+'（新しい結果 '+(t.progress||0)+'R）')];
  return {plan:kpi,actions,do:{settled:n,stake,back,repaste:rows.filter(x=>x.repaste).length},
    check:{days,types:typeRows,causes,totals:{n,stake,plan,back,luck,drop,hits,planHits:sum(rows,x=>x.P),gami},hit:hc},act,focus};
}
