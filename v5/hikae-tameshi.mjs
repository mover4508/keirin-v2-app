#!/usr/bin/env node
// 控えから戻せるかの確かめ（7.7.0）：スマホの中の、いちばん新しい控え（全部＋増えた分）を本当にほどいてつなぎ、全部の出来事の指紋を計算し直して、今の記録と同じかを見る。何も書かない。
//  使い方：node hikae-tameshi.mjs 記録のフォルダ [共有の置き場所]　…結果を1行の JSON で出す。{ok, n：戻る件数, all：今の件数, at：控えの時刻, where, why}
//  サーバーが、1日に1回、別のプログラムとして動かす（大きな記録をほどいても、画面や自動取得のメモリを使わないように）。前は、控えが作れたことだけを確かめていて、本当に戻せるかは見ていなかった
import fs from 'node:fs';
import path from 'node:path';
import {createBackup} from './backup.mjs';
import {readState,addJournal} from './store.mjs';
import {hashOf} from './core/system.mjs';
const HOME=process.argv[2],SHARED=process.argv[3]||path.join(HOME||'','nashi','nashi'),say=x=>{console.log(JSON.stringify(x));process.exit(0)};
try{
  const st=readState(path.join(HOME,'state.json'));addJournal(st,path.join(HOME,'events.add.jsonl'));const now=st.events.map(e=>e.hash),chain=now[0]?.slice(0,8);st.events=null;
  if(!now.length)say({ok:null,why:'記録がまだありません'});
  const B=createBackup({home:HOME,shared:SHARED,getSys:()=>null}),f=B.files().find(f=>f.chain===chain);if(!f)say({ok:null,all:now.length,why:'この記録の控えが、まだありません'});
  const J=B.read(f.where,f.name),ev=J.events;let prev=ev[0].prev;
  ev.forEach((e,i)=>{if(e.seq!==i+1||e.prev!==prev||hashOf(e)!==e.hash)throw Error((i+1)+'件目が、元の記録と合いません');if(now[i]!==e.hash)throw Error((i+1)+'件目が、今の記録とちがいます');prev=e.hash});
  say({ok:true,n:ev.length,all:now.length,at:J.exportedAt||f.at,where:f.label});
}catch(e){say({ok:false,why:String(e?.message||e).split('\n')[0].replace(/（[ -~]*）/g,'').replace(/。別の控えを.*$/,'').slice(0,160)})}
