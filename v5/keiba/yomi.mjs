// 中央競馬の読み取り（6.55.0）：JRA公式ホームページの、出馬表・レース結果。通信はしない（段取りは toru.mjs）。
//  ・ページの住所（合言葉つきの CNAME）は、自分で作らない。一覧のページに書いてあるリンクだけをたどる
//  ・単勝オッズ・人気は、ページにあっても読み取らない（予想に市場を入れない決まり）
//  ・馬は公式の番号、騎手と調教師は名前を元に戻せない形（印）にして、手帳に使う。画面に出す名前は、その日の出馬表の分だけ
import {createHash} from 'node:crypto';
import {parse,byTag,byClass,rows,cells,textOf,clean} from '../core/html.mjs';
import {haraiOf,haraiOk} from '../core/houshiki.mjs';
// 方式の名前 → 印（7.0.0、core/houshiki.mjs）。枠連は使わない
const SHIKI={単勝:'T',複勝:'F',馬連:'Q',馬単:'E',ワイド:'W','3連複':'R','3連単':'S'};
export {allowed} from '../fune/yomi.mjs';
export const SITE='JRA公式',HOST='www.jra.go.jp',TOP='https://www.jra.go.jp/';
export const PLACES={1:'札幌',2:'函館',3:'福島',4:'新潟',5:'東京',6:'中山',7:'中京',8:'京都',9:'阪神',10:'小倉'};
const CODE=Object.fromEntries(Object.entries(PLACES).map(([c,n])=>[n,+c]));
export const hashOf=name=>{const s=clean(name||'').replace(/^[▲△☆◇★◆]+/,'').replace(/[\s・.．]/g,'');return s?createHash('sha256').update('keiba|'+s).digest('hex').slice(0,8):null};
// 馬の印（6.60.0）：PDFの成績には公式の番号が無いので、馬名（カタカナの続き）から、元に戻せない印を作って、前の走りとつなぐ。名前は残さない
export const umaOf=s=>hashOf((String(s||'').normalize('NFKC').match(/[ァ-ヴーヽヾ]{2,}/g)||[]).filter(x=>!/^(マルチ|マルガイ|カクガイ|カクチ|マルゲ|ブリンカー)$/.test(x)).sort((a,b)=>b.length-a.length)[0]||s);
const num=x=>{const v=parseFloat(String(x??'').replace(/,/g,''));return Number.isFinite(v)?v:null};
// ── リンク：<a href="/JRADB/accessS.html?CNAME=…"> と、onclick の doAction('/JRADB/accessS.html','…') の両方
//  KIND：一覧（dli・sli）→ 開催日（drl・srl）→ 1レース（dde・sde）
const NAME=/^pw01(dli|drl|dde|sli|srl|sde)(\d\d)(?:(\d\d)(\d{4})(\d\d)(\d\d)(\d\d)?(\d{4})(\d\d)(\d\d))?\/([0-9A-Za-z]+)$/;
export function links(html){
  const out=[],seen=new Set(),S=String(html).replace(/&amp;/g,'&').replace(/&#39;|&quot;/g,"'"),put=(page,raw,post)=>{let c=raw;try{c=decodeURIComponent(raw)}catch{}const m=NAME.exec(c);if(!m||seen.has(c))return;seen.add(c);
    out.push({page,cname:c,post,kind:m[1],...(m[3]?{code:+m[3],venue:PLACES[+m[3]]||null,kai:+m[5],nichi:+m[6],no:m[7]?+m[7]:null,day:m[8]+'-'+m[9]+'-'+m[10]}:{})})};
  for(const m of S.matchAll(/(access[A-Z])\.html\?CNAME=([^"'\s<>&]+)/g))put(m[1],m[2],false);
  for(const m of S.matchAll(/doAction\(\s*'[^']*?(access[A-Z])\.html'\s*,\s*'([^']+)'/g))put(m[1],m[2],true);
  return out;
}
// 送る形：リンクが住所なら住所のまま、ボタン（doAction）なら同じ値を送る
export const request=l=>{const url='https://'+HOST+'/JRADB/'+l.page+'.html';return l.post?{url,body:'cname='+encodeURIComponent(l.cname)}:{url:url+'?CNAME='+l.cname}};
// 入口：トップページのボタンと同じ値。トップから読めれば、そちらを使う
export const START={dli:{page:'accessD',cname:'pw01dli00/F3',post:true},sli:{page:'accessS',cname:'pw01sli00/AF',post:true}};
export const meetsOf=(html,kind)=>links(html).filter(l=>l.kind===kind&&l.venue);
export const racesOf=(html,kind,meet)=>{const by=new Map();for(const l of links(html))if(l.kind===kind&&l.no&&(!meet||l.day===meet.day&&l.code===meet.code)&&!by.has(l.no))by.set(l.no,l);return [...by.values()].sort((a,b)=>a.no-b.no)};
export const isError=html=>/パラメータエラー|エラー\s*0?13/.test(String(html));
// ── 表の上の部分：日付・場・発走時刻・天候・馬場・距離・条件
const LV=[[/GI(?!I)/,7],[/GII(?!I)/,6],[/GIII/,5],[/リステッド|オープン|\bOP\b|\(L\)/,4],[/3勝ク/,3],[/2勝ク/,2],[/1勝ク/,1],[/未勝利/,0],[/新馬/,0]];
export const levelOf=s=>{for(const [re,v] of LV)if(re.test(s))return v;return null};
const cut=(T,re)=>{const i=T.search(re);return i<0?T:T.slice(0,i)};
export function head(D){
  const T=textOf(D),i=T.search(/\d{4}年\s*\d{1,2}月\s*\d{1,2}日\s*\([^)]*\)\s*\d+回/);if(i<0)return null;
  const H=cut(T.slice(i),/着\s*順\s+枠|枠\s+馬\s*番/).slice(0,1200),m=/^(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日\s*\([^)]*\)\s*(\d+)回\s*(\S{2})\s*(\d+)日/.exec(H),p=n=>String(n).padStart(2,'0');if(!m||!CODE[m[5]])return null;
  const st=/発走\s*時刻\s*[:：]?\s*(\d{1,2})時\s*(\d{2})分/.exec(H),no=/(?:^|\s)(\d{1,2})\s*レース(?!目|\s*結果)/.exec(H),c=/コース\s*[:：]?\s*([\d,]{3,6})\s*メートル\s*\(([^)]*)\)/.exec(H),sky=/天候\s*(晴|曇|小雨|雨|小雪|雪)/.exec(H),jump=/障害/.test(H),turf=c?(/ダート/.test(c[2])&&!/芝/.test(c[2])?'ダ':'芝'):null,
    g=Object.fromEntries([...H.matchAll(/(芝|ダート)\s*(良|稍重|重|不良)(?!\S*量)/g)].map(x=>[x[1][0],x[2]])),h2=byTag(D,'h2').map(textOf).find(x=>x&&H.includes(x)&&!/出馬表|レース結果|JRA/.test(x));
  return {day:m[1]+'-'+p(m[2])+'-'+p(m[3]),kai:+m[4],venue:m[5],code:CODE[m[5]],nichi:+m[6],no:no?+no[1]:null,start:st?p(st[1])+':'+st[2]:null,dist:c?num(c[1]):null,surf:jump?'障':turf,going:g[turf==='ダ'?'ダ':'芝']||Object.values(g)[0]||null,sky:sky?.[1]||null,lvl:levelOf(H),fresh:/新馬/.test(H),title:h2?h2.slice(0,40):null};
}
const secOf=s=>{const m=/^(?:(\d+):)?(\d{1,2}\.\d)$/.exec(String(s).trim());return m?Math.round(10*(60*(+m[1]||0)+ +m[2]))/10:null};
const sexAge=s=>{const m=/(牡|牝|せん|セン|セ|騸)\s*(\d{1,2})/.exec(s);return m?{sex:m[1]==='牡'||m[1]==='牝'?m[1]:'セ',age:+m[2]}:{sex:null,age:null}};
const body=s=>{const m=/(\d{3})\s*(?:kg)?\s*(?:\(\s*([+\-−±]?\s*\d+|[^)]*)\s*\))?/.exec(s);if(!m)return {bw:null,bd:null};const d=/^[+\-−±]?\s*\d+$/.test(m[2]||'')?+m[2].replace(/\s|±/g,'').replace('−','-'):null;return {bw:+m[1],bd:d}};
const horseId=td=>{for(const a of byTag(td,'a')){const m=/pw01dud\d\d(\d{10})/.exec(decodeURIComponent((a.attrs.href||'')+(a.attrs.onclick||'')));if(m)return m[1]}return null};
const wakuOf=s=>{const m=/枠?\s*([1-8])/.exec(s);return m?+m[1]:null};
const headOf=t=>rows(t).find(tr=>cells(tr).filter(c=>c.tag==='th').length>=5),col=(tr,re)=>cells(tr).findIndex(c=>re.test(textOf(c).replace(/\s/g,'')));
// ── 結果：1レース。rank が数字でないもの：中止・失格・取消・除外
export function parseResult(html){
  const D=parse(html),H=head(D),T=textOf(D);if(!H)throw Error(isError(html)?'ページが開けません（住所が古い）':'レースの見出しが見つかりません');
  const t=byTag(D,'table').find(x=>{const h=headOf(x);return h&&col(h,/^着順/)>=0&&col(h,/^馬名/)>=0});
  if(!t){if(/レース(?:は)?中止|競走中止となりました|開催中止|不成立/.test(T))return {...H,void:true,boats:[],wins:[]};return {...H,wait:true,boats:[],wins:[]}}
  const h=headOf(t),C={rank:col(h,/^着順/),w:col(h,/^枠/),n:col(h,/^馬番/),name:col(h,/^馬名/),sa:col(h,/^性齢/),kg:col(h,/負担重量/),j:col(h,/騎手/),time:col(h,/^タイム/),c:col(h,/通過/),a:col(h,/上り|上がり/),bw:col(h,/^馬体重/),tr:col(h,/調教師/)},boats=[];
  for(const tr of rows(t)){const c=cells(tr);if(tr===h||c.length<10)continue;const at=k=>C[k]<0||!c[C[k]]?'':textOf(c[C[k]]),n=num(at('n'));if(!n)continue;const r=/^(\d{1,2})/.exec(at('rank')),note=/取消|除外|中止|失格/.exec(at('rank'))?.[0];
    boats.push({n,w:wakuOf(at('w')),id:horseId(c[C.name]),h:umaOf(at('name')),...sexAge(at('sa')),kg:num(at('kg')),jk:hashOf(at('j')),tk:hashOf(at('tr')),rank:r?+r[1]:null,note:r?null:note||'中止',time:secOf(at('time')),c:(at('c').match(/\d+/g)||[]).map(Number),a:C.a>=0?secOf(at('a')):null,...body(at('bw'))})}
  if(boats.length<2)throw Error('結果の馬の行が見つかりません');
  const wins=[];for(const m of T.matchAll(/3連複\s*((?:\d{1,2}\s*-\s*\d{1,2}\s*-\s*\d{1,2}\s*[\d,]+\s*円(?:\s*\d+\s*番\s*人気)?\s*)+)/g))for(const w of m[1].matchAll(/(\d{1,2})\s*-\s*(\d{1,2})\s*-\s*(\d{1,2})\s*([\d,]+)\s*円/g)){const k=[+w[1],+w[2],+w[3]].sort((a,b)=>a-b).join('-');if(!wins.some(x=>x.k===k))wins.push({k,pay:num(w[4])})}
  // ほかの方式の払戻（7.0.0）：方式の名前の欄（dt）と、組と金額の行（line）
  const harai=[];for(const dl of byTag(D,'dl')){const h=SHIKI[textOf(byTag(dl,'dt')[0]||{children:[]}).normalize('NFKC').replace(/\s/g,'')];if(!h||h==='R')continue;for(const l of byClass(dl,'line')){const c=(textOf(byClass(l,'num')[0]||{children:[]}).match(/\d+/g)||[]).map(Number),y=num((/([\d,]+)\s*円?/.exec(textOf(byClass(l,'yen')[0]||{children:[]}))||[])[1]);if(c.length&&y)harai.push([h,c,y])}}
  const pays=haraiOf(harai);
  // 読み違いの見張り：1着から3着までの馬番が、払戻の組と合うか
  const top=boats.filter(b=>b.rank&&b.rank<=3).map(b=>b.n);if(wins.length&&top.length>=3&&!wins.every(w=>w.k.split('-').every(n=>top.includes(+n))))throw Error('着順と払戻の組が合いません');
  return {...H,boats,wins,...(pays.length&&(wins.length!==1||haraiOk(pays,topOf(boats)))?{pays}:{})};
}
// 1着から3着の馬番（同着のときは、3頭にならない）
export const topOf=boats=>{const T=[1,2,3].map(r=>boats.filter(b=>b.rank===r));return T.every(x=>x.length===1)?T.map(x=>x[0].n):[]};
export function resultOfK(r){
  const finish=(r.boats||[]).map(b=>({n:b.n,rank:b.rank??b.note??'—'}));if(r.wait)return {state:'待ち',finish:[]};
  if(r.void)return {state:'中止',finish};
  if(!r.wins.length)return {state:'待ち',finish};
  return {state:'確定',k:r.wins[0].k,pay:r.wins[0].pay,...(r.wins.length>1?{wins:r.wins}:{}),...(r.pays?{pays:r.pays}:{}),finish};
}
// ── 前走の1つ分：「2026年11月29日 京都 京阪杯 GIII 5着 17頭14番8番人気 騎手 57.0kg 1200芝 1:08.5 良 105 520kg 2 2 3F 34.3 勝った馬(0.3)」。人気は読まない
export function parsePast(text){
  const T=clean(text).replace(/(\d)\s+(?=(年|月|日|着|頭|番|kg|芝|ダ|障))/g,'$1').replace(/年\s+/g,'年').replace(/月\s+/g,'月'),m=/^(\d{4})年(\d{1,2})月(\d{1,2})日\s*(\S+)\s+(.*)$/.exec(T);if(!m)return null;
  const p=n=>String(n).padStart(2,'0'),R=m[5],rk=/(?:^|\s)(\d{1,2})着(?=\s)/.exec(R),out=/(?:^|\s)(中止|取消|除外|失格|出走取消|競走除外)(?=\s)/.exec(R);if(!rk&&!out)return null;const pre=R.slice(0,(rk||out).index),S=R.slice((rk||out).index),
    f=/(\d{1,2})頭/.exec(S),n=/頭\s*(\d{1,2})番/.exec(S),d=/(\d{3,4})\s*(芝|ダ|障)\S*\s*(.*)$/.exec(S),rest=d?.[3]||'',tm=/^(?:(\d):)?(\d{2}\.\d)/.exec(rest),go=/(?:^|\s)(良|稍重|重|不良)(?=\s|$)/.exec(rest),w=/(?:^|\s)(\d{3})kg/.exec(rest),a=/3F\s*(\d{2}\.\d)/.exec(rest),x=/\((-?\d+\.\d)\)\s*$/.exec(rest),kg=/(\d{2}\.\d)kg/.exec(S.slice(0,d?.index??S.length)),j=/人気\s*(.+?)\s*\d{2}\.\d\s*kg/.exec(S)||/番\s*(\D+?)\s*\d{2}\.\d\s*kg/.exec(S),
    cs=w?(rest.slice(w.index+w[0].length,a?rest.indexOf('3F',w.index):undefined).match(/\d{1,2}/g)||[]).map(Number):[],rank=rk?+rk[1]:null,here=!!CODE[m[4]];
  if(/取消|除外/.test(out?.[1]||''))return null; // 走っていない
  return {d:m[1]+'-'+p(m[2])+'-'+p(m[3]),v:here?m[4]:'他',s:d?.[2]||null,m:d?+d[1]:null,f:f?+f[1]:null,n:n?+n[1]:null,r:rank,x:x?(rank===1?-1:1)*Math.abs(+x[1]):null,t:tm&&here?Math.round(10*(60*(+tm[1]||0)+ +tm[2]))/10:null,g:go?.[1]||null,a:a&&here?+a[1]:null,c:cs.length?[cs[0],cs.at(-1)]:null,w:w?+w[1]:null,k:kg?+kg[1]:null,j:j?hashOf(j[1]):null,l:here?levelOf(pre):null};
}
// ── 出馬表：1レース
export function parseCard(html){
  const D=parse(html),H=head(D);if(!H)throw Error(isError(html)?'ページが開けません（住所が古い）':'出馬表の見出しが見つかりません');
  if(/出馬表の掲載は終了/.test(textOf(D)))return {...H,closed:true,riders:[]};
  const T=byTag(D,'table').filter(x=>{const h=headOf(x);return h&&col(h,/^馬番/)>=0&&col(h,/^前走/)>=0});if(!T.length)throw Error('出馬表の馬の表が見つかりません');
  const riders=[];
  for(const t of T){const h=headOf(t),C={w:col(h,/^枠/),n:col(h,/^馬番/),name:col(h,/^馬名/),sj:col(h,/^性齢/),bw:col(h,/^馬体重/),p:['前走','前々走','3走前','4走前'].map(k=>col(h,new RegExp('^'+k)))};
    for(const tr of rows(t)){const c=cells(tr);if(tr===h||c.length<5)continue;const at=i=>i<0||!c[i]?'':textOf(c[i]),n=num(/(?:^|\s)(\d{1,2})(?=\s|$)/.exec(at(C.n))?.[1]);if(!n||riders.some(r=>r.n===n))continue;
      const N=at(C.name),A=at(C.sj),links=byTag(c[C.name],'a'),nm=links.map(a=>textOf(a)).find(x=>/[ァ-ヴー]{2}/.test(x))||N.split(' ').find(x=>/^[ァ-ヴーヽヾ]{2,}$/.test(x))||'',wt=C.bw>=0?at(C.bw):(/(\d{3})\s*kg\s*(\([^)]*\))?/.exec(N)?.[0]||''),jk=/\d{2}\.\d\s*kg\s*(.*)$/.exec(A)?.[1]?.replace(/\s+\d{2,3}(\s*[A-Z](\s*,\s*[A-Z])*)?\s*$/,'')||'',tr1=/(?:^|\s)([^\s()]+(?:\s[^\s()]+)?)\s*\((?:栗東|美浦|[^)]{2,4})\)\s*父/.exec(N)?.[1]||'',
        gone=/出走取消|競走除外|取消|除外/.test([C.w,C.n,C.name,C.sj].map(at).join(' '));
      const past=C.p.map(i=>parsePast(at(i))).filter(Boolean),
        // 6.65.0：ブリンカー bl・所属 ts（1＝栗東、0＝美浦）・父 sr と母の父 bs（どちらも、元に戻せない印）。過去の成績表（PDF）には、父は勝ち馬の分しか書いていないので、ここから先のレースでためて学ぶ
        ts=/\((栗東|美浦)\)/.exec(N)?.[1],sr=/[)）]\s*父\s*[:：]\s*([^\s(（:：]{2,})/.exec(N)?.[1],bs=/母の父\s*[:：]\s*([^\s)）:：]{2,})/.exec(N)?.[1];
      riders.push({n,w:wakuOf(at(C.w)),id:horseId(c[C.name]),h:umaOf(nm),name:nm.replace(/^(マルチ|マルガイ|カクガイ|カクチ|マルゲ|ブリンカー着用)\s*/,'').slice(0,20),...sexAge(A),kg:num(/(\d{2}\.\d)\s*kg/.exec(A)?.[1]),jn:clean(jk).replace(/^[▲△☆◇★◆]\s*/,'').slice(0,14)||null,jk:hashOf(jk),tk:hashOf(tr1),...body(wt),...(/ブリンカー/.test(at(C.n)+' '+N)?{bl:1}:{}),...(ts?{ts:ts==='栗東'?1:0}:{}),...(sr?{sr:hashOf(sr)}:{}),...(bs?{bs:hashOf(bs)}:{}),past,...(gone?{gone:true}:{})})}}
  if(riders.length<2)throw Error('出馬表の馬の行が見つかりません');
  return {...H,riders:riders.sort((a,b)=>a.n-b.n)};
}
// 置き場所の文字（JSON）→ 成績 K・番組 C。形がこわれていたら、無いものとして扱う
const shape=(text,kind,day)=>{const j=JSON.parse(text);if(j?.format!=='keiba-'+kind||j.day!==day||!Array.isArray(j.places))throw Error('形がちがいます');return j};
export const readK=(text,day)=>shape(text,'K',day),readB=(text,day)=>shape(text,'B',day);
export const packK=(day,places)=>JSON.stringify({format:'keiba-K',day,places}),packB=(day,places)=>JSON.stringify({format:'keiba-B',day,places});
