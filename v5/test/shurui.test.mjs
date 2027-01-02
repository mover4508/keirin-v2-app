// 7.12.0：だれが来るかの読みを、レースの種類ごとに直す。種目（予選・決勝など）を、出走表の見出しから読む。オッズは使わない
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Shurui,shuruiOf,shumokuOf} from '../core/shurui.mjs';
import {parseCard,shumokuIn} from '../core/kdreams.mjs';
import {parse} from '../core/html.mjs';
import {copyBrain,learnOne,newBrain,look} from '../core/brain.mjs';
import {foldBrain,unfoldBrain} from '../core/utsushi.mjs';
import {System,emptyState} from '../core/system.mjs';
import {comboSet} from '../core/combos.mjs';
import {rng} from '../core/explore.mjs';
import '../auto/hontai.mjs';
import {world} from './world.mjs';
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<=e,a+' と '+b),cars=[1,2,3,4,5,6,7],{keys}=comboSet(cars),combos=keys.map(k=>k.split('-').map(Number));
test('レースの種類：クラスと種目。ガールズは種目で分けない。読めない種目は、無いものとして扱う',()=>{
  const r=(cls,o={})=>({riders:cars.map(n=>({n,cls})),div:'男子',...o});assert.deepEqual(shuruiOf(r('S1')),['S級']);assert.deepEqual(shuruiOf(r('A3',{shumoku:'チャレンジ一般'})),['A級3班','種目 一般']);assert.deepEqual(shuruiOf(r('A2',{shumoku:'A級準決勝'})),['A級1・2班','種目 準決勝']);assert.deepEqual(shuruiOf(r('L1',{div:'ガールズ',shumoku:'ガールズ予選1'})),['ガールズ']);assert.deepEqual(shuruiOf(r('')),[]);
  assert.deepEqual(['A級特一般','S級初日特選','A級特予選','A級決勝','ふしぎな種目',null].map(shumokuOf),['特一般','特選','予選','決勝','ほか',null]);
});
test('種目の読み取り：スマホ向け・パソコン向けのページの見出しから。見出しに無ければ null で、予想は止めない',()=>{
  const F=n=>fs.readFileSync(new URL('./fixtures/'+n,import.meta.url),'utf8');assert.equal(parseCard(F('kdreams-card-toyohashi1.html'),{code:'4520261209020001'}).shumoku,'ガールズ予選2');assert.equal(parseCard(F('kdreams-sp-card.html'),{venue:'佐世保',round:9}).shumoku,'A級決勝');
  const t=(h,n=1)=>shumokuIn(parse(h),n);assert.equal(t('<div class="racecard_header"><h2 class="title"><span class="status">Ｓ級準決勝</span></h2></div>'),'S級準決勝');for(const h of ['<p>1R 予選の結果はこちら</p>','<div class="racecard_header"><span class="status">発売中</span></div>','<div class="racecard_header"><span class="status">とても長い見出しの文の中に予選という字がある</span></div>','<div class="race_info"><span>2R</span><span>A級予選</span></div>'])assert.equal(t(h),null,h);
});
// ガールズだけ、得点の高い人がはっきり来る世界（男子は、いまの見込みどおり）
function sekai(omosa,n=700){
  const R=rng(7),S=new Shurui(),G={ガールズ:[0,0],男子:[0,0]};
  for(let i=0;i<n;i++){const girl=i%3===0,riders=cars.map(k=>({n:k,cls:girl?'L1':'A2',score:80+12*R()})),race={id:i,div:girl?'ガールズ':'男子',riders},ctx={race,combos},h=combos.map(()=>.2+R()),t=h.reduce((a,b)=>a+b,0),q=Float64Array.from(h,x=>x/t),m=riders.reduce((a,x)=>a+x.score,0)/7,sd=Math.sqrt(riders.reduce((a,x)=>a+(x.score-m)**2,0)/7),z=riders.map(x=>(x.score-m)/sd),w=combos.map((c,j)=>q[j]*Math.exp(girl?omosa*c.reduce((a,k)=>a+z[k-1],0):0)),T=w.reduce((a,b)=>a+b,0);
    const p=S.look(ctx,q);near(p.reduce((a,b)=>a+b,0),1,1e-9);let u=R()*T,y=0;while(y<34&&(u-=w[y])>0)y++;if(i>n/2){const g=G[girl?'ガールズ':'男子'];g[0]+=Math.log(p[y]/q[y]);g[1]++}S.learn(ctx,y)}
  return {S,g:G.ガールズ[0]/G.ガールズ[1],d:G.男子[0]/G.男子[1]};
}
test('ガールズだけ得点がよく効く世界：ガールズの読みだけを直し、男子はほとんど変えない。ちがいの無い世界では、どちらも直さない',()=>{
  const a=sekai(.5),b=sekai(0);assert.ok(a.g>.08,'ガールズ '+a.g);assert.ok(Math.abs(a.d)<.02,'男子 '+a.d);const s=Object.fromEntries(a.S.summary().map(x=>[x.name,x]));assert.ok(s.ガールズ.use>.95&&s.ガールズ.omosa[0]>.3);assert.ok(s['A級1・2班'].use<.5);
  assert.ok(Math.abs(b.g)<.02&&Math.abs(b.d)<.02,b.g+' / '+b.d);
});
test('本体につながっている：写し・続きからでも同じ答え。オッズを変えても変わらない。種目は、記録・画面・学びに届く',()=>{
  const W=world(130,{seed:61,shiki:true}).map((r,i)=>({...r,...(i%2?{shumoku:'A級一般'}:{})})),A=newBrain();for(const r of W.slice(0,100))learnOne(A,r,false);const c=copyBrain(A),u=unfoldBrain(foldBrain(copyBrain(A)));for(const r of W.slice(100,120))for(const B of [A,c,u])learnOne(B,r,false);const f=B=>JSON.stringify([B.shurui.summary(),B.shurui.n]);assert.equal(f(c),f(A));assert.equal(f(u),f(A));assert.ok(A.shurui.summary().some(x=>x.name==='種目 一般'&&x.n>=55));
  const {result,...o}=W[125];void result;assert.deepEqual([...look(A,o).q],[...look(A,{...o,odds:o.odds.map(x=>({...x,odds:x.odds*2+1}))}).q]);
  const s=new System(emptyState('2027-01-31T00:00:00Z'),{now:()=>W[100].at});s.append('import',{from:'試験',races:W.slice(0,100)});s.rebuild();const {result:x,...p}=W[101];void x;s.fix(p,undefined,p.at);assert.equal(s.detail(p.id).shumoku,'A級一般');assert.ok(s.summary().learning.shurui.length);assert.ok(s.summary().learning.vars.some(v=>/種類ごと/.test(v.name)));
});
