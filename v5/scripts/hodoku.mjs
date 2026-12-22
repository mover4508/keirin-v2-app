// 控えをほどいて、ふつうの記録（JSON）にする。ドライブの「全部の控え」（zenbu）と「増えた分」（sabun）を、いっしょに渡せばつなぐ。
// 使い方：node scripts/hodoku.mjs 出力.json 控え1.json [控え2.json …]
import fs from 'node:fs';
import {unpack} from '../pack.mjs';
import {join} from '../core/hikae.mjs';
import {System} from '../core/system.mjs';
const [out,...files]=process.argv.slice(2);
if(!files.length){console.error('使い方：node scripts/hodoku.mjs 出力.json 控え1.json [控え2.json …]');process.exit(1)}
const list=files.map(f=>unpack(JSON.parse(fs.readFileSync(f,'utf8')))),j=join(list),chk=System.prototype.verify.call({state:{events:j.events}});
const extra=Object.assign({},...list.sort((a,b)=>String(a.exportedAt).localeCompare(String(b.exportedAt))).map(({自動取得,サーバーの停止})=>({...(自動取得?{自動取得}:{}),...(サーバーの停止?{サーバーの停止}:{})})));
fs.writeFileSync(out,JSON.stringify({...j,integrity:chk,...extra}));
console.log(out+'：'+j.events.length+'件・Ver.'+j.version+'・'+j.exportedAt+'・検査 '+(chk.ok?'異常なし':chk.message));
