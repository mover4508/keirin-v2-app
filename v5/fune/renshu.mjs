// 過去のレースで腕試し（6.54.0）：手元にある公式の過去の成績で、「今の買い方なら、いくら戻っていたか」を本物の払戻で確かめる。
//  ・古い日から順に、「その日より前の成績だけで予想 → 買う組を決める → 結果と合わせる → 学ぶ」をくり返す。先の結果は、予想に1つも混ざらない
//  ・レースの選び方も本番と同じ：朝の番組表だけで荒れそうな上位を選び、展示タイム・風・波を見て買う組を決める
//  ・初めの warm 日は、学ぶだけで数えない
//  ・6.56.0：最後まで学び終えた数値（tane）と手帳も返す。index.mjs が、それで「学び直し」をする（買わなかったレースもふくめて、全部のレースから学んだ数値に入れ替える）
//  ・買い方の案も、同じレースで比べる。前半でも後半でも良く、はっきり度3以上のものだけを使い始める（使い始めたあとは、いつもの後検証で確かめる）
import {newBrain,learnOne,look} from '../core/brain.mjs';
import {ownAre,decide,withPolicyDefaults} from '../core/policy.mjs';
import {policyMoves} from '../core/moves.mjs';
import {payOf} from '../core/system.mjs';
import {canonical} from '../core/sha256.mjs';
import {FUNE_X} from './manabi.mjs';
import {makeTane} from '../core/tane.mjs';
import {Taisen} from '../core/taisen.mjs';
export const REN={rev:1,warm:10,min:300,every:7,again:6,z:3,share:1/3,cap:36,pts:3,days:120};
export const FUNE_BANDS=[1,4,8,12,20,35,60,120,Infinity];
const r1=x=>Math.round(x*10)/10,r4=x=>+x.toFixed(4);
// 比べる買い方の案：学習のループと同じ案（1つずつ動かしたもの）に、幅を広げたものを足す。ここで比べるのは、3点までの案だけ
//  anas・adds・pays：競技ごとに試す値（競馬は組の数が多いので、穴の境目がちがう）
export function plans(pol,{anas=[10,15,20,30],adds=[.03,.06,.07],pays=[1000,1500]}={}){
  const p=withPolicyDefaults(pol),out=[],seen=new Set([canonical(p)]),put=(id,change,ch)=>{const value=withPolicyDefaults({...p,...ch}),k=canonical(value);if(value.ptsCap>REN.pts||seen.has(k))return;seen.add(k);out.push({id,change,value})};
  for(const m of policyMoves(p))put(m.id,m.change,m.value);
  for(const v of anas)put('ownAna.'+v,'穴とみなす境目 約'+p.ownAna+'→'+v+'回に1回より来にくい組',{ownAna:v});
  for(const v of [1,2])put('ptsCap.'+v,'1レースの点数の上限 '+p.ptsCap+'点→'+v+'点',{ptsCap:v});
  for(const v of adds)put('ownAdd.'+v,'2点目からの条件（来る見込み） '+r1(100*p.ownAdd)+'％以上→'+r1(100*v)+'％以上',{ownAdd:v});
  for(const v of [1,1.1])put('ownEdge.'+v,'みんなが選びすぎる組を外す境目 約'+p.ownEdge+'倍→約'+v+'倍',{ownEdge:v});
  for(const v of pays)put('ownPay.'+v,'安くなりそうな組（約'+v+'円より安い）を外す',{ownPay:v});
  return out;
}
// 1日ごとに、朝の見込みで選ぶ → 買う組を決める → 払戻と合わせる
//  erabu：レースの選び方が競技でちがうとき（競馬）。[{are,p}] と数を受け取り、選んだものを返す
export const byAre=(L,n)=>[...L].sort((a,b)=>b.are-a.are).slice(0,n);
export function play(days,pol,{share=REN.share,cap=REN.cap,erabu=null}={}){
  const out=[];for(const D of days){const L=(erabu||byAre)(D.list.map(x=>({x,are:ownAre(x.q0,pol),...(erabu?{p:decide({keys:x.lite.keys,odds:x.lite.odds,free:true},x.q0,'荒れ',pol).P}:{})})),Math.min(cap,Math.ceil(D.list.length*share)));
    for(const {x} of L){const T=decide(x.lite,x.lite.q,'荒れ',pol).tickets,r=payOf(x.lite.result,T);out.push({day:D.day,n:T.length,back:r.back,hit:r.hit,p:Math.min(1,T.reduce((a,t)=>a+x.lite.q[x.lite.keys.indexOf(t.k)],0))})}}
  return out;
}
const sum=(L,f)=>L.reduce((a,x)=>a+f(x),0);
export function tally(L){const n=L.length,pts=sum(L,x=>x.n),back=sum(L,x=>x.back),R=pts?back/pts:0,v=sum(L,x=>(x.back-R*x.n)**2);return {n,pts,hit:L.filter(x=>x.hit).length,hope:r1(sum(L,x=>x.p)),stake:100*pts,back,rate:r1(R),se:pts?r1(Math.sqrt(v)/pts):null}}
// 案と今の買い方の差：100円あたりの戻りの差が、レースごとのばらつきに比べてどれだけ大きいか
export function versus(A,B){const a=sum(A,x=>x.back)/Math.max(1,sum(A,x=>x.n)),na=sum(A,x=>x.n),nb=sum(B,x=>x.n);if(!na||!nb)return {diff:0,z:0};const b=sum(B,x=>x.back)/nb,by=new Map(),put=(L,R,n,s)=>L.forEach(x=>by.set(x.day,(by.get(x.day)||0)+s*(x.back-R*x.n)/n));put(B,b,nb,1);put(A,a,na,-1);const v=Math.sqrt(sum([...by.values()],x=>x*x));return {diff:r1(b-a),z:v?+((b-a)/v).toFixed(2):0}}
export async function renshu({kako,days,cfg,pol,now=()=>new Date().toISOString(),breath=()=>new Promise(r=>setImmediate(r)),say=()=>{},warm=REN.warm,min=REN.min,X=FUNE_X,id=null}){
  const {Techo,toRace,studyRace,resultK}=X,BANDS=X.bands||FUNE_BANDS,rate=X.rate||.75,E={erabu:X.erabu||null,cap:X.cap||REN.cap};
  const ODDS={},T=new Techo(),B=newBrain({cfg,pol}),P=B.pol,D=[],loss={n:0,own:0,odds:0,win:0},band=BANDS.slice(0,-1).map(()=>({n:0,hope:0,hit:0,back:0})),part={};let used=0,done=0,k=0,seen=0,last=null;
  for(const day of days){
    const G=X.read(kako,day),K=G?.K,C=G?.C;if(!K){done++;continue}
    if(C){const list=[],count=used>=warm;
      for(const p of C.places)for(const race of p.races){const kr=K.places.find(q=>q.code===p.code)?.races.find(q=>q.no===race.no);if(!kr?.boats.length||race.riders.length<X.min||X.skip?.(race))continue;
        const res=resultK(kr),r=studyRace({day,venue:p.venue,race,k:kr,res,techo:T});if(!r)continue;
        const q0=count?look(B,toRace({day,venue:p.venue,race,techo:T,at:r.close})).q:null;learnOne(B,r,false);seen++;const d=B.derived.get(r.id);
        if(count&&d?.lite){const L=d.lite,y=L.keys.indexOf(L.result.k),refund=res.finish.filter(f=>/^([FLK欠]|取消|除外)/.test(String(f.rank))).map(f=>f.n);if(refund.length)L.result={...L.result,refund};
          // 比べるのに要るものだけを残す（スマホの記憶を使いすぎないため）
          const {keys,q,yen,edge,result}=L,odds=ODDS[keys.length]||(ODDS[keys.length]=new Uint8Array(keys.length).fill(1));list.push({q0:Float64Array.from(q0),lite:{keys,odds,q:Float64Array.from(q),free:true,result,...(yen?{yen:Float64Array.from(yen)}:{}),...(edge?{edge:Float64Array.from(edge)}:{})}});const m=Math.min(.95,100*rate/res.pay);loss.n++;loss.own-=Math.log(L.q[y]);loss.odds-=Math.log(m);if(L.q[y]>m)loss.win++;for(const [name,f] of Object.entries(X.marks||{}))if(f(r)){const g=part[name]||(part[name]={n:0,own:0,odds:0});g.n++;g.own-=Math.log(L.q[y]);g.odds-=Math.log(m)}
          L.q.forEach((q,i)=>{const j=BANDS.findIndex((_,b)=>1/q<BANDS[b+1]);if(j<0)return;const b=band[j];b.n++;b.hope+=q;if(i===y){b.hit++;b.back+=res.pay}})}
        B.derived.clear();if(B.loss.length>2000)B.loss.splice(0,B.loss.length-1000);if(++k%3===0){say({done,of:days.length});await breath()}}
      if(count&&list.length)D.push({day,list});used++}
    T.add(K,C);last=day;done++;say({done,of:days.length});await breath();
  }
  // 学び直しの数値：数えた日もふくめて、全部のレースで学び終えたもの
  const learned=()=>{if(!id||seen<(X.least||200))return {};const G=newBrain({cfg,pol});G.tai=new Taisen();const t=B.tai;B.tai=G.tai;const tane=JSON.parse(JSON.stringify(makeTane(B,{id,sport:X.key,races:seen,until:last})));B.tai=t;return {tane,techo:T}};
  if(loss.n<min)return {rev:REN.rev,at:now(),days:D.length,n:loss.n,few:true,...learned()};
  const base=play(D,P,E),h=D[Math.floor(D.length/2)].day,half=L=>[L.filter(x=>x.day<h),L.filter(x=>x.day>=h)],A2=half(base),rows=[];
  for(const m of plans(P,X.plans)){const L=play(D,m.value,E),B2=half(L),v=versus(base,L);rows.push({id:m.id,change:m.change,...tally(L),...v,first:versus(A2[0],B2[0]).diff,second:versus(A2[1],B2[1]).diff,value:m.value});await breath()}
  // 選ぶレースの数を変えたら（見るだけ。自動では変えない）
  const picks=[['全部のレース',1,1e9],['上から6分の1',1/6,18],['上から12分の1',1/12,9]].map(([name,share,cap])=>({name,...tally(play(D,P,{...E,share,cap}))}));
  const good=rows.filter(x=>x.z>=REN.z&&x.first>0&&x.second>0&&x.hit>=20).sort((a,b)=>b.z-a.z)[0]||null;
  return {rev:REN.rev,at:now(),from:D[0].day,to:D.at(-1).day,days:D.length,n:loss.n,all:used,pol:canonical(P),now:tally(base),halves:A2.map(tally),loss:{own:r4(loss.own/loss.n),odds:r4(loss.odds/loss.n),win:r1(100*loss.win/loss.n)},parts:Object.fromEntries(Object.entries(part).map(([k,g])=>[k,{n:g.n,own:r4(g.own/g.n),odds:r4(g.odds/g.n)}])),bands:band.map((b,i)=>({from:BANDS[i],to:Number.isFinite(BANDS[i+1])?BANDS[i+1]:null,n:b.n,hope:r1(b.hope),hit:b.hit,rate:b.n?r1(b.back/b.n):null})),plans:rows.map(({value,...x})=>x),picks,good:good&&{id:good.id,change:good.change,value:good.value,z:good.z,diff:good.diff},...learned()};
}
