// 7.0.0の1日の通し：5つの競技それぞれを、作り物のサイトで朝から夜まで動かす。全部のレースを、区分と方式を判別して予想し、結果と払戻で照合するところまで
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {keirinHi,autoHi,funeHi,keibaHi,chihouHi,tmp} from './hi.mjs';
import {funeWorld} from './fune-world.mjs';
import {mihari} from './ima.mjs';
import {System} from '../core/system.mjs';
import {sorotta} from '../core/hou.mjs';
import {ataru,houOf,carsOf} from '../core/houshiki.mjs';
import {FuneSystem} from '../fune/hontai.mjs';
import {MODE} from '../core/policy.mjs';
System.guard=true; // 出来事の中身を書き換えようとしたら止まるようにする
// どの競技にも共通の確かめ。x：その競技の1日、n：その日のレースの数（予想できるもの）
function tashikameru(x,day,n,name){
  const s=x.sys,R=[...s.races.values()].filter(r=>r.date===day),S=x.summary();assert.equal(R.length,n,name+'：全部のレースを予想する');let hit=0,back=0,stake=0,mada=0;
  for(const r of R){const f=r.frozen,v=x.detail(r.id);assert.ok(sorotta(f),r.id+'：区分と方式の判別がそろっている');assert.ok(f.tickets.length>=1&&f.tickets.length<=3,r.id);assert.ok(Date.parse(r.at)<Date.parse(r.close||v.close),r.id+'：締切より前に決める');
    assert.ok(v.name&&v.kubun.P.length===3&&v.hantei.length>=4&&v.ooda.区分の判別&&v.ooda.方式の判別,r.id+'：画面に出す中身');
    if(r.result?.kind!=='normal')continue;const O=[...r.result.finish].filter(q=>/^[123]$/.test(String(q.rank))).sort((a,b)=>a.rank-b.rank).map(q=>+q.n),pay=new Map([[r.result.k,r.result.pay],...(r.result.pays||[])]),fuku=x.sys.sport==='fune'?2:x.sys.sport&&(r.riders.length||r.n)>=8?3:2,win=f.tickets.filter(t=>ataru(t.k,O,fuku)),refund=f.tickets.filter(t=>!win.includes(t)&&carsOf(t.k).some(c=>r.result.refund?.includes(c)));
    if(v.status==='払戻待ち'){mada++;continue}assert.equal(v.status,win.length?'的中':'不的中',r.id);const b=win.reduce((a,t)=>a+pay.get(t.k),0)+100*refund.length;assert.equal(v.back,b,r.id+'：戻った額');hit+=win.length?1:0;back+=b;stake+=100*f.tickets.length}
  const A=S.hou.all;assert.deepEqual([A.hit,A.back,A.stake],[hit,back,stake],name+'：成績は、手で数えた値と同じ');assert.equal(S.hou.mada,mada);assert.equal(s.integrity.ok,true);assert.ok(s.kimari().every(r=>!r.bad.length),JSON.stringify(s.kimari().filter(r=>r.bad.length)));assert.ok(!S.races.some(v=>/見送/.test(v.status)),'見送りは無い');
  return {R,S,A};
}
const allPays=R=>R.filter(r=>r.result?.kind==='normal').every(r=>new Set((r.result.pays||[]).map(([k])=>houOf(k))).size>=4);
test('競輪の1日：60分前と5分前に判別し、全部のレースを記録する。結果のページから、全部の方式の払戻を読む。控えから戻しても、同じ答え',async t=>{
  const x=keirinHi(t,{fault:.02});for(let h=8;h<=17;h++){await x.until(h+':00');const t0=Date.parse(x.now()),mada=x.races.filter(r=>Date.parse(r.close)-6e4>t0&&!x.sys.races.get(r.id)?.versions?.length).length;if(x.fetch().today.races)mihari({sys:x.sys,fetch:x.fetch},x.now(),mada)}await x.until('22:00');
  const {R}=tashikameru(x,'2026-12-23',16,'競輪');assert.ok(allPays(R));assert.ok(R.every(r=>r.versions?.length>=1),'締切の5分前に、もう一度確かめる');assert.ok(x.seen.length<=8*16,'通信 '+x.seen.length);
  const J=JSON.parse(JSON.stringify(x.sys.exportJSON())),y=System.restore(J,{now:x.now});assert.equal(y.integrity.ok,true);for(const r of R)assert.deepEqual(y.brain.derived.get(r.id).decision,x.sys.brain.derived.get(r.id).decision,r.id);assert.deepEqual(y.summary().hou.all,x.summary().hou.all);
});
test('オートの1日：試走タイムの前にも見立てを出し、試走を見て決める。全部のレースを予想し、単勝・複勝もふくめて照合する',async t=>{
  const x=autoHi(t,{races:8});await x.until('09:20');const O=x.summary().osusume;assert.ok(O.length>=8,'まだ決めていないレースの見立て '+O.length);for(const o of O)assert.ok(o.hou&&o.name&&o.type&&o.kubun.P.length===3&&o.tickets.length&&o.stars>=1&&o.n===8&&o.tickets.every(q=>q.yen>0),JSON.stringify(o));
  await x.until('22:00');const {R,S}=tashikameru(x,'2026-12-25',16,'オート');assert.ok(allPays(R));assert.ok(R.every(r=>r.riders.every(q=>q.trial>0)),'試走を見てから決める');assert.equal(S.osusume.length,0);assert.ok(new Set(R.map(r=>r.frozen.hou)).size>=1);assert.ok(x.fetch().count.n<=400);
});
test('競艇の1日：朝に全国の全レースを判別して1つの出来事に残し、締切前に確かめ直す。確かめ直すのは54レースまで。残りは朝の予想のまま、結果は空いた通信か、あすの朝のファイルで入る',async t=>{
  const x=await funeHi(t,{places:[1,2,3,12,18,24],people:430,cast:()=>403});await x.until('08:50');
  const day='2026-12-29',E=x.sys.state.events.filter(e=>e.type==='asa'&&e.data.races[0].id.startsWith(day)),R0=[...x.sys.races.values()].filter(r=>r.date===day);assert.equal(E.length,1);assert.equal(R0.length,72);assert.ok(R0.every(r=>r.asa&&r.riders.length===0&&sorotta(r.frozen)),'朝の予想は、判別だけを残す');assert.ok(JSON.stringify(E[0]).length/72<1500,'1レース '+Math.round(JSON.stringify(E[0]).length/72)+'文字');
  const F=x.fetch();assert.equal(F.asa.length,18);assert.equal(x.detail(R0[0].id).riders.length,6,'選手の表は、手元の番組表から作る');assert.equal(x.summary().pending.length,72);
  await x.until('23:00');const L=[...x.sys.races.values()].filter(r=>r.date===day);assert.equal(L.filter(r=>r.asa).length,18);assert.equal(L.filter(r=>!r.asa&&r.riders.every(q=>q.ex>0)).length,54,'展示タイムを見て、確かめ直した');assert.ok(x.A.T.status().count<=300);
  await x.until('09:00',30,'2026-12-30');const {R}=tashikameru(x,day,72,'競艇');assert.ok(R.every(r=>r.result),'あすの朝には、全部の結果がそろう');assert.ok(allPays(R));
  // 保存して起動し直しても、同じ記録と答え
  x.A.save();const y=(await import('../fune/index.mjs')).createFune({home:x.home,now:x.now,fetchImpl:async()=>{throw Error('行かない')},days:8});assert.deepEqual(y.sys.summary().hou.all,x.sys.summary().hou.all);assert.equal(y.sys.state.events.length,x.sys.state.events.length);
});
test('中央競馬の1日：朝に全部のレースを判別し、締切前に馬体重を見て確かめ直す。新馬戦も見送らない',async t=>{
  const x=await keibaHi(t);await x.until('17:40');const n=x.W.by.get(x.day).reduce((a,m)=>a+m.races.length,0),{R}=tashikameru(x,x.day,n,'中央競馬');assert.ok(allPays(R));assert.ok(R.every(r=>r.riders.length>=8&&r.riders.every(q=>q.bw>0)),'馬体重を見てから決める');assert.ok(R.some(r=>/新馬/.test(r.title||'')),'新馬戦');assert.ok(x.fetch().count.n<=400);
});
test('地方競馬の1日：1分に1ページの決まりを守りながら、全部のレースを予想し、払戻まで照合する',async t=>{
  const x=await chihouHi(t);await x.until('22:30');const n=x.W.by.get(x.day).reduce((a,m)=>a+m.races.length,0),{R}=tashikameru(x,x.day,n,'地方競馬');assert.ok(allPays(R));const T=x.seen.map(q=>Date.parse(q.at));assert.ok(T.every((v,i)=>!i||v-T[i-1]>=6e4),'60秒より短い間隔で取りに行かない');assert.ok(x.fetch().count.n<=300);
});
test('替わった日：前の買い方で予想してあった今日のレースも、締切がまだなら、新しい判別で決め直す。締め切ったレースと、前の記録はそのまま',async t=>{
  const W=funeWorld({seed:21,places:[2,12],people:120,shiki:true}),home=tmp(t);MODE.hou=false;let x;try{x=await funeHi(t,{W,home});await x.until('09:00');
    // 前の版が、朝に選んで予想してあったレース（午前と午後）。そのあと、11時20分に版が替わった
    const {parseB}=await import('../fune/yomi.mjs'),C=parseB(W.B(x.day),x.day);for(const p of C.places)for(const no of [1,2,9])await x.sys.yosou({day:x.day,venue:p.venue,race:p.races[no-1],techo:null});x.A.T._st().picked=x.day;x.A.T.set(true);x.S.at(x.day+'T02:20:00Z');x.A.save();x.A.stop()}finally{MODE.hou=true}
  const old=[...x.sys.races.values()].filter(r=>r.date===x.day),n0=x.sys.state.events.length;assert.ok(old.length>0&&old.every(r=>!r.frozen.hou),'前の買い方の予想がある '+old.length);const at0=x.now();
  const {createFune}=await import('../fune/index.mjs'),A=createFune({home,now:x.S.now,fetchImpl:x.S.f,sleep:async()=>{},days:8,settings:()=>({kiroku:true,leadLast:5}),ren:{breath:async()=>{}}});assert.equal(A.sys.hou,true);for(let i=0;i<60;i++){await A.tick();x.S.step(30)}
  const all=W.day(x.day).flatMap(p=>p.races.map(r=>({id:x.day+'|'+p.venue+'|'+r.no,close:Date.parse(x.day+'T'+r.close+':00+09:00')}))),t0=Date.parse(x.S.now()),yet=all.filter(r=>r.close>t0),s=A.sys;assert.ok(yet.length>10);for(const r of yet)assert.ok(sorotta(s.races.get(r.id)?.frozen),r.id+'：新しい判別');
  assert.deepEqual(s.state.events.slice(0,n0).map(e=>e.hash),x.sys.state.events.map(e=>e.hash),'前の記録は、1文字も変えない');for(const r of old.filter(r=>Date.parse(r.close)<Date.parse(at0)))assert.ok(!s.races.get(r.id).frozen.hou,r.id+'：もう締め切ったレースは、そのまま');
  const S=A.summary();assert.equal(S.hou.all.n,S.races.filter(v=>v.hou&&['的中','不的中'].includes(v.status)).length);A.stop();void FuneSystem;void fs;void path;
});
