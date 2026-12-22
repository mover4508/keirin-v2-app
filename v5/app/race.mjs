// レースの見せ方（6.16.0）：買い目・要点・結果・くわしい数字。1行（raceRow）を押すと、その場で中身（detail）が開く。
import {el,add,pct,yen,signed,hm,jstDay,ago,oneIn,caps,lineup,fold,facts,table} from './parts.mjs';

export const nameOf=v=>v.venue+' '+v.round+'R';
export const closeAt=v=>v.close?Date.parse(v.close):null;
// まだ買えるレースか。締切の時刻が分からないとき（貼り付けた表に無いとき）は、予想した当日のうちは買えるものとして出す
export const stillOpen=(v,now)=>{const c=closeAt(v);if(c!=null)return c>now;const d=jstDay(new Date(now).toISOString());return v.date===d&&!!v.at&&jstDay(v.at)===d};
const est=v=>v.closeBasis==='推定'||v.closeBasis==='前日'?'ごろ':'';
const winsOf=v=>v.result?.wins?v.result.wins.map(w=>w.k):v.result?.k?[v.result.k]:[];
export const mark=v=>v.status==='的中'?el('span','mark hit','当たり'):v.status==='不的中'?el('span','mark miss','外れ'):el('span','mark none',v.status);
export const kubun=t=>el('span','kubun k-'+t,t);

// 買い目が決まっているか（締切直前のオッズで決め直したあとか）と、その案内
export function phase(v,S,now){
  const F=S.fetch?.cfg,on=!!F?.enabled,c=closeAt(v),left=c==null?null:(c-now)/6e4;
  if(v.before!=null&&v.before>=0&&v.before<=(F?.leadLast??5)+1)return {fixed:true,text:'決まりました。締切までに買えます。'};
  if(on&&left!=null)return left>F.leadLast?{fixed:false,text:hm(new Date(c-F.leadLast*6e4).toISOString())+'に、最新のオッズで買い目を決め直します。買うのはそのあとです。'}:{fixed:false,text:'最新のオッズで買い目を決め直しています。'};
  return {fixed:false,text:(v.before>0?'締切の'+v.before+'分前のオッズで選んだ買い目です。':'')+'締切の直前にオッズ表を貼ると、最新のオッズで決め直します。'};
}
// 買い目の一覧：帽子3つ・当たりやすさ・当たったときの払戻
export function kumi(v){
  const box=el('div','kumi'),win=winsOf(v),ul=el('ul');
  for(const t of v.tickets){const li=el('li',win.includes(t.k)?'hit':'');
    // 締切のオッズの見込みがあるときは、当たったときの払戻をその値で出し、いまの倍率を添える（下から順に並べる）
    const soon=t.oc&&v.status==='結果待ち';
    li.append(caps(t.k,'big'),add(el('span','kd'),t.cheap>=.02?el('small','cheap','割安 '+Math.round(100*t.cheap)+'％'):null,el('b',null,oneIn(t.pc??t.pm)),el('small',null,'当たりやすさ')),
      add(el('span','kd r'),soon?el('small',null,'いま'+Number(t.odds).toFixed(1)+'倍'):null,el('b',null,soon?'約'+yen(10*Math.round(10*t.oc)):yen(100*t.odds)),el('small',null,'100円が')));ul.append(li)}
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
    if(v.tickets.length){if(live)c.append(phaseLine(phase(v,S,now)));c.append(kumi(v))}
    else c.append(el('p','note',v.outOfScope?'「'+v.type+'」のレースなので買いません（買うのは「荒れ」だけ）。予想は記録して、学習に使います。':'見送りました（前の版の予想）。'))}
  if(v.result)c.append(resultBox(v));
  const are=v.by==='荒れの見込み'&&v.byValue!=null?'（荒れる見込み '+Math.round(100*v.byValue)+'％）':'';
  c.append(facts([
    ['締切',v.close?hm(v.close)+est(v)+(live&&closeAt(v)?'（あと'+ago(Math.max(0,Math.round((closeAt(v)-now)/6e4)))+'）':''):'まだ分かりません'],
    ['レース',[v.grade,v.div,v.field+'車'].filter(Boolean).join('　')],
    ['見立て',v.type?add(el('span'),kubun(v.type),are):null],
    ['並び',v.source!=='v5'?null:v.lines?lineup(v.lines):v.status==='結果待ち'?'まだ発表されていません':null],
    ['結果の荒れ方',v.resultClass?String(v.resultClass).replace(/寄り$/,'')+'寄り（見立て'+(v.kubunHit?'どおり':'と違う')+'）':null],
    ['選び方',v.tickets.length&&v.rank?(v.rank==='割安'?'穴の組の中で、100円あたりの見込みが高い順':'穴の組の中で、来やすい順（3連単なし）'):null],
    ['天気',v.weather?.sky?v.weather.sky+(v.weather.wind!=null?'　風'+v.weather.wind+'m':'')+'（予報）':null],
    ['欠車',v.scratched?.length?v.scratched.map(x=>x.n+'番 '+x.name).join('、'):null],
    ['オッズ',v.source==='v5'&&v.before!=null?(v.before>=0?'締切の'+v.before+'分前の値':'締切のあとの値（成績に数えません）')+(v.repaste?'・'+v.repaste+'回決め直し':''):null]]));
  if(v.review?.length&&v.status!=='結果待ち'){const box=fold(c,'why|'+v.id,v.status==='的中'?'勝因と敗因':'敗因と勝因',{open,cls:'plain'});
    for(const r of v.review){const x=el('div','why');x.append(r.skip?el('b',null,'見送り'):add(el('p','win'),caps(r.k),el('span',null,r.hit?'当たり':'外れ')),add(el('p'),el('b','plus','勝因'),r.plus),add(el('p'),el('b','minus','敗因'),r.minus));box.append(x)}
    if(v.next)box.append(el('p','note',v.next))}
  fold(c,'more|'+v.id,'決め方とくわしい数字',{open,cls:'plain',lazy:box=>moreOf(box,v)});
  return c;
}
export function phaseLine(p){return add(el('p','phase'+(p.fixed?' fixed':'')),el('b',null,p.fixed?'決定':'仮'),el('span',null,p.text))}
// くわしい数字：区分・配当の物差し、期待値、検証用の並行記録、決め方、上位5組
function moreOf(box,v){
  const more=[],r=x=>yen(Math.round(x)),p=x=>Math.round(100*x)+'％',B=v.band||v.type,C=v.cuts;
  if(v.source==='v5'&&(v.by==='1番人気の配当'||v.by==='荒れの見込み')&&v.byValue!=null&&v.bounds){
    more.push(v.by==='荒れの見込み'?'荒れの見込み（結果が荒れ寄りになる確率）は'+p(v.byValue)+'。同じ車立ての過去レースを3等分した境目が'+p(v.bounds[0])+'と'+p(v.bounds[1])+'なので「'+v.type+'」。':'1番人気の配当は'+r(v.byValue)+'。境目が'+r(v.bounds[0])+'と'+r(v.bounds[1])+'なので「'+v.type+'」。');
    if(C&&v.tickets.length)more.push('買う組は、払戻の見込みが'+(B==='堅め'?r(C[0])+'未満':B==='標準'?r(C[0])+'〜'+r(C[1]):r(C[1])+'以上')+'の組（'+({堅め:'本命',標準:'中穴',荒れ:'穴'}[B])+'）から、'+(v.rank==='割安'?'来やすさ（3連単のオッズ・'+(v.tan?.votes?.toLocaleString('ja-JP')||'—')+'票から）と、締切のオッズの見込みを掛けて、高い順':'来やすい順')+'に選びました。')}
  if(v.source==='v5'&&v.rel?.n){const s=v.rel.share.map(p);more.push('「'+v.type+'」と見たこれまでの'+v.rel.n+'レースの結果は、堅め寄り'+s[0]+'・標準寄り'+s[1]+'・荒れ寄り'+s[2]+'。払戻のまん中は'+yen(v.rel.payMed)+'。')}
  if(v.outlook&&v.status==='結果待ち')more.push('このレースの結果の見込みは、堅め寄り'+v.outlook[0]+'％・標準寄り'+v.outlook[1]+'％・荒れ寄り'+v.outlook[2]+'％。');
  if(v.resultClass&&v.cuts)more.push('払戻が'+r(v.cuts[0])+'未満なら堅め寄り、'+r(v.cuts[1])+'以上なら荒れ寄り。');
  if(v.ev!=null&&v.source==='v5'&&v.tickets.length)more.push('見込みは100円あたり'+Math.round(100*v.ev)+'円（締切までのオッズの動きを見込んだ値）。1つ以上当たる確率 '+pct(v.pAny)+'。自信度 '+(v.stars||0)+'／5。');
  if(v.P!=null&&v.tickets.length&&v.edge!=null)more.push((v.buyProb==='組み合わせ'?'当たりやすさは、予想と市場の組み合わせで出しています。':'')+'市場の見方の'+v.edge.toFixed(2)+'倍。');
  if(v.votes!=null&&v.source==='v5')more.push('予想したときの票数 '+v.votes.toLocaleString('ja-JP')+'票。');
  if(v.lateRepaste)more.push('締切のあとの貼り直し'+v.lateRepaste+'回は数えていません。');
  if(v.recalc)more.push('今の方式で予想し直すと「'+v.recalc.type+'」・'+v.recalc.tickets.map(t=>t.k).join('　')+(v.recalc.hit?'（当たり）':'')+'。');
  if(v.vt?.set){const z=v.vt,t=z.set.tickets;more.push('検証用の並行記録（購入とは別）：荒れ見込み'+p(z.are)+'・大穴'+p(z.oana)+'。'+(t.length?t.map(x=>x.band+' '+x.k+'（'+x.odds+'倍）').join('・'):'合う組なし')+(z.label?'。結果は「'+z.label+'」'+(t.length?(z.hit?'で当たり':'で外れ'):''):'')+'。')}
  else if(v.vt?.state==='未判定')more.push('検証用の並行記録：未判定（'+v.vt.why+'）。');
  if(v.version)more.push('Ver.'+v.version+'で予想しました。');
  const ul=el('ul','plain');for(const t of more)ul.append(el('li',null,t));box.append(ul);
  if(v.top?.length){box.append(el('h4',null,'予想の上位5組（全組の中で）'));
    box.append(table(['組','予想','市場','オッズ'],v.top.map(x=>[caps(x.k,'small'),pct(x.q),pct(x.pm),Number(x.odds).toFixed(1)+'倍']),{num:[1,2,3]}))}
  if(v.ooda){box.append(el('h4',null,'決めるまでの流れ'));
    box.append(facts([...Object.entries(v.ooda),['よく効いた手がかり',v.lead?.length?v.lead.map(x=>x.name+' '+pct(x.w)).join('・'):null]],'stack'))}
}
// 1行：左に締切（結果が出たら当たり外れ）、まん中にレースと買い目、右に残り時間か収支。押すと、その場で中身が開く
export function raceRow(parent,v,S,now){
  const s=el('span','row'),c=closeAt(v),done=v.status!=='結果待ち',mid=el('span','rm'),head=el('span','rn');
  head.append(el('b',null,nameOf(v)));if(!v.tickets.length||v.type!=='荒れ')head.append(kubun(v.type||'—'));
  mid.append(head);
  if(v.tickets.length){const k=el('span','rk');for(const t of v.tickets)k.append(caps(t.k,'small'+(winsOf(v).includes(t.k)?' hit':'')));mid.append(k)}
  else mid.append(el('span','rs','買いません'));
  if(done){const net=v.back-v.stake;
    s.append(mark(v),mid,!v.tickets.length||v.status==='対象外'?el('span','rr',v.result?.pay?'払戻 '+yen(v.result.pay):'—'):el('span','rr strong '+(net>=0?'plus':'minus'),signed(net)))}
  else s.append(add(el('time','rt'+(c!=null&&c<=now?' past':'')),el('b',null,c==null?'—':hm(v.close)),el('small',null,c==null?'締切不明':'締切')),mid,
    el('span','rr',c==null?(stillOpen(v,now)?'':'結果待ち'):c>now?'あと'+ago(Math.max(1,Math.round((c-now)/6e4))):'結果待ち'));
  fold(parent,'race|'+v.id,s,{cls:'race',lazy:box=>box.append(detail(v,S,now))});
}
