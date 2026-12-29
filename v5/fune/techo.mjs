// 選手の手帳（6.53.0）：競走成績から、登録番号ごとに「枠・進入・着・スタート」だけを覚え、次のレースの材料にする。名前は持たない。
//  場ごとの1コースの強さ（場によって、内がどれだけ有利かが大きく違う）も覚える。どちらも、その日より前の成績だけで出す
export const KEEP=60,WIN1=.55; // WIN1：1コースの艇が勝つ割合の目安
const BASE=[0,.80,.62,.58,.52,.42,.31]; // 枠ごとの、3着までに入る割合の目安（手帳が少ないうちの、寄せ先。結果で直る）
// 1走ごとに覚えるもの：日・枠・進入コース・着・スタート・場の番号・展示タイム・レースのタイム・相手の強さ（6.61.0で、うしろの4つを足した）
//  展示タイムは、同じレースの平均より何秒速かったか（0.05秒＝1）。レースのタイムは、コースの有利不利と勝率から見込んだ差より、何秒速かったか
const W=9,NO=-9999,C100=x=>x==null||!Number.isFinite(x)?NO:Math.round(100*x);
// 6着の多さ（6.65.0）：コースごとの、6着・事故になる割合の目安。近い20走の実際との差を見る。着順の平均や3着までの割合では見えない「勝負にならない走り」を見分ける
const LAST=[0,.04,.12,.13,.15,.22,.30],LAST_N=20;
// モーターの勢い（6.65.0）：そのモーターに乗った人たちが、コースと勝率から見込んだ割合より、どれだけ多く3着までに来たか。1走ごとに MO_D 倍に薄める。乗った回数が少ないうちは0に寄せる（MO_K走ぶん）
const MO_D=.985,MO_K=20;
// コースと勝率だけの、かんたんな「3着までに来る見込み」（順番に決まる模型）
export function mikomi3(s){const n=s.length,top=Math.max(...s),e=s.map(v=>Math.exp(v-top)),E=e.reduce((a,b)=>a+b,0),w=e.map(v=>v**.75),W0=w.reduce((a,b)=>a+b,0),out=new Array(n).fill(0);
  for(let a=0;a<n;a++){const Wa=W0-w[a];for(let b=0;b<n;b++){if(b===a)continue;const q=e[a]/E*w[b]/Wa,Wb=Wa-w[b];out[a]+=q;out[b]+=q;for(let c=0;c<n;c++)if(c!==a&&c!==b)out[c]+=q*w[c]/Wb}}return out}
const LANE=[0,0,-1.2,-1.35,-1.5,-2,-2.6],dayN=d=>+d.replace(/-/g,''),ago8=d=>dayN(new Date(Date.parse(d)-8*864e5).toISOString().slice(0,10));
export class Techo{
  constructor(){this.who=new Map();this.place=new Map();this.base=[0,0,0,0,0,0,0].map(()=>[0,0]);this.days=[];this.mo=new Map();this.mr=new Map();this.vs=[];this.reg=[1e-6,0]}
  get w(){return W}
  vi(venue){let i=this.vs.indexOf(venue);if(i<0)i=this.vs.push(venue)-1;return i}
  // いつもの展示タイム（まわりとの差）：近い20走の平均。少ないうちは0に寄せる
  usual(a,before=1e9){let n=0,s=0;for(let i=a.length-W;i>=0&&n<20;i-=W)if(a[i+6]!==NO&&a[i]<before){n++;s+=a[i+6]/100}return s/(n+4)}
  // 1日分（yomi.mjs の parseK）を足す。C：その日の番組表（parseB）。同じ日は2回足さない。古い日も足さない（順番が狂うため）
  add(K,C=null){
    if(this.days.length&&K.day<=this.days.at(-1))return false;this.days.push(K.day);if(this.days.length>400)this.days.shift();const d=dayN(K.day);
    for(const p of K.places){const v=this.vi(p.venue),B=C?.places.find(q=>q.venue===p.venue);
      // モーターを全部入れ替えた場（番組表の2連対率が、ほとんど0になる）：前のモーターの分は忘れる
      {const L=(B?.races||[]).flatMap(r=>r.riders).filter(x=>x.m2!=null);if(L.length>=12&&L.filter(x=>x.m2===0).length>=.8*L.length)for(const M of [this.mr,this.mo])for(const k of M.keys())if(k.startsWith(v+'|'))M.delete(k)}
      for(const r of p.races){const L=r.boats;if(L.length<4||!L.some(b=>b.rank===1))continue;
      const pl=this.place.get(p.venue)||[0,0];pl[0]++;if(L.find(b=>b.rank===1).n===1)pl[1]++;this.place.set(p.venue,pl);
      const card=new Map((B?.races.find(q=>q.no===r.no)?.riders||[]).map(x=>[x.code,x])),wins=[...card.values()].map(x=>x.win).filter(x=>x>0),ws=wins.reduce((x,y)=>x+y,0),ex=L.map(b=>b.ex).filter(x=>x>0),em=ex.reduce((x,y)=>x+y,0)/(ex.length||1);
      // レースのタイムの、見込みとの差。見込みの傾きは、これまでのレースから学ぶ
      const T=L.map(b=>({b,s:(LANE[b.course||b.n]??-2)+.65*((card.get(b.code)?.win||5)-5)})).filter(x=>x.b.t>0),time=new Map();
      if(T.length>=4){const mt=T.reduce((x,y)=>x+y.b.t,0)/T.length,ms=T.reduce((x,y)=>x+y.s,0)/T.length,Q=T.map(({b,s})=>[b.code,Math.max(-5,Math.min(5,mt-b.t)),s-ms]);for(const [,t,s] of Q){this.reg[0]+=s*s;this.reg[1]+=s*t}const k=this.reg[1]/this.reg[0];for(const [c,t,s] of Q)time.set(c,t-k*s)}
      // モーターの勢い：全員の勝率が分かるレースだけ
      if(L.length===6&&L.every(b=>card.get(b.code)?.win>0)){const E=mikomi3(L.map(b=>(LANE[b.course||b.n]??-2)+.65*(card.get(b.code).win-5)));L.forEach((b,i)=>{const mo=card.get(b.code).mo;if(!mo)return;const k=v+'|'+mo,[s,m]=this.mr.get(k)||[0,0];this.mr.set(k,[+(s*MO_D+(b.rank&&b.rank<=3?1:0)-E[i]).toFixed(4),+(m*MO_D+1).toFixed(3)])})}
      for(const b of L){if(b.rank==null&&/^K/.test(b.note||''))continue;const hit=b.rank&&b.rank<=3?1:0;this.base[b.n][0]++;this.base[b.n][1]+=hit;
        const a=this.who.get(b.code)||[],x=card.get(b.code),dx=b.ex>0&&ex.length>=4?20*(em-b.ex):null;
        if(dx!=null&&x?.mo){const k=v+'|'+x.mo,m=this.mo.get(k)||[];m.push(C100(dx-this.usual(a,d)));if(m.length>12)m.shift();this.mo.set(k,m)}
        a.push(d,b.n,b.course||b.n,b.rank||7,b.st!=null&&b.st>0?Math.round(100*b.st):b.st!=null&&b.st<0?-1:-9,v,C100(dx),C100(time.get(b.code)),x?.win>0&&wins.length>1?C100((ws-x.win)/(wins.length-1)-5.2):NO);if(a.length>W*KEEP)a.splice(0,a.length-W*KEEP);this.who.set(b.code,a)}}}
    return true;
  }
  rate(n){const [c,h]=this.base[n]||[0,0];return (h+BASE[n]*60)/(c+60)}
  // その人の材料：平均スタート（秒）・同じ枠での3着内・全体の3着内（枠のちがいを引いた良さ）・近ごろの着
  //  6.57.0：枠番ではなく、走ったコースでそろえる（co：進入が変わったとき）。w1：1コースから勝った割合
  //  6.61.0（venue・day・mo＝場・日・モーターの番号が分かるとき）：
  //   op：これまでの相手の強さ（勝率の平均との差）。弱い相手とばかり走った勝率は、見た目より割り引く
  //   ts：今節（同じ場・8日以内）のレースのタイムが、見込みより何秒速かったか
  //   mx：そのモーターに乗った人の展示タイムが、その人のいつもより、どれだけ良かったか
  of(code,n,co=n,{venue=null,day=null,mo=null}={}){
    const a=this.who.get(code)||[],m=a.length/W;let sn=0,ss=0,cn=0,ch=0,dn=0,ds=0,c1=0,h1=0,on=0,os=0,tn=0,ts=0,ln=0,ls=0;const f=[],v=venue==null?-1:this.vs.indexOf(venue),lim=day?ago8(day):0;
    for(let i=0;i<a.length;i+=W){const w=a[i+1],c=a[i+2],k=a[i+3],s=a[i+4],hit=k<=3?1:0;if(s>=0){sn++;ss+=s/100}if(c===co){cn++;ch+=hit}if(c===1){c1++;h1+=k===1?1:0}dn++;ds+=hit-this.rate(w);if(i>=a.length-W*8)f.push(k);if(i>=a.length-W*LAST_N){ln++;ls+=(k>=6?1:0)-(LAST[c]??.17)}
      if(i>=a.length-W*40&&a[i+8]!==NO){on++;os+=a[i+8]/100}if(v>=0&&a[i+5]===v&&a[i]>=lim&&a[i+7]!==NO){tn++;ts+=a[i+7]/100}}
    const b=this.rate(co),M=v>=0&&mo?this.mo.get(v+'|'+mo)||[]:[],Q=v>=0&&mo?this.mr.get(v+'|'+mo):null;return {n:m,...(ln?{ow:+(ls/(ln+8)).toFixed(4)}:{}),...(Q?{mr:+(Q[0]/(Q[1]+MO_K)).toFixed(4)}:{}),...(c1?{w1:+((h1+WIN1*8)/(c1+8)).toFixed(4)}:{}),st:sn?+((ss+.165*6)/(sn+6)).toFixed(4):null,c3:+((ch+b*6)/(cn+6)).toFixed(4),up:+(ds/(dn+12)).toFixed(4),form:f.length>=3?+(f.reduce((x,y)=>x+y,0)/f.length).toFixed(2):null,
      ...(on>=3?{op:+(os/(on+4)).toFixed(3)}:{}),...(tn?{ts:+(ts/(tn+3)).toFixed(3)}:{}),...(M.length?{mx:+(M.reduce((x,y)=>x+y,0)/100/(M.length+4)).toFixed(3)}:{})};
  }
  inOf(venue){const [n,w]=this.place.get(venue)||[0,0];let N=0,W=0;for(const [a,b] of this.place.values()){N+=a;W+=b}const all=(W+.55*50)/(N+50);return +(((w+all*40)/(n+40))-all).toFixed(4)}
  toJSON(){return {format:'fune-techo',w:W,days:this.days,base:this.base,place:[...this.place],vs:this.vs,reg:this.reg,mo:[...this.mo],mr:[...this.mr],who:[...this.who]}}
  static from(j){const t=new Techo();if(j?.format!=='fune-techo')throw Error('手帳の形ではありません');t.days=j.days;t.base=j.base;t.place=new Map(j.place);t.vs=j.vs||[];t.reg=j.reg||t.reg;t.mo=new Map(j.mo||[]);t.mr=new Map(j.mr||[]);
    // 前の版の手帳（1走に5つ）は、足りない所を「無い」として読む（6.61.0）
    t.who=new Map(j.w===W?j.who:j.who.map(([c,a])=>[c,Array.from({length:a.length/5},(_,i)=>[...a.slice(5*i,5*i+5),-1,NO,NO,NO]).flat()]));return t}
}
