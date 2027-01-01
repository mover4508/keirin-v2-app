// 競艇版の試験（6.53.0）。データはすべて作り物（test/fune-world.mjs）
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import './fune-mae.mjs'; // 1日の流れは、前の決め方（朝に12レースを決める）で確かめる
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {funeWorld,sjis} from './fune-world.mjs';
import {lzh} from './lzh-tsukuru.mjs';
import {unlzh,textOf} from '../fune/lzh.mjs';
import * as Y from '../fune/yomi.mjs';
import {Techo} from '../fune/techo.mjs';
import {FuneSystem,funeState,toRace,studyRace,resultOf} from '../fune/hontai.mjs';
import {funeEngines,ITEMS} from '../fune/enjin.mjs';
import {createFune,unpackFune} from '../fune/index.mjs';
import {CFG,back} from '../fune/toru.mjs';
import {parseFan,fanOf,fanLinks,createFan} from '../fune/kibetsu.mjs';
import {payOf,System,emptyState} from '../core/system.mjs';
import {newBrain,learnOne,forecast} from '../core/brain.mjs';
import {defaultsOf,withDefaults,context,runEngines} from '../core/engines.mjs';
import {broken} from '../core/kimari.mjs';
import {modelMoves,policyMoves} from '../core/moves.mjs';
import {FUNE,RELATED} from '../core/gaiin.mjs';
const T0='2026-12-20T00:00:00Z',tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-fune-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},W=funeWorld({seed:21,places:[2,12,24]}),D='2026-12-19';

test('書庫（LZH）：詰めたものを、そのままほどける（見出しの形0・1・2、縮めないもの、1文字、くり返し、でたらめ）。壊れたら気づく',()=>{
  let s=5;const r=()=>(s=s*48271%2147483647)/2147483647,B=t=>Uint8Array.from([...t].map(c=>c.charCodeAt(0)&255)),big=B(Array.from({length:900},(_,i)=>i%6+' '+(r()*90).toFixed(2)+' '+Math.floor(r()*80)).join('\r\n'));
  for(const d of [big,B('a'),B('z'.repeat(4000)),Uint8Array.from({length:6000},()=>r()*256),B('abab'.repeat(9))])for(const o of [{level:0},{level:1},{level:2},{store:true}]){const [f]=unlzh(lzh('B261219.TXT',d,o));assert.equal(f.name,'B261219.TXT');assert.equal(Buffer.compare(Buffer.from(f.data),Buffer.from(d)),0)}
  const z=lzh('a',big);for(const bad of [(()=>{const x=z.slice();x[1500]^=8;return x})(),z.slice(0,2000),B('<html>なし</html>')])assert.throws(()=>unlzh(bad),/検査|切れ|形|符号|読め|大きさ/);
  assert.equal(textOf(lzh('a',sjis('番組表　１Ｒ\r\n選手'))),'番組表　１Ｒ\r\n選手');
});
test('読み取り：番組表・競走成績・直前情報・結果のページ。桁がくっついていても読む。失格・フライング・同着・不成立・まだのとき',()=>{
  const b=Y.parseB(textOf(W.zip('B',D)),D),k=Y.parseK(textOf(W.zip('K',D)),D);assert.deepEqual([b.n,k.n,b.places.map(p=>p.venue).join()],[36,36,'戸田,住之江,大村']);
  for(const p of W.day(D))for(const x of p.races){const c=b.places.find(q=>q.code===p.code).races[x.no-1],s=k.places.find(q=>q.code===p.code).races[x.no-1],R=Y.resultK(s),I=Y.parseInfo(W.info(D,p.code,x.no)),P=Y.parseResult(W.result(D,p.code,x.no));
    assert.equal(c.close,x.close);assert.deepEqual(c.riders.map(q=>[q.code,q.cls,q.mo,q.age,q.w]),x.L.map(q=>[q.code,q.cls,q.mo,q.age,q.w]));assert.ok(c.riders.every((q,i)=>Math.abs(q.m2-x.L[i].m2)<.006&&Math.abs(q.win-x.L[i].win)<.006));
    assert.deepEqual([R.state,R.k,R.pay,s.wind,s.wave],['確定',x.k,x.pay,x.wind,x.wave]);assert.ok(s.boats.every(q=>q.ex===x.L[q.n-1].ex));assert.deepEqual([P.state,P.k,P.pay,P.finish.length],['確定',x.k,x.pay,6]);assert.ok(I.ready&&x.L.every(q=>I.ex[q.n]===q.ex)&&I.wind===x.wind&&I.wave===x.wave&&I.sky==='晴');assert.deepEqual(I.course,{1:1,2:2,3:3,4:4,5:5,6:6})}
  const five=k.places[0].races[4].boats,six=k.places[0].races[5].boats;assert.ok(five.some(q=>q.rank===null&&q.note==='S0'));assert.ok(six.some(q=>q.st===-.02),'フライングのスタートは、負の数にする');
  assert.equal(Y.parseInfo(W.info(D,2,1,false)).ready,false);assert.equal(Y.parseResult(W.result(D,2,1,false)).state,'待ち');assert.throws(()=>Y.parseInfo('<html>何か</html>'),/見つかりません/);assert.throws(()=>Y.parseB('ちがう中身',D),/見つかりません/);
  const V=funeWorld({seed:22,places:[2]}),x=V.day(D)[0].races;x[0].off=true;x[1].tie='4-5-6';const q=Y.parseK(textOf(V.zip('K',D)),D).places[0].races;assert.equal(Y.resultK(q[0]).state,'中止');assert.deepEqual(Y.resultK(q[1]).wins.map(w=>w.k),[x[1].k,'4-5-6']);assert.equal(Y.parseResult(V.result(D,2,1)).state,'中止');
  assert.equal(Y.fileURL('K','2026-01-05'),'https://www1.mbrace.or.jp/od2/K/202601/k260105.lzh');assert.match(Y.pageURL('raceresult',2,'2026-01-05',7),/raceresult\?rno=7&jcd=02&hd=20260105$/);
  assert.equal(Y.allowed('User-agent: *\nDisallow: /owpc/pc/race/odds','/owpc/pc/race/beforeinfo'),true);assert.equal(Y.allowed('User-agent: a\nUser-agent: *\nDisallow: /owpc/\nAllow: /owpc/pc/extra','/owpc/pc/race/x'),false);assert.equal(Y.allowed('User-agent: *\nDisallow: /*.lzh$','/od2/B/b.lzh'),false);assert.equal(Y.allowed('','/x'),true);
});
test('手帳：その日より前の成績だけで、平均スタート・同じ枠での成績・場の1コースの強さを出す。名前は持たない。同じ日は2回足さない',()=>{
  const T=new Techo();for(let i=24;i>=1;i--){const d=back(D,i);assert.equal(T.add(Y.parseK(textOf(W.zip('K',d)),d)),true);assert.equal(T.add(Y.parseK(textOf(W.zip('K',d)),d)),false)}
  const got=W.P.map(p=>[p.st,T.of(p.code,1)]).filter(x=>x[1].n>=8),m=f=>got.reduce((a,x)=>a+f(x),0)/got.length,a=m(x=>x[0]),b=m(x=>x[1].st);assert.ok(got.length>60);assert.ok(m(x=>(x[0]-a)*(x[1].st-b))/Math.sqrt(m(x=>(x[0]-a)**2)*m(x=>(x[1].st-b)**2))>.9,'平均スタートが、本当の早さと合う');
  assert.doesNotMatch(JSON.stringify(T),/試/,'名前は持たない');const U=Techo.from(JSON.parse(JSON.stringify(T)));assert.deepEqual(U.of(W.P[3].code,2),T.of(W.P[3].code,2));assert.equal(new Techo().of('9999',4).st,null);
});
const learned=(days=14,w=W)=>{const T=new Techo(),S=new FuneSystem(funeState(T0),{now:()=>T0}),B=newBrain({cfg:S.cfg,pol:S.pol});for(let i=days;i>=1;i--){const d=back(D,i),c=Y.parseB(w.B(d),d),k=Y.parseK(w.K(d),d);for(const p of c.places)for(const race of p.races){const kr=k.places.find(q=>q.code===p.code).races[race.no-1],r=studyRace({day:d,venue:p.venue,race,k:kr,res:Y.resultK(kr),techo:T});if(r)learnOne(B,r,false)}T.add(k)}return {T,B}};
test('予想：36エンジンの確率は、どれも足して1。学ぶほど外れが小さくなり、展示タイム・モーター・枠の重みが正しい向きに育つ。オッズを混ぜても変わらない',()=>{
  const {T,B}=learned(20),L=B.loss.map(x=>x.model),m=a=>a.reduce((x,y)=>x+y,0)/a.length;assert.ok(L.length>650);assert.ok(m(L)<2.2&&m(L.slice(-300))<m(L.slice(0,300))+.05,'くじ引き（2.996）より、はっきり良い '+m(L));
  const w=Object.fromEntries(B.mem.stats[1].summary().weights.map(x=>[x.name,x.w]));assert.ok(w.展示タイム>.3&&w.モーター>.15&&w.全国勝率>.2&&w['6枠']<w['2枠']);assert.equal(ITEMS.length,B.mem.stats[1].mu.length);
  const c=Y.parseB(W.B(D),D),r=toRace({day:D,venue:'戸田',race:c.places[0].races[0],techo:T,at:T0}),q=forecast(B,r);assert.equal(q.length,20);assert.ok(Math.abs(q.reduce((a,b)=>a+b,0)-1)<1e-9);
  const ctx=context(r,null),E=runEngines(ctx,B.mem,B.cfg);assert.equal(E.length,36);assert.ok(E.every(l=>Math.abs(l.reduce((a,x)=>a+Math.exp(x),0)-1)<.25&&l.every(Number.isFinite)));assert.deepEqual(funeEngines.map(e=>e.id),Array.from({length:36},(_,i)=>i+1));
  const odds=ctx.keys.map((k,i)=>({k,odds:2+i*7}));assert.deepEqual([...forecast(B,{...r,odds})],[...q],'オッズは予想に入らない');
});
test('返還：フライング・欠場の艇が入った組は、買ったお金が戻る（当たりには数えない）。ほかの競技の数え方は変わらない',()=>{
  const t=[{k:'1-2-3'},{k:'1-4-5'},{k:'2-3-6'}],res={kind:'normal',k:'1-2-3',pay:900};assert.deepEqual(payOf(res,t),{hit:true,back:900,known:true});assert.deepEqual(payOf({...res,refund:[4]},t),{hit:true,back:1000,known:true});assert.deepEqual(payOf({...res,k:'1-2-5',refund:[6]},t),{hit:false,back:100,known:true});
  const race={close:'2026-12-20T03:00:00Z',at:'2026-12-20T02:00:00Z',frozen:{},riders:[1,2,3,4,5,6].map(n=>({n}))},R=resultOf(race,{state:'確定',k:'1-2-3',pay:900,finish:[{n:1,rank:1},{n:2,rank:2},{n:3,rank:3},{n:4,rank:'F'},{n:5,rank:'S0'},{n:6,rank:'K0'}]},'x');assert.deepEqual([R.kind,R.k,R.refund],['normal','1-2-3',[4,6]]);
});
// 作り物のサイト
function site(w,{robots='',down=null,noK=false,fan='',mada=[],noEx=false}={}){ // fan：期別成績の一覧のページ（null＝無い）、mada：まだ置かれていないファイル、noEx：展示タイムが、いつまでも出ない
  const seen=[];let clock='2026-12-28T05:30:00Z';const res=(url,s,b)=>({ok:s<400,status:s,url,text:async()=>String(b),arrayBuffer:async()=>b});
  const f=async url=>{seen.push({at:clock,url});const u=new URL(url);if(down)return res(url,down,'だめ');if(u.pathname==='/robots.txt')return res(url,robots?200:404,robots);
    let m;if(m=/^\/od2\/([BK])\/(\d{6})\/[bk](\d\d)(\d\d)(\d\d)\.lzh$/.exec(u.pathname)){const d='20'+m[3]+'-'+m[4]+'-'+m[5];return m[1]==='K'&&(noK||Date.parse(d+'T14:30:00Z')>Date.parse(clock))?res(url,404,''):res(url,200,w.zip(m[1],d))}
    if(u.pathname.endsWith('/extra/data/download.html'))return res(url,fan===null?404:200,fan||w.fanPage());if(m=/\/fan(\d{4})\.lzh$/.exec(u.pathname))return mada.includes(m[1])?res(url,404,''):res(url,200,w.fanZip());
    const q=u.searchParams,h=q.get('hd'),d=h.slice(0,4)+'-'+h.slice(4,6)+'-'+h.slice(6),x=w.at(d,q.get('jcd'),+q.get('rno')),c=Date.parse(d+'T'+x.close+':00+09:00'),t=Date.parse(clock);
    return res(url,200,u.pathname.endsWith('beforeinfo')?w.info(d,q.get('jcd'),+q.get('rno'),!noEx&&t>c-14*6e4):w.result(d,q.get('jcd'),+q.get('rno'),t>c+10*6e4))};
  return {f,seen,now:()=>clock,at:x=>{clock=x},step(s){clock=new Date(Date.parse(clock)+s*1e3).toISOString()}};
}
const make=(t,{home,w=W,days=8,site:o={},...x}={})=>{const h=home||tmp(t),S=site(w,o),told=[],waits=[],A=createFune({home:h,now:S.now,fetchImpl:S.f,sleep:async ms=>{waits.push(ms)},notify:(a,b)=>told.push(a+' '+b),days,settings:()=>({kiroku:false,leadLast:5}),...x});return {home:h,S,A,told,waits,async go(n,sec=30){for(let i=0;i<n;i++){await A.tick();S.step(sec)}}}};
test('1日の通し：公式のファイルで学び始め、全国のレースから穴のうまみの大きい3分の1を選び、展示を見て決め直し、結果で学ぶ。通信はごく少ない',async t=>{
  const x=make(t),{A,S}=x;S.at('2026-12-28T13:00:00Z');await x.go(3);assert.equal(S.seen.length,0,'押すまで、何も取りに行かない');A.set(true);await x.go(1);assert.ok(A.summary().fetch.study.of===16,'学び始めの様子を出す');
  await x.go(12);assert.equal(A.summary().fetch.study,null);assert.ok(A.sys.tane.races>=250);assert.equal(A.sys.blank,true,'まだ予想が無ければ、記録は空（控えを上書きしない）');assert.ok(S.seen.length<=2*8+3+3,'過去のファイルは1日2つ、1回だけ。そのあと、期別成績の一覧と1つ');
  // 次の日の朝から夜まで
  S.at('2026-12-28T20:20:00Z');const n0=S.seen.length;await x.go(2*60*3);const day='2026-12-29',R=()=>[...A.sys.races.values()].filter(r=>r.date===day),first=R();assert.equal(first.length,12,'36レースの3分の1');assert.ok(first.every(r=>r.frozen.type==='荒れ'&&r.frozen.tickets.length>=1&&r.frozen.tickets.length<=3&&r.frozen.noOdds),'選んだレースは、どれも見送らない');assert.ok(first.every(r=>r.frozen.uma>0&&r.frozen.addBack===75));assert.ok(A.summary().fetch.nextFirst===null&&A.summary().pending.length===12,'朝から、おすすめが並ぶ');
  await x.go(2*60*17);const V=R();assert.ok(V.every(r=>r.versions.length===1&&r.riders.every(q=>q.ex>0)&&r.weather.wind!=null&&r.result?.kind==='normal'),'展示タイムを見て決め直し、結果が入る');assert.ok(V.every(r=>{const m=(Date.parse(r.close)-Date.parse(r.at))/6e4;return m>1&&m<=5.6}),'締切の5分前に決める');
  const by=u=>S.seen.slice(n0).filter(q=>q.url.includes(u)).length;assert.ok(by('beforeinfo')<=14&&by('raceresult')<=16&&by('/od2/')<=3&&by('robots')<=4,JSON.stringify([by('beforeinfo'),by('raceresult'),by('/od2/'),by('robots')]));assert.ok(!S.seen.some(q=>/odds/.test(q.url)),'オッズは取りに行かない');
  // 選手の期別成績（6.61.0）：一覧のページと、いちばん新しい1つだけ。1回だけ
  assert.deepEqual(S.seen.filter(q=>/extra\/data|fan\d/.test(q.url)).map(q=>q.url),['https://www.boatrace.jp/owpc/pc/extra/data/download.html','https://www.boatrace.jp/static_extra/pc_static/download/data/kibetsu/fan2610.lzh']);assert.deepEqual(A.T.status().fan,{id:'2610',n:540,bad:0,to:'2026-10-31'});
  assert.ok(x.waits.length>S.seen.length*.8&&Math.max(...x.waits)<=CFG.gap);assert.equal(x.told.length,12);assert.match(x.told[0],/いま買えます：競艇 .+R 締切\d\d:\d\d・\d点\d00円/);
  const s=A.summary();assert.equal(s.sport,'fune');assert.equal(s.stats.live.n,12);assert.equal(broken(s.kimari),0);assert.equal(s.learning.meta.races,12);assert.equal(A.sys.marketFree().ok,true);assert.equal(A.sys.verify().ok,true);assert.ok(s.races.some(v=>v.riders[0].ex>0&&v.riders[0].name));assert.deepEqual(A.T.status().errors,[]);
  // 起動し直しても・控えから戻しても、同じ予想。壊れた控えは受け取らない
  const q=b=>[...b.sys.brain.derived.values()].map(d=>[...d.lite.q]),again=createFune({home:x.home,now:S.now,days:8});assert.deepEqual(q(again),q(A));assert.equal(again.T.status().study,null,'もう一度、学び始めない');
  const text=A.exportText(),new_=createFune({home:tmp(t),now:S.now,days:8});assert.ok(unpackFune(JSON.parse(text)).tane.races>=250);assert.equal(new_.import(JSON.parse(text)),A.sys.state.events.length);assert.deepEqual(q(new_),q(A));assert.equal(new_.techo,null);assert.throws(()=>new_.import({format:'keirin-v5',events:[]}),/競艇の控えではありません/);
  // 戻した先では、手帳だけを作り直す（番組表は取り直さない）
  const y=make(t,{home:tmp(t)});y.A.import(JSON.parse(text));y.S.at('2026-12-30T05:30:00Z');y.A.set(true);await y.go(6);assert.ok(y.A.techo.days.length>=7);assert.ok(y.S.seen.filter(q=>/\/od2\/B\//.test(q.url)).length<=1);
});
test('選手の期別成績（6.61.0）：公式の決まりどおりに切り分け、名前・生年月日などは残さない。並びがちがえば使わない。取れなくても、ほかの用事は止めない',async t=>{
  const text=textOf(W.fanZip()),R=parseFan(text),p=W.P[4],x=fanOf(R.who[p.code]);assert.deepEqual([R.from,R.to,R.n,R.bad],['2026-05-01','2026-10-31',540,0]);assert.deepEqual([x.sex,x.st,x.co.length,x.co[2].st],[1,+p.st.toFixed(2),6,+p.st.toFixed(2)]);assert.equal(fanOf(R.who[W.P[7].code]).sex,2);assert.ok(Math.abs(x.win-(5.3+1.2*p.s))<.006);assert.equal(x.co.reduce((a,c)=>a+c.n,0),x.n);assert.ok(x.co.every(c=>c.r.length===6&&c.r.reduce((a,b)=>a+b,0)===c.n&&c.f===1));
  assert.ok(!/試|仮|東京|ｼｹﾝ|020304|O /.test(JSON.stringify(R.who)));assert.equal(fanOf(undefined),undefined);
  assert.throws(()=>parseFan(text.replace(/0203042/g,'02030412').replace(/0203041/g,'02030411')),/決まりとちがいます/,'1文字ずれたら使わない');assert.throws(()=>parseFan('<html>なし</html>'),/決まりとちがいます/);assert.throws(()=>parseFan(text.split('\r\n').slice(0,100).join('\r\n')),/決まりとちがいます/,'途中で切れている');
  assert.deepEqual(fanLinks(W.fanPage()).map(x=>x.id),['2610','2604','2510'],'ほかのサイトのものは拾わない');
  // 期間の終わりが、そのレースの日より前のものだけを使う。新しい4つまで（6.65.0。1年分で学ぶとき、1年前のレースには、その前の期間のものが要る）
  const F=createFan(tmp(t));for(const [id,to] of [['2604','2026-04-30'],['2610','2026-10-31'],['2504','2025-04-30'],['2510','2025-10-31'],['2410','2024-10-31']])F.put({id,...R,to});assert.deepEqual([F.list.map(x=>x.id),F.at('2026-12-01').id,F.at('2026-10-31').id,F.at('2026-04-30').id,F.at('2025-04-30')===null],[['2610','2604','2510','2504'],'2610','2604','2510',true]);
  // 一覧のページが読めない日も、朝の番組表・予想・結果は、いつもどおり。あすまで取りに行かない
  const c=make(t,{site:{fan:'<html>工事中</html>'}});c.A.set(true);await c.go(14);c.S.at('2026-12-28T20:20:00Z');await c.go(2*60*20);assert.equal([...c.A.sys.races.values()].filter(r=>r.date==='2026-12-29'&&r.result).length,12);assert.equal(c.S.seen.filter(q=>/extra\/data/.test(q.url)).length,2,'1日に1回だけ');assert.ok(c.A.T.samples().some(s=>s.name==='ng-fan.json'));assert.match(c.A.T.status().errors.find(e=>e.key==='fan').text,/期別成績/);assert.equal(c.A.T.status().rest,null);
  // いちばん新しいものが、まだ置かれていなければ、1つ前のものを使い、7日後にまた見る。全部無ければ、どこで読めなかったかを残す
  const h=make(t,{site:{mada:['2610']}});h.A.set(true);await h.go(20);assert.equal(h.A.T.status().fan.id,'2604');assert.deepEqual(h.S.seen.filter(q=>/fan\d/.test(q.url)).map(q=>q.url.slice(-8)),['2610.lzh','2604.lzh']);assert.deepEqual(h.A.T.status().errors,[]);{const n=(Date.parse(h.A.T._st().fan.next)-Date.parse(h.S.now()))/864e5;assert.ok(n>6.9&&n<=7,String(n))}
  const k=make(t,{site:{mada:['2610','2604','2510']}});k.A.set(true);await k.go(20);assert.equal(k.A.T.status().fan,null);assert.match(k.A.T.status().errors.find(e=>e.key==='fan').text,/期別成績：fan2510のファイル：サイトの返事が 404/);assert.match(k.A.T.samples().find(s=>s.name==='ng-fan.json').text,/fan2610\.lzh/);
  const d=make(t,{site:{robots:'User-agent: *\nDisallow: /owpc/pc/extra/'}});d.A.set(true);await d.go(20);assert.ok(!d.S.seen.some(q=>/extra\/data/.test(q.url)));assert.equal(d.A.T.status().rest,null,'読んではいけない所なら行かない。ほかの用事は休まない');
  // 学ぶ材料の控えに入れ、戻したスマホでは取り直さない
  const up=[],e=make(t,{days:11,send:async(n,x)=>{up.push([n,x]);return {ok:true}}});e.A.set(true);await e.go(20);assert.ok(e.A.T.status().fan);await e.A.zairyo(true);const z=JSON.parse(up.find(x=>/zairyo/.test(x[0]))[1]);assert.ok(z.期別);const g=make(t,{home:tmp(t)});g.A.import(z);assert.deepEqual(g.A.T.status().fan,e.A.T.status().fan);assert.deepEqual(g.A.T.fan.newest.who,R.who);
});
test('展示タイムがいつまでも出ないとき（6.62.0）：締切の前に、朝の材料のまま決める。あとで見分けられるように、ページの見本を1つ残す',async t=>{
  const x=make(t,{site:{noEx:true}});x.A.set(true);await x.go(14);x.S.at('2026-12-28T20:20:00Z');await x.go(2*60*20);const R=[...x.A.sys.races.values()].filter(r=>r.date==='2026-12-29');assert.equal(R.length,12);assert.ok(R.every(r=>r.riders.every(b=>b.ex==null)&&r.frozen.tickets.length&&r.result&&Date.parse(r.at)<Date.parse(r.close)));
  const s=JSON.parse(x.A.T.samples().find(s=>s.name==='ng-mada.json').text);assert.match(s.bad,/展示タイムが読めませんでした（.+R）/);assert.ok(s.text.length>100);assert.deepEqual(x.A.T.status().errors,[]);
});
test('うまくいかないとき：断られたら休む。読んではいけない所には行かない。結果のページが読めなくても、翌朝の成績で片づく。控えは空なら送らない',async t=>{
  const a=make(t,{site:{down:403}});a.A.set(true);await a.go(60);assert.equal(a.S.seen.length,1);assert.ok(a.A.T.status().rest);
  const b=make(t,{site:{robots:'User-agent: *\nDisallow: /od2/'}});b.A.set(true);await b.go(20);assert.equal(b.S.seen.length,1);assert.match(b.A.T.status().errors[0].text,/機械で読まないように/);
  // 電波が切れただけなら、読めない日とは数えない。つながれば、続きから集めて学び始める
  {let off=true;const S=site(W),e=make(t,{});const h=createFune({home:tmp(t),now:S.now,fetchImpl:async u=>{if(off)throw Object.assign(TypeError('fetch failed'),{cause:{code:'ENOTFOUND'}});return S.f(u)},sleep:async()=>{},days:8});void e;h.set(true);for(let i=0;i<80;i++){await h.tick();S.step(30)}assert.match(h.summary().fetch.trouble[0],/サイトにつながりません。\d\d:\d\dに、もう一度試します/);assert.equal(h.T.status().rest,null);off=false;for(let i=0;i<40;i++){await h.tick();S.step(30)}assert.ok(h.sys.tane.races>=250);assert.deepEqual(h.T.status().errors,[])}
  // 直前情報と結果のページだけ禁止：番組表だけで予想し、結果は翌朝の成績で入る
  const c=make(t,{site:{robots:'User-agent: *\nDisallow: /owpc/pc/race/'}});c.A.set(true);await c.go(14);c.S.at('2026-12-28T22:00:00Z');await c.go(2*60*24);const V=[...c.A.sys.races.values()].filter(r=>r.date==='2026-12-29');assert.equal(V.length,12);assert.ok(V.every(r=>r.result?.kind==='normal'&&r.riders.every(q=>q.ex==null)));assert.ok(!c.S.seen.some(q=>/owpc\/pc\/race/.test(q.url)));
  const up=[],d=make(t,{send:async n=>{up.push(n);return {ok:true}}});await d.A.backup(true);assert.deepEqual(up,[]);d.A.set(true);await d.go(14);await d.A.backup(true);assert.deepEqual(up,d.A.sys.blank?[]:['keirin-v5_fune.json']);
});
test('8つの進め方・案・原因さがしの部品が、競艇にもそろっている。競輪・オートの初めの値は変わらない',()=>{
  const S=new FuneSystem(funeState(T0),{now:()=>T0});assert.equal(S.rate,.75);assert.equal(S.pol.areAll,true);const m=modelMoves(S.cfg),p=policyMoves(S.pol);assert.ok(m.length>80&&new Set(m.map(x=>x.id)).size===m.length);assert.ok(p.length>=5&&!p.some(x=>/^(typeQ|typeWin|minN)/.test(x.id)),'レースを選ぶ所は朝に決めるので、見送りを増やす案は作らない');assert.ok(m.every(x=>withDefaults(x.value).sport==='fune'));
  assert.ok(FUNE.every(k=>RELATED[k]&&m.some(x=>RELATED[k].test(x.id))),'どの原因にも、試す案がある');assert.equal(new System(emptyState(T0),{now:()=>T0}).pol.areAll,undefined);assert.equal(defaultsOf({sport:'fune'}).sport,'fune');
});
test('7.1.5：保存済み公式成績だけで未照合を追記し、通信や重複記録を起こさない',async t=>{
 const {createKako}=await import('../fune/manabi.mjs');
 const x=make(t),{A,S}=x;A.set(true);await x.go(15);S.at('2026-12-28T22:00:00Z');await x.go(3);
 const day='2026-12-29',R=()=>[...A.sys.races.values()].filter(r=>r.date===day);assert.equal(R().length,12);
 const before=A.sys.state.events.length,original=A.sys.state.events.slice(),kako=createKako(path.join(x.home,'fune'));
 kako.put('K',day,textOf(W.zip('K',day)));S.at('2026-12-29T13:45:00Z');
 A.T._st().count={day,n:CFG.dailyMax};const n=S.seen.length;await A.tick();
 assert.ok(R().every(r=>r.result?.kind==='normal'));assert.equal(S.seen.length,n);
 assert.deepEqual(A.sys.state.events.slice(0,before),original);const after=A.sys.state.events.length;assert.ok(after>before);
 await A.tick();assert.equal(A.sys.state.events.length,after);assert.equal(A.sys.integrity.ok,true);
});
test('7.1.7：競艇・競馬共通の結果受取りは、着順と違う払戻の組を確定しない',()=>{
 const race={close:'2026-12-20T03:00:00Z',at:'2026-12-20T02:00:00Z',frozen:{},riders:[1,2,3,4,5,6].map(n=>({n}))},res={state:'確定',k:'1-2-4',pay:900,finish:[{n:1,rank:1},{n:2,rank:2},{n:3,rank:3}]};
 assert.equal(resultOf(race,res,'2026-12-20T03:15:00Z').kind,'excluded');
 const ok=resultOf(race,{...res,k:'1-2-3',pays:[['W:1-4',200]]},'2026-12-20T03:15:00Z');assert.equal(ok.kind,'normal');assert.equal(ok.pays,undefined);
});
