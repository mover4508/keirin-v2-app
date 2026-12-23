#!/usr/bin/env node
// 試し起動（6.26.0）：更新のとき、切り替える前に、新しい版が本物の記録で動くかを確かめる。記録には何も書かない。
//  使い方：node tameshi.mjs 記録のフォルダ　…動けば 0、動かなければ 1 で終わる（理由を1行で出す）
//  サーバー（server.mjs）は、これが 1 なら新しい版を捨てて、今の版のまま動き続ける。前は、不具合のある版に切り替わると、起動できなくなる心配があった
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const ROOT=path.dirname(fileURLToPath(import.meta.url)),HOME=process.argv[2];
try{
  // 文の形（読み込む前に分かる間違い）
  for(const f of ['server.mjs','fetcher.mjs','backup.mjs','drive.mjs','pack.mjs','store.mjs'])execFileSync(process.execPath,['--check',path.join(ROOT,f)],{stdio:'pipe'});
  await import('./fetcher.mjs');await import('./backup.mjs');await import('./drive.mjs');
  const {System,emptyState,VERSION}=await import('./core/system.mjs'),{readState,addJournal}=await import('./store.mjs'),F=path.join(HOME||'','state.json');
  let n=0,st=null;if(HOME&&fs.existsSync(F)){st=readState(F);addJournal(st,path.join(HOME,'events.add.jsonl'));n=st.events.length}
  const s=new System(st||emptyState(new Date().toISOString()));
  if(!s.integrity.ok)throw Error('記録の検査に合いません（'+s.integrity.message+'）');
  if(s.state.events.length<n)throw Error('記録の数が減ります（'+n+'→'+s.state.events.length+'）');
  const v=s.screen();if(v.version!==VERSION||JSON.stringify(v).length<100)throw Error('画面の中身を作れません');
  console.log('Ver.'+VERSION+' は動きます（'+s.races.size+'レース）');process.exit(0);
}catch(e){console.log(String(e?.message||e).split('\n').filter(x=>x.trim()).slice(0,1).join('').slice(0,200));process.exit(1)}
