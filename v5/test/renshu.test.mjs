// 過去のレースで腕試し（6.54.0、fune/renshu.mjs）の試験。データはすべて作り物（test/fune-world.mjs）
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
test('腕試し：案は3点まで・同じ案は1つ。返還は、使ったお金が戻る。差は、日ごとのばらつきと比べる',()=>{
  const P=S().pol,M=plans(P);assert.ok(M.length>=12);assert.ok(M.every(m=>m.value.ptsCap<=3&&m.value.noOdds&&m.value.areAll));assert.equal(new Set(M.map(m=>canonical(m.value))).size,M.length);assert.ok(M.every(m=>canonical(m.value)!==canonical(P)));assert.ok(M.every(m=>!/[a-zA-Z]/.test(m.change)),'日本語だけ');
  const keys=['1-2-3','1-2-4','1-2-5','2-3-4'],lite=(k,pay,q=[.6,.2,.08,.05],more={})=>({keys,odds:[1,1,1,1],q,free:true,result:{kind:'normal',k,pay,...more}}),D=[{day:'a',list:[{q0:[.6,.2,.08,.05],lite:lite('1-2-5',2000)},{q0:[.9,.05,.02,.01],lite:lite('1-2-3',150)}]}];
  const L=play(D,P,{share:.5});assert.equal(L.length,1);assert.equal(L[0].back,2000);assert.equal(L[0].hit,true);const T=tally(L);assert.equal(T.pts,2);assert.equal(T.rate,1000);assert.equal(T.hit,1);
  const F=play([{day:'a',list:[{q0:[.6,.2,.08,.05],lite:lite('1-2-3',300,undefined,{refund:[5]})}]}],P,{share:1});assert.equal(F[0].hit,false);assert.equal(F[0].back,payOf({kind:'normal',k:'1-2-3',pay:300,refund:[5]},[{k:'1-2-5'},{k:'2-3-4'}]).back);
  const a=[...Array(10)].map((_,i)=>({day:'d'+i,n:1,back:80+i})),b=a.map(x=>({...x,back:x.back+50+(x.back%2?6:-6)}));assert.equal(versus(a,a).z,0);assert.equal(versus(a,b).diff,50);assert.ok(versus(a,b).z>5);assert.equal(versus(a,[]).z,0);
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
  const K=createKako(tmp(t));for(const d of ['2026-08-01','2026-08-25','2026-12-27'])K.put('K',d,'a');K.put('B','2026-12-27','b');K.clean('2026-12-28');assert.deepEqual(K.list('K'),['2026-08-25','2026-12-27']);assert.deepEqual(K.list('B'),['2026-12-27']);void parseK;void createTechoFile;assert.equal(REN.pts,3);
});
