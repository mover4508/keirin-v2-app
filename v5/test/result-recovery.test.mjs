// 7.1.5: synthetic data only; verify recovery queues without live web or purchase operations.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createToru as boat,CFG as BCFG} from '../fune/toru.mjs';
import {createToru as auto,CFG as ACFG,REV as AREV} from '../auto/toru.mjs';
import {createToru as central} from '../keiba/toru.mjs';
import {createToru as local,CFG as LCFG} from '../chihou/toru.mjs';
import {keibaWorld} from './keiba-world.mjs';
import {keibaSite} from './keiba-site.mjs';
import {links} from '../keiba/yomi.mjs';
import {chihouWorld} from './chihou-world.mjs';
import {chihouSite} from './chihou-site.mjs';
const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'result-recovery-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const day='2026-12-28',now=()=>day+'T12:00:00Z',past=()=>day+'T08:00:00Z',kako={has:()=>true,list:()=>[],clean(){},put(){},get(){throw Error('not required')}};
test('7.1.5：競艇は過去資料の収集が動いていても当日の確定結果を先に取得',t=>{
 const T=boat({dir:tmp(t),kako,now,rec:{ready:()=>true,lastDay:()=> '2026-12-27'}});
 const st=T._st();Object.assign(st,{day,picked:day,nen:{day,ng:{},fanN:0},fan:{v:2,next:'2027-02-01'},races:{x:{id:'x',date:day,close:past(),asa:true,first:past()}}});
 assert.equal(T._jobs()[0].kind,'result');st.count={day,n:BCFG.dailyMax};assert.ok(!T._jobs().some(j=>j.kind==='result'));
});
test('7.1.5：オートは旧版の未照合だけを復帰し、取得不可なら6時間待つ',async t=>{
 const dir=tmp(t),id=day+'|川口|1',clock=()=>day+'T13:45:00Z',x={id,code:'2',slug:'kawaguchi',place:'川口',no:1,date:day,close:past(),first:past(),last:past(),rtries:ACFG.resultTries,done:true};
 fs.writeFileSync(path.join(dir,'toru.json'),JSON.stringify({rev:AREV,on:true,day,places:[{name:'川口'}],todayAt:clock(),races:{[id]:x}}));
 let calls=0;const T=auto({dir,now:clock,K:{races:new Map([[id,{}]]),lacking:()=>[]},rec:{pending:k=>k===id,has:()=>true},sleep:async()=>{},fetchImpl:async url=>{calls++;return {ok:true,status:200,url,headers:{getSetCookie:()=>[]},text:async()=>url.endsWith('/race_info/RaceResult')?JSON.stringify({result:'Success',body:{}}):'<meta name="csrf-token" content="test-token">'} }});
 // The first try reopens the scheduler; the fixture page may be incomplete, never a final result.
 await T.tick();assert.equal(T._st().races[id].done,false);assert.equal(Date.parse(T._st().races[id].next)-Date.parse(clock()),6*3600e3);assert.ok(calls>0);const n=calls;await T.tick();assert.equal(calls,n);
});
test('7.1.5：中央競馬の保存済み日でも、公式一覧の未照合レースを再確認',async t=>{
 const W=keibaWorld({seed:5,places:[6]}),d='2026-12-26',S=keibaSite(W,{at:now()}),m=links(W.index('S',day)).find(x=>x.day===d&&x.code===6&&x.kind==='srl');assert.ok(m);
 const l=links(W.meet('S',d,6,()=>true)).find(x=>x.no===1&&x.kind==='sde');assert.ok(l);const id=d+'|'+m.venue+'|1';let n=0;
 const T=central({dir:tmp(t),kako,now:S.now,sleep:async()=>{},fetchImpl:S.f,rec:{ready:()=>true,lastDay:()=>d,pending:()=>[id],kekka:async(k,r)=>{assert.equal(k,id);assert.equal(r.state,'確定');n++;return {state:'照合'}}}});
 const st=T._st();Object.assign(st,{on:true,day,picked:day,S:{list:[{...m,link:m,L:{1:l}}]},sNext:'2027-01-01',Y:{done:true,two:true},D:{day,M:[],ready:true}});
 assert.ok(T._jobs().some(j=>j.kind==='repairRace'));await T.tick();assert.equal(n,1);assert.ok(!T._jobs().some(j=>j.kind==='repairRace'));
});
test('7.1.5：地方競馬の完了済み日でも、未照合レースだけを同じ公式IDから再確認',async t=>{
 const W=chihouWorld({seed:5,places:['大井'],races:3}),d='2026-12-27',S=chihouSite(W,{at:now()}),m=W.by.get(d)[0],r=m.races[0],id=d+'|'+m.venue+'|'+r.no;let n=0;
 const T=local({dir:tmp(t),kako,now:S.now,fetchImpl:S.f,rec:{ready:()=>true,lastDay:()=>d,pending:()=>[id],kekka:async(k,R)=>{assert.equal(k,id);assert.equal(R.state,'確定');n++;return {state:'照合'}}}});
 const st=T._st();Object.assign(st,{on:true,day,picked:day,robots:{day,text:''},old:[{day:d,k:true,M:[{code:m.code,venue:m.venue,id:m.id,L:{[r.no]:{start:r.start}}}]}],D:{day,M:[],ready:true,k:true}});
 await T.tick();assert.equal(n,1);assert.ok(T._st().recheck[id]);S.step(Math.ceil(LCFG.gap/1000)+1);await T.tick();assert.equal(n,1);
});
