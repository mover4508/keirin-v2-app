// PDFから文字と場所を取り出す部品（6.58.0、keiba/pdf.mjs）。PDFは、ここで組み立てた作り物
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {readPdf,lines,cmap} from '../keiba/pdf.mjs';
const hex=(s,f)=>[...s].map(c=>f(c).toString(16).padStart(4,'0')).join('');
// objs：番号 → 中身（文字列、または {d:見出し, b:中身}）。zip：縮める。pack：部品をまとめる
function make(objs,{zip=true,pack=false}={}){
  let o='%PDF-1.5\n%\xe2\xe3\n';const put=(n,x)=>{if(typeof x==='string'){o+=n+' 0 obj\n'+x+'\nendobj\n';return}const b=zip?zlib.deflateSync(Buffer.from(x.b,'latin1')):Buffer.from(x.b,'latin1');o+=n+' 0 obj\n<<'+x.d+(zip?'/Filter/FlateDecode':'')+'/Length '+b.length+'>>\nstream\r\n'+b.toString('latin1')+'\r\nendstream\nendobj\n'};
  const E=Object.entries(objs).map(([n,x])=>[+n,x]),S=pack?E.filter(([,x])=>typeof x==='string'):[];for(const [n,x] of E)if(!S.some(s=>s[0]===n))put(n,x);
  if(S.length){let body='',idx='';for(const [n,x] of S){idx+=n+' '+body.length+' ';body+=x+' '}put(90,{d:'/Type/ObjStm/N '+S.length+'/First '+idx.length,b:idx+body})}
  return Buffer.from(o+'trailer<</Root 1 0 R>>\n%%EOF','latin1')}
const TXT=['中山3R','ダート良','24','ミルトン','57'],CH=[...new Set(TXT.join(''))],id=c=>CH.indexOf(c)+5;
const U='/CIDInit /ProcSet findresource begin begincmap 1 begincodespacerange <0000> <ffff> endcodespacerange '+(CH.length-1)+' beginbfchar '+CH.slice(1).map(c=>'<'+id(c).toString(16).padStart(4,'0')+'> <'+hex(c,x=>x.charCodeAt(0))+'>').join('\n')+' endbfchar 1 beginbfrange <0005> <0005> <'+hex(CH[0],x=>x.charCodeAt(0))+'> endbfrange endcmap';
const doc=(font,content)=>({1:'<</Type/Catalog/Pages 2 0 R>>',2:'<</Type/Pages/Count 1/Kids[3 0 R]/MediaBox[0 0 600 800]/Resources<</Font<</F1 4 0 R>>>>>>',3:'<</Type/Page/Parent 2 0 R/Contents 9 0 R>>',4:font,5:'<</Type/Font/Subtype/CIDFontType2/DW 1000/W[5[1000 500]]>>',8:{d:'',b:U},9:{d:'',b:content}});
const show=(x,y,s)=>'1 0 0 1 '+x+' '+y+' Tm <'+hex(s,id)+'> Tj ';
test('PDF：縮めたもの・まとめてある部品・対応表から、文字と場所を取り出し、行と欄に並べる',()=>{
  const C='q 2 0 0 2 10 10 cm BT /F1 10 Tf '+show(20,300,TXT[0])+show(120,300.5,TXT[1])+show(20,280,TXT[2])+show(60,280,TXT[3])+' 1 0 0 1 150 280 Tm [<'+hex('5',id)+'> -200 <'+hex('7',id)+'>] TJ ET Q';
  for(const o of [{},{zip:false},{pack:true}]){const P=readPdf(make(doc('<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-H/DescendantFonts[5 0 R]/ToUnicode 8 0 R>>',C),o));assert.equal(P.length,1);assert.ok(P[0].every(c=>c.u));const L=lines(P[0]);assert.deepEqual(L.map(l=>l.cells.map(c=>c.t)),[[TXT[0],TXT[1]],[TXT[2],TXT[3],'57']]);assert.ok(Math.abs(L[0].cells[0].x-50)<1e-6&&Math.abs(L[1].y-570)<1e-6&&Math.abs(P[0][0].s-20)<1e-6)}
});
test('PDF：日本語の決まった並び（シフトJIS・UTF16）も読む。対応表が無ければ番号のまま。PDFでない物・暗号つきは断る',()=>{
  const sj='92868e52';let P=readPdf(make(doc('<</Type/Font/Subtype/Type0/Encoding/90ms-RKSJ-H/DescendantFonts[5 0 R]>>','BT /F1 10 Tf 5 5 Td <'+sj+'3352> Tj ET')));assert.equal(P[0].map(c=>c.t).join(''),'中山3R');
  P=readPdf(make(doc('<</Type/Font/Subtype/Type0/Encoding/UniJIS-UTF16-H/DescendantFonts[5 0 R]>>','BT /F1 10 Tf 5 5 Td <'+hex('良馬',x=>x.charCodeAt(0))+'> Tj T* ET')));assert.equal(P[0].map(c=>c.t).join(''),'良馬');
  P=readPdf(make(doc('<</Type/Font/Subtype/Type0/Encoding/Identity-H/DescendantFonts[5 0 R]>>','BT /F1 10 Tf 5 5 Td <00070007> Tj ET')));assert.deepEqual(P[0].map(c=>[c.t,c.u]),[['〔7〕',false],['〔7〕',false]]);
  assert.throws(()=>readPdf(Buffer.from('<html>')),/PDFではありません/);assert.throws(()=>readPdf(Buffer.from('%PDF-1.4 trailer<</Encrypt 9 0 R>>')),/暗号/);assert.equal(cmap('1 beginbfrange <0001> <0003> [<0041> <0042> <0043>] endbfrange').M.get(3),'C');
});
