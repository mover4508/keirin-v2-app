// 画面の部品（6.16.0）：どのタブでも同じ形で使う小さな部品と、数字・時刻の書き方。
export const $=s=>document.querySelector(s);
export const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
import {kyogi} from './kyogi.mjs';
export const add=(parent,...kids)=>{for(const k of kids)if(k!=null)parent.append(k);return parent};
export const pct=(x,d=1)=>x==null||!Number.isFinite(x)?'—':(100*x).toFixed(d)+'％';
export const num=v=>Math.round(v).toLocaleString('ja-JP');
export const yen=v=>num(v)+'円';
export const signed=v=>(v>=0?'+':'−')+num(Math.abs(v))+'円';
export const hm=iso=>iso?new Date(Date.parse(iso)+9*3600e3).toISOString().slice(11,16):'—';
export const jstDay=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString().slice(0,10);
export const md=day=>{const d=new Date(day+'T00:00:00Z');return (d.getUTCMonth()+1)+'月'+d.getUTCDate()+'日（'+'日月火水木金土'[d.getUTCDay()]+'）'};
export const ago=min=>min<60?min+'分':Math.floor(min/60)+'時間'+(min%60?min%60+'分':'');
// 実際に買ったレース（Ver.5以降・買い目あり・結果あり）の集計
export function tally(list){const x={n:0,hit:0,stake:0,back:0};for(const v of list){if(v.source!=='v5'||!v.tickets.length||!['的中','不的中'].includes(v.status))continue;x.n++;x.hit+=v.status==='的中'?1:0;x.stake+=v.stake;x.back+=v.back}x.net=x.back-x.stake;return x}
// 締切前の買い目が無いとき、いま何をしているか（6.64.1）。「終わりました」は、これから決めるレースも、結果待ちも無いときだけ
//  hour：いまの時（日本時間）。朝の8時より前は、まだ開催を調べる時刻ではない
export const zenIma=(r,hour=12)=>{const P=r.plan||{},N=P.next,T=r.today;return !r.on?'自動取得は切':P.rest?hm(P.rest)+'まで休み':P.study?'過去の成績を\u200b学んでいます':N?.at?'次の予想は '+hm(N.at):N?'このあとも\u200b予想します':T.left?'結果待ち '+T.left+'レース':P.ng?'番組表を\u200b取れませんでした':P.none?(P.nextDay?'次の開催は '+(+P.nextDay.slice(5,7))+'月'+(+P.nextDay.slice(8,10))+'日':'今日は\u200b開催なし'):!P.known?(hour<8?'開催は\u200b朝に調べます':'今日の開催を\u200b調べています'):P.pick?'今日のレースを\u200b選んでいます':T.n?'今日は\u200b終わりました':'買うレースは\u200bありませんでした'};
// 締切前に見きわめる候補（競艇・中央競馬）のほうが、次の買い目より先に締め切られるか（6.64.1）。先なら、そちらを「次」として出す
export const sakini=(N,close)=>!!(N?.close&&close&&Date.parse(N.close)<Date.parse(close));
// 確率を「約◯回に1回」に（はじめての人にも伝わる言い方）
export const oneIn=p=>p>0?'約'+Math.max(1,Math.round(1/p)).toLocaleString('ja-JP')+'回に1回':'—';

// 車番の帽子：競輪の決まりの色（1白 2黒 3赤 4青 5黄 6緑 7橙 8桃 9紫）。買い目も並びも、この印で見せる
export const cap=n=>el('span','cap c'+n,String(n));
export function caps(list,cls=''){
  const a=Array.isArray(list)?list:String(list).split('-'),b=el('span','caps'+(cls?' '+cls:''));
  b.setAttribute('role','img');b.setAttribute('aria-label',a.map(n=>n+'番').join('・'));
  for(const n of a)b.append(cap(n));return b;
}
// 並び（ライン）：いっしょに走る組ごとに帽子をつなげる。左が先頭
export function lineup(lines){const b=el('span','lineup');for(const g of lines)b.append(caps(g,'small'));return b}

// 図を動かして見せる合図：少しの間だけ印を付ける（動き方は app.css の .ugoku）
export function move(node){if(!node?.classList)return;node.classList.add('ugoku');setTimeout(()=>node.classList.remove('ugoku'),1300)}

// 折りたたみ。30秒ごとに画面を描き直すので、開いた・閉じたを覚えておき、読んでいる途中で閉じないようにする
const opened=new Map();
export const setOpen=(key,on)=>opened.set(key,on);
export function fold(parent,key,title,{open=false,cls='',note='',lazy}={}){
  const d=el('details','fold'+(cls?' '+cls:'')),s=el('summary'),box=el('div','in');
  if(title instanceof Node)s.append(title);else{s.append(el('span','ft',title));if(note)s.append(el('span','fn',note))}
  d.append(s,box);
  const fill=()=>{if(lazy&&!box.childNodes.length)lazy(box)};
  if(opened.has(key)?opened.get(key):open){d.open=true;fill()}
  // 自分で押して開いた時だけ、図を動かして見せる（30秒ごとの描き直しでは動かさない）
  let tapped=false;s.onclick=()=>{tapped=true};
  d.addEventListener('toggle',()=>{opened.set(key,d.open);if(!d.open)return;if(tapped)move(box);tapped=false;fill()});
  parent.append(d);return box;
}
// 見出しと、その下の面（白い板）。面の中は罫線で区切る
export function section(parent,title,{note='',aside=''}={}){
  const s=el('section','sec');
  if(title){const h=el('h2',null,title);if(aside)h.append(el('small',null,aside));s.append(h)}
  if(note)s.append(el('p','note',note));
  parent.append(s);return s;
}
export function panel(parent,cls=''){const p=el('div','panel'+(cls?' '+cls:''));parent.append(p);return p}
// 項目と値の一覧（値が無い行は出さない）
export function facts(rows,cls=''){const d=el('dl','facts'+(cls?' '+cls:''));for(const [k,v] of rows){if(v==null||v==='')continue;const dd=el('dd');dd.append(v instanceof Node?v:String(v));d.append(el('dt',null,k),dd)}return d}
// 大きな数字の並び
export function stats(rows){const b=el('div','stats');for(const [label,val,cls] of rows){const x=el('div','stat'+(cls?' '+cls:''));x.append(el('span',null,label),el('b',null,val));b.append(x)}return b}
// 表：1行目が見出し。数字の列は右にそろえる
export function table(head,rows,{num:right=[],cls=''}={}){ // cls：'semai'＝列の多い表（6.63.0。すき間をつめて、スマホの幅におさめる）
  const t=el('table'),h=el('tr');head.forEach((x,i)=>h.append(el('th',right.includes(i)?'r':'',x)));t.append(h);
  for(const r of rows){const tr=el('tr');r.forEach((x,i)=>{const td=el('td',right.includes(i)?'r':'');td.append(x instanceof Node?x:String(x));tr.append(td)});t.append(tr)}
  const w=el('div','tablewrap'+(cls?' '+cls:''));w.append(t);return w;
}
export function button(text,fn,cls=''){const b=el('button','btn'+(cls?' '+cls:''),text);b.type='button';b.onclick=()=>fn(b);return b}
// 入・切のつまみ
export function toggle(label,note,on,fn){
  const b=el('button','switchrow');b.type='button';b.setAttribute('role','switch');b.setAttribute('aria-checked',String(!!on));
  const t=el('span','st');t.append(el('b',null,label));if(note)t.append(el('small',null,note));
  b.append(t,el('span','sw'));b.onclick=()=>fn(b);return b;
}
export function toast(text){const t=$('#toast');t.textContent=text;t.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>t.hidden=true,3600)}
// 穴・大穴専用（6.23.0）：前の版の記録の文に残っている、今は使わない分け方の話。画面には出さない
// いま見ている競技の名前（S：画面の中身）
export const sportName=S=>kyogi(S).name;
export const OLD=/堅め|標準|中穴|本命/;
