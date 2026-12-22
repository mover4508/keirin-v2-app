// 図（6.22.0）：向き・長さ・目安の線・言葉が、渡した数字のとおりか。見た目そのものは確かめない
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {screen} from './dom.mjs';
const scr=screen();globalThis.document=scr.document;globalThis.Node=scr.Node;
const {zu,legend,lap,bars,columns,sides,katachi,range,share,dots,strip,flow,chips,touching,ticks}=await import('../app/charts.mjs');
const all=(n,cls)=>[...n.walk()].filter(x=>x.classList.contains(cls)||String(x.attrs.class||'').split(' ').includes(cls)),one=(n,cls)=>{const a=all(n,cls);assert.equal(a.length,1,cls+' は1つ（'+a.length+'）');return a[0]},w=x=>parseFloat(x);

test('バンク：1周で100円。戻った分だけ塗り、100円に届いたら緑で1周',()=>{
  const a=lap({value:48.2,top:'100円あたり',sub:'戻っています',flag:'1周で100円（元どおり）'}),run=one(a,'run');
  assert.equal(run.attrs['stroke-dasharray'],'48.20 200');assert.equal(run.attrs.pathLength,'100');assert.ok(!all(a,'up').length);assert.match(a.textContent,/1周で100円（元どおり）100円あたり48円戻っています/);
  // 48％は、決勝線から左回りに半周弱：バックの直線（上）の、まん中より少し先
  const d=one(a,'head-dot');assert.equal(+d.attrs.cy,91-69);assert.ok(+d.attrs.cx>92&&+d.attrs.cx<180,d.attrs.cx);
  const b=lap({value:130,top:'x'});assert.equal(all(b,'up').length,1);assert.equal(one(b,'run').attrs['stroke-dasharray'],'100.00 200');assert.equal(all(b,'head-dot').length,0);assert.match(b.textContent,/130円/);
  assert.equal(all(lap({value:0}),'run').length,0,'0円なら塗らない');assert.match(lap({value:NaN}).textContent,/0円/);
});
test('横の棒：長さは値どおり。黄色い線は100円の所。白い札は見込みの所に、数字つき。値が無ければ「まだ」',()=>{
  const a=bars([{name:'穴',sub:'いま買っている組',now:true,value:40,pin:73.3},{name:'中穴',now:false,value:99,pin:80},{name:'大穴',value:NaN}],{goal:100}),f=all(a,'b-fill');
  assert.deepEqual(f.map(x=>x.style.width),['40.00%','99.00%']);assert.ok(f[0].classList.contains('s1')&&f[1].classList.contains('s0'),'今のやり方は青、比べる相手は灰色');
  assert.deepEqual(all(a,'b-goal').map(x=>x.style.left),['100.00%','100.00%','100.00%']);assert.deepEqual(all(a,'b-pin').map(x=>[x.style.left,x.textContent]),[['73.30%','73'],['80.00%','80']]);
  assert.match(a.textContent,/穴いま買っている組40円/);assert.match(a.textContent,/大穴まだ/);
  // 100円を超えたら、右端を広げて、線は100円の所に残す
  const b=bars([{name:'x',value:130}],{goal:100});assert.ok(Math.abs(w(one(b,'b-goal').style.left)-100/1.352)<.01);assert.ok(w(one(b,'b-fill').style.width)<100);
  assert.match(bars([{name:'x',value:22.05}],{format:v=>'±'+Math.round(v)+'％'}).textContent,/±22％/);
});
test('縦の棒：100円に届いた日だけ緑。押すと、その日の中身が出る',()=>{
  const a=columns([{label:'12/19',value:28.6,detail:'2回当たり'},{label:'20',value:115.7,detail:'7回当たり'}],{goal:100,good:100,tip:'押すと出ます'}),b=all(a,'c-bar'),h=x=>+/\* ([\d.]+)\)/.exec(x)[1];
  assert.ok(b[0].classList.contains('s1')&&b[1].classList.contains('up'));assert.ok(h(b[0].style.height)<h(one(a,'c-goal').style.bottom)&&h(b[1].style.height)>h(one(a,'c-goal').style.bottom));
  assert.equal(one(a,'tip').textContent,'押すと出ます');const c=all(a,'col');c[1].click();assert.equal(one(a,'tip').textContent,'7回当たり');assert.ok(c[1].classList.contains('pick')&&!c[0].classList.contains('pick'));c[0].click();assert.ok(c[0].classList.contains('pick')&&!c[1].classList.contains('pick'));
  assert.equal(all(columns([{label:'1',value:5}]),'tip').length,0);
});
test('左右の棒：プラスは右へ、マイナスは左へ。名前は反対の側。同じ向きには伸ばさない',()=>{
  const a=sides([{name:'得',value:3672},{name:'損',value:-6031}]),r=all(a,'side').filter(x=>!x.classList.contains('head'));
  assert.ok(r[0].classList.contains('up')&&r[1].classList.contains('down'));assert.deepEqual(r[0].children.map(x=>x.className),['s-name','s-bar']);assert.deepEqual(r[1].children.map(x=>x.className),['s-bar','s-name']);
  assert.match(a.textContent,/← 減った増えた →得\+3,672円−6,031円損/);const g=x=>+/\* ([\d.]+)\)/.exec(x.style.width)[1],f=all(a,'s-fill').map(g);assert.equal(f[1],1);assert.ok(Math.abs(f[0]-3672/6031)<1e-3);
  assert.equal(all(katachi('●●○ ●'),'k-line').length,2);assert.equal(all(katachi('●●○ ●'),'on').length,3);
});
test('幅：悪い・ふつう・良いの順に並び、0円をはさんで赤と緑に分かれる。ずっと赤字・ずっと黒字でも描ける',()=>{
  const a=range({lo:-4200,mid:-1420,hi:2477}),z=w(one(a,'r-zero').style.left),d=all(a,'r-band').find(x=>x.classList.contains('down')),u=all(a,'r-band').find(x=>x.classList.contains('up'));
  assert.ok(Math.abs(w(d.style.left)+w(d.style.width)-z)<.02);assert.ok(Math.abs(w(u.style.left)-z)<.02);assert.ok(w(one(a,'r-mid').style.left)<z);assert.match(a.textContent,/悪いと−4,200円ふつう−1,420円良いと\+2,477円/);
  assert.equal(all(range({lo:-900,mid:-500,hi:-100}),'r-band').length,1);assert.equal(all(range({lo:100,mid:500,hi:900}),'r-band').length,1);
});
test('割合の帯・点・並び：合計で割り、見立てどおりの所だけ青',()=>{
  const a=share([{name:'堅め',value:18,on:false},{name:'標準',value:43},{name:'荒れ',value:40,on:true},{name:'無し',value:0}]);assert.equal(all(a,'on').length,1);assert.match(one(a,'on').textContent,/40％荒れ/);assert.equal(a.children.length,3);assert.match(a.attrs['aria-label'],/堅め 18％、標準 43％、荒れ 40％/);
  const d=dots(.218),f=d.children.map(x=>x.children[0].style.width);assert.deepEqual(f.slice(0,4),['100.00%','100.00%','18.00%','0.00%']);assert.equal(d.children.length,10);assert.equal(d.attrs['aria-label'],'10回に2.2回');
  const s=strip([false,true,false]);assert.deepEqual(s.children.map(x=>x.className),['','on','']);assert.equal(s.attrs['aria-label'],'3レースのうち1回当たり');
});
test('線：1本なら0円の線の上下を塗り分け、なぞるとその時点が出る。何本かなら塗らない',()=>{
  const V=[0,-300,200,-20980],a=flow([{name:'収支',cls:'s1',values:V}],{marks:[{at:0,text:'12/14'},{at:3,text:'今日'}],tell:i=>['小'+i,'太'+V[i],'補足']});
  assert.equal(all(a,'area').length,2);assert.match(a.textContent,/−2万円/);assert.match(a.textContent,/−1万円/);assert.match(a.textContent,/0円/);assert.match(a.textContent,/12\/14/);
  const root=[...a.walk()].find(x=>x.tagName==='SVG'),b=one(a,'bubble');assert.equal(b.hidden,true);root.handlers.pointermove[0]({clientX:9999});assert.equal(b.hidden,false);assert.equal(b.textContent,'小3太-20980補足');assert.equal(b.style.left,'80.00%','端でも、札が画面からはみ出さない');
  root.handlers.pointermove[0]({clientX:0});assert.equal(b.textContent,'小0太0補足');assert.equal(touching(),true,'なぞっている間は、画面を描き直さない');root.handlers.pointerleave[0]();assert.equal(b.hidden,true);assert.equal(touching(),false);
  const m=flow([{name:'あ',cls:'s1',start:1,values:[1,2]},{name:'い',cls:'s2',values:[1,2,3]}]);assert.equal(all(m,'area').length,0);assert.equal(all(m,'line').length,2);assert.equal(all(m,'tip').length,0);
  // 目盛りは、0円を含めて3本以上。幅が小さくても「0円」1本だけにならない
  assert.deepEqual(ticks(-790,860),[-500,0,500]);assert.deepEqual(ticks(-21180,0),[-20000,-10000,0]);assert.deepEqual(ticks(0,6120),[0,2000,4000,6000]);for(const [a,b] of [[-300,200],[-52000,3000],[-9900,0],[0,130]]){const t=ticks(a,b);assert.ok(t.length>=3&&t.length<=7&&t.includes(0)&&t[0]>=a&&t.at(-1)<=b,a+'〜'+b+'：'+t)}
  // 横の位置を自分で決めた線（暦）：1日目に2レース・2日目は無し・3日目に1レースなら、線も目盛りもその位置に来る
  const xs=[0,1/6,1/3,1],q=flow([{name:'収支',cls:'s1',values:[0,-100,-200,-300]}],{xs,marks:[{x:1/6,text:'12/20'},{x:.5,text:'21'},{x:5/6,text:'今日'}],tell:i=>['小'+i,'太','補']}),X=s=>[...one(q,'line').attrs.d.matchAll(/([\d.]+) [\d.]+/g)].map(m=>+m[1]),L=X(),l=L[0],W=L[3]-l;
  L.forEach((v,i)=>assert.ok(Math.abs(v-l-W*xs[i])<.2,'横の位置 '+i));const M=all(q,'axis').filter(t=>/^(12\/20|21|今日)$/.test(t.textContent)).map(t=>[(+t.attrs.x-l)/W,t.attrs['text-anchor']]);assert.deepEqual(M.map(m=>[Math.round(m[0]*600),m[1]]),[[100,'middle'],[300,'middle'],[500,'middle']]);
  const g=[...q.walk()].find(x=>x.tagName==='SVG'),r=g.getBoundingClientRect(),at=p=>{g.handlers.pointermove[0]({clientX:r.left+(l+W*p)/340*r.width});return one(q,'bubble').textContent};
  assert.match(at(.02),/^小0/);assert.match(at(.3),/^小2/);assert.match(at(.6),/^小2/,'レースの無い日は、近い方');assert.match(at(.9),/^小3/);g.handlers.pointerleave[0]();
  let picked=null;const c=chips([['all','全部'],['7','7日']],'7',k=>{picked=k});assert.equal(one(c,'on').textContent,'7日');c.children[0].click();assert.equal(picked,'all');
});
test('図の入れ物：結論→読み方→図→印の順。使っている印は、見た目の指定にある',()=>{
  const f=zu('結論',[strip([true])],{how:'読み方',keys:[['s1','実際'],['pin','見込み'],['goal','100円']]});assert.deepEqual(f.children.map(x=>x.tagName+'.'+x.className),['FIGCAPTION.','DIV.strip','DIV.legend']);assert.equal(f.textContent,'結論読み方実際見込み100円');
  const css=fs.readFileSync(new URL('../app/app.css',import.meta.url),'utf8'),src=['charts','seiseki','gakushu'].map(n=>fs.readFileSync(new URL('../app/'+n+'.mjs',import.meta.url),'utf8')).join('\n');
  for(const k of new Set([...src.matchAll(/\[\['(\w+)','|,\['(\w+)','[^']*'\]/g)].map(m=>m[1]||m[2]).filter(k=>/^(s\d|up|down|pin|goal|hit|miss)$/.test(k))))if(k!=='s1')assert.ok(css.includes('.key.'+k+'::before'),k);
  assert.equal(legend([['up','増えた']]).children[0].className,'key up');
});
test('予想の点数（6.22.0）：でたらめ＝0点、オッズどおり＝100点。100レースごとにも出す',async()=>{
  const {pointsOf}=await import('../core/system.mjs'),L=(n,m)=>Array.from({length:n},(_,i)=>({u:3.5,k:2.5+(i%2?.1:-.1),m}));
  assert.equal(Math.round(pointsOf(L(100,3.5)).all),0);assert.equal(Math.round(pointsOf(L(100,2.5)).all),100);assert.equal(Math.round(pointsOf(L(100,2.7)).all),80);assert.ok(pointsOf(L(100,2.3)).all>100,'オッズより良ければ100点を超える');
  const P=pointsOf([...L(100,2.9),...L(100,2.6),...L(60,2.6),...[]]);assert.deepEqual(P.by.map(x=>[x.from,x.to,Math.round(x.v)]),[[1,100,60],[101,200,90],[201,260,90]]);assert.equal(P.n,260);assert.ok(P.sd>0);
  assert.equal(pointsOf(L(130,2.7)).by.length,1,'半端は50レースから');assert.equal(pointsOf(L(29,2.7)),null);assert.equal(pointsOf([]),null);
});
