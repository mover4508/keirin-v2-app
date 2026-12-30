// 6.65.0：競艇の過去の成績を1年分に増やす（学び始めのあと、自分で始める。ここでは、始める時刻を決めて試す。自動で始まることは joho.test.mjs）。今日の予想のじゃまをしない・上限と間隔を守る・途中から続ける・そろったら自分で学び直す・控え
import './mae-hou.mjs';
import test from './mae.mjs';
import assert from 'node:assert/strict';
import './fune-mae.mjs'; // 1日の流れは、前の決め方（朝に12レースを決める）で確かめる
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createFune} from '../fune/index.mjs';
import {createKako} from '../fune/manabi.mjs';
import {REN} from '../fune/renshu.mjs';
import {CFG,back} from '../fune/toru.mjs';
import {funeWorld} from './fune-world.mjs';
const W=funeWorld({seed:65,places:[2,5,12,24],step:27}),tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-nen-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
// サイトの代わり。kowa：読めないファイル、nai：置かれていない日、down：断る
function site({kowa=()=>false,nai=()=>false}={}){
  const seen=[],o={kowa,nai,down:0};let clock='2026-12-28T05:30:00Z';const res=(url,s,b)=>({ok:s<400,status:s,url,text:async()=>String(b),arrayBuffer:async()=>b});
  const f=async url=>{seen.push({at:clock,url});const u=new URL(url);if(o.down)return res(url,o.down,'だめ');if(u.pathname==='/robots.txt')return res(url,404,'');let m;
    if(m=/^\/od2\/([BK])\/(\d{6})\/[bk](\d\d)(\d\d)(\d\d)\.lzh$/.exec(u.pathname)){const d='20'+m[3]+'-'+m[4]+'-'+m[5];return m[1]==='K'&&Date.parse(d+'T14:30:00Z')>Date.parse(clock)||o.nai(m[1],d)?res(url,404,''):res(url,200,o.kowa(m[1],d)?new Uint8Array(400):W.zip(m[1],d))}
    if(u.pathname.endsWith('/extra/data/download.html'))return res(url,200,W.fanPage());if(m=/\/fan(\d{4})\.lzh$/.exec(u.pathname))return res(url,200,W.fanZip(m[1]==='2610'?{}:m[1]==='2604'?{from:'20251101',to:'20260430'}:{from:'20250501',to:'20251031'}));
    const q=u.searchParams,h=q.get('hd'),d=h.slice(0,4)+'-'+h.slice(4,6)+'-'+h.slice(6),x=W.at(d,q.get('jcd'),+q.get('rno')),c=Date.parse(d+'T'+x.close+':00+09:00'),t=Date.parse(clock);
    return res(url,200,u.pathname.endsWith('beforeinfo')?W.info(d,q.get('jcd'),+q.get('rno'),t>c-14*6e4):W.result(d,q.get('jcd'),+q.get('rno'),t>c+10*6e4))};
  return {f,seen,o,now:()=>clock,at:x=>{clock=x},step(s){clock=new Date(Date.parse(clock)+s*1e3).toISOString()}};
}
const make=(t,{home=tmp(t),X=site(),nen=16,...o}={})=>{const waits=[],mk=()=>createFune({home,now:X.now,fetchImpl:X.f,sleep:async ms=>{waits.push(ms)},days:6,nen,settings:()=>({kiroku:false,leadLast:5}),ren:{breath:async()=>{}},...o}),x={home,X,waits,mk,A:mk(),async go(n,sec=30){for(let i=0;i<n;i++){await this.A.tick();X.step(sec)}}};return x};
const files=(X,n=0)=>X.seen.slice(n).filter(q=>/\/od2\//.test(q.url)).map(q=>q.url.match(/([bk])(\d{6})\.lzh/)).map(m=>m[1].toUpperCase()+'20'+m[2].slice(0,2)+'-'+m[2].slice(2,4)+'-'+m[2].slice(4)),jd=c=>new Date(Date.parse(c)+9*36e5).toISOString().slice(0,10);
test('1年分に増やす：始めるまでは取らない。新しい日から順に、同じファイルは1回だけ。今日のレースの分の回数を残し、締切前の見きわめ・結果は1つも遅れない。そろったら、自分で学び直す',async t=>{
  const x=make(t,{nen:40}),{X}=x,keep=CFG.dailyMax;t.after(()=>{CFG.dailyMax=keep});x.A.set(true);await x.go(12);assert.ok(x.A.sys.tane);const r0=x.A.sys.tane.races;await x.go(20);
  await x.go(60);assert.equal(files(X).filter(f=>f.slice(1)<'2026-12-22').length,0,'始めるまで、足りない日は取らない');assert.equal(x.A.fetch().nen,null);assert.equal(x.A.fetch().nichi,6);
  // 上限をきつくして、余りがほとんど無い日を作る：番組表が来る前は、今日の分の180回を残すので、1つも取らない
  CFG.dailyMax=90;X.at('2026-12-28T20:00:00Z');assert.deepEqual(x.A.setNen(true).done,null);const n1=X.seen.length;await x.go(2*60*18);const day='2026-12-29',R=[...x.A.sys.races.values()].filter(r=>r.date===day);
  assert.ok(R.length>=8&&R.every(r=>(r.versions?.length||r.pick)&&r.riders.every(b=>b.ex>0)&&r.result?.kind==='normal'),'今日のレースは、どれも展示を見て決め直し、結果も入った');
  const perDay={};for(const q of X.seen)perDay[jd(q.at)]=(perDay[jd(q.at)]||0)+1;assert.ok(Object.values(perDay).every(n=>n<=90),JSON.stringify(perDay));
  // 見きわめの時刻に、1年分の用事が割りこんでいない：締切の5分前から1分以内に見に行く
  for(const r of R){const q=X.seen.find(q=>/beforeinfo/.test(q.url)&&q.url.includes('hd=20261229')&&Date.parse(r.close)-Date.parse(q.at)<=5*6e4&&Date.parse(r.close)-Date.parse(q.at)>=3.5*6e4);assert.ok(q,r.id)}
  const got=x.A.fetch().nen;assert.ok(got.got>12&&got.got<got.of&&got.of===80,JSON.stringify(got));
  // 途中で起動し直しても、続きから
  x.A.stop();x.A=x.mk();assert.deepEqual(x.A.fetch().nen,got);CFG.dailyMax=300;for(let i=0;i<4&&!x.A.fetch().nen.done;i++){X.at(back('2026-12-30',-i)+'T13:30:00Z');await x.go(60)}
  const N=x.A.fetch().nen,F=files(X,n1);assert.ok(N.done);assert.equal(N.got,N.of);const D=[...new Set(F)];assert.equal(F.length,D.length,'同じファイルは、1回だけ取る');
  const old=F.filter(f=>f.slice(1)<'2026-12-22');assert.deepEqual(old,[...old].sort((a,b)=>b.slice(1).localeCompare(a.slice(1))||b.localeCompare(a)),'新しい日から順に');assert.equal(old.length,66);assert.ok(x.waits.filter(w=>w>0).length>X.seen.length*.7&&Math.max(...x.waits)<=CFG.gap,'1回ごとに間をあける');
  // そろう前に作った腕試しは無い。そろったあと、手のあいたときに、1年分で学び直す
  const book=x.A.techo.days.length;await x.A.renshu();const ag=x.A.sys.againEv;assert.ok(ag&&ag.races>r0*2,'1年分のレースで学び直した '+r0+'→'+ag?.races);assert.ok(x.A.techo.days.length>=book&&x.A.techo.days.length>=40,'手帳も、1年分で作り直した '+book+'→'+x.A.techo.days.length);
});
test('1年分に増やす：読めない日・置かれていない日は、2回・1回で先へ進む。続けて読めないときは、1年分だけをあすまで休み、今日の予想は続ける。断られたら全部休む。途中でやめても、集めた分は使う',async t=>{
  const bad=new Set(['2026-12-20','2026-12-18']),X=site({kowa:(k,d)=>bad.has(d)&&k==='K',nai:(k,d)=>d==='2026-12-17'}),x=make(t,{X,nen:14});x.A.set(true);await x.go(12);X.at('2026-12-28T13:30:00Z');x.A.setNen(true);await x.go(40);
  const N=x.A.fetch().nen,F=files(X);assert.ok(N.done);assert.equal(F.filter(f=>f==='K2026-12-20').length,2);assert.equal(F.filter(f=>f==='K2026-12-17').length,1);assert.equal(createKako(path.join(x.home,'fune')).list('K').length,11,'読めた日だけ');assert.equal(x.A.T.status().rest,null);
  // ずっと読めない
  const Y=site({kowa:(k,d)=>d<'2026-12-22'}),y=make(t,{X:Y,nen:40});y.A.set(true);await y.go(12);Y.at('2026-12-28T13:30:00Z');y.A.setNen(true);await y.go(40);assert.equal(files(Y).filter(f=>f.slice(1)<'2026-12-22').length,5,'5つ続けて読めなければ、あすまで休む');assert.equal(y.A.T.status().rest,null,'今日の予想は止めない');assert.match(y.A.fetch().errors[0].text,/1年分の成績/);
  // 断られた
  const Z=site(),z=make(t,{X:Z,nen:40});z.A.set(true);await z.go(12);Z.at('2026-12-28T13:30:00Z');z.A.setNen(true);Z.o.down=403;const n=Z.seen.length;await z.go(40);assert.equal(Z.seen.length-n,1);assert.ok(z.A.T.status().rest);
  // やめる・また始める
  Z.o.down=0;Z.at('2026-12-28T17:00:00Z');await z.go(3);const k=z.A.fetch().nen;assert.ok(k.got>12&&!k.done);assert.equal(z.A.setNen(false).off,true);const m=Z.seen.length;await z.go(10);assert.equal(Z.seen.length,m);assert.ok(createKako(path.join(z.home,'fune')).list('K').length>6);assert.equal(z.A.setNen(true).done,null);await z.go(2);assert.ok(Z.seen.length>m);
});
test('1年分に増やす：前の期間の期別成績も取る（そのレースの日より前に終わったものだけを使うため）。古いものは4つまで残す',async t=>{
  const X=site(),x=make(t,{X,nen:16});x.A.set(true);await x.go(12);assert.equal(x.A.T.fan.newest.id,'2610');X.at('2026-12-28T13:30:00Z');x.A.setNen(true);await x.go(30);assert.equal(x.A.T.fan.list.length,1,'いちばん古い日にも使えるので、前のものは要らない');
  const Y=site(),y=make(t,{X:Y,nen:260});y.A.set(true);await y.go(12);Y.at('2026-12-28T13:30:00Z');y.A.setNen(true);await y.go(6);assert.deepEqual(y.A.T.fan.list.map(f=>f.id),['2610','2604','2510'],'260日前に使えるものが見つかるまで');assert.equal(y.A.T.fan.at('2026-04-20').id,'2510');assert.equal(y.A.T.fan.at('2026-06-01').id,'2604');assert.equal(y.A.T.fan.at('2025-06-01'),null);
});
test('学ぶ日と数える日：手元の全部の日で学び、本当の戻りを数えるのは、うしろの日だけ。日数が増えたら、集め終わってから1回だけ学び直す',async t=>{
  const keep=REN.days;t.after(()=>{REN.days=keep});REN.days=8;const X=site(),x=make(t,{X,nen:24,days:9,ren:{breath:async()=>{},warm:4,min:60}});x.A.set(true);await x.go(14);X.at('2026-12-28T13:30:00Z');const a=await x.A.renshu();assert.ok(a.now.n>0);assert.equal(a.k,9);
  X.at('2026-12-29T13:30:00Z');x.A.setNen(true);await x.go(3);assert.equal(await x.A.renshu(),null,'集めている間は、何度もやり直さない');await x.go(40);assert.ok(x.A.fetch().nen.done);const b=await x.A.renshu();assert.ok(b.k>=24);assert.equal(b.days,8,'数えるのは、うしろの8日');assert.ok(b.all>=24-1);assert.ok(b.from>back(b.to,9));
  assert.ok(x.A.sys.againEv.races>a.all*20);X.at('2026-12-29T21:00:00Z');assert.equal(await x.A.renshu(),null,'つぎは、7日あと');
});
test('予想の作り方をくらべるとき：持つレースは新しい日だけ。手帳には、それより古い日も入れる',async t=>{
  const home=tmp(t),dir=path.join(home,'fune'),K=createKako(dir),days=Array.from({length:14},(_,i)=>back('2026-12-28',14-i));for(const d of days){K.put('B',d,W.B(d));K.put('K',d,W.K(d))}const {createZenbu}=await import('../fune/zenbu.mjs'),{FUNE_X}=await import('../fune/manabi.mjs'),X={...FUNE_X,zenDays:8},a=await createZenbu({kako:K,days,X,warm:1,breath:async()=>{}}),b=await createZenbu({kako:K,days:days.slice(-8),X,warm:1,breath:async()=>{}});
  assert.equal(a.races.length,b.races.length);assert.deepEqual([a.from,a.n,a.key],[b.from,b.n,b.key]);const n=z=>[...z.races][0].riders.reduce((s,r)=>s+(r.d?.n||0),0);assert.equal(n(b),0);assert.ok(n(a)>0,'古い日の走りが、手帳に入っている');
});
test('控え：いつもの材料は、新しい60日分だけ。古い月は、月ごとのファイルにして1回だけ送る。戻すときは、記録と材料をいっしょに選べる',async t=>{
  const sent=new Map(),X=site(),home=tmp(t),x=make(t,{X,home,send:async(n,text)=>{sent.set(n,[...(sent.get(n)||[]),text]);return {ok:true}}});x.A.set(true);await x.go(12);
  const K=createKako(path.join(home,'fune'));for(let i=8;i<=150;i++)for(const k of ['K','B'])K.put(k,back('2026-12-28',i),k+'の中身'+i);X.at('2026-12-28T13:40:00Z');
  await x.A.zairyo();const z=JSON.parse(sent.get('keirin-v5_fune_zairyo.json')[0]);assert.equal(Object.keys(z.K).length,60);assert.equal(Object.keys(z.B).length,60);
  for(let i=0;i<8;i++){await x.A.tsuki();X.step(25*60)}const months=[...sent.keys()].filter(n=>/_nen_/.test(n)).sort();assert.deepEqual(months,['keirin-v5_fune_nen_2026-07.json','keirin-v5_fune_nen_2026-08.json','keirin-v5_fune_nen_2026-09.json'],'まだ60日の中に入る月は、出てから送る');assert.ok(months.every(n=>/^keirin-v5_[0-9A-Za-z_.\-]+\.json$/.test(n)&&sent.get(n).length===1),'受け口が受け取れる名前。同じ月は1回だけ');
  const s=JSON.parse(sent.get(months[1])[0]);assert.equal(Object.keys(s.K).length,31);x.A.stop();const again=x.mk();await again.tsuki();assert.equal([...sent.keys()].filter(n=>/_nen_/.test(n)).length,3,'起動し直しても、送り直さない');
  // まとめて戻す
  const h2=tmp(t),B=createFune({home:h2,now:X.now,days:6}),n=B.import({format:'keirin-v5-set',files:[z,s,JSON.parse(x.A.exportText())]});assert.equal(n,x.A.sys.state.events.length);assert.equal(createKako(path.join(h2,'fune')).list('K').length,60+31);
  assert.throws(()=>B.import({format:'keirin-v5-set',files:[{format:'x'}]}),/競艇の控えではありません|data/);
});
