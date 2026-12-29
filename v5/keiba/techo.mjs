// 中央競馬の手帳（6.55.0）：馬の番号ごとに直近の走り、騎手・調教師（元に戻せない印）ごとに3着までに入った割合を持つ。名前は持たない。
//  ・使うのは、いつも「その日より前」の成績だけ（add する前に見る）
//  ・出馬表に前4走が書いてある日は、そちらを使う。手帳は、過去のレースで学ぶとき（出馬表がもう無いとき）の代わり
export const KEEP=4;
const DAY=864e5,cap=(v,a,b)=>Math.max(a,Math.min(b,v));
// 距離ごとの、ふつうの時計（秒）。良し悪しではなく、ちがう距離どうしをそろえるための目盛り
const STD={芝:[[1000,57.5],[1200,69.3],[1400,82],[1600,94.6],[1800,108],[2000,120.8],[2200,133.8],[2400,146.8],[2600,160],[3000,186],[3600,227]],ダ:[[1000,59.8],[1150,69.5],[1200,72.2],[1300,79],[1400,85],[1600,97.8],[1700,105.5],[1800,113.5],[2000,126.8],[2100,132.8],[2400,153.5],[2500,160]]};
export function stdOf(s,m){const L=STD[s];if(!L||!m)return null;let i=0;while(i<L.length-2&&L[i+1][0]<m)i++;const [a,b]=[L[i],L[i+1]];return a[1]+(b[1]-a[1])*(m-a[0])/(b[0]-a[0])}
const std3=(s,m)=>s==='芝'?34.6+.5*(m-1600)/1000:s==='ダ'?37.2+.9*(m-1400)/1000:null;
// 着順の点：1着＝1、まん中＝0、最下位＝−1。中止・失格は最下位と同じ
export const mark=(r,f)=>f>1?(r?1-2*(Math.min(r,f)-1)/(f-1):-1):0;
// 馬場の速さ（6.65.0）：同じ距離・同じクラスでも、日と競馬場で、勝ち時計が大きくちがう（10〜12月の本物の588レースで、1000mあたり、福島の芝は1.3〜1.7秒おそく、12/20の中山の芝は2.2秒おそかった）。
//  その日・その場・芝ダートごとに、勝ち時計が「ふつうの時計＋クラスの差」より何秒速かったか（1000mあたり）を手帳に残し、過去の時計をくらべるときに差し引く
const CLASS_T={芝:[-.56,-.16,.23,.42,.45,.7,.7,.75],ダ:[-.41,.52,.92,1.34,1.38,1.6,1.7,1.8]};
export const babaOf=L=>{const v=L.filter(r=>!r.void&&(r.surf==='芝'||r.surf==='ダ')&&r.dist).map(r=>{const W=(r.boats||[]).find(b=>b.rank===1)?.time;return W?1000*(stdOf(r.surf,r.dist)-W)/r.dist-(CLASS_T[r.surf][r.lvl??1]??0):null}).filter(x=>x!=null&&Math.abs(x)<6).sort((a,b)=>a-b),u=v.length>=5?v.slice(1,-1):v;return v.length>=3?+(u.reduce((a,b)=>a+b,0)/u.length*v.length/(v.length+1.5)).toFixed(2):null};
// 競馬場の東西（6.65.0）：調教師がどちらの競馬場へ多く出しているかで、栗東（西）か美浦（東）かを見分ける。北海道は、どちらでもない
const NISHI=new Set(['中京','京都','阪神','小倉']),HIGASHI=new Set(['東京','中山','福島','新潟']),gawa=v=>NISHI.has(v)?1:HIGASHI.has(v)?0:null;
export class KeibaTecho{
  constructor(){this.who=new Map();this.jk=new Map();this.tk=new Map();this.ba=new Map();this.tv=new Map();this.sr=new Map();this.days=[]}
  // その日の、その場の馬場の速さ。分からなければ0。nishi：西の調教師か（1・0・分からなければ null）
  baba(d,v,s){return this.ba.get(d+'|'+v+'|'+s)||0}
  nishi(tk){const e=tk&&this.tv.get(tk);return !e||e[1]<4||Math.abs(e[0]/e[1]-.5)<.1?null:e[0]/e[1]>.5?1:0}
  runs(id){return this.who.get(id)||[]}
  rate(M,k){const e=k&&M.get(k);return e?(e[0]-e[1])/(e[2]+12):null} // 実際に3着までに入った数と、ふつうなら入る数の差（件数が少ないうちは0に近い）
  // 1日分の成績を足す。日付の順に。同じ日は2回足さない
  //  C：その日の出馬表。父の印が書いてあれば、父ごと（芝・ダート別）の、3着までに入った割合もためる（6.65.0）
  add(K,C=null){
    if(this.days.includes(K.day)||this.days.length&&K.day<this.days.at(-1))return false;
    for(const p of K.places)for(const s of ['芝','ダ']){const v=babaOf(p.races.filter(r=>r.surf===s));if(v!=null)this.ba.set(K.day+'|'+p.venue+'|'+s,v)}
    for(const p of K.places)for(const r of p.races){const L=(r.boats||[]).filter(b=>!/取消|除外/.test(b.note||'')),f=L.length;if(f<2||r.void)continue;const W=L.find(b=>b.rank===1)?.time,W2=Math.min(...L.filter(b=>b.rank>1&&b.time).map(b=>b.time));
      const card=new Map((C?.places?.find(q=>q.code===p.code)?.races.find(q=>q.no===r.no)?.riders||[]).map(x=>[x.n,x]));
      for(const b of L){const top=b.rank&&b.rank<=3?1:0,chichi=card.get(b.n)?.sr;if(chichi){const k=chichi+'|'+r.surf,e=this.sr.get(k)||[0,0,0];e[0]+=top;e[1]+=Math.min(1,3/f);e[2]++;this.sr.set(k,e)}for(const [M,k] of [[this.jk,b.jk],[this.tk,b.tk]])if(k){const e=M.get(k)||[0,0,0];e[0]+=top;e[1]+=Math.min(1,3/f);e[2]++;M.set(k,e)}
        if(b.tk&&gawa(p.venue)!=null){const e=this.tv.get(b.tk)||[0,0];e[0]+=gawa(p.venue);e[1]++;this.tv.set(b.tk,e)}
        const key=b.h||b.id;if(key)this.who.set(key,[{d:K.day,v:p.venue,s:r.surf,m:r.dist,f,r:b.rank,x:!b.time||!W?null:b.rank===1?(Number.isFinite(W2)?+(W-W2).toFixed(1):0):+(b.time-W).toFixed(1),t:b.time,g:r.going,a:b.a,c:b.c?.length?[b.c[0],b.c.at(-1)]:null,w:b.bw,k:b.kg,j:b.jk,l:r.lvl},...this.runs(key)].slice(0,KEEP))}}
    this.days.push(K.day);if(this.days.length>400)this.days.splice(0,this.days.length-400);if(this.ba.size>2600){const lim=this.days[0];for(const k of this.ba.keys())if(k.slice(0,10)<lim)this.ba.delete(k)}return true;
  }
  toJSON(){return {format:'keiba-techo',days:this.days,who:[...this.who],jk:[...this.jk],tk:[...this.tk],ba:[...this.ba],tv:[...this.tv],sr:[...this.sr]}}
  static from(j){const t=new KeibaTecho();if(j?.format!=='keiba-techo')throw Error('手帳の形ではありません');t.days=j.days;t.who=new Map(j.who);t.jk=new Map(j.jk);t.tk=new Map(j.tk);t.ba=new Map(j.ba||[]);t.tv=new Map(j.tv||[]);t.sr=new Map(j.sr||[]);return t}
}
const mean=L=>L.length?L.reduce((a,b)=>a+b,0)/L.length:null,r3=x=>x==null||!Number.isFinite(x)?null:Math.round(1000*x)/1000;
// 1頭の材料。past：新しい順の走り。race：今日のレース（距離・芝ダート・馬場・クラス・場・日付）
//  6.65.0：時計は、その日の馬場の速さを差し引いてからくらべる。we＝西の馬・en＝遠征・jd＝騎手の乗り替わりの差・kd＝負担重量の変化・ca＝前走で、最後のコーナーの位置より、どれだけ着順を上げたか・sc＝同じコースでの成績
export function chara(past,race,{jk,tk,techo,kg,ts=null,sr=null}={}){
  const L=past.filter(x=>x.d<race.day),n=L.length,ms=L.map(x=>mark(x.r,x.f)),wt=[1,.75,.55,.4],avg=f=>{let a=0,b=0;L.forEach((x,i)=>{const v=f(x);if(v!=null){a+=wt[i]*v;b+=wt[i]}});return b?a/b:null},same=f=>{const v=L.map((x,i)=>f(x)?ms[i]:null).filter(x=>x!=null);return v.length?mean(v)*v.length/(v.length+1):null},
    flat=race.surf!=='障',S=L.filter(x=>x.s===race.surf&&x.t&&x.m),z=L[0],d={n};if(techo){d.jk=r3(techo.rate(techo.jk,jk));d.tk=r3(techo.rate(techo.tk,tk));const w=ts??techo.nishi(tk),g=gawa(race.venue),o=sr&&techo.sr.has(sr+'|'+race.surf)?techo.rate(techo.sr,sr+'|'+race.surf):null;if(o!=null)d.sr=r3(o);if(w!=null){d.we=w;if(g!=null&&g!==w)d.en=1}}if(!n)return d;const ba=x=>techo?techo.baba(x.d,x.v,x.s):0;
  return {...d,lr:r3(ms[0]),lx:z.x==null?null:r3(cap(z.x,-.6,3)),ar:r3(avg((x)=>mark(x.r,x.f))),bx:(v=>v.length?r3(cap(Math.min(...v),-.6,3)):null)(L.map(x=>x.x).filter(x=>x!=null)),
    // 時計：同じ芝・ダートの走りで、1000mあたり、ふつうの時計より何秒速いか（いちばん良いもの）
    sp:flat&&S.length?r3(cap(Math.max(...S.map(x=>1000*(stdOf(x.s,x.m)-x.t)/x.m-ba(x))),-3,3)):null,ag:flat?r3(avg(x=>x.a&&x.m&&x.s!=='障'?cap(std3(x.s,x.m)-x.a,-4,4):null)):null,
    fr:r3(avg(x=>x.c&&x.f>1?cap(1-2*(x.c[0]-1)/(x.f-1),-1,1):null)),sd:r3(same(x=>x.s===race.surf&&x.m&&race.dist&&Math.abs(x.m-race.dist)<=200)),ss:r3(same(x=>x.s===race.surf)),sv:r3(same(x=>x.v===race.venue)),
    wet:r3(same(x=>/重|不良/.test(x.g||''))),dd:z.m&&race.dist?race.dist-z.m:null,iv:Math.round((Date.parse(race.day)-Date.parse(z.d))/DAY),sj:z.j&&jk?+(z.j===jk):null,...(techo&&z.j&&jk&&z.j!==jk?{jd:r3((techo.rate(techo.jk,jk)??0)-(techo.rate(techo.jk,z.j)??0))}:{}),...(kg&&z.k?{kd:r3(kg-z.k)}:{}),...(z.c&&z.r&&z.f>1?{ca:r3((z.c[1]-z.r)/z.f)}:{}),sc:r3(same(x=>x.v===race.venue&&x.s===race.surf&&x.m&&race.dist&&Math.abs(x.m-race.dist)<=100)),up:z.l!=null&&race.lvl!=null?z.l-race.lvl:null};
}
