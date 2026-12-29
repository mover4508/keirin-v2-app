// 成績タブ（6.16.0、図は6.22.0で作り直し）：お金の結果だけを、大事な順に。いちばん上は収支と「100円あたりの戻り」、細かい分け方は折りたたみに入れる。
//  見出しの下の太字は、その図から分かること（結論）。数字の表は「表で見る」にたたむ。
import {el,add,pct,yen,signed,num,hm,md,jstDay,oneIn,fold,section,panel,table,tally,facts} from './parts.mjs';
import {zu,lap,bars,columns,range,dots,strip,flow,chips,legend} from './charts.mjs';
import {closeAt} from './race.mjs';
import {yenBox,missBox,mostMiss,farBox} from './gaiin.mjs';

const roi=x=>x.stake?pct(x.back/x.stake):'—';
const per100=x=>x?.stake?100*x.back/x.stake:NaN; // 100円あたりの戻り（円）
const day=id=>String(id).split('|')[0],short=d=>+d.slice(5,7)+'/'+ +d.slice(8,10);
const raceName=id=>{const [d,v,r]=String(id).split('|');return short(d)+' '+v+r+'R'};
const daysAgo=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')-n*864e5).toISOString().slice(0,10);

export function seiseki(m,{S,render}){
  // 昨日のまとめ（6.32.0）：朝の知らせと同じ中身
  const M=S.matome;if(M){const row=(k,x)=>x.n?[k,x.n+'レースで'+(x.hit?x.hit+'回当たり':'当たり無し')+'　'+yen(x.stake)+'→'+yen(x.back)+(x.left?'（結果待ち'+x.left+'）':'')]:null;
    panel(section(m,'昨日のまとめ',{note:md(M.day)})).append(add(el('div','pad16'),facts([row('競輪',M.keirin),row('オート',M.auto),M.fune?row('競艇',M.fune):null,M.keiba?row('中央競馬',M.keiba):null,M.chihou?row('地方競馬',M.chihou):null,missed(M),M.off>=30?['止まっていた時間',M.off+'分']:null].filter(Boolean))))}
  const L=S.stats.live,s=section(m,'これまでの収支');s.classList.add('hero');
  if(!L.n){s.append(el('p','note','まだありません。買ったレースの結果が入ると、ここに出ます。'));zenbu(m,S);kako(m,S);return}
  s.append(el('p','bigno '+(L.net>=0?'plus':'minus'),signed(L.net)),
    el('p','lead',num(L.n)+'レースで'+yen(L.stake)+'分を買い、'+yen(L.back)+'が戻りました。'),
    lap({value:per100(L),top:'100円あたり',sub:'戻っています',flag:'1周で100円（元どおり）'}));
  const last=S.races.filter(v=>v.source==='v5'&&v.tickets.length&&['的中','不的中'].includes(v.status)).sort((a,b)=>(closeAt(a)??Date.parse(a.at))-(closeAt(b)??Date.parse(b.at))).slice(-30),hits=last.filter(v=>v.status==='的中').length;
  add(s,add(el('p','told'),el('b',null,'当たりは'+oneIn(L.hit/L.n)),el('span',null,num(L.n)+'レースで'+num(L.hit)+'回')));
  if(last.length>=5)s.append(strip(last.map(v=>v.status==='的中')),add(el('div','strip-foot'),legend([['hit','当たり'],['miss','外れ']]),el('span',null,'直近'+last.length+'レースで'+hits+'回（右が新しい）')));
  // 前の買い方（人気の組も買っていた）の当たりも入っているので、今の買い方の目安を添える（6.23.0）
  const hope=S.anaCompare?.hope;if(hope?.n>=10&&hope.p>0)s.append(el('p','note','いまは穴と大穴だけを買うので、当たるのは'+oneIn(hope.p)+'くらいが目安です（締切後のオッズから計算）。'));

  zenbu(m,S);kako(m,S);
  // オッズとの勝負（6.49.0）：プラスにするには、予想がオッズより当たることが要る。その目標までの今の位置
  const X=S.shobu;if(X?.sets.length){const now=X.sets.at(-1),was=X.sets.length>1?X.sets[0]:null,rate=x=>100*x.win/x.n,up=rate(now)>50;
    panel(section(m,'オッズとの勝負',{aside:'目標は勝ち越し'})).append(add(el('div','pad16'),zu('直近'+now.n+'レースは、'+now.win+'勝'+(now.n-now.win)+'敗'+(up?'。オッズに勝ち越し':rate(now)===50?'。互角':'。まだ負け越し'),
      columns(X.sets.map((x,i)=>({label:short(x.to),strong:i===X.sets.length-1,value:rate(x),detail:md(x.from)+'〜'+md(x.to)+'　'+x.n+'レースで'+x.win+'勝'+(x.n-x.win)+'敗'})),{goal:50,good:50.01,format:v=>String(Math.round(v))}),
      {how:'来た組を、予想とオッズのどちらが高く見ていたか。100レースごとの勝った割合（％）です。'+(S.sport?'オッズは取らず、来た組の払戻から逆に計算しています。':'オッズは、結果が出たあとに見ています。'),keys:[['goal','50％（互角）'],['up','勝ち越し']]})))}

  // なぜ減ったか（6.33.0）：100円の行き先と、外れの中身。結果の数字だけでなく、本当の原因を見せる
  const G=S.gaiin;
  if(G?.shape.n>=10){const p=panel(section(m,L.net<0?'なぜ減ったか':'お金の中身'));if(G.yen)p.append(add(el('div','pad16'),...yenBox(G.yen)));
    if(G.yen&&G.top)fold(p,'s-far','どこまで伸ばせるか',{note:'約'+Math.round(G.top.best)+'円',lazy:b=>farBox(b,G)});
    fold(p,'s-miss','外れの中身',{open:!G.yen,note:'最多は'+mostMiss(G).text,lazy:b=>missBox(b,G,'s')})}

  money(m,S,render);

  // 日ごと：100円あたりの戻り。押すとその日の中身が出る
  const today=jstDay(S.now),D=[...new Set(S.races.map(v=>v.date))].sort().map(date=>({date,...tally(S.races.filter(v=>v.date===date))})).filter(x=>x.n).slice(-10);
  if(D.length){const p=panel(section(m,'日ごと')),box=add(el('div','pad16'),zu('元を取れた日は、'+D.length+'日のうち'+D.filter(x=>x.back>=x.stake).length+'日',
      columns(D.map((x,i)=>({label:x.date===today?'今日':!i||x.date.slice(5,7)!==D[i-1].date.slice(5,7)?short(x.date):String(+x.date.slice(8,10)),strong:x.date===today,value:per100(x),detail:md(x.date)+'　'+x.n+'レースで'+x.hit+'回当たり。'+yen(x.stake)+'が'+yen(x.back)+'に（'+signed(x.net)+'）'})),{goal:100,good:100,tip:'棒を押すと、その日の中身が出ます'}),
      {how:'100円あたり、いくら戻ったか（円）です。',keys:[['goal','100円（元どおり）'],['up','元を取れた日']]}));
    p.append(box);fold(p,'s-days','表で見る',{lazy:b=>b.append(table(['日','当たり','回収率','収支'],[...D].reverse().map(x=>[short(x.date),x.hit+'／'+x.n,roi(x),cash(x.net)]),{num:[1,2,3]}))})}

  const more=panel(section(m,'くわしく'));
  // 穴と大穴（6.23.0。買う組の見比べ（穴・中穴・本命）と入れ替えた）：今の買い方で選ぶ組が、どちらでどれだけ戻るか
  const A=S.anaCompare;
  if(A?.rows?.some(x=>x.pts)){const luck=x=>x.exp?.pts?x.exp.ev/x.exp.pts:NaN,ok=A.rows.every(x=>!x.pts||x.exp.pts>=20),ex=A.rows.reduce((a,x)=>a+x.exp.pts,0);
    fold(more,'s-ana','穴と大穴',{lazy:b=>add(b,zu(ok&&ex?'運を除いた見込みは、'+A.rows.filter(x=>x.exp.pts).map(x=>x.name+Math.round(luck(x))+'円').join('・'):'今の買い方で選ぶ組の、戻り',
      bars(A.rows.filter(x=>x.pts).map(x=>({name:x.name,sub:x.pts?num(x.pts)+'点で当たり'+x.hit:'',value:x.pts?per100(x):NaN,pin:luck(x)})),{goal:100}),
      {how:'今の買い方を、これまでの荒れのレース（'+num(A.races)+'レース）に当てはめて、100円買うといくら戻るか。',keys:[['s1','これまでの実際'],...(ex?[['pin','運を除いた見込み']]:[]),['goal','100円（元どおり）']]}),
      A.rows.some(x=>x.name==='大穴'&&!x.pts)?el('p','note','見込みの良い大穴が、まだ出ていません。'):null,
      el('p','note','穴や大穴は当たりが少ないので、実際の戻りは運で大きく動きます。'+(ex?'見込みは、締切後のオッズから計算した、当たり外れの運を除いた値です（'+num(ex)+'点）。':'')))})}

  // 版ごと
  if(S.byVersion?.length){const V=S.byVersion,cur=V.slice(0,4),old=V.slice(4),sum=a=>a.reduce((x,y)=>({n:x.n+y.n,hit:x.hit+y.hit,stake:x.stake+y.stake,back:x.back+y.back}),{n:0,hit:0,stake:0,back:0});
    fold(more,'s-han','版ごと',{lazy:b=>b.append(table(['版','当たり','回収率','収支'],[...cur.map(x=>[x.ver==='—'?'6.44まで':'Ver.'+x.ver,x]),...(old.length?[['Ver.'+old.at(-1).ver+'〜'+old[0].ver,sum(old)]]:[])].map(([k,x])=>[k,x.hit+'／'+x.n,roi(x),cash(x.back-x.stake)]),{num:[1,2,3]}))})}

  fold(more,'s-ahead','これからの見通し',{lazy:b=>ahead(b,S)});
  fold(more,'s-split','自信度で分ける',{lazy:b=>split(b,S)});
  if(S.bySource?.length&&!S.sport)fold(more,'s-src','取り込み方で分ける',{lazy:b=>{
    b.append(table(['取り込み','当たり','回収率','収支'],S.bySource.map(x=>[x.src,x.hit+'／'+x.n,roi(x),cash(x.back-x.stake)]),{num:[1,2,3]}),el('p','note','自動取得は締切の前に決め直し、貼り付けは貼った時刻に決めます。'));
    const c=S.crossChecks;if(c?.n)b.append(el('p','note','同じレースを両方で取り込んだ'+c.n+'件のうち、出走表の値が一致したのは'+c.same+'件です。'))}});
  // 買い方の見比べ（6.24.0。6.33.0でここへ移した）：今の買い方と前の買い方を、同じ荒れのレースに当てはめる
  if(S.buyCompare?.races)fold(more,'s-buys','今と前の買い方',{lazy:b=>{const [N,O]=S.buyCompare.rows;
    b.append(zu(N.hit>O.hit?'当たりは、前の買い方の'+O.hit+'回から'+N.hit+'回に':N.hit===O.hit?'当たりの数は、前の買い方と同じです':'当たりは、前の買い方の'+O.hit+'回より少ない'+N.hit+'回です',
      bars(S.buyCompare.rows.map((x,i)=>({name:x.name,sub:'100円あたり'+Math.round(per100(x))+'円',value:x.hit,now:!i})),{format:v=>num(v)+'回'}),
      {how:'これまでの荒れのレース（'+num(S.buyCompare.races)+'レース）を、それぞれの買い方で買っていたら、何回当たったか。'}),
      table(['','今','前'],[['当たり',N.hit+'／'+N.n,O.hit+'／'+O.n],['使ったお金',yen(N.stake),yen(O.stake)],['戻ったお金',yen(N.back),yen(O.back)],['いちばん長い外れ',N.miss+'レース',O.miss+'レース'],...(N.ny>=10?[['運を除いた当たり',pct(N.p/N.ny),pct(O.p/O.ny)],['運を除いた回収率',pct(N.exp/N.ys,0),pct(O.exp/O.ys,0)]]:[])],{num:[1,2]}),
      el('p','note',''+(S.learning.pol?.noOdds?'初めの買い方は、'+(S.sport?'6.45.0で競輪と同じ形にした':'6.44.0で予想だけにした')+'ときの値です。今の買い方は、そこから学習のループが直したものです。':'今の買い方は、来やすくて払戻も割安な穴を1〜3点。前（6.34.1まで）は、来やすさだけで選んでいました。')+'実際に買った成績ではなく、記録に当てはめた計算です。'))}});
  fold(more,'s-compare','今の方式で予想し直すと',{lazy:b=>compare(b,S)});
}
// 全競技の合計（6.64.0）：2つ以上の競技で結果が出ているときだけ
function zenbu(m,S){
  const Z=S.zentai,R=(Z?.rows||[]).filter(r=>r.all.n);if(R.length<2)return;const row=(k,x)=>[k,num(x.hit)+'／'+num(x.n),x.stake>0?Math.round(per100(x))+'円':'—',cash(x.back-x.stake)];
  panel(section(m,'全競技の合計')).append(table(['競技','当たり','100円が','収支'],[...R.map(r=>row(r.name,r.all)),row(el('b',null,'合計'),Z.all)],{num:[1,2,3]}));
}
// 昨日の外れの形（競輪とオートの合計）
// 過去のレースで腕試し（6.54.0、fune/renshu.mjs）：今の買い方なら、いくら戻っていたか。答えを先に、くわしい表は折りたたみに
function kako(m,S){
  const K=S.renshu;if(!K)return;const p=panel(section(m,'過去のレースで腕試し',{note:K.now?.n?short(K.from)+'〜'+short(K.to):''})),b=el('div','pad16');p.append(b);
  if(!K.at){b.append(el('p','note','いま計算しています（'+K.now.done+'／'+(K.now.of||'—')+'日）。終わると、ここに出ます。'));return}
  // 見出しは、運を除いた見込み（出せるとき。6.66.0）。本当の払戻は、当たりの数の運で大きくゆれるので、下に小さく添える
  const N=K.now,y=Math.round(N.rate),M=N.mikomi!=null?Math.round(N.mikomi):null,hits=num(N.n)+'レースで'+num(N.hit)+'回当たり',un=N.hope>0?Math.round(N.hope):null,mae=M==null?K.mae?.rate:K.mae?.mikomi;
  add(b,M==null?add(el('p','told'),el('b',null,'100円が約'+y+'円に'),el('span',null,hits+'（'+oneIn(N.hit/N.n)+'）')):add(el('p','told'),el('b',null,'100円が約'+M+'円の見込み'),el('span',null,'当たりの運を除いた計算'+(N.mse?'（±'+Math.round(N.mse)+'円）':''))),
    N.mikomi>=100?el('p','note',N.mse&&N.mikomi-2*N.mse>=100?'過去のレースでは、100円を超えている見込みです。本番でも同じになるかは、これから分かります。まずは「記録だけ」のまま確かめるのがおすすめです。':'100円を超えていそうですが、まだ言い切れません。もっとたくさんのレースで確かめるまでは、「記録だけ」のままがおすすめです。'):null,
    M!=null?el('p','note','本当の払戻は、約'+y+'円でした。'+hits+(un!=null?'（見込みは'+un+'回'+(N.hit===un?'':'。'+(N.hit>un?'多く当たった分':'足りない分')+'は、運です')+'）':'')+'。'):null,
    N.mikomi!=null&&K.kijun&&K.sen!=null?el('p','note','買うのは、うまみ（来る見込み×払戻の見込み）が'+Math.round(K.kijun)+'円以上の組だけです。過去のレースでは、うまみが約'+Math.round(K.sen)+'円より上の組が、100円で100円以上戻る見込みでした。1日におよそ'+Math.max(1,Math.round(N.n/K.days))+'レースを買い、当たりは'+(N.hope/K.days>=1?'1日に'+(N.hope/K.days).toFixed(1)+'回':(K.days/Math.max(.1,N.hope)).toFixed(1)+'日に1回')+'ほどの見込みです。'):null,
    el('p','note','過去'+K.days+'日のレースに、今の買い方を当てはめた計算です。予想に使ったのは、そのレースより前の成績だけです。実際に買った成績ではありません。'),
    mae>=0&&mae!=null?el('p','note','前回の計算では、約'+Math.round(mae)+'円でした。'):null,
    K.modosu?el('p','note','学習のループが少し前に使い始めていた買い方（100円が約'+Math.round(K.modosu.from)+'円の見込み）より、元の買い方（約'+Math.round(K.modosu.to)+'円）のほうが良かったので、元に戻しました。'):null,
    K.good?el('p','note','はっきり良い買い方が見つかったので、使い始めました：'+K.good):null);
  fold(p,'s-kako1','来やすさごとの戻り',{lazy:x=>add(x,zu(best(ANA(K)),bars(ANA(K).map(q=>({name:q.to?q.from+'〜'+q.to+'回に1回':q.from+'回に1回より来にくい',sub:'当たり'+num(q.hit)+'（見込み'+num(Math.round(q.hope))+'）',value:q.rate})),{goal:100}),
    {how:'穴と大穴の組を、予想の来やすさで分けて、100円ずつ全部買ったらいくら戻ったか。',keys:[['s1','100円あたりの戻り'],['goal','100円（元どおり）']]}))});
  if(K.plans.length)fold(p,'s-kako2','ほかの買い方と比べる',{lazy:x=>x.append(table(['買い方','当たり','100円が',...(K.mono?['運を除く']:[])],[['今の買い方',N],...K.plans.map(q=>[wakeru(q.change),q])].map(([k,q])=>[k,num(q.hit)+'回',Math.round(q.rate)+'円',...(K.mono?[q.mikomi==null?'—':Math.round(q.mikomi)+'円']:[])]),{num:K.mono?[1,2,3]:[1,2],cls:K.mono?'semai':''}),
    el('p','note',num(K.tried)+'通りを、同じレースで比べました。運だけでも±'+Math.round(2*(N.se||0))+'円くらいは動くので、前半でも後半でも、はっきり良い買い方だけを使い始めます。'),K.mono?el('p','note','「運を除く」は、買った組のうまみ（来る見込み×払戻の見込み）から出した見込みです。うまみが大きい組ほど、本当に戻りも大きいことを、'+num(K.mono.n)+'レースで確かめました。'+(N.mikomi>=100?'この見込みが100円を超える買い方の中で、もうけの見込み（100円を超えた分×点数）がいちばん大きいものを使います。':'この見込みが上がり、当たりが1割より減らない買い方も、使い始めます。')):null)});
}
// 案の名前と、動かした値（75円以上→83円以上）を、2行に分ける
const wakeru=s=>{const i=s.lastIndexOf(' ');return i>0&&s.slice(i).includes('→')?add(el('span'),s.slice(0,i),el('span','chi',s.slice(i+1))):s};
const ANA=K=>K.bands.filter(q=>q.from>=(K.ana||12)&&q.n>=100); // 穴と大穴専用なので、来やすい組は出さない
const best=B=>{const t=[...B].sort((a,b)=>b.rate-a.rate)[0];return t?'いちばん戻ったのは、'+(t.to?t.from+'〜'+t.to+'回に1回の組':t.from+'回に1回より来にくい組')+'の'+Math.round(t.rate)+'円':'まだ比べられません'};
function missed(M){const T={};for(const x of [M.keirin,M.auto,M.fune,M.keiba,M.chihou].filter(Boolean))for(const [k,n] of Object.entries(x.miss||{}))T[k]=(T[k]||0)+n;const L=Object.entries(T).sort((a,b)=>b[1]-a[1]);return L.length?['外れの中身',L.map(([k,n])=>k+' '+n+'回').join('、')]:null}
const cash=v=>el('span',v>=0?'plus':'minus',signed(v));

// お金の流れ：買ったレースごとに、収支を積み上げた線。期間を切り替えると、その期間の始まりを0円にする
let span='all'; // 選んだ期間（描き直しても覚えておく）
function money(m,S,render){
  const P=[];let prev=0;for(const x of S.stats.curve){if(x.live!==prev)P.push({id:x.id,day:day(x.id),sum:x.live,d:x.live-prev});prev=x.live}
  if(P.length<2)return;
  const today=jstDay(S.now),inside=k=>k==='all'?P:P.filter(p=>p.day>=daysAgo(today,+k-1)),R=[['all','全部'],['7','7日'],['3','3日']].filter(([k])=>k==='all'||(inside(k).length>=3&&inside(k).length<P.length));
  if(!R.some(([k])=>k===span))span='all';
  const use=inside(span),base=use[0].sum-use[0].d,V=[0,...use.map(p=>p.sum-base)],net=V.at(-1),q=add(section(m,'お金の流れ'));
  if(R.length>1)q.append(chips(R,span,k=>{span=k;render()}));
  // 1日あたりのペース（買った日がある期間の、暦の日数で割る）
  const pace=a=>a.length?(a.at(-1).sum-a[0].sum+a[0].d)/(1+Math.round((Date.parse(today)-Date.parse(a[0].day))/864e5)):0,late=inside('3');
  // 横は暦：1日を同じ幅にして、その中に買ったレースを順に並べる。レースの数で並べると、多く買った日だけが広がって、最近の傾きが読めない
  const nth=d=>Math.round((Date.parse(d)-Date.parse(use[0].day))/864e5),N=nth(use.at(-1).day)+1,per={},k={};for(const p of use)per[p.day]=(per[p.day]||0)+1;
  const xs=[0,...use.map(p=>(nth(p.day)+(k[p.day]=(k[p.day]||0)+1)/per[p.day])/N)],marks=[],every=Math.ceil(N/10);let before='';
  for(let i=(N-1)%every;i<N;i+=every){const d=daysAgo(use[0].day,-i);marks.push({x:(i+.5)/N,text:d===today?'今日':d.slice(0,7)!==before?short(d):String(+d.slice(8,10))});before=d.slice(0,7)}
  q.append(add(panel(q,'pad'),zu((span==='all'?'はじめから':'この'+span+'日で')+yen(Math.abs(net))+(net<0?'減りました':'増えました'),
    flow([{name:'収支',cls:'s1',values:V}],{marks,xs,tell:i=>i?[raceName(use[i-1].id),'ここまで '+signed(V[i]),'このレース '+signed(use[i-1].d)]:['始まり','0円']}),
    {how:(Math.min(...V)<0&&Math.max(...V)>0?'0円の線より下（赤）が減った分、上（緑）が増えた分です。':net<0?'0円の線より下の、赤い所が減っている分です。':'0円の線より上の、緑の所が増えている分です。')+(span==='all'&&late.length&&late.length<P.length?'1日あたりでは、全体が'+signed(pace(P))+'、この3日は'+signed(pace(late))+'です。':'')})));
}

// 資金管理（期待値と確率から）：収支がどれだけ散らばり、どれだけ減りうるか
function ahead(b,S){
  const M=S.money;if(!M){b.append(el('p','note','結果がたまると出ます。'));return}
  const A=M.ahead,P=M.plan,L=M.live,R=M.recalc,K=M.kelly;
  if(A)b.append(zu('ふつうは'+signed(A.mean)+'。20回に1回は、'+signed(A.q05)+'より悪くなります',range({lo:A.q05,mid:A.mean,hi:A.q95}),{how:'今の買い方を'+A.n+'レース続けたときの、収支の幅です。'}),
    add(el('p','told'),el('b',null,'黒字で終わるのは10回に'+(10*A.pPlus).toFixed(0)+'回ほど'),dots(A.pPlus)),
    el('p','note','途中でいちばん減るのは、95％の確率で'+yen(A.dd95)+'以内です（用意しておくお金の目安）。'));
  if(P)b.append(el('h4',null,'いま結果待ちの'+P.races+'レース（'+yen(P.stake)+'）'),el('p',null,'1つ以上当たる確率 '+pct(P.pAny)+'、黒字になる確率 '+pct(P.pPlus)+'。'));
  b.append(el('h4',null,'これまでの波'),el('p',null,'いちばん減ったのは'+yen(L.maxDrawdown)+'、外れの続きは最長'+L.longestMiss+'レースでした。'+(L.ci?'回収率は、運の幅を入れると'+pct(L.ci[0],0)+'〜'+pct(L.ci[1],0)+'の間です。':'')));
  if(R?.n)b.append(el('p',null,'今の方式で'+R.n+'レースを予想し直すと、回収率'+pct(R.stake?R.back/R.stake:0)+(R.ci?'（運の幅 '+pct(R.ci[0],0)+'〜'+pct(R.ci[1],0)+'）':'')+'。'));
  if(K?.tickets)b.append(el('h4',null,'賭け金を増やす根拠'),el('p',null,'直近の買い目'+K.tickets+'点のうち、期待値が元の金額を超えるのは'+K.plus+'点（平均'+K.mean.toFixed(2)+'倍）。'+(K.plus?'':'超える買い目が無いので、賭け金を増やす根拠はありません。')));
}
// 自信度で分けて、「10回に何回当たったか」と「100円がいくらになったか」を見せる（荒れのレースだけ。6.23.0）。
// 6.26.0から、★は「当たりやすさ」。前の決め方で付けた★と混ざらないように、今の決め方を記録に当てはめて数える
function split(b,S){
  const part=rows=>{const A=rows.filter(x=>x.n),solid=A.filter(x=>x.n>=10),top=(f)=>solid.length?solid.reduce((a,x)=>f(x)>f(a)?x:a):null,h=top(x=>x.hit/x.n),r=top(per100);if(!A.length)return;
    const list=el('div','rates');for(const x of rows)list.append(add(el('p'),el('b',null,x.name),x.n?dots(x.hit/x.n):el('span'),el('b','r',x.n?(10*x.hit/x.n).toFixed(1)+'回':'まだ'),el('small','r',x.n?x.hit+'／'+x.n:'')));
    b.append(zu(h?'いちばん当たるのは「'+h.name+'」':'当たりやすさ',list,{how:'10回買うと、何回当たるか。右の小さい数字は、当たり／レースです。'}),
      zu(r?'いちばん戻るのは「'+r.name+'」で、100円が'+Math.round(per100(r))+'円に':'100円あたりの戻り',bars(rows.map(x=>({name:x.name,value:x.n?per100(x):NaN})),{goal:100}),{keys:[['goal','100円（元どおり）']]}))};
  part(S.stats.recStar.map(x=>({name:'★'+x.s,...x})));
  b.append(el('p','note',(S.learning?.pol?.starBasis==='当たる確率'?'★は、買った組のどれかが当たりやすい順です。★5がいちばん当たりやすいレースです。':'自信度★の元は「'+S.learning?.pol?.starBasis+'」です。')+'実際に買った成績ではなく、今の決め方を、これまでのレースに当てはめた計算です。件数が少ない所は、運で大きく動きます。'));
}
function compare(b,S){
  const L=S.stats.live,R=S.stats.recalc,V4=S.stats.v4,cv=S.stats.curve,at=cv.findIndex(x=>x.live!==0),start=at<0?0:Math.max(0,at-1),
    T=[{name:'実際の予想',cls:'s1',start,values:at<0?[]:cv.slice(start).map(x=>x.live)},{name:'今の方式で再現',cls:'s2',values:cv.map(x=>x.recalc)},{name:'Ver.4の実績',cls:'s3',values:cv.map(x=>x.v4)}].filter(s=>s.values.some(v=>v!==0));
  const val=(s,i)=>{const v=s.values[i-(s.start||0)];return v==null?null:s.name+' '+signed(v)};
  if(T.length&&cv.length>1)b.append(zu('収支を、'+T.length+'つのやり方で並べると',flow(T,{marks:[{at:0,text:short(day(cv[0].id))},{at:cv.length-1,text:short(day(cv.at(-1).id))}],tell:i=>{const a=T.map(s=>val(s,i)).filter(Boolean);return [raceName(cv[i].id),a[0]||'—',a.slice(1).join('　')]}}),{keys:T.map(s=>[s.cls,s.name+'　'+signed(s.values.at(-1))])}));
  b.append(table(['','当たり','回収率','収支'],[['実際',L.n,L],['今の方式',R.n-(R.skip||0),R],...(V4.n?[['Ver.4',V4.n,V4]]:[])].map(([k,n,x])=>[k,x.hit+'／'+n,roi(x),cash(x.back-x.stake)]),{num:[1,2,3]}),
    el('p','note','「再現」は、これまでの記録を、各レースより前の記録だけで予想し直した試算です。実際に買った成績ではありません。'));
}
