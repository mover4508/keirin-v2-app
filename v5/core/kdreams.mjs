// 自動取得（6.9.0）：楽天Kドリームスのページを読む。通信はしない（読むだけ。通信はサーバーの fetcher.mjs）。
// 1レースのページに、出走表・並び予想・3連複オッズ（オッズのページ）・結果と払戻（結果のページ）がまとまっている。
// 読み取れないときは、理由を付けて止める（推定で埋めない）。読み取った値は、貼り付けと同じ確かめ方（着数と率の一致など）で確かめる。
import {readZairyo} from './zairyo.mjs';
import {haraiText,haraiOk} from './houshiki.mjs';
import {parsePast} from './kinsou.mjs';
import {parse,all,find,byClass,kids,rows,cells,hasClass,textOf,clean} from './html.mjs';
import {venues} from './venues.mjs';

export const SITE='楽天Kドリームス';
// 読み取りの版（6.10.1）：変えたら、前の版で読み取れなかったレースを取り直す
export const PARSER='7';
// 保守（システムメンテナンス）中のページか（6.23.0）。どの住所を開いても、同じ短い知らせのページになる。終わる時刻が書いてあれば、それも返す
//  ふつうのページにある「メンテナンスのお知らせ」と間違えないように、レースへのつながりが1つも無いページだけを見る
// 中止のレースか（6.26.1、12/24の全場中止のページで確かめた）：①「中止になりました。」の文がある ②そのレースの日の欄が「中止」（日程は「情報（2日目）…ライブ映像／中止／レース詳細（2日目）」と、日の順に並ぶ）
//  「中止」の2文字だけで決めない：ふつうに行われたレースのページにも、日程の欄に、ほかの日の「中止」が出る
//  ②は、途中から中止になった日にも出るので、結果の出たレースには使わない（これから行われるレースか、結果の無いレースだけに使う）
const plain=html=>String(html).replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<!--[\s\S]*?-->/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,'');
const SAID=/中止[にと]なりました/;
export function isCancelled(html,code){
  const s=plain(html);if(SAID.test(s))return true;
  // 順延のあった開催は、日の欄の並び方が確かめられていないので、文だけで見分ける（6.28.1）
  const at=code?decode(code):null,no=at?.late?null:at?.dayNo;if(!no)return false;
  // 日の順に、「レース詳細（◯日目）」の直前までを1日分として分ける
  const parts=s.split(/レース詳細[（(](?:初日|最終日|\d+日目)[）)]/);
  return parts.length>no&&/中止/.test(parts[no-1].slice(-60));
}
export const saysCancel=html=>/中止/.test(plain(html));
export function maintenance(html){
  const s=String(html||'');if(!/メンテナンス中/.test(s)||/racedetail\//.test(s))return null;
  const t=s.replace(/<[^>]*>/g,' ').replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0)),m=/メンテナンス時間[^0-9]{0,12}(\d{1,2})[:：時](\d{2})?分?\s*[~〜～\-－―ー]\s*翌?日?\s*(\d{1,2})[:：時](\d{2})?/.exec(t),hm=(h,k)=>+h<=24&&+(k||0)<60?+h+':'+String(k||'00').padStart(2,'0'):null;
  return {from:m?hm(m[1],m[2]):null,to:m?hm(m[3],m[4]):null};
}
export const HOST='https://keirin.kdreams.jp';
export const indexURL=day=>HOST+'/kaisai/'+day.replace(/-/g,'/')+'/';
const base=r=>HOST+'/'+(r.slug?r.slug+'/':'')+'racedetail/'+r.code+'/';
export const cardURL=r=>base(r);
// オッズのページは3連複を指定する（6.10.2：指定しないと3連単のページになり、3連複が載っていないことがある）
export const oddsURL=r=>base(r)+'?pageType=odds&kakeshikiType=3renhuku';
// 3連単のページ（6.17.0）。票数が3連複の10倍以上あり、来やすさがより正確に出る
export const tanURL=r=>base(r)+'?pageType=odds&kakeshikiType=3rentan';
export const resultURL=r=>base(r)+'?pageType=KS_RACE_CARD_PAGE_TYPE_SHOW_RESULT';
export const meetingURL=m=>HOST+'/'+m.slug+'/racecard/'+m.code+'/';

const pad=n=>String(n).padStart(2,'0');
const dayAdd=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
// レースの番号（16桁）：場2桁＋開催初日8桁＋何日目2桁＋順延の回数2桁＋レース番号2桁。開催の番号（14桁）は、順延の回数まで
//  順延の回数（6.28.1）：12/24・25の全国中止のあとの実物で分かった。取手の初日（12/25→26）は 23 20261225 01 01 01、松阪の初日（12/24→26）は 47 20261224 01 02 01。
//  前は後ろの4桁をレース番号と読んでいたので、順延明けの場（取手・平塚・松阪）のレースを1つも読めなかった
export function decode(code){
  const m=/^(\d{2})(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?$/.exec(String(code||''));if(!m)return null;
  const start=m[2]+'-'+m[3]+'-'+m[4],dayNo=+m[5],late=+m[6],round=m[7]==null?null:+m[7];
  if(late>9)return null;
  if(!Number.isFinite(Date.parse(start+'T00:00:00Z'))||new Date(start+'T00:00:00Z').toISOString().slice(0,10)!==start||dayNo<1||dayNo>9)return null;
  if(round!=null&&(round<1||round>12))return null;
  const v=venues.find(x=>x.code===m[1]);
  return {jcd:m[1],venue:v?.name||null,start,dayNo,late,round,date:dayAdd(start,dayNo-1+late)};
}
// 開催一覧のページ：その日のレース（場・レース番号・番号）と、レースの見つからない開催（開催ごとのページから探す）
export function parseIndex(html,day){
  const races=new Map(),meetings=new Map(),s=String(html);
  for(const m of s.matchAll(/href\s*=\s*["']([^"']*?\/racedetail\/(\d{16})\/?[^"']*)["']/gi)){
    const d=decode(m[2]);if(!d||d.date!==day||!d.venue)continue;
    const slug=/\/([a-z0-9_-]+)\/racedetail\//i.exec(m[1])?.[1]||null,id=[d.date,d.venue,d.round].join('|');
    if(!races.has(id))races.set(id,{id,code:m[2],slug,venue:d.venue,jcd:d.jcd,date:d.date,round:d.round,dayNo:d.dayNo,start:d.start});
  }
  for(const m of s.matchAll(/href\s*=\s*["'][^"']*?\/([a-z0-9_-]+)\/racecard\/(\d{14})\/?[^"']*["']/gi)){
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
// スマホ向けのページ（6.10.1、実物で確かめた作り）：div.racecard_table の中に、タブごとの表（基本情報・予想/ギヤ比・連対率・着度数・今場所成績…）が並ぶ。
// 各表の見出しの名前で列を決め、車番で1人分にまとめる（選手名の列より後ろは、見出しと列が同じ並び。枠番は2車で1つの欄のことがあるので数えない）
// ギヤを替えた選手は「前のギヤ（before）・替えた後（after）」の2つが1つの欄に入る（6.12.3、12/21川崎1Rの5番車で実物を確かめた）。替えた後を使う
const cellText=c=>{const a=find(c,y=>hasClass(y,'after'));return a?textOf(a):textOf(c)};
const LABELS={'競走得点':'score','S':'S','B':'B','逃':'nige','捲':'makuri','差':'sashi','マ':'marker','脚':'style','脚質':'style','ギヤ倍数':'gear','ギア倍数':'gear',
  '勝率':'win','2連対率':'top2','3連対率':'top3','1着':'c1','2着':'c2','3着':'c3','着外':'c4'};
function spRoster(root,why){
  const boxes=all(root,x=>x.tag!=='table'&&hasClass(x,'racecard_table'));if(!boxes.length)return null;
  const by=new Map();
  for(const t of all(boxes[0],x=>x.tag==='table')){
    const rs=rows(t),hr=rs.find(r=>cells(r).some(c=>c.tag==='th'));if(!hr)continue;
    const head=cells(hr).map(c=>textOf(c).replace(/\s/g,'')),hi=head.findIndex(h=>h.startsWith('選手名'));if(hi<0)continue;
    for(const tr of rs){const cs=cells(tr),ri=cs.findIndex(c=>hasClass(c,'rider')),nc=cs.find(c=>hasClass(c,'num'));if(ri<0||!nc)continue;
      const n=+(textOf(nc).match(/[1-9]/)?.[0]||0);if(!n)continue;
      const x=by.get(n)||{n,_gone:false};by.set(n,x);
      const rider=cs[ri],home=find(rider,y=>hasClass(y,'home')),profile=home?textOf(home):'';
      if(x.name==null){let name=textOf(rider);if(profile&&name.endsWith(profile))name=name.slice(0,-profile.length);x._sei=name.trim().split(/\s+/)[0]||'';
        x._gone=GONE.test(name)||hasClass(tr,'absence')||hasClass(tr,'cancel');x.name=name.replace(/[（(]?\s*(?:欠車|取消|欠場)\s*[)）]?/g,'').replace(/\s/g,'');
        const pm=profile.replace(/\s/g,'').match(/^([^/／]+)[/／](\d{1,2})[/／](\d{1,3})(?:[/／]([A-Z]{1,2}\d?))?/);
        x.pref=pm?.[1]||null;x.age=pm?+pm[2]:null;x.term=pm?+pm[3]:null;if(pm?.[4])x.cls=pm[4].toUpperCase()}
      // 好気合と総評は、選手名より前の列にある（6.39.0）
      const kiai=cs.find(c=>hasClass(c,'kiai')),total=cs.find(c=>hasClass(c,'evaluation'));if(kiai&&(textOf(kiai).trim()||find(kiai,y=>y.tag==='img'||y.tag==='span'||y.tag==='i')))x._kiai=true;if(total)x._total=textOf(total);
      const tip=cs.find(c=>hasClass(c,'tip'));if(tip){const m=textOf(tip).match(/[◎○▲△×注☆★]/);if(m)x.mark=m[0]}
      for(let j=hi+1;j<head.length;j++){const cell=cs[ri+(j-hi)];if(!cell)continue;const lab=head[j],v=cellText(cell);
        if(LABELS[lab])x['_'+LABELS[lab]]=v;
        else if(lab==='選手コメント')x._comment=v;else if(lab==='走り評')x._run=v;
        // 1着・2着・3着・着外の4つが並ぶ表（6.39.0）
        else if(/年間勝利度数|当所/.test(lab)){const four=cs.slice(ri+(j-hi),ri+(j-hi)+4).map(c=>{const t=textOf(c).trim();return /^\d+$/.test(t)?+t:NaN}),k=/当所/.test(lab)?'_venue':/同走路/.test(lab)?'_same':/決勝|準決/.test(lab)?'_big':/選抜|予選/.test(lab)?'_usual':null;if(k)(x[k]||(x[k]=[])).push(four)}
        // 今場所・前場所・前々場所の成績：着順（1〜9着）を直近の成績として使う（貼り付けの「3回前までの成績」と同じ役目）
        else if(/場所成績/.test(lab)){(x._recent||(x._recent=[])).push(...[...v.matchAll(/(?:^|\s)([1-9])着/g)].map(m=>+m[1]));(x._past||(x._past=[])).push(...parsePast(v));if(/今場所/.test(lab))x._laps=parsePast(v).map(q=>q[5]).filter(q=>q!=null)}}
    }
  }
  if(by.size<5)return null;
  const said=byClass(root,'racereview').map(textOf).join(' '); // レース評（文は残さず、名前が出たかだけを使う）
  const list=[];
  for(const x of [...by.values()].sort((a,b)=>a.n-b.n)){
    const st=statsFrom([x.cls||'',x._style||'',x._gear,x._score,x._S,x._B,x._nige,x._makuri,x._sashi,x._marker,x._c1,x._c2,x._c3,x._c4,x._win,x._top2,x._top3]);
    if(!st&&!x._gone)why(x.n+'番車の成績の列（級班・脚質・ギヤ・競走得点・着数・率）を読み取れません。');
    const sz=readZairyo({comment:x._comment,run:x._run,total:x._total,kiai:x._kiai,laps:x._laps,named:x._sei?.length>=2&&said.includes(x._sei),same:x._same,venue:x._venue,big:x._big,usual:x._usual});
    list.push({n:x.n,name:x.name,mark:x.mark||'',pref:x.pref,age:x.age,term:x.term,scratched:x._gone,recent:x._recent||[],...(sz?{sz}:{}),...(x._past?.length?{past:x._past}:{}),...(st||{})});
  }
  return list;
}
// 並び予想（ライン）。「並び予想」の欄（dl）を読む。
//  スマホ向け（6.15.0、実物で確かめた作り）：div.one_line_info の中に span.num（車番）が並び、span.space（空き）でラインが分かれる
//  パソコン向け：div.line_position の中に .icon_p が並び、.icon_p.space でラインが分かれる
// state：'あり'＝全員の並びが読めた／'未発表'＝ページに「並び予想がありません」とある／'不一致'＝車番が出走する選手と合わない（推定で埋めない）／'欄なし'＝欄が見つからない（作りの変化。見張りで気づけるようにする）
export function lineupOf(root,cars){
  let state='欄なし',groups=null;
  for(const dl of all(root,x=>x.tag==='dl')){
    const dt=kids(dl,'dt')[0];if(!dt||textOf(dt).replace(/\s/g,'')!=='並び予想')continue;
    const dd=kids(dl,'dd')[0]||dl,gs=[];let cur=[];
    const sep=()=>{if(cur.length)gs.push(cur);cur=[]},one=find(dd,x=>hasClass(x,'one_line_info')),pc=find(dd,x=>hasClass(x,'line_position'));
    if(one)for(const x of all(one,x=>hasClass(x,'num')||hasClass(x,'space'))){if(hasClass(x,'space')){sep();continue}const n=textOf(x).match(/^([1-9])$/)?.[1];if(n)cur.push(+n)}
    else if(pc)for(const ic of all(pc,x=>hasClass(x,'icon_p'))){if(hasClass(ic,'space')){sep();continue}
      const car=kids(ic).map(textOf).find(t=>/^[1-9]$/.test(t))||(textOf(ic).match(/^([1-9])(?:\D|$)/)?.[1]);if(car)cur.push(+car)}
    sep();
    // 欠車の選手が並びに残っていれば外す
    const g=gs.map(a=>a.filter(n=>cars.includes(n))).filter(a=>a.length),flat=g.flat();
    if(!gs.length)state=/ありません|未定|発表前/.test(textOf(dd))?'未発表':'欄なし';
    else if(flat.length===cars.length&&new Set(flat).size===flat.length){groups=g;state='あり'}
    else state='不一致';
    break;
  }
  return {groups,state};
}
// 種目（予選・準決勝・一般など。7.12.0）：出走表のページの見出しに書いてある。スマホ向けは racecard_header の status、パソコン向けは「1R」のとなり。読めなければ null（予想は止めない）
//  同じページなので、取りに行く回数は増えない。読み方は、手元の見本に合わせた。本物で読めているかは、記録に残った数で確かめる
const SHU=/^(?:[ＳSＡAＬL]級|チャレンジ|ガールズ)?[^\s\d０-９RＲ]{0,8}(?:予選|準決勝?|決勝|一般|選抜|特選|優秀|ドリーム)[^\s]{0,6}$/;
export function shumokuIn(root,round){
  try{const ok=t=>{const s=String(t||'').replace(/\s/g,'');return s.length<=16&&SHU.test(s)?s:null};
    for(const h of byClass(root,'racecard_header')){const s=find(h,x=>hasClass(x,'status')),v=s&&ok(textOf(s));if(v)return v}
    for(const b of byClass(root,'race_info')){const L=all(b,x=>x.tag==='span').map(textOf).map(x=>x.replace(/\s/g,'')),i=L.indexOf(round+'R'),v=i>=0&&ok(L[i+1]);if(v)return v}
  }catch{}return null;
}
// 結果や出走表のページから、並びだけを読む（後から補うとき。6.15.0）
export const parseLineup=(html,cars)=>lineupOf(parse(html),cars);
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
  if(!dayLabel)for(const m of page.matchAll(/(初日|最終日|[2-9]日目)\s*[（(]\s*(\d{1,2})月\s*(\d{1,2})日\s*[）)]/g))if(+m[2]===md&&+m[3]===dd){dayLabel=m[1];break}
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
      const after=cs.slice(ci+1).map(cellText);let st=statsFrom(after);
      if(!st)for(let i=0;i<after.length-16&&!st;i++)if(CLASS.has(clean(after[i]).toUpperCase()))st=statsFrom(after.slice(i));
      if(!st&&!gone)why(n+'番車の成績の列（級班・ギヤ・競走得点・着数・率）を読み取れません。');
      if(list.some(r=>r.n===n))why(n+'番車が重複しています。');
      list.push({n,name,mark,pref:pm?.[1]||null,age:pm?+pm[2]:null,term:pm?+pm[3]:null,scratched:gone,...(st||{})});
    }
    if(list.length>=5){roster=list.sort((a,b)=>a.n-b.n);break}
  }
  if(!roster)roster=spRoster(root,why);
  if(!roster)why('出走表の表を読み取れません。');
  if(roster.length>9)why('出走表から読み取れた選手は'+roster.length+'人です。');
  const active=roster.filter(r=>!r.scratched);
  const div=active.every(r=>r.cls==='L1')?'ガールズ':active.every(r=>!r.cls.startsWith('L'))?'男子':why('種別が混在しています。');
  // 並び予想（6.15.0：スマホ向けのページの作りも読む。前はパソコン向けだけを読んでいて、12/20〜22の自動取得はすべて並びが抜けていた）
  const line=lineupOf(root,active.map(r=>r.n)),groups=line.groups,shumoku=shumokuIn(root,round);
  return {site:SITE,venue,date,round,grade,dayLabel,div,...(shumoku?{shumoku}:{}),
    close:close?date+'T'+pad(close[1])+':'+close[2]+':00+09:00':null,start:start?date+'T'+pad(start[1])+':'+start[2]+':00+09:00':null,
    riders:roster,groups,lineup:line.state,scratched:roster.filter(r=>r.scratched).map(r=>({n:r.n,name:r.name}))};
}
// オッズのページ：3連複の全組（人気順と高配当順の表を合わせると全組になる）。発売前なら空
// 3連複のオッズ表（6.10.1、実物で確かめた作り）：1車目・2車目は rowspan の見出しで続き、3車目の見出しの次の欄がオッズ。
// 見出しの class（num_2 など）は組の印で、車番は見出しの文字。1行に2車目の違う組が横に並ぶので、横の位置ごとに2車目を覚える
function trioMatrix(sec){
  const out=new Map();
  for(const t of all(sec,x=>x.tag==='table')){const second={};let first=null;
    for(const tr of rows(t)){let g=0,ths=[];
      for(const c of cells(tr)){
        if(c.tag==='th'){ths.push(+textOf(c)||0);continue}
        if(!ths.length)continue;
        const third=ths.at(-1);if(ths.length>=2)second[g]=ths.at(-2);if(ths.length>=3)first=ths.at(-3);
        const v=textOf(c).replace(/,/g,'');
        if(first&&second[g]&&third&&/^\d+(?:\.\d+)?$/.test(v)){const ns=[first,second[g],third].sort((a,b)=>a-b);if(new Set(ns).size===3)out.set(ns.join('-'),+v)}
        ths=[];g++;
      }
    }
  }
  return out;
}
export function parseOdds(html,cars){
  const root=parse(html),found=new Map();let clash=null;
  // 3連複の欄（id が JS_ODDSCONTENTS_3renhuku など）があれば、その中だけを読む（ほかの賭式の表を数えない）
  const sec=find(root,x=>/^JS_ODDSCONTENTS_3ren(?:h|p|f)uku$/.test(x.attrs.id||''))||root;
  for(const [k,o] of trioMatrix(sec))found.set(k,o);
  for(const t of all(sec,x=>x.tag==='table'&&!/refund|result/.test(String(x.attrs.class||''))))for(const tr of rows(t)){
    for(const m of textOf(tr).matchAll(/(?:^|\s)\d{1,3}\s+([1-9])\s*=\s*([1-9])\s*=\s*([1-9])\s+(\d+(?:\.\d+)?)(?=\s|$)/g)){
      const ns=[+m[1],+m[2],+m[3]].sort((a,b)=>a-b);if(new Set(ns).size!==3)continue;
      const k=ns.join('-'),o=+m[4];if(found.has(k)&&found.get(k)!==o)clash=k;found.set(k,o);
    }
  }
  if(clash)throw Error('3連複 '+clash+' のオッズが表によって違います。');
  const header=find(root,x=>hasClass(x,'odds_header')),statuses=header?byClass(header,'status'):[];
  // 票数・時刻：3連複の印（id が JS_ODDSNUMBER_3renhuku・JS_ODDSSTATUS_3renhuku）があればそれを、無ければ3番目の欄（パソコン向け）
  const idOf=p=>find(root,x=>new RegExp('^JS_ODDS'+p+'_3ren(?:h|p|f)uku$').test(x.attrs.id||''));
  const st=idOf('STATUS')||statuses.find(x=>/3連複/.test(textOf(x)))||statuses[2]||header,nb=idOf('NUMBER');
  const ht=(nb?'発売票数 '+textOf(kids(nb,'dd')[0]||nb).replace(/発売票数/,'')+' ':'')+(st?textOf(st):''),v=ht.match(/発売票数\s*[:：]?\s*([\d,]+)/),at=ht.match(/(20\d{2})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})\s*現在/);
  const list=cars?.length?(()=>{const out=[];for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++)for(let k=j+1;k<cars.length;k++)out.push([cars[i],cars[j],cars[k]].sort((a,b)=>a-b).join('-'));return out})():[...found.keys()];
  const odds=list.filter(k=>found.has(k)).map(k=>({k,odds:found.get(k)}));
  if(odds.some(o=>!(o.odds>=1)))throw Error('3連複のオッズに1倍未満があります。');
  return {odds,need:list.length,missing:list.filter(k=>!found.has(k)),votes:v?+v[1].replace(/,/g,''):null,
    at:at?at[1]+'-'+pad(at[2])+'-'+pad(at[3])+'T'+pad(at[4])+':'+at[5]+':00+09:00':null,final:/確定オッズ/.test(textOf(header||root).slice(0,400))};
}
// 3連単のオッズ（6.17.0）：3人の組ごとに、6通りの着順のオッズの逆数を足して、組の来やすさ（合計1）にする。
// 作りは2通りを読む。①スマホ向け（取りに行くのはこちら。出走表と同じページに入っている）、②パソコン向け：1着ごとの表で、行と列が2着・3着（足し合わせるので、どちらが2着でも同じ値になる）。
// 全部の着順がそろい、逆数の合計が控除率から考えておかしくないときだけ使う（そろわなければ使わない。推定で埋めない）
function tanGrid(sec,cars,out){
  let idx=-1;
  for(const t of all(sec,x=>x.tag==='table'&&!all(x,y=>y.tag==='table').length)){
    const R=rows(t).map(tr=>cells(tr).map(c=>textOf(c).replace(/,/g,'').trim())),data=R.filter(r=>r.length>=cars.length&&/^[1-9]$/.test(r[0])&&cars.includes(+r[0])&&r.slice(1).some(x=>/^\d+\.\d$/.test(x)));
    if(data.length!==cars.length-1)continue;idx++;
    const missing=cars.filter(n=>!data.some(r=>+r[0]===n));if(missing.length!==1)continue;
    const first=missing[0],others=cars.filter(n=>n!==first);
    for(const r of data){const row=+r[0];let v=r.slice(1);if(v.length>others.length&&v.at(-1)===String(row))v=v.slice(0,-1);
      if(v.length===cars.length)v=v.filter((_,i)=>cars[i]!==first);if(v.length!==others.length)return false;
      for(const [i,x] of v.entries()){const col=others[i],ok=/^\d+(?:\.\d+)?$/.test(x);if(col===row){if(ok)return false;continue}if(ok)out.set(first+'>'+col+'>'+row,+x)}}
  }
  return idx>=0;
}
// スマホ向け（実物で確かめた作り）：1着ごとに1つの表。見出しの行に1着（rowspan）と2着（num_header）が並び、下の行は「3着の見出し・オッズ」の組が2着の順に続く。途中でもう一度、残りの2着の見出しの行が来る
function tanHeads(sec,out){
  for(const t of all(sec,x=>x.tag==='table')){let first=null,second=[];
    for(const tr of rows(t)){const cs=cells(tr);
      if(cs.length&&cs.every(c=>c.tag==='th')){const n=cs.map(c=>+textOf(c)||0),head=cs.map(c=>hasClass(c,'num_header'));if(!head.some(Boolean))continue;
        const f=n.filter((_,i)=>!head[i]);if(f.length===1)first=f[0];second=n.filter((_,i)=>head[i]);continue}
      if(!first||!second.length)continue;let g=0,third=null;
      for(const c of cs){if(c.tag==='th'){third=+textOf(c)||0;continue}
        const v=textOf(c).replace(/,/g,''),b=second[g++];if(third&&b&&new Set([first,b,third]).size===3&&/^\d+(?:\.\d+)?$/.test(v))out.set(first+'>'+b+'>'+third,+v);third=null}}}
}
export function parseTan(html,cars){
  const root=parse(html),need=cars.length*(cars.length-1)*(cars.length-2),sec=find(root,x=>/^JS_ODDSCONTENTS_3rentan$/i.test(x.attrs.id||''));
  // 3連単の欄が無いページでは、ほかの賭式の欄を外して読む
  const scope=sec||{tag:'#part',attrs:{},children:all(root,x=>x.tag==='table').filter(t=>{for(let p=t.parent;p;p=p.parent)if(/^JS_ODDSCONTENTS_/i.test(p.attrs?.id||''))return false;return true})};
  let best=new Map();
  for(const read of [m=>tanHeads(scope,m),m=>tanGrid(scope,cars,m),m=>{for(const t of all(scope,x=>x.tag==='table'))for(const tr of rows(t))for(const x of textOf(tr).matchAll(/(?:^|\s)([1-9])\s*[-－>]\s*([1-9])\s*[-－>]\s*([1-9])\s+(\d+(?:\.\d+)?)(?=\s|$)/g))if(new Set([x[1],x[2],x[3]]).size===3)m.set(x[1]+'>'+x[2]+'>'+x[3],+x[4])}]){
    // 出走表に無い車番のオッズがあれば、別のレースか出走表の読み違いなので使わない
    const m=new Map();read(m);if([...m.keys()].some(k=>!k.split('>').every(n=>cars.includes(+n))))return {p:null,n:m.size,need,why:'3連単の車番が出走表と合いません'};
    if(m.size>best.size)best=m;if(best.size===need)break}
  if(best.size!==need)return {p:null,n:best.size,need,why:best.size?'3連単のオッズがそろっていません（'+best.size+'/'+need+'通り）':'3連単のオッズの表が見つかりません'};
  let sum=0;const w={};for(const [k,o] of best){if(!(o>=1))return {p:null,n:best.size,need,why:'3連単のオッズに1倍未満があります'};sum+=1/o;
    // 9999.9倍は「それ以上」の印なので、来やすさには数えない（来やすく見えすぎないように）
    const t=k.split('>').map(Number).sort((a,b)=>a-b).join('-');w[t]=(w[t]||0)+(o>=9999?0:1/o)}
  if(!(sum>1.05&&sum<1.8))return {p:null,n:best.size,need,why:'3連単のオッズの合計が合いません（逆数の合計 '+sum.toFixed(2)+'）'};
  const idOf=q=>find(root,x=>new RegExp('^JS_ODDS'+q+'_3rentan$','i').test(x.attrs.id||'')),header=find(root,x=>hasClass(x,'odds_header')),st=idOf('STATUS')||(header?byClass(header,'status').find(x=>/3連単/.test(textOf(x))):null),nb=idOf('NUMBER');
  const ht=(nb?'発売票数 '+textOf(kids(nb,'dd')[0]||nb).replace(/発売票数/,'')+' ':'')+(st?textOf(st):''),v=ht.match(/発売票数\s*[:：]?\s*([\d,]+)/);
  return {p:Object.fromEntries(Object.entries(w).map(([k,x])=>[k,+(x/sum).toPrecision(5)])),n:best.size,need,sum:+sum.toFixed(3),votes:v?+v[1].replace(/,/g,''):null};
}
// 締切後のオッズ（6.17.0）：結果のページにも、確定した3連複・3連単のオッズが載っている。選び方を過去のレースで確かめる材料にする（回数は増えない）。
// 3連複の全部の組と、3連単の全部の着順がそろったときだけ返す
export function closingOdds(html,cars){
  let o,t;try{o=parseOdds(html,cars);t=parseTan(html,cars)}catch{return null}
  if(!o.odds.length||o.missing.length||!t.p)return null;
  return {odds:Object.fromEntries(o.odds.map(x=>[x.k,x.odds])),p:t.p,votes:o.votes??null,tanVotes:t.votes??null};
}
// 結果のページ：着順と3連複の払戻。まだなら「待ち」
// 6.10.3：スマホ向けのページでは、結果・払戻は「結果・払戻金」の欄（id が JS_CONTENTS_RESULT）にある。今場所成績の表（見出しに「着順」を含む）と取り違えない。
// 払戻は表の作りに頼らず、文字の並び（3連複 1=2=5 110円 (1) …）でも読む（KEIRIN.JPの結果表と同じ並び）
export function parseResult(html){
  const root=parse(html),page=textOf(root);
  const sec=find(root,x=>x.attrs.id==='JS_CONTENTS_RESULT')||root;
  const head1=t=>{const r=rows(t).find(r=>cells(r).some(c=>c.tag==='th'));return r?cells(r).map(c=>textOf(c).replace(/\s/g,'')):[]};
  // 前走・今場所成績の表（見出しに「着順」「開催日」を含む）は結果の表ではない。結果の欄が見つからないときは、着差・上り・決まり手のある表だけ
  const table=all(sec,x=>x.tag==='table').find(t=>{const h=head1(t),s=h.join('|');return h.some(x=>x==='着'||x==='着順')&&s.includes('車番')&&!/場所成績|開催日|前走/.test(s)&&(sec!==root||/着差|上り|決まり手/.test(s))});
  const finish=[];
  if(table){
    const rs=rows(table),hi=rs.findIndex(r=>cells(r).some(c=>c.tag==='th'));
    if(hi>=0){
      const head=cells(rs[hi]).map(c=>textOf(c).replace(/\s/g,'')),col=l=>head.findIndex(h=>h===l||h.startsWith(l)),iR=Math.max(col('着順'),col('着')),iN=col('車番'),more=[['sa',col('着差')],['ag',col('上り')],['km',col('決まり手')]].filter(([,i])=>i>=0); // 着差・上がり・決まり手（6.31.0、記録だけ。学びに使えるかは、たまってから調べる）
      for(const r of rs.slice(hi+1)){const c=cells(r).map(textOf);const n=+(c[iN]||'').match(/^[1-9]$/)?.[0];if(!n)continue;
        const rank=(c[iR]||'').replace(/\s/g,'');finish.push({rank:/^\d+$/.test(rank)?rank:rank.slice(0,1)||'?',n,...Object.fromEntries(more.map(([k,i])=>[k,(c[i]||'').replace(/\s/g,'').slice(0,12)]).filter(([,v])=>v))})}
    }
  }
  // 払戻の表：「3連複」の見出しの次の欄（dl の dt＝組、dd＝金額。無ければ欄の文字から）
  const trio=[],raws=[];
  for(const t of all(root,x=>x.tag==='table'&&/refund/.test(String(x.attrs.class||''))))for(const r of rows(t)){const cs=cells(r);
    for(let i=0;i<cs.length-1;i++){if(textOf(cs[i]).replace(/\s/g,'')!=='3連複')continue;const cell=cs[i+1],raw=textOf(cell);raws.push(raw);
      const dls=all(cell,x=>x.tag==='dl'),parts=dls.length?dls.map(dl=>textOf(dl)):[raw];
      for(const part of parts)for(const m of part.matchAll(/([1-9])\s*=\s*([1-9])\s*=\s*([1-9])\s*([\d,]+)\s*円/g)){
        const key=[+m[1],+m[2],+m[3]].sort((a,b)=>a-b).join('-');if(!trio.some(x=>x.k===key))trio.push({k:key,pay:+m[4].replace(/,/g,'')})}}}
  // 文字の並びから（表の作りが違っても読めるように）。「3連複」の直後に組と金額が続くものだけ（賭式の切り替えの見出しは数えない）
  for(const m of textOf(sec).matchAll(/3連複\s*((?:[1-9]\s*=\s*[1-9]\s*=\s*[1-9]\s*[\d,]+\s*円\s*(?:[(（]\s*\d+\s*(?:人気)?\s*[)）])?\s*)+)/g)){raws.push(m[1]);
    for(const x of m[1].matchAll(/([1-9])\s*=\s*([1-9])\s*=\s*([1-9])\s*([\d,]+)\s*円/g)){const key=[+x[1],+x[2],+x[3]].sort((a,b)=>a-b).join('-');if(!trio.some(y=>y.k===key))trio.push({k:key,pay:+x[4].replace(/,/g,'')})}}
  const st3=textOf(sec).match(/3連複\s*[【\[]?\s*(未発売|返還|不成立|特払)/);if(st3)raws.push(st3[1]);
  const joined=raws.join(' '),trioState=trio.length?'paid':!raws.length?'none':/未発売/.test(joined)?'not_offered':/返還|返金|不成立/.test(joined)?'refund':/特払/.test(joined)?'special':'none';
  const w=page.match(/天候\s*[:：]?\s*(晴|曇|雨|雪)/),wind=page.match(/風速\s*[:：]?\s*(\d+(?:\.\d+)?)\s*m/);
  const ranked=finish.filter(f=>/^\d+$/.test(f.rank)),cancelled=/レース不成立|競走不成立|レース中止/.test(page)||(!trio.length&&isCancelled(html));
  // 確定：3連複の払戻（または返還・未発売）が出ていれば。着順が読めなくても、払戻が結果を決める
  const state=trioState!=='none'||cancelled?'確定':'待ち';
  // ほかの方式の払戻（7.0.0）：払戻の表の「見出し・次の欄」を並べた文字と、結果の欄の文字から拾う。着順と合わないときは使わない
  const line=all(root,x=>x.tag==='table'&&/refund/.test(String(x.attrs.class||''))).flatMap(t=>rows(t).map(r=>cells(r).map(textOf).join(' '))).join(' '),O=[1,2,3].map(r=>ranked.filter(f=>+f.rank===r)).every(x=>x.length===1)?[1,2,3].map(r=>+ranked.find(f=>+f.rank===r).n):[];let pays=haraiText(line);if(!pays.length)pays=haraiText(textOf(sec));
  if(trio.length===1&&!haraiOk(pays,O))pays=[];
  return {site:SITE,state,finish,trio,...(pays.length?{pays}:{}),trioState,cancelled,
    weather:w?{sky:w[1],wind:wind?+wind[1]:null}:null};
}
// 貼り付けと同じ形の「元のページ」の文字を作る（出走表の読み取り readCard と、票数・何日目の読み取りがそのまま使える）
export function sourceText(card,odds,url){
  const [y,m,d]=card.date.split('-').map(Number),gs=card.groups;
  const line=r=>[r.mark||'',r.n,r.name,pad(r.age??0),r.pref||'-',r.term??0,r.cls,r.style,r.gear.toFixed(2),r.score.toFixed(2),r.c1,r.c2,r.c3,r.c4,r.win,r.top2,r.top3,r.nige,r.makuri,r.sashi,r.marker,r.S,r.B].join('\t');
  const cardText=[card.venue+'競輪 出走表詳細('+card.round+'R '+y+'年'+m+'月'+d+'日 '+(card.dayLabel||'')+')',card.grade,
    '予想\t車番\t選手名\t年齢\t府県\t期別\t級班\t脚質\tギア倍数\t競走得点\t1着\t2着\t3着\t着外\t勝率\t2連対率\t3連対率\t逃\t捲\t差\tマ\tS\tB',
    ...card.riders.filter(r=>!r.scratched).flatMap(r=>[line(r),...(r.recent?.length?[r.recent.map(x=>'般'+x).join('')]:[])]),
    ...(gs?['周回予想',gs.map(g=>g.join('\t')).join('\t\t')]:[]),
    '（'+SITE+'から自動取得'+(card.close?'・投票締切 '+card.close.slice(11,16):'')+'）',url||''].join('\n');
  const oddsText=!odds?'':['3連複オッズ（'+SITE+'から自動取得'+(odds.at?'・'+odds.at.slice(5,16).replace('T',' ')+'現在':'')+'）',...(odds.votes!=null?['発売票数：'+odds.votes+'票']:[]),...odds.odds.map(o=>o.k+' '+o.odds)].join('\n');
  return {card:cardText,odds:oddsText};
}
