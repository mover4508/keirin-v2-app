// 買う側の見込み（6.21.0で作り直し）：買う時（締切5分前）のオッズから、締切でのオッズと来やすさを見込む。予想には何も返さない。
//  締切5分前に入っている3連複の票は、締切の票の36％だけ（実物157レースのまん中）。残りの票が入る間に、3連複も3連単も動く。
//  6.19.0の式は「残りの票は、3連単が示す来やすさどおりに入る」と決めていて、割安さの3分の2は締切までに消えるとみなしていた。
//  そのもとの数字は、5分前の3連単がまだ記録に無く、締切後の3連単で代えて出したものだった。本物の5分前の3連単（12レース）で確かめると、
//  3連複は3連単の方へ3割ほどしか動かず、割安さの約85％は締切まで残っていた。1時間前なら、3連複は3連単の見方までほぼ全部動く。
//  そこで、動き方を決めつけず、締切後のオッズがそろったレースから、5分前と1時間前で別々に学ぶ（どれも、組ごとの対数の足し算）：
//    締切の3連複 ＝ 今の3連複 ＋ 人気の分×今の3連複 ＋ 割安の分×割安さ
//    締切の3連単 ＝ 今の3連単 ＋ 人気の分×今の3連複 ＋ 割安の分×割安さ　　割安さ＝今の3連単÷今の3連複
//  締切のオッズから来やすさを出す重み（3連複・3連単をどれだけ信じるか）は、結果から学ぶ。自分の予想の重みは0から始め、オッズに無いことを言い当てていると分かった分だけ増やす。
import {Combiner,solve} from './stat.mjs';

const lg=(x,lo=1e-7)=>Math.log(Math.max(x,lo));
const spread=e=>{const m=Math.max(...e);let z=0;const p=Float64Array.from(e,x=>{const v=Math.exp(x-m);z+=v;return v});for(let i=0;i<p.length;i++)p[i]/=z;return p};
// 変数の初めの値（cfg.comb。学習のループが動かす）
//  fuku・tan3：締切5分前からの、3連複・3連単の動き（人気の分・割安の分）　fukuFar・tan3Far：1時間前からの動き　flowLam：初めの値の強さ（レース何件分とみなすか）
//  flowPow：組の重み＝今の3連複の割合の何乗か（大きいほど、人気の組に合わせる）　flowTop：学ぶのに使う組のオッズの上（高すぎる組は、1票でオッズが大きく動くので使わない）
//  tanK：3連単の票数がこれだけあれば半分信じる　lam：来やすさを出すときの、3連複と3連単の重みの強さ　own：自分の予想の重みを0に寄せる強さ（結果およそ1,000レース分の証拠で半分になる）
const two=(a,b)=>Object.freeze([a,b]);
export const KAU=Object.freeze({lam:10,own:400,tanK:1e4,fuku:two(.05,.27),tan3:two(.06,.15),fukuFar:two(.08,1),tan3Far:two(.15,.9),flowLam:5,flowPow:.5,flowTop:300});
const pair=x=>Array.isArray(x)&&x.length===2&&x.every(Number.isFinite);

// 決め直す時刻（5分前）と、初めて予想する時刻（1時間前）。間の時刻は、時間の対数でつなぐ
const NEAR=5,FAR=60,MID=Math.sqrt(NEAR*FAR);
// 5分前より締切に近いとき、これから入る票の割合（5分前を1とした大きさ。5分前に入っているのは36％）
const coming=min=>min>=NEAR?1:(1-Math.min(1,.36*(NEAR/Math.max(.2,min))**.4))/(1-.36);
// 1つの時刻での動き方（4つの数）を学ぶ
export class Move{
  constructor(fuku,tan,o){this.f0=fuku;this.t0=tan;this.lam=o.lam;this.pow=o.pow;this.top=o.top;
    // 1レースのふつうの散らばり（人気の対数の分散 1.2・割安さの対数の分散 0.06）で、初めの値の強さをそろえる
    this.S=[[1.2*o.lam,0],[0,.06*o.lam]];this.f=[0,0];this.t=[0,0];this.n=0;this.said=this.real=0;this.fit()}
  fit(){const g=(b,p)=>[...solve(this.S.map(r=>Float64Array.from(r)),Float64Array.from([b[0]+1.2*this.lam*p[0],b[1]+.06*this.lam*p[1]]))];this.fuku=g(this.f,this.f0);this.tan=g(this.t,this.t0)}
  // c：これから入る票の割合。レースの中の平均をそろえて、組の重みつきで当てはめる
  add(pm,p3,fuku,tan,c){
    const n=pm.length,w=Float64Array.from(pm,x=>x*this.top>=.75?x**this.pow:0);let W=0;for(const x of w)W+=x;if(!(c>0)||!(W>0))return;
    const mean=[0,0,0,0],R=[];
    for(let i=0;i<n;i++){if(!w[i])continue;const m=lg(pm[i]),t=lg(p3[i]),x=[c*m,c*(t-m),lg(fuku[i])-m,lg(tan[i])-t],u=w[i]/W;R.push([u,x]);for(let k=0;k<4;k++)mean[k]+=u*x[k]}
    for(const [u,y] of R){const x=y.map((v,k)=>v-mean[k]);
      for(let p=0;p<2;p++){for(let q=0;q<2;q++)this.S[p][q]+=u*x[p]*x[q];this.f[p]+=u*x[p]*x[2];this.t[p]+=u*x[p]*x[3]}}
    this.n++;this.fit();
  }
  // 見込みの甘さ（1＝甘くない）：見込みの高い組を選ぶと、たまたま高く見えた分だけ甘く出る。買う時の見込みと、締切後のオッズから出し直した値の比で直す（初めの1は、20組分の強さ）
  get honest(){return (15+this.real)/(15+this.said)}
  judge(odds,said,real){const ix=[...odds.keys()].filter(i=>odds[i]>=15&&odds[i]<=150).sort((a,b)=>said[b]-said[a]).slice(0,2);for(const i of ix){this.said+=said[i];this.real+=real[i]}}
  copy(){return Object.assign(Object.create(Move.prototype),this,{S:this.S.map(r=>[...r]),f:[...this.f],t:[...this.t]})}
}
export class Flow{
  constructor(o={}){const v={lam:o.flowLam??KAU.flowLam,pow:o.flowPow??KAU.flowPow,top:o.flowTop??KAU.flowTop},g=k=>pair(o[k])?o[k]:KAU[k];
    this.near=new Move(g('fuku'),g('tan3'),v);this.far=new Move(g('fukuFar'),g('tan3Far'),v)}
  // 締切の min 分前からの動き方：3連複・3連単の［人気の分, 割安の分］
  at(min){const m=min??NEAR,A=this.near,B=this.far;if(m<=NEAR){const c=coming(m);return {fuku:A.fuku.map(x=>c*x),tan:A.tan.map(x=>c*x)}}
    const t=Math.min(1,Math.log(m/NEAR)/Math.log(FAR/NEAR)),mix=(a,b)=>a.map((x,i)=>(1-t)*x+t*b[i]);return {fuku:mix(A.fuku,B.fuku),tan:mix(A.tan,B.tan)}}
  // 締切の割合の見込み。pm・p3：今の3連複・3連単の割合。fuku・tan：締切の3連複・3連単の割合
  ahead(pm,p3,min){const {fuku:[a,b],tan:[d,e]}=this.at(min),F=[],T=[];
    for(let i=0;i<pm.length;i++){const m=lg(pm[i]),t=lg(p3[i]),s=t-m;F.push(m+a*m+b*s);T.push(t+d*m+e*s)}
    return {fuku:spread(F),tan:spread(T)}}
  // その時刻の動き方を学ぶ所（17分前より早ければ「1時間前」、遅ければ「5分前」）
  part(min){return (min??NEAR)>MID?this.far:this.near}
  // 締切後のオッズから学ぶ。fuku・tan：締切の3連複・3連単の割合
  add(pm,p3,fuku,tan,min){this.part(min).add(pm,p3,fuku,tan,(min??NEAR)>MID?1:coming(min??NEAR))}
  // 5分前の割安さのうち、締切まで残る分（1＝そのまま残る、0＝消える）と、それを学んだレースの数
  get keep(){return 1+this.near.tan[1]-this.near.fuku[1]}
  get n(){return this.near.n}
  copy(){return Object.assign(Object.create(Flow.prototype),{near:this.near.copy(),far:this.far.copy()})}
}

// 組ごとの、締切でのオッズの見込み（控除率は今と同じ）
export function closeOdds(odds,fuku){let inv=0;for(const o of odds)inv+=1/o;return Float64Array.from(fuku,x=>1/inv/x)}
// 3連単のオッズから出した来やすさを、票数の分だけ信じる。票が少ないうち（締切の1時間前など）は3連複の割合に寄せる（1票で来やすさが大きく動くため）
export function trust(p3,pm,votes,K=1e4){
  const w=votes>0?votes/(votes+K):1,lo=votes>0?.5/votes:1e-5;let z=0;const a=Float64Array.from(p3,(x,i)=>{const v=Math.exp(w*Math.log(Math.max(x,lo))+(1-w)*Math.log(Math.max(pm[i],1e-9)));z+=v;return v});
  for(let i=0;i<a.length;i++)a[i]/=z;return a;
}
// 3連単のオッズから出した来やすさを、組の並びにそろえる（無い組があれば使わない）
export const tanOf=(r,keys,pm,K)=>{const p=r.tan?.p;if(!p)return null;const a=keys.map(k=>p[k]);return a.every(x=>Number.isFinite(x))?trust(a,pm,r.tan.votes,K):null};
// 締切の何分前のオッズか（締切のあとなら0。分からなければ5分前とみなす）
export const minsOf=r=>{const m=(Date.parse(r.close||r.result?.officialClose)-Date.parse(r.at))/6e4;return Number.isFinite(m)?Math.max(0,m):5};
// 締切後のオッズを、割合にそろえる（無い組があれば使わない）
export function closingShares(c,keys){
  if(!c?.odds||!c.p)return null;const f=keys.map(k=>c.odds[k]>0?1/c.odds[k]:NaN),t=keys.map(k=>Number.isFinite(c.p[k])?Math.max(c.p[k],1e-6):NaN),F=f.reduce((x,y)=>x+y,0),T=t.reduce((x,y)=>x+y,0);
  return Number.isFinite(F)&&Number.isFinite(T)?{fuku:f.map(x=>x/F),tan:t.map(x=>x/T)}:null;
}

// 買う側の学び（1つにまとめたもの）。look：買う時の見込み　learn：結果と締切後のオッズから学ぶ
export class Kau{
  constructor(c={}){this.c=c={...KAU,...c};
    this.comb=new Combiner({lam:c.lam});                           // 3連単が無いレース：予想と3連複
    this.tan=new Combiner({lam:[c.own,c.lam,c.lam],tan:1}); // 締切のオッズ→来やすさ（予想・3連複・3連単）
    this.flow=new Flow(c)}
  copy(){return Object.assign(Object.create(Kau.prototype),this,{comb:this.comb.copy(),tan:this.tan.copy(),flow:this.flow.copy()})}
  // 予想の重みは0より小さくしない（予想が高い組ほど買わない、という使い方はしない）
  static weights(C){return [Math.max(0,C.mu[0]),C.mu[1],C.mu[2]]}
  // p3：今の3連単の割合、oc：締切のオッズの見込み、qc：来やすさ、qc0：3連単を使わないときの来やすさ、honest：見込みの甘さ（100円あたりの見込み＝来やすさ×オッズ×これ）
  look(r,keys,odds,q,pm){
    const p3=tanOf(r,keys,pm,this.c.tanK),qc0=this.comb.probs(q,pm,null,Kau.weights(this.comb));if(!p3)return {p3:null,oc:null,qc:qc0,qc0,honest:1};
    return {p3,qc0,...this.see(odds,q,pm,p3,minsOf(r))};
  }
  see(odds,q,pm,p3,min){const a=this.flow.ahead(pm,p3,min);return {oc:closeOdds(odds,a.fuku),qc:this.tan.probs(q,a.fuku,a.tan,Kau.weights(this.tan)),honest:this.flow.part(min).honest}}
  // 締切後のオッズから計算し直した、組ごとの見込み（100円あたり、円）。自分の予想は混ぜない
  back(r,keys,q){const c=closingShares(r.result?.closing,keys);if(!c)return null;const [,b,t]=Kau.weights(this.tan),p=this.tan.probs(q,c.fuku,c.tan,[0,b,t]);return Float32Array.from(p,(x,i)=>100*x*r.result.closing.odds[keys[i]])}
  learn(r,keys,q,pm,p3,y){
    this.comb.update(q,pm,y);const c=closingShares(r.result?.closing,keys);if(!c)return;
    // その時刻の写し：今の予想と、決め直す前（1時間前など）の予想
    const shots=p3?[{pm:Array.from(pm),p3,min:minsOf(r)}]:[];
    for(const v of r.versions||[]){if(!v.tan?.p||!v.odds)continue;const at=new Map(v.odds.map(o=>[o.k,1/o.odds])),a=keys.map(k=>at.get(k)??NaN),z=a.reduce((x,y)=>x+y,0);if(!Number.isFinite(z))continue;
      const m=a.map(x=>x/z),t=tanOf(v,keys,m,this.c.tanK);if(t)shots.push({pm:m,p3:t,min:minsOf({at:v.at,close:r.close||r.result.officialClose})})}
    if(shots.length){const real=this.tan.probs(q,c.fuku,c.tan,Kau.weights(this.tan)),co=keys.map(k=>r.result.closing.odds[k]),back=real.map((p,i)=>p*co[i]),vig=co.reduce((a,o)=>a+1/o,0);
      for(const s of shots){const odds=s.pm.map(x=>1/vig/x),e=this.see(odds,q,s.pm,s.p3,s.min);this.flow.part(s.min).judge(odds,e.qc.map((p,i)=>p*e.oc[i]),back)}}
    this.tan.update(q,c.fuku,y,c.tan);for(const s of shots)this.flow.add(s.pm,s.p3,c.fuku,c.tan,s.min);
  }
}
