// 成績の判定に使う統計（片側検定）。表示は小数点以下1桁で切り捨て、判定は元の値で行う（Ver.4.21.1の約束を引き継ぐ）。
const lgamma=x=>{const c=[76.18009172947146,-86.50532032941677,24.01409824083091,-1.231739572450155,.1208650973866179e-2,-.5395239384953e-5];let y=x,t=x+5.5;t-=(x+.5)*Math.log(t);let s=1.000000000190015;for(const v of c)s+=v/++y;return -t+Math.log(2.5066282746310005*s/x)};
const lchoose=(n,k)=>lgamma(n+1)-lgamma(k+1)-lgamma(n-k+1);
// 二項分布で k 回以上（多い方向）
export function binomUpper(n,k,p){let s=0;for(let i=k;i<=n;i++)s+=Math.exp(lchoose(n,i)+i*Math.log(p)+(n-i)*Math.log(1-p));return Math.min(1,s)}
// 当たる確率がレースごとに違うときの、的中回数の分布（ポアソン二項）。少ない方向の確率 P(X<=k)。
export function poissonBinomLower(ps,k){
  let d=new Float64Array(ps.length+1);d[0]=1;
  ps.forEach((p,i)=>{for(let j=i+1;j>=1;j--)d[j]=d[j]*(1-p)+d[j-1]*p;d[0]*=1-p});
  let s=0;for(let j=0;j<=k;j++)s+=d[j];return Math.min(1,s);
}
// 片方だけ当たった件数の符号検定（a が b より良い方向）
export const signTest=(a,b)=>a+b===0?1:binomUpper(a+b,a,.5);
export const pText=p=>p<.001?'p<0.1%':'p='+(Math.floor(p*1000)/10).toFixed(1)+'%';
// 何回試しても「全体で誤って採用する確率」が5%を超えないよう、j回目の検定の基準を小さくしていく。
export const alphaFor=(j,alpha=.05)=>alpha/(j*(j+1));
// どんな結果でも5%を下回れない件数か（＝データ不足）
export const tooFewSign=n=>binomUpper(n,n,.5)>=.05;
export const tooFewHits=ps=>poissonBinomLower(ps,0)>=.05;
// 対応のある差の片側 t 検定（平均が 0 より小さい方向）。正規近似。
export function pairedLess(diffs){
  const n=diffs.length;if(n<3)return 1;
  const m=diffs.reduce((a,b)=>a+b,0)/n,sd=Math.sqrt(diffs.reduce((a,b)=>a+(b-m)**2,0)/(n-1));
  if(!(sd>0))return m<0?0:1;
  const z=m/(sd/Math.sqrt(n));
  return .5*(1+erf(z/Math.SQRT2));
}
// 標準正規分布の上側の点（片側の確率 a に対する z）。二分法で求める。
export function zFor(a){let lo=-10,hi=10;for(let i=0;i<100;i++){const m=(lo+hi)/2;(.5*(1-erf(m/Math.SQRT2))>a)?lo=m:hi=m}return (lo+hi)/2}
// 1Rあたりの差 mean・ばらつき sd を、基準 alpha・見分ける確率 power で確かめるのに要るレース数（差が無い方向なら無限）
export const racesNeeded=(mean,sd,alpha,power)=>!(mean<0)?Infinity:!(sd>0)?1:Math.ceil(((zFor(alpha)+zFor(1-power))*sd/-mean)**2);
function erf(x){const t=1/(1+.3275911*Math.abs(x)),y=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-x*x);return x>=0?y:-y}
// 符号検定で見分けるのに要る「違いの件数」（6.6.0）：比較案が勝つ割合が rate のとき、片側検定で基準 alpha を下回る確率が power 以上になる最小の件数。
// 選別での割合から決め、新しい結果でこの件数がたまるまで判定しない（早すぎる判定で、良い案を偶然の不足で落とさないため）。max までで足りなければ Infinity
export function signNeed(rate,alpha,power,max=400){
  if(!(rate>.5))return Infinity;
  for(let m=1;m<=max;m++){let k=0;while(k<=m&&binomUpper(m,k,.5)>=alpha)k++;if(k>m)continue;
    if(binomUpper(m,k,rate)>=power)return m}
  return Infinity;
}
