// 過去のレースで腕試し（7.0.0：方式と区分の判別で、全部のレースを予想していたら。fune/renshuHou.mjs）と、別の働き手（fune/hataraki.mjs）の試験。データはすべて作り物
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync,spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {funeWorld} from './fune-world.mjs';
import {createKako,FUNE_X} from '../fune/manabi.mjs';
import {createFan} from '../fune/kibetsu.mjs';
import {FuneSystem,funeState,studyRace} from '../fune/hontai.mjs';
import {parseB,parseK,resultK} from '../fune/yomi.mjs';
import {renshu,REN} from '../fune/renshu.mjs';
import {tatamu,hodoku,playHou,tallyHou,kurabe,erabuAnH,plansHou,RENH} from '../fune/renshuHou.mjs';
import {createHataraku} from '../fune/yobu.mjs';
import {createFune} from '../fune/index.mjs';
import {back} from '../fune/toru.mjs';
import {newBrain,learnOne} from '../core/brain.mjs';
import {erabu} from '../core/hou.mjs';
import {seisan} from '../core/houshiki.mjs';
import {canonical} from '../core/sha256.mjs';
import {Techo} from '../fune/techo.mjs';
import {withPolicyDefaults} from '../core/policy.mjs';
const T0='2026-12-28T00:00:00Z',tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-renh-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},DAYS=n=>Array.from({length:n},(_,i)=>back('2026-12-28',n-i)),fill=(dir,W,days)=>{const K=createKako(dir);for(const d of days){K.put('B',d,W.B(d));K.put('K',d,W.K(d))}return K};
const S=()=>new FuneSystem(funeState(T0),{now:()=>T0});
test('腕試し：全部のレースを、本当の払戻で数える。見込みの合計は、当たりの数に近い。先の結果は、前の日の予想に1つも混ざらない。払戻が3連複しか無い成績では、答えを出さずに待つ',async t=>{
  const W=funeWorld({seed:31,places:[2,12,24],people:200,shiki:true}),days=DAYS(14),s=S(),go=(kako,o={})=>renshu({kako,days,cfg:s.cfg,pol:s.pol,now:()=>T0,warm:4,min:100,breath:async()=>{},...o}),x=await go(fill(tmp(t),W,days));
  assert.equal(x.hou,true);assert.equal(x.rev,REN.rev);assert.equal(x.days,10);assert.equal(x.n,360,'10日×36レース。見送りは無い');assert.equal(x.now.n,360);assert.ok(x.now.pts>=360&&x.now.pts<=3*360);assert.equal(x.now.stake,100*x.now.pts);assert.ok(Math.abs(x.now.rate-x.now.back/x.now.pts)<.06);
  const sd=Math.sqrt(x.now.hope*(1-x.now.hope/360));assert.ok(Math.abs(x.now.hit-x.now.hope)<3.5*sd,'見込み '+x.now.hope+' 当たり '+x.now.hit);for(const G of [x.byHou,x.byType,x.byStar]){assert.equal(G.reduce((a,g)=>a+g.n,0),360);assert.equal(G.reduce((a,g)=>a+g.back,0),x.now.back)}assert.equal(x.kubun.n,x.kubun.c.flat().reduce((a,b)=>a+b,0));assert.equal(x.awase.reduce((a,b)=>a+b.hit,0),x.now.hit);assert.equal(x.halves[0].back+x.halves[1].back,x.now.back);assert.ok(x.plans.length>=10&&x.plans.every(p=>!/[a-zA-Z]/.test(p.change)&&p.n>=324),'案も、同じレースで比べる');
  // 最後の日の結果だけを別のものに変えても、それより前の日の数字は変わらない
  const bad=days.at(-1),z=fill(tmp(t),W,days);z.put('K',bad,W.K(back(bad,20)).replaceAll(back(bad,20).slice(5,7),bad.slice(5,7)));assert.equal((await go(z)).halves[0].back,x.halves[0].back);
  const old=funeWorld({seed:31,places:[2,12,24],people:200}),q=await go(fill(tmp(t),{B:d=>old.B(d),K:d=>old.K(d).replace(/^        (単勝|複勝|２連単|３連単).*$/gm,'')},days));assert.equal(q.few,true);assert.equal(q.n,0);assert.equal(q.of,360);
});
test('腕試しの部品：数の並びに縮めた判別の表は、もとの表と同じ答えを出す。返還は、買ったお金が戻るだけで、当たりに数えない',()=>{
  const W=funeWorld({seed:12,places:[2,12],people:120,shiki:true}),s=S(),B=newBrain({cfg:s.cfg,pol:s.pol}),T=new Techo(),L=[];for(const d of DAYS(4)){const K=parseK(W.K(d),d),C=parseB(W.B(d),d);for(const p of C.places)for(const race of p.races){const k=K.places.find(q=>q.code===p.code).races.find(q=>q.no===race.no),r=studyRace({day:d,venue:p.venue,race,k,res:resultK(k),techo:T});learnOne(B,r,false);const h=B.derived.get(r.id);L.push({day:d,H:h.lite.hou,res:h.lite.result,star:h.stars})}T.add(K,C)}
  assert.equal(L.length,96);let two=0;for(const pol of [s.pol,{...s.pol,houA:.3},{...s.pol,houA:2,ptsCap:2}]){const A=playHou([{day:'a',list:L.map(x=>tatamu(x.H,x.res,x.star,12))}],pol);assert.equal(A.length,96);L.forEach((x,i)=>{const D=erabu(x.H,pol),q=seisan(x.res,D.tickets),a=A[i];assert.deepEqual([a.h,a.n,a.back,a.hit,a.type,a.s],[D.h,D.tickets.length,q.back,q.hit,x.H.kubun.type,x.star]);assert.ok(Math.abs(a.P-D.P)<1e-5);two+=a.n>1?1:0});
    // ふだんは、方式ごとに6組までに縮める（本物の4,708レースで、本番と同じ答えが99.8％以上）
    const Z=new Map(playHou([{day:'a',list:L.map(x=>tatamu(x.H,x.res,x.star))}],pol).map(a=>[a.k,a]));assert.ok(L.filter((x,i)=>{const a=Z.get(i),D=erabu(x.H,pol);return a&&a.h===D.h&&a.n===D.tickets.length}).length>=86)}assert.ok(two>0);
  const h=L[0].H,k=h.list[0].k[0],a=hodoku(tatamu(h,{kind:'normal',k:'9-9-9',pay:900,pays:[['F:9',100]],refund:[+k.slice(2)]}));assert.equal(a.list[0].pay[0],100,'返還');assert.equal(hodoku(tatamu(h,{kind:'normal',k:'9-9-9',pay:900,finish:[]})).list[0].pay[0],-1,'払戻が分からない方式');
});
test('案の選び方：当たりを減らさずに戻りが増える案か、戻りを減らさずに当たりが増える案だけ。前半と後半で向きがちがう案・はっきりしない案は使わない。同じ案は1つ',()=>{
  const now={n:1000,hit:660,up:470,rate:94},row=o=>({id:'x',n:1000,hit:660,up:470,rate:96,z:4,zh:0,halves:[{diff:1,dh:1},{diff:2,dh:1}],...o}),pick=(...L)=>erabuAnH(L.map(row),now)?.id||null;
  assert.equal(pick({id:'a'}),'a');assert.equal(pick({z:2}),null,'はっきりしない');assert.equal(pick({halves:[{diff:-1,dh:1},{diff:5,dh:1}]}),null,'片方だけ良い');assert.equal(pick({hit:600}),null,'当たりが減る');assert.equal(pick({up:400}),null,'増える回数が減る');assert.equal(pick({id:'b',rate:93.9,z:0,zh:4}),'b','戻りはほぼ同じで、当たりが増える');assert.equal(pick({rate:93,z:0,zh:9}),null,'戻りが減る');assert.equal(pick({id:'a',z:4},{id:'c',z:6}),'c');
  const M=plansHou({},'fune'),P=withPolicyDefaults({});assert.ok(M.length>=15);assert.equal(new Set(M.map(m=>canonical(m.value))).size,M.length);assert.ok(M.every(m=>canonical(m.value)!==canonical(P)&&!/[a-zA-Z]/.test(m.change)));
  const mk=(d,L)=>L.map(([hit,b],k)=>({day:d,k,n:1,back:b,hit:!!hit,up:b>100,P:.5,E:80})),A=[...mk('a',[[1,150],[0,0]]),...mk('b',[[1,150],[0,0]])],C=[...mk('a',[[1,150],[1,160]]),...mk('b',[[1,150],[0,0]])],v=kurabe(A,C);assert.equal(v.diff,40);assert.equal(v.dh,25);assert.equal(tallyHou(A).rate,75);assert.deepEqual([tallyHou([]).n,tallyHou([]).se],[0,null]);assert.ok(RENH.keep<1);
});
test('別の働き手：サーバーの外で計算しても、同じ答え。親がいない・競技の名前がちがうときは、何もしない',async t=>{
  const home=tmp(t),dir=path.join(home,'fune'),W=funeWorld({seed:9,places:[2,12],shiki:true}),K=createKako(dir),days=Array.from({length:9},(_,i)=>back('2026-12-28',9-i));for(const d of days){K.put('B',d,W.B(d));K.put('K',d,W.K(d))}K.fan=createFan(dir);
  const s=new FuneSystem(funeState(T0),{now:()=>T0}),a={id:'t',days,cfg:s.cfg,pol:s.pol,at:T0,warm:3,min:40,yasumi:0},P=fileURLToPath(new URL('../fune/hataraki.mjs',import.meta.url));fs.writeFileSync(path.join(dir,'shigoto.json'),JSON.stringify(a));
  const r=spawnSync(process.execPath,['--optimize-for-size','--max-semi-space-size=2',P,home,'fune'],{encoding:'utf8',timeout:120e3});assert.equal(r.status,0,r.stderr);const out=JSON.parse(fs.readFileSync(path.join(dir,'shigoto-ato.json'),'utf8')).out,x=await renshu({id:'t',kako:K,days,cfg:s.cfg,pol:s.pol,now:()=>T0,warm:3,min:40,X:FUNE_X,breath:async()=>{}});assert.equal(JSON.stringify(out),JSON.stringify(x));assert.ok(out.now.n>0&&out.tane.races>100);
  assert.equal(spawnSync(process.execPath,[P,home,'keirin']).status,2);assert.equal(spawnSync(process.execPath,[P,tmp(t),'fune']).status,2);
  // サーバーからの呼び方：1度に1つだけ・進み具合が届く・答えのファイルは消す・止められたら、そう伝えて、次は呼べる
  const H=createHataraku({home,root:fileURLToPath(new URL('..',import.meta.url)),spawn}),f=H.of('fune'),g=H.of('keiba'),said=[];assert.equal(f.busy,false);const p=f(a,x=>said.push(x));assert.deepEqual([f.busy,g.busy],[true,true]);await assert.rejects(g(a),/ほかの計算をしています/);assert.equal(JSON.stringify(await p),JSON.stringify(x));assert.ok(said.length&&said[0].of===days.length);assert.ok(!f.busy&&!fs.existsSync(path.join(dir,'shigoto.json'))&&!fs.existsSync(path.join(dir,'shigoto-ato.json')));
  const q=f(a);setTimeout(()=>H.stop(),150);await assert.rejects(q,/スマホに止められました/);assert.equal(f.busy,false);await assert.rejects(H.of('keirin')(a),/ENOENT|計算できませんでした/);assert.equal(f.busy,false);
  // 競艇の本体から：続けて2回止められたら、次は新しい130日分だけで行う。直ったら元に戻す
  const log=[],calls=[],hataraku=Object.defineProperty(async b=>{calls.push([b.days.length,b.warm]);if(calls.length<=2)throw Error('計算の途中で、スマホに止められました');return JSON.parse(JSON.stringify(await renshu({...b,kako:K,min:b.min??undefined,now:()=>b.at,X:FUNE_X,breath:async()=>{}})))},'busy',{get:()=>false});let clock=T0;
  const A=createFune({home,now:()=>clock,days:3,log:x=>log.push(String(x)),ren:{warm:3,min:40,breath:async()=>{}},hataraku});await A.rec.study(days);for(let i=0;i<3;i++){await A.renshu();clock=new Date(Date.parse(clock)+13*36e5).toISOString()}
  assert.equal(calls.length,3);assert.deepEqual(calls.map(c=>c[0]),[9,9,9],'130日より少なければ、同じ');assert.ok(log.filter(l=>/スマホに止められました/.test(l)).length===2&&A.sys.againEv,'3回目で学び直せた');assert.ok(A.techo.of(W.P[3].code,1).n>=1,'手帳も、働き手の答えから戻す');
});
