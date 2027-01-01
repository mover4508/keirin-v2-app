import test from 'node:test';
import assert from 'node:assert/strict';
import {System,emptyState,VERSION} from '../core/system.mjs';
import {neraiTable,skipDecision,validSkip,validPointStudy,sorotta,chijimu,SKIP_REASON} from '../core/hou.mjs';
import {houRules,pointCompare} from '../core/hantei.mjs';
import {withPolicyDefaults} from '../core/policy.mjs';
import {world} from './world.mjs';
import {screen} from './dom.mjs';
import {detail,yousu,raceRow} from '../app/race.mjs';
import {fuda} from '../app/fuda.mjs';
import {clean} from './gamen.mjs';

test('候補がない見送り：全3連複を正しく計算できた場合だけ0点。データ欠損や他競技は見送りにしない',()=>{
 const rows=[];for(let a=1;a<=7;a++)for(let b=a+1;b<=7;b++)for(let c=b+1;c<=7;c++)rows.push({k:[a,b,c].join('-'),p:1/35,yen:300,e:70});
 const H={sport:null,n:7,kubun:{type:'標準',P:[.2,.5,.3],cuts:[400,1300]},nerai:neraiTable(rows,.42)},p=withPolicyDefaults({});
 const d=skipDecision(H,p);assert.ok(d);assert.equal(d.miokuri.reason,SKIP_REASON);
 for(const x of [{...H,nerai:neraiTable(rows.slice(1),.42)},{...H,nerai:neraiTable(rows.map((x,i)=>i?x:{...x,yen:Infinity}),.42)},{...H,sport:'auto'},{...H,nerai:neraiTable(rows.map((x,i)=>({...x,yen:300+i*100})),.42)}])assert.equal(skipDecision(x,p),null);
 const f=chijimu({hou:d.h,nerai:d.nerai,miokuri:d.miokuri,type:H.kubun.type,kubun:H.kubun,hantei:d.hantei,goal:1,tickets:d.tickets,P:0,G:0,E:0,stars:1,starValue:0,cap:3,top:[],lead:[],learned:1});
 assert.ok(validSkip(f));assert.ok(sorotta(f));assert.equal(f.stake,0);assert.deepEqual(houRules([{f,label:'試験',late:false}],true).flatMap(r=>r.bad),[]);assert.ok(!validPointStudy(f));
 for(const k of ['miokuri','nerai','tickets','hantei','stake']){const x={...f};delete x[k];assert.equal(validSkip(x),false);assert.equal(sorotta(x),false)}
});
test('新しい見送りを通常の記録・朝予想・照合・復元・成績・画面で区別する',()=>{
 const [w]=world(1,{seed:15,shiki:true}),{result,...r}=w;let now=r.at;
 const S=new System(emptyState(now),{now:()=>now});S.brain.hou.yen=()=>300;
 const o=S.fix(r,null,now);assert.equal(o.state,'予想');let race=S.races.get(r.id),f=race.frozen;assert.ok(validSkip(f));assert.equal(f.version,VERSION);assert.equal(o.race.stake,0);assert.equal(o.race.status,'結果待ち');assert.equal(o.race.legacyForecast,undefined);assert.ok(o.race.miokuri);
 assert.equal(S.screen().pending[0].miokuri.reason,SKIP_REASON);
 assert.ok(S.kimari().every(x=>!x.bad.length));assert.equal(S.summary().hou.skipWaiting,1);
 const scr=screen(),old=[globalThis.document,globalThis.Node];globalThis.document=scr.document;globalThis.Node=scr.Node;
 try{const v=o.race;assert.match(fuda(v).textContent,/見送り：0点・0円/);assert.equal(yousu(v,{fetch:{cfg:{enabled:true,kiroku:false}}},Date.parse(now)).buy,false);clean(detail(v,{},Date.parse(now)).textContent)}finally{[globalThis.document,globalThis.Node]=old}
 now=result.at||new Date(Date.parse(r.close)+600000).toISOString();S.append('result',{id:r.id,result:{...result,at:now}});S.rebuild();
 race=S.races.get(r.id);assert.deepEqual(race.frozen,f);assert.equal(S.view(race).status,'見送り');assert.equal(S.view(race).back,0);assert.equal(S.ledger().length,0);
 const sum=S.summary();assert.equal(sum.hou.skipped,1);assert.equal(sum.hou.all.n,0);assert.equal(sum.hou.all.stake,0);assert.equal(sum.stats.live.n,0);assert.equal(sum.stats.live.skip,1);assert.equal(sum.hou.hazure.n,0);assert.equal(sum.learning.meta.races,1);
 assert.equal(sum.hou.pointCompare.skipped,1);assert.equal(sum.hou.pointCompare.legacy,0);assert.equal(sum.hou.pointCompare.n,0);
 const restore=System.restore(JSON.parse(JSON.stringify(S.exportJSON())),{now:()=>now});assert.equal(restore.integrity.ok,true);assert.deepEqual(restore.races.get(r.id).frozen,f);assert.equal(restore.view(restore.races.get(r.id)).status,'見送り');
 const A=new System(emptyState(r.at),{now:()=>r.at});A.brain.hou.yen=()=>300;assert.deepEqual(A.yosouAsa([{r}],'試験'),[r.id]);assert.ok(validSkip(A.races.get(r.id).frozen));
});

test('自動取得の実際の入口で見送り：結果照合し、欠車による対象外とは区別する',async()=>{
 const fs=await import('node:fs'),K=await import('../core/kdreams.mjs'),F=n=>fs.readFileSync(new URL('./fixtures/'+n,import.meta.url),'utf8');
 const ref=K.parseIndex(F('kdreams-index-2026-12-10.html'),'2026-12-10').races[0],c=K.parseCard(F('kdreams-card-toyohashi1.html'),ref);
 let now='2026-12-10T11:20:00Z';const S=new System(emptyState(now),{now:()=>now});
 S.brain.hou.yen=()=>300;
 const o=await S.autoRace(c,null,{url:K.cardURL(ref),code:ref.code});
 assert.equal(o.state,'予想');assert.equal(o.race.miokuri.reason,SKIP_REASON);assert.equal(o.race.stake,0);assert.equal(S.races.get(ref.id).frozen.tickets.length,0);
 const bad={...c,round:c.round+1,riders:c.riders.slice(0,3)};assert.equal((await S.autoRace(bad,null,{})).state,'対象外');
 now='2026-12-10T12:30:00Z';const out=S.autoResult(ref.id,K.parseResult(F('kdreams-result-toyohashi1.html')));
 assert.equal(out.state,'照合');assert.equal(out.race.status,'見送り');assert.equal(out.race.stake,0);
 assert.equal(S.summary().hou.all.n,0);assert.equal(S.summary().hou.skipped,1);assert.equal(S.summary().learning.meta.races,1);
 assert.equal((await S.autoRace(c,null,{code:ref.code})).state,'記録済み');
});
