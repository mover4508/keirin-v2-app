// うまみ（来る見込み×払戻の見込み）で買う組とレースを選ぶ・うまみの物差し・選手の期別成績を予想の材料にする（6.63.0）の試験。データはすべて作り物
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import './fune-mae.mjs'; // 1日の流れは、前の決め方（朝に12レースを決める）で確かめる
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {funeWorld} from './fune-world.mjs';
import {decide,withPolicyDefaults,policyDefaults} from '../core/policy.mjs';
import {policyMoves} from '../core/moves.mjs';
import {useKako} from '../core/loop.mjs';
import {monosashi,mikomi,erabuAn,erabuOf,byAre,byUma,play,tally,REN} from '../fune/renshu.mjs';
import {FuneSystem,funeState,toRace,studyRace} from '../fune/hontai.mjs';
import {createKako} from '../fune/manabi.mjs';
import {createFune} from '../fune/index.mjs';
import {parseFan,createFan,kiOf} from '../fune/kibetsu.mjs';
import {parseB,parseK,resultK} from '../fune/yomi.mjs';
import {textOf} from '../fune/lzh.mjs';
import {ITEMS,SOZAI,table,sozai} from '../fune/enjin.mjs';
import {KeibaSystem,keibaState} from '../keiba/hontai.mjs';
import {AutoSystem,autoState} from '../auto/hontai.mjs';
import {System,emptyState} from '../core/system.mjs';
import {rng} from '../core/explore.mjs';

const T0='2026-12-28T00:00:00Z',tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-uma-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},W=funeWorld({seed:63,places:[2,12,24]}),back=(d,n)=>new Date(Date.parse(d)-n*864e5).toISOString().slice(0,10),DAYS=Array.from({length:14},(_,i)=>back('2026-12-28',14-i));
const S=(now=T0)=>new FuneSystem(funeState(T0),{now:()=>now}),FAN=parseFan(textOf(W.fanZip()));

test('2点目からの条件：うまみが足りない組は足さない。1点目はいつも買う。払戻の見込みがまだ無いときと、ほかの競技は、今までと同じ',()=>{
  const keys=['a','b','c','d'],q=[.5,.08,.07,.06],yen=[150,1000,1300,1100],ctx={keys,odds:keys.map(()=>1),yen,free:true},go=(o,c=ctx)=>decide(c,q,'荒れ',withPolicyDefaults({areAll:true,ownEdge:0,...o}));
  assert.deepEqual(go({}).tickets.map(t=>t.k),['b','c','d']);assert.deepEqual(go({addBack:75}).tickets.map(t=>t.k),['b','c'],'うまみは b80円・c91円・d66円');assert.deepEqual(go({addBack:200}).tickets.map(t=>t.k),['b'],'見送らない');assert.deepEqual(go({addBack:200},{...ctx,yen:null}).tickets.map(t=>t.k),['b','c','d']);
  assert.ok(Math.abs(go({addBack:75}).uma-85.5)<1e-9,'買う組のうまみの平均');assert.equal(go({},{...ctx,yen:null}).uma,null);
  assert.deepEqual([policyDefaults.addBack,policyDefaults.pickUma],[0,false]);const own=s=>[s.pol.ownUma,s.pol.addBack,s.pol.pickUma];
  assert.deepEqual(own(S()),[.75,75,true]);assert.deepEqual(own(new KeibaSystem(keibaState(T0),{now:()=>T0})),[0,0,false]);assert.deepEqual(own(new AutoSystem(autoState(T0),{now:()=>T0})),[0,0,false]);assert.deepEqual(own(new System(emptyState(T0),{now:()=>T0})),[0,0,false]);
});
test('買うレースの選び方：うまみの大きい順か、競技ごとの元の順。腕試しも、本番と同じ選び方をする',()=>{
  const L=[{id:1,are:.9,p:.1,uma:60},{id:2,are:.5,p:.2,uma:90},{id:3,are:.7,p:.3,uma:80},{id:4,are:.8,p:.3,uma:null}],ids=x=>x.map(v=>v.id);
  assert.deepEqual(ids(byUma(L,3)),[2,3,1]);assert.deepEqual(ids(byAre(L,2)),[1,4]);const keiba={erabu:(l,n)=>l.slice(-n)};assert.equal(erabuOf({},withPolicyDefaults({})),byAre);assert.equal(erabuOf(keiba,withPolicyDefaults({})),keiba.erabu);assert.equal(erabuOf(keiba,withPolicyDefaults({pickUma:true})),byUma);
  const keys=['1-2-3','1-2-4'],race=(q,yen,k,pay)=>({q0:q,yen0:yen,lite:{keys,odds:[1,1],q,yen,free:true,result:{kind:'normal',k,pay}}}),D=[{day:'a',list:[race([.94,.06],[80,900],'1-2-4',900),race([.95,.05],[80,2000],'1-2-3',100)]}],pol=withPolicyDefaults({areAll:true,ownEdge:0});
  assert.equal(play(D,pol,{share:.5})[0].hit,true,'荒れそうな順なら1つ目');const u=play(D,{...pol,pickUma:true},{share:.5});assert.equal(u.length,1);assert.equal(u[0].hit,false,'うまみの大きい順なら2つ目');assert.equal(Math.round(tally(u).uma),100);
});
test('学習のループの案：うまみの条件と選び方も、変数として動かす。幅は学んだ値を使い、天井は無い。何百手進めても、おかしな値にならない',()=>{
  const id=(p,W)=>policyMoves(p,W).filter(m=>/^(addBack|pickUma)/.test(m.id)).map(m=>[m.id,m.value.addBack,m.value.pickUma]),P=S().pol;
  assert.deepEqual(id(P),[['addBack+',83,true],['addBack-',68,true],['addBack.0',0,true],['pickUma.false',75,false]]);assert.deepEqual(id(P,{addBack:2}).slice(0,2).map(x=>x[1]),[90,63]);assert.deepEqual(id({noOdds:true}),[['addBack.65',65,false],['addBack.75',75,false]],'競輪・オートは、レースの選び方を変えない');
  const r=rng(5);let p=P,top=0;for(let i=0;i<400;i++){const M=policyMoves(p);assert.equal(new Set(M.map(m=>m.id)).size,M.length);p=M[Math.floor(r()*M.length)].value;assert.ok(Number.isInteger(p.addBack)&&p.addBack>=0&&typeof p.pickUma==='boolean'&&p.ptsCap>=1);top=Math.max(top,p.addBack)}assert.ok(top>75);
  assert.ok(policyMoves(P).filter(m=>/^(addBack|pickUma)/.test(m.id)).every(m=>!/[a-zA-Z]/.test(m.change)));
  const V=S().varsList();assert.match(V.find(v=>v.name==='2点目からの条件').value,/うまみ（来る見込み×払戻の見込み）が75円以上/);assert.match(V.find(v=>v.name==='買うレース').value,/うまみ.*大きい順/);
});
// 払戻が、見込みどおりに付く世界（rel=1）と、見込みと関係なく付く世界（rel=0）
const sekai=(rel,seed=9,days=30,per=60)=>{const r=rng(seed),keys=['a','b','c','d','e'];return Array.from({length:days},(_,d)=>({day:'d'+String(d).padStart(2,'0'),list:Array.from({length:per},()=>{const yen=[120,...[0,0,0,0].map(()=>Math.round(500+1500*r()))],h=[.06,.07,.065,.055].map(x=>x*(.7+.6*r())),q=[1-h.reduce((a,b)=>a+b,0),...h],z=r();let i=0,c=0;while((c+=q[i])<z&&i<4)i++;
  return {q0:q,yen0:yen,lite:{keys,odds:keys.map(()=>1),q,yen,free:true,result:{kind:'normal',k:keys[i],pay:Math.round(i?(rel?yen[i]:1250)*(.9+.2*r()):120)}}}})}))};
test('うまみの物差し：払戻が見込みどおりなら、傾きは1に近く、はっきり出る。関係の無い世界では使わない。使うのは終わったレースの払戻だけ',()=>{
  const P=withPolicyDefaults({areAll:true,ownEdge:0}),A=monosashi(sekai(1),P),B=monosashi(sekai(0),P);assert.equal(A.n,1800);assert.ok(Math.abs(A.b-1)<.45&&A.z>=REN.z,JSON.stringify(A));assert.ok(Math.abs(B.b)<.6&&B.z<REN.z,JSON.stringify(B));
  assert.ok(Math.abs(mikomi(A,A.x)-A.y)<.11);assert.ok(mikomi(A,A.x+10)>mikomi(A,A.x)+4);assert.equal(mikomi(B,B.x),null);assert.equal(mikomi(null,80),null);assert.equal(mikomi(A,null),null);
  assert.equal(monosashi([{day:'a',list:[{lite:{keys:['a'],q:[.9],yen:null,result:{k:'a',pay:100}}}]}],P),null,'払戻の見込みがまだ無い');
  // うまみの大きい組だけを買う方が、本当に戻りが良い
  const D=sekai(1),t=o=>tally(play(D,withPolicyDefaults({areAll:true,ownEdge:0,...o})));assert.ok(t({ownUma:1,pickUma:true,addBack:80}).rate>t({}).rate);
});
test('使い始める案：本当の戻りではっきり良いものが先。無ければ、うまみの物差しで見込みが上がり、当たりが1割より減らず、本当の戻りも悪くないもの',()=>{
  const row=(id,o)=>({id,z:.5,first:1,second:1,hit:130,mikomi:96,...o}),M={z:5},go=(L,x={})=>erabuAn(L,{M,m0:94,hits:138,...x})?.id;
  assert.equal(go([row('a',{mikomi:96}),row('b',{mikomi:97}),row('c',{mikomi:99,hit:110}),row('d',{mikomi:99,z:-1.5}),row('e',{mikomi:94.9})]),'b');assert.equal(go([row('b',{mikomi:97}),row('s',{z:3.2,mikomi:90})]),'s');assert.equal(go([row('s',{z:3.2,second:-1,mikomi:90})]),undefined);
  assert.equal(go([row('b',{mikomi:97})],{m0:null}),undefined,'物差しがはっきりしていない競技では使わない');assert.equal(erabuAn([row('b',{mikomi:97})],{M,m0:94,hits:138}).uma,true);assert.equal(go([row('b',{mikomi:97,hit:15})],{hits:10}),undefined);
  // 使い始めたときの記録
  const s=S();s.append('tane',{id:'x',races:1});const v={...s.pol,ownUma:1},e=useKako(s,v,'試し',{n:5625,base:.938,cand:.952,z:5.57,uma:true});assert.match(e.text,/過去の5,625レースで、買う組のうまみから見込んだ戻り 93\.8％→95\.2％。.*差÷ばらつき5\.57で確かめてある。新しい結果で悪ければ戻す/);assert.equal(s.adoptions.at(-1).evidence.uma,true);assert.equal(s.pol.ownUma,1);
});
test('期別成績を材料にする：半年分の成績を、全員のそのコースの平均とくらべる。走った数が少なければ平均に寄せ、分からなければ0。名前・登録番号は残さない',t=>{
  const F={...FAN,id:'2610'},all=Object.keys(F.who),k=kiOf(F,W.P[4].code,1);assert.deepEqual(Object.keys(k),['c1','c3','out','st','rk','ab','up','f','w']);assert.ok(Object.values(k).every(v=>v===null||Number.isFinite(v)));assert.equal(kiOf(F,'9999',1),null);assert.equal(kiOf(F,W.P[4].code,7),null);assert.equal(kiOf(null,W.P[4].code,1),null);
  const m=f=>all.reduce((a,c)=>a+f(kiOf(F,c,2)),0)/all.length;assert.ok(Math.abs(m(x=>x.c3))<.12&&Math.abs(m(x=>x.st))<.05,'全員の平均は0に近い');
  const make=(n,r)=>{const a=[1,60,500,17,5000,5000];for(let c=0;c<6;c++)a.push(c?20:n,17,300,...(c?[2,3,3,4,4,4]:r),0);return a},G={who:{a:make(40,[30,5,3,1,1,0]),b:make(2,[2,0,0,0,0,0]),c:make(40,[10,5,5,8,6,6])}},g=c=>kiOf(G,c,1);assert.ok(g('a').c3>g('b').c3&&g('b').c3>g('c').c3,'2走だけの人は、平均に寄せる');assert.ok(g('a').c1>g('c').c1);assert.deepEqual([kiOf(G,'a',5).out,kiOf(G,'c',5).out],[0,0]);
  // レースへ付ける。期間が終わる前の日のレースには付けない（先のことを混ぜない）
  const D='2026-12-20',fan=createFan(tmp(t));fan.put(F);const C=parseB(W.B(D),D).places[0],K=parseK(W.K(D),D).places.find(p=>p.code===C.code),r=toRace({day:D,venue:C.venue,race:C.races[0],techo:null,fan,at:T0});assert.ok(r.riders.every(b=>b.k));assert.deepEqual(r.riders[2].k,kiOf(F,r.riders[2].code,3));
  assert.ok(toRace({day:'2026-10-31',venue:C.venue,race:C.races[0],techo:null,fan,at:T0}).riders.every(b=>!('k' in b)));assert.ok(toRace({day:D,venue:C.venue,race:C.races[0],techo:null,at:T0}).riders.every(b=>!('k' in b)));
  const s=studyRace({day:D,venue:C.venue,race:C.races[0],k:K.races[0],res:resultK(K.races[0]),techo:null,fan});if(s)assert.ok(s.riders.every(b=>b.k));
  const at=n=>ITEMS.indexOf(n),X=table(r),mean=r.riders.reduce((a,b)=>a+b.k.c3,0)/6;assert.ok(Math.abs(X[0][at('半年のコースの3着まで')]-(r.riders[0].k.c3-mean))<1e-9);assert.ok(X.some(x=>x[at('半年の外の3着まで')]!==0));assert.ok(table({...r,riders:r.riders.map(({k,...b})=>b)}).every(x=>x[at('半年のコースの3着まで')]===0&&x[at('半年の外の3着まで')]===0));
  const Q=sozai({race:r,X});assert.ok(Q.every(q=>q.length===SOZAI.length&&q.every(Number.isFinite)));assert.ok(Q.some(q=>q[SOZAI.indexOf('半年のコースの1着')]!==0));assert.ok(!/"name"/.test(JSON.stringify(r.riders.map(b=>b.k))));
});
test('期別成績が新しくなったら、すぐ学び直し、くらべる過去のレースも作り直す。同じものなら、しない。入力の見張りにも載る。材料の控えを送ったら、競輪の控えも送り直す',async t=>{
  const home=tmp(t),dir=path.join(home,'fune');let clock=T0,after=0;const K=createKako(dir);for(const d of DAYS){K.put('B',d,W.B(d));K.put('K',d,W.K(d))}const ren={warm:4,min:100,breath:async()=>{}},sent=[],mk=()=>createFune({home,now:()=>clock,days:3,ren,send:async n=>{sent.push(n);return {ok:true}},after:()=>{after++}}),A=mk();await A.rec.study(DAYS);
  const D='2026-12-28',C=parseB(W.B(D),D).places;for(const p of C)for(const no of [2,9])await A.rec.yosou({day:D,venue:p.venue,race:p.races[no-1]});const x=await A.renshu();assert.equal(x.fan,undefined);assert.ok(x.mono.n===x.n&&x.now.uma>0);const z=await A.zenbu();assert.equal(z.fan,null);assert.ok(A.sys.races.values().next().value.riders.every(b=>!b.k));
  clock='2026-12-28T07:00:00Z';assert.equal(await A.renshu(),null,'同じなら、しない');A.T.fan.put({id:'2610',...FAN});const y=await A.renshu();assert.equal(y.fan,'2610');assert.equal(A.sys.tane.until,DAYS.at(-1));const w=await A.zenbu();assert.equal(w.fan,'2610');assert.notEqual(w.key,z.key);assert.ok([...w.races].at(-1).riders.every(b=>b.k&&!b.name&&!b.code));clock='2026-12-28T14:00:00Z';assert.equal(await A.renshu(),null);
  // 起動し直しても、もう一度はしない。これからの予想には、期別成績が入る
  const B=mk();clock='2026-12-28T21:00:00Z';assert.equal(await B.renshu(),null);const E='2026-12-29',P=parseB(W.B(E),E),L=await B.rec.cards(E,P);assert.equal(L.length,36);assert.ok(L.every(v=>v.uma>0&&v.p>0&&v.are>0));const p=P.places[0];await B.rec.yosou({day:E,venue:p.venue,race:p.races[8]});const r=[...B.sys.races.values()].at(-1);assert.ok(r.riders.every(b=>b.k));assert.ok(r.frozen.uma>0&&r.frozen.addBack===75);assert.equal(B.sys.view(r).uma,r.frozen.uma);assert.match(r.frozen.ooda.意思決定,/うまみが100円あたり75円以上/);
  assert.equal(B.sys.verify().ok,true);clock='2026-12-29T14:00:00Z';const H=B.sys.inputHealth().list[0].rows.find(x=>x.name==='選手の期別成績');assert.equal(H.have,1);
  after=0;assert.ok(await B.zairyo(true));assert.equal(sent.at(-1),'keirin-v5_fune_zairyo.json');assert.equal(after,1);
  // 前の版の記録（条件なし）と、変えたことの確かめ
  const a=B.sys.state.loop.post.filter(q=>q.byVersion==='6.63.0');assert.equal(a.length,1);assert.deepEqual([a[0].prev.addBack,a[0].value.addBack],[0,75]);assert.equal(B.sys.judgePost(a[0],true).state,'確かめ中');
  assert.ok(!new AutoSystem(autoState(T0),{now:()=>T0}).state.loop.post?.some(q=>q.byVersion==='6.63.0'));
});
test('ドライブの受け口：「latest」は、競輪の記録が届いたときだけ置き換える',()=>{
  const files=new Map(),bin=[];const file=(n,c)=>({n,c,setTrashed(){bin.push(n);files.delete(n)}}),folder={getName:()=>'f',getUrl:()=>'u',isTrashed:()=>false,getFilesByName:n=>{const L=files.has(n)?[files.get(n)]:[];return {hasNext:()=>L.length>0,next:()=>L.shift()}},createFile:b=>{files.set(b.n,file(b.n,b.c))}},props={},g={LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=v}})},DriveApp:{getFolderById:()=>folder,getFoldersByName:()=>({hasNext:()=>true,next:()=>folder})},Utilities:{newBlob:(c,_,n)=>({n,c})},ContentService:{createTextOutput:s=>({setMimeType:()=>JSON.parse(s)}),MimeType:{JSON:1}}};
  vm.runInNewContext(fs.readFileSync(new URL('../app/drive-uketuke.gs',import.meta.url),'utf8')+';globalThis.go=b=>doPost({postData:{contents:JSON.stringify(b)}})',g);const token='k'.repeat(40),put=(name,content)=>g.go({token,name,content});
  assert.equal(put('keirin-v5_zenbu_c0123abcd.json','全部').ok,true);assert.equal(files.get('keirin-v5_latest.json').c,'全部');assert.equal(put('keirin-v5_fune.json','競艇').ok,true);assert.equal(put('keirin-v5_fune_zairyo.json','材料').ok,true);assert.equal(files.get('keirin-v5_latest.json').c,'全部');assert.equal(put('keirin-v5_sabun_c0123abcd.json','差分').ok,true);assert.equal(files.get('keirin-v5_latest.json').c,'差分');assert.equal(files.size,5);assert.equal(put('keirin-v5_zenbu_2026-12-29_1of2_c0123abcd.json','1つ目').ok,true);assert.equal(files.get('keirin-v5_latest.json').c,'1つ目');
  assert.equal(g.go({token:'x'.repeat(40),name:'keirin-v5_auto.json',content:'a'}).error,'鍵が違います');assert.equal(put('warui.json','a').error,'名前が違います');
});
