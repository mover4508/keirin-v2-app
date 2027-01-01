// 7.1.10: frozen same-cohort point comparison is independent of live point cap.
import test from 'node:test';
import assert from 'node:assert/strict';
import {neraiTable,erabu,validPointStudy,validNerai} from '../core/hou.mjs';
import {pointCompare} from '../core/hantei.mjs';
import {withPolicyDefaults} from '../core/policy.mjs';
import {System,emptyState,VERSION} from '../core/system.mjs';
import {world} from './world.mjs';
const rows=[];for(let a=1;a<=7;a++)for(let b=1;b<=7;b++)for(let c=1;c<=7;c++)if(a!==b&&b!==c&&a!==c)rows.push({k:'S:'+a+'>'+b+'>'+c,p:.03,yen:600+rows.length*50,e:80});
// 結果：k は3連単の組。3連複の払戻は、いつも500円
const kati=(k,pay)=>{const c=k.slice(2).split('>').map(Number);return {k:[...c].sort((a,b)=>a-b).join('-'),pay:500,pays:[[k,pay]],finish:c.map((n,i)=>({rank:i+1,n}))}};
const H={sport:null,n:7,kubun:{type:'標準'},list:[],nerai:neraiTable(rows,.42)};
const fAt='2026-12-20T00:00:00Z',close='2026-12-20T01:00:00Z',rAt='2026-12-20T01:10:00Z';
const make=(cap=1)=>{const d=erabu(H,withPolicyDefaults({ptsCap:cap,houMin:1e-4,honYen:600}));return {...d,hou:d.h,at:fAt,cap,stake:100*d.tickets.length}};
test('点数比較：同じ予想時点の対象3帯から1・2・3点案をそれぞれ固定。点数上限はそのまま、比較案は本予想を変更しない',()=>{
 const f=make(1);assert.ok(validPointStudy(f));assert.equal(f.tickets.length,1);assert.deepEqual(f.pointStudy.plans.map(x=>x.n),[1,2,3]);assert.ok(f.pointStudy.plans.every(x=>validNerai({...f,tickets:x.tickets})));
 const g=make(3);assert.ok(validPointStudy(g));assert.deepEqual(g.pointStudy,f.pointStudy);
 const x=structuredClone(f);x.pointStudy.plans[0].tickets[0].band='本命';assert.equal(validPointStudy(x),false);
 const y=structuredClone(f);y.pointStudy.plans[2].tickets.pop();assert.equal(validPointStudy(y),false);
 assert.equal(erabu({...H,sport:'auto',list:[H.nerai.list]},withPolicyDefaults({}))?.pointStudy,undefined);
 const one=neraiTable(rows.slice(0,2),.42),d=erabu({...H,nerai:one},withPolicyDefaults({ptsCap:3,houMin:1e-4,honYen:600}));
 assert.equal(d.pointStudy.plans.length,1);assert.ok(validPointStudy({...d,hou:d.h,cap:3}));
});
test('点数比較：同じ確定済み2件の組と払戻だけで照合し、未来・旧予想・未確定・返還・候補不足は算入しない',()=>{
 const f=make(),rs=f.pointStudy.plans,ns=[1,2,3,4,5,6,7],mk=(id,k,pay,over={})=>({id,source:'v5',n:7,ns,close,frozen:f,result:{kind:'normal',...kati(k,pay),at:rAt,officialClose:close},...over});
 const one=mk('a',rs[0].tickets[0].k,900),two=mk('b',rs[2].tickets[2].k,1300),old=mk('c',rows[0].k,100,{frozen:{...f,pointStudy:undefined}}),late=mk('d',rows[0].k,100,{frozen:{...f,at:close}}),
  wait=mk('e',rows[0].k,100,{result:null}),refund=mk('f',rows[0].k,100,{result:{...one.result,kind:'excluded'}}),
  legacy=mk('g',rows[0].k,100,{frozen:{...f,nerai:undefined}}),bad=mk('h',rows[0].k,100,{result:{...one.result,pay:undefined}}),
  wrong=mk('i',rows[0].k,100,{result:{...one.result,finish:[{rank:1,n:7},{rank:2,n:6},{rank:3,n:5}]}}),
  short=neraiTable(rows.slice(0,2),.42),d=erabu({...H,nerai:short},withPolicyDefaults({ptsCap:3,houMin:1e-4,honYen:600})),incomplete=mk('j',rows[0].k,100,{frozen:{...d,hou:d.h,cap:3,at:fAt,stake:100*d.tickets.length}});
 const nashi=mk('k',rows[0].k,100,{result:{...one.result,pays:[['W:1-2',200]]}}),rin3=mk('l',rows[0].k,100,{frozen:{...f,hou:'R'}}); // 3連単の払戻がまだ無い・前の方式
 const before=JSON.stringify([one,two]),z=pointCompare([one,two,old,late,wait,refund,legacy,bad,wrong,incomplete,nashi,rin3,one]);
 assert.equal(z.n,2);assert.equal(z.missing,1);assert.equal(z.pending,1);assert.equal(z.excluded,1);assert.equal(z.legacy,2);assert.equal(z.incomplete,1);assert.equal(z.unverified,4);
 assert.deepEqual(z.plans.map(x=>x.n),[2,2,2]);for(const x of z.plans){const T=rs[x.points-1].tickets,back=[one,two].reduce((a,r)=>a+(T.some(t=>t.k===r.result.pays[0][0])?r.result.pays[0][1]:0),0);assert.equal(x.back,back);assert.equal(x.stake,200*x.points);assert.equal(x.net,back-x.stake)}
 assert.equal(JSON.stringify([one,two]),before);
 assert.equal(pointCompare([mk('z',rows[0].k,100,{sport:'fune'})]).n,0);
});
test('点数比較：新規記録に先に3案を保存し、朝の記録と復元でも保持。旧予想への表示は旧方式のまま',()=>{
 const [w]=world(1,{seed:15,shiki:true}),{result,...r}=w,s=new System(emptyState(fAt),{now:()=>r.at});s.pol={...s.pol,houMin:1e-4};s.brain.pol=s.pol;
 s.fix({...r,id:'2026-12-20|試験|1'},undefined,r.at);const race=s.races.get('2026-12-20|試験|1'),f=race.frozen;
 assert.equal(f.version,VERSION);assert.ok(validPointStudy(f));assert.ok(s.view(race).pointStudy);
 const old={...race,frozen:{...f,nerai:undefined,pointStudy:undefined,version:'7.1.7'}};assert.equal(s.view(old).legacyForecast,true);
 const restored=System.restore(JSON.parse(JSON.stringify(s.exportJSON())),{now:()=>r.at});assert.deepEqual(restored.races.get(race.id).frozen.pointStudy,f.pointStudy);assert.equal(restored.integrity.ok,true);
 const s2=new System(emptyState(fAt),{now:()=>r.at});s2.pol={...s2.pol,houMin:1e-4};s2.brain.pol=s2.pol;const a={...r,id:'2026-12-20|試験|2'};assert.equal(s2.yosouAsa([{r:a}],'試験').length,1);assert.ok(validPointStudy(s2.races.get(a.id).frozen));
});
