// 7.0.0：レースごとに、区分（堅め・標準・荒れ）と方式（単勝・複勝・ワイドなど）を判別して、全部のレースを予想する
//  利用者の指示（12/30）「このシステムを、3連複専用、穴中穴大穴専用ではなく、レースごとに的中しやすい方式、区分で予想する。」「その分、見送りは無くなります。」「レースごとに、方式や区分の判別を、毎回、必ず行って、予想します」
import test from 'node:test';
import assert from 'node:assert/strict';
import {HOU,TEN,houList,predictionHouList,nameHou,ritu,fukuN,houOf,carsOf,keyHou,kumiText,kauText,ataru,haraiOf,haraiOk,seisan,haraiText} from '../core/houshiki.mjs';
import {Hou,KUBUN,erabu,skipDecision,validSkip,validPointStudy,liteH,erabuI,chijimu,sorotta,MIRU,HAJIME,neraiTable,neraiBand,neraiObi,validNerai} from '../core/hou.mjs';
import {seiseki,haraiAri,houRules,kubunHit,awase} from '../core/hantei.mjs';
import {replay,look,learnOne} from '../core/brain.mjs';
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
  assert.deepEqual(houList(null,7),['W','Q','E','R','S']);assert.deepEqual(predictionHouList(null,7),['R']);assert.deepEqual(houList('fune',6),HOU);assert.deepEqual(houList('keiba',4),['T','Q','E','R','S'],'4頭以下は、複勝もワイドも売らない');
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
    // 競輪の現行候補・校正には3連複のみ。着順の確率は内部に残す。
    near(sum([...H.p3]),3,1e-5);const T=by('R');near(T.p[0],Math.max(...q),1e-6);assert.equal(T.k[0],ctx.keys[q.indexOf(Math.max(...q))]);assert.ok(H.list.every(x=>x.p.every((p,i)=>!i||p<=x.p[i-1]+1e-9)),'当たりやすい順');assert.deepEqual(H.list.map(x=>x.h),['R'])}
});
test('方式と組の選び方：いちばん点数の高い方式と組。点数は1点から上限まで。ワイドを2点以上買うときの当たる見込みは、重なりを引いた本当の値',()=>{
  const pol=withPolicyDefaults({houMin:1e-4});for(const {H} of L){const {out,goal}=erabuI(H,pol),D=erabu(H,pol);assert.equal(goal,pol.houGoal[KUBUN.indexOf(H.kubun.type)]);assert.ok(out.every((x,i)=>!i||x.s<=out[i-1].s));assert.equal(D.h,out[0].h);assert.ok(D.tickets.length>=1&&D.tickets.length<=pol.ptsCap);assert.equal(new Set(D.tickets.map(t=>t.k)).size,D.tickets.length);assert.ok(D.tickets.every(t=>houOf(t.k)===D.h&&t.q>0&&t.yen>=1&&t.e>0));assert.equal(D.h,'R');assert.equal(D.hantei.length,1,'競輪は3連複固定');
    for(const x of out){const O=H._.O,P6=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]],K=x.I.map(i=>x.L.k[i]);let p=0;H._.set.forEach((I,s)=>P6.forEach((o,k)=>{const F=o.map(j=>H.ns[I[j]]);if(K.some(z=>ataru(z,F)))p+=O[s*6+k]}));near(x.P,p,2e-6)}
    // 残す形（liteH）でも、同じ答え。使わない方式は選ばない。全部使わないことにはできない（見送りは無い）
    assert.deepEqual(erabu(liteH(H),pol),D);assert.equal(erabu(H,{...pol,houOff:[D.h]}).h,'R','旧設定で3連複を除外しても固定を維持');assert.ok(erabu(H,{...pol,houOff:[...HOU]}).tickets.length>=1);assert.equal(erabu(H,{...pol,ptsCap:1}).tickets.length,1);
    // 当たりやすさを重く見るほど、当たる見込みは下がらない
    assert.ok(erabu(H,{...pol,houA:3}).G>=erabu(H,{...pol,houA:.3}).G-1e-9)}
  assert.ok(new Set(L.map(x=>x.decision.hou.h)).size>=1);assert.equal(MIRU,12);
});
test('学び：見込みどおりに当たる。払戻の見込みは、本当の払戻に近づく。区分の見立ては、くじ引き（3つに1つ）より当たる',()=>{
  const W=world(900,{seed:21,shiki:true}),Z=replay(W),D=[...Z.derived.values()].slice(300).filter(d=>d.decision),P=D.reduce((a,d)=>a+d.decision.P,0),hit=D.filter(d=>d.hit).length,sd=Math.sqrt(D.reduce((a,d)=>a+d.decision.P*(1-d.decision.P),0));
  assert.ok(Math.abs(hit-P)<3*sd,'見込み'+P.toFixed(0)+' 当たり'+hit);assert.ok(Z.hou.y.R.n>500);assert.deepEqual(Object.keys(Z.hou.y),['R']);assert.deepEqual(Object.keys(Z.hou.l),['R']);
  // 対象外の確定組も、3連複の払戻学習には含める。
  assert.equal(Z.hou.y.R.n,900);
  assert.equal(Z.hou.n,900);const M7=replay(world(600,{seed:8,shiki:true,mura:1.5})),k7=M7.hou.k;assert.ok(k7.hit/k7.n>.42,'力の差がいろいろな世界での、区分の見立て '+(k7.hit/k7.n).toFixed(3));
  // 区分の見込みは、「荒れ」と言いすぎない：平均すると、本当の割合と同じくらいになる
  const P7=[...M7.derived.values()].slice(200).map(d=>d.oP),m7=[0,1,2].map(i=>P7.reduce((a,p)=>a+p[i],0)/P7.length);assert.ok(m7.every(v=>v>.26&&v<.41),'区分の見込みの平均 '+m7.map(v=>v.toFixed(2)));
  // 払戻の無い結果（前の版で読んだもの）からは、3連複と順番だけを学ぶ
  const M=replay(world(60,{seed:5}));assert.deepEqual(Object.entries(M.hou.y).filter(([,v])=>v.n).map(([h])=>h),['R']);
});
test('3連複の研究は旧券種の払戻で変わらない',()=>{
  const W=world(65,{seed:33,shiki:true}),A=replay(W),B=replay(W.map(r=>({...r,result:{...r.result,pays:r.result.pays.map(([k,y])=>[k,y*10])}})));
  assert.deepEqual(A.hou.y.R,B.hou.y.R);assert.deepEqual(A.hou.l.R,B.hou.l.R);
  assert.deepEqual([...A.derived.values()].map(d=>d.decision),[...B.derived.values()].map(d=>d.decision));
});
// ── 記録と、決まり
const now0='2026-12-20T00:00:00Z';
test('毎回、必ず：区分・方式・組・方式どうしの見比べがそろわない予想は、記録しない。そろった形は小さくまとめ、どれか1つでも欠ければ「そろっていない」',()=>{
  const {r}=L[0],D=L[0].decision,f=chijimu({hou:D.hou.h,type:L[0].H.kubun.type,kubun:L[0].H.kubun,hantei:D.hou.hantei,goal:D.hou.goal,tickets:D.tickets,P:D.P,G:D.hou.G,E:D.hou.E,stars:3,starValue:1,cap:3,top:[],lead:[],learned:1});assert.equal(sorotta(f),true);assert.ok(JSON.stringify(f).length<1500);
  for(const x of [{type:undefined},{kubun:null},{kubun:{P:[.5,.5]}},{hou:undefined},{hou:'X'},{tickets:[]},{tickets:[{k:'W:1-2',q:.1}]},{tickets:[{...f.tickets[0],q:0}]},{hantei:[]},{hantei:[{...f.hantei[0],h:'W'}]}])assert.equal(sorotta({...f,...x}),false,JSON.stringify(x));assert.equal(sorotta(null),false);
  const s=new System(emptyState(now0),{now:()=>r.at});s.append('import',{from:'試験',races:R.slice(0,60)});s.pol={...s.pol,houMin:1e-4};s.brain.pol=s.pol;const {result,...open}=r;void result;s.fix({...open,id:'2026-12-31|試験|1'},undefined,r.at);const v=s.races.get('2026-12-31|試験|1');assert.ok(sorotta(v.frozen));assert.equal(v.frozen.version,VERSION);
  // 判別ができないとき：記録に残さず、止まる
  const keep=s.trim;s.trim=()=>({...v.frozen,hantei:[]});const n=s.state.events.length;assert.throws(()=>s.fix({...open,id:'2026-12-31|試験|2'},undefined,r.at),/区分と方式を判別できなかった/);assert.equal(s.state.events.length,n);assert.equal(s.handan({...open,id:'x'}),null);s.trim=keep;
});
test('決まりの点検：判別の抜け・見送り・点数・組の書き方・締切。1つでも外れたら、どのレースかを出す',()=>{
  const {H,decision:D}=L[1],f={...chijimu({hou:D.hou.h,type:H.kubun.type,kubun:H.kubun,hantei:D.hou.hantei,goal:1.2,tickets:D.tickets,P:D.P,G:.1,E:80,stars:3,starValue:1,cap:3,top:[],lead:[],learned:1})},row=(x,late=false)=>({label:'試',date:'2026-12-30',f:{...f,...x},late}),bad=(x,late)=>houRules([row(x,late)]).filter(r=>r.bad.length).map(r=>r.name);
  assert.deepEqual(bad({}),[]);assert.deepEqual(houRules([row({})]).map(r=>r.n),[1,1,1,1,1,1]);assert.ok(bad({type:null}).includes('毎回、必ず、区分と方式を判別する'));assert.ok(bad({tickets:[]}).includes('どのレースも見送らない'));assert.deepEqual(bad({stake:50}),['1点は100円']);assert.ok(bad({cap:1,tickets:[1,2].map(i=>({...f.tickets[0],k:f.hou==='W'?'W:'+i+'-7':f.tickets[0].k})),stake:200}).includes('点数は、1点から上限まで'));assert.deepEqual(bad({},true),['締切より前に決める']);
});
test('3連複専用：旧方式の確定・未取得を別集計。原本と追加払戻を維持し、現行3連複の不的中を正しく数える',()=>{
 const s=new System(emptyState(now0),{now:()=>new Date(Date.parse(R.at(-1).close)+36e5).toISOString()}),[x,y]=R.slice(40,42);
 const {result,...o}=x,{result:res2,...o2}=y,H=look(s.brain,o).H,oldTicket={k:'W:'+result.k.split('-').slice(0,2).join('-'),q:.1,yen:500,e:50};
 const f={hou:'W',type:H.kubun.type,kubun:H.kubun,hantei:[{h:'W',P:.1,E:50}],goal:1,tickets:[oldTicket],P:.1,G:.1,E:50,stars:3,cap:3,stake:100,top:[],lead:[],version:'7.1.7',at:x.at};
 s.append('predict',{race:{...o,id:'old'+x.id,frozen:f}});s.append('result',{id:'old'+x.id,result:{...result,pays:undefined,at:x.close}});s.rebuild();
 const oldBefore=JSON.stringify(s.state.events);s.fix(o2,undefined,y.at);
 const actual=s.races.get(y.id).frozen,notChosen=look(s.brain,o2).ctx.keys.find(k=>!actual.tickets.some(t=>t.k===k));
 s.append('result',{id:y.id,result:{...res2,k:notChosen,pay:100,pays:undefined,finish:undefined,at:y.close}});s.rebuild();
 let S=s.summary();assert.equal(S.hou.mada,0);assert.equal(S.hou.all.n,1);assert.equal(S.hou.all.hit,0);assert.equal(S.stats.live.n,1);assert.equal(S.hou.byHou[0].k,'R');assert.equal(S.mae,null);
 assert.equal(s.view(s.races.get('old'+x.id)).status,'払戻待ち');assert.equal(S.races.find(v=>v.id==='old'+x.id).legacyForecast,true);assert.equal(s.ledger().length,1);
 s.append('fill',{id:'old'+x.id,pays:result.pays});s.rebuild();S=s.summary();assert.equal(S.hou.all.n,1);assert.equal(S.mae.n,1);assert.equal(S.mae.hit,1);
 assert.equal(JSON.stringify(s.state.events.slice(0,2)),oldBefore);assert.equal(s.integrity.ok,true);
 assert.deepEqual(new System(JSON.parse(JSON.stringify(s.state))).races.get('old'+x.id).result.pays,s.races.get('old'+x.id).result.pays);
});
test('区分の見立てと、見込みと実際の表：数え方',()=>{
  assert.deepEqual(kubunHit([{type:'堅め',pay:300,cuts:[400,1300]},{type:'堅め',pay:2000,cuts:[400,1300]},{type:'荒れ',pay:1300,cuts:[400,1300]},{type:'標準',pay:400,cuts:[400,1300]},{type:'標準',pay:0,cuts:[400,1300]}]),{n:4,hit:3,c:[[1,0,1],[0,1,0],[0,0,1]]});
  assert.deepEqual(awase([{P:.25,hit:true},{P:.29,hit:false},{P:1,hit:true}]),[{lo:.2,hi:.3,n:2,exp:.5,hit:1},{lo:.8,hi:1,n:1,exp:1,hit:1}]);
});
test('学習のループ：選び方の変数は、固定（1点100円）と利用者の決まり（全部のレース・毎回の判別・オッズなし）を除いて、全部動かす。競輪の点数は1〜3点、見送りは0点',()=>{
  const p=withPolicyDefaults({}),M=policyMoves(p,{},null),key=v=>JSON.stringify(v),moved=new Set(M.flatMap(m=>Object.keys(m.value).filter(k=>key(m.value[k])!==key(p[k]))));assert.deepEqual([...moved].sort(),['honYen','houA','houGoal','houMin','ptsCap']);for(const k of ['houA','houGoal','houOff','ptsCap'])assert.ok(k in policyDefaults);
  assert.equal(new Set(M.map(m=>m.id)).size,M.length);assert.ok(M.every(m=>!/NaN|undefined/.test(m.change)));assert.ok(policyMoves(p,{},'fune').some(m=>/単勝|複勝/.test(m.change)));assert.ok(!M.some(m=>/単勝|複勝/.test(m.change)),'競輪に無い方式の案は出さない');
  const r=rng(7);let q=p;for(let i=0;i<300;i++){const P=policyMoves(q,{},'fune');q=P[Math.floor(r()*P.length)].value;assert.ok(q.ptsCap>=1&&q.houA>0&&q.houGoal.every(x=>x>=1)&&q.houOff.length<HOU.length,JSON.stringify([q.ptsCap,q.houA,q.houGoal,q.houOff]))}
  let k=p;for(let i=0;i<300;i++){const P=policyMoves(k,{},null);k=P[Math.floor(r()*P.length)].value;assert.ok(k.ptsCap>=1&&k.ptsCap<=3&&k.houMin>0&&k.houMin<.5&&k.honYen>=300&&k.honYen<3000)}
  const ids=[...B.derived.keys()].slice(-60);for(const v of [p,k,withPolicyDefaults({houMin:.4}),withPolicyDefaults({houMin:1e-4})]){const X=policyOutcome(B.derived,v,ids);for(const x of X.values()){assert.ok([0,100,200,300].includes(x.stake));assert.equal(x.stake,100*x.f.tickets.length);assert.ok(x.stake?validNerai(x.f):validSkip({...x.f,stake:0}))}if(v.houMin===.4)assert.ok([...X.values()].every(x=>!x.stake));if(v.houMin===1e-4)assert.ok([...X.values()].every(x=>x.stake))}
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
test('7.1.8 競輪の新規判別・復元した候補・旧設定は全て3連複、その他4競技の選択は従来通り',()=>{
 const pol=withPolicyDefaults({houOff:['R']}),H=L[0].H;
 for(const sport of [null,'rin']){const a=erabu({...H,sport},pol);assert.equal(a.h,'R');assert.deepEqual(a.hantei.map(x=>x.h),['R']);assert.ok(a.tickets.every(t=>houOf(t.k)==='R'));assert.ok(!policyMoves(pol,{},sport).some(x=>x.id.startsWith('houOff.')))}
 for(const sport of ['auto','fune','keiba','chihou']){assert.deepEqual(predictionHouList(sport,9),houList(sport,9));assert.ok(policyMoves(pol,{},sport).some(x=>x.id.startsWith('houOff.')))}
 const s=new System(emptyState(now0),{now:()=>L[0].r.at}),{result,...o}=L[0].r;s.append('import',{from:'試験',races:R.slice(0,60)});s.pol={...s.pol,houMin:1e-4};s.brain.pol=s.pol;
 const before=JSON.stringify(s.state.events);s.fix({...o,id:'2026-12-31|試験|1'},undefined,o.at);assert.equal(JSON.stringify(s.state.events.slice(0,-1)),before);const f=s.races.get('2026-12-31|試験|1').frozen;assert.equal(f.hou,'R');assert.equal(f.hantei.length,1);assert.equal(s.verify().ok,true);
});

test('ねらいめ（7.2.1）：当たると戻る額の見込みで、本命・穴・中穴・大穴に分ける。本命と、いちばん安い組は候補に入れない。前の4等分の記録も、前の決まりで読める',()=>{
 const rows=Array.from({length:35},(_,i)=>({k:'1-'+(i+2)+'-'+(i+3),p:(35-i)/630,yen:200+i*400,e:70}));
 const A=neraiTable(rows,.42),B=A.list;assert.equal(A.total,35);assert.equal(A.low,200);assert.equal(B.k.length,34);assert.ok(B.p.every((x,i)=>!i||x<=B.p[i-1]),'来やすい順');
 assert.deepEqual([999,1000,2999,3000,9999,10000].map(y=>neraiObi(y,1000)),[null,'穴','穴','中穴','中穴','大穴']);
 const H={sport:null,n:7,kubun:{type:'荒れ'},list:[],nerai:A},p=withPolicyDefaults({houOff:['R'],houMin:1e-4}),d=erabu(H,p),f={...d,hou:d.h};
 assert.ok(validNerai(f));assert.deepEqual(d.tickets.map(t=>t.k),rows.filter(t=>t.yen>=1000).slice(0,3).map(t=>t.k),'穴の中で、来やすい順');assert.ok(d.tickets.every(x=>x.yen>=1000&&x.band==='穴'));assert.equal(d.nerai.hon,1000);
 assert.deepEqual(erabu(liteH(H),p),d);assert.ok(erabu(H,{...p,honYen:2000}).tickets.every(t=>t.yen>=2000));
 for(const t of [{band:'本命'},{band:'大穴'},{yen:900},{yen:200}])assert.equal(validNerai({...f,tickets:d.tickets.map(x=>({...x,...t}))}),false,JSON.stringify(t));assert.equal(validNerai({...f,nerai:{...f.nerai,hon:50}}),false);assert.equal(validNerai({...f,nerai:{...f.nerai,kind:'別の分け方'}}),false);
 // 全部が同じ額・表が無いときは、選ばない
 assert.equal(erabu({...H,nerai:neraiTable(rows.map(t=>({...t,yen:2000})),.42)},p),null);assert.equal(erabu({...H,nerai:undefined},p),null);
 // 7.1.9〜7.1.15の記録（4等分）
 const old={hou:'R',hantei:[{h:'R'}],nerai:{kind:'推定払戻4帯-v1',total:35,low:200},tickets:[{k:'1-2-3',yen:600,band:'穴',rank2:20},{k:'1-2-4',yen:900,band:'中穴',rank2:40},{k:'1-2-5',yen:5000,band:'大穴',rank2:60}]};
 assert.ok(validNerai(old));for(const t of [{rank2:15},{band:'大穴'},{rank2:undefined}])assert.equal(validNerai({...old,tickets:[{...old.tickets[0],...t}]}),false);assert.equal(neraiBand(20,35),'穴');
});
test('7.1.9 予想・締切前再判別・記録の判定に3帯を固定し、他競技は従来通り。変数の比較にも本命を入れない',()=>{
 const pol=withPolicyDefaults({}),H=L[0].H;assert.ok(H.nerai.total>H.list.find(x=>x.h==='R').k.length);
 for(const {H} of L)for(const v of [pol,...policyMoves(pol,{},null).map(a=>a.value)]){const d=erabu(H,v);if(d)assert.ok(validNerai({...d,hou:d.h})&&d.tickets.every(t=>t.q>=v.houMin-1e-6));else assert.ok(skipDecision(H,v))}
 for(const sport of ['auto','fune','keiba','chihou']){const {nerai,...oldH}=H;assert.deepEqual(erabu({...H,sport},pol),erabu({...oldH,sport},pol))}
 const s=new System(emptyState(now0),{now:()=>L[0].r.at}),{result,...o}=L[0].r;s.append('import',{from:'試験',races:R.slice(0,60)});s.pol={...s.pol,houMin:1e-4};s.brain.pol=s.pol;
 const before=JSON.stringify(s.state.events);s.fix({...o,id:'2026-12-31|試験|1'},undefined,o.at);
 const r=s.races.get('2026-12-31|試験|1'),v=s.view(r);assert.ok(validNerai(r.frozen));assert.ok(v.tickets.every(t=>t.band));assert.ok(s.summary().races.find(x=>x.id===r.id).nerai);
 assert.equal(JSON.stringify(s.state.events.slice(0,-1)),before);assert.equal(s.verify().ok,true);
 assert.ok([...policyOutcome(B.derived,pol,[...B.derived.keys()]).values()].every(x=>x.stake?validNerai(x.f):validSkip({...x.f,stake:0})));
});
test('7.2.0 競輪の点数と見送り：当たる見込みが下限に届く組だけを1〜3点。1つも無ければ見送り。「もし買っていたら」の案を残し、書き換えた記録は受け付けない',()=>{
 const rows=[];for(let a=1;a<=7;a++)for(let b=a+1;b<=7;b++)for(let c=b+1;c<=7;c++)rows.push({k:[a,b,c].join('-'),p:.001,yen:600+rows.length*50,e:30});
 const H=n=>({sport:null,n:7,kubun:{type:'標準',P:[.2,.5,.3],cuts:[400,1300]},list:[],nerai:neraiTable(rows.map((x,i)=>i>=20&&i<20+n?{...x,p:.05-.001*i}:x),.42)}),p=withPolicyDefaults({});
 assert.equal(p.houMin,.05);assert.equal(p.honYen,1000);for(const [n,want] of [[1,1],[2,2],[3,3],[5,3]]){const d=erabu(H(n),{...p,houMin:.025});assert.equal(d.tickets.length,want);assert.ok(d.tickets.every(t=>t.q>.02));assert.equal(skipDecision(H(n),{...p,houMin:.025}),null);assert.ok(validPointStudy({...d,hou:d.h,cap:3}));assert.ok(erabu(H(n),{...p,houMin:.025,ptsCap:9}).tickets.length<=3)}
 // 届く組は、払戻の見込みが高いだけの来にくい組より、必ず先に選ぶ
 {const X=rows.map((x,i)=>i===20?{...x,p:.051}:i===34?{...x,p:.049,yen:90000}:x),d=erabu({...H(0),nerai:neraiTable(X,.42)},p);assert.deepEqual(d.tickets.map(t=>t.k),[rows[20].k]);assert.equal(d.pointStudy.plans[0].tickets[0].k,rows[20].k)}
 const h=H(0);assert.equal(erabu(h,p),null);const d=skipDecision(h,p),f=chijimu({hou:d.h,nerai:d.nerai,miokuri:d.miokuri,pointStudy:d.pointStudy,type:'標準',kubun:h.kubun,hantei:d.hantei,goal:1,tickets:d.tickets,P:0,G:0,E:0,stars:1,starValue:0,cap:3,top:[],lead:[],learned:1});
 assert.ok(validSkip(f)&&sorotta(f));assert.ok(!validPointStudy(f));assert.equal(f.miokuri.min,.05);assert.equal(f.miokuri.best,.001);assert.deepEqual(f.pointStudy.plans.map(x=>x.tickets.length),[1,2,3]);
 for(const bad of [{stake:100},{P:.1},{pointStudy:undefined},{miokuri:{...f.miokuri,best:.06}},{miokuri:{...f.miokuri,min:0}},{miokuri:{...f.miokuri,reason:'別の理由'}},{miokuri:{...f.miokuri,kind:'別の見送り'}},{tickets:[{k:'1-2-3'}]}])assert.equal(validSkip({...f,...bad}),false,JSON.stringify(bad));
 assert.ok(skipDecision({...h,sport:'auto'},p)===null);
});
test('7.2.0 決まりの点検：これまでのレースを今の選び方で予想し直しても（更新の前の試し起動と同じ）、見送りも1〜3点も、決まりどおり',()=>{
 const s=new System(emptyState(now0),{now:()=>'2027-01-31T00:00:00Z'});s.append('import',{from:'試験',races:R.slice(0,160)});s.rebuild();
 for(const houMin of [.0001,.05,.4]){s.pol={...s.pol,houMin};s._rule=null;s.brain.pol=s.pol;const X=[...s.outcome(s.pol).values()];assert.ok(X.length>100);assert.ok(houMin===.0001?X.every(x=>x.stake):houMin===.4?X.every(x=>!x.stake):X.some(x=>x.stake)&&X.some(x=>!x.stake));assert.deepEqual(s.kimari(true).filter(r=>r.bad.length).map(r=>r.name+r.bad.length),[],'下限'+houMin)}
});
test('7.2.1 切り替え：前の線引きの上で調べていた買い方の案は終え、1回だけ調べ直す。7.2.0の間に使い始めた値の下限は新しい初めの値に、学習が自分で変えた値はそのままに',()=>{
 const s=new System(emptyState(now0),{now:()=>'2027-01-31T00:00:00Z'});s.append('import',{from:'試験',races:R.slice(0,60)});const {honYen,...old}=withPolicyDefaults({houMin:.03,houA:1.4});void honYen;s.append('adopt',{kind:'policy',value:old,change:'7.2.0で使い始めた案'});
 const J=JSON.parse(JSON.stringify(s.exportJSON()));J.loop={...J.loop,applied:(J.loop?.applied||[]).filter(x=>x!=='7.2.1-線'),rounds:9,trials:[{id:'x',kind:'policy',value:old,change:'前の案',need:10},{id:'y',kind:'model',value:{},change:'予想の案',need:10}]};
 const st={...s.state,loop:J.loop},z=new System(st,{now:()=>'2027-01-31T00:00:00Z'});assert.equal(z.pol.houMin,policyDefaults.houMin);assert.equal(z.pol.honYen,1000);assert.equal(z.pol.houA,1.4);assert.ok(!z.state.loop.trials.some(t=>t.kind==='policy'));assert.ok(z.state.loop.applied.includes('7.2.1-線'));assert.match(z.state.loop.metaLog.at(-1).text,/買う組の決め方を直した/);
 const n=z.state.loop.metaLog.length;z.senChange();assert.equal(z.state.loop.metaLog.length,n,'1回だけ');
 const k=new System(emptyState(now0),{now:()=>'2027-01-31T00:00:00Z'});k.append('adopt',{kind:'policy',value:{...old,houMin:.036},change:'学習が上げた下限'});k.rebuild();assert.equal(k.pol.houMin,.036);
});
