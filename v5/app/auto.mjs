// オートレースの画面（6.27.0）：1枚で全部見える。6.28.0から、1レース目から買い目を出す。
import {el,add,pct,yen,num,signed,hm,md,fold,section,panel,facts,button,toggle,table,caps,oneIn} from './parts.mjs';
import {lap,flow,strip,legend} from './charts.mjs';
import {missBox,mostMiss} from './gaiin.mjs';
const nameOf=v=>v.place+' '+v.no+'R';
function lines(box,v,list,mark){for(const [i,p] of list.entries()){const r=el('div','au-top');r.append(caps(p.k,mark&&v.result?.k===p.k?'hit':''),el('span',null,'当たりは'+oneIn(p.p)));if(!i)r.classList.add('first');box.append(r)}}
function detail(box,v){
  if(v.picks.length){box.append(el('h4',null,'買い目（1点100円）'));lines(box,v,v.picks,true);}
  if(v.result?.state==='確定'&&v.result.k)box.append(facts([['結果',caps(v.result.k,'small')],['3連複の払戻',v.result.pay?yen(v.result.pay):'読み取れませんでした'],['予想の中での順位',v.result.rank?v.result.rank+'番目':null]]));
  else if(v.result)box.append(el('p','note',v.result.state==='中止'?'中止・不成立です。成績には数えません。':'結果を読み取れませんでした。'));
  box.append(el('h4',null,'選手'),table(['車','選手','ハンデ','試走'],v.riders.map(r=>[caps([r.n],'small'),r.name||'—',r.gone?'欠車':r.hande==null?'—':r.hande+'m',r.trial?r.trial.toFixed(2):'—']),{num:[2,3]}));
  box.append(el('p','note',[v.track?'走路は'+v.track:null,v.distance?num(v.distance)+'m':null,v.at?hm(v.at)+'に予想':'締切までに予想できませんでした',v.at&&!v.trial?'試走タイムが出る前の予想です':null].filter(Boolean).join('。')+'。'));
}
export function raceLine(parent,v,now){
  const s=el('span','row'),t=Date.parse(v.close),r=v.result,mid=add(el('span','rm'),add(el('span','rn'),el('b',null,nameOf(v)))),k=el('span','rk');
  for(const p of v.picks)k.append(caps(p.k,'small'+(r?.k===p.k?' hit':'')));mid.append(k);
  s.append(add(el('time','rt'+(t<=now?' past':'')),el('b',null,hm(v.close)),el('small',null,'締切')),mid,el('span','rr'+(v.hit?' strong plus':''),r?r.state==='確定'?(v.hit?'当たり':'外れ'):r.state:t>now?'あと'+Math.max(1,Math.round((t-now)/6e4))+'分':'結果待ち'));
  fold(parent,'auto|'+v.id,s,{cls:'race',lazy:box=>detail(box,v)});
}
export function autoScreen(m,A,{api,work,render,toast,setA,only=false}){
  const now=Date.parse(A.now),F=A.fetch,T=A.total,put=(t,c='due')=>m.append(el('p','msg '+c,t));
  for(const e of F.errors)put(e.text+'。');
  if(only)m.append(el('p','note','いまは「記録だけ」です。買わずに、結果を確かめます（競輪の「設定」で変えられます）。'));
  // 次に買うレース。買い目がいちばん上に来るように出す
  {const ups=A.today.filter(v=>Date.parse(v.close)>now&&v.at&&!v.result),up=ups[0],s=section(m,up&&!only?'次に買うレース':'次のレース'),p=panel(s,'pad');
    if(up){const mins=Math.max(1,Math.round((Date.parse(up.close)-now)/6e4));
      p.append(el('h3',null,nameOf(up)),el('p',null,'締切 '+hm(up.close)+'（あと'+mins+'分）'));
      if(up.picks.length>1)p.append(el('p',null,'このレースの当たる見込み：'+oneIn(up.chance)));
      detail(p,up);
      p.append(el('p','note',A.learned<50?'まだ'+A.learned+'レースしか学んでいないので、見込みは大きくずれることがあります。':mins>5?'締切5分前に、欠車などがないか確かめます。':'決定です。もう変わりません。'));
      if(ups.length>1){const q=panel(section(m,'このあとのレース',{aside:ups.length-1+'レース'}));for(const v of ups.slice(1))raceLine(q,v,now)}}
    else if(!F.on)p.append(el('p',null,'自動取得が切れています。下の「自動で取る」を入れると始まります。'));
    else if(F.rest)p.append(el('h3',null,hm(F.rest)+'まで休んでいます'),el('p','note','サイトから読み取れなかったので、間をあけています。'));
    else if(F.next)p.append(el('h3',null,hm(F.next.at)+'に買い目が出ます'),el('p','note',F.next.race+'から（残り'+F.left+'レース）。試走タイムを見てから決めるので、締切の15分ほど前になります。'));
    else if(F.known&&F.places&&!F.places.length)p.append(el('h3',null,'今日の開催はありません'),el('p','note','次に開催がある日は、自動で始めます。'));
    else if(F.known&&F.timed)p.append(el('h3',null,'今日の予想は終わりました'),el('p','note','あすも自動で始まります。'));
    else p.append(el('h3',null,'今日の開催を調べています'),el('p','note','朝8時から調べ始めます。'))}
  const past=A.today.filter(v=>v.result||Date.parse(v.close)<=now).reverse();
  if(past.length){const p=panel(section(m,'今日のレース',{aside:past.length+'レース'}));for(const v of past)raceLine(p,v,now)}
  // 成績
  {const s=section(m,'成績');
    if(!T.n)s.append(el('p','note','まだありません。結果が入ると、ここに出ます。'));
    else{const net=T.back-T.stake,C=A.curve||[];s.classList.add('hero');
      s.append(el('p','bigno '+(net>=0?'plus':'minus'),signed(net)),el('p','lead',num(T.buys)+'レースで'+yen(T.stake)+'分を買うと、'+yen(T.back)+'が戻る計算です。'),
        lap({value:T.stake?100*T.back/T.stake:0,top:'100円あたり',sub:'戻る計算です',flag:'1周で100円（元どおり）'}));
      add(s,add(el('p','told'),el('b',null,T.hit?'当たりは'+oneIn(T.hit/T.buys):'当たりはまだありません'),el('span',null,num(T.buys)+'レースで'+num(T.hit)+'回')));
      if(C.length>=5){const L=C.slice(-30);s.append(strip(L.map(x=>x.hit)),add(el('div','strip-foot'),legend([['hit','当たり'],['miss','外れ']]),el('span',null,'右が新しい')));
        let t=0;const V=[0,...C.map(x=>t+=x.d)];s.append(flow([{name:'収支',cls:'s1',values:V}],{marks:[{at:0,text:md(C[0].id.slice(0,10)).replace(/（.*/,'')},{at:V.length-1,text:'いま'}],tell:i=>i?[C[i-1].id.split('|').slice(1).join('')+'R',signed(V[i]),C[i-1].d>=0?'当たり（'+signed(C[i-1].d)+'）':'外れ（'+signed(C[i-1].d)+'）']:null}))}
      s.append(el('p','note','出した買い目を、全部1点100円で買ったときの計算です。'+(T.n<50?'まだ'+T.n+'レースなので、運で大きく動きます。':'')));
      const p=panel(s);
      fold(p,'auto-days','日ごとの成績',{lazy:b=>b.append(table(['日','レース','当たり','収支'],A.days.map(d=>[md(d.day),d.n,d.hit,signed(d.back-d.stake)]),{num:[1,2,3]}))});
      if(A.gaiin?.shape.n>=5)fold(p,'auto-miss','外れの中身',{note:'最多は'+mostMiss(A.gaiin).text,lazy:b=>missBox(b,A.gaiin,'auto')});
      fold(p,'auto-manabi','学んでいること',{lazy:b=>{b.append(facts([['予想の力',A.power?'でたらめの'+A.power.times.toFixed(1)+'倍、来る組を言い当てる':null],['結果から学んだレース',num(A.learned)],['記者の予想印が入った',A.marks!=null?num(A.marks)+'レース（この版から使い始め）':null],['学んだ選手の過去走',A.hashiri?num(A.riders)+'人・'+num(A.hashiri)+'走':null],['いちばん来やすいとみた組が来た',T.top1+'回（'+pct(T.top1/T.n)+'）'],['予想の作り方','タイムから '+pct(A.loop.time||0,0)+'・着順から '+pct(1-(A.loop.time||0),0)],['予想の作り方の試し',num(A.loop.rounds)+'回・入れ替え'+num(A.loop.changes)+'回'],['買い方の試し',num(A.loop.buyRounds)+'回・入れ替え'+num(A.loop.buyChanges)+'回']]));
        b.append(el('h4',null,'今の買い方（結果で自動で変わります）'),facts([['買う組（穴）','予想で約'+num(A.buy.ana)+'回に1回より来にくい組'],['点数',A.buy.cap>1?'1〜'+A.buy.cap+'点':'1点'],['2点目からの条件','来る見込み'+pct(A.buy.addMin,1)+'以上'],['オッズ','使いません']]));
        if(A.loop.top.length)b.append(el('h4',null,'重く見ているもの'),table(['項目','重さ'],A.loop.top.map(x=>[x.name,x.w.toFixed(2)]),{num:[1]}))}})}}
  // 設定
  {const p=panel(section(m,'設定'));
    p.append(toggle('自動で取る','公式サイトから、出走表と結果を取ります。今日は'+F.count+'回（上限'+F.max+'回）',F.on,b=>work(b,'',async()=>{setA(await api.auto.set(!F.on));render();toast(F.on?'自動取得を切りました':'自動取得を入れました')})));
    const l=el('div','line');p.append(l);l.append(facts([['ドライブに保存',A.backup.error?'できていません（'+A.backup.error+'）':A.backup.drive?md(new Date(Date.parse(A.backup.drive)+9*3600e3).toISOString().slice(0,10))+' '+hm(A.backup.drive):'まだです'],['記録',num(A.events)+'件']]),button('今すぐ保存する',b=>work(b,'保存中…',async()=>{setA(await api.auto.backup());render();toast('保存しました')})));
    fold(p,'auto-modosu','控えから戻す',{note:'スマホを替えたとき',lazy:b=>{const f=el('input');f.type='file';f.accept='.json,application/json';f.setAttribute('aria-label','オートレースの控えのファイル');
      f.onchange=async()=>{const x=f.files?.[0];if(!x)return;try{setA(await api.auto.importJSON(JSON.parse(await x.text())));render();toast('控えから戻しました')}catch(e){toast(e.message)}};b.append(el('p','note','ドライブの「keirin-v5_auto.json」を選んでください。'),f)}})}
}
