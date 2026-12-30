// 年度別全成績のPDF（6.60.0、keiba/nenkan.mjs）。データはすべて作り物（test/keiba-world.mjs・test/keiba-pdf.mjs）
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {keibaWorld} from './keiba-world.mjs';
import {keibaSite} from './keiba-site.mjs';
import {seisekiPdf,report,nameOf} from './keiba-pdf.mjs';
import {parseNenkan,nenkanList,matomeru} from '../keiba/nenkan.mjs';
import * as Y from '../keiba/yomi.mjs';
import {KeibaTecho} from '../keiba/techo.mjs';
import {createKeiba} from '../keiba/index.mjs';
import {createKako} from '../fune/manabi.mjs';
import {CFG} from '../keiba/toru.mjs';
const W=keibaWorld({seed:9,places:[6,9],from:'2026-10-01',to:'2027-01-05'}),DAY='2026-12-26',tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-nen-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d},last=(r,k)=>r.run.find(x=>x.rank===k).n;
const htmlK=(day,{gone=()=>[]}={})=>({day,places:W.by.get(day).map(m=>({code:m.code,venue:m.venue,kai:m.kai,nichi:m.nichi,races:m.races.map(r=>({...Y.parseResult(W.result(r,{gone:gone(r)})),no:r.no}))}))});
test('年度別全成績：1ページに2レース並んだPDFから、公式の結果ページと同じ中身を読む。除外・中止・同じタイム・初めて走る馬・減量の騎手も。名前とオッズは残さない',async()=>{
  const m=W.by.get(DAY)[0],r2=m.races[1],g=last(r2,8),s=last(r2,9),X=await parseNenkan(seisekiPdf(m,{2:{gone:[g],stop:[s]}}));assert.deepEqual([X.day,X.code,X.venue,X.kai,X.nichi,X.races.length,X.bad],[DAY,6,'中山',m.kai,m.nichi,m.races.length,[]]);
  for(const r of X.races){const o=m.races.find(x=>x.no===r.no),q=Y.parseResult(W.result(o,r.no===2?{gone:[g],stop:[s]}:{}));for(const k of ['day','code','start','dist','surf','going','sky','lvl','fresh','wins'])assert.deepEqual(r[k],q[k],r.no+'R '+k);assert.equal(r.boats.length,q.boats.length);
    for(const b of r.boats){const c=q.boats.find(x=>x.n===b.n);for(const k of ['w','h','sex','age','kg','jk','tk','rank','note','bw'])if(!(k==='bw'&&c.note==='取消')&&k!=='note')assert.equal(b[k],c[k],r.no+'R '+b.n+'番 '+k);if(!b.note)assert.deepEqual([b.time,b.bd],[c.time,c.bd])}
    assert.ok(r.boats.filter(b=>!/除外/.test(b.note||'')).every(b=>b.c.length===2&&b.c.every(x=>x>=1)),'通過順');const [a,b2]=[...r.boats].filter(b=>!b.note).sort((x,y)=>o.run.find(z=>z.n===x.n).c-o.run.find(z=>z.n===y.n).c);assert.deepEqual([a.c[0],b2.c[0]],[1,1],'並んで走った馬は、同じ順位')}
  const e=X.races[1].boats;assert.deepEqual([e.find(b=>b.n===g).note,e.find(b=>b.n===s).note,e.find(b=>b.n===s).rank],['競走除外','中止',null]);
  const text=JSON.stringify(X);for(const x of m.races[0].run)assert.ok(!text.includes(x.h.name)&&!text.includes(x.j.name.replace(' ','')));assert.ok(!/odds|人気/.test(text));
  // 同着（払戻が2つ）は、学びに使えない形にする。数が合わないレースは入れずに、理由を残す
  const two=await parseNenkan(seisekiPdf({...m,races:[{...m.races[0],pay:[450,720]},m.races[1]]}));assert.equal(two.races[0].wins.length,2);
  const ng=await parseNenkan(seisekiPdf({...m,races:[{...m.races[0],run:m.races[0].run.map((x,i)=>i?x:{...x,h:{...x.h,name:'架空'}})},m.races[1],{...m.races[2],surf:'芝'}]}));assert.ok(ng.races.length>=2);
  await assert.rejects(parseNenkan(Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Kids[]>>endobj')),/レースが見つかりません/);
  assert.deepEqual(nenkanList(report([m],'2026'),'2026'),[nameOf(m)],'発売票数の表は、拾わない');assert.deepEqual(nenkanList('<a href="/datafile/seiseki/report/2025/2025-1tokyo1.pdf">','2026'),[]);
});
test('まとめ：公式の結果ページで読んだ日はそのまま使って馬の印だけを足し、無い日はPDFの成績を使う。読めない字のある騎手も、同じ人としてつなぐ',async t=>{
  const K=createKako(tmp(t)),days=W.days.filter(d=>d<='2026-12-27'),who=W.by.get(DAY)[0].races[0].run[0].j.name,M=[];for(const d of days)for(const m of W.by.get(d))M.push(await parseNenkan(seisekiPdf(m,{kake:who})));
  const web=days.slice(-4);for(const d of web){const k=htmlK(d);for(const p of k.places)for(const r of p.races)for(const b of r.boats)delete b.h;K.put('K',d,Y.packK(d,k.places))}
  const R=matomeru(M,K);assert.deepEqual(R.days,days);assert.equal(R.alias,1);assert.deepEqual(K.list('K'),days);const rd=d=>Y.readK(K.get('K',d),d);
  for(const d of web){const k=rd(d);assert.ok(!k.pdf&&k.places.every(p=>p.races.every(r=>r.boats.every(b=>b.h&&b.id&&b.a>0))),'上がり3ハロンは、公式の結果ページの値が残る')}
  const all=days.slice(0,-4).flatMap(d=>rd(d).places.flatMap(p=>p.races.flatMap(r=>r.boats)));assert.ok(all.some(b=>b.jk===Y.hashOf(who))&&all.every(b=>b.h&&!b.id));
  // 手帳：PDFの日の走りと、公式の結果ページの日の走りが、同じ馬としてつながる
  const T=new KeibaTecho();for(const d of days)T.add(rd(d));const x=W.by.get('2026-12-27')[0].races[3].run.find(q=>q.past.length>=3),L=T.runs(Y.umaOf(x.h.name));assert.ok(L.length>=3);assert.deepEqual(L.slice(1,3).map(p=>[p.d,p.r,p.m,p.t]),x.past.slice(0,2).map(p=>[p.day,p.r,p.dist,p.t]));
  assert.deepEqual(matomeru(M,K).days,days,'もう一度まとめても、同じ');
});
test('1年分の段取り：学び始めのあと、1日の上限の中で全部を取り、そろったら日ごとにまとめて、全部のレースで学び直す。PDFは残さない。1回だけ',async t=>{
  const home=tmp(t),S=keibaSite(W,{nen:true,at:'2026-12-28T10:00:00Z'}),A=createKeiba({home,now:S.now,fetchImpl:S.f,sleep:async()=>{},settings:()=>({kiroku:true,leadLast:5}),ren:{warm:()=>4,min:100,breath:async()=>{}}}),go=async n=>{for(let i=0;i<n;i++){await A.tick();S.step(30)}},cnt=k=>S.seen.filter(x=>S.kind(x)===k).length;A.set(true);
  for(let i=0;i<200&&!A.sys.tane;i++)await go(1);assert.ok(A.sys.tane);const web=createKako(path.join(home,'keiba')).list('K').length;await go(4);const F=()=>A.summary().fetch;assert.equal(cnt('year'),1);const of=W.days.filter(d=>d<'2026-12-28').length*2;assert.equal(F().year.of,of);assert.ok(F().year.got>0||F().year.done);
  await go(40);assert.equal(cnt('pdf'),of);assert.ok(S.seen.filter(x=>x.at.slice(0,10)==='2026-12-28').length<=CFG.dailyMax);const y=F().year;assert.ok(y.done&&y.races>=of*10&&!y.ng&&!y.bad.length,JSON.stringify(y));assert.deepEqual(A.T.status().errors,[]);
  const K=createKako(path.join(home,'keiba'));assert.equal(K.list('K').length,of/2);assert.ok(of/2>web);assert.ok(!fs.readdirSync(path.join(home,'keiba'),{recursive:true}).some(f=>/\\.pdf$/.test(f)));
  // 学び直し：馬の前の走りが、1年分つながる
  const r=await A.renshu();assert.ok(r&&!r.few);assert.equal(A.sys.tane.until,'2026-12-27');assert.ok(A.sys.tane.races>of*9,A.sys.tane.races+'');assert.equal(A.sys.turn.T.id,A.sys.tane.id);const Z=await A.zenbu();assert.ok(Z.n>100&&[...Z.races].at(-1).riders.filter(b=>b.d?.n>0).length>=[...Z.races].at(-1).riders.length*.6);
  const n=S.seen.length;await go(60);assert.equal(S.seen.length,n,'もう一度は取らない');
});
