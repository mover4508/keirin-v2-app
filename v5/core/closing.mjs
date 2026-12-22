// 締切のオッズの見込み（6.19.0）：買う時（締切5分前）の3連複のオッズは、締切までに入る残りの票で動く。
//  残りの票は、3連単のオッズが示す来やすさの割合で入るとみなす（3連単は票数が多く、市場全体の見方に近い）。
//    締切での割合 ＝ w×今の割合 ＋ (1−w)×3連単から出した来やすさ　　w＝締切の票のうち、今もう入っている分
//  実物11レース・385組で確かめた：締切のオッズとの外れは、今のオッズのままで±25％、一律に下がるとみなすと±36％、この式で±11％（1レースずつ抜いて確かめた値）。
//  割安に見える組ほど、残りの票で割安さが縮む。今のオッズのまま見込みを出すと、選んだ組の見込みが約20ポイント高く出てしまう（6.17.0の誤り）。
//  w は締切に近いほど大きい（5分前 0.40・60分前 0.15）。初めの値は変数（cfg.comb.flow）で、締切後のオッズがたまるほど、記録に合わせて直す。
const speed=min=>(5/Math.max(.2,min??5))**.4;
export class Flow{
  constructor(o={}){this.W0=o.flow??.4;this.lam=o.flowLam??1;this.a=0;this.b=0;this.n=0}
  get W(){return (this.lam*this.W0+this.a)/(this.lam+this.b)}
  // 締切の min 分前に、締切の票のどれだけがもう入っているか
  share(min){return Math.min(.97,Math.max(.02,this.W*speed(min)))}
  // 締切後のオッズから学ぶ。pm・p3：買う時の3連複・3連単の割合、pc：締切の3連複の割合
  add(pm,p3,pc,min){const s=speed(min);for(let i=0;i<pm.length;i++){const f=Math.max(p3[i],.002),u=(pm[i]-p3[i])*s;this.a+=(pc[i]-p3[i])*u/f;this.b+=u*u/f}this.n++}
  copy(){return Object.assign(new Flow(),this)}
}
// 組ごとの、締切でのオッズの見込み
export function closeOdds(odds,pm,p3,w){let inv=0;for(const o of odds)inv+=1/o;return Float64Array.from(pm,(x,i)=>1/inv/(w*x+(1-w)*p3[i]))}
// 3連単のオッズから出した来やすさを、票数の分だけ信じる。票が少ないうち（締切の1時間前など）は3連複の割合に寄せる（1票で来やすさが大きく動くため）
export function trust(p3,pm,votes,K=1e4){
  const w=votes>0?votes/(votes+K):1,lo=votes>0?.5/votes:1e-5;let z=0;const a=Float64Array.from(p3,(x,i)=>{const v=Math.exp(w*Math.log(Math.max(x,lo))+(1-w)*Math.log(Math.max(pm[i],1e-9)));z+=v;return v});
  for(let i=0;i<a.length;i++)a[i]/=z;return a;
}
