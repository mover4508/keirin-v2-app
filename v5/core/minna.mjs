// みんなの選び方の先読み（6.50.0）：出走表だけを見て「このレースなら、みんなはどの組を選びそうか」を当てる。
//  ・ねらい：予想が当たっても、みんなも同じ組を選んでいれば、払戻が安くてプラスにならない。だから、みんなが選びすぎる組を外す
//  ・買うレースのオッズは見ない。練習に使うのは、終わったレースのオッズだけ（利用者の了承、2026-12-28）。結果が出たあとに1レースずつ学ぶ
//  ・使い道は「うまみ」＝来る見込み÷みんなの選び方の見込み（policy.mjs の ownEdge）。競輪では、7.5.0から次の2つにも使う（利用者の了承、2027-01-02「混ぜる」）
//    ①来る見込みに、少し混ぜる（Maze）　②来たらいくらか、の見込みの元にする（hou.mjs）。どちらも、これから走るレースのオッズは見ない
//  ・本物の記録：先読みは、みんなの選び方のばらつきの84％を言い当てた（後ろの300レース。自分の予想をそのまま使うと66％）
//  ・オートは、締切のオッズを集めていないので、練習できない。そのときは何もしない（うまみ＝なし）
import {statFeatures,solve,PAY_W} from './stat.mjs';
import {comboSet} from './combos.mjs';
const LAM=3,WEIGHT=35,MIN=40;
// みんなが、どれくらい本命に集まるか（7.9.0、競輪）。利用者の指摘「区分違いが多く見られる」「区分違いは、見送りにも繋がっています」から見つけた、本当の読み違い：
//  先読みは「どの組が人気か」は読めていたが、「どれくらい集まるか」は、どのレースも同じとみなしていた。本当は、ガールズ・単騎の多いレース・力の差の大きいレースほど集まり、ラインの長いレースほど散らばる
//  そこで、集まり方の強さ（先読みを何乗すると、本当の売れ方に合うか）を、レースの種類から学ぶ。練習に使うのは、終わったレースのオッズだけ。これから走るレースのオッズは見ない
//  本物の記録 約930レース（どのレースも、それより前の結果だけで学ぶ）：本当の売れ方とのずれは 0.118→0.107（差÷ゆれ 8）。混ぜたあとの3人の組の外れは、1レースあたり0.009小さくなった（ゆれ0.003）
const hira=a=>{const m=a.reduce((x,y)=>x+y,0)/a.length;return Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length)},ju=(R,k)=>R.map(r=>+r[k]||0).sort((a,b)=>b-a);
export const ATSUMARI=[['人数',o=>o.R.length],['ガールズ',o=>/ガール/.test(o.r.div)?1:0],['グレード',o=>({FI:1,GIII:2,GII:3,GI:3,GP:3})[o.r.grade]??0],['レースの番号',o=>+o.r.round],['夜のレース',o=>{const t=Date.parse(o.r.close);return Number.isFinite(t)?+(new Date(t+9*36e5).getUTCHours()>=20):NaN}],
  ['ラインの数',o=>o.ln.length||NaN],['いちばん長いライン',o=>o.ln.length?Math.max(...o.ln):NaN],['単騎の人数',o=>o.ln.length?o.ln.filter(x=>x===1).length:NaN],['逃げの選手の人数',o=>o.R.filter(x=>/逃/.test(x.style)).length],['先に動く回数の最大',o=>ju(o.R,'B')[0]],
  ['3着までの割合の散らばり',o=>hira(ju(o.R,'top3'))],['近ごろの着の散らばり',o=>hira(ju(o.R,'form'))],['得点の散らばり',o=>hira(o.sc)],['得点の1位と2位の差',o=>o.sc[0]-o.sc[1]],['得点の3位と4位の差',o=>o.sc[2]-o.sc[3]],['級の散らばり',o=>hira(ju(o.R,'clsRank'))],['年の平均',o=>ju(o.R,'age').reduce((a,b)=>a+b,0)/o.R.length],
  ['記者の印の強さ',o=>ju(o.R,'mark')[0]],['印の無い人数',o=>o.R.filter(x=>!+x.mark).length],['くわしい情報があるか',o=>o.R.some(x=>x.sz)?1:0],['先読みの1番人気',o=>Math.log(Math.max(...o.w,1e-9))],['先読みの迷い',o=>-o.w.reduce((s,x)=>s+(x>0?x*Math.log(x):0),0)]];
const TK=ATSUMARI.length,TD=TK+1,HIKAE=[10,40,160],TMIN=60,HABA=.7; // HIKAE：控えめさの候補（結果で選ぶ。「直さない」も候補）　HABA：直す幅の上（e^0.7＝約2倍まで）
const beki=(w,t)=>{if(!t)return w;const g=Math.exp(t);let s=0;const r=Float64Array.from(w,x=>{const v=Math.max(x,1e-9)**g;s+=v;return v});return r.map(x=>x/s)};
const zure=(pm,w)=>{let s=0;for(let i=0;i<pm.length;i++)if(pm[i]>0)s+=pm[i]*Math.log(pm[i]/Math.max(w[i],1e-9));return s};
// 本当の売れ方に、いちばん合う強さ（対数）
export function aTsuyosa(pm,w){let a=-.9,b=.9;for(let i=0;i<20;i++){const c=a+(b-a)*.382,d=a+(b-a)*.618;if(zure(pm,beki(w,c))<zure(pm,beki(w,d)))b=d;else a=c}return (a+b)/2}
// 選手ごとの「みんなの見方」の直し（7.10.0、競輪）：先読みより、いつも人気になる選手・ならない選手がいる。前を走る人の先行の回数・前走の着・ほかのサイトの評価など33個の情報と、
//  その選手の前のレースでのずれ（くせ）から、先読みを直す。練習に使うのは、終わったレースのオッズだけ。控えめさは結果で選び、「直さない」も候補に入れる
//  本物の記録 約930レース（どのレースも、それより前の結果だけで学ぶ）：本当の売れ方とのずれは 0.107→0.099。混ぜたあとの3人の組の外れは、さらに1レースあたり0.007小さくなった（ゆれ0.002。前半も後半も同じ向き）
const su=x=>x==null||x===''?NaN:+x,wari=a=>a?.[1]>=5?a[0]/a[1]:NaN,tonari=(R,r,d)=>r.lineSize>1?R.find(x=>x.lineSize>1&&x.line===r.line&&+x.linePos===+r.linePos+d):null;
export const MIKATA=[['前を走る人の先に動く回数',(r,R)=>su(tonari(R,r,-1)?.B)],['前を走る人の得点',(r,R)=>su(tonari(R,r,-1)?.score)],['後ろを走る人の得点',(r,R)=>su(tonari(R,r,1)?.score)],['前を走る人がいない',(r,R)=>tonari(R,r,-1)?0:1],['出走の数',r=>su(r.starts)],['1番車',r=>+(+r.n===1)],['車番',r=>su(r.n)],['ラインの4番手から後ろ',r=>+(r.lineSize>1&&r.linePos>=4)],
  ['前走の着',r=>-su(r.recent?.[0])],['2走前の着',r=>-su(r.recent?.[1])],['まくりの数',r=>su(r.makuri)],['差しの数',r=>su(r.sashi)],['逃げの数',r=>su(r.nige)],['マークの数',r=>su(r.marker)],['スタートの数',r=>su(r.S)],['先に動く回数',r=>su(r.B)],['年',r=>su(r.age)],['級',r=>su(r.clsRank)],['勝率',r=>su(r.win)],['得点',r=>su(r.score)],['3着までの割合',r=>su(r.top3)],
  ['ほかのサイトの評価',r=>su(r.sz?.w)],['記者の点数',r=>su(r.sz?.p)],['対戦の成績',r=>su(r.sz?.hm)],['前走の上がり',r=>-su(r.sz?.a)],['バンクでの成績',r=>wari(r.sz?.b)],['場所での成績',r=>wari(r.sz?.o)],['ラインでの成績',r=>wari(r.sz?.l)],['会場での成績',r=>wari(r.sz?.v)],['時間帯の成績',r=>wari(r.sz?.h)],['決まり手の合計',r=>su(r.kf)],['本命の印',r=>+(r.mark===5)],['印なし',r=>+(!r.mark)]];
const MK=MIKATA.length,MD=MK+2,HIKAE2=[10,30,100,300],KUSE=4,meiOf=r=>r.name?r.name+'|'+(r.term??''):null;
const newS=()=>({n:0,G:Array.from({length:MD},()=>new Float64Array(MD)),g:new Float64Array(MD),e:[...HIKAE2.map(()=>0),0],w:null,kuse:new Map()});
// 本当の売れ方と先読みのずれを、選手ごとの足し算に分ける（人気の組ほど重く見る）
export function nokori(pm,w,combos,at,N){
  const wt=Array.from(pm,Math.sqrt),sw=wt.reduce((a,b)=>a+b,0),y=Array.from(pm,(x,i)=>Math.log(x/Math.max(w[i],1e-9))),m=y.reduce((a,v,i)=>a+v*wt[i],0)/sw,G=Array.from({length:N},(_,i)=>{const r=new Float64Array(N);r[i]=1;return r}),g=new Float64Array(N),f=new Float64Array(N);
  combos.forEach((c,k)=>{const u=WEIGHT*wt[k]/sw;f.fill(-3/N);for(const n of c)f[at.get(+n)]+=1;for(let a=0;a<N;a++){g[a]+=u*f[a]*(y[k]-m);for(let b=0;b<N;b++)G[a][b]+=u*f[a]*f[b]}});return solve(G,g);
}
const newT=()=>({n:0,m:new Float64Array(3*TK),G:Array.from({length:TD},()=>new Float64Array(TD)),g:new Float64Array(TD),e:[...HIKAE.map(()=>0),0],w:null});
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
  constructor(){this.n=0;this.G=null;this.g=null;this.w=null;this.t=newT();this.s=newS()}
  // みんなの選び方の見込み（組ごと、合計1）。まだ練習が足りなければ null
  look(ctx,q){
    if(ctx.race.sport)return null;ctx.minnaF=minnaTable(ctx,q);if(this.n<MIN)return null;
    const w=this.w||(this.w=Float64Array.from(solve(this.G,this.g))),h=ctx.minnaF.map(f=>{let s=0;for(let j=0;j<w.length;j++)s+=f[j]*w[j];return s}),top=Math.max(...h);let z=0;const p=Float64Array.from(h,x=>{const e=Math.exp(x-top);z+=e;return e});
    const w0=p.map(x=>x/z),w1=this.mikata(ctx,w0);return beki(w1,this.atsumari(ctx,w1));
  }
  // 選手ごとの直しを、先読みに掛ける
  mikata(ctx,w){
    const R=ctx.race.riders,S=this.s||(this.s=newS()),X=R.map(()=>{const x=new Float64Array(MD);x[0]=1;return x});
    MIKATA.forEach(([,f],j)=>{const v=R.map(r=>f(r,R)),F=v.filter(Number.isFinite);if(F.length<2)return;const m=F.reduce((a,b)=>a+b,0)/F.length,s=Math.sqrt(F.reduce((a,b)=>a+(b-m)**2,0)/F.length);if(s>1e-9)v.forEach((x,i)=>{if(Number.isFinite(x))X[i][j+1]=Math.max(-3,Math.min(3,(x-m)/s))})});
    R.forEach((r,i)=>{const h=S.kuse.get(meiOf(r));if(h)X[i][MD-1]=KUSE*h[0]/(h[1]+KUSE)});
    if(!S.w&&S.n>=MIN)S.w=HIKAE2.map(l=>solve(S.G.map((a,i)=>{const c=a.slice();c[i]+=l;return c}),S.g));
    const E=S.w?S.w.map(b=>X.map(x=>{let s=0;for(let j=1;j<MD;j++)s+=b[j]*x[j];return s})):null,i=S.e.indexOf(Math.min(...S.e)),e=E&&i<HIKAE2.length?E[i]:null,at=new Map(R.map((r,i)=>[+r.n,i]));ctx.mika={X,E,w,at,kk:e&&i<HIKAE2.length?S.w[i][MD-1]:0,e};if(!e)return w;
    let z=0;const p=Float64Array.from(w,(v,k)=>{let s=0;for(const n of ctx.combos[k])s+=e[at.get(+n)];const q=Math.max(v,1e-9)*Math.exp(s);z+=q;return q});return p.map(x=>x/z);
  }
  manabuMikata(ctx,a,pm){
    const S=this.s,R=ctx.race.riders,N=R.length,t=nokori(pm,a.w,ctx.combos,a.at,N);if(a.E){a.E.forEach((E,j)=>{for(let i=0;i<N;i++)S.e[j]+=(t[i]-E[i])**2});for(let i=0;i<N;i++)S.e[HIKAE2.length]+=t[i]**2}
    a.X.forEach((x,i)=>{for(let j=0;j<MD;j++){if(!x[j])continue;S.g[j]+=x[j]*t[i];for(let k=0;k<MD;k++)S.G[j][k]+=x[j]*x[k]}});
    // くせ：ほかの情報で説明できない分だけを、選手ごとにためる
    R.forEach((r,i)=>{const k=meiOf(r);if(!k)return;const h=S.kuse.get(k)||[0,0];S.kuse.set(k,[h[0]+t[i]-(a.e?a.e[i]-a.kk*a.X[i][MD-1]:0),h[1]+1])});if(++S.n%5===0)S.w=null;
  }
  // 集まり方の強さの見込み（対数。0＝先読みのまま）。レースの種類から出し、これまで外れがいちばん小さかった控えめさを使う
  atsumari(ctx,w){
    const r=ctx.race,R=r.riders,T=this.t||(this.t=newT()),o={r,R,w,ln:(r.groups||[]).map(g=>g.length),sc:ju(R,'score')},v=Float64Array.from(ATSUMARI,([,f])=>{const a=+f(o);return Number.isFinite(a)?a:NaN}),z=new Float64Array(TD);z[0]=1;
    for(let i=0;i<TK;i++){const n=T.m[3*i],s=T.m[3*i+2];if(n>=30&&s>1e-9&&Number.isFinite(v[i]))z[i+1]=Math.max(-3,Math.min(3,(v[i]-T.m[3*i+1])/Math.sqrt(s/n)))}
    if(!T.w&&T.n>=TMIN)T.w=HIKAE.map(l=>solve(T.G.map((a,i)=>{const c=a.slice();c[i]+=i?l:.5;return c}),T.g));
    const S=HIKAE.map((_,j)=>{if(T.n<TMIN)return 0;let s=0;for(let i=0;i<TD;i++)s+=T.w[j][i]*z[i];return Math.max(-HABA,Math.min(HABA,s))});ctx.atsu={v,z,S,w};
    const j=T.e.indexOf(Math.min(...T.e));return T.n<TMIN||j>=HIKAE.length?0:S[j];
  }
  manabuAtsumari(a,pm){
    const T=this.t,y=aTsuyosa(pm,a.w);if(T.n>=TMIN){a.S.forEach((s,j)=>{T.e[j]+=(y-s)**2});T.e[HIKAE.length]+=y*y}
    for(let i=0;i<TD;i++){if(!a.z[i])continue;T.g[i]+=a.z[i]*y;for(let j=0;j<TD;j++)T.G[i][j]+=a.z[i]*a.z[j]}
    a.v.forEach((v,i)=>{if(!Number.isFinite(v))return;const m=T.m,d=v-m[3*i+1];m[3*i]++;m[3*i+1]+=d/m[3*i];m[3*i+2]+=d*(v-m[3*i+1])});if(++T.n%5===0)T.w=null;
  }
  // 結果のあと：終わったレースのオッズから出した、みんなの選び方 pm で練習する
  learn(ctx,pm){
    const F=ctx.minnaF;if(!F||!pm||pm.length!==F.length||!pm.every(x=>x>0))return;const D=F[0].length;if(ctx.mika){this.manabuMikata(ctx,ctx.mika,pm);this.manabuAtsumari(ctx.atsu,pm)}
    if(!this.G||this.g.length!==D){this.G=Array.from({length:D},(_,i)=>{const r=new Float64Array(D);r[i]=LAM;return r});this.g=new Float64Array(D);this.n=0}
    const y=Array.from(pm,Math.log),m=y.reduce((a,b)=>a+b,0)/y.length,u=WEIGHT/F.length;
    F.forEach((f,k)=>{const t=u*(y[k]-m);for(let i=0;i<D;i++){const v=f[i];if(!v)continue;this.g[i]+=v*t;const a=this.G[i],s=u*v;for(let j=0;j<=i;j++)a[j]+=s*f[j]}});
    this.n++;this.w=null;
  }
  copy(){const c=new Minna();c.n=this.n;c.w=this.w;if(this.G){c.G=this.G.map(r=>r.slice());c.g=this.g.slice()}const t=this.t;if(t)c.t={n:t.n,m:t.m.slice(),G:t.G.map(r=>r.slice()),g:t.g.slice(),e:[...t.e],w:t.w};const s=this.s;if(s)c.s={n:s.n,G:s.G.map(r=>r.slice()),g:s.g.slice(),e:[...s.e],w:s.w,kuse:new Map(s.kuse)};return c}
}

// 終わったレースの、みんなの選び方の元（7.5.0、競輪）：結果のページに載っている、確定した3連複のオッズ。練習にだけ使う。通信は増えない
//  残す形は {c:[車番],o:[オッズ。組の順番どおり]}（1レース約200文字）。全部の組がそろい、来た組のオッズが払戻と合うときだけ
export function motoOf(list,cars,wins){
  const c=[...cars].map(Number).sort((a,b)=>a-b),keys=comboSet(c).keys,by=new Map((list||[]).map(x=>[x.k,+x.odds])),o=keys.map(k=>by.get(k));
  if(c.length<5||!o.every(x=>x>=1)||!wins?.length||!wins.every(w=>by.has(w.k)&&Math.abs(by.get(w.k)*100-w.pay)<=Math.max(20,w.pay*.02)))return null;return {c,o};
}
export function motoShare(m,keys){
  if(!Array.isArray(m?.c)||!Array.isArray(m.o))return null;const by=new Map(comboSet(m.c).keys.map((k,i)=>[k,1/m.o[i]])),p=keys.map(k=>by.get(k));if(!p.every(x=>x>0&&Number.isFinite(x)))return null;const s=p.reduce((a,b)=>a+b,0);return p.map(x=>x/s);
}
// 来る見込みに、みんなの選び方の先読みを混ぜる（7.5.0、競輪）。混ぜる割合は人が決めず、これまでの結果で、いちばん外れの小さかった割合を使う。初めは3割
//  本物の記録 1,093レース：3人の組の外れは、1レースあたり0.0048小さくなった（ゆれ0.0019。前半0.0027・後半0.0070）。自分の予想が先読みよりずっと高く見ていた組は、本当の当たりが見込みの約8割しかなかった。混ぜると、この言いすぎが直る
const WARI=Array.from({length:11},(_,i)=>i/10);
export class Maze{
  constructor(){this.n=0;this.e=WARI.map(b=>10*(b-.3)**2)}
  get b(){return WARI[this.e.indexOf(Math.min(...this.e))]}
  static of(q,w,b){const p=Float64Array.from(q,(x,i)=>Math.max(x,1e-9)**(1-b)*Math.max(w[i],1e-9)**b);let s=0;for(const x of p)s+=x;return p.map(x=>x/s)}
  mix(q,w){const b=this.b;return b>0?Maze.of(q,w,b):q}
  learn(q,w,y){WARI.forEach((b,i)=>{this.e[i]-=Math.log(Maze.of(q,w,b)[y])});this.n++}
  copy(){const c=new Maze();c.n=this.n;c.e=[...this.e];return c}
}
