// 競艇の36エンジン（6.53.0）：競輪・オートと同じ本体（core/）を、そのまま競艇で動かすための部品。番号の役割も、ほかの2つとそろえてある。
//  どのエンジンも、オッズ・人気・票数を使わない。材料は、番組表・展示タイム・風と波・これまでの成績（techo.mjs の手帳）だけ。
//  競艇は枠（1〜6）の差がとても大きいので、どのエンジンも「枠の有利・不利」を土台にして、その上に1つずつ手がかりを足す
import {SPORTS,defaults,learnedRider,selfCal,baseOf,statQ} from '../core/engines.mjs';
import {normalize,trioFromTop3} from '../core/combos.mjs';
import {addKind} from '../core/utsushi.mjs';
import {solve} from '../core/stat.mjs';
import {WIN1} from './techo.mjs';
import {withKake,nameOf,narabe} from '../core/kuse.mjs';

// 項目（1艇ごと）。レースの中の平均との差で見る。分からない値は0＝ふつう
export const ITEMS=['2枠','3枠','4枠','5枠','6枠','全国勝率','当地勝率','全国2連対率','級','モーター','ボート','平均スタート','同じ枠での成績','枠のわりの良さ','近ごろの着順','今節の着順','展示タイム','体重','年齢','1枠の人の強さ','1枠と風','1枠と波','場の1コースの強さ','外枠のスタート','内へ動いた','外へ動いた','準優勝戦と優勝戦の1枠','1枠と、レースの番号','1コースで勝つ割合','すぐ内の艇より早いスタート','女子で、男女いっしょのレース','モーターの展示タイム','今節のレースのタイム','これまでの相手の強さ','6枠と、同じ枠での成績','展示タイムと波','6枠と波','半年のコースの3着まで','半年の外の3着まで',
  // 6.65.0（利用者の指示「予想に利用できる情報は、全て利用」）：手元にあったのに使っていなかったもの4つと、オリジナル展示の2つ
  'きょうの1走目の大敗','今節の大敗の割合','6着の多さ','モーターの勢い','一周の展示','まわり足の展示'];
//  進入コース（6.56.0）：枠の有利・不利は、実際に走るコースで決まる。スタート展示で並びが変わったら、2枠〜6枠の項目も、枠番ではなくコースで見る。
//  動いた艇は、助走が短くなるなどの損得があるので、別の項目で学ぶ（初めは0）
export const pos=r=>r.co||r.n;
const D=ITEMS.length,J=Object.fromEntries(ITEMS.map((n,i)=>[n,i]));
// 初めの重み（結果で直る）と、それをどれだけ信じるか
//  6.57.0で足した4つは、初めの重みを0にして、結果だけで決める（効かなければ0のまま）
//  6.65.0：オリジナル展示の2つ（一周・まわり足）は、公式の過去のファイルに書いていないので、手元の成績だけでは学べない。よその調べ（2026年9〜10月の2,844レース。コース・展示タイム・勝率・モーターをそろえた上で、1つぶん速いと一周+0.13・まわり足+0.12）を、少し割り引いて初めの重みにし、見に行ったレースの結果で直す
const PRIOR=[-1.2,-1.35,-1.5,-2,-2.6,.35,.05,0,.15,.12,0,.15,.3,.2,.1,.1,.25,.05,0,.1,-.05,-.03,3,.05,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,.1,.06],LAM=PRIOR.map((_,j)=>j<5?4:j>=43?100:20),LAMK=20; // LAMK：自動で足した掛け合わせの、初めの0をどれだけ信じるか
// 女子とみられる軽い人（6.61.0）：最低体重は女子47kg・男子52kgなので、51kg以上を0、47kg以下を1とする。女子どうし（軽い人が5人以上）のレースでは0
export const JOSHI=R=>R.filter(r=>r.w&&r.w<=50).length>=5?R.map(()=>0):R.map(r=>r.w?Math.max(0,Math.min(1,(51-r.w)/4)):0);
const CLS={A1:3,A2:2,B1:1,B2:0},zero=n=>new Float64Array(n);
const mid=(v,s)=>{const k=v.filter(x=>x!=null&&Number.isFinite(x));if(k.length<2)return v.map(()=>0);const m=k.reduce((a,b)=>a+b,0)/k.length;return v.map(x=>x==null||!Number.isFinite(x)?0:Math.max(-3,Math.min(3,(x-m)*s)))};
// 展示のタイム（一周・まわり足）を、そのレースの中の散らばりで割った値にする（速いほど大きい）。場によってはかり方がちがうので、秒のままではくらべない。4艇そろわなければ全部0
const nori=v=>{const k=v.filter(x=>x>0);if(k.length<4)return v.map(()=>0);const m=k.reduce((a,b)=>a+b,0)/k.length,s=Math.max(Math.sqrt(k.reduce((a,b)=>a+(b-m)**2,0)/k.length),.003*m);return v.map(x=>x>0?Math.max(-2.5,Math.min(2.5,(m-x)/s)):0)};
export function table(race){
  const R=race.riders,col=f=>R.map(f),P=n=>r=>pos(r)===n?1:0,wind=race.weather?.wind,wave=race.weather?.wave,win=mid(col(r=>r.win||null),1),st=mid(col(r=>r.d?.st),-33);
  const last=/優勝/.test(race.title||'')&&!/優勝者|進出/.test(race.title||'')?1:0,no=race.round?(race.round-6.5)/5.5:0,inner=R.map(r=>R.findIndex(x=>pos(x)===pos(r)-1));
  const c3=mid(col(r=>r.d?.c3),5),ex=mid(col(r=>r.ex),-20),nami=wave==null?0:(wave-3)/3;
  const C=[...[2,3,4,5,6].map(n=>col(P(n))),win,mid(col(r=>r.lwin||null),1),mid(col(r=>r.q2||null),.1),mid(col(r=>CLS[r.cls]),1),mid(col(r=>r.m2||null),.1),mid(col(r=>r.b2||null),.1),st,c3,mid(col(r=>r.d?.up),6),mid(col(r=>r.d?.form),-1),
    mid(col(r=>r.ks?.length?r.ks.reduce((a,b)=>a+b,0)/r.ks.length:null),-.7),ex,mid(col(r=>r.w),-.3),mid(col(r=>r.age),-.08),R.map((r,i)=>pos(r)===1?win[i]:0),R.map(r=>pos(r)===1&&wind!=null?(wind-3)/3:0),R.map(r=>pos(r)===1&&wave!=null?(wave-3)/3:0),R.map(r=>pos(r)===1?race.in||0:0),R.map((r,i)=>pos(r)>=4?st[i]:0),R.map(r=>r.co?Math.max(0,r.n-r.co):0),R.map(r=>r.co?Math.max(0,r.co-r.n):0),
    R.map(r=>pos(r)===1?last:0),R.map(r=>pos(r)===1?no:0),R.map(r=>pos(r)===1&&r.d?.w1!=null?5*(r.d.w1-WIN1):0),R.map((r,i)=>inner[i]>=0&&r.d?.st!=null&&R[inner[i]].d?.st!=null?Math.max(-2,Math.min(2,33*(R[inner[i]].d.st-r.d.st))):0),JOSHI(R),
    // 6.61.0：本物の5,446レースで、初めの重みを0から学ばせて効き目を確かめたもの
    mid(col(r=>r.d?r.d.mx||0:null),1),mid(col(r=>r.d?r.d.ts||0:null),1),mid(col(r=>r.d?.op),1),R.map((r,i)=>pos(r)===6?c3[i]:0),ex.map(v=>v*nami),R.map(r=>pos(r)===6?nami:0),
    // 6.63.0：選手の期別成績（半年分、kibetsu.mjs の kiOf）。手帳（45日分）では1つのコースに数走しかないので、足りなかった所
    mid(col(r=>r.k?.c3??null),1),mid(col(r=>r.k?.out??null),1),
    // 6.65.0：大敗は、着順の平均に入れても見えない。6着ばかりの人は、モーターか体の調子が悪く、3着までにも来にくい。本物の5,625レースで、初めの重みを0から学ばせて確かめた（CHANGES.md）
    col(r=>r.o1||0),col(r=>{const n=(r.ks?.length||0)+(r.kj?.length||0);return n?3*(r.ks.filter(x=>x===6).length+(r.kj?.match(/S/g)?.length||0))/(n+2):0}),col(r=>5*(r.d?.ow||0)),col(r=>5*(r.d?.mr||0)),
    nori(col(r=>r.lp)),nori(col(r=>r.ma))];
  return R.map((_,i)=>Float64Array.from(C,c=>c[i]));
}
// くせ探し（6.62.0、core/kuse.mjs）の素材：いまの材料に、1艇ごと・レースごとの値を足したもの。この中の掛け合わせから、残っているくせを自動で見つけて、材料に足す（cfg.stat.kake）
//  名前は、控えに残る値なので変えない（変えると、足した材料が効かなくなる）。分からない値は0＝ふつう
export const SOZAI=[...ITEMS,'1コース','内の艇の勝率','内の艇のスタート','内の艇の展示','外の艇の勝率','外の艇のスタート','外の艇の展示','1コースの艇の勝率','風','波','雨','時刻','レース番号','A1','B2','手帳なし','今節まだ','今節の1着の数','今節の直前が1着','今節の直前が6着','展示が一番','勝率が一番','30歳未満','50歳以上','57kg以上','軽い人','女子戦の勝率の人','モーターの2連対率','今節の走った数','半年のコースの1着','半年のコースのスタート','半年のコースのスタート順','能力指数','能力指数の伸び','フライングの回数','1着と3着の開き','チルト','展示のスタート','展示のスタートが一番','すぐ内の艇より早い展示のスタート','替えた部品の数','新しいプロペラ','調整した重さ'];
// 直前情報の素材（6.64.0）：スマホが締切前に見に行ったレースの分だけがある（1日50ほど。公式の過去のファイルには書いていない）。無いレースでは、全部0
const LATE=SOZAI.indexOf('チルト'),chokuzen=r=>r.riders.some(b=>b.pt!=null);
const KI=['c1','st','rk','ab','up','f','w']; // 期別成績のうち、材料に直には入れていないもの（6.63.0）
export function sozai(c){
  if(c.Q)return c.Q;const r=c.race,R=r.riders,X=c.X,at=new Map(R.map(b=>[pos(b),b])),ex=Math.min(...R.map(b=>b.ex||99)),bw=Math.max(...R.map(b=>b.win||0)),W=b=>b?.win?b.win-5.3:0,S=b=>b?.d?.st!=null?30*(b.d.st-.165):0,E=(b,o)=>b?.ex&&o?.ex?20*(o.ex-b.ex):0,one=at.get(1),t=r.close?new Date(Date.parse(r.close)+9*36e5).getUTCHours():14,wind=r.weather?.wind,wave=r.weather?.wave,B=x=>x?1:0,light=R.filter(b=>b.w&&b.w<=50).length;
  const ki=Object.fromEntries(KI.map(k=>[k,mid(R.map(b=>b.k?.[k]??null),1)])),ti=mid(R.map(b=>b.ti??null),1),es=mid(R.map(b=>b.es??null),-10),em=Math.min(...R.map(b=>b.es??9));
  return c.Q=R.map((b,i)=>{const p=pos(b),a=at.get(p-1),o=at.get(p+1),ks=b.ks||[],L=ks.at(-1);return Float64Array.from([...X[i],B(p===1),W(a),S(a),E(b,a),W(o),S(o),E(b,o),W(one),wind==null?0:(wind-3)/3,wave==null?0:(wave-3)/3,B(/雨/.test(r.weather?.sky||'')),(t-14)/3,r.round?(r.round-6.5)/5.5:0,B(b.cls==='A1'),B(b.cls==='B2'),B(!b.d?.n),B(!ks.length),ks.filter(x=>x===1).length,B(L===1),B(L>=6),B(b.ex&&b.ex===ex),B(b.win&&b.win===bw),B(b.age&&b.age<30),B(b.age>=50),B(b.w>=57),B(b.w&&b.w<=50),B(b.w&&b.w<=50&&light>=5),b.m2?(b.m2-33)/8:0,(ks.length-3)/3,...KI.map(k=>ki[k][i]),ti[i],es[i],B(b.es!=null&&b.es===em),b.es!=null&&a?.es!=null?Math.max(-2,Math.min(2,10*(a.es-b.es))):0,Math.min(3,b.pt||0),b.np||0,b.aw||0])});
}
// 順番に決まる模型：1着・2着・3着を、強さの割合で順に選ぶ。2着・3着は差がつきにくいので、強さを g2・g3 倍に弱める
//  nokori（6.61.0）：1コースの艇は、逃げられないと、2着・3着にも残りにくい（まくられたり差されたりすると、うしろまで下がる）。2着・3着を選ぶときだけ、1コースの強さをこの分だけ下げる
//   本物の5,446レースで、1コースが3着までに来る回数は、見込み4,626回に対して4,488回だった。.55で、外れ具合がいちばん小さくなった
export const NOKORI=.55;
const START={g2:.8,g3:.7,depth:4,scale:1,off:[]};
const force=(X,w)=>X.map(x=>{let v=0;for(let j=0;j<w.length;j++)v+=w[j]*x[j];return v});
const PERM=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
export function trio(s,combos,at,g2,g3,off=null){
  const top=Math.max(...s),a=s.map(v=>Math.exp(v-top)),b=s.map((v,i)=>Math.exp(g2*(v-top)-(off?off[i]:0))),c=s.map((v,i)=>Math.exp(g3*(v-top)-(off?off[i]:0))),A=a.reduce((x,y)=>x+y,0),B=b.reduce((x,y)=>x+y,0),C=c.reduce((x,y)=>x+y,0);
  return normalize(combos.map(k=>{const t=k.map(n=>at.get(n));let p=0;for(const [i,j,l] of PERM){const x=t[i],y=t[j],z=t[l],d=B-b[x],e=C-c[x]-c[y];if(d>1e-12&&e>1e-12)p+=a[x]/A*b[y]/d*c[z]/e}return p}));
}
// まとめて来るゆれ（6.57.0）：1コースが崩れると、外の艇がまとめて来る。3つの着順がばらばらに決まると考える計算では、これが出ない。
//  本物の6,876レースで、「4・5・6の組」は、見込み36回に対して91回来ていた（1を外して外が2艇の組は482→643回、1と2と3の中の2艇は1154→1314回）。
//  そこで、レースごとに「内寄り・ふつう・外寄り」の3通り（1:4:1）を考え、それぞれの確率を足し合わせる。sway＝ゆれの大きさ。.5 で、上のくせと合う（学習のループが直す）
export const SWAY=.5,LANE6=[-2.5,-1.5,-.5,.5,1.5,2.5].map(x=>x/Math.sqrt(35/12));
const YURE=[[0,2/3],[Math.sqrt(3),1/6],[-Math.sqrt(3),1/6]];
export function yure(s,lane,sway,combos,at,g2,g3,off=null){
  if(!(sway>0))return trio(s,combos,at,g2,g3,off);const q=new Float64Array(combos.length);for(const [z,p] of YURE){const t=trio(s.map((v,i)=>v+sway*z*lane[i]),combos,at,g2,g3,off);for(let i=0;i<q.length;i++)q[i]+=p*t[i]}return q;
}
// 着順（O：1着から）で、重み mu と、その確かさ P を1レース分直す。P はその場で書き換え、新しい mu を返す。競馬も同じものを使う
//  ゆれが無いとき：2回くり返して合わせる。ゆれがあるとき（lane・sway）：来た着順から、どちらへゆれたかの見込みを出し、その割合で1回合わせる
//  6.57.0：計算の中身は同じまま、速くした（予想の案を、過去の全レースで1つずつ試すため）
//  6.64.0：もっと速くした。段（1着・2着…）とゆれごとに D×D の表を足し込むのをやめ、先に「2人ごとの重み」（n×n の小さい表 A）にまとめてから、1回だけ D×D の表に直す。答えは同じ（丸めの差だけ）
const SB=new Map(),sbOf=D=>{let b=SB.get(D);if(!b)SB.set(D,b=Array.from({length:D},()=>new Float64Array(D)));return b};
export function manabu(X,O,mu,P,G,lane=null,sway=0,off=null){
  const D=mu.length,n=X.length,w=mu.slice(),s0=new Float64Array(n),s=new Float64Array(n),e=new Float64Array(n),g=new Float64Array(D),H=new Float64Array(D*D),out=new Uint8Array(n),R=new Float64Array(n),A=new Float64Array(n*n),V=new Float64Array(D),S=sbOf(D);
  const base=()=>{for(let i=0;i<n;i++){let v=0;const x=X[i];for(let j=0;j<D;j++)v+=w[j]*x[j];s0[i]=v}},shift=z=>{for(let i=0;i<n;i++)s[i]=s0[i]+(z?sway*z*lane[i]:0)};
  // 1人ずつ選ばれる確率（まだ残っている中で）。返す値は、来た人の確率の対数
  const choose=(f,y,t)=>{const h=t&&off;let m=-Infinity,z=0;for(let i=0;i<n;i++)if(!out[i]){const v=h?f*s[i]-off[i]:f*s[i];e[i]=v;if(v>m)m=v}for(let i=0;i<n;i++)if(!out[i]){e[i]=Math.exp(e[i]-m);z+=e[i]}for(let i=0;i<n;i++)if(!out[i])e[i]/=z;return Math.log(e[y])};
  // R：1人ごとの、傾きの重み（来たか−来る確率）。A：2人ごとの、ばらつきの重み（確率の対角−確率×確率）
  const pass=k=>{out.fill(0);for(let t=0;t<O.length;t++){const f=G[t<G.length?t:G.length-1],y=O[t],kf=k*f,ff=kf*f;choose(f,y,t);
      for(let i=0;i<n;i++)if(!out[i]){const p=e[i],a=ff*p;R[i]-=kf*p;A[i*n+i]+=a;for(let j=0;j<=i;j++)if(!out[j])A[i*n+j]-=a*e[j]}
      R[y]+=kf;out[y]=1}};
  const clear=()=>{R.fill(0);A.fill(0);g.fill(0);H.fill(0)};
  const step=()=>{
    for(let i=0;i<n;i++){const x=X[i],r=R[i];if(r!==0)for(let a=0;a<D;a++)g[a]+=r*x[a];
      V.fill(0);for(let j=0;j<n;j++){const c=j<=i?A[i*n+j]:A[j*n+i];if(c!==0){const u=X[j];for(let a=0;a<D;a++)V[a]+=c*u[a]}}
      for(let a=0;a<D;a++){const d=x[a];if(d!==0)for(let b=0,q=a*D;b<=a;b++)H[q+b]+=d*V[b]}}
    for(let a=0;a<D;a++)for(let b=0;b<a;b++)H[b*D+a]=H[a*D+b];
    for(let a=0;a<D;a++){let v=0;const r=P[a],Sa=S[a];for(let b=0;b<D;b++){v+=r[b]*(w[b]-mu[b]);Sa[b]=r[b]+H[a*D+b]}g[a]-=v}
    const d=solve(S,g);for(let a=0;a<D;a++)w[a]+=Math.max(-1,Math.min(1,d[a]))};
  if(sway>0){
    base();const l=YURE.map(([z,p])=>{shift(z);out.fill(0);let v=Math.log(p);for(let t=0;t<O.length;t++){v+=choose(G[t<G.length?t:G.length-1],O[t],t);out[O[t]]=1}return v}),m=Math.max(...l),k=l.map(v=>Math.exp(v-m)),K=k.reduce((a,b)=>a+b,0);
    clear();YURE.forEach(([z],i)=>{const p=k[i]/K;if(p>1e-4){shift(z);pass(p)}});step();
  }else for(let it=0;it<2;it++){clear();base();shift(0);pass(1);step()}
  for(let a=0;a<D;a++)for(let b=0,r=P[a];b<D;b++)r[b]+=H[a*D+b];return w;
}
// 着順の並び（1着から、艇の番目）
export const orderOf=(finish,ix)=>(finish||[]).filter(f=>/^\d+$/.test(String(f.rank))).sort((a,b)=>+a.rank-+b.rank).map(f=>ix.get(+f.n)).filter(i=>i!=null);
export class FuneStat{
  constructor(o={}){this.o={...START,...o};if(!this.o.kake?.length)delete this.o.kake;const on=j=>!this.o.off.includes(j),N=D+(this.o.kake?.length||0);this.mu=Float64Array.from({length:N},(_,j)=>j<D&&on(j)?PRIOR[j]*(j<5?1:this.o.scale):0);this.P=Array.from({length:N},(_,j)=>{const r=zero(N);r[j]=j>=D?LAMK*(this.o.lam??1):on(j)?LAM[j]*(this.o.lam??1):1e9;return r});this.n=0}
  // 項目が増えた版で、前の版が学んだ数値を続けて使う：足りない項目は、初めの重みから
  //  掛け合わせ（kake）の列は、いつも項目のうしろに並ぶ
  grow(kake=this.o.kake){const K0=this.o.kake||[],K=kake||[],k=this.mu.length-K0.length;if(k>=D&&K.map(nameOf).join('|')===K0.map(nameOf).join('|')||k<0)return;const f=narabe(this,k,K0,new FuneStat({...this.o,kake:K}),D,K);this.mu=f.mu;this.P=f.P;this.o=f.o}
  // 材料の表：足した掛け合わせがあれば、うしろに列を足す
  rows(c){const K=this.o.kake;if(!K?.length)return c.X;const key=JSON.stringify(K);if(c.kx?.key!==key)c.kx={key,X:withKake(c.X,K,SOZAI,sozai(c))};return c.kx.X}
  // くせ探し：1レースの形（材料の表・来た順番・段ごとの効き・1コースの引き・ゆれ）と、初めの値
  hajime(){const f=new FuneStat(this.o);return {mu:f.mu,P:f.P.map((r,i)=>r[i])}}
  kata(c,finish){const O=orderOf(finish,c.ix),w=this.sway;return O.length<3?null:{X:this.rows(c),O:O.slice(0,3),G:[1,this.o.g2,this.o.g3],sage:this.sage(c),ways:w>0?YURE.map(([z,p])=>[c.lane.map(v=>w*z*v),p]):null}}
  copy(){return Object.assign(Object.create(FuneStat.prototype),this,{mu:this.mu.slice(),P:this.P.map(r=>r.slice())})}
  get sway(){return this.o.sway??SWAY}
  // 2着・3着を選ぶときに、1コースから引く分
  sage(c){const v=this.o.nokori??NOKORI;return v&&c.lane?c.lane.map(x=>x===LANE6[0]?v:0):null}
  probs(c){return {q:yure(force(this.rows(c),this.mu),c.lane,this.sway,c.combos,c.ix,this.o.g2,this.o.g3,this.sage(c))}}
  // 1着・2着・3着を選ぶときの、1艇ずつの強さ（7.0.0、core/hou.mjs）。まとめて来るゆれ（YURE）の分だけ、強さの組を並べる
  tsuyosa(c){const s=force(this.rows(c),this.mu),off=this.sage(c),w=this.sway,o=this.o;return (w>0?YURE:[[0,1]]).map(([z,p])=>{const u=s.map((v,i)=>v+w*z*c.lane[i]),m=Math.max(...u),f=(g,h)=>Float64Array.from(u,(v,i)=>Math.exp(g*(v-m)-(h&&off?off[i]:0)));return {w:p,a:f(1),b:f(o.g2,1),c:f(o.g3,1)}})}
  update(c,k,finish){
    let O=orderOf(finish,c.ix);if(O.length<3)return;O=O.slice(0,Math.min(this.o.depth,c.X.length-1));
    this.mu=manabu(this.rows(c),O,this.mu,this.P,[1,this.o.g2,this.o.g3],c.lane,this.sway,this.sage(c));this.n++;
  }
  summary(){return {n:this.n,weights:[...ITEMS,...(this.o.kake||[]).map(nameOf)].map((name,j)=>({name,w:this.mu[j],sd:1/Math.sqrt(this.P[j][j])})),tau:1,trio:[]}}
}
addKind('FuneStat',FuneStat);

// ── 材料（レースの中で1回だけ作る）
const order=(R,v)=>{const s=R.map((r,i)=>[v[i],r.n]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]);return new Map(s.map((x,i)=>[x[1],i+1]))};
const windCls=w=>w==null?'不明':w<=2?'弱':w<=4?'中':'強',motorCls=m=>!m?'不明':m>=42?'良':m>=33?'中':'悪',ksCls=k=>{if(!k?.length)return 'なし';const m=k.reduce((a,b)=>a+b,0)/k.length;return m<=2.5?'良い':m<=3.5?'ふつう上':m<=4.5?'ふつう下':'悪い'};
const pick=(X,j)=>X.map(x=>x[j]);
function prepare(c){
  const R=c.riders,X=table(c.race);c.X=X;c.ix=new Map(R.map((r,i)=>[r.n,i]));c.byN=new Map(R.map(r=>[r.n,r]));c.atPos=new Map(R.map(r=>[pos(r),r.n]));c.lane=R.map(r=>LANE6[pos(r)-1]??0);
  c.exR=order(R,pick(X,J.展示タイム));c.stR=order(R,pick(X,J.平均スタート));c.winR=order(R,pick(X,J.全国勝率));c.seen=R.some(r=>r.ex!=null);
  // 展示の断層：速い順に並べて、いちばん差の大きい所で上と下に分ける
  {const v=R.map((r,i)=>[r.n,X[i][J.展示タイム]]).sort((a,b)=>b[1]-a[1]);let at=1,best=-1;for(let i=1;i<v.length;i++){const d=v[i-1][1]-v[i][1];if(d>best){best=d;at=i}}c.gap=new Map(v.map(([n],i)=>[n,c.seen?(i<at?'上':'下')+'|'+at:'不明']))}
}
const shapesOf=c=>c.fshapes||(c.fshapes=c.combos.map(x=>(x.some(n=>pos(c.byN.get(n))===1)?'1':'0')+'|'+x.filter(n=>pos(c.byN.get(n))>=4).length));
const L=(key,prior)=>(c,m,cfg)=>learnedRider(c,m,cfg,r=>key(c,r),undefined,prior?r=>m.ratio(prior(c,r),cfg.smooth):()=>1);
const P=(name,id)=>(c,m,cfg)=>trio(c.X.map(x=>{let v=0;for(let j=0;j<5;j++)v+=PRIOR[j]*x[j];return v+cfg.beta[id]*x[J[name]]}),c.combos,c.ix,cfg.stat.g2,cfg.stat.g3);
const ex=(c,r)=>c.seen?String(c.exR.get(r.n)):'不明';
const K={枠:(c,r)=>'23|'+pos(r),級:(c,r)=>'22|'+r.cls,勝率順:(c,r)=>'21|'+c.winR.get(r.n),場枠:(c,r)=>'19|'+c.race.venue+'|'+pos(r),枠級:(c,r)=>'20|'+pos(r)+'|'+r.cls,枠風:(c,r)=>'24|'+pos(r)+'|'+windCls(c.race.weather?.wind),展示順:(c,r)=>'25|'+ex(c,r),枠展示:(c,r)=>'26|'+pos(r)+'|'+ex(c,r),今節:(c,r)=>'27|'+pos(r)+'|'+ksCls(r.ks),モーター:(c,r)=>'28|'+pos(r)+'|'+motorCls(r.m2),ST順:(c,r)=>'29|'+pos(r)+'|'+c.stR.get(r.n),展開:(c,r)=>'D|'+pos(r)+'|'+c.stR.get(r.n)+'|'+(pos(r)>1?Number(c.stR.get(r.n)<c.stR.get(c.atPos.get(pos(r)-1))):''),断層:(c,r)=>'G|'+pos(r)+'|'+c.gap.get(r.n)};
const AGREE=new Set([7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,32]);
export const funeEngines=[
  {id:1,group:'較正',name:'予想の自己較正（全体）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C1|'+d)},
  {id:2,group:'較正',name:'予想の自己較正（場ごと）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C2|'+c.race.venue+'|'+d,d=>m.ratio('C1|'+d,cfg.smooth))},
  {id:3,group:'較正',name:'予想の自己較正（番組の強さごと）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C3|'+c.race.grade+'|'+c.field+'|'+d,d=>m.ratio('C1|'+d,cfg.smooth))},
  {id:4,group:'展開',name:'展開の読み（枠とスタートの早さ）',run:L(K.展開,K.枠)},
  {id:5,group:'展開',name:'組の形（1枠と外枠の人数）',run:(c,m,cfg)=>{const b=baseOf(c,m,cfg),S=shapesOf(c);return normalize(Array.from(b.q,(p,i)=>p*m.ratio('K|'+S[i],cfg.smooth)))}},
  {id:6,group:'選手',name:'展示タイムの断層',run:L(K.断層,K.枠)},
  {id:7,group:'選手',name:'枠と全国勝率',run:P('全国勝率',7)},
  {id:8,group:'選手',name:'枠と当地勝率',run:P('当地勝率',8)},
  {id:9,group:'選手',name:'枠とモーター',run:P('モーター',9)},
  {id:10,group:'選手',name:'同じ枠で3着までに入る割合',run:c=>trioFromTop3(new Map(c.riders.map(r=>[r.n,Math.max(.03,Math.min(.95,(r.d?.c3??3/c.field)+(r.d?.up??0)*.6))])),c.combos)},
  {id:11,group:'選手',name:'枠と級',run:P('級',11)},
  {id:12,group:'選手',name:'枠と平均スタート',run:P('平均スタート',12)},
  {id:13,group:'派生',name:'枠と展示タイム',run:P('展示タイム',13)},
  {id:14,group:'派生',name:'枠とボート',run:P('ボート',14)},
  {id:15,group:'派生',name:'枠と、1枠の人の強さ',run:P('1枠の人の強さ',15)},
  {id:16,group:'派生',name:'枠と、同じ枠での成績',run:P('同じ枠での成績',16)},
  {id:17,group:'派生',name:'枠と全国2連対率',run:P('全国2連対率',17)},
  {id:18,group:'派生',name:'枠のわりの良さ',run:P('枠のわりの良さ',18)},
  {id:19,group:'学習',name:'場と枠',run:L(K.場枠,K.枠)},
  {id:20,group:'学習',name:'枠と級の組',run:L(K.枠級,K.枠)},
  {id:21,group:'学習',name:'勝率の順位',run:L(K.勝率順)},
  {id:22,group:'学習',name:'級の組',run:L(K.級)},
  {id:23,group:'学習',name:'枠',run:L(K.枠)},
  {id:24,group:'学習',name:'枠と風',run:L(K.枠風,K.枠)},
  {id:25,group:'学習',name:'展示タイムの順位',run:L(K.展示順)},
  {id:26,group:'学習',name:'枠と展示タイムの順位',run:L(K.枠展示,K.枠)},
  {id:27,group:'学習',name:'枠と今節の着順',run:L(K.今節,K.枠)},
  {id:28,group:'学習',name:'枠とモーターの組',run:L(K.モーター,K.枠)},
  {id:29,group:'独自',name:'枠とスタートの順位',run:L(K.ST順,K.枠)},
  {id:30,group:'統計',name:'統計の模型（細かめ）',run:(c,m,cfg)=>statQ(c,m,cfg,0)},
  {id:31,group:'統計',name:'統計の模型（中くらい）',run:(c,m,cfg)=>statQ(c,m,cfg,1)},
  {id:32,group:'独自',name:'枠と近ごろの着順',run:P('近ごろの着順',32)},
  {id:33,group:'統計',name:'統計の模型（上位2着まで重く見る）',run:(c,m,cfg)=>statQ(c,m,cfg,3)},
  {id:34,group:'独自',name:'全組均等',run:c=>normalize(new Float64Array(c.combos.length).fill(1))},
  {id:35,group:'統計',name:'統計の模型（控えめ）',run:(c,m,cfg)=>statQ(c,m,cfg,2)},
  {id:36,group:'独自',name:'エンジンの合意',run:(c,m,cfg,done)=>{const n=new Float64Array(c.combos.length),T=Math.max(1,Math.round(cfg.k.consTop36));for(const [id,p] of done)if(AGREE.has(id))for(const i of [...p.keys()].sort((a,b)=>p[b]-p[a]).slice(0,T))n[i]++;return normalize(Array.from(n,x=>1+x**cfg.k.consPow36))}}
];
export const funeDefaults=Object.freeze({
  sport:'fune',
  beta:{7:.5,8:.4,9:.3,11:.4,12:.3,13:.4,14:.2,15:.4,16:.6,17:.3,18:.5,32:.3},
  smooth:20,sharpen:{},gamma:defaults.gamma,comb:defaults.comb,use:null,engineSet:defaults.engineSet,
  meta:{first:{30:.25,31:.35,35:.15,33:.15,7:.1},stack:[10,100,1000]},
  stat:{lams:[.5,1,4],...START},
  k:{floor:.01,capTop3:.97,consTop36:5,consPow36:2,selfBands:10}
});
SPORTS.set('fune',{name:'競艇',kotoba:{no:'艇',hito:'艇',hyo:'番組表',kie:'欠場'},rate:.75,ude:true,engines:funeEngines,defaults:funeDefaults,scopes:['全体','グレード'],scopeName:{グレード:'番組の強さ'},
  // 選んだレースは全部買う：荒れそうなレースは、毎朝、全国のレースの中から先に選んでいる（toru.mjs）
  //  6.63.0：うまみの大きいレースから選び、2点目からは、うまみが75円以上の組だけを足す（根拠は CHANGES.md。過去36日の1,296レースで、100円→90円が107円に。前半111円・後半103円。当たりの運を除くと84円→95円）
  //  6.64.0：朝に決めるのは12レースまで。ほかの候補は、締切前の展示タイムまで見て、うまみが82円以上の組があるレースだけを買う。同じ36日で、100円→107円が111円に（運を除くと95円→98円）。
  //   買うレースは1日36→22、当たるレースは10.6％→12.7％、続けて外れるのは最長60→36レース
  pol:{areAll:true,ownUma:1,addBack:90,pickUma:true,pickMin:90,pickSure:0}, // 6.66.0：戻りの見込みが100円を超える組だけ（renshu.mjs の sen100。過去49日・7,511レースで90円）。前は ownUma .75・addBack 75・pickMin 82・pickSure 12
  stats:cfg=>{const {lams,...o}=cfg.stat;return [...lams.map(lam=>new FuneStat({...o,lam})),new FuneStat({...o,lam:1,depth:2})]},
  moves(c,{put,scale}){
    const S=c.stat,st=(k,label,ok)=>scale('stat.'+k,'統計の模型の'+label,S[k],(x,v)=>{x.stat[k]=v},ok);
    st('g2','2着の決まり方',v=>v>.2&&v<1.6);st('g3','3着の決まり方',v=>v>.2&&v<1.6);st('scale','初めの重みの強さ');
    // まとめて来るゆれ（6.57.0）。0＝使わない
    {const v=S.sway??SWAY,w=(d,x)=>put('stat.sway'+d,'外の艇がまとめて来るゆれの大きさ '+v+'→'+x,y=>{y.stat.sway=x});if(v>0){w('+',+(v*1.3).toPrecision(3));w('-',+(v/1.3).toPrecision(3));w('.0',0)}else w('+',.3)}
    // 1コースの残りにくさ（6.61.0）。0＝使わない
    {const v=S.nokori??NOKORI,w=(d,x)=>put('stat.nokori'+d,'1コースが逃げられないときの残りにくさ '+v+'→'+x,y=>{y.stat.nokori=x});if(v>0){w('+',+(v+.15).toFixed(2));w('-',+Math.max(0,v-.15).toFixed(2));if(v>.15)w('.0',0)}else w('+',.3)}
    for(const v of [S.depth-1,S.depth+1])if(v>=3&&v<=5)put('stat.depth.'+v,'統計の模型が学ぶ着順 '+S.depth+'着まで→'+v+'着まで',x=>{x.stat.depth=v});
    for(let j=5;j<D;j++){const off=S.off.includes(j);put('stat.off.'+j,'統計の模型で「'+ITEMS[j]+'」を'+(off?'使う':'使わない'),x=>{x.stat.off=off?S.off.filter(i=>i!==j):[...S.off,j].sort((a,b)=>a-b)})}},
  vars(c){const S=c.stat;return [{name:'統計の模型',value:'初めの重みの信じ方'+S.lams.join('・')+'／2着・3着の決まり方'+S.g2+'・'+S.g3+'／外の艇がまとめて来るゆれ'+(S.sway??SWAY)+'／1コースの残りにくさ'+(S.nokori??NOKORI)+'／'+S.depth+'着まで学ぶ／使わない項目 '+(S.off.map(j=>ITEMS[j]).join('・')||'なし')+'／自分で見つけて足した材料 '+((S.kake||[]).map(nameOf).join('・')||'なし'),how:'学習のループ'}]},
  kuse:{names:SOZAI,base:ITEMS.length,rows:sozai,late:{from:LATE,has:chokuzen}},
  riderX:c=>c.X,prepare,shapes:shapesOf,
  remember(c,top,add){for(const r of c.riders){const hit=top.has(r.n)?1:0;for(const f of Object.values(K))add(f(c,r),hit)}}});
