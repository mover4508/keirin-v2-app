// 自動取得の段取り（6.9.0）：いつ何を取りに行くか（通信は偽物。時計も進める）
import './mae-hou.mjs';
import test from './mae.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createFetcher} from '../fetcher.mjs';
import {System,emptyState} from '../core/system.mjs';
import {PARSER,maintenance} from '../core/kdreams.mjs';
import {tanSection,trioSection} from './odds.mjs';
System.guard=true; // 出来事の中身を書き換えようとしたら止まるようにする（6.20.0）

const F=n=>fs.readFileSync(new URL('./fixtures/'+n,import.meta.url),'utf8');
const CARD=F('kdreams-card-toyohashi1.html'),ODDS=F('kdreams-odds-toyohashi1.html'),RES=F('kdreams-result-toyohashi1.html');
const IDX='<html><a href="https://keirin.kdreams.jp/toyohashi/racedetail/4520261209020001/">1R</a></html>';
function setup(pages){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-fetch-'));
  let clock='2026-12-10T10:00:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const seen=[];
  const fetchImpl=async url=>{seen.push(url);const p=pages(url);if(typeof p==='number')return {ok:false,status:p,headers:{get:()=>''},arrayBuffer:async()=>new ArrayBuffer(0)};
    const b=new TextEncoder().encode(p);return {ok:true,status:200,headers:{get:()=>'text/html; charset=UTF-8'},arrayBuffer:async()=>b.buffer}};
  let q=Promise.resolve();const run=fn=>{const p=q.then(fn);q=p.catch(()=>{});return p};
  const notes=[];
  const f=createFetcher({home,getSys:()=>sys,run,save:()=>{},backup:()=>{},now:()=>clock,fetchImpl,sleep:async()=>{},notify:(t,c)=>notes.push(t+' '+c)});
  return {f,sys,seen,notes,home,at:t=>{clock=t}};
}
test('自動取得：切のときは何もしない。入にすると一覧→出走表→締切30分前に予想→5分前に予想し直し→結果',async()=>{
  let odds=ODDS;
  const S=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?odds:url.includes('SHOW_RESULT')?RES:url.includes('/racedetail/')?CARD:404);
  await S.f.tick();assert.equal(S.seen.length,0,'切のときは取りに行かない');
  S.f.set({enabled:true,leadFirst:30,leadLast:5,tan:false});
  await S.f.tick();
  assert.equal(S.seen.length,2,'一覧と出走表');assert.equal(S.f._state().races['2026-12-10|豊橋|1'].close,'2026-12-10T20:52:00+09:00');
  S.at('2026-12-10T11:15:00Z');await S.f.tick();assert.equal(S.seen.length,2,'締切37分前はまだ');
  S.at('2026-12-10T11:23:00Z');await S.f.tick();
  assert.ok(S.sys.races.get('2026-12-10|豊橋|1')?.frozen,'締切29分前に予想');assert.equal(S.seen.length,4);
  const st=S.f.status();assert.equal(st.today.predicted,1);
  S.at('2026-12-10T11:40:00Z');await S.f.tick();assert.equal(S.seen.length,4,'予想し直しは5分前まで待つ');
  odds=ODDS.replace('<td class="num">1=2=3</td><td class="odds">13.2</td>','<td class="num">1=2=3</td><td class="odds">9.8</td>');
  S.at('2026-12-10T11:47:30Z');await S.f.tick();
  const r=S.sys.races.get('2026-12-10|豊橋|1');assert.equal(r.versions?.length||0,1,'最新のオッズで予想し直した（前の予想も残る）');
  assert.equal(r.odds.find(o=>o.k==='1-2-3').odds,9.8);
  S.at('2026-12-10T11:55:00Z');await S.f.tick();assert.equal(S.seen.length,6,'締切後・結果前は取りに行かない');
  S.at('2026-12-10T12:03:00Z');await S.f.tick();
  assert.equal(S.sys.races.get('2026-12-10|豊橋|1').result?.k,'1-2-4','締切10分後から結果を見に行き、照合する');
  S.at('2026-12-10T12:30:00Z');const n=S.seen.length;await S.f.tick();assert.equal(S.seen.length,n,'照合した後は取りに行かない');
  assert.ok(S.f.status().events.some(e=>e.kind==='照合'));
});
test('自動取得：結果がまだなら間をあけて見直す。混み合いの応答なら休む。読めないページは見本を残す',async()=>{
  let res=CARD,busy=false;
  const S=setup(url=>busy?429:url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('SHOW_RESULT')?res:url.includes('/racedetail/')?CARD:404);
  S.f.set({enabled:true,leadFirst:30,leadLast:5});await S.f.tick();
  S.at('2026-12-10T11:23:00Z');await S.f.tick();
  S.at('2026-12-10T12:03:00Z');await S.f.tick();
  const x=S.f._state().races['2026-12-10|豊橋|1'];assert.equal(x.resultTries,1);assert.ok(x.resultNext);
  const n=S.seen.length;S.at('2026-12-10T12:06:00Z');await S.f.tick();assert.equal(S.seen.length,n,'8分あけて見直す');
  busy=true;S.at('2026-12-10T12:12:00Z');await S.f.tick();
  assert.ok(S.f.status().pausedUntil,'混み合いの応答で休む');
  const m=S.seen.length;busy=false;S.at('2026-12-10T12:20:00Z');await S.f.tick();assert.equal(S.seen.length,m,'休みの間は取りに行かない');
  S.at('2026-12-10T12:33:00Z');res=RES;await S.f.tick();assert.equal(S.sys.races.get('2026-12-10|豊橋|1').result?.k,'1-2-4');
  // 読めない出走表：見本を残し、3回で諦める
  const T=setup(url=>url.includes('/kaisai/')?IDX:url.includes('/racedetail/')?'<html><p>準備中</p></html>':404);
  T.f.set({enabled:true,leadFirst:30,leadLast:5});await T.f.tick();
  assert.ok(fs.existsSync(path.join(T.home,'fetch-samples','ng-card.html')),'読めないページの見本');
  assert.ok(T.f.status().errors[0].text.includes('出走表'));
  assert.ok(T.f.diag().samples.some(s=>s.name==='ng-card.html'));assert.ok(T.f.diag().samples.every(s=>s.name.startsWith('ng-')),'読めた見本は控えに入れない');
  T.at('2026-12-10T10:40:00Z');await T.f.tick();T.at('2026-12-10T11:20:00Z');await T.f.tick();
  const k=T.seen.length;T.at('2026-12-10T12:00:00Z');await T.f.tick();assert.equal(T.seen.length,k,'3回読めなければ諦める');
});
test('自動取得：通知は、買い目が決まったときの1回だけ。1日の上限を守る',async()=>{
  const S=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('/racedetail/')?CARD:404);
  S.f.set({enabled:true,dailyMax:50,leadFirst:30,leadLast:5});S.f._state().count={day:'2026-12-10',n:48};await S.f.tick();
  S.at('2026-12-10T11:23:00Z');await S.f.tick();
  assert.equal(S.seen.length,2,'上限（50回）まで残り2回');assert.ok(S.f.status().events.some(e=>e.kind==='休止'));
  const v=S.sys.races.get('2026-12-10|豊橋|1');assert.equal(v,undefined);
  const U=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('/racedetail/')?CARD:404);
  U.f.set({enabled:true,leadFirst:30,leadLast:5,kiroku:false});await U.f.tick();U.at('2026-12-10T11:23:00Z');await U.f.tick();
  const view=U.sys.view(U.sys.races.get('2026-12-10|豊橋|1'));
  assert.equal(U.notes.length,0,'1時間前の予想では知らせない（6.38.0）');
  // 買い目があるときの通知：どの区分でも確かめられるように、最後の決め直しの答えに買い目を持たせる
  const keep=U.sys.autoRace.bind(U.sys);U.sys.autoRace=async(...a)=>{const o=await keep(...a);if(o.race)o.race={...o.race,outOfScope:false,tickets:[{k:'1-2-3'},{k:'2-4-7'}]};return o};
  U.at('2026-12-10T11:47:30Z');for(let i=0;i<3;i++)await U.f.tick();assert.equal(U.notes.length,1);assert.match(U.notes[0],/^いま買えます：豊橋1R 締切20:52・2点200円　1-2-3　2-4-7$/);
});
test('自動取得：設定は決まった範囲の中だけ（間隔2秒以上・1日3000回まで）',async()=>{
  const S=setup(()=>404);
  const st=S.f.set({gapMs:0,dailyMax:1e9,perTick:99,leadFirst:5,leadLast:30,enabled:'はい',unknown:1});
  assert.equal(st.cfg.gapMs,2000);assert.equal(st.cfg.dailyMax,3000);assert.equal(st.cfg.perTick,12);
  assert.equal(st.cfg.leadFirst,6);assert.equal(st.cfg.leadLast,5,'予想し直しは初めの予想より後');
  assert.equal(st.cfg.enabled,false,'型の違う値は受け付けない');assert.equal('unknown' in st.cfg,false);
  fs.writeFileSync(path.join(S.home,'fetch.json'),JSON.stringify({cfg:{gapMs:10}}));
  const T=createFetcher({home:S.home,getSys:()=>S.sys,run:fn=>fn(),save:()=>{},now:()=>'2026-12-10T10:00:00Z',fetchImpl:async()=>{},sleep:async()=>{}});
  assert.equal(T.status().cfg.gapMs,3000,'ファイルを書き換えても範囲の外は既定に戻す');
});
// 6.9.2：通信の失敗の後は、間をあけて取り直す（30秒ごとに取り直して1日の上限を使い切らない）
test('自動取得：締切直前の決め直しで通信に失敗したら、1分後に取り直す（締切1分前まで。6.20.0）',async()=>{
  let down=false;const S=setup(url=>{if(down&&url.includes('/racedetail/'))return 500;return url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('/racedetail/')?CARD:404});
  S.f.set({enabled:true,leadFirst:30,leadLast:5,tan:false});await S.f.tick();S.at('2026-12-10T11:23:00Z');await S.f.tick();assert.ok(S.sys.races.get('2026-12-10|豊橋|1').frozen);
  down=true;const n0=S.seen.length;for(const t of ['47:00','47:30','48:00','48:30','49:00','49:30'])S.at('2026-12-10T11:'+t+'Z'),await S.f.tick();
  assert.equal(S.seen.length-n0,3,'5分前から、1分ごとに1回ずつ');down=false;S.at('2026-12-10T11:50:00Z');await S.f.tick();
  const x=S.f._state().races['2026-12-10|豊橋|1'];assert.equal(x.updAt,'2026-12-10T11:50:00Z','締切2分前に、最新のオッズで決め直した');assert.equal(x.fails,0);
});
// 6.37.0：買い目を決める時刻は、画面の設定で5・4・3分前から選べる
test('自動取得：決める時刻を3分前にすると、5分前には決め直さず、3分前に決める。つながらなければ30秒後に取り直す',async()=>{
  let down=false;const S=setup(url=>{if(down&&url.includes('/racedetail/'))return 500;return url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('/racedetail/')?CARD:404}),id='2026-12-10|豊橋|1';
  assert.equal(S.f.status().cfg.leadLast,5,'初めは5分前（6.44.0）');S.f.set({leadLast:3});
  assert.equal(S.f.set({enabled:true,leadFirst:30,leadLast:3,tan:false}).cfg.leadLast,3);await S.f.tick();S.at('2026-12-10T11:23:00Z');await S.f.tick();assert.ok(S.sys.races.get(id).frozen);assert.deepEqual(S.f.status().done,[],'まだ決め直していない');
  const n0=S.seen.length;for(const t of ['47:00','48:00','48:30'])S.at('2026-12-10T11:'+t+'Z'),await S.f.tick();assert.equal(S.seen.length,n0,'5分前・4分前には取りに行かない');
  down=true;for(const t of ['49:00','49:10','49:30'])S.at('2026-12-10T11:'+t+'Z'),await S.f.tick();assert.equal(S.seen.length-n0,2,'30秒ごとに1回');
  down=false;S.at('2026-12-10T11:50:00Z');await S.f.tick();const x=S.f._state().races[id];assert.equal(x.updAt,'2026-12-10T11:50:00Z');assert.deepEqual(S.f.status().done,[id],'もう変わらない');
  // 決めたあとで時刻を変えても、決め直さない（買ったあとに買い目が変わらないように）
  S.f.set({leadLast:4});const n1=S.seen.length;S.at('2026-12-10T11:50:30Z');await S.f.tick();assert.equal(S.seen.length,n1);assert.deepEqual(S.f.status().done,[id]);
});
test('自動取得：取れないページは2・4・8分…と間をあけて取り直す（一覧も同じ）',async()=>{
  let down=true;
  const S=setup(url=>url.includes('/kaisai/')?(down?500:IDX):url.includes('/racedetail/')?(down?404:CARD):404);
  S.f.set({enabled:true,leadFirst:30,leadLast:5});
  await S.f.tick();assert.equal(S.seen.length,1,'一覧が取れない');
  S.at('2026-12-10T10:00:30Z');await S.f.tick();assert.equal(S.seen.length,1,'30秒後はまだ取り直さない');
  S.at('2026-12-10T10:02:10Z');await S.f.tick();assert.equal(S.seen.length,2,'2分後に取り直す');
  S.at('2026-12-10T10:04:30Z');await S.f.tick();assert.equal(S.seen.length,2,'次は4分あける');
  down=false;S.at('2026-12-10T10:06:20Z');await S.f.tick();
  assert.equal(S.f._state().indexFail,null,'取れたら元に戻す');
  const x=S.f._state().races['2026-12-10|豊橋|1'];assert.ok(x.close,'出走表も取れた');
  // 出走表が取れないとき
  down=true;const T=setup(url=>url.includes('/kaisai/')?IDX:404);T.f.set({enabled:true,leadFirst:30,leadLast:5});
  await T.f.tick();const n=T.seen.length;assert.equal(n,2);
  T.at('2026-12-10T10:01:00Z');await T.f.tick();assert.equal(T.seen.length,n,'出走表も間をあける');
  T.at('2026-12-10T10:02:30Z');await T.f.tick();assert.equal(T.seen.length,n+1);
  assert.equal(T.f._state().races['2026-12-10|豊橋|1'].fails,2);
});
test('自動取得：読み取りの版が変わったら、前の版で読み取れなかったレースを取り直す（6.10.1）',async()=>{
  const S=setup(()=>404);
  fs.writeFileSync(path.join(S.home,'fetch.json'),JSON.stringify({cfg:{enabled:true},parser:'1',races:{'2026-12-10|豊橋|1':{id:'2026-12-10|豊橋|1',venue:'豊橋',round:1,date:'2026-12-10',code:'4520261209020001',slug:'toyohashi',cardFails:3,cardError:'出走表の表を読み取れません。',fails:3,nextTry:'2026-12-10T12:00:00Z'}}}));
  const T=createFetcher({home:S.home,getSys:()=>S.sys,run:fn=>fn(),save:()=>{},now:()=>'2026-12-10T10:00:00Z',fetchImpl:async()=>{},sleep:async()=>{}});
  const x=T._state().races['2026-12-10|豊橋|1'];
  assert.equal(x.cardFails,undefined);assert.equal(x.nextTry,undefined);assert.equal(T._state().parser,PARSER);
  assert.equal(T._jobs()[0]?.kind,'card','出走表を取り直す');
});
// 6.12.1：読み取りの版が変わったら、前の版の「読めなかった」見本と失敗の記録を消し、控えにも入れない
test('自動取得：読み取りの版が変わったら、前の版の読めなかった見本を消す（6.12.1）',async()=>{
  const S=setup(()=>404);const dir=path.join(S.home,'fetch-samples');fs.mkdirSync(dir,{recursive:true});
  for(const f of ['ng-card.html','ng-card-x.html','ok-card.html'])fs.writeFileSync(path.join(dir,f),'<!-- 古い -->');
  fs.writeFileSync(path.join(S.home,'fetch.json'),JSON.stringify({cfg:{enabled:true},parser:'1',races:{},errors:[{at:'2026-12-10T09:00:00Z',text:'出走表の表を読み取れません。'}]}));
  const T=createFetcher({home:S.home,getSys:()=>S.sys,run:fn=>fn(),save:()=>{},now:()=>'2026-12-10T10:00:00Z',fetchImpl:async()=>{},sleep:async()=>{}});
  assert.deepEqual(fs.readdirSync(dir),['ok-card.html'],'読めた見本だけ残る');
  assert.equal(T._state().errors.length,0);assert.equal(T._state().parserAt,'2026-12-10T10:00:00Z');
  fs.writeFileSync(path.join(dir,'ng-odds.html'),'<!-- 新しい -->');fs.utimesSync(path.join(dir,'ng-odds.html'),new Date('2026-12-10T09:00:00Z'),new Date('2026-12-10T09:00:00Z'));
  assert.equal(T.diag().samples.length,0,'版が変わる前の見本は控えに入れない');
  fs.utimesSync(path.join(dir,'ng-odds.html'),new Date('2026-12-10T10:30:00Z'),new Date('2026-12-10T10:30:00Z'));
  assert.equal(T.diag().samples.length,1,'版が変わった後の見本は入れる');
});
// 6.12.3：大きいページの見本は、出走表の枠をタグの頭から抜き出す（前は属性の途中から切れて、見本そのものが読めなかった）
test('自動取得：大きいページの見本は、出走表の枠をタグの頭から抜き出す（6.12.3）',()=>{
  const S=setup(()=>404);
  const T=createFetcher({home:S.home,getSys:()=>S.sys,run:fn=>fn(),save:()=>{},now:()=>'2026-12-10T10:00:00Z',fetchImpl:async()=>{},sleep:async()=>{}});
  const big='<html><head><title>t</title></head><body>'+'<p>あ</p>'.repeat(20000)+'<div id="x" class="racecard_table"><table><tr><th>車番</th></tr></table></div></body></html>';
  T._sample('card','2026-12-10|豊橋|1',big,'読めません');
  const txt=fs.readFileSync(path.join(S.home,'fetch-samples','ng-card.html'),'utf8');
  assert.match(txt,/<!-- 抜き出し -->\n<div id="x" class="racecard_table">/);
});
// 6.10.2：通信の失敗は日本語で。3連複のオッズが読めないときは黙らずに知らせ、見本を残す。初めの予想は締切60分前
test('自動取得：通信の失敗は日本語。オッズが読めなければ知らせる。初めの予想は60分前',async()=>{
  const S=setup(url=>url.includes('/kaisai/')?IDX:404);
  const home=S.home,clockAt='2026-12-10T10:00:00Z';
  const f=createFetcher({home,getSys:()=>S.sys,run:fn=>fn(),save:()=>{},now:()=>clockAt,sleep:async()=>{},
    fetchImpl:async url=>{if(url.includes('/kaisai/')){const b=new TextEncoder().encode(IDX);return {ok:true,status:200,headers:{get:()=>'text/html'},arrayBuffer:async()=>b.buffer}}
      throw Object.assign(new TypeError('fetch failed'),{cause:{code:'EAI_AGAIN'}})}});
  assert.equal(f.status().cfg.leadFirst,60);
  f.set({enabled:true});await f.tick();
  assert.match(f.status().errors[0].text,/通信できませんでした（電波が弱いか、つながっていません）/);assert.doesNotMatch(f.status().errors[0].text,/fetch failed/);
  // オッズの無い出走表のページ（3連複の欄なし）→ 2回目で知らせる
  const noOdds=CARD.replace(/<\/body>/,'')+'</body>';
  const T=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?'<html><p>3連単</p></html>':url.includes('/racedetail/')?noOdds:404);
  T.f.set({enabled:true});await T.f.tick();
  T.at('2026-12-10T11:53:00Z'.replace('11:53','10:55'));await T.f.tick();
  assert.equal(T.seen.filter(u=>u.includes('pageType=odds')).length>=1,true);assert.ok(T.seen.some(u=>u.includes('kakeshikiType=3renhuku')),'オッズのページは3連複を指定');
  T.at('2026-12-10T10:58:30Z');await T.f.tick();
  assert.ok(T.f.status().events.some(e=>/3連複のオッズを読み取れません/.test(e.text)),'黙らずに知らせる');
  assert.ok(fs.existsSync(path.join(T.home,'fetch-samples','ng-odds.html')));
});
// 6.15.0：並び・着順が抜けたまま結果まで出たレースを、手のあいた見回りで結果のページから補う
test('自動取得：並び・着順の抜けを、締切40分後から結果のページ1回で補う。失敗は3回まで（6.15.0）',async()=>{
  const LINE=/<dl class="racecard_footer-contents"><dt>並び予想[\s\S]*?<\/dl>/,NO='<dl class="racecard_footer-contents"><dt>並び予想</dt><dd>一行並び予想がありません。</dd></dl>',dl=LINE.exec(CARD)[0];
  const early=RES.replace(/<table class="result_table">[\s\S]*?<\/table>/,'').replace(/<p class="weather">[^<]*<\/p>/,''),late=RES.replace('</body>',dl+trioSection([1,2,3,4,5,6,7],k=>k==='1-2-4'?3:20)+tanSection({1:6,2:5,3:4,4:3,5:2.5,6:1.5,7:1})+'</body>');let res=early;
  const S=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('SHOW_RESULT')?res:url.includes('/racedetail/')?CARD.replace(LINE,NO):404),id='2026-12-10|豊橋|1';
  S.f.set({enabled:true,leadFirst:30,leadLast:5});await S.f.tick();S.at('2026-12-10T11:23:00Z');await S.f.tick();
  assert.equal(S.f._state().races[id].lineup,'未発表');
  S.at('2026-12-10T12:03:00Z');await S.f.tick();
  const r=()=>S.sys.races.get(id);assert.equal(r().result.k,'1-2-4','着順の表がまだ無くても、払戻で照合する');assert.equal(r().result.finish.length,0);
  const n=S.seen.length;S.at('2026-12-10T12:20:00Z');await S.f.tick();assert.equal(S.seen.length,n,'締切40分後までは待つ');
  assert.equal(S.f.status().fill.left,0);
  S.at('2026-12-10T12:33:00Z');assert.equal(S.f.status().fill.left,1);await S.f.tick();
  assert.equal(S.seen.length,n+1);assert.equal(r().groups.length,0,'まだ載っていない');assert.equal(S.f._state().fill[id].n,1);
  await S.f.tick();assert.equal(S.seen.length,n+1,'1時間あけて取り直す');
  res=late;S.at('2026-12-10T13:40:00Z');await S.f.tick();
  const rs=()=>S.seen.filter(u=>u.includes('SHOW_RESULT'));assert.equal(rs().length,3,'結果1回＋補い2回');assert.match(rs().at(-1),/toyohashi\/racedetail\/4520261209020001\/\?pageType=.*SHOW_RESULT$/);
  assert.equal(r().groups.length,7);assert.equal(r().result.finish.length,7);assert.equal(r().result.observedWeather.sky,'雨');assert.equal(r().result.closing.odds['1-2-4'],3,'締切後のオッズも同じ1回で補う');assert.equal(S.f._state().fill[id],undefined);
  assert.ok(S.f.status().events.some(e=>e.kind==='補い'&&/豊橋1R/.test(e.text)));assert.equal(S.f.status().fill.left,0);
  S.at('2026-12-10T14:30:00Z');await S.f.tick();assert.equal(rs().length,3,'そろったら取りに行かない');
  // ずっと載らないときは3回で諦める
  const T=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('SHOW_RESULT')?early:url.includes('/racedetail/')?CARD.replace(LINE,NO):404);
  T.f.set({enabled:true,leadFirst:30,leadLast:5});await T.f.tick();T.at('2026-12-10T11:23:00Z');await T.f.tick();T.at('2026-12-10T12:03:00Z');await T.f.tick();const k=T.seen.length;
  for(const t of ['12:33','13:40','14:20','14:55'])  {T.at('2026-12-10T'+t+':00Z');await T.f.tick()}
  for(const t of ['2026-12-10T20:00:00Z','2026-12-11T03:00:00Z','2026-12-11T12:00:00Z']){T.at(t);await T.f.tick()}
  assert.equal(T.seen.filter(u=>u.includes('SHOW_RESULT')).length,1+3);assert.equal(T.f.status().fill.failed,1);assert.ok(k>0);
});

// 6.17.0：3連単のオッズ。出走表と同じページに入っていれば、取りに行く回数は増えない。読めなくても予想は止めない
test('自動取得：3連単のオッズを同じページから読む（回数は増えない）。無ければ3連単のページへ。続けて読めないときは、その日はやめる（6.17.0）',async()=>{
  const cars=[1,2,3,4,5,6,7],s={1:6,2:5,3:4,4:3,5:2.5,6:1.5,7:1},id='2026-12-10|豊橋|1',price=k=>14+cars.indexOf(+k[4])*3,all=trioSection(cars,price)+tanSection(s);
  const A=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType')?404:url.includes('/racedetail/')?CARD.replace('</body>',all+'</body>'):404);
  A.f.set({enabled:true,leadFirst:30,leadLast:5});await A.f.tick();A.at('2026-12-10T11:23:00Z');await A.f.tick();
  assert.ok(A.sys.races.get(id).tan.p['1-2-3']>0);assert.equal(A.sys.races.get(id).tan.votes,200000);assert.ok(!A.seen.some(u=>u.includes('pageType=odds')),'オッズのページは取りに行かない');
  assert.ok(A.f.status().events.some(e=>e.kind==='予想'&&/3連単210通り・票数200000/.test(e.text)));
  // 出走表のページに無いとき：3連複のページ → 3連単のページ
  const B=setup(url=>url.includes('/kaisai/')?IDX:url.includes('3rentan')?'<html><body>'+tanSection(s)+'</body></html>':url.includes('pageType=odds')?ODDS:url.includes('/racedetail/')?CARD:404);
  B.f.set({enabled:true,leadFirst:30,leadLast:5});await B.f.tick();B.at('2026-12-10T11:23:00Z');await B.f.tick();
  assert.equal(B.seen.filter(u=>u.includes('3rentan')).length,1);assert.ok(B.sys.races.get(id).tan);
  // 読めないとき：予想は出す。知らせて見本を残す。1日5回でやめる
  const C=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('/racedetail/')?CARD:404);
  C.f.set({enabled:true,leadFirst:30,leadLast:5});await C.f.tick();C.at('2026-12-10T11:23:00Z');await C.f.tick();
  assert.ok(C.sys.races.get(id).frozen);assert.equal(C.sys.races.get(id).tan,undefined);assert.ok(C.f.status().errors.some(e=>/3連単/.test(e.text)));assert.ok(fs.existsSync(path.join(C.home,'fetch-samples','ng-tan.html')));
  C.f._state().tanNg.n=5;const n=C.seen.length;C.at('2026-12-10T11:47:30Z');await C.f.tick();assert.ok(!C.seen.slice(n).some(u=>u.includes('3rentan')));
});

// 6.21.1：つながらないときの取り直しと、画面への知らせ方。失敗は少し待ってすぐ取り直し、取り直せたものは画面に出さない
const cut=code=>Object.assign(new TypeError('fetch failed'),{cause:{code}});
function setupNet(){
  const S={down:null,first:null,sleeps:[]},home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-net-'));let clock='2026-12-10T10:00:00Z';const sys=new System(emptyState(clock),{now:()=>clock});S.sys=sys;S.seen=[];S.at=t=>{clock=t};S.home=home;
  const page=url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('SHOW_RESULT')?RES:url.includes('/racedetail/')?CARD:404;
  S.f=createFetcher({home,getSys:()=>sys,run:fn=>fn(),save:()=>{},backup:()=>{},now:()=>clock,sleep:async ms=>{S.sleeps.push(ms)},notify:()=>{},
    fetchImpl:async url=>{S.seen.push(url);if(S.first&&url.includes('/racedetail/')){const e=S.first;S.first=null;throw e}if(S.down&&url.includes('/racedetail/'))throw S.down();const b=new TextEncoder().encode(page(url));return {ok:true,status:200,headers:{get:()=>'text/html; charset=UTF-8'},arrayBuffer:async()=>b.buffer}}});
  S.f.set({enabled:true,leadFirst:30,leadLast:5,tan:false});S.x=()=>S.f._state().races['2026-12-10|豊橋|1'];S.race=()=>sys.races.get('2026-12-10|豊橋|1');return S;
}
test('自動取得：1回だけつながらなければ、5秒おいてその場で取り直す。画面には出さず、届いていない分は1日の回数に数えない（6.21.1）',async()=>{
  const S=setupNet();await S.f.tick();S.at('2026-12-10T11:23:00Z');const n=S.f.status().count.n,k=S.seen.length;S.first=cut('ENOTFOUND');S.sleeps.length=0;await S.f.tick();
  assert.ok(S.race()?.frozen,'その場で取り直して予想できた');assert.ok(S.sleeps.includes(5000));assert.equal(S.seen.length-k,3,'失敗1回＋出走表＋オッズ');assert.equal(S.f.status().count.n-n,2,'サイトに届いた分だけ数える');
  assert.deepEqual(S.f.status().trouble,[]);assert.equal(S.x().fails,0);assert.equal(S.f.status().errors.length,0,'取り直せたものは失敗に数えない');
});
test('自動取得：つながらない間は1・2・4・5分おきに取り直す。続けて2回だめなら、いつ取り直すかを知らせ、取れたら消す（6.21.1）',async()=>{
  const S=setupNet();await S.f.tick();S.down=()=>cut('ENOTFOUND');const go=async t=>{S.at('2026-12-10T11:'+t+'Z');const k=S.seen.length;await S.f.tick();return S.seen.length-k};
  assert.equal(await go('23:00'),2,'その場の取り直しも入れて2回');assert.deepEqual(S.f.status().trouble,[],'1回目の失敗では、まだ知らせない');
  assert.equal(await go('23:30'),0);assert.equal(await go('24:00'),2,'1分後');
  assert.deepEqual(S.f.status().trouble,['豊橋1R の予想がまだ取れていません（通信できませんでした（サイトが見つかりません））。20:26に、自動で取り直します。']);
  assert.equal(await go('25:30'),0);assert.equal(await go('26:00'),2,'次は2分後');assert.equal(await go('29:30'),0);assert.equal(await go('30:00'),2,'4分後');assert.equal(await go('34:30'),0);assert.equal(await go('35:00'),2,'5分後');assert.equal(await go('40:00'),2,'その後も5分おき');
  S.down=null;assert.equal(await go('45:00'),2);assert.ok(S.race().frozen,'つながったら予想する');assert.deepEqual(S.f.status().trouble,[],'取れたら消す');assert.ok(S.f.status().errors.length>=5,'失敗の記録そのものは残る');
});
test('自動取得：最後の決め直しがつながらなければすぐ知らせる。できないまま締切になったら、いつのオッズの買い目かを伝える。予想もできなければ「予想なし」（6.21.1）',async()=>{
  const S=setupNet();await S.f.tick();S.at('2026-12-10T11:23:00Z');await S.f.tick();assert.ok(S.race().frozen);
  S.down=()=>cut('ECONNRESET');S.at('2026-12-10T11:47:30Z');await S.f.tick();
  assert.deepEqual(S.f.status().trouble,['豊橋1R の最後の決め直しがまだ取れていません（通信できませんでした（途中で接続が切れました））。20:48に、自動で取り直します。']);
  for(const t of ['48:30','49:30','50:30'])S.at('2026-12-10T11:'+t+'Z'),await S.f.tick();S.at('2026-12-10T11:52:30Z');
  assert.deepEqual(S.f.status().trouble,['豊橋1R は、最後の決め直しができないまま締切になりました。買い目は、20:23のオッズで決めたものです。']);S.at('2026-12-10T12:30:00Z');assert.deepEqual(S.f.status().trouble,[]);
  const T=setupNet();await T.f.tick();T.down=()=>cut('ETIMEDOUT');for(let m=22;m<51;m+=1)T.at('2026-12-10T11:'+m+':30Z'),await T.f.tick();T.at('2026-12-10T11:53:00Z');
  assert.deepEqual(T.f.status().trouble,['豊橋1R は、取れないまま締切になりました（予想なし）。']);T.f.set({enabled:false});assert.deepEqual(T.f.status().trouble,[],'切のときは出さない');
});
test('自動取得：読み取れないページは、つながらない失敗と分けて、すぐ知らせる（6.21.1）',async()=>{
  const S=setup(url=>url.includes('/kaisai/')?IDX:url.includes('/racedetail/')?'<html><p>準備中</p></html>':404);S.f.set({enabled:true,leadFirst:30,leadLast:5});await S.f.tick();
  assert.equal(S.f.status().trouble.length,1);assert.match(S.f.status().trouble[0],/^豊橋1R の出走表を読み取れません：/);S.at('2026-12-10T11:05:00Z');assert.deepEqual(S.f.status().trouble,[],'1時間で消す');
});
test('自動取得：2時間つながらなくても、1日の予想をあきらめない。つながったら、残りのレースは全部いつもどおり（6.21.1）',async()=>{
  const {makeSite}=await import('./site.mjs'),home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-out-')),day='2026-12-23';let clock=day+'T00:00:00Z';const now=()=>clock,sys=new System(emptyState(clock),{now}),S=makeSite({day,places:['熊本','宇都宮','佐世保'],rounds:8,every:22,seed:5,now}),site=S.fetchImpl(0);
  const at=(h,m)=>Date.parse(day+'T00:00:00+09:00')+(h*60+m)*6e4,out=()=>{const t=Date.parse(clock);return t>=at(9,30)&&t<at(11,30)},tries=[];
  const f=createFetcher({home,getSys:()=>sys,run:fn=>fn(),save:()=>{},backup:()=>{},now,sleep:async()=>{},notify:()=>{},fetchImpl:async u=>{if(out()){tries.push(clock);throw cut('ENOTFOUND')}return site(u)}});f.set({enabled:true});
  let told=0,most=0;for(let m=7*60;m<16*60;m+=.5){clock=new Date(at(0,0)+m*6e4).toISOString();const k=tries.length;await f.tick();most=Math.max(most,tries.length-k);if(m>=10*60&&m<11*60&&f.status().trouble.length)told++}
  assert.ok(most<=4,'つながらない間は、1回の見回りで2件まで（その場の取り直しを入れて4回） '+most);assert.ok(told>=100,'その間は知らせる '+told);
  const races=[...S.races.values()].sort((a,b)=>Date.parse(a.close)-Date.parse(b.close)),after=races.filter(r=>Date.parse(r.close)>at(11,45));assert.ok(after.length>=10);
  for(const r of after){const x=sys.races.get(r.id);assert.ok(x?.frozen,r.id+' を予想');const before=(Date.parse(r.close)-Date.parse(x.at))/6e4;assert.ok(before>0&&before<=5.6,r.id+' 最後の決め直しは締切の'+before.toFixed(1)+'分前')}
  assert.deepEqual(f.status().trouble,[]);assert.ok(f.status().count.n<=6*races.length,'届いていない分は数えない '+f.status().count.n);
});
test('自動取得：開催のページが1つだけ取れなかったら、間をあけて一覧から取り直す（6.21.1。前は3時間、その開催が抜けていた）',async()=>{
  const top='<html><a href="https://keirin.kdreams.jp/toyohashi/racecard/45202612090200/">豊橋</a></html>';
  let down=true;const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-meet-'));let clock='2026-12-10T10:00:00Z';const sys=new System(emptyState(clock),{now:()=>clock}),seen=[];
  const f=createFetcher({home,getSys:()=>sys,run:fn=>fn(),save:()=>{},now:()=>clock,sleep:async()=>{},fetchImpl:async u=>{seen.push(u);const meet=u.includes('/racecard/');if(meet&&down)throw cut('ECONNRESET');const b=new TextEncoder().encode(u.includes('/kaisai/')?top:meet?IDX:CARD);return {ok:true,status:200,headers:{get:()=>'text/html'},arrayBuffer:async()=>b.buffer}}});
  f.set({enabled:true});await f.tick();assert.equal(seen.length,3,'一覧1回と、開催のページ2回（その場の取り直し）');assert.equal(Object.keys(f._state().races).length,0);assert.equal(f._state().indexFail.n,1);
  clock='2026-12-10T10:01:00Z';await f.tick();assert.equal(seen.length,3,'2分あける');assert.deepEqual(f.status().trouble,[]);clock='2026-12-10T10:02:10Z';await f.tick();assert.match(f.status().trouble[0],/^今日の1つの開催のページがまだ取れていません。19:06に、自動で取り直します。$/);down=false;clock='2026-12-10T10:06:30Z';await f.tick();assert.equal(Object.keys(f._state().races).length,1);assert.equal(f._state().indexFail,null);assert.deepEqual(f.status().trouble,[]);
});

// 保守中のページ（作りは実物と同じ短い知らせ。文は作りもの）
const REST=(t='　1:00～7:00')=>'<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>見本</title></head><body><div class="message_section"><p class="message">ただいまメンテナンス中です。<br> しばらくお待ちください。<br>'+(t?' メンテナンス時間：'+t+'<br>':'')+'</p></div></body></html>';
test('自動取得：保守中のページを見分ける（6.23.0）',()=>{
  assert.deepEqual(maintenance(REST()),{from:'1:00',to:'7:00'});assert.deepEqual(maintenance(REST('２３:３０〜翌5時')),{from:'23:30',to:'5:00'});assert.deepEqual(maintenance(REST('')),{from:null,to:null});
  assert.equal(maintenance(IDX+'<p>1日はメンテナンス中のため休みます。メンテナンス時間：1:00～7:00</p>'),null,'レースのあるページの、お知らせの文では休まない');assert.equal(maintenance(CARD),null);assert.equal(maintenance(ODDS),null);assert.equal(maintenance(RES),null);assert.equal(maintenance(''),null);
});
test('自動取得：夜の保守（1:00〜7:00）をまたいでも、前の夜の結果と、朝いちばんのレースを取り逃さない（6.23.0）',async()=>{
  const {makeSite}=await import('./site.mjs'),home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-rest-'));let clock='2026-12-22T09:00:00Z',till=7*60;const now=()=>clock,sys=new System(emptyState(clock),{now});
  const A=makeSite({day:'2026-12-22',places:['奈良'],rounds:7,first:20*60+30,every:25,seed:3,now}),B=makeSite({day:'2026-12-23',places:['名古屋'],rounds:4,first:8*60+30,every:22,seed:4,now}),a=A.fetchImpl(0),b=B.fetchImpl(0),jst=()=>{const t=new Date(Date.parse(clock)+9*36e5).toISOString();return [t.slice(0,10),+t.slice(11,13)*60+ +t.slice(14,16)]},rest=[];
  const f=createFetcher({home,getSys:()=>sys,run:fn=>fn(),save:()=>{},backup:()=>{},now,sleep:async()=>{},notify:()=>{},fetchImpl:async u=>{const [d,m]=jst();if(d==='2026-12-23'&&m>=60&&m<till){rest.push(m);const x=new TextEncoder().encode(REST());return {ok:true,status:200,url:u,headers:{get:()=>'text/html'},arrayBuffer:async()=>x.buffer}}return (u.includes('2026/12/23')||[...B.races.values()].some(r=>u.includes(r.code))?b:a)(u)}});f.set({enabled:true});
  const run=async(from,to)=>{for(let t=Date.parse(from);t<Date.parse(to);t+=30e3){clock=new Date(t).toISOString();await f.tick()}};
  await run('2026-12-22T10:30:00Z','2026-12-22T13:20:00Z');                 // 19:30〜22:20 動いていて、スマホに止められる
  const wait=()=>[...sys.races.values()].filter(r=>!r.result).length;assert.ok(wait()>=2,'結果待ちを残して止まった '+wait());
  till=7*60+25;await run('2026-12-22T17:25:00Z','2026-12-22T22:45:00Z');    // 2:25に起動。保守は、書いてある7:00より25分のびる
  assert.ok(rest.length<=5,'保守の間は、むだに取りに行かない '+rest.length+'回');assert.equal(rest[0],2*60+25);assert.ok(rest[1]>=7*60+1&&rest[1]<=7*60+2,'書いてある終わりの1分後にまた確かめる '+rest[1]);assert.ok(rest[2]-rest[1]>=10&&rest[2]-rest[1]<=11,'まだなら10分おき');
  assert.equal(wait(),[...sys.races.values()].filter(r=>r.date==='2026-12-23').length,'前の夜の結果は、保守が明けたら全部入る');assert.ok(!f.status().errors.length,'保守は失敗と数えない '+JSON.stringify(f.status().errors));assert.deepEqual(f.status().trouble,[]);
  await run('2026-12-22T22:45:00Z','2026-12-23T01:30:00Z');for(const r of B.races.values()){const x=sys.races.get(r.id);assert.ok(x?.frozen,r.id+' を予想');const left=(Date.parse(r.close)-Date.parse(x.at))/6e4;assert.ok(left>0&&left<=5.6,r.id+' 締切の'+left.toFixed(1)+'分前に決め直し')}
});
test('自動取得：保守中は、いつ再開するかを知らせる。0レースの一覧は読めなかったとみなし、3時間待たずに取り直す（6.23.0）',async()=>{
  let page=REST();const S=setup(url=>page);S.at('2026-12-10T16:30:00Z');S.f.set({enabled:true});await S.f.tick();
  let st=S.f.status();assert.deepEqual([st.rest.from,st.rest.to,st.pausedUntil],['1:00','7:00','2026-12-10T22:01:00.000Z']);assert.match(st.events[0].text,/保守中（メンテナンス中）です（1:00〜7:00）。07:01に、自動で再開します/);assert.equal(st.events[0].kind,'休止');
  page=REST('');S.at('2026-12-10T22:01:30Z');await S.f.tick();assert.equal(S.f.status().pausedUntil,'2026-12-10T22:11:30.000Z','終わりの時刻が無ければ10分後');
  page='<html><p>本日の開催</p></html>';S.at('2026-12-10T22:12:00Z');await S.f.tick();assert.equal(S.f.status().rest,null);assert.equal(S.f._state().indexFail.n,1);
  page=IDX.replace('20261209','20261210');S.at('2026-12-10T22:14:30Z');await S.f.tick();assert.equal(S.f._state().indexFail,null);assert.equal(Object.keys(S.f._state().races).length,1,'2分後の取り直しで読めた');
});
test('自動取得：結果が12回見に行っても出なければ1時間おきに、7日間は見に行く。一覧から外れた結果待ちも戻す（6.23.0。前は、二度と見に行かなかった）',async()=>{
  let res=CARD;const S=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('SHOW_RESULT')?res:url.includes('/racedetail/')?CARD:404),id='2026-12-10|豊橋|1',go=async(from,h)=>{let n=0;for(let t=Date.parse(from);t<Date.parse(from)+h*36e5;t+=6e4){S.at(new Date(t).toISOString());const k=S.seen.filter(u=>u.includes('SHOW_RESULT')).length;await S.f.tick();n+=S.seen.filter(u=>u.includes('SHOW_RESULT')).length-k}return n};
  S.f.set({enabled:true,leadFirst:30,leadLast:5});S.at('2026-12-10T10:00:00Z');await S.f.tick();S.at('2026-12-10T11:23:00Z');await S.f.tick();
  const first=await go('2026-12-10T12:02:00Z',2);assert.ok(first>=12&&first<=14,'はじめは8分おき '+first);const slow=await go('2026-12-10T14:10:00Z',10);assert.ok(slow>=9&&slow<=11,'そのあとは1時間おき '+slow);
  delete S.f._state().races[id];S.f._state().kept=null; // 前の版で一覧から外れていたレース
  res=RES;await go('2026-12-12T00:00:00Z',1);assert.equal(S.sys.races.get(id).result?.k,'1-2-4','2日後でも入る');
  // 7日を過ぎたら、もう見に行かない
  const T=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:CARD);T.f.set({enabled:true,leadFirst:30,leadLast:5});await T.f.tick();T.at('2026-12-10T11:23:00Z');await T.f.tick();T.at('2026-12-18T12:00:00Z');await T.f.tick();const n=T.seen.filter(u=>u.includes('SHOW_RESULT')).length;T.at('2026-12-18T14:00:00Z');await T.f.tick();assert.equal(T.seen.filter(u=>u.includes('SHOW_RESULT')).length,n);
});
test('自動取得：別のサイトへ移されたページと、大きすぎるページは読まない（6.23.0）',async()=>{
  for(const [url,len,why] of [['https://example.com/x',10,/別のサイトへ移された/],['http://keirin.kdreams.jp/x',10,/別のサイトへ移された/],['https://keirin.kdreams.jp/x',9e6,/大きすぎます/]]){
    const home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-big-'));const now=()=>'2026-12-10T10:00:00Z',sys=new System(emptyState(now()),{now});let read=0;
    const f=createFetcher({home,getSys:()=>sys,run:fn=>fn(),save:()=>{},now,sleep:async()=>{},fetchImpl:async()=>({ok:true,status:200,url,headers:{get:k=>k==='content-length'?String(len):'text/html'},arrayBuffer:async()=>{read++;return new TextEncoder().encode(IDX).buffer}})});
    f.set({enabled:true});await f.tick();assert.match(f.status().errors[0].text,why);assert.equal(read,0,'中身は読まない');assert.equal(Object.keys(f._state().races).length,0)}
});

test('自動取得：手を止めてよいか（6.26.0。自動の更新の前に見る）：取得の途中と、締切前の決め直しが近いときは、いけない',async()=>{
  const S=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('SHOW_RESULT')?RES:url.includes('/racedetail/')?CARD:404);
  assert.equal(S.f.quiet(),true,'切のときは、いつでもよい');
  S.f.set({enabled:true,leadFirst:30,leadLast:5,tan:false});const p=S.f.tick();assert.equal(S.f.quiet(),false,'取得の途中');await p;
  S.at('2026-12-10T11:23:00Z');await S.f.tick();assert.equal(S.f.quiet(),true,'予想のあと、締切29分前');
  S.at('2026-12-10T11:45:30Z');assert.equal(S.f.quiet(),false,'決め直しまで1分半');
  S.at('2026-12-10T11:47:30Z');assert.equal(S.f.quiet(),false,'決め直しがまだ');await S.f.tick();assert.equal(S.f.quiet(),true,'決め直しのあと');
});

// ── 6.26.1 中止（12/24、全部の場が中止になった日の実物と同じ文。ページの中身は作りもの）
const OFF=CARD.replace('</body>','<p>※マル乗り投票はログインしてご利用ください。</p><p>中止になりました。</p></body>').replace(/^(?![\s\S]*中止になりました)[\s\S]*$/,x=>x+'<p>中止になりました。</p>');
const DAYS=CARD+'<ul><li>2日目 ライブ映像</li><li>中止</li></ul>'; // ふつうに行われるレースのページにも、日程の欄に、ほかの日の「中止」が出る
const idx=list=>'<html>'+list.map(([slug,jcd,n])=>Array.from({length:n},(_,i)=>`<a href="https://keirin.kdreams.jp/${slug}/racedetail/${jcd}2026120902${String(i+1).padStart(4,'0')}/">${i+1}R</a>`).join('')).join('')+'</html>';
test('中止：「中止になりました」のページだけを中止と読む。日程の欄の「中止」では決めない',async()=>{
  const K=await import('../core/kdreams.mjs');
  assert.equal(K.isCancelled(OFF),true);assert.equal(K.isCancelled(CARD),false);assert.equal(K.isCancelled(DAYS),false);assert.equal(K.saysCancel(DAYS),true);
  assert.equal(K.isCancelled('<p>中止<br>に な り ま し た</p>'),true);assert.equal(K.isCancelled('<script>"中止になりました"</script><!-- 中止になりました -->'),false);
  // スマホ向けのページの日程の欄（文が無くても、そのレースの日が中止なら中止）。レースの番号の、終わりから6・5桁目が何日目か
  const days=(...x)=>CARD+x.map((s,i)=>{const n=['初日','2日目','最終日'][i];return `<div>情報（${n}）</div><a>レース詳細</a><a>出走表一覧</a><a>結果払戻金一覧</a><a>ライブ映像</a><span>${s}</span><a>シンプル投票</a><h3>レース詳細（${n}）</h3><a>1R</a>`}).join('');
  const code=d=>'752026122301'.slice(0,10)+String(d).padStart(2,'0')+'0001',P=days('発売終了','中止','投票');
  assert.deepEqual([1,2,3].map(d=>K.isCancelled(P,code(d))),[false,true,false]);assert.equal(K.isCancelled(P),false,'日が分からなければ、中止と決めない');
  assert.equal(K.parseResult(RES+P).cancelled,false,'払戻が出ているレースは、中止と数えない');
  assert.equal(K.parseResult(OFF).state,'確定');assert.equal(K.parseResult(OFF).cancelled,true);
});
test('中止：全部の場が中止の日。1つ見つけたら、場ごとに最初と最後の2ページだけで確かめ、予想の予定から外す',async()=>{
  const S=setup(url=>url.includes('/kaisai/')?idx([['toyohashi','45',7],['matsuyama','75',7]]):url.includes('/racedetail/')?OFF:404);
  S.f.set({enabled:true,leadFirst:60,leadLast:5,tan:false});
  for(let i=0;i<6;i++)await S.f.tick();
  const o=S.f.status().off;assert.equal(o.all,true);assert.equal(o.n,14);assert.deepEqual(o.venues.map(v=>[v.name,v.n,v.whole]),[['豊橋',7,true],['松山',7,true]]);
  assert.ok(S.seen.length<=6,'一覧1回と、場ごとに2ページ（'+S.seen.length+'回）');
  assert.equal(S.f.status().nextFirst,null);assert.deepEqual(S.f.status().trouble,[]);assert.equal(S.f.quiet(),true);assert.equal(S.sys.races.size,0);
  const n=S.seen.length;await S.f.tick();assert.equal(S.seen.length,n,'何度も見に行かない');
});
test('中止：1つの場だけ中止なら、ほかの場はいつもどおり予想する。中止が取り消されたら、締切60分前に気づいて予想する',async()=>{
  let bad=true;const S=setup(url=>url.includes('/kaisai/')?idx([['toyohashi','45',1],['matsuyama','75',2]]):url.includes('pageType=odds')?ODDS:url.includes('/matsuyama/')?(bad?OFF:DAYS):url.includes('/racedetail/')?DAYS:404);
  S.f.set({enabled:true,leadFirst:60,leadLast:5,tan:false});for(let i=0;i<5;i++)await S.f.tick();
  assert.deepEqual(S.f.status().off,{all:false,n:2,venues:[{name:'松山',n:2,whole:true}],races:[]});
  assert.equal(S.f._state().races['2026-12-10|豊橋|1'].off,undefined,'日程の欄の「中止」では、中止にしない');
  bad=false;S.at('2026-12-10T11:00:00Z');for(let i=0;i<5;i++)await S.f.tick();
  assert.equal(S.f.status().off,null,'取り消されたら元に戻す');assert.ok(S.sys.races.get('2026-12-10|豊橋|1')?.frozen);assert.ok(S.sys.races.get('2026-12-10|松山|2')?.frozen);
});
test('中止：予想した後に中止になったら知らせ、買い目を無効にし、結果は「返還」と記録する（成績に数えない）',async()=>{
  let bad=false;const S=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('/racedetail/')?(bad?OFF:CARD):404),id='2026-12-10|豊橋|1';
  S.f.set({enabled:true,leadFirst:30,leadLast:5,tan:false});S.at('2026-12-10T11:23:00Z');await S.f.tick();await S.f.tick();assert.ok(S.sys.races.get(id)?.frozen);
  bad=true;S.at('2026-12-10T11:47:30Z');await S.f.tick();await S.f.tick();
  assert.deepEqual(S.f.status().off.races,[id]);
  S.at('2026-12-10T12:03:00Z');await S.f.tick();const r=S.sys.races.get(id);assert.equal(r.result?.kind,'excluded');assert.equal(r.result.reason,'返還・中止等');
  assert.equal(S.sys.screen().stats.live.n,0,'成績に数えない');
});
test('中止：一覧にレースが無く「中止」の文字だけがある日は、全部中止と決めつけず、30分おきに見直す（6.27.0。中止の翌日は、順延の分が遅れて載る）',async()=>{
  let ok=false;const S=setup(url=>url.includes('/kaisai/')?(ok?idx([['matsuyama','75',2]]):'<html><h2>松山競輪</h2><p>2日目 中止</p></html>'):url.includes('pageType=odds')?ODDS:url.includes('/racedetail/')?DAYS:404);S.f.set({enabled:true});await S.f.tick();
  assert.equal(S.f.status().off,null,'中止と決めつけない');assert.match(S.f.status().trouble[0],/まだ一覧に載っていません/);assert.equal(S.f.status().errors.length,0);
  const n=S.seen.length;S.at('2026-12-10T10:10:00Z');await S.f.tick();assert.equal(S.seen.length,n,'10分後はまだ見ない');
  ok=true;S.at('2026-12-10T10:31:00Z');await S.f.tick();assert.equal(S.f.status().today.races,2,'30分後に見直して、載っていれば予想に入る');assert.deepEqual(S.f.status().trouble,[]);
});

test('順延明け（6.28.1）：番号に入っている「順延の回数」を読み、今日のレースとして予想に入れる',async()=>{
  const K=await import('../core/kdreams.mjs'),d=c=>{const x=K.decode(c);return x&&[x.venue,x.date,x.dayNo,x.late,x.round]};
  assert.deepEqual(d('2320261225010101'),['取手','2026-12-26',1,1,1]);assert.deepEqual(d('4720261224010212'),['松阪','2026-12-26',1,2,12]);
  assert.deepEqual(d('2620261224030001'),['西武園','2026-12-26',3,0,1]);assert.deepEqual(d('8520261226010007'),['佐世保','2026-12-26',1,0,7]);assert.deepEqual(d('23202612250101'),['取手','2026-12-26',1,1,null]);
  assert.equal(d('2320261225010113'),null);assert.equal(d('2320261225010100'),null);
  const link=(slug,code)=>`<a href="https://keirin.kdreams.jp/${slug}/racedetail/${code}/">1R</a>`,I=K.parseIndex(link('kishiwada','5620261223010001')+link('toride','2320261225010101')+link('toride','2320261225010102')+link('matsusaka','4720261224010201')+link('seibuen','2620261224030001'),'2026-12-26');
  assert.deepEqual(I.races.map(r=>r.id),['2026-12-26|取手|1','2026-12-26|取手|2','2026-12-26|松阪|1','2026-12-26|西武園|1'].sort((a,b)=>I.races.findIndex(r=>r.id===a)-I.races.findIndex(r=>r.id===b)));assert.equal(I.races.length,4,'終わった日（12/23の岸和田）は入れない');
  // 取り込みまで通す
  const late=CARD.replaceAll('racedetail/45','racedetail/45'),S=setup(url=>url.includes('/kaisai/')?link('toyohashi','4520261209010101'):url.includes('pageType=odds')?ODDS:url.includes('/racedetail/')?late:404);
  S.f.set({enabled:true,leadFirst:60,leadLast:5,tan:false});S.at('2026-12-10T11:00:00Z');for(let i=0;i<3;i++)await S.f.tick();
  assert.deepEqual(S.f.status().errors.filter(e=>e.top),[]);assert.ok(S.sys.races.get('2026-12-10|豊橋|1')?.frozen,'順延明けのレースを予想する');assert.ok(S.seen.some(u=>String(u.url||u).includes('4520261209010101')));
});
test('7.1.4：着順と払戻が不一致の結果は保留し、正規の再取得で一度だけ照合する',async()=>{
 let res=RES.replace('<dt>1=2=4</dt>','<dt>1=2=5</dt>');
 const S=setup(url=>url.includes('/kaisai/')?IDX:url.includes('pageType=odds')?ODDS:url.includes('SHOW_RESULT')?res:url.includes('/racedetail/')?CARD:404);
 S.f.set({enabled:true,leadFirst:30,leadLast:5});await S.f.tick();S.at('2026-12-10T11:23:00Z');await S.f.tick();
 S.at('2026-12-10T12:03:00Z');await S.f.tick();const id='2026-12-10|豊橋|1',x=S.f._state().races[id];assert.ok(!S.sys.races.get(id).result);assert.ok(x.resultError&&x.resultNext);assert.ok(!x.resultAt);
 res=RES;S.at('2026-12-10T12:20:00Z');await S.f.tick();assert.equal(S.sys.races.get(id).result?.k,'1-2-4');
 const n=S.sys.state.events.length;S.at('2026-12-10T12:30:00Z');await S.f.tick();assert.equal(S.sys.state.events.length,n);assert.equal(S.sys.integrity.ok,true);
});
test('7.1.5：開催一覧の一時障害でも既知レースの結果を照合する',async()=>{
 let outage=false;
 const S=setup(url=>url.includes('/kaisai/')?(outage?500:IDX):url.includes('pageType=odds')?ODDS:url.includes('SHOW_RESULT')?RES:url.includes('/racedetail/')?CARD:404);
 S.f.set({enabled:true,leadFirst:30,leadLast:5,tan:false});await S.f.tick();S.at('2026-12-10T11:23:00Z');await S.f.tick();
 outage=true;S.f._state().indexAt={};S.at('2026-12-10T12:03:00Z');await S.f.tick();assert.equal(S.sys.races.get('2026-12-10|豊橋|1').result?.k,'1-2-4');
 assert.ok(S.f._state().indexFail);assert.equal(S.sys.integrity.ok,true);
});
