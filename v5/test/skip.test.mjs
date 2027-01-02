import test from 'node:test';
import assert from 'node:assert/strict';
import {System,emptyState,VERSION} from '../core/system.mjs';
import {neraiTable,skipDecision,validSkip,validPointStudy,sorotta,chijimu,SKIP_REASON} from '../core/hou.mjs';
import {houRules,pointCompare} from '../core/hantei.mjs';
import {withPolicyDefaults} from '../core/policy.mjs';
import {carsOf,keyHou} from '../core/houshiki.mjs';
// 着順 O の、全部の方式の払戻。k の組だけ pay 円、ほかは100円
const zenPays=(O,k,pay)=>[keyHou('S',O),keyHou('E',O.slice(0,2)),keyHou('Q',O.slice(0,2)),keyHou('W',[O[0],O[1]]),keyHou('W',[O[0],O[2]]),keyHou('W',[O[1],O[2]])].map(x=>[x,x===k?pay:100]);
import {world} from './world.mjs';
import {screen} from './dom.mjs';
import {MI_OK,aimOf,evidenceRows,reviewGate} from '../core/miokuri.mjs';
import {detail,yousu,raceRow} from '../app/race.mjs';
import {fuda} from '../app/fuda.mjs';
import {clean} from './gamen.mjs';

const SET=[];for(let a=0;a<5;a++)for(let b=a+1;b<6;b++)for(let c=b+1;c<7;c++)SET.push([a,b,c]);
// どの組も、安くしか戻らない表
const yasui=()=>({S:[.75,-2.5,0,0,.8,75,1],R:[.75,-2.5,0,0,.8,75,1],E:[.75,-2.5,0,0,.8,75,1],Q:[.75,-2.5,0,0,.8,75,1],W:[.75,-2.5,0,0,.8,75,1]});
test('候補がない見送り：全部の組の額を正しく計算できて、穴が1つも無い場合だけ0点。データ欠損や他競技は見送りにしない',()=>{
 const O=new Array(210).fill(1/210),H={sport:null,n:7,kubun:{type:'標準',P:[.2,.5,.3],cuts:[400,1300]},nerai:neraiTable(O,SET,[1,2,3,4,5,6,7],yasui())},p={...withPolicyDefaults({}),honYen:2400};
 const d=skipDecision(H,p);assert.ok(d);assert.equal(d.miokuri.reason,SKIP_REASON);
 for(const x of [{...H,nerai:{...H.nerai,total:H.nerai.total-1}},{...H,nerai:{...H.nerai,O:H.nerai.O.map((v,i)=>i?v:Infinity)}},{...H,sport:'auto'},{...H,nerai:null}])assert.equal(skipDecision(x,p),null);
 const f=chijimu({hou:d.h,nerai:d.nerai,miokuri:d.miokuri,type:H.kubun.type,kubun:H.kubun,hantei:d.hantei,goal:1,tickets:d.tickets,P:0,G:0,E:0,stars:1,starValue:0,cap:3,top:[],lead:[],learned:1});
 assert.ok(validSkip(f));assert.ok(sorotta(f));assert.equal(f.stake,0);assert.deepEqual(houRules([{f,label:'試験',late:false}],true).flatMap(r=>r.bad),[]);assert.ok(!validPointStudy(f));
 for(const k of ['miokuri','nerai','tickets','hantei','stake']){const x={...f};delete x[k];assert.equal(validSkip(x),false);assert.equal(sorotta(x),false)}
});
test('新しい見送りを通常の記録・朝予想・照合・復元・成績・画面で区別する',()=>{
 const [w]=world(1,{seed:15,shiki:true}),{result,...r}=w;let now=r.at;
 const S=new System(emptyState(now),{now:()=>now});S.brain.hou.shiki=()=>yasui().S;S.pol={...S.pol,honYen:2400};S.brain.pol=S.pol;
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
 const A=new System(emptyState(r.at),{now:()=>r.at});A.brain.hou.shiki=()=>yasui().S;A.pol={...A.pol,honYen:2400};A.brain.pol=A.pol;assert.deepEqual(A.yosouAsa([{r}],'試験'),[r.id]);assert.ok(validSkip(A.races.get(r.id).frozen));
});

test('自動取得の実際の入口で見送り：結果照合し、欠車による対象外とは区別する',async()=>{
 const fs=await import('node:fs'),K=await import('../core/kdreams.mjs'),F=n=>fs.readFileSync(new URL('./fixtures/'+n,import.meta.url),'utf8');
 const ref=K.parseIndex(F('kdreams-index-2026-12-10.html'),'2026-12-10').races[0],c=K.parseCard(F('kdreams-card-toyohashi1.html'),ref);
 let now='2026-12-10T11:20:00Z';const S=new System(emptyState(now),{now:()=>now});
 S.brain.hou.shiki=()=>yasui().S;S.pol={...S.pol,honYen:2400};S.brain.pol=S.pol;
 const o=await S.autoRace(c,null,{url:K.cardURL(ref),code:ref.code});
 assert.equal(o.state,'予想');assert.equal(o.race.miokuri.reason,SKIP_REASON);assert.equal(o.race.stake,0);assert.equal(S.races.get(ref.id).frozen.tickets.length,0);
 const bad={...c,round:c.round+1,riders:c.riders.slice(0,3)};assert.equal((await S.autoRace(bad,null,{})).state,'対象外');
 now='2026-12-10T12:30:00Z';const out=S.autoResult(ref.id,K.parseResult(F('kdreams-result-toyohashi1.html')));
 assert.equal(out.state,'照合');assert.equal(out.race.status,'見送り');assert.equal(out.race.stake,0);
 assert.equal(S.summary().hou.all.n,0);assert.equal(S.summary().hou.skipped,1);assert.equal(S.summary().learning.meta.races,1);
 assert.equal((await S.autoRace(c,null,{code:ref.code})).state,'記録済み');
});

test('見送り判定は確定済みの同じ版・設定・点数・穴系帯だけ：将来結果や違う区分を混ぜず、仮想予想を変えない',()=>{
 const [w]=world(1,{seed:15,shiki:true}),{result,...r}=w,S=new System(emptyState(r.at),{now:()=>r.at});
 S.pol={...S.pol,houMin:1e-4};S.brain.pol=S.pol;S.fix(r,null,r.at);const f=S.races.get(r.id).frozen,g=f.reviewGate,a=aimOf(f),at=new Date(Date.parse(r.close)+36e5).toISOString();
 assert.equal(g.kind,MI_OK);assert.equal(g.aim,a);assert.equal(g.decision,'記録だけ');assert.ok(g.reasons.includes('INSUFFICIENT_HISTORY'));assert.equal(g.observed.n,0);assert.equal(g.actualStake,0);assert.ok(f.tickets.length>0);
 const c0=carsOf(f.tickets[0].k),nokori=[1,2,3,4,5,6,7].filter(n=>!c0.includes(n)),jun=[...c0,...nokori].slice(0,3),proof={...result,kind:'normal',k:[...jun].sort((a,b)=>a-b).join('-'),pay:500,finish:jun.map((n,i)=>({rank:i+1,n})),pays:zenPays(jun,f.tickets[0].k,f.stake*3),at:new Date(Date.parse(r.close)+600000).toISOString()};
 const win=(id,extra={})=>({...r,id,frozen:f,result:proof,...extra});
 const rows=Array.from({length:5},(_,i)=>win('good-'+i));
 rows.push(win('future',{result:{...proof,at}}),win('other',{frozen:{...f,reviewGate:{...g,policy:'other'}}}),win('aim',{frozen:{...f,reviewGate:{...g,aim:'大穴・大穴'}}}),win('late',{frozen:{...f,at:r.close}}),win('refund',{result:{...proof,refund:[1]}}));
 assert.deepEqual(evidenceRows(rows,g.policy,at,a).map(x=>x.id),Array.from({length:5},(_,i)=>'good-'+i));
 const before=JSON.stringify(f),low=reviewGate(rows,g.policy,at,{...f,E:80}),high=reviewGate(rows,g.policy,at,{...f,E:110});
 assert.equal(low.decision,'記録だけ');assert.ok(low.reasons.includes('ESTIMATE_NOT_ABOVE_COST'));assert.equal(high.decision,'比較専用');assert.equal(high.actualStake,0);assert.deepEqual(high.reasons,['RESEARCH_ONLY']);
 const losing=reviewGate(rows.slice(0,5).map(x=>({...x,result:{...x.result,pays:zenPays(jun,f.tickets[0].k,100)}})),g.policy,at,{...f,E:110});
 if(f.stake>100)assert.ok(losing.reasons.includes('HISTORICAL_RETURN_NOT_ABOVE_COST'));
 assert.equal(losing.actualStake,0);
 assert.equal(JSON.stringify(f),before);assert.equal(yousu({...S.view(S.races.get(r.id)),reviewGate:high},{fetch:{cfg:{enabled:true,kiroku:false},done:[r.id]}},Date.parse(r.at)).buy,false);
});

test('新しい競輪の見送り判定では通知設定が入でも実購入を勧めない（既存の設定値を保つ）',async t=>{
 const {keirinHi}=await import('./hi.mjs'),x=keirinHi(t,{places:['熊本'],rounds:1,seed:5,kiroku:false});
 const auto=x.sys.autoRace.bind(x.sys);x.sys.autoRace=async(...args)=>{const o=await auto(...args);if(o.race)o.race={...o.race,stars:5};return o};
 await x.until('11:25');
 const r=[...x.sys.races.values()][0];assert.ok(r?.frozen?.reviewGate);assert.equal(r.frozen.reviewGate.actualStake,0);assert.equal(x.fetch().cfg.kiroku,false);assert.deepEqual(x.told,[]);assert.ok(r.result);
});
