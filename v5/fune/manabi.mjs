// 競艇の「学び始め」（6.53.0）：公式サイトが配っている過去の番組表・競走成績で、最初から数千レースを学んだ状態にする。
//  ・取ってくるのは1日2つのファイルだけ（全国の全レースが入っている）。同じ日は2回取らない。取ったものは、このスマホの中だけに置き、ほかへは送らない
//  ・古い日から順に、「その日より前の成績だけで予想 → 結果で学ぶ」をくり返す。できた数値は、はじめの学び（core/tane.mjs）と同じ形で使う
//  ・計算は1レースずつに区切り、合間に画面やほかの仕事を通す
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {newBrain,learnOne} from '../core/brain.mjs';
import {Taisen} from '../core/taisen.mjs';
import {makeTane} from '../core/tane.mjs';
import {writeAtomic} from '../store.mjs';
import {sumOf} from '../tane.mjs';
import {parseB,parseK,resultK,maeOf} from './yomi.mjs';
import {Techo} from './techo.mjs';
import {studyRace,toRace} from './hontai.mjs';
const br=(x,q=5)=>zlib.brotliCompressSync(Buffer.from(x),{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:q}}),un=b=>zlib.brotliDecompressSync(b,{maxOutputLength:200e6}).toString('utf8');
// 取ってきたファイルの置き場所（中身は文字にして縮めたもの）。130日より古いものは消す（6.54.0。毎朝の1日分が、腕試しの材料としてたまっていく。1日およそ60KB）
export function createKako(dir){
  const D=path.join(dir,'kako'),f=(k,day)=>path.join(D,k+day+'.br');fs.mkdirSync(D,{recursive:true,mode:0o700});
  return {has:(k,day)=>fs.existsSync(f(k,day)),put:(k,day,text)=>writeAtomic(f(k,day),br(text)),get:(k,day)=>un(fs.readFileSync(f(k,day))),raw:(k,day)=>fs.readFileSync(f(k,day)),putRaw(k,day,b){un(b);writeAtomic(f(k,day),b)},
    // 直前情報（6.64.0）：見に行ったレースの分を、1日1つのファイル（I）にためる。取り直せない物なので、控えにも入れる
    tyoku(day){try{return JSON.parse(un(fs.readFileSync(f('I',day))))}catch{return null}},tameru(day,id,x){if(!x)return;const T=this.tyoku(day)||{};T[id]=x;writeAtomic(f('I',day),br(JSON.stringify(T)))},
    list(k){return fs.readdirSync(D).filter(x=>x[0]===k&&/^\w\d{4}-\d\d-\d\d\.br$/.test(x)).map(x=>x.slice(1,11)).sort()},clean(day,keep=130){const lim=new Date(Date.parse(day)-keep*864e5).toISOString().slice(0,10);for(const x of fs.readdirSync(D))if(x.slice(1,11)<lim)try{fs.unlinkSync(path.join(D,x))}catch{}}};
}
// 手帳の置き場所。壊れていたら、無いものとして作り直す
export function createTechoFile(dir,Kind=Techo){
  const F=path.join(dir,'techo.br');
  return {load(){try{return Kind.from(JSON.parse(un(fs.readFileSync(F))))}catch{return null}},save(t){writeAtomic(F,br(JSON.stringify(t)))}};
}
// 競技ごとの読み方（6.55.0。競馬は keiba/index.mjs が渡す）。read：その日の成績 K と、番組 C（無ければ null）
const hit=f=>{try{return f()}catch{return null}};
export const FUNE_X={key:'fune',Techo,studyRace,toRace,resultK,min:6,rev:7,miru:54,mae:maeOf,marks:{進入が変わったレース:r=>r.riders.some(x=>x.co),準優勝戦と優勝戦:r=>/優勝/.test(r.title||'')},hyo:(kako,day)=>parseB(kako.get('B',day),day),readResult:(kako,day)=>parseK(kako.get('K',day),day),read(kako,day){const K=hit(()=>parseK(kako.get('K',day),day));return K?{K,C:kako.has('B',day)?hit(()=>parseB(kako.get('B',day),day)):null,I:kako.tyoku?.(day)||null}:null}};
// その日の直前情報（I）から、1レース分を取り出す。無ければ null
export const tyokuIn=(G,venue,no)=>G?.I?.[venue+'|'+no]||null;
// days：古い順。cfg・pol：今の版の初めの値。only：手帳だけを作り直すとき
export async function study({kako,days,cfg,pol,id,breath=()=>new Promise(r=>setImmediate(r)),say=()=>{},only=false,X=FUNE_X}){
  const {Techo,studyRace,resultK}=X,T=new Techo(),B=newBrain({cfg,pol});let n=0,done=0,used=0,last=null;
  for(const day of days){
    const G=X.read(kako,day),K=G?.K;if(!K){done++;continue}
    X.asa?.(T,G.C);if(!only&&G.C){const C=G.C;
      for(const p of C.places)for(const race of p.races){const kp=K.places.find(q=>q.code===p.code),k=kp?.races.find(q=>q.no===race.no);if(!k?.boats.length)continue;
        const r=studyRace({day,venue:p.venue,race,k,res:resultK(k),techo:T,fan:kako.fan,tyoku:tyokuIn(G,p.venue,race.no),mae:X.mae?.(kp,race.no)});if(!r)continue;learnOne(B,r,false);n++;if(n%4===0){B.derived.clear();if(B.loss.length>2000)B.loss.splice(0,B.loss.length-1000);say({done,of:days.length,races:n});await breath()}}
      used++}
    T.add(K,G.C);last=day;done++;say({done,of:days.length,races:n});await breath();
  }
  if(only)return {techo:T,races:n,days:T.days.length};
  if(n<(X.least||200))return {techo:T,races:n,days:used,tane:null};
  B.tai=new Taisen();const tane=JSON.parse(JSON.stringify(makeTane(B,{id,sport:X.key,races:n,until:last})));tane.sum=sumOf(tane);
  return {techo:T,races:n,days:used,tane};
}
