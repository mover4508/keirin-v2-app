// 古い記録を縮めて持つ仕組み（7.2.0、core/shimau.mjs）：縮めても、記録・控え・画面・学びが、1文字も1けたも変わらないこと
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import v8 from 'node:v8';
import {keirinHi,tmp} from './hi.mjs';
import {world} from './world.mjs';
import {System,emptyState} from '../core/system.mjs';
import {tsumeKata,tabaneru,dokomade,yukkuri,utsusu} from '../core/shimau.mjs';
import {liteH,erabu} from '../core/hou.mjs';
import {poissonBinomLower} from '../core/stats.mjs';
import {goukeiP} from '../core/pdca.mjs';
import {seisan,houOf} from '../core/houshiki.mjs';
import {ichiran} from '../core/kumiai.mjs';
import {sha,TSUME} from '../store.mjs';
System.guard=true;
const plain=x=>JSON.stringify(x,(k,v)=>v instanceof Map?[...v]:ArrayBuffer.isView(v)?Array.from(v,n=>Number.isFinite(n)?n:String(n)):v),fuda=o=>Object.keys(o).filter(k=>Object.getOwnPropertyDescriptor(o,k).get);
// 縮める前と後で、同じでなければならない物の全部
const zenbu=(s,x)=>({書き出し:JSON.stringify(s.exportJSON()),画面:(s._gamen=null,JSON.stringify(s.screen())),くわしい:JSON.stringify([...s.races.keys()].map(id=>x?x.detail(id):s.detail(id))),学び:plain(s.brain.derived),検査:JSON.stringify(s.verify()),決まり:JSON.stringify(s.kimari()),番号:JSON.stringify([...s.races.keys()])});
function onaji(s,x,name){
  const a=zenbu(s,x),r0=s.rebuilt,g0=s.gen,n=s.katazuke(-1);assert.ok(n>0,name+'：縮めた '+n);s.rebuild();assert.equal(s.rebuilt,r0,name+'：学び直さない');assert.equal(s.gen,g0);
  const b=zenbu(s,x);for(const k of Object.keys(a))assert.ok(a[k]===b[k],name+'：'+k+'が、縮める前と同じ');assert.equal(s.katazuke(-1),0,name+'：2回目は、することが無い');return n;
}
test('1日動かした記録を縮めても、控え・画面・くわしい中身・学び・指紋の検査は、1文字も変わらない。縮めたあとに入った結果の直しも、正しく数える',async t=>{
  for(const [name,x,to] of [['競輪',keirinHi(t,{rounds:8}),'22:00']]){
    await x.until(to);const s=x.sys;onaji(s,x,name);
    const R=[...s.races.values()],old=R.find(r=>r.result?.kind==='normal'&&r.frozen?.tickets.length);assert.ok(fuda(old.frozen).includes('hantei'),name+'：判別の見比べは、しまってある');if(old.riders.length)assert.ok(fuda(old).includes('riders'));assert.ok(!fuda(old.frozen).includes('tickets')&&!fuda(old.result).includes('pays'),'よく使う物は、ひらいたまま');
    // 縮めたあとに、結果の直しが入る
    const id=old.id,y=structuredClone(x.detail(id)),win=old.frozen.tickets[0].k,h=s.summary().hou.all;s.append('result-fix',{id,result:{...old.result,pays:[...(old.result.pays||[]).filter(p=>p[0]!==win),...(/^\d/.test(win)?[]:[[win,1230]])],...(/^\d/.test(win)?{k:win,pay:1230}:{})},note:'試し'});s.rebuild();
    const v=x.detail(id);assert.equal(v.status,'的中',name);assert.ok(v.back>=1230);assert.equal(v.riders.length,y.riders.length);assert.deepEqual(v.hantei,y.hantei);assert.equal(s.summary().hou.all.n,h.n);assert.equal(s.verify().ok,true);
    const z=s.constructor.restore(JSON.parse(JSON.stringify(s.exportJSON())),{now:x.now});assert.deepEqual(z.summary().hou.all,s.summary().hou.all,name+'：縮めた記録の控えから戻しても同じ');assert.equal(plain(z.brain.derived),plain(s.brain.derived));
  }
});
test('縮めた記録で、学習のループ・学びの写し・後からの補いが、縮めないときと同じ答えになる。締切前の予想がいくつもあるレースも',()=>{
  const now=()=>'2026-12-20T00:00:00Z',W=world(260,{seed:11,shiki:true}),born=()=>{const s=new System(emptyState(now()),{now});s.append('import',{from:'試験',races:structuredClone(W.slice(0,60))});for(const r of structuredClone(W.slice(60))){const {result,...q}=r;q.sourcePages={card:'架空の表 '+'0123456789 '.repeat(90)};s.append('predict',{race:{...q,at:new Date(Date.parse(q.close)-36e5).toISOString(),frozen:s.handan(q)}});if(+q.id.split('|')[3]%2)s.append('update',{race:{...q,frozen:s.handan(q)}});s.append('result',{id:q.id,result})}s.rebuild();return s};
  const a=born(),b=born(),bytes=s=>s.state.events.reduce((n,e)=>n+(fuda(e).includes('data')?0:JSON.stringify(e.data).length),0),n0=bytes(b);onaji(b,null,'架空の260レース');assert.ok(bytes(b)<n0/20,'ひらいたままの出来事 '+bytes(b)+' / '+n0);
  const v=[...b.races.values()].find(r=>r.versions?.length);assert.ok(fuda(v.versions[0]).includes('riders'),'前の予想も縮める');assert.deepEqual(utsusu(v,'versions'),(({versions,...q})=>q)({...v}));assert.ok(fuda(utsusu(v)).includes('riders'),'写しは、ひらかずに分け合う');
  // 学習のループ：同じ順に、同じ案を試し、同じ答えになる
  for(let i=0;i<12;i++){const p=a.exploreOnce(),q=b.exploreOnce();assert.deepEqual([q.adopt,q.rest,q.text],[p.adopt,p.rest,p.text])}assert.equal(JSON.stringify(b.state.loop),JSON.stringify(a.state.loop));
  // 学びの写し：縮める前の写しが、縮めたあとの起動にも使える（中身の指紋が同じ）
  const x=a.stash(sha),y=b.stash(sha);assert.ok(x.n>=100);assert.deepEqual([y.key,y.n,y.sum()],[x.key,x.n,x.sum()]);const w=v8.deserialize(v8.serialize({key:x.key,n:x.n,sum:x.sum(),brain:x.brain()})),c=new System(JSON.parse(JSON.stringify(b.state)),{now,stash:{...w,digest:sha}});assert.equal(c.woke,x.n);assert.equal(plain(c.brain.derived),plain(b.brain.derived));assert.ok(fuda([...c.brain.derived.values()][5].lite.hou).includes('list'),'写しから起きても、表はたたんで持つ');
  // 後からの補い（並び・着順）
  const id=[...a.races.values()][70].id;for(const s of [a,b]){s.append('fill',{id,groups:[[1,2,3],[4,5],[6,7]],closing:{odds:{'1-2-3':9.5},votes:100}});s.append('result-fix',{id,result:{...s.races.get(id).result,pay:4560},note:'試し'});s.rebuild()}assert.equal(plain(b.brain.derived),plain(a.brain.derived));assert.equal(b.races.get(id).result.pay,4560);assert.equal(JSON.stringify(b.screen()),JSON.stringify(a.screen()));
});
test('縮める範囲：新しいレースの出来事の手前まで。毎日少しずつ進む。1文字でも違えば縮めない。縮め方が無いところ（画面の中だけで動くとき）では、何もしない',async t=>{
  let clock='2026-12-10T00:00:00Z';const now=()=>clock,W=world(400,{seed:3,every:30,shiki:true}),s=new System(emptyState(clock),{now});for(const r of structuredClone(W)){const {result,...q}=r;s.append('predict',{race:{...q,frozen:s.handan(q)}});s.append('result',{id:q.id,result})}s.rebuild();
  const fukai=()=>s.state.events.filter(e=>fuda(e).includes('data')).length,hi=()=>new Set([...s.races.values()].filter(r=>fuda(r).includes('riders')).map(r=>r.date));const text=JSON.stringify(s.state.events);
  assert.equal(dokomade(s.state.events,0,'2026-12-01'),0);let n=0;for(const day of ['2026-12-05','2026-12-06','2026-12-06','2026-12-08']){clock=day+'T01:00:00Z';const k=await yukkuri(s,async()=>{n++});assert.ok(k>0||day==='2026-12-06');}assert.ok(n>=5);
  assert.deepEqual([...hi()].sort(),['2026-12-01','2026-12-02','2026-12-03','2026-12-04'],'3日より前だけ');assert.ok(fukai()>300&&fukai()<s.state.events.length);assert.equal(JSON.stringify(s.state.events),text);assert.equal(s.verify().ok,true);
  // 縮めた物が、もとに戻らないとき・形の違う出来事
  const ev=structuredClone(JSON.parse(text)).slice(0,10),mae=JSON.stringify(ev),ok={tsumeru:t=>zlib.deflateRawSync(Buffer.from(t)),hodoku:b=>zlib.inflateRawSync(b).toString()};
  try{tsumeKata({...ok,hodoku:b=>ok.hodoku(b).replace('架','')+' '});assert.equal(tabaneru(ev,0,10),null);tsumeKata(null);assert.equal(tabaneru(ev,0,10),null);const c=new System({format:s.state.format,events:JSON.parse(text)},{now:()=>'2026-12-30T00:00:00Z'});assert.equal(c.katazuke(0),0);assert.equal(c.verify().ok,true);assert.equal(JSON.stringify(c.state.events),text);
    tsumeKata(ok);assert.equal(tabaneru([...ev.slice(0,3),{...ev[3],memo:1}],0,4),null);assert.equal(tabaneru(ev,0,10).length,10);assert.equal(JSON.stringify(ev),mae)}finally{tsumeKata(TSUME)}
});
test('たくさんのレースでも速い計算に替えた所は、前の計算と同じ答え：たたんだ表・照合・検定・見込みの合計',()=>{
  const s=new System(emptyState('2026-12-20T00:00:00Z'),{now:()=>'2026-12-20T00:00:00Z'});s.append('import',{from:'試験',races:structuredClone(world(80,{seed:4,shiki:true}))});s.rebuild();
  for(const d of [...s.brain.derived.values()].slice(20,40)){const H0=d.lite.hou;assert.deepEqual(erabu(H0,s.pol),erabu(liteH(H0),s.pol),'競輪');const Z=ichiran(H0.nerai),{nerai,yomi,...H1}={...H0};void nerai;void yomi;const H=liteH({...H1,sport:'auto',list:['W','Q','E','R','S'].map(h=>{const J=[...Z.k.keys()].filter(i=>houOf(Z.k[i])===h).sort((a,b)=>Z.p[b]-Z.p[a]);return {h,k:J.map(i=>Z.k[i]),p:Float32Array.from(J,i=>Z.p[i]),y:Float32Array.from(J,i=>Z.y[i]),e:Float32Array.from(J,i=>Z.e[i]),sg:.4}})}),A={...H},B=liteH(A);assert.deepEqual(fuda(H),['p3','list']);assert.equal(plain(A),plain(B));assert.deepEqual(erabu(A,s.pol),erabu(B,s.pol));assert.ok(A.list.every(L=>L.k.length===L.p.length&&L.k.length<=12&&L.p.every((p,i)=>!i||p<=L.p[i-1])));const w=structuredClone(A.list[0].k);H.list=A.list.slice(0,1);assert.deepEqual(H.list[0].k,w);assert.deepEqual(fuda(H),['p3'],'入れ直せば、ふつうの項目に戻る')}
  // 検定：見込みの近くだけを計算しても、全部を計算したときと同じ
  const g=(ps,k)=>{const d=new Float64Array(k+1);d[0]=1;ps.forEach((p,i)=>{for(let j=Math.min(i+1,k);j>=1;j--)d[j]=d[j]*(1-p)+d[j-1]*p;d[0]*=1-p});return Math.min(1,d.reduce((a,b)=>a+b,0))};let r=3;const u=()=>(r=r*16807%2147483647)/2147483647;
  for(const n of [5,60,700,2500]){const ps=Array.from({length:n},()=>.1+.8*u()),m=ps.reduce((a,b)=>a+b,0);for(const k of [0,Math.floor(m*.8),Math.floor(m),Math.ceil(m+2*Math.sqrt(n)/2),n])assert.ok(Math.abs(poissonBinomLower(ps,k)-g(ps,k))<1e-12,n+' '+k)}
  // 見込みの合計：何万回も試したときとの差は、1％より小さい
  const rows=Array.from({length:300},()=>({sim:Array.from({length:1+Math.floor(2*u())},()=>{const p=.05+.4*u();return {p,pay:Math.max(100,85/p)}})})),mean=rows.reduce((a,x)=>a+x.sim.reduce((b,t)=>b+t.p*t.pay,0),0);for(const f of [.93,1,1.06]){let le=0;for(let i=0;i<20000;i++){let b=0;for(const x of rows){let q=u(),c=0;for(const t of x.sim){c+=t.p;if(q<c){b+=t.pay;break}}}if(b<=mean*f)le++}assert.ok(Math.abs(goukeiP(rows,mean*f)-le/20000)<.015,f+' '+goukeiP(rows,mean*f)+' '+le/20000)}
  // 照合：同着・返還・払戻の無い方式
  const f=[{rank:'1',n:3},{rank:'2',n:1},{rank:'3',n:5}],N={kind:'normal',k:'1-3-5',pay:900,finish:f,pays:[['T:3',210],['W:1-3',150]]};
  assert.deepEqual(seisan(N,[{k:'T:3'},{k:'W:1-3'},{k:'1-3-5'}]),{hit:true,back:1260,known:true});assert.deepEqual(seisan(N,[{k:'E:3>1'}]),{hit:false,back:0,known:false},'当たっていそうだが、払戻が分からない');assert.deepEqual(seisan(N,[{k:'E:1>3'}]),{hit:false,back:0,known:true},'着順で、外れと分かる');
  assert.deepEqual(seisan({...N,refund:[7]},[{k:'W:3-7'}]),{hit:false,back:100,known:true});assert.deepEqual(seisan({kind:'deadheat',wins:[{k:'1-3-5',pay:300},{k:'1-3-6',pay:400}],finish:[]},[{k:'1-3-6'},{k:'1-3-5'}]),{hit:true,back:700,known:true});assert.deepEqual(seisan(null,[{k:'T:1'}]),{hit:false,back:0,known:true});
});
