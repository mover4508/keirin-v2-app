// メタループ（段の数に上限なし）。
// 1段目：予想に使うエンジン（cfg.use。初めは36個全部）の重みを結果から直す学習者たち。学び方は2通り：
//  ・少しずつ直す：当たりを高く見ていたエンジンの重みを、結果のたびに少し増やす（直す速さ・確信の強さ・分け方〈全体／車立／グレード／種別／日目〉の組み合わせ）
//  ・まとめて学ぶ（6.21.0、Stack）：全部のエンジンの重みを、それまでの結果全体に合うように、いっぺんに解く（ベイズのロジット。強さの違うものを並べる）。
//    前は「少しずつ直す」だけで、重みの合計がいつも1だった。似たエンジンが多いと、合計1では自信の足りない予想になり、互いに重なる分も引けない。
// 2段目より上：1つ下の段の予想を、どれだけ信じるかを結果から直す。直す速さそのものも、さらに上の段が選ぶ。
// 段はデータが増えるたびに自動で増える（上限なし）。どの段も「予想した後に結果を見て直す」順番だけを守る。
import {engines,useMask} from './engines.mjs';
import {solve} from './stat.mjs';

// メタループの変数（初期値）。どれも学習のループが別の値を試し、検証で良ければ採用する（engines.mjs の defaults.meta）。
export const grid=Object.freeze({
  // 6.21.0で、少しずつ直す学習者を61→3に減らした（速さ4・強さ3・分け方5 → 速さ2・強さ1・全体だけ）。まとめて学ぶ方があれば、多く並べるほど、上の段がどれを信じるか決めるのが遅れて悪くなる
  //  （記録450Rの後ろ半分の外れ具合：61のまま 2.840、3に減らして 2.830）。学習のループが、分け方を戻す案・速さを変える案も試し続ける
  eta:[.03,.1],                 // 少しずつ直す速さ
  sharp:[1],                    // 少しずつ直す学習者の確信の強さ
  stack:[1,10,100],             // まとめて学ぶ学習者の、初めの重み（均等）へ引き寄せる強さ（5つに増やしても、確かさはほぼ同じだった）
  scope:['全体'],               // 少しずつ直す学習者の分け方（全体・車立・グレード・種別・日目）。「区分」「票数」はオッズ・票数から決まるので使わない（5.14.0）
  mix:[.3,1,3],                 // 2段目より上の直す速さ
  share:.005,                   // 一度信じなくなったものにも少し戻す（負のスパイラル・固まり過ぎを防ぐ）
  floor:1e-4,                   // 1段目の重みの下限（どのエンジンも完全には捨てない）
  levelEvery:10                 // メタループの段を増やす間隔：段の数＝2＋log2(1＋確定レース数÷この値)（上限なし）
});
export const levelsFor=(n,every=10)=>2+Math.floor(Math.log2(1+n/every));
const E=engines.length;
export const MARKET_SCOPES=new Set(['区分','票数']);
// 分け方ごとの見出し。tags は予想の時点で分かる値だけ（区分・票数の区分・開催の何日目か）。
export const scopeKey=(scope,race,tags)=>scope==='全体'?'all':scope==='車立'?String(race.riders.length):scope==='グレード'?race.grade:scope==='種別'?race.div:
  scope==='票数'?tags.vote:scope==='日目'?tags.day:tags.type;

// まとめて学ぶ：組の確率 ∝ exp(Σ 重み×エンジンの対数の確率)。重みはベイズの逐次更新（正規分布の事前→結果ごとにラプラス近似で事後へ）で学ぶ。重みは合計1に縛らず、負にもなる
export class Stack{
  constructor(lam,ids,first=null){this.lam=lam;this.ids=ids;const k=ids.length;this.w=first?Float64Array.from(ids,e=>first[e]):new Float64Array(k).fill(1/k);this.P=Array.from({length:k},(_,i)=>{const r=new Float64Array(k);r[i]=lam;return r})}
  copy(){return Object.assign(Object.create(Stack.prototype),this,{w:this.w.slice(),P:this.P.map(r=>r.slice())})}
  probs(logs,w=this.w){const N=logs[0].length,z=new Float64Array(N);this.ids.forEach((e,a)=>{const x=logs[e],c=w[a];for(let i=0;i<N;i++)z[i]+=c*x[i]});
    let m=-Infinity,Z=0;for(let i=0;i<N;i++)if(z[i]>m)m=z[i];for(let i=0;i<N;i++){z[i]=Math.exp(z[i]-m);Z+=z[i]}for(let i=0;i<N;i++)z[i]/=Z;return z}
  update(logs,y,newton=1){
    const k=this.ids.length,N=logs[0].length,X=this.ids.map(e=>logs[e]),v=this.w.slice(),mu=new Float64Array(k),H=Array.from({length:k},()=>new Float64Array(k)),g=new Float64Array(k),C=X.map(()=>new Float64Array(N));
    for(let it=0;it<newton;it++){const p=this.probs(logs,v);
      for(let a=0;a<k;a++){const x=X[a];let s=0;for(let i=0;i<N;i++)s+=p[i]*x[i];mu[a]=s;const c=C[a];for(let i=0;i<N;i++)c[i]=p[i]*(x[i]-s)}
      for(let a=0;a<k;a++){const c=C[a];for(let b=0;b<=a;b++){const x=X[b];let s=0;for(let i=0;i<N;i++)s+=c[i]*x[i];H[a][b]=H[b][a]=s}
        let s=X[a][y]-mu[a];for(let b=0;b<k;b++)s-=this.P[a][b]*(v[b]-this.w[b]);g[a]=s}
      const st=solve(H.map((r,a)=>r.map((x,b)=>x+this.P[a][b])),g);for(let a=0;a<k;a++)v[a]+=st[a]}
    for(let a=0;a<k;a++){const P=this.P[a],h=H[a];for(let b=0;b<k;b++)P[b]+=h[b]}
    this.w=v;
  }
}
export class Meta{
  // use：予想に使うエンジン（engines と同じ並びの true/false。省くと初めの値＝5.17.1で使っていた27）
  constructor(conf={},use=useMask(null)){
    const g={...grid,...conf};
    this.g=g;this.n=0;this.learners=[];this.use=use;this.k=use.filter(Boolean).length;
    // first（6.45.0）：初めの重み（エンジンの番号→重み）。記録が少ないうちから、頼れるエンジンを中心に始める。無ければ均等
    this.first=g.first?Array.from(use,(u,i)=>u?+g.first[i+1]||0:0):null;if(this.first&&!(this.first.reduce((a,b)=>a+b,0)>0))this.first=null;
    for(const scope of g.scope.filter(s=>!MARKET_SCOPES.has(s)))for(const eta of g.eta)for(const sharp of g.sharp)this.learners.push({scope,eta,sharp,w:new Map(),loss:0});
    // 錨（いかり）：予想に使うエンジンを均等に混ぜ、直さない学習者。ほかが崩れても、ここへ戻れる（負のスパイラル対策）。
    this.learners.push({scope:'全体',eta:0,sharp:1,anchor:true,w:new Map(),loss:0});
    const ids=[...use.keys()].filter(e=>use[e]);for(const lam of g.stack)this.learners.push({scope:'全体',stack:new Stack(lam,ids,this.first?this.prior():null),loss:0});
    this.levels=[];this.loss={top:0,market:0};this.ensure();
  }
  copy(){const c=Object.create(Meta.prototype);
    return Object.assign(c,this,{learners:this.learners.map(l=>l.stack?{...l,stack:l.stack.copy()}:{...l,w:new Map([...l.w].map(([k,v])=>[k,v.slice()]))}),levels:this.levels.map(lv=>lv.map(m=>({...m,v:m.v.slice()}))),loss:{...this.loss}})}
  ensure(){
    const want=levelsFor(this.n,this.g.levelEvery??10);
    while(this.levels.length+1<want){
      // 初めは、学び方の2通りを半分ずつ信じる（2段目より上は均等）
      const S=this.learners.filter(l=>l.stack).length,F=this.learners.length-S,first=()=>Float64Array.from(this.learners,l=>S&&F?.5/(l.stack?S:F):1/(S+F)),n=this.levels.at(-1)?.length;
      this.levels.push(this.g.mix.map(rate=>({rate,v:n?new Float64Array(n).fill(1/n):first(),loss:0})));
    }
  }
  // 初めの重み：予想に使うエンジンに均等。使わないエンジンは0のまま
  prior(){if(this.first){const z=this.first.reduce((a,b)=>a+b,0);return Float64Array.from(this.first,x=>x/z)}return Float64Array.from(this.use,u=>u?1/this.k:0)}
  weights(l,key){if(!l.w.has(key))l.w.set(key,this.prior());return l.w.get(key)}
  predict(logs,race,tags){
    const N=logs[0].length,first=this.learners.map(l=>{
      if(l.stack)return l.stack.probs(logs);
      const w=this.weights(l,scopeKey(l.scope,race,tags)),s=new Float64Array(N);
      for(let e=0;e<E;e++){const we=w[e];if(!we)continue;const le=logs[e];for(let c=0;c<N;c++)s[c]+=we*le[c]}
      let m=-Infinity;for(let c=0;c<N;c++){s[c]*=l.sharp;if(s[c]>m)m=s[c]}
      let z=0;for(let c=0;c<N;c++){s[c]=Math.exp(s[c]-m);z+=s[c]}
      for(let c=0;c<N;c++)s[c]/=z;
      return s;
    });
    const outs=[first];
    for(const level of this.levels){
      const prev=outs.at(-1);
      outs.push(level.map(m=>{const q=new Float64Array(N);prev.forEach((p,j)=>{const v=m.v[j];if(v>0)for(let c=0;c<N;c++)q[c]+=v*p[c]});return q}));
    }
    const top=new Float64Array(N),last=outs.at(-1);
    for(const q of last)for(let c=0;c<N;c++)top[c]+=q[c]/last.length;
    return {q:top,outs,race,tags};
  }
  update(trace,logs,y,pmY){
    const {outs,race,tags}=trace,N=logs[0].length;
    this.learners.forEach((l,i)=>{
      const q=outs[0][i];l.loss-=Math.log(q[y]);
      if(l.anchor)return;if(l.stack){l.stack.update(logs,y);return}
      const w=this.weights(l,scopeKey(l.scope,race,tags));
      let total=0;
      for(let e=0;e<E;e++){if(!this.use[e])continue;
        let ex=0;const le=logs[e];for(let c=0;c<N;c++)ex+=q[c]*le[c];
        w[e]*=Math.exp(l.eta*(le[y]-ex));
      }
      for(let e=0;e<E;e++){w[e]=this.use[e]?Math.max(w[e],this.g.floor):0;total+=w[e]}
      for(let e=0;e<E;e++)w[e]/=total;
    });
    this.levels.forEach((level,k)=>{
      const prev=outs[k];
      level.forEach((m,j)=>{
        m.loss-=Math.log(outs[k+1][j][y]);
        let z=0;for(let i=0;i<m.v.length;i++){m.v[i]*=Math.max(prev[i][y],1e-12)**m.rate;z+=m.v[i]}
        for(let i=0;i<m.v.length;i++)m.v[i]=(1-this.g.share)*m.v[i]/z+this.g.share/m.v.length;
      });
    });
    let qy=0;const last=outs.at(-1);for(const q of last)qy+=q[y]/last.length;
    this.loss.top-=Math.log(qy);this.loss.market-=Math.log(pmY);
    this.n++;this.ensure();
  }
  // 最上段から下へたどって、1段目の各学習者がどれだけ最終の予想に効いているか。
  influence(){
    let infl=new Float64Array(this.levels.at(-1)?.length||this.learners.length).fill(1/(this.levels.at(-1)?.length||this.learners.length));
    for(let k=this.levels.length-1;k>=0;k--){
      const level=this.levels[k],down=new Float64Array(level[0].v.length);
      level.forEach((m,j)=>{for(let i=0;i<m.v.length;i++)down[i]+=infl[j]*m.v[i]});
      infl=down;
    }
    return infl;
  }
  // このレースで、各エンジンが実際にどれだけ使われるか（最終予想への効き方の合計）。
  engineWeights(race,tags){
    const infl=this.influence(),out=new Float64Array(E);
    // まとめて学ぶ学習者の重みは負にもなるので、プラスの重みの割合で数える
    this.learners.forEach((l,i)=>{
      if(l.stack){let z=0;for(const x of l.stack.w)z+=Math.max(0,x);if(z>0)l.stack.ids.forEach((e,a)=>{out[e]+=infl[i]*Math.max(0,l.stack.w[a])/z});return}
      const w=this.weights(l,scopeKey(l.scope,race,tags));for(let e=0;e<E;e++)out[e]+=infl[i]*w[e]});
    return out;
  }
  summary(){
    const infl=this.influence(),best=[...this.learners.keys()].sort((a,b)=>infl[b]-infl[a]).slice(0,5).map(i=>{const {w,stack,...l}=this.learners[i];return {...l,...(stack?{lam:stack.lam}:{}),influence:infl[i]}});
    return {races:this.n,levels:this.levels.length+1,learners:this.learners.length,
      perLevel:[{level:1,count:this.learners.length,loss:Math.min(...this.learners.map(l=>l.loss))},...this.levels.map((lv,k)=>({level:k+2,count:lv.length,loss:Math.min(...lv.map(m=>m.loss)),rates:lv.map(m=>m.rate)}))],
      loss:{...this.loss},best};
  }
}
