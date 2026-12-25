// オートレース版のまとめ役（6.27.0）。競輪のサーバーの中で動く。ここで失敗しても、競輪は止まらない。
// 6.28.0から、1レース目から買い目を出す（6.27.0は、200レースたまるまで記録だけにしていた）。記録・自動取得・保存・画面への受け渡しをする
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {writeAtomic} from '../store.mjs';
import {Kiroku} from './kiroku.mjs';
import {createToru} from './toru.mjs';
export const DRIVE_NAME='keirin-v5_auto.json'; // 受け口が受け取るのは keirin-v5_ で始まる名前だけ
const PACK='keirin-auto-pack';
export const pack=json=>JSON.stringify({format:PACK,説明:'オートレースの予想の記録の控え。競輪の記録ではありません。アプリの「オート」の画面から戻せます。中身（data）は、brotli で縮めて base64 にしたもの。',at:json.at,events:json.events.length,data:zlib.brotliCompressSync(Buffer.from(JSON.stringify(json)),{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:6,[zlib.constants.BROTLI_PARAM_MODE]:zlib.constants.BROTLI_MODE_TEXT}}).toString('base64')});
export const unpackAuto=j=>j?.format===PACK?JSON.parse(zlib.brotliDecompressSync(Buffer.from(String(j.data),'base64'),{maxOutputLength:400e6}).toString('utf8')):j;
export function createAuto({home,now,log=()=>{},send=null,after=()=>{},shared=null,notify,fetchImpl,sleep,every=6*3600e3}){
  const dir=path.join(home,'auto'),K=new Kiroku(dir,{now,log}),st={local:null,drive:null,error:null,sentN:0},SENT=path.join(dir,'okutta.json');
  try{Object.assign(st,JSON.parse(fs.readFileSync(SENT,'utf8')))}catch{}
  const T=createToru({dir,K,now,log,notify,fetchImpl,sleep});
  // 控え：スマホの中はその都度、ドライブは6時間に1回まで（1日4回。1か月1000レースで1回およそ2MBなので、ゴミ箱へ行くのは1日8MBほど）
  let saving=null;
  async function backup(force=false){
    if(saving)return saving;
    // 保存中の印は、終わってから必ず消す（すぐ終わる場合にも残らないように、外側で消す）
    saving=(async()=>{try{
      const n=K.events.length,S=T.samples();if(!n&&!S.length)return;
      // 新しい種類の実物が届いたときは、6時間を待たずに送る（20分あける）。読み方の間違いに早く気づくため
      const kinds=S.map(x=>x.name).sort().join(),ago=st.drive?Date.parse(now())-Date.parse(st.drive):Infinity,fresh=kinds!==st.kinds;
      if(!force&&(ago<(fresh?20*60e3:every)||(st.sentN===n&&!fresh)))return;
      const text=pack(K.export({見本:S,様子:T.status(),組:{params:K.brain.params,pens:K.brain.pens,rounds:K.brain.rounds,changes:K.brain.changes}}));
      for(const d of [path.join(home,'backups'),shared].filter(Boolean))try{fs.mkdirSync(d,{recursive:true});const f=path.join(d,'auto-hikae.json');try{writeAtomic(f,text)}catch{fs.writeFileSync(f,text)}st.local=now()}catch{}
      if(send){const r=await send(DRIVE_NAME,text);if(r?.ok){st.drive=now();st.sentN=n;st.kinds=kinds;st.error=null;after()}else if(r)st.error=r.error}
      writeAtomic(SENT,JSON.stringify({local:st.local,drive:st.drive,error:st.error,sentN:st.sentN,kinds:st.kinds}));
    }catch(e){st.error=e.message;log('オート：控え：',e.message)}})();
    try{await saving}finally{saving=null}
  }
  const day=()=>new Date(Date.parse(now())+9*3600e3).toISOString().slice(0,10);
  const timers=[];
  return {K,T,backup,quiet:T.quiet,
    summary:()=>({now:now(),fetch:T.status(),...K.summary(day()),backup:{local:st.local,drive:st.drive,error:st.error}}),
    set:on=>T.set(on),
    import:j=>K.import(unpackAuto(j)),
    // メタループ：1分に1回、組を少し変えて全部の記録で試す（1回は、600レースで0.1秒ほど）
    start(){T.start();const a=setInterval(()=>{try{K.loop()}catch(e){log('オート：',e.message)}},60e3),b=setInterval(()=>backup(),10*60e3);a.unref?.();b.unref?.();timers.push(a,b)},
    stop(){T.stop();timers.forEach(clearInterval)}};
}
