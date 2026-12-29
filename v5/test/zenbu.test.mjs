// 予想の作り方を、過去の全レースで比べる（6.57.0、fune/zenbu.mjs・core/loop.mjs）
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import './fune-mae.mjs'; // 1日の流れは、前の決め方（朝に12レースを決める）で確かめる
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {funeWorld} from './fune-world.mjs';
import {createFune} from '../fune/index.mjs';
import {createKako,FUNE_X} from '../fune/manabi.mjs';
import {createZenbu,Hako} from '../fune/zenbu.mjs';
import {parseB} from '../fune/yomi.mjs';
import {ITEMS,table,FuneStat,manabu,yure,trio,SWAY,LANE6} from '../fune/enjin.mjs';
import {Techo} from '../fune/techo.mjs';
import {back} from '../fune/toru.mjs';
import {roundSteps,tryModel,takeNext,dropNext,scanKey,loopStatus} from '../core/loop.mjs';
import {modelMoves,policyMoves} from '../core/moves.mjs';
import {decide,withPolicyDefaults} from '../core/policy.mjs';
import {FuneSystem,funeState} from '../fune/hontai.mjs';
import {withDefaults} from '../core/engines.mjs';
import {canonical} from '../core/sha256.mjs';
import {fits} from '../core/tane.mjs';
import {lossSteps,lossOf,sortRaces} from '../core/brain.mjs';
const T0='2026-12-28T00:00:00Z',tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-zen-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},W=funeWorld({seed:77,places:[2,12,24],people:300}),DAYS=Array.from({length:16},(_,i)=>back('2026-12-28',16-i));
const fill=(dir,days)=>{const K=createKako(dir);for(const d of days){K.put('B',d,W.B(d));K.put('K',d,W.K(d))}return K};
const go=g=>{let x;while(!(x=g.next()).done);return x.value};
const HOKA=['モーターの展示タイム','展示タイムと波'].map(x=>ITEMS.indexOf(x)),bad=cfg=>withDefaults({...cfg,stat:{...cfg.stat,off:[...new Set([...cfg.stat.off,ITEMS.indexOf('全国勝率'),ITEMS.indexOf('展示タイム'),...HOKA])]}}); // わざと悪い作り方：効く材料を使わない
test('学ぶ計算：速くしても、答えは定義どおり（傾きが0になる所へ近づき、確かさは増える）。同じ入力なら、いつも同じ',()=>{
  const X=[[1,.5],[0,-.2],[-.5,.3],[.2,1]].map(x=>Float64Array.from(x)),P=()=>[Float64Array.from([4,0]),Float64Array.from([0,4])],mu=new Float64Array(2),p1=P(),p2=P(),a=manabu(X,[0,3,1],mu,p1,[1,.8,.65]),b=manabu(X,[0,3,1],mu,p2,[1,.8,.65]);assert.deepEqual([...a],[...b]);assert.deepEqual(p1,p2);assert.deepEqual([...mu],[0,0]);assert.ok(p1[0][0]>4&&Math.abs(p1[0][1]-p1[1][0])<1e-12);
  // 傾き（確率の対数を足したもの−寄せる力）が、ほぼ0
  const f=w=>{let v=-(4*w[0]*w[0]+4*w[1]*w[1])/2;const left=new Set([0,1,2,3]);[0,3,1].forEach((y,t)=>{const g=[1,.8,.65][t],s=i=>g*(w[0]*X[i][0]+w[1]*X[i][1]);let z=0;for(const i of left)z+=Math.exp(s(i));v+=s(y)-Math.log(z);left.delete(y)});return v},h=1e-5;for(const j of [0,1]){const u=[...a],d=[...a];u[j]+=h;d[j]-=h;assert.ok(Math.abs((f(u)-f(d))/(2*h))<2e-3)}
});
test('まとめて来るゆれ：足して1。0なら今までと同じ。1を外した外の艇の組が増える。ゆれのある世界では、使うほうが外れが小さい。前の版で学んだ数値にも効く',async t=>{
  const C=[];for(let a=1;a<=6;a++)for(let b=a+1;b<=6;b++)for(let c=b+1;c<=6;c++)C.push([a,b,c]);const at=new Map([1,2,3,4,5,6].map((n,i)=>[n,i])),s=[0,-1,-1.2,-1.4,-1.7,-2.2],i=k=>C.findIndex(c=>c.join('')===k);
  const a=trio(s,C,at,.8,.65),b=yure(s,LANE6,.5,C,at,.8,.65);assert.ok(Math.abs(b.reduce((x,y)=>x+y,0)-1)<1e-9);assert.deepEqual([...yure(s,LANE6,0,C,at,.8,.65)],[...a]);assert.ok(b[i('456')]>1.5*a[i('456')]&&b[i('123')]>a[i('123')]&&b[i('134')]<a[i('134')]);
  const o=new FuneStat({lam:1});delete o.o.sway;assert.equal(o.sway,SWAY);assert.equal(new FuneStat({sway:0}).sway,0);const M=modelMoves(withDefaults({sport:'fune'})).filter(m=>/^stat\.sway/.test(m.id));assert.deepEqual(M.map(m=>m.value.stat.sway),[.65,.385,0]);
  // ゆれの大きい世界：確率の足し算も、学びも、ゆれ入りのほうが当たる
  const Y=funeWorld({seed:12,places:[2,5,12,24],people:300,yure:.8}),K=createKako(tmp(t));for(const d of DAYS){K.put('B',d,Y.B(d));K.put('K',d,Y.K(d))}const Z=await createZenbu({kako:K,days:DAYS,X:FUNE_X,warm:5}),loss=sway=>{const c=withDefaults({sport:'fune',use:[31]});c.stat.sway=sway;const L=go(lossSteps(Z.races,c)).filter(x=>x.id.slice(0,10)>=Z.from);return L.reduce((q,x)=>q+x.raw,0)/L.length};assert.ok(loss(.8)<loss(0)-.005,loss(0)+' '+loss(.8));
});
test('材料：準優勝戦と優勝戦の1枠・レースの番号・1コースで勝つ割合・すぐ内の艇より早いスタート。手帳は、枠番ではなくコースで数える',()=>{
  const R=[1,2,3,4,5,6].map(n=>({n,cls:'A1',win:5,d:{st:.16-(n===3?.03:0),w1:n===1?.75:.55}})),at=(X,n,k)=>X[n-1][ITEMS.indexOf(k)],X=table({riders:R,title:'準優勝戦',round:12});
  assert.deepEqual([1,2].map(n=>at(X,n,'準優勝戦と優勝戦の1枠')),[1,0]);assert.equal(at(X,1,'1枠と、レースの番号'),1);assert.ok(Math.abs(at(X,1,'1コースで勝つ割合')-1)<1e-9&&at(X,2,'1コースで勝つ割合')===0);assert.ok(Math.abs(at(X,3,'すぐ内の艇より早いスタート')-.99)<1e-9&&at(X,4,'すぐ内の艇より早いスタート')<0&&at(X,1,'すぐ内の艇より早いスタート')===0);
  assert.equal(at(table({riders:R,title:'予選',round:1}),1,'準優勝戦と優勝戦の1枠'),0);
  const T=new Techo(),day=(d,b)=>T.add({day:d,places:[{venue:'桐生',races:[{boats:b}]}]}),boats=c=>[1,2,3,4,5,6].map(n=>({n,code:'100'+n,rank:n===2?1:n===1?2:n+0,course:c[n-1],st:.15}));day('2026-12-01',boats([2,1,3,4,5,6]));day('2026-12-02',boats([2,1,3,4,5,6]));
  assert.ok(T.of('1002',2).w1>.55,'2枠でも、1コースから勝った数に入る');assert.ok(T.of('1002',2,1).c3>T.of('1009',2,1).c3);assert.equal(T.of('1001',1).w1,undefined,'1コースを走っていなければ、出さない');
});
test('手帳（6.61.0）：相手の強さ・今節のレースのタイム・モーターの展示タイム。番組表が無い日・タイムの無い艇・8日より前・ほかの場は数えない。前の版の手帳も読める',()=>{
  const card=(d,win,mo)=>({day:d,places:[{code:1,venue:'桐生',races:[{no:1,riders:[1,2,3,4,5,6].map(n=>({n,code:'100'+n,win:win[n-1],mo:mo[n-1]}))}]}]}),K=(d,{t=[1,2,3,4,5,6].map(n=>105+n),ex=[6.8,6.8,6.8,6.8,6.8,6.8],venue='桐生'}={})=>({day:d,places:[{code:1,venue,races:[{no:1,boats:[1,2,3,4,5,6].map(n=>({n,code:'100'+n,rank:n,course:n,st:.15,ex:ex[n-1],t:t[n-1]}))}]}]}),win=[5,7,7,7,7,7],mo=[11,12,13,14,15,16],at=(T,c,o={})=>T.of(c,1,1,{venue:'桐生',day:'2026-12-09',mo:11,...o});
  const T=new Techo();T.add(K('2026-12-01'),card('2026-12-01',win,mo));assert.equal(at(T,'1001').op,undefined,'2走までは出さない');T.add(K('2026-12-02'),card('2026-12-02',win,mo));T.add(K('2026-12-03'),card('2026-12-03',win,mo));
  // 相手の強さ：自分のほかの5人の勝率の平均 −5.2 を、4走分だけ0に寄せる
  assert.ok(Math.abs(at(T,'1001').op-3*(7-5.2)/7)<.002);assert.ok(Math.abs(at(T,'1002').op-3*((5+7*4)/5-5.2)/7)<.002);
  // タイム：同じ場の8日以内だけ。見込みより速ければ＋
  const F=new Techo();for(const d of ['2026-12-01','2026-12-02'])F.add(K(d,{t:[107,108,109,103,111,112]}),card(d,[6,6,6,6,6,6],mo));assert.ok(at(F,'1004').ts>1&&at(F,'1003').ts<0,at(F,'1004').ts+' '+at(F,'1003').ts);assert.equal(at(F,'1004',{day:'2026-12-20'}).ts,undefined,'8日より前');assert.equal(at(F,'1004',{venue:'戸田'}).ts,undefined,'ほかの場');
  const G=new Techo();G.add(K('2026-12-01',{t:[107,108,109,null,null,null]}),card('2026-12-01',win,mo));assert.equal(at(G,'1001').ts,undefined,'タイムが3艇だけなら使わない');const N=new Techo();for(const d of ['2026-12-01','2026-12-02','2026-12-03'])N.add(K(d));assert.deepEqual([at(N,'1001').op,at(N,'1001').mx],[undefined,undefined],'番組表が無い日');
  // モーター：いつも並の人が、そのモーターで速い展示を出したら＋。その日の前の走りの「いつも」とくらべる
  const M=new Techo();for(let i=1;i<=5;i++)M.add(K('2026-12-0'+i),card('2026-12-0'+i,win,mo));M.add(K('2026-12-06',{ex:[6.7,6.8,6.8,6.8,6.8,6.8]}),card('2026-12-06',win,[21,12,13,14,15,16]));assert.ok(at(M,'1003',{mo:21}).mx>.3&&at(M,'1003',{mo:12}).mx<=0,at(M,'1003',{mo:21}).mx+' '+at(M,'1003',{mo:12}).mx);assert.equal(at(M,'1003',{mo:99}).mx,undefined);
  const U=Techo.from(JSON.parse(JSON.stringify(M)));assert.deepEqual(at(U,'1002'),at(M,'1002'));assert.equal(U.add(K('2026-12-07'),card('2026-12-07',win,mo)),true);
  // 前の版の手帳（1走に5つ）
  const old=JSON.parse(JSON.stringify(M));old.who=old.who.map(([c,a])=>[c,a.filter((_,i)=>i%9<5)]);for(const k of ['w','vs','reg','mo'])delete old[k];const O=Techo.from(old),a=at(O,'1001'),b=at(M,'1001');assert.deepEqual([a.n,a.st,a.c3,a.up,a.form,a.w1],[b.n,b.st,b.c3,b.up,b.form,b.w1]);assert.equal(a.op,undefined);assert.equal(O.add(K('2026-12-07'),card('2026-12-07',win,mo)),true);
});
test('材料（6.61.0）：女子で男女いっしょのレース・モーターの展示タイムなど。分からない値は0。1コースの残りにくさは、2着・3着にだけ効く',()=>{
  const R=(o={})=>[1,2,3,4,5,6].map(n=>({n,cls:'A1',win:5,w:n===2?46:n===3?49:53,ex:6.8-.01*n,d:{st:.15,c3:n===6?.6:.4,...(n===4?{mx:.6,ts:.9,op:.3}:n===5?{op:-.3}:{})},...o})),at=(X,n,k)=>X[n-1][ITEMS.indexOf(k)],X=table({riders:R(),round:1,weather:{wind:3,wave:9}});
  assert.deepEqual([1,2,3].map(n=>at(X,n,'女子で、男女いっしょのレース')),[0,1,.5]);assert.ok(table({riders:R({w:47}),round:1}).every(x=>x[ITEMS.indexOf('女子で、男女いっしょのレース')]===0),'女子どうしなら0');
  assert.ok(Math.abs(at(X,4,'モーターの展示タイム')-.5)<1e-9&&Math.abs(at(X,4,'今節のレースのタイム')-.75)<1e-9);assert.deepEqual([4,5,1].map(n=>+at(X,n,'これまでの相手の強さ').toFixed(3)),[.3,-.3,0]);assert.ok(at(X,6,'6枠と、同じ枠での成績')>0&&at(X,1,'6枠と、同じ枠での成績')===0);assert.deepEqual([6,1].map(n=>at(X,n,'6枠と波')),[2,0]);assert.ok(Math.abs(at(X,6,'展示タイムと波')-2*at(X,6,'展示タイム'))<1e-9);
  const Y=table({riders:R().map(({d,w,...b})=>({...b,d:null})),round:1});assert.ok(Y.every(x=>['女子で、男女いっしょのレース','モーターの展示タイム','今節のレースのタイム','これまでの相手の強さ','6枠と、同じ枠での成績','展示タイムと波','6枠と波'].every(k=>x[ITEMS.indexOf(k)]===0)));
  // 残りにくさ：1着の確率は変えず、「1コースが2着か3着」だけを減らす
  const s=[1.5,.3,.2,0,-.4,-.8],C=[];for(let i=0;i<6;i++)for(let j=i+1;j<6;j++)for(let k=j+1;k<6;k++)C.push([i,j,k]);const ix=new Map([0,1,2,3,4,5].map(i=>[i,i])),a=trio(s,C,ix,.8,.7),b=trio(s,C,ix,.8,.7,[.55,0,0,0,0,0]),one=q=>C.reduce((t,c,i)=>t+(c.includes(0)?q[i]:0),0),win=Math.exp(1.5)/s.reduce((t,v)=>t+Math.exp(v),0);
  assert.ok(Math.abs(b.reduce((x,y)=>x+y,0)-1)<1e-9&&one(b)<one(a)-.02&&one(b)>win);assert.deepEqual([...trio(s,C,ix,.8,.7,null)],[...a]);
  const P=()=>[Float64Array.from([4])],X1=[[1],[0],[0],[0]].map(x=>Float64Array.from(x)),m0=manabu(X1,[1,0,2],new Float64Array(1),P(),[1,.8,.7]),m1=manabu(X1,[1,0,2],new Float64Array(1),P(),[1,.8,.7],null,0,[.55,0,0,0]);assert.ok(m1[0]>m0[0],'残りにくいはずなのに2着に来たら、強さをより高く見直す');
});
test('組の並べ方（6.61.0）：来る見込みに、払戻の見込みを少し混ぜる。0なら今までと同じ。来にくすぎる組は先に来ない。競輪・オートは0のまま',()=>{
  const keys=['a','b','c','d','e'],q=[.5,.08,.075,.07,.01],yen=[150,700,1500,900,90000],ctx={keys,odds:keys.map(()=>1),yen,free:true},go=o=>decide(ctx,q,'荒れ',withPolicyDefaults({areAll:true,ownEdge:0,...o})).tickets.map(t=>t.k);
  assert.deepEqual(go({}),['b','c','d']);assert.deepEqual(go({ownUma:.5}),['c','b','d']);assert.deepEqual(go({ownUma:1,ptsCap:2}),['c','d'],'60回に1回より来にくい組は、払戻が高くても先に来ない');assert.deepEqual(decide({...ctx,yen:null},q,'荒れ',withPolicyDefaults({areAll:true,ownUma:.5,ownEdge:0})).tickets.map(t=>t.k),['b','c','d'],'見込みがまだ無いとき');
  assert.equal(withPolicyDefaults({}).ownUma,0);assert.equal(new FuneSystem(funeState(T0),{now:()=>T0}).pol.ownUma,.75);const M=policyMoves({areAll:true,ownUma:.5}).filter(m=>/^ownUma/.test(m.id));assert.deepEqual(M.map(m=>m.value.ownUma),[.75,.25]);
});
test('過去の全レース：先の結果を混ぜず、名前を持たず、数え始めの日より前は学ぶだけ。少なければ使わない',async t=>{
  const K=fill(tmp(t),DAYS),Z=await createZenbu({kako:K,days:DAYS,X:FUNE_X,warm:5});assert.ok(Z.n>300&&Z.n<Z.races.length);assert.equal(Z.from,DAYS[5]);assert.equal(Z.until,DAYS.at(-1));assert.ok(!/"name"|"code"/.test(JSON.stringify(Z.races)));assert.ok(Z.races.dates.every((d,i)=>!i||d>=Z.races.dates[i-1]));
  assert.equal(await createZenbu({kako:K,days:DAYS.slice(0,7),X:FUNE_X,warm:5}),null);
});
test('過去の全レースの置き場所（6.63.0）：縮めて持ち、使う分だけほどく。中身も順番も同じで、予想の外れ具合は1つも変わらない',async t=>{
  const K=fill(tmp(t),DAYS),Z=await createZenbu({kako:K,days:DAYS,X:FUNE_X,warm:5}),R=Z.races,L=[...R];assert.ok(R instanceof Hako&&R.sorted&&R.length===L.length&&R.now.length===0);assert.deepEqual(sortRaces(L).map(r=>r.id),L.map(r=>r.id),'もう並んでいる');assert.deepEqual([...R],L,'何度でもほどける');
  assert.ok(R.box.reduce((a,b)=>a+b.length,0)<.4*Buffer.byteLength(JSON.stringify(L)),'縮んでいる');const on=L.filter(r=>r.date>=Z.from);assert.equal(on.length,Z.n);assert.equal(Z.mid,on[on.length>>1].date);assert.equal(R.filter(r=>r.date>=Z.from).length,Z.n);assert.ok(R.every(r=>r.result.k));assert.deepEqual(R.map(r=>r.id),L.map(r=>r.id));
  const c=withDefaults({sport:'fune'});assert.deepEqual(lossOf(R,c),lossOf(L,c));const h=new Hako(2);h.push({date:'a',id:1},{date:'a',id:2},{date:'b',id:3});assert.deepEqual([h.box.length,h.now.length,h.length,[...h].map(x=>x.id)],[1,1,3,[1,2,3]]);
});
test('まだ1レースも買っていない競技でも、過去の全レースがあれば、予想の作り方を探し続ける（6.65.0）。過去の日が増えたら、最後の日が同じでも、くらべるレースを用意し直す',async t=>{
  const home=tmp(t),dir=path.join(home,'fune');let clock=T0;fill(dir,DAYS);const ren={warm:5,min:100,breath:async()=>{}},A=createFune({home,now:()=>clock,days:3,ren});await A.rec.study(DAYS);assert.equal(A.sys.blank,true);assert.equal(go(roundSteps(A.sys)).rest,true,'用意ができるまでは待つ');assert.ok(!A.sys.state.loop.scan?.model);
  await A.renshu();const Z=await A.zenbu();assert.ok(Z.n>300);for(let i=0;i<3;i++)go(roundSteps(A.sys));const S=A.sys.state.loop.scan?.model;assert.ok(S&&S.n===Z.n&&Object.keys(S.rows).length>=1,JSON.stringify(S));assert.equal(A.sys.blank,true,'調べるだけなら、記録は増えない');
  // 見つけた作り方は、学び直してから入れ替える。買う前でも同じ
  A.sys.state.loop.next={value:withDefaults({...A.sys.cfg,stat:{...A.sys.cfg.stat,off:[ITEMS.indexOf('当地勝率')]}}),change:'試験：当地勝率を外す',at:clock,back:true,x:{n:Z.n,gain:.01}};clock=new Date(Date.parse(clock)+36e5).toISOString();await A.renshu();assert.ok(!A.sys.state.loop.next);assert.ok(A.sys.cfg.stat.off.includes(ITEMS.indexOf('当地勝率')));assert.equal(fits(A.sys.tane,A.sys.brain),true);assert.equal(A.sys.verify().ok,true);assert.ok(createFune({home,now:()=>clock,days:3,ren}).sys.cfg.stat.off.includes(ITEMS.indexOf('当地勝率')),'起動し直しても同じ');
  // 古い日が増えた（1年分など）
  const more=Array.from({length:8},(_,i)=>new Date(Date.parse(DAYS[0])-(8-i)*864e5).toISOString().slice(0,10));fill(dir,more);clock=new Date(Date.parse(clock)+13*36e5).toISOString();const r=await A.renshu();assert.equal(r.to,Z.until);assert.equal(r.k,DAYS.length+8);const Y=await A.zenbu();assert.ok(Y!==Z&&Y.n>Z.n&&Y.until===Z.until,Z.n+'→'+Y.n);assert.equal(await A.zenbu(),Y,'同じなら、作り直さない');
});
test('学習のループ：予想の案を過去の全レースで比べ、良い作り方を見つけたら、学び直してから入れ替える。悪い案は途中でやめ、良くならなければ使わず、記録は変わらない',async t=>{
  const home=tmp(t),dir=path.join(home,'fune');let clock=T0;fill(dir,DAYS);const ren={warm:5,min:100,breath:async()=>{}},A=createFune({home,now:()=>clock,days:3,ren});await A.rec.study(DAYS);
  // わざと悪い作り方から始める
  A.sys.append('adopt',{kind:'model',value:bad(A.sys.cfg),change:'試験：効く材料を使わない',evidence:{}});A.sys.rebuild();assert.equal(fits(A.sys.tane,A.sys.brain),false,'学んだ数値と合わない');
  const D='2026-12-28',P=parseB(W.B(D),D).places;for(const p of P)for(const no of [2,7])await A.rec.yosou({day:D,venue:p.venue,race:p.races[no-1]});clock='2026-12-29T00:00:00Z';const K=createKako(dir);K.put('B',D,W.B(D));K.put('K',D,W.K(D));await A.rec.seiseki((await import('../fune/yomi.mjs')).parseK(W.K(D),D));
  assert.equal(await A.zenbu(),null);assert.equal(A.sys.zenWait,true);assert.match(loopStatus(A.sys).join(),/過去のレースを用意しています/);{const k=scanKey(A.sys,'model');const e=go(roundSteps(A.sys));assert.ok(e.rest!==undefined||e.text);assert.ok(!A.sys.state.loop.scan?.model,'用意ができるまで、予想の案は調べない');assert.equal(scanKey(A.sys,'model'),k)}
  const r0=await A.renshu();assert.ok(r0.loss.own>0);assert.equal(fits(A.sys.tane,A.sys.brain),true,'合わないので、すぐ学び直した');const Z=await A.zenbu();assert.ok(Z&&A.sys.zen===Z);
  const L=A.sys.state.loop,M=modelMoves(A.sys.cfg,L.params?.width||{}),id='stat.off.'+ITEMS.indexOf('展示タイム'),m=M.find(x=>x.id===id),s=go(tryModel(A.sys,m.value));assert.equal(s.n,Z.n);assert.ok(s.z>2&&s.half.every(h=>h>0),'z '+s.z+' '+s.half);
  {const w=go(tryModel(A.sys,withDefaults({...A.sys.cfg,use:[34]})));assert.ok(w.z<-1.5&&w.n<=Z.n)}
  // 残りの案は「変わらない」として、この1つだけを調べさせる
  L.scan={model:{key:scanKey(A.sys,'model'),n:Z.n,step:'調べる',rows:Object.fromEntries(M.filter(x=>x.id!==id).map(x=>[x.id,{change:x.change,same:true,z:0,gain:0,mean:0,sd:0,n:Z.n,half:[0,0]}]))}};
  for(let i=0;i<4&&!L.next;i++)go(roundSteps(A.sys));assert.ok(L.next);assert.match(L.next.change,/展示タイム/);assert.match(loopStatus(A.sys).join(),/学び直してから使い始めます/);assert.equal(A.sys.cfg.stat.off.length,4,'まだ入れ替えない');go(roundSteps(A.sys));
  const frozen=JSON.stringify([...A.sys.races.values()].map(r=>[r.frozen,r.result])),until=A.sys.tane.until;clock='2026-12-29T01:00:00Z';const r1=await A.renshu();assert.ok(r1.loss.own<r0.loss.own-.01,r0.loss.own+' '+r1.loss.own);assert.equal(r1.mae.loss.own,r0.loss.own);assert.equal(r1.to,r0.to);
  assert.deepEqual(A.sys.cfg.stat.off,[ITEMS.indexOf('全国勝率'),...HOKA]);assert.ok(!A.sys.state.loop.next);assert.equal(fits(A.sys.tane,A.sys.brain),true);assert.equal(A.sys.tane.until,until);assert.equal(JSON.stringify([...A.sys.races.values()].map(r=>[r.frozen,r.result])),frozen);assert.equal(A.sys.verify().ok,true);const a=A.sys.state.loop.post.find(p=>p.kind==='model');assert.equal(a.until,until);assert.equal(A.sys.judgePost(a,true).state,'確かめ中');
  // 起動し直しても同じ
  const B=createFune({home,now:()=>clock,days:3,ren});assert.equal(canonical(B.sys.cfg),canonical(A.sys.cfg));assert.equal(fits(B.sys.tane,B.sys.brain),true);
  // 良くならない作り方は、通しで確かめて使わない。同じ作り方は、もう選ばない
  A.sys.state.loop.next={value:bad(A.sys.cfg),change:'試験：悪い作り方',at:clock,x:{n:500,gain:.01,z:4}};clock='2026-12-29T02:00:00Z';const cfg=canonical(A.sys.cfg);await A.renshu();assert.equal(canonical(A.sys.cfg),cfg);assert.ok(!A.sys.state.loop.next);assert.equal(A.sys.state.loop.ng.length,1);assert.match(A.sys.state.loop.log.at(-1).text,/使わない：.*良くならなかった/);
  // 使い始めたあとの日の全レースで悪ければ、前の値へ戻す
  A.sys.zen={...Z,races:Z.races.map(r=>r),from:Z.from};const good=structuredClone(A.sys.cfg);A.sys.append('adopt',{kind:'model',value:bad(A.sys.cfg),change:'試験：悪い作り方',evidence:{}});A.sys.rebuild();L.post=[{kind:'model',prev:good,value:structuredClone(A.sys.cfg),change:'試験：悪い作り方',since:A.sys.state.events.length,done:false,first:true,until:DAYS[6]}];
  for(let i=0;i<3&&!L.next;i++)go(roundSteps(A.sys));assert.ok(L.next?.back);assert.match(L.next.change,/^戻した/);takeNext(A.sys,Z.until);assert.equal(canonical(A.sys.cfg),canonical(good));assert.equal(dropNext(A.sys,''),null);
});
test('組の形のずれの直し（6.58.0）：初めは使わず、予想は変わらない。使うと、足して1のまま、ずれのある形が実際の数へ近づく。案として見張る',async t=>{
  const Y=funeWorld({seed:12,places:[2,5,12,24],people:300,yure:1}),K=createKako(tmp(t));for(const d of DAYS){K.put('B',d,Y.B(d));K.put('K',d,Y.K(d))}const Z=await createZenbu({kako:K,days:DAYS,X:FUNE_X,warm:5}),base=withDefaults({sport:'fune',use:[31],stat:{sway:0}}),S=c=>go(lossSteps(Z.races,c)).filter(x=>x.id.slice(0,10)>=Z.from),avg=L=>L.reduce((q,x)=>q+x.raw,0)/L.length,a=S(base);
  assert.deepEqual(S({...base,shapeK:0}),a);assert.ok(avg(S({...base,shapeK:40}))<avg(a)-.003);const M=modelMoves(base).filter(m=>/^shapeK/.test(m.id));assert.deepEqual(M.map(m=>m.value.shapeK),[40]);assert.equal(modelMoves(M[0].value).filter(m=>/^shapeK/.test(m.id)).length,3);
});
