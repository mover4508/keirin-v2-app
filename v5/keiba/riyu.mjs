// 予想の根拠（6.68.0）：選んだ組に入っている馬ごとに、「ほかの馬より良い」と見た所を、効いた順に3つまで出す。中央競馬と地方競馬（ばんえいも）で使う。
//  統計の模型の「重み×材料の値」を、分かりやすいまとまりごとに足したもの。材料の値は、そのレースの平均との差なので、0より大きければ、ほかの馬より良い。
//  決めた時のものを記録に残す（あとで重みが変わっても、その時の根拠が分かるように）。利用者の言葉「中央競馬と地方競馬では、予想の根拠が変わると思う」（12/30）
import {context} from '../core/engines.mjs';
const MATOMARI=[['そり',/そりの重さ|重さの変化/],['力',/力の点|クラスで直した着差|最高の走り|番付|相手の強さ|ばんえいの着差/],['近走',/着順|前走の着差|いちばん良い走り|勝った数|これまでの3着/],['騎手',/騎手/],['調教師',/調教師/],['時計',/時計/],['上がり',/上がり/],['先行',/先行力/],['距離',/距離/],['競馬場',/競馬場/],['馬場',/悪い馬場|芝・ダートでの成績/],['馬番',/馬番|芝で内|ダートで外/],['間隔',/間隔|2週以内/],['体',/若さ|牡馬|馬体重|負担重量/],['中央',/中央から/]];
// 項目の名前 → まとまり。どれにも入らないもの（自分で足した掛け合わせなど）は出さない
export const matomari=name=>/×|前走がほか/.test(name)?null:MATOMARI.find(([,re])=>re.test(name))?.[0]||null;
export const MIN=.12; // これより小さい差は、根拠として出さない（強さの目盛りで0.12＝選ばれやすさ約13％の差）
export function riyu(brain,race,ns,top=3){
  const M=brain.mem.stats?.[1];if(!M?.rows||!M.k0)return null;const c=context(race,race.weather),X=M.rows(c),names=M.k0.items,G=names.map(matomari);
  return ns.map(n=>{const x=X[c.ix.get(n)],s=new Map();if(!x)return [n,[]];G.forEach((g,j)=>{if(g&&x[j])s.set(g,(s.get(g)||0)+M.mu[j]*x[j])});return [n,[...s].filter(([,v])=>v>=MIN).sort((a,b)=>b[1]-a[1]).slice(0,top).map(([g])=>g)]});
}
