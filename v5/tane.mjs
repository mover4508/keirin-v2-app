// はじめの学びのファイル（core/tane/*.json）を読んで、本体が使えるようにする（6.52.0）。ファイルを読むのはここだけ（core/ は、ブラウザでも動くようにファイルを触らない）
//  中身と指紋が合わないファイル・作りの違うファイルは使わない（使えなければ、これまでどおりゼロから学ぶ）
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {TANE} from './core/tane.mjs';
import {sha} from './store.mjs';
export const DIR=path.join(path.dirname(fileURLToPath(import.meta.url)),'core','tane');
export const sumOf=T=>sha(JSON.stringify(T.parts)+JSON.stringify(T.signs)+T.id+T.until);
export function loadTane(dir=DIR,log=()=>{},{keirinOnly=false}={}){
  let L=[];try{L=fs.readdirSync(dir).filter(f=>f.endsWith('.json')&&(!keirinOnly||f.startsWith('keirin-'))).sort()}catch{return 0}
  for(const f of L)try{const T=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));if(T.format!=='keirin-tane'||!T.id||sumOf(T)!==T.sum)throw Error('中身が合いません');if(!keirinOnly||!T.sport||T.sport==='keirin')TANE.set(T.id,T)}catch(e){log('はじめの学び '+f+' は使えません：',e.message)}
  return TANE.size;
}
// いちばん新しいもの（番号は日付なので、文字の順で最後）
export const newest=sport=>[...TANE.values()].filter(T=>(T.sport||null)===(sport||null)).map(T=>T.id).sort().at(-1)||null;
