// 区分→人気帯の並行記録（検証用・6.8.0）。購入候補とは連動させない。
// 利用者の設計（2026-12-19）：
//  ①結果の物差し（固定）：同じ組（男子7車・男子9車・ガールズ7車など）の過去の3連複払戻を並べ、下位25％＝堅め、中央50％＝標準、上位25％＝荒れ
//    （荒れのうち上位5％＝大穴、残り20％＝穴）。物差しは動かさない（予想が良くなったのか、定義を変えただけなのかを区別するため）。
//  ②発走前の「荒れ見込み」：結果が物差しの荒れ（上位25％）に入る確率。人気薄の過大評価を補正した市場の確率と、締切までのオッズの下がりから出し、
//    これまでの見込みと実際の割合で較正する（そのレースより前の記録だけ）。
//  ③買い目：区分を先に決め（区分の決め方は変えない）、堅めは上位人気帯、標準は中位人気帯、荒れは下位人気帯（穴・大穴）から、
//    選ぶ価値（買うための確率×オッズ×締切までの下がり≧1）のある組を最大3点。条件を満たす組がなければ「候補なし」（上位人気で穴埋めしない）。
//    帯の境界は固定の人気順位でなく払戻の水準（オッズ×100円）で決めるので、同じオッズの組は同じ帯に入る。
//  割合（荒れ・大穴・堅め）は予想に使う境界の変数。いくつかの設定を締切前に同時に固定して比べる。割合は買い目の数のノルマではない。
import {calProbs} from './money.mjs';
import {Hist,quant,lower,upper} from './ranked.mjs';

export const YARDSTICK={katame:.25,are:.25,oana:.05};        // 結果の物差し（固定）
// 予想に使う境界（変数）と選ぶ価値の条件。同じレースで同時に固定して比べる。
//  value：'有利'＝買うための確率が市場の確率以上（今の購入と同じ条件）、'期待値'＝買うための確率×オッズ×下がり≧1（より厳しい）
export const VT_SETTINGS=[
  {name:'基準',katame:.25,are:.25,oana:.05,value:'有利'},
  {name:'広め',katame:.25,are:.30,oana:.08,value:'有利'},
  {name:'狭め',katame:.25,are:.20,oana:.03,value:'有利'},
  {name:'基準・期待値',katame:.25,are:.25,oana:.05,value:'期待値'}];
export const VT_MIN=30;     // 1つの組の記録がこれ未満なら、同じ車立て→全体へ広げる（無理に細かく分けない）
export const VT_CAP=3;      // 1点100円・最大3点
export const LABELS=['堅め','標準','穴','大穴'];

export const groupKey=(div,field)=>(div==='ガールズ'?'ガールズ':'男子')+field+'車';

// 物差しや境界に使う過去の払戻：同じ組→同じ車立て→全体（VT_MIN件に足りなければ広げる）
export function poolFor(hist,key,field,min=VT_MIN){
  const fast=hist instanceof Hist,[own,byField,all]=fast?[hist.of(key),hist.of(field),hist.all]:[hist.filter(x=>x.key===key).map(x=>x.pay),hist.filter(x=>x.field===field).map(x=>x.pay),hist.map(x=>x.pay)];
  if(own.length>=min)return {pays:own,basis:key};
  if(byField.length>=min)return {pays:byField,basis:field+'車（'+key+'は'+own.length+'R）'};
  if(all.length>=min)return {pays:all,basis:'全体（'+key+'は'+own.length+'R）'};
  return null;
}
// 境界（円）：k＝堅めの上限、a＝荒れの下限、o＝大穴の下限
export function cutsOf(pays,r){return {k:quant(pays,r.katame),a:quant(pays,1-r.are),o:quant(pays,1-r.oana),n:pays.length}}
// 結果の荒れ具合（物差し）。同じ払戻は同じ区分（境界で二分しない）
export function labelOf(pay,c){if(!c||pay==null)return null;return pay<c.k?'堅め':pay<c.a?'標準':pay<c.o?'穴':'大穴'}
// 組の人気帯（予想の時点の払戻の見込み＝オッズ×100円×締切までの下がり）
export function bandOfCombo(est,c){return est<c.k?'上位':est<c.a?'中位':est<c.o?'穴':'大穴'}
export const BAND_FOR={堅め:['上位'],標準:['中位'],荒れ:['穴','大穴']};

// 荒れ見込み（較正前）：補正した市場の確率で、払戻の見込みが物差しの荒れ・大穴に入る組の確率の合計。根拠も返す
export function areRaw(L,y){
  const pc=calProbs(L.pm,L.gamma||1),dm=L.dmed||1;let are=0,oana=0;
  for(let i=0;i<pc.length;i++){const est=L.odds[i]*100*dm;if(est>=y.a)are+=pc[i];if(est>=y.o)oana+=pc[i]}
  const top3=[...L.pm].sort((a,b)=>b-a).slice(0,3).reduce((a,b)=>a+b,0);
  return {are,oana,top3};
}
// 較正（6.8.1）：これまでの見込み（較正前）と実際の荒れから、ロジスティック回帰で見込みを直す（順位は変えない）。
// 前は見込みの幅ごとの割合に置き換えていて、幅の中の順位が消え、見分ける力が較正前より落ちていた（12/19の記録でAUC 0.597→0.483）。
// 初めは較正前の見込みをそのまま信じ（重み[0,1]）、記録がたまるほど記録に合わせる（λ＝事前の強さ）。直近 CAL_MAX 件で合わせる
export const CAL_BINS=[0,.1,.2,.3,.4,.5,.6,1.01];
export const CAL_LAMBDA=5,CAL_MAX=600,CAL_MIN=10;
export const newCal=()=>({pts:[]});
const lgt=p=>{const q=Math.max(1e-4,Math.min(1-1e-4,p));return Math.log(q/(1-q))},sig=z=>1/(1+Math.exp(-z));
export function calFit(pts,lam=CAL_LAMBDA){
  let a=0,b=1;const P=pts.slice(-CAL_MAX).map(x=>({z:lgt(x.p),y:x.y}));
  for(let it=0;it<30;it++){let ga=-lam*a,gb=-lam*(b-1),haa=lam,hab=0,hbb=lam;
    for(const x of P){const z=x.z,p=sig(a+b*z),r=p*(1-p),e=x.y-p;ga+=e;gb+=e*z;haa+=r;hab+=r*z;hbb+=r*z*z}
    const det=haa*hbb-hab*hab;if(!(det>0))break;const da=(hbb*ga-hab*gb)/det,db=(haa*gb-hab*ga)/det;a+=da;b+=db;if(Math.abs(da)+Math.abs(db)<1e-7)break}
  return {a,b};
}
export function calibrate(cal,p){if(!cal?.pts||cal.pts.length<CAL_MIN)return p;const {a,b}=calFit(cal.pts);return sig(a+b*lgt(p))}
export function calAdd(cal,p,isAre){cal.pts.push({p,y:isAre?1:0});if(cal.pts.length>CAL_MAX*2)cal.pts.splice(0,cal.pts.length-CAL_MAX)}
// 見分ける力（AUC）：荒れだったレースの見込みが、荒れでなかったレースより高い割合（0.5＝見分けられない）
export function aucOf(list){const pos=list.filter(x=>x.y).map(x=>x.p),neg=list.filter(x=>!x.y).map(x=>x.p).sort((a,b)=>a-b);if(!pos.length||!neg.length)return null;let s=0;for(const p of pos){const lo=lower(neg,p);s+=lo+.5*(upper(neg,p)-lo)}return s/(pos.length*neg.length)}

// 区分→人気帯の予想目：区分の帯の中で、選ぶ価値（買うための確率×オッズ×下がり≧1）がある組を価値の高い順に最大3点。無ければ候補なし
export function picks(L,qb,type,c,value='有利'){
  const want=BAND_FOR[type]||[],dm=L.dmed||1,out=[];
  for(let i=0;i<qb.length;i++){if(!(L.odds[i]<9999))continue;const est=L.odds[i]*100*dm,b=bandOfCombo(est,c);if(!want.includes(b))continue;
    const ev=qb[i]*L.odds[i]*dm,edge=qb[i]/L.pm[i];
    if(value==='期待値'?ev>=1:edge>=1)out.push({k:L.keys[i],odds:L.odds[i],band:b,value:value==='期待値'?ev:qb[i],ev,edge})}
  // 期待値の条件では期待値の高い順、有利の条件では来やすい順（買うための確率の高い順）
  out.sort((a,b)=>b.value-a.value);
  return out.slice(0,VT_CAP).map(x=>({k:x.k,odds:x.odds,band:x.band,ev:+x.ev.toFixed(3),edge:+x.edge.toFixed(3)}));
}

// 1レース分（予想の時点）：組・物差し・荒れ見込み・設定ごとの予想目。hist はそのレースより前の確定結果だけ
export function vtFor(L,qb,type,key,field,hist,cal){
  const pool=poolFor(hist,key,field);if(!pool)return {key,state:'未判定',why:'記録が'+hist.length+'Rで足りない'};
  if(!L.odds?.length||L.odds.some(x=>!(x>0)))return {key,state:'未判定',why:'全組のオッズがそろっていない'};
  const y=cutsOf(pool.pays,YARDSTICK),raw=areRaw(L,y);
  const sets=VT_SETTINGS.map(s=>{const c=cutsOf(pool.pays,s);return {name:s.name,cuts:round(c),tickets:picks(L,qb,type,c,s.value)}});
  return {key,state:'判定',basis:pool.basis,yard:round(y),raw:+raw.are.toFixed(4),are:+calibrate(cal,raw.are).toFixed(4),oana:+raw.oana.toFixed(4),top3:+raw.top3.toFixed(3),type,sets};
}
const round=c=>({k:Math.round(c.k),a:Math.round(c.a),o:Math.round(c.o),n:c.n});

// 結果がそろったら：物差しの区分（そのときの物差しで決め、あとで分け直さない）と、設定ごとの当たり
export function vtSettle(vt,result){
  if(!vt||vt.state!=='判定'||result?.kind!=='normal')return null;
  const label=labelOf(+result.pay,vt.yard);
  return {label,are:label==='穴'||label==='大穴',sets:vt.sets.map(s=>({name:s.name,n:s.tickets.length,hit:s.tickets.some(t=>t.k===result.k),back:s.tickets.some(t=>t.k===result.k)?+result.pay:0,band:s.tickets.find(t=>t.k===result.k)?.band||null}))};
}
