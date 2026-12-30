// 地方競馬の36エンジン（6.68.0）：計算の形は中央競馬（keiba/enjin.mjs）と同じ。材料の値の出し方（chihou/techo.mjs）と、初めの重み、ばんえいの扱いだけがちがう。
//  どのエンジンも、オッズ・人気・票数を使わない。材料は、出馬表（前5走・斤量・馬体重・馬場・これまでの着順の数）と、結果をためた手帳だけ
import {SPORTS} from '../core/engines.mjs';
import {addKind} from '../core/utsushi.mjs';
import {nameOf} from '../core/kuse.mjs';
import {KeibaStat,keibaEngines,keibaDefaults,ITEMS as K0,SOZAI as KS,BAN_J as J,table as uma,junbi,sozai as uSozai} from '../keiba/enjin.mjs';
import {isBan} from './techo.mjs';
const mid=(v,s)=>{const k=v.filter(x=>x!=null&&Number.isFinite(x));if(k.length<2)return v.map(()=>0);const m=k.reduce((a,b)=>a+b,0)/k.length;return v.map(x=>x==null||!Number.isFinite(x)?0:Math.max(-3,Math.min(3,(x-m)*s)))};
// 平地の初めの重み：中央競馬の1年分で学んだ重みを下敷きに、地方競馬のコース（小回り・ダート）に合わせて、先行力と騎手を重くした見当。結果で直る
const HIRA={内の馬番:0,芝で内:.05,ダートで外:.03,負担重量:.05,若さ:.35,牡馬:.1,馬体重:.08,馬体重の変わり方:.08,前走の着順:.12,前走の着差:.12,近走の着順:.15,いちばん良い走り:.05,時計の速さ:.3,上がりの速さ:.12,先行力:.3,近い距離での成績:.1,同じ芝・ダートでの成績:0,同じ競馬場での成績:.15,悪い馬場での成績:.04,距離の変わり方:.02,間隔のあき方:.15,騎手の強さ:.45,調教師の強さ:.2,同じ騎手:.05,相手の強さの変化:0,走ったことがない:-.2,
  力の点:1,クラスで直した着差:.25,力のある馬での騎手の差:-.2,距離をのばす:-.15,前走から2週以内:0,番付:.3,勝った数:0,走った数:0,騎手の腕:.25,調教師の腕:.15,前走の騎手との腕の差:0,'同じ芝・ダートでの最高の走り':.2,関西の馬:0};
// 地方競馬だけの項目：これまでの着順の数（3着までに入った割合。出馬表に書いてある）・中央や、ほかの競馬場から来た馬
//  出馬表には騎手の勝率も書いてあるが、朝の出馬表では全員0％になっている（12/30に本物で確かめた）ので使わない。騎手の強さは、手帳から出す
const TASU=[['これまでの3着まで',.35],['この競馬場での3着まで',.15],['この距離での3着まで',.1],['中央から来た馬',.15],['前走がほかの競馬場',0]];
// ばんえい（帯広）の項目：平地とは別の重みで学ぶ
const BAN=[['ばんえいの力の点',.8],['ばんえいの着差',.2],['ばんえいの近走の着順',.25],['ばんえいの前走の着順',.1],['ばんえいのそりの重さ',.1],['ばんえいの重さの変化',-.15],['ばんえいの騎手の強さ',.4],['ばんえいの騎手の腕',.25],['ばんえいの調教師の強さ',.15],['ばんえいの馬体重',.1],['ばんえいの若さ',.1],['ばんえいの番付',.25],['ばんえいのこれまでの3着まで',.3],['ばんえいの間隔',0],['ばんえいの内の馬番',0]];
export const ITEMS=[...K0,...TASU.map(x=>x[0]),...BAN.map(x=>x[0])];
export const PRIOR=[...K0.map(n=>HIRA[n]??0),...TASU.map(x=>x[1]),...BAN.map(x=>x[1])];
const wari=(e,k=6,m=.3)=>e&&e[0]+e[1]+e[2]+e[3]>0?(e[0]+e[1]+e[2]+k*m)/(e[0]+e[1]+e[2]+e[3]+k):null;
// 1頭ごとの材料：X＝エンジンが見る39項目（中央競馬と同じ並び）、Y＝統計の模型が見る全部の項目（平地とばんえいで、使う所がちがう）
export function table(race){
  const R=race.riders,ban=isBan(race.venue),X=uma(race),col=f=>R.map(f),put=(j,v)=>v.forEach((x,i)=>{X[i][j]=x});
  const rec=mid(col(r=>wari(r.rec?.a)),4);
  if(ban){put(J.負担重量,mid(col(r=>r.kg),.03));put(J.馬体重,mid(col(r=>r.bw||null),.012))}
  const N=ITEMS.length,a=K0.length,b=a+TASU.length,T=ban?null:[rec,mid(col(r=>wari(r.rec?.v)),4),mid(col(r=>wari(r.rec?.m)),4),mid(col(r=>r.d?.jra?1:0),1),mid(col(r=>r.d?.ba??null),1)],
    B=ban?[J.力の点,J.クラスで直した着差,J.近走の着順,J.前走の着順,J.負担重量].map(j=>X.map(x=>x[j])).concat([mid(col(r=>r.d?.kd??null),1)],[J.騎手の強さ,J.騎手の腕,J.調教師の強さ,J.馬体重,J.若さ,J.番付].map(j=>X.map(x=>x[j])),[rec],[J.間隔のあき方,J.内の馬番].map(j=>X.map(x=>x[j]))):null;
  const Y=X.map((x,i)=>{const y=new Float64Array(N);if(ban)B.forEach((v,j)=>{y[b+j]=v[i]});else{y.set(x);T.forEach((v,j)=>{y[a+j]=v[i]})}return y});return {X,Y};
}
const BASE=[[J.力の点,.8],[J.騎手の強さ,.45],[J.時計の速さ,.25],[J.若さ,.3],[J.先行力,.25],[J.番付,.2]];
// くせ探しの素材：いまの項目＋中央競馬の素材のうしろの分（名前は控えに残るので変えない。増やすときは、うしろに足す）
export const SOZAI=[...ITEMS,...KS.slice(K0.length)];
export function sozai(c){return c.QY||(c.QY=uSozai(c).map((q,i)=>Float64Array.from([...c.Y[i],...q.slice(K0.length)])))}
export class ChihouStat extends KeibaStat{static kata0={items:ITEMS,prior:PRIOR,names:SOZAI,sozai,rows:c=>c.Y}}
addKind('ChihouStat',ChihouStat);
export const chihouDefaults=Object.freeze({...keibaDefaults,sport:'chihou'});
const S0=SPORTS.get('keiba');
SPORTS.set('chihou',{...S0,houX:c=>c.Y,name:'地方競馬',defaults:chihouDefaults,engines:keibaEngines,scopes:['全体','グレード'],scopeName:{グレード:'クラス'},
  // 頭数は平均10頭ほど（120組）。中央競馬（平均14頭・364組）より少ないので、穴の境目は20回に1回、大穴は120回に1回より来にくい組から始める
  pol:{...S0.pol,ownAna:20,ownBig:120,ownAdd:.02},
  stats:cfg=>{const {lams,...o}=cfg.stat;return [...lams.map(lam=>new ChihouStat({...o,lam})),new ChihouStat({...o,lam:1,depth:2})]},
  moves(c,{put,scale}){
    const S=c.stat,st=(k,label,ok)=>scale('stat.'+k,'統計の模型の'+label,S[k],(x,v)=>{x.stat[k]=v},ok);
    st('g2','2着の決まり方',v=>v>.2&&v<1.6);st('g3','3着の決まり方',v=>v>.2&&v<1.6);st('scale','初めの重みの強さ');
    for(const v of [S.depth-1,S.depth+1])if(v>=3&&v<=8)put('stat.depth.'+v,'統計の模型が学ぶ着順 '+S.depth+'着まで→'+v+'着まで',x=>{x.stat.depth=v});
    for(let j=0;j<ITEMS.length;j++){const off=S.off.includes(j);put('stat.off.'+j,'統計の模型で「'+ITEMS[j]+'」を'+(off?'使う':'使わない'),x=>{x.stat.off=off?S.off.filter(i=>i!==j):[...S.off,j].sort((a,b)=>a-b)})}},
  vars(c){const S=c.stat;return [{name:'統計の模型',value:'初めの重みの信じ方'+S.lams.join('・')+'／2着・3着の決まり方'+S.g2+'・'+S.g3+'／'+S.depth+'着まで学ぶ／使わない項目 '+(S.off.map(j=>ITEMS[j]).join('・')||'なし')+'／自分で見つけて足した材料 '+((S.kake||[]).map(nameOf).join('・')||'なし'),how:'学習のループ'}]},
  kuse:{names:SOZAI,base:ITEMS.length,rows:sozai},
  prepare(c){const {X,Y}=table(c.race);c.Y=Y;junbi(c,X,BASE)}});
