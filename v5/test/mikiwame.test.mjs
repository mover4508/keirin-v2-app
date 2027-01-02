// 7.8.0：見送りの基準の作り直し。線は点数に合わせる。全部の情報で見込みを直せるかを見張り、効くと分かったときだけ使う
import test from 'node:test';
import assert from 'node:assert/strict';
import {Mikiwame,MIRU_MONO,TSUYOSA,MAKE,MIN} from '../core/mikiwame.mjs';
import {miSen,naosuP,erande} from '../core/kumiai.mjs';
import {erabu,skipDecision,validSkip,SKIP_UNI,imaNo,chijimu} from '../core/hou.mjs';
import {policyDefaults,withPolicyDefaults} from '../core/policy.mjs';
import {policyMoves} from '../core/moves.mjs';
import {replay,copyBrain,learnOne,newBrain,look} from '../core/brain.mjs';
import {foldBrain,unfoldBrain} from '../core/utsushi.mjs';
import {System,emptyState} from '../core/system.mjs';
import {rng} from '../core/explore.mjs';
import '../auto/hontai.mjs';
import {world} from './world.mjs';
const R=world(150,{seed:21,shiki:true}),now0='2027-01-31T00:00:00Z',near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<=e,a+' と '+b);
const B=replay(R,{pol:withPolicyDefaults({houMin:1e-4,miMin:.01})}),HS=[...B.derived.values()].map(d=>d.lite?.hou).filter(H=>H?.nerai);

test('見送りの線は点数に合わせる：3点の線（miMin）を元に、点数が少ないほど低く、多いほど高い。下げ方が0なら同じ線、1なら点数に比例。学習のループが、線も下げ方も動かす',()=>{
  const p=withPolicyDefaults({});near(miSen(p,3),.235);near(miSen(p,2),.1919,1e-4);near(miSen(p,1),.1357,1e-4);near(miSen(p,7),.359,1e-4);const a={...p,miTen:0},b={...p,miTen:1};for(const n of [1,2,3]){near(miSen(a,n),.235);near(miSen(b,n),.235*n/3)}
  const M=policyMoves(p,{},null).filter(m=>/^miMin|^miTen/.test(m.id));assert.deepEqual(M.map(m=>m.id).sort(),['miMin+','miMin-','miTen+','miTen-']);assert.ok(M.every(m=>m.value.miMin>=.01&&m.value.miTen>=0&&m.value.miTen<=1));
  assert.equal(policyMoves({...p,miTen:1},{},null).filter(m=>m.id==='miTen+').length,0);for(const bad of [-1,2,'x',NaN,undefined])assert.equal(withPolicyDefaults({miTen:bad}).miTen,.5);
  let buy=0,skip=0;for(const H of HS){const v={...p,houMin:.01},d=erabu(H,v);if(d){buy++;assert.ok(d.P/(H.nerai.hi??1)>=miSen(v,d.tickets.length)-1e-7)}else{const s=skipDecision(H,v);assert.ok(s);if(s.miokuri.kind!==SKIP_UNI)continue;skip++;const x=erande(H.nerai,v,v.obi,true,v.masu);assert.ok(x.P<miSen(v,x.ids.length));assert.equal(s.miokuri.moshi.length,x.ids.length);assert.equal(s.miokuri.ten,x.ids.length);assert.ok(s.miokuri.best<s.miokuri.min);}}
  assert.ok(buy>10&&skip>=1,buy+'/'+skip);
});
test('見込みの直し：0なら、そのまま。プラスなら上がり、マイナスなら下がる。0と1をこえない。直しは、見送りの線と比べるときだけに使い、組・見込みの数字は変えない',()=>{
  assert.equal(naosuP(.2,0),.2);assert.equal(naosuP(0,1),0);assert.ok(naosuP(.2,.5)>.2&&naosuP(.2,-.5)<.2);for(const P of [1e-6,.5,1])for(const s of [-1,1])assert.ok(naosuP(P,s)>0&&naosuP(P,s)<1);
  const p=withPolicyDefaults({houMin:.01}),H=HS.find(H=>{const d=erabu(H,p);return d&&d.P<.3}),d=erabu(H,p),v={...p,miMin:d.P/(H.nerai.hi??1)*.9/(d.tickets.length/3)**.5};assert.ok(erabu(H,v));
  const X={...H,nerai:{...H.nerai,mi:-.8}};assert.equal(erabu(X,v),null);const s=skipDecision(X,v);assert.equal(s.miokuri.kind,SKIP_UNI);assert.equal(s.miokuri.naoshi,-.8);
  const up=erabu({...H,nerai:{...H.nerai,mi:.8}},v);assert.deepEqual(up.tickets,d.tickets);assert.equal(up.P,d.P);
  const f={...chijimu({...s,hou:s.h,type:'標準',kubun:H.kubun,stars:1,starValue:0,cap:3}),stake:0};assert.ok(validSkip(f)&&imaNo(f));assert.equal(JSON.parse(JSON.stringify(f)).miokuri.naoshi,-.8);
});
test('見張る情報は60より多い。名前は重ならない。どのレースでも、分からない情報があっても止まらず、数字だけを出す。結果を先に見ない',()=>{
  assert.ok(MIRU_MONO.length>=60);assert.ok(!MIRU_MONO.some(([k])=>/みんな|人気|うまみ/.test(k)),'市場の見方は、材料に入れない（7.11.0）');assert.equal(new Set(MIRU_MONO.map(x=>x[0])).size,MIRU_MONO.length);assert.ok(!MIRU_MONO.some(([k])=>/オッズ/.test(k)));
  const r=R[120],b=newBrain({pol:B.pol});for(const x of R.slice(0,120))learnOne(b,x,false);const {result,...saki}=r;
  const a=look(b,saki),c=look(b,{...r,odds:undefined});assert.ok(a.miru.v.some(Number.isNaN),'分からない情報');assert.ok([...a.miru.z,...a.miru.S].every(Number.isFinite));assert.deepEqual(a.miru.v,c.miru.v,'結果があってもなくても、材料は同じ');
  for(const x of [{...saki,weather:null,groups:[],close:null,runs:undefined},{...saki,riders:saki.riders.map(z=>({...z,score:undefined,sz:undefined,B:undefined,form:undefined}))}]){const q=look(b,x);if(q.miru)assert.ok([...q.miru.z,...q.miru.S].every(Number.isFinite))}
});
test('効く情報があれば、自動で使い始める。無ければ、使わない',()=>{
  // H を作らずに、学ぶ所だけを確かめる：1つの情報が、本当の当たりを動かす世界と、動かさない世界
  const run=(kiki,seed)=>{const M=new Mikiwame(),r=rng(seed),K=MIRU_MONO.length;const race=i=>({race:{id:i,date:'2027-01-'+(1+i%28),venue:'試験'}});
    for(let i=0;i<900;i++){const v=Float64Array.from({length:K},()=>r()*2-1),P=.17,z=new Float64Array(K+1);z[0]=1;for(let k=0;k<K;k++){const n=M.m[3*k],s=M.m[3*k+2];if(n>=30&&s>0)z[k+1]=(v[k]-M.m[3*k+1])/Math.sqrt(s/n)}
      // look と同じ計算を、材料だけ差し替えて行う
      const a=M.naosu(v,P,['1-2-3']);const y=r()<naosuP(P,kiki*v[0]);M.learn(race(i),a,{pay:1000,k:'1-2-3',finish:(y?[1,2,3]:[4,5,6]).map((n,j)=>({rank:String(j+1),n}))})}return M};
  const a=run(2.2,3),b=run(0,4);assert.ok(a.ima!=null,a.e.join());assert.equal(a.summary().tsukau,true);assert.equal(a.summary().kiku[0].k,MIRU_MONO[0][0]);assert.ok(a.summary().kiku[0].w>0);assert.equal(b.ima,null,b.e.join());assert.equal(b.summary().tsukau,false);
  const c=new Mikiwame();assert.equal(c.ima,null);assert.deepEqual(c.e,[...TSUYOSA.map(()=>MAKE),0]);
});
test('写し・途中からの続き・記録し直しで、答えが1けたも変わらない。学んだレースが少ない間は、直さない',()=>{
  const s=b=>JSON.stringify([b.miki.n,[...b.miki.g],b.miki.e,[...b.miki.hi],[...b.miki.ba],b.miki.saikin]),pol=B.pol,A=newBrain({pol});for(const x of R.slice(0,130))learnOne(A,x,false);const c=copyBrain(A),u=unfoldBrain(foldBrain(copyBrain(A)));for(const x of R.slice(130)){learnOne(A,x,false);learnOne(u,x,false)}
  assert.ok(c.miki.n<A.miki.n,'写しは、元が先へ進んでも変わらない');for(const x of R.slice(130))learnOne(c,x,false);assert.equal(s(c),s(A));assert.equal(s(u),s(A));assert.equal(s(B),s(A));
  const k=newBrain({pol});for(const x of R.slice(0,MIN-20)){learnOne(k,x,false)}assert.ok(look(k,R[MIN]).miru.S.every(x=>x===0));
});
test('前の線のまま使い始めた案があっても、見送りの線は新しい初めの値から始める。あとで学習が変えた線は、そのまま使う',()=>{
  const {tenNashi,...old}=withPolicyDefaults({miMin:.084,houMin:.06,honYen:1300});void tenNashi;const go=v=>{const s=new System(emptyState(now0),{now:()=>now0});s.append('adopt',{kind:'policy',value:v,change:'学習が使い始めた案'});s.rebuild();return s.pol};
  const a=go(old);assert.deepEqual([a.miMin,a.miTen,a.houMin,a.honYen],[policyDefaults.miMin,policyDefaults.miTen,policyDefaults.houMin,1300]);const b=go(withPolicyDefaults({miMin:.19,miTen:.3}));assert.deepEqual([b.miMin,b.miTen],[.19,.3]);
});
test('成績の「見送りの答え合わせ」：これまでのレースを、予想する側と見送る側に分ける。両方を足すと、選べる組があって払戻の分かるレースになる。画面用の線と、見張りの様子も出す',()=>{
  const s=new System(emptyState(now0),{now:()=>now0});s.append('import',{from:'試験',races:R});s.rebuild();s.pol={...s.pol,houMin:.03,miMin:.2};s.brain.pol=s.pol;s._rule=null;const S=s.summary(),Z=S.hou.sai,O=[...s.outcome(s.pol).values()];
  assert.ok(Z.mi.n>0&&Z.mi.stake>=100*Z.mi.n&&Z.mi.stake<=3000*Z.mi.n);assert.ok(Z.mi.n<=O.filter(x=>!x.stake).length);assert.ok(Z.mi.hit<=Z.mi.n);assert.deepEqual(S.sen.mi,[1,2,3,4,5,6,7,8,9].map(n=>+miSen(s.pol,n).toFixed(4)));assert.equal(S.sen.miki.kazu,MIRU_MONO.length);assert.ok(S.sen.miki.n>100);
  assert.ok(s.varsList().some(v=>v.name==='見送る線'&&/5点なら/.test(v.value))&&s.varsList().some(v=>v.name==='見送りの見極め'));assert.deepEqual(s.kimari(true).filter(r=>r.bad.length),[]);
});
test('版が替わったとき、前の線の上で調べていた買い方の案は1回だけ終える。予想の案は残す。学習のノートに、変えたことを書く',()=>{
  const s=new System(emptyState(now0),{now:()=>now0});s.append('import',{from:'試験',races:R.slice(0,40)});s.rebuild();const J=JSON.parse(JSON.stringify(s.exportJSON())),loop={...J.loop,applied:(J.loop?.applied||[]).filter(x=>x!=='7.8.0-見送り'&&x!=='7.11.0-点数'),rounds:9,trials:[{id:'x',kind:'policy',value:{},change:'前の線の案',need:10},{id:'y',kind:'model',value:{},change:'予想の案',need:10}]};
  const z=new System({...s.state,loop},{now:()=>now0});assert.deepEqual(z.state.loop.trials.map(t=>t.kind),['model']);assert.match(z.state.loop.metaLog.at(-1).text,/点数の上限をなくした/);assert.ok(z.state.loop.metaLog.some(x=>/見送りの基準を作り直した/.test(x.text)));const n=z.state.loop.metaLog.length;z.tanChange();assert.equal(z.state.loop.metaLog.length,n);
});
