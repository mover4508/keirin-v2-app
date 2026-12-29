// 地方競馬の作り物の世界（6.68.0の試験用）：競馬場ごとに馬の群れを作り、力の差をつけて、毎日レースを走らせる。名前は、すべて架空
import {rng} from '../core/explore.mjs';
import {std0} from '../chihou/techo.mjs';
import {haraiTsukuru,paysOf} from './harai-tsukuru.mjs';
const KANA='アイウエオカキクケコサシスセソタチツテトナニヌネノ',SEI=['見本','架空','試験','模擬','例示','作物','仮名','練習'],MEI=['一','二','三','四','五','六','七','八','九','十'],DAY=864e5;
export const plus=(d,n)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10),p2=n=>String(n).padStart(2,'0');
export const CODE={帯広:'0304',水沢:'1106',大井:'2015',笠松:'2320',園田:'2726'};
const DIST={帯広:[200],水沢:[1300,1400,1600],大井:[1200,1400,1600],笠松:[1400,1600],園田:[820,1400,1700]},HAYASA={帯広:0,水沢:1.2,大井:-.6,笠松:.8,園田:.5}; // HAYASA：その競馬場の時計のくせ（1000mあたりの秒）
//  kyujitsu：開催の無い日（日付の並び）
export function chihouWorld({seed=1,places=['大井','園田','帯広'],from='2026-11-01',to='2027-01-20',pool=140,races=10,field=[8,12],kyujitsu=[],shiki=false}={}){ // shiki：全部の方式の払戻も出す（7.0.0）
 
  const R=rng(seed),g=()=>{let s=0;for(let i=0;i<6;i++)s+=R();return (s-3)/.707},pick=L=>L[Math.floor(R()*L.length)],name=i=>{let s='',x=i+7;for(let k=0;k<5;k++){s+=KANA[x%KANA.length];x=Math.floor(x/KANA.length)+i*3+k}return s};
  const H=places.flatMap((v,q)=>Array.from({length:pool},(_,i)=>({id:String(1000000+q*1000+i),name:name(q*1000+i),v,a:g()*.9,fr:g(),far:g()*.4,wet:g()*.3,sex:R()<.4?'牝':'牡',age:3+i%6,w:v==='帯広'?950+Math.floor(R()*150):440+Math.floor(R()*80),tr:Math.floor(R()*20)+q*20,runs:[],rec:[0,0,0,0],last:plus(from,-30)})));
  const JK=places.flatMap((v,q)=>Array.from({length:16},(_,i)=>({id:String(500+q*50+i),v,name:SEI[(i+q)%8]+MEI[i%10],s:g()*.5}))),TR=Array.from({length:places.length*20},(_,i)=>({name:SEI[(i+3)%8]+MEI[i%10]+MEI[Math.floor(i/10)],s:g()*.25})),days=[],by=new Map();for(let d=from;d<=to;d=plus(d,1))days.push(d);
  days.forEach((day,di)=>{const meets=[];if(!kyujitsu.includes(day))places.forEach((venue,q)=>{if(places.length>2&&(di+q)%4===3)return;const ban=venue==='帯広',code=CODE[venue],kai=1+Math.floor(di/6),nichi=1+di%6,L=[],going=R()<.7?'良':pick(['稍重','重','不良']),baba=g()*.5;
      const free=H.filter(h=>h.v===venue&&Date.parse(day)-Date.parse(h.last)>=9*DAY).sort((a,b)=>(b.a+g()*.5)-(a.a+g()*.5));let hour=(venue==='帯広'?14:10)*60+30;
      for(let no=races;no>=1;no--){const n=field[0]+Math.floor(R()*(field[1]-field[0]+1)),S=free.splice(0,n);if(S.length<6)break;const dist=pick(DIST[venue]),used=new Set(),kg0=ban?600+no*10:55;
        for(let i=S.length-1;i>0;i--){const k=Math.floor(R()*(i+1));[S[i],S[k]]=[S[k],S[i]]}
        const run=S.map((h,i)=>{let j;const P=JK.filter(x=>x.v===venue);do{j=Math.floor(R()*P.length)}while(used.has(j));used.add(j);const bd=Math.round(g()*3)*2||0;return {h,n:i+1,w:Math.min(8,1+Math.floor(i*8/S.length)),j:P[j],t:TR[h.tr],kg:h.sex==='牝'?kg0-(ban?20:2):kg0,bd:h.runs.length?bd:null,bw:h.w+bd,past:h.runs.slice(0,5),rec:[...h.rec]}});
        const s=run.map(x=>x.h.a+x.j.s+x.t.s+(ban?0:(dist>=1600?x.h.far:-x.h.far)+x.h.fr*.25)+(going!=='良'?x.h.wet:0)),m=s.map(v=>v*.9+g()*.25),perf=s.map(v=>1.3*v-Math.log(-Math.log(.0005+.999*R()))),ord=[...run.keys()].sort((a,b)=>perf[b]-perf[a]); // perf：その日の走り。並べると、1.3×強さの順番の模型になる
        // 時計は、その日の走りから出す（強い馬ほど速い。着差は、走りの差）
        const T0=ban?118+baba*6:std0(dist)+dist/1000*(HAYASA[venue]+baba)+.6,k=ban?5:.42*dist/1000,tops=[...run.keys()].sort((a,b)=>run[b].h.fr-run[a].h.fr+(R()-.5)*1.2);
        ord.forEach((i,r)=>{const x=run[i];x.rank=r+1;x.time=Math.round(10*(T0-k*perf[i]))/10;x.c=ban?null:tops.indexOf(i)+1;x.a=ban?null:Math.round(10*(39.8-.5*perf[i]+x.h.fr*.3+g()*.3))/10});
        const E=m.map(v=>Math.exp(1.3*v)),Z=E.reduce((a,b)=>a+b,0),[a,b,c]=ord.slice(0,3);let qq=0;for(const [x,y,z] of [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]])qq+=E[x]/Z*E[y]/(Z-E[x])*E[z]/(Z-E[x]-E[y]);
        const sm=hour+(no-1)*33,race={day,code,venue,kai,nichi,no,id:day.replace(/-/g,'')+code+p2(kai)+p2(nichi),ban,surf:'ダ',dist,going,sky:going==='良'?'晴':'雨',start:p2(Math.floor(sm/60))+':'+p2(sm%60),close:p2(Math.floor((sm-2)/60))+':'+p2((sm-2)%60),cls:no>=9?'A1':no>=6?'B2':no>=4?'C1':no>=2?'C2':'C3',title:SEI[no%8]+'特別',run,k:ord.slice(0,3).map(i=>run[i].n).sort((x,y)=>x-y).join('-'),pay:Math.max(100,10*Math.floor(7.5/qq)),...(shiki?{harai:haraiTsukuru(Object.fromEntries(E.map((v,i)=>[run[i].n,v])),ord.map(i=>run[i].n),'chihou')}:{})};
        const win=run.find(x=>x.rank===1),sec=run.find(x=>x.rank===2);
        for(const x of run){const h=x.h;h.runs=[{day,venue,no,f:run.length,n:x.n,r:x.rank,j:x.j,kg:x.kg,dist,t:x.time,going,bw:x.bw,c:x.c,a:x.a,m:+Math.abs(x.rank===1?sec.time-win.time:x.time-win.time).toFixed(1),who:(x.rank===1?sec:win).h.name,cls:race.cls},...h.runs].slice(0,5);h.last=day;h.rec[x.rank<=3?x.rank-1:3]++}
        L.unshift(race)}
      if(L.length)meets.push({day,code,venue,kai,nichi,id:day.replace(/-/g,'')+code+p2(kai)+p2(nichi),ban,races:L})});by.set(day,meets)});
  const at=(id,no)=>{for(const M of by.values())for(const m of M)if(m.id===id)return m.races.find(r=>r.no===no)||null;return null};
  return {days,by,at,H,JK,TR};
}
// 読み取ったあとの形（yomi.mjs の parseCard・parseResult と同じ）。HTMLを通さずに、手帳やエンジンを試すため
export const ioOf=(v,m)=>v==='大井'?{io:m===1600?'内':'外'}:{};
const J=x=>'j'+x.id,T=x=>'t'+x.name;
export const pastObj=r=>({d:r.day,v:r.venue,no:r.no,l:r.cls,s:'ダ',m:r.dist,...ioOf(r.venue,r.dist),f:r.f,n:r.n,r:r.r,x:r.r===1?-r.m:r.m,t:r.t,g:r.going,a:r.a,c:r.c?[r.c,r.c]:null,w:r.bw,k:r.kg,j:J(r.j)});
export const cardObj=r=>({day:r.day,code:r.code,venue:r.venue,no:r.no,start:r.start,close:r.close,title:r.title,cls:r.cls,surf:r.surf,dist:r.dist,...ioOf(r.venue,r.dist),going:null,sky:null,ban:r.ban,riders:r.run.map(x=>({n:x.n,w:x.w,h:x.h.id,name:x.h.name,sex:x.h.sex,age:x.h.age,kg:x.kg,jk:J(x.j),jn:x.j.name,tk:T(x.t),rec:{a:x.rec},past:x.past.map(pastObj)}))});
export const resObj=r=>({day:r.day,code:r.code,venue:r.venue,no:r.no,cls:r.cls,surf:r.surf,dist:r.dist,...ioOf(r.venue,r.dist),going:r.going,sky:r.sky,boats:[...r.run].sort((a,b)=>a.rank-b.rank).map(x=>({n:x.n,w:x.w,h:x.h.id,jk:J(x.j),tk:T(x.t),kg:x.kg,bw:x.bw,bd:x.bd,rank:x.rank,note:null,time:x.time,a:x.a,c:x.c?[x.c]:null})),wins:[{k:r.k,pay:r.pay}],...(r.harai?{pays:paysOf(r.harai)}:{})});
export const dayC=(W,day)=>({day,places:W.by.get(day).map(m=>({code:m.code,venue:m.venue,races:m.races.map(cardObj)}))}),dayK=(W,day)=>({day,places:W.by.get(day).map(m=>({code:m.code,venue:m.venue,races:m.races.map(resObj)}))});
