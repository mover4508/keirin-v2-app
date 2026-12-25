// オートレースの予想（6.27.0）。オッズ（市場）は予想に使わない。買い目の候補を選ぶときと、予想の点数をつけるときだけ使う。
// ・土台：試走タイム（無ければ平均の競走タイム）と、ハンデの分だけ長く走ることから、ゴールまでの時間を出す。
// ・そこに、スタート・審査ポイント・近ごろの着順・内外・サイトにある数の項目すべてを足し、重みは結果から学ぶ。
// ・重みの直し方がちがう予想を何組も並べ、当たっている組ほど重く使う（メタループ。組は、試して良かったものに入れ替わり続ける）。
export const BASE=['ゴール時間（試走）','ゴール時間（平均）','前からのスタート','スタートの早さ','審査ポイント','3着までに入る割合','内側','最高タイム'];
const PRIOR=[.9,.35,.08,.15,.2,.15,.06,.1];
// 直す速さ・もとに戻す強さ・初めの重みの強さ・2着と3着の決まり方・何着まで学ぶか・4着より後ろの重み・全項目を使うか・湿走路を分けるか
//  6.28.0：3着までではなく7着まで学ぶ。作りものの40通りの世界で、21〜50レース目の外れ具合が 2.977→2.907（前の作りの51〜100レース目と同じ）になった
export const START={lr:.1,l2:.002,scale:1,g2:.9,g3:.8,depth:7,deep:.5,all:true,wet:true};
export const RANGE={lr:[.005,.4],l2:[0,.08],scale:[.2,3],g2:[.3,1.3],g3:[.2,1.3],depth:[3,7],deep:[.1,1]};
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// レースの中での位置（平均0・ばらつき1）。無い人は0
function zs(v,sign=1){const a=v.filter(x=>x!=null&&Number.isFinite(x));if(a.length<2)return v.map(()=>0);const m=mean(a),s=Math.sqrt(mean(a.map(x=>(x-m)**2)));return v.map(x=>x==null||!Number.isFinite(x)||s<1e-9?0:clamp(sign*(x-m)/s,-3,3))}
const centered=(v,sign=1)=>{const a=v.filter(x=>x!=null);if(!a.length)return v.map(()=>0);const m=mean(a);return v.map(x=>x==null?0:clamp(sign*(x-m),-4,4))};
// レースを数の表に：riders（走る人だけ）・cols（項目の名前）・X（人×項目）
export function features(race){
  const riders=race.riders.filter(r=>!r.gone),D=race.distance||3100,wet=!!race.track&&race.track!=='良';
  const goal=(t,h)=>t==null?null:t*(D+(h||0))/100;
  const runT=r=>{const ave=wet?(r.wetRace??r.aveRace):r.aveRace,tri=wet?(r.wetTrial??r.aveTrial):r.aveTrial,dev=!wet&&r.dev!=null?r.dev:ave!=null&&tri!=null?clamp(ave-tri,0,.25):.08;return {trial:r.trial!=null?goal(r.trial+dev,r.hande):null,ave:goal(ave,r.hande)}};
  const T=riders.map(runT),inner=riders.map(r=>riders.filter(x=>(x.hande||0)===(r.hande||0)&&x.n<r.n).length);
  const base=[centered(T.map(t=>t.trial),-1),centered(T.map(t=>t.ave),-1),centered(riders.map(r=>(r.hande||0)/10),-1),zs(riders.map(r=>r.st),-1),zs(riders.map(r=>r.point>0?Math.log(r.point):null)),zs(riders.map(r=>r.top3)),inner.map(i=>-i),zs(riders.map(r=>r.best),-1)];
  const names=new Set();for(const r of riders)for(const k of Object.keys(r.x||{}))names.add(k);
  const more=[];for(const k of [...names].sort()){const v=riders.map(r=>r.x?.[k]??null);if(v.filter(x=>x!=null).length<riders.length*.6||new Set(v).size<2)continue;more.push([k,zs(v)])}
  const cols=[...BASE,...more.map(([k])=>'・'+k)],all=[...base,...more.map(([,v])=>v)];
  return {n:riders.map(r=>r.n),cols,X:riders.map((_,i)=>all.map(c=>c[i])),wet,base:BASE.length};
}
// 1組の予想（重み w。初めは PRIOR×scale、ほかの項目は0）
export const fresh=(p=START)=>({p:{...p},w:{},h:{},loss:0,n:0});
const prior=(m,c)=>{const i=BASE.indexOf(c);return i<0?0:PRIOR[i]*m.p.scale};
const wOf=(m,c,wet)=>(m.w[c]??prior(m,c))+(wet&&m.p.wet?(m.w['湿|'+c]??0):0);
export function strength(m,F){const W=F.cols.map((c,j)=>j<F.base||m.p.all?wOf(m,c,F.wet):0);return F.X.map(x=>x.reduce((a,v,j)=>a+v*W[j],0))}
const soft=(s,on,g)=>{let mx=-1e9;for(let i=0;i<s.length;i++)if(on[i]&&s[i]*g>mx)mx=s[i]*g;let t=0;const p=s.map((v,i)=>on[i]?(v=>(t+=v,v))(Math.exp(v*g-mx)):0);return p.map(v=>v/t)};
// 3着までに入る3人の組の確率（順番は問わない）：[[車番の組, 確率], …]
export function trioProbs(s,ns,p){
  const N=s.length,on=Array(N).fill(true),P=new Map(),p1=soft(s,on,1);
  for(let i=0;i<N;i++){on[i]=false;const p2=soft(s,on,p.g2);
    for(let j=0;j<N;j++){if(j===i)continue;on[j]=false;const p3=soft(s,on,p.g3);
      for(let k=0;k<N;k++){if(k===i||k===j)continue;const id=[ns[i],ns[j],ns[k]].sort((a,b)=>a-b).join('-');P.set(id,(P.get(id)||0)+p1[i]*p2[j]*p3[k])}
      on[j]=true}
    on[i]=true}
  return P;
}
// 結果から重みを直す：1〜3着の順に、その人が選ばれる確率を上げる向きへ少し動かす（動かすほど、その項目の動きは小さくなる）
export function learn(m,F,finish){
  const s=strength(m,F),on=F.n.map(()=>true),g=F.cols.map(()=>0);
  const deep=Math.min(Math.round(m.p.depth??3),F.n.length-1);
  for(let t=0;t<deep;t++){const i=F.n.indexOf(finish[t]?.n);if(i<0){if(t<3)return;break}const gm=t===0?1:t===1?m.p.g2:m.p.g3,k=gm*(t<3?1:m.p.deep??.5),q=soft(s,on,gm);for(let j=0;j<F.cols.length;j++){let e=0;for(let r=0;r<F.n.length;r++)if(on[r])e+=q[r]*F.X[r][j];g[j]+=k*(F.X[i][j]-e)}on[i]=false}
  const step=(key,base,gj)=>{const w=m.w[key]??base,d=gj-m.p.l2*(w-base)*10;m.h[key]=(m.h[key]||1)+d*d;m.w[key]=w+m.p.lr*d/Math.sqrt(m.h[key])};
  F.cols.forEach((c,j)=>{if(j>=F.base&&!m.p.all)return;step(c,prior(m,c),g[j]);if(F.wet&&m.p.wet)step('湿|'+c,0,g[j])});
}
const FLOOR=1e-5,lossOf=p=>-Math.log(Math.max(FLOOR,p||0));
// 記録の順に、「予想してから、結果で直す」をくり返す。未来の結果は使わない。losses＝レースごとの外れ具合
export function replay(p,done){const m=fresh(p),losses=[];for(const d of done){const l=lossOf(trioProbs(strength(m,d.F),d.F.n,m.p).get(d.k));losses.push(l);m.loss+=l;m.n++;learn(m,d.F,d.finish)}return {m,losses}}

// 決まった順番で出る乱数（同じ記録なら、いつでも同じ答えになる）
export const rng=seed=>{let a=seed>>>0;return ()=>{a=a+0x6D2B79F5>>>0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}};
export const SEEDS=[START,{...START,lr:.2},{...START,lr:.03,scale:1.6},{...START,all:false},{...START,scale:.6,g2:.7,g3:.6}];
export const TEAM=9,LOOP_FROM=30; // 並べる組の数、入れ替えを始めるレース数
export function mutate(p,r){const q={...p},keys=Object.keys(RANGE),k=keys[Math.floor(r()*keys.length)];
  if(r()<.12)q.all=!q.all;else if(r()<.12)q.wet=!q.wet;
  else{const [lo,hi]=RANGE[k],v=k==='l2'?(p.l2||.001)*Math.exp((r()-.5)*2):(p[k]??START[k])*Math.exp((r()-.5)*1.2);q[k]=k==='depth'?clamp((p.depth??3)+(r()<.5?-1:1),lo,hi):+clamp(v,lo,hi).toPrecision(4)}
  return q}
// 組を合わせた予想。よく当たっている組ほど重く使う（外れ具合の合計で決める）
export class Brain{
  constructor(params=SEEDS,pens=[]){this.team=params.map((p,i)=>({...fresh(p),pen:pens[i]||0}));this.done=[];this.rounds=0;this.changes=0}
  // 終わったレースを、記録の順に足す
  add(d){for(const m of this.team){const l=lossOf(trioProbs(strength(m,d.F),d.F.n,m.p).get(d.k));m.loss+=l;m.n++;(m.losses??=[]).push(l);learn(m,d.F,d.finish)}this.done.push(d)}
  // pen＝割引：何回も試すと、たまたま良く見える組が混じる。試した回数の分だけ、評価を割り引く（6.28.0。作りもの48通りの世界で、割り引かないより良かった）
  weights(){const L=this.team.map(m=>m.loss+m.pen),b=Math.min(...L),w=L.map(l=>Math.exp(-(l-b)*.5)),t=w.reduce((a,x)=>a+x,0);return w.map(x=>x/t)}
  predict(F){const W=this.weights(),P=new Map();this.team.forEach((m,i)=>{for(const [k,p] of trioProbs(strength(m,F),F.n,m.p))P.set(k,(P.get(k)||0)+W[i]*p)});return [...P].map(([k,p])=>({k,p})).sort((a,b)=>b.p-a.p)}
  // メタループ1回：いまの組を少し変えたものを、全部の記録で試す。前の2/3と、使っていない後ろの1/3の両方で、いちばん弱い組より良ければ入れ替える
  loop(){
    const N=this.done.length;if(N<LOOP_FROM)return null;
    const r=rng(N*7919+this.rounds*104729+13);this.rounds++;
    const base=this.team[Math.floor(r()*this.team.length)].p,p=mutate(base,r);if(this.team.some(m=>JSON.stringify(m.p)===JSON.stringify(p)))return null;
    const {m,losses}=replay(p,this.done);m.losses=losses;m.pen=Math.log(1+this.rounds);const cut=Math.floor(N*2/3),sum=(a,x,y)=>a.slice(x,y).reduce((s,v)=>s+v,0);
    const worst=this.team.reduce((a,b)=>b.loss+b.pen>a.loss+a.pen?b:a),ok=m.loss+m.pen<worst.loss+worst.pen&&sum(losses,0,cut)<sum(worst.losses,0,cut)&&sum(losses,cut)<sum(worst.losses,cut);
    if(this.team.length<TEAM){if(ok){this.team.push(m);this.changes++;return m}return null}
    if(!ok)return null;this.team[this.team.indexOf(worst)]=m;this.changes++;return m;
  }
  get params(){return this.team.map(m=>m.p)}
  get pens(){return this.team.map(m=>+m.pen.toFixed(3))}
  // どの項目を重く見ているか（いちばん当たっている組）
  top(n=6){const m=this.team.reduce((a,b)=>b.loss+b.pen<a.loss+a.pen?b:a),cols=new Set([...BASE,...Object.keys(m.w).filter(k=>!k.startsWith('湿|'))]);return [...cols].filter(c=>m.p.all||BASE.includes(c)).map(c=>({name:c.replace(/^・/,''),w:wOf(m,c,false)})).sort((a,b)=>Math.abs(b.w)-Math.abs(a.w)).slice(0,n)}
}

// ── 買い目（6.28.0から、1レース目から出す。競輪の6.25.0と同じ決め方）：穴（およそ10倍以上）の中で、来やすい順に1〜3点。2点目からは、来る見込み5％以上だけ。
//  大穴（およそ45倍以上）で、100円あたりの見込みが60円以上の組があれば、いちばん来やすい1つを必ず入れる
export const BUY={anaMin:10,addMin:.05,cap:3,bigFrom:45,bigMin:.6};
export function picks(P,odds,b=BUY){
  if(!odds?.length)return [];const O=new Map(odds.map(o=>[o.k,o.o])),L=P.filter(x=>O.get(x.k)>=b.anaMin),pool=L.length?L:P.filter(x=>O.has(x.k)).slice(-1);
  const L2=pool.slice(0,b.cap).filter((x,i)=>i===0||x.p>=b.addMin),big=L.find(x=>O.get(x.k)>=b.bigFrom&&x.p*O.get(x.k)>=b.bigMin);
  if(big&&!L2.includes(big)){if(L2.length>=b.cap)L2.pop();L2.push(big)}
  return L2.map(x=>({k:x.k,p:+x.p.toFixed(5),o:O.get(x.k)}));
}
// オッズから見た来やすさ（予想の点数をつけるときだけ使う）
export const market=odds=>{const t=odds.reduce((a,o)=>a+1/o.o,0);return new Map(odds.map(o=>[o.k,1/o.o/t]))};
// 予想の点数：でたらめを0点、オッズを100点とする
export function score(rows){const U=rows.filter(r=>r.p>0&&r.q>0&&r.m>1);if(!U.length)return null;const a=U.reduce((s,r)=>s+Math.log(r.m)+Math.log(Math.max(FLOOR,r.p)),0),b=U.reduce((s,r)=>s+Math.log(r.m)+Math.log(r.q),0);return b>0?{n:U.length,points:Math.round(100*a/b)}:null}
