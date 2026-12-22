#!/usr/bin/env node
// 競輪予想 Ver.6 のサーバー（ターマックスで動かす）。記録の形・保存場所はVer.5と同じ。
// ・スマホの中だけで動く（127.0.0.1 だけで受け付け、外からはつながらない）。
// ・画面を閉じていても、学習のループ（メタループ）を回し続ける。
// ・記録のたびに、スマホ内の控えとグーグルドライブ（受け口を設定した場合）へ保存する。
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
import {createFetcher} from './fetcher.mjs';
import {pack,unpack} from './pack.mjs';

const ROOT=path.dirname(fileURLToPath(import.meta.url));
const PORT=+(process.env.KEIRIN_PORT||5555),HOST='127.0.0.1';
const HOME=process.env.KEIRIN_HOME||path.join(os.homedir(),'keirin-data');
const ALIVE=path.join(HOME,'alive.json'),STOPS=path.join(HOME,'stops.json'),stops=(()=>{try{return JSON.parse(fs.readFileSync(STOPS,'utf8'))}catch{return []}})();
const SHARED=path.join(os.homedir(),'storage','shared','Documents','競輪予想Ver5');
const LOOP_MS=+(process.env.KEIRIN_LOOP_MS||15000);
fs.mkdirSync(HOME,{recursive:true,mode:0o700});
const STATE=path.join(HOME,'state.json'),LOOP=path.join(HOME,'loop.json'),TOKEN_FILE=path.join(HOME,'token'),JOURNAL=path.join(HOME,'events.add.jsonl');
const FULL_EVERY=+(process.env.KEIRIN_FULL_MS||30*60e3);
const token=fs.existsSync(TOKEN_FILE)?fs.readFileSync(TOKEN_FILE,'utf8').trim():(()=>{const t=crypto.randomBytes(24).toString('hex');fs.writeFileSync(TOKEN_FILE,t,{mode:0o600});return t})();
// 試験用：KEIRIN_TEST_NOW を指定すると、その時刻から時計を進める（本番では使わない）。
const T0=process.env.KEIRIN_TEST_NOW?Date.parse(process.env.KEIRIN_TEST_NOW)-Date.now():0;
const now=()=>new Date(Date.now()+T0).toISOString();
const log=(...a)=>console.log(new Date().toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo'}),...a);

// 記録の読み込み（6.9.1）：state.json（全体）に、その後に足した出来事（追記の控え events.add.jsonl）をつなぐ。
// 控えの行は、番号と前の出来事の指紋がつながるものだけ使う（途中で切れた行・つながらない行から先は使わない）
function readState(){
  const st=JSON.parse(fs.readFileSync(STATE,'utf8'));
  if(fs.existsSync(JOURNAL)){const ev=st.events||(st.events=[]);let added=0;
    for(const line of fs.readFileSync(JOURNAL,'utf8').split('\n')){if(!line.trim())continue;let e;try{e=JSON.parse(line)}catch{break}
      if(e.seq<=ev.length){if(ev[e.seq-1]?.hash===e.hash)continue;break}
      if(e.seq!==ev.length+1||(ev.length&&e.prev!==ev[ev.length-1].hash))break;
      ev.push(e);added++}
    if(added)log('追記の控えから'+added+'件の出来事をつなぎました')}
  return st;
}
let sys;
try{sys=fs.existsSync(STATE)?new System(readState(),{weather:forecast,now}):new System(emptyState(now()),{weather:forecast,now})}
catch(e){log('記録を読めません：',e.message,'→ 空の記録で始め、元のファイルは state.broken.json に残します');
  if(fs.existsSync(STATE))fs.renameSync(STATE,path.join(HOME,'state.broken.json'));sys=new System(emptyState(now()),{weather:forecast,now})}
// 学習のループの状態は別のファイル（loop.json）に小さく保存している。新しい方を使う。
try{if(fs.existsSync(LOOP)){const L=JSON.parse(fs.readFileSync(LOOP,'utf8'));if(L&&(L.rounds||0)>=(sys.state.loop?.rounds||0))sys.state.loop=L}}catch(e){log('学習のループの記録を読めません：',e.message)}
// 学習のループの記録を読み直した後にも、版の更新で変えた既定の後検証を登録する（6.7.1：前は読み直しで消えていた）
sys.defaultChanges();
if(!sys.integrity.ok)log('注意：',sys.integrity.message);

// 書き込みは一時ファイル→置き換え（途中で落ちても壊れない）。学習のループの状態は loop.json に小さく書く。
// 記録（6.9.1）：足した出来事は追記の控え（events.add.jsonl）に1行ずつ足し、記録全体（state.json）は30分ごと・貼り付け途中が変わった時・終わる時に書き直す。
// （自動取得で1日に数百の出来事が増えるため。毎回全体を書き直すと、記録が数十MBになったとき1日に数GBを書き、スマホの電池と記憶装置の負担になる）
const writeAtomic=(file,text)=>{const tmp=file+'.tmp';fs.writeFileSync(tmp,text);fs.renameSync(tmp,file)};
function saveLoop(){writeAtomic(LOOP,JSON.stringify(sys.state.loop))}
const saved={n:-1,hash:'',drafts:null,fullAt:0,fullN:-1};
function save(full){
  const ev=sys.state.events,n=ev.length,drafts=JSON.stringify(sys.state.drafts);
  const same=saved.n>=0&&saved.n<=n&&(saved.n===0||ev[saved.n-1]?.hash===saved.hash);
  if(full||!same||drafts!==saved.drafts||(n>saved.fullN&&Date.now()-saved.fullAt>=FULL_EVERY)){
    if(full||!same||drafts!==saved.drafts||n!==saved.fullN){writeAtomic(STATE,JSON.stringify(sys.state));try{fs.writeFileSync(JOURNAL,'')}catch{}}
    saved.fullAt=Date.now();saved.fullN=n;
  }else if(n>saved.n)fs.appendFileSync(JOURNAL,ev.slice(saved.n).map(e=>JSON.stringify(e)).join('\n')+'\n');
  saved.n=n;saved.hash=ev[n-1]?.hash||'';saved.drafts=drafts;
  saveLoop();
}
save(true);
// 追記の控えがたまっていれば、30分ごとに記録全体へまとめる
setInterval(()=>{if(saved.n>saved.fullN&&Date.now()-saved.fullAt>=FULL_EVERY)serial(()=>save(true)).catch(e=>log('保存：',e.message))},Math.min(FULL_EVERY,5*60e3)).unref();
const backup={local:null,drive:null,driveReady:false,folder:null,error:null,shared:false,files:[]};
// 控えのファイル名には記録の目印（_c＋8文字）を付ける。古い控えを消すのは同じ目印のものだけ（入れ直した後の新しい記録で、前の記録の控えを消さない・上書きしない）。
const BACKUP_NAME=/^keirin-v5_[\w.\-]+\.json$/;
const backupDirs=()=>[{key:'termux',label:'ターマックスの中',dir:path.join(HOME,'backups')},...(fs.existsSync(path.dirname(SHARED))?[{key:'shared',label:'スマホの「ドキュメント／競輪予想Ver5」',dir:SHARED}]:[])];
// 控えの中身の目印（最初の出来事の指紋の先頭8文字）と出来事の数。名前に目印が無い古い形式の控えは、中身を読んで調べる（1回読んだら覚えておく）
const fileInfo=new Map();
function infoOf(file,name,st){
  const key=file+'|'+st.mtimeMs+'|'+st.size;if(fileInfo.has(key))return fileInfo.get(key);
  let chain=/_c([0-9a-f]{8})\.json$/.exec(name)?.[1]||null,count=null;
  try{const fd=fs.openSync(file,'r'),buf=Buffer.alloc(600);fs.readSync(fd,buf,0,600,0);fs.closeSync(fd);count=+(/"integrity":\{"ok":(?:true|false),"count":(\d+)/.exec(buf.toString('utf8'))?.[1]??NaN)}catch{}
  if(!chain){try{chain=/"hash":"([0-9a-f]{8})[0-9a-f]{56}"/.exec(fs.readFileSync(file,'utf8'))?.[1]||null}catch{}}
  const v={chain,count:Number.isFinite(count)?count:null};fileInfo.set(key,v);return v;
}
// 復元に使える控え：記録の目印ごとに新しいものを1つずつ（今の記録のもの・中身が空のものは除く）。新しい順に5つまで
function localBackups(){
  const all=[],cur=sys.chain;
  for(const d of backupDirs()){try{for(const name of fs.readdirSync(d.dir)){if(!BACKUP_NAME.test(name))continue;const file=path.join(d.dir,name),st=fs.statSync(file),i=infoOf(file,name,st);
    if(!i.chain||i.count===0)continue;
    all.push({where:d.key,label:d.label,name,at:st.mtime.toISOString(),size:st.size,chain:i.chain,count:i.count})}}catch{}}
  all.sort((a,b)=>b.at.localeCompare(a.at));
  const seen=new Set(),out=[];
  for(const f of all){if(f.chain===cur||seen.has(f.chain))continue;seen.add(f.chain);out.push(f);if(out.length>=5)break}
  return out;
}
// 復元：記録が空なら控えをそのまま使い、記録があれば今の記録を脇に残してから、控えに今の記録を足し合わせる（System.merge）
function restoreFrom(json){
  if(!sys.state.events.length){sys=System.restore(json,{weather:forecast,now});save(true);return {restored:sys.state.events.length,added:{races:0,updates:0,results:0}}}
  const aside=path.join(HOME,'state.before-restore-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json');
  writeAtomic(aside,JSON.stringify(sys.state));
  const r=System.merge(json,sys.state,{weather:forecast,now});sys=r.sys;save(true);
  log('復元：控えに今の記録を足しました（レース'+r.added.races+'・結果'+r.added.results+'）。前の記録は '+aside+' に残しました');
  return {restored:sys.state.events.length,added:r.added,aside};
}
const DRIVE_FILE=path.join(HOME,'drive.json');
const driveConfig=()=>{try{return JSON.parse(fs.readFileSync(DRIVE_FILE,'utf8'))}catch{return null}};
const jstDay=()=>new Date(Date.now()+9*3600e3).toISOString().slice(0,10);
let uploading=false,again=false;
async function doBackup(reason){
  backup.shared=fs.existsSync(path.dirname(SHARED));
  // 記録が空のときは保存しない（入れ直した直後などに、空の記録で控えを上書きしない）
  if(!sys.state.events.length){backup.skipped='記録が空のため、保存していません';return}
  backup.skipped=null;
  const c=sys.chain,stamp=new Date().toISOString().replace(/[:.]/g,'-'),name='keirin-v5_'+stamp+'_c'+c+'.json',plain=JSON.stringify(sys.exportJSON());
  // 控えの大きさ（6.9.1）：ドライブの受け口（グーグルのアプリスクリプト）は1回に約50MBまで。大きくなったら縮めて保存する（6.11.0）
  const P=pack(JSON.parse(plain)),body=P.text;backup.size=Buffer.byteLength(plain);backup.packed=P.packed;backup.sentSize=Buffer.byteLength(body);
  for(const {dir} of backupDirs()){
    try{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,name),body);
      // 残すのは、新しい10個と、30日分の各日の最後の1個（6.9.1。前は新しい30個だけで、自動取得では1日分も残らなかった）
      const old=fs.readdirSync(dir).filter(f=>f.startsWith('keirin-v5_')&&f.endsWith('_c'+c+'.json')).sort(),keep=new Set(old.slice(-10)),days=new Map();
      for(const f of old)days.set(f.slice(10,20),f);
      for(const [d,f] of [...days].slice(-30))keep.add(f);
      for(const f of old)if(!keep.has(f))fs.unlinkSync(path.join(dir,f));
      backup.local={at:new Date().toISOString(),dir}}catch(e){backup.error='スマホ内の控え：'+e.message}
  }
  const cfg=driveConfig();backup.driveReady=!!cfg;backup.folder=cfg?.folder||null;
  if(!cfg)return;
  // ドライブには、その日の分を1つのファイルにまとめる（最新版も受け口が残す）。送信中なら終わってからもう一度送る。
  if(uploading){again=true;return}
  uploading=true;
  try{
    do{again=false;
      // ドライブの控えには、自動取得の状態と読み取れなかったページの見本も入れる（次の版で読み取りを直すため。復元では使わない）
      const r=await sendDrive(cfg,'keirin-v5_'+jstDay()+'_c'+sys.chain+'.json',pack({...sys.exportJSON(),自動取得:fetcher.diag(),サーバーの停止:stops.slice(0,10)}).text);
      if(r.ok){backup.drive={at:new Date().toISOString(),reason};backup.error=null}else{backup.error='ドライブ：'+r.error;log('ドライブ保存：',r.error)}
    }while(again);
  }finally{uploading=false}
}
// 操作は1つずつ順番に（同時に書き換えない）
let queue=Promise.resolve();
const serial=fn=>{const p=queue.then(fn);queue=p.catch(()=>{});return p};

// 学習のループ：上限なく回し続ける。1周にかかった計算の時間を、計算の割合（変数・初め5%）で割った間隔で回す。記録が増えて1周が重くなっても、電池を使い切らない。
// 6.18.0：1周を細かく区切り、合間に画面や自動取得の仕事を通す（前は1周の間、画面が止まっていた）。することが無ければ1分休む
let lastLoopSave=0;const loopInfo={every:LOOP_MS,last:0,rest:false},breath=()=>new Promise(r=>setImmediate(r));
async function loopTick(){
  const cur=sys;
  try{const e=await cur.explore(breath);if(sys!==cur)return;
    loopInfo.last=e.busy||0;loopInfo.rest=!!e.rest;loopInfo.every=Math.max(e.rest?Math.max(LOOP_MS,Math.min(60e3,LOOP_MS*4)):LOOP_MS,loopInfo.last/Math.max(.001,cur.state.loop.params?.share??.05));
    if(e.adopt){await serial(()=>save());doBackup('採用').catch(x=>log('保存：',x.message));log('学習のループ：',e.text)}
    else if(!e.rest&&Date.now()-lastLoopSave>60000){saveLoop();lastLoopSave=Date.now()}}
  catch(e){log('学習のループ：',e.message);loopInfo.every=Math.max(LOOP_MS,60e3)}
  finally{setTimeout(loopTick,loopInfo.every)}
}
setTimeout(loopTick,LOOP_MS);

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
  'Cache-Control':'no-store'};
function send(res,code,body,type='application/json; charset=utf-8',extra={}){res.writeHead(code,{...headers,'Content-Type':type,...extra});res.end(typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body))}
function readBody(req,limit=30e6){return new Promise((ok,ng)=>{let n=0;const parts=[];req.on('data',c=>{n+=c.length;if(n>limit){ng(Error('大きすぎます'));req.destroy()}else parts.push(c)});req.on('end',()=>ok(Buffer.concat(parts).toString('utf8')));req.on('error',ng)})}
// 新しい版の確認と更新（6.2.0）：ギットハブの公開リポジトリ（決まった1か所）だけを見る。更新は「早送りだけ」（手元を書き換えない）。
// 更新したらサーバーを終え、見張り役（supervise.sh）が新しい版で起動し直す。記録（keirin-data）には触れない。
const REPO=path.dirname(ROOT);
const update={current:VERSION,latest:null,available:false,checked:null,error:null,busy:false};
const git=(args,timeout=60000)=>new Promise(ok=>execFile('git',['-C',REPO,...args],{timeout},(e,out,err)=>ok({ok:!e,out:String(out||''),err:String(err||e?.message||'')})));
const verNum=v=>String(v||'').split('.').map(Number).reduce((a,x)=>a*1000+(x||0),0);
let checking=null,lastTry=0;
// 画面を開いたときにも確かめる（前に確かめてから3分たっていれば。通信できなかったときも3分は待つ）。合流してすぐに「更新する」が出るように（6.3.3、6.6.0で10分→3分。保存タブの「新しい版を確かめる」ですぐにも確かめられる）
const checkSoon=()=>{if(checking||process.env.KEIRIN_NO_UPDATE||Date.now()-lastTry<3*60e3)return;lastTry=Date.now();checking=checkUpdate().catch(()=>{}).finally(()=>{checking=null})};
async function checkUpdate(){
  if(process.env.KEIRIN_NO_UPDATE||!fs.existsSync(path.join(REPO,'.git')))return;
  const f=await git(['fetch','-q','origin','main']);
  if(!f.ok){update.error='新しい版を確かめられません（通信を確かめてください）';return}
  const s=await git(['show','origin/main:v5/core/system.mjs']);
  const v=/export const VERSION='([\d.]+)'/.exec(s.out)?.[1]||null;
  Object.assign(update,{latest:v,available:!!v&&verNum(v)>verNum(VERSION),checked:new Date().toISOString(),error:null});
}
setTimeout(checkSoon,5000);setInterval(checkSoon,30*60e3).unref();
async function doUpdate(){
  if(update.busy)throw Error('更新中です');
  update.busy=true;
  try{
    const p=await git(['pull','-q','--ff-only','origin','main'],120000);
    if(!p.ok)throw Error('更新できませんでした（'+p.err.trim().split('\n').pop()+'）');
    // 命令（keirin）も新しくする。入れ場所はターマックスの決まった場所
    const bin=process.env.PREFIX?path.join(process.env.PREFIX,'bin','keirin'):null;
    if(bin)try{fs.copyFileSync(path.join(ROOT,'keirin'),bin);fs.chmodSync(bin,0o755)}catch{}
    save(true);log('更新しました。新しい版で起動し直します');
    // 見張り役（supervise.sh）なしで動いていたとき（6.7.2）：終わる前に見張り役を起動しておく（3秒待ってから。前の版が番号を空けるのを待つ）。
    // 前は、見張り役がアンドロイドに止められていると、更新のあと起動し直されず「接続が拒否されました」になっていた
    if(!process.env.KEIRIN_SUPERVISED&&!process.env.KEIRIN_NO_RESPAWN)try{const out=fs.openSync(path.join(HOME,'server.log'),'a');
      spawn('bash',['-c','sleep 3; exec bash "$0"',path.join(ROOT,'supervise.sh')],{detached:true,stdio:['ignore',out,out],env:process.env}).unref();log('見張り役を起動しました')}
      catch(e){log('見張り役を起動できません：',e.message)}
    setTimeout(()=>process.exit(0),800);
  }finally{update.busy=false}
}
// 自動取得（6.9.0）：利用者が入にしたときだけ、締切の前後に取りに行く。記録の書き換えは、ほかの操作と同じく1つずつ順番に
// 自動取得の控え（スマホ内・ドライブ）は、まとめて30分に1回（6.9.1。予想・結果のたびに記録全体を送らない）
let autoTimer=null,autoLast=0;
function backupAuto(reason){if(autoTimer)return;const wait=Math.max(0,autoLast+FULL_EVERY-Date.now());
  autoTimer=setTimeout(()=>{autoTimer=null;autoLast=Date.now();doBackup(reason).catch(e=>log('保存：',e.message))},wait);autoTimer.unref?.()}
const fetcher=createFetcher({home:HOME,getSys:()=>sys,run:fn=>serial(fn),save:()=>save(),backup:backupAuto,now,log});
if(!process.env.KEIRIN_NO_FETCH)fetcher.start();
const summary=()=>({...sys.screen(),fetch:fetcher.status(),update,backup:{...backup,shared:fs.existsSync(path.dirname(SHARED)),files:localBackups()},server:{version:VERSION,loopMs:loopInfo.every,loopLast:loopInfo.last,loopRest:loopInfo.rest,mode:'ターマックス',denied,stops:stops.slice(0,5)}});

http.createServer(async(req,res)=>{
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
      if(req.method==='GET'&&url.pathname==='/api/export')
        return send(res,200,JSON.stringify(sys.exportJSON()),'application/json; charset=utf-8',{'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent('keirin-v5_'+new Date().toISOString().slice(0,10)+'.json')});
      if(req.method==='POST'&&url.pathname==='/api/paste'){
        const {text}=JSON.parse(await readBody(req,5e6));
        const out=await serial(async()=>{const r=await sys.paste(text);save();return r});
        for(const it of out.items||[])if(it.state==='読み取れない')log('読み取れない：'+it.label+'　'+it.error);
        doBackup(out.kind).catch(e=>log('保存：',e.message));return send(res,200,{out,summary:summary()});
      }
      if(req.method==='POST'&&url.pathname==='/api/import'){
        const json=unpack(JSON.parse(await readBody(req)));
        log('取り込みを始めます（'+(Array.isArray(json?.races)?json.races.length+'R':Array.isArray(json?.events)?json.events.length+'件':'形式不明')+'）');
        const out=await serial(()=>{
          if(json?.format==='keirin-v5')return restoreFrom(json);
          const r=sys.importV4(json);save();log('取り込み：'+r.added+'R（重複'+r.same+'R・読めない'+r.skipped.length+'R）');return r;
        });
        doBackup('取り込み').catch(e=>log('保存：',e.message));return send(res,200,{out,summary:summary()});
      }
      if(req.method==='POST'&&url.pathname==='/api/drive'){
        const {url:u}=JSON.parse(await readBody(req,1e4));
        const r=await setupDrive(HOME,u,process.env.KEIRIN_TEST_DRIVE?{allow:/^http:\/\/127\.0\.0\.1:\d+\/exec$/}:undefined);
        if(!r.ok)return send(res,400,{error:r.error});
        log('ドライブ保存：設定しました（'+r.folder+'）');doBackup('設定').catch(e=>log('保存：',e.message));
        return send(res,200,{folder:r.folder,summary:summary()});
      }
      if(req.method==='GET'&&url.pathname==='/api/fetch')return send(res,200,fetcher.status());
      if(req.method==='POST'&&url.pathname==='/api/fetch'){const body=JSON.parse(await readBody(req,1e4));const st=fetcher.set(body);if(body.enabled)fetcher.tick().catch(()=>{});return send(res,200,{fetch:st,summary:summary()})}
      if(req.method==='POST'&&url.pathname==='/api/fetch/run'){const st=await fetcher.tick(true);return send(res,200,{fetch:st,summary:summary()})}
      if(req.method==='POST'&&url.pathname==='/api/backup'){await doBackup('手動');return send(res,200,{backup})}
      if(req.method==='POST'&&url.pathname==='/api/update-check'){await checkUpdate();return send(res,200,{update})}
      if(req.method==='POST'&&url.pathname==='/api/update'){await serial(()=>doUpdate());return send(res,200,{ok:true})}
      // スマホ内の控えから戻す（ファイルを選ばずに、画面のボタンだけで）
      if(req.method==='POST'&&url.pathname==='/api/restore-local'){
        const {where,name}=JSON.parse(await readBody(req,1e4));
        const d=backupDirs().find(x=>x.key===where);
        if(!d||!BACKUP_NAME.test(String(name||'')))return send(res,400,{error:'その控えはありません'});
        const file=path.join(d.dir,name);if(!fs.existsSync(file))return send(res,400,{error:'その控えはありません'});
        log('控えから戻します：'+name);
        const out=await serial(()=>restoreFrom(unpack(JSON.parse(fs.readFileSync(file,'utf8')))));
        doBackup('復元').catch(e=>log('保存：',e.message));return send(res,200,{out,summary:summary()});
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
    if(p==='/app/index.html')body=body.toString('utf8').replace('__KEIRIN_TOKEN__',token).replace('__KEIRIN_MODE__','server');
    // 書体は中身が変わらないので、端末に置いてよい（開くたびに読み直さない）
    return send(res,200,body,TYPES[path.extname(file)]||'application/octet-stream',path.extname(file)==='.woff2'?{'Cache-Control':'private, max-age=31536000, immutable'}:{});
  }catch(e){send(res,400,{error:e.message})}
}).on('error',e=>{if(e.code==='EADDRINUSE'){log('すでに起動しています（'+PORT+'番）');process.exit(3)}log('サーバーの失敗：',e.message)}).listen(PORT,HOST,()=>{
  log('競輪予想 Ver.'+VERSION+' を起動しました → http://127.0.0.1:'+PORT);
  log('記録：'+STATE+'（'+sys.state.events.length+'件の出来事）');
  const cfg=driveConfig();backup.driveReady=!!cfg;backup.folder=cfg?.folder||null;
  log(cfg?'ドライブ保存：有効（'+cfg.folder+'）':'ドライブ保存：未設定（keirin drive で設定のしかたが出ます）');
});
// 6.12.3 止まっていた間の記録：1分ごとに「動いている」印を書く。起動したとき前の印が3分より前なら、その時刻から今までを「止まっていた間」として残す。
// 止めた（keirin stop・更新）ときは印に「止めた」と書くので、スマホに止められた（終了の記録なし）のと区別できる
function markAlive(clean){try{fs.writeFileSync(ALIVE,JSON.stringify({at:new Date().toISOString(),pid:process.pid,version:VERSION,clean:!!clean}))}catch{}}
{let a=null;try{a=JSON.parse(fs.readFileSync(ALIVE,'utf8'))}catch{}
  const gap=a?.at?Date.now()-Date.parse(a.at):0;
  if(gap>3*60e3){const how=a.clean?'止めた（keirin stop・更新）':'終了の記録なし（スマホに止められた可能性）';
    stops.unshift({from:a.at,to:new Date().toISOString(),min:Math.round(gap/60e3),how});stops.splice(20);try{fs.writeFileSync(STOPS,JSON.stringify(stops))}catch{}
    log('前回は '+new Date(a.at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})+' まで動いていました（約'+Math.round(gap/60e3)+'分止まっていた・'+how+'）')}}
markAlive();setInterval(()=>markAlive(),60e3).unref();
// 想定外の失敗でもサーバーを落とさない（記録して動き続ける）
process.on('uncaughtException',e=>log('想定外の失敗：',e?.stack||e));
process.on('unhandledRejection',e=>log('想定外の失敗：',e?.stack||e));
process.on('SIGINT',()=>{save(true);markAlive(true);log('記録を保存して終了します');process.exit(0)});
process.on('SIGTERM',()=>{save(true);markAlive(true);process.exit(0)});
