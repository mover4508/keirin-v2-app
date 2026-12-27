// オートレースの予想（6.29.0で、本物のデータの形に合わせて作り直した）。オッズ（市場）は、予想にも、買い目を選ぶところにも使わない（6.30.0、利用者の指示）。
// ・土台：試走タイム＋その人の「試走と本番の差」（走路ごと。過去走から出す）で、ハンデの分だけ長く走ったときのゴールまでの時間を出す。
// ・そこに、同じ走路の平均タイム・スタート・格付け・近ごろの着順などを足し、重みは着順（7着まで）から学ぶ。
//   学び方は競輪の統計の模型（core/stat.mjs）と同じベイズの逐次更新：初めの重みを持ち、結果の分だけ動かす。少ないレースでも大きく振れない。
// ・変数のちがう予想を何組も並べ、当たっている組ほど重く使う（メタループ。組は、試して良かったものに入れ替わり続ける）。
import {TSTART,TRANGE,freshTime,goals,trioTime,learnTime} from './jikan.mjs';
export const BASE=['ゴール時間（試走）','ゴール時間（同じ走路の平均）','前からのスタート','内側','スタートの早さ','格付け','近ごろの着順','3着までに入る割合','その走路の2連対率','最高タイム','今日の試走の良さ','通算の勝率','年齢','休み','事故の少なさ','調子の上向き','記者の予想印','調子の印','車の級','通算の3連対率','優勝戦に進んだ回数']; // 後ろの5つは6.41.0
const PRIOR=[1,.15,.05,.04,.1,.15,.1,.1,.05,.05,0,.05,0,0,.03,.04,.1,0,0,0,0];
const LAM=[5,10,20,30,12,12,12,12,15,15,15,15,30,30,30,20,12,20,25,15,20]; // 初めの重みをどれだけ信じるか（大きいほど動きにくい）
const B=BASE.length,WET=[0,1,2,4,8,10],D=B+WET.length; // 濡れた走路（湿・斑）だけの、重みのずれ
// 試走と本番の差（100mあたり秒）と、そのばらつき。12/26までの本物の過去走884走で測った初めの値。過去走がたまるほど、実際の値に近づく。
// k＝個人差をどれだけ平均へ寄せるか（本人の走りのばらつき÷人と人の差のばらつき）。良と湿は約5走分。斑は、個人差がほとんど見えなかったので、ほぼ平均のまま
export const GAP0={良:{m:.0885,sd:.025,k:5.3},湿:{m:.079,sd:.048,k:4.3},斑:{m:.0755,sd:.042,k:40}};
export const START={scale:1,lam:1,g2:.95,g3:.9,depth:7,deep:.5,keep:4,wet:true,off:[]}; // 初めの重みの強さ・信じる強さ・2着と3着の決まり方・何着まで学ぶか・4着より後ろの重み・その人の差をどれだけ平均へ寄せるか・濡れた走路を分けるか・使わない項目
export const RANGE={scale:[.3,2.5],lam:[.15,8],g2:[.4,1.3],g3:[.3,1.3],depth:[3,7],deep:[.1,1],keep:[1,20]};
// 格付け「S-12」「A-166」「B-96」を、全体の順位のおよその数にする
export const gradeOf=rank=>{const m=/^([SAB])-?(\d+)$/.exec(rank||'');return m?{S:0,A:48,B:250}[m[1]]+ +m[2]:null};
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length,clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),ok=x=>x!=null&&Number.isFinite(x);
function zs(v,sign=1){const a=v.filter(ok);if(a.length<2)return v.map(()=>0);const m=mean(a),s=Math.sqrt(mean(a.map(x=>(x-m)**2)));return v.map(x=>!ok(x)||s<1e-9?0:clamp(sign*(x-m)/s,-3,3))}
const centered=(v,sign,lim)=>{const a=v.filter(ok);if(!a.length)return v.map(()=>0);const m=mean(a);return v.map(x=>ok(x)?clamp(sign*(x-m),-lim,lim):0)};
export const kindOf=t=>t==='良'||!t?'良':t==='湿'?'湿':'斑';

// 選手の過去走から出す値。runs：[日付,場,レース,着順,試走,競走タイム,スタート,走路,事故] の並び（新しい順でなくてよい）
export function derive(r,runs,kind,gaps,date){
  const L=[...(runs||[])].sort((a,b)=>b[0].localeCompare(a[0])||b[2]-a[2]),T=L.filter(x=>x[4]>2.9&&x[5]>2.9&&x[5]<4.6),G=gaps[kind],same=T.filter(x=>x[7]===kind);
  const o=L.filter(x=>x[3]>=1&&x[3]<=8).map(x=>x[3]),st=L.map(x=>x[6]).filter(x=>x>0&&x<.9),avg=a=>a.length?mean(a):null;
  const level=k=>{const a=T.filter(x=>x[7]===k).map(x=>x[5]);return a.length?{n:a.length,m:mean(a)}:null};
  // 同じ走路の平均タイム。その走路の走りが少なければ、ほかの走路のタイムから、走路ごとの平均の差で直した値へ寄せる
  const all=T.map(x=>x[5]-gaps[x[7]].t),base=all.length?mean(all)+G.t:null,lv=level(kind);
  return {gapSum:same.reduce((a,x)=>a+x[5]-x[4],0),gapN:same.length,race:lv?(lv.m*lv.n+(base??lv.m)*3)/(lv.n+3):base,trialAve:same.length?mean(same.map(x=>x[4])):null,
    st:st.length?mean(st.slice(0,10)):null,form:avg(o.slice(0,5)),trend:o.length>=6?mean(o.slice(3,9))-mean(o.slice(0,3)):null,rest:L.length&&date?Math.max(0,(Date.parse(date)-Date.parse(L[0][0]))/864e5):null,acc:L.length?L.filter(x=>x[8]).length/L.length:null,runs:L.length};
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
export function fresh(p=START){if(p.type==='時間')return freshTime(p);const q={...START,...p},on=[...Array(D).keys()].map(j=>!q.off.includes(j<B?j:WET[j-B])&&(j<B||q.wet));
  const mu=Float64Array.from({length:D},(_,j)=>on[j]&&j<B?PRIOR[j]*q.scale:0),P=Array.from({length:D},(_,j)=>{const r=new Float64Array(D);r[j]=on[j]?(j<B?LAM[j]:25)*q.lam:1e9;return r});
  return {p:q,mu,P,loss:0,n:0,pen:0}}
export const strength=(m,F)=>F.X.map(x=>{let v=0;for(let j=0;j<D;j++)v+=m.mu[j]*x[j];return v});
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
// 結果で学ぶ（ベイズの逐次更新）。finish：[{n}…] 着順。from：何着まで学び終えているか（3着までを先に学び、4着より後ろは、出そろってから足す。順番に分けて学んでも、まとめて学ぶのと同じ式）
export function learn(m,F,finish,from=0){
  const order=finish.map(f=>F.n.indexOf(f.n));if(order.slice(0,3).some(i=>i<0)||order.length<3||Math.min(m.p.depth,order.length)<=from)return;
  const deep=Math.min(Math.round(m.p.depth),F.n.length-1,order.length),N=F.n.length,th=Float64Array.from(m.mu);let H=null;
  const grad=()=>{const s=F.X.map(x=>{let v=0;for(let j=0;j<D;j++)v+=th[j]*x[j];return v}),on=Array(N).fill(true),g=new Float64Array(D);H=Array.from({length:D},()=>new Float64Array(D));
    for(let t=0;t<deep;t++){const i=order[t];if(i<0)break;if(t<from){on[i]=false;continue}const gm=t===0?1:t===1?m.p.g2:m.p.g3,k=t<3?1:m.p.deep,q=soft(s,on,gm),e=new Float64Array(D);
      for(let r=0;r<N;r++)if(q[r])for(let j=0;j<D;j++)e[j]+=q[r]*F.X[r][j];
      for(let j=0;j<D;j++)g[j]+=k*gm*(F.X[i][j]-e[j]);
      for(let r=0;r<N;r++)if(q[r]){const c=k*gm*gm*q[r];for(let a=0;a<D;a++){const d=c*(F.X[r][a]-e[a]);if(d)for(let b=0;b<=a;b++)H[a][b]+=d*(F.X[r][b]-e[b])}}
      on[i]=false}
    return g};
  for(let it=0;it<2;it++){const g=grad();for(let a=0;a<D;a++){let s=0;for(let b=0;b<D;b++)s+=m.P[a][b]*(th[b]-m.mu[b]);g[a]-=s;for(let b=0;b<=a;b++)H[a][b]+=m.P[a][b]}const d=solve(H,g);for(let a=0;a<D;a++)th[a]+=clamp(d[a],-1,1)}
  grad();for(let a=0;a<D;a++)for(let b=0;b<=a;b++){m.P[a][b]+=H[a][b];if(a!==b)m.P[b][a]=m.P[a][b]}
  m.mu=th;
}
const FLOOR=1e-5,lossOf=p=>-Math.log(Math.max(FLOOR,p||0));
const see=(m,d)=>d.at?d.at(m.p.keep):d.F||d;
// 1組の予想：着順から学ぶ組と、時間の模型の組がある
export function probs(m,d){if(m.p.type==='時間'){const g=goals(m,d.t);return trioTime(g.g,g.s,d.t.n,m.p.tail)}const F=see(m,d);return trioProbs(strength(m,F),F.n,m.p)}
const study=(m,d,finish,from=0)=>m.p.type==='時間'?learnTime(m,d.t,finish,solve):learn(m,see(m,d),finish,from);
const fits=(p,d)=>p.type!=='時間'||!!d.t;
// 1段：レースの結果（予想してから学ぶ）か、後から届いた全員の着順とタイム（more）。外れ具合を返す
function walk(m,s){if(!fits(m.p,s.d))return s.more?null:lossOf(0);if(s.more){study(m,s.d,s.more,3);return null}const l=lossOf(probs(m,s.d).get(s.d.k));m.loss+=l;m.n++;study(m,s.d,s.d.finish);return l}
// 記録の順に、「予想してから、結果で直す」をくり返す。未来の結果は使わない
export function replay(p,steps){const m=fresh(p),losses=[];for(const s of steps){const l=walk(m,s.d?s:{d:s});if(l!=null)losses.push(l)}return {m,losses}}

// 決まった順番で出る乱数（同じ記録なら、いつでも同じ答えになる）
export const rng=seed=>{let a=seed>>>0;return ()=>{a=a+0x6D2B79F5>>>0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}};
export const SEEDS=[START,{...START,lam:.4},{...START,lam:2.5},{...START,scale:.7},{...START,scale:1.4},{...START,wet:false},TSTART,{...TSTART,sc:1.3,tail:.2},{...TSTART,lam:3}];
export const SEATS={着順:9,時間:3},TEAM=12,LOOP_FROM=10; // 並べる組の数、入れ替えを始めるレース数（試した回数の分だけ割り引くので、少ないうちから回してよい）
// 外れの原因（core/gaiin.mjs）に近い案（6.43.0）：偶然とは言えないかたよりが見つかったら、試しの半分を、その原因に関わる変数から始める。原因が無ければ、前と同じ
const NEAR={ハンデ0m:['前からのスタート'],いちばん重いハンデ:['前からのスタート'],試走がいちばん速い:['今日の試走の良さ'],試走が遅い半分:['今日の試走の良さ'],S級:['格付け','車の級'],B級:['格付け','車の級'],'内の車番（1〜3）':['内側'],'外の車番（7・8）':['内側'],近ごろ良い:['近ごろの着順','調子の上向き'],近ごろ悪い:['近ごろの着順','調子の上向き']};
function near(p,r,causes){
  const c=causes[Math.floor(r()*causes.length)],q={...START,...p,off:[...(p.off||[])]},L=(NEAR[c.name]||[]).map(n=>BASE.indexOf(n)).filter(j=>j>0);
  if(c.kind==='種類'&&L.length&&r()<.6){const j=L[Math.floor(r()*L.length)];q.off=q.off.includes(j)?q.off.filter(x=>x!==j):[...q.off,j].sort((a,b)=>a-b);return q}
  const k=(c.kind==='種類'?['scale','lam']:['scale','g2','g3'])[Math.floor(r()*(c.kind==='種類'?2:3))],[lo,hi]=RANGE[k];q[k]=+clamp(q[k]*Math.exp((r()-.5)*1.2),lo,hi).toPrecision(4);return q}
export function mutate(p,r,causes=[]){
  if(causes.length&&p.type!=='時間'&&r()<.5)return near(p,r,causes);
  if(p.type==='時間'){const q={...TSTART,...p},ks=Object.keys(TRANGE),k=ks[Math.floor(r()*ks.length)],[lo,hi]=TRANGE[k];q[k]=+clamp(q[k]*Math.exp((r()-.5)*1.4),lo,hi).toPrecision(4);return q}
  const q={...START,...p,off:[...(p.off||[])]},keys=Object.keys(RANGE),k=keys[Math.floor(r()*keys.length)],c=r();
  if(c<.1)q.wet=!q.wet;else if(c<.35){const j=1+Math.floor(r()*(B-1));q.off=q.off.includes(j)?q.off.filter(x=>x!==j):[...q.off,j].sort((a,b)=>a-b)}
  else{const [lo,hi]=RANGE[k];q[k]=k==='depth'?clamp(q.depth+(r()<.5?-1:1),lo,hi):+clamp(q[k]*Math.exp((r()-.5)*1.2),lo,hi).toPrecision(4)}
  return q}
// 何を変えたかを、短い言葉で
const SAY={scale:'初めの重みの強さ',lam:'初めの重みの信じ方',g2:'2着の決まり方',g3:'3着の決まり方',depth:'学ぶ着順の数',deep:'4着より後ろから学ぶ強さ',keep:'選手ごとの差の信じ方'},TSAY={sc:'タイムのばらつき',tail:'大きく遅れる人の割合',lam:'タイムの差の信じ方'};
export function whatChanged(a,b){
  const T=b.type==='時間',A={...(T?TSTART:START),...a},Z={...(T?TSTART:START),...b},n=v=>String(+(+v).toPrecision(3)),out=[];
  for(const [k,name] of Object.entries(T?TSAY:SAY))if(A[k]!==Z[k])out.push(name+' '+n(A[k])+'→'+n(Z[k]));
  if(!T){if(A.wet!==Z.wet)out.push('濡れた走路を'+(Z.wet?'分けて学ぶ':'分けずに学ぶ'));const x=A.off||[],y=Z.off||[];for(const j of y)if(!x.includes(j))out.push('「'+BASE[j]+'」を使わない');for(const j of x)if(!y.includes(j))out.push('「'+BASE[j]+'」を使う')}
  return out.join('、')||'初めの値に戻す'}
// 変えたことの点検（6.43.0。現状評価 → 改善 → 計画 → 実行）：入れ替えたあと、外した前の組にも同じレースを予想させ続け、新しい結果だけで比べる。
//  外れ具合の差の合計が log20（20対1の確かさ）を超えたら、レース数を待たずに決める。前の方が良ければ、前の組に戻す。1レースごとに見ても、まちがって戻す見込みは20回に1回まで
export const SURE=Math.log(20),POSTS=6;
const idOf=p=>JSON.stringify(p);
// 組を合わせた予想。よく当たっている組ほど重く使う（外れ具合の合計で決める）
export class Brain{
  constructor(params=SEEDS,pens=[],posts=[]){this.team=params.map((p,i)=>({...fresh(p),pen:pens[i]||0,losses:[]}));
    // 点検中のものは、前の組を初めから走らせ直して、入れ替えたあとの分だけを数え直す
    this.posts=posts.map(x=>x.done?{...x}:{...x,q:0,n:0,old:{...fresh(x.from),pen:x.pen||0,losses:[]}});this.done=[];this.steps=[];this.rounds=0;this.changes=0}
  // 終わったレースを、記録の順に足す。d.at(keep)＝その寄せ方での数の表
  step(s){const got=new Map();for(const m of this.team){const l=walk(m,s);if(l!=null){m.losses.push(l);got.set(m,l)}}this.steps.push(s);this.check(s,got)}
  check(s,got){for(const x of this.posts){if(x.done)continue;const l=walk(x.old,s);if(l==null)continue;x.old.losses.push(l);if(x.old.losses.length<=x.since)continue;
    const now=this.team.find(m=>idOf(m.p)===idOf(x.to)),end=state=>{x.done=true;x.state=state;delete x.old};if(!now){end('入れ替わり済み');continue}
    x.n++;x.q+=got.get(now)-l;if(x.q>SURE){this.team[this.team.indexOf(now)]=x.old;this.changes++;end('悪い')}else if(x.q<-SURE)end('良い')}}
  // 新しい入れ替えを点検に加える。点検中は新しい方から POSTS 件まで（計算が重くならないように）
  watch(old,p,text){this.posts.push({since:this.done.length,text,from:old.p,to:p,pen:old.pen,q:0,n:0,done:false,old});const W=this.posts.filter(x=>!x.done);if(W.length>POSTS)this.posts.splice(this.posts.indexOf(W[0]),1);const D=this.posts.filter(x=>x.done);if(D.length>2*POSTS)this.posts.splice(this.posts.indexOf(D[0]),1)}
  get checks(){return this.posts.map(({old,...x})=>x)}
  add(d){this.step({d});this.done.push(d)}
  more(d,finish){this.step({d,more:finish})}
  // pen＝割引：何回も試すと、たまたま良く見える組が混じる。試した回数の分だけ、評価を割り引く（6.28.0）
  weights(){const L=this.team.map(m=>m.loss+m.pen),b=Math.min(...L),w=L.map(l=>Math.exp(-(l-b)*.5)),t=w.reduce((a,x)=>a+x,0);return w.map(x=>x/t)}
  predict(d){const W=this.weights(),P=new Map();let t=0;this.team.forEach((m,i)=>{if(!fits(m.p,d))return;t+=W[i];for(const [k,p] of probs(m,d))P.set(k,(P.get(k)||0)+W[i]*p)});for(const [k,p] of P)P.set(k,p/t);return [...P].map(([k,p])=>({k,p})).sort((a,b)=>b.p-a.p)}
  // メタループ1回：いまの組を少し変えたものを、全部の記録で試す。前の2/3と、使っていない後ろの1/3の両方で、いちばん弱い組より良ければ入れ替える。
  // 記録が増えると1回が長くなるので、少しずつ進められる形（*trial）にしておく。サーバーでは合間にほかの仕事をはさむ（index.mjs）
  *trial(causes=[]){
    if(this.done.length<LOOP_FROM)return null;
    const r=rng(this.done.length*7919+this.rounds*104729+13);this.rounds++;
    const base=this.team[Math.floor(r()*this.team.length)].p,p=mutate(base,r,causes);if(this.team.some(m=>JSON.stringify(m.p)===JSON.stringify(p)))return null;
    const m=fresh(p),losses=[];for(let i=0;i<this.steps.length;i++){const l=walk(m,this.steps[i]);if(l!=null)losses.push(l);if(i%20===19)yield}
    m.losses=losses;m.pen=Math.log(1+this.rounds);const N=losses.length,cut=Math.floor(N*2/3),sum=(a,x,y)=>a.slice(x,y).reduce((s,v)=>s+v,0);
    // 入れ替えは、同じ作り方どうしで。少ない結果で片方の作り方を全部捨てないように、席を分けておく（使う重さは、当たり方で決まる）
    const kind=q=>q.type||'着順',peers=this.team.filter(q=>kind(q.p)===kind(p)),worst=peers.reduce((a,b)=>b.loss+b.pen>a.loss+a.pen?b:a),good=m.loss+m.pen<worst.loss+worst.pen&&sum(losses,0,cut)<sum(worst.losses,0,cut)&&sum(losses,cut)<sum(worst.losses,cut);
    if(!good)return null;if(peers.length<SEATS[kind(p)])this.team.push(m);else{this.team[this.team.indexOf(worst)]=m;this.watch(worst,p,whatChanged(base,p))}this.changes++;return m;
  }
  loop(causes){const g=this.trial(causes);for(;;){const x=g.next();if(x.done)return x.value}}
  get params(){return this.team.map(m=>m.p)}
  get pens(){return this.team.map(m=>+m.pen.toFixed(3))}
  // どの項目を重く見ているか（いちばん当たっている組）
  // 時間の模型を、どれだけ重く使っているか
  get timeShare(){const W=this.weights();return this.team.reduce((a,m,i)=>a+(m.p.type==='時間'?W[i]:0),0)}
  top(n=6){const L=this.team.filter(m=>m.p.type!=='時間');if(!L.length)return [];const m=L.reduce((a,b)=>b.loss+b.pen<a.loss+a.pen?b:a);return BASE.map((name,j)=>({name,w:m.mu[j]})).sort((a,b)=>Math.abs(b.w)-Math.abs(a.w)).slice(0,n)}
}

// ── 買い目（6.28.0から、1レース目から出す）：オッズは見ない（6.30.0、利用者の指示）。
//  穴＝自分の予想で「約14回に1回」より来にくい組（予想どおりなら、およそ10倍以上になる来にくさ）。その中で、来やすい順に1〜3点。2点目からは、来る見込み5％以上だけ。
//  これらの数は変数。結果と払戻がたまると、回収率が上がる値へ自動で変わる（下の Kaikata）。固定は1点100円だけ
// 6.41.0：2点目からの条件を5％→4.5％に。46レースの締切前の予想で、1・2・3点が19・10・17レースに分かれ、当たる見込みは4.0→4.8回（実際は4→7回）
export const BUY={ana:14,addMin:.045,cap:3};
const BUYR={ana:[14,60],addMin:[.01,.07],cap:[1,3]}; // 穴専用なので、14回に1回より来やすい組へは広げない
export function picks(P,b=BUY){ // P：[{k,p}]、来やすい順
  const L=P.filter(x=>x.p<=1/b.ana);return (L.length?L:P.slice(-1)).slice(0,b.cap).filter((x,i)=>i===0||x.p>=b.addMin).map(x=>({k:x.k,p:+x.p.toFixed(5)}));
}
// 買い方のメタループ：今の決め方を少し変えて、終わった全部のレースで買い直してみる。回収率が、偶然では説明しにくいほど良いときだけ入れ替える。
// 何回も試すと、たまたま良く見えるものが混じる。だから、試した回数が増えるほど、入れ替えの基準を上げる（√(2×log 回数)）
//  6.41.0：ただし、同じような決め方を何度試しても、新しい試しではない。決め方どうしの似かたから「中身のちがう試しは何通り分か」を出し、回数はそこまでで数え止める。
//  前は2,196回をそのまま数えて基準が3.9になり、どんなに良い決め方でも入れ替えられなかった（中身のちがう試しは約10通り分）
export function chigai(rows,n=60){
  const N=rows.length;if(N<2)return 1;const r=rng(N*31+7),Z=[];
  for(let i=0;i<n;i++){const b=Object.fromEntries(Object.entries(BUYR).map(([k,[lo,hi]])=>[k,k==='cap'?1+Math.floor(r()*3):lo*(hi/lo)**r()])),g=Kaikata.run(b,rows).map(x=>x.g-x.s),m=mean(g),s=Math.sqrt(mean(g.map(v=>(v-m)**2)));if(s>0)Z.push(g.map(v=>(v-m)/s))}
  if(Z.length<2)return 1;let q=0,c=0;for(let i=0;i<Z.length;i++)for(let j=i+1;j<Z.length;j++){let t=0;for(let k=0;k<N;k++)t+=Z[i][k]*Z[j][k];q+=(t/N)**2;c++}
  // 少なく見積もって基準を甘くしないように、出てきた通り数の3倍で数え止める
  return 3*Z.length/(1+(Z.length-1)*q/c);
}
const buyChanged=(a,b)=>[a.ana!==b.ana&&'穴とみなす境目 約'+Math.round(a.ana)+'→'+Math.round(b.ana)+'回に1回',a.addMin!==b.addMin&&'2点目からの条件 '+(100*a.addMin).toFixed(1)+'→'+(100*b.addMin).toFixed(1)+'％',a.cap!==b.cap&&'点数の上限 '+a.cap+'→'+b.cap+'点'].filter(Boolean).join('、');
export class Kaikata{
  constructor(b,o={}){this.b={...BUY,...(b||{})};this.rounds=o.rounds||0;this.changes=o.changes||0;this.posts=(o.posts||[]).map(x=>({...x}))}
  // 入れ替えに要る、差のはっきり度
  need(rows){if(this._k?.n!==rows.length)this._k={n:rows.length,v:chigai(rows)};return Math.sqrt(2*Math.log(1+Math.min(this.rounds,this._k.v)))}
  static run(b,rows){return rows.map(r=>{const L=picks(r.P,b);return {L,s:100*L.length,g:L.some(x=>x.k===r.k)?r.pay:0}})}
  // 2つの決め方を同じレースで比べる：回収率・差のはっきり度（z＞0なら C が良い）・入れ替えで変わる買い目が、もともと当たる見込みは何回分か
  static compare(A,C){const N=A.length,roi=L=>{const s=L.reduce((a,x)=>a+x.s,0);return s?L.reduce((a,x)=>a+x.g,0)/s:0},ra=roi(A),rc=roi(C);let hope=0;A.forEach((x,i)=>{const a=new Set(x.L.map(t=>t.k)),b=new Set(C[i].L.map(t=>t.k));for(const t of x.L)if(!b.has(t.k))hope+=t.p;for(const t of C[i].L)if(!a.has(t.k))hope+=t.p});
    const sa=mean(A.map(x=>x.s)),sc=mean(C.map(x=>x.s)),R=(ra+rc)/2,z=A.map((x,i)=>(C[i].g-R*C[i].s)/sc-(x.g-R*x.s)/sa),m=mean(z),se=Math.sqrt(mean(z.map(x=>(x-m)**2))/N);return {ra,rc,hope,z:se>0?m/se:0}}
  // 変えたことの点検（6.43.0）：入れ替えたあとの新しいレースだけで、前の決め方と比べる。はっきり悪ければ、前の決め方に戻す
  check(rows){const x=this.posts.at(-1);if(!x||x.done)return null;if(JSON.stringify(x.to)!==JSON.stringify(this.b)){x.done=true;x.state='入れ替わり済み';return null}
    const R=rows.slice(x.since);x.n=R.length;if(x.n<2)return null;const v=Kaikata.compare(Kaikata.run(x.from,R),Kaikata.run(x.to,R));if(v.hope<3||Math.abs(v.z)<2)return null;
    x.done=true;x.state=v.z>0?'良い':'悪い';if(v.z<0){this.b=x.from;this.changes++}return x}
  loop(rows){
    this.check(rows);const N=rows.length;if(N<LOOP_FROM)return null;const r=rng(N*6151+this.rounds*92821+7),keys=Object.keys(BUYR),c={...this.b};this.rounds++;
    for(let i=0,n=1+Math.floor(r()*2);i<n;i++){const k=keys[Math.floor(r()*keys.length)],[lo,hi]=BUYR[k];c[k]=k==='cap'?1+Math.floor(r()*3):+(r()<.35?lo*(hi/lo)**r():clamp(c[k]*Math.exp((r()-.5)*.8),lo,hi)).toPrecision(3)} // ときどき、遠くの値も試す
    const A=Kaikata.run(this.b,rows),C=Kaikata.run(c,rows),roi=L=>{const s=L.reduce((a,x)=>a+x.s,0);return s?L.reduce((a,x)=>a+x.g,0)/s:0},ra=roi(A),rc=roi(C);if(!(rc>ra))return null;
    // 入れ替えで変わる買い目が、もともと当たる見込みは何回分か。3回分に足りなければ、当たりが無くても「だめ」とは言えない
    let hope=0;A.forEach((x,i)=>{const a=new Set(x.L.map(t=>t.k)),b=new Set(C[i].L.map(t=>t.k));for(const t of x.L)if(!b.has(t.k))hope+=t.p;for(const t of C[i].L)if(!a.has(t.k))hope+=t.p});if(hope<3)return null;
    const sa=mean(A.map(x=>x.s)),sc=mean(C.map(x=>x.s)),z=A.map((x,i)=>(C[i].g-rc*C[i].s)/sc-(x.g-ra*x.s)/sa),se=Math.sqrt(mean(z.map(x=>x*x))/N),cut=Math.floor(N/2);
    if(!(se>0)||(rc-ra)/se<Math.max(1.6,this.need(rows))||roi(C.slice(0,cut))<roi(A.slice(0,cut))||roi(C.slice(cut))<roi(A.slice(cut)))return null;
    this.posts=[...this.posts,{since:N,text:buyChanged(this.b,c),from:this.b,to:c,n:0,done:false}].slice(-POSTS);this.b=c;this.changes++;return {b:c,from:ra,to:rc};
  }
}
// 予想の力：来た組につけていた見込みが、でたらめ（どの組も同じ）の何倍だったか（平均）。1倍なら、でたらめと同じ
export function power(rows){const U=rows.filter(r=>r.p>0&&r.m>1);return U.length?{n:U.length,times:Math.exp(mean(U.map(r=>Math.log(Math.max(FLOOR,r.p)*r.m))))}:null}
