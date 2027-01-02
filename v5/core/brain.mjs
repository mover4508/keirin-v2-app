// 予想の頭脳：記録をレース順に「予想→結果で学習」とたどり直して（再現）、今の状態を作る。
// 同じ記録からは必ず同じ状態になる。予想の時点より後の結果は、その予想に使わない。
import {context,runEngines,shiage,genKey,engines as ENGINES,Memory,defaults,remember,withDefaults,useMask,shapeFix,shapeLearn} from './engines.mjs';
import {canonical} from './sha256.mjs';
import {shirushi} from './shimau.mjs';
import {Meta} from './meta.mjs';
import {calProbs} from './money.mjs';
import {entropyRatio} from './combos.mjs';
import {MODE,classify,aimPick,aimScore,naoed,aimClass,decide,stars,starValues,policyDefaults,withPolicyDefaults,driftFactor,addDrift,payCuts,anaCut,payClass,outlookOf,Haba,SEED,gammaGrid,applyScope,ownAre,ownCuts,ownType,freeOf,houMode} from './policy.mjs';
import {Hou,erabu,liteH,chijimu,skipDecision} from './hou.mjs';
import {seisan,RIN} from './houshiki.mjs';

// 区分と配当の関係表（6.7.0）：区分ごとに、それまでの結果（払戻の3等分のどこか）の割合と払戻の中央を学ぶ。
// 予想のときは、そのレースより前の記録だけを使う（区分の割合・オッズ（1番人気の配当）・配当を1つの表でつなぐ）
import {vtFor,vtSettle,groupKey,newCal,calAdd} from './anaband.mjs';
import {Ranked,Hist,median} from './ranked.mjs';
import {Kau,closingShares} from './closing.mjs';
import {Mio,mioFeatures,tilted} from './miotoshi.mjs';
import {Naoshi} from './naoshi.mjs';
import {Taisen} from './taisen.mjs';
import {Minna} from './minna.mjs';
import {Nedan} from './nedan.mjs';
import {Genin} from './genin.mjs';
import {Shurui} from './shurui.mjs';
import {Mikiwame} from './mikiwame.mjs';
import {newKikime,newTaiki,kikimeFeatures,taisenOnly} from './kikime.mjs';
import {Harai} from './harai.mjs';
import {voteClass} from './extras.mjs';
const newRel=()=>({堅め:{n:0,c:[0,0,0],pays:new Ranked()},標準:{n:0,c:[0,0,0],pays:new Ranked()},荒れ:{n:0,c:[0,0,0],pays:new Ranked()}});
export function relOf(rel,type){const e=rel?.[type];if(!e?.n)return null;return {n:e.n,share:e.c.map(x=>x/e.n),payMed:Math.round(median(e.pays))}}
export function relTable(rel){const T=['堅め','標準','荒れ'],all=T.reduce((a,t)=>a+(rel?.[t]?.n||0),0);
  return T.map(t=>({type:t,n:rel?.[t]?.n||0,ratio:all?(rel[t].n||0)/all:0,...(relOf(rel,t)||{share:null,payMed:null})}))}
import {review,houReview} from './review.mjs';

// 区分の境目の初期値（Ver.4の記録87件の混戦度を、車立てごとに3等分して計算した値）。過去のレースが9件たまれば、その実データに切り替わる。
export {SEED};
export const timeOf=r=>Date.parse(r.close||r.result?.officialClose||r.at);
export const settled=r=>r.result?.kind==='normal';
// 天候：予想の時に取得した値。Ver.4から引き継いだレースは予想時の天候がないため、結果表の天候で代える（参考）。
export const weatherOf=r=>r.weather?.sky?r.weather:r.source==='v4'&&r.result?.observedWeather?{...r.result.observedWeather,source:'結果表'}:null;

// 予想から出した払戻の目安（6.44.0）：売上から手数料を引いた残り（競輪は75％）が、予想どおりに分けられたら何倍になるか。
//  本物のオッズ（mk）は、結果が出たあとの採点のためにとっておき、レースと組を選ぶところへは渡さない
export function ownOdds(ctx,q,pol){
  const rate=ctx.rate??.75,order=[...q.keys()].sort((a,b)=>q[b]-q[a]);ctx.mk=ctx.none?null:{odds:ctx.odds,pm:ctx.pm,rank:ctx.rank,cum:ctx.cum};
  ctx.odds=Array.from(q,p=>Math.max(1,Math.min(9998,rate/Math.max(p,1e-7))));ctx.pm=q;ctx.votes=null;ctx.rank=new Int32Array(q.length);ctx.cum=new Float64Array(q.length);let acc=0;order.forEach((i,r)=>{ctx.rank[i]=r+1;ctx.cum[i]=acc;acc+=q[i]});
  ctx.h=entropyRatio(q);ctx.fav=Math.round(100*Math.min(...ctx.odds));Object.assign(ctx,ownCuts(pol,rate),{dmed:1,gamma:1,free:true});
}
// 採点に使う、みんなの見方：買う時のオッズがあればそれ、無ければ締切後のオッズ
//  競輪のいまの予想（方式の判別）では、採点にも使わない（7.11.0、利用者の指示「オッズや市場の参照とこも除外」）
const marketOf=(ctx,r,rin=false)=>{if(rin)return null;if(!ctx.free)return ctx;if(ctx.mk)return ctx.mk;const pm=closingShares(r.result?.closing,ctx.keys)?.fuku;if(!pm)return null;const o=[...pm.keys()].sort((a,b)=>pm[b]-pm[a]),rank=new Int32Array(pm.length),cum=new Float64Array(pm.length);let acc=0;o.forEach((i,k)=>{rank[i]=k+1;cum[i]=acc;acc+=pm[i]});return {pm,rank,cum}};
function step(r,B){
  const ctx=context(r,weatherOf(r)),logs=runEngines(ctx,B.mem,B.cfg);
  // ①区分：1番人気の配当・混戦度・結果の荒れ具合の見込みを出し、決め方の変数（typeBasis）で選ぶ。記録が足りないうちは混戦度（初期値あり）
  const N=B.pol.minN||policyDefaults.minN,med=midDrift(B.pools,N.drift);
  const cuts=payCuts(B.kb.pays,ctx.field,B.pol.typeQ,N.pay),gamma=B.kb.best();
  ctx.cuts=cuts;ctx.ana=anaCut(B.kb.pays,ctx.field,B.pol.anaQ,N.pay);ctx.big=anaCut(B.kb.pays,ctx.field,B.pol.bigQ,N.pay);ctx.dmed=med;ctx.gamma=gamma;
  // 予想（市場なし）。区分は予想の材料に使わない
  const trace=B.meta.predict(logs,r,ctx.tagsBase),free=freeOf(B.pol),tq=shapeFix(ctx,trace.q,B.mem,B.cfg)||trace.q;
  // 材料の学び（6.48.0、kikime.mjs）：コメント・対戦の成績・ほかのサイトの見方で、予想を直す。使う強さは、結果で当てた分だけ
  const ZF=free?kikimeFeatures(r,ctx.combos,B.tai):null,ZT=ZF&&!r.sport&&houMode(B.pol)?taisenOnly(ZF):null,q0=ZT?B.taiki.mix(tq,ZT):tq,qa=ZF?B.kiki.mix(q0,ZF):q0,HM=houMode(B.pol),
  // 競輪（7.11.0）：①前のレースの外れた原因・当たった原因で、選手の見込みを直す（genin.mjs）②来たらいくらかを、本当の払戻だけから読む（nedan.mjs）。どちらも、オッズは使わない
    RK=HM&&!r.sport,q1=RK?B.genin.look(ctx,qa):qa,q=RK?B.shurui.look(ctx,q1):q1,w=RK?B.nedan.look(ctx,q):null;
  // 買う側の見込み（6.21.0、closing.mjs の Kau）：今の3連単（p3）・締切のオッズの見込み（oc）・来やすさ（qc）。区分・帯・見込み・選び方は、この値で決める。
  //  3連単が無いレースでは、予想と3連複を合わせた来やすさ（5.17.0）。どちらで買うかは変数 buyProb
  if(free){ownOdds(ctx,q,B.pol);if(!HM){ctx.yen=B.harai.yen(ctx,q);const w=B.minna.look(ctx,q);ctx.edge=w&&Float32Array.from(q,(p,i)=>p/Math.max(w[i],1e-9))}}
  const K=free?{qc:q,qc0:q,p3:null,oc:null,honest:1}:B.kau.look(r,ctx.keys,ctx.odds,q,ctx.pm),{qc0,p3}=K,
    // オッズが見落とした所の学び（6.39.0、miotoshi.mjs）で、来やすさを直す。使う強さは、結果で当てた分だけ
    MF=r.sport||HM?null:mioFeatures(r,ctx.combos,weatherOf(r)),qc=free?q:B.mio.mix(K.qc,MF),tilt=Float64Array.from(qc,(x,i)=>x/K.qc[i]),qb=B.pol.buyProb==='予想'?q:qc;ctx.p3=p3;ctx.oc=K.oc;ctx.honest=K.honest;ctx.tv=free?null:r.tan?.votes??null;
  // 方式と区分の判別（7.0.0、hou.mjs）：3連複の予想から、全部の方式の当たる確率・来たらいくらか・区分を出す
  const H=HM?B.hou.look(ctx,q,B.mem,cuts,w):null;
  // 見送りの見極め（7.8.0、競輪。mikiwame.mjs）：全部の情報で、当たる見込みを直せるかを見張る。直しが効くと分かったときだけ、見送りの線と比べる見込みを直す
  const miru=H?.nerai?B.miki.look(ctx,H,q,w):null;if(miru?.s)H.nerai.mi=miru.s;if(H?.nerai)H.nerai.hi=+B.miki.hi1.toFixed(4);
  const oP=H?H.kubun.P:free?[0,0,ownAre(q,B.pol)]:outlookOf({pm:ctx.pm,odds:ctx.odds,gamma,dmed:med,p3,qc,oc:K.oc},cuts,B.pol,B.haba,ctx.votes),o=oP&&!free?oP[1]+2*oP[2]:null;
  // 荒れの見込み（6.10.0）：結果が荒れ寄り（払戻がそれまでの上位3分の1）になる確率。同じ車立ての過去レースで並べて区分する
  const are=oP?oP[2]:null,{o:histO,fav:histF,are:histA}=B.hist;
  const clsH=classify(ctx.h,B.hist.h,ctx.field,B.seed,B.pol.typeQ,N.hist,B.pol.typeWin||0),tb=B.pol.typeBasis||'1番人気の配当';
  const drift=driftFactor(B.pools,ctx.votes,B.pol.gamiQ,N.drift),pick=free?null:aimPick(ctx,qb,B.pol,drift),aim=tb==='穴の狙いやすさ'&&pick?aimScore(pick,ctx,B.pol,B.nao):null;
  // 見込みの直し（6.40.0）：買い目ごとに出す見込みにも、同じ割合を掛ける
  ctx.nao=pick?naoed(pick,B.pol,B.nao)/pick.said:1;
  const own=free&&!H?ownType(are,histA,ctx.field,B.pol,N.hist):null;
  const cls=H?{type:H.kubun.type,bounds:H.kubun.cuts,basis:H.kubun.seed?'初めの値':'これまでの結果の払戻の3等分',by:'払戻の見込み',value:Math.max(...H.kubun.P)}:own?{...own,by:'荒れる見込み（予想だけ）',value:are}:aim!=null&&B.hist.aim.length>=N.hist?{...aimClass(aim,are,B.hist.aim,histA,ctx.field,B.pol,N.hist),by:'穴の狙いやすさ',value:aim}
    :(tb==='荒れの見込み'||tb==='穴の狙いやすさ')&&are!=null&&histA.length>=N.hist?{...classify(are,histA,ctx.field,null,B.pol.typeQ,N.hist,B.pol.typeWin||0),by:'荒れの見込み',value:are}
    :tb==='荒れ具合'&&o!=null&&histO.length>=N.hist?{...classify(o,histO,ctx.field,null,B.pol.typeQ,N.hist,B.pol.typeWin||0),by:'荒れ具合',value:o}
    :tb==='1番人気の配当'&&histF.length>=N.hist?{...classify(ctx.fav,histF,ctx.field,null,B.pol.typeQ,N.hist,B.pol.typeWin||0),by:'1番人気の配当',value:ctx.fav}
    :{...clsH,by:'混戦度',value:ctx.h};
  const tags={...ctx.tagsBase,type:cls.type};
  // 方式の判別で選ぶとき（7.0.0）：自信度★は、選んだ方式の点数（当たりやすさと戻りの見込み）を、これまでのレースと並べて決める
  if(H){const d=erabu(H,B.pol)||skipDecision(H,B.pol)||(settled(r)&&H.nerai?{h:RIN,tickets:[],P:0,E:0,G:0,score:0,goal:1,hantei:[]}:null);if(!d)throw Error('対象のねらいめがありません');const n=d.tickets.length,basis='当たりと戻り',sv={当たりと戻り:d.score,当たる確率:d.P,期待値:d.E/100,有利さ:d.E/100},star=stars(d.score,B.edges,B.pol.starQ,N.star,B.pol.starInit,basis);
    const decision={tickets:d.tickets,P:d.P,edge:d.E/100,skip:!!d.miokuri,expected:Math.round(d.E*n),stake:100*n,candidates:H.nerai?H.nerai.total:H.list.reduce((a,L)=>a+L.k.length,0),drift:1,mode:'方式',hou:d};
    return {ctx,logs,trace,tq,q0,qa,w,q,qc,qc0,MF,ZF,ZT,tilt,pick:null,cls,aim:null,tags,decision,star,edge0:d.E/100,sv,basis,o:null,oP,cuts,gamma:1,vt:null,H,miru}}
  // ②自信度は、まず指針どおり（1〜3点）に選んだときの有利さで決め、③その自信度に合わせて点数と買い目を決める
  const first=decide(ctx,qb,cls.type,B.pol,drift);
  const basis=B.pol.starBasis||'期待値',sv=starValues(first,{keys:ctx.keys,pm:ctx.pm,odds:ctx.odds,gamma:free?1:gamma,dmed:free?1:med,p3,qc,oc:ctx.oc,honest:ctx.honest}),star=stars(sv[basis],B.edges,B.pol.starQ,N.star,B.pol.starInit,basis);
  const decision=applyScope(decide(ctx,qb,cls.type,B.pol,drift,star),cls.type,B.pol);
  // 区分→人気帯の並行記録（検証用・6.8.0）：購入候補とは別に、区分ごとの人気帯から選んだ予想目と荒れ見込みを記録する（そのレースより前の結果だけ）
  let vt=null;try{vt=vtFor({keys:ctx.keys,odds:ctx.odds,pm:ctx.pm,gamma:free?1:gamma,dmed:free?1:med},qb,cls.type,groupKey(r.div,ctx.field),ctx.field,B.vt.hist,B.vt.cal)}catch(e){vt={state:'未判定',why:e.message}}
  return {ctx,logs,trace,tq,q,qc,qc0,MF,ZF,tilt,pick,cls,aim,tags,decision,star,edge0:first.edge,sv,basis,o,oP,cuts:free?ctx.cuts:cuts,gamma:free?1:gamma,vt};
}
const topOf=(ctx,q,n=10)=>[...q.keys()].sort((a,b)=>q[b]-q[a]).slice(0,n).map(i=>({k:ctx.keys[i],q:q[i],pm:ctx.pm[i],odds:ctx.odds[i]}));

// 人気薄の過大評価の補正（γ）：候補の範囲と、使い始める件数は変数（cfg.gamma）。いちばん当てはまる γ が範囲の端なら、端の外の値も試す案を学習のループが出す。
export class Kb{
  constructor(cfg){this.G=gammaGrid(cfg?.gamma);this.pays=new Hist();this.ll=this.G.map(()=>0);this.n=0;this.min=cfg?.gamma?.min??20}
  best(){if(this.n<this.min)return 1;let b=0;for(let i=1;i<this.ll.length;i++)if(this.ll[i]>this.ll[b])b=i;return this.G[b]}
  copy(){const c=Object.create(Kb.prototype);return Object.assign(c,this,{pays:this.pays.copy(),ll:[...this.ll]})}
}
// 締切までのオッズの下がりの、まん中（記録が min 件たまるまでは1＝下がらない）
export const midDrift=(pools,min)=>{const a=pools.get('all');return a&&a.length>=min?a.s[Math.floor(a.length/2)]:1};
export const sortRaces=races=>[...races].map(r=>({r,t:timeOf(r)})).sort((a,b)=>a.t-b.t||a.r.id.localeCompare(b.r.id)).map(x=>x.r);
// 学習の状態の初め（何も学んでいない）
//  start（6.52.0）：はじめの学び（tane.mjs）を植える働き。はじめて使う人だけが使う
export function newBrain({cfg=defaults,pol=policyDefaults,seed=SEED,start=null}={}){
  cfg=withDefaults(cfg);pol=withPolicyDefaults(pol);
  const B={mem:new Memory(),kau:new Kau(cfg.comb),mio:new Mio(),nao:new Naoshi(),harai:new Harai(),hou:new Hou(cfg.jun),kiki:newKikime(),taiki:newTaiki(),tai:new Taisen(),minna:new Minna(),nedan:new Nedan(),genin:new Genin(),shurui:new Shurui(),miki:new Mikiwame(),meta:new Meta(cfg.meta,useMask(cfg)),hist:{h:new Hist(),o:new Hist(),fav:new Hist(),are:new Hist(),aim:new Hist()},edges:new Ranked(),cfg,pol,seed,derived:new Map(),loss:[],pools:new Map(),haba:new Haba(),kb:new Kb(cfg),rel:newRel(),vt:{hist:new Hist(),keys:new Map(),cal:newCal()}};
  start?.(B);return B;
}
// 学習の状態の写し（6.18.0）：途中の状態を取っておき、後ろのレースだけを作り直すため。1レース分の答え（derived）は、できた後は変わらないので同じものを指す
export function copyBrain(B){
  const pools=new Map();for(const [k,v] of B.pools)pools.set(k,v.copy());
  const rel={};for(const [k,v] of Object.entries(B.rel))rel[k]={n:v.n,c:[...v.c],pays:v.pays.copy()};
  return {...B,mem:B.mem.copy(),kau:B.kau.copy(),mio:B.mio.copy(),nao:B.nao.copy(),harai:B.harai.copy(),hou:B.hou.copy(),kiki:B.kiki.copy(),taiki:B.taiki.copy(),tai:B.tai.copy(),minna:B.minna.copy(),nedan:B.nedan.copy(),genin:B.genin.copy(),shurui:B.shurui.copy(),miki:B.miki.copy(),meta:B.meta.copy(),hist:{h:B.hist.h.copy(),o:B.hist.o.copy(),fav:B.hist.fav.copy(),are:B.hist.are.copy(),aim:B.hist.aim.copy()},edges:B.edges.copy(),derived:new Map(B.derived),loss:B.loss.slice(),pools,haba:B.haba.copy(),kb:B.kb.copy(),rel,
    vt:{hist:B.vt.hist.copy(),keys:new Map(B.vt.keys),cal:{pts:B.vt.cal.pts.slice()}}};
}
// 1レース分：その時点までの学習で予想し、結果があれば学ぶ
export function learnOne(B,r,keep=true){
  let s;
  try{s=step(r,B)}catch(e){B.derived.set(r.id,{error:e.message});return}
  const {ctx,logs,trace,q,cls,tags,decision,star,edge0,sv,basis,o,oP,cuts}=s;
  const H=s.H,D0=decision.hou,d=H?{type:cls.type,bounds:cls.bounds,by:cls.by,value:cls.value,basisText:cls.basis,are:oP[2],oP,cuts,decision:{tickets:decision.tickets,P:D0.P,E:D0.E,G:D0.G,h:D0.h,stake:decision.stake},stars:star,field:ctx.field,tags,votes:null}:{type:cls.type,bounds:cls.bounds,by:cls.by,value:cls.value,basisText:cls.basis,rel:relOf(B.rel,cls.type),relAll:{堅め:relOf(B.rel,'堅め'),標準:relOf(B.rel,'標準'),荒れ:relOf(B.rel,'荒れ')},h:ctx.h,fav:ctx.fav,are:oP?oP[2]:null,o,oP,cuts,ana:ctx.ana,big:ctx.big,gamma:ctx.gamma,dmed:ctx.dmed,decision,stars:star,field:ctx.field,tags,votes:ctx.votes};
  if(settled(r)){
    const y=ctx.keys.indexOf(r.result.k);
    if(y>=0){
      if(H)d.review=houReview({ctx,q,f:r.frozen?.hou?r.frozen:r.frozen?null:{type:cls.type,tickets:decision.tickets,hantei:D0.hantei},result:r.result,fuku:H.fuku});else{const weights=B.meta.engineWeights(r,tags);
      const tickets=r.frozen?.tickets||decision.tickets;
      d.review=review({ctx,logs,weights,q,tickets,type:r.frozen?.type||cls.type,bands:r.frozen?.bands||B.pol.bands,result:r.result,seen:ctx.free?marketOf(ctx,r)?.rank||null:ctx.rank,pol:r.frozen?{bandBasis:r.frozen.bandBasis||'市場',bandBy:r.frozen.bandBy||'確率'}:B.pol})}
      {const p=seisan(r.result,decision.tickets);d.hit=p.hit;d.back=p.back;d.stake=decision.stake;if(!p.known)d.unknown=true}
      // オート（6.45.0）：オッズは取りに行かないので、みんなの見方は、来た組の払戻から逆に出す（払戻＝払い戻される割合÷売れた割合）
      const rin=!!H&&!r.sport,mk=marketOf(ctx,r,rin),pmY=mk?mk.pm[y]:r.sport&&+r.result.pay>=100?Math.min(1,100*ctx.rate/+r.result.pay):null;d.qY=q[y];d.pmY=pmY;d.rankY=mk?mk.rank[y]:null;if(ctx.free)d.cumM=mk?mk.cum[y]:null;
      const end=rin?null:closingShares(r.result.closing,ctx.keys)?.tan||null;
      B.loss.push({id:r.id,model:-Math.log(q[y]),market:pmY>0?-Math.log(pmY):null,
        // raw：材料の学び（kikime.mjs）を足す前の外れ具合。予想の作り方の案（lossSteps）には材料の学びが入らないので、比べるときはこちらを使う（6.51.0。6.48.0から、今の予想だけに材料が入り、比べ方が不公平だった）
        raw:-Math.log(Math.max(s.tq[y],1e-12)),...(H&&!r.sport?(e=>e==null?{}:{jun:e})((O=>O&&B.hou.hazure(H,O))(Hou.tadashi(r.result))):{}),beat:beatOf(s.tq,end,y)});shapeLearn(ctx,trace.q,B.mem,B.cfg,y);
      if(end&&s.MF&&!H)B.mio.learn(end,s.MF,y); // 方式を判別する版（オッズを使わない）では、この学びは使わない。学び直しを軽くするため、7.5.0でやめた
      d.rev=ctx.free?null:B.kau.back(r,ctx.keys,q);if(d.rev&&s.pick)B.nao.add(s.pick.x,s.pick.said,s.pick.ix.reduce((a,i)=>a+d.rev[i],0)/s.pick.ix.length);
      B.meta.update(trace,logs,y,pmY>0?pmY:1/ctx.keys.length);
      if(H?.nerai)B.miki.learn(ctx,s.miru,r.result);
      if(H)B.hou.learn(ctx,H,r.result,q);else if(ctx.free)B.harai.learn(ctx,y,+r.result.pay);
      if(s.ZT)B.taiki.learn(s.tq,s.ZT,y);if(s.ZF)B.kiki.learn(s.q0||s.tq,s.ZF,y);
      B.tai.learn(r,r.result.finish);
      if(rin){B.nedan.learn(ctx,r.result,B.hou.junWari(H));B.shurui.learn(ctx,y);const g=B.genin.learn(ctx,s.qa,y,r.result.finish);if(g)d.genin=g}
      if(ctx.free&&!H)B.minna.learn(ctx,mk?.pm);
      if(!ctx.free)B.kau.learn(r,ctx.keys,q,ctx.pm,ctx.p3,y);
      remember(B.mem,ctx,r.result.k,r.result.finish);
      // 区分の荒れ具合の学習：払戻の3等分の材料と、人気薄の過大評価の補正（γ ごとの当てはまり）
      B.kb.pays.add(+r.result.pay,ctx.field);B.kb.n++;
      // 関係表：この区分の結果（その時点の払戻の境目で分けた位置）と払戻を加える
      const pc=payClass(+r.result.pay,cuts);if(pc!=null){const e=B.rel[cls.type];e.n++;e.c[pc]++;e.pays.push(+r.result.pay)}
      B.kb.G.forEach((g,i)=>{let s=0;for(const p of ctx.pm)s+=p**g;B.kb.ll[i]+=g*Math.log(ctx.pm[y])-Math.log(s)});
    }
  }
  // 締切までのオッズの動き（的中組の 確定の払戻÷予想時のオッズ）。同着も含む。
  const wins=r.result?.kind==='normal'?[{k:r.result.k,pay:r.result.pay}]:r.result?.kind==='deadheat'?r.result.wins:[];
  d.samples=wins.map(w=>{const i=ctx.keys.indexOf(w.k);return i>=0&&(!ctx.free||ctx.mk)?w.pay/100/(ctx.mk?.odds||ctx.odds)[i]:null}).filter(x=>x!=null&&Number.isFinite(x));
  addDrift(B.pools,ctx.votes,d.samples);
  // 見込んだ払戻から、どれだけ動いたか（6.23.0。区分の見込みの幅）。3連単があれば、締切のオッズの見込みとの比も
  if(ctx.oc)d.gaps=wins.map(w=>{const i=ctx.keys.indexOf(w.k);return i>=0?w.pay/100/ctx.oc[i]:null}).filter(x=>x!=null&&Number.isFinite(x));
  learnHaba(B.haba,d,ctx.dmed);
  if(keep&&!H)d.top=topOf(ctx,q);
  // 買い方の検証用に、全組の予想と市場の値を残す（学習のループが同じ予想で買い方だけを比べる）
  //  7.0.0：方式の判別に使った表だけを残す（全部の組の値は残さない。頭数の多い競馬で、1レースおよそ55KB→5KB）
  if(settled(r))d.lite=H?{hou:liteH(H),C:ctx.keys.length,result:r.result,cuts}:{keys:ctx.keys,odds:ctx.odds,pm:ctx.pm,cum:ctx.cum,q,qc:s.qc,tilt:s.tilt,rev:d.rev||null,tv:ctx.tv,p3:ctx.p3?true:null,...(ctx.free?{free:true,yen:ctx.yen,edge:ctx.edge,cumM:d.cumM,h:ctx.h,rate:ctx.rate??.75}:{}),oc:ctx.oc,honest:ctx.honest,qc0:ctx.p3?s.qc0:undefined,result:r.result,cuts:ctx.cuts,ana:ctx.ana,big:ctx.big,dmed:ctx.dmed,gamma:ctx.gamma};
  // 並行記録：設定ごとの予想目と、結果の物差しの区分（そのときの物差しで決め、あとで分け直さない）
  if(!H)d.vt=s.vt;
  if(!H&&r.result?.kind==='normal'&&r.result.pay){const st=vtSettle(s.vt,r.result);if(st){d.vtRes=st;calAdd(B.vt.cal,s.vt.raw,st.are)}
    const key=groupKey(r.div,ctx.field);B.vt.hist.add(+r.result.pay,key,ctx.field);B.vt.keys.set(key,ctx.field)}
  d.edge0=edge0;d.sv=sv;
  B.hist.h.add(ctx.h,ctx.field);if(o!=null)B.hist.o.add(o,ctx.field);if(ctx.fav!=null)B.hist.fav.add(ctx.fav,ctx.field);if(oP)B.hist.are.add(oP[2],ctx.field);if(s.aim!=null)B.hist.aim.add(s.aim,ctx.field);
  if(!decision.tickets?.length&&H)d.decision=null;else if(!d.decision?.outOfScope)B.edges.push(sv[basis]); // ★は、買うレースどうしで比べる（6.26.0。前は、買わない堅いレースも混ぜて比べていた）
  B.derived.set(r.id,d);
}
export function replay(races,{keep=true,...o}={}){const B=newBrain(o);for(const r of sortRaces(races))learnOne(B,r,keep);return B}
// 締切までの動く幅を学ぶ。d：1レース分の答え（votes・samples・gaps）、dmed：その時に見込んだ下がり
export function learnHaba(haba,d,dmed){haba.add(voteClass(d.votes),d.samples?.map(x=>x/(dmed||1)));haba.add('3連単',d.gaps)}
// 見落としの点数（6.39.0）：締切後のオッズの来やすさ p に、予想 q を少し（BEAT）混ぜたとき、来た組をどれだけ当てられたか（小さいほど良い）。
//  結果を当てるだけなら、オッズをまねるのがいちばん良い。知りたいのは、オッズに無い力なので、予想の案はこの点数で比べる。オッズは採点だけに使い、予想の材料にはしない
const BEAT=.1;
export function beatOf(q,p,y){
  if(!p)return undefined;let m=-Infinity,z=0;const u=Array.from(p,(x,i)=>{const v=(1-BEAT)*Math.log(Math.max(x,1e-7))+BEAT*Math.log(Math.max(q[i],1e-7));if(v>m)m=v;return v});for(const v of u)z+=Math.exp(v-m);return -(u[y]-m-Math.log(z));
}
// 予想の案の確かめ用（6.18.0）：結果のあるレースを順にたどり、予想の外れ具合だけを計算する（区分・買い目・買う側の見込みは、予想の学習に使わないので省く）。
//  途中で何度も手を止められる形（ジェネレーター）にし、計算の間も、画面や自動取得が待たされないようにする
//  start：はじめの学びから始めた人では、案も同じ所から始めて比べる（6.52.0）。turn：途中で学び直していれば、案も同じ所で切り替える（6.56.0）
//  quit（6.57.0）：ここまでの外れ具合を見て、はっきり悪い案なら途中でやめる
//  tap（6.62.0）：1レースごとに、結果で学ぶ前の状態を渡す（くせ探し。kuse.mjs）
// 使い回し（7.6.0、競輪）：案を比べる計算のうち、ほとんどの案で同じ答えになるものを、2段に分けて覚えておく。答えは1けたも変わらない（test/tsukaimawashi.test.mjs）
//  ① 統計の模型の答え（sq）と、着順の読みの外れ具合（jun）：cfg.stat・cfg.jun とレースの並びだけで決まる。新しい方から2組まで
//  ② 36エンジンの、確信の強さを掛ける前の答え（gen）：genKey の値とレースの並びだけで決まる。使うエンジン・確信の強さ・まとめ方の案（全体の約7割）で使える。1組だけ（1レース約10KB。GEN_MAX レースを超えたら覚えない）
//  レースが増えたときは、覚えておいた終わりの状態から続ける。中身が変わったレースがあれば使わず、はじめから計算する
const ENGINE_IDS=ENGINES.map(e=>e.id),OBOE=[],GEN_MAX=6000;let GEN=null;
const sigL=r=>[r.id,shirushi(r,'riders'),r.groups,r.weather,r.scratched,r.result,r.result?.k,r.result?.finish],sameL=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]),tsuzuki=(E,sig)=>!!E&&E.sig.length<=sig.length&&E.sig.every((s,j)=>sameL(s,sig[j]));
// 36個の答えを、1つの並びにたたむ（小さな入れ物をたくさん持つと、メモリを食うため）
const tatamu=g=>{const n=g[0].length,f=new Float64Array(n*g.length);g.forEach((l,i)=>f.set(l,i*n));return f};
// 統計の模型を除いた、件数の記録の写し
const memCopy=m=>{const s=m.stats;m.stats=undefined;const c=m.copy();m.stats=s;return c};
export const wasureL=()=>{OBOE.length=0;GEN=null};
export function* lossSteps(races,cfg,every=4,start=null,turn=null,quit=null,tap=null){
  cfg=withDefaults(cfg);const S={cfg,mem:new Memory(),meta:new Meta(cfg.meta,useMask(cfg)),hou:MODE.hou?new Hou(cfg.jun):null,kb:{}};start?.(S);let {mem,meta}=S,done=!turn;const loss=[];let n=0;
  // もう並べてある置き場所（fune/zenbu.mjs の Hako）は、少しずつほどきながら進む（6.63.0。全部を一度にほどくと、メモリを使いすぎるため）
  const kei=!races.sorted&&!cfg.sport&&MODE.hou&&!turn&&!tap,L0=races.sorted?races:sortRaces(races).filter(settled),sig=kei?L0.map(sigL):null,keyE=kei?canonical([cfg.stat,cfg.jun]):'',keyG=kei&&!(cfg.shapeK>0)&&L0.length<=GEN_MAX?canonical(genKey(cfg)):null;
  let E=kei?OBOE.find(x=>x.key===keyE&&x.start===start&&tsuzuki(x,sig))||null:null,G=E&&keyG&&GEN?.key===keyG&&GEN.start===start&&GEN.sig.length<=E.sig.length&&tsuzuki(GEN,sig)?GEN:null;
  const K=kei?{key:keyE,start,sig,sq:[],jun:[],end:null}:null,N=keyG?{key:keyG,start,sig,gen:[],end:null}:null;let at=-1;
  if(E)mem.stats=undefined;
  for(const r of L0){
    if(!settled(r))continue;if(!done&&r.date>turn.until){turn.go(S);({mem,meta}=S);done=true}
    at++;const hit=!!E&&at<E.sig.length,hitG=!!G&&at<G.sig.length;
    if(G&&at===G.sig.length){mem=memCopy(G.end)}
    if(E&&at===E.sig.length){mem.stats=E.end.stats?.map(x=>x.copy());S.hou=E.end.hou.copy()}
    let ctx,logs,gen=null;if(K){K.sq.push(null);K.jun.push(null)}N?.gen.push(null);
    try{ctx=context(r,weatherOf(r));if(hitG){if(!G.gen[at])continue;gen=G.gen[at];logs=shiage(gen,cfg,ENGINE_IDS)}else{if(hit&&E.sq[at])ctx.sq=[...E.sq[at]];gen=N?[]:null;logs=runEngines(ctx,mem,cfg,gen)}}catch{continue}
    const y=ctx.keys.indexOf(r.result.k);if(y<0)continue;
    const t=meta.predict(logs,r,ctx.tagsBase),q=shapeFix(ctx,t.q,mem,cfg)||t.q,jun=hit?E.jun[at]:S.hou&&!r.sport?S.hou.tameshi(ctx,mem,r.result):null;if(K){K.sq[at]=hit?E.sq[at]:ctx.sq?[...ctx.sq]:null;K.jun[at]=jun}if(N)N.gen[at]=hitG?gen:tatamu(gen);
    shapeLearn(ctx,t.q,mem,cfg,y);loss.push({id:r.id,...(jun==null?{}:{jun}),model:-Math.log(q[y]),raw:-Math.log(Math.max(q[y],1e-12)),market:-Math.log(ctx.pm[y]),beat:beatOf(q,closingShares(r.result.closing,ctx.keys)?.tan||null,y)});
    tap?.(ctx,mem,r);meta.update(t,logs,y,ctx.pm[y]);if(!hitG)remember(mem,ctx,r.result.k,r.result.finish);
    if(++n%every===0)yield n;if(quit&&n%200===0&&quit(loss))return loss;
  }
  // 終わりの状態といっしょに覚える（途中でやめたときは、覚えない）
  if(K&&at>=0){const all=at+1;K.end=E?.sig.length===all?E.end:{stats:mem.stats?.map(x=>x.copy()),hou:S.hou.copy()};const j=OBOE.findIndex(x=>x.key===keyE&&x.start===start);if(j>=0)OBOE.splice(j,1);OBOE.unshift(K);OBOE.length=Math.min(OBOE.length,2);
    // ②は、今の値（はじめて比べた値）の1組だけ。たまにしか使わない値で、上書きしない
    if(N&&(!GEN||GEN.key===keyG||GEN.start!==start||!tsuzuki(GEN,sig))){N.end=G?.sig.length===all?G.end:memCopy(mem);GEN=N}}
  return loss;
}
export const lossOf=(races,cfg)=>{const g=lossSteps(races,cfg,Infinity);let x;while(!(x=g.next()).done);return x.value};
// 買う側の案の確かめ用（6.21.0）：予想は同じものを使い、締切のオッズと来やすさの見込みだけを、案の変数（cfg.comb）で初めから学び直す。
//  races：結果のあるレース（番号→レース）。返す値は derived と同じ形で、policyOutcome にそのまま渡せる
export function* kauSteps(derived,races,comb,every=25){
  const K=new Kau(comb),out=new Map();let n=0;
  for(const [id,d] of derived){const L=d?.lite,r=L&&races.get(id);if(!r){out.set(id,d);continue}
    const a=K.look(r,L.keys,L.odds,L.q,L.pm);out.set(id,{...d,lite:{...L,qc:tilted(a.qc,L.tilt),qc0:a.p3?a.qc0:undefined,oc:a.oc,honest:a.honest,p3:a.p3?true:null}});
    const y=L.keys.indexOf(r.result.k);if(y>=0)K.learn(r,L.keys,L.q,L.pm,a.p3,y);
    if(++n%every===0)yield n}
  return out;
}
// 新しいレースの予想（学習はしない）。返す値はそのまま「予想時の記録（凍結）」になる。
// 予想（組ごとの来る見込み）だけを出す。自己点検で、材料を抜いたときと比べるため（6.51.0）
export const forecast=(B,race)=>step(race,B).q;
export const look=(B,race)=>{const {ctx,q,H,decision,miru}=step(race,B);return {ctx,q,H,decision,miru}};
export function predict(B,race){
  const {ctx,logs,q,qc,cls,tags,decision,star,oP,sv,basis,vt,H}=step(race,B);
  const weights=B.meta.engineWeights(race,tags);
  const lead=[...weights.keys()].sort((a,b)=>weights[b]-weights[a]).slice(0,5).map(i=>({id:i+1,w:weights[i]}));
  // 方式と区分の判別の記録（7.0.0）：区分（それぞれの見込み）・方式（ほかの方式と比べた表）・組・当たる見込み・当たったときの目安・戻りの見込み
  if(H){const d=decision.hou;return chijimu({hou:d.h,nerai:d.nerai,pointStudy:d.pointStudy,miokuri:d.miokuri,yomi:d.yomi,type:cls.type,kubun:H.kubun,hantei:d.hantei,goal:d.goal,tickets:d.tickets,P:d.P,G:d.G,E:d.E,stars:star,starValue:d.score,cap:H.nerai?Math.max(1,d.tickets.length):Math.max(1,Math.round(B.pol.ptsCap)),top:topOf(ctx,q,5),lead,learned:B.meta.n})}
  // 見込み（来やすさ×締切のオッズの見込み×見込みの甘さ。100円あたり）を買い目ごとに付ける。来やすさは、3連単があれば予想・3連複・3連単を合わせた確率、無ければ補正した市場の確率。
  //  oc：締切のオッズの見込み、cheap：3連単と比べた今の割安さ
  const pc=ctx.free?q:ctx.p3?qc:calProbs(ctx.pm,ctx.gamma||1),dm=ctx.dmed||1;
  for(const t of decision.tickets){const i=ctx.keys.indexOf(t.k),oc=ctx.oc?ctx.oc[i]:ctx.odds[i]*dm;t.pc=pc[i];if(ctx.free)continue;t.ev=pc[i]*oc*(ctx.honest||1)*(ctx.p3?ctx.nao:1);if(ctx.p3){t.cheap=ctx.p3[i]/ctx.pm[i]-1;t.oc=Math.round(10*oc)/10}}
  const evRace=ctx.free?null:decision.tickets.reduce((a,t)=>a+t.ev,0)/Math.max(1,decision.tickets.length);
  return {...(ctx.free?{noOdds:true}:{}),ev:evRace,nao:ctx.p3?ctx.nao:1,pAny:decision.tickets.reduce((a,t)=>a+t.pc,0),gamma:ctx.gamma,dmed:dm,type:cls.type,bounds:cls.bounds,basis:cls.basis,h:ctx.h,fav:ctx.fav,cuts:ctx.cuts,ana:ctx.ana,big:ctx.big,rel:relOf(B.rel,cls.type),by:cls.by,value:cls.value,are:oP?oP[2]:null,bands:B.pol.bands,tau:B.pol.tau,bandBasis:B.pol.bandBasis,bandBy:B.pol.bandBy,votes:ctx.votes,tags,
    tickets:decision.tickets,band:decision.band??null,mode:decision.mode||null,rank:decision.rank,add:decision.add||null,...(ctx.free?{cut:decision.cut||0,...(B.pol.pickUma&&decision.uma!=null?{uma:Math.round(decision.uma)}:{}),...(B.pol.pickMin>0?{kijun:Math.round(B.pol.pickMin)}:{}),...(B.pol.addBack>0?{addBack:B.pol.addBack}:{})}:{}),tan:!!ctx.p3,outOfScope:!!decision.outOfScope,P:decision.P,edge:decision.edge,buyProb:B.pol.buyProb||'組み合わせ',stars:star,starBasis:basis,starValue:sv[basis],expected:decision.expected,stake:decision.stake,
    outlook:oP,vt,candidates:decision.candidates,drift:decision.drift,pts:[B.pol.ptsMin?.[star-1]??1,Math.max(B.pol.ptsMin?.[star-1]??1,B.pol.ptsMax?.[star-1]??3)],top:topOf(ctx,q),lead,levels:B.meta.levels.length+1,learned:B.meta.n};
}
