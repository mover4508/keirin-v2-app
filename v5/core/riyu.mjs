// 選んだ理由（6.68.0の競馬の「予想の根拠」を、7.0.0で5つの競技に広げた）：選んだ組に入っている選手・艇・馬ごとに、「ほかより良い」と見た所を、効いた順に3つまで出す。
//  統計の模型の「重み×材料の値」を、分かりやすいまとまりごとに足したもの。材料の値は、そのレースの平均との差にするので、0より大きければ、ほかより良い。
//  決めた時のものを記録に残す（あとで重みが変わっても、その時の理由が分かるように）。朝の予想（競艇・競馬）は、押したときに出す
import {context} from './engines.mjs';
import {STAT_FEATURES,statFeatures} from './stat.mjs';
const UMA=[['そり',/そりの重さ|重さの変化/],['力',/力の点|クラスで直した着差|最高の走り|番付|相手の強さ|ばんえいの着差/],['近走',/着順|前走の着差|いちばん良い走り|勝った数|これまでの3着/],['騎手',/騎手/],['調教師',/調教師/],['時計',/時計/],['上がり',/上がり/],['先行',/先行力/],['距離',/距離/],['競馬場',/競馬場/],['馬場',/悪い馬場|芝・ダートでの成績/],['馬番',/馬番|芝で内|ダートで外/],['間隔',/間隔|2週以内/],['体',/若さ|牡馬|馬体重|負担重量/],['中央',/中央から/]];
const MATOMARI={keiba:UMA,chihou:UMA,
  rin:[['印',/予想の印/],['ライン',/ライン|番手/],['得点',/^得点/],['成績',/^(勝率|2連対率|3連対率)$/],['近走',/直近の着|近走/],['級',/級班/],['自力',/^逃|自力の割合|^B率|^S率/],['地元',/地元/]],
  auto:[['試走',/試走/],['位置',/前からのスタート|内側/],['スタート',/スタートの早さ/],['走路',/同じ走路の平均|最高タイム|走路の2連対率/],['近走',/近ごろの着順|調子の上向き/],['格',/格付け|車の級/],['成績',/3着までに入る割合|通算|優勝戦に進んだ/],['印',/予想印|調子の印/]],
  fune:[['展示',/展示|今節のレースのタイム/],['モーター',/モーター|ボート/],['スタート',/平均スタート|早いスタート/],['コース',/枠|コース|内へ動いた|外へ動いた/],['近走',/着順|大敗|6着の多さ/],['成績',/勝率|2連対率|^級$|相手の強さ/],['体重',/体重/]]};
// 項目の名前 → まとまり。どれにも入らないもの（自分で足した掛け合わせなど）は出さない
export const matomari=(name,sport='keiba')=>/×|前走がほか/.test(name)?null:(MATOMARI[sport||'rin']||UMA).find(([,re])=>re.test(name))?.[0]||null;
export const MATOMARI_NA=[...new Set(Object.values(MATOMARI).flatMap(L=>L.map(x=>x[0])))];
export const MIN=.12; // これより小さい差は、理由として出さない（強さの目盛りで0.12＝選ばれやすさ約13％の差）
// 競技ごとの、統計の模型の中身：names（項目の名前）・mu（重み）・X（その人の材料）
function naka(M,c,race){
  if(!race.sport)return {names:STAT_FEATURES,mu:M.mu,X:M.rows(c,c.statX||(c.statX=statFeatures(race,c.weather)))};
  if(race.sport==='auto'){const F=M.rows(c),at=new Map(F.n.map((n,i)=>[+n,i]));return {names:M.summary().weights.map(w=>w.name),mu:M.m.mu,X:race.riders.map(r=>F.X[at.get(+r.n)])}}
  return {names:M.k0?M.k0.items:M.summary().weights.map(w=>w.name),mu:M.mu,X:M.rows(c)};
}
export function riyu(brain,race,ns,top=3){
  const M=brain.mem.stats?.[1];if(!M?.rows)return null;const c=context(race,race.weather),{names,mu,X}=naka(M,c,race),G=names.map(n=>matomari(n,race.sport||'rin')),at=new Map(race.riders.map((r,i)=>[+r.n,c.ix?.get(+r.n)??i])),mean=names.map((_,j)=>X.reduce((a,x)=>a+(x?.[j]||0),0)/X.length);
  return ns.map(n=>{const x=X[at.get(+n)],s=new Map();if(!x)return [n,[]];G.forEach((g,j)=>{const v=(x[j]||0)-mean[j];if(g&&v)s.set(g,(s.get(g)||0)+mu[j]*v)});return [n,[...s].filter(([,v])=>v>=MIN).sort((a,b)=>b[1]-a[1]).slice(0,top).map(([g])=>g)]});
}
