import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Ver.3 の同着（KEIRIN.JPは「同着」と書かず、同じ着の数字を2回書く）と、着の数字がない行（落車・失格など）の読み取り
const html=readFileSync(new URL('../v3/index.html',import.meta.url),'utf8');
const pick=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const ctx={};
runInNewContext('const keyOf=a=>[...a].sort((x,y)=>x-y).join("-");'+pick('function resultFinish(','function topCombos(')+pick('function topCombos(','const winKeys='),ctx);
const J=x=>JSON.parse(JSON.stringify(x));
const fin=o=>Object.fromEntries(Object.entries(o).map(([k,r])=>[k,{rank:r}]));

test('3着同着は当たり組が2組、ほかの同着は1組',()=>{
 assert.deepEqual(J(ctx.topCombos(fin({7:1,3:2,1:3,5:3,2:5}))),['1-3-7','3-5-7']);
 assert.deepEqual(J(ctx.topCombos(fin({1:1,2:2,3:2,4:4}))),['1-2-3']);
 assert.deepEqual(J(ctx.topCombos(fin({1:1,2:1,3:3,4:4}))),['1-2-3']);
 assert.deepEqual(J(ctx.topCombos(fin({1:1,2:2,3:3,4:3,5:3}))),['1-2-3','1-2-4','1-2-5']);
 assert.equal(ctx.tieOf(fin({1:1,2:2,3:3,4:4})),null);
 assert.deepEqual(J(ctx.tieOf(fin({7:1,3:2,1:3,5:3}))),[{rank:3,ids:[1,5]}]);
});

test('着順の表で、同じ着の数字が2回あっても両方読む',()=>{
 const t='着\t車番\t選手名\t年齢\t府県\t期別\t級班\t着差\t上り\t決まり手\tH/B\t個人状況\n1\n\n7\t長川\t23\n2\n\n3\t中川\t40\n3\n\n1\t村本\t45\n3\n\n5\t山本\t34\n5\n\n2\t飯田\t27';
 const f=ctx.resultFinish(t,[1,2,3,4,5,6,7]);
 assert.equal(f[1].rank,3);assert.equal(f[5].rank,3);assert.equal(f[7].rank,1);
});

test('着の数字がない行（落車棄権・失格）も、その選手を「着なし」として読む',()=>{
 const t='着\t車番\t選手名\t年齢\n1\n\n7\t小橋\t53\t\t差し\n2\n\n2\t荻原\t32\n3\n\n6\t天野\t28\n\n3\t栗田\t43\t\t\t\t\t落車棄権\n\n1\t仁藤\t28\t\t\t\t\t失格外帯線内進入';
 const f=ctx.resultFinish(t,[1,2,3,4,5,6,7]);
 assert.equal(f[3].rank,null);assert.equal(f[3].status,'落車棄権');
 assert.equal(f[1].rank,null);assert.match(f[1].status,/^失格/);
 assert.equal(f[6].rank,3);
});
