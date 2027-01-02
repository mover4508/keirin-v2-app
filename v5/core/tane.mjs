// はじめの学び（6.52.0）：はじめて使う人が、何も知らない状態からではなく、作り手の記録で学んだ数値から始められるようにする。
//  ・入れるもの：エンジンの重み・項目の重み・件数の合計など、たくさんのレースをまとめた数だけ
//  ・入れないもの：選手の名前・レースごとの記録（場・日・着順・オッズ・払戻の一覧）・買い目・収支・設定。公開の場所に置くため、check() で毎回確かめる
//  ・使うのは、記録がまだ無い人だけ。最初の出来事（tane）として残すので、控えから戻しても同じ予想になる。前から使っている人の予想は、1つも変わらない
//  ・同じレースを2回学ばないように、作り手の記録と重なる古いレースが多い人（控えから戻した人など）には使わない
//  ・いちど出した数値のファイルは、書き換えも消しもしない（その数値で始めた人の予想が変わってしまうため）。作り直すときは、番号（日付）を変えて足す
import {canonical} from './sha256.mjs';
import {nameOf} from './kuse.mjs';
import {Memory,newStats,useMask} from './engines.mjs';
import {fold,unfold} from './utsushi.mjs';
import {Hist} from './ranked.mjs';
import {settled,timeOf} from './brain.mjs';
export const TANE=new Map(); // 番号 → 数値。中の人（サーバー）がファイルから読んで入れる（tane.mjs の loadTane）
export const OLD=20,LAST=150;
const r7=x=>Number.isFinite(x)?+x.toPrecision(7):null;
// ファイルに書ける形：数の並びは {f:[…]}、見出しつきの表は {m:[[見出し,値]…]}。左右対称の表も、そのまま書く
const out=o=>typeof o==='number'?r7(o):!o||typeof o!=='object'?o:ArrayBuffer.isView(o)?{f:Array.from(o,r7)}:Array.isArray(o)?o.map(out):o instanceof Map?{m:[...o].map(([k,v])=>[k,out(v)])}:Object.fromEntries(Object.entries(o).map(([k,v])=>[k,out(v)]));
const back=o=>!o||typeof o!=='object'?o:Array.isArray(o)?o.map(back):Array.isArray(o.f)&&Object.keys(o).length===1?Float64Array.from(o.f):Array.isArray(o.m)&&Object.keys(o).length===1?new Map(o.m.map(([k,v])=>[k,back(v)])):Object.fromEntries(Object.entries(o).map(([k,v])=>[k,back(v)]));
// 部品ごとの「作りの印」。予想の変数や部品の作りが変わったら、合わない部品だけは使わずに、初めから学ぶ
const shape=o=>!o||typeof o!=='object'?'':ArrayBuffer.isView(o)?'f'+o.length:Array.isArray(o)?'['+o.length+(o.length?shape(o[0]):'')+']':o instanceof Map?'m':Object.keys(o).sort().map(k=>k+shape(o[k])).join();
// 荒れの見込みは「穴とみなす境目」で値の大きさが変わるので、境目が同じときだけ、並べて比べる相手にする
const polSign=pol=>canonical({ana:pol?.ownAna??null,own:!!pol?.noOdds});
//  kake（6.62.0、くせ探しで足した項目）は別の印にする：足しても、前に学んだ数値は使い続けられるため（grow）
const signs=B=>({pol:polSign(B.pol),...(({kake,...stat})=>({stat:canonical(stat)+canonical(B.cfg.sport||''),...(kake?.length?{kake:kake.map(nameOf).join('|')}:{})}))(B.cfg.stat||{}),meta:canonical(B.cfg.meta||{})+useMask(B.cfg).map(Number).join('')});
const last=h=>{const c=new h.constructor(),n=h.all.length;h.all.slice(Math.max(0,n-LAST)).forEach(v=>c.all.push(v));for(const [k,v] of h.by){const L=v.slice(Math.max(0,v.length-LAST));c.by.set(k,new v.constructor());for(const x of L)c.by.get(k).push(x)}return c};
const lastR=r=>{const c=new r.constructor(),L=Array.from(r);for(const v of L.slice(Math.max(0,L.length-LAST)))c.push(v);return c};
// 学んだ状態から、まとめた数だけを取り出す
export function makeTane(B,{id,sport=null,races,until}){
  const {stats,...mem}=B.mem;
  return {format:'keirin-tane',id,sport,races,until,signs:signs(B),parts:out({mem:fold(Object.assign(new Memory(),mem)),stats:(stats||[]).map(fold),meta:fold(B.meta),kiki:fold(B.kiki),harai:fold(B.harai),...(sport?{minna:fold((m=>{m.w=null;return m})(B.minna.copy()))}:{}),...(B.nedan?.n?{nedan:fold(B.nedan.hitotsu())}:{}),...(B.taiki?.n?{taiki:fold(B.taiki)}:{}),histA:fold(last(B.hist.are)),
    // 7.0.0：方式と区分の判別の学び（順番・払戻・戻りの線）と、自信度をくらべる相手（新しい方から LAST 件の点数）（払戻の一覧は入れない。7.5.0で外した）
    ...(B.hou?.n?{hou:fold(B.hou),edges:fold(lastR(B.edges))}:{})})};
}
// 学びの初めの状態 B に、数値を植える。合わない部品は、そのまま（初めから学ぶ）
export function plant(B,T,only=null){
  if(!T)return B;const P=back(T.parts),S=signs(B),got=[],put=(k,f)=>{if(only&&!only.includes(k))return;f();got.push(k)};
  put('mem',()=>{const stats=B.mem.stats;B.mem=unfold(P.mem);if(stats)B.mem.stats=stats});
  if(S.stat===T.signs.stat){const now=newStats(B.cfg),L=P.stats.map(unfold);for(const x of L)x?.grow?.(B.cfg.stat?.kake);if(L.length===now.length&&L.every((x,i)=>shape(x)===shape(now[i])))put('stats',()=>{B.mem.stats=L})}
  if(S.meta===T.signs.meta)put('meta',()=>{B.meta=unfold(P.meta)});
  if(B.kiki){const x=unfold(P.kiki);if(shape(x.L)===shape(B.kiki.L))put('kiki',()=>{B.kiki=x});
    put('harai',()=>{B.harai=unfold(P.harai)});if(P.minna&&(!B.hou||T.sport))put('minna',()=>{B.minna=unfold(P.minna)});if(P.nedan&&B.nedan)put('nedan',()=>{B.nedan=unfold(P.nedan).hajimeru()});if(P.taiki)put('taiki',()=>{B.taiki=unfold(P.taiki)});if(S.pol===T.signs.pol)put('hist',()=>{B.hist.are=unfold(P.histA)});if(P.hou&&B.hou)put('hou',()=>{const o=B.hou.o;B.hou=Object.assign(unfold(P.hou).awase(!T.sport&&!P.nedan),{o});B.edges=unfold(P.edges);if(P.pays)B.kb.pays=unfold(P.pays)})}
  B.planted={id:T.id,got};return B;
}
// 学んだ数値が、今の作り方と合っているか（6.57.0）。合わなければ、学び直しがいる
export const fits=(T,B)=>{const S=signs(B);return S.stat===T.signs.stat&&S.meta===T.signs.meta&&(S.kake||'')===(T.signs.kake||'')};
// 買い方の試算（explore.mjs の policyOutcome）も、本番と同じ所から始める
export const startHist=(T,pol)=>T&&polSign(pol)===T.signs.pol?unfold(back(T.parts.histA)):new Hist();
// この記録で使ってよいか：最初の出来事に番号と指紋があり、作り手の記録と重なる古いレースが OLD 未満
// 学び直しの数値（6.56.0）：同じレースを2回学ばないための日付（until）があるものだけ
export const againFor=(ev,sport)=>{const T=ev?.again&&TANE.get(ev.id);return T&&T.sum===ev.sum&&(T.sport||null)===(sport||null)&&T.until?T:null};
export function taneFor(ev,sport,list){
  const T=ev&&TANE.get(ev.id);if(!T||T.sum!==ev.sum||(T.sport||null)!==(sport||null))return null;
  const end=Date.parse(T.until+'T15:00:00Z');let n=0;for(const r of list)if(settled(r)&&timeOf(r)<=end&&++n>=OLD)return null;return T;
}
// 公開してよい中身かを確かめる。だめな所の一覧を返す（空なら良い）。names：記録に出てくる選手などの名前
const KEY=/^(#|\w+|良|湿|斑)$/;
export function check(T,names=[]){
  const bad=[],text=JSON.stringify(T);
  for(const n of names)if(n&&n.length>1&&text.includes(n))bad.push('名前が入っています');
  if(/\d{4}-\d\d-\d\d\|/.test(text))bad.push('レースの番号が入っています');
  if(/"(name|venue|date|tickets|stake|back|profit|pay|result|races?Id|rider|frozen|closing|odds)"/.test(text))bad.push('レースごとの項目が入っています');
  // 見出しは、短い区分だけ（長い文は入れない）
  const walk=(o,at)=>{if(typeof o==='string'){if(o.length>40)bad.push('長い文が入っています：'+at)}else if(Array.isArray(o))o.forEach((x,i)=>walk(x,at));else if(o&&typeof o==='object')for(const [k,v] of Object.entries(o)){if(!KEY.test(k))bad.push('知らない見出し：'+k);walk(v,at+'.'+k)}};walk(T.parts,'');
  return [...new Set(bad)];
}
