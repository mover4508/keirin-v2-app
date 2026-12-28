// 選手の手帳（6.53.0）：競走成績から、登録番号ごとに「枠・進入・着・スタート」だけを覚え、次のレースの材料にする。名前は持たない。
//  場ごとの1コースの強さ（場によって、内がどれだけ有利かが大きく違う）も覚える。どちらも、その日より前の成績だけで出す
export const KEEP=60,WIN1=.55; // WIN1：1コースの艇が勝つ割合の目安
const BASE=[0,.80,.62,.58,.52,.42,.31]; // 枠ごとの、3着までに入る割合の目安（手帳が少ないうちの、寄せ先。結果で直る）
export class Techo{
  constructor(){this.who=new Map();this.place=new Map();this.base=[0,0,0,0,0,0,0].map(()=>[0,0]);this.days=[]}
  // 1日分（yomi.mjs の parseK）を足す。同じ日は2回足さない。古い日も足さない（順番が狂うため）
  add(K){
    if(this.days.length&&K.day<=this.days.at(-1))return false;this.days.push(K.day);if(this.days.length>400)this.days.shift();const d=+K.day.replace(/-/g,'');
    for(const p of K.places)for(const r of p.races){const L=r.boats;if(L.length<4||!L.some(b=>b.rank===1))continue;
      const pl=this.place.get(p.venue)||[0,0];pl[0]++;if(L.find(b=>b.rank===1).n===1)pl[1]++;this.place.set(p.venue,pl);
      for(const b of L){if(b.rank==null&&/^K/.test(b.note||''))continue;const hit=b.rank&&b.rank<=3?1:0;this.base[b.n][0]++;this.base[b.n][1]+=hit;
        const a=this.who.get(b.code)||[];a.push(d,b.n,b.course||b.n,b.rank||7,b.st!=null&&b.st>0?Math.round(100*b.st):b.st!=null&&b.st<0?-1:-9);if(a.length>5*KEEP)a.splice(0,a.length-5*KEEP);this.who.set(b.code,a)}}
    return true;
  }
  rate(n){const [c,h]=this.base[n]||[0,0];return (h+BASE[n]*60)/(c+60)}
  // その人の材料：平均スタート（秒）・同じ枠での3着内・全体の3着内（枠のちがいを引いた良さ）・近ごろの着
  //  6.57.0：枠番ではなく、走ったコースでそろえる（co：進入が変わったとき）。w1：1コースから勝った割合
  of(code,n,co=n){
    const a=this.who.get(code)||[],m=a.length/5;let sn=0,ss=0,cn=0,ch=0,dn=0,ds=0,c1=0,h1=0;const f=[];
    for(let i=0;i<a.length;i+=5){const [,w,c,k,s]=a.slice(i,i+5),hit=k<=3?1:0;if(s>=0){sn++;ss+=s/100}if(c===co){cn++;ch+=hit}if(c===1){c1++;h1+=k===1?1:0}dn++;ds+=hit-this.rate(w);if(i>=a.length-5*8)f.push(k)}
    const b=this.rate(co);return {n:m,...(c1?{w1:+((h1+WIN1*8)/(c1+8)).toFixed(4)}:{}),st:sn?+((ss+.165*6)/(sn+6)).toFixed(4):null,c3:+((ch+b*6)/(cn+6)).toFixed(4),up:+(ds/(dn+12)).toFixed(4),form:f.length>=3?+(f.reduce((x,y)=>x+y,0)/f.length).toFixed(2):null};
  }
  inOf(venue){const [n,w]=this.place.get(venue)||[0,0];let N=0,W=0;for(const [a,b] of this.place.values()){N+=a;W+=b}const all=(W+.55*50)/(N+50);return +(((w+all*40)/(n+40))-all).toFixed(4)}
  toJSON(){return {format:'fune-techo',days:this.days,base:this.base,place:[...this.place],who:[...this.who]}}
  static from(j){const t=new Techo();if(j?.format!=='fune-techo')throw Error('手帳の形ではありません');t.days=j.days;t.base=j.base;t.place=new Map(j.place);t.who=new Map(j.who);return t}
}
