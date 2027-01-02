// 学習のループ（6.18.0）の試験：案の一覧・見込みの物差し・調べる→まとめる→確かめる→使い始める→戻す、と、軽くする仕組み。
import './mae-hou.mjs';
import test from './mae.mjs';
import assert from 'node:assert/strict';
import {System,emptyState,LOOP_DEFAULTS,loopParams,stepsFor} from '../core/system.mjs';
import {modelMoves,buyMoves,policyMoves,widthOf} from '../core/moves.mjs';
import {scanKey,measureModel,measureBuy,comparePolicies,evalIds,horizon,loopStatus,fewerHits,sure,alike,rebase,yuzuru} from '../core/loop.mjs';
import {Yard,compareEV,checkYard} from '../core/yard.mjs';
import {Ranked,Hist,quant,median} from '../core/ranked.mjs';
import {replay,lossOf,beatOf} from '../core/brain.mjs';
import {withDefaults,engines} from '../core/engines.mjs';
import {policyDefaults,withPolicyDefaults,decide,classify,payCuts,stars} from '../core/policy.mjs';
import {policyOutcome,rng,judgeCost,refillWealth,rewardWealth,wealthMax} from '../core/explore.mjs';
import {canonical} from '../core/sha256.mjs';
import {world} from './world.mjs';
System.guard=true; // 出来事の中身を書き換えようとしたら止まるようにする（6.20.0）

const T0='2026-12-06T00:00:00Z',make=(races,at=T0)=>{const c={now:at},s=new System(emptyState(at),{now:()=>c.now});if(races?.length)s.append('import',{from:'試験',races});s.rebuild();s.clock=c;return s};
// 学習のループの動きを見る試験は、割安な順が本当に良い作り物の世界で行う。買い方は6.23.0の形から始め、当たりを減らさない決まり（6.24.0）は切る（別の試験で見る）
const OLD={rankBasis:'割安',ptsCap:2,anaQ:2/3,addMin:0,bigMin:0},old=races=>{const s=make(races);s.append('adopt',{kind:'policy',value:{...s.pol,...OLD},change:'試験の初めの値'});s.rebuild();s.state.loop.params=loopParams({...s.state.loop.params,hitKeep:0});return s};
const add=(s,races)=>{s.append('import',{from:'試験',races});s.rebuild();s.clock.now=races.at(-1).close};
// 調べ終わったことにする種類（見込みの案は、only が無ければいつも済みにする）
// 自己点検（6.51.0）も済んだことにする。点検そのものは tenken.test.mjs で試す
const skip=(s,...kinds)=>{s.state.loop.tenken={n:1e9,ver:s.ver,bad:{},did:[],log:[]};const S=s.state.loop.scan||(s.state.loop.scan={});for(const k of new Set([...kinds,'buy']))S[k]={key:scanKey(s,k),n:1e9,step:'済み',rows:{}};
  // くせ探し（6.62.0）も済んだことにする。くせ探しそのものは kuse.test.mjs で試す
  s.state.loop.kuse={key:scanKey(s,'model'),size:1e9,n:0,tried:0,list:[],rows:{},open:false}};
const drain=g=>{let x;while(!(x=g.next()).done);return x.value};

// ── 案の一覧
test('案の一覧：変数を1つだけ動かした案が、もれなく・重ならずに並ぶ。固定と利用者の運用は動かさない',()=>{
  const M=modelMoves({}),P=policyMoves({}),K=buyMoves({}),comb=v=>withDefaults({comb:v}).comb;
  for(const [list,def,full] of [[M,withDefaults({}),withDefaults],[K,comb({}),comb],[P,withPolicyDefaults({}),withPolicyDefaults]]){
    assert.equal(new Set(list.map(m=>m.id)).size,list.length,'同じ名前の案は無い');assert.equal(new Set(list.map(m=>canonical(full(m.value)))).size,list.length,'同じ中身の案は無い');
    for(const m of list){assert.notEqual(canonical(full(m.value)),canonical(def),m.id+'：今と同じ値ではない');assert.doesNotMatch(m.change,/NaN|undefined|Infinity/)}}
  // すべてのエンジン・エンジンの中の数・統計の模型・メタループ
  for(const e of engines)assert.ok(M.some(m=>m.id==='use.'+e.id));
  for(const k of ['sharpen.7+','beta.7-','k.floor+','smooth+','line-','stat.lams0+','stat.lam2-','stat.lamT+','stat.depth','scope.日目','meta.eta+','meta.share-','meta.floor+','meta.levelEvery-'])assert.ok(M.some(m=>m.id===k),k);
  // 買う側の見込みは、予想の案には入れず、別の一覧にする。変数はどれも動かす
  assert.ok(!M.some(m=>/^comb/.test(m.id)||canonical(m.value.comb)!==canonical(comb({}))));for(const k of Object.keys(comb({})))assert.ok(K.some(m=>canonical(m.value[k])!==canonical(comb({})[k])),k);
  // 買い方のすべての変数（1点100円・買う区分・買う帯のほか）
  const moved=new Set(P.flatMap(m=>Object.keys(m.value).filter(k=>canonical(m.value[k])!==canonical(withPolicyDefaults({})[k]))));
  const fixed=new Set(['buyTypes','buyBand','starInit','bigMin','noOdds','ownAna','ownBig','ownAdd','ownEdge','ownPay','ownUma','addBack','pickUma','pickMin','pickSure','houA','houGoal','houOff','houMin','honYen','miMin','miTen','wakuMin','obi','modoB','jikuN','houRin','tenNashi','masu']);for(const k of Object.keys(policyDefaults))if(!fixed.has(k))assert.ok(moved.has(k),k+'：ループが動かす');
  for(const k of ['buyTypes','buyBand','bigMin'])assert.ok(!moved.has(k),k+'：利用者の運用なので動かさない');
});
test('案の一覧：でたらめに300手進めても、値は意味のある範囲に収まる（見送りなし・割合は0〜1・整数は1以上）',()=>{
  const r=rng(7);let p=withPolicyDefaults({}),c=withDefaults({});
  for(let i=0;i<300;i++){const P=policyMoves(p);p=P[Math.floor(r()*P.length)].value;
    assert.ok(p.ptsCap>=1&&p.ptsMin.every((v,k)=>v>=1&&v<=p.ptsMax[k]),JSON.stringify([p.ptsMin,p.ptsMax]));for(const a of [p.typeQ,p.bands,p.starQ])assert.ok(a.every((x,k)=>x>0&&x<1&&(!k||x>a[k-1])),JSON.stringify(a));
    assert.ok(p.tau>0&&p.gamiQ>0&&p.gamiQ<1&&p.valueMax>1&&p.evMin>=0);assert.deepEqual(p.payQ,p.typeQ);assert.ok(Object.values(p.minN).every(v=>v>=1));assert.deepEqual(p.buyBand,policyDefaults.buyBand);assert.deepEqual(p.buyTypes,['荒れ'])}
  for(let i=0;i<300;i++){const M=modelMoves(c);c=withDefaults(M[Math.floor(r()*M.length)].value);
    assert.ok(c.use.length>=1);for(const o of [c.beta,c.sharpen,c.k])assert.ok(Object.values(o).every(v=>v>0&&Number.isFinite(v)));assert.ok(c.k.floor<1&&c.k.capTop3<1&&c.smooth>0&&c.stat.lams.every(v=>v>0)&&canonical(c.comb)===canonical(withDefaults({}).comb));if(c.meta.scope)assert.ok(c.meta.scope.length>=1)}
  let k=withDefaults({}).comb;for(let i=0;i<300;i++){const M=buyMoves(k);k=M[Math.floor(r()*M.length)].value;assert.ok(['lam','own','tanK','flowLam'].every(x=>k[x]>0&&Number.isFinite(k[x]))&&k.flowPow>=0&&[...k.fuku,...k.tan3].every(Number.isFinite),JSON.stringify(k))}
});
test('案の一覧（6.63.0）：4つの競技のどの変数も、増やす側と減らす側の両方を試せる。動かす幅を直しても、範囲の外へ出ない',async()=>{
  const {SPORTS}=await import('../core/engines.mjs');for(const m of ['auto','fune','keiba'])await import('../'+m+'/enjin.mjs');
  for(const sp of [null,'auto','fune','keiba']){const W={};for(let k=0;k<2;k++){const by={};for(const m of [...modelMoves(withDefaults(sp?{sport:sp}:{}),W),...policyMoves({noOdds:true,...(sp?SPORTS.get(sp).pol:{})},W)]){const q=/^(.+)([+-])$/.exec(m.id);if(q)(by[q[1]]||=new Set()).add(q[2])}
    const one=Object.entries(by).filter(([,s])=>s.size<2).map(([k])=>k);assert.deepEqual(one,[],(sp||'競輪')+'：片方しか試せない変数');for(const v of ['stat.g2','stat.g3','k.capTop3'])if(widthOf(v)<1.1)W[v]=widthOf(v)}}
});
test('2点目からの条件（evMin）：割安の順で、見込みが届かない組は足さない。1点目はいつも買う',()=>{
  const ctx={keys:['1-2-3','1-2-4','1-2-5','1-3-4'],odds:[20,30,40,50],pm:Float64Array.from([.04,.03,.02,.01]),cum:Float64Array.from([0,.04,.07,.09]),cuts:[500,1500],dmed:1,p3:Float64Array.from([.05,.02,.02,.01])},q=Float64Array.from([.055,.031,.022,.008]);
  const pick=ch=>decide(ctx,q,'荒れ',withPolicyDefaults({ptsCap:3,rankBasis:'割安',addMin:0,...ch}),1,3).tickets.map(t=>t.k);
  assert.deepEqual(pick({}),['1-2-3','1-2-4','1-2-5'],'来やすさ×オッズの高い順（1.1・0.93・0.88）');
  assert.deepEqual(pick({evMin:.9}),['1-2-3','1-2-4']);assert.deepEqual(pick({evMin:1}),['1-2-3']);assert.deepEqual(pick({evMin:2}),['1-2-3'],'見送りなし');
});

// ── 並べた記録
test('並べた記録：順位・割合の境目・まん中が、毎回並べ直したときと同じ。写しは元と別に育つ',()=>{
  const r=rng(3),A=new Ranked(),plain=[];for(let i=0;i<500;i++){const v=Math.round(r()*200)/10;A.push(v);plain.push(v)}
  const s=[...plain].sort((a,b)=>a-b);assert.deepEqual([...A],plain,'足した順はそのまま');assert.deepEqual(A.s,s);
  for(const p of [0,.1,1/3,.5,.95,1])assert.equal(quant(A,p),quant(plain,p));assert.equal(median(A),median(plain));assert.equal(quant([],.5),null);
  const B=A.copy();B.push(-1);assert.equal(A.length,500);assert.equal(B.length,501);assert.equal(B.s[0],-1);assert.ok(Array.isArray(A.slice(0,3))&&!(A.slice(0,3) instanceof Ranked));
  // 区分・払戻の境目・自信度：配列でも、並べた記録でも同じ答え
  const H=new Hist(),list=[];for(let i=0;i<120;i++){const x={field:i%3?7:9,h:r(),pay:Math.round(r()*9000)};list.push(x)}
  const h=new Hist(),pay=new Hist();for(const x of list){h.add(x.h,x.field);pay.add(x.pay,x.field)}
  for(const f of [7,9,5])for(const win of [0,30]){const a=classify(.5,h,f,null,[.3,.7],9,win),b=classify(.5,list,f,null,[.3,.7],9,win);assert.deepEqual(a,b)}
  for(const f of [7,5])assert.deepEqual(payCuts(pay,f),payCuts(list,f));assert.equal(stars(10,A),stars(10,plain));assert.equal(H.length,0);
});

// ── 軽くする仕組み
test('学習の作り直し：変わったレースから後ろだけを計算しても、初めから全部を計算したときと同じ答えになる',()=>{
  const W=world(210,{seed:3}),s=make(W.slice(0,130)),r=rng(11),snap=B=>JSON.stringify([[...B.derived],B.loss,[...B.kau.tan.mu],[...B.kau.comb.mu],B.kau.flow,B.meta.summary(),[...B.mem.t],[...B.edges],B.kb.ll]);
  let ran=0,m=0;for(let i=130;i<210;i++){
    // 予想だけ入れ、少し後で結果を入れる（順番が前後する）。ときどき前のレースの中身を直す
    const {result,...x}=W[i];s.append('predict',{race:x});s.rebuild();assert.ok(s.rebuilt.ran<=45,'後ろだけを計算する：'+s.rebuilt.ran);
    if(i>135){const y=W[i-1-Math.floor(3*r())];if(!s.races.get(y.id).result){s.append('result',{id:y.id,result:y.result});s.rebuild();ran+=s.rebuilt.ran;m++}}
    if(i%37===0){const y=s.races.get(W[Math.floor(r()*i)].id);y.weather={sky:'雨',wind:5};s.rebuild()}
    if(i%40===0)assert.equal(snap(s.brain),snap(replay([...s.races.values()],{cfg:s.cfg,pol:s.pol})),i+'レース目')}
  assert.ok(ran/m<40,'結果1件あたりの計算 '+ran/m);assert.equal(snap(s.brain),snap(replay([...s.races.values()],{cfg:s.cfg,pol:s.pol})));
  // 何も変わらなければ作り直さない。予想の方式が変われば初めから
  const b=s.brain;s.rebuild();assert.equal(s.brain,b);s.append('adopt',{kind:'model',value:{...s.cfg,smooth:7},change:'試験'});s.rebuild();assert.equal(s.rebuilt.from,0);
  assert.ok([...stepsFor(5000)].length<=8&&stepsFor(5000).has(4980));
});
test('外れ具合だけの計算は、全部の計算と同じ値になる',()=>{
  const s=make(world(80,{seed:4}));assert.deepEqual(lossOf([...s.races.values()],s.cfg),s.brain.loss);
  const m=measureModel(s.brain.loss,lossOf([...s.races.values()],s.cfg));assert.equal(m.same,true);assert.equal(m.mean,0);
  // 予想の案は、予想だけの外れ具合で比べる（6.21.0）：買う側の変数を変えても、差は0。予想の変数を変えれば、差が出る
  const d=ch=>measureModel(s.brain.loss,lossOf([...s.races.values()],{...s.cfg,...ch}));assert.equal(d({comb:{tanK:10,own:1}}).same,true);
  const x=d({smooth:40});assert.equal(x.same,false);// 6.39.0：締切後のオッズがあるレースだけで、「オッズが見落とした所をどれだけ当てたか」を比べる。30レース未満なら、これまでどおり予想だけの外れ具合
  const by=new Map(lossOf([...s.races.values()],{...s.cfg,smooth:40}).map(l=>[l.id,l])),with_=s.brain.loss.filter(l=>l.beat!=null),k=with_.length>=30?'beat':'model',L=k==='beat'?with_:s.brain.loss;assert.equal(k,'beat');assert.equal(x.n,L.length);assert.ok(Math.abs(x.mean-L.reduce((a,l)=>a+l[k]-by.get(l.id)[k],0)/L.length)<1e-12);
  const few=measureModel(s.brain.loss.slice(0,20),lossOf([...s.races.values()],{...s.cfg,smooth:40}));assert.ok(Math.abs(few.mean-s.brain.loss.slice(0,20).reduce((a,l)=>a+l.model-by.get(l.id).model,0)/20)<1e-12);
  // オッズをそのまま出す予想は、見落としの点数では得にも損にもならない。オッズに無い力がある予想は良くなり、でたらめを足した予想は悪くなる
  const p=[.5,.3,.2],z=-Math.log(.3);assert.ok(Math.abs(beatOf(p,p,1)-z)<1e-9);assert.ok(beatOf([.2,.6,.2],p,1)<z);assert.ok(beatOf([.7,.1,.2],p,1)>z);assert.equal(beatOf(p,null,1),undefined);
});

// ── 見込みの物差し
test('物差し：締切後のオッズから出す確率の合計は1。3連単の方が正しい世界では、3連単を信じる重みが育つ',()=>{
  const W=world(400,{seed:5}),Y=new Yard();for(const r of W)Y.add(r);assert.equal(Y.by.size,400);
  for(const e of [...Y.by.values()].slice(0,5))assert.ok(Math.abs(e.p.reduce((a,b)=>a+b,0)-1)<1e-5);
  const c=Y.comb.summary();assert.ok(Math.abs(c.a)<1e-9,'自分の予想は入れない');assert.ok(c.c>.6,JSON.stringify(c));
  // 見込みの払戻＝確率×確定オッズ×100円。無い組は0
  const e=Y.by.get(W[0].id),k=e.keys[3];assert.ok(Math.abs(Y.value(W[0].id,[k]).ev-100*e.p[3]*W[0].result.closing.odds[k])<.01);assert.equal(Y.value(W[0].id,['7-8-9']).ev,0);
  // 締切後のオッズがそろわない・同着などは入れない
  assert.equal(Y.add({id:'x',result:{kind:'normal',k:k}}),null);assert.equal(Y.add({...W[1],id:'y',result:{...W[1].result,kind:'deadheat'}}),null);assert.ok(!Y.has('x')&&!Y.has('y'));
  // 物差しの点検：全部の組から毎回1つ買えば、見込みの当たりと実際の当たりは近い
  const ck=checkYard(Y,W.map((r,i)=>({id:r.id,tickets:[e.keys[i%35]],back:r.result.k===e.keys[i%35]?r.result.pay:0})));assert.ok(ck.low>.01&&ck.high>.01,JSON.stringify(ck));assert.ok(Math.abs(ck.stake-40000)<1);
});
test('買い方の見比べ：同じ買い方なら差は0。点数を減らしただけでは勝たない。割安な組を選ぶ方が良いと、少ないレースで分かる',()=>{
  const s=make(world(360,{seed:6})),ids=evalIds(s),o=p=>s.outcome(withPolicyDefaults({...s.pol,...OLD,...p}));assert.ok(ids.length>300);
  const z=compareEV(s.yard,o({}),o({}),ids);assert.equal(z.same,true);assert.equal(z.mean,0);assert.equal(z.p,1);assert.ok(z.n>=80&&z.n<=ids.length/2,'買ったレースだけを数える：'+z.n);
  const a=compareEV(s.yard,o({rankBasis:'予想'}),o({}),ids);assert.ok(a.cand>a.base&&a.p<.001,JSON.stringify([a.base,a.cand,a.p]));
  const b=compareEV(s.yard,o({}),o({rankBasis:'予想'}),ids);assert.ok(b.mean<0&&b.p>.99&&b.pWorse<.001);
  // 見込みが同じ組を1つ減らすだけ：回収率が同じなら差は0
  const base=new Map([['a',{stake:200,tk:'1-2-3 1-2-4'}]]),cand=new Map([['a',{stake:100,tk:'1-2-3'}]]),Y={has:()=>true,value:(id,t)=>({ev:80*t.length,p:0})};
  const c=compareEV(Y,base,cand,['a']);assert.equal(c.mean,0);assert.equal(c.base,.8);assert.equal(c.cand,.8);
});

// ── ループ
test('ループ：本当に良い案を1回の調べで見つけ、新しい結果だけで確かめてから使い始める。その後も確かめる',()=>{
  const W=world(900,{seed:1}),s=old(W.slice(0,300));s.append('adopt',{kind:'policy',value:{...s.pol,rankBasis:'予想',valueMix:0},change:'前のやり方'});s.rebuild();skip(s,'model');s.state.loop.params={...s.state.loop.params,first:{level:0,rest:30,step:10,back:.2}}; // 「まず使ってみる」を切って、ふつうの確かめ方を見る
  const L=s.state.loop,e=s.exploreOnce();assert.equal(e.category,'②増やすべきもの',e.text);assert.equal(L.trials.length,1);assert.equal(s.pol.rankBasis,'予想','過去の記録で良いだけでは使わない');
  const t=L.trials[0];assert.equal(t.value.rankBasis,'割安');assert.ok(t.need>=LOOP_DEFAULTS.yardMin&&t.screen.cand>t.screen.base);assert.ok(L.scan.policy.rows['rank.割安'].z>5);assert.ok(Object.values(L.scan.policy.rows).some(x=>x.same),'答えが変わらない案は見分ける');
  // 新しい結果が無ければ、同じ案を試し直さずに休む
  const n=L.rounds;for(let i=0;i<5;i++)assert.equal(s.exploreOnce().rest,true);assert.equal(L.rounds,n);assert.match(loopStatus(s).join(),/休まずに新しい組み合わせの案を探しています/);
  let k=300,used=null;while(!used&&k<900){add(s,W.slice(k,k+40));k+=40;for(let i=0;i<3;i++){const x=s.exploreOnce();if(x.adopt)used=x}}
  assert.ok(used,'使い始める');assert.match(used.text,/^使い始めた/);assert.equal(s.pol.rankBasis,'割安');assert.equal(L.tests,1);assert.equal(s.adoptions.length,3);assert.equal(s.integrity.ok,true);
  assert.equal(L.post.at(-1).done,false);while(!L.post[0].done&&k<900){add(s,W.slice(k,k+40));k+=40;for(let i=0;i<3;i++)s.exploreOnce()}
  assert.equal(L.post[0].state,'良い',JSON.stringify(L.post[0]));assert.equal(L.post[0].by,'見込み');assert.equal(s.pol.rankBasis,'割安');
  // 記録から作り直しても同じ値
  assert.equal(System.restore(JSON.parse(JSON.stringify(s.exportJSON())),{now:()=>s.clock.now}).pol.rankBasis,'割安');
});
test('ループ：買う側の見込みの案は、見込みの回収率で比べる。使い始めるのは買う側の変数だけで、予想の変数はそのまま。悪ければ戻す',()=>{
  const W=world(900,{seed:21}),s=make(W.slice(0,200)),ids=evalIds(s),L=s.state.loop,good=structuredClone(s.cfg.comb);
  const z=drain(measureBuy(s,s.cfg.comb,ids));assert.equal(z.same,true);assert.equal(z.mean,0);assert.equal(z.wide,true);assert.equal(z.n,ids.length,'買わない区分のレースにも当てはめる');
  const bad=drain(measureBuy(s,{...good,tanK:3e6},ids));assert.ok(bad.cand<bad.base&&bad.pWorse<.01,JSON.stringify([bad.base,bad.cand,bad.pWorse]));
  // 3連単をほとんど信じない値から始めると、もっと信じる案を自分で見つけ、新しい結果で確かめてから使う
  s.append('adopt',{kind:'model',value:{...s.cfg,smooth:5,comb:{...good,tanK:3e6}},change:'試験の始まり'});s.rebuild();
  s.state.loop.params=loopParams({...s.state.loop.params,hitKeep:0,first:{level:0,rest:30,step:10,back:.2}});const S=L.scan||(L.scan={});for(const k of ['model','policy'])S[k]={key:scanKey(s,k),n:1e9,step:'済み',rows:{}};
  const e=s.exploreOnce();assert.equal(e.kind,'見込み',e.text);assert.equal(e.category,'②増やすべきもの',e.text);assert.equal(s.cfg.comb.tanK,3e6,'過去の記録で良いだけでは使わない');const t=L.trials[0];assert.equal(t.kind,'buy');assert.ok(t.value.tanK<3e6,JSON.stringify(t.value));assert.match(e.text,/見込みの回収率/);
  let k=200,used=null;while(!used&&k<900){add(s,W.slice(k,k+40));k+=40;for(let i=0;i<3;i++){const x=s.exploreOnce();if(x.adopt)used=x}}
  assert.ok(used,'使い始める');assert.ok(s.cfg.comb.tanK<3e6);assert.equal(s.cfg.smooth,5,'予想の変数はそのまま');const P=L.post.at(-1);assert.equal(P.kind,'buy');assert.equal(P.prev.tanK,3e6);
  assert.equal(L.scan.model.key,scanKey(s,'model'),'買う側の変数が変わっても、予想の案は調べ直さない');
  while(!P.done&&k<900){add(s,W.slice(k,k+40));k+=40;for(let i=0;i<3;i++)s.exploreOnce()}assert.ok(['良い','差は偶然の範囲'].includes(P.state),JSON.stringify(P));assert.equal(P.by,'見込み');assert.ok(P.now.stake>0&&P.was.stake>0);
  // 逆に、悪い値を使い始めていたら、前の値へ戻す
  const c=make(W.slice(0,60));c.append('adopt',{kind:'model',value:{...c.cfg,comb:{...good,tanK:3e8}},change:'悪い見込み'});c.rebuild();c.state.loop.post=[{kind:'buy',prev:good,value:structuredClone(c.cfg.comb),change:'悪い見込み',since:c.state.events.length,done:false}];skip(c,'model','policy');
  let q=60,back=null;while(!back&&q<900){add(c,W.slice(q,q+40));q+=40;const x=c.exploreOnce();if(x.adopt)back=x}
  assert.ok(back);assert.match(back.text,/前の値に戻しました/);assert.deepEqual(c.cfg.comb,good);
});
test('ループ：使い始めた後に悪いと分かったら、すぐ前の値に戻す。版の更新で変えた既定は、採用の基準を動かさない',()=>{
  const W=world(600,{seed:8}),s=old(W.slice(0,60)),good=structuredClone(s.pol),L=s.state.loop;
  s.append('adopt',{kind:'policy',value:{...s.pol,rankBasis:'予想'},change:'悪い案'});s.rebuild();L.post=[{kind:'policy',prev:good,value:structuredClone(s.pol),change:'悪い案',since:s.state.events.length,done:false}];skip(s,'model','policy');
  let k=60,e=null;while(!e&&k<600){add(s,W.slice(k,k+40));k+=40;const x=s.exploreOnce();if(x.adopt)e=x}
  assert.ok(e);assert.equal(e.category,'③直すべきもの');assert.match(e.text,/前の値に戻しました/);assert.equal(s.pol.rankBasis,'割安');assert.equal(L.post[0].state,'悪い');assert.match(s.adoptions.at(-1).change,/^戻した：悪い案/);
  // 基準：自分の採用の外れが多ければ厳しく、無ければ緩める。版の更新の分は数えない
  const run=(posts,first)=>{const x=old(W.slice(0,60));x.state.loop.params=loopParams({postMin:3});x.state.loop.post=[...posts,{kind:'policy',prev:{...structuredClone(x.pol),starQ:[.1,.4,.6,.8]},value:structuredClone(x.pol),change:'買い目の変わらない変更',since:-1,done:false,...first}];skip(x,'model','policy');x.exploreOnce();assert.equal(x.state.loop.post.at(-1).state,'違いなし');return x.state.loop.params.alpha};
  const P=(ok,n,o={})=>Array.from({length:n},()=>({kind:'policy',done:true,ok,change:'案',...o}));
  assert.equal(run(P(true,3)),.075);assert.equal(run(P(false,3)),.025);assert.equal(run(P(false,3,{byVersion:'6.6.0'})),.05);
});
test('ループ：判定は決めた件数がたまるまでしない。採用の余裕が足りなければ、戻るまで待つ。良くなければ使わない',()=>{
  const W=world(400,{seed:9}),s=old(W.slice(0,120)),L=s.state.loop;skip(s,'model','policy');
  L.trials=[{kind:'policy',value:{...s.pol,rankBasis:'予想'},change:'悪い案',since:s.state.events.length,progress:0,need:60}];
  add(s,W.slice(120,160));assert.equal(s.exploreOnce().rest,true);assert.equal(L.trials[0].progress,40,'どの組を買うかだけの案は、買わない区分のレースも材料にする');assert.equal(L.tests,0);
  L.params.wealth=0;L.params.seen=1e9;add(s,W.slice(160,260));assert.equal(s.exploreOnce().rest,true);assert.equal(L.trials[0].wait,true);assert.ok(L.metaLog.some(m=>m.text.startsWith('判定を待つ：悪い案')));
  L.params.wealth=wealthMax(L.params);const e=s.exploreOnce();assert.equal(e.category,'⑤削除すべきもの');assert.match(e.text,/^使わない：悪い案/);assert.equal(L.params.wealth,wealthMax(L.params),'明らかに良くない案の判定では、余裕を使わない');assert.equal(L.trials.length,0);assert.equal(L.tests,1);assert.equal(s.pol.rankBasis,'割安');
});
test('採用の余裕：新しい結果で戻り、上限がある。1回の判定で使う量は基準÷0.5',()=>{
  const P=loopParams({});assert.equal(judgeCost(P),.1);refillWealth(P,100);assert.equal(P.wealth,wealthMax(P));
  P.wealth=0;refillWealth(P,125);assert.ok(Math.abs(P.wealth-25*P.alpha/P.refill)<1e-9);refillWealth(P,10000);assert.equal(P.wealth,wealthMax(P));
  P.wealth=.01;rewardWealth(P);assert.equal(P.wealth,.06);P.wealth=wealthMax(P);rewardWealth(P);assert.equal(P.wealth,wealthMax(P));
});
test('ループ：予想の案は1周に1つずつ調べ、良い手を重ねてまとめ案にする。途中で止めても続きから進む',()=>{
  const s=make(world(25,{seed:12})),L=s.state.loop;
  assert.match(s.exploreOnce().text,/^くせ探し：過去の\d+レースで、材料の掛け合わせ/,'はじめに、残っているくせを探す');assert.equal(s.exploreOnce().category,undefined);const B=L.scan.model;assert.equal(Object.keys(B.rows).length,1);assert.equal(B.total,modelMoves(s.cfg).length);assert.equal(L.scan.policy.step,'待ち','比べられるレースが30に満たないうちは、買い方の案は調べない');assert.match(loopStatus(s).join(),/予想の案を1つずつ調べています。\d+通りのうち1通りが済みました/);
  s.exploreOnce();assert.equal(Object.keys(B.rows).length,2);
  // 残りは調べ終わったことにし、良い手を2つ用意する（値は試験用）
  const M=modelMoves(s.cfg),bad={z:-1,gain:-.1,mean:-.1,sd:.1,n:60,half:[-.1,-.1]};for(const m of M)B.rows[m.id]={change:m.change,...bad};
  B.rows['smooth+']={change:'学習データの控えめさ 4→8',z:3,gain:.01,mean:-1,sd:.03,n:60,half:[.01,.01]};B.rows['stat.depth']={change:'使う着順',z:2,gain:.01,mean:.01,sd:.03,n:60,half:[.01,.01]};B.rows['line+']={change:'前半だけ良い案',z:4,gain:.01,mean:.01,sd:.03,n:60,half:[.03,-.01]};
  const e1=s.exploreOnce();assert.equal(e1.rest,false);assert.deepEqual(B.queue,['stat.depth'],'前半だけ良い案は入れない');assert.equal(B.draft.value.smooth,8);
  // 保存して読み直しても、続きから進む
  const s2=new System(JSON.parse(JSON.stringify(s.state)),{now:()=>s.clock.now});const e2=s2.exploreOnce();assert.ok(e2.category,'結びまで進む');assert.equal(s2.state.loop.scan.model.step,'済み');
  assert.equal(s2.exploreOnce().rest,true);
});
test('ループ：記録が増えたら調べ直す。動かす幅は、どちらに動かしても悪ければ狭く、片方がはっきり良ければ広くする',()=>{
  const W=world(400,{seed:13}),s=make(W.slice(0,200)),L=s.state.loop;skip(s,'model');s.state.loop.params={...s.state.loop.params,first:{level:0,rest:30,step:10,back:.2}};s.exploreOnce();const B=L.scan.policy;assert.equal(B.step,'済み');const n=B.n;L.trials=[];
  for(const [k,z] of [['typeQ1',-1],['starQ0',2]])for(const d of ['+','-'])B.rows[k+d]={change:k,z:d==='+'?z:-2,gain:0,mean:0,sd:1,n:60,half:[0,0]};
  add(s,W.slice(200,230));skip(s,'model');s.exploreOnce();assert.equal(L.scan.policy,B,'2割（40R）増えるまでは調べ直さない');
  add(s,W.slice(230,400));skip(s,'model');for(let i=0;i<4&&L.scan.policy===B;i++)s.exploreOnce();assert.ok(L.scan.policy.n>n);assert.notEqual(L.scan.policy,B);
  assert.ok(L.params.width.typeQ1<widthOf('typeQ1')&&L.params.width.starQ0>widthOf('starQ0'),JSON.stringify(L.params.width));assert.ok(L.metaLog.some(m=>/動かす幅/.test(m.text)));
  assert.ok(horizon(s,'model')>=LOOP_DEFAULTS.horizonMin);
});
test('当たりを減らさない（6.24.0）：回収率の見込みが良くても、当たりの見込みが減る案は、調べる段でも判定の段でも使わない。版で当たりを増やした変更は、戻さない',()=>{
  const W=world(600,{seed:1}),s=old(W.slice(0,300)),L=s.state.loop;s.append('adopt',{kind:'policy',value:{...s.pol,rankBasis:'予想',ptsCap:3},change:'来やすい順に3点'});s.rebuild();L.params=loopParams({hitKeep:.98});skip(s,'model');s.exploreOnce();
  const R=L.scan.policy.rows,x=R['ptsCap.2'];assert.ok(x.hits[1]<x.hits[0]*.98,JSON.stringify(x));assert.ok(x.z>1&&x.half.every(h=>h>0),'2点に減らすと回収率の見込みは良くなる世界 '+x.z);assert.ok(fewerHits(L.params,x));assert.ok(!L.trials.some(t=>t.value.ptsCap<3));
  L.trials=[{kind:'policy',value:{...s.pol,ptsCap:2},change:'点数を減らす',since:s.state.events.length,progress:0,need:60}];L.params.wealth=wealthMax(L.params);add(s,W.slice(300,600));let e;for(let i=0;i<4&&!/点数を減らす/.test(e?.text||'');i++)e=s.exploreOnce();
  assert.match(e.text,/^使わない：点数を減らす/);assert.match(e.text,/当たりの見込みが [\d.]+％→[\d.]+％に減る/);assert.equal(s.pol.ptsCap,3);
  // 後の確かめ：前（2点）の方が回収率の見込みは良くても、当たりが増えていれば戻さない
  const a={kind:'policy',prev:{...s.pol,ptsCap:2},value:structuredClone(s.pol),change:'点数の上限 2点→3点',since:-1,done:false},j=s.judgePost(a);assert.equal(j.state,'当たりは増えた',JSON.stringify(j.hits));assert.equal(j.done,true);
  L.params.hitKeep=0;assert.equal(s.judgePost(a).state,'悪い');
});
test('買い方の比べ方：どの組を買うかだけの案は全部のレースで、どのレースを買うかが変わる案は買ったレースだけで比べる。件数が足りない案は数えない',()=>{
  const s=old(world(120,{seed:17})),ids=evalIds(s),a=comparePolicies(s,s.pol,withPolicyDefaults({...s.pol,ptsCap:1}),ids),b=comparePolicies(s,s.pol,withPolicyDefaults({...s.pol,typeBasis:'混戦度'}),ids);
  assert.equal(a.wide,true);assert.equal(a.n,ids.length);assert.equal(b.wide,false);assert.ok(b.n<ids.length);
  const c=old(world(40,{seed:18}));skip(c,'model');c.exploreOnce();const R=c.state.loop.scan.policy.rows;assert.equal(R['type.混戦度'].few,true,'買ったレースが30に満たないうちは、どのレースを買うかの案は良いと数えない');assert.ok(!R['ptsCap.1'].few);
});
test('ループ：少しずつ計算し、合間にほかの仕事を通す。答えは続けて計算したときと同じ。途中で結果が入っても壊れない',async()=>{
  const W=world(260,{seed:14}),a=old(W.slice(0,220)),b=old(W.slice(0,220));for(const s of [a,b])skip(s,'model');
  let n=0;const x=a.exploreOnce(),y=await b.explore(async()=>{n++},1);assert.ok(n>5,String(n));assert.equal(y.text,x.text);assert.ok(y.busy>0);assert.deepEqual(b.state.loop.scan.policy.rows,a.state.loop.scan.policy.rows);
  const c=old(W.slice(0,220));skip(c,'model');let k=220;await c.explore(async()=>{if(k<260){c.append('import',{from:'途中',races:[W[k++]]});c.rebuild()}},1);assert.equal(c.integrity.ok,true);assert.ok(k>225);assert.equal(c.state.loop.scan.policy.step,'済み');
});
test('前の版からの引き継ぎ：前のループの変数と、判定までの件数が決まっていない案は外し、1回だけ理由を記録に残す',()=>{
  const s=make(world(40,{seed:15})),st=JSON.parse(JSON.stringify(s.state));st.loop.applied=st.loop.applied.filter(x=>x!=='6.18.0-ループ');
  Object.assign(st.loop,{rounds:20687,tests:26,params:{slots:11,steps:{model:8,policy:.125},screens:{model:[true],policy:[]},alpha:.05,wealth:.133,seen:40,maxFresh:200,mv:{},rel:{}},trials:[{kind:'policy',value:{},change:'古い案',since:1,needM:30},{kind:'model',value:{},change:'件数の決まった案',since:1,need:80}]});
  const x=new System(st,{now:()=>T0}),L=x.state.loop;assert.deepEqual(L.trials.map(t=>t.change),['件数の決まった案']);assert.ok(L.metaLog.some(m=>/学習のループを作り直した.*20,687周/.test(m.text)));
  x.exploreOnce();for(const k of ['slots','steps','screens','maxFresh','mv','rel'])assert.equal(L.params[k],undefined,k);assert.equal(L.params.wealth,.133,'採用の余裕は引き継ぐ');assert.ok(L.rounds>=20687);
  const again=new System(JSON.parse(JSON.stringify(x.state)),{now:()=>T0});assert.equal(again.state.loop.metaLog.filter(m=>/作り直した/.test(m.text)).length,1);
  assert.ok(x.summary().learning.vars.length>20);assert.ok(x.exportJSON().自己分析.学習のループ);
});
test('前の版からの引き継ぎ（6.21.0）：前の物差しで調べた予想の案は、1回だけ捨てて調べ直す。買い方の分は残す',()=>{
  const s=make(world(40,{seed:15})),st=JSON.parse(JSON.stringify(s.state));st.loop.applied=st.loop.applied.filter(x=>!x.startsWith('6.21.0'));st.loop.rounds=21059;st.loop.metaLog=[{round:1,text:'帯の中の選び方の既定の変更（Ver.6.17.0）：（前は3連複で来やすい順。実物11レースの締切5分前のオッズで、見込みの回収率 約76%→約84%）'}];st.loop.scan={model:{key:'x',n:40,step:'調べる',rows:{a:{},b:{}}},policy:{key:'y',n:3,step:'待ち'}};
  const x=new System(st,{now:()=>T0}),L=x.state.loop;assert.equal(L.scan.model,undefined);assert.equal(L.scan.policy.step,'待ち');assert.ok(L.metaLog.some(m=>/予想の案の比べ方を変えた.*2通りは調べ直す/.test(m.text)));assert.ok(!L.metaLog.some(m=>m.text.includes('84%')),'代わりの値で出した高すぎる見込みは、記録の文も直す');assert.ok(L.metaLog.some(m=>/約69%→約80%/.test(m.text)));
  // 予想の初めの値の変更は、後検証に登録する：変えた後の結果だけを数え、決めた件数がたまるまで判定しない。悪ければ前の値に戻せる
  const P=L.post.find(a=>a.byVersion==='6.21.0');assert.equal(P.kind,'model');assert.equal(P.since,x.state.events.length);assert.equal(P.prev.use.length,27);assert.deepEqual(P.prev.meta.stack,[]);assert.equal(canonical(P.value),canonical(x.cfg));
  const J=x.postChecks().find(a=>a.change===P.change);assert.equal(J.state,'確かめ中');assert.equal(J.n,0);assert.equal(J.need,150);assert.equal(J.by,'外れ具合');
  {const c=make(world(40,{seed:15}));c.append('import',{from:'試験',races:world(170,{seed:16,from:40})});c.rebuild();const D={...P,since:c.state.events.length-1};const r=c.judgePost(D);assert.equal(r.n,170);assert.ok(['良い','悪い','確かめ中'].includes(r.state),r.state);assert.equal(r.look,150);
    // 重い計算は、合間に画面や自動取得の仕事を通せるように、区切って進む
    const g=c.judgeSteps(D);let k=0,y;while(!(y=g.next()).done)k++;assert.ok(k>40,'区切り '+k);assert.deepEqual(y.value,r)}
  L.scan.model={key:'z',rows:{}};const y=new System(JSON.parse(JSON.stringify(x.state)),{now:()=>T0});assert.ok(y.state.loop.scan.model,'2回目からは何もしない');
});
test('画面へ送る一覧は直近の14日分だけ。成績の集計は全部のレースで数える',()=>{
  const s=make(world(400,{seed:16,every:120}),'2027-01-10T00:00:00Z'),A=s.summary(),B=s.screen();const days=x=>new Set(x.races.map(v=>v.date)).size;
  assert.ok(days(A)>30);assert.equal(days(B),14);assert.equal(B.olderDays,days(A)-14);assert.equal(B.stats.recalc.n,A.stats.recalc.n);
  const v=s.viewOf([...s.races.values()][3]);assert.equal(s.viewOf([...s.races.values()][3]),v,'中身が同じなら作り置きを使う');
});

// ── 6.35.0：まず使ってみる（実行→評価→改善→計画）
test('まず使ってみる：はっきり良い案は待たずに使い始め、新しい結果で確かめる。1つずつ試す',()=>{
  const W=world(900,{seed:1}),s=old(W.slice(0,300));s.append('adopt',{kind:'policy',value:{...s.pol,rankBasis:'予想',valueMix:0},change:'前のやり方'});s.rebuild();skip(s,'model');
  const L=s.state.loop,e=s.exploreOnce();assert.equal(e.adopt,true,e.text);assert.match(e.text,/^まず使い始めた：.*はっきり良いので待たずに使い、新しい結果で悪ければ戻す/);assert.equal(s.pol.rankBasis,'割安');assert.equal(L.trials.length,0);const p=L.post.at(-1);assert.equal(p.first,true);assert.equal(p.done,false);assert.equal(p.prev.rankBasis,'予想');
  assert.equal(s.adoptions.at(-1).evidence?.first??true,true);assert.equal(s.integrity.ok,true);
  const n=s.adoptions.length;for(let i=0;i<6;i++)s.exploreOnce();assert.equal(L.post.filter(a=>a.kind==='policy'&&a.first).length,1,'新しい結果で確かめるまで、次の案は使い始めない');assert.ok(s.adoptions.length>=n);
  let k=300;while(!p.done&&k<900){add(s,W.slice(k,k+40));k+=40;for(let i=0;i<3;i++)s.exploreOnce()}assert.ok(p.done);assert.notEqual(p.state,'悪い',JSON.stringify(p));
  assert.ok(s.postChecks().some(x=>x.first));
});
test('まず使ってみる：先に使った案が新しい結果で悪ければ、前の値へ戻す',()=>{
  const W=world(600,{seed:8}),s=old(W.slice(0,60)),good=structuredClone(s.pol),L=s.state.loop;
  s.append('adopt',{kind:'policy',value:{...s.pol,rankBasis:'予想',valueMix:0},change:'悪い案'});s.rebuild();L.post=[{kind:'policy',prev:good,value:structuredClone(s.pol),change:'悪い案',since:s.state.events.length,done:false,first:true}];skip(s,'model','policy');
  let k=60,e=null;while(!e&&k<600){add(s,W.slice(k,k+40));k+=40;const x=s.exploreOnce();if(x.adopt)e=x}assert.ok(e);assert.match(e.text,/前の値に戻しました/);assert.equal(s.pol.rankBasis,'割安');assert.ok(LOOP_DEFAULTS.first.back>LOOP_DEFAULTS.postP,'先に使った案は、ふつうより早めに戻す');
});
test('はっきり良いと言う基準：調べた案の数で割る。前半と後半の両方で良く、当たりも買うレースも減らないこと',()=>{
  const P=loopParams({}),x={z:3.5,n:60,half:[1,1],hits:[.13,.13],buys:[40,38]};assert.equal(sure(P,x,40),true);assert.equal(sure(P,{...x,z:2.9},40),false,'40通り調べたら、ばらつきの約3倍は要る');assert.equal(sure(P,{...x,z:2.9},10),true);
  assert.equal(sure(P,{...x,half:[2,-.1]},40),false);assert.equal(sure(P,{...x,hits:[.13,.12]},40),false);assert.equal(sure(P,{...x,buys:[40,15]},40),false);assert.equal(sure(P,{...x,n:20},40),false);assert.equal(sure(P,{...x,same:true},40),false);assert.equal(sure(P,{...x,own:{base:.8,cand:.79}},40),false,'買うレースで悪くなる案は使わない');
  assert.equal(sure(P,{...x,won:[18,12,8]},40),false,'本当の当たりがはっきり減る案は、待たずには使わない（6.54.0）');assert.equal(sure(P,{...x,won:[18,16,8]},40),true);
});
test('ほとんど同じ案は1つにまとめ、1つ使い始めたら、残りの案は新しい値を土台に組み直す',()=>{
  const a='まとめ案（4個）：強さ 400→72.73／オッズの上 300→900／初めの値の強さ 10→2.5／合わせる 0.5→0.25',b='まとめ案（3個）：強さ 400→51.61／オッズの上 300→1,200／初めの値の強さ 10→1.818';
  assert.equal(alike(a,b),true);assert.equal(alike(a,'強さ 400→72.73'),false,'一部だけの案は別の案');assert.equal(alike('点数の上限 3点→4点','点数の上限 3点→2点'),false,'向きが逆なら別の案');assert.equal(alike('並べ方 「来やすい順」→「割安な順」','並べ方 「来やすい順」→「人気順」'),false);
  assert.deepEqual(rebase({a:1,b:{c:5,d:2},e:[1,2]},{a:1,b:{c:3,d:2},e:[1,2]},{a:9,b:{c:3,d:8},e:[3,4]}),{a:9,b:{c:5,d:8},e:[3,4]},'案が動かした所（c）だけが残る');
  const W=world(300,{seed:1}),s=old(W);s.append('adopt',{kind:'policy',value:{...s.pol,rankBasis:'予想',valueMix:0},change:'前のやり方'});s.rebuild();skip(s,'model','buy');const L=s.state.loop,T=(ch,change,progress)=>({kind:'policy',value:{...structuredClone(s.pol),...ch},change,since:s.state.events.length,progress,need:100,seen:1e9});
  L.trials=[T({gamiQ:.3},'取りガミ 25％→30％',5),T({gamiQ:.31},'取りガミ 25％→31％',9)];const e=s.exploreOnce();assert.equal(e.adopt,true,e.text);assert.equal(L.trials.length,1);assert.equal(L.trials[0].value.gamiQ,.31,'進んでいる方を残す');assert.equal(L.trials[0].value.rankBasis,'割安','使い始めた分は、残りの案にも入る');assert.ok(L.metaLog.some(m=>/ほとんど同じ案/.test(m.text)));
});
test('当たりの見込みは、実際に買うレースで比べる。買うレースが少ない間は、広く当てはめた値で比べる',()=>{
  const s=make(world(360,{seed:6})),ids=evalIds(s),b={...s.pol,anaQ:.6},x=comparePolicies(s,s.pol,b,ids),o=compareEV(s.yard,s.outcome(s.pol),s.outcome(b),ids);assert.equal(x.wide,true);assert.deepEqual(x.hits,o.hits);assert.ok(x.n>o.n);
  const few=comparePolicies(s,s.pol,b,ids.slice(0,40));assert.equal(few.own,undefined);
});

// ── 6.36.0：休まずに探す
test('休まずに探す：決まった案を調べ終わっても休まず、組み合わせと幅を変えた案を作り続ける。試した数の分だけ、使い始める基準は厳しくなる',()=>{
  const s=make(world(200,{seed:31})),L=s.state.loop;s.state.loop.params=loopParams({first:{level:0,rest:30,step:10,back:.2}});skip(s,'model','policy');const n=L.rounds;let k=0;for(let i=0;i<60;i++){const e=s.exploreOnce();if(e.wander)k++}
  assert.ok(k>=50,'休まない '+k);const W=L.wander;assert.ok(W.by.policy.n>=20&&W.by.buy.n>=20,JSON.stringify([W.by.policy?.n,W.by.buy?.n]));assert.equal(W.by.model?.n,1,'重い予想の案は、たまにだけ');assert.equal(s.adoptions.length,0,'はっきり良いと言えなければ、使い始めない');
  for(const w of Object.values(W.by)){assert.ok(w.elite.length<=LOOP_DEFAULTS.wander.keep);assert.equal(new Set(w.elite.map(e=>e.z)).size,w.elite.length,'同じ答えの案は残さない');for(const e of w.elite){assert.ok(e.z>0&&e.changes.length===e.used.length);assert.equal(new Set(e.used).size,e.used.length,'1つの案で、同じ変数を2度動かさない')}}
  assert.match(loopStatus(s).join(),/休まずに新しい組み合わせの案を探しています（いままでに\d+通り）/);
  const P=loopParams({}),x={z:3.5,n:60,half:[1,1],hits:[.13,.13],buys:[40,38]};assert.equal(sure(P,x,60),true);assert.equal(sure(P,x,2000),false,'たくさん試すほど、厳しくなる');assert.equal(sure(P,{...x,z:4.5},2000),true);
  // 今の値が変わったら、良い案は捨てて、新しい値から探し直す
  s.append('adopt',{kind:'policy',value:{...s.pol,anaQ:.6},change:'試し'});s.rebuild();skip(s,'model','policy');for(let i=0;i<4;i++)s.exploreOnce();assert.ok(L.wander.by.policy.n<=4);assert.equal(L.wander.by.policy.key,scanKey(s,'policy'));
});
test('休まずに探す：本当に良い組み合わせは、見つけて使い始める',()=>{
  const W=world(300,{seed:1}),s=old(W);s.append('adopt',{kind:'policy',value:{...s.pol,rankBasis:'予想',valueMix:0},change:'前のやり方'});s.rebuild();skip(s,'model','policy');
  let e=null;for(let i=0;i<400&&!e?.adopt;i++)e=s.exploreOnce();assert.ok(e.adopt,'見つける');assert.match(e.text,/^まず使い始めた/);assert.equal(s.state.loop.post.at(-1).first,true);assert.equal(s.integrity.ok,true);
});
test('席のゆずり合い（6.59.0）：席がうまっていたら、判定がずっと先の案が、半分より早く分かる案にゆずる。大差が無ければゆずらない',()=>{
  const s=old(world(120,{seed:3})),L=s.state.loop,H=horizon(s)/loopParams(L.params).horizonDays,T=(n,need,progress=0,kind='policy')=>({kind,change:n,need,progress,screen:{wide:true}});
  L.trials=[T('あ',10*H),T('い',60*H,5*H),T('う',20*H),T('え',90*H,0,'model')];assert.equal(yuzuru(s,'policy','新しい案',40*H,true),null,'40日と55日では、ゆずらない');assert.equal(yuzuru(s,'policy','新しい案',9*H,true).change,'い');assert.deepEqual(L.trials.map(t=>t.change),['あ','う','え']);assert.match(L.metaLog.at(-1).text,/席をゆずった：い（判定まであと約55日）→ 新しい案（約9日）/);assert.equal(yuzuru(s,'policy','次の案',1,true),null,'席があいていれば、何もしない');
});
