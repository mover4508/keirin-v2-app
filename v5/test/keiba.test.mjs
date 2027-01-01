// 中央競馬版の試験（6.55.0）。データはすべて作り物（test/keiba-world.mjs・test/keiba-site.mjs）
import './mae-hou.mjs';
import {mihari,ima} from './ima.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {keibaWorld} from './keiba-world.mjs';
import {keibaSite} from './keiba-site.mjs';
import * as Y from '../keiba/yomi.mjs';
import {KeibaTecho,chara,stdOf} from '../keiba/techo.mjs';
import {KeibaSystem,keibaState,toRace,studyRace} from '../keiba/hontai.mjs';
import {keibaEngines,ITEMS} from '../keiba/enjin.mjs';
import {createKeiba,unpackKeiba,KEIBA_X} from '../keiba/index.mjs';
import {CFG} from '../keiba/toru.mjs';
import {newBrain,learnOne,look} from '../core/brain.mjs';
import {context,runEngines,withDefaults} from '../core/engines.mjs';
import {payOf} from '../core/system.mjs';
import {modelMoves,policyMoves} from '../core/moves.mjs';
import {KEIBA,RELATED} from '../core/gaiin.mjs';
import {broken} from '../core/kimari.mjs';
import {createKako} from '../fune/manabi.mjs';
import {renshu} from '../fune/renshu.mjs';
const W=keibaWorld({seed:5,places:[6,9]}),T0='2026-12-28T00:00:00Z',SAT='2026-12-26',tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-keiba-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},S=()=>new KeibaSystem(keibaState(T0),{now:()=>T0});
const dayK=(d,w=W)=>({day:d,places:w.by.get(d).map(m=>({code:m.code,venue:m.venue,races:m.races.map(r=>({...Y.parseResult(w.result(r)),no:r.no}))}))}),last=(r,k)=>r.run.find(x=>x.rank===k).n;

test('競馬の読み取り：一覧のリンクは、書いてあるものだけをたどる。出馬表と結果を読み、オッズと人気は1つも残さない',()=>{
  const S1=Y.meetsOf(W.index('S','2026-12-27'),'srl');assert.ok(S1.length>=16&&S1.every(l=>l.post&&l.page==='accessS'&&l.day<='2026-12-27'));assert.deepEqual(Y.request(S1[0]),{url:'https://www.jra.go.jp/JRADB/accessS.html',body:'cname='+encodeURIComponent(S1[0].cname)});assert.deepEqual(Y.links('<a href="https://www.jra.go.jp/JRADB/accessO.html?CNAME=pw151ouS306202605080120261227Z/1A">オッズ</a><a href="/JRADB/accessS.html?CNAME=pw01sde1006202601010120260110%2F0A&amp;x=1">').map(l=>[l.kind,l.venue,l.no,l.day,l.post]),[['sde','中山',1,'2026-01-10',false]],'オッズのページへは行かない');
  const r=W.at(SAT,6,8),g=last(r,7),c=Y.parseCard(W.card(r,{late:true,gone:[g]}));assert.deepEqual([c.day,c.venue,c.code,c.no,c.surf,c.dist,c.going,c.lvl,c.start],[SAT,'中山',6,8,r.surf,r.dist,r.going,r.lvl,r.start.replace('時',':').replace('分','').padStart(5,'0')]);assert.equal(c.riders.length,r.run.length);assert.deepEqual(c.riders.filter(x=>x.gone).map(x=>x.n),[g]);
  for(const x of c.riders){const o=r.run.find(q=>q.n===x.n);assert.deepEqual([x.id,x.name,x.sex,x.age,x.kg,x.bw,x.jk,x.tk,x.w],[o.h.id,o.h.name,o.h.sex,o.h.age,o.kg,o.bw,Y.hashOf(o.j.name),Y.hashOf(o.t.name),o.w]);assert.equal(x.past.length,o.past.length);x.past.forEach((p,i)=>{const q=o.past[i];assert.deepEqual([p.d,p.v,p.r,p.f,p.n,p.m,p.s,p.g,p.w,p.a,p.t,p.x,p.l,p.j],[q.day,q.venue,q.r,q.f,q.n,q.dist,q.surf,q.going,q.bw,q.a,q.t,q.r===1?-q.m||0:q.m,q.lvl,Y.hashOf(q.j)])})}
  const k=Y.parseResult(W.result(r,{gone:[g],stop:[last(r,9)]}));assert.deepEqual([k.wins,k.boats.length],[[{k:r.k,pay:r.pay}],r.run.length]);const R=Y.resultOfK(k);assert.equal(R.state,'確定');assert.deepEqual(R.finish.filter(f=>typeof f.rank!=='number').map(f=>[f.n,f.rank]).sort(),[[g,'取消'],[last(r,9),'中止']].sort());
  assert.doesNotMatch(JSON.stringify([c,k]),/人気|odds|オッズ/);assert.ok(!JSON.stringify(k).includes(r.run[0].h.name),'結果には、馬の名前を残さない');
  // 同着・まだ・終わった出馬表・合言葉の古いページ・別の組
  const a=[1,2,3,4].map(i=>last(r,i)),key=L=>[...L].sort((x,y)=>x-y).join('-'),tie=W.result(r).replace(new RegExp('<tr><td>4</td>'),'<tr><td>3</td>').replace(/<div><span>[\d-]+<\/span><span>[\d,]+<span>円/,'<div><span>'+key([a[0],a[1],a[2]])+'</span><span>1,000<span>円</span></span></div><div><span>'+key([a[0],a[1],a[3]])+'</span><span>2,000<span>円');assert.equal(Y.resultOfK(Y.parseResult(tie)).wins.length,2);
  assert.equal(Y.resultOfK(Y.parseResult(W.result(r,{wait:true}))).state,'待ち');assert.equal(Y.resultOfK({...k,wins:[],void:false}).state,'待ち');assert.equal(Y.parseCard(W.closed(r)).closed,true);assert.throws(()=>Y.parseCard('<html>パラメータエラー</html>'),/住所が古い/);assert.throws(()=>Y.parseResult(W.result(r,{wins:[{k:key([a[0],a[1],a[3]]),pay:500}]})),/合いません/);
});
test('前走の文：間の空白や改行がちがっても読む。海外・地方・中止も。走っていない取消は数えない。人気は読まない',()=>{
  const f=Y.parsePast,a=f('2026年11月29日 京都 架空杯 GⅢ 5着 17頭14番8番人気 見本 太郎 57.0kg 1200芝 1:08.5 良 105 520kg 2 2 3F 34.3 ダミー(0.3)');assert.deepEqual([a.d,a.v,a.s,a.m,a.f,a.n,a.r,a.x,a.t,a.g,a.a,a.c,a.w,a.k,a.l,a.j],['2026-11-29','京都','芝',1200,17,14,5,.3,68.5,'良',34.3,[2,2],520,57,5,Y.hashOf('見本太郎')]);
  assert.deepEqual(f('2026年 11月 29日 京都 架空杯 GⅢ 5 着 17 頭 14 番 8 番人気 ▲見本　太郎 57.0 kg 1200 芝 1:08.5 良 105 520 kg 2 2 3F 34.3 ダミー (0.3)'),a);const w=f('2026年1月2日 仏 架空賞 GⅠ 11着 16頭 C.ミホン 59.5kg 2400芝 2:27.9 稍重 116 計不 ダミー(0.8)');assert.deepEqual([w.v,w.r,w.t,w.l,w.w],['他',11,null,null,null]);
  assert.equal(f('2026年1月5日 中山 未勝利 中止 14頭7番1番人気 見本 太郎 57.0kg 1200ダ 良 448kg').r,null);assert.equal(f('2026年1月5日 中山 未勝利 取消 14頭7番1番人気 見本 太郎 57.0kg 1200ダ 良'),null);assert.equal(f(''),null);assert.ok(stdOf('芝',1700)>stdOf('芝',1600)&&stdOf('障',3000)===null);
});
test('手帳：出馬表の前4走から作った材料と、過去の結果をためて作った材料が、同じ値になる。その日より前だけを使い、名前は持たない',()=>{
  const T=new KeibaTecho();for(const d of W.days.filter(d=>d<SAT))assert.equal(T.add(dayK(d)),true);assert.equal(T.add(dayK('2026-12-20')),false,'同じ日は2回足さない');let n=0;
  for(const m of W.by.get(SAT))for(const r of m.races){const c=Y.parseCard(W.card(r,{late:true})),R={day:SAT,venue:r.venue,surf:c.surf,dist:c.dist,going:c.going,lvl:c.lvl};for(const x of c.riders){const a=chara(x.past,R,{jk:x.jk,tk:x.tk,techo:T}),b=chara(T.runs(x.h),R,{jk:x.jk,tk:x.tk,techo:T});for(const k of new Set([...Object.keys(a),...Object.keys(b)]))if(a[k]!=null||b[k]!=null){assert.ok(Math.abs(a[k]-b[k])<.02,k+' '+a[k]+' '+b[k]);n++}}}assert.ok(n>4000);
  assert.ok(T.jk.size>=40&&[...T.jk.values()].every(e=>e[2]>0));const j=JSON.stringify(T);assert.doesNotMatch(j,/見本|架空|試験/);assert.deepEqual(JSON.parse(JSON.stringify(KeibaTecho.from(JSON.parse(j)))),JSON.parse(j));assert.equal(chara([],{day:SAT}).n,0);assert.equal(chara([{d:SAT,r:1,f:9}],{day:SAT}).n,0,'その日の走りは使わない');
});
test('予想：36エンジンの確率は、どれも足して1。学ぶほど外れが小さくなり、オッズを混ぜても変わらない。頭数が多くても速い',()=>{
  const s=S(),B=newBrain({cfg:s.cfg,pol:s.pol}),T=new KeibaTecho(),L=[];let r0=null;for(const d of W.days.filter(d=>d<'2026-12-20')){const K=dayK(d),C=KEIBA_X.read({get:()=>Y.packK(d,K.places),has:()=>false},d).C;for(const p of C.places)for(const race of p.races){const k=K.places.find(q=>q.code===p.code).races.find(q=>q.no===race.no),r=studyRace({day:d,venue:p.venue,race,k,res:Y.resultOfK(k),techo:T});if(!r)continue;learnOne(B,r,false);r0=r;const l=B.derived.get(r.id).lite;L.push(-Math.log(l.q[l.keys.indexOf(l.result.k)]*l.q.length))}T.add(K);B.derived.clear()}
  const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;assert.ok(L.length>700);assert.ok(avg(L.slice(-300))<avg(L.slice(0,150))-.12&&avg(L.slice(-300))<-.35,[avg(L.slice(0,150)),avg(L.slice(-300))].join());
  const {result,...r}=r0,ctx=context(r,r.weather),E=runEngines(ctx,B.mem,B.cfg);void result;assert.equal(E.length,36);assert.ok(E.every(l=>Math.abs(l.reduce((a,x)=>a+Math.exp(x),0)-1)<.25&&l.every(Number.isFinite)));assert.deepEqual(keibaEngines.map(e=>e.id),Array.from({length:36},(_,i)=>i+1));
  const q=look(B,r).q,z=look(B,{...r,odds:ctx.keys.map((k,i)=>({k,odds:1.5+i}))}).q;assert.ok(q.every((v,i)=>Math.abs(v-z[i])<1e-12),'オッズを混ぜても、予想は同じ');const M=B.mem.stats[1].summary().weights;assert.equal(M.length,ITEMS.length);{const g=n=>M.find(w=>w.name===n).w;assert.ok(g('騎手の強さ')+g('騎手の腕')>.4&&g('力の点')>.2,'騎手と、力の点（6.67.0）が効いている')}
});
test('買うレース：新馬・障害は選ばない。堅そうな所を外し、穴の当たりやすい順。1〜3点・穴だけ。取消の馬は組から外し、買ったあとの取消は返還',()=>{
  const X=KEIBA_X,L=[{are:.5,p:.09},{are:.99,p:.02},{are:.97,p:.07},{are:.98,p:.05},{are:.6,p:.095},{are:.95,p:.06}];assert.deepEqual(X.erabu(L,2).map(x=>x.p),[.07,.06]);assert.equal(X.skip({fresh:true,riders:Array(10).fill({})}),true);assert.equal(X.skip({surf:'障',riders:Array(10).fill({})}),true);assert.equal(X.skip({surf:'芝',riders:Array(10).fill({})}),false);assert.equal(X.skip({surf:'芝',riders:Array(6).fill({gone:true})}),true);
  const s=S();assert.deepEqual([s.pol.ownAna,s.pol.ownBig,s.pol.areAll,s.pol.noOdds,s.pol.ptsCap],[30,200,true,true,3]);const r=W.at(SAT,6,8),g=last(r,7),c=Y.parseCard(W.card(r,{late:true,gone:[g]})),x=toRace({day:SAT,venue:'中山',race:{...c,no:8},techo:null,at:T0});assert.ok(!x.riders.some(y=>y.n===g)&&x.scratched[0].n===g);assert.equal(x.close,new Date(Date.parse(SAT+'T'+c.start+':00+09:00')-2*6e4).toISOString());
  {const o=payOf({kind:'normal',k:'1-2-3',pay:900,refund:[5]},[{k:'1-2-5'},{k:'1-2-4'}]);assert.equal(o.back,100,'取消の馬が入った組の100円だけ戻る');assert.ok(!o.hit)}const m=modelMoves(s.cfg),p=policyMoves(s.pol);assert.ok(m.length>80&&new Set(m.map(q=>q.id)).size===m.length);assert.ok(p.length>=5&&!p.some(q=>/^(typeQ|typeWin|minN)/.test(q.id)));assert.ok(KEIBA.every(k=>RELATED[k]&&m.some(q=>RELATED[k].test(q.id))),'どの原因にも、試す案がある');assert.ok(m.every(q=>withDefaults(q.value).sport==='keiba'));
});
const make=(t,{home,site={},...x}={})=>{const h=home||tmp(t),S=keibaSite(W,site),told=[],waits=[],A=createKeiba({home:h,now:S.now,fetchImpl:S.f,sleep:async ms=>{waits.push(ms)},notify:(a,b)=>told.push(a+' '+b),settings:()=>({kiroku:false,leadLast:5}),...x});return {home:h,S,A,told,waits,async go(n,sec=30){for(let i=0;i<n;i++){await A.tick();S.step(sec)}}}};
test('1日の通し：公式に載っている1か月の結果で学び始め、開催の日に、選んで・決め直して・結果で学ぶ。通信は少なく、行き先はJRAだけ',async t=>{
  const gone=r=>[last(r,8)],x=make(t,{site:{gone}}),{A,S:Z}=x;await x.go(3);assert.equal(Z.seen.length,0,'押すまで、何も取りに行かない');A.set(true);await x.go(3);assert.ok(A.summary().fetch.study.of>=200,'学び始めの様子を出す');await x.go(90);
  assert.equal(A.summary().fetch.study,null);assert.ok(A.sys.tane.races>=200);assert.equal(A.sys.blank,true);const n1=Z.seen.length;assert.ok(n1<=290,n1);await x.go(30);assert.ok(Z.seen.length-n1<=2,'一度きり');assert.ok(A.T.samples().some(s=>s.name==='ok-result.json'));
  // 開催の無い日：一覧を1回見るだけ。次の開催日を出す
  Z.at('2026-12-29T21:30:00Z');const n2=Z.seen.length,kinds=n=>Z.seen.slice(n).map(Z.kind).filter(k=>k!=='year');await x.go(2*60*4);assert.deepEqual(kinds(n2),['robots','dli','drl','dde'],'一覧を見て、次の開催の出馬表を1つだけ試しに読む（下見、6.56.0）');assert.ok(A.T.samples().some(s=>s.name==='ok-card.json'));{const f=A.summary().fetch;assert.deepEqual([f.known,f.places,f.nextDay],[true,[],'2027-01-02'])}
  Z.at('2026-12-31T21:30:00Z');{const n=Z.seen.length;await x.go(2*60*3);assert.deepEqual(kinds(n),['robots','dli'],'1回読めたら、下見はもう行わない')}
  assert.match(ima(A,Z.now()).text,/次の開催は 1月2日/);
  // 開催の日。朝に選んでいる間も、まだ決めていないレースがある間も、「終わりました」と出さない（6.64.1）
  Z.at('2027-01-01T21:30:00Z');const n3=Z.seen.length,day='2027-01-02',R=()=>[...A.sys.races.values()].filter(r=>r.date===day);for(let i=0;i<2*60*2;i++){await x.go(1);if(A.fetch().known)mihari(A,Z.now(),0,A.fetch().all==null)}assert.equal(R().length,8,'新馬を除いた22レースの3分の1');assert.ok(R().every(r=>r.frozen.type==='荒れ'&&r.frozen.tickets.length>=1&&r.frozen.tickets.length<=3&&r.frozen.noOdds&&r.round!==5));assert.equal(A.summary().pending.length,8);
  await x.go(2*60*13);assert.match(ima(A,Z.now()).text,/今日は終わりました/);const V=R();assert.ok(V.every(r=>r.versions.length>=1&&r.riders.every(q=>q.bw>0)&&r.going&&r.result?.kind==='normal'),'馬体重を見て決め直し、結果が入る');assert.ok(V.every(r=>r.scratched.length===1&&r.result.finish.length===r.riders.length));assert.ok(V.every(r=>{const m=(Date.parse(r.close)-Date.parse(r.at))/6e4;return m>1&&m<=5.6}),'締切の5分前に決める');
  const N={};for(const q of Z.seen.slice(n3))N[Z.kind(q)]=(N[Z.kind(q)]||0)+1;assert.ok(Z.seen.length-n3<=95&&N.dde===24+8&&N.sde===24&&N.dli===1&&N.robots===1,JSON.stringify(N));assert.ok(Z.seen.every(q=>q.url.startsWith('https://www.jra.go.jp/'))&&!Z.seen.some(q=>/accessO|odds/i.test(q.url)),'オッズは取りに行かない');assert.ok(Z.seen.filter(q=>q.method==='POST').every(q=>/^cname=pw01(sli|dli|srl|drl)/.test(q.body)));
  assert.equal(x.told.length,8);assert.match(x.told[0],/いま買えます：中央競馬 .+R 締切\d\d:\d\d・\d点\d00円/);assert.equal(A.techo.days.at(-1),day);assert.ok(Math.max(...x.waits)<=CFG.gap);
  const s=A.summary();assert.equal(s.sport,'keiba');assert.equal(s.stats.live.n,8);assert.equal(broken(s.kimari),0);assert.equal(A.sys.marketFree().ok,true);assert.equal(A.sys.verify().ok,true);assert.deepEqual(A.T.status().errors,[]);assert.ok(A.sys.inputHealth().list[0].rows.every(q=>q.rate>.9),JSON.stringify(A.sys.inputHealth().list[0].rows));
  // 起動し直しても・控えから戻しても、同じ予想
  const q=b=>[...b.sys.brain.derived.values()].map(d=>[...d.lite.q]),again=createKeiba({home:x.home,now:Z.now});assert.deepEqual(q(again),q(A));assert.equal(again.T.status().study,null);const text=A.exportText(),B=createKeiba({home:tmp(t),now:Z.now});assert.ok(unpackKeiba(JSON.parse(text)).tane.races>=200);B.import(JSON.parse(text));assert.deepEqual(q(B),q(A));assert.throws(()=>B.import({format:'keirin-fune-pack'}),/中央競馬の控えではありません|形|data/);
  // 次の日は、そのまま続く
  Z.at('2027-01-02T21:30:00Z');await x.go(2*60*15);assert.equal([...A.sys.races.values()].filter(r=>r.date==='2027-01-03'&&r.result).length,8);assert.equal(A.techo.days.at(-1),'2027-01-03');
});
test('うまくいかないとき：断られたら休む。読んではいけない所へは行かない。電波が切れても数えない。止まっていた日の結果は、あとから手帳に入れる',async t=>{
  const a=make(t,{site:{down:403}});a.A.set(true);await a.go(60);assert.equal(a.S.seen.length,1);assert.ok(a.A.T.status().rest);
  const b=make(t,{site:{robots:'User-agent: *\nDisallow: /JRADB/'}});b.A.set(true);await b.go(20);assert.equal(b.S.seen.length,1);assert.match(b.A.T.status().errors[0].text,/機械で読まないように/);
  const c=make(t,{site:{off:true}});c.A.set(true);await c.go(40);assert.match(c.A.summary().fetch.trouble[0],/サイトにつながりません。\d\d:\d\dに、もう一度試します/);assert.equal(c.A.T.status().rest,null);c.S.o.off=false;await c.go(110);assert.ok(c.A.sys.tane?.races>=200);assert.deepEqual(c.A.T.status().errors,[]);
  // 土曜は止まっていて、日曜の朝に戻った：日曜の予想はふつうに出し、夜には、土曜と日曜の結果が順に手帳へ入る
  c.S.at('2027-01-02T21:30:00Z');await c.go(2*60*16);assert.equal([...c.A.sys.races.values()].filter(r=>r.date==='2027-01-03'&&r.result?.kind==='normal').length,8);assert.deepEqual(c.A.techo.days.slice(-2),['2027-01-02','2027-01-03']);
  // 一覧の値が変わっていたら、トップページから拾い直す
  const S2=keibaSite(W),f=async(u,o={})=>o.body&&decodeURIComponent(o.body)==='cname=pw01sli00/AF'?S2.f('https://www.jra.go.jp/JRADB/accessS.html?CNAME=x',{}):u==='https://www.jra.go.jp/'?{ok:true,status:200,url:u,headers:{get:()=>'text/html; charset=utf-8'},arrayBuffer:async()=>new TextEncoder().encode("<a onclick=\"return doAction('/JRADB/accessS.html','pw01sli00/B0')\">レース結果</a>")}:S2.f(u,o),d=createKeiba({home:tmp(t),now:S2.now,fetchImpl:f,sleep:async()=>{}});d.set(true);for(let i=0;i<4;i++){await d.tick();S2.step(30)}assert.ok(d.T.status().study.of>=200);
});
test('腕試し：競馬でも、本当の払戻で確かめる。穴の境目に合わせた区切りと案。新馬と障害は数えない',async t=>{
  const K=createKako(tmp(t)),days=W.days.filter(d=>d<SAT).slice(-14);for(const d of days)K.put('K',d,Y.packK(d,dayK(d).places));const s=S(),x=await renshu({kako:K,days,cfg:s.cfg,pol:s.pol,now:()=>T0,warm:4,min:100,X:KEIBA_X,breath:async()=>{}});
  assert.equal(x.days,10);assert.equal(x.n,220,'10日×24レースから、新馬を除いた数');assert.equal(x.now.n,80);assert.ok(x.now.pts<=240);assert.equal(x.bands[2].from,30);assert.ok(x.plans.some(p=>/→50回に1回/.test(p.change))&&x.plans.every(p=>!/[a-zA-Z]/.test(p.change)));assert.ok(Math.abs(x.now.hope-x.now.hit)<12);
});
// 6.64.1：締切前の見きわめ（候補）を使ったときの中央競馬。候補が残っているうちは「終わりました」と出さない
test('締切前の見きわめ（中央競馬）：候補は下見に出し、馬体重を見て、基準に届いたレースだけを買う。候補が残っている間は、終わったことにしない',async t=>{
  const {useKako}=await import('../core/loop.mjs'),x=make(t),{A,S:Z}=x;A.set(true);await x.go(130);assert.ok(A.sys.tane);useKako(A.sys,{...A.sys.pol,pickMin:60,pickSure:2},'試し',{n:300,base:1,cand:1.1,z:4});Z.at('2027-01-01T21:30:00Z');await x.go(2*60*2);
  const day='2027-01-02',R=()=>[...A.sys.races.values()].filter(r=>r.date===day),K=()=>Object.values(A.T._st().races).filter(q=>q.date===day);assert.equal(R().length,2);assert.equal(K().filter(q=>q.kouho).length,6);assert.ok(A.summary().osusume.length>=5);assert.equal(A.fetch().nextFirst.left,6);
  const said=new Set();for(let i=0;i<2*60*13;i++){await x.go(1);const t0=Date.parse(Z.now());if(i%4===0)said.add(mihari(A,Z.now(),K().filter(q=>q.kouho&&!q.done&&Date.parse(q.close)>t0).length).replace(/ .*/,''))}
  assert.ok(said.has('今日は終わりました')&&(said.has('次の予想は')||said.has('次は')),[...said].join('｜'));const L=R();assert.ok(L.length>=2&&L.length<=8);assert.ok(L.filter(r=>r.pick).every(r=>r.pick==='締切前'&&r.riders.every(b=>b.bw>0)));assert.ok(K().every(q=>q.done));assert.equal(x.told.length,L.length);assert.deepEqual(A.T.status().errors,[]);
});
