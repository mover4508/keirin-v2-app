// ほかのサイトも見る（6.48.0）：いつ、何を取りに行くか。読み取りは core/netkeirin.mjs。
//  ・競輪の自動取得（fetcher.mjs）が「入」で、手のあいた時だけ。締切が近いレースから、1レースに1回・3ページ
//  ・取れなくても、読めなくても、予想は止めない（その材料が「なし」になるだけ）
//  ・相手に負担をかけない：間隔4秒以上、1日400回まで。続けて6回つながらなければ3時間休む。断られたら（401・403・429・503）、その日はもう行かない
import fs from 'node:fs';
import path from 'node:path';
import {NK,NK_READ,nkId,nkURL} from './core/netkeirin.mjs';
import {decode} from './core/kdreams.mjs';

export const HOKA=Object.freeze({gap:4000,day:400,limit:12e3,bad:6,rest:180,ahead:240,tries:2,max:4e6});
export const REV=2; // 読み取りを変えたら上げる（前の版で読めなかったレースを、取り直す）
const NAME={taisen:'対戦表',shutsuba:'記者の順位',data:'位置ごとの勝率'};
const min=60e3,jst=iso=>new Date(Date.parse(iso)+9*36e5).toISOString().slice(0,10);
const HOST_OK=u=>{try{const x=new URL(u);return x.protocol==='https:'&&x.hostname==='keirin.netkeiba.com'}catch{return false}};
const UA='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 keirin-yoso-personal';

export function createHoka({home,now=()=>new Date().toISOString(),fetchImpl=globalThis.fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms)),log=()=>{},sample=()=>{}}){
  const FILE=path.join(home,'hoka.json');let st={rev:REV,count:{day:null,n:0},rest:null,bad:0,races:{},ng:{},last:null},lastReq=0;
  try{const s=JSON.parse(fs.readFileSync(FILE,'utf8'));if(s&&typeof s==='object')st={...st,...s}}catch{}
  if(st.rev!==REV){for(const x of Object.values(st.races))if(!x.done||x.ng)Object.assign(x,{n:0,done:false,ng:null});st.rev=REV;st.ng={};st.rest=null;st.bad=0}
  const persist=()=>{try{const t=FILE+'.tmp';fs.writeFileSync(t,JSON.stringify(st));fs.renameSync(t,FILE)}catch(e){log('ほかのサイト：',e.message)}};
  const t=()=>Date.parse(now()),resting=()=>!!st.rest&&Date.parse(st.rest.until)>t();
  function restUntil(ms,why){st.rest={until:new Date(ms).toISOString(),why};log('ほかのサイト：'+why)}
  const tomorrow=()=>Date.parse(jst(now())+'T00:00:00+09:00')+864e5;
  async function get(url){
    const day=jst(now());if(st.count.day!==day)st.count={day,n:0};
    if(st.count.n>=HOKA.day)throw Object.assign(Error('今日の上限（'+HOKA.day+'回）'),{stop:true});
    const w=lastReq+HOKA.gap-Date.now();if(w>0)await sleep(w);lastReq=Date.now();st.count.n++;
    const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),HOKA.limit);
    try{
      const res=await fetchImpl(url,{headers:{'User-Agent':UA,'Accept':'text/html,application/xhtml+xml','Accept-Language':'ja'},redirect:'follow',signal:ctl.signal});
      if([401,403,429,503].includes(res.status)){restUntil(tomorrow(),'断られたので、今日はもう見に行きません（'+res.status+'）');throw Object.assign(Error('断られました（'+res.status+'）'),{stop:true})}
      if(!res.ok)throw Object.assign(Error('ページを取れません（'+res.status+'）'),{net:true});
      if(res.url&&!HOST_OK(res.url))throw Error('別のサイトへ移されたので、読みませんでした');
      const buf=await res.arrayBuffer();if(buf.byteLength>HOKA.max)throw Error('ページが大きすぎます');
      const ct=res.headers?.get?.('content-type')||'',cs=/charset=([\w-]+)/i.exec(ct)?.[1]||/<meta[^>]+charset=["']?([\w-]+)/i.exec(new TextDecoder('utf-8').decode(buf.slice(0,4096)))?.[1]||'utf-8';
      st.bad=0;try{return new TextDecoder(cs.toLowerCase()).decode(buf)}catch{return new TextDecoder('utf-8').decode(buf)}
    }catch(e){if(!e.stop&&(e.net||e.name==='AbortError'||e instanceof TypeError)){e.net=true;if(++st.bad>=HOKA.bad){st.bad=0;restUntil(t()+HOKA.rest*min,'続けてつながらないので、3時間休みます')}}throw e}
    finally{clearTimeout(to)}
  }
  // 見本：読めなかったページの、表のあたりだけ（次の版で直すため。1日に1種類1回）
  function keep(kind,id,html,why){const day=jst(now());if(st.ng[kind]===day)return;st.ng[kind]=day;const s=String(html).replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<style\b[\s\S]*?<\/style>/gi,'').replace(/\s{2,}/g,' '),i=Math.max(0,s.search(/<table/i)-1500);sample('nk'+kind,id,s.slice(i,i+40000),why)}
  const nameMap=riders=>new Map(riders.filter(x=>x.name).map(x=>[+x.n,x.name]));
  // 次に見るレース：今日の、これから締切のレース。締切が近い順。決め直しに間に合わないものは見ない
  //  回数の配分（6.54.0）：12/28は、108レースの日に17時で384回を使い切りかけ、夜のレースの分が残らなかった。
  //  ・まだ1回も見ていないレースの分（3回ずつ）を先に取っておき、取り直しは余った回数だけで行う
  //  ・それでも足りない日は、買うことになりそうなレース（buy(x)＝いまの予想が「荒れ」）だけを見る
  function next(races,cfg,buy=null){
    if(resting()||(st.count.day===jst(now())&&st.count.n>HOKA.day-3))return null;const T=t(),left=HOKA.day-(st.count.day===jst(now())?st.count.n:0);
    const L=races.filter(x=>x.close&&!x.off&&!x.skip&&!x.updAt).map(x=>({x,left:(Date.parse(x.close)-T)/min,s:st.races[x.id]})).filter(o=>o.left>cfg.leadLast+2&&!o.s?.done&&(o.s?.n||0)<HOKA.tries),
      need=3*L.filter(o=>!o.s?.n).length,ok=o=>o.s?.n?left>=need+3:left>=need||!buy||buy(o.x);
    return L.filter(o=>o.left<=HOKA.ahead&&!(o.s?.next&&Date.parse(o.s.next)>T)&&ok(o)).sort((a,b)=>a.left-b.left)[0]?.x||null;
  }
  // 1レース分を取る。riders：出走表の選手（車番と名前。確かめるためだけに使う）
  async function take(x,riders){
    const names=nameMap(riders),girls=riders.length>0&&riders.every(r=>/^L/.test(r.cls||'')),d=decode(x.code),id=d&&nkId(x.date,d.jcd,x.round),s=st.races[x.id]||(st.races[x.id]={n:0,date:x.date});s.n++;st.last=now();
    if(!id||names.size<4){s.done=true;persist();return null}
    const v=s.v||{},ng=[];let net=false;
    try{for(const [kind,read] of Object.entries(NK_READ)){
      if(s.got?.includes(kind)||(kind==='data'&&girls))continue; // ガールズは並びが無いので、位置ごとの勝率も無い
      let html;try{html=await get(nkURL(kind,id))}catch(e){if(e.stop||resting())throw e;net=true;ng.push(NAME[kind]+'：'+(e.name==='AbortError'?'時間切れ':e instanceof TypeError?'つながりません':e.message));continue}
      try{const {map,wait}=read(html,names);for(const [n,o] of map)Object.assign(v[n]||(v[n]={}),o);if(wait)ng.push(NAME[kind]+'：'+wait);else s.got=[...(s.got||[]),kind]}catch(e){ng.push(NAME[kind]+'：'+e.message);keep(kind,x.id,html,e.message)}
    }}catch(e){net=true;ng.push(e.message)}
    s.v=v;s.ng=ng.length?ng:null;s.at=now();s.done=!ng.length||(!net&&s.n>=HOKA.tries);if(!s.done)s.next=new Date(t()+20*min).toISOString();
    persist();return v;
  }
  // 取れた材料を、出走表の選手に付ける（予想のたびに。無ければ何もしない）
  function attach(id,riders){
    const v=st.races[id]?.v;if(!v)return 0;let k=0;
    for(const r of riders){const a=v[r.n];if(!a||!Object.keys(a).length)continue;r.sz={...(r.sz||{}),...a};k++}
    return k;
  }
  function tidy(day){for(const [id,x] of Object.entries(st.races))if(!(x.date>=day))delete st.races[id]}
  // 画面に出す：今日、何レースぶん取れたか
  function status(){
    const day=jst(now()),L=Object.values(st.races).filter(x=>x.date===day),has=k=>L.filter(x=>x.got?.includes(k)).length,ng=L.filter(x=>x.ng?.length&&!/まだ出ていない/.test(x.ng.join())).sort((a,b)=>String(b.at).localeCompare(String(a.at)))[0];
    return {site:NK,races:L.filter(x=>x.got?.length).length,tried:L.length,taisen:has('taisen'),kisha:has('shutsuba'),ichi:has('data'),count:st.count.day===day?st.count.n:0,max:HOKA.day,rest:resting()?st.rest:null,why:ng?ng.ng[0]:null};
  }
  return {next,take,attach,tidy,status,_state:()=>st};
}
