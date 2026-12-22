// 中核の部品の試験（公開されているレースのページだけを使う。個人の記録は使わない）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {splitPages,readRace} from '../core/paste.mjs';
import {readCard} from '../core/card.mjs';
import {context,runEngines,Memory,defaults,engines} from '../core/engines.mjs';
import {Meta,levelsFor} from '../core/meta.mjs';
import {decide,bandOf,TYPES,policyDefaults} from '../core/policy.mjs';
// 区分と同じ帯から買う買い方（帯の仕組みの試験用）。6.6.0で既定は「標準→堅めの帯・荒れ→見送り」になった
const SAME={堅め:'堅め',標準:'標準',荒れ:'荒れ'},PD={...policyDefaults,buyBand:SAME,pickMode:'帯'},PB={...policyDefaults,pickMode:'帯'}; // 6.8.2で既定の選び方は「来やすい順」。帯の仕組みの試験は帯で
import {replay,predict} from '../core/brain.mjs';
import {System,emptyState} from '../core/system.mjs';
import {forecast} from '../core/weather.mjs';
import {sha256} from '../core/sha256.mjs';
import {poissonBinomLower,signTest,alphaFor,pText} from '../core/stats.mjs';

const pages=JSON.parse(fs.readFileSync(new URL('./fixtures/pages.json',import.meta.url)));
const before=p=>new Date(Date.parse(p.close)-3600e3).toISOString();
const race=p=>{const [c,o]=splitPages(p.card+'\n'+p.odds);const b=readRace(c,o,before(p));const card=readCard(b.sourcePages.card),by=new Map(card.riders.map(r=>[r.n,r]));
  return {...b,source:'v5',riders:b.riders.map(r=>({...by.get(r.n),...r})),groups:card.groups,weather:null}};
// 試験用の架空レース（車立て・オッズを乱数で作る）
function fake(i,field){
  const riders=Array.from({length:field},(_,k)=>({n:k+1,name:'選手'+k,score:80+((i*7+k*13)%20),win:(k*11+i)%40,top2:(k*17+i)%60,top3:(k*19+i)%80,mark:k%6,cls:'A1',clsRank:3,style:['逃','両','追'][k%3],gear:3.92,line:1+(k%3),lineSize:3,linePos:1+Math.floor(k/3),S:k%4,B:k%3,starts:20,form:2+k%5,age:25+k,nige:k%3,makuri:k%2,sashi:k%4,marker:k%2,recent:[]}));
  const odds=[];for(let a=1;a<=field;a++)for(let b=a+1;b<=field;b++)for(let c=b+1;c<=field;c++)odds.push({k:a+'-'+b+'-'+c,odds:Math.round((2+((a*31+b*17+c*7+i)%97)*3.1)*10)/10});
  return {id:'2026-11-'+String(1+i%28).padStart(2,'0')+'|名古屋|'+(1+i%12)+'|'+i,venue:'名古屋',date:'2026-11-01',round:1+i%12,grade:'FII',div:'男子',riders,odds,at:new Date(Date.UTC(2026,10,1,0,i)).toISOString(),close:new Date(Date.UTC(2026,10,1,0,i,30)).toISOString(),
    result:{kind:'normal',k:odds[(i*13)%odds.length].k,pay:1000}};
}

test('出走表の項目（①）を全部の車で読める',()=>{
  for(const p of pages){const c=readCard(p.card);assert.ok(c.riders.length>=5);assert.ok(c.groups);
    for(const r of c.riders){assert.ok(r.cls&&r.style&&r.gear>0);assert.ok(r.S!=null&&r.B!=null);assert.ok(r.linePos!=null)}}
});
test('36エンジン（指針Ver.6）はどれも全組の確率（合計1・負なし）を出す',()=>{
  assert.equal(engines.length,36);assert.deepEqual(engines.map(e=>e.id),Array.from({length:36},(_,i)=>i+1));
  for(const p of pages){const r=race(p),ctx=context(r,{sky:'晴',wind:3}),logs=runEngines(ctx,new Memory(),defaults);
    assert.equal(logs.length,36);
    for(const l of logs){const s=l.reduce((a,x)=>a+Math.exp(x),0);assert.ok(Math.abs(s-1)<1e-9);assert.ok(l.every(Number.isFinite))}}
});
test('メタループの段はデータとともに増え続ける（上限なし）',()=>{
  assert.equal(levelsFor(0),2);assert.ok(levelsFor(100)<levelsFor(1000));assert.ok(levelsFor(1e6)<levelsFor(1e7));
  const races=Array.from({length:60},(_,i)=>fake(i,7)),B=replay(races);
  assert.equal(B.meta.n,60);assert.equal(B.meta.levels.length+1,levelsFor(60));
});
test('予想は、その時点より後の結果に左右されない',()=>{
  const races=Array.from({length:30},(_,i)=>fake(i,7));
  const A=replay(races),changed=races.map((r,i)=>i>=20?{...r,result:{...r.result,k:r.odds[(i*5)%r.odds.length].k}}:r),B=replay(changed);
  for(const r of races.slice(0,21))assert.deepEqual(A.derived.get(r.id).top,B.derived.get(r.id).top);
  assert.notDeepEqual(A.derived.get(races[25].id).top,B.derived.get(races[25].id).top);
});
test('同じ記録からは必ず同じ予想になる',()=>{
  const races=Array.from({length:25},(_,i)=>fake(i,9));
  assert.deepEqual([...replay(races).derived.values()].map(d=>d.top),[...replay(races).derived.values()].map(d=>d.top));
});
test('買い目は1〜3点・取りガミなし・区分の帯は重ならない',()=>{
  for(let i=0;i<40;i++){
    const r=fake(i,[5,6,7,8,9][i%5]),ctx=context(r,null),q=ctx.pm.map((p,j)=>p*(1+.5*Math.sin(j+i)));const s=q.reduce((a,b)=>a+b,0);for(let j=0;j<q.length;j++)q[j]/=s;
    for(const type of TYPES){const d=decide(ctx,q,type,PD);assert.ok(d.tickets.length>=1&&d.tickets.length<=3);
      assert.ok(d.tickets.every(t=>t.odds>d.tickets.length));}
    for(let j=0;j<q.length;j++)assert.equal(TYPES.filter(t=>bandOf(t,ctx.cum[j],policyDefaults.bands)).length,1);
  }
});
test('天候：予報の取り込みと、取れないときは不明',async()=>{
  const fetchImpl=async()=>({ok:true,json:async()=>({hourly:{time:['2026-12-14T19:00','2026-12-14T20:00'],weather_code:[61,0],wind_speed_10m:[4.26,1],precipitation:[1.2,0],temperature_2m:[8,7]}})});
  const w=await forecast('静岡','2026-12-14T19:10:00+09:00',{fetchImpl});
  assert.deepEqual([w.sky,w.wind,w.rain],['雨',4.3,1.2]);
  assert.equal(await forecast('静岡',null,{fetchImpl:async()=>{throw Error('通信できません')}}),null);
  assert.equal(await forecast('存在しない場',null,{fetchImpl}),null);
});
test('統計：表示は切り捨て、何回試しても誤採用は全体で5%以内',()=>{
  assert.equal(pText(.04996),'p=4.9%');assert.equal(signTest(3,0).toFixed(3),'0.125');
  assert.ok(Math.abs(poissonBinomLower([.5,.5],0)-.25)<1e-12);
  let s=0;for(let j=1;j<=100000;j++)s+=alphaFor(j);assert.ok(s<.05);
});
test('SHA-256',()=>assert.equal(sha256('abc'),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'));
test('公開ページで：予想→結果→学習→勝因と敗因',async()=>{
  let clock='2026-12-12T00:00:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  for(const p of pages){
    clock=before(p);const a=await sys.paste(p.card+'\n'+p.odds);assert.equal(a.items[0].state,'予想');
    const [h,m]=p.close.slice(11,16).split(':');
    clock=new Date(Date.parse(p.close)+30*60e3).toISOString();
    const g=p.grade.replace('III','3').replace('II','2').replace('I','1');
    const r=await sys.paste(p.venue+'競輪場 '+g+'\n'+p.round+'R 試験 発売締切 '+h+':'+m+' 発走予定 '+h+':'+String(+m+3).padStart(2,'0')+'\n'+p.result);
    const v=r.items[0].race;assert.equal(v.result.k,p.k);assert.ok(v.review.every(x=>x.plus&&x.minus));
  }
  const s=sys.summary();assert.equal(s.counts.live,pages.length);assert.equal(s.integrity.ok,true);
  await assert.rejects(()=>sys.paste('関係のない文字'),/貼り付けてください/);
});
test('探索ループ：結果が少ないうちは採用しない',()=>{
  const races=Array.from({length:30},(_,i)=>fake(i,7));
  const sys=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});
  sys.append('import',{from:'試験',races});sys.rebuild();
  for(let i=0;i<20;i++)sys.exploreOnce();
  assert.equal(sys.adoptions.length,0);assert.equal(sys.state.loop.rounds,20);
});

// ── Ver.5.1.0 で加えたもの
import {extrasOf,voteClass} from '../core/extras.mjs';
import {withDefaults} from '../core/engines.mjs';
import {cumFor,withPolicyDefaults} from '../core/policy.mjs';
import {grid} from '../core/meta.mjs';
import {proposeModel,proposePolicy,rng} from '../core/explore.mjs';
test('票数と開催の何日目かを読み、区分に分ける',()=>{
  const e=extrasOf({sourcePages:{card:'立川競輪 出走表詳細(2R 2026年12月14日 2日目)\n',odds:'3連複\n発売票数:15,504票\n'}});
  assert.deepEqual(e,{votes:15504,day:'2日目'});
  assert.equal(extrasOf({sourcePages:{card:'出走表詳細(12R 2026年12月14日 最終日)',odds:''}}).day,'最終日');
  assert.deepEqual([voteClass(null),voteClass(121),voteClass(400),voteClass(1500),voteClass(99298)],['不明','〜300票','316票〜','1000票〜','3万票〜']);
  for(const p of pages){const e=extrasOf({sourcePages:{card:p.card,odds:p.odds}});assert.ok(e.votes>0&&e.day)}
});
test('以前に採用された値にも、新しい変数の初期値が足される',()=>{
  const old={beta:{7:2},smooth:9,lineBonus:.5,pop:.8};
  const c=withDefaults(old);assert.equal(c.beta[7],2);assert.equal(c.beta[8],1);assert.equal(c.smooth,9);assert.deepEqual(c.meta,{});
  assert.equal(withPolicyDefaults({bands:[.3,.6],tau:1}).bandBasis,'市場');
  assert.equal(new Meta({}).learners.length,grid.scope.length*grid.eta.length*grid.sharp.length+1);
  assert.ok(grid.scope.includes('日目')&&!grid.scope.includes('票数')&&!grid.scope.includes('区分'),'5.14.0：区分・票数（オッズ・票数から決まる）は予想の分け方に使わない');
});
test('探索ループは、メタループの変数と帯の決め方も試す',()=>{
  const r=rng(7),seen=new Set();
  for(let i=0;i<300;i++){const m=proposeModel(withDefaults({}),r);seen.add(m.change.split(' ')[0]);
    for(const bandBy of ['払戻','確率']){const p=proposePolicy(withPolicyDefaults({bandBy}),r);seen.add(bandBy+':'+p.change.split(' ')[0]);assert.ok(p.value.bands[0]<p.value.bands[1])}}
  assert.ok(![...seen].some(x=>x.startsWith('初めに市場へ置く重み')||x.startsWith('人気順の減り方')),'5.14.0：市場の変数は試さない');
  for(const k of ['確信の強さの候補','直す速さの候補','確率:帯を3等分する確率','払戻:買う帯の決め方','確率:買う帯の決め方'])assert.ok([...seen].some(x=>x.startsWith(k.split(' ')[0])),k);
  assert.ok(![...seen].some(x=>x.startsWith('払戻:帯を3等分')||x.startsWith('払戻:標準と荒れの帯の境目')||x.startsWith('払戻:堅めと標準の帯の境目')),'払戻の帯では、確率の帯の変数を試さない');
});
test('帯を「予想」の確率で3等分しても、人気順のまま重ならない',()=>{
  const r=fake(3,7),ctx=context(r,null),q=ctx.pm.map((p,j)=>p*(j%3?1.2:.6));const s=q.reduce((a,b)=>a+b,0);for(let j=0;j<q.length;j++)q[j]/=s;
  const c=cumFor(ctx,q,{bandBasis:'予想'}),order=[...ctx.pm.keys()].sort((a,b)=>ctx.pm[b]-ctx.pm[a]);
  for(let i=1;i<order.length;i++)assert.ok(c[order[i]]>=c[order[i-1]]);
  for(let j=0;j<q.length;j++)assert.equal(TYPES.filter(t=>bandOf(t,c[j],policyDefaults.bands)).length,1);
  for(const type of TYPES){const d=decide(ctx,q,type,{...PD,bandBasis:'予想'});assert.ok(d.tickets.length>=1&&d.tickets.length<=3)}
});
test('締切が無いときは、同じ日・同じ場の締切と間隔から推定する',async()=>{
  let clock='2026-12-12T00:00:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const a={...fake(1,7),id:'2026-12-01|名古屋|5|a',venue:'名古屋',date:'2026-12-01',round:5,close:'2026-12-01T05:00:00Z'};
  const b={...fake(2,7),id:'2026-12-01|名古屋|6|b',venue:'名古屋',date:'2026-12-01',round:6,close:'2026-12-01T05:30:00Z'};
  const c={...fake(3,7),id:'2026-12-01|名古屋|9|c',venue:'名古屋',date:'2026-12-01',round:9,close:null,result:null};
  sys.append('import',{from:'試験',races:[a,b,c]});sys.rebuild();
  assert.equal(sys.roundGap(),30);
  assert.deepEqual(sys.closeOf(sys.races.get(c.id)),{at:'2026-12-01T07:00:00.000Z',basis:'推定'});
  const s=sys.summary();assert.ok(s.learning.diag.some(d=>d.cat==='⑥メタループ'));assert.ok(Array.isArray(s.stats.daily));
});
import {sameName} from '../core/paste.mjs';
test('長い選手名が切れていても、結果表と照合できる',()=>{
  assert.ok(sameName('八日市屋浩','八日市屋　浩之'));assert.ok(sameName('小松原正登','小松原　正登'));
  assert.ok(!sameName('小松原','小松原正登'),'3文字以下の部分一致は認めない');assert.ok(!sameName('八日市屋浩','八日市屋聡'));
});

// ── 5.1.2 同着
test('同着：払戻が2組あれば、どちらを買っていても的中。前の対象外は貼り直しで訂正する',async()=>{
  const names=['田中勝仁','山崎晃','渡邊恭典','鈴木愼二','安部達也','坂田学','山本修平'];
  const odds=[];for(let a=1;a<=7;a++)for(let b=a+1;b<=7;b++)for(let c=b+1;c<=7;c++)odds.push({k:a+'-'+b+'-'+c,odds:10});
  const race={id:'2026-12-14|松戸|7|t',source:'v5',venue:'松戸',date:'2026-12-14',round:7,grade:'FII',div:'男子',riders:names.map((name,i)=>({n:i+1,name,score:50})),odds,
    at:'2026-12-14T09:00:00Z',close:null,frozen:{type:'堅め',stars:3,tickets:[{k:'3-5-7',odds:4.6,q:.2,pm:.2},{k:'1-5-7',odds:5.8,q:.15,pm:.15}]}};
  const page=fs.readFileSync(new URL('./fixtures/deadheat-matsudo7.txt',import.meta.url),'utf8');
  let clock='2026-12-14T10:30:00Z';
  const a=new System(emptyState(clock),{now:()=>clock});a.append('predict',{race});a.rebuild();
  const r=await a.paste(page),v=r.items[0].race;
  assert.equal(r.items[0].state,'照合');assert.equal(v.status,'的中');assert.equal(v.back,200);
  assert.deepEqual(v.result.wins,[{k:'1-4-5',pay:920},{k:'1-5-7',pay:200}]);
  assert.equal(a.summary().stats.live.hit,1);
  // 前の版で対象外にしていた記録の訂正
  const b=new System(emptyState(clock),{now:()=>clock});b.append('predict',{race});
  b.append('result',{id:race.id,result:{kind:'excluded',reason:'同着・返還等',at:clock,finish:[]}});b.rebuild();
  const f=await b.paste(page);assert.equal(f.items[0].state,'訂正');assert.equal(f.items[0].race.status,'的中');
  const again=await b.paste(page);assert.equal(again.items[0].state,'照合済み');assert.ok(/^\d\d\/\d\d .+ \d+R$/.test(again.items[0].race.label),'照合済みのときも、どのレースかを伝える');assert.equal(b.integrity.ok,true);
  // 同じ場・同じレース番号の別の日が結果待ちなら、そちらを伝える（前日の結果詳細を貼ってしまったとき）
  b.append('predict',{race:{...race,id:'2026-12-15|松戸|7|t',date:'2026-12-15',frozen:{...race.frozen}}});b.rebuild();
  const twice=await b.paste(page);assert.equal(twice.items[0].state,'照合済み');assert.equal(twice.items[0].other,'12/15 松戸 7R');
  assert.ok(b.state.events.some(e=>e.type==='result'&&e.data.result.kind==='excluded'),'前の記録も残る');
});

// ── Ver.5.2.0 で加えたもの
import {driftFactor,addDrift} from '../core/policy.mjs';
test('取りガミ防止：締切までのオッズの下がり方を、それまでの結果から見込む',()=>{
  const pools=new Map();
  assert.equal(driftFactor(pools,800,.05),1); // 結果が少ないうちは見込まない
  addDrift(pools,800,Array.from({length:20},(_,i)=>.5+i*.05));
  const f=driftFactor(pools,800,.05);assert.ok(f>.5&&f<.6);
  assert.equal(driftFactor(pools,50000,.05),f); // 同じ票数の区分が少なければ全体で見込む
  addDrift(pools,800,[3,3,3]);assert.ok(driftFactor(pools,800,.99)<=1); // 上がる方には見込まない
  for(let i=0;i<40;i++){
    const r=fake(i,[5,6,7,8,9][i%5]),ctx=context(r,null),q=ctx.pm.map((p,j)=>p*(1+.5*Math.sin(j+i)));const s=q.reduce((a,b)=>a+b,0);for(let j=0;j<q.length;j++)q[j]/=s;
    for(const type of TYPES){const d=decide(ctx,q,type,PD,.5);assert.ok(d.tickets.length>=1&&d.tickets.length<=3);
      if(d.tickets.length>1)assert.ok(d.tickets.every(t=>t.odds*.5>d.tickets.length));}
  }
});
test('探索ループ：違いがほとんど出ない案は、検証を見送って枠を空ける',()=>{
  const races=Array.from({length:45},(_,i)=>fake(i,7));
  const sys=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});
  sys.append('import',{from:'試験',races});sys.rebuild();
  sys.state.loop.trials.push({kind:'policy',value:{...sys.pol},change:'同じ案',since:-1,progress:0});
  sys.exploreOnce();sys.exploreOnce();
  assert.equal(sys.state.loop.trials.filter(t=>t.change==='同じ案').length,0);
  assert.ok(sys.state.loop.log.some(e=>e.text.startsWith('見送り：同じ案')));
  assert.equal(sys.adoptions.length,0);
});

// ── Ver.5.3.0 で加えたもの
import {pdca,raceLedger} from '../core/pdca.mjs';
import {winsOf} from '../core/system.mjs';
test('貼り直し：締切前は最新のオッズで予想し直し、結果が出たら締切前の最後の予想を数える',async()=>{
  const p=pages[0],at=m=>new Date(Date.parse(p.close)+m*60e3).toISOString();
  let clock=at(-120);const sys=new System(emptyState(clock),{now:()=>clock});
  assert.equal((await sys.paste(p.card+'\n'+p.odds)).items[0].state,'予想');
  const first=structuredClone(sys.races.get(p.id).frozen);
  clock=at(-10);const odds2=p.odds.replace(/\n5\.3\n/,'\n4.1\n');assert.notEqual(odds2,p.odds);
  const u=await sys.paste(odds2);assert.equal(u.items[0].state,'更新');
  const r=sys.races.get(p.id);assert.equal(r.versions.length,1);assert.equal(r.versions[0].at,at(-120));assert.equal(r.at,at(-10));
  assert.deepEqual(r.versions[0].frozen.tickets,first.tickets,'前の予想は消さずに残す');
  assert.equal((await sys.paste(odds2)).items[0].state,'記録済み','同じオッズなら変えない');
  clock=at(5);assert.equal((await sys.paste(p.odds.replace(/\n5\.3\n/,'\n3.9\n'))).items[0].state,'更新');
  clock=at(40);sys.append('result',{id:p.id,result:{kind:'normal',k:p.k,pay:p.pay,at:clock,officialClose:p.close,finish:[]}});sys.rebuild();
  const done=sys.races.get(p.id);
  assert.equal(done.at,at(-10),'締切後の貼り直しは数えない');assert.equal(done.lateVersions.length,1);assert.equal(done.versions.length,1);
  assert.equal(sys.integrity.ok,true);
  const re=System.restore({format:'keirin-v5',events:sys.state.events,exportedAt:clock},{now:()=>clock});
  assert.equal(re.races.get(p.id).at,at(-10),'記録から作り直しても同じ');
  // 購入する区分（荒れ専門）のレースだけ、PDCAの実行の記録（お金の記録）に入る
  assert.equal(re.summary().pdca.do.repaste,re.races.get(p.id).frozen.tickets.length?1:0);
});
test('PDCA：計画と実績の差を、的中のずれとオッズの下がりに分ける',()=>{
  const mk=(id,type,P,tickets,res)=>({id,date:'2026-12-14',at:'2026-12-14T01:00:00Z',frozen:{type,stars:3,P,stake:100*tickets.length,tickets},result:res});
  const races=[
    mk('a','堅め',.5,[{k:'1-2-3',odds:3,q:.5}],{kind:'normal',k:'1-2-3',pay:200}),
    mk('b','標準',.2,[{k:'1-2-4',odds:8,q:.1},{k:'1-2-5',odds:9,q:.1}],{kind:'normal',k:'3-4-5',pay:5000}),
    mk('c','荒れ',.05,[{k:'4-5-6',odds:30,q:.05}],{kind:'normal',k:'1-2-3',pay:300})];
  const rows=races.map(r=>raceLedger(r,winsOf,'2026-12-14T03:00:00Z')),P=pdca(rows,{gap:30});
  const T=P.check.totals;
  assert.equal(T.back,200);assert.ok(Math.abs(T.plan+T.luck+T.drop-T.back)<1e-9,'実績＝計画＋的中のずれ＋オッズの下がり');
  assert.equal(T.drop,-100);assert.equal(rows[0].mins,120);
  assert.ok(P.actions.some(a=>a.who==='使う人'&&a.text.includes('貼り直す')),'早く貼っていれば、締切直前の貼り直しを計画に入れる');
  assert.equal(P.focus.bands,1,'偶然と区別できない差では、優先を変えない');
  assert.ok(!P.actions.some(a=>a.text.includes('優先して検証')&&a.text.includes('帯の境目')),'偶然と区別できない差を原因と呼ばない');
  assert.ok(P.hyp.every(h=>h.v!=='採用'),'3Rでは、どの仮説も採用にしない');
  assert.equal(P.plan.find(k=>k.name==='的中率').actual,'33.3%（1/3R）');
});
test('自信度ごとの点数：★の上限と下限で、点数と買い目が変わる（取りガミ防止は守る）',()=>{
  for(let i=0;i<30;i++){
    const r=fake(i,[5,6,7,8,9][i%5]),ctx=context(r,null),q=ctx.pm.map((p,j)=>p*(1+.5*Math.sin(j+i)));const s=q.reduce((a,b)=>a+b,0);for(let j=0;j<q.length;j++)q[j]/=s;
    for(const type of TYPES){
      const one=decide(ctx,q,type,{...PD,ptsMax:[1,1,1,1,1]},1,2);assert.equal(one.tickets.length,1);
      const many=decide(ctx,q,type,{...PD,tau:9,ptsMin:[3,3,3,3,3]},1,4);assert.ok(many.tickets.length>=1&&many.tickets.length<=3);
      assert.ok(many.tickets.length===1||many.tickets.every(t=>t.odds>many.tickets.length));
    }
  }
  const p=proposePolicy(policyDefaults,rng(5),only('pts'));assert.ok(p.change.startsWith('自信度★'));
});

// ── Ver.5.4.0：判定（行動規範）。誤った前提・データ不足・偶然を「採用」にしないことを確かめる評価の試験
import {judge} from '../core/pdca.mjs';
test('判定：データ不足は追加調査、偶然は保留、反対向きは棄却、多くの検定は割り引く',()=>{
  assert.equal(judge({p:.001,few:true}).v,'追加調査');
  assert.equal(judge({p:.001,m:5}).v,'採用');
  assert.equal(judge({p:.03,m:5}).v,'条件付き採用');
  assert.equal(judge({p:.001,m:5,cond:'前提つき'}).v,'条件付き採用');
  assert.equal(judge({p:.4,pOpp:.01}).v,'棄却');
  assert.equal(judge({p:.3,pOpp:.6}).v,'保留');
});
test('貼り直しの効果：同じレースの最初と最後の予想を比べ、件数が少なければ判断しない',()=>{
  const mk=(i,firstHit,finalHit)=>({id:'r'+i,date:'2026-12-15',type:'標準',P:.2,plan:100,stake:100,hit:finalHit,back:finalHit?500:0,luck:0,drop:0,gami:false,mins:5,repaste:1,
    first:{hit:firstHit,profit:firstHit?400:-100,pm:.05},final:{hit:finalHit,profit:finalHit?400:-100,pm:.08}});
  const few=pdca([mk(1,false,true),mk(2,false,true)],{gap:30});
  assert.equal(few.hyp.find(h=>h.key==='repaste').v,'追加調査');
  const many=pdca(Array.from({length:14},(_,i)=>mk(i,false,true)),{gap:30});
  assert.ok(['採用','条件付き採用'].includes(many.hyp.find(h=>h.key==='repaste').v));
  assert.equal(many.hyp.find(h=>h.key==='later').v,'条件付き採用','競輪で確かめるまでは前提つき');
  const worse=pdca(Array.from({length:14},(_,i)=>mk(i,true,false)),{gap:30});
  assert.equal(worse.hyp.find(h=>h.key==='repaste').v,'棄却','貼り直しで悪くなるなら棄却と出す');
});

// ── Ver.5.5.0
test('締切の推定：その日の結果が無ければ、同じ場・同じRの前日の公式締切の時刻を使う。断るのは公式の締切を過ぎた時だけ',async()=>{
  const p=pages[0],at=m=>new Date(Date.parse(p.close)+m*60e3).toISOString();
  let clock=at(-120);const sys=new System(emptyState(clock),{now:()=>clock});
  await sys.paste(p.card+'\n'+p.odds);
  const r=sys.races.get(p.id);
  // 前日の同じ場・同じRの記録（公式締切つき）を加える
  const prev={...structuredClone(r),id:p.id.replace(r.date,'X'),date:new Date(Date.parse(r.date+'T00:00:00Z')-864e5).toISOString().slice(0,10)};
  prev.id=prev.date+'|'+r.venue+'|'+r.round;delete prev.frozen;
  sys.append('import',{from:'試験',races:[{...prev,result:{kind:'normal',k:p.k,pay:p.pay,officialClose:new Date(Date.parse(p.close)-864e5).toISOString()}}]});sys.rebuild();
  const c=sys.closeOf(sys.races.get(p.id));assert.equal(c.basis,'前日');assert.equal(c.at,new Date(Date.parse(p.close)).toISOString());
  clock=at(3);const u=await sys.paste(p.odds.replace(/\n5\.3\n/,'\n4.4\n'));
  assert.equal(u.items[0].state,'更新','推定の締切を過ぎても断らない（結果が出た時に公式の締切で決める）');assert.equal(u.items[0].maybeLate,true);
});
test('並べ方の変数：帯の中を市場の確率の順に並べられる',()=>{
  for(let i=0;i<20;i++){const r=fake(i,7),ctx=context(r,null),q=ctx.pm.map((p,j)=>p*(1+.5*Math.sin(j+i)));const s=q.reduce((a,b)=>a+b,0);for(let j=0;j<q.length;j++)q[j]/=s;
    const d=decide(ctx,q,'標準',{...PB,rankBasis:'市場',tau:0},1);
    const pms=d.tickets.map(t=>ctx.pm[ctx.keys.indexOf(t.k)]);assert.deepEqual(pms,[...pms].sort((a,b)=>b-a));}
  const p=proposePolicy(policyDefaults,rng(3),only('rank'));assert.match(p.change,/帯の中の並べ方/);
});
test('回収率の検定：理論どおりなら払戻がこれより少なくなる確率を、毎回同じ値で出す',()=>{
  const row=(i,hit)=>({id:'r'+i,date:'2026-12-15',type:'荒れ',stars:3,P:.05,Pq:.06,plan:75,stake:100,hit,back:hit?2000:0,luck:0,drop:0,gami:false,mins:null,repaste:0,sim:[{p:.05,pay:1500}]});
  const rows=Array.from({length:40},(_,i)=>row(i,false));
  const a=pdca(rows).hyp.find(h=>h.key==='roi'),b=pdca(rows.map(x=>({...x}))).hyp.find(h=>h.key==='roi');
  assert.equal(a.p,b.p);assert.ok(a.p<.2&&a.p>0);
  assert.equal(pdca(rows,{sim:false}).hyp.find(h=>h.key==='roi'),undefined);
});

// ── 5.5.1 欠車
test('欠車：出走表の（取消）とオッズ0の組を外して予想し、結果表の「欠」と返還の表示でも照合できる',async()=>{
  const t=fs.readFileSync(new URL('./fixtures/scratch-tachikawa2.txt',import.meta.url),'utf8');
  let clock='2026-12-14T22:46:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const r=await sys.paste(t);assert.equal(r.items[0].state,'予想');
  const race=sys.races.get('2026-12-15|立川|2');
  assert.deepEqual(race.riders.map(x=>x.n),[1,2,4,5,6]);assert.deepEqual(race.scratched,[{n:3,name:'池上孝之'}]);
  assert.equal(race.odds.length,10);assert.ok(race.odds.every(o=>!o.k.split('-').includes('3')&&o.odds>=1));
  assert.ok(race.groups.flat().every(n=>n!==3));
  // 結果表（欠車の選手は「欠」、2の車番を含む車券は返還）
  const names=['田中勝仁','山崎晃','渡邊恭典','鈴木愼二','安部達也','坂田学','山本修平'];
  const odds=[];for(let a=1;a<=7;a++)for(let b=a+1;b<=7;b++)for(let c=b+1;c<=7;c++)if(![a,b,c].includes(2))odds.push({k:a+'-'+b+'-'+c,odds:10});
  const m7={id:'2026-12-14|松戸|7|s',source:'v5',venue:'松戸',date:'2026-12-14',round:7,grade:'FII',div:'男子',riders:names.map((name,i)=>({n:i+1,name,score:50})).filter(x=>x.n!==2),
    scratched:[{n:2,name:'山崎晃'}],odds,at:'2026-12-14T09:00:00Z',close:null,frozen:{type:'堅め',stars:3,stake:100,tickets:[{k:'1-4-5',odds:9.2,q:.2}]}};
  let page=fs.readFileSync(new URL('./fixtures/deadheat-matsudo7.txt',import.meta.url),'utf8');
  page=page.replace('1=5=7\t200円\t(2)\n','').replace('3連複\t\n','3連複\t\n2を含む車券は返還\n').replace(/\n3\n\n7\t山本/,'\n4\n\n7\t山本').replace(/\n7\n\n2\t山崎/,'\n欠\n\n2\t山崎');
  clock='2026-12-14T10:30:00Z';const b=new System(emptyState(clock),{now:()=>clock});b.append('predict',{race:m7});b.rebuild();
  const res=await b.paste(page);assert.equal(res.items[0].state,'照合',res.items[0].error);
  assert.equal(res.items[0].race.status,'的中');assert.equal(res.items[0].race.back,920);
});
test('得点0.00：着外だけの出走（落車など）は正しい行として読み、1〜3着があれば列ずれとして止める',async()=>{
  const t=fs.readFileSync(new URL('./fixtures/zero-score-hofu2.txt',import.meta.url),'utf8');
  const clock='2026-12-14T22:56:00Z',sys=new System(emptyState(clock),{now:()=>clock});
  const r=await sys.paste(t);assert.equal(r.items[0].state,'予想',r.items[0].error);
  const m=sys.races.get('2026-12-15|防府|2').riders.find(x=>x.n===6);assert.equal(m.score,null,'0.00は「得点なし」として扱う');
  const bad=t.replace('3.86\t0.00\t0\t0\t0\t1','3.86\t0.00\t1\t0\t0\t0');assert.notEqual(bad,t);
  const s2=new System(emptyState(clock),{now:()=>clock});
  // 6.3.1から：止めずに理由を出す（読み取れなかった出走表は受け取り途中から外す）
  const rb=await s2.paste(bad);assert.equal(rb.items[0].state,'読み取れない');assert.match(rb.items[0].error,/6番車は競走得点0\.00と直近成績が一致しません/);assert.equal(s2.races.size,0);
});

// ── 5.6.0 区分の当たり外れと、区分の決め方の変数
import {payCuts,payClass,outlookP,GAMMAS,classify,stars} from '../core/policy.mjs';
import {comparePolicy,compareMode,better,POLICY_KINDS} from '../core/explore.mjs';
const only=k=>Object.fromEntries(POLICY_KINDS.map(x=>[x,x===k?1000:0]));
test('区分：結果の荒れ具合（払戻の3等分）と見込みを、その時点より前の記録だけで出す',()=>{
  assert.equal(payCuts([{field:7,pay:500}],7),null,'少なければ境目を出さない');
  const pays=Array.from({length:30},(_,i)=>({field:7,pay:100*(i+1)}));const c=payCuts(pays,7);
  assert.equal(payClass(200,c),0);assert.equal(payClass(1500,c),1);assert.equal(payClass(2900,c),2);
  const r=fake(1,7),ctx=context(r,null),P=outlookP(ctx,{gamma:1.2,drift:.9,cuts:c});
  assert.ok(Math.abs(P.reduce((a,b)=>a+b,0)-1)<1e-9);assert.ok(GAMMAS.includes(1)&&GAMMAS.includes(2));
  const races=Array.from({length:60},(_,i)=>{const x=fake(i,7);x.result.pay=200+((i*37)%30)*100;return x});
  const B=replay(races,{pol:{...policyDefaults,typeBasis:'荒れ具合'}});
  const ds=races.map(x=>B.derived.get(x.id));
  assert.equal(ds[0].cuts,null,'最初は前の記録が無いので、境目なし');
  assert.ok(ds.slice(20).every(d=>d.cuts&&d.oP),'前の記録が15R以上で見込みを出す');
  assert.ok(ds.some(d=>d.by==='荒れ具合')&&ds.slice(0,10).every(d=>d.by==='混戦度'),'見込みの記録が9R以上たまってから、決め方を切り替える');
});
test('区分の決め方の比較は、的中ではなく「区分と結果の一致」で行い、収支は下回らないこと',()=>{
  const base=new Map([['a',{hit:false,agree:false,profit:-100}],['b',{hit:true,agree:true,profit:200}],['c',{hit:false,agree:false,profit:-100}]]);
  const cand=new Map([['a',{hit:false,agree:true,profit:-100}],['b',{hit:true,agree:true,profit:200}],['c',{hit:false,agree:true,profit:-100}]]);
  const ALL={...policyDefaults,buyTypes:['堅め','標準','荒れ']};
  const mode=compareMode(ALL,{...ALL,typeBasis:'荒れ具合'});assert.equal(mode,'agree');
  // 6.10.0：買う区分が一部（荒れ専門）なら、区分の決め方は買ったレースの的中率と回収率で比べる
  assert.equal(compareMode(policyDefaults,{...policyDefaults,typeBasis:'荒れ具合'}),'rate');
  const cmp=comparePolicy(base,cand,['a','b','c'],mode);assert.equal(cmp.candOnly,2);assert.equal(cmp.baseOnly,0);assert.ok(better(cmp));
  assert.equal(compareMode(policyDefaults,{...policyDefaults,tau:1.1}),'rate','6.13.0：回収率を最重視。買い方の案は収支で比べる');
  const p=proposePolicy(policyDefaults,rng(4),only('type'));assert.match(p.change,/区分の決め方/);
});

// ── 5.7.0 買う帯を払戻の荒れ具合で
test('払戻の帯：区分と同じ荒れ具合の払戻の組から買い、帯どうしは重ならない。荒れで低い払戻の組は買わない',()=>{
  const cuts=[500,1500];
  for(let i=0;i<30;i++){const r=fake(i,7),ctx=context(r,null);ctx.cuts=cuts;ctx.dmed=.9;const q=ctx.pm;
    const cls=k=>payClass(ctx.odds[ctx.keys.indexOf(k)]*100*.9,cuts);
    const seen=new Map();
    for(const [t,type] of ['堅め','標準','荒れ'].entries()){const d=decide(ctx,q,type,{...PD,bandBy:'払戻',tau:0},1);
      const own=ctx.keys.some((k,j)=>ctx.odds[j]<9999&&cls(k)===t);
      if(own)assert.ok(d.tickets.every(x=>cls(x.k)===t),type+'：区分と同じ荒れ具合の組だけ');
      if(type==='荒れ'&&own)assert.ok(d.tickets.every(x=>x.odds*100*.9>=1500),'荒れで低い払戻の組は買わない');
      if(own)for(const x of d.tickets){assert.ok(!seen.has(x.k)||seen.get(x.k)===type,'帯が重ならない');seen.set(x.k,type)}}
  }
});
test('探索ループ：いまの買い方で効かない変数だけを変える検証は見送る',()=>{
  const races=Array.from({length:30},(_,i)=>fake(i,7));
  const sys=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});
  sys.append('import',{from:'試験',races});sys.rebuild();
  sys.state.loop.trials.push({kind:'policy',value:{...sys.pol,bands:[.3,.6]},change:'帯の境目だけ',since:0,progress:0},{kind:'policy',value:{...sys.pol,tau:1.1},change:'基準',since:0,progress:0});
  sys.exploreOnce();sys.exploreOnce();
  assert.ok(!sys.state.loop.trials.some(t=>t.change==='帯の境目だけ'));assert.ok(sys.state.loop.trials.some(t=>t.change==='基準'));
  assert.ok(sys.state.loop.log.some(e=>e.text.startsWith('見送り：帯の境目だけ')));
});

// ── 5.8.0 期待値・確率・資金管理
import {calProbs,ticketEV,simulate,bootstrapROI,drawdown,outlook as moneyOutlook} from '../core/money.mjs';
test('期待値とケリー基準：期待値が1倍未満ならケリーの割合はマイナス（賭けない方がよい）',()=>{
  const a=ticketEV(.1,8,1);assert.ok(Math.abs(a.ev-.8)<1e-12);assert.ok(a.kelly<0);
  const b=ticketEV(.2,8,1);assert.ok(b.ev>1&&b.kelly>0);
  const p=calProbs([.5,.3,.2],1.5);assert.ok(Math.abs(p.reduce((x,y)=>x+y,0)-1)<1e-12);assert.ok(p[0]>.5,'γ>1は人気の組を高くする');
});
test('資金管理：試算は毎回同じ値で、落ち込み・連続不的中・回収率の範囲を正しく出す',()=>{
  const races=Array.from({length:20},()=>[{p:.3,pay:300},{p:.1,pay:900}]);
  const a=simulate(races),b=simulate(races);assert.deepEqual(a,b);assert.ok(a.q05<=a.q50&&a.q50<=a.q95);assert.ok(a.pAny>.99);
  assert.ok(Math.abs(a.mean-(20*(.3*300+.1*900)-4000))<60,'平均は期待値に近い');
  const d=drawdown([{stake:100,back:0},{stake:100,back:500},{stake:100,back:0},{stake:100,back:0},{stake:100,back:0}]);
  assert.equal(d.maxDrawdown,300);assert.equal(d.longestMiss,3);assert.equal(d.net,0);
  const ci=bootstrapROI(Array.from({length:30},(_,i)=>({stake:100,back:i%3?0:240})));assert.ok(ci[0]<.8&&ci[1]>.8);
  assert.equal(moneyOutlook(races.slice(0,5)),null,'少なければ見通しを出さない');
  const o=moneyOutlook(races,{n:50});assert.ok(o.dd95>=0&&o.q05<=o.q95);
});

// ── 5.10.0 固定は1点100円だけ
test('点数の上限は変数（固定は1点100円と見送りなし）：上限4点まで買え、下限は1点より下がらない',()=>{
  let four=0;
  for(let i=0;i<40;i++){const r=fake(i,9),ctx=context(r,null),q=ctx.pm.map((p,j)=>p*(1+.6*Math.sin(j+i)));const s=q.reduce((a,b)=>a+b,0);for(let j=0;j<q.length;j++)q[j]/=s;
    const d4=decide(ctx,q,'荒れ',{...PD,bandBy:'確率',ptsCap:4,ptsMin:[4,4,4,4,4],ptsMax:[4,4,4,4,4],tau:0},1,3);
    assert.ok(d4.tickets.length<=4);if(d4.tickets.length===4)four++;
    const d0=decide(ctx,q,'堅め',{...PD,ptsMin:[0,0,0,0,0],tau:99},1,2);
    assert.ok(d0.tickets.length>=1&&!d0.skip&&d0.stake>=100,'下限0が来ても見送らない');}
  assert.ok(four>0);
  // 採用された値は、そのまま使う（1〜3点に収めない）。ただし下限は1点（前の版の下限0は1に読み替える）
  const p=withPolicyDefaults({ptsCap:5,ptsMin:[0,0,1,2,5],ptsMax:[5,5,5,5,5]});assert.equal(p.ptsCap,5);assert.deepEqual(p.ptsMin,[1,1,1,2,5]);
  // 探索ループの案：上限は1点以上で天井なし、下限は1点まで
  let up=0;for(let i=0;i<600;i++){const c=proposePolicy({...policyDefaults,ptsCap:3},rng(i),{cap:5,pts:5}).value;assert.ok(c.ptsCap>=1);if(c.ptsCap>3)up++;for(const v of c.ptsMin)assert.ok(v>=1)}
  assert.ok(up>0,'3点を超える案も試す');
});
test('境目も変数：区分・払戻・自信度の割合を変えると境目が動く。メタループの段の間隔も変数',()=>{
  const pays=Array.from({length:40},(_,i)=>({field:7,pay:100*(i+1)}));
  const a=payCuts(pays,7),b=payCuts(pays,7,[.5,.9]);assert.ok(b[0]>a[0]&&b[1]>a[1]);
  assert.equal(payCuts(pays.slice(0,10),7,[1/3,2/3],8)!==null,true,'使い始める件数も変数');
  const hist=Array.from({length:30},(_,i)=>({field:7,h:i/30}));
  assert.equal(classify(.5,hist,7,null).type,'標準');assert.equal(classify(.5,hist,7,null,[.1,.4]).type,'荒れ');
  const edges=Array.from({length:50},(_,i)=>i/50);assert.equal(stars(.5,edges),3);assert.equal(stars(.5,edges,[.1,.2,.3,.4]),5);
  assert.ok(levelsFor(100,10)>levelsFor(100,50));
});
test('点数を変える案は「率」（回収率と的中率）で比べる',()=>{
  const base=new Map([['a',{hit:false,profit:-100,stake:100}],['b',{hit:true,profit:300,stake:100}],['c',{hit:false,profit:-300,stake:300}]]);
  const cand=new Map([['a',{hit:false,profit:0,stake:0}],['b',{hit:true,profit:300,stake:100}],['c',{hit:false,profit:0,stake:0}]]);
  const mode=compareMode(policyDefaults,{...policyDefaults,ptsMin:[0,1,1,1,1]});assert.equal(mode,'rate');
  const cmp=comparePolicy(base,cand,['a','b','c'],mode);assert.equal(cmp.candOnly,2);assert.ok(cmp.candROI>cmp.baseROI&&cmp.candHitRate>cmp.baseHitRate);assert.ok(better(cmp));
});
test('案は全部の変数から出て、値は正しい範囲に収まる',()=>{
  const r=rng(11),seen=new Set();
  for(let i=0;i<600;i++){const p=proposePolicy(withPolicyDefaults({}),r,{},1+((i%3)-1)*.5);seen.add(p.change.split(' ')[0].replace(/★\d.*$/,'★'));
    const v=p.value;assert.ok(v.ptsCap>=1);assert.ok(v.typeQ[0]>0&&v.typeQ[0]<v.typeQ[1]&&v.typeQ[1]<1);assert.ok(v.payQ[0]<v.payQ[1]);
    assert.ok(v.starQ.every((x,k)=>x>0&&x<1&&(k===0||x>v.starQ[k-1])));assert.ok(v.tau>0&&v.gamiQ>0&&v.gamiQ<1);
    assert.ok((v.ptsMin||[]).every((x,k)=>x>=0&&x<=(v.ptsMax?.[k]??3)))}
  for(const k of ['1レースの点数の上限','①区分の割合（区分・結果・買う帯で共通）','自信度★','区分を記録の割合で決め始める件数','買う基準（市場の何倍以上）'])assert.ok(seen.has(k),k);
  assert.ok(![...seen].some(k=>/の区分で買う帯|取りガミ防止のしかた/.test(k)),'6.15.0：買う帯は利用者の運用（区分通り）なので、案に出ない');
});
test('変数の一覧：固定は1点100円だけ。探索ループは枠の数・案を動かす幅・採用の基準も自分で直す',()=>{
  const races=Array.from({length:40},(_,i)=>fake(i,7));
  const sys=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});
  sys.append('import',{from:'試験',races});sys.rebuild();
  const v=sys.summary().learning.vars;assert.deepEqual(v.filter(x=>x.how==='固定').map(x=>x.name),['1点の金額']);
  assert.ok(v.some(x=>x.name==='採用の基準'&&x.how.includes('後検証')));
  for(let i=0;i<30;i++)sys.exploreOnce();
  const P=sys.state.loop.params;assert.ok(P.slots>=1&&P.steps.model>0&&P.steps.policy>0&&Array.isArray(P.screens.model)&&Array.isArray(P.screens.policy));
});

// ── 5.11.0 すべて変数
import {LOOP_DEFAULTS,loopParams} from '../core/system.mjs';
import {withDefaults as wd} from '../core/engines.mjs';
test('採用の基準も変数：後検証の外れが多ければ厳しく、少なければ緩める（結果そのものではなく、採用後の新しい結果で決める）',()=>{
  const races=Array.from({length:60},(_,i)=>fake(i,7));
  const sys=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});
  sys.append('import',{from:'試験',races});sys.rebuild();
  const L=sys.state.loop;L.params=loopParams({postMin:3,postLooks:[1],rel:{minFresh:1,zeroFresh:40,factor:2}});
  // 前の値＝今の値の「外れ」後検証を3件（前の値より悪くない＝当たり）にして、基準が緩むことを確かめる
  L.post=[0,1,2].map(i=>({kind:i%2?'model':'policy',prev:i%2?sys.cfg:sys.pol,value:i%2?sys.cfg:sys.pol,change:'試験'+i,since:-1,done:false}));
  for(let i=0;i<6;i++)sys.exploreOnce();
  assert.ok(L.post.every(a=>a.done&&a.ok));assert.ok(L.params.alpha>LOOP_DEFAULTS.alpha,'外れが無ければ少し緩める');
  assert.ok(L.params.alpha<=L.params.alphaMax);
  L.post.push(...[0,1,2,3,4].map(i=>({kind:'policy',done:true,ok:false})));const before=L.params.alpha;
  L.post.push({kind:'policy',prev:{...sys.pol,tau:.01},value:sys.pol,change:'外れ',since:-1,done:false});
  for(let i=0;i<4;i++)sys.exploreOnce();
  assert.ok(L.params.alpha<before,'外れが多ければ厳しくする');
});
test('36エンジンそれぞれの確信の強さと、学習者の分け方も探索ループが試す',()=>{
  const r=fake(3,7),ctx=context(r,null),a=runEngines(ctx,new Memory(),wd({})),b=runEngines(context(r,null),new Memory(),wd({sharpen:{7:2}}));
  assert.notDeepEqual(Array.from(b[6]),Array.from(a[6]));assert.deepEqual(Array.from(b[7]),Array.from(a[7]));
  const z=Array.from(b[6]).reduce((s,x)=>s+Math.exp(x),0);assert.ok(Math.abs(z-1)<1e-9,'確率の合計は1のまま');
  const rr=rng(21),seen=new Set();for(let i=0;i<400;i++)seen.add(proposeModel(withDefaults({}),rr).change.replace(/「.*」/,'「」').split(' ')[0]);
  assert.ok([...seen].some(x=>x.includes('確信の強さ')));assert.ok([...seen].some(x=>x.startsWith('学習者の分け方')));
});

// ── 5.12.0 採用の余裕（基準は検証の回数で小さくしない）
import {judgeCost,refillWealth,wealthMax} from '../core/explore.mjs';
import {binomUpper} from '../core/stats.mjs';
test('採用の余裕：判定の基準は検証の回数で小さくならず、間違った採用の見込みは使った余裕を超えない',()=>{
  assert.equal(judgeCost('model',0,.05,.5),.1);
  assert.equal(judgeCost('policy',4,.05,.5),0,'どんな結果でも基準を下回れない判定は使わない');
  // 符号検定：偶然のとき「余裕を使う確率×使う量」が「間違って採用する確率」以上
  for(let m=5;m<=80;m++){const c=judgeCost('policy',m,.05,.5);
    let k=0;while(binomUpper(m,k,.5)>.5)k++;const use=binomUpper(m,k,.5);
    let a=0;while(binomUpper(m,a,.5)>=.05)a++;const wrong=binomUpper(m,a,.5);
    assert.ok(use*c>=wrong-1e-12,'m='+m)}
  const P=loopParams({});refillWealth(P,100);assert.equal(P.wealth,wealthMax(P),'初めは上限から');
  P.wealth=0;refillWealth(P,125);assert.ok(Math.abs(P.wealth-25*P.alpha/P.refill)<1e-9,'新しい結果で戻る');
  refillWealth(P,10000);assert.equal(P.wealth,wealthMax(P),'上限あり');
});
test('採用の余裕：明らかに良くならなかった判定は使わない。足りなければ判定を待ち、新しい結果で戻ってから判定する',()=>{
  const races=Array.from({length:40},(_,i)=>fake(i,7));
  const sys=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});
  sys.append('import',{from:'試験',races});sys.rebuild();
  const L=sys.state.loop;L.tests=1000;L.params=loopParams({modelMin:3,refill:2});
  // 今と同じ値の案（改善なし＝偶然の確率100%）。検証を1000回した後でも、基準は5%のまま判定される
  L.trials=[{kind:'model',value:sys.cfg,change:'同じ値',since:sys.state.events.length,progress:0,need:3}];
  sys.append('import',{from:'試験',races:Array.from({length:5},(_,i)=>fake(100+i,7))});sys.rebuild();
  sys.exploreOnce();
  assert.equal(L.tests,1001);assert.equal(L.trials.length,0);
  const e=L.log.at(-1);assert.ok(e.text.startsWith('不採用：同じ値')&&e.text.includes('採用の余裕は使わない'),e.text);
  assert.equal(L.params.wealth,wealthMax(L.params));
  // 余裕が0なら判定を待つ（待つ間も新しい結果がたまる）
  L.params.wealth=0;L.trials=[{kind:'model',value:sys.cfg,change:'待つ案',since:sys.state.events.length,progress:0,need:3}];
  sys.append('import',{from:'試験',races:Array.from({length:3},(_,i)=>fake(200+i,7))});sys.rebuild();
  L.rounds=2;sys.exploreOnce();
  // 同じ周に、新しい案が選別を通って検証に加わることはある（それは別の案）
  assert.ok(L.trials.find(t=>t.change==='待つ案')?.wait);assert.ok((L.metaLog||[]).some(x=>x.text.startsWith('判定を待つ：待つ案')));
  // 新しい結果4Rで判定1回分（0.1）戻る → 判定される
  sys.append('import',{from:'試験',races:Array.from({length:4},(_,i)=>fake(300+i,7))});sys.rebuild();
  L.rounds=2;sys.exploreOnce();
  assert.ok(!L.trials.some(t=>t.change==='待つ案'));assert.ok(L.log.some(x=>x.text.startsWith('不採用：待つ案')));
  const v=sys.summary().learning.vars;assert.ok(v.some(x=>x.name==='採用の余裕'));
  // 前の版で加えた案（見積もりなし）は、加えた時点までの記録で見積もり直し、見分けられなければ余裕を使わずに見送る
  const w=L.params.wealth;L.trials=[{kind:'model',value:sys.cfg,change:'前の版の案',since:sys.state.events.length,progress:0}];
  L.rounds=2;sys.exploreOnce();
  assert.ok(!L.trials.some(t=>t.change==='前の版の案'));assert.ok(L.log.some(x=>x.text.startsWith('見送り：前の版の案')));assert.equal(L.params.wealth,w);
});
import {racesNeeded,zFor} from '../core/stats.mjs';
test('予想の案：選別での差とばらつきから、見分けるのに要る新しい結果の件数を見積もる',()=>{
  assert.ok(Math.abs(zFor(.05)-1.6449)<1e-3);assert.ok(Math.abs(zFor(.2)-.8416)<1e-3);
  assert.equal(racesNeeded(-.00281,.0303,.05,.8),719);
  assert.equal(racesNeeded(.001,.03,.05,.8),Infinity,'良くない方向の案は検証しない');
  assert.ok(racesNeeded(-.05,.03,.05,.8)<10);
});

// ── 5.13.0 自信度★の元を変数に（初めの値は期待値）
import {starValues,STAR_BASES} from '../core/policy.mjs';
test('自信度★の元：期待値・有利さ・当たる確率を出し、元は変数。点数が同じなら買い目は変わらない',()=>{
  const L={keys:['1-2-3','1-2-4','1-3-4'],pm:[.5,.3,.2],odds:[1.5,2.5,3.8],gamma:1,dmed:1};
  const v=starValues({tickets:[{k:'1-2-3'},{k:'1-2-4'}],edge:1.1},L);
  assert.equal(v.有利さ,1.1);assert.ok(Math.abs(v.当たる確率-.8)<1e-9);assert.ok(Math.abs(v.期待値-(.5*1.5+.3*2.5)/2)<1e-9);
  assert.deepEqual(STAR_BASES,['期待値','有利さ','当たる確率']);
  assert.equal(stars(.7,[],undefined,10,undefined,'期待値'),3,'記録が少ない間は★3');
  assert.equal(policyDefaults.starBasis,'期待値');
  const races=Array.from({length:30},(_,i)=>fake(i,7));
  const a=replay(races,{pol:{...PD,starBasis:'有利さ'}}),b=replay(races,{pol:PD});
  for(const r of races){const x=a.derived.get(r.id),y=b.derived.get(r.id);assert.deepEqual(x.decision.tickets.map(t=>t.k),y.decision.tickets.map(t=>t.k))}
  const f=predict(b,fake(99,7));assert.equal(f.starBasis,'期待値');assert.ok(f.starValue>0&&f.stars>=1&&f.stars<=5);
  const rr=rng(3),seen=new Set();for(let i=0;i<600;i++)seen.add(proposePolicy(policyDefaults,rr).change.split(' ')[0]);assert.ok(seen.has('②自信度★の元'));
});

// ── 5.14.0 案を動かす幅の暴走を直す
test('案を動かす幅：幅で大きさが変わらない案は数えない。予想と買い方で別々に持ち、範囲の中に収める。前の版の暴走した幅は初めの値に戻す',()=>{
  const rp=rng(11);let tog=0,sc=0;
  for(let i=0;i<400;i++){const c=proposePolicy(policyDefaults,rp,{},1);if(/「/.test(c.change)&&!/点数/.test(c.change)){assert.ok(!c.scaled,c.change);tog++}if(c.scaled)sc++}
  assert.ok(tog>0&&sc>0);
  // 端で止まる大きさの案は、幅で決まった案ではない
  const rb=rng(5);for(let i=0;i<300;i++){const c=proposePolicy(policyDefaults,rb,{},5000);if(/取りガミ/.test(c.change))assert.ok(!c.scaled,c.change)}
  const rm=rng(9);for(let i=0;i<300;i++){const c=proposeModel(wd({}),rm,1);if(/学習者の分け方|控えめさ|人気順の減り方|候補 /.test(c.change))assert.ok(!c.scaled,c.change)}
  const races=Array.from({length:40},(_,i)=>fake(i,7));
  const sys=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});
  sys.append('import',{from:'試験',races});sys.rebuild();
  const L=sys.state.loop;L.params={...loopParams({}),step:1567.8859,screen:[true,false]};
  for(let i=0;i<200;i++)sys.exploreOnce();
  const P=L.params;assert.equal(P.step,undefined);assert.equal(P.screen,undefined);
  assert.ok((L.metaLog||[]).some(x=>x.text.startsWith('案を動かす幅を初めの値1に戻した')));
  for(const k of ['model','policy'])assert.ok(P.steps[k]>=P.stepMin&&P.steps[k]<=P.stepMax,k+' '+P.steps[k]);
});

// ── 5.14.0 予想から市場を取り除く（利用者の指示）
import {MARKET,NEW_IDS,DEFAULT_USE} from '../core/engines.mjs';
test('予想から市場を取り除く：36エンジンはどれも市場を使わない。オッズだけを変えても、どのエンジンの確率も予想の確率も変わらない',()=>{
  assert.equal(MARKET.size,0);
  const races=Array.from({length:30},(_,i)=>fake(i,7));
  const B=replay(races);const r=fake(99,7);
  // 予想に使わないエンジン（6.0.0の新しい9つ）の重みは0
  const w=B.meta.engineWeights(r,{type:'荒れ',vote:'多',day:'1'});for(const id of NEW_IDS)assert.equal(w[id-1],0,'エンジン'+id);
  {const r2=structuredClone(r),ks=r2.odds.map(o=>o.odds);r2.odds=r2.odds.map((o,i)=>({...o,odds:ks[(i+5)%ks.length]}));
    const a=runEngines(context(r,null),B.mem,B.cfg),b=runEngines(context(r2,null),B.mem,B.cfg);
    a.forEach((l,e)=>assert.deepEqual(Array.from(l),Array.from(b[e]),'エンジン'+(e+1)))}
  // オッズを入れ替えても（市場が変わっても）、予想の確率は同じ
  const r2=structuredClone(r),ks=r2.odds.map(o=>o.odds);r2.odds=r2.odds.map((o,i)=>({...o,odds:ks[(i+5)%ks.length]}));
  const a=predict(B,r),b=predict(B,r2);
  const qa=new Map(a.top.map(x=>[x.k,x.q])),qb=new Map(b.top.map(x=>[x.k,x.q]));
  for(const [k,q] of qa)if(qb.has(k))assert.ok(Math.abs(q-qb.get(k))<1e-12,k);
  // 確信の強さを試すのは、予想に使っているエンジンだけ
  for(let i=0;i<300;i++){const m=proposeModel(wd({}),rng(i));const id=/「(.+)」の確信の強さ/.exec(m.change)?.[1];if(id)assert.ok(!engines.filter(e=>NEW_IDS.includes(e.id)).some(e=>e.name===id),m.change)}
});

// ── 5.16.0 統計の模型（市場を使わない。順位ロジット＋ベイズの逐次更新）
import {StatModel,statFeatures,STAT_FEATURES} from '../core/stat.mjs';
test('統計の模型：着順から項目の重みを学ぶ（得点の高い選手が上位に来る記録なら、得点の重みが＋になる）。確率の合計は1',()=>{
  const S=new StatModel({lam:5});
  for(let i=0;i<40;i++){const r=fake(i,7),ctx=context(r,null);
    const order=[...r.riders].sort((a,b)=>(b.score??0)-(a.score??0)).map((x,k)=>({rank:String(k+1),n:x.n}));
    const k=order.slice(0,3).map(x=>x.n).sort((a,b)=>a-b).join('-');S.update(ctx,k,order)}
  const sum=S.summary();assert.equal(sum.n,40);assert.ok(sum.weights.find(w=>w.name==='得点').w>.3,JSON.stringify(sum.weights[0]));
  const ctx=context(fake(77,7),null),{q}=S.probs(ctx);assert.ok(Math.abs(q.reduce((a,b)=>a+b,0)-1)<1e-9);
  const X=statFeatures(fake(5,7),null);assert.equal(X[0].length,STAT_FEATURES.length);
  // 36エンジンはどれも市場を使わない。予想に使うのは初め27個（統計の模型3つを含む）
  assert.equal(engines.filter(e=>!MARKET.has(e.id)).length,36);assert.equal(DEFAULT_USE.length,27);assert.equal(engines.filter(e=>e.group==='統計').length,3);
});

// ── 5.17.0 買うための確率（予想と市場の統計的な組み合わせ）
import {Combiner} from '../core/stat.mjs';
test('買うための確率：予想（市場なし）と市場を組み合わせる重みを学ぶ。予想の確率そのものには市場を入れない',()=>{
  const C=new Combiner({lam:1});
  // 予想が当たりを知っている記録なら、予想の重みが育つ
  for(let i=0;i<60;i++){const pm=Float64Array.from([.4,.3,.2,.1]),y=i%4,q=Float64Array.from([.1,.1,.1,.1].map((v,k)=>k===y?.7:v));C.update(q,pm,y)}
  assert.ok(C.summary().a>.5,JSON.stringify(C.summary()));
  const p=C.probs(Float64Array.from([.25,.25,.25,.25]),Float64Array.from([.4,.3,.2,.1]));assert.ok(Math.abs(p.reduce((a,b)=>a+b,0)-1)<1e-9);
  assert.equal(policyDefaults.buyProb,'組み合わせ');
  const races=Array.from({length:30},(_,i)=>fake(i,7)),B=replay(races),f=predict(B,fake(99,7));
  assert.equal(f.buyProb,'組み合わせ');
  // 予想の上位（市場なし）は、オッズを入れ替えても変わらない
  const r2=structuredClone(fake(99,7)),ks=r2.odds.map(o=>o.odds);r2.odds=r2.odds.map((o,i)=>({...o,odds:ks[(i+3)%ks.length]}));
  const g=predict(B,r2),qa=new Map(f.top.map(x=>[x.k,x.q]));for(const x of g.top)if(qa.has(x.k))assert.ok(Math.abs(qa.get(x.k)-x.q)<1e-12);
  const rr=rng(4),seen=new Set();for(let i=0;i<800;i++)seen.add(proposePolicy(policyDefaults,rr).change.split(' ')[0]);assert.ok(seen.has('買うための確率'));
});

// ── 6.0.0 指針Ver.6：36エンジン（どれも市場を使わない）。新しい9つは探索ループが確かめてから使う
import {migrate,engineName,useOf,ENGINE_SET} from '../core/engines.mjs';
test('36エンジン：5.17.1までに採用された値（確信の強さ・効き）は6.0.0の番号に読み替える。市場のエンジンの値は捨てる',()=>{
  const old={sharpen:{1:2,15:.8,37:1.1,38:1.3,39:.9},beta:{7:1.4,31:.5},pop:.8,smooth:6};
  const c=withDefaults(old);
  assert.deepEqual(c.sharpen,{15:.8,30:1.1,31:1.3,35:.9});assert.equal(c.beta[7],1.4);assert.ok(!('31' in c.beta));assert.ok(!('pop' in c));assert.equal(c.smooth,6);
  assert.equal(c.engineSet,ENGINE_SET);assert.deepEqual(withDefaults(c),c,'2回読んでも同じ');
  assert.deepEqual(c.use,[...DEFAULT_USE]);assert.ok(NEW_IDS.every(id=>!c.use.includes(id)),'新しい9つは初めは使わない');
  assert.deepEqual(useOf({use:[3,3,99,1]}),[1,3]);assert.deepEqual(useOf({use:[]}),[...DEFAULT_USE]);
  // 前の版で記録した予想のエンジン番号は、その時の名前で出す
  assert.equal(engineName(1,'5.17.1'),'市場そのまま');assert.equal(engineName(38,'5.17.1'),'統計の模型（ふつう）');assert.equal(engineName(15,'5.17.1'),'ライン内の組');
  assert.equal(engineName(1,'6.0.0'),'予想の自己較正（全体）');assert.equal(engineName(31,'6.0.0'),'統計の模型（ふつう）');
});
test('36エンジン：新しい9つを使うと学習データがたまり、メタループが重みを付ける。探索ループは「使い始める／やめる」を試す',()=>{
  const races=Array.from({length:40},(_,i)=>{const r=fake(i,7),k=r.result.k;r.riders.forEach((x,j)=>{x.pref=['愛知','東京'][j%2];x.recent=[1+(i+j)%5,1+(i*j)%7]});return r});
  const all=replay(races,{cfg:{use:engines.map(e=>e.id)}}),keys=[...all.mem.t.keys()];
  for(const p of ['C1|','C2|','C3|','K|','D|','G|','S|','H|','F|'])assert.ok(keys.some(k=>k.startsWith(p)),p);
  const r=fake(99,7),w=all.meta.engineWeights(r,{type:'荒れ',vote:'多',day:'1'});
  for(const id of NEW_IDS)assert.ok(w[id-1]>0,'エンジン'+id);assert.ok(Math.abs(w.reduce((a,b)=>a+b,0)-1)<1e-9);
  const seen=new Set();for(let i=0;i<600;i++){const m=proposeModel(withDefaults({}),rng(i)).change;if(/を予想に使い始める$/.test(m))seen.add(m.match(/「(.+)」/)[1]);if(/を予想に使うのをやめる$/.test(m))seen.add('やめる')}
  assert.ok(seen.has('やめる'));assert.ok(engines.filter(e=>NEW_IDS.includes(e.id)).some(e=>seen.has(e.name)));
});

// ── 6.1.0 記録を失わない：記録があっても控えから戻せる（控えを土台に、今の記録にしかないレース・結果を足す）
test('復元：別の記録（入れ直した後）があっても、控えに今の記録を足し合わせて戻す。採用は控えの側を使う',async()=>{
  const A=pages[0],B=pages[1],at=(p,m)=>new Date(Date.parse(p.close)+m*60e3).toISOString();
  // 控え：前の記録（レースA・結果あり）
  let clock=at(A,-60);const old=new System(emptyState(clock),{now:()=>clock});
  await old.paste(A.card+'\n'+A.odds);clock=at(A,40);old.append('result',{id:A.id,result:{kind:'normal',k:A.k,pay:A.pay,at:clock,officialClose:A.close,finish:[]}});
  const D=pages[3];clock=at(D,-60);await old.paste(D.card+'\n'+D.odds);clock=at(D,40);old.append('result',{id:D.id,result:{kind:'normal',k:D.k,pay:D.pay,at:clock,officialClose:D.close,finish:[]}});old.rebuild();
  const backup=old.exportJSON();
  // 入れ直した後の記録（レースB・結果あり・採用1件）
  clock=at(B,-60);const cur=new System(emptyState(clock),{now:()=>clock});
  await cur.paste(B.card+'\n'+B.odds);clock=at(B,40);cur.append('result',{id:B.id,result:{kind:'normal',k:B.k,pay:B.pay,at:clock,officialClose:B.close,finish:[]}});
  cur.append('adopt',{kind:'model',value:{...cur.cfg,smooth:99},change:'今の記録だけで決めた案'});cur.rebuild();
  assert.notEqual(cur.chain,old.chain,'記録の目印は別');
  const {sys,added}=System.merge(backup,cur.state,{now:()=>clock});
  assert.deepEqual(added,{races:1,updates:0,results:1});
  assert.ok(sys.races.get(A.id).result&&sys.races.get(B.id).result,'どちらのレースも結果つきで残る');
  assert.equal(sys.races.get(B.id).frozen.tickets.length,cur.races.get(B.id).frozen.tickets.length,'予想（凍結）はそのまま');
  assert.equal(sys.integrity.ok,true);assert.equal(sys.chain,old.chain,'戻した記録の目印は控えと同じ');
  assert.notEqual(sys.cfg.smooth,99,'今の記録の採用は足さない');
  // 同じ記録の控え（古い）から戻しても、重ならない
  const mid=structuredClone(backup);mid.events=backup.events.slice(0,1);
  const again=System.merge(mid,sys.state,{now:()=>clock});
  assert.equal(again.sys.races.size,3);assert.equal(again.sys.state.events.filter(e=>e.type==='result').length,3);
  // 今の記録が控えの一部（控えの方が新しい）なら、何も足さない
  const none=System.merge(sys.exportJSON(),{events:sys.state.events.slice(0,2)},{now:()=>clock});
  assert.deepEqual(none.added,{races:0,updates:0,results:0});
  // 6.1.2：小さい控え（出来事の少ない方）を選んでも、土台は大きい記録のまま。小さい方のレースだけを足し、大きい記録の採用は捨てない
  clock=at(B,50);const big=new System(structuredClone(sys.state),{now:()=>clock});
  big.append('adopt',{kind:'model',value:{...big.cfg,smooth:7},change:'大きい記録の採用'});big.rebuild();
  const C=pages[2];clock=at(C,-60);const small=new System(emptyState(clock),{now:()=>clock});await small.paste(C.card+'\n'+C.odds);
  const sm=System.merge(small.exportJSON(),big.state,{now:()=>clock});
  assert.equal(sm.sys.chain,big.chain,'土台は大きい記録');assert.equal(sm.sys.cfg.smooth,7,'大きい記録の採用は残る');
  assert.deepEqual(sm.added,{races:1,updates:0,results:0});assert.equal(sm.sys.races.size,4);
  // 書き換えられた控えは使わない
  const bad=structuredClone(backup);bad.events[0].data.race.venue='別';
  assert.throws(()=>System.merge(bad,cur.state,{now:()=>clock}),/書き換えられています/);
});

// ── 6.3.0 固定は1点100円だけ：エンジンの中の数も変数。初めの値では予想は前と同じ。探索ループが試す
test('エンジンの中の数（cfg.k）も変数：初めの値では前と同じ確率、変えると変わる。探索ループの案にも出る',()=>{
  const r=fake(4,8);r.riders.forEach((x,k)=>{x.line=1+(k%3);x.style=k%2?'追':'逃'});
  const by=new Map();r.riders.forEach(x=>by.set(x.line,[...(by.get(x.line)||[]),x]));for(const g of by.values())g.forEach((x,j)=>{x.lineSize=g.length;x.linePos=j+1});
  const a=runEngines(context(r,null),new Memory(),wd({}));
  const b=runEngines(context(r,null),new Memory(),wd({k:{lineSize13:3,solo14:6,notNige14:5,jiriki16:9,consTop36:5}}));
  assert.notDeepEqual(Array.from(b[12]),Array.from(a[12]));assert.notDeepEqual(Array.from(b[13]),Array.from(a[13]));assert.notDeepEqual(Array.from(b[35]),Array.from(a[35]));
  assert.deepEqual(Array.from(b[6]),Array.from(a[6]),'関係ないエンジンは変わらない');
  const seen=new Set();for(let i=0;i<2000;i++){const c=proposeModel(wd({}),rng(i));if(c.kind==='k')seen.add(c.change.match(/「(.+)」/)[1]);assert.ok(c.kind,'案の種類が付く')}
  assert.ok(seen.size>=5,[...seen].join('・'));
  // 種類の重み：通りやすい種類ほど多く選ぶ
  let n=0;for(let i=0;i<1000;i++)if(proposeModel(wd({}),rng(i),1,{kindW:{k:20}}).kind==='k')n++;
  assert.ok(n>500,String(n));
});

// ── 6.3.1 読み取れないページで止まらない：理由を出し、読み取れなかったページだけを外す。そろっているのに止まっていた受け取り途中は、次に貼った時にもう一度試す
test('貼り付け：オッズ表が読み取れないときは理由を出してオッズ表だけ外す。ほかのレースは止めない。止まっていた受け取り途中も試し直す',async()=>{
  const A=pages[0],B=pages[1];let clock=new Date(Date.parse(A.close)-3*3600e3).toISOString();
  const sys=new System(emptyState(clock),{now:()=>clock});
  const badOdds=A.odds.replace('発売票数:','').replace(/\n3連複\n/,'\n2車複\n');
  const r1=await sys.paste(A.card+'\n'+badOdds);
  const it=r1.items.find(x=>x.id===A.id);assert.equal(it.state,'読み取れない',JSON.stringify(it));assert.equal(it.need,'オッズ表');
  const d=sys.summary().drafts.find(x=>x.id===A.id);assert.deepEqual(d.has,['出走表']);assert.ok(d.error);
  // 正しいオッズ表を貼れば予想になる
  const r2=await sys.paste(A.odds);assert.equal(r2.items.find(x=>x.id===A.id).state,'予想');assert.ok(!sys.summary().drafts.some(x=>x.id===A.id));
  // 出走表とオッズ表がそろったまま止まっていた受け取り途中は、別のレースを貼った時に試し直す
  clock=new Date(Date.parse(B.close)-3*3600e3).toISOString();
  const s2=new System(emptyState(clock),{now:()=>clock});
  const pg=splitPages(B.card+'\n'+B.odds);for(const p of pg)(s2.state.drafts[p.id]??={})[p.kind]=p;
  const C=pages[2];const r3=await s2.paste(C.card);
  assert.equal(r3.items.find(x=>x.id===B.id)?.state,'予想','止まっていたレースも予想になる');assert.equal(r3.items.find(x=>x.id===C.id)?.state,'待ち');
});

// ── 6.3.2 同着で着順が空欄（12/17 防府3R：3着同着、ページの着順表がコピーに入らなかった）
test('同着で着順が空欄でも、3連単の払戻の組と3連複の払戻の組が一致すれば照合する',async()=>{
  const names=['谷元','小浦','小竹','近藤','伊藤','内村','一ノ瀬'];
  const odds=[];for(let a=1;a<=7;a++)for(let b=a+1;b<=7;b++)for(let c=b+1;c<=7;c++)odds.push({k:a+'-'+b+'-'+c,odds:10});
  const race={id:'2026-12-17|防府|3',source:'v5',venue:'防府',date:'2026-12-17',round:3,grade:'FII',div:'男子',riders:names.map((n,i)=>({n:i+1,name:n+'選手',score:50})),odds,
    at:'2026-12-16T23:00:00Z',close:null,frozen:{type:'荒れ',stars:3,stake:100,tickets:[{k:'3-5-7',odds:7.8,q:.1}]}};
  const page=fs.readFileSync(new URL('./fixtures/deadheat-hofu3-empty.txt',import.meta.url),'utf8');
  const clock='2026-12-17T00:40:00Z',sys=new System(emptyState(clock),{now:()=>clock});sys.append('predict',{race});sys.rebuild();
  const r=await sys.paste(page),it=r.items[0];
  assert.equal(it.state,'照合',it.error);assert.equal(it.race.status,'的中');assert.equal(it.race.back,780);
  assert.deepEqual(it.race.result.wins,[{k:'2-3-5',pay:320},{k:'3-5-7',pay:780}]);
  // 3連単の組と合わないときは止める
  const bad=page.replace('5-3-7\t3,890円','5-3-6\t3,890円');assert.notEqual(bad,page);
  const s2=new System(emptyState(clock),{now:()=>clock});s2.append('predict',{race});s2.rebuild();
  await assert.rejects(s2.paste(bad),/3連単の払戻と照合できません/);assert.equal(s2.races.get(race.id).result,undefined);
});

// ── 6.4.0 自己分析：書き出しの先頭に短い要約を置く（ファイル全体を読まなくても成績と学習の状態が分かる）
test('自己分析：書き出しの先頭（events より前）に短い要約がある。復元にも差し支えない',()=>{
  const races=Array.from({length:30},(_,i)=>fake(i,7));
  const sys=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});sys.append('import',{from:'試験',races});sys.rebuild();
  const ex=sys.exportJSON(),t=JSON.stringify(ex);
  assert.ok(t.indexOf('"自己分析"')>0&&t.indexOf('"自己分析"')<t.indexOf('"events"'),'events より前');
  assert.ok(JSON.stringify(ex.自己分析).length<6500,'短い');
  assert.equal(ex.自己分析.再現.n,30);assert.ok(ex.自己分析.再現.回収率>=0);
  assert.equal(System.restore(JSON.parse(t),{now:()=>'2026-12-01T00:00:00Z'}).integrity.ok,true);
});

// ── 6.5.0 区分ごとに買う帯も変数（初めは区分と同じ帯）。探索ループが結果で確かめて直す
test('区分ごとに買う帯（6.15.0 利用者の運用「区分通り」）：区分と同じ帯の組だけを買う。前の版の値・探索ループでも変わらない',()=>{
  const OWN={堅め:'堅め',標準:'標準',荒れ:'荒れ'};assert.deepEqual(policyDefaults.buyBand,OWN);
  for(const v of [{buyBand:{堅め:'堅め',標準:'堅め',荒れ:'標準'}},{buyBand:{荒れ:'見送り'}},{ptsCap:3},{pickMode:'来やすい順'}])assert.deepEqual(withPolicyDefaults(v).buyBand,OWN,'前の版の値も区分通りにそろえる');
  assert.equal(withPolicyDefaults({pickMode:'来やすい順'}).pickMode,'帯で来やすい順','帯を問わない選び方は使わない');
  let n=0;
  for(let i=0;i<30;i++){const r=fake(i,9),ctx0=context(r,null),q=ctx0.pm,pays=ctx0.odds.filter(o=>o<9999).map(o=>o*100).sort((a,b)=>a-b),cuts=[pays[Math.floor(pays.length/3)],pays[Math.floor(2*pays.length/3)]],ctx={...ctx0,cuts,dmed:1};
    ['堅め','標準','荒れ'].forEach((ty,k)=>{for(const mode of ['帯で来やすい順','帯']){const d=decide(ctx,q,ty,withPolicyDefaults({pickMode:mode}),1,3);assert.equal(d.band,ty);assert.ok(d.tickets.length>=1);
      for(const t of d.tickets){n++;assert.equal(payClass(t.odds*100,cuts),k,ty+'の区分は'+ty+'の配当の組だけ')}}});
    // 見送りなし：前の版の「見送り」は区分と同じ帯に読み替える
    const old=decide(ctx,q,'荒れ',{...PD,buyBand:{荒れ:'見送り'}},1,3);assert.ok(!old.skip&&old.tickets.length>=1&&old.band==='荒れ')}
  assert.ok(n>150);
  for(let i=0;i<1500;i++){const c=proposePolicy(policyDefaults,rng(i),{buyBand:5});assert.deepEqual(withPolicyDefaults(c.value).buyBand,OWN);assert.doesNotMatch(c.change,/の区分で買う帯/)}
});

// ── 6.5.1 周回予想が2段（競り）でも読む（12/17 四日市4R：1段目 5 4｜2｜3｜7、2段目 6 1）
test('周回予想が2段でも読み取り、2段目のまとまりは別のラインとして扱う',async()=>{
  const s=fs.readFileSync(new URL('./fixtures/yokkaichi4-2026-12-17-twolines.txt',import.meta.url),'utf8');
  const clock='2026-12-17T12:30:00Z',sys=new System(emptyState(clock),{now:()=>clock});
  const r=await sys.paste(s);assert.equal(r.items[0].state,'予想',r.items[0].error);
  const race=sys.races.get('2026-12-17|四日市|4'),L=n=>race.riders.find(x=>x.n===n);
  assert.equal(L(5).linePos,1);assert.equal(L(4).linePos,2);assert.equal(L(6).linePos,1);assert.equal(L(1).linePos,2);assert.equal(L(6).line,L(1).line);assert.notEqual(L(6).line,L(5).line);
  assert.equal(L(2).linePos,0,'単騎');assert.equal(race.frozen.tickets.length>0,true,'見送りなし');
});

// ── 6.5.2 夜のレースの結果：払戻金の更新が翌日（0:08）でも、前日のレースとして照合する（12/17 四日市4R）
test('夜のレースの結果：払戻金の更新日が翌日でも前日のレースと照合する。昼のレースは今までどおり',async()=>{
  const pre=fs.readFileSync(new URL('./fixtures/yokkaichi4-2026-12-17-twolines.txt',import.meta.url),'utf8');
  const page=fs.readFileSync(new URL('./fixtures/yokkaichi4-2026-12-17-result-night.txt',import.meta.url),'utf8');
  let clock='2026-12-17T12:30:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  assert.equal((await sys.paste(pre)).items[0].state,'予想');
  clock='2026-12-17T23:19:00Z';
  const it=(await sys.paste(page)).items[0];
  assert.equal(it.state,'照合',it.error);assert.equal(it.race.id,'2026-12-17|四日市|4');
  assert.equal(it.race.result.k,'1-5-6');assert.equal(it.race.result.pay,460);
  // 予想していない夜のレースは、レースの日（12/17）で伝える
  const s3=new System(emptyState(clock),{now:()=>clock});
  await assert.rejects(s3.paste(page),/12\/17 四日市 4Rは予想の記録がない/);
});

// ── 6.6.0 買い方の既定の変更：後検証に登録し、検証中の買い方の案を合わせ直す。見送りは「率」で比べ、見送りのレースは集計・表示を分ける
test('既定の変更：後検証に登録し、同じ変数の案は外し、ほかの案は新しい既定に合わせる（1回だけ）。利用者の運用（買う帯は区分通り）は登録しない',()=>{
  const races=Array.from({length:30},(_,i)=>fake(i,7));
  const s1=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});s1.append('import',{from:'試験',races});
  const st=structuredClone(s1.state);delete st.loop.applied;
  const OLD={堅め:'堅め',標準:'堅め',荒れ:'標準'};
  st.loop.trials=[{kind:'policy',value:{...policyDefaults,buyBand:OLD},change:'「荒れ」の区分で買う帯 「荒れ」→「標準」',since:1},{kind:'policy',value:{...policyDefaults,pickMode:'来やすい順'},change:'買い目の選び方 「帯で来やすい順」→「来やすい順」',since:1},
    {kind:'policy',value:{...policyDefaults,ptsCap:4},change:'点数の上限 3点→4点',since:1},{kind:'policy',value:{...policyDefaults,buyBand:OLD,ptsCap:3,tau:1.3},change:'基準 1→1.3',since:1},{kind:'model',value:{},change:'予想の案',since:1}];
  const s2=new System(st,{now:()=>'2026-12-01T00:00:00Z'}),L=s2.state.loop;
  assert.ok(L.applied.includes('6.13.0-点数')&&L.applied.includes('6.15.0-区分通り'));
  assert.deepEqual(L.trials.map(t=>t.change),['基準 1→1.3','予想の案'],'買う帯・帯を問わない選び方・点数を動かす案は外す');
  assert.equal(L.trials[0].value.ptsCap,2,'ほかの案は新しい既定に合わせる');
  const post=L.post.find(a=>a.byVersion==='6.13.0-点数');assert.ok(post&&!post.done);assert.equal(post.prev.ptsCap,3);assert.equal(post.value.ptsCap,2);
  assert.ok(!L.post.some(a=>/6\.6\.0|6\.13\.0（?）?：荒れのレースは中穴/.test(a.change)),'利用者の運用で前の値に戻しても同じになる変更は、後検証に登録しない');
  assert.ok(L.metaLog.some(m=>/買う帯の変更（Ver\.6\.15\.0/.test(m.text)));
  const s3=new System(structuredClone(s2.state),{now:()=>'2026-12-01T00:00:00Z'});
  assert.equal(s3.state.loop.post.length,L.post.length,'2回目は登録しない');assert.equal(s3.state.loop.metaLog.filter(m=>/6\.15\.0/.test(m.text)).length,1);
  // 新しく入れたとき（記録なし）は登録しない
  const s4=new System(emptyState('2026-12-01T00:00:00Z'));assert.ok(s4.state.loop.applied.includes('6.6.0'));assert.ok(!(s4.state.loop.post||[]).length);
  // 買い方の案は収支で比べる（6.13.0 回収率を最重視）
  assert.equal(compareMode(policyDefaults,{...policyDefaults,ptsCap:3}),'rate');
});
test('見送りなし：どのレースも1点以上買い、結果は的中か不的中になる（12/17 四日市4R）',async()=>{
  const pre=fs.readFileSync(new URL('./fixtures/yokkaichi4-2026-12-17-twolines.txt',import.meta.url),'utf8');
  const page=fs.readFileSync(new URL('./fixtures/yokkaichi4-2026-12-17-result-night.txt',import.meta.url),'utf8');
  let clock='2026-12-17T12:30:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  await sys.paste(pre);const race=sys.races.get('2026-12-17|四日市|4');
  assert.ok(race.frozen.tickets.length>=1);if(race.frozen.tickets.length)assert.equal(race.frozen.mode,'帯で来やすい順');
  clock='2026-12-17T23:19:00Z';const it=(await sys.paste(page)).items[0];
  assert.equal(it.state,'照合',it.error);assert.ok(['的中','不的中'].includes(it.race.status));
  assert.ok(it.race.review.length>=1&&!it.race.review[0].skip);
  const S=sys.summary();assert.equal(S.stats.live.n,1);assert.equal(S.stats.live.skip,0);
  for(let i=0;i<2000;i++){const c=proposePolicy(policyDefaults,rng(i)).value;assert.ok(c.ptsMin.every(v=>v>=1));assert.ok(Object.values(c.buyBand).every(v=>v!=='見送り'))}
});
test('連続不的中は、見送り（投資0円）を数えない',()=>{
  const rows=[{stake:300,back:0},{stake:0,back:0},{stake:0,back:0},{stake:200,back:0},{stake:100,back:500}];
  assert.equal(drawdown(rows).longestMiss,2);
});
test('買い方の案の判定：選別で勝つ割合から、見分けるのに要る違いの件数を見積もる（早すぎる判定で良い案を落とさない）',async()=>{
  const {signNeed}=await import('../core/stats.mjs');
  assert.equal(signNeed(.5,.05,.8),Infinity);assert.equal(signNeed(.9,.05,.8),8);
  assert.ok(signNeed(.7,.05,.8)>signNeed(.8,.05,.8));
  const m=signNeed(.8,.05,.8);let k=0;while(binomUpper(m,k,.5)>=.05)k++;assert.ok(binomUpper(m,k,.8)>=.8,'見分けられる確率が8割以上');
});

// ── 6.7.0 区分・配当・オッズを「円」でつなぐ：区分の物差しは1番人気の配当
test('区分の物差し：1番人気の配当（いちばん低いオッズ×100円）を、同じ車立ての過去レースで3等分して区分を決める',()=>{
  const races=Array.from({length:40},(_,i)=>fake(i,7));
  const ctx=context(races[0],null);assert.equal(ctx.fav,Math.round(100*Math.min(...ctx.odds)));
  assert.equal(policyDefaults.typeBasis,'荒れの見込み','6.10.0の既定');
  const B=replay(races,{pol:{...policyDefaults,typeBasis:'1番人気の配当'}});let n=0;
  for(const r of races){const d=B.derived.get(r.id);if(d.by!=='1番人気の配当')continue;n++;
    assert.equal(d.value,d.fav);assert.ok(d.bounds[0]<=d.bounds[1]);
    assert.equal(d.type,d.fav<d.bounds[0]?'堅め':d.fav<d.bounds[1]?'標準':'荒れ','区分は1番人気の配当と境目（円）で決まる')}
  assert.ok(n>=25,String(n));
  assert.equal(B.derived.get(races[0].id).by,'混戦度','記録が足りないうちは混戦度');
  // 探索ループは3つの決め方を比べる
  const seen=new Set();for(let i=0;i<3000;i++){const c=proposePolicy(policyDefaults,rng(i));if(/①区分の決め方/.test(c.change))seen.add(c.value.typeBasis)}
  assert.deepEqual([...seen].sort(),['1番人気の配当','混戦度','荒れ具合'].sort());
  const seen2=new Set();for(let i=0;i<3000;i++){const c=proposePolicy({...policyDefaults,typeBasis:'混戦度'},rng(i));if(/①区分の決め方/.test(c.change))seen2.add(c.value.typeBasis)}
  assert.deepEqual([...seen2].sort(),['荒れの見込み','1番人気の配当','荒れ具合'].sort());
});
test('区分の物差しの画面と後検証：レースに1番人気の配当・境目・払戻の境目を出し、混戦度からの変更を後検証に登録する',async()=>{
  const races=Array.from({length:30},(_,i)=>fake(i,7));
  const s1=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});s1.append('import',{from:'試験',races});
  const st=structuredClone(s1.state);st.loop.applied=['6.6.0'];
  const s2=new System(st,{now:()=>'2026-12-01T00:00:00Z'});
  // 6.10.0で同じ変数（区分の決め方）をまた変えたので、後検証は新しい方（1番人気の配当→荒れの見込み）だけ
  const post=s2.state.loop.post.find(a=>a.change.includes('6.10.0'));assert.ok(post);assert.equal(post.prev.typeBasis,'1番人気の配当');assert.equal(post.value.typeBasis,'荒れの見込み');
  assert.ok(!s2.state.loop.post.some(a=>a.change.includes('6.7.0')),'古い方は登録しない');
  const v=s2.view([...s2.races.values()].at(-1));assert.equal(v.by,'荒れの見込み');assert.ok(v.byValue>0&&v.byValue<1&&v.bounds.length===2);
  const sc=s2.kubunScale();assert.equal(sc.by,'荒れの見込み');const tc=sc.rows.find(x=>x.field===7).typeCuts;assert.ok(tc.length===2&&tc[0]<=tc[1]&&tc[1]<1);
  assert.ok(s2.analysis().区分と配当の物差し.rows.length>=1);
});
test('区分の割合は共通：区分・結果（払戻）・買う帯を同じ割合で分ける。探索ループも1つの割合を動かす',()=>{
  assert.deepEqual(withPolicyDefaults({typeQ:[.3,.6],payQ:[.5,.8]}).payQ,[.3,.6]);
  assert.ok(!POLICY_KINDS.includes('payQ'));
  let n=0;for(let i=0;i<3000;i++){const c=proposePolicy(policyDefaults,rng(i));if(/①区分の割合/.test(c.change)){n++;assert.deepEqual(c.value.payQ,c.value.typeQ)}}
  assert.ok(n>20,String(n));
});
test('区分と配当の関係表：区分ごとに、それより前の結果の割合と払戻の中央を学ぶ（予想の時点の値）',async()=>{
  const {relTable}=await import('../core/brain.mjs');
  const races=Array.from({length:60},(_,i)=>fake(i,7));const B=replay(races);
  const list=[...races].sort((a,b)=>Date.parse(a.close||a.at)-Date.parse(b.close||b.at)||a.id.localeCompare(b.id));
  let seen={堅め:0,標準:0,荒れ:0},checked=0;
  for(const r of list){const d=B.derived.get(r.id);if(d.rel){assert.equal(d.rel.n,seen[d.type],'それより前の同じ区分の件数');assert.ok(Math.abs(d.rel.share.reduce((a,b)=>a+b,0)-1)<1e-9);checked++}
    if(r.result?.kind==='normal'&&d.cuts)seen[d.type]++}
  assert.ok(checked>20,String(checked));
  const T=relTable(B.rel);assert.equal(T.length,3);assert.ok(Math.abs(T.reduce((a,x)=>a+x.ratio,0)-1)<1e-9);assert.ok(T.every(x=>!x.n||x.payMed>0));
});
test('画面の数字（6.7.1）：前の版の予想は、そのときの区分の関係表を出す。版ごとの成績と後検証の進み具合',async()=>{
  const races=Array.from({length:40},(_,i)=>fake(i,7));
  const s=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});s.append('import',{from:'試験',races});s.rebuild();
  let checked=0;
  for(const r of s.races.values()){const d=s.brain.derived.get(r.id);const other=['堅め','標準','荒れ'].find(t=>t!==d?.type);if(!d?.relAll?.[other])continue;
    r.frozen={...(r.frozen||{}),type:other,tickets:r.frozen?.tickets||[]};
    const v=s.view(r);assert.equal(v.type,other);assert.deepEqual(v.rel,d.relAll[other],'区分を変えて予想した記録は、その区分の関係表');checked++;if(checked>=3)break}
  assert.ok(checked>=1);
  assert.ok(Array.isArray(s.byVersion())&&Array.isArray(s.postChecks()));
});

// ── 6.7.3 後検証で悪かった変更は、戻す案を検証の先頭に入れる。採用できたら採用の余裕を基準1回分戻す
test('戻す案：後検証で前より悪かった変更の前の値を、検証の先頭に入れる（同じ案は重ねない）。採用で余裕が戻る',async()=>{
  const {rewardWealth,wealthMax}=await import('../core/explore.mjs');
  const s=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});
  const a={kind:'policy',prev:{...policyDefaults,ptsCap:2},change:'1レースの点数の上限 2点→3点'};
  const t=s.revertTrial(a,{needM:12});assert.equal(s.state.loop.trials[0],t);assert.equal(t.change,'戻す：1レースの点数の上限 2点→3点');
  assert.equal(t.value.ptsCap,2);assert.equal(t.needM,12);assert.equal(t.revert,true);
  assert.equal(s.revertTrial(a,{needM:12}),null,'同じ戻す案は重ねない');
  const m=s.revertTrial({kind:'model',prev:{x:1},change:'案'},{need:Infinity});assert.ok(Number.isFinite(m.need),'判定に要る件数は上限まで');
  const P={alpha:.05,cap:2,free:.5,wealth:.01};rewardWealth(P);assert.equal(P.wealth,.06);
  P.wealth=wealthMax(P);rewardWealth(P);assert.equal(P.wealth,wealthMax(P),'上限は超えない');
});

// ── 6.8.0 区分→人気帯の並行記録（検証用・購入とは別）
test('並行記録：同じオッズは同じ帯、合う組がなければ候補なし、物差しは下位25％・上位25％・上位5％',async()=>{
  const A=await import('../core/anaband.mjs');
  const pays=Array.from({length:100},(_,i)=>100*(i+1));const y=A.cutsOf(pays,A.YARDSTICK);
  assert.ok(Math.abs(y.k-2575)<1e-9&&Math.abs(y.a-7525)<1e-9&&Math.abs(y.o-9505)<1e-9);
  assert.equal(A.labelOf(2000,y),'堅め');assert.equal(A.labelOf(5000,y),'標準');assert.equal(A.labelOf(8000,y),'穴');assert.equal(A.labelOf(9600,y),'大穴');
  // 同じオッズの組は同じ帯（境界の近くでも二分しない）
  const L={keys:['a','b','c','d'],odds:[75.3,75.3,75.3,3],pm:[.1,.1,.1,.7],dmed:1,gamma:1};
  const bands=L.odds.map(o=>A.bandOfCombo(o*100,y));assert.equal(new Set(bands.slice(0,3)).size,1);
  // 合う組がなければ候補なし（上位人気で穴埋めしない）
  assert.deepEqual(A.picks({...L,odds:[2,2,2,2]},[.25,.25,.25,.25],'荒れ',y),[]);
  assert.equal(A.groupKey('ガールズ',7),'ガールズ7車');assert.equal(A.groupKey(undefined,9),'男子9車');
  assert.equal(A.poolFor([{key:'男子7車',field:7,pay:1}],'男子7車',7),null,'記録が足りなければ未判定');
});
test('並行記録：人気帯や穴の条件を変えても、区分と購入の買い目は動かない。物差しはそのレースより前の結果だけ',async()=>{
  const A=await import('../core/anaband.mjs');
  const races=Array.from({length:70},(_,i)=>{const r=fake(i,7);r.result.pay=200+((i*37)%50)*90;return r});
  const B1=replay(races);const keep=structuredClone(A.VT_SETTINGS);
  A.VT_SETTINGS[0].are=.4;A.VT_SETTINGS[0].oana=.2;A.VT_SETTINGS[0].katame=.1;
  let B2;try{B2=replay(races)}finally{A.VT_SETTINGS.splice(0,A.VT_SETTINGS.length,...keep)}
  let judged=0,diff=0;
  for(const r of races){const a=B1.derived.get(r.id),b=B2.derived.get(r.id);
    assert.equal(a.type,b.type,'区分は動かない');assert.deepEqual(a.decision.tickets.map(t=>t.k),b.decision.tickets.map(t=>t.k),'購入の買い目は動かない');
    if(a.vt?.state==='判定'){judged++;if(JSON.stringify(a.vt.sets[0].tickets)!==JSON.stringify(b.vt.sets[0].tickets))diff++}}
  assert.ok(judged>20,String(judged));assert.ok(diff>0,'検証用の予想目は設定で変わる');
  // 物差しはそれより前の結果だけ（件数がそのレースより前の確定数と同じ）
  const list=[...races].sort((a,b)=>Date.parse(a.close||a.at)-Date.parse(b.close||b.at)||a.id.localeCompare(b.id));let before=0;
  for(const r of list){const d=B1.derived.get(r.id);if(d.vt?.state==='判定')assert.equal(d.vt.yard.n,before);if(r.result?.kind==='normal')before++}
});
test('荒れ専門の運用（6.8.0）：購入候補は荒れの区分だけ（1点以上）。堅め・標準は予想と並行記録だけ。探索ループは購入する区分を動かさない',async()=>{
  const {applyScope,inScope}=await import('../core/policy.mjs');
  assert.deepEqual(policyDefaults.buyTypes,['荒れ']);
  assert.deepEqual(withPolicyDefaults({buyTypes:['x']}).buyTypes,['荒れ']);assert.deepEqual(withPolicyDefaults({buyTypes:['堅め','荒れ']}).buyTypes,['堅め','荒れ']);
  for(let i=0;i<20;i++){const r=fake(i,7),ctx=context(r,null),q=ctx.pm;
    for(const t of ['堅め','標準']){const d=applyScope(decide(ctx,q,t,policyDefaults,1,3),t,policyDefaults);assert.ok(d.outOfScope&&!d.tickets.length&&d.stake===0)}
    const a=applyScope(decide(ctx,q,'荒れ',policyDefaults,1,3),'荒れ',policyDefaults);assert.ok(!a.outOfScope&&a.tickets.length>=1,'荒れは見送りなし')}
  assert.ok(inScope('荒れ',policyDefaults)&&!inScope('堅め',policyDefaults));
  for(let i=0;i<2000;i++){const c=proposePolicy(policyDefaults,rng(i));assert.deepEqual(c.value.buyTypes,['荒れ'])}
  // 自信度の順位は、買わない区分も含めた全レースで数える（買わない区分の値0で順位がずれない）
  const races=Array.from({length:40},(_,i)=>fake(i,7)),B=replay(races);
  assert.equal(B.edges.length,races.length);
  for(const r of races){const d=B.derived.get(r.id);if(d.type!=='荒れ')assert.ok(d.decision.outOfScope&&!d.decision.tickets.length)}
});
test('6.8.1：荒れ見込みの較正は順位を変えない（ロジスティック）',async()=>{
  const A=await import('../core/anaband.mjs');
  const cal=A.newCal();for(let i=0;i<200;i++){const p=.05+.4*((i*37)%100)/100;A.calAdd(cal,p,((i*53)%100)/100<p*1.2)}
  const ps=[.05,.1,.2,.3,.45],cs=ps.map(p=>A.calibrate(cal,p));for(let i=1;i<cs.length;i++)assert.ok(cs[i]>cs[i-1],'順位を保つ');
  assert.equal(A.calibrate(A.newCal(),.3),.3,'記録が少ないうちはそのまま');
  assert.ok(Math.abs(A.aucOf([{p:.9,y:1},{p:.1,y:0}])-1)<1e-9);
});
test('帯で来やすい順（6.13.0・6.15.0）：荒れの区分は荒れの配当の組から来やすい順に、点数の上限まで。取りガミ防止は守る。探索ループは帯の決まりの中の選び方だけを行き来する',()=>{
  assert.equal(policyDefaults.pickMode,'帯で来やすい順');assert.equal(policyDefaults.ptsCap,2);assert.equal(policyDefaults.buyBand.荒れ,'荒れ');
  let banded=0;
  for(let i=0;i<30;i++){const r=fake(i,7),ctx0=context(r,null),q=ctx0.pm.map((p,j)=>p*(1+.5*Math.sin(i+j)));const s=q.reduce((a,b)=>a+b,0);for(let j=0;j<q.length;j++)q[j]/=s;
    const pays=ctx0.odds.filter(o=>o<9999).map(o=>o*100).sort((a,b)=>a-b),ctx={...ctx0,cuts:[pays[Math.floor(pays.length/3)],pays[Math.floor(2*pays.length/3)]],dmed:1};
    const d=decide(ctx,q,'荒れ',policyDefaults,1,3);assert.equal(d.mode,'帯で来やすい順');assert.equal(d.band,'荒れ');assert.ok(d.tickets.length>=1&&d.tickets.length<=2);
    const inBand=[...q.keys()].filter(j=>ctx.odds[j]<9999&&payClass(ctx.odds[j]*100,ctx.cuts)===2).sort((a,b)=>q[b]-q[a]);
    if(inBand.length>=2){banded++;assert.deepEqual(d.tickets.map(t=>t.k),inBand.slice(0,2).map(j=>ctx.keys[j]),'荒れの配当の組の中で来やすい順')}
    for(const t of d.tickets)assert.ok(t.odds*1>d.tickets.length,'取りガミ防止')}
  assert.ok(banded>20);
  const seen={};for(let i=0;i<3000;i++){const c=proposePolicy(policyDefaults,rng(i));if(/買い目の選び方/.test(c.change)){seen[c.value.pickMode]=(seen[c.value.pickMode]||0)+1}}
  assert.deepEqual(Object.keys(seen),['帯'],JSON.stringify(seen));
});
test('6.8.3：取りガミ防止の見込み幅は25％。取りガミ防止のしかた（減らす／最大）も変数で、どちらも取りガミにならない',()=>{
  assert.equal(policyDefaults.gamiQ,.25);assert.equal(policyDefaults.gamiPick,'減らす');
  for(let i=0;i<30;i++){const r=fake(i,7),ctx=context(r,null),q=ctx.pm;
    for(const gp of ['減らす','最大']){const d=decide(ctx,q,'荒れ',{...policyDefaults,gamiPick:gp},.4,3);const n=d.tickets.length;assert.ok(n>=1&&n<=3);
      if(n>1)for(const t of d.tickets)assert.ok(t.odds*.4>n,'取りガミにならない')}}
});

// ── 6.8.4 採用の基準（メタループ）は、探索ループ自身が採用した案の後検証だけで動かす。版の更新の後検証で下がった基準は1回だけ戻す
test('採用の基準：版の更新の後検証は数えず、それで下がった基準は戻す',()=>{
  const races=Array.from({length:30},(_,i)=>fake(i,7));
  const s1=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2026-12-01T00:00:00Z'});s1.append('import',{from:'試験',races});
  const V=ver=>({kind:'policy',prev:policyDefaults,value:policyDefaults,change:'買い方の既定の変更（Ver.'+ver+'）：試験',since:1,done:true});
  const st=structuredClone(s1.state);st.loop.applied=(st.loop.applied||[]).filter(x=>x!=='6.8.4-基準');
  st.loop.params={...(st.loop.params||{}),alpha:.025};st.loop.post=[{...V('6.6.0'),ok:true},{...V('6.7.0'),ok:false},{...V('6.8.2'),ok:true,byVersion:'6.8.2'}];
  const s2=new System(structuredClone(st),{now:()=>'2026-12-01T00:00:00Z'});
  assert.equal(s2.state.loop.params.alpha,.05,'版の更新の後検証だけで下がった基準は戻す');
  assert.ok(s2.state.loop.metaLog.some(m=>/0\.025→0\.05/.test(m.text)));
  // 探索ループ自身の採用（戻す案も含む）の後検証があれば、そのまま
  const st2=structuredClone(st);st2.loop.post.push({kind:'policy',prev:policyDefaults,value:policyDefaults,change:'戻す：区分の決め方の既定の変更（Ver.6.7.0）：試験',since:1,done:true,ok:false});
  assert.equal(new System(st2,{now:()=>'2026-12-01T00:00:00Z'}).state.loop.params.alpha,.025);
  // 2回目は何もしない
  const st3=structuredClone(s2.state);st3.loop.params.alpha=.02;
  assert.equal(new System(st3,{now:()=>'2026-12-01T00:00:00Z'}).state.loop.params.alpha,.02);
});

// ── 6.10.0 区分の決め方「荒れの見込み」：結果が荒れ寄りになる確率で、同じ車立ての過去レースを3等分する
test('区分の決め方「荒れの見込み」：結果が荒れ寄りになる確率と境目で区分が決まる（その時点より前の記録だけ）',async()=>{
  const races=Array.from({length:40},(_,i)=>fake(i,7));const B=replay(races);let n=0;
  for(const r of races){const d=B.derived.get(r.id);if(d.by!=='荒れの見込み')continue;n++;
    assert.equal(d.value,d.are);assert.equal(d.are,d.oP[2]);assert.ok(d.bounds[0]<=d.bounds[1]);
    assert.equal(d.type,d.are<d.bounds[0]?'堅め':d.are<d.bounds[1]?'標準':'荒れ')}
  assert.ok(n>=10,String(n));
  // 買い方の再現（探索ループ）でも同じ決め方で区分する
  const {policyOutcome}=await import('../core/explore.mjs');
  const ids=races.map(r=>r.id),o=policyOutcome(B.derived,withPolicyDefaults(policyDefaults),ids);
  assert.ok([...o.values()].length>0);
});
// 6.12.2：自動取得を始めた後は、使う人に「オッズ表を貼り直す」を勧めない。予想の時刻は自動取得の行で示す
test('自動取得の後は、貼り直しを勧めない（6.12.2）',()=>{
  const mk=(i,mins,fetched)=>({id:'r'+i,date:'2026-12-'+(10+i%10),type:'荒れ',P:.2,plan:100,stake:300,hit:false,back:0,luck:0,drop:0,gami:false,mins,repaste:0,fetched});
  const paste=Array.from({length:10},(_,i)=>mk(i,90,false)),auto=Array.from({length:5},(_,i)=>mk(20+i,5,true));
  const who=P=>P.actions.filter(a=>a.who==='使う人').map(a=>a.text).join('／');
  assert.match(who(pdca(paste,{gap:24,sim:false})),/貼り直す/,'貼り付けだけなら勧める');
  const A=pdca([...paste,...auto],{gap:24,sim:false});
  assert.doesNotMatch(who(A),/貼り直す/,'自動取得を始めた後は勧めない');
  const k=A.plan.find(x=>x.name==='予想の時刻（自動取得）');assert.ok(k);assert.equal(k.check,'○');assert.match(k.actual,/5分前/);
  assert.equal(A.plan.find(x=>x.name==='貼る時刻').actual,'締切の中央90分前・直前は0/10R','貼る時刻は貼り付けのレースだけ');
  assert.match(who(pdca([...paste,...auto,mk(30,80,false)],{gap:24,sim:false})),/貼り直す/,'自動取得の後にも早く貼ったなら勧める');
});
// 6.13.0：回収率を最重視。収支で比べるときは的中率を条件にせず、回収率と収支の両方が上回ること。点数が少ないだけで勝たないよう、収支の差の大きさでも確かめる
test('回収率を最重視（6.13.0）：的中が減っても回収率と収支が上回れば良い案。外れで点数が少ないだけでは確率が下がらない',()=>{
  const ids=Array.from({length:40},(_,i)=>'r'+i);
  // 比較案：的中は少ないが、当たると配当が大きい
  const base=new Map(ids.map((id,i)=>[id,{hit:i%3===0,profit:i%3===0?200:-300,stake:300}]));
  const cand=new Map(ids.map((id,i)=>[id,{hit:i%8===0,profit:i%8===0?2800:-200,stake:200}]));
  const c=comparePolicy(base,cand,ids,'rate');assert.ok(c.candHitRate<c.baseHitRate);assert.ok(c.candROI>c.baseROI&&c.candProfit>c.baseProfit);assert.ok(better(c),'的中率が下がっても良い案');
  // 点数を減らすだけ（外れで100円ずつ得をし、当たりを落とす）：勝ち負けの数では勝っても、収支の差の大きさで確かめる
  const fewer=new Map(ids.map((id,i)=>[id,{hit:false,profit:-200,stake:200}]));
  const c2=comparePolicy(base,fewer,ids,'rate');assert.ok(c2.candOnly>c2.baseOnly);assert.ok(!better(c2),'収支が下回る');assert.ok(c2.p>.5,'収支の差の大きさでは良くない');
});
// 6.14.0：区分の境目を決める履歴の長さ（直近のR数。0＝全部）も変数。探索ループが動かす
test('区分の境目を決める履歴の長さ（6.14.0）：直近だけで境目を決められ、既定は全部。探索ループの案にもなる',()=>{
  const hist=[...Array.from({length:60},(_,i)=>({field:7,h:i})),...Array.from({length:30},(_,i)=>({field:7,h:100+i}))];
  const all=classify(105,hist,7,null,[1/3,2/3],9),rec=classify(105,hist,7,null,[1/3,2/3],9,30);
  assert.equal(all.type,'荒れ');assert.equal(rec.type,'堅め','直近30Rだけなら、105は低い方');assert.match(rec.basis,/直近30R/);
  assert.equal(policyDefaults.typeWin,0);
  let n=0;for(let i=0;i<4000;i++){const c=proposePolicy(policyDefaults,rng(i));if(/区分の境目を決める履歴/.test(c.change)){n++;assert.ok(c.value.typeWin>=0)}}
  assert.ok(n>10,String(n));
});

// ── 6.17.0 変えたことの確かめ：買ったレースだけを数え、偶然と区別できるときだけ良い・悪いと言う
test('変えたことの確かめ：買っていないレースは数えない。50レース買うまでは判定しない。片方だけの当たりが少ないうちは良い・悪いと言わない（6.17.0）',()=>{
  const now=()=>'2026-12-01T00:00:00Z',make=n=>{const s=new System(emptyState(now()),{now});s.append('import',{from:'試験',races:Array.from({length:n},(_,i)=>fake(i,7))});s.rebuild();return s};
  const s=make(40),V={kind:'policy',value:structuredClone(s.pol),change:'試験の既定の変更（Ver.6.13.0）',since:-1,done:false,byVersion:'6.13.0-点数',prev:{...s.pol,ptsCap:3}};
  const j=s.judgePost(V),bought=[...s.brain.derived.values()].filter(d=>d.decision?.stake&&d.lite).length;
  assert.equal(j.n,bought,'買ったレースだけを数える');assert.ok(bought<40);
  assert.ok(bought<50);assert.equal(j.state,'確かめ中');assert.equal(j.done,false);assert.equal(j.next,50);
  const L=make(200),J=L.judgePost({...V,prev:{...L.pol,ptsCap:3},value:structuredClone(L.pol)});assert.ok(J.n>=50,String(J.n));assert.ok(J.was.stake>=J.now.stake,'3点の方が投資は多い');if(J.only<8)assert.ok(!['良い','悪い'].includes(J.state));
  assert.equal(L.judgePost({...V,prev:{...L.pol,ptsMax:[2,2,2,2,2]},value:L.pol,byVersion:undefined}).state,'違いなし','今の買い方で効かない変数は「違いなし」');
  assert.equal(L.judgePost({...V,byVersion:undefined,prev:structuredClone(L.pol)}).state,'比べられない');
  assert.equal(L.judgePost({...V,value:{...L.pol,ptsCap:5},prev:{...L.pol,ptsCap:3}}).state,'比べられない','そのあと別の値に変えたもの');
  // 前の数え方で済ませた分は、1回だけ数え直す
  const st=structuredClone(L.state);st.loop.applied=st.loop.applied.filter(x=>x!=='6.17.0-数え直し');st.loop.post=[{...V,done:true,ok:true,n:20,prev:{...L.pol,ptsCap:3},value:structuredClone(L.pol)}];
  const r=new System(st,{now});assert.equal(r.state.loop.post[0].done,false);assert.ok(r.state.loop.metaLog.some(m=>/数え直す/.test(m.text)));
});
