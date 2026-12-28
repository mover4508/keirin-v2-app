// 6.44.0：買うレースと組を、予想だけで決める（オッズを使わない。利用者の決まり、2026-12-28）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {System,emptyState,hasCombo} from '../core/system.mjs';
import {predict,replay} from '../core/brain.mjs';
import {decide,withPolicyDefaults,ownAre,ownCuts,MODE,OWN_ANA_MIN,policyDefaults} from '../core/policy.mjs';
import {policyMoves} from '../core/moves.mjs';
import {Harai} from '../core/harai.mjs';
import {comboSet} from '../core/combos.mjs';
import {rng} from '../core/explore.mjs';
import {roundSteps,evalIds,scanKey} from '../core/loop.mjs';
import {makeSite} from './site.mjs';
import {createFetcher} from '../fetcher.mjs';
import {createBackup} from '../backup.mjs';
import {unpack} from '../pack.mjs';
import {join} from '../core/hikae.mjs';
import {world} from './world.mjs';
import {screen} from './dom.mjs';
System.guard=true;
const T0='2026-12-23T00:00:00Z',made=(n,o={})=>{const s=new System(emptyState(T0),{now:()=>T0});s.append('import',{from:'試験',races:world(n,o)});s.rebuild();return s};

test('決め方：予想で約12回に1回より来にくい組から、来やすい順に1〜3点。オッズ・人気・票数は、何を渡しても答えに関わらない',()=>{
  const keys=['1-2-3','1-2-4','1-2-5','1-3-4','2-3-4','3-4-5'],q=[.5,.2,.08,.06,.05,.004],pol=withPolicyDefaults({ownAdd:.055}),pick=(odds,ch={})=>decide({keys,odds,pm:odds.map(o=>1/o),votes:9},q,'荒れ',{...pol,...ch}).tickets.map(t=>t.k);
  assert.equal(pol.noOdds,true);const a=pick([2,4,9,14,16,200]);assert.deepEqual(a,['1-2-5','1-3-4'],'3つ目は来る見込み5.5％に届かない');assert.deepEqual(pick([200,16,14,9,4,2]),a);
  assert.deepEqual(pick([2,4,9,14,16,200],{ownAdd:.04}),['1-2-5','1-3-4','2-3-4']);assert.deepEqual(pick([2,4,9,14,16,200],{ptsCap:1}),['1-2-5']);
  assert.ok(Math.abs(ownAre(q,pol)-.194)<1e-9,'荒れる見込み＝穴の組のどれかが来る見込み');assert.equal(Math.round(ownCuts(pol).ana),900,'払戻の目安で約9倍');
  // 利用者の決まり：保存した値で「オッズを使う」にはならない。穴は10回に1回より来やすい組へ広げない
  assert.equal(withPolicyDefaults({noOdds:false}).noOdds,true);assert.equal(withPolicyDefaults({ownAna:4}).ownAna,OWN_ANA_MIN);assert.equal(MODE.noOdds,true);
});
test('通し：荒れそうな3分の1ほどを、どれも穴だけで買う。本番と試算は同じ答え。オッズを逆さまにしても、選ぶ答えは変わらない',()=>{
  const s=made(160,{seed:3}),o=s.outcome(s.pol);let n=0;for(const [id,x] of o){const d=s.brain.derived.get(id);assert.equal(x.tk,d.decision.tickets.map(t=>t.k).join(' '),id);if(x.stake){n++;for(const t of d.decision.tickets)assert.ok(t.q<=1/s.pol.ownAna)}}
  assert.ok(n/160>.2&&n/160<.5,'買った割合 '+n/160);
  const turned=world(160,{seed:3}).map(r=>({...r,odds:r.odds.map((x,i)=>({...x,odds:r.odds[r.odds.length-1-i].odds})),tan:null})),off={ownEdge:0},A=replay(world(160,{seed:3}),{pol:off}),B=replay(turned,{pol:off});for(const [id,d] of A.derived)assert.deepEqual(B.derived.get(id).decision.tickets.map(t=>t.k),d.decision.tickets.map(t=>t.k),id);
  // 終わったレースのオッズで練習するのは、組を外す所だけ（6.50.0）。予想（来る見込み）は、過去のオッズを逆さまにしても変わらない
  {const T=replay(turned,{});for(const [id,d] of s.brain.derived)assert.deepEqual([...T.derived.get(id).lite.q],[...d.lite.q],id)}
  const none=world(160,{seed:3}).map(r=>({...r,odds:[],tan:null})),N=replay(none,{pol:off});for(const [id,d] of A.derived)assert.deepEqual(N.derived.get(id).decision.tickets.map(t=>t.k),d.decision.tickets.map(t=>t.k),'レースの前のオッズが無くても同じ');
  const L=s.kimari(true);assert.equal(L.reduce((a,r)=>a+r.bad.length,0),0,JSON.stringify(L.filter(r=>r.bad.length)));assert.equal(s.marketFree().ok,true);
});
test('点検：買う組の選び方にオッズが混じれば、すぐ見つける',()=>{
  const s=made(60,{seed:4}),keep=s.brain.meta;s.brain.meta={...keep,levels:keep.levels,predict:(l,r,t)=>{const x=r.odds.map(o=>1/o.odds),z=x.reduce((a,b)=>a+b,0);return {...keep.predict(l,r,t),q:Float64Array.from(x,v=>v/z)}},engineWeights:(...a)=>keep.engineWeights(...a)};
  assert.equal(s.marketFree().ok,false);s.brain.meta=keep;assert.equal(s.marketFree().ok,true);
});
test('学習のループ：効く変数の案だけを試し、オッズに関わる案は作らない。見込みは、締切後のオッズで採点する',()=>{
  const M=policyMoves({}),ids=M.map(m=>m.id);assert.ok(ids.some(i=>i.startsWith('ownAna'))&&ids.some(i=>i.startsWith('ownAdd'))&&ids.some(i=>i.startsWith('typeQ1')));for(const m of M){assert.doesNotMatch(m.change,/オッズ|人気|票|市場|割安/);assert.ok(m.value.ownAna>=OWN_ANA_MIN);assert.equal(m.value.noOdds,true)}
  const s=made(120,{seed:5});assert.ok(evalIds(s).length>=30);for(let i=0;i<40;i++){const g=roundSteps(s);let x;while(!(x=g.next()).done);}
  assert.equal(s.state.loop.scan?.buy,undefined);assert.ok(Object.keys(s.state.loop.scan.policy.rows).length>=5);assert.equal(s.pol.noOdds,true);
});
test('版の切り替え：オッズで選んでいたころの確かめは終える。前の記録は書き換えない',()=>{
  const st=emptyState(T0);st.loop={applied:['6.8.4-基準','6.15.0-区分通り','6.17.0-数え直し','6.18.0-ループ','6.23.0-名前','6.24.0-当てる','6.39.0-見落とし','6.21.0-比べ方'],rounds:9,log:[],counts:{},trials:[{kind:'policy',value:{}},{kind:'buy',value:{}},{kind:'model',value:{},need:50,change:'z'}],tests:0,post:[{kind:'policy',prev:{},value:{},since:0,change:'x'},{kind:'model',prev:{},value:{},since:0,change:'y'}],scan:{policy:{rows:{}},buy:{rows:{}},model:{rows:{}}}};
  const s=new System(st,{now:()=>T0}),L=s.state.loop;assert.deepEqual(L.trials.map(t=>t.kind),[],'6.51.0で、予想の案も比べ方が変わったので調べ直す');assert.ok(L.metaLog.some(e=>/予想の案の比べ方を変えた/.test(e.text)));assert.equal(L.post[0].state,'比べられない');assert.ok(!L.post[1].done);assert.equal(L.scan.policy,undefined);assert.equal(L.scan.model,undefined);assert.ok(L.metaLog.some(e=>/予想だけで決めるようにした/.test(e.text)));
});
test('1日の通し（オッズなし）：レースの前にオッズのページを読まない。締切前に決め直し、荒れだけを買い、結果のあとで採点する。控えから同じ買い目に戻せる。画面も描ける',async()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-nashi-')),day='2026-12-23';let clock=day+'T00:00:00Z';const now=()=>clock,sys=new System(emptyState(clock),{now}),S=makeSite({day,places:['熊本','宇都宮'],rounds:8,every:22,seed:21,now});
  let q=Promise.resolve();const run=fn=>{const p=q.then(fn);q=p.catch(()=>{});return p},notes=[],drive=new Map(),F0=S.fetchImpl(.03),seen=[];
  const f=createFetcher({home,getSys:()=>sys,run,save:()=>{},backup:()=>{},now,fetchImpl:async(u,o)=>{seen.push(String(u));return F0(u,o)},sleep:async()=>{},notify:(t,c)=>notes.push(t+' '+c)});
  const B=createBackup({home,shared:path.join(home,'なし','x'),getSys:()=>sys,driveConfig:()=>({url:'a'}),send:async(c,n,t)=>{drive.set(n,t);return {ok:true}},every:1e9});
  assert.equal(f.status().cfg.leadLast,5);f.set({enabled:true,kiroku:false});let mid=null;
  for(let m=7*60;m<16*60;m+=.5){clock=new Date(Date.parse(day+'T00:00:00+09:00')+m*6e4).toISOString();await f.tick();if(m===12*60)mid=structuredClone({...sys.screen(),fetch:f.status()});if(m%60===0){sys.exploreOnce();assert.equal(sys.screen().integrity.ok,true)}}
  assert.ok(!seen.some(u=>/pageType=odds/.test(u)),'オッズのページは読まない');assert.ok(seen.length<=5*S.races.size,'通信は1レース5回まで '+seen.length);
  let bought=0;for(const r of S.races.values()){const x=sys.races.get(r.id),v=sys.view(x),T=x.frozen.tickets,before=(Date.parse(r.close)-Date.parse(x.at))/6e4;assert.ok(before>0&&before<9,'最後の予想は締切の'+before+'分前');assert.equal(x.frozen.noOdds,true);assert.equal(x.odds.length,0);assert.equal(x.tan,undefined);
    assert.equal(x.result.k,r.win.join('-'));assert.ok(x.result.closing,'採点に使う、締切後のオッズは残す');assert.equal(x.frozen.type==='荒れ',T.length>0,'荒れだけを買い、見送らない');for(const t of T){assert.ok(t.q<=1/12&&t.pc===t.q&&t.ev===undefined);assert.ok(!t.k.split('-').includes(String(r.out)))}if(T.length){bought++;assert.equal(v.noOdds,true);assert.ok(v.pAny>0)}}
  assert.ok(bought>=2);assert.equal(notes.filter(n=>/^いま買えます/.test(n)).length,bought);assert.ok(sys.yardCheck().n>=bought-1);assert.ok(hasCombo(sys.races.values().next().value,'1-2-3')&&!hasCombo(sys.races.values().next().value,'1-1-3'));
  await B.run('手動');const J=join([...drive.values()].map(t=>unpack(JSON.parse(t)))),s2=System.restore(JSON.parse(JSON.stringify(J)),{now});assert.equal(s2.integrity.ok,true);for(const r of S.races.values())assert.deepEqual(s2.brain.derived.get(r.id).decision.tickets,sys.brain.derived.get(r.id).decision.tickets);
  // 画面：途中（まだ買わない・いま買えます）と、終わったあとの両方で、5つのタブが描ける
  for(const [n,X] of [['途中',mid],['終わり',{...sys.screen(),fetch:f.status()}]]){
    const scr=screen(),keep={},put=(k,v)=>{keep[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true})};put('document',scr.document);put('Node',scr.Node);
    try{const {seiseki}=await import('../app/seiseki.mjs'),{gakushu}=await import('../app/gakushu.mjs'),{settei,guide}=await import('../app/settei.mjs'),{raceRow}=await import('../app/race.mjs'),Z={...JSON.parse(JSON.stringify(X)),server:{mode:'ターマックス',stops:[]},backup:{files:[]},rules:[]},x={S:Z,api:{},work(){},render(){},take(){},go(){}};
      const say=fn=>{const m=scr.make('div');fn(m);scr.openAll(m);const s=m.textContent;assert.doesNotMatch(s,/undefined|NaN|null|\[object/,n);return s};
      const R=say(m=>{for(const v of [...Z.pending,...Z.races].filter(v=>v.tickets.length))raceRow(m,v,Z,Date.parse(Z.now))}),G=say(m=>gakushu(m,x)),P=say(m=>seiseki(m,x));say(m=>settei(m,x));assert.doesNotMatch(say(m=>guide(m,()=>{})),/割安/);
      assert.doesNotMatch(R,/割安|いま[\d.]+倍|票数/);assert.match(R,/予想での目安/);assert.doesNotMatch(G,/最新のオッズを取り直します|オッズの見落とし|3連単と3連複/);assert.match(G,/出走表をもう1度取ります/);if(n==='終わり')assert.match(P,/これまでの収支/)}
    finally{for(const [k,d] of Object.entries(keep)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]}}}
  fs.rmSync(home,{recursive:true,force:true});
});

// ── 6.46.0：評価を、見込みと同じ数え方にする。評価の結果を、次の案えらびにつなぐ
test('荒れの見立ての評価：見込みと実際を、同じ数え方で比べる（予想で来にくい組が来たか）。払戻が安かった分は、分けて数える',()=>{
  const s=made(220,{seed:31,noise:.5}),K=s.kubunCount(),D=s.brain.derived;let n=0,came=0,cheap=0,exp=0;
  for(const [id,x] of s.outcome(s.pol)){if(!x.stake)continue;const L=D.get(id).lite,q=L.q[L.keys.indexOf(L.result.k)];n++;exp+=ownAre(L.q,s.pol);if(q<=1/s.pol.ownAna){came++;if(+L.result.pay<ownCuts(s.pol).ana)cheap++}}
  assert.ok(n>30);assert.deepEqual([K.ps.length,K.came,K.cheap],[n,came,cheap]);assert.ok(Math.abs(K.exp-exp)<1e-6);
  const h=s.summary().pdca.hyp.find(h=>h.key==='k_more');assert.match(h.text,/穴の組が来た数/);assert.ok(h.n.includes('来た'+came+'／見込み'+exp.toFixed(1)),h.n);
});
test('計画と実績のはっきりした差は、次の案えらびに使う。差が無ければ、前と同じ選び方',()=>{
  const bad=n=>Array.from({length:n},(_,i)=>({id:String(i),P:.2,hit:i<1})),good=n=>Array.from({length:n},(_,i)=>({id:String(i),P:.2,hit:i%5===0}));
  const s=made(200,{seed:32}),t=made(200,{seed:32});s.ledger=()=>bad(60);t.ledger=()=>good(60);
  const A=s.aims();assert.equal(A[0].name,'当たりが計画より少ない');assert.deepEqual([A[0].n,Math.round(A[0].exp)],[1,12]);assert.ok(!t.aims().some(a=>a.name==='当たりが計画より少ない'));
  // 決まった案は、近いものから先に調べる
  const first=x=>{for(let i=0;i<3&&!x.state.loop.scan?.policy?.rows;i++)x.exploreOnce();return Object.keys(x.state.loop.scan.policy.rows)[0]};assert.match(first(s),/^(ownAdd|ownAna|ptsCap)/);assert.match(first(t),/^typeQ/);assert.match(s.state.loop.scan.policy.cause,/当たりが計画より少ない/);assert.equal(t.state.loop.scan.policy.cause,undefined);
  // 休まずに探すときも、近い変数から選ぶことが増える
  const share=x=>{let near=0,all=0;const o=x.outcome.bind(x);for(const k of ['policy','model'])x.state.loop.scan[k]={key:scanKey(x,k),step:'済み',n:1e6,rows:{}};
    x.outcome=p=>{const c=['ownAdd','ownAna','ptsCap'].filter(k=>JSON.stringify(p[k])!==JSON.stringify(x.pol[k])).length,d=['typeQ','typeWin','minN'].filter(k=>JSON.stringify(p[k])!==JSON.stringify(x.pol[k])).length;if(c+d){all+=c+d;near+=c}return o(p)};
    const W=x.state.loop;W.trials=[];for(let i=0;i<120;i++){W.wander={n:i+1,by:{}};if((i+2)%40===0)continue;x.exploreOnce()}return near/all};
  s.state.loop.scan.policy.cause=undefined;const a=share(s),b=share(t);assert.ok(a>b+.1,'近い変数を選んだ割合 '+a.toFixed(2)+'／差が無いとき '+b.toFixed(2));
});

// ── 6.47.0：来ても安くなりそうな組を、過去の結果の払戻だけから見分けて外す
test('払戻の見込み：結果の払戻だけから学ぶ。みんなも買う組が安いことに気づく。オッズを変えても値は同じ。写しからの続きも同じ',()=>{
  const {combos,keys}=comboSet([1,2,3,4,5,6,7]),q=Float64Array.from(keys,()=>1/35),H=new Harai(),r=rng(5);let last=null;
  // 来る見込みは同じでも、印のある人が1人いるごとに払戻が4割ずつ安くなる世界
  const race=()=>({race:{riders:[1,2,3,4,5,6,7].map(n=>({n,score:80+5*r(),mark:r()<.45?1:0,line:n,lineSize:1}))},combos});
  const cheap=(c,x)=>x.filter(n=>c.race.riders[n-1].mark===1).length,fresh=race();assert.ok(H.yen({...fresh},q).every(v=>Math.abs(v-75*35)<1),'学ぶ前は、予想どおりに売れたときの目安');
  for(let i=0;i<400;i++){const c=race();H.yen(c,q);const y=Math.floor(35*r());H.learn(c,y,Math.max(100,2600*.6**cheap(c,combos[y])*Math.exp(.3*(r()-.5))))}
  let a=[],b=[];for(let i=0;i<40;i++){const c=race(),v=H.yen(c,q);combos.forEach((x,k)=>{const z=cheap(c,x);if(z===3)a.push(v[k]);if(z===0)b.push(v[k])});last=c}const m=x=>x.reduce((p,q)=>p+q,0)/x.length;assert.ok(m(a)<.6*m(b),Math.round(m(a))+'円と'+Math.round(m(b))+'円');
  const C=H.copy(),v0=[...H.yen({...last},q)];C.learn((C.yen(last,q),last),3,9000);assert.deepEqual([...H.yen({...last},q)],v0,'写しで学んでも、元は変わらない');assert.notDeepEqual([...C.yen({...last},q)],v0);
  const n=H.n;H.yen(last,q);H.learn(last,3,50);H.learn({},3,900);assert.equal(H.n,n,'読めない払戻では学ばない');
});
test('買う組：安くなりそうな組を外し、次に来やすい穴に替える。全部が外れるときは外さない（見送らない）。学習のループが、外さない形も試す',()=>{
  const keys=['1-2-3','1-2-4','1-2-5','1-3-4','2-3-4','3-4-5'],q=[.5,.2,.08,.07,.06,.004],pol=withPolicyDefaults({ownPay:700}),d=(yen,ch={})=>decide({keys,odds:q.map(p=>.75/p),yen},q,'荒れ',{...pol,...ch});
  assert.equal(policyDefaults.ownPay,0,'6.50.0から、初めは外さない');const a=d([200,500,600,1500,900,9000]);assert.deepEqual([a.tickets.map(t=>t.k),a.cut],[['1-3-4','2-3-4'],1]);assert.equal(a.tickets[0].yen,1500);assert.deepEqual(d([200,500,600,1500,900,9000],{ownPay:0}).tickets.map(t=>t.k),['1-2-5','1-3-4','2-3-4']);
  const none=d([200,300,300,300,300,300]);assert.equal(none.cut,0);assert.equal(none.tickets.length,3);
  const M=policyMoves(pol).filter(m=>m.id.startsWith('ownPay'));assert.deepEqual(M.map(m=>m.value.ownPay).sort((a,b)=>a-b),[0,560,875]);assert.deepEqual(policyMoves({...pol,ownPay:0}).filter(m=>m.id.startsWith('ownPay')).map(m=>m.value.ownPay),[700]);
  // 通し：本番と試算が同じ答え。変えたことの点検に載る（競輪もオートも）
  const s=made(220,{seed:33}),o=s.outcome(s.pol),D=s.brain.derived;let cut=0;for(const [id,x] of o){const c=D.get(id).decision;assert.equal(x.tk,c.tickets.map(t=>t.k).join(' '));cut+=c.cut||0;}
  assert.ok(cut>0,'外した組がある');assert.ok(s.brain.harai.n>=200);const again=new System({...s.state,loop:undefined},{now:()=>T0});for(const [id,k,v] of [['6.50.0','ownEdge',0],['6.50.0-物差し','typeWin',0],['6.50.0-点数','ownAdd',.055],['6.50.0-安い組','ownPay',700]])assert.ok(again.state.loop.post.some(p=>p.byVersion===id&&p.prev[k]===v&&!p.done),id);assert.ok(!again.state.loop.post.some(p=>p.byVersion==='6.47.0'),'同じ変数の古い変更は、重ねて点検しない');
});

test('みんなの選び方の先読み（6.50.0）：出走表だけから言い当て、選びすぎの組を外す。買うレースのオッズは見ない。写し・書き出しでも同じ。学ぶ前は何もしない',async()=>{
  const {Minna}=await import('../core/minna.mjs'),{decide,policyDefaults}=await import('../core/policy.mjs'),combos=[];for(let a=1;a<=7;a++)for(let b=a+1;b<=7;b++)for(let c=b+1;c<=7;c++)combos.push([a,b,c]);
  const r=rng(8),norm=v=>{const z=v.reduce((a,b)=>a+b,0);return v.map(x=>x/z)},race=()=>({combos,weather:null,race:{venue:'熊本',riders:Array.from({length:7},(_,i)=>({n:i+1,score:80+20*r(),mark:0,win:50*r(),line:i+1,lineSize:1,linePos:1})).map((x,i,R)=>(x.mark=[...R].sort((p,q)=>q.score-p.score).indexOf(x)<1?5:Math.floor(4*r()),x))}});
  const crowd=c=>norm(combos.map(x=>Math.exp(x.reduce((a,n)=>a+.9*(c.race.riders[n-1].mark===5?1:0)+.05*(c.race.riders[n-1].score-90),0)))),own=c=>norm(combos.map(x=>Math.exp(x.reduce((a,n)=>a+.05*(c.race.riders[n-1].score-90),0))));
  const M=new Minna();for(let i=0;i<120;i++){const c=race(),v=M.look(c,own(c));if(i<40)assert.equal(v,null,'練習が足りないうちは、何もしない');M.learn(c,crowd(c))}
  let e=0;for(let i=0;i<20;i++){const c=race(),v=M.look(c,own(c)),w=crowd(c);assert.ok(Math.abs(v.reduce((a,b)=>a+b,0)-1)<1e-9);e+=v.reduce((a,x,k)=>a+Math.abs(x-w[k]),0)/20}assert.ok(e<.1,'先読みのずれ '+e);
  const c=race(),q=own(c),C=M.copy(),v0=[...M.look(c,q)];C.look(c,q);C.learn(c,crowd(c));assert.deepEqual([...M.look(c,q)],v0,'写しで学んでも、元は変わらない');const n=M.n;M.learn(c,null);M.learn(c,[1]);M.learn({},q);assert.equal(M.n,n);assert.equal(M.look({race:{sport:'auto',riders:[]}},[]),null,'オートでは何もしない');
  // 外し方：決めた倍率に届かない組を外す。どれも届かなければ、60回に1回までの組の中で、うまみのいちばん大きい1組
  const pol={...policyDefaults,noOdds:true},ks=['a','b','c','d','e'],Q=[.5,.08,.075,.07,.004],d=edge=>decide({keys:ks,odds:Q.map(x=>.75/x),edge},Q,'荒れ',{...pol,ownPay:0,ownEdge:1.2}).tickets.map(t=>t.k);
  assert.deepEqual(d(undefined),['b','c','d']);assert.deepEqual(d([1,1,1.3,1.25,9]),['c','d'],'来にくすぎる組は、うまみが大きくても買わない');assert.deepEqual(d([1,1,.8,1.1,9]),['d']);assert.deepEqual(d([1,1.3,1.3,1.3,1.3]),['b','c','d']);
  // 本体：買うレースのオッズを逆さまにしても、買い目は同じ。終わったレースのオッズでは練習している。戻しても同じ
  const s=made(160,{seed:41});assert.ok(s.brain.minna.n>=120);assert.ok(s.marketFree().ok);const again=new System(structuredClone(s.state),{now:()=>T0});assert.deepEqual([...again.brain.minna.g],[...s.brain.minna.g]);
  const o=s.outcome(s.pol),off=s.outcome({...s.pol,ownEdge:0});let diff=0;for(const [id,x] of o){assert.ok(!x.stake||x.tk,'見送らない');if(x.tk!==off.get(id).tk)diff++}assert.ok(diff>0,'外した組がある');
});

test('6.50.0より前に学習が決めた買い方：物差しと2点目の条件は、前の初めの値のままなら新しい値にそろえる。学習が変えた値は残す。荒れは、直近のレースと比べて3分の1ほど',()=>{
  const s=made(60,{seed:12}),old={...s.pol,ownAna:10,ownAdd:.055,typeWin:0};delete old.ownEdge;s.append('adopt',{kind:'policy',value:old,change:'試験',evidence:{}});s.rebuild();assert.deepEqual([s.pol.ownAna,s.pol.ownAdd,s.pol.typeWin,s.pol.ownEdge],[10,.045,100,.8]);
  s.append('adopt',{kind:'policy',value:{...old,ownAdd:.07,typeWin:200},change:'試験',evidence:{}});s.rebuild();assert.deepEqual([s.pol.ownAdd,s.pol.typeWin],[.07,200],'学習が自分で変えた値は残す');
  s.append('adopt',{kind:'policy',value:{...s.pol,typeWin:0,ownAdd:.055,ownEdge:0},change:'試験',evidence:{}});s.rebuild();assert.deepEqual([s.pol.ownAdd,s.pol.typeWin,s.pol.ownEdge],[.055,0,0],'6.50.0より後に学習が決めた値は、そのまま');
});
