// 指針Ver.6：36のエンジン。どれも「3連複の全組それぞれが来る確率」を出す。どのエンジンをどれだけ信じるかは meta.mjs が結果から決める。
// 6.0.0：36のエンジンは、どれも市場（オッズ・人気・票数）を使わない（利用者の指示「予想から、市場を取り除く。」）。
//   5.17.1までの市場を使う12エンジン（重み0で計算だけしていた）を外し、市場を使わない新しい9エンジンを入れた。
//   新しい9エンジンは、初めは予想に使わない（cfg.use に入っていない）。学習のループが「使い始める」案として、これまでの記録で選別し、その後の新しい結果で確かめてから使う。
// 市場は、買うかどうかを決める側（区分・帯・買う基準・期待値・取りガミ防止）と、予想の確かさを比べる物差しにだけ使う。
// 入力項目：①出走表の項目 ②①から派生する項目 ③学習データの項目 ④外部の項目（競輪場・天候・風）。
import {comboSet,normalize,floor,trioFromStrength,trioFromTop3,zscores,entropyRatio} from './combos.mjs';
import {venueOf,bankClass,straightClass} from './venues.mjs';
import {extrasOf,voteClass,dayClass} from './extras.mjs';
import {StatModel,PREF} from './stat.mjs';
import {KAU} from './closing.mjs';

// 競技ごとの部品（6.45.0）：本体は1つで、競輪とオートの両方を動かす。オートの36エンジンと材料は auto/enjin.mjs が、ここに登録する。
//  レース（race.sport）と予想の値（cfg.sport）の印で選ぶ。印が無ければ競輪。部品：engines・defaults・stats（統計の模型）・prepare（材料）・remember（結果で覚える）・rate（払い戻される割合）
export const SPORTS=new Map();
export const sportOf=x=>{if(!x?.sport)return null;const S=SPORTS.get(x.sport);if(!S)throw Error('この競技の部品が入っていません：'+x.sport);return S};
// 本体が作る文の、競技ごとの言葉（6.65.0）：no＝数え方、hito＝入れなかった番号の呼び方、hyo＝表の名前、kie＝出られなくなった人
//  前は、競艇や競馬の説明でも「6車の出走表」「2車一致」「入れなかった車」と出ていた
export const kotobaOf=x=>({no:'車',hito:'車',hyo:'出走表',kie:'欠車',...(sportOf(x)?.kotoba||{})});
export const enginesOf=x=>sportOf(x)?.engines||engines;
export const defaultsOf=x=>sportOf(x)?.defaults||defaults;
export const defaults=Object.freeze({
  // ルールで動くエンジンの効きの強さ（変数。学習のループが試して、良ければ候補に加える）
  beta:{7:1.2,8:1,9:1,11:.8,12:1,13:1,14:1,16:1,17:.7,18:.5,32:.8,33:.5},
  smooth:4,      // 学習データの補正をどれだけ控えめにするか（件数換算）
  lineBonus:.5,  // 同じラインの2車が組に入るときの上乗せ
  meta:{},       // メタループの変数（空なら meta.mjs の初期値）。学習のループが変えて試す
  gamma:{lo:.8,hi:2,step:.05,min:20}, // 人気薄の過大評価の補正 γ の候補の範囲と刻み、使い始める件数
  sharpen:{},    // エンジンそれぞれの確信の強さ（出した確率を何乗するか。無ければ1）。学習のループが1つずつ試す
  // 統計の模型（5.16.0、stat.mjs）：事前の強さ（重みを0にどれだけ引き寄せるか）を3通り持ち、それぞれを1つのエンジンにする。
  // 初めの値は5.16.0で10・30・100（207R）、6.21.0で1・10・100（450R。記録が増えて、もっとゆるくしても当てはめ過ぎなくなった）。学習のループが新しい結果で直す
  stat:{lams:[1,10,100],lam2:5,lamT:20,newton:3,depth:99},
  comb:KAU,      // 買う側の見込みの変数（6.21.0、closing.mjs）。予想には関わらない。学習のループが「見込みの回収率」で比べて動かす
  // 着順の読み（7.5.0で変数にした。hou.mjs）：3人の中の、だれが1着・2着かの学び方。学習のループが、着順まで含めた外れ具合で比べて動かす
  //  gamma：統計の模型の順番を、どれだけ信じるか　lamJ：選手の材料・lamL：ラインの前後・lamB：先頭のバックの回数の、控えめさ　sen：先頭のバックの回数を使うか（1＝使う）
  //  本物の記録 1,046レースで、gamma .9〜1.5・lamJ 30〜1000・lamL 1〜30 を比べて、どれも今の値より良くならなかった
  jun:{gamma:1.2,lamJ:100,lamL:4,lamB:20,sen:1},
  // 予想に使うエンジンの番号（変数）。初めは36個全部（6.21.0）。学習のループが1つずつ「使うのをやめる／使い始める」を試す
  use:null,
  // エンジンの中の数（6.3.0で変数にした。初めの値は前と同じなので、予想は変わらない）。学習のループが1つずつ試す
  k:{floor:.01,       // どのエンジンも、全組にこれだけは確率を残す（均等に混ぜる割合）
     capTop3:.97,     // 学習で出す「3着内の確率」の上限
     top3Floor10:.02, // 3連対率が0の選手に残す3着内の確率（エンジン10）
     lineSize13:1.5,  // ラインの人数1人ぶんの上乗せ（エンジン13）
     solo14:3,notNige14:2,     // 単騎・先頭が自力でないときの差し引き（エンジン14）
     jiriki16:5,prior16:.5,    // 自力の度合いの効きと、件数が少ないときの控えめさ（エンジン16）
     prior17:1,       // 位置取り（S・B）の件数が少ないときの控えめさ（エンジン17）
     consTop36:10,consPow36:2, // 合意を数える上位の組の数と、合意の強め方（エンジン36）
     selfBands:10},   // 予想の自己較正の帯の数（エンジン1〜3・5）
  engineSet:6    // エンジンの番号の並び（6＝6.0.0の36エンジン）。古い記録の値を読むときの目印
});
// 5.17.1まで市場を使っていた番号と、統計の模型の番号の移り先（古い記録の「確信の強さ」「効き」を、6.0.0の番号に読み替える）
export const OLD_MARKET_IDS=Object.freeze([1,2,3,4,5,6,19,20,29,30,31,35]);
export const ID_MOVE=Object.freeze({37:30,38:31,39:35});
export const ENGINE_SET=6;
export function migrate(cfg){
  if(!cfg||cfg.engineSet===ENGINE_SET)return cfg;
  const c=structuredClone(cfg),mv=o=>{const out={};for(const [k,v] of Object.entries(o||{})){const id=+k;if(OLD_MARKET_IDS.includes(id))continue;out[ID_MOVE[id]??id]=v}return out};
  c.sharpen=mv(c.sharpen);c.beta=mv(c.beta);delete c.pop;c.engineSet=ENGINE_SET;
  return c;
}
// 以前に採用された値に、新しく増えた変数の初期値を足す（古い記録もそのまま使える）。
// 買う側の変数：今ある名前だけを受け取る（6.19.0までの tan・flow は、式を作り直したので使わない）
const combOf=c=>Object.fromEntries(Object.entries(defaults.comb).map(([k,v])=>[k,c?.[k]!==undefined?structuredClone(c[k]):structuredClone(v)]));
export const withDefaults=raw=>{const cfg=migrate(raw),defaults=defaultsOf(cfg);return {...structuredClone(defaults),...structuredClone(cfg||{}),k:{...defaults.k,...(cfg?.k||{})},beta:{...defaults.beta,...(cfg?.beta||{})},meta:{...defaults.meta,...(cfg?.meta||{})},gamma:{...defaults.gamma,...(cfg?.gamma||{})},stat:{...defaults.stat,...(cfg?.stat||{})},comb:combOf(cfg?.comb),...(defaults.jun?{jun:{...defaults.jun,...(cfg?.jun||{})}}:{}),sharpen:{...(cfg?.sharpen||{})},use:useOf(cfg),engineSet:ENGINE_SET}};

// 学習データ（③）：結果が出たレースから、項目ごとに「実際に3着以内に入った数」と「基準の数」をためる。
export class Memory{
  constructor(){this.t=new Map();this.races=0}
  add(key,hit,base){const e=this.t.get(key)||{h:0,b:0,n:0};e.h+=hit;e.b+=base;e.n++;this.t.set(key,e)}
  // 実際÷基準 の比。件数が少ないうちは prior に近い値になる（過学習を防ぐ）。
  ratio(key,k,prior=1){const e=this.t.get(key);return e?(e.h+k*prior)/(e.b+k):prior}
  toJSON(){return {races:this.races,keys:this.t.size}}
  copy(){const c=new Memory();c.races=this.races;for(const [k,e] of this.t)c.t.set(k,{h:e.h,b:e.b,n:e.n});if(this.stats)c.stats=this.stats.map(S=>S.copy());return c}
}

const STYLE=s=>s==='逃'?'逃':s==='追'?'追':s==='両'?'両':'他';
const windClass=w=>w==null?'不明':w<2?'弱':w<4?'中':'強';
const skyClass=s=>!s||s==='不明'?'不明':/雨|雪/.test(s)?'雨':s;

export function context(race,weather){
  const riders=race.riders,nums=riders.map(r=>r.n),{combos,keys}=comboSet(nums);
  // オッズの無いレース（6.44.0。レースの前にはオッズを読まない）：どの組も同じとして、入れ物だけを作る。予想はオッズを見ない（marketFree で確かめている）
  const none=!race.odds?.length,oddsMap=new Map((race.odds||[]).map(o=>[o.k,o.odds]));
  const odds=none?keys.map(()=>keys.length):keys.map(k=>oddsMap.get(k));
  if(odds.some(v=>!(v>=1)))throw Error('全組のオッズがそろっていません。');
  const pm=normalize(odds.map(o=>1/o));
  const marg=new Map(nums.map(n=>[n,0]));
  combos.forEach((c,i)=>{for(const n of c)marg.set(n,marg.get(n)+pm[i])});
  const order=[...pm.keys()].sort((a,b)=>pm[b]-pm[a]);
  const rank=new Int32Array(pm.length),cum=new Float64Array(pm.length);
  let acc=0;order.forEach((i,r)=>{rank[i]=r+1;cum[i]=acc;acc+=pm[i]});
  const decile=Array.from(pm,(p,i)=>Math.min(9,Math.floor(10*(cum[i]+p/2))));
  const byRank=(f,desc=true)=>{const s=[...riders].sort((a,b)=>{const x=f(a),y=f(b);if(x==null&&y==null)return a.n-b.n;if(x==null)return 1;if(y==null)return -1;return desc?y-x:x-y});return new Map(s.map((r,i)=>[r.n,i+1]))};
  const S=sportOf(race),venue=S?null:venueOf(race.venue),ex=extrasOf(race);
  const ctx={race,weather,riders,nums,combos,keys,odds,none,pm,marg,rank,cum,decile,field:nums.length,votes:ex.votes,
    tagsBase:{vote:voteClass(ex.votes),day:dayClass(ex.day)},
    marketRank:byRank(r=>marg.get(r.n)),scoreRank:byRank(r=>r.score),venue,
    bank:S?null:bankClass(venue),straight:S?null:straightClass(venue),...(S?{rate:S.rate}:{}),
    sky:skyClass(weather?.sky),wind:windClass(weather?.wind),h:entropyRatio(pm),
    // 1番人気の配当（6.7.0）：いちばん低いオッズ×100円。区分の物差し（区分・配当・オッズを同じ「円」でつなぐ）
    fav:Math.round(100*odds.reduce((a,b)=>Math.min(a,b),Infinity))};
  S?.prepare?.(ctx);return ctx;
}

const strengthFrom=(ctx,f,beta)=>{const z=zscores(ctx.riders,f);return new Map(ctx.nums.map(n=>[n,Math.exp(beta*z.get(n))]))};
export const pl=(ctx,f,beta)=>trioFromStrength(strengthFrom(ctx,f,beta),ctx.combos);
const sameLine=(ctx,c)=>{const by=new Map(ctx.riders.map(r=>[r.n,r.line]));let k=0;for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)if(by.get(c[i])!=null&&by.get(c[i])===by.get(c[j]))k++;return k};
// 選手ごとの学習済みの比 → 3着内の見込み → 組の確率
export const learnedRider=(ctx,mem,cfg,keyOf,base=r=>3/ctx.field,prior=()=>1)=>trioFromTop3(new Map(ctx.riders.map(r=>[r.n,Math.min(cfg.k.capTop3,base(r)*mem.ratio(keyOf(r),cfg.smooth,prior(r)))])),ctx.combos);

// 仕上げの直し（6.58.0）：全部のエンジンを合わせた後の予想で、組の形（競輪＝同じラインの車の数など）ごとに、見込みと実際のずれを直す。
//  cfg.shapeK＝直しの控えめさ（レースの数。大きいほど、ゆっくり直す）。無い・0＝使わない（初めの値）。使うかどうかは、学習のループが結果で決める
//  きっかけ：12/29、競輪の本物の789レースで「同じラインの3車」が見込み148回・実際182回。先のレースだけで直すと外れ具合は減るが、まだ偶然と見分けられないので、見張るだけにしてある
const shapeKeys=c=>{const Sp=sportOf(c.race);return Sp?Sp.shapes(c):shapesOf(c)};
export function shapeFix(c,q,mem,cfg){
  if(!(cfg.shapeK>0))return null;const S=shapeKeys(c);return normalize(Array.from(q,(p,i)=>p*mem.ratio('Z|'+S[i],cfg.shapeK)));
}
export function shapeLearn(c,q,mem,cfg,y){
  if(!(cfg.shapeK>0)||y<0)return;const S=shapeKeys(c),m=new Map();q.forEach((p,i)=>m.set(S[i],(m.get(S[i])||0)+p));for(const [k,p] of m)mem.add('Z|'+k,k===S[y]?1:0,p);
}
// 結果が出たレースを学習データに加える（どのエンジンも、予想時点より前の結果しか使わない）。
export function remember(mem,ctx,winKey,finish){
  const Sp=sportOf(ctx.race);
  for(const S of mem.stats||[])S.update(ctx,winKey,finish);
  const top=new Set(winKey.split('-').map(Number)),base=3/ctx.field,win=ctx.keys.indexOf(winKey);
  const add=(k,hit,b=base)=>mem.add(k,hit,b);
  if(Sp){Sp.remember(ctx,top,add);selfLearn(mem,ctx,win,Sp.shapes(ctx),add);mem.races++;return}
  const roles=rolesOf(ctx),gap=gapOf(ctx),stable=stableRank(ctx),home=homeOf(ctx);
  for(const r of ctx.riders){
    const hit=top.has(r.n)?1:0,st=STYLE(r.style),pos=r.linePos==null?'不明':Math.min(r.linePos,3)+'|'+Math.min(r.lineSize??0,3);
    add('21|'+ctx.scoreRank.get(r.n),hit);
    add('22|'+r.mark,hit);
    add('23|'+r.cls+'|'+st,hit);
    add('24|'+pos,hit);
    add('25|'+ctx.bank+'|'+st,hit);
    add('26|'+ctx.straight+'|'+st,hit);
    add('27|'+ctx.wind+'|'+st,hit);
    add('28|'+ctx.sky+'|'+(r.linePos==null?'不明':Math.min(r.linePos,3)),hit);
    // 6.0.0の新しいエンジンの学習データ
    add('D|'+roles.get(r.n)+'|'+ctx.bank,hit);
    add('G|'+gapClass(gap,r),hit);
    add('S|'+ctx.race.grade+'|'+ctx.field+'|'+ctx.scoreRank.get(r.n),hit);
    add('H|'+home(r)+'|'+(r.linePos==null?'不明':Math.min(r.linePos,3)),hit);
    add('F|'+stable.get(r.n),hit);
  }
  selfLearn(mem,ctx,win,shapesOf(ctx),add);
  mem.races++;
}
// 組の学習データ（予想の自己較正・組の形）：市場ではなく、統計の模型の予想（予想の時点の値）を基準にする
function selfLearn(mem,ctx,win,shapes,add){
  const b=ctx.base;
  if(b&&win>=0){
    const mass=new Map(),hitKey=new Set();
    const put=(k,p,i)=>{mass.set(k,(mass.get(k)||0)+p);if(i===win)hitKey.add(k)};
    b.q.forEach((p,i)=>{const d=b.dec[i];put('C1|'+d,p,i);put('C2|'+ctx.race.venue+'|'+d,p,i);put('C3|'+ctx.race.grade+'|'+ctx.field+'|'+d,p,i);put('K|'+shapes[i],p,i)});
    for(const [k,m] of mass)add(k,hitKey.has(k)?1:0,m);
  }
}

// ── 6.0.0の新しいエンジンの部品（どれも出走表・学習・外部だけ。市場は使わない）
// 予想の自己較正の基準：統計の模型（中くらい）の予想。全組を予想の高い順に並べ、確率の合計で10の帯に分ける（全数と割合）
export const statQ=(c,m,cfg,i)=>{c.sq||(c.sq=[]);return c.sq[i]||(c.sq[i]=statOf(m,cfg,i).probs(c).q)};
export function baseOf(c,m,cfg){
  if(c.base)return c.base;
  const q=statQ(c,m,cfg,1),order=[...q.keys()].sort((a,b)=>q[b]-q[a]||a-b),dec=new Int32Array(q.length),N=Math.max(1,Math.round(cfg.k.selfBands));
  let acc=0;for(const i of order){dec[i]=Math.min(N-1,Math.floor(N*(acc+q[i]/2)));acc+=q[i]}
  return c.base={q,dec};
}
// 展開の読み：主導ライン＝2車以上のラインの先頭のうち、逃げとBの回数の合計が最も多い車（同じなら得点の高い車）のライン
function rolesOf(c){
  if(c.roles)return c.roles;
  const heads=c.riders.filter(r=>r.linePos===1&&(r.lineSize??0)>=2).sort((a,b)=>((b.nige??0)+(b.B??0))-((a.nige??0)+(a.B??0))||(b.score??0)-(a.score??0)||a.n-b.n);
  const lead=heads[0]?.line;
  return c.roles=new Map(c.riders.map(r=>[r.n,r.linePos==null||lead==null?'不明':r.linePos===0?'単騎':(r.line===lead?'主導':'他')+(r.linePos===1?'の先頭':r.linePos===2?'の番手':'の3番手')]));
}
// 組の形：同じラインの2車の数・ラインの先頭の数・単騎の数
function shapesOf(c){
  if(c.shapes)return c.shapes;
  const by=new Map(c.riders.map(r=>[r.n,r]));
  return c.shapes=c.combos.map(x=>{let pairs=0,heads=0,solo=0;
    for(let i=0;i<3;i++){const r=by.get(x[i]);if(r.linePos===1)heads++;if(r.linePos===0)solo++;
      for(let j=i+1;j<3;j++){const s=by.get(x[j]);if(r.line!=null&&r.line===s.line)pairs++}}
    return pairs+'|'+heads+'|'+solo});
}
// 得点の断層：得点を高い順に並べ、隣どうしの差がいちばん大きい所で上と下に分ける
function gapOf(c){
  if(c.gap!==undefined)return c.gap;
  const s=c.riders.map(r=>r.score).filter(x=>x!=null).sort((a,b)=>b-a);
  if(s.length<2)return c.gap=null;
  let best=-1,at=1;for(let i=1;i<s.length;i++){const d=s[i-1]-s[i];if(d>best){best=d;at=i}}
  return c.gap={cut:s[at-1],count:at};
}
const gapClass=(g,r)=>g==null||r.score==null?'不明':(r.score>=g.cut?'上':'下')+'|'+g.count;
// 着の安定度：近走で3着以内に入った割合の、レースの中の順位（同じなら近走の平均の着が良い方。近走が無い車は最後）
function stableRank(c){
  if(c.stable)return c.stable;
  const v=r=>{const a=(r.recent||[]).filter(n=>n>0);return a.length?{s:a.filter(n=>n<=3).length/a.length,f:a.reduce((x,y)=>x+y,0)/a.length}:null};
  const list=c.riders.map(r=>({n:r.n,v:v(r)})).sort((a,b)=>a.v==null&&b.v==null?a.n-b.n:a.v==null?1:b.v==null?-1:b.v.s-a.v.s||a.v.f-b.v.f||a.n-b.n);
  return c.stable=new Map(list.map((x,i)=>[x.n,x.v==null?'不明':i+1]));
}
// 地元：競輪場の都道府県と、選手の府県が同じか（地区は、選手の地区と競輪場の地区の分け方が資料で一致しないため使わない）
function homeOf(c){const v=PREF[c.race.venue]||PREF[c.venue?.name];return r=>v&&r.pref&&String(r.pref).slice(0,2)===v?'地元':'地元外'}
export const selfCal=(c,m,cfg,key,prior)=>{const b=baseOf(c,m,cfg);return normalize(Array.from(b.q,(p,i)=>p*m.ratio(key(i,b.dec[i]),cfg.smooth,prior?prior(b.dec[i]):1)))};
// 5.17.1のエンジン36（エンジンの合意）が見ていたエンジン。番号の並びが変わっても、合意の中身は変えない
const CONSENSUS=new Set([7,8,9,10,11,12,13,14,15,16,17,18,21,22,23,24,25,26,27,28,32,33]);

export const engines=[
  // A 予想の自己較正（6.0.0）：統計の模型の予想を、帯ごとに「実際にどれだけ来たか」で直す（グレード別・車立別・競輪場別）
  {id:1,group:'較正',name:'予想の自己較正（全体）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C1|'+d)},
  {id:2,group:'較正',name:'予想の自己較正（競輪場ごと）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C2|'+c.race.venue+'|'+d,d=>m.ratio('C1|'+d,cfg.smooth))},
  {id:3,group:'較正',name:'予想の自己較正（グレード・車立ごと）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C3|'+c.race.grade+'|'+c.field+'|'+d,d=>m.ratio('C1|'+d,cfg.smooth))},
  // B 展開（6.0.0）：ラインの並びから主導ラインを読み、役割ごとの3着内の割合を学ぶ／組の形ごとの来やすさを学ぶ
  {id:4,group:'展開',name:'展開の読み（主導ライン）',run:(c,m,cfg)=>{const R=rolesOf(c);return learnedRider(c,m,cfg,r=>'D|'+R.get(r.n)+'|'+c.bank)}},
  {id:5,group:'展開',name:'組の形（ライン・先頭・単騎）',run:(c,m,cfg)=>{const b=baseOf(c,m,cfg),S=shapesOf(c);return normalize(Array.from(b.q,(p,i)=>p*m.ratio('K|'+S[i],cfg.smooth)))}},
  {id:6,group:'選手',name:'得点の断層',run:(c,m,cfg)=>{const g=gapOf(c);return learnedRider(c,m,cfg,r=>'G|'+gapClass(g,r))}},
  // C 選手の力（①）
  {id:7,group:'選手',name:'競走得点',run:(c,m,cfg)=>pl(c,r=>r.score,cfg.beta[7])},
  {id:8,group:'選手',name:'勝率',run:(c,m,cfg)=>pl(c,r=>r.win,cfg.beta[8])},
  {id:9,group:'選手',name:'2連対率',run:(c,m,cfg)=>pl(c,r=>r.top2,cfg.beta[9])},
  {id:10,group:'選手',name:'3連対率',run:(c,m,cfg)=>trioFromTop3(new Map(c.riders.map(r=>[r.n,r.top3==null?3/c.field:Math.max(cfg.k.top3Floor10,r.top3/100)])),c.combos)},
  {id:11,group:'選手',name:'級班',run:(c,m,cfg)=>pl(c,r=>r.clsRank,cfg.beta[11])},
  {id:12,group:'選手',name:'予想の印',run:(c,m,cfg)=>pl(c,r=>r.mark,cfg.beta[12])},
  // D 出走表から派生（②）
  {id:13,group:'派生',name:'ラインの総合力',run:(c,m,cfg)=>{
    const by=new Map();for(const r of c.riders){const k=r.line??'単'+r.n;by.set(k,[...(by.get(k)||[]),r])}
    const mean=a=>{const v=a.map(r=>r.score).filter(x=>x!=null);return v.length?v.reduce((s,x)=>s+x,0)/v.length:null};
    return pl(c,r=>{const g=by.get(r.line??'単'+r.n),v=mean(g);return v==null?null:v+cfg.k.lineSize13*(g.length-1)},cfg.beta[13])}},
  {id:14,group:'派生',name:'ライン先頭の自力',run:(c,m,cfg)=>{
    const head=new Map(c.riders.filter(r=>r.linePos===1).map(r=>[r.line,r]));
    return pl(c,r=>{const h=head.get(r.line);if(!h||r.lineSize<2)return r.score==null?null:r.score-cfg.k.solo14;return /逃|両/.test(h.style)?h.score:h.score-cfg.k.notNige14},cfg.beta[14])}},
  {id:15,group:'派生',name:'ライン内の組',run:(c,m,cfg)=>{const b=pl(c,r=>r.score,cfg.beta[7]);return normalize(c.combos.map((x,i)=>b[i]*(1+cfg.lineBonus*sameLine(c,x))))}},
  {id:16,group:'派生',name:'自力の度合い',run:(c,m,cfg)=>pl(c,r=>{const t=(r.nige??0)+(r.makuri??0),a=t+(r.sashi??0)+(r.marker??0),p=cfg.k.prior16;return r.score==null?null:r.score+cfg.k.jiriki16*((t+p)/(a+2*p)-.5)},cfg.beta[16])},
  {id:17,group:'派生',name:'位置取り（S・B）',run:(c,m,cfg)=>pl(c,r=>r.S==null?null:(r.S+r.B)/(r.starts+cfg.k.prior17),cfg.beta[17])},
  {id:18,group:'派生',name:'ギア倍数',run:(c,m,cfg)=>pl(c,r=>r.gear,cfg.beta[18])},
  // E 学習データ（③）
  {id:19,group:'学習',name:'グレード・車立ごとの得点順位',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'S|'+c.race.grade+'|'+c.field+'|'+c.scoreRank.get(r.n),undefined,r=>m.ratio('21|'+c.scoreRank.get(r.n),cfg.smooth))},
  {id:20,group:'外部',name:'地元と位置',run:(c,m,cfg)=>{const h=homeOf(c);return learnedRider(c,m,cfg,r=>'H|'+h(r)+'|'+(r.linePos==null?'不明':Math.min(r.linePos,3)))}},
  {id:21,group:'学習',name:'得点順位',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'21|'+c.scoreRank.get(r.n))},
  {id:22,group:'学習',name:'印ごとの成績',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'22|'+r.mark)},
  {id:23,group:'学習',name:'級班と脚質',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'23|'+r.cls+'|'+STYLE(r.style))},
  {id:24,group:'学習',name:'ラインの位置',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'24|'+(r.linePos==null?'不明':Math.min(r.linePos,3)+'|'+Math.min(r.lineSize??0,3)))},
  // F 外部（④）
  {id:25,group:'外部',name:'周長と脚質',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'25|'+c.bank+'|'+STYLE(r.style))},
  {id:26,group:'外部',name:'直線の長さと脚質',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'26|'+c.straight+'|'+STYLE(r.style))},
  {id:27,group:'外部',name:'風と脚質',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'27|'+c.wind+'|'+STYLE(r.style))},
  {id:28,group:'外部',name:'天候とラインの位置',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'28|'+c.sky+'|'+(r.linePos==null?'不明':Math.min(r.linePos,3)))},
  {id:29,group:'独自',name:'着の安定度',run:(c,m,cfg)=>{const S=stableRank(c);return learnedRider(c,m,cfg,r=>'F|'+S.get(r.n))}},
  // G 統計（5.16.0）：出走表の項目と過去の着順から、順位ロジットとベイズの逐次更新で学ぶ（5.17.1までの37〜39番）
  {id:30,group:'統計',name:'統計の模型（細かめ）',run:(c,m,cfg)=>statQ(c,m,cfg,0)},
  {id:31,group:'統計',name:'統計の模型（中くらい）',run:(c,m,cfg)=>statQ(c,m,cfg,1)},
  // H 独自
  {id:32,group:'独自',name:'直近の勢い',run:(c,m,cfg)=>pl(c,r=>r.form==null?null:-r.form,cfg.beta[32])},
  {id:33,group:'独自',name:'若さ',run:(c,m,cfg)=>pl(c,r=>r.age?-r.age:null,cfg.beta[33])},
  {id:34,group:'独自',name:'全組均等',run:c=>normalize(new Float64Array(c.combos.length).fill(1))},
  {id:35,group:'統計',name:'統計の模型（控えめ）',run:(c,m,cfg)=>statQ(c,m,cfg,2)},
  {id:36,group:'独自',name:'エンジンの合意',run:(c,m,cfg,done)=>{
    const count=new Float64Array(c.combos.length);
    const T=Math.max(1,Math.round(cfg.k.consTop36));
    for(const [id,p] of done)if(CONSENSUS.has(id)){const top=[...p.keys()].sort((a,b)=>p[b]-p[a]).slice(0,T);for(const i of top)count[i]++}
    return normalize(Array.from(count,x=>1+x**cfg.k.consPow36))}}
];

// 統計の模型は学習データ（Memory）と一緒に持つ。変数（事前の強さなど）は cfg.stat から作る
export function newStats(cfg){const Sp=sportOf(cfg);if(Sp)return Sp.stats(cfg);const S={...defaults.stat,...(cfg?.stat||{})};return S.lams.map(lam=>new StatModel({...S,lam}))}
function statOf(m,cfg,i){if(!m.stats)m.stats=newStats(cfg);return sportOf(cfg)?m.stats[i]:m.stats[i]||m.stats[0]}
// 市場（オッズ・人気・票数）を使うエンジン。6.0.0から0個（36のエンジンは、どれも市場を使わない）
export const MARKET=new Set(engines.filter(e=>e.market).map(e=>e.id));
// 予想に使うエンジン（変数 cfg.use）。6.21.0から初めは36個全部（前は6.0.0で加えた9個を外していた）。重なる分・効かない分は、まとめて学ぶ重み（meta.mjs の Stack）が引く
export const DEFAULT_USE=Object.freeze(engines.map(e=>e.id));
export function useOf(cfg){const u=Array.isArray(cfg?.use)?[...new Set(cfg.use.map(Number))].filter(id=>enginesOf(cfg).some(e=>e.id===id)&&!MARKET.has(id)).sort((a,b)=>a-b):null;return u&&u.length?u:[...DEFAULT_USE]}
export const useMask=cfg=>{const u=new Set(useOf(cfg));return enginesOf(cfg).map(e=>u.has(e.id))};
// 5.17.1までに記録した予想（凍結）のエンジン番号は、その時の名前で出す（番号の並びが6.0.0で変わったため）
const OLD_NAMES={1:'市場そのまま',2:'本命寄りの市場',3:'穴寄りの市場',4:'選手別の市場評価',5:'2車の結びつき',6:'人気順だけ',19:'人気帯の当たりやすさ',20:'選手の人気順位',
  29:'競輪場ごとの人気帯',30:'グレード・車立の人気帯',31:'力と人気のずれ',35:'混戦の度合い',37:'統計の模型（細かめ）',38:'統計の模型（中くらい）',39:'統計の模型（控えめ）'};
export function engineName(id,version,sport=null){if(sport)return enginesOf({sport})[id-1]?.name||id+'番';const old=version&&parseInt(String(version),10)<6;return (old&&OLD_NAMES[id])||engines[id-1]?.name||id+'番'}

// 確信の強さ：出した確率を k 乗して、合計を1に直す（対数のまま）
const tsuyomeru=(l,k)=>{if(k===1)return l;let m=-Infinity;for(let i=0;i<l.length;i++){l[i]*=k;if(l[i]>m)m=l[i]}let z=0;for(let i=0;i<l.length;i++)z+=Math.exp(l[i]-m);z=m+Math.log(z);for(let i=0;i<l.length;i++)l[i]-=z;return l};
// 前に計算した36個の答え（確信の強さを掛ける前）から、案の値で仕上げる（7.6.0、学習のループの使い回し）
export const shiage=(raw,cfg,ids)=>{const N=raw.length/ids.length;return ids.map((id,i)=>tsuyomeru(raw.slice(i*N,(i+1)*N),cfg.sharpen?.[id]??1))};
// この値が同じなら、確信の強さを掛ける前の36個の答えは、いつも同じ（使うエンジン・まとめ方・着順の読み・買う側の値には、よらない）
export const genKey=({sharpen,use,meta,jun,comb,gamma,shapeK,...c})=>c;
// すべてのエンジンを動かし、対数の確率（エンジン×組）を返す。gen：確信の強さを掛ける前の答えも受け取りたいときの入れ物
export function runEngines(ctx,mem,cfg=defaults,gen=null){
  const done=new Map(),logs=[];
  for(const e of enginesOf(ctx.race)){
    const p=floor(e.run(ctx,mem,cfg,done),cfg.k.floor);
    done.set(e.id,p);const l=Float64Array.from(p,Math.log);gen?.push(Float64Array.from(l));
    logs.push(tsuyomeru(l,cfg.sharpen?.[e.id]??1));
  }
  return logs;
}
