// 6.51.0：自己点検（決まりと実際の数のずれを、自分で見つけて直す）と、案の公平な比べ方
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {System,emptyState} from '../core/system.mjs';
import {tenken,runTenken,reach,TENKEN} from '../core/tenken.mjs';
import {measureModel} from '../core/loop.mjs';
import {lossSteps} from '../core/brain.mjs';
import {rng} from '../core/explore.mjs';
import {world} from './world.mjs';
System.guard=true;
const T0='2026-12-28T00:00:00Z',mk=(n,seed,f=x=>x)=>{const s=new System(emptyState(T0),{now:()=>T0});s.append('import',{from:'試験',races:world(n,{seed}).map(x=>({...f(x),source:'v5'}))});s.rebuild();return s},by=(L,id)=>L.find(x=>x.id===id);
const withSz=seed=>{const r=rng(seed);return x=>({...x,riders:x.riders.map(y=>({...y,sz:{c:1+Math.floor(r()*4),t:Math.floor(r()*5),l:[Math.floor(r()*5),6]}}))})};

test('自己点検：正常なときは、外れと言わない（10通りの記録）。記録が少ないうちは「まだ」',()=>{
  let bad=[],n=0,off=0;for(let k=1;k<=10;k++){const L=tenken(mk(130,k*3));for(const x of L)if(x.ok!==null){n++;if(!x.ok)x.id==='are'?off++:bad.push(k+x.name+x.now)}}
  assert.ok(n>=25,'点検した数 '+n);assert.deepEqual(bad,[]);
  // 荒れの割合は、学び始めの時期は本当に少なくなる（予想が急に変わるため）。だから、ここだけは見つかってよい
  assert.ok(off>0,'学び始めの、荒れの少なさを見つける');
  const few=tenken(mk(8,5));assert.ok(few.every(x=>x.ok===null||x.id==='todoku'),JSON.stringify(few));assert.deepEqual(tenken(new System(emptyState(T0),{now:()=>T0})).map(x=>x.ok),[null,null,null,null,null,null]);
});
test('自己点検：荒れと出す割合が決まりから外れたら、比べる相手を直近に変えて、記録に残す。同じ直しは1回だけ。直ったら「元に戻った」と残す',()=>{
  const s=mk(130,18),was=s.pol.typeWin,x=by(tenken(s),'are');assert.equal(x.ok,false);assert.equal(x.fix.value.typeWin,Math.max(40,Math.round(was/2)));
  const n0=s.adoptions.length,e=s.exploreOnce();assert.match(e.text,/自己点検で直した：荒れと出す割合/);assert.equal(s.pol.typeWin,50);assert.equal(s.adoptions.length,n0+1);assert.match(s.state.events.at(-1).data.change,/決まり（全体の約33％）から外れていた/);
  const T=s.state.loop.tenken;assert.equal(T.log.length,1);assert.ok(T.bad.are);
  // 同じ記録のまま何度回しても、点検は1回だけ
  assert.equal(runTenken(s,()=>assert.fail('2回目')),null);
  // 後検証で前の値に戻ったとき：外れたままでも、同じ直しはくり返さない
  s.pol={...s.pol,typeWin:was};T.n=-1;T.ver=null;assert.equal(runTenken(s,()=>assert.fail('同じ直しは、くり返さない')),null);assert.ok(T.bad.are);
  // 決まりどおりに戻ったら、そう残す
  const real=s.outcome.bind(s);s.outcome=p=>new Map([...real(p)].map(([id,o],i)=>[id,{...o,stake:i%3?0:200}]));T.n=-1;T.ver=null;assert.equal(runTenken(s,()=>assert.fail('直ったら、もう変えない')),null);assert.equal(T.bad.are,undefined);assert.match(T.log.at(-1).text,/元に戻った/);
  // 結果が10レース増えたら、また点検する
  const at=T.n;s.append('import',{from:'試験',races:world(130+TENKEN.every,{seed:18}).slice(130)});s.rebuild();runTenken(s,()=>{});assert.equal(T.n,at+TENKEN.every);
  assert.ok(s.summary().tenken.list.length===6&&s.summary().tenken.log.length>=2);assert.ok(s.verify().ok!==false);
});
test('自己点検：取っているのに使えていない材料を、抜いてみて見つける（6.44.0で、選手コメントが買い目に届いていなかった実物の形）',()=>{
  const s=mk(120,9,withSz(3)),R=[...s.races.values()];assert.ok(reach(s.brain,R).filter(x=>x.ok!==null).every(x=>x.ok));assert.equal(by(tenken(s),'todoku').ok,true);
  s.brain.kiki.mix=p=>Float64Array.from(p);const x=by(tenken(s),'todoku');assert.equal(x.ok,false);assert.match(x.now,/選手コメントなどが、使えていない/);
  const T=s.state.loop;runTenken(s,()=>assert.fail('自動では直せない'));assert.match(T.tenken.log.at(-1).text,/作り手/);
});
test('案の比べ方：今の予想と、何も変えない案は、同じ点になる（材料が入っていても公平）。オッズを使わないときは、予想だけの当てる力で比べる',()=>{
  const s=mk(120,11,withSz(4)),g=lossSteps(s.frozenRaces(),s.cfg);let x;while(!(x=g.next()).done);
  const m=measureModel(s.brain.loss,x.value,null,true);assert.ok(m.n>=100);assert.equal(m.same,true,'差 '+m.mean);assert.equal(m.beat,false);assert.ok(s.brain.loss.some(l=>Math.abs(l.raw-l.model)>1e-6),'材料は予想に効いている');
});
