// 競輪予想 Ver.6 の画面（6.16.0で作り直し）。開いてすぐ「次に何を・いくら・いつまでに買うか」が分かることを最優先にする。
// 値はすべてシステムが決め、画面からは変えられない。押したものは、その場で開く（別の画面は出さない）。
import {connect,comeBack} from './backend.mjs';
import {$,el,add,pct,yen,signed,hm,jstDay,md,ago,fold,section,panel,stats,button,toast,tally,setOpen,move,num,zenIma,sakini} from './parts.mjs';
import {bank} from './bank.mjs';
import {nameOf,closeAt,stillOpen,phase,phaseLine,maybe,dropped,kumi,detail,raceRow,preRow} from './race.mjs';
import {seiseki} from './seiseki.mjs';
import {touching} from './charts.mjs';
import {gakushu} from './gakushu.mjs';
import {settei,guide} from './settei.mjs';
import {KYOGI,KINDS,kyogi,isUma,san} from './kyogi.mjs';
import {rulesAlert,tenkenAlert} from './susumekata.mjs';
import {sportName} from './parts.mjs';

let api,S=null,got=0,tab='yoso',last=null,draft='',dial=null;
// 競輪とオートレースの切り替え（6.27.0）。選んだ方をこの端末のブラウザに覚えておく
//  6.45.0から、画面の部品は1つで、中身（S）と操作（api）だけを入れ替える
let kindNow=(()=>{try{const k=localStorage.getItem('keirin-kind');return KINDS.includes(k)?k:'keirin'}catch{return 'keirin'}})(),root=null;
const use=()=>{api=kindNow!=='keirin'&&root[kindNow]?root[kindNow]:root};
async function pickKind(k){const old=kindNow;kindNow=k;use();try{take(await api.summary());last=null;try{localStorage.setItem('keirin-kind',k)}catch{}}catch(e){kindNow=old;use();toast(e.message)}move($('#main'));render();scrollTo(0,0)}
// サーバーの時計での今（締切までの残りを、1秒ごとに正しく出す）
const now=()=>Date.parse(S.now)+(Date.now()-got);
const take=s=>{S=s;got=Date.now()};
const auto=()=>!!S.fetch?.cfg?.enabled;
// ボタンの仕事：終わるまで押せなくし、失敗はそのまま伝える
async function work(b,doing,fn){const t=b.textContent,plain=!b.childElementCount;b.disabled=true;if(doing&&plain)b.textContent=doing;try{await fn()}catch(e){toast(e.message)}finally{b.disabled=false;if(plain)b.textContent=t}}
const ctx=()=>({S,api,now:now(),auto:auto(),take,render,work,go,pasteBox,setLast:x=>{last=x}});
function go(t){tab=t;if(t!=='yoso'&&t!=='kekka')last=null;move($('#main'));render();scrollTo(0,0)}

// ── 貼り付け欄（予想・結果で共通。何の表かは自動で見分ける）
function pasteBox(hint){
  const box=el('div','paste'),ta=el('textarea'),out=el('div');ta.placeholder=hint;ta.setAttribute('aria-label','貼り付け欄');ta.value=draft;ta.oninput=()=>draft=ta.value;
  const run=async text=>{out.replaceChildren();if(!text.trim()){out.append(el('p','msg ng','貼り付け欄が空です。表をコピーしてから、もう一度押してください。'));return}
    await work(go1,'読み取り中…',async()=>{try{const r=await api.paste(text);take(r.summary);draft='';last=r.out;render();
      // 新しく記録した件数をそのまま伝える（すでに記録済みのページだけなら、記録したとは言わない）
      const fresh=r.out.kind==='結果'?r.out.items.filter(i=>i.state==='照合'||i.state==='訂正').length:0;
      toast(r.out.kind==='結果'?(fresh?'結果を'+fresh+'件記録しました':'新しい結果はありません（すでに記録済み）'):'読み取りました')}catch(e){out.append(el('p','msg ng',e.message))}})};
  const go1=button('読み取る',()=>run(ta.value),'main'),clip=button('コピーした表を取り込む',async()=>{try{const t=await navigator.clipboard.readText();ta.value=draft=t;await run(t)}catch{out.replaceChildren(el('p','msg ng','コピーした内容を読めませんでした。貼り付け欄を長押しして貼ってください。'))}});
  box.append(ta,add(el('div','btns'),clip,go1),out);return box;
}
function lastMessage(m){
  if(!last)return;
  const put=(cls,t)=>m.append(el('p','msg '+cls,t));
  for(const it of last.items){
    if(it.state==='読み取れない')put('due',it.label+'：'+it.error+(it.need?'（'+it.need+'をもう一度貼ってください）':''));
    else if(it.state==='待ち')put('',it.label+' の'+(it.need==='オッズ表'?'出走表':'オッズ表')+'を受け取りました。次に同じレースの'+it.need+'を貼ってください。');
    else if(it.state==='記録済み')put('',it.race.label+'：すでに予想済みです。');
    else if(it.state==='締切後')put('',it.race.label+'：締切を過ぎたため、前の予想のままです。');
    else if(it.state==='更新')put(it.maybeLate?'due':'ok',it.race.label+'：決め直しました。'+(it.maybeLate?(it.closeGuess?'締切（'+hm(it.closeGuess.at)+'ごろ・'+it.closeGuess.basis+'）を過ぎているかもしれません。':'締切の時刻がまだ分かりません。')+'締切のあとに貼った予想は、成績に数えません。':''));
    else if(it.state==='照合')put('ok',it.race.label+'：結果を記録しました（'+(it.race.status==='的中'?'当たり・払戻'+yen(it.race.back):it.race.status==='不的中'?'外れ':it.race.status)+'）。');
    else if(it.state==='照合済み'&&it.other)put('due','貼ったのは'+it.race.label+'の結果で、すでに記録済みです。'+it.other+'の結果なら、KEIRIN.JPで日付が'+it.other.slice(0,5)+'の結果詳細を開いてコピーしてください。');
    else if(it.state==='照合済み')put('due',it.race.label+'：この結果はすでに記録済みです。'+(S.pending.length?'結果待ちのレース（'+S.pending.slice(0,3).map(v=>v.label).join('・')+(S.pending.length>3?'など':'')+'）の結果詳細を貼ってください。':''));
    else if(it.state==='訂正')put('',it.race.label+'：前は「同着・返還等」で数えていなかった結果を、同着の払戻で訂正しました。');
  }
}
// ── お知らせ（あるときだけ、いちばん上に）
function notices(m){
  const U=S.update;
  if(U?.available)m.append(add(el('div','news'),add(el('div'),el('b',null,'新しい版（Ver.'+U.latest+'）があります'),el('small',null,U.latest===U.bad?'試したら動かなかったので、今の版のまま動いています。次の版を待っています':U.hold?'安全のため、自動では入れていません（'+U.hold+'）。作り手から新しい版の知らせがあったときだけ、押してください':U.auto?'まもなく自動で切り替わります（締切が近いレースがある間は待ちます）':'記録はそのまま、新しい版で起動し直します')),
    button('更新する',b=>work(b,'更新しています…',async()=>{const old=S.version;await api.update();for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,1500));try{const x=await api.summary();if(x.version!==old){location.reload();return}}catch{}}toast('更新に時間がかかっています。少ししてから開き直してください')}),'main')));
  const big=(S.backup?.files||[]).filter(f=>f.count!=null&&f.count>S.counts.events).sort((a,b)=>b.count-a.count)[0];
  if(big&&tab!=='hozon')m.append(add(el('div','news'),add(el('div'),el('b',null,'前の記録の控えがあります'),el('small',null,'今の記録（'+S.counts.events+'件）より多い'+big.count+'件です。戻すと、両方が足し合わさります')),button('設定で戻す',()=>go('hozon'))));
}
function alerts(m){
  // 決まりの点検（6.34.0）：いま見ている競技のもの
  rulesAlert(m,S.rules,sportName(S),now());
  // 予想に差しさわることだけを上に出す（抜けを補っている途中などは、設定と自己分析に出す）
  if(!auto())return;const F=S.fetch,H=S.health,sp=S.server?.stops?.[0],t=now(),put=x=>m.append(el('p','msg due',x));
  if(F.pausedUntil&&Date.parse(F.pausedUntil)>t)put(F.rest?F.site+'が保守中です'+(F.rest.to?'（'+(F.rest.from||'')+'〜'+F.rest.to+'）':'')+'。'+hm(F.pausedUntil)+'に、自動で再開します。':'自動取得は'+hm(F.pausedUntil)+'まで休んでいます。');
  // 中止（6.26.1）：全部の場が中止の日は、上の図で大きく伝える
  if(F.off&&!F.off.all){const V=F.off.venues,w=V.filter(x=>x.whole),p=V.filter(x=>!x.whole);
    put([w.length?w.map(x=>x.name).join('・')+'は、今日は中止です':'',...p.map(x=>x.name+'は、'+x.n+'レースが中止です')].filter(Boolean).join('。')+'。')}
  if(gone(S).some(v=>v.tickets.length))put('中止になったレースの買い目は無効です。買った車券は返還されます。');
  // 100円あたりの見込みが、誤差を引いても100円を超えたら知らせる（6.39.0）
  if(F.cfg?.kiroku&&S.gaiin?.top?.over)put('100円あたりの戻りが、運を除いても100円を超えました。「設定」の「記録だけにする」を切ると、買う時を知らせます。');
  // 決め直して、買わないことになったレース（6.38.0）。締切まで知らせる
  {const D=S.pending.filter(v=>dropped(v)&&stillOpen(v,t));if(D.length)put(D.map(nameOf).join('・')+'は、締切前に決め直した結果、買わないことになりました。')}
  for(const x of F.trouble||[])put(x);
  if(H?.ng?.length&&!H.left)put('自動取得で抜けている項目があります：'+H.ng.join('・')+'。');
  if(sp&&t-Date.parse(sp.to)<6*3600e3)put(hm(sp.from)+'から'+hm(sp.to)+'まで、サーバーが止まっていました（'+sp.how+'）。この間は、予想と締切前の決め直しができていません。'+(S.server.watch&&!S.server.watch.on?'「設定」の「止められても、自動で起動し直すようにする」を済ませると、自動で戻ります。':S.server.watch?.on&&/スマホに止められた/.test(sp.how)&&sp.min>=20?'見回りも遅れました。スマホの設定で、Termux と Termux:API の電池の使い方を「制限なし」にすると、止まりにくく、早く戻ります。':''));
}

// ── 予想
// 予想した後に中止になったレース（6.26.1）。買い目を出さない。結果のページで「返還」と記録するまでの間
const gone=S=>{const I=S.fetch?.off?.races||[];return I.length?S.pending.filter(v=>I.includes(v.id)):[]};
const byClose=(a,b)=>(closeAt(a)??Infinity)-(closeAt(b)??Infinity)||a.round-b.round;
function hero(m,v){
  const p=v?phase(v,S,now()):null,s=section(m,v?(p.wait?'次の候補':p.only?'次のレース':'次に買うレース'):'次の予想'),F=S.fetch;s.classList.add('hero');dial=null;
  const from=Math.max(60,F?.cfg?.leadFirst||60),mark=auto()?F.cfg.leadLast:null;
  if(v){
    const d=bank({from,mark,cars:v.tickets[0].k.split('-').map(Number),plain:!!p.wait,label:nameOf(v)});s.append(d.node);
    if(v.close){d.sub(hm(v.close)+' 締切'+(v.closeBasis&&v.closeBasis!=='公式'?'（推定）':''));dial={d,close:closeAt(v)};tick()}
    else{d.move(from);d.big([el('b','long','締切 不明')]);d.sub('レースのページで確かめてください')}
    s.append(phaseLine(p));{const N=F?.nextFirst;if(auto()&&sakini(N,v.close))s.append(el('p','note center','この前に、'+hm(N.at)+'ごろ、'+N.race+'を買うか決めます。'))}
    if(p.wait)maybe(s,v);else s.append(kumi(v),el('p','note',(p.only?'上の組を100円ずつ買ったことにして、成績に記録します。':'3連複で、上の組を100円ずつ買います。')+san(S)+'が3着までに入れば当たりです（順番は関係ありません）。'));
    fold(s,'hero|'+v.id,'このレースをくわしく見る',{cls:'plain',lazy:box=>box.append(detail(v,S,now(),{withKumi:false}))});
    return}
  const d=bank({from,mark:null});s.append(d.node);d.move(60);
  const say=(top,big,sub)=>{d.top(top);d.big([el('b',big.length>5?'long':null,big)]);d.sub(sub)};
  if(!auto()){say('買うレースは','ありません',S.sport?'自動取得が切れています':'出走表とオッズ表を貼ると予想します');
    if(F){s.append(button('自動取得を入れる',b=>work(b,'入れています…',async()=>{const r=await api.fetchSet({enabled:true});take(r.summary);render();toast('自動取得を入れました')}),'main wide'),el('p','note','入れると、出走表と結果を自動で取り、買うレースがここに出ます。'))}
    return}
  const N=F.nextFirst;
  // オート：開催の無い日と、調べる前
  if(S.sport&&F.pausedUntil){say('自動取得は',hm(F.pausedUntil)+'まで休み','サイトから読み取れなかったため');return}
  // 番組表は届いたが、まだ選び終わっていない間（競艇、6.64.1。前は「開催はありません」と出ていた）
  if(S.sport==='fune'&&F.known&&!F.places&&!F.study){F.noB?say('今日の番組表を','取れません','あすの朝、また取りに行きます'):say('今日のレースを','選んでいます','朝8時半ごろまでに決まります');return}
  if(S.sport&&F.known&&!F.places?.length){say('今日の開催は','ありません',F.nextDay?'次は'+md(F.nextDay)+'。自動で始めます':'次の開催日に、自動で始めます');
    // 1年分の成績を集めている間（6.60.0、競馬）
    if(F.year&&!F.year.done)s.append(el('p','note center',(F.year.two?F.year.two+'年の成績も':'1年分の成績を')+'集めています：'+Math.floor(100*F.year.got/Math.max(1,F.year.of))+'％'),el('p','note center','そろうと、全部のレースで学び直します。'));return}
  // 地方競馬（6.68.0）：出馬表は1分に1ページずつ読む。読み終わるまで、進み具合を出す
  if(F.yomi&&F.all==null&&!N){say('今日の出馬表を','読んでいます',F.yomi.got+'／'+F.yomi.of+'レース');s.append(el('p','note center','サイトの決まりで1分に1ページずつ読むので、全部で1時間ほどかかります。このまま置いておいて大丈夫です。'));return}
  if(F.study){const X=F.study,k=X.now;say('過去の成績を',k?'学んでいます':'集めています',k?num(k.races)+'レースまで学びました':X.got+'／'+X.of+'個');s.append(el('p','note center','はじめの1回だけです。'+(S.sport==='keiba'&&!k&&X.of-X.got+F.count.n>380?'1日400回までなので、2日ほどかかります。':'終わるまで'+(S.sport==='keiba'?'40':'20')+'分ほどかかります。')+'このまま置いておいて大丈夫です。'));return}
  // まだ今日の開催を調べていない間（6.66.1）：調べ始める時刻より前は「朝7時に調べます」。前は、夜中に「調べています」「朝7時から調べ始めます」と、逆のことを並べていた
  if(S.sport&&!F.known){const h=kyogi(S).asa;if(F.count?.n>=F.cfg.dailyMax)say('今日は','お休み','続きはあす、自動で始めます');else if(+hm(new Date(now()).toISOString()).slice(0,2)<h)say('今日の開催は','朝'+h+'時に','調べます');else say('今日の開催を','調べています','しばらくお待ちください');return}
  if(F.off?.all){const V=F.off.venues;say('今日のレースは','すべて中止',V.length?V.length+'場・'+F.off.n+'レースとも開催なし':'どの場も開催なし');s.append(el('p','note center','次に開催がある日は、自動で予想を始めます。'));return}
  if(N?.at)say('次の予想は',hm(N.at),N.race+'から（残り'+N.left+'レース）');
  else if(N)say('このあとも','予想します','残り'+N.left+'レースの時刻を調べています');
  else if(F.today?.races)say('今日の予想は','終わりました',S.sport!=='keiba'?'あすも自動で始まります':F.nextDay?'次は'+md(F.nextDay)+'。自動で始めます':'次の開催日に、自動で始めます');
  else say('今日のレースを','調べています','しばらくお待ちください');
  if(N||!F.today?.races)s.append(el('p','note center',S.sport&&(N||S.sport==='fune'||isUma(S.sport))?kyogi(S).saki:KYOGI.keirin.saki));
}
// 残り時間を1秒ごとに進める。締切になったら、次のレースに切り替える
function tick(){
  if(!dial||!S)return;const left=dial.close-now();
  if(left<=0){dial=null;refresh();return}
  const s=Math.floor(left/1000),min=Math.floor(s/60);dial.d.move(left/6e4);dial.d.urgent(min<5);
  const big=min>=60?[el('b',null,String(Math.floor(min/60))),el('i',null,'時間'),el('b',null,String(min%60)),el('i',null,'分')]:min>=10?[el('b',null,String(min)),el('i',null,'分')]:[el('b',null,min+':'+String(s%60).padStart(2,'0'))];
  dial.d.big([el('i',null,'あと'),...big]);
}
function today(m){
  const day=jstDay(S.now),list=S.races.filter(v=>v.date===day&&v.source==='v5'),T=tally(list),s=section(m,'今日',{aside:md(day)});
  const buy=list.filter(v=>v.tickets.length).length;
  s.append(stats([['荒れのレース',buy+'R'],['当たり',T.n?T.hit+'／'+T.n:'—'],['収支',T.n?signed(T.net):'—',T.n?(T.net>=0?'plus':'minus'):'']]));
  // 穴・大穴専用（6.23.0）：荒れそうにないレースは画面に出さず、調べた数だけを添える
  {const L=list.filter(v=>!v.past),k=L.filter(v=>v.tickets.length).length;if(L.length&&S.fetch?.all)s.append(el('p','note',(S.sport==='keiba'?'今日の':'全国の')+S.fetch.all+'レースから、'+(S.learning?.pol?.pickUma?'穴のうまみが大きい':'荒れそうな')+k+'レースを選びました。'));else if(L.length)s.append(el('p','note',L.length+'レースを調べて、荒れそうなのは'+(k?k+'レースでした。':'まだありません。')))}
}
// 過去の成績を1年分に増やしている間（6.65.0、競艇）：進み具合を出す。そろったら、何も出さない
function nenBox(m){
  const F=S.fetch,N=F?.nen;if(S.sport!=='fune'||!auto()||!N||N.done||F.study)return;
  const p=panel(section(m,'1年分の成績を集めています'),'pad'),k=Math.floor(100*N.got/Math.max(1,N.of)),d=Math.max(1,Math.ceil((N.of-N.got)/130));const bar=el('div','nagasa'),i=el('i');i.style.width=Math.max(4,k)+'%';bar.append(i);p.append(add(el('div','susumi'),el('b',null,k+'％'),el('span',null,'あと'+d+'日ほど')),bar,el('p','note','毎日のレースに使わなかった分の通信で、少しずつ集めています。予想は、いつもどおり続きます。そろうと、自動で学び直します。学ぶ日数が多いほど、予想は正確になります。'));
}
// 全競技の今日（6.64.0）：ほかの競技の次の締切と、今日の収支。押すと、その競技に切り替わる。1つの競技だけを使っている人には出さない
function zenkyogi(m){
  const Z=S.zentai,L=(Z?.rows||[]).filter(r=>r.on||r.today.n||r.today.left);if(L.length<2)return;
  const p=panel(section(m,'全競技の今日')),t=now(),net=x=>x.back-x.stake,cash=x=>el('span','rr strong'+(x.n?(net(x)>=0?' plus':' minus'):''),x.n?signed(net(x)):'—'),hits=x=>x.n?x.n+'レースで\u200b'+(x.hit?x.hit+'回当たり':'当たり無し'):''; // \u200b：せまい画面では、ここで折り返す
  for(const r of L){const T=r.today,here=r.k===(S.sport||'keirin'),b=el('button','zen'+(here?' here':'')),n=r.next&&Date.parse(r.next.close)>t&&!sakini(r.plan?.next,r.next.close)?r.next:null,sub=[r.on&&r.plan?.next?.left?'残り'+r.plan.next.left+'レース':'',hits(T)].filter(Boolean).join('・\u200b');b.type='button';if(here)b.setAttribute('aria-current','true');
    b.append(el('b',null,r.name),add(el('span','rm'),el('span',null,n?'次は '+hm(n.close)+' '+n.venue+n.round+'R':zenIma(r,+hm(new Date(t).toISOString()).slice(0,2))),sub?el('small',null,sub):null),cash(T));
    b.onclick=()=>here?scrollTo(0,0):pickKind(r.k);p.append(b)}
  p.append(add(el('div','zen sum'),el('b',null,'合計'),add(el('span','rm'),el('span',null,hits(Z.today)||'結果はまだありません')),cash(Z.today)));
}
// はじめての人（6.51.0）：記録が無く、自動取得もまだなら、することを1つだけ見せる。表を貼る欄は、下にたたむ
const newcomer=()=>!!S.fetch&&!auto()&&!S.races.length&&!S.drafts.length;
function hajime(m){
  const s=section(m,'はじめに'),ol=el('ol','steps');s.classList.add('hero');
  for(const [t,x] of [['下のボタンを1回押す',kyogi(S).hajime+'、このスマホが自動で取ります。'],['そのまま待つ','「荒れ」そうなレースが見つかると、買い目の候補がここに出ます。はじめは「記録だけ」なので、お金は使いません。'],['記録がたまるのを見る',(S.tane?'作り手が'+S.tane.races+'レースで学んだ数値から始めます。':'')+'結果が出るたびに学びます。'+(S.tane?'':S.sport==='fune'?'初めに、公式の過去の成績45日分で学びます（1回だけ、20分ほど）。':S.sport==='keiba'?'初めに、JRA公式に載っている直近2か月ほどの結果で学びます（1回だけ、2日ほど）。':'はじめの数百レースは、まだ当たりにくいです。')]])ol.append(add(el('li'),el('b',null,t),el('span',null,x)));
  s.append(ol,button('自動取得を入れる',b=>work(b,'入れています…',async()=>{const r=await api.fetchSet({enabled:true});take(r.summary);render();toast('自動取得を入れました')}),'main wide'),el('p','note','もうかることを約束するアプリではありません。'+kyogi(S).ken+'を買えるのは20歳からです。'));
}
function yoso(m){
  alerts(m);tenkenAlert(m,S.tenken);const fresh=newcomer();if(fresh)hajime(m);
  if(!auto()&&!S.sport&&!fresh)m.append(pasteBox('チャリロトの「出走表詳細」と「オッズ表詳細」のページを全部コピーして、ここに貼ってください。'));
  lastMessage(m);
  if(last?.kind==='予想')for(const it of last.items)if(it.state==='予想'||it.state==='更新'){const s=section(m,'いま予想したレース');add(panel(s,'pad'),el('h3',null,nameOf(it.race)),detail(it.race,S,now(),{open:true}))}
  const t=now(),off=new Set(gone(S).map(v=>v.id)),buys=S.pending.filter(v=>v.tickets.length&&!off.has(v.id)).sort(byClose),up=buys.filter(v=>stillOpen(v,t)),wait=buys.filter(v=>!stillOpen(v,t));
  if(!fresh)hero(m,up[0]);
  // 今日のおすすめ（6.52.0）：予想した分（決め直し待ち・決まった分）と、オートは試走タイムが出る前の「下見」を、締切の順に1つの一覧で見せる
  {const pre=(S.osusume||[]).filter(x=>Date.parse(x.close)>t),L=[...up.slice(1).map(v=>[closeAt(v)??Infinity,p=>raceRow(p,v,S,t)]),...pre.map(x=>[Date.parse(x.close),p=>preRow(p,x,t)])].sort((a,b)=>a[0]-b[0]);
    // 6.66.0：競艇・中央競馬で、まだ1つも決まっていないときは「候補」と呼ぶ（買うのは、この中の一部だけ。「おすすめ」と書くと、全部買うように見える）
    const mada=pre.length===L.length&&(S.fetch?.kouho||0)>0,K=S.renshu,hi=K?.days>0&&K.now?.n?Math.max(1,Math.round(K.now.n/K.days)):0;
    if(L.length){const s=section(m,mada?'今日の候補':S.sport?'今日のおすすめ':'このあとのおすすめ',{aside:(mada?S.fetch.kouho:L.length)+'レース'}),p=panel(s);for(const [,f] of L)f(p);
      if(pre.length){const more=(S.fetch?.kouho||0)-pre.length;s.append(el('p','note',(more>0?'このほかに、締切前に見きわめる候補が'+more+'レースあります。':'')+(kyogi(S).shita||'')+(hi&&S.fetch?.kouho?'いつもは、買うのは1日に'+hi+'レースほどです。':'')))}}}
  if(!fresh){today(m);nenBox(m);zenkyogi(m)}
  if(wait.length){const p=panel(section(m,'結果待ち',{aside:wait.length+'レース'}));for(const v of wait)raceRow(p,v,S,t)}
  if(!auto()&&S.drafts.length){const s=section(m,'受け取り途中');for(const d of S.drafts)s.append(el('p','msg'+(d.error?' due':''),d.id.replace(/\|/g,' ')+'：'+(d.error?'読み取れませんでした（'+d.error+'）':(d.has.join('・')||'なし')+'を受け取り済み。残りの表を貼ってください。')))}
  const more=panel(section(m,''));
  fold(more,'guide','使い方とことば',{note:'はじめての方へ',open:!seen()&&!fresh,lazy:box=>guide(box,()=>{remember();setOpen('guide',false);render()},seen(),S)});
  if((auto()||fresh)&&!S.sport)fold(more,'pasteY','手で貼って予想する',{lazy:box=>box.append(el('p','note','ふだんは要りません。自動で取れないときに使います。'),pasteBox('チャリロトの「出走表詳細」と「オッズ表詳細」のページを全部コピーして、ここに貼ってください。'))});
}
// 使い方は、読み終えるまで開いておく（読んだ印はこの端末のブラウザに置く。使えないときは閉じたままにする）
const seen=()=>{try{return localStorage.getItem('keirin-guide')==='1'}catch{return true}},remember=()=>{try{localStorage.setItem('keirin-guide','1')}catch{}};

// ── 結果
function kekka(m){
  if(!auto()&&!S.sport&&!newcomer())m.append(pasteBox('KEIRIN.JPの「結果詳細」のページを全部コピーして、ここに貼ってください（何レース分でも）。'));
  lastMessage(m);
  if(last?.kind==='結果'){const list=last.items.filter(it=>it.race);if(list.length){const s=section(m,'いま記録した結果');for(const it of list)add(panel(s,'pad'),el('h3',null,nameOf(it.race)),detail(it.race,S,now(),{open:true}))}}
  const t=now(),wait=S.pending.filter(v=>v.tickets.length&&!stillOpen(v,t)).sort(byClose);
  if(wait.length){const p=panel(section(m,'結果待ち',{note:auto()?'結果は、締切の10分ほどあとに自動で入ります。':'結果詳細を貼ると、当たり外れが入ります。',aside:wait.length+'レース'}));for(const v of wait)raceRow(p,v,S,t)}
  // 荒れと見て買ったレースだけを出す（6.23.0。穴・大穴専用なので、ほかは画面に出さない。予想と学習は続けている）
  const got=S.races.filter(v=>v.status!=='結果待ち'&&v.tickets.length),done=got.filter(v=>v.type==='荒れ'),rest=got.length-done.length,days=[...new Set(done.map(v=>v.date))].sort().reverse(),s=section(m,'これまでの結果');
  if(!days.length)s.append(el('p','note','まだありません。結果が入ると、日ごとに並びます。'));
  const p=days.length?panel(s):null;
  days.forEach((day,i)=>{const list=done.filter(v=>v.date===day),T=tally(list),h=el('span','dh');
    h.append(el('b',null,md(day)),el('span',null,T.n?T.n+'レースで'+T.hit+'回当たり':'成績に数えないレース'),el('span','rr strong '+(T.n?(T.net>=0?'plus':'minus'):''),T.n?signed(T.net):'—'));
    fold(p,'day|'+day,h,{open:i===0&&T.n>0,cls:'dayfold',lazy:box=>{const at=v=>closeAt(v)??0,sorted=[...list].sort((a,b)=>at(b)-at(a)||a.venue.localeCompare(b.venue)||b.round-a.round);
      for(const v of sorted)raceRow(box,v,S,now())}})});
  if(S.olderDays)s.append(el('p','note','それより前の'+S.olderDays+'日分は、成績に入っています。'));
  if(rest)s.append(el('p','note','前の版で買った、荒れ以外の'+rest+'レースは、ここには出していません。収支（成績）には入っています。'));
  if(auto()&&!S.sport)fold(panel(section(m,'')),'pasteK','手で貼って結果を入れる',{lazy:box=>box.append(el('p','note','ふだんは要りません。自動で取れないときに使います。'),pasteBox('KEIRIN.JPの「結果詳細」のページを全部コピーして、ここに貼ってください（何レース分でも）。'))});
}
// ── 描く
function render(){
  const ok=S.integrity.ok,st=$('#status'),on=auto()||S.server.mode!=='ターマックス';
  st.className='status'+(ok?(on?' on':''):' ng');st.textContent=!ok?'記録に異常があります':auto()?'自動で動いています':'自動取得は切れています';
  $('#ver').textContent='Ver.'+S.version;
  for(const b of $('#tabs').children){const x=b.dataset.tab===tab;b.classList.toggle('on',x);x?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')}
  $('#main').classList.toggle('uma',isUma(S.sport));const kd=$('#kind');if(kd){const on=k=>k==='keirin'||!!S[k]&&!!root[k];kd.hidden=!KINDS.some(k=>k!=='keirin'&&on(k));for(const b of kd.children){b.hidden=!on(b.dataset.kind);b.setAttribute('aria-pressed',String(b.dataset.kind===(S.sport||'keirin')))}}
  {const h=$('#title');if(h)h.textContent=sportName(S)+'予想'}
  const m=el('div');dial=null;
  notices(m);({yoso,kekka,seiseki:m=>seiseki(m,ctx()),gakushu:m=>gakushu(m,ctx()),hozon:m=>settei(m,ctx())})[tab](m);
  $('#main').replaceChildren(...m.childNodes);
}
async function refresh(){
  if(touching())return;
  if(['TEXTAREA','INPUT'].includes(document.activeElement?.tagName)&&document.activeElement.value)return;
  // 版が変わっていたら（自動の更新。6.26.0）、画面も新しい版に読み直す。貼り付けの途中なら、終わるまで待つ
  try{const old=S.version,x=await api.summary();if(x.version!==old&&x.server?.version&&!draft.trim()){location.reload();return}take(x);render()}catch{const st=$('#status');st.className='status ng';st.textContent='つながっていません（ターマックスで keirin と入力）'}
}
async function start(){
  $('#tabs').onclick=e=>{const t=e.target.closest('button');if(t&&S)go(t.dataset.tab)};
  const kd=$('#kind');if(kd)kd.onclick=e=>{const b=e.target.closest('button');if(b&&S)pickKind(b.dataset.kind)};
  // オートを読み込めないとき（起動できていないなど）は、競輪で開く
  try{root=await connect();use();try{take(await api.summary())}catch(e){if(api===root)throw e;kindNow='keirin';use();take(await api.summary())}render()}
  catch(e){$('#status').className='status ng';$('#status').textContent='起動できませんでした';$('#main').append(el('p','msg ng',e.message),el('p','note','開けるようになったら、この画面は自動で開き直します。'));comeBack(e);return}
  // サーバーが止まっているときに開いても、直し方が出るようにする（sw.js）
  if(root.mode==='server')navigator.serviceWorker?.register('sw.js').catch(()=>{});
  setInterval(refresh,30000);setInterval(tick,1000);window.addEventListener('keirin-changed',refresh);
}
start();
