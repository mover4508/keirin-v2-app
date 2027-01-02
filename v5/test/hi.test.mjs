// 7.0.0の1日の通し：5つの競技それぞれを、作り物のサイトで朝から夜まで動かす。全部のレースを、区分と方式を判別して予想し、結果と払戻で照合するところまで
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {keirinHi,autoHi,funeHi,keibaHi,chihouHi,tmp} from './hi.mjs';
import {funeWorld} from './fune-world.mjs';
import {mihari} from './ima.mjs';
import {System} from '../core/system.mjs';
import {sorotta,validSkip} from '../core/hou.mjs';
import {ataru,houOf,carsOf} from '../core/houshiki.mjs';
import {FuneSystem} from '../fune/hontai.mjs';
import {MODE} from '../core/policy.mjs';
System.guard=true; // 出来事の中身を書き換えようとしたら止まるようにする
// どの競技にも共通の確かめ。x：その競技の1日、n：その日のレースの数（予想できるもの）
function tashikameru(x,day,n,name){
  const s=x.sys,R=[...s.races.values()].filter(r=>r.date===day),S=x.summary();assert.equal(R.length,n,name+'：全部のレースを予想する');assert.deepEqual(R.filter(r=>r.result?.kind==='excluded'&&r.result.reason!=='中止・不成立').map(r=>r.id+' '+r.result.reason),[],name+'：中止のほかに、対象外になる結果は無い（7.0.0は、朝の予想だけのレースが全部「対象外」になっていた）');let hit=0,back=0,stake=0,mada=0,miokuri=0;
  for(const r of [...s.races.values()].filter(r=>r.date===day||r.result&&r.frozen?.hou)){const f=r.frozen,v=x.detail(r.id);assert.ok(sorotta(f),r.id+'：区分と方式の判別がそろっている');if(!s.sport&&validSkip(f)){assert.equal(f.tickets.length,0);assert.equal(v.stake,0);if(r.result?.kind==='normal')assert.equal(v.status,'見送り',r.id);miokuri++;continue}assert.ok(f.tickets.length>=1&&(!s.sport&&f.hou==='X'||f.tickets.length<=3),r.id);if(!s.sport)assert.ok(f.tickets.every((t,i)=>t.q>=s.pol.houMin-1e-4||i===f.tickets.length-1&&t.band!=='穴'&&t.q>=s.pol.wakuMin*.3-1e-4),r.id+'：当たる見込みが下限に届く組だけ');assert.ok(Date.parse(r.at)<Date.parse(r.close||v.close),r.id+'：締切より前に決める');
    assert.ok(v.name&&v.kubun.P.length===3&&(s.sport?v.hantei.length>=4:v.hou==='X'&&v.hantei.length===1)&&v.ooda.区分の判別&&v.ooda.方式の判別,r.id+'：画面に出す中身');
    if(r.result?.kind!=='normal')continue;const O=[...r.result.finish].filter(q=>/^[123]$/.test(String(q.rank))).sort((a,b)=>a.rank-b.rank).map(q=>+q.n),pay=new Map([[r.result.k,r.result.pay],...(r.result.pays||[])]),fuku=x.sys.sport==='fune'?2:x.sys.sport&&(r.riders.length||r.n)>=8?3:2,win=f.tickets.filter(t=>ataru(t.k,O,fuku)),refund=f.tickets.filter(t=>!win.includes(t)&&carsOf(t.k).some(c=>r.result.refund?.includes(c)));
    if(v.status==='払戻待ち'){mada++;continue}assert.equal(v.status,win.length?'的中':'不的中',r.id);const b=win.reduce((a,t)=>a+pay.get(t.k),0)+100*refund.length;assert.equal(v.back,b,r.id+'：戻った額');hit+=win.length?1:0;back+=b;stake+=100*f.tickets.length}
  const A=S.hou.all;assert.deepEqual([A.hit,A.back,A.stake],[hit,back,stake],name+'：成績は、手で数えた値と同じ');assert.equal(S.hou.mada,mada);assert.equal(s.integrity.ok,true);assert.ok(s.kimari().every(r=>!r.bad.length),JSON.stringify(s.kimari().filter(r=>r.bad.length)));if(s.sport)assert.ok(!S.races.some(v=>/見送/.test(v.status)),'見送りは無い');else assert.equal(S.hou.skipped+S.hou.skipWaiting,miokuri);
  return {R,S,A};
}
const allPays=R=>R.filter(r=>r.result?.kind==='normal').every(r=>new Set((r.result.pays||[]).map(([k])=>houOf(k))).size>=4);
// 朝の予想が、画面に出せる形でそろっているか
function asaOk(x,ids,name){for(const id of ids){const r=x.sys.races.get(id),v=x.detail(id);assert.equal(r?.asa,true,id);assert.ok(sorotta(r.frozen),id);assert.ok(v.riders.length>=5&&v.riders.every(q=>q.name),name+'：朝の予想でも、選手の表を出せる '+id);assert.ok(v.why?.length||v.miokuri,name+'：選んだ理由 '+id);assert.equal(v.asa,true)}
  const S=x.summary(),P=S.pending.filter(v=>ids.includes(v.id));assert.equal(P.length,ids.length,name+'：「このあと」に、全部のレースが並ぶ');assert.ok(P.every(v=>v.hou&&v.name&&v.type&&(v.tickets.length||!x.sys.sport&&v.miokuri)&&v.stars>=1&&v.kubun.P.length===3))}
test('競輪の1日：朝に全部のレースを判別し、60分前と5分前に確かめ直す。サイトへ行く回数は増えない。結果のページから、全部の方式の払戻を読む。控えから戻しても、同じ答え',async t=>{
  const x=keirinHi(t,{fault:.02});await x.until('07:40');asaOk(x,x.races.filter(r=>Date.parse(r.close)-63*6e4>Date.parse(x.now())).map(r=>r.id),'競輪');const n0=x.seen.length;assert.ok(n0<=16+8,'朝に行くのは、一覧と、1レース1回の出走表だけ '+n0);
  for(let h=8;h<=17;h++){await x.until(h+':00');const t0=Date.parse(x.now()),mada=x.races.filter(r=>Date.parse(r.close)-6e4>t0&&(g=>!g||g.asa)(x.sys.races.get(r.id))).length;if(x.fetch().today.races)mihari({sys:x.sys,fetch:x.fetch},x.now(),mada)}await x.until('22:00');
  const {R}=tashikameru(x,'2026-12-23',16,'競輪');assert.ok(allPays(R));assert.ok(R.every(r=>!r.asa&&r.riders.length&&r.versions[0].asa),'朝に判別し、5分前に決め直す');
  // 記録の大きさ（7.2.0）：60分前の確かめは、変わったときだけ小さく残す。選手の一覧は1レースに1回だけ
  {const E=x.sys.state.events,n=t=>E.filter(e=>e.type===t);assert.equal(n('update').length,16);assert.ok(n('asa').filter(e=>e.data.again).length<=16);assert.ok(Object.values(x.f._state().races).every(q=>q.asaAt&&q.predAt&&q.updAt),'朝・60分前・5分前');assert.ok(E.every(e=>!e.data.result?.closing&&!e.data.result?.moto),'終わったレースのオッズは、どの形でも残さない（7.11.0）');assert.ok(R.every(r=>r.shumoku==='予選'),'種目を、見出しから読んで残す（7.12.0。通信は増えない）');const per=JSON.stringify(E).length/16;assert.ok(per<12000,'1レースの記録 '+Math.round(per)+'文字')}
  assert.ok(x.seen.length<=8*16,'通信 '+x.seen.length);assert.equal(x.sys.state.events.filter(e=>e.type==='predict').length,0);assert.ok(x.sys.state.events.filter(e=>e.type==='asa'&&!e.data.again).length<=4,'まとめて残す');
  const J=JSON.parse(JSON.stringify(x.sys.exportJSON())),y=System.restore(J,{now:x.now});assert.equal(y.integrity.ok,true);for(const r of R)assert.deepEqual(y.brain.derived.get(r.id).decision,x.sys.brain.derived.get(r.id).decision,r.id);assert.deepEqual(y.summary().hou.all,x.summary().hou.all);const comp=x.summary().hou.pointCompare;assert.equal(comp.n+comp.skipped,R.length);assert.ok(comp.plans.every(q=>q.n===comp.n));assert.equal(comp.miokuri.n,comp.skipped);assert.deepEqual(y.summary().hou.pointCompare,comp);
});
test('オートの1日：朝に全部のレースの見立てを記録し、試走を見て決め直す。単勝・複勝もふくめて照合する',async t=>{
  const x=autoHi(t,{races:8});await x.until('09:20');{const L=[...x.sys.races.values()];assert.equal(L.length,16);const A=L.filter(r=>r.asa);assert.ok(A.length>=14,'まだ試走の前のレース '+A.length);asaOk(x,A.map(r=>r.id),'オート')}assert.deepEqual(x.summary().osusume.filter(q=>q.hou),[],'同じレースを、2つ並べない');
  await x.until('22:00');const {R,S}=tashikameru(x,'2026-12-25',16,'オート');assert.ok(allPays(R));assert.ok(R.every(r=>r.riders.every(q=>q.trial>0)&&r.versions[0].asa),'試走を見てから決める');assert.equal(S.osusume.filter(q=>q.hou).length,0);assert.ok(new Set(R.map(r=>r.frozen.hou)).size>=1);assert.ok(x.fetch().count.n<=400);
});
test('朝の予想のあと、スマホが止まっていた日：決め直せなかったレースは、朝の予想で数える。結果は「対象外」にならない（競輪・オート）',async t=>{
  for(const [name,x,n,day] of [['競輪',keirinHi(t),16,'2026-12-23'],['オート',autoHi(t,{races:8}),16,'2026-12-25']]){
    await x.until('09:20');const asa=[...x.sys.races.values()].filter(r=>r.asa).map(r=>r.id);assert.ok(asa.length>=12,name+' '+asa.length);x.tobu('20:00');await x.until('21:30');
    const R=asa.map(id=>x.sys.races.get(id));assert.ok(R.every(r=>r.asa&&r.result?.kind==='normal'),name+'：'+JSON.stringify(R.filter(r=>r.result?.kind!=='normal').map(r=>[r.id,r.result?.kind,r.result?.reason])));assert.ok(R.every(r=>r.result.pays?.length>=4),name+'：いろいろな方式の払戻');
    const V=R.map(r=>x.detail(r.id));assert.ok(V.every(v=>['的中','不的中',...(x.sys.sport?[]:['見送り'])].includes(v.status)));if(x.sys.sport)assert.ok(V.some(v=>v.status==='的中'));{const H=x.summary().hou;assert.equal(H.all.n+(H.skipped||0),[...x.sys.races.values()].filter(r=>r.result?.kind==='normal').length)}assert.equal(x.sys.integrity.ok,true);
    const y=x.sys.constructor.restore(JSON.parse(JSON.stringify(x.sys.exportJSON())),{now:x.now});assert.deepEqual(y.summary().hou.all,x.summary().hou.all,name+'：控えから戻しても同じ')}
});
test('競艇の1日：朝に全国の全レースを判別して1つの出来事に残し、締切前に確かめ直す。確かめ直すのは54レースまで。残りは朝の予想のまま、結果は空いた通信か、あすの朝のファイルで入る',async t=>{
  const x=await funeHi(t,{places:[1,2,3,12,18,24],people:430,cast:()=>403});await x.until('08:50');
  const day='2026-12-29',E=x.sys.state.events.filter(e=>e.type==='asa'&&e.data.races[0].id.startsWith(day)),R0=[...x.sys.races.values()].filter(r=>r.date===day);assert.equal(E.length,1);assert.equal(R0.length,72);assert.ok(R0.every(r=>r.asa&&r.riders.length===0&&sorotta(r.frozen)),'朝の予想は、判別だけを残す');assert.ok(JSON.stringify(E[0]).length/72<1500,'1レース '+Math.round(JSON.stringify(E[0]).length/72)+'文字');
  const F=x.fetch();assert.equal(F.asa.length,18);assert.equal(x.detail(R0[0].id).riders.length,6,'選手の表は、手元の番組表から作る');assert.equal(x.summary().pending.length,72);
  await x.until('23:00');const L=[...x.sys.races.values()].filter(r=>r.date===day);assert.equal(L.filter(r=>r.asa).length,18);assert.equal(L.filter(r=>!r.asa&&r.riders.every(q=>q.ex>0)).length,54,'展示タイムを見て、確かめ直した');assert.ok(x.A.T.status().count<=300);
  await x.until('09:00',30,'2026-12-30');const {R}=tashikameru(x,day,72,'競艇');assert.ok(R.every(r=>r.result),'あすの朝には、全部の結果がそろう');assert.ok(allPays(R));
  // 保存して起動し直しても、同じ記録と答え
  x.A.save();const y=(await import('../fune/index.mjs')).createFune({home:x.home,now:x.now,fetchImpl:async()=>{throw Error('行かない')},days:8});assert.deepEqual(y.sys.summary().hou.all,x.sys.summary().hou.all);assert.equal(y.sys.state.events.length,x.sys.state.events.length);
});
test('中央競馬の1日：朝に全部のレースを判別し、締切前に馬体重を見て確かめ直す。新馬戦も見送らない',async t=>{
  const x=await keibaHi(t);await x.until('17:40');const n=x.W.by.get(x.day).reduce((a,m)=>a+m.races.length,0),{R}=tashikameru(x,x.day,n,'中央競馬');assert.ok(allPays(R));assert.ok(R.every(r=>r.riders.length>=8&&r.riders.every(q=>q.bw>0)),'馬体重を見てから決める');assert.ok(R.some(r=>/新馬/.test(r.title||'')),'新馬戦');assert.ok(x.fetch().count.n<=400);
});
test('地方競馬の1日：1分に1ページの決まりを守りながら、全部のレースを予想し、払戻まで照合する',async t=>{
  const x=await chihouHi(t);await x.until('22:30');const n=x.W.by.get(x.day).reduce((a,m)=>a+m.races.length,0),{R}=tashikameru(x,x.day,n,'地方競馬');assert.ok(allPays(R));const T=x.seen.map(q=>Date.parse(q.at));assert.ok(T.every((v,i)=>!i||v-T[i-1]>=6e4),'60秒より短い間隔で取りに行かない');assert.ok(x.fetch().count.n<=300);
});
test('替わった日：前の買い方で予想してあった今日のレースも、締切がまだなら、新しい判別で決め直す。締め切ったレースと、前の記録はそのまま',async t=>{
  const W=funeWorld({seed:21,places:[2,12],people:120,shiki:true}),home=tmp(t);MODE.hou=false;let x;try{x=await funeHi(t,{W,home});await x.until('09:00');
    // 前の版が、朝に選んで予想してあったレース（午前と午後）。そのあと、11時20分に版が替わった
    const {parseB}=await import('../fune/yomi.mjs'),C=parseB(W.B(x.day),x.day);for(const p of C.places)for(const no of [1,2,9])await x.sys.yosou({day:x.day,venue:p.venue,race:p.races[no-1],techo:null});x.A.T._st().picked=x.day;x.A.T.set(true);x.S.at(x.day+'T02:20:00Z');x.A.save();x.A.stop()}finally{MODE.hou=true}
  const old=[...x.sys.races.values()].filter(r=>r.date===x.day),n0=x.sys.state.events.length;assert.ok(old.length>0&&old.every(r=>!r.frozen.hou),'前の買い方の予想がある '+old.length);const at0=x.now();
  const {createFune}=await import('../fune/index.mjs'),A=createFune({home,now:x.S.now,fetchImpl:x.S.f,sleep:async()=>{},days:8,settings:()=>({kiroku:true,leadLast:5}),ren:{breath:async()=>{}}});assert.equal(A.sys.hou,true);for(let i=0;i<60;i++){await A.tick();x.S.step(30)}
  const all=W.day(x.day).flatMap(p=>p.races.map(r=>({id:x.day+'|'+p.venue+'|'+r.no,close:Date.parse(x.day+'T'+r.close+':00+09:00')}))),t0=Date.parse(x.S.now()),yet=all.filter(r=>r.close>t0),s=A.sys;assert.ok(yet.length>10);for(const r of yet)assert.ok(sorotta(s.races.get(r.id)?.frozen),r.id+'：新しい判別');
  assert.deepEqual(s.state.events.slice(0,n0).map(e=>e.hash),x.sys.state.events.map(e=>e.hash),'前の記録は、1文字も変えない');for(const r of old.filter(r=>Date.parse(r.close)<Date.parse(at0)))assert.ok(!s.races.get(r.id).frozen.hou,r.id+'：もう締め切ったレースは、そのまま');
  const S=A.summary();assert.equal(S.hou.all.n,S.races.filter(v=>v.hou&&['的中','不的中'].includes(v.status)).length);A.stop();void FuneSystem;void fs;void path;
});
test('朝の予想の決め直し（7.1.0）：学び直したあとと、新しい版になったあとに、まだ締切前のレースを判別し直す。変わったレースだけを残し、締切の近いレース・見直したレース・結果の出たレースは変えない',async t=>{
  const x=await funeHi(t,{places:[1,2,12],people:300,cast:()=>403});await x.until('09:40');const s=x.sys,day='2026-12-29',yet=()=>[...s.races.values()].filter(r=>r.date===day&&r.asa&&!r.result&&Date.parse(r.close)>Date.parse(x.now())+10*6e4),n0=s.state.events.length;
  assert.equal(x.A.naosuAsa(),0,'学びが同じなら、何も変わらない');assert.equal(s.state.events.length,n0);
  // 学び直して、見方が変わったことにする（単勝を選ばなくなった）
  const before=new Map([...s.races.values()].map(r=>[r.id,JSON.stringify([r.frozen.tickets,r.at])])),target=yet().filter(r=>r.frozen.hou==='T').map(r=>r.id);assert.ok(target.length>=3);s.pol={...s.pol,houOff:['T']};s.brain.pol=s.pol;
  const n=x.A.naosuAsa(),E=s.state.events.at(-1);assert.ok(n>=target.length);assert.equal(s.state.events.length,n0+1,'まとめて1つ');assert.equal(E.type,'asa');assert.equal(E.data.again,true);assert.equal(E.data.races.length,n);
  for(const id of target){const r=s.races.get(id);assert.ok(r.asa&&r.frozen.hou!=='T'&&sorotta(r.frozen)&&r.versions.length===1&&r.versions[0].frozen.hou==='T',id)}for(const [id,old] of before)if(!E.data.races.some(q=>q.id===id))assert.equal(JSON.stringify([s.races.get(id).frozen.tickets,s.races.get(id).at]),old,id);
  const y=s.constructor.restore(JSON.parse(JSON.stringify(s.exportJSON())),{now:x.now});assert.equal(y.integrity.ok,true);for(const id of target)assert.deepEqual(y.races.get(id).frozen,s.races.get(id).frozen,'控えから戻しても同じ');
});
test('7.0.0の誤りの直し（7.1.0）：朝の予想だけのレースの結果を「対象外」と書いてしまった記録を、公式の成績で読み直して、正しく数える。前の記録は消さない。中止のレースは変えない',async t=>{
  const x=await funeHi(t,{places:[2,12,24],people:300,cast:()=>403});await x.until('08:50');const s=x.sys,day='2026-12-29',asa=[...s.races.values()].filter(r=>r.date===day&&r.asa).map(r=>r.id),bad=asa.slice(0,5);assert.equal(bad.length,5);
  // 公式成績でも本当に中止のレースを用意する。旧版の欠損誤判定と区別。
  const cancelled=s.races.get(asa[5]);x.W.day(day).find(p=>p.venue===cancelled.venue).races.find(q=>q.no===cancelled.round).off=true;
  await x.until('09:00');for(const id of bad)s.append('result',{id,result:{at:x.now(),officialClose:s.races.get(id).close,finish:[],source:'ボートレース公式サイト',kind:'excluded',reason:'払戻を読み取れない',k:'1-2-3'}});s.append('result',{id:asa[5],result:{at:x.now(),officialClose:s.races.get(asa[5]).close,finish:[],source:'ボートレース公式サイト',kind:'excluded',reason:'中止・不成立'}});s.rebuild();x.A.save();
  assert.ok(bad.every(id=>x.detail(id).status==='払戻待ち'));await x.until('09:00',30,'2026-12-30');
  const F=s.state.events.filter(e=>e.type==='result-fix');assert.deepEqual(F.map(e=>e.data.id).sort(),[...bad].sort());for(const id of bad){const r=s.races.get(id),v=x.detail(id);assert.equal(r.result.kind,'normal',id);assert.ok(['的中','不的中'].includes(v.status));assert.ok(r.result.pays.length>=4)}
  assert.equal(s.races.get(asa[5]).result.reason,'中止・不成立');assert.equal(s.state.events.filter(e=>e.type==='result'&&bad.includes(e.data.id)).length,5,'前の記録は残る');assert.equal(s.integrity.ok,true);assert.ok(bad.every(id=>x.summary().races.some(v=>v.id===id&&v.status!=='対象外')));
  // 公式の成績が、もう手元にある日の分は、起動のときに直す
  const id=bad[0],{createFune}=await import('../fune/index.mjs');s.append('result-fix',{id,result:{...s.races.get(id).result,kind:'excluded',reason:'払戻を読み取れない',pays:undefined}});x.A.save();assert.equal(x.detail(id).status,'払戻待ち');
  const y=createFune({home:x.home,now:x.now,fetchImpl:async()=>{throw Error('行かない')},days:8});assert.equal(y.sys.races.get(id).result.kind,'normal');assert.equal(y.sys.state.events.at(-1).type,'result-fix');assert.equal(y.sys.integrity.ok,true);
});
test('替わった日のオート：前の版が朝にした下準備（形が違う）は、済んだことにせず、やり直す。替わったあと数分で、これからの全部のレースが「このあと」に並ぶ（利用者の指摘、12/30）',async t=>{
  const home=tmp(t),S={};MODE.hou=false;let a;try{a=autoHi(null,{races:8,home});await a.until('09:20')}finally{MODE.hou=true}
  const st=a.A.T._st();assert.ok(Object.values(st.races).filter(x=>x.pre&&!x.first).length>=12,'前の版の下準備がある');for(const x of Object.values(st.races))delete x.preV;assert.ok(!Object.values(st.races).some(x=>x.pre?.kubun));fs.writeFileSync(path.join(home,'auto','toru.json'),JSON.stringify(st));a.A.T.stop();
  const {createAuto}=await import('../auto/index.mjs'),A=createAuto({home,now:a.S.now,fetchImpl:a.S.f,sleep:async()=>{},notify:()=>{},settings:()=>({kiroku:true,leadLast:5})}),n0=A.sys.races.size;assert.ok(n0<=4);for(let i=0;i<10;i++){await A.T.tick();a.S.step(30)}void S;
  const now=Date.parse(a.S.now()),yet=Object.values(A.T._st().races).filter(x=>x.close&&Date.parse(x.close)>now+25*6e4).map(x=>x.id),P=A.summary().pending.filter(v=>v.hou).map(v=>v.id);assert.ok(yet.length>=11);for(const id of yet)assert.ok(P.includes(id),id);assert.ok([...A.sys.races.values()].filter(r=>r.asa).every(r=>sorotta(r.frozen)));
});
test('7.1.3：欠損・読めない払戻は待機、確定結果だけで旧対象外を追記訂正（朝以外も）',async t=>{
  const x=await funeHi(t,{places:[2,12,24],people:300,cast:()=>403});await x.until('08:50');const s=x.sys,day='2026-12-29';
  const {parseB,parseK,resultK}=await import('../fune/yomi.mjs'),K=parseK(x.W.K(day),day),card=parseB(x.W.B(day),day);
  const L=[...s.races.values()].filter(r=>r.date===day&&r.asa);assert.ok(L.length>=6);
  const A=L[0],B=L[1],C=L[2],D=L[3],E=L[4];
  await s.yosou({day,venue:B.venue,race:card.places.find(p=>p.venue===B.venue).races.find(q=>q.no===B.round),techo:null});assert.ok(!s.races.get(B.id).asa,'朝以外の予想');
  const get=r=>K.places.find(p=>p.venue===r.venue).races.find(k=>k.no===r.round);
  const {officialResultFor}=await import('../fune/index.mjs');assert.equal(officialResultFor({...K,places:[]},A,resultK).state,'待ち');assert.equal(officialResultFor({...K,day:'2026-12-28'},A,resultK).state,'待ち');assert.equal(officialResultFor(K,A,resultK).state,'確定');
  const valid=r=>resultK(get(r)),bad={...valid(A),k:'7-8-9',wins:undefined};
  assert.equal(resultK({...get(A),wins:[],void:false}).state,'待ち');
  assert.equal(resultK({...get(A),wins:[],void:true}).state,'中止');
  assert.equal(s.kekka(A.id,bad).state,'待ち');assert.ok(!s.races.get(A.id).result);
  assert.equal(s.kekkaAll([[A.id,bad],[B.id,{state:'待ち',finish:[]}]]),0);
  // A missing file row is not a cancellation. Verified result only then enters the journal.
  const event=(r,reason)=>s.append('result',{id:r.id,result:{at:x.now(),officialClose:r.close,finish:[],source:'ボートレース公式サイト',kind:'excluded',reason}});
  event(B,'中止・不成立');event(C,'払戻を読み取れない');event(D,'締切後の取込');event(E,'中止・不成立');s.rebuild();
  const old=s.state.events.map(e=>e.hash);assert.equal(s.kekka(C.id,bad).state,'待ち');assert.equal(s.kekka(E.id,{state:'中止',finish:[]}).state,'照合済み');assert.equal(s.tadasu([[B.id,{state:'待ち',finish:[]}],[C.id,bad],[D.id,valid(D)],[E.id,{state:'中止',finish:[]}]]),0);
  assert.equal(s.tadasu([[B.id,valid(B)],[B.id,valid(B)],[C.id,valid(C)]]),2);
  assert.deepEqual(s.state.events.slice(0,old.length).map(e=>e.hash),old);
  assert.equal(s.races.get(D.id).result.reason,'締切後の取込');assert.equal(s.races.get(E.id).result.reason,'中止・不成立');
  assert.equal(s.tadasu([[B.id,valid(B)]]),0);
  assert.equal(s.races.get(B.id).result.kind,'normal');assert.equal(s.races.get(C.id).result.kind,'normal');
  assert.ok(['的中','不的中','払戻待ち'].includes(s.view(s.races.get(B.id)).status));assert.equal(s.integrity.ok,true)
});
