// オートレースの読み取り（6.27.0）：公式サイト（autorace.jp）が画面を作るために配っているデータ（JSON）を読む。
// 分かっている名前（6.27.1、公式サイトの画面の部品で確かめた）：出走表 playerList{carNo,playerName,handicap,trialRunTime,raceDev,rate2,rate3,stAve,absent}、結果 raceResult{order,carNo,handicap,traialTime,raceTime}・refundInfo.rf3.list[{refund,pop}]、レース情報 telvoteTime・raceSituationCode・finalRaceNo
// 6.29.0：12/25に届いた実物で、出走表の中の「選手ごとの表」の名前も分かった（下の detail）。過去走・平均タイム・スタート・格付けを読む。
// 返事の細かい形は公開されていないので、名前だけで決めつけない。形（車番ごとに1行・試走タイムは3秒台）で見分け、合わなければ「読み取れない」とする。
// 実物の名前が分かったら、下の決まり（正規表現）を足すだけで済むようにしておく。
import {haraiOf,haraiOk,TEN} from '../core/houshiki.mjs';
export const HOST='https://autorace.jp';
export const SITE='オートレース公式サイト';
export const PLACES=[{code:2,name:'川口',slug:'kawaguchi'},{code:3,name:'伊勢崎',slug:'isesaki'},{code:4,name:'浜松',slug:'hamamatsu'},{code:5,name:'飯塚',slug:'iizuka'},{code:6,name:'山陽',slug:'sanyou'},{code:12,name:'川口（2回目）',slug:'kawaguchi'}];
export const placeOf=code=>PLACES.find(p=>p.code===+code)||null;
// 場の番号を、所属と比べられる番号にそろえる（「川口（2回目）」の12は、川口の2と同じ場。6.65.0）
export const baOf=x=>{const p=typeof x==='string'?PLACES.find(q=>q.name===x):placeOf(x);return p?PLACES.find(q=>q.slug===p.slug).code:null};
export const PATHS={today:'/race_info/XML/Hold/Today',info:'/race_info/OtherRaceInfo',card:'/race_info/Program',result:'/race_info/RaceResult'};
export const pageURL=(slug,day,no)=>HOST+'/race_info/Program/'+slug+'/'+day+'_'+no;

const JA=/[\u3040-\u30ff\u4e00-\u9fff々]/;
const isObj=x=>x&&typeof x==='object'&&!Array.isArray(x);
// 数（文字の数も）。「3.41」「10m」「1,230円」。空・「-」は無し
export const numOf=v=>{if(typeof v==='number')return Number.isFinite(v)?v:null;if(typeof v!=='string')return null;const t=v.replace(/[,，\s円m％%]/g,'').replace(/[０-９．]/g,c=>c==='．'?'.':String.fromCharCode(c.charCodeAt(0)-0xfee0));return /^-?\d+(?:\.\d+)?$/.test(t)||/^\.\d+$/.test(t)?+t:null};
// すべての入れ物・配列・値を順に見る。path は名前の並び
export function* walk(node,path=[]){yield {path,node};if(node&&typeof node==='object')for(const [k,v] of Object.entries(node))yield* walk(v,[...path,k])}
// 1人分・1レース分の値（1段下まで）を [名前, 値] で並べる
function leaves(o,pre='',depth=0){const out=[];for(const [k,v] of Object.entries(o||{})){const key=pre?pre+'.'+k:k;if(isObj(v)){if(depth<2)out.push(...leaves(v,key,depth+1))}else if(!Array.isArray(v))out.push([key,v])}return out}

const CAR=/(^|[._])(car|sha)_?(no|number|ban|num)?$/i,CARLOOSE=/car.?no|car.?num|sha.?ban/i;
// 車番の欄：全員ちがう1〜9の整数
function carKey(list){
  const keys=Object.keys(list[0]||{}),ok=k=>{const v=list.map(x=>numOf(x?.[k]));return v.every(n=>Number.isInteger(n)&&n>=1&&n<=9)&&new Set(v).size===v.length};
  return keys.filter(k=>CAR.test(k)||CARLOOSE.test(k)).find(ok)||keys.filter(k=>/(^no$|number$)/i.test(k)).find(ok)||null;
}
const listsOf=json=>{const out=[];for(const {path,node} of walk(json)){let a=null;if(Array.isArray(node))a=node;else if(isObj(node)&&Object.keys(node).length>=2&&Object.keys(node).every(k=>/^\d+$/.test(k)))a=Object.values(node);if(a&&a.length>=2&&a.length<=9&&a.every(isObj)){const k=carKey(a);if(k)out.push({path,list:a,car:k})}}return out};

const between=(v,a,b)=>v!=null&&v>=a&&v<=b;
const AVE=/ave|avg|average|mean|heikin/i,TRIAL=/trial|shiso|sisou/i,BEST=/best|high|fast|max|min(?!ute)|top_?time/i,WET=/wet|rain|heavy|(^|[^a-z])bad|shitsu|湿/i,DEV=/dev|deviation|diff|hensa/i;
// 選手1人分。x には、数の項目を全部そのまま入れる（どれが効くかは、結果から学ぶ）
export function rider(o,car){
  const L=leaves(o).filter(([k])=>k!==car),r={n:numOf(o[car]),name:null,hande:null,trial:null,dev:null,aveTrial:null,aveRace:null,wetTrial:null,wetRace:null,best:null,st:null,point:null,rank:null,lg:null,top3:null,good2:null,wet2:null,win1:null,age:null,code:null,runs:null,gone:false,x:{}};
  for(const [k,v] of L){
    const n=numOf(v),s=typeof v==='string'?v.trim():'';
    // 「090」＝0.090秒（小数点の無い3けた。良走路の、試走と本番の差）
    if(/race_?dev$/i.test(k)&&/^-?\d{3}$/.test(s)){const d=+s/1000;if(between(d,-.2,.5))r.dev=d;continue}
    if(/(^|[._])age$/i.test(k)&&between(n,15,99))r.age=n;
    if(/absent|scratch|kesha|ketsujo|欠/i.test(k)&&(v===true||(n!=null&&n>0)||/欠/.test(s)))r.gone=true;
    if(/欠車|欠場/.test(s))r.gone=true;
    if(n==null){
      if(!r.name&&/name/i.test(k)&&!/kana|place|lg|bike|car|kyosha|group/i.test(k)&&JA.test(s))r.name=s.replace(/\s+/g,' ');
      if(!r.rank&&/rank|class/i.test(k)&&/^[SAB]\s*-?\s*\d+$/.test(s))r.rank=s.replace(/\s/g,'');
      if(!r.lg&&/place|(^|[._])lg|belong|group/i.test(k)&&/川口|伊勢崎|浜松|飯塚|山陽/.test(s))r.lg=s;
      continue}
    const wet=WET.test(k),time=between(n,2.9,4.9);
    if(/handi/i.test(k)&&between(n,0,200)){r.hande??=n;continue}
    if(TRIAL.test(k)){
      if(DEV.test(k)){if(between(n,-.2,.5))r.dev??=n}
      else if(AVE.test(k)){if(time)wet?r.wetTrial??=n:r.aveTrial??=n}
      else if(time&&!BEST.test(k)&&!/rank|order|code/i.test(k)){r.trial??=n;continue}}
    else if(DEV.test(k)&&between(n,-.2,.5))r.dev??=n;
    else if(time&&AVE.test(k))wet?r.wetRace??=n:r.aveRace??=n;
    else if(time&&BEST.test(k)&&!wet)r.best??=n;
    else if((/(^|[._])(ave_?)?st($|[^a-z])|st_?ave|start_?(ave|time)/i.test(k)||/[a-z]S[tT]($|[A-Z\d])/.test(k))&&between(n,0,.9))r.st??=n;
    else if(/point|shinsa|exam/i.test(k)&&between(n,20,250))r.point??=n;
    if(!/code|(^|[._])id$|date|birth|reg|number|_no$|No$|race_?time|result|order|arrival/i.test(k)&&Math.abs(n)<1e6)r.x[k]=n;
  }
  const t3=L.find(([k,v])=>/3.{0,12}rate|rate.{0,12}3|3ren|sanren|top_?3|three/i.test(k)&&between(numOf(v),0,100));if(t3)r.top3=numOf(t3[1]);
  return r;
}
// 選手ごとの表（6.29.0）：出走表には、選手の番号ごとに、過去走（10走・良5走・湿5走・斑5走）、90日の平均、180日の2連対率、通算の成績が付いている。1人分にまとめる
const TRACK=c=>+c===0?'良':+c===1?'湿':'斑',str=v=>v==null?'':String(v).trim();
// 過去走の1行：[日付, 場, レース, 着順, 試走, 競走タイム, スタート, 走路, 事故, レースの種類]
//  レースの種類（6.65.0）：1＝予選、3＝一般戦、7＝準決勝、8＝優勝戦など（12/25の本物で、番号と名前・日程を見比べた）。前の版で残した走りには無い
export function runRow(o){
  const d=/^\d{4}-\d{2}-\d{2}/.exec(str(o?.raceDate))?.[0];if(!d||o.situationCode==null)return null;
  const time=v=>{const n=numOf(v);return between(n,2.9,4.9)?n:null},st=numOf(o.stTime),ord=numOf(o.order);
  return [d,numOf(o.placeCode)||0,numOf(o.raceNo)||0,ord>=1&&ord<=8?ord:null,time(o.trialTime),time(o.raceTime),between(st,0,.9)?st:null,TRACK(o.situationCode),o.accidentName?1:0,...(between(numOf(o.raceClassCode),1,9)?[numOf(o.raceClassCode)]:[])];
}
export const runKey=x=>x[0]+'|'+x[1]+'|'+x[2];
function detail(b,r,code){
  const at=k=>isObj(b?.[k])?b[k][code]:null,L90=at('latest90List'),L180=at('latest180List'),W=at('winList'),rows=new Map();
  for(const k of ['latest3List','latest10List','latest5GoodTrackList','latest5WetTrackList','latest5SpotsTrackList']){const v=at(k),a=Array.isArray(v)?v:Array.isArray(v?.raceList)?v.raceList:[];for(const o of a){const x=runRow(o);if(x)rows.set(runKey(x),x)}}
  r.code=str(code);r.runs=[...rows.values()].sort((a,c)=>c[0].localeCompare(a[0])||c[2]-a[2]);
  const put=(k,v,a,c)=>{const n=numOf(v);if(between(n,a,c))r[k]=n};
  put('st',L90?.stAve,0,.9);put('aveTrial',L90?.goodTrackTraialAve??L90?.goodTrackTrialAve,2.9,4.9);put('aveRace',L90?.goodTrackRaceAve,2.9,4.9);put('best',L90?.goodTrackRaceBest,2.9,4.9);
  put('good2',L180?.goodTrackOdds?.rate2,0,100);put('wet2',L180?.wetTrackOdds?.rate2,0,100);put('win1',W?.rate1,0,100);
  // 6.41.0：同じデータに載っていたのに、使っていなかった項目。取りに行く回数は増えない
  //  mk＝記者の予想印［良走路用・湿走路用］（4＝◎、3＝○、2＝▲、1＝△、0＝印なし。その走路の印が、レースの中で1つも無ければ付けない）・sc＝走路ごとの調子の印・cl＝車の級・w3＝通算の3連対率・fi＝90日の間に優勝戦へ進んだ回数
  const sc={良:'latest5GoodTrackList',湿:'latest5WetTrackList',斑:'latest5SpotsTrackList'},S=Object.fromEntries(Object.entries(sc).map(([t,k])=>[t,numOf(at(k)?.stateCode)]).filter(([,v])=>between(v,1,9)));if(Object.keys(S).length)r.sc=S;
  put('w3',W?.rate3,0,100);put('fi',L90?.advanceFinalCount,0,60);put('rc',L90?.runCount,0,200);
  return r;
}
// 記者の予想印（6.41.0）：0＝◎・1＝○・2＝▲・3＝△・空欄＝印なし（12/25の本物で、当日のほかの項目と見比べて確かめた）。印の無い走路の分は、付けない
function marks(b,riders){
  const L=Array.isArray(b?.playerList)?b.playerList:[],by=new Map(L.map(o=>[numOf(o?.carNo),o])),code=v=>/^[0-3]$/.test(String(v??''))?4-+v:0;
  const has=k=>L.filter(o=>code(o?.[k])>0).length>=2,g=has('sunnyExpectCode'),w=has('rainExpectCode');if(!g&&!w)return;
  for(const r of riders){const o=by.get(r.n);if(o)r.mk=[g?code(o.sunnyExpectCode):null,w?code(o.rainExpectCode):null]}
}
// 走路：0＝良、1＝湿、5＝斑（まだら）、ほかは不明。文字でも読む
const trackOf=json=>{for(const {path,node} of walk(json)){const k=String(path.at(-1)??'');if(node&&typeof node==='object')continue;const s=String(node??'').trim();if(/^(良|湿|斑|風|オイル)(走路)?$/.test(s))return s.replace('走路','')==='良'?'良':/湿/.test(s)?'湿':'斑';if(/((track|runway|road|soro|souro|course).{0,12}(cond|status|state|code)|situation.?code)/i.test(k)&&/^\d$/.test(s))return s==='0'?'良':s==='1'?'湿':'斑'}return null};
// 時刻：「10:45」「2026-12-25 10:45:00」「2026-12-25T10:45」か、4けただけの「1045」。日付の年（2026）を時刻と読まない
const hhmm=v=>{const s=String(v??'').trim(),m=/(?:^|[T\s])([01]?\d|2[0-3])[:：]([0-5]\d)(?=$|[^\d])/.exec(s)||/^([01]\d|2[0-3])([0-5]\d)$/.exec(s);return m?m[1].padStart(2,'0')+':'+m[2]:null};
// 締切：締切の項目があればその時刻、無ければ発走の2分前
export function timeOf(json){
  let close=null,start=null;
  for(const {path,node} of walk(json)){if(node&&typeof node==='object')continue;const k=path.join('.'),t=hhmm(node);if(!t||t<'08:00')continue;const key=String(path.at(-1)??'');
    if(/(tel|vote|sale|sell|bet|ticket|close|limit|dead|end|shime).{0,14}(time|at|close|limit)|(close|limit|deadline)/i.test(key)&&!/first|last|begin|open|start/i.test(key))close??=t;
    else if(/start|hasso|depart/i.test(key)&&/time|at$/i.test(key)&&!/first|last|sale|vote|sell/i.test(key))start??=t}
  if(close&&(!start||(close<=start)))return {close,basis:'締切'};
  if(start){const m=+start.slice(0,2)*60+ +start.slice(3)-2;return {close:String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'),basis:'発走の2分前'}}
  return null;
}
const distOf=json=>{for(const {path,node} of walk(json)){if(node&&typeof node==='object')continue;if(/dist|kyori|race_?length/i.test(String(path.at(-1)??''))){const n=numOf(node);if(between(n,1000,8000))return n}}return null};
const bodyOf=json=>isObj(json)&&json.body!==undefined?json.body:json;
// 「件数0」の返事：その場・その日・その番号のレースが無い（読み取りの失敗ではない）
export const empty=json=>isObj(json)&&Array.isArray(json.errors)&&json.errors.some(e=>String(e?.code)==='4101'||/件数\s*0/.test(String(e?.message||'')));
export const failed=json=>isObj(json)&&typeof json.result==='string'&&!/success|ok/i.test(json.result);

// 今日の開催：場の番号のある並び。実物（12/25）は {today:[…],next:[…],tomorrow:[…],yesterday:[…]} で、今日の分は today だけ（6.27.1。6.27.0は全部を今日と数え、開催の無い場に問い合わせて失敗を続けた）
export function parseToday(json,day){
  const out=new Map(),b=bodyOf(json),src=isObj(b)&&Array.isArray(b.today)?b.today:b;
  for(const {node} of walk(src)){if(!isObj(node))continue;const k=Object.keys(node).find(k=>/place.?code|jyo.?c|joc/i.test(k)),p=k&&placeOf(numOf(node[k]));if(!p||out.has(p.code))continue;
    // 日付の項目があって、今日でなければ数えない
    const d=Object.entries(node).filter(([k,v])=>/date|ymd/i.test(k)&&/\d{4}\D?\d{2}\D?\d{2}/.test(String(v))&&!/start|end|from|to|first|last/i.test(k)).map(([,v])=>String(v).replace(/\D/g,'').slice(0,8));
    if(d.length&&!d.includes(day.replace(/-/g,'')))continue;
    if(Object.entries(node).some(([k,v])=>/cancel|chushi|status|hold/i.test(k)&&/中止/.test(String(v))))continue;
    if(Object.entries(node).some(([k,v])=>/^cancel/i.test(k)&&numOf(v)>0))continue; // cancelFlg：0でなければ中止
    const n=Object.entries(node).filter(([k,v])=>/final.?race.?no|race.?(count|num|cnt|total|max)|last.?race.?no|number.?of/i.test(k)&&between(numOf(v),1,12)).map(([,v])=>numOf(v));
    out.set(p.code,{...p,races:n.length?Math.max(...n):12})}
  return [...out.values()];
}
// 出走表：いちばん項目の多い「車番ごとの並び」。名前とハンデがそろっているもの
export function parseCard(json){
  const b=bodyOf(json),L=listsOf(b).map(x=>({...x,riders:x.list.map(o=>{const r=rider(o,x.car),code=o.playerCode??o.player_code;const q=code!=null&&str(code)?detail(b,r,code):r,cl=numOf(o.bikeClass);if(between(cl,1,2))q.cl=cl;
    // 6.65.0（利用者の指示「予想に利用できる情報は、全て利用」）：所属の場 pc・期 ki・再試走 rt も読む
    const pc=baOf(numOf(o.placeCode)),ki=numOf(o.graduationCode);if(pc)q.pc=pc;if(between(ki,1,99))q.ki=ki;if(numOf(o.trialRetryCode)>0)q.rt=1;return q})})).filter(x=>x.riders.filter(r=>r.name).length>=x.riders.length*.7);
  if(!L.length)throw Error('出走表の選手の並びが見つかりません');
  const score=x=>x.riders.reduce((a,r)=>a+Object.keys(r.x).length+(r.hande!=null?20:0)+(r.trial!=null?20:0),0);L.sort((a,c)=>score(c)-score(a));
  const riders=L[0].riders.sort((a,c)=>a.n-c.n);
  marks(b,riders);
  if(riders.filter(r=>!r.gone).length<3)throw Error('走る選手が3人いません');
  if(riders.every(r=>r.hande==null))throw Error('ハンデを読み取れません');
  const run=riders.filter(r=>!r.gone);
  // 走路は、選手ごとの表を除いた所だけから読む（6.29.0。過去走の走路を、今日の走路と読み違えていた）
  const top=isObj(b)?Object.fromEntries(Object.entries(b).filter(([k])=>!/list$/i.test(k))):b;
  return {riders,track:trackOf(top),distance:distOf(top),time:timeOf(top),trials:run.filter(r=>r.trial!=null).length,cars:run.length};
}
export function parseInfo(json){const b=bodyOf(json),race=isObj(b)&&b.raceSituationCode!=null?{situationCode:b.raceSituationCode}:b;
  // 気温・湿度・走路の温度（記録だけ。効くかどうかは、たまってから調べる）
  const air=isObj(b)?Object.fromEntries([['気温','temp'],['湿度','humid'],['走路','roadtemp']].map(([k,q])=>[k,numOf(b[q])]).filter(([,v])=>v!=null)):{};
  const cls=numOf(b?.classCode); // レースの種類（過去走の raceClassCode と同じ番号。6.65.0）
  return {races:numOf(b?.finalRaceNo),...(between(cls,1,9)?{cls}:{}),track:trackOf(race),distance:distOf(b),time:timeOf(b),air:Object.keys(air).length?air:null}}
const key3=a=>[...a].sort((x,y)=>x-y).join('-');
// 組と値を集める：①名前が車番の入れ子（{"1":{"2":{"3":12.3}}}）②1行に車番が3つと値 ③「1-2-3」のような文字
function trios(node){
  const out=[];
  const put=(cars,v,k='')=>{if(cars.length===3&&new Set(cars).size===3&&cars.every(c=>c>=1&&c<=9)&&v!=null&&v>=0)out.push({cars,v,k})};
  const SPLIT=/^([1-9])\s*[-=＝－ー]?\s*([1-9])\s*[-=＝－ー]?\s*([1-9])$/;
  (function go(x,digits){
    if(Array.isArray(x)){x.forEach(y=>go(y,digits));return}
    if(!isObj(x)){const n=numOf(x);if(digits.length===3&&n!=null)put(digits,n);return}
    const E=Object.entries(x),flat=E.filter(([,v])=>v===null||typeof v!=='object');
    if(flat.length>=2){
      // 「1-2-3」のような文字。オッズの 124（倍）を「1・2・4番」と読まないように、値の項目と、区切りの無い数は除く
      const str=flat.filter(([k,v])=>!/odds|refund|pay|pop|amount|money|value|price/i.test(k)&&(/[-=＝－ー]/.test(String(v))||/kumi|combi|pattern/i.test(k))).map(([,v])=>SPLIT.exec(String(v))).find(Boolean);
      const cars=str?str.slice(1).map(Number):flat.filter(([k,v])=>/car|sha|first|second|third|1st|2nd|3rd|1th|2th|3th|no\d$|\dno/i.test(k)&&Number.isInteger(numOf(v))&&between(numOf(v),1,9)&&!/odds|pop|rank|refund|pay|race|place/i.test(k)).map(([,v])=>numOf(v));
      const val=flat.filter(([k])=>/odds|refund|pay|dividend|amount|money|haito|price|value/i.test(k)).map(([k,v])=>[k,numOf(v)]).filter(([k,v])=>v!=null&&!/pop|rank/i.test(k));
      if(cars.length===3&&val.length){for(const [k,v] of val)put(cars,v,k);return}
      if(digits.length===3){const v=val[0]?.[1];if(v!=null){put(digits,v);return}}}
    for(const [k,v] of E){const m=SPLIT.exec(k);if(m&&digits.length===0){const o=isObj(v)?numOf(Object.entries(v).find(([kk])=>/odds|value/i.test(kk))?.[1]):numOf(v);if(o!=null){put(m.slice(1).map(Number),o);continue}}
      go(v,/^[1-9]$/.test(k)&&!Array.isArray(x)?[...digits,+k].slice(-3):digits)}
  })(node,[]);
  return out;
}
// 結果：車番と着順。払戻は、上位3人の組で、3連複と分かるもの
export function parseResult(json){
  const b=bodyOf(json);let best=null;
  for(const {list,car} of listsOf(b)){
    for(const k of Object.keys(list[0])){if(k===car||!/order|arriv|chaku|rank|place|position|finish|result/i.test(k)||/place.?(code|name)|pop|trial/i.test(k))continue;
      // 8より大きい着順は、落車・失格などの印（同じ数が何人もつく）なので、着順には数えない
      const f=list.map(o=>({n:numOf(o[car]),rank:numOf(o[k]),raw:o})).filter(x=>x.rank!=null&&x.rank>=1&&x.rank<=8);
      if(![1,2,3].every(r=>f.filter(x=>x.rank===r).length===1)||new Set(f.map(x=>x.rank)).size<f.length)continue;
      const sc=(/order|arriv|chaku/i.test(k)?10:0)+f.length;if(!best||sc>best.sc)best={sc,f}}}
  const cancelled=[...walk(b)].some(({node,path})=>typeof node==='string'&&/^(?:レース|競走|開催)?(?:中止|不成立)(?:になりました|となりました|しました)?[。!！]?$/.test(node.trim())&&/^(?:message|status|raceStatus|cancelReason|chushi|cancel)$/i.test(String(path.at(-1))));
  // 同着：3連複の払戻が2つ以上ある。どれも当たりとして記録する（学びには使わない。6.29.0）
  const RF=b?.refundInfo?.rf3?.list,wins=(Array.isArray(RF)?RF:[]).map(o=>({c:[o?.['1thCarNo'],o?.['2thCarNo'],o?.['3thCarNo']].map(numOf),pay:numOf(o?.refund)})).filter(x=>x.c.every(n=>n>=1&&n<=9)&&new Set(x.c).size===3&&x.pay>=100).map(x=>({k:key3(x.c),pay:x.pay}));
  // ほかの方式の払戻（7.0.0）。名前は、本物の結果で確かめた：tns 単勝・fns 複勝・rfw 2連複・rtw 2連単・wid ワイド・rt3 3連単
  const pays=haraiOf([['T','tns'],['F','fns'],['Q','rfw'],['E','rtw'],['W','wid'],['S','rt3']].flatMap(([h,n])=>(Array.isArray(b?.refundInfo?.[n]?.list)?b.refundInfo[n].list:[]).map(o=>[h,(TEN[h]===1?[o?.carNo]:TEN[h]===2?[o?.['1thCarNo'],o?.['2thCarNo']]:[o?.['1thCarNo'],o?.['2thCarNo'],o?.['3thCarNo']]).map(numOf),numOf(o?.refund)])));
  if(wins.length>1)return {state:'確定',finish:[],full:true,k:null,pay:null,wins,...(pays.length?{pays}:{}),basis:'払戻',track:trackOf(b)};
  if(!best)return {state:cancelled?'中止':'待ち',finish:[],k:null,pay:null,track:trackOf(b)};
  const finish=best.f.sort((a,c)=>a.rank-c.rank).map(({n,rank,raw})=>{const L=leaves(raw),t=L.find(([k,v])=>/race.?time|run.?time|kyoso|compe|(^|[._])time$/i.test(k)&&!TRIAL.test(k)&&between(numOf(v),2.9,4.9)),s=L.find(([k,v])=>/(^|[._])st($|[^a-z])|start.?time/i.test(k)&&between(numOf(v),0,.9));return {n,rank,time:t?numOf(t[1]):null,st:s?numOf(s[1]):null}});
  const k=key3(finish.slice(0,3).map(f=>f.n)),pay3=[];
  if(wins.length===1&&wins[0].k!==k)return {state:'待ち',finish,k,pay:null,track:trackOf(b)};
  for(const {path,node} of walk(b)){if(!node||typeof node!=='object')continue;for(const t of trios(node))if(key3(t.cars)===k&&t.v>=100&&Number.isInteger(t.v)&&t.v%10===0&&!/odds/i.test(t.k))if(/rf3|fuku|trio|3ren.?f/i.test(path.join('.')))pay3.push(t.v)}
  // 車番の書き方が分からなくても、3連複の払戻が1つだけなら、それを使う
  if(!pay3.length){const L=b?.refundInfo?.rf3?.list,v=Array.isArray(L)&&L.length===1?numOf(L[0]?.refund):null;if(v>=100&&v%10===0)pay3.push(v)}
  // full：4着より後ろも出そろっている（締切の8分後は、3着までしか出ていない。6.29.0）
  return {state:pay3.length?'確定':'待ち',finish,full:finish.length>3,k,pay:pay3[0]??null,...(pays.length&&haraiOk(pays,finish.slice(0,3).map(f=>f.n))?{pays}:{}),basis:pay3.length?'払戻':null,track:trackOf(b)};
}
