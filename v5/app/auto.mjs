// オートレースの画面（6.27.0）：1枚で全部見える。今は「買わずに、予想と記録だけ」。
import {el,add,pct,yen,num,signed,hm,md,fold,section,panel,stats,facts,button,toggle,table,caps,oneIn} from './parts.mjs';
const times=o=>o==null?'—':Number(o).toFixed(1)+'倍';
const nameOf=v=>v.place+' '+v.no+'R';
// 大きな長さの帯（決まった幅の中で、どこまで来たか）
function progress(x){const b=el('div','nagasa'),i=el('i');i.style.width=(100*Math.min(1,Math.max(0,x))).toFixed(1)+'%';b.append(i);return b}
function lines(box,v,list,mark){for(const [i,p] of list.entries()){const r=el('div','au-top');r.append(caps(p.k,mark&&v.result?.k===p.k?'hit':''),el('span',null,oneIn(p.p)),add(el('span'),el('b',null,times(p.o))));if(!i)r.classList.add('first');box.append(r)}}
function detail(box,v){
  if(v.picks.length){box.append(el('h4',null,'試しの買い目（買っていません）'));lines(box,v,v.picks,true)}
  if(v.top.length){box.append(el('h4',null,'いちばん来やすいとみた3組'));lines(box,v,v.top,true)}
  if(v.result?.state==='確定'&&v.result.k)box.append(facts([['結果',caps(v.result.k,'small')],['3連複の払戻',v.result.pay?yen(v.result.pay):'読み取れませんでした'],['予想の中での順位',v.result.rank?v.result.rank+'番目':null]]));
  else if(v.result)box.append(el('p','note',v.result.state==='中止'?'中止・不成立です。成績には数えません。':'結果を読み取れませんでした。'));
  box.append(el('h4',null,'選手'),table(['車','選手','ハンデ','試走'],v.riders.map(r=>[caps([r.n],'small'),r.name||'—',r.gone?'欠車':r.hande==null?'—':r.hande+'m',r.trial?r.trial.toFixed(2):'—']),{num:[2,3]}));
  box.append(el('p','note',[v.track?'走路は'+v.track:null,v.distance?num(v.distance)+'m':null,v.at?hm(v.at)+'に予想':'締切までに予想できませんでした',v.at&&!v.trial?'試走タイムが出る前の予想です':null].filter(Boolean).join('。')+'。'));
}
export function raceLine(parent,v,now){
  const s=el('span','row'),t=Date.parse(v.close),r=v.result,mid=add(el('span','rm'),add(el('span','rn'),el('b',null,nameOf(v)))),k=el('span','rk');
  for(const p of (v.picks.length?v.picks:v.top.slice(0,1)))k.append(caps(p.k,'small'+(r?.k===p.k?' hit':'')));mid.append(k);
  s.append(add(el('time','rt'+(t<=now?' past':'')),el('b',null,hm(v.close)),el('small',null,'締切')),mid,el('span','rr'+(v.hit?' strong plus':''),r?r.state==='確定'?(v.hit?'当たり':'外れ'):r.state:t>now?'あと'+Math.max(1,Math.round((t-now)/6e4))+'分':'結果待ち'));
  fold(parent,'auto|'+v.id,s,{cls:'race',lazy:box=>detail(box,v)});
}
export function autoScreen(m,A,{api,work,render,toast,setA}){
  const now=Date.parse(A.now),F=A.fetch,T=A.total,put=(t,c='due')=>m.append(el('p','msg '+c,t));
  for(const e of F.errors)put(e.text+'。');
  // いま何をしているか
  {const s=section(m,'お試し中'),p=panel(s,'pad'),left=Math.max(0,A.goal-T.n);
    p.append(el('p',null,left?'買わずに、予想と記録だけをしています。':'記録が'+A.goal+'レースたまりました。買うかどうかを、下の成績で考える時期です。'),progress(T.n/A.goal),el('p','note',T.n+'レース記録しました。'+(left?'あと'+left+'レースで、当たり具合を見て買い方を考えます。':'')))}
  // 次のレース
  {const s=section(m,'次のレース'),up=A.today.filter(v=>Date.parse(v.close)>now&&v.at&&!v.result)[0],p=panel(s,'pad');
    if(up){p.append(el('h3',null,nameOf(up)+'　締切 '+hm(up.close)));detail(p,up)}
    else if(!F.on)p.append(el('p',null,'自動取得が切れています。下の「自動で取る」を入れると始まります。'));
    else if(F.next)p.append(el('h3',null,hm(F.next.at)+'に予想します'),el('p','note',F.next.race+'から（残り'+F.left+'レース）。試走タイムが出てから予想するので、締切の15分ほど前になります。'));
    else if(F.known&&F.places&&!F.places.length)p.append(el('h3',null,'今日の開催はありません'),el('p','note','次に開催がある日は、自動で始めます。'));
    else if(F.known&&F.timed)p.append(el('h3',null,'今日の予想は終わりました'),el('p','note','あすも自動で始まります。'));
    else p.append(el('h3',null,'今日の開催を調べています'),el('p','note','朝8時から調べ始めます。'))}
  const past=A.today.filter(v=>v.result||Date.parse(v.close)<=now).reverse();
  if(past.length){const p=panel(section(m,'今日のレース',{aside:past.length+'レース'}));for(const v of past)raceLine(p,v,now)}
  // 成績
  {const s=section(m,'成績');
    if(!T.n)s.append(el('p','note','まだありません。結果が入ると、ここに出ます。'));
    else{s.append(stats([['試しの当たり',T.hit+'／'+T.buys],['もし買っていたら',T.stake?signed(T.back-T.stake):'—',T.back>=T.stake?'plus':'minus'],['予想の点数',A.score?A.score.points+'点':'—']]));
      s.append(el('p','note','1点100円で試した計算です（実際には買っていません）。点数は、でたらめを0点、オッズを100点としたものです。'+(T.n<50?'件数が少ないうちは、大きく動きます。':'')));
      const p=panel(s);
      fold(p,'auto-days','日ごとの成績',{lazy:b=>b.append(table(['日','レース','当たり','収支'],A.days.map(d=>[md(d.day),d.n,d.hit,signed(d.back-d.stake)]),{num:[1,2,3]}))});
      fold(p,'auto-manabi','学んでいること',{lazy:b=>{b.append(facts([['結果から学んだレース',num(A.learned)],['いちばん来やすいとみた組が来た',T.top1+'回（'+pct(T.top1/T.n)+'）'],['予想の作り方の試し',num(A.loop.rounds)+'回・入れ替え'+num(A.loop.changes)+'回']]));
        if(A.loop.top.length)b.append(el('h4',null,'重く見ているもの'),table(['項目','重さ'],A.loop.top.map(x=>[x.name,x.w.toFixed(2)]),{num:[1]}))}})}}
  // 設定
  {const p=panel(section(m,'設定'));
    p.append(toggle('自動で取る','公式サイトから、出走表・オッズ・結果を取ります。今日は'+F.count+'回（上限'+F.max+'回）',F.on,b=>work(b,'',async()=>{setA(await api.auto.set(!F.on));render();toast(F.on?'自動取得を切りました':'自動取得を入れました')})));
    const l=el('div','line');p.append(l);l.append(facts([['ドライブに保存',A.backup.error?'できていません（'+A.backup.error+'）':A.backup.drive?md(new Date(Date.parse(A.backup.drive)+9*3600e3).toISOString().slice(0,10))+' '+hm(A.backup.drive):'まだです'],['記録',num(A.events)+'件']]),button('今すぐ保存する',b=>work(b,'保存中…',async()=>{setA(await api.auto.backup());render();toast('保存しました')})));
    fold(p,'auto-modosu','控えから戻す',{note:'スマホを替えたとき',lazy:b=>{const f=el('input');f.type='file';f.accept='.json,application/json';f.setAttribute('aria-label','オートレースの控えのファイル');
      f.onchange=async()=>{const x=f.files?.[0];if(!x)return;try{setA(await api.auto.importJSON(JSON.parse(await x.text())));render();toast('控えから戻しました')}catch(e){toast(e.message)}};b.append(el('p','note','ドライブの「keirin-v5_auto.json」を選んでください。'),f)}})}
}
