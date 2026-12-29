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
  for(const f of ['server.mjs','miharu.mjs','matome.mjs','zentai.mjs','fetcher.mjs','backup.mjs','drive.mjs','pack.mjs','store.mjs','tane.mjs'])execFileSync(process.execPath,['--check',path.join(ROOT,f)],{stdio:'pipe'});
  await import('./fetcher.mjs');await import('./backup.mjs');await import('./drive.mjs');
  {const {loadTane}=await import('./tane.mjs');loadTane()} // はじめの学びから始めた人は、本番と同じ数値で試す
  const {System,emptyState,VERSION}=await import('./core/system.mjs'),{readState,addJournal}=await import('./store.mjs'),F=path.join(HOME||'','state.json');
  let n=0,st=null;if(HOME&&fs.existsSync(F)){st=readState(F);addJournal(st,path.join(HOME,'events.add.jsonl'));n=st.events.length}
  const s=new System(st||emptyState(new Date().toISOString()));
  if(!s.integrity.ok)throw Error('記録の検査に合いません（'+s.integrity.message+'）');
  if(s.state.events.length<n)throw Error('記録の数が減ります（'+n+'→'+s.state.events.length+'）');
  const v=s.screen();if(v.version!==VERSION||JSON.stringify(v).length<100)throw Error('画面の中身を作れません');
  // 決まりの点検（6.34.0）：この版で決め直したら、利用者の決まりを外れる買い方になる版には、切り替えない
  {const {refuse}=await import('./core/kimari.mjs'),why=refuse(s.kimari(true));if(why)throw Error(why)}
  // オートレース版（6.27.0）：写しを作って、本物の記録で起動できるか・記録が減らないか・決まりを外れないかを見る（元のファイルには触らない）
  {const {check,Kiroku}=await import('./auto/kiroku.mjs');await import('./auto/index.mjs');const f=path.join(HOME||'','auto','kiroku.jsonl');
    if(HOME&&fs.existsSync(f)){const os=await import('node:os'),d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-auto-'));try{fs.copyFileSync(f,path.join(d,'kiroku.jsonl'));const n0=fs.readFileSync(f,'utf8').split('\n').filter(x=>x.trim()).length,Y=path.join(HOME,'auto','yosou.jsonl'),k=new Kiroku(d);if(check(k.events).length<n0-1)throw Error('オートの記録の数が減ります');const {createHokan}=await import('./auto/index.mjs'),{refuse}=await import('./core/kimari.mjs'),n1=fs.existsSync(Y)?(fs.copyFileSync(Y,path.join(d,'yosou.jsonl')),fs.readFileSync(Y,'utf8').split('\n').filter(x=>x.trim()).length):0,a=createHokan(d,{now:()=>new Date().toISOString()}).load();if(a.state.events.length<n1-1)throw Error('オートの予想の記録の数が減ります');a.follow(k);const w=a.screen();if(w.version!==VERSION)throw Error('オートの画面の中身を作れません');const why=refuse(a.kimari(true));if(why)throw Error('オート：'+why)}finally{fs.rmSync(d,{recursive:true,force:true})}}}
  // 競艇版（6.53.0）・中央競馬版（6.55.0）・地方競馬版（6.68.0）：記録の写しで起動できるか・記録が減らないか・決まりを外れないか
  for(const [K,name,create] of [['fune','競艇',(await import('./fune/index.mjs')).createFune],['keiba','中央競馬',(await import('./keiba/index.mjs')).createKeiba],['chihou','地方競馬',(await import('./chihou/index.mjs')).createChihou]]){const from=path.join(HOME||'',K),Y=path.join(from,'yosou.jsonl');
    if(HOME&&fs.existsSync(Y)){const os=await import('node:os'),d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-'+K+'-'));try{fs.mkdirSync(path.join(d,K));for(const f of fs.readdirSync(from).filter(f=>/^(yosou\.jsonl|loop\.json|tane.*\.json)$/.test(f)))fs.copyFileSync(path.join(from,f),path.join(d,K,f));
      const n0=fs.readFileSync(Y,'utf8').split('\n').filter(x=>x.trim()).length,A=create({home:d,now:()=>new Date().toISOString()});if(A.sys.state.events.length<n0-1)throw Error(name+'の記録の数が減ります');A.summary();const {refuse}=await import('./core/kimari.mjs'),why=refuse(A.sys.kimari(true));if(why)throw Error(name+'：'+why)}finally{fs.rmSync(d,{recursive:true,force:true})}}}
  console.log('Ver.'+VERSION+' は動きます（'+s.races.size+'レース）');process.exit(0);
}catch(e){console.log(String(e?.message||e).split('\n').filter(x=>x.trim()).slice(0,1).join('').slice(0,200));process.exit(1)}
