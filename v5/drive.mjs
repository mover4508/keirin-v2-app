// ドライブ受け口（グーグルのアプリスクリプト）へ記録を送る。外部の部品は使わない。
async function post(url,body,timeout=90000){
  const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),timeout);
  try{
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain; charset=utf-8'},body:JSON.stringify(body),redirect:'follow',signal:ctl.signal});
    const text=await res.text();
    try{return JSON.parse(text)}catch{return {ok:false,error:res.status===200?'受け口の応答を読めません（公開の設定が「全員」になっているか確認してください）':'受け口の応答 '+res.status}}
  }catch(e){return {ok:false,error:e.name==='AbortError'?'時間切れ':'通信できません（'+e.message+'）'}}
  finally{clearTimeout(t)}
}
export const pingDrive=({url,token})=>post(url,{token,ping:true},30000);
// 鍵が違う：ターマックスを入れ直すと、この端末の鍵が新しくなる。受け口は最初に届いた鍵だけを受け付けるため、どうすればよいかも返す
const KEY_HELP='鍵が違います。ターマックスを入れ直すと鍵が変わります。受け口を新しく作ってつなぎ直すか、受け口のエディタで resetKey を1回実行してから「つなぐ」を押してください。';
const help=r=>r&&!r.ok&&r.error==='鍵が違います'?{...r,error:KEY_HELP}:r;
// 待つ長さは、送る大きさに合わせてのばす（遅い回線でも毎秒50KBは出るとみなす）
export const sendDrive=async({url,token},name,content)=>help(await post(url,{token,name,content},90e3+content.length/50));

// 受け口の設定（画面からでもターマックスからでも同じ処理）。鍵はスマホの中だけ（drive.json）に保存する。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export const DRIVE_URL=/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
export async function setupDrive(home,url,{allow=DRIVE_URL}={}){
  url=String(url||'').trim();
  if(!allow.test(url))return {ok:false,error:'受け口のアドレスではありません（https://script.google.com/macros/s/…/exec の形）。'};
  const file=path.join(home,'drive.json');
  fs.mkdirSync(home,{recursive:true,mode:0o700});
  let old=null;try{old=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
  const token=old?.token||crypto.randomBytes(32).toString('hex');
  const r=help(await pingDrive({url,token}));
  if(!r.ok)return {ok:false,error:r.error};
  fs.writeFileSync(file,JSON.stringify({url,token,folder:r.folder,at:new Date().toISOString()}),{mode:0o600});
  return {ok:true,folder:r.folder};
}
