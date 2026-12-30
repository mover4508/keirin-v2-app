// 作り物の「年度別全成績」のPDF（6.60.0の試験用）。本物と同じ並び（1ページに2レース・1頭が1行・場所で欄が決まる・文字は番号だけで、対応表が無い）で作る。名前はすべて架空
import fs from 'node:fs';
import zlib from 'node:zlib';
import {ROMA} from '../keiba/nenkan.mjs';
const CID=new Map();for(const l of fs.readFileSync(new URL('../keiba/moji.txt',import.meta.url),'utf8').split('\n')){const i=l.indexOf('\t');if(l[0]==='#'||i<1)continue;[...l.slice(i+1)].forEach((c,k)=>{if(!CID.has(c))CID.set(c,+l.slice(0,i)+k)})}
const hex=c=>{const n=CID.get(c);if(n==null)throw Error('番号の無い文字：'+c);return n.toString(16).padStart(4,'0')},hms=t=>Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0'),GO=['ハナ','クビ','1','2','アタマ'];
export const nameOf=m=>m.day.slice(0,4)+'-'+m.kai+ROMA[m.code]+m.nichi;
// 1レース分。x0：左はし、top：見出しの高さ。gone＝除外、stop＝中止の馬番、kake：名前の1字が図で入っている騎手（読めない）
function race(r,x0,top,{gone=[],stop=[],kake=null,no=30000}={}){
  const out=[],put=(x,y,s,step=6.5)=>{let p=x0+x;for(const c of String(s)){if(c!==' '&&c!=='□')out.push('1 0 0 1 '+p.toFixed(2)+' '+y.toFixed(2)+' Tm <'+hex(c)+'> Tj');p+=/[\d.:,+\-]/.test(c)?step/2:step}};
  const c2=['未勝利','1勝クラス','2勝クラス','3勝クラス','オープン'][r.lvl],turf=r.surf==='芝';
  put(0,top,String(no+r.no)+(+r.day.slice(5,7))+'月'+(+r.day.slice(8))+'日',5);put(68,top,r.sky+r.going);put(82+13,top,'('+r.day.slice(0,4)+'年'+r.kai+r.venue+')第'+r.nichi+'日',5);put(189,top,'第'+r.no+'競走');put(250,top,r.fresh?'2歳新馬':r.no===11?'見本特別':'3歳以上'+c2);put(361,top,r.dist.toLocaleString('ja-JP'));
  put(1,top-11,'発走'+r.start);put(340,top-11,turf?'(芝・左)':'(ダート・左)');put(3,top-20,(r.no===11?'3歳以上、'+c2+';':'')+'負担重量は、馬齢重量');put(2,top-30,'本賞5,900,000円');
  const L=[...[...r.run].filter(x=>!gone.includes(x.n)&&!stop.includes(x.n)).sort((a,b)=>a.rank-b.rank),...r.run.filter(x=>stop.includes(x.n)),...r.run.filter(x=>gone.includes(x.n))];let y=top-42,last=null;
  for(const x of L){const j=x.j.name.replace(' ',''),mk=x.n===3?'▲':'';put(2,y,x.w+''+x.n,3.5*2);put(30,y,x.h.name+x.h.sex+x.h.age+'鹿',6.8);put(114,y,x.kg);if(x.n===3)put(121,y-4,x.kg+3);if(mk)put(131,y,mk);put(138,y,x.j.name===kake?'□'+j.slice(1):j);put(178,y,'架空の会');put(217,y,x.t.name.replace(' ',''));put(245,y,'見本');put(258,y+2,'架空牧場',5);
    put(290,y,x.bw,6);if(gone.includes(x.n)){put(302,y,'-4',6);put(313.8,y,'(競走除外)')}else if(stop.includes(x.n)){put(302,y,'+2',6);put(313.8,y,'(競走中止)')}else{if(x.bd==null)put(309,y,'-');else put(302,y,(x.bd<0?'-':x.bd>0?'+':'±')+Math.abs(x.bd),6);if(x.time===last)put(323,y,'〃'+GO[1]);else put(x.time<60?322:316,y,(x.time<60?x.time.toFixed(1):hms(x.time))+(last==null?'':GO[x.n%5]),6);last=x.time}
    put(368,y,(9.9+x.n).toFixed(1));y-=9.5}
  const ran=r.run.length-gone.length;put(43,y-4,'('+ran+'頭)');put(5,y-16,'売得金');put(31,y-14,'単勝:');put(112,y-14,'1,000円');y=Math.min(y-40,200);
  const H=h=>(r.harai||[]).filter(x=>x[0]===h).map(x=>x[2].toLocaleString('ja-JP')+'円');put(5,y,'払戻金・');put(r.harai?38:31,y,'単勝');put(99,y,r.harai?H('T')[0]:'420円',5);if(r.harai){put(136,y,'複勝');H('F').forEach((t,i)=>put(170+i*38,y,t,5));put(31,y-7,'馬連');put(80,y-7,H('Q')[0],5);put(136,y-7,'馬単');put(180,y-7,H('E')[0],5);put(225,y-7,'ワイド');H('W').forEach((t,i)=>put(255+i*40,y-7,t,5))}put(31,y-15,'3連複');for(const [i,p] of [r.pay].flat().entries())put(150+i*30,y-15,p.toLocaleString('ja-JP')+'円',5);put(212,y-15,'3連単');put(340,y-15,r.harai?H('S')[0]:'9,990円',5);put(31,y-30,'3連複票数');put(94,y-30,'計');
  const run=r.run.filter(x=>!gone.includes(x.n)).sort((a,b)=>a.c-b.c),seq=run.length>4?'('+run[0].n+','+run[1].n+')'+'('+run[2].n+','+run[3].n+')'+run.slice(4).map((x,i)=>(i%3?',':'-')+x.n).join(''):run.map(x=>x.n).join('-');
  put(5,y-45,'コーナー');put(43,y-45,'「通過コーナー順');put(5,y-53,'通過順位');put(42,y-53,'3');put(45.5,y-53,seq,5);put(211,y-53,'4');put(223,y-53,run.map(x=>x.n).join('-'),5);put(5,y-65,'勝馬の');put(42,y-65,'見本');put(117,y-65,'父');put(150,y-65,'架空');
  return out.join('\n');
}
export function seisekiPdf(m,o={}){
  let s='%PDF-1.6\n',n=10;const add=(k,x)=>{s+=k+' 0 obj\n'+x+'\nendobj\n'},kids=[],opt=no=>({kake:o.kake,...(o[no]||{})});
  for(let i=0;i<m.races.length;i+=2){const b=zlib.deflateSync(Buffer.from('BT /C0_0 6 Tf\n'+race(m.races[i],19,479,opt(m.races[i].no))+(m.races[i+1]?'\n'+race(m.races[i+1],430,529,opt(m.races[i+1].no)):'')+'\nET','latin1')).toString('latin1');add(n,'<</Filter/FlateDecode/Length '+b.length+'>>stream\r\n'+b+'\r\nendstream');add(n+1,'<</Type/Page/Parent 2 0 R/Contents '+n+' 0 R>>');kids.push(n+1+' 0 R');n+=2}
  add(1,'<</Type/Catalog/Pages 2 0 R>>');add(2,'<</Type/Pages/Count '+kids.length+'/Kids['+kids.join(' ')+']/MediaBox[0 0 842 595]/Resources<</Font<</C0_0 3 0 R>>>>>>');add(3,'<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-H/DescendantFonts[4 0 R]>>');add(4,'<</Type/Font/Subtype/CIDFontType0/CIDSystemInfo<</Registry(Adobe)/Ordering(Japan1)/Supplement 6>>/DW 600>>');
  return Buffer.from(s+'trailer<</Root 1 0 R>>\n%%EOF','latin1');
}
export const report=(L,year)=>'<html><body><ul>'+L.filter(m=>m.day.startsWith(year)).map(m=>'<li><a href="/datafile/seiseki/report/'+year+'/'+nameOf(m)+'.pdf">第'+m.nichi+'日（PDF）</a></li>').join('')+'<li><a href="/datafile/seiseki/report/'+year+'/'+year+'1227-hyo-nakayama.pdf">発売票数</a></li></ul></body></html>';
