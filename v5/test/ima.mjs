// 「全競技の今日」の見張り（6.64.1）：まだ買うか決めていないレースがあるのに「終わりました」と出ていないかを、1日の通しの間、くり返し確かめる
import assert from 'node:assert/strict';
import {zenIma} from '../app/parts.mjs';
import {zentai,hitotsu,yotei} from '../zentai.mjs';
export const OWARI=/終わりました|ありませんでした|開催なし|次の開催/;
// A：{sys, fetch()}（競輪・オート・競艇・中央競馬で同じ形）。答え：まとめの1行と、画面に出る言葉
export function ima(A,now){const F=A.fetch(),day=new Date(Date.parse(now)+9*36e5).toISOString().slice(0,10),r=zentai({day,t:Date.parse(now),kinds:[{k:A.sys.sport||'keirin',name:'試',on:F.cfg.enabled,plan:yotei(F),x:hitotsu([...A.sys.races.values()].map(x=>A.sys.viewOf(x)),day)}]}).rows[0];return {F,r,text:r.next?'次は '+r.next.venue+r.next.round+'R':zenIma(r).replace(/\u200b/g,'')}}
// mada：まだ決めていない、これからのレースの数（取りに行く段取りの中身から、試験が数えたもの）
//  erabu：今日のレースを、まだ選び終わっていない
export function mihari(A,now,mada,erabu=false){const x=ima(A,now);if(erabu)assert.doesNotMatch(x.text,OWARI,now+'：まだ選んでいないのに「'+x.text+'」');else if(mada>0){assert.doesNotMatch(x.text,OWARI,now+'：まだ'+mada+'レースあるのに「'+x.text+'」');assert.ok(x.F.nextFirst?.left>=1,now+'：予想の画面の「次の予想」が無い')}else assert.equal(x.F.nextFirst,null,now+'：もう無いのに「次の予想」が残っている');return x.text}
