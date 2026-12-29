// 学習タブ（6.16.0）：システムが自分で何を学び、何を試し、何を直しているか。上は短くまとめ、根拠の数字は折りたたみに入れる。
import {el,add,pct,yen,signed,num,hm,md,fold,section,panel,stats,facts,table,OLD,sportName} from './parts.mjs';
import {zu,lap,bars,columns,sides,katachi} from './charts.mjs';
import {verdict,mostMiss} from './gaiin.mjs';
import {kyogi,naosu,isUma,san} from './kyogi.mjs';
import {ways,redoFacts,rulesNote,rulesBox,lookback} from './susumekata.mjs';

const CATS=['①必要なもの','②増やすべきもの','③直すべきもの','④調整すべきもの','⑤削除すべきもの','⑥メタループ'];
const plusMinus=v=>(v>=0?'+':'−')+Math.abs(v).toFixed(2),P=v=>Math.round(v)+'％',quote=a=>a.map(x=>'「'+x+'」').join('');
// 3人の組の形の絵（●＝選んだ人、○＝同じラインのほかの人。左が先頭）
const KATACHI={'ライン全員':'●●●','先頭と番手':'●●○','番手と3番手':'○●●','先頭が2人以上':'●○ ●○','単騎の人数':'●','3番手から後ろの人数':'○○●','先頭と3番手だけ':'●○●','先頭から3番手まで':'●●●○','2人ラインの2人':'●●','先頭と番手×自力':'●●○'};
const now=a=>a.filter(x=>!OLD.test(x.text??x.change??''));
export const chip=t=>el('span','chip v-'+t,t);
export const item=(tag,text,small)=>{const p=el('div','item');p.append(tag instanceof Node?tag:el('span','tag',tag),el('p',null,text));if(small)p.append(el('small',null,small));return p};

// いくつもの数をまとめて変えた案は、中身を折りたたむ
const manyOf=t=>/^まとめ案（(\d+)個）：([\s\S]*)$/.exec(t),manyBox=(p,key,title,many)=>fold(p,key,title,{note:many[1]+'個',lazy:b=>{const u=el('ul','plain');for(const x of many[2].split('／'))u.append(el('li',null,x));b.append(u)}});
const sure=z=>z>=2?'高い':z>=1?'中':z>=0?'低い':'なし';
// 案の良さを、短い言葉で（予想＝外れ具合、買い方と見込み＝見込みの回収率）
const gain=(kind,x,oto)=>!x?'':kind!=='model'?(oto?'回収率 ':'見込みの回収率 ')+pct(x.base)+'→'+pct(x.cand):'採点での外れ具合が '+Math.abs(x.gain).toFixed(4)+(x.gain>=0?' 小さい':' 大きい');

export function gakushu(m,{S}){
  const G=S.learning,oto=!!S.sport,who=sportName(S),W=kyogi(S);
  // 予想の点数（6.22.0）：でたらめ＝0点、オッズどおり＝100点。バンク1周で、オッズに追いつく
  const K=G.loss.points;
  if(K){const q=section(m,'予想の点数');q.classList.add('hero');const d=100-K.all,rest=K.by.slice(1),avg=rest.reduce((a,x)=>a+x.v,0)/(rest.length||1);
    q.append(lap({value:K.all,unit:'点',top:'いまの予想',sub:d>=.5?'オッズまで、あと'+Math.round(d)+'点':d>-.5?'オッズと同じです':'オッズより上です',flag:'1周で100点（オッズと同じ）'}),
      el('p','note','くじ引きで選ぶと0点、オッズどおりに選ぶと100点です。'+(oto?who+'はオッズを取らないので、来た組の払戻から逆に計算しています。':'')+(K.n<100?'まだ'+K.n+'レースなので、運で大きく動きます。':'')));
    if(rest.length)panel(q,'pad').append(zu('はじめの100レースは'+Math.round(K.by[0].v)+'点、そのあとは平均'+Math.round(avg)+'点',
      columns(K.by.map((x,i)=>({label:'〜'+x.to,value:Math.max(0,x.v),strong:i===K.by.length-1})),{goal:100,good:100}),
      {how:'古い順に、100レースごとの点数です。1本ごとの'+Math.round(K.sd)+'点くらいの上下は、運の範囲です。',keys:[['goal','100点（オッズと同じ）']]}))}
  const s=section(m,'自分で学び直しています');if(!K)s.classList.add('hero');
  s.append(stats([['学んだレース',num(G.meta.races)],['確かめ中の案',num(G.loop.trials.length)],['使い始めた案',num(G.adoptions.length)]]));
  if(S.tane)s.append(el('p','note',(S.sport==='fune'||isUma(S.sport)?(S.renshu?.again&&S.renshu.until?md(S.renshu.until)+'までの公式の成績'+num(S.tane.races)+'レース（買わなかったレースも全部）で学び直してあります。7日ごとに学び直します。':'公式の過去の成績'+num(S.tane.races)+'レースを、先に学んであります。'):'作り手が'+num(S.tane.races)+'レースで学んだ数値から始めました（選手の名前や収支は入っていません）。')+'上の数は、このスマホの記録で学んだ分です。'));
  for(const t of G.loop.status||[])s.append(el('p','note',t.endsWith('。')?t:t+'。'));
  // 大事なものだけを上に残し、残りは「くわしく」の1か所にまとめる（6.34.1。利用者の指示：見やすく、わかりやすく、シンプルに）
  // 進め方（6.34.0）。名前と順番は susumekata.mjs（6.43.0で、オートと共通にした）
  // 途中で別の変更をして比べられなくなったものは出さない。説明は、何をどう変えたかだけにする
  const X=S.gaiin,L=(S.rules||[]).filter(r=>r.of===who),posts=(S.postChecks||[]).filter(x=>x.state!=='比べられない').map(x=>({...x,change:x.short||x.change})),wait=posts.filter(a=>!a.done).length,yv=v=>(v>=0?'+':'−')+Math.abs(Math.round(v))+'円',tried=Object.values(G.loop.board||{}).reduce((a,x)=>a+(x?.done||0),0),back=(S.postChecks||[]).filter(x=>x.first&&x.state==='悪い').length;
  const F=S.fetch?.today,M=S.matome?.[S.sport||'keirin'],N=S.races.filter(v=>v.result?.k&&v.next).sort((a,b)=>Date.parse(b.close||b.at)-Date.parse(a.close||a.at))[0];
  // 自己点検（6.51.0）：決まりと実際の数を突き合わせ、ずれを自分で見つけて直す
  {const N=S.tenken,A=(N?.list||[]).filter(x=>x.ok!==null),B=A.filter(x=>!x.ok);if(N?.list?.length){const p=panel(section(m,'自己点検',{aside:N.at?hm(N.at):''}));
    const L=x=>facts(x.map(x=>[x.name,add(el('span'),el('b',x.ok===false?'minus':null,x.ok===null?'まだ':x.ok?'正常':'外れ'),el('span',null,x.ok===null?'':'　'+x.now))]),'stack');
    p.append(add(el('div','pad16'),el('p',null,!A.length?'結果がたまると、ここで点検を始めます。':B.length?B.length+'つ、決まりから外れています。':A.length+'つの決まりを点検して、すべて正常です。'),B.length?L(B):null));
    fold(p,'g-tenken','点検の中身',{note:N.list.length+'つ',lazy:b=>b.append(L(N.list))});
    fold(p,'g-naoshi','自分で見つけて直したこと',{note:num(N.log.length)+'件',lazy:b=>{if(!N.log.length){b.append(el('p',null,'まだありません。ずれが見つかると、ここに残ります。'));return}for(const x of [...N.log].reverse())b.append(item(el('b',null,md(x.at.slice(0,10))),x.name,x.now+' → '+x.text))}})}}
  // はじめての人には、空の一覧を見せない（6.51.0）
  if(!G.meta.races&&!S.races.length)m.append(el('p','note','結果が出ると、学んだことと、進め方がここに並びます。'));else ways(m,'g-',{
    pdca:['確かめ中 '+G.loop.trials.length+'件',b=>pdca(b,S)],
    ooda:[num(S.redo?.n||0)+'レース',redoFacts(S.redo,'締切の'+(S.fetch?.cfg?.leadLast||5)+'分前に、'+W.miru,W.naoshi)],
    // 外れの原因さがし（6.33.0）：本当の原因を出し、次に試す案の順番へつなげる
    stpd:[X?.shape.n?(X.causes.length?'原因 '+X.causes.length+'つ':'かたよりなし'):'まだ',!X?.shape.n?[['観察','結果が入ると、ここに出ます。']]:
      [['観察','荒れの'+num(X.shape.n)+'レースで、当たり'+X.shape.rows[0].n+'回・外れ'+num(X.shape.n-X.shape.rows[0].n)+'回。いちばん多い外れは'+mostMiss(X).text+'の'+mostMiss(X).n+'回です。'],
      ['分析',(X.yen?'100円の行き先は、'+X.yen.rows.map(r=>r.name+yv(r.yen)).join('、')+'。':'')+'外れの中身は、'+verdict(X)],
      ['計画',(X.causes.length?'':'原因と言えるずれが見つかったら、結果がたまるのを待たずに、近い案から調べ直します。')+(G.loop.status||[]).map(t=>t.endsWith('。')?t:t+'。').join('')],
      ['実行','調べた案は'+num(tried)+'通り、新しい結果で確かめ中の案は'+G.loop.trials.length+'件、使い始めた案は'+G.adoptions.length+'件です。']]],
    capd:[wait?'確かめ中 '+wait+'件':posts.length?'済み '+posts.length+'件':'まだ',b=>{if(!posts.length){b.append(el('p',null,'変えたことは、まだありません。'));return}
      b.append(el('p','note','変えたあとのレースだけを数え、前のやり方と比べます。差が偶然と区別できるときだけ「良い」「悪い」と言います。'));
      // 予想の変更は全部のレースの結果で、買い方の変更は買ったレースだけで比べる
      for(const [i,x] of posts.entries()){const many=manyOf(x.change);b.append(item(chip(x.state),many?many[1]+'個の数を、まとめて変えた':x.change,(x.by==='外れ具合'?'変えた後の':'変えた後に買った')+x.n+'レース'+(x.done?'で判定':x.need?'（'+x.need+'レースで判定）':'')+(x.was?.stake&&x.now?.stake?'。前の値なら'+(x.by==='見込み'?'見込みの':'')+'回収率'+pct(x.was.back/x.was.stake,0)+'、今は'+pct(x.now.back/x.now.stake,0):'')));if(many)manyBox(b,'post|'+i,'変えた数を見る',many)}}],
    dcap:['使い始め '+num(G.adoptions.length)+'件',[['実行',num(tried)+'通りの案を、これまでの記録で試しました。'],['評価','たまたま良く見えただけの案は、ここで落とします。'],['改善',G.adoptions.length?'はっきり良い案を'+num(G.adoptions.length)+'件、使い始めました。':'はっきり良い案が見つかったら、待たずに使い始めます。'],['計画',back?back+'件は、新しい結果が悪かったので戻しました。':'新しい結果で悪ければ、自動で前の値に戻します。']]],
    pdr:[M?.n?'届きました':'朝7時台',[['準備',F?.races?'今日の'+num(F.races)+'レースの締切を調べました。':'朝に、その日の開催と締切を調べます。'],['実行',F?'今日は'+num(F.predicted||0)+'レースを予想しました。':'締切の前に予想します。'],['振り返り',lookback(M)||'朝7時台に、昨日のまとめを知らせます。']]],
    pds:[num(G.meta.races)+'レース',[['計画','結果が出る前に、'+san(S)+'の組ごとの来やすさを出します。'],['実行','締切の前に、予想を記録します。あとから書き替えません。'],['見直し',(N?'いちばん新しいのは'+N.label+'。'+N.next+'。':'')+'来た組を高く見ていたエンジンほど、次から重く使います。']]],
    sdca:[rulesNote(L),b=>rulesBox(b,L)]});
  const more=panel(section(m,'くわしく')),group=(key,title,note)=>fold(more,'k-'+key,title,{note,cls:'nest'});
  if(G.loop.trials.length){const p=group('an','確かめ中の案',G.loop.trials.length+'件');p.append(el('p','note in','はっきり良い案は、待たずに使い始めます。ここにあるのは、もう少し確かめたい案です。'));
    for(const [i,t] of G.loop.trials.entries()){const many=manyOf(t.change);
      p.append(item({policy:'買い方',buy:'見込み',model:'予想'}[t.kind],many?many[1]+'個の数を、まとめて変える案':t.change,'新しい結果 '+(t.progress||0)+'／'+(t.need||'—')+'レース'+(t.wait?'（判定の順番待ち）':'')+(t.screen?'。これまでの記録では、'+gain(t.kind,t.screen,oto):'')));
      if(many)manyBox(p,'trial|'+i,'変える数を見る',many)}}
  // 自己分析は①〜⑥ごとに1行。押すと中身が開く
  const a=group('jiko','自己分析',G.diag.length+'件');
  for(const c of CATS){const list=G.diag.filter(d=>d.cat===c);if(!list.length){a.append(add(el('div','none'),el('span','ft',c),el('span','fn','なし')));continue}
    fold(a,'diag|'+c,c,{note:list.length+'件',lazy:b=>{for(const d of list)b.append(el('p','item',d.text))}})}

  const p1=group('kiroku','学習の記録','');
  const B=G.loop.board||{},done=Object.values(B).reduce((a,x)=>a+(x?.done||0),0);if(Object.values(B).some(Boolean))fold(p1,'g-board','調べた案',{note:num(done)+'通り',lazy:b=>board(b,B,oto)});
  // くせ探し（6.62.0）：いまの予想に残っているくせを、材料の掛け合わせから自動で探す
  if(G.loop.kuse){const K=G.loop.kuse;fold(p1,'g-kuse','くせ探し',{note:K.list.length?'残り '+K.list.length+'個':'残りなし',lazy:b=>{b.append(el('p',null,K.n?'過去の'+num(K.n)+'レースで、材料の組み合わせ'+num(K.tried)+'通りを一度に調べ、予想に残っているくせを探しました。'+(K.list.length?'':'はっきりしたくせは、残っていません。'):'次に調べます。'),
    el('p','note','くせ＝「この条件の'+(S.sport==='fune'?'艇':isUma(S.sport)?'馬':'人')+'は、予想より多く（少なく）来る」というずれです。前半のレースでも後半のレースでもはっきり出たものだけを選び、足して良くなったときだけ使います。'));
    for(const x of K.list)b.append(item(el('span','tag',x.up?'多く来る':'少なく来る'),x.name.replace('×',' と '),x.state));if(K.add.length)b.append(el('h4',null,'自分で見つけて足した材料'),el('p',null,K.add.map(x=>x.replace('×',' と ')).join('・')))}})}
  fold(p1,'g-loop','学習のループの記録',{note:num(G.loop.rounds)+'周',lazy:b=>loop(b,S)});
  if(G.vars?.length)fold(p1,'g-vars','変数の一覧',{note:G.vars.length+'個',lazy:b=>{b.append(el('p','note','値は、記録から計算するか、学習のループが新しい結果で確かめて決めます。手では変えられません。固定は1点100円だけです。'));
    for(const x of G.vars)b.append(item(x.how.replace(/（.*$/,''),x.name+'：'+x.value));
    const ml=G.metaLog||[];if(ml.length){b.append(el('h4',null,'ループが自分の変数を直した記録'));for(const e of now([...ml].reverse()).slice(0,8))b.append(el('p','note',e.text))}}});

  const p2=group('tashika','予想の確かさ','');
  // 材料の学び（6.48.0）：コメント・対戦の成績・ほかのサイトの見方が、予想に効いているか
  if(G.kiki?.n&&G.pol?.noOdds){const K=G.kiki,L=K.top.filter(t=>Math.abs(t.z)>=.5);fold(p2,'g-kiki','材料の効き目',{note:'使う強さ '+Math.round(100*K.use)+'％',lazy:b=>b.append(el('p',null,K.use>=.5?'材料を足すと、予想が良くなっています。':'材料の効き目は、まだ小さく見ています。'),
    el('p','note','使う強さは10％から始めて、当たりに近づけば上がり、外せば下がります（'+num(K.n)+'レースで学習）。'),
    facts([['材料',W.zairyo],['ほかのサイトの材料',oto?null:num(K.site)+'レースに入りました'],['いま効いている',L.map(t=>t.name.replace(/（.*/,'')+(t.w>0?'（上げる）':'（下げる）')).join('・')||'はっきりしたものは、まだありません']],'stack'))})}
  // オッズが見落とした所の学び（6.39.0）：100円を超えるのに要る力が、出てきたか
  if(G.mio?.n&&!G.pol?.noOdds)fold(p2,'g-mio','オッズの見落とし',{note:'使う強さ '+Math.round(100*G.mio.use)+'％',lazy:b=>b.append(el('p',null,G.mio.use>=.5?'オッズより正確に当てられる所が、見つかってきました。':'オッズより正確に当てられる所は、まだ見つかっていません。'),
    el('p','note','使う強さは10％から始めて、オッズより良く当てれば上がり、外せば下がります（'+num(G.mio.n)+'レースで学習）。100円を超えるには、ここが上がる必要があります。'),
    facts([['新しい材料','選手コメント・総評・走り評・好気合・今場所の上がり・同じ周長の成績・この競輪場の成績・大きいレースの成績・ふだんのレースの成績・レース評'],['材料が入った',num(G.mio.with)+'レース']],'stack'))});
  fold(p2,'g-loss','市場との比べ',{lazy:b=>{b.append(el('p',null,G.loss.n?'確定した'+G.loss.n+'レースで、予想の外れ具合は市場より1レースあたり'+Math.abs(G.loss.mean).toFixed(3)+(G.loss.mean<0?'小さい（良い）です。':'大きい（悪い）です。'):'確定したレースがまだありません。'));
    const why=S.pdca.plan.find(k=>k.name==='予想の確かさ')?.check;if(why)b.append(el('p','note',why));
    if(G.pol?.noOdds)b.append(el('p','note',oto?'市場＝みんなの見方です。オッズは取らず、来た組の払戻から逆に計算して、ここでの採点にだけ使います。':'市場＝みんなの見方（オッズ）です。終わったレースのものを、採点に使っています。買うレースのオッズは見ていません。'));
    else if(G.kau){const K=G.kau.tan,T=[['3連単のオッズ',Math.max(0,K.c)],['3連複のオッズ',Math.max(0,K.b-K.c)],['自分の予想',Math.max(0,K.a)]],all=T.reduce((a,x)=>a+x[1],0)||1,top=T.reduce((a,x)=>x[1]>a[1]?x:a);
      b.append(el('h4',null,'買う組を選ぶときに、何をどれだけ信じるか'),zu('いちばん信じるのは、'+top[0]+'（'+P(100*top[1]/all)+'）',bars(T.map(x=>({name:x[0],value:100*x[1]/all,now:x===top})),{max:100,format:P})),
        el('p','note','予想そのものには、オッズも人気も票数も入れていません。買う組を選ぶときは、票がいちばん多い3連単のオッズをもとにします。予想の重みは0から始め、オッズに無いことを言い当てた分だけ自動で増やします（'+K.n+'レースで計算）。'))}}});
  if(S.reliab?.races>=10)fold(p2,'g-rel','来やすさの見込みは、当たっているか',{note:num(S.reliab.races)+'レース',lazy:b=>{const L=S.reliab.rows,nm=t=>t.hi==null?num(t.lo)+'回に1回より少ない':t.lo+'〜'+t.hi+'回に1回',big=L.filter(t=>t.exp>=5),off=big.filter(t=>Math.abs(t.hit-t.exp)>2*Math.sqrt(t.exp));
    b.append(zu(off.length?'見込みとずれているのは「'+off.map(nm).join('」と「')+'」の組':'見込みどおりに来ています（ちがいは運の範囲）',bars(L.map(t=>({name:nm(t),sub:'見込み'+num(t.exp),value:t.hit,pin:t.exp,now:off.includes(t)})),{format:v=>num(v)+'回'}),{how:'すべての組を、予想の来にくさで分けて、実際に来た回数と比べました。',keys:[['s1','実際に来た回数'],['pin','見込み']]}),
      table(['来にくさ','全部買ったら100円が'],L.map(t=>[nm(t),yen(t.back/t.n)]),{num:[1]}),el('p','note','下の表は、その来にくさの組を全部100円ずつ買った場合の計算です。来にくい組ほど、運で大きく動きます。'))}});
  if(!G.pol?.noOdds&&S.money?.calib?.length)fold(p2,'g-calib','期待値の見込みと実際',{lazy:b=>{const M=S.money,C=M.calib,O=M.byOdds,up=C.every((c,i)=>!i||c.actual>=C[i-1].actual),down=O.every((c,i)=>!i||c.actual<=O[i-1].actual);
    b.append(zu(up?'見込みが高い組ほど、実際も多く戻っています':'見込みの高さごとに、実際の戻りと比べると',bars(C.map(c=>({name:{見込み低:'見込みが低い組',中:'見込みが中くらいの組',見込み高:'見込みが高い組'}[c.label]||c.label,sub:'当たり'+c.hits,value:100*c.actual,pin:100*c.pred})),{goal:100}),
        {how:'すべての組を100円ずつ買ったら、いくら戻るか。見込みの低い順に、3つに分けました。',keys:[['s1','実際'],['pin','見込み'],['goal','100円（元どおり）']]}),
      zu(down?'オッズが高い組ほど、戻りは少なくなります':'オッズの高さで分けた、実際の戻り',columns(O.map((c,i)=>({label:i===O.length-1?Math.round(c.lo)+'倍〜':Math.round(c.lo)+'〜'+Math.round(c.hi)+'倍',value:100*c.actual,detail:'オッズ'+Math.round(c.lo)+'〜'+Math.round(c.hi)+'倍：当たり'+c.hits+'、100円あたり'+Math.round(100*c.actual)+'円'})),{goal:75,tip:'棒を押すと、中身が出ます'}),
        {how:'全部の組を100円ずつ買ったら、いくら戻るか（円）。オッズどおりに来るなら、どこも75円ほどです。',keys:[['goal','75円（ふつう）']]}))}});
  if(S.tanCheck?.n)fold(p2,'g-tan','3連単と3連複、どちらが正確か',{note:S.tanCheck.n+'レース',lazy:b=>{const T=S.tanCheck,z=T.se?T.mean/T.se:0;
    b.append(el('p',null,'締切後のオッズがある'+T.n+'レースで、来た組をより高く見ていたのは'+(T.mean>=0?'3連単':'3連複')+'です（1レースあたりの差 '+Math.abs(T.mean).toFixed(3)+'±'+T.se.toFixed(3)+'）。'+(Math.abs(z)>1.64?'偶然とは考えにくい差です。':'まだ偶然と区別できません。')),
      table(['穴の組を2点ずつ','当たり','回収率'],[['見込みの高い順（3連単から）',T.pick.割安],['3連複で来やすい順',T.pick.来やすい]].map(([k,x])=>[k,x.hit+'／'+x.n,x.stake?pct(x.back/x.stake):'—']),{num:[1,2]}),
      el('p','note','買わないレースも含めた全部のレースに、締切後のオッズで当てはめた試算です。実際に買うときは締切前のオッズなので、これより下がります。回収率は、当たりが少ないうちは運で大きく動きます。'))}});
  if(S.flowCheck?.n)fold(p2,'g-flow','締切のオッズの見込み',{note:S.flowCheck.n+'レース',lazy:b=>{const F=S.flowCheck,q=x=>'±'+Math.round(100*x)+'％';
    b.append(zu('締切のオッズとのずれは、'+q(F.now)+'から'+q(F.model)+'に',bars([{name:'いまのオッズのまま',value:100*F.now,now:false},{name:'締切までの動きを見込むと',value:100*F.model,now:true}],{format:v=>'±'+P(v)}),
        {how:'買うのは締切の前なので、払戻は締切までに入る票で動きます。その動きを見込んで、買う組を選びます。棒が短いほど、締切のオッズに近い見方です。'}),
      el('p','note','いまの割安さのうち、締切まで残るのは約'+Math.round(100*F.keep)+'％とみています（'+F.learned+'レースから計算。記録がたまるほど直します）。'));
    if(F.pick)b.append(zu('買った組の見込みは、買う時'+yen(F.pick.said)+'、締切後に計算し直すと'+yen(F.pick.real),bars([{name:'買う時の見込み',value:F.pick.said,now:false},{name:'締切後に計算し直すと',value:F.pick.real,now:true}],{goal:100}),{how:'100円あたりの、戻りの見込みです。',keys:[['goal','100円（元どおり）']]}))}});
  if(S.yardCheck?.n)fold(p2,'g-yard','見込みの物差しの点検',{note:S.yardCheck.n+'レース',lazy:b=>{const Y=S.yardCheck;
    b.append(zu(Y.few?'まだレースが少なく、ずれているかどうかは分かりません':Y.low<.05?'実際は見込みより少なく、偶然とは考えにくい差です':Y.high<.05?'実際は見込みより多く、偶然とは考えにくい差です':'見込みと実際の差は、偶然の範囲です',
        bars([{name:'見込み',sub:'当たり'+Y.expected.toFixed(1)+'回',value:100*Y.ev/Y.stake,now:false},{name:'実際',sub:'当たり'+Y.hits+'回',value:100*Y.back/Y.stake,now:true}],{goal:100}),{how:'買った'+Y.n+'レースで、100円がいくらになったか。',keys:[['goal','100円（元どおり）']]}),
      el('p','note','買い方の良し悪しは、締切後のオッズから出した「見込みの払戻」で測ります。実際の払戻で比べるより、ずっと早く違いが分かります。この物差しがずれていないかを、買ったレースで確かめています。'))}});
  if(S.kubun?.n)fold(p2,'g-kubun','「荒れ」の見立ての当たり外れ',{lazy:b=>kubunBox(b,S)});
  if(S.vt?.yard?.length&&!oto)fold(p2,'g-vt','検証用の並行記録',{lazy:b=>parallel(b,S)});
  if(G.bands.n)fold(p2,'g-bands','穴の組は、どれだけ来るか',{lazy:b=>{const N=G.bands.n,k=G.bands.market['荒れ'],v=100*k/N;
    b.append(zu(v<100/3?'穴の組は、オッズの見た目より来ていません':'穴の組は、オッズの見た目どおりか、それより来ています',bars([{name:'人気の無い組が来た割合',sub:num(k)+'／'+num(N)+'レース',value:v}],{goal:100/3,max:60,format:P}),
      {how:'オッズの高い組を、来やすさの合計が3分の1になる所まで集めたものです。オッズどおりに来るなら33％です。少ない分は、穴の組が割高に買われていることを表します。',keys:[['goal','33％（オッズどおり）']]}))}});

  const p3=group('shikumi','しくみ','');
  fold(p3,'g-engine',G.weights.length+'エンジンの重み',{lazy:b=>{const A=[...G.groups].sort((x,y)=>y.w-x.w),W=G.weights,one=v=>v.toFixed(1)+'％',row=w=>({name:w.name,value:100*w.w});
    // まだ1レースも予想していないとき（中央競馬の初めの開催の前など）は、0％を並べない（6.65.0）
    if(!(A[0]?.w>0)){b.append(el('p',null,'まだ並べられません。はじめの予想のあとに、ここに出ます。'));return}
    b.append(zu('いちばん頼りにしているのは「'+A[0].group+'」（'+P(100*A[0].w)+'）',bars(A.map((g,i)=>({name:g.group,value:100*g.w,now:!i})),{slim:true,format:P}),{how:'エンジンは、'+({fune:'番組表',keiba:'出馬表',chihou:'出馬表'}[S.sport]||'出走表')+'などから'+san(S)+'の組を評価する計算です。種類ごとに、どれだけ頼りにしているかを足しました。どれも市場を使いません。'}),
      zu('頼りにしている順',bars(W.slice(0,10).map(row),{slim:true,max:100*W[0].w,format:one})));
    if(W.length>10)fold(b,'g-engine-more','ほかの'+(W.length-10)+'エンジン',{cls:'plain',lazy:x=>x.append(bars(W.slice(10).map(row),{slim:true,max:100*W[0].w,format:one}),el('p','note','重み0は、ほかと重なる分を引く役のものです。'))})}});
  if(oto&&S.runs?.n)fold(p3,'g-runs','ためた過去の走り',{note:num(S.runs.n)+'走',lazy:b=>b.append(el('p',null,num(S.runs.people)+(isUma(S.sport)?'頭':'人')+'の、過去'+num(S.runs.n)+'走を覚えました。'+W.hashiri))});
  if(G.stat)fold(p3,'g-stat','着順から学んだこと',{lazy:b=>{const sort=L=>[...L].sort((x,y)=>y.w-x.w),big=x=>Math.abs(x.w)>=.05,A=sort(G.stat.weights).filter(big),few=G.stat.weights.filter(x=>!big(x)),F=sort(G.stat.trio),lr={format:plusMinus,left:'来にくい',right:'来やすい'},good=A.filter(x=>x.w>0).slice(0,2),bad=A.filter(x=>x.w<0).slice(-2).reverse();
    b.append(zu((good.length?'上位に来やすいのは'+quote(good.map(x=>x.name)):'')+(good.length&&bad.length?'、':'')+(bad.length?'来にくいのは'+quote(bad.map(x=>x.name)):''),sides(A.map(w=>({name:w.name,value:w.w})),lr),{how:num(G.stat.n)+'レースの着順から学んだ、選手の項目ごとの効き目です。ほかの項目が同じなら、どちらに動くかを表します。'}));
    if(few.length)b.append(el('p','note','ほとんど関係が無いもの：'+few.map(x=>x.name).join('・')+'。'));
    if(F.length)b.append(zu('3人の組の形では、「'+F[0].name+'」がいちばん来やすい',sides(F.map(w=>({name:w.name,value:w.w,mark:KATACHI[w.name]?katachi(KATACHI[w.name]):null})),lr),{how:'いっしょに走る仲間（ライン）の、どこにいる3人を選ぶか。黄色い丸が選んだ人で、左が先頭です。'}))}});
  fold(p3,'g-meta','メタループ',{note:G.meta.levels+'段',lazy:b=>b.append(el('p','note','1段目が'+G.weights.length+'エンジンの重みを結果から学び（学び方を変えて'+G.meta.learners+'通り）、2段目より上は、下の段のどれをどれだけ信じるかを直します。いまは'+G.meta.levels+'段で、2段目からは'+(G.meta.perLevel[1]?.count||0)+'つずつの「まとめ役」がいます。記録が増えると段も増えます（上限なし）。'))});
}
function pdca(b,S){
  const P=S.pdca,C=P.check;
  b.append(el('p','note','「荒れ」のレースで買った分だけを数えています。'),el('h4',null,'計画'),table(['目標','計画','実績'],P.plan.map(k=>[k.name,k.plan,k.actual])));
  for(const k of P.plan)if(k.check)b.append(el('p','note',k.name+'：'+k.check));
  b.append(el('h4',null,'実行'),el('p',null,'予想 '+P.do.predictions+'レース、結果あり '+P.do.settled+'、結果待ち '+P.do.pending+'、決め直し '+P.do.repaste+'。'),el('h4',null,'評価：計画との差'));
  if(C.totals.n){const X=[...C.causes].sort((x,y)=>y.yen-x.yen),big=C.causes.reduce((a,x)=>Math.abs(x.yen)>Math.abs(a.yen)?x:a);
    b.append(zu('いちばん大きいのは「'+big.name+'」の'+signed(big.yen),sides(X.map(c=>({name:c.name,value:c.yen})),{left:'計画より減った',right:'計画より増えた'}),{how:'計画（予想どおりに来た場合）との差を、原因ごとに分けました。'}),
      el('p','note',C.causes.filter(c=>c.judge).map(c=>c.name+'：'+c.judge.v).join('、')+'。'),
      el('h4',null,'当たり：計画と実績'),zu('',bars([{name:'荒れのレース',sub:num(C.totals.n)+'レース',value:C.totals.hits,pin:C.totals.planHits}],{format:v=>num(v)+'回',tag:v=>v.toFixed(1)}),{keys:[['s1','実際に当たった回数'],['pin','計画（予想どおりの場合）']]}),
      table(['日','当たり／計画','回収率／計画'],[...C.days].reverse().slice(0,10).map(d=>[d.date.slice(5).replace('-','/'),d.hits+'／'+d.planHits.toFixed(1),pct(d.stake?d.back/d.stake:0,0)+'／'+pct(d.stake?d.plan/d.stake:0,0)]),{num:[1,2]}))}
  else b.append(el('p','note','結果が入ると、計画との差を原因ごとに分けます。'));
  b.append(el('h4',null,'検証の判定'));for(const h of P.hyp)b.append(item(chip(h.v),h.text,h.n+'・'+h.why));
  b.append(el('p','note','採用＝根拠が十分、条件付き採用＝割り引いて見る、保留＝偶然と区別できない、棄却＝反対の結果、追加調査＝データ不足。'),el('h4',null,'改善'));
  for(const a of P.actions)b.append(item(a.who,a.text));for(const a of P.act)b.append(el('p','note',a));
}
// 調べた案を、良い順に
function board(b,B,oto){
  const wait=['policy','buy'].map(k=>B[k]).find(X=>X?.step==='待ち');
  for(const [k,name] of [['policy','買い方の案'],['buy','見込みの案（締切までのオッズの動き・来やすさ）'],['model','予想の案']]){const X=B[k];if(!X||X.step==='待ち')continue;
    b.append(el('h4',null,name),el('p','note',X.done+(X.total?'／'+X.total:'')+'通りを調べました。答えが変わらない案は'+X.inert+'通りです。'+(X.result?'結び：'+X.result+'。':'')));
    if(X.top.length)b.append(table(['案（良い順）',k==='model'?'外れ具合の差':oto?'回収率':'見込みの回収率','確かさ'],X.top.map(x=>[x.change,k==='model'?(x.gain>=0?'−':'+')+Math.abs(x.gain).toFixed(4):pct(x.base,0)+'→'+pct(x.cand,0),sure(x.z)]),{num:[1]}))}
  if(wait)b.append(el('p','note','買い方の案は、'+(oto?'結果の出た':'結果と締切後のオッズがそろった')+'レースがたまったら調べ始めます（いま'+wait.n+'レース）。'));
  b.append(el('p','note','過去の記録で比べているだけなので、良かった案も、新しい結果で確かめるまでは使いません。どの組を買うかだけの案は、買わないレースにも当てはめて比べます。'));
}
function loop(b,S){
  const G=S.learning;
  b.append(el('p','note','案を1つずつ調べ、良い手を重ねた案だけを新しい結果で確かめます。調べ終わったら、結果が増えるまで休みます。回数に上限はありません。'),table(['記録の種類','件数'],CATS.map(c=>[c,num(G.loop.counts[c]||0)]),{num:[1]}));
  if(G.adoptions.length){b.append(el('h4',null,'使い始めた案'));for(const a of G.adoptions)b.append(item(hm(a.at),a.change))}
  b.append(el('h4',null,'新しい順'));for(const e of now(G.loop.log).slice(0,20))b.append(item(e.category,e.kind+'：'+naosu(e.text,S.sport)));
}
function kubunBox(b,S){const W=kyogi(S);
  const K=S.kubun,yn=x=>x==null?'—':yen(x),M=K.M[2],n=M.reduce((a,x)=>a+x,0),all=K.M.reduce((a,x)=>a+x[2],0)/K.n,rel=K.rel?.find(x=>x.type==='荒れ');
  if(!n){b.append(el('p','note','「荒れ」と見たレースの結果が、まだありません。'));return}
  b.append(zu('「荒れ」と見たレースは、10回に'+(10*M[2]/n).toFixed(1)+'回、本当に荒れました',bars([{name:'「荒れ」と見たレース',sub:num(M[2])+'／'+num(n),value:100*M[2]/n,now:true},{name:'全部のレース',sub:num(Math.round(all*K.n))+'／'+num(K.n),value:100*all,now:false}],{max:60,format:P}),{how:'どちらも、結果が荒れた割合です。差が、荒れを見分ける力です。'}),
    el('p','note',''+(S.learning.pol?.noOdds?'荒れたかどうかは、3連複の払戻が'+yen(K.line||900)+'以上かで決めます。':'荒れたかどうかは、3連複の払戻が、それまでの記録の上位3分の1に入ったかで決めます。')+''+(rel?.payMed?'「荒れ」と見たレースの払戻のまん中は'+yen(rel.payMed)+'です。':'')+(K.live.n?'実際に予想した分では、'+K.live.n+'レースのうち'+K.live.ok+'レースが荒れました。':'')));
  if(S.learning.pol?.noOdds&&K.came!=null)b.append(el('p','note','予想で来にくい組（穴）が来たのは'+num(K.came)+'回で、見込みは'+num(K.exp)+'回でした。'+(K.cheap?'このうち'+num(K.cheap)+'回は、払戻が'+yen(K.line||900)+'より安い組でした。みんなも買っていた組です。オッズを見ないので、買う前に全部は見分けられません。':'')));
  if(K.scale?.rows?.length){const pr=K.scale.by==='荒れの見込み',rt=x=>x==null?'—':pr?Math.round(100*x)+'％':yen(x);
    b.append(el('h4',null,'「荒れ」とみなす境目'),table([W.no==='車'?'車立て':W.no+'の数',(pr?'荒れの見込み':'1番人気の配当'),'結果の払戻'],K.scale.rows.map(x=>[x.field+W.no,x.typeCuts?rt(x.typeCuts[1])+'以上':'—',x.payCuts?yn(x.payCuts[1])+'以上':'—']),{num:[1,2]}))}
}
function parallel(b,S){
  const V=S.vt;
  b.append(el('p','note','買う組とは別に、穴と大穴の組から、最大3点を選んだらどうなるかを記録して比べています。購入には使いません。'),
    el('h4',null,'結果の物差し（固定。払戻の上位25％が穴、上位5％が大穴）'),table(['組','穴','大穴'],V.yard.filter(y=>y.n>=3).map(y=>[y.key+' '+y.n+'レース',y.cuts?yen(y.cuts.a)+'〜':'—',y.cuts?yen(y.cuts.o)+'〜':'—']),{num:[1,2]}),
    el('h4',null,'荒れる見込みの確かさ'),table(['見込み','レース','実際に荒れた割合'],V.cal.filter(c=>c.n).map(c=>[Math.round(100*c.lo)+'〜'+Math.min(100,Math.round(100*c.hi))+'％',c.n,pct(c.real)]),{num:[1,2]}),
    el('p','note','外れ具合 '+(V.brier.model??0).toFixed(3)+'（いつも'+pct(V.base||0)+'と言った場合 '+(V.brier.base??0).toFixed(3)+'。小さいほど良い）。見分ける力 '+(V.auc?.cal!=null?V.auc.cal.toFixed(3):'—')+'（0.5＝見分けられない）。'));
  for(const [src,title] of [['recalc','設定ごとの成績（再現）'],['live','設定ごとの成績（実際の並行記録 '+V.liveN+'レース）']]){
    b.append(el('h4',null,title));if(src==='live'&&!V.liveN){b.append(el('p','note','まだありません。'));continue}
    const rows=[],X=V[src]['荒れ'];if(X?.n){rows.push(['今の買い方',X.current.hit+'／'+X.n,X.current.roi!=null?pct(X.current.roi):'—']);
      for(const s of X.sets)for(const [band,x] of Object.entries(s.bands))rows.push([s.name+'・'+band,x.hit+'／'+x.races,pct(x.roi)+(x.hold?'（保留）':'')])}
    b.append(table(['設定','当たり','回収率'],rows,{num:[1,2]}))}
  b.append(el('p','note','「保留」は、候補を出したレースがまだ30に足りないものです。'));
}
