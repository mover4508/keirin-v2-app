// オートレース版のまとめ役。競輪のサーバーの中で動く。ここで失敗しても、競輪は止まらない。
// 6.45.0から、予想・買い方・成績・点検・学習は、競輪と同じ本体（core/system.mjs をオート用にした hontai.mjs）がする。ここは、取得・保存・画面への受け渡しだけ
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {payoutPending} from '../core/hantei.mjs';
import {fileURLToPath} from 'node:url';
import {writeAtomic,lines,readStash,writeStash,codeOf,sha,createOki} from '../store.mjs';
import {Kiroku} from './kiroku.mjs';
import {createToru,CFG} from './toru.mjs';
import {shirase} from '../core/shirase.mjs';
import {AutoSystem,autoState} from './hontai.mjs';
export const DRIVE_NAME='keirin-v5_auto.json'; // 受け口が受け取るのは keirin-v5_ で始まる名前だけ
const PACK='keirin-auto-pack',Z=zlib.constants,HERE=path.dirname(fileURLToPath(import.meta.url));
// 控え：取ってきた物の記録（events）と、本体の記録（予想）を1つに縮める。同じ出走表が両方に入っているので、遠くの同じ文も見つけられる縮め方（窓16MB）にする
export const pack=json=>JSON.stringify({format:PACK,説明:'オートレースの予想の記録の控え。競輪の記録ではありません。アプリの「オート」の画面から戻せます。中身（data）は、brotli で縮めて base64 にしたもの。',at:json.at,events:json.events.length,...(json.要約?{要約:json.要約}:{}),
  data:zlib.brotliCompressSync(Buffer.from(JSON.stringify(json)),{params:{[Z.BROTLI_PARAM_QUALITY]:6,[Z.BROTLI_PARAM_LGWIN]:24,[Z.BROTLI_PARAM_MODE]:Z.BROTLI_MODE_TEXT}}).toString('base64')});
export const unpackAuto=j=>j?.format===PACK?JSON.parse(zlib.brotliDecompressSync(Buffer.from(String(j.data),'base64'),{maxOutputLength:800e6}).toString('utf8')):j;
// 本体の記録の入れ物：出来事を1行ずつ足すだけ（auto/yosou.jsonl）。学習のループの状態は auto/loop.json、学びの写しは auto/manabi.bin（消えても困らない）
//  Kind・empty・name・src：競艇（fune/index.mjs）も、同じ入れ物を使う（6.53.0）
export function createHokan(dir,{now,log=()=>{},Kind=AutoSystem,empty=autoState,name='オート',src=HERE}){
  const FILE=path.join(dir,'yosou.jsonl'),LOOP=path.join(dir,'loop.json'),STASH=path.join(dir,'manabi.bin'),CODE=sha(codeOf(path.join(HERE,'..','core'))+codeOf(HERE)+(src===HERE?'':codeOf(src)));let n=0,stashed='';
  const write=events=>{writeAtomic(FILE,events.map(e=>JSON.stringify(e)+'\n').join(''));n=events.length};
  function load(){
    const st=empty(now());let cut=false;if(fs.existsSync(FILE))for(const l of lines(FILE)){if(!l.trim())continue;try{st.events.push(JSON.parse(l))}catch{cut=true;break}}
    try{const L=JSON.parse(fs.readFileSync(LOOP,'utf8'));if(L?.rounds>=0)st.loop=L}catch{}
    // 書き換えや途中で切れた行があれば、元のファイルを残してから、つながる所までにする（取ってきた物の記録から、結果などは戻る）
    const chk=Kind.prototype.verify.call({state:st});if(!chk.ok){st.events.length=chk.at-1;cut=true}
    if(cut){fs.copyFileSync(FILE,FILE+'.kowareta');write(st.events);log(name+'：予想の記録の終わりが切れていたので、つながる所（'+st.events.length+'件）までに直しました')}
    n=st.events.length;return new Kind(st,{now,stash:readStash(STASH,CODE)});
  }
  return {load,rewrite:sys=>write(sys.state.events),saveLoop:sys=>writeAtomic(LOOP,JSON.stringify(sys.state.loop)),
    save(sys){const ev=sys.state.events;if(ev.length>n){fs.appendFileSync(FILE,ev.slice(n).map(e=>JSON.stringify(e)+'\n').join(''),{mode:0o600});n=ev.length}},
    stash(sys){const x=sys.stash(sha);if(!x)return;const sum=x.sum(),id=x.key+x.n+sum;if(id===stashed)return;try{writeStash(STASH,{code:CODE,key:x.key,n:x.n,sum,brain:x.brain()});stashed=id}catch(e){log(name+'：学びの写しを書けません：',e.message)}}};
}
// run：記録の書き換えを1つずつ順番にする関数。settings：競輪と共通の設定（決める時刻・記録だけ・通知）
export function createAuto({home,now,log=()=>{},send=null,after=()=>{},shared=null,notify=()=>{},settings=()=>({}),run=async fn=>fn(),fetchImpl,sleep,every=8*3600e3}){
  const dir=path.join(home,'auto'),K=new Kiroku(dir,{now,log}),H=createHokan(dir,{now,log}),st={local:null,drive:null,error:null,sentN:0},SENT=path.join(dir,'okutta.json'),oki=createOki(path.join(dir,'asa.jsonl'),log);let sys=H.load();
  {const k=sys.follow(K);if(k){H.save(sys);log('オート：これまでの記録を、本体へ引き継ぎました（'+k+'件）')}}
  try{Object.assign(st,JSON.parse(fs.readFileSync(SENT,'utf8')))}catch{}
  // 取ってきた物を、まず記録（kiroku.jsonl）に残してから、本体で予想・照合する
  const rec={card:d=>run(async()=>{K.card(d);const r=await sys.autoRace(K.races.get(d.id));H.save(sys);return r}),
    result:(id,R)=>run(()=>{K.result(id,R);let out;if(!sys.races.has(id)){sys.follow(K);out={state:sys.races.get(id)?.result?'照合':'待ち'}}else out=sys.autoResult(id,R);H.save(sys);return out}),
    chaku:(id,f)=>run(()=>{K.chaku(id,f);sys.autoFill(id,f);H.save(sys)}),
    pre:d=>run(()=>{const x=sys.shitami(K.shitami(d));if(!x?.race)return x;H.save(sys);oki.add([x.race]);return {t:x.t}}),has:id=>sys.races.has(id),pending:id=>{const r=sys.races.get(id);return !!r?.frozen&&(!r.result||payoutPending(r))}};
  const T=createToru({dir,K,rec,settings,now,log,notify,fetchImpl,sleep}),size=()=>K.events.length+(sys.blank?0:sys.state.events.length);
  // ひと目で分かる要約（控えの頭に、縮めずに付ける）
  const digest=()=>{const S=sys.summary(),L=S.stats.live;return {版:S.version,レース:S.counts.races,成績:{レース:L.n,当たり:L.hit,使った円:L.stake,戻った円:L.back},予想の点数:S.learning.loss.points&&Math.round(S.learning.loss.points.all),学習のループ:{周:S.learning.loop.rounds,様子:S.learning.loop.status,使い始めた案:S.learning.adoptions.length}}};
  // 控え：ドライブへは8時間に1回まで（6.45.0。前は6時間）。予想の記録が増えて1レースおよそ2.4→3.1KBになったので、回数を減らして、1日にゴミ箱へ行く量を前と同じくらいにした（1000レースで1回3.1MB×3回＝1日9MBほど）
  let saving=null;
  async function backup(force=false){
    if(saving)return saving;
    // 保存中の印は、終わってから必ず消す（すぐ終わる場合にも残らないように、外側で消す）
    saving=(async()=>{try{
      const n=size(),S=T.samples();if(!n&&!S.length)return;
      // 読めない物が新しく出たときは、8時間を待たずに送る（20分あける）。読み方の間違いに早く気づくため
      const kinds=S.map(x=>x.name).sort().join(),ago=st.drive?Date.parse(now())-Date.parse(st.drive):Infinity,fresh=kinds!==st.kinds;
      if(!force&&(ago<(fresh?20*60e3:every)||(st.sentN===n&&!fresh)))return;
      const text=pack(K.export({要約:digest(),見本:S,様子:T.status(),予想:{events:sys.state.events,loop:sys.state.loop}}));st.size=text.length;
      for(const d of [path.join(home,'backups'),shared].filter(Boolean))try{fs.mkdirSync(d,{recursive:true});const f=path.join(d,'auto-hikae.json');try{writeAtomic(f,text)}catch{fs.writeFileSync(f,text)}st.local=now()}catch{}
      if(send){const r=await send(DRIVE_NAME,text);if(r?.ok){st.drive=now();st.sentN=n;st.kinds=kinds;st.error=null;after()}else if(r)st.error=r.error}
      writeAtomic(SENT,JSON.stringify({local:st.local,drive:st.drive,error:st.error,sentN:st.sentN,kinds:st.kinds,size:st.size}));
    }catch(e){st.error=e.message;log('オート：控え：',e.message)}})();
    try{await saving}finally{saving=null}
  }
  // 控えから戻す：取ってきた物の記録を戻し、本体の記録は、多い方に少ない方のレースを足し合わせる。6.44.0までの控え（本体の記録が無い）なら、取ってきた物から作り直す
  function restore(j){
    const json=unpackAuto(j),n=K.import(json),P=json.予想;
    if(P?.events?.length){const like={format:sys.state.format,sport:'auto',events:P.events,loop:P.loop};sys=!sys.blank?AutoSystem.merge(like,sys.state,{now}).sys:AutoSystem.restore(like,{now})}
    sys.follow(K);H.rewrite(sys);H.saveLoop(sys);return n;
  }
  // 画面に出す取得の様子。競輪（fetcher.mjs の status）と同じ形にして、同じ画面で見せる
  function fetchView(){
    const F=T.status(),c=settings(),day=new Date(Date.parse(now())+9*3600e3).toISOString().slice(0,10),L=[...sys.races.values()].filter(r=>r.date===day);
    return {site:'オートレース公式サイト',cfg:{enabled:F.on,notify:c.notify!==false,kiroku:c.kiroku!==false,leadFirst:CFG.lead,leadLast:F.leadLast,gapMs:CFG.gap,dailyMax:CFG.dailyMax},places:F.places,known:F.known,
      today:{races:F.races,predicted:L.filter(r=>r.frozen).length,results:L.filter(r=>r.result).length},next:F.next?{at:F.next.at,race:F.next.race}:null,nextFirst:F.yet?{at:F.yet.at,race:F.yet.race,left:F.yet.n}:null,
      done:F.sure,undone:F.unsure,pausedUntil:F.rest,count:{n:F.count},fill:{left:F.lacking},errors:F.errors,trouble:F.on?shirase(F,now()):[]};
  }
  const timers=[];
  return {K,T,rec,backup,quiet:T.quiet,fetch:fetchView,get sys(){return sys},
    detail:id=>sys.detail(id,oki.get(id)),
    summary:()=>({...sys.screen(),fetch:fetchView(),osusume:sys.hou?[]:T.osusume(1-sys.pol.typeQ[1]),runs:{people:K.runs.size,n:[...K.runs.values()].reduce((a,m)=>a+m.size,0)},store:{local:st.local,drive:st.drive,error:st.error,size:st.size||null}}),
    // はじめて使う人だけ：作り手の記録で学んだ数値から始める（6.52.0）
    begin:id=>{if(K.races.size||!sys.begin(id))return false;H.save(sys);return true},
    set:on=>T.set(on),tick:()=>T.tick(),import:restore,exportText:()=>pack(K.export({要約:digest(),予想:{events:sys.state.events,loop:sys.state.loop}})),
    save:()=>H.save(sys),saveLoop:()=>H.saveLoop(sys),saveStash:()=>H.stash(sys),
    start(){T.start();const b=setInterval(()=>backup(),10*60e3);b.unref?.();timers.push(b)},
    stop(){T.stop();timers.forEach(clearInterval)}};
}
