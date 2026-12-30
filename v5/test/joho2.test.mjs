// 6.65.0：競輪・オート・中央競馬で、使っていなかった情報を足した分の試験。データはすべて作り物
import './mae-hou.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {rinSozai,RIN_SOZAI} from '../core/stat.mjs';
import * as OY from '../auto/yomi.mjs';
import {derive,GAP0,features} from '../auto/yosoku.mjs';
import {toRace as otoRace} from '../auto/hontai.mjs';
import {SOZAI as OTO,sozai as otoSozai} from '../auto/enjin.mjs';
import {SPORTS} from '../core/engines.mjs';
import {keibaWorld} from './keiba-world.mjs';
import {parseCard,hashOf} from '../keiba/yomi.mjs';
import {KeibaTecho,babaOf,chara,stdOf} from '../keiba/techo.mjs';
import {toRace as umaRace} from '../keiba/hontai.mjs';
import {SOZAI as UMA,sozai as umaSozai,table} from '../keiba/enjin.mjs';
import {Kuse} from '../core/kuse.mjs';
test('競輪：選手の県とラインのつながり・先頭のバックの回数・大敗の多さを、くせ探しの素材にする。分からない県は0',()=>{
  // 前橋（群馬・関東）。ライン：1（埼玉）-2（群馬＝地元）-3（栃木）／4（大阪）-5（東京）／6（群馬、単騎）／7（県が不明、単騎）
  const b=(n,pref,line,linePos,lineSize,B,recent=[4,4,4])=>({n,pref,line,linePos,lineSize,B,recent,score:90,age:35,style:'両',nige:2,makuri:2,sashi:2,marker:2,starts:20}),race={venue:'前橋',riders:[b(1,'埼玉',1,1,3,12,[2,7]),b(2,'群馬',1,2,3,0),b(3,'栃木',1,3,3,0,[7,8,9,1]),b(4,'大阪',2,1,2,6,[6]),b(5,'東京',2,2,2,1),b(6,'群馬',3,1,1,3),b(7,null,4,1,1,0,[])]},Q=rinSozai({race,weather:null}),v=n=>Q.map(q=>+q[RIN_SOZAI.indexOf(n)].toFixed(3));
  assert.ok(Q.every(q=>q.length===RIN_SOZAI.length&&[...q].every(Number.isFinite)));assert.deepEqual(v('近走の6着より下の割合'),[.25,0,.5,.333,0,0,0]);assert.deepEqual(v('同じ地区の競輪場'),[1,0,1,0,1,0,0]);assert.deepEqual(v('番手で地元'),[0,1,0,0,0,0,0]);assert.deepEqual(v('番手で地元で、先頭が同じ地区'),[0,1,0,0,0,0,0]);
  assert.deepEqual(v('番手で、先頭と同じ県'),[0,0,0,0,0,0,0]);assert.deepEqual(v('番手で、先頭と地区がちがう'),[0,0,0,0,1,0,0]);assert.deepEqual(v('先頭で、番手が地元'),[1,0,0,0,0,0,0]);assert.deepEqual(v('番手で、先頭のバックの回数'),[0,2,0,0,1,0,0]);assert.deepEqual(v('番手で、先頭の直近の着'),[0,-1,0,0,1,0,0]);assert.deepEqual(v('先頭で、ほかの先頭のバックの回数'),[1,0,0,2,0,0,0]);
});
test('オート：所属・期・再試走・レースの種類を読み、過去走から、直前の着・大敗・この場での着・ばらつきを出す。前の版の走り（種類が無い）も、そのまま使える',()=>{
  const row=(d,p,no,o,cls,acc=null)=>({raceDate:d,placeCode:p,raceNo:no,order:String(o),raceTime:'3.45'+no,raceClassCode:cls,accidentName:acc,situationCode:0,trialTime:'3.36',stTime:'0.1'+no});
  assert.deepEqual(OY.runRow(row('2026-12-20',2,1,3,8)).slice(-2),[0,8]);assert.equal(OY.runRow(row('2026-12-20',2,1,3,null)).length,9);assert.deepEqual([OY.baOf('川口（2回目）'),OY.baOf(12),OY.baOf('山陽'),OY.baOf(99),OY.baOf(null)],[2,2,6,null,null]);
  const L=[row('2026-12-20',2,1,8,8),row('2026-12-19',2,2,2,1),row('2026-12-18',12,3,1,1),row('2026-12-10',5,1,5,3),row('2026-12-09',5,2,6,3),row('2026-12-08',5,3,9,3,'落車')].map(OY.runRow),G=Object.fromEntries(Object.entries(GAP0).map(([k,v])=>[k,{...v,t:3.45}])),d=derive({},L,'良',G,'2026-12-25',2);
  assert.deepEqual([d.l1,d.lc,d.bad],[8,8,.25]);assert.ok(Math.abs(d.vd-((5+6+8)/3-(8+2+1)/3)*3/7)<1e-3,'この場（川口）のほうが、着が良い '+d.vd);assert.ok(d.sv>0&&d.gv>0);assert.equal('l1' in derive({},L,'良',G,'2026-12-25'),false);assert.equal(derive({},L.map(x=>x.slice(0,9)),'良',G,'2026-12-25',2).lc,undefined);assert.equal('l1' in derive({},[],'良',G,'2026-12-25',2),false);
  // 出走表 → レース → 素材
  const list=[1,2,3,4,5,6,7,8].map(n=>({carNo:n,playerCode:String(3000+n),playerName:'試 '+n,placeCode:n%2?2:5,placeName:n%2?'川口':'飯塚',graduationCode:String(20+n),handicap:10*(n>4),trialRunTime:'3.3'+n,trialRetryCode:n===3?1:null,absent:null,rank:'A-'+n,raceDev:'085',rate3:'40.0'})),C=OY.parseCard({result:'Success',body:{playerList:list,latest10List:Object.fromEntries(list.map(p=>[p.playerCode,[row('2026-12-20',2,1,p.carNo,p.carNo===8?8:3)]])),latest90List:Object.fromEntries(list.map(p=>[p.playerCode,{runCount:30+p.carNo}]))}});
  assert.deepEqual(C.riders.map(r=>[r.pc,r.ki,r.rc,r.rt||0])[2],[2,23,33,1]);assert.equal(OY.parseInfo({body:{classCode:8,telvoteTime:'10:54'}}).cls,8);assert.equal(OY.parseInfo({body:{classCode:null,telvoteTime:'10:54'}}).cls,undefined);
  const r=otoRace({id:'x',place:'川口（2回目）',date:'2026-12-25',no:3,track:'良',distance:3100,cls:8,gaps:G,cardAt:'2026-12-25T03:00:00Z',close:'2026-12-25T03:20:00Z',riders:C.riders.map(({runs,x,...b})=>({...b,d:derive(b,runs,'良',G,'2026-12-25',2)}))}),Q=otoSozai({race:r,F:features(r),kind:'良'}),v=n=>Q.map(q=>q[OTO.indexOf(n)]);
  assert.ok(Q.every(q=>q.length===OTO.length&&[...q].every(Number.isFinite)));assert.deepEqual(v('地元の選手'),[1,0,1,0,1,0,1,0]);assert.deepEqual(v('再試走'),[0,0,1,0,0,0,0,0]);assert.deepEqual(v('直前が1着'),[1,0,0,0,0,0,0,0]);assert.deepEqual(v('直前が準決勝か優勝戦'),[0,0,0,0,0,0,0,1]);assert.deepEqual(v('準決勝か優勝戦のレース'),Array(8).fill(1));assert.ok(!r.riders.some(b=>'pc' in b));
  // 前の版の記録（新しい欄が無い）では全部0。くせ探しは、欄のあるレースだけで前半・後半に分ける
  const old={...r,cls:undefined,riders:r.riders.map(({ji,ki,rc,rt,d,...b})=>({...b,d:Object.fromEntries(Object.entries(d).filter(([k])=>!['l1','lc','bad','vd','sv','gv'].includes(k)))}))},O=otoSozai({race:old,F:features(old),kind:'良'}),at=OTO.indexOf('地元の選手');assert.ok(O.every(q=>[...q].slice(at).every(x=>x===0)));const K=SPORTS.get('auto').kuse;assert.equal(K.late.from,at);assert.deepEqual([K.late.has(r),K.late.has(old)],[true,false]);
});
test('中央競馬：日と場ごとの馬場の速さを差し引いて、時計をくらべる。東西・遠征・乗り替わり・重さの変化も出す',()=>{
  const win=(s,m,lvl,slow)=>({surf:s,dist:m,lvl,boats:[{n:1,rank:1,time:+(stdOf(s,m)+slow*m/1000).toFixed(1)},{n:2,rank:2,time:999}]});
  const L=[win('芝',1200,1,1.66),win('芝',1600,1,1.66),win('芝',2000,1,1.66),win('芝',1800,1,1.66),win('芝',2400,1,1.66)],v=babaOf(L);assert.ok(Math.abs(v+1.5*5/6.5)<.06,'おそい馬場はマイナス。少ないレースでは0に寄せる '+v);assert.equal(babaOf(L.slice(0,2)),null);assert.equal(babaOf([win('障',3000,1,0),win('芝',1200,1,0),win('芝',1200,1,0)].map(r=>r)),null,'障害は数えない');
  // 同じ時計でも、おそい馬場で出したほうが速い
  const T=new KeibaTecho(),place=(code,venue,races)=>({code,venue,races});T.add({day:'2026-11-01',places:[place(3,'福島',L.map((r,i)=>({...r,no:i+1,boats:[...r.boats,{n:3,h:'uma'+i,rank:3,time:95.5,tk:'t1',jk:'j1',kg:55}]}))),place(5,'東京',[1,2,3,4,5].map(i=>({surf:'芝',dist:1600,lvl:1,no:i,boats:[{n:1,rank:1,time:94.8},{n:3,h:'umb'+i,rank:3,time:95.5,tk:'t2',jk:'j2',kg:55}]})))]});
  const race={day:'2026-12-01',venue:'中山',surf:'芝',dist:1600,lvl:1},sp=h=>chara(T.runs(h),race,{techo:T}).sp;assert.ok(sp('uma1')>sp('umb1')+.8,sp('uma1')+' '+sp('umb1'));assert.ok(T.baba('2026-11-01','福島','芝')<-1&&Math.abs(T.baba('2026-11-01','東京','芝'))<.3&&T.baba('2026-11-01','札幌','芝')===0);
  // 東西：よく出す競馬場から見分ける。所属が書いてあれば、そちらを使う
  for(let i=2;i<7;i++)T.add({day:'2026-11-0'+i,places:[place(8,'京都',[{surf:'ダ',dist:1800,lvl:1,no:1,boats:[1,2,3,4,5,6].map(n=>({n,rank:n,time:113+n/5,tk:n===1?'nishi':'t9'+n,jk:n===1?'j3':n===6?'j1':'j4'+n}))}])]});const c=(o,v='中山')=>chara(T.runs('uma1'),{...race,venue:v},{techo:T,kg:57,...o});
  assert.deepEqual([c({tk:'nishi'}).we,c({tk:'nishi'}).en,c({tk:'nishi'},'阪神').en,c({tk:'nishi'},'札幌').en,c({tk:'t1'}).we,c({tk:'dare'}).we],[1,1,undefined,undefined,0,undefined]);assert.deepEqual([c({tk:'t1',ts:1}).we,c({tk:'t1',ts:1}).en],[1,1]);assert.equal(c({}).kd,2);assert.ok(c({jk:'j3'}).jd>0,'前より良い騎手');assert.equal(c({jk:'j1'}).jd,undefined);
  const U=KeibaTecho.from(JSON.parse(JSON.stringify(T)));assert.deepEqual(chara(U.runs('uma1'),race,{techo:U,tk:'nishi',kg:55}),chara(T.runs('uma1'),race,{techo:T,tk:'nishi',kg:55}));{const j=JSON.parse(JSON.stringify(T));for(const k of ['ba','tv','sr'])delete j[k];assert.ok(KeibaTecho.from(j).runs('uma1').length,'前の版の手帳も読める')}
});
test('中央競馬：出馬表の父・母の父・ブリンカー・所属を、名前を残さずに読む。父ごとの成績は、これからのレースでためる',()=>{
  const W=keibaWorld({seed:5,places:[6]}),day=W.days?.[0]||'2026-12-27',r=W.day?.(day)?.[0]?.races?.[2]||W.at?.(day,6,3),C=parseCard(W.card(r));assert.ok(C.riders.length>4&&C.riders.every(x=>x.sr===hashOf('カクウノチチ')&&/^[0-9a-f]{8}$/.test(x.bs)&&x.bs!==x.sr&&x.ts===0),JSON.stringify(C.riders[0]).slice(0,400));assert.deepEqual(C.riders.filter(x=>x.bl).map(x=>x.n),[2]);assert.doesNotMatch(JSON.stringify(C),/カクウノ/);
  const T=new KeibaTecho(),card={places:[{code:6,venue:'中山',races:[{no:3,riders:C.riders}]}]},K=d=>({day:d,places:[{code:6,venue:'中山',races:[{no:3,surf:r.surf==='障'?'芝':C.surf,dist:1600,lvl:1,boats:C.riders.map((x,i)=>({n:x.n,rank:i+1,time:95+i/10}))}]}]});for(let i=1;i<9;i++)T.add(K('2026-12-0'+i),card);
  const e=T.sr.get(hashOf('カクウノチチ')+'|'+C.surf);assert.ok(e[2]===8*C.riders.length&&Math.abs(e[0]-e[1])<1e-9,'全員が同じ父なら、差は0');const x=umaRace({day:'2026-12-28',venue:'中山',race:{...C,no:3},techo:T,at:'2026-12-28T00:00:00Z'});assert.ok(x.riders.every(b=>b.d.sr===0));assert.deepEqual(x.riders.filter(b=>b.bl).map(b=>b.n),[2]);
  const Q=umaSozai({race:x,X:table(x)});assert.ok(Q.every(q=>q.length===UMA.length&&[...q].every(Number.isFinite)));assert.deepEqual(Q.map(q=>q[UMA.indexOf('ブリンカー')]),x.riders.map(b=>b.n===2?1:0));const L=SPORTS.get('keiba').kuse.late;assert.deepEqual([L.from,L.has(x),L.has({riders:x.riders.map(({bl,d,...b})=>({...b,d:{}}))})],[UMA.indexOf('父の産駒の成績'),true,false]);
});
test('途中から足した素材：欄のあるレースだけを、日付で2つに分けて見る（オートの公式データ・中央競馬の父も、競艇の直前情報と同じ扱い）',()=>{
  const names=['あ','い','新'],K=new Kuse(names,{base:1,late:2});assert.equal(K.late,2);
  let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647;for(let i=0;i<600;i++){const n=6,late=i>=300,Q=Array.from({length:n},()=>[0,r()<.5?1:0,late&&r()<.5?1:0]),w=Q.map(q=>Math.exp(1.1*q[2])),O=[],left=[...w.keys()];while(O.length<3){const t=left.reduce((a,j)=>a+w[j],0);let z=r()*t,j=0;while((z-=w[left[j]])>0&&j<left.length-1)j++;O.push(left.splice(j,1)[0])}K.add({X:Q.map(q=>Float64Array.from([q[0]])),O,G:[1,1,1]},Q.map(q=>Float64Array.from(q)),i<300?0:1,late?'d'+String(i).padStart(4,'0'):null)}
  const g=K.steps({mu:Float64Array.of(0),P:[10]});let x;while(!(x=g.next()).done);assert.deepEqual(x.value.all[0]?.pair,['新',null],JSON.stringify(x.value.all.slice(0,3)));
});
