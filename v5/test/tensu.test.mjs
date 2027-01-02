// 7.11.0：点数の上限なし。当たる見込みに、市場の見方を混ぜない。見込みの言いすぎは、自分の結果だけで直す
import test from 'node:test';
import assert from 'node:assert/strict';
import {erabu,skipDecision,validNerai,validPointStudy,imaNo,chijimu,validSkip} from '../core/hou.mjs';
import {erande,fueru,zenbu,MIX} from '../core/kumiai.mjs';
import {withPolicyDefaults,policyDefaults} from '../core/policy.mjs';
import {policyMoves} from '../core/moves.mjs';
import {replay,look,newBrain,learnOne} from '../core/brain.mjs';
import {Mikiwame} from '../core/mikiwame.mjs';
import {matomeru,pointCompare} from '../core/hantei.mjs';
import {aimOf} from '../core/miokuri.mjs';
import {System,emptyState} from '../core/system.mjs';
import '../auto/hontai.mjs';
import {world} from './world.mjs';
const W=world(130,{seed:41,shiki:true}),B=replay(W),HS=[...B.derived.values()].map(d=>d.lite?.hou).filter(H=>H?.nerai),now0='2027-01-31T00:00:00Z',near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<=e,a+' と '+b);

test('点数の上限なし：増える見込み（G）がいちばん高い所で止まる。途中で止めても、もっと足しても、G は上がらない。3点より多いレースがある',()=>{
  const p=withPolicyDefaults({miMin:.01,wakuMin:.2,houMin:.005}),kazu=[];
  for(const H of HS){const X=H.nerai,x=erande(X,p,p.obi,true,p.masu);if(!x.ids.length)continue;kazu.push(x.ids.length);const G=fueru(X,x.Z,x.ids,p.masu);near(x.G,G,1e-9);assert.ok(G>0&&G<=x.P+1e-9,'増える見込みは、当たる見込みより高くならない');for(let n=1;n<x.ids.length;n++)assert.ok(fueru(X,x.Z,x.ids.slice(0,n),p.masu)<=G+1e-9,n+'点で止めるより良い')}
  assert.ok(Math.max(...kazu)>3,kazu.join());assert.ok(new Set(kazu).size>=3,'レースごとに変わる');
  // 「増えた」とみなす倍率を上げると、点数は減る
  const avg=masu=>{let s=0,n=0;for(const H of HS){const x=erande(H.nerai,p,p.obi,false,masu);if(x.ids.length){s+=x.ids.length;n++}}return s/n};assert.ok(avg(1)>avg(1.5)&&avg(1.5)>avg(3),[avg(1),avg(1.5),avg(3)].join());
});
test('多い点数の予想も、正しい形で記録でき、読み直せる。決まりの点検も通る。一覧・成績の数え方もそろう',()=>{
  const s=new System(emptyState(now0),{now:()=>W[121].at});s.append('import',{from:'試験',races:W.slice(0,120)});s.rebuild();s.pol={...s.pol,miMin:.01,houMin:.005};s.brain.pol=s.pol;let n=0;
  for(const r of W.slice(121,129)){const {result,...o}=r;s.fix(o,undefined,o.at);const f=s.races.get(o.id).frozen;assert.ok(imaNo(f)&&validPointStudy(f)&&f.cap===f.tickets.length);if(f.tickets.length>3)n++;assert.equal(f.goal,s.pol.masu);s.append('result',{id:o.id,result:{...result,at:o.close}})}s.rebuild();assert.ok(n>=3,'4点以上 '+n);
  assert.deepEqual(s.kimari().filter(r=>r.bad.length),[]);assert.equal(s.verify().ok,true);const H=s.summary().hou,z=H.pointCompare;assert.equal(Object.values(z.tensu).reduce((a,b)=>a+b,0),8);assert.ok(H.all.se>=0);assert.ok(H.all.up<=H.all.hit);
  const v=s.screen().races.find(x=>x.tickets.length>3);assert.ok(v.G>0&&v.goal===s.pol.masu);
});
test('学習のループ：点数の上限は動かさない（上限なし）。「増えた」とみなす倍率は動かす。重みは0からでも動かせ、0にも戻れる',()=>{
  const M=policyMoves(policyDefaults,{},null),id=M.map(m=>m.id);assert.ok(!id.some(x=>x.startsWith('ptsCap')));assert.ok(id.includes('masu+')&&id.includes('masu-'));const up=M.find(m=>m.id==='modoB+').value;assert.equal(policyDefaults.modoB,0);assert.equal(up.modoB,.5);assert.equal(policyMoves(up,{},null).find(m=>m.id==='modoB-').value.modoB,0);assert.equal(withPolicyDefaults({masu:.2}).masu,1.5);assert.equal(withPolicyDefaults({masu:2}).masu,2);
});
test('市場に近づけない：来る見込みは、額の読みを消しても、1けたも変わらない。額の読みは、額の見込みだけに使う',()=>{
  const A=newBrain(),C=newBrain();C.nedan.look=()=>null;for(const r of W.slice(0,110)){learnOne(A,r);learnOne(C,r)}
  for(const r of W.slice(110)){const {result,...o}=r;void result;const a=look(A,o),c=look(C,o);assert.deepEqual([...a.q],[...c.q],'来る見込みは同じ');assert.ok(a.H.nerai.U&&!c.H.nerai.U);assert.deepEqual([...a.H.nerai.O],[...c.H.nerai.O]);assert.notDeepEqual([...zenbu(a.H.nerai).y],[...zenbu(c.H.nerai).y])}
  assert.equal(A.maze,undefined);
});
test('見込みの言いすぎ：自分の結果だけから直す。34％と見て30％なら、約9割にする。選ぶ組・点数・見送りは変えない',()=>{
  const M=new Mikiwame();assert.equal(M.hi1,1);for(let i=0;i<1000;i++){const a=M.naosu(new Float64Array(61),.34,['1-2-3']);M.learn({race:{date:'2027-01-02',venue:'試験'}},a,{k:'1-2-3',pay:1000,finish:(i%10<3?[1,2,3]:[4,5,6]).map((n,j)=>({rank:String(j+1),n}))})}near(M.hi1,(300+6)/(340+6),1e-6);
  const p=withPolicyDefaults({miMin:.01}),H=HS.find(H=>erabu(H,p)),a=erabu({...H,nerai:{...H.nerai,hi:1}},p),b=erabu({...H,nerai:{...H.nerai,hi:.9}},p);near(b.P,a.P*.9,1e-9);near(b.G,a.G*.9,1e-9);assert.deepEqual(a.tickets,b.tickets);const q={...p,miMin:.5},x=skipDecision({...H,nerai:{...H.nerai,hi:1}},q),y=skipDecision({...H,nerai:{...H.nerai,hi:.9}},q);assert.deepEqual(x,y);
});
test('運のゆれと、同じ買い方のまとめ方：戻りのゆれは、当たりの額がばらつくほど大きい。4点以上は、点数をそろえずに、帯の組み合わせでまとめる',()=>{
  const r=(back,stake=500)=>({n:5,hit:back>0,back,stake,P:.3,E:75}),a=matomeru([r(0),r(0),r(1500),r(500)]),b=matomeru([r(500),r(500),r(500),r(500)]);assert.equal(b.se,0);assert.ok(a.se>20);assert.equal(a.up,1);assert.equal(matomeru([]).se,undefined);
  const T=(...L)=>({tickets:L.map(band=>({band}))});assert.equal(aimOf(T('穴','穴','中穴')),'中穴・穴・穴');assert.equal(aimOf(T('穴','穴','穴','穴')),aimOf(T('穴','穴','穴','穴','穴','穴')));assert.notEqual(aimOf(T('穴','穴','穴','穴')),aimOf(T('穴','穴','穴','大穴')));
});
