// 入力項目④の追加：貼ったページに載っている「発売票数（市場の厚み）」と「開催の何日目か」。
// 票数が少ない時点のオッズは揺れやすい。どれだけ信じるかは、メタループが票数の区分ごとに結果から決める。
export function extrasOf(race){
  const odds=race.sourcePages?.odds||'',card=race.sourcePages?.card||'';
  const v=odds.match(/発売票数\s*[:：]\s*([\d,]+)\s*票/);
  const d=card.match(/出走表詳細\([^)]*?(初日|最終日|\d日目)\)/);
  return {votes:v?+v[1].replace(/,/g,''):null,day:d?d[1]:null};
}
// 票数の区分：10の0.5乗ごと（対数の目盛り。人が決める境目ではなく、桁の大きさで分ける）
export function voteClass(votes){
  if(votes==null)return '不明';
  const k=Math.floor(2*Math.log10(Math.max(1,votes)));
  return k<=4?'〜300票':k>=9?'3万票〜':Math.round(10**(k/2))+'票〜';
}
export const dayClass=day=>day||'不明';
