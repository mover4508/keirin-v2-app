// 競艇（ボートレース）の読み取り（6.53.0）。通信はしない。
//  ・番組表（1日1ファイル。全国の全レースの出走表と締切時刻）と、競走成績（1日1ファイル。着順・展示タイム・スタート・天気・払戻）は、公式サイトが配っているもの
//  ・直前情報（展示タイム・風・波）と結果のページは、選んだレースだけ、締切の前と後に1回ずつ
//  読めない所は、あいまいに埋めずに「無い」とする。名前は画面に出すためだけに使い、手帳や学びには登録番号と数字だけを使う
import {parse,textOf,byTag,byClass,classes,all,cells,clean} from '../core/html.mjs';
import {haraiOf} from '../core/houshiki.mjs';
// 方式の名前 → 印（7.0.0、core/houshiki.mjs）
const SHIKI={単勝:'T',複勝:'F','2連単':'E','2連複':'Q',拡連複:'W','3連単':'S','3連複':'R'};
export const SITE='ボートレース公式サイト';
export const PLACES=['','桐生','戸田','江戸川','平和島','多摩川','浜名湖','蒲郡','常滑','津','三国','びわこ','住之江','尼崎','鳴門','丸亀','児島','宮島','徳山','下関','若松','芦屋','福岡','唐津','大村'];
export const FILES='https://www1.mbrace.or.jp/od2/',PAGES='https://www.boatrace.jp/owpc/pc/race/';
const ymd=day=>day.replace(/-/g,''),two=n=>String(n).padStart(2,'0');
export const fileURL=(kind,day)=>FILES+kind+'/'+ymd(day).slice(0,6)+'/'+kind.toLowerCase()+ymd(day).slice(2)+'.lzh';
export const pageURL=(what,code,day,no)=>PAGES+what+'?rno='+no+'&jcd='+two(code)+'&hd='+ymd(day);
const N=s=>String(s).normalize('NFKC').replace(/\r/g,''),num=x=>x==null||!/^-?\d+(\.\d+)?$/.test(String(x).trim())?null:+x;
const key=a=>[...a].map(Number).sort((x,y)=>x-y).join('-');

// ── 番組表。選手の行は桁がそろえてあり、数字どうしがくっつくことがある（モーター2連率とボート番号など）
const CARD=/^([1-6]) (\d{4})(\D+?)(\d\d)(\D{2})(\d\d)([AB][12]) *(\d+\.\d\d) *(\d+\.\d\d) *(\d+\.\d\d) *(\d+\.\d\d) *(\d{1,3}) *(\d+\.\d\d) *(\d{1,3}) *(\d+\.\d\d)(.*)$/;
export function parseB(text,day){
  const out=[];let place=null,race=null;
  for(const raw of N(text).split('\n')){
    let m;if(m=/^(\d\d)BBGN/.exec(raw)){const code=+m[1];if(!PLACES[code])throw Error('知らない場です（'+m[1]+'）');place={code,venue:PLACES[code],races:[]};out.push(place);race=null;continue}
    if(/^\d\dBEND/.test(raw)){place=race=null;continue}if(!place)continue;
    if(m=/^\s*(\d{1,2})R\s+(.+?)\s*H(\d{3,4})m\s+電話投票締切予定\s*(\d{1,2}):(\d\d)/.exec(raw)){race={no:+m[1],title:clean(m[2]).replace(/ /g,'').slice(0,20),fixed:/進入固定/.test(raw),dist:+m[3],close:two(m[4])+':'+m[5],riders:[]};place.races.push(race);continue}
    if(m=/第 *(\d+)日/.exec(raw))place.day??=+m[1];
    if(race&&(m=CARD.exec(raw.replace(/\s+$/,''))))race.riders.push({n:+m[1],code:m[2],name:m[3].replace(/\s+/g,' ').trim(),age:+m[4],from:m[5].trim(),w:+m[6],cls:m[7],win:+m[8],q2:+m[9],lwin:+m[10],lq2:+m[11],mo:+m[12],m2:+m[13],bo:+m[14],b2:+m[15],ks:(m[16].slice(1,13).match(/[1-6]/g)||[]).map(Number),...(kj=>kj?{kj}:{})((m[16].slice(1,13).match(/[A-Z]/g)||[]).join(''))});
  }
  for(const p of out)p.races=p.races.filter(r=>r.riders.length>=4&&new Set(r.riders.map(x=>x.n)).size===r.riders.length);
  const n=out.reduce((a,p)=>a+p.races.length,0);if(!n)throw Error('番組表のレースが見つかりません');
  return {day,places:out.filter(p=>p.races.length),n};
}
// ── 競走成績
// レースのタイム「1.47.6」→ 秒（6.61.0）
const sec=x=>{const m=/^(\d)\.(\d\d)\.(\d)$/.exec(x||'');return m?+(60*m[1]+ +m[2]+m[3]/10).toFixed(1):null};
const BOAT=/^\s{1,4}(\S{1,3})\s+([1-6])\s+(\d{4})\s+(\D+?)\s+(\d{1,3})\s+(\d{1,3})\s+(\S+)\s+(\S+)\s+(\S+)(?:\s+(\S+))?/;
export function parseK(text,day){
  const out=[];let place=null,race=null,kind='';
  for(const raw of N(text).split('\n')){
    let m;if(m=/^(\d\d)KBGN/.exec(raw)){const code=+m[1];if(!PLACES[code])throw Error('知らない場です（'+m[1]+'）');place={code,venue:PLACES[code],races:[]};out.push(place);race=null;continue}
    if(/^\d\dKEND/.test(raw)){place=race=null;continue}if(!place)continue;
    if(m=/^\s*(\d{1,2})R\s+.*H(\d{3,4})m\s*(.*)$/.exec(raw)){const w=/^(\S+)\s+風\s*(\D*?)\s*(\d+)m\s+波\s*(\d+)cm/.exec(m[3])||[];race={no:+m[1],dist:+m[2],sky:w[1]||null,dir:w[2]?.trim()||null,wind:num(w[3]),wave:num(w[4]),boats:[],wins:[],harai:[],void:false};place.races.push(race);kind='';continue}
    if(!race)continue;
    if(/不成立|中止/.test(raw)&&!BOAT.test(raw)){if(/3連複|レース|^\s*(不成立|中止)/.test(raw))race.void=true;continue}
    if(m=BOAT.exec(raw)){const rank=/^0?[1-6]$/.test(m[1])?+m[1]:null,st=/^(F?)(\d?\.\d\d)$/.exec(m[9]);race.boats.push({n:+m[2],code:m[3],rank,note:rank?null:m[1],ex:num(m[7]),course:/^[1-6]$/.test(m[8])?+m[8]:null,st:st?(st[1]?-1:1)*+st[2]:null,t:sec(m[10])});continue}
    // 払戻：全部の方式（7.0.0）。拡連複の2つ目からと、同着のときは、組だけの行が続く
    if((m=/^\s+(単勝|複勝|2連単|2連複|拡連複|3連単|3連複)(.*)$/.exec(raw))&&(kind=m[1])||kind&&(m=[0,0,raw])&&/^\s+[1-6][-\s]/.test(raw)){
      const h=SHIKI[kind];for(const g of (' '+m[2]).matchAll(h==='T'||h==='F'?/\s([1-6])\s+(\d{3,})/g:/\s([1-6](?:-[1-6]){1,2})\s+(\d{3,})/g)){const c=g[1].split('-').map(Number);if(h==='R'){if(c.length===3)race.wins.push({k:key(c),pay:+g[2]})}else race.harai.push([h,c,+g[2]])}}
  }
  const n=out.reduce((a,p)=>a+p.races.filter(r=>r.boats.length).length,0);if(!n)throw Error('競走成績のレースが見つかりません');
  return {day,places:out,n};
}
// 競走成績の1レース → 本体が受け取る結果の形
export function resultK(r){
  const finish=r.boats.map(b=>({n:b.n,rank:b.rank??b.note??'—'}));
  if(r.void)return {state:'中止',finish};
  if(!r.wins.length)return {state:'待ち',finish};
  const pays=haraiOf(r.harai);return {state:'確定',k:r.wins[0].k,pay:r.wins[0].pay,...(r.wins.length>1?{wins:r.wins}:{}),...(pays.length?{pays}:{}),finish};
}
// その日の、その場の、前のレースまでの結果（6.65.0）：登録番号 → [レース番号, 進入コース, スタート, 着順（1〜6。事故などは7）]。いちばん近い1走
//  学ぶときに使う。本番では、同じことが直前情報のページの「前走成績」の欄に書いてある（parseInfo の pr）
export function maeOf(place,no){const M=new Map();for(const r of [...(place?.races||[])].sort((a,b)=>a.no-b.no)){if(r.no>=no)break;for(const b of r.boats)M.set(b.code,[r.no,b.course||b.n,b.st,b.rank??7])}return M}
// きょうの1走目の大敗：6着＝1、事故・失格など＝2、ほかは0
export const taihai=x=>x?(x[3]>=7?2:x[3]===6?1:0):0;
// ── 直前情報のページ：展示タイム・チルト・風・波。艇の色の印（is-boatColor1〜6）で行を見分ける
//  6.64.0：調整した重さ（adj）・新しいプロペラ（pera）・替えた部品（buhin）も読む。どれも、公式の競走成績のファイルには書いていないので、見に行ったレースの分を自分でためて学ぶ（tyokuOf、manabi.mjs）
const colorOf=n=>{for(const c of classes(n)){const m=/^is-boatColor([1-6])$/.exec(c);if(m)return +m[1]}return null};
export function parseInfo(html){
  const D=parse(html),out={ex:{},tilt:{},st:{},course:{},adj:{},pera:{},buhin:{},pr:{},wind:null,wave:null,sky:null,temp:null},T=textOf(D);
  if(/データがありません|該当するレースが/.test(T)&&!/展示/.test(T))return {...out,none:true};
  for(const b of byTag(D,'tbody')){const c=all(b,x=>x.tag==='td'&&colorOf(x))[0],n=c&&colorOf(c);if(!n||out.ex[n]!==undefined)continue;const L=byTag(b,'td').map(textOf),i=L.findIndex(x=>/^\d{2}\.\dkg$/.test(x)),e=L.slice(Math.max(0,i)).find(x=>/^[5-8]\.\d\d$/.test(x)),t=L.slice(Math.max(0,i)).find(x=>/^-?\d\.\d$/.test(x));if(i<0&&!e)continue;out.ex[n]=e?+e:null;out.tilt[n]=t!=null?+t:null;
    // きょうの前走成績（6.65.0）：R・進入・ST・着順。1走目の人は空。6.64.0までは、このページに書いてあるのに読んでいなかった
    {const at=k=>{const j=L.indexOf(k);return j>=0?(L[j+1]||'').trim():''},r=num(at('R')),k=at('着順').normalize('NFKC');if(r&&k){const s=/^(F?)(\d?\.\d\d)$/.exec(at('ST'));out.pr[n]=[r,num(at('進入')),s?(s[1]?-1:1)*+s[2]:null,/^[1-6]$/.test(k)?+k:7]}}
    // 列の並び：体重・展示タイム・チルト・プロペラ・部品交換……調整した重さ
    if(i>=0&&L.length>=i+6){const a=L.slice(i+5).find(x=>/^\d\.\d$/.test(x)),b=L[i+4].split(' ').map(x=>x.replace(/[^ァ-ヶー一-龠]/g,'')).filter(x=>x&&x.length<=8).slice(0,8);if(a!=null)out.adj[n]=+a;if(/新/.test(L[i+3]))out.pera[n]=1;if(b.length)out.buhin[n]=b}}
  // スタート展示：上から、進入の順
  {let k=0;for(const x of byClass(D,'table1_boatImage1')){const a=byClass(x,'table1_boatImage1Number')[0],t=byClass(x,'table1_boatImage1Time')[0],n=a&&num(textOf(a));if(!n)continue;out.course[n]=++k;const m=/^(F?)(\d?\.\d\d)$/.exec(t?textOf(t):'');if(m)out.st[n]=(m[1]?-1:1)*+m[2]}}
  const W=byClass(D,'weather1')[0]?textOf(byClass(D,'weather1')[0]):T,g=re=>num(re.exec(W)?.[1]);out.wind=g(/風速\s*(\d+)\s*m/);out.wave=g(/波高\s*(\d+)\s*cm/);out.temp=g(/気温\s*(-?[\d.]+)/);out.water=g(/水温\s*(-?[\d.]+)/);{const w=byClass(D,'weather1')[0],no=re=>{if(!w)return null;for(const x of all(w,z=>classes(z).some(c=>re.test(c))))for(const c of classes(x)){const m=re.exec(c);if(m)return +m[1]}return null};out.wdir=no(/^is-wind(\d{1,2})$/);out.vdir=no(/^is-direction(\d{1,2})$/)}out.anti=/安定板使用/.test(T)?1:null;out.sky=/(晴|曇り|曇|雨|雪|霧)/.exec(W.replace(/天候/g,''))?.[1]?.replace('曇り','曇')||null;
  const have=Object.values(out.ex).filter(x=>x!=null).length;if(!Object.keys(out.ex).length)throw Error('直前情報の選手の表が見つかりません');
  return {...out,ready:have>=3};
}
// 直前情報のうち、ためて学ぶ分だけ（番号・数字と、部品の名前。選手の名前は入れない）。1つも無ければ null
export function tyokuOf(info){if(!info)return null;const o={};for(const [k,f] of [['t','tilt'],['s','st'],['c','course'],['e','ex'],['a','adj'],['p','pera'],['b','buhin'],['q','pr'],['l','lap'],['m','mawari'],['z','choku']]){const v=Object.fromEntries(Object.entries(info[f]||{}).filter(([,x])=>x!=null));if(Object.keys(v).length)o[k]=v}for(const [k,f] of [['w','wind'],['v','wave'],['g','temp'],['h','water'],['d','wdir'],['n','vdir'],['i','anti']])if(info[f]!=null)o[k]=info[f];return o.e||o.s?o:null}
// ── オリジナル展示（6.65.0）：各場がはかっている、一周・まわり足・直線のタイム。公式の映像サービス「ボートキャスト」が、1レース1つの小さな表で配っている
//  ・決まり（サイトポリシー、12/29に確かめた）：ボートレース公式と同じ運営で、同じ決まり。大量のアクセスなどで運営のじゃまをすることと、許可のない転載を禁じている。機械で読むことを禁じる文は無い。機械で読む決まり（robots.txt）は、毎日スマホが確かめる
//  ・表の形：1行目「data=」、2行目「状態（1＝はかり終わった）と項目の数」、3行目に項目の名前（3列目から）、4行目から1号艇〜6号艇。区切りはタブ
//  ・場によって項目がちがう（桐生は半周、住之江・尼崎・徳山は直線なし、江戸川は無し）。まわり足のはかり方も場ごとにちがうので、くらべるのは、同じレースの中だけ
export const CAST='https://race.boatcast.jp/txt/',NO_CAST=new Set([3]);
export const oritenURL=(code,day,no)=>CAST+two(code)+'/bc_oriten_'+ymd(day)+'_'+two(code)+'_'+two(no)+'.txt';
const ITEM=[['lap',/一周|半周/],['mawari',/まわり|回り|周り/],['choku',/直線/]];
export function parseOriten(text){
  const L=String(text).replace(/\r/g,'').split('\n'),out={lap:{},mawari:{},choku:{}};if(!/^\s*data=/.test(L[0]||''))throw Error('オリジナル展示の表の形が、決まりとちがいます');
  const rows=(L[0].replace(/^\s*data=/,'').trim()?[L[0].replace(/^\s*data=/,''),...L.slice(1)]:L.slice(1)).filter(x=>x.trim()).map(x=>x.split('\t').map(y=>N(y).trim()));
  if(!rows.length||rows[0][0]!=='1')return null;const names=(rows[1]||[]).map(x=>x.replace(/\s/g,'')),col=ITEM.map(([k,re])=>[k,names.findIndex((x,i)=>i>=2&&re.test(x))]).filter(([,i])=>i>=2);if(!col.length)throw Error('オリジナル展示の項目の名前が見つかりません');
  rows.slice(2,8).forEach((r,i)=>{const n=/^[1-6]$/.test(r[0])?+r[0]:i+1;for(const [k,c] of col){const v=num(r[c]);if(v!=null&&v>2&&v<90)out[k][n]=v}});
  return ITEM.some(([k])=>Object.keys(out[k]).length>=3)?out:null;
}
// ── 結果のページ：着順と、3連複の払戻
export function parseResult(html){
  const D=parse(html),T=textOf(D),finish=[],wins=[],harai=[];
  for(const tr of byTag(D,'tr')){const c=cells(tr);if(c.length<3)continue;const n=c.map(colorOf).find(Boolean),r=textOf(c[0]);if(n&&/^([1-6]|[FLKS欠転落沈不失妨エ][^ ]?)$/.test(r)&&!finish.some(f=>f.n===n))finish.push({n,rank:/^[1-6]$/.test(r)?+r:r})}
  for(const b of byTag(D,'tbody'))if(byTag(b,'td').some(x=>textOf(x)==='3連複'))for(const tr of byTag(b,'tr')){const L=byClass(tr,'numberSet1_number').map(x=>num(textOf(x))).filter(Boolean),p=/[¥\\]\s*([\d,]+)/.exec(textOf(tr));if(L.length===3&&p)wins.push({k:key(L),pay:+p[1].replace(/,/g,'')})}
  // ほかの方式の払戻（7.0.0）：3連複と同じ形の、方式ごとの小さな表
  for(const b of byTag(D,'tbody')){const h=SHIKI[byTag(b,'td').map(x=>textOf(x).normalize('NFKC')).find(x=>SHIKI[x])];if(!h||h==='R')continue;for(const tr of byTag(b,'tr')){const L=byClass(tr,'numberSet1_number').map(x=>num(textOf(x))).filter(Boolean),p=/[¥\\]\s*([\d,]+)/.exec(textOf(tr));if(L.length&&p)harai.push([h,L,+p[1].replace(/,/g,'')])}}
  const pays=haraiOf(harai);if(wins.length)return {state:'確定',k:wins[0].k,pay:wins[0].pay,...(wins.length>1?{wins}:{}),...(pays.length?{pays}:{}),finish};
  if(/レース不成立|レース中止|開催中止|発売中止/.test(T))return {state:'中止',finish};
  return {state:'待ち',finish:[]};
}
// 機械で読んでよい場所か（robots.txt）。いちばん長く合う決まりに従う。書いていなければ、よい
export function allowed(robots,path){
  const G=[];let g=null,last='';for(const raw of String(robots||'').split(/\r?\n/)){const l=raw.replace(/#.*/,'').trim(),m=/^([A-Za-z-]+)\s*:\s*(.*)$/.exec(l);if(!m)continue;const k=m[1].toLowerCase();if(k==='user-agent'){if(last!=='user-agent'){g={who:[],rule:[]};G.push(g)}g.who.push(m[2].toLowerCase())}else if(g&&(k==='disallow'||k==='allow')&&m[2])g.rule.push([k==='allow',m[2]]);last=k}
  let best=[true,0];for(const [ok,p] of G.filter(x=>x.who.includes('*')).flatMap(x=>x.rule)){const re=new RegExp('^'+p.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*').replace(/\\\$$/,'$'));if(re.test(path)&&(p.length>best[1]||p.length===best[1]&&ok))best=[ok,p.length]}
  return best[0];
}
