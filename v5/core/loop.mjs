// 学習のループ（6.18.0で作り直し）：案を考える → これまでの記録でふるいにかける → 良いものをまとめる → 新しい結果だけで確かめる → 使い始める → 使った後も確かめる。回数の上限はない。
//  前の作りの困りごと（12/22までの記録：20,687周・判定26回・採用0件）と、直したところ
//  ・でたらめに選んでいたので、同じ案を何百回も試していた。買い方の案の半分以上は、答えが変わらない案だった → 1手の一覧（moves.mjs）を1回ずつ調べる。調べ終わったら、結果が増えるまで休む（電池も使わない）
//  ・買い方を実際の払戻で比べていた。穴の組は数十レースに1回しか当たらないので、何か月たっても違いが分からない → 締切後のオッズから出す「見込み」で比べる（yard.mjs）
//  ・1つずつの小さな良さは、偶然と見分けられずに全部捨てていた → 良い手を順に重ねて「まとめ案」にし、まとめて確かめる
//  ・新しい結果200Rまでに見分けられない案は捨てていた → 1日に入るレースの数から、待てる長さを自分で決める
//  6.21.0：案を3つの種類に分け、種類ごとに合った物差しで比べる
//  ・予想　　：予想だけの外れ具合（実際の結果だけで測る。市場は使わない）。前は「買うための確率」で比べていて、市場の値がほとんどを占めるため、予想を良くする案と悪くする案の見分けがつかなかった
//  ・見込み　：買う側の見込み（締切のオッズと来やすさ。closing.mjs）の変数。買い方と同じ「見込みの回収率」で比べる
//  ・買い方　：どのレースの、どの組を、何点買うか。見込みの回収率（yard.mjs）で比べる
//  6.35.0：待ちすぎて何も使い始めていなかった（12/27までに21,555周・採用0件）ので、「まず使ってみる」を足した
//  ・はっきり良い案（偶然の確率が、5％÷調べた案の数 より小さく、記録の前半でも後半でも良い）は、待たずに使い始める。使った後も新しい結果で前の値と比べ、悪ければすぐ戻す（postCheck）
//  　根拠：はっきり良かった見込みの案は、作った後の43レースでも 78.7→80.7％ と良かった。そこまで言えない案（3個のまとめ案）は、作った後の18レースで 84.2→83.0％ と悪かった
//  ・ほとんど同じ案が2つ並んで枠をふさいでいたので、1つにまとめる
//  ・1つ使い始めたら、残りの案は新しい値を土台に組み直す（前は、残りの案を使い始めると、先に使い始めた分が元に戻ってしまう作りだった）
//  はっきりとは言えない案で変えないこと：過去の記録で良かっただけでは使わない。選んだ後に出た新しい結果でも良いときだけ使う。判定の回数が増えても、間違った採用が増えすぎないように「採用の余裕」を使う。
import {policyOutcome,judgeCost,refillWealth,rewardWealth,rng} from './explore.mjs';
import {modelMoves,buyMoves,policyMoves,widthOf} from './moves.mjs';
import {compareEV} from './yard.mjs';
import {lossSteps,kauSteps,settled,sortRaces} from './brain.mjs';
import {withDefaults} from './engines.mjs';
import {withPolicyDefaults} from './policy.mjs';
import {sha256,canonical} from './sha256.mjs';
import {runTenken} from './tenken.mjs';
import {pairedLess,racesNeeded,pText,upperTail} from './stats.mjs';
import {byCause,causeKey,nearBy,say} from './gaiin.mjs';
import {Kuse,nameOf,KEEP} from './kuse.mjs';
import {RIN_SOZAI,rinSozai,STAT_FEATURES} from './stat.mjs';
import {sportOf} from './engines.mjs';

// 学習のループ自身の変数（初めの値）
export const LOOP_DEFAULTS=Object.freeze({
  alpha:.05,fdr:.05,alphaMax:.5,postMin:3,          // 採用の基準：判定1回ごとに5%。使い始めた後の確かめで外れの割合が fdr を超えたら半分に、半分を下回れば1.5倍（上は alphaMax）
  refill:50,free:.5,cap:2,wealth:null,seen:null,     // 採用の余裕：新しい結果 refill 件で基準1回分戻る。偶然の確率が free を超えた判定は使わない。上限は判定 cap 回分
  power:.8,                                          // 判定までの件数：過去の記録での差を割り引き（選んだ分だけ良く見えるため。割引は waribiki：試した案の数だけ、偶然で良く見える分を引く。6.59.0）、それが本当なら power の確率で見分けられる件数
  horizonDays:45,horizonMin:200,                     // 待てる長さ：この日数で入るレースの数（少なくとも horizonMin）。これより多く要る案は確かめない
  rescan:.2,rescanMin:40,                            // 調べ直し：記録が2割（少なくとも40R）増えたら、もう一度全部の案を調べる
  pickZ:1,draftMax:10,trialMax:3,                    // まとめ案に入れる目安（差÷ばらつき。前半でも後半でも良いこと）・重ねる手の数の上限・同時に確かめる案の数（予想と買い方それぞれ）
  hitKeep:.98,                                       // 買い方の案は、当たりの見込みが今のこの倍率を下回るなら使わない（6.24.0。利用者の指示：当たりを増やす。点数を減らして回収率だけ良くする案を選ばないため）
  yardMin:30,                                        // 買い方の案を比べ始める件数（締切前と締切後の3連単のオッズがそろったレース）
  width:{},widthMin:1.1,widthMax:8,                  // 変数ごとの動かす幅（ループが自分で直す）
  postLooks:[50,100,200,400],postP:.05,postHits:8,postEV:[30,60,120,240], // 変えたことの確かめ（6.17.0・6.18.0）：判定する件数・偶然と区別する基準。見込みで比べられるときは postEV の件数で
  level:.05,                                         // 検証の判定の基準（成績の表）
  cause:{level:.05,share:.5,min:200,rest:10},        // 外れの原因（6.33.0、gaiin.mjs）：偶然と区別する基準（見た数で割る）・新しい方から見る割合と少なくともの数・新しい原因が見つかったときに調べ直すまでの、増えた結果の数
  first:{level:.05,rest:30,step:10,back:.2,hits:20},         // まず使ってみる（6.35.0）：はっきり良いと言う基準（調べた案の数で割る）・使い始めたら次の案まで見る新しい結果の数・確かめ中の案をもう一度見る間隔・戻す基準（先に使う分、ふつうより早めに戻す）・hits（6.64.0）：本当の払戻だけで比べる競技で、片方だけが当たったレースが、少なくともこの数あること
  wander:{modelEvery:40,zenEvery:3,elite:.5,keep:4,most:5}, // 休まずに探す（6.36.0）：予想の案を試す間隔（zenEvery：過去の全レースで比べられるとき。6.57.0）・良い案を元に変える割合・残す良い案の数・1つの案で動かす変数の数の目安
  share:.05,shareNight:.2,                            // ループが使う計算の割合（スマホの負担）。shareNight：夜中（0〜5時、充電中か、充電しているか分からないとき。6.57.0）
  measure:{sims:20000,boot:5000,horizon:100,horizonSims:4000}  // 資金管理の試算の回数と見通しのレース数
});
export const loopParams=p=>{const d=structuredClone(LOOP_DEFAULTS),x={...d};for(const k of Object.keys(d))if(p?.[k]!==undefined)x[k]=p[k];x.width={...(p?.width||{})};x.measure={...d.measure,...(p?.measure||{})};return x};
export const KIND={model:'予想',buy:'見込み',policy:'買い方'};
// 種類ごとの、今の値と、省いた変数を補った値。見込みの値は、予想の値（cfg）のうち買う側の変数（cfg.comb）だけ
export const valueOf=(sys,kind)=>kind==='model'?sys.cfg:kind==='buy'?sys.cfg.comb:sys.pol;
const fullOf=(kind,v)=>kind==='model'?withDefaults(v):kind==='buy'?withDefaults({comb:v}).comb:withPolicyDefaults(v);
// 買い方の案を、買ったレースの記録では調べない競技（6.64.0）：競艇・中央競馬。手元にある過去の全レースで、7日ごとの腕試し（fune/renshu.mjs）が比べる
//  きっかけ：12/29の17:48、スマホの競艇で、買った数十レースだけで良く見えた案（当たり数回の差）を使い始めていた。過去36日の1,296レースで見ると、その案は、100円あたり107円→86円に下がる買い方だった。
//   少ないレースの本当の払戻は、当たり数回の運で大きく動く。しかも、その数十レースは、腕試しの数千レースの一部でしかない
const ude=sys=>!!sportOf(sys)?.ude,kindsOf=sys=>(sys.pol.noOdds?['policy','model']:['policy','buy','model']).filter(k=>k!=='policy'||!ude(sys));
const CAT={need:'①必要なもの',more:'②増やすべきもの',fix:'③直すべきもの',tune:'④調整すべきもの',drop:'⑤削除すべきもの',meta:'⑥メタループ'};
// その種類の案の数（はっきり良いと言う基準を、調べた数で割るのに使う）
const movesOf=(sys,kind)=>moveOf(sys,kind)(valueOf(sys,kind),sys.state.loop.params.width).length;
// 種類ごとの、案の並べ方。予想の案には、くせ探しが見つけた「材料に足す掛け合わせ」も加える（6.62.0）
const moveOf=(sys,kind)=>kind==='model'?(v,w)=>modelMoves(v,w,kuseList(sys)):{buy:buyMoves,policy:(v,w)=>policyMoves(v,w,sys.sport)}[kind];
// 見つかっている、残っているくせ。1つずつ確かめて良くならなかったものは、もう案に入れない
const kuseId=x=>'stat.kake+'+nameOf(x.pair),kuseList=sys=>{const K=sys.state.loop.kuse;return (K?.list||[]).filter(x=>!(K.rows?.[kuseId(x)]?.z<1)).map(x=>x.pair)};
// 調べた結果の目印：今の値が変わったら、その種類を調べ直す（予想の目印には、買う側の変数を入れない）
export const scanKey=(sys,kind)=>sha256(canonical(kind==='model'?{...sys.cfg,comb:null,by:sys.zen||sys.zenWait?'過去の全レース':sys.pol.noOdds?'予想だけ':'見落とし'}:valueOf(sys,kind))).slice(0,16);
const r1=x=>Math.round(1000*x)/10,same=(kind,a,b)=>canonical(fullOf(kind,a))===canonical(fullOf(kind,b));
export const gainText=(kind,s,sys)=>kind==='model'?(s.beat===false||sys?.sport||sys?.pol?.noOdds?'予想の外れ具合が、1レースあたり':'オッズに足したときの外れ具合が、1レースあたり')+Math.abs(s.gain).toFixed(4)+(s.gain>=0?'小さい':'大きい'):(s.real||sys?.sport?'回収率 ':'見込みの回収率 ')+r1(s.base)+'％→'+r1(s.cand)+'％'+(s.won?'（実際の当たり '+s.won[0]+'→'+s.won[1]+'回）':'');

function log(sys,cat,kind,text,extra={}){const L=sys.state.loop,e={round:L.rounds,at:sys.now(),kind:kind?KIND[kind]:'ループ',category:CAT[cat],text,...extra};L.log.push(e);if(L.log.length>300)L.log.splice(0,L.log.length-300);L.counts[e.category]=(L.counts[e.category]||0)+1;return e}
export function metaNote(sys,text){const L=sys.state.loop;L.metaLog=(L.metaLog||[]).concat({round:L.rounds||0,at:sys.now(),text}).slice(-50)}

// ── 案の良さを測る。どちらも「正なら案の方が良い」向きにそろえる
//  予想の案：予想の外れ具合（来た組に付けていた確率の対数）を、同じレースどうしで比べる
//  6.39.0：締切後のオッズがあるレースが30以上あれば、「オッズが見落とした所をどれだけ当てたか」（beat）で比べる。100円を超えるのに要るのは、この力だけのため
//  7.5.0（競輪）：「どの3人が来るか」（raw）に「どの順で来るか」（jun）の外れを足して、3連単の外れ具合で比べる。3連単・2車単も使うようになったのに、案を比べるときは3人の組だけを見ていた
//  6.51.0：オッズを使わずに予想だけで買い目を決めるとき（own）は、予想だけの当てる力で比べる。6.44.0で買い方を変えたのに、採点だけが「オッズに足したときに役立つか」のままだった
export function measureModel(baseLoss,candLoss,ids=null,own=false){
  const want=ids&&new Set(ids),pick=k=>{const c=new Map(candLoss.filter(x=>Number.isFinite(x[k])).map(x=>[x.id,x]));return baseLoss.filter(x=>Number.isFinite(x[k])&&c.has(x.id)&&(!want||want.has(x.id))).map(x=>{const y=c.get(x.id);return x[k]-y[k]+(k==='raw'&&Number.isFinite(x.jun)&&Number.isFinite(y.jun)?x.jun-y.jun:0)})};let d=own?[]:pick('beat'),beat=true;if(d.length<30){d=pick('raw');if(!d.length)d=pick('model');beat=false}
  const n=d.length,avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0,mean=avg(d);
  const sd=n>1?Math.sqrt(d.reduce((a,x)=>a+(x-mean)**2,0)/(n-1)):0,h=n>>1;
  return {n,mean,sd,gain:mean,beat,z:sd>0?mean/(sd/Math.sqrt(n)):0,p:pairedLess(d.map(x=>-x)),pWorse:pairedLess(d),half:[avg(d.slice(0,h)),avg(d.slice(h))],same:d.every(x=>Math.abs(x)<1e-12)};
}
// 予想の案を比べるレース（6.57.0、競艇・中央競馬）：手元に、買わなかったレースもふくむ過去の全レース（sys.zen、fune/zenbu.mjs）があれば、それで比べる。
//  今の値の外れ具合は1回だけ計算して取っておく。良くなる見込みの無い案は、途中でやめて次へ行く（本当に良い案を途中でやめてしまうのは、100回に1〜2回）
const zenOf=sys=>sys.zen||null,modelSize=sys=>zenOf(sys)?.n??sys.brain.loss.length;
const noComb=cfg=>canonical({...withDefaults(cfg),comb:null});
//  とちゅうでやめる決まり。sa：1レース分の差（正なら案の方が良い。比べられなければ null）
const yameru=sa=>{let at=0,n=0,a=0,b=0;return L=>{for(;at<L.length;at++){const d=sa(L[at]);if(d==null)continue;n++;a+=d;b+=d*d}const sd=n>1?Math.sqrt(Math.max(0,(b-a*a/n)/(n-1))):0,z=sd>0?a/n/(sd/Math.sqrt(n)):0;return n>=600&&z<-1||n>=1500&&z<0}};
export function* tryModel(sys,value,ids=null,quit=true){
  //  7.7.0（競輪）：600レースまで比べて、はっきり悪い案は、そこでやめて次へ行く（本当に良い案をやめてしまうのは、100回に1〜2回。新しい結果だけで比べるとき ids は、最後まで計算する）
  const Z=zenOf(sys);if(!Z){const B=sys.brain.loss,by=quit&&!ids&&sys.pol.noOdds?new Map(B.map(x=>[x.id,x])):null;return measureModel(B,yield* lossSteps(sys.frozenRaces(),value,4,sys.start,sys.turn,by?yameru(L=>{const b=by.get(L.id);return b?b.raw-L.raw+(Number.isFinite(b.jun)&&Number.isFinite(L.jun)?b.jun-L.jun:0):null}):null),ids,!!sys.pol.noOdds)}
  const key=Z.key+noComb(sys.cfg);if(sys._zen?.key!==key){const loss=(yield* lossSteps(Z.races,sys.cfg)).filter(x=>x.id.slice(0,10)>=Z.from);sys._zen={key,loss,by:new Map(loss.map(x=>[x.id,x.raw]))}}
  const {loss,by}=sys._zen;const stop=yameru(L=>{const v=by.get(L.id);return v===undefined?null:v-L.raw});
  return measureModel(loss,yield* lossSteps(Z.races,value,4,null,null,quit?stop:null),ids,true);
}
// ── くせ探し（6.62.0、kuse.mjs）：決まった案（約200通り）を順番に試す前に、いまの予想に残っているくせを、約2,000通りの掛け合わせから一度に探す。
//  観察：今の形で過去の全レースをたどり、結果とのずれを集める（kusePass）→ 分析：前半でも後半でも同じ向きに、はっきり残っているものだけを選ぶ（Kuse）
//  → 確かめる：いちばん強いものを1つ足して、36エンジン全部で、足す前と比べる。良くなったときだけ残し、足した形で残りのくせをまた探す（これを、無くなるまでくり返す）
//  → 直す：はっきり良ければ使い始める → 新しい形で、はじめから探す（終わりはない）
//  ・約2,000通りを見た分の割り引きは、選ぶ所（kuse.mjs の HALF・TOTAL）で済ませてある。使い始める基準（sure）では、36エンジンで確かめた数で割る
const RIN_KUSE={names:RIN_SOZAI,base:STAT_FEATURES.length,rows:rinSozai},kuseOf=sys=>sportOf(sys)?sportOf(sys).kuse:RIN_KUSE,num=n=>n.toLocaleString('ja-JP');
// その作り方で過去の全レースを1回たどり、外れ具合（loss）と、残っているくせ（find）を出す
function* kusePass(sys,value){
  const Z=zenOf(sys),S=kuseOf(sys),c=value.stat||{},K=new Kuse(S.names,{base:S.base,off:c.off||[],skip:c.kake||[],late:S.late?.from}),mid=Z?Z.mid:(L=>L[L.length>>1]?.date)(sortRaces(sys.frozenRaces().filter(settled)));let first=null;
  const tap=(ctx,mem,r)=>{if(Z&&r.date<Z.from)return;const M=mem.stats[0],k=M.kata(ctx,r.result.finish);first||=M.hajime();if(k)K.add(k,S.rows(ctx),r.date<mid?0:1,S.late?.has(r)?r.date:null)};
  let loss=yield* lossSteps(Z?Z.races:sys.frozenRaces(),value,4,Z?null:sys.start,Z?null:sys.turn,null,tap);if(Z)loss=loss.filter(x=>x.id.slice(0,10)>=Z.from);
  return {loss,find:function*(){if(!first)return {n:0,tried:0,list:[]};const {n,tried,all}=yield* K.steps(first);return {n,tried,list:all.slice(0,KEEP)}}};
}
const kuseNext=K=>K.list.find(x=>!K.rows[kuseId(x)]);
function* kuseRound(sys,key,row){
  const L=sys.state.loop,P=L.params,Z=zenOf(sys),size=modelSize(sys);if(!kuseOf(sys))return null;let K=L.kuse;const still=()=>scanKey(sys,'model')===key&&L.kuse===K&&zenOf(sys)===Z;
  if(!K||K.key!==key||(Z?K.zen!==Z.key:size>=K.size+P.rescanMin)){
    const B=yield* kusePass(sys,sys.cfg),F=yield* B.find();if(!still())return {rest:false};
    // 同じ計算で出る「今の外れ具合」は、このあと案と比べるのに使う
    if(Z)sys._zen={key:Z.key+noComb(sys.cfg),loss:B.loss,by:new Map(B.loss.map(x=>[x.id,x.raw]))};
    // 前に確かめて良くならなかったものは、予想の形が同じ間は、くせがもっとはっきりするまで、もう一度は確かめない
    const rows=K?.key===key?K.rows:{};for(const y of F.list)if(Math.abs(y.z)>=Math.abs(rows[kuseId(y)]?.s??99)+.5)delete rows[kuseId(y)];
    K=L.kuse={key,...(Z?{zen:Z.key}:{}),size,at:sys.now(),...F,rows,open:true};sys._kuse={K,base:B.loss,ref:B.loss};
    return log(sys,'meta','model','くせ探し：過去の'+num(F.n)+'レースで、材料の掛け合わせ'+num(F.tried)+'通りを一度に調べた。'+(F.list.length?'残っているくせ '+F.list.length+'個：'+F.list.map(y=>nameOf(y.pair)).join('、')+(kuseNext(K)?'。1つずつ足して確かめる':'（どれも、確かめ済み）'):'はっきり残っているくせは無かった'))}
  if(!K.open)return null;
  const x=(K.draft?.changes.length||0)<P.draftMax?kuseNext(K):null;
  if(x){
    const id=kuseId(x),m=modelMoves(K.draft?.value||sys.cfg,P.width,[x.pair]).find(y=>y.id===id);if(!m){K.rows[id]={z:0,gain:0,s:x.z};return {rest:false}}
    // 起動し直した後は、比べる相手を計算し直す
    if(sys._kuse?.K!==K){const B=(yield* kusePass(sys,sys.cfg)).loss,R=K.draft?(yield* kusePass(sys,K.draft.value)).loss:B;if(!still())return {rest:false};sys._kuse={K,base:B,ref:R}}
    const M=sys._kuse,own=!!(Z||sys.pol.noOdds),C=yield* kusePass(sys,m.value),s=measureModel(M.ref,C.loss,null,own),ok=!s.same&&s.z>=P.pickZ&&s.half.every(h=>h>0),F=ok?yield* C.find():null;if(!still())return {rest:false};
    K.rows[id]={z:+s.z.toFixed(2),gain:+s.gain.toFixed(5),s:x.z};
    if(ok){K.draft={...row(measureModel(M.base,C.loss,null,own)),value:m.value,changes:[...(K.draft?.changes||[]),m.change]};M.ref=C.loss;K.first||=K.list;K.list=F.list}
    return {rest:false,text:m.change}}
  // 確かめ終わった
  const D=K.draft,n=Object.keys(K.rows).length;K.open=false;if(K.first)K.list=K.first;delete K.draft;delete K.first;if(!K.list.length)return null;
  if(!D)return log(sys,'meta','model','くせ探し：見つけたくせを足して確かめたが、予想全体では良くならなかった。今のやり方のまま、ほかの案を調べる');
  const change=(D.changes.length>1?'まとめ案（'+D.changes.length+'個）：':'')+D.changes.join('／');
  if(sure(P,D,n)&&!watching(sys,'model')&&!refused(sys,'model',D.value))return useFirst(sys,'model',D.value,change,D);
  return log(sys,'meta','model','くせ探し：見つけたくせを足すと、'+gainText('model',D,sys)+'が、偶然と見分けられるほどではない。今のやり方のまま、ほかの案を調べる');
}
//  使い始めるときは、その作り方で過去の全レースを学び直してからにする（値だけ先に変えると、学んだ数値と合わず、かえって外れるため）。
//  ここでは「次に使う作り方」として置き、腕試し（fune/index.mjs）が学び直してから takeNext で入れ替える
const waitZen=sys=>!!sys.zenWait&&!sys.zen;
export function takeNext(sys,until){
  const L=sys.state.loop,x=L.next;if(!x)return null;delete L.next;L.params=loopParams(L.params);
  adopt(sys,'model',x.value,x.change,x.x,!x.back,{first:true,until});
  return log(sys,x.back?'fix':'tune','model',(x.back?'':'使い始めた：')+x.change+'（過去の'+x.x.n.toLocaleString('ja-JP')+'レースで'+gainText('model',x.x,sys)+(x.back?'':'。前半でも後半でも良かったので、全部のレースで学び直して使う')+'）',{adopt:true});
}
export function dropNext(sys,why){const L=sys.state.loop,x=L.next;if(!x)return null;delete L.next;(L.ng||(L.ng=[])).push(noComb(x.value));L.ng=L.ng.slice(-20);return log(sys,'drop','model','使わない：'+x.change+'（'+why+'）')}
//  買い方の案：見込みの回収率（yard.mjs）。
//   「どの組を買うか」だけの案は、ふだん買わない区分のレースにも同じ選び方（穴の組から）を当てはめて比べる。件数が約3倍になり、早く分かる（wide）。
//   「どのレースを買うか」が変わる案は、実際に買う区分のレースだけで比べる
const WHICH=['ownAre','typeBasis','aimPow','aimNao','aimFav','aimVote','aimGate','typeSpread','typeSpreadN','typeTan','typeQ','payQ','typeWin','minN','buyTypes','buyBand'];
export const widen=p=>{const own=p.buyBand?.荒れ||'荒れ';return {...p,buyTypes:['堅め','標準','荒れ'],buyBand:{堅め:own,標準:own,荒れ:own}}};
const versus=(sys,A,B,ids,wide)=>{const s=compareEV(sys.yard,A,B,ids);let same=true;for(const [id,x] of A)if(x.tk!==B.get(id)?.tk){same=false;break}return {...s,won:sys.pol.noOdds?s.won:null,gain:s.cand-s.base,wide,same}};
export function comparePolicies(sys,a,b,ids){
  const wide=!WHICH.some(k=>canonical(a[k]??null)!==canonical(b[k]??null));if(!wide)return versus(sys,sys.outcome(a),sys.outcome(b),ids,false);
  return bought(sys,versus(sys,sys.outcome(widen(a)),sys.outcome(widen(b)),ids,true),sys.outcome(a),sys.outcome(b),ids);
}
// 当たりの見込みは、実際に買うレースだけで比べる（6.35.0。利用者の指示「買ったレースを的中するように」）。前は、買わない区分のレースにも当てはめた値で比べていて、
//  買うレースでは当たりが増える案（13.2→14.3％）を「当たりが減る」と外していた。買うレースの記録が少ない間は、広く当てはめた値のまま
function bought(sys,s,A,B,ids){const o=compareEV(sys.yard,A,B,ids),P=loopParams(sys.state.loop.params);return o.buysBase>=P.yardMin&&o.buysCand>=P.yardMin?{...s,hits:o.hits,own:{n:o.n,base:o.base,cand:o.cand}}:s}
export const measurePolicy=(sys,value,ids)=>comparePolicies(sys,sys.pol,withPolicyDefaults(value),ids);
//  買う側の見込みの案：今の買い方のまま、見込みの変数だけを替えて選び直した組を、見込みの回収率で比べる（どの組を買うかだけが変わるので、買わない区分のレースにも当てはめる）
export function* measureBuy(sys,comb,ids){
  const p=widen(sys.pol),A=sys.outcome(p),races=new Map(sys.frozenRaces().map(r=>[r.id,r])),D=yield* kauSteps(sys.brain.derived,races,comb);
  return bought(sys,versus(sys,A,policyOutcome(D,p,[...races.keys()]),ids,true),sys.outcome(sys.pol),policyOutcome(D,sys.pol,[...races.keys()]),ids);
}
// 買い方の案を比べられるレース：結果があり、買う時の3連単のオッズと、締切後のオッズがそろったもの
export const evalIds=(sys,since=0)=>{const D=sys.brain.derived,Y=sys.yard,out=[];for(const [id,d] of D)if((d.lite?.p3||(sys.pol.noOdds&&d.lite))&&Y.has(id)&&(sys.resultSeq.get(id)||0)>since)out.push(id);return out};
// 1日に入るレースの数（直近7日）から、待てる長さを決める
export function horizon(sys,wide=true){
  const P=loopParams(sys.state.loop.params),now=Date.parse(sys.now()),recent=[...sys.races.values()].filter(r=>settled(r)&&now-Date.parse(r.close||r.result.officialClose||r.at)<7*864e5),o=wide?null:sys.outcome(sys.pol);
  return Math.max(P.horizonMin,Math.round(P.horizonDays*(wide?recent.length:recent.filter(r=>o.get(r.id)?.stake).length)/7));
}

// ── 1周。途中で何度も手を止める（yield）ので、計算の間も画面や自動取得は待たされない。
//  返す値：することがあったときは記録（log）、無かったときは {rest:true}
export function* roundSteps(sys){
  const L=sys.state.loop,P=L.params=loopParams(L.params),ids=[...sys.races.values()].filter(settled).map(r=>r.id);
  L.rounds++;refillWealth(P,ids.length);
  // 過去の全レースがあれば（競艇・中央競馬）、まだ1レースも買っていなくても、予想の作り方だけは探し続ける（6.65.0。前は、買ったレースの結果が5つ出るまで、何もしていなかった。中央競馬は、開催の無い日が続くと、1年分の成績があるのに、ずっと止まっていた）
  if(ids.length<5&&zenOf(sys)&&!L.next){const e=yield* scan(sys,'model');if(e)return e;L.rounds--;return yield* wander(sys)}
  if(ids.length<5){L.rounds--;return {rest:true,text:'結果のあるレースが'+ids.length+'件なので、まだ比べられません'}}
  // 自己点検（6.51.0、tenken.mjs）：決まりと実際の数がずれていれば、ほかの調べものより先に直す
  const fixed=runTenken(sys,(value,change)=>adopt(sys,'policy',value,change,{tenken:true}));if(fixed)return log(sys,'tune','policy','自己点検で直した：'+fixed.name+'。'+fixed.fix.say,{adopt:true});
  const done=yield* postCheck(sys);if(done)return done;
  const t=yield* judgeTrials(sys);if(t)return t;
  for(const kind of kindsOf(sys)){const e=yield* scan(sys,kind);if(e)return e}
  L.rounds--;return yield* wander(sys);
}

// 休まずに探す（6.36.0）：決まった案を1つずつ調べ終わっても休まず、動かす変数・組み合わせ・幅を毎回変えて、新しい案を作って試し続ける。
//  ・これまでの良い案（elite）を元に、さらに少し変えることもある。だから、1つずつ動かしたのでは見つからない組み合わせにも届く
//  ・たくさん試すほど、偶然良く見える案も増える。使い始める基準は「5％÷これまでに試した数」なので、試すほど厳しくなる（sure）
//  ・予想の案は計算が重いので、modelEvery 回に1回だけ
const round3=x=>+x.toPrecision(3);
function* wander(sys){
  const L=sys.state.loop,P=L.params,X=P.wander,W=L.wander||(L.wander={n:0,by:{}}),ids=evalIds(sys),kinds=ids.length>=P.yardMin?kindsOf(sys).filter(k=>k!=='model'):[];W.n++;
  const Z=zenOf(sys),off=waitZen(sys)||L.next;if(!kinds.length&&off)return {rest:true};
  const kind=!off&&(!kinds.length||W.n%(Z?X.zenEvery:X.modelEvery)===0)?'model':kinds[W.n%kinds.length],key=scanKey(sys,kind),size=kind==='model'?modelSize(sys):ids.length,moves=moveOf(sys,kind);
  let w=W.by[kind];if(!w||w.key!==key)w=W.by[kind]={key,n:0,elite:[]};const why=reasons(sys,kind),r=rng((W.n*2654435761)>>>0),stem=id=>id.replace(/[+-]$/,'').split('.').slice(0,2).join('.');
  // 結果が増えたら、良い案を新しい記録で測り直す。元の案が無ければ、今の値から始める
  const old=w.elite.find(e=>e.size!==size),pool=w.elite.filter(e=>e.used.length<X.most),from=old||(pool.length&&r()<X.elite?pool[Math.floor(r()*pool.length)]:null);
  let value=structuredClone(from?from.value:valueOf(sys,kind)),used=[...(from?.used||[])],changes=[...(from?.changes||[])];
  if(!old)for(let i=0,k=1+(r()<.5)+(r()<.25);i<k;i++){
    const width={};for(const [id,v] of Object.entries(L.params.width))width[id]=v;const s=Math.exp((r()+r()+r()-1.5)*1.2),M=moves(value,new Proxy(width,{get:(o,id)=>{if(typeof id!=='string')return o[id];const b=o[id]??widthOf(id);return b>1?1+(b-1)*s:Math.min(.4,b*s)}})).filter(m=>!used.includes(stem(m.id)));
    if(!M.length)break;
    // 理由が見つかっている間は、半分は、それに近い変数から選ぶ（6.46.0。前は、決まった案を調べる順番にだけ使っていた）
    const N=why.length&&r()<.5?nearBy(M,why):[],Q=N.length?N:M,m=Q[Math.floor(r()*Q.length)];value=m.value;used.push(stem(m.id));changes.push(m.change)}
  if(!changes.length)return {rest:true,wander:true};w.n++;
  let x;if(kind==='model')x=yield* tryModel(sys,value);else{const s=kind==='buy'?yield* measureBuy(sys,value,ids):measurePolicy(sys,value,ids);x={...s,buys:[s.buysBase,s.buysCand]}}
  if(scanKey(sys,kind)!==key||!L.wander)return null;
  const change=(changes.length>1?'まとめ案（'+changes.length+'個）：':'')+changes.join('／'),tried=w.n+Object.keys(L.scan?.[kind]?.rows||{}).length;w.elite=w.elite.filter(e=>e!==old);
  if(sure(P,x,tried)&&!watching(sys,kind)&&!refused(sys,kind,value)){delete W.by[kind];return useFirst(sys,kind,value,change,x)}
  // 同じ答えになる案（答えの変わらない変数を足しただけ）は残さない
  if(!x.same&&x.z>0&&x.half.every(h=>h>0)&&!fewerHits(P,x)&&!w.elite.some(e=>e.z===round3(x.z)||same(kind,e.value,value)))w.elite=[...w.elite,{value,used,changes,z:round3(x.z),size}].sort((a,b)=>b.z-a.z).slice(0,kind==='model'?2:X.keep);
  return {rest:true,wander:true,kind,tried};
}

// 使い始めた案・版の更新で変えた既定が、変えた後の新しい結果でも前より良いか。悪いと分かったら、すぐ前の値に戻す
export const isVersionPost=a=>!!a.byVersion||(!/^戻(す|した)：/.test(a.change||'')&&/既定の変更（Ver\./.test(a.change||''));
function* postCheck(sys){
  const L=sys.state.loop,P=L.params;
  for(const a of (L.post||[]).filter(a=>!a.done)){
    const seq=sys.learnSeq;if(a.checked===seq)continue;const J=yield* sys.judgeSteps(a);a.checked=seq;a.n=J.n;if(J.look&&J.look!==a.look){a.look=J.look;a.lookBy=J.by}if(!J.done)continue;
    const ok=J.state!=='悪い';Object.assign(a,{done:true,ok,state:J.state,by:J.by,was:J.was,now:J.now});if(J.state==='比べられない')continue;
    // 採用の基準を動かすのは、ループ自身が使い始めた案の確かめだけ（版の更新で変えた既定は数えない）
    const D=(L.post||[]).filter(x=>x.done&&!isVersionPost(x)),bad=D.filter(x=>!x.ok).length,old=P.alpha;
    if(!isVersionPost(a)&&D.length>=P.postMin){const rate=bad/D.length;P.alpha=+(rate>P.fdr?old/2:rate<P.fdr/2?Math.min(P.alphaMax,old*1.5):old).toPrecision(4);
      if(P.alpha!==old)metaNote(sys,'採用の基準 '+old+'→'+P.alpha+'（使い始めた後の確かめ'+D.length+'件のうち、外れ'+bad+'件。目安'+Math.round(100*P.fdr)+'％）')}
    const cmp=J.was?.stake?'。前の値なら'+(J.by==='見込み'?'見込みの':'')+'回収率'+r1(J.was.back/J.was.stake)+'％、今は'+r1(J.now.back/J.now.stake)+'％':'';
    if(!ok&&J.prev&&!same(a.kind,J.prev,valueOf(sys,a.kind))){if(a.kind==='model'&&zenOf(sys))L.next={value:J.prev,change:'戻した：'+a.change,at:sys.now(),back:true,x:{n:J.n,gain:J.gain??0,by:J.by}};else adopt(sys,a.kind,J.prev,'戻した：'+a.change,{n:J.n,by:J.by||'実績'},false)}
    return log(sys,ok?'tune':'fix',a.kind,'変えたことの確かめ：'+a.change+' → 「'+J.state+'」（'+J.n+'R'+cmp+(ok?'':'。前の値に戻しました')+'）',ok?{}:{adopt:true});
  }
  return null;
}
// 案の中身の見出し：動かす変数と、増やすか減らすか（動かした後の数は見ない）。ほとんど同じ案を見分けるのに使う
export const themes=change=>String(change||'').replace(/^まとめ案（\d+個）：/,'').split('／').map(x=>{const m=/([\d.,]+)[^\d]*→\D*([\d.,]+)/.exec(x),n=s=>+s.replace(/,/g,'');return x.replace(/[\d.,\s％]+/g,'')+(m?n(m[2])>n(m[1])?'増':'減':'')});
export function alike(a,b){const A=new Set(themes(a)),B=new Set(themes(b));let n=0;for(const x of A)if(B.has(x))n++;return n>0&&n/Math.max(A.size,B.size)>=.7}
// 土台が old から neu に変わったとき、案が old から動かした所だけを neu に重ねる
export function rebase(v,old,neu){
  const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);if(!obj(v)||!obj(old)||!obj(neu))return canonical(v??null)===canonical(old??null)?structuredClone(neu):structuredClone(v);
  const out={};for(const k of new Set([...Object.keys(neu),...Object.keys(v)]))if(k in v||k in neu)out[k]=k in v?rebase(v[k],old[k],neu[k]):structuredClone(neu[k]);return out;
}
// まず使ってみてよいか（6.35.0）：調べた案の数で割り引いても偶然とは言いにくく、前半でも後半でも良く、当たりの見込みも買うレースも減らない
//  6.54.0：これまでの本当の結果で、はっきり当たりが減っている案も、待たずには使わない（won＝[今の当たり, 案の当たり, 片方だけ当たったレース]。物差しは締切後のオッズから出すので、本当の当たりとも突き合わせる）
//  6.64.0：本当の払戻だけで比べるとき（x.real）は、片方だけが当たったレースが hits 回より少なければ、まだ「はっきり」とは言わない（当たり数回の運で、差がばらつきの何倍にも見える）
export const sure=(P,x,m)=>!x.same&&!(x.real&&!(x.won?.[2]>=(P.first.hits??20)))&&!(x.won&&x.won[0]-x.won[1]>Math.sqrt(x.won[2]))&&!(x.own&&x.own.cand<x.own.base)&&x.n>=P.yardMin&&x.z>0&&upperTail(x.z)<P.first.level/Math.max(1,m)&&x.half.every(h=>h>0)&&!fewerHits(P,x)&&!(x.buys&&x.buys[1]<x.buys[0]/2);
// 前に使い始めた案の、新しい結果がまだ少ない間は、同じ種類の次の案を使い始めない（1つずつ確かめるため）
const watching=(sys,kind)=>!(kind==='model'&&zenOf(sys))&&(sys.state.loop.post||[]).some(a=>!a.done&&a.kind===kind&&a.first&&(kind==='model'?[...sys.races.values()].filter(r=>settled(r)&&(sys.resultSeq.get(r.id)||0)>a.since).length:evalIds(sys,a.since).length)<sys.state.loop.params.first.rest);
// 学び直してみたら良くならなかった作り方は、もう一度は選ばない（6.57.0）
const refused=(sys,kind,value)=>kind==='model'&&!!sys.state.loop.ng?.includes(noComb(value));
function useFirst(sys,kind,value,change,x){
  const L=sys.state.loop;
  if(kind==='model'&&zenOf(sys)){L.next={value,change,at:sys.now(),x:{n:x.n,gain:x.gain,z:+x.z.toFixed(2),first:true}};return log(sys,'more',kind,'良い作り方が見つかった：'+change+'（過去の'+x.n.toLocaleString('ja-JP')+'レースで'+gainText(kind,x,sys)+'）。学び直してから使い始める')}
  L.trials=L.trials.filter(t=>!(t.kind===kind&&(alike(t.change,change)||same(kind,t.value,value))));
  adopt(sys,kind,value,change,{n:x.n,gain:x.gain,...(kind==='model'?{}:{base:x.base,cand:x.cand}),z:+x.z.toFixed(2),first:true},true,{first:true});
  return log(sys,'tune',kind,'まず使い始めた：'+change+'（これまでの'+x.n+'Rで'+gainText(kind,x,sys)+'。はっきり良いので待たずに使い、新しい結果で悪ければ戻す）',{adopt:true});
}
// 過去のレースでの腕試し（6.54.0、fune/renshu.mjs）で、はっきり良かった買い方を使い始める。確かめ方は、ループが見つけた案と同じ（新しい結果で悪ければ戻す）
export function useKako(sys,value,change,x){
  sys.state.loop.params=loopParams(sys.state.loop.params);
  if(watching(sys,'policy')||same('policy',value,sys.pol))return null;const L=sys.state.loop;L.trials=L.trials.filter(t=>!(t.kind==='policy'&&(alike(t.change,change)||same('policy',t.value,value))));
  adopt(sys,'policy',value,change,{n:x.n,base:x.base,cand:x.cand,gain:+(x.cand-x.base).toFixed(4),z:x.z,first:true,kako:true,...(x.uma?{uma:true}:{})},true,{first:true});
  return log(sys,'tune','policy','まず使い始めた：'+change+'（過去の'+x.n.toLocaleString('ja-JP')+'レース'+(x.uma?'で、買う組のうまみから見込んだ戻り '+r1(x.base)+'％→'+r1(x.cand)+'％。うまみの大きい組ほど本当に戻りが大きいことは、差÷ばらつき'+x.z+'で確かめてある。':'の本当の払戻で、回収率 '+r1(x.base)+'％→'+r1(x.cand)+'％。前半でも後半でも良かったので使い、')+'新しい結果で悪ければ戻す）',{adopt:true});
}
// 腕試しで、いま使っている買い方より、版の初めの買い方のほうが良いと分かったとき（6.64.0）：すぐ戻し、確かめ中の案は「悪い」で終える
export function modoKako(sys,value,x){
  const L=sys.state.loop;L.params=loopParams(L.params);if(same('policy',value,sys.pol))return null;
  for(const a of L.post||[])if(!a.done&&a.kind==='policy'&&!isVersionPost(a))Object.assign(a,{done:true,ok:false,state:'悪い',by:'腕試し',n:x.n});
  adopt(sys,'policy',value,'戻した：版の初めの買い方',{n:x.n,base:x.base,cand:x.cand,gain:+(x.cand-x.base).toFixed(4),kako:true},false,{hajime:true});
  return log(sys,'fix','policy','版の初めの買い方に戻した（過去の'+x.n.toLocaleString('ja-JP')+'レースの腕試しで、100円あたりの見込みが '+Math.round(100*x.base)+'円→'+Math.round(100*x.cand)+'円。使い始めた案は、少ないレースで良く見えただけだった）',{adopt:true});
}
function adopt(sys,kind,value,change,evidence,watch=true,mark={}){
  const L=sys.state.loop,prev=structuredClone(valueOf(sys,kind)),old=fullOf(kind,prev);
  // 予想の値と買う側の変数は同じ入れ物（cfg）なので、片方を使い始めるときは、もう片方は今の値のままにする
  sys.append('adopt',kind==='policy'?{kind,value,change,evidence,...(mark.hajime?{hajime:true}:{})}:{kind:'model',value:kind==='buy'?{...sys.cfg,comb:value}:{...value,comb:sys.cfg.comb},change,evidence});sys.rebuild();
  const neu=fullOf(kind,valueOf(sys,kind));for(const t of L.trials)if(t.kind===kind)t.value=rebase(fullOf(kind,t.value),old,neu);
  if(watch)L.post=(L.post||[]).concat({kind,prev,value:structuredClone(valueOf(sys,kind)),change,since:sys.state.events.length,done:false,...mark}).slice(-50);
}

// 確かめ中の案：加えた後に出た結果だけで、今の方式と比べる。決めた件数がたまるまで見ない（途中で何度も見ると、偶然を拾うため）
function* judgeTrials(sys){
  const L=sys.state.loop,P=L.params;
  if(ude(sys)){L.trials=L.trials.filter(t=>t.kind!=='policy');for(const o of [L.scan,L.wander?.by])if(o)delete o.policy}
  // ほとんど同じ案は、確かめの進んでいる方だけを残す（6.35.0）
  {const keep=[];for(const t of [...L.trials].sort((a,b)=>(b.progress||0)/(b.need||1)-(a.progress||0)/(a.need||1))){const o=keep.find(x=>x.kind===t.kind&&alike(x.change,t.change));if(o)metaNote(sys,'ほとんど同じ案なので、1つにまとめた：'+t.change.slice(0,60));else keep.push(t)}if(keep.length<L.trials.length)L.trials=L.trials.filter(t=>keep.includes(t))}
  // 確かめ中の案も、はっきり良いと言えるようになったら、件数がたまるのを待たずに使い始める（6.35.0）
  for(const t of [...L.trials])if(t.kind!=='model'){const ids=evalIds(sys);if(ids.length<Math.max(P.yardMin,(t.seen||0)+P.first.step)||watching(sys,t.kind))continue;t.seen=ids.length;
    const s=t.kind==='buy'?yield* measureBuy(sys,t.value,ids):measurePolicy(sys,t.value,ids),x={...s,buys:[s.buysBase,s.buysCand]};if(!L.trials.includes(t))return null;if(sure(P,x,t.tried||movesOf(sys,t.kind)))return useFirst(sys,t.kind,t.value,t.change,x)}
  if(sys.zen||sys.zenWait)L.trials=L.trials.filter(t=>t.kind!=='model'); // 予想の案は、過去の全レースで決める（6.57.0）
  // 前の版で確かめに回した案のうち、割り引くと力が残らないもの（6.59.0）は、席を空ける
  for(const t of L.trials.filter(t=>t.screen?.z&&!(waribiki(t.screen.z,t.tried||1)>0)))log(sys,'drop',t.kind,'確かめをやめた：'+t.change+'（'+(t.tried||1)+'通りから選んだ分を割り引くと、偶然と見分けられないため）');L.trials=L.trials.filter(t=>!(t.screen?.z&&!(waribiki(t.screen.z,t.tried||1)>0)));
  for(const t of [...L.trials]){
    if(t.checked===sys.learnSeq&&!t.wait)continue;
    if(same(t.kind,t.kind==='model'?{...t.value,comb:sys.cfg.comb}:t.value,valueOf(sys,t.kind))){L.trials=L.trials.filter(x=>x!==t);continue}
    const ids=t.kind!=='model'?evalIds(sys,t.since):[...sys.races.values()].filter(r=>settled(r)&&(sys.resultSeq.get(r.id)||0)>t.since).map(r=>r.id);
    let s=t.kind==='policy'?measurePolicy(sys,t.value,ids):null;
    t.progress=s?s.n:ids.length;t.checked=sys.learnSeq;
    if(t.progress<t.need)continue;
    const cost=judgeCost(P);
    if(P.wealth+1e-9<cost){if(!t.wait){t.wait=true;metaNote(sys,'判定を待つ：'+t.change+'（採用の余裕 '+P.wealth.toFixed(3)+'、判定には'+cost.toFixed(3)+'必要。新しい結果約'+Math.ceil((cost-P.wealth)*P.refill/P.alpha)+'Rで戻る）')}continue}
    t.wait=false;
    if(t.kind==='model')s=yield* tryModel(sys,t.value,ids);
    if(t.kind==='buy')s=yield* measureBuy(sys,t.value,ids);
    if(!L.trials.includes(t))return null; // 計算している間に外れた案
    L.tests++;L.trials=L.trials.filter(x=>x!==t);const W0=P.wealth;if(s.p<=P.free)P.wealth=+Math.max(0,W0-cost).toFixed(6);
    const few=t.kind!=='model'&&s.buysCand<s.buysBase/2,less=t.kind!=='model'&&fewerHits(P,s),why='新しい'+s.n+'Rで'+gainText(t.kind,s,sys)+(s.wide?'（買わない区分のレースにも当てはめて比べた）':'')+'、偶然でそうなる確率 '+pText(s.p);
    if(s.mean>0&&s.p<P.alpha&&!few&&!less){adopt(sys,t.kind,t.value,t.change,{n:s.n,gain:s.gain,base:s.base,cand:s.cand,p:s.p,alpha:P.alpha});rewardWealth(P);return log(sys,'tune',t.kind,'使い始めた：'+t.change+'（'+why+'）',{adopt:true})}
    return log(sys,'drop',t.kind,'使わない：'+t.change+'（'+why+(few?'。買うレースが半分より減る':'')+(less?'。当たりの見込みが '+r1(s.hits[0])+'％→'+r1(s.hits[1])+'％に減る':'')+'）');
  }
  return null;
}

// 選んだ分の割引（6.59.0）：たくさんの案からいちばん良く見えたものを選ぶと、本当の力より良く見える。
//  m 通りの、本当は差の無い案を試したとき、いちばん良いものの「差÷ばらつき」は、平均で chance(m) になる（12通りで1.5、187通りで2.6）。その分を引いて、残りだけを本当の力とみなす。0なら、偶然と見分けられない。
//  きっかけ：本物の競輪で、前の400レースだけで選んだ「10個の直し」は、選んだ所では1レースあたり0.0134良く見えたが、見ていない389レースでは0.0013だった（9割は見かけ）。
//  前（6.59.0まで）は、1つの案を見たときの割引（1−1÷z²）しかしておらず、本当は力の無い案が、確かめる席を何十日もふさいでいた
export const chance=m=>{if(!(m>1))return 0;const a=Math.sqrt(2*Math.log(m));return Math.max(0,a-(Math.log(Math.log(m)+1e-9)+Math.log(4*Math.PI))/(2*a))};
export const waribiki=(z,m)=>z>0?Math.max(0,1-(Math.max(1,chance(m))/z)**2):0;
// 席のゆずり合い（6.59.0）：確かめる席（trialMax）がうまっていても、判定まで何十日もかかる案は、半分より早く分かる新しい案に席をゆずる
//  （前は、58日かかる案が席をふさぎ、新しい良い案があっても確かめられなかった）
export function yuzuru(sys,kind,change,need,wide){
  const L=sys.state.loop,P=loopParams(L.params),seats=L.trials.filter(t=>t.kind===kind);if(seats.length<P.trialMax)return null;
  const days=(left,w)=>Math.max(0,left)/Math.max(.1,horizon(sys,w)/P.horizonDays),slow=seats.map(t=>({t,d:days(t.need-(t.progress||0),kind==='model'||!!t.screen?.wide)})).sort((a,b)=>b.d-a.d)[0],mine=days(need,wide);
  if(!(slow.d>2*mine))return null;L.trials=L.trials.filter(t=>t!==slow.t);metaNote(sys,'席をゆずった：'+slow.t.change.slice(0,80)+'（判定まであと約'+Math.round(slow.d)+'日）→ '+change.slice(0,80)+'（約'+Math.max(1,Math.round(mine))+'日）');return slow.t;
}
// 良い手か：答えが変わり、件数が足り、差がばらつきの pickZ 倍以上で、記録の前半でも後半でも良く、買うレースが半分より減らない
//  6.24.0：当たりの見込みが今より減る案は、回収率が良くても選ばない（hitKeep）
export const fewerHits=(P,x)=>!!x.hits&&x.hits[1]<x.hits[0]*P.hitKeep;
const isGood=(P,x)=>!x.same&&!fewerHits(P,x)&&!x.few&&x.z>=P.pickZ&&x.half.every(h=>h>0)&&!(x.buys&&x.buys[1]<x.buys[0]/2);
// 案を調べる：1手ずつ全部 → 良い手を重ねてまとめ案 → 確かめに回す（または、差が小さすぎるので見送る）
// 次に優先して試す理由：予想の案は外れの原因（6.33.0）、買い方の案は計画と実績の差（6.46.0）。どちらも、偶然とは言えないものだけ
const reasons=(sys,kind)=>(kind==='model'?sys.gaiin?.().causes:kind==='policy'&&sys.pol.noOdds?sys.aims?.():null)||[];
function* scan(sys,kind){
  const L=sys.state.loop,P=L.params,T=L.scan||(L.scan={}),EV=kind!=='model',now=()=>valueOf(sys,kind),keyNow=()=>scanKey(sys,kind),key=keyNow(),ids=EV?evalIds(sys):null,size=EV?ids.length:modelSize(sys);
  if(!EV&&(waitZen(sys)||L.next))return null; // 過去のレースの用意ができるまで・学び直しを待つ間
  let B=T[kind];
  if(EV&&size<P.yardMin){T[kind]={key,n:size,step:'待ち'};return null}
  // 計画（6.33.0）：外れの原因が新しく見つかったら、結果が2割たまるのを待たずに調べ直し、原因に近い案から先に試す
  const causes=reasons(sys,kind),why=causeKey(causes),found=!!why&&B?.key===key&&B.step==='済み'&&why!==B.cause&&size>=B.n+P.cause.rest;
  const again=found||B&&B.key===key&&B.step==='済み'&&size>=B.n+Math.max(P.rescanMin,P.rescan*B.n);
  if(!B||B.key!==key||B.step==='待ち'||again){if(again)tuneWidth(sys,B);B=T[kind]={key,n:size,step:'調べる',rows:{},at:sys.now(),...(why?{cause:why}:{})};if(found)metaNote(sys,(kind==='model'?'外れの原因':'計画と実績のはっきりした差')+'が見つかったので、近い案から調べ直す：'+causes.map(say).join('／'))}
  const row=s=>({z:+s.z.toFixed(2),gain:+s.gain.toFixed(5),mean:s.mean,sd:s.sd,n:s.n,half:s.half.map(x=>+x.toFixed(4)),...(s.same?{same:true}:{}),...(EV?{base:s.base,cand:s.cand,buys:[s.buysBase,s.buysCand],hits:s.hits.map(x=>+x.toFixed(4)),won:s.won,...(s.own?{own:s.own}:{}),...(s.wide?{wide:true}:{}),...(!s.same&&s.n<P.yardMin?{few:true}:{})}:{})});
  // くせ探し（6.62.0）：予想の形か、比べるレースが変わるたびに、残っているくせを先に探す
  if(!EV){const e=yield* kuseRound(sys,key,row);if(e)return e;if(T[kind]!==B||keyNow()!==key)return {rest:false}}
  if(B.step==='済み')return null;
  const moves=v=>moveOf(sys,kind)(v,P.width);
  const measure=function*(value){if(kind==='policy')return measurePolicy(sys,value,ids);if(kind==='buy')return yield* measureBuy(sys,value,ids);return yield* tryModel(sys,value)};
  if(B.step==='調べる'){
    const M=byCause(moves(now()),causes);B.total=M.length;
    for(const m of M){if(B.rows[m.id])continue;
      const s=yield* measure(m.value);if(T[kind]!==B||keyNow()!==key)return {rest:false};
      B.rows[m.id]={change:m.change,...row(s)};yield;
      if(kind==='model')return {rest:false,text:m.change}} // 予想の案は1つに数秒かかるので、1周に1つずつ
    B.step='まとめる';
    B.queue=Object.entries(B.rows).filter(([,x])=>isGood(P,x)).sort((a,b)=>b[1].z-a[1].z).slice(0,P.draftMax).map(([id])=>id);
  }
  // 良い手を、良い順に1つずつ重ねる。重ねて良くなったときだけ残す
  while(B.queue.length){
    const id=B.queue[0],from=B.draft?.value||now(),m=moves(from).find(x=>x.id===id);
    if(!m){B.queue.shift();continue}
    const s=B.draft?yield* measure(m.value):B.rows[id];if(T[kind]!==B||keyNow()!==key)return {rest:false};
    B.queue.shift();const x=B.draft?row(s):s;
    if(!B.draft||(x.wide===B.draft.wide&&x.mean>B.draft.mean&&isGood(P,x)))B.draft={...x,value:m.value,changes:[...(B.draft?.changes||[]),m.change]};
    if(kind==='model'&&B.queue.length)return {rest:false,text:'まとめ案'};
    yield;
  }
  B.step='済み';delete B.queue;const R=Object.values(B.rows),inert=R.filter(x=>x.same).length,good=R.filter(x=>isGood(P,x)).length,head=KIND[kind]+'の案を'+R.length+'通り調べた（答えが変わらない案'+inert+'・良さそうな案'+good+'）。',next='記録が'+Math.max(P.rescanMin,Math.round(P.rescan*B.n))+'R増えたら調べ直す';
  const D=B.draft;if(!D){B.result='良い案なし';return log(sys,'meta',kind,head+'今より良い案は見つからなかった。'+next)}
  // まず使ってみる（6.35.0）：はっきり良い案は、待たずに使い始める
  const change=(D.changes.length>1?'まとめ案（'+D.changes.length+'個）：':'')+D.changes.join('／'),tried=R.length-inert;
  if(sure(P,D,tried)&&!watching(sys,kind)&&!refused(sys,kind,D.value)){B.result='使い始めた';return useFirst(sys,kind,D.value,change,D)}
  const need=Math.max(EV?P.yardMin:20,racesNeeded(-D.mean*waribiki(D.z,tried),D.sd,P.alpha,P.power)),max=horizon(sys,!EV||D.wide);
  if(!EV&&zenOf(sys)){B.result='差が小さい';return log(sys,'meta',kind,'過去の'+B.n.toLocaleString('ja-JP')+'レースで、'+head+'いちばん良い案でも'+gainText(kind,D,sys)+'だけで、試した案の数を考えると、偶然と見分けられない。今のやり方のまま、'+next)}
  if(need>max){B.result='差が小さい';return log(sys,'meta',kind,head+'いちばん良い案でも'+gainText(kind,D,sys)+'だけで、'+(Number.isFinite(need)?'偶然と見分けるのに約'+need.toLocaleString('ja-JP')+'R要る（待てるのは'+max.toLocaleString('ja-JP')+'Rまで）':'試した案の数を考えると、偶然と見分けられない')+'。今のやり方のまま、'+next)}
  if(L.trials.some(t=>t.kind===kind&&(same(kind,t.value,D.value)||alike(t.change,change)))){B.result='確かめ中';return log(sys,'meta',kind,head+'いちばん良い案は、すでに確かめ中')}
  // 確かめ中の案は、新しい案が見つかっても最後まで確かめる（途中で入れ替えると、いつまでも判定にたどり着かないため）
  yuzuru(sys,kind,change,need,!EV||!!D.wide);
  if(L.trials.filter(t=>t.kind===kind).length>=P.trialMax){B.result='順番待ち';return log(sys,'meta',kind,head+'良い案（'+change+'）があるが、確かめ中の案が'+P.trialMax+'つあるので、終わってから')}
  L.trials.push({kind,value:D.value,change,since:sys.state.events.length,progress:0,need,tried,screen:{n:D.n,gain:D.gain,z:D.z,...(EV?{base:D.base,cand:D.cand,...(D.wide?{wide:true}:{})}:{})}});B.result='確かめに回した';
  return log(sys,'more',kind,head+'確かめに回した：'+change+'（これまでの'+D.n+'Rで'+gainText(kind,D,sys)+'。新しい結果'+need+'Rで判定）');
}
// 変数ごとの動かす幅を直す：増やしても減らしても悪ければ、答えはその間にあるので幅を狭く。片方がはっきり良ければ広く
function tuneWidth(sys,B){
  const P=sys.state.loop.params,by=new Map();
  for(const [id,x] of Object.entries(B.rows||{})){const m=/^(.+)([+-])$/.exec(id);if(m&&!x.same){const a=by.get(m[1])||{};a[m[2]]=x;by.set(m[1],a)}}
  let n=0;for(const [v,a] of by){if(!a['+']||!a['-'])continue;const best=Math.max(a['+'].z,a['-'].z),f=best>=P.pickZ?1.5:best<0?1/1.5:1;if(f===1)continue;
    const old=P.width[v]??widthOf(v),next=old<1?Math.min(.2,Math.max(.01,old*f)):Math.min(P.widthMax,Math.max(Math.min(P.widthMin,widthOf(v)),1+(old-1)*f));if(Math.abs(next-old)>1e-9){P.width[v]=+next.toFixed(3);n++}}
  if(n)metaNote(sys,KIND[Object.keys(KIND).find(k=>sys.state.loop.scan?.[k]===B)||'model']+'の案の動かす幅を、変数'+n+'個で直した（どちらに動かしても悪ければ狭く、片方がはっきり良ければ広く）');
}
// くせ探しの様子（画面用）：調べた数・残っているくせ（確かめた結果つき）・自分で見つけて足した材料
export function kuseView(sys){
  const K=sys.state.loop.kuse,add=(sys.cfg.stat?.kake||[]).map(nameOf);if(!K)return add.length?{n:0,tried:0,list:[],add}:null;
  return {n:K.n,tried:K.tried,at:K.at,list:(K.first||K.list).map(x=>({name:nameOf(x.pair),up:x.z>0,state:!K.rows[kuseId(x)]?(K.open?'これから確かめる':'ほかのくせを直すと、消えた'):K.rows[kuseId(x)].z>=1?'足すと良くなりそう':'足しても良くならない'})),add};
}
// いまループが何をしているか（画面に出す短い文）
export function loopStatus(sys){
  const L=sys.state.loop,P=loopParams(L.params),S=L.scan||{},M=S.model,out=[];
  const Z=zenOf(sys),z=Z?'過去の'+Z.n.toLocaleString('ja-JP')+'レースで、':'';
  if(L.next)out.push('良い作り方が見つかりました。学び直してから使い始めます');else if(waitZen(sys))out.push('予想の案を比べるために、過去のレースを用意しています');else
  if(L.kuse?.open&&kuseNext(L.kuse))out.push(z+'くせ探しで見つけた、残っているくせを足して、予想が良くなるかを確かめています');else
  if(M?.step==='調べる')out.push(z+'予想の案を1つずつ調べています。'+(M.total?M.total+'通りのうち'+Object.keys(M.rows).length+'通りが済みました':''));else if(M?.step==='まとめる')out.push(z+'良さそうな予想の案を重ねて、まとめ案を作っています');
  if(ude(sys))out.push((sys.hou?'方式と点数の選び方':'買い方')+'の案は、過去の全レースの腕試しで比べます（7日ごと。'+(sys.hou?'選び方':'買い方')+'が変わったら、つぎの日）');else if(S.policy?.step==='待ち')out.push((sys.hou?'方式と点数の選び方の案は、いろいろな方式の払戻がそろったレースが':sys.sport?'買い方の案は、結果の出たレースが':sys.pol.noOdds?'買い方の案は、結果と締切後のオッズがそろったレースが':'買い方と見込みの案は、締切前と締切後のオッズがそろったレースが')+P.yardMin+'レースたまったら調べ始めます（いま'+S.policy.n+'レース）');
  else if(S.buy?.step==='調べる')out.push('買う側の見込みの案を調べています');
  if(!out.length||M?.step==='済み'){const left=Object.values(S).filter(x=>x?.step==='済み').map(x=>Math.max(P.rescanMin,Math.round(P.rescan*x.n)));if(M?.step==='済み'){const n=Object.values(L.wander?.by||{}).reduce((a,w)=>a+w.n,0);out.push('決まった案は調べ終わり、休まずに新しい組み合わせの案を探しています'+(n?'（いままでに'+n.toLocaleString('ja-JP')+'通り）':''))}}
  return out;
}
