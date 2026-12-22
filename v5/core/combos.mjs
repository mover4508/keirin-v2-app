// 3連複の全組（全数）と、選手ごとの強さ → 組の確率への変換。
export function combosOf(nums){
  const n=[...nums].sort((a,b)=>a-b),out=[];
  for(let i=0;i<n.length;i++)for(let j=i+1;j<n.length;j++)for(let k=j+1;k<n.length;k++)out.push([n[i],n[j],n[k]]);
  return out;
}
export const keyOf=c=>c.join('-');
// 同じ車番の並びなら、組の一覧は同じものを使い回す（6.18.0。レースごとに作ると、記録が増えたときの置き場所を取るため）
const SETS=new Map();
export function comboSet(nums){const id=nums.join(',');let s=SETS.get(id);if(!s){const combos=combosOf(nums);SETS.set(id,s={combos,keys:combos.map(keyOf)})}return s}
export function normalize(a){
  let s=0;for(const x of a)s+=x;
  const out=new Float64Array(a.length);
  if(!(s>0)||!Number.isFinite(s)){out.fill(1/a.length);return out}
  for(let i=0;i<a.length;i++)out[i]=a[i]/s;
  return out;
}
// 0 にならないよう全組へ少しだけ配る（対数をとるため）。
export function floor(a,eps=0.01){
  const p=normalize(a),N=p.length,out=new Float64Array(N);
  for(let i=0;i<N;i++)out[i]=(1-eps)*p[i]+eps/N;
  return out;
}
// 着順の確率モデル（強さ s の選手が、残りの中から順に選ばれる）で、上位3車の組になる確率。
export function trioFromStrength(strength,combos){
  let S=0;for(const v of strength.values())S+=v;
  const out=new Float64Array(combos.length);
  combos.forEach(([a,b,c],i)=>{
    const s=[strength.get(a),strength.get(b),strength.get(c)];
    let p=0;
    for(const [x,y,z] of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
      const d1=S,d2=S-s[x],d3=S-s[x]-s[y];
      if(d2<=0||d3<=0)continue;
      p+=s[x]/d1*s[y]/d2*s[z]/d3;
    }
    out[i]=p;
  });
  return normalize(out);
}
// 3着以内に入る見込み t の積（選手ごとが独立とみなした組の確率）。
export function trioFromTop3(t,combos){
  return normalize(combos.map(([a,b,c])=>Math.max(1e-6,t.get(a))*Math.max(1e-6,t.get(b))*Math.max(1e-6,t.get(c))));
}
// レース内で標準化した値（不明は 0＝中立）。
export function zscores(riders,f){
  const vals=riders.map(f),ok=vals.filter(v=>v!=null&&Number.isFinite(v));
  const m=ok.length?ok.reduce((a,b)=>a+b,0)/ok.length:0;
  const sd=ok.length>1?Math.sqrt(ok.reduce((a,b)=>a+(b-m)**2,0)/ok.length):0;
  return new Map(riders.map((r,i)=>[r.n,vals[i]==null||!Number.isFinite(vals[i])||!(sd>0)?0:(vals[i]-m)/sd]));
}
export function entropyRatio(p){
  let h=0;for(const x of p)if(x>0)h-=x*Math.log(x);
  return h/Math.log(p.length);
}
