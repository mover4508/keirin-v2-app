// 起動まわりの試験（6.21.0）：入口を先に開けてから記録を読む・二重に起動しても記録に触らない・命令（keirin）は入口が開いてから画面を開く・止まっているときの案内
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),pages=JSON.parse(fs.readFileSync(path.join(root,'test/fixtures/pages.json')));
const wait=ms=>new Promise(r=>setTimeout(r,ms)),freePort=()=>new Promise(ok=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>ok(String(port)))})});
const open=port=>new Promise(ok=>{const c=net.connect(+port,'127.0.0.1');c.on('connect',()=>{c.destroy();ok(true)});c.on('error',()=>ok(false))});

test('起動：記録を読み終わる前に開いても断らず、読み終わってから答える。二重に起動しても記録に触らない',async t=>{
  const {System,emptyState}=await import('../core/system.mjs');
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=await freePort(),p=pages[0],now=new Date(Date.parse(p.close)-3600e3).toISOString();
  const sys=new System(emptyState(now),{now:()=>now});await sys.paste(p.card+'\n'+p.odds);
  // 記録のファイルを「書き手が来るまで読めない管」にして、読み終わる前の状態を確実に作る
  const pipe=path.join(home,'state.json');execFileSync('mkfifo',[pipe]);
  const env={...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_TEST_NOW:now,KEIRIN_LOOP_MS:'600000',KEIRIN_NO_FETCH:'1',KEIRIN_NO_UPDATE:'1',PREFIX:''};
  const child=spawn(process.execPath,['server.mjs'],{cwd:root,env});let out='';child.stdout.on('data',d=>out+=d);t.after(()=>child.kill('SIGKILL'));
  for(let i=0;i<500&&!await open(port);i++)await wait(20);
  assert.ok(await open(port),'入口は、記録を読み終わる前に開く');
  let done=false;const get=fetch('http://127.0.0.1:'+port+'/app/').then(r=>{done=true;return r});await wait(400);
  assert.equal(done,false,'読み終わるまで待たせる');assert.ok(!out.includes('起動しました'));
  await fs.promises.writeFile(pipe,JSON.stringify(sys.state));const r=await get;
  assert.equal(r.status,200);assert.match(await r.text(),/content="server"/);assert.match(out,/起動しました[\s\S]*1件の出来事/);
  const at=()=>['state.json','loop.json','events.add.jsonl'].map(f=>{try{return fs.statSync(path.join(home,f)).mtimeMs}catch{return null}}),before=at();
  const two=spawn(process.execPath,['server.mjs'],{cwd:root,env}),code=await new Promise(ok=>two.on('exit',ok));
  assert.equal(code,3);assert.deepEqual(at(),before,'もう動いているときは、記録に触る前に終わる');
});

test('終わる合図：保存先が使えないときでも、必ず終わる（6.63.0）',async t=>{
  // 保存先の場所に、同じ名前のファイルを置いて、使えなくする（消すだけだと、動いているサーバーが作り直すことがある）
  for(const sig of ['SIGTERM','SIGINT']){const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=await freePort(),child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_LOOP_MS:'600000',KEIRIN_NO_FETCH:'1',KEIRIN_NO_UPDATE:'1',PREFIX:''}});let out='';child.stdout.on('data',d=>out+=d);t.after(()=>child.kill('SIGKILL'));
    for(let i=0;i<500&&!/起動しました/.test(out);i++)await wait(20);assert.match(out,/起動しました/);for(let i=0;i<100;i++)try{fs.rmSync(home,{recursive:true,force:true});fs.writeFileSync(home,'');break}catch{await wait(20)}const end=new Promise(ok=>child.on('exit',ok));child.kill(sig);assert.equal(await Promise.race([end,wait(8000).then(()=>'終わらない')]),0);assert.match(out,/終わる前の保存に失敗しました/)}
});

test('命令（keirin）：入口が開いてから画面を開き、止められる',{skip:!['bash','pgrep','pkill','nohup','seq'].every(c=>{try{execFileSync('sh',['-c','command -v '+c],{stdio:'pipe'});return true}catch{return false}})},async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=await freePort(),bin=path.join(home,'prefix/bin'),say=path.join(home,'opened');
  fs.mkdirSync(bin,{recursive:true});fs.mkdirSync(path.join(home,'keirin-app'));fs.symlinkSync(root,path.join(home,'keirin-app/v5'));
  const stub=(n,body)=>fs.writeFileSync(path.join(bin,n),'#!/usr/bin/env bash\n'+body+'\n',{mode:0o755});stub('termux-wake-lock',':');stub('termux-wake-unlock',':');
  stub('termux-open-url','if (exec 3<>"/dev/tcp/127.0.0.1/$KEIRIN_PORT") 2>/dev/null; then echo "開いている $1" >> "'+say+'"; else echo "閉じている $1" >> "'+say+'"; fi');
  const env={...process.env,HOME:home,PREFIX:path.join(home,'prefix'),PATH:bin+':'+process.env.PATH,KEIRIN_PORT:port,KEIRIN_NO_FETCH:'1',KEIRIN_NO_UPDATE:'1',KEIRIN_LOOP_MS:'600000'};delete env.KEIRIN_HOME;
  const run=(...a)=>execFileSync('bash',[path.join(root,'keirin'),...a],{env,timeout:40000,stdio:['ignore','pipe','pipe']}).toString();
  t.after(()=>{try{run('stop')}catch{}});
  assert.match(run(),/起動中です/);assert.equal(fs.readFileSync(say,'utf8').trim(),'開いている http://127.0.0.1:'+port+'/app/');
  assert.ok(fs.existsSync(path.join(home,'keirin-data/open')),'画面に鍵を渡してよい印を付ける');
  run();assert.equal(fs.readFileSync(say,'utf8').trim().split('\n').length,2,'動いているときは、画面だけ開き直す');
  run('stop');await wait(1500);assert.equal(await open(port),false,'止まる（見張り役も起動し直さない）');
});

test('見回り（6.23.0）：keirin で15分ごとの見回りを予約し、丸ごと止められても起動し直す。keirin stop で予約も消える。追加アプリが返事をしなくても、起動は待たされない',{skip:!['bash','pgrep','pkill','nohup','seq','timeout'].every(c=>{try{execFileSync('sh',['-c','command -v '+c],{stdio:'pipe'});return true}catch{return false}})},async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=await freePort(),prefix=path.join(home,'prefix'),bin=path.join(prefix,'bin'),calls=path.join(home,'yoyaku'),mark=path.join(home,'keirin-data/mimawari'),boot=path.join(home,'.termux/boot/keirin'),lines=()=>{try{return fs.readFileSync(calls,'utf8').trim().split('\n')}catch{return []}};
  fs.mkdirSync(bin,{recursive:true});fs.mkdirSync(path.join(home,'keirin-app'));fs.symlinkSync(root,path.join(home,'keirin-app/v5'));
  const stub=(n,body)=>fs.writeFileSync(path.join(bin,n),'#!/usr/bin/env bash\n'+body+'\n',{mode:0o755});for(const n of ['termux-wake-lock','termux-wake-unlock','termux-open-url'])stub(n,':');stub('termux-job-scheduler','echo "$*" >> "'+calls+'"');fs.copyFileSync(path.join(root,'keirin'),path.join(bin,'keirin'));fs.chmodSync(path.join(bin,'keirin'),0o755);
  const env={...process.env,HOME:home,PREFIX:prefix,PATH:bin+':'+process.env.PATH,KEIRIN_PORT:port,KEIRIN_NO_FETCH:'1',KEIRIN_NO_UPDATE:'1',KEIRIN_LOOP_MS:'600000',KEIRIN_ALIVE_MS:'300'};delete env.KEIRIN_HOME;
  const run=(...a)=>execFileSync('bash',[path.join(bin,'keirin'),...a],{env,timeout:40000,stdio:['ignore','pipe','pipe']}).toString(),pids=what=>{try{return execFileSync('pgrep',['-f',home+'/keirin-app/v5/'+what]).toString().trim().split('\n').map(Number)}catch{return []}},until=async f=>{for(let i=0;i<300&&!await f();i++)await wait(50);return f()};
  t.after(()=>{try{run('stop')}catch{}});run();
  assert.ok(await until(()=>fs.existsSync(mark)),'予約できた印');assert.match(lines()[0],/--job-id 5555 --script \S+\/mimawari\.sh --period-ms 900000 --persisted true/);assert.equal(fs.readlinkSync(boot),home+'/keirin-app/v5/mimawari.sh','電源を入れ直したときの分');
  const token=()=>fs.readFileSync(path.join(home,'keirin-data/token'),'utf8').trim(),sum=async()=>(await fetch('http://127.0.0.1:'+port+'/api/summary',{headers:{'X-Keirin':token()}})).json();assert.deepEqual((await sum()).server.watch,{on:true,can:true});
  // スマホに眠らされていた間も残す
  const sv=pids('server.mjs').find(p=>!pids('supervise.sh').includes(p));process.kill(sv,'SIGSTOP');await wait(1600);process.kill(sv,'SIGCONT');assert.ok(await until(async()=>(await sum()).server.stops.some(s=>/眠っていた/.test(s.how))));
  // 見張り役ごと止められたあと、見回りが起動し直す。動いている間の見回りは何もしない
  const look=()=>execFileSync('bash',[path.join(root,'mimawari.sh')],{env,timeout:20000,stdio:'ignore'});look();assert.equal(pids('supervise.sh').length,1);
  for(const p of [...pids('supervise.sh'),...pids('server.mjs')])try{process.kill(p,'SIGKILL')}catch{}assert.ok(await until(async()=>!await open(port)));look();assert.ok(await until(()=>open(port)),'見回りで起動し直した');assert.match(fs.readFileSync(path.join(home,'keirin-data/server.log'),'utf8'),/見回り：止まっていたので、起動し直します/);
  run('stop');await wait(1200);assert.match(lines().at(-1),/--cancel --job-id 5555/);assert.ok(!fs.existsSync(mark)&&!fs.existsSync(boot),'止めたときは、見回りも止める');assert.equal(await open(port),false);
  look();run('yoyaku');await wait(800);assert.equal(await open(port),false,'自分で止めたあとは、見回りが来ても起動しない');assert.match(lines().at(-1),/--cancel/,'止めている間は、予約もしない');
  stub('termux-job-scheduler','sleep 60');const t0=Date.now();run();assert.ok(Date.now()-t0<9000,'返事が無くても、起動は待たされない '+(Date.now()-t0));await wait(300);assert.ok(!fs.existsSync(mark));
});

test('止まっているときの案内（sw.js）：日本語だけ・外とつながらない・鍵や記録を持たない・つながっている間は何もしない',async()=>{
  const src=fs.readFileSync(path.join(root,'app/sw.js'),'utf8'),on={};let up=true;
  const self={addEventListener:(k,f)=>on[k]=f,skipWaiting(){},clients:{claim:async()=>{}}};
  new Function('self','fetch','Response',src)(self,async()=>{if(!up)throw new TypeError('x');return 'もとの画面'},class{constructor(b,o){this.b=b;this.h=o.headers}});
  const go=async mode=>{let r;on.fetch({request:{mode},respondWith:x=>{r=x}});return await r};
  assert.equal(await go('navigate'),'もとの画面');assert.equal(await go('cors'),undefined,'画面を開くとき以外には関わらない');
  up=false;const page=await go('navigate');assert.match(page.b,/サーバーが止まっています/);assert.match(page.b,/keirin<\/code> と入力/);assert.equal(page.h['Content-Type'],'text/html; charset=utf-8');
  const text=page.b.replace(/<(style|script)>[\s\S]*?<\/\1>/g,'').replace(/<[^>]+>/g,' ').replace('keirin','');assert.ok(!/[A-Za-z]/.test(text),'画面に出る言葉は日本語だけ：'+text);
  assert.ok(!/https?:|KEIRIN_TOKEN|localStorage/.test(src),'外のアドレスも鍵も入れない');
});
