// 力の点の計算（6.68.0）：1頭ごとの力を、手元の全部の走りから、毎日まとめて計算し直す。中央競馬と地方競馬で使う。
//  考え方：1レースごとに「勝ち馬の位置の強さ S」、1走ごとに「勝ち馬からの差 y」がある。その馬の力は、近い走りほど重く見た（S−y）の平均。S は、いっしょに走った馬たちの力＋差の平均。
//   どちらも、もう片方が決まらないと決まらないので、くり返して合わせる。あとの成績で「あのレースの相手は強かった」と分かれば、過去のレースの S も直る。
//  6.67.0の作り方（来た順に1回だけ直す）とくらべて、本物の1年分（先の月の2,500レース）で、外れが 4.706→4.679 に減った。どの月でも良くなった。使うのは、いつも「その日より前」の成績だけ
//  lam：1走前へさかのぼるごとの重み、kap：走りが少ないうちの、ふつうの力への寄せ方、cap：差はここまで、wm：勝った馬が2着につけた差の上限、wc・wt：クラスの目安・勝ち時計から見た強さを、何頭分とみるか、
//  oth：もう片方（芝⇔ダート）の走りの重み、lose：初めて走る馬の見当（勝ち馬からの差）、win：見直すレースの数（新しい方から）、keep：1頭に残す走りの数
export const CHIKARA={lam:.7,kap:.06,cap:1.8,wm:.3,wc:.1,wt:.5,oth:.12,lose:1.2,sweeps:2,win:2000,keep:8,naka:false};
const r3=x=>Math.round(1000*x)/1000;
export class Chikara{
  constructor(o={}){this.o={...CHIKARA,...o};this.R=new Map();this.H=new Map();this.pow=Array.from({length:32},(_,i)=>this.o.lam**i)}
  // 差（1000mあたりの秒など）を、使う大きさに収める
  sa(y){return Math.min(this.o.cap,Math.max(y,-this.o.wm))}
  // レースを1つ用意する。id：レースの印、d：日付、s：芝・ダなど、c：そのクラスのふつうの強さ（無ければ null）、t：勝ち時計から見た強さ（無ければ null）、x：いっしょに残しておく値（地方競馬：勝ち時計など）
  race(id,{d,s,c=null,t=null,x=null}){let r=this.R.get(id);if(!r)this.R.set(id,r={i:id,d,s,c,t,S:c??t??0,...(x?{x}:{})});else{if(r.c==null)r.c=c;if(t!=null)r.t=t}return r}
  has(h,d){return !!this.H.get(h)?.some(x=>x[0].d===d)}
  // 走りを1つ足す。日付の順の所へ入れる。同じ日の走りがもうあれば足さない（false）
  add(h,r,y){
    if(!h||!Number.isFinite(y))return false;let L=this.H.get(h);if(!L)this.H.set(h,L=[]);let i=L.length;while(i>0&&L[i-1][0].d>r.d)i--;if(i>0&&L[i-1][0].d===r.d)return false;
    if(!i&&L.length>=this.o.keep)return false;L.splice(i,0,[r,r3(this.sa(y))]);if(L.length>this.o.keep)L.shift();return true;
  }
  // その馬の力。skip：この番目の走りは使わない（レースの強さを決めるとき）。m：走りが少ないときに寄せる先。[力, 重み]
  est(L,skip,s,m){const {kap,oth}=this.o,P=this.pow,n=L.length,at=skip<0?n-1:skip;let a=kap*m,w=kap;for(let i=0;i<n;i++){if(i===skip)continue;const [r,y]=L[i],o=(r.s===s?1:oth)*P[Math.abs(at-i)];a+=o*(r.S-y);w+=o}return [a/w,w]}
  _mid(r){return (r.c??r.t??0)-this.o.lose}
  // 近い win レースの強さを、sweeps 回くり返して合わせる。新しく足したレース（まだ計算していないもの）は、先に1回計算する
  toku(){
    const {sweeps,win,wc,wt,kap}=this.o,W=[...this.R.values()].sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0).slice(-win),at=new Map(W.map(r=>[r,[]]));for(const L of this.H.values())for(let i=0;i<L.length;i++)at.get(L[i][0])?.push(L,i);
    const one=r=>{const L=at.get(r),m=this._mid(r);let a=0,w=0;if(r.c!=null){a+=wc*r.c;w+=wc}if(r.t!=null){a+=wt*r.t;w+=wt}for(let j=0;j<L.length;j+=2){const [x,n]=this.est(L[j],L[j+1],r.s,m),g=n/(n+kap);a+=g*(x+L[j][L[j+1]][1]);w+=g}if(w>0)r.S=a/w;r.k=1};
    for(const r of W)if(!r.k)one(r);
    // naka（地方競馬）：くり返すうちに全体が上下にずれていくので、平均を、クラスの目安の平均にそろえる
    const naka=()=>{if(!this.o.naka||!W.length)return;const m=W.reduce((a,r)=>a+r.S-(r.c??0),0)/W.length;for(const r of this.R.values())r.S-=m};
    naka();for(let z=0;z<sweeps;z++){for(const r of W)one(r);naka()}return W.length;
  }
  // 今日の1頭：力の点（走りが無ければ null）。s：今日の芝・ダなど、m：寄せる先
  of(h,s,m=0){const L=h&&this.H.get(h);return L?.length?this.est(L,-1,s,m-this.o.lose)[0]:null}
  // その馬の、近い順の走りの出来（レースの強さ−差）
  deki(h){const L=h&&this.H.get(h);return L?L.map(([r,y])=>({p:r.S-y,s:r.s,d:r.d})).reverse():[]}
  // 古いものを外す
  katazuke(lim){for(const [h,L] of this.H){const k=L.filter(x=>x[0].d>=lim);if(!k.length)this.H.delete(h);else if(k.length<L.length)this.H.set(h,k)}for(const [i,r] of this.R)if(r.d<lim)this.R.delete(i)}
  toJSON(){const R=[...this.R.values()],at=new Map(R.map((r,i)=>[r,i]));return {R:R.map(r=>[r.i,r.d,r.s,r.c==null?null:r3(r.c),r.t==null?null:r3(r.t),r3(r.S),r.k||0,...(r.x?[r.x]:[])]),H:[...this.H].map(([h,L])=>[h,L.flatMap(([r,y])=>[at.get(r)??-1,y])])}}
  static from(j,o={}){const t=new Chikara(o);if(!j?.R)return t;const R=j.R.map(([i,d,s,c,tt,S,k,x])=>{const r={i,d,s,c,t:tt,S,...(k?{k}:{}),...(x?{x}:{})};t.R.set(i,r);return r});for(const [h,L] of j.H){const v=[];for(let i=0;i<L.length;i+=2)if(R[L[i]])v.push([R[L[i]],L[i+1]]);t.H.set(h,v)}return t}
}
