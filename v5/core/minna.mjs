// みんなの選び方の先読み（6.50.0〜6.70）：前の買い方（3連複だけのころ）の予想を、そのころと同じ形で読み直すためだけに残してある。
//  ・いまの競輪の予想では、どこにも使わない（7.11.0。利用者の指示「オッズや市場の参照とこも除外」「純粋に、予想の結果から学び、次からの予想の根拠に含ませる」）。額の見込みは nedan.mjs が、本当の払戻だけから学ぶ
//  ・下の説明は、そのころのもの
//  ・ねらい：予想が当たっても、みんなも同じ組を選んでいれば、払戻が安くてプラスにならない。だから、みんなが選びすぎる組を外す
//  ・買うレースのオッズは見ない。練習に使うのは、終わったレースのオッズだけ（利用者の了承、2026-12-28）。結果が出たあとに1レースずつ学ぶ
//  ・先読みは、来る見込み（予想）には使わない。使い道は「うまみ」＝来る見込み÷みんなの選び方の見込み だけ（policy.mjs の ownEdge）
//  ・本物の記録：先読みは、みんなの選び方のばらつきの84％を言い当てた（後ろの300レース。自分の予想をそのまま使うと66％）
//  ・オートは、締切のオッズを集めていないので、練習できない。そのときは何もしない（うまみ＝なし）
import {statFeatures,solve,PAY_W} from './stat.mjs';
const LAM=3,WEIGHT=35,MIN=40;
const markOf=(r,k)=>r.mark===k?1:0;
// 組ごとの項目。レースの中の平均を引いて使う（組の間の比べだけを学ぶ）
export function minnaTable(ctx,q){
  const R=ctx.race.riders,X=ctx.statX||(ctx.statX=statFeatures(ctx.race,ctx.weather)),W=PAY_W,at=new Map(R.map((r,i)=>[+r.n,i])),D=W+12,lq=Array.from(q,p=>Math.log(Math.max(p,1e-7))),ml=lq.reduce((a,b)=>a+b,0)/lq.length;
  const F=ctx.combos.map((c,k)=>{const f=new Float64Array(D),I=c.map(n=>at.get(+n)),line=new Set(I.map(i=>R[i].lineSize>1?R[i].line:'x'+R[i].n)).size,z=lq[k]-ml;
    for(const i of I){const x=X[i];for(let j=0;j<W;j++)f[j]+=x[j];f[W]+=markOf(R[i],5);f[W+1]+=markOf(R[i],4);f[W+2]+=markOf(R[i],3);f[W+3]+=markOf(R[i],0)}
    f[W+4]=line===2?1:0;f[W+5]=line===1?1:0;f[W+6]=f[W]+f[W+1]===2?1:0;f[W+7]=Math.min(...I.map(i=>X[i][0]));f[W+8]=Math.min(...I.map(i=>X[i][5]));f[W+9]=Math.max(...I.map(i=>X[i][5]));f[W+10]=z;f[W+11]=z*z;return f});
  const m=new Float64Array(D);for(const f of F)for(let j=0;j<D;j++)m[j]+=f[j]/F.length;for(const f of F)for(let j=0;j<D;j++)f[j]-=m[j];
  return F;
}
export class Minna{
  constructor(){this.n=0;this.G=null;this.g=null;this.w=null}
  // みんなの選び方の見込み（組ごと、合計1）。まだ練習が足りなければ null
  look(ctx,q){
    if(ctx.race.sport)return null;ctx.minnaF=minnaTable(ctx,q);if(this.n<MIN)return null;
    const w=this.w||(this.w=Float64Array.from(solve(this.G,this.g))),h=ctx.minnaF.map(f=>{let s=0;for(let j=0;j<w.length;j++)s+=f[j]*w[j];return s}),top=Math.max(...h);let z=0;const p=Float64Array.from(h,x=>{const e=Math.exp(x-top);z+=e;return e});
    return p.map(x=>x/z);
  }
  // 結果のあと：終わったレースのオッズから出した、みんなの選び方 pm で練習する
  learn(ctx,pm){
    const F=ctx.minnaF;if(!F||!pm||pm.length!==F.length||!pm.every(x=>x>0))return;const D=F[0].length;
    if(!this.G||this.g.length!==D){this.G=Array.from({length:D},(_,i)=>{const r=new Float64Array(D);r[i]=LAM;return r});this.g=new Float64Array(D);this.n=0}
    const y=Array.from(pm,Math.log),m=y.reduce((a,b)=>a+b,0)/y.length,u=WEIGHT/F.length;
    F.forEach((f,k)=>{const t=u*(y[k]-m);for(let i=0;i<D;i++){const v=f[i];if(!v)continue;this.g[i]+=v*t;const a=this.G[i],s=u*v;for(let j=0;j<=i;j++)a[j]+=s*f[j]}});
    this.n++;this.w=null;
  }
  copy(){const c=new Minna();c.n=this.n;c.w=this.w;if(this.G){c.G=this.G.map(r=>r.slice());c.g=this.g.slice()}return c}
}
