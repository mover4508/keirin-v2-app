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
  const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_TEST_NOW:now,KEIRIN_LOOP_MS:'500',PATH:'/nonexistent'}});
  t.after(()=>child.kill());
  await new Promise((ok,ng)=>{child.stdout.on('data',d=>String(d).includes('起動しました')&&ok());child.on('exit',c=>ng(Error('exit '+c)));setTimeout(()=>ng(Error('起動しない')),5000)});
  const base='http://127.0.0.1:'+port,token=fs.readFileSync(path.join(home,'token'),'utf8').trim();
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
  const res=await post({text:p.card+'\n'+p.odds},{'X-Keirin':token,Origin:base});
  const j=await res.json();assert.equal(res.status,200,j.error);assert.equal(j.out.items[0].state,'予想');
  await new Promise(r=>setTimeout(r,1500));
  const s=await (await fetch(base+'/api/summary')).json();
  assert.equal(s.counts.events,1);assert.ok(s.learning.loop.rounds>=1);assert.equal(s.backup.driveReady,false);
  assert.ok(fs.existsSync(path.join(home,'state.json')));
  assert.ok(fs.readdirSync(path.join(home,'backups')).some(f=>f.startsWith('keirin-v5_')));
  const exp=await fetch(base+'/api/export');assert.match(exp.headers.get('content-disposition'),/attachment/);
  assert.equal((await exp.json()).format,'keirin-v5');
});
