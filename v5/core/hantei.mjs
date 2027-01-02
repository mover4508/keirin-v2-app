// 判別の成績と点検（7.0.0）：方式・区分・自信度ごとの成績、見込みと実際の突き合わせ、決まりの点検、画面の文。
//  数え方：どのレースも、出した組を1点100円で買ったときの計算。その方式の払戻が結果に書いてあるレースだけを数える
//  （書いていないレースは、外れだけが分かって当たりが分からないので、入れると実際より悪く見える。払戻は、あとから取り直して補う）
import {seisan,houOf,carsOf,keyHou,nameHou,nameKumi,validKumi,houList,HOU,TEN,RIN} from './houshiki.mjs';
import {KUBUN,sorotta,imaNo,validNerai,validPointStudy,validTrio,validSkip} from './hou.mjs';
import {kotobaOf} from './engines.mjs';
import {poissonBinomLower,tooFewHits,binomUpper} from './stats.mjs';
export const SINCE7='7.0.0';
export const isHou=f=>!!f?.hou;
// その組の方式の払戻が、結果に書いてあるか
export const haraiAri=(res,tickets)=>{const has=new Set((res?.pays||[]).map(([k])=>houOf(k)));if(res?.k!=null||res?.wins?.length)has.add('R');return (tickets||[]).every(t=>has.has(houOf(t.k)))&&seisan(res,tickets).known};
export const payoutPending=r=>!!(isHou(r?.frozen)&&['normal','deadheat'].includes(r.result?.kind)&&!haraiAri(r.result,r.frozen.tickets));
const zero=()=>({n:0,hit:0,up:0,stake:0,back:0,P:0,E:0});
// 1レース分：h 方式・type 区分・s 自信度・P どれか当たる見込み・E 100円あたりの戻りの見込み
export const rowOf=(f,res,more={})=>{const {hit,back}=seisan(res,f.tickets),stake=100*f.tickets.length;return {h:f.hou,type:f.type,s:f.stars,P:f.P,E:f.E,n:f.tickets.length,hit,back,stake,...(f.hou===RIN?{bun:bunOf(f.tickets,res)}:{}),...more}};
// 方式を組み合わせた予想（7.4.0）を、方式ごとに分ける：その方式の組だけを買ったとみなした分
const bunOf=(T,res)=>HOU.map(h=>{const L=T.filter(t=>houOf(t.k)===h);if(!L.length)return null;const {hit,back}=seisan(res,L);return {h,n:L.length,hit,back,stake:100*L.length,P:Math.min(1,L.reduce((a,t)=>a+t.q,0)),E:L.reduce((a,t)=>a+t.e,0)/L.length}}).filter(Boolean);
export function matomeru(rows){const x=zero();for(const r of rows){x.n++;x.hit+=r.hit?1:0;x.up+=r.back>r.stake?1:0;x.stake+=r.stake;x.back+=r.back;x.P+=r.P;x.E+=r.E*r.n}if(x.stake){const m=x.back/x.stake;let v=0;for(const r of rows)v+=(r.back-m*r.stake)**2;x.se=+(100*Math.sqrt(v)/x.stake).toFixed(1)}x.P=+x.P.toFixed(1);x.E=Math.round(x.E);x.net=x.back-x.stake;return x}
const by=(rows,keys,f,name)=>keys.map(k=>({k,name:name(k),...matomeru(rows.filter(r=>f(r)===k))}));
export const wakeru=(rows,sport)=>({all:matomeru(rows),byHou:by(rows.flatMap(r=>r.bun||[r]),HOU,r=>r.h,k=>nameHou(k,sport)).filter(x=>x.n),byType:by(rows,KUBUN,r=>r.type,k=>k),byStar:by(rows,[1,2,3,4,5],r=>r.s,k=>'★'+k)});
// 見込みと実際：当たる見込みの高さで分けて、見込みの回数と、本当に当たった回数を並べる
export const SEN=[0,.2,.3,.4,.5,.6,.7,.8,1.01];
export const awase=rows=>SEN.slice(0,-1).map((lo,i)=>{const L=rows.filter(r=>r.P>=lo&&r.P<SEN[i+1]);return {lo,hi:Math.min(1,SEN[i+1]),n:L.length,exp:+L.reduce((a,r)=>a+r.P,0).toFixed(1),hit:L.filter(r=>r.hit).length}}).filter(x=>x.n);
// 区分の見立ての当たり外れ。list：[{type,pay（3連複の払戻）,cuts（予想したときの境目）}]
export function kubunHit(list){const c=KUBUN.map(()=>[0,0,0]);let n=0,hit=0;for(const x of list){const i=KUBUN.indexOf(x.type);if(i<0||!(x.pay>=100)||!x.cuts)continue;const t=x.pay<x.cuts[0]?0:x.pay<x.cuts[1]?1:2;c[i][t]++;n++;if(i===t)hit++}return {n,hit,c}}
// 7.1.10：同じ確定レースについて、本予想と締切前に固定した1・2・3点案を比較する。
// 古い予想、候補不足、時刻不明、返還・同着等は未確認。試算のために過去の予想を作り直さない。
export function pointCompare(races){
  const zero=()=>({n:0,hit:0,stake:0,back:0,net:0}),base=zero(),plans=[1,2,3].map(n=>({points:n,...zero()})),selection=[0,0,0,0],tensu={};
  let legacy=0,missing=0,incomplete=0,pending=0,unverified=0,excluded=0,skipped=0;const seen=new Set(),miokuri=[1,2,3].map(n=>({points:n,...zero()}));
  const add=(x,tickets,res)=>{const {hit,back}=seisan(res,tickets),stake=tickets.length*100;x.n++;x.hit+=hit?1:0;x.stake+=stake;x.back+=back;x.net+=back-stake};
  for(const r of races){const f=r.frozen,res=r.result;if(!f||r.sport&&r.sport!=='rin'||r.source!=='v5'||seen.has(r.id))continue;seen.add(r.id);
    // 見送ったレース（7.2.0）：見送ったときに残した案を「もし買っていたら」として、同じ点検を通ったものだけ、別に数える（見送りが正しかったかを、後から確かめる）
    if(!imaNo(f)){legacy++;continue} // 前の方式（3連複など）の予想と見送りは、混ぜない
    if(validSkip(f)){skipped++;if(f.pointStudy?.plans.length===3&&res&&!kurabe(r,f.pointStudy.plans.map(x=>x.tickets)))f.pointStudy.plans.forEach((x,i)=>add(miokuri[i],x.tickets,res));continue}
    selection[Math.min(3,f.tickets.length-1)]++;tensu[f.tickets.length]=(tensu[f.tickets.length]||0)+1;
    if(!validPointStudy(f)){missing++;continue}
    if(f.pointStudy.plans.length!==3){incomplete++;continue}
    if(!res){pending++;continue}
    const all=[f.tickets,...f.pointStudy.plans.map(x=>x.tickets)],ng=kurabe(r,all);if(ng==='excluded'){excluded++;continue}if(ng){unverified++;continue}
    add(base,f.tickets,res);f.pointStudy.plans.forEach((x,i)=>add(plans[i],x.tickets,res));
  }
  return {selection,tensu,n:base.n,base,plans,legacy,missing,incomplete,pending,unverified,excluded,skipped,miokuri:{n:miokuri[0].n,plans:miokuri},noSpend:{n:base.n,stake:0,back:0,net:0}};
}
// 点数の案を、確定した結果と比べてよいレースか。よければ null、だめなら理由（excluded＝同着・返還・欠車、unverified＝時刻や払戻を確かめられない）
function kurabe(r,all){
  const f=r.frozen,res=r.result;if(res.kind!=='normal'||res.refund&&(!Array.isArray(res.refund)||res.refund.length))return 'excluded';
  const at=Date.parse(f.at),end=Date.parse(res.at),cl=[r.close,res.officialClose].filter(x=>x!=null).map(Date.parse);
  if(!Number.isFinite(at)||!Number.isFinite(end)||!cl.length||cl.some(x=>!Number.isFinite(x)||at>=x||end<x)||!validTrio(res.k)||!Number.isSafeInteger(res.pay)||res.pay<100)return 'unverified';
  const ns=Array.isArray(r.riders)&&r.riders.length?r.riders.map(x=>+x?.n):Array.isArray(r.ns)&&r.ns.length?r.ns:Number.isInteger(r.n)&&r.n>=3&&r.n<=9?Array.from({length:r.n},(_,i)=>i+1):[],known=new Set(ns);
  const scratch=new Set((Array.isArray(res.finish)?res.finish:[]).filter(x=>x&&/欠|取消|除外/.test(String(x.rank))).map(x=>+x.n));
  if(all.some(T=>T.some(t=>carsOf(t.k).some(n=>scratch.has(n)))))return 'excluded';
  const top=(Array.isArray(res.finish)?res.finish:[]).filter(x=>x&&/^[123]$/.test(String(x.rank))).sort((a,b)=>+a.rank-+b.rank);if(top.length>=3&&(top.length!==3||top.some((x,i)=>+x.rank!==i+1)||keyHou('R',top.map(x=>+x.n))!==res.k))return 'unverified';
  // その方式の払戻が、着順どおりの組について、結果に書いてあるか
  const O=top.map(x=>+x.n),H=f.hou===RIN?[...new Set(all.flat().map(t=>houOf(t.k)))]:[f.hou];if(top.length<3||!haraiAri(res,all.flat())||!H.every(h=>seisan(res,[{k:keyHou(h,O.slice(0,TEN[h]))}]).hit))return 'unverified';
  return ns.length<3||!carsOf(res.k).every(n=>known.has(n))||all.some(T=>T.some(t=>!carsOf(t.k).every(n=>known.has(n))))?'unverified':null;
}
// ── 記録から：実際に出した予想（live）と、今の判別でこれまでのレースを予想し直した試算（sai）
export function seiseki(sys){
  const key=sys.gen+'|'+sys.state.events.length;if(sys._hou?.key===key)return sys._hou.v;
  const sp=sys.sport,live=[],kub=[],sai=[],D=sys.brain.derived;let wait=0,mada=0,skipped=0,skipWaiting=0;
  for(const r of sys.races.values()){const f=r.frozen,res=r.result,ok=res?.kind==='normal'||res?.kind==='deadheat';
    if(sp?isHou(f):imaNo(f)){if(!res){wait++;if(!sp&&validSkip(f))skipWaiting++;}else if(ok){if(!sp&&validSkip(f))skipped++;else if(haraiAri(res,f.tickets))live.push(rowOf(f,res,{id:r.id,date:r.date}));else mada++;if(res.kind==='normal')kub.push({type:f.type,pay:+res.pay,cuts:f.kubun.cuts})}}
    if(res?.kind==='normal'){const d=D.get(r.id),x=d?.decision;if(x?.h&&x.tickets.length&&haraiAri(res,x.tickets))sai.push(rowOf({hou:x.h,type:d.type,stars:d.stars,P:x.P,E:x.E,tickets:x.tickets},res,{id:r.id,date:r.date}))}}
  // 見送りの答え合わせ（7.8.0、競輪）：これまでのレースを、いまの線で分けて、見送る側を「もし買っていたら」で数える。予想する側（sai）と並べて、線が役に立っているかを見る
  const mi=[];if(!sp)for(const [id,x] of sys.outcome(sys.pol)){const M=x.f?.miokuri,P=x.f?.pointStudy?.plans,T=M?.moshi?.map(k=>({k}))||P?.[(M?.ten||1)-1]?.tickets,r=sys.races.get(id);if(M&&T&&haraiAri(r.result,T)){const {hit,back}=seisan(r.result,T);mi.push({hit,back,stake:100*T.length,P:M.best,E:0,n:T.length})}}
  const days=sai.map(x=>x.date).sort(),v={...wakeru(live,sp),wait,mada,...(!sp?{skipped,skipWaiting}:{}),kubun:kubunHit(kub),awase:awase(live),hazure:hazure(sys),sai:sai.length?{...wakeru(sai,sp),awase:awase(sai),...(mi.length?{mi:matomeru(mi)}:{}),from:days[0],to:days.at(-1)}:null,names:Object.fromEntries(houList(sp,9).map(h=>[h,nameHou(h,sp)]))};
  sys._hou={key,v,rows:live};return v;
}
export const liveRows=sys=>{seiseki(sys);return sys._hou.rows};
// 外れの中身：買った組の人が、ねらいの着に何人入っていたか
export function hazure(sys){
  const T={あと1人:0,'順番ちがい':0,'2人以上ちがい':0};let n=0;
  for(const r of sys.races.values()){const f=r.frozen;if(!(sys.sport?isHou(f):imaNo(f))||!f.tickets.length||r.result?.kind!=='normal'||seisan(r.result,f.tickets).hit)continue;const fin=(r.result.finish||[]).filter(x=>/^[123]$/.test(String(x.rank))).sort((a,b)=>a.rank-b.rank).map(x=>+x.n);if(fin.length!==3)continue;n++;
    const L=f.tickets.map(t=>{const h=houOf(t.k),c=carsOf(t.k),need=h==='T'?1:h==='Q'||h==='E'?2:3,left=c.filter(x=>!fin.slice(0,need).includes(x)).length;return left}),m=Math.min(...L);T[m===0?'順番ちがい':m===1?'あと1人':'2人以上ちがい']++}
  return {n,rows:Object.entries(T).map(([name,k])=>({name,n:k})).filter(x=>x.n)};
}
// PDCAの評価に使う、1レース分の計画（見込み）と実績（7.0.0）。見込みどおりに当たって、見込みどおりの払戻なら、差は0になる
export function houLedger(r,close){
  const f=r.frozen,T=f.tickets,{hit,back}=seisan(r.result,T),pay=t=>t.q>0?t.e/t.q:0,plan=T.reduce((a,t)=>a+t.e,0),at=T.filter(t=>seisan(r.result,[t]).hit).reduce((a,t)=>a+pay(t),0),stake=100*T.length,v0=r.versions?.find(v=>imaNo(f)?imaNo(v.frozen):isHou(v.frozen));
  const row={id:r.id,date:r.date,type:f.type,h:f.hou,stars:f.stars,P:Math.min(1,f.P),Pq:Math.min(1,f.P),plan,stake,hit,back,sim:T.map(t=>({p:t.q,pay:pay(t)})),luck:at-plan,drop:back-at,gami:hit&&back<=stake,mins:close?(Date.parse(close)-Date.parse(r.at))/60e3:null,repaste:r.versions?.length||0,fetched:!!r.fetched};
  if(v0&&haraiAri(r.result,v0.frozen.tickets)){const x=seisan(r.result,v0.frozen.tickets);row.first={hit:x.hit,profit:x.back-100*v0.frozen.tickets.length,pm:null};row.final={hit,profit:back-stake,pm:null}}
  return row;
}
// ── 決まりの点検（利用者の決まり、12/30）：rows＝[{label,date,f,late}]
//  7.2.0：1つの予想は、1回だけ点検して覚えておく（記録した予想は変わらないので。レースが何千になっても、画面が待たされない）
const rule=(name,rows,bad)=>({name,n:rows.length,bad:rows.filter(bad).map(r=>({label:r.label,date:r.date}))}),MITA=new WeakMap(),
  mita=f=>{let v=MITA.get(f);if(!v){const T=f.tickets||[];MITA.set(f,v={han:!sorotta(f),nashi:!T.length,miokuri:validSkip(f),en:f.stake!==100*T.length,ten:T.length>(f.cap||3),kumi:f.hou===RIN?T.some(t=>!validKumi(RIN,t.k)):T.some(t=>houOf(t.k)!==f.hou||carsOf(t.k).length!==TEN[f.hou]||new Set(carsOf(t.k)).size!==TEN[f.hou])})}return v};
// 縮めた予想（shimau.mjs）に、点検の答えを引き継ぐ
export const mitaUtsusu=(a,b)=>{if(isHou(a)&&b&&a!==b)MITA.set(b,mita(a))};
export const houRules=(rows,allowSkip=false)=>[rule('毎回、必ず、区分と方式を判別する',rows,r=>mita(r.f).han),rule(allowSkip?'見送りは理由を記録し0点・0円':'どのレースも見送らない',rows,r=>mita(r.f).nashi&&!(allowSkip&&mita(r.f).miokuri)),rule('1点は100円',rows,r=>mita(r.f).en),rule(allowSkip?'点数は、0点から上限まで':'点数は、1点から上限まで',rows,r=>mita(r.f).ten),
  rule('組の書き方が、方式と合っている',rows,r=>mita(r.f).kumi),rule('締切より前に決める',rows.filter(r=>r.late!=null),r=>r.late)];
// ── 計画と実績の差のうち、偶然とは言えないもの（学習のループが、近い案から先に試す）
export function houAims(sys,level){
  const R=liveRows(sys),T=[];for(const [name,L] of [['当たりが見込みより少ない',R],...KUBUN.map(t=>['「'+t+'」の区分で、当たりが見込みより少ない',R.filter(r=>r.type===t)])]){const ps=L.map(r=>Math.min(1,r.P));if(ps.length>=30&&!tooFewHits(ps))T.push({name,n:L.filter(r=>r.hit).length,exp:ps.reduce((a,b)=>a+b,0),p:poissonBinomLower(ps,L.filter(r=>r.hit).length)})}
  return T.filter(x=>x.p<level/Math.max(1,T.length)).sort((a,b)=>a.p-b.p).map(x=>({...x,kind:'計画',over:true}));
}
// 区分の見立てが、くじ引き（3つに1つ）より当たっているか
export const kubunSkill=K=>K.n?{n:K.n,hit:K.hit,p:binomUpper(K.n,K.hit,1/3)}:null;
// ── 画面の文（決めるまでの流れ。観察 → 区分の判別 → 方式の判別 → 実行）
const hm=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString().slice(11,16),pc=x=>Math.round(100*x)+'％';
export function nagare(sys,r,close){
  const f=r.frozen,K=kotobaOf(r),w=r.weather,sp=sys.sport,before=close?Math.round((Date.parse(close)-Date.parse(r.at))/60e3):null,left=before==null||before<0?'':'締切の'+(before<120?before+'分':Math.floor(before/60)+'時間'+(before%60?before%60+'分':''))+'前',
    ba=!sp?(w?.sky?w.sky+(w.wind!=null?'・風'+w.wind+'m':''):''):sp==='fune'?(w?.wind!=null?'風'+w.wind+'m'+(w.wave!=null?'・波'+w.wave+'cm':''):r.riders.length?'展示の前':''):sp==='auto'?(r.track?'走路は'+r.track:''):(r.going?'馬場 '+r.going:''),n=r.riders.length||r.n||null,o=(f.hantei||[]).slice(1,3).map(x=>nameHou(x.h,sp)+'（'+pc(x.P)+'）').join('、');
  return {観察:[n?n+K.no+'の'+K.hyo:K.hyo,left,ba,f.learned?'学んだレース '+f.learned.toLocaleString('ja-JP'):''].filter(Boolean).join('・'),
    区分の判別:'「'+f.type+'」（'+KUBUN.map((t,i)=>t+pc(f.kubun.P[i])).join('・')+'）',
    方式の判別:!sp&&validSkip(f)?f.miokuri.reason:f.hou===RIN?'「'+nameKumi(f.tickets,sp)+'」を組み合わせ（どれか当たる見込み'+pc(f.P)+'・100円が平均'+f.E+'円）':(!sp&&f.hantei?.length===1?'「'+nameHou(f.hou,sp)+'」固定（当たる見込み'+pc(f.P)+'・100円が平均'+f.E+'円）':(f.hantei||[]).length+'つの方式を見比べて、「'+nameHou(f.hou,sp)+'」（当たる見込み'+pc(f.P)+'・100円が平均'+f.E+'円）'+(o?'。次の候補は '+o:'')),
    実行:hm(r.at)+'に、'+(!sp&&validSkip(f)?'見送り・':'')+f.tickets.length+'点・'+100*f.tickets.length+'円で記録。結果が出たら、区分・方式・順番・払戻の見込みを、それぞれ直す'};
}
