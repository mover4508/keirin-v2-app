// 探索ループ（回数の上限なし）：①改善②改良③実装④自己分析⑤再実装⑥メタループ を1周ずつ回す。
// 1) 選別：変数を少し変えた案を、これまでの全レースで（予想時点の情報だけで）試す。ここでは採用しない。
// 2) 検証：選別で良かった案だけを「検証中」に加え、その後に結果が出たレースだけで、今の方式と比べる（後から選んだ有利を消す）。
// 3) 採用：検証で、何回試しても誤採用が全体で5%を超えない基準を下回ったときだけ、自動で切り替える。
import {replay,settled} from './brain.mjs';
import {decide,driftFactor,addDrift,stars,starValues,STAR_BASES,classify,payCuts,payClass,policyDefaults,SEED,PTS_MIN,applyScope} from './policy.mjs';
import {engines,withDefaults} from './engines.mjs';
import {grid} from './meta.mjs';
import {pairedLess,signTest,alphaFor,pText,binomUpper} from './stats.mjs';

export function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
const pick=(r,a)=>a[Math.floor(r()*a.length)];
const r2=x=>Math.round(x*1000)/1000;

export const SCOPES=['全体','車立','グレード','種別','日目']; // 5.14.0：区分・票数（オッズ・票数から決まる）は予想の分け方に使わない
// 予想の案の種類。どれを選ぶかの重み（初めの値）は前の版の選び方とほぼ同じで、選別を通った割合で探索ループが直す（mv.kindW）。
export const MODEL_KINDS=Object.freeze({use:.10,sharpen:.11,stat:.09,scope:.04,gamma:.07,meta:.16,beta:.26,smooth:.08,lineBonus:.04,k:.05});
// エンジンの中の数（cfg.k）のうち、整数のもの
const K_INT=new Set(['consTop36','selfBands']);
const K_ENGINE={top3Floor10:10,lineSize13:13,solo14:14,notNige14:14,jiriki16:16,prior16:16,prior17:17,consTop36:36,consPow36:36,selfBands:[1,2,3,5]};
// 固定は「1点100円」と「見送りなし」。ここで動かす数には、値として意味がある範囲（正の数・割合は0〜1・整数は1以上）のほかに、上限・下限を置かない
export function proposeModel(cfg,r,step=1,mv={}){
  const next=withDefaults(cfg),base=mv.model??1.3,f=(r()<.5?base:1/base)**step,what=r(),W=mv.kindW||{};
  const ks=Object.keys(MODEL_KINDS),w=ks.map(k=>MODEL_KINDS[k]*(W[k]??1)),tot=w.reduce((a,b)=>a+b,0);
  let x=r()*tot,kind=ks.at(-1);for(const [i,k] of ks.entries()){if(x<w[i]){kind=k;break}x-=w[i]}
  const out=o=>o&&{...o,kind};
  // 予想に使うエンジン（6.0.0）：36のうち1つを「使い始める」か「やめる」（①必要なもの②増やすべきもの⑤削除すべきもの）
  if(kind==='use'){const e=engines[Math.floor(r()*engines.length)],on=next.use.includes(e.id);
    if(!on){next.use=[...next.use,e.id].sort((a,b)=>a-b);return out({value:next,change:'「'+e.name+'」を予想に使い始める'})}
    if(next.use.length>1){next.use=next.use.filter(x=>x!==e.id);return out({value:next,change:'「'+e.name+'」を予想に使うのをやめる'})}
    return proposeModel(cfg,r,step,mv)}
  // 予想に使うエンジンそれぞれの確信の強さ（出した確率を何乗するか）
  if(kind==='sharpen'){const ids=next.use,id=ids[Math.floor(r()*ids.length)],old=next.sharpen[id]??1,v=r2(old*f);if(!(v>0))return proposeModel(cfg,r,step,mv);next.sharpen={...next.sharpen,[id]:v};
    return out({value:next,change:'「'+engines[id-1].name+'」の確信の強さ '+old+'→'+v,scaled:true})}
  // 統計の模型（5.16.0）：事前の強さ・2段目の強さ・着順をどこまで使うか
  if(kind==='stat'){const S={...next.stat},k=r();
    if(k>=.72&&k<.86){const C={...next.comb},old=C.lam,v=r2(old*(f>1?2:.5));C.lam=v;next.comb=C;return out({value:next,change:'買うための確率（予想と市場の組み合わせ）の事前の強さ '+old+'→'+v})}
    if(k<.5){const i=Math.floor(r()*S.lams.length),old=S.lams[i],v=r2(old*f);S.lams=S.lams.map((x,j)=>j===i?v:x);next.stat=S;return out({value:next,change:'統計の模型の事前の強さ（'+['ゆるめ','ふつう','かため'][i]+'） '+old+'→'+v,scaled:true})}
    if(k<.7){const old=S.lam2,v=r2(old*(f>1?2:.5));S.lam2=v;next.stat=S;return out({value:next,change:'統計の模型の2段目（ラインの結びつき）の事前の強さ '+old+'→'+v})}
    if(k<.85){const old=S.lamT,v=r2(old*(f>1?2:.5));S.lamT=v;next.stat=S;return out({value:next,change:'統計の模型の確率の鋭さの事前の強さ '+old+'→'+v})}
    const old=S.depth,v=old>=9?3:99;S.depth=v;next.stat=S;return out({value:next,change:'統計の模型が使う着順 '+(old>=9?'全部':'上位'+old+'着')+'→'+(v>=9?'全部':'上位'+v+'着')})}
  // メタループの学習者の分け方（全体・車立・グレード・種別・日目）：1つ外す／戻す
  if(kind==='scope'){const m={...grid,...next.meta},cur=[...m.scope],off=SCOPES.filter(x=>!cur.includes(x));
    if(off.length&&(r()<.5||cur.length<=1)){const k=off[Math.floor(r()*off.length)];next.meta.scope=[...cur,k];return out({value:next,change:'学習者の分け方に「'+k+'」を戻す'})}
    if(cur.length>1){const k=cur[Math.floor(r()*cur.length)];next.meta.scope=cur.filter(x=>x!==k);return out({value:next,change:'学習者の分け方から「'+k+'」を外す'})}
    return proposeModel(cfg,r,step,mv)}
  // 人気薄の過大評価の補正 γ：候補の範囲（端を外へ／内へ）と、使い始める件数
  if(kind==='gamma'){const g={...next.gamma},k=r();
    if(k<.4){const old=g.hi,v=r2(Math.max(g.lo*1.001,old*f));g.hi=v;next.gamma=g;return out({value:next,change:'人気薄の補正 γ の候補の上の端 '+old+'→'+v,scaled:true})}
    if(k<.8){const old=g.lo,v=r2(Math.min(g.hi/1.001,old*f));if(!(v>0))return proposeModel(cfg,r,step,mv);g.lo=v;next.gamma=g;return out({value:next,change:'人気薄の補正 γ の候補の下の端 '+old+'→'+v,scaled:true})}
    const old=g.min,v=Math.max(1,Math.round(old*(f>1?2:.5)));if(v===old)return proposeModel(cfg,r,step,mv);g.min=v;next.gamma=g;return out({value:next,change:'人気薄の補正を使い始める件数 '+old+'R→'+v+'R'})}
  // メタループそのものの変数（初めの重み・戻り・確信の強さ・直す速さ）も試す（すべての変数化）
  if(kind==='meta'){
    const m={...grid,...next.meta},k=r(),E=engines.length;
    if(k<.03){const old=m.levelEvery??10,v=Math.max(1,Math.round(old*(f>1?2:.5)));if(v!==old){next.meta.levelEvery=v;return out({value:next,change:'メタループの段を増やす間隔 '+old+'R→'+v+'R'})}}
    if(k<.08){const old=[...m.mix],v=f>1?[...old,r2(Math.max(...old)*3)]:old.length>2?old.slice(0,-1):[r2(Math.min(...old)/3),...old];next.meta.mix=v;return out({value:next,change:'まとめ役の直す速さの候補 '+old.join('/')+'→'+v.join('/')})}
    // 確率の下限：1つのエンジンの重みの下限なので、均等（1/エンジン数）より小さい正の数
    if(k<.14){const old=m.floor,v=Math.round(Math.min(.999/E,old*(f>1?2:.5))*1e9)/1e9;if(v===old||!(v>0))return proposeModel(cfg,r,step,mv);next.meta.floor=v;return out({value:next,change:'確率の下限 '+old+'→'+v})}
    // 戻す割合：割合なので0〜1
    if(k<.5){const old=m.share,v=Math.round((f>1?1-(1-old)/2:old/2)*1e6)/1e6;next.meta.share=v;return out({value:next,change:'信じなくなった学習者へ戻す割合 '+old+'→'+v})}
    if(k<.8){const old=[...m.sharp],v=f>1?[...old,r2(Math.max(...old)*1.25)]:old.length>2?old.slice(0,-1):[...old,r2(Math.min(...old)*.8)];next.meta.sharp=v;return out({value:next,change:'確信の強さの候補 '+old.join('/')+'→'+v.join('/')})}
    const old=[...m.eta],v=f>1?[...old,r2(Math.max(...old)*2)]:[r2(Math.min(...old)/2),...old];next.meta.eta=v;return out({value:next,change:'直す速さの候補 '+old.join('/')+'→'+v.join('/')});
  }
  // エンジンの中の数（6.3.0）：予想に使っているエンジンのものだけを試す
  if(kind==='k'){
    const keys=Object.keys(next.k).filter(k=>{const e=K_ENGINE[k];return e==null||[].concat(e).some(id=>next.use.includes(id))}),key=pick(r,keys),old=next.k[key];
    let v;
    if(K_INT.has(key)){v=Math.max(1,old+(f>1?1:-1)*Math.max(1,Math.round(step)));if(v===old)return proposeModel(cfg,r,step,mv)}
    else if(key==='floor'){v=Math.round((f>1?Math.min((1+old)/2,old*f):old*f)*1e9)/1e9;if(!(v>0&&v<1))return proposeModel(cfg,r,step,mv)}
    else if(key==='capTop3'){v=Math.round((f>1?1-(1-old)/f:old*f)*1e6)/1e6;if(!(v>0&&v<1))return proposeModel(cfg,r,step,mv)}
    else{v=r2(old*f);if(!(v>0))return proposeModel(cfg,r,step,mv)}
    next.k={...next.k,[key]:v};
    return out({value:next,change:'エンジンの中の数「'+K_NAMES[key]+'」 '+old+'→'+v,scaled:!K_INT.has(key)});
  }
  if(kind==='beta'&&Object.keys(next.beta).some(k=>next.use.includes(+k))){const id=pick(r,Object.keys(next.beta).filter(k=>next.use.includes(+k)));const old=next.beta[id];next.beta[id]=r2(old*f);
    return out({value:next,change:'「'+engines[id-1].name+'」の効き '+old+'→'+next.beta[id],scaled:old>0})}
  if(kind==='smooth'||kind==='beta'){const old=next.smooth,v=r2(old*(f>1?2:.5));if(!(v>0))return proposeModel(cfg,r,step,mv);next.smooth=v;return out({value:next,change:'学習データの控えめさ '+old+'→'+next.smooth})}
  const old=next.lineBonus;next.lineBonus=r2(old*f);return out({value:next,change:'同じラインの上乗せ '+old+'→'+next.lineBonus,scaled:old>0});
}
const K_NAMES={floor:'全組に残す確率',capTop3:'学習の3着内の確率の上限',top3Floor10:'3連対率0の選手に残す確率',lineSize13:'ラインの人数の上乗せ',solo14:'単騎の差し引き',notNige14:'先頭が自力でないときの差し引き',
  jiriki16:'自力の度合いの効き',prior16:'自力の度合いの事前の件数',prior17:'位置取りの事前の件数',consTop36:'合意を数える上位の組の数',consPow36:'合意の強め方',selfBands:'自己較正の帯の数'};
// 買い方の案。どの変数を試すかは、評価（PDCAのC）で差の大きかった原因ほど多く選ぶ（focus：原因ごとの重み）。
// step：動かす幅の倍率（探索ループが、選別を通る割合で自分で直す＝5回に1回の決まり）。固定は「1点100円」だけ。
// scaled：その案の大きさが step で決まったか（切り替えの案・決まった倍率の案・端で止まった案は false）。幅を直すときは scaled の案だけを数える（5.14.0）。
// 区分の決め方の候補（6.7.0で「1番人気の配当」を加えた）
// 6.15.0：買う帯は区分通り（利用者の運用）なので、帯を問わない「来やすい順」は外す
export const PICK_MODES=['帯で来やすい順','帯'];
export const TYPE_BASES=['荒れの見込み','1番人気の配当','混戦度','荒れ具合'];
// 6.15.0：区分ごとに買う帯（buyBand）と、来やすい順だけで効く取りガミ防止のしかた（gpick）は外す（買う帯は区分通り＝利用者の運用）
export const POLICY_KINDS=['pick','basis','gami','bands','tau','pts','rank','type','bandBy','cap','typeQ','starQ','minN','star','buy','win'];
const edgeMove=(arr,i,d)=>{const v=[...arr];v[i]=r2(v[i]+d);return v.every((x,k)=>x>0&&x<1&&(k===0||x>v[k-1]))?v:null};
export function proposePolicy(pol,r,focus={},step=1,mv={}){
  const E=mv.edge??.05,TF=mv.tau??1.1,GF=mv.gami??2;
  const next={bandBasis:'市場',...structuredClone(pol)},D=pol=>({...pol});
  // 払戻の帯のときは、確率の帯の変数（帯の境目・3等分する確率）は効かないので試さない
  const off=new Set(next.bandBy==='払戻'?['basis','bands']:[]);
  const w=POLICY_KINDS.map(k=>off.has(k)?0:Math.max(.01,focus[k]??1)),tot=w.reduce((a,b)=>a+b,0);
  let x=r()*tot,kind=POLICY_KINDS.at(-1);for(const [i,k] of POLICY_KINDS.entries()){if(x<w[i]){kind=k;break}x-=w[i]}
  const sign=r()<.5?-1:1,again=()=>proposePolicy(pol,r,focus,step,mv);
  if(kind==='basis'){const old=next.bandBasis;next.bandBasis=old==='市場'?'予想':'市場';return {value:next,change:'帯を3等分する確率 「'+old+'」→「'+next.bandBasis+'」'}}
  if(kind==='gami'){const old=next.gamiQ??.05,raw=old*GF**(sign*step),v=r2(Math.min(.99,Math.max(.001,raw)));if(v===old)return again();next.gamiQ=v;return {value:next,change:'取りガミ防止で見込むオッズの下がり幅（下から） '+old+'→'+v,scaled:raw>=.001&&raw<=.99}}
  if(kind==='bands'){const i=r()<.5?0:1,v=edgeMove(next.bands,i,sign*E*step);if(!v)return again();const old=next.bands[i];next.bands=v;
    return {value:next,change:(i?'標準と荒れ':'堅めと標準')+'の帯の境目 '+r2(old)+'→'+v[i],scaled:true}}
  if(kind==='bandBy'){const old=next.bandBy||'確率';next.bandBy=old==='確率'?'払戻':'確率';return {value:next,change:'買う帯の決め方 「'+old+'」→「'+next.bandBy+'」'}}
  // 取りガミ防止のしかた（6.8.3）：減らす⇔最大
  if(kind==='gpick'){const old=next.gamiPick||'減らす';next.gamiPick=old==='減らす'?'最大':'減らす';return {value:next,change:'取りガミ防止のしかた 「'+old+'」→「'+next.gamiPick+'」'}}
  // 買い目の選び方（6.8.2）：来やすい順⇔帯
  // 6.13.0：帯で来やすい順も加えた3つの間で動かす
  if(kind==='pick'){const old=next.pickMode||'来やすい順',opts=PICK_MODES.filter(x=>x!==old);next.pickMode=opts[Math.floor(r()*opts.length)];return {value:next,change:'買い目の選び方 「'+old+'」→「'+next.pickMode+'」'}}
  if(kind==='type'){const old=next.typeBasis||'1番人気の配当',opts=TYPE_BASES.filter(x=>x!==old);next.typeBasis=opts[Math.floor(r()*opts.length)];return {value:next,change:'①区分の決め方 「'+old+'」→「'+next.typeBasis+'」'}}
  // 区分ごとに買う帯（6.5.0）：区分の帯を、ほかの帯に替える（見送りなし＝利用者の決まり）
  // 6.6.0：2つの区分を同時に変える案も出す（1つずつでは、組み合わせで初めて良くなる買い方に届かないため）
  // 6.8.1：買う区分（荒れ専門なら荒れだけ）の帯だけを動かす。買わない区分の帯を変えても結果は同じで、案が無駄になるため
  if(kind==='buyBand'){const T=['堅め','標準','荒れ'],B={堅め:'堅め',標準:'標準',荒れ:'荒れ',...(next.buyBand||{})},own=(next.buyTypes?.length?next.buyTypes:T).filter(t=>T.includes(t)),two=own.length>1&&r()<.3;
    const tys=two?own.filter((_,i)=>i!==Math.floor(r()*own.length)).slice(0,2):[own[Math.floor(r()*own.length)]],parts=[];next.buyBand={...B};
    for(const ty of tys){const old=B[ty],opts=T.filter(x=>x!==old),v=opts[Math.floor(r()*opts.length)];next.buyBand[ty]=v;parts.push('「'+ty+'」の区分で買う帯 「'+old+'」→「'+v+'」')}
    return {value:next,change:parts.join('・')}}
  if(kind==='buy'){const old=next.buyProb||'組み合わせ';next.buyProb=old==='組み合わせ'?'予想':'組み合わせ';return {value:next,change:'買うための確率 「'+old+'」→「'+next.buyProb+'」'}}
  if(kind==='star'){const old=next.starBasis||'期待値',opts=STAR_BASES.filter(x=>x!==old);next.starBasis=opts[Math.floor(r()*opts.length)];return {value:next,change:'②自信度★の元 「'+old+'」→「'+next.starBasis+'」'}}
  if(kind==='rank'){const old=next.rankBasis||'割安',opts=['割安','予想','市場','補正','期待値'].filter(x=>x!==old);next.rankBasis=opts[Math.floor(r()*opts.length)];return {value:next,change:'帯の中の並べ方 「'+old+'」→「'+next.rankBasis+'」'}}
  // 6.14.0 区分の境目を決める履歴の長さ（直近のR数。0＝全部）。0→60R から始め、±(段の大きさ×30R)。天井なし
  if(kind==='win'){const old=next.typeWin||0,d=Math.max(30,Math.round(30*step)),v=old===0?(sign>0?60:0):Math.max(0,old+sign*d);if(v===old)return again();next.typeWin=v;
    const t=v=>v?'直近'+v+'R':'全部';return {value:next,change:'区分の境目を決める履歴 '+t(old)+'→'+t(v)}}
  // 点数の上限：初めの値3点（指針Ver.6）。天井なし（1点以上）
  if(kind==='cap'){const old=next.ptsCap??3,d=sign*Math.max(1,Math.round(step)),v=Math.max(1,old+d);if(v===old)return again();next.ptsCap=v;
    next.ptsMin=(next.ptsMin||[1,1,1,1,1]).map(x=>Math.min(v,x));next.ptsMax=(next.ptsMax||[3,3,3,3,3]).map(x=>Math.min(v,x));
    return {value:next,change:'1レースの点数の上限 '+old+'点→'+v+'点',scaled:Math.round(step)>=1&&v===old+d}}
  // ①区分の割合（6.7.0）：区分・結果（払戻）・買う帯で共通の1つの割合を動かす
  if(kind==='typeQ'||kind==='payQ'){const i=r()<.5?0:1,arr=next.typeQ||[1/3,2/3],v=edgeMove(arr,i,sign*E*step);if(!v)return again();next.typeQ=v;next.payQ=[...v];
    return {value:next,change:'①区分の割合（区分・結果・買う帯で共通）'+(i?' 標準｜荒れ ':' 堅め｜標準 ')+r2(arr[i])+'→'+v[i],scaled:true}}
  if(kind==='starQ'){const arr=next.starQ||[.2,.4,.6,.8],i=Math.floor(r()*arr.length),v=edgeMove(arr,i,sign*E*step);if(!v)return again();next.starQ=v;
    return {value:next,change:'自信度★'+(i+1)+'と★'+(i+2)+'の境目（割合） '+r2(arr[i])+'→'+v[i],scaled:true}}
  if(kind==='minN'){const N={...(next.minN||{hist:9,pay:15,drift:10,star:10})},ks=Object.keys(N),k=ks[Math.floor(r()*ks.length)],old=N[k],raw=old*2**(sign*Math.max(.5,step)*.5),v=Math.max(1,Math.round(raw));
    if(v===old)return again();N[k]=v;next.minN=N;const nm={hist:'区分',pay:'払戻の境目',drift:'オッズの下がり',star:'自信度'}[k];
    return {value:next,change:nm+'を記録の割合で決め始める件数 '+old+'R→'+v+'R',scaled:step>=.5&&raw>=1}}
  if(kind==='pts'){
    const cap=next.ptsCap??3,lo=[...(next.ptsMin||[1,1,1,1,1])],hi=[...(next.ptsMax||[cap,cap,cap,cap,cap])],s=Math.floor(r()*lo.length);
    const was=lo[s]+'〜'+hi[s]+'点';
    // 下限は1点（見送りなし）まで、上限は点数の上限まで
    if(sign>0){if(hi[s]<cap)hi[s]++;else if(lo[s]<hi[s])lo[s]++;else return again()}
    else{if(lo[s]>PTS_MIN)lo[s]--;else if(hi[s]>lo[s])hi[s]--;else return again()}
    next.ptsMin=lo;next.ptsMax=hi;
    return {value:next,change:'自信度★'+(s+1)+'の点数 '+was+'→'+lo[s]+'〜'+hi[s]+'点'};
  }
  const old=next.tau,raw=old*TF**(sign*step);next.tau=r2(Math.max(.01,raw));if(next.tau===old)return again();
  return {value:next,change:'買う基準（市場の何倍以上） '+old+'→'+next.tau,scaled:raw>=.01};
}
// 買い方だけを変えたときの、各レースの的中と収支（予想の確率は同じものを使う）。
export function policyOutcome(derived,pol,ids){
  const out=new Map(),want=new Set(ids),pools=new Map(),edges=[],histO=[],histH=[],histF=[],histA=[],pays=[];
  const T=['堅め','標準','荒れ'],N=pol.minN||policyDefaults.minN,tq=pol.typeQ||policyDefaults.typeQ,pq=tq;
  // 記録の順（予想した順）にたどり、区分・払戻の境目・オッズの動き・自信度も、その時点までの記録と、この案の変数だけで決め直す
  for(const [id,d] of derived){
    if(!d||d.error)continue;
    const tb=pol.typeBasis||'1番人気の配当';
    const o=d.o!=null&&tb==='荒れ具合'&&histO.length>=N.hist?classify(d.o,histO,d.field,null,tq,N.hist,pol.typeWin||0).type:null;
    const fv=d.fav!=null&&tb==='1番人気の配当'&&histF.length>=N.hist?classify(d.fav,histF,d.field,null,tq,N.hist,pol.typeWin||0).type:null;
    const ar=d.are!=null&&tb==='荒れの見込み'&&histA.length>=N.hist?classify(d.are,histA,d.field,null,tq,N.hist,pol.typeWin||0).type:null;
    const type=ar||o||fv||classify(d.h,histH,d.field,SEED,tq,N.hist,pol.typeWin||0).type;
    const sb=pol.starBasis||'期待値';let e0=d.sv?.[sb]??d.edge0??d.decision?.edge;
    if(d.lite&&type){
      const all=pools.get('all')||[],dmed=all.length>=N.drift?[...all].sort((a,b)=>a-b)[Math.floor(all.length/2)]:1;
      // noTan（6.17.0）：3連単を使わない前の選び方なら、という見比べ
      const cuts=payCuts(pays,d.field,pq,N.pay),L={...d.lite,cuts,dmed,...(pol.noTan?{p3:null,qc:d.lite.qc0||d.lite.qc}:{})},real=d.lite.qc||d.lite.q;
      const qb=pol.buyProb==='予想'||!L.qc?L.q:L.qc;
      const drift=driftFactor(pools,d.votes,pol.gamiQ??.05,N.drift),first=decide(L,qb,type,pol,drift);e0=starValues(first,L)[sb];
      if(want.has(id)){const dec=applyScope(decide(L,qb,type,pol,drift,stars(e0,edges,pol.starQ,N.star,pol.starInit,sb)),type,pol),hit=dec.tickets.some(t=>t.k===L.result.k);
        const c=payClass(+L.result.pay,cuts);
        // exp：100円ずつ買ったときの払戻の見込み（買うための確率×オッズ×締切までの下がり）。実際の払戻より、運のばらつきがずっと小さい物差し
        out.set(id,{hit,profit:(hit?L.result.pay:0)-dec.stake,stake:dec.stake,agree:c==null?null:T.indexOf(type)===c,tk:dec.tickets.map(t=>t.k).join(' '),exp:dec.tickets.reduce((a,t)=>a+100*real[L.keys.indexOf(t.k)]*t.odds*dmed,0)})}
    }
    if(d.lite)pays.push({field:d.field,pay:+d.lite.result.pay});
    if(d.o!=null)histO.push({field:d.field,h:d.o});
    if(d.h!=null)histH.push({field:d.field,h:d.h});
    if(d.fav!=null)histF.push({field:d.field,h:d.fav});
    if(d.are!=null)histA.push({field:d.field,h:d.are});
    if(d.samples)addDrift(pools,d.votes,d.samples);
    if(e0!=null)edges.push(e0);
  }
  return out;
}
export function compareModel(baseLoss,candLoss,ids){
  const b=new Map(baseLoss.map(x=>[x.id,x.model])),c=new Map(candLoss.map(x=>[x.id,x.model]));
  const diffs=ids.filter(id=>b.has(id)&&c.has(id)).map(id=>c.get(id)-b.get(id));
  const mean=diffs.length?diffs.reduce((a,x)=>a+x,0)/diffs.length:0;
  const sd=diffs.length>1?Math.sqrt(diffs.reduce((a,x)=>a+(x-mean)**2,0)/(diffs.length-1)):0;
  return {n:diffs.length,mean,sd,p:pairedLess(diffs)};
}
// mode='agree'：区分の決め方の比較。的中ではなく「区分と結果の荒れ具合の一致」で比べる（収支は下回らないこと）
export function comparePolicy(base,cand,ids,mode='hit'){
  let a=0,b=0,pa=0,pb=0,n=0,sa=0,sb=0,ha=0,hb=0,ra=0,rb=0;
  for(const id of ids){const x=base.get(id),y=cand.get(id);if(!x||!y)continue;
    if(mode==='agree'&&(x.agree==null||y.agree==null))continue;n++;
    if(mode==='rate'){if(y.profit>x.profit)a++;if(x.profit>y.profit)b++}
    else{const X=mode==='agree'?x.agree:x.hit,Y=mode==='agree'?y.agree:y.hit;if(Y&&!X)a++;if(X&&!Y)b++}
    pa+=y.profit;pb+=x.profit;sa+=y.stake??0;sb+=x.stake??0;if(y.stake)ra++;if(x.stake)rb++;if(y.hit)ha++;if(x.hit)hb++}
  // 6.13.0 回収率を最重視：収支で比べるときは、外れたレースで点数が少ない方が勝つだけで決まらないよう、1Rごとの収支の差の大きさ（対応のある検定）でも確かめ、大きい方の確率を使う
  let p=signTest(a,b);if(mode==='rate'){const d=[];for(const id of ids){const x=base.get(id),y=cand.get(id);if(x&&y)d.push(x.profit-y.profit)}p=Math.max(p,pairedLess(d))}
  return {n,mode,candOnly:a,baseOnly:b,candProfit:pa,baseProfit:pb,p,
    candROI:sa?(pa+sa)/sa:0,baseROI:sb?(pb+sb)/sb:0,candHitRate:ra?ha/ra:0,baseHitRate:rb?hb/rb:0};
}
// 比べ方：区分の決め方は「区分と結果の一致」、点数（上限・★ごとの範囲。見送りを含む）は「率」（的中率と回収率）、ほかは的中の数と収支
// 点数が変わる案（点数の上限・下限、★の元）は「率」で比べる
// 前の版の記録に「見送り」があったときの比べ方（率）。6.6.0からは見送りなし（利用者の決まり）なので、新しい案には出ない
const skipsOf=p=>Object.entries(p.buyBand||{}).filter(([,b])=>b==='見送り').map(([t])=>t).sort();
const ptsKey=p=>JSON.stringify([p.ptsCap??3,p.ptsMin||[1,1,1,1,1],p.ptsMax||[3,3,3,3,3],p.starBasis||'期待値',p.buyProb||'組み合わせ',skipsOf(p)]);
// 区分の決め方（6.10.0）：買う区分が一部だけ（荒れ専門）のときは、買ったレースの的中率と回収率で比べる（区分が変わると買うレースが変わるため。堅め・標準の当たり外れはお金に関わらない）
// 6.13.0（利用者の指示「的中率よりも回収率を最重視」）：買い方の案は、区分の決め方（全区分を買うとき）以外はすべて「収支」で比べる（前は帯・選び方などは的中の数）
export const compareMode=(base,cand)=>(cand.typeBasis||'1番人気の配当')!==(base.typeBasis||'1番人気の配当')&&(cand.buyTypes||base.buyTypes||['荒れ']).length>=3?'agree':'rate';
// 6.13.0：収支で比べるときは、回収率と収支の両方が上回ること（的中率は条件にしない。前は的中率が下がらないことも求めていた）
export const better=cmp=>cmp.mode==='rate'?cmp.candOnly>cmp.baseOnly&&cmp.candROI>cmp.baseROI&&cmp.candProfit>cmp.baseProfit
  :cmp.candOnly>cmp.baseOnly&&(cmp.mode==='agree'?cmp.candProfit>=cmp.baseProfit:cmp.candProfit>cmp.baseProfit);
// 符号検定で、全部が片方の勝ちでも基準を下回れない件数か
export const cannotPass=(m,alpha)=>binomUpper(m,m,.5)>=alpha;
// 採用の余裕（5.12.0）：判定1回にかかる量。
// 判定は毎回同じ基準 alpha で行い、偶然の確率が free 以下（良くなっていそう）だった判定だけが余裕を使う。
// 使う量は「偶然の確率が free 以下になる確率」で割って決める。こうすると、間違った採用の回数の見込みは、使った余裕の合計を超えない
// （予想の案の t 検定は連続なので alpha÷free。買い方の案の符号検定は、違いが m 件のときの実際の確率で割る）。
// どんな結果でも基準を下回れない判定は、採用しようがないので使わない。
export function judgeCost(kind,m,alpha,free){
  if(kind==='model')return alpha/free;
  if(cannotPass(m,alpha))return 0;
  let k=0;while(k<=m&&binomUpper(m,k,.5)>free)k++;
  const p0=k<=m?binomUpper(m,k,.5):0;
  return p0>0?alpha/p0:Infinity;
}
// 余裕の上限と、新しい結果での戻り
export const wealthMax=P=>P.cap*P.alpha/P.free;
// 採用できたときの戻り（6.7.3）：アルファ投資（Foster・Stine）と同じく、採用1件ごとに基準1回分（α）を戻す。
// この仕組みは判定のたびに α/（偶然で良く見える確率）を払う（外れの時の α/(1−α) より多い）ので、戻りを足しても誤った採用の割合の抑えは保たれる
export function rewardWealth(P){P.wealth=+Math.min(wealthMax(P),(P.wealth||0)+P.alpha).toFixed(6);return P}
export function refillWealth(P,settledCount){
  const max=wealthMax(P);
  if(P.wealth==null||P.seen==null){P.wealth=max;P.seen=settledCount;return P}
  if(settledCount>P.seen){P.wealth+=(settledCount-P.seen)*P.alpha/P.refill;P.seen=settledCount}
  P.wealth=+Math.min(max,P.wealth).toFixed(6);
  return P;
}
export {pText,alphaFor};
