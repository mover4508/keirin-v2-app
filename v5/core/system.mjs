import {verifiedPayoutAdd} from './houshiki.mjs';
// 競輪予想 Ver.7 のシステム本体（記録の形はVer.5と同じ keirin-v5）。ブラウザでもターマックスでも、同じこの部品が動く。
// 記録は「出来事（取り込み・予想・結果・採用）」を追記するだけ。各出来事は前の出来事のハッシュを含み、
// 1文字でも書き換えると検出できる（システムが出した値は、利用者も含め誰も手で変えられない）。
import {norm} from './text.mjs';
import {splitPages,readRace,officialResult,resultPages} from './paste.mjs';
import {readCard} from './card.mjs';
import {ridersFrom,oddsFrom,key as comboKey} from './text.mjs';
import {sourceText,SITE} from './kdreams.mjs';
import {katazuke,utsusu,shirushi,nagai,oboeru} from './shimau.mjs';
import {fromV4} from './import.mjs';
import {seisan,haraiText,haraiOk,houOf,carsOf,nameHou,nameKumi,ritu,predictionHouList,kongo,RIN} from './houshiki.mjs';
import {sorotta,KUBUN,imaNo,jikuOk,validNerai,validPointStudy,validSkip} from './hou.mjs';
import {riyu} from './riyu.mjs';
import {GENIN_SHURUI} from './genin.mjs';
import {reviewGate,MI_POLICY_ID} from './miokuri.mjs';
import {isHou,haraiAri,seiseki as houSeiseki,houLedger,houRules,houAims,kubunSkill,nagare,mitaUtsusu,SEN,pointCompare} from './hantei.mjs';
import {replay,predict,settled,timeOf,relTable,newBrain,copyBrain,learnOne,sortRaces,lossSteps} from './brain.mjs';
import {foldBrain,unfoldBrain} from './utsushi.mjs';
import {TANE,taneFor,againFor,plant,startHist} from './tane.mjs';
import {hashiriNew,datedRuns,runForm} from './kinsou.mjs';
import {ichiran,miSen} from './kumiai.mjs';
import {KIKIME,TAISEN} from './kikime.mjs';
// 画面に出す、材料の効き目。対戦の成績は、別に学んでいる（7.4.0）
const kikiOf=B=>{const K=B.kiki.summary(KIKIME),T=B.taiki?.n?B.taiki.summary([KIKIME[TAISEN]]):null;return T?{...K,use:Math.max(K.use,T.use),gain:K.gain+T.gain,top:[...T.top,...K.top.filter(x=>x.name!==KIKIME[TAISEN])].sort((a,b)=>Math.abs(b.z)-Math.abs(a.z)).slice(0,5)}:K};
import {VT_SETTINGS,YARDSTICK,CAL_BINS,poolFor,cutsOf,labelOf,vtSettle,LABELS,aucOf} from './anaband.mjs';
import {defaults,enginesOf,defaultsOf,sportOf,kotobaOf,withDefaults,engineName,context,runEngines} from './engines.mjs';
import {grid} from './meta.mjs';
import {nameOf} from './kuse.mjs';
import {policyDefaults,TYPES,bandOf,cumFor,withPolicyDefaults,OWN_ANA_MIN,ownCuts} from './policy.mjs';
import {sha256,canonical} from './sha256.mjs';
import {pairedLess,pText,poissonBinomLower,tooFewHits,tooFewSign,binomUpper} from './stats.mjs';
import {policyOutcome,wealthMax} from './explore.mjs';
import {loopParams,roundSteps,loopStatus,kuseView,measureModel,measureBuy,comparePolicies,isVersionPost,evalIds,widen,KIND,LOOP_DEFAULTS,tryModel} from './loop.mjs';
import {brief,RANK_NAME,K_NAMES} from './moves.mjs';
import {Yard,checkYard} from './yard.mjs';
import {raceLedger,pdca} from './pdca.mjs';
import {keirinRules,since} from './kimari.mjs';
import {ceiling,shapes,kinds,kindsP,causesOf,shapeOf,KEIRIN,keirinKinds,yen100} from './gaiin.mjs';
import {calProbs,ticketEV,simulate,bootstrapROI,drawdown,outlook} from './money.mjs';
import {payClass,KUBUN_RESULT,payCuts,classify,inScope,houMode} from './policy.mjs';

export const VERSION='7.13.0';
export const FORMAT='keirin-v5';
const GENESIS='0'.repeat(64);
const jst=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString().slice(0,16).replace('T',' ');
const hm=iso=>iso?jst(iso).slice(11):'—';
const pct=x=>(100*x).toFixed(1)+'%';
// 自動取得の出走表とオッズを、貼り付けと同じ形（readRace の結果と同じ項目）にする（6.9.0）
// 自動取得の結果を取りに行く間（締切の10分後から8分おきに12回＝約2時間）。この間は「結果表を貼る」を勧めない（6.12.2）
const AUTO_RESULT_MS=120*60e3;
// 並び（ライン）を選手の項目に入れる（出走表の読み取り readCard と同じ決め方：0＝単騎・1＝先頭・2＝番手…）
export function applyLines(race,groups){
  race.groups=groups.map(g=>g.map(Number));
  // 選手の一覧は作り直して差し替える（出来事の中身と同じものを指しているので、直接は書き換えない。6.20.0）
  race.riders=race.riders.map(r=>{const i=race.groups.findIndex(g=>g.includes(+r.n));if(i<0)return r;const g=race.groups[i];return {...r,team:i+1,line:i+1,lineSize:g.length,linePos:g.length===1?0:g.indexOf(+r.n)+1}});
  return race;
}
export const hasLines=r=>Array.isArray(r?.groups)&&r.groups.length>0;
// 後から補えるもの（6.15.0）：自動取得のレースで、並びと、結果の着順が抜けていないか
// その3人の組が、出走した選手でできているか
//  朝の予想だけのレース（7.0.0。選手の一覧を残していない）は、走る番号（ns。無ければ、その競技の番号の範囲）で確かめる（7.1.0。7.0.0は、いつも「合わない」になり、結果を「対象外」と書いてしまっていた）
const BAN={fune:6,auto:8,keiba:18,chihou:18};
export const hasCombo=(race,k)=>{const c=String(k).split('-').map(Number);return c.length===3&&new Set(c).size===3&&c.every(n=>race.asa&&!race.riders.length?race.ns?race.ns.includes(n):n>=1&&n<=(BAN[race.sport]||9):race.riders.some(r=>+r.n===n))};
export const lacksOf=r=>[...(!hasLines(r)?['並び']:[]),...((r?.result?.kind==='normal'||r?.result?.kind==='deadheat')&&!(r.result.finish?.length>=3)?['着順']:[]),
  // 締切後のオッズ（6.17.0）：自動取得のレースは、結果のページから3連複・3連単の確定オッズも残す
  ...(r?.fetched?.code&&r?.result?.kind==='normal'&&!shirushi(r.result,'closing')&&!r.frozen?.hou?['締切後のオッズ']:[]), // 7.2.0：方式を選ぶ予想では使わないので、集めない
  // その方式の払戻（7.0.0）：ワイドや2車複で買ったのに、結果にその払戻が無いとき
  ...(isHou(r?.frozen)&&(r.result?.kind==='normal'||r.result?.kind==='deadheat')&&!haraiAri(r.result,r.frozen.tickets)?['払戻']:[])];
// 締切後のオッズが、記録した払戻と合うか（合わなければ、まだ確定していないページなので使わない）
export const closingOK=(c,wins)=>!!c?.odds&&!!c.p&&wins.length>0&&wins.every(w=>{const o=c.odds[w.k];return o>=1&&Math.abs(o*100-w.pay)<=Math.max(20,w.pay*.02)});
// 自動取得した出走表の文章は、見出し（何日目か）と、ページの住所だけを残す（7.2.0。選手の項目は riders に全部入っているので、同じものを2つ持たない。1レース1,000文字ほど小さくなる）
const mijikaku=p=>{const L=String(p?.card||'').split('\n');return {card:[L[0],L.at(-1)].join('\n'),odds:''}},zenbun=p=>/車番\t選手名/.test(p?.card||'');
// 予想に使う、近走の2つの数と、番組の格
const formsOf=(card,active)=>new Map(active.filter(r=>r.past||r.sz).map(r=>[r.n,{...(r.past?runForm(datedRuns(r.past,card.date,card.venue)):{}),...(r.sz?{sz:r.sz}:{})}]));
export function fetchedBase(card,odds,ref,now){
  const active=card.riders.filter(r=>!r.scratched),gs=card.groups,lineOf=n=>gs?1+gs.findIndex(g=>g.includes(n)):'-';
  const rawRiders=active.map(r=>[r.n,r.name,r.score.toFixed(2),r.win,r.top2,r.top3,lineOf(r.n)].join(' ')).join('\n');
  const riders=ridersFrom(rawRiders),rawOdds=(odds?.odds||[]).map(o=>o.k+' '+o.odds).join('\n'),prices=rawOdds?oddsFrom(rawOdds,riders):[];
  return {id:[card.date,card.venue,card.round].join('|'),venue:card.venue,date:card.date,round:card.round,grade:card.grade,div:card.div,riders,rawRiders,odds:prices,rawOdds,...(card.shumoku?{shumoku:card.shumoku}:{}),
    scratched:card.scratched||[],at:now,close:card.close,weather:'不明',wind:null,sourcePages:sourceText(card,odds,ref?.url)};
}
// 照らし合わせ（6.9.1）：同じレースの、前の取り込みと今の取り込みの出走表の値の違い（選手名・競走得点・率・級班・脚質・ギヤ）
function crossCheck(old,base,byN,by){
  const diffs=[],near=(a,b,t)=>a==null||b==null?a===b:Math.abs(+a-+b)<=t;
  const olds=new Map(old.riders.map(r=>[r.n,r]));
  for(const r of base.riders){const o=olds.get(r.n),x={...(byN.get(r.n)||{}),...r};
    if(!o){diffs.push(r.n+'番車：前の取り込みに無い');continue}
    const nm=(a,b)=>{a=String(a||'').replace(/\s/g,'');b=String(b||'').replace(/\s/g,'');const [s,l]=a.length<b.length?[a,b]:[b,a];return a===b||(s.length>=4&&l.startsWith(s))};
    if(!nm(o.name,x.name))diffs.push(r.n+'番車の選手名 '+o.name+'／'+x.name);
    for(const [k,t,lab] of [['score',.02,'競走得点'],['win',1.5,'勝率'],['top2',1.5,'2連対率'],['top3',1.5,'3連対率'],['gear',.011,'ギヤ']])if(!near(o[k],x[k],t))diffs.push(r.n+'番車の'+lab+' '+o[k]+'／'+x[k]);
    for(const [k,lab] of [['cls','級班'],['style','脚質']])if(o[k]&&x[k]&&o[k]!==x[k])diffs.push(r.n+'番車の'+lab+' '+o[k]+'／'+x[k]);
  }
  for(const n of olds.keys())if(!base.riders.some(r=>r.n===n))diffs.push(n+'番車：今の取り込みに無い（欠車？）');
  // 並び（6.15.0）：提供元が違うと予想も違うことがあるので、読み取りの一致・不一致には数えず、別に残す
  const ln=g=>Array.isArray(g)&&g.length?g.map(x=>x.join('-')).sort().join('/'):null,a=ln(old.groups),b=ln(base.lines);
  return {by,at:base.at,same:!diffs.length,diffs:diffs.slice(0,12),lines:a&&b?(a===b?'同じ':'違う（'+a+'｜'+b+'）'):'比べられない'};
}
// ほかの方式の払戻（7.0.0）：貼り付けた結果は、もとの文字（raw）に全方式の払戻が書いてあるので、そこから拾う。記録そのものは書き換えない
const tasuPays=x=>{if(x.pays||!/2車単/.test(x.raw||'')||x.kind!=='normal')return {...x};const O=(x.finish||[]).filter(f=>/^[123]$/.test(String(f.rank))).sort((a,b)=>a.rank-b.rank).map(f=>+f.n),p=haraiText(x.raw);return p.length&&O.length===3&&haraiOk(p,O)?{...x,pays:p}:{...x}};
export const label=r=>r.date.slice(5).replace('-','/')+' '+r.venue+' '+r.round+'R';
// 的中した組と払戻（同着なら2組以上）。収支はこれで数える。学習（予想の確かさ）は同着を使わない。
export const winsOf=res=>res?.kind==='normal'?[{k:res.k,pay:res.pay}]:res?.kind==='deadheat'?res.wins:[];
export const paid=r=>r.result?.kind==='normal'||r.result?.kind==='deadheat';
//  refund（6.53.0、競艇）：フライング・出遅れ・欠場の艇。その艇が入った組は、買ったお金がそのまま戻る（当たりには数えない）
//  7.0.0：全部の方式を照合する（houshiki.mjs の seisan）
export const payOf=(res,tickets)=>seisan(res,tickets);

// 結果が出たら、数える予想を決める：公式締切より前に貼った予想のうち最後のもの。締切後の貼り直しは数えない（記録には残す）。
function activate(r){
  const close=Date.parse(r.result?.officialClose||'');if(!r.versions?.length||!Number.isFinite(close)||Date.parse(r.at)<close)return;
  const all=[...r.versions,utsusu(utsusu(r,'versions'),'result')],i=all.findLastIndex(v=>Date.parse(v.at)<close);
  if(i<0)return;
  const {result}=r,keep=all.slice(0,i),late=all.slice(i+1);
  for(const k of Object.keys(r))delete r[k];
  Object.assign(r,all[i],{result,versions:keep,lateVersions:late.map(v=>v.at)});
}
export {LOOP_DEFAULTS,loopParams};
export function emptyState(now=new Date().toISOString(),sport=null){
  return {format:FORMAT,...(sport?{sport}:{}),version:VERSION,created:now,events:[],drafts:{},loop:{rounds:0,log:[],counts:{},trials:[],tests:0}};
}
// 一覧と集計の作り置きに入れない、くわしい中身（7.2.0）。画面で押したときに、そのつど作る（detail）
const karui=({riders,hantei,ooda,top,lead,why,vt,rel,bounds,weather,next,...v})=>v;
// 学習に使う中身の目印（6.18.0）：どれかが別のものに替わったら、そのレースから後ろを作り直す
const sigOf=r=>[r,shirushi(r,'riders'),shirushi(r,'odds'),shirushi(r,'sourcePages'),r.weather,r.groups,r.scratched,r.frozen,shirushi(r,'tan'),r.at,r.close,r.result,r.result?.k,r.result?.pay,r.result?.finish,r.result?.observedWeather,r.result?.officialClose,shirushi(r.result,'closing'),r.result?.pays];
// 途中の状態の写しを取る場所：後ろほど細かく（20・100・500・2500…レースごとの、いちばん後ろの2か所ずつ）
export const stepsFor=n=>{const out=new Set();for(let s=20;s<=n;s*=5){const k=Math.floor(n/s)*s;for(const x of [k,k-s])if(x>0)out.add(x)}return out};
export const hashOf=ev=>sha256(ev.prev+canonical({seq:ev.seq,at:ev.at,type:ev.type,data:ev.data}));

// 6.50.0より前に学習が決めた値：物差し（全部のレースと比べる）と2点目の条件が、前の初めの値のままなら、新しい初めの値にそろえる。学習が自分で変えた値は、そのまま使う
//  6.64.0：使い始めた案（adopt）には、そのときの買い方の値が全部入っている。あとの版で変数が増えたときは、足りない分を、その競技の初めの値で補う（前は、全競技に共通の値になり、
//   競艇の新しい働きが、案を1つ使い始めたスマホでは効かなかった）。hajime：版の初めの買い方に戻した記録。これからも、版の初めの値に従う
const newer650=v=>v&&!('ownEdge' in v)?{...v,...(v.typeWin?{}:{typeWin:policyDefaults.typeWin}),...(v.ownAdd===.055?{ownAdd:policyDefaults.ownAdd}:{})}:v;
// 7.3.0：前の方式（3連複）のころに使い始めた値には、3連複のための線・下限・重みが入っている。3連単には使わず、いまの初めの値から始める（houRin＝どの方式のための値か）。学びの控えめさなど、ほかの値は、そのまま使う
// 7.8.0：見送りの線は作り直したので、前の線（miTen の無い値）は使わず、いまの初めの値から始める。ほかの値は、そのまま
const hou730=v=>{if(!v)return v;if(v.houRin===RIN){if('tenNashi' in v)return v;const {miMin,miTen,houMin,ptsCap,...w}=v;void miMin;void miTen;void houMin;void ptsCap;return w}const {houMin,honYen,honMax,miMin,wakuMin,obi,modoB,jikuN,houA,houGoal,ptsCap,...w}=v;void houMin;void honYen;void honMax;void miMin;void wakuMin;void obi;void modoB;void jikuN;void houA;void houGoal;void ptsCap;return w};
// 版の更新で変えた既定（後検証に登録する）
//  both：競輪・オート・競艇・競馬に入る変更。sport：その競技だけの変更（6.63.0）。どちらも無いものは、競輪だけ
const DEFAULT_CHANGES=[{id:'6.63.0',sport:'fune',key:'addBack',prev:0,short:'2点目からの条件：うまみ（来る見込み×払戻の見込み）が、100円あたり75円以上の組だけを足す',
  change:'2点目からの条件の既定の変更（Ver.6.63.0、競艇）：条件なし→うまみが100円あたり75円以上。過去36日の5,625レースで、うまみの大きい穴ほど本当の戻りも大きかった（差÷ばらつき4.8）。買うレースも、うまみの大きい順に選ぶ（こちらは、毎週の腕試しで比べる）'},
  {id:'6.50.0',key:'ownEdge',prev:0,short:'買う組：みんなが選びすぎる組を外す',
  change:'買う組の選び方の既定の変更（Ver.6.50.0）：出走表から「みんなの選び方」を先読みし、来る見込みがその0.8倍に届かない組を外す（練習は終わったレースのオッズだけ。利用者の了承）。166レースの再現で、当たりは44回のまま、実際の戻り99→111円、運を除いた見込み82.3→82.7円'},
  {id:'6.50.0-物差し',both:true,key:'typeWin',prev:0,short:'荒れの見分け：昔の全部のレースとではなく、直近100レースと比べる',
  change:'荒れの見分けの既定の変更（Ver.6.50.0）：全部→直近100レースと比べる。予想が正確になるほど昔の物差しとずれ、上位3分の1のはずが14％しか選べていなかった。再現で、買うレース92→166、当たり26→41回'},
  {id:'6.50.0-点数',both:true,key:'ownAdd',prev:.055,short:'2点目からの条件：来る見込み5.5％以上 → 4.5％以上',
  change:'2点目からの条件の既定の変更（Ver.6.50.0）：5.5％→4.5％（利用者の指示「的中という結果に対して貪欲に」）。再現で、当たり40→44回'},
  {id:'6.50.0-安い組',both:true,key:'ownPay',prev:700,short:'買う組：来ても安くなりそうな組も、外さない',
  change:'買う組の選び方の既定の変更（Ver.6.50.0）：払戻の見込みが約700円より安い組を外すのをやめる（利用者の指示「的中という結果に対して貪欲に」）。オートの54レースの再現で、当たり3→5回'},
  {id:'6.47.0',both:true,key:'ownPay',prev:0,short:'買う組：来ても安くなりそうな組（約700円より安い）を外す',
  change:'買う組の選び方の既定の変更（Ver.6.47.0）：予想では穴でも、過去の結果の払戻から見て約700円より安くなりそうな組を外す（利用者の指示「すべて採用」）。競輪の95レースの再現で、900円より安い当たり10→6・当たり24→20・運を除いた見込み77.1→76.9円'},
  {id:'6.40.0',key:'aimNao',prev:false,short:'買うレースの選び方：見込みの甘さを、結果から学んで直す',
  change:'見込みの直しの既定の変更（Ver.6.40.0）：買う時の見込みの甘さ（票が少ないレースほど甘い）を、締切後のオッズから学んで直してから、買うレースを選ぶ'},
  {id:'6.36.0',key:'typeBasis',prev:'荒れの見込み',short:'買うレースの選び方：荒れそうか → 荒れそうで、穴の見込みも良いか',
  change:'区分の決め方の既定の変更（Ver.6.36.0）：荒れの見込みだけ→穴の狙いやすさ（買う組の見込み×来る見込み。荒れそうにない下2割のレースは外す）'},
  {id:'6.35.0',key:'valueMix',prev:0,short:'穴の組の並べ方：来やすさだけ → 来やすさと割安さの両方',
  change:'穴の組の並べ方の既定の変更（Ver.6.35.0）：来やすさだけの順→来やすさと割安さを混ぜた順（割安さを見る割合70％）。荒れの44Rの記録で、見込みの回収率 78.8％→80.9％、当たりの見込みは13.2％のまま（点数の条件の変更と合わせて）'},
  {id:'6.35.0-点数',key:'addMin',prev:.05,short:'2点目からの条件：来る見込み5％以上 → 4.5％以上',
  change:'2点目からの条件の既定の変更（Ver.6.35.0）：来る見込みが5％以上→4.5％以上の穴を足す（割安さを混ぜても、当たりが減らないように）'},
  {id:'6.25.0',key:'addMin',prev:0,short:'1レースの点数：いつも上限まで → 来やすい穴の数で1〜3点',
  change:'2点目からの条件の既定の変更（Ver.6.25.0）：条件なし（いつも上限まで）→来る見込みが5％以上の穴だけを足す。利用者の指示「いつも2点予想はおかしい」'},
  {id:'6.24.0',key:'anaQ',prev:2/3,short:'穴とみなす境目：約14倍 → 約10倍',
  change:'穴とみなす境目の既定の変更（Ver.6.24.0）：過去の払戻の下から67％（約14倍）→55％（約10倍）。利用者の指示「買ったレースを的中するように」「今までのデータを活かして」。荒れの151Rの再現で、並べ方・点数の変更と合わせて的中7→27'},
  {id:'6.24.0-並べ方',key:'rankBasis',prev:'割安',short:'穴の組の並べ方：割安な順 → 来やすい順',
  change:'穴の組の並べ方の既定の変更（Ver.6.24.0）：100円あたりの見込みが高い順→来やすい順（当たりを増やす。見込みはほとんど変わらない）'},
  {id:'6.24.0-点数',key:'ptsCap',prev:2,short:'1レースの点数の上限：2点 → 3点',
  change:'点数の上限の既定の変更（Ver.6.24.0）：2点→3点（当たりを増やす。穴の組なら、3点買っても当たれば必ず投資を上回る）'},
  {id:'6.23.0',key:'typeSpread',prev:0,short:'荒れる見込みに、オッズが締切までに動く幅と、3連単のオッズを入れた',
  change:'区分の見込みの出し方の既定の変更（Ver.6.23.0）：オッズが締切までに動く幅を入れ、3連単のオッズも使う（前は、境目のすぐ上かすぐ下かだけで「見込み0％」と言い切ることがあった。464Rの再現で、結果の荒れ具合の外れ 1.198→0.983）'},
  {id:'6.17.0',key:'rankBasis',prev:'予想',short:'穴の組の選び方：来やすい順 → 100円あたりの見込みが高い順',
  change:'帯の中の選び方の既定の変更（Ver.6.17.0）：3連単のオッズと見比べて、締切での見込みが高い順に買う（前は3連複で来やすい順。本物の締切5分前のオッズ12レースで、見込みの回収率 約69%→約80%。6.21.0で計算し直した値）'},
  {id:'6.13.0',key:'pickMode',prev:'来やすい順',
  change:'買い目の選び方の既定の変更（Ver.6.13.0）：荒れのレースは中穴（標準の配当）の組から来やすい順に買う（利用者の指示「回収率を最重視」。記録107Rの再現で、来やすい順3点 回収率94%→中穴3点 99%）'},
  {id:'6.13.0-点数',key:'ptsCap',prev:3,short:'1レースの点数の上限：3点 → 2点',
  change:'点数の上限の既定の変更（Ver.6.13.0）：3点→2点（利用者の指示「回収率を最重視」。記録107Rの再現で、中穴3点 回収率99%→2点 109%）'},
  {id:'6.10.0',key:'typeBasis',prev:'1番人気の配当',short:'「荒れ」の見分け方：1番人気の配当 → 荒れる見込み',
  change:'区分の決め方の既定の変更（Ver.6.10.0）：結果が荒れ寄り（払戻がそれまでの上位3分の1）になる確率（荒れの見込み）を、同じ車立ての過去レースで3等分して決める（利用者の指示「確実性を完璧に」。記録の再現で、荒れの区分で買ったレースの的中33→38・回収率75%→88%、本当に荒れた割合は39%のまま）'},
  {id:'6.6.0',key:'buyBand',prev:{堅め:'堅め',標準:'標準',荒れ:'荒れ'},
  change:'買い方の既定の変更（Ver.6.6.0）：区分より1段人気寄りの帯から買う（標準の区分は「堅め」、荒れの区分は「標準」の帯。記録239Rの再現で回収率62%→89%）'},
  {id:'6.8.3',key:'gamiQ',prev:.05,short:'取りガミ防止で見込む、オッズの下がり：下から5％ → 25％',
  change:'取りガミ防止の見込み幅の既定の変更（Ver.6.8.3）：オッズの下がりを下から5％→25％で見込む（3点を落としにくく。記録94Rで的中25→32）'},
  {id:'6.8.2',key:'pickMode',prev:'帯',
  change:'買い目の選び方の既定の変更（Ver.6.8.2）：荒れのレースは帯を問わず「来やすい順に3点」（利用者の指示：的中優先。記録94Rで的中28→32）'},
  {id:'6.7.0',key:'typeBasis',prev:'混戦度',
  change:'区分の決め方の既定の変更（Ver.6.7.0）：1番人気の配当（いちばん低いオッズ×100円）を、同じ車立ての過去レースで3等分して決める（区分・配当・オッズを「円」でつなぐ。利用者の指示）'}];
// 6.21.0で変えた、予想の初めの値の、前の値（後検証で比べる。組の形の項目は両方に入れ、混ぜ方の変更だけを見る）
const MODEL_CHANGE={id:'6.21.0',short:'36エンジンの重みを、これまでの結果全体に合うようにまとめて学ぶ',prev:{use:[7,8,9,10,11,12,13,14,15,16,17,18,21,22,23,24,25,26,27,28,30,31,32,33,34,35,36],meta:{eta:[.01,.03,.1,.3],sharp:[.8,1,1.25],scope:['全体','車立','グレード','種別','日目'],stack:[]},stat:{lams:[10,30,100]}},
  change:'予想の混ぜ方の既定の変更（Ver.6.21.0）：36エンジンの重みを、少しずつ直すのに加えて、それまでの結果全体に合うようにまとめて学ぶ（454Rの再現で、外れ具合は少し小さい。偶然と区別できない差なので、新しい結果で確かめる）'};
const verGE=(a,b)=>{const p=String(a||'0').split('.').map(Number),q=String(b).split('.').map(Number);for(let i=0;i<3;i++){if((p[i]||0)!==(q[i]||0))return (p[i]||0)>(q[i]||0)}return true};
// 予想の点数（6.22.0）：でたらめに選んだとき＝0点、買う時のオッズどおりに選んだとき＝100点。来た組に付けていた確率の「外れ具合」を、この2つの間のどこにいるかで言いかえたもの。
//  all：全部のレース、by：古い順に100レースごと（最後の半端は50レースから出す）、sd：100レースの点数が、運だけで動く幅のまん中
export function pointsOf(L,size=100){
  const at=a=>{const g=a.reduce((t,x)=>t+x.u-x.k,0);if(!(g>0))return null;const v=a.reduce((t,x)=>t+x.u-x.m,0)/g;return {v:100*v,sd:100*Math.sqrt(a.reduce((t,x)=>t+((x.u-x.m)-v*(x.u-x.k))**2,0))/g}};
  if(L.length<30)return null;const by=[];for(let i=0;i<L.length;i+=size){const a=L.slice(i,i+size),x=a.length>=size/2&&at(a);if(x)by.push({from:i+1,to:i+a.length,v:x.v,sd:x.sd})}
  const A=at(L),sd=by.map(x=>x.sd).sort((x,y)=>x-y);return A&&{n:L.length,all:A.v,by,sd:sd.length?sd[sd.length>>1]:null};
}
const yenOf=x=>Math.round(x).toLocaleString('ja-JP')+'円';
// 穴か大穴か（6.23.0）：払戻の見込み（円）が、同じ組（男子7車など）の過去の払戻の上位5％に入るなら大穴
// 6.25.0：大穴の境目は、買い目の決め方と同じもの（bigQ）。前の版の予想には無いので、そのときの物差し（上位5％）で言う
const anaOf=(pay,vt,big)=>(big??vt?.yard?.o)!=null&&pay>=(big??vt.yard.o)?'大穴':'穴';
const freeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);for(const v of Object.values(o))freeze(v)}return o};
const nameOfSport=s=>({auto:'オートレース',fune:'競艇',keiba:'中央競馬',chihou:'地方競馬'})[s]||'競輪';
// 方式で買うときの物差し（7.0.0）：買った組の、実際の払戻。オッズから出す見込み（yard.mjs）は3連複にしか無いので、方式どうしの比べには使えない
export class HouYard{
  constructor(sys){this.sys=sys;this.by=new Map();this.comb={summary:()=>({})}}
  get real(){return false}
  add(r){this.by.set(r.id,r.result)}
  has(id){return this.by.has(id)}
  value(id,tickets){const x=seisan(this.by.get(id),tickets.map(k=>({k})));return {ev:x.back,p:x.hit?1:0}}
  zoneEV(){return null}
  // この組たちの払戻が、運でどれだけ動くか（円の2乗）：当たる見込み p で y 円戻る組なら、p×y²
  spread(id,tickets){const L=this.sys.brain.derived.get(id)?.lite?.hou;if(!L)return 0;let v=0;const M=L.nerai?ichiran(L.nerai):null;for(const k of tickets){const T=M||L.list.find(x=>x.h===houOf(k)),i=T?T.k.indexOf(k):-1;v+=i<0?100*(100*ritu(houOf(k),this.sys.sport))**2:T.p[i]*T.y[i]**2}return v}
}
// 画面の一覧に送る、うすい形（7.0.0）：どのレースも予想するので、1行に要る分だけにする。くわしい中身は、押したときに1レースずつ取りに行く（detail）
const usui=v=>v.hou?{id:v.id,label:v.label,date:v.date,venue:v.venue,round:v.round,source:v.source,status:v.status,reason:v.reason,type:v.type,...(v.resultClass?{resultClass:v.resultClass}:{}),hou:v.hou,name:v.name,...(v.yomi?{yomi:v.yomi}:{}),stars:v.stars,P:v.P,E:v.E,...(v.hou==='X'&&v.G>0?{G:v.G,goal:v.goal??null}:{}),n:v.field,tickets:v.tickets,...(v.nerai?{nerai:v.nerai}:{}),...(v.miokuri?{miokuri:v.miokuri}:{}),...(v.reviewGate?{reviewGate:v.reviewGate}:{}),...(v.legacyForecast?{legacyForecast:true}:{}),...(v.status==='結果待ち'&&v.kubun?{kubun:{P:v.kubun.P}}:{}),close:v.close,closeBasis:v.closeBasis,at:v.at,stake:v.stake,back:v.back,before:v.before,fetched:v.fetched,...(v.asa?{asa:true}:{}),...(v.repaste?{repaste:v.repaste}:{}),result:v.result,...(v.resultClass?{resultClass:v.resultClass,kubunHit:v.kubunHit}:{})}
  :{id:v.id,label:v.label,date:v.date,venue:v.venue,round:v.round,source:v.source,status:v.status,type:v.type,close:v.close,at:v.at,stake:v.stake,back:v.back,mae:true,...(v.past?{past:true}:{}),tickets:v.tickets.map(t=>({k:t.k})),result:v.result};
const KINSOU='近走（番組の格）',SHURUI=new Map(); // 種類の名前の並び（どのレースも同じものを使う）
export class System{
  // 競技（6.45.0）：競輪は null。オートレースは auto/hontai.mjs の AutoSystem が 'auto' にする。予想の部品は、この印で選ばれる（engines.mjs の SPORTS）
  get sport(){return null}
  get engines(){return enginesOf(this)}
  get rate(){return sportOf(this)?.rate??.75}
  // 採点に使う物差し：競輪は締切後のオッズから出す見込み（yard.mjs）。ended：物差しで測れるレースか、endSeq：いつ測れるようになったか
  //  7.0.0：方式を選ぶときは、どの競技も、実際の払戻で測る（HouYard）。測れるのは、いろいろな方式の払戻が結果に書いてあるレース
  get hou(){return houMode(this.pol)}
  newYard(){return this.hou?new HouYard(this):new Yard()}
  ended(r){return this.hou?settled(r)&&r.result.pays?.length>=3:!!r.result?.closing}
  endSeq(id){return this.hou?this.resultSeq.get(id)||0:this.closingSeq.get(id)||0}
  kindsOf(r){return keirinKinds(r)}
  // 記録に残さない項目を外す（競輪は全部残す）
  trim(f){return f}
  get KINDS(){return KEIRIN}
  get ver(){return VERSION}
  constructor(state,{now=()=>new Date().toISOString(),weather=async()=>null,stash=null}={}){
    if(state?.format!==FORMAT||(state.sport||null)!==this.sport)throw Error('この記録は、'+nameOfSport(this.sport)+'のものではありません。');
    state.loop??={rounds:0,log:[],counts:{},trials:[],tests:0};state.drafts??={};
    this.state=state;this.now=now;this.weather=weather;
    this.integrity=this.verify();
    this.materialize();if(stash)try{this.wake(stash)}catch{this._steps=null}this.rebuild();this.defaultChanges();
  }
  // 学びの写し（6.23.0、utsushi.mjs）：起動を速くするため、途中まで学んだ状態を取り出す（stash）・使う（wake）。
  //  stash：直近36時間より前のレースまでの、いちばん新しい途中の状態（結果や並びの補いが、もう入らない所まで）。digest：レースの中身の指紋の作り方（サーバーは速い部品を渡す）
  stash(digest=sha256,age=36*36e5){
    const S=this._steps,list=this.manabu(),old=Date.parse(this.now())-age;let n=0;for(const k of S?.at.keys()||[])if(k>n&&k<=list.length&&timeOf(list[k-1])<old)n=k;
    return n?{key:this.stashKey(),n,sum:()=>digest(list.slice(0,n).map((r,i)=>this.yubi(r,S.sigs[i],digest)).join()),brain:()=>foldBrain(S.at.get(n))}:null;
  }
  // 1レースの中身の指紋（7.2.0）：中身が変わっていなければ、前に作ったものを使う（30分ごとに、全部のレースを文字に直さない。前は、全部をつないだ長い文字を1つ作っていた）
  yubi(r,g,digest){const M=this._yubi||(this._yubi=new WeakMap()),c=g&&M.get(g);if(c&&g[0]===r&&c.f===r.filled)return c.h;const h=digest(JSON.stringify(r));if(g&&g[0]===r)M.set(g,{h,f:r.filled});return h}
  stashKey(){return VERSION+this.stepKey()}
  // 途中の状態を使い回してよいかの印：予想の値・買い方の値・はじめの学び（使っている人だけ）
  stepKey(list=this.manabu()){const T=taneFor(this.taneEv,this.sport,list),A=againFor(this.againEv,this.sport);return canonical(this.cfg)+canonical(this.pol)+(T?T.id:'')+(A?'>'+A.id:'')}
  // 記録が空か（はじめの学びの印だけなら、空）。空のうちは控えを作らない・送らない（入れ直した直後に、良い控えを上書きしない）
  get blank(){return !this.state.events.some(e=>e.type!=='tane')}
  // はじめの学び（6.52.0、tane.mjs）：記録がまだ何も無いときだけ、最初の出来事として残す。使えたら true
  begin(id){const T=TANE.get(id);if(!T||this.state.events.length||(T.sport||null)!==this.sport)return false;this.append('tane',{id,sum:T.sum,races:T.races});this.rebuild();return true}
  // 学び直し（6.56.0、競艇・中央競馬）：買わなかったレースもふくめて全部で学んだ、新しい数値に切り替える。
  //  その日までのレースの分析（derived）は、前のまま残す。そこから先のレースは、新しい数値だけから始める（その日までのレースは、もう入っているので、2回は学ばない）。
  //  買い目と結果の記録（frozen・result）は、1つも変わらない
  again(id){const T=TANE.get(id);if(!T||(T.sport||null)!==this.sport||!T.until||this.againEv?.id===id)return false;this.append('tane',{id,sum:T.sum,races:T.races,until:T.until,again:true});this.rebuild();return true}
  wake({key,n,sum,brain,digest=sha256}){
    const list=this.manabu();if(key!==this.stashKey()||!(n>0)||n>list.length||digest(list.slice(0,n).map(r=>digest(JSON.stringify(r))).join())!==sum)return false;
    this._steps={key:this.stepKey(list),sigs:list.slice(0,n).map(sigOf),at:new Map([[n,unfoldBrain(brain)]])};this.woke=n;return true;
  }
  // 区分→人気帯の並行記録（検証用・6.8.0）の集計。購入候補とは別。
  //  再現：記録全体を、各レースより前の結果だけで作り直した試算。実際：予想の時に固定した並行記録（6.8.0から）
  vtSummary(){
    const B=this.brain,keys=[...B.vt.keys.keys()].sort();
    // 結果の物差し（固定）：組ごとの今の境界（円）と、各レースの時点の物差しで分けた実際の割合
    const lab=new Map();for(const [id,d] of B.derived)if(d.vtRes)lab.set(id,{key:d.vt.key,label:d.vtRes.label});
    const yard=keys.map(key=>{const p=poolFor(B.vt.hist,key,B.vt.keys.get(key)),c=p?cutsOf(p.pays,YARDSTICK):null,ls=[...lab.values()].filter(x=>x.key===key);
      return {key,n:B.vt.hist.of(key).length,basis:p?.basis||null,cuts:c&&{k:Math.round(c.k),a:Math.round(c.a),o:Math.round(c.o)},share:LABELS.map(l=>ls.filter(x=>x.label===l).length),labeled:ls.length}});
    // 荒れ見込みの確かさ（較正後の見込みの幅ごと）
    const rows=[...B.derived.values()].filter(d=>d.vtRes&&d.vt?.state==='判定');
    const cal=CAL_BINS.slice(0,-1).map((lo,i)=>{const r=rows.filter(d=>d.vt.are>=lo&&d.vt.are<CAL_BINS[i+1]);return {lo,hi:CAL_BINS[i+1],n:r.length,pred:r.length?r.reduce((a,d)=>a+d.vt.are,0)/r.length:null,real:r.length?r.filter(d=>d.vtRes.are).length/r.length:null}});
    const base=rows.length?rows.filter(d=>d.vtRes.are).length/rows.length:null,brier=a=>rows.reduce((s,d)=>s+(a(d)-(d.vtRes.are?1:0))**2,0)/Math.max(1,rows.length);
    // 設定ごと・帯ごと：候補を出したレースの割合・点数・的中・払戻・回収率。現行の買い目（同じレース）も並べる
    const agg=(list)=>VT_SETTINGS.map((s,si)=>{const byBand={};let races=0,cand=0;
      for(const x of list){races++;const S=x.sets[si];if(S.tickets.length)cand++;
        for(const t of S.tickets){const b=byBand[t.band]||(byBand[t.band]={pts:0,hit:0,back:0,races:new Set()});b.pts++;b.races.add(x.id);if(t.k===x.k){b.hit++;b.back+=x.pay}}}
      return {name:s.name,are:s.are,oana:s.oana,races,cand,bands:Object.fromEntries(['上位','中位','穴','大穴'].filter(b=>byBand[b]).map(b=>[b,{pts:byBand[b].pts,races:byBand[b].races.size,hit:byBand[b].hit,back:byBand[b].back,roi:byBand[b].back/(100*byBand[b].pts),hold:byBand[b].races.size<30}]))}});
    const rec=[...this.races.values()].filter(r=>r.result?.kind==='normal').map(r=>{const d=B.derived.get(r.id);return d?.vt?.state==='判定'?{id:r.id,k:r.result.k,pay:+r.result.pay,type:d.vt.type,sets:d.vt.sets,cur:d.decision}:null}).filter(Boolean);
    const live=[...this.races.values()].filter(r=>r.result?.kind==='normal'&&r.frozen?.vt?.state==='判定').map(r=>({id:r.id,k:r.result.k,pay:+r.result.pay,type:r.frozen.vt.type,sets:r.frozen.vt.sets,cur:r.frozen}));
    const byType=list=>Object.fromEntries(['堅め','標準','荒れ'].map(t=>{const l=list.filter(x=>x.type===t),st=l.reduce((a,x)=>a+(x.cur?.tickets?.length||0)*100,0),bk=l.reduce((a,x)=>a+((x.cur?.tickets||[]).some(k=>k.k===x.k)?x.pay:0),0);
      return [t,{n:l.length,sets:agg(l),current:{stake:st,back:bk,hit:l.filter(x=>(x.cur?.tickets||[]).some(k=>k.k===x.k)).length,roi:st?bk/st:null}}]}));
    const auc={cal:aucOf(rows.map(d=>({p:d.vt.are,y:d.vtRes.are}))),raw:aucOf(rows.map(d=>({p:d.vt.raw,y:d.vtRes.are})))};
    return {yard,settings:VT_SETTINGS,cal,base,auc,brier:{model:brier(d=>d.vt.are),base:brier(()=>base??0)},recalc:byType(rec),live:byType(live),liveN:live.length};
  }
  // 版ごとの成績（6.7.1）：実際の予想を、予想した版（6.6・6.7など）ごとに。買い方や区分を変えた効果を実際のお金で見る
  byVersion(){
    const g=new Map();
    for(const r of this.races.values()){const f=r.frozen;if(!f||r.source==='v4'||!paid(r)||!f.tickets?.length||this.hou&&!this.sport&&!imaNo(f))continue;
      const ver=(f.version||'').split('.').slice(0,2).join('.')||'—',{hit,back}=payOf(r.result,f.tickets),x=g.get(ver)||{ver,n:0,hit:0,stake:0,back:0};
      x.n++;x.hit+=hit?1:0;x.stake+=100*f.tickets.length;x.back+=back;g.set(ver,x)}
    const num=v=>v.split('.').map(Number);
    return [...g.values()].sort((a,b)=>{const p=num(a.ver),q=num(b.ver);return (q[0]-p[0])||(q[1]-p[1])});
  }
  // 穴と大穴（6.23.0。利用者の指示「穴、大穴専用なので、堅め、標準の情報の表示は要らない」で、買う帯の見比べ（穴・中穴・本命）と入れ替えた）：
  //  今の買い方を、これまでの荒れのレースに当てはめて選んだ組を、穴と大穴に分けて見る（各レースより前の記録だけで選ぶ）。見込みは、締切後のオッズから出した、当たり外れの運を除いた値（yard.mjs）
  // オッズとの勝負（6.49.0）：来た組を、予想とオッズ（締切後）のどちらが高く見ていたか。100レースごとの勝ち数。採点にだけ使い、予想や買い目には使わない
  shobu(size=100){
    const L=this.brain.loss.filter(x=>x.market!=null&&Number.isFinite(x.model)&&Number.isFinite(x.market)),W=[];if(L.length<20)return null;
    for(let i=L.length;i>0&&W.length<8;i-=size){const a=L.slice(Math.max(0,i-size),i);if(W.length&&a.length<size/2)break;W.unshift({n:a.length,win:a.filter(x=>x.model<x.market).length,gap:a.reduce((p,x)=>p+x.market-x.model,0)/a.length,from:a[0].id.slice(0,10),to:a.at(-1).id.slice(0,10)})}
    return {n:L.length,size,sets:W};
  }
  anaCompare(){
    if(this.hou)return null;const key=this.gen+'|'+this.closed.length;if(this._ana?.key===key)return this._ana.v;
    const o=this.outcome(this.pol),D=this.brain.derived,Y=this.yard,row=name=>({name,pts:0,hit:0,stake:0,back:0,exp:{pts:0,ev:0}}),T={穴:row('穴'),大穴:row('大穴')},hope={n:0,p:0};let races=0;
    for(const [id,x] of o){if(!x.stake)continue;races++;const d=D.get(id),L=d.lite;if(Y.real&&Y.has(id)){hope.n++;hope.p+=Y.value(id,x.tk.split(' ')).p}
      for(const k of x.tk.split(' ')){const i=L.keys.indexOf(k),t=T[anaOf(100*(L.oc?L.oc[i]:L.odds[i]*(L.dmed||1)),d.vt,d.big)];t.pts++;t.stake+=100;if(k===L.result.k){t.hit++;t.back+=+L.result.pay}if(Y.real&&Y.has(id)){t.exp.pts++;t.exp.ev+=Y.value(id,[k]).ev}}}
    const v={races,rows:[T.穴,T.大穴],hope:hope.n?{n:hope.n,p:hope.p/hope.n}:null};this._ana={key,v};return v;
  }
  // 決まりの点検（6.34.0、kimari.mjs）。ahead：今の版で全部のレースを決め直したときの点検（新しい版の試しに使う）。無ければ、実際に出した予想の点検
  kimari(ahead=false){
    const key=this.state.events.length+'|'+this.gen+'|'+ahead;if(this._rule?.key===key)return this._rule.v;if(this.hou){const v=this.kimariHou(ahead);this._rule={key,v};return v}
    const rows=[],D=this.brain.derived,cap=this.pol.ptsCap??3;
    if(ahead)for(const [id,x] of this.outcome(this.pol)){const d=D.get(id),L=d?.lite,r=this.races.get(id);if(!L)continue;const T=x.stake?x.tk.split(' '):[];
      rows.push({label:label(r),date:r.date,are:d.type==='荒れ',pays:T.map(k=>{const i=L.keys.indexOf(k);return 100*(L.oc?L.oc[i]:L.odds[i]*(L.dmed||1))}),ana:L.ana,cap,stake:x.stake})}
    else for(const r of this.races.values()){const f=r.frozen;if(r.source!=='v5'||!f||!since(f.version))continue;const c=this.closeOf(r);
      rows.push({label:label(r),date:r.date,are:f.type==='荒れ',pays:f.tickets.map(t=>100*(t.oc??t.odds*(f.dmed??1))),ana:f.ana,cap:Math.max(3,f.pts?.[1]??3),stake:f.stake,late:r.fetched&&c?Date.parse(f.at)>=Date.parse(c.at):null})}
    const list=keirinRules(rows),m=this.marketFree();if(m)list.push({name:this.pol.noOdds?'予想にも、買うレースと組にも、オッズを使わない':'予想に、オッズや人気を使わない',n:1,bad:m.ok?[]:[{label:m.label,date:m.date}]});
    const v=list;this._rule={key,v};return v;
  }
  // 方式と区分を判別する版の決まり（7.0.0）。ahead：これまでの全レースを、この版で判別し直したとき
  kimariHou(ahead){
    const rows=[],D=this.brain.derived;
    if(ahead)for(const [id,x] of this.outcome(this.pol)){const r=this.races.get(id),d=D.get(id);if(r&&d?.lite?.hou)rows.push({label:label(r),date:r.date,f:{...x.f,type:d.type,kubun:{P:d.oP},stake:x.stake,cap:this.sport?this.pol.ptsCap:Math.max(1,x.f.tickets.length)},late:null})}
    else for(const r of this.races.values()){const f=r.frozen;if(r.source!=='v5'||!isHou(f)||!this.sport&&!imaNo(f)&&!f.nerai&&f.version!==VERSION)continue;const c=this.closeOf(r);rows.push({label:label(r),date:r.date,f,late:r.fetched&&c?Date.parse(f.at)>=Date.parse(c.at):null})}
    const list=houRules(rows,!this.sport),m=this.marketFree();if(!this.sport){const R=rows.filter(r=>ahead||r.f.nerai||r.f.version===VERSION);list.push({name:'軸の選手が、どの組にも入っている',n:R.length,bad:R.filter(r=>!jikuOk(r.f)).map(r=>({label:r.label,date:r.date}))},{name:'決めた方式の、穴・中穴・大穴だけ',n:R.length,bad:R.filter(r=>!validNerai(r.f)&&!validSkip(r.f)).map(r=>({label:r.label,date:r.date}))});if(!ahead){const P=rows.filter(r=>r.f.pointStudy||r.f.version===VERSION);list.push({name:'点数比較を予想時に固定',n:P.length,bad:P.filter(r=>!validPointStudy(r.f)&&!validSkip(r.f)).map(r=>({label:r.label,date:r.date}))})}}if(m)list.push({name:this.sport?'予想にも、方式と組を選ぶのにも、オッズを使わない':'これから走るレースのオッズは、予想にも、組を選ぶのにも使わない',n:1,bad:m.ok?[]:[{label:m.label,date:m.date}]});return list;
  }
  // 予想にオッズが混じっていないか：いちばん新しいレースのオッズを逆さまにして予想し直し、答えが変わらないことを、実際に確かめる
  marketFree(){
    const r=[...this.races.values()].findLast(x=>nagai(x,'odds',3)&&nagai(x,'riders',3));if(!r)return null;
    // 買うレースと組も（6.44.0）：同じように、オッズを逆さまにしても、選ぶ答えが変わらないこと
    if(this.pol.noOdds)try{const O=r.odds.map(o=>o.odds).reverse(),f=x=>{const p=predict(this.brain,x);return p.type+'|'+p.tickets.map(t=>t.k).join(' ')},{frozen,result,versions,...q}=r;if(f(q)!==f({...q,odds:q.odds.map((o,i)=>({...o,odds:O[i]})),tan:null}))return {ok:false,label:label(r),date:r.date}}catch{}
    try{const B=this.brain,say=x=>{const c=context(x,x.weather?.sky?x.weather:null);return B.meta.predict(runEngines(c,B.mem,B.cfg),x,c.tagsBase).q},O=r.odds.map(o=>o.odds).reverse(),a=say(r),b=say({...r,odds:r.odds.map((o,i)=>({...o,odds:O[i]})),tan:null,votes:null});
      return {ok:a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<1e-9),label:label(r),date:r.date}}catch{return null}
  }
  // 外れとお金の「本当の原因」（6.33.0、gaiin.mjs）：今の買い方を、これまでの荒れのレースに当てはめて、見込みと実際のずれから原因を出す。
  //  shape：外れの形。kinds：選手の種類ごとの見すぎ・見落とし（近い記録だけ。学び始めのころのずれは、もう直っているため）。yen：100円の行き先
  gaiin(){
    const key=this.gen+'|'+this.closed.length;if(this._why?.key===key)return this._why.v;
    // 7.0.0：選手の種類ごとの見すぎ・見落とし（3着までに入る見込みと、実際）から、予想のくせを出す
    if(this.hou){const C=loopParams(this.state.loop.params).cause,L=[];for(const [id,d] of this.brain.derived){const H=d.lite?.hou,r=this.races.get(id);if(!H?.p3||!r)continue;const top=d.lite.result.k.split('-').map(Number);L.push([this.resultSeq.get(id)||0,{p3:H.p3,ns:H.ns,top,r}])}
      const late=L.sort((a,b)=>a[0]-b[0]).slice(-Math.max(C.min,Math.ceil(L.length*C.share))).map(([,{r,...x}])=>({...x,of:this.shurui(r)})),kind=kindsP(late,this.KINDS),v={shape:null,kinds:kind,top:null,from:late.length,causes:causesOf({rows:[]},kind,C.level),yen:null};this._why={key,v};return v}
    const C=loopParams(this.state.loop.params).cause,D=this.brain.derived,Y=this.yard,S=[],M=[],all=[];
    for(const [id,x] of this.outcome(this.pol)){const d=D.get(id),L=d?.lite,y=L?L.keys.indexOf(L.result.k):-1;if(y<0)continue;all.push([this.resultSeq.get(id)||0,id,L,y]);if(!x.stake)continue;
      const oc=i=>100*(L.oc?L.oc[i]:L.odds[i]*(L.dmed||1)),T=x.tk.split(' ');S.push({keys:L.keys,p:L.q,y,T,low:i=>oc(i)<L.ana});
      if(Y.real&&Y.has(id)){const at=new Map(L.keys.map((k,i)=>[k,i])),big=k=>anaOf(oc(at.get(k)),d.vt,d.big),mean={};
        const zone=z=>mean[z]??=Y.zoneEV(id,k=>at.has(k)&&oc(at.get(k))>=L.ana&&big(k)===z);
        M.push({stake:x.stake,back:x.profit+x.stake,rate:Y.by.get(id).rate,tickets:T.map(k=>{const ev=Y.value(id,[k]).ev;return {ev,zone:zone(big(k))??ev}})})}}
    const late=all.sort((a,b)=>a[0]-b[0]).slice(-Math.max(C.min,Math.ceil(all.length*C.share))),shape=shapes(S),kind=kinds(late.map(([,id,L,y])=>({keys:L.keys,p:L.q,y,of:this.kindsOf(this.races.get(id))})),this.KINDS);
    // どこまで伸ばせるか（6.38.0）：とくに払戻が高い大穴は、見込みのぶれが大きいので入れない
    const W=this.outcome(widen(this.pol)),O=this.outcome(this.pol),R=[];for(const [id,x] of W){const L=D.get(id)?.lite;if((!L?.p3&&!L?.free)||!x.stake||!Y.real||!Y.has(id))continue;const e=Y.by.get(id),at=new Map(L.keys.map((k,i)=>[k,i]));
      R.push({n:x.stake/100,buy:!!O.get(id)?.stake,now:Y.value(id,x.tk.split(' ')).ev,evs:e.keys.flatMap((k,i)=>{const j=at.get(k);if(j==null)return [];const pay=100*(L.oc?L.oc[j]:L.odds[j]*(L.dmed||1));return pay>=L.ana&&!(pay>=(L.big??Infinity))?[e.ev[i]]:[]})})}
    const top=R.length>=30?ceiling(R):null;
    const v={shape,kinds:kind,top,from:late.length,causes:causesOf(shape,kind,C.level),yen:M.length>=10?yen100(M):null};this._why={key,v};return v;
  }
  // 買い方の見比べ（6.24.0。帯の中の選び方の見比べ（6.17.0）と入れ替えた）：今の買い方と、6.23.0までの買い方（約14倍以上を、割安な順に2点）を、荒れのレース全部に当てはめて比べる。
  //  hit・back：実際の結果。exp・p：締切後のオッズから出した、運を除いた戻りと当たり（yard.mjs。ny レース）
  buyCompare(){
    if(this.hou)return null;const D0=withPolicyDefaults(sportOf(this)?.pol),first=Object.fromEntries(['ownAna','ownAdd','ownEdge','ownPay','ownUma','addBack','pickUma','pickMin','pickSure','ptsCap','typeQ','typeWin'].map(k=>[k,D0[k]]));if(this.pol.noOdds&&canonical({...this.pol,...first})===canonical(this.pol))return null;
    const key=this.gen+'|'+this.closed.length;if(this._buys?.key===key)return this._buys.v;
    const Y=this.yard,rows=[['今の買い方',{}],this.pol.noOdds?['初めの買い方',first]:['前の買い方',{valueMix:0,addMin:.05}]].map(([name,ch])=>{const t={name,n:0,hit:0,stake:0,back:0,miss:0,ny:0,p:0,exp:0,ys:0};let run=0;
      for(const [id,x] of this.outcome({...this.pol,...ch})){if(!x.stake)continue;t.n++;t.stake+=x.stake;t.back+=x.profit+x.stake;if(x.hit){t.hit++;run=0}else t.miss=Math.max(t.miss,++run);if(Y.real&&Y.has(id)){const y=Y.value(id,x.tk.split(' '));t.ny++;t.p+=y.p;t.exp+=y.ev;t.ys+=x.stake}}return t});
    const v={races:rows[0].n,rows};this._buys={key,v};return v;
  }
  // 「荒れ」の見立ての当たり外れ（6.46.0で1か所にまとめた）。全部の記録を、その時点の学びで分けて数える。
  //  M：見立て×結果（払戻で3つに分けた位置）。ok：払戻が高かった数。
  //  exp：見込み、came：見込みと同じ数え方で数えた実際。予想だけで決めるときの見込みは「予想で来にくい組（穴）のどれかが来る」なので、払戻ではなく、来た組が穴の組だったかで数える。
  //  前は払戻で数えていたので、予想は合っているのに「見込みより少ない」と出ていた（競輪95レースで、見込み73.1・穴の組が来た71・払戻が高かった59）
  kubunCount(){
    const key=this.gen+'|'+this.races.size;if(this._kc?.key===key)return this._kc.v;
    const T3=['堅め','標準','荒れ'],K={M:T3.map(()=>[0,0,0]),n:0,ok:0,came:0,cheap:0,ps:[],fav:0,favP:[],live:{n:0,ok:0}};if(this.hou){K.exp=0;this._kc={key,v:K};return K}
    for(const r of this.races.values()){if(r.result?.kind!=='normal')continue;const d=this.brain.derived.get(r.id);if(!d?.cuts||!d.oP)continue;
      const c=payClass(+r.result.pay,d.cuts),t=T3.indexOf(d.type),L=d.lite,own=L?.free?L.q[L.keys.indexOf(r.result.k)]<=1/this.pol.ownAna:c===2;K.n++;K.M[t][c]++;if(t===2){if(c===2)K.ok++;if(own){K.came++;if(c!==2)K.cheap++}K.ps.push(d.oP[2])}
      if(r.frozen?.type==='荒れ'&&!r.frozen.past){K.live.n++;if(c===2)K.live.ok++}
      if(t===2&&r.odds?.length){const inv=r.odds.reduce((a,o)=>a+1/o.odds,0);let p0=0;for(const o of r.odds)if(payClass(o.odds*100,d.cuts)===0)p0+=(1/o.odds)/inv;K.favP.push(p0);if(c===0)K.fav++}}
    K.exp=K.ps.reduce((a,b)=>a+b,0);this._kc={key,v:K};return K;
  }
  // 計画と実績の差から、次に優先して試すこと（6.46.0）：評価（長い目の見直し）を、次の案えらびにつなぐ。
  //  偶然とは言えない差だけを入れる（見た数で割った基準）。前は評価を画面に出すだけで、学習のループは使っていなかった
  aims(){
    const key=this.gen+'|'+this.state.events.length;if(this._aims?.key===key)return this._aims.v;
    if(this.hou){const v=houAims(this,loopParams(this.state.loop.params).cause.level);this._aims={key,v};return v}
    const P=loopParams(this.state.loop.params).cause,K=this.kubunCount(),L=this.ledger(),ps=L.map(x=>x.P),hit=L.filter(x=>x.hit).length,plan=ps.reduce((a,b)=>a+b,0),nA=K.ps.length,base=K.n?K.M.reduce((a,x)=>a+x[2],0)/K.n:1/3,
      T=[!tooFewHits(ps)&&{name:'当たりが計画より少ない',n:hit,exp:plan,p:poissonBinomLower(ps,hit)},!tooFewHits(K.ps)&&{name:'穴の組が見込みより来ない',n:K.came,exp:K.exp,p:poissonBinomLower(K.ps,K.came)},
        nA>=20&&{name:'荒れるレースを見分けられていない',n:K.ok,exp:base*nA,p:K.ok>=nA?1:1-binomUpper(nA,K.ok+1,base)}].filter(Boolean),v=T.filter(x=>x.p<P.level/T.length).sort((a,b)=>a.p-b.p).map(x=>({...x,kind:'計画',over:true}));
    this._aims={key,v};return v;
  }
  // 締切のオッズの見込みの点検（6.19.0）：買う時に出した見込みと、締切後のオッズのずれ（対数のまん中。±何％か）。今のオッズのまま・これまでの下がり方で見込んだときと比べる。
  //  pick（6.21.0）：買った組の「100円あたりの見込み」を、買う時の画面の値（said）と、締切後のオッズから出し直した値（real）で比べる。見込みが甘くなっていないかの確かめ
  flowCheck(){
    const key=this.gen+'|'+this.closed.length;if(this._fc?.key===key)return this._fc.v;
    const D=this.brain.derived,Y=this.yard,e={now:[],drop:[],model:[]},pick={n:0,said:0,real:0};let n=0;
    for(const id of this.closed){const r=this.races.get(id),L=D.get(id)?.lite,c=r.result.closing;if(!L?.oc||!c)continue;n++;
      L.keys.forEach((k,i)=>{const o=c.odds?.[k];if(!(o>0&&o<2000&&L.odds[i]<9999))return;const f=x=>Math.abs(Math.log(x/o));e.now.push(f(L.odds[i]));e.drop.push(f(L.odds[i]*(L.dmed||1)));e.model.push(f(L.oc[i]))});
      const T=(r.frozen?.tickets||[]).filter(t=>t.oc&&t.ev);if(T.length&&Y.has(id)){pick.n+=T.length;for(const t of T){pick.said+=100*t.ev;pick.real+=Y.value(id,[t.k]).ev}}}
    const m=a=>a.length?Math.exp(a.sort((x,y)=>x-y)[a.length>>1])-1:null,F=this.brain.kau.flow,v=n?{n,now:m(e.now),drop:m(e.drop),model:m(e.model),keep:F.keep,learned:F.n,pick:pick.n?{n:pick.n,said:pick.said/pick.n,real:pick.real/pick.n}:null}:null;
    this._fc={key,v};return v;
  }
  // 物差しの点検（6.18.0）：実際に買った組の、見込みの当たり・払戻と、実際の当たり・払戻
  // 締切前の決め直しは役に立っているか（6.43.0）：同じレースを、はじめの買い目のまま買った場合と比べる。100円あたりの見込みは、締切後のオッズから出す（core/yard.mjs）
  redo(){
    const key=this.gen+'|'+this.closed.length+(this.hou?'|'+this.state.events.length:'');if(this._redo?.key===key)return this._redo.v;const Y=this.yard,o={n:0,changed:0,hit:[0,0],stake:[0,0],back:[0,0]},sum=[0,0];
    // 7.0.0：はじめの判別（朝や1時間前）と、締切前にもう一度判別したものを、同じレースで比べる
    if(this.hou){for(const r of this.races.values()){const own=f=>this.sport?isHou(f):imaNo(f),v0=r.versions?.find(v=>own(v.frozen));if(!v0||!own(r.frozen)||r.result?.kind!=='normal'||![v0.frozen,r.frozen].every(f=>haraiAri(r.result,f.tickets)))continue;o.n++;if(v0.frozen.tickets.map(t=>t.k).join()!==r.frozen.tickets.map(t=>t.k).join())o.changed++;[v0.frozen,r.frozen].forEach((f,i)=>{const x=seisan(r.result,f.tickets);o.stake[i]+=100*f.tickets.length;o.back[i]+=x.back;if(x.hit)o.hit[i]++})}this._redo={key,v:o};return o}
    for(const id of this.closed){const r=this.races.get(id),v0=r?.versions?.find(v=>v.frozen);if(!v0||!r.frozen||!!v0.frozen.noOdds!==!!this.pol.noOdds||!!r.frozen.noOdds!==!!this.pol.noOdds||!Y.has(id)||r.result?.kind!=='normal')continue;const T=[v0.frozen,r.frozen].map(f=>f.tickets.map(t=>t.k));if(!T[0].length&&!T[1].length)continue;
      o.n++;if(T[0].join()!==T[1].join())o.changed++;T.forEach((L,i)=>{if(!L.length)return;o.stake[i]+=100*L.length;sum[i]+=Y.value(id,L).ev;if(L.includes(r.result.k)){o.hit[i]++;o.back[i]+=r.result.pay||0}})}
    const v=o.stake[0]&&o.stake[1]?{...o,ev:sum.map((x,i)=>100*x/o.stake[i])}:{...o,n:0};this._redo={key,v};return v;
  }
  reliab(){
    const key=this.gen+'|'+this.closed.length+'|'+this.brain.derived.size;if(this._rel?.key===key)return this._rel.v;
    // 7.0.0：全部の方式の候補の組を、当たる見込みの高さで分けて、見込みの回数と、本当に当たった回数を並べる（着順が分かれば、払戻が無くても数えられる）
    if(this.hou){const B=SEN.slice(0,-1).map((lo,i)=>({lo,hi:Math.min(1,SEN[i+1]),n:0,exp:0,hit:0}));let races=0;for(const d of this.brain.derived.values()){const H=d?.lite?.hou;if(!H)continue;let used=false;for(const L of this.sport?H.list:H.nerai?[ichiran(H.nerai,500,.01)]:[])for(let i=0;i<L.k.length;i++){const s=seisan(d.lite.result,[{k:L.k[i]}]),hit=s.known?s.hit:null;if(hit==null)continue;const b=B.findLast(x=>L.p[i]>=x.lo);b.n++;b.exp+=L.p[i];if(hit)b.hit++;used=true}if(used)races++}
      const v={hou:true,races,rows:B.filter(x=>x.n).map(x=>({...x,exp:+x.exp.toFixed(1)}))};this._rel={key,v};return v}
    const E=[1,6,12,20,40,100,Infinity],T=E.slice(0,-1).map((lo,i)=>({lo,hi:Number.isFinite(E[i+1])?E[i+1]:null,n:0,exp:0,hit:0,back:0}));let races=0;
    for(const d of this.brain.derived.values()){const L=d?.lite;if(!L)continue;races++;L.q.forEach((p,i)=>{const x=1/Math.max(p,1e-9),t=T.find(b=>x>=b.lo&&(b.hi==null||x<b.hi));t.n++;t.exp+=p;if(L.keys[i]===L.result.k){t.hit++;t.back+=+L.result.pay}})}
    const v={races,rows:T.filter(t=>t.n)};this._rel={key,v};return v;
  }
  yardCheck(){
    if(this.hou)return null;const key=this.gen+'|'+this.closed.length;if(this._yc?.key===key)return this._yc.v;
    const Y=this.yard,v=checkYard(Y,[...this.races.values()].filter(r=>r.frozen?.tickets?.length&&settled(r)).map(r=>({id:r.id,tickets:r.frozen.tickets.map(t=>t.k),back:payOf(r.result,r.frozen.tickets).back}))),c=Y.comb.summary();
    this._yc={key,v:v&&{...v,races:Y.by.size,weight:{b:c.b,c:c.c,sb:c.sb,sc:c.sc}}};return this._yc.v;
  }
  // 3連単と3連複のどちらのオッズが、結果をよく言い当てるか（6.17.0）。締切後のオッズと結果だけで確かめる（新しいレースの予想には使わない）。
  //  外れ具合＝来た組に付けていた確率の対数（小さいほど良い）。あわせて、荒れの配当（穴）の組を2点ずつ買ったときの回収率を、割安な順と来やすい順で比べる（全部のレースで。買う区分だけでは件数が足りないため）
  tanCheck(){
    if(this.hou)return null;const key=this.gen+'|'+this.closed.length;if(this._tan?.key===key)return this._tan.v;
    const D=this.brain.derived,d=[],pick={割安:{n:0,hit:0,back:0,stake:0},来やすい:{n:0,hit:0,back:0,stake:0}};
    for(const r of this.races.values()){const c=r.result?.closing,k=r.result?.k;if(!c||r.result.kind!=='normal'||!(c.p[k]>=0))continue;
      const ks=Object.keys(c.odds),inv=ks.reduce((a,x)=>a+1/c.odds[x],0),tot=ks.reduce((a,x)=>a+(c.p[x]||1e-5),0),pf=x=>1/c.odds[x]/inv,pt=x=>(c.p[x]||1e-5)/tot;
      d.push(Math.log(pt(k))-Math.log(pf(k))); // プラス＝来た組を、3連単の方が高く見ていた（6.20.0までは向きが逆で、画面の文の「3連単」と「3連複」が入れ替わっていた）
      const cuts=D.get(r.id)?.cuts;if(!cuts)continue;const lo=D.get(r.id).ana??cuts[1],own=ks.filter(x=>c.odds[x]<9999&&c.odds[x]*100>=lo&&c.odds[x]*100<=lo*(this.pol.valueMax??10));if(own.length<2)continue;
      for(const [nm,f] of [['割安',x=>pt(x)*c.odds[x]],['来やすい',pf]]){const t=[...own].sort((a,b)=>f(b)-f(a)).slice(0,2),P=pick[nm];P.n++;P.stake+=200;if(t.includes(k)){P.hit++;P.back+=+r.result.pay}}
    }
    const n=d.length,mean=n?d.reduce((a,x)=>a+x,0)/n:0,sd=n>1?Math.sqrt(d.reduce((a,x)=>a+(x-mean)**2,0)/(n-1)):0,v={n,mean,se:n?sd/Math.sqrt(n):0,p:pairedLess(d.map(x=>-x)),pick};
    this._tan={key,v};return v;
  }
  // 取り込み方ごとの成績（6.9.1）：貼り付けと自動取得で、予想の時刻（オッズの時刻）が違う。実際のお金で比べる
  bySource(){
    const g=new Map();
    for(const r of this.races.values()){const f=r.frozen;if(!f||r.source==='v4'||!paid(r)||!f.tickets?.length||this.hou&&!this.sport&&!imaNo(f))continue;
      const src=r.fetched?'自動取得':'貼り付け',{hit,back}=payOf(r.result,f.tickets),x=g.get(src)||{src,n:0,hit:0,stake:0,back:0};
      x.n++;x.hit+=hit?1:0;x.stake+=100*f.tickets.length;x.back+=back;g.set(src,x)}
    return [...g.values()];
  }
  // 出走表の人数（7.2.0。しまってあるレースでは、1回だけ数えて覚えておく）
  ninzu(r){return oboeru(r,'人数',q=>q.riders.length)}
  // 縮めるときに、選手の一覧から出す小さな答えを、ひらいたままの a で先に作っておく（あとで、そのためだけにひらかない）
  maekara(a,b){if(this.sport||!a.riders?.length)return;const o=(k,f)=>oboeru(b,k,()=>f(a));o('人数',q=>q.riders.length);o('shurui',q=>this.shuruiMoto(q));for(const [name,f] of this.KOUMOKU||(this.KOUMOKU=this.koumoku()))o('項目'+name,f);const k=shirushi(b,'riders');if(k)(this._shirabe||(this._shirabe=new WeakMap())).set(k,this.shirabe(a))}
  // 選手の種類（kindsOf）を、しまってあるレースでは1回だけ調べて、小さな形（番号の印）で覚えておく（7.2.0）
  shuruiMoto(q){const o=this.kindsOf(q),k=Object.keys(o),name=k.join(),K=SHURUI.get(name)||(SHURUI.set(name,k),k);return [K,Object.values(o).map(L=>L.reduce((a,n)=>a|1<<n,0))]}
  shurui(r){const [k,b]=oboeru(r,'shurui',q=>this.shuruiMoto(q));return Object.fromEntries(k.map((name,i)=>{const L=[];for(let n=1;n<31;n++)if(b[i]>>n&1)L.push(n);return [name,L]}))}
  // 入力の見張り（6.15.0）：直近のレースで、予想と学習に使う項目がどれだけ埋まっているか（取り込み方ごと）。
  //  ページの作りの変化や読み落としに、すぐ気づくため（12/20〜22の自動取得で、並びが1件も入っていないことに2日気づけなかった）。
  //  6割に満たない項目を「抜け」として、画面と自己分析の①必要なもの・③直すべきものに出す
  koumoku(){
    const has=f=>r=>r.riders.filter(f).length>=r.riders.length*.6;
    return [['並び（ライン）',hasLines],['予想の印',r=>r.riders.some(x=>x.mark)],['競走得点',has(x=>x.score!=null)],['決まり手（逃・捲・差・マ）',has(x=>x.nige!=null)],['S・B',has(x=>x.S!=null)],['近走の着',has(x=>x.recent?.length)],['府県・期別',has(x=>x.pref&&x.term)],[KINSOU,has(x=>x.kf!=null)]];
  }
  inputHealth(n=40){
    const M=this.koumoku(),card=[...M.filter(x=>x[0]!==KINSOU),['天候の予報',r=>!!r.weather?.sky],...(this.pol.noOdds?[]:[['発売票数',r=>/発売票数/.test(r.sourcePages?.odds||'')]])],res=[['着順',r=>r.result.finish?.length>=3]];
    const all=[...this.races.values()].filter(r=>r.source==='v5'&&r.frozen&&!r.asa).sort((a,b)=>timeOf(b)-timeOf(a)),out=[];
    for(const src of ['自動取得','貼り付け']){
      const list=all.filter(r=>!!r.fetched===(src==='自動取得')).slice(0,n),done=list.filter(paid);if(list.length<5)continue;
      const row=(set,rows)=>set.map(([name,f])=>{const have=rows.filter(r=>M.some(x=>x[1]===f)?oboeru(r,'項目'+name,f):f(r)).length;return {name,have,n:rows.length,rate:rows.length?have/rows.length:null,ng:rows.length>=5&&have/rows.length<.6}});
      const upOn=list.filter(r=>r.fetched&&verGE(r.frozen.version,'6.31.0')),shuOn=this.sport?[]:list.filter(r=>r.fetched&&verGE(r.frozen.version,'7.12.0')),tanOn=this.pol.noOdds?[]:list.filter(r=>r.fetched&&verGE(r.frozen.version,'6.17.0')&&(r.versions?.length||0)>0);
      const rows=[...row(card,list),...row(res,done),...(tanOn.length>=5?row([['3連単のオッズ',r=>!!r.tan]],tanOn):[]),...(upOn.length>=5?row(M.filter(x=>x[0]===KINSOU),upOn):[]),...(shuOn.length>=5?row([['種目（予選・一般など）',r=>!!r.shumoku]],shuOn):[])];
      out.push({src,n:list.length,rows,ng:rows.filter(x=>x.ng).map(x=>x.name)});
    }
    const lack=all.filter(r=>r.fetched&&r.result&&lacksOf(r).length);
    return {list:out,left:lack.length,ng:[...new Set((out.find(x=>x.src==='自動取得')?.ng)||[])]};
  }
  // 照らし合わせの集計（6.9.1）：貼り付けと自動取得で出走表の値が一致したか
  crossChecks(){
    const all=[];for(const r of this.races.values())for(const v of [...(r.versions||[]),r])if(v.crossCheck)all.push({id:r.id,...v.crossCheck});
    return {n:all.length,same:all.filter(x=>x.same).length,recent:all.filter(x=>!x.same).slice(-5)};
  }
  // 変えたことの確かめ（後検証）の判定。
  //  6.17.0：変える前か後のどちらかで買うレースだけを数え、回収率の差が偶然と区別できるときだけ「良い」「悪い」と言う（前は、買っていないレースまで数えて合格にしていた）。
  //  6.18.0：締切前と締切後の3連単のオッズがそろったレースがたまれば、見込みの回収率（yard.mjs）で比べる。実際の払戻で比べるより、ずっと早く分かる。
  //   まだ足りないときは実際の払戻で比べる。穴の組はめったに当たらないので、片方だけが当たったレースが8件たまるまでは判定しない（当たり1〜2回の運で決めないため）
  //  決めた件数（looks）のときだけ判定する。何度も見る分だけ、1回ごとの基準を厳しくする
  //  重い計算は少しずつ進める（judgeSteps。6.21.0。スマホで数秒かかり、その間は画面が止まるため）
  judgePost(a,peek=false){const g=this.judgeSteps(a,peek);let y;while(!(y=g.next()).done);return y.value}
  *judgeSteps(a,peek=false){
    const P=loopParams(this.state.loop.params),all=[...this.races.values()].filter(settled),fresh=all.filter(r=>(this.resultSeq.get(r.id)||0)>a.since).map(r=>r.id);
    const at=(looks,n,by)=>{const look=[...looks].reverse().find(x=>n>=x)||0,seen=a.lookBy===by?a.look||0:0;return {look,next:looks.find(x=>x>n)||null,last:look===looks.at(-1),skip:peek||look<=seen}};
    const say=(better,worse,looks,last)=>worse<(a.first?P.first.back:P.postP)/looks.length?'悪い':better<P.postP/looks.length?'良い':last?'差は偶然の範囲':'確かめ中',out=(state,x)=>({state,done:state!=='確かめ中',...x});
    // 予想の変更：予想の外れ具合で比べる（全部のレースが材料になるので、件数は3倍で見る）
    //  6.57.0：過去の全レースで比べられる競技では、使い始めたあとの日の全レースで、前の値と比べる
    if(a.kind==='model'&&this.zen){const ids=a.until?this.zen.races.filter(r=>r.date>a.until).map(r=>r.id):[],looks=[300,1000,3000],n=ids.length,T=at(looks,n,'全レース'),x={n,next:T.next,by:'全レース',look:T.look,prev:a.prev};if(T.skip)return {...x,state:'確かめ中',done:false};
      const s=yield* tryModel(this,a.prev,ids,false);return out(s.same?'違いなし':say(s.pWorse,s.p,looks,T.last),{...x,gain:s.gain})}
    if(a.kind==='model'){const looks=P.postLooks.map(x=>3*x),n=fresh.length,T=at(looks,n,'外れ具合'),x={n,next:T.next,by:'外れ具合',look:T.look,prev:a.prev};if(T.skip)return {...x,state:'確かめ中',done:false};
      const before=yield* lossSteps(this.frozenRaces(),a.prev,4,this.start,this.turn),s=measureModel(before,this.brain.loss,fresh,!!this.pol.noOdds);return out(s.same?'違いなし':say(s.p,s.pWorse,looks,T.last),x)}
    // 買う側の見込みの変更（6.21.0）：前の変数で選び直した組と、見込みの回収率で比べる
    if(a.kind==='buy'){const ids=evalIds(this,a.since),n=ids.length,T=at(P.postEV,n,'見込み'),x={n,next:T.next,by:'見込み',look:T.look,prev:a.prev};if(T.skip||n<P.postEV[0])return {...x,state:'確かめ中',done:false};
      const E=yield* measureBuy(this,a.prev,ids);return out(E.same?'違いなし':say(E.pWorse,E.p,P.postEV,T.last),{...x,was:{stake:E.stake[1],back:E.ev[1]},now:{stake:E.stake[0],back:E.ev[0]}})}
    // 買い方の変更：変えた変数だけを前の値に戻した買い方と比べる（ほかの変数は今の値）
    const key=DEFAULT_CHANGES.find(c=>c.id===a.byVersion||c.change===a.change)?.key,same=(x,y)=>canonical(withPolicyDefaults(x))===canonical(withPolicyDefaults(y));
    const prev=withPolicyDefaults(key?{...this.pol,[key]:structuredClone(a.prev?.[key])}:a.prev);
    // その変更で入れた値が、もう今の値でない（後の版・学習のループ・利用者の指示で、さらに変わった）なら比べられない。
    //  6.20.0：値はそのままの形で見比べる（前は、使わなくなった値を今の値に読み替えてから比べていて、とっくに変わった変更（6.8.2の「来やすい順」）を今の選び方の変更とみなし、
    //  「悪い」と判定して前の値へ戻すことがあった。本物の記録から7日先まで通しで回して見つけた）
    const put=key?a.value?.[key]:undefined;
    if(same(prev,this.pol)||(key&&(put===undefined||canonical(put)!==canonical(this.pol[key]))))return {state:'比べられない',done:true,n:0,next:null,prev};
    const B=this.outcome(prev),C=this.outcome(this.pol),E=comparePolicies(this,prev,this.pol,evalIds(this,a.since));
    if(this.yard.real&&E.n>=P.postEV[0]){const T=at(P.postEV,E.n,'見込み'),x={n:E.n,next:T.next,by:'見込み',look:T.look,prev,was:{stake:E.stake[0],back:E.ev[0]},now:{stake:E.stake[1],back:E.ev[1]}};
      if(T.skip)return {...x,state:'確かめ中',done:false};
      // 6.24.0：見込みの戻りが少し減っても、当たりの見込みが増えていれば戻さない（利用者の指示：当たりを増やす。戻すと当たりが減る）
      const w=E.same?'違いなし':say(E.p,E.pWorse,P.postEV,T.last);x.hits=E.hits;return out(w==='悪い'&&E.hits[0]<E.hits[1]*P.hitKeep?'当たりは増えた':w,x)}
    const rows=fresh.map(id=>[B.get(id),C.get(id)]).filter(([x,y])=>x&&y&&(x.stake||y.stake)),n=rows.length,looks=P.postLooks,T=at(looks,n,'実績');
    const sum=k=>rows.reduce((t,r)=>({stake:t.stake+r[k].stake,back:t.back+r[k].profit+r[k].stake,hit:t.hit+(r[k].hit?1:0)}),{stake:0,back:0,hit:0}),was=sum(0),now=sum(1),x={n,next:T.next,by:'実績',look:T.look,prev,was,now};
    if(T.skip)return {...x,state:'確かめ中',done:false};
    // 点数が違うこともあるので、回収率で比べる：同じ回収率（両方を合わせた値）なら0になる差を、レースごとに出す
    const roi=(was.back+now.back)/Math.max(1,was.stake+now.stake),d=rows.map(([x,y])=>(y.profit+y.stake-x.profit-x.stake)-roi*(y.stake-x.stake)),only=rows.filter(([x,y])=>x.hit!==y.hit).length;
    return out(!rows.some(([x,y])=>x.tk!==y.tk)?'違いなし':only<P.postHits?(T.last?'差は偶然の範囲':'確かめ中'):say(pairedLess(d.map(x=>-x)),pairedLess(d),looks,T.last),{...x,only});
  }
  postChecks(){
    const L=this.state.loop,key=this.gen+'|'+this.closed.length+'|'+(L.post||[]).map(a=>[a.done?1:0,a.look||0,a.state||'']).join(',');if(this._posts?.key===key)return this._posts.v;
    const v=(L.post||[]).slice(-6).map(a=>{const j=a.done?{state:a.state||(a.ok?'前より悪くない':'前より悪い'),n:a.n||0,next:null,by:a.by,was:a.was,now:a.now}:this.judgePost(a,true);
      // short：画面に出す短い言い方
      return {change:a.change,...(a.first?{first:true}:{}),short:[...DEFAULT_CHANGES,MODEL_CHANGE].find(c=>c.id===a.byVersion||c.change===a.change)?.short||null,done:!!a.done,ok:a.done?!!a.ok:null,state:j.state,n:j.n,need:j.next,by:j.by||null,was:j.was||null,now:j.now||null}}).reverse();
    this._posts={key,v};return v;
  }
  // 区分・配当・オッズの物差し（6.7.0）：車立てごとに、今の区分の境目と払戻の境目を円で出す（区分の決め方が1番人気の配当のとき）
  kubunScale(){
    if(this.hou)return null;const B=this.brain,N=this.pol.minN||policyDefaults.minN,are=['荒れの見込み','穴の狙いやすさ'].includes(this.pol.typeBasis),hist=are?B.hist.are:B.hist.fav;
    const fields=[...hist.by.keys()].sort((a,b)=>a-b);
    return {by:are?'荒れの見込み':this.pol.typeBasis,gate:this.pol.typeBasis==='穴の狙いやすさ'?this.pol.aimGate:null,rows:fields.map(fl=>{const n=hist.of(fl).length,c=hist.length>=N.hist?classify(0,hist,fl,null,this.pol.typeBasis==='穴の狙いやすさ'?[Math.max(.001,this.pol.aimGate/2),Math.max(.002,this.pol.aimGate)]:this.pol.typeQ,N.hist,this.pol.typeWin||0):null,p=payCuts(B.kb.pays,fl,this.pol.typeQ,N.pay);
      return {field:fl,n,typeCuts:c?c.bounds.map(x=>are?Math.round(1000*x)/1000:Math.round(x)):null,typeBasis:c?.basis||null,payCuts:p?p.map(Math.round):null}})};
  }
  // 版の更新で買い方の既定を変えたとき（6.6.0）：学習のループが使い始めた案と同じく、変えた後の新しい結果で前の既定と比べる（変えたことの確かめ）。
  //  確かめ中の買い方の案は新しい既定に合わせ直し、同じ変数を動かす案は外す。ループが使い始めた値があるときは、そちらを優先して何もしない
  defaultChanges(){
    const L=this.state.loop,done=L.applied||(L.applied=[]);
    // 6.8.4：版の更新の後検証で下がった採用の基準を戻す（学習のループ自身の採用の後検証がまだ無いとき）
    if(!done.includes('6.8.4-基準')){done.push('6.8.4-基準');const Pm=loopParams(L.params),def=loopParams({}).alpha,own=(L.post||[]).filter(x=>x.done&&!isVersionPost(x));
      if(L.params&&Pm.alpha<def&&!own.length){const old=Pm.alpha;L.params.alpha=def;L.metaLog=(L.metaLog||[]).concat({round:L.rounds||0,text:'採用の基準 '+old+'→'+def+'（版の更新の後検証で下がっていたのを戻す。基準は学習のループ自身の採用の後検証だけで動かす）'}).slice(-50)}}
    // 6.15.0 一度だけ：買う帯を区分通りにした（利用者の運用）。もう効かない案（買う帯・来やすい順・取りガミ防止のしかただけを変える案）を外し、記録に残す
    if(!done.includes('6.15.0-区分通り')){done.push('6.15.0-区分通り');
      if(!this.blank){const cur=canonical(this.pol);L.trials=(L.trials||[]).filter(t=>t.kind!=='policy'||canonical(withPolicyDefaults(t.value))!==cur);
        L.metaLog=(L.metaLog||[]).concat({round:L.rounds||0,text:'買う帯の変更（Ver.6.15.0・利用者の指示「買う帯を、区分通りに」）：荒れのレースは荒れ（穴）の配当の組だけから来やすい順に買う。買う帯は利用者の運用として学習のループは動かさない'}).slice(-50)}}
    // 6.17.0 一度だけ：前の数え方（買っていないレースも数える）で済ませた「変えたことの確かめ」を、買ったレースだけで数え直す
    if(!done.includes('6.17.0-数え直し')){done.push('6.17.0-数え直し');let k=0;
      for(const a of L.post||[])if(a.done&&!a.state&&a.kind==='policy'&&isVersionPost(a)&&a.prev&&a.value&&Number.isFinite(a.since)){delete a.done;delete a.ok;delete a.n;a.done=false;k++}
      if(k)L.metaLog=(L.metaLog||[]).concat({round:L.rounds||0,text:'変えたことの確かめ'+k+'件を数え直す（Ver.6.17.0）。前は買っていないレースまで数えて「前より悪くない」と判定していた。今は買ったレースだけを数え、偶然と区別できるときだけ良い・悪いと言う'}).slice(-50)}
    // 6.18.0 一度だけ：学習のループを作り直した。前の作りの、判定までの件数が決まっていない案を外し、理由を記録に残す
    if(!done.includes('6.18.0-ループ')){done.push('6.18.0-ループ');L.trials=(L.trials||[]).filter(t=>t.need>0);
      if(L.rounds)L.metaLog=(L.metaLog||[]).concat({round:L.rounds,text:'学習のループを作り直した（Ver.6.18.0）。前は、同じ案や答えの変わらない案を何度も試し、買い方は当たり外れの運に左右される払戻で比べていたため、'+L.rounds.toLocaleString('ja-JP')+'周しても'+(this.adoptions.length?this.adoptions.length+'件しか':'1つも')+'使い始められなかった。今は、案を1回ずつ調べ、買い方は締切後のオッズから出す見込みで比べ、調べ終わったら結果が増えるまで休む'}).slice(-50)}
    // 6.23.0 一度だけ：エンジンの名前（ゆるめ・ふつう・かため → 細かめ・中くらい・控えめ。レースの区分とまぎらわしいため）と、件数の言い方をそろえる。値は変えない
    if(!done.includes('6.23.0-名前')){done.push('6.23.0-名前');const f=s=>typeof s==='string'?s.replace(/(統計の模型[^（）]*（)(ゆるめ|ふつう|かため)）/g,(_,a,b)=>a+{ゆるめ:'細かめ',ふつう:'中くらい',かため:'控えめ'}[b]+'）').replace(/まとめ案（(\d+)つ）/g,'まとめ案（$1個）'):s;
      for(const x of [...L.trials||[],...L.log||[],...L.metaLog||[],...L.post||[],...Object.values(L.scan||{}).flatMap(b=>Object.values(b?.rows||{}))])for(const k of ['change','text'])if(x?.[k])x[k]=f(x[k]);
      for(const b of Object.values(L.scan||{}))if(b){if(b.result)b.result=f(b.result);if(b.draft?.changes)b.draft.changes=b.draft.changes.map(f)}}
    // 6.24.0 一度だけ：買い方を、当たりを増やす形に変えた（利用者の指示）。前の買い方を元にした買い方の案は、比べる相手が変わったので外して、調べ直す
    if(!done.includes('6.24.0-当てる')){done.push('6.24.0-当てる');const n=(L.trials||[]).filter(t=>t.kind==='policy').length;L.trials=(L.trials||[]).filter(t=>t.kind!=='policy');if(L.scan)delete L.scan.policy;
      if(L.rounds)L.metaLog=(L.metaLog||[]).concat({round:L.rounds,text:'買い方を、当たりを増やす形に変えた（Ver.6.24.0・利用者の指示）。穴とみなす境目・並べ方・点数を、これまでの結果から決め直した。学習のループも、当たりの見込みが減る案は使わない。前の買い方を元にした買い方の案'+n+'件は、調べ直す'}).slice(-50)}
    // 6.39.0 一度だけ：予想の案の比べ方を「オッズが見落とした所を当てる」に変えた（利用者の指示）。前の比べ方で選んだ、確かめ中の予想の案は外して、調べ直す
    if(!done.includes('6.39.0-見落とし')){done.push('6.39.0-見落とし');const n=(L.trials||[]).filter(t=>t.kind==='model').length;L.trials=(L.trials||[]).filter(t=>t.kind!=='model');if(L.scan)delete L.scan.model;if(L.wander?.by)delete L.wander.by.model;
      if(L.rounds)L.metaLog=(L.metaLog||[]).concat({round:L.rounds,text:'予想の案の比べ方を変えた（Ver.6.39.0）。前は「結果を当てる」力で比べていた。今は「オッズが見落とした所を当てる」力で比べる。前の比べ方で確かめていた予想の案'+n+'件は、調べ直す'}).slice(-50)}
    // 6.44.0 一度だけ：買うレースと組を、予想だけで決める（利用者の決まり）。オッズで選んでいたころの、確かめ中の買い方と見込みの案・変えたことの確かめは、比べる相手が無くなったので終える
    if(!done.includes('6.44.0-オッズなし')&&this.pol.noOdds){done.push('6.44.0-オッズなし');const n=(L.trials||[]).filter(t=>t.kind!=='model').length;L.trials=(L.trials||[]).filter(t=>t.kind==='model');if(L.scan){delete L.scan.policy;delete L.scan.buy}if(L.wander?.by){delete L.wander.by.policy;delete L.wander.by.buy}
      for(const a of L.post||[])if(!a.done&&a.kind!=='model')Object.assign(a,{done:true,ok:true,state:'比べられない',n:a.n||0});
      if(L.rounds)L.metaLog=(L.metaLog||[]).concat({round:L.rounds,text:'買うレースと組を、予想だけで決めるようにした（Ver.6.44.0・利用者の決まり）。オッズで選ぶ買い方の案'+n+'件は外し、予想だけの買い方の案を調べ直す。オッズは、結果が出たあとの採点にだけ使う'}).slice(-50)}
    // 6.51.0 一度だけ：予想の案を、予想だけの当てる力で比べるように変えた。前の物差し（オッズに足したときの力）で調べた分は捨てて、調べ直す
    if(!done.includes('6.51.0-物差し')&&this.pol.noOdds){done.push('6.51.0-物差し');const n=(L.trials||[]).filter(t=>t.kind==='model').length;L.trials=(L.trials||[]).filter(t=>t.kind!=='model');if(L.scan)delete L.scan.model;if(L.wander?.by)delete L.wander.by.model;
      if(L.rounds)L.metaLog=(L.metaLog||[]).concat({round:L.rounds,text:'予想の案の比べ方を変えた（Ver.6.51.0）。今は、予想だけで買い目を決めるので、予想だけの当てる力で比べる。前の比べ方で確かめていた案'+n+'件は、調べ直す'}).slice(-50)}
    this.houChange();this.tanChange();
    // 6.21.0 一度だけ：予想の案の比べ方を変えたので、前の物差しで調べた分は捨てて、調べ直す
    if(!done.includes('6.21.0-比べ方')){done.push('6.21.0-比べ方');const old=Object.keys(L.scan?.model?.rows||{}).length;if(L.scan)delete L.scan.model;
      // 6.17.0の変更の説明に入れた見込み（76%→84%）は、代わりの値で出したもので高すぎたので、本物の値で計算し直した説明に替える
      for(const a of L.post||[])if(a.byVersion==='6.17.0')a.change=DEFAULT_CHANGES.find(c=>c.id==='6.17.0').change;
      for(const m of L.metaLog||[])if(m.text?.includes('約76%→約84%'))m.text=m.text.replace(/実物11レースの締切5分前のオッズで、見込みの回収率 約76%→約84%/,'本物の締切5分前のオッズ12レースで、見込みの回収率 約69%→約80%。6.21.0で計算し直した値');
      if(L.rounds)L.metaLog=(L.metaLog||[]).concat({round:L.rounds,text:'予想の案の比べ方を変えた（Ver.6.21.0）。前は「買う組を選ぶための確率」で比べていて、オッズの値がほとんどを占めるため、予想を良くする案かどうかが分からなかった。今は予想だけの外れ具合を、実際の結果で比べる。前の物差しで調べた'+old+'通りは調べ直す'}).slice(-50)}
    // 6.21.0：予想の初めの値の変更も、変えた後の新しい結果で前の値と比べる（学習のループが使い始めた値があるときは、そちらを優先して何もしない）
    if(!done.includes(MODEL_CHANGE.id)){done.push(MODEL_CHANGE.id);
      if(!this.blank&&canonical(this.cfg)===canonical(withDefaults(defaults))){const first=this.state.events.find(e=>(e.type==='predict'||e.type==='update')&&verGE(e.data?.race?.frozen?.version,MODEL_CHANGE.id));
        L.post=(L.post||[]).concat({kind:'model',prev:withDefaults(MODEL_CHANGE.prev),value:structuredClone(this.cfg),change:MODEL_CHANGE.change,since:first?first.seq-1:this.state.events.length,done:false,byVersion:MODEL_CHANGE.id}).slice(-50);
        L.metaLog=(L.metaLog||[]).concat({round:L.rounds||0,text:MODEL_CHANGE.change+'。変えた後の新しい結果で前の混ぜ方と比べます（後検証）'}).slice(-50)}}
    this.watchChanges();
  }
  // 7.0.0 一度だけ：3連複・穴専用をやめ、レースごとに方式と区分を判別して、全部のレースを予想する（利用者の指示）。前の買い方の、確かめ中の案と点検は、比べる相手が無くなったので終える
  houChange(){
    const L=this.state.loop,done=L.applied||(L.applied=[]);if(!this.hou||done.includes('7.0.0-方式'))return;done.push('7.0.0-方式');L.houAt=this.now();const n=(L.trials||[]).filter(t=>t.kind!=='model').length;L.trials=(L.trials||[]).filter(t=>t.kind==='model');for(const o of [L.scan,L.wander?.by])if(o){delete o.policy;delete o.buy}
    for(const a of L.post||[])if(!a.done&&a.kind!=='model')Object.assign(a,{done:true,ok:true,state:'比べられない',n:a.n||0});if(L.tenken)delete L.tenken;
    if(L.rounds)L.metaLog=(L.metaLog||[]).concat({round:L.rounds,text:'買い方を、作り直した（Ver.7.0.0・利用者の指示）。3連複の穴だけを買うのをやめ、レースごとに、区分（堅め・標準・荒れ）と方式（'+(this.sport?'単勝・複勝・':'')+'ワイドなど）を判別して、全部のレースを予想する。前の買い方の案'+n+'件は終え、新しい買い方の案を調べ始める'}).slice(-50);
  }
  // 7.4.0 一度だけ：1つのレースの中で方式を組み合わせる形に替えたので（利用者の指示、2027-01-02）、前の買い方の上で比べていた案は終え、はじめから調べ直す（混ぜると、何の違いを見ているのか分からなくなる）
  tanChange(){
    const L=this.state.loop,done=L.applied||(L.applied=[]);
    // 7.5.0 一度だけ：予想の案を、着順まで含めた外れ具合で比べるように変えた。前の物差しで調べた分は捨てて、調べ直す
    if(this.hou&&!this.sport&&!done.includes('7.5.0-物差し')){done.push('7.5.0-物差し');if(!this.blank){const n=(L.trials||[]).filter(t=>t.kind==='model').length;L.trials=(L.trials||[]).filter(t=>t.kind!=='model');for(const o of [L.scan,L.wander?.by])if(o)delete o.model;
      if(L.rounds)L.metaLog=(L.metaLog||[]).concat({round:L.rounds,text:'予想の案の比べ方を変えた（Ver.7.5.0）。前は「どの3人が来るか」だけで比べていた。3連単や2車単も使うので、「どの順で来るか」まで含めて比べる。着順の読みの数値5個も、ここで動かせるようにした。前の比べ方で確かめていた案'+n+'件は、調べ直す'}).slice(-50)}}
    // 7.8.0 一度だけ：見送りの線を作り直した（利用者の指示「見送りの基準の再構築」、2027-01-02）。前の線の上で比べていた買い方の案は終え、新しい線の上で調べ直す
    if(this.hou&&!this.sport&&!done.includes('7.8.0-見送り')){done.push('7.8.0-見送り');if(!this.blank&&done.includes('7.4.0-'+nameHou(RIN))){const n=(L.trials||[]).filter(t=>t.kind==='policy').length,P=policyDefaults,w=k=>Math.round(100*miSen(P,k));L.trials=(L.trials||[]).filter(t=>t.kind!=='policy');for(const o of [L.scan,L.wander?.by])if(o)delete o.policy;
      if(L.rounds)L.metaLog=(L.metaLog||[]).concat({round:L.rounds,text:'見送りの基準を作り直した（Ver.7.8.0・利用者の指示）。どれか1つでも当たる見込みが、3点なら'+w(3)+'％・2点なら'+w(2)+'％・1点なら'+w(1)+'％に届かないレースは見送る（前は、何点でも7％）。並び・得点・印・対戦・天気などの情報で見込みを直せるかも、毎レース見張る。前の線の上で調べていた案'+n+'件は終え、調べ直す'}).slice(-50)}}
    // 7.11.0 一度だけ：点数の上限をなくした（利用者の指示「点数も制限なし」）。上限3点の上で比べていた買い方の案は終え、調べ直す
    if(this.hou&&!this.sport&&!done.includes('7.11.0-点数')){done.push('7.11.0-点数');if(!this.blank&&done.includes('7.4.0-'+nameHou(RIN))){const n=(L.trials||[]).filter(t=>t.kind==='policy').length;L.trials=(L.trials||[]).filter(t=>t.kind!=='policy');for(const o of [L.scan,L.wander?.by])if(o)delete o.policy;
      if(L.rounds)L.metaLog=(L.metaLog||[]).concat({round:L.rounds,text:'1レースの点数の上限をなくした（Ver.7.11.0・利用者の指示）。1点ずつ足して、「当たって、使った額の'+policyDefaults.masu+'倍より多く戻る見込み」が、いちばん高くなった所で止める。上限3点の上で調べていた案'+n+'件は終え、調べ直す'}).slice(-50)}}
    const id='7.4.0-'+nameHou(RIN);if(!this.hou||this.sport||done.includes(id))return;done.push(id);if(this.blank)return;const n=(L.trials||[]).filter(t=>t.kind==='policy').length;L.trials=(L.trials||[]).filter(t=>t.kind!=='policy');for(const o of [L.scan,L.wander?.by])if(o)delete o.policy;
    for(const a of L.post||[])if(!a.done&&a.kind==='policy')Object.assign(a,{done:true,ok:true,state:'比べられない',n:a.n||0});
    if(L.rounds)L.metaLog=(L.metaLog||[]).concat({round:L.rounds,text:'買い方を、方式を組み合わせる形に替えた（Ver.7.4.0・利用者の指示）。当たると'+policyDefaults.honYen.toLocaleString('ja-JP')+'円以上になりそうな組を穴とし、いちばん頼れる選手を軸に決めて、3連単・3連複・2車単・2車複・ワイドから、1〜3点を選ぶ。どれか1つでも当たる見込みが'+Math.round(100*policyDefaults.miMin)+'％に届かないレースは見送る。前の買い方の上で調べていた案'+n+'件は終え、調べ直す'}).slice(-50);
  }
  // 変えた既定を「変えたことの点検」に載せる：変えた後の新しい結果で、前の値と比べる
  watchChanges(only=c=>!c.sport){
    if(this.hou){for(const c of DEFAULT_CHANGES)if(!this.state.loop.applied.includes(c.id))this.state.loop.applied.push(c.id);return} // 前の買い方の変数の変更は、もう点検しない（7.0.0）
    const L=this.state.loop,done=L.applied,own=withPolicyDefaults(sportOf(this)?.pol);
    for(const c of [...DEFAULT_CHANGES].filter(only).reverse()){
      if(done.includes(c.id))continue;done.push(c.id);const def=(c.sport?own:policyDefaults)[c.key];
      // 同じ変数を後の版でまた変えたときは、古い方は後検証に登録しない（6.10.0。新しい方の後検証の比べる相手を消さないため）
      if(DEFAULT_CHANGES.some(x=>x.key===c.key&&x.id!==c.id&&verGE(x.id,c.id)))continue;
      if(this.blank||canonical(this.pol[c.key])!==canonical(def))continue;
      // 利用者の運用でそろえる値（買う帯など）は、前の値に戻しても今と同じになるので、後検証に登録しない（6.15.0）
      if(canonical(withPolicyDefaults({...this.pol,[c.key]:structuredClone(c.prev)}))===canonical(this.pol))continue;
      L.trials=(L.trials||[]).filter(t=>{if(t.kind!=='policy')return true;const raw=t.value?.[c.key];if(raw==null||canonical(raw)===canonical(def))return true;
        if(canonical(raw)!==canonical(c.prev))return false;t.value={...t.value,[c.key]:structuredClone(def)};return true});
      // 後検証中のほかの変更は、この変数を新しい既定にそろえて比べる（変えた変数の分だけを見るため）
      for(const a of L.post||[])if(!a.done&&a.kind==='policy'&&a.prev)a.prev={...a.prev,[c.key]:structuredClone(def)};
      // 後検証の起点（6.7.1）：その版で最初に予想した時点（あとから登録しても、変えた後の結果をすべて数える）
      const first=this.state.events.find(e=>(e.type==='predict'||e.type==='update')&&verGE(e.data?.race?.frozen?.version||e.data?.frozen?.version,c.id)),since=first?first.seq-1:this.state.events.length;
      L.post=(L.post||[]).concat({kind:'policy',prev:withPolicyDefaults({...this.pol,[c.key]:structuredClone(c.prev)}),value:structuredClone(this.pol),change:c.change,since,done:false,byVersion:c.id}).slice(-50);
      L.metaLog=(L.metaLog||[]).concat({round:L.rounds||0,text:c.change+'。変えた後の新しい結果で前の既定と比べます（後検証）'}).slice(-50);
    }
  }
  verify(){
    let prev=GENESIS;
    for(const [i,ev] of this.state.events.entries()){
      if(ev.seq!==i+1||ev.prev!==prev||hashOf(ev)!==ev.hash)return {ok:false,at:i+1,message:(i+1)+'件目の記録が書き換えられています。'};
      prev=ev.hash;
    }
    return {ok:true,count:this.state.events.length,head:prev.slice(0,12)};
  }
  materialize(){
    this.races=new Map();this.hashiri=new Map();this.cfg=withDefaults(this.sport?{sport:this.sport}:defaults);this.pol=withPolicyDefaults(sportOf(this)?.pol);this.adoptions=[];this.resultSeq=new Map();this.closingSeq=new Map();this.learnSeq=0;this.taneEv=null;this.againEv=null;
    for(const ev of this.state.events)this.apply(ev);
  }
  // 出来事からレースを組み立てる。中身は写さず、出来事と同じものを指す（6.20.0。前は写しを作り、同じものを2つずつ持っていた）。
  //  出来事の中身は変えてはいけないので、レースの値を変えるときは新しい入れ物を作って差し替える。System.guard を入れると、出来事の中身を固めて、書き換えようとしたら止まる（試験で使う）
  static guard=false;
  apply(ev){
    const d=ev.data;if(System.guard)freeze(d);
    if(['import','result','result-fix','fill','adopt'].includes(ev.type)){this.learnSeq=ev.seq;if(d.result?.closing||d.closing)this.closingSeq.set(d.id,ev.seq)}
    if(ev.type==='tane')if(d.again)this.againEv=d;else if(ev.seq===1)this.taneEv=d;
    if(ev.type==='import')for(const r of d.races){if(!this.races.has(r.id)){const x=utsusu(r);if(r.result)x.result=tasuPays(r.result);this.races.set(r.id,x)}}
    if(d.race?.runs)for(const [k,L] of Object.entries(d.race.runs)){let m=this.hashiri.get(k);if(!m)this.hashiri.set(k,m=new Set());for(const x of L)m.add(x[0]+x[1])}
    if(ev.type==='predict'&&!this.races.has(d.race.id))this.races.set(d.race.id,utsusu(d.race));
    // 貼り直し：締切前に新しいオッズで予想し直す。前の予想は versions に残す（消さない）。
    // 朝の予想（7.0.0）：その日の全レースの判別を、1つの出来事にまとめて残す。選手の一覧などは入れない（小さくするため）。締切前に見直したら、update が置き換える
    //  again（7.1.0）：学び直したあとや、新しい版になったあとに、まだ締切前のレースを判別し直したもの。前の朝の予想は versions に残す
    if(ev.type==='asa')for(const x of d.races){const old=this.races.get(x.id);if(old&&!(d.again&&old.asa&&!old.result))continue;const [date,venue,round]=x.id.split('|'),cur=old&&utsusu(old,'versions'),versions=old?.versions||[];this.races.set(x.id,{id:x.id,...(this.sport?{sport:this.sport}:{}),source:'v5',asa:true,venue,date,round:+round,title:x.title||null,n:x.n,riders:[],odds:[],at:ev.at,close:x.close,groups:[],scratched:[],weather:null,...(x.ns?{ns:x.ns}:{}),fetched:{site:d.site,...(x.code?{code:x.code}:{})},frozen:{noOdds:true,...x.f,version:d.version,at:ev.at,cfg:d.cfg},...(old?{versions:[...versions,cur]}:{})})}
    if(ev.type==='update'){const r=this.races.get(d.race.id);if(r&&!r.result){const cur=utsusu(r,'versions'),x=utsusu(d.race),versions=r.versions||[];x.versions=[...versions,cur];this.races.set(r.id,x)}}
    if(ev.type==='result'){const r=this.races.get(d.id);if(r&&!r.result){r.result=tasuPays(d.result);this.resultSeq.set(d.id,ev.seq);activate(r)}}
    if(ev.type==='import')for(const r of d.races)if(r.result&&!this.resultSeq.has(r.id))this.resultSeq.set(r.id,ev.seq);
    if(ev.type==='result-fix'){const r=this.races.get(d.id);if(r){r.result=tasuPays(d.result);this.resultSeq.set(d.id,ev.seq);activate(r)}}
    // 補い（6.15.0）：後から取れた並び・着順・天候を足す。買い目・払戻・収支は変えない。すでにある値は上書きしない
    if(ev.type==='fill'){const r=this.races.get(d.id);if(r){
      if(d.groups?.length&&!hasLines(r))applyLines(r,d.groups);
      if(r.result&&d.finish?.length&&(this.sport?d.finish.length>(r.result.finish?.length||0):!(r.result.finish?.length>=3)))r.result.finish=d.finish;
      if(r.result&&d.weather?.sky&&!r.result.observedWeather)r.result.observedWeather={...d.weather};
      if(r.result&&d.closing&&!r.result.closing)r.result.closing=d.closing;
      if(r.result&&d.pays?.length&&!r.result.pays)r.result.pays=d.pays;
      if(r.result&&d.paysAdd?.length){const m=new Map(r.result.pays||[]);for(const [k,p] of d.paysAdd)if(!m.has(k))m.set(k,p);r.result.pays=[...m]}
      r.filled=ev.at}}
    if(ev.type==='adopt'){if(d.kind==='model')this.cfg=withDefaults(d.value);if(d.kind==='policy')this.pol=withPolicyDefaults({...(sportOf(this)?.pol||{}),...(d.hajime?{}:(sportOf(this)?x=>x:hou730)(newer650(d.value)))});this.adoptions.push({seq:ev.seq,at:ev.at,...d,value:undefined})}
  }
  append(type,data){
    if(!this.integrity.ok)throw Error('記録の書き換えが見つかったため、新しい記録を止めています。保存からの復元が必要です。');
    const ev={seq:this.state.events.length+1,at:this.now(),type,data,prev:this.state.events.at(-1)?.hash||GENESIS};
    ev.hash=hashOf(ev);this.state.events.push(ev);this.apply(ev);this.integrity={ok:true,count:ev.seq,head:ev.hash.slice(0,12)};
    return ev;
  }
  // 締切後のオッズから出す、払戻の見込みの物差し（yard.mjs）。入った順に1つずつ足す
  get yard(){const Y=this._yard||(this._yard={y:this.newYard(),n:0});while(Y.n<this.closed.length)Y.y.add(this.races.get(this.closed[Y.n++]));return Y.y}
  // 結果のあるレースを、ある買い方で買っていたら（policyOutcome）。同じ買い方は作り置きを使う
  outcome(pol){const c=this._out?.gen===this.gen?this._out:(this._out={gen:this.gen,by:new Map()}),k=canonical(pol);let o=c.by.get(k);
    if(!o){if(c.by.size>30)c.by.clear();o=policyOutcome(this.brain.derived,pol,[...this.races.values()].filter(settled).map(r=>r.id),this.start?startHist(this.tane0,pol):null,this.turn&&{from:this.turnId,hist:startHist(this.turn.T,pol)});c.by.set(k,o)}return o}
  // 計算の間に中身が変わらないように、結果のあるレースの写しを渡す
  frozenRaces(){return this.manabu().filter(settled).map(r=>utsusu(r))}
  // 日がたった記録を、束にまとめて縮めて持つ（7.2.0、shimau.mjs）。学んだ状態は、中身が同じなので、そのまま使える
  //  katazukeSteps：1つの束ごとに止まれる（計算の間も、画面や自動取得を待たせない）。katazuke：最後まで続けて行う。返り値：縮めた出来事の数
  *katazukeSteps(days=3){
    const day=new Date(Date.parse(this.now())+9*3600e3-days*864e5).toISOString().slice(0,10);
    yield* katazuke(this,day,kae=>{
      const S=this._steps;for(const [a,b] of kae){mitaUtsusu(a.frozen,b.frozen);const L=this.brain.derived.get(b.id)?.lite;if(L&&a.result&&L.result===a.result)L.result=b.result;this._views?.delete(b.id);this.maekara(a,b)}
      if(S)for(const [i,g] of S.sigs.entries()){const b=kae.get(g[0]);if(b&&sigOf(g[0]).every((x,k)=>x===g[k])){const s=S.sigs[i]=sigOf(b),c=this._yubi?.get(g);if(c)this._yubi.set(s,c)}}if(this.hou)this._yard=null});
  }
  katazuke(days=3){let n=0;for(const k of this.katazukeSteps(days))n+=k;return n}
  // 選手の一覧を見ないと分からない印は、1レースに1回だけ調べて覚えておく（7.2.0。画面を開くたびに、古いレースの一覧をひらかない）
  shirabe(r){if(this.sport)return {};const M=this._shirabe||(this._shirabe=new WeakMap()),k=shirushi(r,'riders');if(!k)return {};let v=M.get(k);if(!v)M.set(k,v={sz:r.riders.some(x=>x.sz),site:r.riders.some(x=>x.sz&&(x.sz.h||x.sz.p!=null||x.sz.w!=null))});return v}
  // 学ぶレース（時刻の順）。朝の予想だけのレース（7.0.0）は、選手の一覧を残していないので入れない（その分は、公式の成績のファイルで、7日ごとに全部のレースを学び直す）
  manabu(){const L=[];for(const r of this.races.values())if(!r.asa)L.push(r);return sortRaces(L)}
  // 学習の作り直し（6.18.0で、変わった所から後ろだけにした）。
  //  前は、予想1件・結果1件のたびに、過去の全レースを初めから学び直していた。レースが増えるほど重くなり、数週間で追いつかなくなる作りだった。
  //  今は、途中の状態の写しをいくつか取っておき、変わったレースより前の写しから続きだけを計算する。答えは、初めから全部を計算したときと同じになる（試験で確かめている）。
  //  どこが変わったかは、レースの中身（結果・並び・オッズなど）を1つ前と比べて自動で見つける。予想の方式や買い方の値が変わったときは、初めから作り直す
  rebuild(){
    const list=this.manabu(),key=this.stepKey(list),T=taneFor(this.taneEv,this.sport,list),A=againFor(this.againEv,this.sport),sigs=list.map(sigOf);this.tane0=T;this.tane=A||T;this.start=T?B=>plant(B,T):null;
    // 学び直し（6.56.0）：turn＝切り替える所。mk＝そこから先の最初のレースの番号
    this.turn=A?{T:A,until:A.until,go:B=>plant(B,A)}:null;const mk=A?list.findIndex(r=>r.date>A.until):-1;this.turnId=mk<0?null:list[mk].id;
    let S=this._steps;if(!S||S.key!==key)S={key,sigs:[],at:new Map()};
    let same=0;while(same<sigs.length&&same<S.sigs.length&&sigs[same].every((x,i)=>x===S.sigs[same][i])){sigs[same]=S.sigs[same];same++}
    this.gapCache=undefined;
    // 締切後のオッズがそろったレース（入った順）
    this.closed??=[];this._closed??=new Set();
    const add=list.filter(r=>this.ended(r)&&!this._closed.has(r.id)).sort((a,b)=>this.endSeq(a.id)-this.endSeq(b.id));for(const r of add){this.closed.push(r.id);this._closed.add(r.id)}
    if(this.brain&&this._steps===S&&same===sigs.length&&same===S.sigs.length)return;
    if(!this.brain||!S.sigs.length||list.slice(same).some(settled))this.gen=(this.gen||0)+1; // 作り置き（見比べ・試算）を作り直す目印：結果のあるレースの計算が変わったとき
    let from=0;for(const n of S.at.keys()){if(n>same)S.at.delete(n);else if(n>from)from=n}
    const B=from?copyBrain(S.at.get(from)):newBrain({cfg:this.cfg,pol:this.pol,start:this.start}),keep=stepsFor(list.length);
    for(let i=from;i<list.length;i++){if(keep.has(i)&&!S.at.has(i))S.at.set(i,copyBrain(B));if(i===mk)this.turn.go(B);learnOne(B,list[i])}
    if(A&&mk<0)this.turn.go(B); // まだ、そこから先のレースが無い
    for(const n of S.at.keys())if(!keep.has(n))S.at.delete(n);
    S.sigs=sigs;this._steps=S;this.brain=B;this.rebuilt={races:list.length,from,ran:list.length-from};
  }
  // 同じ日・同じ場の、前後のレースの間隔（分）。記録にある締切時刻から求める（人が決めた値は使わない）。
  roundGap(){
    if(this.gapCache!==undefined)return this.gapCache;
    const by=new Map();
    for(const r of this.races.values()){const at=r.close||r.result?.officialClose;if(!at)continue;const k=r.venue+'|'+r.date;(by.get(k)||by.set(k,[]).get(k)).push({round:r.round,t:Date.parse(at)})}
    const gaps=[];
    for(const list of by.values()){list.sort((a,b)=>a.round-b.round);for(let i=1;i<list.length;i++){const dr=list[i].round-list[i-1].round;if(dr>0)gaps.push((list[i].t-list[i-1].t)/dr/60e3)}}
    gaps.sort((a,b)=>a-b);
    return this.gapCache=gaps.length?gaps[Math.floor(gaps.length/2)]:null;
  }
  // 締切時刻：公式が分かればそれを、無ければ同じ日・同じ場のレースの締切と間隔から推定する（推定は表示と天候にだけ使う）。
  closeOf(r){
    if(r.close)return {at:r.close,basis:'公式'};
    if(r.result?.officialClose)return {at:r.result.officialClose,basis:'公式'};
    const gap=this.roundGap();
    const same=gap==null?[]:[...this.races.values()].filter(x=>x.id!==r.id&&x.venue===r.venue&&x.date===r.date).map(x=>({round:x.round,at:x.close||x.result?.officialClose})).filter(x=>x.at);
    if(same.length){
      const k=same.sort((a,b)=>Math.abs(a.round-r.round)-Math.abs(b.round-r.round))[0];
      return {at:new Date(Date.parse(k.at)+(r.round-k.round)*gap*60e3).toISOString(),basis:'推定'};
    }
    // その日の結果がまだ無いとき：同じ場・同じRの、直近3日の公式締切の時刻（同じ開催は時刻が同じことが多いが、ずれる日もある）
    for(let d=1;d<=3;d++){
      const day=new Date(Date.parse(r.date+'T00:00:00Z')-d*864e5).toISOString().slice(0,10);
      const p=[...this.races.values()].find(x=>x.venue===r.venue&&x.round===r.round&&x.date===day&&x.result?.officialClose);
      if(p)return {at:new Date(Date.parse(p.result.officialClose)+d*864e5).toISOString(),basis:'前日'};
    }
    return null;
  }

  // 貼り付け：出走表とオッズ表なら予想、結果表なら照合。何の表かは自動で見分ける。
  async paste(text){
    if(!this.integrity.ok)throw Error('記録の書き換えが見つかったため、止めています（'+this.integrity.message+'）。保存からの復元が必要です。');
    const s=norm(text||'').replace(/\r/g,'');
    if(!s.trim())throw Error('貼り付け欄が空です。');
    if(/払戻金\s*\d{4}\//.test(s))return this.results(s);
    if(/競輪\s+(出走表|オッズ表)詳細/.test(s))return this.cards(s);
    throw Error((this.hou&&!this.sport?'出走表':'出走表・オッズ表')+'（チャリロト）か、結果表（KEIRIN.JP）のページ全体を貼り付けてください。');
  }
  async cards(s){
    const now=this.now(),today=jst(now).slice(0,10);
    for(const [id] of Object.entries(this.state.drafts))if(id.slice(0,10)<today)delete this.state.drafts[id];
    const pages=splitPages(s),touched=new Set(),items=[];
    // 7.11.0（利用者の指示「オッズや市場の参照とこも除外」）：競輪は、出走表だけで予想する。オッズ表が貼られても、読まない
    const hyou=this.hou&&!this.sport;if(hyou&&!pages.some(p=>p.kind==='出走表'))throw Error('オッズ表は使いません。チャリロトの「出走表詳細」のページを貼ってください。');
    //  オッズ表のページからは、いちばん上の見出し（レースの格）だけを使う。無ければ、格は「分からない」として予想する
    const midashi=new Map(hyou?pages.filter(p=>p.kind!=='出走表').map(p=>[p.id,p.body.split('\n').filter(l=>/年.*日/.test(l)&&/\d{1,2}R/.test(l)&&l.length<80).slice(0,3).join('\n')]):[]);
    for(const p of pages){if(hyou&&p.kind!=='出走表')continue;const d=(this.state.drafts[p.id]??={});d[p.kind]=p;delete d._error;touched.add(p.id)}
    // 6.3.1：出走表とオッズ表がそろっているのに予想になっていない受け取り途中（前に読み取りで止まったもの）も、ここでもう一度試す
    for(const [id,d] of Object.entries(this.state.drafts))if(d['出走表']&&(hyou||d['オッズ表'])&&!d._error)touched.add(id);
    for(const id of touched){
      const dr=this.state.drafts[id];
      // 1レースずつ試す（1つのレースで読み取れなくても、ほかのレースは止めない）。読み取れなかったページは受け取り途中から外し、理由を残す
      try{
      const old=this.races.get(id);
      if(old){
        // 締切前の貼り直し：オッズ表が新しければ、最新のオッズで予想し直す（前の予想も記録に残る）
        // 断るのは公式の締切が分かっていて過ぎたときだけ。推定の締切は外れることがあるので、受け付けて注意を出す（数えるかは結果が出た時に公式の締切で決める）。
        const c=this.closeOf(old),past=c&&c.basis==='公式'&&Date.parse(now)>=Date.parse(c.at);
        if(old.result||(hyou?!dr['出走表']:!dr['オッズ表'])||(!dr['出走表']&&!zenbun(old.sourcePages))||past){delete this.state.drafts[id];items.push({id,state:past&&!old.result?'締切後':'記録済み',race:this.view(old)});continue}
      }
      if(!old&&(!dr['出走表']||!hyou&&!dr['オッズ表'])){items.push({id,state:'待ち',need:dr['出走表']?'オッズ表':'出走表',label:label(dr['出走表']||dr['オッズ表'])});continue}
      const cardPage=dr['出走表']||{...dr['オッズ表'],kind:'出走表',body:old.sourcePages.card};
      const base=readRace(cardPage,hyou?null:dr['オッズ表'],now,midashi.get(id)||'');
      items.push(await this.fromBase(base,old,now));delete this.state.drafts[id];
      }catch(e){
        const d=this.state.drafts[id],msg=e.message,bad=/オッズ/.test(msg)?'オッズ表':/出走表|周回予想/.test(msg)?'出走表':null;
        if(d){if(bad)delete d[bad];if(!d['出走表']&&!d['オッズ表'])delete this.state.drafts[id];else d._error=msg}
        items.push({id,state:'読み取れない',error:msg,need:bad,label:id.replace(/\|/g,' ')});
      }
    }
    return {kind:'予想',items};
  }
  // 予想の記録（貼り付けと自動取得で共通）：読み取った出走表とオッズから予想し、予想（初めて）か予想し直し（締切前の新しいオッズ）として記録する
  async fromBase(base,old,now,extra={},forms=null){
    const id=base.id,card=readCard(base.sourcePages.card),byN=new Map(card.riders.map(r=>[r.n,r]));
    // 照らし合わせ（6.9.1）：貼り付け（チャリロト）と自動取得（Kドリームス）の両方があるレースは、出走表の値を比べる（自動取得の読み取りの確かめ）
    const cross=old&&!!old.fetched!==!!extra.fetched?crossCheck(old,{...base,lines:card.groups},byN,extra.fetched?'自動取得':'貼り付け'):null;
    // オッズが同じでも、前に無かった並び（6.15.0）・3連単のオッズ（6.17.0）が読めたときは予想し直す
    if(old&&base.odds.length&&canonical(base.odds)===canonical(old.odds)&&!(card.groups?.length&&!hasLines(old))&&!(extra.tan&&!old.tan))return {id,state:'記録済み',race:this.view(old),cross};
    return this.fix(await this.raceFrom(base,old,now,{...extra,...(cross?{crossCheck:cross}:{})},forms,card),old,now,cross);
  }
  // 読み取った出走表から、予想する形のレースを作る（7.1.0で、朝の予想でも使えるように分けた）
  async raceFrom(base,old,now,extra={},forms=null,card=readCard(base.sourcePages.card)){
    const byN=new Map(card.riders.map(r=>[r.n,r])),race={id:base.id,source:'v5',venue:base.venue,date:base.date,round:base.round,grade:base.grade,div:base.div,...(base.shumoku?{shumoku:base.shumoku}:{}),
      riders:base.riders.map(r=>({...(byN.get(r.n)||{}),...r,team:r.team,...(forms?.get(r.n)||{})})),odds:base.odds,at:now,close:base.close,
      // 欠車の選手は並び（ライン）からも外す
      groups:(card.groups||[]).map(g=>Array.isArray(g)?g.filter(n=>base.riders.some(r=>r.n===+n)):g).filter(g=>!Array.isArray(g)||g.length),
      scratched:base.scratched||[],weather:null,sourcePages:extra.fetched&&this.hou?mijikaku(base.sourcePages):base.sourcePages,...extra};
    // 今の取り込みに並びが無く、前の取り込みにはあるとき（同じ選手のとき）は、前の並びを使う（6.15.0。前は並びの無い方で上書きしていた）
    if(!race.groups.length&&hasLines(old)){const g=old.groups.map(x=>x.map(Number).filter(n=>race.riders.some(r=>r.n===n))).filter(x=>x.length),f=g.flat();if(f.length===race.riders.length)applyLines(race,g)}
    const est=this.closeOf(race);
    race.weather=await this.weather(base.venue,est?.at||null);
    for(const r of race.riders){for(const k of ['score','win','top2','top3'])if(byN.get(r.n)?.[k]===null)r[k]=null}
    return race;
  }
  // 選んだ理由（6.68.0の競馬の「予想の根拠」を、7.0.0で全部の競技に広げた。riyu.mjs）：選んだ組に入っている人（艇・馬）の、ほかより良いと見た所。出せなくても、予想は止めない
  //  原因の取り込み（7.11.0、genin.mjs）：前のレースから覚えたことで、見込みを上げ下げした選手。[番号, 上げ下げ（対数）]。小さいものは出さない
  oboeta(race){if(!this.hou||this.sport)return null;try{const L=race.riders.map(x=>[+x.n,+this.brain.genin.naoshi(race,x).toFixed(3)]).filter(x=>Math.abs(x[1])>=.03).sort((a,b)=>b[1]-a[1]);return L.length?L:null}catch{return null}}
  konkyo(race,f){if(!this.hou)return null;const ns=[...new Set((f.tickets||[]).flatMap(t=>carsOf(t.k)))].sort((a,b)=>a-b);if(!ns.length||!race.riders?.length)return null;try{return riyu(this.brain,race,ns)}catch{return null}}
  // 同じ版・同じ模型/選定設定の、予想時点より前に確定した実績だけで判定する（仮想予想とは別）。
  gate(f,now){if(this.sport||!this.hou)return null;const policy=sha256(MI_POLICY_ID+'|'+canonical(this.cfg)+'|'+canonical(this.pol));return reviewGate(this.races.values(),policy,now,f,this._skipAudit||(this._skipAudit={}),loopParams(this.state.loop.params).measure.boot)}
  // 予想して、出来事として記録する（競輪・オート共通）
  fix(race,old,now,cross=null){
    const id=race.id,f=this.trim(predict(this.brain,race));
    // 7.0.0（利用者の決まり「レースごとに、方式や区分の判別を、毎回、必ず行って、予想します」）：判別がそろっていない予想は、記録しない
    if(this.hou&&(!sorotta(f)||!this.sport&&!validPointStudy(f)&&!validSkip(f)))throw Error(label(race)+'：区分と方式を判別できなかったので、記録しませんでした。');
    const why=this.konkyo(race,f),oboe=this.oboeta(race),gate=this.gate(f,now);race.frozen={...f,...(oboe?{oboe}:{}),...(gate?{reviewGate:gate}:{}),version:VERSION,at:now,cfg:sha256(canonical(this.cfg)).slice(0,12),...(this.hou?{}:{ooda:this.ooda(race,f)}),...(why?{why}:{})};
    this.append(old?'update':'predict',{race});this.rebuild();
    const after=this.races.get(id),cc=this.closeOf(after),maybeLate=old&&(!cc||Date.parse(now)>=Date.parse(cc.at));
    return {id,state:old?'更新':'予想',maybeLate,closeGuess:cc?{at:cc.at,basis:cc.basis}:null,race:this.view(after),cross};
  }
  // 判別だけをする（記録はしない）。区分・方式・組がそろわなければ null
  handan(r){try{const f=this.trim(predict(this.brain,r));return sorotta(f)&&(this.sport||validPointStudy(f)||validSkip(f))?f:null}catch{return null}}
  // 朝の予想（7.0.0、競艇・競馬）：その日の全レースの判別を、1つの出来事にまとめて残す。list：[{r：本体のレース, f：判別（無ければ、ここで出す）}]。もう予想のあるレースと、締切を過ぎたレースは入れない。前の買い方（7.0.0より前）で決めたレースは、新しい判別で決め直す
  //  again（7.1.0）：朝の予想だけのレースを、いまの学びで判別し直す。方式・組・区分のどれかが変わったレースだけを残す
  yosouAsa(list,site=null,again=false){
    if(!this.integrity.ok)throw Error('記録の書き換えが見つかったため、止めています（'+this.integrity.message+'）。');
    const now=this.now(),out=[],mae=[];for(const {r,f=this.handan(r)} of list){const old=this.races.get(r.id);if(!f||!this.sport&&!validPointStudy(f)&&!validSkip(f)||Date.parse(now)>=Date.parse(r.close))continue;const gate=this.gate(f,now),hide=x=>x?.reviewGate?.decision==='見送り';if(again){const g=old?.frozen;if(!old?.asa||old.result||g.type===f.type&&hide(g)===(gate?.decision==='見送り')&&g.tickets.map(t=>t.k).join()===f.tickets.map(t=>t.k).join()&&g.hou===f.hou&&(this.sport||validSkip(g)&&validSkip(f)||validPointStudy(g)&&g.tickets.map(t=>t.band).join()===f.tickets.map(t=>t.band).join()))continue}else if(old){if(!old.result&&!isHou(old.frozen))mae.push([r,old]);continue}const {noOdds,lead,...g}=f;if(gate)g.reviewGate=gate;void noOdds;void lead;const ns=r.riders.map(x=>+x.n);out.push({id:r.id,close:r.close,title:r.title||null,n:r.riders.length,...(!this.sport&&ns.some((n,i)=>n!==i+1)?{ns}:{}),...(r.fetched?.code?{code:r.fetched.code}:{}),f:g})}
    if(out.length)this.append('asa',{site,version:VERSION,cfg:sha256(canonical(this.cfg)).slice(0,12),...(again?{again:true}:{}),races:out});for(const [r,old] of mae)this.fix({...r,at:now},old,now);return [...out.map(x=>x.id),...mae.map(([r])=>r.id)];
  }
  // 自動取得（6.9.0）：Kドリームスの出走表とオッズで予想する（記録の形は貼り付けと同じ。締切後・結果の出たレースは受け付けない）
  async autoRace(card,odds,ref={}){
    if(!this.integrity.ok)throw Error('記録の書き換えが見つかったため、止めています（'+this.integrity.message+'）。');
    const now=this.now(),id=[card.date,card.venue,card.round].join('|'),old=this.races.get(id);
    if(old?.result)return {id,state:'記録済み',race:this.view(old)};
    if(!card.close)throw Error(label({date:card.date,venue:card.venue,round:card.round})+'：投票締切の時刻を読み取れません。');
    if(Date.parse(now)>=Date.parse(card.close)||jst(now).slice(0,10)>card.date)return {id,state:'締切後',race:old?this.view(old):null};
    // 6.44.0：レースと組は予想だけで決めるので、オッズは無くてよい
    if(!this.pol.noOdds&&!odds?.odds?.length)return {id,state:'発売前'};
    if(odds?.missing?.length)throw Error(label({date:card.date,venue:card.venue,round:card.round})+'：3連複のオッズがそろっていません（'+(odds.need-odds.missing.length)+'/'+odds.need+'組）。');
    const active=card.riders.filter(r=>!r.scratched);
    if(active.length<5)return {id,state:'対象外',reason:'欠車で'+active.length+'車'};
    // 近走（6.31.0）：1走ずつの記録は初めての予想のときだけ、まだ持っていない分を足す。予想に使う2つの数は、毎回付ける
    const runs=old&&!old.asa?null:hashiriNew(active,card.date,card.venue,this.hashiri),forms=formsOf(card,active);
    return this.fromBase(fetchedBase(card,odds,ref,now),old,now,{...(runs?{runs}:{}),fetched:{site:SITE,code:ref.code||null,oddsAt:odds?.at||null},...(odds?.tan?.p?{tan:{p:odds.tan.p,votes:odds.tan.votes??null,at:now}}:{})},forms);
  }
  // 競輪の、朝の予想（7.1.0）：締切の1時間前を待たずに、その日の全部のレースを判別して残す。list：[{card,ref}]（読み取った出走表と、その番号）
  //  答え：残したレースの番号と、判別に使ったレース（選手の一覧つき。くわしい中身を見せるときに使う。記録には入れない）
  //  again（7.2.0）：締切の60分前の確かめ。朝の予想だけのレースを、新しい出走表で判別し直す。方式・組・区分のどれかが変わったときだけ、記録に足す
  async autoAsa(list,again=false){
    if(!this.integrity.ok)throw Error('記録の書き換えが見つかったため、止めています（'+this.integrity.message+'）。');
    const now=this.now(),out=[],saki=[];
    for(const {card,ref={}} of list){const active=card.riders.filter(r=>!r.scratched),old=this.races.get([card.date,card.venue,card.round].join('|'));if(old&&!(again&&old.asa&&!old.result)||!card.close||Date.parse(now)>=Date.parse(card.close)||active.length<5)continue;
      try{(old?saki:out).push({r:await this.raceFrom(fetchedBase(card,null,ref,now),null,now,{fetched:{site:SITE,code:ref.code||null}},formsOf(card,active))})}catch{}}
    const ids=[...(out.length?this.yosouAsa(out,SITE):[]),...(saki.length?this.yosouAsa(saki,SITE,true):[])];return {ids,races:[...out.map(x=>x.r).filter(r=>ids.includes(r.id)),...saki.map(x=>x.r)].map(({sourcePages,...r})=>{void sourcePages;return r})};
  }
  // 自動取得の結果（6.9.0）：着順と3連複の払戻で照合する（KEIRIN.JPの結果表と同じ決め方。同着・返還も同じ）
  autoResult(id,res){
    const race=this.races.get(id);if(!race)return {id,state:'記録なし'};
    if(race.result)return {id,state:'照合済み',race:this.view(race)};
    if(res.state!=='確定')return {id,state:'待ち'};
    const at=this.now(),c=this.closeOf(race),close=c?.basis==='公式'?c.at:null;
    if(!close)throw Error(label(race)+'：公式の締切が分からないため、照合できません。');
    if(Date.parse(at)<Date.parse(close))return {id,state:'待ち'};
    const placed=res.finish||[],ranks=placed.map(f=>f.rank).filter(x=>/^\d+$/.test(x)),tie=new Set(ranks).size<ranks.length;
    const pays=(res.trio||[]).map(p=>({k:comboKey(p.k),pay:+p.pay}));
    const top3=[...new Set(placed.filter(f=>/^\d+$/.test(f.rank)&&+f.rank<=3).map(f=>f.n))].sort((a,b)=>a-b);
    const refund=res.cancelled||res.trioState==='refund'||res.trioState==='not_offered'||res.trioState==='special';
    const deadheat=!refund&&pays.length>1;
    if(deadheat)for(const p of pays)if(!hasCombo(race,p.k)||!(p.pay>=100)||(ranks.length>=3&&!p.k.split('-').map(Number).every(n=>top3.includes(n))))throw Error(label(race)+'：同着の3連複（'+p.k+'）を着順と照合できません。');
    const tieButOne=!refund&&tie&&pays.length===1&&top3.length===3&&top3.join('-')===pays[0].k;
    const special=refund||(!deadheat&&!tieButOne&&tie);
    if(!special&&!deadheat){
      if(pays.length!==1)throw Error(label(race)+'：3連複の払戻を確かめられません。');
      if(!hasCombo(race,pays[0].k)||!(pays[0].pay>=100))throw Error(label(race)+'：3連複の車番または払戻金額を確かめられません。');
      // 着順が読めたときは、上位3車と払戻の組が合うことを確かめる（6.10.3：着順が読めないときは、払戻の組で決める）
      if(ranks.length>=3){const top=tieButOne?top3:[1,2,3].map(k=>placed.find(f=>+f.rank===k)?.n);
        if(top.includes(undefined)||new Set(top).size!==3||[...top].sort((a,b)=>a-b).join('-')!==pays[0].k)throw Error(label(race)+'：着順の上位3車と3連複 '+pays[0].k+' が合わないため保留しました。')}
    }
    const first=race.versions?.length?race.versions[0].at:race.at,late=Date.parse(first)>=Date.parse(close);
    const result={at,officialClose:close,finish:placed.map(f=>({rank:f.rank,n:f.n,...(f.sa?{sa:f.sa}:{}),...(f.ag?{ag:f.ag}:{}),...(f.km?{km:f.km}:{})})),observedWeather:res.weather||null,source:SITE,
      raw:(SITE+'：着順 '+placed.map(f=>f.rank+'着'+f.n).join(' ')+'／3連複 '+(pays.map(p=>p.k+' '+p.pay+'円').join(' ')||res.trioState)).slice(0,4000),
      kind:late||special?'excluded':deadheat?'deadheat':'normal',reason:late?'締切後の取込':special?(refund?'返還・中止等':'同着・返還等'):deadheat?'同着':null};
    if(result.kind==='normal'){result.k=pays[0].k;result.pay=pays[0].pay}
    if(result.kind==='deadheat')result.wins=pays.map(p=>({k:p.k,pay:p.pay}));
    if(!special&&!late&&res.pays?.length)result.pays=res.pays; // ほかの方式の払戻（7.0.0）
    if(closingOK(res.closing,winsOf(result)))result.closing=res.closing;
    this.append('result',{id,result});this.rebuild();
    return {id,state:'照合',race:this.view(this.races.get(id))};
  }
  // 後から補う（6.15.0）：並び（出走表の項目）や着順（結果の項目）が抜けているレースに、後で取れた値を足す。list：[{id,groups,finish,weather,trio}]
  //  足すのは、出走した選手と車番がぴったり合う並びと、記録した払戻の組と上位3着が合う着順だけ（推定で埋めない）。払戻が記録と違うときは足さずに知らせる
  // 方式の払戻が後から公開された場合、確定済み3連複・着順との同一性を確かめ、既存記録に追記。
  fillPayout(id,next){
    const r=this.races.get(id),add=verifiedPayoutAdd(r?.result,next);if(!add.length)return false;
    this.append('fill',{id,source:next.source||SITE,paysAdd:add,...((r.result.finish?.length||0)<3?{finish:next.finish}:{})});this.rebuild();return true;
  }
  autoFill(list){
    if(!this.integrity.ok)throw Error('記録の書き換えが見つかったため、止めています（'+this.integrity.message+'）。');
    const out=[];
    for(const {id,groups,finish,weather,trio,closing,pays:hoka} of list||[]){
      const r=this.races.get(id);if(!r){out.push({id,added:[],why:'記録なし'});continue}
      const d={id,source:SITE},added=[],cars=r.riders.map(x=>+x.n);let why=null;
      if(!hasLines(r)&&groups?.length){const g=groups.map(x=>x.map(Number)),f=g.flat();
        if(f.length===cars.length&&new Set(f).size===f.length&&cars.every(n=>f.includes(n))){d.groups=g;added.push('並び')}else why='並びの車番が合わない'}
      const w=winsOf(r.result),fin=(finish||[]).filter(f=>cars.includes(+f.n)),ranks=fin.filter(f=>/^\d+$/.test(f.rank));
      if(w.length&&!(r.result.finish?.length>=3)&&ranks.length>=3){
        const top=new Set(ranks.filter(f=>+f.rank<=3).map(f=>+f.n)),pays=(trio||[]).map(t=>({k:comboKey(t.k),pay:+t.pay}));
        if(pays.length&&!(pays.length===w.length&&pays.every(p=>w.some(x=>x.k===p.k&&+x.pay===p.pay))))why='払戻が記録と違う';
        else if(!w.every(x=>x.k.split('-').every(n=>top.has(+n))))why='着順の上位3車と払戻の組が合わない';
        else{d.finish=fin.map(f=>({rank:String(f.rank),n:+f.n,...(f.sa?{sa:f.sa}:{}),...(f.ag?{ag:f.ag}:{}),...(f.km?{km:f.km}:{})}));added.push('着順');if(!r.result.observedWeather&&weather?.sky)d.weather={sky:weather.sky,wind:weather.wind??null}}
      }
      if(w.length&&!r.result.closing&&closingOK(closing,w)){d.closing=closing;added.push('締切後のオッズ')}
      // ほかの方式の払戻（7.0.0）：着順と合うものだけ
      if(r.result?.kind==='normal'&&hoka?.length&&trio?.length===1){const p=trio[0],add=verifiedPayoutAdd(r.result,{kind:'normal',k:comboKey(p.k),pay:+p.pay,finish:finish||[],pays:hoka});if(add.length){d.paysAdd=add;added.push('払戻')}}

      if(added.length)this.append('fill',d);
      out.push({id,added,why,left:lacksOf(this.races.get(id))});
    }
    if(out.some(x=>x.added.length))this.rebuild();
    return out;
  }
  results(s){
    const at=this.now(),pages=resultPages(s),items=[],hist=[...this.races.values()];
    const found=[],fixes=[],fills=[],seen=new Set();
    for(const [i,page] of pages.entries()){
      try{
        const {race,result}=officialResult(page,hist,at);
        if(seen.has(race.id))throw Error('同じレースが重複しています。');seen.add(race.id);
        if(race.result){
          const o=race.result;
          const same=o.kind===result.kind&&o.k===result.k&&o.pay===result.pay&&JSON.stringify(o.wins||null)===JSON.stringify(result.wins||null);
          // 同じ場・同じレース番号で、別の日のレースが結果待ちなら、そちらを伝える（前日の結果詳細をコピーしてしまったとき）
          if(same){
            // 旧方式の払戻待ちを手で再照合：元の確定記録を置換せず、同一結果の追加分だけ追記する。
            if(!this.sport&&isHou(race.frozen)&&!imaNo(race.frozen)&&o.kind==='normal'&&!haraiAri(o,race.frozen.tickets)){
              const pays=haraiText(result.raw),known=new Map(o.pays||[]),add=verifiedPayoutAdd(o,{...result,pays});
              if(pays.some(([k,p])=>known.has(k)&&known.get(k)!==p))throw Error(label(race)+'：既存の払戻と異なるため保留しました。');
              if(add.length){fills.push({race,add,finish:result.finish});continue}
            }
            const other=hist.find(r=>!r.result&&r.venue===race.venue&&r.round===race.round&&r.date!==race.date);
            items.push({id:race.id,state:'照合済み',race:this.view(race),other:other?label(other):null});continue}
          // 前の版で「同着・返還等」として対象外にしたものを、同着の払戻で読み直したときだけ訂正する（記録は追記で残る）
          if(o.kind==='excluded'&&o.reason==='同着・返還等'&&result.kind!=='excluded'){fixes.push({race,result});continue}
          throw Error(label(race)+'：登録済みの結果と異なるため保留しました。');
        }
        found.push({race,result});
      }catch(e){throw Error((pages.length>1?(i+1)+'件目で全件保留。':'')+e.message)}
    }
    for(const {race,result} of found){
      const {raw,...keep}=result;
      this.append('result',{id:race.id,result:{...keep,raw:raw?.slice(0,4000)}});
    }
    for(const {race,result} of fixes){
      const {raw,...keep}=result;
      this.append('result-fix',{id:race.id,result:{...keep,raw:raw?.slice(0,4000)},note:'前の版は同着を対象外としていたため、同着の払戻で読み直して訂正'});
    }
    for(const {race,add,finish} of fills)this.append('fill',{id:race.id,source:'手動再照合',paysAdd:add,...((race.result.finish?.length||0)<3?{finish}:{})});
    if(found.length||fixes.length||fills.length)this.rebuild();
    for(const {race} of found)items.push({id:race.id,state:'照合',race:this.view(this.races.get(race.id))});
    for(const {race} of fixes)items.push({id:race.id,state:'訂正',race:this.view(this.races.get(race.id))});
    for(const {race} of fills)items.push({id:race.id,state:'払戻補完',race:this.view(this.races.get(race.id))});
    return {kind:'結果',items};
  }
  importV4(json){
    const {races,skipped}=fromV4(json),fresh=races.filter(r=>!this.races.has(r.id));
    if(fresh.length){this.append('import',{from:'Ver.4',races:fresh});this.rebuild()}
    return {added:fresh.length,same:races.length-fresh.length,skipped};
  }
  ooda(race,f){
    const w=race.weather,c=this.closeOf(race),before=c?Math.round((Date.parse(c.at)-Date.parse(this.now()))/60e3):null,K=kotobaOf(race);
    // 走る場所の様子：オート＝走路、競艇＝風と波（展示の前は、まだ分からない）、競馬＝馬場、競輪＝天候
    const ba=!this.sport?'天候 '+(w?.sky?w.sky+'／風'+(w.wind??'—')+'m（'+(/予報/.test(w.source||'')?'予報':w.source)+'）':'不明'):this.sport==='fune'?(w?.wind!=null?'風'+w.wind+'m'+(w.wave!=null?'・波'+w.wave+'cm':''):'展示の前'):this.sport==='keiba'||this.sport==='chihou'?'馬場 '+(race.going||'まだ分からない'):'走路 '+(race.track||'不明');
    return {
      観察:race.riders.length+K.no+'の'+K.hyo+(f.noOdds?'（オッズは見ない）':'・全'+race.odds.length+'組のオッズ')+(f.votes!=null?'（票数'+f.votes.toLocaleString('ja-JP')+'票）':'')+(before!=null?'・締切'+(before<120?before+'分':Math.floor(before/60)+'時間'+(before%60?before%60+'分':''))+'前'+(c.basis==='推定'?'（推定）':c.basis==='前日'?'（前日の時刻から推定）':''):'')+'・'+ba+'・学習済み'+f.learned+'R',
      状況判断:(f.noOdds?(f.by==='混戦度'?'まだ記録が少ないので、予想の散らばりで見る':'穴の組のどれかが来る見込み'+Math.round(100*f.are)+'%'+(f.bounds[1]>0?'（境目 '+Math.round(100*f.bounds[1])+'%以上、'+f.basis+'）':''))+' → '+(f.type!=='荒れ'?'買わない':f.by!=='混戦度'&&!(f.bounds[1]>0)?'うまみの大きいレースとして選んで買う':'「荒れ」と見て買う'):f.by==='穴の狙いやすさ'?'穴の狙いやすさ（買う組の見込みと来やすさ）'+f.value.toFixed(2)+(f.are!=null?'・荒れる見込み'+Math.round(100*f.are)+'%':'')+' → '+(f.type==='荒れ'?'「荒れ」と見て買う':'買わない')+'（境目 '+f.bounds[1].toFixed(2)+'以上、'+f.basis+'）':f.by==='荒れの見込み'?'荒れの見込み（結果が荒れ寄りになる確率）'+Math.round(100*f.value)+'% → '+(f.type==='荒れ'?'「荒れ」と見る':'荒れないと見る')+'（境目 '+Math.round(100*f.bounds[1])+'%以上、'+f.basis+'）':f.by==='1番人気の配当'?'1番人気の配当'+yenOf(f.value)+' → 区分「'+f.type+'」（境目 '+f.bounds.map(yenOf).join('・')+'、'+f.basis+'）':(f.by==='荒れ具合'?'結果の荒れ具合の見込み'+f.value.toFixed(3):'混戦度'+f.h.toFixed(3))+' → 区分「'+f.type+'」（境目 '+f.bounds.map(x=>x.toFixed(3)).join('〜')+'、'+f.basis+'）')+(f.drift!=null&&f.drift<1?'。締切までにオッズが'+f.drift.toFixed(2)+'倍まで下がる見込み（これまでの結果から）':''),
      意思決定:f.outOfScope?'荒れそうなレースではないので、買わない（予想は記録して学習に使う）':f.noOdds?'穴の組'+(f.candidates+(f.cut||0))+'組'+(f.cut?'のうち、みんなが選びすぎる組・来ても安くなりそうな組を'+f.cut+'組外して':'から')+(f.rank==='両方'?'、来やすさに払戻の見込みを少し混ぜた順に':'、来やすい順に')+f.tickets.length+'点（'+(f.kijun&&f.addBack>=f.kijun?'どの組も、うまみが100円あたり'+f.kijun+'円以上':'2点目からは、来る見込み'+Math.round(1000*f.add)/10+'％以上'+(f.addBack?'で、うまみが100円あたり'+f.addBack+'円以上':'')+'だけ')+'）。どれか当たる見込み'+Math.round(100*f.pAny)+'%':'穴・大穴の組'+f.candidates+'組から → '+((f.rank==='割安'?'締切のオッズの見込みで、100円あたりの見込みが高い順に':f.mode==='帯'?'予想が市場の'+f.tau+'倍以上の組を':(f.rank==='両方'?'来やすくて払戻も割安な順に':'来やすい順に')+(f.add?'、2点目からは来る見込み'+Math.round(1000*f.add)/10+'％以上だけ。見込みの良い大穴があれば1点。計':''))+f.tickets.length+'点'+(f.ev!=null?'（100円あたりの見込み'+Math.round(100*f.ev)+'円・自信度★'+f.stars+'）':''))+(f.drift!=null&&f.drift<1?'。取りガミ防止：オッズが'+f.drift.toFixed(2)+'倍まで下がっても、払戻が投資を上回る組だけ':''),
      実行:hm(this.now())+'に記録・投資'+f.stake+'円。'+(f.noOdds?'締切の前に'+K.kie+'などを確かめて決め直し':'締切の直前に貼り直すと最新のオッズで予想し直し')+'、結果が出たら勝因・敗因を学習'
    };
  }
  // 結果のあるレースの、画面に出す形は、中身が変わるまで作り置きを使う（6.18.0。レースが増えても、画面を開くたびに全部を作り直さない）
  viewOf(r){
    if(!r.result)return this.view(r);const C=this._views||(this._views=new Map()),d=this.brain.derived.get(r.id),g=sigOf(r),c=C.get(r.id);
    if(c&&c.d===d&&g.every((x,i)=>x===c.g[i]))return c.v;const v=this.hou&&isHou(r.frozen)?this.viewHou(r,true):this.hou?karui(this.view(r)):this.view(r);C.set(r.id,{d,g,v});return v;
  }
  // 方式と区分を判別した予想の、画面に出す形（7.0.0）
  //  usui（7.2.0）：一覧に使う、うすい形。karui が外す項目を、はじめから作らない（縮めてしまってある記録を、画面を開くたびにひらかない）
  viewHou(r,usui=false){
    const f=r.frozen,res=r.result,d=this.brain.derived.get(r.id),sp=this.sport,c=this.closeOf(r),T=f.tickets,ok=paid(r),{hit,back,known}=seisan(ok||res?.refund?res:null,T),stake=100*T.length,nm=h=>nameHou(h,sp);
    const v={id:r.id,label:label(r),venue:r.venue,round:r.round,date:r.date,grade:r.grade||'',div:r.div||'',...(r.shumoku?{shumoku:r.shumoku}:{}),field:this.ninzu(r)||r.n||0,source:r.source,close:c?.at||null,closeBasis:c?.basis||null,at:r.at,...(usui?{}:{weather:r.weather}),
      hou:f.hou,name:f.hou===RIN?nameKumi(T,sp)||nm(f.hou):nm(f.hou),...(f.yomi?{yomi:f.yomi}:{}),type:f.type,kubun:f.kubun,stars:f.stars,P:f.P,E:f.E,G:f.G,...(usui&&f.hou!==RIN?{}:{goal:f.goal}),tickets:hit||f.hou===RIN?T.map(t=>({...t,...(f.hou===RIN?{h:houOf(t.k)}:{}),...(hit?{hit:seisan(res,[t]).hit}:{})})):T,...(f.nerai?{nerai:f.nerai}:{}),...(!sp&&validSkip(f)?{miokuri:f.miokuri}:{}),...(!sp&&f.reviewGate?{reviewGate:f.reviewGate}:{}),...(!sp&&!imaNo(f)?{legacyForecast:true}:{}),...(!sp&&validPointStudy(f)?{pointStudy:f.pointStudy}:{}),stake,...(usui?{}:{hantei:f.hantei.map(x=>({...x,name:nm(x.h)}))}),noOdds:true,version:f.version||null,...(usui?{}:{top:f.top||[],lead:(f.lead||[]).map(x=>({name:engineName(x.id,f.version,sp),w:x.w}))}),
      // 払戻待ち：当たっていそうだが、その方式の払戻が、まだ結果に無い（あとから取り直して補う）
      status:!res?'結果待ち':!ok?((['払戻を読み取れない'].includes(res.reason)&&['fune','keiba','chihou','auto'].includes(sp)||res.reason==='出走表と合わない'&&sp==='auto')?'払戻待ち':'対象外'):!sp&&validSkip(f)?'見送り':!known||!haraiAri(res,T)?'払戻待ち':hit?'的中':'不的中',reason:res?.reason||null,result:res?{k:res.k,pay:res.pay,wins:res.kind==='deadheat'?res.wins:null,finish:(res.finish||[]).slice(0,3).map(x=>x.n)}:null,back,
      review:d?.review?.[0]?.skip?null:d?.review||null,repaste:r.versions?.length||0,lateRepaste:r.lateVersions?.length||0,scratched:r.scratched||[],fetched:!!r.fetched,lines:hasLines(r)?r.groups:null,...(r.asa?{asa:true}:{}),...(usui?{}:{ooda:nagare(this,r,c?.at),...(f.why?{why:f.why}:{}),...(!sp&&f.oboe?{oboe:f.oboe}:{}),...(!sp&&d?.genin?{genin:d.genin}:{})})};
    // 競輪の選手の表（7.1.0。ほかの競技は、それぞれの本体が足す）
    if(!sp&&this.ninzu(r)){if(!usui)v.riders=r.riders.map(x=>({n:+x.n,name:x.name||null,pref:x.pref||null,cls:x.cls||null,style:x.style||null,score:x.score??null,top3:x.top3??null}));v.finish=(res?.finish||[]).slice(0,3).map(x=>+x.n)}
    if(c)v.before=Math.round((Date.parse(c.at)-Date.parse(r.at))/60e3);
    if(ok&&res.kind==='normal'){v.resultClass=KUBUN[+res.pay<f.kubun.cuts[0]?0:+res.pay<f.kubun.cuts[1]?1:2];v.kubunHit=v.resultClass===f.type;v.pays=(res.pays||[]).filter(([k])=>sp||f.hou===RIN||houOf(k)===f.hou).slice(0,12).map(([k,y])=>({k,name:nm(houOf(k)),pay:y}));const x=d?.review?.[0];if(x?.actualQRank)v.kita=x.actualQRank}
    return v;
  }
  // 画面に出す1レース分
  view(r){
    if(isHou(r.frozen))return this.viewHou(r);
    const d=this.brain.derived.get(r.id),res=r.result,f=r.frozen;
    const tickets=f?.tickets||(r.source==='v4'?r.v4.tickets:[]);
    const {hit,back}=payOf(res,tickets);
    const v={id:r.id,label:label(r),venue:r.venue,round:r.round,date:r.date,grade:r.grade,div:r.div,field:r.riders.length,source:r.source,
      close:this.closeOf(r)?.at||null,closeBasis:this.closeOf(r)?.basis||null,at:r.at,weather:r.weather,votes:d?.votes??null,
      type:f?.type||r.v4?.type||d?.type,stars:f?.stars??null,starBasis:f?.stars?(f.starBasis||'有利さ'):null,starValue:f?.starValue??f?.edge??null,P:f?.P??null,band:f?.band??null,mode:f?.mode||null,add:f?.add??null,cut:f?.cut||0,uma:f?.uma??null,...(f?.kijun&&f.addBack?{kijun:Math.min(f.kijun,Math.round(f.addBack))}:{}),pick:r.pick||null,buyProb:f?.buyProb||null,edge:f?.edge??null,tickets,ooda:f?.ooda||null,
      top:f?.top?.slice(0,5)||d?.top?.slice(0,5)||[],lead:f?.lead?.map(x=>({name:engineName(x.id,f.version,this.sport),w:x.w}))||[],
      version:f?.version||null,outOfScope:!!f?.outOfScope,
      status:!res?'結果待ち':paid(r)?(!tickets.length?(f?.outOfScope?'購入なし':'見送り'):hit?'的中':'不的中'):'対象外',reason:res?.reason||null,
      result:res?{k:res.k,pay:res.pay,wins:res.kind==='deadheat'?res.wins:null}:null,stake:100*tickets.length,back,
      review:d?.review||null,repaste:r.versions?.length||0,lateRepaste:r.lateVersions?.length||0,scratched:r.scratched||[],fetched:!!r.fetched,lines:hasLines(r)?r.groups:null,tan:r.tan?{votes:r.tan.votes??null}:null,rank:f?.rank||null};
    if(!res&&!tickets.length&&r.versions?.some(x=>x.frozen?.tickets?.length))v.dropped=true; // 決め直して、買わないことになった（6.38.0）
    const c=this.closeOf(r);if(c&&r.source==='v5')v.before=Math.round((Date.parse(c.at)-Date.parse(r.at))/60e3);
    // 区分の見込みと当たり外れ：結果の荒れ具合（払戻を、それまでの記録で3等分した位置）と比べる
    const oP=f?.outlook||d?.oP;if(oP)v.outlook=oP.map(x=>Math.round(100*x));
    // 区分・配当・オッズの物差し（6.7.0）：区分の決め方と値、区分の境目、払戻の境目（どれも予想の時点）
    const by=f?.by||d?.by;if(by){v.by=by;v.byValue=f?.value??d?.value??null;v.bounds=f?.bounds||d?.bounds||null;v.fav=f?.fav??d?.fav??null;v.are=f?.are??d?.are??null}
    // 関係表（6.7.0）：この区分のそれまでの結果の割合と払戻の中央（予想の時点）
    // 前の版の予想は、そのときの区分（f.type）の関係表を出す（今の方式で作り直した区分とは違うことがある：6.7.1で直した）
    const rel=f?.rel||d?.relAll?.[v.type]||(d?.type===v.type?d?.rel:null);if(rel)v.rel=rel;
    // 区分→人気帯の並行記録（検証用・6.8.0）：予想の時に固定したもの（無ければ今の方式の再現）
    const vt=f?.vt||d?.vt;if(vt?.state==='判定'){const st=res?.kind==='normal'?vtSettle(vt,res):null;
      v.vt={live:!!f?.vt,are:vt.are,oana:vt.oana,top3:vt.top3,yard:vt.yard,key:vt.key,basis:vt.basis,set:vt.sets[0]?{name:vt.sets[0].name,tickets:vt.sets[0].tickets,cuts:vt.sets[0].cuts}:null,label:st?.label||null,hit:st?st.sets[0]?.hit:null}}
    else if(vt)v.vt={state:vt.state,why:vt.why};
    if(!v.cuts&&(f?.cuts||d?.cuts))v.cuts=f?.cuts||d?.cuts;
    if(f?.noOdds){v.noOdds=true;v.pAny=f.pAny}
    else if(f?.ev!=null){v.ev=f.ev;v.pAny=f.pAny;if(f.nao)v.nao=f.nao}
    else if(!f?.noOdds&&d&&tickets.length&&r.odds?.length){const inv=r.odds.reduce((a,o)=>a+1/o.odds,0),pc=calProbs(r.odds.map(o=>(1/o.odds)/inv),d.gamma||1);
      const ps=tickets.map(t=>{const i=r.odds.findIndex(o=>o.k===t.k);return i<0?null:{p:pc[i],ev:pc[i]*t.odds*(d.dmed||1)}}).filter(Boolean);
      if(ps.length){v.ev=ps.reduce((a,x)=>a+x.ev,0)/ps.length;v.pAny=ps.reduce((a,x)=>a+x.p,0)}}
    if(res?.kind==='normal'&&d?.cuts){const k=payClass(+res.pay,d.cuts);v.resultClass=KUBUN_RESULT[k];v.kubunHit=(v.type==='荒れ')===(k===2);v.cuts=d.cuts}
    // 穴・大穴（6.23.0）：買った組ごとの払戻の見込みと、結果の払戻。境目より低い組（前の版で買ったもの）には付けない
    const y=(f?.vt||d?.vt)?.yard,cu=f?.cuts||d?.cuts,an=f?f.ana??cu?.[1]:d?.ana??cu?.[1];const bg=f?f.big:d?.big;if(cu)v.anaFrom=[Math.round(an),(bg??y?.o)!=null?Math.round(bg??y.o):null];
    if(cu&&tickets.length)v.tickets=tickets.map(t=>{const pay=100*(t.oc??t.odds*(f?.dmed??d?.dmed??1));return pay>=an?{...t,kind:anaOf(pay,{yard:y},bg)}:t});
    if(res?.kind==='normal'&&d?.cuts)v.resultAna=+res.pay>=d.cuts[1]?anaOf(+res.pay,d.vt,bg??d.big):cu&&+res.pay>=an?'荒れる手前の穴':'荒れず';
    if(v.status==='不的中'&&res?.kind==='normal')v.miss=shapeOf(tickets.map(t=>t.k),res.k,v.resultAna==='荒れず');
    if(res?.kind==='normal'&&d?.review?.[0]){const x=d.review[0];v.next='来た組は、'+(x.actualRank?'人気'+x.actualRank+'位・':'')+'予想'+x.actualQRank+'位。次の予想の材料にします'}
    if(r.source==='v4'&&d?.decision)v.recalc={type:d.type,tickets:d.decision.tickets.map(t=>({k:t.k,odds:t.odds})),hit:d.hit};
    return v;
  }
  // 期待値・確率・資金管理（固定は1点100円と見送りなし。収支の散らばりと落ち込みを確率で示す）
  money(){
    const Ms=loopParams(this.state.loop.params).measure,today=jst(this.now()).slice(0,10),D=r=>this.brain.derived.get(r.id),kp=this.state.events.length+'|'+today+'|'+JSON.stringify(Ms),key=this.gen+'|'+JSON.stringify(Ms);
    // 組ごとの当たる確率と払戻の見込み。予想の時に付けた確率（t.pc。3連単があればそれも合わせたもの）があればそれを使う
    const ticketsOf=(r,tickets)=>{if(this.hou)return tickets.map(t=>({p:t.q||0,pay:t.q>0&&t.e?t.e/t.q:0}));const d=D(r);if(!d)return [];if(this.pol.noOdds||!r.odds?.length)return tickets.map(t=>({p:t.pc??t.q??0,pay:100*(t.oc??t.odds)}));const inv=r.odds.reduce((a,o)=>a+1/o.odds,0),pm=r.odds.map(o=>(1/o.odds)/inv),pc=calProbs(pm,d.gamma||1);
      return tickets.map(t=>{const i=r.odds.findIndex(o=>o.k===t.k);return {p:t.pc??(i<0?0:pc[i]),pay:100*(t.oc??t.odds*(d.dmed||1))}})};
    // 今日の計画：結果待ちの今日のレース
    if(this._plan?.key!==kp){const pend=[...this.races.values()].filter(r=>r.frozen?.tickets?.length&&!r.result&&r.source==='v5'&&r.date===today&&(!this.hou||this.sport||imaNo(r.frozen)));this._plan={key:kp,v:simulate(pend.map(r=>ticketsOf(r,r.frozen.tickets)),{seed:20261215,n:Math.round(Ms.sims*Math.min(1,30/Math.max(1,pend.length)))})}}
    const plan=this._plan.v;if(this._money?.key===key)return {...this._money.v,plan};
    // これまで：実際の予想（成績に数えたもの）
    const rows=this.ledger();
    const boot=n=>Math.max(400,Math.min(Ms.boot,Math.round(5e6/Math.max(1,n)))); // 記録が増えたら、選び直す回数を減らして重さをそろえる
    const live={...drawdown(rows),ci:bootstrapROI(rows,{n:boot(rows.length)}),n:rows.length};
    // 今の買い方で予想し直した場合（その時点より前の記録だけ）
    const set=[...this.races.values()].filter(r=>r.result?.kind==='normal'&&D(r)?.decision&&(!this.hou||haraiAri(r.result,D(r).decision.tickets))).sort((a,b)=>timeOf(a)-timeOf(b));
    const rrows=set.map(r=>{const d=D(r),p=payOf(r.result,d.decision.tickets);return {stake:d.decision.stake,back:p.back}});
    const recalc={...drawdown(rrows),ci:bootstrapROI(rrows,{n:boot(rrows.length)}),n:rrows.length,stake:rrows.reduce((a,x)=>a+x.stake,0),back:rrows.reduce((a,x)=>a+x.back,0)};
    const recent=set.slice(-Ms.horizon).map(r=>ticketsOf(r,D(r).decision.tickets));
    const ahead=outlook(recent,{n:Ms.horizon,sims:Ms.horizonSims});
    const evs=recent.flat().map(t=>t.p*t.pay/100);
    const kelly={tickets:evs.length,plus:evs.filter(x=>x>1).length,mean:evs.length?evs.reduce((a,b)=>a+b,0)/evs.length:null};
    // 確率の確かさ：全組を、期待値の見込みで3つに分けた実際の回収率と、オッズの高さで4つに分けた実際の回収率（境目は記録から）
    const combos=[];
    for(const r of this.hou?[]:set){if(!r.odds?.length)continue;const d=D(r),inv=r.odds.reduce((a,o)=>a+1/o.odds,0),pm=r.odds.map(o=>(1/o.odds)/inv),pc=calProbs(pm,d.gamma||1);
      r.odds.forEach((o,i)=>{if(o.odds<9999)combos.push({ev:pc[i]*o.odds*(d.dmed||1),p:pc[i],pm:pm[i],odds:o.odds,pay:o.k===r.result.k?+r.result.pay:0})})}
    const split=(arr,f,k)=>{const x=[...arr].sort((a,b)=>f(a)-f(b)),n=x.length;return Array.from({length:k},(_,j)=>x.slice(Math.floor(j*n/k),Math.floor((j+1)*n/k)))};
    const calib=combos.length?split(combos,c=>c.ev,3).map((a,j)=>({label:['見込み低','中','見込み高'][j],n:a.length,pred:a.reduce((s,c)=>s+c.ev,0)/a.length,actual:a.reduce((s,c)=>s+c.pay,0)/a.length/100,hits:a.filter(c=>c.pay).length})):[];
    const byOdds=combos.length?split(combos,c=>c.odds,4).map(a=>({lo:a[0].odds,hi:a[a.length-1].odds,n:a.length,actual:a.reduce((s,c)=>s+c.pay,0)/a.length/100,hits:a.filter(c=>c.pay).length,theory:a.reduce((s,c)=>s+c.pm,0),ps:a.map(c=>c.pm)})):[];
    const v={live,recalc,ahead,kelly,calib,byOdds:byOdds.map(({ps,...x})=>x),longPs:byOdds.at(-1)?.ps||[],longHits:byOdds.at(-1)?.hits??0};
    this._money={key,v};return {...v,plan};
  }
  // 変数の一覧（固定は1点100円と見送りなし）。how：学習のループ＝新しい結果で確かめて決める／記録から＝その時点の記録から計算／ループ自身＝学習のループが自分で直す
  varsList(){
    const engines=this.engines,defaults=defaultsOf(this),P=this.pol,C=withDefaults(this.cfg),Lp=loopParams(this.state.loop.params),M={...grid,...C.meta},f=x=>Array.isArray(x)?x.map(v=>+(+v).toFixed(3)).join('・'):typeof x==='number'&&Number.isFinite(x)?String(+x.toPrecision(4)):String(x);
    const L='学習のループ',R='記録から',S='ループ自身',K=this.brain.kau,Kt=K.tan.summary(),Kc=K.comb.summary(),Kf=K.flow;
    const list=[
      {name:'1点の金額',value:'100円',how:'固定'},
      {name:'買うレースと組（穴・大穴専用）',value:'荒れそうなレースだけを、穴と大穴の組で買う',how:'利用者が決める（学習のループは動かさない）'},
      {name:'1レースの点数の上限',value:(P.ptsCap??3)+'点（初めの値3点＝指針Ver.6。天井なし）',how:L},
      {name:'2点目から足す条件',value:P.addMin>0?'来る見込みが'+Math.round(1000*P.addMin)/10+'％以上の穴だけ（1〜'+(P.ptsCap??3)+'点で変わる）':'なし（いつも上限まで）',how:L},
      {name:'大穴の1点',value:P.bigMin>0?'払戻の見込みが上位'+Math.round(100*(1-P.bigQ))+'％の組で、100円あたりの見込みが'+Math.round(100*P.bigMin)+'円以上なら入れる':'分けない',how:'穴・大穴専用（利用者の指示）。境目は'+L},
      {name:'自信度★1〜★5の点数',value:[0,1,2,3,4].map(i=>'★'+(i+1)+' '+(P.ptsMin?.[i]??1)+'〜'+(P.ptsMax?.[i]??3)).join('・')+'（下限は1点＝見送りなし。利用者の決まり）',how:L},
      {name:'買い目の選び方',value:P.pickMode==='帯'?'穴・大穴の組のうち、市場より有利な組だけ':'穴・大穴の組から、下の並べ方の順に',how:L+'（当たりを減らさずに、回収率を良くするものだけ）'},
      {name:'①「荒れ」の見分け方',value:P.typeBasis,how:L},{name:'①「荒れ」と見る境目（見込みを並べて、下からの割合）',value:f(P.typeQ[1]),how:L},{name:'①境目を決める履歴',value:P.typeWin?'直近'+P.typeWin+'R':'全部',how:L},
      {name:'①締切までにオッズが動く幅',value:P.typeSpread>0?'初めの値±'+Math.round(100*(Math.exp(P.typeSpread)-1))+'％（'+P.typeSpreadN+'レース分の強さ）。いまは'+[['3万票〜','3万票以上'],['〜300票','300票未満'],['3連単','3連単があるとき']].map(([k,n])=>n+'±'+Math.round(100*(Math.exp(this.brain.haba.of(k,P.typeSpread,P.typeSpreadN))-1))+'％').join('・')+(P.typeTan?'':'。3連単は使わない'):'動かないとみなす',how:R+'・'+L},
      {name:'穴の組の決め方',value:P.bandBy==='払戻'?'払戻の見込みが、同じ車立ての過去の払戻の上位'+Math.round(100*(1-P.anaQ))+'％に入る組':'人気順に確率を足して、下から'+f(P.bands[1])+'より後ろの組（'+P.bandBasis+'の確率）',how:L},
      {name:'穴の組の並べ方',value:(RANK_NAME[P.rankBasis]||P.rankBasis)+(P.rankBasis==='割安'?'（穴の境目の'+(P.valueMax??10)+'倍までの組から）':''),how:L},{name:'並べ方で割安さを見る割合',value:Math.round(100*(P.valueMix||0))+'％',how:L},{name:'買う基準（市場の何倍以上）',value:f(P.tau),how:L},
      {name:'取りガミ防止の見込み（下から）',value:f(P.gamiQ),how:L},
      {name:'②自信度★の元',value:(P.starBasis||'期待値')+'（ほかの候補：'+['期待値','有利さ','当たる確率'].filter(x=>x!==(P.starBasis||'期待値')).join('・')+'）',how:L},
      {name:'②自信度★の境目（割合）',value:f(P.starQ)+'・記録が少ない間 '+((P.starBasis||'期待値')==='有利さ'?f(P.starInit):'★3'),how:L},
      {name:'記録の割合を使い始める件数',value:'荒れの見分け'+P.minN.hist+'R・払戻'+P.minN.pay+'R・下がり'+P.minN.drift+'R・★'+P.minN.star+'R',how:L},
      {name:'人気薄の補正 γ',value:'候補 '+C.gamma.lo+'〜'+C.gamma.hi+'（刻み'+C.gamma.step+'）・'+C.gamma.min+'Rから',how:L},
      {name:'エンジンの効き（'+engines.length+'個のうち変えたもの）',value:Object.entries(C.beta).filter(([k,v])=>v!==defaults.beta[k]).map(([k,v])=>k+'番'+v).join('・')||'初めの値のまま',how:L},
      {name:'予想に使う情報',value:'出走表・学習・外部（競輪場・天候・風）だけ。'+engines.length+'エンジンはどれも市場（オッズ・人気・票数）を使わない。区分・票数での分け方も使わない',how:'利用者の決まり'},
      {name:'予想に使うエンジン',value:engines.length+'のうち'+C.use.length+'（まだ使っていない：'+(engines.filter(e=>!C.use.includes(e.id)).map(e=>e.id+'番 '+e.name).join('・')||'なし')+'）',how:L},
      {name:'学習の控えめさ・ラインの上乗せ',value:f([C.smooth,C.lineBonus]),how:L},
      {name:'統計の模型（順位ロジット・ベイズの逐次更新）',value:'事前の強さ'+f(C.stat.lams)+'・2段目'+C.stat.lam2+'・鋭さ'+C.stat.lamT+'・着順'+(C.stat.depth>=9?'全部':'上位'+C.stat.depth+'着')+'・ニュートン法'+C.stat.newton+'回・自分で見つけて足した項目 '+((C.stat.kake||[]).map(nameOf).join('・')||'なし'),how:L},
      {name:'統計の模型が学んだ重み',value:'その時点までの着順から計算（学習タブのグラフ）',how:R},
      {name:'来やすさの出し方（3連単があるレース）',value:(P.buyProb||'組み合わせ')==='予想'?'予想だけ':'締切の3連複の重み '+Kt.b.toFixed(2)+'・3連単への置き換え '+Kt.c.toFixed(2)+'・自分の予想の重み '+Math.max(0,Kt.a).toFixed(2)+'（締切後のオッズがある'+Kt.n+'Rの結果から計算。予想の重みは0から始め、オッズに無いことを言い当てた分だけ増える。重みの初めの値の強さ'+C.comb.lam+'、0に寄せる強さ'+C.comb.own+'）',how:R+'・'+L},
      {name:'来やすさの出し方（3連単が無いレース）',value:'予想の重み '+Math.max(0,Kc.a).toFixed(2)+'・3連複の重み '+Kc.b.toFixed(2)+'（'+Kc.n+'Rから計算）',how:R+'・'+L},
      {name:'締切までのオッズの動き',value:'5分前の割安さのうち、締切まで残るのは'+Math.round(100*Kf.keep)+'%とみなす（'+Kf.n+'Rから計算。3連複の動き '+f(Kf.near.fuku)+'、3連単の動き '+f(Kf.near.tan)+'。1時間前からは'+Kf.far.n+'Rから計算して '+f(Kf.far.fuku)+'、'+f(Kf.far.tan)+'。初めの値の強さは'+C.comb.flowLam+'R分、組の重みは割合の'+C.comb.flowPow+'乗、オッズ'+C.comb.flowTop+'倍までの組から）。3連単は'+C.comb.tanK.toLocaleString('ja-JP')+'票で半分信じる',how:R+'・'+L},
      {name:'メタループ（エンジンの重みの学び方）',value:'まとめて学ぶ強さ'+f(M.stack)+'、少しずつ直す速さ'+f(M.eta)+'・確信の強さ'+f(M.sharp)+'、上の段の直す速さ'+f(M.mix)+'・戻す割合'+M.share+'、重みの下限'+M.floor+'（初めの重みは、予想に使うエンジンに均等）',how:L},
      {name:'メタループの段を増やす間隔',value:(M.levelEvery??10)+'Rごとに倍（段の数は上限なし）',how:L},
      {name:'区分の境目・払戻の境目・オッズの下がり・γの値そのもの',value:'その時点の記録から計算',how:R},
      {name:engines.length+'エンジンの確信の強さ（変えたもの）',value:Object.entries(C.sharpen||{}).map(([k,v])=>k+'番'+v).join('・')||'初めの値（1）のまま',how:L},
      {name:'学習者の分け方',value:(M.scope||[]).filter(s=>s!=='区分'&&s!=='票数').join('・'),how:L},
      {name:'外れの原因の判定',value:'新しい方から'+Math.round(100*Lp.cause.share)+'％（少なくとも'+Lp.cause.min+'レース）で、偶然の確率が'+Math.round(100*Lp.cause.level)+'％÷見た数より小さいずれだけを原因と呼ぶ',how:S},
      {name:'休まずに探す案',value:'決まった案を調べ終わった後も、組み合わせと幅を変えた案を作り続ける。試した数が増えるほど、使い始める基準は厳しくなる',how:S},
      {name:'まず使ってみる基準',value:'偶然の確率が'+Math.round(100*Lp.first.level)+'％÷調べた案の数 より小さく、記録の前半でも後半でも良い案。使った後の新しい結果で悪ければ戻す',how:S},
      {name:'変数ごとの動かす幅',value:(Object.keys(Lp.width).length?'直したもの '+Object.keys(Lp.width).length+'個。':'初めの幅のまま。')+'増やしても減らしても悪ければ狭く、片方がはっきり良ければ広く（'+Lp.widthMin+'〜'+Lp.widthMax+'倍）',how:S},
      {name:'エンジンの中の数',value:Object.entries(C.k).map(([k,v])=>(K_NAMES[k]||k)+' '+v).join('・'),how:L},
      {name:'採用の基準',value:'判定1回ごとに'+f(Lp.alpha)+'（判定の回数では小さくしない。これまで'+(this.state.loop.tests||0)+'回）。使い始めた後の確かめで外れが'+Math.round(100*Lp.fdr)+'%を超えたら厳しく、半分未満なら緩める（上は'+Lp.alphaMax+'、後検証'+Lp.postMin+'件から）',how:S+'（後検証）'},
      {name:'採用の余裕',value:(Lp.wealth==null?'まだ数えていない':f(Lp.wealth))+'（上限'+f(wealthMax(Lp))+'＝判定'+Lp.cap+'回分。新しい結果'+Lp.refill+'Rで基準1回分戻る。偶然の確率が'+Math.round(100*Lp.free)+'%を超えた判定は使わない）',how:S},
      {name:'判定までの件数',value:'過去の記録での差を割り引いても（選んだ分だけ良く見えるため）、'+Math.round(100*Lp.power)+'%の確率で見分けられる件数。待てるのは'+Lp.horizonDays+'日分のレース（少なくとも'+Lp.horizonMin+'R）まで',how:S},
      {name:'調べ直しとまとめ案',value:'記録が'+Math.round(100*Lp.rescan)+'%（少なくとも'+Lp.rescanMin+'R）増えたら全部の案を調べ直す。良い手（差÷ばらつきが'+Lp.pickZ+'以上で、前半でも後半でも良い）を'+Lp.draftMax+'個まで重ねる',how:S},
      {name:'買い方・見込みの案を比べ始める件数',value:Lp.yardMin+'R（締切前と締切後の3連単のオッズがそろったレース）',how:S},
      {name:'検証の判定の基準（成績の表）',value:f(Lp.level),how:S},
      {name:'学習のループの計算の割合',value:Math.round(100*Lp.share)+'%',how:S},
      {name:'資金管理の試算',value:Lp.measure.sims+'回・範囲'+Lp.measure.boot+'回・見通し'+Lp.measure.horizon+'R（'+Lp.measure.horizonSims+'回）',how:S}
    ];
    if(this.hou)return this.varsHou(list);
    if(!P.noOdds)return list;
    // 予想だけで決めるとき（6.44.0）：オッズに関わる変数は使っていないので出さない
    const use=/^(1点の金額|1レースの点数の上限|予想に使う|学習の控えめさ|統計の模型|メタループ|エンジン|\d+エンジン|学習者の分け方|外れの原因|休まずに探す|まず使ってみる|変数ごとの動かす幅|採用の|判定|確かめ|調べ|待てる|まとめ案|物差し|ループ)/;
    return [list[0],{name:'買うレース',value:P.areAll?(P.pickUma?'その日の全部のレースから、買う組のうまみ（来る見込み×払戻の見込み）の平均が大きい順に選ぶ'+(P.pickMin>0?(P.pickSure>0?'。朝に決めるのは上から'+P.pickSure+'レース。ほかの候補は':'。朝に候補を選び')+'、締切前の情報を見て、うまみが'+P.pickMin+'円以上の組があるレースだけ':''):'その日の全部のレースから、荒れそうな順（競馬は、当たりやすそうな順も見る）に選ぶ'):'穴の組のどれかが来る見込みが、同じ車立てのこれまでのレースの上位'+Math.round(100*(1-P.typeQ[1]))+'％に入るレース'+(P.typeWin?'（直近'+P.typeWin+'レースと比べる）':''),how:L},
      {name:'穴とみなす境目',value:'予想で、約'+f(P.ownAna)+'回に1回より来にくい組（'+OWN_ANA_MIN+'回に1回より来やすい組へは広げない＝穴専用）',how:L},{name:'みんなが選びすぎる組を外す境目',value:P.ownEdge>0?'来る見込みが、みんなの選び方の先読みの'+f(P.ownEdge)+'倍に届かない組は買わない（先読みは出走表だけから。練習は、終わったレースのオッズで行う）':'外さない',how:L},{name:'安くなりそうな組を外す境目',value:P.ownPay>0?'払戻の見込みが約'+Math.round(P.ownPay)+'円より安い組は買わない（見込みは、過去の結果の払戻から学ぶ。オッズは使わない）':'外さない',how:L},{name:'穴の並べ方',value:P.ownUma>0?'来やすさに、払戻の見込みを強さ'+f(P.ownUma)+'で混ぜた順（払戻の見込みは、終わったレースの払戻から学ぶ）':'来やすい順',how:L},{name:'2点目からの条件',value:'来る見込みが'+Math.round(1000*P.ownAdd)/10+'％以上'+(P.addBack>0?'で、うまみ（来る見込み×払戻の見込み）が'+Math.round(P.addBack)+'円以上':'')+'の穴だけを足す',how:L},{name:'オッズ',value:'買うレースのオッズは、予想にも、買うレースと組を選ぶのにも使わない。終わったレースのオッズは、採点と、みんなの選び方の先読みの練習にだけ使う',how:'利用者が決める（学習のループは動かさない）'},
      ...list.slice(1).filter(x=>use.test(x.name)).map(x=>x.name.startsWith('1レースの点数')?{...x,value:P.ptsCap+'点（1〜'+P.ptsCap+'点。来やすい穴の数で変わる）'}:x)];
  }
  // 方式で買うときの変数（7.0.0）
  varsHou(list){
    const P=this.pol,f1=v=>String(+v.toFixed(2)),L='学習のループ',sp=this.sport,hou=predictionHouList(sp,9),keep=/^(予想に使う|学習の控えめさ|統計の模型|メタループ|エンジン|\d+エンジン|学習者の分け方|外れの原因|休まずに探す|まず使ってみる|変数ごとの動かす幅|採用の|判定|調べ直し)/,x=v=>'使った分の'+(+v.toPrecision(3))+'倍';
    return [list[0],{name:'買うレース',value:sp?'予想できるレースは、全部（見送りなし）':'穴・中穴・大穴に、見込みのある組があるレース。無ければ見送り（一覧に出さない）',how:sp?'利用者が決める（学習のループは動かさない）':'線は'+L},...(!sp?[{name:'見送る線',value:'選んだ組の、どれか1つでも当たる見込みが、3点なら'+f1(100*miSen(P,3))+'％・5点なら'+f1(100*miSen(P,5))+'％・7点なら'+f1(100*miSen(P,7))+'％に届かないレースは見送る',how:L},{name:'見送りの見極め',value:(k=>k.kazu+'個の情報で、当たる見込みを直せるかを見張る。いまは、'+(k.tsukau?'効いているので、直して使う':'直さないほうが当たりに近いので、使っていない'))(this.brain.miki.summary()),how:'記録から（使うかどうかも、結果で決まる）'},{name:'見込みの言いすぎの直し',value:(r=>'画面の「当たる見込み」は、計算のままの'+Math.round(100*r)+'％にして出す（これまでの結果で、本当の当たりがそれくらいだったため）')(this.brain.miki.hi1),how:'記録から（自分の結果だけ。市場は使わない）'},{name:'軸',value:(P.jikuN===1?'3着までに入る見込みが、いちばん高い人':'3着までに入る見込みが高い'+P.jikuN+'人のうち、選んだ組の当たりと戻りがいちばん良くなる人')+'。1レースに1人で、どの組にも入れる',how:'候補の人数は'+L},{name:'組を選ぶときの、戻りの見込みの重み',value:String(+P.modoB.toPrecision(3))+'（大きいほど、戻りの良い方式を多く選ぶ）',how:L},{name:'中穴・大穴の枠',value:'3点以上のレースで、まだ中穴も大穴も無ければ、最後の1点は、当たる見込みが'+f1(100*P.wakuMin)+'％以上の中穴か、'+f1(100*P.wakuMin*P.obi[0]/P.obi[1])+'％以上の大穴。無ければ穴',how:L},{name:'中穴・大穴の線',value:'当たると'+P.obi[0].toLocaleString('ja-JP')+'円以上になりそうな組が中穴、'+P.obi[1].toLocaleString('ja-JP')+'円以上が大穴',how:L},{name:'額の見込み（当たるといくらか）',value:(m=>'本当に払い戻された額だけから覚える（'+m.n.toLocaleString('ja-JP')+'レース分）。覚える速さは、'+m.hirosa+'（1人ずつの材料は、その'+m.hito+'倍）。払戻1つのゆれは'+m.zure+'。どれも、本当の払戻に、いちばん合うもの')(this.brain.nedan.summary()),how:'記録から（オッズは使わない）'},...(m=>[{name:'外れた原因・当たった原因の取り込み',value:m.hito.toLocaleString('ja-JP')+'人について、見込みより上の着だったか、下の着だったかを覚えて、次の予想を直す。使う強さは'+Math.round(100*m.use)+'％・覚えたことは'+(m.hayasa>1000?'薄めない':m.hayasa+'日で半分に薄める')+'・'+m.hikae+'回分で半分まで信じる',how:'記録から（「直さない」も候補）'},{name:'レースの種類ごとの、読みの直し',value:(L=>L.length?L.map(x=>x.name.replace('種目 ','')+'は'+Math.round(100*x.use)+'％').join('・')+'の強さで、得点の重みと、読みの強さを直す':'まだ学んでいない')(this.brain.shurui.summary()),how:'記録から（「直さない」も候補）'},{name:'ほかの原因の見張り',value:GENIN_SHURUI.length+'種類（ラインの位置・場・脚質など）。使う強さは'+Math.round(100*m.hoka.use)+'％',how:'記録から（「直さない」も候補）'}])(this.brain.genin.summary()),{name:'着順の読み',value:'統計の模型を信じる強さ'+f1(this.cfg.jun.gamma)+'・控えめさ 選手'+f1(this.cfg.jun.lamJ)+'／ライン'+f1(this.cfg.jun.lamL)+'／先頭のバック'+(this.cfg.jun.sen>0?f1(this.cfg.jun.lamB):'（使わない）'),how:L},{name:'当たる見込みの下限',value:'1点足すごとに、当たる見込みが'+f1(100*P.houMin)+'％以上ふえる組だけを選ぶ（ほかの組と重なる分は引く）',how:L}]:[]),{name:'区分と方式の判別',value:'どのレースでも、毎回、必ず行う。そろわない予想は、記録しない',how:'利用者が決める（学習のループは動かさない）'},
      {name:'選べる方式',value:hou.map(h=>nameHou(h,sp)+(sp&&P.houOff.includes(h)?'（いまは使わない）':'')).join('・')+(sp?'':'。1つのレースの中で組み合わせる'),how:sp?L:'利用者が決める。どれを選ぶかは、レースごとに決まる'},...(!sp?[{name:'ねらいめ',value:'穴・中穴・大穴だけ（当たると'+P.honYen.toLocaleString('ja-JP')+'円以上になりそうな組。それより安い組は、本命とみなして買わない）',how:'穴だけを買うのは、利用者が決める。線の額は'+L}]:[]),...(sp?[{name:'方式を選ぶときの、当たりやすさの重み',value:String(+P.houA.toPrecision(3))+'（大きいほど、戻りより当たりを優先）',how:L}]:[]),{name:'「増えた」とみなす戻り',value:sp?KUBUN.map((t,i)=>t+'は'+x(P.houGoal[i])).join('・'):x(P.masu),how:L},sp?{name:'1レースの点数の上限',value:P.ptsCap+'点（当たりやすさと戻りで、1点から決める）',how:L}:{name:'1レースの点数',value:'上限なし。1点ずつ足して、「当たって、使った額の'+(+P.masu.toPrecision(3))+'倍より多く戻る見込み」がいちばん高くなった所で止める',how:'上限なしは、利用者が決める。何点にするかは、レースごとに決まる'},{name:'区分の境目',value:'これまでの3連複の払戻を、3等分した所',how:'記録から'},
      {name:'方式ごとの払戻の見込み・着順の学び',value:'終わったレースの結果と払戻だけから、1レースごとに直す',how:'記録から'},...(sp?[]:[{name:'変えない数字',value:'1点100円（利用者が決める）・競輪の払い戻しの割合75％（競輪の決まり）・サイトへ取りに行く回数の上限（守り）。点数・線・下限・重み・控えめさなど、ほかの主な数字は、初めの値から、結果で変わっていく',how:'固定'}]),{name:'オッズ',value:sp?'予想にも、方式と組を選ぶのにも使わない':'これから走るレースのものも、終わったレースのものも、どこにも使わない（7.11.0）',how:'利用者が決める（学習のループは動かさない）'},...list.slice(1).filter(v=>keep.test(v.name))];
  }
  // PDCAの評価に使う、確定したVer.5の予想ごとの計画と実績
  ledger(){if(this.hou)return [...this.races.values()].filter(r=>(this.sport?isHou(r.frozen):imaNo(r.frozen))&&r.frozen.tickets.length&&paid(r)&&haraiAri(r.result,r.frozen.tickets)).sort((a,b)=>timeOf(a)-timeOf(b)).map(r=>houLedger(r,this.closeOf(r)?.at));return [...this.races.values()].filter(r=>r.frozen&&paid(r)&&r.frozen.tickets?.length&&inScope(r.frozen.type,this.pol)).sort((a,b)=>timeOf(a)-timeOf(b)).map(r=>raceLedger(r,winsOf,this.closeOf(r)?.at))}
  // 結果は出たが、買った方式の払戻がまだ分からないレース（7.1.15。古い日でも、一覧に残す）
  matsu(r){const f=r.frozen;return isHou(f)&&paid(r)&&!validSkip(f)&&(!haraiAri(r.result,f.tickets)||!seisan(r.result,f.tickets).known)}
  // 数えるときに要る分だけの、うすい形（7.2.0。全部の競技のまとめで使う。全レースの画面用の形を作って覚えておかない）
  kazoe(r){const f=r.frozen;if(!isHou(f))return this.viewOf(r);const res=r.result,ok=paid(r),{hit,back,known}=seisan(ok||res?.refund?res:null,f.tickets);return {id:r.id,source:r.source,hou:f.hou,date:r.date,venue:r.venue,round:r.round,close:this.closeOf(r)?.at||null,tickets:f.tickets,stake:100*f.tickets.length,back,status:!res?'結果待ち':!ok?'対象外':hit?'的中':known?'不的中':'払戻待ち'}}
  // 成績・学習・計画〜改善の集計（画面と書き出しで共通）
  //  miseru（7.2.0）：レースの一覧に入れるのは、新しい方から miseru 日分と、結果待ちだけ（集計は、いつも全部のレース）。古いレースの画面用の形を作らないので、記録が増えても重くならない
  summary(miseru=null){
    const engines=this.engines,all=[...this.races.values()].sort((a,b)=>timeOf(b)-timeOf(a)),now=Date.parse(this.now());
    const hi=[...new Set(all.map(r=>r.date))].sort().reverse(),keep=miseru!=null&&this.hou?new Set(hi.slice(0,miseru)):null,views=(keep?all.filter(r=>keep.has(r.date)||!r.result||this.matsu(r)):all).map(r=>this.viewOf(r));
    //  7.0.0：成績は、方式と区分を判別した予想だけを数える（前の買い方は、mae に分けて残す）
    const H=this.hou,isCurrent=f=>this.sport?isHou(f):imaNo(f),own=r=>isCurrent(r.frozen)&&haraiAri(r.result,r.frozen.tickets),live=all.filter(r=>r.frozen&&paid(r)&&(!H||own(r))),old=H?all.filter(r=>r.frozen&&paid(r)&&!isCurrent(r.frozen)&&r.frozen.tickets?.length&&(!isHou(r.frozen)||haraiAri(r.result,r.frozen.tickets))):[],pending=all.filter(r=>r.frozen&&!r.result);
    const agg=(rows,tk=r=>r.frozen.tickets)=>{let n=0,hit=0,stake=0,back=0,theory=[],expect=0,gami=0,skip=0;
      for(const r of rows){const t=tk(r);if(!t?.length){skip++;continue}n++;stake+=100*t.length;const p=payOf(r.result,t);
        if(p.hit){hit++;back+=p.back;if(p.back<=100*t.length)gami++}
        theory.push(isHou(r.frozen)?Math.min(1,r.frozen.P):Math.min(1,t.reduce((s,x)=>s+(x.pm??0),0)));expect+=t.reduce((s,x)=>s+(x.q??0),0)}
      return {n,skip,hit,stake,back,net:back-stake,roi:stake?back/stake:0,theoryHits:theory.reduce((a,b)=>a+b,0),theory,modelHits:expect,gami}};
    const L=agg(live);
    const hitTest=L.n?(tooFewHits(L.theory)?'データ不足：現時点では理論より悪いか判断できません':'理論より少ない方向の片側検定 '+pText(poissonBinomLower(L.theory,L.hit))):'まだ確定した予想がありません';
    const byType=Object.fromEntries(TYPES.map(t=>[t,agg(live.filter(r=>r.frozen.type===t))]));
    const byStar=[1,2,3,4,5].map(s=>({s,...agg(live.filter(r=>r.frozen.stars===s&&(H||(r.frozen.starBasis||'有利さ')===this.pol.starBasis&&inScope(r.frozen.type,this.pol))))}));
    // 参考：引き継いだ記録を含む全確定レースを、Ver.5の方式で予想時点から再現した成績（実際の購入ではない）
    const rec=all.filter(settled).map(r=>({r,d:this.brain.derived.get(r.id)})).filter(x=>x.d?.decision&&(!H||haraiAri(x.r.result,x.d.decision.tickets)));
    const recBy=f=>{const g={n:rec.filter(f).length,hit:0,stake:0,back:0,skip:0};for(const x of rec.filter(f)){g.hit+=x.d.hit?1:0;g.stake+=x.d.stake;g.back+=x.d.back;if(!x.d.stake)g.skip++}g.net=g.back-g.stake;return g};
    const recType=Object.fromEntries(TYPES.map(t=>[t,recBy(x=>x.d.type===t)])),recStar=[1,2,3,4,5].map(s=>({s,...recBy(x=>x.d.stars===s&&(H||inScope(x.d.type,this.pol)))}));
    const recAgg={n:rec.length,skip:rec.filter(x=>!x.d.stake).length,hit:rec.filter(x=>x.d.hit).length,stake:rec.reduce((s,x)=>s+x.d.stake,0),back:rec.reduce((s,x)=>s+x.d.back,0)};
    const v4=all.filter(r=>r.source==='v4'&&settled(r));
    const v4Agg={n:v4.length,hit:v4.filter(r=>r.v4.tickets.some(t=>t.k===r.result.k)).length,stake:v4.reduce((s,r)=>s+100*r.v4.tickets.length,0),back:v4.reduce((s,r)=>s+(r.v4.tickets.some(t=>t.k===r.result.k)?r.result.pay:0),0)};
    const ordered=[...all].reverse(),curve=[];let a=0,b=0,c=0;
    for(const r of ordered){if(!paid(r))continue;const d=this.brain.derived.get(r.id);
      if(r.frozen&&(!H||own(r))){const t=r.frozen.tickets;a+=payOf(r.result,t).back-100*t.length}
      if(d?.decision&&(!H||haraiAri(r.result,d.decision.tickets))){const q=payOf(r.result,d.decision.tickets);b+=q.back-d.decision.stake}else if(H&&!own(r))continue;
      if(r.source==='v4'&&settled(r))c+=(r.v4.tickets.some(t=>t.k===r.result.k)?r.result.pay:0)-100*r.v4.tickets.length;
      curve.push({id:r.id,live:a,recalc:b,v4:c})}
    const loss=this.brain.loss.filter(x=>x.market!=null),kuji=H&&!this.sport?this.brain.loss.map(x=>Math.log(this.brain.derived.get(x.id)?.lite?.C||0)-x.model).filter(Number.isFinite):[],diffs=loss.map(x=>x.model-x.market),mean=diffs.length?diffs.reduce((s,x)=>s+x,0)/diffs.length:0;
    const lossP=pairedLess(diffs);
    const points=pointsOf(loss.map(x=>({m:x.model,k:x.market,u:Math.log((L=>L?.C||L?.keys?.length||0)(this.brain.derived.get(x.id)?.lite))})).filter(x=>x.u>0));
    // 学んだレースの数は、この人の記録の分だけ（はじめの学びの分は入れない）
    const meta={...this.brain.meta.summary(),races:this.brain.loss.length};
    const latest=all.find(r=>!r.error&&(!H||this.brain.derived.get(r.id)?.tags))||null;
    const w=latest&&this.brain.derived.get(latest.id)?.tags?this.brain.meta.engineWeights(latest,this.brain.derived.get(latest.id).tags):new Float64Array(engines.length);
    const weights=engines.map((e,i)=>({id:e.id,name:e.name,group:e.group,w:w[i]})).sort((x,y)=>y.w-x.w);
    const groups=[...new Set(engines.map(e=>e.group))].map(g=>({group:g,w:weights.filter(x=>x.group===g).reduce((s,x)=>s+x.w,0)}));
    // 締切前のおすすめ：締切が分かればその前まで。貼った表に締切が無いときは、予想した日のうちは並べる。
    const today=jst(this.now()).slice(0,10);
    const open=v=>v.close?Date.parse(v.close)>now:jst(v.at).slice(0,10)===today&&v.date===today;
    // 日別の収支（Ver.5の予想と、再現の参考）
    const days=new Map();
    for(const r of all){if(!paid(r)||H&&!own(r))continue;const x=days.get(r.date)||{date:r.date,n:0,hit:0,net:0,stake:0,back:0,rn:0,rhit:0,rnet:0,rstake:0,rback:0};
      if(r.frozen&&(!H||r.frozen.tickets.length)){const t=r.frozen.tickets,p=payOf(r.result,t);x.n++;x.hit+=p.hit?1:0;x.stake+=100*t.length;x.back+=p.back;x.net+=p.back-100*t.length}
      const d=this.brain.derived.get(r.id);if(d?.decision){const q=payOf(r.result,d.decision.tickets);x.rn++;x.rhit+=q.hit?1:0;x.rstake+=d.decision.stake;x.rback+=q.back;x.rnet+=q.back-d.decision.stake}
      days.set(r.date,x)}
    const daily=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
    // 自己分析：勝った組は人気のどの帯から来たか（市場の確率の3等分。理論はどれも3分の1）
    const bandCount={堅め:0,標準:0,荒れ:0},modelCount={堅め:0,標準:0,荒れ:0};let bn=0;
    for(const r of H?[]:all){const d=this.brain.derived.get(r.id);if(!d?.lite)continue;const L=d.lite,y=L.keys.indexOf(r.result.k);if(y<0||(L.free&&L.cumM==null))continue;bn++;
      bandCount[TYPES.find(t=>bandOf(t,L.free?L.cumM:L.cum[y],this.pol.bands))]++;modelCount[TYPES.find(t=>bandOf(t,cumFor(L,L.q,{bandBasis:'予想'})[y],this.pol.bands))]++}
    const favP=bn?binomUpper(bn,bandCount['堅め'],1/3):1;
    const bands={n:bn,market:bandCount,model:modelCount,favP};
    const inUse=new Set(withDefaults(this.cfg).use),engineLow=weights.filter(x=>inUse.has(x.id)&&x.w<.002).map(x=>x.name),engineOff=engines.filter(e=>!inUse.has(e.id)).map(e=>e.name);
    const staleDays=views.filter(v=>v.status==='結果待ち'&&v.source==='v5'&&v.date<today).length;
    const noWeather=this.sport?0:all.filter(r=>r.source==='v5'&&!r.weather?.sky&&(!H||isHou(r.frozen))).length,S7=H?houSeiseki(this):null;
    const drift=this.brain.pools.get('all')||[];
    const dq=p=>{const x=[...drift].sort((a,b)=>a-b);return x[Math.floor(p*(x.length-1))]};
    const lowVotes=this.brain.pools.get('〜300票')||[];
    const health=this.inputHealth(),hAuto=health.list.find(x=>x.src==='自動取得');
    const diag=[
      ...this.kimari().filter(r=>r.bad.length).map(r=>({cat:'③直すべきもの',text:'決まりを外れた予想がある：'+r.name+'（'+r.bad.length+'レース。新しいのは '+r.bad.at(-1).label+'）'})),
      ...(hAuto?.ng.length?[{cat:'①必要なもの',text:'自動取得の直近'+hAuto.n+'Rで、抜けている項目：'+hAuto.rows.filter(x=>x.ng).map(x=>x.name+'（'+x.have+'/'+x.n+'R）').join('・')+'。'+(health.left?'結果のページから取り直して補っています（残り'+health.left+'R）。':'ページの作りが変わった可能性があります。')}]:[]),
      ...(!this.pol.noOdds&&drift.length>=10?[{cat:'①必要なもの',key:'drop',text:'締切までのオッズの動き（的中組'+drift.length+'件）：確定の払戻は予想時のオッズの中央'+dq(.5).toFixed(2)+'倍、下位5%で'+dq(.05).toFixed(2)+'倍。取りガミ防止はこの動きを見込みます。締切に近いほどオッズが確かかどうかは、貼り直したレースで確かめます。'}]:[]),
      ...(staleDays?[{cat:'①必要なもの',text:'前の日までのレースで、結果を貼っていないものが'+staleDays+'Rあります。'}]:[]),
      ...(noWeather?[{cat:'①必要なもの',text:'天候を取れなかった予想が'+noWeather+'Rあります（通信できないときは不明として扱います）。'}]:[]),
      ...(bn?[{cat:'②増やすべきもの',key:'fav',text:'勝った組が、人気の組（オッズの低い順に3分の1）から来た割合は'+pct(bandCount['堅め']/bn)+'（理論33.3%、'+bn+'R、多い方向の片側検定 '+pText(favP)+'）。'+(favP<.05?'人気の組が理論より多く来ている可能性があります（競馬などで知られる「人気薄の過大評価」と同じ向き）。穴の組は、その分だけ割高になりやすい所です。':'理論との差は、まだ偶然と区別できません。')}]:[]),
      ...(S7?.mada?[{cat:'①必要なもの',text:'当たり外れを数えるのに要る、方式の払戻が、まだ取れていないレースが'+S7.mada+'Rあります。結果のページから取り直して補います。'}]:[]),
      ...(this.integrity.ok?[]:[{cat:'③直すべきもの',text:this.integrity.message}]),
      ...[...this.brain.derived.values()].filter(d=>d.error).length?[{cat:'③直すべきもの',text:'予想を作り直せないレースが'+[...this.brain.derived.values()].filter(d=>d.error).length+'Rあります。'}]:[],
      ...this.state.loop.trials.map(t=>({cat:'④調整すべきもの',text:'確かめ中の案：'+brief(t.change)+'（新しい結果 '+(t.progress||0)+'／'+(t.need||'—')+'R'+(t.wait?'・採用の余裕が戻るのを待っている':'')+'）'})),
      // 後検証の待ち（6.6.0）：採用した案と、版の更新で変えた既定が、変えた後の新しい結果で前より悪くないか
      ...this.postChecks().filter(a=>!a.done).map(a=>({cat:'④調整すべきもの',text:'変えたことの確かめ中：'+(a.short||a.change)+'（変えた後'+(a.by==='外れ具合'?'の':'に買った')+a.n+'R'+(a.need?'・'+a.need+'Rで前と比べる':'')+'）'})),
      ...(engineOff.length?[{cat:'②増やすべきもの',text:'まだ予想に使っていないエンジン'+engineOff.length+'個（'+engineOff.slice(0,3).join('・')+(engineOff.length>3?'など':'')+'）。学習のループが、これまでの記録でふるいにかけ、新しい結果で確かめてから使い始めます。'}]:[]),
      ...(engineLow.length?[{cat:'⑤削除すべきもの',text:'プラスの重みがほとんど無いエンジン'+engineLow.length+'個（'+engineLow.slice(0,5).join('・')+(engineLow.length>5?'など':'')+'）。ほかのエンジンと重なる分を引く役に回っています。無くても同じかどうかは、学習のループが1つずつ試します。'}]:[]),
      {cat:'⑥メタループ',text:'まとめ役'+meta.levels+'段・学習のループ'+this.state.loop.rounds.toLocaleString('ja-JP')+'周（上限なし）。'+(loopStatus(this).join('。')||'案を調べる準備をしています')+'。'}
    ];
    // おすすめ：自信度の高い順、同じ★なら★の元の値（期待値など）の高い順
    const recommend=views.filter(v=>v.status==='結果待ち'&&v.source==='v5'&&open(v)&&!v.outOfScope&&!v.legacyForecast).sort((x,y)=>y.stars-x.stars||(y.starValue??0)-(x.starValue??0));
    const gap=this.roundGap(),pendingLate=views.filter(v=>v.status==='結果待ち'&&v.source==='v5'&&v.close&&Date.parse(v.close)<now-(v.fetched?AUTO_RESULT_MS:0)).length;
    const binomLower=(n,k,q)=>k>=n?1:1-binomUpper(n,k+1,q),M=this.money();
    // ①区分の当たり外れ（全記録・その時点の学習で分けた区分）。見込みは補正つき（人気薄の過大評価と締切までの下がり）、理論は予想時のオッズのまま。
    const kub=this.kubunCount(),sk=S7&&kubunSkill(S7.kubun),nA=kub.ps.length,base=kub.n?kub.M.reduce((a,x)=>a+x[2],0)/kub.n:1/3;
    const extra=[
      ...(bn?[{key:'fav',text:'勝った組は、人気の組から理論（3分の1）より多く来る',n:bn+'R中'+bandCount['堅め']+'R',p:favP,pOpp:binomLower(bn,bandCount['堅め'],1/3),few:binomUpper(bn,bn,1/3)>=.05}]:[]),
      ...(kub.ps.length?[{key:'k_skill',text:'「荒れ」と見たレースは、くじ引きで選ぶより（全体で荒れた割合 '+pct(base)+'）多く荒れる',n:nA+'R中'+kub.ok+'R',p:binomUpper(nA,kub.ok,base),pOpp:binomLower(nA,kub.ok,base),few:binomUpper(nA,nA,base)>=.05},
        {key:'k_more',text:this.pol.noOdds?'「荒れ」と見たレースで、穴の組が来た数は、見込みより少ない':'「荒れ」と見て荒れた数は、見込みより少ない',n:nA+'R・'+(this.pol.noOdds?'来た':'荒れた')+kub.came+'／見込み'+kub.exp.toFixed(1),p:poissonBinomLower(kub.ps,kub.came),pOpp:kub.came>0?1-poissonBinomLower(kub.ps,kub.came-1):1,few:tooFewHits(kub.ps)},
        ...(this.pol.noOdds?[]:[{key:'k_fav',text:'「荒れ」と見たレースで、人気どおりの結果が理論（予想時のオッズ）より多い',n:kub.favP.length+'R・'+kub.fav+'／理論'+kub.favP.reduce((a,b)=>a+b,0).toFixed(1),
          p:kub.fav>0?1-poissonBinomLower(kub.favP,kub.fav-1):1,pOpp:poissonBinomLower(kub.favP,kub.fav),few:tooFewHits(kub.favP)}])]:[]),
      ...(M.longPs.length&&!this.pol.noOdds?[{key:'long',text:'オッズが最も高い4分の1の組（'+M.byOdds.at(-1).lo+'倍以上）は、理論（市場の確率）より当たらない',n:M.longPs.length+'組・的中'+M.longHits+'／理論'+M.longPs.reduce((a,b)=>a+b,0).toFixed(1),
        p:poissonBinomLower(M.longPs,M.longHits),pOpp:M.longHits>0?1-poissonBinomLower(M.longPs,M.longHits-1):1,few:tooFewHits(M.longPs)}]:[]),
      ...(sk?[{key:'k_skill',text:'区分の見立ては、くじ引き（3つに1つ）より当たる',n:sk.n+'R中'+sk.hit+'R',p:sk.p,pOpp:binomLower(sk.n,sk.hit,1/3),few:binomUpper(sk.n,sk.n,1/3)>=.05}]:[]),
      ...(diffs.length?[{key:'model',text:'予想は市場より確か（外れ具合が小さい）',n:diffs.length+'R',p:lossP,pOpp:pairedLess(diffs.map(x=>-x)),few:diffs.length<10}]:[])];
    const Lp=loopParams(this.state.loop.params);
    const P=pdca(this.ledger(),{gap,pendingLate,trials:this.state.loop.trials,adoptions:this.adoptions,drift:this.brain.pools.get('all')||[],extra,level:Lp.level,sims:Lp.measure.sims,free:!!this.pol.noOdds,hou:H,aims:this.pol.noOdds?this.aims():null,
      lossCheck:H&&!this.sport?{name:'予想の確かさ',plan:'くじ引きより良い',actual:kuji.length?'来た組に、くじ引きの'+Math.exp(kuji.reduce((a,b)=>a+b,0)/kuji.length).toFixed(1)+'倍の見込み':'—',check:kuji.length?'くじ引き（どの組も同じ見込み）と比べて、'+(pairedLess(kuji.map(x=>-x))<.05?'はっきり当たりに近いです':'まだ、はっきりしたちがいはありません'):'—'}:{name:'予想の確かさ',plan:'市場より良い',actual:diffs.length?(mean<0?'市場より良い':'市場より悪い')+'（1Rあたり'+Math.abs(mean).toFixed(4)+'）':'—',
        check:diffs.length?(tooFewSign(diffs.length)?'データ不足：現時点では市場より良いか判断できません':'市場より良い方向の片側検定 '+pText(lossP)):'—'}});
    {const h=P.hyp.find(x=>x.key==='model'),k=P.plan.find(x=>x.name==='予想の確かさ');if(h&&k)k.check='【'+h.v+'】'+k.check}
    for(const d of diag){const h=d.key&&P.hyp.find(x=>x.key===d.key);if(h)d.text='【'+h.v+'】'+d.text}
    // 貼り直しどき：締切まで1レース分の間隔を切ったのに、早い時刻のオッズのままの予想
    for(const v of views)if(v.status==='結果待ち'&&v.source==='v5'&&v.close&&gap){const left=(Date.parse(v.close)-now)/60e3;v.left=Math.round(left);v.repasteNow=left>0&&left<=gap&&v.before>gap&&!v.outOfScope&&!v.fetched}
    return {version:VERSION,...(this.sport?{sport:this.sport}:{}),...(this.hou&&!this.sport?{sen:{hon:this.pol.honYen,obi:this.pol.obi,mi:[1,2,3,4,5,6,7,8,9].map(n=>+miSen(this.pol,n).toFixed(4)),miki:this.brain.miki?.summary()||null}}:{}),now:this.now(),integrity:this.integrity,byVersion:this.byVersion(),bySource:this.bySource(),crossChecks:this.crossChecks(),health,shobu:this.shobu(),tane:this.tane?{id:this.tane.id,races:this.tane.races}:null,tenken:(T=>T?{at:T.at||null,list:T.list||[],log:T.log||[]}:null)(this.state.loop.tenken),anaCompare:this.anaCompare(),gaiin:this.gaiin(),kimari:this.kimari(),buyCompare:this.buyCompare(),reliab:this.reliab(),...(this.pol.noOdds?{tanCheck:null,flowCheck:null}:{tanCheck:this.tanCheck(),flowCheck:this.flowCheck()}),yardCheck:this.yardCheck(),postChecks:this.postChecks(),vt:H?null:this.vtSummary(),...(H?{hou:{...S7,...(!this.sport?{pointCompare:pointCompare(this.races.values())}:{}),since:this.state.loop.houAt||null},mae:(o=>o.n?{n:o.n,hit:o.hit,stake:o.stake,back:o.back,net:o.net,from:old.at(-1).date,to:old[0].date}:null)(agg(old))}:{}),counts:{races:all.length,live:!this.sport&&H?L.n:live.length,pending:pending.length,events:this.state.events.length},
      races:views,hi:hi.length,recommend,pending:views.filter(v=>v.status==='結果待ち'&&v.source==='v5'),
      stats:{live:L,hitTest,byType,byStar,recalc:recAgg,recType,recStar,v4:v4Agg,curve,daily},
      learning:{loopShare:loopParams(this.state.loop.params).share,vars:this.varsList(),metaLog:this.state.loop.metaLog||[],meta,weights,groups,bands,diag,loss:{n:diffs.length,mean,p:lossP,points,...(kuji.length?{kuji:{n:kuji.length,bai:Math.exp(kuji.reduce((a,b)=>a+b,0)/kuji.length)}}:{})},...(H&&!this.sport?{genin:this.brain.genin.summary(),shurui:this.brain.shurui.summary()}:{}),memory:this.brain.mem.toJSON(),stat:this.brain.mem.stats?.[1]?.summary()||null,mio:{...this.brain.mio.summary(),with:[...this.races.values()].filter(r=>settled(r)&&this.shirabe(r).sz).length},
      // 材料の学び（6.48.0、kikime.mjs）。site＝ほかのサイトの材料が入ったレース
      kiki:{...kikiOf(this.brain),site:[...this.races.values()].filter(r=>settled(r)&&this.shirabe(r).site).length},kau:{tan:this.brain.kau.tan.summary(),plain:this.brain.kau.comb.summary()},cfg:this.cfg,pol:this.pol,adoptions:this.adoptions,
        loop:this.loopView()},
      pdca:{...P,do:{...P.do,predictions:all.filter(r=>r.frozen).length,pending:pending.length,gap}},redo:this.redo(),
      kubun:H?null:{line:this.pol.noOdds?Math.round(ownCuts(this.pol,this.rate).ana):null,M:kub.M,n:kub.n,ok:kub.ok,came:kub.came,cheap:kub.cheap,exp:kub.exp,live:kub.live,scale:this.kubunScale(),rel:relTable(this.brain.rel).map(x=>({...x,buy:this.pol.buyBand?.[x.type]||x.type}))},
      money:(({longPs,...x})=>x)(M),
      drafts:Object.entries(this.state.drafts).map(([id,d])=>({id,has:Object.keys(d).filter(k=>!k.startsWith('_')),error:d._error||null}))};
  }

  // 画面へ送る集計（6.18.0）：レースの一覧は直近 days 日分だけにする。それより前は、成績の集計にだけ入れる（記録が増えても、画面が重くならないように）
  //  7.2.0：記録も学びも変わっていなければ、2分までは前の答えを使う（画面は30秒ごとに見に来るので、そのたびに全部を数え直さない）。学習のループの様子だけは、いつも新しくする
  screen(days=14){
    if(this.hou){
      const L=this.state.loop,t=Date.parse(this.now()),key=[days,this.gen,this.state.events.length,this.integrity.ok,jst(this.now()).slice(0,10),L.rounds,L.tests,L.log?.length,L.post?.length,L.tenken?.at,(L.trials||[]).map(x=>x.progress).join(),JSON.stringify(L.params||null).length,Object.keys(this.state.drafts).length,this.zen?.n].join('|'),c=this._gamen;
      if(c?.key===key&&t>=c.t&&t-c.t<120e3)return {...c.v,now:this.now(),learning:{...c.v.learning,loop:this.loopView()}};
      const {hi,...S}=this.summary(days),v={...S,races:S.races.map(usui),pending:S.pending.map(usui),recommend:undefined,olderDays:Math.max(0,hi-days)};if(this._views?.size>S.races.length+200){const ids=new Set(S.races.map(x=>x.id));for(const id of this._views.keys())if(!ids.has(id))this._views.delete(id)}
      this._gamen={key,t,v};return v;
    }
    const S=this.summary(),list=[...new Set(S.races.map(v=>v.date))].sort().reverse(),keep=new Set(list.slice(0,days));
    // 6.23.0：画面に中身を出さないレース（買わなかったもの・荒れ以外で買ったもの）は、数えるのに要る分だけにする（送る量が1.4MB→0.6MB。スマホの電池のため）
    const thin=v=>v.tickets.length&&inScope(v.type,this.pol)?v:{id:v.id,label:v.label,date:v.date,venue:v.venue,round:v.round,source:v.source,status:v.status,type:v.type,outOfScope:v.outOfScope,close:v.close,at:v.at,stake:v.stake,back:v.back,...(v.dropped?{dropped:true}:{}),...(v.past?{past:true}:{}),tickets:v.tickets.map(t=>({k:t.k}))};
    return {...S,races:S.races.filter(v=>keep.has(v.date)||v.status==='結果待ち').map(thin),pending:S.pending.map(thin),recommend:undefined,olderDays:Math.max(0,list.length-days)};
  }
  // 1レースのくわしい中身（7.0.0。画面で押したときに取りに行く）
  //  q：朝の予想だけのレースの、判別に使った出走表（7.1.0。記録には入れていないので、取得の側から受け取る）。選手の表と、選んだ理由を足して出す
  // 当たったときの額の幅（7.7.0、競輪）：3回に2回くらいは、ここに入る。これまでの見込みと本当の払戻のずれから（選んだ組の当たり97回のうち、67回がこの幅だった）
  habaOf(f){const H=this.brain.hou;return !this.sport&&this.hou&&f?.nerai&&f.tickets?.length&&H.n?f.tickets.map(t=>{const h=houOf(t.k),m=t.yen/H.shiki(h,ritu(h))[4],s=1.1*H.sg(h);return [Math.max(100,m*Math.exp(-s)),m*Math.exp(s)].map(v=>50*Math.round(v/50))}):null}
  detail(id,q=null){const v=this.detail0(id,q),h=this.habaOf(this.races.get(id)?.frozen);return h?{...v,haba:h}:v}
  detail0(id,q=null){const r=this.races.get(id);if(!r)throw Error('そのレースの記録がありません。');if(!r.asa||!q)return this.view(r);const v=this.view({...q,...r,riders:q.riders,groups:q.groups,weather:q.weather,scratched:q.scratched,grade:q.grade,div:q.div}),why=v.why||this.konkyo(q,r.frozen);return why?{...v,why}:v}
  // 学習のループの様子（画面用）：いましていること、確かめ中の案、調べた案（良い順）、記録
  loopView(){
    const L=this.state.loop,board=(k,B)=>B&&{step:B.step,n:B.n,total:B.total||null,done:Object.keys(B.rows||{}).length,inert:Object.values(B.rows||{}).filter(x=>x.same).length,result:B.result||null,
      top:Object.values(B.rows||{}).filter(x=>!x.same).sort((a,b)=>b.z-a.z).slice(0,6).map(x=>({change:x.change,z:x.z,gain:x.gain,base:x.base??null,cand:x.cand??null}))};
    return {rounds:L.rounds,tests:L.tests||0,status:loopStatus(this),trials:L.trials.map(({value,...t})=>t),log:L.log.slice(-40).reverse(),counts:L.counts,kuse:kuseView(this),board:Object.fromEntries(Object.keys(KIND).map(k=>[k,board(k,L.scan?.[k])]))};
  }
  // 学習のループの1周（loop.mjs）。何周でも回せる（上限なし）。
  //  exploreOnce：最後まで続けて計算する。explore：少しずつ計算し、間に wait() をはさむ（計算の間も、画面や自動取得が待たされない）
  exploreOnce(){const g=roundSteps(this);let x;while(!(x=g.next()).done);return x.value}
  async explore(wait,slice=40){const g=roundSteps(this);let x,t=Date.now(),busy=0;for(;;){x=g.next();const d=Date.now()-t;if(x.done)return {...x.value,busy:busy+d};if(d>=slice){busy+=d;await wait();t=Date.now()}}}
  // 書き出し（AIが読める形）。出来事の記録と、その時点の成績・学習の要約を一緒に入れる。
  // 自己分析（6.4.0）：AIや人が最初に読む短い要約。書き出しの先頭に置くので、ファイル全体を読まなくても（ドライブの一覧の抜き書きでも）成績と学習の状態が分かる
  analysis(sum=this.summary(1)){
    const st=sum.stats,L=sum.learning,r3=x=>Math.round(x*1000)/1000;
    const f=x=>x&&{n:x.n,...(x.skip?{購入なし:x.skip}:{}),的中:x.hit,投資:x.stake,払戻:x.back,回収率:x.stake?r3(x.back/x.stake):0,...(x.gami!=null?{取りガミ:x.gami}:{})};
    const live=sum.races.filter(v=>v.source==='v5'&&v.result&&v.stake>0);
    const by=key=>{const m={};for(const v of live){const k=String(v[key]);const o=m[k]||(m[k]={n:0,的中:0,投資:0,払戻:0});o.n++;if(v.status==='的中')o.的中++;o.投資+=v.stake;o.払戻+=v.back||0}
      for(const o of Object.values(m))o.回収率=o.投資?r3(o.払戻/o.投資):0;return m};
    const Lp=this.state.loop||{};
    if(this.hou)return this.analysisHou(sum,f,r3);
    return {説明:'自己分析（書き出し時点）。成績＝実際に予想した分（Ver.5以降）、再現＝引き継いだ記録も今の方式で予想時点から作り直した試算。予想の確かさ＝予想と市場の外れ具合の差（負なら予想の方が良い）。',
      件数:sum.counts,成績:f(st.live),区分別:Object.fromEntries(Object.entries(st.byType||{}).map(([k,x])=>[k,f(x)])),自信度別:(st.byStar||[]).map(x=>({星:x.s,...f(x)})),
      グレード別:by('grade'),車立別:by('field'),再現:f(st.recalc),再現の区分別:Object.fromEntries(Object.entries(st.recType||{}).map(([k,x])=>[k,f(x)])),
      取り込み方:(()=>{const c=this.crossChecks();return {説明:'貼り付け（チャリロト）と自動取得（楽天Kドリームス、6.9.0から）の成績と、両方があるレースの出走表の照らし合わせ',成績:this.bySource().map(x=>({取り込み:x.src,R:x.n,的中:x.hit,回収率:x.stake?Math.round(1000*x.back/x.stake)/10:null})),照らし合わせ:{件数:c.n,一致:c.same,違い:c.recent}}})(),
      穴と大穴:{説明:'今の買い方を、これまでの荒れのレース'+sum.anaCompare.races+'Rに当てはめて選んだ組（試算。的中/点数・回収率｜締切後のオッズから出した見込み）',...Object.fromEntries(sum.anaCompare.rows.map(x=>[x.name,x.hit+'/'+x.pts+'・'+(x.stake?pct(x.back/x.stake):'—')+'｜'+(x.exp.pts?pct(x.exp.ev/100/x.exp.pts):'—')]))},
      入力の見張り:{説明:'直近のレースで、予想と学習に使う項目が埋まっている割合（6割に満たなければ抜け）',抜け:sum.health.ng,補う残り:sum.health.left,...Object.fromEntries(sum.health.list.map(x=>[x.src,Object.fromEntries(x.rows.map(y=>[y.name,y.have+'/'+y.n]))]))},
      並行記録:(()=>{const V=this.vtSummary(),r3=x=>x==null?null:Math.round(1000*x)/1000;return {説明:'区分→人気帯の並行記録（検証用、購入とは別）。結果の物差しは固定（下位25％堅め・中央50％標準・上位25％荒れ、うち上位5％大穴）。再現＝各レースより前の結果だけで作り直した試算、実際＝予想の時に固定した記録（6.8.0から）',結果の物差し:V.yard,荒れ見込みの確かさ:{幅:V.cal.map(c=>({幅:c.lo+'〜'+c.hi,R:c.n,見込み:r3(c.pred),実際:r3(c.real)})),荒れの割合:r3(V.base),外れ具合:{見込み:r3(V.brier.model),いつも同じ割合:r3(V.brier.base)},見分ける力:{較正後:r3(V.auc.cal),較正前:r3(V.auc.raw)}},再現:V.recalc,実際:V.live,実際のR:V.liveN}})(),
      区分と配当の関係:{説明:'区分ごとの、レースの割合・結果（払戻の3等分）の割合・払戻の中央・買う帯。結果は予想の時点の境目で分けた位置',表:relTable(this.brain.rel).map(x=>({区分:x.type,レース数:x.n,レースの割合:r3(x.ratio),結果の割合:x.share&&{堅め寄り:r3(x.share[0]),標準寄り:r3(x.share[1]),荒れ寄り:r3(x.share[2])},払戻の中央:x.payMed,買う帯:this.pol.buyBand?.[x.type]||x.type}))},
      区分と配当の物差し:{説明:'区分は区分の決め方の値（1番人気の配当＝いちばん低いオッズ×100円など）、結果は払戻。どちらも同じ車立ての過去レースを3等分した境目（円）',...this.kubunScale()},
      日別:(st.daily||[]).slice(-10),予想の確かさ:L.loss,勝った組の帯:L.bands,
      診断:(L.diag||[]).map(d=>d.cat+'：'+String(d.text).slice(0,140)),
      メタループ:{段:L.meta?.levels,学習者:L.meta?.learners,上位:(L.meta?.best||[]).slice(0,3)},
      エンジン:{使う数:L.cfg?.use?.length,重みの上位:(L.weights||[]).slice(0,8).map(x=>x.id+' '+x.name+' '+r3(x.w))},
      学習のループ:(()=>{const V=this.loopView(),show=B=>B&&{段階:B.step,記録:B.n,調べた数:B.done+'/'+(B.total??'—'),効かない案:B.inert,結び:B.result,良い順:B.top.map(x=>x.change+'（z='+x.z+'・差'+x.gain+'）')};
        return {周:Lp.rounds,判定:Lp.tests||0,数:Lp.counts,様子:V.status,確かめ中:(Lp.trials||[]).map(t=>t.change+'（'+(t.progress||0)+'/'+t.need+'R）'),買い方の案:show(V.board.policy),見込みの案:show(V.board.buy),予想の案:show(V.board.model),最近:(Lp.log||[]).slice(-8).map(x=>x.text)}})(),
      締切のオッズの見込みの点検:(()=>{const c=this.flowCheck();return c&&{説明:'買う時に出した締切のオッズの見込みと、締切後のオッズのずれのまん中（±）',R:c.n,今のオッズのまま:r3(c.now),これまでの下がり方で:r3(c.drop),この見込みで:r3(c.model),割安さの残る割合:r3(c.keep),学んだレース:c.learned,買った組の見込み:c.pick&&{組:c.pick.n,買う時:Math.round(c.pick.said),締切後:Math.round(c.pick.real)}}})(),
      物差しの点検:(()=>{const c=this.yardCheck();return c&&{説明:'締切後のオッズから出した見込みの当たり・払戻と、実際（買った組）',R:c.n,見込みの当たり:r3(c.expected),実際の当たり:c.hits,見込みの回収率:r3(c.ev/c.stake),実際の回収率:r3(c.back/c.stake),締切後のオッズがあるレース:c.races}})(),
      買い方の変数:{区分ごとに買う帯:L.pol?.buyBand,点数の上限:L.pol?.ptsCap,点数の下限:L.pol?.ptsMin,点数の上限_星:L.pol?.ptsMax,基準:L.pol?.tau,帯の決め方:L.pol?.bandBy,区分の決め方:L.pol?.typeBasis,自信度の元:L.pol?.starBasis}};
  }
  // 方式と区分を判別する版の、書き出しの頭に付ける要約（7.0.0）
  analysisHou(sum,f,r3){
    const st=sum.stats,L=sum.learning,h=sum.hou,x=a=>({n:a.n,的中:a.hit,増えた:a.up,投資:a.stake,払戻:a.back,回収率:a.stake?r3(a.back/a.stake):0,見込みの当たり:a.P,見込みの払戻:a.E}),T=A=>Object.fromEntries(A.map(a=>[a.name,x(a)])),V=this.loopView();
    return {説明:'自己分析（書き出し時点）。成績＝方式と区分を判別して実際に予想した分（Ver.7.0.0から）。試算＝これまでのレースを、今の判別で予想し直したもの（その方式の払戻が分かるレースだけ）。前の買い方＝Ver.6までの3連複・穴。予想の確かさの kuji＝来た組に付けていた見込みが、くじ引きの何倍か（オッズは採点にも使わない）。',件数:sum.counts,
      成績:x(h.all),...(h.pointCompare?{点数の比較:h.pointCompare}:{}),方式別:T(h.byHou),区分別:T(h.byType),自信度別:T(h.byStar),区分の見立て:h.kubun,見込みと実際:h.awase,払戻を確かめているレース:h.mada,試算:h.sai&&{期間:h.sai.from+'〜'+h.sai.to,全部:x(h.sai.all),方式別:T(h.sai.byHou),区分別:T(h.sai.byType),自信度別:T(h.sai.byStar)},前の買い方:sum.mae&&f(sum.mae),
      入力の見張り:{抜け:sum.health.ng,補う残り:sum.health.left,...Object.fromEntries(sum.health.list.map(y=>[y.src,Object.fromEntries(y.rows.map(z=>[z.name,z.have+'/'+z.n]))]))},自己点検:(sum.tenken?.list||[]).map(y=>y.name+'：'+(y.ok===null?'まだ':y.ok?'正常':'外れ')+' '+y.now),日別:(st.daily||[]).slice(-10),予想の確かさ:L.loss,診断:(L.diag||[]).map(d=>d.cat+'：'+String(d.text).slice(0,140)),
      メタループ:{段:L.meta?.levels,学習者:L.meta?.learners,上位:(L.meta?.best||[]).slice(0,3)},エンジン:{使う数:L.cfg?.use?.length,重みの上位:(L.weights||[]).slice(0,8).map(y=>y.id+' '+y.name+' '+r3(y.w))},
      学習のループ:{周:this.state.loop.rounds,判定:this.state.loop.tests||0,様子:V.status,確かめ中:(this.state.loop.trials||[]).map(t=>t.change+'（'+(t.progress||0)+'/'+t.need+'R）'),最近:(this.state.loop.log||[]).slice(-8).map(y=>y.text)},買い方の変数:this.sport?{当たりやすさの重み:L.pol?.houA,増えたとみなす戻り:L.pol?.houGoal,使わない方式:L.pol?.houOff,点数の上限:L.pol?.ptsCap}:{穴の線:L.pol?.honYen,中穴と大穴の線:L.pol?.obi,見送りの線:L.pol?.miMin,見送りの線の下げ方:L.pol?.miTen,増えたとみなす倍率:L.pol?.masu,一点ごとの下限:L.pol?.houMin,中穴の枠:L.pol?.wakuMin,戻りの重み:L.pol?.modoB,軸の候補:L.pol?.jikuN,点数の上限:'なし'},...(this.sport?{}:{結果からの直し:{額の読み:this.brain.nedan.summary(),原因の取り込み:(({hoka,...x})=>({...x,ほか:+hoka.use.toFixed(3)}))(this.brain.genin.summary()),種類ごと:this.brain.shurui.summary(),見込みの言いすぎ:+this.brain.miki.hi1.toFixed(3)}})};
  }
  exportJSON(){
    const sum=this.summary(14);
    return {format:FORMAT,...(this.sport?{sport:this.sport}:{}),version:VERSION,exportedAt:this.now(),integrity:this.integrity,
      自己分析:this.analysis(sum),
      説明:nameOfSport(this.sport)+'予想Ver.5の記録。events は追記だけの出来事（取り込み・予想・結果・採用）で、各 hash は前の hash を含む。summary は書き出し時点の成績と学習の要約。',
      events:this.state.events,loop:this.state.loop,drafts:this.state.drafts,
      summary:{stats:sum.stats,learning:{...sum.learning,loop:undefined},pdca:sum.pdca,counts:sum.counts,
        reviews:sum.races.filter(v=>v.review).map(v=>({id:v.id,status:v.status,review:v.review}))}};
  }
  static restore(json,opts){
    if(json?.format!==FORMAT||!Array.isArray(json.events))throw Error('このシステム（Ver.5〜7）の書き出しJSONではありません。');
    return new this({format:FORMAT,...(json.sport?{sport:json.sport}:{}),version:VERSION,created:json.events[0]?.at||json.exportedAt,events:json.events,drafts:json.drafts||{},loop:json.loop||undefined},opts);
  }
  // 復元（6.1.0）：今の記録があっても復元できる。控えの記録を土台にし、今の記録にしかないレース・予想・結果を後ろに足す（どちらも消さない）。
  // 同じ記録の続き（先頭からの指紋が同じ部分）は足さない。学習の採用（adopt）は控えの側を使い、今の記録の採用は足さない（少ない記録で決めたため。学習のループが改めて確かめる）。
  // 土台にするのは出来事の多い方（小さい控えを押しても、大きい記録の採用・学習を捨てない）。少ない方のレース・結果を足す
  static merge(json,current,opts){
    const real=L=>(L||[]).reduce((n,e)=>n+(e.type!=='tane'),0); // はじめの学びの印は、数に入れない（6.52.0）
    if(real(current?.events)>real(Array.isArray(json?.events)?json.events:[])){
      if(json?.format!==FORMAT||!Array.isArray(json.events))throw Error('このシステム（Ver.5〜7）の書き出しJSONではありません。');
      const chk=System.prototype.verify.call({state:{events:json.events}});
      if(!chk.ok)throw Error('選んだ控えは書き換えられています（'+chk.message+'）。別の控えを選んでください。');
      return this.merge({format:FORMAT,...(json.sport?{sport:json.sport}:{}),events:current.events,drafts:current.drafts,loop:current.loop},{events:json.events,drafts:json.drafts},opts);
    }
    const sys=this.restore(json,opts);
    if(!sys.integrity.ok)throw Error('選んだ控えは書き換えられています（'+sys.integrity.message+'）。別の控えを選んでください。');
    const cur=current?.events||[],base=json.events;
    let k=0;while(k<cur.length&&k<base.length&&cur[k].hash===base[k].hash)k++;
    const added={races:0,updates:0,results:0};
    for(const ev of cur.slice(k)){
      const d=ev.data;
      if(ev.type==='import'){const fresh=(d.races||[]).filter(r=>!sys.races.has(r.id));if(fresh.length){sys.append('import',{...d,races:fresh});added.races+=fresh.length}}
      else if(ev.type==='predict'){if(!sys.races.has(d.race.id)){sys.append('predict',d);added.races++}}
      else if(ev.type==='update'){const r=sys.races.get(d.race.id);if(r&&!r.result){sys.append('update',d);added.updates++}}
      else if(ev.type==='result'){const r=sys.races.get(d.id);if(r&&!r.result){sys.append('result',d);added.results++}}
      else if(ev.type==='result-fix'){if(sys.races.has(d.id)){sys.append('result-fix',d);added.results++}}
      else if(ev.type==='fill'){
        const r=sys.races.get(d.id);if(!r)continue;
        // 旧枝の追加払戻は、同一の確定結果に結び付いているものだけ足す。
        // 原本の払戻や既に照合した金額を置換しない。枝の全イベントは控えに残る。
        const {pays,paysAdd,...other}=d,payouts=[...(pays||[]),...(paysAdd||[])],src=(()=>{
          if(!payouts.length)return null;
          for(let i=ev.seq-2;i>=0;i--){const x=cur[i];if((x.type==='result'||x.type==='result-fix')&&x.data.id===d.id)return x.data.result;
            if(x.type==='import'){const q=x.data.races.find(q=>q.id===d.id);if(q?.result)return q.result}}
          return null;
        })(),add=src?verifiedPayoutAdd(r.result,{...src,finish:d.finish?.length?d.finish:src.finish?.length?src.finish:r.result?.finish,pays:payouts}):[];
        if(add.length||(d.groups?.length&&!hasLines(r))||(d.finish?.length&&r.result&&!(r.result.finish?.length>=3))||(d.closing&&r.result&&!r.result.closing)){
          sys.append('fill',{...other,...(add.length?{paysAdd:add}:{})});added.fills=(added.fills||0)+1}
      }
    }
    sys.state.drafts={...(json.drafts||{}),...(current?.drafts||{})};
    if(added.races||added.updates||added.results||added.fills)sys.rebuild();
    return {sys,added};
  }
  // 記録の目印：最初の出来事の指紋の先頭8文字（同じ記録から復元すれば同じ目印になる）。控えのファイル名に付け、別の記録で上書きしないようにする
  get chain(){return this.state.events[0]?.hash.slice(0,8)||null}
}
