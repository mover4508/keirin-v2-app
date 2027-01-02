// 見送りの見極め（7.8.0、競輪）：利用者の指示「利用できるサイト、利用できる情報は、すべて利用を見送り基準の再構築に生かす」
//  ・見送りは「選んだ組の、どれか1つでも当たる見込み」で決める。この見込みには、36エンジンが読む情報が全部入っている
//  ・それでも直しきれていない分が無いかを、ここで見張る。並び・得点・印・記者の点数・対戦・天気・競輪場・その日の荒れ方など、70近い情報から「見込みより当たりやすいレースか」を学び、見込みを直す
//  ・直す強さは、人が決めない。「直さない」も候補に入れて、これまでのレースで外れがいちばん小さかった強さを使う。だから、効かない間は何もせず、効き始めたら自動で使う
//  ・本物の記録 約1,060レース（どのレースも、それより前の結果だけで学ぶ）：いまは、どの強さでも「直さない」に勝てなかった。つまり、情報は、もう見込みの中に入っている
//  ・使うのは、締切前に分かることだけ。これから走るレースのオッズは見ない
import {venueOf} from './venues.mjs';
import {erande,zenbu,nameOf,naosuP} from './kumiai.mjs';
import {ataru} from './houshiki.mjs';
import {policyDefaults} from './policy.mjs';
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:NaN,sd=a=>{const m=avg(a);return a.length?Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length):NaN},mayoi=p=>{let s=0,e=0;for(const x of p)s+=x;for(const x of p)if(x>0)e-=x/s*Math.log(x/s);return e},kazu=x=>x==null||x===''?NaN:+x,sa=a=>{const s=[...a].sort((x,y)=>y-x);return s[0]-s[1]};
// 見張る情報（名前と、値の出し方）。分からない値は NaN にして、平均とみなす
//  r：レース　A：選手　ln：ラインの長さ　sc：得点（高い順）　sz：ほかのサイトのくわしい情報　p3：3着までに入る見込み（高い順）　x：選んだ組　X・Z：組の表　w：みんなの選び方の先読み　J：軸の選手　h：これまでの結果
export const MIRU_MONO=[
  ['人数',o=>o.A.length],['レースの番号',o=>+o.r.round],['グレード',o=>({FII:0,FI:1,GIII:2,GII:3,GI:3,GP:3})[o.r.grade]??0],['ガールズ',o=>/ガール/.test(o.r.div)?1:0],['発走の時刻',o=>o.t?o.t.getUTCHours()+o.t.getUTCMinutes()/60:NaN],['週末',o=>o.t?+(o.t.getUTCDay()%6===0):NaN],
  ['競輪場の周長',o=>kazu(venueOf(o.r.venue)?.bank)],['競輪場の直線',o=>kazu(venueOf(o.r.venue)?.straight)],['風',o=>kazu(o.r.weather?.wind)],['雨',o=>kazu(o.r.weather?.rain)],['気温',o=>kazu(o.r.weather?.temp)],
  ['得点の散らばり',o=>sd(o.sc)],['得点の1位と2位の差',o=>o.sc[0]-o.sc[1]],['得点の3位と4位の差',o=>o.sc[2]-o.sc[3]],['得点の上3人と残りの差',o=>avg(o.sc.slice(0,3))-avg(o.sc.slice(3))],['3着までの割合の散らばり',o=>sd(o.A.map(x=>+x.top3||0))],['級の散らばり',o=>sd(o.A.map(x=>+x.clsRank||0))],['近ごろの着の散らばり',o=>sd(o.A.map(x=>+x.form||0))],['年の平均',o=>avg(o.A.map(x=>+x.age||0))],['年の散らばり',o=>sd(o.A.map(x=>+x.age||0))],['出走のいちばん少ない人',o=>Math.min(...o.A.map(x=>+x.starts||0))],['ギアの散らばり',o=>sd(o.A.map(x=>+x.gear||0))],['欠車',o=>(o.r.scratched||[]).length],
  ['ラインの数',o=>o.ln.length||NaN],['いちばん長いライン',o=>o.ln[0]??NaN],['単騎の人数',o=>o.ln.length?o.ln.filter(x=>x===1).length:NaN],['逃げの選手の人数',o=>o.A.filter(x=>/逃/.test(x.style)).length],['逃げの数',o=>o.A.reduce((a,x)=>a+(+x.nige||0),0)],['まくりの数',o=>o.A.reduce((a,x)=>a+(+x.makuri||0),0)],['先に動く回数の最大',o=>Math.max(...o.A.map(x=>+x.B||0))],['先に動く回数の差',o=>sa(o.A.map(x=>+x.B||0))],
  ['記者の印の強さ',o=>Math.max(...o.A.map(x=>+x.mark||0))],['印の無い人数',o=>o.A.filter(x=>!+x.mark).length],['くわしい情報があるか',o=>o.sz?1:0],['記者の点数の最大',o=>o.sz?Math.max(...o.sz.map(x=>x.p??0)):NaN],['記者の点数の散らばり',o=>o.sz?sd(o.sz.map(x=>x.p??0)):NaN],['ほかのサイトの評価の散らばり',o=>o.sz?sd(o.sz.map(x=>x.w??0)):NaN],['対戦の成績の散らばり',o=>o.sz?sd(o.sz.map(x=>x.hm??0)):NaN],['前走の上がりの散らばり',o=>o.sz?sd(o.sz.map(x=>x.a??0).filter(Boolean)):NaN],['前の日の結果があるか',o=>Object.keys(o.r.runs||{}).length?1:0],
  ['堅めの見込み',o=>o.H.kubun.P[0]],['荒れの見込み',o=>o.H.kubun.P[2]],['いちばん来る人の見込み',o=>o.p3[0]],['1番手と2番手の差',o=>o.p3[0]-o.p3[1]],['3番手と4番手の差',o=>o.p3[2]-o.p3[3]],['着順の迷い',o=>mayoi(o.X.O)],['3人の組の迷い',o=>mayoi(o.q)],['本命で決まる見込み',o=>{let s=0;o.Z.T.L.forEach((t,i)=>{if(t.h==='S'&&o.Z.y[i]<1000)s+=o.Z.p[i]});return s}],
  ['みんなの選び方の迷い',o=>o.X.U?mayoi(o.X.U):NaN],['みんなとの見方のちがい',o=>{if(!o.X.U)return NaN;let s=0;for(let i=0;i<o.X.O.length;i++)s+=Math.abs(o.X.O[i]-o.X.U[i]);return s}],['みんなの1番人気の強さ',o=>o.w?Math.max(...o.w):NaN],['選んだ組の人気',o=>o.X.U?avg(o.x.ids.map(i=>o.Z.u[i])):NaN],['選んだ組のうまみ',o=>o.X.U?avg(o.x.ids.map(i=>Math.log(Math.max(o.Z.p[i],1e-9)/Math.max(o.Z.u[i],1e-9)))):NaN],
  ['軸の印',o=>+o.J.mark||0],['軸の得点の順位',o=>o.A.filter(z=>(+z.score||0)>(+o.J.score||0)).length+1],['軸がラインの先頭か',o=>+(+o.J.linePos===1)],['軸が単騎か',o=>+(+(o.J.lineSize??1)<=1)],['選べる組の数',o=>o.x.A.length],['点数',o=>o.x.ids.length],['当たる見込み',o=>o.x.P],['戻りの見込み',o=>avg(o.x.ids.map(i=>o.Z.e[i]))],['いちばん来る組の見込み',o=>o.x.best],['当たったときの額の見込み',o=>avg(o.x.ids.map(i=>Math.log(Math.max(100,o.Z.y[i]))))],
  ['その日のその場の荒れ方',o=>o.h.hi.length>=2?avg(o.h.hi):NaN],['その場のこれまでの荒れ方',o=>o.h.ba?.[0]>=5?o.h.ba[1]:NaN],['最近20レースの荒れ方',o=>o.h.saikin.length>=20?avg(o.h.saikin):NaN]];
// 直す強さの候補（重みの控えめさ。大きいほど控えめ）。最後の候補は「直さない」で、はじめに MAKE の分だけ有利にしておく（早い時期の運で、使い始めないように）
export const TSUYOSA=[30,100,300],MAKE=6,MIN=100,ME=5;
const K=MIRU_MONO.length,D=K+1,hazure=(p,y)=>y?-Math.log(p):-Math.log(1-p);
function toku(G,b,lam){const C=G.map((r,i)=>{const c=r.slice();c[i]+=lam;return c}),x=b.slice();for(let i=0;i<D;i++)for(let j=0;j<=i;j++){let s=C[i][j];for(let k=0;k<j;k++)s-=C[i][k]*C[j][k];C[i][j]=i===j?Math.sqrt(s):s/C[j][j]}
  for(let i=0;i<D;i++){let s=x[i];for(let k=0;k<i;k++)s-=C[i][k]*x[k];x[i]=s/C[i][i]}for(let i=D-1;i>=0;i--){let s=x[i];for(let k=i+1;k<D;k++)s-=C[k][i]*x[k];x[i]=s/C[i][i]}return x}
export class Mikiwame{
  constructor(){this.n=0;this.m=new Float64Array(3*K);this.G=Array.from({length:D},()=>new Float64Array(D));this.g=new Float64Array(D);this.e=[...TSUYOSA.map(()=>MAKE),0];this.w=null;this.hi=new Map();this.ba=new Map();this.saikin=[]}
  // いま使っている強さ（null＝直さない）
  get ima(){const i=this.e.indexOf(Math.min(...this.e));return i<TSUYOSA.length?i:null}
  // 1レース分：情報の値 x と、強さごとの直し S、いま使う直し s
  look(ctx,H,q,w=null){
    const X=H?.nerai;if(!X?.O)return null;const r=ctx.race,A=ctx.riders||r.riders,x=erande(X,policyDefaults,policyDefaults.obi,false);if(!x.ids.length)return null;
    const day=r.date+'|'+r.venue,sz=A.map(z=>z.sz).filter(Boolean),o={r,A,H,X,Z:zenbu(X),x,q,w,J:A[x.jiku],t:r.close?new Date(Date.parse(r.close)+9*36e5):null,sc:A.map(z=>+z.score||0).sort((a,b)=>b-a),ln:(r.groups||[]).map(g=>g.length).sort((a,b)=>b-a),sz:sz.length>4?sz:null,p3:[...H.p3].sort((a,b)=>b-a),h:{hi:this.hi.get(day)||[],ba:this.ba.get(r.venue),saikin:this.saikin}};
    return this.naosu(Float64Array.from(MIRU_MONO,([,f])=>{const a=+f(o);return Number.isFinite(a)?a:NaN}),x.P,x.ids.map(j=>nameOf(X,x.Z.T.L[j])));
  }
  // v：情報の値　P：当たる見込み　k：選んだ組
  naosu(v,P,k){
    const z=new Float64Array(D);z[0]=1;
    for(let i=0;i<K;i++){const n=this.m[3*i],s=this.m[3*i+2];if(n>=30&&s>1e-9&&Number.isFinite(v[i]))z[i+1]=Math.max(-3,Math.min(3,(v[i]-this.m[3*i+1])/Math.sqrt(s/n)))}
    if(!this.w&&this.n>=MIN)this.w=TSUYOSA.map(l=>toku(this.G,this.g,l));
    const S=TSUYOSA.map((_,j)=>{if(this.n<MIN)return 0;let s=0;for(let i=0;i<D;i++)s+=this.w[j][i]*z[i];return Math.max(-1,Math.min(1,s))}),i=this.ima;
    return {v,z,S,s:i==null?0:+S[i].toFixed(4),P,k};
  }
  // 結果のあと：見込みと本当の当たりのずれから学ぶ。a：look の答え（組を選べなかったレースは null）
  learn(ctx,a,res){
    const r=ctx.race,F=(res?.finish||[]).filter(f=>/^[123]$/.test(String(f?.rank))).sort((x,y)=>x.rank-y.rank),top=F.map(f=>+f.n);
    if(a&&F.length===3&&F.every((f,i)=>+f.rank===i+1)){const y=a.k.some(k=>ataru(k,top))?1:0,P=Math.min(.97,Math.max(.002,a.P)),c=P*(1-P),z=a.z;
      if(this.n>=MIN)a.S.forEach((s,i)=>{this.e[i]+=hazure(naosuP(P,s),y)-hazure(P,y)});
      for(let i=0;i<D;i++){if(!z[i])continue;this.g[i]+=z[i]*(y-P);for(let j=0;j<D;j++)this.G[i][j]+=c*z[i]*z[j]}
      a.v.forEach((v,i)=>{if(!Number.isFinite(v))return;const m=this.m,d=v-m[3*i+1];m[3*i]++;m[3*i+1]+=d/m[3*i];m[3*i+2]+=d*(v-m[3*i+1])});
      if(++this.n%ME===0)this.w=null}
    // 荒れ方：3連複の払戻の大きさ（対数）
    if(!(+res?.pay>=100))return;const l=Math.log(+res.pay),day=r.date+'|'+r.venue,b=this.ba.get(r.venue)||[0,0];this.hi.set(day,[...(this.hi.get(day)||[]),l]);if(this.hi.size>60)this.hi.delete(this.hi.keys().next().value);this.ba.set(r.venue,[b[0]+1,b[1]+(l-b[1])/(b[0]+1)]);this.saikin=[...this.saikin,l].slice(-20);
  }
  copy(){const c=Object.create(Mikiwame.prototype);return Object.assign(c,this,{m:this.m.slice(),G:this.G.map(r=>r.slice()),g:this.g.slice(),e:[...this.e],hi:new Map(this.hi),ba:new Map(this.ba)})}
  // 画面用：見張っている情報の数・学んだレース・いまの答え（使っていれば、強く効いている情報の名前も）
  summary(){const i=this.ima,w=i==null?null:this.w?.[i]||(this.n>=MIN?toku(this.G,this.g,TSUYOSA[i]):null);return {kazu:K,n:this.n,tsukau:i!=null,sa:+(Math.min(...this.e.slice(0,-1))-MAKE).toFixed(1),...(w?{kiku:MIRU_MONO.map(([k],j)=>({k,w:+w[j+1].toFixed(3)})).sort((a,b)=>Math.abs(b.w)-Math.abs(a.w)).slice(0,3)}:{})}}
}
