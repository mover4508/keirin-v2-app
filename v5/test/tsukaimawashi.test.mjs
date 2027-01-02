// 7.6.0：学習のループの使い回し（速くしても、答えは1けたも変わらない）と、合流の署名の確かめ・細工された控えの対策
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import {lossSteps,wasureL} from '../core/brain.mjs';
import {withDefaults,runEngines,shiage,genKey,engines,context,Memory} from '../core/engines.mjs';
import {modelMoves} from '../core/moves.mjs';
import {shomei,SHOMEI} from '../miharu.mjs';
import {packEvents} from '../pack.mjs';
import {world} from './world.mjs';
const run=(races,cfg,quit=null)=>{const g=lossSteps(races,cfg,7,null,null,quit);let x;while(!(x=g.next()).done);return x.value},hajime=(races,cfg)=>{wasureL();return run(races,cfg)},base=withDefaults();
const onaji=(a,b,why)=>{assert.equal(a.length,b.length,why);a.forEach((x,i)=>{for(const k of ['id','raw','model','jun','market'])assert.equal(x[k],b[i][k],why+' '+k+' '+i)})};

test('使い回し：どの種類の案でも、はじめから計算した答えと1けたも変わらない',()=>{
  const W=world(45,{seed:3,shiki:true}),M=modelMoves(base),ids=['use.4','use.30','sharpen.32+','sharpen.7-','meta.eta+','beta.13+','smooth+','k.floor-','line+','stat.lams0+','stat.lamT-','stat.depth','jun.lamJ+','jun.sen'],L=ids.map(id=>M.find(m=>m.id===id));assert.ok(L.every(Boolean),ids.filter((_,i)=>!L[i]).join());
  const T=L.map(m=>hajime(W,m.value));wasureL();run(W,base);L.forEach((m,i)=>onaji(run(W,m.value),T[i],m.id));
  // 順番を変えても、同じ案を2回くり返しても
  [...L.keys()].reverse().forEach(i=>onaji(run(W,L[i].value),T[i],'逆 '+L[i].id));
});
test('使い回し：レースが増えたら、続きから。途中のレースの中身が変わったら、はじめから計算し直す',()=>{
  const W=world(50,{seed:5,shiki:true}),c=modelMoves(base).find(m=>m.id==='use.8').value;wasureL();run(W.slice(0,30),base);run(W.slice(0,38),c);onaji(run(W,c),hajime(W,c),'増えたとき');
  wasureL();run(W,base);const X=W.map((r,i)=>i===12?{...r,riders:r.riders.map(x=>({...x,score:x.score+(x.n===3?9:0)}))}:r);onaji(run(X,c),hajime(X,c),'選手の中身が変わったとき');
  wasureL();run(W,base);const Y=W.map((r,i)=>i===20?{...r,result:{...W[21].result}}:r);onaji(run(Y,c),hajime(Y,c),'結果が変わったとき');
  wasureL();run(W,base);onaji(run(W.slice(0,25),c),hajime(W.slice(0,25),c),'レースが減ったとき');
  // 途中でやめた計算は、覚えない
  const Z=world(230,{seed:6});wasureL();run(Z,base,()=>true);onaji(run(Z.slice(0,210),c),hajime(Z.slice(0,210),c),'途中でやめたあと');
});
test('使い回し：確信の強さを掛ける前の答えから仕上げても、36エンジンを動かしたのと同じ。使える案の目印は、エンジンの答えを変える値だけを見る',()=>{
  const r=world(3,{seed:8})[2],cfg=withDefaults({sharpen:{3:1.7,20:.5}}),gen=[],a=runEngines(context(r),new Memory(),cfg,gen),n=gen[0].length,flat=new Float64Array(36*n);gen.forEach((l,i)=>flat.set(l,i*n));const b=shiage(flat,cfg,engines.map(e=>e.id));a.forEach((l,i)=>assert.deepEqual([...b[i]],[...l]));
  const key=c=>JSON.stringify(genKey(withDefaults(c)));assert.equal(key({sharpen:{3:2},use:[1,2,3],meta:{share:.1},jun:{lamJ:5}}),key({}));for(const c of [{smooth:9},{lineBonus:2},{beta:{7:9}},{k:{floor:.3}},{stat:{lam2:1}}])assert.notEqual(key(c),key({}));
});
test('合流の署名：ギットハブが「正しい」と答えた合流だけを入れる。文面をまねた変更・聞けなかったときは入れない',async()=>{
  const id=c=>c.repeat(40),git=(...L)=>async()=>({ok:true,out:L.join('\n')+'\n'}),ok=sha=>({sha,commit:{verification:{verified:true}},committer:{login:'web-flow'}}),asked=[];
  const get=f=>async url=>{asked.push(url);return f(url.slice(SHOMEI.length))};assert.equal(await shomei(git(id('a'),id('b')),get(ok),'x','y'),null);assert.equal(asked.length,2);assert.ok(asked.every(u=>u.startsWith('https://api.github.com/repos/mover4508/keirin-v2-app/commits/')));
  assert.equal(await shomei(git(id('a'),id('b')),get(()=>{throw Error('聞かないはず')}),'x','y'),null,'確かめた変更は、もう聞かない');
  for(const [name,f] of [['署名なし',s=>({...ok(s),commit:{verification:{verified:false}}})],['別の人の署名',s=>({...ok(s),committer:{login:'dareka'}})],['別の変更の答え',()=>ok(id('f'))],['空',()=>null]]){const r=await shomei(git(id('c')),get(f),'x','y');assert.match(r.why,/署名がありません/,name);assert.ok(!r.net)}
  const n=await shomei(git(id('d')),get(()=>{throw Error('答え 403')}),'x','y');assert.equal(n.net,true);assert.match(n.why,/あとでもう一度/);assert.ok((await shomei(git('zzz'),get(ok),'x','y')).why);
  const s=fs.readFileSync(new URL('../server.mjs',import.meta.url),'utf8');assert.match(s,/shomei\(git,kiku,'HEAD',sha\)/);assert.match(s,/how==='自動'\?await git\(\['merge','-q','--ff-only',update\.sha\]/);
});
test('細工された控え：小さいのに、ほどくと大きくなる控えは、メモリを使い切る前に断る。本物の控えは、そのまま読める',async()=>{
  process.env.KEIRIN_HODOKU_MAX='2000000';const {unpack}=await import('../pack.mjs?hodoku');delete process.env.KEIRIN_HODOKU_MAX;
  for(const [k,z] of [['br',zlib.brotliCompressSync],['gz',zlib.gzipSync]])assert.throws(()=>unpack({format:'keirin-v5-pack',縮め方:k,data:z(Buffer.alloc(3e6,32)).toString('base64')}),/大きすぎる/);
  const ev=[{seq:1,hash:'a'.repeat(64),type:'x',data:{}}],P=await packEvents(ev,{head:{version:'7.6.0',exportedAt:'t',integrity:{ok:true}}});assert.equal(unpack(JSON.parse(P[0].text)).events.length,1);
});
