// 貼り付けた文字の読み取り（チャリロトの出走表・オッズ表、KEIRIN.JPの結果表）。
// Ver.4.22.0 で検証済みの読み取り部品を、そのまま引き継いでいる（予想の仕組みとは独立）。
export const norm=s=>String(s).normalize('NFKC').replace(/[,，](?=\d{3}(?:\D|$))/g,'');
export function key(s){
  const m=norm(s).trim().match(/^([1-9])\s*[-=―－ー]\s*([1-9])\s*[-=―－ー]\s*([1-9])$/);
  if(!m || new Set(m.slice(1)).size!==3)throw Error('異なる車番3つを 1-2-3 の形で入力してください。');
  return m.slice(1).sort().join('-');
}
export function ridersFrom(text){
  let rows=norm(text).trim().split(/\n/).map(v=>v.trim()).filter(Boolean);
  const header=rows.findIndex(row=>row.includes('車番')&&row.includes('得点'));
  if(header>=0){
    const cols=rows[header].split(/\t| {2,}/).map(x=>x.trim());
    const idx=[/^車番$/, /選手名|氏名/, /得点/, /^勝率/, /2連対率|二連対率/, /3連対率|三連対率/, /ライン番号/].map(re=>cols.findIndex(c=>re.test(c)));
    if(idx.slice(0,3).some(i=>i<0))throw Error('表見出しの車番・選手名・競走得点を識別できません。');
    rows=rows.slice(header+1).map(row=>row.split(/\t| {2,}/).map(v=>v.trim())).filter(c=>/^[1-9]$/.test(c[idx[0]])).map(c=>idx.map((i,j)=>j===1?(c[i]||'').replace(/\s/g,''):(c[i]||'-').replace(/%$/,'')).join(' '));
  }
  const riders=rows.map(line=>{
    const [n,name,score,...extra]=line.split(/[\s,]+/);
    const noStarts=score==='0.00'&&extra.length>=3&&extra.slice(0,3).every(v=>/^0+(?:\.0+)?$/.test(v));
    if(!/^[1-9]$/.test(n)||!name||!Number.isFinite(Number(score))||(!noStarts&&+score<=0)||extra.length>4) throw Error('出走表を確認してください。行の形式は「車番 氏名 得点 勝率 連対率 三連対率 ライン番号」です。率・ラインは省略できます。');
    const [win,top2,top3,team]=extra.map(v=>v==='-'?null:Number(v));
    if([win,top2,top3].some(v=>v!=null&&(!Number.isFinite(v)||v<0||v>100))||team!=null&&(!Number.isInteger(team)||team<1||team>9))throw Error('率は0〜100、ライン番号は1〜9です。');
    // Unknown observations are neutral in features() and do not shift
    // percentiles for riders whose stats are observed, including real zeros.
    if(noStarts)return {n:+n,name,score:null,win:null,top2:null,top3:null,team};
    return {n:+n,name,score:+score,win,top2,top3,team};
  });
  if(riders.length<5||riders.length>9||new Set(riders.map(r=>r.n)).size!==riders.length)throw Error('出走表は重複のない5〜9車が必要です。');
  return riders;
}
export function oddsFrom(text,riders){
  const nums=new Set(riders.map(r=>r.n)), seen=new Set();
  const odds=norm(text).trim().split(/\n/).filter(l=>l.trim()).map(l=>{
    const m=l.trim().match(/^([1-9]\s*[-=―ー]\s*[1-9]\s*[-=―ー]\s*[1-9])[\s,]+(\d+(?:\.\d+)?)\s*倍?$/);
    if(!m)throw Error('オッズは1行に「1-2-3 12.5」と入力してください。');
    const k=key(m[1]); if(seen.has(k)||k.split('-').some(v=>!nums.has(+v))||+m[2]<1||!Number.isFinite(+m[2]))throw Error('オッズの車番・重複・倍率を確認してください。');
    seen.add(k);return {k,odds:+m[2]};
  });
  const n=nums.size, need=n*(n-1)*(n-2)/6;
  if(odds.length!==need)throw Error('全組のオッズが必要です。現在 '+odds.length+' / '+need+' 組');
  return odds.sort((a,b)=>a.k.localeCompare(b.k));
}
// 周回予想の並び（ライン）。1行目は、空いた欄（タブ2つ以上・空白2つ以上）で区切ったまとまりがライン。
// 2行目以降（競りなどで下の段に並ぶ車）は、まとまりごとに別のラインとして加える（6.5.1：12/17 四日市4Rで2段だった）。
// 数字（1〜9）とタブ・空白だけの行が続く間を読む。
export function lineupGroups(body){
  const lines=String(body).split('\n'),i=lines.findIndex(l=>/^\s*周回予想/.test(l));
  if(i<0)return null;
  const rows=[];
  for(let k=i+1;k<lines.length;k++){const l=lines[k];if(!/\d/.test(l)||!/^[\s1-9]+$/.test(l))break;rows.push(l)}
  if(!rows.length)return null;
  const groups=[];
  for(const row of rows)for(const g of row.trim().split(/\t{2,}| {2,}/)){const x=g.trim().split(/\s+/).filter(Boolean);if(x.length)groups.push(x)}
  return groups.length?groups:null;
}
