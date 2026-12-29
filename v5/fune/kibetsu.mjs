// レーサー期別成績（6.61.0）：公式サイトが、半年に1回配っているファイル。選手ごとの半年分の、コース別の成績と平均スタートが入っている。
//  手帳（45日分）では1つのコースに数走しかないので、コースごとの得意・不得意は、こちらの方がずっと確かに分かる。
//  ・取るのは、公式の「ダウンロード」のページに書いてある、いちばん新しい1つだけ。月に1回、新しいものが出たかを見る
//  ・桁の決まりは、公式の「モーターボートファン手帳のレイアウト」のとおり（1人416バイト）。数が合わなければ使わない
//  ・名前・生年月日・身長・血液型・出身地は残さない。登録番号と、性別と、成績の数字だけを使う
//  6.61.0では、取って控えに入れるだけだった。6.63.0で、本物のファイル（1,658人）が届き、本物のレースで効き目を確かめて、予想の材料にした（kiOf）
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {writeAtomic} from '../store.mjs';
export const FAN_PAGE='https://www.boatrace.jp/owpc/pc/extra/data/download.html';
// 配っているファイルの住所を、ページに書いてあるものから拾う（新しい順）。同じサイトのものだけ
export function fanLinks(html){
  const out=new Map();for(const m of String(html).matchAll(/href\s*=\s*["']([^"']*?fan(\d{4})\.lzh)["']/gi)){let u;try{u=new URL(m[1].replace(/&amp;/g,'&'),FAN_PAGE)}catch{continue}if(u.hostname!=='www.boatrace.jp')continue;u.protocol='https:';out.set(m[2],u.href)}
  return [...out].map(([id,url])=>({id,url})).sort((a,b)=>b.id.localeCompare(a.id));
}
// 1行を、もとのファイルのバイトの位置で切る（全角は2バイト、半角カナは1バイト）
const bytes=line=>{const a=[];for(const c of line){const x=c.charCodeAt(0);a.push(c);if(!(x<0x80||x>=0xFF61&&x<=0xFF9F))a.push('')}return a};
const SIZE=416,CO=82,KA=198;
export function parseFan(text){
  const who={},seen=new Map();let n=0,bad=0;
  for(const line of String(text).split(/\r?\n/)){if(!/^\d{4}/.test(line))continue;n++;const a=bytes(line),s=(p,k)=>a.slice(p,p+k).join(''),v=(p,k)=>{const x=s(p,k).trim();return /^\d+$/.test(x)?+x:null};
    const sex=v(48,1),run=v(72,3),n1=v(66,3),from=s(179,8),to=s(187,8),co=[0,1,2,3,4,5].map(c=>{const p=CO+13*c,q=KA+34*c;return [v(p,3),v(p+7,3),v(p+10,3),...[0,1,2,3,4,5].map(i=>v(q+3*i,3)),v(q+18,2)]});
    // 確かめ：長さ・性別・期間・コースごとの1着の合計が、全体の1着の回数と合うか
    if(a.length<SIZE-8||!(sex===1||sex===2)||!/^20\d{6}$/.test(from)||!/^20\d{6}$/.test(to)||run==null||n1==null||co.some(c=>c.some(x=>x==null))||Math.abs(co.reduce((t,c)=>t+c[3],0)-n1)>1){bad++;continue}
    who[s(0,4)]=[sex,run,v(58,4),v(79,3),v(166,4),v(170,4),...co.flat()];const k=from+to;seen.set(k,(seen.get(k)||0)+1)}
  if(n<500||bad>n*.1)throw Error('期別成績の並びが、決まりとちがいます（'+n+'人のうち'+bad+'人が読めません）');
  const [k]=[...seen].sort((a,b)=>b[1]-a[1])[0],day=x=>x.slice(0,4)+'-'+x.slice(4,6)+'-'+x.slice(6);return {from:day(k.slice(0,8)),to:day(k.slice(8)),n:n-bad,bad,who};
}
// 1人分の数字の並びを、名前つきにする。co[コース-1]＝{n：進入した回数, st：平均スタート, rk：スタートの順番の平均, r：[1着〜6着の回数], f：フライング}
export const fanOf=a=>a&&{sex:a[0],n:a[1],win:a[2]/100,st:a[3]/100,ab:[a[4]/100,a[5]/100],co:[0,1,2,3,4,5].map(c=>{const p=6+10*c;return {n:a[p],st:a[p+1]/100,rk:a[p+2]/100,r:a.slice(p+3,p+9),f:a[p+9]}})};
// 予想の材料（6.63.0）：その人の、そのコースでの半年分の成績を、全員のそのコースの平均とくらべた値。走った数が少ないうちは、平均に寄せる
//  c1・c3：そのコースからの1着・3着までの多さ（割合を、かたよりの無い目盛り＝対数オッズにした差）、out：4〜6コースから3着までに来る多さ、st・rk：そのコースのスタートの早さ・順番、
//  ab：能力指数、up：能力指数の伸び（前の半年との差）、f：フライングの回数、w：1着の多さと3着の多さの開き（逃げ切るか、残るか）
const TB=new WeakMap(),lg=p=>Math.log(p/(1-p)),r3=x=>+x.toFixed(3),upTo=(q,k)=>{let s=0;for(let i=0;i<k;i++)s+=q.r[i];return s};
function tableOf(F){let t=TB.get(F.who);if(!t){const L=Object.values(F.who).map(fanOf);t=[0,1,2,3,4,5].map(c=>{let n=1e-9,a=0,b=0,s=0,k=0;for(const w of L){const q=w.co[c];n+=q.n;a+=q.r[0];b+=upTo(q,3);s+=q.st*q.n;k+=q.rk*q.n}return {win:a/n,top3:b/n,st:s/n,rk:k/n}});TB.set(F.who,t)}return t}
export function kiOf(F,code,co){
  const a=F?.who?.[code];if(!a||!(co>=1&&co<=6))return null;const w=fanOf(a),T=tableOf(F),q=w.co[co-1],t=T[co-1],t4=(T[3].top3+T[4].top3+T[5].top3)/3,o=w.co.slice(3),on=o.reduce((s,x)=>s+x.n,0),oh=o.reduce((s,x)=>s+upTo(x,3),0),all=w.co.reduce((s,x)=>[s[0]+x.r[0],s[1]+x.r[2]],[0,0]),k=q.n/(q.n+4);
  return {c1:r3(lg((q.r[0]+12*t.win)/(q.n+12))-lg(t.win)),c3:r3(lg((upTo(q,3)+8*t.top3)/(q.n+8))-lg(t.top3)),out:r3(lg((oh+8*t4)/(on+8))-lg(t4)),st:r3(-33*(q.st-t.st)*k),rk:r3((t.rk-q.rk)*k),ab:w.ab[1]?r3((w.ab[1]-50)/7):null,up:w.ab[0]&&w.ab[1]?r3((w.ab[1]-w.ab[0])/5):null,f:w.co.reduce((s,x)=>s+x.f,0),w:r3(Math.log((all[0]+2)/(all[1]+2)))};
}
// 置き場所。新しい4つまで残す（期間の終わりが、そのレースの日より前のものだけを使えるように。6.65.0で2→4：1年分の成績で学ぶとき、1年前のレースには、その前の期間のものが要る）
const FANS=4;
export function createFan(dir){
  const F=path.join(dir,'kibetsu.br'),un=b=>JSON.parse(zlib.brotliDecompressSync(b,{maxOutputLength:50e6}).toString('utf8'));let L=(()=>{try{const x=un(fs.readFileSync(F));return Array.isArray(x)?x:[]}catch{return []}})();
  const save=()=>writeAtomic(F,zlib.brotliCompressSync(Buffer.from(JSON.stringify(L)),{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:9}}));
  return {has:id=>L.some(x=>x.id===id),put(x){L=[x,...L.filter(y=>y.id!==x.id)].sort((a,b)=>b.id.localeCompare(a.id)).slice(0,FANS);save()},get newest(){return L[0]||null},get list(){return L},
    // そのレースの日より前に終わった期間のうち、いちばん新しいもの
    at:day=>L.find(x=>x.to<day)||null,raw:()=>L.length?fs.readFileSync(F):null,putRaw(b){const x=un(b);if(!Array.isArray(x)||!x.every(y=>/^\d{4}$/.test(y?.id)&&y.who))throw Error('期別成績の控えではありません');for(const y of x)if(!L.some(z=>z.id===y.id))L.push(y);L=L.sort((a,b)=>b.id.localeCompare(a.id)).slice(0,FANS);save()}};
}
