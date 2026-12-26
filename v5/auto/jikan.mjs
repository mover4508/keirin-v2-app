// 時間の模型（6.31.0）：競走タイム（100mあたり）を言い当てて、ゴールまでの秒＝タイム×（距離＋ハンデ）÷100 の早い順で、3着までの組の確率を出す。
// 12/25・26の本物22レースで、着順は「タイム×走る距離」の順と499組中498組が同じだった。だから、タイムを言い当てることが、そのまま着順の予想になる。
// 初めの値は、本物の過去走884走で、同じレースを走った人どうしの差から測った：試走の差は、本番では5〜7割しか出ない（良.53・斑.71・湿.83。平均タイムも足すと良.43・斑.61・湿.69）。
// 6.32.0：1,571走・236レースで測り直した（良.56・湿.72・斑.64、平均タイム.25〜.30）。足りない項目が無いかも測り直したが、増やす物は無かった。
// 休み・場の慣れ・近ごろの着順・スタートは、タイムを言い当てる足しにならなかった（884走）。格付けと近ごろの着順は、初めの重みを0にして、結果が示せば動くようにしておく。
// ハンデの重い人は、試走で見えるより少し速く走る（10mにつき100mあたり約.006秒）。
// 全員のタイムが届くたびに、ベイズの逐次更新で直していく（着順だけから学ぶより、1レースで分かることが多い）。
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length,clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),ok=x=>x!=null&&Number.isFinite(x);
export const ITEMS=['試走タイム','試走タイム（湿）','試走タイム（斑）','試走と本番の差','平均タイム','ハンデの重さ','同じハンデの中の内側','格付け','近ごろの着順'];
const MU=[.56,.16,.08,.5,.25,-.006,0,0,0],SD=[.12,.1,.1,.25,.1,.006,.004,.004,.004],M=MU.length;
const S0={良:.022,湿:.032,斑:.027},N0=60; // 言い当てた後に残るばらつき（1人分）と、その初めの値の重さ（人数）
export const TSTART={type:'時間',sc:1,tail:.1,lam:1};         // ばらつきの広げ方・大きく外れる人の割合・初めの値の信じ方
export const TRANGE={sc:[.6,1.8],tail:[.01,.4],lam:[.1,8]};
const mid=v=>{const a=v.filter(ok),m=a.length?mean(a):0;return v.map(x=>ok(x)?x-m:0)};
// レースを表に：すべて「そのレースの平均との差」。r.d＝その時点までの過去走から出した値
export function timeRows(race,kind,G,gradeOf){
  const R=race.riders.filter(r=>!r.gone),dist=race.distance||3100,t=mid(R.map(r=>ok(r.trial)?r.trial:ok(r.d?.trialAve)?r.d.trialAve:kind==='良'?r.aveTrial:null)).map(x=>clamp(x,-.3,.3));
  const K=G.k??(kind==='斑'?40:4.5); // 個人の「試走と本番の差」をどれだけ平均へ寄せるか（過去走から出す。yosoku.mjs の Gaps）
  const gap=mid(R.map(r=>{const p=kind==='良'&&ok(r.dev)?.5*r.dev+.5*G.m:G.m;return r.d?.gapN?(r.d.gapSum+K*p)/(r.d.gapN+K):ok(r.dev)&&kind==='良'?p:null}));
  const race1=mid(R.map(r=>r.d?.race??(kind==='良'?r.aveRace:null))).map(x=>clamp(x,-.2,.2)),h=R.map(r=>(r.hande||0)/10),gr=mid(R.map(r=>{const g=gradeOf(r.rank);return g==null?null:Math.log(8+g)})),fo=mid(R.map(r=>r.d?.form));
  const hm=mid(h),ins=mid(R.map(r=>R.filter(x=>(x.hande||0)===(r.hande||0)&&x.n<r.n).length));
  const lv=R.map(r=>r.trial).filter(ok),base=lv.length?mean(lv)+G.m:3.47;
  return {n:R.map(r=>r.n),kind,dist,base,h,X:R.map((_,i)=>[t[i],kind==='湿'?t[i]:0,kind==='斑'?t[i]:0,gap[i],race1[i],hm[i],ins[i],gr[i],fo[i]])};
}
export function freshTime(p=TSTART){const q={...TSTART,...p};return {p:q,mu:Float64Array.from(MU),P:SD.map((s,i)=>Float64Array.from({length:M},(_,j)=>i===j?q.lam/s**2:0)),v:Object.fromEntries(Object.entries(S0).map(([k,s])=>[k,{n:N0,ss:N0*s*s}])),loss:0,n:0,pen:0}}
export const sdOf=(m,kind)=>Math.sqrt(m.v[kind].ss/m.v[kind].n);
// ゴールまでの秒（平均との差）と、そのばらつき
export function goals(m,T){const s=sdOf(m,T.kind)*m.p.sc*T.dist/100,y=T.X.map(x=>x.reduce((a,v,j)=>a+v*m.mu[j],0)),g=y.map((v,i)=>v*(T.dist+T.h[i]*10)/100+T.base*T.h[i]/10);const c=mean(g);return {g:g.map(v=>v-c),s}}
const erf=x=>{const t=1/(1+.3275911*Math.abs(x)),y=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-x*x);return x<0?-y:y},Phi=x=>.5*(1+erf(x/Math.SQRT2)),phi=x=>Math.exp(-x*x/2)/2.5066282746;
// 3着までに入る3人の組の確率：「この3人が全員、残りの人より早くゴールする」を、3人のうち最後の人のゴール時刻で足し合わせる（順番の決まり方を仮定しない）
export function trioTime(g,s,ns,tail){
  const N=g.length,lo=Math.min(...g)-4.5*s,hi=Math.max(...g)+4.5*s,Q=Math.max(48,Math.min(160,Math.ceil((hi-lo)/(s*.3)))),w=(hi-lo)/Q,F=[],f=[],wide=2.6;
  for(let i=0;i<N;i++){F.push(new Float64Array(Q));f.push(new Float64Array(Q));for(let q=0;q<Q;q++){const z=(lo+(q+.5)*w-g[i])/s;F[i][q]=(1-tail)*Phi(z)+tail*Phi(z/wide);f[i][q]=((1-tail)*phi(z)+tail*phi(z/wide)/wide)/s}}
  const out=new Map();let sum=0;
  for(let i=0;i<N;i++)for(let j=i+1;j<N;j++)for(let k=j+1;k<N;k++){let p=0;for(let q=0;q<Q;q++){let r=f[i][q]*F[j][q]*F[k][q]+F[i][q]*f[j][q]*F[k][q]+F[i][q]*F[j][q]*f[k][q];if(r<1e-12)continue;for(let m=0;m<N;m++)if(m!==i&&m!==j&&m!==k)r*=1-F[m][q];p+=r}p=Math.max(p*w,1e-9);sum+=p;out.set([ns[i],ns[j],ns[k]].sort((a,b)=>a-b).join('-'),p)}
  for(const [k,p] of out)out.set(k,p/sum);return out;
}
// 全員のタイムで学ぶ。finish：[{n,time}…]
export function learnTime(m,T,finish,solve){
  const I=finish.filter(f=>ok(f.time)&&f.time>2.9&&f.time<4.6).map(f=>[T.n.indexOf(f.n),f.time]).filter(([i])=>i>=0);if(I.length<4)return false;
  const my=mean(I.map(x=>x[1])),mx=Array.from({length:M},(_,j)=>mean(I.map(([i])=>T.X[i][j]))),s2=sdOf(m,T.kind)**2,s=Math.sqrt(s2),A=m.P.map(r=>Float64Array.from(r)),b=new Float64Array(M),E=[];
  for(const [i,y] of I){const x=T.X[i].map((v,j)=>v-mx[j]),e=y-my-x.reduce((a,v,j)=>a+v*m.mu[j],0),w=Math.min(1,3*s/Math.max(1e-9,Math.abs(e)));E.push([e,w]); // 大きく外れた人（事故や不利）は、軽く見る
    for(let a=0;a<M;a++){b[a]+=w*x[a]*e/s2;for(let c=0;c<M;c++)A[a][c]+=w*x[a]*x[c]/s2}}
  const d=solve(A,b);for(let j=0;j<M;j++)m.mu[j]+=d[j];m.P=A;const V=m.v[T.kind];V.n+=I.length-1;V.ss+=E.reduce((a,[e,w])=>a+w*e*e,0);return true;
}
