// ターマックス用サーバーの試験：不正アクセスの防止と、貼り付け→保存。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import http from 'node:http';
import {fileURLToPath} from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pages=JSON.parse(fs.readFileSync(path.join(root,'test/fixtures/pages.json')));

test('サーバー',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=String(20000+Math.floor(Math.random()*20000));
  const p=pages[0],now=new Date(Date.parse(p.close)-3600e3).toISOString();
  // グーグルの受け口と同じ動き（POST → 転送 → 結果）をする試験用の受け口
  let mockKey=null;const got=[];const pend=new Map();let n=0;
  const mock=http.createServer((q,s)=>{if(q.method==='POST'){let b='';q.on('data',c=>b+=c);q.on('end',()=>{const j=JSON.parse(b);if(!mockKey)mockKey=j.token;
    const out=j.token!==mockKey?{ok:false,error:'鍵が違います'}:j.ping?{ok:true,folder:'10_Ver5_自動保存'}:(got.push(j.name),{ok:true});const id=++n;pend.set(id,out);s.writeHead(302,{Location:'/echo?id='+id});s.end()})}
    else{s.writeHead(200,{'Content-Type':'application/json'});s.end(JSON.stringify(pend.get(+new URL(q.url,'http://x').searchParams.get('id'))))}});
  await new Promise(ok=>mock.listen(0,'127.0.0.1',ok));t.after(()=>mock.close());
  const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_TEST_NOW:now,KEIRIN_LOOP_MS:'500',KEIRIN_TEST_DRIVE:'1',PATH:'/nonexistent'}});
  t.after(()=>child.kill());
  await new Promise((ok,ng)=>{child.stdout.on('data',d=>String(d).includes('起動しました')&&ok());child.on('exit',c=>ng(Error('exit '+c)));setTimeout(()=>ng(Error('起動しない')),5000)});
  const base='http://127.0.0.1:'+port,token=fs.readFileSync(path.join(home,'token'),'utf8').trim();
  // 探索ループが回っても、記録（出来事）が変わらなければ state.json は書き直さない。ループの状態は loop.json に書く。
  assert.ok(fs.existsSync(path.join(home,'loop.json')),'探索ループの状態は別のファイル');
  const m0=fs.statSync(path.join(home,'state.json')).mtimeMs;await new Promise(r=>setTimeout(r,1500));
  assert.equal(fs.statSync(path.join(home,'state.json')).mtimeMs,m0,'記録が変わらない間は、記録全体を書き直さない');
  assert.equal((fs.statSync(path.join(home,'token')).mode&0o777).toString(8),'600');
  const post=(body,h={})=>fetch(base+'/api/paste',{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify(body)});
  assert.equal((await post({text:'x'})).status,403,'鍵なしは断る');
  assert.equal((await post({text:'x'},{'X-Keirin':'0000'})).status,403);
  assert.equal((await post({text:'x'},{'X-Keirin':token,Origin:'https://example.com'})).status,403,'他のサイトからは断る');
  const hostStatus=await new Promise(ok=>http.get({host:'127.0.0.1',port,path:'/api/summary',headers:{Host:'evil.example:'+port}},r=>{r.resume();ok(r.statusCode)}));
  assert.equal(hostStatus,403,'別の名前（なりすまし）は断る');
  assert.equal((await fetch(base+'/core/../server.mjs')).status,404);
  const html=await (await fetch(base+'/app/')).text();
  assert.ok(html.includes(token)&&html.includes('content="server"'));
  const api=(path,body,h={'X-Keirin':token})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify(body)});
  assert.equal((await api('/api/drive',{url:'https://example.com/exec'})).status,400,'受け口以外のアドレスは断る');
  assert.equal((await api('/api/drive',{url:'http://127.0.0.1:'+mock.address().port+'/exec'},{})).status,403,'鍵なしでは設定できない');
  const dr=await api('/api/drive',{url:'http://127.0.0.1:'+mock.address().port+'/exec'});
  assert.equal(dr.status,200);assert.equal((await dr.json()).folder,'10_Ver5_自動保存');
  assert.equal((fs.statSync(path.join(home,'drive.json')).mode&0o777).toString(8),'600');
  assert.equal((await fetch(base+'/app/drive-uketuke.gs')).headers.get('content-type'),'text/plain; charset=utf-8');
  const res=await post({text:p.card+'\n'+p.odds},{'X-Keirin':token,Origin:base});
  const j=await res.json();assert.equal(res.status,200,j.error);assert.equal(j.out.items[0].state,'予想');
  await new Promise(r=>setTimeout(r,1500));
  assert.equal((await fetch(base+'/api/summary')).status,403,'合言葉なしでは読めない');
  assert.equal((await fetch(base+'/api/summary',{headers:{'X-Keirin':token.slice(0,-1)+'x'}})).status,403,'違う合言葉では読めない');
  const s=await (await fetch(base+'/api/summary',{headers:{'X-Keirin':token}})).json();
  assert.ok(s.server.denied.count>=2,'断った回数を記録する');
  assert.equal(s.counts.events,1);assert.ok(s.learning.loop.rounds>=1);assert.equal(s.backup.driveReady,true);
  assert.ok(got.some(x=>/^keirin-v5_\d{4}-\d{2}-\d{2}\.json$/.test(x)),'ドライブの受け口に届く');
  assert.ok(fs.existsSync(path.join(home,'state.json')));
  assert.ok(fs.readdirSync(path.join(home,'backups')).some(f=>f.startsWith('keirin-v5_')));
  assert.equal((await fetch(base+'/api/export')).status,403,'合言葉なしでは書き出せない');
  const exp=await fetch(base+'/api/export',{headers:{'X-Keirin':token}});assert.match(exp.headers.get('content-disposition'),/attachment/);
  assert.equal((await exp.json()).format,'keirin-v5');
});
