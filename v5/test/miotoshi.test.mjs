// 6.39.0：オッズが見落とした所の学びと、新しい材料（作り物のレースと文）
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Mio,mioFeatures,MIO_NAMES,tilted} from '../core/miotoshi.mjs';
import {commentKind,runKind,readZairyo,zairyoOf,ZAIRYO} from '../core/zairyo.mjs';
import {rng} from '../core/explore.mjs';
import {parseCard} from '../core/kdreams.mjs';
import {System,emptyState} from '../core/system.mjs';
import {world} from './world.mjs';
System.guard=true;

const combos=[];for(let a=1;a<=7;a++)for(let b=a+1;b<=7;b++)for(let c=b+1;c<=7;c++)combos.push([a,b,c]);
const draw=(p,r)=>{let u=r(),i=0;while(i<p.length-1&&(u-=p[i])>0)i++;return i},norm=a=>{const z=a.reduce((x,y)=>x+y,0);return a.map(x=>x/z)};
// 作り物のレース：オッズの来やすさ base。本当は、「自力」と言った選手が hid の分だけ、オッズより来やすい
const make=(r,hid)=>{const s=Array.from({length:7},()=>(r()-.5)*2),says=s.map(()=>r()<.4?1:3),riders=s.map((_,i)=>({n:i+1,score:80+r()*20,win:r()*40,top2:r()*60,top3:r()*80,clsRank:2,mark:0,gear:3.92,age:30,form:3,S:1,B:1,starts:20,nige:1,makuri:1,sashi:1,marker:1,term:100,style:'両',line:i+1,lineSize:1,linePos:0,sz:{c:says[i]}}));
  const base=norm(combos.map(c=>Math.exp(c.reduce((a,n)=>a+s[n-1],0)))),real=norm(base.map((p,k)=>p*Math.exp(combos[k].reduce((a,n)=>a+(says[n-1]===1?hid:0),0))));return {race:{riders,venue:'試験'},base,y:draw(real,r)}};
test('見落としの学び：見落としが無い世界では、使う強さは下がり、来やすさはほぼ変わらない。ある世界では、強くなり、どこかを名指しする',()=>{
  const run=(hid,seed,n=250)=>{const r=rng(seed),M=new Mio();for(let i=0;i<n;i++){const x=make(r,hid);M.learn(x.base,mioFeatures(x.race,combos),x.y)}return M};
  for(const seed of [1,2,3]){const M=run(0,seed),S=M.summary();assert.ok(S.use<.2,'使う強さ '+S.use);assert.ok(S.gain>-.3,'無くても、損は小さい '+S.gain)}
  const M=run(.8,4),S=M.summary();assert.ok(S.use>.9,'使う強さ '+S.use);assert.ok(S.gain>5);assert.match(S.top[0].name,/コメント/);
  const r=rng(9),x=make(r,.8),F=mioFeatures(x.race,combos),q=M.mix(x.base,F);assert.ok(Math.abs(q.reduce((a,b)=>a+b,0)-1)<1e-9);const has=combos.findIndex(c=>c.every(n=>x.race.riders[n-1].sz.c===1)),no=combos.findIndex(c=>c.every(n=>x.race.riders[n-1].sz.c===3));if(has>=0&&no>=0)assert.ok(q[has]/x.base[has]>q[no]/x.base[no]);
  // 覚えておいた直し方を掛けると、同じ答えになる
  const t=q.map((v,i)=>v/x.base[i]);tilted(x.base,t).forEach((v,i)=>assert.ok(Math.abs(v-q[i])<1e-12));assert.equal(tilted(x.base,null),x.base);
  const C=M.copy();C.learn(x.base,F,x.y);assert.equal(C.n,M.n+1,'写しを動かしても、元は変わらない');assert.deepEqual(M.mix(x.base,F),q);assert.equal(MIO_NAMES.length,F[0].length);
});
test('新しい材料：コメントと走り評は、意味の種類だけを残す。書かれていないものは、推定で埋めない',()=>{
  for(const [t,k] of [['自力。',1],['自力自在。',1],['先行で。',1],['前々。',2],['決めず。',2],['自在に。',2],['山田君。',3],['鈴木さん。',3],['関東3番手。',3],['地元勢へ。',3],['単騎で。',4],['------',null],['',null],['がんばります',null]])assert.equal(commentKind(t),k,t);
  for(const [t,k] of [['離れ流込み詳細',-1],['番手抜出す',1],['押切り詳細',1],['先行不発',-1],['詳細',null],['-',null]])assert.equal(runKind(t),k,t);
  assert.equal(readZairyo({}),null);assert.deepEqual(readZairyo({comment:'自力。',total:' 5 ',kiai:true,laps:[11.8,12.2],named:true,same:[[1,2,3,4]],venue:[[NaN,1,2,3]],big:[[0,0,0,0],[1,0,0,1]]}),{c:1,t:5,k:1,a:12,l:[6,10],b:[1,2],m:1});
  const Z=zairyoOf([{sz:{c:1,t:6,l:[5,10]}},{sz:{c:3,t:4,l:[0,10]}},{}]);assert.equal(Z[0].length,ZAIRYO.length);for(let k=0;k<ZAIRYO.length;k++)assert.ok(Math.abs(Z.reduce((a,z)=>a+z[k],0))<1e-9,'平均との差');assert.ok(Z[0][4]>0&&Z[0][9]>Z[1][9]);assert.ok(zairyoOf([{},{}]).every(z=>z.every(v=>v===0)));
});
test('新しい材料：スマホ向けの出走表から読み、文やほかの選手の名前は残さない',()=>{
  const names=['試験 一郎','見本 二郎','架空 三郎','作物 四郎','仮名 五郎','例示 六郎','模擬 七郎'],who=i=>'<td class="bracket">'+(i+1)+'</td><td class="num"><span>'+(i+1)+'</span></td><td class="rider bdr_r">'+names[i]+'<br><span class="home">愛 知/30/100/A1</span></td>',th='<th>枠番</th><th>車番</th><th class="bdr_r">選手名府県/年齢/期別/級班</th>';
  const table=(head,row,pre='',preH='')=>'<table><tr>'+preH+th+head+'</tr>'+names.map((_,i)=>'<tr>'+pre.replace('#',String(i+2))+who(i)+row(i)+'</tr>').join('')+'</table>',say=['自力。','試験君。','単騎で。','決めず。','------','中部3番手。','自力。'];
  const four=(lab,f)=>'<table><tr>'+th.replace(/<th/g,'<th rowspan="2"')+'<th rowspan="2">競走得点</th><th colspan="4">'+lab+'</th></tr><tr><th>1着</th><th>2着</th><th>3着</th><th>着外</th></tr>'+names.map((_,i)=>'<tr>'+who(i)+'<td>90.00</td>'+f(i).map(v=>'<td> '+v+' </td>').join('')+'</tr>').join('')+'</table>';
  const html='<html><body><p>豊橋競輪 レース詳細 2026年12月10日 レース詳細 1R Ｆ２ 投票締切 20:52 12/10（水）2日目</p><div class="racecard_table">'+table('<th>競走得点</th><th>S</th><th>B</th><th>逃</th><th>捲</th><th>差</th><th>マ</th>',()=>'<td>90.00</td><td>1</td><td>1</td><td>1</td><td>1</td><td>1</td><td>1</td>')
    +table('<th>脚</th><th>ギヤ倍数</th>',()=>'<td>両</td><td>3.92</td>','<td class="tip">◎</td><td class="kiai"> </td><td class="evaluation bdr_r"><span>#</span></td>','<th>予想</th><th>好気合</th><th>総評</th>')+table('<th>勝率</th><th>2連対率</th><th>3連対率</th>',()=>'<td>25.0%</td><td>50.0%</td><td>75.0%</td>')+table('<th>1着</th><th>2着</th><th>3着</th><th>着外</th>',()=>'<td>5</td><td>5</td><td>5</td><td>5</td>')
    +table('<th>選手コメント</th>',i=>'<td class="comment">'+say[i]+'</td>')+table('<th>開催日レース</th><th>着順</th><th>走り評</th>',i=>'<td>初日1R</td><td>5</td><td>'+(i?'離れ流込み':'番手抜出す')+'詳細</td>')
    +table('<th>今場所成績日付/種目/着順/上り</th>',i=>'<td>12/9 Ａ級予選 3着 1'+(i%3)+'.5 [映像]</td>')+four('年間勝利度数【決勝】',()=>[0,1,0,1])+four('年間勝利度数【準決】',()=>[1,0,0,2])+four('年間勝利度数【予選】',()=>[2,2,2,4])+four('同走路年間勝利度数【400】',i=>[i,0,0,10])+four('当所5年',()=>[0,0,0,0])
    +'</div><dl><dt>レース評</dt><dd><p class="racereview">試験が駆けて押し切る。</p></dd></dl></body></html>';
  const C=parseCard(html,{round:1,venue:'豊橋'}),R=C.riders,text=JSON.stringify(R.map(r=>r.sz));
  assert.deepEqual(R.map(r=>r.sz.c??null),[1,3,4,2,null,3,1]);assert.deepEqual(R.map(r=>r.sz.t),[2,3,4,5,6,7,8]);assert.deepEqual(R.map(r=>r.sz.r),[1,-1,-1,-1,-1,-1,-1]);assert.deepEqual(R.map(r=>r.sz.m??0),[1,0,0,0,0,0,0]);
  assert.deepEqual(R[3].sz.b,[2,5]);assert.deepEqual(R[3].sz.o,[6,10]);assert.deepEqual(R[3].sz.l,[3,13]);assert.deepEqual(R[3].sz.v,[0,0]);assert.equal(R[3].sz.a,10.5);assert.ok(R.every(r=>r.sz.k===undefined),'空の欄は、好気合にしない');
  assert.doesNotMatch(text,/試験|君|番手|抜出|押し切/,'文や名前は残さない');
});
test('見落としの学び：予想には使わない。途中の写しから続きを計算しても、初めからと同じ',()=>{
  const at='2026-12-20T00:00:00Z',s=new System(emptyState(at),{now:()=>at}),W=world(90,{seed:8});s.append('import',{from:'試験',races:W.slice(0,60)});s.rebuild();const q0=s.brain.derived.get(W[40].id).lite;
  assert.ok(q0.tilt.length===q0.q.length);assert.ok(s.brain.mio.n>30);s.append('import',{from:'試験',races:W.slice(60)});s.rebuild();const t=new System(structuredClone(s.state),{now:()=>at});
  assert.deepEqual(s.brain.mio.w,t.brain.mio.w);assert.deepEqual(s.brain.mio.L[0].mu,t.brain.mio.L[0].mu);
  // 結果の後ろのレースの値は、前のレースの直し方に入らない
  assert.deepEqual(s.brain.derived.get(W[40].id).lite.tilt,q0.tilt);const S=s.summary().learning.mio;assert.equal(S.n,s.brain.mio.n);assert.equal(S.with,0);
});
