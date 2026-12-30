// 試験用の架空の世界：3人の組が来る「本当の確率」を先に決め、そこから3連複・3連単のオッズと結果を作る。
// flow：締切の票のうち、買う時（5分前）にもう入っていた割合。残りは3連単のオッズが示す来やすさの割合で入る（1＝締切まで動かない）。
// 3連単は本当の確率に近く、3連複はずれが大きい（実物の票数の差をまねる）。だから、3連単と見比べて割安な組を選ぶ買い方が本当に良い世界になる。
import {rng} from '../core/explore.mjs';
import {comboSet,normalize} from '../core/combos.mjs';
import {haraiTsukuru,paysOf} from './harai-tsukuru.mjs';
export function world(n,{seed=1,from=0,noise=.25,tanNoise=.05,field=7,start=Date.UTC(2026,11,1),every=20,flow=1,shiki=false,mura=0}={}){ // shiki：全部の方式の払戻も付ける（7.0.0）。mura：力の差の大きいレースと、差の小さいレースを混ぜる
  const R=rng(seed+from*7919),norm=()=>Math.sqrt(-2*Math.log(1-R()))*Math.cos(2*Math.PI*R()),{keys,combos}=comboSet(Array.from({length:field},(_,k)=>k+1)),out=[];
  const jitter=(p,s,g=1)=>normalize(p.map(x=>x**g*Math.exp(s*norm()))),price=p=>p.map(x=>Math.min(9999,Math.max(1,Math.round(7.5/x)/10)));
  for(let i=from;i<from+n;i++){
    const sa=mura?Math.exp(mura*norm()):1,riders=combos&&Array.from({length:field},(_,k)=>({n:k+1,name:'選手'+i+'の'+k,score:80+12*sa*R(),win:Math.round(40*R()),top2:Math.round(60*R()),top3:Math.round(80*R()),mark:k%6,cls:'A1',clsRank:3,style:['逃','両','追'][k%3],gear:3.92,line:1+(k%3),lineSize:k%3===0?3:2,linePos:1+Math.floor(k/3),S:k%4,B:k%3,starts:20,form:2+k%5,age:25+k,nige:k%3,makuri:k%2,sashi:k%4,marker:k%2,recent:[1+Math.floor(7*R())]}));
    const u=riders.map(x=>Math.exp((x.score-80-6*sa)/5+.5*norm())),U=u.reduce((a,b)=>a+b,0);
    const p=normalize(combos.map(c=>{const s=c.map(x=>u[x-1]);let t=0;for(const [a,b,d] of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]])t+=s[a]/U*s[b]/(U-s[a])*s[d]/(U-s[a]-s[b]);return t}));
    const pm=jitter([...p],noise,.9),odds=price([...pm]),tan=jitter([...p],tanNoise),pm2=jitter(Array.from(pm,(x,j)=>flow*x+(1-flow)*tan[j]),.08),odds2=price([...pm2]),tan2=jitter([...p],tanNoise/2);
    let x=R(),y=0;while(y<p.length-1&&x>p[y]){x-=p[y];y++}
    const close=new Date(start+i*every*6e4).toISOString(),date=close.slice(0,10),q3=a=>Object.fromEntries(keys.map((k,j)=>[k,+a[j].toPrecision(4)]));
    const juni=(u,c,R)=>{const L=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]].map(o=>o.map(i=>c[i])),w=L.map(([a,b,d])=>u[a-1]/U*u[b-1]/(U-u[a-1])*u[d-1]/(U-u[a-1]-u[b-1]));let z=R()*w.reduce((a,b)=>a+b,0),i=0;while(i<5&&z>w[i])z-=w[i++];return [...L[i],...riders.map(r=>r.n).filter(n=>!c.includes(n)).sort((a,b)=>u[b-1]-u[a-1])].map((n,i)=>({n,rank:i+1}))};
    out.push({id:date+'|名古屋|'+(1+i%12)+'|'+i,source:'v5',venue:'名古屋',date,round:1+i%12,grade:'FII',div:'男子',riders,groups:[[1,4,7],[2,5],[3,6]],odds:keys.map((k,j)=>({k,odds:odds[j]})),at:new Date(start+i*every*6e4-3e5).toISOString(),close,weather:{sky:'晴',wind:2},
      fetched:{code:String(i)},tan:{p:q3(tan),votes:200000,at:close},result:{kind:'normal',k:keys[y],pay:Math.round(odds2[y]*100),officialClose:close,finish:shiki?juni(u,combos[y],R):[],closing:{odds:q3(odds2),p:q3(tan2),votes:20000,tanVotes:300000}}});
    if(shiki){const r=out.at(-1).result;r.pays=paysOf(haraiTsukuru(Object.fromEntries(riders.map((x,k)=>[x.n,u[k]*Math.exp(.12*norm())])),r.finish.map(f=>f.n)))}
  }
  return out;
}
