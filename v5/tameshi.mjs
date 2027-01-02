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
  for(const f of ['server.mjs','miharu.mjs','matome.mjs','retired.mjs','fetcher.mjs','backup.mjs','drive.mjs','pack.mjs','store.mjs','tane.mjs'])execFileSync(process.execPath,['--check',path.join(ROOT,f)],{stdio:'pipe'});
  await import('./fetcher.mjs');await import('./backup.mjs');await import('./drive.mjs');
  {const {loadTane}=await import('./tane.mjs');loadTane(undefined,undefined,{keirinOnly:true})} // はじめの学びから始めた人は、本番と同じ数値で試す
  const {System,emptyState,VERSION}=await import('./core/system.mjs'),{readState,addJournal}=await import('./store.mjs'),{assertKeirinImport}=await import('./core/keirin-only.mjs'),F=path.join(HOME||'','state.json');
  let n=0,st=null;if(HOME&&fs.existsSync(F)){st=assertKeirinImport(readState(F));addJournal(st,path.join(HOME,'events.add.jsonl'));n=st.events.length}
  const s=new System(st||emptyState(new Date().toISOString()));
  if(!s.integrity.ok)throw Error('記録の検査に合いません（'+s.integrity.message+'）');
  if(s.state.events.length<n)throw Error('記録の数が減ります（'+n+'→'+s.state.events.length+'）');
  const v=s.screen();if(v.version!==VERSION||JSON.stringify(v).length<100)throw Error('画面の中身を作れません');
  // 決まりの点検（6.34.0）：この版で決め直したら、利用者の決まりを外れる買い方になる版には、切り替えない
  {const {refuse}=await import('./core/kimari.mjs'),why=refuse(s.kimari(true));if(why)throw Error(why)}
  const hikitsugi=n?s.stash((await import('./store.mjs')).sha,3*3600e3):null; // 3時間より前のレースまで（結果の補いが、もう入らない所）
  // 日がたった記録を縮めて持っても（7.2.0、core/shimau.mjs）、本物の記録が1文字も変わらないか：縮めたあとに、全部の出来事の指紋を計算し直す
  const shimete=(x,name)=>{const E=x.state.events,n=E.length,h=E.at(-1)?.hash;x.katazuke(3);if(E.length!==n||E.at(-1)?.hash!==h||!x.verify().ok)throw Error(name+'の記録を縮めると、検査に合いません');x._gamen=null;if(x.screen().version!==VERSION)throw Error(name+'の記録を縮めると、画面の中身を作れません')};shimete(s,'競輪');
  // 学び終えた状態を、切り替えたあとの起動に引き継ぐ（7.7.0）：前は捨てていて、新しい版は、もう一度はじめから学んでいた（スマホで約65秒、画面が開かなかった）。記録には触れない。書けなくても、切り替えは止めない
  if(HOME&&n)try{const {writeStash,codeOf,sha}=await import('./store.mjs'),x=hikitsugi;if(x)writeStash(path.join(HOME,'manabi.next.bin'),{code:codeOf(path.join(ROOT,'core')),key:x.key,n:x.n,sum:x.sum(),brain:x.brain()})}catch{}
  console.log('Ver.'+VERSION+' は動きます（'+s.races.size+'レース）');process.exit(0);
}catch(e){console.log(String(e?.message||e).split('\n').filter(x=>x.trim()).slice(0,1).join('').slice(0,200));process.exit(1)}
