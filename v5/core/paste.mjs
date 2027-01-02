import {norm,ridersFrom,oddsFrom,key,lineupGroups} from './text.mjs';
import {canonVenue} from './venues.mjs';
const title=/^\s*([^\s()]+?)競輪\s+(出走表|オッズ表)詳細\s*\(\s*(\d{1,2})R\s*[-－]?\s*(\d{4})年(\d{1,2})月(\d{1,2})日/gm;
const pad=n=>String(n).padStart(2,'0');
const compact=s=>s.replace(/\s/g,'');
// 選手名の照合。チャリロトは長い名前を5文字で切る（例：八日市屋浩）。結果表（KEIRIN.JP）は全部書く（八日市屋浩之）。
// 同じ名前か、短い方が4文字以上で長い方の頭と一致すれば同じ選手とみなす（車番・場・日・Rも一致が条件）。
export const sameName=(a,b)=>{a=compact(a||'');b=compact(b||'');if(a===b)return true;const [s,l]=a.length<b.length?[a,b]:[b,a];return s.length>=4&&l.startsWith(s)};
export function splitPages(raw){
  const s=norm(raw).replace(/\r/g,''),heads=[...s.matchAll(title)];
  if(!heads.length)throw Error('チャリロトの出走表・オッズ表の詳細画面を全コピーしてください。');
  return heads.map(([_,venue0,kind,r,y,m,d],i)=>{
    const venue=canonVenue(venue0);
    const date=y+'-'+pad(m)+'-'+pad(d),round=Number(r);
    if(round<1||round>12||!Number.isFinite(Date.parse(date+'T12:00Z'))||new Date(date+'T12:00Z').toISOString().slice(0,10)!==date)throw Error('開催日・レース番号を読み取れません。');
    const body=s.slice(heads[i].index,heads[i+1]?.index).split(/競輪場一覧マップ|Copyright ©/)[0].trim();
    return {id:[date,venue,round].join('|'),venue,round,date,kind,body};
  });
}
export function parseCard(body){
  const lines=body.split(/\n/),roster=[];
  for(const line of lines){
    const m=line.trim().match(/^(?:[○◎▲△×注☆★]\s*)?(?:[1-6]\s+)?([1-9])\s+([^\d\t]+?)\s+\d{2}\s+[^\s]+\s+\d{1,3}\s+(SS|[SAL][123])\s+\S+\s+[1-9]\.\d+(?:\s+[1-9]\.\d+)?\s+(0\.00|\d{2,3}(?:\.\d+)?)\s+((?:\d+\s+){4})(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s|$)/);
    if(!m){
      const row=line.trim().match(/^(?:[○◎▲△×注☆★]\s*)?(?:[1-6]\s+)?([1-9])\s+[^\d\t]+?\s+\d{2}\s+[^\s]+\s+\d{1,3}\s+(?:SS|[SAL][123])\s+/);
      if(row)throw Error('出走表の'+row[1]+'番車のギア倍数・競走得点・成績を確認できません。出走表を再度全コピーしてください。');
    }
    if(!m){
      const suspect=line.trim().match(/^(?:[○◎▲△×注☆★]\s*)?(?:[1-6]\s+)?([1-9])\s+[^\d\t]+?\s+\d{2}\s+\S+\s+\d{1,3}\s+/);
      if(suspect)throw Error('出走表の'+suspect[1]+'番車の級班・脚質などの列を確認できません。');
      continue;
    }
    // 欠車：選手名の後ろに「（取消）」「（欠車）」が付く。名前から外し、欠車として覚える（オッズ表ではこの車番の組が0になる）
    const scratched=/[（(]\s*(?:取消|欠車)\s*[)）]/.test(m[2]);
    const n=+m[1],name=compact(m[2].replace(/[（(]\s*(?:取消|欠車)\s*[)）]/g,'')),rates=m.slice(6,9);
    if(roster.some(r=>r.n===n))throw Error('出走表の'+n+'番車が重複しています。対象レースを1回だけコピーしてください。');
    const noStarts=m[4]==='0.00';
    if(!name||!Number.isFinite(+m[4])||(!noStarts&&+m[4]<=0))throw Error('出走表の'+n+'番車の選手名・競走得点を確認してください。');
    const counts=m[5].trim().split(/\s+/).map(Number),total=counts.reduce((a,b)=>a+b,0);
    // Chariloto can show 0.00 with no recorded starts. Never infer a
    // missing score from a shifted integer zero in the finish counts.
    if(noStarts){
      const stats=line.trim().slice(m[0].search(/\s0\.00(?=\s)/)+1);
      const trailing=line.trim().slice(m[0].length).trim();
      // Full rows have six more numbers (逃・捲・差・マ・S・B).
      const extra=trailing.match(/^\d+(?:\s+\d+)*(?=\s|$)/)?.[0]||'';
      const missingCell=/\t *\t/.test(stats.match(/^[\d.\t ]*/)[0].trim());
      // 得点0.00でも、着外だけの出走（落車・失格など）はある。1〜3着が0回で、率がすべて0なら正しい行とみなす。
      if(counts.slice(0,3).some(c=>c!==0)||rates.some(x=>+x!==0)||missingCell||
         (extra&&!/^0+(?:\s+0+){5}$/.test(extra))){
        throw Error('出走表の'+n+'番車は競走得点0.00と直近成績が一致しません。成績欄の欠落や列ずれを確認してください。');
      }
    }
    let cumulative=0;
    if(!Number.isSafeInteger(total)||rates.some((value,i)=>{
      cumulative+=counts[i];
      return +value>100||(i>0&&+value<+rates[i-1])||Math.abs(+value-(total?100*cumulative/total:0))>1;
    }))throw Error('出走表の'+n+'番車の着数と勝率・連対率が一致しません。成績欄の欠落や列ずれを確認してください。');
    roster.push({n,name,category:m[3],score:m[4],rates,scratched});
  }
  const groups=lineupGroups(body);
  if(groups&&groups.flat().every(n=>/^[1-9]$/.test(n))){
    const missing=groups.flat().filter(n=>!roster.some(r=>r.n===+n));
    if(missing.length)throw Error('周回予想にある'+missing.join('・')+'番車を出走表から読み取れません。出走表を確認してください。');
    const seen=new Set();
    for(const n of groups.flat()){
      if(seen.has(n))throw Error('周回予想で'+n+'番車が重複しています。');
      seen.add(n);
    }
    const absent=roster.filter(r=>!seen.has(String(r.n)));
    if(absent.length)throw Error('周回予想で'+absent.map(r=>r.n).join('・')+'番車を確認できません。');
  }
  if(roster.length<5||roster.length>9)throw Error('出走表から読み取れた選手は'+roster.length+'人です。5〜9車の出走表全体を確認してください。');
  const grouped=groups?.length>1&&groups.flat().length===roster.length&&new Set(groups.flat()).size===roster.length&&roster.every(r=>groups.flat().includes(String(r.n)));
  const active=roster.filter(r=>!r.scratched),scratched=roster.filter(r=>r.scratched).map(r=>({n:r.n,name:r.name}));
  if(active.length<5)throw Error('欠車（'+scratched.map(r=>r.n+'番').join('・')+'）で出走が'+active.length+'車になったため、予想できません（5〜9車が対象）。');
  const rawRiders=active.map(r=>[r.n,r.name,r.score,...r.rates,grouped?1+groups.findIndex(g=>g.includes(String(r.n))):'-'].join(' ')).join('\n');
  return {riders:ridersFrom(rawRiders),rawRiders,scratched,div:active.every(r=>r.category==='L1')?'ガールズ':active.every(r=>!r.category.startsWith('L'))?'男子':(()=>{throw Error('種別が混在しています。')})()};
}
export function parseOdds(body,riders,scratched=[]){
  const marker=body.match(/^\s*3連複\s*\n(?:\s*発売票数[^\n]*\n)?/m);
  if(!marker)throw Error('チャリロトの3連複オッズ表を全コピーしてください。');
  const lines=body.slice(marker.index+marker[0].length).split(/\n/).map(x=>x.trim()).filter(Boolean);
  // 発売前はオッズが空（「表示するデータがありません」）。見出し欠落と誤表示しない。
  if(/^表示するデータがありません/.test(lines[0]||''))throw Error('オッズがまだ出ていません（発売前）。発売が始まってから、オッズ表をもう一度貼り付けてください。');
  // 欠車の車番も、オッズ表の並びには見出しとして残る。欠車を含む組（オッズ0）は読み飛ばす。
  const out=new Set(scratched.map(r=>r.n)),everyone=[...riders,...scratched];
  const nums=everyone.map(r=>r.n).sort((a,b)=>a-b);
  for(const line of lines){
    const header=line.match(/^([1-9])\s+([^\d\s].*)$/);
    if(header&&/\p{L}/u.test(header[2])&&!nums.includes(+header[1]))
      throw Error('オッズ表にある'+header[1]+'番車が出走表にありません。出走表の行を確認してください。');
  }
  let pos=0;
  function heading(n){
    const m=lines[pos++]?.match(/^([1-9])\s+(.+)$/);
    const rider=everyone.find(r=>r.n===n);
    if(!m||+m[1]!==n)throw Error('オッズ表の'+n+'番車（'+rider.name+'）の見出しが欠落、または順序が異なります。');
    if(compact(m[2])!==rider.name)throw Error('オッズ表と出走表の'+n+'番車の選手名が一致しません。開催日とレース番号を確認してください。');
  }
  const rows=[];
  for(let i=0;i<nums.length-2;i++){
    heading(nums[i]);
    for(let j=i+1;j<nums.length-1;j++){
      heading(nums[j]);
      for(let k=j+1;k<nums.length;k++){
        const parts=(lines[pos++]||'').split(/\s+/);
        const value=parts.length===2?parts[1]:lines[pos++];
        const gone=out.has(nums[i])||out.has(nums[j])||out.has(nums[k]);
        if(parts.length>2||parts[0]!==String(nums[k])||!/^\d+(?:\.\d+)?$/.test(value||'')||!Number.isFinite(+value)||(!gone&&+value<1))throw Error('3連複 '+[nums[i],nums[j],nums[k]].join('-')+' のオッズを読み取れません。オッズ表を再度全コピーしてください。');
        if(!gone)rows.push([nums[i],nums[j],nums[k]].join('-')+' '+value);
      }
    }
  }
  // サイト末尾の最後の2選手は見出しのみ。
  for(const n of nums.slice(-2))if(lines[pos]?.match(/^([1-9])\s+(.+)$/))heading(n);
  if(lines[pos]&&/^\d/.test(lines[pos]))throw Error('余分なオッズ行があります。');
  const rawOdds=rows.join('\n');return {rawOdds,odds:oddsFrom(rawOdds,riders)};
}
// market：オッズ表のページ。null なら、出走表だけで読む（7.11.0、競輪。オッズは使わない）
export function readRace(card,market,at,midashi=''){
  const nashi=!market;if(nashi)market={id:card.id,body:midashi};if(card.id!==market.id)throw Error('出走表とオッズ表のレースが異なります。');
  let data,prices;
  try{data=parseCard(card.body);prices=nashi?{odds:[],rawOdds:''}:parseOdds(market.body,data.riders,data.scratched)}
  catch(error){throw Error(card.date.slice(5).replace('-','/')+' '+card.venue+' '+card.round+'R　'+error.message)}
  const gradeMatches=[...new Set((card.body+'\n'+market.body).split('\n').filter(l=>l.includes(card.venue)&&l.includes('年')&&l.includes('日')&&new RegExp('\\b'+card.round+'R\\b').test(l)).flatMap(l=>l.match(/\b(?:GP|G(?:III|II|I|[123])|F(?:II|I|[12]))\b/g)||[]))];
  if(gradeMatches.length!==1&&!(nashi&&!gradeMatches.length))throw Error('対象レースのグレードを特定できません。');
  const grade=(gradeMatches[0]||'').replace(/\d/,d=>['','I','II','III'][+d]);
  const clock=(card.body+'\n'+market.body).match(/(?:発売|投票)?締(?:め)?切(?:り)?(?:予定|時刻|時間)?\s*[:：]?\s*(\d{1,2}:\d{2})/);
  const close=clock?card.date+'T'+clock[1].padStart(5,'0')+':00+09:00':null;
  if(clock&&!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(clock[1]))throw Error('締切時刻を確認できません。');
  if((close&&Date.parse(at)>=Date.parse(close))||new Date(Date.parse(at)+9*3600000).toISOString().slice(0,10)>card.date)throw Error('締切済みまたは過去開催のため事前記録に加えません。');
  const weatherInfo=(card.body+'\n'+market.body).match(/(?:天候|天気)\s*[:：]?\s*(晴|曇|雨|雪)(?:れ|り)?(?:[\s:：・/]+風速\s*[:：]?\s*(\d+(?:\.\d+)?)\s*m)?/);
  return {...data,...prices,id:card.id,venue:card.venue,date:card.date,round:card.round,grade,at,close,weather:weatherInfo?.[1]||'不明',wind:weatherInfo?.[2]?+weatherInfo[2]:null,sourcePages:{card:card.body,odds:nashi?'':market.body}};
}
export function officialResult(raw,history,at){
  // その組があるか：出走した選手の番号で確かめる（7.11.0。前はオッズの一覧で見ていたので、オッズの無いレースの結果を貼れなかった）
  let race=null;const ari=k=>{const c=String(k).split('-').map(Number);return race.odds?.length?race.odds.some(o=>o.k===k):c.length===3&&new Set(c).size===3&&c.every(n=>race.riders.some(r=>+r.n===n)&&!(race.scratched||[]).some(r=>+r.n===n))};
  const s=norm(raw).replace(/\r/g,''),head=s.match(/^\s*([^\s]+?)競輪場\s+(GP|G(?:III|II|I|[123])|F(?:II|I|[12]))\b/m);
  const races=[...s.matchAll(/^\s*(\d{1,2})R\s+[^\n]*?発売締切\s+(\d{1,2}:\d\d)\s+発走予定/gm)];
  const block=s.match(/(?:■\s*)?払戻金\s*(\d{4})\/(\d{1,2})\/(\d{1,2})[^\n]*\n([\s\S]*?)(?=■\s*着順|$)/),stamp=s.match(/払戻金\s*\d{4}\/\d{1,2}\/\d{1,2}\s+(\d{1,2}):(\d{2})/);
  if(!head||races.length!==1||!block||[...s.matchAll(/払戻金\s*\d{4}\//g)].length!==1)throw Error('KEIRIN.JPの対象レースの結果詳細を全コピーしてください。');
  const standings=s.split(/■\s*着順/)[1]||'';
  const placed=[...standings.matchAll(/^\s*(\d|失|棄|欠)\s+(\d)\s+([^\d\t\n]+?)\s+\d{2}\s/gm)];
  const updated=block[1]+'-'+pad(block[2])+'-'+pad(block[3]);
  const grade=head[2].replace(/\d/,d=>['','I','II','III'][+d]);
  // 夜のレースは払戻金の更新が日付をまたぐ（21:50発走 → 翌0:08更新）。更新の時刻が締切の時刻より前なら、レースは前日（6.5.2）
  const prev=new Date(Date.parse(updated+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  const night=stamp&&pad(stamp[1])+':'+stamp[2]<races[0][2].padStart(5,'0');
  const dates=night?[prev,updated]:[updated,prev];
  const hv=canonVenue(head[1]);
  // 同じレースは「日・競輪場・レース番号・選手」で決まる（6.10.4：グレードの書き方の違いで照合できないことがあったため、グレードは比べない）
  const fits=(r,d)=>r.venue===hv&&r.round===+races[0][1]&&r.date===d&&
    placed.every(m=>[...r.riders,...(r.scratched||[])].some(p=>p.n===+m[2]&&sameName(p.name,m[3])));
  const candidates=history.filter(r=>fits(r,dates[0])).length?history.filter(r=>fits(r,dates[0])):history.filter(r=>fits(r,dates[1]));
  if(candidates.length!==1){
    // どこが合わないかを伝える（予想していないレースか、選手名が合わないか）
    const near=d=>history.filter(r=>r.venue===hv&&r.round===+races[0][1]&&r.date===d);
    const day=near(dates[0]).length||!near(dates[1]).length?dates[0]:dates[1],same=near(day);
    const label=day.slice(5).replace('-','/')+' '+hv+' '+races[0][1]+'R';
    if(!same.length)throw Error(label+'は予想の記録がないため、照合できません（予想の記録があるレースだけ照合できます）。');
    if(candidates.length>1)throw Error(label+'に合う記録が複数あるため、照合できません。');
    const bad=placed.filter(m=>![...same[0].riders,...(same[0].scratched||[])].some(p=>p.n===+m[2]&&sameName(p.name,m[3]))).map(m=>m[2]+'番 '+compact(m[3]));
    throw Error(label+'の選手名が予想の記録と合いません（'+bad.join('・')+'）。');
  }
  race=candidates[0];const close=race.date+'T'+races[0][2].padStart(5,'0')+':00+09:00';
  if(!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(races[0][2])||!Number.isFinite(Date.parse(at)))throw Error('照合日時・公式締切を確認できません。');
  if(Date.parse(at)<Date.parse(close))throw Error('公式締切前です。');
  const trio=block[4].match(/(?:^|\n)\s*(?:3連複|3連勝複式)\s*([\s\S]*?)(?=\n\s*(?:[23](?:枠|車|連)|ワイド|■)|$)/);
  const pays=[...(trio?.[1]||'').matchAll(/([1-9]\s*[-=]\s*[1-9]\s*[-=]\s*[1-9])\s+(\d+)\s*円/g)];
  // 同着：3連複の払戻が2つ以上あれば、どれも的中（同着）として記録する。返還・不成立・中止は対象外。
  // 欠車があるレースは、欠車の車番を含む車券だけが返還になる（レースは成立）。払戻が1つあれば、ふつうに照合する。
  const text=block[4]+'\n'+standings.split('操作ガイド')[0],refund=/不成立|中止/.test(text)||(/返還/.test(text)&&!(race.scratched?.length&&pays.length===1));
  const ranks=placed.map(m=>m[1]).filter(n=>/^\d$/.test(n)),tie=new Set(ranks).size<ranks.length;
  const top3=[...new Set(placed.filter(m=>/^\d$/.test(m[1])&&+m[1]<=3).map(m=>+m[2]))].sort((a,b)=>a-b);
  const deadheat=!refund&&pays.length>1;
  // 2着や3着の同着でも、3着内がちょうど3車で払戻が1つなら、ふつうの的中と同じ
  const tieButOne=!refund&&tie&&pays.length===1&&top3.length===3&&top3.join('-')===key(pays[0][1]);
  const empty=/■\s*着順/.test(s)&&/^(?:着\s+車番\s+選手名[^\n]*)?$/.test(standings.split('操作ガイド')[0].trim());
  // 3連単の払戻（着順が空欄のときの照合に使う）
  const orderedTri=[...((block[4].match(/(?:^|\n)\s*3連単\s*([\s\S]*?)(?=\n\s*(?:[23](?:枠|車|連)|ワイド|■)|$)/)?.[1])||'').matchAll(/([1-9]\s*[-ー]\s*[1-9]\s*[-ー]\s*[1-9])\s+[\d,]+\s*円/g)];
  if(deadheat){
    // 着順が空欄（ページの着順表がまだ出ていない・コピーに入らなかった）のときは、3連単の払戻の組と3連複の払戻の組が一致するかで照合する（6.3.2）
    const triKeys=new Set(orderedTri.map(m=>key(m[1])));
    for(const p of pays){const k=key(p[1]),nums=k.split('-').map(Number);
      const okOrder=empty?triKeys.has(k):nums.every(n=>top3.includes(n));
      if(!ari(k)||!Number.isSafeInteger(+p[2])||+p[2]<100||!okOrder)
        throw Error('同着の3連複（'+k+'）を'+(empty?'3連単の払戻':'着順')+'と照合できません。結果表全体を貼り付けてください。');}
    if(empty&&triKeys.size!==new Set(pays.map(p=>key(p[1]))).size)throw Error('着順が空欄で、同着の3連複と3連単の払戻の組が一致しません。払戻金の掲載内容を確認してください。');
  }
  // 着順が空欄で3連複の払戻が1つ：3連単の払戻の組（1着同着なら2つ以上）がすべて3連複と同じ3車なら、ふつうの結果として照合する（6.10.4）
  const triSet=new Set(orderedTri.map(m=>key(m[1]))),triNone=/(?:^|\n)\s*3連単\s*[【\[]?\s*未発売/.test(block[4]);
  const emptyOk=empty&&!refund&&pays.length===1&&((orderedTri.length>=1&&triSet.size===1&&triSet.has(key(pays[0][1])))||(!orderedTri.length&&triNone));
  const special=refund||(!deadheat&&!tieButOne&&!emptyOk&&(tie||/同着/.test(text)));
  if(!special&&!deadheat&&pays.length!==1)throw Error('3連複の確定払戻を確認できません。');
  if(!special&&!deadheat){
    const winning=key(pays[0][1]);
    if(!ari(winning)||!Number.isSafeInteger(+pays[0][2])||+pays[0][2]<100)
      throw Error('3連複の車番または払戻金額を確認できません。');
    if(empty){
      // 前は3連単の払戻が1つだけのときしか照合できず、金額の「,」（19,820円）も読めなかった（6.10.4）
      if(!emptyOk)throw Error('着順が空欄で、3連単と3連複の照合ができません。払戻金の掲載内容を確認してください。');
    }else{
      const top=tieButOne?top3.map(String):[1,2,3].map(rank=>placed.find(m=>+m[1]===rank)?.[2]);
      if(top.includes(undefined)||new Set(top).size!==3)
        throw Error('着順の1〜3着を読み取れません。着順を含む結果表全体を貼り付けてください。');
      if(top.sort().join('-')!==winning)
        throw Error('着順の上位3車 '+top.join('-')+' と3連複 '+winning+' が異なるため記録を保留しました。');
    }
  }
  // 締切後の取込：最初に貼った予想が締切後なら対象外。貼り直しが締切後でも、締切前の予想が残っていればそれを数える（システム側で選ぶ）。
  const first=race.versions?.length?race.versions[0].at:race.at;
  const late=Date.parse(first)>=Math.min(Date.parse(close),race.close?Date.parse(race.close):Infinity);
  const weather=s.match(/■\s*天候\s*([^\s:]+)\s*:\s*風速\s*([0-9.]+)m/);
  const result={at,officialClose:close,finish:placed.map(m=>({rank:m[1],n:+m[2]})),
    observedWeather:weather?{sky:weather[1],wind:+weather[2]}:null,raw:s.slice(block.index).split('操作ガイド/ヘルプ')[0].trim(),
    kind:late||special?'excluded':deadheat?'deadheat':'normal',reason:late?'締切後の取込':special?(refund?'返還・中止等':'同着・返還等'):deadheat?'同着':null};
  if(result.kind==='normal'){result.k=key(pays[0][1]);result.pay=+pays[0][2];if(empty)result.basis='payouts'}
  if(result.kind==='deadheat'){result.wins=pays.map(p=>({k:key(p[1]),pay:+p[2]}));if(empty)result.basis='payouts'}
  return {race,close,result};
}

export function resultPages(raw){
  const s=norm(raw).replaceAll('\r','');
  const count=[...s.matchAll(/払戻金\s*\d{4}\//g)].length;
  if(count<=1)return [raw];
  const heads=[...s.matchAll(/^[^\S\n]*[^\s]+?競輪場\s+(?:GP|G(?:III|II|I|[123])|F(?:II|I|[12]))\b/gm)];
  if(heads.length!==count)throw Error('結果表の開催場と払戻欄の数が異なります。各レースの結果詳細を確認してください。');
  return heads.map((h,i)=>s.slice(h.index,heads[i+1]?.index));
}
