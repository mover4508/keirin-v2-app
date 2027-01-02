// 1つのレースの中で、いろいろな方式を組み合わせて選ぶ（7.4.0、競輪）
//  利用者の指示（2027-01-02）「3連単専用ではなく、1つのレースの予想内で、複数の方式も可能とする。」「より競輪に投票する人たちの思考に近づける」
//  考える順番：①並びと主導権（どのラインが前に出るか）→ ②軸（予想の中心にする1人）→ ③相手と決まり方 → ④順番まで読めるなら3連単・2車単、3人までなら3連複、2人までならワイド・2車複 → ⑤見込みの低いレースは見送る
//  ・穴の線（honYen）は、どの方式でも同じ額。方式を問わず、線より戻りそうな組から、いちばん来やすく、戻りも悪くない組を選ぶ。だから方式は、レースごとに自然に混ざる
//  ・重なり（同じ着順で2つの組が当たること）は引いて数える。「どれか1つでも当たる見込み」がいちばん増える組を、1点ずつ足す
//  ・オッズや人気は見ない
//  残す形：全部の着順（1着→2着→3着）の見込みと、方式ごとの払戻の見込みの式だけ。組の一覧は、使うときに作る（1レース約1KB）
import {keyHou,houOf,carsOf} from './houshiki.mjs';
export const MIX=['S','R','E','Q','W'];
const P6=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]],HYO=new Map();
// 人数 N の、着順の番号の表。番号＝（3人の組の番号）×6＋（並べ方の番号）
export function hyou(N){
  let T=HYO.get(N);if(T)return T;
  const set=[],at=new Map();for(let a=0;a<N;a++)for(let b=a+1;b<N;b++)for(let c=b+1;c<N;c++){at.set(a*81+b*9+c,set.length);set.push([a,b,c])}
  const ban=new Int16Array(729).fill(-1);set.forEach((S,s)=>P6.forEach(([x,y,z],k)=>{ban[S[x]*81+S[y]*9+S[z]]=s*6+k}));
  const hito=[...Array(N).keys()],L=[],add=(h,I,o)=>L.push({h,I,o:Uint16Array.from(o)}),id=(a,b,c)=>ban[a*81+b*9+c];
  for(const a of hito)for(const b of hito)if(a!==b){const r=hito.filter(c=>c!==a&&c!==b);for(const c of r)add('S',[a,b,c],[id(a,b,c)]);add('E',[a,b],r.map(c=>id(a,b,c)));if(a<b){add('Q',[a,b],r.flatMap(c=>[id(a,b,c),id(b,a,c)]));add('W',[a,b],r.flatMap(c=>[[a,b,c],[b,a,c],[a,c,b],[b,c,a],[c,a,b],[c,b,a]].map(x=>id(...x))))}}
  for(const [a,b,c] of set)add('R',[a,b,c],P6.map(([x,y,z])=>id([a,b,c][x],[a,b,c][y],[a,b,c][z])));
  T={N,n:set.length*6,at,L,kazu:L.length};HYO.set(N,T);return T;
}
export const kazuMix=N=>hyou(N).kazu;
// look の着順の見込み（O：組の番号×6、set：組の人の番号）を、表の並びに直す
export function narabe(O,set,N){const T=hyou(N),o=new Float32Array(T.n);set.forEach((S,s)=>{const U=[...S].sort((a,b)=>a-b),t=T.at.get(U[0]*81+U[1]*9+U[2]);P6.forEach(([x,y,z],k)=>{const V=[S[x],S[y],S[z]];o[t*6+P6.findIndex(p=>U[p[0]]===V[0]&&U[p[1]]===V[1]&&U[p[2]]===V[2])]=O[s*6+k]})});return o}
// 払戻の見込みの式（hou.mjs の yen・sen と同じ計算）。S：方式ごとの [払い戻される割合, w0, w1, w2, k, c0, c1, w3]
//  u（7.5.0）：その組への集まり方の読み（7.11.0から nedan.mjs。本当の払戻だけから学ぶ）。払戻は、来やすさではなく、集まり方で決まるため。読みが無いときは、自分の見込み p で代える
export const yenOf=([rate,w0,w1,w2,k,,,w3=0],p,u=p)=>{p=Math.max(p,1e-7);u=Math.max(u,1e-7);const z=Math.log(1/u)-2;return Math.round(Math.max(100,100*rate/u*Math.exp(Math.max(-2.5,Math.min(2.5,w0+w1*z+w2*z*z/4+w3*Math.log(u/p))))*k))};
const eOf=([rate,,,,,c0,c1],p,y)=>Math.max(30*rate,Math.min(170*rate,c0+c1*(p*y-100*rate)));
// 全部の方式の、全部の組：T.L と同じ並びの 見込み p・戻る額 y・100円あたりの戻り e
//  minp：見込みがこれより低い組は、額を計算しない（0のまま）。学習のループが、たくさんの案を比べるとき用
//  u：その組への集まり方の読み（X.U が無ければ p と同じ）
//  同じ表を続けて使うときは、前の答えをそのまま返す（7.5.0。1レースで4回、同じ計算をしていた）
let mae=null;
export function zenbu(X,minp=0){if(mae?.X===X&&mae.O===X.O&&mae.S===X.S&&mae.U===X.U&&mae.minp===minp)return mae.Z;const Z=zenbu0(X,minp);mae={X,O:X.O,S:X.S,U:X.U,minp,Z};return Z}
function zenbu0(X,minp){const T=hyou(X.ns.length),n=T.kazu,U=X.U,p=new Float64Array(n),u=U?new Float64Array(n):p,y=new Float64Array(n),e=new Float64Array(n);T.L.forEach((t,i)=>{let s=0;for(const o of t.o)s+=X.O[o];p[i]=s;if(s>=minp){if(U){let v=0;for(const o of t.o)v+=U[o];u[i]=v}y[i]=yenOf(X.S[t.h],s,u[i]);e[i]=eOf(X.S[t.h],s,y[i])}});return {T,p,u,y,e}}
export const nameOf=(X,t)=>keyHou(t.h,t.I.map(i=>X.ns[i]));
// 組の名前から、表の番号を引く（無ければ -1）
export function banOf(X,k){const T=hyou(X.ns.length),h=houOf(k),by=T.by||(T.by=new Map(T.L.map((t,i)=>[t.h+t.I.join(),i]))),I=carsOf(k).map(n=>X.ns.indexOf(n));if(h==='R'||h==='Q'||h==='W')I.sort((a,b)=>a-b);return by.get(h+I.join())??-1}
// 確かめに使う一覧：見込みと戻る額のある組（y 以上、p 以上）
export function ichiran(X,miny=0,minp=0){const {T,p,y,e}=zenbu(X),o={k:[],p:[],y:[],e:[]};T.L.forEach((t,i)=>{if(y[i]>=miny&&p[i]>=minp&&p[i]>0){o.k.push(nameOf(X,t));o.p.push(p[i]);o.y.push(y[i]);o.e.push(e[i])}});return o}
// 見送りの線（7.8.0）：選んだ組の、どれか1つでも当たる見込みが、これに届かないレースは見送る。線は点数に合わせる（3点で miMin、2点・1点は、使うお金が少ない分だけ低い。下げ方は miTen：0＝同じ線、1＝点数に比例）
export const miSen=(pol,n)=>pol.miMin*(n/3)**pol.miTen;
// 見込み P を、s だけ直す（s は mikiwame.mjs が学ぶ。0なら、そのまま）
export const naosuP=(P,s)=>{if(!s||!(P>0))return P;P=Math.min(.97,Math.max(.002,P));return 1/(1+Math.exp(-(Math.log(P/(1-P))+s)))};
// いくつかの組のうち、どれか1つでも当たる見込み
const dore=(X,T,I)=>{const c=new Uint8Array(T.n);let s=0;for(const i of I)for(const o of T.L[i].o)if(!c[o]){c[o]=1;s+=X.O[o]}return s};
// 組を選ぶ。答え：ids 選んだ組（T.L の番号。先頭が本線）・jiku 軸（人の番号）・P どれか当たる見込み・plans 1〜3点の案
//  pol：honYen 穴の線　houMin 1点ごとに増える当たりの見込みの下限　modoB 戻りの重み　wakuMin 中穴の枠の下限（大穴は、額の割合だけ下げる）　jikuN 軸の候補の人数
//  an：1〜3点の案も作るか（記録に残すときだけ要る）
//  7.11.0（利用者の指示「点数も制限なし」、2027-01-02）：点数の上限をなくした。1点ずつ足していき、「当たって、使った額の goal 倍より多く戻る見込み」（G）が、いちばん高くなった所で止める。
//   点数を増やすと、当たりは増えるが、使う額も増えるので、当たっても増えないこと（取りガミ）が多くなる。G は、その両方を見た値。だから、上限を決めなくても、レースごとに自然に止まる
//   本物の記録 約1,090レース：3点までと比べて、当たりは約18％→約36％、増えて終わったレースは約17％→約33％。100円あたりの戻りは変わらない（どちらも、運の幅の中）。1レースに使う額は、平均で約2.6点→約7点になる
const phi=x=>{const t=1/(1+.2316419*Math.abs(x)),p=.3989422804014327*Math.exp(-x*x/2)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return x<0?p:1-p};
const SUSUMU=6; // いちばん良い所から、これだけ足しても良くならなければ、やめる
// 選んだ組 ids で「当たって、使った額の goal 倍より多く戻る見込み」。額は、見込み（平均）ではなく真ん中で見る（S の5つめ k＝平均÷真ん中、9つめ＝本当の額のちらばり）
export function fueru(X,Z,ids,goal=1){const T=Z.T,t=new Float64Array(T.n);for(const i of ids){const v=Z.y[i]/(X.S[T.L[i].h][4]||1);for(const o of T.L[i].o)t[o]+=v}const sg=chirabari(X),c=Math.log(100*ids.length*goal);let G=0;for(let o=0;o<T.n;o++)if(t[o]>0)G+=X.O[o]*phi((Math.log(t[o])-c)/sg);return G}
const chirabari=X=>{let s=0,n=0;for(const h of MIX){const v=X.S[h]?.[8];if(v>0){s+=v;n++}}return n?s/n:.42};
export function erande(X,pol,[y1,y2],an=true,goal=1){
  const Z=zenbu(X,an?0:Math.min(pol.houMin,pol.wakuMin*y1/y2)*.99),{T,p,y,e}=Z,N=X.ns.length,low=X.low,R=100*X.S.S[0],b=pol.modoB,mn=Math.max(1e-9,pol.houMin-1e-7),A=[];
  for(let i=0;i<T.kazu;i++)if(y[i]>=pol.honYen&&y[i]>low&&p[i]>0)A.push(i);
  const w=new Map(A.map(i=>[i,(e[i]/R)**b]));
  // 1点ずつ足す。min：増える当たりの見込みの下限。pool：選べる組
  const tasu=(pool,n,min,ids=[])=>{const c=new Uint8Array(T.n);let tot=0;const put=i=>{for(const o of T.L[i].o)c[o]=1};ids=[...ids];ids.forEach(put);
    while(ids.length<n){let s0=0,g0=-1,i0=-1;for(const i of pool){if(ids.includes(i)||p[i]<min)continue;let g=0;for(const o of T.L[i].o)if(!c[o])g+=X.O[o];if(g<min)continue;const s=g*w.get(i);if(s>s0||s===s0&&g>g0){s0=s;g0=g;i0=i}}if(i0<0)break;ids.push(i0);put(i0);tot+=s0}return {ids,tot}};
  const B=A.filter(i=>p[i]>=mn);let best={ids:[],tot:0,jiku:-1};
  // 軸にできるのは、3着までに入る見込みが高い順に jikuN 人まで（初めは1人）。競輪ファンの言う軸＝いちばん頼れる選手。
  //  誰でも軸にできる形と比べて、当たりの割合は同じだった（本物の記録 約1,040レース。17.3％と17.5％）。見込みの低い選手を軸と呼ぶより、ずっと分かりやすい
  const p3=new Float64Array(N);T.L.forEach((t,i)=>{if(t.h==='R')for(const j of t.I)p3[j]+=p[i]});const jun=[...p3.keys()].sort((a,b)=>p3[b]-p3[a]).slice(0,pol.jikuN||1);
  // 点数を決める：来やすくて戻りも良い順に足していき、G がいちばん高い所までを選ぶ
  const kimeru=pool=>{const L=pool.map(i=>[i,p[i]*w.get(i)]).sort((a,c)=>c[1]-a[1]||a[0]-c[0]),c=new Uint8Array(T.n),t=new Float64Array(T.n),use=new Uint8Array(T.kazu),sg=chirabari(X),kano=[],ids=[];let G=0,n=0,tot=0,sum=0;
    while(ids.length<L.length){let s0=0,g0=-1,i0=-1;for(const [i,ue] of L){if(ue<s0)break;if(use[i])continue;let g=0;for(const o of T.L[i].o)if(!c[o])g+=X.O[o];if(g<mn)continue;const s=g*w.get(i);if(s>s0||s===s0&&g>g0){s0=s;g0=g;i0=i}}
      if(i0<0)break;ids.push(i0);use[i0]=1;sum+=s0;const v=y[i0]/(X.S[T.L[i0].h][4]||1);for(const o of T.L[i0].o){if(!c[o]){c[o]=1;kano.push(o)}t[o]+=v}
      const k=Math.log(100*ids.length*goal);let now=0;for(const o of kano)now+=X.O[o]*phi((Math.log(t[o])-k)/sg);if(now>G+1e-12){G=now;n=ids.length;tot=sum}else if(ids.length>=n+SUSUMU)break}
    return {ids:ids.slice(0,n),G,tot}};
  for(const j of jun){const r=kimeru(B.filter(i=>T.L[i].I.includes(j)));if(r.G>(best.G||0)+1e-12)best={...r,jiku:j}}
  // 中穴・大穴の枠：3点以上のレースで、まだ中穴も大穴も無ければ、いちばん後の1点を、軸の入った、見込みのある中穴か大穴に入れ替える（無ければ、そのまま）
  let ids=best.ids;const jiku=best.jiku;
  const ato=ids.length-1;if(ids.length>=3&&pol.wakuMin>0&&!ids.some(i=>y[i]>=y1)){const c=new Uint8Array(T.n);for(const i of ids.slice(0,ato))for(const o of T.L[i].o)c[o]=1;let s0=0,x=-1;for(const i of A){if(y[i]<y1||!T.L[i].I.includes(jiku))continue;const lim=pol.wakuMin*(y[i]<y2?1:y1/y2);if(p[i]<lim-1e-9)continue;let g=0;for(const o of T.L[i].o)if(!c[o])g+=X.O[o];if(g<lim-1e-9)continue;const s=g/lim*w.get(i);if(s>s0){s0=s;x=i}}if(x>=0&&!ids.includes(x))ids=[...ids.slice(0,ato),x]}
  // 1〜3点の案（点数の比較と、見送りの答え合わせに使う）：選んだ点数の案は、選んだ組そのもの。ほかは、同じ軸で足し引きする
  const pool=jiku>=0?A.filter(i=>T.L[i].I.includes(jiku)):A,plans=[];for(let n=1;an&&n<=Math.min(3,A.length);n++){let P=n<=ids.length?ids.slice(0,n):tasu(pool,n,1e-9,ids).ids;if(P.length<n)P=tasu(A,n,1e-9,P).ids;if(P.length<n)P=[...P,...A.filter(i=>!P.includes(i)).sort((a,c)=>p[c]-p[a]).slice(0,n-P.length)];plans.push(P)}
  return {Z,A,ids,jiku,P:ids.length?Math.min(1,dore(X,T,ids)):0,G:ids.length?fueru(X,Z,ids,goal):0,plans,best:B.length?Math.max(...B.map(i=>p[i])):A.length?Math.max(...A.map(i=>p[i])):0};
}
// 展開の読み：主導権を取りそうな選手（ラインの先頭で、Bの回数がいちばん多い人）と、その人が残る・すぐ後ろの番手が差す・ほかの人が1着、の見込み。並びの分からないレースは null
export function tenkai(X,riders){
  const T=hyou(X.ns.length),p1=new Float64Array(X.ns.length);for(const t of T.L)if(t.h==='E')for(const o of t.o)p1[t.I[0]]+=X.O[o];
  const L=riders.map((r,i)=>({i,r})).filter(x=>(x.r.lineSize??1)>1&&+x.r.linePos===1&&x.r.line!=null).sort((a,b)=>(b.r.B||0)-(a.r.B||0)||(b.r.nige||0)-(a.r.nige||0)||p1[b.i]-p1[a.i]);if(!L.length||!(L[0].r.B>0))return null;
  const s=L[0],m=riders.findIndex(r=>r.line===s.r.line&&+r.linePos===2);return {s:X.ns[s.i],...(m>=0?{m:X.ns[m]}:{}),p:[p1[s.i],m>=0?p1[m]:0].map(v=>+v.toFixed(3))};
}
// 方式の選び方を、ことばにする（画面用）
export const YAKU={S:'1着から3着まで、順番も読めた組',E:'1着と2着の順番まで読めた組',R:'来る3人は読めるが、順番は決めない組',Q:'1着・2着の2人は読めるが、順番は決めない組',W:'3着までに入る2人だけを読む組'};
export const yakuOf=k=>YAKU[houOf(k)];
