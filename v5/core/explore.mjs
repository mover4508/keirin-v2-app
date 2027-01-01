// 案を比べるための部品：同じ予想のまま買い方だけを変えたらどうなるか（policyOutcome）と、間違った採用を増やさないための「採用の余裕」。
// 案の作り方は moves.mjs、進め方は loop.mjs、見込みの物差しは yard.mjs（6.18.0で分けた）
import {midDrift,learnHaba} from './brain.mjs';
import {Naoshi} from './naoshi.mjs';
import {Ranked,Hist} from './ranked.mjs';
import {decide,aimPick,aimScore,aimClass,driftFactor,addDrift,stars,starValues,classify,payCuts,anaCut,payClass,policyDefaults,SEED,applyScope,outlookOf,Haba,ownAre,ownCuts,ownType,freeOf,houMode} from './policy.mjs';
import {erabu,skipDecision} from './hou.mjs';
import {seisan} from './houshiki.mjs';
import {haraiAri} from './hantei.mjs';

export function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}

// 買い方だけを変えたときの、各レースの的中と収支（予想の確率は同じものを使う）。
//  start：荒れの見込みを並べて比べる、初めの相手（はじめの学びから始めた人だけ。6.52.0）
//  turn（6.56.0）：学び直しの切り替え。from＝切り替えたあとの最初のレース、hist＝そこから使う「それまでのレース」
export function policyOutcome(derived,pol,ids,start=null,turn=null){
  // 方式と区分を判別するとき（7.0.0）：各レースの判別の表（lite.hou）から、この案の変数で、方式と組を選び直す。その方式の払戻が結果に無いレースは、比べない
  if(houMode(pol)){const out=new Map();for(const id of ids){const L=derived.get(id)?.lite;if(!L?.hou)continue;const x=erabu(L.hou,pol);
    // 見送り（7.2.0）：0点・0円。片方の案だけが買うレースは、ここが無いと、比べる相手から抜けてしまう
    if(!x){const d=L.hou.nerai?.list.p.length?skipDecision(L.hou,pol):null;if(d)out.set(id,{hit:false,profit:0,stake:0,agree:null,tk:'',exp:0,f:{hou:d.h,tickets:[],hantei:[],nerai:d.nerai,miokuri:d.miokuri,pointStudy:d.pointStudy,P:0,E:0,G:0}});continue}
    if(!haraiAri(L.result,x.tickets))continue;const {hit,back}=seisan(L.result,x.tickets),stake=100*x.tickets.length;out.set(id,{hit,profit:back-stake,stake,agree:null,tk:x.tickets.map(t=>t.k).join(' '),exp:x.tickets.reduce((a,t)=>a+t.e,0),f:{hou:x.h,tickets:x.tickets,hantei:x.hantei,...(x.nerai?{nerai:x.nerai}:{})}})}return out}
  // 予想だけで決めるとき（6.44.0）：荒れる見込みを、それまでのレースと並べて決め直す。オッズは見ない
  if(freeOf(pol)){const out=new Map(),want=new Set(ids),min=(pol.minN||policyDefaults.minN).hist;let H=start||new Hist();
    for(const [id,d] of derived){if(id===turn?.from&&turn.hist?.all.length)H=turn.hist;const L=d?.lite;if(d?.error||!L){if(d&&!d.error&&d.oP&&d.lite===undefined)H.add(d.oP[2],d.field);continue}
      const are=ownAre(L.q,pol),type=(ownType(are,H,d.field,pol,min)||classify(L.h,H,d.field,SEED,pol.typeQ,1e9)).type;
      if(want.has(id)){const dec=applyScope(decide(L,L.q,type,pol),type,pol),hit=dec.tickets.some(t=>t.k===L.result.k);out.set(id,{hit,profit:(hit?+L.result.pay:0)-dec.stake,stake:dec.stake,agree:(type==='荒れ')===(+L.result.pay>=ownCuts(pol,L.rate).ana),tk:dec.tickets.map(t=>t.k).join(' '),exp:dec.tickets.reduce((a,t)=>a+100*t.q*t.odds,0)})}
      H.add(are,d.field)}
    return out}
  const out=new Map(),want=new Set(ids),pools=new Map(),edges=new Ranked(),H={h:new Hist(),o:new Hist(),fav:new Hist(),are:new Hist(),aim:new Hist()},pays=new Hist(),haba=new Haba(),nao=new Naoshi();
  const T=['堅め','標準','荒れ'],N=pol.minN||policyDefaults.minN,tq=pol.typeQ||policyDefaults.typeQ,tb=pol.typeBasis||'1番人気の配当',sb=pol.starBasis||'期待値',win=pol.typeWin||0;
  // 区分の物差し（決め方の変数）。まだ記録が足りないうちは混戦度
  const K={荒れの見込み:'are',穴の狙いやすさ:'are',荒れ具合:'o','1番人気の配当':'fav'}[tb];
  // 記録の順（予想した順）にたどり、区分・払戻の境目・オッズの動き・自信度も、その時点までの記録と、この案の変数だけで決め直す
  for(const [id,d] of derived){
    if(!d||d.error)continue;
    // 結果の荒れ具合の見込みは、この案の変数で出し直す（6.23.0。前は、今の変数で出した値を使い回していた）
    const dmed=midDrift(pools,N.drift),cuts=d.lite?payCuts(pays,d.field,tq,N.pay):null,oP=d.lite?outlookOf({...d.lite,dmed,...(pol.noTan?{p3:null}:{})},cuts,pol,haba,d.votes):d.oP,v={h:d.h,fav:d.fav,are:oP?oP[2]:null,o:oP?oP[1]+2*oP[2]:null};
    // noTan（6.17.0）：3連単を使わない前の選び方なら、という見比べ
    const L=d.lite?{...d.lite,votes:d.votes,cuts,ana:anaCut(pays,d.field,pol.anaQ,N.pay),big:anaCut(pays,d.field,pol.bigQ,N.pay),dmed,...(pol.noTan?{p3:null,oc:null,honest:1,qc:d.lite.qc0||d.lite.qc}:{})}:null,qb=L?pol.buyProb==='予想'||!L.qc?L.q:L.qc:null,drift=L?driftFactor(pools,d.votes,pol.gamiQ??.05,N.drift):1;
    const pick=L&&tb==='穴の狙いやすさ'?aimPick(L,qb,pol,drift):null,aim=pick?aimScore(pick,L,pol,nao):null;if(aim!=null)v.aim=aim;
    const k=K&&v[K]!=null&&H[K].length>=N.hist?K:'h',type=aim!=null&&H.aim.length>=N.hist?aimClass(aim,v.are,H.aim,H.are,d.field,pol,N.hist).type:classify(v[k],H[k],d.field,k==='h'?SEED:null,tq,N.hist,win).type;
    let e0=d.sv?.[sb]??d.edge0??d.decision?.edge;
    if(d.lite&&type){
      const real=d.lite.qc||d.lite.q,first=decide(L,qb,type,pol,drift);e0=starValues(first,L)[sb];
      if(want.has(id)){const dec=applyScope(decide(L,qb,type,pol,drift,stars(e0,edges,pol.starQ,N.star,pol.starInit,sb)),type,pol),hit=dec.tickets.some(t=>t.k===L.result.k);
        const c=payClass(+L.result.pay,cuts);
        // exp：100円ずつ買ったときの払戻の見込み（買うための確率×締切のオッズの見込み）。実際の払戻より、運のばらつきがずっと小さい物差し
        out.set(id,{hit,profit:(hit?L.result.pay:0)-dec.stake,stake:dec.stake,agree:c==null?null:T.indexOf(type)===c,tk:dec.tickets.map(t=>t.k).join(' '),exp:dec.tickets.reduce((a,t)=>{const i=L.keys.indexOf(t.k);return a+100*real[i]*(d.lite.oc?d.lite.oc[i]*(d.lite.honest||1):t.odds*dmed)},0)})}
      pays.add(+d.lite.result.pay,d.field);
    }
    if(pick&&d.lite.rev)nao.add(pick.x,pick.said,pick.ix.reduce((a,i)=>a+d.lite.rev[i],0)/pick.ix.length);
    for(const x of ['h','o','fav','are','aim'])if(v[x]!=null)H[x].add(v[x],d.field);
    if(d.samples){addDrift(pools,d.votes,d.samples);learnHaba(haba,d,dmed)}
    if(e0!=null&&(!pol.buyTypes||pol.buyTypes.includes(type)))edges.push(e0);
  }
  return out;
}

// 採用の余裕（5.12.0）：判定は毎回同じ基準 alpha で行い、偶然の確率が free 以下（良くなっていそう）だった判定だけが余裕を使う。
// 使う量は alpha÷free（偶然の確率が free 以下になる確率で割る）。こうすると、間違った採用の回数の見込みは、使った余裕の合計を超えない
export const judgeCost=P=>P.alpha/P.free;
// 余裕の上限と、新しい結果での戻り
export const wealthMax=P=>P.cap*P.alpha/P.free;
// 採用できたときの戻り（6.7.3）：アルファ投資（Foster・Stine）と同じく、採用1件ごとに基準1回分（α）を戻す
export function rewardWealth(P){P.wealth=+Math.min(wealthMax(P),(P.wealth||0)+P.alpha).toFixed(6);return P}
export function refillWealth(P,settledCount){
  const max=wealthMax(P);
  if(P.wealth==null||P.seen==null){P.wealth=max;P.seen=settledCount;return P}
  if(settledCount>P.seen){P.wealth+=(settledCount-P.seen)*P.alpha/P.refill;P.seen=settledCount}
  P.wealth=+Math.min(max,P.wealth).toFixed(6);
  return P;
}
