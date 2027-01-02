// 自動取得の段取り（6.9.0）：いつ、何を取りに行くか。通信はここだけ（ページの読み取りは core/kdreams.mjs）。
// ・利用者が「入」にしたときだけ動く（初めは「切」）。スマホの中から、少ない回数で取りに行く（間隔3秒以上・1日の上限つき）。
// ・その日の開催一覧 → 各レースの出走表 → 朝の予想（全部のレース。7.1.0）→ 締切の60分前に予想し直し → 締切の直前にもう一度確かめ直し → 結果。
// ・結果まで出たレースで並び・着順が抜けていれば、手のあいた時に結果のページから補う（6.15.0）。
// ・読み取れなかったページは見本として残す（次の版で読み取りを直すため。ドライブの控えにも入る）。推定で埋めない。
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import * as K from './core/kdreams.mjs';
import {lacksOf,VERSION} from './core/system.mjs';
import {payoutPending} from './core/hantei.mjs';
import {kauText,kumiText,SHIRASERU} from './core/houshiki.mjs';
import {createOki} from './store.mjs';

// 段取りの値（分・回）。予想の中身ではなく、取りに行く時刻と回数
export const FETCH_DEFAULTS={enabled:false,notify:true,
  kiroku:true,    // 記録だけ（6.39.0）：買う知らせを出さない。100円あたりの見込みが100円を超えるまでは、これがおすすめ。予想・成績・学習は、買わなくても同じように進む
  hoka:true,      // ほかのサイトも見る（6.48.0）：対戦表・記者の順位・位置ごとの勝率を、1レースに1回だけ取る
  tan:true,       // 3連単のオッズも取る（6.17.0。買う組を選ぶ材料。1回の予想につき1ページ増える）
  leadFirst:60,   // 締切の何分前に初めて予想するか（6.10.2：30→60。おすすめを早めに出す。締切5分前に予想し直す）
  leadLast:5,     // 締切の何分前に決め直すか（欠車・並び・天気）。画面の設定で、10・5・3分前から選べる。6.44.0で3→5：オッズを使わなくなり、締切ぎりぎりまで待つ理由が無くなったので、買う時間を長くした
  resultAfter:10, // 締切の何分後から結果を見に行くか
  resultEvery:8,  // 結果がまだのとき、何分ごとに見直すか
  resultTries:12, // 結果を、続けて見に行く回数（この後は1時間おき。6.23.0。前は、ここで二度と見に行かなくなっていた）
  gapMs:3000,     // 取りに行く間隔の下限（ミリ秒）
  perTick:6,      // 1回の見回りで取りに行く上限
  dailyMax:1500,  // 1日に取りに行く上限
  indexEvery:180};// 開催一覧を見直す間隔（分）
// 変えられる範囲（6.9.1）：合言葉を持つ操作でも、取りに行く間隔・回数をこの範囲の外にはできない（相手のサイトに負担をかけない）
const BOUNDS={leadFirst:[6,120],leadLast:[2,20],resultAfter:[3,60],resultEvery:[3,60],resultTries:[1,30],gapMs:[2000,60000],perTick:[1,12],dailyMax:[50,3000],indexEvery:[30,720]};
// スマホ向けのページを受け取る（6.10.1：実物のページで出走表・3連複オッズ・票数の読み取りを確かめた作り）
const UA='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 keirin-yoso-personal';
const jstDay=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString().slice(0,10);
const min=60e3;
// 後から補う（6.15.0）：1回の見回りで補う件数・1レースで試す回数・締切の何分後から（結果が出そろうのを待つ）・失敗したら次まであける時間（分）
const FILL={per:4,tries:3,after:40,waits:[60,360]};
// 朝の予想（7.1.0）：1回の見回りで判別する数・1レースで試す回数・締切の60分前より、これだけ前まで（分。近ければ、60分前の予想にまかせる）
//  締切の時刻を知るために読んだ出走表を使うので、サイトへ行く回数は増えない（起動し直したときだけ、1レース1回、取り直す）
const ASA={per:8,tries:3,far:3};
// つながらないとき（6.21.1）：1回目は10秒で見切り、5秒おいてもう1回だけすぐ取り直す（2回目は20秒まで待つ）。それでもだめなら、1・2・4・5分おきに取り直す。
//  実物の記録では、失敗は「サイトが見つからない」「時間切れ」が数時間に1回で、どれも数分で元に戻っていた（同じ時刻にドライブへの保存は成功していた）
const LIMITS=[10e3,20e3],AGAIN=5e3,GAPS=[1,2,4,5],JOB={card:'出走表',asa:'朝の予想',first:'予想',last:'最後の決め直し',result:'結果',off:'中止の確かめ'};
const hm=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString().slice(11,16);
// 相手のサイトまで届いていない失敗（1日の回数に数えない）
const UNSENT=['ENOTFOUND','EAI_AGAIN','ENETUNREACH','EHOSTUNREACH','ENETDOWN'];
// 受け取るページの大きさの上限と、受け取ってよい相手（6.23.0。別のサイトへ移されたページや、大きすぎる中身は読まない）
const PAGE_MAX=8e6,SITE_OK=u=>{try{const x=new URL(u);return x.protocol==='https:'&&/(^|\.)kdreams\.jp$/.test(x.hostname)}catch{return false}};
// 結果は、出るまで1時間おきに、この日数だけ見に行く（6.23.0）
const RESULT_DAYS=7,DAY=864e5;

export function createFetcher({home,getSys,run,save,backup,now=()=>new Date().toISOString(),fetchImpl=globalThis.fetch,log=()=>{},notify=defaultNotify,sleep=ms=>new Promise(r=>setTimeout(r,ms)),hoka:useHoka=null}){
  const FILE=path.join(home,'fetch.json'),SAMPLES=path.join(home,'fetch-samples'),oki=createOki(path.join(home,'asa.jsonl'),log);
  let st=load();
  // 段取りの既定を変えた版（6.10.2）：前の既定のまま保存されている値は、新しい既定にそろえる
  if((st.cfgRev||0)<2){if(st.cfg.leadFirst===30)st.cfg.leadFirst=FETCH_DEFAULTS.leadFirst;st.cfgRev=2}
  if(st.cfgRev<3){if(st.cfg.leadLast===5)st.cfg.leadLast=FETCH_DEFAULTS.leadLast;st.cfgRev=3} // 6.39.0：決める時刻 5→3分前
  if(st.cfgRev<4){if([3,4].includes(st.cfg.leadLast))st.cfg.leadLast=FETCH_DEFAULTS.leadLast;st.cfgRev=4} // 6.44.0：決める時刻 3→5分前（オッズを使わないので、ぎりぎりまで待たない）
  // 読み取りの版が変わったら、前の版で読み取れなかったレースを取り直す（6.10.1）
  if(st.parser!==K.PARSER){for(const x of Object.values(st.races)){for(const k of ['cardFails','cardError','cardNet','predFails','skip','fails','nextTry','fail','resultError','oddsWait','nextOdds','resultTries','resultNext'])delete x[k];
      if(x.skip==null&&!x.close)delete x.cardAt}
    st.indexAt={};st.indexFail=null;st.noList=null; // 一覧もすぐ取り直す（6.28.1。順延明けの場を、次の3時間後まで待たせない）
    st.fill={};st.parser=K.PARSER;st.parserAt=now();st.tanNg=null;st.tanOk=false;st.oddsOk=false;st.resultOk=false;st.resultNgSaved=false;st.errors=[];
    // 前の読み取りの版で読めなかった見本は、もう直した後のものなので消す（6.12.1。残すと控えに約20万字ずつ入り続けた）
    try{for(const f of fs.readdirSync(SAMPLES).filter(f=>f.startsWith('ng-')))fs.unlinkSync(path.join(SAMPLES,f))}catch{}}
  const cards=new Map(),cardHtml=new Map(); // 読み取った出走表（メモリだけ。起動し直したら取り直す）
  let busy=false,timer=null,lastReq=0;
  // ほかのサイト（6.48.0、hoka.mjs）。取れなくても、予想は止めない
  const hoka=useHoka?.({sample:(...a)=>sample(...a)})||null;
  function load(){try{const s=JSON.parse(fs.readFileSync(FILE,'utf8')),cfg={...FETCH_DEFAULTS,...(s.cfg||{})};for(const [k,[lo,hi]] of Object.entries(BOUNDS))if(!(cfg[k]>=lo&&cfg[k]<=hi))cfg[k]=FETCH_DEFAULTS[k];return {...fresh(),...s,cfg}}catch{return fresh()}}
  function fresh(){return {cfg:{...FETCH_DEFAULTS},day:null,indexAt:{},races:{},meetings:{},fill:{},count:{day:null,n:0},pausedUntil:null,last:null,events:[],errors:[]}}
  function persist(){try{const tmp=FILE+'.tmp';fs.writeFileSync(tmp,JSON.stringify(st));fs.renameSync(tmp,FILE)}catch(e){log('自動取得の記録：',e.message)}}
  // top：ページの作りの変化など、自分では直せない失敗。予想タブに1時間出す（つながらないだけの失敗は、自分で取り直すので trouble が扱う）
  const note=(kind,text,id,top)=>{st.events=[{at:now(),kind,text,id:id||null},...st.events].slice(0,40);if(kind==='失敗')st.errors=[{at:now(),text,id:id||null,...(top?{top:true}:{})},...st.errors].slice(0,20);log('自動取得：'+text)};
  function sample(kind,id,html,error){
    // 見本は、読み取りに要らない部分（script・style・注記・続く空白）を除いて小さくする
    html=String(html).replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<style\b[\s\S]*?<\/style>/gi,'').replace(/<!--(?![^>]*End)[\s\S]*?-->/g,'').replace(/\s{2,}/g,' ');
    // 大きいページは、頭・出走表・オッズの見出し・3連複の欄・結果と払戻を残す（6.10.2。前は頭から10万字で、3連複の欄が切れていた）
    if(html.length>90000){const part=(re,len)=>{let i=html.search(re);if(i<0)return '';i=Math.max(0,html.lastIndexOf('<',i));return '\n<!-- 抜き出し -->\n'+html.slice(i,i+len)}; // タグの頭から抜き出す（6.12.3。前は属性の途中から切れて、見本が読めなかった）
      html=html.slice(0,12000)+part(/class="racecard_table/,30000)+part(/class="odds_header/,6000)+part(/id="JS_ODDSCONTENTS_3ren(?:h|p)uku/,30000)+(kind==='tan'?part(/id="JS_ODDSCONTENTS_3rentan/i,60000)+part(/kakeshikiType=3rentan|3連単/,20000):'')+part(/id="JS_CONTENTS_RESULT|class="result_table|class="refund_table/,20000)}
    try{fs.mkdirSync(SAMPLES,{recursive:true});const name=(error?'ng-':'ok-')+kind+'.html';
      fs.writeFileSync(path.join(SAMPLES,name),'<!-- '+now()+' '+(id||'')+' '+(error||'')+' -->\n'+String(html).slice(0,400000));
      if(error)fs.writeFileSync(path.join(SAMPLES,'ng-'+kind+'-'+String(id||'').replace(/[^\w-]/g,'_')+'.html'),String(html).slice(0,400000));
      const ng=fs.readdirSync(SAMPLES).filter(f=>/^ng-.+-.+\.html$/.test(f)).map(f=>({f,t:fs.statSync(path.join(SAMPLES,f)).mtimeMs})).sort((a,b)=>b.t-a.t);
      for(const x of ng.slice(8))fs.unlinkSync(path.join(SAMPLES,x.f));
    }catch{}
  }
  // ページを取りに行く（間隔・1日の上限・休止を守る）
  async function get(url){
    try{return await once(url,LIMITS[0])}
    catch(e){if(!e.net||e.http)throw e;await sleep(AGAIN);return once(url,LIMITS[1])}
  }
  async function once(url,limit){
    const t=now(),day=jstDay(t);
    if(st.count.day!==day)st.count={day,n:0};
    if(st.count.n>=st.cfg.dailyMax)throw Object.assign(Error('今日の上限（'+st.cfg.dailyMax+'回）に達しました'),{stop:true});
    const wait=lastReq+st.cfg.gapMs-Date.now();if(wait>0)await sleep(wait);
    lastReq=Date.now();st.count.n++;
    const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),limit);
    try{
      const res=await fetchImpl(url,{headers:{'User-Agent':UA,'Accept':'text/html,application/xhtml+xml','Accept-Language':'ja'},redirect:'follow',signal:ctl.signal});
      if(res.status===429||res.status===503){st.pausedUntil=new Date(Date.parse(now())+20*min).toISOString();throw Object.assign(Error('混み合っているため20分休みます（'+res.status+'）'),{stop:true})}
      if(!res.ok)throw Object.assign(Error('ページを取れません（'+res.status+'）'),{net:true,http:res.status});
      if(res.url&&!SITE_OK(res.url))throw Object.assign(Error('別のサイトへ移されたので、読みませんでした'),{net:false});
      if(+(res.headers?.get?.('content-length')||0)>PAGE_MAX)throw Object.assign(Error('ページが大きすぎます'),{net:false});
      const buf=await res.arrayBuffer(),ct=res.headers?.get?.('content-type')||'';if(buf.byteLength>PAGE_MAX)throw Object.assign(Error('ページが大きすぎます'),{net:false});
      let cs=/charset=([\w-]+)/i.exec(ct)?.[1];
      if(!cs){const head=new TextDecoder('utf-8').decode(buf.slice(0,2048));cs=/<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1]||'utf-8'}
      let html;try{html=new TextDecoder(cs.toLowerCase()).decode(buf)}catch{html=new TextDecoder('utf-8').decode(buf)}
      const rest=K.maintenance(html);if(rest)throw resting(rest);
      return html;
    }catch(e){if(e.name==='AbortError')throw Object.assign(Error('時間内に取れませんでした'),{net:true});
      // 通信の失敗は日本語で（6.10.2。前は「fetch failed」と英語のまま出ていた）
      if(e instanceof TypeError){const c=e.cause?.code||'';if(UNSENT.includes(c))st.count.n--;const why={ENOTFOUND:'サイトが見つかりません',EAI_AGAIN:'電波が弱いか、つながっていません',ECONNRESET:'途中で接続が切れました',ECONNREFUSED:'接続を断られました',ETIMEDOUT:'時間切れ',UND_ERR_CONNECT_TIMEOUT:'時間切れ',UND_ERR_SOCKET:'途中で接続が切れました',CERT_HAS_EXPIRED:'サイトの証明書の期限切れ'}[c];
        throw Object.assign(Error('通信できませんでした（'+(why||'電波・接続の不調')+'）'),{net:true})}
      if(!e.stop&&!('net' in e))e.net=true;throw e}
    finally{clearTimeout(to)}
  }
  // サイトの保守中（6.23.0）：書いてある終わりの時刻の1分後まで休む。失敗とは数えない。時刻が無い・過ぎているのに終わっていないときは、10分後にまた確かめる
  //  前は「レースが0件の日」と読み違えて、次に一覧を見るのが3時間後になり、朝のレースを取り逃すことがあった。結果を見に行く回数も使い切り、結果待ちのまま残っていた（12/23の実物）
  function resting(m){
    const t=Date.parse(now()),day=jstDay(now()),[h,k]=(m.to||'').split(':');let end=m.to?Date.parse(day+'T00:00:00+09:00')+(+h*60+ +k)*min:NaN;if(end<=t)end+=DAY;
    const until=end-t<=12*60*min?end+min:t+10*min;
    st.pausedUntil=new Date(until).toISOString();st.rest={from:m.from,to:m.to,until:st.pausedUntil};
    return Object.assign(Error(K.SITE+'が保守中（メンテナンス中）です'+(m.to?'（'+(m.from||'')+'〜'+m.to+'）':'')+'。'+hm(st.pausedUntil)+'に、自動で再開します'),{stop:true,rest:true});
  }
  // その日の開催一覧（レースの見つからない開催は、開催ごとのページから）
  async function index(day){
    const html=await get(K.indexURL(day));let I;
    try{I=K.parseIndex(html,day)}catch(e){sample('index',day,html,e.message);throw e}
    let cut=0; // 開催ごとのページのうち、つながらずに取れなかった数（6.21.1：間をあけて取り直す。前は次の一覧まで3時間、その開催が抜けていた）
    for(const m of I.meetings){
      try{const h=await get(K.meetingURL(m)),J=K.parseIndex(h,day);I.races.push(...J.races.filter(r=>!I.races.some(x=>x.id===r.id)))}
      catch(e){if(e.stop)throw e;if(e.net&&!(e.http<500))cut++;note('失敗',m.venue+'の開催ページ：'+e.message,null,!e.net)}
    }
    // 一覧にレースへのつながりが無く、ページに「中止」の文字がある日（6.27.0）：中止の当日のほか、中止の翌日（順延で、今日の分がまだ載っていない）もある。
    //  6.26.1は、ここで「今日はすべて中止」と決めていたので、翌日に開催があっても中止と出るおそれがあった。決めつけず、30分おきに見直す。中止と決めるのは、レースのページで確かめたときだけ
    delete st.allOff;
    if(!I.races.length&&!cut&&K.saysCancel(html)){const n=Object.values(st.races).filter(x=>x.date===day).length;st.indexAt[day]=new Date(Date.parse(now())-Math.max(0,st.cfg.indexEvery-30)*min).toISOString();st.noList=n?null:day;return {n,cut:0,off:true}}
    st.noList=null;
    if(!I.races.length&&!cut){sample('index',day,html,'レースが見つからない');note('失敗',day+'の開催一覧にレースが見つかりません（見本を保存しました）')}
    else sample('index',day,html);
    for(const r of I.races){const o=st.races[r.id]||{};st.races[r.id]={...o,id:r.id,code:r.code,slug:r.slug,venue:r.venue,round:r.round,date:r.date}}
    st.indexAt[day]=now();
    return {n:I.races.length,cut};
  }
  async function readCardOf(r){
    const html=await get(K.cardURL(r));cardHtml.set(r.id,html);if(cardHtml.size>40)cardHtml.delete(cardHtml.keys().next().value);
    if(K.isCancelled(html,r.code)){const x=st.races[r.id];if(!x.close)try{x.close=K.parseCard(html,r).close}catch{}x.cardAt=now();throw Object.assign(Error('中止になりました'),{off:true})}
    if(st.races[r.id]?.off)unmark(st.races[r.id]);
    try{const c=K.parseCard(html,r);cards.set(r.id,c);const x=st.races[r.id];x.close=c.close;x.cardAt=now();x.cardError=null;if(!x.cardOk){sample('card',r.id,html);x.cardOk=true}return c}
    catch(e){sample('card',r.id,html,e.message);const x=st.races[r.id];x.cardError=e.message;x.cardFails=(x.cardFails||0)+1;throw e}
  }
  // 中止（6.26.1）：12/24、全部の場が中止になった日に、「オッズを読み取れません」と出し続け、残り74レースを予想するつもりで待っていた。
  //  中止と分かったレースは、予想も取り直しもしない。まちがい・取り消しに備えて、締切の60分前（初めの予想の時刻）に、そのレースのページをもう1回だけ見る
  const lead=x=>x.close&&Date.parse(now())>=Date.parse(x.close)-st.cfg.leadFirst*min;
  function mark(x,own){Object.assign(x,{off:x.off||now(),offSure:x.offSure||(own&&!!lead(x)),skip:'中止',fail:null,fails:0,nextTry:null,nextOdds:null,oddsWait:0})}
  function unmark(x){for(const k of ['off','offSure','skip'])delete x[k]}
  const ahead=v=>Object.values(st.races).filter(x=>x.date===jstDay(now())&&x.venue===v&&!getSys().races.get(x.id)?.result&&(!x.close||Date.parse(x.close)>Date.parse(now()))).sort((a,b)=>a.round-b.round);
  // 1レースの中止が分かったら：同じ場の最後のレースも中止なら、その場の残りは全部中止。ほかの場も、1日に1回だけ、最初と最後のレースを見る
  async function offAt(r){
    const x=st.races[r.id],was=!!x.off,g=getSys().races.get(r.id),bought=g?.frozen?.tickets?.length&&!g.asa&&!was;mark(x,true);
    if(!was)note('中止',r.venue+r.round+'R は中止です',r.id);if(bought&&st.cfg.notify)notify('中止：'+r.venue+r.round+'R','買い目は無効です。買った車券は返還されます');
    const day=jstDay(now());if(st.offSeen?.day!==day)st.offSeen={day,done:{},ask:[]};
    const S=st.offSeen,rest=ahead(r.venue).filter(y=>!y.off),end=rest.at(-1);
    if(end&&await isOff(end)){for(const y of rest)if(!y.off)mark(y,y===end);note('中止',r.venue+'は、残りのレースも全部中止です')}
    S.done[r.venue]=now();S.ask=S.ask.filter(v=>v!==r.venue);
    if(!S.asked){S.asked=now();S.ask=[...new Set(Object.values(st.races).filter(y=>y.date===day&&!y.off).map(y=>y.venue))].filter(v=>!S.done[v]&&ahead(v).length)}
  }
  async function isOff(x){try{await readCardOf(x);return false}catch(e){if(e.off)return true;throw e}}
  let lastOddsHtml='',lastOddsFor=null;
  async function readOddsOf(r,c){
    // 出走表のページに3連複のオッズも載っていれば、それを使う（6.10.1：取りに行く回数を減らす）。そろっていなければオッズのページを取りに行く
    const cars=c.riders.filter(x=>!x.scratched).map(x=>x.n),same=cardHtml.get(r.id);
    if(same)try{const o=K.parseOdds(same,cars);if(o.odds.length&&!o.missing.length)return o}catch{}
    const html=await get(K.oddsURL(r));lastOddsHtml=html;lastOddsFor=r.id;
    try{const o=K.parseOdds(html,c.riders.filter(x=>!x.scratched).map(x=>x.n));if(o.odds.length&&!st.oddsOk){sample('odds',r.id,html);st.oddsOk=true}if(o.missing.length&&o.odds.length)sample('odds',r.id,html,'組がそろわない');return o}
    catch(e){sample('odds',r.id,html,e.message);throw e}
  }
  // 3連単のオッズ（6.17.0）：同じページに載っていればそれを使い、無ければ3連単のページを取りに行く。読めなくても予想は止めない（3連単なしの選び方になる）。
  // 続けて読めないときは、その日は取りに行くのをやめて回数を使わない（見本は残す。次の日にまた試す）
  async function readTanOf(r,c){
    if(!st.cfg.tan)return null;const day=jstDay(now()),cars=c.riders.filter(x=>!x.scratched).map(x=>x.n),ng=st.tanNg?.day===day?st.tanNg:null;
    if(ng&&ng.n>=5)return null;
    // 出走表のページ（スマホ向けには、全部の賭式のオッズが入っている）→ 3連複のオッズのページ の順に見る
    for(const h of [cardHtml.get(r.id),lastOddsFor===r.id?lastOddsHtml:null])if(h)try{const t=K.parseTan(h,cars);if(t.p){st.tanNg=null;return t}}catch{}
    let html;try{html=await get(K.tanURL(r))}catch(e){if(e.stop)throw e;note('失敗',r.venue+r.round+'R：3連単のページを取れませんでした（'+e.message+'）。3連複だけで選びます',r.id);return null}
    let t;try{t=K.parseTan(html,cars)}catch(e){t={p:null,why:e.message}}
    if(t.p){if(!st.tanOk){sample('tan',r.id,html);st.tanOk=true}st.tanNg=null;return t}
    st.tanNg={day,n:(ng?.n||0)+1};if(st.tanNg.n===1||st.tanNg.n===5)note('失敗',r.venue+r.round+'R：'+t.why+(st.tanNg.n===5?'。今日は3連単なしで選びます':'。3連複だけで選びます')+'（見本を保存しました）',r.id,true);
    sample('tan',r.id,html,t.why);return null;
  }
  // 予想（初めて・予想し直し）
  async function predictRace(r,phase){
    // 6.44.0：買うレースと組は予想だけで決めるので、レースの前のオッズは読まない（取りに行くページも減る）
    const free=getSys().pol.noOdds,c=await readCardOf(r),o=free?null:await readOddsOf(r,c);
    if(o&&o.odds.length&&!o.missing.length&&c.close&&Date.parse(c.close)>Date.parse(now()))o.tan=await readTanOf(r,c);
    // 並びが読めないとき（6.15.0）：まだ発表前なら締切直前の予想し直しで読み直す。欄が見つからない・車番が合わないときは、作りの変化かもしれないので知らせて見本を残す（1日に1回）
    if(c.lineup&&c.lineup!=='あり'){const day=jstDay(now());st.races[r.id].lineup=c.lineup;
      if(c.lineup!=='未発表'&&st.lineupNg!==day){st.lineupNg=day;note('失敗',r.venue+r.round+'R：並び予想を読み取れません（'+c.lineup+'。見本を保存しました）',r.id,true);sample('lineup',r.id,cardHtml.get(r.id)||'','並び予想が'+c.lineup)}}
    else if(c.lineup)st.races[r.id].lineup='あり';
    hoka?.attach(r.id,c.riders);
    const out=await run(async()=>{const x=await getSys().autoRace(c,o,{url:K.cardURL(r),code:r.code});save();return x});
    const x=st.races[r.id];{const g=getSys().races.get(r.id);if(g&&!g.fetched)x.mine=g.at}
    // 照らし合わせ（6.9.1）：貼り付けた出走表と自動取得の出走表の違い
    if(out.cross){st.cross={n:(st.cross?.n||0)+1,same:(st.cross?.same||0)+(out.cross.same?1:0)};note(out.cross.same?'照合':'失敗','照らし合わせ：'+r.venue+r.round+'R の出走表は'+(out.cross.same?'貼り付けと一致':'貼り付けと違う（'+out.cross.diffs.slice(0,3).join('、')+'）'),r.id,!out.cross.same);if(!out.cross.same)sample('card',r.id+'-cross',cardHtml.get(r.id)||'','照らし合わせで違い')}
    if(out.state==='予想'||out.state==='更新'){x[phase==='first'?'predAt':'updAt']=now();
      note(out.state,K.SITE+'：'+r.venue+r.round+'R を'+(out.state==='予想'?'予想':'予想し直し')+(o?'（3連複'+o.odds.length+'組'+(o.votes!=null?'・票数'+o.votes:'')+(o.tan?.p?'、3連単'+o.tan.n+'通り'+(o.tan.votes!=null?'・票数'+o.tan.votes:''):'')+'）':''),r.id);
      backup?.('自動取得');
    }else if(out.state==='記録済み'){x[phase==='first'?'predAt':'updAt']=now()}
    else if(out.state==='発売前'){x.oddsWait=(x.oddsWait||0)+1;x.nextOdds=new Date(Date.parse(now())+3*min).toISOString();
      // 締切の前なのに3連複のオッズが読めない（6.10.2：前は黙って3分ごとに取り直していた）。知らせて見本を残す
      if(x.oddsWait===2){note('失敗',r.venue+r.round+'R：3連複のオッズを読み取れません（'+(K.saysCancel(lastOddsHtml||cardHtml.get(r.id)||'')?'ページに「中止」の文字があります。中止かもしれません':'発売前か、ページの作りの違い')+'。見本を保存しました）',r.id,true);sample('odds',r.id,lastOddsHtml||cardHtml.get(r.id)||'','3連複のオッズが無い')}}
    else if(out.state==='締切後'||out.state==='対象外'){x.predAt=x.predAt||now();x.updAt=x.updAt||now();x.skip=out.state+(out.reason?'（'+out.reason+'）':'')}
    // 通知（6.38.0で1レース1回に）：買い目が決まって、買ってよくなったときだけ知らせる。前は1時間前にも「おすすめ」と知らせていたが、そのほとんどが後で変わっていた
    const v=out.race,keys=v?.tickets?.map(t=>t.k).join(' ')||'';
    if(st.cfg.notify&&!st.cfg.kiroku&&phase==='last'&&!(v?.hou&&v.stars<SHIRASERU)&&['予想','更新','記録済み'].includes(out.state)&&v&&!v.result&&!v.reviewGate&&!v.legacyForecast&&!v.outOfScope&&keys&&!x.told){notify('いま買えます：'+r.venue+r.round+'R','締切'+hm(c.close)+'・'+v.tickets.length+'点'+100*v.tickets.length+'円　'+kauText(v));x.told=keys}
    return out;
  }
  // 朝の予想（7.1.0）：その日の全部のレースを、締切の1時間前を待たずに判別する。使った出走表は、くわしい中身を見せるために、その日の分だけスマホに置く（記録と控えには入れない）
  //  again（7.2.0）：締切の60分前の確かめ。予想が変わったときだけ、記録に足す（前は、変わらなくても、選手の一覧ごと記録していた）
  async function asaRun(L,again=false){
    const {ids,races}=await run(async()=>{const x=await getSys().autoAsa(L.map(({r,card})=>({card,ref:{url:K.cardURL(r),code:r.code}})),again);save();return x});
    for(const {r} of L)if(ids.includes(r.id)){r.asaAt=now();r.fails=0;r.nextTry=null;r.fail=null}
    if(!races.length)return;oki.add(races);if(!again)note('予想','朝の予想：'+races.map(r=>r.venue+r.round+'R').join('・'));else for(const r of races)note(ids.includes(r.id)?'更新':'確かめ',r.venue+r.round+'R を、締切の1時間前に確かめました（'+(ids.includes(r.id)?'予想を変えました':'変わりなし')+'）',r.id);if(ids.length)backup?.('自動取得');
  }
  // 新しい版になった日（7.2.0）：朝の予想だけのレースを、新しい決め方で判別し直す。スマホに置いてある今日の出走表を使うので、通信はしない。1回の見回りに10レースずつ。締切の近いレースは、いつもの確かめに任せる
  async function naosu(day){
    const sys=getSys();if(st.naoshiV===VERSION||!sys.hou||sys.sport)return;
    const lim=Date.parse(now())+(st.cfg.leadFirst+2)*min,N=st.naoshi?.v===VERSION?st.naoshi:st.naoshi={v:VERSION,ids:[],n:0},L=[...sys.races.values()].filter(r=>r.date===day&&r.asa&&!r.result&&r.frozen?.version!==VERSION&&Date.parse(r.close)>lim&&!N.ids.includes(r.id)).slice(0,10);
    if(!L.length){if(N.ids.length)note('確かめ','新しい版（'+VERSION+'）の決め方で、今日の'+N.ids.length+'レースを判別し直しました（'+N.n+'レースが変わりました）');st.naoshiV=VERSION;delete st.naoshi;return}
    const list=L.map(r=>oki.get(r.id)).filter(Boolean).map(r=>({r}));N.ids.push(...L.map(r=>r.id));
    if(list.length){const ids=await run(async()=>{const x=getSys().yosouAsa(list,K.SITE,true);if(x.length)save();return x});N.n+=ids.length}
  }
  async function resultOf(r){
    const html=await get(K.resultURL(r));let res;
    try{res=K.parseResult(html)}catch(e){sample('result',r.id,html,e.message);throw e}
    const x=st.races[r.id];x.resultTries=(x.resultTries||0)+1;
    if(x.off&&res.state!=='確定'&&K.isCancelled(html,r.code)){res.state='確定';res.cancelled=true} // 予想した後に中止になったレース（6.26.1）
    if(res.state!=='確定'){x.resultNext=new Date(Date.parse(now())+(x.resultTries>=st.cfg.resultTries?60:st.cfg.resultEvery)*min).toISOString();if(x.resultTries>=3&&!st.resultNgSaved){sample('result',r.id,html,'結果が読めないまま');st.resultNgSaved=true}return {state:'待ち'}}
    // 結果のページに載っている、締切後のオッズも残す（6.17.0。無くても結果は記録する）
    const race=getSys().races.get(r.id);if(race&&!race.asa&&!getSys().hou)res.closing=K.closingOdds(html,race.riders.map(y=>y.n).filter(n=>!(race.scratched||[]).some(y=>+y.n===+n)));
    // 競輪（7.5.0）：みんなの選び方の練習に使う、確定した3連複のオッズ。同じページに載っているので、通信は増えない
    if(race&&getSys().hou&&!getSys().sport)res.moto=K.owariOdds(html,race.riders.map(y=>y.n).filter(n=>!(race.scratched||[]).some(y=>+y.n===+n)));
    try{const out=await run(async()=>{const y=getSys().autoResult(r.id,res);save();return y});
      if(out.state==='照合'){x.resultError=null;x.resultAt=now();if(!st.resultOk){sample('result',r.id,html);st.resultOk=true}const rr=out.race?.result,ry=out.race?.pays?.find(p=>p.name==='3連単');note('照合',r.venue+r.round+'R の結果'+(ry?'（3連単 '+kumiText(ry.k)+' '+ry.pay+'円）':rr?.k?'（3連複 '+rr.k+' '+rr.pay+'円）':''),r.id);backup?.('自動取得の結果')}
      else if(out.state==='照合済み'||out.state==='記録なし')x.resultAt=now();
      else x.resultNext=new Date(Date.parse(now())+st.cfg.resultEvery*min).toISOString();
      return out}
    catch(e){sample('result',r.id,html,e.message);x.resultError=e.message;x.resultNext=new Date(Date.parse(now())+(x.resultTries>=st.cfg.resultTries?60:st.cfg.resultEvery)*min).toISOString();throw e}
  }
  // 後から補う（6.15.0）：自動取得で結果まで出たレースのうち、並び・着順・締切後のオッズ（6.17.0）が抜けているもの（新しい順）
  function fills(){
    const t=Date.parse(now()),out=[];
    for(const r of getSys().races.values()){
      if(!r.fetched?.code||!r.result||r.asa&&!payoutPending(r)||!lacksOf(r).length)continue;
      const f=st.fill?.[r.id];if(f&&(f.n>=FILL.tries||(f.next&&Date.parse(f.next)>t)))continue;
      const close=Date.parse(r.result.officialClose||r.close||r.at);if(!(t>=close+FILL.after*min))continue;
      out.push({r,close});
    }
    return out.sort((a,b)=>b.close-a.close).map(x=>x.r);
  }
  // 結果のページには、着順のほかに並び予想も載っているので、1レース1回で両方を補える。買い目・払戻・収支は変えない
  async function fillSome(){
    const got=[];let stop=null;
    for(const r of fills().slice(0,FILL.per)){
      const slug=/kdreams\.jp\/([a-z0-9_-]+)\/racedetail\//.exec(r.sourcePages?.card||'')?.[1]||null,f=(st.fill||(st.fill={}))[r.id]||(st.fill[r.id]={n:0});
      try{const html=await get(K.resultURL({slug,code:r.fetched.code})),res=K.parseResult(html),lu=r.asa?{groups:[],state:'未取得'}:K.parseLineup(html,r.riders.map(x=>x.n));
        f.n++;got.push({id:r.id,groups:lu.groups,finish:res.finish,weather:res.weather,trio:res.trio,pays:res.pays,lineup:lu.state,closing:r.asa||getSys().hou?null:K.closingOdds(html,r.riders.map(x=>x.n))})}
      catch(e){if(e.stop){stop=e;break}f.error=e.message;if(e.net&&!e.http){f.next=new Date(Date.parse(now())+10*min).toISOString();break}f.n++}
      f.next=new Date(Date.parse(now())+(FILL.waits[f.n-1]??FILL.waits.at(-1))*min).toISOString();
    }
    if(got.length){
      const out=await run(async()=>{const x=getSys().autoFill(got);save();return x}),ok=out.filter(x=>x.added.length),ng=out.filter(x=>x.why);
      for(const x of out)if(!x.left?.length)delete st.fill[x.id];
      if(ok.length)note('補い','並び・着順・払戻などを補いました：'+ok.map(x=>x.id.split('|').slice(1).join('')+'R').join('・')+'（残り'+fills().length+'R）');
      for(const x of ng.filter(x=>x.why==='払戻が記録と違う'))note('失敗',x.id.replace(/\|/g,' ')+'R：結果のページの払戻が、記録した払戻と違います',x.id,true);
      if(ok.length)backup?.('自動取得の補い');
    }
    if(stop)throw stop;
    return got.length;
  }
  // ほかのサイトを見る（6.48.0）：手のあいた見回りで、1レースだけ。90秒以内に決め直しが始まるときは行かない
  async function other(day){
    if(!hoka||st.cfg.hoka===false||!quiet(90,true))return;const card=x=>{const g=getSys().races.get(x.id);return cards.get(x.id)||(g?.asa?null:g)},x=hoka.next(Object.values(st.races).filter(x=>x.date===day&&(!x.hokaCard||card(x))),st.cfg,x=>getSys().hou||getSys().races.get(x.id)?.frozen?.type==='荒れ');if(!x)return;
    // 名前を確かめるための出走表が、起動し直しで無くなっていれば、1回だけ取り直す
    const c=card(x);if(!c?.riders){x.hokaCard=true;try{await readCardOf(x)}catch(e){if(e.stop)throw e}return}
    await hoka.take(x,c.riders);
  }
  // 結果が入らないまま残っているレース（6.23.0）：自動取得で予想した直近7日のうち、見に行く一覧から外れたものを戻す
  function waiting(day){
    for(const r of getSys().races.values()){
      if(r.result||!r.fetched?.code||st.races[r.id]||Date.parse(day)-Date.parse(r.date)>RESULT_DAYS*DAY)continue;
      const slug=/kdreams\.jp\/([a-z0-9_-]+)\/racedetail\//.exec(r.sourcePages?.card||'')?.[1]||null,close=r.close||null;if(!close)continue;
      st.races[r.id]={id:r.id,code:r.fetched.code,slug,venue:r.venue,round:r.round,date:r.date,close,cardAt:r.at,predAt:r.at,updAt:r.at};
    }
  }
  // 今やること（時刻の早い順）
  function jobs(){
    const t=Date.parse(now()),sys=getSys(),out=[],C=st.cfg;
    for(const x of Object.values(st.races)){
      if(x.nextTry&&Date.parse(x.nextTry)>t)continue; // 失敗の後は間をあける（6.9.2）
      const race=sys.races.get(x.id);
      if(race?.result){continue}
      if(x.cardFails>=3&&!race)continue;
      // 中止のレースは、締切60分前に1回だけ確かめ直す。予想した後に中止になったレースは、結果のページで「返還」と記録する
      if(x.off){const c=x.close?Date.parse(x.close):0;if(t<c-min){if(!x.offSure&&t>=c-C.leadFirst*min)out.push({kind:'first',due:c-C.leadFirst*min,x});continue}if(!race)continue}
      if(!x.close){if(!x.cardAt||Date.parse(x.cardAt)<t-30*min)out.push({kind:'card',due:t,x});continue}
      const close=Date.parse(x.close);
      if(t<close-min){
        if(x.nextOdds&&Date.parse(x.nextOdds)>t)continue;
        // 手で貼ったレース（6.48.1）：一覧にあれば、60分前を待たずに、すぐ自動の出走表に引き継ぐ（締切・並び・選手コメントが入る）。1回の貼り付けにつき1回。
        //  前は、最後の決め直し（締切の数分前）まで貼ったままで、「締切 不明」の画面がずっと変わらなかった（12/28 いわき平1Rの実物）
        const mine=race&&!race.fetched&&!x.updAt&&x.mine!==race.at&&!(x.predFails>=3);
        if(mine)out.push({kind:'first',due:t,x});
        else if(race&&!x.updAt&&t>=close-C.leadLast*min)out.push({kind:'last',due:close-C.leadLast*min,x});
        else if((!race||race.asa)&&!x.predAt&&t>=close-C.leadFirst*min)out.push({kind:'first',due:close-C.leadFirst*min,x});
        else if(!race&&!x.asaAt&&!x.predAt&&!((x.asaN||0)>=ASA.tries)&&t<close-(C.leadFirst+ASA.far)*min)out.push({kind:'asa',due:close+DAY,x}); // ほかの用が無いときに、締切の早い順
        continue;
      }
      if(race&&!race.result&&t>=close+C.resultAfter*min&&t<close+RESULT_DAYS*DAY&&(!x.resultNext||Date.parse(x.resultNext)<=t))out.push({kind:'result',due:close+C.resultAfter*min,x});
    }
    for(const v of st.offSeen?.day===jstDay(now())?st.offSeen.ask:[]){const x=ahead(v)[0];if(x)out.push({kind:'off',due:t,x})}
    // 締切5分前の決め直しを、いちばん先に（6.23.0。たまった結果を見に行っている間に、締切を過ぎないように）
    return out.sort((a,b)=>(b.kind==='last')-(a.kind==='last')||a.due-b.due);
  }
  async function tick(force=false){
    if(busy||(!st.cfg.enabled&&!force))return status();
    if(st.pausedUntil&&Date.parse(st.pausedUntil)>Date.parse(now())&&!force)return status();
    busy=true;st.last=now();st.rest=null;
    try{
      const t=now(),day=jstDay(t);
      // 日が変わったら：結果待ちのレースだけ残す
      if(st.day!==day){const sys=getSys();for(const [id,x] of Object.entries(st.races)){const r=sys.races.get(id);if(x.date<day&&(!r||r.result||Date.parse(day)-Date.parse(x.date)>RESULT_DAYS*DAY))delete st.races[id]}st.day=day;st.meetings={};st.kept=null;hoka?.tidy(day)}
      if(!st.payoutQueueV){st.payoutQueueV=1;for(const r of getSys().races.values())if(payoutPending(r)&&Date.parse(day)-Date.parse(r.date)<=RESULT_DAYS*DAY)delete (st.fill||{})[r.id]}
      if(st.kept!==day){st.kept=day;waiting(day)}
      // 一覧が取れないときは、間をあけて取り直す（2・4・8…分、上限60分。6.9.2）
      const fi=st.indexFail,waitIdx=fi&&fi.day===day&&Date.parse(fi.at)+Math.min(60,2**fi.n)*min>Date.parse(t);
      const bad=text=>{st.indexFail={day,at:now(),n:(fi?.day===day?fi.n:0)+1,text}};
      if(!waitIdx&&(fi?.day===day||!st.indexAt[day]||Date.parse(st.indexAt[day])<Date.parse(t)-st.cfg.indexEvery*min)){
        // 0レースの日は無いので、読めなかったとみなして、間をあけて取り直す（6.23.0。前は次の一覧まで3時間待っていた）
        try{const {n,cut,off}=await index(day);if(cut||(!n&&!off))bad(cut?cut+'つの開催のページ':'開催の一覧');else st.indexFail=null;note('一覧',day+'：'+(off?'一覧に今日のレースがありません（中止か、順延でまだ載っていない）。30分おきに見直します':n+'レース'))}
        catch(e){if(e.stop)throw e;bad('開催の一覧');note('失敗','開催の一覧：'+e.message)}}
      // 貼り付けで予想したレース（一覧にあるもの）も、結果と予想し直しの対象にする（番号は一覧から）
      let n=0,down=0;const asaL=[];
      for(const j of jobs()){
        if(n>=st.cfg.perTick||down>=2)break; // 続けて2件つながらなければ、電波かサイトの不調。残りは次の見回り（30秒後）で
        const r=j.x;if(r.off&&(j.kind==='card'||j.kind==='off'||(j.kind==='first'&&r.offSure)))continue; // この見回りの途中で、中止と分かったレース
        try{
          if(j.kind==='card'){await readCardOf(r);n++}
          else if(j.kind==='asa'){if(asaL.length>=ASA.per)break;r.asaN=(r.asaN||0)+1;let card=cards.get(r.id);if(!card){n++;const f0=r.cardFails||0;try{card=await readCardOf(r)}catch(e){r.cardFails=f0;throw e}}hoka?.attach(r.id,card.riders);asaL.push({r,card});continue}
          else if(j.kind==='first'&&getSys().hou&&(g=>!g||g.asa)(getSys().races.get(r.id))){const card=await readCardOf(r);n++;hoka?.attach(r.id,card.riders);await asaRun([{r,card}],true);r.predAt=now()}
          else if(j.kind==='first'||j.kind==='last'){await predictRace(r,j.kind);n+=st.cfg.tan?3:2}
          else if(j.kind==='result'){await resultOf(r);n++}
          else if(j.kind==='off'){st.offSeen.ask=st.offSeen.ask.filter(v=>v!==r.venue);n++;await readCardOf(r)}
          r.fails=0;r.nextTry=null;r.fail=null;down=0;
        }catch(e){if(e.off){n+=2;try{await offAt(r)}catch(z){if(z.stop){note('休止',z.message);break}if(!z.off)note('失敗',r.venue+'の中止の確かめ：'+z.message)}continue}if(e.stop){note('休止',e.message);break}if(j.kind==='off'){note('失敗',r.venue+'の中止の確かめ：'+e.message);continue}note('失敗',r.venue+r.round+'R（'+JOB[j.kind]+'）：'+e.message,r.id);n++;down=e.net&&!e.http?down+1:0;
          // 失敗したら、そのレースは間をあけて取り直す（2・4・8…分、上限30分）。前は30秒ごとに取り直し、1日の上限を使い切ることがあった（6.9.2）
          // 締切直前の決め直しで通信に失敗したときは、1分後に取り直す（6.20.0。前は2・4分あけていて、締切に間に合わないことがあった。締切1分前まで）
          // 予想・出走表がつながらなかったときは、1・2・4・5分おきに取り直す（6.21.1。前は2・4・8・16分で、間があきすぎていた）
          //  決める時刻を3分前などに近づけたときは、残りが少ないので30秒後に取り直す（6.37.0）
          r.fails=(r.fails||0)+1;r.nextTry=new Date(Date.parse(now())+(j.kind==='last'&&e.net?(st.cfg.leadLast<5?.5:1):j.kind!=='result'&&e.net&&!e.http?GAPS[r.fails-1]??GAPS.at(-1):Math.min(30,2**r.fails))*min).toISOString();
          r.fail={at:now(),kind:j.kind,text:e.message,net:!!e.net};
          // 読み取りの失敗（通信ではない）は3回で諦める。通信の失敗は締切まで取り直す
          if(!e.net&&(j.kind==='first'||j.kind==='last')){r.predFails=(r.predFails||0)+1;if(r.predFails>=3){r.predAt=r.predAt||now();r.updAt=r.updAt||now();r.skip='読み取れない'}}
          // 出走表のページが無い（404など）ときだけ、8回であきらめる。つながらないだけなら、つながるまで取り直す（6.21.1。前は、数時間つながらないとその日の予想をあきらめていた）
          if(e.http&&j.kind==='card'){r.cardNet=(r.cardNet||0)+1;if(r.cardNet>=8)r.cardFails=3}
          if(e.http&&j.kind==='result'){r.resultTries=(r.resultTries||0)+1}}
      }
      if(asaL.length)await asaRun(asaL);
      await naosu(day);
      // 予想・結果の用が無かった見回りでだけ、並び・着順の抜けを補う（今日の上限の8割までに抑え、予想と結果のぶんを残す）
      if(!n&&st.count.n<st.cfg.dailyMax*.8)await fillSome();
      if(!n)await other(day);
    }catch(e){note(e.stop?'休止':'失敗',e.message)}
    finally{busy=false;persist()}
    return status();
  }
  // 今困っていること（6.21.1）：取り直せたものは出さない。つながらないだけなら自分で取り直すので、続けて失敗したときと、最後の決め直しのときだけ、いつ取り直すかと一緒に知らせる。
  //  前は、取り直せたあとも1時間「自動取得の失敗」と出ていた
  function trouble(){
    const sys=getSys(),t=Date.parse(now()),out=[],put=(key,text)=>out.push({key,text}),again=x=>'。'+(x&&Date.parse(x)>t?hm(x)+'に':'まもなく')+'、自動で取り直します。';
    for(const x of Object.values(st.races)){
      const f=x.fail;if(!f||f.kind==='result'||f.kind==='asa'||x.off)continue;
      const close=x.close?Date.parse(x.close):null,race=sys.races.get(x.id),name=x.venue+x.round+'R';
      if(close!=null&&t>=close-min){if(t<close+30*min)put(close,race?(f.kind==='last'?name+' は、最後の決め直しができないまま締切になりました。買い目は、'+hm(race.at)+'のオッズで決めたものです。':null):name+' は、取れないまま締切になりました（予想なし）。');continue}
      if(!f.net){if(t-Date.parse(f.at)<60*min)put(close??t,name+' の'+JOB[f.kind]+'を読み取れません：'+f.text);continue}
      if(x.cardFails>=3){if(t-Date.parse(f.at)<60*min)put(close??t,name+' は、'+f.text+'。このレースは予想しません。');continue}
      if(x.fails>=2||f.kind==='last')put(close??t,name+' の'+JOB[f.kind]+'がまだ取れていません（'+f.text+'）'+again(x.nextTry));
    }
    if(st.noList===jstDay(now()))put(0,'今日のレースが、まだ一覧に載っていません（中止の当日や翌日にあります）。30分おきに見直します');
    const fi=st.indexFail;if(fi?.day===jstDay(now())&&fi.n>=2)put(0,'今日の'+(fi.text||'開催の一覧')+'がまだ取れていません'+again(new Date(Date.parse(fi.at)+Math.min(60,2**fi.n)*min).toISOString()));
    for(const e of st.errors){if(!e.top||t-Date.parse(e.at)>=60*min)continue;if(e.id&&st.races[e.id]?.off)continue;const r=e.id&&sys.races.get(e.id);if(r&&/オッズを読み取れません/.test(e.text)&&r.at>e.at)continue;put(t,e.text)}
    return out.filter(x=>x.text).sort((a,b)=>a.key-b.key).map(x=>x.text).slice(0,3);
  }
  function off(day,today){
    const O=today.filter(x=>x.off),v={};for(const x of O)v[x.venue]=(v[x.venue]||0)+1;
    if(!O.length)return null;
    return {all:O.length===today.length,n:O.length,venues:Object.entries(v).map(([name,n])=>({name,n,whole:n===today.filter(x=>x.venue===name).length})),races:O.filter(x=>getSys().races.get(x.id)?.frozen).map(x=>x.id)};
  }
  function status(){
    const sys=getSys(),list=Object.values(st.races),day=jstDay(now()),today=list.filter(x=>x.date===day);
    const next=jobs()[0]||null,t=Date.parse(now()),C=x=>Date.parse(x.close),yet=today.filter(x=>x.close&&C(x)>t&&!x.predAt&&!x.off).sort((a,b)=>C(a)-C(b)),upcoming=yet.length?C(yet[0])-st.cfg.leadFirst*min:null;
    // まだ買うか決まっていない、今日のこれからのレース（6.64.1）：最初の予想がまだ・締切前の最後の決め直しがまだ（ここで「荒れ」に変わって、買うことがある）・締切の時刻がまだ分からない
    const mada=today.filter(x=>!x.updAt&&!x.off&&!(x.cardFails>=3)&&(!x.close||t<C(x)-min)),kimeta=x=>x.predAt||sys.races.has(x.id)&&!sys.races.get(x.id).asa,when=x=>Math.max(t,C(x)-(kimeta(x)?st.cfg.leadLast:st.cfg.leadFirst)*min),saki=mada.filter(x=>x.close).sort((a,b)=>when(a)-when(b)||C(a)-C(b))[0];
    return {cfg:st.cfg,last:st.last,pausedUntil:st.pausedUntil,rest:st.rest||null,count:st.count,site:K.SITE,
      today:{races:today.length,withClose:today.filter(x=>x.close).length,predicted:today.filter(x=>sys.races.get(x.id)?.frozen).length,results:list.filter(x=>sys.races.get(x.id)?.result&&x.resultAt).length,skipped:today.filter(x=>x.skip).length},
      next:next?{kind:next.kind,at:new Date(Math.max(next.due,Date.parse(now()))).toISOString(),race:next.x.venue+next.x.round+'R'}:upcoming?{kind:'first',at:new Date(upcoming).toISOString()}:null,
      // 次に予想するレース（6.16.0。予想タブのいちばん上に「次の予想は◯時◯分」と出す）
      //  6.64.1：前は、最初の予想だけを数えていて、最後の決め直しや、時刻の分からないレースが残っていても「終わりました」と出ていた
      nextFirst:mada.length?{at:saki?new Date(when(saki)).toISOString():null,race:saki?saki.venue+saki.round+'R':null,left:mada.length}:null,
      // 中止（6.26.1）：today＝今日の中止の数、all＝今日の開催が全部中止、races＝予想した後に中止になったレース
      off:off(day,today),
      fill:{left:fills().length,failed:Object.values(st.fill||{}).filter(f=>f.n>=FILL.tries).length},
      // 決め直しが済んで、もう買い目が変わらないレース（6.37.0。前は「締切の何分前の予想か」だけで決まったとみなしていて、決める時刻を変えた直後にずれた）
      done:list.filter(x=>x.updAt&&!x.skip&&sys.races.has(x.id)&&!sys.races.get(x.id).result).map(x=>x.id),
      // 欠車や読み取りの失敗で、決め直せなかったレース（6.38.0）。前のオッズの買い目を「いま買えます」と出さない
      undone:list.filter(x=>x.updAt&&x.skip&&sys.races.has(x.id)&&!sys.races.get(x.id).result).map(x=>x.id),
      hoka:hoka?{...hoka.status(),on:st.cfg.hoka!==false}:null,events:st.events.slice(0,12),errors:st.errors.filter(e=>Date.parse(now())-Date.parse(e.at)<2*864e5).slice(0,5),cross:st.cross||null,busy,trouble:st.cfg.enabled?trouble():[]};
  }
  // ドライブの控えに入れる見本（読み取れなかったページ。次の版で直すため）
  function diag(){
    const out={status:status(),samples:[]};
    // 控えに入れるのは、2日以内の「読めなかった」見本だけ（6.10.5。出走表・オッズ・結果は実物で読めることを確かめたので、読めた見本は入れない。控えが毎回約40万字大きくなっていた）
    try{const lim=Math.max(Date.parse(now())-2*864e5,st.parserAt?Date.parse(st.parserAt):0);
      for(const f of fs.readdirSync(SAMPLES).filter(f=>/^ng-[a-z]+\.html$/.test(f))){const p=path.join(SAMPLES,f);if(fs.statSync(p).mtimeMs<lim)continue;out.samples.push({name:f,html:fs.readFileSync(p,'utf8').slice(0,100000)})}}catch{}
    return out;
  }
  // いま手を止めてよいか（6.26.0。自動の更新で起動し直す前に見る）：取得の途中でなく、sec 秒以内に始める決め直しも無いとき
  function quiet(sec=120,inside=false){
    if(busy&&!inside)return false;const t=Date.parse(now()),sys=getSys();
    for(const x of Object.values(st.races)){if(!st.cfg.enabled||!x.close||x.updAt||x.off||!sys.races.has(x.id)||sys.races.get(x.id).result)continue;const c=Date.parse(x.close);if(c-min>t&&c-st.cfg.leadLast*min-t<sec*1e3)return false}
    return true;
  }
  function set(patch){
    for(const [k,v] of Object.entries(patch||{})){if(!(k in FETCH_DEFAULTS)||typeof v!==typeof FETCH_DEFAULTS[k])continue;
      if(typeof v==='number'){if(!Number.isFinite(v))continue;const [lo,hi]=BOUNDS[k];st.cfg[k]=Math.min(hi,Math.max(lo,Math.round(v)))}else st.cfg[k]=v}
    if(st.cfg.leadLast>=st.cfg.leadFirst)st.cfg.leadLast=Math.max(2,st.cfg.leadFirst-1);
    if(patch?.enabled===false)st.pausedUntil=null;
    persist();note('設定','自動取得を'+(st.cfg.enabled?'入':'切')+'にしました');return status();
  }
  function start(every=30000){stop();timer=setInterval(()=>tick().catch(e=>log('自動取得：',e.message)),every);timer.unref?.();setTimeout(()=>tick().catch(()=>{}),5000)}
  function stop(){if(timer)clearInterval(timer);timer=null}
  return {tick,status,quiet,set,start,stop,diag,trouble,asaOf:id=>oki.get(id),cfg:()=>st.cfg,_state:()=>st,_jobs:jobs,_fills:fills,_sample:sample};
}
// スマホの通知（ターマックスの「Termux:API」が入っているときだけ。無ければ何もしない）
export function defaultNotify(title,content){
  try{const p=spawn('termux-notification',['--title',title,'--content',content,'--id','keirin-'+[...title.split('：').at(-1)].map(c=>c.codePointAt(0).toString(36)).join('').slice(0,40),'--priority','high'],{stdio:'ignore',detached:true});p.on('error',()=>{});p.unref()}catch{}
}
