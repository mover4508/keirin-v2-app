// ほかのサイトの読み取り（6.48.0）：ネットケイリン（netkeirin）。通信はしない（段取りは hoka.mjs）。
//  ・取るのは、今のサイト（楽天Kドリームス）に無い3つだけ：対戦表（直近1年の先着数）・記者の順位・並びの位置での勝率。1レース1回
//  ・名前は、同じレースかを確かめるためだけに使い、残さない。残すのは車番ごとの数字だけ
//  ・読めないもの・合わないものは「なし」（推定で埋めない）
import {parse,all,rows,cells,textOf,clean} from './html.mjs';
export const NK='ネットケイリン',NK_HOST='https://keirin.netkeiba.com';
export const NK_PAGES={taisen:'/race/match_list/',shutsuba:'/race/entry/',data:'/race/data/'};
export const nkId=(date,jcd,round)=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&/^\d{2}$/.test(jcd)&&round>=1&&round<=12?date.replace(/-/g,'')+jcd+String(round).padStart(2,'0'):null;
export const nkURL=(kind,id)=>NK_HOST+NK_PAGES[kind]+'?race_id='+id;
const flat=s=>clean(s).replace(/\s/g,'');
// 表を、たてよこの結合をほどいた升目にする（枠番の結合で、列がずれないように）
export function grid(table){
  const G=[],R=rows(table);
  R.forEach((tr,y)=>{let x=0;G[y]||=[];for(const c of cells(tr)){while(G[y][x])x++;const w=Math.min(40,Math.max(1,+c.attrs.colspan||1)),h=Math.min(40,Math.max(1,+c.attrs.rowspan||1));
    for(let i=0;i<h&&y+i<R.length;i++){G[y+i]||=[];for(let j=0;j<w;j++)G[y+i][x+j]={c,t:textOf(c),top:i===0}}x+=w}});
  return G;
}
// 1行の車番と名前。名前は、出走表の名前と前から2文字以上が合うかで確かめる（3文字に略した名前や、読みがなが前に付いた欄もあるため）
const same=(a,b)=>{a=flat(a);b=flat(b);if(!a||!b)return false;const n=Math.min(a.length,b.length);return n>=2&&a.slice(0,n)===b.slice(0,n)};
const nameIn=(x,name)=>!!x&&(same(x.t,name)||x.t.split(/\s+/).some(p=>same(p,name))||all(x.c,y=>y.tag==='a').some(a=>same(textOf(a),name)));
// 車番と名前の間に、印の欄などがはさまる（本物のページは「枠・車・印の選択・本紙・選手名」の順）
function carOf(row,names){
  for(let i=0;i<row.length;i++){const m=/^([1-9])$/.exec(row[i]?.t||'');if(!m)continue;const name=names.get(+m[1]);if(!name)continue;for(let j=i+1;j<Math.min(row.length,i+5);j++)if(nameIn(row[j],name))return {n:+m[1],at:j}}
  return null;
}
const cover=(got,names)=>got.size>=Math.max(2,names.size-1);
// 対戦表：車番→［先着した数, 当たった数］（同じレースの相手だけの合計）
export function parseTaisen(html,names){
  let why='対戦表が見つからない';
  for(const t of all(parse(html),x=>x.tag==='table')){
    const G=grid(t);if(!G.some(r=>r.some(c=>c&&/^\d+\s*[-‐－―−]\s*\d+$/.test(c.t))))continue;
    const head=G.find(r=>r.some(c=>c&&flat(c.t).startsWith('総合')));if(!head){why='総合の列が見つからない';continue}
    const col=head.findIndex(c=>c&&flat(c.t).startsWith('総合')),out=new Map();let W=0,L=0;
    for(const r of G){const who=carOf(r,names);if(!who||out.has(who.n))continue;const t=r[col]?.t||'',m=/^(\d+)\s*[-‐－―−]\s*(\d+)$/.exec(t);if(!m&&t&&!/^[-‐－―−]+$/.test(t))continue;const w=m?+m[1]:0,l=m?+m[2]:0;out.set(who.n,[w,w+l]);W+=w;L+=l}
    if(!cover(out,names)){why='車番と名前が、出走表と合わない';continue}
    // 1回の対戦は、勝ちと負けに1つずつ入る。合計が合わなければ、読む列がずれている
    if(out.size===names.size&&Math.abs(W-L)>2){why='勝ちの合計（'+W+'）と負けの合計（'+L+'）が合わない';continue}
    return out;
  }
  throw Error(why);
}
// 記者の順位：1＝いちばん上 … 5。印の無い人（100など）は0。値は、上ほど大きい（5〜0）
const SIGN={'◎':5,'○':4,'〇':4,'▲':3,'△':2,'×':1,'☆':1,'注':1};
const mark=c=>{const t=flat(c.t),k=/^\d{1,3}$/.test(t)?+t:null;if(k!=null)return k>=1&&k<=5?6-k:k===0||k>=90?0:null;for(const ch of t)if(SIGN[ch])return SIGN[ch];return t===''||/^[-‐－―−…消無]+$/.test(t)?0:null};
// 出走表のページ：記者の順位（p）と、ホームを取る割合（hm。直近4か月に、最後の1周の入り口を先頭で通った割合＝先行する気の強さ）
export function parseKisha(html,names){
  let why='記者の印の列が見つからない';
  for(const t of all(parse(html),x=>x.tag==='table')){
    const G=grid(t),head=G.find(r=>r.some(c=>c&&/^本紙/.test(flat(c.t))));if(!head)continue;
    const at=re=>head.findIndex(c=>c&&re.test(flat(c.t))),col=at(/^本紙/),H=at(/^H$/),N=[/^1着$/,/^2着$/,/^3着$/,/^着外$/].map(at),out=new Map(),P=new Map();
    for(const r of G){const who=carOf(r,names);if(!who||out.has(who.n)||!r[col])continue;const o={},v=mark(r[col]),int=i=>/^\d{1,3}$/.test(r[i]?.t||'')?+r[i].t:null,h=H<0?null:int(H),n=N.map(i=>i<0?null:int(i));
      if(v!=null)P.set(who.n,v);if(h!=null&&n.every(x=>x!=null))o.hm=Math.round(1e3*Math.min(1,h/(n.reduce((a,b)=>a+b,0)+1)))/1e3;out.set(who.n,o)}
    if(!cover(out,names)){why='車番と名前が、出走表と合わない';continue}
    // 印が1つも無い・全員同じ・◎が1人でないなら、まだ発表の前（ホームの割合だけを使い、印はあとで見に行く）
    const ok=cover(P,names)&&[...P.values()].filter(v=>v===5).length===1;if(ok)for(const [n,v] of P)out.get(n).p=v;
    return {map:out,wait:ok?null:'記者の印が、まだ出ていない'};
  }
  throw Error(why);
}
// 並びの位置での勝率：車番→0〜1
export function parseIchi(html,names){
  const s=textOf(parse(html)),i=s.indexOf('位置別勝率');if(i<0)throw Error('位置ごとの勝率が見つからない');
  const out=new Map();for(const m of s.slice(i).matchAll(/([1-9])\s+([^\s\d%]{2,10}(?:\s[^\s\d%]{1,6})?)\s*[:：]?\s*(\d{1,3}(?:\.\d+)?)\s*%/g)){const n=+m[1],name=names.get(n),v=+m[3];if(!name||out.has(n)||!same(m[2],name)||v>100)continue;out.set(n,Math.round(v*10)/1000)}
  if(!cover(out,names))throw Error('位置ごとの勝率を、全員ぶん読めない');
  return out;
}
const put=(M,k)=>({map:new Map([...M].map(([n,v])=>[n,{[k]:v}])),wait:null});
export const NK_READ={taisen:(h,n)=>put(parseTaisen(h,n),'h'),shutsuba:parseKisha,data:(h,n)=>put(parseIchi(h,n),'w')};
