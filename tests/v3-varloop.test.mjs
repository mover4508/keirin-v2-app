import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Ver.3 の変数の見直し（無制限のメタループ）の動きを確かめる
const html=readFileSync(new URL('../v3/index.html',import.meta.url),'utf8');
const pick=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const ctx={Math,Number,Object,Infinity};
runInNewContext(pick('function varNext(','function varCmp(')+pick('function varCmp(','function* varLoop(')+'const sum=a=>a.reduce((s,x)=>s+x,0);',ctx);

test('動かす値は近くから遠くまで広がり、範囲の上限を決めずに、数として表せなくなるか意味の範囲を出たら止まる',()=>{
 const mul={step:{mul:1.5,min:0}}, add={step:{add:.1,min:0,max:1}};
 assert.equal(ctx.varNext(mul,3,1,0),4.5);assert.equal(ctx.varNext(mul,3,-1,0),2);
 const ups=[];for(let j=0;;j++){const y=ctx.varNext(mul,3,1,j);if(y==null)break;ups.push(y);assert.ok(j<64);}
 assert.ok(ups.length>5&&ups.every((y,i)=>i===0||y>ups[i-1]));
 assert.equal(ctx.varNext(add,.5,1,0),.6);assert.equal(ctx.varNext(add,.5,1,1),.8);assert.equal(ctx.varNext(add,.5,1,2),null);
 assert.equal(ctx.varNext(add,0,-1,0),null);
});

test('同じレースどうしで外れ具合を比べる（良くなった分が正）',()=>{
 const base={a:2,b:3,c:1,d:2.5}, cand={a:1.9,b:2.9,c:0.95,d:2.4};
 const r=ctx.varCmp(base,cand);assert.equal(r.n,4);assert.ok(r.mean>0&&r.z>0);
 const same=ctx.varCmp(base,base);assert.equal(same.mean,0);assert.equal(same.z,null);
});

test('打ち切りの秒数（autoMetaLimit）を使っていない',()=>{assert.ok(!html.includes('autoMetaLimit'));});
