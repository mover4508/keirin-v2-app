// 試験用のサイト（6.20.0）：1日ぶんの開催一覧・出走表（並び・3連複・3連単のオッズ入り）・結果のページを、時刻に合わせて返す。
// 作りはスマホ向けのページと同じ。選手名・成績・オッズ・結果は、すべて作りもの。3人の組の本当の来やすさから、オッズと結果を作る
import {rng} from '../core/explore.mjs';
import {venues as V} from '../core/venues.mjs';
import {combos,tanProb,tanSection,trioSection} from './odds.mjs';
import {haraiTsukuru,only} from './harai-tsukuru.mjs';
const SEI='山川田中村木石原松森池井上野沢橋',MEI='一二三四五六七八九太郎次助介平',PREFS=['福　岡','東　京','千　葉','岡　山','静　岡','熊　本','北海道','神奈川','鹿児島'],pad=n=>String(n).padStart(2,'0'),day2=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
export function makeSite({day,places=['熊本','宇都宮'],rounds=6,first=10*60+40,every=24,seed=1,now,nine=.15,girls=.1,lateLine=.2,gone=.05,shiki=false}){ // shiki：全部の方式の払戻も出す（7.0.0）
  const R=rng(seed),norm=()=>Math.sqrt(-2*Math.log(1-R()))*Math.cos(2*Math.PI*R()),pick=a=>a[Math.floor(R()*a.length)],races=new Map(),hits=[];
  places.forEach((venue,p)=>{const code=V.find(v=>v.name===venue).code,dayNo=1+Math.floor(R()*3),start=day2(day,1-dayNo);
    for(let k=1;k<=rounds;k++){
      const n=R()<nine?9:7,girl=n===7&&R()<girls,cars=Array.from({length:n},(_,i)=>i+1),close=first+p*7+(k-1)*every,cls=girl?'L1':pick(['S1','S2','A1','A2']);
      const riders=cars.map(c=>{const z=norm(),starts=18+Math.floor(R()*14),c1=Math.min(starts,Math.max(0,Math.round(starts*(.15+.08*z)))),c2=Math.min(starts-c1,Math.round(starts*(.15+.04*z))),c3=Math.min(starts-c1-c2,Math.round(starts*.14)),win=c1+c2,h=Math.round(win*R()),style=girl?'両':['逃','追','両'][Math.floor(R()*3)];
        return {n:c,z,name:Array.from({length:2},()=>pick([...SEI])).join('')+' '+Array.from({length:2},()=>pick([...MEI])).join(''),home:pick(PREFS)+'/'+(20+Math.floor(R()*28))+'/'+(80+Math.floor(R()*45))+'/'+cls,score:(cls[0]==='S'?100:cls==='L1'?50:88)+3*z,style,gear:'3.92',starts,c:[c1,c2,c3,starts-c1-c2-c3],kim:style==='逃'?[h,win-h,0,0]:[0,0,h,win-h],S:Math.floor(R()*9),B:style==='逃'?Math.floor(R()*12):0,past:Array.from({length:3},()=>1+Math.floor(R()*n))}});
      // 並び：2〜3人のラインに分ける（ガールズは全員が単騎）
      const mix=[...cars].sort(()=>R()-.5),groups=[];while(mix.length)groups.push(mix.splice(0,girl?1:Math.min(mix.length,2+Math.floor(R()*2))));
      const pos=new Map(groups.flatMap(g=>g.map((c,i)=>[c,g.length>1&&i<2?.25:0]))),s={},out=!girl&&R()<gone?pick(cars):null,run=cars.filter(c=>c!==out);
      for(const r of riders)if(r.n!==out)s[r.n]=Math.exp(.6*r.z+pos.get(r.n)+.35*norm());
      const top=[...run].sort((a,b)=>s[b]-s[a]),marks=Object.fromEntries(top.slice(0,4).map((c,i)=>[c,'◎○▲△'[i]]));
      const ks=combos(run),P=ks.map(([a,b,c])=>[[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]].reduce((t,o)=>t+tanProb(s,...o),0)),early=P.map(p=>p*Math.exp(.3*norm())),E=early.reduce((a,b)=>a+b,0),wob=Object.fromEntries(run.map(c=>[c,norm()]));
      // 着順：強さの順位ロジットで、本当の来やすさのとおりに決める
      const left=[...run],finish=[];while(left.length){let x=R()*left.reduce((a,c)=>a+s[c],0),i=0;while(i<left.length-1&&x>s[left[i]]){x-=s[left[i]];i++}finish.push(left.splice(i,1)[0])}
      const id=[day,venue,k].join('|'),r={id,venue,round:k,n,girl,out,riders,groups,s,run,marks,finish,win:[...finish.slice(0,3)].sort((a,b)=>a-b),close:day+'T'+pad(Math.floor(close/60))+':'+pad(close%60)+':00+09:00',code:code+start.replace(/-/g,'')+pad(dayNo)+String(k).padStart(4,'0'),dayNo,cls,late:R()<lateLine,resultAfter:4+Math.floor(R()*9),wob,...(shiki?{harai:haraiTsukuru(Object.fromEntries(run.map(c=>[c,s[c]])),finish)}:{}),
        // m：締切までの分。早い票の割合が、締切へ向けて減っていく（残りは3連単の見方のとおりに入る）
        trio(m){const u=.2+.8*(Math.min(60,Math.max(0,m))/60)**.4;return Object.fromEntries(ks.map((c,i)=>[c.join('-'),Math.min(9999.9,Math.max(1,Math.floor(7.5/(u*early[i]/E+(1-u)*P[i]))/10))]))},
        tan(m){const e=.15*Math.sqrt(Math.min(60,Math.max(0,m))/60);return Object.fromEntries(run.map(c=>[c,s[c]*Math.exp(e*wob[c])]))}};
      races.set(id,r)}});
  const byCode=new Map([...races.values()].map(r=>[r.code,r])),left=r=>(Date.parse(r.close)-Date.parse(now()))/6e4;
  const roster=(r,head,cell)=>'<table class="none"><tr>'+head+'</tr>'+r.riders.map(x=>'<tr class="n'+x.n+'">'+cell(x)+'</tr>').join('')+'</table>',who=(r,x)=>'<td class="bracket">'+Math.min(6,x.n)+'</td><td class="num"><span>'+x.n+'</span></td><td class="rider bdr_r">'+x.name+(x.n===r.out?'（欠車）':'')+'<br><span class="home">'+x.home+'</span></td>',WHO='<th>枠<br>番</th><th>車<br>番</th><th>選手名<br>府県/年齢/期別/級班</th>';
  const odds=(r,m)=>'<div class="odds_header"></div>'+tanSection(r.tan(m),{votes:Math.round(300000/(1+Math.max(0,m)/12))})+trioSection(r.run,k=>r.trio(m)[k],Math.round(20000/(1+Math.max(0,m)/12)));
  const line=(r,m)=>'<dl class="racecard_footer-contents"><dt>並び予想</dt><dd>'+(r.late&&m>30?'一行並び予想がありません。':'<div class="one_line_info cf"><span class="arrow">←</span> '+r.groups.map(g=>g.map(c=>'<span class="num n'+c+'">'+c+'</span>').join(' ')).join(' <span class="space"></span> ')+' <span class="space"></span></div>')+'</dd></dl>';
  const pct=(a,b)=>(100*a/b).toFixed(1),date=day.slice(0,4)+'年'+ +day.slice(5,7)+'月'+ +day.slice(8)+'日';
  const card=(r,m)=>'<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>'+r.venue+'競輪 レース詳細</title></head><body><p>'+r.venue+'競輪 レース詳細 F1 見本杯 '+date+' レース詳細 '+r.round+'R</p><div class="racecard_header"><h2 class="title"><span class="status">予選</span></h2><div class="time"><dl><dt class="bet">投票締切</dt><dd>'+r.close.slice(11,16)+'</dd></dl></div></div><div class="racecard_table">'
    +roster(r,WHO+['競走得点','S','B','逃','捲','差','マ'].map(h=>'<th>'+h+'</th>').join(''),x=>who(r,x)+[x.score.toFixed(2),x.S,x.B,...x.kim].map(v=>'<td> '+v+' </td>').join(''))
    +roster(r,'<th>予<br>想</th><th>好<br>気<br>合</th><th>総<br>評</th>'+WHO+'<th>脚</th><th>ギヤ<br>倍数</th>',x=>'<td class="tip"> '+(r.marks[x.n]||'')+' </td><td class="kiai"></td><td class="evaluation"></td>'+who(r,x)+'<td>'+x.style+'</td><td>'+x.gear+'</td>')
    +roster(r,WHO+'<th>勝<br>率</th><th>2連<br>対率</th><th>3連<br>対率</th>',x=>who(r,x)+[x.c[0],x.c[0]+x.c[1],x.c[0]+x.c[1]+x.c[2]].map(v=>'<td>'+pct(v,x.starts)+'</td>').join(''))
    +roster(r,WHO+'<th>1<br>着</th><th>2<br>着</th><th>3<br>着</th><th>着<br>外</th>',x=>who(r,x)+x.c.map(v=>'<td>'+v+'</td>').join(''))
    +roster(r,WHO+'<th>前場所成績<br>開催場 日付/種目/着順/上り</th>',x=>who(r,x)+'<td class="past_race">'+x.past.map((v,i)=>'12/'+(5+i)+' 予選 '+v+'着 11.8 [映像]').join(' ')+'</td>')+'</div>'+line(r,m)+odds(r,m)+'</body></html>';
  const result=(r,m)=>{const o=r.trio(0)[r.win.join('-')],pay=Math.round(o*100);
    return '<!doctype html><html><head><meta charset="utf-8"></head><body><p class="date">'+date+' レース詳細</p><table class="result_table"><tr><th>着順</th><th>車番</th><th>選手名</th><th>着差</th><th>上り</th><th>決まり手</th><th>S/B</th></tr>'+r.finish.map((c,i)=>'<tr><td>'+(i+1)+'</td><td class="num"><span>'+c+'</span></td><td>'+r.riders[c-1].name+'</td><td>1車身</td><td>11.9</td><td></td><td></td></tr>').join('')+'</table><p class="weather">天候：晴　風速：1.2m</p><table class="refund_table"><tr><th>3連複</th><td><dl><dt>'+r.win.join('=')+'</dt><dd>'+pay.toLocaleString('ja-JP')+'円(5)</dd></dl></td><th>3連単</th><td><dl><dt>'+r.finish.slice(0,3).join('-')+'</dt><dd>'+(shiki?only(r.harai,'S')[0][2]:pay*5).toLocaleString('ja-JP')+'円(9)</dd></dl></td></tr>'+(shiki?'<tr><th>2枠複</th><td>未発売</td>'+[['2車複','Q','='],['2車単','E','-'],['ワイド','W','=']].map(([n,h,j])=>'<th>'+n+'</th><td>'+only(r.harai,h).map(([,c,y])=>'<dl><dt>'+c.join(j)+'</dt><dd>'+y.toLocaleString('ja-JP')+'円(3)</dd></dl>').join('')+'</td>').join('')+'</tr>':'')+'</table>'+line(r,-1)+odds(r,0)+'</body></html>'};
  const page=url=>{if(url.includes('/kaisai/'))return url.includes(day.replace(/-/g,'/'))?'<html><body>'+[...races.values()].map(r=>'<a href="https://keirin.kdreams.jp/x'+r.code.slice(0,2)+'/racedetail/'+r.code+'/">'+r.round+'R</a>').join('')+'</body></html>':'<html></html>';
    const r=byCode.get(/racedetail\/(\d{16})/.exec(url)?.[1]);if(!r)return 404;const m=left(r);return url.includes('SHOW_RESULT')&&m<-r.resultAfter?result(r,m):card(r,m)};
  // fault：でたらめに起きる通信の失敗（割合）
  const fetchImpl=fault=>{const F=rng(seed+99);return async url=>{hits.push({url,at:now()});if(fault&&F()<fault)throw Object.assign(new TypeError('x'),{cause:{code:'ECONNRESET'}});const p=page(url);if(typeof p==='number')return {ok:false,status:p,headers:{get:()=>''},arrayBuffer:async()=>new ArrayBuffer(0)};const b=new TextEncoder().encode(p);return {ok:true,status:200,headers:{get:()=>'text/html; charset=UTF-8'},arrayBuffer:async()=>b.buffer}}};
  return {races,hits,page,fetchImpl};
}
