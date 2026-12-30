// 6.48.0：ほかのサイトの材料・対戦の学び・材料の学び（ページも名前も、すべて作りもの）
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseTaisen,parseKisha,parseIchi,nkId,nkURL,grid} from '../core/netkeirin.mjs';
import {parse,all} from '../core/html.mjs';
import {createHoka,HOKA} from '../hoka.mjs';
import {createFetcher} from '../fetcher.mjs';
import {Taisen,KEEP} from '../core/taisen.mjs';
import {KIKIME,kikimeFeatures,newKikime} from '../core/kikime.mjs';
import {System,emptyState} from '../core/system.mjs';
import {rng} from '../core/explore.mjs';
import {world} from './world.mjs';
import {makeSite} from './site.mjs';
System.guard=true;

const NAMES=['試験一郎','見本二郎','架空三郎','作物四郎','仮名五郎','例示六郎','模擬七郎'],names=new Map(NAMES.map((x,i)=>[i+1,x])),waku=i=>i<5?'<td>'+(i+1)+'</td>':i===5?'<td rowspan="2">6</td>':'';
const W=[[0,0,0,1,1,1,0],[0,0,0,1,0,0,0],[0,1,0,0,0,1,0],[0,0,0,0,0,0,0],[0,1,1,0,0,1,0],[0,0,1,0,0,0,0],[0,0,0,3,0,0,0]]; // W[i][j]＝iがjに先着した数
// 本物のページと同じ形（12/28にスマホが残した見本から）：印の選択の列がはさまる・左右2つの表に分かれる・名前は3文字に略し、読みがなが前に付く
const sel='<td class="Player_Select"><select><option>--</option><option>◎</option><option>▲</option></select><label><div></div></label></td>',short=n=>n.slice(0,3);
const taisenPage=(w=W,nm=NAMES)=>'<html><body><h2>対戦表 (直近1年間)</h2><table><tr><th>枠番</th><th>車番</th><th>切替</th><th style="display:none">選手名</th></tr>'+nm.map((n,i)=>'<tr>'+waku(i)+'<td>'+(i+1)+'</td>'+sel+'<td><a>'+n+'</a></td></tr>').join('')+'</table><table><tr><th>枠番</th><th>車番</th><th><span></span></th><th>選手名</th><th>総合</th>'+nm.map(n=>'<th>'+short(n)+'</th>').join('')+'</tr>'
  +nm.map((n,i)=>{const a=w[i].reduce((x,y)=>x+y,0),b=w.reduce((x,r)=>x+r[i],0);return '<tr>'+waku(i)+'<td>'+(i+1)+'</td><td></td><td><div><a>'+n.slice(0,2)+' '+n.slice(2)+'</a></div></td><td>'+a+'-'+b+'</td>'+w[i].map((v,j)=>'<td>'+(i===j?'-':v+w[j][i]?'<a>'+v+'-'+w[j][i]+'</a>':'')+'</td>').join('')+'</tr>'}).join('')+'</table></body></html>';
const kishaPage=(marks,nm=NAMES)=>'<html><body><table><thead><tr><th>枠</th><th>車<br></th><th><input value="切替"></th><th>本<br>紙<br></th><th>選手名<br></th><th>競走得点</th><th>S</th><th>H</th><th>B</th><th>1着</th><th>2着</th><th>3着</th><th>着外</th></tr></thead>'+nm.map((n,i)=>'<tr>'+waku(i)+'<td>'+(i+1)+'</td>'+sel+'<td><span style="display:none">'+marks[i]+'</span></td><td><div><span style="display:none">テストメイ</span><a>'+short(n)+'</a></div></td><td>80.12</td><td>1</td><td>'+(i*2)+'</td><td>3</td><td>3</td><td>1</td><td>2</td><td>13</td></tr>').join('')+'</table></body></html>';
const ichiPage=(v,nm=NAMES)=>'<html><body><ul><li>位置別</li></ul><h3>同一ライン（並び予想［位置別勝率］）</h3>'+[6,0,3,4,1,2,5].map(i=>'<div><span>'+(i+1)+'</span><span>'+nm[i].slice(0,3)+'</span><span>'+v[i].toFixed(1)+'%</span></div>').join('')+'</body></html>';

test('ほかのサイト：対戦表・記者の順位・位置ごとの勝率を、枠番の結合があっても車番ごとに読む。合わないときは、理由を付けて「なし」にする',()=>{
  const T=parseTaisen(taisenPage(),names);assert.deepEqual([...T.entries()],[[1,[3,3]],[2,[1,3]],[3,[2,4]],[4,[0,5]],[5,[3,4]],[6,[1,4]],[7,[3,3]]]);
  const P=m=>{const x=parseKisha(kishaPage(m),names);return [x.wait,[...x.map.values()].map(o=>o.p)]};assert.deepEqual(P([2,4,5,3,5,100,1]),[null,[4,2,1,3,1,0,5]]);assert.deepEqual(P(['○','△','×','▲','','','◎']),[null,[4,2,1,3,0,0,5]]);
  assert.deepEqual([...parseKisha(kishaPage([2,4,5,3,5,100,1]),names).map.values()].map(o=>o.hm),[0,.1,.2,.3,.4,.5,.6],'ホームを取った回数÷（走った数＋1）');
  assert.deepEqual([...parseIchi(ichiPage([20.7,10.7,0,6.5,19.4,9,43.9]),names).entries()].sort((a,b)=>a[0]-b[0]).map(x=>x[1]),[.207,.107,0,.065,.194,.09,.439]);
  // 別のレースのページ・列のずれ・まだ出ていない
  const other=new Map([...names].map(([n,x])=>[n,'別人'+x.slice(2)]));assert.throws(()=>parseTaisen(taisenPage(),other),/合わない/);assert.throws(()=>parseKisha(kishaPage([1,2,3,4,5,0,0]),other),/合わない/);assert.throws(()=>parseIchi(ichiPage([1,1,1,1,1,1,1]),other),/読めない/);
  assert.throws(()=>parseTaisen('<html></html>',names),/見つからない/);{const x=parseKisha(kishaPage(['','','','','','','']),names);assert.match(x.wait,/まだ出ていない/);assert.ok([...x.map.values()].every(o=>o.p===undefined&&o.hm!=null),'印の前でも、ホームの割合は使う')}assert.throws(()=>parseIchi('<html></html>',names),/見つからない/);
  assert.throws(()=>parseTaisen(taisenPage().replace('<td>3-0</td>','<td>9-0</td>'),names),/合わない/,'勝ちと負けの合計で、読みちがいを見つける');
  assert.equal(grid(all(parse('<table><tr><td rowspan="2">1</td><td>2</td></tr><tr><td>3</td></tr></table>'),x=>x.tag==='table')[0])[1][1].t,'3');
  assert.equal(nkId('2026-12-28','13',1),'202612281301');assert.equal(nkId('2026-12-28','13',13),null);assert.equal(nkURL('taisen','202612281301'),'https://keirin.netkeiba.com/race/match_list/?race_id=202612281301');
});

const riders=NAMES.map((name,i)=>({n:i+1,name})),race=(k=1,close='2026-12-28T10:40:00+09:00')=>({id:'2026-12-28|いわき平|'+k,date:'2026-12-28',venue:'いわき平',round:k,code:'13202612280100'+String(k).padStart(2,'0'),close});
function setup(reply){const home=fs.mkdtempSync(path.join(os.tmpdir(),'hoka-'));let clock='2026-12-28T00:00:00Z';const seen=[],waits=[],bad=[];
  const mk=()=>createHoka({home,now:()=>clock,sleep:async ms=>{waits.push(ms)},sample:(...a)=>bad.push(a),fetchImpl:async url=>{seen.push(url);const r=reply(url);if(r instanceof Error)throw r;const st=typeof r==='number'?r:200,b=new TextEncoder().encode(st===200?r:'');return {ok:st===200,status:st,url,headers:{get:()=>'text/html; charset=UTF-8'},arrayBuffer:async()=>b.buffer}}});
  return {home,seen,waits,bad,mk,h:mk(),at:t=>{clock=t}}}
const good=u=>u.includes('match_list')?taisenPage():u.includes('/entry/')?kishaPage([2,4,5,3,5,100,1]):ichiPage([20.7,10.7,0,6.5,19.4,9,43.9]);
test('ほかのサイトの段取り：1レースに1回・3ページだけ。間隔を4秒以上あけ、名前は残さない。起動し直しても取り直さない',async()=>{
  const S=setup(good),x=race(),cfg={leadLast:5};assert.equal(S.h.next([x],cfg),x);await S.h.take(x,riders);assert.equal(S.seen.length,3);assert.ok(S.seen.every(u=>u.startsWith('https://keirin.netkeiba.com/race/')&&u.endsWith('race_id=202612281301')));
  assert.ok(S.waits.filter(w=>w>HOKA.gap-1500).length>=2,'間隔');assert.equal(S.h.next([x],cfg),null,'取れたら、もう行かない');assert.equal(S.mk().next([x],cfg),null,'起動し直しても');
  const R=riders.map(r=>({...r,...(r.n===1?{sz:{c:1}}:{})}));assert.equal(S.h.attach(x.id,R),7);assert.deepEqual(R[0].sz,{c:1,h:[3,3],hm:0,p:4,w:.207});assert.deepEqual(R[5].sz,{h:[1,4],hm:.5,p:0,w:.09});assert.equal(S.h.attach('2026-12-28|奈良|1',R),0);
  assert.doesNotMatch(fs.readFileSync(path.join(S.home,'hoka.json'),'utf8'),/試験|見本|架空|一郎/,'名前は残さない');const s=S.h.status();assert.deepEqual([s.races,s.taisen,s.kisha,s.ichi,s.count,s.why],[1,1,1,1,3,null]);
  // 締切が近い順。決め直しに間に合わないもの・遠いものは見ない
  const L=[race(3,'2026-12-28T11:40:00+09:00'),race(2,'2026-12-28T11:05:00+09:00'),race(4,'2026-12-28T09:06:00+09:00'),race(5,'2026-12-28T16:00:00+09:00')];assert.equal(S.h.next(L,cfg).round,2);assert.equal(S.h.next([L[2],L[3]],cfg),null);
  S.h.tidy('2026-12-29');assert.equal(Object.keys(S.h._state().races).length,0);
});
test('ほかのサイトの段取り：断られたらその日は行かない。続けてつながらなければ3時間休む。1日400回まで。読めないページは見本を1つだけ残す',async()=>{
  const cfg={leadLast:5};
  for(const code of [403,429]){const S=setup(()=>code),x=race();await S.h.take(x,riders);assert.equal(S.seen.length,1,'1回でやめる');assert.equal(S.h.next([race(2)],cfg),null);assert.match(S.h.status().rest.why,/今日はもう/);S.at('2026-12-28T15:30:00Z');assert.ok(S.h.next([{...race(2,'2026-12-29T02:00:00+09:00'),date:'2026-12-29'}],cfg),'次の日はまた行く')}
  {const S=setup(()=>new TypeError('fetch failed'));await S.h.take(race(1),riders);await S.h.take(race(2),riders);assert.equal(S.seen.length,6);assert.match(S.h.status().rest.why,/3時間/);assert.equal(S.h.next([race(3)],cfg),null);S.at('2026-12-28T03:01:00Z');assert.ok(S.h.next([race(3,'2026-12-28T14:00:00+09:00')],cfg))}
  {const S=setup(()=>'<html><body>作りが変わったページ</body></html>'),x=race();await S.h.take(x,riders);assert.deepEqual(S.bad.map(b=>b[0]),['nktaisen','nkshutsuba','nkdata']);assert.equal(S.h.next([x],cfg),null,'すぐには取り直さない');S.at('2026-12-28T00:25:00Z');assert.ok(S.h.next([x],cfg));await S.h.take(x,riders);assert.equal(S.bad.length,3,'見本は1日に1回');S.at('2026-12-28T00:50:00Z');assert.equal(S.h.next([x],cfg),null,'2回であきらめる');assert.match(S.h.status().why,/対戦表/);const R=[{n:1}];S.h.attach(x.id,R);assert.equal(R[0].sz,undefined)}
  {const S=setup(good);S.h._state().count={day:'2026-12-28',n:HOKA.day-2};assert.equal(S.h.next([race()],cfg),null)}
});
test('ガールズは、並びが無いので2ページだけ。オッズとの勝負は、100レースごとの勝ち数を、結果のあとに数える（6.49.0）',async()=>{
  const S=setup(good),x=race();await S.h.take(x,riders.map(r=>({...r,cls:'L1'})));assert.equal(S.seen.length,2);assert.ok(S.seen.every(u=>!u.includes('/data/')));assert.equal(S.h.status().why,null);assert.equal(S.h.next([x],{leadLast:5}),null);
  const at='2026-12-28T00:00:00Z',s=new System(emptyState(at),{now:()=>at});s.append('import',{from:'試験',races:world(130,{seed:6})});s.rebuild();s.brain.loss=Array.from({length:230},(_,i)=>({id:'2026-12-'+String(10+Math.floor(i/20)).padStart(2,'0')+'|熊本|1',model:i>=130&&i%5?1:3,market:i===0?null:2}));
  const g=s.shobu();assert.equal(g.n,229);assert.deepEqual(g.sets.map(x=>[x.n,x.win]),[[100,0],[100,80]].slice(-g.sets.length));assert.ok(g.sets.at(-1).gap>0);s.brain.loss=[];assert.equal(s.shobu(),null);
});
test('対戦の学び：前に当たった相手への先着を、直近40走で数える。失格などの着は数えない。写しを動かしても元は変わらない',()=>{
  const T=new Taisen(),R=riders.slice(0,3).map(x=>({...x,term:100})),fin=(...a)=>a.map((n,i)=>({n,rank:String(i+1)}));T.learn({riders:R},fin(1,2,3));T.learn({riders:R},[{n:2,rank:'1'},{n:1,rank:'2'},{n:3,rank:'失'}]);
  assert.deepEqual([...T.of({riders:R}).entries()],[[1,[2,3]],[2,[2,3]],[3,[0,2]]]);const C=T.copy();C.learn({riders:R},fin(3,2,1));assert.deepEqual(T.of({riders:R}).get(3),[0,2]);assert.deepEqual(C.of({riders:R}).get(3),[2,4]);
  for(let i=0;i<60;i++)T.learn({riders:R},fin(1,2,3));assert.ok([...T.m.values()].every(a=>a.length<=2*KEEP));assert.equal(T.of({riders:R}).get(1)[1],2*KEEP);
});
test('材料の学び：効く材料があれば信用が上がり、無ければ上がらない。材料の無いレースは、予想を変えない',()=>{
  const combos=[];for(let a=1;a<=7;a++)for(let b=a+1;b<=7;b++)for(let c=b+1;c<=7;c++)combos.push([a,b,c]);const draw=(p,r)=>{let u=r(),i=0;while(i<p.length-1&&(u-=p[i])>0)i++;return i},norm=a=>{const z=a.reduce((x,y)=>x+y,0);return a.map(x=>x/z)};
  const run=(hid,seed)=>{const r=rng(seed),M=newKikime();for(let i=0;i<250;i++){const R=riders.map(x=>({n:x.n,sz:{p:Math.floor(r()*6),h:[Math.floor(r()*4),3],w:r()/2}})),s=R.map(()=>r()-.5),base=norm(combos.map(c=>Math.exp(c.reduce((a,n)=>a+s[n-1],0)))),real=norm(base.map((p,k)=>p*Math.exp(hid*combos[k].reduce((a,n)=>a+R[n-1].sz.p-2.5,0))));M.learn(base,kikimeFeatures({riders:R},combos,null),draw(real,r))}return M.summary(KIKIME)};
  const S=run(.5,1);assert.ok(S.use>.9,'使う強さ '+S.use);assert.match(S.top[0].name,/記者の順位/);assert.ok(S.top[0].w>0);const Z=[7,14,21,28,35].map(k=>run(0,k));assert.ok(Z.reduce((a,z)=>a+z.use,0)/Z.length<.15);assert.ok(Z.every(z=>z.gain>-.2),'効かない材料でも、損はごく小さい');
  assert.equal(kikimeFeatures({riders:riders.map(x=>({n:x.n,name:x.name}))},combos,new Taisen()),null);
});
test('買い目に届いているか：オッズを使わない形でも、材料が予想を動かす。書き出して戻しても、途中の写しから続けても、同じ答え',()=>{
  const at='2026-12-28T00:00:00Z',s=new System(emptyState(at),{now:()=>at}),r=rng(5),L=world(120,{seed:6}).map(x=>{const win=new Set(x.result.k.split('-').map(Number));return {...x,riders:x.riders.map(y=>({...y,sz:{p:win.has(y.n)?5-Math.floor(r()*2):Math.floor(r()*3)}}))}});
  s.append('import',{from:'試験',races:L.slice(0,100)});s.rebuild();assert.ok(s.pol.noOdds,'オッズを使わない形');assert.ok(s.brain.kiki.n>50);assert.ok(s.brain.kiki.summary(KIKIME).use>.9);
  s.append('import',{from:'試験',races:L.slice(100)});s.rebuild();const late=L.slice(-15).map(x=>s.brain.derived.get(x.id)?.lite).filter(Boolean),none=new System(emptyState(at),{now:()=>at});none.append('import',{from:'試験',races:L.map(x=>({...x,riders:x.riders.map(({sz,...y})=>y)}))});none.rebuild();
  const loss=S=>L.slice(-40).reduce((a,x)=>a-Math.log(S.brain.derived.get(x.id).qY||1e-3),0)/40;assert.ok(late.length&&loss(s)<loss(none)-.3,'材料で外れ具合が小さくなる '+loss(s)+' '+loss(none));
  const t=new System(structuredClone(s.state),{now:()=>at});assert.deepEqual(s.brain.kiki.w,t.brain.kiki.w);assert.deepEqual([...s.brain.tai.m],[...t.brain.tai.m]);assert.deepEqual(s.brain.derived.get(L.at(-1).id).lite.q,t.brain.derived.get(L.at(-1).id).lite.q);
  const G=s.summary().learning.kiki;assert.ok(G.site>90&&G.use>.9);
});
test('自動取得とつなぐ：手のあいた時にほかのサイトを見て、材料が予想の記録に入る。ほかのサイトが断っても、予想は止まらない',async()=>{
  for(const ok of [true,false]){
    const home=fs.mkdtempSync(path.join(os.tmpdir(),'hoka2-'));let clock='2026-12-28T00:30:00Z';const now=()=>clock,sys=new System(emptyState(clock),{now}),site=makeSite({day:'2026-12-28',places:['熊本'],rounds:2,first:10*60+40,seed:3,now,nine:0,girls:0,gone:0}),nk=[];
    const byRound=u=>[...site.races.values()].find(r=>r.round===+u.slice(-2)),page=u=>{const r=byRound(u),nm=r.riders.map(x=>x.name.replace(/\s/g,''));return u.includes('match_list')?taisenPage(W,nm):u.includes('/entry/')?kishaPage([2,4,5,3,5,100,1],nm):ichiPage([20,10,0,6,19,9,43],nm)};
    const f=createFetcher({home,getSys:()=>sys,run:async fn=>fn(),save:()=>{},backup:()=>{},now,fetchImpl:site.fetchImpl(0),sleep:async()=>{},notify:()=>{},hoka:x=>createHoka({home,now,sleep:async()=>{},...x,fetchImpl:async u=>{nk.push(u);if(!ok)return {ok:false,status:403,url:u,headers:{get:()=>''}};const b=new TextEncoder().encode(page(u));return {ok:true,status:200,url:u,headers:{get:()=>'text/html; charset=UTF-8'},arrayBuffer:async()=>b.buffer}}})});
    f.set({enabled:true,leadFirst:60,leadLast:5});for(let i=0;i<150;i++){await f.tick();clock=new Date(Date.parse(clock)+30e3).toISOString()}
    const r=sys.races.get('2026-12-28|熊本|1');assert.ok(r?.frozen,'予想は出る');assert.equal(nk.length,ok?6:1);assert.equal(r.riders.some(x=>x.sz?.h),ok);if(ok){assert.ok(r.riders.every(x=>x.sz.p!=null&&x.sz.w!=null));assert.equal(f.status().hoka.races,2)}else assert.match(f.status().hoka.rest.why,/断られた/);
    assert.equal(f.status().trouble.length,0,'ほかのサイトのことで、困っているとは出さない');
    // 切れば、行かない
    if(ok){f.set({hoka:false});assert.equal(f.status().hoka.on,false)}
  }
});
test('手で貼ったレース：一覧にあれば、60分前を待たずに自動の出走表へ引き継ぎ、締切が入る。1回の貼り付けにつき1回。結果まで自動で入る（6.48.1）',async()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'hoka3-'));let clock='2026-12-28T00:03:00Z';const now=()=>clock,sys=new System(emptyState(clock),{now}),site=makeSite({day:'2026-12-28',places:['熊本'],rounds:2,first:12*60,seed:4,now,nine:0,girls:0,gone:0,lateLine:0}),R=[...site.races.values()].find(r=>r.round===1),id=R.id;
  const f=createFetcher({home,getSys:()=>sys,run:async fn=>fn(),save:()=>{},backup:()=>{},now,fetchImpl:site.fetchImpl(0),sleep:async()=>{},notify:()=>{}});f.set({enabled:true,leadFirst:60,leadLast:3});await f.tick();assert.equal(sys.races.size,0,'まだ60分前ではない');
  // 貼り付けた形：締切が無い
  const c=(await import('../core/kdreams.mjs')).parseCard(await (async()=>{const r=await site.fetchImpl(0)('https://keirin.kdreams.jp/x/racedetail/'+R.code+'/');return new TextDecoder().decode(await r.arrayBuffer())})(),{code:R.code});const other=new System(emptyState(clock),{now});await other.autoRace(c,null,{code:R.code});
  const base=structuredClone(other.races.get(id));delete base.fetched;base.close=null;sys.append('predict',{race:base});sys.rebuild();assert.equal(sys.view(sys.races.get(id)).close,null);
  await f.tick();const r=sys.races.get(id),v=sys.view(r);assert.ok(r.fetched);assert.equal(r.close,R.close,'締切が入る（締切の3時間前でも）');assert.equal(v.closeBasis,'公式');assert.equal(r.versions.length,1,'貼った予想も残る');
  await f.tick();await f.tick();assert.equal(sys.races.get(id).versions.length,1,'1回だけ');
  for(let i=0;i<460;i++){await f.tick();clock=new Date(Date.parse(clock)+30e3).toISOString()}
  assert.equal(sys.races.get(id).versions.length,2,'締切の3分前に、もう1度決め直す');assert.ok(sys.races.get(id).result,'結果も自動で入る');
});
test('ほかのサイトの回数の配分（6.54.0）：まだ見ていないレースの分を先に取っておく。足りない日は、「荒れ」のレースだけを見る',async()=>{
  const S=setup(good),cfg={leadLast:5},at=i=>new Date(Date.parse('2026-12-28T00:30:00Z')+i*10*60e3).toISOString(),L=Array.from({length:12},(_,i)=>race(i+1,at(i))),set=n=>{S.h._state().count={day:'2026-12-28',n}};
  set(HOKA.day-36);assert.equal(S.h.next(L,cfg,()=>false).round,1,'足りていれば、締切が近い順に全部見る');
  set(HOKA.day-30);assert.equal(S.h.next(L,cfg,()=>false),null,'足りなければ、見ない');assert.equal(S.h.next(L,cfg,x=>x.round===7).round,7,'荒れのレースは、足りなくても見る');assert.equal(S.h.next(L,cfg).round,1);
  // 取り直しは、余った回数だけで
  S.h._state().races[L[0].id]={n:1,date:'2026-12-28'};set(HOKA.day-35);assert.equal(S.h.next(L,cfg,()=>true).round,2,'取り直しより、まだ見ていないレース');set(HOKA.day-36);assert.equal(S.h.next(L,cfg,()=>true).round,1);
});
