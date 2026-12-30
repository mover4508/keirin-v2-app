// 6.32.0：昨日のまとめ
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {matome,dayBefore} from '../matome.mjs';

const K=(date,status,stake=300,back=0,n=3)=>({date,source:'v5',status,stake,back,tickets:Array(n).fill({k:'1-2-3'})}),A=(date,k,hit,stake,back,n=2)=>K(date,!k?'結果待ち':k==='中止'?'対象外':hit?'的中':'不的中',stake,back,n); // 6.45.0から、オートも同じ形
test('昨日のまとめ：競輪とオートを短くまとめる。結果待ち・止まっていた時間も添える',()=>{
  assert.equal(dayBefore('2027-01-01'),'2026-12-31');
  const M=matome({day:'2026-12-26',keirin:[K('2026-12-26','的中',300,1290),K('2026-12-26','不的中',200),K('2026-12-26','結果待ち'),K('2026-12-25','的中',300,9999),{...K('2026-12-26','不的中'),tickets:[]},{...K('2026-12-26','的中',100,5000),source:'v4'}],
    auto:[A('2026-12-26','1-2-3',false,200,0),A('2026-12-26',null,false,200,0),A('2026-12-26','中止',false,200,0)],stops:[{from:'2026-12-26T01:00:00Z',min:40,how:'スマホに止められた可能性'},{from:'2026-12-26T02:00:00Z',min:300,how:'止めた（keirin stop・更新）'},{from:'2026-12-26T16:00:00Z',min:50,how:'x'}]});
  assert.equal(M.title,'昨日のまとめ（12月26日）');assert.equal(M.text,'競輪 2レースで1回当たり、500円→1,290円（結果待ち1）／オート 1レースで当たり無し、200円→0円（結果待ち1）／止まっていた時間 40分');
  {const M=matome({day:'2026-12-26',keirin:[{...K('2026-12-26','不的中'),miss:'一人違い'},{...K('2026-12-26','不的中'),miss:'一人違い'},K('2026-12-26','的中',300,900)],auto:[{...A('2026-12-26','1-2-3',false,200,0),miss:'荒れなかった'}]});assert.deepEqual(M.keirin.miss,{一人違い:2});assert.deepEqual(M.auto.miss,{荒れなかった:1})}
  assert.match(matome({day:'2026-12-26',keirin:[K('2026-12-26','不的中')],broken:2}).text,/／決まりを外れたもの 2件$/);
  assert.equal(matome({day:'2026-12-26'}),null,'何も無い日は知らせない');assert.equal(matome({day:'2026-12-26',keirin:[K('2026-12-26','結果待ち')]}),null);
});
