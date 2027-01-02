// 7.11.0：純粋に、結果から学ぶ。①額の見込みは、本当の払戻だけから ②外れた原因・当たった原因（見込みとのずれ）を、次の予想に入れる
import test from 'node:test';
import assert from 'node:assert/strict';
import {Genin,zure,p3Of,GENIN_SHURUI} from '../core/genin.mjs';
import {Nedan,kumiX,MIKATA,HIROSA} from '../core/nedan.mjs';
import {replay,copyBrain,learnOne,newBrain,look} from '../core/brain.mjs';
import {foldBrain,unfoldBrain} from '../core/utsushi.mjs';
import {makeTane,plant} from '../core/tane.mjs';
import {System,emptyState} from '../core/system.mjs';
import {comboSet} from '../core/combos.mjs';
import {rng} from '../core/explore.mjs';
import {zenbu,banOf} from '../core/kumiai.mjs';
import '../auto/hontai.mjs';
import {world} from './world.mjs';
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<=e,a+' と '+b),cars=[1,2,3,4,5,6,7],{keys}=comboSet(cars),combos=keys.map(k=>k.split('-').map(Number));
const hito=(n,name,o={})=>({n,name,term:100,score:90,win:20,top2:40,top3:50,recent:[],lineSize:1,line:null,linePos:1,mark:null,...o});
const nazuke=W=>W.map((r,i)=>({...r,riders:r.riders.map(x=>({...x,name:'試験選手'+((x.n*5+i*3)%35),term:90}))}));

test('見込みとのずれ：見込みより上の着はプラス、下の着はマイナス。落車・失格は数えない。着順がそろわない結果では学ばない',()=>{
  const race={riders:cars.map(n=>hito(n,'甲'+n))},p3=new Map(cars.map(n=>[n,3/7])),fin=cars.map((n,i)=>({rank:String(i+1),n})),Z=zure(race,p3,fin);assert.ok(Z.get(1)>Z.get(2)&&Z.get(2)>0&&Z.get(7)<0);near([...Z.values()].reduce((a,b)=>a+b,0),0,1e-9);
  const ochi=zure(race,p3,fin.map(f=>f.n===7?{rank:'落',n:7}:f));assert.ok(!ochi.has(7),'落車した人は、力の見込みちがいに数えない');assert.equal(zure(race,p3,fin.slice(0,2)),null);assert.equal(zure(race,p3,null),null);
  const tsuyoi=zure(race,new Map(cars.map(n=>[n,n===1?.95:.34])),fin);assert.ok(tsuyoi.get(1)<Z.get(1),'強いと見ていた人の1着は、ずれが小さい');near([...p3Of(combos,combos.map(()=>1/35)).values()].reduce((a,b)=>a+b,0),3,1e-9);
});
// 出走表には書いていない力の差がある世界：同じ選手が、いつも見込みより上（下）の着になる
function sekai(chikara,n=500,seed=3){
  const R=rng(seed),G=new Genin(),P=Array.from({length:28},(_,i)=>i<14?chikara:-chikara);let gain=0,m=0;
  for(let i=0;i<n;i++){const ids=[];while(ids.length<7){const x=Math.floor(R()*28);if(!ids.includes(x))ids.push(x)}const race={id:i,date:new Date(Date.UTC(2026,10,1)+Math.floor(i/10)*864e5).toISOString().slice(0,10),venue:'試験場',riders:cars.map((c,j)=>hito(c,'選手'+ids[j]))},ctx={race,combos},q=Float64Array.from(combos,()=>1/35),p=G.look(ctx,q);
    const left=[...cars],O=[];while(left.length){const w=left.map(c=>Math.exp(P[ids[c-1]])),z=w.reduce((a,b)=>a+b,0);let u=R()*z,k=0;while(k<left.length-1&&(u-=w[k])>0)k++;O.push(left.splice(k,1)[0])}const y=keys.indexOf([...O.slice(0,3)].sort((a,b)=>a-b).join('-'));
    if(i>=n/2){gain+=Math.log(p[y]*35);m++}G.learn(ctx,q,y,O.map((c,j)=>({rank:String(j+1),n:c})))}
  return {G,gain:gain/m,race:{date:'2026-12-25',venue:'試験場',riders:[hito(1,'選手0'),hito(2,'選手27')]}};
}
test('原因を、次の予想に入れる：いつも見込みより上の着の選手は上げ、下の着の選手は下げる。当たりに近づくので、使う強さが上がる。力の差の無い世界では、ほとんど直さない',()=>{
  const a=sekai(.7),b=sekai(0);assert.ok(a.gain>.1,'外れが小さくなる '+a.gain);const s=a.G.summary();assert.ok(s.use>.95&&s.gain>20&&s.hito===28,JSON.stringify(s));const [up,down]=a.race.riders.map(x=>a.G.naoshi(a.race,x));assert.ok(up>.2&&down<-.2,up+' / '+down);assert.ok(s.taka>0&&s.hiku>0);
  assert.ok(b.gain>-.01&&b.gain<.01,'差の無い世界 '+b.gain);assert.ok(b.G.summary().use<.6);assert.equal(a.G.naoshi(a.race,hito(3,'はじめて見る人')),0);assert.equal(a.G.naoshi(a.race,{n:4}),0,'名前の無い選手は、直さない');
});
test('本体につながっている：予想の前に直し、結果のあとに覚える。外れの原因はレースごとに残り、予想といっしょに、直した選手の番号が残る（名前は残さない）',()=>{
  const W=nazuke(world(120,{seed:51,shiki:true})),s=new System(emptyState('2027-01-31T00:00:00Z'),{now:()=>W[100].at});s.append('import',{from:'試験',races:W.slice(0,100)});s.rebuild();const G=s.brain.genin;assert.ok(G.n>=95&&G.summary().hito===35);
  const d=[...s.brain.derived.values()].filter(x=>x.genin);assert.ok(d.length>=95);assert.ok(d.some(x=>x.genin.low.length)&&d.some(x=>x.genin.high.length));for(const x of d){assert.ok(x.genin.low.every(y=>y.v>0&&y.k)&&x.genin.high.every(y=>y.v<0));assert.ok(!/試験選手/.test(JSON.stringify(x.genin)))}
  const {result,...o}=W[100];void result;s.fix(o,undefined,o.at);const f=s.races.get(o.id).frozen;assert.ok(!/試験選手/.test(JSON.stringify(f.oboe||[])));const v=s.detail(o.id);if(f.oboe){assert.deepEqual(v.oboe,f.oboe);assert.ok(f.oboe.every(([n,x])=>o.riders.some(r=>r.n===n)&&Math.abs(x)>=.03))}
  const S=s.summary();assert.equal(S.learning.genin.n,G.n);assert.ok(S.learning.loss.kuji.bai>1);assert.equal(S.learning.loss.n,0,'オッズとの比べは、しない');assert.ok(S.learning.vars.some(x=>/原因/.test(x.name))&&!S.learning.vars.some(x=>/先読み|みんな/.test(x.name+x.value)));assert.equal(GENIN_SHURUI.length,11);
});
test('写し・続きからでも、同じ答え。はじめの学び（公開する数値）には、選手の名前も、選手ごとのずれも入らない。オッズの先読みの上で学んだ前の数値は、額の所だけ学び直す',()=>{
  const W=nazuke(world(130,{seed:53,shiki:true})),A=newBrain();for(const r of W.slice(0,100))learnOne(A,r,false);const c=copyBrain(A),u=unfoldBrain(foldBrain(copyBrain(A)));for(const r of W.slice(100,125))for(const B of [A,c,u])learnOne(B,r,false);
  const sign=B=>JSON.stringify([B.genin.summary(),[...B.genin.m],B.nedan.summary(),[...B.nedan.A[0].w]]);assert.equal(sign(c),sign(A));assert.equal(sign(u),sign(A));
  const T=JSON.parse(JSON.stringify(makeTane(A,{id:'試験',races:125,until:'2027-01-02'}))),J=JSON.stringify(T);assert.ok(!/試験選手/.test(J)&&!T.parts.genin);assert.ok(T.parts.nedan);const P=plant(newBrain(),T);assert.ok(P.planted.got.includes('nedan')&&!P.planted.got.includes('minna'));near(P.nedan.A[0].w[0],A.nedan.A[A.nedan.ban].w[0],1e-5);assert.equal(P.nedan.A.length,HIROSA.length);assert.ok(P.hou.y.S.n>0);
  delete T.parts.nedan;const Q=plant(newBrain(),T);assert.ok(Q.planted.got.includes('hou')&&!Object.keys(Q.hou.y).length&&Q.hou.j.n>0,'着順の読みは使い、額の直しは学び直す');const {result,...o}=W[126];void result;assert.ok(look(Q,o).q.every(Number.isFinite));learnOne(Q,W[126],false);
});
test('額の読み：本当の払戻だけから、どんな組が安くなるかを覚える。記者の印が付いた選手の組に集まる世界で、額の見込みが本当の払戻に近づく',()=>{
  const R=rng(9),N=new Nedan(),rate=.75;let a=0,b=0,n=0;
  for(let i=0;i<500;i++){const riders=cars.map(c=>hito(c,'選'+c,{score:80+20*R(),win:10+20*R(),top3:40+20*R(),mark:null})),star=1+Math.floor(R()*7);riders[star-1].mark=5;const h=combos.map(()=>R()),z=h.reduce((x,y)=>x+y,0),q=Float64Array.from(h,x=>x/z),m=combos.map((c,k)=>q[k]**.8*(c.includes(star)?2.5:1)),t=m.reduce((x,y)=>x+y,0),u=m.map(x=>x/t),ctx={race:{id:i,riders,groups:[],div:'Ａ級',grade:'FII',round:3},combos,keys,weather:null};
    const w=N.look(ctx,q);assert.equal(!w,i<40);let v=R(),y=0;while(y<34&&(v-=q[y])>0)y++;const pay=Math.max(100,Math.floor(100*rate/u[y]/10)*10);if(w&&i>250){a+=Math.abs(Math.log(u[y]/q[y]));b+=Math.abs(Math.log(u[y]/w[y]));n++;near(w.reduce((x,y)=>x+y,0),1,1e-9)}N.learn(ctx,{k:keys[y],pay,pays:[]})}
  assert.ok(b<a*.5,'読みの外れ '+(b/n).toFixed(3)+'、自分の見込みだけなら '+(a/n).toFixed(3));assert.ok(HIROSA.some(x=>x[0]===N.summary().hirosa)&&N.summary().zure>0);assert.ok(!MIKATA.some(([k])=>/オッズ|人気/.test(k)));
  const c=N.copy(),ctx={race:{id:'x',riders:cars.map(k=>hito(k,'選'+k)),groups:[],div:'',grade:'FII',round:1},combos,keys,weather:null};kumiX(ctx,Float64Array.from(combos,()=>1/35));assert.deepEqual([...c.look(ctx,Float64Array.from(combos,()=>1/35))],[...N.look(ctx,Float64Array.from(combos,()=>1/35))]);
});
test('結果が出たレースは、画面へ送る一覧に、本当の区分（払戻から決めたもの）が入る。額の見込みは、来た組の払戻と、大きくは離れない',()=>{
  const W=world(150,{seed:31,shiki:true}),B=replay(W);let e=0,n=0;for(const r of W.slice(100)){const X=B.derived.get(r.id)?.lite?.hou?.nerai;if(!X?.O)continue;const Z=zenbu(X);for(const [k,p] of r.result.pays||[]){const i=banOf(X,k);if(i>=0&&p>=100){e+=Math.abs(Math.log(p/Z.y[i]));n++}}}assert.ok(n>100&&e/n<.8,String(e/n));
});
