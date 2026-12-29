// 6.65.0：競艇の予想に使う情報を増やした分の試験（きょうの前走・6着の多さ・モーターの勢い・オリジナル展示・別の働き手）。データはすべて作り物
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import './fune-mae.mjs'; // 1日の流れは、前の決め方（朝に12レースを決める）で確かめる
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync,spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {funeWorld,sjis} from './fune-world.mjs';
import {TOMARU,site} from './fune-site.mjs';
import {parseB,parseK,parseInfo,parseOriten,oritenURL,NO_CAST,resultK,tyokuOf,maeOf,taihai} from '../fune/yomi.mjs';
import {Techo,mikomi3} from '../fune/techo.mjs';
import {FuneSystem,funeState,toRace,studyRace} from '../fune/hontai.mjs';
import {ITEMS,table} from '../fune/enjin.mjs';
import {createKako,FUNE_X} from '../fune/manabi.mjs';
import {createFan} from '../fune/kibetsu.mjs';
import {renshu} from '../fune/renshu.mjs';
import {createHataraku} from '../fune/yobu.mjs';
import {createFune} from '../fune/index.mjs';
import {CFG,back} from '../fune/toru.mjs';
const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-joho-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},T0='2026-12-28T00:00:00Z',J=n=>ITEMS.indexOf(n);
test('きょうの前走：直前情報のページから読んだものと、成績のファイルから作ったものが、同じになる（学ぶときと本番で、材料がずれない）。はじめて走る人には無い',()=>{
  const W=funeWorld({seed:5,places:[2,12],people:40}),d='2026-12-29';let n=0,ji=0,f=0;
  for(const d of ['2026-12-25','2026-12-26','2026-12-27','2026-12-28','2026-12-29'])for(const p of W.day(d)){const K=parseK(W.K(d),d);for(const x of p.races){const L=x.L.map(b=>b.code);if(new Set(L).size<6)continue;const pr=parseInfo(W.info(d,p.code,x.no)).pr,M=maeOf(K.places.find(q=>q.code===p.code),x.no);for(const b of x.L){assert.deepEqual(pr[b.n],M.get(b.code),p.venue+x.no+'R '+b.n);n+=pr[b.n]?1:0;ji+=pr[b.n]?.[3]===7?1:0;f+=pr[b.n]?.[2]<0?1:0}}}
  assert.ok(n>30&&ji>0&&f>0,JSON.stringify([n,ji,f]));assert.equal(Object.keys(parseInfo(W.info(d,2,1)).pr).length,0);assert.deepEqual([undefined,[3,1,.1,1],[3,1,.1,6],[3,1,.1,7]].map(taihai),[0,0,1,2]);
});
test('オリジナル展示の表：項目の名前で列を見分ける（場によって項目がちがう）。まだはかり終わっていなければ無し。形がちがえば使わない。速さは、そのレースの中だけでくらべる',()=>{
  const W=funeWorld({seed:5,places:[2,12],people:40}),d='2026-12-29',a=parseOriten(W.oriten(d,2,3)),h=parseOriten(W.oriten(d,12,3,{han:true,nashi:true}));
  assert.deepEqual(['lap','mawari','choku'].map(k=>Object.keys(a[k]).length),[6,6,6]);assert.ok(a.lap[1]>30&&a.mawari[1]<7&&a.choku[1]>7);assert.deepEqual([Object.keys(h.choku).length,h.lap[2]<20],[0,true]);
  assert.equal(parseOriten(W.oriten(d,2,3,{mada:true})),null);assert.equal(parseOriten('data=\n'),null);for(const x of ['<html>工事中</html>','','data=\n1\t2\n\t\t風\t波\n1\ta\t3\t4\n'])assert.throws(()=>parseOriten(x),/オリジナル展示/);
  // 1艇だけ数字が無い・順番が入れ替わっている
  const q=parseOriten('data=\n1\t2\n\t\tまわり足\t一周\n1\tア\t5.80\t37.10\n3\tウ\t5.90\t37.30\n2\tイ\t\t\n4\tエ\t5.70\t36.90\n');assert.deepEqual(q.lap,{1:37.1,3:37.3,4:36.9});assert.deepEqual(q.mawari,{1:5.8,3:5.9,4:5.7});
  assert.equal(oritenURL(2,'2026-12-29',7),'https://race.boatcast.jp/txt/02/bc_oriten_20261229_02_07.txt');assert.ok(NO_CAST.has(3),'江戸川には無い');
  // 模型の材料：速い艇ほど大きい。はかり方（秒の大きさ）がちがう場でも、同じ値になる。4艇そろわなければ0
  const race=L=>({riders:L.map((x,i)=>({n:i+1,ks:[],lp:x}))}),v=L=>table(race(L)).map(x=>+x[J('一周の展示')].toFixed(3)),s=v([37,37.2,37.4,37.6,37.8,38]);assert.ok(s[0]>1&&s[5]<-1&&s.every((x,i)=>!i||x<s[i-1]));assert.deepEqual(v([18.5,18.6,18.7,18.8,18.9,19]),s);assert.deepEqual(v([37,37.2,37.4,null,null,null]),[0,0,0,0,0,0]);assert.deepEqual(v([37.4,37.4,37.4,37.4,37.4,37.41]).map(x=>Math.abs(x)<.3),[true,true,true,true,true,true],'ほとんど差が無いときは、差を大きく見せない');
});
test('手帳：近い20走の6着の多さと、モーターの勢いを、その日より前の成績だけで出す。モーターを全部入れ替えた場では、前の分を忘れる。保存して戻しても同じ',()=>{
  const W=funeWorld({seed:8,places:[2,12],people:90}),days=Array.from({length:12},(_,i)=>back('2026-12-28',12-i)),T=new Techo(),read=d=>[parseK(W.K(d),d),parseB(W.B(d),d)];for(const d of days)T.add(...read(d));
  // 6着の多さ：手で数える
  const who=W.P[7].code,L=[];for(const d of days)for(const p of parseK(W.K(d),d).places)for(const r of p.races)for(const b of r.boats)if(b.code===who)L.push([b.course||b.n,b.rank??7]);const E=[0,.04,.12,.13,.15,.22,.30],l=L.slice(-20),ow=l.reduce((a,[c,k])=>a+(k>=6?1:0)-E[c],0)/(l.length+8);assert.ok(l.length>=5);assert.ok(Math.abs(T.of(who,1).ow-ow)<1e-3,T.of(who,1).ow+' '+ow);
  // モーターの勢い：作り物の世界で本当に良いモーターほど、高く出る
  const motor=(c,m)=>.35*Math.sin(c*31+m*17),xy=Array.from({length:60},(_,i)=>[motor(2,i+1),T.of('none',1,1,{venue:'戸田',mo:i+1}).mr]).filter(x=>x[1]!=null),m=xy.reduce((a,[x,y])=>[a[0]+x/xy.length,a[1]+y/xy.length],[0,0]),r=xy.reduce((a,[x,y])=>a+(x-m[0])*(y-m[1]),0)/Math.sqrt(xy.reduce((a,[x])=>a+(x-m[0])**2,0)*xy.reduce((a,[,y])=>a+(y-m[1])**2,0));assert.ok(xy.length>50&&r>.4,'つながりの強さ '+r);assert.ok(xy.every(([,y])=>Math.abs(y)<.5));
  const q=mikomi3([1,.5,0,-.5,-1,-1.5]);assert.ok(Math.abs(q.reduce((a,b)=>a+b,0)-3)<1e-9&&q.every((x,i)=>x>0&&x<1&&(!i||x<q[i-1])),'3着までの見込みは、足して3');
  const U=Techo.from(JSON.parse(JSON.stringify(T)));assert.deepEqual(U.of(who,2,2,{venue:'戸田',day:'2026-12-28',mo:9}),T.of(who,2,2,{venue:'戸田',day:'2026-12-28',mo:9}));{const j=JSON.parse(JSON.stringify(T));delete j.mr;assert.equal(Techo.from(j).of(who,1,1,{venue:'戸田',mo:9}).mr,undefined,'前の版の手帳も読める')}
  // 戸田だけ、モーターが新しくなった
  const d='2026-12-28',K=parseK(W.K(d),d),C=parseB(W.B(d),d);for(const r of C.places.find(p=>p.venue==='戸田').races)for(const b of r.riders)b.m2=0;const n0=[...T.mr].filter(([k])=>k.startsWith('0|')).reduce((a,[,x])=>a+x[1],0),o0=[...T.mr].filter(([k])=>k.startsWith('1|')).reduce((a,[,x])=>a+x[1],0);T.add(K,C);const n1=[...T.mr].filter(([k])=>k.startsWith('0|')).reduce((a,[,x])=>a+x[1],0),o1=[...T.mr].filter(([k])=>k.startsWith('1|')).reduce((a,[,x])=>a+x[1],0);assert.ok(n0>200&&n1<=73&&o1>o0-10&&o0>200,JSON.stringify([n0,n1,o0,o1]));
});
test('予想の材料：今節の大敗は、番組表の6着と転覆だけを数える。前走の大敗・6着の多さ・モーターの勢いは、分からなければ0。学ぶときも本番も、同じ値になる',()=>{
  const W=funeWorld({seed:5,places:[2,12],people:40}),d='2026-12-29',T=new Techo();for(let i=9;i>=1;i--){const x=back(d,i);T.add(parseK(W.K(x),x),parseB(W.B(x),x))}
  const C=parseB(W.B(d),d).places[0],K=parseK(W.K(d),d).places.find(p=>p.code===C.code);let n=0;
  for(const race of C.races){if(new Set(race.riders.map(r=>r.code)).size<6)continue;const k=K.races.find(x=>x.no===race.no),a=studyRace({day:d,venue:C.venue,race,k,res:resultK(k),techo:T,mae:maeOf(K,race.no)});if(!a)continue;const b=toRace({day:d,venue:C.venue,race,techo:T,info:parseInfo(W.info(d,C.code,race.no)),at:T0}),X=table(a),Y=table(b);for(const nm of ['きょうの1走目の大敗','今節の大敗の割合','6着の多さ','モーターの勢い','展示タイム'])assert.deepEqual(X.map(x=>x[J(nm)]),Y.map(x=>x[J(nm)]),race.no+'R '+nm);n+=a.riders.some(r=>r.o1)?1:0}
  assert.ok(n>0);const one=(ks,kj)=>+table({riders:[{n:1,ks,...(kj?{kj}:{})},{n:2,ks:[]}]})[0][J('今節の大敗の割合')].toFixed(3);assert.deepEqual([one([]),one([1,2]),one([6,1]),one([6,6]),one([2],'S'),one([2],'F')],[0,0,.75,1.5,.75,0]);
  const Z=table({riders:[1,2,3,4,5,6].map(n=>({n,ks:[]}))});for(const nm of ITEMS.slice(39))assert.ok(Z.every(x=>x[J(nm)]===0),nm);assert.deepEqual(ITEMS.slice(39),['きょうの1走目の大敗','今節の大敗の割合','6着の多さ','モーターの勢い','一周の展示','まわり足の展示']);
  assert.equal(parseB(W.B(d),d).places[0].races[0].riders[0].kj,undefined);
});
const W2=funeWorld({seed:21,places:[2,12,24],people:40});
async function ichinichi(t,cast,o={}){const S=site(W2,cast,o),home=tmp(t),A=createFune({home,now:S.now,fetchImpl:S.f,sleep:async()=>{},days:8,settings:()=>({kiroku:false,leadLast:5}),...o.fune}),go=async(n,s=30)=>{for(let i=0;i<n;i++){await A.tick();S.step(s)}};A.set(true);await go(13);S.at('2026-12-28T20:20:00Z');await go(2*60*17+60);return {S,A,go,R:[...A.sys.races.values()].filter(r=>r.date==='2026-12-29'),K:createKako(path.join(home,'fune')).tyoku('2026-12-29')}}
test('1日の通し：候補のレースだけ、直前情報のすぐあとに、オリジナル展示を1回ずつ見に行く。記録とためる分に入り、画面にも出る。オッズは見ない',async t=>{
  const {S,A,R,K}=await ichinichi(t,()=>true),c=S.cast(),i=S.info();assert.ok(c.length>=12&&c.length===i.length,c.length+' '+i.length);for(const [k,q] of c.entries())assert.ok(S.seen.indexOf(q)===S.seen.indexOf(i[k])+1||/robots/.test(S.seen[S.seen.indexOf(i[k])+1].url),'直前情報のすぐあと');
  assert.ok(R.length>=12&&R.every(r=>r.riders.every(b=>b.lp>30&&b.ma>4&&b.ch>6)&&r.result),'どの候補にも入った');assert.equal(A.fetch().cast,c.length);assert.ok(!S.seen.some(q=>/odds/.test(q.url)));assert.ok(S.seen.filter(q=>q.at>='2026-12-28T15:00:00Z'&&q.at<'2026-12-29T15:00:00Z').length<CFG.dailyMax*.4);
  const z=Object.values(K)[0];assert.deepEqual(['l','m','z'].map(k=>Object.keys(z[k]).length),[6,6,6]);assert.ok(Object.values(K).some(x=>x.q),'きょうの前走も、ためる');assert.ok(!/試/.test(JSON.stringify(K).replace(/"[^"]*\|\d+"/g,'')),'名前は、ためない');
  assert.deepEqual(A.T.status().errors,[]);assert.equal(A.sys.verify().ok,true);assert.equal(A.sys.marketFree().ok,true);
});
test('オリジナル展示がまだ出ていないとき：1分後にもう一度だけ見る（直前情報は取り直さない）。それでも無ければ、そのまま決める。予想は1つも遅れない',async t=>{
  const a=await ichinichi(t,x=>x.left<4.2?true:403);assert.equal(a.S.cast().length,2*a.S.info().length);assert.ok(a.R.length>=12&&a.R.every(r=>r.riders.every(b=>b.lp>30)));assert.ok(a.R.every(r=>{const m=(Date.parse(r.close)-Date.parse(r.at))/6e4;return m>3&&m<=5.6}),'締切の3分前までに決める');
  // ずっと無い場：6レース続けて無ければ、その日は見に行かない。ほかの場は続ける。休みにもしない
  const b=await ichinichi(t,x=>x.code===12?404:true),n=k=>b.S.cast().filter(q=>q.url.includes('/txt/'+k+'/')).length;assert.ok(n('12')<=12&&n('02')>0,JSON.stringify([n('02'),n('12'),n('24')]));assert.ok(b.R.every(r=>r.versions.length&&r.riders.every(q=>q.ex>0)&&r.result));assert.ok(b.R.filter(r=>r.venue==='住之江').every(r=>r.riders.every(q=>q.lp==null)));assert.equal(b.A.T.status().rest,null);
});
test('オリジナル展示に断られたとき・読み方の決まりで行けないとき・形がちがうとき：その日は見に行かず、直前情報だけで予想を続ける',async t=>{
  const a=await ichinichi(t,()=>429);assert.equal(a.S.cast().length,1);assert.equal(a.A.T.status().rest,null,'ほかの用事は休まない');assert.ok(a.R.length>=12&&a.R.every(r=>r.versions.length&&r.riders.every(q=>q.ex>0)&&r.result));assert.match(a.A.T.status().errors.find(e=>e.key==='oriten').text,/オリジナル展示：サイトに断られました/);
  const b=await ichinichi(t,()=>true,{robots:'User-agent: *\nDisallow: /txt/'});assert.equal(b.S.cast().length,0);assert.ok(b.R.length>=12&&b.R.every(r=>r.result));assert.match(b.A.T.status().errors.find(e=>e.key==='oriten').text,/robots/);
  {const keep=CFG.castMs;CFG.castMs=20;try{const s=await ichinichi(t,TOMARU);assert.equal(s.S.cast().length,4,'返事が来なければ、8秒であきらめる。4回続いたら、その日はやめる');assert.ok(s.R.length>=12&&s.R.every(r=>r.versions.length&&r.riders.every(q=>q.ex>0)&&r.result));assert.equal(s.A.T.status().rest,null);assert.ok(keep<=8000)}finally{CFG.castMs=keep}}
  // 文字の形がちがっても読む
  const g=await ichinichi(t,x=>sjis(W2.oriten('2026-12-29',x.code,x.no)));assert.ok(g.R.length>=12&&g.R.every(r=>r.riders.every(q=>q.lp>30)));
  const c=await ichinichi(t,()=>'<html>工事中</html>');assert.ok(c.R.length>=12&&c.R.every(r=>r.versions.length&&r.result));assert.ok(c.A.T.samples().some(s=>s.name==='ng-oriten.json'),'次の版で直せるように、見本を残す');
});
test('1年分は、自動で集め始める：学び始めが済んだあと、押さなくても始まる。止めた人には、起動し直しても始めない',async t=>{
  const S=site(W2,()=>true),home=tmp(t),mk=()=>createFune({home,now:S.now,fetchImpl:S.f,sleep:async()=>{},days:6,nen:20,jidou:true,settings:()=>({kiroku:false,leadLast:5}),ren:{breath:async()=>{}}});let A=mk();const go=async n=>{for(let i=0;i<n;i++){await A.tick();S.step(30)}};
  await go(4);assert.equal(S.seen.length,0,'自動取得を入れるまで、何もしない');A.set(true);await go(10);const N=A.fetch().nen;assert.ok(N&&N.of===40&&!N.done&&!N.off,JSON.stringify(N));assert.equal(A.setNen(false).off,true);A.stop();A=mk();const n=S.seen.filter(q=>/\/od2\//.test(q.url)).length;await go(6);assert.equal(A.fetch().nen.off,true);assert.equal(S.seen.filter(q=>/\/od2\//.test(q.url)).length,n);assert.equal(A.setNen(true).off,false);
});
