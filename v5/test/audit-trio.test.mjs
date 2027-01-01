// Synthetic/local-only records; no external network or wagering actions.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {System,emptyState,VERSION} from '../core/system.mjs';
import {officialResult} from '../core/paste.mjs';
import {open,base} from './gamen.mjs';
import {world} from './world.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),p=JSON.parse(fs.readFileSync(path.join(root,'test/fixtures/pages.json')))[0];
const close=new Date(Date.parse(p.close)+9*3600e3).toISOString().slice(11,16),text=p.venue+'競輪場 '+p.grade+'\n'+p.round+'R 試験 発売締切 '+close+' 発走予定 '+close+'\n'+p.result;
const pre=new Date(Date.parse(p.close)-3600e3).toISOString(),post=new Date(Date.parse(p.close)+3600e3).toISOString(),now=()=>post;
const load=async()=>{
 const temp=new System(emptyState(pre),{now:()=>pre});await temp.paste(p.card+'\n'+p.odds);const r=temp.races.get(p.id);
 const f={...r.frozen,hou:'W',tickets:[{k:'W:2-3',q:.2,yen:250,e:50}],hantei:[{h:'W',P:.2,E:50,k:['W:2-3'],yen:250}],stake:100,P:.2,E:50,version:'7.1.7'};
 for(const k of ['nerai','pointStudy','reviewGate'])delete f[k];
 const s=new System(emptyState(pre),{now}),race={...r,frozen:f};s.append('predict',{race});const {result}=officialResult(text,[race],post);s.append('result',{id:p.id,result:{...result,pays:[],raw:'旧確定の記録'}});s.rebuild();return s;
};
test('旧方式の払戻待ちを古い日でも保持し、同一公式結果の再貼付だけで追記する。重複・矛盾を拒否',async()=>{
 const s=await load(),before=JSON.stringify(s.state.events);assert.equal(s.view(s.races.get(p.id)).status,'払戻待ち');
 s.append('import',{from:'試験',races:world(10,{start:Date.UTC(2027,0,1),every:1440})});s.rebuild();assert.ok(s.screen(1).races.some(x=>x.id===p.id&&x.status==='払戻待ち'));
 const n=s.state.events.length,old=s.state.events.slice(0,2),result=await s.paste(text);assert.equal(result.items[0].state,'払戻補完');assert.equal(result.items[0].race.status,'的中');assert.equal(result.items[0].race.back,250);assert.equal(s.state.events.length,n+1);assert.equal(s.state.events.at(-1).type,'fill');assert.equal(JSON.stringify(old),before);
 assert.equal(s.summary().hou.all.n,0);assert.equal(s.summary().mae.hit,1);assert.equal((await s.paste(text)).items[0].state,'照合済み');assert.equal(s.state.events.length,n+1);
 await assert.rejects(()=>s.paste(text+'\n'+text),/重複/);assert.equal(s.state.events.length,n+1);
 await assert.rejects(()=>s.paste(text.replace('4840円','4850円')),/登録済みの結果と異なる/);assert.equal(s.state.events.length,n+1);
 assert.equal(s.integrity.ok,true);assert.deepEqual(System.restore(JSON.parse(JSON.stringify(s.exportJSON())),{now}).races.get(p.id).result.pays,s.races.get(p.id).result.pays);
});
test('復元：別枝の追加払戻だけを同一確定結果へ復元し、原本・重複・矛盾を守る',async()=>{
 const s=await load(),base=JSON.parse(JSON.stringify(s.exportJSON())),branch=System.restore(JSON.parse(JSON.stringify(base)),{now});await branch.paste(text);
 s.append('import',{from:'試験',races:world(1,{seed:11,start:Date.UTC(2027,0,1)})});s.append('import',{from:'試験',races:world(1,{seed:12,start:Date.UTC(2027,0,2)})});s.rebuild();
 const J=JSON.parse(JSON.stringify(s.exportJSON())),m=System.merge(JSON.parse(JSON.stringify(J)),branch.state,{now});assert.equal(m.added.fills,1);assert.equal(m.sys.races.get(p.id).result.pays.find(([k])=>k==='W:2-3')[1],250);assert.deepEqual(m.sys.state.events.slice(0,J.events.length),J.events);assert.equal(m.sys.integrity.ok,true);
 const dup=System.merge(JSON.parse(JSON.stringify(m.sys.exportJSON())),branch.state,{now});assert.equal(dup.added.fills,undefined);assert.equal(dup.sys.state.events.length,m.sys.state.events.length);
 const bad=System.restore(JSON.parse(JSON.stringify(base)),{now});bad.append('fill',{id:p.id,paysAdd:[['W:1-2',999]]});bad.rebuild();const reject=System.merge(J,bad.state,{now});assert.equal(reject.added.fills,undefined);assert.equal(reject.sys.races.get(p.id).result.pays.length,0);
});
test('実サーバーAPI：古い払戻待ち・正しい再貼付・鍵なし拒否・重複抑止・保存原本',async t=>{
 const s=await load(),home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-audit-')),port=String(20000+Math.floor(Math.random()*20000));fs.writeFileSync(path.join(home,'state.json'),JSON.stringify(s.state));
 const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,KEIRIN_HOME:home,KEIRIN_PORT:port,KEIRIN_TEST_NOW:post,KEIRIN_LOOP_MS:'999999',KEIRIN_NO_UPDATE:'1',KEIRIN_NO_FETCH:'1',PATH:'/nonexistent'}});t.after(async()=>{if(child.exitCode==null&&child.signalCode==null){const exited=new Promise(resolve=>child.once('exit',resolve));child.kill();await exited}fs.rmSync(home,{recursive:true,force:true,maxRetries:3,retryDelay:100})});
 await new Promise((ok,ng)=>{child.stdout.on('data',d=>String(d).includes('起動しました')&&ok());child.on('exit',c=>ng(Error('exit '+c)));setTimeout(()=>ng(Error('起動しない')),20000).unref()});
 const token=fs.readFileSync(path.join(home,'token'),'utf8').trim(),url='http://127.0.0.1:'+port,headers={'X-Keirin':token},get=async p=>(await fetch(url+p,{headers})).json(),put=(h=headers)=>fetch(url+'/api/paste',{method:'POST',headers:{...h,'Content-Type':'application/json'},body:JSON.stringify({text})});
 const a=await get('/api/summary');assert.equal(a.version,VERSION);assert.ok(a.races.some(v=>v.id===p.id&&v.status==='払戻待ち'));
 assert.equal((await put({})).status,403);const resp=await put(),j=await resp.json();assert.equal(resp.status,200,j.error);assert.equal(j.out.items[0].state,'払戻補完');assert.equal(j.out.items[0].race.back,250);
 const n=j.summary.counts.events,j2=await (await put()).json();assert.equal(j2.summary.counts.events,n);assert.equal(j2.out.items[0].state,'照合済み');assert.equal((await get('/api/race?id='+encodeURIComponent(p.id))).back,250);const exp=await get('/api/export');assert.deepEqual(exp.events.slice(0,s.state.events.length),s.state.events);
});
test('実画面：旧払戻待ちを結果検索から開ける、成績0件でも仮想と明示',async()=>{
 const s=await load();s.append('import',{from:'試験',races:world(10,{start:Date.UTC(2027,0,1),every:1440})});s.rebuild();const a=await open({sums:{keirin:{...s.screen(1),...base()}},race:(_k,id)=>s.detail(id)});
 try{assert.match(await a.all('kekka'),/結果サイト検索.*前橋 10R/);assert.match(await a.all('seiseki'),/3連複・穴系3帯の仮想成績です（実購入0円）/)}finally{a.close()}
});
