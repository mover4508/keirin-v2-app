// 6.31.0：競輪の近走（日付・場・種目・着・上がり）。データはすべて作りもの（形は実物と同じ）
import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePast,datedRuns,runForm,speedOf,levelOf,hashiriNew} from '../core/kinsou.mjs';
import {StatModel,STAT_FEATURES} from '../core/stat.mjs';
import {parseResult} from '../core/kdreams.mjs';

test('近走の読み取り：今場所（場の名前なし）・前場所・落車・上がり無しを読む',()=>{
  assert.deepEqual(parsePast('12/18 A級初日特選 4着 11.7 [映像] 12/19 A級準決勝 1着 11.9 [映像]'),[[12,18,'','A級初日特選',4,11.7],[12,19,'','A級準決勝',1,11.9]]);
  assert.deepEqual(parsePast('取手 F2 12/5 A級予選 6着 11.8 [映像] 12/6 A級一般 落 [映像]'),[[12,5,'取手','A級予選',6,11.8],[12,6,'取手','A級一般','落',null]]);
  assert.deepEqual(parsePast('いわき平 G3 11/3 S級一予選 2着'),[[11,3,'いわき平','S級一予選',2,null]]);assert.deepEqual(parsePast(''),[]);assert.deepEqual(parsePast('99/99 予選 3着'),[]);
});
test('近走：年をまたいでも日付が合う。新しい順。レースの日より後と、二重は入れない',()=>{
  const L=datedRuns([[12,30,'取手','予選',3,11.5],[1,4,'','予選',2,11.9],[1,4,'','予選',2,11.9],[1,5,'','準決勝',1,11.8]],'2027-01-05','平塚');
  assert.deepEqual(L.map(x=>x.slice(0,2)),[['2027-01-04','平塚'],['2026-12-30','取手']]);
});
test('近走の数：上がりは1周の長さで直す。番組の格で着を直す。1走しか無ければ出さない',()=>{
  // 400m の 12.0秒と、333m の 10.0秒と、500m の 15.0秒は、どれも秒速およそ16.7m
  for(const [v,a] of [['平塚',12],['奈良',10],['高知',15]])assert.ok(Math.abs(speedOf(v,a)-16.7)<.1,v);assert.equal(speedOf('知らない場',12),null);assert.equal(speedOf('平塚',30),null);
  assert.ok(levelOf('S級決勝')>levelOf('S級準決勝')&&levelOf('A級準決勝')>levelOf('A級予選')&&levelOf('A級予選')>levelOf('A級一般'));
  const f=runForm([['2026-12-01','平塚','A級決勝',4,12],['2026-11-30','平塚','A級一般',4,12.5]]);assert.equal(f.kf,3.65);assert.ok(Math.abs(f.up-16.333)<.01);assert.deepEqual(runForm([['2026-12-01','平塚','予選',4,12]]),{});assert.deepEqual(runForm([]),{});
});
test('近走の記録：まだ持っていない走りだけを足す',()=>{
  const R=[{name:'青木',term:100,past:[[12,1,'取手','予選',3,11.5],[12,2,'取手','一般',1,11.7]]},{name:'石井',term:99}],known=new Map();
  const a=hashiriNew(R,'2026-12-10','平塚',known);assert.equal(a['青木|100'].length,2);assert.equal(Object.keys(a).length,1);known.set('青木|100',new Set(['2026-12-01取手']));
  assert.deepEqual(hashiriNew(R,'2026-12-10','平塚',known)['青木|100'].map(x=>x[0]),['2026-12-02']);known.get('青木|100').add('2026-12-02取手');assert.equal(hashiriNew(R,'2026-12-10','平塚',known),null);
});
test('統計の模型：上がりの速さは、効くときだけ重くなる。上がりの無いレースでは何も変えない',()=>{
  let a=7;const r=()=>{a=(a*1103515245+12345)%2147483648;return a/2147483648},g=()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(6.283*r()),combos=[];for(let i=1;i<=7;i++)for(let j=i+1;j<=7;j++)for(let k=j+1;k<=7;k++)combos.push([i,j,k]);
  const keys=combos.map(c=>c.join('-')),race=(has,by)=>{const R=[1,2,3,4,5,6,7].map(n=>({n,score:80+g()*3,line:n,lineSize:1,linePos:0,...(has?{up:16.5+g()*.3,kf:4+g()}:{})}));const o=[...R].map(x=>({n:x.n,v:(by?(x.up-16.5)/.3:(x.score-80)/3)*1.2+g()})).sort((x,y)=>y.v-x.v);return {ctx:{race:{venue:'平塚',riders:R},combos,keys,weather:null},fin:o.map((x,i)=>({rank:String(i+1),n:x.n})),k:o.slice(0,3).map(x=>x.n).sort((x,y)=>x-y).join('-')}};
  const w=(M,name)=>M.mu[STAT_FEATURES.indexOf(name)],A=new StatModel(),B=new StatModel();
  for(let i=0;i<120;i++){const x=race(true,true);A.update(x.ctx,x.k,x.fin);const y=race(false,false);B.update(y.ctx,y.k,y.fin)}
  assert.ok(w(A,'上がりの速さ')>.6&&Math.abs(w(A,'得点'))<.35,w(A,'上がりの速さ').toFixed(2));assert.equal(w(B,'上がりの速さ'),0);assert.equal(w(B,'番組の格で直した着'),0);assert.ok(w(B,'得点')+w(B,'ラインの得点')>.6);
});
test('結果の表：着差・上がり・決まり手も残す（無い欄は足さない）',()=>{
  const row=(c)=>'<tr>'+c.map(x=>'<td>'+x+'</td>').join('')+'</tr>',html=h=>'<html><body><div id="JS_CONTENTS_RESULT"><table><tr>'+h.map(x=>'<th>'+x+'</th>').join('')+'</tr>'+[[1,3,'甲','','11.6','捲','B'],[2,5,'乙','1/2車輪','11.7','差',''],[3,1,'丙','1車身','11.9','','S'],['落',2,'丁','','','','']].map(x=>row(x.slice(0,h.length))).join('')+'</table><p>3連複 1=3=5 1,560円 (6)</p></div></body></html>';
  assert.deepEqual(parseResult(html(['着','車番','選手名','着差','上り','決まり手','S/B'])).finish,[{rank:'1',n:3,ag:'11.6',km:'捲'},{rank:'2',n:5,sa:'1/2車輪',ag:'11.7',km:'差'},{rank:'3',n:1,sa:'1車身',ag:'11.9'},{rank:'落',n:2}]);
  assert.deepEqual(parseResult(html(['着','車番','選手名'])).finish[0],{rank:'1',n:3});
});
