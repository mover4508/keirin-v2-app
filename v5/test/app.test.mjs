// 画面（7.0.0で作り直し）：1レースの予想を、1枚の券で見せる。記録が無くても・あっても、自動取得が切でも入でも、5つの競技の5つのタブが止まらずに描けるか。折りたたみの中身も全部作ってみる。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {System,emptyState,VERSION} from '../core/system.mjs';
import {screen} from './dom.mjs';
import {open,allTabs,clean,base,TABS} from './gamen.mjs';
import {keirinHi,autoHi,funeHi,keibaHi,chihouHi} from './hi.mjs';
import {WAYS} from '../app/susumekata.mjs';
const flat=t=>t.replace(/\u200b/g,''),byClose=(a,b)=>Date.parse(a.close)-Date.parse(b.close);
// 画面の部品だけを使うとき（描く相手を、試験用に替える）
const buhin=async fn=>{const scr=screen(),keep=[globalThis.document,globalThis.Node];globalThis.document=scr.document;globalThis.Node=scr.Node;try{return await fn()}finally{[globalThis.document,globalThis.Node]=keep}};
const ways=t=>{assert.equal(Object.keys(WAYS).length,8);for(const [name,x] of Object.values(WAYS)){assert.ok(t.includes(name),name);assert.ok(t.includes(x),x)}};
// 競輪の1日の、13時（終わったレース・結果待ち・これからのレースがある）
// 普通の券と一覧の配置を検証するため、UI試験の見本だけ比較専用の状態にする。実際の見送り判定・履歴は変更しない。
const comparable=v=>v?.reviewGate?{...v,reviewGate:{...v.reviewGate,decision:'比較専用',reasons:['RESEARCH_ONLY']}}:v;
const layoutHi=(...a)=>{const x=keirinHi(...a),sum=x.summary,det=x.detail;x.summary=()=>{const s=sum();return {...s,races:s.races.map(comparable),pending:s.pending.map(comparable)}};x.detail=id=>comparable(det(id));return x};
let KR=null;const keirin=async()=>KR??=(async()=>{const x=layoutHi(null);await x.until('12:20');return x})();

test('画面：記録が無くても、5つのタブを描ける（この画面だけで動かすとき）',async()=>{
  const a=await open({mode:''});
  try{assert.equal(a.status.textContent,'自動取得は切れています');assert.equal(a.ver.textContent,'Ver.'+VERSION);
    const T=await allTabs(a);for(const t of TABS)clean(T[t].text,t+'：');assert.match(T.kekka.text,/まだありません/);assert.match(T.seiseki.text,/まだありません/);assert.match(T.hozon.text,/書き出す/)}
  finally{a.close()}
});
test('券：方式の札・買う組・どうなれば当たりか・10回に何回・当たるといくら・自信度・区分の見立て。使うお金は、組の数×100円で言う',async()=>buhin(async()=>{
  const F=await import('../app/fuda.mjs'),v=(hou,name,ks,o={})=>({venue:'川口',round:3,sport:'auto',n:8,hou,name,type:'標準',stars:4,P:.62,kubun:{P:[.21,.5,.29]},tickets:ks.map((k,i)=>({k,yen:183+40*i})),...o});
  const N=(hou,k,o={})=>F.nerai(v(hou,'',[].concat(k),o));
  assert.equal(N('T','T:5'),'5番が1着なら当たり');assert.equal(N('F','F:5'),'5番が3着までに入れば当たり');assert.equal(N('F','F:5',{sport:'fune',n:6}),'5番が2着までに入れば当たり');assert.equal(N('W','W:1-5'),'1番と5番が、どちらも3着までに入れば当たり');assert.equal(N('Q','Q:1-5'),'1番と5番が、1着と2着なら当たり（どちらが先でも）');assert.equal(N('E','E:5>1'),'5番が1着、1番が2着なら当たり');assert.equal(N('R','1-2-5'),'1番と2番と5番が、みんな3着までに入れば当たり（順番は自由）');assert.equal(N('S','S:5>1>2'),'5番が1着、1番が2着、2番が3着なら当たり');
  assert.equal(N('W',['W:1-5','W:2-5']),'どれかの組が、どちらも3着までに入れば当たり');assert.equal(N('Q',['Q:1-5','Q:2-5']),'どれかの組が、1着と2着なら当たり（どちらが先でも）');for(const h of ['T','F','E','R','S'])assert.match(N(h,[h==='R'?'1-2-3':h+':1',h==='R'?'1-2-4':h+':2']),/^どれかの組が、.*当たり/);
  assert.deepEqual([.62,.96,.5,.04,.012,0].map(F.kai),['10回に6回くらい','ほとんど毎回','10回に5回くらい','約25回に1回','約83回に1回','—']);
  const one=F.fuda(v('W','ワイド',['W:1-5'])).textContent,two=F.fuda(v('W','ワイド',['W:1-5','W:2-5','W:3-5'])).textContent;assert.match(one,/川口 3R.*ワイド15.*どちらも3着までに入れば当たり.*10回に6回くらい.*当たると、100円が約180円自信度★★★★★.*レースの見立て堅め21％標準50％荒れ29％/);assert.match(two,/ワイド152535どれかの組が.*当たると、300円が約180〜260円/);clean(one);clean(two);
  // 順番のある方式は、間に矢印が入る。読み上げの言葉も付く
  const k=F.kumi('E:5>1','big',true);assert.equal(k.textContent,'5→1');assert.equal(k.attrs['aria-label'],'5番、つぎに1番');assert.ok(k.className.includes('hit'));assert.equal(F.kumi('W:1-5').attrs['aria-label'],'1番・5番');assert.equal(F.hoshi(4).children.filter(x=>x.className==='on').length,4);assert.equal(F.ten(.62).children.filter(x=>x.className==='on').length,6);assert.equal(F.ten(.06).children.filter(x=>x.className==='on').length,1,'めったに当たらない組でも、1つは付ける');
  const o=F.kubunObi({P:[.21,.5,.29]},'標準');assert.match(o.attrs['aria-label'],/「標準」と見ました。堅め21％、標準50％、荒れ29％/);assert.deepEqual(o.children.map(x=>x.className),['k1','k2 on','k3']);
}));
test('画面：競輪の1日の途中。つぎのレースは券で、このあとは一覧で。終わった分は当たりはずれを数え、結果待ちはまとめる。5つのタブが全部開く',async()=>{
  const x=await keirin(),S=structuredClone({...x.summary(),...base({rules:x.sys.kimari().map(r=>({...r,of:'競輪'}))})}),a=(S.learning.loss.points={n:459,all:87.8,sd:7,by:[{from:1,to:100,v:77,sd:8},{from:101,to:200,v:91,sd:7},{from:201,to:300,v:89,sd:6}]},await open({sums:{keirin:S},race:(k,id)=>x.detail(id)})),now=Date.parse(x.now()),R=[...x.sys.races.values()].map(r=>x.sys.view(r)),up=R.filter(v=>Date.parse(v.close)>now).sort(byClose),fin=R.filter(v=>['的中','不的中'].includes(v.status));
  try{assert.equal(a.status.textContent,'自動で動いています');const T=await allTabs(a);for(const t of TABS){clean(T[t].text,t+'：');assert.ok(T[t].folds>=1,t+'の折りたたみ')}
    assert.match(T.seiseki.text,/点数のバランス.*1点.*2点.*3点.*同一の確定/);assert.ok(up.length>=3&&fin.length>=3);const t=flat(T.yoso.text),v=up[0];assert.ok(t.includes('つぎのレース'+v.venue+' '+v.round+'R'),t.slice(0,60));assert.match(t,/\d\d:\d\d 締切あと(\d+分|\d+:\d\d)/);assert.ok(t.includes(v.name));assert.match(t,/レースの見立て堅め\d+％標準\d+％荒れ\d+％/);assert.match(t,/「記録だけ」なので、お金は使いません。/);
    assert.match(t,new RegExp('このあと'+(up.length-1)+'レース'));for(const q of up.slice(1))assert.ok(t.includes(q.venue+' '+q.round+'R'),q.id);const day=fin.length,hit=fin.filter(v=>v.status==='的中').length;assert.match(t,new RegExp('今日のここまで.*'+day+'レースで'+(hit?hit+'回当たり':'当たり無し')));
    // くわしい中身：どの方式を、どう見比べたか・決めるまでの流れ
    assert.match(t,/3連複の判別方式組当たる見込み当たると/);assert.match(t,/決めるまでの流れ観察.*区分の判別「(堅め|標準|荒れ)」.*方式の判別「3連複」固定/);assert.match(t,/並び/);
    // 使い方とことば：その競技で選べる方式だけを説明する（競輪に単勝・複勝は無い）
    assert.match(t,/区分（どんなレースになりそうか）堅め.*標準.*荒れ/);assert.match(t,/方式（買い方の種類）3連複/);assert.doesNotMatch(t,/単勝|複勝/);assert.match(t,/オッズ当たると何倍になるか。このアプリは、予想にも、組を選ぶのにも、オッズを使いません。/);
    assert.match(T.kekka.text,/これまでの結果12月23日/);assert.match(T.kekka.text,/結果1着\d2着\d3着\d/);assert.match(T.kekka.text,/見直し/);assert.match(T.kekka.text,/(はずれ|当たり)/);
    const s=T.seiseki.text,A=S.hou.all;assert.match(s,new RegExp('100円が、平均'+Math.round(100*A.back/A.stake)+'円になっています'));assert.match(s,new RegExp('レース'+A.n+'当たり'+A.hit+'回'));assert.match(s,/分けて見る方式区分自信度/);assert.match(s,/見込みでは、当たり\d+回・100円が平均\d+円でした/);assert.match(s,/これまでのレースで試すと|版ごと/);
    const g=T.gakushu.text;ways(g);assert.match(g,/結果が出る前に、3人の組ごとの来やすさを出し、区分と方式を判別します。/);assert.match(g,/毎回、必ず、区分と方式を判別する/);assert.match(g,/見送りは理由を記録し0点・0円/);assert.match(g,/予想の点数88点.*いまの予想88点オッズまで、あと12点/);assert.match(g,/採点に使うだけで、予想にはオッズを使いません/);assert.match(T.hozon.text,/最後に確かめる時刻/);assert.match(T.hozon.text,/異常なし/);
    // 開いた折りたたみは、描き直しても開いたまま。1秒ごとの動き（残り時間）でも止まらない
    a.go('hozon');assert.ok([...a.main.walk()].filter(x=>x.tagName==='DETAILS'&&x.open).length>=2);a.go('yoso');for(const q of a.timers)if(q.ms===1000)q.f();assert.match(a.main.textContent,/あと(\d+分|\d+:\d\d)/)}
  finally{a.close()}
});
test('画面：一覧は、はじめに6つだけ。残りは押すと出る。1行を押すと、その場で中身が開き、30秒ごとの描き直しでは取り直さない。取れないときは、そう言う',async()=>{
  const x=layoutHi(null,{day:'2026-12-24',places:['熊本','宇都宮','松山'],rounds:11,every:12,seed:5});await x.until('10:35');const S={...x.summary(),...base()},a=await open({sums:{keirin:S},race:(k,id)=>id.includes('松山')?null:x.detail(id)});
  try{a.go('yoso');const n=S.pending.length;assert.ok(n>8);assert.equal(a.of('race').length,6);const more=a.fold(/^残りの\d+レースも見る$/);assert.ok(more);more.open=true;for(const f of more.handlers.toggle)f();assert.equal(a.of('race').length,n-1);
    const row=a.of('race').find(d=>/熊本|宇都宮/.test(d.children[0].textContent)),ng=a.of('race').find(d=>/松山/.test(d.children[0].textContent)),tap=d=>{d.open=true;for(const f of d.handlers.toggle)f()};tap(row);assert.match(row.textContent,/読み込んでいます…/);await a.tick();assert.match(row.textContent,/3連複の判別/);const c=a.sent.filter(q=>/race\?id/.test(q.url)).length;assert.equal(c,1);
    a.go('yoso');await a.tick();assert.match(a.main.textContent,/3連複の判別/);assert.equal(a.sent.filter(q=>/race\?id/.test(q.url)).length,c+0,'同じ中身は、覚えておく');tap(ng);await a.tick();assert.match(ng.textContent,/そのレースの記録がありません/)}
  finally{a.close()}
});
test('画面：成績は、方式・区分・自信度の1つの切り替えで分けて見る。どの分け方でも、足すと全部のレースになる',async()=>{
  const x=layoutHi(null,{rounds:11,seed:9});await x.until('22:00');const S={...x.summary(),...base()},A=S.hou.all,a=await open({sums:{keirin:S},race:(k,id)=>x.detail(id)});assert.equal(A.n,22);
  try{a.go('seiseki');const rows=()=>a.of('w-row').map(r=>r.textContent),n=()=>rows().reduce((s,t)=>s+ +/(\d+)レース/.exec(t)[1],0);assert.equal(n(),22);assert.ok(rows().every(t=>/(ワイド|2車複|2車単|3連複|3連単)\d+レース[\d.]+回\d+円/.test(t)),rows()[0]);
    a.find('区分').click();assert.equal(n(),22);assert.ok(rows().every(t=>/^(堅め|標準|荒れ)/.test(t)));assert.match(a.main.textContent,/見立てが合ったのは\d+レースのうち\d+％（くじ引きなら33％）/);a.find('自信度').click();assert.equal(n(),22);assert.ok(rows().every(t=>t.startsWith('★★★★★')));a.find('方式').click();
    const t=await a.all('seiseki');clean(t);assert.match(t,/見込みどおりに当たっているか/);assert.match(t,/お金の流れはじめから[\d,]+円(減りました|増えました)/)}
  finally{a.close()}
});
test('画面：前の買い方のころの記録は、いまの成績に混ぜず、別の折りたたみに分けて見せる。予想の画面には出さない',async()=>{
  const x=await keirin(),S=structuredClone({...x.summary(),...base()}),v=S.races.find(v=>v.status==='不的中'),mae=(o={})=>({id:'2026-12-22|熊本|9',label:'12/22 熊本9R',date:'2026-12-22',venue:'熊本',round:9,source:'v5',status:'不的中',type:'荒れ',close:'2026-12-22T06:00:00Z',at:'2026-12-22T05:55:00Z',stake:200,back:0,mae:true,tickets:[{k:'1-2-3'},{k:'1-2-4'}],result:v.result,...o});
  S.races.push(mae());S.pending.push(mae({id:'2026-12-23|熊本|99',round:99,status:'結果待ち',date:'2026-12-23',close:new Date(Date.parse(x.now())+36e5).toISOString(),result:null}));S.mae={n:369,hit:81,stake:77400,back:52660,net:-24740,from:'2026-12-14',to:'2026-12-22'};
  const a=await open({sums:{keirin:S},race:(k,id)=>id==='2026-12-22|熊本|9'?{...mae(),scratched:[],riders:[]}:x.detail(id)});
  try{assert.doesNotMatch(await a.all('yoso'),/熊本 99R/);const k=await a.all('kekka');assert.match(k,/前の買い方のころの結果1レース3連複で穴だけを買っていたころ（12月29日まで）の結果です。いまの成績には入れていません。/);assert.match(k,/前の買い方（3連複で穴だけを買っていたころ）の予想です。/);const s=await a.all('seiseki');assert.match(s,/前の買い方の成績12\/14〜12\/22.*369レースで81回当たり、77,400円が52,660円になりました（−24,740円）。/);assert.match(s,new RegExp('レース'+S.hou.all.n+'当たり'))}
  finally{a.close()}
});
test('画面：お知らせ。休み・保守・中止・止まっていた間・抜け・決まりの外れ・新しい版・点検の外れを、見ている競技の分だけ、上に短く出す',async()=>{
  const x=await keirin(),S0=x.summary(),now=x.now(),later=m=>new Date(Date.parse(now)+m*6e4).toISOString(),next=S0.pending.filter(v=>Date.parse(v.close)>Date.parse(now)).sort(byClose)[0],see=async(f,b={},o={})=>{const S=structuredClone({...S0,...base(b),...o,fetch:{...S0.fetch,...f}}),a=await open({sums:{keirin:S},race:(k,id)=>x.detail(id)});try{return flat(a.go('yoso'))}finally{a.close()}};
  assert.match(await see({pausedUntil:later(40)}),/自動取得は\d\d:\d\dまで休んでいます。/);assert.match(await see({pausedUntil:later(40),rest:{from:'02:00',to:'06:00'}}),/が保守中です（02:00〜06:00）。\d\d:\d\dに、自動で再開します。/);assert.match(await see({trouble:['試験の失敗。19:32に、自動で取り直します。'],errors:[{at:now,text:'取り直せた失敗'}]}),/試験の失敗。19:32に、自動で取り直します。/);assert.doesNotMatch(await see({errors:[{at:now,text:'取り直せた失敗'}]}),/取り直せた失敗/);
  assert.match(await see({},{server:{mode:'ターマックス',stops:[{from:later(-200),to:later(-100),min:100,how:'終了の記録なし（スマホに止められた可能性）'}],watch:{on:true}}}),/サーバーが止まっていました（.*この間は、予想と、締切前の確かめ直しができていません。見回りも遅れました。スマホの設定で/);
  assert.match(await see({},{rules:[{of:'競輪',name:'締切より前に決める',n:9,bad:[{label:'12/23 試験 3R',date:'2026-12-23'}]}]}),/決まりを外れた予想があります（締切より前に決める）/);assert.doesNotMatch(await see({},{rules:[{of:'オート',name:'締切より前に決める',n:9,bad:[{label:'x',date:'2026-12-23'}]}]}),/決まりを外れた/,'ほかの競技の分は、そちらの画面に出す');
  assert.match(await see({},{update:{available:true,latest:'9.9.9'}}),/新しい版（Ver\.9\.9\.9）/);assert.match(await see({},{},{tenken:{at:now,list:[{id:'a',name:'見送りが無いか',rule:'x',ok:false,now:'x'}],log:[]}}),/自己点検で、決まりから外れた所を見つけました（見送りが無いか）/);
  // 中止：予想した後に中止になったレースは、券も一覧も出さない。全部中止の日は、大きく伝える
  const one=await see({off:{all:false,n:3,venues:[{name:next.venue,n:2,whole:true},{name:'試験場',n:1,whole:false}],races:[next.id]}});assert.match(one,new RegExp(next.venue+'は、今日は中止です。試験場は、1レースが中止です。'));assert.match(one,/中止になったレースの予想は無効です。買った車券は返還されます。/);assert.ok(!one.includes('つぎのレース'+next.venue+' '+next.round+'R'));
  const all=await see({off:{all:true,n:74,venues:Array.from({length:8},(_,i)=>({name:'場'+i,n:9,whole:true})),races:S0.pending.map(v=>v.id)}},{},{});assert.match(all,/今日のレースはすべて中止8場・74レースとも開催なし/);assert.doesNotMatch(all,/つぎのレース/);
});
test('画面：いまの様子の言い方。「記録だけ」のときは買う言葉を出さず、切ると「締切までに買えます」。締切前に確かめ直すレースは、その時刻を言う',async()=>buhin(async()=>{
  const {yousu,stillOpen}=await import('../app/race.mjs'),now=Date.parse('2026-12-30T03:00:00Z'),v={id:'x',date:'2026-12-30',at:'2026-12-30T01:00:00Z',close:'2026-12-30T03:20:00Z',fetched:true},S=(kiroku,o={})=>({fetch:{cfg:{enabled:true,kiroku,leadLast:5},done:[],undone:[],asa:[],...o}}),q=(k,o,w=v)=>yousu(w,S(k,o),now);
  assert.deepEqual(q(true),{text:'12:15に、もう一度確かめて決めます。'});assert.equal(q(false).buy,undefined,'決まるまでは、買えるとは言わない');assert.deepEqual(q(true,{done:['x']}),{fix:true,buy:false,text:'決まりました。結果を待ちます。'});assert.deepEqual(q(false,{done:['x']}),{fix:true,buy:true,text:'12:20の締切までに買えます。'});const old=q(false,{done:['x']},{...v,legacyForecast:true});assert.match(old.text,/旧版.*現在の3連複/);assert.equal(old.buy,undefined);
  assert.deepEqual(q(true,{asa:['x']}),{fix:true,asa:true,buy:false,text:'朝に決めた予想です。このまま結果を待ちます。'});assert.match(q(false,{asa:['x']}).text,/12:20の締切までに買えます/);assert.match(q(false,{undone:['x']}).text,/締切前に確かめ直せなかったので、前の予想のままです。/);assert.match(yousu({...v,close:'2026-12-30T03:03:00Z'},S(true),now).text,/いま、もう一度確かめています。/);
  assert.match(yousu({...v,fetched:false},S(true),now).text,/取りやめの選手がいないか確かめてください/);assert.deepEqual([stillOpen(v,now),stillOpen({...v,close:'2026-12-30T02:59:00Z'},now),stillOpen({...v,close:null},now),stillOpen({...v,close:null,at:'2026-12-29T01:00:00Z'},now)],[true,false,true,false]);
}));
test('画面：新方式は「記録だけ」の設定を切っても、実購入を勧めない。設定値の切り替えは残す',async()=>{
  const x=await keirin(),S0=x.summary(),up=S0.pending.filter(v=>Date.parse(v.close)>Date.parse(x.now())).sort(byClose),mk=kiroku=>structuredClone({...S0,...base(),fetch:{...S0.fetch,cfg:{...S0.fetch.cfg,kiroku},done:up.slice(0,2).map(v=>v.id)}});
  const a=await open({sums:{keirin:mk(false)}});try{const t=a.go('yoso');assert.doesNotMatch(t,/いま買えます|までに買えます/);assert.match(t,/見送り判定：.*実購入0円/);assert.doesNotMatch(t,/「記録だけ」なので、お金は使いません。くわしく/)}finally{a.close()}
  const b=await open({sums:{keirin:mk(true)}});try{assert.doesNotMatch(b.go('yoso'),/いま買えます|までに買えます/);assert.match(b.go('hozon'),/記録だけにする（買わない）100円の戻りが、平均で100円を超えるまでのおすすめです/);const sent=[];globalThis.fetch=async(u,o)=>{sent.push([u,JSON.parse(o.body)]);const s=mk(false);return {ok:true,json:async()=>({fetch:s.fetch,summary:s})}};await b.find('記録だけにする').onclick();assert.deepEqual(sent,[['/api/fetch',{kiroku:false}]])}finally{b.close()}
});
test('画面：最後に確かめる時刻を選べる（自動取得が入のときだけ出る）。ほかの値が入っているときは、その値も選べる形で出す',async()=>{
  const x=await keirin(),mk=(enabled,leadLast)=>structuredClone({...x.summary(),...base({auto:false,fune:false,keiba:false,chihou:false}),fetch:{...x.fetch(),cfg:{...x.fetch().cfg,enabled,leadLast}}}),a=await open({sums:{keirin:mk(true,5)}});
  try{assert.match(a.go('hozon'),/最後に確かめる時刻締切に近いほど、欠車などを見落としません。そのかわり、買う時間は短くなります。10分前5分前3分前/);assert.equal(a.find('5分前').className,'on');const sent=[];globalThis.fetch=async(u,o)=>{sent.push(JSON.parse(o.body));const s=mk(true,3);return {ok:true,json:async()=>({fetch:s.fetch,summary:s})}};await a.find('3分前').onclick();assert.deepEqual(sent,[{leadLast:3}]);assert.equal(a.find('3分前').className,'on');assert.equal(a.find('5分前').className,'')}finally{a.close()}
  const off=await open({sums:{keirin:{...mk(false,5),pending:[]}}});try{assert.doesNotMatch(off.go('hozon'),/最後に確かめる時刻/);assert.equal(off.status.textContent,'自動取得は切れています');assert.match(off.go('yoso'),/自動取得が切れています/)}finally{off.close()}
  const b=await open({sums:{keirin:mk(true,8)}});try{assert.match(b.go('hozon'),/8分前10分前5分前3分前/)}finally{b.close()}
});
test('画面：競輪の朝。「つぎの予想は9:21」だけの空の画面にしない。今日の全部のレースを「このあと」に並べ、押すと選手の表と選んだ理由が見られる（利用者の指摘、12/30）',async()=>{
  const x=layoutHi(null);await x.until('07:30');const n=x.sys.races.size;assert.ok(n>=14,'朝のうちに '+n+'レース');const S={...x.summary(),...base()},a=await open({sums:{keirin:S},race:(k,id)=>x.detail(id)});
  try{const t=flat(a.go('yoso'));assert.match(t,/^つぎのレース(熊本|宇都宮) 1R/);assert.ok(t.includes('このあと'+(n-1)+'レース'),t.slice(0,300));assert.match(t,/残りの\d+レースも見る/);assert.match(t,/\d+:\d\dに、もう一度確かめて決めます。/);assert.doesNotMatch(t,/つぎの予想は/);
    const u=await a.all('yoso');clean(u);assert.match(u,/ねらいめ：.*(?:穴|中穴|大穴).*推定払戻の相対順位/);assert.match(u,/車選手得点3着まで/);assert.match(u,/最高/);assert.match(u,/選んだ理由/);assert.match(u,/(逃げ|追い込み|両方)/)}finally{a.close()}
});
test('画面：オート。決まる前のつぎのレースも、いまの見立てを券で出す。5つのタブと8つの進め方が描ける。競輪だけの言葉は出さない。競輪にも戻せる',async()=>{
  const x=autoHi(null,{races:8});await x.until('09:25');const kr=await keirin(),K={...kr.summary(),...base()};
  {const S=structuredClone({...x.summary(),...base()}),A=S.pending.filter(v=>v.asa&&Date.parse(v.close)-Date.parse(S.now)>16*6e4).sort((p,q)=>p.close.localeCompare(q.close));assert.ok(A.length>=10);S.pending=A;const a=await open({kind:'auto',sums:{keirin:K,auto:S},race:(k,id)=>x.detail(id)});try{const t=flat(a.go('yoso'));assert.ok(t.includes('つぎのレース'+A[0].venue+' '+A[0].round+'R'),t.slice(0,80));assert.match(t,/\d+:\d\dごろ、試走タイムを見て決まります。それまでは、いまの見立てです。/);assert.ok(t.includes('このあと'+(A.length-1)+'レース'));const u=await a.all('yoso');clean(u);assert.match(u,/車選手ハンデ試走/);assert.match(u,/試走タイムが出る前の予想です/);assert.match(u,/選んだ理由/)}finally{a.close()}}
  await x.until('12:10');const S={...x.summary(),...base()},a=await open({kind:'auto',sums:{keirin:K,auto:S},race:(k,id)=>k==='auto'?x.detail(id):kr.detail(id)});
  try{assert.equal(a.scr.ids.title.textContent,'オート予想');const T=await allTabs(a);for(const t of TABS){clean(T[t].text,t+'：');assert.doesNotMatch(T[t].text,/チャリロト|KEIRIN\.JP|ライン|並び|2車複|2車単|手で貼/,t+'に、競輪だけの言葉');a.go(t);assert.deepEqual(a.scr.ids.tabs.children.filter(b=>b.className.includes('on')).map(b=>b.dataset.tab),[t])}
    assert.match(T.kekka.text,/選手車選手ハンデ試走/);assert.match(T.kekka.text,/最速/);assert.match(T.yoso.text,/単勝1着になる選手を当てます。/);assert.match(T.yoso.text,/複勝3着までに入る選手を1人当てます。.*（7車立て以下は、2着まで）/);ways(T.gakushu.text);assert.match(T.gakushu.text,/時間の模型/);assert.match(T.hozon.text,/オートの自動取得/);assert.match(T.hozon.text,/どの競技も共通です/);assert.match(T.hozon.text,/keirin-v5_auto\.json/);
    a.scr.ids.kind.onclick({target:{closest:()=>({dataset:{kind:'keirin'}})}});await a.tick();assert.equal(a.store.get('keirin-kind'),'keirin');assert.equal(a.scr.ids.title.textContent,'競輪予想');a.go('hozon');assert.doesNotMatch(a.main.textContent,/オートの自動取得/)}
  finally{a.close()}
});
test('画面：競艇。学び始め・朝の全レースの予想・選手の表（展示・チルト・部品）・返還・過去のレースで腕試し・1年分の進み具合',async()=>{
  const x=await funeHi(null,{people:120,cast:()=>403}),B=base({matome:{day:'2026-12-28',keirin:{n:1,hit:0,stake:100,back:0,left:0},auto:{n:0,left:0},fune:{n:4,hit:1,stake:900,back:1500,left:0},off:0}}),see=async(f,fn,o={})=>{const s=x.summary(),S=structuredClone({...s,...B,...o,fetch:{...s.fetch,...f}}),a=await open({kind:'fune',sums:{keirin:S,fune:S},race:(k,id)=>x.detail(id)});try{return await fn(a,S)}finally{a.close()}};
  await see({study:{got:3,of:90,days:45}},async a=>{const t=a.go('yoso');assert.match(t,/過去の成績を集めています3／90個/);assert.match(t,/はじめの1回だけです。終わるまで20分ほど/)});await see({study:{got:90,of:90,now:{races:1234}}},a=>assert.match(a.go('yoso'),/過去の成績を学んでいます1,234レースまで学びました/));
  await x.until('12:40');await see({},async(a,S)=>{const T=await allTabs(a);for(const t of TABS){clean(T[t].text,t+'：');assert.doesNotMatch(T[t].text,/試走|車券|オートレース公式|(?<!フ)ライン|3人の組/,t)}assert.match(T.yoso.text,/(戸田|住之江|大村) \d+R/);assert.match(T.yoso.text,/拡連複3着までに入る2艇の組を当てます/);assert.match(T.yoso.text,/複勝2着までに入る艇を1艇当てます/);assert.match(T.kekka.text,/選手枠選手勝率モーター展示/);assert.match(T.kekka.text,/最速/);assert.match(T.kekka.text,/結果1着\d2着\d3着\d/);assert.match(T.seiseki.text,/昨日のまとめ.*競艇4レースで1回当たり　900円→1,500円/);ways(T.gakushu.text);assert.match(T.gakushu.text,/ためた過去の走り/);assert.match(T.hozon.text,/競艇の自動取得番組表・展示タイム・結果を ボートレース公式サイト から取ります/);assert.match(T.hozon.text,/keirin-v5_fune\.json.*12時間に1回まで/);assert.ok(S.races.filter(v=>v.status!=='結果待ち').length>0)});
  // 直前の変化と、返還
  await buhin(async()=>{const {detail}=await import('../app/race.mjs'),id=x.summary().races.find(v=>v.status!=='結果待ち').id,v=structuredClone(x.detail(id));v.riders[5].ti=3;v.riders[0].bu=['ギヤ','キャリボ'];v.refund=[3];v.riders.forEach((r,i)=>{r.lp=37+.1*i;r.ma=5.9-.02*i;r.mr=0});v.riders[2].o1=2;v.riders[4].mr=.12;v.riders[1].mr=-.1;const t=detail(v,{...x.summary(),...B},Date.parse(x.now())).textContent;assert.match(t,/オリジナル展示でいちばん速い艇：一周 1番（37\.00秒）、まわり足 6番（5\.80秒）。/);assert.match(t,/きょうの1走目が6着か事故だった艇：3番。/);assert.match(t,/モーターの勢い：良いのは5番、悪いのは2番。/);assert.match(t,/チルトを上げた艇：.*6番（\+3\.0）。外からまくる作戦/);assert.match(t,/部品を替えた艇：.*1番（ギヤ・キャリボ）/);assert.match(t,/3番の艇はフライングや欠場などのため、この艇が入った組は返還です/)});
  // 過去のレースで腕試し：計算中・まだ足りない・結果
  const row={n:6083,hit:4079,up:2900,pts:8000,P:4000,E:76,stake:800000,back:760800,rate:95.1,se:1},K={hou:true,at:x.now(),from:'2026-10-30',to:'2026-12-28',days:60,now:row,byHou:[{k:'W',name:'拡連複',...row}],byType:[{k:'堅め',name:'堅め',...row}],byStar:[{k:5,name:'★5',...row}],kubun:{n:6083,hit:2760,c:[[900,500,400],[500,900,700],[400,700,960]]},awase:[{lo:.6,hi:.7,n:3000,exp:1950,hit:1960}],good:null,modosu:null,tried:2,plans:[{change:'方式を選ぶときの、当たりやすさの重み 1→1.5',n:6083,hit:4100,rate:94.8},{change:'点数の上限 3点→2点',n:6083,hit:4000,rate:95.2}]};
  await see({},async a=>{const t=await a.all('seiseki');clean(t);assert.match(t,/過去のレースで腕試し/);assert.match(t,/10回に6\.7回当たり、100円が平均95円/);assert.match(t,/過去60日の6,083レースを、1つも見送らずに予想していたら/);assert.match(t,/ほかの選び方と比べる/);const g=await a.all('gakushu');assert.match(g,/区分の見立ては、当たっているか45％/)},{renshu:K});
  await see({},a=>assert.match(a.go('seiseki'),/いま計算しています（3／45日）/),{renshu:{now:{done:3,of:45}}});await see({},a=>assert.match(a.go('seiseki'),/いろいろな方式の払戻が120レース分そろいました/),{renshu:{hou:true,few:true,n:120,of:3000}});
  // 1年分を集めている間：進み具合。学び始めの間・止めた人・そろった人には出さない
  const N={done:null,off:false,days:95,of:640,got:160},Y=/1年分の成績を集めています25％あと5日ほど/;await see({nen:N},a=>{assert.match(flat(a.go('yoso')),Y);assert.match(a.go('hozon'),/過去の成績を1年分に増やす集めています（25％）/)});await see({nen:{...N,done:x.now(),days:365}},a=>{assert.doesNotMatch(a.go('yoso'),/1年分の成績/);assert.match(a.go('hozon'),/そろいました（365日分）/)});await see({nen:{...N,off:true,done:x.now()}},a=>assert.match(a.go('hozon'),/5日ほどかけて集めます/));await see({nen:N,study:{got:3,of:90,days:45}},a=>assert.doesNotMatch(a.go('yoso'),/1年分の成績/));
});
test('画面：全競技の今日は、次の締切と収支を競技ごとに出し、押すとその競技に切り替わる。1つの競技だけの人には出さない',async()=>{
  const x=await keirin(),c=Date.parse(x.now()),iso=m=>new Date(c+m*6e4).toISOString(),row=(k,name,on,n,hit,stake,back,next,all=n,plan=null)=>({k,name,on,today:{n,hit,stake,back,left:0},all:{n:all,hit,stake,back},next,plan}),Z={day:'2026-12-23',rows:[row('keirin','競輪',true,14,6,4200,9850,{venue:'前橋',round:4,close:iso(60)}),row('auto','オート',false,1,0,300,0,null),row('fune','競艇',true,0,0,0,0,null,9,{next:{at:iso(15),race:'住之江5R',left:8},known:true}),row('keiba','中央競馬',false,0,0,0,0,null)],today:{n:15,hit:6,stake:4500,back:9850,left:0},all:{n:24,hit:6,stake:4500,back:9850}},K={...x.summary(),...base({zentai:Z})};
  const a=await open({kind:'fune',sums:{keirin:K,fune:{...K,sport:'fune'}}});try{const t=flat(a.go('yoso'));assert.match(t,/全競技の今日競輪次は \d\d:\d\d 前橋4R14レースで6回当たり\+5,650円オート自動取得は切1レースで当たり無し−300円競艇次の予想は \d\d:\d\d—合計15レースで6回当たり\+5,350円/);assert.match(a.go('seiseki'),/全競技の合計競技当たり100円が収支競輪6／14235円\+5,650円/);
    a.go('yoso');const b=a.of('zen').filter(q=>q.tagName==='BUTTON');assert.equal(b.length,3,'使っていない競技は出さない');assert.equal(b[2].attrs['aria-current'],'true');b[0].click();await a.tick();assert.equal(a.scr.ids.title.textContent,'競輪予想');assert.equal(a.store.get('keirin-kind'),'keirin')}finally{a.close()}
  const one={...Z,rows:Z.rows.map(r=>r.k==='keirin'?r:{...r,on:false,today:{...r.today,n:0},all:{...r.all,n:0}})},b=await open({sums:{keirin:{...K,zentai:one}}});try{assert.doesNotMatch(b.go('yoso'),/全競技/);assert.doesNotMatch(b.go('seiseki'),/全競技/)}finally{b.close()}
});
test('画面：中央競馬。夜中・調べている間・使い切った日・開催の無い日の言い方。開催日は、全部のレースの予想と、馬の表・選んだ理由を出す',async()=>{
  const x=await keibaHi(null),B=base({matome:{day:'2026-12-25',keirin:{n:0,left:0},auto:{n:0,left:0},keiba:{n:3,hit:1,stake:700,back:2400,left:0},off:0}}),see=async(o,fn)=>{const s=x.summary(),S=structuredClone({...s,...B,...o,fetch:{...s.fetch,...o.fetch}}),a=await open({kind:'keiba',sums:{keirin:S,keiba:S},race:(k,id)=>x.detail(id)});try{return await fn(a,S)}finally{a.close()}},K={known:false,places:null,all:null,nextFirst:null,study:null};
  const at=(now,f)=>see({now,pending:[],races:[],fetch:{...K,...f}},a=>flat(a.go('yoso')));let t=await at('2026-12-25T17:50:00Z',{});assert.match(t,/今日の開催は朝7時に調べます/);t=await at('2026-12-25T22:00:10Z',{});assert.match(t,/今日の開催を調べています/);t=await at('2026-12-25T22:00:10Z',{count:{n:400}});assert.match(t,/今日はお休み続きはあす、自動で始めます/);
  t=await at('2026-12-28T22:00:10Z',{known:true,places:[],nextDay:'2027-01-02'});assert.match(t,/今日の開催はありません次は1月2日/);t=await at('2026-12-28T22:00:10Z',{known:true,places:[],nextDay:'2027-01-02',year:{got:145,of:289}});assert.match(t,/1年分の成績を集めています：50％そろうと、全部のレースで学び直します/);t=await at('2026-12-28T22:00:10Z',{known:true,places:[],year:{got:72,of:288,two:'2025'}});assert.match(t,/2025年の成績も集めています：25％/);t=await at('2026-12-28T22:00:10Z',{known:true,places:[],year:{got:100,of:576,harai:true}});assert.match(t,/過去の成績を、いろいろな方式の払戻も入れて読み直しています：17％/);
  await x.until('12:40');await see({},async a=>{const T=await allTabs(a);for(const k of TABS){clean(T[k].text,k+'：');assert.doesNotMatch(T[k].text,/舟券|車券|展示タイム|試走|楽天|3人の組|選手/,k)}assert.match(T.yoso.text,/(中山|阪神) ?\d+R/);assert.match(T.yoso.text,/馬連1着と2着の組を当てます/);assert.match(T.kekka.text,/馬番馬・騎手・前走からの着順馬体重/);assert.match(T.yoso.text,/\d+着・\d+着/);assert.match(T.yoso.text,/選んだ理由/);assert.match(T.yoso.text,/\d+頭立て.*(芝|ダート)[\d,]+m/);assert.doesNotMatch(T.yoso.text+T.kekka.text,/人気\d|\d倍/);assert.match(T.seiseki.text,/中央競馬3レースで1回当たり/);ways(T.gakushu.text);assert.match(T.gakushu.text,/公式の過去の成績[\d,]+レースを、先に学んであります/);assert.match(T.hozon.text,/中央競馬の自動取得出馬表・馬体重・結果を JRA公式 から取ります/);assert.match(T.hozon.text,/keirin-v5_keiba\.json/)});
});
test('画面：地方競馬。タブは中央競馬と別。出馬表を読んでいる間の進み具合・全部のレースの予想・馬の表・ばんえい',async()=>{
  const {KINDS,KYOGI,isUma}=await import('../app/kyogi.mjs'),html=fs.readFileSync(new URL('../app/index.html',import.meta.url),'utf8'),B=[...html.matchAll(/data-kind="(\w+)">([^<]+)</g)].map(x=>[x[1],x[2]]);assert.deepEqual(B,[['keirin','競輪'],['auto','オート'],['fune','競艇'],['keiba','中央競馬'],['chihou','地方競馬']]);assert.deepEqual(B.map(x=>x[0]),KINDS);assert.deepEqual(KINDS.filter(isUma),['keiba','chihou']);assert.equal(KYOGI.chihou.file,'keirin-v5_chihou.json');
  const x=await chihouHi(null),see=async(o,fn)=>{const S=structuredClone({...x.summary(),...base(),...o}),a=await open({kind:'chihou',sums:{keirin:S,chihou:S},race:(k,id)=>x.detail(id)});try{return await fn(a,S)}finally{a.close()}};x.A.set(true);await x.until('00:14');
  await see({},a=>{const t=flat(a.go('yoso'));assert.match(t,/今日の出馬表を読んでいます\d+／\d+レース/);assert.match(t,/1分に1ページずつ/);assert.doesNotMatch(t,/終わりました|ありません次は/);clean(t);assert.equal(a.scr.ids.title.textContent,'地方競馬予想')});
  await x.until('14:40');await see({},async a=>{const T=await allTabs(a);for(const k of TABS){clean(T[k].text,k+'：');assert.doesNotMatch(T[k].text,/舟券|車券|展示タイム|試走|JRA公式|3人の組|選手/,k)}assert.match(T.yoso.text,/(大井|園田|帯広) ?\d+R/);assert.match(T.yoso.text+T.kekka.text,/馬番馬・騎手・前走からの着順馬体重/);assert.match(T.yoso.text,/選んだ理由/);assert.match(T.gakushu.text,/ばんえい/);assert.match(T.hozon.text,/地方競馬の自動取得出馬表・馬体重・結果を 楽天競馬 から取ります/);assert.match(T.hozon.text,/keirin-v5_chihou\.json/)});
});
test('画面：はじめての人には「自動取得を入れる」だけを大きく見せ、貼る欄はたたむ。空の一覧は見せない。自己点検の外れは知らせる',async()=>{
  const T='2026-12-28T03:00:00Z',Z=new System(emptyState(T),{now:()=>T}).screen(),fetch={cfg:{enabled:false,notify:true,kiroku:true,leadFirst:20,leadLast:5},places:[],count:{n:0},errors:[],trouble:[],done:[],undone:[],events:[],today:{races:0,predicted:0,results:0}},S={...Z,fetch,...base()};
  const a=await open({sums:{keirin:S},read:false});try{const t=a.go('yoso');assert.match(t,/はじめに.*下のボタンを1回押す/);assert.match(t,/レースごとに、いちばん当たりやすそうな買い方を選んで、ここに出します。/);assert.equal([...a.main.walk()].filter(x=>x.tagName==='BUTTON'&&x.textContent==='自動取得を入れる').length,1);assert.doesNotMatch(t,/貼ってください|つぎの予想/);assert.match(t,/20歳から/);assert.doesNotMatch(a.go('gakushu'),/長い目の見直し/)}finally{a.close()}
  {const c=await open({sums:{keirin:{...S,tane:{id:'x',races:711}}},read:false});try{assert.match(c.go('yoso'),/作り手が711レースで学んだ数値から始めます/);assert.match(c.go('gakushu'),/作り手が711レースで学んだ数値から始めました（選手の名前や収支は入っていません）/)}finally{c.close()}}
  const list=[{id:'miokuri',name:'全部のレースを予想しているか',rule:'x',ok:false,now:'直近100レースで98'},{id:'todoku',name:'材料が予想に届いているか',rule:'x',ok:true,now:'6種類とも、届いている'},{id:'atari',name:'当たりが見込みどおりか',rule:'x',ok:null,now:'まだ'}],b=await open({sums:{keirin:{...S,fetch:{...fetch,cfg:{...fetch.cfg,enabled:true}},tenken:{at:T,list,log:[{at:T,id:'miokuri',name:'全部のレースを予想しているか',now:'直近100レースで98',text:'取り直した'}]}}}});
  try{assert.match(b.go('yoso'),/自己点検で、決まりから外れた所を見つけました（全部のレースを予想しているか）/);const g=await b.all('gakushu');assert.match(g,/1つ、決まりから外れています/);assert.match(g,/全部のレースを予想しているか外れ　直近100レースで98/);assert.match(g,/点検の中身3つ/);assert.match(g,/自分で見つけて直したこと1件/)}finally{b.close()}
});
test('画面：使い方は、新しくなったので、もう1度だけ開いて見せる。「読みました」で閉じる',async()=>{
  const x=await keirin(),a=await open({sums:{keirin:{...x.summary(),...base()}},read:false});
  try{a.go('yoso');const b=a.find('読みました');assert.ok(b);assert.match(a.main.textContent,/予想は、自動で出ます.*締切の前に、確かめ直します.*結果も、自動で入ります/);b.click();assert.equal(a.store.get('keirin-guide'),'7');assert.equal(a.find('読みました'),undefined)}finally{a.close()}
});
test('画面：色と書体は決まったものだけを使い、部品のファイルがそろっている。使っている見た目の名前は、どれも決めてある',()=>{
  const dir=new URL('../app/',import.meta.url),css=fs.readFileSync(new URL('app.css',dir),'utf8'),html=fs.readFileSync(new URL('index.html',dir),'utf8');
  for(const m of css.matchAll(/url\(([^)]+)\)/g))assert.ok(fs.existsSync(new URL(m[1],dir)),m[1]);for(const m of html.matchAll(/(?:href|src)="([^"#]+)"/g))assert.ok(fs.existsSync(new URL(m[1],dir)),m[1]);
  assert.ok(fs.existsSync(new URL('fonts/OFL.txt',dir)),'書体の使用許諾を添える');assert.doesNotMatch(html,/style=|<script>|onclick=/,'画面に直に書いた見た目や命令は、安全の決まりで動かない');assert.match(html,/Ver\.7</);
  const names=[...new Set([...css.matchAll(/var\((--[\w-]+)/g)].map(m=>m[1]))],defined=new Set([...css.matchAll(/(--[\w-]+):/g)].map(m=>m[1]));assert.deepEqual(names.filter(n=>!defined.has(n)),[],'決めていない色の名前を使っていない');
  // 券と一覧の部品は、見た目が決めてある
  for(const c of ['fuda','han','mochi','nokori','shiki','kumis','nerai','atari','ten','futatsu','hoshi','mitate','obi','kub','kara','kekka','haraimodoshi','yotta','mikurabe','konkyo','wake','w-row','zen','strip'])assert.match(css,new RegExp('\\.'+c+'[\\s.{>:,+]'),c);
});
test('7.1.6 結果検索は5競技の画面で開けて、外部送信は本人がリンクを押すまでしない',async()=>buhin(async()=>{
 const {resultSearchBox}=await import('../app/result-search.mjs'),day='2027-01-01',now=Date.parse(day+'T12:00:00Z');
 for(const sport of ['keirin','auto','fune','keiba','chihou']){const v={id:day+'|試験|1',date:day,venue:'試験',round:1,status:'結果待ち',close:day+'T09:00:00Z'},b=resultSearchBox(v,{sport:sport==='keirin'?null:sport},now);assert.match(b.textContent,/結果サイトを検索.*確定結果・払戻を検索/);const links=[...b.walk()].filter(x=>x.tagName==='A');assert.ok(links.length>=2);assert.ok(links.every(x=>x.rel==='noopener noreferrer'&&x.target==='_blank'&&x.href.startsWith('https://')))}
}));
