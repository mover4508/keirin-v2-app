// レースの見せ方（7.0.0で作り直し）：一覧の1行と、開いた中身。1行を押すと、その場で中身が開く（中身は、押したときに1レースずつ取りに行く）
import {el,add,pct,yen,signed,num,hm,jstDay,ago,caps,lineup,fold,facts,table} from './parts.mjs';
import {naosu,isUma,KONKYO,kyogi,san} from './kyogi.mjs';
import {fuda,neraime,shiki,kumi,kongo,kumiTo,yomiHyou,hoshi,kubunChip,kubunObi,kai,p100,KUBUN} from './fuda.mjs';
import {kumiText,nameHou,houOf} from '../core/houshiki.mjs';
import {yakuOf} from '../core/kumiai.mjs';
import {MI_REASON} from '../core/miokuri.mjs';
import {resultSearchBox} from './result-search.mjs';

export const nameOf=v=>v.venue+' '+v.round+'R';
export const closeAt=v=>v.close?Date.parse(v.close):null;
// まだ締め切られていないレースか。締切の時刻が分からないとき（貼り付けた表に無いとき）は、予想した当日のうちは、まだとみなす
export const stillOpen=(v,now)=>{const c=closeAt(v);if(c!=null)return c>now;const d=jstDay(new Date(now).toISOString());return v.date===d&&!!v.at&&jstDay(v.at)===d};
// 当たった組
export const winsOf=v=>v.tickets.filter(t=>t.hit).map(t=>t.k);
export const mark=v=>v.status==='的中'?el('span','mark hit','当たり'):v.status==='不的中'?el('span','mark miss','はずれ'):el('span','mark none',v.status);
// いまの様子（7.0.0）：fix＝もう変わらない、text＝1文。締切前にもう一度確かめるレースは、その時刻を伝える（組が変わることがある）
export function yousu(v,S,now){
  if(!S.sport&&v.miokuri)return {fix:true,buy:false,text:'見送り（0点・0円）。'+v.miokuri.reason+'。確定結果は学習に残します。'};
  if(!S.sport&&v.legacyForecast)return {fix:true,text:'前の買い方（3連単だけ・3連複だけなど）で出した予想です。いまの成績には入れません。'};
  const F=S.fetch?.cfg,on=!!F?.enabled&&v.fetched!==false,c=closeAt(v),left=c==null?null:(c-now)/6e4,only=!!F?.kiroku||!S.sport&&!!v.reviewGate,L=F?.leadLast??5;
  if(!on||left==null)return {fix:true,text:'締切までに、取りやめの'+(kyogi(S).hito)+'がいないか確かめてください。'};
  if(S.fetch.done?.includes(v.id))return {fix:true,buy:!only,text:only?'決まりました。結果を待ちます。':hm(v.close)+'の締切までに買えます。'};
  if(S.fetch.asa?.includes(v.id))return {fix:true,asa:true,buy:!only,text:'朝に決めた予想です。'+(only?'このまま結果を待ちます。':hm(v.close)+'の締切までに買えます。')};
  if(S.fetch.undone?.includes(v.id))return {fix:true,buy:!only,text:'締切前に確かめ直せなかったので、前の予想のままです。'};
  // オートの、試走の前（7.1.0）：試走タイムを見て、大きく変わることがある
  if(v.asa&&S.sport==='auto'&&left>(F.leadFirst||15))return {text:hm(new Date(c-(F.leadFirst||15)*6e4).toISOString())+'ごろ、試走タイムを見て決まります。それまでは、いまの見立てです。'};
  return left>L?{text:hm(new Date(c-L*6e4).toISOString())+'に、もう一度確かめて決めます。'}:{text:'いま、もう一度確かめています。'};
}
// ── 中身：くわしい中身は、押したときに取りに行く。1度取ったものは覚えておく（30秒ごとの描き直しで、読み込み中に戻らないように）
const MOTTA=new Map();
export function nakami(box,v,x){
  const key=(x.S.sport||'keirin')+'|'+v.id,sign=[v.at,v.status,v.back].join('|'),M=MOTTA.get(key);
  if(M?.sign===sign){box.replaceChildren(detail(M.v,x.S,x.now));return}
  const p=el('p','note','読み込んでいます…');box.replaceChildren(M?detail(M.v,x.S,x.now):p);
  x.api.race(v.id).then(full=>{if(MOTTA.size>60)MOTTA.clear();MOTTA.set(key,{sign,v:full});box.replaceChildren(detail(full,x.S,x.now))}).catch(e=>{if(!M)p.textContent=e.message});
}
// 結果：3着までの番号と、方式ごとの払戻。買った組に印を付ける
function kekka(v){
  const b=el('div','kekka '+(v.status==='的中'?'hit':v.status==='不的中'?'miss':'')),R=v.result,F=R.finish||[],mine=new Set(v.tickets.map(t=>t.k)),W=[...(v.pays||[]).map(p=>[p.k,p.name,p.pay]),...(v.sport||!v.hou||v.hou==='R'||kongo(v)?R.wins||(R.k?[{k:R.k,pay:R.pay}]:[]):[]).map(w=>[w.k,'3連複',w.pay])].filter(w=>w[2]);
  b.append(el('h4',null,'結果'));if(F.length===3)b.append(add(el('p','jun'),...F.flatMap((n,i)=>[el('span',null,(i+1)+'着'),caps([n])])));
  if(v.status==='見送り')b.append(el('p','note','見送り：0点・0円。的中・不的中には数えません。'));
  else if(v.status==='対象外')b.append(el('p','note','成績に数えません（'+(v.reason||'対象外')+'）。'));
  else if(v.status==='払戻待ち')b.append(el('p','note','確定した着順・'+(v.name||'この方式')+'の払戻を確認中です。未確認の間は成績に数えません。'));
  else if(v.tickets.length)b.append(add(el('p','net'),el('span',null,yen(v.stake)+'分の予想で'),el('b',v.back-v.stake>=0?'plus':'minus',v.back?yen(v.back)+'が戻り、'+signed(v.back-v.stake):'戻りなし、'+signed(-v.stake))));
  if(W.length){const l=el('ul','haraimodoshi');for(const [k,name,pay] of W)l.append(add(el('li',mine.has(k)?'on':''),el('span',null,name),el('b',null,kumiText(k)),el('span',null,yen(pay))));b.append(l)}
  return b;
}
export function detail(v,S,now){
  const c=el('div','detail'),live=v.status==='結果待ち',search=resultSearchBox(v,S,now);if(search)c.append(search);
  if(!v.hou){c.append(el('p','note','前の買い方（3連複で穴だけを買っていたころ）の予想です。'));if(v.result)c.append(kekka(v));if(v.tickets.length)c.append(add(el('p','win'),el('span',null,'買った組'),...v.tickets.map(t=>kumi(t.k,'small'))));return c}
  if(live)c.append(fuda(v,{sub:v.close?hm(v.close)+(v.closeBasis&&v.closeBasis!=='公式'?'ごろ':'')+' 締切':''}),el('p','note',yousu(v,S,now).text),...(!S.sport&&!v.miokuri&&S.fetch?.cfg?.kiroku?[el('p','note','記録だけです。お金は使いません。')]:[]));
  else if(v.miokuri){if(v.result)c.append(kekka(v));c.append(el('p','note',v.miokuri.reason),kubunObi(v.kubun,v.type,'usu'))}
  else{if(v.result)c.append(kekka(v));c.append(add(el('div','yotta'),el('h4',null,'予想'),add(el('p','nani'),...(kongo(v)?v.tickets.map(t=>kumiTo(t,'')):[shiki(v.name),...v.tickets.map(t=>kumi(t.k,'',winsOf(v).includes(t.k)))])),el('p','note',kai(v.P)+'当たる見込みでした。'+(v.kubunHit==null?'':(p=>v.kubunHit?'レースの見立ては「'+v.type+'」（'+p(v.type)+'）で、結果も「'+v.resultClass+'」でした。':'走る前は、「'+v.type+'」'+p(v.type)+'・「'+v.resultClass+'」'+p(v.resultClass)+'と見ていて、結果は「'+v.resultClass+'」でした。')(t=>p100(v.kubun.P[KUBUN.indexOf(t)])))),kubunObi(v.kubun,v.type,'usu')))}
  if(v.reviewGate){const g=v.reviewGate,e=g.observed,ci=e.ci;fold(c,'gate|'+v.id,'実際に買ってもよいかの点検',{cls:'plain',lazy:b=>b.append(el('p','note',(v.miokuri?'見送り':'まだ、おすすめできません（記録だけ）')+'。理由：'+g.reasons.map(x=>MI_REASON[x]||'確かめられない項目がある').join('。')+'。'),el('p','note','同じ買い方の、これまでの結果は'+num(e.n)+'レース。'+(e.stake?yen(e.stake)+'使って、'+yen(e.back)+'戻った計算です。':'')+(ci?'100円あたりの戻りは、'+Math.floor(ci[0]*100)+'〜'+Math.ceil(ci[1]*100)+'円の間と見られます（95％の範囲）。':'')))})}
  if(v.nerai&&!v.miokuri&&!live)c.append(el('p','note','ねらいめ：'+neraime(v.tickets)));
  if(v.review?.length&&!live)minaoshi(c,v);
  // 競輪（7.4.0）：考えた順番。並び → 軸 → 決まり方 → 方式と組
  if(kongo(v)&&v.tickets.length)yomi(c,v);
  // 方式の見比べ：このレースで、どの方式がどれくらい当たりそうだったか
  else if(!kongo(v)&&v.hantei?.length){const fixed=!S.sport&&v.hantei.length===1;c.append(el('h4',null,fixed?v.name+'の見込み':'方式の見比べ'),table(['方式','組','当たる見込み','当たると'],v.hantei.map((h,i)=>[add(el('span'),el('b',i?null:'era',h.name)),el('span','kumi-t',h.k.map(kumiText).join('　')),p100(h.P),'約'+num(10*Math.round(h.yen/h.k.length/10))+'円']),{num:[2,3],cls:'mikurabe'}),el('p','note',fixed?'方式は、'+v.name+'だけです。':'いちばん上が、選んだ方式です。当たりやすさと、当たったときに増えるかどうかの両方を見て、毎回選びます。「当たると」は、使ったお金100円あたりの戻りの見込みです。'))}
  if(v.pointStudy)fold(c,'points|'+v.id,'1点・2点・3点だけなら、どの組だったか',{cls:'plain',lazy:box=>box.append(el('p','note','結果が出たあとに、何点がよかったかを比べるための記録です。'),table(['点数','組'],v.pointStudy.plans.map(x=>[x.n+'点',x.tickets.map(t=>(kongo(v)?nameHou(houOf(t.k))+' ':'')+kumiText(t.k)+'（'+t.band+'）').join(' ／ ')])),...(v.pointStudy.plans.length<3?[el('p','note','候補不足のため全3案は未確認です。')]:[]))});
  if(v.why?.length)konkyo(c,v);
  // 前の結果から直した選手（7.11.0）：予想したときに、前のレースでの「高く見すぎ・低く見すぎ」を入れて、見込みを上げ下げした人
  if(v.oboe?.length){const up=v.oboe.filter(x=>x[1]>0).map(x=>x[0]+'番'),down=v.oboe.filter(x=>x[1]<0).map(x=>x[0]+'番').reverse();c.append(el('h4',null,'前の結果から直した選手'));if(up.length)c.append(el('p',null,'上げた：'+up.join('・')));if(down.length)c.append(el('p',null,'下げた：'+down.join('・')));c.append(el('p','note','前のレースで、見込みより上の着だった選手は上げ、下の着だった選手は下げています。'))}
  if(v.riders?.length)riders(c,v);
  c.append(facts([['締切',v.close?hm(v.close)+(v.closeBasis&&v.closeBasis!=='公式'?'ごろ':'')+(live&&closeAt(v)>now?'（あと'+ago(Math.max(1,Math.round((closeAt(v)-now)/6e4)))+'）':''):null],
    ['レース',[v.sport?null:v.grade,v.sport?null:v.div,v.sport?null:v.shumoku||null,v.field?v.field+kyogi(S).no+'立て':null,v.title||null,v.dist?({芝:'芝',ダ:'ダート',障:'障害'}[v.surf]||'')+num(v.dist)+'m':null,v.going?(/^水分/.test(v.going)?'馬場の'+v.going.replace('水分','水分は'):'馬場は'+v.going):null,v.distance?num(v.distance)+'m':null,v.track?'走路は'+v.track:null].filter(Boolean).join('　')],
    ['並び',v.sport?null:v.lines?lineup(v.lines):live?'まだ発表されていません':null],
    ['天気',v.weather?.sky&&v.sport!=='fune'?v.weather.sky+(v.weather.wind!=null?'　風'+v.weather.wind+'m':''):null],
    [{keiba:'取消・除外',chihou:'取消・除外',fune:'欠場'}[v.sport]||'欠車',v.scratched?.length?v.scratched.map(x=>x.n+'番 '+x.name).join('、'):null],
    ['決めた時刻',v.before>=0?'締切の'+ago(v.before)+'前'+(v.repaste?'（'+v.repaste+'回確かめ直し）':''):v.before!=null?'締切のあと（成績に数えません）':null]]));
  fold(c,'more|'+v.id,'決めるまでの流れ',{cls:'plain',lazy:box=>nagare(box,v)});return c;
}
// 考えた順番（7.4.0。利用者の指示「より競輪に投票する人たちの思考に近づける」）：①先に動きそうな人 ②軸 ③決まり方 ④方式と組
function yomi(c,v){
  const y=v.yomi,L=[];c.append(el('h4',null,'考えた順番'));
  if(y?.s)L.push(['先に動きそうな人',y.s+'番です。ラインの先頭で、前を走った回数（B）がいちばん多い人です。']);
  if(y?.j)L.push(['軸（予想の中心）',y.j+'番です。'+(y.q?'いちばん頼れる選手で、3着までに入る見込みは'+p100(y.q)+'。':'')+'どの組にも、この人を入れています。']);
  if(y?.s){const [a,b]=y.p,z=Math.max(0,1-a-b);L.push(['1着の読み',y.s+'番がそのまま'+p100(a)+(y.m?'、すぐ後ろの'+y.m+'番が抜いて'+p100(b):'')+'、ほかの人が'+p100(z)+'です。'])}
  v.tickets.slice(0,3).forEach((t,i)=>L.push([(i?'':'いちばんの')+'組'+(v.tickets.length>1?'（'+(i+1)+'点目）':''),nameHou(houOf(t.k))+' '+kumiText(t.k)+'。'+yakuOf(t.k)+'です。当たる見込みは'+kai(t.q)+'。'+(v.haba?.[i]?'当たったときの額は、3回に2回くらいは'+num(v.haba[i][0])+'〜'+num(v.haba[i][1])+'円です。':'')]));
  if(v.tickets.length>3)L.push(['ほかの'+(v.tickets.length-3)+'組','軸はそのままで、相手や順番を変えた組です。足すと、当たって増える見込みが高くなる間だけ、足しています。']);
  c.append(facts(L,'stack'),el('p','note','どれか1つでも当たる見込みは、'+kai(v.P)+'です。方式は、レースごとに選びます。'));
}
// 見直し：区分の見立て・組・方式を、結果と比べる
function minaoshi(c,v){
  const R=v.review[0],hoka=R.hoka||[];c.append(el('h4',null,'見直し'));
  const miru=v.review.length>4?[...v.review.filter(r=>r.hit),...v.review.filter(r=>!r.hit)].slice(0,3):v.review;
  for(const r of miru)c.append(add(el('div','why'),add(el('p'),el('b',r.hit?'plus':'minus',(v.review.length>1?kumiText(r.k)+'　':'')+(r.hit?'当たり':'はずれ')),el('span',null,(r.hit?r.plus:r.plus+r.minus).replace(/とくになし。$/,'')))));
  if(hoka.length)c.append(el('p','note','ほかの方式なら、'+hoka.slice(0,3).map(h=>nameHouOf(v,h.h)+' '+kumiText(h.k[0])).join('、')+'が当たっていました。'));
  // 原因と、次の予想への取り込み（7.11.0、genin.mjs）：見込みと着が大きくちがった人
  const G=v.genin,te=(x,t,s)=>c.append(add(el('p','genin'),caps([x.n],'small'),el('span',null,t+'（見込み'+p100(x.p)+(x.k?'で'+x.k+'着':'')+'）。次は'+s+'て見ます。')));
  if(G?.high?.length||G?.low?.length){c.append(el('h4',null,'次の予想に入れること'));for(const x of G.high||[])te(x,'高く見すぎ','下げ');for(const x of G.low||[])te(x,'低く見すぎ','上げ');c.append(el('p','note','見込みは、3着までに入る見込みです。'))}
  if(v.kita)c.append(el('p','note','来た'+san(v)+'の組は、予想では'+v.kita+'番目に来やすい組でした。次の予想の材料にします。'));
}
const nameHouOf=(v,h)=>v.hantei?.find(x=>x.h===h)?.name||nameHou(h,v.sport||null);
// 予想の根拠（6.68.0）：選んだ組に入っている人（馬）ごとに、ほかより良いと見た所を、効いた順に出す
function konkyo(c,v){
  const by=new Map((v.riders||[]).map(r=>[r.n,r])),box=el('div','konkyo');c.append(el('h4',null,'選んだ理由'));
  for(const [n,L] of v.why)box.append(add(el('p'),caps([n],'small'),add(el('span'),el('b',null,by.get(n)?.name||n+'番'),el('small',null,L.length?L.map(k=>KONKYO[k]||k).join('・'):'目立つ長所は少なめです'))));c.append(box)}
// 競艇の選手の表：枠・級・モーター・展示タイム（6.53.0）
function boats(c,v){
  const top=new Map((v.finish||[]).slice(0,3).map((n,i)=>[n,i+1])),fast=Math.min(...v.riders.map(r=>r.ex??99));
  c.append(el('h4',null,'選手'),table(['枠','選手','勝率','モーター','展示'],v.riders.map(r=>[caps([r.n],'small'),(r.name||'—')+(r.cls?' '+r.cls:'')+(top.has(r.n)?'（'+top.get(r.n)+'着）':''),r.win?r.win.toFixed(2):'—',r.m2?Math.round(r.m2)+'％':'—',r.ex?r.ex.toFixed(2)+(r.ex===fast?' 最速':''):'—']),{num:[2,3,4]}));
  if(v.wind!=null||v.wave!=null)c.append(el('p','note',[v.wind!=null?'風'+v.wind+'m':'',v.wave!=null?'波'+v.wave+'cm':''].filter(Boolean).join('・')));
  // 進入コース（6.56.0）：スタート展示で並びが変わったレースだけ、内側から順に出す
  if(v.co)c.append(add(el('p','note'),el('span',null,'進入が変わりました。内側から '),caps(v.co,'small'),el('span',null,' の順で予想しています。')));
  // 直前の変化（6.64.0）：チルトを上げた艇と、部品を替えた艇があるときだけ出す
  {const T=v.riders.filter(r=>r.ti>0),B=v.riders.filter(r=>r.bu?.length);if(T.length)c.append(el('p','note','チルトを上げた艇：'+T.map(r=>r.n+'番（+'+r.ti.toFixed(1)+'）').join('、')+'。外からまくる作戦のことが多いです。'));if(B.length)c.append(el('p','note','部品を替えた艇：'+B.map(r=>r.n+'番（'+r.bu.join('・')+'）').join('、')+'。'))}
  // 一周・まわり足の展示、きょうの1走目、モーターの勢い（6.65.0）：はっきりしている艇だけを、文で出す
  {const best=(k,nm)=>{const L=v.riders.filter(r=>r[k]>0).sort((a,b)=>a[k]-b[k]);return L.length>=4?nm+L[0].n+'番（'+L[0][k].toFixed(2)+'秒）':null},Z=[best('lp','一周 '),best('ma','まわり足 ')].filter(Boolean),O=v.riders.filter(r=>r.o1),M=v.riders.filter(r=>r.mr>=.07).sort((a,b)=>b.mr-a.mr),L=v.riders.filter(r=>r.mr<=-.07).sort((a,b)=>a.mr-b.mr),no=A=>A.map(r=>r.n+'番').join('・');
    if(Z.length)c.append(el('p','note','オリジナル展示でいちばん速い艇：'+Z.join('、')+'。'));
    if(O.length)c.append(el('p','note','きょうの1走目が'+(O.some(r=>r.o1===2)?'6着か事故':'6着')+'だった艇：'+no(O)+'。続けて悪いことが多いので、低く見ています。'));
    if(M.length||L.length)c.append(el('p','note','モーターの勢い：'+[M.length?'良いのは'+no(M):null,L.length?'悪いのは'+no(L):null].filter(Boolean).join('、')+'。'))}
  if(!v.tenji)c.append(el('p','note','展示タイムが出る前の予想です。'));
  if(v.refund?.length)c.append(el('p','note',v.refund.join('・')+'番の艇はフライングや欠場などのため、この艇が入った組は返還です（買ったお金が戻ります）。'))}
// 中央競馬の馬の表：馬・騎手・馬体重・これまでの着順（6.55.0）。狭い画面でも読めるように、名前の下に騎手と重さを入れる
function uma(c,v){
  const top=new Map((v.finish||[]).slice(0,3).map((n,i)=>[n,i+1])),tk=x=>x.bw?x.bw+(x.bd==null?'':'（'+(x.bd>0?'+':'')+x.bd+'）'):'—';
  c.append(el('h4',null,'馬'),table(['番','馬・騎手・前走からの着順','馬体重'],v.riders.map(r=>[caps([r.n],'small'),add(el('span','uma-na'),el('b',null,(r.name||'—')+(top.has(r.n)?'（'+top.get(r.n)+'着）':'')),el('small',null,[r.jn,r.kg?r.kg+'kg':null].filter(Boolean).join('　')),el('small',null,r.last.length?r.last.map(x=>x?x+'着':'中止').join('・'):'はじめて走る')),tk(r)]),{num:[2]}));
  if(!v.bwSeen)c.append(el('p','note','馬体重が出る前の予想です。'));
  if(v.refund?.length)c.append(el('p','note',v.refund.join('・')+'番の馬は取消・除外のため、この馬が入った組は返還です（買ったお金が戻ります）。'))}
// 競輪の選手の表（7.1.0）：府県・級・脚質と、競走得点・3着までに入った割合
const KYAKU={逃:'逃げ',追:'追い込み',両:'両方'};
function senshu(c,v){
  const top=new Map((v.finish||[]).slice(0,3).map((n,i)=>[n,i+1])),best=Math.max(...v.riders.map(r=>r.score??0));
  c.append(el('h4',null,'選手'),table(['車','選手','得点','3着まで'],v.riders.map(r=>[caps([r.n],'small'),add(el('span','uma-na'),el('b',null,(r.name||'—')+(top.has(r.n)?'（'+top.get(r.n)+'着）':'')),el('small',null,[r.pref,r.cls,KYAKU[r.style]||r.style].filter(Boolean).join('　'))),r.score?r.score.toFixed(1)+(r.score===best?' 最高':''):'—',r.top3==null?'—':Math.round(r.top3)+'％']),{num:[2,3]}),
    el('p','note','得点は、これまでの成績の点数です（高いほど強い）。「3着まで」は、最近のレースで3着までに入った割合です。'))}
// オートの選手の表：ハンデと試走が、いちばんの手がかり
function riders(c,v){
  if(v.sport==='fune')return boats(c,v);if(isUma(v.sport))return uma(c,v);if(!v.sport)return senshu(c,v);
  const top=new Map((v.finish||[]).slice(0,3).map((n,i)=>[n,i+1])),fast=Math.min(...v.riders.map(r=>r.trial??9));
  c.append(el('h4',null,'選手'),table(['車','選手','ハンデ','試走'],v.riders.map(r=>[caps([r.n],'small'),(r.name||'—')+(top.has(r.n)?'（'+top.get(r.n)+'着）':''),r.hande==null?'—':r.hande+'m',r.trial?r.trial.toFixed(2)+(r.trial===fast?' 最速':''):'—']),{num:[2,3]}));
  if(!v.trial)c.append(el('p','note','試走タイムが出る前の予想です。'))}
// 決めるまでの流れ：観察 → 区分の判別 → 方式の判別 → 実行 と、くわしい数字
function nagare(box,v){
  if(v.ooda)box.append(facts(Object.entries(v.ooda).map(([k,t])=>[k,naosu(t,v.sport)]),'stack'));
  if(v.top?.length&&(v.sport||v.legacyForecast))box.append(el('h4',null,'3着までに来やすい'+san(v)+'の組'),table(['組','来る見込み'],v.top.map(x=>[caps(x.k,'small'),pct(x.q)]),{num:[1]}));
  if(v.lead?.length)box.append(el('p','note','よく効いた手がかり：'+v.lead.map(x=>x.name).join('・')+'。'));
  if(v.version)box.append(el('p','note','Ver.'+v.version+'で予想しました。'));
}
// 1行：左に締切（結果が出たら当たりはずれ）、右の上にレース・区分・自信度（か収支）、下に方式と組。押すと、その場で中身が開く
export function raceRow(parent,v,x){
  const {S,now}=x,s=el('span','row'),c=closeAt(v),done=v.status!=='結果待ち',mid=el('span','rm'),head=el('span','rn');
  head.append(el('b',null,nameOf(v)));if(v.hou)head.append(done&&v.resultClass?kubunChip(v.resultClass):kubunChip(v.type)); // 結果が出たら、見立てではなく、本当の区分を出す（7.9.0）
  if(v.legacyForecast&&!done)head.append(el('small',null,'旧予想'));if(!done&&c>now&&v.hou&&yousu(v,S,now).buy)head.append(el('span','ima','いま買えます'));mid.append(head);
  const k=el('span','rk');if(v.miokuri)k.append(el('b',null,'見送り・0円'));if(v.hou&&!v.miokuri&&!kongo(v))k.append(shiki(v.name));{const T=v.tickets,n=T.length,L=n>4?[...T.filter(t=>t.hit),...T.filter(t=>!t.hit)].slice(0,3):T; // 5点以上のときは、当たった組から3つだけ見せて、残りは数で（押すと全部出る。7.11.0）
    for(const t of L)k.append(kongo(v)?kumiTo(t):kumi(t.k,'small',!!t.hit));const b=neraime(T);if(b||n>L.length)k.append(el('small',null,[n>L.length?'ほか'+(n-L.length)+'組（全部で'+n+'点）':'',b].filter(Boolean).join('・')))}if(v.tickets.length||v.miokuri)mid.append(k);
  if(done){const net=v.back-v.stake;head.append(!v.tickets.length||!['的中','不的中'].includes(v.status)?el('span','rr','—'):el('span','rr strong '+(net>=0?'plus':'minus'),signed(net)));s.append(mark(v),mid)}
  else{if(v.hou&&!v.miokuri)head.append(add(el('span','rr'),hoshi(v.stars)));s.append(add(el('time','rt'+(c!=null&&c<=now?' past':'')),el('b',null,c==null?'—':hm(v.close)),el('small',null,c==null?'締切不明':c<=now?'結果待ち':c-now<36e5?'あと'+Math.max(1,Math.round((c-now)/6e4))+'分':'締切')),mid)}
  fold(parent,'race|'+v.id,s,{cls:'race',lazy:box=>nakami(box,v,x)});
}
export {KUBUN};
