// 7.0.0：1レースのくわしい中身は、押したときに1レースずつ取りに行く（一覧は軽くする）。どの競技も、鍵が無ければ渡さない。無いレースは、そう言う
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {keirinHi,funeHi} from './hi.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
test('サーバー：一覧には、くわしい中身を入れない。1レースずつの受け口は、競輪も競艇も同じ形。鍵が無ければ断る',async t=>{
  const x=await funeHi(t,{people:80,cast:()=>403});await x.until('11:40');x.A.save();x.A.stop();const k=keirinHi(t,{day:'2026-12-29',home:x.home});await k.until('11:40');fs.writeFileSync(path.join(x.home,'state.json'),JSON.stringify(k.sys.state));
  const port=String(20000+Math.floor(Math.random()*20000)),child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,KEIRIN_HOME:x.home,KEIRIN_PORT:port,KEIRIN_TEST_NOW:x.now(),KEIRIN_LOOP_MS:'999999',KEIRIN_NO_UPDATE:'1',KEIRIN_NO_FETCH:'1',PATH:'/nonexistent'}});t.after(()=>child.kill());
  await new Promise((ok,ng)=>{child.stdout.on('data',d=>String(d).includes('起動しました')&&ok());child.on('exit',c=>ng(Error('exit '+c)));setTimeout(()=>ng(Error('起動しない')),20000).unref()});
  const token=fs.readFileSync(path.join(x.home,'token'),'utf8').trim(),get=(p,h={'X-Keirin':token})=>fetch('http://127.0.0.1:'+port+p,{headers:h}),S=await (await get('/api/summary')).json(),F=await (await get('/api/fune/summary')).json();
  assert.equal(S.races.length,k.sys.races.size);assert.ok(F.races.length>=36);for(const v of [...S.races,...F.races]){assert.ok(v.hou&&v.type&&v.tickets.length&&v.stars);for(const q of ['riders','hantei','top','ooda','pays'])assert.equal(v[q],undefined,q)}assert.ok(JSON.stringify(F.races).length/F.races.length<900,'1レース '+Math.round(JSON.stringify(F.races).length/F.races.length)+'文字');
  const a=S.races[0].id,b=F.races[0].id;for(const [p,id] of [['/api/race?id=',a],['/api/fune/race?id=',b]]){const r=await get(p+encodeURIComponent(id)),v=await r.json();assert.equal(r.status,200);assert.equal(v.id,id);assert.ok((p.startsWith('/api/fune')?v.hantei.length>=5:v.hou==='R'&&v.hantei.length===1)&&v.ooda.区分の判別&&v.kubun.P.length===3);
    for(const h of [{},{'X-Keirin':'ちがう鍵'.length+'x'}])assert.equal((await get(p+encodeURIComponent(id),h)).status,403);const ng=await get(p+encodeURIComponent('2026-01-01|無い場|1'));assert.ok(ng.status>=400);assert.match((await ng.json()).error,/そのレースの記録がありません/)}
  assert.equal((await (await get('/api/fune/race?id='+encodeURIComponent(b))).json()).riders.length,6);assert.ok(F.zentai.rows.find(r=>r.k==='fune').all.n>0&&F.zentai.rows.find(r=>r.k==='keirin').all.n>0,'全競技の合計は、方式と区分を判別した予想だけを数える');
});
