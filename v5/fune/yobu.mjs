// 別の働き手（hataraki.mjs）を呼ぶ係（6.65.0）。サーバーが使う。別のプログラムを動かす道具（spawn）は、サーバーから受け取る。
//  ・前は、サーバーの中で計算していて、その間メモリが増えた（1年分だと約150MB）。メモリを多く使うほど、スマホに止められやすい。別にしておけば、止められても予想は続く
//  ・1度に1つだけ。6時間たっても終わらなければ止める。答えのファイルは、受け取ったら消す
import fs from 'node:fs';
import path from 'node:path';
import {writeAtomic} from '../store.mjs';
export function createHataraku({home,root,spawn,node=process.execPath,limit=6*3600e3}){
  let busy=false,child=null;
  const of=key=>{
    const f=(a,say=()=>{})=>new Promise((ok,no)=>{
      if(busy)return no(Error('ほかの計算をしています'));busy=true;const dir=path.join(home,key),I=path.join(dir,'shigoto.json'),O=path.join(dir,'shigoto-ato.json');let err='',line='',T=null,over=false;
      const end=(e,v)=>{if(over)return;over=true;busy=false;child=null;clearTimeout(T);for(const x of [I,O])try{fs.rmSync(x,{force:true})}catch{}e?no(e):ok(v)};
      try{fs.rmSync(O,{force:true});writeAtomic(I,JSON.stringify(a));
        const c=child=spawn(node,['--optimize-for-size','--max-semi-space-size=2',path.join(root,'fune','hataraki.mjs'),home,key],{stdio:['ignore','pipe','pipe']});T=setTimeout(()=>c.kill(),limit);T.unref?.();
        c.stdout.on('data',b=>{const L=(line+b).split('\n');line=L.pop();for(const x of L)try{say(JSON.parse(x))}catch{}});c.stderr.on('data',b=>{err=(err+b).slice(-2000)});c.on('error',e=>end(e));
        c.on('close',(code,sig)=>{if(code!==0)return end(Error(sig?'計算の途中で、スマホに止められました':'計算できませんでした（'+(err.trim().split('\n').pop()||code)+'）'));let v;try{v=JSON.parse(fs.readFileSync(O,'utf8')).out}catch(e){return end(e)}end(null,v)})}
      catch(e){end(e)}});
    return Object.defineProperty(f,'busy',{get:()=>busy})};
  return {of,stop(){try{child?.kill()}catch{}},get busy(){return busy}};
}
