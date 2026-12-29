// 統計の模型（5.16.0）：市場（オッズ・人気・票数）を使わずに、出走表の項目と過去の着順から、確率と統計で予想する。
// 1段目：選手の強さ＝項目の重み付きの和（レースの中で標準化）。着順全体を「1着を選ぶ→残りから2着を選ぶ…」の順位ロジット（プラケット・ルース）で表し、
//        重みをベイズの逐次更新（正規分布の事前→結果ごとにラプラス近似で事後へ）で学ぶ。着順が無い結果は、上位3人の6通りの順で重み付けする。
// 2段目：強さから出した組の確率を、確率の鋭さ（τ）と組の形（TRIO_FEATURES：ラインの結びつき・先頭どうし・単騎）で直す。これもベイズの逐次更新。
// どの予想も、その時点より前の結果だけで学ぶ（再現しても同じ値）。数値はすべて変数（engines.mjs の defaults.stat）。
import {venueOf} from './venues.mjs';
import {withKake,nameOf,narabe} from './kuse.mjs';

// 競輪場の都道府県（選手の府県の頭2文字と比べて「地元」を見る）。外部の項目④
export const PREF={函館:'北海',青森:'青森',いわき平:'福島',弥彦:'新潟',前橋:'群馬',取手:'茨城',宇都宮:'栃木',大宮:'埼玉',西武園:'埼玉',京王閣:'東京',立川:'東京',松戸:'千葉',千葉:'千葉',
  川崎:'神奈',平塚:'神奈',小田原:'神奈',伊東:'静岡',伊東温泉:'静岡',静岡:'静岡',名古屋:'愛知',岐阜:'岐阜',大垣:'岐阜',豊橋:'愛知',富山:'富山',松阪:'三重',四日市:'三重',福井:'福井',
  奈良:'奈良',向日町:'京都',和歌山:'和歌',岸和田:'大阪',玉野:'岡山',広島:'広島',防府:'山口',高松:'香川',小松島:'徳島',高知:'高知',松山:'愛媛',小倉:'福岡',久留米:'福岡',
  武雄:'佐賀',佐世保:'長崎',別府:'大分',熊本:'熊本'};
export const STAT_FEATURES=['得点','勝率','2連対率','3連対率','級班','予想の印','ギア','年齢','直近の着','近走の平均','S率','B率','自力の割合','期',
  '逃','追','ライン先頭','番手','ラインの人数','単騎','ラインの得点','地元','逃×333バンク','逃×強風','大きいラインの番手','直近の着×差しの多さ'];
// 組の形の項目（2段目）。6.21.0で3つめから後ろを足した。前は「同じラインの人が何人いるか」しか見ていなかった。
//  記録450R（各レースより前の結果だけで予想）：外れ具合 2.817→2.783（後ろ半分 2.823→2.783）。どれも並びから分かることだけで、市場は使わない
export const TRIO_FEATURES=['同じラインの組','ライン全員','先頭と番手','番手と3番手','先頭が2人以上','単騎の人数','3番手から後ろの人数','先頭と3番手だけ','先頭から3番手まで','2人ラインの2人','先頭と番手×自力'];
const K2=TRIO_FEATURES.length+1;
// 払戻の見込み（harai.mjs）と、みんなの選び方の先読み（minna.mjs）が使う項目の数。はじめの学び（tane/）の中の数値と、並びを合わせておくため、6.62.0より前の25個のまま
export const PAY_W=25;
const D=STAT_FEATURES.length,BIN=new Set([14,15,16,17,19,21,22,23,24]),FORM=8,SASHI=25;
// 選手ごとの項目（レースの中で標準化。0/1の項目は平均を引くだけ。欠けた値は平均＝0）
export function statFeatures(race,weather){
  const R=race.riders,v=venueOf(race.venue),home=PREF[race.venue]||PREF[v.name],wind=weather?.wind;
  const lineScore=new Map();for(const x of R){if(x.score==null)continue;const a=lineScore.get(x.line)||[];a.push(x.score);lineScore.set(x.line,a)}
  // 近走の平均（6.32.0）：全員に「番組の格で直した着」（kinsou.mjs）があれば、それを使う。無いレース（貼り付け・前の版）は、着の数字のまま。レースの中で比べるので、混ぜては使わない
  const kf=R.every(x=>x.kf!=null);
  const raw=R.map(x=>{const t=(x.nige??0)+(x.makuri??0),a=t+(x.sashi??0)+(x.marker??0),rec=(x.recent||[]).filter(n=>n>0),ls=lineScore.get(x.line)||[];
    return [x.score,x.win,x.top2,x.top3,x.clsRank,x.mark,x.gear,x.age,x.form,kf?x.kf:rec.length?rec.reduce((p,q)=>p+q,0)/rec.length:null,(x.S??0)/((x.starts??0)+1),(x.B??0)/((x.starts??0)+1),(t+.5)/(a+1),x.term,
      x.style==='逃'?1:0,x.style==='追'?1:0,x.linePos===1&&(x.lineSize??1)>1?1:0,x.linePos===2?1:0,x.lineSize??1,(x.lineSize??1)===1?1:0,ls.length?ls.reduce((p,q)=>p+q,0)/ls.length:null,
      home&&x.pref&&String(x.pref).slice(0,2)===home?1:0,x.style==='逃'&&v.bank!=null&&v.bank<=335?1:0,x.style==='逃'&&wind!=null&&wind>=4?1:0,x.linePos===2&&(x.lineSize??1)>=3?1:0,x.sashi??null]});
  const X=R.map(()=>new Float64Array(D));
  for(let k=0;k<D;k++){const vals=raw.map(x=>x[k]).filter(x=>x!=null&&Number.isFinite(x));if(!vals.length)continue;
    const m=vals.reduce((p,q)=>p+q,0)/vals.length,sd=Math.sqrt(vals.reduce((p,q)=>p+(q-m)**2,0)/vals.length);
    raw.forEach((x,i)=>{const val=x[k];X[i][k]=val==null||!Number.isFinite(val)?0:BIN.has(k)?val-m:sd>0?(val-m)/sd:0})}
  // 掛け合わせ（6.62.0）：どちらも、まわりとの差（標準化した値）どうしを掛ける
  for(const x of X)x[SASHI]*=x[FORM];
  return X;
}
// くせ探し（6.62.0、kuse.mjs）の素材：いまの項目に、1人ごと・レースごとの値を足したもの。この中の掛け合わせから、残っているくせを自動で見つけて、項目に足す（cfg.stat.kake）
//  名前は、控えに残る値なので変えない（変えると、足した項目が効かなくなる）。分からない値は0＝ふつう。オッズ・人気は入れない
export const RIN_SOZAI=[...STAT_FEATURES,'逃げの回数','まくりの回数','差しの回数','マークの回数','出走の数','着外の割合','1着の割合','前の人の得点','番手で、前の人の自力','先頭で、後ろの人の得点の高さ','先頭で、逃げが多い','先頭で、まくりが多い','ただ1人の自力の先頭','自力の先頭が3人以上のときの先頭','自力の先頭が3人以上のときの番手','単騎で自力','得点が一番','いちばん強い先頭のライン','3番手','車番の大きさ','1番車','直前が1着','直前が6着より下','近走のばらつき','30歳未満','50歳以上','ギアが高い','風','雨','333バンク','500バンク','車の数','ガールズ','大きな大会','S級のレース','夜','レース番号','ラインの数',
  // 6.65.0（利用者の指示「予想に利用できる情報は、全て利用」）：出走表に書いてあるのに、どこにも使っていなかったもの。選手の県とラインのつながり・先頭の力・大敗の多さ。
  //  本物の838レースで、残りのずれと同じ向きに動いていた（番手で地元、先頭も同じ地区：+0.46・z 2.6、ほかの先頭のバックの回数：−0.08・z 2.4 など）。まだ偶然と言い切れない大きさなので、材料には直接入れず、くせ探しで確かめてから使う
  '近走の6着より下の割合','同じ地区の競輪場','番手で地元','番手で地元で、先頭が同じ地区','番手で、先頭と同じ県','番手で、先頭と地区がちがう','先頭で、番手が地元','番手で、先頭のバックの回数','番手で、先頭の直近の着','先頭で、ほかの先頭のバックの回数'];
// 地区（6.65.0）：選手の府県の頭2文字 → 北日本・関東・南関東・中部・近畿・中国・四国・九州。ラインは、同じ地区の選手どうしで組むことが多い
const CHIKU=new Map(Object.entries({北日本:'北海青森岩手宮城秋田山形福島',関東:'茨城栃木群馬埼玉東京新潟長野山梨',南関東:'千葉神奈静岡',中部:'愛知岐阜三重富山石川',近畿:'福井滋賀京都奈良和歌大阪兵庫',中国:'鳥取島根岡山広島山口',四国:'徳島香川愛媛高知',九州:'福岡佐賀長崎大分熊本宮崎鹿児沖縄'}).flatMap(([k,s])=>s.match(/../g).map(x=>[x,k])));
const kenOf=b=>b?.pref?String(b.pref).slice(0,2):null,chikuOf=k=>k&&CHIKU.get(k)||null;
const kagiri=(v,a)=>Math.max(-a,Math.min(a,v)),yoru=t=>{const h=t?new Date(Date.parse(t)+9*36e5).getUTCHours():15;return h>=20?1:0};
export function rinSozai(c){
  if(c.Q)return c.Q;const r=c.race,R=r.riders,X=c.statX||(c.statX=statFeatures(r,c.weather)),B=x=>x?1:0,v=venueOf(r.venue),wind=c.weather?.wind,by=new Map();
  const mid=f=>{const a=R.map(f),q=a.filter(x=>x!=null&&Number.isFinite(x));if(q.length<2)return a.map(()=>0);const m=q.reduce((x,y)=>x+y,0)/q.length,s=Math.sqrt(q.reduce((x,y)=>x+(y-m)**2,0)/q.length);return a.map(x=>x==null||!Number.isFinite(x)||!(s>0)?0:kagiri((x-m)/s,3))};
  for(const b of R)if((b.lineSize??1)>1&&b.line!=null)by.set(b.line+'|'+b.linePos,b);
  const at=(b,d)=>(b.lineSize??1)>1?by.get(b.line+'|'+(b.linePos+d)):null,ji=b=>((b.nige||0)+(b.makuri||0)+.5)/((b.nige||0)+(b.makuri||0)+(b.sashi||0)+(b.marker||0)+1),top=b=>(b.lineSize??1)>1&&b.linePos===1,heads=R.filter(b=>top(b)||(b.lineSize??1)===1),nJ=heads.filter(b=>ji(b)>.6).length,best=Math.max(...R.map(b=>b.score||0)),head=Math.max(0,...R.filter(top).map(b=>b.score||0)),lead=b=>by.get(b.line+'|1');
  const C=[mid(b=>b.nige),mid(b=>b.makuri),mid(b=>b.sashi),mid(b=>b.marker),mid(b=>b.starts),mid(b=>b.starts?b.outs/b.starts:null),mid(b=>b.starts?b.firsts/b.starts:null),mid(b=>b.linePos>=2?at(b,-1)?.score??null:null),
    R.map(b=>b.linePos===2&&at(b,-1)?ji(at(b,-1))-.5:0),R.map(b=>top(b)&&at(b,1)?kagiri(((at(b,1).score||0)-(b.score||0))/5,3):0),R.map(b=>B(top(b)&&(b.nige||0)>(b.makuri||0))),R.map(b=>B(top(b)&&(b.makuri||0)>(b.nige||0))),R.map(b=>B(b.linePos===1&&nJ===1&&ji(b)>.6)),R.map(b=>B(top(b)&&nJ>=3)),R.map(b=>B(b.linePos===2&&nJ>=3)),R.map(b=>B((b.lineSize??1)===1&&ji(b)>.6)),R.map(b=>B(best>0&&b.score===best)),R.map(b=>B(head>0&&lead(b)?.score===head)),
    R.map(b=>B(b.linePos===3)),mid(b=>b.n),R.map(b=>B(b.n===1)),R.map(b=>B(b.recent?.[0]===1)),R.map(b=>B(b.recent?.[0]>=6)),mid(b=>{const a=(b.recent||[]).filter(x=>x>0);if(a.length<3)return null;const m=a.reduce((x,y)=>x+y,0)/a.length;return Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length)}),R.map(b=>B(b.age&&b.age<30)),R.map(b=>B(b.age>=50)),R.map(b=>B(b.gear>3.92))];
  const home=PREF[r.venue]||PREF[v.name]||null,area=chikuOf(home),ban=b=>b.linePos===2?at(b,-1):null,mine=b=>!!home&&kenOf(b)===home,back=b=>kagiri((b?.B||0)/6,3),
    E=[R.map(b=>{const a=(b.recent||[]).filter(x=>x>0);return a.filter(x=>x>=6).length/(a.length+2)}),R.map(b=>B(area&&chikuOf(kenOf(b))===area&&!mine(b))),R.map(b=>B(ban(b)&&mine(b))),R.map(b=>B(ban(b)&&mine(b)&&chikuOf(kenOf(ban(b)))===area)),R.map(b=>B(ban(b)&&kenOf(b)&&kenOf(ban(b))===kenOf(b))),R.map(b=>B(ban(b)&&chikuOf(kenOf(b))&&chikuOf(kenOf(ban(b)))&&chikuOf(kenOf(ban(b)))!==chikuOf(kenOf(b)))),R.map(b=>B(top(b)&&at(b,1)&&mine(at(b,1)))),R.map(b=>ban(b)?back(ban(b)):0),R.map(b=>{const a=ban(b)?.recent?.[0];return a>0?kagiri((a-4)/2,3):0}),R.map(b=>top(b)?Math.max(0,...heads.filter(x=>x!==b).map(back)):0)];
  const all=[wind==null?0:kagiri((wind-2)/2,3),B(/雨|雪/.test(c.weather?.sky||'')),B(v.bank!=null&&v.bank<=335),B(v.bank>=500),(R.length-7)/2,B(r.div==='ガールズ'),B(/^G/.test(r.grade||'')),B(R.some(b=>/^S/.test(b.cls||''))),yoru(r.close),r.round?(r.round-6.5)/5.5:0,new Set(R.map((b,i)=>(b.lineSize??1)>1?b.line:'x'+i)).size-3];
  return c.Q=R.map((b,i)=>Float64Array.from([...X[i],...C.map(x=>x[i]),...all,...E.map(x=>x[i])]));
}
// ── 小さな線形代数（コレスキー分解で解く）
const zeros=n=>new Float64Array(n),mat=(n,a=0)=>Array.from({length:n},(_,i)=>{const r=zeros(n);r[i]=a;return r});
// 作業用の置き場は大きさごとに1つを使い回す（1レースで何十回も解くため）
const LB=new Map();
export function solve(A,b){const n=b.length;let L=LB.get(n);if(!L)LB.set(n,L=mat(n));
  for(let i=0;i<n;i++){const Li=L[i],Ai=A[i];for(let k=0;k<=i;k++){const Lk=L[k];let s=Ai[k];for(let m=0;m<k;m++)s-=Li[m]*Lk[m];Li[k]=i===k?Math.sqrt(Math.max(s,1e-12)):s/Lk[k]}}
  const y=zeros(n);for(let i=0;i<n;i++){const Li=L[i];let s=b[i];for(let m=0;m<i;m++)s-=Li[m]*y[m];y[i]=s/Li[i]}
  for(let i=n-1;i>=0;i--){let s=y[i];for(let m=i+1;m<n;m++)s-=L[m][i]*y[m];y[i]=s/L[i][i]}return y}
// 順位ロジット：順番 order（添字）の対数尤度。g・H があれば勾配とフィッシャー情報を足す（w は重み）。H は下半分だけ（対称なので、使う前に mirror で写す）
// 作業用の置き場（項目の数ごとに1つ）
const BUF=new Map(),bufOf=n=>{let b=BUF.get(n);if(!b)BUF.set(n,b={MU:zeros(n),DEV:zeros(n),H:mat(n)});return b};
function rankLL(X,th,order,depth,g,H,w,out){
  const n=X.length,D=th.length,{MU,DEV}=bufOf(D),u=zeros(n),e=zeros(n),left=[];let ll=0;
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
const clearH=n=>{const H=bufOf(n).H;for(const r of H)r.fill(0);return H};
const mirror=H=>{for(let a=1;a<H.length;a++)for(let b=0;b<a;b++)H[b][a]=H[a][b];return H};
const perms3=t=>[[t[0],t[1],t[2]],[t[0],t[2],t[1]],[t[1],t[0],t[2]],[t[1],t[2],t[0]],[t[2],t[0],t[1]],[t[2],t[1],t[0]]];

// 着順の並び（1着から、選手の番目）
const orderOf=(finish,idx)=>(finish||[]).filter(f=>/^\d+$/.test(String(f.rank))).sort((a,b)=>+a.rank-+b.rank).map(f=>idx.get(+f.n)).filter(i=>i!=null),nameKey=K=>(K||[]).map(nameOf).join('|');
// 2段目の確率：項目の重み付きの和から
const stage2=(F,w)=>{let m=-Infinity,Z=0;const q=Float64Array.from(F,f=>{let v=0;for(let j=0;j<w.length;j++)v+=w[j]*f[j];if(v>m)m=v;return v});for(let i=0;i<q.length;i++){q[i]=Math.exp(q[i]-m);Z+=q[i]}for(let i=0;i<q.length;i++)q[i]/=Z;return q};
export class StatModel{
  constructor(o={}){
    this.o={lam:30,lam2:5,lamT:20,newton:3,depth:99,...o};if(!this.o.kake?.length)delete this.o.kake;const N=D+(this.o.kake?.length||0); // kake：くせ探しで足した掛け合わせ（6.62.0）。項目のうしろに並ぶ
    this.mu=zeros(N);this.P=mat(N,this.o.lam);                 // 1段目：重みの平均と精度（事前は平均0・精度 lam）
    this.mu2=zeros(K2);this.mu2[0]=1;this.P2=mat(K2,this.o.lam2);this.P2[0][0]=this.o.lamT; // 2段目：τ（初め1）・組の形（初め0）
    this.n=0;
  }
  // 項目が増えた版や、掛け合わせを足した形で、前に学んだ数値（はじめの学び）を続けて使う：足りない項目は0から（6.62.0）。kake：今の形の掛け合わせ
  grow(kake=this.o.kake){const K0=this.o.kake||[],K=kake||[],k=this.mu.length-K0.length;if(k>=D&&nameKey(K)===nameKey(K0)||k<0)return;const f=narabe(this,k,K0,new StatModel({...this.o,kake:K}),D,K);this.mu=f.mu;this.P=f.P;this.o=f.o}
  // 選手ごとの項目に、足した掛け合わせの列をつなげる
  rows(ctx,X){const K=this.o.kake;if(!K?.length)return X;const key=nameKey(K);if(ctx.kx?.key!==key)ctx.kx={key,X:withKake(X,K,RIN_SOZAI,rinSozai(ctx))};return ctx.kx.X}
  // くせ探し：1レースの形（材料の表・来た順番・段ごとの効き・欠車）と、初めの値。3着まで分からなければ null
  hajime(){const f=new StatModel(this.o);return {mu:f.mu,P:f.P.map((r,i)=>r[i])}}
  kata(ctx,finish){const race=ctx.race,X0=ctx.statX||(ctx.statX=statFeatures(race,ctx.weather)),idx=new Map(race.riders.map((x,i)=>[x.n,i])),dead=(race.scratched||[]).map(n=>idx.get(+n)).filter(i=>i!=null),O=orderOf(finish,idx).filter(i=>!dead.includes(i));
    return O.length<3?null:{X:this.rows(ctx,X0),O:O.slice(0,3),G:[1,1,1],dead}}
  copy(){const c=Object.create(StatModel.prototype);return Object.assign(c,this,{mu:this.mu.slice(),P:this.P.map(r=>r.slice()),mu2:this.mu2.slice(),P2:this.P2.map(r=>r.slice())})}
  // 組ごとの2段目の項目：［log 1段目の確率, 組の形…］。並びが分からないレースでは、組の形はどれも0
  trioFeatures(race,combos,p){
    const by=new Map(race.riders.map(x=>[x.n,x]));
    return combos.map((c,i)=>{const t=c.map(n=>by.get(n)),at=(x,k)=>(x.lineSize??1)>1&&x.linePos===k;let pr=0,ab=0,bc=0,ac=0,head=0,solo=0,tail=0,two=0,own=0;
      for(let a=0;a<3;a++){const x=t[a];if(at(x,1))head++;if((x.lineSize??1)>1&&x.linePos>=3)tail++;if(x.line!=null&&(x.lineSize??1)===1)solo++;
        for(let b=0;b<3;b++){const y=t[b];if(a===b||x.line==null||x.line!==y.line)continue;if(a<b)pr++;
          if(at(x,1)&&at(y,2)){ab=1;if(x.lineSize===2)two=1;const j=(x.nige??0)+(x.makuri??0);own=(j+.5)/(j+(x.sashi??0)+(x.marker??0)+1)-.5}if(at(x,2)&&at(y,3))bc=1;if(at(x,1)&&at(y,3))ac=1}}
      return [Math.log(Math.max(p[i],1e-12)),pr,pr===3&&(t[0].lineSize??1)===3?1:0,ab,bc,head>=2?1:0,solo,tail,ac&&!ab?1:0,ab&&bc?1:0,two,own]});
  }
  firstStage(X,combos,idx,out){
    const u=X.map((x,i)=>{if(out.has(i))return -Infinity;let v=0;for(let k=0;k<x.length;k++)v+=this.mu[k]*x[k];return v}),m=Math.max(...u),e=u.map(v=>Number.isFinite(v)?Math.exp(v-m):0),Z=e.reduce((a,b)=>a+b,0);
    return combos.map(c=>{const t=c.map(n=>idx.get(n));let p=0;for(const [a,b,d] of perms3(t)){const z1=Z-e[a],z2=z1-e[b];if(z1>0&&z2>0)p+=e[a]/Z*e[b]/z1*e[d]/z2}return p});
  }
  probs(ctx){
    const race=ctx.race,X=this.rows(ctx,ctx.statX||(ctx.statX=statFeatures(race,ctx.weather))),idx=new Map(race.riders.map((x,i)=>[x.n,i])),out=new Set((race.scratched||[]).map(n=>idx.get(+n)).filter(i=>i!=null));
    const p=this.firstStage(X,ctx.combos,idx,out),F=this.trioFeatures(race,ctx.combos,p);
    return {q:stage2(F,this.mu2),p,F,X,idx,out};
  }
  // 1着・2着・3着を選ぶときの、1人ずつの強さ（7.0.0、hou.mjs：どの順で来るか）。欠車は0
  tsuyosa(ctx){const race=ctx.race,X=this.rows(ctx,ctx.statX||(ctx.statX=statFeatures(race,ctx.weather))),out=new Set((race.scratched||[]).map(Number)),u=X.map((x,i)=>{if(out.has(+race.riders[i].n))return -Infinity;let v=0;for(let k=0;k<x.length;k++)v+=this.mu[k]*x[k];return v}),m=Math.max(...u),e=Float64Array.from(u,v=>Number.isFinite(v)?Math.exp(v-m):0);return [{w:1,a:e,b:e,c:e}]}
  // 結果で学ぶ（ベイズの逐次更新）。finish：着順（車番の並び）。無ければ上位3人の組 k だけで学ぶ
  update(ctx,k,finish){
    const {p,F,X,idx,out}=this.probs(ctx),y=ctx.keys.indexOf(k),D=this.mu.length;if(y<0)return;
    const fin=orderOf(finish,idx);
    const top=k.split('-').map(Number).map(n=>idx.get(n));
    const like=(th,g,H)=>{if(fin.length>=3)return rankLL(X,th,fin,this.o.depth,g,H,1,out);
      const ps=perms3(top),lls=ps.map(o=>rankLL(X,th,o,3,null,null,1,out)),m=Math.max(...lls),w=lls.map(v=>Math.exp(v-m)),W=w.reduce((a,b)=>a+b,0);
      if(g)ps.forEach((o,i)=>rankLL(X,th,o,3,g,H,w[i]/W,out));return m+Math.log(W)};
    const th=Float64Array.from(this.mu);let H=null;
    // ニュートン法：事前（これまでの平均と精度）とこのレースの尤度の、いちばん高い所を探す
    for(let it=0;it<this.o.newton;it++){const g=zeros(D);H=clearH(D);like(th,g,H);
      for(let a=0;a<D;a++){let s=0;const P=this.P[a],h=H[a];for(let b=0;b<D;b++)s+=P[b]*(th[b]-this.mu[b]);g[a]-=s;for(let b=0;b<=a;b++)h[b]+=P[b]}
      const st=solve(H,g);for(let a=0;a<D;a++)th[a]+=st[a]}
    {const g=zeros(D);H=clearH(D);like(th,g,H);mirror(H)}
    for(let a=0;a<D;a++)for(let b=0;b<D;b++)this.P[a][b]+=H[a][b];
    this.mu=th;
    // 2段目
    const v=Float64Array.from(this.mu2);let H2=null;
    for(let it=0;it<this.o.newton;it++){const q=stage2(F,v),mf=zeros(K2),g=zeros(K2);H2=mat(K2);F.forEach((f,i)=>{for(let j=0;j<K2;j++)mf[j]+=q[i]*f[j]});
      for(let j=0;j<K2;j++)g[j]=F[y][j]-mf[j];
      F.forEach((f,i)=>{for(let a=0;a<K2;a++){const d=q[i]*(f[a]-mf[a]);if(d)for(let b=0;b<K2;b++)H2[a][b]+=d*(f[b]-mf[b])}});
      for(let a=0;a<K2;a++){let s=0;for(let b=0;b<K2;b++)s+=this.P2[a][b]*(v[b]-this.mu2[b]);g[a]-=s}
      const st=solve(H2.map((r,a)=>r.map((x,b)=>x+this.P2[a][b])),g);for(let a=0;a<K2;a++)v[a]+=st[a]}
    for(let a=0;a<K2;a++)for(let b=0;b<K2;b++)this.P2[a][b]+=H2[a][b];
    this.mu2=v;this.n++;
  }
  // 学んだ重み（画面に出す）：項目ごとの平均と、ばらつき（標準偏差）
  summary(){return {n:this.n,weights:[...STAT_FEATURES,...(this.o.kake||[]).map(nameOf)].map((name,k)=>({name,w:this.mu[k],sd:1/Math.sqrt(this.P[k][k])})),tau:this.mu2[0],trio:TRIO_FEATURES.map((name,k)=>({name,w:this.mu2[k+1],sd:1/Math.sqrt(this.P2[k+1][k+1])}))}}
}

// 買うための確率（5.17.0）：市場を使わない予想 q と、市場の確率 pm を、来た組の記録から統計的に組み合わせる。
//   買う確率 ∝ q^a × pm^b。a・b はベイズの逐次更新で学ぶ（初めは a=0・b=1＝市場そのまま。予想に市場に無い情報があるほど a が育つ）。
// 予想（q）には市場を入れない。これは「どれを買うか」を決める側の確率で、予想の画面の確率とは別。
// 6.17.0：3連単のオッズから出した来やすさ p3 があれば、それも合わせる。買う確率 ∝ q^a × pm^b × (p3÷pm)^c。
//   3連単は票数が3連複の10倍以上あり、同じ「3人の組」の来やすさをより正確に表す。だから初めの c は .9（ほぼ3連単の値を使う）とし、結果で直す。
//   p3 が無いレース（貼り付け・前の版）では c の項は0になり、これまでと同じ値になる。
export class Combiner{
  constructor(o={}){this.o={lam:10,tan:.9,...Object.fromEntries(Object.entries(o).filter(([,v])=>v!==undefined))};this.mu=Float64Array.from([0,1,this.o.tan]);const l=this.o.lam;this.P=mat(3).map((r,i)=>{r[i]=Array.isArray(l)?l[i]:l;return r});this.n=0;this.nTan=0}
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
