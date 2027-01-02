// 外れた原因・当たった原因を、次の予想に入れる（7.11.0、競輪）
//  利用者の指示「どうして外れたのか、どうして的中したのか、その原因をすべて的中につながるようにして予想に取り込む」「純粋に、予想の結果から学び、次からの予想の根拠に含ませる」（2027-01-02）
//  ・原因は、1人ずつの「見込みとのずれ」で数える。見込みより上の着なら「低く見すぎた」、下の着なら「高く見すぎた」。落車・失格・棄権は、力の見込みちがいではないので数えない
//  ・ずれを、選手ごと（と、場・位置・脚質などの種類ごと）に覚えておき、次にその選手が走るときの見込みを、上げ下げする。新しいレースほど重く見る
//  ・どれだけ強く直すかは、結果で決まる。「直さない」も候補に入れてあるので、当たりに近づかない間は、弱くしか使わない（miotoshi.mjs の Mio と同じ学び方）
//  ・本物の記録 約1,130レース（どのレースも、それより前の結果だけで学ぶ）：選手ごとのずれは、予想を良くする向き（ゆれの2.5倍の強さ。外れは1レースあたり0.001小さくなり、後ろ半分では0.002）。
//    場・位置・脚質などの11種類は、まだ効き目がはっきりしない。見張りを続け、効き始めたら自動で使う
//  ・選手の名前が鍵なので、スマホの中の学びだけに置く。公開するはじめの学び（tane）には入れない
import {Mio} from './miotoshi.mjs';
//  HAYASA：覚えたことが半分に薄まる日数　OBOE：覚え方の候補 [HAYASA の番号, 何回分たまったら半分まで信じるか]。結果で、いちばん当たりに近づいたものを使う（7.13.0で、信じる早さも候補にした）　KIKAN：同じ開催とみなす日数
export const HAYASA=[3,7,30,1e6],OBOE=[[0,4],[1,4],[2,4],[3,4],[1,2],[2,2],[2,8],[3,8]],KIKAN=3;
const mei=x=>x?.name?x.name+'|'+(x.term??''):null,hi=r=>Date.parse(r.date)/864e5,yaku=x=>(x.lineSize??1)<=1?'単騎':x.linePos===1?'先頭':x.linePos===2?'番手':'3番手から後ろ',naka=(R,x,p)=>(x.lineSize??1)>1?R.find(z=>z!==x&&z.line===x.line&&z.linePos===p):null;
// 見張る種類：[名前, 鍵（無ければ null）, 控えめさ, 大きさ]
export const GENIN_SHURUI=[['今の開催での着',(r,x)=>'k'+mei(x)+'|'+r.venue,1,1,KIKAN],['ラインの先頭の選手',(r,x)=>x.linePos===1?null:(z=>z&&'h'+mei(z))(naka(r.riders,x,1)),4,2],['すぐ後ろの番手の選手',(r,x)=>x.linePos!==1?null:(z=>z&&'h'+mei(z))(naka(r.riders,x,2)),4,2],
  ['その日のその場の、ラインの位置',(r,x)=>'v'+r.venue+r.date+yaku(x),6,3],['その場の、ラインの位置',(r,x)=>'b'+r.venue+yaku(x),30,6],['その日の、ラインの位置',(r,x)=>'d'+r.date+yaku(x),20,6],['レースの種類と、ラインの位置',(r,x)=>'g'+(r.grade||'')+(r.div||'')+yaku(x),30,6],
  ['その場の、脚質',(r,x)=>'s'+r.venue+(x.style||''),30,6],['その場の、選手の県',(r,x)=>'j'+r.venue+(x.pref||''),10,3],['その場の、車番',(r,x)=>'n'+r.venue+x.n,30,6],['級と記者の印',(r,x)=>'m'+(x.cls||'')+(x.mark??''),40,6]];
// 見込みとのずれ（1人ずつ）：着の位置（1着＝1、最下位＝0）と、3着までに入る見込みから出した位置の差。レースの中の平均を引く
export function zure(race,p3,finish){
  const R=race.riders,N=R.length,F=new Map((finish||[]).map(f=>[+f.n,/^\d+$/.test(String(f.rank))?+f.rank:null])),tada=[...F.values()].filter(x=>x!=null),all=F.size>=N-1;if(tada.length<3||N<4)return null;
  const out=new Map();for(const x of R){const n=+x.n,p=p3.get(n);if(p==null)continue;const k=F.get(n);if(k===null)continue;const pos=k!=null?1-(k-1)/(N-1):all?null:1-((N+tada.length+1)/2-1)/(N-1);if(pos!=null)out.set(n,pos-p*.75)}
  if(out.size<3)return null;const m=[...out.values()].reduce((a,b)=>a+b,0)/out.size;for(const [n,v] of out)out.set(n,1.6*(v-m));return out;
}
export const p3Of=(combos,q)=>{const M=new Map();let z=0;combos.forEach((c,i)=>{z+=q[i];for(const n of c)M.set(+n,(M.get(+n)||0)+q[i])});for(const [n,v] of M)M.set(n,v/z);return M};
export class Genin{
  constructor(){this.m=new Map();this.n=0;this.a=OBOE.map(()=>new Mio({dim:1,lams:[1,4,16],start:.5}));this.b=new Mio({dim:GENIN_SHURUI.length,lams:[16,64,256],start:.1});this.kazu={taka:0,hiku:0}}
  get ban(){const g=this.a.map(x=>x.gain),m=Math.max(...g);return g[1]===m?1:g.indexOf(m)}
  // 選手のこれまでのずれ（薄めながら足したもの）。i：覚え方の番号
  oboe(r,x,i=this.ban){const k=mei(x),e=k&&this.m.get('h'+k);if(!e)return 0;const [h,hikae]=OBOE[i],d=.5**(Math.max(0,hi(r)-e.d)/HAYASA[h]);return 2*e.s[h]*d/(e.c[h]*d+hikae)}
  // 組ごとの材料。1人も覚えていなければ null
  kumi(ctx){
    const r=ctx.race,R=r.riders,at=new Map(R.map((x,i)=>[+x.n,i])),A=OBOE.map((_,i)=>R.map(x=>this.oboe(r,x,i))),t=hi(r),Y=R.map(x=>Float64Array.from(GENIN_SHURUI,([,f,k,c,days])=>{if(!mei(x))return 0;const e=(g=>g==null?null:this.m.get(g))(f(r,x));if(!e||days&&t-e.d>days)return 0;const u=HAYASA.length-1;return c*e.s[u]/(e.c[u]+k)}));
    if(A.at(-1).every(v=>v===0)&&Y.every(a=>a.every(v=>v===0)))return null;
    const sum=f=>ctx.combos.map(c=>{let s=0;for(const n of c)s+=f(at.get(+n));return Float64Array.of(s)});
    return {A:A.map(L=>sum(i=>L[i])),B:ctx.combos.map(c=>{const f=new Float64Array(GENIN_SHURUI.length);for(const n of c){const y=Y[at.get(+n)];for(let j=0;j<f.length;j++)f[j]+=y[j]}return f})};
  }
  // 予想 q を、覚えた原因で直す
  look(ctx,q){const F=ctx.genin=this.kumi(ctx);if(!F)return q;const i=this.ban,q1=F.q1=this.a[i].mix(q,F.A[i]);return this.b.mix(q1,F.B)}
  // いま、その選手の見込みをどれだけ上げ下げしているか（対数。画面用）
  naoshi(r,x){const M=this.a[this.ban],v=this.oboe(r,x);return v*M.L.reduce((s,l,j)=>s+M.w[j+1]*l.mu[0],0)}
  // 結果で学ぶ。q：原因で直す前の予想、y：来た組の番号。答え：高く見すぎた人・低く見すぎた人
  learn(ctx,q,y,finish){
    const r=ctx.race,F=ctx.genin;if(F){this.a.forEach((M,i)=>M.learn(q,F.A[i],y));this.b.learn(F.q1,F.B,y)}
    const p3=p3Of(ctx.combos,q),Z=zure(r,p3,finish);if(!Z)return null;const t=hi(r),put=(k,v,only)=>{if(k==null)return;let e=this.m.get(k);if(!e||only&&t-e.d>only)this.m.set(k,e={s:HAYASA.map(()=>0),c:HAYASA.map(()=>0),d:t});const dt=Math.max(0,t-e.d);HAYASA.forEach((h,i)=>{const d=.5**(dt/h);e.s[i]=e.s[i]*d+v;e.c[i]=e.c[i]*d+1});e.d=Math.max(e.d,t)};
    const kimari=new Map((finish||[]).map(f=>[+f.n,+f.rank||null])),L=[];for(const x of r.riders){const v=Z.get(+x.n);if(v==null||!mei(x))continue;put('h'+mei(x),v);for(const [j,[,f,,,days]] of GENIN_SHURUI.entries())if(j!==1&&j!==2)put(f(r,x),v,days);L.push({n:+x.n,v:+v.toFixed(3),p:+p3.get(+x.n).toFixed(3),k:kimari.get(+x.n)??null})}
    if(!L.length)return null;this.n++;L.sort((a,b)=>b.v-a.v);// 画面に出すのは、はっきりしたものだけ：3着までに来ると見ていなかった人が来た／来ると見ていた人が4着より下
    const low=L.filter(x=>x.v>=.35&&x.p<.5&&x.k<=3).slice(0,2),high=L.filter(x=>x.v<=-.35&&x.p>=.4&&x.k>3).reverse().slice(0,2);this.kazu.hiku+=low.length;this.kazu.taka+=high.length;return {low,high};
  }
  // 画面用：覚えた選手の数、使う強さ、効いている種類
  summary(){const M=this.a[this.ban],B=this.b.summary(GENIN_SHURUI.map(x=>x[0]));return {n:this.n,hito:[...this.m.keys()].filter(k=>k[0]==='h').length,use:1-M.w[0],gain:M.gain,hayasa:HAYASA[OBOE[this.ban][0]],hikae:OBOE[this.ban][1],omosa:+M.L[1].mu[0].toFixed(3),hoka:{use:B.use,gain:B.gain,top:B.top},...this.kazu}}
  copy(){const m=new Map();for(const [k,e] of this.m)m.set(k,{s:[...e.s],c:[...e.c],d:e.d});return Object.assign(Object.create(Genin.prototype),{m,n:this.n,a:this.a.map(x=>x.copy()),b:this.b.copy(),kazu:{...this.kazu}})}
}
