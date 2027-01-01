#!/usr/bin/env node
import {narResults} from './chihou/nar-result.mjs';
// 競輪予想 Ver.7 のサーバー（ターマックスで動かす）。記録の形・保存場所はVer.5と同じ。
// ・スマホの中だけで動く（127.0.0.1 だけで受け付け、外からはつながらない）。
// ・画面を閉じていても、学習のループ（メタループ）を回し続ける。
// ・記録のたびに、スマホ内の控えとグーグルドライブ（受け口を設定した場合）へ保存する。
import './karuku.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {execFile,spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {System,emptyState,VERSION} from './core/system.mjs';
import {forecast} from './core/weather.mjs';
import {sendDrive,setupDrive} from './drive.mjs';
import {createFetcher,defaultNotify} from './fetcher.mjs';
import {createHoka} from './hoka.mjs';
import {lookNew,viaMerge,HOME_REPO} from './miharu.mjs';
import {matome,dayBefore} from './matome.mjs';
import {zentai,hitotsu,yotei} from './zentai.mjs';
import {packEvents,unpack} from './pack.mjs';
import {readState,writeState,writeAtomic,addJournal,readStash,writeStash,codeOf,sha} from './store.mjs';
import {loadTane,newest} from './tane.mjs';
import {createBackup} from './backup.mjs';
import {join,isRecord,SET} from './core/hikae.mjs';
// オートレース版（6.27.0）。読み込みや起動に失敗しても、競輪は止めない
const autoLib=await import('./auto/index.mjs').catch(e=>{console.log('オート：読み込めません：',e.message);return null});
// 競艇版（6.53.0）。オートと同じ形の受け渡し。失敗しても、ほかの競技は止めない
const funeLib=await import('./fune/index.mjs').catch(e=>{console.log('競艇：読み込めません：',e.message);return null});
const keibaLib=await import('./keiba/index.mjs').catch(e=>{console.log('中央競馬：読み込めません：',e.message);return null});
const chihouLib=await import('./chihou/index.mjs').catch(e=>{console.log('地方競馬：読み込めません：',e.message);return null});
const yobuLib=await import('./fune/yobu.mjs').catch(e=>{console.log('別の働き手：読み込めません：',e.message);return null});

const ROOT=path.dirname(fileURLToPath(import.meta.url));
const PORT=+(process.env.KEIRIN_PORT||5555),HOST='127.0.0.1';
const HOME=process.env.KEIRIN_HOME||path.join(os.homedir(),'keirin-data');
const ALIVE=path.join(HOME,'alive.json'),STOPS=path.join(HOME,'stops.json'),stops=(()=>{try{return JSON.parse(fs.readFileSync(STOPS,'utf8'))}catch{return []}})(),OCHITA=path.join(HOME,'ochita.json'),ochita=(()=>{try{return JSON.parse(fs.readFileSync(OCHITA,'utf8'))}catch{return []}})();
const SHARED=path.join(os.homedir(),'storage','shared','Documents','競輪予想Ver5');
const LOOP_MS=+(process.env.KEIRIN_LOOP_MS||15000);
process.umask(0o077); // 作るファイルは、どれも自分（ターマックス）だけが読める
fs.mkdirSync(HOME,{recursive:true,mode:0o700});
const STATE=path.join(HOME,'state.json'),LOOP=path.join(HOME,'loop.json'),TOKEN_FILE=path.join(HOME,'token'),JOURNAL=path.join(HOME,'events.add.jsonl');
// 記録全体（state.json）をまとめ直す間隔と、追記の控えの大きさの上限（この大きさか、記録全体の4分の1を超えたら、間隔を待たずにまとめる）
const FULL_EVERY=+(process.env.KEIRIN_FULL_MS||24*3600e3),JOURNAL_MAX=+(process.env.KEIRIN_JOURNAL_MAX||5e6);
const token=fs.existsSync(TOKEN_FILE)?fs.readFileSync(TOKEN_FILE,'utf8').trim():(()=>{const t=crypto.randomBytes(24).toString('hex');fs.writeFileSync(TOKEN_FILE,t,{mode:0o600});return t})();
// 画面に渡す鍵（6.21.0）：前は、画面のページを読んだ相手ならだれにでも鍵（合言葉）を渡していた。別のサイトからは読めないが、同じスマホのほかのアプリからは読めた。
//  今は、画面が鍵を自分のブラウザの中にしまったら（paired）、もう配らない。また配るのは、ターマックスで keirin と打った直後（open の印から2分）だけ。
//  ブラウザが鍵をしまえないとき（保存を止めている設定など）は印が付かないので、これまでどおり開ける
const PAIRED=path.join(HOME,'paired'),OPEN=path.join(HOME,'open'),PAIR_MS=2*60e3;
const handing=()=>{try{if(Math.abs(Date.now()-fs.statSync(OPEN).mtimeMs)<PAIR_MS)return true}catch{}return !fs.existsSync(PAIRED)};
// ターマックスの命令（keirin）を、この版のものにそろえる。動いている途中の命令を壊さないように、別の名前で書いてから置き換える
const COMMAND=process.env.PREFIX?path.join(process.env.PREFIX,'bin','keirin'):null;
function installCommand(){if(!COMMAND)return;try{const src=fs.readFileSync(path.join(ROOT,'keirin'));if(fs.existsSync(COMMAND)&&fs.readFileSync(COMMAND).equals(src))return;fs.writeFileSync(COMMAND+'.new',src,{mode:0o755});fs.chmodSync(COMMAND+'.new',0o755);fs.renameSync(COMMAND+'.new',COMMAND)}catch(e){log('命令を新しくできません：',e.message)}}
// 命令で鍵を渡し直せるか。渡し直せない古い命令のままなら、鍵の配布は止めない（画面が開けなくならないように）
const canReopen=()=>{if(!COMMAND)return true;try{return fs.readFileSync(COMMAND,'utf8').includes('open_page')}catch{return false}};
// 試験用：KEIRIN_TEST_NOW を指定すると、その時刻から時計を進める（本番では使わない）。
const T0=process.env.KEIRIN_TEST_NOW?Date.parse(process.env.KEIRIN_TEST_NOW)-Date.now():0;
const now=()=>new Date(Date.now()+T0).toISOString();
const log=(...a)=>console.log(new Date().toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo'}),...a);

// 入口を先に開けてから、記録を読む（6.21.0）。スマホでは読み終わるまで数秒かかり、前はその間に画面を開くと「接続が拒否されました」になっていた。
//  今は、先に来た画面には、読み終わってから答える。もう動いているサーバーがあれば、記録に触る前に終わる（前は、記録全体を書き直したあとで気づいていた）
let answer=null;const early=[];
await new Promise(ok=>http.createServer((req,res)=>answer?answer(req,res):early.push([req,res]))
  .on('error',e=>{if(e.code==='EADDRINUSE'){log('すでに起動しています（'+PORT+'番）');process.exit(3)}log('サーバーの失敗：',e.message)}).listen(PORT,HOST,ok));

// 記録の読み込み（6.9.1）：state.json（全体）に、その後に足した出来事（追記の控え events.add.jsonl）をつなぐ（store.mjs）
function loadState(){const st=readState(STATE),n=addJournal(st,JOURNAL);if(n)log('追記の控えから'+n+'件の出来事をつなぎました');return st}
// 学びの写し（6.23.0）：途中まで学んだ状態。起動のたびに全部のレースを学び直さず、続きから計算する。使えなければ、初めから計算する（答えは同じ）
const STASH=path.join(HOME,'manabi.bin'),CODE=codeOf(path.join(ROOT,'core')),stash=readStash(STASH,CODE);
installCommand();
loadTane(undefined,log); // はじめの学び（6.52.0、tane.mjs）
let sys;
const DRIVE_FILE=path.join(HOME,'drive.json');
const driveConfig=()=>{try{return JSON.parse(fs.readFileSync(DRIVE_FILE,'utf8'))}catch{return null}};
// 控え（backup.mjs）：全部の控えと、増えた分だけの控え（差分）。自動取得の状態と読み取れなかったページの見本も入れる（次の版で読み取りを直すため。復元では使わない）
const backup=createBackup({home:HOME,shared:SHARED,getSys:()=>sys,driveConfig,send:sendDrive,log,extra:()=>({自動取得:fetcher.diag(),サーバーの停止:stops.slice(0,10)}),
  // 重くなっていないかを、次の作業のときに読めるようにする（6.20.0）
  top:()=>({サーバーの動き:{起動:new Date(Date.now()-process.uptime()*1e3).toISOString(),メモリMB:Math.round(process.memoryUsage().rss/1e6),記録のファイルMB:+(saved.size/1e6).toFixed(1),学習の1周ms:Math.round(loopInfo.last),止まった回数:stops.length,見回り:COMMAND?fs.existsSync(path.join(HOME,'mimawari')):null,更新:{自動:upd.auto,前回:upd.last,動かなかった版:upd.bad,見つけた版:update.available?update.latest:null,確かめた:update.checked,止めた理由:update.hold||update.error||null,見張り:upd.guard?(upd.guard.ok?'動く':upd.guard.why):null,待ち始め:update.wait},起動し直し:ochita.slice(0,5)}})});
try{sys=fs.existsSync(STATE)?new System(loadState(),{weather:forecast,now,stash}):new System(emptyState(now()),{weather:forecast,now})}
catch(e){log('記録を読めません：',e.message,'→ 元のファイルは state.broken.json に残します');
  if(fs.existsSync(STATE))fs.renameSync(STATE,path.join(HOME,'state.broken.json'));
  try{if(fs.existsSync(JOURNAL))fs.copyFileSync(JOURNAL,path.join(HOME,'events.broken.jsonl'))}catch{}
  // スマホの中のいちばん新しい控えと、追記の控えから戻す（6.20.0）。どれも使えなければ、空の記録で始める
  for(const f of backup.files()){try{const st=backup.read(f.where,f.name),k=addJournal(st,JOURNAL),x=System.restore(st,{weather:forecast,now});
    if(x.integrity.ok){sys=x;log('控え '+f.name+' と追記の控え'+k+'件から、記録を戻しました（'+x.state.events.length+'件）');break}}catch(e){log('控え '+f.name+' は使えません：',e.message)}}
  sys||=new System(emptyState(now()),{weather:forecast,now})}
// はじめて使う人だけ（記録がまだ1つも無い）：作り手の記録で学んだ数値から始める。前から使っている人には、何もしない
if(sys.begin(newest(null)))log('はじめの学び（'+sys.tane.races+'レース分）から始めます');
// 学習のループの状態は別のファイル（loop.json）に小さく保存している。新しい方を使う。
try{if(fs.existsSync(LOOP)){const L=JSON.parse(fs.readFileSync(LOOP,'utf8'));if(L&&(L.rounds||0)>=(sys.state.loop?.rounds||0))sys.state.loop=L}}catch(e){log('学習のループの記録を読めません：',e.message)}
// 学習のループの記録を読み直した後にも、版の更新で変えた既定の後検証を登録する（6.7.1：前は読み直しで消えていた）
sys.defaultChanges();
if(!sys.integrity.ok)log('注意：',sys.integrity.message);

// 書き込みは一時ファイル→置き換え（途中で落ちても壊れない）。学習のループの状態は loop.json に小さく書く。
// 記録（6.9.1）：足した出来事は追記の控え（events.add.jsonl）に1行ずつ足す。記録全体（state.json）を書き直すのは、起動した時・終わる時・貼り付け途中が変わった時・1日に1回（6.20.0。前は30分ごと）と、
//  追記の控えが大きくなった時だけ（毎回全体を書き直すと、記録が数十MBになったとき1日に数GBを書き、スマホの電池と記憶装置の負担になる）
function saveLoop(){writeAtomic(LOOP,JSON.stringify(sys.state.loop))}
const saved={n:-1,hash:'',drafts:null,fullAt:0,fullN:-1,size:0,added:0};
function save(full){
  const ev=sys.state.events,n=ev.length,drafts=JSON.stringify(sys.state.drafts);
  const same=saved.n>=0&&saved.n<=n&&(saved.n===0||ev[saved.n-1]?.hash===saved.hash);
  if(full||!same||drafts!==saved.drafts||(n>saved.fullN&&(Date.now()-saved.fullAt>=FULL_EVERY||saved.added>Math.max(JOURNAL_MAX,saved.size/4)))){
    if(full||!same||drafts!==saved.drafts||n!==saved.fullN){writeState(STATE,sys.state);saved.size=fs.statSync(STATE).size;saved.added=0;try{fs.writeFileSync(JOURNAL,'')}catch{}}
    saved.fullAt=Date.now();saved.fullN=n;
  }else if(n>saved.n){const t=ev.slice(saved.n).map(e=>JSON.stringify(e)).join('\n')+'\n';fs.appendFileSync(JOURNAL,t);saved.added+=Buffer.byteLength(t)}
  saved.n=n;saved.hash=ev[n-1]?.hash||'';saved.drafts=drafts;
  saveLoop();
}
save(true);
// 追記の控えがたまっていれば、1日に1回、記録全体へまとめる
setInterval(()=>{if(saved.n>saved.fullN&&Date.now()-saved.fullAt>=FULL_EVERY)serial(()=>save(true)).catch(e=>log('保存：',e.message))},Math.min(FULL_EVERY,5*60e3)).unref();
// 学びの写しを新しくする（6.23.0）：30分に1回、前に書いた分から進んでいるとき（または過去のレースの中身が変わったとき）だけ書く
let stashed=sys.woke?stash.key+stash.n+stash.sum:'';
function saveStash(){const x=sys.stash(sha);if(!x)return;const sum=x.sum(),id=x.key+x.n+sum;if(id===stashed)return;try{writeStash(STASH,{code:CODE,key:x.key,n:x.n,sum,brain:x.brain()});stashed=id}catch(e){log('学びの写しを書けません：',e.message)}}
setTimeout(()=>serial(saveStash),+(process.env.KEIRIN_STASH_MS||60e3)).unref();setInterval(()=>serial(saveStash),30*60e3).unref();
if(sys.rebuilt)log('起動の計算：'+sys.rebuilt.races+'レースのうち'+sys.rebuilt.ran+'レースを計算しました'+(sys.woke?'（'+sys.woke+'レース目までは、前に学んだ状態の続き）':''));
// 復元：記録が空なら控えをそのまま使い、記録があれば今の記録を脇に残してから、控えに今の記録を足し合わせる（System.merge）
function restoreFrom(json){
  if(sys.blank){sys=System.restore(json,{weather:forecast,now});save(true);return {restored:sys.state.events.length,added:{races:0,updates:0,results:0}}}
  const aside=path.join(HOME,'state.before-restore-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json');
  writeState(aside,sys.state);
  const r=System.merge(json,sys.state,{weather:forecast,now});sys=r.sys;save(true);
  log('復元：控えに今の記録を足しました（レース'+r.added.races+'・結果'+r.added.results+'）。前の記録は '+aside+' に残しました');
  return {restored:sys.state.events.length,added:r.added,aside};
}
// 操作は1つずつ順番に（同時に書き換えない）
let queue=Promise.resolve();
const serial=fn=>{const p=queue.then(fn);queue=p.catch(()=>{});return p};

// 学習のループ：上限なく回し続ける。1周にかかった計算の時間を、計算の割合（変数・初め5%）で割った間隔で回す。記録が増えて1周が重くなっても、電池を使い切らない。
// 6.18.0：1周を細かく区切り、合間に画面や自動取得の仕事を通す（前は1周の間、画面が止まっていた）。することが無ければ1分休む
let lastLoopSave=0;const loopInfo={every:LOOP_MS,last:0,rest:false},autoLoop={every:LOOP_MS,last:0,rest:false,saved:0},funeLoop={every:LOOP_MS,last:0,rest:false,saved:0},keibaLoop={every:LOOP_MS,last:0,rest:false,saved:0},chihouLoop={every:LOOP_MS,last:0,rest:false,saved:0},breath=()=>new Promise(r=>setImmediate(r));
// 計算の割合（初めは5％）は、競輪とオートを合わせた分（6.46.0）。両方が動いているときは、半分ずつ使う
//  6.57.0：夜中（0〜5時）は、レースも画面の操作もほとんど無いので、20％まで使って、まとめて調べる。電池で動いていると分かったときは、昼と同じ5％のまま。
//  過去の全レースで予想の案を調べている競技（競艇・中央競馬）は、1つに時間がかかるので、3倍の番を回す
const onBattery=()=>{try{return /discharging/i.test(fs.readFileSync('/sys/class/power_supply/battery/status','utf8'))}catch{return false}},night=()=>+jst().slice(11,13)<5&&!onBattery();
const heavy=x=>x.zen&&x.state.loop.scan?.model?.step!=='済み'?3:1;
const shareOf=x=>{const P=x.state.loop.params,all=[sys,auto?.sys,...[fune,keiba,chihou].map(x=>x?.sys.blank?null:x?.sys)].filter(Boolean);return Math.max(.001,(night()?P?.shareNight??.2:P?.share??.05)*heavy(x)/all.reduce((a,q)=>a+heavy(q),0))};
async function loopTick(){
  const cur=sys;
  try{const e=await cur.explore(breath);if(sys!==cur)return;
    loopInfo.last=e.busy||0;loopInfo.rest=!!e.rest&&!e.wander;loopInfo.every=Math.max(loopInfo.rest?Math.max(LOOP_MS,Math.min(60e3,LOOP_MS*4)):LOOP_MS,loopInfo.last/shareOf(cur));
    if(e.adopt){await serial(()=>save());backup.run('採用');log('学習のループ：',e.text)}
    else if((!e.rest||e.wander)&&Date.now()-lastLoopSave>(e.wander?600e3:60e3)){saveLoop();lastLoopSave=Date.now()}}
  catch(e){log('学習のループ：',e.message);loopInfo.every=Math.max(LOOP_MS,60e3)}
  finally{setTimeout(loopTick,loopInfo.every)}
}
setTimeout(loopTick,LOOP_MS);
// オートの学習のループ（6.45.0）：競輪と同じもの。競輪の番と重ならないように、同じ順番待ちには入れず、少しずつ計算して合間をあける
async function subTick(name,sub,I,again){
  try{const auto=sub();if(auto&&(!auto.sys.blank||auto.sys.zen)){const cur=auto.sys,e=await cur.explore(breath);if(cur===auto.sys){I.last=e.busy||0;I.rest=!!e.rest&&!e.wander;I.every=Math.max(I.rest?Math.max(LOOP_MS,Math.min(60e3,LOOP_MS*4)):LOOP_MS,I.last/shareOf(cur));
    if(e.adopt){await serial(()=>{auto.save();auto.saveLoop()});log(name+'の学習のループ：',e.text)}else if((!e.rest||e.wander)&&Date.now()-I.saved>(e.wander?600e3:60e3)){auto.saveLoop();I.saved=Date.now()}}}}
  catch(e){log(name+'の学習のループ：',e.message);I.every=Math.max(LOOP_MS,60e3)}
  finally{setTimeout(again,I.every)}
}
const autoTick=()=>subTick('オート',()=>auto,autoLoop,autoTick),funeTick=()=>subTick('競艇',()=>fune,funeLoop,funeTick),keibaTick=()=>subTick('中央競馬',()=>keiba,keibaLoop,keibaTick),chihouTick=()=>subTick('地方競馬',()=>chihou,chihouLoop,chihouTick);
setTimeout(autoTick,LOOP_MS*1.5);setTimeout(funeTick,LOOP_MS*1.8);setTimeout(keibaTick,LOOP_MS*2.1);setTimeout(chihouTick,LOOP_MS*2.4);

const TYPES={'.gs':'text/plain; charset=utf-8','.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const allowedHost=h=>h==='127.0.0.1:'+PORT||h==='localhost:'+PORT;
// 合言葉（この端末だけの鍵）の照合は、一致までの時間で中身が分からない比べ方にする
const tokenBuf=Buffer.from(token);
const tokenOK=v=>{const b=Buffer.from(String(v||''));return b.length===tokenBuf.length&&crypto.timingSafeEqual(b,tokenBuf)};
// 断ったアクセスの記録（設定タブに出す）。断るたびに少し待たせ、総当たりを遅くする。
const denied={count:0,last:null,reason:null};
const deny=async(res,reason)=>{denied.count++;denied.last=new Date().toISOString();denied.reason=reason;log('断りました：',reason);await new Promise(r=>setTimeout(r,300));send(res,403,{error:reason})};
const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Cross-Origin-Resource-Policy':'same-origin','Cross-Origin-Opener-Policy':'same-origin','Cache-Control':'no-store'};
function send(res,code,body,type='application/json; charset=utf-8',extra={}){res.writeHead(code,{...headers,'Content-Type':type,...extra});res.end(typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body))}
function readBody(req,limit=30e6){return new Promise((ok,ng)=>{let n=0;const parts=[];req.on('data',c=>{n+=c.length;if(n>limit){ng(Error('大きすぎます'));req.destroy()}else parts.push(c)});req.on('end',()=>ok(Buffer.concat(parts).toString('utf8')));req.on('error',ng)})}
// 新しい版の確認と更新（6.2.0）：ギットハブの公開リポジトリ（決まった1か所）だけを見る。更新は「早送りだけ」（手元を書き換えない）。
// 更新したらサーバーを終え、見張り役（supervise.sh）が新しい版で起動し直す。記録（keirin-data）には触れない。
const REPO=path.dirname(ROOT);
// 自動の更新（6.26.0）：利用者がギットハブで合流した新しい版に、自分で切り替える（設定タブで切れる）。前は、合流しても「更新する」を押すまで前の版のままだった。
//  ・切り替える前に、新しい版が本物の記録で動くかを試す（tameshi.mjs）。動かなければ前の版に戻し、同じ版は二度と試さない。サーバーは止まらない
//  ・締切直前の決め直しが近いとき・取得の途中は待つ。受け取る相手はギットハブ（https）だけ。早送りだけで、書き換えられた履歴は受け取らない
const UPD=path.join(HOME,'koushin.json'),BEFORE=path.join(HOME,'koushin-mae'),upd={auto:true,bad:null,last:null,...(()=>{try{return JSON.parse(fs.readFileSync(UPD,'utf8'))}catch{return {}}})()};
const saveUpd=()=>{try{writeAtomic(UPD,JSON.stringify(upd))}catch(e){log('更新の設定を書けません：',e.message)}};
const update={current:VERSION,latest:null,available:false,checked:null,error:null,busy:false,hold:null,sha:null,wait:null,get auto(){return upd.auto},get bad(){return upd.bad},get last(){return upd.last}};
const git=(args,timeout=60000)=>new Promise(ok=>execFile('git',['-C',REPO,...args],{timeout,maxBuffer:64e6},(e,out,err)=>ok({ok:!e,out:String(out||''),err:String(err||e?.message||'')})));
const verNum=v=>String(v||'').split('.').map(Number).reduce((a,x)=>a*1000+(x||0),0);
let checking=null,lastTry=0;
// 画面を開いたときにも確かめる（前に確かめてから3分たっていれば。通信できなかったときも3分は待つ）。合流してすぐに「更新する」が出るように（6.3.3、6.6.0で10分→3分。保存タブの「新しい版を確かめる」ですぐにも確かめられる）
const checkSoon=()=>{if(checking||process.env.KEIRIN_NO_UPDATE||Date.now()-lastTry<3*60e3)return;lastTry=Date.now();checking=checkUpdate().catch(()=>{}).finally(()=>{checking=null})};
async function checkUpdate(){
  if(process.env.KEIRIN_NO_UPDATE||!fs.existsSync(path.join(REPO,'.git')))return;
  const f=await git(['fetch','-q','origin','main']);
  if(!f.ok){update.error='新しい版を確かめられません（通信を確かめてください）';return}
  // 調べた物と入れる物を、必ず同じにする（6.32.0）：ここで決めた1つの変更（sha）を調べ、自動ではその変更だけを入れる。前は、調べたあとに増えた変更が、調べずに入ることがあった
  const sha=(await git(['rev-parse','origin/main'])).out.trim(),s=await git(['show',sha+':v5/core/system.mjs']);
  const v=/export const VERSION='([\d.]+)'/.exec(s.out)?.[1]||null;
  const newer=!!v&&verNum(v)>verNum(VERSION);let hold=null;
  // 自動で切り替える前の見張り（6.31.0）：新しい接続先や危ない命令が増えていれば、自動では入れない
  if(newer)try{const w=await lookNew(git,'HEAD',sha),m=process.env.KEIRIN_UPDATE_ANY==='1'?null:await viaMerge(git,'HEAD',sha);if(m)w.unshift(m);if(w.length)hold=w.join('／')}catch(e){hold=e.message}
  Object.assign(update,{latest:v,available:newer,checked:new Date().toISOString(),error:null,hold,sha});
  // 見張りが、このスマホで本当に動くかを、版ごとに1回だけ確かめて、控えに残す（6.61.0。スマホの中だけで失敗していても、前は気づけなかった）
  if(!newer&&upd.guard?.v!==VERSION){let why=null;try{if((await lookNew(git,'HEAD','HEAD',{all:true})).length)why='同じ版どうしなのに、ちがいが出ました'}catch(e){why=e.message}upd.guard={v:VERSION,ok:!why,why};saveUpd();if(why)log('新しい版の見張りが、このスマホでは動きません：'+why)}
  if(hold&&upd.told!==v){upd.told=v;saveUpd();log('新しい版（Ver.'+v+'）は、自動では入れません：'+hold);defaultNotify('新しい版を、自動では入れませんでした','Ver.'+v+'：'+hold)}
}
setTimeout(checkSoon,5000);setInterval(checkSoon,10*60e3).unref(); // 6.59.0で、30分→10分ごと（合流してから入るまでを短くする。1回の通信は数KB）
const trial=()=>new Promise(ok=>{const f=path.join(ROOT,'tameshi.mjs');if(!fs.existsSync(f))return ok({ok:true});execFile(process.execPath,['--optimize-for-size','--max-semi-space-size=2',f,HOME],{timeout:5*60e3,maxBuffer:1e6},(e,out)=>ok({ok:!e,cut:!!(e&&(e.killed||e.signal)),why:String(out||'').trim().split('\n').pop()||'理由不明'}))}); // cut＝答えが出る前に、スマホに止められた（版が悪いとは限らない）
let cuts=0,trialRest=0;
async function doUpdate(how='手動'){
  if(update.busy)throw Error('更新中です');
  update.busy=true;
  try{
    const from=(await git(['remote','get-url','origin'])).out.trim();
    if(!HOME_REPO.test(from)&&!process.env.KEIRIN_UPDATE_ANY)throw Error('更新の受け取り先が、このシステムのギットハブではないので、更新しません（'+from+'）');
    const prev=(await git(['rev-parse','HEAD'])).out.trim();save(true);
    const p=how==='自動'?await git(['merge','-q','--ff-only',update.sha],120000):await git(['pull','-q','--ff-only','origin','main'],120000);
    if(!p.ok)throw Error('更新できませんでした（'+p.err.trim().split('\n').pop()+'）');
    const t=await trial();
    if(!t.ok){
      const v=/export const VERSION='([\d.]+)'/.exec(fs.readFileSync(path.join(ROOT,'core/system.mjs'),'utf8'))?.[1]||'？',b=await git(['reset','-q','--keep',prev]);
      // スマホに止められただけなら、30分おいて試し直す（3回続いたら、動かない版として扱う）
      if(t.cut&&++cuts<3&&b.ok){trialRest=Date.now()+30*60e3;throw Error('新しい版（Ver.'+v+'）を試している途中で、スマホに止められました。今の版のまま続け、あとで試し直します')}
      upd.bad=v;saveUpd();log('新しい版（Ver.'+v+'）は動きませんでした：'+t.why+(b.ok?'。前の版に戻しました':'。前の版に戻せませんでした：'+b.err.trim()));
      throw Error('新しい版（Ver.'+v+'）を試したら動かなかったので、今の版のまま続けます（'+t.why+'）');
    }
    update.available=false; // 終えるまでの間に、もう一度走らせない（「前の版」の印が、新しい版で上書きされてしまう）
    upd.last={from:VERSION,to:update.latest,at:now(),how};saveUpd();try{fs.writeFileSync(BEFORE,prev)}catch{}
    installCommand();save(true);log('更新しました（'+how+'）。新しい版で起動し直します');
    // 見張り役（supervise.sh）なしで動いていたとき（6.7.2）：終わる前に見張り役を起動しておく（3秒待ってから。前の版が番号を空けるのを待つ）。
    // 前は、見張り役がアンドロイドに止められていると、更新のあと起動し直されず「接続が拒否されました」になっていた
    if(!process.env.KEIRIN_SUPERVISED&&!process.env.KEIRIN_NO_RESPAWN)try{const out=fs.openSync(path.join(HOME,'server.log'),'a');
      spawn('bash',['-c','sleep 3; exec bash "$0"',path.join(ROOT,'supervise.sh')],{detached:true,stdio:['ignore',out,out],env:process.env}).unref();log('見張り役を起動しました')}
      catch(e){log('見張り役を起動できません：',e.message)}
    setTimeout(()=>process.exit(0),800);
  }finally{update.busy=false}
}
// 自動の更新：1分ごとに、切り替えてよいかを見る
async function autoUpdate(){
  if(!upd.auto||!update.available||update.hold||update.latest===upd.bad||update.busy||process.env.KEIRIN_NO_UPDATE||Date.now()<trialRest)return;
  // 4つの競技の、締切前の決め直しが近いときは待つ（ふつうは2分以内。30分待っても入れないときは、1分以内に始まるものだけを待つ。6.59.0）
  update.wait??=new Date().toISOString();const sec=Date.now()-Date.parse(update.wait)>30*60e3?60:120;if(!fetcher.quiet(sec)||[auto,fune,keiba,chihou].some(x=>x&&!x.quiet(sec)))return;
  log('合流した新しい版（Ver.'+update.latest+'）に、自動で切り替えます');
  try{await serial(()=>doUpdate('自動'))}catch(e){update.error=e.message;log('自動の更新：',e.message)}
}
setInterval(autoUpdate,+(process.env.KEIRIN_AUTO_MS||60e3)).unref();
// 1分動いたら、この版で大丈夫。前の版の印を消す（消えるまでに何度も落ちたら、見張り役が前の版に戻す）
setTimeout(()=>{try{fs.unlinkSync(BEFORE)}catch{}},60e3).unref();
// 自動取得（6.9.0）：利用者が入にしたときだけ、締切の前後に取りに行く。記録の書き換えは、ほかの操作と同じく1つずつ順番に
const fetcher=createFetcher({home:HOME,getSys:()=>sys,run:fn=>serial(fn),save:()=>save(),backup:r=>backup.auto(r),now,log,hoka:x=>createHoka({home:HOME,now,log,...x})});
if(!process.env.KEIRIN_NO_FETCH)fetcher.start();
// 別の働き手（6.65.0、fune/yobu.mjs）：競艇・中央競馬の腕試しと学び直しは、別のプログラムで計算する。1度に1つだけ
const HATA=yobuLib?.createHataraku({home:HOME,root:ROOT,spawn,node:process.execPath})||null,hatarakuOf=key=>HATA?.of(key)||null;
// オートレース版（6.27.0）：記録は auto フォルダに分ける。受け口は、受け取るたびに「いちばん新しい控え」を上書きするので、オートの控えを送ったら、競輪の控えを送り直す
//  はじめての人（競輪もオートも記録が無く、オートの様子の控えも無い）は、「自動取得を入れる」を押すまで、オートのサイトへも取りに行かない（6.51.0）。前から使っている人の入・切は変えない
const autoFirst=!fs.existsSync(path.join(HOME,'auto','toru.json'))&&!sys.races.size&&!fetcher.cfg()?.enabled;
let auto=null;try{auto=autoLib?.createAuto({home:HOME,now,log,run:fn=>serial(fn),settings:()=>fetcher.cfg(),notify:(t,b)=>{const c=fetcher.cfg();if(c?.notify!==false&&!c?.kiroku)defaultNotify(t,b)},shared:fs.existsSync(path.dirname(SHARED))?SHARED:null,send:async(name,text)=>{const cfg=backup.refresh();return cfg?sendDrive(cfg,name,text):null},after:()=>backup.run('手動')})||null;if(auto&&autoFirst&&!auto.sys.races.size)auto.set(false);if(auto?.begin(newest('auto')))log('オート：はじめの学び（'+auto.sys.tane.races+'レース分）から始めます');if(auto&&!process.env.KEIRIN_NO_FETCH)auto.start();if(auto){setTimeout(()=>serial(auto.saveStash),+(process.env.KEIRIN_STASH_MS||60e3)+5e3).unref();setInterval(()=>serial(auto.saveStash),30*60e3).unref()}}catch(e){log('オート：起動できません：',e.message)}
// 競艇版（6.53.0）・中央競馬版（6.55.0）・地方競馬版（6.68.0）：記録は、競技ごとのフォルダに分ける。はじめは「切」で、押した人だけが始める。起動のしかたは同じなので、1つにまとめる
const okosu=(make,key,name,ms,o={})=>{let A=null;try{A=make?.({hataraku:hatarakuOf(key),home:HOME,now,log,run:fn=>serial(fn),settings:()=>fetcher.cfg(),notify:(t,b)=>{const c=fetcher.cfg();if(c?.notify!==false&&!c?.kiroku)defaultNotify(t,b)},shared:fs.existsSync(path.dirname(SHARED))?SHARED:null,send:async(name,text)=>{const cfg=backup.refresh();return cfg?sendDrive(cfg,name,text):null},after:()=>backup.run('手動'),...o})||null;if(A&&!process.env.KEIRIN_NO_FETCH)A.start();if(A){setTimeout(()=>serial(A.saveStash),+(process.env.KEIRIN_STASH_MS||60e3)+ms).unref();setInterval(()=>serial(A.saveStash),30*60e3).unref()}}catch(e){log(name+'：起動できません：',e.message)}return A};
const fune=okosu(funeLib?.createFune,'fune','競艇',9e3,{jidou:true}),keiba=okosu(keibaLib?.createKeiba,'keiba','中央競馬',13e3),chihouNew=!fs.existsSync(path.join(HOME,'chihou','toru.json')),chihou=okosu(chihouLib?.createChihou,'chihou','地方競馬',17e3);
//  利用者の指示「競馬は、中央競馬だけではなく、地方競馬も含めて、すべての競馬レースに適用」（12/30）：中央競馬の自動取得を入れている人は、地方競馬も入れる（はじめの1回だけ。あとは、本人の入・切のまま）
if(chihou&&chihouNew&&keiba?.T.status().on)chihou.set(true);
// 昨日のまとめ（6.32.0）：日本時間の朝7時台から昼までの間に、1日1回だけ知らせる。通知を切っているときは出さない（画面には出る）
const MATOME=path.join(HOME,'matome.json'),mat=(()=>{try{return JSON.parse(fs.readFileSync(MATOME,'utf8'))}catch{return {}}})();
const jst=()=>new Date(Date.parse(now())+9*3600e3).toISOString();
const makeMatome=day=>{let A=[],U=[];try{A=auto?.sys.summary().races||[]}catch{}try{U=fune?.sys.summary().races||[]}catch{}let B=[],C=[];try{B=keiba?.sys.summary().races||[]}catch{}try{C=chihou?.sys.summary().races||[]}catch{}return matome({day,keirin:sys.summary().races,auto:A,fune:U,keiba:B,chihou:C,stops,hou:sys.hou,broken:rules().reduce((a,r)=>a+r.bad.filter(b=>b.date===day).length,0)})};
// 決まりの点検（6.34.0）：予想の決まりと、サイトへの取りに行き方の決まり（間隔と1日の回数）をまとめる
const rules=()=>{const L=sys.kimari().map(r=>({...r,of:'競輪'}));try{for(const r of auto?.sys.kimari()||[])L.push({...r,of:'オート'})}catch{}try{if(fune&&!fune.sys.blank)for(const r of fune.sys.kimari())L.push({...r,of:'競艇'})}catch{}try{if(keiba&&!keiba.sys.blank)for(const r of keiba.sys.kimari())L.push({...r,of:'中央競馬'})}catch{}try{if(chihou&&!chihou.sys.blank)for(const r of chihou.sys.kimari())L.push({...r,of:'地方競馬'})}catch{}
  const today=jst().slice(0,10),F=fetcher.status(),A=auto?.T.status(),lim=(of,name,n,ok)=>L.push({of,name,n,bad:ok?[]:[{label:'今日',date:today}]});
  lim('競輪','取りに行くのは、3秒以上あけて1日1500回まで',F.count?.n||0,F.cfg.gapMs>=3000&&F.cfg.dailyMax<=1500&&(F.count?.n||0)<=1500);if(A)lim('オート','取りに行くのは、1日400回まで',A.count||0,A.max<=400&&(A.count||0)<=400);
  {const U=fune?.T.status();if(U?.on)lim('競艇','取りに行くのは、5秒以上あけて1日300回まで',U.count||0,U.max<=300&&(U.count||0)<=300)}{const U=keiba?.T.status();if(U?.on)lim('中央競馬','取りに行くのは、5秒以上あけて1日400回まで',U.count||0,U.max<=400&&(U.count||0)<=400)}{const U=chihou?.T.status();if(U?.on)lim('地方競馬','取りに行くのは、1分以上あけて1日300回まで',U.count||0,U.max<=300&&(U.count||0)<=300)}return L};
function morning(){const t=jst(),day=t.slice(0,10),h=+t.slice(11,13);if(h<7||h>=12||mat.told===day)return;
  try{const M=makeMatome(dayBefore(day));mat.told=day;mat.last=M||mat.last||null;writeAtomic(MATOME,JSON.stringify(mat));if(M){log(M.title+' '+M.text);if(fetcher.status().cfg?.notify!==false)defaultNotify(M.title,M.text)}}catch(e){log('昨日のまとめ：',e.message)}}
setInterval(morning,+(process.env.KEIRIN_MATOME_MS||5*60e3)).unref();
// 全部の競技のまとめ（6.64.0、zentai.mjs）。記録が増えたときだけ、数え直す
const ZEN=new Map(),zenOf=(k,s,day)=>{const key=day+'|'+s.state.events.length,c=ZEN.get(k);if(c?.s===s&&c.key===key)return c.x;const x=hitotsu([...s.races.values()].map(r=>s.viewOf(r)),day,s.hou,s.sport);ZEN.set(k,{s,key,x});return x};
const zenbu=()=>{const day=jst().slice(0,10);try{return zentai({day,t:Date.parse(now()),kinds:[['keirin','競輪',sys,()=>fetcher.status()],...[['auto','オート',auto],['fune','競艇',fune],['keiba','中央競馬',keiba],['chihou','地方競馬',chihou]].map(([k,n,x])=>[k,n,x?.sys,()=>x.fetch()])].filter(([,,s])=>s).map(([k,name,s,f])=>{const F=f();return {k,name,on:F.cfg?.enabled,plan:yotei(F),x:zenOf(k,s,day)}})})}catch(e){log('全競技のまとめ：',e.message);return null}};
// 競輪とオートの画面に、共通で渡すもの
const common=()=>({zentai:zenbu(),matome:mat.last?.day===dayBefore(jst().slice(0,10))?mat.last:null,auto:!!auto,fune:!!fune,keiba:!!keiba,chihou:!!chihou,rules:rules(),update,backup:{...backup.state,shared:fs.existsSync(path.dirname(SHARED)),files:backup.files()},server:{version:VERSION,loopMs:loopInfo.every,loopLast:loopInfo.last,loopRest:loopInfo.rest,mode:'ターマックス',paired:fs.existsSync(PAIRED),denied,stops:stops.slice(0,5),
  // 見回り（止められても、自動で起動し直すか）：on＝予約できている、can＝追加アプリの命令が入っている
  watch:COMMAND?{on:fs.existsSync(path.join(HOME,'mimawari')),can:fs.existsSync(path.join(process.env.PREFIX,'bin','termux-job-scheduler'))}:null}});
const summary=()=>({...sys.screen(),...common(),fetch:fetcher.status()});
// オート（6.45.0）：競輪と同じ形で渡す。保存の様子だけは、オートの控えのもの
const autoSummary=(sub=auto,loop=autoLoop)=>{const {store,...A}=sub.summary(),C=common();return {...A,...C,backup:{...C.backup,local:store.local?{at:store.local}:null,drive:store.drive?{at:store.drive}:null,error:store.error,size:store.size?{full:store.size}:null,files:[],skipped:null},server:{...C.server,loopRest:loop.rest}}};
const SUBS={auto:{name:'オート',of:()=>auto,loop:autoLoop},fune:{name:'競艇',of:()=>fune,loop:funeLoop},keiba:{name:'中央競馬',of:()=>keiba,loop:keibaLoop},chihou:{name:'地方競馬',of:()=>chihou,loop:chihouLoop}};

answer=async(req,res)=>{
  try{
    // 他のサイトや別の名前からの接続は断る（なりすまし・不正アクセス対策）
    if(!allowedHost(req.headers.host))return deny(res,'接続元が違います');
    const url=new URL(req.url,'http://'+req.headers.host);
    if(url.pathname.startsWith('/api/')){
      // 読むだけの操作も含め、すべて合言葉が要る（他のアプリから記録を読まれないように）
      const origin=req.headers.origin;
      if(origin&&!allowedHost(origin.replace(/^https?:\/\//,'')))return deny(res,'別のサイトからの操作です');
      if(!tokenOK(req.headers['x-keirin']))return deny(res,'許可されていない操作です');
      if(req.method==='GET'&&url.pathname==='/api/summary'){checkSoon();return send(res,200,summary())}
      // 1レースのくわしい中身（7.0.0）：一覧で押したときに、1レースずつ渡す
      if(req.method==='GET'&&url.pathname==='/api/race'){const id=url.searchParams.get('id')||'';return send(res,200,sys.detail(id,fetcher.asaOf(id)))}
      if(req.method==='GET'&&url.pathname==='/api/export')
        // 記録が大きいときは、縮めた形で書き出す（取り込みで、そのまま戻せる）
        return send(res,200,saved.size>20e6?(await packEvents(sys.state.events,{max:Infinity,head:{version:VERSION,exportedAt:now(),integrity:sys.integrity,自己分析:sys.analysis()},tail:{loop:sys.state.loop,drafts:sys.state.drafts}}))[0].text:JSON.stringify(sys.exportJSON()),'application/json; charset=utf-8',{'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent('keirin-v5_'+new Date().toISOString().slice(0,10)+'.json')});
      if(req.method==='POST'&&url.pathname==='/api/paste'){
        const {text}=JSON.parse(await readBody(req,5e6));
        const out=await serial(async()=>{const r=await sys.paste(text);save();return r});
        for(const it of out.items||[])if(it.state==='読み取れない')log('読み取れない：'+it.label+'　'+it.error);
        // 自動取得が「入」なら、貼ったレースをすぐ引き継ぐ（6.48.1。次の見回りを30秒待たない）
        if(out.kind==='予想'&&fetcher.cfg()?.enabled)setTimeout(()=>fetcher.tick().catch(()=>{}),500);
        backup.run(out.kind);return send(res,200,{out,summary:summary()});
      }
      if(req.method==='POST'&&url.pathname==='/api/import'){
        // 控えは、いくつかいっしょに取り込める（全部の控え＋差分）
        const body=JSON.parse(await readBody(req,150e6)),list=(body?.format===SET?body.files||[]:[body]).map(unpack),json=list.some(isRecord)?join(list):list[0];
        if(list.length>1&&!list.some(isRecord))throw Error('いっしょに取り込めるのは、この記録の控えだけです。Ver.4の記録は1つずつ選んでください。');
        log('取り込みを始めます（'+(Array.isArray(json?.races)?json.races.length+'R':Array.isArray(json?.events)?json.events.length+'件':'形式不明')+'）');
        const out=await serial(()=>{
          if(json?.format==='keirin-v5')return restoreFrom(json);
          const r=sys.importV4(json);save();log('取り込み：'+r.added+'R（重複'+r.same+'R・読めない'+r.skipped.length+'R）');return r;
        });
        backup.run('取り込み');return send(res,200,{out,summary:summary()});
      }
      if(req.method==='POST'&&url.pathname==='/api/drive'){
        const {url:u}=JSON.parse(await readBody(req,1e4));
        const r=await setupDrive(HOME,u,process.env.KEIRIN_TEST_DRIVE?{allow:/^http:\/\/127\.0\.0\.1:\d+\/exec$/}:undefined);
        if(!r.ok)return send(res,400,{error:r.error});
        log('ドライブ保存：設定しました（'+r.folder+'）');backup.run('設定');
        return send(res,200,{folder:r.folder,summary:summary()});
      }
      const SUB=/^\/api\/(auto|fune|keiba|chihou)\/(\w+)$/.exec(url.pathname);if(SUB){
        const X=SUBS[SUB[1]],auto=X.of(),autoSummary_=()=>autoSummary(auto,X.loop);if(!auto)return send(res,400,{error:X.name+'を起動できていません'});
        const what=SUB[2];
        if(req.method==='GET'&&what==='summary'){checkSoon();return send(res,200,autoSummary_())}
        if(req.method==='GET'&&what==='race'){const id=url.searchParams.get('id')||'';return send(res,200,auto.detail?auto.detail(id):auto.sys.detail(id))}
        // 入・切はオートだけ。決める時刻・記録だけ・通知は、競輪と共通の設定
        if(req.method==='POST'&&what==='fetch'){const {enabled,nen,...rest}=JSON.parse(await readBody(req,1e4));if(typeof enabled==='boolean')auto.set(enabled);if(typeof nen==='boolean')auto.setNen?.(nen); // nen：過去の成績を1年分に増やす（6.65.0、競艇）
          if(Object.keys(rest).length)fetcher.set(rest);const s=autoSummary_();return send(res,200,{fetch:s.fetch,summary:s})}
        if(req.method==='POST'&&what==='run'){await auto.tick();const s=autoSummary_();return send(res,200,{fetch:s.fetch,summary:s})}
        if(req.method==='POST'&&SUB[1]==='chihou'&&what==='narresults'){
          const body=JSON.parse(await readBody(req,12e6));if(typeof body.data!=='string'||body.data.length>12e6||!/^[A-Za-z0-9+/]+={0,2}$/.test(body.data))throw Error('レース情報ZIPの形式が違います');
          const results=narResults(Buffer.from(body.data,'base64')),out=await auto.rec.narImport(results);if(out.settled)auto.backup().catch(()=>{});return send(res,200,{out,summary:autoSummary_()});
        }
        if(req.method==='POST'&&what==='backup'){await auto.backup(true);return send(res,200,{ok:true})}
        if(req.method==='GET'&&what==='export')return send(res,200,auto.exportText());
        if(req.method==='POST'&&what==='import'){const body=JSON.parse(await readBody(req,150e6)),n=await serial(()=>auto.import(body));log(X.name+'：控えから'+n+'件に戻しました');return send(res,200,{out:{restored:n},summary:autoSummary_()})}
        return send(res,404,{error:'ありません'});
      }
      if(req.method==='GET'&&url.pathname==='/api/fetch')return send(res,200,fetcher.status());
      if(req.method==='POST'&&url.pathname==='/api/fetch'){const body=JSON.parse(await readBody(req,1e4));const st=fetcher.set(body);if(body.enabled)fetcher.tick().catch(()=>{});return send(res,200,{fetch:st,summary:summary()})}
      if(req.method==='POST'&&url.pathname==='/api/result-check'){const st=await fetcher.tick();return send(res,200,{fetch:st,summary:summary()})}
      if(req.method==='POST'&&url.pathname==='/api/fetch/run'){const st=await fetcher.tick(true);return send(res,200,{fetch:st,summary:summary()})}
      // 画面が鍵をしまい終えた知らせ
      if(req.method==='POST'&&url.pathname==='/api/paired'){if(!canReopen())return send(res,200,{ok:false});if(!fs.existsSync(PAIRED)){fs.writeFileSync(PAIRED,now()+'\n');log('画面が鍵をしまいました。これからは、ほかのアプリが画面のページを読んでも鍵は入っていません')}fs.rmSync(OPEN,{force:true});return send(res,200,{ok:true})}
      if(req.method==='POST'&&url.pathname==='/api/backup'){await backup.run('手動');return send(res,200,{backup:backup.state})}
      if(req.method==='POST'&&url.pathname==='/api/update-check'){await checkUpdate();return send(res,200,{update})}
      if(req.method==='POST'&&url.pathname==='/api/update-auto'){upd.auto=JSON.parse(await readBody(req,1e3)).on===true;saveUpd();log('自動の更新を'+(upd.auto?'入':'切')+'にしました');return send(res,200,{update})}
      if(req.method==='POST'&&url.pathname==='/api/update'){await serial(()=>doUpdate());return send(res,200,{ok:true})}
      // スマホ内の控えから戻す（ファイルを選ばずに、画面のボタンだけで）
      if(req.method==='POST'&&url.pathname==='/api/restore-local'){
        const {where,name}=JSON.parse(await readBody(req,1e4));
        const json=backup.read(where,name);if(!json)return send(res,400,{error:'その控えはありません'});
        log('控えから戻します：'+name);
        const out=await serial(()=>restoreFrom(json));
        backup.run('復元');return send(res,200,{out,summary:summary()});
      }
      return send(res,404,{error:'ありません'});
    }
    // 画面のファイル（app と core だけを配る）
    if(url.pathname==='/'||url.pathname==='/app')return send(res,302,'','text/plain; charset=utf-8',{Location:'/app/'});
    let p=url.pathname==='/app/'?'/app/index.html':decodeURIComponent(url.pathname);
    if(!/^\/(app|core)\/[\w.\-/]+$/.test(p)||p.includes('..'))return send(res,404,'ありません','text/plain; charset=utf-8');
    const file=path.join(ROOT,p);
    if(!fs.existsSync(file))return send(res,404,'ありません','text/plain; charset=utf-8');
    let body=fs.readFileSync(file);
    if(p==='/app/index.html')body=body.toString('utf8').replace('__KEIRIN_TOKEN__',handing()?token:'').replace('__KEIRIN_MODE__','server');
    // 書体は中身が変わらないので、端末に置いてよい（開くたびに読み直さない）
    return send(res,200,body,TYPES[path.extname(file)]||'application/octet-stream',path.extname(file)==='.woff2'?{'Cache-Control':'private, max-age=31536000, immutable'}:{});
  }catch(e){send(res,400,{error:e.message})}
};
// 終わる合図（止める・更新・スマホの片づけ）が来たら、保存に失敗しても（空きが無いなど）、必ず終わる（6.63.0。前は、保存に失敗すると終わらず、動き続けて、次の起動が「すでに起動しています」になっていた）
//  6.66.1：「起動しました」より先に受け付ける。前は、起動してすぐの、ごく短い間に合図が来ると、終わる前の保存をせずに終わっていた
const owaru=say=>()=>{HATA?.stop();try{save(true);markAlive(true);if(say)log(say)}catch(e){log('終わる前の保存に失敗しました：',e.message)}process.exit(0)};
process.on('SIGINT',owaru('記録を保存して終了します'));process.on('SIGTERM',owaru());
for(const [req,res] of early.splice(0))answer(req,res);
{
  log('競輪予想 Ver.'+VERSION+' を起動しました → http://127.0.0.1:'+PORT);
  log('記録：'+STATE+'（'+sys.state.events.length+'件の出来事）');
  const cfg=backup.refresh();
  // 新しい作りの控えがまだ無ければ（この版にした直後など）、少したってから全部の控えを作る
  if(backup.first())setTimeout(()=>backup.auto('起動'),60e3).unref();
  log(cfg?'ドライブ保存：有効（'+cfg.folder+'）':'ドライブ保存：未設定（keirin drive で設定のしかたが出ます）');
}
// 6.12.3 止まっていた間の記録：1分ごとに「動いている」印を書く。起動したとき前の印が3分より前なら、その時刻から今までを「止まっていた間」として残す。
// 止めた（keirin stop・更新）ときは印に「止めた」と書くので、スマホに止められた（終了の記録なし）のと区別できる
// 終わり方（6.25.0）：止めた印（keirin stop）があるときと、そのほかの合図（スマホの再起動や電源切れ、更新の命令）を分けて残す
const why=()=>fs.existsSync(path.join(HOME,'tometa'))?'stop':'signal';
function markAlive(clean){try{fs.writeFileSync(ALIVE,JSON.stringify({at:new Date().toISOString(),pid:process.pid,version:VERSION,clean:!!clean,...(clean?{why:why()}:{})}))}catch{}}
{let a=null;try{a=JSON.parse(fs.readFileSync(ALIVE,'utf8'))}catch{}
  const gap=a?.at?Date.now()-Date.parse(a.at):0;
  if(a?.at&&!a.clean){let why=null;try{const t=fs.readFileSync(path.join(HOME,'server.log'),'utf8').slice(-20000).split('\n');let i=t.length-1;while(i>0&&!/ を起動しました/.test(t[i]))i--;why=t.slice(i+1).filter(x=>/Error|FATAL|heap|Killed|終了コード|起動の失敗/.test(x)).slice(-3).join(' ／ ').slice(0,300)||null}catch{}
    ochita.unshift({at:new Date().toISOString(),版:a.version||null,止まっていた秒:Math.round(gap/1e3),手がかり:why});ochita.splice(10);try{writeAtomic(OCHITA,JSON.stringify(ochita))}catch{}}
  if(gap>3*60e3){const how=a.clean?a.why==='stop'?'自分で止めた（keirin stop）':'止める合図で終わった（スマホの再起動・電源切れ、または更新の可能性）':'終了の記録なし（スマホに止められた可能性）';
    stops.unshift({from:a.at,to:new Date().toISOString(),min:Math.round(gap/60e3),how});stops.splice(20);try{fs.writeFileSync(STOPS,JSON.stringify(stops))}catch{}
    log('前回は '+new Date(a.at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})+' まで動いていました（約'+Math.round(gap/60e3)+'分止まっていた・'+how+'）')}}
// 落ちて、すぐ起動し直したとき（6.59.0）：3分より短いと「止まっていた間」に残らず、理由も分からなかった。動作の記録（server.log）の終わりから、失敗の行を拾って残す
// 眠らされていた間（6.23.0）：止められてはいないが、スマホが動きを止めていて、1分ごとの印が3分より空いたとき。起動し直しが無いので、前は記録に残らなかった
const ALIVE_MS=+(process.env.KEIRIN_ALIVE_MS||60e3);let awake=Date.now();
function heartbeat(){const t=Date.now(),gap=t-awake,from=new Date(awake).toISOString();awake=t;markAlive();
  if(gap>3*ALIVE_MS){stops.unshift({from,to:new Date(t).toISOString(),min:Math.round(gap/60e3),how:'眠っていた（スマホが動きを止めていた）'});stops.splice(20);try{fs.writeFileSync(STOPS,JSON.stringify(stops))}catch{}log('約'+Math.round(gap/60e3)+'分眠っていました')}}
markAlive();setInterval(heartbeat,ALIVE_MS).unref();
// 見回りの予約（6.23.0）：画面から更新した直後にも頼んでおく（keirin と打ち直さなくてよいように）
if(COMMAND&&fs.existsSync(path.join(process.env.PREFIX,'bin','termux-job-scheduler')))try{spawn('bash',[COMMAND,'yoyaku'],{stdio:'ignore',detached:true}).on('error',()=>{}).unref()}catch{}
// 想定外の失敗でもサーバーを落とさない（記録して動き続ける）。起動の途中の失敗は、ここに来る前なので、これまでどおり終わる（更新の見張りが、動かない版に気づけるように）
process.on('uncaughtException',e=>log('想定外の失敗：',e?.stack||e));
process.on('unhandledRejection',e=>log('想定外の失敗：',e?.stack||e));
