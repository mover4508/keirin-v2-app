// 成績タブ（7.0.0で作り直し）：大事な順に。いちばん上は「100円が平均いくらになったか」と「10回に何回当たるか」。
//  方式・区分・自信度のどれで分けて見るかは、1つの切り替えで選ぶ（どの表も同じ形）。細かい話は折りたたみに入れる
import {el,add,pct,yen,signed,num,hm,md,jstDay,fold,section,panel,table,facts,stats} from './parts.mjs';
import {zu,lap,bars,columns,range,dots,strip,flow,chips} from './charts.mjs';
import {shiki,kubunChip,hoshi,ten,KUBUN} from './fuda.mjs';
import {closeAt} from './race.mjs';

const roi=x=>x.stake?pct(x.back/x.stake,0):'—';
const per100=x=>x?.stake?100*x.back/x.stake:NaN; // 100円あたりの戻り（円）
const kai1=x=>x.n?(10*x.hit/x.n).toFixed(1).replace(/\.0$/,''):'—'; // 10回に何回
const day=id=>String(id).split('|')[0],short=d=>+d.slice(5,7)+'/'+ +d.slice(8,10);
const raceName=id=>{const [d,v,r]=String(id).split('|');return short(d)+' '+v+r+'R'};
const daysAgo=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')-n*864e5).toISOString().slice(0,10);
const cash=v=>el('span',v>=0?'plus':'minus',signed(v));

export function seiseki(m,{S,render}){
  const H=S.hou,A=H?.all;
  // 昨日のまとめ（6.32.0）：朝の知らせと同じ中身
  const M=S.matome;if(M){const row=(k,x)=>x?.n?[k,x.n+'レースで'+(x.hit?x.hit+'回当たり':'当たり無し')+'　'+yen(x.stake)+'→'+yen(x.back)+(x.left?'（結果待ち'+x.left+'）':'')]:null;
    panel(section(m,'昨日のまとめ',{aside:md(M.day)}),'pad').append(facts([row('競輪',M.keirin),M.off>=30?['止まっていた時間',M.off+'分']:null].filter(Boolean)))}
  const s=section(m,'これまでの成績');s.classList.add('hero');if(!S.sport)s.append(el('p','note','穴・中穴・大穴だけを、1点100円で買ったつもりの成績です（実際の購入は0円）。前の買い方（3連単だけ・3連複だけなど）の記録は、分けて数えています。'));
  if(!S.sport&&(H?.skipped||H?.skipWaiting))s.append(el('p','note','見送り：'+num((H.skipped||0)+(H.skipWaiting||0))+'レース（0円。成績には入れていません）'));
  if(!A?.n)s.append(el('p','note','まだありません。予想したレースの結果が入ると、ここに出ます。'+(H?.mada?'いま、'+H.mada+'レースの払戻を確かめています。':'')));
  else{
    s.append(lap({value:per100(A),top:'100円が、平均',sub:'になっています',flag:'1周で100円（元どおり）'}),add(el('p','told'),ten(A.hit/A.n),el('b',null,'10回に'+kai1(A)+'回当たり')),
      stats([['レース',num(A.n)],['当たり',num(A.hit)+'回'],['収支',signed(A.net),A.net>=0?'plus':'minus']]));
    const last=S.races.filter(v=>v.hou&&!v.legacyForecast&&['的中','不的中'].includes(v.status)).sort((a,b)=>(closeAt(a)??Date.parse(a.at))-(closeAt(b)??Date.parse(b.at))).slice(-30);
    if(last.length>=5)s.append(strip(last.map(v=>v.status==='的中')),el('p','note','直近'+last.length+'レース（右が新しい）。緑が当たりです。'));
    s.append(el('p','note','見込みでは、当たり'+num(A.P)+'回・100円が平均'+num(100*A.E/A.stake)+'円でした。'+(A.n<200?'まだレースが少ないので、運で大きく動きます。':'')+(H.mada?'払戻を確かめている'+H.mada+'レースは、入っていません。':'')));
    // 穴だけを選ぶときの、当たりの上限（7.10.0）：払い戻される割合75％÷穴の線×3点
    // 市場を超えているか（7.11.0、利用者の指示「オッズや市場を超える」）：競輪は売上の75％が払い戻されるので、みんなの平均は100円あたり75円
    if(!S.sport){const d=per100(A)-75;s.append(el('p','note',(d>=0?'みんなの平均（75円）を、'+num(d)+'円上回っています。':'みんなの平均（75円）より、'+num(-d)+'円少なくなっています。')+(A.se?'運だけで、±'+num(A.se)+'円ほど動きます。':'')+(A.up<A.hit?'当たり'+num(A.hit)+'回のうち、使った額より増えたのは'+num(A.up)+'回です。':'')))}
    hyou(panel(section(m,'分けて見る'),'pad'),{...H,awaseKey:'s-awase'},render);
    money(m,S,render);hibi(m,S);
  }
  if(!S.sport&&H){miokuri(m,H,S.sen);if(H.pointCompare)points(m,H.pointCompare)}
  kako(m,S,render);
  // これまでのレースを、いまの判別で予想し直した試算（実際に出した予想ではない）
  const Z=H?.sai;if(Z?.all.n>=20)fold(panel(section(m,'')),'s-sai','これまでのレースで試すと',{note:num(Z.all.n)+'レース',open:!A?.n,lazy:b=>{b.append(el('p','note',md(Z.from)+'から'+md(Z.to)+'までの、払戻が分かるレースを、いまの予想のしかたで予想し直した試算です。どのレースも、そのレースより前の記録だけで予想しています。実際に出した予想の成績ではありません。'),matome1(Z.all));hyou(b,{...Z,awaseKey:'s-awase2'},render)}});
  const B=S.mae;if(B?.n)fold(panel(section(m,'')),'s-mae','前の買い方の成績',{note:short(B.from)+'〜'+short(B.to),lazy:b=>b.append(add(el('p',null,'3連単だけ・3連複だけなどで予想していたころの成績です。'+num(B.n)+'レースで'+num(B.hit)+'回当たり、'+yen(B.stake)+'が'+yen(B.back)+'になりました（'),cash(B.net),'）。'),el('p','note','いまの成績には入れていません。記録は、消さずに残してあります。'))});
  if(A?.n){const more=panel(section(m,'くわしく'));fold(more,'s-ahead','これからの見通し',{lazy:b=>ahead(b,S)});
    if(S.byVersion?.length){const V=S.byVersion.filter(x=>+x.ver.split('.')[0]>=7);if(V.length)fold(more,'s-han','版ごと',{lazy:b=>b.append(table(['版','当たり','100円が','収支'],V.map(x=>['Ver.'+x.ver,x.hit+'／'+x.n,num(per100(x))+'円',cash(x.back-x.stake)]),{num:[1,2,3]}))})}}
}
// 同じレースで全3案を先に固定して照合できたものだけを比較。本予想の点数は自動で固定しない。
function points(m,z){
  const p=panel(section(m,'点数のバランス'),'pad'),n=z.selection.reduce((a,b)=>a+b,0);
  const W=[[1,3],[4,6],[7,9],[10,99]].map(([a,b])=>[a>9?a+'点以上':a+'〜'+b+'点',Object.entries(z.tensu||{}).reduce((s,[k,v])=>s+(+k>=a&&+k<=b?v:0),0)]);
  p.append(facts(W.filter(([,x],i)=>x||i<2).map(([k,x])=>[k,num(x)+'レース'+(n?'（'+pct(x/n,0)+'）':'')])),el('p','note','点数に、決まった上限はありません。足すと「当たって、使った額より増える見込み」が高くなる間だけ、1点ずつ足します。'));
  if(!z.n)p.append(el('p','note','結果が出ると、1点・2点・3点のどれがよかったかを、同じレースどうしで比べます。'));
  else p.append(el('p','note','同じ'+num(z.n)+'レースで、いつも1点・2点・3点買っていたら、次のとおりでした。'),table(['買い方','当たり','100円の戻り','収支'],[['出した予想',z.base],...z.plans.map(x=>['いつも'+x.points+'点',x])].map(([k,x])=>[k,num(x.hit)+'回（'+pct(x.hit/x.n,1)+'）',num(per100(x))+'円',cash(x.net)]),{num:[1,2,3]}));
  const out=[['前の買い方の予想',z.legacy],['比べる案が無い',z.missing+z.incomplete],['結果待ち',z.pending],['時刻か払戻を確かめられない',z.unverified],['同着・返還など',z.excluded]].filter(x=>x[1]);
  if(out.length)fold(p,'points-out','比べていないレース',{cls:'plain',note:num(out.reduce((a,x)=>a+x[1],0))+'レース',lazy:b=>b.append(facts(out.map(([k,x])=>[k,num(x)+'レース'])))});
}
// 見送りの答え合わせ。上（7.8.0）：これまでのレースを、いまの線で「予想する」と「見送る」に分けて、当たり方を並べる。下（7.2.0）：本当に見送ったレースを、もし買っていたら
function miokuri(m,H,sen){
  const Z=H.sai,A=Z?.all,B=Z?.mi,z=H.pointCompare||{},M=z.miokuri,ok=A?.n>=20&&B?.n>=20;if(!ok&&!z.skipped)return;
  const q=panel(section(m,'見送りの答え合わせ'),'pad');
  if(ok){const a=A.hit/A.n,b=B.hit/B.n,row=(name,x,now)=>({name,sub:num(x.n)+'レース',value:100*x.hit/x.n,now});
    q.append(zu(a>b?'見送る側のほうが、当たりにくいです':'見送る側のほうが、当たっています',bars([row('予想する',A),row('見送る',B,false)],{max:Math.max(30,110*Math.max(a,b)),format:v=>v.toFixed(1)+'％'}),{how:'これまでのレースを、いまの線で分けました。当たった割合です。'}),
      el('p','note','100円あたりの戻りは、予想する側が'+num(per100(A))+'円、見送る側が'+num(per100(B))+'円です。'+(sen?.mi?'線は、どれか1つでも当たる見込みが、3点なら'+pct(sen.mi[2],0)+'、7点なら'+pct(sen.mi[6],0)+'です。':'')));}
  if(z.skipped)fold(q,'s-miokuri','本当に見送ったレース',{cls:'plain',note:num(z.skipped)+'レース',lazy:q=>{q.append(el('p','note',M?.n?'結果が出た'+num(M.n)+'レースを、もし買っていたら、次のとおりでした。':'結果が出ると、もし買っていたらどうなったかを、ここに出します。'));
    if(M?.n)q.append(table(['点数','当たり','100円の戻り','収支'],M.plans.map(x=>[x.points+'点',num(x.hit)+'回（'+pct(x.hit/x.n,1)+'）',num(per100(x))+'円',cash(x.net)]),{num:[1,2,3]}),el('p','note','この戻りが、買ったレースの戻りより低ければ、見送りが役に立っています。少ない数では、運で大きく動きます。'))}});
}
const matome1=x=>add(el('p','told'),ten(x.hit/x.n),el('b',null,'10回に'+kai1(x)+'回当たり、100円が平均'+num(per100(x))+'円'));
// 方式・区分・自信度のどれで分けるか（どの表でも共通の切り替え）
let mikata='hou';
//  D：{byHou, byType, byStar, awase, kubun}
function hyou(p,D,render){
  const T={hou:[D.byHou,'方式',r=>shiki(r.name)],type:[D.byType,'レースの見立て',r=>kubunChip(r.k)],star:[[...D.byStar].reverse(),'自信度',r=>hoshi(r.k)]},[rows,name,head]=T[mikata],L=rows.filter(r=>r.n),g=el('div','wake');
  p.append(chips([['hou','方式'],['type','区分'],['star','自信度']],mikata,k=>{mikata=k;render()}));
  g.append(add(el('div','w-head'),el('span',null,name),el('span',null,'10回に'),el('span','r','100円が')));
  for(const r of L)g.append(add(el('div','w-row'),add(el('span','w-na'),head(r),el('small',null,num(r.n)+'レース')),add(el('span','w-kai'),ten(r.hit/r.n),el('b',null,kai1(r)+'回')),add(el('span','w-en r'),el('b',per100(r)>=100?'plus':null,num(per100(r))),el('small',null,'円'))));p.append(g);
  p.append(el('p','note',mikata==='hou'?'1つのレースで、いくつかの方式を組み合わせます。その方式の組だけを数えた成績なので、足すと、レースの数より多くなります。':mikata==='type'?'区分は、3連複の払戻が安そう（堅め）か高そう（荒れ）かの見立てです。'+(D.kubun?.n?'見立てが合ったのは'+num(D.kubun.n)+'レースのうち'+pct(D.kubun.hit/D.kubun.n,0)+'（くじ引きなら33％）。3つのうち1つを当てるものなので、半分ほどは違います。':''):'自信度は、当たりやすさと戻りの見込みを合わせた点数を、これまでのレースと並べて付けています。'));
  if(D.awase?.length)fold(p,D.awaseKey,'見込みどおりに当たっているか',{cls:'plain',lazy:b=>awase(b,D.awase)});
}
// 見込みと実際：当たる見込みの高さで分けて、本当に当たった割合と並べる
function awase(b,L){
  const off=L.filter(x=>x.n>=10&&Math.abs(x.hit-x.exp)>2*Math.sqrt(x.exp*(1-x.exp/x.n))),w=x=>Math.round(100*x);
  b.append(zu(off.length?'見込みと、少しずれている所があります':'だいたい、見込みどおりに当たっています',bars(L.map(x=>({name:'見込み'+w(x.lo)+'〜'+w(x.hi)+'％',sub:num(x.n)+'レース',value:100*x.hit/x.n,pin:100*x.exp/x.n,now:off.includes(x)?true:undefined})),{max:100,format:v=>Math.round(v)+'％',tag:v=>Math.round(v)}),
    {how:'当たる見込みの高さで分けて、本当に当たった割合と比べました。白い札が見込みです。',keys:[['s1','本当に当たった割合'],['pin','見込み']]}));
}
// 日ごと：100円あたりの戻り。押すとその日の中身が出る
function hibi(m,S){
  const today=jstDay(S.now),D=(S.stats.daily||[]).filter(x=>x.n).slice(-10);if(D.length<2)return;const p=panel(section(m,'日ごと'));
  p.append(add(el('div','pad16'),zu('元を取れた日は、'+D.length+'日のうち'+D.filter(x=>x.back>=x.stake).length+'日',
    columns(D.map((x,i)=>({label:x.date===today?'今日':!i||x.date.slice(5,7)!==D[i-1].date.slice(5,7)?short(x.date):String(+x.date.slice(8,10)),strong:x.date===today,value:per100(x),detail:md(x.date)+'　'+num(x.n)+'レースで'+num(x.hit)+'回当たり。'+yen(x.stake)+'が'+yen(x.back)+'に（'+signed(x.net)+'）'})),{goal:100,good:100,tip:'棒を押すと、その日の中身が出ます'}),
    {how:'100円が、平均いくらになったか（円）です。',keys:[['goal','100円（元どおり）'],['up','元を取れた日']]})));
}
// 過去のレースで腕試し（7.0.0、fune/renshuHou.mjs）：過去の全レースを、いまの予想のしかたで予想していたら。答えを先に、くわしい表は折りたたみに
function kako(m,S,render){
  const K=S.renshu;if(!K)return;const p=panel(section(m,'過去のレースで腕試し',{aside:K.now?.n?short(K.from)+'〜'+short(K.to):''}),'pad');
  if(K.few){p.append(el('p','note','過去の成績に、3連複の払戻が'+num(K.n)+'レース分そろいました。もう少したまると、ここに出ます。'));return}
  if(!K.at){p.append(el('p','note','いま計算しています（'+K.now.done+'／'+(K.now.of||'—')+'日）。終わると、ここに出ます。'));return}
  const N=K.now;p.append(matome1(N),el('p','note','過去'+K.days+'日の'+num(N.n)+'レースを、1つも見送らずに予想していたら、の計算です。使ったのは、どのレースも、それより前の成績だけです。100円の戻りは、運だけで±'+Math.max(1,Math.round(N.se||0))+'円ほど動きます。実際に出した予想の成績ではありません。'));
  hyou(p,{...K,awaseKey:'s-awase3'},render);
  if(K.modosu)p.append(el('p','note','学習のループが使い始めていた選び方より、元の選び方のほうが良かったので、元に戻しました（100円が'+num(K.modosu.from)+'円→'+num(K.modosu.to)+'円）。'));
  if(K.good)p.append(el('p','note','はっきり良い選び方が見つかったので、使い始めました：'+K.good));
  if(K.plans?.length)fold(p,'s-kako2','ほかの選び方と比べる',{cls:'plain',lazy:x=>x.append(table(['選び方','当たり','100円が'],[['いまの選び方',N],...K.plans.map(q=>[wakeruTe(q.change),q])].map(([k,q])=>[k,pct(q.hit/q.n,0),num(q.rate)+'円']),{num:[1,2]}),el('p','note',num(K.tried)+'通りを、同じレースで比べました。当たりをほとんど減らさずに戻りが増える選び方か、戻りを減らさずに当たりが増える選び方が、はっきり見つかったときだけ、使い始めます。'))});
}
// 案の名前と、動かした値（1→0.5）を、2行に分ける
const wakeruTe=s=>{const i=s.lastIndexOf(' ');return i>0&&s.slice(i).includes('→')?add(el('span'),s.slice(0,i),el('span','chi',s.slice(i+1))):s};

// お金の流れ：予想したレースごとに、収支を積み上げた線。期間を切り替えると、その期間の始まりを0円にする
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
  if(A)b.append(zu('ふつうは'+signed(A.mean)+'。20回に1回は、'+signed(A.q05)+'より悪くなります',range({lo:A.q05,mid:A.mean,hi:A.q95}),{how:'今の予想のしかたで、あと'+A.n+'レース続けたときの、収支の幅です。'}),
    add(el('p','told'),el('b',null,'黒字で終わるのは10回に'+(10*A.pPlus).toFixed(0)+'回ほど'),dots(A.pPlus)),
    el('p','note','途中でいちばん減るのは、95％の確率で'+yen(A.dd95)+'以内です（用意しておくお金の目安）。'));
  if(P)b.append(el('h4',null,'いま結果待ちの'+P.races+'レース（'+yen(P.stake)+'）'),el('p',null,'1つ以上当たる確率 '+pct(P.pAny)+'、黒字になる確率 '+pct(P.pPlus)+'。'));
  b.append(el('h4',null,'これまでの波'),el('p',null,'いちばん減ったのは'+yen(L.maxDrawdown)+'、外れの続きは最長'+L.longestMiss+'レースでした。'+(L.ci?'回収率は、運の幅を入れると'+pct(L.ci[0],0)+'〜'+pct(L.ci[1],0)+'の間です。':'')));
}
