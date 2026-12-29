// 6.67.0：競馬の「力の点」「番付」、前の走りとのつなぎ、前の年の成績と、まだ出ていなかった成績。データはすべて作り物（test/keiba-world.mjs）
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {keibaWorld} from './keiba-world.mjs';
import {keibaSite} from './keiba-site.mjs';
import * as Y from '../keiba/yomi.mjs';
import {KeibaTecho,chara} from '../keiba/techo.mjs';
import {Chikara} from '../keiba/chikara.mjs';
import {ITEMS,SOZAI,table} from '../keiba/enjin.mjs';
import {tsunagu} from '../keiba/nenkan.mjs';
import {createKeiba,KEIBA_X} from '../keiba/index.mjs';
import {createKako} from '../fune/manabi.mjs';
import {CFG} from '../keiba/toru.mjs';
const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-chikara-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const W=keibaWorld({seed:9,places:[6,9],from:'2026-08-01',to:'2027-01-05',horses:900}),dayK=(d,w=W)=>({day:d,places:w.by.get(d).map(m=>({code:m.code,venue:m.venue,kai:m.kai,nichi:m.nichi,races:m.races.map(r=>({...Y.parseResult(w.result(r)),no:r.no}))}))});
const corr=(A,B)=>{const n=A.length,a=A.reduce((x,y)=>x+y,0)/n,b=B.reduce((x,y)=>x+y,0)/n;let c=0,p=0,q=0;A.forEach((x,i)=>{c+=(x-a)*(B[i]-b);p+=(x-a)**2;q+=(B[i]-b)**2});return c/Math.sqrt(p*q)};
// 小さな1日：[[馬, 着差（秒）], …] を着順に。距離1000mなので、着差＝1000mあたりの秒
const mini=(day,L,o={})=>({day,places:[{code:6,venue:'中山',kai:1,nichi:1,races:L.map((B,i)=>({no:i+1,surf:'ダ',dist:1000,lvl:1,going:'良',...o,wins:[{k:'1-2-3',pay:500}],boats:B.map(([h,x],j)=>({n:j+1,h,jk:'j'+h,tk:'t'+h,rank:j+1,time:60+x,kg:55,bw:480,bd:0,age:4,sex:'牡',c:[j+1,j+1],note:null}))}))}]});
test('力の点：相手が強いほど、同じ着差でも点が高い。あとの成績で相手の強さが分かれば、走っていない馬の点も直る。着差は1.8秒まで。走ったことの無い馬は「無し」',()=>{
  const T=new KeibaTecho();for(let i=0;i<4;i++)T.add(mini('2026-01-0'+(i+1),[[['強',0],['中',.5],['弱',1.1]]]));const p=h=>T.ten(h,'ダ',1);assert.ok(p('強')>p('中')&&p('中')>p('弱'));assert.ok(p('強')-p('中')>.7&&p('強')-p('中')<.85,'差は、着差（0.5秒）と、勝ち馬が2着につけた差（0.3秒まで）');
  T.add(mini('2026-01-05',[[['新甲',0],['強',.3]],[['新乙',0],['弱',.3]]]));assert.ok(p('新甲')>p('新乙')+.4,'強い馬に勝ったほうが、点が高い');
  // 6.68.0：弱いと思っていた相手（弱）が、このあと強い馬に勝った。弱に勝っていた新乙の点も、走らないまま上がる
  {const t0=p('新乙');T.add(mini('2026-01-06',[[['弱',0],['強',.9],['中',1.4]]]));T.add(mini('2026-01-07',[[['弱',0],['強',.9],['中',1.4]]]));assert.ok(p('新乙')>t0+.1,p('新乙')+' '+t0)}
  assert.equal(p('知らない馬'),null);assert.equal(T.ten(null,'ダ',1),null);assert.equal(T.ten('強','障',1),null);assert.ok(T.ten('強','芝',1)!=null,'芝を走っていなければ、ダートの走りから見当をつける');
  const u=x=>{const U=new KeibaTecho();U.add(mini('2026-01-01',[[['甲',0],['乙',1.8],['丙',x]]]));return U.ten('丙','ダ',1)};assert.ok(Math.abs(u(1.8)-u(9))<.02,'大差で負けても、1.8秒ぶんまで');assert.ok(u(.8)>u(1.8));
  assert.deepEqual(JSON.parse(JSON.stringify(KeibaTecho.from(JSON.parse(JSON.stringify(T))))),JSON.parse(JSON.stringify(T)));const V=KeibaTecho.from(JSON.parse(JSON.stringify(T)));for(const x of [T,V])x.add(mini('2026-01-08',[[['中',0],['新甲',.4]]]));assert.ok(Math.abs(V.ten('中','ダ',1)-p('中'))<.01,'ファイルから読んでも、続きが同じ');
  const old=JSON.parse(JSON.stringify(T));for(const k of ['ck','el','jr','tr','cn'])delete old[k];assert.equal(KeibaTecho.from(old).ten('強','ダ',1),null,'前の版の手帳も読める');
});
test('力の計算：走りは日付の順に入る。同じ日の2つ目と、残す数より古いものは入れない。計算は何度くり返しても、ほとんど動かない',()=>{
  const C=new Chikara({keep:3}),r=(d,t=null)=>C.race('r'+d,{d,s:'ダ',c:0,t});for(const d of ['2026-01-05','2026-01-01','2026-01-09'])assert.equal(C.add('甲',r(d),0),true);assert.deepEqual(C.H.get('甲').map(x=>x[0].d),['2026-01-01','2026-01-05','2026-01-09']);
  assert.equal(C.add('甲',r('2026-01-05'),1),false,'同じ日は1つだけ');assert.equal(C.add('甲',r('2025-12-01'),0),false,'いっぱいのとき、もっと古いものは入れない');assert.equal(C.add('甲',r('2026-01-07'),0),true);assert.deepEqual(C.H.get('甲').map(x=>x[0].d),['2026-01-05','2026-01-07','2026-01-09']);assert.equal(C.add(null,r('2026-01-07'),0),false);assert.equal(C.add('乙',r('2026-01-07'),NaN),false);
  C.add('乙',r('2026-01-09'),.6);C.add('乙',r('2026-01-05'),.6);C.toku();const sa=()=>C.of('甲','ダ')-C.of('乙','ダ'),a=sa();C.toku();C.toku();assert.ok(Math.abs(sa()-a)<.05,'2頭の差は、くり返しても変わらない');assert.ok(a>.4);assert.equal(C.deki('甲')[0].d,'2026-01-09','新しい順');
  const D=Chikara.from(JSON.parse(JSON.stringify(C)),{keep:3});assert.ok(Math.abs(D.of('甲','ダ')-C.of('甲','ダ'))<.005);D.katazuke('2026-01-08');assert.deepEqual([D.R.size,D.H.get('甲').length,D.H.get('乙').length],[1,1,1]);D.katazuke('2027-01-01');assert.deepEqual([D.R.size,D.H.size],[0,0]);
});
test('力の点と番付は、作り物の世界の本当の強さを言い当てる。長く走っていない馬は、手帳から外す',()=>{
  const T=new KeibaTecho(),id=new Map(W.H.map(h=>[Y.umaOf(h.name),h]));for(const d of W.days.filter(d=>d<'2026-12-26'))T.add(dayK(d));
  const L=[...T.cn].filter(([k,e])=>e[0]>=5&&id.has(k)).map(([k])=>[k,id.get(k)]);assert.ok(L.length>200);const both=L.filter(([k])=>{const s=new Set(T.ck.H.get(k)?.map(x=>x[0].s));return s.size===2});
  const c1=corr(L.map(([k])=>T.ten(k,'ダ',1)),L.map(([,h])=>h.a-h.turf)),c2=corr(both.map(([k])=>T.ten(k,'芝',1)-T.ten(k,'ダ',1)),both.map(([,h])=>h.turf)),c3=corr(L.map(([k])=>T.el.get(k)[0]),L.map(([,h])=>h.a)),J=new Map(W.by.get('2026-12-26').flatMap(m=>m.races.flatMap(r=>r.run.map(x=>[Y.hashOf(x.j.name),x.j.s])))),j=[...J].filter(([k])=>T.jr.has(k)),c4=corr(j.map(([k])=>T.jr.get(k)),j.map(([,s])=>s));
  assert.ok(c1>.4&&c2>.25&&c3>.5&&c4>.5,[c1,c2,c3,c4].map(x=>x.toFixed(2)).join());
  const n=T.who.size;T.katazuke('2028-06-01');assert.equal(T.who.size+T.el.size+T.cn.size+T.ck.H.size+T.ck.R.size,0);assert.ok(n>300);
  const Z=new KeibaTecho();Z.add(mini('2025-01-04',[[['昔',0],['甲',.2]]]));for(let i=0;i<24;i++)Z.add(mini(new Date(Date.parse('2026-03-01')+i*864e5).toISOString().slice(0,10),[[['甲',0],['乙',.2]]]));assert.ok(!Z.who.has('昔')&&!Z.cn.has('昔')&&!Z.ck.H.has('昔')&&Z.who.has('甲'));
});
test('材料の表：新しい13の材料が入り、名前は1つずつ。手帳に無い馬は0。くせ探しの名前は消えていない',()=>{
  assert.equal(new Set(SOZAI).size,SOZAI.length);for(const n of ['力の点','クラスで直した着差','力のある馬での騎手の差','距離をのばす','前走から2週以内','番付','勝った数','走った数','騎手の腕','調教師の腕','前走の騎手との腕の差','同じ芝・ダートでの最高の走り','関西の馬'])assert.ok(ITEMS.includes(n),n);for(const n of ['遠征の馬','父の産駒の成績','ブリンカー','前走1着','走った数が少ない'])assert.ok(SOZAI.includes(n),n);
  const T=new KeibaTecho();T.add(mini('2026-01-01',[[['甲',0],['乙',.4],['丙',.8]]]));T.add(mini('2026-01-20',[[['甲',0],['乙',.4],['丙',.8]]]));const R={day:'2026-01-30',venue:'中山',surf:'ダ',dist:1200,lvl:1},d=(h,jk)=>chara(T.runs(h),R,{jk,tk:'t'+h,techo:T,kg:55,h}),a=d('甲','j甲'),b=d('乙','j甲'),z=chara([],R,{jk:'x',tk:'y',techo:T,h:'新'});
  assert.deepEqual([a.rc,a.wc,b.rc,b.wc,z.rc,z.wc,z.bn],[2,2,2,0,0,0,0]);assert.ok(a.pt>b.pt&&a.bn>b.bn&&a.ps>b.ps&&a.pa>b.pa);assert.equal(a.jx,0);assert.ok(b.jx>0,'前走より腕のある騎手に替わった');assert.equal(z.pt,undefined);
  const X=table({surf:'ダ',dist:1200,going:'良',riders:[{n:1,kg:55,d:a},{n:2,kg:55,d:b},{n:3,kg:55,d:z}]}),at=n=>ITEMS.indexOf(n);assert.ok(X[0][at('力の点')]>X[1][at('力の点')]);assert.equal(X[2][at('力の点')],0);assert.ok(X[0][at('距離をのばす')]===X[1][at('距離をのばす')]&&X[0][at('前走から2週以内')]>X[2][at('前走から2週以内')]);assert.ok(X.every(x=>x.length===ITEMS.length&&x.every(Number.isFinite)));
});
test('前の走りとつなぐ：馬の印の無い日を、公式の番号と、前走の馬体重などでつなぐ。候補が2頭いたら、つながない',async t=>{
  const K=createKako(tmp(t)),days=W.days.filter(d=>d<'2026-12-28'),web=days.slice(-10),nai=days.slice(-4),truth=new Map();
  for(const d of days){const k=dayK(d);for(const p of k.places)for(const r of p.races)for(const b of r.boats){truth.set(d+p.code+r.no+'|'+b.n,b.h);if(!web.includes(d))delete b.id;if(nai.includes(d))delete b.h}K.put('K',d,Y.packK(d,k.places))}
  const n=await tsunagu(K);let ok=0,ng=0,no=0,seen=0;for(const d of nai)for(const p of Y.readK(K.get('K',d),d).places)for(const r of p.races)for(const b of r.boats){const h=truth.get(d+p.code+r.no+'|'+b.n);if(b.h)b.h===h?ok++:ng++;else no++}assert.equal(ok+ng,n);assert.ok(ok>600&&ng<=ok*.03,[ok,ng,no].join());
  assert.equal(await tsunagu(K),0,'2回目は、することが無い');assert.ok(Y.readK(K.get('K',days[0]),days[0]).places[0].races[0].boats.every(b=>b.h));
  // 同じ調教師・性別・年齢・馬体重の馬が2頭いたら、決めつけない
  const Q=createKako(tmp(t)),row=(h,id,bw,bd)=>({n:1,h,...(id?{id}:{}),jk:'j',tk:'t',sex:'牡',age:4,kg:55,rank:1,time:60,c:[1],bw,bd,note:null}),day=(d,B)=>Q.put('K',d,Y.packK(d,[{code:6,venue:'中山',kai:1,nichi:1,races:[{no:1,surf:'ダ',dist:1000,lvl:1,boats:B.map((b,i)=>({...b,n:i+1}))}]}]));
  day('2026-01-01',[row('甲',null,480,0),row('乙',null,480,2),row('丙',null,500,0)]);day('2026-01-08',[row(undefined,'1',484,4),row(undefined,'2',498,-2),row(undefined,'3',470,null)]);assert.equal(await tsunagu(Q),1);assert.deepEqual(Y.readK(Q.get('K','2026-01-08'),'2026-01-08').places[0].races[0].boats.map(b=>b.h||null),[null,'丙',null]);seen++;assert.equal(seen,1);
});
test('前の年の成績も1回だけ足し、まだ出ていなかった成績は、出てから取る。学び直しは、つないだあとで',async t=>{
  const A0=keibaWorld({seed:3,places:[6],from:'2025-12-06',to:'2025-12-28',horses:1500}),W2=keibaWorld({seed:9,places:[6,9],from:'2026-11-07',to:'2027-01-05'}),M={...W2,days:[...A0.days,...W2.days],by:new Map([...A0.by,...W2.by])},home=tmp(t),S=keibaSite(M,{nen:true,at:'2026-12-28T10:00:00Z',osoi:20});
  const A=createKeiba({home,now:S.now,fetchImpl:S.f,sleep:async()=>{},settings:()=>({kiroku:true,leadLast:5}),ren:{warm:()=>4,min:100,breath:async()=>{}}}),go=async(n,s=30)=>{for(let i=0;i<n;i++){await A.tick();S.step(s)}},cnt=k=>S.seen.filter(x=>S.kind(x)===k).length,st=()=>A.T._st(),K=createKako(path.join(home,'keiba'));A.set(true);
  for(let i=0;i<260&&!A.sys.tane;i++)await go(1);assert.ok(A.sys.tane);for(let i=0;i<120&&!(st().Y?.two&&st().Y.done);i++)await go(1);
  const y=()=>A.summary().fetch.year,late=W2.days.filter(d=>d>='2026-12-08'&&d<'2026-12-28').length*2,old=A0.days.length;assert.equal(st().Y.two,'2025');assert.equal(cnt('year'),2);assert.ok(y().done);assert.equal(y().of,old+W2.days.filter(d=>d<'2026-12-28').length*2);assert.equal(K.list('K').filter(d=>d<'2026').length,old,'前の年の日も、学ぶ材料に入る');assert.equal(cnt('pdf'),y().of,'まだ出ていないものは、1回見るだけ '+late);assert.deepEqual(A.T.status().errors,[]);
  // 5日おきに、まだ出ていなかった分だけを見に行く。出ていれば取り、もう見に行かない
  const n0=cnt('pdf');await go(40);assert.equal(cnt('pdf'),n0,'すぐには、もう一度見に行かない');S.at('2027-01-02T12:00:00Z');await go(30);const n1=cnt('pdf');assert.ok(n1>n0&&n1-n0<=late+4,(n1-n0)+' '+late);assert.ok(y().done);S.at('2027-01-20T12:00:00Z');await go(30);const have=fs.readdirSync(path.join(home,'keiba','nenkan')).length;assert.ok(have>=old+W2.days.filter(d=>d<'2026-12-28').length*2,'出たものは取れた '+have);const n2=cnt('pdf');S.at('2027-01-27T12:00:00Z');await go(30);assert.equal(cnt('pdf'),n2,'そろったら、もう行かない');
  // 学び直し：印の無い日をつないでから始める
  const d=K.list('K').at(-1),k=Y.readK(K.get('K',d),d);for(const p of k.places)for(const r of p.races)for(const b of r.boats)delete b.h;K.put('K',d,Y.packK(d,k.places));st().tsunagi=null;const r=await A.renshu();assert.ok(r&&!r.few);assert.ok(st().tsunagi);assert.ok(Y.readK(K.get('K',d),d).places.some(p=>p.races.some(r=>r.boats.some(b=>b.h))));assert.equal(r.x,KEIBA_X.rev);assert.ok(CFG.keep>=760);
});
