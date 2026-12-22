// 競輪予想 Ver.6 のシステム本体（記録の形はVer.5と同じ keirin-v5）。ブラウザでもターマックスでも、同じこの部品が動く。
// 記録は「出来事（取り込み・予想・結果・採用）」を追記するだけ。各出来事は前の出来事のハッシュを含み、
// 1文字でも書き換えると検出できる（システムが出した値は、利用者も含め誰も手で変えられない）。
import {norm} from './text.mjs';
import {splitPages,readRace,officialResult,resultPages} from './paste.mjs';
import {readCard} from './card.mjs';
import {ridersFrom,oddsFrom,key as comboKey} from './text.mjs';
import {sourceText,SITE} from './kdreams.mjs';
import {fromV4} from './import.mjs';
import {replay,predict,settled,timeOf,relTable} from './brain.mjs';
import {VT_SETTINGS,YARDSTICK,CAL_BINS,poolFor,cutsOf,labelOf,vtSettle,LABELS,aucOf} from './anaband.mjs';
import {defaults,engines,withDefaults,engineName} from './engines.mjs';
import {grid} from './meta.mjs';
import {policyDefaults,TYPES,bandOf,cumFor,withPolicyDefaults} from './policy.mjs';
import {sha256,canonical} from './sha256.mjs';
import {pairedLess,pText,poissonBinomLower,tooFewHits,tooFewSign,signTest,binomUpper,signNeed} from './stats.mjs';
import {racesNeeded} from './stats.mjs';
import {rng,proposeModel,proposePolicy,policyOutcome,compareModel,comparePolicy,compareMode,better,cannotPass,judgeCost,wealthMax,refillWealth,rewardWealth} from './explore.mjs';
import {raceLedger,pdca} from './pdca.mjs';
import {calProbs,ticketEV,simulate,bootstrapROI,drawdown,outlook} from './money.mjs';
import {payClass,KUBUN_RESULT,payCuts,classify} from './policy.mjs';

export const VERSION='6.17.0';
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
  for(const r of race.riders){const i=race.groups.findIndex(g=>g.includes(+r.n));if(i<0)continue;const g=race.groups[i];r.team=i+1;r.line=i+1;r.lineSize=g.length;r.linePos=g.length===1?0:g.indexOf(+r.n)+1}
  return race;
}
export const hasLines=r=>Array.isArray(r?.groups)&&r.groups.length>0;
// 後から補えるもの（6.15.0）：自動取得のレースで、並びと、結果の着順が抜けていないか
export const lacksOf=r=>[...(!hasLines(r)?['並び']:[]),...((r?.result?.kind==='normal'||r?.result?.kind==='deadheat')&&!(r.result.finish?.length>=3)?['着順']:[]),
  // 締切後のオッズ（6.17.0）：自動取得のレースは、結果のページから3連複・3連単の確定オッズも残す
  ...(r?.fetched?.code&&r?.result?.kind==='normal'&&!r.result.closing?['締切後のオッズ']:[])];
// 締切後のオッズが、記録した払戻と合うか（合わなければ、まだ確定していないページなので使わない）
export const closingOK=(c,wins)=>!!c?.odds&&!!c.p&&wins.length>0&&wins.every(w=>{const o=c.odds[w.k];return o>=1&&Math.abs(o*100-w.pay)<=Math.max(20,w.pay*.02)});
export function fetchedBase(card,odds,ref,now){
  const active=card.riders.filter(r=>!r.scratched),gs=card.groups,lineOf=n=>gs?1+gs.findIndex(g=>g.includes(n)):'-';
  const rawRiders=active.map(r=>[r.n,r.name,r.score.toFixed(2),r.win,r.top2,r.top3,lineOf(r.n)].join(' ')).join('\n');
  const riders=ridersFrom(rawRiders),rawOdds=odds.odds.map(o=>o.k+' '+o.odds).join('\n'),prices=oddsFrom(rawOdds,riders);
  return {id:[card.date,card.venue,card.round].join('|'),venue:card.venue,date:card.date,round:card.round,grade:card.grade,div:card.div,riders,rawRiders,odds:prices,rawOdds,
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
export const label=r=>r.date.slice(5).replace('-','/')+' '+r.venue+' '+r.round+'R';
// 的中した組と払戻（同着なら2組以上）。収支はこれで数える。学習（予想の確かさ）は同着を使わない。
export const winsOf=res=>res?.kind==='normal'?[{k:res.k,pay:res.pay}]:res?.kind==='deadheat'?res.wins:[];
export const paid=r=>r.result?.kind==='normal'||r.result?.kind==='deadheat';
export function payOf(res,tickets){const w=winsOf(res);let back=0,hit=false;for(const t of tickets||[]){const x=w.find(v=>v.k===t.k);if(x){hit=true;back+=x.pay}}return {hit,back}}

// 結果が出たら、数える予想を決める：公式締切より前に貼った予想のうち最後のもの。締切後の貼り直しは数えない（記録には残す）。
function activate(r){
  const close=Date.parse(r.result?.officialClose||'');if(!r.versions?.length||!Number.isFinite(close)||Date.parse(r.at)<close)return;
  const all=[...r.versions,(({versions,result,...cur})=>cur)(r)],i=all.findLastIndex(v=>Date.parse(v.at)<close);
  if(i<0)return;
  const {result}=r,keep=all.slice(0,i),late=all.slice(i+1);
  for(const k of Object.keys(r))delete r[k];
  Object.assign(r,all[i],{result,versions:keep,lateVersions:late.map(v=>v.at)});
}
// 探索ループ自身の変数（初めの値）。どれも変数で、画面の一覧に出る。直す決まりがあるもの：枠の数・案を動かす幅・採用の基準。
export const LOOP_DEFAULTS=Object.freeze({
  slots:2,waiting:0,idle:0,
  steps:{model:1,policy:1},screens:{model:[],policy:[]},stepCount:{model:0,policy:0}, // 案を動かす幅：予想の案と買い方の案で別々に持つ（5.14.0）
  stepMin:.125,stepMax:8,                            // 案を動かす幅の範囲（元の幅の8分の1〜8倍）
  alpha:.05,fdr:.05,alphaMax:.5,postMin:3,          // 採用の基準：判定1回ごとに5%（検証の回数では小さくしない）。後検証の外れの割合が fdr を超えたら半分に、半分を下回れば1.5倍（上は alphaMax）
  refill:50,free:.5,cap:2,wealth:null,seen:null,     // 採用の余裕：新しい結果 refill 件で基準1回分戻る。偶然の確率が free を超えた判定は使わない。上限は判定 cap 回分
  power:.8,                                          // 予想の案：選別での差が本当なら、この確率で見分けられるだけの新しい結果を待ってから判定する
  target:.2,stepFactor:1.22,window:20,every:10,      // 案を動かす幅：選別を通る割合の目安（5回に1回）と直し方
  wait:5,idleMax:200,                                // 検証の枠：待っている良い案がこの数で1つ増やし、空きがこの周数で1つ減らす
  rel:{minFresh:20,zeroFresh:40,factor:2},modelMin:10,maxFresh:200, // 長引く検証の見送り・予想の案の最少件数
  mv:{model:1.3,edge:.05,tau:1.1,gami:2},            // 案を動かす元の幅
  postLooks:[50,100,200,400],postP:.05,postHits:8,   // 変えたことの確かめ（後検証）：買ったレースがこの件数になったときに判定する・偶然と区別する基準・片方だけの当たりがこの件数になるまでは良い・悪いと言わない（6.17.0）
  level:.05,                                         // 検証の判定の基準（成績の表）
  share:.05,                                         // 探索ループが使う計算の割合（スマホの負担）
  measure:{sims:20000,boot:5000,horizon:100,horizonSims:4000}  // 資金管理の試算の回数と見通しのレース数
});
export const loopParams=p=>{const d=structuredClone(LOOP_DEFAULTS),x={...d,...(p||{})};x.rel={...d.rel,...(p?.rel||{})};
  for(const k of ['steps','screens','stepCount'])x[k]={...d[k],...(p?.[k]||{})};x.mv={...d.mv,...(p?.mv||{})};x.measure={...d.measure,...(p?.measure||{})};return x};
const W=cmp=>cmp.mode==='agree'?'区分が結果と一致':cmp.mode==='rate'?'収支が良い':'的中';
export function emptyState(now=new Date().toISOString()){
  return {format:FORMAT,version:VERSION,created:now,events:[],drafts:{},loop:{rounds:0,log:[],counts:{},trials:[],tests:0}};
}
const hashOf=ev=>sha256(ev.prev+canonical({seq:ev.seq,at:ev.at,type:ev.type,data:ev.data}));

// 版の更新で変えた既定（後検証に登録する）
const DEFAULT_CHANGES=[{id:'6.17.0',key:'rankBasis',prev:'予想',
  change:'帯の中の選び方の既定の変更（Ver.6.17.0）：3連単のオッズと見比べて割安な順に買う（前は来やすい順。実物4レースで、穴の組の見込みの回収率 平均67%→割安な2点 91%）'},
  {id:'6.13.0',key:'pickMode',prev:'来やすい順',
  change:'買い目の選び方の既定の変更（Ver.6.13.0）：荒れのレースは中穴（標準の配当）の組から来やすい順に買う（利用者の指示「回収率を最重視」。記録107Rの再現で、来やすい順3点 回収率94%→中穴3点 99%）'},
  {id:'6.13.0-点数',key:'ptsCap',prev:3,
  change:'点数の上限の既定の変更（Ver.6.13.0）：3点→2点（利用者の指示「回収率を最重視」。記録107Rの再現で、中穴3点 回収率99%→2点 109%）'},
  {id:'6.10.0',key:'typeBasis',prev:'1番人気の配当',
  change:'区分の決め方の既定の変更（Ver.6.10.0）：結果が荒れ寄り（払戻がそれまでの上位3分の1）になる確率（荒れの見込み）を、同じ車立ての過去レースで3等分して決める（利用者の指示「確実性を完璧に」。記録の再現で、荒れの区分で買ったレースの的中33→38・回収率75%→88%、本当に荒れた割合は39%のまま）'},
  {id:'6.6.0',key:'buyBand',prev:{堅め:'堅め',標準:'標準',荒れ:'荒れ'},
  change:'買い方の既定の変更（Ver.6.6.0）：区分より1段人気寄りの帯から買う（標準の区分は「堅め」、荒れの区分は「標準」の帯。記録239Rの再現で回収率62%→89%）'},
  {id:'6.8.3',key:'gamiQ',prev:.05,
  change:'取りガミ防止の見込み幅の既定の変更（Ver.6.8.3）：オッズの下がりを下から5％→25％で見込む（3点を落としにくく。記録94Rで的中25→32）'},
  {id:'6.8.2',key:'pickMode',prev:'帯',
  change:'買い目の選び方の既定の変更（Ver.6.8.2）：荒れのレースは帯を問わず「来やすい順に3点」（利用者の指示：的中優先。記録94Rで的中28→32）'},
  {id:'6.7.0',key:'typeBasis',prev:'混戦度',
  change:'区分の決め方の既定の変更（Ver.6.7.0）：1番人気の配当（いちばん低いオッズ×100円）を、同じ車立ての過去レースで3等分して決める（区分・配当・オッズを「円」でつなぐ。利用者の指示）'}];
// 版の更新で変えた既定の後検証か（6.8.4）。探索ループの採用の基準を動かす材料にはしない
const isVersionPost=a=>!!a.byVersion||(!/^戻す：/.test(a.change||'')&&/既定の変更（Ver\./.test(a.change||''));
const verGE=(a,b)=>{const p=String(a||'0').split('.').map(Number),q=String(b).split('.').map(Number);for(let i=0;i<3;i++){if((p[i]||0)!==(q[i]||0))return (p[i]||0)>(q[i]||0)}return true};
const yenOf=x=>Math.round(x).toLocaleString('ja-JP')+'円';
export class System{
  constructor(state,{now=()=>new Date().toISOString(),weather=async()=>null}={}){
    if(state?.format!==FORMAT)throw Error('Ver.5の記録ではありません。');
    state.loop??={rounds:0,log:[],counts:{},trials:[],tests:0};state.drafts??={};
    this.state=state;this.now=now;this.weather=weather;
    this.integrity=this.verify();
    this.materialize();this.rebuild();this.defaultChanges();
  }
  // 版の更新で買い方の既定を変えたとき（6.6.0）：探索ループが採用した案と同じく、変えた後の新しい結果で前の既定と比べる（後検証）。
  // 検証中の買い方の案は新しい既定に合わせ直し、同じ変数を動かす案は外す。探索ループが採用した値があるときは、そちらを優先して何もしない。
  // 後検証で前より悪かった変更を戻す案（6.7.3）：前の値を、検証の先頭に入れる（ほかの案と同じく、この後の新しい結果だけで確かめて採用する）。
  // 前は「戻す案を試します」と書くだけで、戻す案はたまたま出るのを待っていた
  revertTrial(a,est={}){
    const L=this.state.loop,value=structuredClone(a.prev),change='戻す：'+a.change.replace(/^戻す：/,'');
    const same=t=>t.kind===a.kind&&canonical(a.kind==='model'?withDefaults(t.value):withPolicyDefaults(t.value))===canonical(a.kind==='model'?withDefaults(value):withPolicyDefaults(value));
    if((L.trials||[]).some(same))return null;
    const t={kind:a.kind,value,change,since:this.state.events.length,progress:0,revert:true,...(a.kind==='model'?{need:Number.isFinite(est.need)?Math.min(est.need,loopParams(L.params).maxFresh):loopParams(L.params).maxFresh}:{needM:est.needM??0})};
    L.trials=[t,...(L.trials||[])];return t;
  }
  // 区分→人気帯の並行記録（検証用・6.8.0）の集計。購入候補とは別。
  //  再現：記録全体を、各レースより前の結果だけで作り直した試算。実際：予想の時に固定した並行記録（6.8.0から）
  vtSummary(){
    const B=this.brain,keys=[...new Set(B.vt.hist.map(x=>x.key))].sort();
    // 結果の物差し（固定）：組ごとの今の境界（円）と、各レースの時点の物差しで分けた実際の割合
    const lab=new Map();for(const [id,d] of B.derived)if(d.vtRes)lab.set(id,{key:d.vt.key,label:d.vtRes.label});
    const yard=keys.map(key=>{const h=B.vt.hist.find(x=>x.key===key),p=poolFor(B.vt.hist,key,h.field),c=p?cutsOf(p.pays,YARDSTICK):null,ls=[...lab.values()].filter(x=>x.key===key);
      return {key,n:B.vt.hist.filter(x=>x.key===key).length,basis:p?.basis||null,cuts:c&&{k:Math.round(c.k),a:Math.round(c.a),o:Math.round(c.o)},share:LABELS.map(l=>ls.filter(x=>x.label===l).length),labeled:ls.length}});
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
    for(const r of this.races.values()){const f=r.frozen;if(!f||r.source==='v4'||!paid(r)||!f.tickets?.length)continue;
      const ver=(f.version||'').split('.').slice(0,2).join('.')||'—',{hit,back}=payOf(r.result,f.tickets),x=g.get(ver)||{ver,n:0,hit:0,stake:0,back:0};
      x.n++;x.hit+=hit?1:0;x.stake+=100*f.tickets.length;x.back+=back;g.set(ver,x)}
    const num=v=>v.split('.').map(Number);
    return [...g.values()].sort((a,b)=>{const p=num(a.ver),q=num(b.ver);return (q[0]-p[0])||(q[1]-p[1])});
  }
  // 買う帯の見比べ（6.15.0）：荒れの区分のレースを、区分通り（荒れの配当＝穴）・中穴（標準の配当）・本命（堅めの配当）の組から、同じ点数・同じ選び方で買っていたら。
  //  買う帯は利用者が決める運用なので、購入には使わない試算（各レースより前の結果だけ）。どの帯が良いかを、使う人が数字で見比べるため
  bandCompare(){
    const key=this.state.events.length+'|'+canonical(this.pol)+'|'+canonical(this.cfg);if(this._bands?.key===key)return this._bands.v;
    const list=[...this.races.values()].filter(settled),ids=list.map(r=>r.id),since=new Set(list.filter(r=>r.frozen&&verGE(r.frozen.version,'6.15.0')).map(r=>r.id));
    const rows=['荒れ','標準','堅め'].map(band=>{const o=policyOutcome(this.brain.derived,{...this.pol,pickMode:'帯で来やすい順',buyBand:{...this.pol.buyBand,荒れ:band}},ids),z=()=>({n:0,hit:0,stake:0,back:0}),all=z(),now=z();
      for(const [id,x] of o){if(!x.stake)continue;for(const t of since.has(id)?[all,now]:[all]){t.n++;t.hit+=x.hit?1:0;t.stake+=x.stake;t.back+=x.profit+x.stake}}
      return {band,name:{荒れ:'区分通り（穴の配当）',標準:'中穴の配当',堅め:'本命の配当'}[band],all,since:now}});
    const v={rows,own:this.pol.buyBand?.荒れ||'荒れ'};this._bands={key,v};return v;
  }
  // 帯の中の選び方の見比べ（6.17.0）：3連単のオッズがある荒れの区分のレースで、割安な順（今）と、3連単を使わない来やすい順（前）を、同じ点数で比べる。
  //  見込み＝買うための確率×オッズ×締切までの下がり（運のばらつきが小さい）。実績＝実際の払戻
  rankCompare(){
    const key=this.state.events.length+'|'+canonical(this.pol)+'|'+canonical(this.cfg);if(this._ranks?.key===key)return this._ranks.v;
    const D=this.brain.derived,ids=[...this.races.values()].filter(r=>settled(r)&&D.get(r.id)?.lite?.p3).map(r=>r.id);
    const rows=[['割安な順',{}],['来やすい順（前の選び方）',{rankBasis:'予想',noTan:true}]].map(([name,ch])=>{const o=policyOutcome(D,{...this.pol,...ch},ids),t={name,n:0,hit:0,stake:0,back:0,exp:0};
      for(const x of o.values()){if(!x.stake)continue;t.n++;t.hit+=x.hit?1:0;t.stake+=x.stake;t.back+=x.profit+x.stake;t.exp+=x.exp}return t});
    const v={races:ids.length,rows};this._ranks={key,v};return v;
  }
  // 3連単と3連複のどちらのオッズが、結果をよく言い当てるか（6.17.0）。締切後のオッズと結果だけで確かめる（新しいレースの予想には使わない）。
  //  外れ具合＝来た組に付けていた確率の対数（小さいほど良い）。あわせて、荒れの配当（穴）の組を2点ずつ買ったときの回収率を、割安な順と来やすい順で比べる（全部のレースで。買う区分だけでは件数が足りないため）
  tanCheck(){
    const key=this.state.events.length;if(this._tan?.key===key)return this._tan.v;
    const D=this.brain.derived,d=[],pick={割安:{n:0,hit:0,back:0,stake:0},来やすい:{n:0,hit:0,back:0,stake:0}};
    for(const r of this.races.values()){const c=r.result?.closing,k=r.result?.k;if(!c||r.result.kind!=='normal'||!(c.p[k]>=0))continue;
      const ks=Object.keys(c.odds),inv=ks.reduce((a,x)=>a+1/c.odds[x],0),tot=ks.reduce((a,x)=>a+(c.p[x]||1e-5),0),pf=x=>1/c.odds[x]/inv,pt=x=>(c.p[x]||1e-5)/tot;
      d.push(Math.log(pf(k))-Math.log(pt(k)));
      const cuts=D.get(r.id)?.cuts;if(!cuts)continue;const own=ks.filter(x=>c.odds[x]<9999&&c.odds[x]*100>=cuts[1]&&c.odds[x]*100<=cuts[1]*(this.pol.valueMax??10));if(own.length<2)continue;
      for(const [nm,f] of [['割安',x=>pt(x)*c.odds[x]],['来やすい',pf]]){const t=[...own].sort((a,b)=>f(b)-f(a)).slice(0,2),P=pick[nm];P.n++;P.stake+=200;if(t.includes(k)){P.hit++;P.back+=+r.result.pay}}
    }
    const n=d.length,mean=n?d.reduce((a,x)=>a+x,0)/n:0,sd=n>1?Math.sqrt(d.reduce((a,x)=>a+(x-mean)**2,0)/(n-1)):0,v={n,mean,se:n?sd/Math.sqrt(n):0,p:pairedLess(d),pick};
    this._tan={key,v};return v;
  }
  // 取り込み方ごとの成績（6.9.1）：貼り付けと自動取得で、予想の時刻（オッズの時刻）が違う。実際のお金で比べる
  bySource(){
    const g=new Map();
    for(const r of this.races.values()){const f=r.frozen;if(!f||r.source==='v4'||!paid(r)||!f.tickets?.length)continue;
      const src=r.fetched?'自動取得':'貼り付け',{hit,back}=payOf(r.result,f.tickets),x=g.get(src)||{src,n:0,hit:0,stake:0,back:0};
      x.n++;x.hit+=hit?1:0;x.stake+=100*f.tickets.length;x.back+=back;g.set(src,x)}
    return [...g.values()];
  }
  // 入力の見張り（6.15.0）：直近のレースで、予想と学習に使う項目がどれだけ埋まっているか（取り込み方ごと）。
  //  ページの作りの変化や読み落としに、すぐ気づくため（12/20〜22の自動取得で、並びが1件も入っていないことに2日気づけなかった）。
  //  6割に満たない項目を「抜け」として、画面と自己分析の①必要なもの・③直すべきものに出す
  inputHealth(n=40){
    const has=f=>r=>r.riders.filter(f).length>=r.riders.length*.6;
    const card=[['並び（ライン）',hasLines],['予想の印',r=>r.riders.some(x=>x.mark)],['競走得点',has(x=>x.score!=null)],['決まり手（逃・捲・差・マ）',has(x=>x.nige!=null)],['S・B',has(x=>x.S!=null)],['近走の着',has(x=>x.recent?.length)],['府県・期別',has(x=>x.pref&&x.term)],
      ['天候の予報',r=>!!r.weather?.sky],['発売票数',r=>/発売票数/.test(r.sourcePages?.odds||'')]],res=[['着順',r=>r.result.finish?.length>=3]];
    const all=[...this.races.values()].filter(r=>r.source==='v5'&&r.frozen).sort((a,b)=>timeOf(b)-timeOf(a)),out=[];
    for(const src of ['自動取得','貼り付け']){
      const list=all.filter(r=>!!r.fetched===(src==='自動取得')).slice(0,n),done=list.filter(paid);if(list.length<5)continue;
      const row=(set,rows)=>set.map(([name,f])=>{const have=rows.filter(f).length;return {name,have,n:rows.length,rate:rows.length?have/rows.length:null,ng:rows.length>=5&&have/rows.length<.6}});
      const tanOn=list.filter(r=>r.fetched&&verGE(r.frozen.version,'6.17.0')&&(r.versions?.length||0)>0);
      const rows=[...row(card,list),...row(res,done),...(tanOn.length>=5?row([['3連単のオッズ',r=>!!r.tan]],tanOn):[])];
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
  // 変えたことの確かめ（後検証）の判定（6.17.0で数え方を直した）。
  //  前は「変えた後に結果が出た20レース」を、買っていないレースも含めて数え、差の向きだけで合格・不合格にしていた（買ったのは2レースだけでも「合格」と出ていた）。
  //  今は、変える前か後のどちらかで買うレースだけを数え（50・100・200・400レースのとき）、回収率の差が偶然と区別できるときだけ「良い」「悪い」と言う。
  //  穴の組はめったに当たらないので、片方だけが当たったレースが8件たまるまでは、数字に差があっても判定しない（当たり1〜2回の運で決めないため）
  judgePost(a){
    const P=loopParams(this.state.loop.params),looks=P.postLooks,last=looks.at(-1);
    const fresh=[...this.races.values()].filter(r=>settled(r)&&(this.resultSeq.get(r.id)||0)>a.since).map(r=>r.id);
    if(a.kind==='model'){ // 予想の変更：予想の外れ具合で比べる（全部のレースが材料になるので、件数は3倍で見る）
      const n=fresh.length,look=[...looks].reverse().find(x=>n>=3*x)||0;if(look<=(a.look||0))return {state:'確かめ中',done:false,n,next:3*(looks.find(x=>3*x>n)||last)};
      const cmp=compareModel(replay([...this.races.values()],{cfg:a.prev,pol:this.pol,keep:false}).loss,this.brain.loss,fresh),worse=1-cmp.p,better=cmp.p;
      const state=cmp.sd===0?'違いなし':worse<P.postP?'悪い':better<P.postP?'良い':look===last?'差は偶然の範囲':'確かめ中';return {state,done:state!=='確かめ中',look,n,next:3*(looks.find(x=>3*x>n)||last)}}
    // 買い方の変更：変えた変数だけを前の値に戻した買い方と比べる（ほかの変数は今の値）
    const key=DEFAULT_CHANGES.find(c=>c.id===a.byVersion||c.change===a.change)?.key,same=(x,y)=>canonical(withPolicyDefaults(x))===canonical(withPolicyDefaults(y));
    const prev=withPolicyDefaults(key?{...this.pol,[key]:structuredClone(a.prev?.[key])}:a.prev);
    if(same(prev,this.pol)||(key&&!same({...this.pol,[key]:structuredClone(a.value?.[key])},this.pol)))return {state:'比べられない',done:true,n:0,next:null};
    const B=policyOutcome(this.brain.derived,prev,fresh),C=policyOutcome(this.brain.derived,this.pol,fresh),rows=fresh.map(id=>[B.get(id),C.get(id)]).filter(([x,y])=>x&&y&&(x.stake||y.stake)),n=rows.length;
    const sum=k=>rows.reduce((t,r)=>({stake:t.stake+r[k].stake,back:t.back+r[k].profit+r[k].stake,hit:t.hit+(r[k].hit?1:0)}),{stake:0,back:0,hit:0}),was=sum(0),now=sum(1),next=looks.find(x=>x>n)||null;
    const look=[...looks].reverse().find(x=>n>=x)||0;if(look<=(a.look||0))return {state:'確かめ中',done:false,n,next,was,now};
    // 点数が違うこともあるので、回収率で比べる：同じ回収率（両方を合わせた値）なら0になる差を、レースごとに出す
    const roi=(was.back+now.back)/Math.max(1,was.stake+now.stake),d=rows.map(([x,y])=>(y.profit+y.stake-x.profit-x.stake)-roi*(y.stake-x.stake)),differ=rows.some(([x,y])=>x.tk!==y.tk),only=rows.filter(([x,y])=>x.hit!==y.hit).length;
    const worse=pairedLess(d),better=pairedLess(d.map(x=>-x)),end=look===looks.at(-1)?'差は偶然の範囲':'確かめ中';
    const state=!differ?'違いなし':only<P.postHits?end:worse<P.postP?'悪い':better<P.postP?'良い':end;
    return {state,done:state!=='確かめ中',look,n,next,was,now,only};
  }
  postChecks(){
    const L=this.state.loop,key=this.state.events.length+'|'+canonical(this.pol)+'|'+(L.post||[]).map(a=>[a.done?1:0,a.look||0,a.state||'']).join(',');if(this._posts?.key===key)return this._posts.v;
    const v=(L.post||[]).slice(-6).map(a=>{const j=a.done?{state:a.state||(a.ok?'前より悪くない':'前より悪い'),n:a.n||0,next:null,was:a.was,now:a.now}:a.kind==='model'?{...this.judgePost({...a,look:Infinity})}:this.judgePost({...a,look:Infinity});
      return {change:a.change,done:!!a.done,ok:a.done?!!a.ok:null,state:j.state,n:j.n,need:j.next,was:j.was||null,now:j.now||null}}).reverse();
    this._posts={key,v};return v;
  }
  // 区分・配当・オッズの物差し（6.7.0）：車立てごとに、今の区分の境目と払戻の境目を円で出す（区分の決め方が1番人気の配当のとき）
  kubunScale(){
    const B=this.brain,N=this.pol.minN||policyDefaults.minN,tb=this.pol.typeBasis,key=tb==='荒れの見込み'?'are':'fav',hist=(B.hist||[]).filter(x=>x[key]!=null).map(x=>({field:x.field,h:x[key]}));
    const fields=[...new Set(hist.map(x=>x.field))].sort((a,b)=>a-b);
    return {by:this.pol.typeBasis,rows:fields.map(fl=>{const n=hist.filter(x=>x.field===fl).length,c=hist.length>=N.hist?classify(0,hist,fl,null,this.pol.typeQ,N.hist,this.pol.typeWin||0):null,p=payCuts(B.kb?.pays||[],fl,this.pol.typeQ,N.pay);
      return {field:fl,n,typeCuts:c?c.bounds.map(x=>key==='are'?Math.round(1000*x)/1000:Math.round(x)):null,typeBasis:c?.basis||null,payCuts:p?p.map(Math.round):null}})};
  }
  defaultChanges(){
    const L=this.state.loop,done=L.applied||(L.applied=[]);
    // 6.8.4：版の更新の後検証で下がった採用の基準を戻す（探索ループ自身の採用の後検証がまだ無いとき）
    if(!done.includes('6.8.4-基準')){done.push('6.8.4-基準');const Pm=loopParams(L.params),def=loopParams({}).alpha,own=(L.post||[]).filter(x=>x.done&&!isVersionPost(x));
      if(L.params&&Pm.alpha<def&&!own.length){const old=Pm.alpha;L.params.alpha=def;L.metaLog=(L.metaLog||[]).concat({round:L.rounds||0,text:'採用の基準 '+old+'→'+def+'（版の更新の後検証で下がっていたのを戻す。基準は探索ループ自身の採用の後検証だけで動かす）'}).slice(-50)}}
    // 6.15.0 一度だけ：買う帯を区分通りにした（利用者の運用）。もう効かない案（買う帯・来やすい順・取りガミ防止のしかただけを変える案）を外し、記録に残す
    if(!done.includes('6.15.0-区分通り')){done.push('6.15.0-区分通り');
      if(this.state.events.length){const cur=canonical(this.pol);L.trials=(L.trials||[]).filter(t=>t.kind!=='policy'||canonical(withPolicyDefaults(t.value))!==cur);
        L.metaLog=(L.metaLog||[]).concat({round:L.rounds||0,text:'買う帯の変更（Ver.6.15.0・利用者の指示「買う帯を、区分通りに」）：荒れのレースは荒れ（穴）の配当の組だけから来やすい順に買う。買う帯は利用者の運用として探索ループは動かさない'}).slice(-50)}}
    // 6.17.0 一度だけ：前の数え方（買っていないレースも数える）で済ませた「変えたことの確かめ」を、買ったレースだけで数え直す
    if(!done.includes('6.17.0-数え直し')){done.push('6.17.0-数え直し');let k=0;
      for(const a of L.post||[])if(a.done&&!a.state&&a.kind==='policy'&&isVersionPost(a)&&a.prev&&a.value&&Number.isFinite(a.since)){delete a.done;delete a.ok;delete a.n;a.done=false;k++}
      if(k)L.metaLog=(L.metaLog||[]).concat({round:L.rounds||0,text:'変えたことの確かめ'+k+'件を数え直す（Ver.6.17.0）。前は買っていないレースまで数えて「前より悪くない」と判定していた。今は買ったレースだけを数え、偶然と区別できるときだけ良い・悪いと言う'}).slice(-50)}
    for(const c of DEFAULT_CHANGES){
      if(done.includes(c.id))continue;done.push(c.id);
      // 同じ変数を後の版でまた変えたときは、古い方は後検証に登録しない（6.10.0。新しい方の後検証の比べる相手を消さないため）
      if(DEFAULT_CHANGES.some(x=>x.key===c.key&&x.id!==c.id&&verGE(x.id,c.id)))continue;
      if(!this.state.events.length||canonical(this.pol[c.key])!==canonical(policyDefaults[c.key]))continue;
      // 利用者の運用でそろえる値（買う帯など）は、前の値に戻しても今と同じになるので、後検証に登録しない（6.15.0）
      if(canonical(withPolicyDefaults({...this.pol,[c.key]:structuredClone(c.prev)}))===canonical(this.pol))continue;
      L.trials=(L.trials||[]).filter(t=>{if(t.kind!=='policy')return true;const raw=t.value?.[c.key];if(raw==null||canonical(raw)===canonical(policyDefaults[c.key]))return true;
        if(canonical(raw)!==canonical(c.prev))return false;t.value={...t.value,[c.key]:structuredClone(policyDefaults[c.key])};return true});
      // 後検証中のほかの変更は、この変数を新しい既定にそろえて比べる（変えた変数の分だけを見るため）
      for(const a of L.post||[])if(!a.done&&a.kind==='policy'&&a.prev)a.prev={...a.prev,[c.key]:structuredClone(policyDefaults[c.key])};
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
    this.races=new Map();this.cfg=withDefaults(defaults);this.pol=withPolicyDefaults(policyDefaults);this.adoptions=[];this.resultSeq=new Map();
    for(const ev of this.state.events)this.apply(ev);
  }
  apply(ev){
    const d=ev.data;
    if(ev.type==='import')for(const r of d.races){if(!this.races.has(r.id))this.races.set(r.id,structuredClone(r))}
    if(ev.type==='predict'&&!this.races.has(d.race.id))this.races.set(d.race.id,structuredClone(d.race));
    // 貼り直し：締切前に新しいオッズで予想し直す。前の予想は versions に残す（消さない）。
    if(ev.type==='update'){const r=this.races.get(d.race.id);if(r&&!r.result){const {versions=[],...cur}=r;this.races.set(r.id,{...structuredClone(d.race),versions:[...versions,cur]})}}
    if(ev.type==='result'){const r=this.races.get(d.id);if(r&&!r.result){r.result=structuredClone(d.result);this.resultSeq.set(d.id,ev.seq);activate(r)}}
    if(ev.type==='import')for(const r of d.races)if(r.result&&!this.resultSeq.has(r.id))this.resultSeq.set(r.id,ev.seq);
    if(ev.type==='result-fix'){const r=this.races.get(d.id);if(r){r.result=structuredClone(d.result);this.resultSeq.set(d.id,ev.seq);activate(r)}}
    // 補い（6.15.0）：後から取れた並び・着順・天候を足す。買い目・払戻・収支は変えない。すでにある値は上書きしない
    if(ev.type==='fill'){const r=this.races.get(d.id);if(r){
      if(d.groups?.length&&!hasLines(r))applyLines(r,d.groups);
      if(r.result&&d.finish?.length&&!(r.result.finish?.length>=3))r.result.finish=structuredClone(d.finish);
      if(r.result&&d.weather?.sky&&!r.result.observedWeather)r.result.observedWeather={...d.weather};
      if(r.result&&d.closing&&!r.result.closing)r.result.closing=structuredClone(d.closing);
      r.filled=ev.at}}
    if(ev.type==='adopt'){if(d.kind==='model')this.cfg=withDefaults(d.value);if(d.kind==='policy')this.pol=withPolicyDefaults(d.value);this.adoptions.push({seq:ev.seq,at:ev.at,...d,value:undefined})}
  }
  append(type,data){
    if(!this.integrity.ok)throw Error('記録の書き換えが見つかったため、新しい記録を止めています。保存からの復元が必要です。');
    const ev={seq:this.state.events.length+1,at:this.now(),type,data,prev:this.state.events.at(-1)?.hash||GENESIS};
    ev.hash=hashOf(ev);this.state.events.push(ev);this.apply(ev);this.integrity={ok:true,count:ev.seq,head:ev.hash.slice(0,12)};
    return ev;
  }
  rebuild(){this.brain=replay([...this.races.values()],{cfg:this.cfg,pol:this.pol});this.gapCache=undefined}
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
    throw Error('出走表・オッズ表（チャリロト）か、結果表（KEIRIN.JP）のページ全体を貼り付けてください。');
  }
  async cards(s){
    const now=this.now(),today=jst(now).slice(0,10);
    for(const [id] of Object.entries(this.state.drafts))if(id.slice(0,10)<today)delete this.state.drafts[id];
    const pages=splitPages(s),touched=new Set(),items=[];
    for(const p of pages){const d=(this.state.drafts[p.id]??={});d[p.kind]=p;delete d._error;touched.add(p.id)}
    // 6.3.1：出走表とオッズ表がそろっているのに予想になっていない受け取り途中（前に読み取りで止まったもの）も、ここでもう一度試す
    for(const [id,d] of Object.entries(this.state.drafts))if(d['出走表']&&d['オッズ表']&&!d._error)touched.add(id);
    for(const id of touched){
      const dr=this.state.drafts[id];
      // 1レースずつ試す（1つのレースで読み取れなくても、ほかのレースは止めない）。読み取れなかったページは受け取り途中から外し、理由を残す
      try{
      const old=this.races.get(id);
      if(old){
        // 締切前の貼り直し：オッズ表が新しければ、最新のオッズで予想し直す（前の予想も記録に残る）
        // 断るのは公式の締切が分かっていて過ぎたときだけ。推定の締切は外れることがあるので、受け付けて注意を出す（数えるかは結果が出た時に公式の締切で決める）。
        const c=this.closeOf(old),past=c&&c.basis==='公式'&&Date.parse(now)>=Date.parse(c.at);
        if(old.result||!dr['オッズ表']||(!dr['出走表']&&!old.sourcePages?.card)||past){delete this.state.drafts[id];items.push({id,state:past&&!old.result?'締切後':'記録済み',race:this.view(old)});continue}
      }
      if(!old&&(!dr['出走表']||!dr['オッズ表'])){items.push({id,state:'待ち',need:dr['出走表']?'オッズ表':'出走表',label:label(dr['出走表']||dr['オッズ表'])});continue}
      const cardPage=dr['出走表']||{...dr['オッズ表'],kind:'出走表',body:old.sourcePages.card};
      const base=readRace(cardPage,dr['オッズ表'],now);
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
  async fromBase(base,old,now,extra={}){
    const id=base.id;
    const card=readCard(base.sourcePages.card),byN=new Map(card.riders.map(r=>[r.n,r]));
    // 照らし合わせ（6.9.1）：貼り付け（チャリロト）と自動取得（Kドリームス）の両方があるレースは、出走表の値を比べる（自動取得の読み取りの確かめ）
    const cross=old&&!!old.fetched!==!!extra.fetched?crossCheck(old,{...base,lines:card.groups},byN,extra.fetched?'自動取得':'貼り付け'):null;
    // オッズが同じでも、前に無かった並び（6.15.0）・3連単のオッズ（6.17.0）が読めたときは予想し直す
    if(old&&canonical(base.odds)===canonical(old.odds)&&!(card.groups?.length&&!hasLines(old))&&!(extra.tan&&!old.tan))return {id,state:'記録済み',race:this.view(old),cross};
    const race={id:base.id,source:'v5',venue:base.venue,date:base.date,round:base.round,grade:base.grade,div:base.div,
      riders:base.riders.map(r=>({...(byN.get(r.n)||{}),...r,team:r.team})),odds:base.odds,at:now,close:base.close,
      // 欠車の選手は並び（ライン）からも外す
      groups:(card.groups||[]).map(g=>Array.isArray(g)?g.filter(n=>base.riders.some(r=>r.n===+n)):g).filter(g=>!Array.isArray(g)||g.length),
      scratched:base.scratched||[],weather:null,sourcePages:base.sourcePages,...extra,...(cross?{crossCheck:cross}:{})};
    // 今の取り込みに並びが無く、前の取り込みにはあるとき（同じ選手のとき）は、前の並びを使う（6.15.0。前は並びの無い方で上書きしていた）
    if(!race.groups.length&&hasLines(old)){const g=old.groups.map(x=>x.map(Number).filter(n=>race.riders.some(r=>r.n===n))).filter(x=>x.length),f=g.flat();if(f.length===race.riders.length)applyLines(race,g)}
    const est=this.closeOf(race);
    race.weather=await this.weather(base.venue,est?.at||null);
    for(const r of race.riders){for(const k of ['score','win','top2','top3'])if(byN.get(r.n)?.[k]===null)r[k]=null}
    const f=predict(this.brain,race);
    race.frozen={...f,version:VERSION,at:now,cfg:sha256(canonical(this.cfg)).slice(0,12),ooda:this.ooda(race,f)};
    this.append(old?'update':'predict',{race});this.rebuild();
    const after=this.races.get(id),cc=this.closeOf(after),maybeLate=old&&(!cc||Date.parse(now)>=Date.parse(cc.at));
    return {id,state:old?'更新':'予想',maybeLate,closeGuess:cc?{at:cc.at,basis:cc.basis}:null,race:this.view(after),cross};
  }
  // 自動取得（6.9.0）：Kドリームスの出走表とオッズで予想する（記録の形は貼り付けと同じ。締切後・結果の出たレースは受け付けない）
  async autoRace(card,odds,ref={}){
    if(!this.integrity.ok)throw Error('記録の書き換えが見つかったため、止めています（'+this.integrity.message+'）。');
    const now=this.now(),id=[card.date,card.venue,card.round].join('|'),old=this.races.get(id);
    if(old?.result)return {id,state:'記録済み',race:this.view(old)};
    if(!card.close)throw Error(label({date:card.date,venue:card.venue,round:card.round})+'：投票締切の時刻を読み取れません。');
    if(Date.parse(now)>=Date.parse(card.close)||jst(now).slice(0,10)>card.date)return {id,state:'締切後',race:old?this.view(old):null};
    if(!odds?.odds?.length)return {id,state:'発売前'};
    if(odds.missing?.length)throw Error(label({date:card.date,venue:card.venue,round:card.round})+'：3連複のオッズがそろっていません（'+(odds.need-odds.missing.length)+'/'+odds.need+'組）。');
    const active=card.riders.filter(r=>!r.scratched);
    if(active.length<5)return {id,state:'対象外',reason:'欠車で'+active.length+'車'};
    return this.fromBase(fetchedBase(card,odds,ref,now),old,now,{fetched:{site:SITE,code:ref.code||null,oddsAt:odds.at||null},...(odds.tan?.p?{tan:{p:odds.tan.p,votes:odds.tan.votes??null,at:now}}:{})});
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
    if(deadheat)for(const p of pays)if(!race.odds.some(o=>o.k===p.k)||!(p.pay>=100)||(ranks.length>=3&&!p.k.split('-').map(Number).every(n=>top3.includes(n))))throw Error(label(race)+'：同着の3連複（'+p.k+'）を着順と照合できません。');
    const tieButOne=!refund&&tie&&pays.length===1&&top3.length===3&&top3.join('-')===pays[0].k;
    const special=refund||(!deadheat&&!tieButOne&&tie);
    if(!special&&!deadheat){
      if(pays.length!==1)throw Error(label(race)+'：3連複の払戻を確かめられません。');
      if(!race.odds.some(o=>o.k===pays[0].k)||!(pays[0].pay>=100))throw Error(label(race)+'：3連複の車番または払戻金額を確かめられません。');
      // 着順が読めたときは、上位3車と払戻の組が合うことを確かめる（6.10.3：着順が読めないときは、払戻の組で決める）
      if(ranks.length>=3){const top=tieButOne?top3:[1,2,3].map(k=>placed.find(f=>+f.rank===k)?.n);
        if(top.includes(undefined)||new Set(top).size!==3||[...top].sort((a,b)=>a-b).join('-')!==pays[0].k)throw Error(label(race)+'：着順の上位3車と3連複 '+pays[0].k+' が合わないため保留しました。')}
    }
    const first=race.versions?.length?race.versions[0].at:race.at,late=Date.parse(first)>=Date.parse(close);
    const result={at,officialClose:close,finish:placed.map(f=>({rank:f.rank,n:f.n})),observedWeather:res.weather||null,source:SITE,
      raw:(SITE+'：着順 '+placed.map(f=>f.rank+'着'+f.n).join(' ')+'／3連複 '+(pays.map(p=>p.k+' '+p.pay+'円').join(' ')||res.trioState)).slice(0,4000),
      kind:late||special?'excluded':deadheat?'deadheat':'normal',reason:late?'締切後の取込':special?(refund?'返還・中止等':'同着・返還等'):deadheat?'同着':null};
    if(result.kind==='normal'){result.k=pays[0].k;result.pay=pays[0].pay}
    if(result.kind==='deadheat')result.wins=pays.map(p=>({k:p.k,pay:p.pay}));
    if(closingOK(res.closing,winsOf(result)))result.closing=res.closing;
    this.append('result',{id,result});this.rebuild();
    return {id,state:'照合',race:this.view(this.races.get(id))};
  }
  // 後から補う（6.15.0）：並び（出走表の項目）や着順（結果の項目）が抜けているレースに、後で取れた値を足す。list：[{id,groups,finish,weather,trio}]
  //  足すのは、出走した選手と車番がぴったり合う並びと、記録した払戻の組と上位3着が合う着順だけ（推定で埋めない）。払戻が記録と違うときは足さずに知らせる
  autoFill(list){
    if(!this.integrity.ok)throw Error('記録の書き換えが見つかったため、止めています（'+this.integrity.message+'）。');
    const out=[];
    for(const {id,groups,finish,weather,trio,closing} of list||[]){
      const r=this.races.get(id);if(!r){out.push({id,added:[],why:'記録なし'});continue}
      const d={id,source:SITE},added=[],cars=r.riders.map(x=>+x.n);let why=null;
      if(!hasLines(r)&&groups?.length){const g=groups.map(x=>x.map(Number)),f=g.flat();
        if(f.length===cars.length&&new Set(f).size===f.length&&cars.every(n=>f.includes(n))){d.groups=g;added.push('並び')}else why='並びの車番が合わない'}
      const w=winsOf(r.result),fin=(finish||[]).filter(f=>cars.includes(+f.n)),ranks=fin.filter(f=>/^\d+$/.test(f.rank));
      if(w.length&&!(r.result.finish?.length>=3)&&ranks.length>=3){
        const top=new Set(ranks.filter(f=>+f.rank<=3).map(f=>+f.n)),pays=(trio||[]).map(t=>({k:comboKey(t.k),pay:+t.pay}));
        if(pays.length&&!(pays.length===w.length&&pays.every(p=>w.some(x=>x.k===p.k&&+x.pay===p.pay))))why='払戻が記録と違う';
        else if(!w.every(x=>x.k.split('-').every(n=>top.has(+n))))why='着順の上位3車と払戻の組が合わない';
        else{d.finish=fin.map(f=>({rank:String(f.rank),n:+f.n}));added.push('着順');if(!r.result.observedWeather&&weather?.sky)d.weather={sky:weather.sky,wind:weather.wind??null}}
      }
      if(w.length&&!r.result.closing&&closingOK(closing,w)){d.closing=closing;added.push('締切後のオッズ')}
      if(added.length)this.append('fill',d);
      out.push({id,added,why,left:lacksOf(this.races.get(id))});
    }
    if(out.some(x=>x.added.length))this.rebuild();
    return out;
  }
  results(s){
    const at=this.now(),pages=resultPages(s),items=[],hist=[...this.races.values()];
    const found=[],fixes=[];
    for(const [i,page] of pages.entries()){
      try{
        const {race,result}=officialResult(page,hist,at);
        if(found.some(x=>x.race.id===race.id))throw Error('同じレースが重複しています。');
        if(race.result){
          const o=race.result;
          const same=o.kind===result.kind&&o.k===result.k&&o.pay===result.pay&&JSON.stringify(o.wins||null)===JSON.stringify(result.wins||null);
          // 同じ場・同じレース番号で、別の日のレースが結果待ちなら、そちらを伝える（前日の結果詳細をコピーしてしまったとき）
          if(same){const other=hist.find(r=>!r.result&&r.venue===race.venue&&r.round===race.round&&r.date!==race.date);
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
    if(found.length||fixes.length)this.rebuild();
    for(const {race} of found)items.push({id:race.id,state:'照合',race:this.view(this.races.get(race.id))});
    for(const {race} of fixes)items.push({id:race.id,state:'訂正',race:this.view(this.races.get(race.id))});
    return {kind:'結果',items};
  }
  importV4(json){
    const {races,skipped}=fromV4(json),fresh=races.filter(r=>!this.races.has(r.id));
    if(fresh.length){this.append('import',{from:'Ver.4',races:fresh});this.rebuild()}
    return {added:fresh.length,same:races.length-fresh.length,skipped};
  }
  ooda(race,f){
    const w=race.weather,c=this.closeOf(race),before=c?Math.round((Date.parse(c.at)-Date.parse(this.now()))/60e3):null;
    return {
      観察:race.riders.length+'車・全'+race.odds.length+'組のオッズ'+(f.votes!=null?'（票数'+f.votes.toLocaleString('ja-JP')+'票）':'')+(before!=null?'・締切'+before+'分前'+(c.basis==='推定'?'（推定）':c.basis==='前日'?'（前日の時刻から推定）':''):'')+'・天候 '+(w?.sky?w.sky+'／風'+(w.wind??'—')+'m（'+w.source+'）':'不明')+'・学習済み'+f.learned+'R',
      状況判断:(f.by==='荒れの見込み'?'荒れの見込み（結果が荒れ寄りになる確率）'+Math.round(100*f.value)+'% → 区分「'+f.type+'」（境目 '+f.bounds.map(x=>Math.round(100*x)+'%').join('・')+'、'+f.basis+'）':f.by==='1番人気の配当'?'1番人気の配当'+yenOf(f.value)+' → 区分「'+f.type+'」（境目 '+f.bounds.map(yenOf).join('・')+'、'+f.basis+'）':(f.by==='荒れ具合'?'結果の荒れ具合の見込み'+f.value.toFixed(3):'混戦度'+f.h.toFixed(3))+' → 区分「'+f.type+'」（境目 '+f.bounds.map(x=>x.toFixed(3)).join('〜')+'、'+f.basis+'）')+(f.drift!=null&&f.drift<1?'。締切までにオッズが'+f.drift.toFixed(2)+'倍まで下がる見込み（これまでの結果から）':''),
      意思決定:'「'+f.type+'」の帯（'+({堅め:'本命',標準:'中穴',荒れ:'穴'}[f.band||f.type])+'）から候補'+f.candidates+'組 → '+(f.outOfScope?'「'+f.type+'」は買わない区分なので購入なし':(f.rank==='割安'?'3連単のオッズと見比べて割安な順に':f.mode==='帯'?'予想が市場の'+f.tau+'倍以上の組を':'来やすい順に')+f.tickets.length+'点'+(f.ev!=null?'（100円あたりの見込み'+Math.round(100*f.ev)+'円・自信度★'+f.stars+'）':''))+(f.drift!=null&&f.drift<1?'。取りガミ防止：オッズが'+f.drift.toFixed(2)+'倍まで下がっても、払戻が投資を上回る組だけ':''),
      実行:hm(this.now())+'に記録・投資'+f.stake+'円。締切の直前に貼り直すと最新のオッズで予想し直し、結果が出たら勝因・敗因を学習'
    };
  }
  // 画面に出す1レース分
  view(r){
    const d=this.brain.derived.get(r.id),res=r.result,f=r.frozen;
    const tickets=f?.tickets||(r.source==='v4'?r.v4.tickets:[]);
    const {hit,back}=payOf(res,tickets);
    const v={id:r.id,label:label(r),venue:r.venue,round:r.round,date:r.date,grade:r.grade,div:r.div,field:r.riders.length,source:r.source,
      close:this.closeOf(r)?.at||null,closeBasis:this.closeOf(r)?.basis||null,at:r.at,weather:r.weather,votes:d?.votes??null,
      type:f?.type||r.v4?.type||d?.type,stars:f?.stars??null,starBasis:f?.stars?(f.starBasis||'有利さ'):null,starValue:f?.starValue??f?.edge??null,P:f?.P??null,band:f?.band??null,mode:f?.mode||null,buyProb:f?.buyProb||null,edge:f?.edge??null,tickets,ooda:f?.ooda||null,
      top:f?.top?.slice(0,5)||d?.top?.slice(0,5)||[],lead:f?.lead?.map(x=>({name:engineName(x.id,f.version),w:x.w}))||[],
      version:f?.version||null,outOfScope:!!f?.outOfScope,
      status:!res?'結果待ち':paid(r)?(!tickets.length?(f?.outOfScope?'購入なし':'見送り'):hit?'的中':'不的中'):'対象外',reason:res?.reason||null,
      result:res?{k:res.k,pay:res.pay,wins:res.kind==='deadheat'?res.wins:null}:null,stake:100*tickets.length,back,
      review:d?.review||null,repaste:r.versions?.length||0,lateRepaste:r.lateVersions?.length||0,scratched:r.scratched||[],fetched:!!r.fetched,lines:hasLines(r)?r.groups:null,tan:r.tan?{votes:r.tan.votes??null}:null,rank:f?.rank||null};
    const c=this.closeOf(r);if(c&&r.source==='v5')v.before=Math.round((Date.parse(c.at)-Date.parse(r.at))/60e3);
    // 区分の見込みと当たり外れ：結果の荒れ具合（払戻を、それまでの記録で3等分した位置）と比べる
    const oP=f?.outlook||d?.oP;if(oP)v.outlook=oP.map(x=>Math.round(100*x));
    // 区分・配当・オッズの物差し（6.7.0）：区分の決め方と値、区分の境目、払戻の境目（どれも予想の時点）
    const by=f?.by||d?.by;if(by){v.by=by;v.byValue=f?.value??d?.value??null;v.bounds=f?.bounds||d?.bounds||null;v.fav=f?.fav??d?.fav??null}
    // 関係表（6.7.0）：この区分のそれまでの結果の割合と払戻の中央（予想の時点）
    // 前の版の予想は、そのときの区分（f.type）の関係表を出す（今の方式で作り直した区分とは違うことがある：6.7.1で直した）
    const rel=f?.rel||d?.relAll?.[v.type]||(d?.type===v.type?d?.rel:null);if(rel)v.rel=rel;
    // 区分→人気帯の並行記録（検証用・6.8.0）：予想の時に固定したもの（無ければ今の方式の再現）
    const vt=f?.vt||d?.vt;if(vt?.state==='判定'){const st=res?.kind==='normal'?vtSettle(vt,res):null;
      v.vt={live:!!f?.vt,are:vt.are,oana:vt.oana,top3:vt.top3,yard:vt.yard,key:vt.key,basis:vt.basis,set:vt.sets[0]?{name:vt.sets[0].name,tickets:vt.sets[0].tickets,cuts:vt.sets[0].cuts}:null,label:st?.label||null,hit:st?st.sets[0]?.hit:null}}
    else if(vt)v.vt={state:vt.state,why:vt.why};
    if(!v.cuts&&(f?.cuts||d?.cuts))v.cuts=f?.cuts||d?.cuts;
    if(f?.ev!=null){v.ev=f.ev;v.pAny=f.pAny}
    else if(d&&tickets.length&&r.odds?.length){const inv=r.odds.reduce((a,o)=>a+1/o.odds,0),pc=calProbs(r.odds.map(o=>(1/o.odds)/inv),d.gamma||1);
      const ps=tickets.map(t=>{const i=r.odds.findIndex(o=>o.k===t.k);return i<0?null:{p:pc[i],ev:pc[i]*t.odds*(d.dmed||1)}}).filter(Boolean);
      if(ps.length){v.ev=ps.reduce((a,x)=>a+x.ev,0)/ps.length;v.pAny=ps.reduce((a,x)=>a+x.p,0)}}
    if(res?.kind==='normal'&&d?.cuts){const k=payClass(+res.pay,d.cuts);v.resultClass=KUBUN_RESULT[k];v.kubunHit=['堅め','標準','荒れ'].indexOf(v.type)===k;v.cuts=d.cuts}
    if(res?.kind==='normal'&&d?.review){const x=d.review[0];v.next='次の観察へ：的中組は人気'+x.actualRank+'位・予想'+x.actualQRank+'位・払戻は「'+x.actualBand+'」の範囲'}
    if(r.source==='v4'&&d?.decision)v.recalc={type:d.type,tickets:d.decision.tickets.map(t=>({k:t.k,odds:t.odds})),hit:d.hit};
    return v;
  }
  // 期待値・確率・資金管理（固定は1点100円と見送りなし。収支の散らばりと落ち込みを確率で示す）
  money(){
    const Ms=loopParams(this.state.loop.params).measure,key=this.state.events.length+'|'+jst(this.now()).slice(0,10)+'|'+JSON.stringify(Ms);
    if(this._money?.key===key)return this._money.v;
    const today=jst(this.now()).slice(0,10),D=r=>this.brain.derived.get(r.id);
    const ticketsOf=(r,tickets)=>{const d=D(r);if(!d)return [];const inv=r.odds.reduce((a,o)=>a+1/o.odds,0),pm=r.odds.map(o=>(1/o.odds)/inv),pc=calProbs(pm,d.gamma||1);
      return tickets.map(t=>{const i=r.odds.findIndex(o=>o.k===t.k);return {p:i<0?0:pc[i],pay:t.odds*100*(d.dmed||1)}})};
    // 今日の計画：結果待ちの今日のレース
    const pend=[...this.races.values()].filter(r=>r.frozen&&!r.result&&r.source==='v5'&&r.date===today);
    const plan=simulate(pend.map(r=>ticketsOf(r,r.frozen.tickets)),{seed:20261215,n:Ms.sims});
    // これまで：実際の予想（成績に数えたもの）
    const rows=this.ledger();
    const live={...drawdown(rows),ci:bootstrapROI(rows,{n:Ms.boot}),n:rows.length};
    // 今の買い方で予想し直した場合（その時点より前の記録だけ）
    const set=[...this.races.values()].filter(r=>r.result?.kind==='normal'&&D(r)?.decision).sort((a,b)=>timeOf(a)-timeOf(b));
    const rrows=set.map(r=>{const d=D(r),p=payOf(r.result,d.decision.tickets);return {stake:d.decision.stake,back:p.back}});
    const recalc={...drawdown(rrows),ci:bootstrapROI(rrows,{n:Ms.boot}),n:rrows.length,stake:rrows.reduce((a,x)=>a+x.stake,0),back:rrows.reduce((a,x)=>a+x.back,0)};
    const recent=set.slice(-Ms.horizon).map(r=>ticketsOf(r,D(r).decision.tickets));
    const ahead=outlook(recent,{n:Ms.horizon,sims:Ms.horizonSims});
    const evs=recent.flat().map(t=>t.p*t.pay/100);
    const kelly={tickets:evs.length,plus:evs.filter(x=>x>1).length,mean:evs.length?evs.reduce((a,b)=>a+b,0)/evs.length:null};
    // 確率の確かさ：全組を、期待値の見込みで3つに分けた実際の回収率と、オッズの高さで4つに分けた実際の回収率（境目は記録から）
    const combos=[];
    for(const r of set){const d=D(r),inv=r.odds.reduce((a,o)=>a+1/o.odds,0),pm=r.odds.map(o=>(1/o.odds)/inv),pc=calProbs(pm,d.gamma||1);
      r.odds.forEach((o,i)=>{if(o.odds<9999)combos.push({ev:pc[i]*o.odds*(d.dmed||1),p:pc[i],pm:pm[i],odds:o.odds,pay:o.k===r.result.k?+r.result.pay:0})})}
    const split=(arr,f,k)=>{const x=[...arr].sort((a,b)=>f(a)-f(b)),n=x.length;return Array.from({length:k},(_,j)=>x.slice(Math.floor(j*n/k),Math.floor((j+1)*n/k)))};
    const calib=combos.length?split(combos,c=>c.ev,3).map((a,j)=>({label:['見込み低','中','見込み高'][j],n:a.length,pred:a.reduce((s,c)=>s+c.ev,0)/a.length,actual:a.reduce((s,c)=>s+c.pay,0)/a.length/100,hits:a.filter(c=>c.pay).length})):[];
    const byOdds=combos.length?split(combos,c=>c.odds,4).map(a=>({lo:a[0].odds,hi:a[a.length-1].odds,n:a.length,actual:a.reduce((s,c)=>s+c.pay,0)/a.length/100,hits:a.filter(c=>c.pay).length,theory:a.reduce((s,c)=>s+c.pm,0),ps:a.map(c=>c.pm)})):[];
    const v={plan,live,recalc,ahead,kelly,calib,byOdds:byOdds.map(({ps,...x})=>x),longPs:byOdds.at(-1)?.ps||[],longHits:byOdds.at(-1)?.hits??0};
    this._money={key,v};return v;
  }
  // 変数の一覧（固定は1点100円と見送りなし）。how：探索ループ＝新しい結果で確かめて決める／記録から＝その時点の記録から計算／ループ自身＝探索ループが自分で直す
  varsList(){
    const P=this.pol,C=withDefaults(this.cfg),Lp=loopParams(this.state.loop.params),M={...grid,...C.meta},f=x=>Array.isArray(x)?x.map(v=>+(+v).toFixed(3)).join('・'):String(x);
    const L='探索ループ',R='記録から',S='ループ自身';
    return [
      {name:'1点の金額',value:'100円',how:'固定'},
      {name:'区分ごとに買う帯（利用者の運用：区分通り）',value:Object.entries(P.buyBand||{}).map(([k,v])=>k+'→'+v).join('・'),how:'利用者が決める（探索ループは動かさない）'},
      {name:'1レースの点数の上限',value:(P.ptsCap??3)+'点（初めの値3点＝指針Ver.6。天井なし）',how:L},
      {name:'自信度★1〜★5の点数',value:[0,1,2,3,4].map(i=>'★'+(i+1)+' '+(P.ptsMin?.[i]??1)+'〜'+(P.ptsMax?.[i]??3)).join('・')+'（下限は1点＝見送りなし。利用者の決まり）',how:L},
      {name:'購入する区分（利用者の運用：荒れ専門）',value:(P.buyTypes||['荒れ']).join('・'),how:'利用者が決める（探索ループは動かさない）'},
      {name:'買い目の選び方（帯で来やすい順＝買う帯の配当の組から来やすい順／来やすい順＝帯を問わない／帯）',value:P.pickMode||'帯',how:L+'（回収率で比べる）'},
      
      {name:'①区分の決め方',value:P.typeBasis,how:L},{name:'①区分の境目を決める履歴（直近のR数）',value:P.typeWin?'直近'+P.typeWin+'R':'全部',how:L},{name:'①区分の割合（区分・結果・買う帯で共通）',value:f(P.typeQ),how:L},
      {name:'買う帯の決め方',value:P.bandBy,how:L},
      {name:'確率の帯の境目',value:f(P.bands)+'（'+P.bandBasis+'）',how:L},
      {name:'帯の中の並べ方（割安＝3連単のオッズと見比べて割安な順。3連単が無いレースは来やすい順）',value:P.rankBasis+(P.rankBasis==='割安'?'（帯の下の境目の'+(P.valueMax??10)+'倍までの組から）':''),how:L},{name:'買う基準（市場の何倍以上）',value:f(P.tau),how:L},
      {name:'取りガミ防止の見込み（下から）',value:f(P.gamiQ),how:L},
      {name:'②自信度★の元',value:(P.starBasis||'期待値')+'（ほかの候補：'+['期待値','有利さ','当たる確率'].filter(x=>x!==(P.starBasis||'期待値')).join('・')+'）',how:L},
      {name:'②自信度★の境目（割合）',value:f(P.starQ)+'・記録が少ない間 '+((P.starBasis||'期待値')==='有利さ'?f(P.starInit):'★3'),how:L},
      {name:'記録の割合を使い始める件数',value:'区分'+P.minN.hist+'R・払戻'+P.minN.pay+'R・下がり'+P.minN.drift+'R・★'+P.minN.star+'R',how:L},
      {name:'人気薄の補正 γ',value:'候補 '+C.gamma.lo+'〜'+C.gamma.hi+'（刻み'+C.gamma.step+'）・'+C.gamma.min+'Rから',how:L},
      {name:'エンジンの効き（'+engines.length+'個のうち変えたもの）',value:Object.entries(C.beta).filter(([k,v])=>v!==defaults.beta[k]).map(([k,v])=>k+'番'+v).join('・')||'初めの値のまま',how:L},
      {name:'予想に使う情報',value:'出走表・学習・外部（競輪場・天候・風）だけ。'+engines.length+'エンジンはどれも市場（オッズ・人気・票数）を使わない。区分・票数での分け方も使わない',how:'利用者の決まり'},
      {name:'予想に使うエンジン',value:engines.length+'のうち'+C.use.length+'（まだ使っていない：'+(engines.filter(e=>!C.use.includes(e.id)).map(e=>e.id+'番 '+e.name).join('・')||'なし')+'）',how:L},
      {name:'学習の控えめさ・ラインの上乗せ',value:f([C.smooth,C.lineBonus]),how:L},
      {name:'統計の模型（順位ロジット・ベイズの逐次更新）',value:'事前の強さ'+f(C.stat.lams)+'・2段目'+C.stat.lam2+'・鋭さ'+C.stat.lamT+'・着順'+(C.stat.depth>=9?'全部':'上位'+C.stat.depth+'着')+'・ニュートン法'+C.stat.newton+'回',how:L},
      {name:'統計の模型が学んだ重み',value:'その時点までの着順から計算（学習タブのグラフ）',how:R},
      {name:'買うための確率',value:(P.buyProb||'組み合わせ')+(this.brain.comb?'（予想の重み '+this.brain.comb.mu[0].toFixed(2)+'・3連複の重み '+this.brain.comb.mu[1].toFixed(2)+'・3連単への置き換え '+this.brain.comb.mu[2].toFixed(2)+'、'+this.brain.comb.n+'Rから計算。事前の強さ'+C.comb.lam+'）':''),how:R+'・'+L},
      {name:'メタループ（直す速さ・確信の強さ・戻す割合・まとめ役・確率の下限）',value:'速さ'+f(M.eta)+' 強さ'+f(M.sharp)+' 戻す'+M.share+' まとめ'+f(M.mix)+' 下限'+M.floor+'（初めの重みは、予想に使うエンジンに均等）',how:L},
      {name:'メタループの段を増やす間隔',value:(M.levelEvery??10)+'Rごとに倍（段の数は上限なし）',how:L},
      {name:'区分の境目・払戻の境目・オッズの下がり・γの値そのもの',value:'その時点の記録から計算',how:R},
      {name:engines.length+'エンジンの確信の強さ（変えたもの）',value:Object.entries(C.sharpen||{}).map(([k,v])=>k+'番'+v).join('・')||'初めの値（1）のまま',how:L},
      {name:'学習者の分け方',value:(M.scope||[]).filter(s=>s!=='区分'&&s!=='票数').join('・'),how:L},
      {name:'検証の枠の数',value:Lp.slots+'（待つ良い案'+Lp.wait+'件で増・空き'+Lp.idleMax+'周で減）',how:S},
      {name:'案を動かす幅',value:'予想 '+f(Lp.steps.model)+'・買い方 '+f(Lp.steps.policy)+'（範囲'+Lp.stepMin+'〜'+Lp.stepMax+'。幅で大きさが決まる案だけを数え、選別を通る目安'+Math.round(100*Lp.target)+'%・直す倍率'+Lp.stepFactor+'・見る件数'+Lp.window+'・'+Lp.every+'件ごと）',how:S},
      {name:'案を動かす元の幅',value:'予想×'+Lp.mv.model+'・境目±'+Lp.mv.edge+'・基準×'+Lp.mv.tau+'・取りガミ×'+Lp.mv.gami,how:S},
      {name:'予想の案の種類の選び方',value:Object.entries(Lp.kinds||{}).map(([k,x])=>({use:'エンジンの使い方',sharpen:'確信の強さ',stat:'統計の模型',scope:'学習者の分け方',gamma:'人気薄の補正',meta:'メタループ',beta:'効き',smooth:'控えめさ',lineBonus:'ライン',k:'エンジンの中の数'}[k]||k)+' '+x.ok+'/'+x.n).join('・')||'まだ試していません',how:'選別を通った割合で直す（6.3.0）'},
      {name:'エンジンの中の数',value:Object.entries(C.k).map(([k,v])=>k+'='+v).join('・'),how:L},
      {name:'採用の基準',value:'判定1回ごとに'+f(Lp.alpha)+'（検証の回数では小さくしない。これまで'+(this.state.loop.tests||0)+'回）。後検証の外れが'+Math.round(100*Lp.fdr)+'%を超えたら厳しく、半分未満なら緩める（上は'+Lp.alphaMax+'、後検証'+Lp.postMin+'件から）',how:S+'（後検証）'},
      {name:'採用の余裕',value:(Lp.wealth==null?'まだ数えていない':f(Lp.wealth))+'（上限'+f(wealthMax(Lp))+'＝判定'+Lp.cap+'回分。新しい結果'+Lp.refill+'Rで基準1回分戻る。偶然の確率が'+Math.round(100*Lp.free)+'%を超えた判定は使わない）',how:S},
      {name:'長引く検証の見送り',value:'新しい'+Lp.rel.minFresh+'R以上・違いなし'+Lp.rel.zeroFresh+'R・判断まで記録の'+Lp.rel.factor+'倍超で見送り。予想の案は'+Lp.modelMin+'Rから・最長'+Lp.maxFresh+'R',how:S},
      {name:'予想の案を判定するまでの件数',value:'選別での差が本当なら'+Math.round(100*Lp.power)+'%の確率で見分けられる件数（'+Lp.modelMin+'R以上）。'+Lp.maxFresh+'Rを超える案は検証しない',how:S},
      {name:'検証の判定の基準（成績の表）',value:f(Lp.level),how:S},
      {name:'探索ループの計算の割合',value:Math.round(100*Lp.share)+'%',how:S},
      {name:'資金管理の試算',value:Lp.measure.sims+'回・範囲'+Lp.measure.boot+'回・見通し'+Lp.measure.horizon+'R（'+Lp.measure.horizonSims+'回）',how:S}
    ];
  }
  // PDCAの評価に使う、確定したVer.5の予想ごとの計画と実績
  ledger(){return [...this.races.values()].filter(r=>r.frozen&&paid(r)&&r.frozen.tickets?.length).sort((a,b)=>timeOf(a)-timeOf(b)).map(r=>raceLedger(r,winsOf,this.closeOf(r)?.at))}
  // 成績・学習・計画〜改善の集計（画面と書き出しで共通）
  summary(){
    const all=[...this.races.values()].sort((a,b)=>timeOf(b)-timeOf(a)),now=Date.parse(this.now());
    const views=all.map(r=>this.view(r));
    const live=all.filter(r=>r.frozen&&paid(r)),pending=all.filter(r=>r.frozen&&!r.result);
    const agg=(rows,tk=r=>r.frozen.tickets)=>{let n=0,hit=0,stake=0,back=0,theory=[],expect=0,gami=0,skip=0;
      for(const r of rows){const t=tk(r);if(!t?.length){skip++;continue}n++;stake+=100*t.length;const p=payOf(r.result,t);
        if(p.hit){hit++;back+=p.back;if(p.back<=100*t.length)gami++}
        theory.push(Math.min(1,t.reduce((s,x)=>s+(x.pm??0),0)));expect+=t.reduce((s,x)=>s+(x.q??0),0)}
      return {n,skip,hit,stake,back,net:back-stake,roi:stake?back/stake:0,theoryHits:theory.reduce((a,b)=>a+b,0),theory,modelHits:expect,gami}};
    const L=agg(live);
    const hitTest=L.n?(tooFewHits(L.theory)?'データ不足：現時点では理論より悪いか判断できません':'理論より少ない方向の片側検定 '+pText(poissonBinomLower(L.theory,L.hit))):'まだ確定した予想がありません';
    const byType=Object.fromEntries(TYPES.map(t=>[t,agg(live.filter(r=>r.frozen.type===t))]));
    const byStar=[1,2,3,4,5].map(s=>({s,...agg(live.filter(r=>r.frozen.stars===s))}));
    // 参考：引き継いだ記録を含む全確定レースを、Ver.5の方式で予想時点から再現した成績（実際の購入ではない）
    const rec=all.filter(settled).map(r=>({r,d:this.brain.derived.get(r.id)})).filter(x=>x.d?.decision);
    const recBy=f=>{const g={n:rec.filter(f).length,hit:0,stake:0,back:0,skip:0};for(const x of rec.filter(f)){g.hit+=x.d.hit?1:0;g.stake+=x.d.stake;g.back+=x.d.back;if(!x.d.stake)g.skip++}g.net=g.back-g.stake;return g};
    const recType=Object.fromEntries(TYPES.map(t=>[t,recBy(x=>x.d.type===t)])),recStar=[1,2,3,4,5].map(s=>({s,...recBy(x=>x.d.stars===s)}));
    const recAgg={n:rec.length,skip:rec.filter(x=>!x.d.stake).length,hit:rec.filter(x=>x.d.hit).length,stake:rec.reduce((s,x)=>s+x.d.stake,0),back:rec.reduce((s,x)=>s+x.d.back,0)};
    const v4=all.filter(r=>r.source==='v4'&&settled(r));
    const v4Agg={n:v4.length,hit:v4.filter(r=>r.v4.tickets.some(t=>t.k===r.result.k)).length,stake:v4.reduce((s,r)=>s+100*r.v4.tickets.length,0),back:v4.reduce((s,r)=>s+(r.v4.tickets.some(t=>t.k===r.result.k)?r.result.pay:0),0)};
    const ordered=[...all].reverse(),curve=[];let a=0,b=0,c=0;
    for(const r of ordered){if(!paid(r))continue;const d=this.brain.derived.get(r.id);
      if(r.frozen){const t=r.frozen.tickets;a+=payOf(r.result,t).back-100*t.length}
      if(d?.decision){const q=payOf(r.result,d.decision.tickets);b+=q.back-d.decision.stake}
      if(r.source==='v4'&&settled(r))c+=(r.v4.tickets.some(t=>t.k===r.result.k)?r.result.pay:0)-100*r.v4.tickets.length;
      curve.push({id:r.id,live:a,recalc:b,v4:c})}
    const loss=this.brain.loss,diffs=loss.map(x=>x.model-x.market),mean=diffs.length?diffs.reduce((s,x)=>s+x,0)/diffs.length:0;
    const lossP=pairedLess(diffs);
    const meta=this.brain.meta.summary();
    const latest=all.find(r=>!r.error)||null;
    const w=latest&&this.brain.derived.get(latest.id)?.tags?this.brain.meta.engineWeights(latest,this.brain.derived.get(latest.id).tags):new Float64Array(engines.length);
    const weights=engines.map((e,i)=>({id:e.id,name:e.name,group:e.group,w:w[i]})).sort((x,y)=>y.w-x.w);
    const groups=[...new Set(engines.map(e=>e.group))].map(g=>({group:g,w:weights.filter(x=>x.group===g).reduce((s,x)=>s+x.w,0)}));
    // 締切前のおすすめ：締切が分かればその前まで。貼った表に締切が無いときは、予想した日のうちは並べる。
    const today=jst(this.now()).slice(0,10);
    const open=v=>v.close?Date.parse(v.close)>now:jst(v.at).slice(0,10)===today&&v.date===today;
    // 日別の収支（Ver.5の予想と、再現の参考）
    const days=new Map();
    for(const r of all){if(!paid(r))continue;const x=days.get(r.date)||{date:r.date,n:0,hit:0,net:0,stake:0,back:0,rn:0,rhit:0,rnet:0,rstake:0,rback:0};
      if(r.frozen){const t=r.frozen.tickets,p=payOf(r.result,t);x.n++;x.hit+=p.hit?1:0;x.stake+=100*t.length;x.back+=p.back;x.net+=p.back-100*t.length}
      const d=this.brain.derived.get(r.id);if(d?.decision){const q=payOf(r.result,d.decision.tickets);x.rn++;x.rhit+=q.hit?1:0;x.rstake+=d.decision.stake;x.rback+=q.back;x.rnet+=q.back-d.decision.stake}
      days.set(r.date,x)}
    const daily=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
    // 自己分析：勝った組は人気のどの帯から来たか（市場の確率の3等分。理論はどれも3分の1）
    const bandCount={堅め:0,標準:0,荒れ:0},modelCount={堅め:0,標準:0,荒れ:0};let bn=0;
    for(const r of all){const d=this.brain.derived.get(r.id);if(!d?.lite)continue;const L=d.lite,y=L.keys.indexOf(r.result.k);if(y<0)continue;bn++;
      bandCount[TYPES.find(t=>bandOf(t,L.cum[y],this.pol.bands))]++;modelCount[TYPES.find(t=>bandOf(t,cumFor(L,L.q,{bandBasis:'予想'})[y],this.pol.bands))]++}
    const favP=bn?binomUpper(bn,bandCount['堅め'],1/3):1;
    const bands={n:bn,market:bandCount,model:modelCount,favP};
    const inUse=new Set(withDefaults(this.cfg).use),engineLow=weights.filter(x=>inUse.has(x.id)&&x.w<.002).map(x=>x.name),engineOff=engines.filter(e=>!inUse.has(e.id)).map(e=>e.name);
    const staleDays=views.filter(v=>v.status==='結果待ち'&&v.source==='v5'&&v.date<today).length;
    const noWeather=all.filter(r=>r.source==='v5'&&!r.weather?.sky).length;
    const drift=this.brain.pools.get('all')||[];
    const dq=p=>{const x=[...drift].sort((a,b)=>a-b);return x[Math.floor(p*(x.length-1))]};
    const lowVotes=this.brain.pools.get('〜300票')||[];
    const health=this.inputHealth(),hAuto=health.list.find(x=>x.src==='自動取得');
    const diag=[
      ...(hAuto?.ng.length?[{cat:'①必要なもの',text:'自動取得の直近'+hAuto.n+'Rで、抜けている項目：'+hAuto.rows.filter(x=>x.ng).map(x=>x.name+'（'+x.have+'/'+x.n+'R）').join('・')+'。'+(health.left?'結果のページから取り直して補っています（残り'+health.left+'R）。':'ページの作りが変わった可能性があります。')}]:[]),
      ...(drift.length>=10?[{cat:'①必要なもの',key:'drop',text:'締切までのオッズの動き（的中組'+drift.length+'件）：確定の払戻は予想時のオッズの中央'+dq(.5).toFixed(2)+'倍、下位5%で'+dq(.05).toFixed(2)+'倍。取りガミ防止はこの動きを見込みます。締切に近いほどオッズが確かかどうかは、貼り直したレースで確かめます。'}]:[]),
      ...(staleDays?[{cat:'①必要なもの',text:'前の日までのレースで、結果を貼っていないものが'+staleDays+'Rあります。'}]:[]),
      ...(noWeather?[{cat:'①必要なもの',text:'天候を取れなかった予想が'+noWeather+'Rあります（通信できないときは不明として扱います）。'}]:[]),
      ...(bn?[{cat:'②増やすべきもの',key:'fav',text:'勝った組が「堅め」の帯から来た割合は'+pct(bandCount['堅め']/bn)+'（理論33.3%、'+bn+'R、多い方向の片側検定 '+pText(favP)+'）。'+(favP<.05?'人気の組が理論より多く来ている可能性があります（競馬などで知られる「人気薄の過大評価」と同じ向き）。帯の決め方を予想の確率で補正する案を、探索ループが検証します。':'理論との差は、まだ偶然と区別できません。')}]:[]),
      ...(this.integrity.ok?[]:[{cat:'③直すべきもの',text:this.integrity.message}]),
      ...[...this.brain.derived.values()].filter(d=>d.error).length?[{cat:'③直すべきもの',text:'予想を作り直せないレースが'+[...this.brain.derived.values()].filter(d=>d.error).length+'Rあります。'}]:[],
      ...this.state.loop.trials.map(t=>({cat:'④調整すべきもの',text:'検証中：'+t.change+'（新しい結果 '+(t.progress||0)+'R'+(t.wait?'・採用の余裕が戻るのを待っている':'')+'）'})),
      // 後検証の待ち（6.6.0）：採用した案と、版の更新で変えた既定が、変えた後の新しい結果で前より悪くないか
      ...this.postChecks().filter(a=>!a.done).map(a=>({cat:'④調整すべきもの',text:'変えたことの確かめ中：'+a.change+'（変えた後に買った'+a.n+'R'+(a.need?'・'+a.need+'Rで前と比べる':'')+'）'})),
      ...(engineOff.length?[{cat:'②増やすべきもの',text:'まだ予想に使っていないエンジン'+engineOff.length+'個（'+engineOff.slice(0,3).join('・')+(engineOff.length>3?'など':'')+'）。探索ループが、これまでの記録で選別し、その後の新しい結果で確かめてから使い始めます。'}]:[]),
      ...(engineLow.length?[{cat:'⑤削除すべきもの',text:'ほとんど効いていないエンジン'+engineLow.length+'個（'+engineLow.slice(0,5).join('・')+(engineLow.length>5?'など':'')+'）。結果で戻ることがあるため、消さずに下限の重みで残しています。'}]:[]),
      {cat:'⑥メタループ',text:'メタループ'+meta.levels+'段・探索ループ'+this.state.loop.rounds+'周（上限なし）'}
    ];
    // おすすめ：自信度の高い順、同じ★なら★の元の値（期待値など）の高い順
    const recommend=views.filter(v=>v.status==='結果待ち'&&v.source==='v5'&&open(v)&&!v.outOfScope).sort((x,y)=>y.stars-x.stars||(y.starValue??0)-(x.starValue??0));
    const gap=this.roundGap(),pendingLate=views.filter(v=>v.status==='結果待ち'&&v.source==='v5'&&v.close&&Date.parse(v.close)<now-(v.fetched?AUTO_RESULT_MS:0)).length;
    const binomLower=(n,k,q)=>k>=n?1:1-binomUpper(n,k+1,q),M=this.money();
    // ①区分の当たり外れ（全記録・その時点の学習で分けた区分）。見込みは補正つき（人気薄の過大評価と締切までの下がり）、理論は予想時のオッズのまま。
    const T3=['堅め','標準','荒れ'],kub={M:T3.map(()=>[0,0,0]),n:0,ok:0,ps:[],fav:0,favP:[],live:{n:0,ok:0}};
    for(const r of all){if(r.result?.kind!=='normal')continue;const d=this.brain.derived.get(r.id);if(!d?.cuts||!d.oP)continue;
      const c=payClass(+r.result.pay,d.cuts),t=T3.indexOf(d.type);kub.n++;kub.M[t][c]++;if(t===c)kub.ok++;kub.ps.push(d.oP[t]);
      if(r.frozen){kub.live.n++;if(T3.indexOf(r.frozen.type)===c)kub.live.ok++}
      if(t>0){const inv=r.odds.reduce((a,o)=>a+1/o.odds,0);let p0=0;for(const o of r.odds)if(payClass(o.odds*100,d.cuts)===0)p0+=(1/o.odds)/inv;kub.favP.push(p0);if(c===0)kub.fav++}}
    kub.exp=kub.ps.reduce((a,b)=>a+b,0);
    const extra=[
      ...(bn?[{key:'fav',text:'勝った組は「堅め」の帯から理論（3分の1）より多く来る',n:bn+'R中'+bandCount['堅め']+'R',p:favP,pOpp:binomLower(bn,bandCount['堅め'],1/3),few:binomUpper(bn,bn,1/3)>=.05}]:[]),
      ...(kub.n?[{key:'k_skill',text:'区分は結果の荒れ具合と、でたらめ（3分の1）より多く一致する',n:kub.n+'R中'+kub.ok+'R',p:binomUpper(kub.n,kub.ok,1/3),pOpp:binomLower(kub.n,kub.ok,1/3),few:binomUpper(kub.n,kub.n,1/3)>=.05},
        {key:'k_more',text:'区分の外れは、見込みより多い',n:kub.n+'R・一致'+kub.ok+'／見込み'+kub.exp.toFixed(1),p:poissonBinomLower(kub.ps,kub.ok),pOpp:kub.ok>0?1-poissonBinomLower(kub.ps,kub.ok-1):1,few:tooFewHits(kub.ps)},
        {key:'k_fav',text:'「標準」「荒れ」のレースで、堅め寄りの結果が理論（予想時のオッズ）より多い',n:kub.favP.length+'R・'+kub.fav+'／理論'+kub.favP.reduce((a,b)=>a+b,0).toFixed(1),
          p:kub.fav>0?1-poissonBinomLower(kub.favP,kub.fav-1):1,pOpp:poissonBinomLower(kub.favP,kub.fav),few:tooFewHits(kub.favP)}]:[]),
      ...(M.longPs.length?[{key:'long',text:'オッズが最も高い4分の1の組（'+M.byOdds.at(-1).lo+'倍以上）は、理論（市場の確率）より当たらない',n:M.longPs.length+'組・的中'+M.longHits+'／理論'+M.longPs.reduce((a,b)=>a+b,0).toFixed(1),
        p:poissonBinomLower(M.longPs,M.longHits),pOpp:M.longHits>0?1-poissonBinomLower(M.longPs,M.longHits-1):1,few:tooFewHits(M.longPs)}]:[]),
      ...(diffs.length?[{key:'model',text:'予想は市場より確か（外れ具合が小さい）',n:diffs.length+'R',p:lossP,pOpp:pairedLess(diffs.map(x=>-x)),few:diffs.length<10}]:[])];
    const Lp=loopParams(this.state.loop.params);
    const P=pdca(this.ledger(),{gap,pendingLate,trials:this.state.loop.trials,adoptions:this.adoptions,drift:this.brain.pools.get('all')||[],extra,level:Lp.level,sims:Lp.measure.sims,
      lossCheck:{name:'予想の確かさ',plan:'市場より良い',actual:diffs.length?(mean<0?'市場より良い':'市場より悪い')+'（1Rあたり'+Math.abs(mean).toFixed(4)+'）':'—',
        check:diffs.length?(tooFewSign(diffs.length)?'データ不足：現時点では市場より良いか判断できません':'市場より良い方向の片側検定 '+pText(lossP)):'—'}});
    {const h=P.hyp.find(x=>x.key==='model'),k=P.plan.find(x=>x.name==='予想の確かさ');if(h&&k)k.check='【'+h.v+'】'+k.check}
    for(const d of diag){const h=d.key&&P.hyp.find(x=>x.key===d.key);if(h)d.text='【'+h.v+'】'+d.text}
    // 貼り直しどき：締切まで1レース分の間隔を切ったのに、早い時刻のオッズのままの予想
    for(const v of views)if(v.status==='結果待ち'&&v.source==='v5'&&v.close&&gap){const left=(Date.parse(v.close)-now)/60e3;v.left=Math.round(left);v.repasteNow=left>0&&left<=gap&&v.before>gap&&!v.outOfScope&&!v.fetched}
    // システム全体のOODA（いまの1周）
    const T=P.check.totals,worstCause=[...P.check.causes].sort((a,b)=>a.yen-b.yen)[0];
    const strong=P.hyp.filter(h=>h.v==='採用'||h.v==='条件付き採用');
    const ooda={観察:'確定'+T.n+'R（的中'+T.hits+'・理論'+T.planHits.toFixed(1)+'）・結果待ち'+pending.length+'R・予想し直し'+P.do.repaste+'R',
      状況判断:(worstCause&&worstCause.yen<0?'理論との差が最も大きいもの：'+worstCause.name+'（−'+Math.abs(Math.round(worstCause.yen)).toLocaleString('ja-JP')+'円'+(worstCause.judge?'・'+worstCause.judge.v:'')+'）。':'理論どおり以上。')+
        (strong.length?'根拠のある所見：'+strong.map(h=>h.text+'【'+h.v+'】').join('／'):'根拠のある所見はまだありません'),
      意思決定:P.actions.filter(a=>a.who==='システム').map(a=>a.text).join('／')||'いまの方式を続ける',
      実行:'探索ループ'+this.state.loop.rounds+'周・検証中'+this.state.loop.trials.length+'件・採用'+this.adoptions.length+'件'};
    return {version:VERSION,now:this.now(),integrity:this.integrity,byVersion:this.byVersion(),bySource:this.bySource(),crossChecks:this.crossChecks(),health,bandCompare:this.bandCompare(),rankCompare:this.rankCompare(),tanCheck:this.tanCheck(),postChecks:this.postChecks(),vt:this.vtSummary(),counts:{races:all.length,live:live.length,pending:pending.length,events:this.state.events.length},
      races:views,recommend,pending:views.filter(v=>v.status==='結果待ち'&&v.source==='v5'),
      stats:{live:L,hitTest,byType,byStar,recalc:recAgg,recType,recStar,v4:v4Agg,curve,daily},
      learning:{loopShare:loopParams(this.state.loop.params).share,vars:this.varsList(),metaLog:this.state.loop.metaLog||[],meta,weights,groups,bands,diag,loss:{n:diffs.length,mean,p:lossP},memory:this.brain.mem.toJSON(),stat:this.brain.mem.stats?.[1]?.summary()||null,comb:this.brain.comb?.summary()||null,cfg:this.cfg,pol:this.pol,adoptions:this.adoptions,
        loop:{rounds:this.state.loop.rounds,trials:this.state.loop.trials,log:this.state.loop.log.slice(-40).reverse(),counts:this.state.loop.counts}},
      pdca:{...P,do:{...P.do,predictions:all.filter(r=>r.frozen).length,pending:pending.length,gap}},ooda,
      kubun:{M:kub.M,n:kub.n,ok:kub.ok,exp:kub.exp,live:kub.live,scale:this.kubunScale(),rel:relTable(this.brain.rel).map(x=>({...x,buy:this.pol.buyBand?.[x.type]||x.type}))},
      money:(({longPs,...x})=>x)(M),
      drafts:Object.entries(this.state.drafts).map(([id,d])=>({id,has:Object.keys(d).filter(k=>!k.startsWith('_')),error:d._error||null}))};
  }

  // 探索ループの1周。何周でも回せる（上限なし）。
  exploreOnce(){
    const L=this.state.loop,round=++L.rounds,r=rng(round*7919+this.state.events.length),kind=round%2?'model':'policy';
    // 探索ループ自身の変数（メタループのメタ）：検証の枠の数、案を動かす幅。結果を見て自分で直す。
    // 採用の基準は、選別や検証の結果そのものでは直さない（偶然を採用してしまうため。利用者の行動規範）。直す材料は後検証だけ。
    const Pm=L.params=loopParams(L.params);
    // 5.13.0までは、幅で大きさの変わらない案（切り替え・決まった倍率・端で止まった案）まで数え、予想と買い方を混ぜて直していたため、幅が際限なく広がった。
    // いまは予想・買い方で別々に、幅で大きさが決まった案だけで直し、範囲 stepMin〜stepMax の中に収める。
    if(Pm.step!=null||Pm.screen!=null){const old=Pm.step;delete Pm.step;delete Pm.screen;
      if(old!=null&&old!==1)L.metaLog=(L.metaLog||[]).concat({round,text:'案を動かす幅を初めの値1に戻した（前の版は、幅で大きさが変わらない案まで数えて直していたため'+old+'まで広がり、意味のない大きさの案ばかりになっていた）'}).slice(-50)}
    const screened=(k,ok,scaled)=>{if(!scaled)return;const S=Pm.screens[k];S.push(!!ok);while(S.length>Pm.window)S.shift();
      if(++Pm.stepCount[k]<Pm.every||S.length<Math.min(10,Pm.window))return;Pm.stepCount[k]=0;
      const rate=S.filter(Boolean).length/S.length,old=Pm.steps[k];
      const v=+Math.min(Pm.stepMax,Math.max(Pm.stepMin,rate>Pm.target?old*Pm.stepFactor:rate<Pm.target?old/Pm.stepFactor:old)).toFixed(4);
      if(v!==old){Pm.steps[k]=v;L.metaLog=(L.metaLog||[]).concat({round,text:'案を動かす幅（'+(k==='model'?'予想':'買い方')+'） '+old+'→'+v+'（幅で大きさが決まる案のうち選別を通った割合 '+Math.round(100*rate)+'%、目安は'+Math.round(100*Pm.target)+'%）'}).slice(-50)}};
    const slotsFor=k=>L.trials.filter(t=>t.kind===k).length<Pm.slots;
    // 良い案が枠の空きを待っていたら枠を増やす。ただし採用の余裕を待っている案があるときは、足りないのは枠ではなく余裕なので増やさない
    const full=()=>{if(L.trials.some(t=>t.wait))return;Pm.waiting++;if(Pm.waiting>=Pm.wait){Pm.slots++;Pm.waiting=0;L.metaLog=(L.metaLog||[]).concat({round,text:'検証の枠 '+(Pm.slots-1)+'→'+Pm.slots+'（良い案が枠の空きを待っているため）'}).slice(-50)}};
    if(!L.trials.length){Pm.idle++;if(Pm.idle>=Pm.idleMax&&Pm.slots>1){Pm.slots--;Pm.idle=0;L.metaLog=(L.metaLog||[]).concat({round,text:'検証の枠 '+(Pm.slots+1)+'→'+Pm.slots+'（空きが続いたため）'}).slice(-50)}}else Pm.idle=0;
    const log=(category,text,extra={})=>{const e={round,at:this.now(),kind:kind==='model'?'予想':'買い方',category,text,...extra};L.log.push(e);if(L.log.length>300)L.log.splice(0,L.log.length-300);L.counts[category]=(L.counts[category]||0)+1;return e};
    const races=[...this.races.values()],ids=races.filter(settled).map(x=>x.id);
    // 採用の余裕：新しい結果がたまると戻る（上限あり）
    refillWealth(Pm,ids.length);
    const W0=Pm.wealth,spend=(cost,p)=>{if(p<=Pm.free&&cost>0){Pm.wealth=+Math.max(0,Pm.wealth-cost).toFixed(6);return '。採用の余裕 '+W0.toFixed(3)+'→'+Pm.wealth.toFixed(3)}return '。明らかに良くならなかったので、採用の余裕は使わない'};
    const waitFor=(t,cost)=>{if(Pm.wealth+1e-9>=cost){t.wait=false;return false}
      if(!t.wait){t.wait=true;L.metaLog=(L.metaLog||[]).concat({round,text:'判定を待つ：'+t.change+'（採用の余裕 '+Pm.wealth.toFixed(3)+'、判定には'+cost.toFixed(3)+'必要。新しい結果'+Math.ceil((cost-Pm.wealth)*Pm.refill/Pm.alpha)+'Rで戻る。待つ間も新しい結果がたまる）'}).slice(-50)}
      return true};
    if(ids.length<5)return log('①必要なもの','確定したレースが'+ids.length+'Rのため、比べられません。結果表の貼り付けが必要です。');
    // ⑤削除すべきもの：いまの買い方では効かない変数だけを変える検証は見送る（例：買う帯を払戻で決めるとき、確率の帯の境目はほとんど効かない）
    if(kind==='policy'&&this.pol.bandBy==='払戻'){
      const inert=new Set(['bands','bandBasis']);
      for(const t of [...L.trials].filter(t=>t.kind==='policy')){
        const v=withPolicyDefaults(t.value),diff=Object.keys(v).filter(k=>canonical(v[k])!==canonical(this.pol[k]));
        if(diff.length&&diff.every(k=>inert.has(k))){L.trials=L.trials.filter(x=>x!==t);
          return log('⑤削除すべきもの','見送り：'+t.change+'（買う帯を払戻の荒れ具合で決めているため、この変数はほとんど効かない。枠を空けます）')}
      }
    }
    // 後検証：採用した案が、採用した後の新しい結果でも前の値より悪くないか。外れが多ければ採用の基準を厳しく、少なければ少し緩める（採用の基準も変数）。
    for(const a of (L.post||[]).filter(a=>!a.done&&a.kind===kind)){
      const J=this.judgePost(a);a.n=J.n;if(J.look)a.look=J.look;if(!J.done)continue;
      const ok=J.state!=='悪い';Object.assign(a,{done:true,ok,state:J.state,was:J.was,now:J.now});
      // 採用の基準を動かすのは、探索ループ自身が採用した案の後検証だけ（6.8.4）。版の更新で変えた既定の後検証は数えない（前は数えていて、基準が0.05→0.025に下がっていた）
      const D=(L.post||[]).filter(x=>x.done&&!isVersionPost(x)),bad=D.filter(x=>!x.ok).length,old=Pm.alpha;
      if(D.length>=Pm.postMin){const rate=bad/D.length;Pm.alpha=+(rate>Pm.fdr?old/2:rate<Pm.fdr/2?Math.min(Pm.alphaMax,old*1.5):old).toPrecision(4);
        if(Pm.alpha!==old)L.metaLog=(L.metaLog||[]).concat({round,text:'採用の基準 '+old+'→'+Pm.alpha+'（後検証'+D.length+'件のうち外れ'+bad+'件、目安'+Math.round(100*Pm.fdr)+'%）'}).slice(-50)}
      if(!ok)this.revertTrial(a,{});
      return log(ok?'④調整すべきもの':'③直すべきもの','変えたことの確かめ：'+a.change+' → 「'+J.state+'」（買った'+J.n+'R'+(J.was?'。前の値なら回収率'+pct(J.was.stake?J.was.back/J.was.stake:0)+'、今は'+pct(J.now.stake?J.now.back/J.now.stake:0):'')+(ok?'':'。戻す案を検証の先頭に入れました')+'）');
    }
    // 検証中の案を、加えた後に出た結果だけで確かめる
    for(const t of [...L.trials].filter(t=>t.kind===kind)){
      const fresh=ids.filter(id=>(this.resultSeq.get(id)||0)>t.since);t.progress=fresh.length;
      // 判定の基準は毎回同じ（検証の回数では小さくしない）。何回試しても間違った採用が増えすぎないよう、判定には採用の余裕を使う。
      const alpha=Pm.alpha;
      if(kind==='model'){
        // 前の版で加えた案は、加えた時点までの記録で「見分けるのに要る件数」を見積もり直す（これまでの記録だけを使う）
        if(t.need==null){const B=replay(races,{cfg:t.value,pol:this.pol,keep:false}),past=ids.filter(id=>(this.resultSeq.get(id)||0)<=t.since),c0=compareModel(this.brain.loss,B.loss,past);t.need=racesNeeded(c0.mean,c0.sd,Pm.alpha,Pm.power)}
        if(t.need>Pm.maxFresh){L.trials=L.trials.filter(x=>x!==t);
          return log('⑤削除すべきもの','見送り：'+t.change+'（差が小さく、新しい結果で見分けるには約'+(Number.isFinite(t.need)?t.need.toLocaleString('ja-JP'):'—')+'R必要。採用の余裕も枠も使わずに見送ります）')}
        if(fresh.length<Math.max(Pm.modelMin,t.need))continue;
        const cost=judgeCost('model',0,alpha,Pm.free);if(waitFor(t,cost))continue;
        const B=replay(races,{cfg:t.value,pol:this.pol,keep:false}),cmp=compareModel(this.brain.loss,B.loss,fresh);
        L.tests++;L.trials=L.trials.filter(x=>x!==t);const spent=spend(cost,cmp.p);
        if(cmp.mean<0&&cmp.p<alpha){const prev=this.cfg;this.append('adopt',{kind:'model',value:t.value,change:t.change,evidence:{n:cmp.n,mean:cmp.mean,p:cmp.p,alpha,wealth:Pm.wealth}});this.rebuild();rewardWealth(Pm);
          L.post=(L.post||[]).concat({kind:'model',prev,value:t.value,change:t.change,since:this.state.events.length,done:false}).slice(-50);
          return log('④調整すべきもの','採用：'+t.change+'（新しい'+cmp.n+'Rで市場との差が改善、'+pText(cmp.p)+'、基準'+pText(alpha)+spent+'）')}
        return log('⑤削除すべきもの','不採用：'+t.change+'（新しい'+cmp.n+'Rで改善を示せず、'+pText(cmp.p)+spent+'）');
      }else{
        const base=policyOutcome(this.brain.derived,this.pol,fresh),cand=policyOutcome(this.brain.derived,withPolicyDefaults(t.value),fresh),cmp=comparePolicy(base,cand,fresh,compareMode(this.pol,withPolicyDefaults(t.value)));
        const m=cmp.candOnly+cmp.baseOnly,need=Math.ceil(Math.log2(1/alpha));
        // 判定に要る違いの件数（6.6.0）：選別での勝つ割合から、見分けられる確率が power 以上になる件数を見積もる（前の版で加えた案は、加えた時点までの記録で見積もり直す）
        if(t.needM==null){const past=ids.filter(id=>(this.resultSeq.get(id)||0)<=t.since),c0=comparePolicy(policyOutcome(this.brain.derived,this.pol,past),policyOutcome(this.brain.derived,withPolicyDefaults(t.value),past),past,cmp.mode);
          t.needM=signNeed(c0.candOnly/Math.max(1,c0.candOnly+c0.baseOnly),Pm.alpha,Pm.power)}
        if(!Number.isFinite(t.needM)){L.trials=L.trials.filter(x=>x!==t);
          return log('⑤削除すべきもの','見送り：'+t.change+'（今の買い方と、加えた時点までの記録で比べ直すと、見分けるのに要る件数が多すぎる。採用の余裕も枠も使わずに見送ります）')}
        // 差がほとんど出ない案は、判断までに長くかかりすぎるので見送る（ほかの案を検証できるように枠を空ける）
        if(fresh.length>=Pm.rel.minFresh&&(m===0?fresh.length>=Pm.rel.zeroFresh:need/(m/fresh.length)>Pm.rel.factor*ids.length)){
          L.trials=L.trials.filter(x=>x!==t);
          return log('⑤削除すべきもの','見送り：'+t.change+'（新しい'+fresh.length+'Rで違いが出たのは'+m+'件。判断までに長くかかりすぎるため、枠を空けます）');
        }
        if((cannotPass(m,alpha)||(Number.isFinite(t.needM)&&m<t.needM))&&fresh.length<Pm.maxFresh)continue;
        const cost=judgeCost('policy',m,alpha,Pm.free);if(waitFor(t,cost))continue;
        L.tests++;L.trials=L.trials.filter(x=>x!==t);const spent=spend(cost,cmp.p);
        if(better(cmp)&&cmp.p<alpha){const prev=this.pol;this.append('adopt',{kind:'policy',value:t.value,change:t.change,evidence:{...cmp,alpha,wealth:Pm.wealth}});this.rebuild();rewardWealth(Pm);
          L.post=(L.post||[]).concat({kind:'policy',prev,value:withPolicyDefaults(t.value),change:t.change,since:this.state.events.length,done:false}).slice(-50);
          return log('④調整すべきもの','採用：'+t.change+'（比較案だけ'+W(cmp)+cmp.candOnly+'件、現行だけ'+W(cmp)+cmp.baseOnly+'件、片側検定 '+pText(cmp.p)+spent+'）')}
        return log('⑤削除すべきもの','不採用：'+t.change+'（比較案だけ'+W(cmp)+cmp.candOnly+'件、現行だけ'+W(cmp)+cmp.baseOnly+'件、片側検定 '+pText(cmp.p)+spent+'）');
      }
    }
    // 選別：新しい案を全レースで試す（ここでは採用しない）
    if(kind==='model'){
      // 案の種類の選び方も結果で直す（6.3.0）：種類ごとに選別を通った割合（件数が少ないうちは控えめ）を、全体の割合と比べた倍率で重みを掛ける
      const KS=Pm.kinds||(Pm.kinds={}),vals=Object.values(KS),N=vals.reduce((a,x)=>a+x.n,0),O=vals.reduce((a,x)=>a+x.ok,0),avg=(O+1)/(N+2);
      const kindW=Object.fromEntries(Object.entries(KS).map(([k,x])=>[k,((x.ok+1)/(x.n+2))/avg]));
      const c=proposeModel(this.cfg,r,Pm.steps.model,{...Pm.mv,kindW}),B=replay(races,{cfg:c.value,pol:this.pol,keep:false}),cmp=compareModel(this.brain.loss,B.loss,ids);
      if(c.kind){const x=KS[c.kind]||(KS[c.kind]={n:0,ok:0});x.n++;if(cmp.mean<0)x.ok++}
      const dup=L.trials.some(t=>t.kind==='model'&&canonical(withDefaults(t.value))===canonical(withDefaults(c.value)));
      screened('model',cmp.mean<0,c.scaled);
      // 選別での差とばらつきから、新しい結果で見分けるのに要るレース数を見積もる（これまでの記録だけで決める）。多すぎる案は検証しない（余裕も枠も使わない）
      const need=racesNeeded(cmp.mean,cmp.sd,Pm.alpha,Pm.power);
      if(cmp.mean<0&&need>Pm.maxFresh)return log('⑥メタループ','選別：'+c.change+'（これまでの'+cmp.n+'Rで1Rあたり'+(-cmp.mean).toFixed(4)+'良いが、差が小さく、新しい結果で見分けるには約'+(Number.isFinite(need)?need.toLocaleString('ja-JP'):'—')+'R必要（上限'+Pm.maxFresh+'R）。検証しない）');
      if(cmp.mean<0&&!dup&&!slotsFor('model'))full();
      if(cmp.mean<0&&!dup&&slotsFor('model')){L.trials.push({kind:'model',value:c.value,change:c.change,since:this.state.events.length,progress:0,screen:cmp.mean,need});
        return log('②増やすべきもの','検証に加えた：'+c.change+'（これまでの'+cmp.n+'Rでは1Rあたり'+(-cmp.mean).toFixed(4)+'良い。新しい結果'+Math.max(Pm.modelMin,need)+'Rで確かめる）')}
      return log('⑥メタループ','選別：'+c.change+'（これまでの'+cmp.n+'Rで'+(cmp.mean<0?(dup?'良いが、同じ案を検証中':'良いが検証枠が満杯'):'改善なし')+'）');
    }
    const focus=pdca(this.ledger(),{sim:false,drift:this.brain.pools.get('all')||[]}).focus;L.focus=focus;
    const c=proposePolicy(this.pol,r,focus,Pm.steps.policy,Pm.mv),base=policyOutcome(this.brain.derived,this.pol,ids),cand=policyOutcome(this.brain.derived,c.value,ids),cmp=comparePolicy(base,cand,ids,compareMode(this.pol,c.value));
    const dup=L.trials.some(t=>t.kind==='policy'&&canonical(withPolicyDefaults(t.value))===canonical(withPolicyDefaults(c.value)));
    screened('policy',better(cmp),c.scaled);if(better(cmp)&&!dup&&!slotsFor('policy'))full();
    const needM=signNeed(cmp.candOnly/Math.max(1,cmp.candOnly+cmp.baseOnly),Pm.alpha,Pm.power),needR=Math.ceil(needM/Math.max(1e-9,(cmp.candOnly+cmp.baseOnly)/Math.max(1,cmp.n)));
    if(better(cmp)&&!dup&&needR>Pm.maxFresh)return log('⑥メタループ','選別：'+c.change+'（これまでの'+cmp.n+'Rで良いが、差が小さく、新しい結果で見分けるには約'+(Number.isFinite(needR)?needR.toLocaleString('ja-JP'):'—')+'R必要（上限'+Pm.maxFresh+'R）。検証しない）');
    if(better(cmp)&&!dup&&slotsFor('policy')){
      L.trials.push({kind:'policy',value:c.value,change:c.change,since:this.state.events.length,progress:0,needM});
      return log('②増やすべきもの','検証に加えた：'+c.change+'（これまでの'+cmp.n+'Rで比較案だけ'+W(cmp)+cmp.candOnly+'件、現行だけ'+W(cmp)+cmp.baseOnly+'件、収支'+(cmp.candProfit-cmp.baseProfit)+'円）')}
    return log('⑥メタループ','選別：'+c.change+'（比較案だけ'+W(cmp)+cmp.candOnly+'件、現行だけ'+W(cmp)+cmp.baseOnly+'件）');
  }
  // 書き出し（AIが読める形）。出来事の記録と、その時点の成績・学習の要約を一緒に入れる。
  // 自己分析（6.4.0）：AIや人が最初に読む短い要約。書き出しの先頭に置くので、ファイル全体を読まなくても（ドライブの一覧の抜き書きでも）成績と学習の状態が分かる
  analysis(sum=this.summary()){
    const st=sum.stats,L=sum.learning,r3=x=>Math.round(x*1000)/1000;
    const f=x=>x&&{n:x.n,...(x.skip?{購入なし:x.skip}:{}),的中:x.hit,投資:x.stake,払戻:x.back,回収率:x.stake?r3(x.back/x.stake):0,...(x.gami!=null?{取りガミ:x.gami}:{})};
    const live=sum.races.filter(v=>v.source==='v5'&&v.result&&v.stake>0);
    const by=key=>{const m={};for(const v of live){const k=String(v[key]);const o=m[k]||(m[k]={n:0,的中:0,投資:0,払戻:0});o.n++;if(v.status==='的中')o.的中++;o.投資+=v.stake;o.払戻+=v.back||0}
      for(const o of Object.values(m))o.回収率=o.投資?r3(o.払戻/o.投資):0;return m};
    const Lp=this.state.loop||{};
    return {説明:'自己分析（書き出し時点）。成績＝実際に予想した分（Ver.5以降）、再現＝引き継いだ記録も今の方式で予想時点から作り直した試算。予想の確かさ＝予想と市場の外れ具合の差（負なら予想の方が良い）。',
      件数:sum.counts,成績:f(st.live),区分別:Object.fromEntries(Object.entries(st.byType||{}).map(([k,x])=>[k,f(x)])),自信度別:(st.byStar||[]).map(x=>({星:x.s,...f(x)})),
      グレード別:by('grade'),車立別:by('field'),再現:f(st.recalc),再現の区分別:Object.fromEntries(Object.entries(st.recType||{}).map(([k,x])=>[k,f(x)])),
      取り込み方:(()=>{const c=this.crossChecks();return {説明:'貼り付け（チャリロト）と自動取得（楽天Kドリームス、6.9.0から）の成績と、両方があるレースの出走表の照らし合わせ',成績:this.bySource().map(x=>({取り込み:x.src,R:x.n,的中:x.hit,回収率:x.stake?Math.round(1000*x.back/x.stake)/10:null})),照らし合わせ:{件数:c.n,一致:c.same,違い:c.recent}}})(),
      買う帯の見比べ:{説明:'荒れの区分のレースを別の配当の帯から買っていたら（試算。的中/R・回収率、全記録｜Ver.6.15から）',...Object.fromEntries(sum.bandCompare.rows.map(x=>[x.name,[x.all,x.since].map(y=>y.hit+'/'+y.n+'・'+(y.stake?pct(y.back/y.stake):'—')).join('｜')]))},
      入力の見張り:{説明:'直近のレースで、予想と学習に使う項目が埋まっている割合（6割に満たなければ抜け）',抜け:sum.health.ng,補う残り:sum.health.left,...Object.fromEntries(sum.health.list.map(x=>[x.src,Object.fromEntries(x.rows.map(y=>[y.name,y.have+'/'+y.n]))]))},
      並行記録:(()=>{const V=this.vtSummary(),r3=x=>x==null?null:Math.round(1000*x)/1000;return {説明:'区分→人気帯の並行記録（検証用、購入とは別）。結果の物差しは固定（下位25％堅め・中央50％標準・上位25％荒れ、うち上位5％大穴）。再現＝各レースより前の結果だけで作り直した試算、実際＝予想の時に固定した記録（6.8.0から）',結果の物差し:V.yard,荒れ見込みの確かさ:{幅:V.cal.map(c=>({幅:c.lo+'〜'+c.hi,R:c.n,見込み:r3(c.pred),実際:r3(c.real)})),荒れの割合:r3(V.base),外れ具合:{見込み:r3(V.brier.model),いつも同じ割合:r3(V.brier.base)},見分ける力:{較正後:r3(V.auc.cal),較正前:r3(V.auc.raw)}},再現:V.recalc,実際:V.live,実際のR:V.liveN}})(),
      区分と配当の関係:{説明:'区分ごとの、レースの割合・結果（払戻の3等分）の割合・払戻の中央・買う帯。結果は予想の時点の境目で分けた位置',表:relTable(this.brain.rel).map(x=>({区分:x.type,レース数:x.n,レースの割合:r3(x.ratio),結果の割合:x.share&&{堅め寄り:r3(x.share[0]),標準寄り:r3(x.share[1]),荒れ寄り:r3(x.share[2])},払戻の中央:x.payMed,買う帯:this.pol.buyBand?.[x.type]||x.type}))},
      区分と配当の物差し:{説明:'区分は区分の決め方の値（1番人気の配当＝いちばん低いオッズ×100円など）、結果は払戻。どちらも同じ車立ての過去レースを3等分した境目（円）',...this.kubunScale()},
      日別:(st.daily||[]).slice(-10),予想の確かさ:L.loss,勝った組の帯:L.bands,
      診断:(L.diag||[]).map(d=>d.cat+'：'+String(d.text).slice(0,140)),
      メタループ:{段:L.meta?.levels,学習者:L.meta?.learners,上位:(L.meta?.best||[]).slice(0,3)},
      エンジン:{使う数:L.cfg?.use?.length,重みの上位:(L.weights||[]).slice(0,8).map(x=>x.id+' '+x.name+' '+r3(x.w))},
      探索ループ:{周:Lp.rounds,数:Lp.counts,検証中:(Lp.trials||[]).map(t=>t.change),最近:(Lp.log||[]).slice(-8).map(x=>x.text),案の種類:Lp.params?.kinds,
        エンジンの使い方の試し:(Lp.log||[]).filter(x=>/使い始める|使うのをやめる/.test(x.text)).slice(-10).map(x=>x.text)},
      買い方の変数:{区分ごとに買う帯:L.pol?.buyBand,点数の上限:L.pol?.ptsCap,点数の下限:L.pol?.ptsMin,点数の上限_星:L.pol?.ptsMax,基準:L.pol?.tau,帯の決め方:L.pol?.bandBy,区分の決め方:L.pol?.typeBasis,自信度の元:L.pol?.starBasis}};
  }
  exportJSON(){
    const sum=this.summary();
    return {format:FORMAT,version:VERSION,exportedAt:this.now(),integrity:this.integrity,
      自己分析:this.analysis(sum),
      説明:'競輪予想Ver.5の記録。events は追記だけの出来事（取り込み・予想・結果・採用）で、各 hash は前の hash を含む。summary は書き出し時点の成績と学習の要約。',
      events:this.state.events,loop:this.state.loop,drafts:this.state.drafts,
      summary:{stats:sum.stats,learning:{...sum.learning,loop:undefined},pdca:sum.pdca,counts:sum.counts,
        reviews:sum.races.filter(v=>v.review).map(v=>({id:v.id,status:v.status,review:v.review}))}};
  }
  static restore(json,opts){
    if(json?.format!==FORMAT||!Array.isArray(json.events))throw Error('Ver.5・Ver.6の書き出しJSONではありません。');
    return new System({format:FORMAT,version:VERSION,created:json.events[0]?.at||json.exportedAt,events:json.events,drafts:json.drafts||{},loop:json.loop||undefined},opts);
  }
  // 復元（6.1.0）：今の記録があっても復元できる。控えの記録を土台にし、今の記録にしかないレース・予想・結果を後ろに足す（どちらも消さない）。
  // 同じ記録の続き（先頭からの指紋が同じ部分）は足さない。学習の採用（adopt）は控えの側を使い、今の記録の採用は足さない（少ない記録で決めたため。探索ループが改めて確かめる）。
  // 土台にするのは出来事の多い方（小さい控えを押しても、大きい記録の採用・学習を捨てない）。少ない方のレース・結果を足す
  static merge(json,current,opts){
    if((current?.events?.length||0)>(json?.events?.length||0)){
      if(json?.format!==FORMAT||!Array.isArray(json.events))throw Error('Ver.5・Ver.6の書き出しJSONではありません。');
      const chk=System.prototype.verify.call({state:{events:json.events}});
      if(!chk.ok)throw Error('選んだ控えは書き換えられています（'+chk.message+'）。別の控えを選んでください。');
      return System.merge({format:FORMAT,events:current.events,drafts:current.drafts,loop:current.loop},{events:json.events,drafts:json.drafts},opts);
    }
    const sys=System.restore(json,opts);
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
      else if(ev.type==='fill'){const r=sys.races.get(d.id);if(r&&((d.groups?.length&&!hasLines(r))||(d.finish?.length&&r.result&&!(r.result.finish?.length>=3))||(d.closing&&r.result&&!r.result.closing))){sys.append('fill',d);added.fills=(added.fills||0)+1}}
    }
    sys.state.drafts={...(json.drafts||{}),...(current?.drafts||{})};
    if(added.races||added.updates||added.results||added.fills)sys.rebuild();
    return {sys,added};
  }
  // 記録の目印：最初の出来事の指紋の先頭8文字（同じ記録から復元すれば同じ目印になる）。控えのファイル名に付け、別の記録で上書きしないようにする
  get chain(){return this.state.events[0]?.hash.slice(0,8)||null}
}
