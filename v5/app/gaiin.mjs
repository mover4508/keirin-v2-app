// 外れとお金の「本当の原因」の見せ方（6.33.0）。競輪の成績・学習と、オートの成績で使う
import {el,add,num,table,fold} from './parts.mjs';
import {zu,bars,sides} from './charts.mjs';
const round=v=>(v>=0?'+':'−')+Math.abs(Math.round(v))+'円';
const said=c=>c.kind==='種類'?'「'+c.name+'」の選手を、'+(c.over?'高く':'低く')+'見すぎています':'「'+c.name+'」が、見込みより'+(c.over?'少なめ':'多め')+'です';
// 予想に見落としがあるか、の一言
export const verdict=G=>G.causes.length?G.causes.map(said).join('。')+'。学習のループが、これに近い案から先に試します。':'どれも見込みの範囲内です。予想のかたよりは、いまのところ見つかっていません。';
// いちばん多い外れの形（同じ数なら、並べて言う）
export function mostMiss(G){const R=G.shape.rows.slice(1),n=Math.max(...R.map(r=>r.n)),T=R.filter(r=>r.n===n);return {n,tops:T,text:T.map(r=>'「'+r.name+'」').join('と')}}
// 100円の行き先：手数料・穴の割高さ・選び方・運
export function yenBox(Y){
  const down=Y.rows.reduce((a,b)=>b.yen<a.yen?b:a),pick=Y.rows.find(r=>r.name==='組の選び方'),need=Math.round(100-(Y.hope-pick.yen));
  return [zu('いちばん減らしているのは「'+down.name+'」の'+Math.abs(Math.round(down.yen))+'円',sides(Y.rows.map(r=>({name:r.name,value:r.yen})),{format:round,left:'減らす',right:'増やす'}),
      {how:'荒れのレースで100円買うと、どこで減って、どこで増えるか。残ったのは'+Math.round(Y.back)+'円、運を除くと'+Math.round(Y.hope)+'円です。'}),
    el('p','note','手数料は必ず引かれ、穴はふつうに買うと割高です。元を取るには、組の選び方で+'+need+'円が要ります。いまは'+round(pick.yen)+'です（締切後のオッズがある'+num(Y.races)+'レースで計算）。')];
}
// 外れの形と、選手の種類ごとのずれ
export function missBox(b,G,key){
  const S=G.shape,W=mostMiss(G),miss=S.n-S.rows[0].n;
  if(!miss){b.append(el('p','note','外れたレースは、まだありません。'));return}
  b.append(zu('いちばん多い外れは'+W.text,bars(S.rows.slice(1).map(r=>({name:r.name,value:r.n,pin:r.exp,now:W.tops.includes(r)})),{format:v=>num(v)+'回',tag:v=>num(v)}),
    {how:num(S.n)+'レースのうち、外れた'+num(miss)+'レースの中身です。',keys:[['s1','実際'],['pin','予想どおりなら']]}),el('p','note','荒れなかった＝穴より堅い組で決まった。一人違い＝3人のうち2人は合っていた。'),el('p',null,verdict(G)));
  const K=G.kinds.filter(k=>!k.few);
  if(K.length)fold(b,key+'-kinds','選手の種類ごとに見ると',{cls:'plain',lazy:x=>x.append(el('p','note','3着までに入った人数を、予想の見込みと比べます（新しい方から'+num(G.from)+'レース）。たくさん見ると、どれかは偶然ずれるので、はっきりしたずれだけを原因と呼びます。'),
    table(['種類','見込み','実際'],[...K].sort((a,b)=>Math.abs(b.n/b.exp-1)-Math.abs(a.n/a.exp-1)).map(k=>[k.name,num(k.exp)+'人',num(k.n)+'人']),{num:[1,2]}))});
}
