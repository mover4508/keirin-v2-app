// 地方競馬の読み取り（6.68.0）：楽天競馬（スマホ用のページ）の、その日の開催・出馬表・レース結果。通信はしない（段取りは toru.mjs）。
//  ・オッズ・人気・みんなの予想は、ページにあっても読み取らない（予想に市場を入れない決まり）
//  ・馬は公式の番号、騎手と調教師は名前を元に戻せない形（印）にして、手帳に使う。画面に出す名前は、その日の出馬表の分だけ。馬主・生産牧場は読まない
import {parse,byTag,all,kids,hasClass,textOf,clean} from '../core/html.mjs';
import {hashOf,levelOf,topOf} from '../keiba/yomi.mjs';
import {haraiOf,haraiOk} from '../core/houshiki.mjs';
// 方式の名前 → 印（7.0.0、core/houshiki.mjs）。枠複・枠単は使わない
const SHIKI={単勝:'T',複勝:'F',馬複:'Q',馬連:'Q',馬単:'E',ワイド:'W',三連単:'S','3連単':'S'};
export {allowed} from '../fune/yomi.mjs';
export {resultOfK} from '../keiba/yomi.mjs';
export const SITE='楽天競馬',HOST='keiba.rakuten.co.jp';
export const PLACES={'0304':'帯広','3601':'門別','1006':'盛岡','1106':'水沢','1813':'浦和','1914':'船橋','2015':'大井','2135':'川崎','2218':'金沢','2320':'笠松','2433':'名古屋','2726':'園田','2826':'姫路','3129':'高知','3230':'佐賀'};
const p2=n=>String(n).padStart(2,'0'),num=x=>{const v=parseFloat(String(x??'').replace(/,/g,''));return Number.isFinite(v)?v:null};
const secOf=s=>{const m=/(?:(\d+):)?(\d{1,2}\.\d)/.exec(String(s));return m?Math.round(10*(60*(+m[1]||0)+ +m[2]))/10:null},venueOf=s=>s.replace(/^帯広ば$|^帯ば$|^ばんえい$/,'帯広');
// 住所：日付8桁＋場4桁＋回2桁＋日2桁＋レース2桁。その日の一覧は、うしろの10桁が0
export const dayURL=day=>'/race_card/list/RACEID/'+day.replace(/-/g,'')+'0000000000',cardURL=(id,no)=>'/race_card/list/RACEID/'+id+p2(no),resultURL=(id,no)=>'/race_performance/list/RACEID/'+id+p2(no);
const byId=(D,id)=>all(D,x=>x.attrs.id===id)[0]||null,idsIn=n=>n?byTag(n,'a').map(a=>/RACEID\/(\d{18})/.exec(a.attrs.href||'')?.[1]).filter(Boolean):[];
// 直近の発走状況：場ごとの、次のレースの番号と時刻（どのページにも付いている）。中止なら stop
export function jokyo(html){const D=typeof html==='string'?parse(html):html,out={};for(const tr of byTag(D,'tr')){const c=kids(tr,['th','td']);if(c.length!==2||c[0].tag!=='th'||!hasClass(c[0],'new'))continue;const T=textOf(c[1]),m=/(\d{1,2})\s*レース\s*(\d{1,2}):(\d{2})/.exec(T);out[venueOf(textOf(c[0]).replace(/\s/g,''))]={...(m?{no:+m[1],start:p2(m[2])+':'+m[3]}:{}),...(/中止|取り?やめ|取止/.test(T)?{stop:true}:{})}}return out}
// その日の開催：場ごとの番号（16桁）
export function parseDay(html,day){
  const D=parse(html),P=byId(D,'racePlace'),d=day.replace(/-/g,''),m=new Map();if(!P&&!/開催(は|が)?(ありません|ない|なし)/.test(textOf(D)))throw Error('開催の一覧の形がちがいます');
  for(const id of idsIn(P))if(id.startsWith(d)&&PLACES[id.slice(8,12)])m.set(id.slice(8,12),{id:id.slice(0,16),code:id.slice(8,12),venue:PLACES[id.slice(8,12)]});return {day,places:[...m.values()],now:jokyo(D)};
}
// クラス：レースの名前から（全角も半角も）。わからなければ「一般」
export function clsOf(s){const T=clean(s);if(/重賞|Jpn|\bG[1-3I]|\((S|M|H|P|K|N|T)?(I{1,3}|[1-3])\)/i.test(T))return '重賞';const m=/([ABC])\s*([1-4])/.exec(T);if(m)return m[1]+m[2];const n=/(?:^|\s)([ABC])(?=級|クラス|[一二三四五六七八九十]|\s|$)/.exec(T);if(n)return n[1];if(/オープン|\bOP\b/.test(T))return 'オープン';const y=/([23])\s*歳(?!以?上)/.exec(T);return y?y[1]+'歳':'一般'}
// 表の上の部分。D：ページの木
export function head(D){
  const h=byId(D,'headline'),st=all(D,x=>hasClass(x,'raceStatus'))[0];if(!h||!st)return null;const H=textOf(h),S=textOf(st),m=/(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日\s*第\s*(\d+)\s*回\s*(\S+?)\s*競馬\s*第\s*(\d+)\s*日/.exec(H),no=/(\d{1,2})\s*R/.exec(textOf(all(h,x=>hasClass(x,'number'))[0]||h)),name=clean(textOf(all(h,x=>hasClass(x,'raceName'))[0])).slice(0,40);if(!m||!no)return null;
  const venue=venueOf(m[5]),code=Object.keys(PLACES).find(c=>PLACES[c]===venue)||null,c=/(ダ|芝|障)\s*([\d,]+)\s*m\s*(?:\(([^)]*)\))?/.exec(S),t=/発走時刻\s*(\d{1,2}):(\d{2})/.exec(S),sky=/天候\s*:\s*(\S+)/.exec(S)?.[1]||null,g=/(?:ダ|芝)\s*:\s*(良|稍重|稍|重|不良|不|[\d.]+\s*%?)/.exec(S)?.[1]||null,ban=venue==='帯広',start=t?p2(t[1])+':'+t[2]:null;
  // 投票の締切は、発走の2分前（サイトの注意書き）
  const close=start?(x=>p2(Math.floor(x/60))+':'+p2(x%60))((+t[1])*60+ +t[2]-2):null;
  return {day:m[1]+'-'+p2(m[2])+'-'+p2(m[3]),code,venue,kai:+m[4],nichi:+m[6],no:+no[1],start,close,title:name||null,cls:clsOf(name),surf:c?c[1]:null,dist:c?num(c[2]):null,...(/内/.test(c?.[3]||'')?{io:'内'}:/外/.test(c?.[3]||'')?{io:'外'}:{}),going:babaMei(g),sky,ban,...(/レース中止|開催中止|取り?やめ|不成立/.test(H+S)?{void:true}:{})};
}
// 馬場：良・稍・重・不 → 良・稍重・重・不良。ばんえいは、水分の割合（%）を軽い・ふつう・重いに分ける（2.5%以上は軽く、そりがすべる）
const babaMei=g=>!g?null:/^[\d.]/.test(g)?(parseFloat(g)>=2.5?'水分多め':parseFloat(g)<1.2?'水分少なめ':'水分ふつう'):{良:'良',稍:'稍重',稍重:'稍重',重:'重',不:'不良',不良:'不良'}[g]||null;
const sexAge=s=>{const m=/(牡|牝|せん|セン|セ|騸)\s*(\d{1,2})/.exec(s);return m?{sex:m[1]==='牡'||m[1]==='牝'?m[1]:'セ',age:+m[2]}:{sex:null,age:null}},GEN=/^[▲△☆◇★◆▼▽]+/,kisyu=s=>{const n=clean(s).replace(/\s/g,'');return {jn:n.replace(GEN,'').slice(0,14)||null,jk:hashOf(n.replace(GEN,'')),...(GEN.test(n)?{gen:1}:{})}};
const horseId=n=>{for(const a of byTag(n,'a')){const m=/HORSEID\/(\d{6,12})/.exec(a.attrs.href||'');if(m)return m[1]}return null};
// 中の文字を、改行（<br>）ごとに分ける
const lines=n=>{let s='';const go=x=>{for(const c of x.children||[]){if(typeof c==='string')s+=c.replace(/\s+/g,' ');else if(c.tag==='br')s+='\n';else if(!['script','style'].includes(c.tag)){go(c);if(['div','p','li','tr'].includes(c.tag))s+='\n'}}};go(n);return s.split('\n').map(x=>clean(x)).filter(Boolean)};
// ── 前の走り1つ分：「11 重 13頭 過去映像 大井 26.11.30 レース名 クラス 外1200右ダ 12人 騎手 54.0 1:15.9 (3.3) 38.0 475k 9番 12-12 勝った馬」。人気は読まない。取消・除外（走っていない）は null
export function parsePast(td){
  const T=textOf(td),d=/(J?)([^\s\d]+?)\s+(\d{2})\.(\d{2})\.(\d{2})(?=\s)/.exec(T);if(!d)return null;const pl=clean(textOf(all(td,x=>hasClass(x,'place'))[0]||{tag:'x',attrs:{},children:[]})),r=/^(\d{1,2})$/.exec(pl);if(!r&&/取消|除外/.test(pl+T.slice(0,8)))return null;
  const rest=T.slice(d.index+d[0].length),c=/(?:^|\s)(内|外)?\s*(\d{3,4})\s*(?:右|左|直)*\s*(ダ|芝|障)/.exec(rest);if(!c)return null;const Z=rest.slice(c.index+c[0].length),kg=/(?:-|\d{1,2})人\s+(\S+(?:\s\S+)?)\s+(\d{2,4}(?:\.\d)?)(?=\s|$)/.exec(Z),tm=/(?:(\d{1,2}):)?(\d{1,2}\.\d)\s*\((\d+\.\d)\)/.exec(Z),A=tm?Z.slice(tm.index+tm[0].length):Z,a=/^\s*(\d{2}\.\d)(?=\s)/.exec(A),w=/(\d{3,4})k/.exec(A),n=/(\d{1,2})番/.exec(A)||/(\d{1,2})番/.exec(Z),cs=/(?:^|\s)(\d{1,2}(?:-\d{1,2})+)(?=\s|$)/.exec(A),st=/^(?:\S+\s+)?(良|稍|重|不)(?=\s)/.exec(T),f=/(\d{1,2})頭/.exec(T),jra=d[1]==='J',id=byTag(td,'a').map(x=>/RACEID\/(\d{8})(\d{2})0{6}(\d{2})/.exec(x.attrs.href||'')).find(Boolean),rank=r?+r[1]:null,x=tm?+tm[3]:null,nm=rest.slice(0,c.index);
  return {d:'20'+d[3]+'-'+d[4]+'-'+d[5],v:venueOf(d[2]),...(jra?{jra:1}:{}),...(id?{no:+id[3]}:{}),l:jra?levelOf(nm):clsOf(nm),s:c[3],m:+c[2],...(c[1]?{io:c[1]}:{}),f:f?+f[1]:null,n:n?+n[1]:null,r:rank,x:x==null||rank==null?null:rank===1?-x:x,t:tm?Math.round(10*(60*(+tm[1]||0)+ +tm[2]))/10:null,g:st?babaMei(st[1]):null,a:a?+a[1]:null,c:cs?(L=>[L[0],L.at(-1)])(cs[1].split('-').map(Number)):null,w:w?+w[1]:null,k:kg?+kg[2]:null,j:kg?kisyu(kg[1]).jk:null};
}
// これまでの着順の数：[1着, 2着, 3着, 着外] が、全成績・この競馬場・この距離・このコースの順に4つ
const kazu=td=>all(td,x=>hasClass(x,'textSet')).map(x=>(textOf(x).match(/\d+/g)||[]).map(Number)).map(L=>L.length===4?L:null);
// ── 出馬表：1レース
export function parseCard(html){
  const D=parse(html),H=head(D);if(!H)throw Error('出馬表の見出しが見つかりません');const nos=[...new Set([...idsIn(byId(D,'raceNumber')).filter(id=>id.slice(0,12)===H.day.replace(/-/g,'')+H.code).map(id=>+id.slice(16)),H.no])].filter(n=>n>0).sort((a,b)=>a-b),base={...H,nos,now:jokyo(D)};
  const T=byTag(D,'table').find(t=>t.attrs['aria-label']==='出馬表'||kids(kids(t,'thead')[0]||t,'tr').some(tr=>/父馬.*馬名/.test(textOf(tr))));if(!T){if(H.void)return {...base,closed:true,riders:[]};throw Error('出馬表の馬の表が見つかりません')}
  const riders=[];let waku=null;
  for(const tr of byTag(T,'tr').filter(x=>/(^|\s)box\d/.test(x.attrs.class||''))){const c=k=>kids(tr,['td','th']).find(x=>hasClass(x,k)),w=c('position');if(w)waku=num(textOf(w));const n=num(textOf(c('number')||tr)),name=c('name'),prof=c('profile');if(!n||!name||!prof||riders.some(r=>r.n===n))continue;
    const P=lines(prof),L=byTag(prof,'a').find(a=>/JOCKEYID/.test(a.attrs.href||'')),ki=L?textOf(L):P[3]||'',kg=P.map(x=>/^(\d{2,4}(?:\.\d)?)$/.exec(x)?.[1]).find(Boolean),tr1=P.filter(x=>!/%|^[(（【]|^\d/.test(x)).at(-1)||'',bw=lines(c('weightDistance')||{children:[]}),gone=/出走取消|競走除外|取消|除外/.test(textOf(tr).slice(0,400));
    const past=kids(tr,'td').filter(x=>hasClass(x,'race')).map(parsePast).filter(Boolean),oc=c('orderCourse'),R=oc?kazu(oc):[],aff=/[(（]([^()（）]{1,8})[)）]/.exec(P.join(' '))?.[1]?.replace(/\s/g,'')||null;
    riders.push({n,w:waku,h:horseId(name),name:clean(textOf(all(name,x=>hasClass(x,'mainHorse'))[0]||byTag(name,'a')[0]||name)).slice(0,20),...sexAge(P[0]||''),kg:num(kg),...kisyu(ki),tk:hashOf(tr1),...(aff?{sz:aff}:{}),bw:/^\d{3,4}$/.test(bw[0]||'')?+bw[0]:null,bd:/^[+\-−±]?\s*\d+$/.test(bw[1]||'')?+bw[1].replace(/\s|±/g,'').replace('−','-'):null,...(R.some(Boolean)?{rec:{a:R[0]||null,v:R[1]||null,m:R[2]||null}}:{}),past,...(gone?{gone:true}:{})})}
  if(riders.length<2)throw Error('出馬表の馬の行が見つかりません');return {...base,riders:riders.sort((a,b)=>a.n-b.n)};
}
// ── 結果：1レース。1頭ごとに、小さな表が2つずつ並ぶ（着順・枠・馬番・馬名／重さ・馬体重・騎手・タイム・上がり・調教師）
export function parseResult(html){
  const D=parse(html),H=head(D);if(!H)throw Error('レースの見出しが見つかりません');const S=byId(D,'tabSecond'),base={...H};
  const boats=[];for(const div of S?kids(S,'div'):[]){const t=byTag(div,'table')[0],tr=t&&byTag(t,'tr').find(x=>/(^|\s)box\d/.test(x.attrs.class||''));if(!tr)continue;const c=kids(tr,'td'),r=clean(textOf(c[0])),n=num(textOf(c[2]));if(!n)continue;const V={};
    for(const u of byTag(div,'table').slice(1)){let hs=null;for(const q of byTag(u,'tr')){const th=kids(q,'th').map(x=>textOf(x).replace(/\s/g,''));if(th.length)hs=th;else if(hs)kids(q,'td').forEach((x,i)=>{if(hs[i])V[hs[i].replace(/\(.*/,'')]=x})}}
    const g=k=>V[k]?lines(V[k]):[],bw=g('馬体重'),rk=/^(\d{1,2})$/.exec(r),note=/取消|除外|中止|失格/.exec(r)?.[0]||null;
    boats.push({n,w:num(textOf(c[1])),h:horseId(c[3]||tr),...sexAge(g('性齢')[0]||''),kg:num(g('負担重量')[0]),jk:kisyu(g('騎手名')[0]||'').jk,tk:hashOf(g('調教師')[0]||''),rank:rk?+rk[1]:null,note:rk?null:note||'中止',time:secOf(g('タイム')[0]||''),c:null,a:(x=>/^\d{2}\.\d$/.test(x)?+x:null)(g('上がり')[0]||''),bw:/^\d{3,4}$/.test(bw[0]||'')?+bw[0]:null,bd:(m=>m?+m[1].replace(/\s|±/g,'').replace('−','-'):null)(/([+\-−±]?\s*\d+)/.exec(bw[1]||''))})}
  if(!boats.length){if(H.void||/中止|取り?やめ|不成立/.test(textOf(S||D).slice(0,3000)))return {...base,void:true,boats:[],wins:[]};return {...base,wait:true,boats:[],wins:[]}}
  // 払戻：三連複の行（同着のときは、2つ以上）
  const wins=[];for(const tr of byTag(D,'tr')){const th=kids(tr,'th')[0];if(!th||!/^(三|3)連複$/.test(textOf(th).replace(/\s/g,'')))continue;const c=kids(tr,'td'),k=lines(c[0]||{children:[]}),m=lines(c[1]||{children:[]});k.forEach((x,i)=>{const q=/^(\d{1,2})\s*-\s*(\d{1,2})\s*-\s*(\d{1,2})$/.exec(x),pay=num(/([\d,]+)\s*円/.exec(m[i]||'')?.[1]);if(q&&pay){const key=[+q[1],+q[2],+q[3]].sort((a,b)=>a-b).join('-');if(!wins.some(w=>w.k===key))wins.push({k:key,pay})}})}
  // ほかの方式の払戻（7.0.0）
  const harai=[];for(const tr of byTag(D,'tr')){const th=kids(tr,'th')[0],h=th&&SHIKI[textOf(th).normalize('NFKC').replace(/\s/g,'')];if(!h)continue;const c=kids(tr,'td'),k=lines(c[0]||{children:[]}),m=lines(c[1]||{children:[]});k.forEach((x,i)=>{const y=num(/([\d,]+)\s*円/.exec(m[i]||'')?.[1]);if(/^\d{1,2}(\s*-\s*\d{1,2})*$/.test(x)&&y)harai.push([h,x.split('-').map(Number),y])})}
  const pays=haraiOf(harai);
  if(!wins.length&&!boats.some(b=>b.rank))return {...base,wait:true,boats:[],wins:[]};
  // 読み違いの見張り：1着から3着までの馬番が、払戻の組と合うか
  const top=boats.filter(b=>b.rank&&b.rank<=3).map(b=>b.n);if(wins.length&&top.length>=3&&!wins.every(w=>w.k.split('-').every(n=>top.includes(+n))))throw Error('着順と払戻の組が合いません');
  return {...base,boats,wins,...(pays.length&&(wins.length!==1||haraiOk(pays,topOf(boats)))?{pays}:{})};
}
// 置き場所の文字（JSON）→ 成績 K・出馬表 B。形がこわれていたら、無いものとして扱う
const shape=(text,kind,day)=>{const j=JSON.parse(text);if(j?.format!=='chihou-'+kind||j.day!==day||!Array.isArray(j.places))throw Error('形がちがいます');return j};
export const readK=(text,day)=>shape(text,'K',day),readB=(text,day)=>shape(text,'B',day);
export const packK=(day,places)=>JSON.stringify({format:'chihou-K',day,places}),packB=(day,places)=>JSON.stringify({format:'chihou-B',day,places});
