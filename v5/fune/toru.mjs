// 競艇の自動取得（6.53.0）。公式サイトのサイトポリシーが、大量のアクセスで運営に支障を与えることを禁じているので、通信をごく少なくする。
//  ・毎日：番組表1回・前の日の成績1回（どちらも、公式が配っているファイル。全国の全レースが入っている）
//  ・候補のレース（穴のうまみの大きい上位3分の1。多くて54）だけ：締切前に直前情報を1〜2回。買ったレース（1日およそ22）だけ：締切後に結果を1〜4回
//    （6.64.0。6.63.0までは36レースを選んで全部買い、どれも結果まで見ていた。1日の通信の回数は、ほとんど変わらない）
//  ・はじめの1回だけ：過去45日分のファイル（90個）で学び始める。もう一度は取らない
//  ・月に1回：選手の「期別成績」の新しいものが出たかを見て、出ていれば1つだけ取る（6.61.0、kibetsu.mjs）
//  ・はじめの1回だけ（6.65.0、st.nen。利用者の指示「予想に利用できる情報は、全て利用」12/29）：公式が配っている過去のファイルを、新しい日から順に、365日前まで取る。1日300回までの中で、その日のレースに要る分を残した余りだけを使う（5日ほどかかる）。設定から止められる
//  ・候補のレースだけ、直前情報といっしょに：オリジナル展示（一周・まわり足・直線のタイム。公式の映像サービスが配っている小さな表）を1〜2回（6.65.0）
//  ・1回ごとに5秒以上あけ、1日300回まで。断られたら3時間休む。機械で読んではいけない場所（robots.txt）には行かない
import fs from 'node:fs';
import path from 'node:path';
import {writeAtomic} from '../store.mjs';
import {textOf} from './lzh.mjs';
import {SITE,fileURL,pageURL,parseB,parseK,resultK,parseInfo,parseResult,parseOriten,oritenURL,NO_CAST,tyokuOf,allowed} from './yomi.mjs';
import {closeISO,idOf} from './hontai.mjs';
import {FAN_PAGE,fanLinks,parseFan,createFan} from './kibetsu.mjs';
import {tsukaikitta} from '../core/shirase.mjs';
import {kauText,SHIRASERU} from '../core/houshiki.mjs';
const FANV=2; // 期別成績の取り方の版。変わったら、前の失敗の待ち時間を待たずに、もう一度だけ見に行く
export const REV=1;
export const CFG={gap:5000,dailyMax:300,last:5,after:12,resultTries:4,perTick:5,days:45,share:1/3,cap:54,miru:54,min:8,nen:365,keep:130,nokosu:180,castMs:8000};
const min=60e3,UA='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 keirin-yoso-personal';
const jst=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString(),dayOf=iso=>jst(iso).slice(0,10),hmOf=iso=>jst(iso).slice(11,16);
export const back=(day,n)=>new Date(Date.parse(day)-n*864e5).toISOString().slice(0,10);
const HOSTS=/^https?:\/\/(www1\.mbrace\.or\.jp|www\.boatrace\.jp|race\.boatcast\.jp)\//,CASTHOST='race.boatcast.jp',CERT=/CERT|SIGNATURE|SELF_SIGNED|ERR_TLS|ERR_SSL|EPROTO/;
// rec：{ready():学び始めが済んだか, cards(day,B):今日の全レースに見込みを付けて返す, yosou, kekka, seiseki(K)}
export function createToru({dir,kako,rec,settings=()=>({}),now=()=>new Date().toISOString(),fetchImpl=globalThis.fetch,log=()=>{},sleep=ms=>new Promise(r=>setTimeout(r,ms)),notify=()=>{},days=CFG.days,nen=CFG.nen,jidou=false,erabu=(L,n)=>[...L].sort((a,b)=>b.are-a.are).slice(0,n),asa=()=>true}){
  const FILE=path.join(dir,'toru.json'),SAMPLES=path.join(dir,'mihon'),fan=createFan(dir),later=h=>new Date(Date.parse(now())+h*3600e3).toISOString();
  const fresh=()=>({rev:REV,on:false,day:null,races:{},count:{day:null,n:0},errors:[],rest:null,row:0,robots:{},need:null,nen:null,ng:{},b:null,bn:0,bNext:null,kNext:null,plain:false,picked:null,netN:0,netRest:null});
  let st=(()=>{try{return {...fresh(),...JSON.parse(fs.readFileSync(FILE,'utf8'))}}catch{return fresh()}})(),busy=false,last=0,timer=null,card=null;
  if(st.rev!==REV)st={...st,rev:REV,rest:null,row:0,errors:[],ng:{},bn:0,bNext:null,kNext:null};
  // 7.0.0に替わった日：前の買い方で今日のレースを選んであっても、これから締め切るレースを全部、区分と方式の判別でやり直す
  if(!st.hou&&rec.hou?.()){st.hou=true;st.picked=null}
  const persist=()=>{try{writeAtomic(FILE,JSON.stringify(st))}catch(e){log('競艇：',e.message)}};
  const note=(text,key=null)=>{st.errors=[{at:now(),text,key},...st.errors.filter(e=>!key||e.key!==key)].slice(0,12);log('競艇：'+text)},clear=key=>{st.errors=st.errors.filter(e=>e.key!==key)};
  // 見本：読めなかった物を、種類ごとにいちばん新しい1つ残す（次の版で直すため）。直前情報は、読めた物も1つだけ残す（風向きなど、まだ使っていない材料を、次の版で使えるようにするため。6.57.0）
  function sample(kind,text,bad){const name='ng-'+kind+'.json';try{fs.mkdirSync(SAMPLES,{recursive:true,mode:0o700});fs.writeFileSync(path.join(SAMPLES,name),JSON.stringify({at:now(),bad,text:String(text).slice(0,120e3)}),{mode:0o600})}catch{}}
  function good(kind,text){const f=path.join(SAMPLES,'ok-'+kind+'.json');try{if(fs.existsSync(f))return;fs.mkdirSync(SAMPLES,{recursive:true,mode:0o700});fs.writeFileSync(f,JSON.stringify({at:now(),text:String(text).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g,'').slice(0,120e3)}),{mode:0o600})}catch{}}
  const samples=()=>{try{const lim=Date.parse(now())-3*864e5;return fs.readdirSync(SAMPLES).filter(f=>/^(ng|ok)-[a-zA-Z]+\.json$/.test(f)&&(f.startsWith('ok-')||fs.statSync(path.join(SAMPLES,f)).mtimeMs>lim)).map(f=>({name:f,text:fs.readFileSync(path.join(SAMPLES,f),'utf8')}))}catch{return []}};
  async function get(url,type){
    const day=dayOf(now());if(st.count.day!==day)st.count={day,n:0};
    if(st.count.n>=CFG.dailyMax)throw Object.assign(Error(tsukaikitta(CFG.dailyMax)),{stop:true});
    const wait=last+CFG.gap-Date.now();if(wait>0)await sleep(wait);last=Date.now();st.count.n++;
    const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),new URL(url).host===CASTHOST?CFG.castMs:30e3); // 締切の前なので、映像サービスの返事は8秒までしか待たない
    try{const res=await fetchImpl(url,{redirect:'follow',signal:ctl.signal,headers:{'User-Agent':UA,'Accept-Language':'ja'}});
      if(res.url&&!HOSTS.test(res.url))throw Error('別のサイトへ移されました');
      // 映像サービスのほうは、まだ置かれていない物にも403を返す（404ではなく）。断られたとは数えない
      if(res.status===403&&new URL(url).host===CASTHOST)throw Object.assign(Error('まだ置かれていません'),{http:403});
      if(res.status===429||res.status===403)throw Object.assign(Error('サイトに断られました（'+res.status+'）'),{stop:true,refused:true});
      if(!res.ok)throw Object.assign(Error('サイトの返事が '+res.status+' でした'),{http:res.status});
      if(type==='file'){const b=new Uint8Array(await res.arrayBuffer());if(b.length>4e6)throw Error('ファイルが大きすぎます');return b}
      const text=await res.text();if(text.length>3e6)throw Error('ページが大きすぎます');return text}
    // net：電波が無い・サイトにつながらない（サイトの返事ではない）
    catch(e){if(e.name==='AbortError')throw Object.assign(Error('時間切れ'),{net:true});if(e.cause||/fetch failed|network/i.test(e.message))throw Object.assign(Error('つながりませんでした'),{net:true,cause:e.cause});throw e}finally{clearTimeout(t)}
  }
  // 配っているファイル。古いサーバーで、暗号の証明書を確かめられないときだけ、暗号なしの同じ住所から取る（中身は、書庫の検査の数で確かめる）
  async function file(kind,day){
    const url=fileURL(kind,day);await may(url);let b;
    try{b=await get(st.plain?url.replace('https:','http:'):url,'file')}catch(e){if(st.plain||!CERT.test(String(e.cause?.code||'')+e.message))throw e;st.plain=true;b=await get(url.replace('https:','http:'),'file')}
    let text;try{text=textOf(b)}catch(e){sample(kind,Buffer.from(b.subarray(0,3000)).toString('latin1'),e.message);throw e}
    try{(kind==='B'?parseB:parseK)(text,day)}catch(e){sample(kind,text,e.message);throw e}
    kako.put(kind,day,text);return text;
  }
  // 機械で読んでよい場所かを、1日1回確かめる（robots.txt）
  async function may(url){
    const u=new URL(url),day=dayOf(now());let R=st.robots[u.host];
    if(R?.day!==day){let text='';try{text=await get((st.plain&&u.host.startsWith('www1.')?'http:':'https:')+'//'+u.host+'/robots.txt')}catch(e){if(e.stop)throw e;if(CERT.test(String(e.cause?.code||'')+e.message)&&u.host.startsWith('www1.')){st.plain=true;try{text=await get('http://'+u.host+'/robots.txt')}catch(x){if(!x.http)throw x}}else if(!e.http)throw e}
      if(/^\s*</.test(text))text='';R=st.robots[u.host]={day,text:text.slice(0,20e3)}}
    if(!allowed(R.text,u.pathname+u.search))throw Object.assign(Error('サイトの決まり（robots.txt）で、機械で読まないように書いてある所なので、行きません'),{ban:true});
  }
  const machi=new Map(); // 直前情報は読めて、オリジナル展示だけを待っているレース
  const list=()=>Object.values(st.races),lastMin=()=>{const n=+settings().leadLast;return n>=2&&n<=10?n:CFG.last};
  // オリジナル展示（6.65.0）。答え：表（読めた）・undefined（まだ出ていない）・null（この場には無い・きょうは見に行かない）。ここでつまずいても、予想は止めない
  async function oriten(x){
    const C=st.cast||(st.cast={ng:{}});if(NO_CAST.has(x.code)||C.off===x.date||(C.ng[x.code]||0)>=6)return null;
    try{const url=oritenURL(x.code,x.date,x.no);await may(url);let text;try{const b=await get(url,'file');text=new TextDecoder('utf-8').decode(b);if(text.includes('\uFFFD'))text=new TextDecoder('shift_jis').decode(b)}catch(e){if(e.http===403||e.http===404)return undefined;throw e} // 文字の形は、どちらでも読めるようにしておく
      let o;try{o=parseOriten(text)}catch(e){sample('oriten',text,e.message);C.ng[x.code]=(C.ng[x.code]||0)+1;return null}
      if(!o)return undefined;good('oriten',text);C.ng[x.code]=0;C.miss=0;C.n=(C.day===x.date?C.n:0)+1;C.day=x.date;return o}
    // 断られた・決まりで行けない・4回続けてつながらない：きょうは、もう見に行かない（直前情報のほうは続ける）
    catch(e){if(e.net)C.miss=(C.miss||0)+1;if(e.refused||e.ban||C.miss>=4){C.off=x.date;C.miss=0;note('オリジナル展示：'+e.message+'。きょうは見に行きません','oriten')}return null}
  }
  // ── 学び始め：足りない日のファイル（新しい日から）
  const wantDays=()=>st.need||(st.need=Array.from({length:days},(_,i)=>back(dayOf(now()),i+1)));
  const lack=()=>{const only=rec.ready();return wantDays().flatMap(d=>(only?['K']:['K','B']).filter(k=>!kako.has(k,d)&&(st.ng[k+d]||0)<2).map(k=>[k,d]))};
  // ── 1年分に増やす（6.65.0）：学び始めが済んだら、自分で始める（jidou。設定から止められる）。st.nen＝{at,day：始めた日, ng：読めなかった数, fanN, off：止めた, done：そろった日時}
  //  始めた日から365日前まで。新しい日から順に取るので、途中でも、手元にある日はいつも続いている
  const nenOn=()=>!!st.nen&&!st.nen.done,nenDays=()=>st.nen?Array.from({length:nen},(_,i)=>back(st.nen.day,i+1)):[];
  const nenLack=()=>{if(!nenOn())return [];const H={K:new Set(kako.list('K')),B:new Set(kako.list('B'))};return nenDays().flatMap(d=>['K','B'].filter(k=>!H[k].has(d)&&(st.nen.ng[k+d]||0)<2).map(k=>[k,d]))};
  // 期別成績は、そのレースの日より前に終わった期間のものしか使えない（先の成績を見てしまうため）。いちばん古い日に使えるものが手元に無ければ、1つ前の期間のものも取る
  const fanLack=()=>nenOn()&&fan.list.length>0&&!fan.at(nenDays().at(-1))&&(st.nen.fanN||0)<4;
  // きょうのレースのために残しておく回数：番組表が来る前は180回（1日に使う分。オリジナル展示を入れて、およそ160回）、来た後は、まだ見に行くレースと、結果を待つレースの分
  function nokosu(day,h){if(st.picked!==day)return h<'21:00'?CFG.nokosu:10;let n=10;for(const x of list()){if(x.done||x.date!==day||x.asa)continue;if(!x.last)n+=2.4;n+=x.kouho?.6:2.5}return Math.ceil(n)}
  // ── 今日の番組表 → 全レースに見込みを付けて、買うレースを選び、予想する
  function loadCard(day){if(card?.day===day)return card;if(!kako.has('B',day))return null;try{return card=parseB(kako.get('B',day),day)}catch{return null}}
  async function pickToday(day){
    const C=loadCard(day);if(!C||st.picked===day)return;const L=await rec.cards(day,C),t=Date.parse(now()),top=erabu(L,Math.min(CFG.cap,Math.ceil(L.length*CFG.share))),sure=new Set(top.filter((_,i)=>asa(i)).map(x=>x.id));let n=0,k=0;
    for(const x of top.sort((a,b)=>a.close.localeCompare(b.close))){if(Date.parse(x.close)-t<CFG.min*min)continue;
      // 朝に決めない候補（6.64.0）：記録には残さず、締切前に見きわめる
      if(!sure.has(x.id)){st.races[x.id]={id:x.id,code:x.code,venue:x.venue,no:x.race.no,date:day,close:x.close,kouho:true,t:x.t||[]};k++;continue}
      const out=await rec.yosou({day,venue:x.venue,race:x.race});if(out?.state!=='予想'&&out?.state!=='更新')continue;
      st.races[x.id]={id:x.id,code:x.code,venue:x.venue,no:x.race.no,date:day,close:x.close,first:now()};n++}
    st.picked=day;st.all={day,n:L.length,venues:C.places.map(p=>p.venue)};log('競艇：全国'+L.length+'レースから、買う'+n+'レースを選んで、予想しました'+(k?'。ほかに、締切前に見きわめる候補が'+k+'レース':''));
  }
  // 7.0.0（利用者の決まり「見送りは無くなります」）：全部のレースを朝に判別して、記録する。締切前に見直すのは、点数の高い順に miru レースまで（1日300回の中で、直前情報を見に行ける数）
  //  本物の60日・6,203レースで、朝のままでも当たりは同じ66％、100円の戻りは93.2円。見直すと94.5円。差は点数の高いレースで大きい（97.1→99.5円）ので、そこを見直す
  async function pickAll(day){
    const C=loadCard(day);if(!C||st.picked===day)return;const L=await rec.asa(day,C),t=Date.parse(now()),miru=new Set([...L].sort((a,b)=>b.s-a.s).filter(x=>Date.parse(x.close)-t>=CFG.min*min).slice(0,CFG.miru).map(x=>x.id));let n=0;
    for(const x of [...L].sort((a,b)=>a.close.localeCompare(b.close))){if(Date.parse(x.close)<=t)continue;st.races[x.id]={id:x.id,code:x.code,venue:x.venue,no:x.race.no,date:day,close:x.close,first:now(),...(miru.has(x.id)?{}:{asa:true})};n++}
    st.picked=day;st.all={day,n:C.places.reduce((a,p)=>a+p.races.length,0),venues:C.places.map(p=>p.venue)};log('競艇：全国'+st.all.n+'レースのうち、これから締め切る'+n+'レースを、区分と方式を判別して予想しました（締切前に見直すのは'+miru.size+'レース）');
  }
  const raceOf=x=>loadCard(x.date)?.places.find(p=>p.code===x.code)?.races.find(r=>r.no===x.no);
  async function finalize(x){
    let info=machi.get(x.id)||null,html='';const race=raceOf(x);if(!race){x.last=now();x.lastNg=true;return}
    if(!info){const url=pageURL('beforeinfo',x.code,x.date,x.no);await may(url);html=await get(url);try{info=parseInfo(html)}catch(e){sample('info',html,e.message);throw e}}
    if(html&&info.ready&&info.wind!=null)good('info',html);
    // オリジナル展示：まだ出ていなければ、1分後にもう一度だけ見る（直前情報は、取り直さない）
    if(info.ready){const again=machi.delete(x.id),o=await oriten(x);if(o)Object.assign(info,o);
      else if(o===undefined){if(!again&&Date.parse(x.close)-Date.parse(now())>3.6*min){machi.set(x.id,info);x.next=new Date(Date.parse(now())+min).toISOString();return}st.cast.ng[x.code]=(st.cast.ng[x.code]||0)+1}}
    // 見に行ったレースの直前の様子を、ためておく（6.64.0。買わなかったレースの分も、学ぶ材料になる）
    if(info.ready)try{kako.tameru?.(x.date,x.venue+'|'+x.no,tyokuOf(info))}catch(e){log('競艇：直前情報をためられません：',e.message)}
    if(!info.ready){x.wait=(x.wait||0)+1;if(x.wait<2&&Date.parse(x.close)-Date.parse(now())>2.5*min){x.next=new Date(Date.parse(now())+min).toISOString();return}
      // 見本を残す（6.62.0）：12/29の唐津は2レースとも、締切まで展示タイムが読めなかった。本当に出ていないのか、ページの作りがちがうのかを、次の版で見分けるため
      sample('mada',html,'締切の前に、展示タイムが読めませんでした（'+x.venue+x.no+'R）');info=null;x.noEx=true}
    if(Date.parse(now())>=Date.parse(x.close)){x.last=now();x.lastNg=true;return}
    const out=await rec.yosou({day:x.date,venue:x.venue,race,info,...(x.kouho?{kouho:true}:{})}),v=out?.race,T=v?.tickets||[];x.last=now();x.next=null;if(x.kouho){if(!T.length){x.done=true;return}x.kouho=false;x.first=now()}
    if(T.length&&!v.result&&!x.told&&!(v.hou&&v.stars<SHIRASERU)){notify('いま買えます：競艇 '+x.venue+x.no+'R','締切'+hmOf(x.close)+'・'+T.length+'点'+100*T.length+'円　'+kauText(v));x.told=true}
  }
  async function result(x){
    x.rtries=(x.rtries||0)+1;const url=pageURL('raceresult',x.code,x.date,x.no);await may(url);const html=await get(url),R=parseResult(html);
    const out=R.state==='待ち'?{state:'待ち'}:await rec.kekka(x.id,R);
    if(out?.state==='待ち'){if(x.rtries>=CFG.resultTries){sample('result',html,'結果が見つからない');x.late=true}else x.next=new Date(Date.parse(now())+[6,10,20][x.rtries-1]*min).toISOString();return}
    x.done=true;clear('result');
  }
  // 選手の期別成績：配っているページに書いてある、いちばん新しい1つ。もう持っていれば、取らない
  //  6.62.0：いちばん新しいものは、書いてあっても、まだ置かれていないことがある（12/29に、スマホで「404」だった）。そのときは、1つずつ前のものを見る（新しい方から3つまで）。どこで読めなかったかも残す
  async function seeFan(){
    const at=(e,of)=>{e.message=of+'：'+e.message;return e};let html;await may(FAN_PAGE);try{html=await get(FAN_PAGE)}catch(e){throw at(e,'配っているページ')}
    const L=fanLinks(html).slice(0,3);if(!L.length){sample('fan',html,'一覧に、期別成績のファイルが見つかりません');throw Error('配っているファイルの一覧が読めません')}
    let none=0;for(const x of L){
      if(!fan.has(x.id)){await may(x.url);let b,text='';try{b=await get(x.url,'file')}catch(e){if(e.http===404&&++none<L.length)continue;if(!e.net)sample('fan',L.map(y=>y.url).join('\n'),e.message);throw at(e,'fan'+x.id+'のファイル')}
        try{text=textOf(b);const R=parseFan(text);fan.put({id:x.id,at:now(),...R});log('競艇：選手の期別成績を受け取りました（'+R.n+'人、'+R.from+'〜'+R.to+'）')}catch(e){sample('fan',(text||Buffer.from(b.subarray(0,3000)).toString('latin1')).slice(0,20e3),e.message);throw e}}
      st.fan={v:FANV,next:later((none?7:30)*24),n:0,id:x.id};return}
  }
  // 1つ前の期間の期別成績（1年分に増やすとき）
  async function seeFanOld(){
    st.nen.fanN=(st.nen.fanN||0)+1;await may(FAN_PAGE);const L=fanLinks(await get(FAN_PAGE)).filter(x=>x.id<fan.list.at(-1).id);if(!L.length){st.nen.fanN=9;return}
    const x=L[0];await may(x.url);const R=parseFan(textOf(await get(x.url,'file')));fan.put({id:x.id,at:now(),...R});log('競艇：前の期間の期別成績を受け取りました（'+R.from+'〜'+R.to+'）');
  }
  function jobs(){
    const t=Date.parse(now()),day=dayOf(now()),h=hmOf(now()),out=[],ato=[],ok=x=>!x.next||Date.parse(x.next)<=t,ready=rec.ready();
    if(ready){
      // 前の日までの成績（手帳と、結果がまだのレースのため）。古い日から順に
      if(h>='05:30'&&(!st.kNext||Date.parse(st.kNext)<=t)){const from=rec.lastDay();for(let d=from?back(from,-1):back(day,1),i=0;d<day&&i<days;d=back(d,-1),i++)if((st.ng['K'+d]||0)<6){out.push({kind:'K',day:d,due:0});break}}
      if(h>='07:00'&&h<'21:00'&&!kako.has('B',day)&&st.bn<6&&(!st.bNext||Date.parse(st.bNext)<=t))out.push({kind:'B',day,due:1});
      for(const x of list()){if(x.done)continue;const c=Date.parse(x.close);if(x.kouho&&(x.last||t>=c-min)){x.done=true;continue}
        if(t<c-min){if(!x.last&&!x.asa&&t>=c-lastMin()*min&&ok(x)&&!st.ban)out.push({kind:'last',due:c,x})}
        else if(t>=c+CFG.after*min&&!x.late&&ok(x)&&!st.ban&&(x.date===day||x.resultRecover&&x.date===back(day,1)))(x.asa||x.resultRecover?ato:out).push({kind:'result',due:c,x})}
    }
    // 確定結果の取得を過去資料より優先する。朝の記録・再照合が1年分の収集終了まで待たされないようにする。
    // 通信の上限と締切前の予約は従来どおり。
    if(ready&&!out.length&&ato.length&&quiet(60,true)&&CFG.dailyMax-(st.count.day===day?st.count.n:0)-nokosu(day,h)>CFG.perTick)out.push(...ato.sort((a,b)=>a.due-b.due).slice(0,2));
    if(ready&&!out.length&&h>='05:30'&&(!st.fan?.next||st.fan.v!==FANV||Date.parse(st.fan.next)<=t))out.push({kind:'fan',day,due:9});
    // 1年分に増やす：ほかの用事が無く、3分以内に決めるレースも無いときに、余りの回数だけで
    if(nenOn()&&ready&&rec.lastDay()&&!out.length&&quiet(180,true)&&(!st.nen.next||Date.parse(st.nen.next)<=t)){const room=CFG.dailyMax-(st.count.day===day?st.count.n:0)-nokosu(day,h);
      if(room>=3&&fanLack())out.push({kind:'nenfan',day,due:0});else if(room>0)for(const [k,d] of nenLack().slice(0,Math.min(CFG.perTick,room)))out.push({kind:'nen',k,day:d,due:0})}
    const RANK={last:0,K:1,B:2,result:3,study:5,fan:6,nenfan:7,nen:8};
    // 学び始めのファイルは、今日のレースの分の回数を残して取る
    if(!ready||!rec.lastDay())for(const [k,d] of lack().slice(0,CFG.perTick))out.push({kind:'study',k,day:d,due:0});
    return out.sort((a,b)=>RANK[a.kind]-RANK[b.kind]||a.due-b.due);
  }
  const NAME={K:'成績',B:'番組表',last:'直前情報',result:'結果',study:'過去の成績',fan:'選手の期別成績',nen:'1年分の成績',nenfan:'前の期間の期別成績'};
  async function tick(){
    if(!st.on||busy||(st.rest&&Date.parse(st.rest)>Date.parse(now()))||(st.netRest&&Date.parse(st.netRest)>Date.parse(now())))return;busy=true;
    try{
      await rec.recoverCached?.();
      const day=dayOf(now());if(st.day!==day){st.day=day;st.bn=0;st.bNext=null;st.kNext=null;st.ban=false;card=null;machi.clear();if(st.cast)st.cast={...st.cast,ng:{}};kako.clean(day,st.nen?CFG.nen+35:CFG.keep);for(const [id,x] of Object.entries(st.races))if(x.date<back(day,2))delete st.races[id];for(const k of Object.keys(st.ng))if(k.slice(1)<back(day,days+5))delete st.ng[k]}
      const waiting=new Set(rec.pending?.()||[]);for(const x of list())if(waiting.has(x.id)&&(x.done||x.late)&&x.date>=back(day,1)&&x.recheckDay!==day&&!x.kouho){x.recheckDay=day;x.done=false;x.late=false;x.next=null;x.rtries=0;x.resultRecover=true}
      let n=0;for(const j of jobs()){if(n++>=CFG.perTick)break;const x=j.x;
        try{
          if(j.kind==='study'||j.kind==='nen')await file(j.k,j.day);else if(j.kind==='nenfan')await seeFanOld();
          else if(j.kind==='K'){const text=await file('K',j.day);const left=new Set(await rec.seiseki(parseK(text,j.day))||[]);for(const x of list())if(x.date===j.day){if(left.has(x.id)&&!x.resultRecover){x.done=false;x.late=false;x.rtries=0;x.next=null;x.resultRecover=true}else if(!left.has(x.id))x.done=true}st.kNext=null}
          else if(j.kind==='B'){await file('B',day);st.bNext=null}
          else if(j.kind==='fan')await seeFan();
          else if(j.kind==='last')await finalize(x);else await result(x);
          if(j.kind==='nen'||j.kind==='nenfan')st.nen.row=0;clear(j.kind);clear('net');st.row=0;st.netN=0;st.netRest=null}
        catch(e){if(e.stop)throw e;
          // 期別成績だけの不調では、ほかの用事を止めない（1日おいて5回まで。そのあとは月に1回）
          if(j.kind==='fan'&&!e.net){const n=(st.fan?.n||0)+1;st.fan={...st.fan,v:FANV,n,next:later(e.ban||n>=5?30*24:24)};note(NAME.fan+'：'+e.message,'fan');continue}
          if(e.ban){if(j.kind==='last'||j.kind==='result')st.ban=true;else st.rest=new Date(Date.parse(now())+12*60*min).toISOString();note(e.message,'ban');break}
          // 電波が切れているだけのとき：読めなかったとは数えず、1・2・4・8分と間をのばして待つ
          if(e.net){st.netRest=new Date(Date.parse(now())+Math.min(8,2**st.netN++)*min).toISOString();note('サイトにつながりません。'+hmOf(st.netRest)+'に、もう一度試します','net');if(j.kind==='last'&&Date.parse(x.close)-Date.parse(now())<2.5*min){x.last=now();x.lastNg=true}break}
          const none=e.http===404;
          // 1年分のほうの不調では、今日の予想を止めない：読めない日は2回まで。続けて読めないときは、あすまで休む
          if(j.kind==='nen'||j.kind==='nenfan'){if(j.kind==='nen')st.nen.ng[j.k+j.day]=(st.nen.ng[j.k+j.day]||0)+(none?2:1);if(!none&&(st.nen.row=(st.nen.row||0)+1)>=5){st.nen.row=0;st.nen.next=later(24)}if(!none)note(NAME[j.kind]+'：'+j.day.slice(5).replace('-','/')+'：'+e.message,'nen');continue}
          if(j.kind==='study')st.ng[j.k+j.day]=(st.ng[j.k+j.day]||0)+(none?2:1);
          else if(j.kind==='K'){st.ng['K'+j.day]=(st.ng['K'+j.day]||0)+1;st.kNext=new Date(Date.parse(now())+60*min).toISOString()}
          else if(j.kind==='B'){st.bn++;st.bNext=new Date(Date.parse(now())+Math.min(90,10*2**(st.bn-1))*min).toISOString()}
          else if(j.kind==='last'){x.fails=(x.fails||0)+1;if(x.fails>=2||Date.parse(x.close)-Date.parse(now())<2.5*min){x.last=now();x.lastNg=true}else x.next=new Date(Date.parse(now())+min).toISOString()}
          else x.next=new Date(Date.parse(now())+10*min).toISOString();
          if(!(none&&j.kind==='study'))note((x?x.venue+x.no+'R の':j.day.slice(5).replace('-','/')+' の')+NAME[j.kind]+'：'+e.message,j.kind);
          if(!none&&++st.row>=6){st.row=0;st.rest=new Date(Date.parse(now())+180*min).toISOString();note('続けて読み取れないので、3時間休みます（見本を残しました）','stop');break}}}
      // 1年分がそろった：学び直しは、腕試し（index.mjs の renshu）が、日数が増えたのを見て、自分で始める
      if(nenOn()&&!nenLack().length&&!fanLack()){st.nen.done=now();const n=kako.list('K').length;log('競艇：過去の成績が'+n+'日分そろいました')}
      // 学び始め：ファイルがそろったら計算する
      if((!rec.ready()||!rec.lastDay())&&!lack().length&&!st.rest){if(!await rec.study([...wantDays()].filter(d=>kako.has('K',d)).sort())){st.ng={};st.need=null;throw Object.assign(Error('過去の成績が足りず、学び始められませんでした'),{refused:true})}}
      // 学び始めが済んだら、1年分を集め始める（6.65.0）。設定で止めた人（st.nen.off）には、始めない
      if(jidou&&!st.nen&&rec.ready()&&rec.lastDay())setNen(true);
      if(rec.ready()&&!(hmOf(now())<'08:30'&&rec.lastDay()<back(day,1)&&(st.ng['K'+back(day,1)]||0)<3))await (rec.hou?.()?pickAll:pickToday)(day);
    }catch(e){if(e.refused){st.rest=new Date(Date.parse(now())+180*min).toISOString();note(e.message+'。3時間休みます','stop')}else note(e.message,'stop')}
    finally{busy=false;persist()}
  }
  function status(){const day=dayOf(now()),t=Date.parse(now()),L=list().filter(x=>x.date===day),live=L.filter(x=>Date.parse(x.close)>t&&!x.done),naosu=live.filter(x=>!x.asa),mada=live.filter(x=>x.kouho),yet=mada.sort((a,b)=>a.close.localeCompare(b.close))[0],want=wantDays(),only=rec.ready(),k=only?['K']:['K','B'],got=want.reduce((a,d)=>a+k.filter(q=>kako.has(q,d)||(st.ng[q+d]||0)>=2).length,0),next=naosu.filter(x=>!x.last).sort((a,b)=>a.close.localeCompare(b.close))[0];
    return {on:st.on,site:SITE,leadLast:lastMin(),asa:live.filter(x=>x.asa).map(x=>x.id),unsure:live.filter(x=>x.lastNg&&!x.kouho).map(x=>x.id),sure:live.filter(x=>x.last&&!x.lastNg).map(x=>x.id),noEx:live.filter(x=>x.noEx).map(x=>x.id),known:kako.has('B',day)||st.bn>=6,noB:!kako.has('B',day)&&st.bn>=6,places:st.all?.day===day?st.all.venues:null,all:st.all?.day===day?st.all.n:null,races:L.filter(x=>x.first).length,left:live.length,kouho:mada.length,yet:yet?{n:mada.length,at:new Date(Math.max(t,Date.parse(yet.close)-lastMin()*min)).toISOString(),race:yet.venue+yet.no+'R',close:yet.close}:null,next:next?{at:new Date(Math.max(t,Date.parse(next.close)-lastMin()*min)).toISOString(),race:next.venue+next.no+'R'}:null,
      study:rec.ready()&&rec.lastDay()?null:{got,of:want.length*k.length,days:want.length},count:st.count.day===day?st.count.n:0,max:CFG.dailyMax,fan:fan.newest?{id:fan.newest.id,n:fan.newest.n,bad:fan.newest.bad,to:fan.newest.to}:null,nen:nenView(),cast:st.cast?.day===day?st.cast.n:0,errors:st.errors.filter(e=>t-Date.parse(e.at)<2*864e5),rest:st.rest&&Date.parse(st.rest)>t?st.rest:null,ban:!!st.ban}}
  function quiet(sec=120,self=false){if(!st.on)return true;if(busy&&!self)return false;const t=Date.parse(now());return !list().some(x=>!x.done&&!x.last&&!x.asa&&Date.parse(x.close)-min>t&&Date.parse(x.close)-lastMin()*min-t<sec*1e3)}
  // 締切前に見きわめる候補（6.64.0）。画面に「下見」として、締切の早い順に6つまで見せる（全部並べると長くなるので、残りは数だけ）
  const osusume=(n=6)=>{const t=Date.parse(now());return list().filter(x=>x.kouho&&!x.done&&!x.last&&Date.parse(x.close)-min>t).sort((a,b)=>a.close.localeCompare(b.close)).slice(0,n).map(x=>({id:x.id,venue:x.venue,round:x.no,close:x.close,at:new Date(Date.parse(x.close)-lastMin()*min).toISOString(),t:x.t||[]}))};
  // 1年分に増やす（6.65.0）：入れる・やめる（やめても、取ったファイルは残る）
  function setNen(on){if(on)st.nen=st.nen?{...st.nen,done:st.nen.off?null:st.nen.done,off:false}:{at:now(),day:dayOf(now()),ng:{},done:null};else if(nenOn())st.nen={...st.nen,done:now(),off:true};persist();return nenView()}
  const nenView=()=>{if(!st.nen)return null;const D=nenDays(),of=2*D.length,lack=nenOn()?nenLack().length:0;return {done:st.nen.done||null,off:!!st.nen.off,days:kako.list('K').length,of,got:of-lack}};
  return {tick,status,quiet,samples,osusume,fan,setNen,atsumeru:nenOn,set(on){st.on=!!on;st.rest=null;persist();return status()},start(every=30e3){timer=setInterval(()=>tick().catch(e=>log('競艇：',e.message)),every);timer.unref?.();setTimeout(()=>tick().catch(()=>{}),20e3).unref?.()},stop(){clearInterval(timer)},_st:()=>st,_jobs:jobs,idOf};
}
export {closeISO};
