// 荒れの見込み（オッズが締切までに動く幅）と、穴・大穴専用の中身（6.23.0）
import './mae-hou.mjs';
import test from './mae.mjs';
import assert from 'node:assert/strict';
import {world} from './world.mjs';
import {outlookOf,outlookP,Haba,payClass,policyDefaults,withPolicyDefaults,decide,aimOf,aimClass,spreadOf} from '../core/policy.mjs';
import {replay} from '../core/brain.mjs';
import {Hist} from '../core/ranked.mjs';
import {policyOutcome} from '../core/explore.mjs';
import {policyMoves} from '../core/moves.mjs';
import {pdca,raceLedger} from '../core/pdca.mjs';
import {System,emptyState} from '../core/system.mjs';
System.guard=true;

test('荒れの見込み：境目のすぐ上の組を「必ず荒れ」と言い切らない。幅0なら前の出し方と同じ',()=>{
  const x={pm:[.6,.4],odds:[5.1,30],gamma:1,dmed:1},cuts=[500,1500],P=ch=>outlookOf(x,cuts,{...policyDefaults,...ch},new Haba(),50000);
  assert.deepEqual(P({typeSpread:0}),[0,.6,.4]);assert.deepEqual(P({typeSpread:0}),outlookP(x,{cuts}));
  const s=P({});assert.ok(Math.abs(s[0]+s[1]+s[2]-1)<1e-9);assert.ok(s[0]>.27&&s[0]<.3,'510円の組は、半分近くが500円より下になる '+s[0]);assert.ok(s[2]>.39&&s[2]<.41,'30倍の組は、1,500円の境目から遠いのでほとんど変わらない '+s[2]);
  assert.equal(outlookOf(x,null,policyDefaults,new Haba(),1),null);
});
test('荒れの見込み：動く幅は、票数の区分ごとに記録から学ぶ。3連単があれば、来やすさと締切のオッズの見込みで出す',()=>{
  const H=new Haba();assert.equal(H.of('3万票〜',.3,10),.3);for(let i=0;i<200;i++){H.add('3万票〜',[i%2?1.1:1/1.1]);H.add('〜300票',[i%2?1.8:1/1.8])}
  assert.ok(Math.abs(H.of('3万票〜',.3,10)-Math.log(1.1))<.03);assert.ok(Math.abs(H.of('〜300票',.3,10)-Math.log(1.8))<.03);H.add('x',[9999,NaN,0,null]);assert.ok(H.of('x',.3,1)<1,'1回の大きな動きに引っ張られない');
  const c=H.copy();c.add('x',[1]);assert.notEqual(c.of('x',.3,1),H.of('x',.3,1),'写しを足しても、元は変わらない');
  const x={pm:[.6,.4],odds:[5.1,30],gamma:1,dmed:1,p3:[.5,.5],qc:[.2,.8],oc:[9,40]},a=outlookOf(x,[500,1500],policyDefaults,H,1),b=outlookOf(x,[500,1500],{...policyDefaults,typeTan:false},H,1);assert.ok(Math.abs(a[2]-.8)<.06&&b[2]<.55,'3連単の見方 '+a[2]+'／3連複の見方 '+b[2]);
});
test('荒れの見込み：締切までにオッズが動く世界では、動く幅を入れた方が結果の荒れ方をよく当てる。案の試算は、本番の計算と同じ答え',()=>{
  const races=world(240,{seed:5,flow:.4}),loss=ch=>{const B=replay(races,{pol:{...policyDefaults,...ch}});let l=0,n=0;for(const r of races){const d=B.derived.get(r.id);if(!d.cuts||!d.oP)continue;l-=Math.log(Math.max(1e-6,d.oP[payClass(r.result.pay,d.cuts)]));n++}return {B,l:l/n,n}};
  const hard=loss({typeSpread:0}),soft=loss({});assert.ok(soft.n>200);assert.ok(soft.l<hard.l-.02,'外れ具合 '+hard.l.toFixed(3)+'→'+soft.l.toFixed(3));
  const ids=races.map(r=>r.id);for(const [A,pol] of [[soft,{}],[hard,{typeSpread:0}]]){const o=policyOutcome(A.B.derived,withPolicyDefaults({...policyDefaults,...pol}),ids);for(const id of ids)assert.equal(o.get(id).tk,A.B.derived.get(id).decision.tickets.map(t=>t.k).join(' '),id)}
  // 今の値から作った記録で前の出し方を試算しても、前の出し方で作り直したのと、買うレースがほぼ同じになる（見込みを、案の変数で出し直しているか）
  const back=policyOutcome(soft.B.derived,withPolicyDefaults({...policyDefaults,typeSpread:0}),ids);assert.equal(ids.filter(id=>!!back.get(id).stake!==!!hard.B.derived.get(id).decision.stake).length,0);
  assert.ok(ids.some(id=>!!soft.B.derived.get(id).decision.stake!==!!hard.B.derived.get(id).decision.stake),'出し方を変えると、買うレースも変わる');
});
test('穴・大穴専用：案の一覧・計画と実績・画面に渡す中身は、荒れのレースと穴・大穴の組だけ',async()=>{
  const M=policyMoves(policyDefaults);for(const m of M)assert.doesNotMatch(m.change,/堅め|標準|中穴|本命/,m.change);assert.ok(M.some(m=>m.id.startsWith('typeSpread.'))&&M.some(m=>m.id.startsWith('typeTan.')));
  const races=world(90,{seed:8}),clock=races.at(-1).close,sys=new System(emptyState(races[0].at),{now:()=>clock});
  sys.append('import',{races:races.map(({tan,...r})=>({...r,tan}))});sys.rebuild();const S=sys.summary();
  assert.equal(S.bandCompare,undefined);const A=S.anaCompare;assert.deepEqual(A.rows.map(x=>x.name),['穴','大穴']);
  const o=sys.outcome(sys.pol),n=[...o.values()].filter(x=>x.stake);assert.equal(A.races,n.length);assert.ok(A.races>5);assert.equal(A.rows[0].pts+A.rows[1].pts,n.reduce((a,x)=>a+x.stake/100,0));assert.equal(A.rows[0].back+A.rows[1].back,n.reduce((a,x)=>a+x.profit+x.stake,0));
  for(const h of [...S.pdca.hyp,...S.pdca.actions])assert.doesNotMatch(h.text,/堅め|標準|中穴|本命/,h.text);for(const v of S.learning.vars)assert.doesNotMatch(v.name+v.value,/堅め|標準|中穴|本命/,v.name+v.value);
  assert.equal(S.kubun.M[2].reduce((a,b)=>a+b,0),S.races.filter(v=>v.type==='荒れ'&&v.cuts).length);
});
test('計画と実績：荒れのレースで買った分だけを数える。原因は「的中のずれ」と「オッズの下がり」の2つ',()=>{
  const row=(i,hit)=>({id:'r'+i,date:'2026-12-20',type:'荒れ',stars:3,P:.1,Pq:.1,plan:75,stake:200,hit,back:hit?2000:0,sim:[{p:.1,pay:750}],luck:hit?1925:-75,drop:0,gami:false,mins:5,repaste:0,fetched:true});
  const P=pdca(Array.from({length:20},(_,i)=>row(i,i<2)),{sim:false});assert.deepEqual(P.check.causes.map(c=>c.name),['的中のずれ','オッズの下がり']);assert.equal(P.check.types,undefined);assert.equal(P.hyp.filter(h=>h.key.startsWith('hit')).length,1);assert.equal(P.check.totals.hits,2);
});
test('変えたことの確かめ：画面には短い言い方で出す。今の買い方の当たりの目安は、締切後のオッズから出した確率の平均',()=>{
  const races=world(60,{seed:4}),clock=races.at(-1).close,sys=new System(emptyState(races[0].at),{now:()=>clock});sys.append('import',{races});sys.rebuild();
  sys.state.loop.post=[{kind:'policy',prev:{...sys.pol,typeSpread:0},value:{...sys.pol},change:'長い説明',since:0,done:false,byVersion:'6.23.0'}];const P=sys.postChecks();assert.ok(P.length&&P.some(x=>x.short==='荒れる見込みに、オッズが締切までに動く幅と、3連単のオッズを入れた'),JSON.stringify(P.map(x=>x.change.slice(0,30))));
  const h=sys.anaCompare().hope,o=[...sys.outcome(sys.pol)].filter(([,x])=>x.stake);assert.equal(h.n,o.length);assert.ok(Math.abs(h.p-o.reduce((a,[id,x])=>a+sys.yard.value(id,x.tk.split(' ')).p,0)/o.length)<1e-12);assert.ok(h.p>0&&h.p<1);
});

// ── 6.36.0：穴の狙いやすさ（買うレースの選び方）
test('穴の狙いやすさ：買う組の見込みと来やすさから出す。3連単が無ければ出さない。荒れそうにないレースは外す',()=>{
  const keys=['1-2-3','1-2-4','1-2-5','1-3-4'],q=Float64Array.from([.5,.08,.06,.05]),L={keys,odds:[2,12,15,20],oc:[2,12,15,20],pm:[.375,.0625,.05,.0375],cum:[0,.4,.5,.6],cuts:[430,1400],ana:900,big:1e9,dmed:1,honest:1,p3:true},p=withPolicyDefaults({aimPow:0});
  const T=decide(L,q,'荒れ',p,1).tickets.map(t=>keys.indexOf(t.k)),ev=T.reduce((a,i)=>a+q[i]*L.oc[i],0)/T.length,pp=T.reduce((a,i)=>a+q[i],0);assert.ok(Math.abs(aimOf(L,q,p)-ev)<1e-12);assert.ok(Math.abs(aimOf(L,q,withPolicyDefaults({aimPow:.5}))-ev*Math.sqrt(pp))<1e-12);assert.equal(aimOf({...L,p3:null},q,p),null);
  const A=new Hist(),R=new Hist();for(let i=1;i<=30;i++){A.add(i/30,7);R.add(i/30,7)}const c=(a,r,x)=>aimClass(a,r,A,R,7,withPolicyDefaults(x||{}),9);
  assert.equal(c(.9,.9).type,'荒れ');assert.equal(c(.5,.9).type,'標準');assert.equal(c(.9,.05).type,'標準','荒れそうにない下2割は、見込みが良くても買わない');assert.equal(c(.9,.05).gated,true);assert.equal(c(.9,.05,{aimGate:0}).type,'荒れ');
});
// 6.38.0：票の散らばりと厚み。初めは0（見ない）で、ループが動かす
test('穴の狙いやすさ：1番人気に票が集まるほど下げ、票が多いほど上げる。0なら何も変えない。本番と試算は、動かしたあとも同じ答え',()=>{
  const p=withPolicyDefaults({});assert.equal(p.aimFav,0);assert.equal(p.aimVote,0);assert.equal(spreadOf({pm:[.5,.3,.2],votes:9000},p),1);assert.equal(spreadOf({pm:[.5,.3,.2]},{...p,aimVote:.1}),1,'票の数が分からなければ見ない');
  assert.ok(spreadOf({pm:[.6,.4]},{...p,aimFav:1})<spreadOf({pm:[.2,.2,.2,.2,.2]},{...p,aimFav:1}));assert.ok(spreadOf({pm:[.5,.5],votes:2e4},{...p,aimVote:.1})>spreadOf({pm:[.5,.5],votes:2e3},{...p,aimVote:.1}));
  const W=world(110,{seed:31}),pol={...p,aimFav:1,aimVote:.1},go=q=>{const B=replay(W,{pol:q});return [B,policyOutcome(B.derived,q,W.map(r=>r.id))]},[B,o]=go(pol),[,o0]=go(p);let n=0,moved=0;
  for(const [id,d] of B.derived){const x=o.get(id);if(!x)continue;n++;assert.equal(x.tk,d.decision.tickets.map(t=>t.k).join(' '));if(x.tk!==o0.get(id).tk)moved++}
  assert.ok(n>60);assert.ok(moved>0,'買うレースが変わる');
  assert.deepEqual(policyMoves(p).filter(m=>/^aim(Fav|Vote)/.test(m.id)).map(m=>m.id),['aimFav+','aimVote+'],'0より下げる案は作らない');
});
test('穴の狙いやすさ：本番の計算と、学習のループの試算は同じ答え。買う数は全体の3分の1ほど',()=>{
  const s=new System(emptyState('2026-12-01T00:00:00Z'),{now:()=>'2027-01-01T00:00:00Z'});s.append('import',{from:'試験',races:world(260,{seed:9})});s.rebuild();const o=s.outcome(s.pol);let n=0,buy=0,by=0;
  for(const [id,d] of s.brain.derived){const x=o.get(id);if(!x)continue;n++;assert.equal(x.tk,d.decision.tickets.map(t=>t.k).join(' '));if(x.stake)buy++;if(d.by==='穴の狙いやすさ'){by++;assert.ok(d.value>0);if(d.type==='荒れ')assert.ok(d.value>=d.bounds[1])}}
  assert.ok(by>200,String(by));assert.ok(buy/n>.2&&buy/n<.42,String(buy/n));
});

