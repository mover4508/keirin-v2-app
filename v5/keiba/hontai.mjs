// 中央競馬の本体（6.55.0）：競艇の本体（fune/hontai.mjs）を継ぐ。レースの形の作り方と、材料・言葉だけがちがう。
//  オッズ・人気は取りに行かず、どこにも使わない。採点は、来た組の払戻から逆に計算したみんなの見方で行う
import './enjin.mjs';
import {emptyState,hasCombo} from '../core/system.mjs';
import {KEIBA,keibaKinds} from '../core/gaiin.mjs';
import {FuneSystem,closeISO,idOf} from '../fune/hontai.mjs';
import {SITE} from './yomi.mjs';
import {chara} from './techo.mjs';
import {riyu} from '../core/riyu.mjs';
import {carsOf} from '../core/houshiki.mjs';
export const SHIME=2; // 発走の何分前を締切とみなすか（ネット投票の締切に、余裕を足したもの）
export const LEVEL=['新馬・未勝利','1勝クラス','2勝クラス','3勝クラス','オープン','重賞（GIII）','重賞（GII）','重賞（GI）'];
export const closeOf=(day,start)=>new Date(Date.parse(closeISO(day,start))-SHIME*60e3).toISOString();
// 出馬表の1レース（yomi.mjs の parseCard）と、手帳 → 本体のレース。info：締切前に取り直した出馬表（馬体重・馬場・取消・乗り替わり）
export function toRace({day,venue,race,techo,info=null,at}){
  const X=info||race,R={day,venue,surf:race.surf,dist:race.dist,going:X.going??race.going??null,lvl:race.lvl},now=new Map((info?.riders||[]).map(r=>[r.n,r])),list=race.riders.map(r=>({...r,...(now.get(r.n)||{}),past:r.past?.length?r.past:now.get(r.n)?.past||null})),gone=list.filter(r=>r.gone);
  const riders=list.filter(r=>!r.gone).map(r=>{const past=r.past||(techo&&(r.h||r.id)?techo.runs(r.h||r.id):[]);return {n:r.n,...(r.w?{w:r.w}:{}),name:r.name||null,sex:r.sex||null,age:r.age||null,kg:r.kg||null,...(r.jn?{jn:r.jn}:{}),bw:r.bw||null,bd:r.bd??null,last:past.slice(0,4).map(x=>x.r||0),...(r.bl?{bl:1}:{}),d:chara(past,R,{jk:r.jk,tk:r.tk,techo,kg:r.kg,ts:r.ts??null,sr:r.sr||null,h:r.h||r.id||null})}});
  return {id:idOf(day,venue,race.no),sport:'keiba',source:'v5',venue,date:day,round:race.no,grade:race.lvl==null?'不明':LEVEL[race.lvl],div:'',title:race.title||null,surf:race.surf||null,dist:race.dist||null,going:R.going,riders,odds:[],at,close:closeOf(day,X.start||race.start),groups:[],scratched:gone.map(r=>({n:r.n,name:r.name||''})),
    weather:X.sky?{sky:X.sky,source:SITE}:null,fetched:{site:SITE}};
}
// 成績の1レースから、学びに使うレース（結果つき）。馬体重・馬場は、レースの前に発表される値。race.riders に前4走が無ければ、手帳の走りを使う
export function studyRace({day,venue,race,k,res,techo}){
  const L=k.boats.filter(b=>!/取消|除外/.test(b.note||'')),info={going:k.going,sky:k.sky,start:k.start||race.start,riders:k.boats.map(b=>({n:b.n,bw:b.bw,bd:b.bd,kg:b.kg,jk:b.jk,gone:!L.includes(b)}))};
  if(race.surf==='障'||L.length<5||res.state!=='確定'||!(res.pay>=100)||res.wins)return null;
  const r=toRace({day,venue,race,techo,info,at:closeOf(day,info.start)});if(!hasCombo(r,res.k))return null;
  return {...r,result:{kind:'normal',k:res.k,pay:res.pay,...(res.pays?{pays:res.pays}:{}),finish:res.finish.map(f=>({n:f.n,rank:String(f.rank)}))}};
}
export class KeibaSystem extends FuneSystem{
  get sport(){return 'keiba'}
  raceOf(d){return toRace(d)}
  get tate(){return '頭立て'}
  get site(){return SITE}
  kindsOf(r){return keibaKinds(r)}
  get KINDS(){return KEIBA}
  inputHealth(n=40){
    const has=f=>r=>r.riders.filter(f).length>=r.riders.length*.6,list=[...this.races.values()].filter(r=>r.frozen&&!r.asa&&(r.result||Date.parse(r.close)<Date.parse(this.now()))).sort((a,b)=>Date.parse(b.close)-Date.parse(a.close)).slice(0,n);
    const rows=[['前走までの成績',has(x=>x.d?.n>0)],['負担重量',has(x=>x.kg>0)],['騎手の成績',has(x=>x.d?.jk!=null)],['馬体重',has(x=>x.bw>0)],['馬場',r=>!!r.going]].map(([name,f])=>{const have=list.filter(f).length;return {name,have,n:list.length,rate:list.length?have/list.length:null,ng:list.length>=5&&have/list.length<.6}});
    const out=list.length<5?[]:[{src:'自動取得',n:list.length,rows,ng:rows.filter(x=>x.ng).map(x=>x.name)}];return {list:out,left:0,ng:out[0]?.ng||[]};
  }
  // 選んだ組に入っている馬の、ほかより良いと見た所（riyu.mjs）。出せなくても、予想は止めない
  konkyo(race,f){const ns=[...new Set((f.tickets||[]).flatMap(t=>carsOf(t.k)))].sort((a,b)=>a-b);if(!ns.length)return null;try{return riyu(this.brain,race,ns)}catch{return null}}
  view(r){
    const v=super.view(r);v.sport='keiba';for(const k of ['tenji','wind','wave','co'])delete v[k];v.surf=r.surf;v.dist=r.dist;v.going=r.going;v.sky=r.weather?.sky||null;v.bwSeen=r.riders.some(x=>x.bw>0);if(r.frozen?.why)v.why=r.frozen.why;
    v.riders=r.riders.map(x=>({n:x.n,w:x.w||null,name:x.name||null,jn:x.jn||null,kg:x.kg,bw:x.bw,bd:x.bd,last:x.last||[]}));return v;
  }
  get sources(){return '出馬表・前4走・馬体重・馬場・これまでの成績'}
}
export const keibaState=now=>emptyState(now,'keiba');
export {idOf};
