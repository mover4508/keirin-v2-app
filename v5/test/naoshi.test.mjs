// 6.40.0：見込みの直し（作り物のレース）
import './mae-hou.mjs';
import test from './mae.mjs';
import assert from 'node:assert/strict';
import {Naoshi,naoX} from '../core/naoshi.mjs';
import {aimPick,aimScore,aimOf,withPolicyDefaults,policyDefaults} from '../core/policy.mjs';
import {policyMoves} from '../core/moves.mjs';
import {policyOutcome,rng} from '../core/explore.mjs';
import {replay,predict} from '../core/brain.mjs';
import {System,emptyState} from '../core/system.mjs';
import {world} from './world.mjs';
System.guard=true;
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
test('見込みの直し：記録が無ければ直さない。票が少ないほど甘い世界では、その甘さを学んで直す',()=>{
  const N=new Naoshi(),r=rng(3),g=()=>r()+r()+r()+r()-2;assert.equal(N.say(naoX(92,1e5,.2),92),92);
  const make=()=>{const v=Math.exp(11.5+1.2*g()),fav=.1+.3*r(),true_=80+8*g(),said=true_+(v<8e4?12:2)+10*g();return {x:naoX(said,v,fav),said,real:true_,v}};
  for(let i=0;i<250;i++){const a=make();N.add(a.x,a.said,a.real)}
  const T=Array.from({length:300},make),b=T.map(a=>Math.abs(a.said-a.real)),c=T.map(a=>Math.abs(N.say(a.x,a.said)-a.real));assert.ok(mean(c)<.7*mean(b),mean(b).toFixed(1)+'→'+mean(c).toFixed(1));
  // 良く見えたレースを選んだときの甘さ（選んだことによる甘さ）も、ほぼ消える
  const top=f=>[...T].sort((p,q)=>f(q)-f(p)).slice(0,100),s0=top(a=>a.said),s1=top(a=>N.say(a.x,a.said));assert.ok(mean(s0.map(a=>a.said-a.real))>8);assert.ok(Math.abs(mean(s1.map(a=>N.say(a.x,a.said)-a.real)))<2);assert.ok(mean(s1.map(a=>a.real))>=mean(s0.map(a=>a.real)));
  assert.ok(N.say(naoX(95,3e4,.2),95)<N.say(naoX(95,4e5,.2),95),'票が少ないほど、大きく下げる');
  const C=N.copy();C.add(naoX(90,1e5,.2),90,20);assert.equal(N.n,250);assert.equal(C.n,251);N.add([1,2,3],NaN,5);assert.equal(N.n,250,'値が無いレースは学ばない');
});
test('見込みの直し：本番と試算は同じ答え。切れば前と同じ選び方になる。画面の見込みは直した値',()=>{
  const W=world(130,{seed:31}),go=p=>{const B=replay(W,{pol:p});return [B,policyOutcome(B.derived,p,W.map(r=>r.id))]},on=withPolicyDefaults({}),off=withPolicyDefaults({aimNao:false});assert.equal(policyDefaults.aimNao,true);
  for(const p of [on,off]){const [B,o]=go(p);let n=0;for(const [id,d] of B.derived){const x=o.get(id);if(!x)continue;n++;assert.equal(x.tk,d.decision.tickets.map(t=>t.k).join(' '))}assert.ok(n>80);assert.ok(B.nao.n>40)}
  const [B]=go(on),keys=['1-2-3','1-2-4','1-2-5','1-3-4'],q=Float64Array.from([.5,.08,.06,.05]),L={keys,odds:[2,12,15,20],oc:[2,12,15,20],pm:[.375,.0625,.05,.0375],cum:[0,.4,.5,.6],cuts:[430,1400],ana:900,big:1e9,dmed:1,honest:1,p3:true,tv:2e4},a=aimPick(L,q,on);
  assert.ok(a.said>0&&a.ix.length>0);assert.equal(aimOf(L,q,on),aimScore(a,L,on,null));assert.equal(aimScore(a,L,off,B.nao),aimScore(a,L,off,null),'切っているときは、直さない');
  const f=predict(B,{...W.at(-1),result:undefined});assert.ok(f.nao>.3&&f.nao<2);assert.ok(policyMoves(on).some(m=>m.id==='aimNao.false'&&m.value.aimNao===false));assert.ok(policyMoves(off).some(m=>m.id==='aimNao.true'));
});
test('見込みの直し：既定の変更として登録し、変えた後の新しい結果で前と比べる',()=>{
  const at='2026-12-28T00:00:00Z',s=new System(emptyState(at),{now:()=>at});s.append('import',{from:'試験',races:world(40,{seed:5})});s.rebuild();const st=structuredClone(s.state);st.loop.applied=st.loop.applied.filter(x=>x!=='6.40.0');st.loop.post=[];
  const t=new System(st,{now:()=>at}),p=t.state.loop.post.find(a=>a.byVersion==='6.40.0');assert.ok(p);assert.equal(p.prev.aimNao,false);assert.equal(p.value.aimNao,true);
});
