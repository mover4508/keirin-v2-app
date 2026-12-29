// レースの見せ方（6.16.0）：買い目・要点・結果・くわしい数字。1行（raceRow）を押すと、その場で中身（detail）が開く。
import {el,add,pct,yen,signed,hm,jstDay,ago,oneIn,caps,lineup,fold,facts,table,OLD} from './parts.mjs';
import {naosu,isUma,KONKYO} from './kyogi.mjs';

export const nameOf=v=>v.venue+' '+v.round+'R';
export const closeAt=v=>v.close?Date.parse(v.close):null;
// まだ買えるレースか。締切の時刻が分からないとき（貼り付けた表に無いとき）は、予想した当日のうちは買えるものとして出す
export const stillOpen=(v,now)=>{const c=closeAt(v);if(c!=null)return c>now;const d=jstDay(new Date(now).toISOString());return v.date===d&&!!v.at&&jstDay(v.at)===d};
const est=v=>v.closeBasis==='推定'||v.closeBasis==='前日'?'ごろ':'';
const winsOf=v=>v.result?.wins?v.result.wins.map(w=>w.k):v.result?.k?[v.result.k]:[];
export const mark=v=>v.status==='的中'?el('span','mark hit','当たり'):v.status==='不的中'?el('span','mark miss','外れ'):el('span','mark none',v.status);
export const kubun=t=>el('span','kubun k-'+t,t);
// 穴・大穴の印（6.23.0）
const kind=t=>t?el('span','ana'+(t==='大穴'?' big':''),t):null;

// いま買ってよいか（6.38.0で作り直し）。状態は2つだけ：「いま買えます」（最後の決め直しが済んだ）と「まだ買わない」（wait。決まる時刻だけを出し、買い目は「いまの候補」にたたむ）。
//  1時間前の買い目がそのまま決まったのは、12/26からの22レースのうち2レースだけだった。前はそれを大きく出していて、決まる前に買ってしまいやすかった
export function phase(v,S,now){
  const F=S.fetch?.cfg,on=!!F?.enabled,c=closeAt(v),left=c==null?null:(c-now)/6e4,only=!!F?.kiroku,yet=only?'まだ決まっていません':'まだ買わない';
  // 自動で取ったレースは、最後の決め直しが済んだかどうかだけで決める（締切の間ぎわに初めて予想したレースも、もう一度決め直すため）
  if((!(on&&v.fetched)&&v.before!=null&&v.before>=0&&v.before<=(F?.leadLast??5)+1)||(on&&S.fetch.done?.includes(v.id)))return only?{fixed:true,only,title:'決まりました',text:'記録だけ。買わずに結果を待ちます。'}:{fixed:true,title:'いま買えます',text:v.close?hm(v.close)+'の締切までに買います。':'締切までに買います。'};
  if(on&&left!=null&&left>1&&!S.fetch.undone?.includes(v.id))return left>F.leadLast?{wait:true,only,at:hm(new Date(c-F.leadLast*6e4).toISOString()),title:yet,text:hm(new Date(c-F.leadLast*6e4).toISOString())+'に、買い目が決まります。'}:{wait:true,only,title:yet,text:'いま決めています。このままお待ちください。'};
  if(on&&left!=null)return {title:'決め直せませんでした',text:'出走表を取り直せなかったので、前に選んだままの買い目です。欠車がないか確かめてください。'};
  return {title:'仮の買い目',text:(v.before>0?'締切の'+v.before+'分前に選びました。':'')+'買う前に、欠車がないか確かめてください。'};
}
// 決め直して、買わないことになったレース（1つ前の予想では買い目があった）
export const dropped=v=>!!v.dropped&&v.status==='結果待ち'&&!v.tickets.length;
// 買い目の一覧：帽子3つ・当たりやすさ・当たったときの払戻
export function kumi(v){
  const box=el('div','kumi'),win=winsOf(v),ul=el('ul');
  for(const t of v.tickets){const li=el('li',win.includes(t.k)?'hit':'');
    // 締切のオッズの見込みがあるときは、当たったときの払戻をその値で出し、いまの倍率を添える（下から順に並べる）
    const soon=t.oc&&v.status==='結果待ち';
    li.append(caps(t.k,'big'),add(el('span','kd'),t.kind||t.cheap>=.02?add(el('span','kt'),kind(t.kind),t.cheap>=.02?el('small','cheap','割安 '+Math.round(100*t.cheap)+'％'):null):null,el('b',null,oneIn(t.pc??t.pm)),el('small',null,'当たりやすさ')),
      v.noOdds?add(el('span','kd r'),el('small',null,'当たると'),el('b',null,'約'+yen(100*Math.round(t.odds))),el('small',null,'予想での目安')):add(el('span','kd r'),soon?el('small',null,'いま'+Number(t.odds).toFixed(1)+'倍'):null,el('b',null,soon?'約'+yen(10*Math.round(10*t.oc)):yen(100*t.odds)),el('small',null,'100円が')));ul.append(li)}
  box.append(ul);
  const p=v.pAny??v.P;
  box.append(add(el('p','total'),el('b',null,v.tickets.length+'点で'+yen(v.stake)),v.tickets.length>1&&p?el('span',null,'どれか当たる見込み '+oneIn(p)):null));
  return box;
}
function resultBox(v){
  const b=el('div','kekka '+(v.status==='的中'?'hit':v.status==='不的中'?'miss':'')),wins=v.result.wins||(v.result.k?[{k:v.result.k,pay:v.result.pay}]:[]);
  b.append(el('h4',null,wins.length>1?'結果（同着）':'結果'));
  for(const w of wins)b.append(add(el('p','win'),caps(w.k),w.pay?el('span',null,'払戻 '+yen(w.pay)):null));
  if(v.status==='対象外')b.append(el('p','note','成績に数えません（'+(v.reason||'対象外')+'）'));
  else if(v.tickets.length)b.append(add(el('p','net'),el('span',null,'このレースの収支'),el('b',v.back-v.stake>=0?'plus':'minus',signed(v.back-v.stake))));
  return b;
}
export function detail(v,S,now,{open=false,withKumi=true}={}){
  const c=el('div','detail'),live=v.status==='結果待ち'&&stillOpen(v,now);
  if(withKumi){
    if(v.tickets.length){const p=live?phase(v,S,now):null;if(p)c.append(phaseLine(p));if(p?.wait)maybe(c,v);else c.append(kumi(v))}
    else c.append(el('p','note',v.outOfScope?'荒れそうなレースではないので、買いません。予想は記録して、学習に使います。':'見送りました（前の版の予想）。'))}
  if(v.result)c.append(resultBox(v));
  const ap=v.by==='荒れの見込み'?v.byValue:v.by==='穴の狙いやすさ'||v.noOdds?v.are:null,are=ap==null?'':ap>=.995?'（どの組が来ても、穴か大穴になりそうです）':'（荒れる見込み '+Math.round(100*ap)+'％）';
  c.append(facts([
    ['締切',v.close?hm(v.close)+est(v)+(live&&closeAt(v)?'（あと'+ago(Math.max(0,Math.round((closeAt(v)-now)/6e4)))+'）':''):'まだ分かりません'],
    ['レース',v.sport?[v.field+({fune:'艇',keiba:'頭',chihou:'頭'}[v.sport]||'車'),v.title||null,v.dist?({芝:'芝',ダ:'ダート',障:'障害'}[v.surf]||'')+v.dist.toLocaleString('ja-JP')+'m':null,v.going?(/^水分/.test(v.going)?'馬場の'+v.going.replace('水分','水分は'):'馬場は'+v.going):null,v.distance?v.distance.toLocaleString('ja-JP')+'m':null,v.track?'走路は'+v.track:null].filter(Boolean).join('　'):[v.grade,v.div,v.field+'車'].filter(Boolean).join('　')],
    ['見立て',v.past?null:v.type==='荒れ'?add(el('span'),kubun('荒れ'),are):v.outOfScope?'荒れそうにない'+are:null],
    ['並び',v.source!=='v5'||v.sport?null:v.lines?lineup(v.lines):v.status==='結果待ち'?'まだ発表されていません':null],
    ['結果',v.resultAna&&v.type==='荒れ'?(v.resultAna==='荒れず'?'荒れませんでした（見立てと違う）':v.resultAna==='荒れる手前の穴'?'穴の組でしたが、荒れるほどではありませんでした':'荒れました：'+v.resultAna+'（見立てどおり）'):null],
    // 6.66.0：どの組も、戻りの見込みが100円を超えるところまで厳選した組（競艇など）
    ['選び方',v.tickets.length&&v.rank?(v.kijun?'穴の組の中で、うまみ（来る見込み×払戻の見込み）が'+v.kijun+'円以上の組だけ。過去のレースで、100円で100円以上戻る見込みだった大きさです':v.rank==='割安'?'穴の組の中で、100円あたりの見込みが高い順':(v.rank==='両方'?'穴の組の中で、来やすくて、'+(v.noOdds?'当たると払戻も大きそうな順':'払戻も割安な順'):'穴の組の中で、来やすい順')+(v.add?'。2点目からは、来る見込みが約'+Math.round(1/v.add)+'回に1回より高い組だけ':'')+(v.add&&v.tickets.some(t=>t.kind==='大穴')?'。見込みの良い大穴も1点':'')):null],
    ['天気',v.weather?.sky&&v.sport!=='fune'?v.weather.sky+(v.weather.wind!=null?'　風'+v.weather.wind+'m':'')+(isUma(v.sport)?'':'（予報）'):null],
    [{keiba:'取消・除外',chihou:'取消・除外',fune:'欠場'}[v.sport]||'欠車',v.scratched?.length?v.scratched.map(x=>x.n+'番 '+x.name).join('、'):null],
    [v.noOdds?'決めた時刻':'オッズ',v.noOdds?(v.before>=0?'締切の'+ago(v.before)+'前':'締切のあと（成績に数えません）')+(v.repaste?'・'+v.repaste+'回決め直し':''):v.source==='v5'&&v.before!=null?(v.before>=0?'締切の'+v.before+'分前の値':'締切のあとの値（成績に数えません）')+(v.repaste?'・'+v.repaste+'回決め直し':''):null]]));
  if(v.why?.length)konkyo(c,v);
  if(v.riders)riders(c,v);
  if(v.review?.length&&v.status!=='結果待ち'){const box=fold(c,'why|'+v.id,v.status==='的中'?'勝因と敗因':'敗因と勝因',{open,cls:'plain'});
    for(const r of v.review){const x=el('div','why');x.append(r.skip?el('b',null,'見送り'):add(el('p','win'),caps(r.k),el('span',null,r.hit?'当たり':'外れ')),add(el('p'),el('b','plus','勝因'),r.plus),add(el('p'),el('b','minus','敗因'),r.minus));box.append(x)}
    if(v.next)box.append(el('p','note',v.next))}
  fold(c,'more|'+v.id,'決め方とくわしい数字',{open,cls:'plain',lazy:box=>moreOf(box,v)});
  return c;
}
// 予想の根拠（6.68.0、競馬）：選んだ組に入っている馬ごとに、ほかの馬より良いと見た所を、効いた順に出す
function konkyo(c,v){
  const by=new Map((v.riders||[]).map(r=>[r.n,r])),box=el('div','konkyo');c.append(el('h4',null,'予想の根拠'),el('p','note','選んだ組の馬が、ほかの馬より良い所です。効いた順に並べています。'));
  for(const [n,L] of v.why)box.append(add(el('p'),caps([n],'small'),add(el('span'),el('b',null,by.get(n)?.name||n+'番'),el('small',null,L.length?L.map(k=>KONKYO[k]||k).join('・'):'目立つ長所は少なめ（穴として入れています）'))));c.append(box)}
// 競艇の選手の表：枠・級・モーター・展示タイム（6.53.0）
function boats(c,v){
  const top=new Map((v.finish||[]).slice(0,3).map((n,i)=>[n,i+1])),fast=Math.min(...v.riders.map(r=>r.ex??99));
  c.append(el('h4',null,'選手'),table(['枠','選手','勝率','モーター','展示'],v.riders.map(r=>[caps([r.n],'small'),(r.name||'—')+(r.cls?' '+r.cls:'')+(top.has(r.n)?'（'+top.get(r.n)+'着）':''),r.win?r.win.toFixed(2):'—',r.m2?Math.round(r.m2)+'％':'—',r.ex?r.ex.toFixed(2)+(r.ex===fast?' 最速':''):'—']),{num:[2,3,4]}));
  if(v.wind!=null||v.wave!=null)c.append(el('p','note',[v.wind!=null?'風'+v.wind+'m':'',v.wave!=null?'波'+v.wave+'cm':''].filter(Boolean).join('・')));
  // 進入コース（6.56.0）：スタート展示で並びが変わったレースだけ、内側から順に出す
  if(v.co)c.append(add(el('p','note'),el('span',null,'進入が変わりました。内側から '),caps(v.co,'small'),el('span',null,' の順で予想しています。')));
  // 直前の変化（6.64.0）：チルトを上げた艇と、部品を替えた艇があるときだけ出す
  {const T=v.riders.filter(r=>r.ti>0),B=v.riders.filter(r=>r.bu?.length);if(T.length)c.append(el('p','note','チルトを上げた艇：'+T.map(r=>r.n+'番（+'+r.ti.toFixed(1)+'）').join('、')+'。外からまくる作戦のことが多いです。'));if(B.length)c.append(el('p','note','部品を替えた艇：'+B.map(r=>r.n+'番（'+r.bu.join('・')+'）').join('、')+'。'))}
  // 一周・まわり足の展示、きょうの1走目、モーターの勢い（6.65.0）：はっきりしている艇だけを、文で出す
  {const best=(k,nm)=>{const L=v.riders.filter(r=>r[k]>0).sort((a,b)=>a[k]-b[k]);return L.length>=4?nm+L[0].n+'番（'+L[0][k].toFixed(2)+'秒）':null},Z=[best('lp','一周 '),best('ma','まわり足 ')].filter(Boolean),O=v.riders.filter(r=>r.o1),M=v.riders.filter(r=>r.mr>=.07).sort((a,b)=>b.mr-a.mr),L=v.riders.filter(r=>r.mr<=-.07).sort((a,b)=>a.mr-b.mr),no=A=>A.map(r=>r.n+'番').join('・');
    if(Z.length)c.append(el('p','note','オリジナル展示でいちばん速い艇：'+Z.join('、')+'。'));
    if(O.length)c.append(el('p','note','きょうの1走目が'+(O.some(r=>r.o1===2)?'6着か事故':'6着')+'だった艇：'+no(O)+'。続けて悪いことが多いので、低く見ています。'));
    if(M.length||L.length)c.append(el('p','note','モーターの勢い：'+[M.length?'良いのは'+no(M):null,L.length?'悪いのは'+no(L):null].filter(Boolean).join('、')+'。'))}
  if(!v.tenji)c.append(el('p','note','展示タイムが出る前の予想です。'));
  if(v.refund?.length)c.append(el('p','note',v.refund.join('・')+'番の艇はフライングや欠場などのため、この艇が入った組は返還です（買ったお金が戻ります）。'))}
// 中央競馬の馬の表：馬・騎手・馬体重・これまでの着順（6.55.0）。狭い画面でも読めるように、名前の下に騎手と重さを入れる
function uma(c,v){
  const top=new Map((v.finish||[]).slice(0,3).map((n,i)=>[n,i+1])),tk=x=>x.bw?x.bw+(x.bd==null?'':'（'+(x.bd>0?'+':'')+x.bd+'）'):'—';
  c.append(el('h4',null,'馬'),table(['番','馬・騎手・前走からの着順','馬体重'],v.riders.map(r=>[caps([r.n],'small'),add(el('span','uma-na'),el('b',null,(r.name||'—')+(top.has(r.n)?'（'+top.get(r.n)+'着）':'')),el('small',null,[r.jn,r.kg?r.kg+'kg':null].filter(Boolean).join('　')),el('small',null,r.last.length?r.last.map(x=>x?x+'着':'中止').join('・'):'はじめて走る')),tk(r)]),{num:[2]}));
  if(!v.bwSeen)c.append(el('p','note','馬体重が出る前の予想です。'));
  if(v.refund?.length)c.append(el('p','note',v.refund.join('・')+'番の馬は取消・除外のため、この馬が入った組は返還です（買ったお金が戻ります）。'))}
// オートの選手の表：ハンデと試走が、いちばんの手がかり
function riders(c,v){
  if(v.sport==='fune')return boats(c,v);if(isUma(v.sport))return uma(c,v);
  const top=new Map((v.finish||[]).slice(0,3).map((n,i)=>[n,i+1])),fast=Math.min(...v.riders.map(r=>r.trial??9));
  c.append(el('h4',null,'選手'),table(['車','選手','ハンデ','試走'],v.riders.map(r=>[caps([r.n],'small'),(r.name||'—')+(top.has(r.n)?'（'+top.get(r.n)+'着）':''),r.hande==null?'—':r.hande+'m',r.trial?r.trial.toFixed(2)+(r.trial===fast?' 最速':''):'—']),{num:[2,3]}));
  if(!v.trial)c.append(el('p','note','試走タイムが出る前の予想です。'))}
export function phaseLine(p){return add(el('div','phase'+(p.fixed&&!p.only?' fixed':'')),el('b',null,p.title),el('span',null,p.text))}
// 決まる前の候補。変わることが多いので、たたんでおく
export function maybe(box,v){fold(box,'maybe|'+v.id,'いまの候補を見る',{note:'変わることが多い',cls:'plain',lazy:b=>b.append(kumi(v))})}
// くわしい数字：区分・配当の物差し、期待値、検証用の並行記録、決め方、上位5組
function moreOf(box,v){
  const more=[],r=x=>yen(Math.round(x)),p=x=>Math.round(100*x)+'％',A=v.anaFrom;
  if(v.past)more.push('前の版（6.44.0まで）の予想です。どのレースも見送らずに買っていました。');
  if(v.noOdds&&v.type==='荒れ'){
    if(v.are!=null&&v.bounds)more.push('穴の組のどれかが来る見込みは'+p(v.are)+'。'+(isUma(v.sport)?'その日のレースから堅そうなものを外し、穴の組が当たりやすそうな順に選びました。':v.sport==='fune'?(v.uma!=null?'買う組のうまみ（来る見込み×払戻の見込み）は100円あたり約'+v.uma+'円で、'+(v.pick==='締切前'?'締切前の展示タイムまで見て、基準に届いたので、買うことにしました。':'その日の全国のレースの中で上位でした。'):'その日の全国のレースを並べた上位に入ったので、選びました。'):'これまでのレースを並べた上位（'+p(v.bounds[1])+'以上）に入るので「荒れ」と見ました。'));
    if(v.tickets.length)more.push('オッズは見ずに、予想だけで選んでいます。どれか当たる見込み '+pct(v.pAny)+'。'+(v.stars?'自信度 ★'+v.stars+'（5がいちばん当たりやすい）。':''));
    if(v.cut)more.push('みんなが選びすぎる組・来ても安くなりそうな組を、'+v.cut+'組外しました。');
    more.push('「当たると」の金額は、予想どおりに売れた場合の目安です。本当の払戻は、結果が出るまで分かりません。')}
  else if(v.source==='v5'&&v.type==='荒れ'){
    if(v.by==='穴の狙いやすさ'&&v.byValue!=null&&v.bounds)more.push('穴の「狙いやすさ」（買う組の見込みと来やすさを合わせた点数）は'+v.byValue.toFixed(2)+'。これまでのレースを並べた上位（'+v.bounds[1].toFixed(2)+'以上）に入るので、買うレースに選びました。');
    if(v.by==='荒れの見込み'&&v.byValue!=null&&v.bounds)more.push('荒れる見込みは'+p(v.byValue)+'。同じ車立てのこれまでのレースを並べた上位（'+p(v.bounds[1])+'以上）に入るので「荒れ」と見ました。');
    if(A&&v.tickets.length&&v.tickets.every(t=>t.kind))more.push('買う組は、払戻の見込みが'+r(A[0])+'以上の組（穴'+(A[1]?'。'+r(A[1])+'以上は大穴':'')+'）から、'+(v.rank==='割安'?'来やすさ（3連単のオッズ・'+(v.tan?.votes?.toLocaleString('ja-JP')||'—')+'票から）と、締切のオッズの見込みを掛けて、高い順':v.rank==='両方'?'来やすさと、払戻の割安さの両方を見た順':'来やすい順')+'に選びました。')}
  if(v.source==='v5'&&v.type==='荒れ'&&v.rel?.n)more.push('「荒れ」と見たこれまでの'+v.rel.n+'レースのうち、本当に荒れたのは'+p(v.rel.share[2])+'。払戻のまん中は'+yen(v.rel.payMed)+'。');
  if(v.resultClass&&v.cuts&&v.type==='荒れ')more.push('払戻が'+r(v.cuts[1])+'以上なら、荒れたと数えます。');
  if(v.ev!=null&&v.source==='v5'&&v.tickets.length)more.push('見込みは100円あたり'+Math.round(100*v.ev)+'円（締切までのオッズの動きを見込んだ値'+(v.nao&&Math.abs(v.nao-1)>=.01?'。見込みの甘さを直す前は'+Math.round(100*v.ev/v.nao)+'円':'')+'）。1つ以上当たる確率 '+pct(v.pAny)+'。自信度 ★'+(v.stars||0)+'（5がいちばん当たりやすい）。');
  if(!v.noOdds&&v.P!=null&&v.tickets.length&&v.edge!=null)more.push((v.buyProb==='組み合わせ'?'当たりやすさは、予想と市場の組み合わせで出しています。':'')+'市場の見方の'+v.edge.toFixed(2)+'倍。');
  if(v.votes!=null&&v.source==='v5')more.push('予想したときの票数 '+v.votes.toLocaleString('ja-JP')+'票。');
  if(v.lateRepaste)more.push('締切のあとの貼り直し'+v.lateRepaste+'回は数えていません。');
  if(v.recalc)more.push('今の方式で予想し直すと、'+(v.recalc.tickets.length?v.recalc.tickets.map(t=>t.k).join('　')+(v.recalc.hit?'（当たり）':''):'買いません')+'。');
  if(v.vt?.set){const z=v.vt,t=z.set.tickets;more.push('検証用の並行記録（購入とは別）：荒れ見込み'+p(z.are)+'・大穴'+p(z.oana)+'。'+(t.length?t.map(x=>x.k+'（'+Number(x.odds).toFixed(1)+'倍）').join('・'):'合う組なし')+(z.label?'。結果は'+({穴:'「穴」',大穴:'「大穴」'}[z.label]||'荒れず')+(t.length?(z.hit?'で当たり':'で外れ'):''):'')+'。')}
  else if(v.vt?.state==='未判定')more.push('検証用の並行記録：未判定（'+v.vt.why+'）。');
  if(v.version)more.push('Ver.'+v.version+'で予想しました。');
  const ul=el('ul','plain');for(const t of more)ul.append(el('li',null,t));box.append(ul);
  if(v.top?.length){box.append(el('h4',null,'予想の上位5組（全組の中で）'));
    box.append(v.noOdds?table(['組','来る見込み'],v.top.map(x=>[caps(x.k,'small'),pct(x.q)]),{num:[1]}):table(['組','予想','市場','オッズ'],v.top.map(x=>[caps(x.k,'small'),pct(x.q),pct(x.pm),Number(x.odds).toFixed(1)+'倍']),{num:[1,2,3]}))}
  if(v.ooda){box.append(el('h4',null,'決めるまでの流れ'));
    box.append(facts([...Object.entries(v.ooda).filter(([,t])=>!OLD.test(t)).map(([k,t])=>[k,naosu(t,v.sport)]),['よく効いた手がかり',v.lead?.length?v.lead.filter(x=>!OLD.test(x.name)).map(x=>x.name+' '+pct(x.w)).join('・'):null]],'stack'))}
}
// 下見の1行（オート。6.52.0）：まだ決まっていないので、押しても開かない
export function preRow(parent,x,now){
  const k=el('span','rk');for(const t of x.t)k.append(caps(t,'small'));
  parent.append(add(el('div','row shita'),add(el('time','rt'),el('b',null,hm(x.close)),el('small',null,'締切')),add(el('span','rm'),add(el('span','rn'),el('b',null,nameOf(x)),el('span','ana','下見')),k),Date.parse(x.at)>now?add(el('span','rr'),el('b',null,hm(x.at)),el('small',null,'に予想')):el('span','rr','まもなく')));
}
// 1行：左に締切（結果が出たら当たり外れ）、まん中にレースと買い目、右に残り時間か収支。押すと、その場で中身が開く
export function raceRow(parent,v,S,now){
  const s=el('span','row'),c=closeAt(v),done=v.status!=='結果待ち',mid=el('span','rm'),head=el('span','rn');
  head.append(el('b',null,nameOf(v)));mid.append(head);
  const p=v.tickets.length&&!done&&stillOpen(v,now)?phase(v,S,now):null;
  if(p?.wait)mid.append(el('span','rs',p.at?p.at+'に決まります':'いま決めています'));
  else if(v.tickets.length){const k=el('span','rk');for(const t of v.tickets)k.append(caps(t.k,'small'+(winsOf(v).includes(t.k)?' hit':'')));mid.append(k)}
  else mid.append(el('span','rs','買いません'));
  if(!p?.wait&&v.tickets.some(t=>t.kind==='大穴'))head.append(kind('大穴'));if(p?.fixed)head.append(el('span',p.only?'ana':'ima',p.only?'決まりました':'いま買えます'));
  if(done){const net=v.back-v.stake;
    s.append(mark(v),mid,!v.tickets.length||v.status==='対象外'?el('span','rr',v.result?.pay?'払戻 '+yen(v.result.pay):'—'):el('span','rr strong '+(net>=0?'plus':'minus'),signed(net)))}
  else s.append(add(el('time','rt'+(c!=null&&c<=now?' past':'')),el('b',null,c==null?'—':hm(v.close)),el('small',null,c==null?'締切不明':'締切')),mid,
    el('span','rr',c==null?(stillOpen(v,now)?'':'結果待ち'):c>now?'あと'+ago(Math.max(1,Math.round((c-now)/6e4))):'結果待ち'));
  fold(parent,'race|'+v.id,s,{cls:'race',lazy:box=>box.append(detail(v,S,now))});
}
