// 36のエンジン。どれも「3連複の全組それぞれが来る確率」を出す。どのエンジンをどれだけ信じるかは meta.mjs が結果から決める。
// 5.14.0：予想から市場を取り除いた（利用者の指示）。オッズ・人気・票数を使うエンジン（market:true）は計算はするが、予想には使わない（重み0）。
// 市場は、買うかどうかを決める側（区分・帯・買う基準・期待値・取りガミ防止）と、予想の確かさを比べる物差しにだけ使う。
// 入力項目：①出走表の項目 ②①から派生する項目 ③学習データの項目 ④外部の項目（競輪場・天候・風）。
import {combosOf,keyOf,normalize,floor,trioFromStrength,trioFromTop3,zscores,entropyRatio} from './combos.mjs';
import {venueOf,bankClass,straightClass} from './venues.mjs';
import {extrasOf,voteClass,dayClass} from './extras.mjs';
import {StatModel} from './stat.mjs';

export const defaults=Object.freeze({
  // ルールで動くエンジンの効きの強さ（変数。探索ループが試して、良ければ候補に加える）
  beta:{7:1.2,8:1,9:1,11:.8,12:1,13:1,14:1,16:1,17:.7,18:.5,31:.8,32:.8,33:.5},
  smooth:4,      // 学習データの補正をどれだけ控えめにするか（件数換算）
  lineBonus:.5,  // 同じラインの2車が組に入るときの上乗せ
  pop:.8,        // 市場の順位だけを使うエンジンの減り方（5.14.0から予想に使わない）
  meta:{},       // メタループの変数（空なら meta.mjs の初期値）。探索ループが変えて試す
  gamma:{lo:.8,hi:2,step:.05,min:20}, // 人気薄の過大評価の補正 γ の候補の範囲と刻み、使い始める件数
  sharpen:{},    // エンジンそれぞれの確信の強さ（出した確率を何乗するか。無ければ1）。探索ループが1つずつ試す
  // 統計の模型（5.16.0、stat.mjs）：事前の強さ（重みを0にどれだけ引き寄せるか）を3通り持ち、それぞれを1つのエンジンにする。
  // 初めの値は12/16朝までの207Rで、それより前の結果だけで予想して比べた時に良かった範囲（10・30・100）。探索ループが新しい結果で直す
  stat:{lams:[10,30,100],lam2:5,lamT:20,newton:3,depth:99},
  comb:{lam:10}  // 買うための確率の組み合わせ（stat.mjs の Combiner）の事前の強さ
});
// 以前に採用された値に、新しく増えた変数の初期値を足す（古い記録もそのまま使える）。
export const withDefaults=cfg=>({...structuredClone(defaults),...structuredClone(cfg||{}),beta:{...defaults.beta,...(cfg?.beta||{})},meta:{...(cfg?.meta||{})},gamma:{...defaults.gamma,...(cfg?.gamma||{})},stat:{...defaults.stat,...(cfg?.stat||{})},comb:{...defaults.comb,...(cfg?.comb||{})},sharpen:{...(cfg?.sharpen||{})}});

// 学習データ（③）：結果が出たレースから、項目ごとに「実際に3着以内に入った数」と「基準の数」をためる。
export class Memory{
  constructor(){this.t=new Map();this.races=0}
  add(key,hit,base){const e=this.t.get(key)||{h:0,b:0,n:0};e.h+=hit;e.b+=base;e.n++;this.t.set(key,e)}
  // 実際÷基準 の比。件数が少ないうちは prior に近い値になる（過学習を防ぐ）。
  ratio(key,k,prior=1){const e=this.t.get(key);return e?(e.h+k*prior)/(e.b+k):prior}
  toJSON(){return {races:this.races,keys:this.t.size}}
}

const STYLE=s=>s==='逃'?'逃':s==='追'?'追':s==='両'?'両':'他';
const windClass=w=>w==null?'不明':w<2?'弱':w<4?'中':'強';
const skyClass=s=>!s||s==='不明'?'不明':/雨|雪/.test(s)?'雨':s;

export function context(race,weather){
  const riders=race.riders,nums=riders.map(r=>r.n),combos=combosOf(nums),keys=combos.map(keyOf);
  const oddsMap=new Map(race.odds.map(o=>[o.k,o.odds]));
  const odds=keys.map(k=>oddsMap.get(k));
  if(odds.some(v=>!(v>=1)))throw Error('全組のオッズがそろっていません。');
  const pm=normalize(odds.map(o=>1/o));
  const marg=new Map(nums.map(n=>[n,0]));
  combos.forEach((c,i)=>{for(const n of c)marg.set(n,marg.get(n)+pm[i])});
  const order=[...pm.keys()].sort((a,b)=>pm[b]-pm[a]);
  const rank=new Int32Array(pm.length),cum=new Float64Array(pm.length);
  let acc=0;order.forEach((i,r)=>{rank[i]=r+1;cum[i]=acc;acc+=pm[i]});
  const decile=Array.from(pm,(p,i)=>Math.min(9,Math.floor(10*(cum[i]+p/2))));
  const byRank=(f,desc=true)=>{const s=[...riders].sort((a,b)=>{const x=f(a),y=f(b);if(x==null&&y==null)return a.n-b.n;if(x==null)return 1;if(y==null)return -1;return desc?y-x:x-y});return new Map(s.map((r,i)=>[r.n,i+1]))};
  const venue=venueOf(race.venue),ex=extrasOf(race);
  return {race,weather,riders,nums,combos,keys,odds,pm,marg,rank,cum,decile,field:nums.length,votes:ex.votes,
    tagsBase:{vote:voteClass(ex.votes),day:dayClass(ex.day)},
    marketRank:byRank(r=>marg.get(r.n)),scoreRank:byRank(r=>r.score),venue,
    bank:bankClass(venue),straight:straightClass(venue),
    sky:skyClass(weather?.sky),wind:windClass(weather?.wind),h:entropyRatio(pm)};
}

const strengthFrom=(ctx,f,beta)=>{const z=zscores(ctx.riders,f);return new Map(ctx.nums.map(n=>[n,Math.exp(beta*z.get(n))]))};
const pl=(ctx,f,beta)=>trioFromStrength(strengthFrom(ctx,f,beta),ctx.combos);
const sameLine=(ctx,c)=>{const by=new Map(ctx.riders.map(r=>[r.n,r.line]));let k=0;for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)if(by.get(c[i])!=null&&by.get(c[i])===by.get(c[j]))k++;return k};
// 選手ごとの学習済みの比 → 3着内の見込み → 組の確率
const learnedRider=(ctx,mem,cfg,keyOf,base=r=>3/ctx.field)=>trioFromTop3(new Map(ctx.riders.map(r=>[r.n,Math.min(.97,base(r)*mem.ratio(keyOf(r),cfg.smooth))])),ctx.combos);
const learnedCombo=(ctx,mem,cfg,keyOf,prior=()=>1)=>normalize(Array.from(ctx.pm,(p,i)=>p*mem.ratio(keyOf(i),cfg.smooth,prior(i))));

// 結果が出たレースを学習データに加える（どのエンジンも、予想時点より前の結果しか使わない）。
export function remember(mem,ctx,winKey,finish){
  for(const S of mem.stats||[])S.update(ctx,winKey,finish);
  const top=new Set(winKey.split('-').map(Number)),base=3/ctx.field,win=ctx.keys.indexOf(winKey);
  const add=(k,hit,b=base)=>mem.add(k,hit,b);
  for(const r of ctx.riders){
    const hit=top.has(r.n)?1:0,st=STYLE(r.style),pos=r.linePos==null?'不明':Math.min(r.linePos,3)+'|'+Math.min(r.lineSize??0,3);
    add('20|'+ctx.marketRank.get(r.n),hit,ctx.marg.get(r.n));
    add('21|'+ctx.scoreRank.get(r.n),hit);
    add('22|'+r.mark,hit);
    add('23|'+r.cls+'|'+st,hit);
    add('24|'+pos,hit);
    add('25|'+ctx.bank+'|'+st,hit);
    add('26|'+ctx.straight+'|'+st,hit);
    add('27|'+ctx.wind+'|'+st,hit);
    add('28|'+ctx.sky+'|'+(r.linePos==null?'不明':Math.min(r.linePos,3)),hit);
  }
  const mass=new Float64Array(10);ctx.pm.forEach((p,i)=>mass[ctx.decile[i]]+=p);
  for(let d=0;d<10;d++){
    const hit=ctx.decile[win]===d?1:0;
    add('19|'+d,hit,mass[d]);
    add('29|'+ctx.race.venue+'|'+d,hit,mass[d]);
    add('30|'+ctx.race.grade+'|'+ctx.field+'|'+d,hit,mass[d]);
  }
  mem.races++;
}

export const engines=[
  // A 市場（オッズ）
  {id:1,market:true,group:'市場',name:'市場そのまま',run:c=>c.pm},
  {id:2,market:true,group:'市場',name:'本命寄りの市場',run:c=>normalize(Array.from(c.pm,p=>p**1.3))},
  {id:3,market:true,group:'市場',name:'穴寄りの市場',run:c=>normalize(Array.from(c.pm,p=>p**.7))},
  {id:4,market:true,group:'市場',name:'選手別の市場評価',run:c=>trioFromTop3(new Map(c.nums.map(n=>[n,c.marg.get(n)])),c.combos)},
  {id:5,market:true,group:'市場',name:'2車の結びつき',run:c=>{
    const pair=new Map();c.combos.forEach((x,i)=>{for(const [a,b] of [[x[0],x[1]],[x[0],x[2]],[x[1],x[2]]])pair.set(a+'-'+b,(pair.get(a+'-'+b)||0)+c.pm[i])});
    return normalize(c.combos.map(([a,b,d])=>Math.sqrt(pair.get(a+'-'+b)*pair.get(a+'-'+d)*pair.get(b+'-'+d))))}},
  {id:6,market:true,group:'市場',name:'人気順だけ',run:(c,m,cfg)=>normalize(Array.from(c.rank,r=>cfg.pop**(r-1)))},
  // B 選手の力（①）
  {id:7,group:'選手',name:'競走得点',run:(c,m,cfg)=>pl(c,r=>r.score,cfg.beta[7])},
  {id:8,group:'選手',name:'勝率',run:(c,m,cfg)=>pl(c,r=>r.win,cfg.beta[8])},
  {id:9,group:'選手',name:'2連対率',run:(c,m,cfg)=>pl(c,r=>r.top2,cfg.beta[9])},
  {id:10,group:'選手',name:'3連対率',run:c=>trioFromTop3(new Map(c.riders.map(r=>[r.n,r.top3==null?3/c.field:Math.max(.02,r.top3/100)])),c.combos)},
  {id:11,group:'選手',name:'級班',run:(c,m,cfg)=>pl(c,r=>r.clsRank,cfg.beta[11])},
  {id:12,group:'選手',name:'予想の印',run:(c,m,cfg)=>pl(c,r=>r.mark,cfg.beta[12])},
  // C 出走表から派生（②）
  {id:13,group:'派生',name:'ラインの総合力',run:(c,m,cfg)=>{
    const by=new Map();for(const r of c.riders){const k=r.line??'単'+r.n;by.set(k,[...(by.get(k)||[]),r])}
    const mean=a=>{const v=a.map(r=>r.score).filter(x=>x!=null);return v.length?v.reduce((s,x)=>s+x,0)/v.length:null};
    return pl(c,r=>{const g=by.get(r.line??'単'+r.n),v=mean(g);return v==null?null:v+1.5*(g.length-1)},cfg.beta[13])}},
  {id:14,group:'派生',name:'ライン先頭の自力',run:(c,m,cfg)=>{
    const head=new Map(c.riders.filter(r=>r.linePos===1).map(r=>[r.line,r]));
    return pl(c,r=>{const h=head.get(r.line);if(!h||r.lineSize<2)return r.score==null?null:r.score-3;return /逃|両/.test(h.style)?h.score:h.score-2},cfg.beta[14])}},
  {id:15,group:'派生',name:'ライン内の組',run:(c,m,cfg)=>{const b=pl(c,r=>r.score,cfg.beta[7]);return normalize(c.combos.map((x,i)=>b[i]*(1+cfg.lineBonus*sameLine(c,x))))}},
  {id:16,group:'派生',name:'自力の度合い',run:(c,m,cfg)=>pl(c,r=>{const t=(r.nige??0)+(r.makuri??0),a=t+(r.sashi??0)+(r.marker??0);return r.score==null?null:r.score+5*((t+.5)/(a+1)-.5)},cfg.beta[16])},
  {id:17,group:'派生',name:'位置取り（S・B）',run:(c,m,cfg)=>pl(c,r=>r.S==null?null:(r.S+r.B)/(r.starts+1),cfg.beta[17])},
  {id:18,group:'派生',name:'ギア倍数',run:(c,m,cfg)=>pl(c,r=>r.gear,cfg.beta[18])},
  // D 学習データ（③）
  {id:19,market:true,group:'学習',name:'人気帯の当たりやすさ',run:(c,m,cfg)=>learnedCombo(c,m,cfg,i=>'19|'+c.decile[i])},
  {id:20,market:true,group:'学習',name:'選手の人気順位',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'20|'+c.marketRank.get(r.n),r=>c.marg.get(r.n))},
  {id:21,group:'学習',name:'得点順位',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'21|'+c.scoreRank.get(r.n))},
  {id:22,group:'学習',name:'印ごとの成績',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'22|'+r.mark)},
  {id:23,group:'学習',name:'級班と脚質',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'23|'+r.cls+'|'+STYLE(r.style))},
  {id:24,group:'学習',name:'ラインの位置',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'24|'+(r.linePos==null?'不明':Math.min(r.linePos,3)+'|'+Math.min(r.lineSize??0,3)))},
  // E 外部（④）
  {id:25,group:'外部',name:'周長と脚質',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'25|'+c.bank+'|'+STYLE(r.style))},
  {id:26,group:'外部',name:'直線の長さと脚質',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'26|'+c.straight+'|'+STYLE(r.style))},
  {id:27,group:'外部',name:'風と脚質',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'27|'+c.wind+'|'+STYLE(r.style))},
  {id:28,group:'外部',name:'天候とラインの位置',run:(c,m,cfg)=>learnedRider(c,m,cfg,r=>'28|'+c.sky+'|'+(r.linePos==null?'不明':Math.min(r.linePos,3)))},
  {id:29,market:true,group:'外部',name:'競輪場ごとの人気帯',run:(c,m,cfg)=>learnedCombo(c,m,cfg,i=>'29|'+c.race.venue+'|'+c.decile[i],i=>m.ratio('19|'+c.decile[i],cfg.smooth))},
  {id:30,market:true,group:'外部',name:'グレード・車立の人気帯',run:(c,m,cfg)=>learnedCombo(c,m,cfg,i=>'30|'+c.race.grade+'|'+c.field+'|'+c.decile[i],i=>m.ratio('19|'+c.decile[i],cfg.smooth))},
  // F 独自
  {id:31,market:true,group:'独自',name:'力と人気のずれ',run:(c,m,cfg)=>{const zs=zscores(c.riders,r=>r.score),zm=zscores(c.riders,r=>c.marg.get(r.n));
    return trioFromTop3(new Map(c.nums.map(n=>[n,Math.min(.97,c.marg.get(n)*Math.exp(cfg.beta[31]*(zs.get(n)-zm.get(n))))])),c.combos)}},
  {id:32,group:'独自',name:'直近の勢い',run:(c,m,cfg)=>pl(c,r=>r.form==null?null:-r.form,cfg.beta[32])},
  {id:33,group:'独自',name:'若さ',run:(c,m,cfg)=>pl(c,r=>r.age?-r.age:null,cfg.beta[33])},
  {id:34,group:'独自',name:'全組均等',run:c=>normalize(new Float64Array(c.pm.length).fill(1))},
  {id:35,market:true,group:'独自',name:'混戦の度合い',run:c=>normalize(Array.from(c.pm,p=>p**(1-.5*c.h)))},
  {id:36,group:'独自',name:'エンジンの合意',run:(c,m,cfg,done)=>{
    const count=new Float64Array(c.pm.length);
    for(const [id,p] of done)if(id>=7&&id<=33&&!MARKET.has(id)){const top=[...p.keys()].sort((a,b)=>p[b]-p[a]).slice(0,10);for(const i of top)count[i]++}
    return normalize(Array.from(count,x=>1+x*x))}},
  // G 統計（5.16.0）：出走表の項目と過去の着順から、順位ロジットとベイズの逐次更新で学ぶ（市場は使わない）
  {id:37,group:'統計',name:'統計の模型（ゆるめ）',run:(c,m,cfg)=>statOf(m,cfg,0).probs(c).q},
  {id:38,group:'統計',name:'統計の模型（ふつう）',run:(c,m,cfg)=>statOf(m,cfg,1).probs(c).q},
  {id:39,group:'統計',name:'統計の模型（かため）',run:(c,m,cfg)=>statOf(m,cfg,2).probs(c).q}
];

// 統計の模型は学習データ（Memory）と一緒に持つ。変数（事前の強さなど）は cfg.stat から作る
function statOf(m,cfg,i){const S={...defaults.stat,...(cfg?.stat||{})};if(!m.stats)m.stats=S.lams.map(lam=>new StatModel({...S,lam}));return m.stats[i]||m.stats[0]}
// 市場（オッズ・人気・票数）を使うエンジン。予想には使わない（5.14.0）
export const MARKET=new Set(engines.filter(e=>e.market).map(e=>e.id));

// すべてのエンジンを動かし、対数の確率（エンジン×組）を返す。
export function runEngines(ctx,mem,cfg=defaults){
  const done=new Map(),logs=[];
  for(const e of engines){
    const p=floor(e.run(ctx,mem,cfg,done));
    done.set(e.id,p);const l=Float64Array.from(p,Math.log),k=cfg.sharpen?.[e.id]??1;
    if(k!==1){let m=-Infinity;for(let i=0;i<l.length;i++){l[i]*=k;if(l[i]>m)m=l[i]}let z=0;for(let i=0;i<l.length;i++)z+=Math.exp(l[i]-m);z=m+Math.log(z);for(let i=0;i<l.length;i++)l[i]-=z}
    logs.push(l);
  }
  return logs;
}
