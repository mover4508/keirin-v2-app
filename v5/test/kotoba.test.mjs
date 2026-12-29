// 6.65.0：競技ごとの言葉（艇・頭・番組表・出馬表・欠場・取消）と、前の版で記録した文の直し。本物の記録で全部の画面を読んで見つけた、おかしな言い方が戻らないようにする
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {naosu} from '../app/kyogi.mjs';
import {kotobaOf,SPORTS} from '../core/engines.mjs';
import {FuneSystem,funeState} from '../fune/hontai.mjs';
import {KeibaSystem,keibaState} from '../keiba/hontai.mjs';
import {parseB} from '../fune/yomi.mjs';
import {parseCard} from '../keiba/yomi.mjs';
import {funeWorld} from './fune-world.mjs';
import {keibaWorld} from './keiba-world.mjs';
test('言葉：競艇は「艇・番組表・欠場」、中央競馬は「頭・出馬表・取消」、競輪とオートは「車・出走表・欠車」。知らない競技は競輪の言葉',()=>{
  const k=s=>{const x=kotobaOf({sport:s});return [x.no,x.hyo,x.kie]};assert.deepEqual([k('fune'),k('keiba'),k('auto'),k(null)],[['艇','番組表','欠場'],['頭','出馬表','取消'],['車','出走表','欠車'],['車','出走表','欠車']]);assert.ok(SPORTS.get('fune').kotoba&&SPORTS.get('keiba').kotoba);
});
test('前の版で記録した文は、画面に出すときだけ直す（記録は書き換えない）',()=>{
  const t='6車の出走表（オッズは見ない）・締切810分前・走路 不明・学習済み6888R';assert.equal(naosu(t,'fune'),'6艇の番組表（オッズは見ない）・締切13時間30分前・学習済み6888R');assert.equal(naosu(t.replace('6車','16車'),'keiba'),'16頭の出馬表（オッズは見ない）・締切13時間30分前・学習済み6888R');assert.equal(naosu(t,'auto'),'6車の出走表（オッズは見ない）・締切13時間30分前・走路 不明・学習済み6888R');
  assert.equal(naosu('締切45分前・締切120分前・締切125分前'),'締切45分前・締切2時間前・締切2時間5分前');assert.equal(naosu('風3m（Open-Meteo（予報））・Open-Meteo'),'風3m（予報）・オープンメテオ');assert.equal(naosu('見分けるには約∞R要る（待てるのは200Rまで）'),'見分けるにはまだ足りません');
  assert.equal(naosu('来る見込み52%（境目 0%以上、その日の全国のレースから、先に選んだもの） → 「荒れ」と見て買う','fune'),'来る見込み52% → うまみの大きいレースとして選んで買う');assert.equal(naosu('来る見込み52%（境目 48%以上、直近300R） → 「荒れ」と見て買う'),'来る見込み52%（境目 48%以上、直近300R） → 「荒れ」と見て買う');
});
test('予想の記録の文：競艇は風と波、中央競馬は馬場を書く。「0%以上」という意味の無い境目は書かない。車・欠車・走路とは書かない',async()=>{
  const D='2026-12-29',T='2026-12-28T21:00:00Z',W=funeWorld({seed:3,places:[2]}),F=new FuneSystem(funeState(T),{now:()=>T}),C=parseB(W.B(D),D).places[0];await F.yosou({day:D,venue:C.venue,race:C.races[0],techo:null});const f=Object.values([...F.races.values()][0].frozen.ooda).join(' ');
  assert.match(f,/6艇の番組表/);assert.match(f,/展示の前/);assert.match(f,/うまみの大きいレースとして選んで買う/);assert.match(f,/欠場などを確かめて/);assert.doesNotMatch(f,/境目 0%|\d車|欠車|走路|出走表|Open/);
  const U=keibaWorld({seed:5,places:[6]}),d=U.days.find(x=>x>='2027-01-01'),r=U.at(d,6,4),K=new KeibaSystem(keibaState(T),{now:()=>new Date(Date.parse(d)-36e5).toISOString()});await K.yosou({day:d,venue:'中山',race:{...parseCard(U.card(r,{late:true})),no:4},techo:null});const k=Object.values([...K.races.values()][0].frozen.ooda).join(' ');
  assert.match(k,/\d+頭の出馬表/);assert.match(k,/馬場 (良|稍重|重|不良)/);assert.match(k,/取消などを確かめて/);assert.doesNotMatch(k,/境目 0%|\d車|欠車|走路|出走表/);
});
