// 6.31.0：競輪の近走（日付・場・種目・着・上がり）。データはすべて作りもの（形は実物と同じ）
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePast,datedRuns,runForm,levelOf,hashiriNew} from '../core/kinsou.mjs';
import {StatModel,STAT_FEATURES,statFeatures} from '../core/stat.mjs';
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
test('近走の数：番組の格で着を直す。1走しか無ければ出さない。上がりは予想に使わない（6.32.0）',()=>{
  assert.ok(levelOf('S級決勝')>levelOf('S級初日特選')&&levelOf('A級初日特選')>levelOf('A級準決勝')&&levelOf('A級準決勝')>levelOf('A級予選')&&levelOf('A級予選')>levelOf('A級特一般')&&levelOf('A級特一般')>levelOf('A級一般'));assert.equal(levelOf('A級特予選'),-.3);
  assert.deepEqual(runForm([['2026-12-01','平塚','A級決勝',4,12],['2026-11-30','平塚','A級一般',4,12.5],['2026-11-29','平塚','A級予選','落',null]]),{kf:3.65});assert.deepEqual(runForm([['2026-12-01','平塚','予選',4,12]]),{});assert.deepEqual(runForm([]),{});
});
test('近走の記録：まだ持っていない走りだけを足す',()=>{
  const R=[{name:'青木',term:100,past:[[12,1,'取手','予選',3,11.5],[12,2,'取手','一般',1,11.7]]},{name:'石井',term:99}],known=new Map();
  const a=hashiriNew(R,'2026-12-10','平塚',known);assert.equal(a['青木|100'].length,2);assert.equal(Object.keys(a).length,1);known.set('青木|100',new Set(['2026-12-01取手']));
  assert.deepEqual(hashiriNew(R,'2026-12-10','平塚',known)['青木|100'].map(x=>x[0]),['2026-12-02']);known.get('青木|100').add('2026-12-02取手');assert.equal(hashiriNew(R,'2026-12-10','平塚',known),null);
});
test('統計の模型：近走の平均は、全員に「番組の格で直した着」があるときだけ、それを使う（6.32.0）',()=>{
  const k=STAT_FEATURES.indexOf('近走の平均'),R=[1,2,3,4,5].map(n=>({n,score:80,line:n,recent:[n,n],kf:6-n,up:16+n})),col=R=>statFeatures({venue:'平塚',riders:R},null).map(x=>x[k]);
  const a=col(R);assert.ok(a[0]>a[4],'番組の格で直した着で並ぶ');const b=col(R.map(x=>x.n===3?{...x,kf:undefined}:x));assert.ok(b[0]<b[4],'1人でも無ければ、着の数字で並ぶ（混ぜない）');assert.deepEqual(b,col(R.map(({kf,up,...x})=>x)));
  assert.ok(!STAT_FEATURES.some(x=>/上がり/.test(x)));assert.ok(statFeatures({venue:'平塚',riders:R},null).every(x=>x.length===STAT_FEATURES.length));assert.ok(new StatModel().mu.length===STAT_FEATURES.length);
});
test('結果の表：着差・上がり・決まり手も残す（無い欄は足さない）',()=>{
  const row=(c)=>'<tr>'+c.map(x=>'<td>'+x+'</td>').join('')+'</tr>',html=h=>'<html><body><div id="JS_CONTENTS_RESULT"><table><tr>'+h.map(x=>'<th>'+x+'</th>').join('')+'</tr>'+[[1,3,'甲','','11.6','捲','B'],[2,5,'乙','1/2車輪','11.7','差',''],[3,1,'丙','1車身','11.9','','S'],['落',2,'丁','','','','']].map(x=>row(x.slice(0,h.length))).join('')+'</table><p>3連複 1=3=5 1,560円 (6)</p></div></body></html>';
  assert.deepEqual(parseResult(html(['着','車番','選手名','着差','上り','決まり手','S/B'])).finish,[{rank:'1',n:3,ag:'11.6',km:'捲'},{rank:'2',n:5,sa:'1/2車輪',ag:'11.7',km:'差'},{rank:'3',n:1,sa:'1車身',ag:'11.9'},{rank:'落',n:2}]);
  assert.deepEqual(parseResult(html(['着','車番','選手名'])).finish[0],{rank:'1',n:3});
});
