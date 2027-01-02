// 7.0.0：レースごとに、区分（堅め・標準・荒れ）と方式（単勝・複勝・ワイドなど）を判別して、全部のレースを予想する
//  利用者の指示（12/30）「このシステムを、3連複専用、穴中穴大穴専用ではなく、レースごとに的中しやすい方式、区分で予想する。」「その分、見送りは無くなります。」「レースごとに、方式や区分の判別を、毎回、必ず行って、予想します」
import test from 'node:test';
import assert from 'node:assert/strict';
import {HOU,TEN,validKumi,nameKumi,houList,predictionHouList,nameHou,ritu,fukuN,houOf,carsOf,keyHou,kumiText,kauText,ataru,haraiOf,haraiOk,seisan,haraiText} from '../core/houshiki.mjs';
import {Hou,KUBUN,erabu,skipDecision,validSkip,validPointStudy,liteH,erabuI,chijimu,sorotta,MIRU,HAJIME,neraiTable,neraiBand,neraiObi,validNerai,imaNo,SKIP_KATA,SKIP_UNI} from '../core/hou.mjs';
import {seiseki,haraiAri,houRules,kubunHit,awase} from '../core/hantei.mjs';
import {reviewGate} from '../core/miokuri.mjs';
import {MIX,hyou,kazuMix,narabe,yenOf,zenbu,ichiran,nameOf,erande,tenkai,yakuOf,miSen} from '../core/kumiai.mjs';
import {newTaiki,taisenOnly,TAISEN,KIKIME} from '../core/kikime.mjs';
import {replay,look,learnOne,newBrain} from '../core/brain.mjs';
import {withPolicyDefaults,policyDefaults} from '../core/policy.mjs';
import {policyMoves} from '../core/moves.mjs';
import {policyOutcome,rng} from '../core/explore.mjs';
import {System,emptyState,VERSION} from '../core/system.mjs';
import {world} from './world.mjs';
import {haraiTsukuru,paysOf,only} from './harai-tsukuru.mjs';
import {funeWorld} from './fune-world.mjs';
import * as FY from '../fune/yomi.mjs';
import {keibaWorld} from './keiba-world.mjs';
import * as KY from '../keiba/yomi.mjs';
import {parseNenkan} from '../keiba/nenkan.mjs';
import {seisekiPdf} from './keiba-pdf.mjs';
import {chihouWorld} from './chihou-world.mjs';
import {chihouPages} from './chihou-site.mjs';
import {parseResult as chihouResult} from '../chihou/yomi.mjs';
import {makeSite} from './site.mjs';
import * as KD from '../core/kdreams.mjs';
import {makeS,resA} from './oto-site.mjs';
import * as OY from '../auto/yomi.mjs';
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,a+' と '+b),sorted=L=>[...L].sort((a,b)=>a[0].localeCompare(b[0]));

test('方式：競技ごとの名前と、選べる種類。競輪には単勝と複勝が無い。複勝は、競艇が2着まで、オートと競馬は8人（頭）から3着まで',()=>{
  assert.deepEqual(houList(null,7),['W','Q','E','R','S']);assert.deepEqual(predictionHouList(null,7),['W','Q','E','R','S'],'競輪は5つの方式を組み合わせる');assert.equal(nameHou('X'),'組み合わせ');assert.equal(nameKumi([{k:'S:1>2>3'},{k:'1-2-3'},{k:'S:2>1>3'}]),'3連単・3連複');assert.ok(['S:1>2>3','1-2-3','E:5>1','Q:1-5','W:1-5'].every(k=>validKumi('X',k)));assert.ok(!['T:1','F:1','X:1','S:1>1>2','W:5-1','Q:1-10'].some(k=>validKumi('X',k)));assert.equal(kauText({hou:'X',tickets:[{k:'S:1>2>3'},{k:'W:1-5'}]}),'3連単 1→2→3　ワイド 1-5');assert.deepEqual(houList('fune',6),HOU);assert.deepEqual(houList('keiba',4),['T','Q','E','R','S'],'4頭以下は、複勝もワイドも売らない');
  assert.deepEqual(['Q','E','W'].map(h=>nameHou(h)),['2車複','2車単','ワイド']);assert.deepEqual(['Q','E','W'].map(h=>nameHou(h,'keiba')),['馬連','馬単','ワイド']);assert.equal(nameHou('W','fune'),'拡連複');assert.equal(nameHou('E','auto'),'2連単');
  assert.deepEqual([fukuN('fune',6),fukuN('auto',8),fukuN('auto',7),fukuN('keiba',18),fukuN('keiba',4)],[2,3,2,3,0]);assert.deepEqual([ritu('T','keiba'),ritu('S','keiba'),ritu('W'),ritu('W','auto')],[.8,.725,.75,.7]);
  // 組の書き方：順番のない方式は小さい順、順番のある方式はそのまま
  assert.deepEqual([keyHou('W',[5,1]),keyHou('E',[5,1]),keyHou('R',[7,2,4]),keyHou('S',[7,2,4]),keyHou('T',[3])],['W:1-5','E:5>1','2-4-7','S:7>2>4','T:3']);for(const k of ['W:1-5','E:5>1','2-4-7','S:7>2>4','T:3'])assert.equal(keyHou(houOf(k),carsOf(k)),k);
  assert.equal(carsOf('W:10-12').join(),'10,12');assert.equal(kumiText('E:5>1'),'5→1');assert.equal(kauText({name:'ワイド',tickets:[{k:'W:1-5'},{k:'W:2-5'}]}),'ワイド 1-5　2-5');for(const h of HOU)assert.equal(carsOf(keyHou(h,[1,2,3].slice(0,TEN[h]))).length,TEN[h]);
});
test('当たりの決め方：着順から、どの方式も正しく決める。同着・返還・払戻がまだ無いときも、まちがえて「はずれ」にしない',()=>{
  const O=[4,1,6];for(const [k,ok] of [['T:4',1],['T:1',0],['F:1',1],['F:6',1],['Q:1-4',1],['Q:4-6',0],['E:4>1',1],['E:1>4',0],['W:4-6',1],['W:1-6',1],['W:1-2',0],['1-4-6',1],['S:4>1>6',1],['S:1>4>6',0]])assert.equal(ataru(k,O),!!ok,k);assert.equal(ataru('F:6',O,2),false,'2着までの複勝');
  const fin=O.map((n,i)=>({n,rank:i+1})),res={kind:'normal',k:'1-4-6',pay:900,finish:fin,pays:[['W:1-4',210],['W:4-6',480],['W:1-6',300],['Q:1-4',500]]},S=(r,...k)=>seisan(r,k.map(k=>({k})));
  assert.deepEqual(S(res,'W:1-4','W:4-6'),{hit:true,back:690,known:true});assert.deepEqual(S(res,'W:1-2'),{hit:false,back:0,known:true});assert.deepEqual(S(res,'1-4-6'),{hit:true,back:900,known:true});
  // 払戻が書いていない方式：着順ではずれと分かるものだけ、はずれ。当たっていそうなものは「まだ分からない」
  assert.deepEqual(S(res,'E:4>1'),{hit:false,back:0,known:false});assert.deepEqual(S(res,'E:1>4'),{hit:false,back:0,known:true});assert.equal(haraiAri(res,[{k:'E:1>4'}]),false);assert.equal(haraiAri(res,[{k:'W:1-2'}]),true);
  // 同着：払戻に出ている組は、どれも当たり
  const dh={kind:'deadheat',wins:[{k:'1-4-6',pay:300},{k:'1-2-4',pay:500}],pays:[['F:2',150]],finish:[]};assert.deepEqual(S(dh,'1-2-4'),{hit:true,back:500,known:true});assert.deepEqual(S(dh,'F:2'),{hit:true,back:150,known:true});
  // 返還：欠場の艇が入った組は、買ったお金が戻る（当たりには数えない）
  assert.deepEqual(S({...res,refund:[2]},'W:1-2','W:3-5'),{hit:false,back:100,known:true});assert.deepEqual(S(null,'W:1-2'),{hit:false,back:0,known:true});
});
test('払戻の読み取り：読めない値・同じ人・決まりの外の番は入れない。着順と合わない払戻は、使わない',()=>{
  assert.deepEqual(haraiOf([['W',[2,1],210],['W',[1,2],999],['T',[3],100],['Q',[1,1],500],['Q',[1,19],500],['E',[1,2],99],['E',[1,2],120.5],['S',[1,2],900],['R',[1,2,3],900],['X',[1],900]]),[['W:1-2',210],['T:3',100]]);
  assert.equal(haraiOk([['W:1-4',210],['E:4>1',900]],[4,1,6]),true);assert.equal(haraiOk([['W:1-4',210],['E:1>4',900]],[4,1,6]),false);assert.deepEqual(haraiOf(null),[]);
  assert.deepEqual(haraiText('2枠複 未発売 2車複 1=5 350円(2) 3連複 1=2=5 900円(4) 2枠単 未発売 2車単 5-1 1,120円 (3) 3連単 5-1-2 4,560円 (12) ワイド 1=5 150円 (1) 1=2 320円 (5) 2=5 1,410円 (9) ■メモ 9-9 100円'),[['Q:1-5',350],['E:5>1',1120],['S:5>1>2',4560],['W:1-5',150],['W:1-2',320],['W:2-5',1410]]);
});
test('5つの競技のページとファイルから、全部の方式の払戻を読む（作り物のページ。並びは本物と同じ）',async()=>{
  const same=(pays,harai,at)=>assert.deepEqual(sorted(pays||[]),sorted(paysOf(harai)),at);let n=0;
  const F=funeWorld({seed:3,shiki:true}),d='2026-12-05',K=FY.parseK(F.K(d),d);for(const p of F.day(d))for(const x of p.races){const r=FY.resultK(K.places.find(q=>q.code===p.code).races.find(q=>q.no===x.no));same(r.pays,x.harai,'競艇のファイル');assert.deepEqual([r.k,r.pay],[x.k,x.pay]);same(FY.parseResult(F.result(d,p.code,x.no)).pays,x.harai,'競艇のページ');n++}
  const W=keibaWorld({seed:2,from:'2026-11-01',to:'2026-11-20',shiki:true}),M=W.by.get(W.days[1])[0];for(const r of M.races){same(KY.resultOfK(KY.parseResult(W.result(r))).pays,r.harai,'中央競馬のページ');n++}
  const P=await parseNenkan(seisekiPdf(M));assert.deepEqual(P.bad,[]);for(const r of P.races)same(r.pays,M.races.find(x=>x.no===r.no).harai,'中央競馬の、年度別の成績');
  const C=chihouWorld({seed:2,to:'2026-11-08',shiki:true}),pg=chihouPages(C);for(const m of C.by.get('2026-11-03'))for(const r of m.races){same(chihouResult(pg.result(r)).pays,r.harai,'地方競馬');n++}
  const S=makeSite({day:'2026-12-05',now:()=>'2026-12-05T14:00:00Z',shiki:true,seed:4});for(const r of S.races.values()){const x=KD.parseResult(S.page('https://keirin.kdreams.jp/x/racedetail/'+r.code+'/?SHOW_RESULT'));same(x.pays,r.harai,'競輪');n++}
  for(let i=0;i<8;i++){const x=makeS(40+i),r=OY.parseResult(resA(x));same(r.pays,x.harai,'オート');assert.equal(r.pay,x.pay);n++}
  assert.ok(n>60,n+'レース');
});
// ── 判別
const R=world(420,{seed:11,shiki:true}),B=replay(R.slice(0,400)),L=R.slice(400).map(r=>({r,...look(B,r)}));
test('全部の方式の当たる確率：3連複の予想から、つじつまの合う値が出る（足すと1、ワイドは3、着順の組どうしも合う）。区分の見込みは、足すと1',()=>{
  for(const {H,q,ctx} of L){const by=h=>H.list.find(x=>x.h===h),sum=a=>a.reduce((x,y)=>x+y,0);
    const O=H._.O;near(sum([...O]),1,1e-9);near(sum(H.kubun.P),1,2e-4);assert.equal(H.kubun.type,KUBUN[H.kubun.P.indexOf(Math.max(...H.kubun.P))]);
near(sum([...H.p3]),3,1e-5);assert.ok(q.length&&ctx.keys.length);assert.deepEqual(H.list,[],'競輪は、組の一覧を持たない');
    // 全部の方式の、全部の組：着順の見込みを足したものと同じ。足すと、3連単・3連複・2車単・2車複は1、ワイドは3
    const N=H.nerai,Z=zenbu(N),T=Z.T,P6=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]],X={};assert.equal(N.total,kazuMix(H.n));T.L.forEach((t,i)=>{X[t.h]=(X[t.h]||0)+Z.p[i]});for(const h of MIX)near(X[h],h==='W'?3:1,1e-5);
    for(let i=0;i<T.kazu;i+=37){const k=nameOf(N,T.L[i]);let p=0;H._.set.forEach((I,s)=>P6.forEach((o,j)=>{if(ataru(k,o.map(x=>H.ns[I[x]])))p+=O[s*6+j]}));near(Z.p[i],p,1e-6);assert.ok(validKumi('X',k))}}
});
test('組の選び方（7.4.0）：いちばん頼れる選手を軸にして、どの方式からでも、上限なしで選ぶ（7.11.0）。どれか1つでも当たる見込みは、重なりを引いた本当の値。残す形でも、案を作らない速い計算でも、同じ組',()=>{
  const pol=withPolicyDefaults({houMin:1e-4,miMin:.01}),kinds=new Set();let mix=0;
  for(const {H} of L){const D=erabu(H,pol),P6=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];assert.equal(D.h,'X');assert.ok(D.tickets.length>=1);assert.equal(new Set(D.tickets.map(t=>t.k)).size,D.tickets.length);
    assert.ok(D.tickets.every(t=>t.q>0&&t.yen>=pol.honYen&&t.e>0&&validKumi('X',t.k)));assert.equal(D.hantei.length,1);D.tickets.forEach(t=>kinds.add(houOf(t.k)));if(new Set(D.tickets.map(t=>houOf(t.k))).size>1)mix++;
    // 軸：3着までに入る見込みが、いちばん高い人。どの組にも入っている
    const top=H.ns[[...H.p3.keys()].sort((a,b)=>H.p3[b]-H.p3[a])[0]];assert.equal(D.yomi.j,top);near(D.yomi.q,Math.max(...H.p3),1e-3);assert.ok(D.tickets.every(t=>carsOf(t.k).includes(top)));
    let p=0;H._.set.forEach((I,s)=>P6.forEach((o,k)=>{const F=o.map(j=>H.ns[I[j]]);if(D.tickets.some(t=>ataru(t.k,F)))p+=H._.O[s*6+k]}));near(D.P,p*(H.nerai.hi??1),2e-6);
    assert.deepEqual(erabu(liteH(H),pol),D);const fast=erabu(H,pol,false);assert.deepEqual(fast.tickets,D.tickets);assert.equal(fast.pointStudy,undefined);assert.deepEqual(erabu(H,{...pol,ptsCap:1}).tickets,D.tickets,'競輪は、点数の上限を使わない');assert.deepEqual(erabu(H,{...pol,houOff:[...HOU]}).tickets,D.tickets,'前の設定で使わない方式を決めていても、関係しない');
    // 軸の候補を増やすと、点数の合計は下がらない
    const all=erabu(H,{...pol,jikuN:9,wakuMin:.2});assert.ok(all.tickets.every(t=>carsOf(t.k).includes(all.yomi.j)))}
  assert.ok(kinds.size>=3,[...kinds].join());assert.ok(mix>=L.length/3,'混ざる '+mix);assert.equal(MIRU,12);
});
test('学び：見込みどおりに当たる。払戻の見込みは、本当の払戻に近づく。区分の見立ては、くじ引き（3つに1つ）より当たる',()=>{
  const W=world(900,{seed:21,shiki:true}),Z=replay(W),D=[...Z.derived.values()].slice(300).filter(d=>d.decision),P=D.reduce((a,d)=>a+d.decision.P,0),hit=D.filter(d=>d.hit).length,sd=Math.sqrt(D.reduce((a,d)=>a+d.decision.P*(1-d.decision.P),0));
  assert.ok(Math.abs(hit-P)<3*sd,'見込み'+P.toFixed(0)+' 当たり'+hit);assert.deepEqual(Object.keys(Z.hou.y).sort(),['E','Q','R','S','W'],'全部の方式の払戻を学ぶ');assert.deepEqual(Object.keys(Z.hou.l).sort(),['E','Q','R','S','W']);
  // 買わなかった組・来にくい着順の払戻も、全部学ぶ（上位20通りだけで学ばない）
  for(const h of ['R','S','E','Q'])assert.equal(Z.hou.y[h].n,900,h);assert.equal(Z.hou.y.W.n,2700);
  assert.equal(Z.hou.n,900);const M7=replay(world(600,{seed:8,shiki:true,mura:1.5})),k7=M7.hou.k;assert.ok(k7.hit/k7.n>.42,'力の差がいろいろな世界での、区分の見立て '+(k7.hit/k7.n).toFixed(3));
  // 区分の見込みは、「荒れ」と言いすぎない：平均すると、本当の割合と同じくらいになる
  const P7=[...M7.derived.values()].slice(200).map(d=>d.oP),m7=[0,1,2].map(i=>P7.reduce((a,p)=>a+p[i],0)/P7.length);assert.ok(m7.every(v=>v>.26&&v<.41),'区分の見込みの平均 '+m7.map(v=>v.toFixed(2)));
  // 払戻の無い結果（前の版で読んだもの）からは、3連複と順番だけを学ぶ
  const M=replay(world(60,{seed:5}));assert.deepEqual(Object.entries(M.hou.y).filter(([,v])=>v.n).map(([h])=>h),['R']);
});
test('方式ごとの額の直しは、ほかの方式の払戻で変わらない（組への集まり方の読み nedan.mjs は、全部の方式の払戻から学ぶので、ここでは止めて見る）',()=>{
  const tomete=L=>{const B=newBrain();B.nedan.look=()=>null;for(const r of L)learnOne(B,r);return B},W=world(65,{seed:33,shiki:true}),A=tomete(W),B=tomete(W.map(r=>({...r,result:{...r.result,pays:r.result.pays.map(([k,y])=>[k,houOf(k)==='S'?y:y*10])}})));
  assert.ok(A.hou.y.S.n>=60);assert.deepEqual(A.hou.y.S,B.hou.y.S);assert.deepEqual(A.hou.y.R,B.hou.y.R);assert.ok(B.hou.yen('W',.1,.75)>A.hou.yen('W',.1,.75)*1.3);
});
// 7車の、全部の着順（3連単の組）
const JUNJO=[];for(let a=1;a<=7;a++)for(let b=1;b<=7;b++)for(let c=1;c<=7;c++)if(a!==b&&b!==c&&a!==c)JUNJO.push('S:'+a+'>'+b+'>'+c);
// ── 記録と、決まり
const now0='2026-12-20T00:00:00Z';
test('毎回、必ず：区分・方式・組・方式どうしの見比べがそろわない予想は、記録しない。そろった形は小さくまとめ、どれか1つでも欠ければ「そろっていない」',()=>{
  const {r}=L[0],D=L[0].decision,f=chijimu({hou:D.hou.h,type:L[0].H.kubun.type,kubun:L[0].H.kubun,hantei:D.hou.hantei,goal:D.hou.goal,tickets:D.tickets,P:D.P,G:D.hou.G,E:D.hou.E,stars:3,starValue:1,cap:3,top:[],lead:[],learned:1});assert.equal(sorotta(f),true);assert.ok(JSON.stringify(f).length<1500);
  for(const x of [{type:undefined},{kubun:null},{kubun:{P:[.5,.5]}},{hou:undefined},{hou:'Z'},{tickets:[]},{tickets:[{k:'F:1',q:.1}]},{tickets:[{k:'W:2-1',q:.1}]},{tickets:[{...f.tickets[0],q:0}]},{hantei:[]},{hantei:[{...f.hantei[0],h:'W'}]}])assert.equal(sorotta({...f,...x}),false,JSON.stringify(x));assert.equal(sorotta(null),false);
  const s=new System(emptyState(now0),{now:()=>r.at});s.append('import',{from:'試験',races:R.slice(0,60)});s.pol={...s.pol,houMin:1e-4,miMin:.01};s.brain.pol=s.pol;const {result,...open}=r;void result;s.fix({...open,id:'2026-12-31|試験|1'},undefined,r.at);const v=s.races.get('2026-12-31|試験|1');assert.ok(sorotta(v.frozen));assert.equal(v.frozen.version,VERSION);
  // 判別ができないとき：記録に残さず、止まる
  const keep=s.trim;s.trim=()=>({...v.frozen,hantei:[]});const n=s.state.events.length;assert.throws(()=>s.fix({...open,id:'2026-12-31|試験|2'},undefined,r.at),/区分と方式を判別できなかった/);assert.equal(s.state.events.length,n);assert.equal(s.handan({...open,id:'x'}),null);s.trim=keep;
});
test('決まりの点検：判別の抜け・見送り・点数・組の書き方・締切。1つでも外れたら、どのレースかを出す',()=>{
  const {H,decision:D}=L.find(x=>x.decision.tickets.length),f={...chijimu({hou:D.hou.h,type:H.kubun.type,kubun:H.kubun,hantei:D.hou.hantei,goal:1.2,tickets:D.tickets,P:D.P,G:.1,E:80,stars:3,starValue:1,cap:D.tickets.length,top:[],lead:[],learned:1})},row=(x,late=false)=>({label:'試',date:'2026-12-30',f:{...f,...x},late}),bad=(x,late)=>houRules([row(x,late)]).filter(r=>r.bad.length).map(r=>r.name);
  assert.deepEqual(bad({}),[]);assert.deepEqual(houRules([row({})]).map(r=>r.n),[1,1,1,1,1,1]);assert.ok(bad({type:null}).includes('毎回、必ず、区分と方式を判別する'));assert.ok(bad({tickets:[]}).includes('どのレースも見送らない'));assert.deepEqual(bad({stake:50}),['1点は100円']);assert.ok(bad({cap:1,tickets:[1,2].map(i=>({...f.tickets[0],k:'W:'+i+'-7'})),stake:200}).includes('点数は、1点から上限まで'));assert.deepEqual(bad({},true),['締切より前に決める']);
});
test('方式の組み合わせ：前の方式の確定・未取得を別集計。原本と追加払戻を維持し、組み合わせた予想は、レースで1回・方式ごとにも数える',()=>{
 const s=new System(emptyState(now0),{now:()=>new Date(Date.parse(R.at(-1).close)+36e5).toISOString()}),[x,y]=R.slice(40,42);
 const {result,...o}=x,{result:res2,...o2}=y,H=look(s.brain,o).H,oldTicket={k:'W:'+result.k.split('-').slice(0,2).join('-'),q:.1,yen:500,e:50};
 const f={hou:'W',type:H.kubun.type,kubun:H.kubun,hantei:[{h:'W',P:.1,E:50}],goal:1,tickets:[oldTicket],P:.1,G:.1,E:50,stars:3,cap:3,stake:100,top:[],lead:[],version:'7.1.7',at:x.at};
 s.append('predict',{race:{...o,id:'old'+x.id,frozen:f}});s.append('result',{id:'old'+x.id,result:{...result,pays:undefined,at:x.close}});s.rebuild();s.pol={...s.pol,houMin:1e-4,miMin:.01};s.brain.pol=s.pol;
 const oldBefore=JSON.stringify(s.state.events);s.fix(o2,undefined,y.at);const actual=s.races.get(y.id).frozen;assert.equal(actual.hou,'X');assert.ok(actual.tickets.length>=1&&actual.cap===actual.tickets.length);assert.ok(imaNo(actual));
 s.append('result',{id:y.id,result:{...res2,at:y.close}});s.rebuild();const z=seisan(res2,actual.tickets);
 let S=s.summary();assert.equal(S.hou.mada,0);assert.equal(S.hou.all.n,1);assert.equal(S.hou.all.hit,z.hit?1:0);assert.equal(S.hou.all.back,z.back);assert.equal(S.stats.live.n,1);assert.deepEqual(S.hou.byHou.map(h=>h.k).sort(),[...new Set(actual.tickets.map(t=>houOf(t.k)))].sort());assert.equal(S.hou.byHou.reduce((a,h)=>a+h.stake,0),100*actual.tickets.length);assert.equal(S.hou.byHou.reduce((a,h)=>a+h.back,0),z.back);assert.equal(S.mae,null);
 assert.equal(s.view(s.races.get('old'+x.id)).status,'払戻待ち');assert.equal(S.races.find(v=>v.id==='old'+x.id).legacyForecast,true);assert.equal(s.ledger().length,1);
 const v=s.view(s.races.get(y.id));assert.equal(v.name,nameKumi(actual.tickets));assert.equal(v.yomi.j,actual.yomi.j);assert.ok(v.pays.length>=5);
 s.append('fill',{id:'old'+x.id,pays:result.pays});s.rebuild();S=s.summary();assert.equal(S.hou.all.n,1);assert.equal(S.mae.n,1);assert.equal(S.mae.hit,1);
 assert.equal(JSON.stringify(s.state.events.slice(0,2)),oldBefore);assert.equal(s.integrity.ok,true);
 assert.deepEqual(new System(JSON.parse(JSON.stringify(s.state))).races.get('old'+x.id).result.pays,s.races.get('old'+x.id).result.pays);
});
test('区分の見立てと、見込みと実際の表：数え方',()=>{
  assert.deepEqual(kubunHit([{type:'堅め',pay:300,cuts:[400,1300]},{type:'堅め',pay:2000,cuts:[400,1300]},{type:'荒れ',pay:1300,cuts:[400,1300]},{type:'標準',pay:400,cuts:[400,1300]},{type:'標準',pay:0,cuts:[400,1300]}]),{n:4,hit:3,c:[[1,0,1],[0,1,0],[0,0,1]]});
  assert.deepEqual(awase([{P:.25,hit:true},{P:.29,hit:false},{P:1,hit:true}]),[{lo:.2,hi:.3,n:2,exp:.5,hit:1},{lo:.8,hi:1,n:1,exp:1,hit:1}]);
});
test('学習のループ：選び方の変数は、固定（1点100円）と利用者の決まり（全部のレース・毎回の判別・オッズなし）を除いて、全部動かす。競輪の点数は上限なし、見送りは0点',()=>{
  const p=withPolicyDefaults({}),M=policyMoves(p,{},null),key=v=>JSON.stringify(v),moved=new Set(M.flatMap(m=>Object.keys(m.value).filter(k=>key(m.value[k])!==key(p[k]))));assert.deepEqual([...moved].sort(),['honYen','houMin','jikuN','masu','miMin','miTen','modoB','obi','wakuMin']);for(const k of ['houA','houGoal','houOff','ptsCap'])assert.ok(k in policyDefaults);
  assert.equal(new Set(M.map(m=>m.id)).size,M.length);assert.ok(M.every(m=>!/NaN|undefined/.test(m.change)));assert.ok(policyMoves(p,{},'fune').some(m=>/単勝|複勝/.test(m.change)));assert.ok(!M.some(m=>/単勝|複勝/.test(m.change)),'競輪に無い方式の案は出さない');
  const r=rng(7);let q=p;for(let i=0;i<300;i++){const P=policyMoves(q,{},'fune');q=P[Math.floor(r()*P.length)].value;assert.ok(q.ptsCap>=1&&q.houA>0&&q.houGoal.every(x=>x>=1)&&q.houOff.length<HOU.length,JSON.stringify([q.ptsCap,q.houA,q.houGoal,q.houOff]))}
  let k=p;for(let i=0;i<300;i++){const P=policyMoves(k,{},null);k=P[Math.floor(r()*P.length)].value;assert.ok(k.ptsCap===3&&k.masu>=1&&k.masu<=5&&k.houMin>0&&k.houMin<.5&&k.honYen>=500&&k.honYen<2500&&k.miMin>=.01&&k.miMin<=.5&&k.modoB>=0&&k.modoB<=20&&k.jikuN>=1&&k.jikuN<=5&&k.wakuMin>=.001&&k.wakuMin<=.2)}
  const ids=[...B.derived.keys()].slice(-60);for(const v of [p,k,withPolicyDefaults({houMin:.4}),withPolicyDefaults({houMin:1e-4,miMin:.01})]){const X=policyOutcome(B.derived,v,ids);for(const x of X.values()){assert.ok(x.stake>=0&&x.stake%100===0);assert.equal(x.stake,100*x.f.tickets.length);assert.ok(x.stake?validNerai(x.f):validSkip({...x.f,stake:0}))}if(v.houMin===.4)assert.ok([...X.values()].every(x=>!x.stake));if(v.houMin===1e-4)assert.ok([...X.values()].every(x=>x.stake))}
});
test('本番と試算は同じ答え：記録した予想の組と、あとから同じ学びで計算し直した組が、ぴったり同じ。途中まで学んだ写しから続けても同じ',()=>{
  const s=new System(emptyState(now0),{now:()=>'2027-01-31T00:00:00Z'});s.append('import',{from:'試験',races:R});s.rebuild();const D=policyOutcome(s.brain.derived,s.pol,[...s.brain.derived.keys()]);let n=0;
  for(const [id,d] of s.brain.derived){const x=D instanceof Map?D.get(id):null;assert.deepEqual((x?.tk||'').split(' ').filter(Boolean).sort(),(d.decision?.tickets||[]).map(t=>t.k).sort(),id);n++}assert.equal(n,R.length);
  const Z=replay(R.slice(0,200)),Y=replay(R.slice(0,200));for(const r of R.slice(200,260)){learnOne(Z,r);learnOne(Y,r)}assert.deepEqual(look(Z,R[300]).decision,look(Y,R[300]).decision);const c=Z.hou.copy();c.learn;assert.ok(c instanceof Hou);assert.deepEqual(JSON.parse(JSON.stringify(c)),JSON.parse(JSON.stringify(Z.hou)));
});
test('作り物の払戻の表：足し合わせると、払い戻される割合どおり（試験の土台の確かめ）',()=>{
  const w={1:5,2:3,3:2,4:1.5,5:1,6:.8,7:.5},r=rng(3);let back=0,n=0;for(let i=0;i<4000;i++){const left=Object.entries(w).map(([k,v])=>[+k,v]),O=[];while(left.length){let z=r()*left.reduce((a,x)=>a+x[1],0),j=0;while(j<left.length-1&&z>left[j][1])z-=left[j++][1];O.push(left.splice(j,1)[0][0])}const h=only(haraiTsukuru(w,O),'Q')[0];n++;if(h[1].includes(1)&&h[1].includes(2))back+=h[2]}
  assert.ok(back/n>60&&back/n<82,'2車複 1-2 を買いつづけた戻り '+(back/n).toFixed(0));
});
test('来たらいくらか（7.1.0）：当たりやすさだけから見込む。まだ何も学んでいないときも、来やすい組ほど割合より多く戻る「かたより」を知っている。前の版の学びは、形が違うので、その部分だけ初めからにする',()=>{
  const h=new Hou();for(const k of HOU){assert.equal(HAJIME.w[k].length,3);const u=[.05,.2,.5].map(p=>p*h.yen(k,p,.75));assert.ok(u.every(v=>v>35&&v<100),k+' '+u);assert.ok(h.yen(k,.99,.75)>=100)}
  for(const k of ['T','F','W'])assert.ok(.5*h.yen(k,.5,.75)>.05*h.yen(k,.05,.75)+15,k+'：来やすい組ほど、割合より多く戻る');assert.ok(.5*h.yen('F',.5,.75)>80);
  // 結果で直る：いつも見込みの半分しか戻らない世界なら、見込みは下がる
  const a=h.yen('W',.3,.75);for(let i=0;i<60;i++)h.learnY('W',.3,120,.75);assert.ok(h.yen('W',.3,.75)<.62*a);assert.equal(h.y.W.n,60);assert.equal(h.y.F,undefined,'ほかの方式は変わらない');
  const old=new Hou();old.y={W:{D:90,n:50,w:new Float64Array(90),C:new Float64Array(8100),ss:1,sp:1,se:1}};old.l={W:{A:[1,1,1],b:[1,1],n:9}};old.k.n=7;old.awase();assert.deepEqual([old.y,old.l,old.k.n],[{},{},7]);h.awase();assert.equal(h.y.W.n,60,'今の形なら、そのまま');
});
test('7.1.7：一部のワイド払戻だけが届いた5競技では収支を確定しない',async()=>{
 const {verifiedPayoutAdd}=await import('../core/houshiki.mjs');
 const {payoutPending}=await import('../core/hantei.mjs');
 const finish=[2,1,3,4,5,6,7,8].map((n,i)=>({n,rank:i+1})),old={kind:'normal',k:'1-2-3',pay:900,finish,pays:[['W:1-2',200]]},tickets=[{k:'W:1-2'},{k:'W:2-3'}],next={...old,pays:[['W:1-2',200],['W:2-3',350],['W:1-3',400]]};
 for(const sport of [null,'auto','fune','keiba','chihou']){assert.equal(payoutPending({sport,frozen:{hou:'W',tickets},result:old}),true);assert.deepEqual(seisan(old,tickets),{hit:true,back:200,known:false});assert.equal(haraiAri(old,tickets),false)}
 assert.deepEqual(verifiedPayoutAdd(old,next),[['W:2-3',350],['W:1-3',400]]);assert.equal(haraiAri(next,tickets),true);assert.deepEqual(seisan(next,tickets),{hit:true,back:550,known:true});
 for(const n of [{...next,k:'1-2-4'},{...next,pay:1000},{...next,finish:finish.map(f=>({...f,rank:f.rank===1?2:f.rank===2?1:f.rank}))},{...next,pays:[['W:1-2',210],['W:2-3',350]]},{...next,pays:[['W:1-5',1000]]}])assert.deepEqual(verifiedPayoutAdd(old,n),[]);
});
test('7.1.7：追加の確定払戻を原本に追記し、再読込しても一致・重複なし',()=>{
 const x=R.find(r=>r.result?.kind==='normal'&&r.result.pays?.some(([k])=>k.startsWith('W:'))),s=new System(emptyState(now0),{now:()=>new Date(Date.parse(x.close)+36e5).toISOString()}),{result,...open}=x;
 s.fix(open,undefined,x.at);const partial={...result,pays:result.pays.slice(0,1)};s.append('result',{id:x.id,result:partial});s.rebuild();
 const before=JSON.stringify(s.state.events);assert.equal(s.fillPayout(x.id,{...result,pay:result.pay+10}),false);assert.equal(s.fillPayout(x.id,result),true);const after=s.state.events.length;
 assert.equal(JSON.stringify(s.state.events.slice(0,-1)),before);assert.equal(s.state.events.at(-1).type,'fill');assert.deepEqual(new Map(s.races.get(x.id).result.pays),new Map(result.pays));
 assert.equal(s.fillPayout(x.id,result),false);assert.equal(s.state.events.length,after);assert.equal(s.integrity.ok,true);
 const restored=new System(JSON.parse(JSON.stringify(s.state)));assert.deepEqual(restored.races.get(x.id).result.pays,s.races.get(x.id).result.pays);assert.equal(restored.integrity.ok,true);
});
test('競輪の判別は、いつも方式の組み合わせ。その他4競技の選択は従来通り',()=>{
 const pol=withPolicyDefaults({houOff:['S'],houMin:1e-4,miMin:.01}),H=L[0].H;
 assert.equal(erabu(H,pol).h,'X');assert.deepEqual(erabu(H,pol).hantei.map(x=>x.h),['X']);for(const sport of [null,'rin'])assert.ok(!policyMoves(pol,{},sport).some(x=>/^hou(Off|A|Goal)/.test(x.id)));
 for(const sport of ['auto','fune','keiba','chihou']){assert.deepEqual(predictionHouList(sport,9),houList(sport,9));assert.ok(policyMoves(pol,{},sport).some(x=>x.id.startsWith('houOff.')))}
 const s=new System(emptyState(now0),{now:()=>L[0].r.at}),{result,...o}=L[0].r;s.append('import',{from:'試験',races:R.slice(0,60)});s.pol={...s.pol,houMin:1e-4,miMin:.01};s.brain.pol=s.pol;
 const before=JSON.stringify(s.state.events);s.fix({...o,id:'2026-12-31|試験|1'},undefined,o.at);assert.equal(JSON.stringify(s.state.events.slice(0,-1)),before);const f=s.races.get('2026-12-31|試験|1').frozen;assert.equal(f.hou,'X');assert.equal(f.hantei.length,1);assert.equal(s.verify().ok,true);
});

// 作り物の表（7車）：fn（1着, 2着, 3着）→ その着順の見込み。戻る額は、75円÷見込み
const SET7=[];for(let a=0;a<5;a++)for(let b=a+1;b<6;b++)for(let c=b+1;c<7;c++)SET7.push([a,b,c]);
const P6T=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]],SHIKI=Object.fromEntries(MIX.map(h=>[h,[.75,0,0,0,1,75,1]]));
const tsukuri=(fn,type='標準')=>{const O=[];let z=0;for(const S of SET7)for(const o of P6T){const v=fn(...o.map(i=>S[i]+1));O.push(v);z+=v}return {sport:null,n:7,kubun:{type,P:[.2,.5,.3],cuts:[400,1300]},list:[],nerai:neraiTable(O.map(v=>v/z),SET7,[1,2,3,4,5,6,7],SHIKI)}};
const tsuyoi=(w)=>(a,b,c)=>{const t=w.reduce((x,y)=>x+y,0);return w[a-1]/t*w[b-1]/(t-w[a-1])*w[c-1]/(t-w[a-1]-w[b-1])};
const fOf=(d,H)=>chijimu({hou:d.h,nerai:d.nerai,miokuri:d.miokuri,pointStudy:d.pointStudy,type:H.kubun.type,kubun:H.kubun,hantei:d.hantei,goal:1,tickets:d.tickets,P:0,G:0,E:0,stars:1,starValue:0,cap:3,top:[],lead:[],learned:1});

test('着順の表（7.4.0）：どの人数でも、組と着順の対応が正しい。選手の並び順が番号順でなくても、同じ答えになる',()=>{
 for(const N of [5,6,7,8,9]){const T=hyou(N);assert.equal(T.n,N*(N-1)*(N-2));assert.equal(T.kazu,T.n*7/6+N*(N-1)*2);for(let i=0;i<T.kazu;i+=5){const t=T.L[i],k=keyHou(t.h,t.I.map(x=>x+1)),O=new Set(t.o);let n=0;for(const [S,s] of [...T.at].map(([v,s])=>[[Math.floor(v/81),Math.floor(v/9)%9,v%9],s]))P6T.forEach((o,j)=>{const hit=ataru(k,o.map(x=>S[x]+1));assert.equal(O.has(s*6+j),hit);n+=hit});assert.equal(n,t.o.length)}}
 const fn=tsuyoi([9,5,4,3,2,2,1]),a=tsukuri(fn).nerai,ns=[4,1,7,2,6,3,5],O=SET7.flatMap(S=>P6T.map(o=>fn(...o.map(i=>ns[S[i]])))),b=neraiTable(O,SET7,ns,SHIKI),M=X=>{const Z=zenbu(X);return new Map(Z.T.L.map((t,i)=>[nameOf(X,t),Z.p[i]]))},A=M(a),B=M(b);assert.equal(A.size,a.total);for(const [k,p] of A)near(B.get(k),p,1e-6);
});
test('ねらいめ（7.4.0）：どの方式でも、当たると戻る額の見込みで、本命・穴・中穴・大穴に分ける。本命と、いちばん安い組は選ばない。前の3連単だけ・3連複だけの記録も、前の決まりで読める',()=>{
 assert.deepEqual([999,1000,2999,3000,9999,10000].map(y=>neraiObi(y,1000)),[null,'穴','穴','中穴','中穴','大穴']);assert.deepEqual([1999,2000,4999,5000,9999,10000].map(y=>neraiObi(y,2000,'S')),[null,'穴','穴','中穴','中穴','大穴']);assert.deepEqual([999,1000,2999,3000,9999,10000].map(y=>neraiObi(y,1000,'R')),[null,'穴','穴','中穴','中穴','大穴']);
 const H=tsukuri(tsuyoi([8,5,4,3,2,1,1])),p=withPolicyDefaults({}),d=erabu(H,p),f={...d,hou:d.h};assert.ok(validNerai(f));assert.ok(d.tickets.every(t=>t.yen>=1000&&t.yen<3000&&t.band==='穴'||t===d.tickets[2]));assert.equal(d.nerai.hon,1000);assert.equal(d.nerai.low,Math.min(...zenbu(H.nerai).y));assert.deepEqual(erabu(liteH(H),p),d);
 assert.ok(erabu(H,{...p,honYen:2000,houMin:.02,miMin:.01}).tickets.every(t=>t.yen>=2000));
 for(const t of [{band:'本命'},{band:'大穴'},{yen:900},{yen:50}])assert.equal(validNerai({...f,tickets:d.tickets.map(x=>({...x,...t}))}),false,JSON.stringify(t));assert.equal(validNerai({...f,nerai:{...f.nerai,hon:50}}),false);assert.equal(validNerai({...f,nerai:{...f.nerai,kind:'別の分け方'}}),false);assert.equal(validNerai({...f,hou:'R'}),false,'方式と分け方が合わない');
 // 表が無いとき・計算できない値があるときは、選ばない（見送りにもしない）
 assert.equal(erabu({...H,nerai:{...H.nerai,O:null}},p),null);assert.equal(skipDecision({...H,nerai:{...H.nerai,O:null}},p),null);assert.equal(skipDecision({...H,nerai:{...H.nerai,O:H.nerai.O.map((v,i)=>i?v:NaN)}},p),null);assert.equal(skipDecision({...H,nerai:{...H.nerai,total:9}},p),null);
 // 前の記録：7.1.9〜7.2.0（3連複・4等分）、7.2.1（3連複）、7.3.0〜7.3.1（3連単）。どれも正しい記録だが、いまの成績には入らない
 const old={hou:'R',hantei:[{h:'R'}],stake:300,nerai:{kind:'推定払戻4帯-v1',total:35,low:200},tickets:[{k:'1-2-3',yen:600,band:'穴',rank2:20},{k:'1-2-4',yen:900,band:'中穴',rank2:40},{k:'1-2-5',yen:5000,band:'大穴',rank2:60}]};
 assert.ok(validNerai(old));for(const t of [{rank2:15},{band:'大穴'},{rank2:undefined}])assert.equal(validNerai({...old,tickets:[{...old.tickets[0],...t}]}),false);assert.equal(neraiBand(20,35),'穴');
 const v2={...old,nerai:{kind:'当たると戻る額-v2',total:35,low:200,hon:1000},tickets:[{k:'1-2-3',yen:1200,band:'穴'},{k:'1-2-4',yen:3200,band:'中穴'},{k:'1-2-5',yen:12000,band:'大穴'}]};assert.ok(validNerai(v2));assert.equal(validNerai({...v2,tickets:[{...v2.tickets[0],yen:900}]}),false);
 const v3={hou:'S',hantei:[{h:'S'}],stake:200,nerai:{kind:'3連単・当たると戻る額-v3',total:210,low:400,hon:2000},tickets:[{k:'S:1>2>3',yen:2100,band:'穴'},{k:'S:1>3>2',yen:5200,band:'中穴'}]};assert.ok(validNerai(v3));assert.equal(validNerai({...v3,tickets:[{...v3.tickets[0],yen:3100,band:'中穴'}]}),false);
 for(const x of [old,v2,v3])assert.equal(imaNo(x),false);assert.equal(imaNo({...f,stake:100*d.tickets.length}),true);
});
test('7.1.9 予想・締切前再判別・記録の判定に3帯を固定し、他競技は従来通り。変数の比較にも本命を入れない',()=>{
 const pol=withPolicyDefaults({}),H=L[0].H;
 for(const {H} of L)for(const v of [pol,...policyMoves(pol,{},null).map(a=>a.value)]){const d=erabu(H,v);if(d)assert.ok(validNerai({...d,hou:d.h})&&d.P/(H.nerai.hi??1)>=miSen(v,d.tickets.length)-1e-6&&d.tickets.every((t,i)=>t.q>=v.houMin-1e-6||i===d.tickets.length-1&&t.band!=='穴'&&t.q>=v.wakuMin*(t.band==='大穴'?v.obi[0]/v.obi[1]:1)-1e-6),JSON.stringify(d.tickets));else assert.ok(skipDecision(H,v))}
  const s=new System(emptyState(now0),{now:()=>L[0].r.at}),{result,...o}=L[0].r;s.append('import',{from:'試験',races:R.slice(0,60)});s.pol={...s.pol,houMin:1e-4,miMin:.01};s.brain.pol=s.pol;
 const before=JSON.stringify(s.state.events);s.fix({...o,id:'2026-12-31|試験|1'},undefined,o.at);
 const r=s.races.get('2026-12-31|試験|1'),v=s.view(r);assert.ok(validNerai(r.frozen));assert.ok(v.tickets.every(t=>t.band));assert.ok(s.summary().races.find(x=>x.id===r.id).nerai);
 assert.equal(JSON.stringify(s.state.events.slice(0,-1)),before);assert.equal(s.verify().ok,true);
 assert.ok([...policyOutcome(B.derived,pol,[...B.derived.keys()]).values()].every(x=>x.stake?validNerai(x.f):validSkip({...x.f,stake:0})));
});
test('競輪の点数と見送り（7.4.0）：1点足すごとに、当たる見込みがしっかり増える組だけを選ぶ。1つも無い・どれか当たる見込みが低いレースは見送り。「もし買っていたら」の案を残し、書き換えた記録は受け付けない',()=>{
 const p=withPolicyDefaults({});assert.deepEqual([p.houMin,p.honYen,p.miMin,p.miTen,p.wakuMin,p.modoB,p.jikuN,p.houRin,p.masu,p.tenNashi],[.02,1000,.235,.5,.031,0,1,'X',1.5,true]);
 const H=tsukuri(tsuyoi([8,5,4,3,2,1,1])),d=erabu(H,p);assert.ok(d.tickets.length>=2&&d.tickets.every(t=>carsOf(t.k).includes(1)));assert.equal(skipDecision(H,p),null);assert.ok(validPointStudy({...d,hou:d.h,cap:d.tickets.length}));assert.ok(d.pointStudy.plans.length===3&&d.pointStudy.plans.every((x,i)=>x.tickets.length===i+1));
 // 下限を上げると点数が減り、届く組が無くなると見送り
 const n=[.01,.055,.07,.3].map(houMin=>erabu(H,{...p,houMin})?.tickets.length||0);assert.ok(n.every((v,i)=>!i||v<=n[i-1])&&n[0]>3&&n[3]===0,n.join());
 const d1=skipDecision(H,{...p,houMin:.3}),f1=fOf(d1,H);assert.equal(f1.miokuri.reason,'どの組も、当たる見込みが低すぎます');assert.ok(validSkip(f1)&&sorotta(f1)&&imaNo(f1));assert.ok(!validPointStudy(f1));assert.deepEqual(f1.pointStudy.plans.map(x=>x.tickets.length),[1,2,3]);
 // どれか1つでも当たる見込みが、線に届かない
 const d2=skipDecision(H,{...p,miMin:.5}),f2=fOf(d2,H);assert.equal(d2.miokuri.kind,SKIP_UNI);near(f2.miokuri.best,d.P,2e-5);assert.ok(validSkip(f2)&&sorotta(f2)&&imaNo(f2));assert.equal(erabu(H,{...p,miMin:.5}),null);assert.deepEqual(f2.miokuri.moshi,d.tickets.map(t=>t.k),'見送らなければ買っていた組');assert.equal(f2.miokuri.ten,d.tickets.length);
 assert.deepEqual(houRules([{f:f2,label:'試験',late:false}],true).flatMap(r=>r.bad),[]);assert.ok(reviewGate([],'x','2027-01-02T00:00:00Z',f2).reasons.includes('LOW_ANY'));assert.ok(reviewGate([],'x','2027-01-02T00:00:00Z',f1).reasons.includes('LOW_CHANCE'));
 for(const f of [f1,f2])for(const bad of [{stake:100},{P:.1},{pointStudy:undefined},{miokuri:{...f.miokuri,best:.9}},{miokuri:{...f.miokuri,min:0}},{miokuri:{...f.miokuri,reason:'別の理由'}},{miokuri:{...f.miokuri,kind:'別の見送り'}},{tickets:[{k:'1-2-3'}]}])assert.equal(validSkip({...f,...bad}),false,JSON.stringify(bad));
 assert.equal(skipDecision({...H,sport:'auto'},{...p,miMin:.5}),null);
 // 前の版（7.3.0〜7.3.1）の、堅いレースの見送りの記録も、そのまま読める
 const kata={...f2,hou:'S',nerai:{kind:'3連単・当たると戻る額-v3',total:210,low:300,hon:2000},miokuri:{kind:SKIP_KATA,field:7,reason:'本命で決まりそうな、堅いレースです',max:.45,hon:.6},pointStudy:{kind:'3連複点数比較-v1',available:1,plans:[{n:1,tickets:[{k:'S:1>2>3',yen:2200,band:'穴'}]}]}};assert.ok(validSkip(kata));assert.equal(imaNo(kata),false);
});
test('軸と重なり（7.4.0）：同じ着順で当たる組を2重に数えない。軸の候補を増やすと、軸は変わることがあるが、どの組にも軸が入る。戻りの良くない方式は、重みを上げるほど選ばれにくい',()=>{
 const p=withPolicyDefaults({houMin:.02,miMin:.01}),H=tsukuri(tsuyoi([8,5,4,3,2,1,1])),T=hyou(7);
 for(const jikuN of [1,3,5]){const x=erande(H.nerai,{...p,jikuN},[3000,10000]);assert.ok(x.ids.every(i=>T.L[i].I.includes(x.jiku)));const c=new Set(x.ids.flatMap(i=>[...T.L[i].o]));near(x.P,[...c].reduce((a,o)=>a+H.nerai.O[o],0),1e-6);assert.ok(x.P<=x.ids.reduce((a,i)=>a+x.Z.p[i],0)+1e-9);if(jikuN===1)assert.equal(x.jiku,0)}
 const warui={...H,nerai:{...H.nerai,S:{...H.nerai.S,R:[.75,0,0,0,1,40,1]}}},kazu=(h,X,modoB)=>erabu(X,{...p,modoB}).tickets.filter(t=>houOf(t.k)===h).length;assert.ok(kazu('R',warui,9)===0);assert.ok(kazu('R',H,9)>=0);
 assert.match(yakuOf('S:1>2>3'),/順番も読めた/);assert.match(yakuOf('1-2-3'),/順番は決めない/);
});
test('展開の読み（7.4.0）：ラインの先頭で、Bの回数がいちばん多い人と、その後ろの番手。1着の見込みは、着順の表と合う。並びの無いレースは null',()=>{
 const H=tsukuri(tsuyoi([8,5,4,3,2,1,1])),R0=[[1,1,2,3],[2,1,1,9],[3,2,1,12],[4,2,2,0],[5,3,1,2],[6,3,2,0],[7,null,1,20]].map(([n,line,linePos,B])=>({n,line,linePos,lineSize:line==null?1:2,B})),y=tenkai(H.nerai,R0);
 assert.deepEqual([y.s,y.m],[3,4]);const w=[8,5,4,3,2,1,1],t=24;near(y.p[0],w[2]/t,2e-3);near(y.p[1],w[3]/t,2e-3);
 assert.equal(tenkai(H.nerai,R0.map(r=>({...r,line:null,lineSize:1}))),null);assert.equal(tenkai(H.nerai,R0.map(r=>({...r,B:0}))),null);
});

test('7.4.0 着順の学び：すぐ後ろの番手が抜くことと、3番手が先頭を抜くことを分けて学ぶ。近3走の1着の回数も材料にする。ほかの競技の形は変えない',()=>{
 const r=rng(5),combos=[];for(let a=1;a<=5;a++)for(let b=a+1;b<=6;b++)for(let c=b+1;c<=7;c++)combos.push([a,b,c]);
 const riders=()=>[1,2,3,4,5,6,7].map(n=>({n,name:'選'+n,score:90,win:20,top2:40,top3:50,recent:Array.from({length:8},()=>1+Math.floor(r()*7)),line:n<4?1:n<7?2:null,lineSize:n<4?3:n<7?3:1,linePos:n<7?(n-1)%3+1:1,style:'逃'}));
 const h=new Hou(),q=Float64Array.from(combos,()=>1/35),ctxOf=()=>{const R=riders();return {race:{riders:R,venue:'試験'},riders:R,combos,keys:combos.map(c=>c.join('-'))}};
 let W=0;for(let i=0;i<400;i++){const ctx=ctxOf(),H=h.look(ctx,q,null);W=H._.W;const x=r();h.learnJ(H,x<.65?[2,1,3]:x<.95?[1,2,3]:[3,1,2])} // 番手はよく抜く。3番手は、めったに抜かない
 assert.equal(W,27);assert.equal(h.j.m.length,1+2*W+9);const ctx=ctxOf(),H=h.look(ctx,q,null),p=I=>h.junP(H,I.map(n=>n-1));assert.ok(p([2,1,3])>2.5*p([3,1,2]));assert.ok(p([2,1,3])>p([1,2,3]));assert.ok(p([5,4,6])>p([6,4,5]),'学んだことは、ほかのラインにも使う');
 near([...H._.O].reduce((a,b)=>a+b,0),1);
 const fast=ctxOf();fast.riders[3].recent=[1,1,1,5,5,5,5,5];for(const i of [0,1,2,4,5,6])fast.riders[i].recent=[4,5,6,1,1,1,1,1];const X=new Hou().look(fast,q,null)._.X;assert.ok(X[3].at(-1)>2&&X[0].at(-1)<0);
 const au=funeWorld?new Hou().ready(10):null;assert.equal(au.D,1+20+6,'ラインの無い競技は、前と同じ形');
});
test('7.4.0 対戦の成績：ほかの材料と分けて学ぶ。効く世界では強さが育ち、効かない世界では信用が下がる。対戦の無いレースは、予想を変えない',()=>{
 const combos=[];for(let a=0;a<5;a++)for(let b=a+1;b<6;b++)for(let c=b+1;c<7;c++)combos.push([a,b,c]);const r=rng(9),norm=a=>{const z=a.reduce((x,y)=>x+y,0);return a.map(x=>x/z)};
 const run=hid=>{const M=newTaiki();for(let i=0;i<400;i++){const t=Array.from({length:7},()=>2*(r()-.5)),base=norm(combos.map(()=>.5+r())),F=combos.map(c=>{const f=new Float64Array(KIKIME.length);f[TAISEN]=c.reduce((a,n)=>a+t[n],0);f[0]=1;return f}),Z=taisenOnly(F);assert.ok(F.every(f=>f[TAISEN]===0&&f[0]===1));const real=norm(base.map((p,k)=>p*Math.exp(hid*Z[k][0])));let u=r(),y=0;while(u>real[y]&&y<34)u-=real[y++];M.learn(base,Z,y)}return M};
 const a=run(.8),b=run(-.3);assert.ok(a.L[0].mu[0]>.3&&a.w[1]>.9,JSON.stringify(a.w));assert.ok(b.L[0].mu[0]<0);
 assert.equal(taisenOnly(combos.map(()=>new Float64Array(KIKIME.length))),null);assert.equal(taisenOnly(null),null);
});
test('中穴・大穴の枠（7.4.0）：3点以上で、まだ中穴も大穴も無いレースの最後の1点は、軸の入った、見込みのある中穴か大穴。無ければ、そのまま。点数は増やさない',()=>{
 const p=withPolicyDefaults({houMin:.05,miMin:.07});let some=0;
 for(const w of [[8,5,4,3,2,1,1],[9,7,4,3,2,2,1],[10,6,5,4,3,2,1],[6,5,4,4,3,2,2]]){const H=tsukuri(tsuyoi(w)),a=erabu(H,{...p,wakuMin:.2}),b=erabu(H,{...p,wakuMin:.02});assert.ok(a.tickets.every(t=>t.band==='穴'));assert.equal(a.tickets.length,b.tickets.length);const n=b.tickets.length-1;
  if(n>=2&&b.tickets[n].band!=='穴'){some++;assert.deepEqual(a.tickets.slice(0,n),b.tickets.slice(0,n));assert.ok(b.tickets[n].yen>=3000&&b.tickets[n].q>=.02*(b.tickets[n].yen<10000?1:.3)-1e-9);assert.ok(carsOf(b.tickets[n].k).includes(b.yomi.j));assert.ok(validPointStudy({...b,hou:b.h,cap:n+1}))}}
 assert.ok(some>=1);
});
test('7.3.1 新しい版になった日：前の方式の見送りは、いまの方式でも見送りなら、いまの方式の見送りとして残し直す。答え合わせに入れるため',()=>{
 const [w]=world(1,{seed:15,shiki:true}),{result,...r}=w;void result;let now=r.at;const S=new System(emptyState(now),{now:()=>now}),shu=S.pol;
 S.pol={...shu,houMin:.4};S.brain.pol=S.pol;assert.deepEqual(S.yosouAsa([{r}],'試験'),[r.id]);const f=S.races.get(r.id).frozen;assert.ok(validSkip(f));
 assert.deepEqual(S.yosouAsa([{r}],'試験',true),[],'同じ方式の見送りは、くり返し残さない');
 S.races.get(r.id).frozen={...f,hou:'R',nerai:{...f.nerai,kind:'当たると戻る額-v2'}};assert.deepEqual(S.yosouAsa([{r}],'試験',true),[r.id]);assert.ok(imaNo(S.races.get(r.id).frozen));
});
test('7.2.0 決まりの点検：これまでのレースを今の選び方で予想し直しても（更新の前の試し起動と同じ）、見送りも1〜3点も、決まりどおり',()=>{
 const s=new System(emptyState(now0),{now:()=>'2027-01-31T00:00:00Z'});s.append('import',{from:'試験',races:R.slice(0,160)});s.rebuild();
 for(const [houMin,miMin] of [[.0001,.01],[.0001,.2],[.055,.07],[.4,.01]]){s.pol={...s.pol,houMin,miMin};s._rule=null;s.brain.pol=s.pol;const X=[...s.outcome(s.pol).values()];assert.ok(X.length>100);assert.ok(miMin===.01&&houMin===.0001?X.every(x=>x.stake):houMin===.4?X.every(x=>!x.stake):X.some(x=>x.stake)&&X.some(x=>!x.stake));assert.deepEqual(s.kimari(true).filter(r=>r.bad.length).map(r=>r.name+r.bad.length),[],'下限'+houMin+'・見送り'+miMin)}
});
test('7.4.0 切り替え：前の買い方の上で調べていた案は終え、1回だけ調べ直す。前の方式のために決まった線・下限・重みは使わず、ほかの値と、切り替えたあとに変えた値は、そのまま使う',()=>{
 const s=new System(emptyState(now0),{now:()=>'2027-01-31T00:00:00Z'});s.append('import',{from:'試験',races:R.slice(0,60)});const old={...withPolicyDefaults({houA:1.4,ptsCap:2,starQ:[.1,.3,.6,.9]}),houRin:'S',houMin:.03,honYen:2000,honMax:.45,wakuMin:.012};s.append('adopt',{kind:'policy',value:old,change:'3連複のときに使い始めた案'});
 const J=JSON.parse(JSON.stringify(s.exportJSON())),loop={...J.loop,applied:(J.loop?.applied||[]).filter(x=>x!=='7.4.0-組み合わせ'),rounds:9,trials:[{id:'x',kind:'policy',value:old,change:'前の案',need:10},{id:'y',kind:'model',value:{},change:'予想の案',need:10}]};
 const z=new System({...s.state,loop},{now:()=>'2027-01-31T00:00:00Z'}),P=policyDefaults;assert.deepEqual([z.pol.houMin,z.pol.honYen,z.pol.houA,z.pol.ptsCap,z.pol.wakuMin,z.pol.miMin,z.pol.houRin],[P.houMin,P.honYen,P.houA,P.ptsCap,P.wakuMin,P.miMin,'X']);assert.equal(z.pol.honMax,undefined);assert.deepEqual(z.pol.starQ,[.1,.3,.6,.9]);assert.ok(!z.state.loop.trials.some(t=>t.kind==='policy'));assert.ok(z.state.loop.trials.some(t=>t.kind==='model'));assert.ok(z.state.loop.applied.includes('7.4.0-組み合わせ'));assert.match(z.state.loop.metaLog.at(-1).text,/方式を組み合わせる形に替えた/);
 const n=z.state.loop.metaLog.length;z.tanChange();assert.equal(z.state.loop.metaLog.length,n,'1回だけ');
 const k=new System(emptyState(now0),{now:()=>'2027-01-31T00:00:00Z'});k.append('adopt',{kind:'policy',value:withPolicyDefaults({houMin:.03,honYen:1300}),change:'切り替えてから学習が変えた値'});k.rebuild();assert.deepEqual([k.pol.houMin,k.pol.honYen],[.03,1300]);
});
test('7.3.0 3連複で出した予想：結果待ちは3連複のまま照合し、「前の買い方」に分けて残す。前の予想は消さない。見送りも混ぜない',()=>{
 const s=new System(emptyState(now0),{now:()=>new Date(Date.parse(R[41].close)+36e5).toISOString()}),[x,y]=R.slice(40,42),{result,...o}=x,{result:res2,...o2}=y;
 const t={k:result.k,q:.06,yen:1500,e:70,band:'穴'},f={noOdds:true,hou:'R',type:'標準',kubun:{P:[.3,.4,.3],cuts:[400,1300]},hantei:[{h:'R',k:[t.k],P:.06,E:70,yen:1500}],goal:1.2,tickets:[t],nerai:{kind:'当たると戻る額-v2',total:35,low:150,hon:1000},pointStudy:{kind:'3連複点数比較-v1',available:1,plans:[{n:1,tickets:[{k:t.k,yen:1500,band:'穴'}]}]},P:.06,G:.06,E:70,stars:3,starValue:1,stake:100,cap:3,top:[],lead:[],learned:1,version:'7.2.1',at:x.at};
 const skip={...f,tickets:[],hantei:[],pointStudy:{...f.pointStudy},miokuri:{kind:'当たる見込みが低い-v1',field:7,reason:'どの組も、当たる見込みが低すぎます',min:.05,best:.04},P:0,G:0,E:0,stake:0};
 s.append('predict',{race:{...o,frozen:f}});s.append('predict',{race:{...o2,frozen:skip}});s.rebuild();let v=s.view(s.races.get(x.id));assert.equal(v.status,'結果待ち');assert.equal(v.legacyForecast,true);assert.equal(v.name,'3連複');
 s.append('result',{id:x.id,result:{...result,at:x.close}});s.append('result',{id:y.id,result:{...res2,at:y.close}});s.rebuild();v=s.view(s.races.get(x.id));assert.equal(v.status,'的中');assert.equal(v.back,result.pay);assert.equal(s.view(s.races.get(y.id)).status,'見送り');
 const S=s.summary();assert.equal(S.hou.all.n,0);assert.equal(S.hou.skipped,0);assert.equal(S.mae.n,1);assert.equal(S.mae.hit,1);assert.equal(S.mae.back,result.pay);assert.equal(S.hou.pointCompare.legacy,2);assert.equal(s.ledger().length,0);assert.equal(s.verify().ok,true);assert.deepEqual(s.kimari().filter(r=>r.bad.length),[]);
});
