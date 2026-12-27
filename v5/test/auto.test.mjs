// オートレース版の試験（6.27.0）。データはすべて作りもの。形その1は本物（12/25に届いた）と同じ名前・形、形その2は名前がちがう場合
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as M from '../auto/yomi.mjs';
import * as J from '../auto/jikan.mjs';
import * as Y from '../auto/yosoku.mjs';
import {Kiroku,check} from '../auto/kiroku.mjs';
import {createToru,CFG,closeISO} from '../auto/toru.mjs';
import {createAuto,pack,unpackAuto,DRIVE_NAME} from '../auto/index.mjs';
import {screen} from './dom.mjs';

const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-oto-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const NAMES=['青木 一','石井 二','上田 三','江口 四','大野 五','加藤 六','木村 七','久保 八'];
function trios(n){const a=[];for(let i=1;i<=n;i++)for(let j=i+1;j<=n;j++)for(let k=j+1;k<=n;k++)a.push([i,j,k]);return a}
// 1レースの作りもの：r＝乱数。速い人ほど勝ちやすい
function make(seed,n=8){const r=Y.rng(seed),g=()=>Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(6.283*r()),R=[];
  for(let i=0;i<n;i++){const h=[0,0,10,10,20,20,30,30][i],s=g()*.03,ave=3.48-h*.0011+s;R.push({n:i+1,name:NAMES[i],h,trial:+(ave-.08+g()*.012).toFixed(2),at:+(ave-.08).toFixed(3),ar:+ave.toFixed(3),st:+(.1+Math.abs(g())*.04).toFixed(2),pt:+(75-s*200).toFixed(3),r3:+Math.min(95,Math.max(5,45-s*500)).toFixed(1),t:ave*(3100+h)/100+g()*.8})}
  const fin=[...R].sort((a,b)=>a.t-b.t),k=fin.slice(0,3).map(x=>x.n).sort((a,b)=>a-b),w=R.map(x=>Math.exp(-(x.t-106.5)*.5)),O=new Map(trios(n).map(c=>[c.join('-'),+Math.max(1.5,Math.min(900,3/(c.reduce((a,i)=>a*w[i-1],1)))).toFixed(1)]));
  return {R,fin,k:k.join('-'),O}}
// 形その1：公式サイトにありそうな名前（入れ子のオッズ）
const cardA=(x,trial=true)=>({result:'Success',body:{raceInfo:{distance:3100,trackConditionCode:0,startTime:'10:45',telVoteCloseTime:'10:43'},playerList:x.R.map(p=>({carNo:p.n,playerCode:1000+p.n,playerName:p.name,placeName:'飯塚',rank:'A-'+(p.n*10),point:String(p.pt),handicap:p.h,trialRunTime:trial?String(p.trial):'',goodTrackTrialRunAve:p.at,goodTrackRaceAve:p.ar,stAve:p.st,raceDev:'0.08'+p.n,rate2:p.r3/2,rate3:p.r3,absent:'0',trialRetryCode:null})),latest3List:[],salesInfo:{rf3:1}}});
// 本物と同じ形（6.29.0）：選手の番号ごとの表に、過去走・平均・2連対率が入っている。過去走の走路（斑）を、今日の走路と読み違えないこと
const RUN=(p,i,sc)=>({raceDate:'2026-12-'+String(20-i*3).padStart(2,'0'),placeCode:5,placeName:'飯　塚',raceNo:i+1,order:String(1+(p.n+i)%8),raceTime:(p.ar+(sc?.2:0)+i*.002).toFixed(3),raceClassCode:3,accidentName:null,situationCode:sc,trialTime:(p.at+(sc?.2:0)).toFixed(2),stTime:String(p.st)});
const cardR=(x,trial=true,no=1)=>{const by=f=>Object.fromEntries(x.R.map(p=>[String(1000+p.n),f(p)]));return {result:'Success',errors:[],body:{twicePlayerExist:0,
  playerList:x.R.map(p=>({carNo:p.n,playerCode:String(1000+p.n),playerName:p.name,retireFlag:0,placeCode:5,placeName:'飯塚',age:20+p.n*3,bikeClass:1,rank:(p.n>6?'S-':'B-')+(p.n*7),handicap:p.h,trialRunTime:trial?p.trial.toFixed(2):null,trialRetryCode:null,absent:null,raceDev:'0'+(80+p.n),rate2:'20.0',rate3:String(p.r3)})),
  latest3List:by(p=>[RUN(p,0,5)]),latest10List:by(p=>[RUN(p,0,5),RUN(p,1,0),RUN(p,2,0),RUN(p,3,1)]),latest5GoodTrackList:by(p=>({aveOrder:3,rate2:null,raceList:[RUN(p,1,0),RUN(p,2,0),RUN(p,4,0)]})),latest5WetTrackList:by(p=>({raceList:[RUN(p,3,1)]})),latest5SpotsTrackList:by(()=>({raceList:[]})),
  latest90List:by(p=>({runCount:20,winCount:3,stAve:String(p.st),goodTrackTraialAve:p.at.toFixed(2),goodTrackRaceAve:p.ar.toFixed(3),goodTrackRaceBest:(p.ar-.03).toFixed(3)})),latest180List:by(p=>({goodTrackOdds:{rate2:'3'+p.n+'.0'},wetTrackOdds:{rate2:'1'+p.n+'.0'}})),winList:by(p=>({countOf1th:100,rate1:'1'+p.n+'.5',rate2:'24.3',rate3:'38.3'}))}}};
const resA=x=>{const pay=Math.round(x.O.get(x.k)*10)*10,[a,b,c]=x.k.split('-').map(Number),f=x.fin.map(p=>p.n);return {result:'Success',body:{raceResult:x.fin.map((p,i)=>({carNo:p.n,playerName:p.name,order:i+1,handicap:p.h,traialTime:String(p.trial),raceTime:(p.t/(3100+p.h)*100).toFixed(3),st:p.st})),refundInfo:{rt3:{list:[{'1thCarNo':f[0],'2thCarNo':f[1],'3thCarNo':f[2],refund:pay*5,pop:9}]},rf3:{list:[{'1thCarNo':a,'2thCarNo':b,'3thCarNo':c,refund:pay,pop:3}]}}}}};

const top3A=x=>{const j=structuredClone(resA(x));j.body.raceResult=j.body.raceResult.slice(0,3).map(p=>({...p,traialTime:null,raceTime:null,st:null}));return j};

test('読み取り：本物と同じ形の出走表から、過去走・平均・2連対率・格付け・試走と本番の差を読む（6.29.0）',()=>{
  const x=make(4),c=M.parseCard(cardR(x)),r=c.riders[2];assert.equal(c.track,null,'過去走の走路（斑）を、今日の走路と読み違えない');
  assert.deepEqual([r.code,r.dev,r.rank,r.st,r.aveRace,r.good2,r.wet2,r.win1,r.age],['1003',.083,'B-21',x.R[2].st,x.R[2].ar,33,13,13.5,29]);
  assert.equal(r.runs.length,5,'同じ走りを二重に数えない');assert.deepEqual(r.runs[0].slice(0,3),['2026-12-20',5,1]);assert.deepEqual(r.runs.map(q=>q[7]),['斑','良','良','湿','良']);
  // 走路ごとに、その人の「試走と本番の差」を出す
  const G=new Y.Gaps();for(const q of c.riders)for(const w of q.runs)G.add(w);const g=G.get();assert.equal(g.良.n,24);assert.ok(Math.abs(g.良.m-.09)<.01);
  const d=Y.derive(r,r.runs,'湿',g,'2026-12-25');assert.equal(d.gapN,1);assert.equal(d.rest,5);assert.equal(d.runs,5);assert.ok(d.race>3.5,'湿の平均タイム');
  // 試走が同じでも、本番で速くなる人を上に見る
  const R=[1,2,3,4].map(n=>({n,hande:0,trial:3.4,d:Y.derive({},[1,2,3,4,5].map(i=>['2026-12-0'+i,5,1,4,3.4,3.4+(n===3?.07:.1),.15,'良',0]),'良',g,'2026-12-25')})),P=new Y.Brain().predict({at:k=>Y.features({riders:R,track:'良',distance:3100,gaps:g},k)});assert.equal(P.at(-1).k,'1-2-4');
  assert.deepEqual([Y.gradeOf('S-3'),Y.gradeOf('A-10'),Y.gradeOf('B-96'),Y.gradeOf('')],[3,58,346,null]);
  // 結果：8分後は3着まで。同着は、払戻が2つ以上
  assert.deepEqual([M.parseResult(top3A(x)).full,M.parseResult(resA(x)).full],[false,true]);
  const tie=structuredClone(resA(x));tie.body.raceResult[2].order=2;tie.body.raceResult[1].order=2;tie.body.refundInfo.rf3.list=[{'1thCarNo':1,'2thCarNo':2,'3thCarNo':3,refund:500},{'1thCarNo':1,'2thCarNo':2,'3thCarNo':4,refund:'1,200'}];assert.deepEqual(M.parseResult(tie).wins,[{k:'1-2-3',pay:500},{k:'1-2-4',pay:1200}]);
});

test('読み取り：項目の名前がちがっても、形で見分ける（出走表・3連複のオッズ・結果と払戻）',()=>{
  const x=make(1),c=M.parseCard(cardA(x));
  assert.equal(c.riders.length,8);assert.deepEqual([c.distance,c.track,c.time.close,c.trials],[3100,'良','10:43',8]);
  assert.deepEqual([c.riders[2].name,c.riders[2].hande,c.riders[2].trial,c.riders[2].aveRace,c.riders[2].st],['上田 三',10,x.R[2].trial,x.R[2].ar,x.R[2].st]);
  assert.equal(M.parseCard(cardA(x,false)).trials,0,'試走タイムがまだ');
  const r=M.parseResult(resA(x));assert.deepEqual([r.state,r.k,r.pay],['確定',x.k,Math.round(x.O.get(x.k)*10)*10]);assert.ok(r.finish[0].time>3);
  // 形その2：1行に車番が3つ・別の名前・走らない人
  const B={riders:x.R.map(p=>({sha_no:String(p.n),name:p.name,handi:p.h+'m',shisoTime:p.trial.toFixed(2),avgRaceTime:p.ar,status:p.n===8?'欠車':''}))},cb=M.parseCard(B);
  assert.deepEqual([cb.cars,cb.riders[7].gone,cb.riders[4].hande,cb.riders[4].trial],[7,true,20,x.R[4].trial]);
  // 読めないものを、読めたことにしない
  assert.throws(()=>M.parseCard({body:{playerList:[]}}),/見つかりません/);assert.throws(()=>M.parseCard({body:{list:x.R.map(p=>({carNo:p.n,playerName:p.name}))}}),/ハンデ/);
  assert.equal(M.parseResult({body:{raceResult:[]}}).state,'待ち');assert.equal(M.parseResult({body:{message:'レース中止'}}).state,'中止');
  // 落車などで、同じ大きな着順が何人もつく。払戻の車番の書き方が分からなくても、1つだけなら使う
  const acc=structuredClone(resA(x));for(const i of [6,7])acc.body.raceResult[i].order=9;acc.body.refundInfo.rf3.list=[{pattern:'？',refund:String(resA(x).body.refundInfo.rf3.list[0].refund),pop:3}];delete acc.body.refundInfo.rt3;const ra=M.parseResult(acc);assert.deepEqual([ra.state,ra.k,ra.pay],['確定',x.k,r.pay]);
  // 実物と同じ形のレース情報：締切は telvoteTime、走路は raceSituationCode（そのレースの方）
  assert.deepEqual(M.parseInfo({body:{distance:3100,situationCode:0,raceSituationCode:1,finalRaceNo:12,raceStartTime:'10:56',telvoteTime:'10:54'}}),{races:12,track:'湿',distance:3100,time:{close:'10:54',basis:'締切'},air:null});
  assert.equal(M.empty({result:'Failure',errors:[{code:'4101',message:'レスポンス件数0件'}],body:[]}),true);
  assert.equal(M.parseInfo({body:{startTime:'2026-12-25 10:45:00'}}).time.close,'10:43','締切が無ければ、発走の2分前');
  assert.deepEqual(M.parseToday({body:{today:[{placeCode:'5',placeName:'飯塚'},{placeCode:2,raceDate:'2026-12-24'}]}},'2026-12-25').map(p=>[p.name,p.races]),[['飯塚',12]]);
});

test('予想：確率の合計は1。オッズは予想に入らない。初めの決め方がまちがっていても、結果から学んで直る',()=>{
  const x=make(3),c=M.parseCard(cardA(x)),F=Y.features({...c}),P=new Y.Brain().predict(F);assert.equal(P.length,56);assert.ok(Math.abs(P.reduce((a,y)=>a+y.p,0)-1)<1e-9);
  // 本当は「スタートの早さ」だけで決まる世界。初めはタイムを信じているが、学べば当てられる
  const r=Y.rng(9),g=()=>Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(6.283*r()),D=[];
  for(let i=0;i<260;i++){const x=make(100+i),R=M.parseCard(cardA(x)).riders.map(q=>({...q,st:.2+g()*.03})),fin=R.map(q=>({n:q.n,v:-q.st/.03*2+g()*.7})).sort((a,b)=>b.v-a.v);D.push({at:k=>Y.features({riders:R,distance:3100},k),finish:fin.slice(0,3),all:fin,k:fin.slice(0,3).map(f=>f.n).sort((a,b)=>a-b).join('-')})}
  const B=new Y.Brain(),L=[];for(const d of D){L.push(-Math.log(B.predict(d).find(p=>p.k===d.k).p));B.add(d);B.more(d,d.all);if(B.done.length%4===0)B.loop()}
  const m=a=>a.reduce((x,y)=>x+y,0)/a.length;assert.ok(m(L.slice(160))<m(L.slice(0,4))-1&&m(L.slice(160))<1.7,m(L.slice(0,4)).toFixed(2)+'→'+m(L.slice(160)).toFixed(2));
  assert.equal(B.top(1)[0].name,'スタートの早さ','効いている項目を見つける');assert.ok(B.changes>0&&B.team.length<=Y.TEAM);
  // 3着までを先に、4着より後ろを後から学んでも、まとめて学んだのとほぼ同じ
  const one=Y.fresh(),two=Y.fresh(),F1=D[0].at(4);Y.learn(one,F1,D[0].all);Y.learn(two,F1,D[0].all.slice(0,3));Y.learn(two,F1,D[0].all,3);one.mu.forEach((v,i)=>assert.ok(Math.abs(v-two.mu[i])<.08,i+'：'+v+'／'+two.mu[i]));
});

test('時間の模型：早くゴールする3人の組を高く見る。確率は足して1。タイムから、試走の信じ方とハンデの効き方を学ぶ（6.31.0）',()=>{
  const n=[1,2,3,4,5,6,7,8],P=J.trioTime([0,.4,.8,1.2,1.6,2,2.4,2.8],.7,n,.1),L=[...P].sort((a,b)=>b[1]-a[1]);assert.equal(P.size,56);assert.equal(L[0][0],'1-2-3');assert.ok(Math.abs([...P.values()].reduce((a,b)=>a+b,0)-1)<1e-9);
  // でたらめに走らせて数えた割合と合う
  const r=Y.rng(4),g=()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(6.283*r()),m=[0,.3,.5,.9,1.4],Q=J.trioTime(m,.6,[1,2,3,4,5],0),C={};for(let i=0;i<20000;i++){const k=m.map((v,j)=>[v+.6*g(),j+1]).sort((a,b)=>a[0]-b[0]).slice(0,3).map(x=>x[1]).sort((a,b)=>a-b).join('-');C[k]=(C[k]||0)+1}for(const [k,p] of Q)assert.ok(Math.abs(p-(C[k]||0)/20000)<.012,k);
  // 本当は「試走の差は3割しか出ない・ハンデ10mで.02秒速い」世界
  const M0=J.freshTime(),G={m:.09,sd:.025,k:5},mk=()=>{const R=n.map(i=>({n:i,hande:10*Math.floor((i-1)/2),trial:+(3.4+g()*.03).toFixed(2)})),mt=R.reduce((a,x)=>a+x.trial,0)/8,fin=R.map(x=>({n:x.n,time:+(3.49+.3*(x.trial-mt)-.02*(x.hande/10-1.5)+g()*.015).toFixed(3)}));return {T:J.timeRows({riders:R,distance:3100},'良',G,Y.gradeOf),fin}};
  for(let i=0;i<60;i++){const x=mk();assert.ok(J.learnTime(M0,x.T,x.fin,Y.solve))}assert.ok(M0.mu[0]<.42,'試走 '+M0.mu[0].toFixed(2));assert.ok(M0.mu[5]<-.012,'ハンデ '+M0.mu[5].toFixed(3));assert.ok(Math.abs(J.sdOf(M0,'良')-.015)<.004);
  // タイムの無い結果（3着まで）では動かない。大きく遅れた1人に引っぱられない
  const a=[...M0.mu];assert.equal(J.learnTime(M0,mk().T,[{n:1},{n:2},{n:3}],Y.solve),false);assert.deepEqual([...M0.mu],a);
  const B=new Y.Brain();assert.ok(B.team.some(q=>q.p.type==='時間')&&B.timeShare>.2&&B.timeShare<.5);for(let i=0;i<14;i++){const x=mk(),f=[...x.fin].sort((p,q)=>p.time-q.time).map(q=>({n:q.n,time:q.time})),race={riders:n.map(i=>({n:i,hande:0,trial:3.4+.01*i})),distance:3100,track:'良'},d={finish:f.slice(0,3).map(q=>({n:q.n})),k:f.slice(0,3).map(q=>q.n).sort((p,q)=>p-q).join('-'),t:x.T,at:k=>Y.features(race,k)};B.add(d);B.more(d,f)}
  for(let i=0;i<200;i++)B.loop();assert.ok(B.team.filter(q=>q.p.type==='時間').length>=3,'片方の作り方を、全部は捨てない');assert.ok(B.team.length<=Y.TEAM);
});
test('個人差の寄せ方：人によって差がある走路では本人の値を信じ、差の無い走路では平均へ寄せる（6.31.0）',()=>{
  const r=Y.rng(8),g=()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(6.283*r()),G=new Y.Gaps();for(let c=0;c<120;c++){const b=g()*.03;for(let i=0;i<8;i++){const a=(k,v)=>['2026-12-01',3,i,4,3.4,3.4+v,.1,k,0];G.add(a('良',.09+b+g()*.02),'c'+c);G.add(a('斑',.08+g()*.03),'c'+c)}}
  const q=G.get();assert.ok(q.良.k<2,'良 '+q.良.k);assert.ok(q.斑.k>15,'斑 '+q.斑.k);assert.equal(new Y.Gaps().get().湿.k,Y.GAP0.湿.k);
});

test('買い方のメタループ：回収率が上がる決め方へ変わる。偶然では変わらない。穴でない組へは広げない（6.29.0）',()=>{
  const r=Y.rng(5),T=trios(8).map(c=>c.join('-')),rows=win=>[...Array(300)].map(()=>{const v=T.map((_,i)=>.25*.88**i*(.8+.4*r())),t=v.reduce((a,x)=>a+x,0),P=T.map((k,i)=>({k,p:v[i]/t})).sort((a,b)=>b.p-a.p),w=win(P);return {P,k:w.k,pay:Math.round(70/w.p)*10}});
  // 「約30回に1回」とみた組が、本当はもっと来る世界
  const good=rows(P=>r()<.2?P.find(x=>x.p<=1/30):P[Math.floor(r()*3)]),K=new Y.Kaikata();for(let i=0;i<400;i++)K.loop(good);assert.ok(K.changes>0&&K.b.ana>20,JSON.stringify(K.b));
  // 予想どおりに来て、払戻もそれに見合う世界（買い方では変わらない）
  let ch=0;for(let w=0;w<4;w++){const even=rows(P=>{let u=r();for(const x of P){u-=x.p;if(u<=0)return x}return P[0]}),E=new Y.Kaikata();for(let i=0;i<400;i++)E.loop(even);ch+=E.changes;assert.ok(E.b.ana>=14&&E.b.cap>=1&&E.b.cap<=3)}assert.ok(ch<=2,'偶然で変わった回数 '+ch);
  assert.equal(new Y.Kaikata().loop(good.slice(0,5)),null);
});

test('買い目：オッズを見ずに、自分の予想で14回に1回より来にくい組（穴）から、来やすい順に1〜3点。点数はレースで変わる（6.30.0）',()=>{
  const n=new Set();for(let i=0;i<60;i++){const P=new Y.Brain().predict(Y.features(M.parseCard(cardR(make(500+i))))),p=Y.picks(P);n.add(p.length);assert.ok(p.length>=1&&p.length<=3);assert.ok(p.every(q=>q.p<=1/14+1e-5));assert.ok(p.slice(1).every(q=>q.p>=Y.BUY.addMin));assert.equal(p[0].k,P.find(x=>x.p<=1/14).k)}
  assert.ok(n.size>=2,[...n].join());
  const P=[['1-2-3',.4],['1-2-4',.2],['1-2-5',.07],['1-2-6',.06],['6-7-8',.02]].map(([k,p])=>({k,p}));assert.deepEqual(Y.picks(P).map(x=>x.k),['1-2-5','1-2-6']);assert.deepEqual(Y.picks([P[0],P[1]]).map(x=>x.k),['1-2-4'],'見送らない。いちばん穴に近い組');assert.deepEqual(Y.picks([]),[]);
});

// 作りもののサイト：1日2場。印（csrf）が無いと断る
function site({races=3,kinds={},real=true}={}){
  const seen=[],X=new Map();let clock='2026-12-24T23:00:00Z';const key=(c,n)=>c+'|'+n,race=(c,n)=>{const k=key(c,n);if(!X.has(k))X.set(k,make(c*100+n));return X.get(k)},hm=(c,n)=>{const m=9*60+30+(n-1)*30+(c===5?10:0);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')};
  const f=async(url,o={})=>{seen.push({url,at:clock,o});const p=url.replace('https://autorace.jp',''),res=(b,s=200,h={})=>({ok:s<400,status:s,url,headers:{getSetCookie:()=>h.cookie||[]},text:async()=>typeof b==='string'?b:JSON.stringify(b)});
    if(kinds.down)return res('だめ',kinds.down);
    if(p.startsWith('/race_info/Program/'))return res('<html><meta name="csrf-token" content="しるし"></html>',200,{cookie:['ses=abc; path=/; HttpOnly']});
    if(p==='/race_info/XML/Hold/Today')return res({result:'Success',errors:[],body:{date:'2026-12-25 08:00:00',today:[{placeCode:5,placeKey:'iizuka',placeName:'飯塚',cancelFlg:'0',telvoteTime:'09:40'},{placeCode:2,placeKey:'kawaguchi',placeName:'川口',cancelFlg:'0'},{placeCode:6,placeName:'山陽',cancelFlg:'1'}],next:[{placeCode:4,placeName:'浜松',periodStartDate:'2027-01-01'}],tomorrow:[{placeCode:3,placeName:'伊勢崎'}],yesterday:[{placeCode:3,placeName:'伊勢崎'}]}});
    if(o.headers['X-CSRF-TOKEN']!=='しるし'||!/ses=abc/.test(o.headers.Cookie||''))return res('印がちがう',419);
    const b=JSON.parse(o.body),x=race(b.placeCode,b.raceNo),close=Date.parse(closeISO(b.raceDate,hm(b.placeCode,b.raceNo))),t=Date.parse(clock);
    if(p==='/race_info/OtherRaceInfo')return res(![2,5].includes(b.placeCode)||b.raceNo>races?{result:'Failure',errors:[{code:'4101',message:'レスポンス件数0件'}],body:[]}:{result:'Success',errors:[],body:{placeCode:b.placeCode,raceNo:b.raceNo,distance:3100,situationCode:0,raceSituationCode:1,finalRaceNo:races,raceStartTime:'23:59',telvoteTime:hm(b.placeCode,b.raceNo)}});
    if(p==='/race_info/Program')return kinds.card?res(kinds.card):res((real?cardR:cardA)(x,t>close-13*6e4));
    if(p==='/race_info/RaceResult'&&kinds.full&&t>close+30*6e4)return res('だめ',500);
    if(p==='/race_info/RaceResult')return res(t>close+30*6e4?resA(x):t>close+7*6e4?top3A(x):{result:'Success',body:{raceResult:[]}});
    return res('無い',404)};
  return {f,seen,race,at:x=>{clock=x},now:()=>clock,step(sec){clock=new Date(Date.parse(clock)+sec*1e3).toISOString()}};
}
test('自動取得：朝に開催を調べ、試走タイムが出てから予想し、締切前に決め直し、結果で学ぶ。1日の量と間隔を守る',async t=>{
  const d=tmp(t),S=site(),K=new Kiroku(d,{now:S.now}),waits=[],T=createToru({dir:d,K,now:S.now,fetchImpl:S.f,sleep:async ms=>{waits.push(ms)}});
  for(let i=0;i<8*60;i++){await T.tick();S.step(30)}
  const R=[...K.races.values()];assert.equal(R.length,6);assert.deepEqual(T.status().places.map(p=>p.name),['飯塚','川口'],'今日の開催だけ（次回・明日・昨日・中止の場は数えない）');assert.deepEqual(T.status().errors,[]);assert.ok(R.every(r=>r.result?.state==='確定'&&r.yosou.trial),'全部、試走タイムを見て予想し、結果が入る');
  assert.ok(R.every(r=>r.times===2),'予想と決め直しの2回');assert.ok(R.every(r=>Date.parse(r.yosou.at)<Date.parse(r.close)&&Date.parse(r.close)-Date.parse(r.yosou.at)<=5*6e4),'最後の予想は締切の5分以内');
  assert.ok(R.every(r=>r.result.pay>0));assert.ok(S.seen.every(x=>!/odds/i.test(x.url)),'オッズを取りに行かない');assert.doesNotMatch(JSON.stringify(K.events),/odds|votes|オッズ/i,'オッズを記録しない');
  assert.ok(waits.length>S.seen.length*.8&&Math.max(...waits)<=CFG.gap,'1回ごとに間をあける');assert.ok(S.seen.length<=6*9+8,'1レースおよそ9回まで（'+S.seen.length+'回）');
  assert.ok(R.every(r=>r.full?.length===8&&r.full[0].time>3&&r.track==='湿'),'後から全員の着順とタイムも取る。走路は、レース情報から');assert.equal(K.lacking('2026-12-20').length,0);assert.equal(K.runs.size,8,'選手の過去走をためる');assert.ok(R[0].riders.every(q=>q.d.runs===5));
  assert.equal(K.events.filter(e=>e.type==='hashiri').length,1+0*R.length,'持っている過去走は、書き足さない');
  assert.ok(S.seen.every(x=>x.url.startsWith('https://autorace.jp/')));
  const s=K.summary('2026-12-25');assert.equal(s.total.n,6);assert.equal(s.learned,6);assert.equal(s.total.stake,s.today.reduce((a,v)=>a+100*v.picks.length,0));assert.ok(s.power.times>0);assert.equal(K.kau.length,6);
  // 外れの中身（6.33.0）：形の合計は買ったレースの数、外れたレースには形が付く
  assert.equal(s.gaiin.shape.rows.reduce((a,r)=>a+r.n,0),s.gaiin.shape.n);assert.equal(s.gaiin.from,6);assert.ok(Math.abs(s.gaiin.shape.rows.reduce((a,r)=>a+r.exp,0)-s.gaiin.shape.n)<1e-6);for(const v of s.today)assert.equal(!!v.miss,!!(v.picks.length&&v.result?.k&&!v.hit));
  {const T={};for(const v of s.today)if(v.miss)T[v.miss]=(T[v.miss]||0)+1;for(const r of s.gaiin.shape.rows.slice(1))assert.equal(T[r.name]||0,r.n,r.name)}
  // 起動し直しても同じ
  const K2=new Kiroku(d,{now:S.now});assert.deepEqual(K2.summary('2026-12-25').total,s.total);assert.deepEqual(K2.brain.weights(),K.brain.weights());
});
test('自動取得：続けて読めないときは3時間休む。断られたらすぐ休む。見本を残す',async t=>{
  const d=tmp(t),S=site({kinds:{card:{result:'Success',body:{nazo:1}}}}),K=new Kiroku(d,{now:S.now}),T=createToru({dir:d,K,now:S.now,fetchImpl:S.f,sleep:async()=>{}});
  S.at('2026-12-25T00:00:00Z');for(let i=0;i<2*120;i++){await T.tick();S.step(30)}
  assert.equal(K.races.size,0);assert.ok(T.status().rest);assert.ok(S.seen.length<60,'何度も行かない（'+S.seen.length+'回）');assert.ok(T.samples().some(x=>x.name==='ng-card.json'));assert.match(T.status().errors.map(e=>e.text).join(),/3時間休みます/);
  const d2=tmp(t),S2=site({kinds:{down:403}}),T2=createToru({dir:d2,K:new Kiroku(d2,{now:S2.now}),now:S2.now,fetchImpl:S2.f,sleep:async()=>{}});for(let i=0;i<100;i++){await T2.tick();S2.step(30)}assert.equal(S2.seen.length,1,'断られたら、すぐ休む');
  const T3=createToru({dir:d2,K:new Kiroku(d2,{now:S2.now}),now:()=>'2026-12-26T00:00:00Z',fetchImpl:S2.f,sleep:async()=>{}});T3.set(false);const n=S2.seen.length;await T3.tick();assert.equal(S2.seen.length,n,'切なら取りに行かない');
});
test('自動取得：全員の着順だけが取れなくても、予想は止めない。何度も行かない（6.29.0）',async t=>{
  const d=tmp(t),S=site({races:6,kinds:{full:true}}),K=new Kiroku(d,{now:S.now}),T=createToru({dir:d,K,now:S.now,fetchImpl:S.f,sleep:async()=>{}});let rest=0;
  for(let i=0;i<9*60;i++){await T.tick();if(T.status().rest)rest++;S.step(30)}
  const R=[...K.races.values()];assert.equal(rest,0);assert.equal(R.length,12);assert.ok(R.every(r=>r.times===2&&r.result?.k&&!r.full));assert.equal(K.summary('2026-12-25').learned,12,'3着までで学ぶ');
  const n=S.seen.filter(x=>x.url.endsWith('/RaceResult')).length;assert.ok(n<=12*2+12,'結果のページへ '+n+'回');
});
test('記録：書き換え・抜けが分かる。切れた行は直す。控えから戻せる。締切後の予想は成績に数えない',async t=>{
  const d=tmp(t);let clock='2026-12-25T00:00:00Z';const K=new Kiroku(d,{now:()=>clock}),x=make(7),c=M.parseCard(cardA(x)),add=(id,at)=>{clock='2026-12-25T00:00:00Z';K.card({id,place:'飯塚',no:1,date:'2026-12-25',close:'2026-12-25T01:00:00Z',riders:c.riders,distance:3100,track:'良'});clock=at;K.yosou(id);clock='2026-12-25T01:10:00Z';K.result(id,M.parseResult(resA(x)))};
  add('a','2026-12-25T00:55:00Z');add('b','2026-12-25T01:05:00Z');assert.equal(K.summary('2026-12-25').total.n,1,'締切後に予想したレースは数えない');
  const bad=structuredClone(K.events);bad[1].data.picks=[];assert.equal(check(bad).length,1);
  const json=unpackAuto(JSON.parse(pack(K.export())));fs.appendFileSync(K.file,'{"seq":7,"at"');
  const K2=new Kiroku(d,{now:()=>clock});assert.equal(K2.events.length,6);assert.ok(fs.existsSync(K.file+'.kowareta'));
  const e=new Kiroku(tmp(t),{now:()=>clock});assert.equal(e.import(json),6);assert.throws(()=>e.import(json),/新しい/);assert.throws(()=>e.import({format:'keirin-v5'}),/控えではありません/);
  json.events[2].data.k='1-2-3';assert.throws(()=>new Kiroku(tmp(t)).import(json),/つながっていません/);
});
test('6.28までの記録：走路の読み違いを、後で届いた過去走で直して学び直す。元の記録は書き換えない（6.29.0）',t=>{
  const d=tmp(t);let clock='2026-12-19T00:00:00Z';const K=new Kiroku(d,{now:()=>clock}),x=make(8),c=M.parseCard(cardA(x)),riders=c.riders.map(({runs,code,...r})=>r);
  K.append('card',{id:'2026-12-20|飯塚|1',place:'飯塚',no:1,date:'2026-12-20',close:'2026-12-20T01:00:00Z',riders,distance:3100,track:'湿'});K.yosou('2026-12-20|飯塚|1');K.result('2026-12-20|飯塚|1',M.parseResult(resA(x)));
  assert.equal(K.races.get('2026-12-20|飯塚|1').track,'良','試走タイムの高さから');const head=K.events[0].hash;
  // 過去走には「斑」と書いてある
  clock='2026-12-25T00:00:00Z';K.card({id:'2026-12-25|飯塚|1',place:'飯塚',no:1,date:'2026-12-25',close:'2026-12-25T01:00:00Z',riders:M.parseCard(cardR(x)).riders,distance:3100,track:'良'});
  assert.equal(K.races.get('2026-12-20|飯塚|1').track,'斑');assert.equal(K.brain.done.length,1);assert.equal(K.events[0].hash,head);assert.equal(K.events[0].data.track,'湿');assert.equal(check(K.events).length,K.events.length);
  const K2=new Kiroku(d,{now:()=>clock});assert.deepEqual(K2.brain.team[0].mu,K.brain.team[0].mu);
});
test('まとめ役と画面：1レース目から買い目を出して知らせる。控えを送ったら、競輪の控えを送り直す。学びが少ないうちは、はっきり書く',async t=>{
  const home=tmp(t),S=site(),sent=[],told=[];let after=0;const A=createAuto({home,notify:(a,b)=>told.push([a,b]),now:S.now,fetchImpl:S.f,sleep:async()=>{},send:async(n,x)=>{sent.push([n,x]);return {ok:true}},after:()=>after++});
  const {autoScreen}=await import('../app/auto.mjs').catch(e=>{throw e});
  const D=screen(),keep={document:globalThis.document,Node:globalThis.Node};Object.assign(globalThis,{document:D.document,Node:D.Node});t.after(()=>Object.assign(globalThis,keep));
  const show=(tab='yoso',{only=false,sum=null}={})=>{const m=D.make('div');autoScreen(m,sum||JSON.parse(JSON.stringify(A.summary())),{tab,now:Date.parse(S.now()),only,S:{rules:[]},api:{},work(){},render(){},toast(){},setA(){},take(){}});D.openAll(m);const s=m.textContent;assert.doesNotMatch(s,/undefined|NaN|null|\[object|でたらめ/);return s};
  assert.match(show(),/今日の開催を調べています/);for(const t of ['kekka','seiseki'])assert.match(show(t),/まだありません/);assert.match(show('gakushu'),/学んだレース0/);assert.match(show('hozon'),/自動で取る/);
  for(let i=0;i<190;i++){await A.T.tick();S.step(30)}const mid=show();assert.match(mid,/次に買うレース/);assert.match(mid,/いま買えます|まだ買わない|仮の買い目/);assert.match(mid,/上の組を100円ずつ買います/);assert.match(show('gakushu'),/まだ\d+レースしか学んでいない/);const rec=show('yoso',{only:true});assert.match(rec,/次のレース/);assert.match(rec,/買ったことにして/);assert.doesNotMatch(rec.split('使い方とことば')[0],/いま買えます|まだ買わない|次に買う/,'記録だけの間は、買えと言わない');assert.doesNotMatch(mid,/200レース|試し|いちばん来やすいとみた3組/);
  assert.match(told[0][0],/^オート：(飯塚|川口)1R$/);assert.match(told[0][1],/^締切\d\d:\d\d・[1-3]点 \d-\d-\d/);
  for(let i=0;i<310;i++){await A.T.tick();S.step(30)}const end=show(),R=show('kekka'),P=show('seiseki'),L=show('gakushu'),Z=show('hozon');assert.match(R,/これまでの結果/);assert.match(R,/6レースで\d回当たり/);assert.match(R,/買い目（1点100円）/);assert.match(P,/全部1点100円で買ったときの計算/);assert.match(P,/100円あたり/);assert.match(P,/日ごとの成績/);assert.match(L,/学んだ選手の過去走8人・40走/);assert.match(L,/今の買い方/);assert.match(Z,/ドライブに保存/);assert.match(Z,/控えから戻す/);
  // 1つのことは、1つのタブにだけ出す（6.42.0）
  assert.doesNotMatch(end,/100円あたり|今の買い方|ドライブに保存/);assert.doesNotMatch(R,/今の買い方|ドライブに保存/);assert.doesNotMatch(P,/今の買い方|自動で取る/);assert.doesNotMatch(L,/ドライブに保存|これまでの結果/);assert.doesNotMatch(Z,/これまでの結果|今の買い方/);assert.equal(told.filter(x=>x[0].startsWith('オート：')).length,6,'1レース1回');assert.match(end,/今日の予想は終わりました/);
  await A.backup();await A.backup();assert.equal(sent.length,1,'6時間に1回まで');assert.equal(sent[0][0],DRIVE_NAME);assert.match(DRIVE_NAME,/^keirin-v5_[0-9A-Za-z_.\-]+\.json$/);assert.equal(after,1);
  const back=unpackAuto(JSON.parse(sent[0][1]));assert.equal(back.events.length,A.K.events.length);assert.deepEqual(back.見本,[],'読めた物の見本は残さない（6.32.0）');
  // 新しい種類の実物が届いたら、6時間を待たずに送る（20分はあける）
  fs.mkdirSync(path.join(home,'auto','mihon'),{recursive:true});fs.writeFileSync(path.join(home,'auto','mihon','ng-result.json'),'{}');await A.backup();assert.equal(sent.length,1,'20分たつまでは送らない');S.step(21*60);await A.backup();assert.equal(sent.length,2);await A.backup();assert.equal(sent.length,2);
  await A.backup(true);assert.equal(sent.length,3);
});

// ── 6.42.0：競輪と同じタブ分け
test('買ってよいかの知らせ：締切5分前の確かめが済んだレースだけ「いま買えます」。確かめに失敗したら「仮の買い目」',async t=>{
  const {autoPhase}=await import('../app/auto.mjs');
  for(const ng of [false,true]){const kinds={},S=site({kinds}),T=createToru({dir:tmp(t),K:new Kiroku(tmp(t),{now:S.now}),now:S.now,fetchImpl:S.f,sleep:async()=>{}}),st=T._st;let x=null,seen=null;
    for(let i=0;i<400&&!seen;i++){await T.tick();S.step(30);x=Object.values(st().races).find(r=>r.first)||null;if(!x)continue;const F=T.status(),v={id:x.id,close:x.close},now=Date.parse(S.now()),p=autoPhase(v,{fetch:F},now,false);
      if(!x.last){assert.equal(p.title,'まだ買わない');assert.deepEqual(F.sure,[]);if(ng&&Date.parse(x.close)-now<6*6e4)kinds.down=500}else seen={F,p,only:autoPhase(v,{fetch:F},now,true)}}
    assert.ok(seen,'締切前の確かめまで進んだ');if(ng){assert.deepEqual(seen.F.sure,[]);assert.deepEqual(seen.F.unsure,[x.id]);assert.equal(seen.p.title,'仮の買い目')}else{assert.deepEqual(seen.F.sure,[x.id]);assert.equal(seen.p.title,'いま買えます');assert.equal(seen.only.title,'決まりました')}}
});
test('結果のタブ：前の日のレースも日ごとに出す。7日より前は数だけ。結果が来ていない前の日のレースは「結果待ち」に残す',async t=>{
  const home=tmp(t),S=site(),A=createAuto({home,now:S.now,fetchImpl:S.f,sleep:async()=>{}});for(let i=0;i<500;i++){await A.T.tick();S.step(30)}
  const K=A.K,s=K.summary('2026-12-26'),z=K.summary('2027-01-05');assert.equal(s.today.length,0);assert.equal(s.races.length,6);assert.equal(s.olderDays,0);assert.deepEqual([z.races.length,z.olderDays],[0,1]);assert.equal(z.total.n,s.total.n,'成績には入ったまま');
  assert.deepEqual(K.summary('2026-12-26').races,s.races,'使い回しても同じ');
  const r=[...K.races.values()][0],keep=r.result;delete r.result;const w=K.summary('2026-12-26');assert.deepEqual(w.wait.map(v=>v.id),[r.id]);assert.equal(w.races.length,5);assert.equal(K.summary('2027-01-05').wait.length,0,'3日たったら出さない');r.result=keep;
});

test('版を直したら：前の版の休みと失敗の印を消して、すぐやり直す（予想したレースは残す）',async t=>{
  const d=tmp(t),S=site();S.at('2026-12-25T00:00:00Z');
  fs.writeFileSync(path.join(d,'toru.json'),JSON.stringify({on:true,day:'2026-12-25',places:[{code:4,name:'浜松',races:12}],todayAt:S.now(),rest:'2026-12-25T03:00:00Z',row:0,errors:[{at:S.now(),text:'続けて読み取れないので、3時間休みます',key:'stop'}],count:{day:'2026-12-25',n:32},seen:{},races:{'2026-12-25|浜松|1':{id:'2026-12-25|浜松|1',code:4,no:1,date:'2026-12-25',place:'浜松',tries:1}}}));
  const T=createToru({dir:d,K:new Kiroku(d,{now:S.now}),now:S.now,fetchImpl:S.f,sleep:async()=>{}});assert.equal(T.status().rest,null);assert.equal(T.status().races,0);assert.equal(T.status().count,32,'今日使った回数は引き継ぐ');
  await T.tick();assert.deepEqual(T.status().places.map(p=>p.name),['飯塚','川口']);
  T.set(false);const T2=createToru({dir:d,K:new Kiroku(d,{now:S.now}),now:S.now,fetchImpl:S.f,sleep:async()=>{}});assert.equal(T2.status().on,false,'切は残る');assert.equal(T2.status().places.length,2,'同じ版なら、やり直さない');
});

// ── 6.41.0
// 印つきの出走表：mark(p)＝[晴れ用, 雨用] の番号（0＝◎・1＝○・2＝▲・3＝△・''＝なし）
const cardM=(x,mark)=>{const j=structuredClone(cardR(x)),b=j.body;b.playerList.forEach((o,i)=>{const [g,w]=mark(x.R[i],i);o.sunnyExpectCode=g;o.rainExpectCode=w;o.bikeClass=i<6?1:2});
  x.R.forEach((p,i)=>{const c=String(1000+p.n);b.latest5GoodTrackList[c].stateCode=String(2+i%3);b.latest5WetTrackList[c].stateCode=null;b.latest90List[c].advanceFinalCount=i});return j};
test('出走表：記者の予想印・調子の印・車の級・通算の3連対率・優勝戦の回数を読む。印の無い走路の分は付けない（6.41.0）',()=>{
  const x=make(5),C=M.parseCard(cardM(x,(p,i)=>[i<4?String(i):'',''])).riders;
  assert.deepEqual(C.map(r=>r.mk),[4,3,2,1,0,0,0,0].map(v=>[v,null]),'◎＝4、○＝3、▲＝2、△＝1、印なし＝0');assert.deepEqual(C[1].sc,{良:3},'書かれていない走路の調子は付けない');assert.deepEqual(C.map(r=>r.cl),[1,1,1,1,1,1,2,2]);assert.equal(C[2].w3,38.3);assert.deepEqual(C.map(r=>r.fi),[0,1,2,3,4,5,6,7]);
  const D=M.parseCard(cardR(x)).riders;assert.ok(D.every(r=>r.mk===undefined),'印が1つも無い出走表では、付けない');
  // 走路によって、使う印が変わる：良は晴れ用、湿は雨用、斑は両方
  const race=t=>({track:t,distance:3100,riders:[1,2,3,4].map(n=>({n,hande:0,trial:3.4,mk:[n===1?4:0,n===2?4:0]}))}),j=Y.BASE.indexOf('記者の予想印'),v=t=>Y.features(race(t)).X.map(r=>r[j]),top=a=>a.indexOf(Math.max(...a));
  assert.equal(top(v('良')),0);assert.equal(top(v('湿')),1);const m=v('斑');assert.ok(Math.abs(m[0]-m[1])<1e-9&&m[0]>m[2]);assert.ok(Y.features({...race('良'),riders:race('良').riders.map(({mk,...r})=>r)}).X.every(r=>r[j]===0),'印が無ければ、何も足さない');
});
test('新しい材料：当たる印なら重みが育ち、でたらめな印なら育たない。記録に残り、戻しても同じ',t=>{
  const run=good=>{const m=Y.fresh(),r=Y.rng(11),j=Y.BASE.indexOf('記者の予想印');for(let s=0;s<120;s++){const x=make(300+s),o=good?x.fin.map(p=>p.n):[...x.R].sort(()=>r()-.5).map(p=>p.n),race={track:'良',distance:3100,riders:x.R.map(p=>({n:p.n,hande:p.h,trial:p.trial,mk:[Math.max(0,4-o.indexOf(p.n)),null]}))};Y.learn(m,Y.features(race),x.fin)}return m.mu[j]};
  const a=run(true),b=run(false);assert.ok(a>.6,'当たる印 '+a);assert.ok(Math.abs(b)<.25,'でたらめな印 '+b);
  const K=new Kiroku(tmp(t)),x=make(9),C=M.parseCard(cardM(x,(p,i)=>[i<4?String(i):'','']));K.card({id:'2026-12-28|飯塚|1',place:'飯塚',no:1,date:'2026-12-28',close:'2026-12-28T05:00:00Z',basis:'締切',distance:3100,track:'良',riders:C.riders});assert.deepEqual(K.races.get('2026-12-28|飯塚|1').riders[0].mk,[4,null]);
  const L=new Kiroku(tmp(t));L.import(JSON.parse(JSON.stringify(K.export())));assert.deepEqual(L.races.get('2026-12-28|飯塚|1').riders,K.races.get('2026-12-28|飯塚|1').riders);
});
test('買い方のループ：同じような決め方を何度試しても、基準は上がり続けない。少ない試しでは甘くしない（6.41.0）',()=>{
  const r=Y.rng(4),rows=Array.from({length:60},(_,i)=>{const p=trios(8).map(()=>Math.exp(2.5*r())),z=p.reduce((a,b)=>a+b,0),P=trios(8).map((k,j)=>({k:k.join('-'),p:p[j]/z})).sort((a,b)=>b.p-a.p);let u=r(),c=0;while(c<P.length-1&&(u-=P[c].p)>0)c++;return {P,k:P[c].k,pay:Math.round(70/P[c].p)}});
  const need=n=>new Y.Kaikata(null,{rounds:n}).need(rows);assert.ok(need(5)<need(20));assert.equal(need(1e4),need(1e6),'中身のちがう試しの数で、数え止める');assert.ok(need(1e6)<3.4&&need(1e6)>1.6,String(need(1e6)));assert.ok(need(1e6)<Math.sqrt(2*Math.log(1e6)));
  const n=Y.chigai(rows);assert.ok(n>=3&&n<=180,String(n));assert.equal(Y.chigai([]),1);assert.equal(Y.chigai(rows),n,'同じ記録なら同じ答え');
  // 点数は、来やすい穴の数で1〜3点に分かれる
  assert.deepEqual([[.07,.05,.046],[.07,.05,.044],[.07,.04,.03]].map(a=>Y.picks(a.map((p,i)=>({k:'1-2-'+(3+i),p}))).length),[3,2,1]);
});

// ── 6.43.0：オートにも、変えたことの点検（悪ければ戻す）・原因につなぐ試し・決め直しの効き目
const asLesson=i=>{const x=make(900+i),C=M.parseCard(cardR(x)),r={track:'良',distance:3100,riders:C.riders};const F=Y.features(r),f=x.fin.map(p=>({n:p.n}));return {F,at:null,k:x.fin.slice(0,3).map(p=>p.n).sort((a,b)=>a-b).join('-'),finish:f}};
test('変えたことの点検：入れ替えた組が新しい結果で悪ければ、レース数を待たずに前の組へ戻す。良ければ「良い」。再起動しても同じ答え',()=>{
  const good={...Y.START},bad={...Y.START,scale:-2.5,lam:400},L=Array.from({length:40},(_,i)=>asLesson(i));
  const run=(now,old)=>{const B=new Y.Brain([now,{...Y.START,lam:.4},{...Y.START,lam:2.5}],[]);for(const d of L.slice(0,10))B.add(d);const R=Y.replay(old,L.slice(0,10));B.watch({...R.m,pen:0,losses:R.losses},now,'試験の変更');let at=null;L.slice(10).forEach((d,i)=>{B.add(d);if(at==null&&B.posts[0].done)at=i+1});return {B,at,x:B.checks[0]}};
  const a=run(bad,good);assert.equal(a.x.state,'悪い');assert.ok(a.at<=15,'すぐ戻す '+a.at);assert.ok(a.B.params.some(p=>JSON.stringify(p)===JSON.stringify(good)));assert.ok(!a.B.params.some(p=>p.scale===-2.5));assert.equal(a.B.team[0].losses.length,40,'戻した組も、全部のレースを学び終えている');assert.equal(a.B.changes,1);
  const b=run(good,bad);assert.equal(b.x.state,'良い');assert.ok(b.B.params.some(p=>JSON.stringify(p)===JSON.stringify(good)));
  // 再起動：点検中のものを、記録から数え直して同じ値になる
  const c=run(good,{...Y.START,keep:4.2});if(!c.x.done){const R=new Y.Brain(c.B.params,c.B.pens,JSON.parse(JSON.stringify(c.B.checks)));for(const d of L)R.add(d);assert.equal(R.checks[0].n,c.x.n);assert.ok(Math.abs(R.checks[0].q-c.x.q)<1e-9)}
  // 点検中に、また入れ替わったら、比べるのをやめる
  const g=new Y.Brain([good,{...Y.START,lam:.4}],[]);g.add(L[0]);const o=Y.replay(bad,[L[0]]);g.watch({...o.m,pen:0,losses:o.losses},{...Y.START,keep:9},'x');g.add(L[1]);assert.equal(g.checks[0].state,'入れ替わり済み');
});
test('買い方の点検：変えたあとの新しいレースだけで比べ、はっきり悪ければ前の決め方へ戻す。何を変えたかを短く言う',()=>{
  const P=(k,p)=>({k,p}),rows=Array.from({length:60},(_,i)=>({id:i,k:i%3?'1-2-4':'6-7-8',pay:1500,P:[P('1-2-3',.3),P('1-2-4',.06),P('1-2-5',.05),P('2-3-4',.02)]})),from={...Y.BUY,ana:14},to={...Y.BUY,ana:45};
  const K=new Y.Kaikata(to,{posts:[{since:20,text:'試験',from,to,n:0,done:false}]});K.check(rows.slice(0,21));assert.equal(K.posts[0].done,false,'1レースでは決めない');const x=K.check(rows);assert.equal(x.state,'悪い');assert.equal(x.n,40,'変えたあとの分だけ');assert.deepEqual(K.b,from);
  const G=new Y.Kaikata(from,{posts:[{since:20,text:'試験',from:to,to:from,n:0,done:false}]});assert.equal(G.check(rows).state,'良い');assert.deepEqual(G.b,from);
  assert.equal(Y.whatChanged(Y.START,{...Y.START,keep:6.2}),'選手ごとの差の信じ方 4→6.2');assert.equal(Y.whatChanged(Y.START,{...Y.START,off:[3],wet:false}),'濡れた走路を分けずに学ぶ、「内側」を使わない');assert.match(Y.whatChanged({type:'時間',sc:1},{type:'時間',sc:1.3}),/^タイムのばらつき 1→1\.3$/);
});
test('原因につなぐ試し：かたよりが見つかったら、試しの半分は、その原因の変数から。原因が無ければ前と同じ',()=>{
  const j=Y.BASE.indexOf('内側'),c=[{name:'内の車番（1〜3）',kind:'種類',n:1,exp:9,p:0,over:true}];let near=0,plain=0;for(let i=0;i<400;i++){const a=Y.mutate(Y.START,Y.rng(i),c),b=Y.mutate(Y.START,Y.rng(i));if(a.off.includes(j))near++;if(b.off.includes(j))plain++;assert.deepEqual(b,Y.mutate(Y.START,Y.rng(i),[]))}
  assert.ok(near>60&&plain<20,near+' '+plain);for(let i=0;i<200;i++){const q=Y.mutate({...Y.START},Y.rng(i),[{name:'荒れなかった',kind:'形'}]);for(const [k,[lo,hi]] of Object.entries(Y.RANGE))assert.ok(q[k]>=lo&&q[k]<=hi,k)}
});
test('決め直しの効き目：はじめの買い目と、締切前に決め直した買い目を、同じレースで比べる。点検中の入れ替えは、再起動しても残る',async t=>{
  const home=tmp(t),S=site(),A=createAuto({home,now:S.now,fetchImpl:S.f,sleep:async()=>{}});for(let i=0;i<500;i++){await A.T.tick();S.step(30)}
  const r=A.K.redo();assert.equal(r.n,6);assert.ok(r.changed>=0&&r.changed<=6);const V=A.K.summary('2026-12-25').today;assert.equal(r.hit[1],V.filter(v=>v.hit).length);assert.equal(r.stake[1],V.reduce((a,v)=>a+v.stake,0));
  const K=A.K,o=K.brain.team[0];K.brain.team[0]={...Y.fresh({...o.p,lam:3.3}),pen:0,losses:[...o.losses]};K.brain.watch(o,{...o.p,lam:3.3},'試験');K.saveTeam();const N=new Kiroku(path.join(home,'auto'),{now:S.now});assert.equal(N.brain.checks.length,1);assert.equal(N.brain.checks[0].n,0);assert.equal(N.summary('2026-12-25').posts[0].state,'確かめ中');
});
