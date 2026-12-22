// 締切のオッズの見込み（6.19.0・core/closing.mjs）の試験：式そのもの・記録からの学び・買い目と見込みへの使われ方。
import test from 'node:test';
import assert from 'node:assert/strict';
import {Flow,closeOdds,trust} from '../core/closing.mjs';
import {System,emptyState} from '../core/system.mjs';
import {replay,predict} from '../core/brain.mjs';
import {world} from './world.mjs';
System.guard=true; // 出来事の中身を書き換えようとしたら止まるようにする（6.20.0）
const near=(a,b,e=1e-9,m)=>assert.ok(Math.abs(a-b)<=e,(m||'')+' '+a+' と '+b),sum=a=>a.reduce((x,y)=>x+y,0);

test('締切のオッズの見込み：3連単と3連複の見方が同じなら動かない。割安に見える組ほど、締切までに割安さが縮む',()=>{
  const odds=[4,8,12,20,40,80],inv=sum(odds.map(o=>1/o)),pm=odds.map(o=>1/o/inv);
  closeOdds(odds,pm,pm,.4).forEach((o,i)=>near(o,odds[i],1e-9,'同じ見方'));
  const p3=[...pm];p3[4]*=1.5;p3[0]-=pm[4]*.5;const oc=closeOdds(odds,pm,p3,.4);
  assert.ok(oc[4]<odds[4]&&oc[0]>odds[0],'3連単が高く見ている組は下がり、低く見ている組は上がる');near(sum([...oc].map(o=>1/o)),inv,1e-9,'控除率は同じ');
  // 見込み（来やすさ×オッズ）：今のオッズのままより低く、割安の無い組よりは高い
  assert.ok(p3[4]*oc[4]<p3[4]*odds[4]&&p3[4]*oc[4]>1/inv);
  near(closeOdds(odds,pm,p3,1)[4],odds[4],1e-9,'もう全部の票が入っているなら、今のオッズのまま');near(closeOdds(odds,pm,p3,0)[4]*p3[4],1/inv,1e-9,'まだ票が無いなら、割安さは残らない');
});
test('もう入っている票の割合：締切に近いほど大きい。締切後のオッズがたまるほど、記録に合わせて直る',()=>{
  const f=new Flow();near(f.share(5),.4,1e-12);assert.ok(f.share(60)<.2&&f.share(60)>.1);assert.ok(f.share(1)>f.share(5)&&f.share(0)>.9&&f.share(0)<1);near(f.share(null),.4,1e-12);
  const pm=[.5,.2,.2,.1],p3=[.42,.28,.17,.13],w=.7,pc=pm.map((x,i)=>w*x+(1-w)*p3[i]);
  for(let i=0;i<400;i++)f.add(pm,p3,pc,5);near(f.share(5),.7,.02,'本当の割合に近づく');
  // 60分前の記録だけでも、同じ物差しで学ぶ
  const g=new Flow(),s=g.share(60)/g.W,pc2=pm.map((x,i)=>w*s*x+(1-w*s)*p3[i]);for(let i=0;i<4000;i++)g.add(pm,p3,pc2,60);near(g.W,.7,.03);
  const h=f.copy();h.add(pm,p3,p3,5);assert.equal(f.n,400);assert.equal(h.n,401);assert.ok(h.W<f.W);
  // 同じ見方のレース（差が無い）からは、何も学ばない
  const k=new Flow();k.add(pm,pm,pm,5);near(k.W,.4,1e-12);
});
test('3連単の信じ方：票が多ければほぼそのまま、少なければ3連複に寄せる。0票の組も、来ないとは決めない',()=>{
  const pm=[.6,.3,.1],p3=[.5,.3,.2];
  const many=trust(p3,pm,1e9),few=trust(p3,pm,10),none=trust(p3,pm,0);many.forEach((x,i)=>near(x,p3[i],1e-4));few.forEach((x,i)=>near(x,pm[i],1e-2));near(sum([...few]),1,1e-12);none.forEach((x,i)=>near(x,p3[i],1e-12,'票数が分からないときは、そのまま使う'));
  const z=trust([.7,.3,0],pm,5000);assert.ok(z[2]>0&&z[2]<.05);near(sum([...z]),1,1e-12);
});
test('買い目への使われ方：締切の見込みで帯と見込みを決め、記録に残す。締切後のオッズがたまると、自分で直る',()=>{
  const c={now:'2026-12-01T00:00:00Z'},s=new System(emptyState(c.now),{now:()=>c.now}),W=world(160,{seed:11,flow:.65});
  assert.equal(s.flowCheck(),null,'まだ記録が無い');s.append('import',{from:'試験',races:W.slice(0,150)});s.rebuild();c.now=W[149].close;
  const F=s.flowCheck();assert.equal(F.n,150);near(F.w,.65,.08,'もう入っている票の割合');assert.ok(F.model<.7*F.now,'今のオッズのままより、ずれが小さい '+JSON.stringify(F));
  // 新しい予想：買う組は、締切の見込みでも穴（荒れの配当）に入る。見込みは「来やすさ×締切のオッズの見込み」
  let n=0;for(const r of W.slice(150)){const f=predict(s.brain,{...r,result:undefined}),cuts=f.cuts;
    for(const t of f.tickets){n++;assert.ok(t.oc>0);near(t.ev,t.pc*t.oc,.01);assert.ok(t.oc*100>=cuts[1]-10,'締切の見込みでも穴の組 '+t.oc+'倍')}}
  assert.ok(n>0);
  // 今のオッズのままの見込みより、締切後のオッズから出した見込みに近い
  let now=0,oc=0,real=0,m=0;const D=s.brain.derived;for(const id of s.closed.slice(40)){const L=D.get(id).lite,cl=s.races.get(id).result.closing;for(const t of D.get(id).decision.tickets){const i=L.keys.indexOf(t.k);m++;now+=L.qc[i]*L.odds[i];oc+=L.qc[i]*L.oc[i];real+=L.qc[i]*cl.odds[t.k]}}
  assert.ok(m>=20&&Math.abs(oc-real)<.5*Math.abs(now-real),[now/m,oc/m,real/m].map(x=>x.toFixed(3)).join(' '));
  // 途中から続けても、初めから計算し直しても同じ。締切後のオッズが後から届いても同じ
  const late=W[150],{closing,...res}=late.result;s.append('import',{from:'試験',races:[{...late,result:res}]});s.rebuild();const w0=s.brain.flow.W;
  s.races.get(late.id).result={...res,closing};s.rebuild();assert.notEqual(s.brain.flow.W,w0,'後から届いた締切後のオッズも学ぶ');
  near(s.brain.flow.W,replay([...s.races.values()],{cfg:s.cfg,pol:s.pol}).flow.W,1e-12,'初めから計算し直したのと同じ');
});
