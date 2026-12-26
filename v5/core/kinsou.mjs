// 競輪の近走（6.31.0）：出走表のページには、選手ごとに、今場所・前場所・前々場所の1走ずつ（日付・場・種目・着・上がり）が載っている。
//  前は着順の数字しか読んでいなかった。同じページなので、取りに行く回数は増えない。
//  ・記録には、まだ持っていない走りだけを足す（hashiriNew）。・予想には「番組の格で直した着」（kf、runForm）を渡す。
//  ・6.32.0：1晩でたまった161人・1,021走で、前の走りから後の走りを言い当てられるかを測った（選手ごとの誤差つき）。
//    番組の格で直した着は、得点とは別に効く（.262±.062）。上がりの速さは効かない（.016±.042）。だから上がりは予想から外し、記録にだけ残す
const VEN='(\\S+?)\\s+(GP|G[1-3]|F[12]|G?I{1,3}|FI{1,2})\\s+';
// 1人分の欄の文字を、走りの並びにする：[月, 日, 場（今場所なら空）, 種目, 着（1〜9、落車などは文字）, 上がり]
export function parsePast(text){
  const s=String(text||'').replace(/\s+/g,' ').trim(),head=new RegExp('^'+VEN).exec(s),out=[];
  for(const m of s.matchAll(/(\d{1,2})\/(\d{1,2})\s*([^\s\d\[]\S*?)\s*(?:([1-9])\s*着|([落失棄欠妨故])\S*)(?:\s*(\d{1,2}\.\d)(?!\d))?/g))if(+m[1]>=1&&+m[1]<=12&&+m[2]>=1&&+m[2]<=31)out.push([+m[1],+m[2],head?.[1]||'',m[3],m[4]?+m[4]:m[5],m[6]?+m[6]:null]);
  return out;
}
const p2=n=>String(n).padStart(2,'0');
// 日付（年は、レースの日より後にならないように決める）と場の名前を入れて、新しい順に並べる：[日付, 場, 種目, 着, 上がり]
export function datedRuns(list,date,venue){
  const y=+date.slice(0,4),seen=new Set(),out=[];
  for(const [m,d,v,ev,r,ag] of list||[]){let at=y+'-'+p2(m)+'-'+p2(d);if(at>date)at=y-1+'-'+p2(m)+'-'+p2(d);const x=[at,v||venue,ev,r,ag],k=at+x[1];if(at>=date||seen.has(k))continue;seen.add(k);out.push(x)}
  return out.sort((a,b)=>b[0].localeCompare(a[0]));
}
// 番組の格：同じ4着でも、決勝と一般では相手の強さがちがう。着から引く数。同じ選手の中の比べから、1,021走で測った（予選を0として。6.32.0）
const LEVEL=[[/準決/,.6],[/決勝/,1.4],[/特一般/,-.6],[/初日特選|初特選/,1],[/特予/,-.3],[/特選|優秀/,.1],[/選抜/,0],[/一般/,-.7]];
export const levelOf=ev=>LEVEL.find(([re])=>re.test(ev))?.[1]??0;
export function runForm(runs){
  const pl=(runs||[]).slice(0,9).filter(x=>typeof x[3]==='number').map(x=>x[3]-levelOf(x[2]));
  return pl.length>=2?{kf:+(pl.reduce((p,q)=>p+q,0)/pl.length).toFixed(3)}:{};
}
export const riderKey=r=>r.name&&r.term?r.name+'|'+r.term:null;
// まだ持っていない走りだけ。known：選手→走り（日付＋場）の集まり
export function hashiriNew(riders,date,venue,known){
  const out={};for(const r of riders){const k=riderKey(r),L=k?datedRuns(r.past,date,venue).filter(x=>!known.get(k)?.has(x[0]+x[1])):[];if(L.length)out[k]=L}
  return Object.keys(out).length?out:null;
}
