// 方式と区分の判別（7.0.0。利用者の指示、12/30「レースごとに、方式や区分の判別を、毎回、必ず行って、予想します」「その分、見送りは無くなります」）
//  ①3人の組の予想（36エンジン）に、「その3人が、どの順で来るか」の学び（junban）を足し、1着・2着・3着の全部の並びの確率を出す
//  ②そこから、単勝・複勝・2連複・ワイド・2連単・3連複・3連単の、それぞれの組が当たる確率を出す
//  ③方式ごとに「来たらいくらか」（harai）と「見込みどおりに戻るか」（sen）を、過去の結果の払戻だけから学ぶ。オッズ・人気・票数は受け取らない
//  ④区分：3連複の払戻が、これまでの下から3分の1（堅め）・まん中（標準）・上の3分の1（荒れ）のどれになりそうか
//  ⑤いちばん「当たって、しかも増えやすく、戻りの見込みも悪くない」方式と組を選ぶ。どのレースでも、必ず1つ選ぶ（見送りなし）
//  学びは、どれも逐次のベイズ。1レースごとに、結果が出た分だけ直す。固定は「1点100円」だけで、ほかは変数（policy.mjs の hou〜。学習のループが直す）
import {HOU,RIN,validKumi,kongo,predictionHouList,keyHou,houOf,carsOf,ritu,fukuN} from './houshiki.mjs';
import {MIX,kazuMix,narabe,yenOf,zenbu,ichiran,nameOf,banOf,erande,tenkai,miSen,naosuP} from './kumiai.mjs';
import {sportOf} from './engines.mjs';
import {statFeatures} from './stat.mjs';
export const HOU0=Object.freeze({top:20,gamma:1.2,lamJ:100,lamL:4,lamB:20,sen:1,sg:.42,senY:5,senB:.6,senS:.25});
// 払戻の見込みの、初めの形（7.1.0）：競艇の公式の成績8,971レースで学んだもの。来やすい組ほど、払い戻される割合より多く戻り、来にくい組ほど少ない（どの競技にもある、かたより）。
//  記録が少ないうちは、ここから始めて、その競技の結果で直していく。7.0.0は、かたよりを知らないまま始めていたので、学び直しが済むまで、単勝・複勝の戻りを低く見すぎて、3連複を選びすぎていた
//   w：来にくさ（1・z・z²/4）ごとの、ずれ　k：平均と、まん中のちがい　c：うまみの線の高さ（円）　ku：区分の見込みの直し（堅め・標準・荒れ）
export const HAJIME={w:{T:[-.09,-.22,-.14],F:[-.3,-.33,-.12],W:[-.1,-.18,-.11],Q:[.03,-.1,-.22],E:[.04,-.05,-.17],R:[.03,-.06,-.2],S:[.04,-.03,-.07]},k:1.09,c:{T:5.5,F:5.3,W:.6,Q:.9,E:2.7,R:.8,S:2.2},ku:[1.2,.95,.89]};
// 選ぶときに見る組の数（方式ごとに、当たりやすい順に上から）。ワイドの重なりの表も、この数で作る
export const MIRU=12;
// 払戻を3等分した境目（円）の初めの値。同じ人数のレースの結果が15件たまれば、その記録から決める
export const KUBUN0={rin:[400,1300],auto:[700,2400],fune:[400,960],keiba:[2300,8900],chihou:[800,3200]};
export const KUBUN=['堅め','標準','荒れ'];
// 7.1.9: 「ねらいめ」はレースの区分と別。実人気・オッズは使わない。
// 7.2.1: 穴・中穴・大穴を「当たると、いくら戻りそうか」（これまでの結果から学んだ払戻の見込み）で決める。線（honYen、初めは1,000円）より安そうな組は本命とみなして買わない。
//  前（v1）は、全部の組を安そうな順に4等分して、いちばん安い4分の1を本命としていた。7車なら9組も外すので、1,300円ほど付く「よく来る穴」まで本命あつかいになり、
//  めったに来ない組だけが残っていた（本物の記録では、結果の約8割が、外した側に来ていた）。v1の記録は、そのままの決まりで読む
//  7.3.0：3連単になり、同じ「穴」でも戻る額が大きいので、帯の額を方式ごとに持つ（3連単：穴は線から、中穴5,000円、大穴1万円。線の初めは2,000円）
export const NERAI1='推定払戻4帯-v1',NERAI2='当たると戻る額-v2',NERAI3='3連単・当たると戻る額-v3',NERAI='方式の組み合わせ・当たると戻る額-v4',NERAI_LABELS=['穴','中穴','大穴'];
//  7.4.0：方式を組み合わせるので、線は、どの方式でも同じ額にする（穴1,000円・中穴3,000円・大穴1万円）。同じ1,000円なら、3連単でもワイドでも、うれしさは同じ
const OBI={R:[3000,10000],S:[5000,10000],X:[3000,10000]},HOU_OF={[NERAI1]:'R',[NERAI2]:'R',[NERAI3]:'S',[NERAI]:'X'};
export const neraiBand=(rank2,n)=>rank2<n/2?null:rank2<n?'穴':rank2<1.5*n?'中穴':'大穴';
//  7.5.0：中穴・大穴の線も変数にした（pol.obi。初めは3,000円・1万円）。使った線は、予想といっしょに記録する（nerai.obi。無い記録は、初めの線）
export const neraiObi=(yen,hon,h=RIN,obi=OBI[h])=>!(yen>=hon)?null:yen<obi[0]?'穴':yen<obi[1]?'中穴':'大穴';
const obiOf=pol=>Array.isArray(pol?.obi)&&pol.obi.length===2?pol.obi:OBI.X,obiOk=o=>o===undefined||Array.isArray(o)&&o.length===2&&o.every(Number.isFinite)&&o[0]<o[1];
// 選ぶための表（7.4.0）：全部の着順の見込み O と、方式ごとの払戻の見込みの式 S。組の一覧は、使うときに作る（kumiai.mjs）
//  low：いちばん安い組の額（その額の組は、線より高くても本命とみなして選ばない）
//  U（7.5.0）：その着順に、どれくらい集まっていそうか（本当の払戻から学んだもの。nedan.mjs。無ければ null）
export function neraiTable(O,set,ns,S,U=null){const X={kind:NERAI,total:kazuMix(ns.length),low:0,O:narabe(O,set,ns.length),...(U?{U:narabe(U,set,ns.length)}:{}),ns,S};X.low=Math.min(...zenbu(X).y);return X}
const honOf=pol=>pol?.honYen>0?pol.honYen:1000;
export function validNerai(f){
  const a=f?.nerai,t=f?.tickets,h=HOU_OF[a?.kind];
  if(!(h&&Number.isInteger(a.total)&&a.total>=2&&Number.isFinite(a.low)&&a.low>=100&&f.hou===h&&f.hantei?.length===1&&f.hantei[0].h===h&&Array.isArray(t)&&t.length>0&&t.every(x=>x&&Number.isFinite(x.yen)&&x.yen>a.low&&NERAI_LABELS.includes(x.band))))return false;
  if(a.kind!==NERAI1)return obiOk(a.obi)&&a.hon>=100&&a.hon<(a.obi||OBI[h])[0]&&t.every(x=>x.band===neraiObi(x.yen,a.hon,h,a.obi||OBI[h]));
  return t.every(x=>Number.isInteger(x.rank2)&&x.rank2>0&&x.rank2<2*a.total&&x.band===neraiBand(x.rank2,a.total));
}
// 7.1.11: 競輪では全組の計算がそろっても穴系候補が0件なら、買い目を作らず記録する。
export const SKIP_KIND='対象3帯の候補なし-v1',SKIP_REASON='対象の穴・中穴・大穴の候補がありません';
// 7.2.0: 穴・中穴・大穴の組が、どれも、当たる見込みの下限（pol.houMin）に届かないレースも見送る。
//  見送りが正しかったかを後から確かめられるように、「もし買っていたら」の1〜3点の案（pointStudy）も、予想したときに残す
export const SKIP_LOW='当たる見込みが低い-v1',SKIP_LOW_REASON='どの組も、当たる見込みが低すぎます';
// 7.3.0（利用者の指示「利用できるサイト、利用できる情報は、すべて利用を見送り基準の再構築に」）：本命で決まりそうな、堅いレースも見送る。
//  「本命で決まる見込み」＝穴の線より安い着順が来る見込みの合計。選手・並び・コメント・記者の点数・対戦・番組・天気など、エンジンが読んでいる情報の全部から出した見込みを使う。
//  本物の記録 約1,040レースで、40あまりの情報を1つずつ試し、全部を合わせた直しの式も試した。前半でも後半でも同じ向きだったのは「堅いレースほど、穴の組は見込みより当たらない」だけだった。
//  線を45％にすると、見送る分の当たりは100回に約3回、残る分は約9〜10回（線は同じ記録で選んだので、効き目は未検証。学習のループが動かす：honMax）。情報がそろっているかどうかでは、当たり方はちがわなかったので、条件にしていない
export const SKIP_KATA='本命で決まりそう-v1',SKIP_KATA_REASON='本命で決まりそうな、堅いレースです';
//  7.4.0：方式を組み合わせる形にして測り直すと、堅いレースでも荒れそうなレースでも、当たり方は見込みどおりだった。前の基準（SKIP_KATA）は、3連単だけのときの、見込みのずれから来ていたので、もう使わない（前の記録は、そのまま読む）。
//  はっきり当たりにくかったのは「選んだ組の、どれか1つでも当たる見込み」が低いレースだけ。この見込みには、エンジンが読んでいる情報の全部が入っている
//  7.8.0（利用者の指示「見送りの基準の再構築」）：線を7％から16％へ上げ、点数に合わせた（2点なら13％・1点なら9％）。測り直したこと（本物の記録 約1,060レース。どのレースも、それより前の結果だけで予想し直した）
//   ・見込みは、どの高さでも、ほぼ本当の当たり方と合っていた（12％と見て11％、14％と14％、18％と18％、20％と20％）。だから、見込みで分けるのが、いちばん確か
//   ・新しい線より下のレースは100回に9回、上のレースは18回の当たり。前半でも後半でも同じ向き。払戻の分かるレースでは、100円あたり、前の線で81円・新しい線で87円（どちらも、運だけで±10円ほど動く）。線は同じ記録を見て決めたので、戻りの差は未検証
//   ・並び・得点・印・記者の点数・対戦・天気・競輪場・その日の荒れ方など、70近い情報を1つずつ、また全部まとめて試したが、見込みより良く見分けられるものは無かった。情報は、もう見込みの中に入っている。あとから効き始めたら使えるように、mikiwame.mjs が見張り続ける
export const SKIP_UNI='どれも当たりにくい-v1',SKIP_UNI_REASON='どれか1つでも当たる見込みが、低いレースです';
export const isSkipKind=k=>k===SKIP_KIND||k===SKIP_LOW||k===SKIP_KATA||k===SKIP_UNI;
const kazu=(h,n)=>h==='X'?kazuMix(n):n*(n-1)*(n-2)/(h==='S'?1:6); // 全部の組の数
export function skipDecision(H,pol){
  const a=H?.nerai,n=H?.n;
  if(!H||H.sport!==null&&H.sport!=='rin'||!Number.isInteger(n)||n<5||n>9||a?.kind!==NERAI||!Number.isFinite(a.low)||a.low<100||a.total!==kazu('X',n)||!a.O?.every(Number.isFinite))return null;
  const goal=pol.masu??1,x=erande(a,pol,obiOf(pol),true,goal),d={h:RIN,nerai:{kind:a.kind,total:a.total,low:a.low,hon:honOf(pol),obi:[...obiOf(pol)]},tickets:[],P:0,E:0,G:0,score:0,goal,hantei:[]};
  if(!x.A.length)return {...d,miokuri:{kind:SKIP_KIND,field:n,reason:SKIP_REASON}};
  if(!x.ids.length)return {...d,miokuri:{kind:SKIP_LOW,field:n,reason:SKIP_LOW_REASON,min:pol.houMin,best:Math.floor(Math.min(x.best,pol.houMin*.99999)*1e5)/1e5},pointStudy:studyOf(a,x,pol)};
  const P=naosuP(x.P,a.mi),sen=miSen(pol,x.ids.length);return P<sen-1e-7?{...d,miokuri:{kind:SKIP_UNI,field:n,reason:SKIP_UNI_REASON,min:+sen.toFixed(5),best:Math.min(Math.floor(P*1e5)/1e5,+sen.toFixed(5)-1e-5),ten:x.ids.length,moshi:x.ids.map(i=>nameOf(a,x.Z.T.L[i])),...(a.mi?{naoshi:a.mi}:{})},pointStudy:studyOf(a,x,pol)}:null;
}
export function validSkip(f){
  const s=f?.miokuri,a=f?.nerai,h=HOU_OF[a?.kind];
  if(!isSkipKind(s?.kind)||!Number.isInteger(s.field)||s.field<5||s.field>9||!h||!Number.isInteger(a.total)||!Number.isFinite(a.low)||a.low<100||f.hou!==h||!Array.isArray(f.tickets)||f.tickets.length!==0||!Array.isArray(f.hantei)||f.hantei.length!==0||f.stake!==0||f.P!==0||f.E!==0||f.G!==0)return false;
  return s.kind===SKIP_KIND?s.reason===SKIP_REASON&&a.total===kazu(h,s.field)&&!f.pointStudy:a.total>=2&&a.total<=kazu(h,s.field)&&validPlans(f)&&(s.kind===SKIP_KATA?s.reason===SKIP_KATA_REASON&&s.max>0&&s.max<=1&&s.hon<=1&&s.hon>=s.max-1e-4:s.reason===(s.kind===SKIP_UNI?SKIP_UNI_REASON:SKIP_LOW_REASON)&&s.min>0&&s.min<1&&s.best>=0&&s.best<s.min);
}
export const POINT_STUDY='3連複点数比較-v1'; // 1〜3点の案の形の名前（方式は、組の書き方で分かる。名前は、前の記録と同じものを使い続ける）
export const validTrio=k=>validKumi('R',k); // 結果の、3連複の組
// いまの決まり（方式の組み合わせ・穴中穴大穴）の予想か。記録に残した中身だけで決め、あとから作り直さない。前の方式（3連単だけ・3連複だけなど）の予想は、ここに入らず、別に数える
export const imaNo=f=>f?.nerai?.kind===NERAI&&(validSkip(f)||!!(validNerai(f)&&f.tickets.every(t=>validKumi(RIN,t.k))&&new Set(f.tickets.map(t=>t.k)).size===f.tickets.length&&f.stake===100*f.tickets.length));
// 軸（7.5.0の自動点検）：方式を組み合わせる予想で、軸と記録した選手が、どの組にも入っているか
export const jikuOk=f=>f?.nerai?.kind!==NERAI||!f.tickets?.length||f.yomi?.j==null||f.tickets.every(t=>carsOf(t.k).includes(+f.yomi.j));
// 予想したときに残した、1〜3点の案の形が正しいか（見送ったレースの「もし買っていたら」も、同じ形で残す）
function validPlans(f){
  const a=f?.pointStudy;
  return a?.kind===POINT_STUDY&&Number.isInteger(a.available)&&a.available>=1&&a.available<=f.nerai?.total&&Array.isArray(a.plans)&&a.plans.length===Math.min(3,a.available)&&a.plans.every((x,i)=>x?.n===i+1&&Array.isArray(x.tickets)&&x.tickets.length===x.n&&x.tickets.every(t=>t&&validKumi(HOU_OF[f.nerai?.kind],t.k))&&new Set(x.tickets.map(t=>t.k)).size===x.n&&validNerai({hou:HOU_OF[f.nerai.kind],hantei:[{h:HOU_OF[f.nerai.kind]}],nerai:f.nerai,tickets:x.tickets}));
}
export function validPointStudy(f){
  const a=f?.pointStudy,t=f?.tickets;
  if(!validNerai(f)||!validPlans(f))return false;
  const selected=a.plans.find(x=>x.n===t.length);
  return t.length>3?t.length<=a.available&&t.length<=f.cap&&new Set(t.map(x=>x.k)).size===t.length&&t.every(x=>validKumi(f.hou,x.k)):!!selected&&selected.tickets.every((x,i)=>['k','yen','band','rank2'].every(k=>x[k]===t[i][k]));
}
const P6=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]],NL=6,NR=3,NY=3; // NL：ラインの前後の項目の数　NR：競輪で足す、すぐ後ろの番手の項目の数（7.4.0で2つ、7.5.0で3つ：先頭のバックの回数）
// 着順ごとの額の読み（7.5.0）：3人の中の順番で、額がどれだけ変わるか。1＝自分の読みと同じだけはっきり、小さいほど平ら。3連単の本当の払戻と、いちばん合うものを、自分で選ぶ。初めは .7 あたりから
const USU=[1,.85,.7,.55,.4],usu0=()=>({n:20,m:USU.map(()=>0),e:USU.map(g=>20*(.43+.5*(g-.7)**2))}),hiraku=(c,g)=>{const v=c.map(x=>Math.max(x,1e-9)**g),z=v.reduce((a,b)=>a+b,0);return v.map(x=>x/z)};
const F=n=>new Float64Array(n),eye=(n,f)=>{const C=F(n*n);for(let i=0;i<n;i++)C[i*n+i]=f(i);return C},dot=(a,b,n,i=0,j=0)=>{let s=0;for(let k=0;k<n;k++)s+=a[i+k]*b[j+k];return s};
// 標準正規分布で、x より下になる確率
export const kara=x=>{const t=1/(1+.2316419*Math.abs(x)),p=.3989422804014327*Math.exp(-x*x/2)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return x<0?p:1-p};
const matOf=ctx=>{const S=sportOf(ctx.race);return S?.houX?S.houX(ctx):S?.riderX?S.riderX(ctx):rinX(ctx)};
// 競輪の着順の材料（7.4.0）：統計の模型と同じ項目に、近3走の1着の回数（レースの中で比べた値）を足す。調子の良い人は、3着までに入ったときに、1着になりやすい
const rinX=ctx=>{const X=ctx.statX||(ctx.statX=statFeatures(ctx.race,ctx.weather)),c=ctx.race.riders.map(r=>(r.recent||[]).slice(0,3).filter(v=>+v===1).length),m=c.reduce((a,b)=>a+b,0)/c.length,sd=Math.sqrt(c.reduce((a,b)=>a+(b-m)**2,0)/c.length);return X.map((x,i)=>Float64Array.from([...x,sd>0?(c[i]-m)/sd:0]))};
// 競輪のライン：同じラインで、a が b の前なら1、後ろなら−1
const lineOf=ctx=>ctx.race.sport?null:ctx.riders.map(r=>(r.lineSize??1)>1&&r.line!=null?[r.line,r.linePos]:null),mae=(L,a,b)=>!L||!L[a]||!L[b]||L[a][0]!==L[b][0]?0:L[a][1]<L[b][1]?1:-1;
// すぐ前・すぐ後ろの番手か（7.4.0）。番手の人がすぐ前の人を抜くことは多く、3番手が先頭を抜くことは少ない。前は、この2つを分けずに学んでいた
const tonari=(L,a,b)=>mae(L,a,b)!==0&&Math.abs(L[a][1]-L[b][1])===1;
// 先頭のバックの回数（7.5.0）：前の人がバックをよく取る（先行する）人ほど、すぐ後ろの番手に差されやすい。風を受けて走るので、最後に足がなくなるため。
//  本物の記録 1,046レースで、着順の外れが1レースあたり0.0135小さくなった（ゆれの3.6倍。前半0.0143・後半0.0127）。直線の長さ・周長・番手の差しの割合・得点の差などの11個も試したが、はっきり効いたのは、これだけ
const senB=(L,B,I)=>{let s=0;for(const [x,y] of [[0,1],[0,2],[1,2]]){const a=I[x],b=I[y];if(!tonari(L,a,b))continue;const t=mae(L,a,b);s+=t*B[t>0?a:b]}return s};
const soft=s=>{let m=-Infinity,z=0;for(const v of s)if(v>m)m=v;const p=s.map(v=>Math.exp(v-m));for(const v of p)z+=v;return p.map(v=>v/z)};
// 小さい連立方程式（6×6まで）を、右辺がたくさんある形で解く
function solveM(A,B,n,m){for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;[A[c],A[p]]=[A[p],A[c]];[B[c],B[p]]=[B[p],B[c]];const d=A[c][c];for(let r=0;r<n;r++){if(r===c)continue;const f=A[r][c]/d;if(!f)continue;for(let k=c;k<n;k++)A[r][k]-=f*A[c][k];for(let k=0;k<m;k++)B[r][k]-=f*B[c][k]}for(let k=0;k<m;k++)B[c][k]/=d;for(let k=c+1;k<n;k++)A[c][k]/=d;A[c][c]=1}return B}
export class Hou{
  constructor(o={}){this.o={...HOU0,...o};this.j=null;this.y={};this.l={};this.k={n:0,hit:0,c:[[0,0,0],[0,0,0],[0,0,0]],a:[0,0,0],e:[0,0,0]};this.n=0}
  copy(){const c=Object.create(Hou.prototype);c.o=this.o;c.j=this.j&&{...this.j,m:this.j.m.slice(),C:this.j.C.slice()};c.y=Object.fromEntries(Object.entries(this.y).map(([h,v])=>[h,{...v,w:v.w.slice(),C:v.C.slice()}]));c.l=Object.fromEntries(Object.entries(this.l).map(([h,v])=>[h,{...v,A:[...v.A],b:[...v.b]}]));c.k={...this.k,c:this.k.c.map(r=>[...r]),a:[...this.k.a],e:[...this.k.e]};if(this.g)c.g={n:this.g.n,m:[...this.g.m],e:[...this.g.e]};c.n=this.n;return c}
  get usu(){const e=this.g?.e;return e?USU[e.indexOf(Math.min(...e))]:.7}
  // ── ① 3人の中の順番
  //  土台：統計の模型が言う順番の確率（γ乗）。そこに、1着・2着の人の材料と、ラインの前後（競輪）を足す
  ready(W,nl=NL){const D=1+2*W+nl;if(this.j?.D===D)return this.j;const o=this.o,m=F(D);m[0]=o.gamma;return this.j={D,W,n:0,m,C:eye(D,i=>i===0?.5:i<1+2*W?1/o.lamJ:i<1+2*W+NL+2?1/o.lamL:1/o.lamB)}}
  // ways：[{w,a,b,c}]（1着・2着・3着を選ぶときの、1人ずつの強さ）
  narabi(ctx,q,X,ways,line){
    const N=X.length,W=X[0].length,J=this.ready(W,line?NL+NR:NL),m=J.m,bk=line&&this.o.sen>0?ctx.riders.map(r=>Math.sqrt(Math.max(0,+r.B||0))/3):null,t1=F(N),t2=F(N),ix=new Map(ctx.riders.map((r,i)=>[+r.n,i])),C=ctx.combos.length,O=F(C*6),sum=ways.map(w=>[w.a,w.b,w.c].map(v=>{let s=0;for(const x of v)s+=x;return s}));
    for(let i=0;i<N;i++){t1[i]=dot(m,X[i],W,1);t2[i]=dot(m,X[i],W,1+W)}
    const pe=k=>m[1+2*W+k],set=ctx.combos.map(c=>c.map(n=>ix.get(+n)));
    const base=(a,b,c)=>{let p=0;for(let v=0;v<ways.length;v++){const w=ways[v],[A,B,Z]=sum[v],d=B-w.b[a],e=Z-w.c[a]-w.c[b];if(A>0&&d>1e-12&&e>1e-12)p+=w.w*w.a[a]/A*w.b[b]/d*w.c[c]/e}return Math.log(Math.max(p,1e-12))};
    const tie=(a,b,c)=>{if(!line)return 0;const x=mae(line,a,b),y=mae(line,b,c),z=mae(line,a,c);return (x?pe(x>0?0:1):0)+(y?pe(y>0?2:3):0)+(z?pe(z>0?4:5):0)+(x&&tonari(line,a,b)?pe(x>0?6:7):0)+(bk?pe(8)*senB(line,bk,[a,b,c]):0)};
    for(let s=0;s<C;s++){const S=set[s],v=P6.map(([x,y,z])=>{const a=S[x],b=S[y],c=S[z];return m[0]*base(a,b,c)+t1[a]+t2[b]+tie(a,b,c)}),p=soft(v);for(let k=0;k<6;k++)O[s*6+k]=q[s]*p[k]}
    return {O,set,base,ix,bk};
  }
  learnJ(H,fin){
    const {X,line,set,base,ix,bk}=H._,J=this.j,D=J.D,W=J.W,I=fin.map(n=>ix.get(+n));if(I.some(i=>i==null))return;const S=[...I].sort((a,b)=>a-b),phi=P6.map(([x,y,z])=>{const a=S[x],b=S[y],c=S[z],f=F(D);f[0]=base(a,b,c);f.set(X[a].subarray?X[a].subarray(0,W):X[a].slice(0,W),1);f.set(X[b].subarray?X[b].subarray(0,W):X[b].slice(0,W),1+W);if(line){const g=(v,k)=>{if(v)f[1+2*W+k+(v>0?0:1)]=1};g(mae(line,a,b),0);g(mae(line,b,c),2);g(mae(line,a,c),4);if(tonari(line,a,b))g(mae(line,a,b),6);if(bk)f[1+2*W+8]=senB(line,bk,[a,b,c])}return f}),
      y=P6.findIndex(([x,q,z])=>S[x]===I[0]&&S[q]===I[1]&&S[z]===I[2]),top=Math.max(...phi.map(f=>f[0]));for(const f of phi)f[0]-=top; // 土台は、いちばん来やすい順番を0にそろえる（γの掛け方が変わらないように）
    const p=soft(phi.map(f=>dot(f,J.m,D))),mu=F(D);phi.forEach((f,k)=>{for(let i=0;i<D;i++)mu[i]+=p[k]*f[i]});
    const U=phi.map((f,k)=>{const s=Math.sqrt(p[k]),u=F(D);for(let i=0;i<D;i++)u[i]=s*(f[i]-mu[i]);return u}),V=U.map(u=>{const v=F(D);for(let i=0;i<D;i++){let s=0;const r=i*D;for(let k=0;k<D;k++)if(u[k]!==0)s+=J.C[r+k]*u[k];v[i]=s}return v}),A=U.map((u,i)=>V.map((v,k)=>dot(u,v,D)+(i===k?1:0))),Z=solveM(A,V.map(v=>v.slice()),6,D);
    for(let i=0;i<D;i++)for(let k=0;k<D;k++){let s=0;for(let a=0;a<6;a++)s+=V[a][i]*Z[a][k];J.C[i*D+k]-=s}
    const g=F(D);for(let i=0;i<D;i++)g[i]=phi[y][i]-mu[i];for(let i=0;i<D;i++){let s=0;for(let k=0;k<D;k++)s+=J.C[i*D+k]*g[k];J.m[i]+=Math.max(-.5,Math.min(.5,s))}
    J.n++;
  }
  // 1レース分の、着順の外れ具合（来た3人の中で、本当の順番に付けていた見込み）。ならびの分からない結果は null
  static tadashi(res){const fin=(res?.finish||[]).filter(f=>/^\d+$/.test(String(f?.rank))).sort((a,b)=>+a.rank-+b.rank),O=fin.slice(0,3).map(f=>+f.n);return O.length===3&&[0,1,2].every(i=>+fin[i].rank===i+1)&&[...O].sort((a,b)=>a-b).join('-')===res.k?O:null}
  hazure(H,O){const I=O.map(n=>H._.ix.get(n)),{set}=H._,s=set.findIndex(S=>I.every(i=>S.includes(i)));if(s<0)return null;let z=0;for(let k=0;k<6;k++)z+=H._.O[s*6+k];const v=this.junP(H,I);return z>0?-Math.log(Math.max(v/z,1e-9)):null}
  // 学習のループが、着順の読みまで含めて案を比べるとき用（7.5.0）：来た3人だけを計算して、外れ具合を返し、学ぶ。本番（look→learn）と同じ答えになる
  tameshi(ctx,mem,res){const O=Hou.tadashi(res);if(!O)return null;const c=ctx.combos[ctx.keys.indexOf(res.k)];if(!c)return null;const X=matOf(ctx),W=Math.min(...X.map(x=>x.length)),line=lineOf(ctx),flat=()=>new Float64Array(X.length).fill(1),ways=mem?.stats?.[1]?.tsuyosa?.(ctx)||[{w:1,a:flat(),b:flat(),c:flat()}],H={_:{...this.narabi({riders:ctx.riders,combos:[c]},[1],X,ways,line),X,W,line}},e=this.hazure(H,O);this.learnJ(H,O);return e}
  // ── ③ 来たらいくらか：もとは「予想どおりに売れたら」（払い戻される割合÷当たる確率）。そこからのずれを、来にくさだけから学ぶ
  //  7.0.0 では、組に入る人の材料も使っていた（みんなが買いそうな人が入るほど安い）。すると、みんなが買う組（＝本当によく来る組）を「安いから損」と見て避けていた。
  //  外すと、本物の成績（競艇 49日・7,511レース、本番と同じ動かし方）で、当たりは 67.0→71.0％に増え（前半・後半とも同じ向き）、戻りはほぼ同じ（94.8→94.1円、ゆれ±0.8円）。競輪でも同じ向き。払戻の見込みの外れは、ほぼ同じ（7.1.0）
  //  D：項目の数。集まり方の読み u（nedan.mjs）を使う競輪は4つ（7.5.0。4つめ＝自分の見込みが、集まり方より低いほど大きい値）。前の版の3つの学びは、4つめを0から足して続ける
  yOf(h,D=NY){let Y=this.y[h];if(!Y)Y=this.y[h]={D,n:0,w:Float64Array.from({length:D},(_,i)=>HAJIME.w[h][i]??0),C:eye(D,i=>i<2?2:.5),ss:0,sp:0,se:0};else if(Y.D<D){const C=eye(D,()=>.5),d=Y.D;for(let i=0;i<d;i++)for(let k=0;k<d;k++)C[i*D+k]=Y.C[i*d+k];Y=this.y[h]={...Y,D,w:Float64Array.from({length:D},(_,i)=>Y.w[i]??0),C}}return Y}
  xOf(p,u=p){const z=Math.log(1/Math.max(u,1e-7))-2;return Float64Array.of(1,z,z*z/4,Math.log(Math.max(u,1e-7)/Math.max(p,1e-7)))}
  // 前の版（7.0.0）の学びの控えから戻したとき：払戻の見込みの形がちがうので、その部分だけ、初めから学び直す
  //  oz（7.11.0、競輪）：オッズの先読みの上で学んだ額の直し（前のはじめの学び）も、使わずに学び直す。着順の読み（j）は、そのまま使う
  awase(oz=false){if(oz){this.y={};this.l={};this.g=null;this.k={n:0,hit:0,c:[[0,0,0],[0,0,0],[0,0,0]],a:[0,0,0],e:[0,0,0]}}else if(Object.values(this.y).some(y=>y.D!==NY&&y.D!==NY+1)){this.y={};this.l={}}return this}
  sg(h){const Y=this.y[h],o=this.o;return Math.sqrt((20*o.sg**2+(Y?.ss||0))/(20+(Y?.n||0)))}
  yen(h,p,rate,u=p){const Y=this.y[h],s=dot(this.xOf(p,u),Y?.w||HAJIME.w[h],Y?.D||NY),k=Math.max(.8,Math.min(1.6,((Y?.sp||0)+30*HAJIME.k)/((Y?.se||0)+30)));return Math.max(100,100*rate/Math.max(u,1e-7)*Math.exp(Math.max(-2.5,Math.min(2.5,s)))*k)}
  // 払戻の見込みの式を、数字だけで取り出す（kumiai.mjs が、全部の組の額を出すのに使う。yen・sen と同じ計算）
  shiki(h,rate){const Y=this.y[h],w=Y?.w||HAJIME.w[h],k=Math.max(.8,Math.min(1.6,((Y?.sp||0)+30*HAJIME.k)/((Y?.se||0)+30))),[c0,c1]=this.sen(h,100*rate);return [rate,w[0],w[1],w[2],k,c0,c1,w[3]??0,this.sg(h)]}
  learnY(h,p,pay,rate,u=null){
    const Y=this.yOf(h,u==null?NY:NY+1),v=this.xOf(p,u??p),D=Y.D,t=Math.log(pay)-Math.log(100*rate/Math.max(u??p,1e-7)),m=dot(v,Y.w,D),e=t-m,Cv=F(D);for(let i=0;i<D;i++)Cv[i]=dot(Y.C,v,D,i*D);const d=1+dot(v,Cv,D);
    for(let i=0;i<D;i++){Y.w[i]+=Cv[i]*e/d;for(let k=0;k<D;k++)Y.C[i*D+k]-=Cv[i]*Cv[k]/d}
    Y.n++;Y.ss+=Math.min(4,e*e/d);const s=pay/(100*rate/Math.max(u??p,1e-7));Y.sp+=Math.min(8,s);Y.se+=Math.min(8,Math.exp(m))}
  // うまみ（当たる確率×来たらいくらか）が、本当の戻りと合っているかの線。初めは「払い戻される割合」の少し上（HAJIME.c）を通り、傾き .6（うまみが高く見えるほど、見すぎも大きいので割り引く）
  sen(h,R){const o=this.o,L=this.l[h],pa=1/o.senY**2,pb=1/o.senS**2,A=[pa+(L?.A[0]||0),L?.A[1]||0,pb+(L?.A[2]||0)],b=[pa*HAJIME.c[h]+(L?.b[0]||0),pb*o.senB+(L?.b[1]||0)],d=A[0]*A[2]-A[1]*A[1];return [R+(A[2]*b[0]-A[1]*b[1])/d,(A[0]*b[1]-A[1]*b[0])/d]}
  // ── レースごとの判別の材料
  //  w（7.11.0、競輪）：3人の組ごとの、集まり方の読み（nedan.mjs）。本当の払戻だけから学ぶ。オッズは使わない
  look(ctx,q,mem,cuts=null,w=null){
    const sport=ctx.race.sport||null,key=sport||'rin',X=matOf(ctx),N=X.length,W=Math.min(...X.map(x=>x.length)),ns=ctx.riders.map(r=>+r.n),line=lineOf(ctx),flat=()=>new Float64Array(N).fill(1),ways=mem?.stats?.[1]?.tsuyosa?.(ctx)||[{w:1,a:flat(),b:flat(),c:flat()}],
      R=this.narabi(ctx,q,X,ways,line),{O,set}=R,fuku=fukuN(sport,N),pT=F(N),pF=F(N),pQ=F(N*N),pW=F(N*N),pE=F(N*N),two=(M,a,b,v)=>{M[a<b?a*N+b:b*N+a]+=v};
    for(let s=0;s<set.length;s++){const S=set[s];for(const [a,b] of [[0,1],[0,2],[1,2]])two(pW,S[a],S[b],q[s]);if(fuku===3)for(const i of S)pF[i]+=q[s];for(let k=0;k<6;k++){const v=O[s*6+k],[x,y]=P6[k],a=S[x],b=S[y];pT[a]+=v;pE[a*N+b]+=v;two(pQ,a,b,v);if(fuku===2){pF[a]+=v;pF[b]+=v}}}
    const one=M=>[...M.keys()].map(i=>[[i],M[i]]),pair=M=>{const L=[];for(let a=0;a<N;a++)for(let b=0;b<N;b++)if(M[a*N+b]>0)L.push([[a,b],M[a*N+b]]);return L},all={T:()=>one(pT),F:()=>one(pF),Q:()=>pair(pQ),W:()=>pair(pW),E:()=>pair(pE),R:()=>set.map((S,s)=>[S,q[s]]),S:()=>{const L=[];let lim=0;const T=[...O].sort((a,b)=>b-a);lim=T[Math.min(T.length-1,this.o.top)]||0;for(let s=0;s<set.length;s++)for(let k=0;k<6;k++)if(O[s*6+k]>=lim&&O[s*6+k]>0)L.push([P6[k].map(i=>set[s][i]),O[s*6+k]]);return L}};
    const at3=new Map(set.map((S,s)=>[[...S].sort((a,b)=>a-b).join(),q[s]])),S3=u=>at3.get(u.join())||0;
    const list=kongo(sport)?[]:predictionHouList(sport,N).map(h=>{const T=all[h]().filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,this.o.top),rate=ritu(h,sport),n=T.length,p=new Float32Array(n),y=new Float32Array(n),e=new Float32Array(n),[c0,c1]=this.sen(h,100*rate);
      T.forEach(([,pr],i)=>{const ey=this.yen(h,pr,rate),u=pr*ey;p[i]=pr;y[i]=ey;e[i]=Math.max(30*rate,Math.min(170*rate,c0+c1*(u-100*rate)))});const x=h==='W'?kasanaru(T.slice(0,MIRU).map(([I])=>I),S3):null;return {h,k:T.map(([I])=>keyHou(h,I.map(i=>ns[i]))),p,y,e,sg:this.sg(h),...(x?{x}:{})}});
    // ④ 区分：3連複の払戻の見込みを、これまでの払戻の3等分の境目と並べる（見込みの幅も入れる）
    const rR=ritu('R',sport),sg=this.sg('R'),C=(cuts||KUBUN0[key]||KUBUN0.rin).map(Math.log),K=[0,0,0];for(let s=0;s<set.length;s++){const ey=this.yen('R',q[s],rR,w?w[s]:q[s]),l=Math.log(ey),a=kara((C[0]-l)/sg),b=kara((C[1]-l)/sg);K[0]+=q[s]*a;K[1]+=q[s]*(b-a);K[2]+=q[s]*(1-b)}
    //  見込みの合計と、本当の数の比で直す（7.0.0）。計算のままだと「荒れ」を多く言いすぎる（本物の成績：競艇 37％と見て本当は33％、中央競馬 46％と34％）。直すと、見立ての当たりは 競艇 44.6→45.5％、中央競馬 39.7→42.4％、競輪 43.0→44.0％
    const K0=[...K],kz=K.map((v,i)=>Math.max(v,.005)*(this.k.a[i]+10*HAJIME.ku[i])/(this.k.e[i]+10)),ks=kz[0]+kz[1]+kz[2];kz.forEach((v,i)=>{K[i]=v/ks});
    const kubun={P:K.map(v=>+v.toFixed(4)),type:KUBUN[K.indexOf(Math.max(...K))],cuts:(cuts||KUBUN0[key]||KUBUN0.rin).map(Math.round),seed:!cuts};
    // 1人ずつの、3着までに入る見込み（予想のくせを調べるのに使う）
    const p3=new Float32Array(N);for(let s=0;s<set.length;s++)for(const i of set[s])p3[i]+=q[s];
    const U=kongo(sport)&&w?F(O.length):null;if(U){const g=this.usu;for(let s=0;s<set.length;s++)hiraku(Array.from({length:6},(_,k)=>O[s*6+k]/Math.max(q[s],1e-12)),g).forEach((v,k)=>{U[s*6+k]=w[s]*v})}
    const nerai=kongo(sport)?neraiTable(O,set,ns,Object.fromEntries(MIX.map(h=>[h,this.shiki(h,ritu(h,sport))])),U):null;
    return {sport,n:N,fuku,list,kubun,ns,p3,...(nerai?{nerai,yomi:tenkai(nerai,ctx.race.riders)}:{}),_:{...R,X,W,line,K0,w}};
  }
  // その着順が来る見込み（I：1着・2着・3着の人の番号）。上位の組だけで払戻を学ぶと、来にくい着順の分が抜けて、かたよるため
  junP(H,I){const {O,set}=H._,s=set.findIndex(S=>I.every(i=>S.includes(i)));return s<0?0:O[s*6+P6.findIndex(x=>x.every((j,i)=>set[s][j]===I[i]))]}
  // 3人の組 s の、6通りの順番の割合（[1着,2着,3着,割合]。額の読み nedan.mjs が使う）
  junWari(H){const {O,set}=H._,g=this.usu;return s=>{const z=O.slice(s*6,s*6+6),t=z.reduce((a,b)=>a+b,0)||1,v=hiraku(Array.from(z,x=>x/t),g);return P6.map(([x,y,c],k)=>[H.ns[set[s][x]],H.ns[set[s][y]],H.ns[set[s][c]],v[k]])}}
  // ── 結果で学ぶ。res：結果（k・pay・finish・pays）
  learn(ctx,H,res,q){
    if(!H?._)return;const {ix}=H._,sport=H.sport,O=Hou.tadashi(res);
    if(O)this.learnJ(H,O);
    const by=new Map([[res.k,+res.pay],...(res.pays||[])]),has=new Set([...by.keys()].map(houOf));
    for(const L of H.list){if(!has.has(L.h))continue;const rate=ritu(L.h,sport),R=100*rate,Q=this.l[L.h]||(this.l[L.h]={A:[0,0,0],b:[0,0],n:0});let any=0;
      // 線：買いそうな組（うまみ45円以上）だけで合わせる。重みは、1点ごとの戻りのゆれ（当たり外れの運）の逆
      L.k.forEach((k,i)=>{const p=L.p[i],u=p*L.y[i];if(u<45||p<.004)return;const pay=by.get(k)||0,w=1/Math.max(400,p*(1-p)*L.y[i]**2),d=u-R;Q.A[0]+=w;Q.A[1]+=w*d;Q.A[2]+=w*d*d;Q.b[0]+=w*(pay-R);Q.b[1]+=w*d*(pay-R);any=1});Q.n+=any}
    // 競輪（7.4.0）：選ぶ候補になる組（500円以上・当たる見込み1％以上）の全部で、方式ごとの「見込みの戻りと、本当の戻りのずれ」を学ぶ
    if(H.nerai?.O){const M=ichiran(H.nerai,500,.01);M.k.forEach((k,i)=>{const h=houOf(k);if(!has.has(h))return;const R=100*ritu(h,sport),Q=this.l[h]||(this.l[h]={A:[0,0,0],b:[0,0],n:0}),p=M.p[i],y=M.y[i],pay=by.get(k)||0,w=1/Math.max(400,p*(1-p)*y*y),d=p*y-R;Q.A[0]+=w;Q.A[1]+=w*d;Q.A[2]+=w*d*d;Q.b[0]+=w*(pay-R);Q.b[1]+=w*d*(pay-R)});for(const h of has)if(this.l[h])this.l[h].n++}
    const Z=H.nerai?.O?zenbu(H.nerai):null,zen=Z?{get:k=>{const i=banOf(H.nerai,k);return i<0?undefined:[Z.p[i],Z.u[i]]}}:null,U=!!H.nerai?.U;
    if(U&&O&&by.get('S:'+O.join('>'))>=100){const {set,w,O:A}=H._,s=set.findIndex(S=>O.every(n=>S.includes(ix.get(n)))),c=Array.from({length:6},(_,k)=>A[s*6+k]/Math.max(q[s],1e-12)),j=P6.findIndex(x=>x.every((j,i)=>set[s][j]===ix.get(O[i]))),l=Math.log(by.get('S:'+O.join('>'))/(100*ritu('S',sport))),G=this.g||(this.g=usu0());G.n++;USU.forEach((g,i)=>{const r=l+Math.log(Math.max(w[s]*hiraku(c,g)[j],1e-9)),d=r-G.m[i];G.e[i]+=Math.min(4,d*d);G.m[i]+=d/G.n})}
    for(const [k,pay] of by){if(!(pay>=100))continue;const h=houOf(k),I=carsOf(k).map(n=>ix.get(n));if(I.some(i=>i==null))continue;const L=H.list.find(x=>x.h===h);if(!L&&h!=='R'&&!zen)continue;const i=L?L.k.indexOf(k):-1,z=zen?.get(k),p=i>=0?L.p[i]:z?z[0]:h==='R'?q?.[ctx.keys.indexOf(k)]:0;if(!(p>0))continue;this.learnY(h,p,pay,ritu(h,sport),U&&z?z[1]:null)}
    {const c=H.kubun.cuts,t=+res.pay<c[0]?0:+res.pay<c[1]?1:2,s=KUBUN.indexOf(H.kubun.type);if(+res.pay>=100){this.k.n++;this.k.c[s][t]++;if(s===t)this.k.hit++;this.k.a[t]++;H._.K0.forEach((v,i)=>{this.k.e[i]+=v})}}
    this.n++;
  }
}
// ワイドの、2つの組がいっしょに当たる確率の表：2つの組に入っている人が合わせて3人なら、その3人の組が来る確率。4人なら、いっしょには当たらない
function kasanaru(P,S3){const m=P.length,x=new Float32Array(m*m);for(let i=0;i<m;i++)for(let j=0;j<i;j++){const u=[...new Set([...P[i],...P[j]])].sort((a,b)=>a-b);x[i*m+j]=x[j*m+i]=u.length===3?S3(u):0}return x}
// ワイドを2点以上買うときの、どれかが当たる見込み（重なりを引く）。3つがいっしょに当たるのは、3つとも同じ3人の中のときだけ（どの2つの重なりも、同じ値になる）
function doreka(I,p,x){
  const n=I.length,m=Math.round(Math.sqrt(x.length));let P=0;for(const i of I)P+=p[i];if(n>4)return 1-I.reduce((a,i)=>a*(1-p[i]),1);
  for(let a=0;a<n;a++)for(let b=0;b<a;b++){const v=x[I[a]*m+I[b]];P-=v;for(let c=0;c<b;c++)if(v>0&&v===x[I[a]*m+I[c]]&&v===x[I[b]*m+I[c]])P+=v}return Math.max(0,Math.min(1,P))}
// ── ⑤ 方式と組を選ぶ。H：look の答え（または liteH の形）
//  当たりやすさ g：当たって、しかも使った分の goal 倍より多く戻る見込み。点数：ln(戻りの見込み)＋a×ln(当たりやすさ) が、いちばん大きい方式と組
//  houA：当たりやすさの重み（大きいほど、当たりを優先）　houGoal：区分ごとの goal　houOff：使わない方式　ptsCap：点数の上限
//  組の番号（i）で答える：k（組の名前）が無くても使えるように（腕試しは、名前を持たずに、たくさんのレースを比べる）
export function erabuI(H,pol){
  const allowed=Object.hasOwn(H,'sport')?predictionHouList(H.sport,H.n):null,list=allowed?H.list.filter(x=>allowed.includes(x.h)):H.list;
  const t=KUBUN.indexOf(H.kubun.type),a=pol.houA,goal=pol.houGoal[t]??pol.houGoal[0],off=pol.houOff||[],cap=Math.max(1,Math.round(pol.ptsCap||1)),out=[],some=list.some(x=>x.p.length&&!off.includes(x.h));
  for(const L of list){const N=Math.min(MIRU,L.p.length);if(!N||some&&off.includes(L.h))continue;let best=null;
    for(let n=1;n<=(L.h==='F'?1:Math.min(cap,N));n++){
      const g=[],v=[];for(let i=0;i<N;i++){g[i]=L.p[i]*kara(Math.log(L.y[i]/(100*n*goal))/L.sg);v[i]=Math.log(Math.max(1,L.e[i]))+a*Math.log(Math.max(g[i],1e-9))}
      const I=[...v.keys()].sort((x,y)=>v[y]-v[x]||L.p[y]-L.p[x]).slice(0,n);let sp=0,E=0,G=0;for(const i of I){sp+=L.p[i];E+=L.e[i];G+=g[i]}
      const P=L.h==='W'&&n>1&&L.x?doreka(I,L.p,L.x):Math.min(1,sp);E/=n;G*=sp>0?P/sp:1;const s=Math.log(Math.max(1,E))+a*Math.log(Math.max(1e-9,G));
      if(!best||s>best.s)best={h:L.h,n,I,P,E,G,s,L}}
    if(best)out.push(best)}
  return {goal,out:out.sort((x,y)=>y.s-x.s)};
}
const studyOf=(N,x,pol)=>x.plans.length?{kind:POINT_STUDY,available:x.A.length,plans:x.plans.map((I,i)=>({n:i+1,tickets:I.map(j=>({k:nameOf(N,x.Z.T.L[j]),yen:x.Z.y[j],band:neraiObi(x.Z.y[j],honOf(pol),RIN,obiOf(pol))}))}))}:null;
// 競輪（7.4.0）：方式を組み合わせて選ぶ（kumiai.mjs）。選べないとき・見送るときは null（理由は skipDecision）
function erabuX(H,pol,an=true){
  const N=H.nerai;if(!N?.O)return null;const obi=obiOf(pol),goal=pol.masu??1,x=erande(N,pol,obi,an,goal),hon=honOf(pol);if(!x.ids.length||naosuP(x.P,N.mi)<miSen(pol,x.ids.length)-1e-7)return null;
  const {Z}=x,hi=N.hi??1,P=Math.min(1,x.P*hi),G=Math.min(1,x.G*hi),n=x.ids.length,E=x.ids.reduce((s,i)=>s+Z.e[i],0)/n,sp=x.ids.reduce((s,i)=>s+Z.p[i],0),pointStudy=an?studyOf(N,x,pol):null;
  const tickets=x.ids.map(i=>({k:nameOf(N,Z.T.L[i]),q:Z.p[i],yen:Z.y[i],e:Math.round(Z.e[i]),band:neraiObi(Z.y[i],hon,RIN,obi)}));
  return {h:RIN,tickets,nerai:{kind:N.kind,total:N.total,low:N.low,hon,obi:[...obi]},...(pointStudy?{pointStudy}:{}),P,E,G,score:Math.max(1,E)*Math.pow(Math.max(1e-9,P),pol.houA),goal,yomi:{j:N.ns[x.jiku],q:+Z.T.L.reduce((s,t,i)=>t.h==='R'&&t.I.includes(x.jiku)?s+Z.p[i]:s,0).toFixed(3),...(H.yomi||{})},
    hantei:[{h:RIN,k:tickets.map(t=>t.k),P:+P.toFixed(4),E:Math.round(E),yen:Math.round(tickets.reduce((s,t)=>s+t.q*t.yen,0)/Math.max(1e-9,sp))}]};
}
//  an（競輪）：1〜3点の案も作るか。学習のループの腕試しでは作らない（速くするため。選ぶ組は同じ）
export function erabu(H,pol,an=true){
  if(H.nerai)return erabuX(H,pol,an);
  const {goal,out}=erabuI(H,pol),b=out[0];if(!b)return null;
  return {h:b.h,tickets:b.I.map(i=>({k:b.L.k[i],q:b.L.p[i],yen:Math.round(b.L.y[i]),e:Math.round(b.L.e[i])})),P:b.P,E:b.E,G:b.G,score:Math.exp(b.s),goal,
    // 判別の記録：方式ごとの、いちばん良い組・当たる見込み・戻りの見込み（良い順）
    hantei:out.map(x=>({h:x.h,k:x.I.map(i=>x.L.k[i]),P:+x.P.toFixed(4),E:Math.round(x.E),yen:Math.round(x.I.reduce((s,i)=>s+x.L.p[i]*x.L.y[i],0)/Math.max(1e-9,x.I.reduce((s,i)=>s+x.L.p[i],0)))}))};
}
// 学習のループと腕試しのために残す形：判別に使った表だけ（途中の計算 _ と V は残さない）
//  7.2.0：表の数字を、1つの並びにたたんで持つ（1レース 9.6KB → 2.5KB）。list と p3 は、使うときに、その並びから作る。数字は1けたも変わらない
const TATAMI=Symbol('たたんだ表'),KUMI=[],KUMI_I=new Map(),KATA=new Map(),ban=k=>{let i=KUMI_I.get(k);if(i===undefined){i=KUMI.length;KUMI.push(k);KUMI_I.set(k,i)}return i},
  aku=(name,get)=>({get,set(v){Object.defineProperty(this,name,{value:v,writable:true,enumerable:true,configurable:true})},enumerable:true,configurable:true}),
  P3=aku('p3',function(){const t=this[TATAMI];return new Float32Array(t.b,0,t.k.m)}),
  LIST=aku('list',function(){const {b,k,sg}=this[TATAMI],F=new Float32Array(b,0,k.f),K=new Uint16Array(b,4*k.f);let a=k.m,j=0;
    return k.h.map((h,i)=>{const n=k.n[i],x=k.x[i],o={h,k:new Array(n),p:F.subarray(a,a+n),y:F.subarray(a+n,a+2*n),e:F.subarray(a+2*n,a+3*n),sg:sg[i]};for(let q=0;q<n;q++)o.k[q]=KUMI[K[j+q]];a+=3*n;j+=n;if(x){o.x=F.subarray(a,a+x);a+=x}return o})});
export function liteH(H,top=MIRU){
  const L=H.list,n=L.map(x=>Math.min(top,x.p.length)),x=L.map(v=>v.x?.length||0),p3=H.p3||[],m=p3.length,name=L.map(v=>v.h).join('')+'|'+n+'|'+x+'|'+m,o={sport:H.sport,n:H.n,fuku:H.fuku,kubun:H.kubun,ns:H.ns,...(H.nerai?{nerai:H.nerai,yomi:H.yomi}:{})};
  let k=KATA.get(name);if(!k)KATA.set(name,k={h:L.map(v=>v.h),n,x,m,f:m+n.reduce((a,v,i)=>a+3*v+x[i],0),t:n.reduce((a,v)=>a+v,0)});
  const b=new ArrayBuffer(4*k.f+2*k.t),F=new Float32Array(b,0,k.f),K=new Uint16Array(b,4*k.f);F.set(p3,0);let a=m,j=0;
  L.forEach((v,i)=>{const c=n[i];for(let q=0;q<c;q++){F[a+q]=v.p[q];F[a+c+q]=v.y[q];F[a+2*c+q]=v.e[q];K[j+q]=ban(v.k[q])}a+=3*c;j+=c;if(x[i]){F.set(v.x,a);a+=x[i]}});
  if(KUMI.length>65000)return {...o,p3,list:L.map((v,i)=>({...v,k:v.k.slice(0,n[i]),p:v.p.slice(0,n[i]),y:v.y.slice(0,n[i]),e:v.e.slice(0,n[i])}))}; // 組の名前が多すぎるとき（ふつうは7千ほど）は、たたまない
  Object.defineProperty(o,'p3',P3);Object.defineProperty(o,'list',LIST);return Object.defineProperty(o,TATAMI,{value:{b,k,sg:L.map(v=>v.sg)},enumerable:false,configurable:true,writable:true});
}
// 記録に残す形（7.0.0）：判別の中身だけ。文章や、あとから計算できる値は残さない（どのレースも予想するので、1レース分を小さくする）
const r4=x=>+(+x).toFixed(4);
export const chijimu=f=>({noOdds:true,hou:f.hou,type:f.type,kubun:{P:f.kubun.P,cuts:f.kubun.cuts},hantei:f.hantei,goal:f.goal,tickets:f.tickets.map(t=>({k:t.k,q:r4(t.q),yen:t.yen,e:t.e,...(t.band?{band:t.band}:{})})),...(f.nerai?{nerai:f.nerai}:{}),...(f.pointStudy?{pointStudy:f.pointStudy}:{}),...(f.miokuri?{miokuri:f.miokuri}:{}),...(f.yomi?{yomi:f.yomi}:{}),P:r4(f.P),G:r4(f.G),E:Math.round(f.E),stars:f.stars,starValue:+(+f.starValue).toFixed(3),stake:100*f.tickets.length,cap:f.cap,top:(f.top||[]).slice(0,5).map(x=>({k:x.k,q:r4(x.q)})),lead:(f.lead||[]).slice(0,3).map(x=>({id:x.id,w:+x.w.toFixed(3)})),learned:f.learned});
// 判別が抜けていないか：区分（3つの見込みつき）・方式・組・方式どうしの見比べが、全部そろっているか。1つでも無ければ、予想として記録しない（利用者の決まり「毎回、必ず行って、予想します」）
export const sorotta=f=>!!f&&KUBUN.includes(f.type)&&f.kubun?.P?.length===3&&(HOU.includes(f.hou)||f.hou===RIN)&&(validSkip(f)||f.tickets?.length>0&&f.tickets.every(t=>(f.hou===RIN?validKumi(RIN,t.k):houOf(t.k)===f.hou)&&t.q>0)&&f.hantei?.length>0&&f.hantei[0].h===f.hou);
