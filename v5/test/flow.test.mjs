// 通しの動作：Ver.4の記録の取り込み → 新しいレースの貼り付け（予想）→ 結果の貼り付け（照合・学習）→ 改ざんの検出 → 書き出しと復元。
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {System,emptyState} from '../core/system.mjs';
System.guard=true; // 出来事の中身を書き換えようとしたら止まるようにする（6.20.0）
const file=process.env.V4_RECORDS||'';
const has=!!file&&fs.existsSync(file);
const v4=has?JSON.parse(fs.readFileSync(file,'utf8')):null;
const resultPage=r=>{const [h,m]=r.close.slice(11,16).split(':');return r.venue+'競輪場 '+r.grade.replace('III','3').replace('II','2').replace('I','1')+'\n'+r.round+'R テスト 発売締切 '+h+':'+m+' 発走予定 '+h+':'+String(+m+3).padStart(2,'0')+'\n'+r.result.raw};

test('取り込み→予想→結果→検出→復元',{skip:!has},async()=>{
  const held=v4.races.filter(r=>r.result?.kind==='normal'&&r.close).slice(-3);
  const rest={races:v4.races.filter(r=>!held.includes(r))};
  let clock='2026-12-14T00:00:00Z';
  const sys=new System(emptyState(clock),{now:()=>clock,weather:async()=>({sky:'晴',wind:3.2,source:'テスト'})});
  const imp=sys.importV4(rest);
  assert.equal(imp.added,84);assert.equal(imp.skipped.length,0);
  for(const r of held){
    clock=new Date(Date.parse(r.close)-30*60e3).toISOString();
    // 出走表とオッズ表を別々に貼っても、そろった時点で予想する
    const a=await sys.paste(r.sourcePages.card.replace(/^/,'')+'\n');
    assert.equal(a.items[0].state,'待ち');assert.equal(a.items[0].need,'オッズ表');
    const b=await sys.paste(r.sourcePages.odds);
    assert.equal(b.items[0].state,'予想');
    const v=b.items[0].race;
    assert.ok(v.tickets.length>=1&&v.tickets.length<=3);
    assert.ok(v.tickets.every(t=>t.odds>v.tickets.length),'取りガミなし');
    assert.ok(['堅め','標準','荒れ'].includes(v.type));assert.ok(v.stars>=1&&v.stars<=5);
    assert.ok(v.ooda.観察.includes('晴'));
    // 同じレースをもう一度貼っても予想は変わらない（凍結）
    const again=await sys.paste(r.sourcePages.card+'\n'+r.sourcePages.odds);
    assert.equal(again.items[0].state,'記録済み');
  }
  assert.equal(sys.summary().pending.length,3);
  for(const r of held){
    clock=new Date(Date.parse(r.close)+40*60e3).toISOString();
    const res=await sys.paste(resultPage(r));
    assert.equal(res.items[0].state,'照合');
    const v=res.items[0].race;assert.ok(['的中','不的中'].includes(v.status));
    assert.ok(v.review.length===v.tickets.length&&v.review.every(x=>x.plus&&x.minus),'勝因と敗因の両方');
  }
  const s=sys.summary();
  assert.equal(s.counts.live,3);assert.equal(s.pending.length,0);
  assert.ok(s.learning.meta.levels>=4);
  // 学習のループを回しても壊れない
  for(let i=0;i<6;i++)sys.exploreOnce();
  assert.equal(sys.state.loop.rounds,6);
  // 書き出し→復元で同じ状態
  const out=JSON.parse(JSON.stringify(sys.exportJSON()));
  const back=System.restore(out,{now:()=>clock});
  assert.equal(back.integrity.ok,true);
  assert.deepEqual(back.summary().stats.live,sys.summary().stats.live);
  // 1文字でも書き換えると検出し、新しい記録を止める
  const bad=JSON.parse(JSON.stringify(out));
  const ev=bad.events.find(e=>e.type==='predict');ev.data.race.frozen.tickets[0].odds+=1;
  const broken=System.restore(bad,{now:()=>clock});
  assert.equal(broken.integrity.ok,false);
  await assert.rejects(()=>broken.paste(held[0].sourcePages.card+'\n'+held[0].sourcePages.odds));
});
