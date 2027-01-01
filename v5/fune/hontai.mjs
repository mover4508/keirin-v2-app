// 競艇の本体（6.53.0）：競輪の本体（core/system.mjs）を、そのまま使う。オート（auto/hontai.mjs）と同じく、材料と結果の受け取り方だけがちがう。
//  オッズは取りに行かず、どこにも使わない。採点は、来た組の払戻から逆に計算したみんなの見方で行う
import './enjin.mjs';
import {haraiOk,keyHou} from '../core/houshiki.mjs';
import {payoutPending} from '../core/hantei.mjs';
import {emptyState,hasCombo,label} from '../core/system.mjs';
import {settled} from '../core/brain.mjs';
import {FUNE,funeKinds} from '../core/gaiin.mjs';
import {SPORTS} from '../core/engines.mjs';
import {AutoSystem} from '../auto/hontai.mjs';
import {SITE,tyokuOf,taihai} from './yomi.mjs';
import {kiOf} from './kibetsu.mjs';
import {since} from '../core/kimari.mjs';
import {look} from '../core/brain.mjs';
import {decide,kimeru} from '../core/policy.mjs';
export const closeISO=(day,hm)=>new Date(Date.parse(day+'T'+hm+':00+09:00')).toISOString();
export const idOf=(day,venue,no)=>[day,venue,no].join('|');
// 番組の強さ：全国勝率の平均で3つに分ける
const gradeOf=R=>{const w=R.map(r=>r.win).filter(x=>x>0),m=w.length?w.reduce((a,b)=>a+b,0)/w.length:0;return !m?'不明':m>=6.2?'強い番組':m>=4.9?'ふつうの番組':'やさしい番組'};
// 番組表の1レース（yomi.mjs の parseB）と、手帳（techo.mjs）と、直前情報（あれば）→ 本体のレース。手帳は、その日より前の成績だけのもの
//  進入コース（6.56.0）：競艇は、枠番のとおりに並ぶとは限らない。スタート展示で分かった並び（学ぶときは、成績に書いてある並び）を co に入れる。
//  全員分がそろい、1つずつちがう数のときだけ使う。枠番のとおりなら、入れない（co が無い＝枠番のとおり、または、まだ分からない）
export const coursesOf=(riders,c)=>{const L=riders.map(r=>c?.[r.n]);return L.length>=4&&L.every(x=>x>=1&&x<=6)&&new Set(L).size===L.length&&riders.some(r=>c[r.n]!==r.n)?c:null};
//  直前の様子（6.64.0）：tyoku（yomi.mjs の tyokuOf の形）から、チルト ti・展示のスタート es（フライングはマイナス）・替えた部品の数 pt（名前は bu）・新しいプロペラ np・調整した重さ aw を、艇ごとに入れる
export const chokuzen=(n,t)=>{if(!t)return {};const o={};if(t.t?.[n]!=null)o.ti=t.t[n];if(t.s?.[n]!=null)o.es=t.s[n];if(t.a?.[n]!=null)o.aw=t.a[n];if(t.e){o.pt=t.b?.[n]?.length||0;o.np=t.p?.[n]?1:0;if(o.pt)o.bu=t.b[n]}
  // オリジナル展示（6.65.0）：一周 lp・まわり足 ma・直線 ch のタイム（秒）
  for(const [k,f] of [['lp','l'],['ma','m'],['ch','z']])if(t[f]?.[n]!=null)o[k]=t[f][n];return o};
//  きょうの1走目（6.65.0）：pr＝番号ごとの [レース番号, 進入, スタート, 着]。6着・事故だったときだけ、大敗 o1（1・2）を入れる
//  fan（6.63.0）：選手の期別成績の置き場所（kibetsu.mjs の createFan）。そのレースの日より前に終わった期間のものだけを使い、k に入れる（無ければ入れない）
export function toRace({day,venue,race,techo,fan=null,info=null,tyoku=tyokuOf(info?.adj?info:null),at}){
  const F=fan?.at(day),ki=(r,c)=>{const k=F?kiOf(F,r.code,c):null;return k?{k}:{}},co=coursesOf(race.riders,info?.course),riders=race.riders.map(({from,bo,...r})=>({...r,...(co?{co:co[r.n]}:{}),...(info?.ex?.[r.n]!=null?{ex:info.ex[r.n]}:{}),...chokuzen(r.n,tyoku),...(taihai(info?.pr?.[r.n])?{o1:taihai(info.pr[r.n])}:{}),d:techo?techo.of(r.code,r.n,co?.[r.n],{venue,day,mo:r.mo}):null,...ki(r,co?.[r.n]||r.n)}));
  return {id:idOf(day,venue,race.no),sport:'fune',source:'v5',venue,date:day,round:race.no,grade:gradeOf(riders),div:'',title:race.title||null,riders,odds:[],at,close:closeISO(day,race.close),groups:[],scratched:[],
    in:techo?techo.inOf(venue):0,weather:info&&(info.wind!=null||info.wave!=null)?{sky:info.sky||null,wind:info.wind,wave:info.wave,source:SITE}:null,fetched:{site:SITE}};
}
// 競走成績の1レースから、学びに使うレース（結果つき）。展示タイム・風・波は、成績に書いてある、そのレースの本当の値
//  mae（6.65.0）：その日の、その場の、前のレースまでの結果（yomi.mjs の maeOf）
export function studyRace({day,venue,race,k,res,techo,fan=null,tyoku=null,mae=null}){
  const info={pr:mae?Object.fromEntries(race.riders.filter(r=>mae.has(r.code)).map(r=>[r.n,mae.get(r.code)])):{},ex:Object.fromEntries(k.boats.map(b=>[b.n,b.ex])),course:Object.fromEntries(k.boats.map(b=>[b.n,b.course])),wind:k.wind,wave:k.wave,sky:k.sky},r=toRace({day,venue,race,techo,fan,info,tyoku,at:closeISO(day,race.close)});
  if(r.riders.length<5||res.state!=='確定'||!hasCombo(r,res.k)||!(res.pay>=100)||res.wins)return null;
  return {...r,result:{kind:'normal',k:res.k,pay:res.pay,...(res.pays?{pays:res.pays}:{}),finish:res.finish.map(f=>({n:f.n,rank:String(f.rank)}))}};
}
// Only prior provisional exclusions may be reconsidered using a verified result for the same race.
export const repairableResult=r=>r?.result?.kind==='excluded'&&['払戻を読み取れない','中止・不成立'].includes(r.result.reason);
export class FuneSystem extends AutoSystem{
  get sport(){return 'fune'}
  // 競馬（keiba/hontai.mjs）も、この本体を継ぐ：レースの形の作り方・数え方の言葉・サイトの名前だけを入れ替える（6.55.0）
  raceOf(d){return toRace(d)}
  get tate(){return '艇立て'}
  get site(){return SITE}
  kindsOf(r){return funeKinds(r)}
  get KINDS(){return FUNE}
  // 版の更新で変えた既定の点検：競艇は6.53.0から始めたので、それより前の変更は載せない
  defaultChanges(){this.state.loop.applied??=[];const b=!this.state.events.some(e=>e.type==='predict');if(b)this.watchBlank();else this.watchChanges(this.mine)}
  watchBlank(){const st=this.state;const ev=st.events;st.events=[];try{this.watchChanges(this.mine)}finally{st.events=ev}}
  get mine(){return c=>c.both||c.sport===this.sport}
  // 1日に最大54レース（ふつうは22ほど、6.64.0）あるので、画面へ送る一覧は直近5日分にする（スマホの電池のため）
  screen(days=5){return super.screen(days)}
  async autoRace(){throw Error('競艇では使いません')}
  follow(){return 0}
  // 予想する：info が無ければ、展示タイムが出る前の予想。あれば、締切前の決め直し
  async yosou(d){
    if(!this.integrity.ok)throw Error('記録の書き換えが見つかったため、止めています（'+this.integrity.message+'）。');
    const now=this.now(),r=this.raceOf({info:null,...d,at:now}),old=this.races.get(r.id);
    if(old?.result)return {id:r.id,state:'記録済み',race:this.view(old)};
    if(Date.parse(now)>=Date.parse(r.close))return {id:r.id,state:'締切後',race:old?this.view(old):null};
    if(r.riders.length<5)return {id:r.id,state:'対象外',reason:r.riders.length+this.tate};
    // 締切前の見きわめ（6.64.0）：朝に決めなかった候補は、うまみが基準に届いたときだけ買って、記録に残す
    if(d.kouho&&!old&&!this.hou){const {ctx,q}=look(this.brain,r),{best}=decide(ctx,q,'荒れ',this.pol);if(!kimeru(this.pol,Infinity,best))return {id:r.id,state:'見きわめで外れ',uma:Math.round(best)};r.pick='締切前'}
    return this.fix(r,old,now);
  }
  kekka(id,res,source=this.site){
    const race=this.races.get(id);if(!race)return {id,state:'記録なし'};
    if(race.result){if(repairableResult(race)){if(this.tadasu([[id,res]]))return {id,state:'訂正',race:this.view(this.races.get(id))};if(res.state!=='中止'||race.result.reason==='払戻を読み取れない')return {id,state:'待ち'}}else if(payoutPending(race)){if(res.state==='確定')this.fillPayout(id,resultOf(race,res,this.now(),source));const r=this.races.get(id);return {id,state:payoutPending(r)?'待ち':'訂正',race:this.view(r)}}return {id,state:'照合済み',race:this.view(race)}}
    if(res.state==='待ち')return {id,state:'待ち'};
    const result=resultOf(race,res,this.now(),source);
    if(result.kind==='excluded'&&result.reason==='払戻を読み取れない')return {id,state:'待ち'};
    this.append('result',{id,result});this.rebuild();const r=this.races.get(id);return {id,state:payoutPending(r)?'待ち':'照合',race:this.view(r)};
  }
  // 不足データを中止扱いした旧記録（朝の予想以外も）を同一レースの
  // 確定成績が見つかった場合に限り追記訂正。締切後と実際の中止は変更しない。
  tadasu(list){let n=0;const done=new Set();for(const [id,res] of list){const race=this.races.get(id);if(done.has(id)||!repairableResult(race)||res.state!=='確定')continue;const r=resultOf(race,res,this.now(),this.site);if(!['normal','deadheat'].includes(r.kind))continue;this.append('result-fix',{id,result:r,note:'公式の確定着順・払戻で対象外記録を追記訂正'});done.add(id);n++}if(n)this.rebuild();return n}
  // 一括記録も、取得途中の結果を対象外として固定しない。
  kekkaAll(list){let n=0;const done=new Set();for(const [id,res] of list){const race=this.races.get(id);if(done.has(id)||!race||race.result||res.state==='待ち')continue;const result=resultOf(race,res,this.now(),this.site);if(result.kind==='excluded'&&result.reason==='払戻を読み取れない')continue;this.append('result',{id,result});done.add(id);n++}if(n)this.rebuild();return n}
  // 途中の版から使い始めた項目は、その版より前の予想を数えない（6.63.0。前の予想に無いのは、当たり前なので）
  inputHealth(n=40){
    const has=f=>r=>r.riders.filter(f).length>=r.riders.length*.6,list=[...this.races.values()].filter(r=>r.frozen&&!r.asa&&(r.result||Date.parse(r.close)<Date.parse(this.now()))).sort((a,b)=>Date.parse(b.close)-Date.parse(a.close)).slice(0,n);
    const rows=[['全国勝率',has(x=>x.win>0)],['モーターの成績',has(x=>x.m2>0)],['選手の手帳',has(x=>x.d?.n>0)],['選手の期別成績',has(x=>!!x.k),r=>since(r.frozen.version,'6.63.0')],['展示タイム',has(x=>x.ex>0)],['風と波',r=>r.weather?.wind!=null]].map(([name,f,from])=>{const L=from?list.filter(from):list,have=L.filter(f).length;return {name,have,n:L.length,rate:L.length?have/L.length:null,ng:L.length>=5&&have/L.length<.6}}).filter(x=>x.n);
    const out=list.length<5?[]:[{src:'自動取得',n:list.length,rows,ng:rows.filter(x=>x.ng).map(x=>x.name)}];return {list:out,left:0,ng:out[0]?.ng||[]};
  }
  view(r){
    const v=super.view(r);v.sport='fune';v.title=r.title||null;delete v.track;delete v.distance;
    v.riders=r.riders.map(x=>({n:x.n,name:x.name||null,cls:x.cls||null,win:x.win??null,m2:x.m2??null,ex:x.ex??null,st:x.d?.st??null,...(x.ti!=null?{ti:x.ti}:{}),...(x.bu?{bu:x.bu}:{}),...(x.o1?{o1:x.o1}:{}),...(x.lp?{lp:x.lp}:{}),...(x.ma?{ma:x.ma}:{}),...(x.d?.mr?{mr:x.d.mr}:{})}));v.tenji=r.riders.some(x=>x.ex!=null);if(r.riders.some(x=>x.co))v.co=[...r.riders].sort((a,b)=>(a.co||a.n)-(b.co||b.n)).map(x=>x.n);v.wind=r.weather?.wind??null;v.wave=r.weather?.wave??null;
    if(r.result?.refund?.length)v.refund=r.result.refund;return v;
  }
  get sources(){return '番組表・展示タイム・オリジナル展示・きょうの前走・風と波・これまでの成績'}
  get core(){return '統計の模型'}
}
export function resultOf(race,res,at,source=SITE){
  const ranked=(res.finish||[]).filter(f=>/^\d+$/.test(String(f.rank))).sort((a,b)=>+a.rank-+b.rank),O=ranked.length>=3&&[0,1,2].every(i=>+ranked[i].rank===i+1)&&!ranked.slice(3).some(f=>+f.rank<=3)?ranked.slice(0,3).map(f=>+f.n):null;
  const refund=(res.finish||[]).filter(f=>/^([FLK欠]|取消|除外)/.test(String(f.rank))).map(f=>f.n),wins=(res.wins||[]).filter(w=>hasCombo(race,w.k)&&w.pay>=100),first=race.versions?.length?race.versions[0].at:race.at,late=race.frozen?Date.parse(first)>=Date.parse(race.close):false,ok=res.state==='確定'&&res.k&&hasCombo(race,res.k)&&res.pay>=100&&(!O||new Set(O).size===3&&keyHou('R',O)===res.k);
  const kind=late?'excluded':wins.length>1?'deadheat':ok?'normal':'excluded';
  return {at,officialClose:race.close,finish:(res.finish||[]).map(f=>({rank:String(f.rank),n:+f.n})).filter(f=>race.asa&&!race.riders.length||race.riders.some(r=>r.n===f.n)),source,kind,reason:late?'締切後の取込':kind==='deadheat'?'同着':kind==='normal'?null:res.state==='中止'?'中止・不成立':'払戻を読み取れない',
    ...(refund.length?{refund}:{}),...(kind==='normal'?{k:res.k,pay:res.pay}:kind==='deadheat'?{wins}:res.k?{k:res.k}:{}),...(paid2(kind)&&res.pays?.length&&(!O||haraiOk(res.pays,O))?{pays:res.pays}:{})};
}
const paid2=k=>k==='normal'||k==='deadheat';
export const funeState=now=>emptyState(now,'fune');
export {label,settled};
