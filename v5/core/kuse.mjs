// くせ探し（6.62.0）：予想と結果のずれが、どの材料と同じ向きに動いているかを、材料どうしの掛け合わせまでふくめて、一度に調べる。
//  前は、学習のループが試すのは、人が書いておいた約200通りの案だけだった。ここでは、素材（1人ごとの値、50〜70個）の掛け合わせ1,000〜2,000通りを一度に調べ、
//  残っているくせだけを「材料に足す案」にする。足したら、その新しい形でまた探すので、終わりはない（利用者の指示「変数化とメタループの無制限化」）。
//  ・調べ方（得点の検定）：1着・2着・3着を選ぶ段ごとに、「来た人の値」と「予想の確率で平均した値」の差を足していく。残っているくせが無ければ、差は0のまわりでゆれるだけ
//  ・いまの材料の重みは、全部のレースに合わせ直してから調べ、いまの材料で説明できる分は差し引く。
//    （学びの途中のずれを、新しいくせと見まちがえないため。競輪の本物の750レースで、合わせ直さずに調べると、見かけだけのくせが何十個も出た）
//  ・選び方：レースを日付で前半と後半に分け、両方で同じ向き・どちらもばらつきの HALF 倍以上・合わせて TOTAL 倍以上のものだけ。
//    根拠1（競艇の本物の5,446レース）：前半だけで選ぶと、後半では効かないものが混ざった（z 1.4）。両方で選んだものは、選びに使っていないレースでも外れ具合が 0.0041 減った（z 3.6）
//    根拠2：予想どおりに着順を作り直した「くせの無い記録」で同じことをすると、1つでも見つかるのは20回に1回くらい（test/kuse.test.mjs）。だから、何通り見たかの割り引きは、ここで済んでいる
//  ・見つけたものは、すぐには使わない。過去の全レースで36エンジン全部を動かして確かめ、良ければ使い始める（loop.mjs の kuseRound）
import {solve} from './stat.mjs';
export const HALF=2.5,TOTAL=4,KEEP=6,SHARE=.25; // SHARE：いまの材料で説明できない分が、これより少ない掛け合わせは見ない（いまの材料とほとんど同じもの）
export const nameOf=([a,b])=>b==null?a:a+'×'+b;
// 材料に足した掛け合わせ（cfg.stat.kake＝[[名前,名前か null],…]）の列。names：素材の名前、Q：1人ごとの素材の値。知らない名前（ほかの版のもの）は0
export function withKake(X,kake,names,Q){
  const at=n=>names.indexOf(n),ix=kake.map(([a,b])=>[at(a),b==null?-2:at(b)]);
  return X.map((x,i)=>{const v=new Float64Array(x.length+ix.length);v.set(x);ix.forEach(([a,b],k)=>{v[x.length+k]=a<0||b===-1?0:b===-2?Q[i][a]:Q[i][a]*Q[i][b]});return v});
}
// 学んだ数値（m.mu と m.P）を、新しい形 f（初めの値）の列に写す：もとからある項目 k0 個と、足した掛け合わせ K0 → 項目 k1 個と、掛け合わせ K1。写す元の無い列は、初めの値のまま
export function narabe(m,k0,K0,f,k1,K1){
  const at=[...Array(k0).keys(),...K0.map(p=>{const i=K1.findIndex(q=>nameOf(q)===nameOf(p));return i<0?-1:k1+i})];
  at.forEach((a,i)=>{if(a<0)return;f.mu[a]=m.mu[i];at.forEach((b,j)=>{if(b>=0)f.P[a][b]=m.P[i][j]})});return f;
}
// 来た順番 O に沿って、段ごとに「選ばれる見込み」を出す。s：強さ、G：段ごとの効き、sage：2段目からの差し引き、ways：ゆれ（[ずらす量の並び, 割合]…。来た順番から見た割合で混ぜる）、dead：はじめから選ばれない人（欠車）
export function danOf(s,{O,G,sage=null,ways=null,dead=null}){
  const n=s.length,W=(ways||[[null,1]]).map(([d,p])=>{let l=Math.log(p);const out=new Uint8Array(n),P=[];if(dead)for(const i of dead)out[i]=1;for(let t=0;t<O.length;t++){const v=new Float64Array(n);let m=-Infinity,z=0;for(let i=0;i<n;i++)if(!out[i]){v[i]=G[t]*(s[i]+(d?d[i]:0))-(t&&sage?sage[i]:0);if(v[i]>m)m=v[i]}for(let i=0;i<n;i++)if(!out[i])z+=v[i]=Math.exp(v[i]-m);for(let i=0;i<n;i++)v[i]=out[i]?0:v[i]/z;l+=Math.log(v[O[t]]);out[O[t]]=1;P.push(v)}return {l,P}}),m=Math.max(...W.map(w=>w.l)),k=W.map(w=>Math.exp(w.l-m)),K=k.reduce((a,b)=>a+b,0);
  return O.map((y,t)=>({y,g:G[t],p:W.reduce((a,w,j)=>{for(let i=0;i<n;i++)a[i]+=k[j]/K*w.P[t][i];return a},new Float64Array(n))}));
}
export class Kuse{
  // names：素材の名前。base：はじめの何個が、もう材料に入っているか（1つだけの形では候補にしない）。off：外してある材料。skip：もう足してある組
  //  late（6.64.0）：この番目からの素材は、途中からため始めたもの（競艇の直前情報など）。日付の前半には1つも無いので、前半・後半は「それがあるレース」だけを日付で2つに分けて見る（そうしないと、何か月も調べられない）
  constructor(names,{base=0,off=[],skip=[],late=Infinity}={}){
    const M=names.length+1,A=[],B=[];for(let a=0;a<M;a++)for(let b=a;b<M;b++){A.push(a);B.push(b)}
    Object.assign(this,{names,M,A,B,N:A.length,late,base,off:new Set(off),skip:new Set(skip.map(nameOf)),L:[],n:[0,0]})}
  // 1レース分を覚える。k：模型の kata() の答え（X：材料の表、O：来た順番、G・sage・ways・dead：danOf のとおり）、Q：1人ごとの素材の値、h：前半0・後半1、day：途中からの素材があるレースなら、その日付
  add(k,Q,h,day=null){const n=Q.length,d=k.X[0].length,M=this.M,X=new Float32Array(n*d),q=new Float32Array(n*M);k.X.forEach((r,i)=>X.set(r,i*d));Q.forEach((r,i)=>{q[i*M]=1;q.set(r,i*M+1)});this.L.push({...k,n,d,X,q,h,day});this.n[h]++}
  // いまの材料の重みを、全部のレースに合わせる → 残りのずれを、全部の掛け合わせで調べる → 見込みのあるものだけ、いまの材料で説明できる分を引いて、もう一度見る
  //  first：模型の初めの値（mu：重み、P：どれだけ信じるか）。途中で何度も手を止める（yield）ので、計算の間も画面は待たされない
  *steps(first,every=100){
    // 4つの組に分けて数え（日付の前半・後半 × 途中からの素材の前半・後半）、あとで、その掛け合わせに合う分け方で足し直す
    {const days=this.L.map(r=>r.day).filter(Boolean).sort(),mid=days[days.length>>1];for(const r of this.L)if(r.day&&r.day>=mid)r.h+=2}
    const {L,M,N}=this,half=k=>this.A[k]>this.late||this.B[k]>this.late?[[0,1],[2,3]]:[[0,2],[1,3]],D=first.mu.length,on=[...Array(D).keys()].filter(j=>first.P[j]<1e8),d=on.length,w=Float64Array.from(first.mu),force=r=>{const s=new Float64Array(r.n);for(let i=0;i<r.n;i++){let v=0;for(let j=0,o=i*D;j<D;j++)v+=w[j]*r.X[o+j];s[i]=v}return s};
    // 1段ぶんの、いまの材料の差（E：平均、gb：差の合計、H：ばらつき）
    const E=new Float64Array(d),x=new Float64Array(d);let gb,H;const baseOf=(r,{y,g,p},gb,H)=>{E.fill(0);for(let i=0;i<r.n;i++)if(p[i]>0)for(let j=0;j<d;j++)E[j]+=p[i]*r.X[i*D+on[j]];for(let j=0;j<d;j++)gb[j]+=g*(r.X[y*D+on[j]]-E[j]);for(let i=0;i<r.n;i++){const q=g*g*p[i];if(!(q>0))continue;for(let j=0;j<d;j++)x[j]=r.X[i*D+on[j]]-E[j];for(let a=0;a<d;a++){const u=q*x[a];if(u!==0)for(let b=0,h=H[a];b<=a;b++)h[b]+=u*x[b]}}};
    const zero=()=>Array.from({length:d},()=>new Float64Array(d)),full=H=>{for(let a=0;a<d;a++)for(let b=0;b<a;b++)H[b][a]=H[a][b];return H};let c=0;
    for(let it=0;it<8;it++){gb=new Float64Array(d);H=zero();for(const r of L){for(const t of danOf(force(r),r))baseOf(r,t,gb,H);if(++c%every===0)yield}
      for(let j=0;j<d;j++){gb[j]-=first.P[on[j]]*(w[on[j]]-first.mu[on[j]]);H[j][j]+=first.P[on[j]]}const s=solve(H,gb);let big=0;for(let j=0;j<d;j++){const v=Math.max(-1,Math.min(1,s[j]));w[on[j]]+=v;big=Math.max(big,Math.abs(v))}if(big<1e-3)break}
    // 残りのずれを、全部の掛け合わせで調べる（U：差の合計、V：そのばらつき。前半と後半に分ける）
    const U=[0,1,2,3].map(()=>new Float64Array(N)),V=[0,1,2,3].map(()=>new Float64Array(N)),m1=new Float64Array(N),m2=new Float64Array(N),Gb=[0,1,2,3].map(()=>new Float64Array(d)),Hb=[zero(),zero(),zero(),zero()];
    for(const r of L){const u=U[r.h],v=V[r.h];r.dan=danOf(force(r),r);
      for(const t of r.dan){baseOf(r,t,Gb[r.h],Hb[r.h]);m1.fill(0);m2.fill(0);const {y,g,p}=t;
        for(let i=0;i<r.n;i++){const w=p[i],o=i*M;if(!(w>0))continue;for(let a=0,c=0;a<M;a++){const ra=r.q[o+a];if(ra===0){c+=M-a;continue}const wa=w*ra;for(let b=a;b<M;b++,c++){const rb=r.q[o+b],z=wa*rb;m1[c]+=z;m2[c]+=z*ra*rb}}}
        for(let a=0,c=0,o=y*M;a<M;a++){const ra=r.q[o+a];for(let b=a;b<M;b++,c++){u[c]+=g*(ra*r.q[o+b]-m1[c]);v[c]+=g*g*(m2[c]-m1[c]*m1[c])}}}
      if(++c%every===0)yield}
    // 見込みのあるもの：差が、ばらつきの TOTAL×√SHARE 倍より小さければ、いまの材料の分を引いても TOTAL には届かない
    const rows=[],seen=new Set();let tried=0;
    for(let c=0;c<N;c++){const a=this.A[c]-1,b=this.B[c]-1;if(b<0||half(c).some(([i,j])=>!(V[i][c]+V[j][c]>3)))continue;const one=a<0,u=U[0][c]+U[2][c]+(U[1][c]+U[3][c]),v=V[0][c]+V[2][c]+(V[1][c]+V[3][c]),key=v.toPrecision(7)+'|'+u.toFixed(4);if(one&&b<this.base&&!this.off.has(b)){seen.add(key);continue}tried++;if(Math.abs(u)/Math.sqrt(v)>=TOTAL*Math.sqrt(SHARE)*.95)rows.push({c,a:a+1,b:b+1,one,key,C:[0,1,2,3].map(()=>new Float64Array(d))})}
    const X1=new Float64Array(d);
    for(const r of L){for(const {g,p} of r.dan){
        for(const k of rows){let m=0;const C=k.C[r.h];for(let i=0;i<r.n;i++)if(p[i]>0)m+=p[i]*r.q[i*M+k.a]*r.q[i*M+k.b];X1.fill(0);for(let i=0;i<r.n;i++)if(p[i]>0){const u=p[i]*(r.q[i*M+k.a]*r.q[i*M+k.b]-m);if(u!==0)for(let j=0,o=i*D;j<d;j++)X1[j]+=u*r.X[o+on[j]]}for(let j=0;j<d;j++)C[j]+=g*g*X1[j]}}
      delete r.dan;if(++c%every===0)yield}
    // 2つの組を足す（日付の分け方と、途中からの素材の分け方の、それぞれで）
    const tasu=(x,y)=>x.map((r,a)=>r.map((v,b)=>v+y[a][b])),two=(x,y)=>x.map((v,j)=>v+y[j]);Hb.forEach(full);const W=[[[0,2],[1,3]],...(this.late<this.M?[[[0,1],[2,3]]]:[])].map(p=>p.map(([i,j])=>({G:two(Gb[i],Gb[j]),H:tasu(Hb[i],Hb[j])}))),Ha=W[0][0].H.map((r,a)=>r.map((v,b)=>v+W[0][1].H[a][b]+(a===b?first.P[on[a]]:0))),out=[];
    for(const k of rows){const hv=half(k.c),w=W[hv[0][1]===1?1:0],C=hv.map(([i,j])=>two(k.C[i],k.C[j])),A=solve(Ha,two(C[0],C[1])),e=[0,1].map(h=>{const [i,j]=hv[h];let u=U[i][k.c]+U[j][k.c],v=V[i][k.c]+V[j][k.c];for(let a=0;a<d;a++){u-=A[a]*w[h].G[a];let s=-2*C[h][a];const r=w[h].H[a];for(let b=0;b<d;b++)s+=r[b]*A[b];v+=A[a]*s}return {u,v}}),v0=V[0][k.c]+V[2][k.c]+(V[1][k.c]+V[3][k.c]),v=e[0].v+e[1].v,u=e[0].u+e[1].u;
      if(!(v>SHARE*v0)||e.some(x=>!(x.v>1.5)))continue;const z=u/Math.sqrt(v),h=e.map(x=>x.u/Math.sqrt(x.v));if(Math.abs(z)<TOTAL||h.some(x=>Math.sign(x)!==Math.sign(z)||Math.abs(x)<HALF))continue;
      const pair=k.one?[this.names[k.b-1],null]:[this.names[k.a-1],this.names[k.b-1]];if(this.skip.has(nameOf(pair)))continue;out.push({pair,one:k.one,z:+z.toFixed(2),h:h.map(x=>+x.toFixed(2)),w:+(u/v).toFixed(3),key:k.key})}
    // 0か1の素材は、同じものを2回掛けても同じ値になる。中身が同じ候補は1つにする（名前の短い方を残す。もう材料に入っているものと同じなら、外す）
    out.sort((x,y)=>Math.abs(y.z)-Math.abs(x.z)||Number(y.one)-Number(x.one));
    this.L=[];return {n:this.n[0]+this.n[1],tried,all:out.filter(x=>!seen.has(x.key)&&seen.add(x.key)).map(({pair,z,h,w})=>({pair,z,h,w}))};
  }
}
