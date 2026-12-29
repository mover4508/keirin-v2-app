// 1日の通し（6.20.0）：作り物のサイトから、一覧→出走表→締切60分前の予想→5分前の決め直し→結果→学習→控え→復元まで、時計を早送りして全部つないで動かす。
// 部品ごとの試験では気づけない、つなぎ目の間違いを見つけるため
import './mae-hou.mjs';
import test from './mae.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {makeSite} from './site.mjs';
import {createFetcher} from '../fetcher.mjs';
import {createBackup} from '../backup.mjs';
import {unpack} from '../pack.mjs';
import {join} from '../core/hikae.mjs';
import {mihari,ima} from './ima.mjs';
import {System,emptyState} from '../core/system.mjs';
System.guard=true; // 出来事の中身を書き換えようとしたら止まるようにする（6.20.0）

test('1日の通し：全部のレースを締切前に予想・決め直し、結果・並び・締切後のオッズまでそろう。荒れだけを買い、見送らない。控えから同じ記録・同じ買い目に戻せる',async()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-day-')),day='2026-12-23';let clock=day+'T00:00:00Z';const now=()=>clock,sys=new System(emptyState(clock),{now}),S=makeSite({day,places:['熊本','宇都宮'],rounds:8,every:22,seed:21,now});
  let q=Promise.resolve();const run=fn=>{const p=q.then(fn);q=p.catch(()=>{});return p},notes=[],drive=new Map();
  const f=createFetcher({home,getSys:()=>sys,run,save:()=>{},backup:r=>B.auto(r),now,fetchImpl:S.fetchImpl(.03),sleep:async()=>{},notify:(t,c)=>notes.push(t+' '+c)});
  const B=createBackup({home,shared:path.join(home,'なし','x'),getSys:()=>sys,driveConfig:()=>({url:'a'}),send:async(c,n,t)=>{drive.set(n,t);return {ok:true}},extra:()=>({自動取得:f.diag()}),every:1e9});
  f.set({enabled:true,kiroku:false});
  for(let m=7*60;m<16*60;m+=.5){clock=new Date(Date.parse(day+'T00:00:00+09:00')+m*6e4).toISOString();await f.tick();
    // まだ決めていないレースがあるうちは「終わりました」と出さない（6.64.1）
    {const t0=Date.parse(clock),L=[...S.races.values()].filter(r=>Date.parse(r.close)-6e4>t0&&!sys.races.get(r.id)?.versions?.length);if(f.status().today.races)mihari({sys,fetch:()=>f.status()},clock,L.length)}
    if(m%60===0){await B.run('自動取得');sys.exploreOnce();const s=sys.screen();assert.equal(s.integrity.ok,true);f.status()}}
  assert.match(ima({sys,fetch:()=>f.status()},clock).text,/今日は終わりました/);
  assert.equal(S.races.size,16);let bought=0;
  for(const r of S.races.values()){const x=sys.races.get(r.id),v=sys.view(x),T=x.frozen.tickets,before=(Date.parse(r.close)-Date.parse(x.at))/6e4;
    assert.ok(before>0&&before<9,r.id+'：最後の予想は締切の'+before.toFixed(1)+'分前（通信の失敗の後は、間をあけて取り直す）');assert.ok(x.versions.length>=1,'締切60分前にも予想している');
    assert.equal(x.result.k,r.win.join('-'));assert.equal(x.result.pay,Math.round(100*r.trio(0)[x.result.k]));assert.equal(x.result.finish.length,r.run.length);assert.ok(x.result.closing,r.id+'：締切後のオッズ');assert.ok(x.tan.votes>0);assert.deepEqual(v.lines?.flat().sort(),[...r.run].sort(),r.id+'：並び');
    assert.equal(x.frozen.type==='荒れ',T.length>0,'荒れだけを買い、見送らない');for(const t of T){assert.ok(t.oc>0&&t.pc>0);const k=t.ev/(t.pc*t.oc);assert.ok(k>.6&&k<1.4,'見込み＝来やすさ×締切のオッズ×見込みの甘さ '+k);assert.ok(!t.k.split('-').includes(String(r.out)))}if(T.length)bought++}
  assert.ok(bought>=2,'買ったレース '+bought);assert.ok(S.hits.length<=6*S.races.size,'通信は1レース6回まで '+S.hits.length);assert.ok(notes.length>=bought);
  const F=sys.flowCheck();assert.equal(F.n,16);assert.ok(F.model<F.now,'締切のオッズの見込みは、今のオッズのままより近い '+JSON.stringify(F));
  await B.run('手動');const J=join([...drive.values()].map(t=>unpack(JSON.parse(t)))),s2=System.restore(JSON.parse(JSON.stringify(J)),{now});assert.equal(s2.integrity.ok,true);assert.equal(J.events.length,sys.state.events.length);
  for(const r of S.races.values())assert.deepEqual(s2.brain.derived.get(r.id).decision.tickets,sys.brain.derived.get(r.id).decision.tickets,r.id+'：戻した記録で計算し直しても、同じ買い目');
});
