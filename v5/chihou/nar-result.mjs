// 地方競馬情報サイトの「レース情報」ZIPを本人がブラウザからダウンロードした場合だけ取り込む。
// https://www.keiba.go.jp/pdf/manual/data_pdf_manual.pdf （2026-05-18 公開仕様）
// Webの自動取得や任意URLの読み込みは行わない。レース情報以外、氏名、オッズ、人気は保存しない。
import {inflateRawSync} from 'node:zlib';
import {haraiOf,haraiOk,keyHou,fukuN} from '../core/houshiki.mjs';
const MAX=24*1024*1024,ZIPMAX=8*1024*1024;
const crc32=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0};
function members(buf){
 if(!Buffer.isBuffer(buf)||buf.length<22||buf.length>ZIPMAX)throw Error('レース情報ZIPの容量または形式が違います');
 let e=-1;for(let p=buf.length-22;p>=Math.max(0,buf.length-65557);p--)if(buf.readUInt32LE(p)===0x06054b50&&p+22+buf.readUInt16LE(p+20)===buf.length){e=p;break}
 if(e<0||buf.readUInt16LE(e+4)||buf.readUInt16LE(e+6))throw Error('ZIPの形式が違います');
 const n=buf.readUInt16LE(e+10),end=buf.readUInt32LE(e+12)+buf.readUInt32LE(e+16);let at=buf.readUInt32LE(e+16),size=0;const out={};
 if(n<2||n>12||n!==buf.readUInt16LE(e+8)||end>e)throw Error('ZIPの一覧の形式が違います');
 for(let i=0;i<n;i++){
  if(at+46>end||buf.readUInt32LE(at)!==0x02014b50)throw Error('ZIPの一覧が壊れています');
  const flags=buf.readUInt16LE(at+8),method=buf.readUInt16LE(at+10),crc=buf.readUInt32LE(at+16),packed=buf.readUInt32LE(at+20),raw=buf.readUInt32LE(at+24),nl=buf.readUInt16LE(at+28),ex=buf.readUInt16LE(at+30),cm=buf.readUInt16LE(at+32),off=buf.readUInt32LE(at+42);
  const next=at+46+nl+ex+cm;if(next>end)throw Error('ZIPの一覧が壊れています');
  const name=buf.subarray(at+46,at+46+nl).toString('ascii');at=next;
  const m=/^(\d{6}|\d{8})_(horselist|payback|racelist)\.csv$/i.exec(name);if(!m)throw Error('レース情報以外のファイルは取り込めません');
  if(out[m[2]]||flags&1||![0,8].includes(method)||off+30>e||buf.readUInt32LE(off)!==0x04034b50||raw>MAX||size+raw>MAX)throw Error('ZIPの中身を確認できません');
  const start=off+30+buf.readUInt16LE(off+26)+buf.readUInt16LE(off+28);if(start+packed>e)throw Error('ZIPの中身が壊れています');
  const b=method?inflateRawSync(buf.subarray(start,start+packed),{maxOutputLength:Math.max(1,raw)}):buf.subarray(start,start+packed);
  if(b.length!==raw||crc32(b)!==crc)throw Error('ZIPの検査値が合いません');size+=raw;out[m[2]]={span:m[1],bytes:b};
 }
 if(at!==end||!out.horselist||!out.payback||out.horselist.span!==out.payback.span)throw Error('出馬表と払戻金の同じ日付のファイルが必要です');return out;
}
// RFC4180の引用符を処理し、改行やカンマのある馬名等でも列をずらさない。
function rows(b){
 let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(b)}catch{text=new TextDecoder('shift_jis',{fatal:true}).decode(b)}text=text.replace(/^\uFEFF/,'');
 const out=[];let row=[],cell='',q=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(q){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++}else q=false}else cell+=c}
 else if(c==='"'&&!cell.length)q=true;
 else if(c===','){row.push(cell.trim());cell=''}else if(c==='\n'){row.push(cell.replace(/\r$/,'').trim());if(row.some(Boolean))out.push(row);row=[];cell=''}else cell+=c}
 if(q)throw Error('CSVの引用符が閉じていません');if(cell||row.length){row.push(cell.trim());out.push(row)}return out;
}
const norm=s=>String(s??'').normalize('NFKC').trim(),int=s=>/^\d+$/.test(norm(s))?Number(norm(s)):null;
const date=s=>{s=norm(s);if(!/^\d{8}$/.test(s))return null;const d=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6);try{return new Date(d).toISOString().slice(0,10)===d?d:null}catch{return null}};
function ident(r){const d=date(r[1]),v=norm(r[0]),n=int(r[2]);return d&&/^[-\p{L}\p{N} ()・ー]{1,40}$/u.test(v)&&n>=1&&n<=12?[d,v,n].join('|'):null}
const pair=(r,h,p,n)=>[h,p.map(i=>int(r[i])),int(r[n])];
export function narResults(buf){
 const M=members(buf),H=new Map(),P=new Map(),result=new Map();
 for(const r of rows(M.horselist.bytes)){const id=ident(r);if(!id||!id.slice(0,10).replace(/-/g,'').startsWith(M.horselist.span))continue;const L=H.get(id)||[];L.push({n:int(r[5]),rank:int(r[31]),width:r.length});H.set(id,L)}
 for(const r of rows(M.payback.bytes)){const id=ident(r);if(!id||!id.slice(0,10).replace(/-/g,'').startsWith(M.payback.span))continue;const L=P.get(id)||[];L.push(r);P.set(id,L)}
 for(const [id,F] of H){
  const p=P.get(id);if(!p||p.length!==1||F.length<5||F.length>18||F.some(x=>x.width!==36||x.n<1||x.n>18||x.rank<1||x.rank>F.length)||new Set(F.map(x=>x.n)).size!==F.length||new Set(F.map(x=>x.rank)).size!==F.length)continue; // 同着・取消など曖昧なものは従来の照合へ
  const r=p[0];if(r.length!==54)continue;const O=[...F].sort((a,b)=>a.rank-b.rank).slice(0,3).map(x=>x.n);
  const R=pair(r,'R',[44,45,46],47),K=keyHou('R',O);if(R[1].some(n=>n==null)||keyHou('R',R[1])!==K||R[2]<100)continue;
  const L=[pair(r,'T',[4],5),pair(r,'F',[7],8),pair(r,'F',[10],11),...(fukuN('chihou',F.length)===3?[pair(r,'F',[13],14)]:[]),pair(r,'Q',[24,25],26),pair(r,'E',[28,29],30),pair(r,'W',[32,33],34),pair(r,'W',[36,37],38),pair(r,'W',[40,41],42),pair(r,'S',[49,50,51],52)];
  const pays=haraiOf(L);if(pays.length!==L.length||!haraiOk(pays,O,fukuN('chihou',F.length))||L.filter(x=>x[0]==='F').some(x=>!O.slice(0,fukuN('chihou',F.length)).includes(x[1][0])))continue;
  result.set(id,{state:'確定',k:K,pay:R[2],finish:F.map(({n,rank})=>({n,rank})),pays});
 }
 return result;
}
