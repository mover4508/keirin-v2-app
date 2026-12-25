// オートレースの予想（6.29.0で、本物のデータの形に合わせて作り直した）。オッズ（市場）は予想に使わない。買い目を選ぶときと、点数をつけるときだけ使う。
// ・土台：試走タイム＋その人の「試走と本番の差」（走路ごと。過去走から出す）で、ハンデの分だけ長く走ったときのゴールまでの時間を出す。
// ・そこに、同じ走路の平均タイム・スタート・格付け・近ごろの着順などを足し、重みは着順（7着まで）から学ぶ。
//   学び方は競輪の統計の模型（core/stat.mjs）と同じベイズの逐次更新：初めの重みを持ち、結果の分だけ動かす。少ないレースでも大きく振れない。
// ・変数のちがう予想を何組も並べ、当たっている組ほど重く使う（メタループ。組は、試して良かったものに入れ替わり続ける）。
export const BASE=['ゴール時間（試走）','ゴール時間（同じ走路の平均）','前からのスタート','内側','スタートの早さ','格付け','近ごろの着順','3着までに入る割合','その走路の2連対率','最高タイム','今日の試走の良さ','通算の勝率','年齢','休み','事故の少なさ','調子の上向き'];
const PRIOR=[1,.15,.05,.04,.1,.15,.1,.1,.05,.05,0,.05,0,0,.03,.04];
const LAM=[5,10,20,30,12,12,12,12,15,15,15,15,30,30,30,20]; // 初めの重みをどれだけ信じるか（大きいほど動きにくい）
const B=BASE.length,WET=[0,1,2,4,8,10],D=B+WET.length; // 濡れた走路（湿・斑）だけの、重みのずれ
// 試走と本番の差（100mあたり秒）と、そのばらつき。12/25の本物の過去走99走で測った初めの値。過去走がたまるほど、実際の値に近づく
export const GAP0={良:{m:.092,sd:.023},湿:{m:.087,sd:.036},斑:{m:.077,sd:.038}};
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
  constructor(){this.s=Object.fromEntries(Object.entries(GAP0).map(([k,v])=>[k,{n:30,sum:v.m*30,sq:30*(v.sd**2+v.m**2),tn:10,tsum:10*({良:3.48,湿:3.74,斑:3.52}[k])}]))}
  add(x){const e=this.s[x[7]];if(!e||!(x[4]>2.9&&x[5]>2.9&&x[5]<4.6))return;const g=x[5]-x[4];if(Math.abs(g)>.35)return;e.n++;e.sum+=g;e.sq+=g*g;e.tn++;e.tsum+=x[5]}
  get(){return Object.fromEntries(Object.entries(this.s).map(([k,e])=>{const m=e.sum/e.n;return [k,{m,sd:Math.sqrt(Math.max(1e-6,e.sq/e.n-m*m)),t:e.tsum/e.tn,n:e.n-30}]}))}
}
// レースを数の表に：n（車番）・X（人×項目）。d＝derive の値、gaps＝走路ごとの差（どちらも予想した時点のもの）
export function features(race,keep=START.keep){
  const R=race.riders.filter(r=>!r.gone),dist=race.distance||3100,kind=kindOf(race.track),G=race.gaps?.[kind]||{...GAP0[kind],t:null};
  const far=h=>(dist+(h||0))/100,beta=Math.max(.012,G.sd*.9)*dist/100*Math.sqrt(6)/Math.PI; // 秒のばらつきを、着順の決まり方の目盛りに直す
  const gap=r=>{const d=r.d;const p=kind==='良'&&r.dev!=null?.5*r.dev+.5*G.m:G.m;return d&&d.gapN?(d.gapSum+keep*p)/(d.gapN+keep):p};
  const goal=(t,h)=>ok(t)?t*far(h)/beta:null,wetRate=r=>kind==='良'?r.good2:r.wet2;
  const base=[
    centered(R.map(r=>goal(r.trial!=null?r.trial+gap(r):null,r.hande)),-1,6),centered(R.map(r=>goal(r.d?.race??(kind==='良'?r.aveRace:null),r.hande)),-1,6),
    centered(R.map(r=>(r.hande||0)/10),-1,5),R.map(r=>-R.filter(x=>(x.hande||0)===(r.hande||0)&&x.n<r.n).length),
    zs(R.map(r=>r.d?.st??r.st),-1),zs(R.map(r=>{const g=gradeOf(r.rank);return g!=null?Math.log(8+g):null}),-1),zs(R.map(r=>r.d?.form),-1),zs(R.map(r=>r.top3)),zs(R.map(wetRate)),
    centered(R.map(r=>goal(r.best,r.hande)),-1,6),centered(R.map(r=>r.trial!=null&&r.d?.trialAve!=null?(r.trial-r.d.trialAve)/G.sd:null),-1,3),zs(R.map(r=>r.win1)),zs(R.map(r=>r.age),-1),
    zs(R.map(r=>r.d?.rest!=null?Math.log(1+r.d.rest):null),-1),zs(R.map(r=>r.d?.acc),-1),zs(R.map(r=>r.d?.trend))];
  const wet=kind!=='良';return {n:R.map(r=>r.n),wet,X:R.map((_,i)=>[...base.map(c=>c[i]),...WET.map(j=>wet?base[j][i]:0)])};
}
// 1組の予想：重みの平均 mu と精度 P
export function fresh(p=START){const q={...START,...p},on=[...Array(D).keys()].map(j=>!q.off.includes(j<B?j:WET[j-B])&&(j<B||q.wet));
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
function solve(H,g){const n=g.length,L=H.map(r=>Float64Array.from(r)),x=Float64Array.from(g);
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
// 1段：レースの結果（予想してから学ぶ）か、後から届いた4着より後ろ（more）。外れ具合を返す
function walk(m,s){const F=see(m,s.d);if(s.more){learn(m,F,s.more,3);return null}const l=lossOf(trioProbs(strength(m,F),F.n,m.p).get(s.d.k));m.loss+=l;m.n++;learn(m,F,s.d.finish);return l}
// 記録の順に、「予想してから、結果で直す」をくり返す。未来の結果は使わない
export function replay(p,steps){const m=fresh(p),losses=[];for(const s of steps){const l=walk(m,s.d?s:{d:s});if(l!=null)losses.push(l)}return {m,losses}}

// 決まった順番で出る乱数（同じ記録なら、いつでも同じ答えになる）
export const rng=seed=>{let a=seed>>>0;return ()=>{a=a+0x6D2B79F5>>>0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}};
export const SEEDS=[START,{...START,lam:.4},{...START,lam:2.5},{...START,scale:.7},{...START,scale:1.4},{...START,wet:false}];
export const TEAM=9,LOOP_FROM=10; // 並べる組の数、入れ替えを始めるレース数（試した回数の分だけ割り引くので、少ないうちから回してよい）
export function mutate(p,r){const q={...START,...p,off:[...(p.off||[])]},keys=Object.keys(RANGE),k=keys[Math.floor(r()*keys.length)],c=r();
  if(c<.1)q.wet=!q.wet;else if(c<.35){const j=1+Math.floor(r()*(B-1));q.off=q.off.includes(j)?q.off.filter(x=>x!==j):[...q.off,j].sort((a,b)=>a-b)}
  else{const [lo,hi]=RANGE[k];q[k]=k==='depth'?clamp(q.depth+(r()<.5?-1:1),lo,hi):+clamp(q[k]*Math.exp((r()-.5)*1.2),lo,hi).toPrecision(4)}
  return q}
// 組を合わせた予想。よく当たっている組ほど重く使う（外れ具合の合計で決める）
export class Brain{
  constructor(params=SEEDS,pens=[]){this.team=params.map((p,i)=>({...fresh(p),pen:pens[i]||0,losses:[]}));this.done=[];this.steps=[];this.rounds=0;this.changes=0}
  // 終わったレースを、記録の順に足す。d.at(keep)＝その寄せ方での数の表
  step(s){for(const m of this.team){const l=walk(m,s);if(l!=null)m.losses.push(l)}this.steps.push(s)}
  add(d){this.step({d});this.done.push(d)}
  more(d,finish){this.step({d,more:finish})}
  // pen＝割引：何回も試すと、たまたま良く見える組が混じる。試した回数の分だけ、評価を割り引く（6.28.0）
  weights(){const L=this.team.map(m=>m.loss+m.pen),b=Math.min(...L),w=L.map(l=>Math.exp(-(l-b)*.5)),t=w.reduce((a,x)=>a+x,0);return w.map(x=>x/t)}
  predict(d){const W=this.weights(),P=new Map();this.team.forEach((m,i)=>{const F=see(m,d);for(const [k,p] of trioProbs(strength(m,F),F.n,m.p))P.set(k,(P.get(k)||0)+W[i]*p)});return [...P].map(([k,p])=>({k,p})).sort((a,b)=>b.p-a.p)}
  // メタループ1回：いまの組を少し変えたものを、全部の記録で試す。前の2/3と、使っていない後ろの1/3の両方で、いちばん弱い組より良ければ入れ替える。
  // 記録が増えると1回が長くなるので、少しずつ進められる形（*trial）にしておく。サーバーでは合間にほかの仕事をはさむ（index.mjs）
  *trial(){
    if(this.done.length<LOOP_FROM)return null;
    const r=rng(this.done.length*7919+this.rounds*104729+13);this.rounds++;
    const base=this.team[Math.floor(r()*this.team.length)].p,p=mutate(base,r);if(this.team.some(m=>JSON.stringify(m.p)===JSON.stringify(p)))return null;
    const m=fresh(p),losses=[];for(let i=0;i<this.steps.length;i++){const l=walk(m,this.steps[i]);if(l!=null)losses.push(l);if(i%20===19)yield}
    m.losses=losses;m.pen=Math.log(1+this.rounds);const N=losses.length,cut=Math.floor(N*2/3),sum=(a,x,y)=>a.slice(x,y).reduce((s,v)=>s+v,0);
    const worst=this.team.reduce((a,b)=>b.loss+b.pen>a.loss+a.pen?b:a),good=m.loss+m.pen<worst.loss+worst.pen&&sum(losses,0,cut)<sum(worst.losses,0,cut)&&sum(losses,cut)<sum(worst.losses,cut);
    if(!good)return null;if(this.team.length<TEAM)this.team.push(m);else this.team[this.team.indexOf(worst)]=m;this.changes++;return m;
  }
  loop(){const g=this.trial();for(;;){const x=g.next();if(x.done)return x.value}}
  get params(){return this.team.map(m=>m.p)}
  get pens(){return this.team.map(m=>+m.pen.toFixed(3))}
  // どの項目を重く見ているか（いちばん当たっている組）
  top(n=6){const m=this.team.reduce((a,b)=>b.loss+b.pen<a.loss+a.pen?b:a);return BASE.map((name,j)=>({name,w:m.mu[j]})).sort((a,b)=>Math.abs(b.w)-Math.abs(a.w)).slice(0,n)}
}

// ── 買い目（6.28.0から、1レース目から出す。競輪の6.25.0と同じ決め方）：穴（およそ10倍以上）の中で、来やすい順に1〜3点。2点目からは、来る見込み5％以上だけ。
//  大穴（およそ45倍以上）で、100円あたりの見込みが60円以上の組があれば、いちばん来やすい1つを必ず入れる。
//  6.29.0：これらの数は変数。結果がたまると、回収率が上がる値へ自動で変わる（下の Kaikata）。固定は1点100円だけ
export const BUY={anaMin:10,addMin:.05,cap:3,bigFrom:45,bigMin:.6};
const BUYR={anaMin:[10,30],addMin:[.01,.15],cap:[1,3],bigFrom:[30,120],bigMin:[.3,1.5]}; // 穴専用なので、10倍より下へは広げない
export function picks(P,odds,b=BUY){
  if(!(odds?.length||odds?.size))return [];const O=odds instanceof Map?odds:new Map(odds.map(o=>[o.k,o.o])),L=P.filter(x=>O.get(x.k)>=b.anaMin),pool=L.length?L:P.filter(x=>O.has(x.k)).slice(-1);
  const L2=pool.slice(0,b.cap).filter((x,i)=>i===0||x.p>=b.addMin),big=L.find(x=>O.get(x.k)>=b.bigFrom&&x.p*O.get(x.k)>=b.bigMin);
  if(big&&!L2.includes(big)){if(L2.length>=b.cap)L2.pop();L2.push(big)}
  return L2.map(x=>({k:x.k,p:+x.p.toFixed(5),o:O.get(x.k)}));
}
// 買い方のメタループ：今の決め方を少し変えて、終わった全部のレースで買い直してみる。回収率が、偶然では説明しにくいほど良いときだけ入れ替える。
// 何回も試すと、たまたま良く見えるものが混じる。だから、試した回数が増えるほど、入れ替えの基準を上げる（√(2×log 回数)）
export class Kaikata{
  constructor(b,o={}){this.b={...BUY,...(b||{})};this.rounds=o.rounds||0;this.changes=o.changes||0}
  static run(b,rows){return rows.map(r=>{const L=picks(r.P,r.odds,b);return {L,s:100*L.length,g:L.some(x=>x.k===r.k)?r.pay:0}})}
  loop(rows){
    const N=rows.length;if(N<LOOP_FROM)return null;const r=rng(N*6151+this.rounds*92821+7),keys=Object.keys(BUYR),c={...this.b};this.rounds++;
    for(let i=0,n=1+Math.floor(r()*2);i<n;i++){const k=keys[Math.floor(r()*keys.length)],[lo,hi]=BUYR[k];c[k]=k==='cap'?1+Math.floor(r()*3):+(r()<.35?lo*(hi/lo)**r():clamp(c[k]*Math.exp((r()-.5)*.8),lo,hi)).toPrecision(3)} // ときどき、遠くの値も試す
    const A=Kaikata.run(this.b,rows),C=Kaikata.run(c,rows),roi=L=>{const s=L.reduce((a,x)=>a+x.s,0);return s?L.reduce((a,x)=>a+x.g,0)/s:0},ra=roi(A),rc=roi(C);if(!(rc>ra))return null;
    // 入れ替えで変わる買い目が、もともと当たる見込みは何回分か。3回分に足りなければ、当たりが無くても「だめ」とは言えない
    let hope=0;A.forEach((x,i)=>{const a=new Set(x.L.map(t=>t.k)),b=new Set(C[i].L.map(t=>t.k));for(const t of x.L)if(!b.has(t.k))hope+=t.p;for(const t of C[i].L)if(!a.has(t.k))hope+=t.p});if(hope<3)return null;
    const sa=mean(A.map(x=>x.s)),sc=mean(C.map(x=>x.s)),z=A.map((x,i)=>(C[i].g-rc*C[i].s)/sc-(x.g-ra*x.s)/sa),se=Math.sqrt(mean(z.map(x=>x*x))/N),cut=Math.floor(N/2);
    if(!(se>0)||(rc-ra)/se<Math.max(1.6,Math.sqrt(2*Math.log(1+this.rounds)))||roi(C.slice(0,cut))<roi(A.slice(0,cut))||roi(C.slice(cut))<roi(A.slice(cut)))return null;
    this.b=c;this.changes++;return {b:c,from:ra,to:rc};
  }
}
// オッズから見た来やすさ（予想の点数をつけるときだけ使う）
export const market=odds=>{const t=odds.reduce((a,o)=>a+1/o.o,0);return new Map(odds.map(o=>[o.k,1/o.o/t]))};
// 予想の点数：でたらめを0点、オッズを100点とする
export function score(rows){const U=rows.filter(r=>r.p>0&&r.q>0&&r.m>1);if(!U.length)return null;const a=U.reduce((s,r)=>s+Math.log(r.m)+Math.log(Math.max(FLOOR,r.p)),0),b=U.reduce((s,r)=>s+Math.log(r.m)+Math.log(r.q),0);return b>0?{n:U.length,points:Math.round(100*a/b)}:null}
