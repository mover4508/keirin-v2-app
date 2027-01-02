// 当たるといくらかの読み（7.11.0、競輪）：実際に払い戻された額だけから、「どんな組が、どれくらいの額になるか」を覚える。
//  ・利用者の指示「オッズや市場の参照とこも除外」「純粋に、予想の結果から学び、次からの予想の根拠に含ませる」（2027-01-02）。オッズは、これから走るレースのものも、終わったレースのものも、使わない
//  ・払戻は「払い戻される割合÷その組に集まった割合」で決まる。だから、払戻から、来た組に集まっていた割合が分かる。1レースに1〜8つの方式の払戻があり、結果が出るたびに、そこから学ぶ
//  ・使い道は、額の見込み（穴・中穴・大穴の線、区分、戻る額）だけ。来る見込みには混ぜない（来る見込みは、着順の結果から学ぶ）
import {statFeatures,PAY_W} from './stat.mjs';
import {ritu,houOf,carsOf} from './houshiki.mjs';
//  HIROSA：覚える速さの候補 [組の材料, 1人ずつの材料は、その何倍か]。結果で、いちばん外れの小さいものを使う（7.13.0で、2つとも候補にした）　ZURE：払戻1つのゆれの初めの値。あとは、本当の外れから自分で決まる（7.13.0）
export const HIROSA=[[.12,.5],[.25,.12],[.25,.25],[.25,.5],[.5,.12]],MIN=40,ZURE=.4;
const hira=a=>{const m=a.reduce((x,y)=>x+y,0)/a.length;return Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length)},ju=(R,k)=>R.map(r=>+r[k]||0).sort((a,b)=>b-a),HS=['R','S','Q','E','W'];
// レースの種類（額の散らばり方を変えるもの）
export const SHURUI=[['人数',o=>(o.R.length-7)/2],['ガールズ',o=>/ガール/.test(o.r.div)?1:0],['グレード',o=>(({FI:1,GIII:2,GII:3,GI:3,GP:3})[o.r.grade]??0)/2],['ラインの数',o=>o.ln.length?(o.ln.length-3)/1:0],['いちばん長いライン',o=>o.ln.length?Math.max(...o.ln)-3:0],['得点の散らばり',o=>Math.min(3,hira(ju(o.R,'score'))/3)-1],['3着までの割合の散らばり',o=>Math.min(3,hira(ju(o.R,'top3'))/15)-1],['記者の印の強さ',o=>o.R.filter(x=>+x.mark).length/4-1]];
const su=x=>x==null||x===''?NaN:+x,wari=a=>a?.[1]>=5?a[0]/a[1]:NaN,tonari=(R,r,d)=>r.lineSize>1?R.find(x=>x.lineSize>1&&x.line===r.line&&+x.linePos===+r.linePos+d):null;
// 1人ずつの材料（出走表に書いてあること。オッズ・人気は入れない）
export const MIKATA=[['前を走る人の先に動く回数',(r,R)=>su(tonari(R,r,-1)?.B)],['前を走る人の得点',(r,R)=>su(tonari(R,r,-1)?.score)],['後ろを走る人の得点',(r,R)=>su(tonari(R,r,1)?.score)],['前を走る人がいない',(r,R)=>tonari(R,r,-1)?0:1],['出走の数',r=>su(r.starts)],['1番車',r=>+(+r.n===1)],['車番',r=>su(r.n)],['ラインの4番手から後ろ',r=>+(r.lineSize>1&&r.linePos>=4)],
  ['前走の着',r=>-su(r.recent?.[0])],['2走前の着',r=>-su(r.recent?.[1])],['まくりの数',r=>su(r.makuri)],['差しの数',r=>su(r.sashi)],['逃げの数',r=>su(r.nige)],['マークの数',r=>su(r.marker)],['スタートの数',r=>su(r.S)],['先に動く回数',r=>su(r.B)],['年',r=>su(r.age)],['級',r=>su(r.clsRank)],['勝率',r=>su(r.win)],['得点',r=>su(r.score)],['3着までの割合',r=>su(r.top3)],
  ['ほかのサイトの評価',r=>su(r.sz?.w)],['記者の点数',r=>su(r.sz?.p)],['対戦の成績',r=>su(r.sz?.hm)],['前走の上がり',r=>-su(r.sz?.a)],['バンクでの成績',r=>wari(r.sz?.b)],['場所での成績',r=>wari(r.sz?.o)],['ラインでの成績',r=>wari(r.sz?.l)],['会場での成績',r=>wari(r.sz?.v)],['時間帯の成績',r=>wari(r.sz?.h)],['決まり手の合計',r=>su(r.kf)],['本命の印',r=>+(r.mark===5)],['印なし',r=>+(!r.mark)]];
const KT=MIKATA.length;
// 組ごとの材料。レースの中の平均を引く（組の間の比べだけを学ぶ）
export function kumiX(ctx,q){
  const r=ctx.race,R=r.riders,X=ctx.statX||(ctx.statX=statFeatures(r,ctx.weather)),W=PAY_W,at=new Map(R.map((x,i)=>[+x.n,i])),G=SHURUI.map(([,f])=>{const v=+f({r,R,ln:(r.groups||[]).map(g=>g.length)});return Number.isFinite(v)?Math.max(-3,Math.min(3,v)):0}),D=W+12+G.length+KT,lq=Array.from(q,p=>Math.log(Math.max(p,1e-7))),ml=lq.reduce((a,b)=>a+b,0)/lq.length,mk=(x,k)=>x.mark===k?1:0;
  const Y=R.map(()=>new Float64Array(KT));MIKATA.forEach(([,f],j)=>{const v=R.map(x=>f(x,R)),L=v.filter(Number.isFinite);if(L.length<2)return;const m=L.reduce((a,b)=>a+b,0)/L.length,sd=Math.sqrt(L.reduce((a,b)=>a+(b-m)**2,0)/L.length);if(sd>1e-9)v.forEach((x,i)=>{if(Number.isFinite(x))Y[i][j]=Math.max(-3,Math.min(3,(x-m)/sd))})});
  const F=ctx.combos.map((c,k)=>{const f=new Float64Array(D),I=c.map(n=>at.get(+n)),line=new Set(I.map(i=>R[i].lineSize>1?R[i].line:'x'+R[i].n)).size,z=lq[k]-ml;
    for(const i of I){const x=X[i];for(let j=0;j<W;j++)f[j]+=x[j]/3;f[W]+=mk(R[i],5);f[W+1]+=mk(R[i],4);f[W+2]+=mk(R[i],3);f[W+3]+=mk(R[i],0)}
    f[W+4]=line===2?1:0;f[W+5]=line===1?1:0;f[W+6]=f[W]+f[W+1]===2?1:0;f[W+7]=Math.min(...I.map(i=>X[i][0]));f[W+8]=Math.min(...I.map(i=>X[i][5]));f[W+9]=Math.max(...I.map(i=>X[i][5]));f[W+10]=z;f[W+11]=z*z/4;G.forEach((g,j)=>{f[W+12+j]=z*g});for(const i of I)for(let j=0;j<KT;j++)f[W+12+G.length+j]+=Y[i][j];return f});
  const m=new Float64Array(D);for(const f of F)for(let j=0;j<D;j++)m[j]+=f[j]/F.length;for(const f of F)for(let j=0;j<D;j++)f[j]-=m[j];
  return F;
}
const B=HS.length;
export class Nedan{
  constructor(){this.n=0;this.en=0;this.A=null;this.e=HIROSA.map(()=>0)}
  hajime(D){return HIROSA.map(([h,hito])=>{const w=new Float64Array(D+B);const iz=D-KT-SHURUI.length-2;w[iz]=.85;const C=new Float64Array((D+B)**2);for(let i=0;i<D+B;i++)C[i*(D+B)+i]=i>=D?.04:i===iz?.04:(i>=D-KT&&i<D?(hito*h)**2:h*h);return {w,C,ss:0,m:0}})}
  // 払戻1つのゆれ：これまでの3連複の外れ（2乗の平均）から。はじめは ZURE（20レース分の重さ）
  zure(i){return Math.sqrt((20*ZURE**2+this.e[i])/(20+(this.en||0)))}
  get ban(){return this.e.indexOf(Math.min(...this.e))}
  wari(F,w){const D=F[0].length,h=F.map(f=>{let s=0;for(let j=0;j<D;j++)s+=f[j]*w[j];return s}),top=Math.max(...h);let z=0;const p=Float64Array.from(h,x=>{const v=Math.exp(x-top);z+=v;return v});return p.map(x=>x/z)}
  // 組ごとの、集まり方の見込み（合計1）。まだ結果が足りなければ null
  look(ctx,q){if(ctx.race.sport)return null;const F=ctx.neF=kumiX(ctx,q);if(!this.A||this.A[0].w.length!==F[0].length+B)this.A=this.hajime(F[0].length);return this.n<MIN?null:this.wari(F,this.A[this.ban].w)}
  // 結果のあと：払戻の1つずつから学ぶ。jun(s)：3人の組 s の中の、6通りの順番の割合（3連単・2車単・2車複に使う）
  learn(ctx,res,jun=null){
    const F=ctx.neF;if(!F)return;const D=F[0].length,N=D+B,L=[...new Map([[res.k,+res.pay],...(res.pays||[])])].filter(([,p])=>p>=100),S=ctx.combos.map(c=>c.map(Number)),J=[];let any=0;
    this.A.forEach((a,i)=>{const u=this.wari(F,a.w),z2=this.zure(i)**2,x=new Float64Array(N),Cx=new Float64Array(N),v=new Float64Array(F.length),C=a.C;
      for(const [k,pay] of L){const h=houOf(k),b=HS.indexOf(h),I=carsOf(k).map(Number);if(b<0||h!=='R'&&h!=='W'&&!jun)continue;
        // その組に入る3人の組と、その割合（3連単・2車単・2車複は、順番の割合も掛ける）
        let t=0;v.fill(0);for(let s=0;s<S.length;s++){const c=S[s];if(!I.every(n=>c.includes(n)))continue;let g=1;if(h==='S'||h==='Q'||h==='E'){g=0;for(const [p,q,r,w] of J[s]||(J[s]=jun(s)))if(h==='S'?p===I[0]&&q===I[1]&&r===I[2]:h==='E'?p===I[0]&&q===I[1]:(p===I[0]&&q===I[1])||(p===I[1]&&q===I[0]))g+=w}v[s]=u[s]*g;t+=v[s]}if(!(t>0))continue;
        x.fill(0);for(let s=0;s<F.length;s++){const c=v[s]/t-u[s],f=F[s];if(c)for(let j=0;j<D;j++)x[j]+=c*f[j]}x[D+b]=1;
        const y=Math.log(100*ritu(h,null)/pay),m=Math.log(t)+a.w[D+b],e=Math.max(-1.5,Math.min(1.5,y-m));let d=z2*(h==='R'?1:2);
        for(let r=0;r<N;r++){let s=0;const o=r*N;for(let j=0;j<N;j++)s+=C[o+j]*x[j];Cx[r]=s;d+=x[r]*s}
        if(h==='R'&&this.n>=MIN)this.e[i]+=e*e;
        for(let r=0;r<N;r++){const c=Cx[r]/d;a.w[r]+=c*e;if(!c)continue;const o=r*N;for(let j=0;j<N;j++)C[o+j]-=c*Cx[j]}any=1}});
    if(any&&this.n>=MIN&&L.some(([k])=>houOf(k)==='R'))this.en=(this.en||0)+1;
    this.n+=any;
  }
  // はじめの学びに入れる形（小さくするため、いちばん合っている速さの1つだけ）と、そこから始める形
  hitotsu(){const c=new Nedan();c.n=this.n;c.A=this.A&&[this.A[this.ban]];return c}
  hajimeru(){if(this.A&&this.A.length<HIROSA.length)this.A=HIROSA.map(()=>({...this.A[0],w:this.A[0].w.slice(),C:this.A[0].C.slice()}));return this}
  summary(){return {n:this.n,hirosa:HIROSA[this.ban][0],hito:HIROSA[this.ban][1],zure:+this.zure(this.ban).toFixed(3)}}
  copy(){const c=new Nedan();c.n=this.n;c.en=this.en;c.e=[...this.e];c.A=this.A&&this.A.map(a=>({...a,w:a.w.slice(),C:a.C.slice()}));return c}
}
