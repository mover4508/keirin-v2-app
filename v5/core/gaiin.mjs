// 外れとお金の「本当の原因」（6.33.0）：観察 → 分析 → 計画 → 実行 の、分析の所。
//  結果だけを見て原因を決めない。必ず「見込みどおりなら、いくつだったか」と比べて、偶然の範囲と、本当のずれを分ける。
//  ・外れの形：荒れなかった／一人違い／二人以上違い。実際の数と、予想どおりだったときの数を並べる
//  ・選手の種類：種類ごとに、3着までに入った人数と、予想の見込みを比べる。たくさんの種類を見ると、どれかは偶然ずれるので、見た数で割って判定する
//  ・100円の行き先：手数料・穴の割高さ・選び方・運
import {poissonBinomLower} from './stats.mjs';
export const SHAPES=['当たり','荒れなかった','一人違い','二人以上違い'];
const same=(a,b)=>{let n=0;for(const x of a)if(b.includes(x))n++;return n};
const parts=new Map(),split=k=>{let v=parts.get(k);if(!v){if(parts.size>5000)parts.clear();parts.set(k,v=k.split('-'))}return v};
// 1つの組が来たときの、外れの形。T：買った組の並び。low：その組が、買う範囲（穴）より堅いか
export function shapeOf(T,k,low){if(T.includes(k))return '当たり';if(low)return '荒れなかった';const c=split(k);return T.some(t=>same(split(t),c)===2)?'一人違い':'二人以上違い'}
const tail=z=>{const x=Math.abs(z)/Math.SQRT2,t=1/(1+.3275911*x);return Math.min(1,(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-x*x))}; // 両側
// list：[{keys,p,y,T,low}]（p：予想の確率、y：来た組の番号、low(i)：その組が穴より堅いか）
export function shapes(list){
  const R=SHAPES.map(name=>({name,n:0,exp:0,ps:[]}));
  for(const x of list){const e=[0,0,0,0];for(let i=0;i<x.p.length;i++)e[SHAPES.indexOf(shapeOf(x.T,x.keys[i],x.low(i)))]+=x.p[i];
    const s=e[0]+e[1]+e[2]+e[3]||1;R[SHAPES.indexOf(shapeOf(x.T,x.keys[x.y],x.low(x.y)))].n++;R.forEach((r,j)=>{r.exp+=e[j]/s;r.ps.push(e[j]/s)})}
  for(const r of R){const lo=poissonBinomLower(r.ps,r.n),hi=r.n?1-poissonBinomLower(r.ps,r.n-1):1;r.p=Math.min(1,2*Math.min(lo,hi));delete r.ps}
  return {n:list.length,rows:R};
}
// list：[{keys,p,y,of}]（of：種類の名前 → その種類の車番の並び）。3着までに入る人数の、見込みと実際
export function kinds(list,names){
  return names.map(name=>{let cars=0,n=0,exp=0,v=0;
    for(const x of list){const S=x.of[name];if(!S?.length)continue;cars+=S.length;const s=S.map(String);let m=0,m2=0,z=0;
      for(let i=0;i<x.p.length;i++){const c=same(split(x.keys[i]),s);m+=x.p[i]*c;m2+=x.p[i]*c*c;z+=x.p[i];if(i===x.y)n+=c}
      m/=z||1;exp+=m;v+=m2/(z||1)-m*m}
    // 見込みの散らばりが小さい（数が少ない）種類は、判定しない
    return {name,cars,n,exp,few:v<5,p:v<5?1:tail((n-exp)/Math.sqrt(v))}});
}
// 7.0.0：1人ずつの「3着までに入る見込み」から数える。list：[{p3,ns,top,of}]（ns：番号の並び、top：3着までに入った番号）
export function kindsP(list,names){
  return names.map(name=>{let cars=0,n=0,exp=0,v=0;for(const x of list)for(const c of x.of[name]||[]){const i=x.ns.indexOf(+c);if(i<0)continue;const p=Math.min(1,x.p3[i]);cars++;exp+=p;v+=p*(1-p);if(x.top.includes(+c))n++}
    return {name,cars,n,exp,few:v<5,p:v<5?1:tail((n-exp)/Math.sqrt(v))}});
}
// 原因と呼ぶのは、見た数で割り引いても偶然とは言いにくいものだけ
export function causesOf(S,K,level=.05){const all=[...S.rows.map(r=>({...r,kind:'形'})),...K.map(r=>({...r,kind:'種類'}))].filter(r=>!r.few&&r.exp>0),m=all.length;return all.filter(r=>r.p<level/m).sort((a,b)=>a.p-b.p).map(({name,kind,n,exp,p})=>({name,kind,n,exp,p,over:n<exp}))}
export function say(c){return c.kind==='計画'?'「'+c.name+'」（実際'+c.n+'・見込み'+c.exp.toFixed(1)+'）':c.kind==='種類'?'「'+c.name+'」の選手を'+(c.over?'高く':'低く')+'見すぎている（3着までに 実際'+c.n+'人・見込み'+Math.round(c.exp)+'人）':'「'+c.name+'」が見込みより'+(c.over?'少ない':'多い')+'（実際'+c.n+'回・見込み'+Math.round(c.exp)+'回）'}

// ── 競輪の選手の種類（予想に使う出走表の値だけ。オッズや人気は使わない）
export const KEIRIN=['得点1・2位','得点の低い人','ラインの先頭','番手','三番手','単騎','いちばん強いライン','印のない人','近走が良い','近走が悪い','25歳以下','1番車'];
export function keirinKinds(race){
  const gone=new Set(race.scratched||[]),R=race.riders.filter(x=>!gone.has(x.n)),sc=[...R].sort((a,b)=>(b.score||0)-(a.score||0)),at=new Map(sc.map((x,i)=>[x.n,i+1])),L=new Map(),lined=R.some(x=>x.lineSize>1);
  for(const x of R)L.set(x.line,[...(L.get(x.line)||[]),x.score||0]);
  const top=[...L].map(([l,a])=>[l,Math.max(...a)+a.length]).sort((a,b)=>b[1]-a[1])[0]?.[0],pick=f=>R.filter(f).map(x=>x.n);
  return {'得点1・2位':pick(x=>at.get(x.n)<=2),得点の低い人:pick(x=>at.get(x.n)>=6),ラインの先頭:pick(x=>lined&&x.linePos===1&&x.lineSize>1),番手:pick(x=>x.linePos===2),三番手:pick(x=>x.linePos>=3),単騎:pick(x=>lined&&x.lineSize===1),
    いちばん強いライン:pick(x=>lined&&x.line===top),印のない人:pick(x=>!x.mark),近走が良い:pick(x=>x.form!=null&&x.form<=3),近走が悪い:pick(x=>x.form!=null&&x.form>=5),'25歳以下':pick(x=>x.age>0&&x.age<=25),'1番車':pick(x=>x.n===1)};
}
// 計画：原因が見つかった種類と関係の深い変数。学習のループは、ここに当たる案から先に試す
const LINE=/^(line|k\.(lineSize13|notNige14|jiriki16|prior16|prior17)|stat\.lam2)/,SHARP=/^(meta\.(sharp|stack|eta)|stat\.lamT|k\.capTop3)/,LOW=/^(smooth|k\.(floor|top3Floor10)|meta\.floor|stat\.lams)/,FORM=/^(stat\.(lams|depth)|smooth|meta\.eta)/;
const HANDE=/^((use|beta|sharpen)\.(4|5|15|20|24)(?!\d)|stat\.off\.2$)/,SHISO=/^((use|beta|sharpen)\.(6|7|13|19|21)(?!\d)|stat\.(off\.10$|scale)|time\.)/,KAKU=/^((use|beta|sharpen)\.(11|23|25)(?!\d)|stat\.off\.(5|18)$)/,KURUMA=/^((use|sharpen)\.26(?!\d)|stat\.off\.3$)/,CHIKA=/^((use|beta|sharpen)\.(18|27|32)(?!\d)|stat\.off\.(6|15)$)/;
const BAN=/^((use|sharpen)\.(19|20|23)(?!\d)|stat\.off\.[012]$)/,KINSO=/^((use|beta|sharpen)\.(6|7|10|17|18|21|26)(?!\d)|stat\.off\.(8|9|10|11)$)/,ASHI=/^((use|beta|sharpen)\.(4|5|12|15|24)(?!\d)|stat\.off\.(13|14)$)/,KISHU=/^((use|beta|sharpen)\.(9|14|26|28)(?!\d)|stat\.off\.(21|22|23)$)/,KANKAKU=/^((use|sharpen)\.27(?!\d)|stat\.off\.20$)/;
const WAKU=/^((use|beta|sharpen)\.(5|15|19|20|23|24)(?!\d)|stat\.(g2|g3|off\.(19|22)$))/,JITSU=/^((use|beta|sharpen)\.(7|8|11|17|21|22)(?!\d)|stat\.off\.(5|6|7|8)$)/,TENJI=/^((use|beta|sharpen)\.(6|13|25|26)(?!\d)|stat\.off\.16$)/,MOTOR=/^((use|beta|sharpen)\.(9|14|28)(?!\d)|stat\.off\.(9|10)$)/;
// 計画と実績の差（system.mjs の aims）に近い、買い方の変数
const HOU=i=>new RegExp('^(houA|houGoal'+i+'|ptsCap|houOff)');
const DORE=/^(ownAdd|ownAna|ownEdge|ownPay|ownUma|addBack|ptsCap)/,DONO=/^(typeQ|typeWin|minN|pick)/;
export const RELATED={当たりが見込みより少ない:/^(houA|houGoal|ptsCap|houOff)/,'「堅め」の区分で、当たりが見込みより少ない':HOU(0),'「標準」の区分で、当たりが見込みより少ない':HOU(1),'「荒れ」の区分で、当たりが見込みより少ない':HOU(2),当たりが計画より少ない:DORE,穴の組が見込みより来ない:DONO,荒れるレースを見分けられていない:DONO,'得点1・2位':SHARP,得点の低い人:LOW,ラインの先頭:LINE,番手:LINE,三番手:LINE,単騎:/^(k\.solo14|line|stat\.lam2)/,いちばん強いライン:LINE,印のない人:LOW,近走が良い:FORM,近走が悪い:FORM,'25歳以下':LOW,'1番車':SHARP,一人違い:SHARP,二人以上違い:SHARP,荒れなかった:SHARP,当たり:SHARP,
  // オート（6.45.0）：番号は auto/enjin.mjs のエンジンと、統計の模型の項目
  ハンデ0m:HANDE,いちばん重いハンデ:HANDE,試走がいちばん速い:SHISO,試走が遅い半分:SHISO,S級:KAKU,B級:KAKU,'内の車番（1〜3）':KURUMA,'外の車番（7・8）':KURUMA,近ごろ良い:CHIKA,近ごろ悪い:CHIKA,
  // 競艇（6.53.0）
  '1枠':WAKU,'2枠・3枠':WAKU,'外枠（4〜6）':WAKU,A1級の人:JITSU,B級の人:JITSU,展示タイムがいちばん速い:TENJI,展示タイムが遅い半分:TENJI,モーターが良い:MOTOR,モーターが悪い:MOTOR,スタートがいちばん早い:/^((use|beta|sharpen)\.(4|12|29)(?!\d)|stat\.off\.(11|23)$)/,
  // 中央競馬（6.55.0）：番号は keiba/enjin.mjs のエンジンと、統計の模型の項目
  内の馬番の馬:BAN,外の馬番の馬:BAN,前走3着までの馬:KINSO,前走10着より下の馬:KINSO,近走が良い馬:KINSO,近走が悪い馬:KINSO,前へ行く馬:ASHI,うしろから行く馬:ASHI,騎手が強い馬:KISHU,休み明けの馬:KANKAKU,馬体重が大きく変わった馬:/^stat\.off\.(6|7)$/,走った数が少ない馬:/^(smooth|stat\.(lams|off\.25$)|k\.floor)/};
// 案を、原因に近い順に並べ替える（同じ順位の中は、もとの順のまま）
export function byCause(moves,causes){if(!causes.length)return moves;const at=id=>{const i=causes.findIndex(c=>RELATED[c.name]?.test(id));return i<0?causes.length:i};return moves.map((m,i)=>[at(m.id),i,m]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(x=>x[2])}
export const nearBy=(moves,causes)=>causes.length?moves.filter(m=>causes.some(c=>RELATED[c.name]?.test(m.id))):[];
export const causeKey=causes=>causes.map(c=>c.name+(c.over?'−':'＋')).sort().join('／');

// ── オートレースの選手の種類
export const AUTO=['ハンデ0m','いちばん重いハンデ','試走がいちばん速い','試走が遅い半分','S級','B級','内の車番（1〜3）','外の車番（7・8）','近ごろ良い','近ごろ悪い'];
export function autoKinds(race){
  const R=race.riders.filter(x=>!x.gone),H=Math.max(...R.map(x=>x.hande||0)),T=R.filter(x=>x.trial>0).map(x=>x.trial).sort((a,b)=>a-b),mid=T[Math.floor(T.length/2)],pick=f=>R.filter(f).map(x=>x.n);
  return {ハンデ0m:pick(x=>!x.hande),いちばん重いハンデ:pick(x=>H>0&&x.hande===H),試走がいちばん速い:pick(x=>x.trial>0&&x.trial===T[0]),試走が遅い半分:pick(x=>x.trial>0&&x.trial>mid),S級:pick(x=>/^S/.test(x.rank||'')),B級:pick(x=>/^B/.test(x.rank||'')),
    '内の車番（1〜3）':pick(x=>x.n<=3),'外の車番（7・8）':pick(x=>x.n>=7),近ごろ良い:pick(x=>x.d?.form!=null&&x.d.form<=3),近ごろ悪い:pick(x=>x.d?.form!=null&&x.d.form>=5)};
}

// ── 競艇の選手の種類（6.53.0）。番号は fune/enjin.mjs のエンジンと、統計の模型の項目
export const FUNE=['1枠','2枠・3枠','外枠（4〜6）','A1級の人','B級の人','展示タイムがいちばん速い','展示タイムが遅い半分','モーターが良い','モーターが悪い','スタートがいちばん早い','近ごろ良い','近ごろ悪い'];
export function funeKinds(race){
  const R=race.riders,E=R.filter(x=>x.ex>0).map(x=>x.ex).sort((a,b)=>a-b),mid=E[Math.floor(E.length/2)],S=Math.min(...R.map(x=>x.d?.st??9)),pick=f=>R.filter(f).map(x=>x.n);
  return {'1枠':pick(x=>x.n===1),'2枠・3枠':pick(x=>x.n===2||x.n===3),'外枠（4〜6）':pick(x=>x.n>=4),A1級の人:pick(x=>x.cls==='A1'),B級の人:pick(x=>/^B/.test(x.cls||'')),展示タイムがいちばん速い:pick(x=>x.ex>0&&x.ex===E[0]),展示タイムが遅い半分:pick(x=>x.ex>0&&x.ex>mid),
    モーターが良い:pick(x=>x.m2>=42),モーターが悪い:pick(x=>x.m2>0&&x.m2<28),スタートがいちばん早い:pick(x=>S<9&&x.d?.st===S),近ごろ良い:pick(x=>x.d?.form!=null&&x.d.form<=2.6),近ごろ悪い:pick(x=>x.d?.form!=null&&x.d.form>=4.4)};
}

// ── 中央競馬の馬の種類（6.55.0）
export const KEIBA=['内の馬番の馬','外の馬番の馬','前走3着までの馬','前走10着より下の馬','近走が良い馬','近走が悪い馬','前へ行く馬','うしろから行く馬','騎手が強い馬','休み明けの馬','馬体重が大きく変わった馬','走った数が少ない馬'];
export function keibaKinds(race){
  const R=race.riders,hi=Math.max(...R.map(x=>x.n)),J=R.map(x=>x.d?.jk).filter(x=>x!=null).sort((a,b)=>b-a)[2],pick=f=>R.filter(f).map(x=>x.n);
  return {内の馬番の馬:pick(x=>x.n<=hi/4),外の馬番の馬:pick(x=>x.n>hi*3/4),前走3着までの馬:pick(x=>x.last?.[0]>0&&x.last[0]<=3),前走10着より下の馬:pick(x=>x.last?.[0]>=10),近走が良い馬:pick(x=>x.d?.ar>=.5),近走が悪い馬:pick(x=>x.d?.ar!=null&&x.d.ar<=-.4),前へ行く馬:pick(x=>x.d?.fr>=.5),うしろから行く馬:pick(x=>x.d?.fr!=null&&x.d.fr<=-.4),
    騎手が強い馬:pick(x=>J!=null&&x.d?.jk>=J),休み明けの馬:pick(x=>x.d?.iv>=90),馬体重が大きく変わった馬:pick(x=>x.bd!=null&&Math.abs(x.bd)>=12),走った数が少ない馬:pick(x=>!(x.d?.n>=2))};
}

// どこまで伸ばせるか（6.38.0）：締切のオッズを先に全部知っていて、いちばん良い穴の組と、いちばん良いレースを選べたときの見込み（100円あたり）。
//  rows：[{n:買う点数, evs:[穴の組の、締切後のオッズから出した見込み], buy:今の買い方で買うか, now:今の買い方で選んだ組の見込みの合計}]。買うレースの割合と点数は、今の買い方と同じにそろえる。
//  見込みがいちばん良く見えた組を後から選ぶので、本当の上限はこれより低い。オッズより正確な予想ができない限り、買い方の直しだけではここを超えない
export function ceiling(rows){
  const X=rows.filter(r=>r.n>0&&r.evs.length).map(r=>{const e=[...r.evs].sort((a,b)=>b-a).slice(0,r.n);return {n:e.length,ev:e.reduce((a,b)=>a+b,0)}}).sort((a,b)=>b.ev/b.n-a.ev/a.n),B=rows.filter(r=>r.buy),m=B.length;
  if(!X.length||!m)return null;const T=X.slice(0,m),now=B.reduce((a,x)=>a+x.now,0)/B.reduce((a,x)=>a+x.n,0),e=B.map(x=>x.now/x.n),em=e.reduce((a,x)=>a+x,0)/m,se=m>1?Math.sqrt(e.reduce((a,x)=>a+(x-em)**2,0)/(m-1)/m):Infinity;
  // over：誤差を引いても、100円あたりの見込みが100円を超えているか（買ってよい目安。6.39.0）
  return {races:rows.length,buys:T.length,now,over:now-1.64*se>100,best:T.reduce((a,x)=>a+x.ev,0)/T.reduce((a,x)=>a+x.n,0)};
}
// ── 100円の行き先（競輪）：締切後のオッズから、減った分と増えた分を原因ごとに分ける
//  list：[{stake,back,tickets:[{ev,zone}],rate}]。ev：その組の見込みの払戻（100円あたり）、zone：同じ穴（または大穴）の組を売れ方どおりに買ったときの見込み、rate：手数料を引いた後に戻る割合
export function yen100(list){
  let stake=0,rate=0,zone=0,ev=0,back=0;for(const x of list){stake+=x.stake;back+=x.back;rate+=x.stake*x.rate/100;for(const t of x.tickets){zone+=t.zone;ev+=t.ev}}
  if(!stake)return null;const per=v=>100*v/stake;
  return {races:list.length,back:per(back),hope:per(ev),rows:[{name:'車券の手数料',yen:per(rate)-100},{name:'穴の割高さ',yen:per(zone)-per(rate)},{name:'組の選び方',yen:per(ev)-per(zone)},{name:'運',yen:per(back)-per(ev)}]};
}
