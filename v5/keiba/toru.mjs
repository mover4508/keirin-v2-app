// 中央競馬の自動取得（6.55.0）：JRA公式ホームページだけ。入口の一覧から、書いてあるリンクだけをたどる（住所を自分で作らない）。
//  ・開催の無い日：朝に、出馬表の一覧を1回見るだけ
//  ・開催の日：朝に全レースの出馬表（36ページほど）→ 荒れそうな上位（3分の1、多くて18）を選ぶ → 締切の5分前に、馬体重・馬場・取消を見て決め直す → 発走のあとに結果（全レース。次の日からの手帳に使う）
//  ・はじめの1回だけ：結果の一覧に載っている分（直近2か月ほど）を読んで、学び始める
//  ・そのあと1回だけ（6.60.0）：公式が配っている「年度別全成績」のPDF（1年分、およそ290個）を取り、全部のレースで学び直す。取ったPDFは読んだらすぐ捨て、読んだ数だけを残す
//    6.67.0：そろったら、前の年の分も1回だけ足す（2年分。1日で取り終わる）。まだ出ていなかった最近の分（公式の成績は、開催から3週間ほどあとに出る）は、5日おきに見に行く
//  ・1回ごとに5秒以上あけ、1日400回まで。断られたら3時間休む。robots.txt を毎日見て、従う。オッズのページには行かない
import fs from 'node:fs';
import path from 'node:path';
import {writeAtomic} from '../store.mjs';
import {SITE,HOST,START,links,request,meetsOf,racesOf,parseCard,parseResult,resultOfK,readB,readK,packB,packK,allowed,isError} from './yomi.mjs';
import {closeOf,idOf} from './hontai.mjs';
import {parseNenkan,nenkanList,matomeru,tsunagu} from './nenkan.mjs';
import {tsukaikitta} from '../core/shirase.mjs';
import {kauText,SHIRASERU} from '../core/houshiki.mjs';
import zlib from 'node:zlib';
export const REV=1;
export const CFG={gap:5000,dailyMax:400,keep:800,again:5,agains:8,dame:8,nashi:30,last:5,after:14,perTick:5,share:1/3,cap:18,min:8,studyDays:3,tries:2,from:'07:00'};
const min=60e3,UA='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 keirin-yoso-personal';
const jst=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString(),dayOf=iso=>jst(iso).slice(0,10),hmOf=iso=>jst(iso).slice(11,16),keyOf=m=>m.day+'|'+m.code;
const REPORT='https://'+HOST+'/datafile/seiseki/report/',HV=2; // HV：年度別の成績の読み方の版（2＝方式ごとの払戻も残す。7.0.0）
const slim=h=>String(h).replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<style\b[\s\S]*?<\/style>/gi,'').replace(/\s{2,}/g,' ');
export function createToru({dir,kako,rec,settings=()=>({}),now=()=>new Date().toISOString(),fetchImpl=globalThis.fetch,log=()=>{},sleep=ms=>new Promise(r=>setTimeout(r,ms)),notify=()=>{},erabu=(L,n)=>[...L].sort((a,b)=>b.are-a.are).slice(0,n),asa=()=>true}){
  const FILE=path.join(dir,'toru.json'),TF=path.join(dir,'tochu.json'),SAMPLES=path.join(dir,'mihon');
  // S：結果の一覧にある開催（日付・場ごと。L＝各レースのリンク、n＝読めた数）。D：今日の出馬表。races：選んだレース。ng：読めなかった数
  const fresh=()=>({rev:REV,on:false,day:null,count:{day:null,n:0},errors:[],rest:null,row:0,netN:0,netRest:null,robots:{},ng:{},S:null,D:null,races:{},nextDay:null,Y:null});
  let st=(()=>{try{return {...fresh(),...JSON.parse(fs.readFileSync(FILE,'utf8'))}}catch{return fresh()}})(),part=(()=>{try{return JSON.parse(fs.readFileSync(TF,'utf8'))}catch{return {}}})(),busy=false,last=0,timer=null,card=null,wrote='';
  if(st.rev!==REV)st={...st,rev:REV,rest:null,row:0,errors:[],ng:{},S:null};
  if(!st.hou&&rec.hou?.()){st.hou=true;st.picked=null} // 7.0.0に替わった日：今日の残りのレースを、区分と方式の判別でやり直す
  const persist=()=>{try{const s=JSON.stringify(st);if(s!==wrote){writeAtomic(FILE,s);wrote=s}}catch(e){log('中央競馬：',e.message)}},savePart=()=>{try{writeAtomic(TF,JSON.stringify(part))}catch{}};
  const note=(text,key=null)=>{st.errors=[{at:now(),text,key},...st.errors.filter(e=>!key||e.key!==key)].slice(0,12);log('中央競馬：'+text)},clear=key=>{st.errors=st.errors.filter(e=>e.key!==key)};
  const t=()=>Date.parse(now()),later=m=>new Date(t()+m*min).toISOString(),due=x=>!x||Date.parse(x)<=t();
  // 見本：読めなかったページ（ng）と、はじめて読めたページ（ok。読み違いが無いかを作り手が確かめるため）。種類ごとに1つ。スマホと、本人の控えの中だけに置く
  function sample(name,data){try{fs.mkdirSync(SAMPLES,{recursive:true,mode:0o700});fs.writeFileSync(path.join(SAMPLES,name+'.json'),JSON.stringify({at:now(),...data}),{mode:0o600})}catch{}}
  const good=(kind,html)=>{if(!fs.existsSync(path.join(SAMPLES,'ok-'+kind+'.json')))sample('ok-'+kind,{text:slim(html).slice(0,250e3)})};
  const samples=()=>{try{const lim=t()-3*864e5;return fs.readdirSync(SAMPLES).filter(f=>/^(ng|ok)-[a-zA-Z]+\.json$/.test(f)&&fs.statSync(path.join(SAMPLES,f)).mtimeMs>lim).map(f=>({name:f,text:fs.readFileSync(path.join(SAMPLES,f),'utf8')}))}catch{return []}};
  const used=()=>st.count.day===dayOf(now())?st.count.n:0;
  async function get(url,{body=null,bin=false}={}){
    const day=dayOf(now());if(st.count.day!==day)st.count={day,n:0};
    if(st.count.n>=CFG.dailyMax)throw Object.assign(Error(tsukaikitta(CFG.dailyMax)),{stop:true});
    const wait=last+CFG.gap-Date.now();if(wait>0)await sleep(wait);last=Date.now();st.count.n++;
    const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),30e3);
    try{const res=await fetchImpl(url,{method:body?'POST':'GET',...(body?{body}:{}),redirect:'follow',signal:ctl.signal,headers:{'User-Agent':UA,'Accept-Language':'ja',...(body?{'Content-Type':'application/x-www-form-urlencoded'}:{})}});
      if(res.url&&!res.url.startsWith('https://'+HOST+'/'))throw Error('別のサイトへ移されました');
      if(res.status===429||res.status===403)throw Object.assign(Error('サイトに断られました（'+res.status+'）'),{stop:true,refused:true});
      if(!res.ok)throw Object.assign(Error('サイトの返事が '+res.status+' でした'),{http:res.status});
      const b=new Uint8Array(await res.arrayBuffer());if(b.length>5e6)throw Error('ページが大きすぎます');if(bin)return b;
      const cs=/charset=["']?([\w-]+)/i.exec(res.headers?.get?.('content-type')||'')?.[1]||/<meta[^>]+charset=["']?([\w-]+)/i.exec(new TextDecoder('latin1').decode(b.subarray(0,4096)))?.[1]||'shift_jis';
      try{return new TextDecoder(cs.toLowerCase()).decode(b)}catch{return new TextDecoder('shift_jis').decode(b)}}
    catch(e){if(e.name==='AbortError')throw Object.assign(Error('時間切れ'),{net:true});if(e.cause||/fetch failed|network/i.test(e.message))throw Object.assign(Error('つながりませんでした'),{net:true});throw e}finally{clearTimeout(to)}
  }
  async function may(url){
    const u=new URL(url),day=dayOf(now());let R=st.robots;
    if(R?.day!==day){let text='';try{text=await get('https://'+HOST+'/robots.txt')}catch(e){if(!e.http)throw e}if(/^\s*</.test(text))text='';R=st.robots={day,text:text.slice(0,20e3)}}
    if(!allowed(R.text,u.pathname+u.search))throw Object.assign(Error('サイトの決まり（robots.txt）で、機械で読まないように書いてある所なので、行きません'),{ban:true});
  }
  const open=async l=>{const r=request(l);await may(r.url);return get(r.url,{body:r.body})};
  const list=()=>Object.values(st.races),lastMin=()=>{const n=+settings().leadLast;return n>=2&&n<=10?n:CFG.last};
  function loadCard(day){if(card?.day===day)return card;if(!kako.has('B',day))return null;try{return card=readB(kako.get('B',day),day)}catch{return null}}
  const raceOf=x=>loadCard(x.date)?.places.find(p=>p.code===x.code)?.races.find(r=>r.no===x.no);
  // 一覧（S＝結果、D＝出馬表）。ボタンの値が変わっていたら、トップページから拾い直す
  // 同じ開催は1つに。開催日のページへのリンクが無く、レースのページへ直に行く形なら、その1つから入る
  const uniq=L=>{const m=new Map();for(const l of L)if(!m.has(keyOf(l)))m.set(keyOf(l),l);return [...m.values()]},small=l=>({page:l.page,cname:l.cname,...(l.post?{post:true}:{})});
  async function index(kind){
    const meets=(h,to)=>{const L=meetsOf(h,to);return uniq(L.length?L:meetsOf(h,kind==='S'?'sde':'dde'))};
    const k=kind==='S'?'sli':'dli',to=kind==='S'?'srl':'drl';let html=await open(st['go'+kind]||START[k]),L=meets(html,to);
    if(!L.length&&(isError(html)||kind==='S')){await may('https://'+HOST+'/');const l=links(await get('https://'+HOST+'/')).find(x=>x.kind===k);if(l&&l.cname!==(st['go'+kind]||START[k]).cname){st['go'+kind]=l;html=await open(l);L=meets(html,to)}}
    if(!L.length&&isError(html)){sample('ng-'+kind,{bad:'一覧が開けません',text:slim(html).slice(0,120e3)});throw Error('一覧が開けません')}
    if(L.length)good(kind,html);else if(!/開催|出馬表|レース結果/.test(html)){sample('ng-'+kind,{bad:'一覧の形がちがいます',text:slim(html).slice(0,120e3)});throw Error('一覧の形がちがいます')}
    return L;
  }
  async function seeS(){
    const L=await index('S'),day=dayOf(now()),old=new Map((st.S?.list||[]).map(m=>[keyOf(m),m]));st.S={at:now(),list:L.filter(m=>m.day<=day).map(m=>{const o=old.get(keyOf(m));return {code:m.code,venue:m.venue,day:m.day,kai:m.kai,nichi:m.nichi,link:small(m),L:o?.L||null,at:null,...(o?.w?{w:o.w}:{}),...(o?.repairNext?{repairNext:o.repairNext}:{})}})};st.sNext=later(20);
  }
  // 開催1つ分の、レースごとのリンク
  async function seeMeet(m,kind){const html=await open(m.link),L=racesOf(html,kind,m);m.at=now();if(!L.length){if(m.day<dayOf(now())||kind==='dde'){sample('ng-M'+kind,{bad:'レースのリンクが見つかりません',text:slim(html).slice(0,120e3)});throw Error('レースのリンクが見つかりません')}m.L=m.L||{};return}m.L=Object.fromEntries(L.map(l=>[l.no,small(l)]))}
  const partOf=m=>part[keyOf(m)]||(part[keyOf(m)]={}),tried=(m,no)=>st.ng[keyOf(m)+'|'+no]||0;
  // その開催の、まだ読んでいないレース（読めなかったものは2回まで）。今日の開催は、出馬表にある全レースが終わるまで「まだ」
  const lackOf=m=>{const P=partOf(m),n=m.day===dayOf(now())?(loadCard(m.day)?.places.find(p=>p.code===m.code)?.races||[]).map(r=>r.no):Object.keys(m.L||{}).map(Number);return n.filter(no=>!P[no]&&tried(m,no)<CFG.tries*(m.day===dayOf(now())?3:1))};
  const wholeDay=day=>{const M=(st.S?.list||[]).filter(m=>m.day===day);return M.length>0&&(day!==dayOf(now())||M.length>=(loadCard(day)?.places.length||1))&&M.every(m=>m.L&&Object.keys(m.L).length&&!lackOf(m).length)};
  async function readOfficial(m,no){
    const l=m.L[no],html=await open(l);let R;try{R=parseResult(html);if(R.day!==m.day||R.code!==m.code||R.no!==no)throw Error('別のレースのページです')}catch(e){sample('ng-result',{bad:e.message,text:slim(html).slice(0,200e3)});throw e}
    return {R,html};
  }
  async function seeRace(m,no){
    const {R,html}=await readOfficial(m,no);
    if(R.wait||resultOfK(R).state==='待ち'){const k=keyOf(m)+'|'+no;st.ng[k]=(st.ng[k]||0)+1;(m.w||(m.w={}))[no]=later(8);return}
    good('result',html);R.no=no;const id=idOf(m.day,m.venue,no),x=st.races[id];if(x){const out=await rec.kekka(id,resultOfK(R));if(out?.state==='待ち'){const k=keyOf(m)+'|'+no;st.ng[k]=(st.ng[k]||0)+1;(m.w||(m.w={}))[no]=later(8);return}x.done=true}partOf(m)[no]=R;savePart();
    if(wholeDay(m.day))finishDay(m.day);
  }
  // 通常の取得が終わった日も、本人の未照合記録だけは公式の一覧を再利用する。
  // 3時間に1回、直近7日まで。古い日別ファイルや手帳は書き換えない。
  const recent=(d,day)=>d<=day&&Date.parse(day)-Date.parse(d)<7*864e5;
  async function repairRace(m,no){const id=idOf(m.day,m.venue,no);(st.recheck||(st.recheck={}))[id]=later(180);
    const {R}=await readOfficial(m,no);if(R.wait||resultOfK(R).state==='待ち')return;
    const out=await rec.kekka(id,resultOfK(R));if(out?.state!=='待ち'&&st.races[id])st.races[id].done=true;
  }
  // 1日分がそろったら、まとめて置く（名前は入れない）。
  function finishDay(day){
    const M=st.S.list.filter(m=>m.day===day);kako.put('K',day,packK(day,M.map(m=>({code:m.code,venue:m.venue,kai:m.kai,nichi:m.nichi,races:Object.values(partOf(m)).filter(r=>r.boats?.length||r.void).sort((a,b)=>a.no-b.no)}))));for(const m of M){m.k=Object.keys(m.L||{}).length;m.L=null;delete part[keyOf(m)]}savePart();
  }
  // 学び始めたあと：古い日から順に、手帳へ
  async function toTecho(){for(const day of [...new Set((st.S?.list||[]).map(m=>m.day))].sort()){if(day<=(rec.lastDay()||''))continue;if(!kako.has('K',day)){if(wholeDay(day))finishDay(day);else break}await rec.seiseki(readK(kako.get('K',day),day))}}
  async function seeD(){
    const day=dayOf(now()),L=await index('D');st.nextDay=[...new Set(L.map(m=>m.day))].filter(d=>d>day).sort()[0]||null;const nx=L.find(m=>m.day===st.nextDay);
    st.D={day,known:true,next:nx?{...small(nx),day:nx.day,code:nx.code}:null,M:L.filter(m=>m.day===day).map(m=>({code:m.code,venue:m.venue,day,kai:m.kai,nichi:m.nichi,link:small(m),L:null,R:{},ng:{}}))};if(!st.D.M.length)log('中央競馬：今日の開催はありません');
  }
  async function seeCard(m,no){
    const html=await open(m.L[no]);let C;try{C=parseCard(html);if(!C.closed&&(C.day!==m.day||C.code!==m.code))throw Error('別のレースのページです')}catch(e){m.ng[no]=(m.ng[no]||0)+1;sample('ng-card',{bad:e.message,text:slim(html).slice(0,250e3)});throw e}
    if(!C.closed)good('card',html);C.no=no;m.R[no]=C;
    if(st.D.M.every(cardsDone)){kako.put('B',m.day,packB(m.day,st.D.M.map(x=>({code:x.code,venue:x.venue,kai:x.kai,nichi:x.nichi,races:Object.values(x.R).filter(r=>!r.closed).sort((a,b)=>a.no-b.no)}))));for(const x of st.D.M)x.R={};st.D.ready=true;card=null}
  }
  const cardLack=m=>m.L?Object.keys(m.L).map(Number).filter(no=>!m.R[no]&&(m.ng[no]||0)<CFG.tries):[],cardsDone=m=>!!m.L&&!cardLack(m).length;
  async function pickToday(day){
    const C=loadCard(day);if(!C||st.picked===day)return;
    // 7.0.0（利用者の決まり「見送りは無くなります」）：全部のレースを判別して記録し、どれも締切前に見直す
    if(rec.hou?.()){const L=await rec.asa(day,C);let n=0;for(const x of [...L].sort((a,b)=>a.close.localeCompare(b.close))){if(Date.parse(x.close)<=t())continue;st.races[x.id]={id:x.id,code:x.code,venue:x.venue,no:x.race.no,date:day,close:x.close,first:now(),...(Date.parse(x.close)-t()<CFG.min*min?{asa:true}:{})};n++}
      st.picked=day;st.all={day,n:C.places.reduce((a,p)=>a+p.races.length,0),venues:C.places.map(p=>p.venue)};log('中央競馬：'+st.all.n+'レースのうち、これから締め切る'+n+'レースを、区分と方式を判別して予想しました');return}
    const L=await rec.cards(day,C),top=erabu(L,Math.min(CFG.cap,Math.ceil(L.length*CFG.share))),sure=new Set(top.filter((_,i)=>asa(i)).map(x=>x.id));let n=0,k=0;
    for(const x of top.sort((a,b)=>a.close.localeCompare(b.close))){if(Date.parse(x.close)-t()<CFG.min*min)continue;
      // 朝に決めない候補（6.64.0）：記録には残さず、締切前に見きわめる
      if(!sure.has(x.id)){st.races[x.id]={id:x.id,code:x.code,venue:x.venue,no:x.race.no,date:day,close:x.close,kouho:true,t:x.t||[]};k++;continue}
      const out=await rec.yosou({day,venue:x.venue,race:x.race});if(out?.state!=='予想'&&out?.state!=='更新')continue;
      st.races[x.id]={id:x.id,code:x.code,venue:x.venue,no:x.race.no,date:day,close:x.close,first:now()};n++}
    st.picked=day;st.all={day,n:C.places.reduce((a,p)=>a+p.races.length,0),venues:C.places.map(p=>p.venue)};log('中央競馬：'+st.all.n+'レースから、買う'+n+'レースを選んで、予想しました'+(k?'。ほかに、締切前に見きわめる候補が'+k+'レース':''));
  }
  async function finalize(x){
    const race=raceOf(x),m=st.D?.day===x.date&&st.D.M.find(m=>m.code===x.code),l=m?.L?.[x.no];if(!race||!l){x.last=now();x.lastNg=true;return}
    const html=await open(l);let C;try{C=parseCard(html);if(C.closed)throw Error('出馬表の掲載が終わっています')}catch(e){sample('ng-last',{bad:e.message,text:slim(html).slice(0,250e3)});throw e}
    good('last',html);x.noEx=!C.riders.some(r=>r.bw>0);if(C.start)x.close=closeOf(x.date,C.start);if(t()>=Date.parse(x.close)){x.last=now();x.lastNg=true;return}
    const out=await rec.yosou({day:x.date,venue:x.venue,race,info:C,...(x.kouho?{kouho:true}:{})}),v=out?.race,T=v?.tickets||[];x.last=now();x.next=null;if(x.kouho){if(!T.length){x.done=true;return}x.kouho=false;x.first=now()}
    if(T.length&&!v.result&&!x.told&&!(v.hou&&v.stars<SHIRASERU)){notify('いま買えます：中央競馬 '+x.venue+x.no+'R','締切'+hmOf(x.close)+'・'+T.length+'点'+100*T.length+'円　'+kauText(v));x.told=true}
  }
  // 下見（6.56.0）：次の開催の出馬表がのったら、1レースだけ先に読んでみる。読めない所があれば、開催の日より前に分かる（はじめて読めるまで。1日1回・3日まで）
  const tested=()=>fs.existsSync(path.join(SAMPLES,'ok-card.json'));
  async function shitami(){
    const l=st.D.next;st.mae={day:dayOf(now()),n:(st.mae?.n||0)+1};let L=racesOf(await open(l),'dde',l);if(!L.length)return;const x=L.find(r=>r.no===8)||L.at(-1),html=await open(x);
    try{const C=parseCard(html);if(C.closed)return;if(C.day!==l.day)throw Error('別のレースのページです');good('card',html);log('中央競馬：次の開催（'+l.day.slice(5).replace('-','/')+'）の出馬表を1つ読めました（'+C.riders.length+'頭）')}
    catch(e){sample('ng-card',{bad:e.message,text:slim(html).slice(0,250e3)});throw Error('次の開催の出馬表を試しに読むと、'+e.message)}
  }
  // 1年分の成績（6.60.0、nenkan.mjs）。st.Y：list＝取るもの、ng＝読めなかった数、done＝まとめ終わった日時
  const NEN=path.join(dir,'nenkan'),nf=x=>path.join(NEN,x+'.br'),hasN=x=>fs.existsSync(nf(x)),yearLack=()=>(st.Y?.list||[]).filter(x=>!hasN(x)&&(st.Y.ng[x]||0)<CFG.tries),breath=()=>new Promise(r=>setImmediate(r));
  // 用の済んだ見本（6.68.0：地方競馬の下見の分も）は消す
  try{fs.rmSync(path.join(SAMPLES,'ok-pdf.json'),{force:true});fs.rmSync(path.join(dir,'shitami.json'),{force:true});if(fs.existsSync(SAMPLES))for(const f of fs.readdirSync(SAMPLES))if(/^(ok|ng)-t[A-Z]/.test(f))fs.rmSync(path.join(SAMPLES,f),{force:true})}catch{}
  async function seeYear(){
    let none=false;const y=d=>dayOf(new Date(t()-d*864e5).toISOString()).slice(0,4),L=[];for(const year of new Set([y(330),y(0)])){const url=REPORT+year+'.html';await may(url);let html='';try{html=await get(url)}catch(e){if(e.http===404){none=true;continue}throw e}L.push(...nenkanList(html,year))}
    if(!L.length){if(none){st.yNext=later(24*60);return}throw Error('年度別の成績の一覧が読めません')}fs.mkdirSync(NEN,{recursive:true,mode:0o700});st.Y={at:now(),list:L,ng:{},done:null};log('中央競馬：1年分の成績（'+L.length+'個）を取り始めます');
  }
  // 前の年の分（6.67.0）：一覧を足して、同じ取り方で集める。一覧が無ければ、あきらめる
  async function seeYear2(){
    const y=String(+(st.Y.list.map(x=>x.slice(0,4)).sort()[0]||dayOf(now()).slice(0,4))-1),url=REPORT+y+'.html';await may(url);let L=[];try{L=nenkanList(await get(url),y)}catch(e){if(e.http!==404)throw e}
    st.Y.two=y;if(!L.length)return;st.Y.list=[...L,...st.Y.list];st.Y.n2=L.length;st.Y.done=null;st.Y.row=st.Y.nai=0;log('中央競馬：前の年の成績（'+L.length+'個）も取り始めます');
  }
  async function seeYearOne(x){
    const url=REPORT+x.slice(0,4)+'/'+x+'.pdf';await may(url);const b=await get(url,{bin:true});let m;
    try{m=await parseNenkan(b,breath);if(m.races.length<6&&m.bad.length)throw Error(m.bad[0])}catch(e){if(b.length<1.2e6)sample('ng-pdf',{bad:e.message,url,b64:Buffer.from(b).toString('base64')});throw e}
    st.Y.row=st.Y.nai=0;m.hv=HV;if(m.bad.length)st.Y.bad=[...(st.Y.bad||[]),x+'：'+m.bad[0]].slice(-20);writeAtomic(nf(x),zlib.brotliCompressSync(Buffer.from(JSON.stringify(m)),{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:5}}));
  }
  // 取れなかったPDF（6.67.0）：まだ出ていないもの（404）は、すぐあきらめて、あとで（mada）見に行く。読めないものは2回まで。どちらも、続けて多すぎるときは、作りが変わったとみて、今回はやめる。
  //  ほかのページの失敗とはちがい、3時間休む数には入れない（前は、まだ出ていない分が6つ続くたびに休んで、先へ進めない作りだった）
  function dameYear(x,e){
    const nai=e.http===404;st.Y.ng[x]=(st.Y.ng[x]||0)+(nai?CFG.tries:1);const k=nai?'nai':'row';st.Y[k]=(st.Y[k]||0)+1;
    if(st.Y[k]>=(nai?CFG.nashi:CFG.dame)){st.Y[k]=0;for(const z of yearLack())st.Y.ng[z]=CFG.tries}return nai;
  }
  // そろったら、日ごとにまとめる。学び直しは、入れ物（fune/index.mjs）が、日数が増えたのを見て自動で行う
  async function yearDone(){
    if(!st.Y||st.Y.done||yearLack().length)return;const M=[];for(const x of st.Y.list)if(hasN(x))try{M.push(JSON.parse(zlib.brotliDecompressSync(fs.readFileSync(nf(x))).toString('utf8')));if(M.length%20===0)await breath()}catch{}
    const today=dayOf(now()),R=matomeru(M.filter(m=>m.day<today),kako);st.Y.done=now();st.Y.races=R.races;st.Y.again=later(CFG.again*24*60);st.tsunagi=null;log('中央競馬：1年分の成績がそろいました（'+R.days.length+'日・'+R.races+'レース）');
  }
  // 方式ごとの払戻（7.0.0）：前の版で読んだ年度別の成績には、3連複の払戻しか残していない。もう一度、1日の上限の残りで取り直す（新しい年から。読み直すまでは、今ある成績をそのまま使う）
  function yominaosu(){
    if(!st.Y||st.Y.hv===HV)return;const L=(st.Y.list||[]).filter(hasN);let n=0;for(const x of L){let m=null;try{m=JSON.parse(zlib.brotliDecompressSync(fs.readFileSync(nf(x))).toString('utf8'))}catch{}if(m?.hv===HV)continue;try{fs.rmSync(nf(x),{force:true});n++}catch{}delete st.Y.ng[x]}
    st.Y.hv=HV;if(!n)return;st.Y.yn=n;st.Y.list=[...st.Y.list].sort((a,b)=>b.slice(0,4)-a.slice(0,4));st.Y.row=st.Y.nai=0;st.Y.done=null;st.Y.nth=0;log('中央競馬：年度別の成績（'+n+'個）を、単勝・複勝・ワイドなどの払戻も入れて、読み直します');
  }
  // まだ出ていなかった分だけを、間をあけて見に行く。st.Y.nth：何回目か
  function mada(){
    const Y_=st.Y;if(!Y_?.done||!Y_.two||(Y_.nth||0)>=CFG.agains||!due(Y_.again))return;const L=Y_.list.filter(x=>!hasN(x)&&x.slice(0,4)>=dayOf(new Date(t()-60*864e5).toISOString()).slice(0,4));Y_.again=later(CFG.again*24*60);if(!L.length)return;
    Y_.nth=(Y_.nth||0)+1;for(const x of L)delete Y_.ng[x];Y_.done=null;log('中央競馬：まだ出ていなかった成績（'+L.length+'個）を、もう一度見に行きます');
  }
  // 学び直しの前の用意（6.67.0）：前の走りとつながっていない日をつなぐ。1回だけ（年度別の成績が増えたら、もう1回）
  async function junbi(){if(st.tsunagi)return;const n=await tsunagu(kako,breath);st.tsunagi=now();persist();if(n)log('中央競馬：前の走りとつながっていなかった'+n+'頭を、つなぎました')}
  function jobs(){
    const day=dayOf(now()),h=hmOf(now()),ready=rec.ready(),out=[],D=st.D?.day===day?st.D:null,S=st.S?.list||[],busyDay=!!D?.M.length;
    if(h>=CFG.from&&h<'17:30'&&!D&&due(st.dNext))out.push({kind:'D',rank:2,due:0});
    if(ready&&D&&!D.ready&&!st.ban)for(const m of D.M){if(!m.L){if(due(m.next)&&(m.bad||0)<4)out.push({kind:'dmeet',rank:2,due:1,m})}else for(const no of cardLack(m))out.push({kind:'card',rank:2,due:2+no,m,no})}
    for(const x of list()){if(x.kouho&&!x.done&&(x.last||x.date!==day||t()>=Date.parse(x.close)-min))x.done=true;if(x.done||x.last||x.asa||x.date!==day)continue;const c=Date.parse(x.close);if(t()<c-min&&t()>=c-lastMin()*min&&due(x.next)&&!st.ban)out.push({kind:'last',rank:0,due:c,x})}
    if(st.ban)return out;
    // 結果：今日の終わったレースと、まだ手帳に無い日。買ったレースを先に
    const C=loadCard(day),ended=m=>(C?.places.find(p=>p.code===m.code)?.races||[]).filter(r=>r.start&&t()>=Date.parse(closeOf(day,r.start))+(CFG.after+2)*min).map(r=>r.no),want=ready&&rec.lastDay()?S.filter(m=>m.day>rec.lastDay()):S;
    const today=S.filter(m=>m.day===day),any=C?.places.some(p=>ended(p).length);
    // 一覧を見る：学び始め・今日の結果が出始めた・前の開催日の結果がまだ
    const older=ready&&kako.list('B').filter(d=>d<day&&d>(rec.lastDay()||'')&&!S.some(m=>m.day===d)).length;
    if((!S.length&&(!ready||!rec.lastDay())||any&&today.length<C.places.length||older)&&due(st.sNext))out.push({kind:'S',rank:3,due:0});
    const pending=new Set(rec.pending?.()||[]);
    if(pending.size&&due(st.sNext)&&[...pending].some(id=>{const [d,v]=id.split('|');return recent(d,day)&&!S.some(m=>m.day===d&&m.venue===v)}))out.push({kind:'S',rank:3,due:0});
    // 学び始めと1年分の成績は、今日のレースの分（150回）を残して進める。開催があるかをまだ調べていない間（朝7時より前など。6.66.1）も残す。
    //  前は、開催の日の夜中に1年分を取り始めると、朝までに今日の分を使い切って、その日の予想ができなくなる作りだった
    const room=used()<CFG.dailyMax-((busyDay||!D)&&h<'17:30'?150:0);
    for(const m of want){const now_=m.day===day;if(kako.has('K',m.day))continue;if(!now_&&(!room||m.bad>=3))continue;
      if(now_){const E=ended(m).filter(no=>lackOf(m).includes(no)&&due(m.w?.[no]));if(!E.length)continue;const have=E.filter(no=>m.L?.[no]);if(have.length<E.length&&(!m.at||t()-Date.parse(m.at)>=8*min))out.push({kind:'smeet',rank:3,due:1,m});for(const no of have)out.push({kind:'race',rank:st.races[idOf(day,m.venue,no)]?3:4,due:no,m,no})}
      else if(!m.L){if(due(m.next))out.push({kind:'smeet',rank:5,due:-Date.parse(m.day),m})}else for(const no of lackOf(m).filter(no=>due(m.w?.[no])))out.push({kind:'race',rank:5,due:-Date.parse(m.day)+no,m,no})}
    if(ready&&room&&pending.size)for(const m of S.filter(m=>recent(m.day,day))){
      const nos=[...pending].filter(id=>id.startsWith(m.day+'|'+m.venue+'|')&&due(st.recheck?.[id])).map(id=>+id.split('|').at(-1)).filter(no=>Number.isInteger(no)&&no>=1&&no<=12&&(kako.has('K',m.day)||m.day<=(rec.lastDay()||'')||tried(m,no)>=CFG.tries*(m.day===day?3:1)));
      if(!nos.length)continue;
      if(nos.some(no=>!m.L?.[no])&&due(m.repairNext))out.push({kind:'repairMeet',rank:4,due:0,m});
      for(const no of nos.filter(no=>m.L?.[no]))out.push({kind:'repairRace',rank:4,due:no,m,no});
    }
    if(ready&&D?.next&&!tested()&&st.mae?.day!==day&&(st.mae?.n||0)<3)out.push({kind:'mae',rank:3,due:9});
    // 1年分の成績：ほかの用事が済んだあとに、1日の上限の残りで
    if(ready&&rec.lastDay()&&room&&used()<CFG.dailyMax-5&&due(st.yNext)){if(!st.Y)out.push({kind:'year',rank:6,due:0});else if(!st.Y.done)yearLack().slice(0,CFG.perTick).forEach((x,i)=>out.push({kind:'pdf',rank:6,due:1+i,f:x}));else if(!st.Y.two)out.push({kind:'year2',rank:6,due:0})}
    return out.sort((a,b)=>a.rank-b.rank||a.due-b.due);
  }
  const NAME={repairMeet:'未照合の一覧',repairRace:'未照合の結果',S:'結果の一覧',D:'出馬表の一覧',dmeet:'出馬表のレースの一覧',smeet:'結果のレースの一覧',card:'出馬表',last:'締切前の出馬表',race:'結果',mae:'出馬表の下見',year:'1年分の成績の一覧',year2:'前の年の成績の一覧',pdf:'年度別の成績'};
  const label=j=>(j.x?j.x.venue+j.x.no+'R の':j.m?j.m.day.slice(5).replace('-','/')+' '+j.m.venue+(j.no?j.no+'R':'')+' の':'')+NAME[j.kind]+(j.f?'（'+j.f+'）':'');
  async function tick(){
    if(!st.on||busy||!due(st.rest)||!due(st.netRest))return;busy=true;
    try{
      await rec.recoverCached?.();
      const day=dayOf(now());if(st.day!==day){st.day=day;for(const id of Object.keys(st.recheck||{}))if(!recent(id.slice(0,10),day))delete st.recheck[id];st.ban=false;st.dNext=st.sNext=null;card=null;if(st.D?.day!==day)st.D=null;kako.clean(day,CFG.keep);const old=new Date(Date.parse(day)-3*864e5).toISOString().slice(0,10);for(const [id,x] of Object.entries(st.races))if(x.date<old)delete st.races[id];for(const k of Object.keys(st.ng))if(k<new Date(Date.parse(day)-60*864e5).toISOString().slice(0,10))delete st.ng[k];if(rec.ready())for(const k of Object.keys(part))if(k.slice(0,10)<=(rec.lastDay()||''))delete part[k]}
      let n=0;for(const j of jobs()){if(n++>=CFG.perTick)break;const {x,m,no}=j;if(m&&no&&!m.L?.[no])continue;
        try{
          if(j.kind==='D')await seeD();else if(j.kind==='S')await seeS();else if(j.kind==='dmeet')await seeMeet(m,'dde');else if(j.kind==='smeet')await seeMeet(m,'sde');else if(j.kind==='repairMeet'){m.repairNext=later(180);await seeMeet(m,'sde')}else if(j.kind==='repairRace')await repairRace(m,no);else if(j.kind==='card')await seeCard(m,no);else if(j.kind==='last')await finalize(x);else if(j.kind==='year')await seeYear();else if(j.kind==='year2')await seeYear2();else if(j.kind==='pdf')await seeYearOne(j.f);else if(j.kind==='mae')await shitami();else await seeRace(m,no);
          clear(j.kind);clear('net');st.row=0;st.netN=0;st.netRest=null;if(['D','S','smeet','dmeet','repairMeet'].includes(j.kind))break}
        catch(e){if(e.stop)throw e;
          if(e.ban){st.ban=true;note(e.message,'ban');break}
          if(e.net){st.netRest=later(Math.min(8,2**st.netN++));note('サイトにつながりません。'+hmOf(st.netRest)+'に、もう一度試します','net');if(x&&Date.parse(x.close)-t()<2.5*min){x.last=now();x.lastNg=true}break}
          if(j.kind==='year'||j.kind==='year2')st.yNext=later(60);else if(j.kind==='pdf'){if(!dameYear(j.f,e))note(label(j)+'：'+e.message,'pdf');continue}
          if(j.kind==='D')st.dNext=later(30);else if(j.kind==='S')st.sNext=later(30);else if(m&&!no){m.bad=(m.bad||0)+1;m.next=later(20)}
          else if(j.kind==='last'){x.fails=(x.fails||0)+1;if(x.fails>=2||Date.parse(x.close)-t()<2.5*min){x.last=now();x.lastNg=true}else x.next=later(1)}
          else if(j.kind==='race'){const k=keyOf(m)+'|'+no;st.ng[k]=(st.ng[k]||0)+1;(m.w||(m.w={}))[no]=later(8)}
          note(label(j)+'：'+e.message,j.kind);if(++st.row>=6){st.row=0;st.rest=later(180);note('続けて読み取れないので、3時間休みます（見本を残しました）','stop');break}}}
      if(!st.rest||due(st.rest)){
        // 学び始め：一覧にある過去の日が、そろったら計算する
        if((!rec.ready()||!rec.lastDay())&&st.S){const past=[...new Set(st.S.list.filter(m=>m.day<day).map(m=>m.day))].sort(),open_=past.filter(d=>!kako.has('K',d)&&!st.S.list.filter(m=>m.day===d).every(m=>m.bad>=3||m.L&&!lackOf(m).length));
          for(const d of past)if(!kako.has('K',d)&&!open_.includes(d))finishDay(d);
          if(past.length&&!open_.length){const days=kako.list('K').filter(d=>d<day);if(days.length<CFG.studyDays||!await rec.study(days))throw Object.assign(Error('過去の成績が足りず、学び始められませんでした'),{refused:true})}}
        else if(rec.ready())await toTecho();
        yominaosu();await yearDone();mada();
        if(rec.ready())await pickToday(day)}
    }catch(e){if(e.refused){st.rest=later(180);note(e.message+'。3時間休みます','stop')}else note(e.message,'stop')}
    finally{busy=false;persist()}
  }
  function status(){
    const day=dayOf(now()),L=list().filter(x=>x.date===day),live=L.filter(x=>Date.parse(x.close)>t()&&!x.done),mada=live.filter(x=>x.kouho),yet=mada.sort((a,b)=>a.close.localeCompare(b.close))[0],D=st.D?.day===day?st.D:null,next=live.filter(x=>!x.last&&!x.asa).sort((a,b)=>a.close.localeCompare(b.close))[0],P=(st.S?.list||[]).filter(m=>m.day<day),of=P.reduce((a,m)=>a+(m.k||(m.L?Object.keys(m.L).length:12)),0),got=P.reduce((a,m)=>a+(kako.has('K',m.day)?m.k||12:Object.keys(part[keyOf(m)]||{}).length),0);
    return {on:st.on,site:SITE,leadLast:lastMin(),asa:live.filter(x=>x.asa).map(x=>x.id),unsure:live.filter(x=>x.lastNg&&!x.kouho).map(x=>x.id),sure:live.filter(x=>x.last&&!x.lastNg).map(x=>x.id),noEx:live.filter(x=>x.noEx).map(x=>x.id),known:!!D,places:st.all?.day===day?st.all.venues:D?D.M.map(m=>m.venue):null,all:st.all?.day===day?st.all.n:null,races:L.filter(x=>x.first).length,left:live.length,kouho:mada.length,yet:yet?{n:mada.length,at:new Date(Math.max(t(),Date.parse(yet.close)-lastMin()*min)).toISOString(),race:yet.venue+yet.no+'R',close:yet.close}:null,next:next?{at:new Date(Math.max(t(),Date.parse(next.close)-lastMin()*min)).toISOString(),race:next.venue+next.no+'R'}:null,nextDay:st.nextDay&&st.nextDay>day?st.nextDay:null,
      study:rec.ready()&&rec.lastDay()?null:{got,of,days:new Set(P.map(m=>m.day)).size},count:used(),max:CFG.dailyMax,year:st.Y&&!st.Y.done&&!st.Y.nth?((of,lack)=>({got:Math.max(0,of-lack),of,...(st.Y.n2&&!st.Y.yn?{two:st.Y.two}:{}),...(st.Y.yn?{harai:true}:{})}))(st.Y.yn?st.Y.list.length:st.Y.n2||st.Y.list.length,yearLack().length):st.Y?{done:st.Y.done||st.Y.at,of:st.Y.list.length,races:st.Y.races,ng:Object.keys(st.Y.ng).length,bad:st.Y.bad||[]}:null,errors:st.errors.filter(e=>t()-Date.parse(e.at)<2*864e5),rest:st.rest&&Date.parse(st.rest)>t()?st.rest:null,ban:!!st.ban}}
  const quiet=(sec=120)=>{if(!st.on)return true;if(busy)return false;return !list().some(x=>!x.done&&!x.last&&!x.asa&&Date.parse(x.close)-min>t()&&Date.parse(x.close)-lastMin()*min-t()<sec*1e3)};
  const osusume=(n=6)=>list().filter(x=>x.kouho&&!x.done&&!x.last&&Date.parse(x.close)-min>t()).sort((a,b)=>a.close.localeCompare(b.close)).slice(0,n).map(x=>({id:x.id,venue:x.venue,round:x.no,close:x.close,at:new Date(Date.parse(x.close)-lastMin()*min).toISOString(),t:x.t||[]}));
  // 学ぶ材料の版（7.0.0）：年度別の成績の払戻がそろったら変わる。変わったら、腕試しと学び直しをもう一度行う
  const zaiId=()=>st.Y?.hv===HV&&st.Y.done?'払戻'+HV+'・'+st.Y.races:null;
  return {tick,status,quiet,samples,osusume,junbi,zaiId,set(on){st.on=!!on;st.rest=null;persist();return status()},start(every=30e3){timer=setInterval(()=>tick().catch(e=>log('中央競馬：',e.message)),every);timer.unref?.();setTimeout(()=>tick().catch(()=>{}),25e3).unref?.()},stop(){clearInterval(timer)},_st:()=>st,_jobs:jobs,idOf};
}
