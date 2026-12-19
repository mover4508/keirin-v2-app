// 小さなHTMLの読み取り（6.9.0）。ページの木を作り、class や見出しの文字で探す。外の部品は使わない。
// 自動取得（Kドリームス）のページを読むためのもの。閉じ忘れのある書き方（td・tr・li・p など）も、ふつうのブラウザに近い形で閉じる。
const VOID=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
const RAW=new Set(['script','style','noscript','template']);
// 開く要素 → それより前に閉じる要素（ブラウザと同じく、閉じ忘れを補う）
const CLOSES={li:['li'],dt:['dt','dd'],dd:['dt','dd'],tr:['tr','td','th'],td:['td','th'],th:['td','th'],p:['p'],option:['option'],
  thead:['thead','tbody','tfoot','tr','td','th'],tbody:['thead','tbody','tfoot','tr','td','th'],tfoot:['thead','tbody','tr','td','th']};
// 閉じ忘れを補うとき、この要素より外へはさかのぼらない
const SCOPE={li:['ul','ol'],dt:['dl'],dd:['dl'],tr:['table'],td:['table','tr'],th:['table','tr'],thead:['table'],tbody:['table'],tfoot:['table'],option:['select'],p:['div','td','th','li','table','body']};
const ENT={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',yen:'¥',copy:'©',times:'×',minus:'−',ndash:'–',mdash:'—',larr:'←',rarr:'→'};
export const decode=s=>String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(m,e)=>{
  if(e[0]==='#'){const c=e[1]==='x'||e[1]==='X'?parseInt(e.slice(2),16):parseInt(e.slice(1),10);return Number.isFinite(c)&&c>0&&c<0x110000?String.fromCodePoint(c):m}
  return ENT[e.toLowerCase()]??m});
function attrsOf(s){
  const a={};for(const m of s.matchAll(/([^\s=\/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g))a[m[1].toLowerCase()]=decode(m[2]??m[3]??m[4]??'');
  return a;
}
export function parse(html){
  const root={tag:'#root',attrs:{},children:[],parent:null},stack=[root],s=String(html);
  const top=()=>stack[stack.length-1];
  const re=/<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\?[^>]*>|<\/\s*([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  let last=0,m;
  const addText=t=>{if(t)top().children.push(decode(t))};
  while((m=re.exec(s))){
    addText(s.slice(last,m.index));last=re.lastIndex;
    if(m[1]){ // 閉じる
      const tag=m[1].toLowerCase();
      for(let i=stack.length-1;i>0;i--){if(stack[i].tag===tag){stack.length=i;break}if(SCOPE.tr.includes(stack[i].tag)&&tag!=='table'&&['tr','td','th','tbody','thead','tfoot'].includes(tag))break}
      continue;
    }
    if(!m[2])continue; // 注記・宣言
    const tag=m[2].toLowerCase(),attrs=attrsOf(m[3]||'');
    if(CLOSES[tag]){
      let cut=-1;for(let i=stack.length-1;i>0;i--){const t=stack[i].tag;if((SCOPE[tag]||[]).includes(t))break;if(CLOSES[tag].includes(t))cut=i}
      if(cut>0)stack.length=cut;
    }
    const node={tag,attrs,children:[],parent:top()};top().children.push(node);
    if(RAW.has(tag)){const end=s.toLowerCase().indexOf('</'+tag,last);const stop=end<0?s.length:end;node.children.push(s.slice(last,stop));
      const close=end<0?s.length:s.indexOf('>',end);last=re.lastIndex=close<0?s.length:close+1;continue}
    if(!VOID.has(tag)&&!/\/\s*$/.test(m[3]||''))stack.push(node);
  }
  addText(s.slice(last));
  return root;
}
export const isEl=n=>n&&typeof n==='object';
export const classes=n=>isEl(n)?String(n.attrs.class||'').split(/\s+/).filter(Boolean):[];
export const hasClass=(n,c)=>classes(n).includes(c);
// 子孫を順にたどる
export function all(n,pred){const out=[];const walk=x=>{for(const c of x.children||[])if(isEl(c)){if(pred(c))out.push(c);if(!RAW.has(c.tag))walk(c)}};walk(n);return out}
export const find=(n,pred)=>all(n,pred)[0]||null;
export const byTag=(n,tag)=>all(n,x=>x.tag===tag);
export const byClass=(n,c,tag)=>all(n,x=>hasClass(x,c)&&(!tag||x.tag===tag));
export const kids=(n,tag)=>(n?.children||[]).filter(c=>isEl(c)&&(!tag||(Array.isArray(tag)?tag.includes(c.tag):c.tag===tag)));
// 表の行：入れ子の表の行は含めない
export function rows(table){const out=[];const walk=x=>{for(const c of kids(x)){if(c.tag==='tr')out.push(c);else if(c.tag!=='table')walk(c)}};walk(table);return out}
export const cells=tr=>kids(tr,['td','th']);
// 見える文字（画像の代わりの文字＝alt も含める）。ブロックの切れ目と <br> は空白にする
const BLOCK=new Set(['p','div','li','tr','td','th','dt','dd','h1','h2','h3','h4','h5','h6','table','ul','ol','dl','section','article','header','footer','br','span']);
export function text(n){
  if(n==null)return '';if(!isEl(n))return String(n);
  if(RAW.has(n.tag))return ' ';
  if(n.tag==='br')return ' ';
  if(n.tag==='img')return ' '+(n.attrs.alt||'')+' ';
  let s='';for(const c of n.children)s+=text(c);
  return BLOCK.has(n.tag)?' '+s+' ':s;
}
export const clean=s=>String(s).normalize('NFKC').replace(/\s+/g,' ').trim();
export const textOf=n=>clean(text(n));
