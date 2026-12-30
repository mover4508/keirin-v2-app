// 地方競馬の本体（6.68.0）：中央競馬の本体（keiba/hontai.mjs）を継ぐ。レースの形の作り方と、材料の名前だけがちがう。
//  オッズ・人気は、ページにあっても読まず、どこにも使わない。採点は、来た組の払戻から逆に計算したみんなの見方で行う
import './enjin.mjs';
import {emptyState,hasCombo} from '../core/system.mjs';
import {KeibaSystem} from '../keiba/hontai.mjs';
import {idOf,closeISO} from '../fune/hontai.mjs';
import {SITE} from './yomi.mjs';
import {chara,isBan} from './techo.mjs';
// 締切（ISO）：出馬表に書いてある投票締切の時刻。無ければ、発走の2分前
export const closeOf=(day,race)=>race.close?closeISO(day,race.close):new Date(Date.parse(closeISO(day,race.start))-2*60e3).toISOString();
// 出馬表の1レース（yomi.mjs の parseCard）と、手帳 → 本体のレース。info：締切前に取り直した出馬表（馬体重・馬場・取消・乗り替わり）
export function toRace({day,venue,race,techo,info=null,at}){
  const X=info||race,R={day,venue,surf:race.surf,dist:race.dist,io:race.io||null,going:X.going??race.going??null},now=new Map((info?.riders||[]).map(r=>[r.n,r])),list=race.riders.map(r=>({...r,...(now.get(r.n)||{}),past:r.past?.length?r.past:now.get(r.n)?.past||[]})),gone=list.filter(r=>r.gone);
  const riders=list.filter(r=>!r.gone).map(r=>({n:r.n,...(r.w?{w:r.w}:{}),name:r.name||null,sex:r.sex||null,age:r.age||null,kg:r.kg||null,...(r.jn?{jn:r.jn}:{}),bw:r.bw||null,bd:r.bd??null,last:(r.past||[]).slice(0,5).map(x=>x.r||0),...(r.rec?{rec:r.rec}:{}),d:chara(r.past,R,{h:r.h||null,jk:r.jk,tk:r.tk,techo,kg:r.kg})}));
  return {id:idOf(day,venue,race.no),sport:'chihou',source:'v5',venue,date:day,round:race.no,grade:race.cls||'不明',div:'',title:race.title||null,surf:race.surf||null,dist:race.dist||null,going:R.going,riders,odds:[],at,close:closeOf(day,X.start?X:race),groups:[],scratched:gone.map(r=>({n:r.n,name:r.name||''})),
    weather:X.sky?{sky:X.sky,source:SITE}:null,fetched:{site:SITE}};
}
// 成績の1レースから、学びに使うレース（結果つき）。馬体重・馬場は、レースの前に発表される値
export function studyRace({day,venue,race,k,res,techo}){
  const L=k.boats.filter(b=>!/取消|除外/.test(b.note||'')),info={going:k.going??race.going,sky:k.sky,start:race.start,close:race.close,riders:k.boats.map(b=>({n:b.n,bw:b.bw,bd:b.bd,gone:!L.includes(b)}))};
  if(L.length<5||res.state!=='確定'||!(res.pay>=100)||res.wins)return null;const r=toRace({day,venue,race,techo,info,at:closeOf(day,race)});if(!hasCombo(r,res.k))return null;
  return {...r,result:{kind:'normal',k:res.k,pay:res.pay,...(res.pays?{pays:res.pays}:{}),finish:res.finish.map(f=>({n:f.n,rank:String(f.rank)}))}};
}
export class ChihouSystem extends KeibaSystem{
  get sport(){return 'chihou'}
  raceOf(d){return toRace(d)}
  get site(){return SITE}
  view(r){const v=super.view(r);v.sport='chihou';if(isBan(r.venue))v.ban=true;return v}
  get sources(){return '出馬表・前5走・馬体重・馬場・これまでの成績'}
}
export const chihouState=now=>emptyState(now,'chihou');
export {idOf};
