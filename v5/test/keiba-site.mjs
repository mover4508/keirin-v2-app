// 作り物のJRAのサイト（6.55.0の試験用）：一覧・出馬表・結果を、時刻に合わせて返す
import {seisekiPdf,report,nameOf} from './keiba-pdf.mjs';
const HOUR=36e5;
export function keibaSite(W,{at='2026-12-28T10:00:00Z',robots='User-agent: *\nDisallow:\n',down=0,off=false,gone=()=>[],nen=false,osoi=0,pdfOpt=()=>({})}={}){ // nen：年度別全成績のPDFがあるサイト。osoi：開催から何日たったら、PDFが出るか
  const seen=[],o={down,off,osoi};let clock=at;const enc=s=>new TextEncoder().encode(s),res=(url,s,b)=>({ok:s<400,status:s,url,headers:{get:()=>'text/html; charset=utf-8'},arrayBuffer:async()=>typeof b==='string'?enc(b):b});
  const go=(d,r)=>{const m=/(\d+)時(\d+)分/.exec(r.start);return Date.parse(d+'T'+m[1].padStart(2,'0')+':'+m[2]+':00+09:00')};
  const f=async(url,opt={})=>{
    seen.push({at:clock,url,method:opt.method||'GET',body:opt.body||null});if(o.off)throw Object.assign(TypeError('fetch failed'),{cause:{code:'ENOTFOUND'}});const u=new URL(url),T=Date.parse(clock),day=new Date(T+9*HOUR).toISOString().slice(0,10);if(o.down)return res(url,o.down,'だめ');
    if(u.pathname==='/robots.txt')return res(url,robots?200:404,robots);{const y=/^\/datafile\/seiseki\/report\/(\d{4})(?:\.html|\/(.+)\.pdf)$/.exec(u.pathname);if(y){if(!nen)return res(url,404,'');const L=W.days.filter(d=>d<day).flatMap(d=>W.by.get(d)),m=y[2]&&L.find(m=>nameOf(m)===y[2]);return y[2]?m&&Date.parse(day)-Date.parse(m.day)>o.osoi*864e5?res(url,200,new Uint8Array(seisekiPdf(m,pdfOpt(m)))):res(url,404,''):res(url,200,report(L,y[1]))}}
    const c=opt.body?decodeURIComponent(opt.body.slice(6)):u.searchParams.get('CNAME')||'';if(opt.body&&/pw01sli00/.test(c))return res(url,200,W.index('S',day));if(opt.body&&/pw01dli00/.test(c))return res(url,200,W.index('D',day));
    const m=/^pw01(drl|dde|srl|sde)\d\d(\d\d)\d{4}\d\d\d\d(\d\d)?(\d{4})(\d\d)(\d\d)\//.exec(c);if(!m)return res(url,200,'<html><body>パラメータエラー</body></html>');const d=m[4]+'-'+m[5]+'-'+m[6],code=+m[2];
    if(m[1]==='drl')return res(url,200,W.meet('D',d,code));if(m[1]==='srl')return res(url,200,W.meet('S',d,code,r=>T>=go(d,r)+HOUR/6));const r=W.at(d,code,+m[3]);
    return res(url,200,m[1]==='dde'?W.card(r,{late:T>=go(d,r)-HOUR,gone:T>=go(d,r)-HOUR?gone(r):[]}):W.result(r,{wait:T<go(d,r)+HOUR/6,gone:gone(r)}))};
  return {f,seen,o,now:()=>clock,at:x=>{clock=x},step(s){clock=new Date(Date.parse(clock)+s*1e3).toISOString()},kind:x=>/robots/.test(x.url)?'robots':/\.pdf$/.test(x.url)?'pdf':/report\/\d{4}\.html$/.test(x.url)?'year':(x.body?decodeURIComponent(x.body.slice(6)):new URL(x.url).searchParams.get('CNAME')||'').slice(4,7)};
}
