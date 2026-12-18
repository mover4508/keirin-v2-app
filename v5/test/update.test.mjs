// 6.2.0：画面からの更新。新しい版があれば知らせ、押すと早送りで更新して、サーバーを終える（見張り役が新しい版で起動し直す）。記録には触れない。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const v5=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VERSION=/export const VERSION='([\d.]+)'/.exec(fs.readFileSync(path.join(v5,'core/system.mjs'),'utf8'))[1];

test('画面からの更新：新しい版を知らせ、早送りで更新して終える。記録は変えない',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-up-')),g=(cwd,...a)=>execFileSync('git',['-c','user.name=t','-c','user.email=t@t','-c','init.defaultBranch=main',...a],{cwd,stdio:'pipe'}).toString();
  const origin=path.join(tmp,'origin.git'),work=path.join(tmp,'work'),app=path.join(tmp,'app'),home=path.join(tmp,'data');
  g(tmp,'init','-q','--bare',origin);g(tmp,'clone','-q',origin,work);
  fs.cpSync(v5,path.join(work,'v5'),{recursive:true,filter:s=>!s.includes(path.sep+'node_modules')});
  g(work,'add','-A');g(work,'commit','-q','-m','今の版');g(work,'push','-q','origin','HEAD:main');
  g(tmp,'clone','-q','--depth','1','-b','main','file://'+origin,app);
  // ギットハブ側に新しい版が出る
  const sf=path.join(work,'v5/core/system.mjs');fs.writeFileSync(sf,fs.readFileSync(sf,'utf8').replace("VERSION='"+VERSION+"'","VERSION='99.0.0'"));
  g(work,'commit','-q','-am','新しい版');g(work,'push','-q','origin','HEAD:main');
  const port=String(20000+Math.floor(Math.random()*20000));
  const child=spawn(process.execPath,[path.join(app,'v5/server.mjs')],{env:{...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_LOOP_MS:'60000',PREFIX:''}});
  t.after(()=>child.kill());
  let out='';child.stdout.on('data',d=>out+=d);
  await new Promise((ok,ng)=>{child.stdout.on('data',d=>String(d).includes('起動しました')&&ok());setTimeout(()=>ng(Error('起動しない '+out)),8000)});
  const base='http://127.0.0.1:'+port,token=fs.readFileSync(path.join(home,'token'),'utf8').trim(),H={'X-Keirin':token,'Content-Type':'application/json'};
  const before=fs.readFileSync(path.join(home,'state.json'),'utf8');
  assert.equal((await fetch(base+'/api/update',{method:'POST',body:'{}'})).status,403,'合言葉なしでは更新できない');
  const c=await (await fetch(base+'/api/update-check',{method:'POST',headers:H,body:'{}'})).json();
  assert.equal(c.update.current,VERSION);assert.equal(c.update.latest,'99.0.0');assert.equal(c.update.available,true);
  const exited=new Promise(ok=>child.on('exit',code=>ok(code)));
  const r=await fetch(base+'/api/update',{method:'POST',headers:H,body:'{}'});assert.equal(r.status,200,JSON.stringify(await r.clone().json().catch(()=>null)));
  assert.equal(await exited,0,'更新したら終える（見張り役が起動し直す）');
  assert.match(fs.readFileSync(path.join(app,'v5/core/system.mjs'),'utf8'),/VERSION='99\.0\.0'/,'新しい版になる');
  assert.equal(JSON.parse(fs.readFileSync(path.join(home,'state.json'),'utf8')).events.length,JSON.parse(before).events.length,'記録はそのまま');
  // 6.7.2：見張り役なしで動いていても、更新のあと新しい版で起動し直す（見張り役を自分で起動してから終える）
  t.after(()=>{for(const f of ['v5/supervise.sh','v5/server.mjs'])try{execFileSync('pkill',['-f',path.join(app,f)])}catch{}});
  let ver=null;for(let i=0;i<60&&ver!=='99.0.0';i++){await new Promise(r=>setTimeout(r,500));try{ver=(await (await fetch(base+'/api/summary',{headers:H})).json()).version}catch{}}
  assert.equal(ver,'99.0.0','見張り役が新しい版で起動し直す');
});
