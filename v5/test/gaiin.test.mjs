// 6.33.0：外れとお金の本当の原因（観察→分析→計画→実行）。どれも作り物のレース
import './mae-hou.mjs';
import test from './mae.mjs';
import assert from 'node:assert/strict';
import {shapeOf,shapes,kinds,causesOf,causeKey,byCause,say,yen100,ceiling,keirinKinds,KEIRIN,autoKinds,AUTO,RELATED} from '../core/gaiin.mjs';
import {modelMoves} from '../core/moves.mjs';
import {scanKey} from '../core/loop.mjs';
import {System,emptyState} from '../core/system.mjs';
import {rng} from '../core/explore.mjs';
import {world} from './world.mjs';

const keys=[];for(let a=1;a<=7;a++)for(let b=a+1;b<=7;b++)for(let c=b+1;c<=7;c++)keys.push([a,b,c].join('-'));
const soft=s=>{const e=keys.map(k=>Math.exp(k.split('-').reduce((a,n)=>a+s[n-1],0))),z=e.reduce((a,b)=>a+b,0);return e.map(x=>x/z)},draw=(p,r)=>{let u=r(),i=0;while(i<p.length-1&&(u-=p[i])>0)i++;return i};
// n レース：予想は p。本当は、bias の分だけ1番車が強い
const make=(n,bias,seed)=>{const r=rng(seed),L=[];for(let i=0;i<n;i++){const s=Array.from({length:7},()=>(r()-.5)*2),p=soft(s),y=draw(soft(s.map((v,j)=>j?v:v+bias)),r),T=keys.map((k,i)=>[k,p[i]]).filter(x=>x[1]<.07).sort((a,b)=>b[1]-a[1]).slice(0,2).map(x=>x[0]);
  L.push({keys,p,y,T,low:i=>p[i]>=.07,of:{'1番車':[1],単騎:[2,3],番手:[4],三番手:[5]}})}return L};

test('外れの形：荒れなかった・一人違い・二人以上違いを、買った組と来た組から決める',()=>{
  assert.equal(shapeOf(['1-2-3','2-4-6'],'2-4-6',false),'当たり');assert.equal(shapeOf(['1-2-3'],'1-2-3',true),'当たり','買った組なら、堅くても当たり');
  assert.equal(shapeOf(['1-2-3'],'1-2-4',true),'荒れなかった');assert.equal(shapeOf(['1-2-3','4-5-6'],'4-5-7',false),'一人違い');assert.equal(shapeOf(['1-2-3'],'3-4-5',false),'二人以上違い');assert.equal(shapeOf(['1-2-3'],'4-5-6',false),'二人以上違い');
});
test('原因の判定：予想どおりの世界では原因を作り出さず、本当にかたよった世界では、そのかたよりを名指しする',()=>{
  let wrong=0;for(let s=1;s<=20;s++){const L=make(200,0,s),S=shapes(L),K=kinds(L,['1番車','単騎','番手','三番手']);if(causesOf(S,K).length)wrong++;
    assert.equal(S.rows.reduce((a,r)=>a+r.n,0),200);assert.ok(Math.abs(S.rows.reduce((a,r)=>a+r.exp,0)-200)<1e-6)}
  assert.ok(wrong<=3,'偶然を原因と呼ぶのは20回に1回ほど：'+wrong);
  const L=make(300,1,7),C=causesOf(shapes(L),kinds(L,['1番車','単騎','番手','三番手']));assert.equal(C[0].name,'1番車');assert.equal(C[0].over,false);assert.match(say(C[0]),/「1番車」の選手を低く見すぎている（3着までに 実際\d+人・見込み\d+人）/);assert.match(causeKey(C),/1番車＋/);
  assert.equal(kinds(L.slice(0,3),['1番車'])[0].few,true,'数が少ないうちは判定しない');
});
test('計画：原因に近い案から先に並べ替える。案は減らず、原因が無ければ順番はそのまま',()=>{
  const s=new System(emptyState('2026-12-06T00:00:00Z'),{now:()=>'2026-12-06T00:00:00Z'}),M=modelMoves(s.cfg),A=byCause(M,[{name:'単騎',over:false}]);
  assert.equal(byCause(M,[]),M);assert.equal(A.length,M.length);assert.equal(new Set(A.map(x=>x.id)).size,M.length);assert.ok(RELATED.単騎.test(A[0].id),A[0].id);
  for(const k of KEIRIN)assert.ok(M.some(m=>RELATED[k].test(m.id)),k+'に近い案がある');
});
test('ループ：外れの原因が新しく見つかったら、結果が2割たまるのを待たずに、近い案から調べ直す。同じ原因では何度も調べ直さない',()=>{
  const W=world(40,{seed:12}),s=new System(emptyState('2026-12-06T00:00:00Z'),{now:()=>'2026-12-20T00:00:00Z'});s.append('import',{from:'試験',races:W.slice(0,25)});s.rebuild();
  const L=s.state.loop,set=()=>{L.scan={...(L.scan||{}),model:{key:scanKey(s,'model'),n:25,step:'済み',rows:{},result:'良い案なし'}};L.kuse={key:scanKey(s,'model'),size:1e9,n:0,tried:0,list:[],rows:{},open:false}};set(); // くせ探し（6.62.0）は済んだことにする
  const found=[{name:'単騎',kind:'種類',n:30,exp:18,p:1e-4,over:false}];let C=found;s.gaiin=()=>({causes:C});
  assert.equal(s.exploreOnce().rest,true,'結果が増えるまでは調べ直さない');
  s.append('import',{from:'試験',races:W.slice(25)});s.rebuild();for(const k of ['policy','buy'])L.scan[k]={key:scanKey(s,k),n:1e9,step:'済み',rows:{}};C=[];assert.equal(s.exploreOnce().rest,true,'原因が無ければ、いつもどおり待つ');
  C=found;s.exploreOnce();const B=L.scan.model;assert.equal(B.step,'調べる');assert.equal(B.cause,'単騎＋');assert.ok(RELATED.単騎.test(Object.keys(B.rows)[0]));assert.match(L.metaLog.at(-1).text,/外れの原因が見つかったので、近い案から調べ直す：「単騎」/);
  B.step='済み';delete B.queue;B.n=25;assert.equal(s.exploreOnce().rest,true,'同じ原因では、もう一度は調べ直さない');
});
test('100円の行き先：手数料・割高さ・選び方・運を足すと、実際の戻りになる',()=>{
  const Y=yen100([{stake:200,back:0,rate:75,tickets:[{ev:80,zone:70},{ev:90,zone:72}]},{stake:100,back:1200,rate:74,tickets:[{ev:60,zone:71}]}]);
  assert.ok(Math.abs(100+Y.rows.reduce((a,r)=>a+r.yen,0)-Y.back)<1e-9);assert.equal(Y.back,400);assert.ok(Math.abs(Y.hope-230/3)<1e-9);assert.ok(Math.abs(Y.rows[0].yen-(-76/3))<1e-9);assert.equal(Y.rows[2].name,'組の選び方');assert.ok(Math.abs(Y.rows[2].yen-17/3)<1e-9);assert.equal(yen100([]),null);
});
// 6.38.0
test('どこまで伸ばせるか：買うレースの割合と点数は今と同じにそろえ、いちばん良い組とレースを選んだときの見込みを出す',()=>{
  const R=[{n:1,evs:[80,100,60],buy:true,now:80},{n:2,evs:[90,70,110],buy:false,now:160},{n:1,evs:[50,55],buy:false,now:50},{n:3,evs:[85,95],buy:true,now:170}],C=ceiling(R);
  assert.equal(C.races,4);assert.equal(C.buys,2);assert.ok(Math.abs(C.best-100)<1e-9,'1点100円のレースと、2点で平均100円のレース');assert.ok(Math.abs(C.now-250/4)<1e-9);
  assert.equal(ceiling([]),null);assert.equal(ceiling([{n:1,evs:[80],buy:false,now:80}]),null,'買うレースが無ければ出さない');
  const at='2026-12-06T00:00:00Z',s=new System(emptyState(at),{now:()=>at});assert.equal(s.gaiin().top,null);s.append('import',{from:'試験',races:world(120,{seed:3})});s.rebuild();const T=s.gaiin().top;
  assert.ok(T,'作り物のレースでも出る');assert.ok(T.best>=T.now,'いちばんうまく選べたときは、今より低くならない');assert.equal(T.buys,[...s.outcome(s.pol)].filter(([id,x])=>x.stake&&s.yard.has(id)&&s.brain.derived.get(id).lite.p3).length);
});
test('選手の種類：出走表の値だけで決まる（オッズや人気は使わない）',()=>{
  const r={riders:[{n:1,score:100,line:1,lineSize:3,linePos:1,mark:5,form:2,age:24},{n:2,score:95,line:1,lineSize:3,linePos:2,mark:4,form:4,age:40},{n:3,score:90,line:1,lineSize:3,linePos:3,form:6,age:50},{n:4,score:98,line:2,lineSize:1,linePos:0,mark:3,form:5,age:30},{n:5,score:80,line:3,lineSize:2,linePos:1,form:3,age:22},{n:6,score:70,line:3,lineSize:2,linePos:2,form:7,age:33}],scratched:[]},K=keirinKinds(r);
  assert.deepEqual(Object.keys(K).sort(),[...KEIRIN].sort());assert.deepEqual(K['得点1・2位'],[1,4]);assert.deepEqual(K.単騎,[4]);assert.deepEqual(K.番手,[2,6]);assert.deepEqual(K.三番手,[3]);assert.deepEqual(K.いちばん強いライン,[1,2,3]);assert.deepEqual(K.印のない人,[3,5,6]);
  assert.deepEqual(keirinKinds({...r,odds:[{k:'1-2-3',odds:2}]}),K);assert.deepEqual(keirinKinds({...r,riders:r.riders.map(x=>({...x,line:null,lineSize:null,linePos:null}))}).単騎,[],'並びが分からないレースでは、単騎と呼ばない');
  const A=autoKinds({riders:[{n:1,hande:0,trial:3.4,rank:'B-90',d:{form:2}},{n:2,hande:10,trial:3.3,rank:'S-3',d:{form:6}},{n:7,hande:20,trial:3.35,rank:'A-20'},{n:8,hande:20,gone:true}]});assert.deepEqual(Object.keys(A).sort(),[...AUTO].sort());assert.deepEqual(A.いちばん重いハンデ,[7]);assert.deepEqual(A.試走がいちばん速い,[2]);assert.deepEqual(A.S級,[2]);
});
test('まとめ役：今の買い方の外れと選手の種類を数え、画面へ渡す。記録が無くても止まらない',()=>{
  const at='2026-12-06T00:00:00Z',s=new System(emptyState(at),{now:()=>at});assert.deepEqual(s.gaiin().causes,[]);assert.equal(s.gaiin().yen,null);assert.equal(s.summary().gaiin.shape.n,0);
  s.append('import',{from:'試験',races:world(120,{seed:3})});s.rebuild();const G=s.gaiin();assert.ok(G.shape.n>10);assert.equal(G.shape.rows.reduce((a,r)=>a+r.n,0),G.shape.n);assert.equal(G.kinds.length,KEIRIN.length);assert.equal(s.gaiin(),G,'同じ記録なら計算し直さない');
  if(G.yen)assert.ok(Math.abs(100+G.yen.rows.reduce((a,r)=>a+r.yen,0)-G.yen.back)<1e-6);
});
