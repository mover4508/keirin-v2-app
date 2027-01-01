// 古い記録を、縮めて持つ（7.2.0）。
//  どのレースも予想するようになって、記録は1日に300レースほど増える。全部をひらいたまま持つと、1か月でメモリが200MBほど増え、スマホに止められてしまう。
//  日がたった出来事は、40件ずつの「束」にまとめて縮めておき、使うときだけ、もとに戻す。レースの重い項目（選手の一覧など）は、束の中の同じ物を指す。
//  ・ファイル・控え・指紋の検査は、これまでと1文字も変わらない（縮めるのは、動いている間のメモリの中だけ）。束を作るときに、もとに戻して1文字も違わないことを確かめる。
//  ・縮め方は、サーバーが渡す（tsumeKata）。画面の中だけで動くとき（ターマックスが無いとき）は、縮めない
const SHIMAI=Symbol('しまった中身'),MAX=8;
export const TABA=40;
let Z=null;
// z：{tsumeru(文字)→縮めた物, hodoku(縮めた物)→文字}
export const tsumeKata=z=>{Z=z||null};
// 重い項目。RACE：レース、FUDA：予想、KEKKA：結果
const RACE=['riders','odds','sourcePages','runs','tan','gaps'],FUDA=['hantei','top','lead','why','ooda','vt','evs','all','rank2','kinds','sets','buy','rel','tags','bands','bounds','outlook'],KEKKA=['closing','raw'];
// 開いた束は、少しだけ覚えておく（古いレースを順に計算する間、同じ束を何度も開かないように）
const MOTTA=new Map();
function hiraku(b){let v=MOTTA.get(b);if(v)MOTTA.delete(b);else v=JSON.parse(Z.hodoku(b.z));MOTTA.set(b,v);if(MOTTA.size>MAX)MOTTA.delete(MOTTA.keys().next().value);return v}
export const wasureru=()=>MOTTA.clear();
// t＝{b:束, p:束の中の道順}
const toko=t=>{let v=hiraku(t.b);for(const k of t.p)v=v[k];return v};
// 項目の「開き方」は、どのレースでも同じものを使う（1つずつ作ると、かえって重くなる）。値を入れ直したときは、ふつうの項目に戻る
const AKE=new Map(),ake=k=>{let g=AKE.get(k);if(!g)AKE.set(k,g={get(){return toko(this[SHIMAI][k])[k]},set(v){Object.defineProperty(this,k,{value:v,writable:true,enumerable:true,configurable:true})},enumerable:true,configurable:true});return g};
const DATA={get(){const t=this[SHIMAI];return hiraku(t.b)[t.i]},enumerable:true,configurable:true};
const kakusu=(n,t)=>Object.defineProperty(n,SHIMAI,{value:t,enumerable:false,configurable:true,writable:true});
const tojita=(o,k)=>!!o[SHIMAI]&&!!Object.getOwnPropertyDescriptor(o,k)?.get;
// 入れ物の土台。項目が多い入れ物を {} に1つずつ足して作ると、1つが3KBの重い形になる。はじめから場所をとってある入れ物に足すと、1つが数百バイトで済む（見た目も働きも {} と同じ）
function Ire24(){if(Ire24.x){this.a=0;this.b=0;this.c=0;this.d=0;this.e=0;this.f=0;this.g=0;this.h=0;this.i=0;this.j=0;this.k=0;this.l=0;this.m=0;this.n=0;this.o=0;this.p=0;this.q=0;this.r=0;this.s=0;this.t=0;this.u=0;this.v=0;this.w=0;this.x=0}}
function Ire44(){if(Ire44.x){this.a=0;this.b=0;this.c=0;this.d=0;this.e=0;this.f=0;this.g=0;this.h=0;this.i=0;this.j=0;this.k=0;this.l=0;this.m=0;this.n=0;this.o=0;this.p=0;this.q=0;this.r=0;this.s=0;this.t=0;this.u=0;this.v=0;this.w=0;this.x=0;this.y=0;this.z=0;this.A=0;this.B=0;this.C=0;this.D=0;this.E=0;this.F=0;this.G=0;this.H=0;this.I=0;this.J=0;this.K=0;this.L=0;this.M=0;this.N=0;this.O=0;this.P=0;this.Q=0;this.R=0}}
for(const [I,k] of [[Ire24,24],[Ire44,44]]){I.prototype=Object.prototype;for(let i=0;i<9;i++){const n=new I();for(let j=0;j<k;j++)n['_'+j]=0}}
const fukuro=k=>k>23?new Ire44():k>13?new Ire24():{};
// 同じ言葉（場の名前・日付・版など）は、1つを分け合う
const KOTO=new Map(),onaji=s=>{if(typeof s!=='string'||s.length>40)return s;const x=KOTO.get(s);if(x!==undefined)return x;if(KOTO.size>20000)KOTO.clear();KOTO.set(s,s);return s},WAKE=new Set(['venue','date','source','title','type','version','cfg','hou','kind','k','reason','name','site','grade','div','sport','pick','closeBasis']);
// 項目の順番を変えずに、新しい入れ物を作る。S：{項目:しまった場所}、kae：差し替える値、nuku：入れない項目
function tsukuru(o,S,kae={},nuku=null){const L=Object.keys(o),n=fukuro(L.length);for(const k of L)if(k!==nuku)if(S[k])Object.defineProperty(n,k,ake(k));else n[k]=k in kae?kae[k]:WAKE.has(k)?onaji(o[k]):o[k];return kakusu(n,S)}
// 入れ物の写し。しまった中身は、開かずに分け合う（{...r} と書くと、全部ひらいてしまう）。nuku：入れない項目
export const utsusu=(o,nuku=null)=>{if(o?.[SHIMAI]){const S={};for(const k in o[SHIMAI])if(tojita(o,k))S[k]=o[SHIMAI][k];return tsukuru(o,S,{},nuku)}if(!nuku||!(nuku in o))return {...o};const {[nuku]:_,...n}=o;return n};
// 中身が変わったかを見る印：しまった項目は、しまった場所そのもの（開かない）
export const shirushi=(o,k)=>o&&tojita(o,k)?o[SHIMAI][k]:o?.[k];

// しまってある並び（選手の一覧・オッズ）が、n より長いか。ひらかずに分かる（空の並びは、しまわないので）
export const nagai=(o,k,n)=>{const v=shirushi(o,k);return Array.isArray(v)?v.length>n:!!v};
// しまった選手の一覧から出す答えは、1回だけ計算して覚えておく。ひらいたままのレース（あとから変わることがある）は、そのつど計算する
const OBOE=new WeakMap();
export function oboeru(r,name,f){if(!r||!tojita(r,'riders'))return f(r);const t=r[SHIMAI].riders;let m=OBOE.get(t);if(!m)OBOE.set(t,m={});return name in m?m[name]:(m[name]=f(r))}

// ── 束を作る。ev：出来事の並び、a〜z：番号。返り値：[出来事, 束, 束の中の番号] の一覧（縮められなければ null）
const KATA='seq,at,type,data,prev,hash';
export function tabaneru(ev,a,z){
  const L=ev.slice(a,z);if(!Z||L.some(e=>Object.keys(e).join()!==KATA))return null;
  const D=L.map(e=>e.data),t=JSON.stringify(D),b={z:Z.tsumeru(t)};if(Z.hodoku(b.z)!==t)return null; // 1文字でも違えば、まとめない
  return L.map((e,i)=>{const n={seq:e.seq,at:e.at,type:onaji(e.type)};Object.defineProperty(n,'data',DATA);n.prev=i?L[i-1].hash:a?ev[a-1].hash:e.prev;n.hash=e.hash;ev[a+i]=kakusu(n,{b,i});return [e,b,i]});
}
// 出来事の、レースの日（番号の頭に書いてある）。レースの無い出来事は、書いた日（日本の日付）
const hiOf=e=>{const d=e.data,id=d?.race?.id||d?.id||d?.races?.at?.(-1)?.id;return typeof id==='string'&&/^\d{4}-\d\d-\d\d\|/.test(id)&&e.type!=='import'?id.slice(0,10):new Date(Date.parse(e.at)+9*3600e3).toISOString().slice(0,10)};
// 何番目までまとめてよいか：day の日より前のレースの出来事だけ（途中に新しいレースの出来事があれば、その手前まで）
export function dokomade(ev,from,day){let i=from;while(i<ev.length&&hiOf(ev[i])<day)i++;return i}
// 束にした出来事の、重い中身の場所：中身 → {t:場所, P:その中身を持つ入れ物}
function basho(L){
  const M=new Map(),oku=(P,p,b,keys)=>{if(!P)return;const h={t:{b,p},P};for(const k of keys)if(P[k]&&typeof P[k]==='object'&&(!Array.isArray(P[k])||P[k].length))M.set(P[k],h)};
  const ku=(r,p,b)=>{oku(r,p,b,RACE);oku(r.frozen,[...p,'frozen'],b,FUDA);kk(r.result,[...p,'result'],b)},kk=(x,p,b)=>oku(x,p,b,['closing','finish','pays']);
  for(const [e,b,i] of L){const d=e.data;if(!d)continue;
    if(d.race)ku(d.race,[i,'race'],b);if(e.type==='import')for(const [j,r] of (d.races||[]).entries())ku(r,[i,'races',j],b);else if(e.type==='asa')for(const [j,x] of (d.races||[]).entries())oku(x.f,[i,'races',j,'f'],b,FUDA);
    if(d.result)kk(d.result,[i,'result'],b);if(e.type==='fill')oku(d,[i],b,['closing','finish','pays'])}
  return M;
}
// 束の中と違う物になっている重い項目（あとから並びを足した選手の一覧など）は、それだけで縮める
const hitori=(k,v)=>{const t=JSON.stringify([{[k]:v}]);if(t.length<800)return null;const b={z:Z.tsumeru(t)};return Z.hodoku(b.z)===t?{b,p:[0]}:null};
// 1つの入れ物の、束の中と同じ中身を持つ項目だけを、しまった形にする。無ければ、もとのまま
function tojiru(o,keys,M,mado,kae={}){
  if(!o)return o;const S={};let n=0;if(o[SHIMAI])for(const k in o[SHIMAI])if(tojita(o,k)){S[k]=o[SHIMAI][k]}
  const H=mado.map(k=>S[k]?null:M.get(o[k])).filter(Boolean);
  for(const k of keys)if(!S[k]&&k in o){const v=o[k];if(!v||v.length===0)continue;const h=typeof v==='object'?M.get(v)||H.find(h=>h.P[k]===v):typeof v==='string'&&v.length>60?H.find(h=>h.P[k]===v):null;if(h){S[k]=h.t;n++}else if(typeof v==='object'&&H.length+n){const t=hitori(k,v);if(t){S[k]=t;n++}}}
  return n||Object.keys(kae).some(k=>o[k]!==kae[k])?tsukuru(o,S,kae):o;
}
// 1レースを、しまった形にする（前の予想もいっしょに）。変わらなければ、もとのまま
function shimauRace(r,M){
  const kae={};if(r.frozen)kae.frozen=tojiru(r.frozen,FUDA,M,FUDA);if(r.result)kae.result=tojiru(r.result,KEKKA,M,['finish','pays','closing']);
  if(r.versions?.length){const V=r.versions.map(v=>shimauRace(v,M));if(V.some((v,i)=>v!==r.versions[i]))kae.versions=V}
  return tojiru(r,RACE,M,RACE,kae);
}
// 本体（System）の古い出来事を、束にしていく。1つの束ごとに止まれる（計算の間も、画面や取得を待たせない）。kaeru(替わったレース：前→新しい)：呼んだ側が、覚えている物を差し替える
export function* katazuke(sys,day,kaeru){
  const ev=sys.state.events;let a=sys._taba||0;const z0=dokomade(ev,a,day);
  while(a<z0){
    const z=Math.min(z0,a+TABA),L=tabaneru(ev,a,z);sys._taba=a=z;if(!L)continue;
    const M=basho(L),ids=new Set(),kae=new Map();for(const [e] of L){const d=e.data;if(d?.race)ids.add(d.race.id);if(d?.id)ids.add(d.id);if(e.type==='import'||e.type==='asa')for(const x of d.races||[])ids.add(x.id)}
    for(const id of ids){const r=sys.races.get(id);if(!r)continue;const n=shimauRace(r,M);if(n!==r){sys.races.set(id,n);kae.set(r,n)}}
    kaeru(kae);yield L.length;
  }
}
// 少しずつ縮める：1つの束ごとに休みを入れる。x：katazukeSteps を持つ物（本体・オートの記録）。返り値：縮めた出来事の数
export async function yukkuri(x,yasumu){let n=0;for(const k of x.katazukeSteps()){n+=k;await yasumu()}return n}
