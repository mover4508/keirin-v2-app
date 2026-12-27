// 6.34.0：決まりの点検（標準→実行→評価→改善）。どれも作り物のレース
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {keirinRules,autoRules,broken,refuse,since} from '../core/kimari.mjs';
import {System,emptyState,VERSION} from '../core/system.mjs';
import {Kiroku} from '../auto/kiroku.mjs';
import {world} from './world.mjs';

const T0='2026-12-06T00:00:00Z',R=(x={})=>({label:'試験 1R',date:'2026-12-26',are:true,pays:[1500,2000],ana:900,cap:3,stake:200,late:false,...x}),bad=L=>L.filter(r=>r.bad.length).map(r=>r.name);
test('競輪の決まり：1点100円・上限の点数・見送りなし・荒れだけ・穴と大穴だけ・締切より前を、1つずつ見分ける',()=>{
  assert.deepEqual(bad(keirinRules([R(),R({are:false,pays:[],stake:0})])),[]);
  assert.deepEqual(bad(keirinRules([R({stake:300})])),['1点は100円']);assert.deepEqual(bad(keirinRules([R({pays:[1500,1600,1700,1800],stake:400})])),['点数は、1点から上限まで']);assert.deepEqual(bad(keirinRules([R({pays:[],stake:0})])),['荒れそうなレースは、見送らない']);
  assert.deepEqual(bad(keirinRules([R({are:false})])),['荒れそうでないレースは、買わない']);assert.deepEqual(bad(keirinRules([R({pays:[1500,450]})])),['穴と大穴だけを買う']);assert.deepEqual(bad(keirinRules([R({late:true})])),['締切より前に決める']);
  assert.equal(keirinRules([R({late:null})]).at(-1).n,0,'締切の時刻が分からないものは、数えない');assert.ok(since('6.24.0')&&since('6.31.0')&&since('10.0.0')&&!since('6.23.0')&&!since('5.17.1')&&!since(null));
});
test('オートの決まり：見送りなし・穴だけ・オッズを使わない・締切より前',()=>{
  const A=(x={})=>({label:'試験 1R',date:'2026-12-26',picks:[.06,.05],line:1/14,cap:3,odds:false,late:false,...x});assert.deepEqual(bad(autoRules([A()])),[]);
  assert.deepEqual(bad(autoRules([A({picks:[]})])),['どのレースも見送らない']);assert.deepEqual(bad(autoRules([A({picks:[.2]})])),['来にくい組（穴）だけを買う']);assert.deepEqual(bad(autoRules([A({odds:true})])),['オッズを使わない']);assert.deepEqual(bad(autoRules([A({late:true})])),['締切より前に決める']);
});
test('新しい版の試し：決まりを外れるレースが多い版は断る。1つだけなら止めない',()=>{
  assert.equal(refuse(keirinRules([R(),R({stake:300})])),null);const why=refuse(keirinRules([R({stake:300}),R({stake:300}),R({pays:[],stake:0}),R({pays:[],stake:0})]));assert.match(why,/^決まりを外れる買い方になります（1点は100円 2レース、荒れそうなレースは、見送らない 2レース）$/);
});
test('今の版：全部のレースを決め直しても、決まりを外れない。予想にオッズが混じれば見つける',()=>{
  const s=new System(emptyState(T0),{now:()=>T0});assert.equal(broken(s.kimari()),0);assert.equal(refuse(s.kimari(true)),null,'記録が無くても止まらない');
  s.append('import',{from:'試験',races:world(150,{seed:5})});s.rebuild();const L=s.kimari(true);assert.equal(broken(L),0,JSON.stringify(L.filter(r=>r.bad.length)));assert.ok(L.find(r=>r.name==='穴と大穴だけを買う').n>10);assert.equal(L.at(-1).name,'予想にも、買うレースと組にも、オッズを使わない');assert.equal(L.at(-1).n,1);
  const before=JSON.stringify([...s.brain.derived.values()].at(-1).top);s.marketFree();assert.equal(JSON.stringify([...s.brain.derived.values()].at(-1).top),before,'確かめても、学んだものは変わらない');
  // 予想の中にオッズを混ぜた作り物の頭に替えると、すぐ見つかる
  const meta=s.brain.meta;s.brain.meta={predict:(l,r)=>({q:r.odds.map(o=>1/o.odds)})};assert.equal(s.marketFree().ok,false);s.brain.meta=meta;assert.equal(s.marketFree().ok,true);
});
test('実際に出した予想の点検：今の決まりになった版からの分だけを見る',()=>{
  const s=new System(emptyState(T0),{now:()=>T0});s.append('import',{from:'試験',races:world(30,{seed:6})});s.rebuild();const r=[...s.races.values()],f=(v,n)=>({version:v,at:'2026-11-30T00:00:00Z',type:'荒れ',tickets:Array(n).fill({k:'1-2-3',odds:20,oc:18}),stake:100*n,ana:900,dmed:1});
  for(const x of r)x.source='v5';r[0].frozen=f(VERSION,2);r[1].frozen=f('6.10.0',0);assert.equal(broken(s.kimari()),0,'前の決まりの版は数えない');s._rule=null;r[2].frozen=f(VERSION,0);const L=s.kimari();assert.deepEqual(bad(L),['荒れそうなレースは、見送らない']);assert.equal(broken(L),1);
  assert.ok(s.summary().learning.diag.some(d=>d.cat==='③直すべきもの'&&/決まりを外れた予想がある：荒れそうなレースは、見送らない（1レース/.test(d.text)),'直すべきものに載る');
});
test('オート：今の買い方になる前の予想は数えず、記録が無くても止まらない',()=>{
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'kimari-'));try{const K=new Kiroku(d,{now:()=>T0});assert.equal(broken(K.kimari()),0);
    K.races.set('a',{id:'a',date:'2026-12-26',place:'試験',no:1,close:'2026-12-26T01:00:00Z',riders:[],yosou:{at:'2026-12-26T00:50:00Z',all:{},picks:[],buy:{anaMin:10,cap:3},odds:{}}});assert.equal(K.kimari()[0].n,0);
    K.races.set('b',{id:'b',date:'2026-12-26',place:'試験',no:2,close:'2026-12-26T01:00:00Z',riders:[],yosou:{at:'2026-12-26T00:50:00Z',all:{},picks:[],buy:{ana:14,cap:3}}});assert.deepEqual(K.kimari().find(r=>r.bad.length).bad,[{label:'12/26 試験 2R',date:'2026-12-26'}])}finally{fs.rmSync(d,{recursive:true,force:true})}
});
