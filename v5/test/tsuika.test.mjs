// 7.7.0：更新のときの引き継ぎ・控えから戻せるかの自動の確かめ・額の幅・はっきり悪い案の打ち切り
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {System,emptyState} from '../core/system.mjs';
import {readStash,codeOf,writeState,readState,sha} from '../store.mjs';
import {createBackup} from '../backup.mjs';
import {tryModel,measureModel} from '../core/loop.mjs';
import {modelMoves} from '../core/moves.mjs';
import {wasureL} from '../core/brain.mjs';
import {nameHou,houOf} from '../core/houshiki.mjs';
import {world} from './world.mjs';
const V5=path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),NOW='2026-12-31T00:00:00Z',W=world(140,{seed:31,shiki:true,start:Date.UTC(2026,11,20),every:60});
const make=()=>{const s=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>NOW});for(let i=0;i<W.length;i+=35)s.append('import',{from:'試験',races:W.slice(i,i+35)});s.rebuild();return s};
const home=(t,s)=>{const h=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-tsu-'));t.after(()=>fs.rmSync(h,{recursive:true,force:true}));writeState(path.join(h,'state.json'),s.state);return h},node=(f,...a)=>execFileSync(process.execPath,[path.join(V5,f),...a],{encoding:'utf8'}).trim();

test('更新の引き継ぎ：試し起動が学び終えた状態から始めると、計算し直すレースが減り、答えは同じ。記録には触れない',t=>{
  const s=make(),h=home(t,s),before=fs.readFileSync(path.join(h,'state.json'));assert.match(node('tameshi.mjs',h),/は動きます/);assert.ok(fs.readFileSync(path.join(h,'state.json')).equals(before),'記録は変わらない');
  const x=readStash(path.join(h,'manabi.next.bin'),codeOf(path.join(V5,'core')));assert.ok(x,'新しい版の写しがある');assert.equal(readStash(path.join(h,'manabi.next.bin'),'別の版'),null,'別の版では使わない');
  const st=readState(path.join(h,'state.json')),y=new System(st,{now:()=>NOW,stash:x});assert.ok(y.woke>=100,'続きから始める '+y.woke);assert.ok(y.rebuilt.ran<=40);assert.deepEqual(y.summary().learning.loss,s.summary().learning.loss);assert.equal(sha(JSON.stringify(y.brain.loss)),sha(JSON.stringify(s.brain.loss)));
  const sv=fs.readFileSync(path.join(V5,'server.mjs'),'utf8');assert.match(sv,/if\(!stash&&\(stash=readStash\(NEXT,CODE\)\)\)/);
});
test('控えから戻せるかの確かめ：全部戻れば件数を返す。壊れた控え・足りない控えに気づく。作り直すと、また戻せる',async t=>{
  const s=make(),h=home(t,s),look=()=>JSON.parse(node('hikae-tameshi.mjs',h));assert.equal(look().ok,null,'控えがまだ無い');
  const B=createBackup({home:h,shared:path.join(h,'nashi','x'),getSys:()=>s}),dir=path.join(h,'backups');await B.run('試験');let r=look();assert.deepEqual([r.ok,r.n,r.all],[true,s.state.events.length,s.state.events.length]);
  s.append('adopt',{kind:'試験',change:'x'});writeState(path.join(h,'state.json'),s.state);r=look();assert.deepEqual([r.ok,r.n,r.all],[true,s.state.events.length-1,s.state.events.length],'控えたあとに増えた分は、まだ入っていなくてよい');await B.run('試験');assert.equal(look().n,s.state.events.length,'増えた分もつながる');
  const f=path.join(dir,fs.readdirSync(dir).find(x=>!/sabun/.test(x))),J=JSON.parse(fs.readFileSync(f));fs.writeFileSync(f,JSON.stringify({...J,data:J.data.slice(0,J.data.length>>1)}));r=look();assert.equal(r.ok,false);assert.match(r.why,/壊れています$/);assert.doesNotMatch(r.why,/[a-z]{4}/,'英語を出さない');
  await B.run('手動');assert.equal(look().ok,false,'増えた分だけでは直らない');await new Promise(z=>setTimeout(z,20));await B.renew('作り直し');assert.equal(look().ok,true);
});
test('当たったときの額の幅：見込みの額を間にはさみ、3連単は広く、ワイドは狭い。予想の中身は変えない',()=>{
  const s=make(),ids=[...s.races.keys()].slice(-40),f=ids.map(id=>s.brain.derived.get(id).lite.hou).filter(Boolean);assert.ok(f.length);
  const p=(k,yen)=>s.habaOf({nerai:{},tickets:[{k,yen}]})[0];for(const k of ['S:1>2>3','1-2-3','E:1>2','Q:1-2','W:1-2']){const [a,b]=p(k,2000);assert.ok(a<2000&&b>1500&&a>=100&&a%50===0&&b%50===0,nameHou(houOf(k))+' '+a+'〜'+b)}
  const r=k=>{const [a,b]=p(k,2000);return b/a};assert.ok(r('S:1>2>3')>r('W:1-2'));assert.equal(s.habaOf({tickets:[]}),null);assert.equal(s.habaOf(null),null);
});
test('はっきり悪い案は、とちゅうでやめる。悪くない案と、新しい結果だけで比べるときは、最後まで計算する',()=>{
  const L=world(1000,{seed:33,shiki:true,every:10}),s={brain:{loss:null},frozenRaces:()=>L,start:null,turn:null,pol:{noOdds:true},cfg:null,zen:null},run=g=>{let x;while(!(x=g.next()).done);return x.value};
  const fake=(d,n=1000)=>Array.from({length:n},(_,i)=>({id:L[i].id,raw:3+d*(1+(i%5)/10)}));
  // 今の外れ具合を、とても良い値・とても悪い値にして、同じ案を「はっきり悪い」「はっきり良い」と見せる
  const v=modelMoves({}).find(m=>m.id==='use.34').value;wasureL();s.brain.loss=fake(-2.9);const bad=run(tryModel(s,v));assert.ok(bad.n>=600&&bad.n<1000,'とちゅうまで '+bad.n);assert.ok(bad.z<-1);assert.equal(run(tryModel(s,v,null,false)).n,1000);
  s.brain.loss=fake(5);assert.equal(run(tryModel(s,v)).n,1000,'良い案は、最後まで');s.brain.loss=fake(-2.9);assert.equal(run(tryModel(s,v,L.slice(900).map(r=>r.id))).n,100,'新しい結果だけで比べるとき');assert.ok(measureModel);
});
