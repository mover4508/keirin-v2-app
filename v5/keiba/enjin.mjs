// 中央競馬の36エンジン（6.55.0）：競輪・オート・競艇と同じ本体（core/）で動かすための部品。番号の役割も、ほかの3つとそろえてある。
//  どのエンジンも、オッズ・人気・票数を使わない。材料は、出馬表（前4走・斤量・馬体重・馬場）と、これまでの成績（techo.mjs の手帳）だけ。
//  競馬は頭数が多い（最大18頭＝816組）。1頭ずつの強さから、1着・2着・3着の順に選ばれる確率を計算して、組にまとめる
import {SPORTS,defaults,learnedRider,selfCal,baseOf,statQ} from '../core/engines.mjs';
import {normalize,trioFromTop3} from '../core/combos.mjs';
import {addKind} from '../core/utsushi.mjs';
import {trio,manabu,orderOf} from '../fune/enjin.mjs';
import {withKake,nameOf,narabe} from '../core/kuse.mjs';

// 項目（1頭ごと）。レースの中の平均との差で見る。分からない値は0＝ふつう。右は、初めの重み（結果で直る）
const SPEC=[['内の馬番',.03],['芝で内',.06],['ダートで外',.08],['負担重量',.05],['若さ',.08],['牡馬',.08],['馬体重',.05],['馬体重の変わり方',.06],['前走の着順',.22],['前走の着差',.18],['近走の着順',.35],['いちばん良い走り',.18],['時計の速さ',.3],['上がりの速さ',.2],['先行力',.2],
  ['近い距離での成績',.15],['同じ芝・ダートでの成績',.15],['同じ競馬場での成績',.05],['悪い馬場での成績',.08],['距離の変わり方',.05],['間隔のあき方',.1],['騎手の強さ',.3],['調教師の強さ',.15],['同じ騎手',.05],['相手の強さの変化',.25],['走ったことがない',-.1],
  // 6.67.0：1年分の成績（3,026レース）で、先の月の外れが減ったものだけ
  ['力の点',.5],['クラスで直した着差',.2],['力のある馬での騎手の差',-.2],['距離をのばす',-.15],['前走から2週以内',-.1],
  ['番付',.15],['勝った数',0],['走った数',0],['騎手の腕',.1],['調教師の腕',.1],['前走の騎手との腕の差',.05],['同じ芝・ダートでの最高の走り',.1],['関西の馬',.05]];
export const ITEMS=SPEC.map(x=>x[0]);
const PRIOR=SPEC.map(x=>x[1]),D=ITEMS.length,J=Object.fromEntries(ITEMS.map((n,i)=>[n,i])),LAM=20,zero=n=>new Float64Array(n);
const mid=(v,s)=>{const k=v.filter(x=>x!=null&&Number.isFinite(x));if(k.length<2)return v.map(()=>0);const m=k.reduce((a,b)=>a+b,0)/k.length;return v.map(x=>x==null||!Number.isFinite(x)?0:Math.max(-3,Math.min(3,(x-m)*s)))};
export function table(race){
  const R=race.riders,col=f=>R.map(f),d=k=>r=>r.d?.[k],turf=race.surf==='芝',dirt=race.surf==='ダ',wet=/重|不良/.test(race.going||''),hi=Math.max(...R.map(r=>r.n)),pos=r=>hi>1?2*(r.n-1)/(hi-1)-1:0,neg=f=>r=>{const v=f(r);return v==null?null:-v};
  const C=[mid(col(r=>-pos(r)),1),mid(col(r=>turf?-pos(r):0),1),mid(col(r=>dirt?pos(r):0),1),mid(col(r=>r.kg),.4),mid(col(r=>r.age?-Math.min(r.age,9):null),.4),mid(col(r=>r.sex?(r.sex==='牝'?-1:0):null),1),mid(col(r=>r.bw||null),.03),mid(col(r=>r.bd==null?null:-Math.min(Math.abs(r.bd),24)),.08),
    mid(col(d('lr')),1.2),mid(col(neg(d('lx'))),1),mid(col(d('ar')),1.5),mid(col(neg(d('bx'))),1.2),mid(col(d('sp')),1.2),mid(col(d('ag')),.8),mid(col(d('fr')),1.2),mid(col(d('sd')),1.2),mid(col(d('ss')),1.2),mid(col(d('sv')),1.2),mid(col(r=>wet?r.d?.wet:0),1.2),
    mid(col(r=>r.d?.dd==null?null:-Math.min(Math.abs(r.d.dd),800)/400),1),mid(col(r=>r.d?.iv==null?null:-Math.min(Math.max(0,r.d.iv-70),200)/100),1),mid(col(d('jk')),6),mid(col(d('tk')),6),mid(col(d('sj')),1),mid(col(d('up')),.6),mid(col(r=>r.d?.n?0:1),1),
    mid(col(d('pt')),1),mid(col(d('pa')),1),null,mid(col(r=>r.d?.dd==null?null:Math.max(0,Math.min(800,r.d.dd))/400),1),mid(col(r=>r.d?.iv!=null&&r.d.iv<=15?1:0),1),
    mid(col(d('bn')),1),mid(col(d('wc')),.8),mid(col(d('rc')),.3),mid(col(d('ja')),2),mid(col(d('ta')),2),mid(col(d('jx')),2),mid(col(d('ps')),1),mid(col(d('we')),1)];
  C[J.力のある馬での騎手の差]=mid(C[J.騎手の強さ].map((x,i)=>x*C[J.力の点][i]),1);
  return R.map((_,i)=>Float64Array.from(C,c=>c[i]));
}
// くせ探し（6.62.0、core/kuse.mjs）の素材：いまの材料に、1頭ごと・レースごとの値を足したもの。名前は控えに残るので変えない。分からない値は0＝ふつう
export const SOZAI=[...ITEMS,'芝','距離の長さ','重い馬場','頭数の多さ','クラスの高さ','3歳以下','7歳以上','牝馬','外の3分の1','内の3分の1','いちばん外','前走1着','前走10着から下','前走から3か月以上','走った数が少ない','減量のある重量','馬体重が大きい','馬体重10kg以上の増減','近走の着順が一番','時計が一番','騎手が一番','先行力が一番',
  // 6.65.0（利用者の指示「予想に利用できる情報は、全て利用」）：成績に書いてあるのに、使っていなかったもの
  '遠征の馬','騎手の乗り替わりの差','負担重量の変化','前走で、最後に着順を上げた','同じコースでの成績','父の産駒の成績','ブリンカー'];
// 父とブリンカーは、出馬表にしか書いていない。過去の成績表には無いので、これからのレースだけで確かめる（late）
const LATE=SOZAI.indexOf('父の産駒の成績'),kichi=r=>r.riders.some(b=>b.d?.sr!=null||b.bl);
export function sozai(c){
  if(c.Q)return c.Q;const r=c.race,R=r.riders,X=c.X,B=x=>x?1:0,hi=Math.max(...R.map(b=>b.n)),lv={未勝利:0,'1勝クラス':1,'2勝クラス':2,'3勝クラス':3,オープン:4}[r.grade],top=j=>{const m=Math.max(...X.map(x=>x[j]));return i=>B(m>0&&X[i][j]===m)},A=top(J.近走の着順),T=top(J.時計の速さ),K=top(J.騎手の強さ),F=top(J.先行力),kg=R.map(b=>b.kg).filter(Boolean),km=kg.length?Math.max(...kg):null;
  const race=[B(r.surf==='芝'),r.dist?(r.dist-1600)/500:0,B(/重|不良/.test(r.going||'')),(R.length-14)/3,lv==null?0:(lv-1)/1.5];
  return c.Q=R.map((b,i)=>Float64Array.from([...X[i],...race,B(b.age&&b.age<=3),B(b.age>=7),B(b.sex==='牝'),B(b.n>2*hi/3),B(b.n<=hi/3),B(b.n===hi),B(b.last?.[0]===1),B(b.last?.[0]>=10),B(b.d?.iv>=90),B((b.d?.n??0)<=2),B(b.kg&&km&&km-b.kg>=3),B(b.bw>=500),B(b.bd!=null&&Math.abs(b.bd)>=10),A(i),T(i),K(i),F(i),
    B(b.d?.en),b.d?.jd!=null?8*b.d.jd:0,b.d?.kd!=null?Math.max(-2,Math.min(2,b.d.kd/2)):0,b.d?.ca!=null?2*b.d.ca:0,b.d?.sc!=null?1.5*b.d.sc:0,b.d?.sr!=null?8*b.d.sr:0,B(b.bl)]));
}
// 順番に決まる模型：1着・2着・3着…を、強さの割合で順に選ぶ。下の着順ほど差がつきにくいので、強さを弱めて見る（6.53.0の競艇と同じ考え方）
const START={g2:.85,g3:.75,depth:5,scale:1,off:[]};
const force=(X,w)=>X.map(x=>{let v=0;for(let j=0;j<w.length;j++)v+=w[j]*x[j];return v});
//  kata0（6.68.0）：項目の名前・初めの重み・素材の名前・素材と材料の作り方。地方競馬（chihou/enjin.mjs）は、ここだけを入れ替えて、同じ模型を使う
export class KeibaStat{
  static kata0={items:ITEMS,prior:PRIOR,names:SOZAI,sozai,rows:c=>c.X};
  get k0(){return this.constructor.kata0}
  constructor(o={}){this.o={...START,...o};if(!this.o.kake?.length)delete this.o.kake;const {prior}=this.k0,D=prior.length,on=j=>j>=D||!this.o.off.includes(j),N=D+(this.o.kake?.length||0);this.mu=Float64Array.from({length:N},(_,j)=>j<D&&on(j)?prior[j]*this.o.scale:0);this.P=Array.from({length:N},(_,j)=>{const r=zero(N);r[j]=on(j)?LAM*(this.o.lam??1):1e9;return r});this.n=0}
  // 材料の表：足した掛け合わせがあれば、うしろに列を足す。hajime・kata：くせ探し用。grow：形が変わっても、前に学んだ数値を続けて使う（どれも、競艇と同じ）
  rows(c){const K=this.o.kake,k=this.k0,X=k.rows(c);if(!K?.length)return X;const key=JSON.stringify(K);if(c.kx?.key!==key)c.kx={key,X:withKake(X,K,k.names,k.sozai(c))};return c.kx.X}
  hajime(){const f=new this.constructor(this.o);return {mu:f.mu,P:f.P.map((r,i)=>r[i])}}
  kata(c,finish){const O=orderOf(finish,c.ix);return O.length<3?null:{X:this.rows(c),O:O.slice(0,3),G:[1,this.o.g2,this.o.g3]}}
  grow(kake=this.o.kake){const D=this.k0.prior.length,K0=this.o.kake||[],K=kake||[],k=this.mu.length-K0.length;if(k>=D&&K.map(nameOf).join('|')===K0.map(nameOf).join('|')||k<0)return;const f=narabe(this,k,K0,new this.constructor({...this.o,kake:K}),D,K);this.mu=f.mu;this.P=f.P;this.o=f.o}
  copy(){return Object.assign(Object.create(Object.getPrototypeOf(this)),this,{mu:this.mu.slice(),P:this.P.map(r=>r.slice())})}
  probs(c){return {q:trio(force(this.rows(c),this.mu),c.combos,c.ix,this.o.g2,this.o.g3)}}
  // 1着・2着・3着を選ぶときの、1頭ずつの強さ（7.0.0、core/hou.mjs）
  tsuyosa(c){const s=force(this.rows(c),this.mu),m=Math.max(...s),f=g=>Float64Array.from(s,v=>Math.exp(g*(v-m)));return [{w:1,a:f(1),b:f(this.o.g2),c:f(this.o.g3)}]}
  update(c,k,finish){
    let O=orderOf(finish,c.ix);if(O.length<3)return;O=O.slice(0,Math.min(this.o.depth,c.X.length-1));
    this.mu=manabu(this.rows(c),O,this.mu,this.P,[1,this.o.g2,this.o.g3]);this.n++;
  }
  summary(){return {n:this.n,weights:[...this.k0.items,...(this.o.kake||[]).map(nameOf)].map((name,j)=>({name,w:this.mu[j],sd:1/Math.sqrt(this.P[j][j])})),tau:1,trio:[]}}
}
addKind('KeibaStat',KeibaStat);

// ── 材料（レースの中で1回だけ作る）
const order=(R,v)=>{const s=R.map((r,i)=>[v[i],r.n]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]);return new Map(s.map((x,i)=>[x[1],i+1]))},pick=(X,j)=>X.map(x=>x[j]);
const band=k=>k<=1?'1':k<=2?'2':k<=3?'3':k<=5?'4〜5':k<=8?'6〜8':k<=12?'9〜12':'13〜',third=(n,f)=>n<=f/3?'内':n<=2*f/3?'中':'外',distOf=m=>m==null?'不明':m<=1400?'短':m<=1800?'中':m<=2200?'中長':'長',lvOf=v=>v==null?'不明':v>=1.5?'高':v>=.5?'やや高':v>-.5?'中':v>-1.5?'やや低':'低';
// 6.67.0：見立ての土台を、近走の着順から「力の点」に替えた（本物の1年分で、全体の外れが 4.699→4.690）
const BASE=[[J.力の点,.9],[J.騎手の強さ,.45],[J.時計の速さ,.3],[J.若さ,.4]];
const prepare=c=>junbi(c,table(c.race),BASE);
export {J as BAN_J};
//  X：1頭ごとの材料（ITEMS の並び）、base：見立ての土台 [項目の番号, 重み]。地方競馬（chihou/enjin.mjs）も使う（6.68.0）
export function junbi(c,X,BASE){
  const R=c.riders;c.X=X;c.ix=new Map(R.map((r,i)=>[r.n,i]));c.hi=Math.max(...R.map(r=>r.n));c.arR=order(R,pick(X,J.力の点));c.spR=order(R,pick(X,J.時計の速さ));c.frR=order(R,pick(X,J.先行力));c.jkR=order(R,pick(X,J.騎手の強さ));
  c.course=(c.race.surf||'不明')+'|'+distOf(c.race.dist);c.baseX=X.map(x=>BASE.reduce((a,[j,w])=>a+w*x[j],0));
  // 力の断層：見立ての高い順に並べて、いちばん差の大きい所（上から8番目まで）で上と下に分ける
  {const v=R.map((r,i)=>[r.n,c.baseX[i]]).sort((a,b)=>b[1]-a[1]);let at=1,best=-1;for(let i=1;i<Math.min(v.length,9);i++){const d=v[i-1][1]-v[i][1];if(d>best){best=d;at=i}}c.gap=new Map(v.map(([n],i)=>[n,(i<at?'上':'下')+'|'+(at<=2?'1〜2':at<=4?'3〜4':'5〜')]))}
}
const shapesOf=c=>c.kshapes||(c.kshapes=c.combos.map(x=>x.filter(n=>c.frR.get(n)<=4).length+'|'+x.filter(n=>c.arR.get(n)<=4).length));
const L=(key,prior)=>(c,m,cfg)=>learnedRider(c,m,cfg,r=>key(c,r),undefined,prior?r=>m.ratio(prior(c,r),cfg.smooth):()=>1);
const P=(name,id)=>(c,m,cfg)=>trio(c.X.map((x,i)=>c.baseX[i]+cfg.beta[id]*x[J[name]]),c.combos,c.ix,cfg.stat.g2,cfg.stat.g3);
const ivOf=d=>d?.iv==null?'不明':d.iv<=14?'つめて':d.iv<=35?'ふつう':d.iv<=70?'少しあき':d.iv<=180?'休み明け':'長い休み明け',upOf=d=>d?.up==null?'不明':d.up>0?'相手が楽':d.up<0?'相手が強い':'同じ';
const K={馬番:(c,r)=>'23|'+third(r.n,c.hi),クラス:(c,r)=>'22|'+upOf(r.d),近走順:(c,r)=>'21|'+band(c.arR.get(r.n)),場番:(c,r)=>'19|'+c.race.venue+'|'+(c.race.surf||'')+'|'+third(r.n,c.hi),番コース:(c,r)=>'20|'+c.course+'|'+third(r.n,c.hi),馬場脚:(c,r)=>'24|'+(/重|不良/.test(c.race.going||'')?'悪':'良')+'|'+(c.race.surf||'')+'|'+band(c.frR.get(r.n)),時計順:(c,r)=>'25|'+band(c.spR.get(r.n)),近走騎手:(c,r)=>'26|'+band(c.arR.get(r.n))+'|'+lvOf(c.X[c.ix.get(r.n)][J.騎手の強さ]),間隔:(c,r)=>'27|'+ivOf(r.d),騎手順:(c,r)=>'28|'+band(c.jkR.get(r.n)),
  性齢:(c,r)=>'29|'+(r.sex||'')+'|'+(r.age>=7?'7〜':r.age),展開:(c,r)=>'D|'+c.course+'|'+band(c.frR.get(r.n)),断層:(c,r)=>'G|'+c.gap.get(r.n)};
const AGREE=new Set([7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,32]);
export const keibaEngines=[
  {id:1,group:'較正',name:'予想の自己較正（全体）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C1|'+d)},
  {id:2,group:'較正',name:'予想の自己較正（競馬場ごと）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C2|'+c.race.venue+'|'+d,d=>m.ratio('C1|'+d,cfg.smooth))},
  {id:3,group:'較正',name:'予想の自己較正（クラスごと）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C3|'+c.race.grade+'|'+c.field+'|'+d,d=>m.ratio('C1|'+d,cfg.smooth))},
  {id:4,group:'展開',name:'展開の読み（コースと先行力）',run:L(K.展開)},
  {id:5,group:'展開',name:'組の形（前へ行く馬と、力のある馬の数）',run:(c,m,cfg)=>{const b=baseOf(c,m,cfg),S=shapesOf(c);return normalize(Array.from(b.q,(p,i)=>p*m.ratio('K|'+S[i],cfg.smooth)))}},
  {id:6,group:'馬',name:'力の断層',run:L(K.断層)},
  {id:7,group:'馬',name:'近走の着順',run:P('近走の着順',7)},
  {id:8,group:'馬',name:'近い距離での成績',run:P('近い距離での成績',8)},
  {id:9,group:'馬',name:'騎手の強さ',run:P('騎手の強さ',9)},
  {id:10,group:'馬',name:'3着までに入る割合',run:c=>trioFromTop3(new Map(c.riders.map(r=>[r.n,Math.max(.02,Math.min(.9,3/c.field*(1+.8*(r.d?.ar??0)+2*(r.d?.jk??0))))])),c.combos)},
  {id:11,group:'馬',name:'相手の強さの変化',run:P('相手の強さの変化',11)},
  {id:12,group:'馬',name:'先行力',run:P('先行力',12)},
  {id:13,group:'派生',name:'時計の速さ',run:P('時計の速さ',13)},
  {id:14,group:'派生',name:'調教師の強さ',run:P('調教師の強さ',14)},
  {id:15,group:'派生',name:'上がりの速さ',run:P('上がりの速さ',15)},
  {id:16,group:'派生',name:'同じ芝・ダートでの成績',run:P('同じ芝・ダートでの成績',16)},
  {id:17,group:'派生',name:'前走の着順',run:P('前走の着順',17)},
  {id:18,group:'派生',name:'いちばん良い走り',run:P('いちばん良い走り',18)},
  {id:19,group:'学習',name:'競馬場と馬番',run:L(K.場番,K.馬番)},
  {id:20,group:'学習',name:'コースと馬番',run:L(K.番コース,K.馬番)},
  {id:21,group:'学習',name:'力の順位',run:L(K.近走順)},
  {id:22,group:'学習',name:'相手の強さの変化の組',run:L(K.クラス)},
  {id:23,group:'学習',name:'馬番',run:L(K.馬番)},
  {id:24,group:'学習',name:'馬場と先行力',run:L(K.馬場脚)},
  {id:25,group:'学習',name:'時計の順位',run:L(K.時計順)},
  {id:26,group:'学習',name:'力の順位と騎手',run:L(K.近走騎手,K.近走順)},
  {id:27,group:'学習',name:'間隔',run:L(K.間隔)},
  {id:28,group:'学習',name:'騎手の順位',run:L(K.騎手順)},
  {id:29,group:'独自',name:'性別と年齢',run:L(K.性齢)},
  {id:30,group:'統計',name:'統計の模型（細かめ）',run:(c,m,cfg)=>statQ(c,m,cfg,0)},
  {id:31,group:'統計',name:'統計の模型（中くらい）',run:(c,m,cfg)=>statQ(c,m,cfg,1)},
  {id:32,group:'独自',name:'同じ競馬場での成績',run:P('同じ競馬場での成績',32)},
  {id:33,group:'統計',name:'統計の模型（上位2着まで重く見る）',run:(c,m,cfg)=>statQ(c,m,cfg,3)},
  {id:34,group:'独自',name:'全組均等',run:c=>normalize(new Float64Array(c.combos.length).fill(1))},
  {id:35,group:'統計',name:'統計の模型（控えめ）',run:(c,m,cfg)=>statQ(c,m,cfg,2)},
  {id:36,group:'独自',name:'エンジンの合意',run:(c,m,cfg,done)=>{const n=new Float64Array(c.combos.length),T=Math.max(1,Math.round(cfg.k.consTop36));for(const [id,p] of done)if(AGREE.has(id))for(const i of [...p.keys()].sort((a,b)=>p[b]-p[a]).slice(0,T))n[i]++;return normalize(Array.from(n,x=>1+x**cfg.k.consPow36))}}
];
export const keibaDefaults=Object.freeze({
  sport:'keiba',
  beta:{7:.3,8:.4,9:.3,11:.5,12:.4,13:.3,14:.3,15:.4,16:.3,17:.4,18:.4,32:.3},
  smooth:20,sharpen:{},gamma:defaults.gamma,comb:defaults.comb,use:null,engineSet:defaults.engineSet,
  meta:{first:{30:.25,31:.35,35:.15,33:.15,7:.1},stack:[10,100,1000]},
  stat:{lams:[.5,1,4],...START},
  k:{floor:.01,capTop3:.95,consTop36:25,consPow36:2,selfBands:10}
});
SPORTS.set('keiba',{name:'中央競馬',kotoba:{no:'頭',hito:'馬',hyo:'出馬表',kie:'取消'},ude:true,rate:.75,engines:keibaEngines,defaults:keibaDefaults,scopes:['全体','グレード'],scopeName:{グレード:'クラス'},
  // 荒れそうなレースは、朝に、その日の全部のレースの中から先に選ぶ。頭数が多く、いちばん来やすい組でも十数回に1回なので、穴の境目を30回に1回（払戻の目安 約2,250円）、大穴を200回に1回にする
  //  ownEdge 0：みんなの選び方の先読み（6.50.0、競輪のもの）は、組が多い競馬では当てにならないほど来にくい組へ寄ってしまうので、初めは使わない。腕試しと学習のループが、良ければ使い始める
  pol:{areAll:true,ownAna:30,ownBig:200,ownAdd:.015,ownEdge:0},
  stats:cfg=>{const {lams,...o}=cfg.stat;return [...lams.map(lam=>new KeibaStat({...o,lam})),new KeibaStat({...o,lam:1,depth:2})]},
  moves(c,{put,scale}){
    const S=c.stat,st=(k,label,ok)=>scale('stat.'+k,'統計の模型の'+label,S[k],(x,v)=>{x.stat[k]=v},ok);
    st('g2','2着の決まり方',v=>v>.2&&v<1.6);st('g3','3着の決まり方',v=>v>.2&&v<1.6);st('scale','初めの重みの強さ');
    for(const v of [S.depth-1,S.depth+1])if(v>=3&&v<=8)put('stat.depth.'+v,'統計の模型が学ぶ着順 '+S.depth+'着まで→'+v+'着まで',x=>{x.stat.depth=v});
    for(let j=0;j<D;j++){const off=S.off.includes(j);put('stat.off.'+j,'統計の模型で「'+ITEMS[j]+'」を'+(off?'使う':'使わない'),x=>{x.stat.off=off?S.off.filter(i=>i!==j):[...S.off,j].sort((a,b)=>a-b)})}},
  vars(c){const S=c.stat;return [{name:'統計の模型',value:'初めの重みの信じ方'+S.lams.join('・')+'／2着・3着の決まり方'+S.g2+'・'+S.g3+'／'+S.depth+'着まで学ぶ／使わない項目 '+(S.off.map(j=>ITEMS[j]).join('・')||'なし')+'／自分で見つけて足した材料 '+((S.kake||[]).map(nameOf).join('・')||'なし'),how:'学習のループ'}]},
  kuse:{names:SOZAI,base:ITEMS.length,rows:sozai,late:{from:LATE,has:kichi}},
  riderX:c=>c.X,prepare,shapes:shapesOf,
  remember(c,top,add){for(const r of c.riders){const hit=top.has(r.n)?1:0;for(const f of Object.values(K))add(f(c,r),hit)}}});
