// くせ探し（6.62.0、core/kuse.mjs・core/loop.mjs の kuseRound）の試験：隠したくせを自分で見つけ、無いときは見つけず、確かめてから使い始め、またはじめから探す
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Kuse,withKake,narabe,danOf,nameOf} from '../core/kuse.mjs';
import {StatModel,STAT_FEATURES,RIN_SOZAI,rinSozai,statFeatures,PAY_W} from '../core/stat.mjs';
import {OtoStat,SOZAI as OTO} from '../auto/enjin.mjs';
import {FuneStat,SOZAI as FUNE,ITEMS} from '../fune/enjin.mjs';
import {KeibaStat,SOZAI as KEIBA,ITEMS as KITEMS} from '../keiba/enjin.mjs';
import {context,sportOf,newStats,withDefaults} from '../core/engines.mjs';
import {System,emptyState,loopParams} from '../core/system.mjs';
import {scanKey,loopStatus,kuseView} from '../core/loop.mjs';
import {modelMoves} from '../core/moves.mjs';
import {newBrain} from '../core/brain.mjs';
import {plant,fits,makeTane} from '../core/tane.mjs';
import {fold,unfold} from '../core/utsushi.mjs';
import {sha256} from '../core/sha256.mjs';
import {rng} from '../core/explore.mjs';
import {world} from './world.mjs';
const go=g=>{let x;while(!(x=g.next()).done);return x.value};

// 作り物の記録：素材は6つ（はじめの3つは、もう材料に入っている）。強さ＝a−.6b＋（隠したくせ）
const NAMES=['あ','い','う','え','お','か'];
function tsukuru(seed,n,kuse=()=>0,G=[1,.8,.7]){
  const R=rng(seed),N=()=>Math.sqrt(-2*Math.log(1-R()))*Math.cos(2*Math.PI*R()),K=new Kuse(NAMES,{base:3});
  for(let r=0;r<n;r++){const Q=Array.from({length:6},()=>Float64Array.from([N(),N(),N(),N(),+(R()<.3),N()])),s=Q.map(q=>q[0]-.6*q[1]+kuse(q)),out=new Set(),O=[];
    for(let t=0;t<3;t++){const e=s.map((v,i)=>out.has(i)?0:Math.exp(G[t]*v)),z=e.reduce((a,b)=>a+b,0);let u=R()*z,y=-1;for(let i=0;i<6;i++){if(out.has(i))continue;y=i;if((u-=e[i])<0)break}O.push(y);out.add(y)}
    K.add({X:Q.map(q=>q.slice(0,3)),O,G},Q,r<n/2?0:1)}
  return K;
}
const FIRST={mu:new Float64Array(3),P:[1,1,1]};
test('隠したくせを、掛け合わせの中から見つける。向きと大きさも合う。1つだけの形も、同じように見つける',()=>{
  const a=go(tsukuru(1,1500,q=>.4*q[3]*q[4]).steps(FIRST));assert.equal(a.n,1500);assert.ok(a.tried>=20,String(a.tried));assert.equal(nameOf(a.all[0].pair),'え×お',JSON.stringify(a.all));assert.ok(Math.abs(a.all[0].w-.4)<.15,String(a.all[0].w));assert.ok(a.all[0].h.every(h=>h>2.5));
  const b=go(tsukuru(2,1500,q=>-.35*q[5]).steps(FIRST));assert.deepEqual(b.all[0].pair,['か',null]);assert.ok(b.all[0].z<-4&&Math.abs(b.all[0].w+.35)<.12);
  // 0か1の素材は、2回掛けても同じ値。同じ中身の候補は1つだけ残す
  const c=go(tsukuru(3,1500,q=>.6*q[4]).steps(FIRST)).all.map(x=>nameOf(x.pair));assert.equal(c[0],'お');assert.ok(!c.includes('お×お'));
});
test('くせが無ければ、ほとんど見つけない（60回に3回まで）。前半だけのくせは選ばない。もう材料に入っているものの重みのずれは、くせと見まちがえない',()=>{
  let hit=0;for(let s=0;s<60;s++)if(go(tsukuru(100+s,400).steps(FIRST)).all.length)hit++;assert.ok(hit<=3,String(hit));
  let n=0;const half=go(tsukuru(4,1600,q=>n++<4800?.5*q[3]*q[5]:0).steps(FIRST));assert.ok(!half.all.some(x=>nameOf(x.pair)==='え×か'),JSON.stringify(half.all));
  // 初めの値がまるでちがっていても（重みが逆向き）、全部のレースに合わせ直してから調べる
  assert.equal(go(tsukuru(5,1500).steps({mu:Float64Array.from([-1,1,1]),P:[1,1,1]})).all.length,0);
});
test('途中で手を止められる。使わない材料（1e9）は、合わせ直しに入れない。もう足した組は、候補にしない',()=>{
  const K=tsukuru(6,1200,q=>.4*q[3]*q[4]);let n=0;const g=K.steps(FIRST);while(!g.next().done)n++;assert.ok(n>30,String(n));
  const skip=tsukuru(6,1200,q=>.4*q[3]*q[4]);skip.skip.add('え×お');assert.ok(!go(skip.steps(FIRST)).all.some(x=>nameOf(x.pair)==='え×お'));
  const off=tsukuru(7,1500);off.off.add(0);const r=go(off.steps({mu:new Float64Array(3),P:[1e9,1,1]}));assert.deepEqual(r.all[0].pair,['あ',null],'外してある材料が効いていれば、見つける');
  const d=danOf([1,0,-1,.5],{O:[0,3],G:[1,.8],dead:[2]});assert.ok(d.every(t=>Math.abs([...t.p].reduce((a,b)=>a+b,0)-1)<1e-9&&t.p[2]===0));assert.equal(d[1].p[0],0);
});
test('足した掛け合わせの列：知らない名前は0。学んだ数値は、列が増えても減っても、並びが変わっても、同じものの所へ移る',()=>{
  const X=[Float64Array.from([1,2]),Float64Array.from([3,4])],Q=[[1,2,5],[3,4,6]],Y=withKake(X,[['か','い'],['い',null],['い','う'],['無い名前',null]],['か','い','う'],Q);assert.deepEqual(Y.map(y=>[...y]),[[1,2,2,2,10,0],[3,4,12,4,24,0]]);
  const m={mu:Float64Array.from([1,2,30,40]),P:[[1,.1,.3,.4],[.1,2,.5,.6],[.3,.5,3,.7],[.4,.6,.7,4]]},f=()=>({mu:new Float64Array(5),P:Array.from({length:5},(_,i)=>Array.from({length:5},(_,j)=>i===j?9:0))}),r=narabe(m,2,[['a','b'],['c',null]],f(),3,[['c',null],['d','e']]);
  assert.deepEqual([...r.mu],[1,2,0,40,0]);assert.deepEqual(r.P[3],[.4,.6,0,4,0]);assert.deepEqual(r.P[2],[0,0,9,0,0]);
});

// ── 4つの競技の素材
//  [名前の並び, いま材料に入っている数, 6.62.0で入っていた数, 6.62.0の素材の数（うしろの分）, 前の分の指紋, うしろの分の指紋]
const sozaiOf={競輪:[RIN_SOZAI,STAT_FEATURES.length,26,38,'7794f3bb1e88','47049a40ef8a'],オート:[OTO,21,21,27,'550ff1cf8797','9275b2bebce4'],競艇:[FUNE,ITEMS.length,37,29,'46a03e93c785','2bc84c29b28b'],中央競馬:[KEIBA,KITEMS.length,39,29,'bedcd7901821','b25771c2d993']};
//  6.67.0：中央競馬の「前走から2週以内」「関西の馬」は、うしろの分から、いつも使う項目へ移した（名前は同じなので、学んだ数値も、足した材料も、そのまま続く）
test('素材の名前は、あとから変えない（足した材料は、名前で控えに残るため）。増やすときは、うしろに足す',()=>{
  for(const [k,[names,base,b0,n,x,y]] of Object.entries(sozaiOf)){const h=a=>sha256(a.join('|')).slice(0,12);assert.equal(new Set(names).size,names.length,k+'に同じ名前がある');assert.ok(names.every(x=>!/[.×|]/.test(x)||STAT_FEATURES.includes(x)),k);assert.deepEqual([h(names.slice(0,b0)),h(names.slice(base,base+n))],[x,y],k+'の素材の名前か並びが変わった');assert.ok(!/オッズ|人気|票/.test(names.join()),k+'の素材に市場が入っている')}
  for(const x of ['前走から2週以内','関西の馬'])assert.ok(KITEMS.includes(x),x);assert.equal(sha256(KITEMS.slice(0,26).join('|')).slice(0,12),'ce2c73f43571','はじめの26項目は、6.55.0から同じ並び');
});
test('競輪の素材：名前と数がそろい、どれも数。直近の着×差しの多さが、材料に入っている。払戻とみんなの見方が使う項目の数は、はじめの学びと同じ',()=>{
  const r=world(3,{seed:4})[1];r.riders[2].recent=[1,7,7];r.riders[3].linePos=3;const c=context({...r,scratched:[]},{...r.weather,wind:5}),Q=rinSozai(c),at=n=>RIN_SOZAI.indexOf(n);assert.ok(Q.every(q=>q.length===RIN_SOZAI.length&&[...q].every(Number.isFinite)));assert.equal(Q[2][at('直前が1着')],1);assert.equal(Q[3][at('3番手')],1);assert.equal(Q[0][at('風')],1.5);assert.equal(PAY_W,25);
  const X=statFeatures(r,r.weather),i=STAT_FEATURES.indexOf('直近の着×差しの多さ');assert.equal(X[0].length,STAT_FEATURES.length);const z=k=>{const v=r.riders.map(k),m=v.reduce((a,b)=>a+b,0)/v.length,s=Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/v.length);return v.map(x=>(x-m)/s)},a=z(b=>b.form),b=z(b=>b.sashi);X.forEach((x,j)=>assert.ok(Math.abs(x[i]-a[j]*b[j])<1e-9));
});
test('前の版が学んだ数値（はじめの学び）を、そのまま使い続けられる。掛け合わせを足した形でも同じ。足した項目だけ0から学ぶ',()=>{
  for(const [name,sport] of [['keirin',null],['auto','auto']]){const T=JSON.parse(fs.readFileSync(new URL('../core/tane/'+name+'-20261228.json',import.meta.url),'utf8')),kake=sport?[['車番の大きさ','濡れた走路']]:[['3番手','風']],pol={ownAna:12,noOdds:true};
    for(const K of [null,kake]){const cfg=withDefaults({...(sport?{sport}:{}),...(K?{stat:{kake:K}}:{})}),B=plant(newBrain({cfg,pol}),T);assert.ok(B.planted.got.includes('stats'),name+(K?'＋':'')+JSON.stringify(B.planted.got));const S=B.mem.stats[1],mu=(S.m||S).mu,old=T.parts.stats[1].v.m?.v?.mu?.f||T.parts.stats[1].v.m?.mu?.f||T.parts.stats[1].v.mu.f;assert.equal(+mu[0].toPrecision(6),+old[0].toPrecision(6));if(K||!sport)assert.equal(mu.at(-1),0,'足した項目は0から');assert.equal((S.m||S).P.length,mu.length);
      // 写しに残して戻しても同じ
      const u=unfold(fold(S));assert.deepEqual((u.m||u).mu,mu)}}
  // 形がちがえば「合わない」と分かる（競艇・競馬は、学び直してから使う）
  const pol={ownAna:12,noOdds:true},A=newBrain({cfg:withDefaults({sport:'fune'}),pol}),B=newBrain({cfg:withDefaults({sport:'fune',stat:{kake:[['風','A1']]}}),pol}),T=makeTane(A,{id:'x',sport:'fune',races:1,until:'2026-12-01'});assert.equal(fits(T,A),true);assert.equal(fits(T,B),false);assert.equal(T.signs.kake,undefined);
});
test('模型の形：掛け合わせを足すと列が増え、外すと元どおり。くせ探しに渡す形は、来た順番と段ごとの効きだけ',()=>{
  const r=world(2,{seed:8})[0],c=context({...r,scratched:[2]},r.weather),n=STAT_FEATURES.length,M=new StatModel({kake:[['得点','風']]}),fin=[3,2,1,4,5].map((x,i)=>({n:x,rank:String(i+1)}));assert.equal(M.mu.length,n+1);assert.equal(M.rows(c,statFeatures(r,r.weather))[0].length,n+1);assert.equal(M.summary().weights.at(-1).name,'得点×風');
  const k=M.kata(c,fin);assert.deepEqual([k.O,k.G,k.dead],[[2,0,3],[1,1,1],[1]],'欠車は、はじめから外す');assert.equal(M.kata(c,fin.slice(0,2)),null);assert.equal(M.hajime().P.length,n+1);
  M.update(c,'1-3-4',fin);const w=M.mu.slice();M.grow([]);assert.equal(M.mu.length,n);assert.equal(M.mu[0],w[0]);assert.equal('kake' in M.o,false);M.grow([['得点','風']]);assert.equal(M.mu[n],0);assert.equal(M.mu[3],w[3]);
  for(const C of [FuneStat,KeibaStat]){const a=new C(),b=new C({kake:[]});assert.deepEqual(a,b);const d=new C({kake:[['a','b']]});assert.equal(d.mu.length,a.mu.length+1);d.mu[1]=.5;d.grow([]);assert.equal(d.mu.length,a.mu.length);assert.equal(d.mu[1],.5)}
  const o=new OtoStat({kake:[['車の数',null]]});o.grow([]);assert.deepEqual(o.m.mu.length,new OtoStat().m.mu.length);
});
test('案の並べ方：見つけたくせは「足す」案に、もう足した材料は「外す」案になる。外してあった材料は、足さずに戻す',()=>{
  const M=modelMoves(withDefaults({}),{},[['得点','風'],['3番手',null]]);assert.deepEqual(M.filter(m=>/kake/.test(m.id)).map(m=>m.change),['材料に「得点×風」を足す（くせ探し）','材料に「3番手」を足す（くせ探し）']);const v=M.find(m=>m.id==='stat.kake+得点×風').value;assert.deepEqual(v.stat.kake,[['得点','風']]);
  const N=modelMoves(v,{},[['得点','風']]).filter(m=>/kake/.test(m.id));assert.deepEqual(N.map(m=>m.change),['自分で足した材料「得点×風」を外す']);assert.equal('kake' in N[0].value.stat,false,'最後の1つを外したら、元の形と同じになる');
  const F=withDefaults({sport:'fune'});F.stat.off=[5,9];const B=modelMoves(F,{},[[ITEMS[9],null],[ITEMS[3],null],['風','A1']]).filter(m=>/kake/.test(m.id));assert.deepEqual(B.map(m=>m.id),['stat.kake+モーター','stat.kake+風×A1']);assert.deepEqual(B[0].value.stat.off,[5]);assert.equal(B[0].value.stat.kake,undefined);
});

// ── 学習のループ（競輪の作り物の記録で、通し）
const T0='2026-12-06T00:00:00Z';
// 結果を「得点＋勝率×2連対率」で決め直す（勝率と2連対率は、1つずつでは効かない）
function kakushi(L,b,seed=5){const R=rng(seed);return L.map(r=>{const z=k=>{const v=r.riders.map(x=>x[k]),m=v.reduce((a,b)=>a+b,0)/v.length,s=Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/v.length)||1;return v.map(x=>(x-m)/s)},a=z('score'),w=z('win'),t=z('top2'),s=a.map((x,i)=>.7*x+b*w[i]*t[i]),left=r.riders.map((x,i)=>i),O=[];while(left.length){const e=left.map(i=>Math.exp(s[i]));let u=R()*e.reduce((p,q)=>p+q,0),j=0;while(j<left.length-1&&(u-=e[j])>=0)j++;O.push(left.splice(j,1)[0])}
  return {...r,result:{...r.result,k:O.slice(0,3).map(i=>i+1).sort((p,q)=>p-q).join('-'),finish:O.map((i,j)=>({rank:String(j+1),n:i+1}))}}})}
const make=L=>{const c={now:T0},s=new System(emptyState(T0),{now:()=>c.now});s.append('import',{from:'試験',races:L});s.rebuild();s.clock=c;s.state.loop.tenken={n:1e9,ver:s.ver,bad:{},did:[],log:[]};s.gaiin=()=>({causes:[]});return s};
const sumi=s=>{const S=s.state.loop.scan||(s.state.loop.scan={});for(const k of ['policy','buy'])S[k]={key:scanKey(s,k),n:1e9,step:'済み',rows:{}}};
test('学習のループ：残っているくせを自分で見つけ、36エンジン全部で確かめてから使い始める。使い始めたら、新しい形で、またはじめから探す',()=>{
  const s=make(kakushi(world(320,{seed:31}),.75)),L=s.state.loop,texts=[];
  for(let i=0;i<12&&!s.cfg.stat?.kake;i++){sumi(s);const e=s.exploreOnce();texts.push(e.text);if(i===0){assert.match(e.text,/^くせ探し：過去の320レースで、材料の掛け合わせ[\d,]+通りを一度に調べた。残っているくせ \d個：.*勝率×2連対率/);assert.match(loopStatus(s).join(),/くせ探しで見つけた、残っているくせを足して/);assert.equal(kuseView(s).list[0].state,'これから確かめる')}}
  assert.deepEqual(s.cfg.stat.kake?.[0],['勝率','2連対率'],texts.join('\n'));const a=s.adoptions.at(-1);assert.match(a.change,/材料に「勝率×2連対率」を足す（くせ探し）/);assert.ok(a.evidence.z>2&&a.evidence.gain>0);assert.equal(s.verify().ok,true);assert.ok(L.post.some(p=>!p.done&&/くせ探し/.test(p.change)),'使った後も、新しい結果で確かめる');
  // 新しい形で、もう一度はじめから探す。同じくせは、もう残っていない
  sumi(s);const e=s.exploreOnce();assert.match(e.text,/^くせ探し/);assert.ok(!L.kuse.list.some(x=>nameOf(x.pair)==='勝率×2連対率'));assert.deepEqual(kuseView(s).add,s.cfg.stat.kake.map(nameOf));assert.match(JSON.stringify(s.screen().learning.vars),/自分で見つけて足した項目 勝率×2連対率/);assert.ok(s.screen().learning.stat.weights.some(w=>w.name==='勝率×2連対率'&&w.w>0));
  // 読み直しても、同じ形・同じ予想
  const s2=System.restore(JSON.parse(JSON.stringify(s.exportJSON())),{now:()=>T0});assert.deepEqual(s2.cfg.stat.kake,s.cfg.stat.kake);assert.deepEqual([...s2.brain.derived.values()].slice(-3).map(d=>[...d.lite.q]),[...s.brain.derived.values()].slice(-3).map(d=>[...d.lite.q]));
});
test('学習のループ：くせが無ければ、何も足さずに、いつもの案を調べる。途中で起動し直しても、続きから確かめる。良くならないものは、くせがはっきりするまで、もう確かめない',()=>{
  const s=make(world(120,{seed:41})),L=s.state.loop;sumi(s);assert.match(s.exploreOnce().text,/はっきり残っているくせは無かった/);assert.equal(L.kuse.open,true);const e=s.exploreOnce();assert.equal(e.rest,false);assert.equal(Object.keys(L.scan.model.rows).length,1,'続けて、いつもの案を調べる');assert.equal(L.kuse.open,false);
  // 効かないものが見つかったことにする（試験用）
  L.kuse={...L.kuse,list:[{pair:['ギア','年齢'],z:4.2,h:[3,3],w:.1}],rows:{},open:true};delete s._kuse;const s2=new System(JSON.parse(JSON.stringify(s.state)),{now:()=>T0});s2.gaiin=()=>({causes:[]});sumi(s2);s2.state.loop.tenken={n:1e9,ver:s2.ver,bad:{},did:[],log:[]};
  assert.match(s2.exploreOnce().text,/材料に「ギア×年齢」を足す/);const e2=s2.exploreOnce();assert.match(e2.text,/^くせ探し：見つけたくせを足/);assert.equal(s2.cfg.stat?.kake,undefined);assert.equal(kuseView(s2).list[0].state==='これから確かめる',false);assert.equal(s2.state.loop.kuse.open,false);
  assert.doesNotMatch(s2.exploreOnce().text||'',/^くせ探し/);
});
