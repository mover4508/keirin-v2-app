// 自動取得（6.9.0）：Kドリームスのページの読み取りと、予想・照合へのつなぎ
import './mae-hou.mjs';
import test from './mae.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseIndex,parseCard,parseLineup,parseOdds,parseResult,sourceText,decode,cardURL,oddsURL,resultURL,parseTan,closingOdds} from '../core/kdreams.mjs';
import {decide,withPolicyDefaults} from '../core/policy.mjs';
import {tanSection,trioSection,tanGridPage,tanProb} from './odds.mjs';
import {parse,rows,cells,textOf,byClass} from '../core/html.mjs';
import {readCard} from '../core/card.mjs';
import {extrasOf} from '../core/extras.mjs';
import {System,emptyState,lacksOf} from '../core/system.mjs';
System.guard=true; // 出来事の中身を書き換えようとしたら止まるようにする（6.20.0）

const F=n=>fs.readFileSync(new URL('./fixtures/'+n,import.meta.url),'utf8');
const IDX=F('kdreams-index-2026-12-10.html'),CARD=F('kdreams-card-toyohashi1.html'),ODDS=F('kdreams-odds-toyohashi1.html'),RES=F('kdreams-result-toyohashi1.html');

test('HTMLの読み取り：閉じ忘れ・入れ子の表・文字参照・script を正しく扱う',()=>{
  const root=parse('<table class="a b"><tr><td>1<td>2&amp;3<tr><td><table><tr><td>内</td></tr></table></td></table><script>var s="<td>x</td>"</script><p>あ<br>い');
  const t=byClass(root,'a','table')[0];
  assert.equal(rows(t).length,2,'入れ子の表の行は数えない');
  assert.deepEqual(cells(rows(t)[0]).map(textOf),['1','2&3']);
  assert.equal(textOf(root).includes('x'),false,'script の中は文字にしない');
  assert.match(textOf(root),/あ い/);
});
test('レースの番号：開催初日＋何日目からレースの日を出す',()=>{
  assert.deepEqual(decode('4520261209020001'),{jcd:'45',venue:'豊橋',start:'2026-12-09',dayNo:2,late:0,round:1,date:'2026-12-10'});
  assert.equal(decode('4520261309020001'),null);assert.notEqual(decode('45202612090200'),null);
  assert.equal(decode('45202612090200').round,null);
});
test('開催一覧：その日のレースだけ（前日のレースは読まない）。レースの無い開催は開催ページから探す',()=>{
  const I=parseIndex(IDX,'2026-12-10');
  assert.equal(I.races.length,7);assert.deepEqual(I.races.map(r=>r.round),[1,2,3,4,5,6,7]);
  assert.equal(I.races[0].id,'2026-12-10|豊橋|1');assert.equal(I.races[0].slug,'toyohashi');
  assert.equal(cardURL(I.races[0]),'https://keirin.kdreams.jp/toyohashi/racedetail/4520261209020001/');
  assert.match(oddsURL(I.races[0]),/\?pageType=odds&kakeshikiType=3renhuku$/);assert.match(resultURL(I.races[0]),/SHOW_RESULT$/);
  assert.deepEqual(I.meetings.map(m=>[m.venue,m.slug,m.date]),[['小倉','kokura','2026-12-10']]);
});
test('出走表：選手・級班・成績・印・並び予想・締切・グレード・何日目',()=>{
  const ref=parseIndex(IDX,'2026-12-10').races[0],c=parseCard(CARD,ref);
  assert.equal(c.venue,'豊橋');assert.equal(c.round,1);assert.equal(c.date,'2026-12-10');
  assert.equal(c.grade,'FII','ナビのG3ではなく、この開催のF2');assert.equal(c.dayLabel,'2日目');assert.equal(c.div,'ガールズ');
  assert.equal(c.close,'2026-12-10T20:52:00+09:00');
  assert.equal(c.riders.length,7);
  assert.deepEqual([c.riders[0].name,c.riders[0].mark,c.riders[0].cls,c.riders[0].score,c.riders[0].win,c.riders[0].pref,c.riders[0].age,c.riders[0].term],['大浦彩瑛','◎','L1',56.22,51.8,'神奈川',31,126]);
  assert.deepEqual(c.groups,[[3],[2],[4],[6],[1],[5],[7]]);
});
test('出走表：列がずれて着数と率が合わなければ止める（推定で埋めない）',()=>{
  const bad=CARD.replace('<td>51.8%</td>','<td>12.0%</td>');
  assert.throws(()=>parseCard(bad,parseIndex(IDX,'2026-12-10').races[0]),/1番車の成績の列/);
  const wrongDay=CARD.replace('2026年12月10日 レース詳細','2026年12月11日 レース詳細');
  assert.throws(()=>parseCard(wrongDay,parseIndex(IDX,'2026-12-10').races[0]),/開催日/);
});
test('出走表：欠車は外し、並び予想からも外れていれば受け付ける',()=>{
  const s=CARD.replace('<tr class="n7">','<tr class="n7 absence">').replace(/(<span class="icon_p space"><\/span>)?<span class="icon_p"><span class="num n7">7<\/span><span>自在<\/span><\/span>/,'');
  const c=parseCard(s,parseIndex(IDX,'2026-12-10').races[0]);
  assert.deepEqual(c.scratched,[{n:7,name:'佐藤水菜'}]);assert.deepEqual(c.groups,[[3],[2],[4],[6],[1],[5]]);
});
test('オッズ：人気順と高配当順の表を合わせて全35組・票数・時刻。発売前は空',()=>{
  const o=parseOdds(ODDS,[1,2,3,4,5,6,7]);
  assert.equal(o.odds.length,35);assert.deepEqual(o.missing,[]);assert.equal(o.votes,5678);assert.equal(o.at,'2026-12-10T20:40:00+09:00');
  const part=parseOdds(ODDS.replace(/<div class="oddshigh">[\s\S]*?<\/div>/,''),[1,2,3,4,5,6,7]);
  assert.equal(part.odds.length,20);assert.equal(part.missing.length,15);
  const none=parseOdds('<html><div class="odds_header"><div class="status">3連複 発売前</div></div><p>表示するデータがありません</p></html>',[1,2,3,4,5,6,7]);
  assert.equal(none.odds.length,0);
  assert.throws(()=>parseOdds(ODDS.replace('<!-- 3連複 End -->','<table><tr><td>1</td><td>1=2=3</td><td>99.9</td></tr></table><!-- 3連複 End -->'),[1,2,3,4,5,6,7]),/表によって違います/);
  // 3連複の欄の外の表（ほかの賭式など）は読まない（6.10.1）
  assert.equal(parseOdds(ODDS+'<table><tr><td>1</td><td>1=2=3</td><td>99.9</td></tr></table>',[1,2,3,4,5,6,7]).odds.find(x=>x.k==='1-2-3').odds,13.2);
});
test('結果：着順と3連複の払戻。払戻がまだなら待ち',()=>{
  const r=parseResult(RES);
  assert.equal(r.state,'確定');assert.deepEqual(r.trio,[{k:'1-2-4',pay:300}]);assert.deepEqual(r.finish.slice(0,3).map(f=>f.rank+':'+f.n),['1:1','2:2','3:4']);assert.deepEqual([r.finish[0].ag,r.finish[1].km,r.finish[2].sa],['12.1','マーク','1車身'],'着差・上がり・決まり手（6.31.0）');
  assert.deepEqual(r.weather,{sky:'雨',wind:0.2});
  assert.equal(parseResult(CARD).state,'待ち');
  assert.equal(parseResult(RES.replace(/<table class="refund_table">[\s\S]*<\/table>/,'')).state,'待ち','着順だけで払戻がまだ');
  assert.equal(parseResult(RES.replace('<dl><dt>1=2=4</dt><dd>300円(2)</dd></dl>','<span>集計中</span>')).state,'待ち','未確定の払戻欄は対象外にしない');
  const dh=parseResult(RES.replace('<dl><dt>1=2=4</dt><dd>300円(2)</dd></dl>','<dl><dt>1=2=4</dt><dd>300円(2)</dd></dl><dl><dt>1=2=3</dt><dd>410円(3)</dd></dl>'));
  assert.deepEqual(dh.trio.map(x=>x.k),['1-2-4','1-2-3']);
});
test('元のページの文字：貼り付けと同じ読み取り（readCard・票数・何日目）がそのまま使える',()=>{
  const ref=parseIndex(IDX,'2026-12-10').races[0],c=parseCard(CARD,ref),o=parseOdds(ODDS,c.riders.map(r=>r.n)),t=sourceText(c,o,cardURL(ref));
  const rc=readCard(t.card);
  assert.equal(rc.riders.length,7);assert.deepEqual(rc.groups,[[3],[2],[4],[6],[1],[5],[7]]);
  assert.deepEqual([rc.riders[0].mark,rc.riders[0].style,rc.riders[0].gear,rc.riders[0].score,rc.riders[0].nige,rc.riders[0].S,rc.riders[0].B],[5,'逃',3.79,56.22,3,5,9]);
  assert.deepEqual(extrasOf({sourcePages:t}),{votes:5678,day:'2日目'});
});
test('自動取得で予想→予想し直し→照合（記録の形は貼り付けと同じ。締切後は受け付けない）',async()=>{
  let clock='2026-12-10T11:20:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const ref=parseIndex(IDX,'2026-12-10').races[0],c=parseCard(CARD,ref),o=parseOdds(ODDS,c.riders.map(r=>r.n));
  const a=await sys.autoRace(c,o,{url:cardURL(ref),code:ref.code});
  assert.equal(a.state,'予想');
  const race=sys.races.get('2026-12-10|豊橋|1');
  assert.equal(race.close,'2026-12-10T20:52:00+09:00');assert.equal(race.grade,'FII');assert.equal(race.div,'ガールズ');assert.equal(race.odds.length,35);
  assert.equal(race.fetched.site,'楽天Kドリームス');assert.ok(race.frozen);assert.equal(race.riders.length,7);
  assert.equal(race.riders[0].style,'逃','出走表の細かい項目も入る');
  assert.equal((await sys.autoRace(c,o,{})).state,'記録済み','オッズが同じなら記録しない');
  clock='2026-12-10T11:46:00Z';
  const o2={...o,odds:o.odds.map(x=>x.k==='1-2-3'?{...x,odds:9.9}:x)};
  assert.equal((await sys.autoRace(c,o2,{})).state,'更新');
  clock='2026-12-10T11:53:00Z';
  assert.equal((await sys.autoRace(c,o2,{})).state,'締切後');
  {const v=sys.summary().pending.find(x=>x.id===race.id);assert.equal(v.fetched,true);assert.ok(!v.repasteNow,'自動取得のレースに貼り直しどきは出さない（6.12.2）')}
  clock='2026-12-10T12:30:00Z';
  assert.ok(!sys.summary().pdca.actions.some(a=>/結果表を貼る/.test(a.text)),'自動取得が結果を取りに行っている間は、結果表を貼るよう勧めない（6.12.2）');
  clock='2026-12-10T11:53:00Z';
  assert.equal(sys.autoResult(race.id,{state:'待ち'}).state,'待ち');
  clock='2026-12-10T12:10:00Z';
  const r=sys.autoResult(race.id,parseResult(RES));
  assert.equal(r.state,'照合');
  const done=sys.races.get(race.id);assert.equal(done.result.k,'1-2-4');assert.equal(done.result.pay,300);assert.equal(done.result.kind,'normal');assert.equal(done.result.source,'楽天Kドリームス');
  assert.equal(sys.autoResult(race.id,parseResult(RES)).state,'照合済み');
  assert.equal(sys.verify().ok,true);
});
test('自動取得の照合：着順と払戻が合わなければ保留。同着は同着として記録',async()=>{
  let clock='2026-12-10T11:20:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const ref=parseIndex(IDX,'2026-12-10').races[0],c=parseCard(CARD,ref),o=parseOdds(ODDS,c.riders.map(r=>r.n));
  await sys.autoRace(c,o,{});clock='2026-12-10T12:10:00Z';
  const bad=parseResult(RES.replace('<dt>1=2=4</dt>','<dt>1=2=5</dt>'));
  assert.throws(()=>sys.autoResult('2026-12-10|豊橋|1',bad),/合わない/);
  const dh=parseResult(RES.replace('<tr><td>3</td><td class="num"><span>4</span>','<tr><td>2</td><td class="num"><span>4</span>').replace('<dl><dt>1=2=4</dt><dd>300円(2)</dd></dl>','<dl><dt>1=2=4</dt><dd>300円(2)</dd></dl>'));
  // 2着同着で3着内がちょうど3車・払戻1つ → ふつうの的中と同じ
  const r=sys.autoResult('2026-12-10|豊橋|1',dh);assert.equal(r.state,'照合');assert.equal(sys.races.get('2026-12-10|豊橋|1').result.kind,'normal');
});
// ── 6.9.1
import {fetchedBase} from '../core/system.mjs';
import {canonVenue} from '../core/venues.mjs';
test('照らし合わせ：貼り付けと自動取得の両方があるレースは、出走表の値を比べて記録する',async()=>{
  let clock='2026-12-10T11:20:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const ref=parseIndex(IDX,'2026-12-10').races[0],c=parseCard(CARD,ref),o=parseOdds(ODDS,c.riders.map(r=>r.n));
  await sys.autoRace(c,o,{url:cardURL(ref),code:ref.code});
  clock='2026-12-10T11:40:00Z';
  // 貼り付け（チャリロト）のつもりで、3番車の競走得点だけ違う出走表
  const c2={...c,riders:c.riders.map(r=>r.n===3?{...r,score:53.4}:r)},o2={...o,odds:o.odds.map(x=>x.k==='1-2-3'?{...x,odds:11.1}:x)};
  const out=await sys.fromBase(fetchedBase(c2,o2,{},clock),sys.races.get(ref.id),clock,{});
  assert.equal(out.state,'更新');assert.equal(out.cross.same,false);assert.deepEqual(out.cross.diffs,['3番車の競走得点 53.1／53.4']);
  const C=sys.crossChecks();assert.equal(C.n,1);assert.equal(C.same,0);
  assert.equal(sys.summary().crossChecks.n,1);
  // 同じ値なら一致
  const sys2=new System(emptyState('2026-12-10T11:20:00Z'),{now:()=>'2026-12-10T11:20:00Z'});await sys2.autoRace(c,o,{});
  const out2=await sys2.fromBase(fetchedBase(c,o2,{},'2026-12-10T11:20:00Z'),sys2.races.get(ref.id),'2026-12-10T11:20:00Z',{});
  assert.equal(out2.cross.same,true);
  // 自動取得どうしでは比べない
  const sys3=new System(emptyState('2026-12-10T11:20:00Z'),{now:()=>'2026-12-10T11:20:00Z'});await sys3.autoRace(c,o,{});
  const out3=await sys3.autoRace(c,o2,{});assert.equal(out3.state,'更新');assert.equal(out3.cross,null);
});
test('取り込み方ごとの成績・競輪場の名前のそろえ',async()=>{
  assert.equal(canonVenue('伊東温泉'),'伊東');assert.equal(canonVenue('豊橋'),'豊橋');
  let clock='2026-12-10T11:20:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const ref=parseIndex(IDX,'2026-12-10').races[0],c=parseCard(CARD,ref),o=parseOdds(ODDS,c.riders.map(r=>r.n));
  await sys.autoRace(c,o,{});clock='2026-12-10T12:10:00Z';sys.autoResult(ref.id,parseResult(RES));
  const B=sys.bySource(),v=sys.view(sys.races.get(ref.id));
  if(v.tickets.length)assert.deepEqual(B.map(x=>[x.src,x.n]),[['自動取得',1]]);else assert.equal(B.length,0);
});
// ── 6.10.1 スマホ向けのページ（実物で確かめた作り）：タブごとの表を車番でまとめる。3連複は行列の表
test('スマホ向けの出走表：タブごとの表（基本情報・予想/ギヤ比・連対率・着度数・今場所/前場所成績）を車番でまとめる',()=>{
  const S=F('kdreams-sp-card.html'),c=parseCard(S,{code:'8520261218030009',slug:'sasebo'});
  assert.equal(c.venue,'佐世保');assert.equal(c.date,'2026-12-20');assert.equal(c.round,9);
  assert.equal(c.grade,'FII');assert.equal(c.dayLabel,'最終日','「最終日 (12月20日)」の並びから');assert.equal(c.close,'2026-12-20T23:25:00+09:00');assert.equal(c.div,'男子');
  assert.equal(c.riders.length,7,'7番車（枠番の欄が無い行）も読む');
  const r1=c.riders[0];assert.deepEqual([r1.name,r1.cls,r1.style,r1.gear,r1.score,r1.S,r1.B,r1.nige,r1.sashi,r1.marker,r1.c1,r1.c4,r1.win,r1.top3,r1.pref,r1.age,r1.term],
    ['山田一郎','A1','追',3.93,91.74,3,0,0,6,5,4,14,14.8,48.1,'千葉',45,88]);
  assert.deepEqual(r1.recent,[4,1,6,4],'今場所・前場所の着順');assert.equal(c.riders[1].mark,'◎');
  assert.equal(c.groups,null,'並び予想が無いときは無し');
  const rc=readCard(sourceText(c,{odds:[],votes:null},'').card);assert.equal(rc.riders.length,7);assert.deepEqual(rc.riders[0].recent,[4,1,6,4],'直近の着順も readCard に渡る');
  const o=parseOdds(S,[1,2,3,4,5,6,7]);
  assert.equal(o.odds.length,35);assert.deepEqual(o.missing,[]);assert.equal(o.votes,2345,'3連複の票数（3連単ではない）');assert.equal(o.at,'2026-12-20T22:55:00+09:00');
  assert.equal(o.odds.find(x=>x.k==='1-2-3').odds,+(1.3+((1*7+2*3+3)%37)*2.1).toFixed(1));
});
// ── 6.12.3 ギヤを替えた選手：1つの欄に「前のギヤ・替えた後」が入る（12/21川崎1Rの5番車で読めず、見送りになった）。替えた後を使う
test('ギヤを替えた選手：前のギヤと替えた後が1つの欄にあっても読み、替えた後を使う（6.12.3）',()=>{
  const S=F('kdreams-sp-card.html').replace('<td>3.93</td>','<td><span class="before">3.93</span><br><span class="after">4.00</span></td>');
  const c=parseCard(S,{code:'8520261218030009',slug:'sasebo'});
  assert.equal(c.riders.length,7);assert.equal(c.riders[0].gear,4,'替えた後のギヤ');assert.equal(c.riders[1].gear,3.92,'ほかの選手はそのまま');
});
// ── 6.10.3 結果：スマホ向けのページ（結果・払戻金の欄）。今場所成績の「着順」と取り違えない。払戻は文字の並びでも読む。同着
test('結果：結果・払戻金の欄から着順と3連複の払戻（同着は2組）。今場所成績の表は使わない',()=>{
  const past='<table class="none"><tr><th>車<br>番</th><th>選手名</th><th>今場所成績<br>日付/種目/着順/上り</th></tr><tr class="n1"><td class="num"><span>1</span></td><td class="rider">山田</td><td>12/18 予選 4着</td></tr></table>';
  const sp=`<html><body>${past}<div class="yosou-odds-result_contents none" id="JS_CONTENTS_RESULT">
   <p>天候 雨 風速 1.0m</p>
   <table class="result"><tr><th>着</th><th>車番</th><th>選手名</th><th>着差</th></tr>
   <tr><td>1</td><td class="num"><span>1</span></td><td>藤岡</td><td></td></tr><tr><td>2</td><td class="num"><span>5</span></td><td>石田</td><td>1/4車輪</td></tr>
   <tr><td>3</td><td class="num"><span>2</span></td><td>齊藤</td><td>2車身</td></tr><tr><td>3</td><td class="num"><span>6</span></td><td>齋藤</td><td>2車身</td></tr>
   <tr><td>5</td><td class="num"><span>3</span></td><td>吉田</td><td></td></tr></table>
   <div class="payout"><p>2枠複 【未発売】</p><p>3連複</p><ul><li>1=2=5 110円 (1)</li><li>1=5=6 260円 (3)</li></ul><p>3連単</p><ul><li>1-5-2 350円 (2)</li></ul><p>2車複 1=5 130円 (1)</p></div></div></body></html>`;
  const r=parseResult(sp);
  assert.equal(r.state,'確定');assert.deepEqual(r.trio,[{k:'1-2-5',pay:110},{k:'1-5-6',pay:260}]);
  assert.deepEqual(r.finish.map(f=>f.rank+':'+f.n),['1:1','2:5','3:2','3:6','5:3'],'今場所成績の表ではなく結果の表');
  // 払戻だけ（着順の表の作りが違う）でも確定。払戻がまだなら待ち
  assert.equal(parseResult('<div id="JS_CONTENTS_RESULT"><p>3連複 2=5=7 1,560円 (6)</p></div>').trio[0].pay,1560);
  assert.equal(parseResult('<div id="JS_CONTENTS_RESULT"><p>結果はまだありません</p></div><ul><li>3連複</li><li>2車複</li></ul>').state,'待ち','賭式の切り替えの見出しは払戻ではない');
  // 結果の欄が無いページでも、前走の表（開催日・着順）を結果と取り違えない
  const prev='<table class="none"><tr><th>枠番</th><th>車番</th><th>選手名</th><th>開催日 レース</th><th>着順</th></tr><tr class="n1"><td>1</td><td class="num"><span>1</span></td><td class="rider">山田</td><td>12/19 5R</td><td>4</td></tr><tr class="n2"><td>2</td><td class="num"><span>2</span></td><td class="rider">鈴木</td><td>12/19 5R</td><td>1</td></tr><tr class="n3"><td>3</td><td class="num"><span>3</span></td><td class="rider">佐藤</td><td>12/19 5R</td><td>2</td></tr></table>';
  assert.equal(parseResult('<html>'+prev+'</html>').finish.length,0);
});
test('自動取得の照合：同着（3連複が2組）は同着として記録。着順が読めなくても払戻の組で照合',async()=>{
  let clock='2026-12-10T11:20:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const ref=parseIndex(IDX,'2026-12-10').races[0],c=parseCard(CARD,ref),o=parseOdds(ODDS,c.riders.map(r=>r.n));
  await sys.autoRace(c,o,{});clock='2026-12-10T12:10:00Z';
  const r=sys.autoResult(ref.id,{state:'確定',finish:[],trio:[{k:'1-2-4',pay:300}],trioState:'paid',cancelled:false,weather:null});
  assert.equal(r.state,'照合');assert.equal(sys.races.get(ref.id).result.k,'1-2-4');
  const sys2=new System(emptyState('2026-12-10T11:20:00Z'),{now:()=>'2026-12-10T11:20:00Z'});await sys2.autoRace(c,o,{});
  const sys2b=new System(structuredClone(sys2.state),{now:()=>'2026-12-10T12:10:00Z'});
  const d=sys2b.autoResult(ref.id,{state:'確定',finish:[{rank:'1',n:1},{rank:'2',n:2},{rank:'3',n:4},{rank:'3',n:3}],trio:[{k:'1-2-4',pay:300},{k:'1-2-3',pay:410}],trioState:'paid',cancelled:false});
  const res=sys2b.races.get(ref.id).result;assert.equal(res.kind,'deadheat');assert.deepEqual(res.wins.map(w=>w.k),['1-2-4','1-2-3']);
});
// ── 6.10.4 KEIRIN.JPの結果表：着順がまだ空欄で、1着同着（3連単の払戻が2つ・金額に「,」）。3連複の払戻は1つ → ふつうの結果として照合
test('結果表の貼り付け：着順が空欄で1着同着（3連単が2つ）でも、3連複の払戻が1つなら照合する（12/20 豊橋1R）',async()=>{
  let clock='2026-12-20T01:30:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const card=CARD.replace('2026年12月10日 レース詳細','2026年12月20日 レース詳細').replace('12/10（水） 2日目','12/20（日） 2日目').replace('投票締切 20:52','投票締切 11:02')
    .replace('大浦 彩瑛','鮒田 一郎').replace('松井 優佳','根本 二郎').replace('山口 真未','林 三郎').replace('普久原 唯','竹内 四郎').replace('高木 佑真','菅田 五郎').replace('田中 月菜','利川 六郎').replace('佐藤 水菜','樋口 七郎');
  const ref={code:'4520261219020001',slug:'toyohashi'},c=parseCard(card,ref);
  const o=parseOdds(ODDS,c.riders.map(r=>r.n));await sys.autoRace(c,o,{});
  assert.equal(sys.races.get('2026-12-20|豊橋|1').close,'2026-12-20T11:02:00+09:00');
  clock='2026-12-20T02:15:00Z';
  const page=F('toyohashi1-2026-12-20-result-noranks-deadheat1st.txt');
  const out=await sys.paste(page),it=out.items[0];
  assert.equal(it.state,'照合',it.error);
  const res=sys.races.get('2026-12-20|豊橋|1').result;assert.equal(res.kind,'normal');assert.equal(res.k,'2-3-6');assert.equal(res.pay,2530);
  // 3連単の組が3連複と違う3車なら、照合しない
  let c2='2026-12-20T01:30:00Z';const sys2=new System(emptyState(c2),{now:()=>c2});await sys2.autoRace(c,o,{});c2='2026-12-20T02:15:00Z';
  await assert.rejects(()=>sys2.paste(page.replace('6-2-3\t18,250円','6-2-4\t18,250円')),/着順が空欄/);
  assert.equal(sys2.races.get('2026-12-20|豊橋|1').result,undefined);
});
// ── 6.15.0 並び予想（スマホ向けのページ）：div.one_line_info の中の車番と空き。12/20〜22の自動取得は、この形を読めず並びがすべて抜けていた
const ONE=(g,extra='')=>'<dl class="racecard_footer-contents"> <dt>並び予想</dt> <dd> <div class="one_line_info cf"> <span class="arrow">←</span> '+g.map(x=>x.map(n=>'<span class="num n'+n+'">'+n+'</span>').join(' ')).join(' <span class="space"></span> ')+' <span class="space"></span> <span class="space"></span>'+extra+' </div> </dd> </dl>';
const NOLINE='<dl class="racecard_footer-contents"><dt>並び予想</dt><dd>一行並び予想がありません。</dd></dl>';
test('並び予想（6.15.0）：スマホ向けのページの一行並び予想を読む。発表前・車番が合わない・欄が無いときは理由を分ける（推定で埋めない）',()=>{
  const S=F('kdreams-sp-card.html'),ref={code:'8520261218030009',slug:'sasebo'};assert.ok(S.includes(NOLINE));
  const c=parseCard(S.replace(NOLINE,ONE([[4,6,2,3],[7],[1],[5]])),ref);
  assert.deepEqual(c.groups,[[4,6,2,3],[7],[1],[5]]);assert.equal(c.lineup,'あり');
  const rc=readCard(sourceText(c,{odds:[],votes:null},'').card);assert.deepEqual(rc.groups,[[4,6,2,3],[7],[1],[5]],'予想に使う出走表の読み取りにも並びが渡る');
  assert.deepEqual(rc.riders.map(r=>[r.n,r.line,r.lineSize,r.linePos]),[[1,3,1,0],[2,1,4,3],[3,1,4,4],[4,1,4,1],[5,4,1,0],[6,1,4,2],[7,2,1,0]]);
  assert.equal(parseCard(S,ref).lineup,'未発表');
  assert.equal(parseCard(S.replace(NOLINE,ONE([[4,6,2],[7],[1],[5]])),ref).lineup,'不一致','1人足りない並びは使わない');
  assert.equal(parseCard(S.replace(NOLINE,''),ref).lineup,'欄なし');
  assert.deepEqual(parseLineup('<html>'+ONE([[4,6,2,3],[7],[1],[5]])+'</html>',[1,2,3,4,5,6]).groups,[[4,6,2,3],[1],[5]],'欠車の選手は並びから外す');
});
test('並びの補い（6.15.0）：後から並び・着順を足す。買い目・払戻・収支は変えない。合わないものは足さない。復元の足し合わせでも残る',async()=>{
  let clock='2026-12-10T11:20:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const ref=parseIndex(IDX,'2026-12-10').races[0],id=ref.id,bare=CARD.replace(/<dl class="racecard_footer-contents"><dt>並び予想[\s\S]*?<\/dl>/,NOLINE),c=parseCard(bare,ref);
  assert.equal(c.groups,null);await sys.autoRace(c,parseOdds(ODDS,[1,2,3,4,5,6,7]),{code:ref.code,url:cardURL(ref)});
  clock='2026-12-10T12:10:00Z';const R=parseResult(RES);sys.autoResult(id,{...R,finish:[],weather:null});
  const r=()=>sys.races.get(id),tk=JSON.stringify(r().frozen.tickets);assert.deepEqual(lacksOf(r()),['並び','着順','締切後のオッズ']);assert.equal(sys.view(r()).lines,null);
  const G=[[3,2],[4],[6],[1,5],[7]];
  assert.equal(sys.autoFill([{id,groups:[[3,2],[4],[6],[1]],finish:[]}])[0].why,'並びの車番が合わない');
  assert.equal(sys.autoFill([{id,finish:R.finish,trio:[{k:'1-2-4',pay:310}]}])[0].why,'払戻が記録と違う');
  assert.equal(sys.autoFill([{id,finish:R.finish.map(f=>({...f,n:({1:7,7:1})[f.n]||f.n})),trio:R.trio}])[0].why,'着順の上位3車と払戻の組が合わない');
  assert.equal(sys.state.events.filter(e=>e.type==='fill').length,0,'合わないものは記録しない');
  const out=sys.autoFill([{id,groups:G,finish:R.finish,weather:R.weather,trio:R.trio}]);
  assert.deepEqual(out[0].added,['並び','着順']);assert.deepEqual(lacksOf(r()),['締切後のオッズ']);
  assert.deepEqual(r().riders.map(x=>[x.line,x.lineSize,x.linePos]),[[4,2,1],[1,2,2],[1,2,1],[2,1,0],[4,2,2],[3,1,0],[5,1,0]]);
  assert.equal(r().result.finish.length,7);assert.deepEqual(r().result.observedWeather,{sky:'雨',wind:.2});assert.equal(r().result.pay,300);assert.equal(JSON.stringify(r().frozen.tickets),tk,'買い目は変えない');
  assert.deepEqual(sys.view(r()).lines,G);assert.ok(sys.verify().ok);
  assert.deepEqual(sys.autoFill([{id,groups:[[1,2,3,4,5,6,7]],finish:R.finish}])[0].added,[],'すでにある値は上書きしない');
  // 締切後のオッズ（6.17.0）：記録した払戻と合うときだけ足す。3連単と3連複の比べに使う
  const cars=[1,2,3,4,5,6,7],str={1:6,2:5,3:4,4:3,5:2.5,6:1.5,7:1},pg=o=>closingOdds('<html><body>'+trioSection(cars,k=>k==='1-2-4'?o:20)+tanSection(str)+'</body></html>',cars);
  assert.deepEqual(sys.autoFill([{id,closing:pg(9.9)}])[0].added,[],'払戻（300円）と合わないオッズは足さない');
  assert.deepEqual(sys.autoFill([{id,closing:pg(3)}])[0].added,['締切後のオッズ']);assert.deepEqual(lacksOf(r()),[]);assert.equal(r().result.closing.odds['1-2-4'],3);assert.equal(r().result.pay,300);
  // 比べの向き：プラスは「来た組を、3連単の方が高く見ていた」（6.21.0。前は向きが逆で、画面の文が入れ替わっていた）
  const T=sys.tanCheck(),C=r().result.closing,ks=Object.keys(C.odds),sum=f=>ks.reduce((a,k)=>a+f(k),0),fk=1/C.odds['1-2-4']/sum(k=>1/C.odds[k]),tk3=C.p['1-2-4']/sum(k=>C.p[k]);
  assert.equal(T.n,1);assert.ok(Math.abs(T.mean-Math.log(tk3/fk))<1e-3,T.mean+' '+Math.log(tk3/fk));assert.equal(T.mean>0,tk3>fk);
  // 書き出して戻しても同じ。補いの前の控えに今の記録を足し合わせても残る
  const ex=JSON.parse(JSON.stringify(sys.exportJSON())),back=System.restore(ex,{now:()=>clock});assert.deepEqual(back.races.get(id).groups,G);
  const before={...ex,events:ex.events.filter(e=>e.type!=='fill')},other=await (async()=>{const x=System.restore(before,{now:()=>clock});return x})();
  const m=System.merge({...before,events:[...before.events]},{events:ex.events,drafts:{},loop:ex.loop},{now:()=>clock}).sys;assert.deepEqual(m.races.get(id).groups,G);assert.equal(m.races.get(id).result.closing.odds['1-2-4'],3);assert.ok(other);
});
test('並びの引き継ぎ（6.15.0）：貼り付けにある並びを、並びの無い自動取得で消さない。並びが後から出たら、オッズが同じでも予想し直す',async()=>{
  let clock='2026-12-10T10:00:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const ref=parseIndex(IDX,'2026-12-10').races[0],id=ref.id,bare=parseCard(CARD.replace(/<dl class="racecard_footer-contents"><dt>並び予想[\s\S]*?<\/dl>/,NOLINE),ref),full=parseCard(CARD,ref),o=parseOdds(ODDS,[1,2,3,4,5,6,7]);
  assert.equal((await sys.autoRace(bare,o,{})).state,'予想');assert.equal(sys.races.get(id).groups.length,0);
  clock='2026-12-10T10:20:00Z';assert.equal((await sys.autoRace(bare,o,{})).state,'記録済み','並びもオッズも同じなら予想し直さない');
  assert.equal((await sys.autoRace(full,o,{})).state,'更新','並びが後から出たら予想し直す');assert.equal(sys.races.get(id).groups.length,7);
  clock='2026-12-10T10:40:00Z';const o2=structuredClone(o);o2.odds[0].odds+=1;
  assert.equal((await sys.autoRace(bare,o2,{})).state,'更新');assert.equal(sys.races.get(id).groups.length,7,'前の並びを引き継ぐ');assert.equal(sys.races.get(id).riders[0].linePos,0);
});
test('入力の見張り（6.15.0）：直近の自動取得で並びが抜け続けたら、自己分析の①必要なものに出す',async()=>{
  let clock='2026-12-10T10:00:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const ref=parseIndex(IDX,'2026-12-10').races[0],bare=parseCard(CARD.replace(/<dl class="racecard_footer-contents"><dt>並び予想[\s\S]*?<\/dl>/,NOLINE),ref),o=parseOdds(ODDS,[1,2,3,4,5,6,7]);
  for(let i=1;i<=6;i++)await sys.autoRace({...bare,round:i},o,{code:ref.code});
  let H=sys.inputHealth();assert.deepEqual(H.ng.filter(x=>x.startsWith('並び')),['並び（ライン）']);
  assert.ok(sys.summary().learning.diag.some(d=>d.cat==='①必要なもの'&&/抜けている項目：.*並び（ライン）（0\/6R）/.test(d.text)));
  assert.deepEqual(sys.exportJSON().自己分析.入力の見張り.抜け,H.ng);
  const full=parseCard(CARD,ref);for(let i=1;i<=6;i++){clock='2026-12-10T10:30:00Z';await sys.autoRace({...full,round:i},o,{code:ref.code})}
  H=sys.inputHealth();assert.ok(!H.ng.includes('並び（ライン）'));
});

// ── 6.17.0 3連単のオッズから、3人の組の来やすさを出す（スマホ向けの実物と同じ作り・パソコン向けの作り）
test('3連単のオッズ：1着ごとの表の全部の着順を足して、組の来やすさ（合計1）にする。そろわなければ使わない（6.17.0）',()=>{
  const s={1:6,2:5,3:4,4:3,5:2.5,6:1.5,7:1},cars=[1,2,3,4,5,6,7],want=k=>{const [a,b,c]=k.split('-').map(Number);return [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]].reduce((x,t)=>x+tanProb(s,...t),0)};
  for(const [name,html] of [['スマホ向け',F('kdreams-sp-card.html').replace(/<div class="odds_contents[^>]*id="JS_ODDSCONTENTS_3rentan"[\s\S]*?<\/div>/,'').replace(/id="JS_ODDSNUMBER_3rentan"/,'id="JS_OLD"').replace('</body>',tanSection(s)+'</body>')],['パソコン向け',tanGridPage(s)]]){
    const t=parseTan(html,cars);assert.ok(t.p,name+'：'+t.why);assert.equal(t.n,210);assert.equal(Object.keys(t.p).length,35);
    for(const [k,v] of Object.entries(t.p))assert.ok(Math.abs(v/want(k)-1)<.05,name+' '+k+' '+v+' '+want(k));
    assert.ok(Math.abs(Object.values(t.p).reduce((a,x)=>a+x,0)-1)<.01);assert.ok(t.sum>1.3&&t.sum<1.4);assert.equal(t.votes,name==='スマホ向け'?200000:269621);
  }
  // 1つでも欠けたら使わない・表が無ければ理由を返す・欠車で6車でも読む
  const miss=parseTan('<html><body>'+tanSection(s,{drop:'3>1>2'})+'</body></html>',cars);assert.equal(miss.p,null);assert.match(miss.why,/209\/210/);
  assert.match(parseTan('<html><body><p>なし</p></body></html>',cars).why,/見つかりません/);
  const six={1:6,2:5,3:4,4:3,6:1.5,7:1};assert.equal(Object.keys(parseTan('<html><body>'+tanSection(six)+'</body></html>',[1,2,3,4,6,7]).p).length,20);
  assert.match(parseTan('<html><body>'+tanSection(s)+'</body></html>',[1,2,3,4,5,6]).why,/車番/,'車番が合わなければ使わない');
  // 9999.9倍（それ以上の印）は、来やすさに数えない
  const far={1:400,2:300,3:200,4:3,5:2,6:.02,7:.01},t=parseTan('<html><body>'+tanSection(far)+'</body></html>',cars);assert.ok(t.p['5-6-7']===0||t.p['5-6-7']<1e-4);
});
test('締切後のオッズ：結果のページから3連複と3連単の両方がそろったときだけ残す（6.17.0）',()=>{
  const s={1:6,2:5,3:4,4:3,5:2.5,6:1.5,7:1},cars=[1,2,3,4,5,6,7],price=k=>k==='1-2-4'?12.4:20;
  const c=closingOdds('<html><body>'+trioSection(cars,price)+tanSection(s)+'</body></html>',cars);assert.equal(Object.keys(c.odds).length,35);assert.equal(c.odds['1-2-4'],12.4);assert.equal(Object.keys(c.p).length,35);assert.equal(c.votes,20000);assert.equal(c.tanVotes,200000);
  assert.equal(closingOdds('<html><body>'+trioSection(cars,price)+'</body></html>',cars),null);assert.equal(closingOdds('<html><body>'+tanSection(s)+'</body></html>',cars),null);
});

test('3連単で割安な組を選ぶ：帯（穴）の中から、来やすさ×オッズの高い順。3連単が無いレースは前と同じ選び方（6.17.0）',async()=>{
  let clock='2026-12-10T10:00:00Z';const sys=new System(emptyState(clock),{now:()=>clock});
  const ref=parseIndex(IDX,'2026-12-10').races[0],id=ref.id,c=parseCard(CARD,ref),o=parseOdds(ODDS,[1,2,3,4,5,6,7]);
  await sys.autoRace(c,o,{});const plain=sys.races.get(id);assert.equal(plain.tan,undefined);assert.equal(plain.frozen.tan,false);assert.equal(sys.view(plain).tan,null);
  // 3連単が読めたら、オッズが同じでも予想し直して記録に残す
  const inv=o.odds.reduce((a,x)=>a+1/x.odds,0),p=Object.fromEntries(o.odds.map(x=>[x.k,1/x.odds/inv])),cheap=o.odds.filter(x=>x.odds>30&&x.odds<60)[2].k;p[cheap]*=2;
  clock='2026-12-10T10:20:00Z';const out=await sys.autoRace(c,{...o,tan:{p,votes:250000,n:210}},{});assert.equal(out.state,'更新');
  const r=sys.races.get(id);assert.equal(r.tan.votes,250000);assert.equal(r.frozen.tan,true);assert.equal(sys.view(r).tan.votes,250000);
  for(const t of r.frozen.tickets)assert.ok(Number.isFinite(t.cheap)&&t.pc>0);
  clock='2026-12-10T10:25:00Z';assert.equal((await sys.autoRace(c,{...o,tan:{p,votes:260000,n:210}},{})).state,'記録済み','オッズが同じで3連単もあれば、予想し直さない');
  // 選び方そのもの：穴の帯の中で、3連単から見て割安な組が先に来る。上の限り（帯の下の境目の10倍）より高い組は選ばない
  const keys=o.odds.map(x=>x.k),odds=o.odds.map(x=>x.odds),pm=odds.map(x=>1/x/inv),lift=keys.map((k,i)=>k===cheap?pm[i]*2:pm[i]),z=lift.reduce((a,x)=>a+x,0),q=Float64Array.from(lift,x=>x/z);
  const ctx={keys,odds,pm,cum:pm.map(()=>.9),cuts:[1500,2500],dmed:1,gamma:1,p3:true},pol=withPolicyDefaults({rankBasis:'割安',ptsCap:2,addMin:0}),a=decide(ctx,q,'荒れ',pol),b=decide({...ctx,p3:null},q,'荒れ',pol);
  assert.equal(a.rank,'割安');assert.equal(a.tickets[0].k,cheap);assert.equal(b.rank,'来やすい');assert.ok(a.tickets.concat(b.tickets).every(t=>t.odds*100>=2500));
  const top=[...b.tickets].map(t=>q[keys.indexOf(t.k)]);assert.ok(top[0]>=top.at(-1),'3連単が無ければ来やすい順');
  const far=decide({...ctx,odds:odds.map((x,i)=>keys[i]==='5-6-7'?900:x)},Float64Array.from(q,(x,i)=>keys[i]==='5-6-7'?.2:x),'荒れ',pol);assert.ok(!far.tickets.some(t=>t.k==='5-6-7'),'高すぎるオッズの組は選ばない');
  // 結果が出たら、今の買い方と前の買い方を、荒れのレースに当てはめて比べる（6.24.0）
  clock='2026-12-10T12:10:00Z';sys.autoResult(id,parseResult(RES));const K=sys.buyCompare();assert.deepEqual(K.rows.map(x=>x.name),['今の買い方','前の買い方']);assert.equal(K.rows[0].n,K.rows[1].n);assert.equal(K.races,[...sys.outcome(sys.pol).values()].filter(x=>x.stake).length);
  const S=sys.summary();assert.equal(S.learning.kau.plain.n,1);assert.ok(S.learning.kau.tan.c>0);
});
