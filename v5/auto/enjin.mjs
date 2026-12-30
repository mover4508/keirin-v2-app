// オートの36エンジン（6.45.0）：競輪の本体（core/）を、そのままオートで動かすための部品。番号の役割は、競輪の36エンジンとそろえてある。
//  どのエンジンも、市場（オッズ・人気・票数）を使わない。材料は、出走表・試走・過去走・これまでの結果だけ。
//  予想の土台は、6.31.0からの「時間の模型」（タイムを言い当てる）と「統計の模型」（着順から学ぶ）。初めはこの2つを中心に使い、ほかは結果で当てた分だけ重くなる
import {SPORTS,defaults,pl,learnedRider,selfCal,baseOf,statQ} from '../core/engines.mjs';
import {normalize,trioFromTop3} from '../core/combos.mjs';
import {addKind} from '../core/utsushi.mjs';
import {BASE,START,fresh,learn,features,strength,trioProbs,gradeOf,kindOf,solve,GAP0} from './yosoku.mjs';
import {TSTART,freshTime,timeRows,goals,trioTime,learnTime} from './jikan.mjs';
import {withKake,nameOf,narabe} from '../core/kuse.mjs';

const copyM=m=>({...m,mu:m.mu.slice(),P:m.P.map(r=>r.slice()),...(m.v?{v:Object.fromEntries(Object.entries(m.v).map(([k,x])=>[k,{...x}]))}:{})});
// 着順の並び（1着から）。後から全員の着順とタイムが届けば、それも使う
const orderOf=(finish,F)=>(finish||[]).filter(f=>/^\d+$/.test(String(f.rank))).sort((a,b)=>+a.rank-+b.rank).map(f=>({n:+f.n,time:f.time??null})).filter(f=>F.n.includes(f.n));
// くせ探し（6.62.0、core/kuse.mjs）の素材：いまの項目に、1人ごと・レースごとの値を足したもの。名前は、控えに残る値なので変えない。分からない値は0＝ふつう
export const SOZAI=[...BASE,'濡れた走路','斑の走路','走路の温度','気温','湿度','車番の大きさ','いちばん前から','いちばん後ろから','ひとりだけの位置','ハンデの開き','全員同じ位置','同じ位置で内の人の数','車の数','S級','B級','30歳未満','50歳以上','試走が一番','試走が下の3人','近ごろの着順が一番','スタートが一番','3着までに入る割合が一番','10日より長い休み','過去走が少ない','夜','レース番号','距離の長さ',
  // 6.65.0（利用者の指示「予想に利用できる情報は、全て利用」）：公式のデータに書いてあるのに、使っていなかったもの。前の版の記録には無いので、これからのレースで確かめる（late）
  '地元の選手','期の新しさ','90日の間に走った数','再試走','直前の着','直前が1着','直前が7着より下','7着より下の多さ','この場での着','スタートのばらつき','試走と本番の差のばらつき','直前が一般戦','直前が準決勝か優勝戦','準決勝か優勝戦のレース','一般戦のレース'];
const LATE=SOZAI.indexOf('地元の選手'),kuwashii=r=>r.riders.some(b=>b.d?.l1!=null);
export function sozai(c){
  if(c.Q)return c.Q;const r=c.race,R=r.riders,F=c.F,X=F.X,B=x=>x?1:0,lim=(v,a)=>Math.max(-a,Math.min(a,v)),H=R.map(b=>b.hande||0),lo=Math.min(...H),hi=Math.max(...H),J=name=>BASE.indexOf(name),top=name=>{const v=X.map(x=>x[J(name)]),m=Math.max(...v);return i=>B(m>0&&v[i]===m)},rank=(()=>{const v=X.map((x,i)=>[x[J('ゴール時間（試走）')],i]).sort((a,b)=>b[0]-a[0]),o=[];v.forEach(([,i],k)=>o[i]=k);return o})(),air=r.air||{},on=R.some(b=>b.trial!=null);
  const T=top('近ごろの着順'),S=top('スタートの早さ'),W=top('3着までに入る割合'),t=r.close?new Date(Date.parse(r.close)+9*36e5).getUTCHours():15,num=(x,m,s)=>x==null||!Number.isFinite(+x)?0:lim((+x-m)/s,3);
  const all=[B(c.kind!=='良'),B(c.kind==='斑'),num(air.走路,20,10),num(air.気温,12,7),num(air.湿度,55,15)];
  return c.Q=R.map((b,i)=>{const h=H[i],same=H.filter(x=>x===h).length;return Float64Array.from([...X[i].slice(0,BASE.length),...all,(b.n-4.5)/2.3,B(hi>lo&&h===lo),B(hi>lo&&h===hi),B(same===1),(hi-lo)/20-1,B(hi===lo),R.filter((x,j)=>H[j]===h&&x.n<b.n).length,(R.length-7.5)/.5,B(/^S/.test(b.rank||'')),B(/^B/.test(b.rank||'')),B(b.age&&b.age<30),B(b.age>=50),B(on&&rank[i]===0),B(on&&rank[i]>=R.length-3),T(i),S(i),W(i),B(b.d?.rest>10),B((b.d?.runs??0)<5),B(t>=20),r.round?(r.round-6.5)/5.5:0,((r.distance||3100)-3100)/500,
    B(b.ji),num(b.ki,25,8),num(b.rc,30,8),B(b.rt),b.d?.l1!=null?(b.d.l1-4.5)/2.3:0,B(b.d?.l1===1),B(b.d?.l1>=7),b.d?.bad!=null?4*(b.d.bad-.2):0,b.d?.vd||0,b.d?.sv!=null?25*(b.d.sv-.04):0,b.d?.gv!=null?40*(b.d.gv-.025):0,B(b.d?.lc===3),B(b.d?.lc===7||b.d?.lc===8),B(r.cls===7||r.cls===8),B(r.cls===3)])});
}
// 統計の模型（着順から、項目の重みを学ぶ）。lam：初めの重みをどれだけ信じるか
export class OtoStat{
  constructor(o={}){this.m=fresh({...START,...o});this.n=0}
  copy(){return Object.assign(Object.create(OtoStat.prototype),{m:copyM(this.m),n:this.n})}
  // 掛け合わせを足した形で、前に学んだ数値（はじめの学び）を続けて使う：足りない列は0から（6.62.0）
  grow(kake=this.m.p.kake){const K0=this.m.p.kake||[],K=kake||[],f=fresh({...this.m.p,kake:K});if(K.length||K0.length)this.m=narabe(this.m,this.m.mu.length-K0.length,K0,f,f.mu.length-K.length,K)}
  // 項目の表に、くせ探しで足した掛け合わせの列をつなげる（6.62.0）
  rows(c){const F=c.feat(this.m.p.keep),K=this.m.p.kake;return K?.length?{...F,X:withKake(F.X.map(x=>Float64Array.from(x)),K,SOZAI,sozai(c))}:F}
  // くせ探し：1レースの形（材料の表・来た順番・段ごとの効き）と、初めの値
  hajime(){const f=fresh(this.m.p);return {mu:f.mu,P:f.P.map((r,i)=>r[i])}}
  kata(c,finish){const F=this.rows(c),O=orderOf(finish,F).map(f=>F.n.indexOf(f.n));return O.length<3?null:{X:F.X,O:O.slice(0,3),G:[1,this.m.p.g2,this.m.p.g3]}}
  probs(c){const F=this.rows(c),P=trioProbs(strength(this.m,F),F.n,this.m.p);return {q:normalize(c.keys.map(k=>P.get(k)||0))}}
  // 1着・2着・3着を選ぶときの、1人ずつの強さ（7.0.0、core/hou.mjs）
  tsuyosa(c){const F=this.rows(c),s=strength(this.m,F),at=new Map(F.n.map((n,i)=>[+n,i])),S=c.riders.map(r=>s[at.get(+r.n)]),m=Math.max(...S),f=g=>Float64Array.from(S,v=>Math.exp(g*(v-m)));return [{w:1,a:f(1),b:f(this.m.p.g2),c:f(this.m.p.g3)}]}
  // 3着までしか分からないときも、その3人で学ぶ
  update(c,k,finish){const F=this.rows(c),f=orderOf(finish,F);learn(this.m,F,f.length>=3?f:k.split('-').map(n=>({n:+n})));this.n++}
  summary(){const at=j=>j<BASE.length?j:this.m.mu.length-(this.m.p.kake?.length||0)+j-BASE.length;return {n:this.n,weights:[...BASE,...(this.m.p.kake||[]).map(nameOf)].map((name,i)=>({name,w:this.m.mu[at(i)],sd:1/Math.sqrt(this.m.P[at(i)][at(i)])})),tau:1,trio:[]}}
}
// 時間の模型（競走タイムを言い当てる）
export class OtoTime{
  constructor(o={}){this.m=freshTime({...TSTART,...o});this.n=0}
  copy(){return Object.assign(Object.create(OtoTime.prototype),{m:copyM(this.m),n:this.n})}
  probs(c){const g=goals(this.m,c.T),P=trioTime(g.g,g.s,c.T.n,this.m.p.tail);return {q:normalize(c.keys.map(k=>P.get(k)||0))}}
  update(c,k,finish){if(learnTime(this.m,c.T,orderOf(finish,c.F),solve))this.n++}
  summary(){return {n:this.n,weights:[],tau:1,trio:[]}}
}
addKind('OtoStat',OtoStat);addKind('OtoTime',OtoTime);

// ── 材料（レースの中で1回だけ作る）
const J=Object.fromEntries(BASE.map((n,i)=>[n,i])),col=name=>c=>r=>c.at.get(r.n)[J[name]];
const rankOf=(c,f)=>{const s=[...c.riders].sort((a,b)=>f(b)-f(a)||a.n-b.n);return new Map(s.map((r,i)=>[r.n,i+1]))};
const gradeCls=r=>{const g=gradeOf(r.rank);return g==null?'不明':g<=48?'S':g<=130?'A上':g<=250?'A下':'B'};
const markOf=(c,r)=>{const [g,w]=r.mk||[],k=c.kind;const v=k==='良'?g??w:k==='湿'?w??g:g??w;return v==null?'なし':String(v)};
// ハンデの位置：いちばん前・まん中・いちばん後ろ（全員同じなら「同じ」）
const posOf=(c,r)=>{const H=c.H;return H.lo===H.hi?'同じ':(r.hande||0)===H.lo?'前':(r.hande||0)===H.hi?'後ろ':'まん中'};
const formCls=r=>{const f=r.d?.form;return f==null?'不明':f<=2.5?'良い':f<=4?'ふつう上':f<=5.5?'ふつう下':'悪い'};
const restCls=r=>{const d=r.d?.rest;return d==null?'不明':d<=4?'続けて':d<=21?'3週まで':d<=60?'2か月まで':'長い'};
function prepare(c){
  const race=c.race,kind=kindOf(race.track),G=race.gaps||Object.fromEntries(Object.entries(GAP0).map(([k,v])=>[k,{...v,t:null}]));
  const memo=new Map();c.feat=k=>{let f=memo.get(k);if(!f)memo.set(k,f=features(race,k));return f}; // k：その人の差を、どれだけ平均へ寄せるか（変数）
  c.kind=kind;c.F=c.feat(START.keep);c.T=timeRows(race,kind,G[kind],gradeOf);c.at=new Map(c.F.n.map((n,i)=>[n,c.F.X[i]]));
  const h=c.riders.map(r=>r.hande||0);c.H={lo:Math.min(...h),hi:Math.max(...h)};
  c.goalRank=rankOf(c,col('ゴール時間（試走）')(c));c.sameRank=rankOf(c,r=>r.top3??-1);
  // 試走の断層：速い順に並べて、いちばん差の大きい所で、上と下に分ける
  {const v=c.riders.map(r=>[r.n,col('ゴール時間（試走）')(c)(r)]).sort((a,b)=>b[1]-a[1]);let at=1,best=-1;for(let i=1;i<v.length;i++){const d=v[i-1][1]-v[i][1];if(d>best){best=d;at=i}}c.gap=new Map(v.map(([n],i)=>[n,(i<at?'上':'下')+'|'+at]))}
}
const shapesOf=c=>c.oshapes||(c.oshapes=c.combos.map(x=>{let f=0,b=0;for(const n of x){const p=posOf(c,c.byN.get(n));if(p==='前')f++;if(p==='後ろ')b++}return f+'|'+b}));
const L=(key,prior)=>(c,m,cfg)=>learnedRider(c,m,cfg,r=>key(c,r),undefined,prior?r=>m.ratio(prior(c,r),cfg.smooth):()=>1);
const P=(name,id)=>(c,m,cfg)=>pl0(c,col(name)(c),cfg.beta[id]);
// 項目の値は、もう強さの目盛り（対数）になっているので、レースの中で割り算し直さない
const pl0=(c,f,beta)=>{const v=c.riders.map(r=>beta*f(r)),mx=Math.max(...v);return trioP(c,v.map(x=>Math.exp(x-mx)))};
const trioP=(c,s)=>{const S=s.reduce((a,b)=>a+b,0),ix=new Map(c.riders.map((r,i)=>[r.n,i]));return normalize(c.combos.map(x=>{const t=x.map(n=>s[ix.get(n)]);let p=0;for(const [a,b,d] of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){const d2=S-t[a],d3=d2-t[b];if(d2>0&&d3>0)p+=t[a]/S*t[b]/d2*t[d]/d3}return p}))};
const K={試走:(c,r)=>'21|'+c.goalRank.get(r.n),印:(c,r)=>'22|'+markOf(c,r),格:(c,r)=>'23|'+gradeCls(r),位置:(c,r)=>'24|'+posOf(c,r),走路格:(c,r)=>'25|'+c.kind+'|'+gradeCls(r),車番:(c,r)=>'26|'+r.n,近走:(c,r)=>'27|'+formCls(r),休み:(c,r)=>'28|'+restCls(r),安定:(c,r)=>'29|'+c.sameRank.get(r.n),
  展開:(c,r)=>'D|'+posOf(c,r)+'|'+c.kind,断層:(c,r)=>'G|'+c.gap.get(r.n),走路試走:(c,r)=>'S|'+c.kind+'|'+c.goalRank.get(r.n),場:(c,r)=>'H|'+c.race.venue+'|'+posOf(c,r)};
const AGREE=new Set([7,8,9,10,11,12,13,14,15,16,17,18,21,22,23,24,25,26,27,28,32]);
export const autoEngines=[
  {id:1,group:'較正',name:'予想の自己較正（全体）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C1|'+d)},
  {id:2,group:'較正',name:'予想の自己較正（場ごと）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C2|'+c.race.venue+'|'+d,d=>m.ratio('C1|'+d,cfg.smooth))},
  {id:3,group:'較正',name:'予想の自己較正（走路ごと）',run:(c,m,cfg)=>selfCal(c,m,cfg,(i,d)=>'C3|'+c.race.grade+'|'+c.field+'|'+d,d=>m.ratio('C1|'+d,cfg.smooth))},
  {id:4,group:'展開',name:'展開の読み（ハンデの位置と走路）',run:L(K.展開,K.位置)},
  {id:5,group:'展開',name:'組の形（前と後ろの人数）',run:(c,m,cfg)=>{const b=baseOf(c,m,cfg),S=shapesOf(c);return normalize(Array.from(b.q,(p,i)=>p*m.ratio('K|'+S[i],cfg.smooth)))}},
  {id:6,group:'選手',name:'試走の断層',run:L(K.断層)},
  {id:7,group:'選手',name:'試走から出したゴール時間',run:P('ゴール時間（試走）',7)},
  {id:8,group:'選手',name:'同じ走路の平均タイム',run:P('ゴール時間（同じ走路の平均）',8)},
  {id:9,group:'選手',name:'最高タイム',run:P('最高タイム',9)},
  {id:10,group:'選手',name:'3着までに入る割合',run:c=>trioFromTop3(new Map(c.riders.map(r=>[r.n,r.top3==null?3/c.field:Math.max(.02,r.top3/100)])),c.combos)},
  {id:11,group:'選手',name:'格付け',run:P('格付け',11)},
  {id:12,group:'選手',name:'記者の予想印',run:P('記者の予想印',12)},
  {id:13,group:'派生',name:'今日の試走の良さ',run:P('今日の試走の良さ',13)},
  {id:14,group:'派生',name:'スタートの早さ',run:P('スタートの早さ',14)},
  {id:15,group:'派生',name:'前からのスタート',run:P('前からのスタート',15)},
  {id:16,group:'派生',name:'その走路の2連対率',run:P('その走路の2連対率',16)},
  {id:17,group:'派生',name:'通算の勝率',run:P('通算の勝率',17)},
  {id:18,group:'派生',name:'調子の上向き',run:P('調子の上向き',18)},
  {id:19,group:'学習',name:'走路ごとの試走の順位',run:L(K.走路試走,K.試走)},
  {id:20,group:'学習',name:'場とハンデの位置',run:L(K.場,K.位置)},
  {id:21,group:'学習',name:'試走の順位',run:L(K.試走)},
  {id:22,group:'学習',name:'印ごとの成績',run:L(K.印)},
  {id:23,group:'学習',name:'格付けの組',run:L(K.格)},
  {id:24,group:'学習',name:'ハンデの位置',run:L(K.位置)},
  {id:25,group:'学習',name:'走路と格付け',run:L(K.走路格,K.格)},
  {id:26,group:'学習',name:'車番',run:L(K.車番)},
  {id:27,group:'学習',name:'近ごろの着順の組',run:L(K.近走)},
  {id:28,group:'学習',name:'休みの長さ',run:L(K.休み)},
  {id:29,group:'独自',name:'3着までに入る割合の順位',run:L(K.安定)},
  {id:30,group:'統計',name:'統計の模型（細かめ）',run:(c,m,cfg)=>statQ(c,m,cfg,0)},
  {id:31,group:'統計',name:'統計の模型（中くらい）',run:(c,m,cfg)=>statQ(c,m,cfg,1)},
  {id:32,group:'独自',name:'近ごろの着順',run:P('近ごろの着順',32)},
  {id:33,group:'統計',name:'時間の模型',run:(c,m,cfg)=>statQ(c,m,cfg,3)},
  {id:34,group:'独自',name:'全組均等',run:c=>normalize(new Float64Array(c.combos.length).fill(1))},
  {id:35,group:'統計',name:'統計の模型（控えめ）',run:(c,m,cfg)=>statQ(c,m,cfg,2)},
  {id:36,group:'独自',name:'エンジンの合意',run:(c,m,cfg,done)=>{const n=new Float64Array(c.combos.length),T=Math.max(1,Math.round(cfg.k.consTop36));for(const [id,p] of done)if(AGREE.has(id))for(const i of [...p.keys()].sort((a,b)=>p[b]-p[a]).slice(0,T))n[i]++;return normalize(Array.from(n,x=>1+x**cfg.k.consPow36))}}
];
export const autoDefaults=Object.freeze({
  sport:'auto',
  beta:{7:1,8:.8,9:.6,11:.7,12:.7,13:.5,14:.4,15:.3,16:.5,17:.5,18:.3,32:.5},
  smooth:4,sharpen:{},gamma:defaults.gamma,comb:defaults.comb,use:null,engineSet:defaults.engineSet,
  // 初めの重み：時間の模型と統計の模型を中心に（6.31.0からの予想と同じ所から始める）
  meta:{first:{33:.5,31:.3,30:.1,35:.1},stack:[10,100,1000]},
  // 統計の模型の変数：初めの重みの信じ方・何着まで学ぶか・初めの重みの強さ・2着と3着の決まり方・4着より後ろの重み・個人差の信じ方・濡れた走路を分けるか・使わない項目
  stat:{lams:[.4,1,2.5],depth:7,scale:START.scale,g2:START.g2,g3:START.g3,deep:START.deep,keep:START.keep,wet:true,off:[]},
  time:{...TSTART}, // 時間の模型の変数：タイムのばらつき・大きく遅れる人の割合・初めの値の信じ方
  k:{floor:.01,capTop3:.97,consTop36:10,consPow36:2,selfBands:10}
});
SPORTS.set('auto',{name:'オート',rate:.7,engines:autoEngines,defaults:autoDefaults,scopes:['全体','グレード'],scopeName:{グレード:'走路'},
  stats:cfg=>{const {lams,...o}=cfg.stat;return [...lams.map(lam=>new OtoStat({...o,lam})),new OtoTime(cfg.time)]},
  // 統計の模型と時間の模型だけの案（学習のループが試す）
  moves(c,{put,scale}){
    const S=c.stat,T=c.time,st=(k,label,ok)=>scale('stat.'+k,'統計の模型の'+label,S[k],(x,v)=>{x.stat[k]=v},ok),tm=(k,label,ok)=>scale('time.'+k,'時間の模型の'+label,T[k],(x,v)=>{x.time[k]=v},ok);
    st('scale','初めの重みの強さ');st('g2','2着の決まり方',v=>v>.2&&v<2);st('g3','3着の決まり方',v=>v>.2&&v<2);st('deep','4着より後ろから学ぶ強さ',v=>v>0&&v<=1);st('keep','個人差を平均へ寄せる強さ',v=>v>=.5&&v<=30);
    for(const v of [S.depth-1,S.depth+1])if(v>=3&&v<=7)put('stat.depth.'+v,'統計の模型が学ぶ着順 '+S.depth+'着まで→'+v+'着まで',x=>{x.stat.depth=v});
    put('stat.wet','統計の模型で、濡れた走路を'+(S.wet?'分けずに学ぶ':'分けて学ぶ'),x=>{x.stat.wet=!S.wet});
    for(let j=1;j<BASE.length;j++){const off=S.off.includes(j);put('stat.off.'+j,'統計の模型で「'+BASE[j]+'」を'+(off?'使う':'使わない'),x=>{x.stat.off=off?S.off.filter(i=>i!==j):[...S.off,j].sort((a,b)=>a-b)})}
    tm('sc','タイムのばらつき',v=>v>.4&&v<2.5);tm('tail','大きく遅れる人の割合',v=>v>0&&v<.5);tm('lam','タイムの差の信じ方')},
  // 変数の一覧に出す、この競技だけの行
  vars(c){const S=c.stat,T=c.time,how='学習のループ';return [{name:'統計の模型',value:'初めの重みの信じ方'+S.lams.join('・')+'／初めの重みの強さ'+S.scale+'／2着・3着の決まり方'+S.g2+'・'+S.g3+'／'+S.depth+'着まで学ぶ（4着より後ろの強さ'+S.deep+'）／個人差の寄せ方'+S.keep+'／濡れた走路は'+(S.wet?'分けて学ぶ':'分けない')+'／使わない項目 '+(S.off.map(j=>BASE[j]).join('・')||'なし')+'／自分で見つけて足した項目 '+((S.kake||[]).map(nameOf).join('・')||'なし'),how},{name:'時間の模型',value:'タイムのばらつき'+T.sc+'／大きく遅れる人の割合'+T.tail+'／タイムの差の信じ方'+T.lam,how}]},
  kuse:{names:SOZAI,base:BASE.length,rows:sozai,late:{from:LATE,has:kuwashii}},
  // 払戻の見込み（core/harai.mjs）に使う、選手ごとの項目
  riderX:c=>c.F.X.map(v=>v.slice(0,BASE.length)),
  prepare(c){c.byN=new Map(c.riders.map(r=>[r.n,r]));prepare(c)},shapes:shapesOf,
  remember(c,top,add){for(const r of c.riders){const hit=top.has(r.n)?1:0;for(const f of Object.values(K))add(f(c,r),hit)}}});
