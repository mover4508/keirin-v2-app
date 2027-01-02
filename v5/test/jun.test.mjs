// 7.5.0：着順の読みに「先頭のバックの回数」を足し、学習のループで動かせるようにした。みんなの選び方の先読みを、額の見込みと来やすさに使う
import test from 'node:test';
import assert from 'node:assert/strict';
import {Hou,erabu,validNerai,neraiObi,jikuOk,imaNo,chijimu,validPointStudy} from '../core/hou.mjs';
import {lossSteps,replay,sortRaces,learnOne,newBrain,copyBrain,look} from '../core/brain.mjs';
import {defaults,withDefaults} from '../core/engines.mjs';
import {measureModel} from '../core/loop.mjs';
import {modelMoves,policyMoves} from '../core/moves.mjs';
import {policyDefaults,withPolicyDefaults} from '../core/policy.mjs';
import {Maze,Minna,motoOf,motoShare} from '../core/minna.mjs';
import {zenbu,yenOf} from '../core/kumiai.mjs';
import {owariOdds} from '../core/kdreams.mjs';
import {System,emptyState} from '../core/system.mjs';
import {comboSet} from '../core/combos.mjs';
import {rng} from '../core/explore.mjs';
import '../auto/hontai.mjs';
import {world} from './world.mjs';
const lossOf=(races,cfg)=>{const g=lossSteps(races,cfg,1e9);let x;while(!(x=g.next()).done);return x.value},avg=L=>L.reduce((a,b)=>a+b,0)/L.length;
// 先頭がバックをよく取る人なら、すぐ後ろの番手に差される世界。別のラインの先頭どうしでは、反対に、バックをよく取る人が勝つ（1人ずつの材料だけでは、言い当てられない）
function sasareru(n,seed){const R=rng(seed+77);return world(n,{seed,shiki:true}).map((r,i)=>{const r2=structuredClone(r),by=new Map(r2.riders.map(x=>[x.n,x]));r2.groups.forEach((g,l)=>g.forEach((c,p)=>Object.assign(by.get(c),{line:l+1,lineSize:g.length,linePos:p+1,B:0,S:0,starts:20})));
  const h=[1,2,3].map(c=>{const b=R()<.5;by.get(c).B=b?16:0;return b}),x=R()<.85;let O;if(i%2){const sasu=h[0]===x;O=sasu?[4,1,2]:[1,4,2]}else{const a=h[0]===h[1]?R()<.5:(h[0]&&!h[1])===x;O=a?[1,2,3]:[2,1,3]}const k=[...O].sort((a,c)=>a-c).join('-');r2.result={...r2.result,k,finish:O.map((c,j)=>({rank:String(j+1),n:c})),pays:undefined};delete r2.result.pays;return r2})}

test('着順の読み：先頭がバックをよく取る人だと、すぐ後ろの番手に差されやすいことを、結果から学ぶ。使わない設定より、外れが小さい',()=>{
  const W=sasareru(240,3),a=lossOf(W,defaults),b=lossOf(W,{...withDefaults(),jun:{...defaults.jun,sen:0}}),late=L=>avg(L.slice(120).map(x=>x.jun));assert.ok(late(a)<late(b)-.02,late(a)+' と '+late(b));
  const B=replay(W),J=B.hou.j;assert.ok(J.m[J.m.length-1]<-.2,'重みは「差される」向き '+J.m[J.m.length-1]);
  // バックの回数が分からない（0の）ときは、何も足さない
  const z=W.map(r=>({...r,riders:r.riders.map(x=>({...x,B:undefined}))}));assert.equal(replay(z).hou.j.m.at(-1),0);
});
test('案を比べるときの外れ具合（3人の組と着順）は、本番の学びと1けたも変わらない。3連単の外れ具合で比べる',()=>{
  const W=sasareru(40,5),B=replay(W),L=new Map(lossOf(W,B.cfg).map(x=>[x.id,x]));assert.equal(B.loss.length,40);for(const x of B.loss){assert.ok(Math.abs(x.raw-L.get(x.id).raw)<1e-12);assert.ok(Math.abs(x.jun-L.get(x.id).jun)<1e-9)}
  const same=measureModel(B.loss,[...L.values()],null,true);assert.ok(Math.abs(same.gain)<1e-9);
  const s=measureModel([{id:'a',raw:2,jun:1.5},{id:'b',raw:2,jun:1.5}],[{id:'a',raw:2,jun:1},{id:'b',raw:2}],null,true);assert.equal(s.gain,.25,'着順の分からないレースは、3人の組だけで比べる');
});
test('着順の読みの数値も、学習のループが動かす（競輪だけ）。前の版の設定には、初めの値を足す',()=>{
  const ids=modelMoves(defaults).map(m=>m.id).filter(x=>x.startsWith('jun.'));assert.deepEqual(ids.sort(),['jun.gamma+','jun.gamma-','jun.lamB+','jun.lamB-','jun.lamJ+','jun.lamJ-','jun.lamL+','jun.lamL-','jun.sen']);assert.ok(!modelMoves(withDefaults({sport:'auto'})).some(m=>m.id.startsWith('jun.')));
  const {jun,...old}=withDefaults();assert.ok(jun);assert.deepEqual(withDefaults(old).jun,defaults.jun);assert.equal(withDefaults({...old,jun:{lamJ:50}}).jun.lamL,defaults.jun.lamL);const off=modelMoves(defaults).find(m=>m.id==='jun.sen').value;assert.ok(!modelMoves(off).some(m=>m.id.startsWith('jun.lamB')),'使わないときは、控えめさを試さない');
});
test('みんなの見方を混ぜる割合：初めは3割。先読みの方が当たれば増え、外せば減る。0と1のあいだだけ',()=>{
  const q=Float64Array.of(.5,.3,.2),w=Float64Array.of(.1,.2,.7),A=new Maze(),C=new Maze();assert.equal(A.b,.3);const m=A.mix(q,w);assert.ok(Math.abs(m.reduce((a,b)=>a+b,0)-1)<1e-12&&m[2]>q[2]&&m[2]<w[2]);
  for(let i=0;i<60;i++){A.learn(q,w,2);C.learn(q,w,0)}assert.equal(A.b,1);assert.equal(C.b,0);assert.equal(C.mix(q,w),q,'混ぜないときは、そのまま');const d=A.copy();d.learn(q,w,0);assert.notEqual(d.n,A.n);
});
test('みんなの選び方の練習は、終わったレースのオッズだけ。組がそろわない・払戻と合わないものは残さない',()=>{
  const cars=[1,2,3,4,5,6,7],keys=comboSet(cars).keys,list=keys.map((k,i)=>({k,odds:5+i})),win=[{k:keys[4],pay:900}];const m=motoOf(list,[7,1,2,3,4,5,6],win);assert.deepEqual(m.c,cars);assert.equal(m.o.length,35);assert.ok(JSON.stringify(m).length<220,'小さい形');
  assert.equal(motoOf(list.slice(1),cars,win),null);assert.equal(motoOf(list,cars,[{k:keys[4],pay:1500}]),null);assert.equal(motoOf(list,cars,[]),null);assert.equal(motoOf(null,cars,win),null);assert.equal(owariOdds('<html></html>',cars),null);
  const p=motoShare(m,keys);assert.ok(Math.abs(p.reduce((a,b)=>a+b,0)-1)<1e-12&&p[0]>p[1]);assert.equal(motoShare(m,[...keys,'1-2-9']),null);assert.equal(motoShare(null,keys),null);assert.equal(motoShare({c:[1]},keys),null);
  // 同じ中身なら、締切後のオッズ（前の形）で学んでも、小さい形で学んでも、同じ答え
  const W=world(50,{seed:9,shiki:true}),Z=W.map(r=>{const o=comboSet(r.riders.map(x=>x.n)).keys.map(k=>r.result.closing.odds[k]),{closing,...res}=r.result;return {...r,result:{...res,moto:{c:r.riders.map(x=>x.n),o}}}}),A=replay(W),B=replay(Z);assert.equal(A.minna.n,50);assert.equal(B.minna.n,50);assert.deepEqual([...A.derived.get(W[49].id).lite.hou.nerai.U],[...B.derived.get(W[49].id).lite.hou.nerai.U]);
});
test('これから走るレースのオッズは見ない：オッズを逆さまにしても、予想も、額の見込みも変わらない。先読みは40レース練習してから使う',()=>{
  const W=world(70,{seed:11,shiki:true}),B=newBrain();for(const r of W.slice(0,60))learnOne(B,r);assert.ok(B.maze.n>0);assert.ok(!replay(W.slice(0,30)).derived.get(W[29].id).lite.hou.nerai.U,'練習が足りない間は、自分の見込みだけ');
  for(const r of W.slice(60)){const {result,...q}=r,O=q.odds.map(o=>o.odds).reverse(),a=look(B,q),b=look(B,{...q,odds:q.odds.map((o,i)=>({...o,odds:O[i]})),tan:null});assert.deepEqual([...a.q],[...b.q]);assert.deepEqual([...a.H.nerai.U],[...b.H.nerai.U]);assert.deepEqual(erabu(a.H,B.pol),erabu(b.H,B.pol))}
  const c=copyBrain(B);learnOne(c,W[60]);assert.notEqual(c.maze.n,B.maze.n);assert.notEqual(c.minna.n,B.minna.n);
});
test('額の見込み：みんなが選びそうな組ほど安い。みんなの見方が無いときは、前と同じ計算',()=>{
  const S=[.75,.1,-.05,-.1,1.05,76,.6];assert.equal(yenOf(S,.06),yenOf(S,.06,.06));assert.equal(yenOf([...S,.4],.06),yenOf(S,.06));assert.ok(yenOf(S,.06,.09)<yenOf(S,.06,.06));assert.ok(yenOf(S,.06,.04)>yenOf(S,.06,.06));
  const W=world(60,{seed:13,shiki:true}),B=replay(W),X=B.derived.get(W[59].id).lite.hou.nerai,Z=zenbu(X);assert.ok(Math.abs(X.U.reduce((a,b)=>a+b,0)-1)<1e-4);assert.notDeepEqual([...Z.p],[...Z.u]);const {U,...Y}=X;assert.equal(zenbu(Y).u[5],zenbu(Y).p[5]);void U;assert.ok([1,.85,.7,.55,.4].includes(B.hou.usu));
});
test('中穴・大穴の線も変数。使った線を予想といっしょに残し、線のちがう予想も、あとから正しく読める。軸は、どの組にも入る',()=>{
  const W=world(60,{seed:17,shiki:true}),B=replay(W),H=W.slice(20).map(r=>B.derived.get(r.id).lite.hou),P=withPolicyDefaults({obi:[2600,8000]});assert.deepEqual(P.obi,[2600,8000]);assert.deepEqual(withPolicyDefaults({obi:[9000,3000]}).obi,policyDefaults.obi);assert.deepEqual(withPolicyDefaults({}).obi,[3000,10000]);
  let n=0;for(const h of H)for(const p of [withPolicyDefaults({}),P]){const x=erabu(h,p);if(!x)continue;n++;assert.deepEqual(x.nerai.obi,p.obi);const f={...x,hou:x.h,stake:100*x.tickets.length,cap:3};assert.ok(validNerai(f)&&jikuOk(f)&&validPointStudy(f));for(const t of x.tickets)assert.equal(t.band,neraiObi(t.yen,x.nerai.hon,'X',p.obi));
    assert.equal(jikuOk({...f,yomi:{j:9}}),false);assert.equal(validNerai({...f,nerai:{...f.nerai,obi:[500,400]}}),false);const {obi,...old}=f.nerai;void obi;if(p!==P)assert.ok(validNerai({...f,nerai:old}),'線の書いていない、前の記録も読める')}assert.ok(n>10);
  const ids=policyMoves(policyDefaults,{},null).map(m=>m.id);assert.ok(ids.includes('obi0+')&&ids.includes('obi1-'));assert.ok(policyMoves(policyDefaults,{},null).every(m=>{const o=withPolicyDefaults(m.value).obi;return o[0]<o[1]}));
});
test('自動点検：軸の入っていない予想があれば、決まりの外れとして出る',()=>{
  const s=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-20T00:00:00Z'}),r=s.kimari().find(x=>x.name==='軸の選手が、どの組にも入っている');assert.ok(r);assert.equal(r.bad.length,0);const s2=s.summary();assert.deepEqual([s2.sen.hon,s2.sen.obi],[policyDefaults.honYen,policyDefaults.obi]);
});
