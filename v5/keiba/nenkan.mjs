// 「年度別全成績」のPDF（JRA公式）から、1日分の成績を読む（6.60.0）。通信はしない（段取りは toru.mjs）。
//  1ページに2レースが左右に並ぶ。1頭が1行：枠・馬番／馬名・性・年齢・毛色／重量／騎手／馬主／調教師／産地・牧場／馬体重・増減・タイム・着差／オッズ・人気
//  ・上から着順。中止・除外・取消は、タイムの所に書いてある。騸馬（せん）は、性別の字だけが図で入っていて読めないので、「無い＝せん」とする
//  ・オッズ・人気・馬主・売上は読まない。馬名は、元に戻せない印（hashOf）にして、名前は残さない
//  ・3連複は金額だけが書いてあるので、組は着順から作る。同着で払戻が2つ以上あるレースは、学びに使わない
import {Pdf,lines} from './pdf.mjs';
import {hashOf,umaOf,levelOf,PLACES,packK,readK,topOf} from './yomi.mjs';
import {haraiOf} from '../core/houshiki.mjs';
const CODE=Object.fromEntries(Object.entries(PLACES).map(([c,n])=>[n,+c])),N=s=>String(s).normalize('NFKC').replace(/[−―]/g,'-'),two=n=>String(n).padStart(2,'0');
const HEAD=/(\d{5})(\d{1,2})月(\d{1,2})日/,OUT=/競走中止|競走除外|出走取消|失格|発走除外/;
// 1ページ → 左右の1レース分ずつの文字（x は、それぞれの左はしからの位置）
export function halves(items){
  const L=items.map(c=>({...c,t:N(c.t)})),H=[];for(const r of lines(L,{gap:.6}))for(const c of r.cells)if(HEAD.test(c.t)&&/^\d{5}/.test(c.t))H.push({x:c.x,y:r.y});
  H.sort((a,b)=>a.x-b.x);return H.map((h,i)=>{const to=H[i+1]?H[i+1].x-3:h.x+411;return {y:h.y,c:L.filter(c=>c.x>=h.x-3&&c.x<to).map(c=>({...c,x:c.x-h.x}))}});
}
const str=L=>[...L].sort((a,b)=>a.x-b.x).map(c=>c.t).join('').replace(/\s/g,'');
export function parseHalf({c:C,y:top}){
  const R=lines(C,{gap:.6}),text=(a,b)=>R.filter(r=>r.y<=a&&r.y>b).map(r=>r.cells.map(x=>x.t).join(' ')).join('\n'),h=R.filter(r=>Math.abs(r.y-top)<3).flatMap(r=>r.cells).map(x=>x.t).join(' ').replace(/\s/g,''),m=HEAD.exec(h),v=/\((\d{4})年(\d+)(\D{2})\)第(\d+)日/.exec(h),no=/第(\d+)競走/.exec(h);
  if(!m||!v||!no||!CODE[v[3]])throw Error('レースの見出しが読めません');
  // 馬の行：左はしに「枠＋馬番」だけの数がある行
  const rows=[];for(const r of lines(C.filter(c=>c.x<29&&c.y<top-14),{gap:3})){const t=str(C.filter(c=>c.x<29&&Math.abs(c.y-r.y)<2.5));if(/^[1-8]\d{1,2}$/.test(t))rows.push({y:r.y,w:+t[0],n:+t.slice(1)});else if(rows.length&&/^\(?\d+頭|^売|^単/.test(t))break}
  const before=text(top+20,(rows[0]?.y??0)+4),g=/発走(\d{1,2})時(\d{2})分/.exec(before.replace(/\s/g,'')),kind=/\((芝|ダート)[・)]/.exec(before.split('\n').filter(x=>/発走/.test(x)).join(''))?.[1]||null,jump=/障害/.test(h),surf=jump?'障':kind==='ダート'?'ダ':kind==='芝'?'芝':null,
    going=(()=>{const s=h.slice(m.index+m[0].length,h.indexOf('(20')),G=Object.fromEntries([...s.matchAll(/\((芝|ダート)\)(良|稍重|重|不良)/g)].map(x=>[x[1][0],x[2]])),one=/(良|稍重|重|不良)$/.exec(s.replace(/^(晴|曇|小雨|雨|小雪|雪)/,''));return G[surf==='ダ'?'ダ':'芝']||Object.values(G)[0]||one?.[1]||null})(),
    dist=+(/([\d,]{3,6})$/.exec(h)?.[1]||'').replace(',','')||null,title=h.replace(/^.*?第\d+競走/,'').replace(/[\d,]+$/,'').slice(0,40)||null;
  let time=null,rank=0,last=0;const boats=[];
  for(const r of rows){const at=(a,b,d=2.6)=>str(C.filter(c=>c.x>=a&&c.x<b&&Math.abs(c.y-r.y)<d)),A=/^(.+?)(牡|牝)?(\d{1,2})(?:\D{0,4}|〔\d+〕)$/.exec(at(29,113)),kg=/^(\d{2}(?:\.5)?)/.exec(at(113,130)),jk=at(128,171).replace(/\(.*?\)/g,''),tk=at(216,244.5).replace(/\(.*?\)/g,''),B=at(283,300),up=at(300,313.5),rest=at(313.5,362);
    if(!A)throw Error('馬名が読めません（'+no[1]+'R '+r.n+'番）');
    // 馬体重・増減・タイム（着差）：「482+101:25.8」のようにくっついているので、場所で分ける。増減の「-」だけは、初めて走る馬
    const b=/(\d{3})/.exec(B),d=/^([+\-±])(\d{1,2})$/.exec(up),out=OUT.exec(rest)?.[0]||null,t=/^(?:(\d):)?(\d{2}\.\d)/.exec(rest);
    if(!out){if(t)time=Math.round(10*(60*(+t[1]||0)+ +t[2]))/10;else if(!/^〃/.test(rest))throw Error('タイムが読めません（'+no[1]+'R '+r.n+'番 '+rest.slice(0,12)+'）');rank++;if(!/同着/.test(rest))last=rank}
    boats.push({n:r.n,w:r.w,h:umaOf(A[1]),sex:A[2]||'セ',age:+A[3],kg:kg?+kg[1]:null,jk:hashOf(jk),tk:hashOf(tk),rank:out?null:last,note:out?out.replace(/^競走(?=中止)|^出走/,''):null,time:out?null:time,c:[],a:null,bw:b?+b[1]:null,bd:d?(d[1]==='-'?-1:1)*+d[2]:null})}
  if(boats.length<2||new Set(boats.map(b=>b.n)).size!==boats.length)throw Error('馬の行が読めません（'+no[1]+'R）');
  const say=/\((\d+)頭\)/.exec(text(rows.at(-1).y+20,rows.at(-1).y-40).replace(/\s/g,''));const ran=boats.filter(b=>!/取消|除外/.test(b.note||'')).length;if(say&&+say[1]!==ran)throw Error(no[1]+'R：馬の数が合いません（'+ran+'／'+say[1]+'）');
  // 通過順：「3 12-2-11,5(3,10)…」。先頭から何番目に通ったか。かっこの中は並んで走っていたので、同じ順位にする（公式の結果のページと同じ数え方）
  //  「)(」は字が重なっていて「()」と読めるので、直す
  const low=R.filter(r=>r.y<rows.at(-1).y-60).flatMap(r=>r.cells.map(c=>({...c,y:r.y}))),i0=low.findIndex(c=>/^コーナー/.test(c.t)),i1=low.findIndex(c=>/^勝馬の/.test(c.t));
  if(i0>=0){const Q=low.slice(i0,i1<0?undefined:i1).filter(c=>c.x>35).flatMap(c=>{const m=/^([1-4])(\(.+)$/.exec(c.t);return m?[{t:m[1]},{t:m[2]}]:[c]});for(let i=0;i+1<Q.length;i++)if(/^[1-4]$/.test(Q[i].t)&&/^\(?[^\d「]?\d/.test(Q[i+1].t)&&/[-,(=]/.test(Q[i+1].t)){const L=(Q[i+1].t.match(/\d+/g)||[]).map(Number);if(new Set(L).size===L.length&&L.every(n=>boats.some(b=>b.n===n))&&L.length>=boats.filter(b=>b.rank).length-1){let k=0,g=0;for(const m of Q[i+1].t.replace(/\(\)/g,')(').matchAll(/\(|\)|\d+/g)){if(m[0]==='('){g=k+1}else if(m[0]===')')g=0;else{k++;boats.find(b=>b.n===+m[0]).c.push(g||k)}}}i++}}
  // 3連複の払戻
  const pay=[];for(const r of R.filter(r=>r.y<rows.at(-1).y-40)){const k=r.cells.findIndex(c=>/^3連複$|^3連複(?=\d|\()/.test(c.t));if(k<0||r.cells.some(c=>/票数/.test(c.t)))continue;for(const c of r.cells.slice(k)){if(/3連単/.test(c.t))break;for(const x of c.t.replace(/^3連複/,'').matchAll(/([\d,]+)円/g))pay.push(+x[1].replace(/,/g,''))}}
  const top3=boats.filter(b=>b.rank&&b.rank<=3).map(b=>b.n).sort((a,b)=>a-b),k=top3.join('-'),fine=top3.length===3&&pay.length===1&&pay[0]>=100;
  // ほかの方式の払戻（7.0.0）。馬番は丸で囲んだ絵なので読めないが、並ぶ順番は決まっている：複勝は1着・2着・3着、ワイドは1着と2着・1着と3着・2着と3着。数が合わないとき（同着など）は読まない
  const O=topOf(boats),harai=[];if(O.length===3&&fine){const H={};let h=null;for(const r of R.filter(r=>r.y<rows.at(-1).y-10)){if(r.cells.some(c=>/票数/.test(c.t)))break;if(r.cells.some(c=>/売得金/.test(c.t)||/^(単勝|複勝|枠連|馬連|馬単|ワイド|3連複|3連単|計):/.test(c.t)))continue;for(const c of r.cells){const m=/^(単勝|複勝|枠連|馬連|馬単|ワイド|3連複|3連単)/.exec(c.t);if(m)h=m[1];if(h)for(const x of c.t.replace(/\(.*?\)/g,'').matchAll(/([\d,]+)円/g))(H[h]??=[]).push(+x[1].replace(/,/g,''))}}
    const [a,b,c]=O,T={単勝:[['T',[a]]],複勝:[['F',[a]],['F',[b]],['F',[c]]].slice(0,ran>=8?3:2),馬連:[['Q',[a,b]]],馬単:[['E',[a,b]]],ワイド:[['W',[a,b]],['W',[a,c]],['W',[b,c]]],'3連単':[['S',[a,b,c]]]};for(const [n,L] of Object.entries(T))if(H[n]?.length===L.length)L.forEach(([z,q],i)=>harai.push([z,q,H[n][i]]))}
  const pays=haraiOf(harai);
  return {day:v[1]+'-'+two(m[2])+'-'+two(m[3]),kai:+v[2],venue:v[3],code:CODE[v[3]],nichi:+v[4],no:+no[1],start:g?two(g[1])+':'+g[2]:null,dist,surf,going,sky:/^(晴|曇|小雨|雨|小雪|雪)/.exec(h.slice(m.index+m[0].length))?.[1]||null,lvl:levelOf(h+' '+before),fresh:/新馬/.test(h),title,boats,wins:fine?[{k,pay:pay[0]}]:pay.length>1?pay.map(p=>({k,pay:p})):[],...(pays.length?{pays}:{})};
}
// PDF1つ（1開催日）→ {day,code,venue,kai,nichi,races}。1レースでも読めなければ、まちがった成績で学ばないように、そのレースは入れずに理由を返す
export async function parseNenkan(buf,breath=async()=>{}){
  const races=[],bad=[],P=new Pdf(buf);for(const p of P.pages()){await breath();for(const h of halves(P.text(p))){try{races.push(parseHalf(h))}catch(e){bad.push(e.message)}}}
  if(!races.length)throw Error('レースが見つかりません'+(bad.length?'（'+bad[0]+'）':''));races.sort((a,b)=>a.no-b.no);const f=races[0];if(races.some(r=>r.day!==f.day||r.code!==f.code))throw Error('ちがう日のレースがまじっています');
  return {day:f.day,code:f.code,venue:f.venue,kai:f.kai,nichi:f.nichi,races,bad};
}
// 一覧のページから、成績のPDFの住所を拾う（発売票数の表は除く）。名前の例：2026-5tokyo9
export const ROMA={1:'sapporo',2:'hakodate',3:'fukushima',4:'niigata',5:'tokyo',6:'nakayama',7:'chukyo',8:'kyoto',9:'hanshin',10:'kokura'};
export const nenkanList=(html,year)=>[...new Set([...String(html).matchAll(new RegExp('/datafile/seiseki/report/'+year+'/('+year+'-\\d{1,2}(?:'+Object.values(ROMA).join('|')+')\\d{1,2})\\.pdf','g'))].map(m=>m[1]))];
// 読んだ開催を、日ごとの成績 K にまとめる
//  ・公式の結果のページで読んだ日は、そちらを使い、馬の印（h）だけを足す（上がり3ハロンなど、PDFに無いものがあるため）
//  ・騎手や調教師の名前に、図で入っていて読めない字があると、印がちがってしまう。両方ある日の同じ馬どうしを見比べて、どの印が同じ人かを自動でつなぐ（alias）
export function matomeru(meets,kako){
  const by=new Map(),alias=new Map();for(const m of meets)(by.get(m.day)||by.set(m.day,[]).get(m.day)).push(m);
  const page=new Map();for(const day of by.keys())if(kako.has('K',day))try{const K=readK(kako.get('K',day),day);if(!K.pdf)page.set(day,K)}catch{}
  const pair=(day,f)=>{const K=page.get(day);if(K)for(const m of by.get(day))for(const r of m.races){const q=K.places.find(p=>p.code===m.code)?.races.find(x=>x.no===r.no);if(q?.boats)for(const b of r.boats){const c=q.boats.find(x=>x.n===b.n);if(c)f(b,c)}}};
  const see=new Map();for(const day of page.keys())pair(day,(b,c)=>{for(const k of ['jk','tk'])if(b[k]&&c[k]&&b[k]!==c[k]){const M=see.get(b[k])||see.set(b[k],new Map()).get(b[k]);M.set(c[k],(M.get(c[k])||0)+1)}});
  for(const [a,M] of see){const [to,n]=[...M].sort((x,y)=>y[1]-x[1])[0],all=[...M.values()].reduce((x,y)=>x+y,0);if(n>=2&&n>=.8*all)alias.set(a,to)}
  const days=[];for(const [day,L] of [...by].sort((a,b)=>a[0].localeCompare(b[0]))){
    const K=page.get(day);if(K){pair(day,(b,c)=>{if(b.h)c.h=b.h});for(const m of L)for(const r of m.races){const q=K.places.find(p=>p.code===m.code)?.races.find(x=>x.no===r.no);if(q&&!q.pays&&r.pays)q.pays=r.pays}kako.put('K',day,packK(day,K.places))}
    else kako.put('K',day,JSON.stringify({format:'keiba-K',day,pdf:true,places:L.map(({bad,day:_,...m})=>({...m,races:m.races.map(r=>({...r,boats:r.boats.map(b=>({...b,jk:alias.get(b.jk)||b.jk,tk:alias.get(b.tk)||b.tk}))}))}))}));
    days.push(day)}
  return {days,alias:alias.size,races:meets.reduce((a,m)=>a+m.races.length,0)};
}
// 前の走りとつなぐ（6.67.0）：古い版で読んだ成績には、馬の印（名前から作った、元に戻せない印）が無く、公式の番号しか無い。
//  その日は「走ったことの無い馬」ばかりに見えて、予想の材料がほとんど空になっていた（本物では、12月12日から27日までの6日・2,776頭）。
//  ①番号と印の両方がある日から、対応を作る（別の日で確かめて、721頭が全部合っていた）②それでも分からない馬は、調教師・性別・年齢・前走の馬体重（今日の体重−増減）が合う馬が1頭だけのとき（99.6％合っていた）
//  公式の年度別の成績があとから届けば、matomeru が正しい印に置き換える。答え：つないだ頭数
export async function tsunagu(kako,breath=async()=>{}){
  const id=new Map(),last=new Map(),used=new Set(),ix=new Map(),key=(b,w)=>[b.tk,b.sex,b.age,w].join('|');let n=0,i=0;
  const put=b=>{const o=last.get(b.h);if(o)ix.get(o)?.delete(b.h);if(!b.bw)return;const k=key(b,b.bw);last.set(b.h,k);(ix.get(k)||ix.set(k,new Set()).get(k)).add(b.h)};
  for(const day of kako.list('K')){
    if(++i%10===0)await breath();let K;try{K=readK(kako.get('K',day),day)}catch{continue}const B=K.places.flatMap(p=>p.races.flatMap(r=>r.boats||[]));let ch=false;
    for(const b of B)if(!b.h&&b.id){let h=id.get(b.id);if(!h&&b.bw&&b.bd!=null){const L=[...(ix.get(key(b,b.bw-b.bd))||[])].filter(x=>!used.has(x));if(L.length===1)h=L[0]}if(h){b.h=h;n++;ch=true}}
    for(const b of B)if(b.h){if(b.id){id.set(b.id,b.h);used.add(b.h)}put(b)}
    if(ch)kako.put('K',day,packK(day,K.places));
  }
  return n;
}
