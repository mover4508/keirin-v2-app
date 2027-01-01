// 予想アプリの画面（7.0.0で作り直し）。開いてすぐ「つぎのレースは何を買う予想か・どれくらい当たりそうか・あと何分か」が分かることを最優先にする。
// 値はすべてシステムが決め、画面からは変えられない。押したものは、その場で開く（別の画面は出さない）。
import {connect,comeBack} from './backend.mjs';
import {$,el,add,yen,signed,hm,jstDay,md,fold,section,panel,stats,button,toast,tally,setOpen,move,num,zenIma,jikan} from './parts.mjs';
import {fuda,karafuda} from './fuda.mjs';
import {nameOf,closeAt,stillOpen,yousu,detail,raceRow,nakami} from './race.mjs';
import {seiseki} from './seiseki.mjs';
import {touching,strip} from './charts.mjs';
import {gakushu} from './gakushu.mjs';
import {settei,guide} from './settei.mjs';
import {KINDS,kyogi,isUma} from './kyogi.mjs';
import {rulesAlert,tenkenAlert} from './susumekata.mjs';
import {sportName} from './parts.mjs';
import {resultSearchBox} from './result-search.mjs';
import {skipHidden} from '../core/miokuri.mjs';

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
  const put=(cls,t)=>m.append(el('p','msg '+cls,t)),pending=S.pending.filter(v=>!skipHidden(v,S.sport));let hidden=0;
  for(const it of last.items){if(skipHidden(it.race,S.sport)){hidden++;continue}
    if(it.state==='読み取れない')put('due',it.label+'：'+it.error+(it.need?'（'+it.need+'をもう一度貼ってください）':''));
    else if(it.state==='待ち')put('',it.label+' の'+(it.need==='オッズ表'?'出走表':'オッズ表')+'を受け取りました。次に同じレースの'+it.need+'を貼ってください。');
    else if(it.state==='記録済み')put('',it.race.label+'：すでに予想済みです。');
    else if(it.state==='締切後')put('',it.race.label+'：締切を過ぎたため、前の予想のままです。');
    else if(it.state==='更新')put(it.maybeLate?'due':'ok',it.race.label+'：決め直しました。'+(it.maybeLate?(it.closeGuess?'締切（'+hm(it.closeGuess.at)+'ごろ・'+it.closeGuess.basis+'）を過ぎているかもしれません。':'締切の時刻がまだ分かりません。')+'締切のあとに貼った予想は、成績に数えません。':''));
    else if(it.state==='照合')put('ok',it.race.label+'：結果を記録しました（'+(it.race.status==='的中'?'当たり・払戻'+yen(it.race.back):it.race.status==='不的中'?'はずれ':it.race.status)+'）。');
    else if(it.state==='照合済み'&&it.other)put('due','貼ったのは'+it.race.label+'の結果で、すでに記録済みです。'+it.other+'の結果なら、KEIRIN.JPで日付が'+it.other.slice(0,5)+'の結果詳細を開いてコピーしてください。');
    else if(it.state==='照合済み')put('due',it.race.label+'：この結果はすでに記録済みです。'+(pending.length?'結果待ちのレース（'+pending.slice(0,3).map(v=>v.label).join('・')+(pending.length>3?'など':'')+'）の結果詳細を貼ってください。':''));
    else if(it.state==='訂正')put('',it.race.label+'：前は「同着・返還等」で数えていなかった結果を、同着の払戻で訂正しました。');
  }
  if(hidden)put('ok',hidden+'件を読み取りました（個別非表示・記録は保持）。');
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
  // 中止（6.26.1）：全部の場が中止の日は、上の券で大きく伝える
  if(F.off&&!F.off.all){const V=F.off.venues,w=V.filter(x=>x.whole),p=V.filter(x=>!x.whole);
    put([w.length?w.map(x=>x.name).join('・')+'は、今日は中止です':'',...p.map(x=>x.name+'は、'+x.n+'レースが中止です')].filter(Boolean).join('。')+'。')}
  if(gone(S).some(v=>v.tickets.length))put('中止になったレースの予想は無効です。買った'+kyogi(S).ken+'は返還されます。');
  for(const x of F.trouble||[])put(x);
  if(H?.ng?.length&&!H.left)put('自動取得で抜けている項目があります：'+H.ng.join('・')+'。');
  if(sp&&t-Date.parse(sp.to)<6*3600e3)put(hm(sp.from)+'から'+hm(sp.to)+'まで、サーバーが止まっていました（'+sp.how+'）。この間は、予想と、締切前の確かめ直しができていません。'+(S.server.watch&&!S.server.watch.on?'「設定」の「止められても、自動で起動し直すようにする」を済ませると、自動で戻ります。':S.server.watch?.on&&/スマホに止められた/.test(sp.how)&&sp.min>=20?'見回りも遅れました。スマホの設定で、Termux と Termux:API の電池の使い方を「制限なし」にすると、止まりにくく、早く戻ります。':''));
}

// ── 予想
// 予想した後に中止になったレース（6.26.1）。買い目を出さない。結果のページで「返還」と記録するまでの間
const gone=S=>{const I=S.fetch?.off?.races||[];return I.length?S.pending.filter(v=>I.includes(v.id)):[]};
const byClose=(a,b)=>(closeAt(a)??Infinity)-(closeAt(b)??Infinity)||a.round-b.round;
// いちばん上：つぎのレースの券。無いときは、これからの予定を同じ形の券で伝える
function hero(m,v,hidden=0){
  const s=section(m,v?'つぎのレース':'つぎの予想'),F=S.fetch;s.classList.add('hero');dial=null;
  if(v){
    const time=el('div','nokori');s.append(fuda({...v,sport:S.sport||null},{time,sub:v.close?hm(v.close)+(v.closeBasis&&v.closeBasis!=='公式'?'ごろ':'')+' 締切':'締切は、まだ分かりません'}));if(v.close){dial={node:time,close:closeAt(v)};tick()}
    const y=yousu(v,S,now());s.append(el('p','note yousu'+(y.buy?' buy':''),y.text+(!S.sport&&v.reviewGate?' 見送り判定：'+v.reviewGate.decision+'・実購入0円。':'')+(auto()&&F.cfg.kiroku?'「記録だけ」なので、お金は使いません。'+(!S.sport?' 実購入は見送り・0円。':''):'')));
    fold(s,'hero|'+v.id,'くわしく見る',{cls:'plain',lazy:box=>nakami(box,v,ctx())});return}
  const say=(top,big,sub,more='')=>{s.append(karafuda(top,big,sub));if(more)s.append(el('p','note center',more))};
  if(!S.sport&&hidden){say('現在、表示する','予想はありません','見送り判定のレースは個別非表示。記録・結果照合・学習は続きます。');return}
  if(!auto()){say('自動取得が','切れています',S.sport?'入れると、予想が始まります':'入れるか、出走表とオッズ表を貼ると予想します');
    if(F)s.append(button('自動取得を入れる',b=>work(b,'入れています…',async()=>{const r=await api.fetchSet({enabled:true});take(r.summary);render();toast('自動取得を入れました')}),'main wide'));return}
  const N=F.nextFirst,num1=x=>num(x),hiddenNext=!S.sport&&S.pending.some(v=>skipHidden(v,S.sport)&&v.venue+v.round+'R'===N?.race);
  if(S.sport&&F.pausedUntil)return say('自動取得は',hm(F.pausedUntil)+'まで休み','サイトから読み取れなかったため');
  // 番組表は届いたが、まだ全レースを判別し終わっていない間
  if(S.sport==='fune'&&F.known&&!F.places&&!F.study)return F.noB?say('今日の番組表を','取れません','あすの朝、また取りに行きます'):say('今日の全レースを','予想しています','朝8時半ごろまでに出ます');
  if(S.sport&&F.known&&!F.places?.length){say('今日の開催は','ありません',F.nextDay?'次は'+md(F.nextDay)+'。自動で始めます':'次の開催日に、自動で始めます');
    if(F.year&&!F.year.done)s.append(el('p','note center',(F.year.harai?'過去の成績を、いろいろな方式の払戻も入れて読み直しています：':F.year.two?F.year.two+'年の成績も集めています：':'1年分の成績を集めています：')+Math.floor(100*F.year.got/Math.max(1,F.year.of))+'％'),el('p','note center','そろうと、全部のレースで学び直します。'));return}
  // 地方競馬（6.68.0）：出馬表は1分に1ページずつ読む。読み終わるまで、進み具合を出す
  if(F.yomi&&F.all==null&&!N)return say('今日の出馬表を','読んでいます',F.yomi.got+'／'+F.yomi.of+'レース','サイトの決まりで1分に1ページずつ読むので、全部で1時間ほどかかります。このまま置いておいて大丈夫です。');
  if(F.study){const X=F.study,k=X.now;return say('過去の成績を',k?'学んでいます':'集めています',k?num1(k.races)+'レースまで学びました':X.got+'／'+X.of+'個','はじめの1回だけです。'+(S.sport==='keiba'&&!k&&X.of-X.got+F.count.n>380?'1日400回までなので、2日ほどかかります。':'終わるまで'+(S.sport==='keiba'?'40':'20')+'分ほどかかります。')+'このまま置いておいて大丈夫です。')}
  // まだ今日の開催を調べていない間（6.66.1）：調べ始める時刻より前は「朝7時に調べます」
  if(S.sport&&!F.known){const h=kyogi(S).asa;return F.count?.n>=F.cfg.dailyMax?say('今日は','お休み','続きはあす、自動で始めます'):jikan(now())<h?say('今日の開催は','朝'+h+'時に','調べます'):say('今日の開催を','調べています','しばらくお待ちください')}
  if(F.off?.all){const V=F.off.venues;return say('今日のレースは','すべて中止',V.length?V.length+'場・'+F.off.n+'レースとも開催なし':'どの場も開催なし','次に開催がある日は、自動で予想を始めます。')}
  if(N?.at)return say('つぎの予想は',hm(N.at),(hiddenNext?'残り'+N.left+'レースを確認':N.race+'から（残り'+N.left+'レース）'),kyogi(S).saki);
  if(N)return say('このあとも','予想します','残り'+N.left+'レースの時刻を調べています');
  if(F.today?.races)return say('今日の予想は','終わりました',S.sport!=='keiba'?'あすも自動で始まります':F.nextDay?'次は'+md(F.nextDay)+'。自動で始めます':'次の開催日に、自動で始めます');
  say('今日のレースを','調べています','しばらくお待ちください',kyogi(S).saki);
}
// 残り時間を1秒ごとに進める。締切になったら、次のレースに切り替える
function tick(){
  if(!dial||!S)return;const left=dial.close-now();if(left<=0){dial=null;refresh();return}
  const s=Math.floor(left/1000),min=Math.floor(s/60);dial.node.classList.toggle('isogi',min<5);
  dial.node.replaceChildren(el('span',null,'あと'),...(min>=60?[el('b',null,String(Math.floor(min/60))),el('span',null,'時間'),el('b',null,String(min%60)),el('span',null,'分')]:min>=10?[el('b',null,String(min)),el('span',null,'分')]:[el('b',null,min+':'+String(s%60).padStart(2,'0'))]));
}
// 今日のここまで：当たりはずれの並びと、100円がいくらになったか
function today(m){
  const day=jstDay(S.now),L=S.races.filter(v=>v.date===day&&v.hou),T=tally(L),left=L.filter(v=>v.status==='結果待ち').length;if(!L.length)return;
  const p=panel(section(m,'今日のここまで',{aside:md(day)}),'pad');const skips=L.filter(v=>skipHidden(v,S.sport)).length;if(skips)p.append(el('p','note','見送り判定 '+num(skips)+'件は個別非表示。仮想予想・照合・学習の記録は保持しています。'));if(!T.n){p.append(el('p',null,num(left)+'レースを予想しました。結果が出ると、ここに当たりはずれが並びます。'));return}
  const done=L.filter(v=>['的中','不的中'].includes(v.status)).sort(byClose);
  p.append(add(el('p','told'),el('b',null,num(T.n)+'レースで'+(T.hit?num(T.hit)+'回当たり':'当たり無し')),left?el('span',null,'結果待ち'+num(left)):null),strip(done.slice(-30).map(v=>v.status==='的中')),
    stats([['100円が、平均',yen(100*T.back/T.stake)],['今日の収支',signed(T.net),T.net>=0?'plus':'minus']]));
}
// 過去の成績を1年分に増やしている間（6.65.0、競艇）：進み具合を出す。そろったら、何も出さない
function nenBox(m){
  const F=S.fetch,N=F?.nen;if(S.sport!=='fune'||!auto()||!N||N.done||F.study)return;
  const p=panel(section(m,'1年分の成績を集めています'),'pad'),k=Math.floor(100*N.got/Math.max(1,N.of)),d=Math.max(1,Math.ceil((N.of-N.got)/110));const bar=el('div','nagasa'),i=el('i');i.style.width=Math.max(4,k)+'%';bar.append(i);p.append(add(el('div','susumi'),el('b',null,k+'％'),el('span',null,'あと'+d+'日ほど')),bar,el('p','note','毎日のレースに使わなかった分の通信で、少しずつ集めています。そろうと、自動で学び直します。学ぶ日数が多いほど、予想は正確になります。'));
}
// 全競技の今日（6.64.0）：ほかの競技の次の締切と、今日の収支。押すと、その競技に切り替わる。1つの競技だけを使っている人には出さない
function zenkyogi(m){
  const Z=S.zentai,L=(Z?.rows||[]).filter(r=>r.on||r.today.n||r.today.left);if(L.length<2)return;
  const p=panel(section(m,'全競技の今日')),t=now(),net=x=>x.back-x.stake,cash=x=>el('span','rr strong'+(x.n?(net(x)>=0?' plus':' minus'):''),x.n?signed(net(x)):'—'),hits=x=>x.n?x.n+'レースで\u200b'+(x.hit?x.hit+'回当たり':'当たり無し'):''; // \u200b：せまい画面では、ここで折り返す
  for(const r of L){const T=r.today,here=r.k===(S.sport||'keirin'),b=el('button','zen'+(here?' here':'')),n=r.next&&Date.parse(r.next.close)>t?r.next:null;b.type='button';if(here)b.setAttribute('aria-current','true');
    b.append(el('b',null,r.name),add(el('span','rm'),el('span',null,n?'次は '+hm(n.close)+' '+n.venue+n.round+'R':zenIma(r,jikan(t))),hits(T)?el('small',null,hits(T)):null),cash(T));
    b.onclick=()=>here?scrollTo(0,0):pickKind(r.k);p.append(b)}
  p.append(add(el('div','zen sum'),el('b',null,'合計'),add(el('span','rm'),el('span',null,hits(Z.today)||'結果はまだありません')),cash(Z.today)));
}
// はじめての人（6.51.0）：記録が無く、自動取得もまだなら、することを1つだけ見せる。表を貼る欄は、下にたたむ
const newcomer=()=>!!S.fetch&&!auto()&&!S.races.length&&!S.drafts.length;
function hajime(m){
  const s=section(m,'はじめに'),ol=el('ol','steps');s.classList.add('hero');
  for(const [t,x] of [['下のボタンを1回押す',kyogi(S).hajime+'、このスマホが自動で取ります。'],['そのまま待つ','レースごとに、いちばん当たりやすそうな買い方を選んで、ここに出します。はじめは「記録だけ」なので、お金は使いません。'],['当たりはずれを見る',(S.tane?'作り手が'+S.tane.races+'レースで学んだ数値から始めます。':'')+'結果が出るたびに学んで、予想を直していきます。'+(S.tane?'':S.sport==='fune'?'初めに、公式の過去の成績45日分で学びます（1回だけ、20分ほど）。':S.sport==='keiba'?'初めに、JRA公式に載っている直近2か月ほどの結果で学びます（1回だけ、2日ほど）。':'はじめの数百レースは、まだ当たりにくいです。')]])ol.append(add(el('li'),el('b',null,t),el('span',null,x)));
  s.append(ol,button('自動取得を入れる',b=>work(b,'入れています…',async()=>{const r=await api.fetchSet({enabled:true});take(r.summary);render();toast('自動取得を入れました')}),'main wide'),el('p','note','もうかることを約束するアプリではありません。'+kyogi(S).ken+'を買えるのは20歳からです。'));
}
const ICHI=6; // はじめに並べるレースの数。残りは、押したときに出す
function yoso(m){
  alerts(m);tenkenAlert(m,S.tenken);const fresh=newcomer();if(fresh)hajime(m);
  if(!auto()&&!S.sport&&!fresh)m.append(pasteBox('チャリロトの「出走表詳細」と「オッズ表詳細」のページを全部コピーして、ここに貼ってください。'));
  lastMessage(m);
  if(last?.kind==='予想')for(const it of last.items)if((it.state==='予想'||it.state==='更新')&&!skipHidden(it.race,S.sport)){const s=section(m,'いま予想したレース');add(panel(s,'pad'),detail(it.race,S,now()))}
  const t=now(),off=new Set(gone(S).map(v=>v.id)),L=S.pending.filter(v=>v.hou&&!off.has(v.id)&&!skipHidden(v,S.sport)).sort(byClose),up=L.filter(v=>stillOpen(v,t)),hidden=S.pending.filter(v=>v.hou&&!off.has(v.id)&&skipHidden(v,S.sport)&&stillOpen(v,t)).length,wait=L.filter(v=>!stillOpen(v,t)),x=ctx();
  // 締切の順に、はじめの1つを上の券に、残りを「このあと」に並べる（7.1.0から、どの競技も、朝のうちに今日の全部のレースが並ぶ）
  if(!fresh)hero(m,up[0],hidden);
  {const R=up.slice(1).map(v=>p=>raceRow(p,v,x));
    if(R.length){const s=section(m,'このあと',{aside:num(R.length)+'レース'}),p=panel(s);for(const f of R.slice(0,ICHI))f(p);if(R.length>ICHI)fold(p,'ato','残りの'+num(R.length-ICHI)+'レースも見る',{cls:'motto',lazy:b=>{for(const f of R.slice(ICHI))f(b)}})}}
  if(!fresh){today(m);if(wait.length){const p=panel(section(m,''));fold(p,'wait','結果待ち',{note:num(wait.length)+'レース',lazy:b=>{for(const v of wait)raceRow(b,v,x)}})}nenBox(m);zenkyogi(m)}
  if(!auto()&&S.drafts.length){const s=section(m,'受け取り途中');for(const d of S.drafts)s.append(el('p','msg'+(d.error?' due':''),d.id.replace(/\|/g,' ')+'：'+(d.error?'読み取れませんでした（'+d.error+'）':(d.has.join('・')||'なし')+'を受け取り済み。残りの表を貼ってください。')))}
  const more=panel(section(m,''));
  fold(more,'guide','使い方とことば',{note:'はじめての方へ',open:!seen()&&!fresh,lazy:box=>guide(box,()=>{remember();setOpen('guide',false);render()},seen(),S)});
  if((auto()||fresh)&&!S.sport)fold(more,'pasteY','手で貼って予想する',{lazy:box=>box.append(el('p','note','ふだんは要りません。自動で取れないときに使います。'),pasteBox('チャリロトの「出走表詳細」と「オッズ表詳細」のページを全部コピーして、ここに貼ってください。'))});
}
// 使い方は、読み終えるまで開いておく（読んだ印はこの端末のブラウザに置く。使えないときは閉じたままにする）。7.0.0で中身が変わったので、もう1度だけ開く
const seen=()=>{try{return localStorage.getItem('keirin-guide')==='7'}catch{return true}},remember=()=>{try{localStorage.setItem('keirin-guide','7')}catch{}};

// ── 結果
function kekka(m){
  if(!auto()&&!S.sport&&!newcomer())m.append(pasteBox('KEIRIN.JPの「結果詳細」のページを全部コピーして、ここに貼ってください（何レース分でも）。'));
  lastMessage(m);const x=ctx(),t=now();
  if(last?.kind==='結果'){const list=last.items.filter(it=>it.race&&!skipHidden(it.race,S.sport));if(list.length){const s=section(m,'いま記録した結果');for(const it of list)add(panel(s,'pad'),el('h3',null,nameOf(it.race)),detail(it.race,S,t))}}
  const wait=S.pending.filter(v=>(v.tickets.length||v.miokuri)&&!skipHidden(v,S.sport)&&!stillOpen(v,t)).sort(byClose);
  // 待ち一覧から全5競技の結果検索へ。自動取得は従来の設定・待ち時間・上限を尊重する。
  const need=[...new Map([...wait,...S.races.filter(v=>v.status==='払戻待ち'&&!skipHidden(v,S.sport)&&!stillOpen(v,t))].map(v=>[v.id,v])).values()];
  if(need.length)fold(panel(section(m,'')),'resultSearch','結果サイト検索',{note:num(need.length)+'レース',lazy:b=>{
    b.append(el('p','note','レースごとに日付・会場・番号を入れて検索します。確定結果がまだ取得できない間は待機します。'));
    if(auto()&&api.resultCheck)b.append(button('自動照合を再確認',q=>work(q,'確認中…',async()=>{const k=api,r=await k.resultCheck();if(k===api){take(r.summary);render();toast('自動照合を確認しました。未確定の結果は待機します。')}})));
    if(S.sport==='chihou'&&api.narImport){
      const a=el('a','btn sub','公式レース情報の入手方法');a.href='https://www.keiba.go.jp/pdf/manual/data_pdf_manual.pdf';a.target='_blank';a.rel='noopener noreferrer';
      const inp=el('input');inp.type='file';inp.accept='.zip,application/zip';inp.setAttribute('aria-label','公式レース情報ZIP');const out=el('p','note','');
      inp.onchange=async()=>{const f=inp.files?.[0],k=api;if(!f)return;try{if(f.size>8*1024*1024)throw Error('8MB以内のレース情報ZIPを選んでください');
        const bytes=new Uint8Array(await f.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
        const r=await k.narImport(btoa(str));if(k===api){take(r.summary);render();toast('公式成績で'+r.out.settled+'レースを照合しました。残りは結果待ちです。')}
      }catch(e){out.textContent=e.message}finally{inp.value=''}};
      b.append(el('h4',null,'地方競馬：公式成績ファイルで照合'),el('p','note','地方競馬情報サイトの「レース情報」ZIPをブラウザから保存して選択してください。未確定・同着・不一致は記録しません。'),a,inp,out);
    }
    for(const v of need){const z=resultSearchBox(v,S,t);if(z)b.append(z)}
  }});
  if(wait.length)fold(panel(section(m,'')),'waitK','結果待ち',{note:num(wait.length)+'レース',lazy:b=>{b.append(el('p','note',auto()?S.sport==='fune'?'締切の15分ほどあとに入ります。未取得分は翌朝の公式成績で再確認し、欠損があれば待機します。':'締切の10〜20分ほどあとに、自動で入ります。':'結果詳細を貼ると、当たりはずれが入ります。'));for(const v of wait)raceRow(b,v,x)}});
  const G=S.races.filter(v=>v.status!=='結果待ち'&&(v.tickets.length||v.miokuri)&&!skipHidden(v,S.sport)),mine=G.filter(v=>v.hou),mae=G.filter(v=>!v.hou),s=section(m,'これまでの結果');
  const list=(p,L,key,open)=>[...new Set(L.map(v=>v.date))].sort().reverse().forEach((day,i)=>{const D=L.filter(v=>v.date===day),T=tally(D,true),h=el('span','dh');
    h.append(el('b',null,md(day)),el('span',null,T.n?num(T.n)+'レースで'+(T.hit?num(T.hit)+'回当たり':'当たり無し'):'成績に数えないレース'),el('span','rr strong '+(T.n?(T.net>=0?'plus':'minus'):''),T.n?signed(T.net):'—'));
    fold(p,key+day,h,{open:open&&i===0,cls:'dayfold',lazy:box=>{const at=v=>closeAt(v)??0;for(const v of [...D].sort((a,b)=>at(b)-at(a)||a.venue.localeCompare(b.venue)||b.round-a.round))raceRow(box,v,x)}})});
  if(!mine.length)s.append(el('p','note',S.races.some(v=>skipHidden(v,S.sport)&&v.result)?'表示する結果はありません。見送り判定の記録・照合は保持しています。':'まだありません。結果が出ると、日ごとに並びます。'));else list(panel(s),mine,'day|',true);
  if(mae.length)fold(panel(section(m,'')),'maeK','前の買い方のころの結果',{note:num(mae.length)+'レース',lazy:b=>{b.append(el('p','note in','3連複で穴だけを買っていたころ（12月29日まで）の結果です。いまの成績には入れていません。'));list(b,mae,'mae|',false)}});
  if(S.olderDays)s.append(el('p','note','それより前の'+S.olderDays+'日分は、成績に入っています。'));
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
