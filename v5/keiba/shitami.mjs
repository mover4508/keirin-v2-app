// 地方競馬の下見（6.67.0）：地方競馬（全15場）を足すために、本物のページの形を、10ページほどだけ見本に取る。1回きりで、予想には使わない
//  行き先は楽天競馬だけ（地方競馬の全場の出馬表・結果・払戻がある）。robots.txt は「1分に1回まで」と決めていて、出馬表・結果のページは断っていない（2026-12-30に確かめた）。
//  地方競馬の公式サイト（keiba.go.jp）は、レースのページを機械で読むことを robots.txt で断っているので、行かない
//  見本は、スマホと、本人の控え（中央競馬の控えの「見本」）の中だけに置く。中央競馬の自動取得を入れている人だけが対象
import fs from 'node:fs';
import path from 'node:path';
import {writeAtomic} from '../store.mjs';
import {allowed} from './yomi.mjs';
export const SITE='楽天競馬',HOST='keiba.rakuten.co.jp',GAP=61e3,MAX=16;
const UA='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 keirin-yoso-personal';
const jst=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString().slice(0,10),mae=d=>new Date(Date.parse(d)-864e5).toISOString().slice(0,10);
const slim=h=>String(h).replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<style\b[\s\S]*?<\/style>/gi,'').replace(/\s{2,}/g,' ');
export const dayURL=(day,kind='race_card')=>'/'+kind+'/list/RACEID/'+day.replace(/-/g,'')+'0000000000';
// その日の場ごとの番号（日付8桁＋場4桁＋回2桁＋日2桁＋レース2桁）。場ごとに1つ
export function basho(html,day){const d=day.replace(/-/g,''),m=new Map();for(const [,id] of String(html).matchAll(/RACEID\/(\d{18})/g))if(id.startsWith(d)&&id.slice(8,12)!=='0000'&&!m.has(id.slice(8,12)))m.set(id.slice(8,12),id.slice(0,16));return [...m.values()]}
const ban=L=>L.find(x=>x.slice(8,12)==='0304'),hira=L=>L.find(x=>x.slice(8,12)==='2015')||L.find(x=>x.slice(8,12)!=='0304');
// 1ページずつの予定：[見本の名前, 住所（前のページで分かった番号から作る。無ければ飛ばす）]
const PLAN=[
  ['tDay',s=>dayURL(s.day)],['tBa',s=>hira(s.L)&&'/race_card/list/RACEID/'+hira(s.L)+'00'],['tCard',s=>hira(s.L)&&'/race_card/list/RACEID/'+hira(s.L)+'08'],['tBan',s=>ban(s.L)&&'/race_card/list/RACEID/'+ban(s.L)+'08'],
  ['tMaeday',s=>dayURL(mae(s.day))],['tKekka',s=>hira(s.P)&&'/race_performance/list/RACEID/'+hira(s.P)+'08'],['tBankekka',s=>ban(s.P)&&'/race_performance/list/RACEID/'+ban(s.P)+'08'],['tHarai',s=>hira(s.P)&&'/race_dividend/list/RACEID/'+hira(s.P)+'00'],
  ['tMaecard',s=>hira(s.P)&&'/race_card/list/RACEID/'+hira(s.P)+'08'],['tZenkekka',s=>hira(s.P)&&'/race_performance/list/RACEID/'+hira(s.P)+'00'],['tUma',s=>s.uma&&'/horse_detail/detail/HORSEID/'+s.uma],
];
export function createShitami({dir,on=()=>false,now=()=>new Date().toISOString(),fetchImpl=globalThis.fetch,log=()=>{}}){
  const FILE=path.join(dir,'shitami.json'),TMP=path.join(dir,'shitami'),OUT=path.join(dir,'mihon');
  let st=(()=>{try{return JSON.parse(fs.readFileSync(FILE,'utf8'))}catch{return {i:-1,n:0,fails:0,next:null,done:null,L:[],P:[]}}})(),busy=false,timer=null;
  const save=()=>{try{fs.mkdirSync(dir,{recursive:true,mode:0o700});writeAtomic(FILE,JSON.stringify(st))}catch(e){log('地方競馬の下見：',e.message)}},t=()=>Date.parse(now());
  const keep=(name,data)=>{fs.mkdirSync(TMP,{recursive:true,mode:0o700});fs.writeFileSync(path.join(TMP,name+'.json'),JSON.stringify({at:now(),...data}),{mode:0o600})};
  // 取り終わったら（やめたときも）、見本をまとめて置く。控えには、次の回に一緒に入る
  function finish(text){try{fs.mkdirSync(OUT,{recursive:true,mode:0o700});for(const f of fs.existsSync(TMP)?fs.readdirSync(TMP):[])fs.renameSync(path.join(TMP,f),path.join(OUT,f));fs.rmSync(TMP,{recursive:true,force:true})}catch(e){log('地方競馬の下見：',e.message)}st.done=now();st.text=text;log('地方競馬の下見：'+text)}
  async function get(p){
    st.n++;const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),30e3);
    try{const res=await fetchImpl('https://'+HOST+p,{redirect:'follow',signal:ctl.signal,headers:{'User-Agent':UA,'Accept-Language':'ja'}});
      if(res.url&&!res.url.startsWith('https://'+HOST+'/'))throw Error('別のサイトへ移されました');if(res.status===429||res.status===403)throw Object.assign(Error('サイトに断られました（'+res.status+'）'),{stop:true});
      if(!res.ok)throw Object.assign(Error('サイトの返事が '+res.status+' でした'),{http:res.status});const b=new Uint8Array(await res.arrayBuffer());if(b.length>5e6)throw Error('ページが大きすぎます');return new TextDecoder().decode(b)}finally{clearTimeout(to)}
  }
  // 1回に1ページ。前の1ページから、1分以上あける
  async function tick(){
    if(st.done||busy||!on()||st.next&&t()<Date.parse(st.next))return;busy=true;
    try{
      st.next=new Date(t()+GAP).toISOString();save();
      if(st.n>=MAX)return finish('予定の回数を使い切ったので、終わりました');
      if(st.i<0){let text='';try{text=await get('/robots.txt')}catch(e){if(!e.http)throw e}if(/^\s*</.test(text))text='';keep('ok-tRobots',{text:text.slice(0,20e3)});if(!['race_card','race_performance','race_dividend'].every(k=>allowed(text,'/'+k+'/list/RACEID/202612302015140508')))return finish('サイトの決まり（robots.txt）で断られているので、行きません');st.day=jst(now());st.robots=text.slice(0,20e3);st.i=0;return}
      let p=null;while(st.i<PLAN.length&&!(p=PLAN[st.i][1](st)))st.i++;if(!p)return finish((st.L.length?'':'今日の開催が見つからず、')+st.n+'ページの見本を取りました');
      const name=PLAN[st.i][0];if(!allowed(st.robots,p)){st.i++;return}
      let html;try{html=await get(p)}catch(e){if(e.http){keep('ng-'+name,{bad:e.message,url:p});st.i++;return}throw e}
      keep('ok-'+name,{url:p,text:slim(html).slice(0,300e3)});if(name==='tDay')st.L=basho(html,st.day);if(name==='tMaeday')st.P=basho(html,mae(st.day));if(name==='tCard')st.uma=/HORSEID\/(\d{6,12})/.exec(html)?.[1]||null;st.i++;st.fails=0;
    }catch(e){if(e.stop||++st.fails>=4)finish(e.message+'。ここまでで終わります');else{st.next=new Date(t()+10*60e3).toISOString();log('地方競馬の下見：'+e.message+'。10分後に、もう一度試します')}}
    finally{busy=false;save()}
  }
  return {tick,status:()=>({...st,robots:undefined}),start(every=20e3){if(st.done)return;timer=setInterval(()=>{tick().catch(e=>log('地方競馬の下見：',e.message));if(st.done)clearInterval(timer)},every);timer.unref?.()},stop(){clearInterval(timer)}};
}
