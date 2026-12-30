// 予想のくせの見せ方（6.33.0、7.0.0で作り直し）：選手の種類ごとに、「3着までに入る見込み」と本当の数を比べる
import {el,num,table,fold} from './parts.mjs';
const said=c=>'「'+c.name+'」を、'+(c.over?'高く':'低く')+'見すぎています';
// 予想に見落としがあるか、の一言
export const verdict=G=>G.causes.length?G.causes.map(said).join('。')+'。学習のループが、これに近い案から先に試します。':'どれも見込みの範囲内です。かたよりは、いまのところ見つかっていません。';
// 選手の種類ごとの、見込みと実際
export function kindsBox(b,G,key,hito='選手'){
  const K=G.kinds.filter(k=>!k.few);
  fold(b,key+'-kinds',hito+'の種類ごとに見ると',{cls:'plain',lazy:x=>x.append(el('p','note','3着までに入った数を、予想の見込みと比べます（新しい方から'+num(G.from)+'レース）。たくさん見ると、どれかは偶然ずれるので、はっきりしたずれだけを原因と呼びます。'),
    table(['種類','見込み','実際'],[...K].sort((a,b)=>Math.abs(b.n/b.exp-1)-Math.abs(a.n/a.exp-1)).map(k=>[k.name,num(k.exp),num(k.n)]),{num:[1,2]}))});
}
