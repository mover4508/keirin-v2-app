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
import {mihari,ima} from './ima.mjs';
import {createAuto,createHokan,pack,unpackAuto,DRIVE_NAME} from '../auto/index.mjs';
import {AutoSystem,autoState,toRace} from '../auto/hontai.mjs';
import {autoEngines} from '../auto/enjin.mjs';
import {System,emptyState,VERSION} from '../core/system.mjs';
import {lossOf} from '../core/brain.mjs';
import {rng} from '../core/explore.mjs';
import {broken} from '../core/kimari.mjs';
import {compareEV} from '../core/yard.mjs';
import {modelMoves} from '../core/moves.mjs';
import {byCause} from '../core/gaiin.mjs';
import {defaultsOf,withDefaults} from '../core/engines.mjs';
import {phase} from '../app/race.mjs';

const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-oto-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const NAMES=['青木 一','石井 二','上田 三','江口 四','大野 五','加藤 六','木村 七','久保 八'];
function trios(n){const a=[];for(let i=1;i<=n;i++)for(let j=i+1;j<=n;j++)for(let k=j+1;k<=n;k++)a.push([i,j,k]);return a}
// 1レースの作りもの：r＝乱数。速い人ほど勝ちやすい
function make(seed,n=8){const r=rng(seed),g=()=>Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(6.283*r()),R=[];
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
  const R=[1,2,3,4].map(n=>({n,hande:0,trial:3.4,d:Y.derive({},[1,2,3,4,5].map(i=>['2026-12-0'+i,5,1,4,3.4,3.4+(n===3?.07:.1),.15,'良',0]),'良',g,'2026-12-25')})),F=Y.features({riders:R,track:'良',distance:3100,gaps:g}),P=[...Y.trioProbs(Y.strength(Y.fresh(),F),F.n,Y.START)].sort((a,b)=>b[1]-a[1]);assert.equal(P.at(-1)[0],'1-2-4');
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

// 記録の形のレース（kiroku.mjs の1レースと同じ項目）。x＝make の答え
const asRace=(x,i,riders=M.parseCard(cardR(x)).riders)=>{const at=Date.parse('2026-11-01T01:00:00Z')+i*30*6e4,f=x.fin.map((p,j)=>({rank:j+1,n:p.n,time:+(p.t/(3100+p.h)*100).toFixed(3)}));return {id:'2026-11-01|飯塚|'+i,place:'飯塚',no:i,date:new Date(at+9*3600e3).toISOString().slice(0,10),close:new Date(at).toISOString(),cardAt:new Date(at-5*6e4).toISOString(),track:'良',distance:3100,riders:riders.map(r=>({...r,d:null})),full:f,result:{state:'確定',k:x.k,pay:Math.round(x.O.get(x.k)*10)*10,finish:f.slice(0,3).map((q,j)=>({n:q.n,rank:j+1})),at:new Date(at+10*6e4).toISOString()}}};
const world=(n,seed=500)=>Array.from({length:n},(_,i)=>asRace(make(seed+i),i+1));
const K0=L=>({races:new Map(L.map(r=>[r.id,r]))});
const born=(L,at='2026-11-20T00:00:00Z')=>{const S=new AutoSystem(autoState(at),{now:()=>at});S.follow(K0(L));return S};
test('予想：36エンジンの確率は、どれも足して1。初めの重みは時間の模型と統計の模型が中心。結果から学んで直る（6.45.0）',()=>{
  assert.equal(autoEngines.length,36);assert.deepEqual(autoEngines.map(e=>e.id),Array.from({length:36},(_,i)=>i+1));assert.equal(new Set(autoEngines.map(e=>e.name)).size,36);
  const S=born(world(24)),r=S.races.get('2026-11-01|飯塚|24'),d=S.brain.derived.get(r.id);assert.ok(!d.error,d.error);assert.ok(Math.abs(d.lite.q.reduce((a,b)=>a+b,0)-1)<1e-9);assert.equal(d.lite.q.length,56);
  const Q=[...new AutoSystem(autoState('2026-11-20T00:00:00Z'),{now:()=>'2026-11-20T00:00:00Z'}).brain.meta.prior()];assert.ok(Math.abs(Q[32]-.5)<1e-9&&Math.abs(Q[30]-.3)<1e-9&&Q[0]===0,'初めの重み');
  // 本当は「スタートの早さ」だけで決まる世界。初めはタイムを信じているが、学べば当てられる
  const g0=rng(9),g=()=>Math.sqrt(-2*Math.log(g0()+1e-12))*Math.cos(6.283*g0()),L=[];
  for(let i=0;i<220;i++){const x=make(100+i),R=M.parseCard(cardA(x)).riders.map(q=>({...q,st:.2+g()*.03})),fin=R.map(q=>({n:q.n,t:q.st/.03*2+g()*.7,h:0})).sort((a,b)=>a.t-b.t),k=fin.slice(0,3).map(f=>f.n).sort((a,b)=>a-b).join('-'),q=asRace(x,i+1,R);q.full=fin.map((f,j)=>({rank:j+1,n:f.n}));q.result={...q.result,k,finish:fin.slice(0,3).map((f,j)=>({n:f.n,rank:j+1}))};L.push(q)}
  const races=L.map(q=>({...toRace(q),result:{kind:'normal',k:q.result.k,pay:700,finish:q.full.map((f,j)=>({rank:String(j+1),n:f.n}))}})),l=lossOf(races,{sport:'auto'}).map(x=>x.model),m=a=>a.reduce((x,y)=>x+y,0)/a.length;assert.ok(m(l.slice(150))<m(l.slice(0,6))-1&&m(l.slice(150))<1.8,m(l.slice(0,6)).toFixed(2)+'→'+m(l.slice(150)).toFixed(2));
});

test('時間の模型：早くゴールする3人の組を高く見る。確率は足して1。タイムから、試走の信じ方とハンデの効き方を学ぶ（6.31.0）',()=>{
  const n=[1,2,3,4,5,6,7,8],P=J.trioTime([0,.4,.8,1.2,1.6,2,2.4,2.8],.7,n,.1),L=[...P].sort((a,b)=>b[1]-a[1]);assert.equal(P.size,56);assert.equal(L[0][0],'1-2-3');assert.ok(Math.abs([...P.values()].reduce((a,b)=>a+b,0)-1)<1e-9);
  // でたらめに走らせて数えた割合と合う
  const r=rng(4),g=()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(6.283*r()),m=[0,.3,.5,.9,1.4],Q=J.trioTime(m,.6,[1,2,3,4,5],0),C={};for(let i=0;i<20000;i++){const k=m.map((v,j)=>[v+.6*g(),j+1]).sort((a,b)=>a[0]-b[0]).slice(0,3).map(x=>x[1]).sort((a,b)=>a-b).join('-');C[k]=(C[k]||0)+1}for(const [k,p] of Q)assert.ok(Math.abs(p-(C[k]||0)/20000)<.012,k);
  // 本当は「試走の差は3割しか出ない・ハンデ10mで.02秒速い」世界
  const M0=J.freshTime(),G={m:.09,sd:.025,k:5},mk=()=>{const R=n.map(i=>({n:i,hande:10*Math.floor((i-1)/2),trial:+(3.4+g()*.03).toFixed(2)})),mt=R.reduce((a,x)=>a+x.trial,0)/8,fin=R.map(x=>({n:x.n,time:+(3.49+.3*(x.trial-mt)-.02*(x.hande/10-1.5)+g()*.015).toFixed(3)}));return {T:J.timeRows({riders:R,distance:3100},'良',G,Y.gradeOf),fin}};
  for(let i=0;i<60;i++){const x=mk();assert.ok(J.learnTime(M0,x.T,x.fin,Y.solve))}assert.ok(M0.mu[0]<.42,'試走 '+M0.mu[0].toFixed(2));assert.ok(M0.mu[5]<-.012,'ハンデ '+M0.mu[5].toFixed(3));assert.ok(Math.abs(J.sdOf(M0,'良')-.015)<.004);
  // タイムの無い結果（3着まで）では動かない。大きく遅れた1人に引っぱられない
  const a=[...M0.mu];assert.equal(J.learnTime(M0,mk().T,[{n:1},{n:2},{n:3}],Y.solve),false);assert.deepEqual([...M0.mu],a);
});
test('個人差の寄せ方：人によって差がある走路では本人の値を信じ、差の無い走路では平均へ寄せる（6.31.0）',()=>{
  const r=rng(8),g=()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(6.283*r()),G=new Y.Gaps();for(let c=0;c<120;c++){const b=g()*.03;for(let i=0;i<8;i++){const a=(k,v)=>['2026-12-01',3,i,4,3.4,3.4+v,.1,k,0];G.add(a('良',.09+b+g()*.02),'c'+c);G.add(a('斑',.08+g()*.03),'c'+c)}}
  const q=G.get();assert.ok(q.良.k<2,'良 '+q.良.k);assert.ok(q.斑.k>15,'斑 '+q.斑.k);assert.equal(new Y.Gaps().get().湿.k,Y.GAP0.湿.k);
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
const make1=(t,o={})=>{const home=o.home||tmp(t),S=site(o),told=[],A=createAuto({home,now:S.now,fetchImpl:S.f,sleep:async()=>{},notify:(a,b)=>told.push([a,b]),...o.with});return {home,S,A,told,K:A.K,T:A.T,async go(n){for(let i=0;i<n;i++){await A.T.tick();S.step(30)}}}};
test('自動取得：朝に開催を調べ、試走タイムが出てから予想し、締切前に決め直し、結果で学ぶ。1日の量と間隔を守る',async t=>{
  const waits=[],x=make1(t,{with:{sleep:async ms=>{waits.push(ms)}}}),{S,A,K,T}=x;
  // 1日の間、まだ決めていないレースがあるうちは「終わりました」と出さない（6.64.1。12/29の夜、利用者が見つけた）
  const said=new Set();for(let i=0;i<8*60;i++){await x.go(1);const t0=Date.parse(S.now()),mada=Object.values(T._st().races).filter(r=>!r.last&&!r.done&&(r.close?Date.parse(r.close)-6e4>t0:(r.tries||0)<3)).length;said.add(mihari(A,S.now(),mada).replace(/[\d:]+.*/,''))}
  assert.ok(said.has('次の予想は ')&&[...said].some(x=>x.startsWith('次は ')),[...said].join('｜'));assert.match(ima(A,S.now()).text,/今日は終わりました|買うレースはありませんでした/);
  const R=[...K.races.values()],V=[...A.sys.races.values()];assert.equal(R.length,6);assert.deepEqual(T.status().places.map(p=>p.name),['飯塚','川口'],'今日の開催だけ（次回・明日・昨日・中止の場は数えない）');assert.deepEqual(T.status().errors,[]);
  assert.equal(V.length,6);assert.ok(V.every(r=>r.result?.kind==='normal'&&r.riders.every(q=>q.trial>0)),'全部、試走タイムを見て予想し、結果が入る');assert.ok(V.every(r=>r.versions.length===1&&r.versions[0].frozen&&r.frozen),'予想と決め直しの2回');
  assert.ok(V.every(r=>Date.parse(r.at)<Date.parse(r.close)&&Date.parse(r.close)-Date.parse(r.at)<=5*6e4),'最後の予想は締切の5分以内');assert.ok(V.every(r=>r.frozen.version===VERSION&&r.frozen.noOdds));
  assert.ok(S.seen.every(x=>!/odds/i.test(x.url)),'オッズを取りに行かない');assert.doesNotMatch(JSON.stringify(K.events),/odds|votes|オッズ/i,'オッズを記録しない');assert.ok(V.every(r=>!r.odds.length&&!r.tan));
  assert.ok(waits.length>S.seen.length*.8&&Math.max(...waits)<=CFG.gap,'1回ごとに間をあける');assert.ok(S.seen.length<=6*10+8,'1レースおよそ10回まで（'+S.seen.length+'回）');assert.ok(S.seen.every(x=>x.url.startsWith('https://autorace.jp/')));
  assert.ok(V.every(r=>r.result.finish.length===8&&r.result.finish[0].time>3&&r.track==='湿'),'後から全員の着順とタイムも取る。走路は、レース情報から');assert.equal(K.lacking('2026-12-20').length,0);assert.equal(K.runs.size,8,'選手の過去走をためる');assert.ok(V[0].riders.every(q=>q.d.runs===5));
  assert.equal(K.events.filter(e=>e.type==='hashiri').length,1,'持っている過去走は、書き足さない');assert.equal(K.events.filter(e=>e.type==='yosou').length,0,'予想は、本体の記録にだけ書く');
  const s=A.summary();assert.equal(s.sport,'auto');assert.equal(s.stats.live.stake,s.races.reduce((a,v)=>a+v.stake,0));assert.equal(s.learning.meta.races,6);assert.equal(broken(s.kimari),0);
  // 起動し直しても同じ。途中まで学んだ状態の続きからでも同じ
  const again=createAuto({home:x.home,now:S.now});assert.equal(again.sys.state.events.length,A.sys.state.events.length);assert.deepEqual(again.summary().stats.live,s.stats.live);const q=b=>[...b.brain.derived.values()].map(d=>[...d.lite.q]);assert.deepEqual(q(again.sys),q(A.sys));
});
// 6.52.0：試走タイムが出る前の「今日のおすすめ（下見）」
test('下見：朝のうちに、荒れそうなレースと候補の組を出す。記録・成績・学習には入れない。本番の予想が出たら消える。1レース1回だけ',async t=>{
  const x=make1(t,{races:6}),{S,A,K,T}=x;S.at('2026-12-24T23:00:00Z');await x.go(20);
  const O=A.summary().osusume;assert.equal(O.length,4,'12レースのうち、上から3分の1');assert.ok(O.every((v,i)=>v.t.length>=1&&v.t.length<=3&&/^\d-\d-\d$/.test(v.t[0])&&v.venue&&v.round&&(!i||v.close>=O[i-1].close)),'締切の順');
  assert.equal(A.sys.state.events.length,0,'本体の記録には残さない');assert.equal(K.events.length,0,'取ってきた物の記録にも残さない');assert.equal(A.summary().races.length,0);
  const cards=()=>S.seen.filter(q=>q.url.endsWith('/race_info/Program')).length,n=cards();assert.equal(n,12,'1レース1回');await x.go(20);assert.equal(cards(),n,'何度も取りに行かない');
  // 1日を通しても、本番の予想は前と同じ（試走を見て予想し、決め直す）。下見は、本番の予想が出たレースから消える
  const first=O[0].id;let gone=false;for(let i=0;i<9*120&&!(gone=A.sys.races.has(first));i++)await x.go(1);assert.ok(gone);assert.ok(!A.summary().osusume.some(v=>v.id===first));
  await x.go(6*120);const V=[...A.sys.races.values()];assert.equal(V.length,12);assert.ok(V.every(r=>r.versions.length===1&&r.riders.every(q=>q.trial>0)));assert.deepEqual(A.summary().osusume,[]);assert.equal(A.sys.brain.loss.length,12);
  assert.ok(S.seen.length<=12*10+8,'1レースおよそ10回まで（'+S.seen.length+'回）');
});
test('下見：読めなくても、本番の予想は止めない。残りの回数に余裕が無いときは、下見をしない',async t=>{
  const x=make1(t,{races:3}),f=x.S.f;let bad=0;const y=make1(t,{races:3,with:{fetchImpl:async(u,o)=>{if(u.endsWith('/race_info/Program')&&Date.parse(y.S.now())<Date.parse('2026-12-25T00:00:00Z')){bad++;return {ok:true,status:200,url:u,headers:{getSetCookie:()=>[]},text:async()=>'{"result":"Success","body":{"nazo":1}}'}}return y.S.f(u,o)}}});
  await y.go(8*60);assert.ok(bad>=1&&bad<=6,'下見の失敗は '+bad+'回まで');assert.equal(y.A.sys.races.size,6,'本番の予想はそろう');assert.equal(y.T.status().rest,null,'自動取得そのものは休まない');
  const z=make1(t,{races:3});z.T._st().count={day:'2026-12-25',n:CFG.dailyMax-20};await z.go(10);assert.ok(!z.S.seen.some(q=>q.url.endsWith('/race_info/Program')),'余裕が無ければ、下見はしない');void f;
});
test('自動取得：続けて読めないときは3時間休む。断られたらすぐ休む。見本を残す',async t=>{
  const x=make1(t,{kinds:{card:{result:'Success',body:{nazo:1}}}});x.S.at('2026-12-25T00:00:00Z');await x.go(2*120);
  assert.equal(x.K.races.size,0);assert.ok(x.T.status().rest);assert.ok(x.S.seen.length<60,'何度も行かない（'+x.S.seen.length+'回）');assert.ok(x.T.samples().some(x=>x.name==='ng-card.json'));assert.match(x.T.status().errors.map(e=>e.text).join(),/3時間休みます/);
  const y=make1(t,{kinds:{down:403}});await y.go(100);assert.equal(y.S.seen.length,1,'断られたら、すぐ休む');
  const T3=createToru({dir:path.join(y.home,'auto'),K:y.K,now:()=>'2026-12-26T00:00:00Z',fetchImpl:y.S.f,sleep:async()=>{}});T3.set(false);const n=y.S.seen.length;await T3.tick();assert.equal(y.S.seen.length,n,'切なら取りに行かない');
});
test('自動取得：全員の着順だけが取れなくても、予想は止めない。何度も行かない（6.29.0）',async t=>{
  const x=make1(t,{races:6,kinds:{full:true}});let rest=0;for(let i=0;i<9*60;i++){await x.go(1);if(x.T.status().rest)rest++}
  const V=[...x.A.sys.races.values()];assert.equal(rest,0);assert.equal(V.length,12);assert.ok(V.every(r=>r.versions.length===1&&r.result?.k&&r.result.finish.length===3));assert.equal(x.A.sys.brain.meta.n,12,'3着までで学ぶ');
  const n=x.S.seen.filter(x=>x.url.endsWith('/RaceResult')).length;assert.ok(n<=12*2+12,'結果のページへ '+n+'回');
});
test('買い目を決める時刻：競輪と同じ設定を使う。15分前の予想より早くはしない（6.45.0）',async t=>{
  for(const [set,want] of [[3,3],[10,10],[14,5],[undefined,5]]){const x=make1(t,{races:1,with:{settings:()=>({leadLast:set})}});await x.go(4*60);const V=[...x.A.sys.races.values()];assert.equal(V.length,2);for(const r of V){const m=(Date.parse(r.close)-Date.parse(r.at))/6e4;assert.ok(m<=want&&m>want-1.6,set+'分前の設定で '+m)}assert.equal(x.A.summary().fetch.cfg.leadLast,want)}
});
test('記録：書き換え・抜けが分かる。切れた行は直す。控えから戻せる。締切後の予想は受け付けない',async t=>{
  const home=tmp(t);let clock='2026-12-25T00:00:00Z';const A=createAuto({home,now:()=>clock,fetchImpl:async()=>{throw Error('行かない')}}),x=make(7),c=M.parseCard(cardA(x)),add=async(no,at)=>{const id='2026-12-25|飯塚|'+no;clock=at;const r=await A.rec.card({id,place:'飯塚',no,date:'2026-12-25',close:'2026-12-25T01:00:00Z',riders:c.riders,distance:3100,track:'良'});clock='2026-12-25T01:10:00Z';await A.rec.result(id,M.parseResult(resA(x)));return r};
  assert.equal((await add(1,'2026-12-25T00:55:00Z')).state,'予想');assert.equal((await add(2,'2026-12-25T01:05:00Z')).state,'締切後');const s=A.sys;assert.equal([...s.races.values()].filter(r=>r.frozen).length,1,'締切後に取れた出走表では、予想しない');assert.equal(s.brain.meta.n,2,'結果は、予想していないレースも学ぶ');
  const K=A.K,bad=structuredClone(K.events);bad[1].data.k='1-2-3';assert.equal(check(bad).length,1);
  const text=A.exportText(),json=unpackAuto(JSON.parse(text));assert.equal(json.予想.events.length,s.state.events.length);assert.equal(JSON.parse(text).要約.レース,2);
  // 切れた行は、取ってきた物の記録も、予想の記録も、つながる所までに直す
  const Y1=path.join(home,'auto','yosou.jsonl'),n=s.state.events.length;fs.appendFileSync(K.file,'{"seq":7,"at"');fs.appendFileSync(Y1,'{"seq":9');
  const B=createAuto({home,now:()=>clock});assert.equal(B.K.events.length,K.events.length);assert.ok(fs.existsSync(K.file+'.kowareta')&&fs.existsSync(Y1+'.kowareta'));assert.equal(B.sys.state.events.length,n);assert.ok(B.sys.integrity.ok);
  // 予想の記録が書き換えられていたら、そこから先は使わず、結果は取ってきた物の記録から戻す
  const L=fs.readFileSync(Y1,'utf8').trim().split('\n').map(l=>JSON.parse(l));L[1].data.id='x';fs.writeFileSync(Y1,L.map(l=>JSON.stringify(l)+'\n').join(''));const C=createAuto({home,now:()=>clock});assert.ok(C.sys.integrity.ok);assert.equal([...C.sys.races.values()].filter(r=>r.result).length,2);
  const E=createAuto({home:tmp(t),now:()=>clock});assert.equal(E.import(JSON.parse(text)),json.events.length);assert.deepEqual(E.sys.summary().stats.live,s.summary().stats.live);assert.throws(()=>E.import(json),/新しい/);assert.throws(()=>E.import({format:'keirin-v5'}),/控えではありません/);
  json.events[2].data.k='1-2-3';assert.throws(()=>new Kiroku(tmp(t)).import(json),/つながっていません/);
  // 競輪の記録とは混ざらない
  assert.throws(()=>System.restore(JSON.parse(JSON.stringify(s.exportJSON())),{now:()=>clock}),/競輪のものではありません/);assert.throws(()=>AutoSystem.restore(JSON.parse(JSON.stringify(new System(emptyState(clock),{now:()=>clock}).exportJSON())),{now:()=>clock}),/オートレースのものではありません/);
});
test('引き継ぎ：6.44.0までの記録（予想は取ってきた物と同じファイル）を、そのままの買い目と収支で本体へ移す。何度起動しても増えない（6.45.0）',t=>{
  const home=tmp(t),dir=path.join(home,'auto');let clock='2026-12-25T00:00:00Z';const K=new Kiroku(dir,{now:()=>clock}),X=[11,12,13].map(i=>make(i));let back=0,hit=0;
  X.forEach((x,i)=>{const id='2026-12-25|飯塚|'+(i+1),P=trios(8).map(k=>k.join('-')),all=Object.fromEntries(P.map((k,j)=>[k,+(.0178).toFixed(5)])),picks=[i===0?x.k:P.find(k=>k!==x.k)].map(k=>({k,p:.05}));clock='2026-12-25T00:55:00Z';K.card({id,place:'飯塚',no:i+1,date:'2026-12-25',close:'2026-12-25T01:00:00Z',riders:M.parseCard(cardR(x)).riders,distance:3100,track:'良'});
    if(i===2)clock='2026-12-25T01:05:00Z';K.append('yosou',{id,trial:true,all,picks,buy:{ana:14,addMin:.045,cap:3}});clock='2026-12-25T01:10:00Z';const R=M.parseResult(resA(x));K.result(id,R);if(i<2&&picks[0].k===x.k){hit++;back+=R.pay}});
  const A=createAuto({home,now:()=>clock}),s=A.sys.summary(),n=A.sys.state.events.length;assert.deepEqual([s.stats.live.n,s.stats.live.hit,s.stats.live.stake,s.stats.live.back],[2,hit,200,back],'締切後の予想は数えない');assert.equal(s.learning.meta.races,3);
  assert.ok(s.races.filter(v=>v.past).length===2&&s.races.filter(v=>v.past).every(v=>v.are==null&&v.resultAna===undefined),'前の決め方の予想に、今の見立てを付けない');assert.equal(broken(s.kimari),0,'前の決め方の予想は、今の決まりで点検しない');
  const B=createAuto({home,now:()=>clock});assert.equal(B.sys.state.events.length,n);assert.equal(fs.readFileSync(path.join(dir,'yosou.jsonl'),'utf8').trim().split('\n').length,n);
});
test('6.28までの記録：走路の読み違いを、後で届いた過去走で直して読む。元の記録は書き換えない（6.29.0）',t=>{
  const d=tmp(t);let clock='2026-12-19T00:00:00Z';const K=new Kiroku(d,{now:()=>clock}),x=make(8),c=M.parseCard(cardA(x)),riders=c.riders.map(({runs,code,...r})=>r),id='2026-12-20|飯塚|1';
  K.append('card',{id,place:'飯塚',no:1,date:'2026-12-20',close:'2026-12-20T01:00:00Z',riders,distance:3100,track:'湿'});assert.equal(K.races.get(id).track,'良','試走タイムの高さから');
  // 過去走には「斑」と書いてある
  clock='2026-12-25T00:00:00Z';K.card({id:'2026-12-25|飯塚|1',place:'飯塚',no:1,date:'2026-12-25',close:'2026-12-25T01:00:00Z',riders:M.parseCard(cardR(x)).riders,distance:3100,track:'良'});
  const K2=new Kiroku(d,{now:()=>clock});assert.equal(K2.races.get(id).track,'斑');assert.equal(K2.events[0].data.track,'湿');assert.equal(check(K2.events).length,K2.events.length);
});
test('まとめ役：決め直しが済んだときに1回だけ知らせる。控えは8時間に1回まで。控えを送ったら、競輪の控えを送り直す',async t=>{
  const sent=[];let after=0;const x=make1(t,{races:12,with:{send:async(n,y)=>{sent.push([n,y]);return {ok:true}},after:()=>after++}}),{A,S,told}=x;await x.go(960);
  const V=[...A.sys.races.values()],buys=V.filter(r=>r.frozen.tickets.length);assert.ok(buys.length,'買うレースがある');assert.equal(told.length,buys.length,'買うレースごとに1回');for(const [a,b] of told){assert.match(a,/^いま買えます：オート (飯塚|川口)\d{1,2}R$/);assert.match(b,/^締切\d\d:\d\d・[1-3]点[1-3]00円　\d-\d-\d/)}
  await A.backup();await A.backup();assert.equal(sent.length,1,'8時間に1回まで');assert.equal(sent[0][0],DRIVE_NAME);assert.match(DRIVE_NAME,/^keirin-v5_[0-9A-Za-z_.\-]+\.json$/);assert.equal(after,1);
  const back=unpackAuto(JSON.parse(sent[0][1]));assert.equal(back.events.length,A.K.events.length);assert.equal(back.予想.events.length,A.sys.state.events.length);assert.deepEqual(back.見本,[],'読めた物の見本は残さない（6.32.0）');
  // 新しい種類の実物が届いたら、8時間を待たずに送る（20分はあける）
  fs.mkdirSync(path.join(x.home,'auto','mihon'),{recursive:true});fs.writeFileSync(path.join(x.home,'auto','mihon','ng-result.json'),'{}');await A.backup();assert.equal(sent.length,1,'20分たつまでは送らない');S.step(21*60);await A.backup();assert.equal(sent.length,2);await A.backup();assert.equal(sent.length,2);
  await A.backup(true);assert.equal(sent.length,3);
});
test('買ってよいかの知らせ：締切前の確かめが済んだレースだけ「いま買えます」。確かめに失敗したら言わない。記録だけなら買えと言わない',async t=>{
  for(const ng of [false,true]){const kinds={},x=make1(t,{kinds,with:{settings:()=>({kiroku:false})}}),st=x.T._st;let r=null,seen=null;
    for(let i=0;i<400&&!seen;i++){await x.go(1);r=Object.values(st().races).find(r=>r.first)||null;if(!r)continue;const F=x.A.summary().fetch,v=x.A.sys.view(x.A.sys.races.get(r.id)),now=Date.parse(x.S.now()),p=phase(v,{fetch:F},now);
      if(!r.last){assert.equal(p.title,'まだ買わない');assert.deepEqual(F.done,[]);if(ng&&Date.parse(r.close)-now<6*6e4)kinds.down=500}else seen={F,p,only:phase(v,{fetch:{...F,cfg:{...F.cfg,kiroku:true}}},now)}}
    assert.ok(seen,'締切前の確かめまで進んだ');if(ng){assert.deepEqual(seen.F.done,[]);assert.deepEqual(seen.F.undone,[r.id]);assert.equal(seen.p.title,'決め直せませんでした')}else{assert.deepEqual(seen.F.done,[r.id]);assert.equal(seen.p.title,'いま買えます');assert.equal(seen.only.title,'決まりました')}}
});

// ── 6.45.0：競輪の仕組みを、そのままオートで動かす
test('買うレースと組：荒れそうなレースだけを、穴の組から来やすい順に1〜3点。オッズを混ぜても答えは変わらない',()=>{
  const S=born(world(60)),o=[...S.outcome(S.pol)],buy=o.filter(([,x])=>x.stake);assert.ok(buy.length>8&&buy.length<40,buy.length+'レース');const D=S.brain.derived;
  for(const [id,x] of buy){const L=D.get(id).lite,T=x.tk.split(' ').map(k=>L.q[L.keys.indexOf(k)]);assert.ok(T.every(p=>p<=1/S.pol.ownAna+1e-12),'穴だけ');assert.ok(T.every((p,i)=>!i||p<=T[i-1]&&p>=S.pol.ownAdd-1e-12));if(D.get(id).decision.cut)assert.ok(x.tk.split(' ').every(k=>L.yen[L.keys.indexOf(k)]>=S.pol.ownPay),'安くなりそうな組は外す');assert.equal(x.stake,100*T.length)}assert.ok(new Set([...S.outcome({...S.pol,ownPay:0}).values()].filter(x=>x.stake).map(x=>x.stake)).size>1,'点数はレースで変わる');assert.equal(S.brain.harai.n,60);assert.ok(S.state.loop.post.some(p=>p.byVersion==='6.50.0-安い組')&&!S.state.loop.post.some(p=>p.byVersion==='6.50.0'),'変えたことの点検は、オートにも載る（競輪だけの変更は載らない）');
  assert.equal(broken(S.kimari(true)),0);
  // もしオッズが入り込んでも、予想も買い目も同じ
  const r=toRace(world(61).at(-1)),keys=trios(8).map(k=>k.join('-')),f=q=>JSON.stringify(S.fix({...q,at:S.now()},null,S.now()).race.tickets.map(t=>t.k));delete r.result;const S2=born(world(60)),g=q=>JSON.stringify(S2.fix({...q,at:S2.now()},null,S2.now()).race.tickets.map(t=>t.k));assert.equal(f(r),g({...r,odds:keys.map((k,i)=>({k,odds:1.5+i}))}));
  assert.equal(S2.marketFree().ok,false,'オッズが記録に入っていたら、決まりの点検で見つける');assert.equal(S.marketFree().ok,true);assert.ok(S.kimari().some(r=>/オッズを使わない/.test(r.name)&&!r.bad.length));
});
test('結果の数え方：同着・中止・払戻が読めないとき。全員の着順は後から足し、学びにも入る',()=>{
  const now='2026-11-20T00:00:00Z',L=world(4),of=res=>{const q={...L[0],full:null,result:{...L[0].result,...res}};return born([q,...L.slice(1)]).races.get(q.id).result};
  assert.equal(of({}).kind,'normal');const w=of({k:null,pay:null,finish:[],wins:[{k:'1-2-3',pay:500},{k:'1-2-4',pay:1200}]});assert.deepEqual([w.kind,w.wins.length],['deadheat',2]);assert.deepEqual([of({state:'中止',k:null,pay:null,finish:[]}).kind,of({pay:null}).kind,of({k:'1-2-9'}).reason],['excluded','excluded','出走表と合わない']);
  const S=born([{...L[0],full:null}]),id=L[0].id,m0=[...S.brain.mem.stats[3].m.mu];assert.equal(S.brain.mem.stats[3].n,0,'タイムが無ければ、時間の模型は学ばない');S.autoFill(id,L[0].full);assert.equal(S.races.get(id).result.finish.length,8);assert.equal(S.brain.mem.stats[3].n,1);assert.notDeepEqual([...S.brain.mem.stats[3].m.mu],m0);assert.deepEqual(S.autoFill(id,L[0].full).added,[],'同じものは足さない');
});
test('学習のループ：オートでも案を作り、たまたま外れた組を外すだけの案は、はっきり良いとは言わない',()=>{
  const S=born(world(50)),M1=modelMoves(S.cfg),ids=M1.map(m=>m.id);assert.equal(new Set(ids).size,ids.length);for(const k of ['use.33','stat.scale+','stat.off.5','time.sc+','meta.stack+'])assert.ok(ids.includes(k),k);assert.ok(!ids.some(k=>/^(line|stat\.lam2|stat\.lamT)/.test(k)),'競輪だけの変数は動かさない');assert.ok(M1.every(m=>m.value.sport==='auto'));
  assert.deepEqual(withDefaults({sport:'auto',time:{sc:1.3}}).stat.lams,defaultsOf({sport:'auto'}).stat.lams);
  // 原因が見つかったら、近い案から試す
  assert.match(byCause(M1,[{name:'S級',over:true}])[0].id,/^(use|beta|sharpen)\.(11|23|25)|^stat\.off\.(5|18)/);
  // どのレースでも当たらなかった組を1点ずつ外す案：前は、差がそろっているので「はっきり良い」に見えた
  const Y1=S.yard,all=[...S.outcome({...S.pol,ownPay:0,buyTypes:['堅め','標準','荒れ'],buyBand:{堅め:'荒れ',標準:'荒れ',荒れ:'荒れ'}})],A=new Map(all),B=new Map(all.map(([id,x])=>{const w=S.races.get(id).result.k,t=x.tk.split(' ').filter(Boolean),i=t.findLastIndex(k=>k!==w);if(t.length<2||i<0)return [id,x];const u=t.filter((_,j)=>j!==i);return [id,{...x,tk:u.join(' '),stake:100*u.length}]})),c=compareEV(Y1,A,B,all.map(x=>x[0]));
  assert.equal(Y1.real,false);assert.ok(c.cand>c.base);assert.ok(c.z<2,'z='+c.z.toFixed(2));assert.ok(c.p>.02);assert.equal(c.real,true);
  for(let i=0;i<4;i++)S.exploreOnce();assert.ok(S.state.loop.rounds>0);const s=S.screen(),text=JSON.stringify([s.learning.loop,s.learning.vars,s.learning.diag]);assert.doesNotMatch(text,/undefined|NaN|締切後のオッズがそろった|見込みの回収率/);
});
test('途中まで学んだ状態の写し：続きから計算しても、初めから計算しても同じ（オートの模型も写せる）',t=>{
  const dir=tmp(t),L=world(45),now=()=>'2026-11-20T00:00:00Z',H=createHokan(dir,{now}),S=H.load();S.follow(K0(L));H.save(S);H.stash(S);assert.ok(fs.existsSync(path.join(dir,'manabi.bin')));
  const W=createHokan(dir,{now}).load();assert.ok(W.woke>0,'続きから');assert.equal(W.rebuilt.ran,45-W.woke);const q=x=>[...x.brain.derived.get(L.at(-1).id).lite.q];assert.deepEqual(q(W),q(S));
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
  const run=good=>{const m=Y.fresh(),r=rng(11),j=Y.BASE.indexOf('記者の予想印');for(let s=0;s<120;s++){const x=make(300+s),o=good?x.fin.map(p=>p.n):[...x.R].sort(()=>r()-.5).map(p=>p.n),race={track:'良',distance:3100,riders:x.R.map(p=>({n:p.n,hande:p.h,trial:p.trial,mk:[Math.max(0,4-o.indexOf(p.n)),null]}))};Y.learn(m,Y.features(race),x.fin)}return m.mu[j]};
  const a=run(true),b=run(false);assert.ok(a>.6,'当たる印 '+a);assert.ok(Math.abs(b)<.25,'でたらめな印 '+b);
  const K=new Kiroku(tmp(t)),x=make(9),C=M.parseCard(cardM(x,(p,i)=>[i<4?String(i):'','']));K.card({id:'2026-12-28|飯塚|1',place:'飯塚',no:1,date:'2026-12-28',close:'2026-12-28T05:00:00Z',basis:'締切',distance:3100,track:'良',riders:C.riders});assert.deepEqual(K.races.get('2026-12-28|飯塚|1').riders[0].mk,[4,null]);
  const L=new Kiroku(tmp(t));L.import(JSON.parse(JSON.stringify(K.export())));assert.deepEqual(L.races.get('2026-12-28|飯塚|1').riders,K.races.get('2026-12-28|飯塚|1').riders);
});
