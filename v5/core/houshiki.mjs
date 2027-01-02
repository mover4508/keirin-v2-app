// 方式（7.0.0。利用者の指示、12/30「3連複専用、穴専用ではなく、レースごとに的中しやすい方式、区分で予想する」）：買い方の種類と、組の書き方
//  組の書き方（記録に残る。変えない）：3連複は前から「1-2-3」。ほかは、頭に方式の印を付ける。順番のある方式は「>」でつなぐ
//   単勝 T:1　複勝 F:1　2連複 Q:1-2　ワイド W:1-2　2連単 E:1>2　3連単 S:1>2>3
export const HOU=['F','T','W','Q','E','R','S']; // 当たりやすい順に並べてある
export const TEN={T:1,F:1,Q:2,W:2,E:2,R:3,S:3},JUN={E:true,S:true};
const NA={T:'単勝',F:'複勝',Q:'2連複',W:'ワイド',E:'2連単',R:'3連複',S:'3連単',X:'組み合わせ'},YOBI={rin:{Q:'2車複',E:'2車単'},fune:{W:'拡連複'},keiba:{Q:'馬連',E:'馬単'},chihou:{Q:'馬連',E:'馬単'}};
// 競輪には、単勝と複勝が無い。払い戻される割合は、その競技の決まり（地方競馬は、主催者で少しちがう。ずれは結果の払戻から学ぶ）
const RITU={rin:.75,auto:.7,fune:.75,keiba:{T:.8,F:.8,Q:.775,W:.775,E:.75,R:.75,S:.725},chihou:{T:.8,F:.8,Q:.76,W:.75,E:.75,R:.75,S:.725}};
export const kisei=sport=>sport||'rin';
export const houList=(sport,n=9)=>HOU.filter(h=>(kisei(sport)!=='rin'||h!=='T'&&h!=='F')&&(h!=='F'||fukuN(sport,n)>0)&&(h!=='W'||n>=5));
// 競輪の予想で使う方式（7.4.0、2027-01-02の利用者の指示「3連単専用ではなく、1つのレースの予想内で、複数の方式も可能とする。」）：1つのレースの中で、3連単・3連複・2車単・2車複・ワイドを組み合わせる。
//  記録では、方式の印を X とし、どの方式の組かは、組の書き方（houOf）で分かる。7.1.8〜7.2.1は3連複だけ、7.3.0〜7.3.1は3連単だけだった。前の方式の記録と払戻は、そのまま読む
export const RIN='X';
// 1つのレースの中で、方式を組み合わせる競技か（競輪だけ）
export const kongo=sport=>kisei(sport)==='rin';
// houListは実際に存在する方式の一覧、predictionHouListは現在の予想で選べる方式の一覧。
export const predictionHouList=(sport,n=9)=>houList(sport,n);
// 組に入っている方式の名前（「3連単・3連複」）
export const nameKumi=(tickets,sport=null)=>[...new Set((tickets||[]).map(t=>nameHou(houOf(t.k),sport)))].join('・');
export const nameHou=(h,sport=null)=>YOBI[kisei(sport)]?.[h]||NA[h]||'3連複';
export const ritu=(h,sport=null)=>{const r=RITU[kisei(sport)];return typeof r==='number'?r:r[h]};
// 複勝が、何着までか：競艇は2着まで。オートと競馬は、8人（頭）以上なら3着まで、7人（頭）以下は2着まで、4人（頭）以下は売らない
export const fukuN=(sport,n)=>sport==='fune'?2:n>=8?3:n>=5?2:0;
export const houOf=k=>typeof k==='string'&&k.charCodeAt(1)===58&&'TFQWES'.includes(k[0])?k[0]:'R';
export const carsOf=k=>String(k).replace(/^[A-Z]:/,'').split(/[->]/).map(Number);
export const keyHou=(h,cars)=>{const c=JUN[h]?[...cars]:[...cars].map(Number).sort((a,b)=>a-b);return (h==='R'?'':h+':')+c.join(JUN[h]?'>':'-')};
// 組を、人が読む形にする：「1-5」「1→5」「1」。買い目の文：「ワイド 1-5　2-5」（通知などに使う）
export const kumiText=k=>String(k).replace(/^[A-Z]:/,'').replace(/>/g,'→');
export const kauText=v=>v.hou==='X'?(v.tickets||[]).map(t=>nameHou(houOf(t.k))+' '+kumiText(t.k)).join('　'):(v.name?v.name+' ':'')+(v.tickets||[]).map(t=>kumiText(t.k)).join('　');
export const SHIRASERU=4; // 「いま買えます」と知らせるのは、自信度がこの数以上のレースだけ（全部のレースを予想するので、全部を知らせると多すぎる）
// 着順 O（1着から3人）に、その組が当たっているか
export const ataru=(k,O,fuku=3)=>{const h=houOf(k),c=carsOf(k),[a,b]=O;return h==='T'?c[0]===a:h==='F'?O.slice(0,fuku).includes(c[0]):h==='Q'?c.includes(a)&&c.includes(b):h==='E'?c[0]===a&&c[1]===b:h==='S'?c.every((n,i)=>n===O[i]):c.every(n=>O.includes(n))};
// その方式の、正しい組の書き方か（競輪の車番。3連複「1-2-3」、3連単「S:1>2>3」）
export const validKumi=(h,k)=>{if(typeof k!=='string')return false;if(h==='X')h=houOf(k);if(houOf(k)!==h||h==='T'||h==='F')return false;const c=carsOf(k);return c.length===TEN[h]&&c.every(n=>Number.isInteger(n)&&n>=1&&n<=9)&&new Set(c).size===c.length&&keyHou(h,c)===k};
// 結果のページから読んだ払戻（方式ごとの [組の車番, 円]）を、記録の形 [[組, 円], …] にする。3連複は別に記録しているので入れない。読めない値・同じ組は入れない
export function haraiOf(list){const out=new Map();for(const [h,cars,yen] of list||[]){if(h==='R'||!TEN[h]||cars.length!==TEN[h]||new Set(cars).size!==cars.length||!cars.every(n=>n>=1&&n<=18)||!(yen>=100)||!Number.isInteger(yen))continue;const k=keyHou(h,cars);if(!out.has(k))out.set(k,yen)}return [...out]}
// 払戻が、着順と合っているか（ちがうレースの払戻を取り違えないため）。1つでも合わなければ false
export const haraiOk=(pays,O,fuku=3)=>O.length<3||pays.every(([k])=>ataru(k,O,houOf(k)==='F'?3:fuku));
// 結果と、買った組を照合する（7.0.0）。結果：3連複は k・pay（同着は wins）、ほかの方式は pays（[[組, 円], …]）
//  known：その方式の払戻が結果に書いてあるか。無いときは、着順で外れと分かるものだけを数え、分からないものは「まだ分からない」とする（外れにはしない）
//  refund（競艇・競馬）：欠場・取消の艇や馬が入った組は、買ったお金がそのまま戻る（当たりには数えない）
export function seisan(res,tickets){
  //  7.2.0：表を作らずに、1組ずつ探す（画面を開くたびに、全部のレースで何回も使うため。レースが何千になっても待たされないように）
  let back=0,hit=false,known=true;if(!res||!tickets)return {hit,back,known};
  const W=res.kind==='normal'?[res]:res.kind==='deadheat'?res.wins:[],P=res.pays||[],rf=res.refund,ari=W.length+P.length>0;
  for(const t of tickets){const k=t.k;let pay=null;for(const x of P)if(x[0]===k){pay=x[1];break}if(pay==null)for(const x of W)if(x.k===k)pay=+x.pay;
    if(pay!=null){hit=true;back+=pay}else if(rf?.length&&ari&&carsOf(k).some(n=>rf.includes(n)))back+=100;
    else if(ari){const h=houOf(k),O=san3(res);if(hasHou(W,P,h)){if(O&&(h==='W'&&ataru(k,O)||h==='F'&&(O.slice(0,2).includes(carsOf(k)[0])||(res.finish||[]).filter(f=>/^\d+$/.test(String(f?.rank))).length>=8&&O.includes(carsOf(k)[0]))))known=false}else if(!O||ataru(k,O))known=false}}
  return {hit,back,known};
}
const hasHou=(W,P,h)=>P.some(x=>houOf(x[0])===h)||W.some(x=>houOf(x.k)===h);
// 1着から3着までの番号（同着などで、1・2・3 がそろわないときは null）
function san3(res){const f=(res.finish||[]).filter(f=>/^\d+$/.test(String(f?.rank))).sort((a,b)=>+a.rank-+b.rank);return f.length>=3&&[0,1,2].every(i=>+f[i].rank===i+1)?f.slice(0,3).map(f=>+f.n):null}
// 同じ確定結果で、欠けていた方式の払戻だけを補う。既存金額・着順と矛盾するページは採用しない。
const topOf=r=>{const a=(r?.finish||[]).filter(f=>/^\d+$/.test(String(f.rank))).sort((a,b)=>+a.rank-+b.rank);return a.length>=3&&[0,1,2].every(i=>+a[i].rank===i+1)&&!a.slice(3).some(f=>+f.rank<=3)?a.slice(0,3).map(f=>+f.n):null};
export function verifiedPayoutAdd(old,next){
 if(old?.kind!=='normal'||next?.kind!=='normal'||old.k!==next.k||+old.pay!==+next.pay||!(old.pay>=100))return [];
 const O=topOf(next),prev=topOf(old);if(!O||new Set(O).size!==3||keyHou('R',O)!==old.k||prev&&prev.join('|')!==O.join('|'))return [];
 const got=new Map(old.pays||[]),out=new Map();
 for(const item of next.pays||[]){if(!Array.isArray(item)||item.length!==2)return [];const [k,p]=item,h=houOf(k),cars=carsOf(k);
   if(h==='R'||!TEN[h]||cars.length!==TEN[h]||new Set(cars).size!==cars.length||!cars.every(n=>Number.isInteger(n)&&n>=1&&n<=18)||keyHou(h,cars)!==k||!Number.isInteger(p)||p<100||!ataru(k,O)||got.has(k)&&got.get(k)!==p||out.has(k)&&out.get(k)!==p)return [];
   if(!got.has(k))out.set(k,p);
 }return [...out];
}
// 文字の並び（「2車単 1-5 350円 (2)　ワイド 1=2 110円 1=5 160円 …」）から、方式ごとの組と金額を拾う（競輪。結果のページと、貼り付けた結果）。枠の方式は使わない
const LAB={'2車複':'Q','2車単':'E',ワイド:'W','3連単':'S'};
export function haraiText(text){
  const L=[],T=String(text||'').normalize('NFKC');for(const m of T.matchAll(/(2枠複|2枠単|2車複|2車単|ワイド|3連複|3連勝複式|3連単)((?:(?!2枠複|2枠単|2車複|2車単|ワイド|3連複|3連勝複式|3連単|■)[\s\S])*)/g)){const h=LAB[m[1]];if(h)for(const e of m[2].matchAll(/([1-9])\s*[-=ー−]\s*([1-9])(?:\s*[-=ー−]\s*([1-9]))?\s+?([\d,]+)\s*円/g))L.push([h,[e[1],e[2],e[3]].filter(Boolean).map(Number),+e[4].replace(/,/g,'')])}
  return haraiOf(L);
}
