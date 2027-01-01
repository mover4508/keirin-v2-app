// 地方競馬の自動取得（6.68.0）：楽天競馬だけ（全15場の出馬表と結果がある）。
//  ・決まり：robots.txt の「1分に1回まで」を守り、61秒以上あける。1日300回まで。robots.txt を毎日見て、断られている所へは行かない。断られたら3時間休む
//  ・地方競馬の公式サイト（keiba.go.jp）は、レースのページを機械で読むことを断っているので、行かない
//  ・1日の流れ：夜中から、その日の開催 → 全レースの出馬表（50〜60ページ、1時間ほど。レースの数は、1つ目の出馬表に書いてある）→ 買うレースを選ぶ → 締切の5分前に、馬体重・馬場・取消を見て決め直す → 発走のあとに結果（全レース。学ぶため）
//  ・過去のレースをまとめて集めない。読むのは、その日のレースの分だけ（電源が切れていて結果を見られなかった日は、あとから7日前まで）
//  ・オッズのページには行かない。出馬表に書いてあるオッズ・人気は読まない
import fs from 'node:fs';
import path from 'node:path';
import {writeAtomic} from '../store.mjs';
import {SITE,HOST,dayURL,cardURL,resultURL,parseDay,parseCard,parseResult,resultOfK,readB,packB,packK,allowed} from './yomi.mjs';
import {closeOf,idOf} from './hontai.mjs';
import {tsukaikitta} from '../core/shirase.mjs';
import {kauText,SHIRASERU} from '../core/houshiki.mjs';
export const REV=1;
export const CFG={gap:61e3,dailyMax:300,keep:400,last:5,after:16,share:1/3,cap:18,min:8,tries:2,back:7,from:'00:05'};
const min=60e3,UA='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 keirin-yoso-personal';
const jst=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString(),dayOf=iso=>jst(iso).slice(0,10),hmOf=iso=>jst(iso).slice(11,16),plus=(d,n)=>new Date(Date.parse(d)+n*864e5).toISOString().slice(0,10);
const slim=h=>String(h).replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<style\b[\s\S]*?<\/style>/gi,'').replace(/\s{2,}/g,' ');
export function createToru({dir,kako,rec,settings=()=>({}),now=()=>new Date().toISOString(),fetchImpl=globalThis.fetch,log=()=>{},notify=()=>{},erabu=(L,n)=>[...L].sort((a,b)=>b.are-a.are).slice(0,n),asa=()=>true}){
  const FILE=path.join(dir,'toru.json'),TF=path.join(dir,'tochu.json'),SAMPLES=path.join(dir,'mihon');
  // D：今日の開催（M＝場ごと。L＝レースの一覧）。races：選んだレース。part：読んだ途中の出馬表 B と結果 K（日付ごと）
  const fresh=()=>({rev:REV,on:false,day:null,count:{day:null,n:0},errors:[],rest:null,row:0,netN:0,netRest:null,robots:{},next:null,D:null,old:[],races:{},nextDay:null});
  let st=(()=>{try{return {...fresh(),...JSON.parse(fs.readFileSync(FILE,'utf8'))}}catch{return fresh()}})(),part=(()=>{try{return JSON.parse(fs.readFileSync(TF,'utf8'))}catch{return {B:{},K:{}}}})(),busy=false,timer=null,card=null,wrote='';
  if(st.rev!==REV)st={...st,rev:REV,rest:null,row:0,errors:[]};
  if(!st.hou&&rec.hou?.()){st.hou=true;st.picked=null} // 7.0.0に替わった日：今日の残りのレースを、区分と方式の判別でやり直す
  const persist=()=>{try{const s=JSON.stringify(st);if(s!==wrote){writeAtomic(FILE,s);wrote=s}}catch(e){log('地方競馬：',e.message)}},savePart=()=>{try{writeAtomic(TF,JSON.stringify(part))}catch{}};
  const note=(text,key=null)=>{st.errors=[{at:now(),text,key},...st.errors.filter(e=>!key||e.key!==key)].slice(0,12);log('地方競馬：'+text)},clear=key=>{st.errors=st.errors.filter(e=>e.key!==key)};
  const t=()=>Date.parse(now()),later=m=>new Date(t()+m*min).toISOString(),due=x=>!x||Date.parse(x)<=t();
  function sample(name,data){try{fs.mkdirSync(SAMPLES,{recursive:true,mode:0o700});fs.writeFileSync(path.join(SAMPLES,name+'.json'),JSON.stringify({at:now(),...data}),{mode:0o600})}catch{}}
  const good=(kind,html)=>{if(!fs.existsSync(path.join(SAMPLES,'ok-'+kind+'.json')))sample('ok-'+kind,{text:slim(html).slice(0,300e3)})};
  const samples=()=>{try{const lim=t()-3*864e5;return fs.readdirSync(SAMPLES).filter(f=>/^(ng|ok)-[a-zA-Z]+\.json$/.test(f)&&fs.statSync(path.join(SAMPLES,f)).mtimeMs>lim).map(f=>({name:f,text:fs.readFileSync(path.join(SAMPLES,f),'utf8')}))}catch{return []}};
  const used=()=>st.count.day===dayOf(now())?st.count.n:0;
  async function get(p){
    const day=dayOf(now());if(st.count.day!==day)st.count={day,n:0};
    if(st.count.n>=CFG.dailyMax)throw Object.assign(Error(tsukaikitta(CFG.dailyMax)),{stop:true});
    st.next=new Date(t()+CFG.gap).toISOString();st.count.n++;persist(); // 先に書いておく（途中で止まっても、間をあける）
    const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),30e3);
    try{const res=await fetchImpl('https://'+HOST+p,{redirect:'follow',signal:ctl.signal,headers:{'User-Agent':UA,'Accept-Language':'ja'}});
      if(res.url&&!res.url.startsWith('https://'+HOST+'/'))throw Error('別のサイトへ移されました');
      if(res.status===429||res.status===403)throw Object.assign(Error('サイトに断られました（'+res.status+'）'),{stop:true,refused:true});
      if(!res.ok)throw Object.assign(Error('サイトの返事が '+res.status+' でした'),{http:res.status});
      const b=new Uint8Array(await res.arrayBuffer());if(b.length>5e6)throw Error('ページが大きすぎます');return new TextDecoder().decode(b)}
    catch(e){if(e.name==='AbortError')throw Object.assign(Error('時間切れ'),{net:true});if(e.cause||/fetch failed|network/i.test(e.message))throw Object.assign(Error('つながりませんでした'),{net:true});throw e}finally{clearTimeout(to)}
  }
  const may=p=>{if(!allowed(st.robots.text,p))throw Object.assign(Error('サイトの決まり（robots.txt）で、機械で読まないように書いてある所なので、行きません'),{ban:true})},open=async p=>{may(p);return get(p)};
  const list=()=>Object.values(st.races),lastMin=()=>{const n=+settings().leadLast;return n>=2&&n<=10?n:CFG.last};
  function loadCard(day){if(card?.day===day)return card;if(!kako.has('B',day))return null;try{return card=readB(kako.get('B',day),day)}catch{return null}}
  const partB=day=>part.B[day]||(part.B[day]={}),partK=day=>part.K[day]||(part.K[day]={}),keyOf=(m,no)=>m.id+'|'+no;
  // いま手元にある、その日の出馬表（全部そろう前でも使える）
  function cardNow(day){const C=loadCard(day);if(C)return C;const D=st.D?.day===day?st.D:st.old.find(o=>o.day===day);if(!D)return null;const P=partB(day),places=D.M.map(m=>({code:m.code,venue:m.venue,races:Object.keys(m.L||{}).map(Number).sort((a,b)=>a-b).map(no=>P[keyOf(m,no)]).filter(r=>r&&!r.closed)})).filter(p=>p.races.length);return places.length?{day,places}:null}
  const raceOf=x=>cardNow(x.date)?.places.find(p=>p.code===x.code)?.races.find(r=>r.no===x.no),closeAt=(day,l)=>Date.parse(closeOf(day,l));
  async function seeD(){
    const day=dayOf(now()),html=await open(dayURL(day));let P;try{P=parseDay(html,day)}catch(e){sample('ng-day',{bad:e.message,text:slim(html).slice(0,200e3)});throw e}good('day',html);
    if(st.D&&st.D.day<day)st.old=[st.D,...st.old].slice(0,CFG.back);
    st.D={day,known:true,M:P.places.map(p=>({id:p.id,code:p.code,venue:p.venue,L:null,ng:{},...(P.now[p.venue]?.stop?{stop:true}:{}),now:P.now[p.venue]||null}))};if(!st.D.M.length)log('地方競馬：今日の開催はありません');
  }
  // そのレースの時刻。まだ読んでいなければ、同じ場の分かっているレースから、33分おきとして見当をつける（読む順番を決めるためだけに使う）
  function toki(m,no){const l=m.L?.[no];if(l?.start)return l.start;const K=[...Object.entries(m.L||{}).filter(([,x])=>x.start).map(([n,x])=>[+n,x.start]),...(m.now?.start?[[m.now.no,m.now.start]]:[])].sort((a,b)=>Math.abs(a[0]-no)-Math.abs(b[0]-no))[0];if(!K)return null;const s=(+K[1].slice(0,2))*60+ +K[1].slice(3)+33*(no-K[0]);return s<360||s>1430?null:String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
  const shime=(D,m,no)=>{const l=m.L?.[no];if(l?.close||l?.start)return closeAt(D.day,l);const s=toki(m,no);return s?closeAt(D.day,{start:s}):0};
  // 出馬表1レース。全部そろったら、1日分をまとめて置く
  async function seeCard(D,m,no){
    const html=await open(cardURL(m.id,no));let C;try{C=parseCard(html);if(C.day!==D.day||C.code!==m.code||C.no!==no)throw Error('別のレースのページです')}catch(e){m.ng[no]=(m.ng[no]||0)+1;sample('ng-card',{bad:e.message,url:cardURL(m.id,no),text:slim(html).slice(0,300e3)});throw e}
    good(C.ban?'ban':'card',html);m.L=m.L||{};for(const n of C.nos)m.L[n]=m.L[n]||{};Object.assign(m.L[no]||(m.L[no]={}),{start:C.start,close:C.close,...(C.closed?{void:true}:{})});if(C.now[m.venue]?.stop)m.stop=true;const {now:_,nos,...B}=C;void _;void nos;if(!C.closed)partB(D.day)[keyOf(m,no)]=B;savePart();soroi(D);
  }
  const races=m=>m.stop?[]:Object.keys(m.L||{}).map(Number).filter(no=>!m.L[no].void),cardLack=(D,m)=>D.ready?[]:races(m).filter(no=>!partB(D.day)[keyOf(m,no)]&&(m.ng[no]||0)<CFG.tries),yomeru=m=>!m.stop&&(m.bad||0)<4,cardsDone=D=>D.ready||D.M.every(m=>m.L||!yomeru(m))&&D.M.every(m=>!cardLack(D,m).length);
  function soroi(D){if(D.ready||!D.M.length||!cardsDone(D))return;const C=cardNow(D.day);if(C)kako.put('B',D.day,packB(D.day,C.places));D.ready=true;delete part.B[D.day];savePart();card=null}
  // 結果1レース
  async function readOfficial(D,m,no){
    const html=await open(resultURL(m.id,no));let R;try{R=parseResult(html);if(R.day!==D.day||R.code!==m.code||R.no!==no)throw Error('別のレースのページです')}catch(e){sample('ng-result',{bad:e.message,url:resultURL(m.id,no),text:slim(html).slice(0,300e3)});throw e}
    return {R,html};
  }
  async function seeResult(D,m,no){
    const {R,html}=await readOfficial(D,m,no);
    const w=m.w||(m.w={});if(R.wait||resultOfK(R).state==='待ち'){w[no]={n:(w[no]?.n||0)+1,at:later(12)};return}
    good(R.ban?'bankekka':'result',html);const id=idOf(D.day,m.venue,no),x=st.races[id];if(x){const out=await rec.kekka(id,resultOfK(R));if(out?.state==='待ち'){w[no]={n:(w[no]?.n||0)+1,at:later(12)};return}x.done=true}partK(D.day)[keyOf(m,no)]=R;delete w[no];savePart();
  }
  async function repairResult(D,m,no){const id=idOf(D.day,m.venue,no);(st.recheck||(st.recheck={}))[id]=later(180);
    const {R}=await readOfficial(D,m,no);if(R.wait||resultOfK(R).state==='待ち')return;
    const out=await rec.kekka(id,resultOfK(R));if(out?.state!=='待ち'&&st.races[id])st.races[id].done=true;
  }
  // まだ見ていない結果：発走から after 分たったもの。読めなかったものは、間をあけて4回まで（前の日の分は、もう1回だけ）
  const resLack=(D,m)=>D.k?[]:races(m).filter(no=>{const l=m.L[no],w=m.w?.[no];return !!l.start&&!partK(D.day)[keyOf(m,no)]&&t()>=closeAt(D.day,l)+CFG.after*min&&(w?.n||0)<4&&due(w?.at)});
  const owari=D=>D.M.every(m=>!m.L||races(m).every(no=>partK(D.day)[keyOf(m,no)]||(m.w?.[no]?.n||0)>=4||!m.L[no].start));
  // 1日分の結果がそろったら（あるいは、もう取れないと分かったら）、まとめて置き、手帳へ
  async function finish(D){
    if(D.k)return;const P=partK(D.day),places=D.M.map(m=>({code:m.code,venue:m.venue,races:races(m).map(no=>P[keyOf(m,no)]).filter(Boolean)})).filter(p=>p.races.length);
    if(places.length&&!kako.has('K',D.day))kako.put('K',D.day,packK(D.day,places));D.k=true;delete part.K[D.day];savePart();if(places.length)await rec.seiseki({day:D.day,places});
  }
  async function pickToday(D){
    const day=D.day;if(st.picked===day||!D.M.length||D.M.some(m=>!m.L&&yomeru(m)))return;
    // 出馬表は、これから締め切るレースの分がそろえば、選び始める（昼から使い始めた日も、残りのレースで予想できる）
    if(D.M.some(m=>cardLack(D,m).some(no=>{const c=shime(D,m,no);return !c||c-t()>=CFG.min*min})))return;
    const C=cardNow(day);if(!C)return;
    // 7.0.0（利用者の決まり「見送りは無くなります」）：全部のレースを判別して記録し、どれも締切前に見直す
    if(rec.hou?.()){const L=await rec.asa(day,C);let n=0;for(const x of [...L].sort((a,b)=>a.close.localeCompare(b.close))){if(Date.parse(x.close)<=t())continue;st.races[x.id]={id:x.id,code:x.code,venue:x.venue,no:x.race.no,date:day,close:x.close,first:now(),...(Date.parse(x.close)-t()<CFG.min*min?{asa:true}:{})};n++}
      st.picked=day;st.all={day,n:D.M.reduce((a,m)=>a+races(m).length,0),venues:D.M.map(m=>m.venue)};log('地方競馬：'+st.all.n+'レースのうち、これから締め切る'+n+'レースを、区分と方式を判別して予想しました');return}
    const L=await rec.cards(day,C),top=erabu(L.filter(x=>Date.parse(x.close)-t()>=CFG.min*min),Math.min(CFG.cap,Math.ceil(L.length*CFG.share))),sure=new Set(top.filter((_,i)=>asa(i)).map(x=>x.id));let n=0,k=0;
    for(const x of top.sort((a,b)=>a.close.localeCompare(b.close))){
      if(!sure.has(x.id)){st.races[x.id]={id:x.id,code:x.code,venue:x.venue,no:x.race.no,date:day,close:x.close,kouho:true,t:x.t||[]};k++;continue}
      const out=await rec.yosou({day,venue:x.venue,race:x.race});if(out?.state!=='予想'&&out?.state!=='更新')continue;st.races[x.id]={id:x.id,code:x.code,venue:x.venue,no:x.race.no,date:day,close:x.close,first:now()};n++}
    st.picked=day;st.all={day,n:D.M.reduce((a,m)=>a+races(m).length,0),venues:D.M.map(m=>m.venue)};log('地方競馬：'+st.all.n+'レースから、買う'+n+'レースを選んで、予想しました'+(k?'。ほかに、締切前に見きわめる候補が'+k+'レース':''));
  }
  async function finalize(x){
    const race=raceOf(x),m=st.D?.day===x.date&&st.D.M.find(m=>m.code===x.code);if(!race||!m){x.last=now();x.lastNg=true;return}
    const html=await open(cardURL(m.id,x.no));let C;try{C=parseCard(html);if(C.closed)throw Error('出馬表の掲載が終わっています')}catch(e){sample('ng-last',{bad:e.message,text:slim(html).slice(0,300e3)});throw e}
    good('last',html);x.noEx=!C.riders.some(r=>r.bw>0);if(C.start||C.close)x.close=closeOf(x.date,C);if(t()>=Date.parse(x.close)){x.last=now();x.lastNg=true;return}
    const out=await rec.yosou({day:x.date,venue:x.venue,race,info:C,...(x.kouho?{kouho:true}:{})}),v=out?.race,T=v?.tickets||[];x.last=now();x.next=null;if(x.kouho){if(!T.length){x.done=true;return}x.kouho=false;x.first=now()}
    if(T.length&&!v.result&&!x.told&&!(v.hou&&v.stars<SHIRASERU)){notify('いま買えます：地方競馬 '+x.venue+x.no+'R','締切'+hmOf(x.close)+'・'+T.length+'点'+100*T.length+'円　'+kauText(v));x.told=true}
  }
  function jobs(){
    const day=dayOf(now()),h=hmOf(now()),out=[],D=st.D?.day===day?st.D:null;
    if(st.robots?.day!==day)return h>=CFG.from?[{kind:'robots',rank:0,due:0}]:[];if(st.ban)return [];
    for(const x of list()){if(x.kouho&&!x.done&&(x.last||x.date!==day||t()>=Date.parse(x.close)-min))x.done=true;if(x.done||x.last||x.asa||x.date!==day)continue;const c=Date.parse(x.close);if(t()<c-min&&t()>=c-lastMin()*min&&due(x.next))out.push({kind:'last',rank:0,due:c,x})}
    // 前の日までの結果の残り：今日の出馬表より先に（手帳を、今日の予想の前に新しくするため）
    for(const o of st.old)if(!o.k)for(const m of o.M)for(const no of m.L?resLack(o,m):[])out.push({kind:'result',rank:2,due:-1e6+no,D:o,m,no});
    if(!D){if(h>=CFG.from&&due(st.dNext))out.push({kind:'D',rank:3,due:0})}
    else for(const m of D.M){if(!m.L){if(due(m.next)&&yomeru(m))out.push({kind:'card',rank:3,due:0,D,m,no:Math.min(12,m.now?.no||1)})} // まず1つ読むと、その場のレースの数が分かる
      else {if(!D.ready)for(const no of cardLack(D,m)){const c=shime(D,m,no);out.push({kind:'card',rank:!c||c>t()+CFG.min*min?3:6,due:c||no,D,m,no})}
        for(const no of resLack(D,m))out.push({kind:'result',rank:st.races[idOf(day,m.venue,no)]&&!st.races[idOf(day,m.venue,no)].kouho?1:5,due:closeAt(day,m.L[no]),D,m,no})}}
    const pending=new Set(rec.pending?.()||[]);
    if(pending.size)for(const d of [...st.old,...(D?[D]:[])])for(const m of d.M)for(const no of races(m)){
      const id=idOf(d.day,m.venue,no),l=m.L[no];if(pending.has(id)&&due(st.recheck?.[id])&&l.start&&t()>=closeAt(d.day,l)+CFG.after*min&&(d.k||(m.w?.[no]?.n||0)>=4))out.push({kind:'repair',rank:2,due:closeAt(d.day,l),D:d,m,no});
    }
    // もうすぐ決め直しのレースがあるときは、ほかの用事を始めない（1回ごとに1分あけるので、間に合わなくなるため）
    const yoyaku=list().some(x=>!x.done&&!x.last&&!x.asa&&x.date===day&&Date.parse(x.close)-lastMin()*min-t()<CFG.gap&&Date.parse(x.close)-min>t());
    return out.filter(j=>j.rank===0||!yoyaku).sort((a,b)=>a.rank-b.rank||a.due-b.due);
  }
  const NAME={repair:'未照合の結果',robots:'サイトの決まり',D:'今日の開催',card:'出馬表',last:'締切前の出馬表',result:'結果'};
  const label=j=>(j.x?j.x.venue+j.x.no+'R の':j.m?(j.D.day!==dayOf(now())?j.D.day.slice(5).replace('-','/')+' ':'')+j.m.venue+(j.no?j.no+'R':'')+' の':'')+NAME[j.kind];
  // 1回に1ページ。前の1ページから、61秒以上あける
  async function tick(){
    if(!st.on||busy||!due(st.rest)||!due(st.netRest))return;busy=true;
    try{
      await rec.recoverCached?.();
      const day=dayOf(now());if(st.day!==day){st.day=day;for(const id of Object.keys(st.recheck||{}))if(id.slice(0,10)<plus(day,-CFG.back))delete st.recheck[id];st.ban=false;st.dNext=null;card=null;if(st.D&&st.D.day<day){st.old=[st.D,...st.old].slice(0,CFG.back);st.D=null}st.old=st.old.filter(o=>o.day>=plus(day,-CFG.back));kako.clean(day,CFG.keep);const lim=plus(day,-3);for(const [id,x] of Object.entries(st.races))if(x.date<lim)delete st.races[id];for(const K of [part.B,part.K])for(const d of Object.keys(K))if(d<plus(day,-CFG.back))delete K[d]}
      const j=due(st.next)?jobs()[0]:null;
      if(j){const {x,m,no,D}=j;
        try{
          if(j.kind==='robots'){let text='';try{text=await get('/robots.txt')}catch(e){if(!e.http)throw e}if(/^\s*</.test(text))text='';st.robots={day,text:text.slice(0,20e3)}}
          else if(j.kind==='D')await seeD();else if(j.kind==='card')await seeCard(D,m,no);else if(j.kind==='last')await finalize(x);else if(j.kind==='repair')await repairResult(D,m,no);else await seeResult(D,m,no);
          clear(j.kind);clear('net');st.row=0;st.netN=0;st.netRest=null}
        catch(e){if(e.stop)throw e;
          if(e.ban){st.ban=true;note(e.message,'ban')}
          else if(e.net){st.netRest=later(Math.min(8,2**st.netN++));note('サイトにつながりません。'+hmOf(st.netRest)+'に、もう一度試します','net');if(x&&Date.parse(x.close)-t()<2.5*min){x.last=now();x.lastNg=true}}
          else{
            if(j.kind==='D'||j.kind==='robots')st.dNext=later(20);else if(j.kind==='card'&&!m.L){m.bad=(m.bad||0)+1;m.next=later(15)}
            else if(j.kind==='last'){x.fails=(x.fails||0)+1;if(x.fails>=2||Date.parse(x.close)-t()<2.5*min){x.last=now();x.lastNg=true}else x.next=later(1)}
            else if(j.kind==='result'){const w=m.w||(m.w={});w[no]={n:(w[no]?.n||0)+1,at:later(20)}}
            note(label(j)+'：'+e.message,j.kind);if(++st.row>=6){st.row=0;st.rest=later(180);note('続けて読み取れないので、3時間休みます（見本を残しました）','stop')}}}}
      if(due(st.rest)){for(const o of [...st.old].reverse())if(!o.k&&owari(o))await finish(o);const D=st.D?.day===day?st.D:null;if(D){soroi(D);await pickToday(D);if(!D.k&&D.ready&&D.M.length&&owari(D))await finish(D)}}
    }catch(e){if(e.refused){st.rest=later(180);note(e.message+'。3時間休みます','stop')}else note(e.message,'stop')}
    finally{busy=false;persist()}
  }
  function status(){
    const day=dayOf(now()),L=list().filter(x=>x.date===day),live=L.filter(x=>Date.parse(x.close)>t()&&!x.done),mada=live.filter(x=>x.kouho),yet=mada.sort((a,b)=>a.close.localeCompare(b.close))[0],D=st.D?.day===day?st.D:null,next=live.filter(x=>!x.last&&!x.asa).sort((a,b)=>a.close.localeCompare(b.close))[0],of=D?D.M.reduce((a,m)=>a+races(m).length,0):0,got=D?D.ready?of:Object.keys(part.B[day]||{}).length:0;
    return {on:st.on,site:SITE,leadLast:lastMin(),asa:live.filter(x=>x.asa).map(x=>x.id),unsure:live.filter(x=>x.lastNg&&!x.kouho).map(x=>x.id),sure:live.filter(x=>x.last&&!x.lastNg).map(x=>x.id),noEx:live.filter(x=>x.noEx).map(x=>x.id),known:!!D,places:D?D.M.map(m=>m.venue):null,all:st.all?.day===day?st.all.n:null,yomi:D&&!D.ready&&D.M.length?{got,of}:null,races:L.filter(x=>x.first).length,left:live.length,kouho:mada.length,yet:yet?{n:mada.length,at:new Date(Math.max(t(),Date.parse(yet.close)-lastMin()*min)).toISOString(),race:yet.venue+yet.no+'R',close:yet.close}:null,next:next?{at:new Date(Math.max(t(),Date.parse(next.close)-lastMin()*min)).toISOString(),race:next.venue+next.no+'R'}:null,nextDay:null,
      study:null,count:used(),max:CFG.dailyMax,errors:st.errors.filter(e=>t()-Date.parse(e.at)<2*864e5),rest:st.rest&&Date.parse(st.rest)>t()?st.rest:null,ban:!!st.ban}}
  const quiet=(sec=120)=>{if(!st.on)return true;if(busy)return false;return !list().some(x=>!x.done&&!x.last&&!x.asa&&Date.parse(x.close)-min>t()&&Date.parse(x.close)-lastMin()*min-t()<sec*1e3)};
  const osusume=(n=6)=>list().filter(x=>x.kouho&&!x.done&&!x.last&&Date.parse(x.close)-min>t()).sort((a,b)=>a.close.localeCompare(b.close)).slice(0,n).map(x=>({id:x.id,venue:x.venue,round:x.no,close:x.close,at:new Date(Date.parse(x.close)-lastMin()*min).toISOString(),t:x.t||[]}));
  return {tick,status,quiet,samples,osusume,set(on){st.on=!!on;st.rest=null;persist();return status()},start(every=15e3){timer=setInterval(()=>tick().catch(e=>log('地方競馬：',e.message)),every);timer.unref?.();setTimeout(()=>tick().catch(()=>{}),8e3).unref?.()},stop(){clearInterval(timer)},_st:()=>st};
}
