// 結果待ち専用。検索には公開のレース識別子だけを使う。ブラウザを開く明示操作まで通信しない。
import {el} from './parts.mjs';
const SOURCES=Object.freeze({
 keirin:{name:'競輪',domains:['keirin.jp','kdreams.jp']},
 fune:{name:'ボートレース',domains:['boatrace.jp']},
 auto:{name:'オートレース',domains:['autorace.jp']},
 keiba:{name:'中央競馬',domains:['jra.go.jp']},
 chihou:{name:'地方競馬',domains:['keiba.go.jp','keiba.rakuten.co.jp']}
});
// 公開検索画面・既存取得で使用している競艇公式結果のURL。ユーザーが開くリンクのみ。
const BOAT=['','桐生','戸田','江戸川','平和島','多摩川','浜名湖','蒲郡','常滑','津','三国','びわこ','住之江','尼崎','鳴門','丸亀','児島','宮島','徳山','下関','若松','芦屋','福岡','唐津','大村'];
const official=(sport,d,v,n)=>{
 if(sport==='fune'&&BOAT.indexOf(v)>0)return 'https://www.boatrace.jp/owpc/pc/race/raceresult?rno='+n+'&jcd='+String(BOAT.indexOf(v)).padStart(2,'0')+'&hd='+d.replace(/-/g,'');
 return {keirin:'https://www.keirin.jp/pc/search',fune:'https://www.boatrace.jp/owpc/pc/extra/data/download.html',auto:'https://autorace.jp/race_info/SearchRace/hamamatsu',keiba:'https://www.jra.go.jp/faq/pop02/1_6.html',chihou:'https://www.keiba.go.jp/'}[sport];
};
export function resultLookup(v,sport='keirin',now=Date.now()){
 const s=SOURCES[sport],d=String(v?.date||''),venue=String(v?.venue||'').normalize('NFKC'),no=Number(v?.round);
 if(!s||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d||!/^[-\p{L}\p{N} ()・ー]{1,40}$/u.test(venue)||!Number.isInteger(no)||no<1||no>12||v.id!==[d,v.venue,no].join('|')||!['結果待ち','払戻待ち'].includes(v.status))return null;
 const close=Date.parse(v.close||''),today=new Date(now+9*3600e3).toISOString().slice(0,10);
 if(d>today||Number.isFinite(close)&&close>now||!Number.isFinite(close)&&d===today)return null;
 const [y,m,a]=d.split('-').map(Number),query=[y+'年'+m+'月'+a+'日',venue,no+'R',s.name,'結果','払戻'].join(' ');
 const link=q=>'https://www.google.com/search?q='+encodeURIComponent(q);
 return {label:d+' '+venue+' '+no+'R',query,official:official(sport,d,venue,no),links:[...s.domains.map(domain=>({label:domain+'で検索',url:link('site:'+domain+' '+query)})),{label:'他の公開結果を検索',url:link(query)}]};
}
export function resultSearchBox(v,S,now){
 const q=resultLookup(v,S.sport||'keirin',now);if(!q)return null;
 const box=el('div','result-search');box.append(el('h4',null,'結果サイトを検索'),el('p','note',q.label+' の確定結果・払戻を検索します。検索結果だけでは記録を確定しません。'));
 const buttons=el('div','btns');for(const l of [{label:'公式結果・検索案内',url:q.official},...q.links]){const a=el('a','btn sub',l.label);a.href=l.url;a.target='_blank';a.rel='noopener noreferrer';buttons.append(a)}box.append(buttons);
 if(!S.sport)box.append(el('p','note','KEIRIN.JPの結果詳細をコピーして「手で貼って結果を入れる」から照合できます。'));
 return box;
}
