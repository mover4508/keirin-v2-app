// 6.66.0：「100円で100円以上戻る見込みの組だけを買う」決め方（競艇の初めの値。ほかの競技は、物差しがはっきりしたら自分で始める）の試験。データはすべて作り物
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {IMA} from './fune-mae.mjs';
import {SPORTS} from '../core/engines.mjs';
import {kimeru,decide,withPolicyDefaults,policyDefaults} from '../core/policy.mjs';
import {REN,sen100,mikomi,mikomiSe,monosashi,tokuOf,erabuAn,play,tally,renshu} from '../fune/renshu.mjs';
import {createKako} from '../fune/manabi.mjs';
import {createFune} from '../fune/index.mjs';
import {FuneSystem,funeState} from '../fune/hontai.mjs';
import {canonical} from '../core/sha256.mjs';
import {rng} from '../core/explore.mjs';
import '../keiba/enjin.mjs';
import {funeWorld} from './fune-world.mjs';
import {mihari} from './ima.mjs';
import {screen} from './dom.mjs';
const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-gensen-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},T0='2026-12-28T00:00:00Z',back=(d,n)=>new Date(Date.parse(d)-n*864e5).toISOString().slice(0,10);
const ima=(t,o={})=>{const P=SPORTS.get('fune').pol,keep={...P};Object.assign(P,IMA,o);t.after(()=>{for(const k of Object.keys(P))delete P[k];Object.assign(P,keep)})};
test('100円の線：物差しの線が、ちょうど100円になるうまみ。はっきりしない・下向きの線では出さない。見込みのゆれの幅も出す',()=>{
  const M={n:5625,x:64.4,y:74.7,ye:1.7,b:1.11,se:.216,z:5.14};assert.equal(sen100(M),87.2);assert.equal(mikomi(M,87.2),100);assert.equal(mikomi(M,91.5),104.8);assert.equal(mikomiSe(M,91.5),6.1);assert.equal(mikomiSe(M,64.4),1.7);
  assert.deepEqual([sen100({...M,z:2.9}),sen100({...M,b:-1.1}),sen100(null),mikomiSe({...M,z:1},90),mikomiSe(M,null)],[null,null,null,null,null]);assert.equal(tokuOf({mikomi:104,pts:300}),1200);assert.equal(tokuOf({mikomi:null,pts:9}),null);
});
test('競艇の初めの値：朝には1つも決めず、うまみが基準に届いた組だけを、うまみの大きい順に買う。届く組が1つも無ければ買わない。ほかの競技の初めの値は変えない',()=>{
  assert.deepEqual([IMA.pickSure,IMA.pickMin,IMA.addBack,IMA.ownUma,IMA.pickUma,IMA.areAll],[0,90,90,1,true,true]);const p=withPolicyDefaults(IMA);assert.equal(p.ptsCap,3);assert.deepEqual([kimeru(p,0),kimeru(p,0,89.9),kimeru(p,0,90),kimeru(p,40,120)],[false,false,true,true]);
  const keys=['a','b','c','d','e'],q=[.6,.08,.075,.07,.05],yen=[150,1150,1300,1200,1500],ctx={keys,odds:keys.map(()=>1),yen,free:true},D=decide(ctx,q,'荒れ',{...p,ownEdge:0});assert.deepEqual(D.tickets.map(t=>t.k),['c','b'],'うまみ97・92の2つ。84の組と75の組は足さない');assert.ok(D.best>97&&D.uma>=90);assert.equal(decide({...ctx,yen:[150,900,900,900,900]},q,'荒れ',{...p,ownEdge:0}).best<90,true);
  for(const k of ['pickMin','pickSure','addBack','ownUma'])assert.equal(policyDefaults[k],{pickMin:0,pickSure:12,addBack:0,ownUma:0}[k]);assert.equal(SPORTS.get('keiba').pol.pickMin,undefined);
});
test('使い始める案：見込みの戻りが100円を超える案があれば、当たりの数ではなく、損得の見込みがいちばん大きいもの。当たりが少なすぎる案・本当の戻りが悪い案は使わない。もう超えていれば、少しの差では替えない',()=>{
  const row=(id,o)=>({id,z:.5,first:1,second:1,hit:80,hope:80,pts:1200,mikomi:96,...o}),x={M:{z:5},m0:96,hits:80,hope:80,pts:1300,days:36};
  const A=row('a',{mikomi:110,pts:100,hope:7,hit:8}),B=row('b',{mikomi:104.8,pts:357,hope:23,hit:34}),C=row('c',{mikomi:101,pts:600,hope:40,hit:44}),E=row('e',{mikomi:97.5,hope:78,hit:79});
  assert.equal(erabuAn([A,B,C,E],x).id,'b','損得 357点×4.8円 がいちばん大きい');assert.equal(erabuAn([A,E],x).id,'e','当たりが1日0.3回より少ない案は使わない → 前からの決まりで選ぶ');assert.equal(erabuAn([row('b',{mikomi:104.8,pts:357,hope:23,hit:20,z:-1.4}),E],x).id,'e','本当の戻りが悪い');
  const on={...x,m0:104.8,hits:34,hope:23,pts:357};assert.equal(erabuAn([row('d',{mikomi:105,pts:360,hope:23,hit:30}),C,E],on),null,'少しの差・当たりのために下げる案では替えない');assert.equal(erabuAn([row('d',{mikomi:106,pts:420,hope:26,hit:30})],on).id,'d');
  assert.equal(erabuAn([row('s',{z:3.4,hit:25,mikomi:99}),B],x).id,'s','本当の戻りではっきり良いものが先');assert.equal(erabuAn([B,E],{M:{z:5},m0:96,hits:80,hope:80}).id,'e','日数を渡さない古い呼び方では、前と同じ');
});
// 来にくい組ほど、うまみの見込みどおりに戻る世界：うまみが大きい組は、本当に100円を超える
const sekai=(seed,days=40,n=50)=>{const r=rng(seed),keys=['a','b','c','d','e'];return Array.from({length:days},(_,d)=>({day:'d'+String(d).padStart(2,'0'),list:Array.from({length:n},()=>{const h=[.075,.07,.06,.05].map(x=>x*(.8+.4*r())),q=[1-h.reduce((a,b)=>a+b,0),...h],yen=[110,...h.map(x=>Math.round((50+60*r())/x))];let z=r(),i=0,c=0;while((c+=q[i])<z&&i<4)i++;return {q0:q,yen0:yen,lite:{keys,odds:keys.map(()=>1),q,yen,free:true,result:{kind:'normal',k:keys[i],pay:Math.max(100,Math.round(yen[i]*1.12))}}}})}))};
test('厳選の効き目：うまみどおりに戻る世界では、100円の線より上だけを買うと、本当の戻りが100円を超える。線の高さと、ゆれの幅も合う',()=>{
  const p=withPolicyDefaults({...IMA,ownEdge:0}),big=sekai(5,60,120),M=monosashi(big,p);assert.ok(M.z>3&&Math.abs(M.b-1.12)<.35,JSON.stringify(M));const s=sen100(M);assert.ok(s>82&&s<97,'線 '+s);
  const v=Math.round(s),a=tally(play(big,{...p,pickMin:0,addBack:0},{share:1,cap:1e9})),b=tally(play(big,{...p,pickMin:v,addBack:v},{share:1,cap:1e9}));assert.ok(b.rate>100&&b.rate>a.rate+10&&b.pts<a.pts/2,a.rate+'→'+b.rate);assert.ok(Math.abs(mikomi(M,b.uma)-b.rate)<4*Math.hypot(b.se,mikomiSe(M,b.uma)));
  // 線の高さのゆれ ye：小さい世界を何度も作り直したときの、高さの散らばりと同じくらい
  const Y=Array.from({length:40},(_,i)=>monosashi(sekai(100+i,8,40),p)),m=Y.reduce((x,q)=>x+q.y,0)/40,sd=Math.sqrt(Y.reduce((x,q)=>x+(q.y-m)**2,0)/39),ye=Y.reduce((x,q)=>x+q.ye,0)/40;assert.ok(ye/sd>.7&&ye/sd<1.45,ye+' '+sd);
});
test('腕試し：100円の線の案をいつも入れ、線の値とゆれの幅も返す。前の決め方を使っているスマホは、新しい初めの値のほうが良ければ、そちらへ替わる',async t=>{
  ima(t);const z=REN.z;REN.z=0;t.after(()=>{REN.z=z});const home=tmp(t),K=createKako(home),W=funeWorld({seed:31,places:[2,12,24]}),days=Array.from({length:16},(_,i)=>back('2026-12-28',16-i));for(const d of days){K.put('B',d,W.B(d));K.put('K',d,W.K(d))}
  const s=new FuneSystem(funeState(T0),{now:()=>T0}),go=pol=>renshu({kako:K,days,cfg:s.cfg,pol,now:()=>T0,warm:5,min:100,breath:async()=>{}}),r=await go({...s.pol,pickMin:60,addBack:60});assert.ok(r.mono.ye>0&&r.now.mse>0,JSON.stringify([r.mono,r.now]));
  if(r.sen!=null&&r.sen>=40&&r.sen<=300){const x=r.plans.find(q=>q.id==='sen100');if(canonical({v:Math.round(r.sen)})!==canonical({v:60}))assert.ok(x&&x.change.includes('→'+Math.round(r.sen)+'円'),JSON.stringify(r.plans.map(q=>q.id)))}else assert.ok(!r.plans.some(q=>q.id==='sen100'));
  assert.equal(new FuneSystem(funeState(T0),{now:()=>T0}).pol.pickMin,90);
});
test('1日の通し：朝は1つも決めず、候補だけを出す。締切の5分前に、基準に届いたレースだけを記録して知らせる。買った組は、どれもうまみが基準以上。まだ候補があるのに「終わりました」とは言わない',async t=>{
  const W=funeWorld({seed:21,places:[2,12,24]}),seen=[];let clock='2026-12-28T05:30:00Z';const res=(url,s,b)=>({ok:s<400,status:s,url,text:async()=>String(b),arrayBuffer:async()=>b});
  const f=async url=>{seen.push({at:clock,url});const u=new URL(url);if(u.pathname==='/robots.txt'||u.host==='race.boatcast.jp')return res(url,404,'');let m;if(m=/^\/od2\/([BK])\/(\d{6})\/[bk](\d\d)(\d\d)(\d\d)\.lzh$/.exec(u.pathname)){const d='20'+m[3]+'-'+m[4]+'-'+m[5];return m[1]==='K'&&Date.parse(d+'T14:30:00Z')>Date.parse(clock)?res(url,404,''):res(url,200,W.zip(m[1],d))}
    if(u.pathname.endsWith('/extra/data/download.html'))return res(url,200,W.fanPage());if(/\/fan(\d{4})\.lzh$/.test(u.pathname))return res(url,200,W.fanZip());const q=u.searchParams,h=q.get('hd'),d=h.slice(0,4)+'-'+h.slice(4,6)+'-'+h.slice(6),x=W.at(d,q.get('jcd'),+q.get('rno')),c=Date.parse(d+'T'+x.close+':00+09:00');return res(url,200,u.pathname.endsWith('beforeinfo')?W.info(d,q.get('jcd'),+q.get('rno'),Date.parse(clock)>c-14*6e4):W.result(d,q.get('jcd'),+q.get('rno'),Date.parse(clock)>c+10*6e4))};
  const hajime=()=>{seen.length=0;clock='2026-12-28T05:30:00Z';const told=[],A=createFune({home:tmp(t),now:()=>clock,fetchImpl:f,sleep:async()=>{},notify:(a,b)=>told.push(a+' '+b),days:8,settings:()=>({kiroku:false,leadLast:5})}),step=async(n,s=30,see=null)=>{for(let i=0;i<n;i++){await A.tick();see?.();clock=new Date(Date.parse(clock)+s*1e3).toISOString()}},day='2026-12-29',R=()=>[...A.sys.races.values()].filter(r=>r.date===day);return {A,told,step,day,R}};
  // 作り物の世界では、うまみの大きさがちがう。先に基準なしで1日動かし、うまみのまん中の値を基準にする
  ima(t,{pickMin:1,addBack:1});let kijun;{const {A,step,R}=hajime();A.set(true);await step(13);clock='2026-12-28T20:20:00Z';await step(2*60*19);const u=R().map(r=>Math.max(...r.frozen.tickets.map(k=>k.q*k.yen))).sort((a,b)=>a-b);assert.equal(u.length,12);kijun=Math.round(u[6]);assert.ok(kijun>87&&u[0]<kijun-1)}
  Object.assign(SPORTS.get('fune').pol,{pickMin:kijun,addBack:kijun});const {A,told,step,day,R}=hajime();
  A.set(true);await step(13);clock='2026-12-28T20:20:00Z';await step(2*60*3);assert.equal(R().length,0,'朝は、1つも決めない');const S0=A.summary();assert.equal(S0.fetch.kouho,12);assert.ok(S0.osusume.length===6&&S0.fetch.nextFirst.left===12);
  await step(2*60*16,30,()=>{const L=Object.values(A.T._st().races).filter(x=>x.date===day&&x.kouho&&!x.done&&!x.last&&Date.parse(x.close)>Date.parse(clock)).length;mihari(A,clock,L)});const V=R();assert.ok(V.length>=1&&V.length<12,'12の候補のうち、買ったのは'+V.length);assert.equal(told.length,V.length);
  assert.ok(V.every(r=>r.result?.kind==='normal'&&r.riders.every(b=>b.ex>0)&&r.frozen.tickets.length>=1));for(const r of V){const L=A.sys.brain.derived.get(r.id).lite;for(const k of r.frozen.tickets)assert.ok(k.q*k.yen>=kijun-1,r.id+' '+k.k+' '+k.q*k.yen);assert.ok(L)}
  assert.equal(seen.filter(q=>/beforeinfo/.test(q.url)&&q.at>'2026-12-28T20:00:00Z').length,12,'見に行くのは、候補の数だけ');assert.equal(A.sys.verify().ok,true);assert.doesNotMatch(JSON.stringify(A.summary().races),/見送/);
  // 記録と画面：なぜ選んだかを、同じ基準で言う
  assert.ok(V.every(r=>r.frozen.kijun===kijun&&r.frozen.ooda.意思決定.includes('どの組も、うまみが100円あたり'+kijun+'円以上')));{const scr=screen(),keep=globalThis.document,Nk=globalThis.Node;globalThis.document=scr.document;globalThis.Node=scr.Node;try{const {detail}=await import('../app/race.mjs'),S=A.summary(),t=detail(S.races.find(r=>r.date===day),S,Date.parse(clock),{open:true}).textContent;assert.match(t,new RegExp('うまみ（来る見込み×払戻の見込み）が'+kijun+'円以上の組だけ'));assert.doesNotMatch(t,/2点目からは/)}finally{globalThis.document=keep;globalThis.Node=Nk}}
  assert.equal(A.fetch().kouho,0);
});
