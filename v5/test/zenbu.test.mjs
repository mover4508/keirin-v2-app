// 予想の作り方を、過去の全レースで比べる（6.57.0、fune/zenbu.mjs・core/loop.mjs）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {funeWorld} from './fune-world.mjs';
import {createFune} from '../fune/index.mjs';
import {createKako,FUNE_X} from '../fune/manabi.mjs';
import {createZenbu} from '../fune/zenbu.mjs';
import {parseB} from '../fune/yomi.mjs';
import {ITEMS,table,FuneStat,manabu,yure,trio,SWAY,LANE6} from '../fune/enjin.mjs';
import {Techo} from '../fune/techo.mjs';
import {back} from '../fune/toru.mjs';
import {roundSteps,tryModel,takeNext,dropNext,scanKey,loopStatus} from '../core/loop.mjs';
import {modelMoves} from '../core/moves.mjs';
import {withDefaults} from '../core/engines.mjs';
import {canonical} from '../core/sha256.mjs';
import {fits} from '../core/tane.mjs';
import {lossSteps} from '../core/brain.mjs';
const T0='2026-12-28T00:00:00Z',tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-zen-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},W=funeWorld({seed:77,places:[2,12,24],people:300}),DAYS=Array.from({length:16},(_,i)=>back('2026-12-28',16-i));
const fill=(dir,days)=>{const K=createKako(dir);for(const d of days){K.put('B',d,W.B(d));K.put('K',d,W.K(d))}return K};
const go=g=>{let x;while(!(x=g.next()).done);return x.value};
const bad=cfg=>withDefaults({...cfg,stat:{...cfg.stat,off:[...cfg.stat.off,ITEMS.indexOf('全国勝率'),ITEMS.indexOf('展示タイム')]}}); // わざと悪い作り方：効く材料を使わない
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
test('過去の全レース：先の結果を混ぜず、名前を持たず、数え始めの日より前は学ぶだけ。少なければ使わない',async t=>{
  const K=fill(tmp(t),DAYS),Z=await createZenbu({kako:K,days:DAYS,X:FUNE_X,warm:5});assert.ok(Z.n>300&&Z.n<Z.races.length);assert.equal(Z.from,DAYS[5]);assert.equal(Z.until,DAYS.at(-1));assert.ok(!/"name"|"code"/.test(JSON.stringify(Z.races)));assert.ok(Z.races.every((r,i)=>!i||r.date>=Z.races[i-1].date));
  assert.equal(await createZenbu({kako:K,days:DAYS.slice(0,7),X:FUNE_X,warm:5}),null);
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
  for(let i=0;i<4&&!L.next;i++)go(roundSteps(A.sys));assert.ok(L.next);assert.match(L.next.change,/展示タイム/);assert.match(loopStatus(A.sys).join(),/学び直してから使い始めます/);assert.equal(A.sys.cfg.stat.off.length,2,'まだ入れ替えない');go(roundSteps(A.sys));
  const frozen=JSON.stringify([...A.sys.races.values()].map(r=>[r.frozen,r.result])),until=A.sys.tane.until;clock='2026-12-29T01:00:00Z';const r1=await A.renshu();assert.ok(r1.loss.own<r0.loss.own-.01,r0.loss.own+' '+r1.loss.own);assert.equal(r1.mae.loss.own,r0.loss.own);assert.equal(r1.to,r0.to);
  assert.deepEqual(A.sys.cfg.stat.off,[ITEMS.indexOf('全国勝率')]);assert.ok(!A.sys.state.loop.next);assert.equal(fits(A.sys.tane,A.sys.brain),true);assert.equal(A.sys.tane.until,until);assert.equal(JSON.stringify([...A.sys.races.values()].map(r=>[r.frozen,r.result])),frozen);assert.equal(A.sys.verify().ok,true);const a=A.sys.state.loop.post.find(p=>p.kind==='model');assert.equal(a.until,until);assert.equal(A.sys.judgePost(a,true).state,'確かめ中');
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
