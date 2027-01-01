// 記録のファイル（6.20.0）：state.json（全体）と、その後に足した出来事の控え（events.add.jsonl）。
// state.json は、出来事を1行に1件ずつ書く（ふつうの JSON のまま）。少しずつ書き、少しずつ読むので、記録が大きくなってもメモリをまとめて使わない。
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import {createHash} from 'node:crypto';
import zlib from 'node:zlib';
import {tsumeKata} from './core/shimau.mjs';
// 古い記録の縮め方（7.2.0、core/shimau.mjs が使う）。競艇の40日分で、15.3MB が 2.6MB になる。1つの束をひらくのは、1ミリ秒ほど
export const TSUME={tsumeru:t=>Buffer.from(zlib.deflateRawSync(Buffer.from(t,'utf8'))),hodoku:b=>zlib.inflateRawSync(b).toString('utf8')};
tsumeKata(TSUME);
// 途中で落ちても壊れないように、一時ファイルに書き切ってから置き換える
export function writeAtomic(file,text){const tmp=file+'.tmp';fs.writeFileSync(tmp,text);fs.renameSync(tmp,file)}
export function writeState(file,state,chunk=200){
  const {events=[],...rest}=state,tmp=file+'.tmp',fd=fs.openSync(tmp,'w');
  try{
    fs.writeFileSync(fd,JSON.stringify(rest).slice(0,-1)+(Object.keys(rest).length?',':'')+'"events":[\n');
    for(let i=0;i<events.length;i+=chunk)fs.writeFileSync(fd,events.slice(i,i+chunk).map(e=>JSON.stringify(e)).join(',\n')+(i+chunk<events.length?',\n':'\n'));
    fs.writeFileSync(fd,']}\n');fs.fsyncSync(fd);
  }finally{fs.closeSync(fd)}
  fs.renameSync(tmp,file);
}
export function* lines(file,size=1<<20){
  const fd=fs.openSync(file,'r');
  try{const buf=Buffer.allocUnsafe(size);let rest=[],n;
    while((n=fs.readSync(fd,buf,0,size,null))>0){let a=0,i;
      while((i=buf.indexOf(10,a))>=0&&i<n){yield Buffer.concat([...rest,buf.subarray(a,i)]).toString('utf8');rest=[];a=i+1}
      if(a<n)rest.push(Buffer.from(buf.subarray(a,n)))}
    if(rest.length)yield Buffer.concat(rest).toString('utf8');
  }finally{fs.closeSync(fd)}
}
export function readState(file){
  const it=lines(file),head=it.next().value||'';
  if(!head.endsWith('"events":[')){const next=it.next();it.return();return JSON.parse(next.done?head:fs.readFileSync(file,'utf8'))} // 6.19.0までの形（1行のJSON）
  const st=JSON.parse(head+']}');
  for(const l of it){if(l===']}')return st;st.events.push(JSON.parse(l.endsWith(',')?l.slice(0,-1):l))}
  throw Error('記録のファイルが途中で切れています。');
}
// 追記の控えをつなぐ：番号と、前の出来事の指紋がつながるものだけ使う（途中で切れた行・つながらない行から先は使わない）。足した数を返す
export function addJournal(state,file){
  if(!fs.existsSync(file))return 0;
  const ev=state.events||(state.events=[]);let added=0;
  for(const line of lines(file)){if(!line.trim())continue;let e;try{e=JSON.parse(line)}catch{break}
    if(e.seq<=ev.length){if(ev[e.seq-1]?.hash===e.hash)continue;break}
    if(e.seq!==ev.length+1||(ev.length&&e.prev!==ev[ev.length-1].hash))break;
    ev.push(e);added++}
  return added;
}
// 学びの写し（6.23.0、core/utsushi.mjs）：起動を速くするためのファイル（manabi.bin）。記録ではないので、控えにもドライブにも入れない。消えても困らない。
//  頭の32バイトは中身の指紋。1文字でも違えば使わない。code は、予想のプログラム全体の指紋（版の番号が同じでも、中身が変わっていれば使わない）
export const sha=x=>createHash('sha256').update(x).digest('hex');
export const codeOf=dir=>sha(fs.readdirSync(dir).filter(f=>f.endsWith('.mjs')).sort().map(f=>f+sha(fs.readFileSync(path.join(dir,f)))).join());
export function writeStash(file,x){
  const body=v8.serialize(x),tmp=file+'.tmp';
  const fd=fs.openSync(tmp,'w');try{fs.writeFileSync(fd,createHash('sha256').update(body).digest());fs.writeFileSync(fd,body);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
  fs.renameSync(tmp,file);return body.length+32;
}
export function readStash(file,code){
  try{const b=fs.readFileSync(file),body=b.subarray(32);if(!createHash('sha256').update(body).digest().equals(b.subarray(0,32)))return null;const x=v8.deserialize(body);return x.code===code?{...x,digest:sha}:null}catch{return null}
}
// 朝の予想に使った出走表の置き場所（7.1.0、競輪・オート）：くわしい中身を見せるときに使う。その日の分だけを、1行に1レースで足していく。記録でも控えでもない（消えても、予想と成績は変わらない）
export function createOki(file,log=()=>{}){
  let M=null;const map=()=>{if(!M){M=new Map();try{for(const l of fs.readFileSync(file,'utf8').split('\n'))if(l){const r=JSON.parse(l);M.set(r.id,r)}}catch{}}return M};
  return {get:id=>map().get(id)||null,add(races){
    if(!races.length)return;const m=map(),day=races[0].date;
    try{if([...m.values()].some(r=>r.date!==day)){m.clear();fs.rmSync(file,{force:true})}for(const r of races)m.set(r.id,r);fs.appendFileSync(file,races.map(r=>JSON.stringify(r)+'\n').join(''),{mode:0o600})}catch(e){log('朝の予想の出走表：'+e.message)}}};
}
