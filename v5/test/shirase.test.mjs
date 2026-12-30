// 画面の上のお知らせ（6.66.1、core/shirase.mjs）：いまも続いていることだけを出す。データはすべて作り物
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {shirase,tsukaikitta} from '../core/shirase.mjs';
import {createFune} from '../fune/index.mjs';
import {createAuto} from '../auto/index.mjs';
import {createKeiba} from '../keiba/index.mjs';
import {CFG as FC} from '../fune/toru.mjs';
import {CFG as KC} from '../keiba/toru.mjs';
import {keibaWorld} from './keiba-world.mjs';
import {keibaSite} from './keiba-site.mjs';
const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-shirase-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},T='2026-12-29T17:50:00Z',ago=m=>new Date(Date.parse(T)-m*6e4).toISOString(); // 12月30日の2時50分
test('お知らせ：休みは、休んでいる間だけ。使い切ったお知らせは、その日だけ。つながらないは15分、ほかは1時間で消す',()=>{
  const S=(e,o={})=>shirase({errors:[{text:'あ',...e}],count:10,max:400,...o},T);
  assert.deepEqual(S({key:'stop',at:'2026-12-28T11:05:59Z'}),[],'おとといの「使い切った」は出さない');assert.deepEqual(S({key:'stop',at:'2026-12-28T11:05:59Z'},{count:400}),[]);assert.deepEqual(S({key:'stop',at:ago(100)},{count:400}),['あ。']);assert.deepEqual(S({key:'stop',at:ago(200)},{count:400}),[],'0時をまたいだら、前の日のこと');
  assert.deepEqual(S({key:'stop',at:ago(90)},{rest:'2026-12-29T19:20:00Z'}),['あ。']);assert.deepEqual(S({key:'stop',at:ago(90)}),[],'休みが終わったら消す');assert.deepEqual(S({key:'stop',at:ago(600)},{rest:'2026-12-29T19:20:00Z'}),[],'前の休みのお知らせは、次の休みの間にも出さない');
  assert.deepEqual([S({key:'ban',at:ago(60)},{ban:true}),S({key:'ban',at:ago(60)},{rest:'x'}),S({key:'ban',at:ago(60)})],[['あ。'],['あ。'],[]]);
  assert.deepEqual([S({key:'net',at:ago(5)}),S({key:'net',at:ago(16)}),S({key:'card',at:ago(55)}),S({key:'card',at:ago(61)}),S({at:ago(61)})],[['あ。'],[],['あ。'],[],[]]);assert.deepEqual(shirase({},T),[]);assert.match(tsukaikitta(400),/^1日に見に行くのは400回までです。今日の分は使い切ったので、続きはあす、自動で取ります$/);
});
test('おとといの「使い切った」が残っていても、3つの競技の画面に出ない。今日、本当に使い切ったときは出る',t=>{
  for(const make of [createFune,createAuto,createKeiba]){let clock=T;const A=make({home:tmp(t),now:()=>clock,fetchImpl:async()=>{throw Error('通信しない')},sleep:async()=>{}});A.T.set(true);const S=A.T._st(),F=()=>A.summary().fetch;
    S.count={day:'2026-12-30',n:156};S.errors=[{at:'2026-12-28T11:05:59.462Z',text:'今日の上限（400回）に達したので、あすまで休みます',key:'stop'}];assert.deepEqual(F().trouble,[],make.name);
    const max=F().cfg.dailyMax;S.count.n=max;S.errors=[{at:T,text:tsukaikitta(max),key:'stop'}];assert.deepEqual(F().trouble,[tsukaikitta(max)+'。']);clock='2026-12-30T15:01:00Z';assert.deepEqual(F().trouble,[],'次の日には消える')}
});
test('中央競馬：開催があるかをまだ調べていない夜中は、今日のレースの分（150回）を残す。1年分を取っている途中の開催日でも、予想と結果がそろう',async t=>{
  const W=keibaWorld({seed:9,places:[6,9],from:'2026-10-01',to:'2027-01-05'}),S=keibaSite(W,{nen:true,at:'2026-12-28T10:00:00Z'}),A=createKeiba({home:tmp(t),now:S.now,fetchImpl:S.f,sleep:async()=>{},settings:()=>({kiroku:true,leadLast:5}),ren:{warm:()=>4,min:1e9,breath:async()=>{}}}),go=async n=>{for(let i=0;i<n;i++){await A.T.tick();S.step(30)}},max=KC.dailyMax;t.after(()=>{KC.dailyMax=max});
  A.T.set(true);A.T._st().yNext='2027-01-01T15:00:00Z';for(let i=0;i<200&&!A.sys.tane;i++)await go(1);assert.ok(A.sys.tane);
  // 開催の日（1月2日）の0時から。1日190回までに減らして、1年分（50個あまり）が夜中に入りきらない日を作る
  KC.dailyMax=190;S.at('2027-01-01T15:00:00Z');await go(2*60*2);const used=()=>A.T.status().count,n0=used();assert.ok(n0>=30&&n0<=190-150+KC.perTick,'夜中は、150回を残して止まる '+n0);assert.ok(!A.T._st().Y.done);assert.deepEqual(A.summary().fetch.trouble,[]);
  S.at('2027-01-01T21:30:00Z');await go(2*60*14);const R=[...A.sys.races.values()].filter(r=>r.date==='2027-01-02');assert.equal(R.length,8);assert.ok(R.every(r=>r.result?.kind==='normal'),'予想も結果もそろう');assert.ok(used()<=190);assert.ok(!A.T._st().errors.some(e=>e.key==='stop'&&e.at<'2027-01-02T08:30:00Z'),'レースの間に、使い切らない');
});
