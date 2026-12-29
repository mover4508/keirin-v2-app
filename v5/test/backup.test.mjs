// 控えと記録のファイル（6.20.0）の試験：縮める・分ける・つなぐ、全部と差分の使い分け、送る量、復元、壊れたときの自動の戻し。
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {System,emptyState} from '../core/system.mjs';
import {packEvents,unpack} from '../pack.mjs';
import {readState,writeState,addJournal,lines} from '../store.mjs';
import {createBackup,SLOTS,KEEP} from '../backup.mjs';
import {join} from '../core/hikae.mjs';
import {world} from './world.mjs';
System.guard=true; // 出来事の中身を書き換えようとしたら止まるようにする（6.20.0）
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'keirin-'));
// 出来事が n 件ある記録（1件ずつ足したもの）
const make=(n,seed=1)=>{const c={now:'2026-12-01T00:00:00Z'},s=new System(emptyState(c.now),{now:()=>c.now});const W=world(n,{seed});for(const r of W){c.now=r.at;s.append('import',{from:'試験',races:[r]})}s.rebuild();s.clock=c;return s};
const parts=async(s,o={})=>(await packEvents(s.state.events,{head:{version:'9',exportedAt:s.now(),integrity:s.integrity,自己分析:{a:1}},tail:{loop:s.state.loop,drafts:{}},...o})).map(p=>JSON.parse(p.text));

test('控えを縮める：ほどくと元の記録に戻る。要点は縮めずに先頭に置く。前の形（gzip）も読める',async()=>{
  const s=make(12),[j,...rest]=await parts(s,{chunk:5});assert.equal(rest.length,0);
  assert.deepEqual(Object.keys(j).slice(0,4),['format','version','exportedAt','integrity']);assert.equal(j.format,'keirin-v5-pack');assert.deepEqual(j.自己分析,{a:1});assert.ok(JSON.stringify(j).length<JSON.stringify(s.state.events).length/3);
  const u=unpack(j);assert.equal(u.format,'keirin-v5');assert.deepEqual(u.events,JSON.parse(JSON.stringify(s.state.events)));assert.equal(System.restore(u,{now:s.now}).integrity.ok,true);
  const old={format:'keirin-v5',events:s.state.events};assert.deepEqual(unpack({format:'keirin-v5-gz',data:zlib.gzipSync(JSON.stringify(old)).toString('base64')}).events.length,12);assert.equal(unpack(old),old,'縮めていない控えはそのまま');
  assert.throws(()=>unpack({...j,data:j.data.slice(0,200)}),/壊れています/);assert.throws(()=>unpack({format:'keirin-v5-pack'}),/中身がありません/);
});
test('控えをつなぐ：全部＋差分、分けた控えを、順番に関係なく1つに戻す。足りないとき・別の記録のときは、理由を言う',async()=>{
  const s=make(20),[full]=await parts(s,{to:12}),[diff]=await parts(s,{from:13}),[old]=await parts(s,{from:5,to:9}),U=a=>a.map(unpack),same=j=>assert.deepEqual(j.events.map(e=>e.hash),s.state.events.map(e=>e.hash));
  assert.equal(unpack(diff).format,'keirin-v5-part');same(join(U([full,diff])));same(join(U([diff,old,full])));assert.equal(join(U([full])).events.length,12);assert.ok(join(U([diff,full])).loop);
  assert.throws(()=>join(U([diff])),/13件目より後の記録しか/);const [far]=await parts(s,{from:16});assert.throws(()=>join(U([full,far])),/13〜15件目の記録が入った控えが足りません/);
  const t=make(6,2),[other]=await parts(t);assert.throws(()=>join(U([full,other])),/別の記録/);assert.throws(()=>join([{format:'x'},unpack(full)]),/記録の控えではない/);
  // つながらない差分（別の枝）は使わない
  const [branch]=await parts(make(20,3),{from:13});assert.equal(join(U([full,branch])).events.length,12);
  // 大きいときは分ける。どの控えも、上限のあたりまで
  const many=await parts(s,{max:3000,chunk:2});assert.ok(many.length>=3);assert.match(many[0].何枚目,/^1／/);same(join(U([...many].reverse())));assert.equal(System.restore(join(U(many)),{now:s.now}).integrity.ok,true);
  // 差分に増えた分が無くても、学習のループの新しい状態は渡せる
  s.state.loop.rounds=777;const [none]=await parts(s,{from:21});assert.equal(unpack(none).events.length,0);const [all]=await parts(make(20),{});const J=join(U([all,none]));same(J);assert.equal(J.loop.rounds,777);
});
test('記録のファイル：1行に1件で書き、少しずつ読む。前の形（1行のJSON）も読める。途中で切れたら、切れたと分かる',()=>{
  const home=tmp(),f=path.join(home,'state.json'),s=make(9);writeState(f,s.state,4);const text=fs.readFileSync(f,'utf8');
  assert.deepEqual(JSON.parse(text),JSON.parse(JSON.stringify(s.state)),'ふつうの JSON として読める');assert.equal(text.split('\n').length,12);assert.deepEqual(readState(f),JSON.parse(JSON.stringify(s.state)));
  assert.deepEqual([...lines(f,64)].join('\n')+'\n',text,'小さく区切って読んでも同じ');
  writeState(f,emptyState('2026-12-01T00:00:00Z'));assert.equal(readState(f).events.length,0);
  fs.writeFileSync(f,JSON.stringify(s.state));assert.equal(readState(f).events.length,9);fs.writeFileSync(f,JSON.stringify(s.state,null,1));assert.equal(readState(f).events.length,9);
  fs.writeFileSync(f,text.split('\n').slice(0,6).join('\n')+'\n');assert.throws(()=>readState(f),/途中で切れています/);
  // 追記の控え：つながるものだけ足す
  const st={events:s.state.events.slice(0,5)},J=path.join(home,'j');fs.writeFileSync(J,s.state.events.slice(3).map(e=>JSON.stringify(e)).join('\n')+'\n{"seq":10,"pr');assert.equal(addJournal(st,J),4);assert.equal(st.events.length,9);assert.equal(addJournal(st,path.join(home,'なし')),0);
});
test('控えの保存：全部を1回、あとは増えた分だけ。送る量の合計が全部の大きさに届いたら、全部を作り直す。どの時点でも2つから全部の記録に戻せる',async()=>{
  const home=tmp(),shared=path.join(home,'documents','競輪予想Ver5');fs.mkdirSync(path.dirname(shared));const s=make(30),drive=new Map(),posts=[];let cfg={url:'a',folder:'試験'},fail=false;
  const send=async(c,name,text)=>{if(fail)return {ok:false,error:'通信できません'};drive.set(name,text);posts.push({name,size:text.length});return {ok:true}};
  const B=createBackup({home,shared,getSys:()=>s,driveConfig:()=>cfg,send,every:1});const W=world(400,{seed:1,from:30});let k=0;
  const add=n=>{for(const r of W.slice(k,k+=n)){s.clock.now=r.at;s.append('import',{from:'試験',races:[r]})}};
  const check=msg=>{const zen=[...drive].filter(([n])=>n.includes('zenbu')).map(([,t])=>unpack(JSON.parse(t))).sort((a,b)=>b.events.length-a.events.length),sab=[...drive].filter(([n])=>n.includes('sabun')).map(([,t])=>unpack(JSON.parse(t)));
    const J=join([zen[0],...sab]);assert.equal(J.events.at(-1).hash,s.state.events.at(-1).hash,msg+'：ドライブの2つから、いまの記録に戻せる');
    for(const dir of [path.join(home,'backups'),shared]){const f=fs.readdirSync(dir).sort(),full=f.filter(x=>!x.includes('sabun'));assert.ok(full.length<=KEEP&&f.length-full.length<=1,msg+f.join())}};
  await B.run('自動');assert.match(posts[0].name,/^keirin-v5_zenbu-1_c[0-9a-f]{8}\.json$/);check('初め');const first=posts[0].size;
  await B.run('自動');assert.equal(posts.length,1,'増えていなければ送らない');await B.run('手動');assert.match(posts[1].name,/sabun/);
  for(let i=0;i<60;i++){add(3);await B.run('自動');check(i+'回目')}
  const full=posts.filter(x=>x.name.includes('zenbu')),diff=posts.filter(x=>x.name.includes('sabun')),sum=a=>a.reduce((x,y)=>x+y.size,0),last=full.at(-1).size;
  assert.ok(full.length>=3&&full.length<20,'全部の控え '+full.length+'回');assert.ok(new Set(full.map(x=>x.name)).size<=SLOTS,'全部の控えは順番に置き換える');assert.ok(sum(posts)<.35*last*61,'毎回全部を送るときの35％未満 '+Math.round(100*sum(posts)/(last*61))+'％');assert.ok(sum(diff)<=2.5*sum(full));assert.ok(first<last);
  // 送れなかったときは、次にもう一度。つなぎ直したら、全部から
  fail=true;add(2);await B.run('自動');assert.match(B.state.error,/通信できません/);fail=false;await B.run('自動');assert.equal(B.state.error,null);check('送り直し');
  cfg={url:'b',folder:'別'};drive.clear();await B.run('設定');assert.equal(drive.size,1);assert.match([...drive.keys()][0],/zenbu/);
  // 起動し直しても、続きから。土台の控えが消えていたら、全部を作り直す
  const n=posts.length;const B2=createBackup({home,shared,getSys:()=>s,driveConfig:()=>cfg,send});add(1);await B2.run('自動');assert.equal(posts.length,n+1);assert.match(posts.at(-1).name,/sabun/);assert.equal(B2.first(),false);
  for(const f of fs.readdirSync(shared))fs.unlinkSync(path.join(shared,f));add(1);await B2.run('自動');assert.equal(fs.readdirSync(shared).length,1);assert.ok(!fs.readdirSync(shared)[0].includes('sabun'));
  // 別の記録の控えとして読み戻す（差分もつなぐ）
  add(1);await B2.run('自動');const o=make(3,9),B3=createBackup({home,shared,getSys:()=>o}),F=B3.files();assert.equal(F.length,1);assert.equal(F[0].count,s.state.events.length);assert.equal(B3.read(F[0].where,F[0].name).events.length,s.state.events.length);assert.equal(B3.read('termux','../token'),null);
  assert.deepEqual(B2.files(),[],'今の記録の控えは出さない');
});
test('控えの保存：保存の途中で頼まれた分は、終わってからまとめて1回。記録が空のときは保存しない',async()=>{
  const home=tmp(),s=make(5),names=[];let go;const gate=new Promise(r=>go=r);
  const B=createBackup({home,shared:path.join(home,'なし','x'),getSys:()=>s,driveConfig:()=>({url:'a'}),send:async(c,n)=>{names.push(n);await gate;return {ok:true}}});
  const a=B.run('1');await new Promise(r=>setTimeout(r,200));for(const r of world(2,{seed:4,from:50})){s.clock.now=r.at;s.append('import',{from:'試験',races:[r]})}B.run('2');B.run('3');B.run('4');go();await a;
  assert.equal(names.length,2);assert.match(names[1],/sabun/);
  const e=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'}),h2=tmp(),E=createBackup({home:h2,shared:path.join(h2,'なし','x'),getSys:()=>e});await E.run('自動');assert.match(E.state.skipped,/空/);assert.ok(!fs.existsSync(path.join(h2,'backups')));
});
test('控えの保存：スマホの中に書けないときは、ドライブに送れても理由を出す。書けるようになれば消える',async()=>{
  const home=tmp(),docs=path.join(home,'documents'),s=make(4);fs.mkdirSync(docs);fs.writeFileSync(path.join(docs,'x'),'じゃま');let sentN=0;
  const B=createBackup({home,shared:path.join(docs,'x'),getSys:()=>s,driveConfig:()=>({url:'a'}),send:async()=>{sentN++;return {ok:true}}});
  await B.run('自動');assert.equal(sentN,1);assert.match(B.state.error,/^スマホの中の控え：/);assert.ok(B.state.drive.at);
  fs.unlinkSync(path.join(docs,'x'));await B.run('自動');assert.equal(B.state.error,null);assert.equal(fs.readdirSync(path.join(docs,'x')).length,1);
});
test('サーバー：いくつかの控えをいっしょに取り込む。記録のファイルが壊れても、スマホの中の控えと追記の控えから自動で戻す',async t=>{
  const home=tmp(),port=String(20000+Math.floor(Math.random()*20000)),s=make(14),env={...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_TEST_NOW:'2026-12-20T00:00:00Z',KEIRIN_LOOP_MS:'600000',PATH:'/nonexistent'};
  const start=async()=>{const c=spawn(process.execPath,['server.mjs'],{cwd:root,env});let out='';c.stdout.on('data',d=>out+=d);c.stderr.on('data',d=>out+=d);await new Promise((ok,ng)=>{c.stdout.on('data',d=>String(d).includes('起動しました')&&ok());c.on('exit',x=>ng(Error('exit '+x+out)));setTimeout(()=>ng(Error('起動しない')),9000)});return {c,out:()=>out}};
  const a=await start();t.after(()=>a.c.kill('SIGKILL'));const base='http://127.0.0.1:'+port,H={'Content-Type':'application/json','X-Keirin':fs.readFileSync(path.join(home,'token'),'utf8').trim()},api=async(p,b)=>{const r=await fetch(base+p,b===undefined?{headers:H}:{method:'POST',headers:H,body:JSON.stringify(b)});return {status:r.status,j:await r.json()}};
  const [full]=await parts(s,{to:9}),[diff]=await parts(s,{from:10});
  const ng=await api('/api/import',diff);assert.equal(ng.status,400);assert.match(ng.j.error,/zenbu/);
  const r=await api('/api/import',{format:'keirin-v5-set',files:[diff,full]});assert.equal(r.status,200,r.j.error);assert.equal(r.j.out.restored,14);
  assert.equal((await api('/api/backup',{})).status,200);assert.ok(fs.readdirSync(path.join(home,'backups')).length>=1);assert.equal(JSON.parse(fs.readFileSync(path.join(home,'state.json'),'utf8')).events.length,14);
  a.c.kill('SIGKILL');await new Promise(r=>a.c.on('exit',r));
  // 控えの後に足した出来事（追記の控え）があり、記録のファイルは壊れている
  const more=world(1,{seed:1,from:77})[0];s.clock.now=more.at;s.append('import',{from:'試験',races:[more]});fs.writeFileSync(path.join(home,'events.add.jsonl'),JSON.stringify(s.state.events.at(-1))+'\n');fs.truncateSync(path.join(home,'state.json'),3000);
  const b=await start();t.after(()=>b.c.kill('SIGKILL'));const S=(await api('/api/summary')).j;assert.equal(S.counts.events,15,b.out());assert.equal(S.integrity.ok,true);assert.match(b.out(),/控え .* と追記の控え1件から、記録を戻しました（15件）/);assert.ok(fs.existsSync(path.join(home,'state.broken.json')));
});
