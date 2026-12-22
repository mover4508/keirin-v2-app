// 成績タブ（6.16.0）：お金の結果だけを、大事な順に。いちばん上は収支とその流れ、細かい分け方は折りたたみに入れる。
import {el,add,pct,yen,signed,num,hm,fold,section,panel,stats,table,tally} from './parts.mjs';
import {lineChart,barChart,hBars,keys} from './charts.mjs';

const roi=x=>x.stake?pct(x.back/x.stake):'—';
const raceName=id=>{const [d,v,r]=String(id).split('|');return d.slice(5).replace('-','/')+' '+v+r+'R'};
const BAND={荒れ:'穴',標準:'中穴',堅め:'本命'};

export function seiseki(m,{S}){
  const L=S.stats.live,cv=S.stats.curve,first=cv.findIndex(x=>x.live!==0);
  const s=section(m,'これまでの収支');s.classList.add('hero');
  if(!L.n){s.append(el('p','note','まだありません。買ったレースの結果が入ると、ここに出ます。'));return}
  s.append(el('p','bigno '+(L.net>=0?'plus':'minus'),signed(L.net)),
    el('p','lead',L.n+'レースで'+yen(L.stake)+'分を買い、'+yen(L.back)+'が戻りました。'));
  if(first>=0){const from=Math.max(0,first-1),part=cv.slice(from);
    s.append(lineChart([{name:'収支',cls:'s1',values:part.map(x=>x.live)}],{labels:part.map(x=>raceName(x.id))}))}
  s.append(stats([['当たり',L.hit+'／'+L.n],['的中率',pct(L.hit/L.n)],['回収率',pct(L.roi)]]),el('p','note','出した買い目を、全部1点100円で買ったものとして数えています。回収率は、使ったお金のうち戻った割合です（100％を超えると黒字）。'));

  // 日ごと
  const D=[...new Set(S.races.map(v=>v.date))].sort().reverse().map(date=>({date,...tally(S.races.filter(v=>v.date===date))})).filter(x=>x.n).slice(0,10);
  if(D.length)panel(section(m,'日ごと')).append(table(['日','当たり','回収率','収支'],D.map(x=>[x.date.slice(5).replace('-','/'),x.hit+'／'+x.n,roi(x),money(x.net)]),{num:[1,2,3]}));

  // 買う組の見比べ（6.15.0）：買うのは区分どおり。ほかの組ならどうだったかを、購入とは別の試算で見せる
  const B=S.bandCompare;
  if(B?.rows?.some(x=>x.all.n)){const p=panel(section(m,'買う組の見比べ',{note:'「荒れ」のレースを、別の組で買っていたら回収率はどうだったか。買っているのは「'+BAND[B.own]+'」です。'}),'pad'),n=Math.max(...B.rows.map(x=>x.all.n)),ex=Math.max(...B.rows.map(x=>x.exp?.n||0));
    p.append(hBars(B.rows.map(x=>({label:BAND[x.band]+(x.band===B.own?'（今）':''),value:x.all.stake?100*x.all.back/x.all.stake:0,cls:x.band===B.own?'s1':'s0'})),{format:v=>Math.round(v)+'％',left:78,ref:{v:100,name:'100％で元どおり'}}),
      table(['買う組','これまで','Ver.6.15から',...(ex?['見込み']:[])],B.rows.map(x=>[BAND[x.band],g(x.all),g(x.since),...(ex?[x.exp.stake?pct(x.exp.ev/x.exp.stake,0):'—']:[])]),{num:[1,2,3]}),
      el('p','note','これまでの'+n+'レースに、同じ点数で当てはめた試算です。'+(ex?'見込みは、締切後のオッズがある'+ex+'レースで、当たり外れの運を除いて計算した回収率です。':'')))}

  // 選び方の見比べ（6.17.0）：同じ穴の組の中で、割安な順（今）と来やすい順（前）
  const C=S.rankCompare;
  if(C?.rows?.some(x=>x.n)){const q=section(m,'選び方の見比べ',{note:'同じ穴の組の中から、3連単と見比べて割安な順に買うのと、前の「来やすい順」とで、どちらが良いか。'});
    panel(q).append(table(['選び方','見込み','当たり','回収率'],C.rows.map((x,i)=>[x.name+(i?'':'（今）'),x.stake?pct(x.exp/x.stake,0):'—',x.hit+'／'+x.n,roi(x)]),{num:[1,2,3]}));
    q.append(el('p','note','見込みは、'+(C.by||'買う時のオッズ')+'から計算した、当たり外れの運を除いた回収率です。実際の回収率は、当たりが少ないうちは運で大きく動きます。'))}

  // 版ごと
  if(S.byVersion?.length){const V=S.byVersion,cur=V.slice(0,4),old=V.slice(4),sum=a=>a.reduce((x,y)=>({n:x.n+y.n,hit:x.hit+y.hit,stake:x.stake+y.stake,back:x.back+y.back}),{n:0,hit:0,stake:0,back:0});
    panel(section(m,'版ごと',{note:'買い方を変えた効果を、実際のお金で見ます。'})).append(table(['版','当たり','回収率','収支'],[...cur.map(x=>['Ver.'+x.ver,x]),...(old.length?[['Ver.'+old.at(-1).ver+'〜'+old[0].ver,sum(old)]]:[])].map(([k,x])=>[k,x.hit+'／'+x.n,roi(x),money(x.back-x.stake)]),{num:[1,2,3]}))}

  const more=panel(section(m,'くわしい成績'));
  fold(more,'s-ahead','これからの見通し',{lazy:b=>ahead(b,S)});
  fold(more,'s-split','区分・自信度で分ける',{lazy:b=>split(b,S)});
  if(S.bySource?.length)fold(more,'s-src','取り込み方で分ける',{lazy:b=>{
    b.append(table(['取り込み','当たり','回収率','収支'],S.bySource.map(x=>[x.src,x.hit+'／'+x.n,roi(x),money(x.back-x.stake)]),{num:[1,2,3]}),el('p','note','自動取得は締切5分前のオッズ、貼り付けは貼った時刻のオッズで選びます。'));
    const c=S.crossChecks;if(c?.n)b.append(el('p','note','同じレースを両方で取り込んだ'+c.n+'件のうち、出走表の値が一致したのは'+c.same+'件です。'))}});
  fold(more,'s-compare','今の方式で予想し直すと',{lazy:b=>{const R=S.stats.recalc,V4=S.stats.v4;
    b.append(table(['','当たり','回収率','収支'],[['実際の予想',L.n,L],['今の方式で再現',R.n-(R.skip||0),R],['Ver.4の実績',V4.n,V4]].map(([k,n,x])=>[k,x.hit+'／'+n,roi(x),money(x.back-x.stake)]),{num:[1,2,3]}),
      lineChart([{name:'実際の予想',cls:'s1',start:first<0?0:Math.max(0,first-1),values:first<0?[]:cv.slice(Math.max(0,first-1)).map(x=>x.live)},{name:'今の方式で再現',cls:'s2',values:cv.map(x=>x.recalc)},{name:'Ver.4の実績',cls:'s3',values:cv.map(x=>x.v4)}],{labels:cv.map(x=>raceName(x.id))}),
      el('p','note','「再現」は、これまでの記録を、各レースより前の記録だけで予想し直した試算です。実際に買った成績ではありません。'))}});
}
const money=v=>el('span',v>=0?'plus':'minus',signed(v));
const g=y=>y.n?y.hit+'／'+y.n+'・'+pct(y.stake?y.back/y.stake:0,0):'—';

// 資金管理（期待値と確率から）：収支がどれだけ散らばり、どれだけ減りうるか
function ahead(b,S){
  const M=S.money;if(!M){b.append(el('p','note','結果がたまると出ます。'));return}
  const A=M.ahead,P=M.plan,L=M.live,R=M.recalc,K=M.kelly;
  if(A){b.append(el('h4',null,'今の買い方を'+A.n+'レース続けると'),
    hBars([['悪いとき',A.q05],['ふつう',A.mean],['良いとき',A.q95]].map(([label,v])=>({label,value:Math.abs(v),cls:v<0?'minus':'plus'})),{format:(v,it)=>(it.cls==='minus'?'−':'+')+num(v)+'円',left:78}),
    el('p','note','黒字になる確率は'+pct(A.pPlus)+'。途中でいちばん減るのは、95％の確率で'+yen(A.dd95)+'以内です（用意しておくお金の目安）。'))}
  if(P)b.append(el('h4',null,'いま結果待ちの'+P.races+'レース（'+yen(P.stake)+'）'),el('p',null,'1つ以上当たる確率 '+pct(P.pAny)+'、黒字になる確率 '+pct(P.pPlus)+'。'));
  b.append(el('h4',null,'これまでの波'),el('p',null,'いちばん減ったのは'+yen(L.maxDrawdown)+'、外れの続きは最長'+L.longestMiss+'レースでした。'+(L.ci?'回収率は、運の幅を入れると'+pct(L.ci[0],0)+'〜'+pct(L.ci[1],0)+'の間です。':'')));
  if(R?.n)b.append(el('p',null,'今の方式で'+R.n+'レースを予想し直すと、回収率'+pct(R.stake?R.back/R.stake:0)+(R.ci?'（運の幅 '+pct(R.ci[0],0)+'〜'+pct(R.ci[1],0)+'）':'')+'。'));
  if(K?.tickets)b.append(el('h4',null,'賭け金を増やす根拠'),el('p',null,'直近の買い目'+K.tickets+'点のうち、期待値が元の金額を超えるのは'+K.plus+'点（平均'+K.mean.toFixed(2)+'倍）。'+(K.plus?'':'超える買い目が無いので、賭け金を増やす根拠はありません。')));
}
function split(b,S){
  // 再現は、買ったことになるレースだけで割る（買わない区分は棒を出さない）
  const by=S.stats.byType,RT=S.stats.recType,RS=S.stats.recStar,cnt=r=>r.n-(r.skip||0),f=v=>Math.round(100*v)+'％',kf=keys([['s1','実際の予想'],['s2','今の方式で再現']]);
  const hit=(a,r)=>[{v:a.n?a.hit/a.n:null,cls:'s1'},{v:cnt(r)?r.hit/cnt(r):null,cls:'s2'}],back=(a,r)=>[{v:a.stake?a.back/a.stake:null,cls:'s1'},{v:r.stake?r.back/r.stake:null,cls:'s2'}];
  b.append(el('h4',null,'区分ごとの的中率'),barChart(Object.entries(by).map(([k,x])=>({label:k,values:hit(x,RT[k]),note:x.hit+'/'+x.n+(cnt(RT[k])?'・'+RT[k].hit+'/'+cnt(RT[k]):'')})),{format:f}),
    el('h4',null,'区分ごとの回収率'),barChart(Object.entries(by).map(([k,x])=>({label:k,values:back(x,RT[k])})),{format:f}),kf,
    el('h4',null,'自信度ごとの的中率'),barChart(S.stats.byStar.map((x,i)=>({label:'★'+x.s,values:hit(x,RS[i]),note:x.hit+'/'+x.n})),{format:f}),
    el('h4',null,'自信度ごとの回収率'),barChart(S.stats.byStar.map((x,i)=>({label:'★'+x.s,values:back(x,RS[i])})),{format:f}),kf.cloneNode(true),
    el('p','note','自信度★の元は「'+(S.learning?.pol?.starBasis||'期待値')+'」です。'));
}
