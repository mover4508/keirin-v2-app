// 作り物の払戻（7.0.0の試験用）：強さ w（番 → 重み）の順番の模型で、みんなの投票がだいたい本当の来やすさどおりだとして、全部の方式の払戻を作る。3連複は、それぞれの世界が作ったものを使う
import {ritu,fukuN,keyHou} from '../core/houshiki.mjs';
export const NA={T:'単勝',F:'複勝',Q:'2連複',W:'拡連複',E:'2連単',S:'3連単'};
const yen=(r,p)=>Math.max(100,10*Math.floor(10*r/Math.max(1e-6,Math.min(1,p))));
//  O：1着から順に並べた番。戻り値：[[方式, 番の並び, 円], …]。最後が3連複（R）
export function haraiTsukuru(w,O,sport=null){
  const W=w instanceof Map?w:new Map(Object.entries(w).map(([k,v])=>[+k,v])),L=[...W.keys()],Z=[...W.values()].reduce((a,b)=>a+b,0),n=L.length,f=fukuN(sport,n),[a,b,c]=O;
  const p2=(x,y)=>W.get(x)/Z*W.get(y)/(Z-W.get(x)),p3=(x,y,z)=>p2(x,y)*W.get(z)/(Z-W.get(x)-W.get(y));
  const top=(S,m)=>{let t=0;for(const x of L)for(const y of L)if(y!==x){if(m===2){if(S.every(s=>s===x||s===y))t+=p2(x,y);continue}for(const z of L)if(z!==x&&z!==y&&S.every(s=>s===x||s===y||s===z))t+=p3(x,y,z)}return t};
  const out=[];if(sport)for(const x of O.slice(0,f))out.push(['F',[x],yen(ritu('F',sport),top([x],f))]);if(sport)out.push(['T',[a],yen(ritu('T',sport),W.get(a)/Z)]);
  for(const q of [[a,b],[a,c],[b,c]])out.push(['W',q,yen(ritu('W',sport),top(q,3))]);
  out.push(['Q',[a,b],yen(ritu('Q',sport),p2(a,b)+p2(b,a))],['E',[a,b],yen(ritu('E',sport),p2(a,b))],['S',[a,b,c],yen(ritu('S',sport),p3(a,b,c))],['R',[a,b,c],yen(ritu('R',sport),top([a,b,c],3))]);return out;
}
export const paysOf=L=>L.filter(x=>x[0]!=='R').map(([h,c,y])=>[keyHou(h,c),y]);
export const only=(L,h)=>L.filter(x=>x[0]===h);
