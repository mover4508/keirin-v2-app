// はじめの学び（core/tane/）を作る。作り手の記録から、まとめた数だけを取り出し、名前やレースごとの記録が入っていないことを確かめてから書く。
//  使い方：node scripts/tane.mjs 番号（例 20261228） 競輪の記録.json [オートの控え.json]
//  いちど出した番号のファイルは書き換えない（その数値で始めた人の予想が変わるため）。作り直すときは、新しい番号にする
import fs from 'node:fs';
import path from 'node:path';
import {System} from '../core/system.mjs';
import {AutoSystem} from '../auto/hontai.mjs';
import {unpackAuto} from '../auto/index.mjs';
import {newBrain,learnOne,sortRaces,settled} from '../core/brain.mjs';
import {makeTane,check} from '../core/tane.mjs';
import {DIR,sumOf} from '../tane.mjs';
const [no,kei,oto]=process.argv.slice(2);if(!/^\d{8}$/.test(no||'')||!kei){console.error('使い方：node scripts/tane.mjs 番号（8けたの日付） 競輪の記録.json [オートの控え.json]');process.exit(1)}
const now=()=>new Date().toISOString();
function put(sys,sport){
  const L=sortRaces([...sys.races.values()].filter(settled)),first=new sys.constructor({format:'keirin-v5',...(sport?{sport}:{}),events:[]},{now}),B=newBrain({cfg:first.cfg,pol:first.pol}); // 予想の変数・買い方は、この版の初めの値で学び直す
  for(const r of L)learnOne(B,r,false);
  const id=(sport||'keirin')+'-'+no,T=JSON.parse(JSON.stringify(makeTane(B,{id,sport,races:B.loss.length,until:L.at(-1).date})));T.sum=sumOf(T);
  // 記録に出てくる名前・所属・コメントなどの言葉を全部集めて、1つも入っていないことを確かめる
  const names=new Set();for(const r of sys.races.values())for(const x of r.riders||[])for(const v of [x.name,x.code])if(v)for(const w of [String(v),...String(v).split(/[\s　]+/)])if(w.length>1&&!/^\d+$/.test(w))names.add(w);
  for(const r of sys.races.values())names.delete(r.venue); // 場の名前と同じ字の名字（川口など）は、場の名前として入っているもの。姓名がそろった名前は、全部調べる
  const bad=check(T,[...names]);if(bad.length){console.error(id+'：書きません。'+bad.join('、'));process.exit(1)}
  const f=path.join(DIR,id+'.json');fs.mkdirSync(DIR,{recursive:true});if(fs.existsSync(f)){console.error(id+'：同じ番号のファイルがあります。新しい番号にしてください');process.exit(1)}
  fs.writeFileSync(f,JSON.stringify(T)+'\n');console.log(id+'：'+T.races+'レース分・'+Math.round(fs.statSync(f).size/1024)+'KB・名前 '+names.size+'語を調べて0件');
}
put(System.restore(JSON.parse(fs.readFileSync(kei,'utf8')),{now}),null);
if(oto){const J=unpackAuto(JSON.parse(fs.readFileSync(oto,'utf8')));put(AutoSystem.restore({format:'keirin-v5',sport:'auto',events:J.予想.events,loop:J.予想.loop},{now}),'auto')}
