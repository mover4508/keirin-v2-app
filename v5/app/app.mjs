// 競輪予想 Ver.6 の画面。利用者がすることは「表を貼る」だけ。ほかの値はすべてシステムが決め、画面からは変えられない。
import {connect} from './backend.mjs';
import {lineChart,barChart,hBars} from './charts.mjs';

const $=s=>document.querySelector(s);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const pct=x=>x==null?'—':(100*x).toFixed(1)+'%';
const yen=v=>v.toLocaleString('ja-JP')+'円';
const signed=v=>(v>=0?'+':'−')+Math.abs(v).toLocaleString('ja-JP')+'円';
const hm=iso=>iso?new Date(Date.parse(iso)+9*3600e3).toISOString().slice(11,16):'—';
const stars=n=>{const s=el('span','stars');s.textContent='★'.repeat(n||0);const i=el('i',null,'★'.repeat(5-(n||0)));s.append(i);return s};
let api,S=null,tab='yoso',last=null,draft='';

function toast(text){const t=$('#toast');t.textContent=text;t.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>t.hidden=true,3200)}

// ── 貼り付け欄（予想・結果で共通。何の表かは自動で見分ける）
function pasteBox(hint){
  const box=el('section','paste'),ta=el('textarea');ta.placeholder=hint;ta.setAttribute('aria-label','貼り付け欄');ta.value=draft;ta.oninput=()=>draft=ta.value;
  const row=el('div','row'),clip=el('button','btn ghost','コピーした表を取り込む'),go=el('button','btn shu','読み取る');
  const out=el('div');
  const run=async text=>{
    out.replaceChildren();if(!text.trim()){out.append(el('p','msg ng','貼り付け欄が空です。'));return}
    go.disabled=clip.disabled=true;go.textContent='読み取り中…';
    try{const r=await api.paste(text);S=r.summary;ta.value='';draft='';last=r.out;render();
      // 結果を貼ったとき：新しく記録した件数をそのまま伝える（すでに照合済みのページだけなら、記録したとは言わない）
      const fresh=r.out.kind==='結果'?r.out.items.filter(i=>i.state==='照合'||i.state==='訂正').length:0;
      toast(r.out.kind==='結果'?(fresh?'結果を'+fresh+'件記録しました':'新しく記録した結果はありません（すでに照合済み）'):'読み取りました')}
    catch(e){out.append(el('p','msg ng',e.message))}
    finally{go.disabled=clip.disabled=false;go.textContent='読み取る'}
  };
  go.onclick=()=>run(ta.value);
  clip.onclick=async()=>{try{const t=await navigator.clipboard.readText();ta.value=draft=t;run(t)}catch{out.append(el('p','msg ng','コピーした内容を読めませんでした。貼り付け欄に長押しで貼ってください。'))}};
  row.append(clip,go);box.append(ta,row,out);
  return box;
}
function lastMessage(){
  if(!last)return null;
  const wrap=el('div');
  for(const it of last.items){
    if(it.state==='読み取れない')wrap.append(el('p','msg due',it.label+'：'+it.error+(it.need?'（'+it.need+'をもう一度貼ってください）':'')));
    else if(it.state==='待ち')wrap.append(el('p','msg',it.label+' の'+(it.need==='オッズ表'?'出走表':'オッズ表')+'を受け取りました。次に同じレースの'+it.need+'を貼ってください。'));
    else if(it.state==='記録済み')wrap.append(el('p','msg',it.race.label+'：すでに予想済みです（オッズが変わっていない、または結果が出ています）。締切前なら、新しいオッズ表を貼ると予想し直します。'));
    else if(it.state==='締切後')wrap.append(el('p','msg',it.race.label+'：締切を過ぎたため、前の予想のままです。'));
    else if(it.state==='更新')wrap.append(el('p','msg '+(it.maybeLate?'due':'ok'),it.race.label+'：最新のオッズで予想し直しました（前の予想も記録に残っています）。'+
      (it.maybeLate?(it.closeGuess?'締切（'+hm(it.closeGuess.at)+'ごろ・'+it.closeGuess.basis+'）を過ぎているかもしれません。':'締切の時刻がまだ分かりません。')+'締切後に貼った予想は、成績に数えません（結果が出た時に公式の締切で決めます）。':'')));
    else if(it.state==='照合')wrap.append(el('p','msg ok',it.race.label+'：結果を記録しました（'+it.race.status+(it.race.status==='的中'?'・払戻'+yen(it.race.back):'')+'）。'));
    else if(it.state==='照合済み'&&it.other)wrap.append(el('p','msg due','貼ったのは'+it.race.label+'（'+it.race.date.slice(5).replace('-','/')+'）の結果詳細で、すでに照合済みです。'+
      it.other+'の結果なら、KEIRIN.JPで日付が'+it.other.slice(0,5)+'の結果詳細を開いてコピーしてください（ページの「払戻金」の横の日付で分かります）。'));
    else if(it.state==='照合済み')wrap.append(el('p','msg due',it.race.label+'：この結果はすでに照合済みです。新しく記録した結果はありません。'+
      (S?.pending?.length?'結果待ちのレース（'+S.pending.slice(0,3).map(v=>v.label).join('・')+(S.pending.length>3?'など':'')+'）の結果なら、そのレースの結果詳細のページを貼ってください。':'')));
    else if(it.state==='訂正')wrap.append(el('p','msg',it.race.label+'：前は「同着・返還等」で対象外にしていた結果を、同着の払戻で訂正しました（前の記録も残っています）。'));
  }
  return wrap.childNodes.length?wrap:null;
}
// ── レースのカード
function raceCard(v,{full=false}={}){
  const c=el('article','card t-'+(v.type||''));
  const top=el('div','top');
  top.append(el('span','race',v.label),el('span','chip '+(v.type||''),v.type||'—'));
  if(v.stars)top.append(stars(v.stars));
  if(v.repasteNow)top.append(el('span','chip 貼り直し','貼り直しどき'));
  top.append(el('span','chip '+v.status,v.status));
  c.append(top);
  c.append(el('p','line',[v.grade,v.div,v.field+'車',v.source==='v4'?'Ver.4から引き継ぎ':'締切 '+(v.close?hm(v.close)+(v.closeBasis==='推定'?'（推定）':v.closeBasis==='前日'?'（前日の時刻から推定）':''):'不明'),v.votes!=null&&v.source==='v5'?'票数 '+v.votes.toLocaleString('ja-JP'):null,v.scratched?.length?'欠車 '+v.scratched.map(x=>x.n+'番 '+x.name).join('・'):null].filter(Boolean).join('・')));
  // 並び（ライン、6.15.0）：予想に大事な材料なので、いつも見えるところに
  if(v.source==='v5'&&(v.lines||v.status==='結果待ち'))c.append(el('p','line',v.lines?'並び '+v.lines.map(g=>g.join('-')).join('／'):'並び：まだ発表されていないか、読めていません'));
  if(v.source==='v5'&&(v.before!=null||v.repaste))c.append(el('p','line'+(v.repasteNow?' due':''),[v.before!=null?(v.before>=0?'締切の'+v.before+'分前のオッズで予想':'締切'+(v.closeBasis!=='公式'?'（推定）':'')+'の'+(-v.before)+'分あとに貼った予想'):null,v.repaste?(v.fetched?'予想し直し':'貼り直し')+v.repaste+'回':null,v.lateRepaste?'締切後の貼り直し'+v.lateRepaste+'回は数えていません':null,v.status==='結果待ち'&&v.left>0?'締切まであと'+v.left+'分':null].filter(Boolean).join('・')));
  const tk=el('div','tickets');
  const winKeys=v.result?.wins?v.result.wins.map(w=>w.k):v.result?.k?[v.result.k]:[];
  for(const t of v.tickets){const b=el('span','ticket'+(winKeys.includes(t.k)?' hit':''),t.k);b.append(el('small',null,t.odds+'倍'));tk.append(b)}
  if(!v.tickets.length)tk.append(el('span','ticket skip',v.outOfScope?'購入なし':'見送り'));
  c.append(tk);
  // 6.7.1：カードは要点だけ（点数・金額・当たる見込み・買う帯）。細かい数字は「くわしく」に入れる
  if(v.P!=null||v.outOfScope)c.append(el('p','line',v.tickets.length?[v.tickets.length+'点・'+yen(v.stake),'当たる見込み '+pct(v.P),v.mode==='来やすい順'?'来やすい順（的中優先）':v.mode==='帯で来やすい順'&&v.band?({堅め:'本命',標準:'中穴',荒れ:'穴'}[v.band]||v.band)+'の配当の組から来やすい順'+(v.band===v.type?'（区分通り）':''):v.band&&v.band!==v.type?'「'+v.band+'」の帯から買う':null,v.vt?.are!=null?'荒れ見込み '+Math.round(100*v.vt.are)+'%':null].filter(Boolean).join('・'):v.outOfScope?'購入候補なし（荒れ専門の運用のため、「'+v.type+'」は買いません。予想と並行記録は残します）':'見送り（前の版の予想）'));
  if(v.result){
    const net=v.back-v.stake;
    const rs=v.result.wins?v.result.wins.map(w=>w.k+'（'+yen(w.pay)+'）').join('・')+'　同着':(v.result.k||'—')+(v.result.pay?'　払戻 '+yen(v.result.pay):'');
    c.append(el('p','line strong','結果 '+rs+(v.status==='対象外'?'　'+(v.reason||''):'　収支 '+signed(net))));
  }
  if(v.resultClass){const k=el('p','line');k.append(document.createTextNode('結果の荒れ具合「'+v.resultClass+'」　'),el('span','chip '+(v.kubunHit?'区分一致':'区分外れ'),v.kubunHit?'区分どおり':'区分と違う'));c.append(k)}
  // くわしく：区分・配当・オッズの物差し、関係表、期待値、天候、見込み
  const more=[];
  if(v.source==='v5'&&(v.by==='1番人気の配当'||v.by==='荒れの見込み')&&v.byValue!=null&&v.bounds){const r=x=>yen(Math.round(x)),p=x=>Math.round(100*x)+'%',B=v.band||v.type,C=v.cuts;
    more.push(v.by==='荒れの見込み'?'荒れの見込み（結果が荒れ寄りになる確率） '+p(v.byValue)+' → 区分「'+v.type+'」（境目 '+p(v.bounds[0])+'・'+p(v.bounds[1])+'）':'1番人気の配当 '+r(v.byValue)+' → 区分「'+v.type+'」（境目 '+r(v.bounds[0])+'・'+r(v.bounds[1])+'）');
    if(C&&v.tickets.length)more.push('「'+B+'」の帯＝払戻の見込み '+(B==='堅め'?r(C[0])+'未満':B==='標準'?r(C[0])+'〜'+r(C[1]):r(C[1])+'以上')+'の組')}
  if(v.source==='v5'&&v.rel?.n){const s=v.rel.share.map(x=>Math.round(100*x)+'%');more.push('「'+v.type+'」のこれまで'+v.rel.n+'R：結果 堅め寄り'+s[0]+'・標準寄り'+s[1]+'・荒れ寄り'+s[2]+'、払戻の中央 '+yen(v.rel.payMed))}
  if(v.outlook&&v.status==='結果待ち')more.push('このレースの結果の見込み：堅め寄り'+v.outlook[0]+'%・標準寄り'+v.outlook[1]+'%・荒れ寄り'+v.outlook[2]+'%');
  if(v.resultClass&&v.cuts)more.push('払戻の境目 '+yen(Math.round(v.cuts[0]))+'・'+yen(Math.round(v.cuts[1]))+'（これ未満が堅め寄り、以上が荒れ寄り）');
  if(v.P!=null&&v.tickets.length)more.push((v.buyProb==='組み合わせ'?'当たる見込みは予想と市場の組み合わせ。':'')+'理論（市場）の'+v.edge.toFixed(2)+'倍');
  if(v.ev!=null&&v.source==='v5'&&v.tickets.length)more.push('期待値（補正つき）100円あたり'+Math.round(100*v.ev)+'円・1つ以上当たる確率'+pct(v.pAny));
  if(v.weather?.sky)more.push('天候 '+v.weather.sky+'・風 '+(v.weather.wind??'—')+'m（予報）');
  if(v.recalc)more.push('今の方式で再現した場合：'+v.recalc.type+'・'+v.recalc.tickets.map(t=>t.k).join(' ')+(v.recalc.hit?'（的中）':''));
  // 区分→人気帯の並行記録（検証用・購入とは別）
  if(v.vt?.set){const z=v.vt,t=z.set.tickets;
    more.push('荒れ見込み '+Math.round(100*z.are)+'%（大穴 '+Math.round(100*z.oana)+'%・上位3組の票 '+Math.round(100*z.top3)+'%。荒れ＝払戻 '+yen(z.yard.a)+'以上、大穴＝'+yen(z.yard.o)+'以上、'+z.basis+'）');
    more.push('区分→人気帯（検証用・購入とは別）：'+(t.length?t.map(x=>x.band+' '+x.k+'（'+x.odds+'倍）').join('・'):'候補なし')+(z.label?'　結果は物差しで「'+z.label+'」'+(t.length?(z.hit?'・的中':'・不的中'):''):''))}
  else if(v.vt?.state==='未判定')more.push('区分→人気帯（検証用）：未判定（'+v.vt.why+'）');
  if(v.version)more.push('予想した版 Ver.'+v.version);
  if(more.length){const d=el('details');d.open=full;d.append(el('summary',null,'くわしく（区分・配当・見込み）'));for(const t of more)d.append(el('p','line',t));c.append(d)}
  if(v.review&&(full||v.status!=='結果待ち')){
    const d=el('details');d.open=full;d.append(el('summary',null,'勝因・敗因'));
    for(const r of v.review){const x=el('div','review');x.append(el('b',null,r.skip?'見送り':r.k+(r.hit?'　的中':'　不的中')));
      x.append(el('div',null,'勝因：'+r.plus));const m=el('div');m.append(el('em',null,'敗因：'),document.createTextNode(r.minus));x.append(m);d.append(x)}
    if(v.next)d.append(el('p','note',v.next));
    c.append(d);
  }
  if(v.ooda){
    const d=el('details');d.append(el('summary',null,'決め方（観察→状況判断→意思決定→実行）'));
    const dl=el('dl');for(const [k,t] of Object.entries(v.ooda)){dl.append(el('dt',null,k),el('dd',null,t))}
    if(v.lead?.length)dl.append(el('dt',null,'よく効いたエンジン'),el('dd',null,v.lead.map(x=>x.name+' '+(100*x.w).toFixed(1)+'%').join('・')));
    d.append(dl);c.append(d);
  }
  if(v.top?.length){
    const d=el('details');d.append(el('summary',null,'予想の上位5組（全組の中で）'));
    const t=el('table');t.innerHTML='<tr><th>組</th><th>予想</th><th>市場</th><th>オッズ</th></tr>';
    for(const x of v.top){const r=el('tr');for(const s of [x.k,pct(x.q),pct(x.pm),x.odds+'倍'])r.append(el('td',null,s));t.append(r)}
    d.append(t);c.append(d);
  }
  return c;
}
// ── 各タブ
// 見出しつきの折りたたみ（6.7.1）：長い説明や表は閉じておき、見出しだけで全体が分かるようにする
function fold(m,title,{open=false}={}){const d=el('details','fold');d.open=open;d.append(el('summary',null,title));const box=el('div');d.append(box);m.append(d);return box}
const jstDay=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString().slice(0,10);
// 実際に買ったレース（Ver.5以降・買い目あり・結果あり）の集計
function tally(list){const x={n:0,hit:0,stake:0,back:0};for(const v of list){if(v.source!=='v5'||!v.tickets.length||!['的中','不的中'].includes(v.status))continue;x.n++;x.hit+=v.status==='的中'?1:0;x.stake+=v.stake;x.back+=v.back}x.net=x.back-x.stake;return x}
// 今日のまとめ（6.7.1）：予想タブのいちばん上に、今日の件数・的中・収支・次の締切
function todayBox(m){
  const day=jstDay(S.now),list=S.races.filter(v=>v.date===day&&v.source==='v5'),T=tally(list),pend=S.pending.filter(v=>v.date===day);
  const now=Date.parse(S.now),next=S.pending.filter(v=>v.close&&Date.parse(v.close)>now).sort((a,b)=>Date.parse(a.close)-Date.parse(b.close))[0];
  const box=el('section','today');box.append(el('h3',null,'今日（'+day.slice(5).replace('-','/')+'）'));
  const nums=el('div','nums three');
  for(const [label,val,cls] of [['買う',list.filter(v=>v.tickets.length).length+'R',''],['的中',T.n?T.hit+'／'+T.n+'R':'—',''],['収支',T.n?signed(T.net):'—',T.n?(T.net>=0?'plus':'minus'):'']]){const b=el('div','num '+cls);b.append(el('b',null,val),el('span',null,label));nums.append(b)}
  box.append(nums);
  box.append(el('p','line',[T.n?'回収率 '+pct(T.back/T.stake):null,'予想 '+list.length+'R',S.fetch?.cfg?.enabled?null:'結果待ち '+pend.length+'R',next?'次の締切 '+hm(next.close)+' '+next.venue+next.round+'R（あと'+ago(Math.round((Date.parse(next.close)-now)/6e4))+'）':null].filter(Boolean).join('・')));
  m.append(box);
}
// 結果の1行（6.7.1）：タップすると詳しいカードを開く（開いた時に作る）
function doneRow(v){
  const d=el('details','prow t-'+(v.type||'')),s=el('summary'),net=v.back-v.stake;
  s.append(el('span','pr',v.venue+' '+v.round+'R'),el('span','chip '+(v.type||''),v.type||'—'),el('span','ptk',v.tickets.map(x=>x.k).join('　')||'—'),
    el('span','chip '+v.status,v.status),el('span','ptime '+(v.status==='対象外'?'':net>=0?'plus':'minus'),v.status==='対象外'?'対象外':signed(net)));
  d.append(s);d.addEventListener('toggle',()=>{if(d.open&&d.childNodes.length===1)d.append(raceCard(v))});return d;
}
function doneList(m){
  const done=S.races.filter(v=>v.status!=='結果待ち');
  if(!done.length){m.append(el('p','empty','まだありません。'));return}
  const days=[...new Set(done.map(v=>v.date))].sort().reverse();
  days.slice(0,14).forEach((day,i)=>{const list=done.filter(v=>v.date===day),T=tally(list);
    const d=el('details','fold day');d.open=i===0;
    d.append(el('summary',null,day.slice(5).replace('-','/')+'　'+list.length+'R'+(T.n?'・的中'+T.hit+'・回収率'+pct(T.back/T.stake)+'・収支'+signed(T.net):'')));
    const sorted=[...list].sort((a,b)=>a.venue.localeCompare(b.venue)||a.round-b.round),bought=sorted.filter(v=>v.tickets.length),other=sorted.filter(v=>!v.tickets.length);
    for(const v of bought)d.append(doneRow(v));
    if(!bought.length)d.append(el('p','empty','買ったレースはありません。'));
    if(other.length){const f=el('details','fold sub');f.append(el('summary',null,'買わなかったレース '+other.length+'R'));f.addEventListener('toggle',()=>{if(f.open&&f.childNodes.length===1)for(const v of other)f.append(doneRow(v))});d.append(f)}
    m.append(d)});
  if(days.length>14)m.append(el('p','note','それより前の'+(days.length-14)+'日分は、成績タブの集計に入っています。'));
}
// 結果待ちを3つに分ける：締切を過ぎた（結果を貼れる）・締切前・締切の時刻が分からない
const ago=min=>min<60?min+'分':Math.floor(min/60)+'時間'+(min%60?min%60+'分':'');
function pendingGroups(){
  const now=Date.parse(S.now),at=v=>v.close?Date.parse(v.close):null;
  const past=S.pending.filter(v=>at(v)!=null&&at(v)<=now),soon=S.pending.filter(v=>at(v)!=null&&at(v)>now),unknown=S.pending.filter(v=>at(v)==null);
  const byClose=(a,b)=>at(a)-at(b)||a.round-b.round;
  return {now,past:past.sort(byClose),soon:soon.sort(byClose),unknown:unknown.sort((a,b)=>a.venue.localeCompare(b.venue)||a.round-b.round)};
}
// 1レース1行。タップすると、その場で詳しい内容が開く（別の画面には移らない）
function pendingRow(v,now){
  const d=el('details','prow t-'+(v.type||'')),s=el('summary');
  const t=v.close?Date.parse(v.close):null,est=v.closeBasis&&v.closeBasis!=='公式'?'（推定）':'';
  const time=t==null?el('span','ptime','締切 不明'):t<=now?el('span','ptime past','締切 '+hm(v.close)+est+'・'+ago(Math.round((now-t)/6e4))+'前'):el('span','ptime soon','締切 '+hm(v.close)+est+'・あと'+ago(Math.round((t-now)/6e4)));
  s.append(el('span','pr',v.venue+' '+v.round+'R'),el('span','chip '+(v.type||''),v.type||'—'),el('span','ptk',v.tickets.map(x=>x.k).join('　')||(v.outOfScope?'購入なし':'見送り')),time);
  if(v.repasteNow)s.append(el('span','chip 貼り直し','貼り直しどき'));
  d.append(s,raceCard(v));return d;
}
function pendingBlock(m,{withPaste=true}={}){
  const G=pendingGroups();
  const sum=el('div','pendsum');
  sum.append(el('span','pnum past',String(G.past.length)),el('span',null,'R 結果を貼れる'),el('span','pnum soon',String(G.soon.length)),el('span',null,'R 締切前'),
    ...(G.unknown.length?[el('span','pnum',String(G.unknown.length)),el('span',null,'R 締切の時刻が不明')]:[]));
  m.append(sum);
  if(G.past.length){
    m.append(el('h3',null,'結果を貼れるレース（締切を過ぎました）'));
    if(withPaste)m.append(el('p','note','KEIRIN.JPの「結果詳細」を開いて、上の貼り付け欄に貼ってください。何レース分でもまとめて貼れます。'));
    const venues=[...new Set(G.past.map(v=>v.venue))];
    for(const ven of venues){const a=G.past.filter(v=>v.venue===ven);
      m.append(el('p','pvenue',ven+'　'+a.map(v=>v.round+'R').join('・')));
      for(const v of a)m.append(pendingRow(v,G.now))}
  }
  if(G.soon.length){m.append(el('h3',null,'締切前のレース（締切が近い順）'));for(const v of G.soon)m.append(pendingRow(v,G.now))}
  if(G.unknown.length){m.append(el('h3',null,'締切の時刻が分からないレース'));
    m.append(el('p','note','その場のほかのレースの結果か、前日の記録が入ると、締切の時刻を推定します。'));for(const v of G.unknown)m.append(pendingRow(v,G.now))}
  m.append(el('p','note','結果待ちのレースは、結果表を貼るまでここに残ります。1行をタップすると詳しい内容が開きます。'));
}
// 自動取得（6.9.0）：入・切と状態。予想タブでは短く、保存タブではくわしく
function fetchBox(m,full){
  const F=S.fetch;if(!F)return;
  const box=el('div','card fetchbox'+(F.cfg.enabled?' on':''));
  const head=el('p',null);head.append(el('b',null,'自動取得：'+(F.cfg.enabled?'入':'切')),' '+F.site);box.append(head);
  if(F.cfg.enabled){
    const T=F.today;box.append(el('p','note','今日 '+T.races+'R（締切が分かった '+T.withClose+'R）・予想 '+T.predicted+'R・結果 '+T.results+'R'+(F.next?'・次 '+hm(F.next.at)+(F.next.race?' '+F.next.race:''):'')+(F.pausedUntil&&Date.parse(F.pausedUntil)>Date.now()?'・'+hm(F.pausedUntil)+'まで休み':'')));
    const e=F.errors[0];if(e&&Date.now()-Date.parse(e.at)<3*3600e3)box.append(el('p','msg due','直近の失敗：'+e.text));
    if(F.fill?.left)box.append(el('p','note','並び・着順が抜けていたレースを、手のあいた時に補っています（残り '+F.fill.left+'R）'));
    if(F.cross?.n)box.append(el('p','note','貼り付けとの照らし合わせ：'+F.cross.n+'件のうち一致 '+F.cross.same+'件'));
  }else box.append(el('p','note','入れると、出走表・並び予想・3連複オッズ・結果を自動で取り、締切の'+F.cfg.leadFirst+'分前に予想、'+F.cfg.leadLast+'分前に最新のオッズで予想し直します。荒れのレースはおすすめに並びます（貼り付けもこれまでどおり使えます）。'));
  const row=el('div','btnrow');
  const tg=el('button','btn '+(F.cfg.enabled?'ghost':'shu'),F.cfg.enabled?'切にする':'入れる');
  tg.onclick=async()=>{tg.disabled=true;try{const r=await api.fetchSet({enabled:!F.cfg.enabled});S=r.summary;render();toast('自動取得を'+(r.fetch.cfg.enabled?'入':'切')+'にしました')}catch(e){toast(e.message)}finally{tg.disabled=false}};
  row.append(tg);
  if(F.cfg.enabled){const go=el('button','btn','今すぐ取りに行く');go.onclick=async()=>{go.disabled=true;go.textContent='取りに行っています…';try{const r=await api.fetchRun();S=r.summary;render();toast('取りに行きました')}catch(e){toast(e.message)}finally{go.disabled=false;go.textContent='今すぐ取りに行く'}};row.append(go)}
  box.append(row);
  if(full){
    const nt=el('button','btn ghost',F.cfg.notify?'おすすめの通知：入（切にする）':'おすすめの通知：切（入れる）');
    nt.onclick=async()=>{nt.disabled=true;try{const r=await api.fetchSet({notify:!F.cfg.notify});S=r.summary;render()}catch(e){toast(e.message)}finally{nt.disabled=false}};const r2=el('div','btnrow');r2.append(nt);box.append(r2);
    box.append(el('p','note','通知は、ターマックスの追加アプリ「Termux:API」を入れたときだけ届きます（無ければ通知なしで動きます）。取りに行くのは間隔'+Math.round(F.cfg.gapMs/1000)+'秒以上・1日'+F.cfg.dailyMax+'回まで（今日 '+(F.count?.n||0)+'回）。読み取れなかったページは見本として残し、ドライブの控えにも入れます。'));
    if(F.events?.length){const ul=el('ul','plain');for(const x of F.events.slice(0,10))ul.append(el('li',null,hm(x.at)+' '+x.kind+'：'+x.text));box.append(ul)}
  }
  m.append(box);
}
// 6.12.0：わかりやすく・見やすく・シンプルに。自動取得が入なら、貼り付け欄は下に折りたたみ、上は「今日・おすすめ・結果待ち（買ったレース）」だけ
const auto=()=>!!S.fetch?.cfg?.enabled;
function autoLine(m){
  const F=S.fetch;if(!F?.cfg?.enabled)return;
  const p=el('p','autoline');p.append(el('b',null,'自動取得：入'),' '+(F.next?'次 '+hm(F.next.at)+(F.next.race?' '+F.next.race:'')+' ':'')+'（入・切は保存タブ）');m.append(p);
  const e=F.errors?.[0];if(e&&Date.now()-Date.parse(e.at)<3*3600e3)m.append(el('p','msg due','直近の失敗：'+e.text));
  // 6.15.0：入力の抜け（並びなど）。補っている間は、その残りも
  const H=S.health;if(H?.ng?.length)m.append(el('p','msg due','自動取得で抜けている項目：'+H.ng.join('・')+(H.left?'（結果のページから補っています。残り '+H.left+'R）':'')));
  // 6.12.3：サーバーが止まっていた間（その間に締切が来たレースは予想できない）
  const sp=S.server?.stops?.[0];if(sp&&Date.now()-Date.parse(sp.to)<12*3600e3)m.append(el('p','msg due','サーバーが止まっていました：'+hm(sp.from)+'〜'+hm(sp.to)+'（約'+sp.min+'分・'+sp.how+'）。この間に締切のレースは予想できていません。'));
}
// 結果待ちのうち、買ったレースだけを1行ずつ（締切が近い順）。買っていないレースは数だけ
function boughtPending(m){
  const now=Date.parse(S.now),at=v=>v.close?Date.parse(v.close):Infinity,b=S.pending.filter(v=>v.tickets.length).sort((a,c)=>at(a)-at(c)),rest=S.pending.length-b.length;
  m.append(el('h2',null,'結果待ち（買ったレース '+b.length+'R）'));
  if(!b.length)m.append(el('p','empty','買ったレースの結果待ちはありません。'));
  for(const v of b)m.append(pendingRow(v,now));
  if(rest)m.append(el('p','note','買っていないレースの結果待ち '+rest+'R（'+(auto()?'結果は自動で入ります':'結果タブで貼れます')+'）'));
}
function yoso(m){
  if(!auto())m.append(pasteBox('チャリロトの「出走表詳細」と「オッズ表詳細」のページを全部コピーして貼ってください（1枚ずつでも、まとめてでも）。'));
  const lm=lastMessage();if(lm)m.append(lm);
  todayBox(m);
  if(auto())autoLine(m);else fetchBox(m,false);
  if(last?.kind==='予想')for(const it of last.items)if(it.state==='予想'||it.state==='更新'){m.append(el('h2',null,it.state==='更新'?'いま予想し直したレース':'いま出た予想'));m.append(raceCard(it.race,{full:true}))}
  const due=S.fetch?.cfg?.enabled?[]:S.pending.filter(v=>v.repasteNow);
  if(due.length){m.append(el('h2',null,'貼り直しどき（締切が近い順）'));m.append(el('p','note','早い時刻のオッズのままの予想です。いまのオッズ表を貼ると、締切直前のオッズで予想し直します。'));
    for(const v of [...due].sort((a,b)=>a.left-b.left))m.append(raceCard(v))}
  if(S.drafts.length){m.append(el('p','note','受け取り途中：'+S.drafts.map(d=>d.id.replace(/\|/g,' ')+'（'+(d.has.join('・')||'なし')+'を受け取り済み）').join('、')));
    for(const d of S.drafts.filter(x=>x.error))m.append(el('p','msg due',d.id.replace(/\|/g,' ')+'：読み取れませんでした（'+d.error+'）'))}
  m.append(el('h2',null,'おすすめ（買うレース）'));
  if(!S.recommend.length)m.append(el('p','empty',auto()?'まだありません。締切の'+S.fetch.cfg.leadFirst+'分前に予想し、荒れのレースをここに出します。':'まだありません。出走表とオッズ表を貼ると（保存タブで自動取得を入れると自動で）、ここに出ます。'));
  for(const v of S.recommend)m.append(raceCard(v));
  // 荒れ専門の運用（6.8.0）：堅め・標準のレースは購入候補に出さず、予想だけを折りたたんで残す
  const outs=S.pending.filter(v=>v.outOfScope&&v.close&&Date.parse(v.close)>Date.parse(S.now));
  if(outs.length){const box=fold(m,'買わないレース（堅め・標準）'+outs.length+'R');box.append(el('p','note','荒れ専門の運用のため買いません。予想は記録して、学習に使います。'));for(const v of outs)box.append(pendingRow(v,Date.parse(S.now)))}
  if(auto())boughtPending(m);
  else{m.append(el('h2',null,'結果待ち（'+S.pending.length+'R）'));
    if(!S.pending.length)m.append(el('p','empty','結果待ちはありません。'));else pendingBlock(m,{withPaste:false});
    if(pendingGroups().past.length)m.append(el('p','note','結果表は「結果」タブに貼ってください。'))}
  if(auto()){const box=fold(m,'手で貼るとき（出走表・オッズ表）');box.append(pasteBox('チャリロトの「出走表詳細」と「オッズ表詳細」のページを全部コピーして貼ってください（自動取得が入なら、ふだんは要りません）。'))}
}
function kekka(m){
  if(!auto())m.append(pasteBox('KEIRIN.JPの「結果詳細」のページを全部コピーして貼ってください（何レース分でもまとめて照合できます）。'));
  const lm=lastMessage();if(lm)m.append(lm);
  if(last?.kind==='結果'){m.append(el('h2',null,'いま照合した結果'));for(const it of last.items)if(it.race)m.append(raceCard(it.race,{full:true}))}
  if(auto())boughtPending(m);
  else{m.append(el('h2',null,'結果待ち（'+S.pending.length+'R）'));if(!S.pending.length)m.append(el('p','empty','結果待ちはありません。'));else pendingBlock(m)}
  m.append(el('h2',null,'これまでの結果（日ごと）'));
  m.append(el('p','note','買ったレースを並べます。1行をタップすると買い目・勝因・敗因が開きます。'));
  doneList(m);
  if(auto()){const box=fold(m,'手で貼るとき（KEIRIN.JPの結果表）');box.append(pasteBox('KEIRIN.JPの「結果詳細」のページを全部コピーして貼ってください（自動取得が入なら、ふだんは要りません）。'))}
}
function seiseki(m0){
  const L=S.stats.live;let m=m0;
  // 6.7.1：成績のまとめを先頭に。細かい表やグラフは見出しごとに折りたたむ
  m.append(el('h2',null,'成績のまとめ（実際の予想）'));
  const nums=el('div','nums');
  for(const [label,val,cls] of [['的中',L.hit+'／'+L.n+'R',''],['回収率',L.stake?pct(L.roi):'—',''],['投資',yen(L.stake),''],['収支',signed(L.net),L.net>=0?'plus':'minus']]){const b=el('div','num '+cls);b.append(el('b',null,val),el('span',null,label));nums.append(b)}
  m.append(nums);
  if(L.skip)m.append(el('p','note','購入なし '+L.skip+'R（荒れ専門の運用で買わない区分と、前の版の見送り。買っていないので、的中・回収率には入れていません）'));
  // 版ごとの成績（6.7.1）：買い方や区分を変えた効果を、実際のお金で見る
  if(S.byVersion?.length){const B=S.byVersion,cur=B.slice(0,2),old=B.slice(2),sum=a=>a.reduce((x,y)=>({n:x.n+y.n,hit:x.hit+y.hit,stake:x.stake+y.stake,back:x.back+y.back}),{n:0,hit:0,stake:0,back:0});
    m.append(el('h3',null,'版ごとの成績'));
    const t=el('table');t.innerHTML='<tr><th>版</th><th>的中</th><th>回収率</th><th>収支</th></tr>';
    const rows=[...cur.map(x=>['Ver.'+x.ver,x]),...(old.length?[['Ver.'+old.at(-1).ver+'〜'+old[0].ver,sum(old)]]:[])];
    for(const [name,x] of rows){const r=el('tr');for(const z of [name,x.hit+'／'+x.n+'R',x.stake?pct(x.back/x.stake):'—',signed(x.back-x.stake)])r.append(el('td',null,z));t.append(r)}
    m.append(t);m.append(el('p','note','Ver.6.10から区分の決め方（荒れの見込み）、Ver.6.13から買い方（中穴の配当の組を2点）、Ver.6.15から買う帯（区分通り＝荒れのレースは穴の配当の組だけ）が変わりました。'))}
  // 買う帯の見比べ（6.15.0）：買う帯は区分通り。ほかの帯ならどうだったかを、購入とは別の試算で見せる
  if(S.bandCompare?.rows?.some(x=>x.all.n)){const B=S.bandCompare,box=fold(m,'買う帯の見比べ（'+B.rows.map(x=>({荒れ:'穴',標準:'中穴',堅め:'本命'}[x.band])+' '+(x.all.stake?Math.round(100*x.all.back/x.all.stake)+'%':'—')).join('・')+'）');
    const t=el('table');t.innerHTML='<tr><th>買う組</th><th>これまで全部</th><th>Ver.6.15から</th></tr>';
    for(const x of B.rows){const r=el('tr'),g=y=>y.n?y.hit+'／'+y.n+'R・'+pct(y.stake?y.back/y.stake:0):'—';for(const z of [x.name+(x.band===B.own?'（今）':''),g(x.all),g(x.since)])r.append(el('td',null,z));t.append(r)}
    box.append(t,el('p','note','荒れの区分のレースを、同じ点数で別の配当の組から買っていたらどうだったか（的中・回収率）。実際に買っているのは「区分通り」だけです。各レースより前の記録だけで計算した試算です。'))}
  // 取り込み方ごとの成績と照らし合わせ（6.9.1）
  if(S.bySource?.length>1||S.bySource?.some(x=>x.src==='自動取得')){m.append(el('h3',null,'取り込み方ごとの成績'));
    const t=el('table');t.innerHTML='<tr><th>取り込み</th><th>的中</th><th>回収率</th><th>収支</th></tr>';
    for(const x of S.bySource){const r=el('tr');for(const z of [x.src,x.hit+'／'+x.n+'R',x.stake?pct(x.back/x.stake):'—',signed(x.back-x.stake)])r.append(el('td',null,z));t.append(r)}
    m.append(t);m.append(el('p','note','自動取得は締切5分前のオッズで予想し直します。貼り付けは貼った時刻のオッズです。'))}
  if(S.crossChecks?.n){const c=S.crossChecks;m.append(el('p','note','照らし合わせ（同じレースを貼り付けと自動取得の両方で取り込んだもの）：'+c.n+'件のうち出走表の値が一致 '+c.same+'件'+(c.recent.length?'。違い：'+c.recent.map(x=>x.id.replace(/\|/g,' ')+'（'+x.diffs.slice(0,2).join('、')+'）').join('／'):'')))}
  if(S.postChecks?.length){const P=S.postChecks,ok=P.filter(a=>a.done&&a.ok).length,ng=P.filter(a=>a.done&&!a.ok).length,wait=P.filter(a=>!a.done).length;
    const box=fold(m,'変更の確かめ（合格'+ok+'・不合格'+ng+(wait?'・確かめ中'+wait:'')+'）');
    for(const a of P){const m=box;const p=el('div','log hyp');p.append(el('span','chip '+(a.done?(a.ok?'v-採用':'v-棄却'):'v-保留'),a.done?(a.ok?'前より悪くない':'前より悪い'):'確かめ中'));
      p.append(document.createTextNode(' '+a.change));p.append(el('small',null,a.done?'新しい結果'+a.fresh+'Rで判定（悪い時は探索ループが戻す案を試します）':'変えた後の新しい結果 '+a.fresh+'／'+a.need+'R（'+a.need+'Rで前と比べます）'));m.append(p)}
    m.append(el('p','note','版の更新で変えたやり方は、変えた後の新しい20Rで前と比べます。'))}

  if(S.money){const M=S.money,Y=x=>(x<0?'−':'+')+Math.abs(Math.round(x)).toLocaleString('ja-JP')+'円';
    m=fold(m0,'資金管理（期待値と確率から）');
    m.append(el('p','note','固定は1点100円と見送りなし（1レース1点以上）。点数は変数で、探索ループが決めます。ここでは、収支がどれだけ散らばり、どれだけ減りうるかを確率で示します（その時点より前の記録だけで計算）。'));
    if(M.plan){const P=M.plan;m.append(el('h3',null,'今日の結果待ち（'+P.races+'R・投資'+P.stake.toLocaleString('ja-JP')+'円）'));
      m.append(el('p','line','1つ以上当たる確率 '+pct(P.pAny)+'・プラスになる確率 '+pct(P.pPlus)));
      m.append(el('p','line','収支の見込み 平均'+Y(P.mean)+'（90%の範囲 '+Y(P.q05)+'〜'+Y(P.q95)+'）'))}
    if(M.ahead){const A=M.ahead;m.append(el('h3',null,'今の買い方を'+A.n+'R続けた場合'));
      m.append(hBars([{label:'悪い時（下から5%）',value:Math.abs(A.q05),cls:A.q05<0?'minus':'plus'},{label:'平均',value:Math.abs(A.mean),cls:A.mean<0?'minus':'plus'},{label:'良い時（上から5%）',value:Math.abs(A.q95),cls:A.q95<0?'minus':'plus'}],{format:(v,it)=>(it.cls==='minus'?'−':'+')+Math.round(v).toLocaleString('ja-JP')+'円'}));
      m.append(el('p','line','プラスになる確率 '+pct(A.pPlus)+'・途中の落ち込みは95%の確率で'+Math.round(A.dd95).toLocaleString('ja-JP')+'円以内（資金の目安）'))}
    const L=M.live,R=M.recalc;
    m.append(el('h3',null,'これまで'));
    m.append(el('p','line','実際の予想 '+L.n+'R：収支'+Y(L.net)+'・最大の落ち込み'+Math.round(L.maxDrawdown).toLocaleString('ja-JP')+'円・最長の連続不的中'+L.longestMiss+'R'+(L.ci?'・回収率の95%の範囲 '+pct(L.ci[0])+'〜'+pct(L.ci[1]):'')));
    m.append(el('p','line','今の買い方で予想し直すと '+R.n+'R：回収率'+pct(R.stake?R.back/R.stake:0)+(R.ci?'（95%の範囲 '+pct(R.ci[0])+'〜'+pct(R.ci[1])+'）':'')+'・最大の落ち込み'+Math.round(R.maxDrawdown).toLocaleString('ja-JP')+'円'));
    if(M.kelly?.tickets){const K=M.kelly;m.append(el('h3',null,'ケリー基準（賭け金の決め方）'));
      m.append(el('p','line','直近の買い目'+K.tickets+'点のうち、期待値が1倍を超えるのは'+K.plus+'点（平均'+K.mean.toFixed(2)+'倍）。'));
      m.append(el('p','note',K.plus?'期待値が1倍を超える買い目があります。決まり（1点100円）の中で、その買い目を選ぶ案を探索ループが確かめます。':'期待値が1倍を超える買い目が無いため、ケリー基準では賭け金を増やす根拠はありません。点数を増やすと的中率は上がりますが、損失も増えます。'))}
  }
  if(S.kubun?.n){const K=S.kubun,T3=['堅め','標準','荒れ'];
    m=fold(m0,'①区分の当たり外れ・区分と配当の関係');
    m.append(el('p','note','結果の荒れ具合＝3連複の払戻を、それまでの記録で3等分した位置（堅め寄り・標準寄り・荒れ寄り）。区分と同じなら「一致」。'));
    m.append(el('p','line','一致：全記録 '+K.ok+'/'+K.n+'R（'+pct(K.ok/K.n)+'）・実際の予想 '+K.live.ok+'/'+K.live.n+'R（'+pct(K.live.n?K.live.ok/K.live.n:0)+'）　見込み '+pct(K.exp/K.n)+'・でたらめに分けた場合 33.3%'));
    m.append(barChart(T3.map((t,i)=>({label:t,values:[0,1,2].map(j=>({v:K.M[i][j],cls:['s3','s2','s1'][j]})),note:K.M[i][i]+'/'+K.M[i].reduce((a,b)=>a+b,0)})),{format:v=>String(Math.round(v))}));
    const lg=el('div','legend');lg.append(el('span','key s3','堅め寄り'),el('span','key s2','標準寄り'),el('span','key s1','荒れ寄り'));m.append(lg);
    m.append(el('p','note','オッズから考えても、一致は半分前後が上限です（堅めのレースでも荒れることがあるため）。判定は下の「検証の判定」に出ます。'));
    // 区分と配当の関係（6.7.0）：区分の割合・結果の割合・払戻の中央・買う帯
    if(K.rel?.some(x=>x.n)){m.append(el('h3',null,'区分と配当の関係'));
      m.append(el('p','note','区分ごとの、レースの割合・結果の割合（左から堅め寄り・標準寄り・荒れ寄り）・払戻の中央・買う帯。買う帯は区分と同じです（区分通り。Ver.6.15から）。'));
      const t=el('table');t.innerHTML='<tr><th>区分</th><th>割合</th><th>結果の割合</th><th>払戻</th><th>買う帯</th></tr>';
      for(const x of K.rel){const tr=el('tr');tr.append(el('td',null,x.type),el('td',null,Math.round(100*x.ratio)+'%'),el('td',null,x.share?x.share.map(y=>Math.round(100*y)).join('・')+'%':'—'),el('td',null,x.payMed!=null?yen(x.payMed):'—'),el('td',null,x.buy));t.append(tr)}
      m.append(t)}
    // 区分・配当・オッズの物差し（6.7.0）
    if((K.scale?.by==='1番人気の配当'||K.scale?.by==='荒れの見込み')&&K.scale.rows?.length){const pr=K.scale.by==='荒れの見込み',r=x=>x==null?'—':yen(x),rt=x=>x==null?'—':pr?Math.round(100*x)+'%':yen(x);
      m.append(el('h3',null,pr?'区分と配当の物差し':'区分と配当の物差し（円）'));
      m.append(el('p','note',(pr?'区分は荒れの見込み（結果が荒れ寄りになる確率。Ver.6.10から）':'区分は1番人気の配当（いちばん低いオッズ×100円）')+'、結果は払戻で見ます。どちらも同じ車立ての過去レースを3等分した境目で、左の値未満が堅め（堅め寄り）、右の値以上が荒れ（荒れ寄り）です。'));
      const t=el('table');t.innerHTML='<tr><th>車立て</th><th>区分</th><th>結果</th></tr>';
      for(const x of K.scale.rows){const tr=el('tr');tr.append(el('td',null,x.field+'車'),el('td',null,x.typeCuts?rt(x.typeCuts[0])+'｜'+rt(x.typeCuts[1]):'—'),el('td',null,x.payCuts?r(x.payCuts[0])+'｜'+r(x.payCuts[1]):'—'));t.append(tr)}
      m.append(t)}
  }
  const PD=S.pdca,C=PD.check;
  // 区分→人気帯の並行記録（検証用・6.8.0）
  if(S.vt?.yard?.length){const V=S.vt;m=fold(m0,'並行記録（区分→人気帯・検証用）');
    m.append(el('p','note','購入候補とは別に、区分を先に決め、堅めは上位人気帯・標準は中位人気帯・荒れは穴・大穴の帯から、市場より来やすいと見た組を最大3点記録して比べます。帯は払戻の水準（オッズ×100円）で分けるので、同じオッズは同じ帯です。合う組がなければ候補なし。'));
    m.append(el('h3',null,'結果の物差し（固定）'));
    m.append(el('p','note','同じ組の過去の払戻の下位25％＝堅め、中央50％＝標準、上位25％＝荒れ（うち上位5％＝大穴）。組の記録が30Rに足りなければ、同じ車立て→全体で出します。'));
    const t1=el('table');t1.innerHTML='<tr><th>組</th><th>境目</th><th>実際（堅・標・穴・大穴）</th></tr>';
    for(const y of V.yard.filter(y=>y.n>=3)){const r=el('tr');r.append(el('td',null,y.key+' '+y.n+'R'),el('td',null,y.cuts?yen(y.cuts.k)+'｜'+yen(y.cuts.a)+'｜'+yen(y.cuts.o):'—'),el('td',null,y.labeled?y.share.join('・'):'—'));t1.append(r)}
    m.append(t1);
    m.append(el('h3',null,'荒れ見込みの確かさ'));
    m.append(el('p','note','見込みの幅ごとに、実際に荒れ（物差しの上位25％）だった割合。外れ具合：見込み '+(V.brier.model??0).toFixed(3)+'、いつも同じ割合（'+pct(V.base||0)+'）と言った場合 '+(V.brier.base??0).toFixed(3)+'（小さいほど良い。下回れば見込みに力がある）。見分ける力（0.5＝見分けられない、1＝完全）：'+(V.auc?.cal!=null?V.auc.cal.toFixed(3):'—')+'。'));
    const t2=el('table');t2.innerHTML='<tr><th>見込み</th><th>R</th><th>実際</th></tr>';
    for(const c of V.cal.filter(c=>c.n)){const r=el('tr');r.append(el('td',null,Math.round(100*c.lo)+'〜'+Math.min(100,Math.round(100*c.hi))+'%'),el('td',null,String(c.n)),el('td',null,pct(c.real)));t2.append(r)}
    m.append(t2);
    for(const [src,title] of [['recalc','設定ごとの成績（再現：各レースより前の結果だけで作り直した試算）'],['live','設定ごとの成績（実際の並行記録：'+V.liveN+'R）']]){
      m.append(el('h3',null,title));if(src==='live'&&!V.liveN){m.append(el('p','note','Ver.6.8.0で予想したレースから記録します。'));continue}
      const t3=el('table');t3.innerHTML='<tr><th>区分・設定</th><th>候補</th><th>的中</th><th>回収率</th></tr>';
      for(const ty of ['堅め','標準','荒れ']){const X=V[src][ty];if(!X?.n)continue;
        const c=X.current,r0=el('tr');r0.append(el('td',null,ty+'（今の買い方）'),el('td',null,X.n+'R'),el('td',null,c.hit+'R'),el('td',null,c.roi!=null?pct(c.roi):'—'));t3.append(r0);
        for(const s of X.sets)for(const [b,x] of Object.entries(s.bands)){const r=el('tr');r.append(el('td',null,'　'+s.name+'・'+b),el('td',null,x.races+'R・'+x.pts+'点'),el('td',null,x.hit+'点'),el('td',null,pct(x.roi)+(x.hold?'（評価保留）':'')));t3.append(r)}
        if(X.sets.every(s=>!Object.keys(s.bands).length)){const r=el('tr');r.append(el('td',null,'　どの設定も'),el('td',null,'候補なし'),el('td',null,'—'),el('td',null,'—'));t3.append(r)}}
      m.append(t3)}
    m.append(el('p','note','評価保留＝候補を出したレースが30Rに足りない。割合（荒れ・大穴）は予想に使う境界の変数で、物差しは動かしません。結果がたまるまで、購入候補には連動させません。'))}
  m=fold(m0,'計画・実行・評価・改善');
  m.append(el('h3',null,'計画（目標とKPI）'));
  const t=el('table');t.innerHTML='<tr><th>目標</th><th>計画</th><th>実績</th><th>評価</th></tr>';
  for(const k of PD.plan){const r=el('tr');for(const s of [k.name,k.plan,k.actual,k.check])r.append(el('td',null,s));t.append(r)}
  m.append(t);
  m.append(el('p','note','計画は人が決めた数字ではなく、理論（市場のオッズから出した確率）が基準です。予想の確率は、市場より高い組を選ぶため選んだ買い目では高めに出るので、並べて示します。貼る時刻＝前後のレースの締切の間隔。'));
  m.append(el('h3',null,'実行'));
  m.append(el('p','note','予想'+PD.do.predictions+'R・確定'+PD.do.settled+'R・結果待ち'+PD.do.pending+'R・予想し直し'+PD.do.repaste+'R'));
  m.append(el('h3',null,'評価：計画と実績の差（原因ごと）'));
  if(C.totals.n){
    m.append(hBars(C.causes.map(c=>({label:c.name,value:Math.abs(c.yen),cls:c.yen<0?'minus':'plus'})),{format:(v,it)=>(it.cls==='minus'?'−':'+')+Math.round(v).toLocaleString('ja-JP')+'円'}));
    m.append(el('p','note','判定：'+C.causes.filter(c=>c.judge).map(c=>c.name+'【'+c.judge.v+'】').join('・')));
    m.append(el('p','note','実績の払戻＝計画の払戻＋的中のずれ＋オッズの下がり。朱色は計画より少ない分、緑は多い分。'));
    m.append(el('h3',null,'区分別の的中：計画と実績'));
    m.append(barChart(C.types.map(x=>({label:x.type,values:[{v:x.planHits,cls:'s2'},{v:x.hits,cls:'s1'}],note:x.hits+'/'+x.n+'R'})),{format:v=>v.toFixed(1)}));
    const k=el('div','legend');k.append(el('span','key s2','理論（市場の確率の合計）'),el('span','key s1','実績'));m.append(k);
    const dt=el('table');dt.innerHTML='<tr><th>日</th><th>的中／計画</th><th>回収率／計画</th><th>いちばん大きい差</th></tr>';
    for(const d of [...C.days].reverse().slice(0,10)){const r=el('tr');for(const z of [d.date.slice(5).replace('-','/'),d.hits+'／'+d.planHits.toFixed(1)+'（'+d.n+'R）',pct(d.stake?d.back/d.stake:0)+'／'+pct(d.stake?d.plan/d.stake:0),d.cause])r.append(el('td',null,z));dt.append(r)}
    m.append(dt);
  }else m.append(el('p','empty','結果が入ると、計画との差を原因ごとに分けます。'));
  m.append(el('h3',null,'検証の判定（仮説ごと）'));
  for(const h of PD.hyp){const d=el('div','log hyp');d.append(el('span','chip v-'+h.v,h.v),document.createTextNode(' '+h.text));d.append(el('small',null,h.n+'・'+h.why));m.append(d)}
  m.append(el('p','note','判定：採用＝根拠が十分／条件付き採用＝前提つき、または多くの検定の中の1つとして割り引く／保留＝偶然と区別できない／棄却＝反対の結果／追加調査＝データ不足。基準は5%を仮説の数で割った値です。'));
  m.append(el('h3',null,'改善（次の計画へ）'));
  for(const a of PD.actions){const p=el('div','log');p.append(el('span','cat',a.who),document.createTextNode(a.text));m.append(p)}
  for(const a of PD.act)m.append(el('p','note','・'+a));
  const F=PD.focus,names={basis:'帯の確率',gami:'取りガミ防止',bands:'帯の境目',tau:'買う基準',pts:'★ごとの点数'};
  m.append(el('p','note','探索ループの重点（証拠が強い原因ほど多く試す）'));
  m.append(barChart(Object.entries(F).map(([k,v])=>({label:names[k],value:v})),{format:v=>v.toFixed(1)}));
  m=fold(m0,'グラフ（収支の推移・区分別・自信度別・日別）');
  m.append(el('h3',null,'収支の推移'));
  const cv=S.stats.curve;
  const first=cv.findIndex(x=>x.live!==0);
  m.append(lineChart([{name:'Ver.5以降の予想',cls:'s1',start:first<0?0:Math.max(0,first-1),values:first<0?[]:cv.slice(Math.max(0,first-1)).map(x=>x.live)},
    {name:'今の方式で再現（参考）',cls:'s2',values:cv.map(x=>x.recalc)},{name:'Ver.4の実績',cls:'s3',values:cv.map(x=>x.v4)}]));
  m.append(el('p','note','「再現（参考）」は、引き継いだ記録も今の方式で予想時点から作り直した試算です（実際に買った成績ではありません）。'));
  const by=S.stats.byType,anyLive=Object.values(by).some(x=>x.n);
  const RT=S.stats.recType,RS=S.stats.recStar,two=(a,b,f)=>[{v:a.n?f(a):0,cls:'s1'},{v:b.n?f(b):0,cls:'s2'}];
  const keyNote=el('div','legend');for(const [c,t] of [['s1','Ver.5以降の予想'],['s2','今の方式で再現（参考）']]){keyNote.append(el('span','key '+c,t))}
  m.append(el('h3',null,'区分別の的中率'));
  m.append(barChart(Object.entries(by).map(([k,x])=>({label:k,values:two(x,RT[k],g=>g.hit/g.n),note:x.hit+'/'+x.n+'R・'+RT[k].hit+'/'+RT[k].n+'R'})),{format:v=>pct(v)}));
  m.append(keyNote.cloneNode(true));
  m.append(el('h3',null,'区分別の回収率'));
  m.append(barChart(Object.entries(by).map(([k,x])=>({label:k,values:two(x,RT[k],g=>g.stake?g.back/g.stake:0)})),{format:v=>pct(v)}));
  m.append(keyNote.cloneNode(true));
  m.append(el('h3',null,'自信度別の的中率'));
  m.append(barChart(S.stats.byStar.map((x,i)=>({label:'★'+x.s,values:two(x,RS[i],g=>g.hit/g.n),note:x.hit+'/'+x.n+'・'+RS[i].hit+'/'+RS[i].n})),{format:v=>pct(v)}));
  m.append(keyNote.cloneNode(true));
  m.append(el('h3',null,'自信度別の回収率'));
  m.append(barChart(S.stats.byStar.map((x,i)=>({label:'★'+x.s,values:two(x,RS[i],g=>g.stake?g.back/g.stake:0),note:'投資'+yen(x.stake)+'・'+yen(RS[i].stake)})),{format:v=>pct(v)}));
  m.append(el('p','note','自信度★の元は「'+(S.learning?.pol?.starBasis||'期待値')+'」（5.13.0から。それより前に記録した予想の★は「有利さ」）。予想し直しの棒は、今の元で★を付け直した成績です。'));
  if(!anyLive)m.append(el('p','note','予想の結果が入ると、朱色の棒が埋まっていきます。'));
  m.append(el('h3',null,'日別の回収率と収支'));
  const D=S.stats.daily.slice(-10);
  if(D.length){m.append(barChart(D.map(x=>({label:x.date.slice(5).replace('-','/'),values:[{v:x.stake?x.back/x.stake:0,cls:'s1'},{v:x.rstake?x.rback/x.rstake:0,cls:'s2'}],note:x.n?signed(x.net):'—'})),{format:v=>pct(v)}));
    const t=el('table');t.innerHTML='<tr><th>日</th><th>Ver.5以降の予想</th><th>再現（参考）</th></tr>';
    for(const x of [...D].reverse()){const r=el('tr');for(const z of [x.date.slice(5).replace('-','/'),x.n?x.hit+'/'+x.n+'R・'+signed(x.net):'—',x.rhit+'/'+x.rn+'R・'+signed(x.rnet)])r.append(el('td',null,z));t.append(r)}
    m.append(t);m.append(keyNote.cloneNode(true))}
  m=fold(m0,'比べる（Ver.5以降・再現・Ver.4）');
  const R=S.stats.recalc,V=S.stats.v4,tt=el('table');
  tt.innerHTML='<tr><th></th><th>的中</th><th>投資</th><th>払戻</th><th>回収率</th></tr>';
  for(const [name,x] of [['Ver.5以降の予想',L],['今の方式で再現（参考）',R],['Ver.4の実績',V]]){const r=el('tr');for(const s of [name,x.hit+'/'+x.n+'R',yen(x.stake),yen(x.back),x.stake?pct(x.back/x.stake):'—'])r.append(el('td',null,s));tt.append(r)}
  m.append(tt);
}
function gakushu(m0){
  const G=S.learning;let m=m0;
  if(S.ooda){m.append(el('h2',null,'観察→状況判断→意思決定→実行'));const dl=el('dl','ooda');for(const [k,t] of Object.entries(S.ooda))dl.append(el('dt',null,k),el('dd',null,t));m.append(dl)}
  if(S.money?.calib?.length){const M=S.money;
    m=fold(m0,'期待値と確率の確かさ');
    m.append(el('p','note','全部の組を、期待値の見込みの低い順に3つに分け、見込みと実際の回収率を比べます（見込み＝補正した確率×オッズ×締切までの下がり）。'));
    m.append(barChart(M.calib.map(c=>({label:c.label,values:[{v:100*c.pred,cls:'s2'},{v:100*c.actual,cls:'s1'}],note:'的中'+c.hits})),{format:v=>Math.round(v)+'%'}));
    const k1=el('div','legend');k1.append(el('span','key s2','見込み'),el('span','key s1','実際'));m.append(k1);
    m.append(el('p','note','オッズの高さで4つに分けた実際の回収率（境目は記録から）。理論は市場の確率どおりなら約75%。'));
    m.append(barChart(M.byOdds.map(c=>({label:c.lo+'〜'+c.hi+'倍',value:100*c.actual,cls:'s3',note:'的中'+c.hits})),{format:v=>Math.round(v)+'%'}));
  }
  if(S.learning.vars?.length){m=fold(m0,'変数の一覧（固定は1点100円と見送りなし）');
    m.append(el('p','note','値はすべて、記録から計算するか、探索ループが新しい結果で確かめて決めます。手では変えられません。'));
    for(const x of S.learning.vars){const d=el('div','log hyp');d.append(el('span','cat',x.how),document.createTextNode(' '+x.name+'：'+x.value));m.append(d)}
    const ml=S.learning.metaLog||[];if(ml.length){m.append(el('p','note','探索ループが自分の変数を直した記録（新しい順）'));for(const e of [...ml].reverse().slice(0,6))m.append(el('p','note','・'+e.text))}}
  m=fold(m0,'自己分析（①〜⑥）');
  for(const d of G.diag){const p=el('div','log');p.append(el('span','cat',d.cat),document.createTextNode(d.text));m.append(p)}
  if(G.bands.n){
    m.append(el('h3',null,'勝った組は、人気のどの帯から来たか'));
    m.append(barChart(['堅め','標準','荒れ'].map(t=>({label:t,values:[{v:G.bands.market[t]/G.bands.n,cls:t},{v:1/3,cls:'理論'}],note:G.bands.market[t]+'/'+G.bands.n+'R'})),{format:v=>pct(v)}));
    const k=el('div','legend');k.append(el('span','key','色の棒：実際（市場の確率で3等分した帯）'),el('span','key theory','理論（どの帯も33.3%）'));m.append(k);
  }
  m=fold(m0,'予想の確かさ（市場との比べ）');
  m.append(el('p','line',G.loss.n?'確定'+G.loss.n+'Rで、予想の外れ具合（対数損失）は市場より 1Rあたり '+Math.abs(G.loss.mean).toFixed(4)+(G.loss.mean<0?' 小さい（良い）':' 大きい（悪い）'):'確定したレースがまだありません。'));
  m.append(el('p','note',S.pdca.plan.find(k=>k.name==='予想の確かさ')?.check||''));
  m=fold(m0,'メタループ（段の数に上限なし）');
  m.append(el('p','line','いま '+G.meta.levels+'段・1段目の学習者 '+G.meta.learners+'・学習したレース '+G.meta.races+'R'));
  m.append(el('p','note','1段目は'+G.weights.length+'エンジンの重みを結果から直し、2段目より上は下の段をどれだけ信じるか（直す速さを含む）を直します。データが増えるたびに段が自動で増えます。'));
  m.append(barChart(G.meta.perLevel.map(l=>({label:l.level+'段目',value:l.count,note:l.rates?'速さ'+l.rates.join('/'):'学習者'})),{format:v=>v}));
  m=fold(m0,G.weights.length+'エンジンの重み');
  m.append(el('p','note','どのエンジンも市場（オッズ・人気・票数）を使いません。重み0は、まだ予想に使っていないエンジン（探索ループが確かめてから使い始めます）。'));
  m.append(barChart(G.groups.map(g=>({label:g.group,value:g.w,cls:g.group})),{format:v=>pct(v)}));
  m.append(hBars(G.weights.map(w=>({label:w.name,value:w.w,cls:w.group})),{format:v=>(100*v).toFixed(1)+'%'}));
  // 統計の模型が着順から学んだ重み（＋は強くなる方向、−は弱くなる方向。ばらつきが重みより大きいものは、まだ確かではない）
  if(G.stat){m=fold(m0,'統計の模型が学んだこと（'+G.stat.n+'R）');
    m.append(el('p','note','出走表の項目ごとの重み。＋は上位に来やすい方向、−は来にくい方向。±はばらつき（大きいほど、まだ確かでない）。'));
    const W=[...G.stat.weights].sort((a,b)=>Math.abs(b.w)-Math.abs(a.w));
    m.append(hBars(W.map(w=>({label:w.name+(w.w>=0?'（＋）':'（−）'),value:Math.abs(w.w),cls:w.w>=0?'plus':'minus'})),{format:v=>v.toFixed(2)}));
    m.append(el('p','line','確率の鋭さ '+G.stat.tau.toFixed(2)+'・同じラインの組 '+(G.stat.line>=0?'＋':'')+G.stat.line.toFixed(2)+'・ライン全員 '+(G.stat.lineAll>=0?'＋':'')+G.stat.lineAll.toFixed(2)))}
  // 買うための確率：予想（市場なし）と市場の組み合わせ。予想の重みが0より大きいほど、予想に市場に無い情報がある
  if(G.comb){m=fold(m0,'買うための確率（'+G.comb.n+'R）');
    m.append(hBars([{label:'予想（市場なし）の重み',value:Math.max(0,G.comb.a),cls:'plus'},{label:'市場の重み',value:Math.max(0,G.comb.b),cls:'plus'}],{format:v=>v.toFixed(2)}));
    m.append(el('p','note','予想の画面の確率には市場を入れません。どれを買うかだけ、予想と市場を、来た組の記録から統計的に組み合わせた確率で決めます。予想の重み '+G.comb.a.toFixed(2)+'±'+G.comb.sa.toFixed(2)+'（0より大きいほど、予想に市場に無い情報がある）。'))}
  m=fold(m0,'探索ループ（検証中の案・採用の記録）');
  m.append(el('p','line','回った回数 '+G.loop.rounds+'（上限なし）・動作 '+S.server.mode));
  const cats=['①必要なもの','②増やすべきもの','③直すべきもの','④調整すべきもの','⑤削除すべきもの','⑥メタループ'];
  const short=['必要','増やす','直す','調整','削除','ループ'];
  m.append(barChart(cats.map((c,i)=>({label:c.slice(0,1),value:G.loop.counts[c]||0,note:short[i]})),{format:v=>v}));
  m.append(el('h3',null,'検証中の案'));
  if(!G.loop.trials.length)m.append(el('p','empty','いまはありません。'));
  for(const t of G.loop.trials)m.append(el('p','line',t.change+'　新しい結果 '+(t.progress||0)+'R'+(t.wait?'（採用の余裕が戻るのを待っている）':'')));
  m.append(el('h3',null,'採用の記録'));
  if(!G.adoptions.length)m.append(el('p','empty','まだありません（検証で確かめられた案だけが自動で採用されます）。'));
  for(const a of G.adoptions)m.append(el('p','line',hm(a.at)+'　'+a.change));
  m.append(el('h3',null,'ループの記録（新しい順）'));
  for(const e of G.loop.log.slice(0,25)){const p=el('div','log');p.append(el('span','cat',e.category),document.createTextNode(e.kind+'：'+e.text));m.append(p)}
  m.append(el('h3',null,'いまの変数（システムが決めた値・変更不可）'));
  m.append(el('p','note','区分の境目：人気順の確率の合計で '+G.pol.bands.map(x=>pct(x)).join('・')+'　買う帯：'+(G.pol.bandBy==='払戻'?'払戻の荒れ具合（区分と同じ物差し）':'人気順の確率の3等分')+'　買う基準：市場の'+G.pol.tau+'倍以上　点数：'+[0,1,2,3,4].map(i=>'★'+(i+1)+' '+(G.pol.ptsMin?.[i]??1)+'〜'+(G.pol.ptsMax?.[i]??3)).join('・')+'　取りガミ防止：オッズの下がり方を下から'+pct(G.pol.gamiQ??.05)+'まで見込む　学習データの控えめさ：'+G.cfg.smooth));
}
function hozon(m){
  // 控えの大きさ（6.11.0）：20MBを超えたら自動で縮めて保存する。縮めても約50MBを超えそうなら知らせる
  if(S.backup?.packed)m.append(el('p','note','記録が'+Math.round(S.backup.size/1e6)+'MBになったため、控えは縮めて保存しています（'+Math.max(1,Math.round(S.backup.sentSize/1e6))+'MB）。戻すときはこれまでどおりです。'));
  if((S.backup?.sentSize||S.backup?.size)>30e6)m.append(el('p','msg due','控えが'+Math.round((S.backup.sentSize||S.backup.size)/1e6)+'MBになりました。ドライブの受け口は1回に約50MBまでです。このお知らせが出たら伝えてください。'));
  if(S.fetch){m.append(el('h2',null,'自動取得'));fetchBox(m,true)}
  // スマホ内の控えから戻す（ファイルを選ばずに）。入れ直した後など、別の記録の控えがあるときに出る
  const files=S.backup?.files||[];
  if(files.length){
    m.append(el('h2',null,'控えから戻す'));
    m.append(el('p','note','スマホ内に、今とは別の記録の控えがあります。押すと、その控えに今の記録を足し合わせて戻します（どちらのレースも消えません。今の記録はターマックスの中にも残します）。'));
    for(const f of files){
      const kb=f.size>=1e6?(f.size/1e6).toFixed(1)+'MB':Math.max(1,Math.round(f.size/1e3))+'KB';
      const d=new Date(Date.parse(f.at)+9*3600e3),btn=el('button','btn ghost',(d.getUTCMonth()+1)+'/'+d.getUTCDate()+' '+hm(f.at)+' の控え（'+(f.count!=null?'出来事'+f.count+'件・':'')+kb+'）から戻す');
      btn.onclick=async()=>{btn.disabled=true;toast('戻しています。画面を切り替えずにお待ちください…');
        try{const r=await api.restoreLocal(f.where,f.name);S=r.summary;render();const a=r.out.added||{};toast('戻しました（今の記録から足したレース '+(a.races||0)+'・結果 '+(a.results||0)+'）')}catch(e){toast(e.message)}finally{btn.disabled=false}};
      m.append(btn,el('p','note',f.label));
    }
  }
  m.append(el('h2',null,'記録の改ざん検査'));
  m.append(el('p','line '+(S.integrity.ok?'ok':'ng'),S.integrity.ok?'異常なし（出来事'+S.integrity.count+'件・最新の印 '+S.integrity.head+'）':S.integrity.message));
  m.append(el('h2',null,'グーグルドライブへの保存'));
  const b=S.backup||{};
  if(S.server.mode==='ターマックス'){
    m.append(el('p','line',b.driveReady?'有効：記録のたびに「'+(b.folder||'')+'」フォルダへ保存します（1日1つのファイルにまとめ、最新版も残します）。':'未設定：下の手順で、自分のグーグルに受け口を作ってつなぎます（初回だけ）。'));
    if(b.drive)m.append(el('p','note','最後のドライブ保存 '+hm(b.drive.at)));
    if(b.local)m.append(el('p','note','スマホ内の控え '+hm(b.local.at)+'（'+b.local.dir+'）'));
    if(b.skipped)m.append(el('p','note',b.skipped));
    if(!b.shared)m.append(el('p','msg ng','スマホの「ドキュメント」に控えを作れていません（ターマックスに保存の許可がありません）。ターマックスで  termux-setup-storage  と入力し、出た画面で「許可」を押してください。ターマックスを入れ直しても、記録を戻せるようになります。'));
    if(b.error)m.append(el('p','msg ng',b.error));
    const go=el('button','btn','今すぐ保存する');go.onclick=async()=>{go.disabled=true;try{await api.backup();S=await api.summary();render();toast('保存しました')}catch(e){toast(e.message)}finally{go.disabled=false}};
    m.append(go);
    const box=el('details');box.open=!b.driveReady;box.append(el('summary',null,b.driveReady?'受け口をつなぎ直す':'受け口の作り方とつなぎ方'));
    const ol=el('ol','note');
    for(const t of ['下の「受け口のコードをコピー」を押す','保存したいグーグルアカウントで script.new を開き、中身を全部消して貼り、保存する','「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」・実行「自分」・アクセス「全員」→「デプロイ」→ 承認する','出たウェブアプリのアドレス（…/exec）をコピーし、下の欄に貼って「つなぐ」を押す'])ol.append(el('li',null,t));
    box.append(ol);
    const cp=el('button','btn ghost','受け口のコードをコピー');
    cp.onclick=async()=>{try{const t=await (await fetch('drive-uketuke.gs')).text();await navigator.clipboard.writeText(t);toast('受け口のコードをコピーしました')}catch{toast('コピーできませんでした')}};
    const inp=el('textarea');inp.placeholder='https://script.google.com/macros/s/…/exec';inp.rows=2;
    const con=el('button','btn shu','つなぐ');
    con.onclick=async()=>{con.disabled=true;con.textContent='つないでいます…';try{const r=await api.drive(inp.value.trim());S=r.summary;render();toast('つなぎました：「'+r.folder+'」へ保存します')}catch(e){toast(e.message)}finally{con.disabled=false;con.textContent='つなぐ'}};
    box.append(cp,inp,con);m.append(box);
  }else m.append(el('p','note','この画面だけで動いています。記録はこの端末のブラウザに入っています。下の「書き出す」でファイルに保存し、ドライブに置いてください。'));
  m.append(el('h2',null,'書き出す'));
  const a=el('button','btn ghost','記録を書き出す（AIが読める形）');
  a.onclick=async()=>{try{const u=await api.exportURL(),x=el('a');x.href=u;x.download='keirin-v5_'+new Date().toISOString().slice(0,10)+'.json';document.body.append(x);x.click();x.remove();setTimeout(()=>URL.revokeObjectURL(u),6e4)}catch(e){toast(e.message)}};m.append(a);
  const dn=S.server?.denied;
  m.append(el('h2',null,'不正アクセス防止'));
  m.append(el('p','note','この端末の中（127.0.0.1）からだけ受け付け、操作にも読み取りにも、この端末だけの合言葉が要ります。記録は1件ごとに前の記録の指紋（ハッシュ）を含み、書き換えると止まります。'));
  m.append(el('p','note',dn?'断ったアクセス：'+dn.count+'回'+(dn.last?'（最後 '+hm(dn.last)+'・'+dn.reason+'）':''):'断ったアクセス：—'));
  m.append(el('h2',null,'取り込む'));
  m.append(el('p','note','Ver.4（競輪予想ノート）の記録JSON、またはVer.5・Ver.6の書き出しJSONを選んでください。すでにある記録は変えず、新しいレースだけを加えます。書き出しJSONは、今の記録があっても、その控えに今の記録を足し合わせて戻します。'));
  const f=el('input');f.type='file';f.accept='application/json,.json';f.hidden=true;
  const pickBtn=el('button','btn ghost','ファイルを選ぶ');pickBtn.onclick=()=>f.click();m.append(pickBtn);
  f.onchange=async()=>{const file=f.files[0];if(!file)return;toast('取り込み中です。画面を切り替えずにお待ちください…');try{const r=await api.importJSON(JSON.parse(await file.text()));S=r.summary;render();
    toast(r.out.restored!=null?'これまでの記録を復元しました'+(r.out.added?.races||r.out.added?.results?'（今の記録から足したレース '+r.out.added.races+'・結果 '+r.out.added.results+'）':''):'取り込み '+r.out.added+'R（重複 '+r.out.same+'R・読めない '+r.out.skipped.length+'R）')}catch(e){toast(e.message)}};
  m.append(f);
  m.append(el('h2',null,'動作'));
  if(S.server.stops?.length){m.append(el('p','note','止まっていた間（新しい順）'));const ul=el('ul','plain');
    for(const x of S.server.stops)ul.append(el('li',null,new Date(x.from).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+'〜'+hm(x.to)+'（約'+x.min+'分・'+x.how+'）'));m.append(ul);
    m.append(el('p','note','「スマホに止められた可能性」が続くときは、スマホの設定で Termux の電池の使い方を「制限なし」にしてください。'))}
  // 6.6.0：新しい版をすぐ確かめる（合流した直後でも、知らせを待たずに更新できる）
  if(S.server.mode==='ターマックス'){const b=el('button','btn','新しい版を確かめる');
    b.onclick=async()=>{b.disabled=true;b.textContent='確かめています…';
      try{const r=await api.updateCheck();S.update=r.update;if(r.update?.available){render();scrollTo(0,0)}else{toast(r.update?.error?'確かめられませんでした：'+r.update.error:'今の版（Ver.'+S.version+'）が最新です')}}
      catch(e){toast(e.message)}b.disabled=false;b.textContent='新しい版を確かめる'};m.append(b)}
  m.append(el('p','note','Ver.'+S.version+'・'+S.server.mode+'・探索ループ '+Math.round(S.server.loopMs/1000)+'秒ごと（1周'+((S.server.loopLast||0)/1000).toFixed(1)+'秒・計算は5%以内）・出来事 '+S.counts.events+'件'));
}
// どのタブでも上に出す知らせ（6.2.0）：新しい版がある／前の記録の控えがある
function notices(m){
  const U=S.update;
  if(U?.available){
    const c=el('div','card notice');c.append(el('b',null,'新しい版（Ver.'+U.latest+'）があります'),el('p','note','押すと更新して、新しい版で起動し直します（記録はそのまま）。'));
    const b=el('button','btn shu','更新する');
    b.onclick=async()=>{b.disabled=true;b.textContent='更新しています…';const old=S.version;
      try{await api.update();for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,1500));try{const x=await api.summary();if(x.version!==old){location.reload();return}}catch{}}toast('更新に時間がかかっています。少ししてから開き直してください')}
      catch(e){toast(e.message);b.disabled=false;b.textContent='更新する'}};
    c.append(b);m.append(c);
  }
  const big=(S.backup?.files||[]).filter(f=>f.count!=null&&f.count>S.counts.events).sort((a,b)=>b.count-a.count)[0];
  if(big&&tab!=='hozon'){
    const c=el('div','card notice');c.append(el('b',null,'前の記録の控え（出来事'+big.count+'件）があります'),el('p','note','今の記録（出来事'+S.counts.events+'件）より多い控えです。戻すと、今の記録も足し合わせて戻ります。'));
    const b=el('button','btn','保存タブで戻す');b.onclick=()=>{tab='hozon';last=null;render();scrollTo(0,0)};c.append(b);m.append(c);
  }
}
function render(){
  const st=$('#status');st.replaceChildren();
  st.append(document.createTextNode((S.server.mode)+'・記録 '+S.counts.races+'R・ループ '+S.learning.loop.rounds+'周・'));
  st.append(el('b',S.integrity.ok?'':'ng',S.integrity.ok?'改ざんなし':'要確認'));
  for(const b of $('#tabs').children)b.classList.toggle('on',b.dataset.tab===tab);
  const m=$('#main');m.replaceChildren();
  notices(m);
  ({yoso,kekka,seiseki,gakushu,hozon})[tab](m);
}
async function start(){
  try{api=await connect();S=await api.summary();render()}
  catch(e){$('#main').append(el('p','msg ng','起動できませんでした：'+e.message))}
  $('#tabs').onclick=e=>{const t=e.target.closest('button');if(!t)return;tab=t.dataset.tab;if(tab!=='yoso'&&tab!=='kekka')last=null;render();scrollTo(0,0)};
  const refresh=async()=>{if(document.activeElement?.tagName==='TEXTAREA')return;
    try{S=await api.summary();render()}catch{const st=$('#status');st.replaceChildren(el('b','ng','サーバーにつながっていません（ターマックスで keirin と入力してください）'))}};
  setInterval(refresh,30000);window.addEventListener('keirin-changed',refresh);
}
start();
