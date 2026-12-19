// 自動取得（6.9.0）：楽天Kドリームスのページを読む。通信はしない（読むだけ。通信はサーバーの fetcher.mjs）。
// 1レースのページに、出走表・並び予想・3連複オッズ（オッズのページ）・結果と払戻（結果のページ）がまとまっている。
// 読み取れないときは、理由を付けて止める（推定で埋めない）。読み取った値は、貼り付けと同じ確かめ方（着数と率の一致など）で確かめる。
import {parse,all,find,byClass,kids,rows,cells,hasClass,textOf,clean} from './html.mjs';
import {venues} from './venues.mjs';

export const SITE='楽天Kドリームス';
export const HOST='https://keirin.kdreams.jp';
export const indexURL=day=>HOST+'/kaisai/'+day.replace(/-/g,'/')+'/';
const base=r=>HOST+'/'+(r.slug?r.slug+'/':'')+'racedetail/'+r.code+'/';
export const cardURL=r=>base(r);
export const oddsURL=r=>base(r)+'?pageType=odds';
export const resultURL=r=>base(r)+'?pageType=KS_RACE_CARD_PAGE_TYPE_SHOW_RESULT';
export const meetingURL=m=>HOST+'/'+m.slug+'/racecard/'+m.code+'/';

const pad=n=>String(n).padStart(2,'0');
const dayAdd=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
// レースの番号（16桁）：場2桁＋開催初日8桁＋何日目2桁＋レース番号4桁。開催の番号（14桁）は、レース番号の代わりに「00」
export function decode(code){
  const m=/^(\d{2})(\d{4})(\d{2})(\d{2})(\d{2})(\d{2}|\d{4})$/.exec(String(code||''));if(!m)return null;
  const start=m[2]+'-'+m[3]+'-'+m[4],dayNo=+m[5],round=+m[6];
  if(!Number.isFinite(Date.parse(start+'T00:00:00Z'))||new Date(start+'T00:00:00Z').toISOString().slice(0,10)!==start||dayNo<1||dayNo>9)return null;
  if(m[6].length===4&&(round<1||round>12))return null;
  const v=venues.find(x=>x.code===m[1]);
  return {jcd:m[1],venue:v?.name||null,start,dayNo,round:m[6].length===4?round:null,date:dayAdd(start,dayNo-1)};
}
// 開催一覧のページ：その日のレース（場・レース番号・番号）と、レースの見つからない開催（開催ごとのページから探す）
export function parseIndex(html,day){
  const races=new Map(),meetings=new Map(),s=String(html);
  for(const m of s.matchAll(/href\s*=\s*["']([^"']*?\/racedetail\/(\d{16})\/?[^"']*)["']/gi)){
    const d=decode(m[2]);if(!d||d.date!==day||!d.venue)continue;
    const slug=/\/([a-z0-9_-]+)\/racedetail\//i.exec(m[1])?.[1]||null,id=[d.date,d.venue,d.round].join('|');
    if(!races.has(id))races.set(id,{id,code:m[2],slug,venue:d.venue,jcd:d.jcd,date:d.date,round:d.round,dayNo:d.dayNo,start:d.start});
  }
  for(const m of s.matchAll(/href\s*=\s*["'][^"']*?\/([a-z0-9_-]+)\/racecard\/(\d{12}00)\/?[^"']*["']/gi)){
    const d=decode(m[2]);if(!d||d.date!==day||!d.venue)continue;
    if(![...races.values()].some(r=>r.jcd===d.jcd))meetings.set(m[2],{code:m[2],slug:m[1],venue:d.venue,jcd:d.jcd,date:d.date,dayNo:d.dayNo,start:d.start});
  }
  const order=(a,b)=>a.venue===b.venue?a.round-b.round:a.jcd.localeCompare(b.jcd);
  return {races:[...races.values()].sort(order),meetings:[...meetings.values()]};
}

const CLASS=new Set(['SS','S1','S2','A1','A2','A3','L1']);
const MARK=/^[◎○▲△×注☆★]$/;
const GONE=/欠車|取消|欠場/;
const num=s=>{const t=clean(s).replace(/[%％]$/,'').replace(/,/g,'');return /^\d+(?:\.\d+)?$/.test(t)?+t:NaN};
const gradeOf=t=>({G1:'GI',G2:'GII',G3:'GIII',F1:'FI',F2:'FII'}[t]||t);
// 出走表の17列（選手名の列の後ろ）：級班・脚質・ギヤ倍数・競走得点・S・B・逃・捲・差・マ・1着・2着・3着・着外・勝率・2連対率・3連対率
function statsFrom(v){
  const [cls,style,gear,score,S,B,nige,makuri,sashi,marker,c1,c2,c3,c4,win,top2,top3]=v;
  const r={cls:clean(cls).toUpperCase(),style:clean(style),gear:num(gear),score:num(score),S:num(S),B:num(B),nige:num(nige),makuri:num(makuri),sashi:num(sashi),marker:num(marker),
    c1:num(c1),c2:num(c2),c3:num(c3),c4:num(c4),win:num(win),top2:num(top2),top3:num(top3)};
  if(!CLASS.has(r.cls)||!r.style||!(r.gear>=1&&r.gear<10)||!(r.score>=0&&r.score<1000))return null;
  if(['S','B','nige','makuri','sashi','marker','c1','c2','c3','c4'].some(k=>!Number.isInteger(r[k])))return null;
  if(['win','top2','top3'].some(k=>!(r[k]>=0&&r[k]<=100)))return null;
  // 着数と率の一致（貼り付けと同じ確かめ方。列ずれを見つける）
  const counts=[r.c1,r.c2,r.c3],total=r.c1+r.c2+r.c3+r.c4;let cum=0;
  if([r.win,r.top2,r.top3].some((x,i)=>{cum+=counts[i];return Math.abs(x-(total?100*cum/total:0))>1.5}))return null;
  if(r.score===0&&total>0&&r.c1+r.c2+r.c3>0)return null;
  return r;
}
// 出走表のページ
export function parseCard(html,ref={}){
  const root=parse(html),page=textOf(root),why=m=>{throw Error(m)};
  const d=ref.code?decode(ref.code):null;
  const dm=page.match(/(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日\s*(?:[（(][^）)]{0,8}[）)])?\s*レース詳細/);
  const pageDate=dm?dm[1]+'-'+pad(dm[2])+'-'+pad(dm[3]):null;
  const date=d?.date||pageDate||why('開催日を読み取れません。');
  if(pageDate&&pageDate!==date)why('ページの開催日（'+pageDate+'）がレースの番号（'+date+'）と合いません。');
  const venue=d?.venue||ref.venue||(page.match(/([^\s]+?)競輪\s*レース詳細/)?.[1])||why('競輪場を読み取れません。');
  const round=d?.round||ref.round||why('レース番号を読み取れません。');
  const close=page.match(/投票締切\s*[:：]?\s*(\d{1,2}):(\d{2})/),start=page.match(/発走予定\s*[:：]?\s*(\d{1,2}):(\d{2})/);
  // 何日目：ページの「12/10 2日目」のような並びから、その日のものを選ぶ（無ければ番号から）
  let dayLabel=null;const md=+date.slice(5,7),dd=+date.slice(8,10);
  for(const m of page.matchAll(/(\d{1,2})\/(\d{1,2})\s*[（(]?\s*[月火水木金土日]?\s*[）)]?\s*(初日|最終日|[2-9]日目)/g))if(+m[1]===md&&+m[2]===dd){dayLabel=m[3];break}
  if(!dayLabel){const m=page.match(new RegExp(date.slice(0,4)+'年\\s*'+md+'月\\s*'+dd+'日\\s*[（(]?\\s*(初日|最終日|[2-9]日目)'));dayLabel=m?.[1]||null}
  if(!dayLabel&&d)dayLabel=d.dayNo===1?'初日':d.dayNo+'日目';
  // グレード：ページの頭（出走表より前）にあるもの。いちばん多く出るもの
  const head=(()=>{const i=page.indexOf('競走得点');return i>0?page.slice(0,i):page})();
  const counts={};for(const m of head.matchAll(/(?:^|[\s\[［(（|｜/])(GP|GIII|GII|GI|G[123]|FII|FI|F[12])(?=$|[\s\]］)）|｜/])/g)){const g=gradeOf(m[1]);counts[g]=(counts[g]||0)+1}
  const grades=Object.entries(counts).sort((a,b)=>b[1]-a[1]);
  const grade=grades[0]?.[0]||why('グレードを読み取れません。');
  // 出走表の表
  const tables=byClass(root,'racecard_table','table').filter(t=>/競走得点/.test(textOf(t))&&/ギ[ヤア]/.test(textOf(t)));
  let roster=null;
  for(const t of tables){
    const list=[];
    for(const tr of rows(t)){
      const cs=cells(tr),ci=cs.findIndex(c=>hasClass(c,'rider')),numCell=cs.find(c=>hasClass(c,'num'));
      if(ci<0||!numCell)continue;
      const n=+(textOf(numCell).match(/[1-9]/)?.[0]||0);if(!n)continue;
      const rider=cs[ci],home=find(rider,x=>hasClass(x,'home')),profile=home?textOf(home):'';
      let name=textOf(rider);if(profile&&name.endsWith(profile))name=name.slice(0,-profile.length);
      const gone=GONE.test(name)||hasClass(tr,'absence')||hasClass(tr,'cancel')||cs.some(c=>hasClass(c,'absence')||hasClass(c,'cancel'));
      name=name.replace(/[（(]?\s*(?:欠車|取消|欠場)\s*[)）]?/g,'').replace(/\s/g,'');
      const pm=profile.replace(/\s/g,'').match(/^([^/／]+)[/／](\d{1,2})[/／](\d{1,3})/);
      const tip=cs.find(c=>hasClass(c,'tip')),mark=tip?textOf(tip).match(/[◎○▲△×注☆★]/)?.[0]||'':'';
      // 17列：決まった並び。合わなければ、級班の列を探して並びを合わせる
      const after=cs.slice(ci+1).map(textOf);let st=statsFrom(after);
      if(!st)for(let i=0;i<after.length-16&&!st;i++)if(CLASS.has(clean(after[i]).toUpperCase()))st=statsFrom(after.slice(i));
      if(!st&&!gone)why(n+'番車の成績の列（級班・ギヤ・競走得点・着数・率）を読み取れません。');
      if(list.some(r=>r.n===n))why(n+'番車が重複しています。');
      list.push({n,name,mark,pref:pm?.[1]||null,age:pm?+pm[2]:null,term:pm?+pm[3]:null,scratched:gone,...(st||{})});
    }
    if(list.length>=5){roster=list.sort((a,b)=>a.n-b.n);break}
  }
  if(!roster)why('出走表の表を読み取れません。');
  if(roster.length>9)why('出走表から読み取れた選手は'+roster.length+'人です。');
  const active=roster.filter(r=>!r.scratched);
  const div=active.every(r=>r.cls==='L1')?'ガールズ':active.every(r=>!r.cls.startsWith('L'))?'男子':why('種別が混在しています。');
  // 並び予想：「並び予想」の欄の icon_p を順に。space の印でラインを区切る
  let groups=null;
  for(const dl of all(root,x=>x.tag==='dl')){
    const dt=kids(dl,'dt')[0];if(!dt||textOf(dt)!=='並び予想')continue;
    const box=find(kids(dl,'dd')[0]||dl,x=>hasClass(x,'line_position'));if(!box)continue;
    const gs=[];let cur=[];
    for(const ic of all(box,x=>hasClass(x,'icon_p'))){
      if(hasClass(ic,'space')){if(cur.length)gs.push(cur);cur=[];continue}
      const car=kids(ic).map(textOf).find(t=>/^[1-9]$/.test(t))||(textOf(ic).match(/^([1-9])(?:\D|$)/)?.[1]);
      if(car)cur.push(+car);
    }
    if(cur.length)gs.push(cur);
    const flat=gs.flat(),want=active.map(r=>r.n);
    if(gs.length&&flat.length===want.length&&new Set(flat).size===flat.length&&want.every(n=>flat.includes(n)))groups=gs;
    break;
  }
  return {site:SITE,venue,date,round,grade,dayLabel,div,
    close:close?date+'T'+pad(close[1])+':'+close[2]+':00+09:00':null,start:start?date+'T'+pad(start[1])+':'+start[2]+':00+09:00':null,
    riders:roster,groups,scratched:roster.filter(r=>r.scratched).map(r=>({n:r.n,name:r.name}))};
}
// オッズのページ：3連複の全組（人気順と高配当順の表を合わせると全組になる）。発売前なら空
export function parseOdds(html,cars){
  const root=parse(html),found=new Map();let clash=null;
  for(const t of all(root,x=>x.tag==='table'&&!/refund|result/.test(String(x.attrs.class||''))))for(const tr of rows(t)){
    for(const m of textOf(tr).matchAll(/(?:^|\s)\d{1,3}\s+([1-9])\s*=\s*([1-9])\s*=\s*([1-9])\s+(\d+(?:\.\d+)?)(?=\s|$)/g)){
      const ns=[+m[1],+m[2],+m[3]].sort((a,b)=>a-b);if(new Set(ns).size!==3)continue;
      const k=ns.join('-'),o=+m[4];if(found.has(k)&&found.get(k)!==o)clash=k;found.set(k,o);
    }
  }
  if(clash)throw Error('3連複 '+clash+' のオッズが表によって違います。');
  const header=find(root,x=>hasClass(x,'odds_header')),statuses=header?byClass(header,'status'):[];
  const st=statuses.find(x=>/3連複/.test(textOf(x)))||statuses[2]||header;
  const ht=st?textOf(st):'',v=ht.match(/発売票数\s*[:：]?\s*([\d,]+)/),at=ht.match(/(20\d{2})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})\s*現在/);
  const list=cars?.length?(()=>{const out=[];for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++)for(let k=j+1;k<cars.length;k++)out.push([cars[i],cars[j],cars[k]].sort((a,b)=>a-b).join('-'));return out})():[...found.keys()];
  const odds=list.filter(k=>found.has(k)).map(k=>({k,odds:found.get(k)}));
  if(odds.some(o=>!(o.odds>=1)))throw Error('3連複のオッズに1倍未満があります。');
  return {odds,need:list.length,missing:list.filter(k=>!found.has(k)),votes:v?+v[1].replace(/,/g,''):null,
    at:at?at[1]+'-'+pad(at[2])+'-'+pad(at[3])+'T'+pad(at[4])+':'+at[5]+':00+09:00':null,final:/確定オッズ/.test(textOf(header||root).slice(0,400))};
}
// 結果のページ：着順と3連複の払戻。まだなら「待ち」
export function parseResult(html){
  const root=parse(html),page=textOf(root);
  const table=all(root,x=>x.tag==='table').find(t=>{const s=textOf(t).replace(/\s/g,'');return s.includes('着順')&&s.includes('車番')&&s.includes('選手名')});
  const finish=[];
  if(table){
    const rs=rows(table),hi=rs.findIndex(r=>{const s=cells(r).map(textOf).join('');return s.includes('着順')&&s.includes('車番')});
    if(hi>=0){
      const head=cells(rs[hi]).map(c=>textOf(c).replace(/\s/g,'')),col=l=>head.findIndex(h=>h===l||h.includes(l)),iR=col('着順'),iN=col('車番');
      for(const r of rs.slice(hi+1)){const c=cells(r).map(textOf);const n=+(c[iN]||'').match(/^[1-9]$/)?.[0];if(!n)continue;
        const rank=(c[iR]||'').replace(/\s/g,'');finish.push({rank:/^\d+$/.test(rank)?rank:rank.slice(0,1)||'?',n})}
    }
  }
  // 払戻の表：「3連複」の見出しの次の欄（dl の dt＝組、dd＝金額。無ければ欄の文字から）
  const trio=[],raws=[];
  for(const t of all(root,x=>x.tag==='table'&&/refund/.test(String(x.attrs.class||''))))for(const r of rows(t)){const cs=cells(r);
    for(let i=0;i<cs.length-1;i++){if(textOf(cs[i]).replace(/\s/g,'')!=='3連複')continue;const cell=cs[i+1],raw=textOf(cell);raws.push(raw);
      const dls=all(cell,x=>x.tag==='dl'),parts=dls.length?dls.map(dl=>textOf(dl)):[raw];
      for(const part of parts)for(const m of part.matchAll(/([1-9])\s*=\s*([1-9])\s*=\s*([1-9])\s*([\d,]+)\s*円/g)){
        const key=[+m[1],+m[2],+m[3]].sort((a,b)=>a-b).join('-');if(!trio.some(x=>x.k===key))trio.push({k:key,pay:+m[4].replace(/,/g,'')})}}}
  const joined=raws.join(' '),trioState=trio.length?'paid':!raws.length?'none':/未発売/.test(joined)?'not_offered':/返還|返金/.test(joined)?'refund':'special';
  const w=page.match(/天候\s*[:：]?\s*(晴|曇|雨|雪)/),wind=page.match(/風速\s*[:：]?\s*(\d+(?:\.\d+)?)\s*m/);
  const ranked=finish.filter(f=>/^\d+$/.test(f.rank)),cancelled=/レース不成立|競走不成立|レース中止/.test(page);
  const state=(ranked.length>=3&&trioState!=='none')||cancelled?'確定':'待ち';
  return {site:SITE,state,finish,trio,trioState,cancelled,
    weather:w?{sky:w[1],wind:wind?+wind[1]:null}:null};
}
// 貼り付けと同じ形の「元のページ」の文字を作る（出走表の読み取り readCard と、票数・何日目の読み取りがそのまま使える）
export function sourceText(card,odds,url){
  const [y,m,d]=card.date.split('-').map(Number),gs=card.groups;
  const line=r=>[r.mark||'',r.n,r.name,pad(r.age??0),r.pref||'-',r.term??0,r.cls,r.style,r.gear.toFixed(2),r.score.toFixed(2),r.c1,r.c2,r.c3,r.c4,r.win,r.top2,r.top3,r.nige,r.makuri,r.sashi,r.marker,r.S,r.B].join('\t');
  const cardText=[card.venue+'競輪 出走表詳細('+card.round+'R '+y+'年'+m+'月'+d+'日 '+(card.dayLabel||'')+')',card.grade,
    '予想\t車番\t選手名\t年齢\t府県\t期別\t級班\t脚質\tギア倍数\t競走得点\t1着\t2着\t3着\t着外\t勝率\t2連対率\t3連対率\t逃\t捲\t差\tマ\tS\tB',
    ...card.riders.filter(r=>!r.scratched).map(line),
    ...(gs?['周回予想',gs.map(g=>g.join('\t')).join('\t\t')]:[]),
    '（'+SITE+'から自動取得'+(card.close?'・投票締切 '+card.close.slice(11,16):'')+'）',url||''].join('\n');
  const oddsText=['3連複オッズ（'+SITE+'から自動取得'+(odds.at?'・'+odds.at.slice(5,16).replace('T',' ')+'現在':'')+'）',...(odds.votes!=null?['発売票数：'+odds.votes+'票']:[]),...odds.odds.map(o=>o.k+' '+o.odds)].join('\n');
  return {card:cardText,odds:oddsText};
}
