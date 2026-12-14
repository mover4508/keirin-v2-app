#!/usr/bin/env node
// ドライブ受け口の設定（keirin drive 受け口のアドレス）。鍵はスマホの中だけに保存する。
import os from 'node:os';
import path from 'node:path';
import {setupDrive} from './drive.mjs';
const HOME=process.env.KEIRIN_HOME||path.join(os.homedir(),'keirin-data');
const url=(process.argv[2]||'').trim();
if(!url){console.log('受け口のアドレスを付けて入力してください。\n例：keirin drive https://script.google.com/macros/s/……/exec');process.exit(1)}
console.log('受け口につないでいます…');
const r=await setupDrive(HOME,url);
if(!r.ok){console.log('つなげませんでした：'+r.error);process.exit(1)}
console.log('設定しました。これから記録のたびに、ドライブの「'+r.folder+'」フォルダへ保存します。');
