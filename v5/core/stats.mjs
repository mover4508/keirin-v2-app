// 成績の判定に使う統計（片側検定）。表示は小数点以下1桁で切り捨て、判定は元の値で行う（Ver.4.21.1の約束を引き継ぐ）。
const lgamma=x=>{const c=[76.18009172947146,-86.50532032941677,24.01409824083091,-1.231739572450155,.1208650973866179e-2,-.5395239384953e-5];let y=x,t=x+5.5;t-=(x+.5)*Math.log(t);let s=1.000000000190015;for(const v of c)s+=v/++y;return -t+Math.log(2.5066282746310005*s/x)};
const lchoose=(n,k)=>lgamma(n+1)-lgamma(k+1)-lgamma(n-k+1);
// 二項分布で k 回以上（多い方向）
export function binomUpper(n,k,p){if(k<=0||p>=1)return 1;if(p<=0)return 0;let s=0;for(let i=k;i<=n;i++)s+=Math.exp(lchoose(n,i)+i*Math.log(p)+(n-i)*Math.log(1-p));return Math.min(1,s)}
// 当たる確率がレースごとに違うときの、的中回数の分布（ポアソン二項）。少ない方向の確率 P(X<=k)。
export function poissonBinomLower(ps,k){
  // k 回までの確率だけを順に求める（組の数が何万になっても重くならないように）
  //  7.2.0：それまでの見込みの回数から、散らばりの12倍より離れた所は計算しない（そこに入る確率は、1兆分の1の、さらに1兆分の1より小さい）。レースが何千になっても、画面が待たされない
  if(k<0)return 0;const d=new Float64Array(k+1);d[0]=1;let m=0,v=0,lo=0;
  ps.forEach((p,i)=>{m+=p;v+=p*(1-p);const w=12*Math.sqrt(v)+12,hi=Math.min(i+1,k,Math.ceil(m+w)),l=Math.max(lo,Math.floor(m-w));while(lo<l&&lo<=k)d[lo++]=0;for(let j=hi;j>lo;j--)d[j]=d[j]*(1-p)+d[j-1]*p;if(lo<=k)d[lo]=d[lo]*(1-p)});
  let s=0;for(const x of d)s+=x;return Math.min(1,s);
}
// 片方だけ当たった件数の符号検定（a が b より良い方向）
export const signTest=(a,b)=>a+b===0?1:binomUpper(a+b,a,.5);
export const pText=p=>p<.001?'p<0.1%':'p='+(Math.floor(p*1000)/10).toFixed(1)+'%';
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
// ばらつき z 倍以上の良さが、偶然で出る確率（片側）
export const upperTail=z=>.5*(1-erf(z/Math.SQRT2));
export function zFor(a){let lo=-10,hi=10;for(let i=0;i<100;i++){const m=(lo+hi)/2;(.5*(1-erf(m/Math.SQRT2))>a)?lo=m:hi=m}return (lo+hi)/2}
// 1Rあたりの差 mean・ばらつき sd を、基準 alpha・見分ける確率 power で確かめるのに要るレース数（差が無い方向なら無限）
export const racesNeeded=(mean,sd,alpha,power)=>!(mean<0)?Infinity:!(sd>0)?1:Math.ceil(((zFor(alpha)+zFor(1-power))*sd/-mean)**2);
function erf(x){const t=1/(1+.3275911*Math.abs(x)),y=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-x*x);return x>=0?y:-y}
