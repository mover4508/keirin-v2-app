// 競艇の作り物のサイト（6.65.0の試験用。7.0.0で joho.test.mjs から分けた）：公式のファイル・直前情報・結果のページと、映像サービスの表を、時刻に合わせて返す
import assert from 'node:assert/strict';
export const TOMARU=()=>'返事が来ない';
// サイトの代わり。cast：映像サービスの返事（時刻・場・レースから決める。数字なら、その返事の番号）
export function site(W,cast,{robots=null}={}){
  const seen=[];let clock='2026-12-28T05:30:00Z';const res=(url,s,b)=>({ok:s<400,status:s,url,text:async()=>String(b),arrayBuffer:async()=>typeof b==='string'?new TextEncoder().encode(b):b});
  const f=async(url,opt)=>{seen.push({at:clock,url});const u=new URL(url),t=Date.parse(clock);let m;
    if(u.host==='race.boatcast.jp'){if(u.pathname==='/robots.txt')return robots==null?res(url,403,'<Error/>'):res(url,200,robots);if(cast===TOMARU)return new Promise((ok,no)=>opt.signal.addEventListener('abort',()=>no(Object.assign(Error('aborted'),{name:'AbortError'}))));m=/^\/txt\/(\d\d)\/bc_oriten_(\d{4})(\d\d)(\d\d)_\1_(\d\d)\.txt$/.exec(u.pathname);assert.ok(m,url);const d=m.slice(2,5).join('-'),x=W.at(d,m[1],+m[5]),r=cast({left:(Date.parse(d+'T'+x.close+':00+09:00')-t)/6e4,code:+m[1],no:+m[5]});return typeof r==='number'?res(url,r,'だめ'):res(url,200,r===true?W.oriten(d,m[1],+m[5]):r)}
    if(u.pathname==='/robots.txt')return res(url,404,'');
    if(m=/^\/od2\/([BK])\/(\d{6})\/[bk](\d\d)(\d\d)(\d\d)\.lzh$/.exec(u.pathname)){const d='20'+m[3]+'-'+m[4]+'-'+m[5];return m[1]==='K'&&Date.parse(d+'T14:30:00Z')>t?res(url,404,''):res(url,200,W.zip(m[1],d))}
    if(u.pathname.endsWith('/extra/data/download.html'))return res(url,200,W.fanPage());if(/\/fan(\d{4})\.lzh$/.test(u.pathname))return res(url,200,W.fanZip());
    const q=u.searchParams,h=q.get('hd'),d=h.slice(0,4)+'-'+h.slice(4,6)+'-'+h.slice(6),x=W.at(d,q.get('jcd'),+q.get('rno')),c=Date.parse(d+'T'+x.close+':00+09:00');
    return res(url,200,u.pathname.endsWith('beforeinfo')?W.info(d,q.get('jcd'),+q.get('rno'),t>c-14*6e4):W.result(d,q.get('jcd'),+q.get('rno'),t>c+10*6e4))};
  return {f,seen,now:()=>clock,at:x=>{clock=x},step(s){clock=new Date(Date.parse(clock)+s*1e3).toISOString()},cast:()=>seen.filter(q=>/bc_oriten/.test(q.url)),info:()=>seen.filter(q=>/beforeinfo/.test(q.url))};
}
