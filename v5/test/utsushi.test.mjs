// 学びの写し（6.23.0）：続きから計算した答えが、初めから計算した答えと1けたも違わないこと。少しでも怪しい写しは使わないこと
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import v8 from 'node:v8';
import {System,emptyState} from '../core/system.mjs';
import {fold,unfold} from '../core/utsushi.mjs';
import {readStash,writeStash,sha,codeOf} from '../store.mjs';
import {world} from './world.mjs';
import {spawn} from 'node:child_process';
import net from 'node:net';
import {fileURLToPath} from 'node:url';

const plain=x=>JSON.stringify(x,(k,v)=>v instanceof Map?[...v]:ArrayBuffer.isView(v)?Array.from(v,n=>Object.is(n,-0)?'-0':Number.isFinite(n)?n:String(n)):typeof v==='number'&&!Number.isFinite(v)?String(v):v);
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),now=()=>new Date(Date.UTC(2026,11,1)+400*30*6e4).toISOString(); // 400レース目の時刻
const state=races=>{const s=new System(emptyState(now()),{now});s.append('import',{from:'試験',races});return s.state},clone=x=>structuredClone(x);

test('写し：続きから計算した答えは、初めから計算した答えと1けたも違わない',()=>{
  const races=world(400,{seed:5,flow:.4,every:30}),st=state(races),a=new System(clone(st),{now});assert.equal(a.rebuilt.from,0);
  const x=a.stash(sha);assert.ok(x.n>=100&&x.n<400,'直近36時間より前まで：'+x.n);const w=v8.deserialize(v8.serialize({key:x.key,n:x.n,sum:x.sum(),brain:x.brain()}));
  const b=new System(clone(st),{now,stash:{...w,digest:sha}});assert.equal(b.woke,x.n);assert.deepEqual([b.rebuilt.from,b.rebuilt.ran],[x.n,400-x.n]);
  assert.equal(plain(b.brain),plain(a.brain));assert.equal(plain(b.screen()),plain(a.screen()));
  // その後に過去のレースの中身が変わっても（写しより前なら、初めから計算し直す）、答えは同じ
  const id=[...a.races.values()][30].id;for(const s of [a,b]){s.append('fill',{id,groups:[[1,2,3],[4,5],[6,7]]});s.rebuild()}assert.equal(plain(b.brain),plain(a.brain));
});

test('写し：版・変数・レースの中身が1つでも違えば使わない。壊れたファイルや知らない部品も使わない',()=>{
  const races=world(200,{seed:6}),later=()=>new Date(Date.UTC(2027,0,1)).toISOString(),st=state(races),a=new System(clone(st),{now:later}),x=a.stash(sha),w=()=>({key:x.key,n:x.n,sum:x.sum(),brain:x.brain(),digest:sha});
  const from=o=>new System(clone(o.st||st),{now:later,stash:{...w(),...o.w}}).rebuilt.from;assert.equal(from({}),x.n);
  assert.equal(from({w:{key:x.key+' '}}),0);assert.equal(from({w:{sum:'違う'}}),0);assert.equal(from({w:{n:x.n+1}}),0);assert.equal(from({w:{n:9999}}),0);assert.equal(from({w:{brain:null}}),0,'読めない写しは捨てる');
  const other=clone(races);other[3].result={...other[3].result,pay:other[3].result.pay+10};assert.equal(from({st:state(other)}),0,'過去の結果が違えば使わない');
  assert.throws(()=>fold(new Date()),/写しにできない/);assert.throws(()=>fold({f(){}}),/写しにできない/);assert.throws(()=>unfold({'#':'なぞ',v:{}}),/知らない部品/);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),f=path.join(dir,'manabi.bin');writeStash(f,{code:'い',n:3});assert.equal(readStash(f,'い').n,3);assert.equal(readStash(f,'ろ'),null,'プログラムが変わっていれば使わない');
  const b=fs.readFileSync(f);b[b.length-1]^=1;fs.writeFileSync(f,b);assert.equal(readStash(f,'い'),null);fs.writeFileSync(f,b.subarray(0,20));assert.equal(readStash(f,'い'),null);assert.equal(readStash(path.join(dir,'無い'),'い'),null);
  assert.match(codeOf(path.join(root,'core')),/^[0-9a-f]{64}$/);
});

test('写し：サーバーが書き、次の起動では続きから計算する。写しは、控えにもドライブにも入れない',{timeout:60000},async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=await new Promise(ok=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(String(p)))})}),file=path.join(home,'manabi.bin');
  fs.writeFileSync(path.join(home,'state.json'),JSON.stringify(state(world(300,{seed:7}))));let child,out;t.after(()=>child?.kill('SIGKILL'));
  const start=async()=>{out='';child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,HOME:home,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_NO_FETCH:'1',KEIRIN_NO_UPDATE:'1',KEIRIN_LOOP_MS:'600000',KEIRIN_STASH_MS:'200',KEIRIN_TEST_NOW:'2027-01-01T00:00:00Z',PATH:'/nonexistent',PREFIX:''}});child.stdout.on('data',d=>out+=d);for(let i=0;i<400&&!out.includes('起動しました');i++)await new Promise(r=>setTimeout(r,50));assert.match(out,/起動しました/)};
  const stop=()=>new Promise(ok=>{child.on('exit',ok);child.kill('SIGTERM')});
  await start();assert.match(out,/300レースのうち300レースを計算しました/);for(let i=0;i<200&&!fs.existsSync(file);i++)await new Promise(r=>setTimeout(r,50));assert.ok(fs.existsSync(file));assert.equal((fs.statSync(file).mode&0o777).toString(8),'600');await stop();
  await start();const m=/300レースのうち(\d+)レースを計算しました（(\d+)レース目までは/.exec(out);assert.ok(m,out);assert.equal(+m[1]+ +m[2],300);assert.ok(+m[1]<=100);await stop();
  assert.ok(!fs.readdirSync(home,{recursive:true}).some(f=>/manabi/.test(f)&&f!=='manabi.bin'));
});
