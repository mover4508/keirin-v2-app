// 6.68.0：地方競馬（楽天競馬の読み取り・手帳・予想・1日の通し・止まったとき）。データはすべて作り物（test/chihou-world.mjs・chihou-site.mjs）。並びは本物のページと同じ
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {chihouWorld,dayC,dayK,cardObj} from './chihou-world.mjs';
import {chihouSite,chihouPages} from './chihou-site.mjs';
import {mihari,ima} from './ima.mjs';
import * as Y from '../chihou/yomi.mjs';
import {ChihouTecho,chara,isBan,MEYASU} from '../chihou/techo.mjs';
import {ITEMS,PRIOR,SOZAI,table,ChihouStat} from '../chihou/enjin.mjs';
import {ITEMS as KITEMS} from '../keiba/enjin.mjs';
import {ChihouSystem,chihouState,toRace} from '../chihou/hontai.mjs';
import {createChihou,unpackChihou,CHIHOU_X,CHIHOU_Y} from '../chihou/index.mjs';
import {CFG} from '../chihou/toru.mjs';
import {context,runEngines,enginesOf,withDefaults} from '../core/engines.mjs';
import {newBrain,learnOne,look} from '../core/brain.mjs';
import {modelMoves} from '../core/moves.mjs';
import {createKako} from '../fune/manabi.mjs';
import {broken} from '../core/kimari.mjs';
import {fold,unfold} from '../core/utsushi.mjs';
const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-chihou-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},T0='2026-12-29T00:00:00Z';
const W=chihouWorld({seed:3,pool:240,to:'2027-01-06'}),P=chihouPages(W),DAY='2026-12-29',of=(day,v)=>W.by.get(day).find(m=>m.venue===v),any=(v,no=0)=>{for(const d of [...W.days].reverse()){const m=of(d,v);if(m&&d<='2026-12-29')return no?m.races.find(r=>r.no===no)||m.races[1]:m.races[1]}};
const make=(t,{home,site={},w=W,...x}={})=>{const h=home||tmp(t),S=chihouSite(w,site),told=[],A=createChihou({home:h,now:S.now,fetchImpl:S.f,notify:(a,b)=>told.push(a+' '+b),settings:()=>({kiroku:false,leadLast:5}),...x});return {home:h,S,A,told,async go(min,sec=20){for(let i=0;i<min*60/sec;i++){await A.tick();S.step(sec)}}}};
test('地方競馬の読み取り：その日の開催・出馬表・結果を、本物と同じ並びのページから読む。オッズ・人気・馬主は1つも残さない',()=>{
  const D=Y.parseDay(P.day(DAY,Date.parse(DAY+'T00:00:00Z')),DAY);assert.deepEqual(D.places.map(p=>[p.id,p.venue]),W.by.get(DAY).map(m=>[m.id,m.venue]));assert.ok(D.places.every(p=>p.id.length===16));assert.throws(()=>Y.parseDay('<html>工事中</html>',DAY),/形/);assert.deepEqual(Y.parseDay('<html>本日の開催はありません</html>',DAY).places,[]);
  for(const v of ['大井','帯広']){const r=any(v),C=Y.parseCard(P.card(r,{T:Date.parse(r.day+'T00:00:00Z')})),w=cardObj(r);assert.deepEqual([C.day,C.code,C.venue,C.no,C.start,C.close,C.dist,C.cls,C.surf,C.ban],[r.day,r.code,r.venue,r.no,r.start,r.close,r.dist,r.cls,'ダ',v==='帯広']);assert.deepEqual(C.nos,W.by.get(r.day).find(m=>m.venue===v).races.map(x=>x.no),'その場のレースの番号も分かる');
    assert.equal(C.riders.length,r.run.length);C.riders.forEach((x,i)=>{const y=r.run[i],z=w.riders[i];assert.deepEqual([x.n,x.w,x.h,x.name,x.sex,x.age,x.kg,x.jn],[y.n,y.w,y.h.id,y.h.name,y.h.sex,y.h.age,y.kg,y.j.name]);assert.deepEqual(x.rec.a,y.rec);assert.equal(x.bw,null,'馬体重は、まだ出ていない');assert.equal(x.past.length,y.past.length);
      x.past.forEach((p,k)=>{const q=z.past[k];assert.deepEqual([p.d,p.v,p.no,p.l,p.m,p.f,p.n,p.r,p.t,p.a,p.w,p.k],[q.d,q.v,q.no,q.l,q.m,q.f,q.n,q.r,q.t,q.a,q.w,q.k]);assert.ok(Math.abs(p.x-q.x)<1e-9);if(v!=='帯広')assert.deepEqual([p.g,p.c],[q.g,q.c]);assert.equal(p.io||null,v==='大井'?(q.m===1600?'内':'外'):null)})});
    const L=Y.parseCard(P.card(r,{late:true,gone:[2]}));assert.ok(L.riders[1].gone);assert.equal(L.riders[0].bw,r.run[0].bw);assert.equal(L.riders[0].bd,r.run[0].bd);assert.equal(L.going,v==='帯広'?'水分ふつう':r.going);assert.equal(L.sky,r.sky);assert.doesNotMatch(JSON.stringify([C,L]),/人気|架空の馬主|架空牧場|カクウ|番人/);
    const low=r.run.filter(x=>x.rank>4).map(x=>x.n),[g1,s1]=low,R=Y.parseResult(P.result(r,{gone:[g1],stopped:[s1]}));assert.deepEqual([R.day,R.code,R.no,R.dist],[r.day,r.code,r.no,r.dist]);assert.deepEqual(R.boats.filter(b=>b.rank).map(b=>b.n),r.run.filter(x=>![g1,s1].includes(x.n)).sort((a,b)=>a.rank-b.rank).map(x=>x.n));assert.deepEqual([g1,s1].map(n=>R.boats.find(b=>b.n===n).note),['取消','中止'])}
  const r=any('園田'),ok=Y.parseResult(P.result(r));assert.deepEqual(ok.wins,[{k:r.k,pay:r.pay}]);assert.deepEqual(ok.boats.map(b=>[b.n,b.time,b.bw]),[...r.run].sort((a,b)=>a.rank-b.rank).map(x=>[x.n,x.time,x.bw]));assert.equal(ok.boats[0].jk,Y.parseCard(P.card(r)).riders.find(x=>x.n===ok.boats[0].n).jk,'騎手の印は、出馬表と結果で同じ');assert.equal(ok.boats[0].tk,Y.parseCard(P.card(r)).riders.find(x=>x.n===ok.boats[0].n).tk);
  assert.equal(Y.parseResult(P.result(r,{wait:true})).wait,true);assert.throws(()=>Y.parseResult('<html>工事中</html>'),/見出し/);assert.throws(()=>Y.parseCard('<html>工事中</html>'),/見出し/);assert.throws(()=>Y.parseResult(P.result(r,{wins:[{k:'90-91-92',pay:500}]})),/合いません/);
  const [a,b,c]=[...r.run].sort((x,y)=>x.rank-y.rank).map(x=>x.n),two=[[a,b,c],[a,b,r.run.find(x=>x.rank===4).n]].map(k=>k.sort((x,y)=>x-y).join('-'));void two;assert.equal(Y.resultOfK(ok).state,'確定');assert.equal(Y.resultOfK({wait:true,boats:[]}).state,'待ち');assert.equal(Y.resultOfK({...ok,wins:[],void:false}).state,'待ち');
  assert.deepEqual(['弁天橋賞　Ｃ１六七八','Ｂ級','３歳三四','２歳一二','北上川大賞典（Ｍ２）','東京大賞典　ＧＩ','３歳上　オープン','朱夏　杯 Ｂ１－５','ばんえい記念','３歳以上'].map(Y.clsOf),['C1','B','3歳','2歳','重賞','重賞','オープン','B1','一般','一般']);
});
test('前の走りの読み取り：中央（Jつき）・取消・中止・馬場の無いばんえい・減量の印。人気は読まない',async()=>{
  const {parse,byTag}=await import('../core/html.mjs'),td=s=>byTag(parse('<table><tr><td class="race">'+s+'</td></tr></table>'),'td')[0],box=(p,g,f)=>'<div class="firstInfo"><span class="place">'+p+'</span><span class="noteInfo">'+(g?'<span class="stateInfo">'+g+'</span>':'')+'<span class="numberInfo">'+f+'頭</span></span></div>';
  const a=Y.parsePast(td(box(13,'良',15)+' Ｊ京都 26.10.18<br><span class="raceName">３歳上１勝ク</span><br> <br> 1400右芝\n15人<br> ◇見本一\n58.0<br> 1:25.1 (1.9) <br> 37.6 450k 6番 <br> 11-11<br> カクウ<br>'));assert.deepEqual([a.d,a.v,a.jra,a.l,a.s,a.m,a.r,a.f,a.n,a.t,a.x,a.a,a.w,a.k,a.g],['2026-10-18','京都',1,1,'芝',1400,13,15,6,85.1,1.9,37.6,450,58,'良']);assert.equal(a.no,undefined);assert.equal(a.j,Y.parsePast(td(box(1,'良',15)+' 大井 26.10.18<br>x<br> C1<br> 外1400右ダ\n1人<br> 見本一\n58.0<br> 1:25.1 (0.2) <br> 37.6 450k 6番 <br> 1-1<br> カクウ<br>')).j,'減量の印は、名前から外す');
  assert.equal(Y.parsePast(td(box('取消','良',13)+' 大井 26.10.30<br>きたい<br> C2<br> 外1400右ダ\n-人<br> 見本二\n54.0<br> <br> 9番 <br>')),null,'走っていない');const c=Y.parsePast(td(box('中止','重',12)+' 園田 26.10.30<br>見本<br> C2<br> 1400右ダ\n3人<br> 見本二\n54.0<br> <br> 455k 9番 <br>'));assert.deepEqual([c.r,c.t,c.x,c.w,c.n],[null,null,null,455,9]);
  const b=Y.parsePast(td(box(1,null,10)+' 帯広 26.12.14<br>見本賞<br> 200ダ\n2人<br> ☆見本三\n680<br> 2:17.1 (3.9) <br> 1018k 10番 <br> カクウ<br>'));assert.deepEqual([b.v,b.m,b.k,b.t,b.x,b.w,b.c,b.a,b.g,b.l],['帯広',200,680,137.1,-3.9,1018,null,null,null,'一般']);assert.equal(Y.parsePast(td('')),null);assert.doesNotMatch(JSON.stringify([a,b,c]),/人/);
});
test('手帳：出馬表の前5走だけで、力の点・時計の目盛り・騎手の強さができる。何度読んでも同じ。ばんえいは別。控えから読んでも続きが同じ',()=>{
  const T=new ChihouTecho(),day='2026-12-20',C=dayC(W,day);assert.equal(T.yomu(C),true);assert.ok(T.ck.H.size>60&&T.ck.R.size>40);const s=JSON.stringify(T);T.yomu(C);assert.equal(JSON.stringify(T).length,s.length,'同じ出馬表を2回読んでも、走りは増えない');assert.equal(T.yomu(dayC(W,'2026-12-19')),false,'前の日には戻らない');
  assert.ok([...T.ck.R.values()].every(r=>r.d<day&&r.x.w>0&&!isBan(r.x.v))&&[...T.cb.R.values()].every(r=>isBan(r.x.v)&&r.t==null));assert.ok([...T.st.keys()].some(k=>/大井\|ダ\|1600内/.test(k)),'内回りと外回りは、別の目盛り');assert.ok(T.jk.size>10);
  // 同じレースを走った馬は、1つのレースにまとまる
  const n=[...T.ck.R.values()].map(r=>[...T.ck.H.values()].filter(L=>L.some(x=>x[0]===r)).length);assert.ok(Math.max(...n)>=4);
  const U=ChihouTecho.from(JSON.parse(JSON.stringify(T)));for(const x of [T,U])x.add(dayK(W,day));const h=[...T.ck.H.keys()][5];assert.ok(Math.abs(T.of(false).of(h,'ダ')-U.of(false).of(h,'ダ'))<.01);assert.equal(T.add(dayK(W,day)),false,'同じ日の結果は、2回足さない');assert.deepEqual(T.days,[day]);assert.throws(()=>ChihouTecho.from({}),/手帳/);
  // 1か月ためると、本当の強さと合ってくる
  const V=new ChihouTecho();for(const d of W.days.filter(d=>d>='2026-11-20'&&d<'2026-12-30')){V.yomu(dayC(W,d));V.add(dayK(W,d))}for(const v of ['大井','園田','帯広']){const L=W.H.filter(x=>x.v===v&&V.of(v==='帯広').H.get(x.id)?.length>=5),a=L.map(x=>V.of(v==='帯広').of(x.id,'ダ')),b=L.map(x=>x.a),m=q=>q.reduce((x,y)=>x+y,0)/q.length,A=m(a),B=m(b);let c=0,p=0,q=0;a.forEach((x,i)=>{c+=(x-A)*(b[i]-B);p+=(x-A)**2;q+=(b[i]-B)**2});assert.ok(L.length>60&&c/Math.sqrt(p*q)>.4,v+' '+(c/Math.sqrt(p*q)).toFixed(2))}
  assert.ok(MEYASU('A1')>MEYASU('C1')&&MEYASU('C1')>MEYASU('C3')&&MEYASU(1,1)>MEYASU('A1')&&MEYASU('知らない')===0);
});
test('予想：36エンジンの確率は足して1。ばんえいは別の重みで学ぶ。オッズを混ぜても変わらない。学ぶほど外れが小さくなる',()=>{
  assert.equal(ITEMS.length,PRIOR.length);assert.deepEqual(ITEMS.slice(0,KITEMS.length),KITEMS,'前の39項目は中央競馬と同じ並び');assert.equal(new Set(SOZAI).size,SOZAI.length);assert.ok(!/オッズ|人気|票/.test(SOZAI.join()));
  const S=new ChihouSystem(chihouState(T0),{now:()=>T0}),B=newBrain({cfg:S.cfg,pol:S.pol}),T=new ChihouTecho();let a=[0,0],b=[0,0],n=0,seen=null;
  for(const d of W.days.filter(d=>d>='2026-11-10'&&d<'2026-12-28')){const C=dayC(W,d),K=dayK(W,d);if(!C.places.length)continue;CHIHOU_X.asa(T,C);for(const p of C.places)for(const race of p.races){if(CHIHOU_X.skip(race))continue;const k=K.places.find(q=>q.code===p.code).races.find(q=>q.no===race.no),r=CHIHOU_X.studyRace({day:d,venue:p.venue,race,k,res:Y.resultOfK(k),techo:T});if(!r)continue;const {q,ctx}=look(B,r),l=-Math.log(q[ctx.keys.indexOf(r.result.k)]),u=Math.log(q.length);n++;const e=n<=60?a:b;e[0]+=l-u;e[1]++;learnOne(B,r,false);B.derived.clear();seen=r}T.add(K)}
  assert.ok(n>200&&b[0]/b[1]<-.25&&b[0]/b[1]<a[0]/a[1]+.05,[n,(a[0]/a[1]).toFixed(3),(b[0]/b[1]).toFixed(3)].join());
  for(const v of ['大井','帯広']){const x=any(v),r=toRace({day:x.day,venue:v,race:cardObj(x),techo:T,at:T0}),c=context(r,r.weather),E=runEngines(c,B.mem,B.cfg);assert.equal(E.length,36);assert.ok(E.every(l=>Math.abs(l.reduce((s,z)=>s+Math.exp(z),0)-1)<.25&&l.every(Number.isFinite)));const q=look(B,r).q,z=look(B,{...r,odds:c.keys.map((k,i)=>({k,odds:1.5+i}))}).q;assert.ok(q.every((w,i)=>Math.abs(w-z[i])<1e-12));
    const Yy=table(r).Y,ban=ITEMS.findIndex(i=>/^ばんえい/.test(i));assert.ok(Yy.every(y=>y.length===ITEMS.length&&(v==='帯広'?y.slice(0,ban):y.slice(ban)).every(w=>w===0)),v+'は、自分の項目だけを使う');assert.ok(Yy.some(y=>(v==='帯広'?y.slice(ban):y.slice(0,ban)).some(w=>w!==0)))}
  assert.equal(enginesOf(seen).length,36);const M=B.mem.stats[1];assert.ok(M instanceof ChihouStat);const M2=unfold(fold(M));assert.ok(M2 instanceof ChihouStat);assert.deepEqual([...M2.mu],[...M.mu]);assert.ok(M.copy() instanceof ChihouStat);assert.equal(M.summary().weights.length,ITEMS.length);const m=modelMoves(S.cfg);assert.ok(m.length>100&&new Set(m.map(q=>q.id)).size===m.length&&m.every(q=>withDefaults(q.value).sport==='chihou'));
  assert.deepEqual([S.pol.ownAna,S.pol.ownBig,S.pol.areAll,S.pol.noOdds,S.pol.ptsCap],[20,120,true,true,3]);
});
test('1日の通し：使い始めた日から予想する。1分以上あけ、行き先は1つ、オッズは見ない。締切の5分前に決め直し、結果で学び、次の日も続く',async t=>{
  const gone=r=>r.no===6?[r.run.find(x=>x.rank===r.run.length).n]:[],x=make(t,{site:{gone,at:'2026-12-28T15:01:00Z'}}),{A,S:Z}=x;await x.go(5);assert.equal(Z.seen.length,0,'押すまで、何も取りに行かない');A.set(true);await x.go(13);assert.ok(A.fetch().known&&A.fetch().yomi.of>A.fetch().yomi.got,'出馬表を読んでいる様子を出す');
  await x.go(60);const day=DAY,R=()=>[...A.sys.races.values()].filter(r=>r.date===day),n=W.by.get(day).reduce((a,m)=>a+m.races.length,0);assert.equal(A.fetch().all,n);assert.ok(R().length>=2&&R().length<=Math.min(18,Math.ceil(n/3)));assert.ok(R().every(r=>r.frozen.type==='荒れ'&&r.frozen.noOdds&&r.frozen.tickets.length>=1&&r.frozen.tickets.length<=3));
  for(let i=0;i<60*21;i++){await x.go(1);if(i%7===0)mihari(A,Z.now(),0,A.fetch().all==null)}const V=R();assert.ok(V.every(r=>['normal','excluded'].includes(r.result?.kind)&&r.going&&r.riders.every(q=>q.bw>0)),'馬体重を見て決め直し、結果が入る');assert.ok(V.every(r=>{const m=(Date.parse(r.close)-Date.parse(r.at))/6e4;return m>1&&m<=5.6}),'締切の5分前に決める');assert.match(ima(A,Z.now()).text,/今日は終わりました/);
  const g=Z.seen.map(q=>Date.parse(q.at)),N={};for(const q of Z.seen)N[Z.kind(q)]=(N[Z.kind(q)]||0)+1;assert.ok(g.slice(1).every((v,i)=>v-g[i]>=CFG.gap-1e3&&v-g[i]>=60e3),'1分に1回まで');assert.deepEqual([N.robots,N.day,N.card,N.result],[1,1,n+V.length,n],JSON.stringify(N));assert.ok(Z.seen.every(q=>q.url.startsWith('https://keiba.rakuten.co.jp/')&&!/odds|\/app\/|pcs|analyze|HORSEID/.test(q.url)));
  assert.equal(x.told.length,V.length);assert.match(x.told[0],/いま買えます：地方競馬 .+R 締切\d\d:\d\d・\d点\d00円/);assert.deepEqual(A.techo.days,[day]);assert.deepEqual(A.T.status().errors,[]);assert.equal(broken(A.summary().kimari),0);assert.equal(A.sys.marketFree().ok,true);assert.equal(A.sys.verify().ok,true);const s=A.summary();assert.equal(s.sport,'chihou');assert.ok(s.runs.people>50&&s.runs.n>s.runs.people);
  // 起動し直しても・控えから戻しても、同じ予想
  const q=b=>[...b.sys.brain.derived.values()].map(d=>[...d.lite.q]),again=createChihou({home:x.home,now:Z.now});assert.deepEqual(q(again),q(A));const B=createChihou({home:tmp(t),now:Z.now});B.import(JSON.parse(A.exportText()));assert.deepEqual(q(B),q(A));assert.throws(()=>B.import({format:'keirin-keiba-pack'}),/地方競馬の控えではありません|形|data/);assert.equal(unpackChihou(JSON.parse(A.exportText())).format,'keirin-chihou');
  await x.go(60*24);const d2='2026-12-30';if(W.by.get(d2).length){assert.ok([...A.sys.races.values()].some(r=>r.date===d2&&r.result));assert.equal(A.techo.days.at(-1),d2)}
});
test('昼から始めた日・開催の中止・うまくいかないとき',async t=>{
  // 昼の1時に入れた：これから締め切るレースの出馬表がそろったら、残りのレースで予想する。終わったレースも、あとで読んで学ぶ
  const a=make(t,{site:{at:'2026-12-29T04:00:00Z'}});a.A.set(true);await a.go(60*11);const L=[...a.A.sys.races.values()];assert.ok(L.length>=1&&L.every(r=>Date.parse(r.close)>Date.parse('2026-12-29T04:00:00Z')));assert.deepEqual(a.A.techo.days,[DAY]);assert.equal(createKako(path.join(a.home,'chihou')).list('B').length,1);
  // 1つの場が中止：その場のページは読まず、ほかの場で続ける。決めたあとに中止になったら、買ったことにしない（返還）
  const b=make(t,{site:{at:'2026-12-28T15:10:00Z',stop:()=>['園田']}});b.A.set(true);await b.go(60*4);assert.ok(!b.S.seen.some(q=>/2726/.test(q.url)));assert.ok([...b.A.sys.races.values()].every(r=>r.venue!=='園田')&&b.A.sys.races.size>=1);
  // 断られている所・断られたとき・工事中・電波が無いとき
  const c=make(t,{site:{robots:'User-agent: *\nDisallow: /race_card/\n'}});c.A.set(true);await c.go(120);assert.equal(c.S.seen.length,1);assert.equal(c.A.T.status().ban,true);assert.match(c.A.fetch().trouble[0],/robots\.txt/);
  const d=make(t,{site:{down:403}});d.A.set(true);await d.go(120);assert.equal(d.S.seen.length,1);assert.ok(d.A.fetch().pausedUntil);
  const e=make(t);e.S.o.make=true;e.A.set(true);await e.go(60*4);assert.ok(e.S.seen.length<=12,'何度も行かない '+e.S.seen.length);assert.ok(e.A.T.samples().some(s=>s.name==='ng-day.json'));
  const f=make(t);f.S.o.off=true;f.A.set(true);await f.go(60);assert.ok(f.S.seen.length<=12);assert.match(f.A.fetch().trouble[0],/つながりません/);f.S.o.off=false;await f.go(80);assert.ok(f.A.sys.races.size>=1);assert.deepEqual(f.A.fetch().trouble,[]);
  // 1日の上限
  const h=make(t);h.A.set(true);h.A.T._st().count={day:'2026-12-29',n:CFG.dailyMax};await h.go(60);assert.equal(h.S.seen.length,0);assert.match(h.A.fetch().trouble[0],/1日に見に行くのは300回まで/);assert.ok(CFG.gap>=61e3&&CFG.dailyMax<=300);
});
test('予想の根拠：選んだ組の馬ごとに、ほかの馬より良い所を3つまで。その時のものが記録に残り、画面の言葉がある。ばんえいは、平地と別の根拠',async t=>{
  const {riyu,matomari,MIN}=await import('../core/riyu.mjs'),{KONKYO}=await import('../app/kyogi.mjs');for(const n of ITEMS){const g=matomari(n);assert.ok(g==null||KONKYO[g],n+'→'+g)}assert.equal(matomari('力の点×先行力'),null);assert.deepEqual(['ばんえいのそりの重さ','力の点','騎手の腕','この競馬場での3着まで','前走の着差'].map(n=>matomari(n)),['そり','力','騎手','競馬場','近走']);
  const x=make(t,{site:{at:'2026-12-28T15:01:00Z'}});x.A.set(true);await x.go(60);const L=[...x.A.sys.races.values()];assert.ok(L.length>=2);for(const r of L){const ns=[...new Set(r.frozen.tickets.flatMap(q=>q.k.split('-').map(Number)))].sort((a,b)=>a-b);assert.deepEqual(r.frozen.why.map(w=>w[0]),ns);assert.ok(r.frozen.why.every(([,g])=>g.length<=3&&new Set(g).size===g.length&&g.every(k=>KONKYO[k]&&(isBan(r.venue)||k!=='そり'))));assert.deepEqual(x.A.sys.viewOf(r).why,r.frozen.why)}assert.ok(L.some(r=>r.frozen.why.some(w=>w[1].length>=2)));
  // 重みと材料から出した値と合っている：力の点だけが高い馬は「力」がいちばん
  const S=new ChihouSystem(chihouState(T0),{now:()=>T0}),B=newBrain({cfg:S.cfg,pol:S.pol}),race={id:'a',sport:'chihou',venue:'大井',surf:'ダ',dist:1400,going:'良',riders:Array.from({length:8},(_,i)=>({n:i+1,sex:'牡',age:4,kg:55,d:{n:5,pt:i===2?1.5:0,jk:0,ja:i===4?1:0}})),odds:[],scratched:[]};look(B,race);const w=riyu(B,race,[1,3,5]);assert.deepEqual(w.map(q=>q[0]),[1,3,5]);assert.equal(w[1][1][0],'力');assert.equal(w[2][1][0],'騎手');assert.deepEqual(w[0][1],[],'平均より良い所が無ければ、何も出さない');assert.ok(MIN>0);
});
test('学び直し：3日分たまったら、買わなかったレースもふくめて全部で学び直す。過去の全レースでの比べ方・別の働き手も同じ形で動く',async t=>{
  const home=tmp(t),K=createKako(path.join(home,'chihou')),days=W.days.filter(d=>d>='2026-11-20'&&d<'2026-12-29'&&W.by.get(d).length);for(const d of days){K.put('B',d,Y.packB(d,dayC(W,d).places));K.put('K',d,Y.packK(d,dayK(W,d).places))}
  const A=createChihou({home,now:()=>'2026-12-28T20:00:00Z',fetchImpl:async()=>{throw Error('通信しない')},settings:()=>({kiroku:true,leadLast:5}),ren:{min:60,breath:async()=>{}}}),x=make(t,{home,site:{at:'2026-12-28T15:10:00Z'}});x.A.set(true);await x.go(60);assert.ok(x.A.sys.races.size>=1,'記録がある');void A;
  const B=createChihou({home,now:()=>'2026-12-28T20:00:00Z',settings:()=>({kiroku:true,leadLast:5}),ren:{min:60,breath:async()=>{}}}),r=await B.renshu();assert.ok(r&&r.n>=60&&r.loss.own<r.loss.odds+1.2,JSON.stringify(r?.loss));assert.equal(r.x,CHIHOU_X.rev);assert.ok(B.sys.againEv,'学び直した数値に入れ替わる');assert.ok(B.sys.tane.races>=100);const p=B.summary();assert.ok(p.renshu.now.n>0);assert.ok(CHIHOU_Y.sugu);
  const few=createKako(path.join(tmp(t),'chihou'));for(const d of days.slice(0,2)){few.put('K',d,Y.packK(d,dayK(W,d).places))}assert.equal(CHIHOU_X.read(few,days[0]),null,'出馬表の無い日は、学ぶ材料にしない');
});
test('7.1.6 NAR本人の公式ファイル：未照合の本人記録だけを追記、重複なし',async t=>{
 const x=make(t,{site:{at:'2026-12-28T15:01:00Z'}});x.A.set(true);await x.go(73);const A=x.A,r=[...A.sys.races.values()].find(r=>r.frozen&&!r.result);assert.ok(r);
 const W0=W.by.get(r.date).find(m=>m.venue===r.venue).races.find(q=>q.no===r.round),R=Y.resultOfK(dayK(W,r.date).places.find(m=>m.venue===r.venue).races.find(q=>q.no===r.round));
 assert.ok(W0);const old=A.sys.state.events.slice();x.S.at(r.date+'T14:00:00Z');const z=await A.rec.narImport(new Map([[r.id,R]]));
 assert.equal(z.settled,1);assert.equal(A.sys.races.get(r.id).result?.source,'地方競馬情報サイト（本人が取得した公式レース情報ZIP）');assert.deepEqual(A.sys.state.events.slice(0,old.length),old);
 assert.equal((await A.rec.narImport(new Map([[r.id,R]]))).settled,0);assert.equal(A.sys.integrity.ok,true);
});
