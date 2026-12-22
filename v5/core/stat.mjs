// 統計の模型（5.16.0）：市場（オッズ・人気・票数）を使わずに、出走表の項目と過去の着順から、確率と統計で予想する。
// 1段目：選手の強さ＝項目の重み付きの和（レースの中で標準化）。着順全体を「1着を選ぶ→残りから2着を選ぶ…」の順位ロジット（プラケット・ルース）で表し、
//        重みをベイズの逐次更新（正規分布の事前→結果ごとにラプラス近似で事後へ）で学ぶ。着順が無い結果は、上位3人の6通りの順で重み付けする。
// 2段目：強さから出した組の確率を、確率の鋭さ（τ）とラインの結びつき（同じラインの組・ライン全員）で直す。これもベイズの逐次更新。
// どの予想も、その時点より前の結果だけで学ぶ（再現しても同じ値）。数値はすべて変数（engines.mjs の defaults.stat）。
import {venueOf} from './venues.mjs';

// 競輪場の都道府県（選手の府県の頭2文字と比べて「地元」を見る）。外部の項目④
export const PREF={函館:'北海',青森:'青森',いわき平:'福島',弥彦:'新潟',前橋:'群馬',取手:'茨城',宇都宮:'栃木',大宮:'埼玉',西武園:'埼玉',京王閣:'東京',立川:'東京',松戸:'千葉',千葉:'千葉',
  川崎:'神奈',平塚:'神奈',小田原:'神奈',伊東:'静岡',伊東温泉:'静岡',静岡:'静岡',名古屋:'愛知',岐阜:'岐阜',大垣:'岐阜',豊橋:'愛知',富山:'富山',松阪:'三重',四日市:'三重',福井:'福井',
  奈良:'奈良',向日町:'京都',和歌山:'和歌',岸和田:'大阪',玉野:'岡山',広島:'広島',防府:'山口',高松:'香川',小松島:'徳島',高知:'高知',松山:'愛媛',小倉:'福岡',久留米:'福岡',
  武雄:'佐賀',佐世保:'長崎',別府:'大分',熊本:'熊本'};
export const STAT_FEATURES=['得点','勝率','2連対率','3連対率','級班','予想の印','ギア','年齢','直近の着','近走の平均','S率','B率','自力の割合','期',
  '逃','追','ライン先頭','番手','ラインの人数','単騎','ラインの得点','地元','逃×333バンク','逃×強風'];
const D=STAT_FEATURES.length,BIN=new Set([14,15,16,17,19,21,22,23]);
// 選手ごとの項目（レースの中で標準化。0/1の項目は平均を引くだけ。欠けた値は平均＝0）
export function statFeatures(race,weather){
  const R=race.riders,v=venueOf(race.venue),home=PREF[race.venue]||PREF[v.name],wind=weather?.wind;
  const lineScore=new Map();for(const x of R){if(x.score==null)continue;const a=lineScore.get(x.line)||[];a.push(x.score);lineScore.set(x.line,a)}
  const raw=R.map(x=>{const t=(x.nige??0)+(x.makuri??0),a=t+(x.sashi??0)+(x.marker??0),rec=(x.recent||[]).filter(n=>n>0),ls=lineScore.get(x.line)||[];
    return [x.score,x.win,x.top2,x.top3,x.clsRank,x.mark,x.gear,x.age,x.form,rec.length?rec.reduce((p,q)=>p+q,0)/rec.length:null,(x.S??0)/((x.starts??0)+1),(x.B??0)/((x.starts??0)+1),(t+.5)/(a+1),x.term,
      x.style==='逃'?1:0,x.style==='追'?1:0,x.linePos===1&&(x.lineSize??1)>1?1:0,x.linePos===2?1:0,x.lineSize??1,(x.lineSize??1)===1?1:0,ls.length?ls.reduce((p,q)=>p+q,0)/ls.length:null,
      home&&x.pref&&String(x.pref).slice(0,2)===home?1:0,x.style==='逃'&&v.bank!=null&&v.bank<=335?1:0,x.style==='逃'&&wind!=null&&wind>=4?1:0]});
  const X=R.map(()=>new Float64Array(D));
  for(let k=0;k<D;k++){const vals=raw.map(x=>x[k]).filter(x=>x!=null&&Number.isFinite(x));if(!vals.length)continue;
    const m=vals.reduce((p,q)=>p+q,0)/vals.length,sd=Math.sqrt(vals.reduce((p,q)=>p+(q-m)**2,0)/vals.length);
    raw.forEach((x,i)=>{const val=x[k];X[i][k]=val==null||!Number.isFinite(val)?0:BIN.has(k)?val-m:sd>0?(val-m)/sd:0})}
  return X;
}
// ── 小さな線形代数（コレスキー分解で解く）
const zeros=n=>new Float64Array(n),mat=(n,a=0)=>Array.from({length:n},(_,i)=>{const r=zeros(n);r[i]=a;return r});
// 作業用の置き場は大きさごとに1つを使い回す（1レースで何十回も解くため）
const LB=new Map();
function solve(A,b){const n=b.length;let L=LB.get(n);if(!L)LB.set(n,L=mat(n));
  for(let i=0;i<n;i++){const Li=L[i],Ai=A[i];for(let k=0;k<=i;k++){const Lk=L[k];let s=Ai[k];for(let m=0;m<k;m++)s-=Li[m]*Lk[m];Li[k]=i===k?Math.sqrt(Math.max(s,1e-12)):s/Lk[k]}}
  const y=zeros(n);for(let i=0;i<n;i++){const Li=L[i];let s=b[i];for(let m=0;m<i;m++)s-=Li[m]*y[m];y[i]=s/Li[i]}
  for(let i=n-1;i>=0;i--){let s=y[i];for(let m=i+1;m<n;m++)s-=L[m][i]*y[m];y[i]=s/L[i][i]}return y}
// 順位ロジット：順番 order（添字）の対数尤度。g・H があれば勾配とフィッシャー情報を足す（w は重み）。H は下半分だけ（対称なので、使う前に mirror で写す）
const MU=zeros(D),DEV=zeros(D);
function rankLL(X,th,order,depth,g,H,w,out){
  const n=X.length,u=zeros(n),e=zeros(n),left=[];let ll=0;
  for(let i=0;i<n;i++)if(!out.has(i)){left.push(i);const x=X[i];let v=0;for(let k=0;k<D;k++)v+=th[k]*x[k];u[i]=v}
  const S=Math.min(depth,order.length,left.length-1);
  for(let s=0;s<S;s++){
    const c=order[s],at=left.indexOf(c);if(at<0)break;
    let m=-Infinity,Z=0;for(const i of left)if(u[i]>m)m=u[i];for(const i of left)Z+=e[i]=Math.exp(u[i]-m);
    ll+=u[c]-m-Math.log(Z);
    if(g){MU.fill(0);for(const i of left){const p=e[i]/Z,x=X[i];for(let k=0;k<D;k++)MU[k]+=p*x[k]}
      const xc=X[c];for(let k=0;k<D;k++)g[k]+=w*(xc[k]-MU[k]);
      for(const i of left){const p=w*e[i]/Z,x=X[i];for(let k=0;k<D;k++)DEV[k]=x[k]-MU[k];
        for(let a=0;a<D;a++){const da=p*DEV[a];if(!da)continue;const h=H[a];for(let b=0;b<=a;b++)h[b]+=da*DEV[b]}}}
    left.splice(at,1);
  }
  return ll;
}
const HB=mat(D),clearH=()=>{for(const r of HB)r.fill(0);return HB};
const mirror=H=>{for(let a=1;a<H.length;a++)for(let b=0;b<a;b++)H[b][a]=H[a][b];return H};
const perms3=t=>[[t[0],t[1],t[2]],[t[0],t[2],t[1]],[t[1],t[0],t[2]],[t[1],t[2],t[0]],[t[2],t[0],t[1]],[t[2],t[1],t[0]]];

export class StatModel{
  constructor(o={}){
    this.o={lam:30,lam2:5,lamT:20,newton:3,depth:99,...o};
    this.mu=zeros(D);this.P=mat(D,this.o.lam);                 // 1段目：重みの平均と精度（事前は平均0・精度 lam）
    this.mu2=Float64Array.from([1,0,0]);this.P2=mat(3,this.o.lam2);this.P2[0][0]=this.o.lamT; // 2段目：τ（初め1）・同じラインの組・ライン全員
    this.n=0;
  }
  copy(){const c=Object.create(StatModel.prototype);return Object.assign(c,this,{mu:this.mu.slice(),P:this.P.map(r=>r.slice()),mu2:this.mu2.slice(),P2:this.P2.map(r=>r.slice())})}
  // 組ごとの2段目の項目：［log 1段目の確率, 同じラインの組の数, 3人のラインがそろう］
  trioFeatures(race,combos,p){
    const lineOf=new Map(race.riders.map(x=>[x.n,x.line])),sizeOf=new Map(race.riders.map(x=>[x.n,x.lineSize??1]));
    return combos.map((c,i)=>{let pr=0;for(let a=0;a<3;a++)for(let b=a+1;b<3;b++)if(lineOf.get(c[a])!=null&&lineOf.get(c[a])===lineOf.get(c[b]))pr++;
      return [Math.log(Math.max(p[i],1e-12)),pr,pr===3&&sizeOf.get(c[0])===3?1:0]});
  }
  firstStage(X,combos,idx,out){
    const u=X.map((x,i)=>{if(out.has(i))return -Infinity;let v=0;for(let k=0;k<D;k++)v+=this.mu[k]*x[k];return v}),m=Math.max(...u),e=u.map(v=>Number.isFinite(v)?Math.exp(v-m):0),Z=e.reduce((a,b)=>a+b,0);
    return combos.map(c=>{const t=c.map(n=>idx.get(n));let p=0;for(const [a,b,d] of perms3(t)){const z1=Z-e[a],z2=z1-e[b];if(z1>0&&z2>0)p+=e[a]/Z*e[b]/z1*e[d]/z2}return p});
  }
  probs(ctx){
    const race=ctx.race,X=ctx.statX||(ctx.statX=statFeatures(race,ctx.weather)),idx=new Map(race.riders.map((x,i)=>[x.n,i])),out=new Set((race.scratched||[]).map(n=>idx.get(+n)).filter(i=>i!=null));
    const p=this.firstStage(X,ctx.combos,idx,out),F=this.trioFeatures(race,ctx.combos,p);
    const z=F.map(f=>this.mu2[0]*f[0]+this.mu2[1]*f[1]+this.mu2[2]*f[2]),m=Math.max(...z),e=z.map(v=>Math.exp(v-m)),Z=e.reduce((a,b)=>a+b,0);
    return {q:Float64Array.from(e,v=>v/Z),p,F,X,idx,out};
  }
  // 結果で学ぶ（ベイズの逐次更新）。finish：着順（車番の並び）。無ければ上位3人の組 k だけで学ぶ
  update(ctx,k,finish){
    const {p,F,X,idx,out}=this.probs(ctx),y=ctx.keys.indexOf(k);if(y<0)return;
    const fin=(finish||[]).filter(f=>/^\d+$/.test(String(f.rank))).sort((a,b)=>+a.rank-+b.rank).map(f=>idx.get(+f.n)).filter(i=>i!=null);
    const top=k.split('-').map(Number).map(n=>idx.get(n));
    const like=(th,g,H)=>{if(fin.length>=3)return rankLL(X,th,fin,this.o.depth,g,H,1,out);
      const ps=perms3(top),lls=ps.map(o=>rankLL(X,th,o,3,null,null,1,out)),m=Math.max(...lls),w=lls.map(v=>Math.exp(v-m)),W=w.reduce((a,b)=>a+b,0);
      if(g)ps.forEach((o,i)=>rankLL(X,th,o,3,g,H,w[i]/W,out));return m+Math.log(W)};
    const th=Float64Array.from(this.mu);let H=null;
    // ニュートン法：事前（これまでの平均と精度）とこのレースの尤度の、いちばん高い所を探す
    for(let it=0;it<this.o.newton;it++){const g=zeros(D);H=clearH();like(th,g,H);
      for(let a=0;a<D;a++){let s=0;const P=this.P[a],h=H[a];for(let b=0;b<D;b++)s+=P[b]*(th[b]-this.mu[b]);g[a]-=s;for(let b=0;b<=a;b++)h[b]+=P[b]}
      const st=solve(H,g);for(let a=0;a<D;a++)th[a]+=st[a]}
    {const g=zeros(D);H=clearH();like(th,g,H);mirror(H)}
    for(let a=0;a<D;a++)for(let b=0;b<D;b++)this.P[a][b]+=H[a][b];
    this.mu=th;
    // 2段目
    const v=Float64Array.from(this.mu2);let H2=null;
    const q2=w=>{const z=F.map(f=>w[0]*f[0]+w[1]*f[1]+w[2]*f[2]),m=Math.max(...z),e=z.map(x=>Math.exp(x-m)),Z=e.reduce((a,b)=>a+b,0);return e.map(x=>x/Z)};
    for(let it=0;it<this.o.newton;it++){const q=q2(v),mf=[0,1,2].map(j=>F.reduce((a,f,i)=>a+q[i]*f[j],0)),g=zeros(3);H2=mat(3);
      for(let j=0;j<3;j++)g[j]=F[y][j]-mf[j];
      F.forEach((f,i)=>{for(let a=0;a<3;a++)for(let b=0;b<3;b++)H2[a][b]+=q[i]*(f[a]-mf[a])*(f[b]-mf[b])});
      for(let a=0;a<3;a++){let s=0;for(let b=0;b<3;b++)s+=this.P2[a][b]*(v[b]-this.mu2[b]);g[a]-=s}
      const st=solve(H2.map((r,a)=>r.map((x,b)=>x+this.P2[a][b])),g);for(let a=0;a<3;a++)v[a]+=st[a]}
    for(let a=0;a<3;a++)for(let b=0;b<3;b++)this.P2[a][b]+=H2[a][b];
    this.mu2=v;this.n++;
  }
  // 学んだ重み（画面に出す）：項目ごとの平均と、ばらつき（標準偏差）
  summary(){return {n:this.n,weights:STAT_FEATURES.map((name,k)=>({name,w:this.mu[k],sd:1/Math.sqrt(this.P[k][k])})),tau:this.mu2[0],line:this.mu2[1],lineAll:this.mu2[2]}}
}

// 買うための確率（5.17.0）：市場を使わない予想 q と、市場の確率 pm を、来た組の記録から統計的に組み合わせる。
//   買う確率 ∝ q^a × pm^b。a・b はベイズの逐次更新で学ぶ（初めは a=0・b=1＝市場そのまま。予想に市場に無い情報があるほど a が育つ）。
// 予想（q）には市場を入れない。これは「どれを買うか」を決める側の確率で、予想の画面の確率とは別。
// 6.17.0：3連単のオッズから出した来やすさ p3 があれば、それも合わせる。買う確率 ∝ q^a × pm^b × (p3÷pm)^c。
//   3連単は票数が3連複の10倍以上あり、同じ「3人の組」の来やすさをより正確に表す。だから初めの c は .9（ほぼ3連単の値を使う）とし、結果で直す。
//   p3 が無いレース（貼り付け・前の版）では c の項は0になり、これまでと同じ値になる。
export class Combiner{
  constructor(o={}){this.o={lam:10,tan:.9,...o};this.mu=Float64Array.from([0,1,this.o.tan]);this.P=mat(3,this.o.lam);this.n=0;this.nTan=0}
  copy(){const c=Object.create(Combiner.prototype);return Object.assign(c,this,{mu:this.mu.slice(),P:this.P.map(r=>r.slice())})}
  feats(q,pm,p3){return Array.from(q,(v,i)=>{const m=Math.log(Math.max(pm[i],1e-12));return [Math.log(Math.max(v,1e-12)),m,p3?Math.log(Math.max(p3[i],1e-6))-m:0]})}
  probs(q,pm,p3=null,w=this.mu){const F=this.feats(q,pm,p3),z=F.map(f=>w[0]*f[0]+w[1]*f[1]+w[2]*f[2]),m=Math.max(...z),e=z.map(v=>Math.exp(v-m)),Z=e.reduce((a,b)=>a+b,0);return Float64Array.from(e,v=>v/Z)}
  update(q,pm,y,p3=null,newton=3){if(y<0)return;const F=this.feats(q,pm,p3),v=Float64Array.from(this.mu),D3=[0,1,2];let H=null;
    for(let it=0;it<newton;it++){const p=this.probs(q,pm,p3,v),mf=D3.map(j=>F.reduce((a,f,i)=>a+p[i]*f[j],0)),g=zeros(3);H=mat(3);
      for(let j=0;j<3;j++)g[j]=F[y][j]-mf[j];
      F.forEach((f,i)=>{for(let a=0;a<3;a++)for(let b=0;b<3;b++)H[a][b]+=p[i]*(f[a]-mf[a])*(f[b]-mf[b])});
      for(let a=0;a<3;a++){let s=0;for(let b=0;b<3;b++)s+=this.P[a][b]*(v[b]-this.mu[b]);g[a]-=s}
      const st=solve(H.map((r,a)=>r.map((x,b)=>x+this.P[a][b])),g);for(let a=0;a<3;a++)v[a]+=st[a]}
    for(let a=0;a<3;a++)for(let b=0;b<3;b++)this.P[a][b]+=H[a][b];this.mu=v;this.n++;if(p3)this.nTan++}
  summary(){const sd=j=>1/Math.sqrt(this.P[j][j]);return {n:this.n,nTan:this.nTan,a:this.mu[0],b:this.mu[1],c:this.mu[2],sa:sd(0),sb:sd(1),sc:sd(2)}}
}
