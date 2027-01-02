// 予想の券（7.0.0。利用者の指示「フォームや表示の仕方も、リフレッシュして、分かりやすく、親しみやすく、シンプルに」）
//  1レースの予想を、1枚の券で見せる。上の半券＝どのレースか・あと何分か、下＝何を買うか・どれくらい当たりそうか・どんなレースになりそうか。
//  一覧の1行も、開いた中身も、同じ部品（方式の札・車番・自信度・区分の帯）を使う。値はどれも、システムが決めたもの
import {el,add,yen,caps,num} from './parts.mjs';
import {carsOf,houOf,fukuN,JUN,kumiText,nameHou} from '../core/houshiki.mjs';
export const KUBUN=['堅め','標準','荒れ'];
export const p100=x=>Math.round(100*x)+'％';
// 「10回に6回くらい」：はじめての人にも伝わる言い方（めったに当たらないものは「30回に1回くらい」）
export const kai=p=>{if(!(p>0))return '—';const n=Math.round(10*p);return n>=10?'ほとんど毎回':n>=1?'10回に'+n+'回くらい':'約'+num(Math.max(11,Math.round(1/p)))+'回に1回'};
// 方式の札（白抜きの文字）
export const shiki=(name,cls='')=>el('span','shiki'+(cls?' '+cls:''),name);
// 組：車番の帽子。順番のある方式（2連単・3連単など）は、間に矢印を入れる
export function kumi(k,cls='',win=false){
  const c=carsOf(k),b=caps(c,cls+(win?' hit':''));if(JUN[houOf(k)]){const L=[...b.childNodes];b.replaceChildren(...L.flatMap((x,i)=>i?[el('i','ya','→'),x]:[x]));b.setAttribute('aria-label',c.map(n=>n+'番').join('、つぎに'))}return b;
}
// どうなれば当たりか。組が1つならその番号で、2つ以上なら「どれか」で言う
export function nerai(v,n=v.n||v.field||9){
  const h=v.hou,f=fukuN(v.sport||null,n)||3,c=carsOf(v.tickets[0].k),b=i=>c[i]+'番',all=c.map(x=>x+'番').join('と');
  if(v.tickets.length===1)return {T:b(0)+'が1着なら当たり',F:b(0)+'が'+f+'着までに入れば当たり',W:all+'が、どちらも3着までに入れば当たり',Q:all+'が、1着と2着なら当たり（どちらが先でも）',E:b(0)+'が1着、'+b(1)+'が2着なら当たり',
    R:all+'が、みんな3着までに入れば当たり（順番は自由）',S:b(0)+'が1着、'+b(1)+'が2着、'+b(2)+'が3着なら当たり'}[h];
  return 'どれかの組が、'+{T:'1着なら',F:f+'着までに入れば',W:'どちらも3着までに入れば',Q:'1着と2着なら（どちらが先でも）',E:'順番どおりに1着・2着なら',R:'みんな3着までに入れば（順番は自由）',S:'順番どおりに1着・2着・3着なら'}[h].replace(/^(.*?)(（.*）)?$/,'$1当たり$2');
}
// 方式を組み合わせた予想（競輪、7.4.0）：組ごとに、方式の札をつけて見せる
export const kongo=v=>v.hou==='X';
// 1組ずつの、方式の札と車番（一覧の1行用）
export const kumiTo=(t,cls='small',win=!!t.hit)=>add(el('span','kt'),shiki(nameHou(houOf(t.k))),kumi(t.k,cls,win));
// 券の中の、組の一覧：方式・車番・ねらいめ・当たると戻る額。下に、どうなれば当たりか
export function kumiHyou(v,win=[]){
  const naga=v.tickets.length>3; // 4点以上のときは、1組を1行にして、短く並べる（7.11.0）
  const g=el('ul','kumihyou'+(naga?' naga':''));for(const t of v.tickets)g.append(add(el('li',win.includes(t.k)?'hit':''),add(el('p','kh'),shiki(nameHou(houOf(t.k))),kumi(t.k,'mid',win.includes(t.k)),el('span','ky',(t.band||'')+'　約'+yen(10*Math.round(t.yen/10)))),naga?null:el('p','kn',nerai({hou:houOf(t.k),tickets:[t],n:v.n||v.field||9}))));
  return g;
}
// 展開の読み（競輪、7.4.0）：軸と、先に動きそうな人。並びの分からないレースは、軸だけ
export function yomiBun(v){
  const y=v.yomi;if(!y)return [];const L=[['軸（いちばん頼れる選手）',y.j+'番',y.q?'3着までに入る見込み'+p100(y.q):'']];
  if(y.s)L.push(['先に動きそう',y.s+'番','そのまま1着'+p100(y.p[0])+(y.m?'・後ろの'+y.m+'番が抜いて1着'+p100(y.p[1]):'')]);return L;
}
export const yomiHyou=v=>{const L=yomiBun(v);if(!L.length)return null;const d=el('dl','yomi');for(const [k,a,b] of L)d.append(add(el('div'),add(el('dt'),caps([parseInt(a,10)],'small'),el('span',null,k)),add(el('dd'),...b.split('・').map((x,i)=>el('span',null,(i?'・':'')+x)))));return d};
// 自信度：★の数
export function hoshi(n){const b=el('span','hoshi');b.setAttribute('role','img');b.setAttribute('aria-label','自信度'+n+'（5がいちばん高い）');for(let i=1;i<=5;i++)b.append(el('i',i<=n?'on':'','★'));return b}
// 当たりやすさ：点10個のうち、色のついた数
export function ten(p){const b=el('span','ten');b.setAttribute('role','img');b.setAttribute('aria-label',kai(p));const n=Math.max(p>=.05?1:0,Math.min(10,Math.round(10*p)));for(let i=0;i<10;i++)b.append(el('i',i<n?'on':''));return b}
// 区分の小さな札と、3つに分けた帯（幅＝そうなる見込み。選んだものを濃く）
export const kubunChip=t=>el('span','kub k'+(KUBUN.indexOf(t)+1),t);
export function kubunObi(kubun,type,cls=''){
  const b=el('div','obi'+(cls?' '+cls:''));b.setAttribute('role','img');b.setAttribute('aria-label','このレースは「'+type+'」と見ました。'+KUBUN.map((t,i)=>t+p100(kubun.P[i])).join('、'));
  KUBUN.forEach((t,i)=>{const s=el('span','k'+(i+1)+(t===type?' on':''));s.style.flexGrow=String(Math.max(.16,kubun.P[i]));s.append(el('b',null,t),el('i',null,p100(kubun.P[i])));b.append(s)});return b;
}
// 当たると、いくら戻るか。使うお金は、組の数×100円。組が2つ以上なら、幅で言う
export function ataruto(v){const L=v.tickets.map(t=>10*Math.round(t.yen/10)),a=Math.min(...L),b=Math.max(...L);return '約'+(a===b?yen(a):num(a)+'〜'+yen(b))}
// ねらいめ（穴・中穴・大穴）を、短く言う。全部同じなら1つだけ、ちがえば数をつける（7.2.0）
export function neraime(T){const C=new Map();for(const t of T)if(t.band)C.set(t.band,(C.get(t.band)||0)+1);return C.size>1?[...C].map(([b,n])=>b+' '+n+'組').join('・'):[...C.keys()][0]||''}
// 1枚の券。time：残り時間を出す入れ物（app.mjs が1秒ごとに書きかえる）　win：当たった組（結果が出たとき）
export function fuda(v,{time=null,sub='',win=[],foot=null,obi=true}={}){
  const a=el('article','fuda'),h=el('header','han'),b=el('div','mochi');
  h.append(add(el('div','dore'),el('b',null,v.venue+' '+v.round+'R'),sub?el('span',null,sub):null));if(time)h.append(time);
  const L=el('div','kumis');for(const t of v.tickets)L.append(kumi(t.k,v.tickets.length>2?'mid':'big',win.includes(t.k)));
  if(v.miokuri){b.append(el('b',null,'見送り：0点・0円'),el('p','note',v.miokuri.reason));a.append(h,b);if(obi&&v.kubun)a.append(add(el('div','mitate'),el('p',null,'レースの見立て'),kubunObi(v.kubun,v.type)));if(foot)a.append(foot);return a}
  if(v.legacyForecast)b.append(el('p','note','旧予想の記録（現在の方式ではありません）'));
  if(kongo(v))b.append(...[yomiHyou(v)].filter(Boolean),kumiHyou(v,win));else b.append(add(el('div','nani'),shiki(v.name,'big'),L),...(v.nerai?[el('p','nerai','ねらいめ：'+neraime(v.tickets))]:[]),el('p','nerai',nerai(v)));
  if(kongo(v)&&v.tickets.length>1)b.append(el('p','kn dore1','どれか1つでも当たる見込み'));
  b.append(add(el('p','atari'),ten(v.P),el('b',null,kai(v.P))),
    ...(kongo(v)&&v.G>0&&v.goal?[el('p','kn dore1','使う'+num(100*v.tickets.length)+'円の、'+v.goal+'倍より多く戻る見込みは'+p100(v.G))]:[]),
    add(el('dl','futatsu'),add(el('div'),el('dt',null,'当たると、'+num(100*v.tickets.length)+'円が'),el('dd',null,ataruto(v))),add(el('div'),el('dt',null,'自信度'),add(el('dd'),hoshi(v.stars)))));
  a.append(h,b);if(obi&&v.kubun)a.append(add(el('div','mitate'),el('p',null,'レースの見立て'),kubunObi(v.kubun,v.type)));if(foot)a.append(foot);return a;
}
// 予想の無いとき・これからの予定を伝える券
export function karafuda(top,big,sub=''){const a=el('article','fuda kara');a.append(add(el('div','mochi'),top?el('p','k-top',top):null,el('b','k-big',big),sub?el('p','k-sub',sub):null));return a}
export {kumiText,nameHou,carsOf,houOf};
