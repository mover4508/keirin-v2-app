// 過去のレースで腕試し（6.54.0、fune/renshu.mjs）の試験。データはすべて作り物（test/fune-world.mjs）
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {funeWorld} from './fune-world.mjs';
import {renshu,plans,play,tally,versus,REN} from '../fune/renshu.mjs';
import {createKako,createTechoFile} from '../fune/manabi.mjs';
import {createFune,unpackFune} from '../fune/index.mjs';
import {FuneSystem,funeState} from '../fune/hontai.mjs';
import {parseK} from '../fune/yomi.mjs';
import {payOf} from '../core/system.mjs';
import {useKako} from '../core/loop.mjs';
import {canonical} from '../core/sha256.mjs';
import {TANE,plant} from '../core/tane.mjs';
import {rng} from '../core/explore.mjs';
import {look,newBrain} from '../core/brain.mjs';
import {coursesOf,studyRace,toRace} from '../fune/hontai.mjs';
import {FuneStat,ITEMS,table} from '../fune/enjin.mjs';
import {FUNE_X} from '../fune/manabi.mjs';
import {parseB,parseInfo,resultK} from '../fune/yomi.mjs';

const T0='2026-12-28T00:00:00Z',tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-ren-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},W=funeWorld({seed:31,places:[2,12,24]}),back=(d,n)=>new Date(Date.parse(d)-n*864e5).toISOString().slice(0,10),DAYS=Array.from({length:14},(_,i)=>back('2026-12-28',14-i));
const fill=(dir,days=DAYS,change=(k,d,x)=>x)=>{const K=createKako(dir);for(const d of days){K.put('B',d,change('B',d,W.B(d)));K.put('K',d,change('K',d,W.K(d)))}return K},S=()=>new FuneSystem(funeState(T0),{now:()=>T0}),go=(kako,o={})=>{const s=S();return renshu({kako,days:DAYS,cfg:s.cfg,pol:s.pol,now:()=>T0,warm:4,min:100,breath:async()=>{},...o})};

test('腕試し：本当の払戻で数え、来やすさごとの見込みの合計は、当たりの数に近い。先の結果は、前の日の予想に1つも混ざらない',async t=>{
  const x=await go(fill(tmp(t)));assert.equal(x.days,10);assert.equal(x.all,14);assert.equal(x.from,DAYS[4]);assert.equal(x.n,360,'10日×36レース。初めの4日は学ぶだけ');assert.equal(x.now.n,120,'荒れそうな3分の1');
  assert.ok(x.now.pts>=x.now.n&&x.now.pts<=3*x.now.n);assert.equal(x.now.stake,100*x.now.pts);assert.ok(Math.abs(x.now.rate-x.now.back/x.now.pts)<.06);assert.equal(x.halves[0].back+x.halves[1].back,x.now.back);
  assert.equal(x.bands.reduce((a,b)=>a+b.hit,0),x.n,'どのレースも、来た組は1つ');assert.ok(Math.abs(x.bands.reduce((a,b)=>a+b.hope,0)-x.n)<1);assert.ok(x.loss.own>0&&x.loss.odds>0);
  // 最後の日の結果だけを別のものに変えても、それより前の日の数字は変わらない
  const L=[];for(const days of [DAYS.slice(0,-1),DAYS])L.push(await go(fill(tmp(t),days),{days}));assert.equal(L[0].days,9);
  const swap=fill(tmp(t),DAYS,(k,d,v)=>v),bad=DAYS.at(-1);swap.put('K',bad,W.K(back(bad,20)).replaceAll(back(bad,20).slice(5,7),bad.slice(5,7)));const z=await go(swap,{days:DAYS});assert.ok(z.days>=9);assert.equal(z.halves[0].back,L[1].halves[0].back);
});
test('腕試し：点数に天井は無い・同じ案は1つ。返還は、使ったお金が戻る。差は、日ごとのばらつきと比べる',()=>{
  const P=S().pol,M=plans(P);assert.ok(M.length>=12);assert.ok(M.every(m=>m.value.noOdds&&m.value.areAll)&&M.some(m=>m.value.ptsCap===4)&&M.some(m=>m.value.ptsCap===1));assert.equal(new Set(M.map(m=>canonical(m.value))).size,M.length);assert.ok(M.every(m=>canonical(m.value)!==canonical(P)));assert.ok(M.every(m=>!/[a-zA-Z]/.test(m.change)),'日本語だけ');
  const keys=['1-2-3','1-2-4','1-2-5','2-3-4'],lite=(k,pay,q=[.6,.2,.08,.05],more={})=>({keys,odds:[1,1,1,1],q,free:true,result:{kind:'normal',k,pay,...more}}),D=[{day:'a',list:[{q0:[.6,.2,.08,.05],lite:lite('1-2-5',2000)},{q0:[.9,.05,.02,.01],lite:lite('1-2-3',150)}]}];
  const L=play(D,P,{share:.5});assert.equal(L.length,1);assert.equal(L[0].back,2000);assert.equal(L[0].hit,true);const T=tally(L);assert.equal(T.pts,2);assert.equal(T.rate,1000);assert.equal(T.hit,1);
  const F=play([{day:'a',list:[{q0:[.6,.2,.08,.05],lite:lite('1-2-3',300,undefined,{refund:[5]})}]}],P,{share:1});assert.equal(F[0].hit,false);assert.equal(F[0].back,payOf({kind:'normal',k:'1-2-3',pay:300,refund:[5]},[{k:'1-2-5'},{k:'2-3-4'}]).back);
  const a=[...Array(10)].map((_,i)=>({day:'d'+i,n:1,back:80+i})),b=a.map(x=>({...x,back:x.back+50+(x.back%2?6:-6)}));assert.equal(versus(a,a).z,0);assert.equal(versus(a,b).diff,50);assert.ok(versus(a,b).z>5);assert.equal(versus(a,[]).z,0);
});
test('差の確かさ（6.66.0）：外れた数点を減らしただけの案を「はっきり良い」と言わない。当たりの差がたくさんある案は、前と同じく見分ける',()=>{
  // 40日×10レース。1レース1点、当たる見込み8％・当たれば1,100円。初めの12日には、外れた2点目（見込み5％）が1つずつ付いている
  const r=rng(11),A=[...Array(400)].map((_,i)=>{const hit=r()<.08,two=i%10===3&&i<120;return {day:'d'+String(Math.floor(i/10)).padStart(2,'0'),k:i%10,n:two?2:1,back:hit?1100:0,hit,p:two?.13:.08,uma:two?143:88}});
  const B=A.map(x=>x.n===2?{...x,n:1,p:.08,uma:88}:x),sute=x=>x.map(({k,...o})=>o),v=versus(A,B);assert.ok(v.diff>0);assert.ok(versus(sute(A),sute(B)).z>2.5,'日ごとのばらつきだけで見ると、確かに見える '+JSON.stringify(versus(sute(A),sute(B))));assert.ok(v.z>0&&v.z<1.5,JSON.stringify(v));assert.equal(versus(B,A).diff,-v.diff);assert.ok(Math.abs(versus(B,A).z+v.z)<.02);
  // ほんとうに当たりが3倍の案：当たりの数がそろえば、はっきり良いと出る
  const C=A.map(x=>{const hit=x.hit||r()<.17;return {...x,p:.25,uma:275,hit,back:hit?1100:0}});assert.ok(versus(A,C).z>3,JSON.stringify(versus(A,C)));
});
test('腕試し：手のあいた時に自動で行い、7日に1回。起動し直しても残る。はっきり良い買い方だけを使い始め、同じ種類の確かめが終わるまで次は使わない',async t=>{
  const home=tmp(t),dir=path.join(home,'fune');let clock=T0;fill(dir);const mk=()=>createFune({home,now:()=>clock,days:3,ren:{warm:4,min:100,breath:async()=>{}}}),A=mk();assert.equal(await A.renshu(),null,'まだ学び始めていない');assert.equal(A.summary().renshu,null);
  await A.rec.study(DAYS);const race=(await import('../fune/yomi.mjs')).parseB(W.B('2026-12-28'),'2026-12-28').places[0];await A.sys.yosou({day:'2026-12-28',venue:race.venue,race:race.races.at(-1),techo:null});A.save();
  const x=await A.renshu();assert.equal(x.now.n,120);const V=A.summary().renshu;assert.equal(V.now.n,120);assert.ok(V.plans.length<=6&&V.tried>=12);assert.equal(await A.renshu(),null,'続けては行わない');
  clock='2026-12-30T00:00:00Z';assert.equal(await A.renshu(),null);const B=mk();assert.equal(B.summary().renshu.at,T0,'起動し直しても残る');assert.equal(B.sys.verify().ok,true);clock='2027-01-04T01:00:00Z';assert.ok(await B.renshu(),'7日たったら、もう一度');
  // 控えに入る
  const sent=[],C=createFune({home,now:()=>clock,days:3,send:async(n,x)=>{sent.push(unpackFune(JSON.parse(x)));return {ok:true}}});await C.backup(true);assert.equal(sent[0].腕試し.now.n,B.summary().renshu.now.n);
  // 採用：記録に残り、同じ種類は1つずつ
  const s=B.sys,g=plans(s.pol).find(p=>p.id==='ownAna.15'),e=useKako(s,g.value,g.change,{n:1260,base:.7,cand:.9,z:3.4});assert.equal(e.adopt,true);assert.match(e.text,/^まず使い始めた：.*過去の1,260レースの本当の払戻で、回収率 70％→90％/);assert.equal(s.pol.ownAna,15);assert.equal(s.pol.ptsCap<=3,true);assert.equal(s.integrity.ok,true);assert.equal(useKako(s,g.value,g.change,{n:9,base:.7,cand:.9,z:4}),null);
  const h=plans(s.pol).find(p=>p.id==='ptsCap.1');assert.equal(useKako(s,h.value,h.change,{n:1260,base:.7,cand:.9,z:3.4}),null,'新しい結果で確かめるまで、次は使わない');assert.ok(s.state.loop.post.at(-1).first);
});
test('過去の成績の置き場所：130日分まで残し、日付の一覧を返す',t=>{
  const K=createKako(tmp(t));for(const d of ['2026-08-01','2026-08-25','2026-12-27'])K.put('K',d,'a');K.put('B','2026-12-27','b');K.clean('2026-12-28');assert.deepEqual(K.list('K'),['2026-08-25','2026-12-27']);assert.deepEqual(K.list('B'),['2026-12-27']);void parseK;void createTechoFile;assert.equal(REN.cap,54);
});
// 6.56.0
test('進入コース：スタート展示で並びが変わったら、枠番ではなくコースで見る。学ぶときは成績の並び。変わる世界では、外れが減る',async t=>{
  const R=[1,2,3,4,5,6].map(n=>({n}));assert.equal(coursesOf(R,{1:1,2:2,3:3,4:4,5:5,6:6}),null,'枠番のとおり');assert.equal(coursesOf(R,{1:1,2:2,3:3,4:4,5:5}),null,'そろっていない');assert.equal(coursesOf(R,{1:1,2:2,3:2,4:4,5:5,6:6}),null,'同じ数が2つ');assert.ok(coursesOf(R,{1:2,2:3,3:4,4:5,5:6,6:1}));
  const V=funeWorld({seed:44,places:[2,12,24],people:300,ugoku:.5}),D=DAYS,K=fill(tmp(t),[]);for(const d of D){K.put('B',d,V.B(d));K.put('K',d,V.K(d))}
  const d=D.at(-1),x=V.day(d).flatMap(p=>p.races.map(r=>({p,r}))).find(o=>o.r.L.some(b=>b.co!==b.n)&&!o.r.off),race=parseB(V.B(d),d).places.find(p=>p.code===x.p.code).races[x.r.no-1],info=parseInfo(V.info(d,x.p.code,x.r.no)),r=toRace({day:d,venue:x.p.venue,race,techo:null,info,at:T0});assert.deepEqual(r.riders.map(b=>b.co),x.r.L.map(b=>b.co),'展示の並びを読む');
  const k=parseK(V.K(d),d).places.find(p=>p.code===x.p.code).races.find(q=>q.no===x.r.no),s=studyRace({day:d,venue:x.p.venue,race,k,res:resultK(k),techo:null});if(s)assert.deepEqual(s.riders.map(b=>b.co),x.r.L.map(b=>b.co));
  const X=table(r),moved=r.riders.findIndex(b=>b.co<b.n),c=r.riders[moved];assert.equal(X[moved][ITEMS.indexOf('内へ動いた')],c.n-c.co);if(c.co>1)assert.equal(X[moved][ITEMS.indexOf(c.co+'枠')],1);const y=new FuneSystem(funeState(T0),{now:()=>T0});assert.deepEqual(y.view({...r,frozen:null}).co,[...x.r.L].sort((a,b)=>a.co-b.co).map(b=>b.n));
  const no=f=>o=>{const r=f(o);if(r?.riders.some(b=>b.co)){r.moved=true;r.riders=r.riders.map(({co,...b})=>b)}return r},a=await go(K,{X:{...FUNE_X,studyRace:no(FUNE_X.studyRace),marks:{進入が変わったレース:r=>r.moved}}}),b=await go(K),q='進入が変わったレース';assert.equal(a.parts[q].n,b.parts[q].n);assert.ok(b.parts[q].n>100&&b.parts[q].own<a.parts[q].own-.02,a.parts[q].own+' '+b.parts[q].own);assert.ok(b.loss.own<a.loss.own);
  // 前の版（24項目）で学んだ数値を、続けて使える
  const o=new FuneStat({lam:1}),w=[...o.mu];o.mu=o.mu.slice(0,24).map((v,i)=>v+i);o.P=o.P.slice(0,24).map(p=>p.slice(0,24));o.grow();assert.equal(o.mu.length,ITEMS.length);assert.equal(o.mu[5],w[5]+5);assert.equal(o.mu[24],0);assert.ok(o.P.every(p=>p.length===ITEMS.length)&&o.P[24][24]>0);
});
test('学び直し：腕試しのあと、全部のレースで学び終えた数値に入れ替える。買い目と結果の記録も、これまでの分析も残り、同じレースを2回は学ばない。起動し直し・控えからの戻しでも同じ',async t=>{
  const home=tmp(t),dir=path.join(home,'fune');let clock='2026-12-27T00:00:00Z';fill(dir,DAYS.slice(0,-1));const ren={warm:4,min:100,breath:async()=>{}},mk=(h=home,o={})=>createFune({home:h,now:()=>clock,days:3,ren,...o}),A=mk();await A.rec.study(DAYS.slice(0,-1));const first=A.sys.taneEv.id;
  const D='2026-12-27',P=parseB(W.B(D),D).places;for(const p of P)for(const no of [1,6,11])await A.rec.yosou({day:D,venue:p.venue,race:p.races.find(r=>r.no===no),techo:null});assert.equal(A.sys.races.size,9);const frozen=JSON.stringify([...A.sys.races.values()].map(r=>r.frozen));
  // 次の日：昨日の成績が入り、腕試しと学び直し
  clock=T0;const K=createKako(dir);K.put('B',D,W.B(D));K.put('K',D,W.K(D));await A.rec.seiseki(parseK(W.K(D),D));assert.ok([...A.sys.races.values()].every(r=>r.result));const B2=parseB(W.B('2026-12-28'),'2026-12-28').places[1];await A.rec.yosou({day:'2026-12-28',venue:B2.venue,race:B2.races[7]});
  const q=a=>Array.from(look(a.sys.brain,toRace({day:'2026-12-28',venue:B2.venue,race:B2.races[2],techo:a.techo,at:clock})).q,v=>+v.toPrecision(9));
  const lossN=A.sys.brain.loss.length,was=q(A);assert.equal(lossN,9);const x=await A.renshu();assert.equal(x.now.n>0,true);const T=A.sys.tane;assert.notEqual(T.id,first);assert.equal(T.until,D);assert.ok(T.races>450);assert.equal(A.sys.againEv.id,T.id);assert.equal(A.sys.taneEv.id,first);assert.equal(JSON.stringify([...A.sys.races.values()].filter(r=>r.date===D).map(r=>r.frozen)),frozen,'買い目の記録は変わらない');assert.equal(A.sys.verify().ok,true);
  assert.equal(A.sys.brain.derived.size,10,'前のレースの分析は残る');assert.equal(A.sys.brain.loss.length,lossN);const s=A.summary();assert.equal(s.stats.live.n,9);assert.equal(s.renshu.again,true);assert.equal(s.renshu.until,D);assert.ok(s.races.length>=9);
  // その日までのレースは、もう数値に入っているので、2回は学ばない＝新しい数値だけから始めたときと同じ
  assert.notDeepEqual(q(A),was);{const Z=A.sys.brain,N=newBrain({cfg:A.sys.cfg,pol:A.sys.pol,start:b=>plant(b,T)});assert.deepEqual([...N.mem.stats[0].mu],[...Z.mem.stats[0].mu]);assert.deepEqual(N.meta,Z.meta);assert.equal(N.hist.are.all.length,Z.hist.are.all.length-1,'まだ結果の無い1レースの分だけ多い')}
  const files=()=>fs.readdirSync(dir).filter(f=>/^tane/.test(f)).length,B=mk();assert.deepEqual(q(B),q(A));assert.equal(files(),2);
  // 控えから、まっさらなスマホへ
  const C=mk(tmp(t));C.import(JSON.parse(A.exportText()));assert.equal(C.sys.tane.id,T.id);assert.equal(C.sys.brain.derived.size,10);assert.deepEqual(q({sys:C.sys,techo:A.techo}),q(A),'手帳は控えに入れず、取り直す');assert.equal(C.sys.brain.loss.length,lossN);assert.deepEqual(C.sys.brain.loss,A.sys.brain.loss);
  // 数値のファイルが無くなっても動き、次の腕試しで直る
  fs.rmSync(path.join(dir,'tane-'+T.id+'.json'));TANE.delete(T.id);const E=mk();assert.equal(E.sys.tane.id,first,'前の数値で動く');assert.equal(E.sys.races.size,10);clock='2026-12-28T07:00:00Z';assert.ok(await E.renshu());assert.equal(E.sys.tane.until,D);assert.equal(files(),2,'使わない数値のファイルは片づける');
  // 学ぶ材料の控え：30日に1回。戻すと、取りに行かずに学べる
  const sent=[],F=mk(home,{send:async(n,x)=>{sent.push([n,x]);return {ok:true}}});assert.ok(await F.zairyo());assert.equal(sent[0][0],'keirin-v5_fune_zairyo.json');assert.equal(await F.zairyo(),null);{const k=createKako(path.join(home,'fune')),a=k.get('K',DAYS[0]),more=Array.from({length:9},(_,i)=>'2026-01-0'+(i+1));for(const d of more)k.put('K',d,a);const c0=clock;clock=new Date(Date.parse(clock)+25*36e5).toISOString();assert.ok(await F.zairyo(),'日数が大きく増えたら、30日を待たない（6.60.0）');assert.equal(sent.length,2);clock=c0;for(const d of more)fs.rmSync(path.join(home,'fune','kako','K'+d+'.br'))}clock='2027-02-01T00:00:00Z';assert.ok(await mk(home,{send:async()=>({ok:true})}).zairyo());const G=mk(tmp(t));assert.equal(G.import(JSON.parse(sent[0][1])),14);assert.equal(await G.rec.study(DAYS),true);assert.throws(()=>G.import({format:'keirin-zairyo',sport:'keiba',K:{}}),/材料ではありません/);
});
