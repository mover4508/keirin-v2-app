// 締切前の見きわめ・直前情報をためて学ぶ・全競技のまとめ（6.64.0）の試験。データはすべて作り物
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import './fune-mae.mjs'; // 1日の流れは、前の決め方（朝に12レースを決める）で確かめる
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {funeWorld} from './fune-world.mjs';
import {decide,kimeru,withPolicyDefaults,policyDefaults} from '../core/policy.mjs';
import {policyMoves} from '../core/moves.mjs';
import {useKako} from '../core/loop.mjs';
import {play,tally,REN} from '../fune/renshu.mjs';
import {FuneSystem,funeState,toRace,studyRace,chokuzen} from '../fune/hontai.mjs';
import {createKako,FUNE_X,tyokuIn} from '../fune/manabi.mjs';
import {createFune,unpackFune} from '../fune/index.mjs';
import {createZenbu} from '../fune/zenbu.mjs';
import {CFG} from '../fune/toru.mjs';
import {parseB,parseK,parseInfo,resultK,tyokuOf} from '../fune/yomi.mjs';
import {ITEMS,SOZAI,sozai,table,manabu} from '../fune/enjin.mjs';
import {KeibaSystem,keibaState} from '../keiba/hontai.mjs';
import {AutoSystem,autoState} from '../auto/hontai.mjs';
import {System,emptyState} from '../core/system.mjs';
import {Kuse,nameOf} from '../core/kuse.mjs';
import {sha256} from '../core/sha256.mjs';
import {rng} from '../core/explore.mjs';
import {zentai,hitotsu,yotei} from '../zentai.mjs';
import {zenIma} from '../app/parts.mjs';
import {mihari,ima,OWARI} from './ima.mjs';

const T0='2026-12-28T00:00:00Z',tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-miru-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},go=g=>{let x;while(!(x=g.next()).done);return x.value};
const S=()=>new FuneSystem(funeState(T0),{now:()=>T0});

// ── 締切前の見きわめ
test('見きわめの決まり：朝に決めるレースは必ず買う。ほかは、いちばんうまみの大きい組が基準に届いたときだけ。使うのは競艇だけ（ほかの競技は今までと同じ）',()=>{
  const p={pickMin:82,pickSure:2};assert.deepEqual([0,1,2,3].map(i=>kimeru(p,i,70)),[true,true,false,false]);assert.equal(kimeru(p,9,82),true);assert.equal(kimeru(p,9,null),true,'払戻の見込みがまだ無いときは、外さない');assert.equal(kimeru(p,9),false,'朝は、まだ決めない');assert.equal(kimeru({pickMin:0,pickSure:0},9),true);
  const own=s=>[s.pol.pickMin,s.pol.pickSure];assert.deepEqual([policyDefaults.pickMin,own(S()),own(new KeibaSystem(keibaState(T0),{now:()=>T0}))[0],own(new AutoSystem(autoState(T0),{now:()=>T0}))[0],own(new System(emptyState(T0),{now:()=>T0}))[0]],[0,[82,12],0,0,0]);
  const keys=['a','b','c'],ctx={keys,odds:[1,1,1],yen:[150,1000,1500],free:true},x=decide(ctx,[.6,.08,.06],'荒れ',withPolicyDefaults({areAll:true,ownEdge:0}));assert.equal(Math.round(x.best),90,'うまみは b80円・c90円');assert.equal(decide({...ctx,yen:null},[.6,.08,.06],'荒れ',withPolicyDefaults({areAll:true,ownEdge:0})).best,null);
});
test('学習のループの案：うまみの基準と、朝に決めるレースの数も、変数として動かす。何百手進めても、おかしな値にならない。競輪・オートには出さない',()=>{
  const id=(p,W)=>policyMoves(p,W).filter(m=>/^pick(Min|Sure)/.test(m.id)).map(m=>[m.id,m.value.pickMin,m.value.pickSure]),P=S().pol;
  assert.deepEqual(id(P),[['pickMin+',84,12],['pickMin-',80,12],['pickMin.0',0,12],['pickSure+',15,12].map((v,i)=>i===1?82:i===2?15:v),['pickSure-',82,10]]);assert.deepEqual(id({areAll:true,noOdds:true}),[['pickMin.80',80,12]]);assert.deepEqual(id({noOdds:true}),[]);
  const r=rng(8);let p=P,top=0,zero=0;for(let i=0;i<500;i++){const M=policyMoves(p);assert.equal(new Set(M.map(m=>m.id)).size,M.length);p=M[Math.floor(r()*M.length)].value;assert.ok(Number.isInteger(p.pickMin)&&p.pickMin>=0&&Number.isInteger(p.pickSure)&&p.pickSure>=0);top=Math.max(top,p.pickMin);zero+=p.pickMin===0?1:0}assert.ok(top>82&&zero>0);
  assert.ok(policyMoves(P).filter(m=>/^pick/.test(m.id)).every(m=>!/[a-zA-Z]/.test(m.change)));assert.match(S().varsList().find(v=>v.name==='買うレース').value,/朝に決めるのは上から12レース。ほかの候補は、締切前の情報を見て、うまみが82円以上の組があるレースだけ/);
});
test('腕試し：本番と同じく、朝に決める分は全部、ほかの候補は、展示を見たあとのうまみが基準に届いたレースだけを数える',()=>{
  // うまみ（来る見込み×払戻の見込み）が、100・90・80・70円のレース。朝の見込みでは、この順に並ぶ
  const keys=['a','b'],race=(u,now=u)=>({q0:[.9,.1],yen0:[100,10*u],lite:{keys,odds:[1,1],q:[.9,.1],yen:[100,10*now],free:true,result:{kind:'normal',k:'b',pay:1000}}}),D=[{day:'a',list:[race(70),race(100),race(80,95),race(90,60)]}],P=withPolicyDefaults({areAll:true,ownEdge:0,pickUma:true}),n=o=>play(D,{...P,...o},{share:1}).map(x=>Math.round(x.uma));
  assert.deepEqual(n({}),[100,60,95,70],'見きわめ無し＝全部買う');assert.deepEqual(n({pickMin:82,pickSure:0}),[100,95],'締切前の値で決める');assert.deepEqual(n({pickMin:82,pickSure:2}),[100,60,95]);assert.deepEqual(n({pickMin:200,pickSure:1}),[100]);assert.equal(tally(play(D,{...P,pickMin:82,pickSure:0},{share:1})).n,2);
  assert.deepEqual([CFG.cap,REN.cap,CFG.dailyMax,CFG.gap],[54,54,300,5000],'見に行くレースは54まで。1日の回数と間隔は、前のまま');
});
// サイトの代わり（作り物のページだけを返す）
function site(w,{robots='',noEx=false}={}){
  const seen=[];let clock='2026-12-28T05:30:00Z';const res=(url,s,b)=>({ok:s<400,status:s,url,text:async()=>String(b),arrayBuffer:async()=>b});
  const f=async url=>{seen.push({at:clock,url});const u=new URL(url);if(u.pathname==='/robots.txt')return res(url,robots?200:404,robots);let m;
    if(m=/^\/od2\/([BK])\/(\d{6})\/[bk](\d\d)(\d\d)(\d\d)\.lzh$/.exec(u.pathname)){const d='20'+m[3]+'-'+m[4]+'-'+m[5];return m[1]==='K'&&Date.parse(d+'T14:30:00Z')>Date.parse(clock)?res(url,404,''):res(url,200,w.zip(m[1],d))}
    if(u.pathname.endsWith('/extra/data/download.html'))return res(url,404,'');const q=u.searchParams,h=q.get('hd'),d=h.slice(0,4)+'-'+h.slice(4,6)+'-'+h.slice(6),x=w.at(d,q.get('jcd'),+q.get('rno')),c=Date.parse(d+'T'+x.close+':00+09:00'),t=Date.parse(clock);
    return res(url,200,u.pathname.endsWith('beforeinfo')?w.info(d,q.get('jcd'),+q.get('rno'),!noEx&&t>c-14*6e4):w.result(d,q.get('jcd'),+q.get('rno'),t>c+10*6e4))};
  return {f,seen,now:()=>clock,at:x=>{clock=x},step(s){clock=new Date(Date.parse(clock)+s*1e3).toISOString()}};
}
const V6=funeWorld({seed:64,places:[2,5,10,12,18,24],step:27}),DAY='2026-12-29';
const SEN=380;
async function hajime(t,o={}){const home=tmp(t),X=site(V6,o),told=[],mk=()=>createFune({home,now:X.now,fetchImpl:X.f,sleep:async()=>{},notify:(a,b)=>told.push(a+' '+b),days:6,settings:()=>({kiroku:false,leadLast:5})}),x={home,X,told,mk,A:mk(),async go(n,sec=30){for(let i=0;i<n;i++){await this.A.tick();X.step(sec)}}};x.A.set(true);await x.go(12);assert.ok(x.A.sys.tane);
  // 作り物の世界は、払戻が本物より高い。基準も、候補の一部だけが届く高さにする
  useKako(x.A.sys,{...x.A.sys.pol,pickMin:SEN},'試し',{n:300,base:1,cand:1.1,z:4});X.at('2026-12-28T21:50:00Z');await x.go(40);return x}
test('1日の通し：朝は12レースだけを決め、残りの候補は下見に出す。締切前に展示を見て、基準に届いたレースだけを記録して知らせる。届かなければ、記録にも残さず、結果も取りに行かない',async t=>{
  const x=await hajime(t),R=()=>[...x.A.sys.races.values()].filter(r=>r.date===DAY),K=()=>Object.values(x.A.T._st().races).filter(q=>q.date===DAY),m=x.A.summary();
  assert.equal(R().length,12);assert.ok(R().every(r=>!r.pick));assert.equal(K().length,24,'72レースの3分の1');assert.equal(K().filter(q=>q.kouho).length,12);assert.equal(m.osusume.length,6,'下見は、近い順に6つまで');assert.equal(m.fetch.kouho,12);assert.ok(m.osusume.every((v,i)=>v.t.length>=1&&(!i||v.close>=m.osusume[i-1].close)&&Date.parse(v.at)===Date.parse(v.close)-5*6e4));assert.equal(m.pending.length,12);
  // 途中で起動し直しても、候補はそのまま
  x.A=x.mk();assert.equal(x.A.summary().fetch.kouho,12);const n0=x.X.seen.length;
  // 1日の間、候補が残っているうちは「終わりました」と出さない（6.64.1）
  {const said=new Set();for(let i=0;i<2*60*17;i++){await x.go(1);const t0=Date.parse(x.X.now());if(i%4===0)said.add(mihari(x.A,x.X.now(),K().filter(q=>q.kouho&&!q.done&&Date.parse(q.close)>t0).length,x.A.fetch().all==null).replace(/ .*/,''))}assert.ok(said.has('次は')&&said.has('今日は終わりました'),[...said].join('｜'))}
  const L=R(),add=L.filter(r=>r.pick),look=K();assert.ok(add.length>=1&&add.length<=11,'買うのは、候補の一部：'+add.length);assert.ok(add.every(r=>r.pick==='締切前'&&!r.versions?.length&&r.riders.every(b=>b.ex>0)&&r.frozen.tickets.some(k=>k.q*k.yen>=SEN-1)&&r.result),JSON.stringify(add.map(r=>r.frozen.uma)));assert.ok(add.every(r=>{const v=(Date.parse(r.close)-Date.parse(r.at))/6e4;return v>1&&v<=5.6}));
  const by=(u,L=x.X.seen.slice(n0))=>L.filter(q=>q.url.includes(u)).length;assert.ok(by('beforeinfo')>=24&&by('beforeinfo')<=26,String(by('beforeinfo')));assert.ok(by('raceresult')>=L.length&&by('raceresult')<=L.length+3,'結果を見に行くのは、買ったレースだけ：'+by('raceresult')+'／'+L.length);assert.ok(look.every(q=>q.done));assert.equal(x.told.length,L.length,'知らせるのは、買うレースだけ');
  assert.equal(x.A.summary().osusume.length,0);assert.equal(x.A.summary().fetch.kouho,0);assert.equal(x.A.sys.verify().ok,true);assert.deepEqual(x.A.T.status().errors.filter(e=>e.key!=='fan'),[]);assert.equal(x.A.sys.view(add[0]).pick,'締切前');assert.equal(x.A.summary().races.filter(v=>v.date===DAY&&['的中','不的中'].includes(v.status)).length,L.filter(r=>r.result.kind==='normal').length);
  // 見に行った24レースの直前の様子が、1日1つのファイルにたまる（買わなかったレースの分も）。名前は入れない
  const I=createKako(path.join(x.home,'fune')).tyoku(DAY);assert.equal(Object.keys(I).length,24);assert.ok(!/試|name/.test(JSON.stringify(I)));for(const q of look){const c=V6.choku(DAY,q.code,q.no,3),z=chokuzen(3,I[q.venue+'|'+q.no]);assert.deepEqual([z.ti,z.aw,z.pt,z.np,z.bu||[]],[c.tilt,c.adj,c.buhin.length,+c.pera,c.buhin])}
  assert.ok(L.every(r=>r.riders.every(b=>b.ti!=null&&b.es!=null)));const part=L.flatMap(r=>x.A.sys.view(r).riders).filter(b=>b.bu);assert.ok(part.length&&part.every(b=>/ギヤ|リング/.test(b.bu.join())));
  // いつもの控えに入り、戻した先でも使える
  const j=JSON.parse(x.A.exportText());assert.equal(Object.keys(unpackFune(j).直前情報[DAY]).length,24);const home=tmp(t),B=createFune({home,now:x.X.now});B.import(j);assert.deepEqual(createKako(path.join(home,'fune')).tyoku(DAY),I);
});
test('見きわめで困ったとき：直前情報を読んではいけないサイトなら、候補は黙って見送りにせず消す（朝に決めた分は、そのまま）。展示が出ないときは、朝の材料で見きわめる',async t=>{
  const a=await hajime(t,{robots:'User-agent: *\nDisallow: /owpc/pc/race/'});await a.go(2*60*17);const R=[...a.A.sys.races.values()].filter(r=>r.date===DAY);assert.equal(R.length,12);assert.ok(Object.values(a.A.T._st().races).filter(q=>q.kouho).every(q=>q.done));assert.equal(a.A.summary().fetch.kouho,0);assert.ok(!a.X.seen.some(q=>/owpc\/pc\/race/.test(q.url)));
  const b=await hajime(t,{noEx:true});await b.go(2*60*17);const L=[...b.A.sys.races.values()].filter(r=>r.date===DAY);assert.ok(L.length>=12&&L.length<24);assert.ok(L.every(r=>r.riders.every(q=>q.ex==null)&&r.frozen.tickets.length&&r.result));assert.equal(fs.existsSync(path.join(b.home,'fune','kako','I'+DAY+'.br')),false,'読めなかったものは、ためない');
});

// ── 直前情報をためて学ぶ
test('直前情報の読み取り：チルト・展示のスタート・新しいプロペラ・替えた部品・調整した重さ。まだ出ていないページからは、何もためない',()=>{
  for(const no of [1,4,9])for(const n of [1,2,3,4,5,6]){const I=tyokuOf(parseInfo(V6.info(DAY,5,no))),c=V6.choku(DAY,5,no,n);assert.deepEqual([I.t[n],I.a[n],I.p?.[n]||0,I.b?.[n]||[]],[c.tilt,c.adj,+c.pera,c.buhin])}
  assert.equal(tyokuOf(parseInfo(V6.info(DAY,5,1,false))),null);assert.equal(tyokuOf(null),null);assert.deepEqual(chokuzen(2,null),{});assert.deepEqual(chokuzen(2,{e:{2:6.8},t:{2:-.5},b:{2:['ギヤ']}}),{ti:-.5,pt:1,np:0,bu:['ギヤ']});
});
test('ためた直前情報は、学び直しと、過去の全レースでの比べ合いにも入る。無いレースでは、材料は全部0。名前は、あとから変えない',async t=>{
  const K=createKako(tmp(t)),D=['2026-12-24','2026-12-25','2026-12-26'];for(const d of D){K.put('B',d,V6.B(d));K.put('K',d,V6.K(d))}
  K.tameru(D[1],'戸田|3',tyokuOf(parseInfo(V6.info(D[1],2,3))));K.tameru(D[1],'大村|7',tyokuOf(parseInfo(V6.info(D[1],24,7))));K.tameru(D[1],'大村|8',null);const G=FUNE_X.read(K,D[1]);assert.deepEqual(Object.keys(G.I),['戸田|3','大村|7']);assert.equal(tyokuIn(G,'戸田',4),null);assert.equal(tyokuIn(FUNE_X.read(K,D[0]),'戸田',3),null);
  const p=G.C.places[0],k=G.K.places.find(q=>q.code===p.code),mk=no=>studyRace({day:D[1],venue:p.venue,race:p.races[no-1],k:k.races[no-1],res:resultK(k.races[no-1]),techo:null,tyoku:tyokuIn(G,p.venue,no)}),r=mk(3),q=mk(2);assert.ok(r.riders.every(b=>b.ti!=null&&b.es!=null&&b.pt!=null));assert.ok(q.riders.every(b=>!('ti' in b)&&!('pt' in b)));
  const at=n=>SOZAI.indexOf(n),late=at('チルト'),Q=x=>sozai({race:x,X:table(x)});assert.ok(Q(q).every(v=>v.length===SOZAI.length&&[...v].slice(late).every(z=>z===0)));const v=Q({...r,riders:r.riders.map((b,i)=>({...b,ti:i===5?1:0,es:i===3?.05:.15,pt:i===1?2:0,np:i===2?1:0,aw:i===0?.5:0}))});
  assert.ok(v[5][late]>0&&v[0][late]<0);assert.ok(v[3][at('展示のスタート')]>0);assert.deepEqual([v[3][at('展示のスタートが一番')],v[2][at('展示のスタートが一番')],+v[3][at('すぐ内の艇より早い展示のスタート')].toFixed(6),+v[4][at('すぐ内の艇より早い展示のスタート')].toFixed(6)],[1,0,1,-1]);assert.deepEqual([v[1][at('替えた部品の数')],v[2][at('新しいプロペラ')],v[0][at('調整した重さ')]],[2,1,.5]);
  assert.equal(sha256(SOZAI.slice(ITEMS.length,ITEMS.length+43).join('|')).slice(0,12),'1f991ae2a46d');
  const Z=await createZenbu({kako:K,days:D,X:FUNE_X,warm:0,min:1});if(Z)assert.equal([...Z.races].filter(x=>x.riders[0].pt!=null).length,2);
});
test('くせ探し：途中からため始めた材料は、それがあるレースだけを前半・後半に分けて調べる。分けないと、日付の前半に1つも無いので、いつまでも見つからない',()=>{
  const N=['あ','い','あとから'],mk=(late,seed=3,b=.5)=>{const R=rng(seed),n01=()=>Math.sqrt(-2*Math.log(1-R()))*Math.cos(2*Math.PI*R()),K=new Kuse(N,{base:1,...(late?{late:2}:{})}),G=[1,.8,.7];
    for(let r=0;r<1200;r++){const has=r>=750,Q=Array.from({length:6},()=>Float64Array.from([n01(),n01(),has?n01():0])),s=Q.map(q=>q[0]+b*q[2]),out=new Set(),O=[];for(let t=0;t<3;t++){const e=s.map((v,i)=>out.has(i)?0:Math.exp(G[t]*v)),z=e.reduce((a,c)=>a+c,0);let u=R()*z,y=-1;for(let i=0;i<6;i++){if(out.has(i))continue;y=i;if((u-=e[i])<0)break}O.push(y);out.add(y)}K.add({X:Q.map(q=>q.slice(0,1)),O,G},Q,r<600?0:1,late&&has?'2026-12-'+String(1+Math.floor((r-750)/30)).padStart(2,'0'):null)}return go(K.steps({mu:new Float64Array(1),P:[1]}))},names=x=>x.all.map(y=>nameOf(y.pair));
  assert.ok(!names(mk(false)).includes('あとから'));const a=mk(true);assert.equal(names(a)[0],'あとから',JSON.stringify(a.all));assert.ok(Math.abs(a.all[0].w-.5)<.2&&a.all[0].h.every(h=>h>2.5));assert.equal(a.n,1200);let hit=0;for(let s=0;s<30;s++)hit+=mk(true,200+s,0).all.length?1:0;assert.ok(hit<=2,'くせが無ければ、ほとんど見つけない：'+hit);
});
test('学ぶ計算の速くしたもの：決まりどおりに、段とゆれごとに足した答えと、同じ（丸めの差だけ）',()=>{
  // 決まりどおりの、そのままの計算
  const YURE=[[0,2/3],[Math.sqrt(3),1/6],[-Math.sqrt(3),1/6]],naive=(X,O,mu,P,G,lane,sway,off)=>{const D=mu.length,n=X.length,w=[...mu],dan=(z,k,g,H)=>{const out=new Set();let l=0;O.forEach((y,t)=>{const f=G[Math.min(t,G.length-1)],e=X.map((x,i)=>out.has(i)?0:Math.exp(f*(x.reduce((a,v,j)=>a+v*w[j],0)+(z?sway*z*lane[i]:0))-(t&&off?off[i]:0))),Z=e.reduce((a,b)=>a+b,0),p=e.map(v=>v/Z),E=w.map((_,j)=>X.reduce((a,x,i)=>a+p[i]*x[j],0));l+=Math.log(p[y]);if(g)for(let a=0;a<D;a++){g[a]+=k*f*(X[y][a]-E[a]);for(let b=0;b<D;b++)H[a][b]+=k*f*f*(X.reduce((s,x,i)=>s+p[i]*x[a]*x[b],0)-E[a]*E[b])}out.add(y)});return l},
      solve=(A,b)=>{const m=A.map((r,i)=>[...r,b[i]]);for(let i=0;i<D;i++){let q=i;for(let r=i+1;r<D;r++)if(Math.abs(m[r][i])>Math.abs(m[q][i]))q=r;[m[i],m[q]]=[m[q],m[i]];for(let r=0;r<D;r++)if(r!==i){const f=m[r][i]/m[i][i];for(let c=i;c<=D;c++)m[r][c]-=f*m[i][c]}}return m.map((r,i)=>r[D]/r[i])},
      step=W=>{const g=Array(D).fill(0),H=Array.from({length:D},()=>Array(D).fill(0));for(const [z,k] of W)dan(z,k,g,H);const d=solve(H.map((r,a)=>r.map((v,b)=>v+P[a][b])),g.map((v,a)=>v-P[a].reduce((s,q,b)=>s+q*(w[b]-mu[b]),0)));d.forEach((v,a)=>{w[a]+=Math.max(-1,Math.min(1,v))});return H};let H;
    if(sway>0){const l=YURE.map(([z,p])=>Math.log(p)+dan(z)),m=Math.max(...l),k=l.map(v=>Math.exp(v-m)),K=k.reduce((a,b)=>a+b,0);H=step(YURE.map(([z],i)=>[z,k[i]/K]).filter(([,p])=>p>1e-4))}else for(let i=0;i<2;i++)H=step([[0,1]]);return {w,P:P.map((r,a)=>r.map((v,b)=>v+H[a][b]))}};
  const R=rng(17),x=()=>2*R()-1;for(let c=0;c<40;c++){const n=c%4===3?14:6,D=3+c%5,X=Array.from({length:n},()=>Float64Array.from({length:D},()=>R()<.3?0:1.5*x())),mu=Float64Array.from({length:D},x),P0=Array.from({length:D},(_,a)=>Float64Array.from({length:D},(_,b)=>a===b?4+R():.1)),O=[...Array(n).keys()].map(i=>[R(),i]).sort((a,b)=>a[0]-b[0]).slice(0,3+c%2).map(v=>v[1]),lane=X.map((_,i)=>(i-(n-1)/2)/1.7),sway=c%2?.5:0,off=c%3?X.map((_,i)=>i?0:.55):null,P=P0.map(r=>r.slice()),w=manabu(X,O,mu,P,[1,.8,.7],lane,sway,off),q=naive(X,O,mu,P0,[1,.8,.7],lane,sway,off);
    w.forEach((v,j)=>assert.ok(Math.abs(v-q.w[j])<1e-9,c+'回目：'+v+' '+q.w[j]));P.forEach((r,a)=>r.forEach((v,b)=>assert.ok(Math.abs(v-q.P[a][b])<1e-9)))}
});

// ── 全競技のまとめ
test('全競技のまとめ：今日の成績・次の締切・これまでの合計を、競技ごとと全部で出す。数え方は成績の画面と同じ。中止・前の版の記録・見送りは数えない',()=>{
  const v=(date,status,close,stake=300,back=0,n=3)=>({date,source:'v5',status,stake,back,close,venue:'試',round:1,tickets:Array(n).fill({k:'1-2-3'})}),D='2026-12-29',t=Date.parse('2026-12-29T06:00:00Z');
  const a=hitotsu([v(D,'的中','2026-12-29T03:00:00Z',300,900),v(D,'不的中','2026-12-29T04:00:00Z',200),v('2026-12-28','不的中',null,100),v(D,'結果待ち','2026-12-29T08:00:00Z'),{...v(D,'結果待ち','2026-12-29T16:00:00+09:00'),round:7},v(D,'結果待ち','2026-12-29T05:50:00Z'),v(D,'対象外',null),v(D,'結果待ち',null,0,0,0),{...v(D,'的中',null,100,5000),source:'v4'}],D);
  assert.deepEqual([a.today,a.all,a.ahead.map(x=>x.close.slice(11,16))],[{n:2,hit:1,stake:500,back:900,left:3},{n:3,hit:1,stake:600,back:900},['05:50','16:00','08:00']]);
  const Z=zentai({day:D,t,kinds:[{k:'keirin',name:'競輪',on:true,x:a},{k:'fune',name:'競艇',on:0,x:hitotsu([v(D,'不的中',null,400)],D)}]});assert.deepEqual([Z.rows[0].next.round,Z.rows[1].next,Z.rows[1].on],[7,null,false]);assert.deepEqual([Z.today,Z.all],[{n:3,hit:1,stake:900,back:900,left:3},{n:4,hit:1,stake:1000,back:900}]);
});

// ── 買い方の案は、過去の全レースの腕試しで決める（6.64.0）。きっかけ：買った数十レースだけで良く見えた案が、使い始められていた
const adoptEv=(s,value,change='試しの案')=>{s.append('adopt',{kind:'policy',value,change,evidence:{n:44,z:2.7,first:true}});s.rebuild();s.state.loop.post=[{kind:'policy',prev:{},value,change,since:s.state.events.length,done:false,first:true}];return s};
test('使い始めた案に、あとの版で増えた変数が無くても、その競技の初めの値で補う。「版の初めの買い方に戻した」記録は、これからも版の初めの値に従う',()=>{
  const old={...S().pol,ownAna:10,addBack:0};delete old.pickMin;delete old.pickSure;const s=adoptEv(S(),old);assert.deepEqual([s.pol.ownAna,s.pol.addBack,s.pol.pickMin,s.pol.pickSure,s.pol.areAll],[10,0,82,12,true]);
  s.append('adopt',{kind:'policy',value:{...S().pol,ownAna:15},change:'戻した',hajime:true,evidence:{n:1}});s.rebuild();assert.deepEqual(s.pol,S().pol);assert.equal(s.verify().ok,true);
  const k=new System(emptyState(T0),{now:()=>T0}),v=withPolicyDefaults({ownAna:10});delete v.pickMin;k.append('adopt',{kind:'policy',value:v,change:'x',evidence:{n:1}});k.rebuild();assert.deepEqual([k.pol.ownAna,k.pol.pickMin,!!k.pol.areAll],[10,0,false],'競輪は、今までと同じ');
});
test('学習のループ：競艇と中央競馬の買い方の案は、買ったレースの記録では調べない（前の版で確かめていた案も外す）。オートは、当たりの差が20レース分たまるまで「はっきり」とは言わない',async()=>{
  const {sure,loopStatus,LOOP_DEFAULTS}=await import('../core/loop.mjs'),{sportOf}=await import('../core/engines.mjs');for(const [s,on] of [[S(),true],[new KeibaSystem(keibaState(T0),{now:()=>T0}),true],[new AutoSystem(autoState(T0),{now:()=>T0}),undefined]]){assert.equal(sportOf(s).ude,on);assert.equal(loopStatus(s).some(x=>/過去の全レースの腕試しで比べます/.test(x)),!!on)}
  const P=structuredClone(LOOP_DEFAULTS),x={same:false,n:44,z:2.7,half:[.4,.6],won:[1,10,9],real:true,hits:[.1,.2],buys:[44,44]};assert.equal(sure(P,x,2),false,'当たり数回の差');assert.equal(sure(P,{...x,won:[11,30,25],n:400,z:3.6},2),true);assert.equal(sure(P,{...x,real:undefined},2),true,'締切後のオッズで比べる競輪は、今までと同じ');delete P.first.hits;assert.equal(sure(P,x,2),false,'前の版の変数のままでも効く');
  const W=funeWorld({seed:9,places:[2,12],people:120}),s=S();let day=0;for(const d of ['2026-12-20','2026-12-21']){for(const p of W.day(d))for(const r of p.races.slice(0,9)){const c=parseB(W.B(d),d).places.find(q=>q.code===p.code);s.now=()=>d+'T00:00:00Z';await s.yosou({day:d,venue:p.venue,race:c.races[r.no-1],techo:null});s.now=()=>d+'T14:00:00Z';s.kekka(d+'|'+p.venue+'|'+r.no,{state:'確定',k:r.k,pay:r.pay,finish:r.ord.map((b,i)=>({n:b.n,rank:i+1}))})}day++}
  s.now=()=>'2026-12-22T00:00:00Z';s.gaiin=()=>({causes:[]});s.state.loop.trials=[{kind:'policy',value:{...s.pol,ownAna:10},change:'穴とみなす境目',since:0,need:30,progress:0}];s.state.loop.scan={policy:{key:'x',n:36,step:'済み',rows:{a:{change:'x'}}}};s.zenWait=true;for(let i=0;i<6;i++)s.exploreOnce();assert.equal(s.state.loop.trials.length,0);assert.equal(s.state.loop.scan.policy,undefined);assert.equal(s.adoptions.length,0);assert.deepEqual(s.pol,S().pol);
});
test('腕試し：使っている案より、版の初めの買い方のほうが良ければ、すぐ戻す。物差しの線は、穴とみなす範囲ごとに測り直す。当たりは、見込みの回数でも見る',async t=>{
  const {hakari,monosashi,erabuAn}=await import('../fune/renshu.mjs'),{modoKako}=await import('../core/loop.mjs');
  // 来やすい側（10回に1回より来やすい組）だけ、払戻が見込みより安い世界：範囲を広げた線は、低く出る
  const r=rng(4),keys=['a','b','c','d','e'],D=Array.from({length:30},(_,d)=>({day:'d'+String(d).padStart(2,'0'),list:Array.from({length:50},()=>{const h=[.12,.13,.06,.05].map(x=>x*(.8+.4*r())),q=[1-h.reduce((a,b)=>a+b,0),...h],yen=[110,...h.map(x=>Math.round((60+40*r())/x))];const z=r();let i=0,c=0;while((c+=q[i])<z&&i<4)i++;return {q0:q,yen0:yen,lite:{keys,odds:keys.map(()=>1),q,yen,free:true,result:{kind:'normal',k:keys[i],pay:Math.max(100,Math.round(yen[i]*(q[i]>.09?.6:1.1)))}}}})})),P=withPolicyDefaults({areAll:true,ownEdge:0}),H=hakari(D),a=H({...P,ownAna:12}),b=H({...P,ownAna:7});assert.equal(H({...P,ownAna:12}),a,'同じ範囲は、1回だけ測る');assert.deepEqual(b,monosashi(D,{...P,ownAna:7}));assert.ok(b.y<a.y-10,a.y+' '+b.y);
  const row=(id,o)=>({id,z:.5,first:1,second:1,hit:130,hope:130,mikomi:96,...o});assert.equal(erabuAn([row('a',{hope:80,mikomi:99}),row('b',{mikomi:97})],{M:{z:5},m0:94,hits:138,hope:130}).id,'b','見込みの当たりが1割より減る案は、使わない');
  // 通し：良くない案（1着から来やすい順に、点数だけを増やす）を使い始めている記録 → 腕試しで、版の初めに戻る
  const home=tmp(t),dir=path.join(home,'fune'),W=funeWorld({seed:65,places:[2,12,24]}),K=createKako(dir),back=(d,n)=>new Date(Date.parse(d)-n*864e5).toISOString().slice(0,10),DAYS=Array.from({length:14},(_,i)=>back('2026-12-28',14-i));for(const d of DAYS){K.put('B',d,W.B(d));K.put('K',d,W.K(d))}
  const log=[],A=createFune({home,now:()=>T0,days:3,log:x=>log.push(String(x)),ren:{warm:4,min:100,breath:async()=>{}}});await A.rec.study(DAYS);adoptEv(A.sys,{...A.sys.pol,ownUma:0,addBack:0,pickUma:false,pickMin:0,ownAdd:.001,ptsCap:9});const pol=A.sys.pol,x=await A.renshu();
  if(x.modosu){assert.deepEqual(A.sys.pol,S().pol);assert.ok(log.some(q=>/版の初めの買い方に戻した（過去の[\d,]+レースの腕試しで、100円あたりの見込みが \d+円→\d+円/.test(q)),log.join('\n'));const z=A.sys.state.loop.post[0];assert.deepEqual([z.done,z.ok,z.state,z.by],[true,false,'悪い','腕試し']);assert.equal(A.sys.adoptions.at(-1).change,'戻した：版の初めの買い方');assert.equal('value' in x.modosu,false);assert.notDeepEqual(x.now.pts,x.modosu.from.pts);assert.equal(A.sys.verify().ok,true);assert.equal(modoKako(A.sys,S().pol,{n:1,base:1,cand:1}),null,'もう戻っていれば、何もしない')}
  else assert.fail('戻らなかった：'+JSON.stringify([pol.ptsCap,x.now,x.mono]));
});
test('いま何をしているかの言葉：これから決めるレースがあれば「次の予想は」。開催の無い日・休み・調べる前・番組表が無い日も、「終わりました」とは言わない',()=>{
  const F=(o={})=>({cfg:{enabled:true},known:true,places:[{name:'試'}],nextFirst:null,...o}),row=(f,today={},on=true)=>({on,today:{n:0,hit:0,stake:0,back:0,left:0,...today},plan:yotei(f),next:null}),say=(f,t,on)=>zenIma(row(f,t,on)).replace(/\u200b/g,''),N={at:'2026-12-29T11:05:00Z',race:'試7R',left:5};
  assert.equal(say(F({nextFirst:N}),{n:2}),'次の予想は 20:05');assert.equal(say(F({nextFirst:{at:null,race:null,left:3}}),{n:2}),'このあとも予想します');assert.equal(say(F({nextFirst:N}),{n:2,left:1}),'次の予想は 20:05');assert.equal(say(F(),{n:2,left:1}),'結果待ち 1レース');
  assert.equal(say(F(),{n:2}),'今日は終わりました');assert.equal(say(F()),'今日は終わりました','7.0.0：全部のレースを予想するので「買うレースが無かった」日は無い');assert.equal(say(F({places:[],nextDay:'2027-01-05'})),'次の開催は 1月5日');assert.equal(say(F({places:[]})),'今日は開催なし');assert.equal(say(F({known:false,places:null})),'今日の開催を調べています');assert.equal(zenIma(row(F({known:false,places:null})),6).replace(/\u200b/g,''),'開催は朝に調べます');assert.equal(say(F({all:null})),'今日のレースを予想しています');assert.equal(say(F({all:null,places:undefined})),'今日のレースを予想しています');assert.equal(say(F({all:216}),{n:3}),'今日は終わりました');assert.equal(say(F({all:null,places:[]})),'今日は開催なし');assert.equal(say(F({places:undefined,noB:true})),'番組表を取れませんでした');
  assert.equal(say(F({pausedUntil:'2026-12-29T12:00:00Z'}),{n:2}),'21:00まで休み');assert.equal(say(F({study:{got:1}})),'過去の成績を学んでいます');assert.equal(say(F({nextFirst:N}),{},false),'自動取得は切');
  // 競輪の取得の様子は、少し形がちがう：全部中止の日・まだ一覧が無い朝
  const K=o=>({cfg:{enabled:true},today:{races:12},nextFirst:null,off:null,...o});assert.equal(say(K(),{n:4}),'今日は終わりました');assert.equal(say(K({off:{all:true}})),'今日は開催なし');assert.equal(say(K({off:{all:false}}),{n:1}),'今日は終わりました');assert.equal(say(K({today:{races:0}})),'今日の開催を調べています');assert.equal(yotei(null),null);assert.ok(OWARI.test('今日は終わりました'));
});
