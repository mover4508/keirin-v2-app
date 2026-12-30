// ターマックス用サーバーの試験：不正アクセスの防止と、貼り付け→保存。
import './mae-hou.mjs';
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
  fs.mkdirSync(path.join(home,'prefix/bin'),{recursive:true});fs.writeFileSync(path.join(home,'prefix/bin/keirin'),'# 前の版の命令');
  const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_TEST_NOW:now,KEIRIN_LOOP_MS:'500',KEIRIN_TEST_DRIVE:'1',PATH:'/nonexistent',PREFIX:path.join(home,'prefix')}});
  t.after(()=>child.kill());
  await new Promise((ok,ng)=>{child.stdout.on('data',d=>String(d).includes('起動しました')&&ok());child.on('exit',c=>ng(Error('exit '+c)));setTimeout(()=>ng(Error('起動しない')),5000)});
  const base='http://127.0.0.1:'+port,token=fs.readFileSync(path.join(home,'token'),'utf8').trim();
  // 学習のループが回っても、記録（出来事）が変わらなければ state.json は書き直さない。ループの状態は loop.json に書く。
  assert.ok(fs.existsSync(path.join(home,'loop.json')),'学習のループの状態は別のファイル');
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
  // 鍵の受け渡し（6.21.0）：画面が鍵をしまったら、もう配らない。keirin と打った直後（open の印）だけ、また配る
  {const page=async()=>(await (await fetch(base+'/app/')).text()).includes(token),paired=h=>fetch(base+'/api/paired',{method:'POST',headers:{'Content-Type':'application/json',...h},body:'{}'});
    assert.equal((await paired({})).status,403,'鍵を持たない相手は、しまい終えたと知らせられない');assert.equal(await page(),true);
    assert.equal((await paired({'X-Keirin':token})).status,200);assert.equal(await page(),false,'もう配らない');
    fs.writeFileSync(path.join(home,'open'),'');assert.equal(await page(),true,'keirin と打った直後は配る');const old=new Date(Date.now()-3*60e3);fs.utimesSync(path.join(home,'open'),old,old);assert.equal(await page(),false,'2分を過ぎたら配らない');
    fs.writeFileSync(path.join(home,'open'),'');await paired({'X-Keirin':token});assert.equal(await page(),false,'しまい終えたら、2分を待たずに閉じる');assert.equal((fs.statSync(path.join(home,'paired')).mode&0o777).toString(8),'600');
    assert.equal(fs.readFileSync(path.join(home,'prefix/bin/keirin'),'utf8'),fs.readFileSync(path.join(root,'keirin'),'utf8'),'命令は、起動したときにこの版のものへそろえる');
    // 命令を新しくできず、鍵を渡し直せないときは、配布を止めない
    fs.rmSync(path.join(home,'paired'));fs.writeFileSync(path.join(home,'prefix/bin/keirin'),'# 古い命令');assert.equal((await (await paired({'X-Keirin':token})).json()).ok,false);assert.equal(await page(),true);
    fs.copyFileSync(path.join(root,'keirin'),path.join(home,'prefix/bin/keirin'));await paired({'X-Keirin':token});assert.equal(await page(),false);
    const h=(await fetch(base+'/app/')).headers;assert.equal(h.get('cross-origin-resource-policy'),'same-origin');assert.equal(h.get('x-frame-options'),'DENY')}
  const api=(path,body,h={'X-Keirin':token})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify(body)});
  assert.equal((await api('/api/drive',{url:'https://example.com/exec'})).status,400,'受け口以外のアドレスは断る');
  assert.equal((await api('/api/drive',{url:'http://127.0.0.1:'+mock.address().port+'/exec'},{})).status,403,'鍵なしでは設定できない');
  const dr=await api('/api/drive',{url:'http://127.0.0.1:'+mock.address().port+'/exec'});
  assert.equal(dr.status,200);assert.equal((await dr.json()).folder,'10_Ver5_自動保存');
  assert.equal((fs.statSync(path.join(home,'drive.json')).mode&0o777).toString(8),'600');
  assert.equal((await fetch(base+'/app/drive-uketuke.gs')).headers.get('content-type'),'text/plain; charset=utf-8');
  await new Promise(r=>setTimeout(r,300));
  assert.equal(got.length,0,'記録が空のうちは、ドライブにも保存しない（入れ直した直後に控えを上書きしない）');
  const res=await post({text:p.card+'\n'+p.odds},{'X-Keirin':token,Origin:base});
  const j=await res.json();assert.equal(res.status,200,j.error);assert.equal(j.out.items[0].state,'予想');
  await new Promise(r=>setTimeout(r,1500));
  assert.equal((await fetch(base+'/api/summary')).status,403,'合言葉なしでは読めない');
  assert.equal((await fetch(base+'/api/summary',{headers:{'X-Keirin':token.slice(0,-1)+'x'}})).status,403,'違う合言葉では読めない');
  const s=await (await fetch(base+'/api/summary',{headers:{'X-Keirin':token}})).json();
  assert.ok(s.server.denied.count>=2,'断った回数を記録する');
  assert.equal(s.update.available,false,'新しい版を確かめられないときは、更新を出さない');
  assert.equal(s.counts.events,2,'はじめの学びの印と、予想');assert.equal(s.server.loopRest,true,'結果が少ないうちは、学習のループは休む');assert.equal(s.backup.driveReady,true);
  assert.ok(got.length&&got.every(x=>/^keirin-v5_(zenbu-1|sabun)_c[0-9a-f]{8}\.json$/.test(x))&&got[0].includes('zenbu-1'),'ドライブの受け口に、まず全部の控えが届く（記録の目印つき）');
  assert.ok(fs.existsSync(path.join(home,'state.json')));
  assert.ok(fs.readdirSync(path.join(home,'backups')).some(f=>f.startsWith('keirin-v5_')));
  assert.equal((await fetch(base+'/api/export')).status,403,'合言葉なしでは書き出せない');
  const exp=await fetch(base+'/api/export',{headers:{'X-Keirin':token}});assert.match(exp.headers.get('content-disposition'),/attachment/);
  assert.equal((await exp.json()).format,'keirin-v5');
  // 6.1.0：別の記録の控え（入れ直す前の記録）を、ファイルを選ばずにボタンだけで戻す。今の記録は足し合わせ、脇にも残す
  const q=pages[1];let clock=new Date(Date.parse(q.close)-3600e3).toISOString();
  const {System,emptyState}=await import('../core/system.mjs');
  const other=new System(emptyState(clock),{now:()=>clock});await other.paste(q.card+'\n'+q.odds);
  const bname='keirin-v5_2026-12-01T00-00-00-000Z_c'+other.chain+'.json';
  const before0=fs.readdirSync(path.join(home,'backups'));
  fs.writeFileSync(path.join(home,'backups',bname),JSON.stringify(other.exportJSON()));
  const s2=await (await fetch(base+'/api/summary',{headers:{'X-Keirin':token}})).json();
  assert.ok(s2.backup.files.some(f=>f.name===bname&&f.where==='termux'&&f.count===1),'戻せる控えとして出る（出来事の数つき）');
  // 6.1.1：名前に目印の無い古い形式の控えも、中身で記録を見分ける（今の記録の控えは出さない・別の記録の控えは隠さない）
  const curExport=await (await fetch(base+'/api/export',{headers:{'X-Keirin':token}})).text();
  fs.writeFileSync(path.join(home,'backups','keirin-v5_2026-12-17T08-38-00-000Z.json'),curExport);
  const olderOther=new System(emptyState(clock),{now:()=>clock});await olderOther.paste(pages[2].card+'\n'+pages[2].odds);
  fs.writeFileSync(path.join(home,'backups','keirin-v5_2026-12-15T08-00-00-000Z.json'),JSON.stringify(olderOther.exportJSON()));
  fs.writeFileSync(path.join(home,'backups','keirin-v5_2026-12-16T10-00-00-000Z.json'),JSON.stringify(new System(emptyState(clock),{now:()=>clock}).exportJSON()));
  const s3=await (await fetch(base+'/api/summary',{headers:{'X-Keirin':token}})).json();
  assert.ok(!s3.backup.files.some(f=>f.name==='keirin-v5_2026-12-17T08-38-00-000Z.json'),'今の記録の古い形式の控えは出さない');
  assert.ok(s3.backup.files.some(f=>f.name==='keirin-v5_2026-12-15T08-00-00-000Z.json'&&f.chain===olderOther.chain),'別の記録の古い形式の控えは出す');
  assert.ok(!s3.backup.files.some(f=>f.name==='keirin-v5_2026-12-16T10-00-00-000Z.json'),'中身が空の控えは出さない');
  for(const f of ['keirin-v5_2026-12-17T08-38-00-000Z.json','keirin-v5_2026-12-15T08-00-00-000Z.json','keirin-v5_2026-12-16T10-00-00-000Z.json'])fs.unlinkSync(path.join(home,'backups',f));
  assert.ok(s2.backup.files.every(f=>f.name===bname||!before0.includes(f.name)),'今の記録の控えは出さない');
  assert.equal((await api('/api/restore-local',{where:'termux',name:'../token'})).status,400,'控え以外のファイルは読まない');
  assert.equal((await api('/api/restore-local',{where:'termux',name:bname},{})).status,403,'合言葉なしでは戻せない');
  const before=fs.readdirSync(path.join(home,'backups')).filter(f=>f!==bname&&/_c[0-9a-f]{8}\.json$/.test(f));assert.ok(before.length>0);
  const rr=await api('/api/restore-local',{where:'termux',name:bname});const rj=await rr.json();
  assert.equal(rr.status,200,rj.error);assert.equal(rj.out.added.races,1);assert.equal(rj.summary.counts.races,2,'控えのレースと今のレースの両方');
  assert.ok(fs.readdirSync(home).some(f=>f.startsWith('state.before-restore-')),'戻す前の記録を残す');
  // 古い控えを消すのは同じ記録の控えだけ（戻す前の記録の控えは消さない）。何度保存しても、全部の控えは5つまで・差分は1つだけ（6.20.0）
  for(let i=0;i<35;i++)await api('/api/backup',{});
  for(const f of before)assert.ok(fs.existsSync(path.join(home,'backups',f)),'別の記録の控えは消さない：'+f);
  const kept=fs.readdirSync(path.join(home,'backups')).filter(f=>f.endsWith('_c'+other.chain+'.json')),full=kept.filter(f=>!f.includes('_sabun_'));
  assert.ok(full.length>=1&&full.length<=5,'全部の控えは5つまで '+full.length);assert.ok(kept.length-full.length<=1,'差分は1つ');
});

// 6.7.1：学習のループの記録（loop.json）を読み直しても、版の更新で変えた既定の後検証が消えない
test('サーバー：loop.json を読み直した後も、既定の変更の後検証を登録する（起点はその版で最初に予想した時点）',async t=>{
  const {System,emptyState}=await import('../core/system.mjs');
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=String(20000+Math.floor(Math.random()*20000));
  const p=pages[0],now=new Date(Date.parse(p.close)-3600e3).toISOString();
  const sys=new System(emptyState(now),{now:()=>now});await sys.paste(p.card+'\n'+p.odds);
  const st=structuredClone(sys.state);delete st.loop.applied;st.loop.post=[];
  fs.writeFileSync(path.join(home,'state.json'),JSON.stringify(st));
  fs.writeFileSync(path.join(home,'loop.json'),JSON.stringify({...st.loop,rounds:99}));
  const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_TEST_NOW:now,KEIRIN_LOOP_MS:'300',PATH:'/nonexistent'}});
  t.after(()=>child.kill());
  await new Promise((ok,ng)=>{child.stdout.on('data',d=>String(d).includes('起動しました')&&ok());child.on('exit',c=>ng(Error('exit '+c)));setTimeout(()=>ng(Error('起動しない')),5000)});
  const token=fs.readFileSync(path.join(home,'token'),'utf8').trim();
  const S=await (await fetch('http://127.0.0.1:'+port+'/api/summary',{headers:{'X-Keirin':token}})).json();
  const P=S.summary?.postChecks||S.postChecks;
  assert.ok(P.some(a=>/予想の混ぜ方.*6\.21\.0/.test(a.change)),JSON.stringify(P));assert.ok(!P.some(a=>/買う組の選び方|3連複/.test(a.change)),'前の買い方の変更は、もう点検しない（7.0.0）');
  await new Promise(r=>setTimeout(r,1500));
  const L=JSON.parse(fs.readFileSync(path.join(home,'loop.json'),'utf8'));
  assert.ok(L.applied?.includes('6.6.0')&&L.applied.includes('7.0.0-方式')&&L.houAt&&L.post.some(a=>a.change.includes('6.21.0')),'loop.json にも残る');
});

// 6.9.1：足した出来事は追記の控えに書き、記録全体は30分ごと。急に止まっても（強制終了）、次の起動で追記の控えからつなぐ
test('サーバー：追記の控え（events.add.jsonl）から記録をつなぐ',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=String(20000+Math.floor(Math.random()*20000));
  const p=pages[0],now=new Date(Date.parse(p.close)-3600e3).toISOString();
  const env={...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_TEST_NOW:now,KEIRIN_LOOP_MS:'600000',PATH:'/nonexistent'};
  const start=async()=>{const c=spawn(process.execPath,['server.mjs'],{cwd:root,env});let out='';c.stdout.on('data',d=>out+=d);
    await new Promise((ok,ng)=>{c.stdout.on('data',d=>String(d).includes('起動しました')&&ok());c.on('exit',x=>ng(Error('exit '+x)));setTimeout(()=>ng(Error('起動しない')),5000)});return {c,out:()=>out}};
  let s1=await start();t.after(()=>s1.c.kill('SIGKILL'));
  const base='http://127.0.0.1:'+port,token=fs.readFileSync(path.join(home,'token'),'utf8').trim();
  const r=await fetch(base+'/api/paste',{method:'POST',headers:{'Content-Type':'application/json','X-Keirin':token},body:JSON.stringify({text:p.card+'\n'+p.odds})});
  assert.equal(r.status,200);
  const st=JSON.parse(fs.readFileSync(path.join(home,'state.json'),'utf8'));
  assert.deepEqual(st.events.map(e=>e.type),['tane'],'記録全体はまだ書き直さない（はじめの学びの印だけ）');
  assert.equal(fs.readFileSync(path.join(home,'events.add.jsonl'),'utf8').trim().split('\n').length,1,'足した出来事は追記の控えへ');
  s1.c.kill('SIGKILL');await new Promise(r=>s1.c.on('exit',r));
  // 途中で切れた行があっても、つながる所までは使う
  fs.appendFileSync(path.join(home,'events.add.jsonl'),'{"seq":3,"pr');
  const s2=await start();t.after(()=>s2.c.kill('SIGKILL'));
  const sum=await (await fetch(base+'/api/summary',{headers:{'X-Keirin':token}})).json();
  assert.equal(sum.counts.events,2,'強制終了の後も、追記の控えから記録をつなぐ');assert.equal(sum.integrity.ok,true);
  assert.match(s2.out(),/追記の控えから1件/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home,'state.json'),'utf8')).events.length,2,'起動したら記録全体にまとめる');
  assert.equal(fs.readFileSync(path.join(home,'events.add.jsonl'),'utf8'),'');
});
// 6.12.3：サーバーが止まっていた間を記録する。終了の記録が無ければ「スマホに止められた可能性」、keirin stop・更新なら「止めた」
test('サーバー：止まっていた間を記録する（6.12.3）',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=String(20000+Math.floor(Math.random()*20000));
  const env={...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_LOOP_MS:'600000',PATH:'/nonexistent'};
  const start=async()=>{const c=spawn(process.execPath,['server.mjs'],{cwd:root,env});let out='';c.stdout.on('data',d=>out+=d);
    await new Promise((ok,ng)=>{c.stdout.on('data',d=>String(d).includes('起動しました')&&ok());c.on('exit',x=>ng(Error('exit '+x)));setTimeout(()=>ng(Error('起動しない')),5000)});return {c,out:()=>out}};
  const ago=m=>new Date(Date.now()-m*60e3).toISOString(),A=path.join(home,'alive.json');
  fs.writeFileSync(A,JSON.stringify({at:ago(60),clean:false}));
  const s1=await start();t.after(()=>s1.c.kill('SIGKILL'));
  const base='http://127.0.0.1:'+port,token=fs.readFileSync(path.join(home,'token'),'utf8').trim(),sum=async()=>(await fetch(base+'/api/summary',{headers:{'X-Keirin':token}})).json();
  let S=await sum();assert.equal(S.server.stops.length,1);assert.match(S.server.stops[0].how,/スマホに止められた/);assert.ok(Math.abs(S.server.stops[0].min-60)<=1);
  assert.match(s1.out(),/約60分止まっていた/);
  assert.ok(Date.now()-Date.parse(JSON.parse(fs.readFileSync(A,'utf8')).at)<10e3,'起動したら動いている印を書く');
  s1.c.kill('SIGTERM');await new Promise(r=>s1.c.on('exit',r));assert.equal(JSON.parse(fs.readFileSync(A,'utf8')).why,'signal');
  const a=JSON.parse(fs.readFileSync(A,'utf8'));assert.equal(a.clean,true,'止めたときは「止めた」と書く');
  fs.writeFileSync(A,JSON.stringify({...a,at:ago(10)}));
  const s2=await start();t.after(()=>s2.c.kill('SIGKILL'));
  S=await sum();assert.equal(S.server.stops.length,2);assert.match(S.server.stops[0].how,/止める合図で終わった（スマホの再起動・電源切れ/);
  // 止めた印（keirin stop）があれば、自分で止めたと分かる（6.25.0）
  const mark=path.join(path.dirname(A),'tometa');fs.writeFileSync(mark,'');s2.c.kill('SIGTERM');await new Promise(r=>s2.c.on('exit',r));assert.equal(JSON.parse(fs.readFileSync(A,'utf8')).why,'stop');fs.rmSync(mark);
  const s3=await start();t.after(()=>s3.c.kill('SIGKILL'));
  S=await sum();assert.equal(S.server.stops.length,2,'すぐ起動し直したとき（3分以内）は数えない');
  // 落ちて、すぐ起動し直したとき（6.59.0）：理由の手がかりを残す
  const O=()=>JSON.parse(fs.readFileSync(path.join(home,'ochita.json'),'utf8'));assert.equal(O().length,1,'終了の記録が無かった、初めの1回だけ。止める合図で終わったときは数えない');s3.c.kill('SIGKILL');await new Promise(r=>s3.c.on('exit',r));fs.writeFileSync(path.join(home,'server.log'),'1:00:00 競輪予想 Ver.0 を起動しました\nTypeError: 古い失敗\n2:00:00 競輪予想 Ver.1 を起動しました\nRangeError: ためし\n2:10:00 サーバーが止まりました（終了コード 1）。3秒後に起動し直します\n');
  const s4=await start();t.after(()=>s4.c.kill('SIGKILL'));await sum();const o=O();assert.equal(o.length,2);assert.match(o[0].手がかり,/RangeError: ためし.*終了コード 1/);assert.ok(!/古い失敗/.test(o[0].手がかり));
});
// 6.53.0：競艇版。押すまで何も取りに行かない。記録は別のフォルダ。合言葉の無い相手には渡さない
test('サーバー：競艇版の受け渡し（合言葉つき・はじめは切・入れても、ほかの競技は変わらない）',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=String(20000+Math.floor(Math.random()*20000)),c=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_LOOP_MS:'600000',KEIRIN_NO_FETCH:'1',KEIRIN_NO_UPDATE:'1',PATH:'/nonexistent'}});t.after(()=>c.kill('SIGKILL'));
  await new Promise((ok,ng)=>{c.stdout.on('data',d=>String(d).includes('起動しました')&&ok());setTimeout(()=>ng(Error('起動しない')),8000)});
  const base='http://127.0.0.1:'+port,H={'X-Keirin':fs.readFileSync(path.join(home,'token'),'utf8').trim(),'Content-Type':'application/json'},get=async u=>(await fetch(base+u,{headers:H})).json();
  assert.equal((await fetch(base+'/api/fune/summary')).status,403);const a=await get('/api/fune/summary');assert.deepEqual([a.sport,a.fetch.cfg.enabled,a.fune,a.auto],['fune',false,true,true]);assert.equal((await get('/api/summary')).fune,true);
  const s=await (await fetch(base+'/api/fune/fetch',{method:'POST',headers:H,body:'{"enabled":true}'})).json();assert.equal(s.fetch.cfg.enabled,true);assert.equal((await get('/api/auto/summary')).fetch.cfg.enabled,false);assert.equal((await get('/api/summary')).fetch.cfg.enabled,false);
  // 全競技のまとめ（6.64.0）：どの競技の画面にも、同じものを渡す
  {const z=(await get('/api/summary')).zentai;assert.deepEqual(z.rows.map(r=>[r.k,r.name,r.on,r.today.n,r.next]),[['keirin','競輪',false,0,null],['auto','オート',false,0,null],['fune','競艇',true,0,null],['keiba','中央競馬',false,0,null],['chihou','地方競馬',false,0,null]]);assert.deepEqual((await get('/api/keiba/summary')).zentai.all,{n:0,hit:0,stake:0,back:0});assert.equal((await fetch(base+'/zentai.mjs')).status,404)}
  assert.equal((await (await fetch(base+'/api/fune/export',{headers:H})).json()).format,'keirin-fune-pack');const bad=await fetch(base+'/api/fune/import',{method:'POST',headers:H,body:'{"format":"keirin-v5"}'});assert.equal(bad.status,400);assert.match((await bad.json()).error,/競艇の控えではありません/);
  // 中央競馬（6.55.0）も、同じ形の入口。はじめは切
  assert.equal((await fetch(base+'/api/keiba/summary')).status,403);{const k=await get('/api/keiba/summary');assert.deepEqual([k.sport,k.fetch.cfg.enabled,k.keiba,k.fune],['keiba',false,true,true]);assert.equal((await fetch(base+'/keiba/toru.mjs')).status,404)}{const k=await get('/api/chihou/summary');assert.deepEqual([k.sport,k.fetch.cfg.enabled,k.chihou,k.fetch.cfg.gapMs>=60e3],['chihou',false,true,true]);assert.equal((await fetch(base+'/chihou/toru.mjs')).status,404);assert.equal((await fetch(base+'/api/chihou/summary')).status,403)}
  assert.ok(fs.existsSync(path.join(home,'fune'))&&fs.existsSync(path.join(home,'keiba')));assert.equal((await fetch(base+'/fune/toru.mjs')).status,404,'中の仕組みは配らない');assert.equal((await fetch(base+'/api/boat/summary',{headers:H})).status,404);
});
// 6.51.0：はじめての人だけ「切」から始める。前から使っている人（様子の控えがある）は、入れたままにする
test('サーバー：前から使っている人のオートの自動取得は、新しい版にしても入ったまま',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=String(20000+Math.floor(Math.random()*20000));fs.mkdirSync(path.join(home,'auto'));fs.writeFileSync(path.join(home,'auto','toru.json'),JSON.stringify({on:true}));
  const c=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_LOOP_MS:'600000',KEIRIN_NO_FETCH:'1',KEIRIN_NO_UPDATE:'1',PATH:'/nonexistent'}});t.after(()=>c.kill('SIGKILL'));
  await new Promise((ok,ng)=>{c.stdout.on('data',d=>String(d).includes('起動しました')&&ok());setTimeout(()=>ng(Error('起動しない')),8000)});
  const H={'X-Keirin':fs.readFileSync(path.join(home,'token'),'utf8').trim()};assert.equal((await (await fetch('http://127.0.0.1:'+port+'/api/auto/summary',{headers:H})).json()).fetch.cfg.enabled,true);
});
// 6.27.0：オートレース版は、同じサーバーの中で動き、記録を分ける。合言葉の無い相手には渡さない
test('サーバー：オートレース版の受け渡し（合言葉つき・記録は別のフォルダ・入と切・戻す）',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-')),port=String(20000+Math.floor(Math.random()*20000)),c=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_LOOP_MS:'600000',KEIRIN_NO_FETCH:'1',KEIRIN_NO_UPDATE:'1',PATH:'/nonexistent'}});t.after(()=>c.kill('SIGKILL'));
  await new Promise((ok,ng)=>{c.stdout.on('data',d=>String(d).includes('起動しました')&&ok());setTimeout(()=>ng(Error('起動しない')),8000)});
  const base='http://127.0.0.1:'+port,H={'X-Keirin':fs.readFileSync(path.join(home,'token'),'utf8').trim(),'Content-Type':'application/json'};
  assert.equal((await fetch(base+'/api/auto/summary')).status,403,'合言葉が無ければ断る');
  assert.equal((await (await fetch(base+'/api/summary',{headers:H})).json()).auto,true);
  const a=await (await fetch(base+'/api/auto/summary',{headers:H})).json();assert.equal(a.sport,'auto');assert.equal(a.stats.live.n,0);assert.equal(a.fetch.cfg.enabled,false,'はじめての人は、押すまで取りに行かない（6.51.0）');assert.equal(a.auto,true);assert.ok(a.server&&a.backup&&a.rules.some(r=>r.of==='オート'));
  const set=async b=>(await fetch(base+'/api/auto/fetch',{method:'POST',headers:H,body:JSON.stringify(b)})).json();assert.equal((await set({enabled:false})).fetch.cfg.enabled,false);
  // 決める時刻と「記録だけ」は、競輪と共通。入・切は別
  {const x=await set({leadLast:10,kiroku:false});assert.deepEqual([x.fetch.cfg.leadLast,x.fetch.cfg.kiroku,x.fetch.cfg.enabled],[10,false,false]);const k=(await (await fetch(base+'/api/summary',{headers:H})).json()).fetch.cfg;assert.deepEqual([k.leadLast,k.kiroku,k.enabled],[10,false,false]);const e=(await set({enabled:true})).fetch.cfg.enabled;assert.equal(e,true);assert.equal((await (await fetch(base+'/api/summary',{headers:H})).json()).fetch.cfg.enabled,false,'オートを入れても、競輪は入らない')}
  assert.equal((await fetch(base+'/api/auto/export')).status,403);assert.equal((await (await fetch(base+'/api/auto/export',{headers:H})).json()).format,'keirin-auto-pack');
  const bad=await fetch(base+'/api/auto/import',{method:'POST',headers:H,body:'{"format":"keirin-v5"}'});assert.equal(bad.status,400);assert.match((await bad.json()).error,/オートレースの控えではありません/);
  assert.ok(fs.existsSync(path.join(home,'auto')));assert.equal((await fetch(base+'/auto/kiroku.mjs')).status,404,'中の仕組みは配らない');
});
