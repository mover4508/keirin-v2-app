// オートの本体（6.45.0）：競輪の本体（core/system.mjs）を、そのまま使う。予想・買い方・成績・点検・学習のループ・8つの進め方は、どれも同じ部品。
//  ちがうのは、予想の材料（auto/enjin.mjs）と、結果の受け取り方と、採点の物差しだけ。オッズは、取りに行かず、どこにも使わない
import './enjin.mjs';
import {payoutPending} from '../core/hantei.mjs';
import {System,emptyState,hasCombo,label} from '../core/system.mjs';
import {settled,look} from '../core/brain.mjs';
import {ownCuts,withPolicyDefaults,ownAre,decide} from '../core/policy.mjs';
import {AUTO,autoKinds} from '../core/gaiin.mjs';
import {SPORTS} from '../core/engines.mjs';
import {kindOf} from './yosoku.mjs';
import {SITE,baOf} from './yomi.mjs';
const RATE=SPORTS.get('auto').rate;

// 採点の物差し：オッズを取らないので、実際の払戻だけで数える（value＝買った組の、実際の払戻）。運のばらつきが大きいので、見込みとしては画面に出さない
export class PayYard{
  constructor(sys){this.sys=sys;this.by=new Map();this.comb={summary:()=>({})}}
  get real(){return false}
  add(r){this.by.set(r.id,{k:r.result.k,pay:+r.result.pay})}
  has(id){return this.by.has(id)}
  value(id,tickets){const e=this.by.get(id),hit=tickets.includes(e.k);return {ev:hit?e.pay:0,p:hit?1:0}}
  zoneEV(){return null}
  // この組たちの払戻が、運でどれだけ動くか（円の2乗）：当たる見込み p の組は、当たれば約 70÷p 円なので、ばらつきは 70²÷p
  spread(id,tickets){const L=this.sys.brain.derived.get(id)?.lite;return L?tickets.reduce((a,k)=>a+(100*this.sys.rate)**2/Math.max(1e-4,L.q[L.keys.indexOf(k)]||0),0):0}
}
export const finishOf=L=>(L||[]).map(f=>({rank:String(f.rank),n:+f.n,...(f.time!=null?{time:f.time}:{})}));
// 記録（kiroku.mjs）の1レースを、本体のレースの形にする。欠車の選手は外す
export function toRace(r){
  return {id:r.id,sport:'auto',source:'v5',venue:r.place,date:r.date,round:r.no,grade:kindOf(r.track),div:'',track:r.track||null,distance:r.distance||null,...(r.air?{air:r.air}:{}),...(r.cls?{cls:r.cls}:{}),gaps:r.gaps,
    riders:r.riders.filter(x=>!x.gone).map(({pc,...x})=>pc?{...x,ji:pc===baOf(r.place)?1:0}:x), // ji：地元（所属の場）の選手か（6.65.0）
    odds:[],at:r.cardAt,close:r.close,groups:[],scratched:r.riders.filter(x=>x.gone).map(x=>({n:x.n,name:x.name||''})),weather:null,fetched:{site:SITE}};
}
export const unverifiedAutoResult=r=>r?.kind==='excluded'&&['出走表と合わない','払戻を読み取れない'].includes(r.reason);
export class AutoSystem extends System{
  get sport(){return 'auto'}
  // 方式別の記録（7.0以降）は、全方式の払戻を扱う共通の物差しを使う。旧3連複専用の試験だけは従来の物差し。
  newYard(){return this.hou?super.newYard():new PayYard(this)}
  ended(r){return settled(r)&&+r.result.pay>=100}
  endSeq(id){return this.resultSeq.get(id)||0}
  kindsOf(r){return autoKinds(r)}
  get KINDS(){return AUTO}
  yardCheck(){return null}
  // 検証用の並行記録は使わないので、記録に残さない（控えを軽くする）
  trim({vt,...f}){return f}
  // 版の更新で変えた既定のうち、オートにも入るもの（both）だけを、変えたことの点検に載せる
  //  はじめの学びから始めた人は、変える前の版を使っていないので、載せずに済みにする（6.52.0）
  defaultChanges(){this.state.loop.applied??=[];if(!this.blank||this.taneEv)this.watchChanges(c=>c.both)}
  // 100円あたりの見込みは出せないので、当たりの数だけで比べる
  redo(){const {ev,...o}=super.redo();return o}
  async paste(){throw Error('オートは、貼り付けでは予想できません。自動取得を入れてください。')}
  // 出走表が取れたら予想する。締切の後と、結果が出たレースは受け付けない
  async autoRace(r){
    if(!this.integrity.ok)throw Error('記録の書き換えが見つかったため、止めています（'+this.integrity.message+'）。');
    const now=this.now(),race=toRace(r),old=this.races.get(race.id);
    if(old?.result)return {id:race.id,state:'記録済み',race:this.view(old)};
    if(Date.parse(now)>=Date.parse(race.close))return {id:race.id,state:'締切後',race:old?this.view(old):null};
    if(race.riders.length<5)return {id:race.id,state:'対象外',reason:'欠車で'+race.riders.length+'車'};
    return this.fix({...race,at:now},old,now);
  }
  // 下見（6.52.0）：試走タイムが出る前の見立て。7.1.0から、朝の予想として記録に残す（試走のあとに決め直す。スマホが止まっていて決め直せなかったときは、この予想で数える）。答え：{race：判別に使ったレース, t：組}
  shitami(r){
    const race=toRace({...r,close:r.close});if(race.riders.length<5||this.races.has(race.id))return null;
    if(this.hou){race.at=this.now();const f=this.handan(race);return f&&this.yosouAsa([{r:race,f}],SITE).length?{race,t:f.tickets.map(t=>t.k)}:null}
    const {ctx,q}=look(this.brain,{...race,at:this.now()}),D=decide(ctx,q,'荒れ',this.pol);
    return D.tickets.length?{are:+ownAre(q,this.pol).toFixed(4),t:D.tickets.map(t=>t.k)}:null;
  }
  // 結果：着順と3連複の払戻で照合する。同着・中止・締切後に取り込んだものの数え方は、競輪と同じ
  autoResult(id,res){
    const race=this.races.get(id);if(!race)return {id,state:'記録なし'};
    if(race.result&&!unverifiedAutoResult(race.result)){if(payoutPending(race)){if(res.state==='確定')this.fillPayout(id,resultOf(race,res,this.now()));const r=this.races.get(id);return {id,state:payoutPending(r)?'待ち':'訂正',race:this.view(r)}}return {id,state:'照合済み',race:this.view(race)}};
    if(res.state==='待ち')return {id,state:'待ち'};
    const result=resultOf(race,res,this.now());if(unverifiedAutoResult(result))return {id,state:'待ち'};
    if(race.result){if(!['normal','deadheat'].includes(result.kind))return {id,state:'待ち'};this.append('result-fix',{id,result,note:'公式確定結果を再照合'});}else this.append('result',{id,result});this.rebuild();
    const r=this.races.get(id);return {id,state:payoutPending(r)?'待ち':'照合',race:this.view(r)};
  }
  // 後から届いた、全員の着順とタイム
  autoFill(id,finish){
    const r=this.races.get(id),f=finishOf(finish);if(!r?.result||f.length<=(r.result.finish?.length||0))return {id,added:[]};
    this.append('fill',{id,source:SITE,finish:f});this.rebuild();return {id,added:['着順']};
  }
  // 記録（kiroku.mjs）と見比べて、本体にまだ無いものを足す。6.44.0までの記録の引き継ぎと、書き込みの途中で止められたときの続きを兼ねる
  follow(K){
    const past=[];
    for(const r of K.races.values()){if(this.races.has(r.id))continue;const race={...toRace(r),...(r.yosou&&Date.parse(r.yosou.at)<Date.parse(r.close)?{at:r.yosou.at,frozen:oldFrozen(r.yosou)}:{})};
      // 予想していなくて結果も無いレース（締切に間に合わなかったもの）は、結果が届いてから足す
      if(r.result&&r.result.state!=='待ち'){const result=resultOf(race,r.result,r.result.at);if(!unverifiedAutoResult(result))race.result=result}if(!race.frozen&&!race.result)continue;past.push(race)}
    if(past.length)this.append('import',{from:'オートのこれまでの記録',races:past});
    let n=past.length;
    for(const r of K.races.values()){const x=this.races.get(r.id);if(!x)continue;if((!x.result||unverifiedAutoResult(x.result))&&r.result&&r.result.state!=='待ち'){const result=resultOf(x,r.result,r.result.at);if(!unverifiedAutoResult(result)&&(!x.result||['normal','deadheat'].includes(result.kind))){this.append(x.result?'result-fix':'result',{id:r.id,result,...(x.result?{note:'公式確定結果を再照合'}:{})});n++}}
      if(payoutPending(x)&&r.result?.state==='確定'&&this.fillPayout(r.id,resultOf(x,r.result,r.result.at)))n++;
      const f=finishOf(r.full);if(x.result&&f.length>(x.result.finish?.length||0)){this.append('fill',{id:r.id,source:SITE,finish:f});n++}}
    if(n)this.rebuild();this.defaultChanges();return n;
  }
  marketFree(){
    const L=[...this.races.values()].filter(r=>r.frozen),bad=L.filter(r=>r.odds?.length||r.tan||r.votes!=null);
    return L.length?{ok:!bad.length,label:label(bad[0]||L.at(-1)),date:(bad[0]||L.at(-1)).date}:null;
  }
  // 入力の見張り：直近のレースで、予想と学習に使う項目がどれだけ埋まっているか
  inputHealth(n=40){
    const has=f=>r=>r.riders.filter(f).length>=r.riders.length*.6,list=[...this.races.values()].filter(r=>r.frozen).sort((a,b)=>Date.parse(b.close)-Date.parse(a.close)).slice(0,n),done=list.filter(r=>r.result?.kind==='normal'&&Date.parse(this.now())-Date.parse(r.close)>12*3600e3);
    const row=(set,rows)=>set.map(([name,f])=>{const have=rows.filter(f).length;return {name,have,n:rows.length,rate:rows.length?have/rows.length:null,ng:rows.length>=5&&have/rows.length<.6}});
    const rows=[...row([['走路',r=>!!r.track],['試走タイム',has(x=>x.trial!=null)],['ハンデ',has(x=>x.hande!=null)],['格付け',has(x=>x.rank)],['3着までに入る割合',has(x=>x.top3!=null)],['過去の走り',has(x=>x.d?.runs>0)]],list),...row([['記者の予想印',has(x=>x.mk)]],list.filter(r=>!r.frozen.past)),...row([['全員の着順',r=>r.result.finish?.length>3]],done)];
    const out=list.length<5?[]:[{src:'自動取得',n:list.length,rows,ng:rows.filter(x=>x.ng).map(x=>x.name)}];
    return {list:out,left:done.filter(r=>!(r.result.finish?.length>3)).length,ng:out[0]?.ng||[]};
  }
  // 画面に出す1レース分：選手の表と走路を足す
  // 検証用の並行記録（オッズの高さで分ける）は、オッズを取らないオートには無い
  summary(){return {...super.summary(),vt:null}}
  view(r){
    const v=super.view(r);v.sport='auto';v.track=r.track;v.distance=r.distance;v.past=!!r.frozen?.past;v.lines=null;delete v.vt;
    v.riders=r.riders.map(x=>({n:x.n,name:x.name||null,hande:x.hande??null,trial:x.trial??null,rank:x.rank||null}));v.trial=r.riders.some(x=>x.trial!=null);v.finish=(r.result?.finish||[]).slice(0,3).map(f=>f.n);
    // 全部のレースを買っていたころ（6.44.0まで）の予想には、見立てが無い
    if(v.past)for(const k of ['resultAna','kubunHit','are','bounds','by','byValue','rel'])delete v[k];
    return v;
  }
  get sources(){return '出走表・試走タイム・過去の走り・これまでの結果'}
  get core(){return '時間の模型と統計の模型'}
  varsList(){
    const own=SPORTS.get(this.sport).vars(this.cfg);
    return super.varsList().flatMap(v=>v.name.startsWith('統計の模型（')?own:v.name.startsWith('統計の模型が学んだ重み')?[]:/ラインの上乗せ/.test(v.name)?[{...v,name:'学習の控えめさ',value:String(this.cfg.smooth)}]:v.name==='予想に使う情報'?[{...v,value:this.sources+'だけ。'+this.engines.length+'エンジンはどれも、オッズを見ない'}]
      :v.name.startsWith('メタループ（')?[{...v,value:v.value.replace('予想に使うエンジンに均等',this.core+'を中心に')}]:[v]);
  }
}
// 結果（yomi.mjs の parseResult の形）を、本体の結果の形にする
function resultOf(race,res,at){
  const wins=(res.wins||[]).filter(w=>hasCombo(race,w.k)&&w.pay>=100),first=race.versions?.length?race.versions[0].at:race.at,late=race.frozen?!race.frozen.past&&Date.parse(first)>=Date.parse(race.close):false,ok=res.state==='確定'&&res.k&&hasCombo(race,res.k)&&res.pay>=100;
  const kind=late?'excluded':wins.length>1?'deadheat':ok?'normal':'excluded';
  return {at,officialClose:race.close,finish:finishOf(res.finish).filter(f=>race.asa||race.riders.some(r=>r.n===f.n)),source:SITE,kind,reason:late?'締切後の取込':kind==='deadheat'?'同着':kind==='normal'?null:res.state==='中止'?'中止・不成立':res.k&&!hasCombo(race,res.k)?'出走表と合わない':'払戻を読み取れない',
    ...(kind==='normal'?{k:res.k,pay:res.pay}:kind==='deadheat'?{wins}:res.k?{k:res.k}:{}),...((kind==='normal'||kind==='deadheat')&&res.pays?.length?{pays:res.pays}:{})};
}
// 6.44.0までの予想（どのレースも買っていた）を、本体の予想の形にする。買い目・時刻・確率は、そのときのまま
function oldFrozen(y){
  const pol=withPolicyDefaults(SPORTS.get('auto').pol),c=ownCuts({...pol,ownAna:y.buy?.ana||pol.ownAna},RATE),odds=p=>Math.max(1,RATE/Math.max(p,1e-7)),of=(k,p)=>({k,q:p,pc:p,pm:p,odds:odds(p)}),P=y.picks.reduce((a,x)=>a+x.p,0);
  return {past:true,noOdds:true,type:'荒れ',tickets:y.picks.map(x=>of(x.k,x.p)),stake:100*y.picks.length,P,pAny:P,at:y.at,version:null,stars:null,dmed:1,gamma:1,...c,mode:null,rank:'予想',add:y.buy?.addMin||null,top:Object.entries(y.all||{}).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([k,p])=>of(k,p)),lead:[],outOfScope:false};
}
export const autoState=now=>emptyState(now,'auto');
