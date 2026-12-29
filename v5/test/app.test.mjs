// 画面（6.16.0）：記録が無くても・あっても、自動取得が切でも入でも、5つのタブが止まらずに描けるか。折りたたみの中身も全部作ってみる。
import test from './mae.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {System,emptyState} from '../core/system.mjs';
import {screen} from './dom.mjs';
import {WAYS} from '../app/susumekata.mjs';
const pages=JSON.parse(fs.readFileSync(new URL('./fixtures/pages.json',import.meta.url)));
const TABS=['yoso','kekka','seiseki','gakushu','hozon'];
let turn=0;
// 画面を1つ開く。mode：'server'＝ターマックス、''＝この画面のみ
async function open({mode='',summary=null,state=null,read=true,auto=null,fune=null,keiba=null,chihou=null}={}){
  const scr=screen(),store=new Map(read?[['keirin-guide','1']]:[]);if(state)store.set('keirin-v5-state',JSON.stringify(state));if(auto)store.set('keirin-kind','auto');if(fune)store.set('keirin-kind','fune');if(keiba)store.set('keirin-kind','keiba');if(chihou)store.set('keirin-kind','chihou');
  const query=scr.document.querySelector;scr.document.querySelector=s=>{const m=/meta\[name="([\w-]+)"\]/.exec(s);return m?{content:m[1]==='keirin-mode'?mode:'印'}:query(s)};
  const keep={},put=(k,v)=>{keep[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true})},timers=[];
  put('document',scr.document);put('Node',scr.Node);put('window',{addEventListener(){}});put('scrollTo',()=>{});
  put('localStorage',{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)});
  put('setInterval',(f,ms)=>{timers.push({f,ms});return 0});
  put('fetch',async u=>({ok:true,json:async()=>structuredClone(auto&&String(u).includes('/api/auto/')?auto:fune&&String(u).includes('/api/fune/')?fune:keiba&&String(u).includes('/api/keiba/')?keiba:chihou&&String(u).includes('/api/chihou/')?chihou:summary)}));
  await import('../app/app.mjs?'+(++turn));await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
  const {main,tabs,status,ver}=scr.ids;
  return {scr,main,status,ver,store,timers,
    go(t){tabs.onclick({target:tabs.children.find(b=>b.dataset.tab===t)});return main.textContent},
    find:text=>[...main.walk()].find(x=>x.tagName==='BUTTON'&&x.textContent.includes(text)),
    close(){for(const [k,d] of Object.entries(keep)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]}}};
}
const allTabs=a=>Object.fromEntries(TABS.map(t=>{a.go(t);a.scr.openAll(a.main);return [t,{text:a.main.textContent,folds:[...a.main.walk()].filter(x=>x.tagName==='DETAILS'&&x.open).length}]}));
const clean=text=>{assert.doesNotMatch(text,/undefined|NaN|\[object|null/,'中身の無い言葉が画面に出ていない');assert.doesNotMatch(text,/でたらめ/,'システムがいい加減だと読める言葉を使わない（6.41.1）');
  // 6.65.0：丸めていない数・無限大・英語のサイト名・意味の無い境目が、画面に出ていない（12/29に、本物の記録で全部の画面を読んで見つけたもの）
  assert.deepEqual(text.match(/.{0,40}\d\.\d{6,}.{0,20}/g)||[],[],'丸めていない数');assert.doesNotMatch(text,/∞|Infinity/);assert.doesNotMatch(text,/Open-Meteo/);assert.doesNotMatch(text,/境目 0%/)};

test('画面：記録が無くても、5つのタブを描ける',async()=>{
  const a=await open();
  try{assert.equal(a.status.textContent,'自動取得は切れています');assert.match(a.ver.textContent,/^Ver\.\d+\.\d+\.\d+$/);
    const T=allTabs(a);for(const t of TABS)clean(T[t].text);
    assert.match(T.yoso.text,/買うレースはありません/);assert.match(T.yoso.text,/3連複/);assert.match(T.kekka.text,/まだありません/);assert.match(T.seiseki.text,/まだありません/);assert.match(T.hozon.text,/書き出す/)}
  finally{a.close()}
});
test('画面：記録があるとき（結果待ち・的中・外れ）と、自動取得の入・切',async()=>{
  let clock='2026-12-14T00:00:00Z';const sys=new System(emptyState(clock),{now:()=>clock,weather:async()=>({sky:'晴',wind:3.2,source:'試験'})});
  const at=(p,m)=>new Date(Date.parse(p.close)+m*60e3).toISOString(),order=[...pages].sort((a,b)=>Date.parse(a.close)-Date.parse(b.close)),last=order.at(-1);
  // 結果の出たレース（1つは予想の組を当たりにする）と、締切前のレース
  for(const [i,p] of order.slice(0,-1).entries()){clock=at(p,-20);const r=await sys.paste(p.card+'\n'+p.odds),v=r.items[0].race;clock=at(p,20);
    sys.append('result',{id:p.id,result:{kind:'normal',k:v.tickets.length&&i%2===0?v.tickets[0].k:p.k,pay:p.pay,at:clock,officialClose:p.close,finish:p.k.split('-').map(Number)}});sys.rebuild()}
  clock=at(last,-30);await sys.paste(last.card+'\n'+last.odds);
  // どの区分でも買い目の出る画面を確かめるため、締切前のレースに買い目を持たせる
  const S=sys.summary(),wait=S.pending.find(v=>v.id===last.id);assert.ok(wait,'締切前のレースがある');
  // 自動取得が入のときは締切の時刻が分かり、貼り付けでは分からないことがある
  if(!wait.tickets.length)Object.assign(wait,{outOfScope:false,type:'荒れ',stake:200,pAny:.08,rank:'割安',tan:{votes:250000},tickets:[{k:'1-2-3',odds:24.5,oc:21.8,pc:.031,cheap:.21},{k:'2-4-7',odds:31.2,pc:.02,cheap:.08}]});
  S.flowCheck={n:3,now:.22,drop:.3,model:.15,keep:.8,learned:3,pick:{n:6,said:79.4,real:75.9}};S.buyCompare={races:151,rows:[{name:'今の買い方',n:151,hit:27,stake:45300,back:35730,miss:16,ny:47,p:7.5,exp:10500,ys:14100},{name:'前の買い方',n:151,hit:7,stake:30200,back:15880,miss:55,ny:47,p:3.5,exp:7100,ys:9400}]};S.tanCheck={n:3,mean:.02,se:.1,p:.4,pick:{割安:{n:3,hit:1,back:900,stake:600},来やすい:{n:3,hit:0,back:0,stake:600}}};
  // 学習のループの様子（6.18.0）：調べた案・確かめ中の案・物差しの点検
  S.learning.loop={rounds:1234,tests:3,status:['予想の案を1つずつ調べています。169通りのうち42通りが済みました'],counts:{'⑥メタループ':3},log:[{category:'②増やすべきもの',kind:'買い方',text:'試験の記録'}],trials:[{kind:'policy',change:'1レースの点数の上限 2点→1点',progress:12,need:86,screen:{n:124,gain:.06,z:2.9,base:.91,cand:.97}},{kind:'model',change:'試験の案',progress:0,need:300,wait:true,screen:{n:400,gain:.004,z:1.4}}],
    board:{policy:{step:'済み',n:60,total:59,done:59,inert:39,result:'確かめに回した',top:[{change:'1レースの点数の上限 2点→1点',z:2.9,gain:.06,base:.91,cand:.97}]},buy:{step:'済み',n:60,total:18,done:18,inert:2,result:'差が小さい',top:[{change:'3連単のオッズを半分信じる票数 10,000→3,333',z:.8,gain:.004,base:.91,cand:.914}]},model:{step:'調べる',n:400,total:169,done:42,inert:3,result:null,top:[{change:'試験の案',z:-.4,gain:-.001,base:null,cand:null}]}}};
  S.yardCheck={n:60,hits:2,expected:1.6,stake:12000,ev:10900,back:9000,low:.7,high:.5,few:false,races:130};S.anaCompare={races:60,rows:[{name:'穴',pts:90,hit:4,stake:9000,back:6900,exp:{pts:80,ev:6000}},{name:'大穴',pts:30,hit:0,stake:3000,back:0,exp:{pts:25,ev:1800}}]};
  const why=causes=>({shape:{n:178,rows:[{name:'当たり',n:27,exp:24.2,p:.6},{name:'荒れなかった',n:60,exp:61.4,p:.7},{name:'一人違い',n:64,exp:59.6,p:.9},{name:'二人以上違い',n:27,exp:32.8,p:.3}]},top:causes.length?{races:195,buys:59,now:99.2,best:104.4}:{races:195,buys:59,now:85.2,best:97.2},kinds:[{name:'単騎',cars:191,n:58,exp:48.2,p:.07,few:false},{name:'番手',cars:9,n:3,exp:2,p:1,few:true}],from:302,causes,
    yen:{races:74,back:67.6,hope:77.5,rows:[{name:'車券の手数料',yen:-25.4},{name:'穴の割高さ',yen:-3.6},{name:'組の選び方',yen:6.4},{name:'運',yen:-9.8}]}});
  S.stats.recStar[2]={s:3,n:60,hit:3,stake:12000,back:6900};S.kubun={...S.kubun,n:300,M:[[60,30,20],[30,40,20],[16,41,43]],live:{n:100,ok:43}};
  // 前の版で買った、荒れ以外のレース（買い目つき）が残っていても、画面に出さない
  {const v=S.races.find(x=>x.status!=='結果待ち');Object.assign(v,{type:'標準',status:'不的中',stake:100,back:0,tickets:[{k:'1-2-3',odds:5.1,pc:.1}]})}
  S.learning.loss.points={n:459,all:87.8,sd:7,by:[{from:1,to:100,v:77,sd:8},{from:101,to:200,v:91,sd:7},{from:201,to:300,v:89,sd:6}]};
  S.postChecks=[{change:'試験の変更',done:true,ok:true,state:'差は偶然の範囲',n:100,need:null,was:{stake:200,back:100,hit:1},now:{stake:200,back:180,hit:1}},{change:'試験の変更2',done:false,ok:null,state:'確かめ中',n:4,need:50,was:null,now:null}];
  const base={server:{mode:'ターマックス',loopMs:20000,loopLast:300,stops:[{from:at(last,-300),to:at(last,-200),min:100,how:'終了の記録なし（スマホに止められた可能性）'}],denied:{count:1,last:clock,reason:'合言葉なし'}},backup:{driveReady:true,folder:'試験',shared:true,files:[{where:'x',name:'y',at:clock,count:99999,size:3e6,label:'スマホの中'}]},update:{available:true,latest:'9.9.9'}};
  const F=enabled=>({cfg:{enabled,notify:true,leadFirst:60,leadLast:5,gapMs:3000,dailyMax:1500},site:'楽天Kドリームス',today:{races:3,withClose:3,predicted:1,results:0},next:{at:clock,race:last.venue+last.round+'R'},nextFirst:null,fill:{left:4,failed:0},count:{n:12},errors:[{at:clock,text:'取り直せた失敗'}],trouble:['試験の失敗。19:32に、自動で取り直します。'],events:[{at:clock,kind:'予想',text:'試験'}],cross:{n:2,same:2}});
  for(const enabled of [true,false]){
    const sum={...structuredClone(S),...base,fetch:F(enabled)};for(const v of [...sum.pending,...sum.races])if(v.id===last.id)Object.assign(v,structuredClone(wait),enabled?{close:last.close,closeBasis:'公式',before:30}:{close:null,before:null});
    if(!enabled)sum.buyCompare.rows[0].hit=5;sum.gaiin=why(enabled?[]:[{name:'単騎',kind:'種類',n:88,exp:48.2,p:1e-5,over:false}]);
    sum.redo=enabled?{n:172,changed:156,hit:[31,21],stake:[36600,25800],back:[31120,21030],ev:[79.1,81.8]}:{n:0,changed:0,hit:[0,0],stake:[0,0],back:[0,0]};
    sum.rules=[{of:'競輪',name:'1点は100円',n:20,bad:[]},{of:'競輪',name:'締切より前に決める',n:9,bad:enabled?[]:[{label:'12/14 試験 3R',date:'2026-12-14'}]},{of:'オート',name:'どのレースも見送らない',n:9,bad:[{label:'12/14 試験 4R',date:'2026-12-14'}]}];
    if(enabled)sum.server={...sum.server,watch:{on:true,can:true}};
    sum.matome={day:'2026-12-13',keirin:{n:3,hit:1,stake:600,back:1290,left:0,miss:{一人違い:1,荒れなかった:1}},auto:{n:2,hit:0,stake:400,back:0,left:1,miss:{一人違い:2}},off:0};
    const a=await open({mode:'server',summary:sum});
    try{assert.equal(a.status.textContent,enabled?'自動で動いています':'自動取得は切れています');
      const T=allTabs(a);for(const t of TABS){clean(T[t].text);assert.ok(T[t].folds>=1,t+'の折りたたみ');assert.doesNotMatch(T[t].text,/堅め|標準|中穴|本命/,t+'：穴・大穴専用なので、ほかの分け方の話は出さない（6.23.0）')}
      assert.match(T.kekka.text,/前の版で買った、荒れ以外の\d+レースは、ここには出していません。収支（成績）には入っています。/);assert.match(T.yoso.text,/\d+レースを調べて、荒れそうなのは/);assert.match(T.yoso.text,/荒れ人気のない選手が来て/);
      assert.match(T.yoso.text,enabled?/次の候補/:/次に買うレース/);assert.ok(T.yoso.text.includes(last.venue+' '+last.round+'R'));assert.match(T.yoso.text,/点で\d+円/);assert.match(T.yoso.text,/約\d+回に1回/);
      assert.match(T.yoso.text,/新しい版（Ver\.9\.9\.9）/);
      if(enabled){assert.match(T.yoso.text,/試験の失敗。19:32に、自動で取り直します。/);assert.doesNotMatch(T.yoso.text,/取り直せた失敗/);assert.match(T.yoso.text,/まだ買わない\d+:\d+に、買い目が決まります。いまの候補を見る変わることが多い/);assert.match(T.yoso.text,/サーバーが止まっていました.*見回りも遅れました。スマホの設定で/)}
      assert.match(T.yoso.text,/割安 21％/);assert.match(T.yoso.text,/約2,180円/);assert.match(T.yoso.text,/いま24\.5倍/);assert.match(T.gakushu.text,/締切のオッズの見込み/);assert.match(T.gakushu.text,/締切まで残るのは約80％とみています/);assert.match(T.gakushu.text,/買った組の見込みは、買う時79円、締切後に計算し直すと76円/);assert.match(T.gakushu.text,/見込みの案/);assert.match(T.gakushu.text,/来た組をより高く見ていたのは3連単です/);assert.match(T.gakushu.text,/予想の点数.*いまの予想88点オッズまで、あと12点/);assert.match(T.gakushu.text,/はじめの100レースは77点、そのあとは平均90点/);
      assert.match(T.seiseki.text,/100円あたり[\d,]+円戻っています/);assert.match(T.seiseki.text,/お金の流れ.*はじめから[\d,]+円(減りました|増えました)/);assert.match(T.seiseki.text,/元を取れた日は、\d+日のうち\d+日/);assert.match(T.seiseki.text,/お金の流れ.*です。12\/12今日(−|0円|\+)/,'お金の流れの目盛りは、暦の日');assert.match(T.seiseki.text,/穴と大穴運を除いた見込みは、穴75円・大穴72円/);assert.match(T.seiseki.text,/穴90点で当たり477円.*大穴30点で当たり00円/);assert.match(T.gakushu.text,/「荒れ」と見たレースは、10回に4\.3回、本当に荒れました/);assert.match(T.gakushu.text,/予想の重みは0から始め/);assert.match(T.seiseki.text,/今と前の買い方/);
      // 今と前の買い方の見比べ（6.24.0）。今の方が悪ければ、悪いと書く
      if(enabled){assert.match(T.seiseki.text,/当たりは、前の買い方の7回から27回に/);assert.match(T.seiseki.text,/いちばん長い外れ16レース55レース/);assert.match(T.seiseki.text,/実際に買った成績ではなく/)}else assert.match(T.seiseki.text,/当たりは、前の買い方の7回より少ない5回です/);
      // どこまで伸ばせるか（6.38.0）：届かないときは、届かないと書く
      assert.match(T.seiseki.text,enabled?/どこまで伸ばせるか約97円.*いちばんうまく選べても、約97円.*買い方を直すだけでは、100円は超えられません。/:/いちばんうまく選べれば、約104円.*実際にはここまで届きません。/);
      // なぜ減ったか・外れの中身・観察→分析→計画→実行（6.33.0）
      assert.match(T.seiseki.text,/(なぜ減ったか|お金の中身)いちばん減らしているのは「車券の手数料」の25円/);assert.match(T.seiseki.text,/組の選び方で\+29円が要ります。いまは\+6円です/);assert.match(T.seiseki.text,/最多は「一人違い」/);assert.match(T.seiseki.text,/外れの中身一人違い 3回、荒れなかった 1回/);assert.match(T.seiseki.text,/単騎48人58人/);assert.doesNotMatch(T.seiseki.text,/番手2人3人/,'数が少ない種類は出さない');
      assert.match(T.seiseki.text,enabled?/どれも見込みの範囲内です。/:/「単騎」の選手を、低く見すぎています。学習のループが、これに近い案から先に試します。/);assert.match(T.gakushu.text,/観察 → 分析 → 計画 → 実行。.*観察荒れの178レースで、当たり27回・外れ151回。いちばん多い外れは「一人違い」の64回です。/);assert.match(T.gakushu.text,/100円の行き先は、車券の手数料−25円、穴の割高さ−4円、組の選び方\+6円、運−10円。/);
      // 8つの進め方の使い分け（6.34.0）
      assert.equal(Object.keys(WAYS).length,8);for(const [t,x] of Object.values(WAYS)){assert.ok(T.gakushu.text.includes(t),t);assert.ok(T.gakushu.text.includes(x),x)}
assert.match(T.gakushu.text,/まずやって学ぶ使い始め \d+件/);assert.doesNotMatch(T.gakushu.text+T.yoso.text,/どのレースも見送らない/,'オートの決まりは、オートの方に出す（6.43.0）');
      if(enabled)assert.match(T.gakushu.text,/締切前の決め直し172レース.*締切の5分前に、出走表をもう1度取ります。.*172レースを決め直し、156レースで買い目が変わりました。.*100円あたりの見込みは、はじめの買い目のままなら79円、決め直して82円です。決め直した方が、良くなっています。/);else assert.match(T.gakushu.text,/締切前の決め直し0レース/);
      if(enabled){assert.match(T.gakushu.text,/決まりを守る守れています/);assert.doesNotMatch(T.yoso.text,/決まりを外れた/)}else{assert.match(T.gakushu.text,/決まりを守る1件の外れ/);assert.match(T.gakushu.text,/締切より前に決める：12\/14 試験 3R。/);assert.match(T.yoso.text,/決まりを外れた予想があります（締切より前に決める）/)}
      assert.match(T.gakushu.text,/3連単と3連複、どちらが正確か/);assert.match(T.gakushu.text,/変えた後に買った4レース（50レースで判定）/);
      assert.match(T.gakushu.text,/169通りのうち42通りが済みました。/);assert.match(T.gakushu.text,/新しい結果 12／86レース。これまでの記録では、見込みの回収率 91\.0％→97\.0％/);assert.match(T.gakushu.text,/見込みと実際の差は、偶然の範囲です/);assert.match(T.gakushu.text,/答えが変わらない案は39通り/);assert.match(T.seiseki.text,/運を除いた値です（105点）/);
      assert.match(T.gakushu.text,/①必要なもの/);assert.match(T.gakushu.text,/⑥メタループ/);assert.match(T.hozon.text,/異常なし/);assert.match(T.hozon.text,/この控えから戻す/);
      // 開いた折りたたみは、描き直しても開いたまま（30秒ごとの描き直しで閉じない）
      a.go('hozon');const open1=[...a.main.walk()].filter(x=>x.tagName==='DETAILS'&&x.open).length;assert.ok(open1>=2);
      // 1秒ごとの動き（締切までの残り）でも止まらない
      a.go('yoso');for(const t of a.timers)if(t.ms===1000)t.f();assert.match(a.main.textContent,enabled?/あと\d+(分|時間|:)/:/締切 不明/)}
    finally{a.close()}
  }
  // 中止（6.26.1）：予想した後に中止になったレースの買い目は出さない。全部中止の日は、大きく伝える
  const show=async off=>{const sum={...structuredClone(S),...base,fetch:{...F(true),off,trouble:[]}};for(const v of [...sum.pending,...sum.races])if(v.id===last.id)Object.assign(v,structuredClone(wait),{close:last.close,closeBasis:'公式',before:30});
    const a=await open({mode:'server',summary:sum});try{a.go('yoso');return a.main.textContent}finally{a.close()}};
  const one=await show({all:false,n:3,venues:[{name:last.venue,n:2,whole:true},{name:'試験場',n:1,whole:false}],races:[last.id]});
  assert.match(one,new RegExp(last.venue+'は、今日は中止です。試験場は、1レースが中止です。'));assert.match(one,/中止になったレースの買い目は無効です/);assert.doesNotMatch(one,/このレースをくわしく見る/);
  // 決まったら「いま買えます」。買わないことになったレースは、そう知らせる（6.38.0）
  const go=async(done,gone)=>{const sum={...structuredClone(S),...base,fetch:{...F(true),done,trouble:[]}};for(const v of [...sum.pending,...sum.races])if(v.id===last.id)Object.assign(v,structuredClone(wait),{close:last.close,closeBasis:'公式',before:30},gone?{tickets:[],outOfScope:true,dropped:true}:{});
    const a=await open({mode:'server',summary:sum});try{a.go('yoso');return a.main.textContent}finally{a.close()}};
  const yes=await go([last.id]);assert.match(yes,/次に買うレース/);assert.match(yes,/いま買えます\d+:\d+の締切までに買います。/);assert.match(yes,/3連複で、上の組を100円ずつ買います。/);assert.doesNotMatch(yes,/まだ買わない\d/);
  const no=await go([last.id],true);assert.match(no,new RegExp(last.venue+' '+last.round+'Rは、締切前に決め直した結果、買わないことになりました。'));
  const all=await show({all:true,n:74,venues:Array.from({length:8},(_,i)=>({name:'場'+i,n:9,whole:true})),races:[last.id]});
  assert.match(all,/今日のレースはすべて中止8場・74レースとも開催なし/);assert.doesNotMatch(all,/このレースをくわしく見る/);
});
// 6.37.0：買い目を決める時刻を、設定で選ぶ。決め直しが済んだレースは、選んだ時刻に関わらず「決まりました」
test('画面：買い目を決める時刻を選べる（自動取得が入のときだけ出る）',async()=>{
  const sys=new System(emptyState('2026-12-14T00:00:00Z'),{now:()=>'2026-12-14T00:00:00Z'}),sum=(enabled,leadLast)=>({...structuredClone(sys.summary()),server:{mode:'ターマックス',loopMs:20000,stops:[]},backup:{driveReady:true,folder:'試験',shared:true,files:[]},update:{},
    fetch:{cfg:{enabled,notify:true,leadFirst:60,leadLast,gapMs:3000,dailyMax:1500},site:'試験',today:{races:0,withClose:0,predicted:0,results:0},next:null,nextFirst:null,fill:{left:0,failed:0},count:{n:0},errors:[],trouble:[],events:[]}});
  const off=await open({mode:'server',summary:sum(false,5)});try{assert.doesNotMatch(off.go('hozon'),/買い目を決める時刻/)}finally{off.close()}
  const a=await open({mode:'server',summary:sum(true,5)});
  try{assert.match(a.go('hozon'),/買い目を決める時刻締切に近いほど、欠車などを見落としません。そのかわり、買う時間は短くなります。10分前5分前3分前/);assert.equal(a.find('5分前').className,'on');
    const sent=[];globalThis.fetch=async(u,o)=>{sent.push([u,JSON.parse(o.body)]);const s=sum(true,3);return {ok:true,json:async()=>({fetch:s.fetch,summary:s})}};
    await a.find('3分前').onclick();assert.deepEqual(sent.map(x=>x[1]),[{leadLast:3}]);assert.match(sent[0][0],/\/api\/fetch$/);assert.equal(a.find('3分前').className,'on');assert.equal(a.find('5分前').className,'')}
  finally{a.close()}
  // ほかの値が入っているときは、その値も選べる形で出す
  const b=await open({mode:'server',summary:sum(true,8)});try{assert.match(b.go('hozon'),/8分前10分前5分前3分前/)}finally{b.close()}
  const scr=screen(),keep=globalThis.document;globalThis.document=scr.document;
  try{const {phase}=await import('../app/race.mjs'),now=Date.parse('2026-12-14T03:00:00Z'),v={id:'x',close:'2026-12-14T03:03:30Z',before:5},S=done=>({fetch:{cfg:{enabled:true,leadLast:3},done}});
    assert.equal(phase(v,S([]),now).wait,true);assert.equal(phase(v,S([]),now).title,'まだ買わない');assert.match(phase(v,S([]),now).text,/12:00に、買い目が決まります。/);assert.equal(phase({...v,before:3,fetched:true},S([]),now).fixed,undefined,'自動のレースは、最後の決め直しが済むまで決まりにしない');assert.match(phase({...v,close:'2026-12-14T03:00:40Z'},S([]),now).title,/決め直せませんでした/);assert.equal(phase(v,S(['x']),now).fixed,true);assert.equal(phase(v,{fetch:{...S([]).fetch,undone:['x']}},now).title,'決め直せませんでした')}
  finally{globalThis.document=keep}
});
// 6.53.0：競艇の画面。競輪・オートと同じ5つの画面で、言葉だけが競艇のものになる
test('画面：競艇。学び始めの様子・今日のおすすめ・選手の表（枠・勝率・モーター・展示）・返還。5つの画面が、どれも開く',async()=>{
  const {funeWorld}=await import('./fune-world.mjs'),{createFune}=await import('../fune/index.mjs'),Y=await import('../fune/yomi.mjs'),{studyRace}=await import('../fune/hontai.mjs'),{default:fsx}=await import('node:fs'),{default:osx}=await import('node:os'),{default:px}=await import('node:path');void studyRace;
  const home=fsx.mkdtempSync(px.join(osx.tmpdir(),'keirin-ui-')),W=funeWorld({seed:4,places:[2,12]}),D='2026-12-28';let clock='2026-12-28T01:00:00Z';const A=createFune({home,now:()=>clock,days:3}),C=Y.parseB(W.B(D),D),base={server:{mode:'ターマックス'},backup:{files:[]},auto:true,fune:true,rules:[],matome:{day:'2026-12-27',keirin:{n:1,hit:0,stake:100,back:0,left:0,miss:{}},auto:{n:0,hit:0,stake:0,back:0,left:0,miss:{}},fune:{n:4,hit:1,stake:900,back:1500,left:0,miss:{}},off:0}};
  // 学び始めの間
  A.set(true);{const a=await open({mode:'server',summary:{...A.summary(),...base},fune:{...A.summary(),...base}});try{const t=a.go('yoso');assert.match(t,/過去の成績を集めています0／6個/);assert.match(t,/はじめの1回だけです/);for(const k of ['kekka','seiseki','gakushu','hozon'])a.go(k);assert.match(a.go('hozon'),/競艇の自動取得番組表・展示タイム・結果を ボートレース公式サイト から取ります/)}finally{a.close()}}
  // 予想して、1つは結果まで
  const L=C.places.flatMap(p=>p.races.map(race=>({day:D,venue:p.venue,race}))).slice(0,5);for(const x of L)await A.sys.yosou({...x,techo:null});
  {const x=W.at(D,2,1);clock=new Date(Date.parse(D+'T'+x.close+':00+09:00')-5*6e4).toISOString();await A.sys.yosou({...L[0],techo:null,info:{ex:Object.fromEntries(x.L.map(b=>[b.n,b.ex])),wind:x.wind,wave:x.wave}});clock=new Date(Date.parse(clock)+30*6e4).toISOString();A.sys.kekka(D+'|戸田|1',{state:'確定',k:x.k,pay:x.pay,finish:x.ord.map((b,i)=>({n:b.n,rank:i===5?'F':i+1}))})}
  const a=await open({mode:'server',summary:{...A.summary(),...base},fune:{...A.summary(),...base}});try{const t=a.go('yoso');assert.match(a.main.textContent,/戸田 /);assert.doesNotMatch(t,/試走|車券|オート/);assert.match(t,/舟券|今日のおすすめ/);for(const f of a.main.walk())f.open=true;const all=a.go('kekka');assert.match(all,/戸田 1R/);assert.match(a.go('seiseki'),/競艇4レースで1回当たり/);const g=a.go('gakushu');for(const w of ['長い目の見直し','締切前の決め直し','外れの原因さがし','変えたことの点検','まずやって学ぶ','毎日の振り返り','1レースごとの学び','決まりを守る'])assert.ok(g.includes(w),w);assert.match(a.go('hozon'),/keirin-v5_fune\.json.*12時間に1回まで/)}finally{a.close()}
  // 過去のレースで腕試し（6.54.0）
  {const s0={...A.summary(),...base},row={n:1260,pts:2900,hit:150,hope:151.2,stake:290000,back:223000,rate:76.9,se:9.1},K={at:clock,from:'2026-11-23',to:'2026-12-27',days:35,now:row,halves:[row,row],bands:[{from:1,to:4,n:900,hope:300,hit:310,rate:78},{from:12,to:20,n:2000,hope:130,hit:128,rate:81.4},{from:120,to:null,n:9000,hope:40,hit:30,rate:55}],plans:[{change:'1レースの点数の上限 3点→1点',n:1260,hit:80,pts:1260,rate:82.1,se:12,z:.6}],tried:21,good:null};
    for(const [k,re] of [[K,/100円が約77円に1,260レースで150回当たり（約8回に1回）/],[{...K,modosu:{from:90.1,to:98.2}},/100円が約77円に/],[{now:{done:3,of:45}},/いま計算しています（3／45日）/]]){const b=await open({mode:'server',summary:{...s0,renshu:k},fune:{...s0,renshu:k}});try{const t=b.go('seiseki');assert.match(t,/過去のレースで腕試し/);assert.match(t,re);assert.equal(/元の買い方（約98円）のほうが良かったので、元に戻しました/.test(t),!!k.modosu);if(k.at){for(const f of b.main.walk())if(f.tag==='details'||f.tagName==='DETAILS'){f.open=true;f.ontoggle?.()}}}finally{b.close()}}}
  // 選手の表と返還
  const scr=screen(),keep=globalThis.document;globalThis.document=scr.document;const Nk=globalThis.Node;globalThis.Node=scr.Node;try{const {detail}=await import('../app/race.mjs'),S=A.summary(),v=S.races.find(r=>r.round===1&&r.venue==='戸田'),box=detail(v,{...S,...base},Date.parse(clock),{open:true});assert.match(box.textContent,/枠選手勝率モーター展示/);assert.match(box.textContent,/最速/);assert.match(box.textContent,/番の艇はフライングや欠場などのため.*返還です/)}finally{globalThis.document=keep;globalThis.Node=Nk}
});
// 6.64.0：全競技の今日・全競技の合計・締切前に見きわめる候補・直前の変化
test('画面：全競技の今日は、次の締切と収支を競技ごとに出し、押すとその競技に切り替わる。1つの競技だけの人には出さない。候補は「下見」で見せ、見送りとは書かない',async()=>{
  const {funeWorld}=await import('./fune-world.mjs'),{createFune}=await import('../fune/index.mjs'),Y=await import('../fune/yomi.mjs'),{default:fsx}=await import('node:fs'),{default:osx}=await import('node:os'),{default:px}=await import('node:path');
  const W=funeWorld({seed:4,places:[2,12]}),D='2026-12-28';let clock='2026-12-28T01:00:00Z';const A=createFune({home:fsx.mkdtempSync(px.join(osx.tmpdir(),'keirin-ui-')),now:()=>clock,days:3}),C=Y.parseB(W.B(D),D),L=C.places.flatMap(p=>p.races.map(race=>({day:D,venue:p.venue,race}))).slice(0,3);for(const x of L)await A.sys.yosou({...x,techo:null});
  const x=W.at(D,2,1),I=Y.parseInfo(W.info(D,2,1));clock=new Date(Date.parse(D+'T'+x.close+':00+09:00')-5*6e4).toISOString();await A.sys.yosou({...L[0],techo:null,info:{...I,tilt:{...I.tilt,6:3},buhin:{1:['ギヤ','キャリボ']}}});clock=new Date(Date.parse(clock)+30*6e4).toISOString();A.sys.kekka(D+'|戸田|1',{state:'確定',k:x.k,pay:x.pay,finish:x.ord.map((b,i)=>({n:b.n,rank:i+1}))});A.set(true);
  const row=(k,name,on,n,hit,stake,back,next,all=n,plan=null)=>({k,name,on,today:{n,hit,stake,back,left:0},all:{n:all,hit,stake,back},next,plan}),Z={day:D,rows:[row('keirin','競輪',true,14,6,4200,9850,{venue:'前橋',round:4,close:new Date(Date.parse(clock)+36e5).toISOString()}),row('auto','オート',false,1,0,300,0,null),row('fune','競艇',true,0,0,0,0,null,9,{next:{at:new Date(Date.parse(clock)+9e5).toISOString(),race:'住之江5R',left:8},known:true}),row('keiba','中央競馬',false,0,0,0,0,null)],today:{n:15,hit:6,stake:4500,back:9850,left:0},all:{n:24,hit:6,stake:4500,back:9850}};
  const base={server:{mode:'ターマックス'},backup:{files:[]},auto:true,fune:true,rules:[],zentai:Z},s0=A.summary(),pre=[0,1].map(i=>({id:D+'|住之江|'+(i+5),venue:'住之江',round:i+5,close:new Date(Date.parse(clock)+(40+i*30)*6e4).toISOString(),at:new Date(Date.parse(clock)+(35+i*30)*6e4).toISOString(),t:['1-4-5','2-4-6']})),S={...s0,...base,osusume:pre,fetch:{...s0.fetch,study:null,kouho:8}},K={...new System(emptyState(clock),{now:()=>clock}).screen(),...base};
  const a=await open({mode:'server',summary:K,fune:S});try{const t=a.go('yoso').replace(/\u200b/g,'');assert.match(t,/住之江 5R下見/);assert.match(t,/このほかに、締切前に見きわめる候補が6レースあります。「下見」は、朝の見立てです。締切の5分ほど前に展示タイムを見て、100円で100円以上戻る見込みの組があるレースだけを買います/);assert.match(t,/今日のおすすめ3レース/);assert.doesNotMatch(t,/見送/);
    assert.match(t,/全競技の今日競輪次は \d\d:\d\d 前橋4R14レースで6回当たり\+5,650円オート自動取得は切1レースで当たり無し−300円競艇次の予想は \d\d:\d\d残り8レース—合計15レースで6回当たり\+5,350円/);assert.doesNotMatch(t,/終わりました|ありませんでした/);assert.doesNotMatch(t,/この前に/);assert.match(a.go('seiseki'),/全競技の合計競技当たり100円が収支競輪6／14235円\+5,650円/);
    a.go('yoso');const b=[...a.main.walk()].filter(x=>x.tagName==='BUTTON'&&/zen/.test(x.className));assert.equal(b.length,3,'使っていない競技は出さない');assert.equal(b[2].attrs['aria-current'],'true');b[2].click();assert.match(a.main.textContent,/住之江/);b[0].click();await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));assert.equal(a.scr.ids.title.textContent,'競輪予想');assert.equal(a.store.get('keirin-kind'),'keirin')}finally{a.close()}
  // 6.66.0：まだ1つも決まっていない朝は「候補」と呼び、いつもは何レース買うかを添える
  {const q={...S,races:[],pending:[],renshu:{at:clock,from:'2026-11-23',to:'2026-12-27',days:35,now:{n:300,pts:350,hit:30,hope:23,rate:150,se:30,mikomi:104.8,mse:6.1},mono:{n:5000,x:64,y:75,b:1.1,z:5},sen:87.2,kijun:87,halves:[],bands:[],plans:[],tried:9,good:null}},c=await open({mode:'server',summary:K,fune:q});try{const t=c.go('yoso').replace(/\u200b/g,'');assert.match(t,/今日の候補8レース/);assert.match(t,/このほかに、締切前に見きわめる候補が6レースあります/);assert.match(t,/いつもは、買うのは1日に9レースほどです/);assert.doesNotMatch(t,/今日のおすすめ|見送/);
    // 使い方とことばも、いまの決め方（うまみの基準）で説明する
    assert.match(t,/100円で100円以上戻る見込みの穴があるレースだけを選んで出します/);assert.match(t,/100円以上戻る見込みの穴が多いレースほど点数が増えます/);assert.match(t,/その中から、うまみの大きい穴があるレースだけを選びます/);assert.match(t,/いまは、うまみが100円あたり90円以上の組だけを買います/);assert.doesNotMatch(t,/狙いやすいレースだけ|「穴の組が来やすい」と出た/);
    const h=c.go('seiseki');assert.doesNotMatch(h,/NaN/);assert.match(h,/100円が約105円の見込み当たりの運を除いた計算（±6円）100円を超えていそうですが、まだ言い切れません。もっとたくさんのレースで確かめるまでは、「記録だけ」のままがおすすめです/);assert.match(h,/本当の払戻は、約150円でした。300レースで30回当たり（見込みは23回。多く当たった分は、運です）/);assert.doesNotMatch(h,/前回の計算/);assert.doesNotMatch(h,/100円を超えている見込みです/);assert.match(h,/うまみ（来る見込み×払戻の見込み）が87円以上の組だけです。過去のレースでは、うまみが約87円より上の組が、100円で100円以上戻る見込みでした。1日におよそ9レースを買い、当たりは1\.5日に1回ほどの見込みです/)}finally{c.close()}
    // ゆれの幅の2つ分を引いても100円を超えるときだけ「超えている」と言う。100円に届いていないときは、どちらも言わない
    for(const [mikomi,mse,yes,no] of [[104.8,2.3,/100円を超えている見込みです/,/まだ言い切れません/],[104.8,2.5,/まだ言い切れません/,/100円を超えている見込みです/],[96,2,/100円が約96円の見込み当たりの運を除いた計算（±2円）[^]*前回の計算では、約91円でした/,/まだ言い切れません|100円を超えている見込みです/]]){const d=await open({mode:'server',summary:K,fune:{...q,renshu:{...q.renshu,mae:{rate:140,mikomi:91.2},now:{...q.renshu.now,mikomi,mse}}}});try{const h=d.go('seiseki');assert.match(h,yes);assert.doesNotMatch(h,no)}finally{d.close()}}}
  // 6.64.1：候補のほうが、次の買い目より先に締め切られるとき：いちばん上に「この前に」と添え、「全競技の今日」は候補の時刻を先に出す。買い目が先なら、今までどおり
  {const v0=s0.races.filter(v=>v.status==='結果待ち'&&Date.parse(v.close)>Date.parse(clock)).sort((a,b)=>Date.parse(a.close)-Date.parse(b.close))[0],k=n=>new Date(Date.parse(v0.close)+n*6e4).toISOString(),see=async(N,re,no)=>{const zen={...Z,rows:Z.rows.map(r=>r.k==='fune'?{...r,next:{venue:v0.venue,round:v0.round,close:v0.close},plan:{next:N,known:true}}:r)},q={...S,zentai:zen,fetch:{...S.fetch,nextFirst:N}},c=await open({mode:'server',summary:K,fune:q});try{const t=c.go('yoso').replace(/\u200b/g,'');assert.match(t,re);if(no)assert.doesNotMatch(t,no)}finally{c.close()}};
    await see({at:k(-2),race:'住之江5R',close:k(-1),left:8},/この前に、\d\d:\d\dごろ、住之江5Rを買うか決めます。[^]*競艇次の予想は \d\d:\d\d残り8レース/);await see({at:k(15),race:'住之江5R',close:k(20),left:8},new RegExp('競艇次は \\d\\d:\\d\\d '+v0.venue+v0.round+'R残り8レース'),/この前に/)}
  {const one={...Z,rows:Z.rows.map(r=>r.k==='keirin'?r:{...r,on:false,today:{...r.today,n:0},all:{...r.all,n:0}})},q={...K,zentai:one},c=await open({mode:'server',summary:q});try{assert.doesNotMatch(c.go('yoso'),/全競技/);assert.doesNotMatch(c.go('seiseki'),/全競技/)}finally{c.close()}}
  const scr=screen(),keep=globalThis.document,Nk=globalThis.Node;globalThis.document=scr.document;globalThis.Node=scr.Node;try{const {detail}=await import('../app/race.mjs'),v=s0.races.find(r=>r.round===1&&r.venue==='戸田'),t=detail(v,S,Date.parse(clock),{open:true}).textContent;assert.match(t,/チルトを上げた艇：.*6番（\+3\.0）。外からまくる作戦/);assert.match(t,/部品を替えた艇：1番（ギヤ・キャリボ）。/)}finally{globalThis.document=keep;globalThis.Node=Nk}
});
// 6.65.0：競艇の1年分を集めている間の進み具合。設定から止められる。そろったら出さない
test('画面：競艇の1年分の成績を集めている間は、進み具合とあと何日かを出す。学び始めの間・止めた人・そろった人・ほかの競技には出さない。設定から止められる',async()=>{
  const {createFune}=await import('../fune/index.mjs'),{default:fsx}=await import('node:fs'),{default:osx}=await import('node:os'),{default:px}=await import('node:path'),clock='2026-12-29T03:00:00Z',A=createFune({home:fsx.mkdtempSync(px.join(osx.tmpdir(),'keirin-ui-')),now:()=>clock,days:3});A.set(true);
  const base={server:{mode:'ターマックス'},backup:{files:[]},auto:true,fune:true,rules:[]},s0=A.summary(),see=async(f,...re)=>{const S={...s0,...base,fetch:{...s0.fetch,study:null,...f}},a=await open({mode:'server',summary:S,fune:S});try{const t=a.go('yoso').replace(/\u200b/g,''),h=a.go('hozon');for(const [w,r,on] of re)assert.equal(r.test(w==='予想'?t:h),on,w+' '+r);clean(t);clean(h)}finally{a.close()}},N={done:null,off:false,days:95,of:640,got:160};
  await see({nen:N},['予想',/1年分の成績を集めています25％あと4日ほど/,true],['予想',/予想は、いつもどおり続きます/,true],['設定',/過去の成績を1年分に増やす集めています（25％）/,true]);await see({nen:{...N,done:clock,days:365}},['予想',/1年分の成績/,false],['設定',/そろいました（365日分）/,true]);await see({nen:{...N,done:clock,off:true}},['予想',/1年分の成績/,false],['設定',/5日ほどかけて集めます/,true]);
  await see({nen:N,study:{got:3,of:90,days:45}},['予想',/1年分の成績を集めています/,false]);await see({nen:null},['予想',/1年分の成績/,false]);
  await see({nen:N},['設定',/ボートキャスト（公式の映像サービス）：候補のレースのオリジナル展示/,true]);
});
// 6.55.0：中央競馬の5つの画面。学び始め・開催の無い日・おすすめ・馬の表・言葉のちがい
test('画面：中央競馬。学び始めの様子・開催の無い日・今日のおすすめ・馬の表（騎手・馬体重・前走）。5つの画面が、どれも開く',async()=>{
  const {keibaWorld}=await import('./keiba-world.mjs'),{keibaSite}=await import('./keiba-site.mjs'),{createKeiba}=await import('../keiba/index.mjs'),{default:fsx}=await import('node:fs'),{default:osx}=await import('node:os'),{default:px}=await import('node:path');
  const home=fsx.mkdtempSync(px.join(osx.tmpdir(),'keirin-ui-')),W=keibaWorld({seed:5,places:[6,9]}),Z=keibaSite(W),A=createKeiba({home,now:Z.now,fetchImpl:Z.f,sleep:async()=>{},settings:()=>({leadLast:5})}),base={server:{mode:'ターマックス'},backup:{files:[]},auto:true,fune:true,keiba:true,rules:[],matome:{day:'2026-12-27',keirin:{n:1,hit:0,stake:100,back:0,left:0,miss:{}},auto:{n:0,hit:0,stake:0,back:0,left:0,miss:{}},keiba:{n:3,hit:1,stake:700,back:2400,left:0,miss:{}},off:0}},go=async(n,s=30)=>{for(let i=0;i<n;i++){await A.tick();Z.step(s)}},see=async f=>{const S={...A.summary(),...base},a=await open({mode:'server',summary:S,keiba:S});try{await f(a)}finally{a.close()}};
  await see(a=>{const t=a.go('yoso');assert.match(t,/JRAの出馬表と結果を、このスマホが自動で取ります/);assert.match(t,/馬券を買えるのは20歳からです/)});A.set(true);await go(5);
  await see(a=>{const t=a.go('yoso');assert.match(t,/過去の成績を集めています\d+／2\d\d個/);assert.match(t,/40分ほど/);for(const k of ['kekka','seiseki','gakushu'])a.go(k);assert.match(a.go('hozon'),/中央競馬の自動取得出馬表・馬体重・結果を JRA公式 から取ります/)});
  await go(90);
  // 6.66.1：夜中は「朝7時に調べます」。おとといの「使い切った」が残っていても、出さない。7時を過ぎたら「調べています」。使い切った日は「お休み」
  {const look=async(at,n,errors)=>{Z.at(at);const day=new Date(Date.parse(at)+9*36e5).toISOString().slice(0,10);Object.assign(A.T._st(),{count:{day,n},errors});let t='';await see(a=>{t=a.go('yoso').replace(/\u200b/g,'')});return t},E=(at,text)=>[{at,text,key:'stop'}];
    let t=await look('2026-12-29T17:50:00Z',156,E('2026-12-28T11:05:59.462Z','今日の上限（400回）に達したので、あすまで休みます'));assert.match(t,/今日の開催は朝7時に調べます/);assert.doesNotMatch(t,/調べています|上限|あすまで/);
    t=await look('2026-12-29T22:00:10Z',156,[]);assert.match(t,/今日の開催を調べています/);assert.doesNotMatch(t,/朝7時/);
    t=await look('2026-12-29T22:00:10Z',400,E('2026-12-29T21:59:00Z','1日に見に行くのは400回までです。今日の分は使い切ったので、続きはあす、自動で取ります'));assert.match(t,/今日はお休み続きはあす、自動で始めます/);assert.match(t,/今日の分は使い切ったので、続きはあす、自動で取ります。/);assert.doesNotMatch(t,/調べています/);Object.assign(A.T._st(),{count:{day:null,n:0},errors:[]})}
  Z.at('2026-12-29T21:30:00Z');await go(120);await see(a=>{const t=a.go('yoso');assert.match(t,/今日の開催はありません次は1月2日/);assert.doesNotMatch(t,/1年分の成績/)});
  {const s0={...A.summary(),...base},S={...s0,fetch:{...s0.fetch,year:{got:145,of:289}}},a=await open({mode:'server',summary:S,keiba:S});try{assert.match(a.go('yoso'),/1年分の成績を集めています：50％そろうと、全部のレースで学び直します/)}finally{a.close()}
    const T={...s0,fetch:{...s0.fetch,year:{got:72,of:288,two:'2025'}}},b=await open({mode:'server',summary:T,keiba:T});try{assert.match(b.go('yoso'),/2025年の成績も集めています：25％そろうと、全部のレースで学び直します/)}finally{b.close()}} // 6.60.0・6.67.0
  Z.at('2027-01-01T21:30:00Z');await go(2*60*6);
  await see(a=>{const t=a.go('yoso');assert.match(a.main.textContent,/(中山|阪神) ?\d+R/);assert.doesNotMatch(t,/舟券|車券|展示|試走|艇/);for(const f of a.main.walk())f.open=true;assert.match(a.go('kekka'),/(中山|阪神) ?1?\dR/);assert.match(a.go('seiseki'),/中央競馬3レースで1回当たり/);const g=a.go('gakushu');for(const w of ['長い目の見直し','締切前の決め直し','外れの原因さがし','変えたことの点検','まずやって学ぶ','毎日の振り返り','1レースごとの学び','決まりを守る'])assert.ok(g.includes(w),w);assert.match(g,/公式の過去の成績2\d\dレースを、先に学んであります/);assert.match(a.go('hozon'),/keirin-v5_keiba\.json.*12時間に1回まで/)});
  const scr=screen(),keep=globalThis.document;globalThis.document=scr.document;const Nk=globalThis.Node;globalThis.Node=scr.Node;try{const {detail}=await import('../app/race.mjs'),S=A.summary(),v=S.races.find(r=>r.versions||r.status!=='結果待ち')||S.races[0],box=detail(v,{...S,...base},Date.parse(Z.now()),{open:true}),t=box.textContent;assert.match(t,/番馬・騎手・前走からの着順馬体重/);assert.match(t,/\d+着・\d+着/);assert.match(t,/\d+頭.*(芝|ダート)[\d,]+m馬場は|\d+頭.*(芝|ダート)[\d,]+m/);assert.doesNotMatch(t,/人気\d|倍/)}finally{globalThis.document=keep;globalThis.Node=Nk}
});
// 6.68.0：地方競馬
test('画面：地方競馬。タブは中央競馬と別。はじめての人・出馬表を読んでいる間・おすすめ・馬の表（前5走）・ばんえい。5つの画面が、どれも開く',async()=>{
  const {chihouWorld}=await import('./chihou-world.mjs'),{chihouSite}=await import('./chihou-site.mjs'),{createChihou}=await import('../chihou/index.mjs'),{KINDS,KYOGI,isUma}=await import('../app/kyogi.mjs'),{default:fsx}=await import('node:fs'),{default:osx}=await import('node:os'),{default:px}=await import('node:path');
  // 上のタブ：5つの競技が、1つずつ。中央競馬と地方競馬は別のタブ（利用者の指示 12/30）
  const html=fsx.readFileSync(new URL('../app/index.html',import.meta.url),'utf8'),B=[...html.matchAll(/data-kind="(\w+)">([^<]+)</g)].map(x=>[x[1],x[2]]);assert.deepEqual(B,[['keirin','競輪'],['auto','オート'],['fune','競艇'],['keiba','中央競馬'],['chihou','地方競馬']]);assert.deepEqual(B.map(x=>x[0]),KINDS);assert.deepEqual(KINDS.filter(isUma),['keiba','chihou']);assert.equal(KYOGI.chihou.file,'keirin-v5_chihou.json');
  const home=fsx.mkdtempSync(px.join(osx.tmpdir(),'keirin-ui-')),W=chihouWorld({seed:3,pool:240,to:'2026-12-31'}),Z=chihouSite(W,{at:'2026-12-28T15:06:00Z'}),A=createChihou({home,now:Z.now,fetchImpl:Z.f,settings:()=>({leadLast:5})}),zero={n:0,hit:0,stake:0,back:0,left:0,miss:{}},base={server:{mode:'ターマックス'},backup:{files:[]},auto:true,fune:true,keiba:true,chihou:true,rules:[],matome:{day:'2026-12-28',keirin:zero,auto:zero,chihou:{n:3,hit:1,stake:700,back:2400,left:0,miss:{}},off:0}},go=async(min,s=20)=>{for(let i=0;i<min*60/s;i++){await A.tick();Z.step(s)}},see=async f=>{const S={...A.summary(),...base},a=await open({mode:'server',summary:S,chihou:S});try{await f(a,S)}finally{a.close()}};
  await see(a=>{const t=a.go('yoso');assert.match(t,/地方競馬の出馬表と結果を、このスマホが自動で取ります/);assert.match(t,/馬券を買えるのは20歳からです/);assert.equal(a.scr.ids.title.textContent,'地方競馬予想')});A.set(true);await go(6);
  await see(a=>{const t=a.go('yoso').replace(/\u200b/g,'');assert.match(t,/今日の出馬表を読んでいます\d+／\d+レース/);assert.match(t,/1分に1ページずつ/);assert.doesNotMatch(t,/終わりました|ありません次は/);clean(t)});
  await go(60*14);await see((a,S)=>{const t=a.go('yoso');assert.match(a.main.textContent,/(大井|園田|帯広) ?\d+R/);assert.doesNotMatch(t,/舟券|車券|展示|試走|艇|JRA/);const T=allTabs(a);for(const [k,x] of Object.entries(T)){clean(x.text);assert.doesNotMatch(x.text,/舟券|車券|展示タイム|試走|JRA公式/,k)}assert.match(T.kekka.text,/(大井|園田|帯広) ?1?\dR/);assert.match(T.seiseki.text,/地方競馬3レースで1回当たり/);assert.match(T.gakushu.text,/ためた過去の走り.*頭の、過去[\d,]+走を覚えました/);assert.match(T.gakushu.text,/ばんえい/);assert.match(T.hozon.text,/地方競馬の自動取得出馬表・馬体重・結果を 楽天競馬 から取ります/);assert.match(T.hozon.text,/keirin-v5_chihou\.json.*12時間に1回まで/);void S});
  const scr=screen(),keep=globalThis.document;globalThis.document=scr.document;const Nk=globalThis.Node;globalThis.Node=scr.Node;try{const {detail}=await import('../app/race.mjs'),S=A.summary();for(const v of S.races.slice(0,6)){const t=detail(v,{...S,...base},Date.parse(Z.now()),{open:true}).textContent;assert.match(t,/番馬・騎手・前走からの着順馬体重/);assert.match(t,/\d+着・\d+着/);assert.match(t,/\d+頭.*ダート[\d,]+m/);assert.match(t,/予想の根拠選んだ組の馬が、ほかの馬より良い所です/);assert.doesNotMatch(t,/人気\d|倍/);clean(t)}}finally{globalThis.document=keep;globalThis.Node=Nk}
});
// 6.51.0：競輪もオートも、はじめての人には、することを1つだけ見せる。記録があれば出さない。自己点検で外れたら知らせる
test('画面：はじめての人には「自動取得を入れる」だけを大きく見せ、貼る欄はたたむ。空の一覧は見せない',async()=>{
  const {System,emptyState}=await import('../core/system.mjs'),T='2026-12-28T03:00:00Z',Z=new System(emptyState(T),{now:()=>T}).screen(),fetch={cfg:{enabled:false,notify:true,kiroku:true,leadFirst:20,leadLast:5},places:[],count:{n:0},errors:[],trouble:[],done:[],undone:[],events:[],today:{races:0,predicted:0,results:0}},base={...Z,fetch,server:{mode:'ターマックス'},backup:{files:[]},auto:true};
  const a=await open({mode:'server',summary:base,read:false});try{const t=a.go('yoso');assert.match(t,/はじめに.*下のボタンを1回押す/);assert.ok(a.find('自動取得を入れる'));assert.equal([...a.main.walk()].filter(x=>x.tagName==='BUTTON'&&x.textContent==='自動取得を入れる').length,1);assert.doesNotMatch(t,/貼ってください|次の予想/);assert.match(t,/20歳から/);assert.doesNotMatch(a.go('gakushu'),/長い目の見直し/)}finally{a.close()}
  // オートの「今日のおすすめ（下見）」（6.52.0）：締切の順。過ぎたレースは出さない。はじめの学びから始めた人には、そのことを書く
  {const c=await open({mode:'server',summary:{...base,tane:{id:'x',races:711}},read:false});try{assert.match(c.go('yoso'),/作り手が711レースで学んだ数値から始めます/);assert.match(c.go('gakushu'),/作り手が711レースで学んだ数値から始めました（選手の名前や収支は入っていません）/)}finally{c.close()}}
  {const O=[{id:'a',venue:'川口',round:8,close:'2099-12-28T05:31:00Z',at:'2099-12-28T05:16:00Z',t:['2-7-8','5-7-8']},{id:'b',venue:'飯塚',round:1,close:'2020-01-01T00:00:00Z',at:'2020-01-01T00:00:00Z',t:['1-2-3']}],c=await open({mode:'server',summary:{...base,sport:'auto',osusume:O,fetch:{...fetch,cfg:{...fetch.cfg,enabled:true}}}});try{const t=c.go('yoso');assert.match(t,/今日のおすすめ1レース.*川口 8R下見278578.*に予想.*試走タイムが出る前の見立て/);assert.doesNotMatch(t,/飯塚 1R/)}finally{c.close()}}
  // 自己点検の外れは、予想の画面の上と、学習の画面に出る
  const list=[{id:'are',name:'荒れと出す割合',rule:'x',ok:false,now:'直近100レースで14％'},{id:'todoku',name:'材料が予想に届いているか',rule:'x',ok:true,now:'6種類とも、届いている'},{id:'atari',name:'買った組の当たり',rule:'x',ok:null,now:'まだ'}],b=await open({mode:'server',summary:{...base,fetch:{...fetch,cfg:{...fetch.cfg,enabled:true}},tenken:{at:T,list,log:[{at:T,id:'are',name:'荒れと出す割合',now:'直近100レースで14％',text:'比べる相手を変えた'}]}}});
  try{const t=b.go('yoso');assert.match(t,/自己点検で、決まりから外れた所を見つけました（荒れと出す割合）/);assert.doesNotMatch(t,/下のボタンを1回押す/);const g=b.go('gakushu');assert.match(g,/1つ、決まりから外れています/);assert.match(g,/荒れと出す割合外れ　直近100レースで14％/);assert.match(g,/点検の中身3つ/);assert.match(g,/自分で見つけて直したこと1件/)}finally{b.close()}
});
test('画面：はじめて開いた時は使い方が開いていて、「読みました」で閉じる',async()=>{
  const a=await open({read:false});
  try{a.go('yoso');const b=a.find('読みました');assert.ok(b);b.click();assert.equal(a.store.get('keirin-guide'),'1');assert.equal(a.find('読みました'),undefined)}
  finally{a.close()}
});
test('画面：色と書体は決まったものだけを使い、部品のファイルがそろっている',()=>{
  const dir=new URL('../app/',import.meta.url),css=fs.readFileSync(new URL('app.css',dir),'utf8'),html=fs.readFileSync(new URL('index.html',dir),'utf8');
  for(const m of css.matchAll(/url\(([^)]+)\)/g))assert.ok(fs.existsSync(new URL(m[1],dir)),m[1]);
  for(const m of html.matchAll(/(?:href|src)="([^"#]+)"/g))assert.ok(fs.existsSync(new URL(m[1],dir)),m[1]);
  assert.ok(fs.existsSync(new URL('fonts/OFL.txt',dir)),'書体の使用許諾を添える');
  assert.doesNotMatch(html,/style=|<script>|onclick=/,'画面に直に書いた見た目や命令は、安全の決まりで動かない');
  const names=[...new Set([...css.matchAll(/var\((--[\w-]+)/g)].map(m=>m[1]))],defined=new Set([...css.matchAll(/(--[\w-]+):/g)].map(m=>m[1]));
  assert.deepEqual(names.filter(n=>!defined.has(n)),[],'決めていない色の名前を使っていない');
});
// 6.39.0：記録だけのときは、買う言葉を出さない
test('画面：「記録だけ」のときは、いま買えますと出さない。切ると出る。設定で切り替えられる',async()=>{
  const scr=screen(),keep=globalThis.document;globalThis.document=scr.document;
  try{const {phase}=await import('../app/race.mjs'),now=Date.parse('2026-12-14T03:00:00Z'),v={id:'x',close:'2026-12-14T03:02:30Z',before:3,fetched:true},S=(kiroku,done)=>({fetch:{cfg:{enabled:true,leadLast:3,kiroku},done}});
    assert.equal(phase(v,S(true,['x']),now).title,'決まりました');assert.doesNotMatch(JSON.stringify(phase(v,S(true,['x']),now)),/いま買えます/);assert.equal(phase(v,S(false,['x']),now).title,'いま買えます');assert.equal(phase(v,S(true,[]),now).title,'まだ決まっていません');assert.equal(phase(v,S(false,[]),now).title,'まだ買わない')}
  finally{globalThis.document=keep}
  const sys=new System(emptyState('2026-12-14T00:00:00Z'),{now:()=>'2026-12-14T00:00:00Z'}),sum=(kiroku,over)=>{const s=structuredClone(sys.summary());s.gaiin.top={races:200,buys:60,now:over?108:85.2,best:120,over};return {...s,server:{mode:'ターマックス',loopMs:20000,stops:[]},backup:{driveReady:true,folder:'試験',shared:true,files:[]},update:{},
    fetch:{cfg:{enabled:true,notify:true,kiroku,leadFirst:60,leadLast:3,gapMs:3000,dailyMax:1500},site:'試験',today:{races:0,withClose:0,predicted:0,results:0},next:null,nextFirst:null,fill:{left:0,failed:0},count:{n:0},errors:[],trouble:[],events:[]}}};
  const a=await open({mode:'server',summary:sum(true,false)});
  try{assert.match(a.go('hozon'),/記録だけにする（買わない）100円あたりの見込みが、100円を超えるまでのおすすめです（いま約85円）/);assert.doesNotMatch(a.go('yoso'),/100円を超えました/);a.go('hozon');
    const sent=[];globalThis.fetch=async(u,o)=>{sent.push(JSON.parse(o.body));const s=sum(false,false);return {ok:true,json:async()=>({fetch:s.fetch,summary:s})}};await a.find('記録だけにする').onclick();assert.deepEqual(sent,[{kiroku:false}])}
  finally{a.close()}
  const b=await open({mode:'server',summary:sum(true,true)});try{assert.match(b.go('yoso'),/100円あたりの戻りが、運を除いても100円を超えました。/)}finally{b.close()}
});

// 6.45.0：オートも、競輪と同じ部品で描く。画面の中身は、本体（auto/hontai.mjs）が競輪と同じ形で渡す
test('画面：オートも、競輪と同じ5つのタブと8つの進め方で描ける。競輪だけの言葉は出さない。競輪にも戻せる',async()=>{
  const {createAuto}=await import('../auto/index.mjs'),os=await import('node:os'),path=await import('node:path'),{rng}=await import('../core/explore.mjs'),home=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-gamen-'));
  // 作りもののレース：試走の速い順に来やすい。終わったレース40、あと4分・30分のレース2つ
  const r=rng(77),T0=Date.now();let clock=T0;const A=createAuto({home,now:()=>new Date(clock).toISOString(),settings:()=>({kiroku:false,notify:true})}),jst=ms=>new Date(ms+9*3600e3).toISOString().slice(0,10),ids=[];
  const card=(i,close)=>{const riders=[1,2,3,4,5,6,7,8].map(n=>({n,code:String(1000+n),name:'試験'+n,hande:10*Math.floor((n-1)/2),trial:+(3.3+.06*r()).toFixed(2),rank:'A-'+n*20,top3:20+5*n,runs:[]})),id=jst(close)+'|飯塚|'+i;return {id,place:'飯塚',no:i,date:jst(close),close:new Date(close).toISOString(),distance:3100,track:'良',riders}};
  for(let i=1;i<=42;i++){const close=i<=40?T0-(42-i)*9*6e4-3600e3:T0+(i===41?4:30)*6e4+20e3,d=card(i,close);clock=i<=40?close-5*6e4:T0;await A.rec.card(d);ids.push(d.id);
    if(i<=40){clock=close+10*6e4;const f=[...d.riders].map(q=>({n:q.n,v:q.trial+.03*r()})).sort((a,b)=>a.v-b.v).map((q,j)=>({rank:j+1,n:q.n,time:+(q.v+.09).toFixed(3)}));await A.rec.result(d.id,{state:'確定',finish:f,k:f.slice(0,3).map(q=>q.n).sort((a,b)=>a-b).join('-'),pay:[620,980,1540,4200][Math.floor(4*r())]})}}
  clock=T0;A.sys.exploreOnce();const V=A.summary(),full=v=>ids.slice(40).includes(v.id)?Object.assign(A.sys.view(A.sys.races.get(v.id)),{type:'荒れ',outOfScope:false,stake:200,tickets:[{k:'1-2-8',q:.05,pc:.05,odds:14,kind:'穴'},{k:'3-4-5',q:.04,pc:.04,odds:17,kind:'穴'}],pAny:.09}):v;V.pending=V.pending.map(full);V.races=V.races.map(full);
  Object.assign(V.fetch,{done:[ids[40]],places:[{name:'飯塚'}],known:true});const C={auto:true,server:{mode:'ターマックス',loopMs:20000,stops:[]},backup:{files:[],drive:{at:V.now},driveReady:true,shared:true},rules:[...V.kimari.map(x=>({...x,of:'オート'})),{of:'競輪',name:'競輪だけの決まり',n:20,bad:[]}],matome:{day:jst(T0-864e5),keirin:{n:0,hit:0},auto:{n:4,hit:1,stake:800,back:900}}},sum={...new System(emptyState()).screen(),...C,fetch:{cfg:{enabled:false},errors:[],trouble:[],events:[]}};delete V.store;
  const a=await open({mode:'server',summary:sum,auto:{...V,...C}});
  try{assert.equal(a.scr.ids.tabs.hidden,false,'下のタブを隠さない');const T=allTabs(a);for(const t of TABS){clean(T[t].text);assert.ok(T[t].text.length>40,t);a.go(t);assert.deepEqual(a.scr.ids.tabs.children.filter(b=>b.className.includes('on')).map(b=>b.dataset.tab),[t]);assert.doesNotMatch(T[t].text,/チャリロト|KEIRIN\.JP|ライン|並び|競輪だけの決まり|手で貼/,t+'に、競輪だけの言葉')}
    assert.match(T.yoso.text,/次に買うレース.*あと\d:\d\d.*締切.*いま買えます/);assert.match(T.yoso.text,/今日のおすすめ1レース/);assert.match(T.yoso.text,/ハンデ試走.*試験1.*最速/);assert.match(T.yoso.text,/オートは売上の30％/);
    assert.match(T.kekka.text,/これまでの結果/);assert.match(T.seiseki.text,/これまでの収支/);assert.match(T.gakushu.text,/学んだレース40/);for(const [t] of Object.values(WAYS))assert.ok(T.gakushu.text.includes(t),t);assert.match(T.gakushu.text,/昨日は、4レースで1回当たりでした/);assert.match(T.gakushu.text,/時間の模型/);
    assert.match(T.hozon.text,/オートの自動取得/);assert.match(T.hozon.text,/記録だけにする（買わない）.*どの競技も共通です/);assert.match(T.hozon.text,/買い目を決める時刻/);assert.match(T.hozon.text,/keirin-v5_auto\.json/);
    // 競輪に切り替える
    a.scr.ids.kind.onclick({target:{closest:()=>({dataset:{kind:'keirin'}})}});await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));assert.equal(a.store.get('keirin-kind'),'keirin');a.go('hozon');assert.doesNotMatch(a.main.textContent,/オートの自動取得/);
  }finally{a.close();fs.rmSync(home,{recursive:true,force:true})}
});
