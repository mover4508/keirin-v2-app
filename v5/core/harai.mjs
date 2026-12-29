// 払戻の見込み（6.47.0）：この組が来たら、いくらになりそうかを、これまでの結果の払戻だけから学ぶ。オッズ・人気・票数は受け取らない。
//  もとは「予想どおりに売れたら」の目安（払い戻される割合÷来る見込み）。そこからのずれを、組の3人の項目（得点・印・着順など）の平均と、ラインのつながりで直す。
//  使い道は1つだけ：予想では穴なのに、みんなも買っていて安くなりそうな組を、買う組から外す（policy.mjs の ownPay）。予想（来る見込み）には使わない。
//  各レースの値は、それより前の結果だけで出す。学びの強さは3通りを並べ、これまでいちばん外れの小さいものを使う（人が決めない）
import {statFeatures,solve,PAY_W} from './stat.mjs';
import {sportOf} from './engines.mjs';
const LAMS=[5,20,80];
// 組ごとの項目の表。1つめ＝いつも1、2つめ＝来にくさ、その後ろ＝3人の項目の平均、（競輪だけ）ラインのつながり
function tableOf(ctx,q){
  const S=sportOf(ctx.race),R=ctx.race.riders,X=S?.riderX?S.riderX(ctx):ctx.statX||(ctx.statX=statFeatures(ctx.race,ctx.weather)),at=new Map(R.map((r,i)=>[r.n,i])),W=S?X[0].length:PAY_W,line=S?null:R.map(r=>r.lineSize>1?r.line:'x'+r.n);
  return ctx.combos.map((c,i)=>{const I=c.map(n=>at.get(n)),v=new Float64Array(2+W+(S?0:2));v[0]=1;v[1]=Math.log(1/Math.max(q[i],1e-7))-3;for(let j=0;j<W;j++)v[2+j]=(X[I[0]][j]+X[I[1]][j]+X[I[2]][j])/3;
    if(line){const k=new Set(I.map(a=>line[a])).size;v[2+W]=k===1?1:0;v[3+W]=k===2?1:0}return v});
}
export class Harai{
  constructor(){this.M=null;this.n=0}
  start(D){this.M=LAMS.map(lam=>({A:Array.from({length:D},(_,i)=>{const r=new Float64Array(D);r[i]=lam*(i<2?.5:1);return r}),b:new Float64Array(D),w:new Float64Array(D),e:0}))}
  get best(){return this.M.reduce((a,m)=>m.e<a.e?m:a)}
  // 組ごとの、払戻の見込み（円）
  yen(ctx,q){
    const T=ctx.payX=tableOf(ctx,q),base=Math.log(100*(ctx.rate??.75)),w=this.M?.[0].w.length===T[0].length?this.best.w:null;
    return Float32Array.from(T,v=>{let t=base+v[1]+3;if(w)for(let j=0;j<w.length;j++)t+=v[j]*w[j];return Math.exp(t)});
  }
  // 結果：来た組 y の払戻 pay（円）
  learn(ctx,y,pay){
    const v=ctx.payX?.[y];if(!v||!(pay>=100))return;if(this.M?.[0].w.length!==v.length)this.start(v.length);
    const t=Math.log(pay)-Math.log(100*(ctx.rate??.75))-v[1]-3,D=v.length;
    for(const m of this.M){let p=0;for(let j=0;j<D;j++)p+=v[j]*m.w[j];m.e+=(t-p)**2;for(let i=0;i<D;i++){if(!v[i])continue;m.b[i]+=v[i]*t;for(let j=0;j<D;j++)m.A[i][j]+=v[i]*v[j]}m.w=Float64Array.from(solve(m.A,m.b))}
    this.n++;
  }
  copy(){const c=new Harai();c.n=this.n;c.M=this.M&&this.M.map(m=>({A:m.A.map(r=>r.slice()),b:m.b.slice(),w:m.w.slice(),e:m.e}));return c}
}
