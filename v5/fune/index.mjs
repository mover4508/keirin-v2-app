// 競艇版のまとめ役（6.53.0）：本体（hontai.mjs）・取りに行く段取り（toru.mjs）・学び始め（manabi.mjs）・手帳・控えをつなぐ。
//  記録の入れ物は fune フォルダ。オート（auto/index.mjs）と同じ形の受け渡しなので、サーバーと画面は同じ部品で扱える
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {writeAtomic} from '../store.mjs';
import {createHokan} from '../auto/index.mjs';
import {look} from '../core/brain.mjs';
import {ownAre} from '../core/policy.mjs';
import {TANE} from '../core/tane.mjs';
import {sumOf} from '../tane.mjs';
import {FuneSystem,funeState,toRace,idOf} from './hontai.mjs';
import {createKako,createTechoFile,study} from './manabi.mjs';
import {createToru,CFG} from './toru.mjs';
import {SITE,resultK} from './yomi.mjs';
export const DRIVE_NAME='keirin-v5_fune.json',PACK='keirin-fune-pack',FORMAT='keirin-fune';
const HERE=path.dirname(fileURLToPath(import.meta.url)),Z=zlib.constants;
export const pack=json=>JSON.stringify({format:PACK,説明:'競艇の予想の記録の控え。競輪の記録ではありません。アプリの「競艇」の画面から戻せます。中身（data）は、brotli で縮めて base64 にしたもの。',at:json.at,events:json.予想.events.length,要約:json.要約,
  data:zlib.brotliCompressSync(Buffer.from(JSON.stringify(json)),{params:{[Z.BROTLI_PARAM_QUALITY]:6,[Z.BROTLI_PARAM_LGWIN]:24,[Z.BROTLI_PARAM_MODE]:Z.BROTLI_MODE_TEXT}}).toString('base64')});
export const unpackFune=j=>j?.format===PACK?JSON.parse(zlib.brotliDecompressSync(Buffer.from(String(j.data),'base64'),{maxOutputLength:800e6}).toString('utf8')):j;
export function createFune({home,now,log=()=>{},send=null,after=()=>{},shared=null,notify=()=>{},settings=()=>({}),run=async fn=>fn(),fetchImpl,sleep,days,every=12*3600e3}){
  const dir=path.join(home,'fune');fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const TF=path.join(dir,'tane.json'),SENT=path.join(dir,'okutta.json'),st={local:null,drive:null,error:null,sentN:0,kinds:''};
  // 学び始めの数値（このスマホで作ったもの）。記録の最初の出来事に、番号と指紋を残してある
  const putTane=T=>{if(T?.format==='keirin-tane'&&T.sport==='fune'&&sumOf(T)===T.sum){TANE.set(T.id,T);return true}return false};
  try{if(!putTane(JSON.parse(fs.readFileSync(TF,'utf8'))))log('競艇：学び始めの数値の中身が合いません')}catch{}
  const kako=createKako(dir),TFile=createTechoFile(dir),H=createHokan(dir,{now,log,Kind:FuneSystem,empty:funeState,name:'競艇',src:HERE});let sys=H.load(),techo=TFile.load(),prog=null;
  try{Object.assign(st,JSON.parse(fs.readFileSync(SENT,'utf8')))}catch{}
  const breath=()=>new Promise(r=>setImmediate(r));
  const rec={
    ready:()=>!!sys.taneEv||!sys.blank,lastDay:()=>techo?.days.at(-1)||null,
    // 今日の全レースに、荒れの見込みを付ける（記録には残さない）
    async cards(day,C){const out=[];for(const p of C.places)for(const race of p.races){if(race.riders.length<6)continue;try{const r=toRace({day,venue:p.venue,race,techo,at:now()}),{q}=look(sys.brain,r);out.push({id:r.id,code:p.code,venue:p.venue,race,close:r.close,are:ownAre(q,sys.pol)})}catch(e){log('競艇：'+p.venue+race.no+'R：'+e.message)}if(out.length%6===0)await breath()}return out},
    yosou:d=>run(async()=>{const r=await sys.yosou({...d,techo});H.save(sys);return r}),
    kekka:(id,R)=>run(()=>{const r=sys.kekka(id,R);H.save(sys);return r}),
    // 1日分の成績：手帳に足し、結果がまだのレースを片づける
    seiseki:K=>run(()=>{if(techo?.add(K))TFile.save(techo);for(const r of sys.races.values()){if(r.date!==K.day||r.result)continue;const k=K.places.find(p=>p.venue===r.venue)?.races.find(x=>x.no===r.round);sys.kekka(r.id,k?.boats.length||k?.void?resultK(k):{state:'中止',finish:[]})}H.save(sys)}),
    async study(L){
      const only=rec.ready(),id='fune-'+(L.at(-1)||'').replace(/-/g,'')+'-'+L.length;log('競艇：過去の成績'+L.length+'日分で'+(only?'手帳を作り直します':'学び始めます'));
      try{const R=await study({kako,days:L,cfg:sys.cfg,pol:sys.pol,id,only,say:x=>{prog=x}});
        if(!only&&!R.tane)return false;
        await run(()=>{techo=R.techo;TFile.save(techo);if(R.tane&&sys.blank&&putTane(R.tane)){writeAtomic(TF,JSON.stringify(R.tane));sys.begin(id);H.save(sys)}});
        log('競艇：'+(only?'手帳を作り直しました':R.races+'レースを学びました'));return true}
      finally{prog=null}
    }};
  const T=createToru({dir,kako,rec,settings,now,log,notify,fetchImpl,sleep,days}),size=()=>sys.blank?0:sys.state.events.length;
  const digest=()=>{const S=sys.summary(),L=S.stats.live;return {版:S.version,レース:S.counts.races,成績:{レース:L.n,当たり:L.hit,使った円:L.stake,戻った円:L.back},予想の点数:S.learning.loss.points&&Math.round(S.learning.loss.points.all),学習のループ:{周:S.learning.loop.rounds,様子:S.learning.loop.status,使い始めた案:S.learning.adoptions.length}}};
  const whole=extra=>pack({format:FORMAT,at:now(),要約:digest(),予想:{events:sys.state.events,loop:sys.state.loop},tane:sys.taneEv?TANE.get(sys.taneEv.id)||null:null,...extra});
  // 控え：ドライブへは12時間に1回まで（1日およそ36レース×1.2KB。100日で1回4MBほど×2回＝1日8MBほどが、古い控えとしてゴミ箱へ行く）
  let saving=null;
  async function backup(force=false){
    if(saving)return saving;
    saving=(async()=>{try{
      const n=size(),S=T.samples();if(!n&&!S.length)return;const kinds=S.map(x=>x.name).sort().join(),ago=st.drive?Date.parse(now())-Date.parse(st.drive):Infinity,fresh=kinds!==st.kinds;
      if(!force&&(ago<(fresh?20*60e3:every)||(st.sentN===n&&!fresh)))return;
      const text=whole({見本:S,様子:T.status()});st.size=text.length;
      if(n)for(const d of [path.join(home,'backups'),shared].filter(Boolean))try{fs.mkdirSync(d,{recursive:true});const f=path.join(d,'fune-hikae.json');try{writeAtomic(f,text)}catch{fs.writeFileSync(f,text)}st.local=now()}catch{}
      if(send){const r=await send(DRIVE_NAME,text);if(r?.ok){st.drive=now();st.sentN=n;st.kinds=kinds;st.error=null;after()}else if(r)st.error=r.error}
      writeAtomic(SENT,JSON.stringify({local:st.local,drive:st.drive,error:st.error,sentN:st.sentN,kinds:st.kinds,size:st.size}));
    }catch(e){st.error=e.message;log('競艇：控え：',e.message)}})();
    try{await saving}finally{saving=null}
  }
  function restore(j){
    const json=unpackFune(j);if(json?.format!==FORMAT||!Array.isArray(json.予想?.events))throw Error('競艇の控えではありません');
    if(json.tane&&putTane(json.tane))writeAtomic(TF,JSON.stringify(json.tane));
    const like={format:sys.state.format,sport:'fune',events:json.予想.events,loop:json.予想.loop};sys=sys.blank?FuneSystem.restore(like,{now}):FuneSystem.merge(like,sys.state,{now}).sys;
    if(!sys.integrity.ok)throw Error('控えの記録が書き換えられています（'+sys.integrity.message+'）');H.rewrite(sys);H.saveLoop(sys);return sys.state.events.length;
  }
  function fetchView(){
    const F=T.status(),c=settings(),day=new Date(Date.parse(now())+9*3600e3).toISOString().slice(0,10),L=[...sys.races.values()].filter(r=>r.date===day),cfg={enabled:F.on,notify:c.notify!==false,kiroku:c.kiroku!==false,leadFirst:60,leadLast:F.leadLast,gapMs:CFG.gap,dailyMax:CFG.dailyMax};
    return {site:SITE,cfg,places:F.places?.map(name=>({name})),known:F.known,study:F.study?{...F.study,now:prog}:null,all:F.all,today:{races:L.length,predicted:L.filter(r=>r.frozen).length,results:L.filter(r=>r.result).length},next:F.next?{at:F.next.at,race:F.next.race}:null,nextFirst:null,
      done:F.sure,undone:F.unsure,noEx:F.noEx,pausedUntil:F.rest,count:{n:F.count},fill:{left:0},errors:F.errors,trouble:F.on?F.errors.map(e=>e.text+'。'):[],ban:F.ban};
  }
  const timers=[];
  return {T,rec,backup,quiet:T.quiet,get sys(){return sys},get techo(){return techo},
    summary:()=>({...sys.screen(),fetch:fetchView(),runs:techo?{people:techo.who.size,n:[...techo.who.values()].reduce((a,x)=>a+x.length/5,0)}:null,store:{local:st.local,drive:st.drive,error:st.error,size:st.size||null}}),
    set:on=>T.set(on),tick:()=>T.tick(),import:restore,exportText:()=>whole({}),save:()=>H.save(sys),saveLoop:()=>H.saveLoop(sys),saveStash:()=>H.stash(sys),
    start(){T.start();const b=setInterval(()=>backup(),10*60e3);b.unref?.();timers.push(b)},stop(){T.stop();timers.forEach(clearInterval)}};
}
export {idOf};
