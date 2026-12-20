// 控えの縮め方（6.11.0）：記録が大きくなったら、出来事などを gzip で縮めて base64 の文字にし、JSON の中に入れる。
// 縮めても JSON のまま（受け口・ファイル名はそのまま）。版・時刻・自己分析は縮めずに残す（AIや人が中身の要点を読める）。
// 縮めるのは、ふつうの形での大きさが PACK_MIN を超えたときだけ（ドライブの受け口は1回に約50MBまで）。
import zlib from 'node:zlib';
export const PACK_MIN=+(process.env.KEIRIN_PACK_MIN||20e6);
export function pack(obj,min=PACK_MIN){
  const text=JSON.stringify(obj);
  if(Buffer.byteLength(text)<=min)return {text,packed:false};
  const data=zlib.gzipSync(Buffer.from(text),{level:9}).toString('base64');
  const out={format:'keirin-v5-gz',version:obj.version,exportedAt:obj.exportedAt,integrity:obj.integrity,
    説明:'記録が大きくなったため、中身（data）を gzip で縮めて base64 にしています。アプリの「控えから戻す」「取り込み」でそのまま戻せます。ほかで読むときは base64 を戻して gzip をほどくと、ふつうの記録（format: keirin-v5）になります。',
    自己分析:obj.自己分析,自動取得:obj.自動取得?{status:obj.自動取得.status}:undefined,data};
  return {text:JSON.stringify(out),packed:true};
}
export function unpack(json){
  if(json?.format!=='keirin-v5-gz')return json;
  if(typeof json.data!=='string')throw Error('縮めた控えの中身がありません。');
  return JSON.parse(zlib.gunzipSync(Buffer.from(json.data,'base64')).toString('utf8'));
}
