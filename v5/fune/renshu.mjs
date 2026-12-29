// 過去のレースで腕試し（6.54.0）：手元にある公式の過去の成績で、「今の買い方なら、いくら戻っていたか」を本物の払戻で確かめる。
//  ・古い日から順に、「その日より前の成績だけで予想 → 買う組を決める → 結果と合わせる → 学ぶ」をくり返す。先の結果は、予想に1つも混ざらない
//  ・レースの選び方も本番と同じ：朝の番組表だけで買うレースを選び（6.63.0から、競艇は穴のうまみの大きい順）、展示タイム・風・波を見て買う組を決める
//  ・初めの warm 日は、学ぶだけで数えない
//  ・6.56.0：最後まで学び終えた数値（tane）と手帳も返す。index.mjs が、それで「学び直し」をする（買わなかったレースもふくめて、全部のレースから学んだ数値に入れ替える）
//  ・買い方の案も、同じレースで比べる。前半でも後半でも良く、はっきり度3以上のものだけを使い始める（使い始めたあとは、いつもの後検証で確かめる）
import {newBrain,learnOne,look} from '../core/brain.mjs';
import {ownAre,decide,kimeru,withPolicyDefaults,houMode} from '../core/policy.mjs';
import {renshuHou,RENH} from './renshuHou.mjs';
import {policyMoves} from '../core/moves.mjs';
import {sportOf} from '../core/engines.mjs';
import {payOf} from '../core/system.mjs';
import {canonical} from '../core/sha256.mjs';
import {FUNE_X,tyokuIn} from './manabi.mjs';
import {makeTane} from '../core/tane.mjs';
import {Taisen} from '../core/taisen.mjs';
//  days（6.65.0から：本当の戻りを数える日数。それより前の日は、学ぶだけに使う）
//  keep・up（6.63.0）：うまみの物差しで選ぶとき、当たりの回数がこの割合より減る案は使わない（今の買い方とも、版の初めの買い方ともくらべる。少しずつ何度も減って、当たらなくなるのを防ぐ）・見込みの戻りがこの円より上がる案だけを使う
//   6.64.0：当たりは、本当の回数だけでなく、見込みの回数（確率の合計 hope。運でゆれない）でも見る
//  least・toku（6.66.0）：見込みの戻りが100円を超える買い方があるときは、当たりの数ではなく「損得の見込み」で選ぶ。当たりの見込みが1日 least 回より少ない案は使わない。1日 toku 円より大きく良くなるときだけ替える
export const REN={get rev(){return houMode({})?RENH.rev:4},warm:10,min:300,every:7,again:6,z:3,keep:.9,up:1,least:.3,toku:5,share:1/3,cap:54,days:120};
export const FUNE_BANDS=[1,4,8,12,20,35,60,120,Infinity];
const r1=x=>Math.round(x*10)/10,r4=x=>+x.toFixed(4);
// 比べる買い方の案：学習のループと同じ案（1つずつ動かしたもの）に、幅を広げたものを足す。点数に天井は無い（6.63.0。前は、ここで比べるのは3点までの案だけだった。固定は1点100円だけ、という利用者の決まりに合わせた）
//  anas・adds・pays：競技ごとに試す値（競馬は組の数が多いので、穴の境目がちがう）
export function plans(pol,{anas=[10,15,20,30],adds=[.03,.06,.07],pays=[1000,1500]}={}){
  const p=withPolicyDefaults(pol),out=[],seen=new Set([canonical(p)]),put=(id,change,ch)=>{const value=withPolicyDefaults({...p,...ch}),k=canonical(value);if(seen.has(k))return;seen.add(k);out.push({id,change,value})};
  for(const m of policyMoves(p))put(m.id,m.change,m.value);
  for(const v of anas)put('ownAna.'+v,'穴とみなす境目 約'+p.ownAna+'→'+v+'回に1回より来にくい組',{ownAna:v});
  for(const v of [1,2])put('ptsCap.'+v,'1レースの点数の上限 '+p.ptsCap+'点→'+v+'点',{ptsCap:v});
  for(const v of adds)put('ownAdd.'+v,'2点目からの条件（来る見込み） '+r1(100*p.ownAdd)+'％以上→'+r1(100*v)+'％以上',{ownAdd:v});
  for(const v of [1,1.1])put('ownEdge.'+v,'みんなが選びすぎる組を外す境目 約'+p.ownEdge+'倍→約'+v+'倍',{ownEdge:v});
  for(const v of pays)put('ownPay.'+v,'安くなりそうな組（約'+v+'円より安い）を外す',{ownPay:v});
  return out;
}
// 1日ごとに、朝の見込みで選ぶ → 買う組を決める → 払戻と合わせる
//  レースの選び方（本番の toru.mjs も同じものを使う）。[{are：荒れる見込み, p：買う組のどれかが来る見込み, uma：買う組のうまみの平均}] と数を受け取り、選んだものを返す
//   pickUma（6.63.0）なら、うまみの平均が大きい順。そうでなければ、競技ごとの選び方（X.erabu、競馬）か、荒れそうな順
export const byAre=(L,n)=>[...L].sort((a,b)=>b.are-a.are).slice(0,n),byUma=(L,n)=>[...L].sort((a,b)=>(b.uma||0)-(a.uma||0)||b.are-a.are).slice(0,n);
export const erabuOf=(X,pol)=>pol.pickUma?byUma:X?.erabu||byAre;
export function play(days,pol,{share=REN.share,cap=REN.cap,erabu=null}={}){
  const E=erabuOf({erabu},pol),out=[];for(const D of days){const L=E(D.list.map((x,k)=>({x,k,are:ownAre(x.q0,pol),...(E===byAre?{}:(({P,uma})=>({p:P,uma}))(decide({keys:x.lite.keys,odds:x.lite.odds,free:true,yen:x.yen0,edge:x.edge0},x.q0,'荒れ',pol)))})),Math.min(cap,Math.ceil(D.list.length*share)));
    // 朝に決めるレースと、締切前に見きわめるレース（6.64.0、kimeru）
    for(const [i,{x,k}] of L.entries()){const {tickets:T,best}=decide(x.lite,x.lite.q,'荒れ',pol);if(!kimeru(pol,i,best))continue;const r=payOf(x.lite.result,T),at=T.map(t=>x.lite.keys.indexOf(t.k));out.push({day:D.day,k,n:T.length,back:r.back,hit:r.hit,p:Math.min(1,at.reduce((a,i)=>a+x.lite.q[i],0)),uma:x.lite.yen?at.reduce((a,i)=>a+x.lite.q[i]*x.lite.yen[i],0):0})}}
  return out;
}
// うまみの物差し（6.63.0）：「うまみ（来る見込み×払戻の見込み）が大きい穴ほど、本当に戻りも大きいか」を、数えた全部のレースの、穴の組の全部で測る。
//  ・1つの買い方の本当の戻りは、当たりの数が少ないので、36日分でも±6円くらい、運だけでゆれる。これでくらべると、良い買い方でも、いつまでも見分けられない
//  ・買った組のうまみの平均は、ほとんどゆれない。そこで、傾き b（うまみが1円高いと、本当の戻りは何円高いか）がはっきりしている競技では、
//    案を「うまみの平均から見込んだ戻り」（mikomi）でくらべる。はっきりしていない競技では、使わない（競輪・オートは、12/29の記録では傾きが見えない）
export function monosashi(days,pol){
  const lo=1/pol.ownBig,hi=1/pol.ownAna,each=f=>{for(const D of days)for(const {lite:{q,yen,keys,result}} of D.list)if(yen){const y=keys.indexOf(result.k);f(i=>q[i]<=hi&&q[i]>=lo,q,yen,y,result.pay)}};let n=0,W=0,X=0,Y=0,a=0,c=0,v=0;
  each((ok,q,yen,y,pay)=>{n++;for(let i=0;i<q.length;i++)if(ok(i)){W+=q[i];X+=q[i]*q[i]*yen[i];if(i===y)Y+=q[i]*pay}});if(!(W>0))return null;X/=W;Y/=W;
  each((ok,q,yen,y,pay)=>{for(let i=0;i<q.length;i++)if(ok(i)){const x=q[i]*yen[i]-X;a+=q[i]*x*x;c+=q[i]*x*((i===y?pay:0)-Y)}});if(!(a>0))return null;const b=c/a;
  let w=0;each((ok,q,yen,y,pay)=>{let g=0,h=0;for(let i=0;i<q.length;i++)if(ok(i)){const x=q[i]*yen[i]-X,e=(i===y?pay:0)-Y-b*x;g+=q[i]*x*e;h+=q[i]*e}v+=g*g;w+=h*h});const se=Math.sqrt(v)/a;
  return {n,x:r1(X),y:r1(Y),ye:r1(Math.sqrt(w)/W),b:+b.toFixed(3),se:+se.toFixed(3),z:se>0?+(b/se).toFixed(2):0};
}
// 100円の線（6.66.0）：物差しの線が、ちょうど100円になるうまみ。これより大きいうまみの組だけを買えば、運を除いた戻りの見込みは、どの組も100円を超える
//  前は、当たりの数が減らないことを優先して、100円に届かない組も買っていた（36日・5,625レースで、100円あたり96円）
export const sen100=M=>M&&M.z>=REN.z&&M.b>0?r1(M.x+(100-M.y)/M.b):null;
// 見込みの戻りの、ゆれの幅（円）。ye：線の高さのゆれ、se：傾きのゆれ
export const mikomiSe=(M,uma)=>M&&M.z>=REN.z&&uma!=null&&M.ye!=null?r1(Math.sqrt(M.ye**2+(M.se*(uma-M.x))**2)):null;
// 損得の見込み（円）：100円あたりの見込みから100円を引いて、買う点数を掛けたもの
export const tokuOf=x=>x?.mikomi==null?null:(x.mikomi-100)*x.pts;
//  6.64.0：傾きは、穴とみなす範囲ごとに測り直す（ものさし hakari）。同じうまみでも、10〜12回に1回の組は、12〜24回に1回の組より戻りが低い（うまみ76円以上で、78円と104円）ので、
//   12回に1回までの組で測った線を、10回に1回までの買い方に当てはめると、良く見えすぎる
export const hakari=days=>{const M=new Map();return p=>{const k=p.ownAna+'|'+p.ownBig;if(!M.has(k))M.set(k,monosashi(days,p));return M.get(k)}};
export const mikomi=(M,uma)=>M&&M.z>=REN.z&&uma!=null?r1(M.y+M.b*(uma-M.x)):null;
// 使い始める案：①本当の戻りで、前半でも後半でも、はっきり良いもの。無ければ ②うまみの物差しがはっきりしているとき、見込みの戻りがいちばん上がるもの（当たりの回数が大きく減る案・本当の戻りが悪い案は使わない）
//  6.66.0：見込みの戻りが100円を超える案があれば、その中で、損得の見込みがいちばん大きいもの（pts：今の点数、days：数えた日数）。もう100円を超えていれば、当たりの数を増やすために100円より下げることはしない
export function erabuAn(rows,{M=null,m0=null,hits=0,hope=0,pts=0,days=0}={}){
  const sure=rows.filter(x=>x.z>=REN.z&&x.first>0&&x.second>0&&x.hit>=20).sort((a,b)=>b.z-a.z)[0];if(sure||m0==null)return sure||null;
  const now=Math.max(0,(m0-100)*pts),p=days>0?rows.filter(x=>x.mikomi>=100&&x.hope>=REN.least*days&&x.z>-1).sort((a,b)=>tokuOf(b)-tokuOf(a))[0]:null;if(p&&tokuOf(p)>now+Math.max(REN.toku*days,.1*now))return {...p,uma:true,z:M.z};if(m0>=100)return null;
  const x=rows.filter(x=>x.mikomi-m0>=REN.up&&x.hit>=REN.keep*hits&&x.hit>=20&&!(x.hope<REN.keep*hope)&&x.z>-1).sort((a,b)=>b.mikomi-a.mikomi)[0];return x?{...x,uma:true,z:M.z}:null;
}
// 1日分の小さな並びを、1つの長い並びにまとめる（6.65.0）。中身は同じで、1つずつの入れ物の分のメモリ（1レースおよそ1KB）が要らなくなる
const matome=list=>{const S=list.flatMap(x=>[[x,'q0'],[x,'yen0'],[x,'edge0'],[x.lite,'q'],[x.lite,'yen'],[x.lite,'edge']]).filter(([o,k])=>o[k]),A=new Float32Array(S.reduce((a,[o,k])=>a+o[k].length,0));let i=0;for(const [o,k] of S){const n=o[k].length;A.set(o[k],i);o[k]=A.subarray(i,i+n);i+=n}return list};
const sum=(L,f)=>L.reduce((a,x)=>a+f(x),0);
export function tally(L){const n=L.length,pts=sum(L,x=>x.n),back=sum(L,x=>x.back),R=pts?back/pts:0,v=sum(L,x=>(x.back-R*x.n)**2);return {n,pts,uma:pts?r1(sum(L,x=>x.uma||0)/pts):null,hit:L.filter(x=>x.hit).length,hope:r1(sum(L,x=>x.p)),stake:100*pts,back,rate:r1(R),se:pts?r1(Math.sqrt(v)/pts):null}}
// 案と今の買い方の差：100円あたりの戻りの差が、レースごとのばらつきに比べてどれだけ大きいか
//  6.66.0：ゆれの幅は、「ちがう組に当たりが出ていたら、いくら動いたか」より小さくしない。前は、外れた11点を減らしただけの案（当たりの見込みは0.7回分しかない）が、
//   「はっきり良い」（z 3.4）と出ていた。1回も当たっていない組を減らせば、いつでも少し良く見えて、毎日同じ向きにそろうため
// ちがう組の分の、当たり外れのゆれ（円の2乗）：レースごとに、来る見込みの差×（当たったときの払戻）の2乗
const chigai=(A,B)=>{const hit=sum(A,x=>x.hit?1:0),pay=hit?sum(A,x=>x.back)/hit:0,R=new Map();let w=0;const add=(p,u,q)=>{if(p>0)w+=p*(u>0&&q>0?u/q:pay)**2};for(const x of A)if(x.k!=null)R.set(x.day+'|'+x.k,x);for(const x of B)if(x.k!=null){const j=x.day+'|'+x.k,a=R.get(j);R.delete(j);add(Math.abs(x.p-(a?.p||0)),x.uma+(a?.uma||0),x.p+(a?.p||0))}for(const a of R.values())add(a.p,a.uma,a.p);return w};
export function versus(A,B){const a=sum(A,x=>x.back)/Math.max(1,sum(A,x=>x.n)),na=sum(A,x=>x.n),nb=sum(B,x=>x.n);if(!na||!nb)return {diff:0,z:0};const b=sum(B,x=>x.back)/nb,by=new Map(),put=(L,R,n,s)=>L.forEach(x=>by.set(x.day,(by.get(x.day)||0)+s*(x.back-R*x.n)/n));put(B,b,nb,1);put(A,a,na,-1);const v=Math.sqrt(Math.max(sum([...by.values()],x=>x*x),chigai(A,B)/Math.max(na,nb)**2));return {diff:r1(b-a),z:v?+((b-a)/v).toFixed(2):0}}
export async function renshu({kako,days,cfg,pol,now=()=>new Date().toISOString(),breath=()=>new Promise(r=>setImmediate(r)),say=()=>{},warm=REN.warm,min=REN.min,X=FUNE_X,id=null}){
  if(houMode(withPolicyDefaults(pol)))return renshuHou({kako,days,cfg,pol,now,breath,say,warm,min,X,id});
  const {Techo,toRace,studyRace,resultK}=X,BANDS=X.bands||FUNE_BANDS,rate=X.rate||.75,E={erabu:X.erabu||null,cap:X.cap||REN.cap};
  const ODDS={},T=new Techo(),B=newBrain({cfg,pol}),P=B.pol,D=[],loss={n:0,own:0,odds:0,win:0},band=BANDS.slice(0,-1).map(()=>({n:0,hope:0,hit:0,back:0})),part={};let used=0,done=0,k=0,seen=0,last=null;
  for(const day of days){
    const G=X.read(kako,day),K=G?.K,C=G?.C;if(!K){done++;continue}
    X.asa?.(T,C);if(C){const list=[],count=used>=warm;
      for(const p of C.places)for(const race of p.races){const kp=K.places.find(q=>q.code===p.code),kr=kp?.races.find(q=>q.no===race.no);if(!kr?.boats.length||race.riders.length<X.min||X.skip?.(race))continue;
        const res=resultK(kr),r=studyRace({day,venue:p.venue,race,k:kr,res,techo:T,fan:kako.fan,tyoku:tyokuIn(G,p.venue,race.no),mae:X.mae?.(kp,race.no)});if(!r)continue;
        const m0=count?look(B,toRace({day,venue:p.venue,race,techo:T,fan:kako.fan,at:r.close})):null;learnOne(B,r,false);seen++;const d=B.derived.get(r.id);
        if(count&&d?.lite){const L=d.lite,y=L.keys.indexOf(L.result.k),refund=res.finish.filter(f=>/^([FLK欠]|取消|除外)/.test(String(f.rank))).map(f=>f.n);if(refund.length)L.result={...L.result,refund};
          // 比べるのに要るものだけを残す（スマホの記憶を使いすぎないため）
          const {keys,q,yen,edge,result}=L,odds=ODDS[keys.length]||(ODDS[keys.length]=new Uint8Array(keys.length).fill(1));const F=x=>x?Float32Array.from(x):null;list.push({q0:F(m0.q),yen0:F(m0.ctx.yen),edge0:F(m0.ctx.edge),lite:{keys,odds,q:F(q),free:true,result,...(yen?{yen:F(yen)}:{}),...(edge?{edge:F(edge)}:{})}});const m=Math.min(.95,100*rate/res.pay);loss.n++;loss.own-=Math.log(L.q[y]);loss.odds-=Math.log(m);if(L.q[y]>m)loss.win++;for(const [name,f] of Object.entries(X.marks||{}))if(f(r)){const g=part[name]||(part[name]={n:0,own:0,odds:0});g.n++;g.own-=Math.log(L.q[y]);g.odds-=Math.log(m)}
          L.q.forEach((q,i)=>{const j=BANDS.findIndex((_,b)=>1/q<BANDS[b+1]);if(j<0)return;const b=band[j];b.n++;b.hope+=q;if(i===y){b.hit++;b.back+=res.pay}})}
        B.derived.clear();if(B.loss.length>2000)B.loss.splice(0,B.loss.length-1000);if(++k%3===0){say({done,of:days.length});await breath()}}
      if(count&&list.length)D.push({day,list:matome(list)});used++}
    T.add(K,C);last=day;done++;say({done,of:days.length});await breath();
  }
  // 学び直しの数値：数えた日もふくめて、全部のレースで学び終えたもの
  const learned=()=>{if(!id||seen<(X.least||200))return {};const G=newBrain({cfg,pol});G.tai=new Taisen();const t=B.tai;B.tai=G.tai;const tane=JSON.parse(JSON.stringify(makeTane(B,{id,sport:X.key,races:seen,until:last})));B.tai=t;return {tane,techo:T}};
  if(loss.n<min)return {rev:REN.rev,at:now(),days:D.length,n:loss.n,few:true,...learned()};
  // 今の買い方（cur）。学習のループが変えていて、版の初めの買い方（P0）のほうが良ければ、そちらに戻す（6.64.0）。くらべ方：うまみの物差しがはっきりしていれば見込みの戻り、そうでなければ、本当の戻りが前半でも後半でも良いこと
  const H=hakari(D),h=D[Math.floor(D.length/2)].day,half=L=>[L.filter(x=>x.day<h),L.filter(x=>x.day>=h)],P0=withPolicyDefaults(sportOf(B.cfg)?.pol),see=p=>{const L=play(D,p,E),t=tally(L);return {L,t,m:mikomi(H(p),t.uma)}};
  let cur=P,C0=see(P),modosu=null;const F0=canonical(P0)===canonical(P)?C0:see(P0);
  if(F0!==C0){const v=versus(C0.L,F0.L),[a,b]=[half(C0.L),half(F0.L)];const T=x=>tokuOf({mikomi:x.m,pts:x.t.pts});if(C0.m!=null&&F0.m!=null?(Math.max(C0.m,F0.m)>=100?F0.m>=100&&T(F0)>Math.max(0,T(C0))+REN.toku*D.length:F0.m-C0.m>=REN.up):v.z>=1&&[0,1].every(i=>versus(a[i],b[i]).diff>0)){modosu={from:{...C0.t,mikomi:C0.m},to:{...F0.t,mikomi:F0.m},z:v.z,value:P0};cur=P0;C0=F0}}
  const base=C0.L,M=H(cur),now0=C0.t,A2=half(base),rows=[];await breath();
  // 100円の線（6.66.0）：買うレースも組も、戻りの見込みが100円を超えるところまで厳選する案を、いつも入れる
  const sen=cur.areAll?sen100(M):null,Q=plans(cur,X.plans);if(sen!=null&&sen>=40&&sen<=300){const v=Math.round(sen),value=withPolicyDefaults({...cur,ownUma:1,pickUma:true,pickMin:v,addBack:v,pickSure:0});if(canonical(value)!==canonical(cur))Q.unshift({id:'sen100',change:'戻りの見込みが100円を超える組だけを買う（うまみの基準） '+(cur.pickMin>0?cur.pickMin+'円':'なし')+'→'+v+'円',value})}
  for(const m of Q){const L=play(D,m.value,E),B2=half(L),v=versus(base,L);const t=tally(L);rows.push({id:m.id,change:m.change,...t,mikomi:mikomi(H(m.value),t.uma),...v,first:versus(A2[0],B2[0]).diff,second:versus(A2[1],B2[1]).diff,value:m.value});await breath()}
  // 選ぶレースの数を変えたら（見るだけ。自動では変えない）
  const picks=[['全部のレース',1,1e9],['上から6分の1',1/6,18],['上から12分の1',1/12,9]].map(([name,share,cap])=>({name,...tally(play(D,cur,{...E,share,cap}))}));
  const m0=C0.m,most=k=>Math.max(now0[k],m0==null?0:F0.t[k]),good=erabuAn(rows,{M,m0,hits:most('hit'),hope:most('hope'),pts:now0.pts,days:D.length});
  return {rev:REN.rev,at:now(),from:D[0].day,to:D.at(-1).day,days:D.length,n:loss.n,all:used,pol:canonical(cur),...(modosu?{modosu}:{}),now:{...now0,mikomi:m0,mse:mikomiSe(M,now0.uma)},mono:M,...(sen!=null?{sen}:{}),halves:A2.map(tally),loss:{own:r4(loss.own/loss.n),odds:r4(loss.odds/loss.n),win:r1(100*loss.win/loss.n)},parts:Object.fromEntries(Object.entries(part).map(([k,g])=>[k,{n:g.n,own:r4(g.own/g.n),odds:r4(g.odds/g.n)}])),bands:band.map((b,i)=>({from:BANDS[i],to:Number.isFinite(BANDS[i+1])?BANDS[i+1]:null,n:b.n,hope:r1(b.hope),hit:b.hit,rate:b.n?r1(b.back/b.n):null})),plans:rows.map(({value,...x})=>x),picks,good:good&&{id:good.id,change:good.change,value:good.value,z:good.z,diff:good.diff,...(good.uma?{uma:true,base:m0,cand:good.mikomi}:{})},...learned()};
}
