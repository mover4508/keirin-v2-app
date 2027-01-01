// オートレースの自動取得（6.27.0）。人が画面で見るのと同じくらいの量・速さにとどめる（公式サイトの利用規約が、大量のアクセスを禁じているため）。
// 1レースにつき、レース情報2回・出走表2〜4回・結果2〜4回。オッズは取らない（6.30.0、利用者の指示）。1回ごとに4秒以上あけ、1日の上限は400回。過去のレースをまとめて集めない。
// 段取り：朝に今日の開催とレースの時刻を調べる → 下見（1レースに出走表1回だけ。6.52.0、「今日のおすすめ」のため。残りの回数に余裕があるときだけ） → 締切15分前（試走タイムが出たころ）に予想 → 締切5分前（設定で変えられる）に、欠車などを見て決め直す → 締切8分後に結果（3着までと払戻） → 締切45分後に、全員の着順とタイム（予想の学びに使う。6.29.0）
import fs from 'node:fs';
import path from 'node:path';
import {writeAtomic} from '../store.mjs';
import {HOST,PATHS,PLACES,placeOf,pageURL,parseToday,parseInfo,parseCard,parseResult,failed,empty} from './yomi.mjs';
import {tsukaikitta} from '../core/shirase.mjs';
import {kauText,SHIRASERU} from '../core/houshiki.mjs';
export const REV=3; // 読み方を直した版。変えたら、前の版の休み・失敗の印を消してやり直す
const PREV=2; // 朝の予想の形の番号（7.1.1）
export const CFG={on:true,gap:4000,dailyMax:400,lead:15,pre:25,last:5,after:8,again:3,resultTries:8,perTick:4,fullAfter:45,fullTries:4,need:6};
const min=60e3,UA='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 keirin-yoso-personal';
const jst=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString(),dayOf=iso=>jst(iso).slice(0,10),hmOf=iso=>jst(iso).slice(11,16);
export const closeISO=(day,hm)=>new Date(Date.parse(day+'T'+hm+':00+09:00')).toISOString();
const MAX=3e6;
// K：取ってきた物の記録。rec：記録して、本体で予想・照合する（index.mjs）。settings：競輪と共通の設定
export function createToru({dir,K,rec={card:async d=>{K.card(d);return {}},result:async(id,R)=>{K.result(id,R)},chaku:async(id,f)=>{K.chaku(id,f)},pre:async()=>null},settings=()=>({}),now=()=>new Date().toISOString(),fetchImpl=globalThis.fetch,log=()=>{},sleep=ms=>new Promise(r=>setTimeout(r,ms)),changed=()=>{},notify=()=>{}}){
  const FILE=path.join(dir,'toru.json'),SAMPLES=path.join(dir,'mihon');
  const fresh=()=>({on:CFG.on,day:null,places:null,races:{},count:{day:null,n:0},errors:[],seen:{},rest:null,todayAt:null,todayFail:0,row:0,full:{}});
  let st=(()=>{try{return {...fresh(),...JSON.parse(fs.readFileSync(FILE,'utf8'))}}catch{return fresh()}})(),busy=false,last=0,ses=null,timer=null;
  if(st.rev!==REV){st={...st,rev:REV,day:null,places:null,todayAt:null,nextToday:null,todayFail:0,rest:null,row:0,errors:[],races:Object.fromEntries(Object.entries(st.races).filter(([,x])=>x.first||x.last))}}
  st.errors=st.errors.filter(e=>e.key!=='odds'); // 前の版の、オッズの読み取りの知らせ
  const persist=()=>{try{writeAtomic(FILE,JSON.stringify(st))}catch(e){log('オート：',e.message)}};
  const note=(text,key=null)=>{st.errors=[{at:now(),text,key},...st.errors.filter(e=>!key||e.key!==key)].slice(0,12);log('オート：'+text)};
  const clear=key=>{st.errors=st.errors.filter(e=>e.key!==key)};
  // 見本：読めなかった物だけ、種類ごとにいちばん新しい1つを残す（ドライブの控えに入れて、次の版で直すため）。
  // 6.32.0：実物の形はもう分かったので、読めた物の見本はやめて消す（サイトの中身を、要る分より多く持たない。控えも軽くなる）
  try{for(const f of fs.readdirSync(SAMPLES))if(f.startsWith('ok-'))fs.unlinkSync(path.join(SAMPLES,f))}catch{}
  function sample(kind,json,bad){if(!bad)return;const name='ng-'+kind+'.json';try{fs.mkdirSync(SAMPLES,{recursive:true,mode:0o700});fs.writeFileSync(path.join(SAMPLES,name),JSON.stringify({at:now(),bad:bad||null,json}).slice(0,150e3),{mode:0o600})}catch{}}
  const samples=()=>{try{const lim=Date.parse(now())-3*864e5;return fs.readdirSync(SAMPLES).filter(f=>/^ng-[a-z]+\.json$/.test(f)&&fs.statSync(path.join(SAMPLES,f)).mtimeMs>lim).map(f=>({name:f,text:fs.readFileSync(path.join(SAMPLES,f),'utf8')}))}catch{return []}};
  async function raw(url,opt={}){
    const day=dayOf(now());if(st.count.day!==day)st.count={day,n:0};
    if(st.count.n>=CFG.dailyMax)throw Object.assign(Error(tsukaikitta(CFG.dailyMax)),{stop:true});
    const wait=last+CFG.gap-Date.now();if(wait>0)await sleep(wait);last=Date.now();st.count.n++;
    const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),20e3);
    try{const res=await fetchImpl(url,{...opt,redirect:'follow',signal:ctl.signal,headers:{'User-Agent':UA,'Accept-Language':'ja',...(ses?.cookie?{Cookie:ses.cookie}:{}),...(opt.headers||{})}});
      if(res.url&&!/^https:\/\/autorace\.jp\//.test(res.url))throw Error('別のサイトへ移されました');
      const text=await res.text();if(text.length>MAX)throw Error('ページが大きすぎます');
      const got=res.headers.getSetCookie?.()||[];if(got.length){const m=new Map((ses?.cookie||'').split('; ').filter(Boolean).map(c=>[c.split('=')[0],c]));for(const c of got){const x=c.split(';')[0];m.set(x.split('=')[0],x)}ses={...(ses||{}),cookie:[...m.values()].join('; ')}}
      if(res.status===429||res.status===403)throw Object.assign(Error('サイトに断られました（'+res.status+'）'),{stop:true,refused:true});
      if(!res.ok)throw Object.assign(Error('サイトの返事が '+res.status+' でした'),{http:res.status,body:text.slice(0,2000)});
      return text}
    catch(e){if(e.name==='AbortError')throw Error('時間切れ');throw e}finally{clearTimeout(t)}
  }
  // 画面のページを1回開いて、通しの印（csrf-token）を受け取る。ふつうのブラウザと同じ手順。40分ごとに取り直す
  async function open(p,day,no){const html=await raw(pageURL(p.slug,day,no),{headers:{Accept:'text/html'}}),t=/<meta[^>]+name=["']csrf-token["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1]||/content=["']([^"']+)["'][^>]*name=["']csrf-token["']/i.exec(html)?.[1];sample('page',html,t?null:'通しの印が無い');if(!t)throw Error('ページに通しの印が見つかりません');ses={...(ses||{}),token:t,at:Date.now(),page:pageURL(p.slug,day,no)}}
  async function ask(kind,x){
    if(kind==='today'){const j=JSON.parse(await raw(HOST+PATHS.today,{headers:{Accept:'application/json','X-Requested-With':'XMLHttpRequest'}}));return j}
    for(let i=0;;i++){
      if(!ses?.token||Date.now()-ses.at>40*min)await open(x,x.date,x.no);
      try{const text=await raw(HOST+PATHS[kind],{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json','X-Requested-With':'XMLHttpRequest','X-CSRF-TOKEN':ses.token,Origin:HOST,Referer:ses.page},body:JSON.stringify({placeCode:x.code,raceDate:x.date,raceNo:x.no})});
        let j;try{j=JSON.parse(text)}catch{throw Error('返事がデータの形ではありません')}
        if(empty(j))throw Object.assign(Error('そのレースはありません'),{none:true});
        if(failed(j)){sample(kind,j,'失敗の返事');throw Error('サイトの返事が「失敗」でした')}
        return j}
      catch(e){if(i===0&&(e.http===419||e.http===401)){ses=null;continue}if(e.http)sample(kind,{status:e.http,body:e.body},'返事が '+e.http);throw e}}
  }
  const list=()=>Object.values(st.races);
  // 買い目を決める時刻（締切の何分前か）。競輪と同じ設定を使う。初めの予想（15分前）より早くはしない
  const lastMin=()=>{const n=+settings().leadLast;return n>=2&&n<=CFG.lead-3?n:CFG.last};
  // 今日の開催と、レースの時刻。時刻は、レースごとの情報（無ければ出走表）から
  async function today(day){
    const j=await ask('today');let P;try{P=parseToday(j,day)}catch(e){sample('today',j,e.message);throw e}
    sample('today',j,P.length?null:'開催が見つからない');st.places=P.map(p=>({code:p.code,name:p.name,races:p.races}));st.todayAt=now();st.todayFail=0;
    for(const p of P)for(let no=1;no<=p.races;no++){const id=[day,p.name,no].join('|');st.races[id]??={id,code:p.code,slug:p.slug,place:p.name,no,date:day,close:null,tries:0}}
    log('オート：今日の開催 '+(P.map(p=>p.name).join('・')||'なし'));
  }
  async function timeFor(x){
    x.tries=(x.tries||0)+1;const j=await ask('info',x);let I=parseInfo(j);sample('info',j,I.time?null:'時刻が見つからない');
    if(!I.time){const c=await ask('card',x);try{const C=parseCard(c);sample('card',c,null);I={time:C.time,distance:C.distance,track:C.track}}catch(e){sample('card',c,e.message)}}
    if(!I.time)throw Error('締切の時刻が見つかりません');
    // その日の最後のレースの番号が分かったら、それより後ろは調べない
    if(I.races)for(const y of list())if(y.date===x.date&&y.place===x.place&&y.no>I.races)y.done=true;
    x.close=closeISO(x.date,I.time.close);x.basis=I.time.basis;x.distance=I.distance||null;x.track=I.track||null;x.air=I.air||null;if(I.cls)x.cls=I.cls;x.infoAt=now();
  }
  // 予想の直前に、走路（良・湿・斑）と締切の時刻を取り直す（6.29.0）。朝に調べた値のままだと、雨や時刻の変更に気づかない。だめでも、朝の値で続ける
  async function again(x){
    if(x.infoAt&&Date.parse(now())-Date.parse(x.infoAt)<20*min)return;x.infoAt=now();
    try{const I=parseInfo(await ask('info',x));if(I.track)x.track=I.track;if(I.distance)x.distance=I.distance;if(I.air)x.air=I.air;if(I.cls)x.cls=I.cls;
      if(I.time?.basis==='締切'){const c=closeISO(x.date,I.time.close);if(Date.parse(c)!==Date.parse(x.close)){log('オート：'+x.place+x.no+'R の締切が変わりました（'+hmOf(x.close)+'→'+hmOf(c)+'）');x.close=c}}}
    catch(e){if(e.stop)throw e;log('オート：'+x.place+x.no+'R の走路を取り直せません（'+e.message+'）')}
  }
  async function yosou(x,final){
    if(!final)await again(x);
    const j=await ask('card',x);let C;try{C=parseCard(j)}catch(e){sample('card',j,e.message);throw e}sample('card',j,null);
    // 試走タイムがまだなら、出るまで少し待つ（締切が近ければ、無いまま平均タイムで予想する）
    if(C.trials<C.cars*.6&&!final&&Date.parse(x.close)-Date.parse(now())>(lastMin()+2)*min){x.next=new Date(Date.parse(now())+CFG.again*min).toISOString();return false}
    if(Date.parse(now())>=Date.parse(x.close)){x.done=true;return false}
    const out=await rec.card({id:x.id,place:x.place,no:x.no,date:x.date,close:x.close,basis:x.basis,distance:C.distance||x.distance,track:C.track||x.track,...(x.air?{air:x.air}:{}),...(x.cls?{cls:x.cls}:{}),riders:C.riders});
    // 買い目の知らせ：競輪と同じく、締切前の決め直しが済んだときに1回だけ（買うレースのときだけ）
    {const v=out?.race,L=v?.tickets||[];if(final&&L.length&&!(v.hou&&v.stars<SHIRASERU)&&!v.result&&!v.outOfScope&&!x.told){notify('いま買えます：オート '+x.place+x.no+'R','締切'+hmOf(x.close)+'・'+L.length+'点'+100*L.length+'円　'+kauText(v));x.told=L.map(p=>p.k).join('・')}}
    x[final?'last':'first']=now();if(final)x.first??=now();x.next=null;changed();return true;
  }
  // 朝の予想（6.52.0の下見を、7.1.0で記録に残すようにした）：試走タイムが出る前に、全部のレースを判別する。1レースに1回だけ（失敗しても、もう1回まで）。だめでも、試走のあとの予想には影響しない
  //  前の版がした下準備（形が違う）は、済んだことにせず、やり直す（7.1.1。7.1.0に替わった日、朝の下準備が前の版のままで、「このあと」に出なかった）
  async function pre(x){
    if(x.preV!==PREV){x.preV=PREV;x.preN=0;x.pre=null}
    x.preN=(x.preN||0)+1;const C=parseCard(await ask('card',x));if(C.trials>=C.cars*.6){x.pre={};return} // もう試走が出ていれば、本番の予想にまかせる
    x.pre=await rec.pre({id:x.id,place:x.place,no:x.no,date:x.date,close:x.close,basis:x.basis,distance:C.distance||x.distance,track:C.track||x.track||null,...(x.cls?{cls:x.cls}:{}),riders:C.riders})||{};
  }
  async function result(x){
    x.rtries=(x.rtries||0)+1;const j=await ask('result',x),R=parseResult(j);
    const out=R.state==='待ち'?{state:'待ち'}:await rec.result(x.id,R);
    if(out?.state==='待ち'){if(x.rtries>=CFG.resultTries){sample('result',j,'結果が見つからない');note(x.place+x.no+'R の結果を読み取れません（時間をあけて再確認します）','result');x.next=new Date(Date.parse(now())+6*60*min).toISOString()}else x.next=new Date(Date.parse(now())+(x.rtries<3?4:15)*min).toISOString();return}
    sample('result',j,R.state==='確定'&&!R.pay?'3連複の払戻が見つからない':null);if(R.pay)clear('result');
    x.done=true;changed();
  }
  // 全員の着順とタイム（6.29.0）。結果のページは、締切の8分後は3着までしか出ていない。4着より後ろも学びに使う（作り物の世界で、使う方が外れ具合が小さかった）
  async function chaku(x){
    const f=st.full[x.id]=st.full[x.id]||{n:0};f.n++;const R=parseResult(await ask('result',x));
    if(R.full&&R.finish.length>3){await rec.chaku(x.id,R.finish);delete st.full[x.id];changed()}else f.next=new Date(Date.parse(now())+90*min).toISOString();
  }
  // 残りのレースの分の回数を残せるか
  const room=()=>{const day=dayOf(now());return (st.count.day===day?st.count.n:0)+list().filter(x=>x.date===day&&!x.done).length*CFG.need<CFG.dailyMax};
  // 残りのレースの分の回数を取っておき、余っているときだけ取りに行く。前の日までの分も、3日前までは取る
  function fullJobs(t){
    if(st.fullRest&&Date.parse(st.fullRest)>t)return [];if(!room())return [];
    return K.lacking(new Date(t+9*3600e3-3*864e5).toISOString().slice(0,10)).filter(r=>{const f=st.full[r.id];return t>=Date.parse(r.close)+CFG.fullAfter*min&&!(f?.n>=CFG.fullTries)&&!(f?.next&&Date.parse(f.next)>t)}).map(r=>{const p=PLACES.find(p=>p.name===r.place);return p?{kind:'full',due:Date.parse(r.close),x:{id:r.id,code:p.code,slug:p.slug,place:r.place,no:r.no,date:r.date}}:null}).filter(Boolean);
  }
  function jobs(){
    const t=Date.parse(now()),out=[],ok=x=>!x.next||Date.parse(x.next)<=t;
    for(const x of list()){if(x.done)continue;const c=x.close?Date.parse(x.close):null;
      if(c==null){if(x.date===dayOf(now())&&(x.tries||0)<3&&ok(x))out.push({kind:'time',due:x.no*1e3,x});continue}
      if(!x.first&&!(x.preV===PREV&&(x.pre||(x.preN||0)>=2))&&x.date===dayOf(now())&&t<c-CFG.pre*min&&!(st.preRest&&Date.parse(st.preRest)>t)&&room())out.push({kind:'pre',due:c,x});
      if(t<c-min){if(!x.first&&t>=c-CFG.lead*min&&ok(x))out.push({kind:'first',due:c-CFG.lead*min,x});else if(!x.last&&t>=c-lastMin()*min)out.push({kind:'last',due:0,x})}
      else if(!K.races.has(x.id)&&!rec.has?.(x.id)){if(t>c)x.done=true}
      else if(t>=c+CFG.after*min&&ok(x)){if(t-c>2*864e5)x.done=true;else out.push({kind:'result',due:c+CFG.after*min,x})}}
    const RANK={last:0,first:1,result:2,time:3,pre:4,full:5};
    return [...out,...fullJobs(t)].sort((a,b)=>RANK[a.kind]-RANK[b.kind]||a.due-b.due);
  }
  const NAME={time:'時刻',first:'予想',last:'決め直し',result:'結果',full:'全員の着順',pre:'朝の予想'};
  async function tick(){
    if(!st.on||busy||(st.rest&&Date.parse(st.rest)>Date.parse(now())))return;busy=true;
    try{
      const day=dayOf(now()),h=hmOf(now());
      if(!st.resultQueueV){st.resultQueueV=1;for(const x of list())if(x.done&&x.close&&x.rtries>=CFG.resultTries&&rec.pending?.(x.id)&&Date.parse(now())-Date.parse(x.close)<2*864e5){x.done=false;x.next=null}}

      if(st.day!==day){st.day=day;st.places=null;st.todayAt=null;st.todayFail=0;for(const [id,x] of Object.entries(st.races))if(x.date<day&&(x.done||Date.parse(now())-Date.parse(x.date)>3*864e5))delete st.races[id];for(const id of Object.keys(st.full))if(Date.parse(now())-Date.parse(id.slice(0,10))>5*864e5)delete st.full[id]}
      // 開催は朝8時から調べる。見つからない・失敗したときは、間をのばしながら見直す（1日6回まで）
      if(h>='08:00'&&h<'22:30'&&(!st.todayAt||(!st.places?.length&&Date.parse(now())-Date.parse(st.todayAt)>180*min))&&st.todayFail<6&&(!st.nextToday||Date.parse(st.nextToday)<=Date.parse(now())))
        try{await today(day);clear('today')}catch(e){if(e.stop)throw e;st.todayFail++;st.nextToday=new Date(Date.parse(now())+Math.min(60,5*2**st.todayFail)*min).toISOString();note('今日の開催を読み取れません（'+e.message+'）','today')}
      let n=0;for(const j of jobs()){if(n++>=CFG.perTick)break;const x=j.x;
        try{if(j.kind==='time')await timeFor(x);else if(j.kind==='result')await result(x);else if(j.kind==='full'){await chaku(x);st.fullRow=0}else if(j.kind==='pre'){await pre(x);st.preRow=0;changed();continue}else await yosou(x,j.kind==='last');clear(j.kind);x.fails=0;if(j.kind!=='full')st.row=0}
        catch(e){if(e.stop)throw e;if(e.none&&j.kind==='time'){x.done=true;continue}
          // 下見も、だめなら出さないだけ。3回続けてだめなら、下見だけを3時間休む
          if(j.kind==='pre'){log('オート：'+x.place+x.no+'R の朝の予想：'+e.message);st.preRow=(st.preRow||0)+1;if(st.preRow>=3){st.preRow=0;st.preRest=new Date(Date.parse(now())+180*min).toISOString();break}continue}
          // 全員の着順は、学びの足しにするだけのもの。取れなくても予想は止めない。3回続けてだめなら、これだけを3時間休む
          if(j.kind==='full'){const f=st.full[x.id];if(f)f.next=new Date(Date.parse(now())+90*min).toISOString();log('オート：'+x.place+x.no+'R の全員の着順：'+e.message);st.fullRow=(st.fullRow||0)+1;if(st.fullRow>=3){st.fullRow=0;st.fullRest=new Date(Date.parse(now())+180*min).toISOString();break}continue}
          x.fails=(x.fails||0)+1;x.next=new Date(Date.parse(now())+Math.min(15,2*x.fails)*min).toISOString();if(j.kind==='last'){x.last=now();x.lastNg=true}note(x.place+x.no+'R の'+NAME[j.kind]+'：'+e.message,j.kind);
          // 続けて6回だめなら、こちらの読み方が合っていないおそれがある。サイトに何度も行かないように3時間休む
          if(++st.row>=6){st.row=0;st.rest=new Date(Date.parse(now())+180*min).toISOString();note('続けて読み取れないので、3時間休みます（見本を残しました）','stop');break}}}
    }catch(e){if(e.refused){st.rest=new Date(Date.parse(now())+180*min).toISOString();note(e.message+'。3時間休みます','stop')}else note(e.message,'stop')}
    finally{busy=false;persist()}
  }
  //  yet（6.64.1）：まだ買うか決まっていない、これからのレース。試走の後の予想がまだ・締切前の最後の決め直しがまだ（ここで「荒れ」に変わって、買うことがある）・締切の時刻がまだ分からない
  function status(){const day=dayOf(now()),L=list().filter(x=>x.date===day),t=Date.parse(now()),mada=L.filter(x=>!x.last&&!x.done&&(x.close?Date.parse(x.close)-min>t:(x.tries||0)<3)),when=x=>Math.max(t,Date.parse(x.close)-(x.first?lastMin():CFG.lead)*min),yet=mada.filter(x=>x.close).sort((a,b)=>when(a)-when(b)||a.close.localeCompare(b.close))[0],up=L.filter(x=>x.close&&Date.parse(x.close)>t&&!x.first&&!x.done).sort((a,b)=>a.close.localeCompare(b.close))[0];
    return {on:st.on,site:HOST,leadLast:lastMin(),lacking:K.lacking(new Date(t+9*3600e3-3*864e5).toISOString().slice(0,10)).length,unsure:L.filter(x=>x.lastNg&&!x.done&&Date.parse(x.close)>t).map(x=>x.id),sure:L.filter(x=>x.last&&!x.lastNg&&!x.done&&Date.parse(x.close)>t).map(x=>x.id),places:st.places,known:!!st.todayAt,races:L.length,timed:L.filter(x=>x.close).length,predicted:L.filter(x=>x.first).length,left:L.filter(x=>x.close&&Date.parse(x.close)>t&&!x.done).length,yet:mada.length?{n:mada.length,at:yet?new Date(when(yet)).toISOString():null,race:yet?yet.place+yet.no+'R':null}:null,next:up?{at:new Date(Math.max(t,Date.parse(up.close)-CFG.lead*min)).toISOString(),race:up.place+up.no+'R'}:null,count:st.count.day===day?st.count.n:0,max:CFG.dailyMax,errors:st.errors.filter(e=>t-Date.parse(e.at)<864e5).slice(0,3),rest:st.rest&&Date.parse(st.rest)>t?st.rest:null}}
  // 今日のおすすめ（下見）：今日の下見を「荒れそう」の順に並べ、上から3分の1。まだ本番の予想をしていない、これからのレースだけを、締切の順に
  function osusume(share=1/3){const day=dayOf(now()),t=Date.parse(now()),L=list().filter(x=>x.date===day&&x.pre?.t);if(L.length<3)return [];
    return [...L].sort((a,b)=>b.pre.are-a.pre.are).slice(0,Math.ceil(L.length*share)).filter(x=>!x.first&&!x.done&&Date.parse(x.close)>t).sort((a,b)=>a.close.localeCompare(b.close)).map(x=>({id:x.id,venue:x.place,round:x.no,close:x.close,at:new Date(Date.parse(x.close)-CFG.lead*min).toISOString(),t:x.pre.t}))}
  // いま手を止めてよいか（自動の更新の前に見る）
  const quiet=(sec=120)=>{if(!st.on)return true;if(busy)return false;const t=Date.parse(now());return !list().some(x=>x.close&&!x.done&&!x.last&&Date.parse(x.close)-min>t&&Date.parse(x.close)-lastMin()*min-t<sec*1e3)};
  return {tick,status,quiet,samples,osusume,set(on){st.on=!!on;st.rest=null;persist();return status()},start(every=30e3){timer=setInterval(()=>tick().catch(e=>log('オート：',e.message)),every);timer.unref?.();setTimeout(()=>tick().catch(()=>{}),15e3).unref?.()},stop(){clearInterval(timer)},_st:()=>st,_jobs:jobs};
}
