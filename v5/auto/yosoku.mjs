// オートレースの予想（6.29.0で、本物のデータの形に合わせて作り直した）。オッズ（市場）は、予想にも、買い目を選ぶところにも使わない（6.30.0、利用者の指示）。
// ・土台：試走タイム＋その人の「試走と本番の差」（走路ごと。過去走から出す）で、ハンデの分だけ長く走ったときのゴールまでの時間を出す。
// ・そこに、同じ走路の平均タイム・スタート・格付け・近ごろの着順などを足し、重みは着順（7着まで）から学ぶ。
//   学び方は競輪の統計の模型（core/stat.mjs）と同じベイズの逐次更新：初めの重みを持ち、結果の分だけ動かす。少ないレースでも大きく振れない。
// ・ここは予想の計算だけ。ほかのエンジンとの合わせ方・買い方・変数の直し方は、競輪と同じ本体（auto/hontai.mjs、core/）がする（6.45.0）。
export const BASE=['ゴール時間（試走）','ゴール時間（同じ走路の平均）','前からのスタート','内側','スタートの早さ','格付け','近ごろの着順','3着までに入る割合','その走路の2連対率','最高タイム','今日の試走の良さ','通算の勝率','年齢','休み','事故の少なさ','調子の上向き','記者の予想印','調子の印','車の級','通算の3連対率','優勝戦に進んだ回数']; // 後ろの5つは6.41.0
const PRIOR=[1,.15,.05,.04,.1,.15,.1,.1,.05,.05,0,.05,0,0,.03,.04,.1,0,0,0,0];
const LAM=[5,10,20,30,12,12,12,12,15,15,15,15,30,30,30,20,12,20,25,15,20]; // 初めの重みをどれだけ信じるか（大きいほど動きにくい）
const B=BASE.length,WET=[0,1,2,4,8,10],D=B+WET.length; // 濡れた走路（湿・斑）だけの、重みのずれ
// 試走と本番の差（100mあたり秒）と、そのばらつき。12/26までの本物の過去走884走で測った初めの値。過去走がたまるほど、実際の値に近づく。
// k＝個人差をどれだけ平均へ寄せるか（本人の走りのばらつき÷人と人の差のばらつき）。良と湿は約5走分。斑は、個人差がほとんど見えなかったので、ほぼ平均のまま
export const GAP0={良:{m:.0885,sd:.025,k:5.3},湿:{m:.079,sd:.048,k:4.3},斑:{m:.0755,sd:.042,k:40}};
export const START={scale:1,lam:1,g2:.95,g3:.9,depth:7,deep:.5,keep:4,wet:true,off:[]}; // 初めの重みの強さ・信じる強さ・2着と3着の決まり方・何着まで学ぶか・4着より後ろの重み・その人の差をどれだけ平均へ寄せるか・濡れた走路を分けるか・使わない項目
// 格付け「S-12」「A-166」「B-96」を、全体の順位のおよその数にする
export const gradeOf=rank=>{const m=/^([SAB])-?(\d+)$/.exec(rank||'');return m?{S:0,A:48,B:250}[m[1]]+ +m[2]:null};
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length,clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),ok=x=>x!=null&&Number.isFinite(x);
function zs(v,sign=1){const a=v.filter(ok);if(a.length<2)return v.map(()=>0);const m=mean(a),s=Math.sqrt(mean(a.map(x=>(x-m)**2)));return v.map(x=>!ok(x)||s<1e-9?0:clamp(sign*(x-m)/s,-3,3))}
const centered=(v,sign,lim)=>{const a=v.filter(ok);if(!a.length)return v.map(()=>0);const m=mean(a);return v.map(x=>ok(x)?clamp(sign*(x-m),-lim,lim):0)};
export const kindOf=t=>t==='良'||!t?'良':t==='湿'?'湿':'斑';

// 選手の過去走から出す値。runs：[日付,場,レース,着順,試走,競走タイム,スタート,走路,事故] の並び（新しい順でなくてよい）
//  6.65.0：place（場の番号）を渡すと、過去走に書いてあるのに使っていなかったことも出す（くせ探しの素材。enjin.mjs）：l1＝直前の着・lc＝直前のレースの種類・bad＝7着より下と事故の多さ・vd＝この場での着が、ほかの場より良いか・sv＝スタートのばらつき・gv＝試走と本番の差のばらつき
const yure=(a,m)=>{if(a.length<3)return null;const x=mean(a);return (Math.sqrt(mean(a.map(v=>(v-x)**2)))*a.length+m*4)/(a.length+4)};
function kuwashiku(L,same,place){
  if(!L.length)return {};const c=x=>x[3]>=1&&x[3]<=8?x[3]:8,A=L.slice(0,10),H=L.slice(0,20).filter(x=>place!=null&&x[1]%10===place%10).map(c),O=L.slice(0,20).filter(x=>place!=null&&x[1]%10!==place%10).map(c),n=Math.min(H.length,O.length),r3=x=>+x.toFixed(3),sv=yure(A.map(x=>x[6]).filter(x=>x>0&&x<.9),.04),gv=yure(same.slice(0,12).map(x=>x[5]-x[4]),.025);
  return {l1:c(L[0]),...(L[0][9]?{lc:L[0][9]}:{}),bad:r3(A.filter(x=>c(x)>=7).length/(A.length+2)),...(n?{vd:r3((mean(O)-mean(H))*n/(n+4))}:{}),...(sv!=null?{sv:r3(sv)}:{}),...(gv!=null?{gv:r3(gv)}:{})};
}
export function derive(r,runs,kind,gaps,date,place=null){
  const L=[...(runs||[])].sort((a,b)=>b[0].localeCompare(a[0])||b[2]-a[2]),T=L.filter(x=>x[4]>2.9&&x[5]>2.9&&x[5]<4.6),G=gaps[kind],same=T.filter(x=>x[7]===kind);
  const o=L.filter(x=>x[3]>=1&&x[3]<=8).map(x=>x[3]),st=L.map(x=>x[6]).filter(x=>x>0&&x<.9),avg=a=>a.length?mean(a):null;
  const level=k=>{const a=T.filter(x=>x[7]===k).map(x=>x[5]);return a.length?{n:a.length,m:mean(a)}:null};
  // 同じ走路の平均タイム。その走路の走りが少なければ、ほかの走路のタイムから、走路ごとの平均の差で直した値へ寄せる
  const all=T.map(x=>x[5]-gaps[x[7]].t),base=all.length?mean(all)+G.t:null,lv=level(kind);
  return {gapSum:same.reduce((a,x)=>a+x[5]-x[4],0),gapN:same.length,race:lv?(lv.m*lv.n+(base??lv.m)*3)/(lv.n+3):base,trialAve:same.length?mean(same.map(x=>x[4])):null,
    st:st.length?mean(st.slice(0,10)):null,form:avg(o.slice(0,5)),trend:o.length>=6?mean(o.slice(3,9))-mean(o.slice(0,3)):null,rest:L.length&&date?Math.max(0,(Date.parse(date)-Date.parse(L[0][0]))/864e5):null,acc:L.length?L.filter(x=>x[8]).length/L.length:null,runs:L.length,...(place!=null?kuwashiku(L,same,place):{})};
}
// 走路ごとの「試走と本番の差」とばらつき・平均タイム。初めの値を30走分として、本物の過去走で直す
export class Gaps{
  constructor(){this.s=Object.fromEntries(Object.entries(GAP0).map(([k,v])=>[k,{n:30,sum:v.m*30,sq:30*(v.sd**2+v.m**2),tn:10,tsum:10*({良:3.46,湿:3.745,斑:3.49}[k]),who:new Map()}]))}
  add(x,code=null){const e=this.s[x[7]];if(!e||!(x[4]>2.9&&x[5]>2.9&&x[5]<4.6))return;const g=x[5]-x[4];if(Math.abs(g)>.35)return;e.n++;e.sum+=g;e.sq+=g*g;e.tn++;e.tsum+=x[5];if(code){const w=e.who.get(code)||[0,0,0];w[0]++;w[1]+=g;w[2]+=g*g;e.who.set(code,w)}}
  // 個人差の寄せ方：同じ人の中のばらつきと、人と人の間のばらつきを、過去走から分けて出す。初めの値を40人分として混ぜる
  shrink(k){const W=[...this.s[k].who.values()].filter(w=>w[0]>1);if(W.length<5)return GAP0[k].k;const n=W.reduce((a,w)=>a+w[0],0),m=W.reduce((a,w)=>a+w[1],0)/n,ss=W.reduce((a,w)=>a+w[2]-w[1]**2/w[0],0),sb=W.reduce((a,w)=>a+w[0]*(w[1]/w[0]-m)**2,0),v=ss/(n-W.length),n0=(n-W.reduce((a,w)=>a+w[0]**2,0)/n)/(W.length-1),b=Math.max(0,(sb/(W.length-1)-v)/n0),b0=v/GAP0[k].k,R=W.length;return clamp(v/((b*R+b0*40)/(R+40)),1,60)}
  get(){return Object.fromEntries(Object.entries(this.s).map(([k,e])=>{const m=e.sum/e.n;return [k,{m,sd:Math.sqrt(Math.max(1e-6,e.sq/e.n-m*m)),t:e.tsum/e.tn,n:e.n-30,k:this.shrink(k)}]}))}
}
// レースを数の表に：n（車番）・X（人×項目）。d＝derive の値、gaps＝走路ごとの差（どちらも予想した時点のもの）
export function features(race,keep=START.keep){
  const R=race.riders.filter(r=>!r.gone),dist=race.distance||3100,kind=kindOf(race.track),G=race.gaps?.[kind]||{...GAP0[kind],t:null};
  const far=h=>(dist+(h||0))/100,beta=Math.max(.012,G.sd*.9)*dist/100*Math.sqrt(6)/Math.PI; // 秒のばらつきを、着順の決まり方の目盛りに直す
  const gap=r=>{const d=r.d;const p=kind==='良'&&r.dev!=null?.5*r.dev+.5*G.m:G.m;const K=(G.k??4)*keep/4;return d&&d.gapN?(d.gapSum+K*p)/(d.gapN+K):p};
  const goal=(t,h)=>ok(t)?t*far(h)/beta:null,wetRate=r=>kind==='良'?r.good2:r.wet2;
  const base=[
    centered(R.map(r=>goal(r.trial!=null?r.trial+gap(r):null,r.hande)),-1,6),centered(R.map(r=>goal(r.d?.race??(kind==='良'?r.aveRace:null),r.hande)),-1,6),
    centered(R.map(r=>(r.hande||0)/10),-1,5),R.map(r=>-R.filter(x=>(x.hande||0)===(r.hande||0)&&x.n<r.n).length),
    zs(R.map(r=>r.d?.st??r.st),-1),zs(R.map(r=>{const g=gradeOf(r.rank);return g!=null?Math.log(8+g):null}),-1),zs(R.map(r=>r.d?.form),-1),zs(R.map(r=>r.top3)),zs(R.map(wetRate)),
    centered(R.map(r=>goal(r.best,r.hande)),-1,6),centered(R.map(r=>r.trial!=null&&r.d?.trialAve!=null?(r.trial-r.d.trialAve)/G.sd:null),-1,3),zs(R.map(r=>r.win1)),zs(R.map(r=>r.age),-1),
    zs(R.map(r=>r.d?.rest!=null?Math.log(1+r.d.rest):null),-1),zs(R.map(r=>r.d?.acc),-1),zs(R.map(r=>r.d?.trend)),
    // 記者の予想印：良走路なら良の印、湿なら湿の印、斑なら両方の平均。無い方は、ある方で代える
    zs(R.map(r=>{const [g,w]=r.mk||[];return kind==='良'?g??w:kind==='湿'?w??g:g!=null&&w!=null?(g+w)/2:g??w})),zs(R.map(r=>r.sc?.[kind]),-1),zs(R.map(r=>r.cl),-1),zs(R.map(r=>r.w3)),zs(R.map(r=>r.fi))];
  const wet=kind!=='良';return {n:R.map(r=>r.n),wet,X:R.map((_,i)=>[...base.map(c=>c[i]),...WET.map(j=>wet?base[j][i]:0)])};
}
// 1組の予想：重みの平均 mu と精度 P
//  kake（6.62.0）：くせ探しで足した掛け合わせ。項目のうしろに並び、初めの重みは0
export function fresh(p=START){const q={...START,...p};if(!q.kake?.length)delete q.kake;const N=D+(q.kake?.length||0),on=[...Array(N).keys()].map(j=>j>=D||!q.off.includes(j<B?j:WET[j-B])&&(j<B||q.wet));
  const mu=Float64Array.from({length:N},(_,j)=>on[j]&&j<B?PRIOR[j]*q.scale:0),P=Array.from({length:N},(_,j)=>{const r=new Float64Array(N);r[j]=on[j]?(j<B?LAM[j]:25)*q.lam:1e9;return r});
  return {p:q,mu,P}}
export const strength=(m,F)=>F.X.map(x=>{let v=0;for(let j=0;j<m.mu.length;j++)v+=m.mu[j]*x[j];return v});
const soft=(s,on,g)=>{let mx=-1e9;for(let i=0;i<s.length;i++)if(on[i]&&s[i]*g>mx)mx=s[i]*g;let t=0;const p=s.map((v,i)=>on[i]?(v=>(t+=v,v))(Math.exp(v*g-mx)):0);return p.map(v=>v/t)};
// 3着までに入る3人の組の確率（順番は問わない）：[[車番の組, 確率], …]
export function trioProbs(s,ns,p){
  const N=s.length,on=Array(N).fill(true),P=new Map(),p1=soft(s,on,1);
  for(let i=0;i<N;i++){on[i]=false;const p2=soft(s,on,p.g2);
    for(let j=0;j<N;j++){if(j===i)continue;on[j]=false;const p3=soft(s,on,p.g3);
      for(let k=0;k<N;k++){if(k===i||k===j)continue;const id=[ns[i],ns[j],ns[k]].sort((a,b)=>a-b).join('-');P.set(id,(P.get(id)||0)+p1[i]*p2[j]*p3[k])}
      on[j]=true}
    on[i]=true}
  return P;
}
// 連立1次方程式（正定値の表）を解く
export function solve(H,g){const n=g.length,L=H.map(r=>Float64Array.from(r)),x=Float64Array.from(g);
  for(let i=0;i<n;i++){for(let j=0;j<=i;j++){let s=L[i][j];for(let k=0;k<j;k++)s-=L[i][k]*L[j][k];if(i===j)L[i][i]=Math.sqrt(Math.max(s,1e-12));else L[i][j]=s/L[j][j]}}
  for(let i=0;i<n;i++){let s=x[i];for(let k=0;k<i;k++)s-=L[i][k]*x[k];x[i]=s/L[i][i]}
  for(let i=n-1;i>=0;i--){let s=x[i];for(let k=i+1;k<n;k++)s-=L[k][i]*x[k];x[i]=s/L[i][i]}
  return x}
// 結果で学ぶ（ベイズの逐次更新）。finish：[{n}…] 着順（3着までしか分からないときは3人。全員の着順が後から届いたら、本体がそのレースから学び直す）
export function learn(m,F,finish){
  const order=finish.map(f=>F.n.indexOf(f.n));if(order.slice(0,3).some(i=>i<0)||order.length<3)return;
  const deep=Math.min(Math.round(m.p.depth),F.n.length-1,order.length),N=F.n.length,D=m.mu.length,th=Float64Array.from(m.mu);let H=null;
  const grad=()=>{const s=F.X.map(x=>{let v=0;for(let j=0;j<D;j++)v+=th[j]*x[j];return v}),on=Array(N).fill(true),g=new Float64Array(D);H=Array.from({length:D},()=>new Float64Array(D));
    for(let t=0;t<deep;t++){const i=order[t];if(i<0)break;const gm=t===0?1:t===1?m.p.g2:m.p.g3,k=t<3?1:m.p.deep,q=soft(s,on,gm),e=new Float64Array(D);
      for(let r=0;r<N;r++)if(q[r])for(let j=0;j<D;j++)e[j]+=q[r]*F.X[r][j];
      for(let j=0;j<D;j++)g[j]+=k*gm*(F.X[i][j]-e[j]);
      for(let r=0;r<N;r++)if(q[r]){const c=k*gm*gm*q[r];for(let a=0;a<D;a++){const d=c*(F.X[r][a]-e[a]);if(d)for(let b=0;b<=a;b++)H[a][b]+=d*(F.X[r][b]-e[b])}}
      on[i]=false}
    return g};
  for(let it=0;it<2;it++){const g=grad();for(let a=0;a<D;a++){let s=0;for(let b=0;b<D;b++)s+=m.P[a][b]*(th[b]-m.mu[b]);g[a]-=s;for(let b=0;b<=a;b++)H[a][b]+=m.P[a][b]}const d=solve(H,g);for(let a=0;a<D;a++)th[a]+=clamp(d[a],-1,1)}
  grad();for(let a=0;a<D;a++)for(let b=0;b<=a;b++){m.P[a][b]+=H[a][b];if(a!==b)m.P[b][a]=m.P[a][b]}
  m.mu=th;
}
