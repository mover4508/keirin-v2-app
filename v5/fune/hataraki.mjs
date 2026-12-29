// 別の働き手（6.65.0）：腕試しと学び直し（renshu.mjs）を、サーバーとは別のプログラムで行う。競艇と中央競馬で使う。
//  ・前は、サーバーの中で計算していた。1年分で学ぶと、その間だけメモリが約150MB増える。メモリを多く使うプログラムほど、スマホに止められやすく、止まると、その間の予想がぜんぶ抜ける
//  ・別にしておけば、止められるのはこの働き手だけで、予想は続く。終わればメモリも全部返る。計算は半分の時間は休み、優先度も下げる
//  ・受け取り：置き場所の <競技>/shigoto.json、渡し：shigoto-ato.json。通信はしない。記録には触らない（書くのは、答えのファイルだけ）
//  使い方（サーバーが動かす）：node fune/hataraki.mjs 置き場所 競技
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {writeAtomic} from '../store.mjs';
import {createKako,FUNE_X} from './manabi.mjs';
import {createFan} from './kibetsu.mjs';
import {renshu} from './renshu.mjs';
const [,,home,key]=process.argv,dir=path.join(home,key),parent=process.ppid;
if(!['fune','keiba','chihou'].includes(key)||!fs.existsSync(dir))process.exit(2);
try{os.setPriority(10)}catch{}
// サーバーが終わったら、いっしょに終わる
setInterval(()=>{if(process.ppid!==parent)process.exit(3)},5e3).unref();
const J=JSON.parse(fs.readFileSync(path.join(dir,'shigoto.json'),'utf8')),X=key==='keiba'?(await import('../keiba/index.mjs')).KEIBA_X:key==='chihou'?(await import('../chihou/index.mjs')).CHIHOU_X:FUNE_X,kako=createKako(dir);kako.fan=key==='fune'?createFan(dir):null;
let t0=Date.now(),said=0;const breath=async()=>{const used=Date.now()-t0;await new Promise(r=>setTimeout(r,J.yasumi===0?0:Math.min(500,used)));t0=Date.now()};
const out=await renshu({id:J.id,kako,days:J.days,cfg:J.cfg,pol:J.pol,now:()=>J.at,warm:J.warm,min:J.min??undefined,X,breath,say:p=>{if(Date.now()-said>2e3){said=Date.now();console.log(JSON.stringify(p))}}});
writeAtomic(path.join(dir,'shigoto-ato.json'),JSON.stringify({at:J.at,out}));
process.exit(0);
