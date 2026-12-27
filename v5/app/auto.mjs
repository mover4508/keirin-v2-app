// オートレースの画面（6.27.0）。6.42.0から、競輪と同じ5つのタブ（予想・結果・成績・学習・設定）に分けた。前は1枚に全部並べていた。
import {el,add,pct,yen,num,signed,hm,md,fold,section,panel,stats,facts,button,toggle,table,caps,oneIn} from './parts.mjs';
import {bank} from './bank.mjs';
import {phaseLine} from './race.mjs';
import {lap,flow,strip,legend} from './charts.mjs';
import {missBox,mostMiss,verdict} from './gaiin.mjs';
import {chip,item} from './gakushu.mjs';
import {ways,redoFacts,rulesNote,rulesBox,rulesAlert,lookback} from './susumekata.mjs';
const nameOf=v=>v.place+' '+v.no+'R';
function lines(box,v,list,mark){for(const [i,p] of list.entries()){const r=el('div','au-top');r.append(caps(p.k,mark&&v.result?.k===p.k?'hit':''),el('span',null,'当たりは'+oneIn(p.p)));if(!i)r.classList.add('first');box.append(r)}}
function detail(box,v){
  if(v.picks.length){box.append(el('h4',null,'買い目（1点100円）'));lines(box,v,v.picks,true);}
  if(v.result?.state==='確定'&&v.result.k)box.append(facts([['結果',caps(v.result.k,'small')],['3連複の払戻',v.result.pay?yen(v.result.pay):'読み取れませんでした'],['予想の中での順位',v.result.rank?v.result.rank+'番目':null]]));
  else if(v.result)box.append(el('p','note',v.result.state==='中止'?'中止・不成立です。成績には数えません。':'結果を読み取れませんでした。'));
  riders(box,v);
}
function riders(box,v){
  box.append(el('h4',null,'選手'),table(['車','選手','ハンデ','試走'],v.riders.map(r=>[caps([r.n],'small'),r.name||'—',r.gone?'欠車':r.hande==null?'—':r.hande+'m',r.trial?r.trial.toFixed(2):'—']),{num:[2,3]}));
  box.append(el('p','note',[v.track?'走路は'+v.track:null,v.distance?num(v.distance)+'m':null,v.at?hm(v.at)+'に予想':'締切までに予想できませんでした',v.at&&!v.trial?'試走タイムが出る前の予想です':null].filter(Boolean).join('。')+'。'));
}
export function raceLine(parent,v,now){
  const s=el('span','row'),t=Date.parse(v.close),r=v.result,mid=add(el('span','rm'),add(el('span','rn'),el('b',null,nameOf(v)))),k=el('span','rk');
  for(const p of v.picks)k.append(caps(p.k,'small'+(r?.k===p.k?' hit':'')));mid.append(k);
  s.append(add(el('time','rt'+(t<=now?' past':'')),el('b',null,hm(v.close)),el('small',null,'締切')),mid,el('span','rr'+(v.hit?' strong plus':''),r?r.state==='確定'?(v.hit?'当たり':'外れ'):r.state:t>now?'あと'+Math.max(1,Math.round((t-now)/6e4))+'分':'結果待ち'));
  fold(parent,'auto|'+v.id,s,{cls:'race',lazy:box=>detail(box,v)});
}
// いま買ってよいか：締切15分前に買い目を出し、5分前に欠車などを確かめて決める。言い方は競輪とそろえる
export function autoPhase(v,A,now,only){
  const left=(Date.parse(v.close)-now)/6e4,F=A.fetch;
  if(F.sure?.includes(v.id))return only?{fixed:true,only,title:'決まりました',text:'記録だけ。買わずに結果を待ちます。'}:{fixed:true,title:'いま買えます',text:hm(v.close)+'の締切までに買います。'};
  if(!F.on||left<=1||F.unsure?.includes(v.id))return {title:'仮の買い目',text:'締切前の確かめができていません。欠車がないか、公式サイトで見てください。'};
  const at=hm(new Date(Date.parse(v.close)-5*6e4).toISOString());
  return {only,title:only?'まだ決まっていません':'まだ買わない',text:left>5?at+'に、欠車などを確かめて決まります。':'いま確かめています。このままお待ちください。'};
}
const sumOf=L=>{const D=L.filter(v=>v.result?.state==='確定'&&v.picks.length&&!(v.hit&&!v.back)),stake=D.reduce((a,v)=>a+v.stake,0),back=D.reduce((a,v)=>a+v.back,0);return {n:D.length,hit:D.filter(v=>v.hit).length,net:back-stake}};
const color=T=>T.n?(T.net>=0?'plus':'minus'):'';

// ── 予想。返り値は、締切までの残りを1秒ごとに動かすための図（無ければ null）
function yoso(m,A,x){
  const {now,only}=x,F=A.fetch,ups=A.today.filter(v=>Date.parse(v.close)>now&&v.at&&!v.result),v=ups[0];let dial=null;
  rulesAlert(m,x.S?.rules,'オート',now);
  for(const e of F.errors)m.append(el('p','msg due',e.text+'。'));
  const p=v?autoPhase(v,A,now,only):null,s=section(m,v&&!only?'次に買うレース':'次のレース');s.classList.add('hero');
  if(v){
    const d=bank({from:60,mark:5,cars:(v.picks[0]?.k||'').split('-').filter(Boolean).map(Number),label:nameOf(v)});s.append(d.node);d.sub(hm(v.close)+' 締切');dial={d,close:Date.parse(v.close)};
    s.append(phaseLine(p));lines(s,v,v.picks);
    s.append(el('p','note',(only?'上の組を100円ずつ買ったことにして、成績に記録します。':'3連複で、上の組を100円ずつ買います。')+'3人が3着までに入れば当たりです（順番は関係ありません）。'));
    fold(s,'auto-hero|'+v.id,'このレースをくわしく見る',{cls:'plain',lazy:b=>{if(v.picks.length>1)b.append(facts([['当たる見込み',oneIn(v.chance)]]));riders(b,v)}});
    if(ups.length>1){const q=panel(section(m,'このあとのレース',{aside:ups.length-1+'レース'}));for(const u of ups.slice(1))raceLine(q,u,now)}
  }else{
    const d=bank({from:60});s.append(d.node);d.move(60);const say=(a,b,c)=>{d.top(a);d.big([el('b',b.length>5?'long':null,b)]);d.sub(c)};
    if(!F.on){say('自動取得が','切れています','「設定」で入れると始まります')}
    else if(F.rest)say('自動取得は',hm(F.rest)+'まで休み','サイトから読み取れなかったため');
    else if(F.next)say('次の買い目は',hm(F.next.at),F.next.race+'から（残り'+F.left+'レース）');
    else if(F.known&&F.places&&!F.places.length)say('今日の開催は','ありません','次の開催日に、自動で始めます');
    else if(F.known&&F.timed)say('今日の予想は','終わりました','あすも自動で始まります');
    else say('今日の開催を','調べています','朝8時から調べ始めます');
    if(F.on&&F.next)s.append(el('p','note center','試走タイムを見てから決めるので、締切の15分ほど前に出ます。'))}
  const D=A.today.filter(v=>v.at),T=sumOf(D);
  section(m,'今日',{aside:md(A.day)}).append(stats([['予想',D.length+'R'],['当たり',T.n?T.hit+'／'+T.n:'—'],['収支',T.n?signed(T.net):'—',color(T)]]));
  waiting(m,A,now);
  if(only)m.append(el('p','note','いまは「記録だけ」です。買わずに、結果を確かめます（「設定」で変えられます）。'));
  fold(panel(section(m,'')),'auto-guide','使い方とことば',{note:'はじめての方へ',lazy:b=>guide(b,A)});
  return dial;
}
function waiting(m,A,now){const W=[...(A.wait||[]),...A.today.filter(v=>v.at&&!v.result&&Date.parse(v.close)<=now)];if(!W.length)return;const p=panel(section(m,'結果待ち',{note:'結果は、締切の10分ほどあとに自動で入ります。',aside:W.length+'レース'}));for(const v of W)raceLine(p,v,now)}
function guide(b,A){
  const ol=el('ol','steps');for(const [t,s] of [['待つ','締切の15分ほど前に、買い目が出ます。オートは、どのレースも見送りません。'],['「いま買えます」と出たら、買う','締切の5分前に、欠車などを確かめて決まります。初めは「記録だけ」なので、買うときは「設定」で切ります。'],['結果を待つ','締切の10分ほどあとに、結果と収支が自動で入ります。']])ol.append(add(el('li'),el('b',null,t),el('span',null,s)));
  const dl=el('dl','words');for(const [k,t] of [['ハンデ','強い選手ほど、後ろから走り始めます。30mなら、30m後ろからです。'],['試走','レースの前に走って計るタイムです。小さいほど速く、予想のいちばんの手がかりです。'],['走路','良は乾いた路面、湿はぬれた路面、斑（まだら）はその間です。得意な選手が変わります。'],['穴','予想で、約'+num(A.buy.ana)+'回に1回より来にくい組です。オートはオッズを見ずに選ぶので、払戻は買う前には分かりません。']])dl.append(el('dt',null,k),el('dd',null,t));
  b.append(ol,el('h4',null,'ことば'),dl);
}

// ── 結果
function kekka(m,A,x){
  waiting(m,A,x.now);
  const L=[...A.today.filter(v=>v.result),...(A.races||[])],days=[...new Set(L.map(v=>v.date))].sort().reverse(),s=section(m,'これまでの結果');
  if(!days.length){s.append(el('p','note','まだありません。結果が入ると、日ごとに並びます。'));return}
  const p=panel(s);days.forEach((day,i)=>{const list=L.filter(v=>v.date===day).sort((a,b)=>b.close.localeCompare(a.close)),T=sumOf(list),h=el('span','dh');
    h.append(el('b',null,md(day)),el('span',null,T.n?T.n+'レースで'+T.hit+'回当たり':'成績に数えないレース'),el('span','rr strong '+color(T),T.n?signed(T.net):'—'));
    fold(p,'auto-day|'+day,h,{open:i===0&&T.n>0,cls:'dayfold',lazy:b=>{for(const v of list)raceLine(b,v,x.now)}})});
  if(A.olderDays)s.append(el('p','note','それより前の'+A.olderDays+'日分は、成績に入っています。'));
}

// ── 成績
function seiseki(m,A){
  const T=A.total,s=section(m,'成績');
  if(!T.n){s.append(el('p','note','まだありません。結果が入ると、ここに出ます。'));return}
  const net=T.back-T.stake,C=A.curve||[];s.classList.add('hero');
  s.append(el('p','bigno '+(net>=0?'plus':'minus'),signed(net)),el('p','lead',num(T.buys)+'レースで'+yen(T.stake)+'分を買うと、'+yen(T.back)+'が戻る計算です。'),
    lap({value:T.stake?100*T.back/T.stake:0,top:'100円あたり',sub:'戻る計算です',flag:'1周で100円（元どおり）'}));
  add(s,add(el('p','told'),el('b',null,T.hit?'当たりは'+oneIn(T.hit/T.buys):'当たりはまだありません'),el('span',null,num(T.buys)+'レースで'+num(T.hit)+'回')));
  if(C.length>=5){const L=C.slice(-30);s.append(strip(L.map(x=>x.hit)),add(el('div','strip-foot'),legend([['hit','当たり'],['miss','外れ']]),el('span',null,'右が新しい')));
    let t=0;const V=[0,...C.map(x=>t+=x.d)];s.append(flow([{name:'収支',cls:'s1',values:V}],{marks:[{at:0,text:md(C[0].id.slice(0,10)).replace(/（.*/,'')},{at:V.length-1,text:'いま'}],tell:i=>i?[C[i-1].id.split('|').slice(1).join('')+'R',signed(V[i]),C[i-1].d>=0?'当たり（'+signed(C[i-1].d)+'）':'外れ（'+signed(C[i-1].d)+'）']:null}))}
  s.append(el('p','note','出した買い目を、全部1点100円で買ったときの計算です。'+(T.n<50?'まだ'+T.n+'レースなので、運で大きく動きます。':'')));
  const p=panel(section(m,'くわしく'));
  fold(p,'auto-days','日ごとの成績',{lazy:b=>b.append(table(['日','レース','当たり','収支'],A.days.map(d=>[md(d.day),d.n,d.hit,signed(d.back-d.stake)]),{num:[1,2,3]}))});
  if(A.gaiin?.shape.n>=5)fold(p,'auto-miss','外れの中身',{note:'最多は'+mostMiss(A.gaiin).text,lazy:b=>missBox(b,A.gaiin,'auto')});
}

// ── 学習。進め方は競輪と同じ8つ（6.43.0、susumekata.mjs）。中身は、オートの記録から出した数字
function gakushu(m,A,x){
  const T=A.total,G=A.loop,B=A.buy,tried=G.rounds+G.buyRounds,s=section(m,'自分で学び直しています');s.classList.add('hero');
  s.append(stats([['学んだレース',num(A.learned)],['試した案',num(tried)],['入れ替え',num(G.changes+G.buyChanges)]]));
  s.append(el('p','note',A.power?'来た組には、くじ引きで選ぶ場合の'+A.power.times.toFixed(1)+'倍の来やすさを付けていました。':'結果が入ると、予想の力を計算します。'));
  if(A.learned<50)s.append(el('p','note','まだ'+A.learned+'レースしか学んでいないので、見込みは大きくずれることがあります。'));
  const X=A.gaiin?.shape.n?A.gaiin:null,R=X?.shape.rows,F=A.fetch,P=(A.posts||[]).filter(p=>p.state!=='入れ替わり済み'),wait=P.filter(p=>!p.done).length,back=(A.posts||[]).filter(p=>p.state==='悪い').length,L=(x.S?.rules||[]).filter(r=>r.of==='オート'),M=x.S?.matome?.auto;
  const last=[...A.today,...(A.races||[])].filter(v=>v.result?.k&&v.result.rank).sort((a,b)=>b.close.localeCompare(a.close))[0];
  ways(m,'ag-',{
    pdca:[T.buys?'100円あたり'+yen(100*T.back/T.stake):'まだ',b=>{
      b.append(table(['目標','計画','実績'],[['当たりの回数',R?'約'+R[0].exp.toFixed(1)+'回':'—',num(T.hit)+'回'],['100円あたり','100円より上',T.stake?yen(100*T.back/T.stake):'—'],['予想の力','くじ引きより上',A.power?A.power.times.toFixed(1)+'倍':'—']],{num:[1,2]}));
      b.append(el('p','note',!T.buys?'結果が入ると、計画と実績を比べます。':(R&&Math.abs(R[0].n-R[0].exp)>2*Math.sqrt(R[0].exp)?'当たりの回数は、計画と大きくちがいます。':'当たりの回数は、計画とのちがいが運の範囲です。')+'100円あたりは、高い払戻が1つ出るだけで大きく動きます。改善は、買い方と予想を少しずつ変えて試します（'+num(tried)+'回）。'))}],
    ooda:[num(A.redo?.n||0)+'レース',redoFacts(A.redo,'締切の5分前に、出走表をもう1度取ります。','欠車・試走タイム・走路が変わっていないかを見ます。')],
    stpd:[X?(X.causes.length?'原因 '+X.causes.length+'つ':'かたよりなし'):'まだ',!X?[['観察','結果が入ると、ここに出ます。']]:
      [['観察',num(X.shape.n)+'レースで、当たり'+R[0].n+'回・外れ'+num(X.shape.n-R[0].n)+'回。いちばん多い外れは'+mostMiss(X).text+'の'+mostMiss(X).n+'回です。'],['分析','外れの中身は、'+verdict(X)],
      ['計画',X.causes.length?'試す案の半分を、この原因に近いものから選びます。':'原因と言えるずれが見つかったら、待たずに、近い案から試します。'],['実行','予想を'+num(G.rounds)+'回、買い方を'+num(G.buyRounds)+'回試しました。']]],
    capd:[wait?'確かめ中 '+wait+'件':P.length?'済み '+P.length+'件':'まだ',b=>{b.append(el('p','note','変えたあとも、前のやり方に同じレースを予想させて、新しい結果だけで比べます。前の方がはっきり良ければ、レース数を待たずに戻します。'));
      if(!P.length)b.append(el('p',null,'次に入れ替えがあると、ここに出ます。'));for(const p of P.slice(0,8))b.append(item(chip(p.state),p.kind+'：'+p.text,'変えたあと '+p.n+'レース'))}],
    dcap:['入れ替え '+num(G.changes+G.buyChanges)+'回',[['実行','少し変えた案を、これまでの記録で'+num(tried)+'回試しました。'],['評価','記録の前半と後半の、両方で良い案だけを残します。'],['改善','予想を'+num(G.changes)+'回、買い方を'+num(G.buyChanges)+'回入れ替えました。'],['計画',back?back+'件は、新しい結果が悪かったので戻しました。':'新しい結果で悪ければ、自動で前に戻します。']]],
    pdr:[M?.n?'届きました':'朝7時台',[['準備',F.timed?'今日の'+num(F.timed)+'レースの締切を調べました。':'朝8時から、その日の開催と締切を調べます。'],['実行','今日は'+num(A.today.filter(v=>v.at).length)+'レースを予想しました。'],['振り返り',lookback(M)||'朝7時台に、昨日のまとめを知らせます。']]],
    pds:[num(A.learned)+'レース',[['計画','結果が出る前に、3人の組ごとの来やすさを出します。'],['実行','締切の前に、予想を記録します。あとから書き替えません。'],['見直し',(last?'いちばん新しいのは'+nameOf(last)+'。来た組は、予想で'+num(last.result.rank)+'番目に来やすいとみた組でした。':'')+'来た組を高く見ていた予想ほど、次から重く使います。']]],
    sdca:[rulesNote(L),b=>rulesBox(b,L)]});
  const p=panel(section(m,'くわしく'));
  fold(p,'auto-kai','今の買い方',{note:B.cap>1?'1〜'+B.cap+'点':'1点',lazy:b=>b.append(facts([['買う組（穴）','予想で約'+num(B.ana)+'回に1回より来にくい組'],['点数',B.cap>1?'1〜'+B.cap+'点':'1点'],['2点目からの条件','来る見込み'+pct(B.addMin,1)+'以上'],['オッズ','使いません']]),el('p','note','結果で自動で変わります（'+num(G.buyRounds)+'回試して、入れ替えは'+num(G.buyChanges)+'回）。'))});
  fold(p,'auto-tsukuri','予想の作り方',{note:'入れ替え'+num(G.changes)+'回',lazy:b=>{b.append(facts([['作り方','タイムから '+pct(G.time||0,0)+'・着順から '+pct(1-(G.time||0),0)],['学んだ選手の過去走',A.hashiri?num(A.riders)+'人・'+num(A.hashiri)+'走':null],['記者の予想印が入った',A.marks!=null?num(A.marks)+'レース':null],['いちばん来やすいとみた組が来た',T.n?T.top1+'回（'+pct(T.top1/T.n)+'）':null]]));
    if(G.top.length)b.append(el('h4',null,'重く見ているもの'),table(['項目','重さ'],G.top.map(x=>[x.name,x.w.toFixed(2)]),{num:[1]}))}});
}

// ── 設定
function settei(m,A,{S,api,work,render,toast,setA,take}){
  const F=A.fetch,C=S?.fetch?.cfg,p=panel(section(m,'自動取得'));
  p.append(toggle('自動で取る','公式サイトから、出走表と結果を取ります。今日は'+F.count+'回（上限'+F.max+'回）',F.on,b=>work(b,'',async()=>{setA(await api.auto.set(!F.on));render();toast(F.on?'自動取得を切りました':'自動取得を入れました')})));
  if(C&&api.fetchSet)p.append(toggle('記録だけにする（買わない）','買う知らせを出さず、結果だけを確かめます。競輪と共通の設定です',C.kiroku,b=>work(b,'',async()=>{const r=await api.fetchSet({kiroku:!C.kiroku});take(r.summary);render();toast(r.fetch.cfg.kiroku?'記録だけにしました':'買う時を知らせるようにしました')})));
  const q=panel(section(m,'保存')),l=el('div','line');q.append(l);
  l.append(facts([['ドライブに保存',A.backup.error?'できていません（'+A.backup.error+'）':A.backup.drive?md(new Date(Date.parse(A.backup.drive)+9*3600e3).toISOString().slice(0,10))+' '+hm(A.backup.drive):'まだです'],['記録',num(A.events)+'件']]),button('今すぐ保存する',b=>work(b,'保存中…',async()=>{setA(await api.auto.backup());render();toast('保存しました')})));
  fold(q,'auto-modosu','控えから戻す',{note:'スマホを替えたとき',lazy:b=>{const f=el('input');f.type='file';f.accept='.json,application/json';f.setAttribute('aria-label','オートレースの控えのファイル');
    f.onchange=async()=>{const x=f.files?.[0];if(!x)return;try{setA(await api.auto.importJSON(JSON.parse(await x.text())));render();toast('控えから戻しました')}catch(e){toast(e.message)}};b.append(el('p','note','ドライブの「keirin-v5_auto.json」を選んでください。'),f)}});
  section(m,'').append(el('p','note','アプリの更新や、自動で起動し直す設定は、競輪の「設定」にあります。'));
}
// tab：競輪と同じ5つ
export function autoScreen(m,A,x){return ({yoso,kekka,seiseki,gakushu,hozon:settei})[x.tab||'yoso'](m,A,x)||null}
