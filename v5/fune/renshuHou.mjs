// 過去のレースで腕試し（7.0.0、方式と区分を判別するとき）：手元にある公式の過去の成績で、「今の判別で、全部のレースを予想していたら」を、本物の払戻で確かめる。
//  ・古い日から順に、「その日より前の成績だけで予想 → 方式と組を決める → 結果と合わせる → 学ぶ」をくり返す。先の結果は、予想に1つも混ざらない
//  ・本番と同じに数える：締切前に見直すのは、朝の点数が高い順に X.miru レースまで。残りは、朝の予想のまま（展示タイムなどを見ない）
//  ・買い方の変数（当たりやすさの重みなど）の案も、同じレースで比べる。当たりを減らさずに戻りが増える案か、戻りを減らさずに当たりが増える案だけを、はっきりしているときに使い始める
import {newBrain,learnOne,look} from '../core/brain.mjs';
import {withPolicyDefaults} from '../core/policy.mjs';
import {policyMoves} from '../core/moves.mjs';
import {sportOf} from '../core/engines.mjs';
import {seisan,nameHou,HOU} from '../core/houshiki.mjs';
import {erabuI,KUBUN} from '../core/hou.mjs';
import {canonical} from '../core/sha256.mjs';
import {tyokuIn} from './manabi.mjs';
import {makeTane} from '../core/tane.mjs';
import {Taisen} from '../core/taisen.mjs';
import {SEN} from '../core/hantei.mjs';
//  keep：当たり・増えた回数が、この割合より減る案は使わない　sage：戻りが、この円より下がる案は使わない　top：比べるために残す、方式ごとの組の数
export const RENH={rev:5,z:3,keep:.97,sage:.3,top:6,min:300};
const r1=x=>Math.round(x*10)/10,r4=x=>+x.toFixed(4),sum=(L,f)=>L.reduce((a,x)=>a+f(x),0);
// 1レース分の判別の表を、数の並び1つにまとめる（たくさんのレースを、小さなメモリで比べるため）：[区分, 自信度, 方式ごとに（番号, ばらつき, 組の数, 当たる確率…, 払戻の見込み…, 戻りの見込み…, 本当の払戻…（分からなければ−1）, ワイドだけ重なりの表…）]
export function tatamu(H,result,star=0,top=RENH.top){
  const out=[KUBUN.indexOf(H.kubun.type),star];for(const L of H.list){const n=Math.min(top,L.p.length);if(!n)continue;out.push(HOU.indexOf(L.h),L.sg,n);for(const k of ['p','y','e'])for(let i=0;i<n;i++)out.push(L[k][i]);
    for(let i=0;i<n;i++){const s=seisan(result,[{k:L.k[i]}]);out.push(s.known?s.back:-1)}
    if(L.h==='W'){const m=L.x?Math.round(Math.sqrt(L.x.length)):0;for(let i=0;i<n;i++)for(let j=0;j<n;j++)out.push(m?L.x[i*m+j]:0)}}
  return Float32Array.from(out);
}
export function hodoku(a){const list=[];for(let i=2;i<a.length;){const h=HOU[a[i]],sg=a[i+1],n=a[i+2];i+=3;const cut=m=>{const v=a.subarray(i,i+m);i+=m;return v},L={h,sg,p:cut(n),y:cut(n),e:cut(n),pay:cut(n)};if(h==='W')L.x=cut(n*n);list.push(L)}return {kubun:{type:KUBUN[a[0]]},star:a[1],list}}
// その買い方で、全部のレースを予想したら。払戻が分からない方式を選んだレースは、数えない
export function playHou(days,pol){
  const out=[];for(const D of days)for(let k=0;k<D.list.length;k++){const H=hodoku(D.list[k]),b=erabuI(H,pol).out[0];if(!b)continue;let back=0,ok=true;for(const i of b.I){const y=b.L.pay[i];if(y<0)ok=false;else back+=y}if(!ok)continue;out.push({day:D.day,k,n:b.n,back,hit:b.I.some(i=>b.L.pay[i]>0),up:back>100*b.n,P:b.P,E:b.E*b.n,h:b.h,type:H.kubun.type,s:H.star})}
  return out;
}
export function tallyHou(L){const n=L.length,pts=sum(L,x=>x.n),back=sum(L,x=>x.back),R=pts?back/pts:0,by=new Map();for(const x of L)by.set(x.day,(by.get(x.day)||0)+x.back-R*x.n);return {n,pts,hit:L.filter(x=>x.hit).length,up:L.filter(x=>x.up).length,hope:r1(sum(L,x=>x.P)),stake:100*pts,back,rate:r1(R),mikomi:pts?r1(sum(L,x=>x.E)/pts):null,se:pts?r1(Math.sqrt(sum([...by.values()],x=>x*x))/pts):null}}
const awaseH=L=>SEN.slice(0,-1).map((lo,i)=>{const A=L.filter(x=>x.P>=lo&&x.P<SEN[i+1]);return {lo,hi:Math.min(1,SEN[i+1]),n:A.length,exp:r1(sum(A,x=>x.P)),hit:A.filter(x=>x.hit).length}}).filter(x=>x.n);
// 案と今の買い方の差：戻り（100円あたり）と、当たった割合。日ごとの差のばらつきで、はっきり度 z を出す
export function kurabe(A,B){
  const f=(L,g)=>{const m=new Map();for(const x of L){const v=m.get(x.day)||[0,0];v[0]+=g(x);v[1]+=g===one?1:x.n;m.set(x.day,v)}return m},one=x=>x.hit?1:0,back=x=>x.back,go=g=>{const a=f(A,g),b=f(B,g),S=m=>[...m.values()].reduce((t,v)=>[t[0]+v[0],t[1]+v[1]],[0,0]),[a0,a1]=S(a),[b0,b1]=S(b);if(!a1||!b1)return {d:0,z:0};const ra=a0/a1,rb=b0/b1;let v=0;for(const d of new Set([...a.keys(),...b.keys()])){const x=a.get(d)||[0,0],y=b.get(d)||[0,0];v+=((y[0]-rb*y[1])/b1-(x[0]-ra*x[1])/a1)**2}return {d:rb-ra,z:v>0?+((rb-ra)/Math.sqrt(v)).toFixed(2):0}};
  const R=go(back),H=go(one);return {diff:r1(R.d),z:R.z,dh:r1(100*H.d),zh:H.z};
}
// 使い始める案：当たりも「増えた」回数もほとんど減らさずに戻りが増えるもの、または、戻りを減らさずに当たりが増えるもの。前半でも後半でも同じ向きのものだけ
export function erabuAnH(rows,now){
  const ok=rows.filter(x=>x.hit/x.n>=RENH.keep*now.hit/now.n&&x.up/x.n>=RENH.keep*now.up/now.n&&x.rate>=now.rate-RENH.sage);
  return ok.filter(x=>x.z>=RENH.z&&x.halves.every(h=>h.diff>0)).sort((a,b)=>b.z-a.z)[0]||ok.filter(x=>x.zh>=RENH.z&&x.halves.every(h=>h.dh>0)&&x.z>-1).sort((a,b)=>b.zh-a.zh)[0]||null;
}
export function plansHou(pol,sport){
  const p=withPolicyDefaults(pol),out=[],seen=new Set([canonical(p)]),put=(id,change,value)=>{const k=canonical(value);if(seen.has(k))return;seen.add(k);out.push({id,change,value})},w=ch=>withPolicyDefaults({...p,...ch}),n=v=>+(+v).toPrecision(3);
  for(const m of policyMoves(p,{},sport))put(m.id,m.change,m.value);
  for(const v of [.2,.5,1,2,4])put('houA.'+v,'方式を選ぶときの、当たりやすさの重み '+n(p.houA)+'→'+v,w({houA:v}));
  for(const v of [1,1.1,1.3,1.5])put('houGoal.'+v,'どの区分も、増えたとみなす戻り→'+v+'倍',w({houGoal:[v,v,v]}));
  for(const a of [.3,.6,2])for(const g of [1,1.1,1.3])put('mix.'+a+'.'+g,'当たりやすさの重み→'+a+'と、増えたとみなす戻り→'+g+'倍',w({houA:a,houGoal:[g,g,g]}));
  return out;
}
export async function renshuHou({kako,days,cfg,pol,now,breath,say=()=>{},warm,min=RENH.min,X,id=null}){
  const {Techo,toRace,studyRace,resultK}=X,sport=X.key,T=new Techo(),B=newBrain({cfg,pol}),P=B.pol,D=[],loss={n:0,own:0,odds:0,win:0},part={},kub=KUBUN.map(()=>[0,0,0]),rate=X.rate||.75;let used=0,done=0,k=0,seen=0,last=null,nh=0;
  for(const day of days){
    const G=X.read(kako,day),K=G?.K,C=G?.C;if(!K){done++;continue}
    X.asa?.(T,C);if(C){const list=[],count=used>=warm,miru=X.miru??Infinity;
      for(const p of C.places)for(const race of p.races){const kp=K.places.find(q=>q.code===p.code),kr=kp?.races.find(q=>q.no===race.no);if(!kr?.boats.length||race.riders.length<X.min||X.skip?.(race))continue;
        const res=resultK(kr),r=studyRace({day,venue:p.venue,race,k:kr,res,techo:T,fan:kako.fan,tyoku:tyokuIn(G,p.venue,race.no),mae:X.mae?.(kp,race.no)});if(!r)continue;
        const m0=count&&miru<Infinity?look(B,toRace({day,venue:p.venue,race,techo:T,fan:kako.fan,at:r.close})):null;learnOne(B,r,false);seen++;const d=B.derived.get(r.id),L=d?.lite;
        if(count&&L?.hou){const refund=res.finish.filter(f=>/^([FLK欠]|取消|除外)/.test(String(f.rank))).map(f=>f.n),R=refund.length?{...L.result,refund}:L.result,x=B.loss.at(-1),t=+res.pay<d.cuts?.[0]?0:+res.pay<d.cuts?.[1]?1:2,m=Math.min(.95,100*rate/res.pay),own=x?.id===r.id?x.model:0;
          // 数えるのは、いろいろな方式の払戻が成績に書いてあるレースだけ（3連複しか分からないレースを入れると、当たりだけが抜けて、実際より悪く見える）
          if(L.result.pays?.length>=3){list.push({s:m0?m0.decision.hou.score:0,asa:m0?tatamu(m0.H,R,d.stars):null,ima:tatamu(L.hou,R,d.stars)});nh++}loss.n++;loss.own+=own;loss.odds-=Math.log(m);if(own<-Math.log(m))loss.win++;if(d.cuts)kub[KUBUN.indexOf(d.type)][t]++;
          for(const [name,f] of Object.entries(X.marks||{}))if(f(r)){const g=part[name]||(part[name]={n:0,own:0,odds:0});g.n++;g.own+=own;g.odds-=Math.log(m)}}
        B.derived.clear();if(B.loss.length>2000)B.loss.splice(0,B.loss.length-1000);if(++k%3===0){say({done,of:days.length});await breath()}}
      // 締切前に見直すのは、朝の点数が高い順に miru レースまで
      if(list.length){const S=[...list.keys()].sort((a,b)=>list[b].s-list[a].s),top=new Set(S.slice(0,miru));D.push({day,list:list.map((x,i)=>x.asa&&!top.has(i)?x.asa:x.ima)})}used++}
    T.add(K,C);last=day;done++;say({done,of:days.length});await breath();
  }
  const learned=()=>{if(!id||seen<(X.least||200))return {};const G=newBrain({cfg,pol});G.tai=new Taisen();const t=B.tai;B.tai=G.tai;const tane=JSON.parse(JSON.stringify(makeTane(B,{id,sport:X.key,races:seen,until:last})));B.tai=t;return {tane,techo:T}};
  if(nh<min)return {rev:RENH.rev,hou:true,at:now(),days:D.length,n:nh,of:loss.n,few:true,...learned()};
  const h=D[Math.floor(D.length/2)].day,cut=L=>[L.filter(x=>x.day<h),L.filter(x=>x.day>=h)],see=p=>playHou(D,p),vs=(a,b)=>{const [A,B]=[cut(a),cut(b)];return {...kurabe(a,b),halves:[0,1].map(i=>kurabe(A[i],B[i]))}};
  // 学習が変えた買い方より、版の初めの買い方のほうが良ければ、戻す
  const P0=withPolicyDefaults(sportOf(B.cfg)?.pol);let cur=P,L0=see(P),modosu=null;
  if(canonical(P0)!==canonical(P)){const F=see(P0),v=vs(L0,F),a=tallyHou(L0),b=tallyHou(F);if(v.z>=1&&v.halves.every(x=>x.diff>0)&&b.hit/b.n>=RENH.keep*a.hit/a.n){modosu={from:a,to:b,z:v.z,value:P0};cur=P0;L0=F}}
  const now0=tallyHou(L0),rows=[];await breath();
  for(const m of plansHou(cur,sport)){const L=see(m.value);if(L.length<.9*L0.length)continue;rows.push({id:m.id,change:m.change,...tallyHou(L),...vs(L0,L),value:m.value});await breath()}
  const good=erabuAnH(rows,now0),grp=(keys,f,name)=>keys.map(q=>({k:q,name:name(q),...tallyHou(L0.filter(x=>f(x)===q))})).filter(x=>x.n);
  const kn=kub.flat().reduce((a,b)=>a+b,0);
  return {rev:RENH.rev,hou:true,at:now(),from:D[0].day,to:D.at(-1).day,days:D.length,n:nh,all:used,pol:canonical(cur),...(modosu?{modosu}:{}),now:now0,byHou:grp(HOU,x=>x.h,q=>nameHou(q,sport)),byType:grp(KUBUN,x=>x.type,q=>q),byStar:grp([1,2,3,4,5],x=>x.s,q=>'★'+q),kubun:{n:kn,hit:kub.reduce((a,r,i)=>a+r[i],0),c:kub},awase:awaseH(L0),halves:cut(L0).map(tallyHou),
    loss:{own:r4(loss.own/loss.n),odds:r4(loss.odds/loss.n),win:r1(100*loss.win/loss.n)},parts:Object.fromEntries(Object.entries(part).map(([q,g])=>[q,{n:g.n,own:r4(g.own/g.n),odds:r4(g.odds/g.n)}])),plans:rows.map(({value,halves,...x})=>{void value;void halves;return x}),good:good&&{id:good.id,change:good.change,value:good.value,z:Math.max(good.z,good.zh),diff:good.diff,dh:good.dh},...learned()};
}
