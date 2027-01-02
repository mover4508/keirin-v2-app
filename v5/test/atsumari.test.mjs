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
// 7.10.0：選手ごとの「みんなの見方」の直し
import {MIKATA,nokori} from '../core/minna.mjs';
import {makeTane,plant,check} from '../core/tane.mjs';
test('選手ごとの直し：本当の売れ方と先読みのずれを、選手ごとの足し算に分ける。いつも人気になる選手を覚え、次のレースの先読みに入れる。名前の無い選手でも止まらない',()=>{
  const cars=[1,2,3,4,5,6,7],keys=comboSet(cars).keys,combos=keys.map(k=>k.split('-').map(Number)),at=new Map(cars.map((n,i)=>[n,i])),w=Float64Array.from(combos,()=>1/35),f=combos.map(c=>Math.exp(c.includes(3)?.6:0)),z=f.reduce((a,b)=>a+b,0),pm=f.map(x=>x/z),e=nokori(pm,w,combos,at,7);assert.ok(e[2]>.35&&[0,1,3,4,5,6].every(i=>Math.abs(e[i])<.1),[...e].join());
  assert.ok(MIKATA.length>=30&&new Set(MIKATA.map(x=>x[0])).size===MIKATA.length&&!MIKATA.some(([k])=>/オッズ/.test(k)));
  const R=rng(8),run=(yuu,mei)=>{const M=new Minna();let gain=0,n=0;for(let i=0;i<500;i++){const ids=[];while(ids.length<7){const x=Math.floor(R()*30);if(!ids.includes(x))ids.push(x)}const riders=cars.map((k,j)=>({n:k,...(mei?{name:'選手'+ids[j],term:100}:{}),score:90,win:15,top2:30,top3:45,recent:[1,2,3],style:'逃',age:30,B:3,S:1,mark:0,line:null,lineSize:1,linePos:0,starts:20})),s=ids.map(x=>x<4?yuu:0),f=combos.map(c=>Math.exp(c.reduce((a,k)=>a+s[k-1],0)+.05*R())),z=f.reduce((a,b)=>a+b,0),pm=f.map(x=>x/z),q=Float64Array.from(combos,()=>1/35);
    const ctx={race:{id:i,riders,groups:[],div:'Ａ級',grade:'FII',round:3,close:null},riders,combos,keys,weather:null},w=M.look(ctx,q);if(w&&i>300){const kl=v=>pm.reduce((x,p,j)=>x+p*Math.log(p/v[j]),0);gain+=kl(ctx.mika.w)-kl(w);n++}M.learn(ctx,pm)}return {g:gain/n,k:M.s.kuse.size}};
  const a=run(.8,true),b=run(0,true),c=run(.8,false);assert.ok(a.g>.02,JSON.stringify(a));assert.equal(a.k,30);assert.ok(b.g>-.003,JSON.stringify(b));assert.equal(c.k,0);
});
test('選手の名前が付いた「くせ」は、はじめの学び（公開する数値）に入らない。植えた人も、そこから自分の記録で学び始める。写しと続きからでも同じ答え',()=>{
  const X=world(130,{seed:33,shiki:true}).map((r,i)=>({...r,riders:r.riders.map(x=>({...x,name:'試験選手'+(x.n*7+i%40),term:90}))})),B=newBrain();for(const x of X)learnOne(B,x,false);assert.ok(B.minna.s.kuse.size>20);
  const T=makeTane(B,{id:'試験',races:130,until:'2027-01-02'}),J=JSON.stringify(T);assert.ok(!/試験選手/.test(J),'名前が入っていない');assert.ok(B.minna.s.kuse.size>20,'元の学びは減らさない');
  const s=b=>JSON.stringify([[...b.minna.s.g],b.minna.s.e,[...b.minna.s.kuse]]),A=newBrain();for(const x of X.slice(0,100))learnOne(A,x,false);const c=copyBrain(A),u=unfoldBrain(foldBrain(copyBrain(A)));for(const x of X.slice(100)){learnOne(c,x,false);learnOne(u,x,false)}assert.equal(s(c),s(B));assert.equal(s(u),s(B));assert.ok(A.minna.s.n<B.minna.s.n);
});
