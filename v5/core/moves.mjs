// 学習のループが試す「1手」の一覧（6.18.0）。今の値から、変数を1つだけ動かした案を、もれなく・同じものを二度出さずに並べる。
//  前は、でたらめに1つずつ選んでいたので、同じ案を何百回も試し、答えが変わらない案（効かない変数）も「失敗」と数えていた。
//  固定は「1点100円」と「見送りなし」。買う区分（荒れ専門）と買う帯（区分通り）は利用者が決めた運用なので、ここには入れない。
//  値として意味がある範囲（正の数・割合は0〜1・整数は1以上）のほかに、上限・下限は置かない。
//  id：変数の名前＋向き。W：変数ごとの動かす幅（ループが自分で直す。無ければ初めの幅）
import {enginesOf,sportOf,withDefaults} from './engines.mjs';
import {grid} from './meta.mjs';
import {nameOf} from './kuse.mjs';
import {withPolicyDefaults,STAR_BASES,OWN_ANA_MIN,houMode} from './policy.mjs';
import {predictionHouList,kongo,nameHou} from './houshiki.mjs';

const sig=x=>+x.toPrecision(4),r10=x=>Math.round(10*x)/10;
export const K_NAMES={floor:'全組に残す確率',capTop3:'学習の3着内の確率の上限',top3Floor10:'3連対率0の選手に残す確率',lineSize13:'ラインの人数の上乗せ',solo14:'単騎の差し引き',notNige14:'先頭が自力でないときの差し引き',
  jiriki16:'自力の度合いの効き',prior16:'自力の度合いの事前の件数',prior17:'位置取りの事前の件数',consTop36:'合意を数える上位の組の数',consPow36:'合意の強め方',selfBands:'自己較正の帯の数'};
const K_ENGINE={top3Floor10:[10],lineSize13:[13],solo14:[14],notNige14:[14],jiriki16:[16],prior16:[16],prior17:[17],consTop36:[36],consPow36:[36],selfBands:[1,2,3,5]};
const K_INT=new Set(['consTop36','selfBands']);
export const SCOPES=['全体','車立','グレード','種別','日目']; // 区分・票数（オッズ・票数から決まる）は予想の分け方に使わない
// 初めの動かす幅：割合の境目は±5ポイント、ほかは何倍・何分の1
//  6.63.0：意味のある範囲がせまい変数は、初めから細かく動かす。前は3倍・3分の1でしか試さず、増やす側が範囲の外に出るので、片方の遠い値しか試せていなかった（着の決まり方 0.8→2.4 は作れず、0.27だけ）
const SEMAI={'stat.g2':1.15,'stat.g3':1.15,'stat.deep':1.5,'k.capTop3':1.02,houMin:1.2,honYen:1.15,obi0:1.15,obi1:1.3,miMin:1.2,miTen:.2,masu:1.1,wakuMin:1.1,modoB:1.4};
export const widthOf=v=>SEMAI[v]?SEMAI[v]:v==='valueMix'||v==='aimGate'?.15:v==='aimPow'?.1:v==='aimFav'?.5:v==='aimVote'?.05:/^(typeQ|anaQ|bigQ|bands|starQ)/.test(v)?.05:/^(stat|comb)/.test(v)?3:v==='meta.sharp'?1.2:/^(meta|smooth|valueMax|gamiQ)/.test(v)?2:1.5;

// 予想の案
//  kuse：くせ探し（6.62.0、kuse.mjs）が見つけた、材料に足す掛け合わせ
export function modelMoves(cfg,W={},kuse=[]){
  const c=withDefaults(cfg),engines=enginesOf(c),Sp=sportOf(c),out=[],put=(id,change,edit)=>{const v=structuredClone(c);edit(v);out.push({id,change,value:v})};
  const name=id=>'「'+engines[id-1].name+'」',w=id=>W[id]??widthOf(id);
  // 大きさを何倍・何分の1にする（ok：意味のある範囲か）
  const scale=(id,label,old,set,ok=v=>v>0)=>{if(!(old>0))return;const f=w(id);for(const [d,v] of [['+',sig(old*f)],['-',sig(old/f)]])if(v!==old&&ok(v))put(id+d,label+' '+old+'→'+v,x=>set(x,v))};
  // エンジンを使い始める・やめる（最低1つは残す）
  for(const e of engines){const on=c.use.includes(e.id);if(on&&c.use.length<2)continue;
    put('use.'+e.id,name(e.id)+(on?'を予想に使うのをやめる':'を予想に使い始める'),x=>{x.use=on?x.use.filter(i=>i!==e.id):[...x.use,e.id].sort((a,b)=>a-b)})}
  for(const id of c.use){if(id===34)continue; // 全組均等は、強さを変えても同じ
    scale('sharpen.'+id,name(id)+'の確信の強さ',c.sharpen[id]??1,(x,v)=>{x.sharpen[id]=v});
    if(c.beta[id]>0)scale('beta.'+id,name(id)+'の効き',c.beta[id],(x,v)=>{x.beta[id]=v})}
  for(const [k,old] of Object.entries(c.k)){const need=K_ENGINE[k];if(need&&!need.some(i=>c.use.includes(i)))continue;const label='エンジンの中の数「'+(K_NAMES[k]||k)+'」';
    if(K_INT.has(k)){for(const [d,v] of [['+',old+1],['-',old-1]])if(v>=1)put('k.'+k+d,label+' '+old+'→'+v,x=>{x.k[k]=v})}
    else scale('k.'+k,label,old,(x,v)=>{x.k[k]=v},v=>v>0&&(!/floor|cap/i.test(k)||v<1))}
  scale('smooth','学習データの控えめさ',c.smooth,(x,v)=>{x.smooth=v});
  // 仕上げの直し（6.58.0）：組の形ごとの、見込みと実際のずれ。初めは使わない
  if(c.shapeK>0){scale('shapeK','組の形のずれを直す控えめさ',c.shapeK,(x,v)=>{x.shapeK=v});put('shapeK.0','組の形のずれを直すのをやめる',x=>{x.shapeK=0})}else put('shapeK.40','組の形ごとに、見込みと実際のずれを直す',x=>{x.shapeK=40});
  scale('line','同じラインの上乗せ',c.lineBonus,(x,v)=>{x.lineBonus=v});
  // 統計の模型
  c.stat.lams.forEach((old,i)=>scale('stat.lams'+i,'統計の模型の事前の強さ（'+['細かめ','中くらい','控えめ'][i]+'）',old,(x,v)=>{x.stat.lams[i]=v}));
  scale('stat.lam2','統計の模型の2段目（ラインの結びつき）の事前の強さ',c.stat.lam2,(x,v)=>{x.stat.lam2=v});
  scale('stat.lamT','統計の模型の確率の鋭さの事前の強さ',c.stat.lamT,(x,v)=>{x.stat.lamT=v});
  if(Sp?.moves)Sp.moves(c,{put,scale});else put('stat.depth','統計の模型が使う着順 '+(c.stat.depth>=9?'全部→上位3着':'上位'+c.stat.depth+'着→全部'),x=>{x.stat.depth=c.stat.depth>=9?3:99});
  if(!Sp||Sp.kuse){const K=c.stat.kake||[],has=new Set(K.map(nameOf));K.forEach((p,i)=>put('stat.kake-'+nameOf(p),'自分で足した材料「'+nameOf(p)+'」を外す',x=>{x.stat.kake=K.filter((_,j)=>j!==i);if(!x.stat.kake.length)delete x.stat.kake}));
    // 外してあった材料が見つかったときは、足すのではなく、また使うようにする
    for(const p of kuse){const i=p[1]==null&&Sp?Sp.kuse.names.indexOf(p[0]):-1;if(i>=0&&i<Sp.kuse.base){if(c.stat.off.includes(i))put('stat.kake+'+nameOf(p),'外してあった材料「'+p[0]+'」を、また使う（くせ探し）',x=>{x.stat.off=c.stat.off.filter(j=>j!==i)})}
      else if(!has.has(nameOf(p)))put('stat.kake+'+nameOf(p),'材料に「'+nameOf(p)+'」を足す（くせ探し）',x=>{x.stat.kake=[...K,p]})}}
  // 着順の読み（7.5.0、競輪）：これまで、ここの数値だけは、学習のループの外にあった
  if(c.jun){scale('jun.gamma','着順の読みで、統計の模型の順番を信じる強さ',c.jun.gamma,(x,v)=>{x.jun.gamma=v});scale('jun.lamJ','着順の読みの控えめさ（選手の材料）',c.jun.lamJ,(x,v)=>{x.jun.lamJ=v});scale('jun.lamL','着順の読みの控えめさ（ラインの前後）',c.jun.lamL,(x,v)=>{x.jun.lamL=v});
    if(c.jun.sen>0)scale('jun.lamB','着順の読みの控えめさ（先頭のバックの回数）',c.jun.lamB,(x,v)=>{x.jun.lamB=v});put('jun.sen','着順の読みに、先頭のバックの回数を'+(c.jun.sen>0?'使うのをやめる':'使う'),x=>{x.jun.sen=c.jun.sen>0?0:1})}
  // メタループ
  const m={...grid,...c.meta},list=a=>a.join('・');
  for(const k of Sp?Sp.scopes:SCOPES){const on=m.scope.includes(k);if(on&&m.scope.length<2)continue;put('scope.'+k,'学習者の分け方'+(on?'から「'+(Sp?.scopeName?.[k]||k)+'」を外す':'に「'+(Sp?.scopeName?.[k]||k)+'」を戻す'),x=>{x.meta.scope=on?m.scope.filter(s=>s!==k):[...m.scope,k]})}
  for(const [k,label] of [['stack','まとめて学ぶ強さ'],['eta','少しずつ直す速さ'],['sharp','確信の強さの候補'],['mix','まとめ役の直す速さ']]){const f=w('meta.'+k);
    for(const [d,v] of [['+',m[k].map(x=>sig(x*f))],['-',m[k].map(x=>sig(x/f))]])put('meta.'+k+d,label+' '+list(m[k])+'→'+list(v),x=>{x.meta[k]=v})}
  scale('meta.share','信じなくなった学習者へ戻す割合',m.share,(x,v)=>{x.meta.share=v},v=>v>0&&v<1);
  scale('meta.floor','確率の下限',m.floor,(x,v)=>{x.meta.floor=v},v=>v>0&&v<1/engines.length);
  scale('meta.levelEvery','メタループの段を増やす間隔（R）',m.levelEvery,(x,v)=>{x.meta.levelEvery=Math.round(v)},v=>v>=1);
  return out;
}

// 買う側の見込みの案（6.21.0で予想の案から分けた）：締切のオッズと来やすさを見込む変数（cfg.comb）。予想には関わらないので、買い方の案と同じ「見込みの回収率」で比べる。値は cfg.comb だけ
export function buyMoves(comb,W={}){
  const c=withDefaults({comb}).comb,out=[],put=(id,change,ch)=>out.push({id,change,value:{...structuredClone(c),...ch}});
  const scale=(k,label)=>{const id='comb.'+k,f=W[id]??widthOf(id);for(const [d,v] of [['+',sig(c[k]*f)],['-',sig(c[k]/f)]])if(v!==c[k]&&v>0)put(id+d,label+' '+c[k].toLocaleString('ja-JP')+'→'+v.toLocaleString('ja-JP'),{[k]:v})};
  scale('own','自分の予想の重みを0に寄せる強さ');scale('lam','3連複と3連単をどれだけ信じるかの、初めの値の強さ');scale('tanK','3連単のオッズを半分信じる票数');scale('flowLam','締切までの動き方の、初めの値の強さ（レース何件分）');scale('flowTop','締切までの動き方を学ぶのに使う組の、オッズの上');
  for(const d of [.25,-.25]){const v=sig(c.flowPow+d);if(v>=0)put('comb.flowPow'+(d>0?'+':'-'),'締切までの動き方を、人気の組にどれだけ合わせるか '+c.flowPow+'→'+v,{flowPow:v})}
  for(const [k,label] of [['fuku','締切5分前からの3連複'],['tan3','締切5分前からの3連単'],['fukuFar','1時間前からの3連複'],['tan3Far','1時間前からの3連単']])[['人気の分',.05],['割安の分',.1]].forEach(([part,d],i)=>{for(const [m,v] of [['+',sig(c[k][i]+d)],['-',sig(c[k][i]-d)]])put('comb.'+k+i+m,label+'の動き（'+part+'）の初めの値 '+c[k][i]+'→'+v,{[k]:c[k].map((x,j)=>j===i?v:x)})});
  return out;
}

export const TYPE_BASES=['穴の狙いやすさ','荒れの見込み','1番人気の配当','混戦度','荒れ具合'];
export const RANKS=['割安','予想','期待値','補正','市場'];
// 並べ方の、画面に出す言い方
export const RANK_NAME={割安:'割安な順',予想:'来やすい順',期待値:'期待値の高い順',補正:'来やすい順（3連複のオッズを補正）',市場:'人気順'};
export const PICK_MODES=['帯で来やすい順','帯'];
// 2点目からの条件の段：競輪の見込みは100円あたり75円がふつうなので、その前後を細かくする（100円以上だけでは、ほとんどのレースが1点になる）
export const EV_STEPS=[0,.7,.75,.8,.85,.9,1];
// 買い方の案。どれも「見込みの回収率」（締切後のオッズから出す）で比べる。
//  固定（1点100円・見送りなし）と利用者の運用（買う区分・買う帯）のほかは、すべての変数を動かす。今の買い方では答えが変わらない変数は、ループが「効かない」と見分けて飛ばす
export function policyMoves(pol,W={},sport=null){
  const p=withPolicyDefaults(pol),out=[],put=(id,change,ch)=>out.push({id,change,value:withPolicyDefaults({...structuredClone(p),...ch})}),w=id=>W[id]??widthOf(id),pt=x=>Math.round(1000*x)/10+'％';
  const swap=(id,label,key,list)=>{for(const t of list)if(t!==p[key])put(id+'.'+t,label+' 「'+p[key]+'」→「'+t+'」',{[key]:t})};
  // 並んだ境目の1つを、±d 動かす（順番が入れ替わらず、0〜1の中にあるときだけ）
  const edge=(id,label,arr,i,set)=>{const d=w(id);for(const [k,v] of [['+',sig(arr[i]+d)],['-',sig(arr[i]-d)]]){const a=[...arr];a[i]=v;if(a.every((x,j)=>x>0&&x<1&&(j===0||x>a[j-1])))put(id+k,label+' '+pt(arr[i])+'→'+pt(v),set(a))}};
  // 方式と区分を判別するとき（7.0.0）：当たりやすさの重み・区分ごとの「増えた」とみなす戻り・点数の上限・使う方式
  if(houMode(p)){
    const H=predictionHouList(sport,9),rin=kongo(sport); // 競輪（方式を組み合わせる）は、組の選び方の変数が別（kumiai.mjs）
    if(!rin){const f=w('houA');for(const [d,v] of [['+',sig(p.houA*f)],['-',sig(p.houA/f)]])put('houA'+d,'方式を選ぶときの、当たりやすさの重み '+sig(p.houA)+'→'+v,{houA:v})}
    if(!rin)['堅め','標準','荒れ'].forEach((t,i)=>{const d=.2*(w('houGoal'+i)-1);for(const [m,v] of [['+',sig(p.houGoal[i]+d)],['-',sig(p.houGoal[i]-d)]])if(v>=1)put('houGoal'+i+m,'「'+t+'」の区分で、増えたとみなす戻り '+sig(p.houGoal[i])+'倍→'+v+'倍',{houGoal:p.houGoal.map((x,j)=>j===i?v:x)})});
    if(!rin)for(const v of [p.ptsCap+1,p.ptsCap-1])if(v>=1)put('ptsCap.'+v,'1レースの点数の上限 '+p.ptsCap+'点→'+v+'点',{ptsCap:v});
    if(rin){const f=w('houMin');for(const [d,v] of [['+',sig(p.houMin*f)],['-',sig(p.houMin/f)]])if(v<.5)put('houMin'+d,'1点ごとに求める、当たる見込みの増え方の下限 '+pt(p.houMin)+'→'+pt(v),{houMin:v})}
    if(rin){const f=w('miMin');for(const [d,v] of [['+',sig(p.miMin*f)],['-',sig(p.miMin/f)]])if(v>=.01&&v<=.5)put('miMin'+d,'見送る線（3点のときの、どれか1つでも当たる見込み） '+pt(p.miMin)+'未満→'+pt(v)+'未満',{miMin:v})}
    if(rin){const f=w('masu');for(const [d,v] of [['+',sig(p.masu*f)],['-',sig(p.masu/f)]])if(v>=1&&v<=5)put('masu'+d,'点数を決めるときの、「増えた」とみなす戻り 使った額の'+sig(p.masu)+'倍→'+v+'倍',{masu:v})}
    if(rin){const d=w('miTen');for(const [m,v] of [['+',sig(Math.min(1,p.miTen+d))],['-',sig(Math.max(0,p.miTen-d))]])if(v!==p.miTen)put('miTen'+m,'点数が少ないレースの、見送る線の下げ方 '+sig(p.miTen)+'→'+v+'（0＝同じ線、1＝点数に比例）',{miTen:v})}
    if(rin)for(const v of [p.jikuN+1,p.jikuN-1])if(v>=1&&v<=5)put('jikuN.'+v,'軸の候補 '+p.jikuN+'人→'+v+'人',{jikuN:v});
    if(rin){const f=w('modoB');for(const [d,v] of [['+',p.modoB<.25?.5:sig(p.modoB*f)],['-',p.modoB<=.5?0:sig(p.modoB/f)]])if(v!==p.modoB&&v<=20)put('modoB'+d,'組を選ぶときの、戻りの見込みの重み '+sig(p.modoB)+'→'+v,{modoB:v})}
    if(rin){const f=w('wakuMin');for(const [d,v] of [['+',sig(p.wakuMin*f)],['-',sig(p.wakuMin/f)]])if(v>=.001&&v<=.2)put('wakuMin'+d,'中穴・大穴の枠に求める、当たる見込みの下限 '+pt(p.wakuMin)+'→'+pt(v)+'（大穴は、もっと低くてよい）',{wakuMin:v})}
    if(rin)for(const [i,nm] of [[0,'中穴'],[1,'大穴']]){const f=w('obi'+i);for(const [d,v] of [['+',10*Math.round(p.obi[i]*f/10)],['-',10*Math.round(p.obi[i]/f/10)]]){const o=p.obi.map((x,j)=>j===i?v:x);if(o[0]>=2500&&o[0]<o[1]&&o[1]<=100000&&v!==p.obi[i])put('obi'+i+d,nm+'とみなす線（当たったときの戻りの見込み） '+p.obi[i].toLocaleString('ja-JP')+'円→'+v.toLocaleString('ja-JP')+'円',{obi:o})}}
    if(rin){const f=w('honYen');for(const [d,v] of [['+',10*Math.round(p.honYen*f/10)],['-',10*Math.round(p.honYen/f/10)]])if(v>=500&&v<2500&&v!==p.honYen)put('honYen'+d,'穴とみなす線（当たったときの戻りの見込み） '+p.honYen.toLocaleString('ja-JP')+'円→'+v.toLocaleString('ja-JP')+'円',{honYen:v})}
    for(const h of rin?[]:H){const off=p.houOff.includes(h);if(!off&&H.filter(x=>!p.houOff.includes(x)).length<2)continue;put('houOff.'+h,'「'+nameHou(h,sport)+'」を'+(off?'、また使う':'使わない'),{houOff:off?p.houOff.filter(x=>x!==h):[...p.houOff,h]})}
    return out;
  }
  // 予想だけで決めるとき（6.44.0）：効く変数だけを動かす。オッズに関わる変数は、答えが変わらないので試さない
  if(p.noOdds){
    if(!p.areAll)edge('typeQ1','①「荒れ」と見る境目（穴が来る見込みを、それまでのレースと並べて、下から）',p.typeQ,1,a=>({typeQ:a}));
    if(!p.areAll){const v0=p.typeWin||0,t=v=>v?'直近'+v+'R':'全部';for(const v of v0?[Math.round(v0/2),v0*2,0]:[100,300])if(v!==v0&&(v===0||v>=30))put('typeWin.'+v,'①境目を決める履歴 '+t(v0)+'→'+t(v),{typeWin:v})}
    for(const v of [p.ptsCap+1,p.ptsCap-1])if(v>=1)put('ptsCap.'+v,'1レースの点数の上限 '+p.ptsCap+'点→'+v+'点',{ptsCap:v});
    {const f=1+(w('ownAna')-1)*.4;for(const [d,v] of [['+',sig(p.ownAna*f)],['-',Math.max(OWN_ANA_MIN,sig(p.ownAna/f))]])if(v!==p.ownAna)put('ownAna'+d,'穴とみなす境目 約'+r10(p.ownAna)+'→'+r10(v)+'回に1回より来にくい組',{ownAna:v})}
    if(p.ptsCap>1){const f=1+(w('ownAdd')-1)*.5;for(const [d,v] of [['+',sig(p.ownAdd*f)],['-',sig(p.ownAdd/f)]])put('ownAdd'+d,'2点目からの条件（来る見込み） '+pt(p.ownAdd)+'以上→'+pt(v)+'以上',{ownAdd:v})}
    if(p.ownEdge>0){const f=1+(w('ownEdge')-1)*.35;for(const [d,v] of [['+',sig(p.ownEdge*f)],['-',sig(p.ownEdge/f)]])put('ownEdge'+d,'みんなが選びすぎる組を外す境目 約'+sig(p.ownEdge)+'倍→約'+v+'倍',{ownEdge:v});put('ownEdge.0','みんなが選びすぎる組を外すのをやめる',{ownEdge:0})}else put('ownEdge.0.8','みんなが選びすぎる組（来る見込みが、みんなの選び方の0.8倍に届かない）を外す',{ownEdge:.8});
    if(p.ownPay>0){const f=1+(w('ownPay')-1)*.5;for(const [d,v] of [['+',sig(p.ownPay*f)],['-',sig(p.ownPay/f)]])put('ownPay'+d,'安くなりそうな組を外す境目 約'+Math.round(p.ownPay)+'円→約'+Math.round(v)+'円',{ownPay:v});put('ownPay.0','安くなりそうな組を外すのをやめる',{ownPay:0})}else put('ownPay.700','安くなりそうな組（約700円より安い）を外す',{ownPay:700});
    for(const v of [p.ownUma+.25,p.ownUma-.25])if(v>=0&&v<=1)put('ownUma.'+sig(v),'穴の並べ方に、払戻の見込みを混ぜる強さ '+sig(p.ownUma)+'→'+sig(v),{ownUma:sig(v)});
    // 2点目からの条件（うまみ）と、買うレースの選び方（6.63.0）
    if(p.ptsCap>1){const f=1+(w('addBack')-1)*.2,b=Math.round(p.addBack),say=v=>v>0?v+'円以上':'なし';for(const [d,v] of b>0?[['+',Math.max(b+1,Math.round(b*f))],['-',Math.min(b-1,Math.round(b/f))],['.0',0]]:[['.65',65],['.75',75]])if(d==='.0'||v>0)put('addBack'+d,'2点目からの、うまみの条件 '+say(b)+'→'+say(v),{addBack:v})}
    if(p.areAll)put('pickUma.'+!p.pickUma,'買うレースの選び方 '+(p.pickUma?'うまみの大きい順→元の順（荒れそうな順）':'元の順（荒れそうな順）→うまみの大きい順'),{pickUma:!p.pickUma});
    // 締切前の見きわめ（6.64.0）：うまみの基準と、朝に決めるレースの数
    if(p.areAll){const b=p.pickMin,f=1+(w('pickMin')-1)*.05,say=v=>v>0?v+'円以上':'なし';for(const [d,v] of b>0?[['+',Math.max(b+1,Math.round(b*f))],['-',Math.min(b-1,Math.round(b/f))],['.0',0]]:[['.80',80]])if(d==='.0'||v>0)put('pickMin'+d,'締切前に見きわめる、うまみの基準 '+say(b)+'→'+say(v),{pickMin:v});
      if(b>0){const s=p.pickSure,g=1+(w('pickSure')-1)*.5;for(const [d,v] of s>0?[['+',Math.max(s+1,Math.round(s*g))],['-',Math.min(s-1,Math.round(s/g))]]:[['.3',3],['.12',12]])put('pickSure'+d,'朝に決めるレースの数 '+s+'→'+v,{pickSure:v})}}
    if(!p.areAll)for(const v of [p.minN.hist*2,Math.round(p.minN.hist/2)])if(v>=1&&v!==p.minN.hist)put('minN.hist.'+v,'区分を記録の割合で決め始める件数 '+p.minN.hist+'R→'+v+'R',{minN:{...p.minN,hist:v}});
    return out}
  // どのレースを買うか
  swap('type','①区分の決め方','typeBasis',TYPE_BASES);
  if(p.typeBasis==='穴の狙いやすさ'){
   for(const [k,v] of [['+',sig(p.aimPow+w('aimPow'))],['-',sig(Math.max(0,p.aimPow-w('aimPow')))]])if(v!==p.aimPow)put('aimPow'+k,'①狙いやすさで、来る見込みを見る強さ '+p.aimPow+'→'+v,{aimPow:v});
   put('aimNao.'+!p.aimNao,'①買うレースを選ぶとき、見込みの甘さを'+(p.aimNao?'直さない':'直す'),{aimNao:!p.aimNao});
   for(const [key,label] of [['aimFav','①1番人気に票が集まったレースを避ける強さ'],['aimVote','①票が多く入ったレースを選ぶ強さ']])for(const [k,v] of [['+',sig(p[key]+w(key))],['-',sig(Math.max(0,p[key]-w(key)))]])if(v!==p[key])put(key+k,label+' '+p[key]+'→'+v,{[key]:v});
   for(const [k,v] of [['+',sig(Math.min(.8,p.aimGate+w('aimGate')))],['-',sig(Math.max(0,p.aimGate-w('aimGate')))]])if(v!==p.aimGate)put('aimGate'+k,'①荒れそうにないとして外すレースの割合 '+pt(p.aimGate)+'→'+pt(v),{aimGate:v})}
  edge('typeQ1','①「荒れ」と見る境目（それまでのレースと並べて、下から）',p.typeQ,1,a=>({typeQ:a})); // 荒れより手前の境目は、買うレースにも組にも関わらないので動かさない（6.23.0）
  {const f=w('typeSpread');for(const v of [sig(p.typeSpread*f),sig(p.typeSpread/f),0])if(v!==p.typeSpread)put('typeSpread.'+v,'①締切までにオッズが動く幅の、初めの値 '+p.typeSpread+'→'+(v||'0（動かないとみなす）'),{typeSpread:v})
   for(const v of [p.typeSpreadN*2,sig(p.typeSpreadN/2)])if(v>0)put('typeSpreadN.'+v,'①締切までにオッズが動く幅を、記録から学ぶ速さ（初めの値の強さ） '+p.typeSpreadN+'→'+v+'レース分',{typeSpreadN:v});
   put('typeTan.'+!p.typeTan,'①荒れの見込みに3連単のオッズを'+(p.typeTan?'使わない':'使う'),{typeTan:!p.typeTan})}
  {const v0=p.typeWin||0,t=v=>v?'直近'+v+'R':'全部';for(const v of v0?[Math.round(v0/2),v0*2,0]:[100,300])if(v!==v0&&(v===0||v>=30))put('typeWin.'+v,'①区分の境目を決める履歴 '+t(v0)+'→'+t(v),{typeWin:v})}
  // 何点買うか（下限は1点＝見送りなし。上限に天井なし）
  for(const v of [p.ptsCap+1,p.ptsCap-1])if(v>=1)put('ptsCap.'+v,'1レースの点数の上限 '+p.ptsCap+'点→'+v+'点',{ptsCap:v,ptsMin:p.ptsMin.map(x=>Math.min(x,v)),ptsMax:p.ptsMax.map(x=>v>p.ptsCap?Math.max(x,v):Math.min(x,v))});
  {const i=EV_STEPS.indexOf(p.evMin),t=v=>v?Math.round(100*v)+'円以上':'なし';if(p.ptsCap>1)for(const v of new Set([EV_STEPS[i+1],EV_STEPS[i-1],i===0?.8:null]))if(v!=null&&v!==p.evMin)put('evMin.'+v,'2点目からの条件（100円あたりの見込み） '+t(p.evMin)+'→'+t(v),{evMin:v})}
  for(let k=0;k<5;k++)for(const [d,lo,hi] of [['+',p.ptsMin[k]+1,p.ptsMax[k]],['-',p.ptsMin[k],p.ptsMax[k]-1]])if(lo>=1&&hi>=lo&&hi<=Math.max(p.ptsCap,p.ptsMax[k]))put('star'+(k+1)+'.pts'+d,'自信度★'+(k+1)+'の点数 '+p.ptsMin[k]+'〜'+p.ptsMax[k]+'点→'+lo+'〜'+hi+'点',{ptsMin:p.ptsMin.map((x,j)=>j===k?lo:x),ptsMax:p.ptsMax.map((x,j)=>j===k?hi:x)});
  // どの組を買うか（買う帯の中で）
  for(const t of RANKS)if(t!==p.rankBasis)put('rank.'+t,'穴の組の並べ方 「'+(RANK_NAME[p.rankBasis]||p.rankBasis)+'」→「'+(RANK_NAME[t]||t)+'」',{rankBasis:t});swap('pick','買い目の選び方','pickMode',PICK_MODES);swap('buyProb','買うための確率','buyProb',['組み合わせ','予想']);
  edge('anaQ','穴とみなす境目（過去の払戻を並べて、下から）',[p.anaQ,p.bigQ],0,a=>({anaQ:a[0]}));edge('bigQ','大穴とみなす境目（過去の払戻を並べて、下から）',[p.anaQ,p.bigQ],1,a=>({bigQ:a[1]}));
  if(p.ptsCap>1&&p.addMin>0){const f=w('addMin');for(const [d,v] of [['+',sig(p.addMin*f)],['-',sig(p.addMin/f)]])put('addMin'+d,'2点目からの条件（来る見込み） '+pt(p.addMin)+'以上→'+pt(v)+'以上',{addMin:v})}
  if(p.rankBasis==='予想'){const d=w('valueMix');for(const [k,v] of [['+',sig(Math.min(1,p.valueMix+d))],['-',sig(Math.max(0,p.valueMix-d))]])if(v!==p.valueMix)put('valueMix'+k,'穴の組の並べ方で、割安さを見る割合 '+pt(p.valueMix)+'→'+pt(v),{valueMix:v})}
  {const f=w('valueMax');for(const v of [sig(p.valueMax*f),sig(p.valueMax/f)])if(v>1)put('valueMax.'+v,'割安の順で見るオッズの上の限り（帯の下の境目の何倍） '+p.valueMax+'→'+v,{valueMax:v})}
  {const f=w('gamiQ');for(const v of [sig(Math.min(.99,p.gamiQ*f)),sig(p.gamiQ/f)])if(v!==p.gamiQ)put('gamiQ.'+v,'取りガミ防止で見込むオッズの下がり幅（下から） '+pt(p.gamiQ)+'→'+pt(v),{gamiQ:v})}
  for(const v of [sig(p.tau*1.1),sig(p.tau/1.1)])put('tau.'+v,'買う基準（市場の何倍以上） '+p.tau+'→'+v,{tau:v});
  swap('bandBy','帯の決め方','bandBy',['払戻','確率']);swap('bandBasis','帯を3等分する確率','bandBasis',['市場','予想']);edge('bands1','穴の組とみなす境目（確率を人気順に足して、下から）',p.bands,1,a=>({bands:a}));
  // 自信度★と、記録の割合を使い始める件数
  swap('starBasis','②自信度★の元','starBasis',STAR_BASES);p.starQ.forEach((_,i)=>edge('starQ'+i,'②★'+(i+1)+'と★'+(i+2)+'の境目',p.starQ,i,a=>({starQ:a})));
  for(const [k,nm] of [['hist','区分'],['pay','払戻の境目'],['drift','オッズの下がり'],['star','自信度']])for(const v of [p.minN[k]*2,Math.round(p.minN[k]/2)])if(v>=1&&v!==p.minN[k])put('minN.'+k+'.'+v,nm+'を記録の割合で決め始める件数 '+p.minN[k]+'R→'+v+'R',{minN:{...p.minN,[k]:v}});
  return out;
}
// まとめ案の中身は長いので、一言で済ませる所では「まとめ案（10個）」とだけ出す（中身は学習タブの「確かめ中の案」で開ける）
export const brief=c=>String(c||'').replace(/^(まとめ案（\d+個）)：[\s\S]*$/,'$1');
