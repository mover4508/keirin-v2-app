// 試験用のオッズの欄（6.17.0）：スマホ向けのページと同じ作りで、3連単（1着ごとの表）と3連複を作る。値は作りもの
export const combos=cars=>{const out=[];for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++)for(let k=j+1;k<cars.length;k++)out.push([cars[i],cars[j],cars[k]]);return out};
// strength：車番ごとの強さ。3連単の確率は、強さの順位ロジットから作る（控除率25%）
export const tanProb=(s,a,b,c)=>{const Z=Object.values(s).reduce((x,y)=>x+y,0);return s[a]/Z*s[b]/(Z-s[a])*s[c]/(Z-s[a]-s[b])};
export const tanOdds=(s,a,b,c)=>Math.min(9999.9,Math.max(1,Math.floor(10*.75/tanProb(s,a,b,c))/10));
export function tanSection(s,{votes=200000,drop=null,cols=4}={}){
  const cars=Object.keys(s).map(Number).sort((a,b)=>a-b),td=(a,b,c)=>'<td><span>'+(drop===a+'>'+b+'>'+c?'':tanOdds(s,a,b,c).toFixed(1))+'</span></td>';
  const table=a=>{const o=cars.filter(n=>n!==a);let h='<table class="odds_table b5">';
    for(let g=0;g<o.length;g+=cols){const part=o.slice(g,g+cols);h+='<tr>'+(g?'':'<th rowspan="12" class="num_'+a+'">'+a+'</th>')+part.map(b=>'<th colspan="2" class="num_'+b+' num_header">'+b+'</th>').join('')+'</tr>';
      for(let i=0;i<o.length-1;i++)h+='<tr>'+part.map(b=>{const c=o.filter(n=>n!==b)[i];return '<th class="num_'+b+'">'+c+'</th>'+td(a,b,c)}).join('')+'</tr>'}
    return h+'</table>'};
  return '<dl class="number none" id="JS_ODDSNUMBER_3rentan"><dt>発売票数</dt><dd>'+votes.toLocaleString('ja-JP')+'</dd></dl><div class="odds_contents none" id="JS_ODDSCONTENTS_3rentan"><div class="odds_table_wrapper" id="RENTAN">'+cars.map(table).join('')+'</div><div class="oddspop_table_wrapper none"><table><tr><th>1</th><td><span class="num">'+cars.slice(0,3).join('-')+'</span><span class="odds">6.3</span></td></tr></table></div></div>';
}
// 3連複の欄。price(k)＝オッズ
export const trioSection=(cars,price,votes=20000)=>'<dl class="number none" id="JS_ODDSNUMBER_3renhuku"><dt>発売票数</dt><dd>'+votes.toLocaleString('ja-JP')+'</dd></dl><div class="odds_contents" id="JS_ODDSCONTENTS_3renhuku"><table class="odds_table pop">'+combos(cars).map((c,i)=>'<tr><td class="rank">'+(i+1)+'</td><td class="num">'+c.join('=')+'</td><td class="odds">'+price(c.join('-')).toFixed(1)+'</td></tr>').join('')+'</table></div>';
// パソコン向けの3連単：1着ごとの表。行が3着・列が2着、同じ車は空欄、右端にも車番
export function tanGridPage(s){
  const cars=Object.keys(s).map(Number).sort((a,b)=>a-b);
  return '<html><body><div class="odds_header"><div class="status">3連単 発売票数 269,621票</div></div>'+cars.map(a=>{const o=cars.filter(n=>n!==a);
    return '<table class="odds_table"><tr><th colspan="'+(o.length+2)+'">'+a+'選手 太郎【香川 86期】</th></tr><tr><th></th>'+o.map(b=>'<th>選手'+'壱弐参四五六七八九'[b-1]+' 群馬 83期</th>').join('')+'<th></th></tr>'+o.map(c=>'<tr><th>'+c+'</th>'+o.map(b=>'<td>'+(b===c?'':tanOdds(s,a,b,c).toFixed(1))+'</td>').join('')+'<th>'+c+'</th></tr>').join('')+'</table>'}).join('')+'</body></html>';
}
