#!/usr/bin/env node
// ドライブ受け口の設定（keirin drive 受け口のアドレス）。鍵はスマホの中だけに保存する。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {pingDrive} from './drive.mjs';

const HOME=process.env.KEIRIN_HOME||path.join(os.homedir(),'keirin-data');
const FILE=path.join(HOME,'drive.json');
const url=(process.argv[2]||'').trim();
if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)){
  console.log('受け口のアドレスを付けて入力してください。');
  console.log('例：keirin drive https://script.google.com/macros/s/……/exec');
  process.exit(1);
}
fs.mkdirSync(HOME,{recursive:true,mode:0o700});
const old=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):null;
const token=old?.token||crypto.randomBytes(32).toString('hex');
console.log('受け口につないでいます…');
const r=await pingDrive({url,token});
if(!r.ok){console.log('つなげませんでした：'+r.error);process.exit(1)}
fs.writeFileSync(FILE,JSON.stringify({url,token,folder:r.folder,at:new Date().toISOString()}),{mode:0o600});
console.log('設定しました。これから記録のたびに、ドライブの「'+r.folder+'」フォルダへ保存します。');
