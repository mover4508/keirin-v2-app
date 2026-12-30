// 買う側の見込み（core/closing.mjs、6.21.0で作り直し）の試験：締切までの動き・記録からの学び・来やすさの出し方・買い目と見込みへの使われ方。
import './mae-hou.mjs';
import test from './mae.mjs';
import assert from 'node:assert/strict';
import {Flow,Kau,KAU,closeOdds,closingShares,trust,tanOf,minsOf} from '../core/closing.mjs';
import {System,emptyState} from '../core/system.mjs';
import {replay,predict,kauSteps} from '../core/brain.mjs';
import {withDefaults} from '../core/engines.mjs';
import {rng} from '../core/explore.mjs';
import {world} from './world.mjs';
System.guard=true; // 出来事の中身を書き換えようとしたら止まるようにする（6.20.0）
const near=(a,b,e=1e-9,m)=>assert.ok(Math.abs(a-b)<=e,(m||'')+' '+a+' と '+b),sum=a=>a.reduce((x,y)=>x+y,0),share=a=>{const z=sum(a);return a.map(x=>x/z)};
// 4つの数（締切までの動き）を決めた世界。同じ式で締切の割合を作る
const make=(r,{fuku,tan3},min=5,noise=0)=>{const f=new Flow({fuku,tan3,fukuFar:fuku,tan3Far:tan3,flowLam:1}),n=()=>noise*(r()+r()+r()-1.5),pm=share(Array.from({length:35},()=>Math.exp(2.4*(r()+r()-1)))),p3=share(pm.map(x=>x*Math.exp(.9*(r()-.5)))),a=f.ahead(pm,p3,min);return {pm,p3,fuku:share([...a.fuku].map(x=>x*Math.exp(n()))),tan:share([...a.tan].map(x=>x*Math.exp(n()))),min}};

test('締切までの動き：締切の時点なら今のまま。割安な組はオッズが下がるが、割安さは残る。控除率は変わらない',()=>{
  const odds=[4,8,12,20,40,80],inv=sum(odds.map(o=>1/o)),pm=odds.map(o=>1/o/inv),p3=[...pm];p3[4]*=1.5;p3[0]-=pm[4]*.5;const f=new Flow();
  const end=f.ahead(pm,p3,0);end.fuku.forEach((x,i)=>near(x,pm[i],1e-12,'締切なら動かない'));end.tan.forEach((x,i)=>near(x,p3[i],1e-12));
  const a=f.ahead(pm,p3,5),oc=closeOdds(odds,a.fuku);near(sum([...a.fuku]),1,1e-12);near(sum([...a.tan]),1,1e-12);near(sum([...oc].map(o=>1/o)),inv,1e-9,'控除率は同じ');
  // 同じ割合だが、3連単が高く見ている組だけを動かしたときの差
  const b=f.ahead(pm,pm,5),rise=i=>Math.log(a.fuku[i]/a.fuku[2])-Math.log(b.fuku[i]/b.fuku[2]);assert.ok(rise(4)>0&&rise(4)<Math.log(1.5),'割安な組のオッズは下がる');
  const cheap=x=>Math.log(x.tan[4]/x.fuku[4])-Math.log(x.tan[2]/x.fuku[2]);near(cheap(a)-cheap(b),f.keep*Math.log(1.5),1e-9,'割安さは keep の割合だけ残る');assert.ok(f.keep>.4&&f.keep<1);
  // 1時間前なら、3連複は3連単の見方までほぼ全部動く。間の時刻は、2つの間の動き方。5分前より締切に近ければ、動きは小さい
  const gap=m=>f.at(m).fuku[1];near(gap(5),KAU.fuku[1],1e-12);near(gap(60),KAU.fukuFar[1],1e-12);near(gap(600),gap(60),1e-12);assert.ok(gap(17)>gap(5)&&gap(17)<gap(60)&&gap(2)<gap(5)&&gap(0)===0);
  f.ahead(pm,p3,null).fuku.forEach((x,i)=>near(x,a.fuku[i],1e-12,'時刻が分からなければ5分前とみなす'));
});
test('締切までの動き：締切後のオッズがたまるほど、本当の動き方に近づく。初めの値は、数レースで上書きされる',()=>{
  const r=rng(5),W={fuku:[.1,.35],tan3:[.02,-.1]},f=new Flow();for(let i=0;i<60;i++){const d=make(r,W,5,.3);f.add(d.pm,d.p3,d.fuku,d.tan,d.min)}
  f.near.fuku.forEach((x,i)=>near(x,W.fuku[i],.06,'3連複の動き'));f.near.tan.forEach((x,i)=>near(x,W.tan3[i],.06,'3連単の動き'));assert.equal(f.n,60);near(f.keep,.55,.08);
  // 1時間前の記録からは、1時間前からの動き方だけを学ぶ（5分前の動き方は変えない）
  const g=new Flow();for(let i=0;i<60;i++){const d=make(r,W,60,.3);g.add(d.pm,d.p3,d.fuku,d.tan,60)}g.far.fuku.forEach((x,i)=>near(x,W.fuku[i],.06));assert.equal(g.far.n,60);assert.equal(g.n,0);near(g.keep,1+KAU.tan3[1]-KAU.fuku[1],1e-12);
  // 締切2分前の記録は、残りの票の分だけ小さく動いたものとして学ぶ
  const e=new Flow();for(let i=0;i<60;i++){const d=make(r,W,2,.1);e.add(d.pm,d.p3,d.fuku,d.tan,2)}near(e.keep,.55,.1);
  // 高すぎるオッズの組（flowTop 倍より上）は、学ぶのに使わない
  {const h=new Flow(),d=make(r,W,5),wild=d.pm.map((x,i)=>.75/x>300?d.tan[i]*50:d.tan[i]);assert.ok(d.pm.some(x=>.75/x>300));h.add(d.pm,d.p3,d.fuku,d.tan,5);const k=new Flow();k.add(d.pm,d.p3,d.fuku,share(wild),5);h.near.tan.forEach((x,i)=>near(x,k.near.tan[i],1e-9))}
  // 写しは元と別に育つ。割安さの差がまったく無いレースからは、割安の分は学ばない
  const c=f.copy(),k0=f.keep,d=make(r,{fuku:[0,.9],tan3:[0,0]});for(let i=0;i<30;i++)c.add(d.pm,d.p3,d.fuku,d.tan,5);assert.equal(f.keep,k0);assert.ok(c.keep<k0);
  const h=new Flow();h.add(d.pm,d.pm,d.pm,d.pm,5);near(h.near.fuku[1],KAU.fuku[1],1e-9);assert.ok(h.near.fuku[0]<KAU.fuku[0],'人気の分は、動かなかったことを学ぶ');
});
test('3連単の信じ方：票が多ければほぼそのまま、少なければ3連複に寄せる。0票の組も、来ないとは決めない',()=>{
  const pm=[.6,.3,.1],p3=[.5,.3,.2];
  const many=trust(p3,pm,1e9),few=trust(p3,pm,10),none=trust(p3,pm,0);many.forEach((x,i)=>near(x,p3[i],1e-4));few.forEach((x,i)=>near(x,pm[i],1e-2));near(sum([...few]),1,1e-12);none.forEach((x,i)=>near(x,p3[i],1e-12,'票数が分からないときは、そのまま使う'));
  const z=trust([.7,.3,0],pm,5000);assert.ok(z[2]>0&&z[2]<.05);near(sum([...z]),1,1e-12);
  // そろっていない3連単・締切後のオッズは使わない
  assert.equal(tanOf({tan:{p:{a:.5}}},['a','b'],[.5,.5],1e4),null);assert.equal(closingShares({odds:{a:2},p:{a:1,b:1}},['a','b']),null);assert.equal(closingShares({odds:{a:2,b:3}},['a','b']),null);near(closingShares({odds:{a:2,b:6},p:{a:.2,b:.2}},['a','b']).fuku[0],.75,1e-12);
  assert.equal(minsOf({close:'2026-12-01T01:05:00Z',at:'2026-12-01T01:00:00Z'}),5);assert.equal(minsOf({at:'2026-12-01T01:00:00Z'}),5);
});
test('来やすさ：自分の予想の重みは0から始まり、オッズに無いことを言い当てたときだけ増える。0より小さくはしない',()=>{
  const run=(own,seed)=>{const r=rng(seed),K=new Kau({own}),keys=Array.from({length:35},(_,i)=>'k'+i);let last;
    return good=>{for(let i=0;i<400;i++){const d=make(r,{fuku:[0,0],tan3:[0,0]}),secret=d.p3.map(()=>Math.exp(1.6*(r()-.5))),q=share(d.p3.map((x,j)=>x*(good?secret[j]:Math.exp(1.6*(r()-.5))))),p=share(d.p3.map((x,j)=>x*secret[j]));let x=r(),y=0;while(y<34&&x>p[y]){x-=p[y];y++}
      const race={at:'2026-12-01T01:00:00Z',close:'2026-12-01T01:05:00Z',tan:{p:Object.fromEntries(keys.map((k,j)=>[k,d.p3[j]])),votes:1e9},result:{closing:{odds:Object.fromEntries(keys.map((k,j)=>[k,.75/d.pm[j]])),p:Object.fromEntries(keys.map((k,j)=>[k,d.p3[j]]))}}};
      last=K.look(race,keys,d.pm.map(x=>.75/x),q,d.pm);near(sum([...last.qc]),1,1e-9);K.learn(race,keys,q,d.pm,last.p3,y)}return K}};
  const good=run(10,3)(true),bad=run(10,4)(false),tight=run(400,3)(true);assert.ok(good.tan.mu[0]>.4,'言い当てる予想 '+good.tan.mu[0]);assert.ok(Math.abs(bad.tan.mu[0])<.2,'でたらめな予想 '+bad.tan.mu[0]);assert.ok(tight.tan.mu[0]>0&&tight.tan.mu[0]<good.tan.mu[0],'0に寄せる強さ');
  assert.deepEqual(Kau.weights({mu:[-.3,1,.9]}),[0,1,.9]);assert.equal(new Kau().tan.mu[0],0);
  // 決め直す前（1時間前）の写しも残っていれば、その時刻からの動き方を学ぶ
  {const r=rng(8),K=new Kau(),keys=Array.from({length:35},(_,i)=>'k'+i),W={fuku:[.1,.6],tan3:[.1,.2]},m=(d,at)=>({at,odds:keys.map((k,j)=>({k,odds:.75/d.pm[j]})),tan:{p:Object.fromEntries(keys.map((k,j)=>[k,d.p3[j]])),votes:1e9}});
    for(let i=0;i<40;i++){const d=make(r,W,60),x={...m(d,'2026-12-01T01:00:00Z'),close:'2026-12-01T01:05:00Z',versions:[m(d,'2026-12-01T00:05:00Z'),{at:'2026-12-01T00:05:00Z',odds:[]}],result:{closing:{odds:Object.fromEntries(keys.map((k,j)=>[k,.75/d.fuku[j]])),p:Object.fromEntries(keys.map((k,j)=>[k,d.tan[j]]))}}};K.learn(x,keys,d.p3,d.pm,d.p3,3)}
    assert.equal(K.flow.far.n,40);assert.equal(K.flow.n,40);near(K.flow.far.fuku[1],.6,.06)}
  // 変数は、今ある名前だけを受け取る（6.19.0までの tan・flow は使わない）
  assert.deepEqual(Object.keys(withDefaults({comb:{tan:.5,flow:.4,lam:20}}).comb),Object.keys(KAU));assert.equal(withDefaults({comb:{lam:20}}).comb.lam,20);
});
test('見込みの甘さ：見込みの高い組を選ぶと甘く出る分を、締切後の値と比べて学び、差し引く',()=>{
  const odds=[4,20,40,60,200],f=new Flow();assert.equal(f.near.honest,1,'初めは直さない');
  for(let i=0;i<60;i++)f.near.judge(odds,[2,.9,1,.8,3],[2,.6,.7,.8,3]);near(f.near.said,114,1e-9,'オッズ15〜150倍で、見込みの高い2組だけを数える');near(f.near.honest,(15+78)/(15+114),1e-9);assert.equal(f.far.honest,1,'1時間前の甘さは別に数える');
  const c=f.copy();c.near.judge(odds,[0,1,1,1,0],[0,0,0,0,0]);assert.ok(c.near.honest<f.near.honest);near(f.near.honest,93/129,1e-9);
  // 来やすさがオッズの割合そのもので、締切に割安さが消える世界なら、見込みは締切後の値へ直っていく
  const c2={now:'2026-12-01T00:00:00Z'},s=new System(emptyState(c2.now),{now:()=>c2.now}),W=world(220,{seed:31,flow:.6});s.append('import',{from:'試験',races:W});s.rebuild();
  let said=0,real=0,n=0;const D=s.brain.derived;for(const r of W.slice(80)){for(const t of D.get(r.id).decision.tickets){const L=D.get(r.id).lite,i=L.keys.indexOf(t.k);n++;said+=100*L.qc[i]*L.oc[i]*L.honest;real+=s.yard.value(r.id,[t.k]).ev}}
  assert.ok(n>=40&&Math.abs(said/n-real/n)<6,(said/n).toFixed(1)+'円と'+(real/n).toFixed(1)+'円');
});
test('買い目への使われ方：締切の見込みで帯と見込みを決め、記録に残す。締切後のオッズがたまると、自分で直る',()=>{
  const c={now:'2026-12-01T00:00:00Z'},s=new System(emptyState(c.now),{now:()=>c.now}),W=world(160,{seed:11,flow:.65});
  assert.equal(s.flowCheck(),null,'まだ記録が無い');s.append('import',{from:'試験',races:W.slice(0,150)});s.rebuild();c.now=W[149].close;
  const F=s.flowCheck();assert.equal(F.n,150);assert.equal(F.learned,150);near(F.keep,.61,.1,'割安さの残る割合');assert.ok(F.model<.7*F.now,'今のオッズのままより、ずれが小さい '+JSON.stringify(F));assert.equal(F.pick,null,'まだ買っていない');
  // 新しい予想：買う組は、締切の見込みでも穴（荒れの配当）に入る。見込みは「来やすさ×締切のオッズの見込み」
  let n=0;for(const r of W.slice(150)){const f=predict(s.brain,{...r,result:undefined});assert.ok(f.ana>0&&f.ana<f.cuts[1],'穴とみなす境目は、荒れの境目より低い');
    for(const t of f.tickets){n++;assert.ok(t.oc>0);near(t.ev,t.pc*t.oc*s.brain.kau.flow.near.honest*f.nao,.01);assert.ok(t.oc*100>=f.ana-10,'締切の見込みでも穴の組 '+t.oc+'倍')}}
  assert.ok(n>0);
  // 今のオッズのままの見込みより、締切後のオッズから出した見込みに近い
  let now=0,oc=0,real=0,m=0;const D=s.brain.derived;for(const id of s.closed.slice(40)){const L=D.get(id).lite,cl=s.races.get(id).result.closing;for(const t of D.get(id).decision.tickets){const i=L.keys.indexOf(t.k);m++;now+=L.qc[i]*L.odds[i];oc+=L.qc[i]*L.oc[i];real+=L.qc[i]*cl.odds[t.k]}}
  assert.ok(m>=20&&Math.abs(oc-real)<.5*Math.abs(now-real),[now/m,oc/m,real/m].map(x=>x.toFixed(3)).join(' '));
  // 買った組の見込み：買う時の画面の値と、締切後のオッズから出し直した値を並べる
  {const {result,...x}=W[150],f=predict(s.brain,x);s.append('import',{from:'試験',races:[{...W[150],frozen:{...f,type:'荒れ',tickets:f.top.slice(0,2).map(t=>({k:t.k,odds:t.odds,pm:t.pm,ev:.8,oc:20}))}}]});s.rebuild();const P=s.flowCheck().pick;assert.equal(P.n,2);near(P.said,80,1e-9);assert.ok(P.real>20&&P.real<200)}
  // 途中から続けても、初めから計算し直しても同じ。締切後のオッズが後から届いても同じ
  const late=W[151],{closing,...res}=late.result;s.append('import',{from:'試験',races:[{...late,result:res}]});s.rebuild();const k0=s.brain.kau.flow.keep;
  s.races.get(late.id).result={...res,closing};s.rebuild();assert.notEqual(s.brain.kau.flow.keep,k0,'後から届いた締切後のオッズも学ぶ');
  const full=replay([...s.races.values()],{cfg:s.cfg,pol:s.pol});near(s.brain.kau.flow.keep,full.kau.flow.keep,1e-12,'初めから計算し直したのと同じ');near(s.brain.kau.tan.mu[2],full.kau.tan.mu[2],1e-12);
  // 買う側だけの学び直しは、同じ変数なら同じ答えになる
  const g=kauSteps(s.brain.derived,s.races,s.cfg.comb);let y;while(!(y=g.next()).done);for(const [id,d] of y.value){const a=D.get(id)||s.brain.derived.get(id),b=s.brain.derived.get(id);if(b.lite){near(d.lite.qc[3],b.lite.qc[3],1e-12);near(d.lite.oc[3],b.lite.oc[3],1e-12)}}
});
