import test from 'node:test';
import assert from 'node:assert/strict';
import {keirinHi} from './hi.mjs';
import {open,base,clean} from './gamen.mjs';
import {skipHidden,MI_OK,MI_POLICY_ID} from '../core/miokuri.mjs';
import {SKIP_KIND} from '../core/hou.mjs';
import {sha256,canonical} from '../core/sha256.mjs';
import {hitotsu} from '../zentai.mjs';

const compare=v=>({...v,reviewGate:{...v.reviewGate,decision:'比較専用',reasons:['RESEARCH_ONLY']}});
test('見送りだけを非表示にする（記録だけ・旧予想・比較専用・未取得・他競技を誤って隠さない）',()=>{
 const v={source:'v5',tickets:[{k:'1-2-3'}],stake:100,reviewGate:{kind:MI_OK,decision:'見送り',actualStake:0}};
 assert.equal(skipHidden(v),true);assert.equal(skipHidden({...v,reviewGate:{...v.reviewGate,actualStake:100}}),false);
 assert.equal(skipHidden(compare(v)),false);assert.equal(skipHidden({...v,reviewGate:undefined}),false);
 assert.equal(skipHidden({...v,legacyForecast:true}),false);assert.equal(skipHidden(v,'auto'),false);assert.equal(skipHidden({...v,sport:'fune'}),false);
 const skip={source:'v5',tickets:[],stake:0,miokuri:{kind:SKIP_KIND}};assert.equal(skipHidden(skip),true);assert.equal(skipHidden({...skip,miokuri:undefined,status:'対象外'}),false);
 assert.equal(skipHidden({...skip,stake:100}),false);assert.equal(skipHidden({...skip,source:'v4'}),false);
});
test('見送り非表示：予想・結果待ち・結果一覧・次の競輪の案内から外し、保持した仮想成績と学習履歴は変わらない',async t=>{
 const x=keirinHi(t,{places:['熊本'],rounds:6,every:20,seed:21});await x.until('11:20');
 const raw=x.summary(),now=Date.parse(raw.now),up=raw.pending.filter(v=>Date.parse(v.close)>now),done=raw.races.filter(v=>v.result);
 assert.ok(up.length>=3&&done.length>=1);
 const patch=(v,o)=>({...v,...o,venue:o.venue||v.venue,label:(o.venue||v.venue)+' '+v.round+'R'});
 const held=patch(up[0],{venue:'非表示予想甲'}),shown=patch(compare(up[1]),{venue:'表示比較乙'}),legacy=patch({...up[2],reviewGate:undefined,legacyForecast:true},{venue:'表示旧予想丙'});
 const skipped=patch({...up[3]||up[0],miokuri:{kind:SKIP_KIND,reason:'対象候補なし'},tickets:[],stake:0},{id:'skip-explicit',venue:'非表示候補なし丁'});
 const old=patch(done[0],{venue:'非表示結果戊'}),passed=patch(compare(done[0]),{id:'old-visible',venue:'表示結果己'});
 const wait=patch({...held,close:new Date(now-600000).toISOString()},{id:'wait-hidden',venue:'非表示待ち庚'});
 const missing=patch({...shown,reviewGate:undefined,close:new Date(now-600000).toISOString()},{id:'wait-visible',venue:'未取得待ち辛'});
 const races=[held,shown,legacy,skipped,old,passed,wait,missing],pending=[held,shown,legacy,skipped,wait,missing],S={...raw,...base(),races,pending};
 const before=JSON.stringify(S),stateBefore=JSON.stringify(x.sys.state.events);
 const orig=new Map([[shown.id,up[1].id],[legacy.id,up[2].id],[passed.id,done[0].id],[missing.id,up[1].id]]);const a=await open({sums:{keirin:S},race:(k,id)=>{const v=races.find(v=>v.id===id);return {...x.detail(orig.get(id)||id),...v}}});
 try {
   const y=await a.all('yoso');clean(y);assert.match(y,/表示比較乙/);assert.doesNotMatch(y,/表示旧予想丙/);assert.match(y,/未取得待ち辛/);
   for(const name of ['非表示予想甲','非表示候補なし丁','非表示待ち庚','非表示結果戊'])assert.ok(!y.includes(name),name);
   const k=await a.all('kekka');clean(k);assert.match(k,/表示結果己/);assert.match(k,/未取得待ち辛/);
   for(const name of ['非表示予想甲','非表示候補なし丁','非表示待ち庚','非表示結果戊'])assert.ok(!k.includes(name),name);
   const z=hitotsu(races,held.date,true);assert.ok(z.ahead.some(v=>v.venue==='表示比較乙'));assert.ok(!z.ahead.some(v=>v.venue==='非表示予想甲'));assert.equal(z.all.n,[old,passed].filter(v=>['的中','不的中'].includes(v.status)).length);
   assert.equal(JSON.stringify(S),before);assert.equal(JSON.stringify(x.sys.state.events),stateBefore);
   const policy=sha256('7.1.11'+'|'+canonical(x.sys.cfg)+'|'+canonical(x.sys.pol));assert.equal(MI_POLICY_ID,'7.1.11');assert.equal(x.sys.gate(x.sys.races.get(up[0].id).frozen,x.now()).policy,policy);
 }finally{a.close()}
 const allHidden={...raw,...base(),races:[held,old],pending:[held],fetch:{...raw.fetch,nextFirst:{at:held.close,race:held.venue+held.round+'R',left:1}}};
 const b=await open({sums:{keirin:allHidden},race:()=>held});try{const y=await b.all('yoso');assert.match(y,/現在、表示する予想はありません/);assert.doesNotMatch(y,/非表示予想甲|今日の予想は終わりました/);const k=await b.all('kekka');assert.match(k,/表示する結果はありません/);assert.doesNotMatch(k,/非表示結果戊/)}finally{b.close()}
});
