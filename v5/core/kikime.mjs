// 材料の学び（6.48.0）：出走表の数字のほかの材料（選手コメント・記者の点数・対戦の成績・よそのサイトの見方）で、自分の予想をどれだけ直すか。
//  ・6.44.0でオッズを使わない形に変えたとき、選手コメントなど14種類の材料が、買い目に届かなくなっていた（材料の学びが、オッズを土台にしていたため）。
//    ここでは、自分の予想を土台にして、結果から学ぶ。オッズは使わない
//  ・学び方は見落としの学び（miotoshi.mjs の Mio）と同じ：重みは0から始め、「材料は効かない」という説と並べて、当てた分だけ信用を上げる。何レースたまるまで待つ、という区切りは無い
//  ・材料が1つも無いレースは、予想を変えない
import {ZAIRYO,zairyoOf} from './zairyo.mjs';
import {Mio} from './miotoshi.mjs';

export const SOTO=['対戦の成績','記者の順位（ほかのサイト）','並びの位置での勝率（ほかのサイト）','ホームを取る割合（ほかのサイト）'];
export const KIKIME=[...ZAIRYO,...SOTO];
const N=ZAIRYO.length;
// 記者の順位だけは、0からではなく、少し「上げる」所から始める（6.49.0）：もう1人の記者の印（楽天Kドリームス）は、682レースで重み0.11と学んでいる。2人目は見方が似るので、控えめに0.08
// 対戦の成績だけの学び（7.4.0）：上の18個の材料といっしょに学ばせると、ほかの効かない材料と同じように疑われて、ほとんど使われていなかった。
//  本物の記録 751レースで、1つずつ足して測ると、前半でも後半でも効いたのは、対戦の成績だけだった。だから、これだけを先に、別に学ぶ。使う強さは、これまでどおり、結果で当てた分だけ
//  7.11.0：控えめさを1つ（300）に決めず、3つの候補を並べて、当てた分だけ信用を上げる
export const TAISEN=N,newTaiki=()=>new Mio({dim:1,lams:[100,300,1000],start:.5,mu0:{0:.05}});
// 組ごとの材料から、対戦の成績だけを取り出す（元の材料からは外す）。対戦が1つも無いレースは null
export function taisenOnly(ZF){if(!ZF||ZF.every(f=>f[N]===0))return null;const T=ZF.map(f=>Float64Array.of(f[N]));for(const f of ZF)f[N]=0;return T}
export const newKikime=()=>new Mio({dim:KIKIME.length,mu0:{[N+1]:.08}});
// レースの中の平均との差（散らばりもそろえる）。分からない人は0＝ふつう
const spread=v=>{const k=v.filter(x=>x!=null);if(k.length<2)return v.map(()=>0);const m=k.reduce((a,b)=>a+b,0)/k.length,sd=Math.sqrt(k.reduce((a,b)=>a+(b-m)**2,0)/k.length);return v.map(x=>x==null||!(sd>0)?0:(x-m)/sd)};
// 組ごとの材料（選手3人の和）。材料が1つも無ければ null
export function kikimeFeatures(race,combos,taisen){
  const R=race.riders,site=R.some(x=>x.sz?.h?.[1]>0),own=site?null:taisen?.of(race),h=R.map(x=>site?x.sz?.h:own?.get(+x.n)),sz=R.some(x=>x.sz);
  if(!sz&&!h.some(v=>v?.[1]>0))return null;
  const Z=zairyoOf(R),X=R.map(()=>new Float64Array(KIKIME.length)),p=spread(R.map(x=>x.sz?.p??null)),w=spread(R.map(x=>x.sz?.w??null)),home=spread(R.map(x=>x.sz?.hm??null)),at=new Map(R.map((x,i)=>[+x.n,i]));
  R.forEach((x,i)=>{X[i].set(Z[i]);const v=h[i];X[i][N]=v?.[1]>0?6*((v[0]+3)/(v[1]+6)-.5):0;X[i][N+1]=p[i];X[i][N+2]=w[i];X[i][N+3]=home[i]});
  if(X.every(a=>a.every(v=>v===0)))return null;
  return combos.map(c=>{const f=new Float64Array(KIKIME.length);for(const n of c){const i=at.get(+n);if(i!=null)for(let j=0;j<f.length;j++)f[j]+=X[i][j]}return f});
}
