// 地方競馬の下見（6.67.0）：1分に1ページ、1回きり、断られたら行かない。見本は、中央競馬の控えに入る所へ置く
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createShitami,basho,HOST,GAP,MAX} from '../keiba/shitami.mjs';
const ROBOTS='User-agent: bingbot\nCrawl-Delay: 60\n\nUser-agent: *\nCrawl-Delay: 60\n\nUser-agent: *\nDisallow: /app/\nDisallow: /pcs/prediction/detail/RACEID/\n';
const ID={'20261230':['202612300304190600','202612301106100400','202612302015140500'],'20261229':['202612290304190500','202612292015140400']};
function site({robots=ROBOTS,ban=null,nai=()=>false}={}){
  const seen=[],o={at:'2026-12-29T20:00:00Z',on:true,off:0},res=(url,status,text)=>({ok:status<400,status,url,arrayBuffer:async()=>new TextEncoder().encode(text)});
  const f=async url=>{seen.push({url,at:Date.parse(o.at)});if(o.off-->0)throw TypeError('fetch failed');const p=new URL(url).pathname;if(p==='/robots.txt')return res(url,robots==null?404:200,robots||'');if(ban)return res(url,ban,'');if(nai(p))return res(url,404,'');
    const d=/RACEID\/(\d{8})0{10}$/.exec(p)?.[1];return res(url,200,'<html><script>1</script><body>'+(d?(ID[d]||[]).concat(['202612310000000000']).map(x=>'<a href="https://'+HOST+'/race_card/list/RACEID/'+x+'">場</a>').join(''):'<table><tr><td>表</td></tr></table><a href="/horse_detail/detail/HORSEID/1234567890">馬</a>')+'</body></html>')};
  return {f,seen,o};
}
const make=(t,x)=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-shitami-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const S=site(x),A=()=>createShitami({dir,on:()=>S.o.on,now:()=>S.o.at,fetchImpl:S.f});return {dir,S,A,async go(T,n,sec=20){for(let i=0;i<n;i++){await T.tick();S.o.at=new Date(Date.parse(S.o.at)+sec*1e3).toISOString()}},have:()=>{try{return fs.readdirSync(path.join(dir,'mihon')).sort()}catch{return []}}}};
test('地方競馬の下見：1分に1ページずつ、決まった12ページだけ。行き先は1つ。取り終わったら、見本をまとめて置き、もう行かない',async t=>{
  const x=make(t),T=x.A();x.S.o.on=false;await x.go(T,9);assert.equal(x.S.seen.length,0,'中央競馬の自動取得を入れていない人は、何もしない');x.S.o.on=true;await x.go(T,12);assert.equal(x.have().length,0,'途中では、控えに入れない');await x.go(x.A(),3*20);
  const L=x.S.seen,p=L.map(q=>new URL(q.url).pathname);assert.equal(L.length,12);assert.ok(L.every(q=>q.url.startsWith('https://'+HOST+'/')));assert.ok(L.slice(1).every((q,i)=>q.at-L[i].at>=60e3),'1分以上あける（robots.txt の決まり）');assert.ok(GAP>=60e3&&MAX<=16);
  assert.deepEqual(p,['/robots.txt','/race_card/list/RACEID/202612300000000000','/race_card/list/RACEID/202612302015140500','/race_card/list/RACEID/202612302015140508','/race_card/list/RACEID/202612300304190608','/race_card/list/RACEID/202612290000000000','/race_performance/list/RACEID/202612292015140408','/race_performance/list/RACEID/202612290304190508','/race_dividend/list/RACEID/202612292015140400','/race_card/list/RACEID/202612292015140408','/race_performance/list/RACEID/202612292015140400','/horse_detail/detail/HORSEID/1234567890']);
  assert.equal(x.have().length,12);assert.ok(x.have().every(f=>/^(ng|ok)-[a-zA-Z]+\.json$/.test(f)),'中央競馬の控えに入る名前');const s=JSON.parse(fs.readFileSync(path.join(x.dir,'mihon','ok-tCard.json'),'utf8'));assert.match(s.text,/表/);assert.doesNotMatch(s.text,/script/);assert.ok(!fs.existsSync(path.join(x.dir,'shitami')));
  await x.go(x.A(),30);assert.equal(x.S.seen.length,12,'1回きり');
});
test('地方競馬の下見：断られたら、すぐやめる。無いページは飛ばす。つながらないときは10分あけて、4回であきらめる。ばんえいの無い日も動く',async t=>{
  const a=make(t,{robots:'User-agent: *\nDisallow: /race_card/\n'});await a.go(a.A(),60);assert.deepEqual(a.S.seen.map(q=>new URL(q.url).pathname),['/robots.txt']);
  const b=make(t,{ban:403});await b.go(b.A(),60);assert.equal(b.S.seen.length,2);assert.deepEqual(b.have(),['ok-tRobots.json']);
  const c=make(t,{nai:p=>/performance.*00$/.test(p),robots:null});await c.go(c.A(),90);assert.ok(c.have().includes('ng-tZenkekka.json')&&c.have().includes('ok-tUma.json'));
  const d=make(t);d.S.o.off=99;await d.go(d.A(),200);assert.equal(d.S.seen.length,4);assert.ok(d.S.seen[1].at-d.S.seen[0].at>=600e3);
  const e=make(t);e.S.o.at='2026-12-20T20:00:00Z';await e.go(e.A(),60);assert.deepEqual(e.S.seen.map(q=>new URL(q.url).pathname),['/robots.txt','/race_card/list/RACEID/202612210000000000','/race_card/list/RACEID/202612200000000000'],'開催が見つからなければ、一覧だけで終わる');
  assert.deepEqual(basho('RACEID/202612302015140500 RACEID/202612302015140501 RACEID/202612300000000000 RACEID/202612310304190600','2026-12-30'),['2026123020151405']);
});
