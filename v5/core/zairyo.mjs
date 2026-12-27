// 新しい材料（6.39.0）：今まで取っていた出走表のページに載っていたのに、使っていなかった10種類。取りに行く回数は増えない。
//  選手コメント（作戦の言葉）・総評（記者の点数）・走り評（前のレースの走りの一言）・好気合（気合の印）・今場所の上がりタイム・同じ周長での成績・
//  その競輪場での5年の成績・大きいレース（準決・決勝）の成績・ふだんのレース（予選・選抜）の成績・レース評に名前が出たか
//  コメントや走り評の文は残さない。ほかの選手の名前が入るため、意味の種類だけを番号にして残す。書かれていない・分からないものは「なし」（推定で埋めない）
export const ZAIRYO=['コメント 自力','コメント 自在','コメント 人に付く','コメント 単騎','総評','走り評 良い','走り評 悪い','好気合','今場所の上がり','同じ周長の成績','この競輪場の成績','大きいレースの成績','ふだんのレースの成績','レース評に名前'];
// コメントの種類：1＝自力、2＝自在、3＝人に付く、4＝単騎
export function commentKind(t){
  const s=String(t||'').replace(/[\s。、．・]/g,'');if(!s||/^[-ー―−－]+$/.test(s))return null;
  if(/単騎|一人で|ひとりで/.test(s))return 4;if(/自力|先行|逃げ|駆け|積極/.test(s))return 1;
  if(/[君さん]$|君|さん|番手|勢|任せ|付け|付く|マーク|後ろ|目標/.test(s))return 3;
  if(/自在|前々|決めず|何でも|なんでも|流れ|位置|好位|まくり|捲/.test(s))return 2;return null;
}
// 前のレースの走りの一言：1＝良い、-1＝悪い
export function runKind(t){
  const s=String(t||'').replace(/詳細|\s/g,'');if(!s||/^[-ー―−－]+$/.test(s))return null;
  if(/離れ|遅れ|千切|落車|失格|棄権|不発|踏み負|力尽|失速|後退|沈|一杯|包まれ|詰まり|競り負|浮い|乗れず|届かず|及ばず|凌げず|飛ば|バテ|末欠/.test(s))return -1;
  if(/抜[けくい]|抜出|突抜|突き抜|押切|押し切|逃切|逃げ切|捲切|捲り切|差切|差し切|差し交|鋭|快勝|完勝|伸び|強襲|粘[りる]|残[りる]/.test(s))return 1;return null;
}
const num=v=>{const m=/^\s*(\d{1,2})\s*$/.exec(String(v??''));return m?+m[1]:null};
// ページの欄から、1人分の材料を作る（1つも無ければ null）
//  l＝同じ周長、v＝この競輪場、b＝大きいレース、o＝ふだんのレース：［3着までに入った回数, 走った回数］　a＝今場所の上がりの平均　m＝レース評に名前
const wins=L=>{const a=(L||[]).filter(x=>x.length===4&&x.every(n=>Number.isInteger(n)&&n>=0));if(!a.length)return null;const s=a.reduce((p,x)=>p.map((v,i)=>v+x[i]),[0,0,0,0]);return [s[0]+s[1]+s[2],s[0]+s[1]+s[2]+s[3]]};
export function readZairyo({comment,run,total,kiai,laps,named,same,venue,big,usual}={}){
  const o={};const c=commentKind(comment),r=runKind(run),t=num(total),ag=(laps||[]).filter(x=>x>7&&x<18);if(c)o.c=c;if(r)o.r=r;if(t!=null)o.t=t;if(kiai)o.k=1;if(ag.length)o.a=+(ag.reduce((x,y)=>x+y,0)/ag.length).toFixed(2);
  for(const [k,L] of [['l',same],['v',venue],['b',big],['o',usual]]){const w=wins(L);if(w)o[k]=w}if(named)o.m=1;return Object.keys(o).length?o:null;
}
const EVEN=new Set([4,8,9,10,11,12]);
// 選手ごとの項目（レースの中の平均との差。数の大きさがある項目は、散らばりもそろえる）。そのレースに1人も無い材料は、全員0
export function zairyoOf(riders){
  const raw=riders.map(x=>{const z=x.sz;return [z?.c===1?1:0,z?.c===2?1:0,z?.c===3?1:0,z?.c===4?1:0,z?.t??null,z?.r===1?1:0,z?.r===-1?1:0,z?.k?1:0,z?.a??null,...[z?.l,z?.v,z?.b,z?.o].map(w=>w?(w[0]+1.2)/(w[1]+3):null),z?.m?1:0]}),out=riders.map(()=>new Float64Array(ZAIRYO.length));
  for(let k=0;k<ZAIRYO.length;k++){const v=raw.map(r=>r[k]).filter(x=>x!=null);if(!v.length)continue;const m=v.reduce((a,b)=>a+b,0)/v.length,sd=EVEN.has(k)?Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/v.length)||1:1;raw.forEach((r,i)=>{out[i][k]=r[k]==null?0:(r[k]-m)/sd})}
  return out;
}
