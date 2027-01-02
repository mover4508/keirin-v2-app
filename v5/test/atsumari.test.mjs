// 7.9.0：みんなが、どれくらい本命に集まるかを、レースの種類ごとに学ぶ。区分の読み違いを減らし、結果の一覧には本当の区分を出す
import test from 'node:test';
import assert from 'node:assert/strict';
import {Minna,ATSUMARI,aTsuyosa} from '../core/minna.mjs';
import {replay,copyBrain,learnOne,newBrain,look} from '../core/brain.mjs';
import {foldBrain,unfoldBrain} from '../core/utsushi.mjs';
import {System,emptyState} from '../core/system.mjs';
import {rng} from '../core/explore.mjs';
import {comboSet} from '../core/combos.mjs';
import '../auto/hontai.mjs';
import {world} from './world.mjs';
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<=e,a+' と '+b),W=world(150,{seed:31,shiki:true});
test('集まり方の強さ：同じ形なら0。本当の売れ方が本命に集まっていればプラス、散らばっていればマイナス',()=>{
  const w=Float64Array.of(.4,.3,.2,.1),pw=t=>{const r=w.map(x=>x**Math.exp(t)),s=r.reduce((a,b)=>a+b,0);return r.map(x=>x/s)};near(aTsuyosa(w,w),0,1e-3);for(const t of [-.5,-.2,.3,.6])near(aTsuyosa(pw(t),w),t,2e-3);assert.ok(ATSUMARI.length>=20&&new Set(ATSUMARI.map(x=>x[0])).size===ATSUMARI.length);assert.ok(!ATSUMARI.some(([k])=>/オッズ/.test(k)));
});
test('ガールズのレースだけ、みんなが本命に集まる世界：その差を学び、先読みが本当の売れ方に近づく。差の無い世界では、ほとんど直さない',()=>{
  const R=rng(5),cars=[1,2,3,4,5,6,7],{keys,combos}=(c=>({keys:c.keys,combos:c.keys.map(k=>k.split('-').map(Number))}))(comboSet(cars));
  const run=sa=>{const M=new Minna();let a=0,b=0,n=0;const T=[];for(let i=0;i<420;i++){const g=i%2===0,riders=cars.map(k=>({n:k,name:'選'+k,score:80+20*R(),win:10+20*R(),top2:30+20*R(),top3:40+20*R(),recent:[1,2,3],style:'逃',age:30,B:3,S:1,mark:0,line:null,lineSize:1,linePos:0,starts:20})),s=riders.map(r=>(r.score-90)/6),f=combos.map(c=>Math.exp(c.reduce((x,k)=>x+s[k-1],0)*(1+(g?sa:-sa)))),z=f.reduce((x,y)=>x+y,0),pm=f.map(x=>x/z),q=Float64Array.from(combos,()=>1/35);
      const ctx={race:{id:i,riders,groups:[],div:g?'ガールズ':'Ａ級',grade:'FII',round:3,close:'2027-01-01T12:00:00+09:00'},riders,combos,keys,weather:null},w=M.look(ctx,q);if(w&&i>250){const kl=v=>pm.reduce((x,p,j)=>x+p*Math.log(p/v[j]),0);a+=kl(ctx.atsu.w);b+=kl(w);n++;T.push([g,aTsuyosa(w,ctx.atsu.w)])}M.learn(ctx,pm)}
    const m=g=>{const L=T.filter(x=>x[0]===g).map(x=>x[1]);return L.reduce((x,y)=>x+y,0)/L.length};return {a:a/n,b:b/n,d:m(true)-m(false)}};
  const A=run(.35),C=run(0);assert.ok(A.b<A.a*.6,JSON.stringify(A));assert.ok(A.d>.3,'ガールズの方が強い '+A.d);assert.ok(Math.abs(C.d)<.1&&C.b<C.a+.002,JSON.stringify(C));
});
test('写し・続きから・はじめの学びの古い形（強さの無いもの）でも止まらず、同じ記録からは同じ答えになる。これから走るレースのオッズを変えても、先読みは変わらない',()=>{
  const A=newBrain();for(const x of W.slice(0,120))learnOne(A,x,false);const c=copyBrain(A),u=unfoldBrain(foldBrain(copyBrain(A))),n=c.minna.t.n;assert.ok(n>60);for(const x of W.slice(120))learnOne(A,x,false);assert.equal(c.minna.t.n,n,'写しは、元が先へ進んでも変わらない');for(const x of W.slice(120)){learnOne(c,x,false);learnOne(u,x,false)}
  const s=b=>JSON.stringify([[...b.minna.t.g],b.minna.t.e,[...b.minna.g],b.maze.e]);assert.equal(s(c),s(A));assert.equal(s(u),s(A));
  const o=copyBrain(A);delete o.minna.t;const {result,...saki}=W[149];void result;assert.ok(look(o,saki).q.every(Number.isFinite));learnOne(o,W[149],false);assert.equal(o.minna.t.n,1);
  const q=x=>[...look(A,x).q];assert.deepEqual(q(saki),q({...saki,odds:(saki.odds||[]).map(x=>({...x,odds:+(x.odds*3+1).toFixed(1)}))}));assert.deepEqual(q(saki),q({...saki,groups:saki.groups}));
});
test('結果が出たレースは、画面へ送る一覧に、本当の区分（払戻から決めたもの）が入る。結果待ちのレースには入らない',()=>{
  const s=new System(emptyState('2027-01-31T00:00:00Z'),{now:()=>W[41].at}),{result,...o}=W[41];s.append('import',{from:'試験',races:W.slice(0,41)});s.rebuild();s.fix({...o},undefined,o.at);const id=o.id;let v=s.screen().races.find(x=>x.id===id);assert.ok(v&&v.resultClass===undefined);
  s.append('result',{id,result:{...result,at:o.close}});s.rebuild();v=s.screen().races.find(x=>x.id===id);const c=s.races.get(id).frozen.kubun.cuts,y=+result.pay<c[0]?'堅め':+result.pay<c[1]?'標準':'荒れ';assert.equal(v.resultClass,y);
});
