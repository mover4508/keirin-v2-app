import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Ver.3（v3/index.html）の「市場を超える試み」の回収率の計算を、素直な計算と突き合わせる
const html=readFileSync(new URL('../v3/index.html',import.meta.url),'utf8');
const start=html.indexOf('function momAdd(');
const end=html.indexOf('/* 採用の基準：',start);
assert.ok(start>=0&&end>start,'回収率の計算の関数が見つからない');
const ctx={Math,Array};
runInNewContext(html.slice(start,end),ctx);

// レースごとの (点数, 払戻÷100円)
const races=[[3,0],[1,2.3],[2,0],[3,12.5],[1,0],[2,4.1],[3,0],[1,1.8],[2,0],[3,7.7]];
const sum=a=>a.reduce((s,x)=>s+x,0);

test('回収率は払戻の合計÷購入の合計（お金の重み）',()=>{
 const o={};for(const x of races)ctx.momAdd(o,x);
 const r=ctx.ratioOf(o), R=sum(races.map(x=>x[1]))/sum(races.map(x=>x[0]));
 assert.ok(Math.abs(r.R-R)<1e-12);
 // 誤差（デルタ法）を素直に計算したものと同じ
 const n=races.length, ab=sum(races.map(x=>x[0]))/n;
 const u=races.map(([s,y])=>(y-R*s)/ab), se=Math.sqrt(sum(u.map(v=>v*v))/(n-1)/n);
 assert.ok(Math.abs(r.se-se)<1e-9);
});

test('同じレースどうしの差：同じ買い目なら差も散らばりも0',()=>{
 const o={};for(const [s,y] of races)ctx.momAdd(o,[s,y,s,y]);
 const d=ctx.ratioDiff(o);
 assert.ok(Math.abs(d.D)<1e-12);assert.equal(d.se,0);
});

test('同じレースどうしの差は、それぞれの回収率の差',()=>{
 const other=[[1,0],[1,0],[1,0],[1,0],[1,0],[1,4.1],[1,0],[1,1.8],[1,0],[1,0]];
 const o={};races.forEach((b,i)=>ctx.momAdd(o,[other[i][0],other[i][1],b[0],b[1]]));
 const d=ctx.ratioDiff(o);
 const Rp=sum(other.map(x=>x[1]))/sum(other.map(x=>x[0])), Rb=sum(races.map(x=>x[1]))/sum(races.map(x=>x[0]));
 assert.ok(Math.abs(d.D-(Rp-Rb))<1e-12);assert.ok(d.se>0);
});
