import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Ver.3 3.44.0：①区分 ②自信度 ③点数と買い目 の順に決める。区分ごとの買い目の範囲は重ならない（今までのデータの割合から計算）
const html=readFileSync(new URL('../v3/index.html',import.meta.url),'utf8');
const pick=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const ctx={};
runInNewContext('const sum=a=>a.reduce((s,x)=>s+x,0);const r2=(x,d=2)=>Math.round(x*10**d)/10**d;const CATS=["堅め","標準","荒れ"];'+pick('function oddsPos(','function choose('),ctx);
const V={judgeMin:6,zoneW1:.5,zoneW2:.5,keepMem:300};
const oddsOf=n=>{const o={};for(let i=0;i<n;i++)o['k'+i]=+(1.5*Math.pow(1.12,i)).toFixed(1);return o;};

test('どの組も区分の範囲のどれか1つだけに入り、人気の順に 堅め・標準・荒れ と並ぶ（重ならない）',()=>{
 for(const n of [10,20,35,56,84]){
  const odds=oddsOf(n), z=ctx.zonesOf({vars:V,zoneU:[]},odds), ord=Object.entries(odds).sort((a,b)=>a[1]-b[1]).map(([k])=>z.of[k]);
  assert.equal(ord.length,n);
  const rank={堅め:0,標準:1,荒れ:2};for(let i=1;i<ord.length;i++)assert.ok(rank[ord[i]]>=rank[ord[i-1]],`${n}組で並びが逆`);
  for(const c of ['堅め','標準','荒れ'])assert.ok(ord.includes(c),`${n}組で${c}の範囲が空`);
  const R=z.range;assert.ok(R.堅め.to<R.標準.from&&R.標準.to<R.荒れ.from,'範囲が重なる');
 }
});

test('境目は、区分ごとに結果が実際に決まった位置の真ん中から計算する（データが少ない区分は理論の位置へ寄せる）',()=>{
 const zoneU=[];for(let i=0;i<60;i++)zoneU.push([0.15+0.002*i,1,'堅め']);for(let i=0;i<60;i++)zoneU.push([0.45+0.002*i,1,'標準']);
 const B=ctx.zoneB({vars:{...V},zoneU});
 assert.ok(B.mid.堅め<B.mid.標準&&B.mid.標準<B.mid.荒れ);
 assert.ok(B.b1>B.mid.堅め&&B.b1<B.mid.標準&&B.b2>B.mid.標準&&B.b2<B.mid.荒れ);
 assert.ok(Math.abs(B.mid.堅め-0.21)<0.03,'堅めの真ん中はデータに近い');
 assert.equal(B.n.荒れ,0);
 const B2=ctx.zoneB({vars:{...V,zoneW1:.25},zoneU});assert.ok(B2.b1<B.b1,'境目の変数で動く');
});

test('予想は ①区分 ②自信度 ③点数と買い目 の順に決める',()=>{
 const p=pick('function predict(','/* ---------- ');
 const a=p.indexOf('classify(state,F,d.p'), b=p.indexOf('confPick(state,cls.cat'), c=p.indexOf('choose(state,F,d,race,cls.cat,undefined,ctop?.k,ctop?.key)');
 assert.ok(a>0&&b>a&&c>b);
});
