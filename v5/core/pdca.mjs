// PDCA（計画・実行・評価・改善）と、システム全体のOODA（観察・状況判断・意思決定・実行）。
// 計画（目標）は人が決めた数字ではなく、予想そのものが出した見込み（当たる確率・払戻の見込み）にする。
// 評価は「計画と実績の差」を原因ごとに円で分ける：
//   実績の払戻 ＝ 計画の払戻 ＋ 的中のずれ（当たる・外れるの差） ＋ オッズの下がり（貼った後に締切までにオッズが下がった分）
// 改善は、差の大きい原因から「使う人がすること」と「システムが優先して検証すること」を決め、次の計画（学習のループの重点）へ入れる。
import {poissonBinomLower,pText,tooFewHits,tooFewSign,signTest,binomUpper,pairedLess,upperTail} from './stats.mjs';
import {rng} from './explore.mjs';
import {brief} from './moves.mjs';

// ── 判定（利用者の行動規範：採用・条件付き採用・保留・棄却・追加調査）
// 仮説ごとに片側検定のp値を出し、表に並べた仮説の数で基準を割る（多くの検定の中の偶然を割り引く）。
//   追加調査：データ不足（全部が仮説どおりでも基準を下回れない）
//   採用：基準（5%÷仮説の数）を下回る／条件付き採用：5%は下回るが基準は下回らない、または前提つき
//   棄却：反対の方向に5%を下回る／保留：どちらとも言えない
export const VERDICTS=['採用','条件付き採用','保留','棄却','追加調査'];
export function judge({p,pOpp=1,few=false,m=1,cond=null,level=.05}){
  if(few)return {v:'追加調査',why:'データ不足'};
  if(p<level/m)return cond?{v:'条件付き採用',why:cond}:{v:'採用',why:pText(p)};
  if(p<level)return {v:'条件付き採用',why:pText(p)+'（多くの検定の中の1つとして割り引く）'};
  if(pOpp<level)return {v:'棄却',why:'反対の方向 '+pText(pOpp)};
  return {v:'保留',why:'偶然と区別できない（'+pText(p)+'）'};
}

const pct=x=>(100*x).toFixed(1)+'%';
const yenS=x=>(x>=0?'+':'−')+Math.abs(Math.round(x)).toLocaleString('ja-JP')+'円';
const med=a=>{if(!a.length)return null;const x=[...a].sort((p,q)=>p-q),m=x.length>>1;return x.length%2?x[m]:(x[m-1]+x[m])/2};

// 1レース分の、計画と実績の内訳
export function raceLedger(r,winsOf,closeAt){
  const f=r.frozen,w=winsOf(r.result);
  // 計画（基準）は理論＝市場の確率。予想の確率は買い目を選ぶ時に市場より高いものを選ぶため、選んだ買い目では高めに出る（選び方による偏り）。
  const inv=!f.noOdds&&r.odds?.length?r.odds.reduce((a,o)=>a+1/o.odds,0):null,pmOf=t=>inv?(1/t.odds)/inv:(t.q??0);
  const plan=f.tickets.reduce((s,t)=>s+pmOf(t)*t.odds*100,0),Pm=f.tickets.reduce((s,t)=>s+pmOf(t),0);
  let atOdds=0,back=0;
  for(const t of f.tickets){const x=w.find(v=>v.k===t.k);if(x){atOdds+=t.odds*100;back+=x.pay}}
  const hit=back>0,mins=closeAt?(Date.parse(closeAt)-Date.parse(r.at))/60e3:null;
  const row={id:r.id,date:r.date,type:f.type,stars:f.stars,P:Math.min(1,Pm),Pq:Math.min(1,f.P??0),plan,stake:f.stake,hit,back,
    sim:f.tickets.map(t=>({p:pmOf(t),pay:t.odds*100})),
    luck:atOdds-plan,drop:back-atOdds,gami:hit&&back<=f.stake,mins,repaste:r.versions?.length||0,fetched:!!r.fetched};
  // 貼り直したレース：同じレースの最初の予想と、数えた予想（締切前の最後）を比べる
  const v0=r.versions?.[0];
  if(v0?.frozen&&w.length){
    const pmOf=(odds,k)=>{if(!odds?.length)return null;const inv=odds.reduce((a,o)=>a+1/o.odds,0),o=odds.find(x=>x.k===k);return o?(1/o.odds)/inv:null};
    let b0=0;for(const t of v0.frozen.tickets){const x=w.find(v=>v.k===t.k);if(x)b0+=x.pay}
    row.first={hit:b0>0,profit:b0-v0.frozen.stake,pm:pmOf(v0.odds,w[0].k)};row.final={hit,profit:back-f.stake,pm:pmOf(r.odds,w[0].k)};
  }
  return row;
}
// 的中数が計画（予想の確率の合計）と比べて多いか少ないか
export function hitCheck(ps,k,level=.05){
  if(!ps.length)return {text:'まだ確定した予想がありません',low:1,high:1};
  const low=poissonBinomLower(ps,k),high=k>0?1-poissonBinomLower(ps,k-1):1;
  if(tooFewHits(ps))return {text:'データ不足：理論より少ないか判断できません',low,high};
  const text=low<level?'理論より少ない（少ない方向の片側検定 '+pText(low)+'）':high<level?'理論より多い（多い方向の片側検定 '+pText(high)+'）':'理論の範囲内（少ない方向 '+pText(low)+'）';
  return {text,low,high};
}
function sum(rows,f){return rows.reduce((s,x)=>s+f(x),0)}

// レースが多いときは、何万回も試す代わりに、式で出す（7.2.0。レースが数千になると、結果が1つ入るたびに、スマホで10秒以上かかっていた）：
//  1レースずつの平均・散らばり・ゆがみを足し合わせ、正規分布にゆがみの直しを入れて、合計が x 円以下になる確率を出す。試す方法との差は 0.5％より小さい（150レース以上のとき）
export function goukeiP(rows,x){
  let m=0,v=0,g=0;for(const r of rows){let s=0,a=0,b=0,c=0;for(const t of r.sim||[]){const p=Math.max(0,Math.min(t.p,1-s));s+=p;a+=p*t.pay;b+=p*t.pay**2;c+=p*t.pay**3}m+=a;v+=b-a*a;g+=c-3*a*b+2*a**3}
  if(!(v>0))return x>=m?1:0;const z=(x-m)/Math.sqrt(v),f=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);return Math.max(0,Math.min(1,1-upperTail(z)-f*(z*z-1)*g/v**1.5/6));
}
// rows: raceLedger の配列、gap: 前後のレースの締切の間隔（分、記録から求めた値）、pendingLate: 締切を過ぎて結果待ちのレース数
const simCache=new Map();
export function pdca(rows,{gap=null,pendingLate=0,trials=[],adoptions=[],lossCheck=null,drift=null,extra=null,sim=true,level=.05,sims=20000,free=false,aims=null,hou=false}={}){
  const n=rows.length,stake=sum(rows,x=>x.stake),plan=sum(rows,x=>x.plan),back=sum(rows,x=>x.back);
  const luck=sum(rows,x=>x.luck),drop=sum(rows,x=>x.drop),hits=rows.filter(x=>x.hit).length,gami=rows.filter(x=>x.gami).length;
  const hc=hitCheck(rows.map(x=>x.P),hits,level);
  const timed=rows.filter(x=>x.mins!=null&&!x.fetched),near=gap?timed.filter(x=>x.mins<=gap):[],far=gap?timed.filter(x=>x.mins>gap):[];
  // 自動取得のレース（6.12.2）：締切の直前に自動で取り直すので、使う人に貼り直しを勧めるのは、自動取得を始めた後にも早い時刻に貼ったレースがあるときだけ
  const autoTimed=rows.filter(x=>x.mins!=null&&x.fetched),firstAuto=rows.findIndex(x=>x.fetched),recentFar=firstAuto<0?far:far.filter(x=>rows.indexOf(x)>firstAuto);
  const dropOf=a=>{const h=a.filter(x=>x.hit);const atOdds=sum(h,x=>x.back-x.drop);return atOdds?sum(h,x=>x.back)/atOdds:null};
  // ── 検証する仮説（反証できる形で）と判定
  const hyp=[];
  const hitsOf=a=>a.filter(x=>x.hit).length;
  if(n){const ps=rows.map(x=>x.P);
    hyp.push({key:'hit',text:'的中が理論（市場）より少ない',n:n+'R・的中'+hits+'／理論'+sum(rows,x=>x.P).toFixed(1),p:poissonBinomLower(ps,hits),pOpp:hits>0?1-poissonBinomLower(ps,hits-1):1,few:tooFewHits(ps)})}
  if(drift?.length){const below=drift.filter(x=>x<1).length;
    hyp.push({key:'drop',text:'的中組の払戻は、予想時のオッズより下がる',n:drift.length+'件中'+below+'件',p:binomUpper(drift.length,below,.5),pOpp:binomUpper(drift.length,drift.length-below,.5),few:tooFewSign(drift.length)})}
  const pairs=rows.filter(x=>x.first&&x.final);
  {const a=pairs.filter(x=>x.final.hit&&!x.first.hit).length,b=pairs.filter(x=>x.first.hit&&!x.final.hit).length;
    hyp.push({key:'repaste',text:'締切の直前に貼り直すと、当たりやすくなる',n:'貼り直し'+pairs.length+'R・後だけ的中'+a+'・前だけ'+b,p:signTest(a,b),pOpp:signTest(b,a),few:tooFewSign(a+b)});
    const d=pairs.filter(x=>x.first.pm&&x.final.pm).map(x=>Math.log(x.first.pm)-Math.log(x.final.pm));
    hyp.push({key:'later',text:'締切に近いオッズほど確か（勝った組の市場の確率が上がる）',n:'貼り直し'+d.length+'R',p:pairedLess(d),pOpp:pairedLess(d.map(x=>-x)),few:d.length<10,
      cond:'競馬の研究では、締切間際の投票ほど情報を多く含むと報告がある（競輪での確認はこれから）'});}
  // 回収率：予想時のオッズでの払戻が、理論（市場の確率）どおりなら、これより少なくなる確率（決まった種で20,000回試す＝何度計算しても同じ値）
  if(rows.length&&sim){
    const atOdds=sum(rows,x=>x.back-x.drop),key=rows.map(x=>x.id).join('|')+'#'+atOdds+'#'+sims,N=sims;
    if(!simCache.has(key)&&rows.length*N>3e6){const p=goukeiP(rows,atOdds);simCache.clear();simCache.set(key,{le:p*N,ge:(1-p)*N})}
    if(!simCache.has(key)){const R=rng(20261215);let le=0,ge=0;
      for(let i=0;i<N;i++){let b=0;for(const x of rows){let u=R(),c=0;for(const t of x.sim||[]){c+=t.p;if(u<c){b+=t.pay;break}}}if(b<=atOdds)le++;if(b>=atOdds)ge++}
      simCache.clear();simCache.set(key,{le,ge})}
    const {le,ge}=simCache.get(key);
    hyp.push({key:'roi',text:'回収率が理論（市場）より低い（予想時のオッズで計算）',n:rows.length+'R・払戻'+Math.round(atOdds).toLocaleString('ja-JP')+'円／理論'+Math.round(plan).toLocaleString('ja-JP')+'円',
      p:le/N,pOpp:ge/N,few:tooFewHits(rows.map(x=>x.P))});
  }
  // 自信度の根拠：★4・★5のレースは、理論（市場）の見込みより多く当たるか
  {const a=rows.filter(x=>x.stars>=4);if(a.length){const ps=a.map(x=>x.P),k=hitsOf(a);
    hyp.push({key:'stars',text:'自信度★4・★5のレースは、理論（市場）より当たる',n:a.length+'R・的中'+k+'／理論'+sum(a,x=>x.P).toFixed(1),
      p:k>0?1-poissonBinomLower(ps,k-1):1,pOpp:poissonBinomLower(ps,k),few:tooFewHits(ps)})}}
  if(extra)hyp.push(...extra);
  // 予想だけで決めるとき（6.44.0）：オッズの動きに関わる仮説は、買い方に関係が無くなったので出さない
  if(free){for(const k of ['drop','later'])hyp.splice(hyp.findIndex(h=>h.key===k)>>>0,hyp.some(h=>h.key===k)?1:0);const say={hit:'的中が、予想の見込みより少ない',repaste:'締切の前に決め直すと、当たりやすくなる',roi:'回収率が、予想の見込みより低い',stars:'自信度★4・★5のレースは、見込みより当たる'};for(const h of hyp)if(say[h.key]){h.text=say[h.key];h.n=h.n.replace('理論','見込み').replace('貼り直し','決め直し')}}
  const m=hyp.length;
  for(const h of hyp)Object.assign(h,{judge:judge({...h,m,level,cond:h.p<level/m?h.cond:null})});
  const J=k=>hyp.find(h=>h.key===k);
  // ── 計画（目標とKPI）
  const DROP=free?'払戻が目安とちがった分':'オッズの下がり';
  const kpi=[
    {name:hou?'当たった割合':'的中率',plan:n?pct(sum(rows,x=>x.P)/n)+(hou?'（見込み）':'（理論）・予想'+pct(sum(rows,x=>x.Pq??x.P)/n)):'—',actual:n?pct(hits/n)+' （'+hits+'/'+n+'R）':'—',check:J('hit')?'【'+J('hit').judge.v+'】'+hc.text:hc.text},
    {name:hou?'100円の戻り':'回収率',plan:stake?hou?Math.round(100*plan/stake)+'円（見込み）':pct(plan/stake)+'（理論）':'—',actual:stake?hou?Math.round(100*back/stake)+'円':pct(back/stake):'—',
      check:n?'差 '+yenS(back-plan)+'＝的中のずれ '+yenS(luck)+'・'+DROP+' '+yenS(drop):'—'},
    {name:'取りガミ',plan:'0回',actual:gami+'回',check:gami?'取りガミ防止の見込みを検証します':'○'},
    {name:'貼る時刻',plan:gap?'締切'+Math.round(gap)+'分前以降':'締切の直前',
      actual:timed.length?'締切の中央'+Math.round(med(timed.map(x=>x.mins)))+'分前・直前は'+near.length+'/'+timed.length+'R':'—',
      check:'【'+J('repaste').judge.v+'】貼り直したレースで、最初と最後の予想を比べて確かめます（'+J('repaste').n+'）'},
    ...(autoTimed.length?[{name:'予想の時刻（自動取得）',plan:'締切の直前に取り直す',
      actual:'締切の中央'+Math.round(med(autoTimed.map(x=>x.mins)))+'分前'+(gap?'・'+Math.round(gap)+'分以内は'+autoTimed.filter(x=>x.mins<=gap).length+'/'+autoTimed.length+'R':''),
      check:autoTimed.every(x=>!gap||x.mins<=gap)?'○':'取り直せなかったレースがあります（自動取得の記録を確かめます）'}]:[])
  ];
  if(free)kpi.splice(0,kpi.length,...kpi.filter(k=>k.name!=='取りガミ'&&k.name!=='貼る時刻'));
  if(lossCheck)kpi.push(lossCheck);
  // ── 評価：日ごと（計画と実績）と、原因の内訳（円）
  const days=[...new Set(rows.map(x=>x.date))].sort().map(date=>{const a=rows.filter(x=>x.date===date);
    const parts=[{name:'的中のずれ',v:sum(a,x=>x.luck)},{name:DROP,v:sum(a,x=>x.drop)}].sort((p,q)=>p.v-q.v);
    return {date,n:a.length,hits:a.filter(x=>x.hit).length,planHits:sum(a,x=>x.P),stake:sum(a,x=>x.stake),back:sum(a,x=>x.back),plan:sum(a,x=>x.plan),
      cause:parts[0].v<0?parts[0].name+' '+yenS(parts[0].v):'計画どおり以上'}});
  // 日ごとの差は件数が少なく、ほとんどが偶然と区別できない。原因の判定は下の「検証の判定」で行う。
  const causes=[{name:'的中のずれ',yen:luck,key:'band',judge:J('hit')?.judge},{name:DROP,yen:drop,key:'gami',judge:J('drop')?.judge}];
  // ── 改善：差の大きさ（円）ではなく、証拠の強さ（検定のp値）で優先を決める。偶然と区別できない差は原因と呼ばない。
  //  aims（6.46.0、system.mjs の aims）：偶然とは言えない差。学習のループは、これに近い買い方の案から先に試す
  const actions=[];
  const dj=J('drop');
  if(recentFar.length&&!free)actions.push({who:'使う人',text:'締切の直前'+(gap?'（あと'+Math.round(gap)+'分以内）':'')+'に、オッズ表を貼り直す。【'+J('repaste').judge.v+'】'+
    (dj&&dj.judge.v!=='追加調査'?'根拠：的中組の払戻は予想時のオッズより下がる傾向（'+dj.n+'、'+pText(dj.p)+'）。':'')+'直前に貼る効果そのものは、貼り直したレースで確かめます。'});
  if(pendingLate)actions.push({who:'使う人',text:'締切を過ぎたレースの結果表を貼る（'+pendingLate+'R）。評価と学習に使います。'});
  if(!free&&(dj&&dj.p<level||gami))actions.push({who:'システム',text:'取りガミ防止の見込み（締切までのオッズの下がり）を優先して検証'});
  {const h=J('k_fav');if(h&&h.p<level)actions.push({who:'システム',text:'「荒れ」と見たレースで、人気どおりの結果が理論より多い【'+h.judge.v+'】。見立ての決め方の案を優先して検証'})}
  if(aims?.length)for(const a of aims)actions.push({who:'システム',text:'「'+a.name+'」（実際'+a.n+'・見込み'+a.exp.toFixed(1)+'、'+pText(a.p)+'）。学習のループが、これに近い買い方の案から先に試す'});
  else if(J('hit')){const h=J('hit');
    actions.push(h.p<level?{who:'システム',text:'的中が理論より少ない【'+h.judge.v+'】。買う組の選び方と点数を優先して検証'}
      :{who:'システム',text:'的中の少なさは、偶然と区別できない（'+pText(h.p)+'）。方式は変えず、検証を続ける'})}
  const act=[...adoptions.slice(-3).reverse().map(a=>'採用：'+a.change),...trials.map(t=>'検証中：'+brief(t.change)+'（新しい結果 '+(t.progress||0)+'R）')];
  return {plan:kpi,actions,hyp:hyp.map(h=>({key:h.key,text:h.text,n:h.n,p:h.p,v:h.judge.v,why:h.judge.why})),do:{settled:n,stake,back,repaste:rows.filter(x=>x.repaste).length},
    check:{days,causes,totals:{n,stake,plan,back,luck,drop,hits,planHits:sum(rows,x=>x.P),gami},hit:hc},act};
}
