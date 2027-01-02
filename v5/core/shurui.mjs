// レースの種類ごとの、読みの直し（7.12.0、競輪）：利用者の指示「だれが来るか、の読みに集中」（2027-01-02）
//  ・見つけた読み違い：ガールズのレースは、男子と同じ重みで読んでいた。本当は、ラインが無いので、競走得点の高い人が、もっとはっきり来る
//    本物の記録 1,092レース（オッズは使わず、着順だけで測った）：ガールズ87レースで、得点の使い方が足りない（ゆれの3.7倍の強さ。前半も後半も同じ向き）。直すと、1レースあたりの外れは0.07小さくなる
//  ・直すのは2つだけ：①得点の重み ②読みの強さ（本命寄りにするか、平らにするか）。種類ごとに、別々に学ぶ
//  ・どれだけ直すかは、結果で決まる。「直さない」も候補に入れてあるので、効かない種類（いまのところ、S級・A級）では、ほとんど何もしない（miotoshi.mjs の Mio と同じ学び方）
//  ・種目（予選・準決勝・一般など）は、出走表のページの見出しから読む（同じページなので、取りに行く回数は増えない）。7.12.0から読み始めたので、効き目は、これからの結果で決まる
import {Mio} from './miotoshi.mjs';
export const NAOSU=['得点の重み','読みの強さ'],HONMEI=['いちばん来そうな人が来ない組','その人の見込みが高いときの、来ない組'];
const SHUMOKU=[['特一般',/特一般/],['一般',/一般/],['準決勝',/準決/],['決勝',/決勝/],['特選',/特選|優秀|ドリーム/],['選抜',/選抜/],['予選',/予選|予/]];
export const shumokuOf=s=>s?SHUMOKU.find(([,re])=>re.test(s))?.[0]||'ほか':null;
// そのレースの種類：クラス（ガールズ・S級・A級1・2班・A級3班）と、種目
export function shuruiOf(race){
  const R=race.riders,c=k=>R.filter(x=>String(x.cls||'').startsWith(k)).length,girl=/ガール/.test(race.div||'')||c('L')>R.length/2,k=girl?'ガールズ':c('S')>=R.length/2?'S級':c('A3')>=R.length/2?'A級3班':c('A')?'A級1・2班':null,s=shumokuOf(race.shumoku);
  return [k,s&&!girl?'種目 '+s:null].filter(Boolean);
}
const START=.3,LAMS=[3,10,30];
export class Shurui{
  constructor(){this.m=new Map();this.n=0;this.h=new Mio({dim:HONMEI.length,lams:LAMS,start:START})}
  // 本命の見すぎ（7.12.0）：いちばん来そうな人の「3着までに入る見込み」は、高いほど言いすぎていた（90％と見て、本当は85％）。その人が来ない組の見込みを、どれだけ足すかを学ぶ
  honmei(ctx,q){const p=new Map();let z=0;ctx.combos.forEach((c,i)=>{z+=q[i];for(const n of c)p.set(n,(p.get(n)||0)+q[i])});let j=null,m=-1;for(const [n,v] of p)if(v>m){m=v;j=n}const u=Math.max(-1,Math.min(1,(m/z-.8)*5));return ctx.combos.map(c=>{const o=c.includes(j)?0:1;return Float64Array.of(o,o*u)})}
  // 組ごとの材料：3人の得点の和（レースの中の差）と、いまの見込みの対数（レースの中の差）
  kumi(ctx,q){
    const R=ctx.race.riders,v=R.map(x=>x.score==null?NaN:+x.score),F=v.filter(Number.isFinite),m=F.reduce((a,b)=>a+b,0)/(F.length||1),sd=Math.sqrt(F.reduce((a,b)=>a+(b-m)**2,0)/(F.length||1)),z=new Map(R.map((x,i)=>[+x.n,Number.isFinite(v[i])&&sd>1e-9?Math.max(-3,Math.min(3,(v[i]-m)/sd)):0])),l=Array.from(q,x=>Math.log(Math.max(x,1e-7))),a=l.reduce((x,y)=>x+y,0)/l.length;
    return ctx.combos.map((c,i)=>Float64Array.of(c.reduce((s,n)=>s+(z.get(+n)||0),0),l[i]-a));
  }
  of(k){let x=this.m.get(k);if(!x)this.m.set(k,x=new Mio({dim:NAOSU.length,lams:LAMS,start:START}));return x}
  // 予想 q を、種類ごとの直しで直す（クラス → 種目の順に）
  look(ctx,q){const L=ctx.shurui=[];{const F=this.honmei(ctx,q);L.push({F,q});if(this.h.n)q=this.h.mix(q,F)}for(const k of shuruiOf(ctx.race)){const F=this.kumi(ctx,q);L.push({k,F,q});const M=this.m.get(k);if(M?.n)q=M.mix(q,F)}return q}
  learn(ctx,y){if(!ctx.shurui||y<0)return;for(const {k,F,q} of ctx.shurui)(k?this.of(k):this.h).learn(q,F,y);this.n++}
  // 画面用：種類ごとの、学んだ数・使う強さ・効き目・重み
  summary(){return [...this.m].map(([name,M])=>{const s=M.summary(NAOSU),x=M.L[1];return {name,n:M.n,use:s.use,gain:M.gain,omosa:Array.from(x.mu,v=>+v.toFixed(3)),z:Array.from(x.mu,(v,j)=>+(v*Math.sqrt(x.P[j][j])).toFixed(2))}}).sort((a,b)=>b.gain-a.gain)}
  copy(){const c=new Shurui();c.n=this.n;c.h=this.h.copy();for(const [k,M] of this.m)c.m.set(k,M.copy());return c}
}
