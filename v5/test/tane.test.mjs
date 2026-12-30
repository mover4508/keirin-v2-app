// 6.52.0：はじめの学び（はじめて使う人が、作り手の記録で学んだ数値から始める）。名前や記録が混ざらないこと・前から使っている人は何も変わらないこと
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {System,emptyState} from '../core/system.mjs';
import {AutoSystem,autoState} from '../auto/hontai.mjs';
import {TANE,makeTane,plant,check} from '../core/tane.mjs';
import {newBrain,learnOne,sortRaces,lossSteps,forecast} from '../core/brain.mjs';
import {Taisen} from '../core/taisen.mjs';
import {createBackup} from '../backup.mjs';
import {createAuto} from '../auto/index.mjs';
import {loadTane,newest,sumOf,DIR} from '../tane.mjs';
import {world} from './world.mjs';
System.guard=true;
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),T0='2026-12-30T00:00:00Z',opt={now:()=>T0},W=world(170,{seed:31}),later=n=>W.slice(120,120+n);
const teacher=()=>{const B=newBrain();for(const r of sortRaces(W.slice(0,120)))learnOne(B,r,false);return B};
const put=(id,until,B=teacher())=>{const T=JSON.parse(JSON.stringify(makeTane(B,{id,races:120,until})));T.sum=sumOf(T);TANE.set(id,T);return T};
const add=(s,L)=>{s.append('import',{from:'試験',races:L});s.rebuild();return s},qs=s=>[...s.brain.derived.values()].map(d=>[...d.lite.q]);

test('公開するファイル：中身と指紋が合い、名前・レースごとの記録が入っていない。今の版の部品に、全部そのまま植えられる',()=>{
  TANE.clear();const n=loadTane();assert.ok(n>=2);assert.equal(n,fs.readdirSync(DIR).filter(f=>f.endsWith('.json')).length,'使えないファイルが無い');
  for(const T of TANE.values()){assert.deepEqual(check(T),[],T.id);assert.ok(T.races>=30);assert.ok(JSON.stringify(T).length<400e3);
    // 入っている言葉は、短い区分と場の名前だけ
    const words=new Set(JSON.stringify(T).match(/[\u3040-\u30ff\u4e00-\u9fff]+/g));assert.ok([...words].every(w=>w.length<=6),[...words].join())}
  for(const [sport,s] of [[null,new System(emptyState(T0),opt)],['auto',new AutoSystem(autoState(T0),opt)]]){const T=TANE.get(newest(sport)),B=plant(newBrain({cfg:s.cfg,pol:s.pol}),T);
    assert.deepEqual(B.planted.got,['mem','stats','meta','kiki','harai','minna','hist'],(sport||'競輪')+'：植えられない部品があれば、予想の作りが変わっている。scripts/tane.mjs で、新しい番号のファイルを足す')}
});
test('検査：名前・レースの番号・レースごとの項目が混ざっていれば、見つける',()=>{
  const T=put('試し','2026-01-01');assert.deepEqual(check(T,W.flatMap(r=>r.riders.map(x=>x.name))),[]);
  const bad=f=>{const x=structuredClone(T);f(x.parts);return check(x,['山田 太郎']).length};assert.ok(bad(p=>{p.mem.v.t.m.push(['山田 太郎',{h:1}])}));assert.ok(bad(p=>{p.mem.v.t.m.push(['2026-12-01|松山|3',{h:1}])}));assert.ok(bad(p=>{p.x={payout:1,pay:3}}));assert.ok(bad(p=>{p.x='あ'.repeat(60)}));
});
test('はじめての人だけが使う：記録が1つでもあれば使わない。使った人は、作り手の続きと同じ強さで始まる',()=>{
  put('A','2000-01-01');
  const old=add(new System(emptyState(T0),opt),W.slice(0,30)),q0=qs(old);assert.equal(old.begin('A'),false);old.rebuild();assert.deepEqual(qs(old),q0,'前から使っている人の予想は、1つも変わらない');assert.equal(old.tane,null);
  const s=new System(emptyState(T0),opt);assert.equal(s.begin('無い番号'),false);assert.equal(s.begin('A'),true);assert.equal(s.begin('A'),false,'2回は使わない');assert.equal(s.state.events.length,1);assert.deepEqual([s.tane.id,s.summary().tane.races],['A',120]);
  add(s,later(40));const B=teacher();B.tai=new Taisen(); // 対戦の成績は、選手の名前で覚えるので、渡さない
  for(const r of sortRaces(later(40)))learnOne(B,r);const L=[...B.derived.values()].slice(-40).map(d=>[...d.lite.q]);
  // 数を7けたに丸めるので、同点の組の順番が入れ替わることがある（エンジンの合意）。それでも、外れ具合は同じ
  let far=0;qs(s).forEach((q,i)=>q.forEach((p,k)=>{far=Math.max(far,Math.abs(p-L[i][k]))}));assert.ok(far<.02,'作り手の続きとの差 '+far);
  {const a=s.brain.loss.reduce((p,l)=>p+l.model,0)/40,b=B.loss.slice(-40).reduce((p,l)=>p+l.model,0)/40;assert.ok(Math.abs(a-b)<2e-3,a+' と '+b)}
  assert.equal(s.summary().learning.meta.races,40,'学んだレースは、この人の分だけを数える');assert.equal(s.summary().stats.live.n,0);assert.equal(s.verify().ok,true);
  // ゼロから始めるより、外れ具合が小さい
  const zero=add(new System(emptyState(T0),opt),later(40)),m=x=>x.brain.loss.reduce((a,l)=>a+l.model,0)/x.brain.loss.length;assert.ok(m(s)<m(zero),m(s)+' と '+m(zero));
});
test('同じ答え：控えから戻しても・途中の写しからでも・試算でも同じ。案も同じ所から始めて比べる。ファイルが無ければ、ゼロから動く',()=>{
  put('B','2000-01-01');const s=new System(emptyState(T0),opt);s.begin('B');add(s,later(50));
  const again=System.restore(JSON.parse(JSON.stringify(s.exportJSON())),opt);assert.deepEqual(qs(again),qs(s));
  const x=s.stash(undefined,0);assert.ok(x);const w=new System(JSON.parse(JSON.stringify(s.state)),{...opt,stash:{key:x.key,n:x.n,sum:x.sum(),brain:structuredClone(x.brain())}});assert.equal(w.woke,x.n);assert.deepEqual(qs(w),qs(s));
  const g=lossSteps(s.frozenRaces(),s.cfg,4,s.start);let r;while(!(r=g.next()).done);assert.ok(r.value.every((l,i)=>Math.abs(l.raw-s.brain.loss[i].raw)<1e-9),'何も変えない案は、今と同じ点');
  const O=s.outcome(s.pol);for(const [id,d] of s.brain.derived)if(O.has(id))assert.equal(O.get(id).tk,d.decision.tickets.map(t=>t.k).join(' '),'試算は本番と同じ買い目');
  // 予想の変数が変わって合わない部品は、そこだけ初めから学ぶ
  const B=plant(newBrain({cfg:{...s.cfg,stat:{...s.cfg.stat,lams:[2,20]}},pol:{...s.pol,ownAna:15}}),TANE.get('B'));assert.ok(!B.planted.got.includes('stats')&&!B.planted.got.includes('hist')&&B.planted.got.includes('meta'));assert.ok(forecast(B,later(1)[0]).every(p=>p>0));
  const T=TANE.get('B');TANE.delete('B');const none=System.restore(JSON.parse(JSON.stringify(s.exportJSON())),opt);assert.equal(none.tane,null);assert.equal(none.integrity.ok,true);assert.equal(none.races.size,50);TANE.set('B',{...T,sum:'ちがう'});assert.equal(System.restore(JSON.parse(JSON.stringify(s.exportJSON())),opt).tane,null,'中身が変わったファイルは使わない');
});
test('空の記録で、控えを上書きしない：はじめの学びの印だけなら、記録は空と見なす（競輪もオートも）。レースが入れば、控えを作る',async()=>{
  put('D','2000-01-01');const s=new System(emptyState(T0),opt),home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),sent=[];s.begin('D');assert.equal(s.blank,true);
  const B=createBackup({home,shared:path.join(home,'なし','x'),getSys:()=>s,driveConfig:()=>({url:'a'}),send:async(c,n)=>{sent.push(n);return {ok:true}},every:1e9});await B.run('手動');assert.equal(sent.length,0);assert.ok(!fs.existsSync(path.join(home,'backups'))||!fs.readdirSync(path.join(home,'backups')).length);
  add(s,later(1));assert.equal(s.blank,false);await B.run('手動');assert.ok(sent.length>0);
  loadTane();const h2=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),up=[],A=createAuto({home:h2,now:()=>T0,send:async n=>{up.push(n);return {ok:true}}});assert.equal(A.begin(newest('auto')),true);await A.backup(true);assert.deepEqual(up,[]);assert.ok(!fs.existsSync(path.join(h2,'backups','auto-hikae.json')));
});
test('同じレースを2回学ばない：作り手の記録と重なる古いレースが多ければ、使わない',()=>{
  put('C','2099-01-01');const s=new System(emptyState(T0),opt);s.begin('C');add(s,later(10));assert.equal(s.tane.id,'C');add(s,W.slice(140,160));assert.equal(s.tane,null);assert.deepEqual(qs(s),qs(add(add(new System(emptyState(T0),opt),later(10)),W.slice(140,160))),'初めから自分の記録だけで学んだのと同じ');
});
test('サーバー：はじめての人は、競輪もオートも、はじめの学びから始まる。2回目の起動でも同じ。記録のある人には足さない',async t=>{
  const run=async home=>{const port=String(20000+Math.floor(Math.random()*20000)),c=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_LOOP_MS:'600000',KEIRIN_NO_FETCH:'1',KEIRIN_NO_UPDATE:'1',PATH:'/nonexistent'}});t.after(()=>c.kill('SIGKILL'));
    await new Promise((ok,ng)=>{c.stdout.on('data',d=>String(d).includes('起動しました')&&ok());setTimeout(()=>ng(Error('起動しない')),8000)});const H={'X-Keirin':fs.readFileSync(path.join(home,'token'),'utf8').trim()},get=async u=>(await fetch('http://127.0.0.1:'+port+u,{headers:H})).json(),r=[await get('/api/summary'),await get('/api/auto/summary')];await new Promise(ok=>{c.on('exit',ok);c.kill('SIGTERM')});return r};
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-'));for(let i=0;i<2;i++){const [k,a]=await run(home);assert.ok(k.tane?.races>300&&a.tane?.races>30,i+'回目');assert.deepEqual([k.counts.events,a.counts.events],[1,1]);assert.equal(k.postChecks.length+a.postChecks.length,0,'変えたことの点検は、まだ無い')}
  const mine=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),s=add(new System(emptyState(T0),opt),W.slice(0,5));fs.writeFileSync(path.join(mine,'state.json'),JSON.stringify(s.state));const [k]=await run(mine);assert.equal(k.tane,null);assert.equal(k.counts.events,1);
});
