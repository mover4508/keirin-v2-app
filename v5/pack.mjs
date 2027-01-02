// 控えの縮め方（6.20.0で作り直し）。出来事を少しずつ縮めて（brotli。前の出来事との重なりもまとめる）base64 の文字にし、JSON の入れ物に入れる。
// ・入れ物の先頭には、版・時刻・検査・自己分析を縮めずに置く（AIや人が、ほどかずに要点を読める）。
// ・from 件目から後ろだけを入れられる（差分）。大きくなりすぎるとき（PART_MAX）は、いくつかに分ける。どれも core/hikae.mjs の join でつなげる。
// ・計算は別の仕事（スレッド）で進み、一度に全部を文字にしないので、記録が大きくなっても画面や自動取得を止めない。
import zlib from 'node:zlib';
import {RECORD,PART} from './core/hikae.mjs';
const C=zlib.constants;
// ほどいたあとの大きさの上限（7.6.0）：細工された控え（163KB）を取り込むと、ほどくときに約2GBのメモリを使い、スマホなら落ちていた。本物の1枚は、縮めて30MBまで＝ほどいて約170MBまで
const HODOKU_MAX=+(process.env.KEIRIN_HODOKU_MAX||300e6);
export const PART_MAX=+(process.env.KEIRIN_PART_MAX||30e6); // 1つの控えの大きさの上限（ドライブの受け口は1回に約50MBまで）
export async function packEvents(events,{from=1,to=events.length,head={},tail={},max=PART_MAX,chunk=300}={}){
  const out=[],stamp={version:head.version,exportedAt:head.exportedAt},base=from>1?events[from-2]?.hash:undefined;
  // 学習のループなどは途中で変わるので、始めに文字にしておく（出来事は足すだけで変わらない）
  const end=Object.entries(tail).filter(([,v])=>v!==undefined).map(([k,v])=>','+JSON.stringify(k)+':'+JSON.stringify(v)).join('');
  let at=from-1;
  do{
    const first=at,bufs=[];let size=0;
    const z=zlib.createBrotliCompress({params:{[C.BROTLI_PARAM_QUALITY]:6,[C.BROTLI_PARAM_LGWIN]:24,[C.BROTLI_PARAM_MODE]:C.BROTLI_MODE_TEXT}});
    const done=new Promise((ok,ng)=>{z.on('end',ok);z.on('error',ng)});z.on('data',b=>{bufs.push(b);size+=b.length});
    const put=t=>new Promise((ok,ng)=>z.write(t,e=>e?ng(e):z.flush(C.BROTLI_OPERATION_FLUSH,ok)));
    await put(JSON.stringify({format:first?PART:RECORD,...stamp,from:first+1,...(first?{base:events[first-1]?.hash}:{})}).slice(0,-1)+',"events":[');
    while(at<to){const next=Math.min(to,at+chunk);await put((at>first?',':'')+events.slice(at,next).map(e=>JSON.stringify(e)).join(','));at=next;if(size*4/3>=max)break}
    z.end(']'+(at>=to?end:'')+'}');await done;
    out.push({from:first+1,to:at,data:Buffer.concat(bufs).toString('base64')});
  }while(at<to);
  return out.map((p,i)=>({from:p.from,to:p.to,text:JSON.stringify({format:'keirin-v5-pack',version:head.version,exportedAt:head.exportedAt,integrity:head.integrity,from:p.from,to:p.to,...(out.length>1?{何枚目:(i+1)+'／'+out.length}:{}),
    説明:(from>1?'競輪予想の記録のうち、'+p.from+'件目から後に増えた分だけの控え（差分）。名前に zenbu が付く、いちばん新しい控えといっしょに取り込むと、全部の記録に戻ります。':out.length>1?'競輪予想の記録の'+p.from+'〜'+p.to+'件目。ほかの控えといっしょに取り込むと、全部の記録に戻ります。':'競輪予想の記録（全部）。アプリの「取り込む」で、そのまま戻せます。')+'中身（data）は、brotli で縮めて base64 にしたもの。',
    ...(i===out.length-1?Object.fromEntries(Object.entries(head).filter(([k])=>!['version','exportedAt','integrity'].includes(k))):{}),縮め方:'br',data:p.data})}));
}
// 入れ物をほどく。6.11.0〜6.19.0 の形（gzip）も読める。縮めていない控えは、そのまま返す
export function unpack(json){
  if(json?.format!=='keirin-v5-gz'&&json?.format!=='keirin-v5-pack')return json;
  if(typeof json.data!=='string')throw Error('縮めた控えの中身がありません。');
  const b=Buffer.from(json.data,'base64');
  const max={maxOutputLength:HODOKU_MAX};
  try{return JSON.parse((json.縮め方==='br'?zlib.brotliDecompressSync(b,max):zlib.gunzipSync(b,max)).toString('utf8'))}
  catch(e){if(e?.code==='ERR_BUFFER_TOO_LARGE')throw Error('控えの中身が大きすぎるので、取り込みませんでした。このアプリが作った控えではない可能性があります。');throw Error('控えの中身が壊れています（'+e.message+'）。別の控えを選んでください。')}
}
