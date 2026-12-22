// メタループ（段の数に上限なし）。
// 1段目：予想に使うエンジン（36のうち cfg.use）の重みを結果から直す学習者たち（直す速さ・確信の強さ・分け方〈全体／車立／グレード／種別／区分〉の組み合わせ）。
// 2段目より上：1つ下の段の予想を、どれだけ信じるかを結果から直す。直す速さそのものも、さらに上の段が選ぶ。
// 段はデータが増えるたびに自動で増える（上限なし）。どの段も「予想した後に結果を見て直す」順番だけを守る。
import {engines,useMask} from './engines.mjs';

// メタループの変数（初期値）。どれも学習のループが別の値を試し、検証で良ければ採用する（engines.mjs の defaults.meta）。
export const grid=Object.freeze({
  eta:[.01,.03,.1,.3],          // 1段目の直す速さ
  sharp:[.8,1,1.25],            // 1段目の確信の強さ
  scope:['全体','車立','グレード','種別','日目'],  // 5.14.0：「区分」「票数」はオッズ・票数から決まるので、予想の分け方には使わない
  mix:[.3,1,3],                 // 2段目より上の直す速さ
  share:.005,                   // 一度信じなくなったものにも少し戻す（負のスパイラル・固まり過ぎを防ぐ）
  floor:1e-4,                   // 1段目の重みの下限（どのエンジンも完全には捨てない）
  prior:.8,                     // （5.14.0から使わない）以前は初めの重みのうち市場に置く割合。いまは市場を使わないエンジンに均等
  levelEvery:10                 // メタループの段を増やす間隔：段の数＝2＋log2(1＋確定レース数÷この値)（上限なし）
});
export const levelsFor=(n,every=10)=>2+Math.floor(Math.log2(1+n/every));
const E=engines.length;
export const MARKET_SCOPES=new Set(['区分','票数']);
// 分け方ごとの見出し。tags は予想の時点で分かる値だけ（区分・票数の区分・開催の何日目か）。
export const scopeKey=(scope,race,tags)=>scope==='全体'?'all':scope==='車立'?String(race.riders.length):scope==='グレード'?race.grade:scope==='種別'?race.div:
  scope==='票数'?tags.vote:scope==='日目'?tags.day:tags.type;

export class Meta{
  // use：予想に使うエンジン（engines と同じ並びの true/false。省くと初めの値＝5.17.1で使っていた27）
  constructor(conf={},use=useMask(null)){
    const g={...grid,...conf};
    this.g=g;this.n=0;this.learners=[];this.use=use;this.k=use.filter(Boolean).length;
    for(const scope of g.scope.filter(s=>!MARKET_SCOPES.has(s)))for(const eta of g.eta)for(const sharp of g.sharp)this.learners.push({scope,eta,sharp,w:new Map(),loss:0});
    // 錨（いかり）：予想に使うエンジンを均等に混ぜ、直さない学習者。ほかが崩れても、ここへ戻れる（負のスパイラル対策）。
    this.learners.push({scope:'全体',eta:0,sharp:1,anchor:true,w:new Map(),loss:0});
    this.levels=[];this.loss={top:0,market:0};this.ensure();
  }
  copy(){const c=Object.create(Meta.prototype);
    return Object.assign(c,this,{learners:this.learners.map(l=>({...l,w:new Map([...l.w].map(([k,v])=>[k,v.slice()]))})),levels:this.levels.map(lv=>lv.map(m=>({...m,v:m.v.slice()}))),loss:{...this.loss}})}
  ensure(){
    const want=levelsFor(this.n,this.g.levelEvery??10);
    while(this.levels.length+1<want){
      const inputs=this.levels.length?this.levels.at(-1).length:this.learners.length;
      this.levels.push(this.g.mix.map(rate=>({rate,v:new Float64Array(inputs).fill(1/inputs),loss:0})));
    }
  }
  // 初めの重み：予想に使うエンジンに均等。使わないエンジンは0のまま
  prior(){return Float64Array.from(this.use,u=>u?1/this.k:0)}
  weights(l,key){if(!l.w.has(key))l.w.set(key,this.prior());return l.w.get(key)}
  predict(logs,race,tags){
    const N=logs[0].length,first=this.learners.map(l=>{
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
      const q=outs[0][i],w=this.weights(l,scopeKey(l.scope,race,tags));l.loss-=Math.log(q[y]);
      if(l.anchor)return;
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
    this.learners.forEach((l,i)=>{const w=this.weights(l,scopeKey(l.scope,race,tags));for(let e=0;e<E;e++)out[e]+=infl[i]*w[e]});
    return out;
  }
  summary(){
    const infl=this.influence(),best=[...this.learners.keys()].sort((a,b)=>infl[b]-infl[a]).slice(0,5).map(i=>({...this.learners[i],w:undefined,influence:infl[i]}));
    return {races:this.n,levels:this.levels.length+1,learners:this.learners.length,
      perLevel:[{level:1,count:this.learners.length,loss:Math.min(...this.learners.map(l=>l.loss))},...this.levels.map((lv,k)=>({level:k+2,count:lv.length,loss:Math.min(...lv.map(m=>m.loss)),rates:lv.map(m=>m.rate)}))],
      loss:{...this.loss},best};
  }
}
