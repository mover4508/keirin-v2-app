// 画面の試験の土台（7.0.0で app.test.mjs から分けた）：本物の画面（app/app.mjs）を、ごく小さな画面の代わり（dom.mjs）の上で動かす
import assert from 'node:assert/strict';
import {screen} from './dom.mjs';
export const TABS=['yoso','kekka','seiseki','gakushu','hozon'],KINDS=['keirin','auto','fune','keiba','chihou'];
let turn=0;
const tick=async()=>{for(let i=0;i<4;i++)await new Promise(r=>setImmediate(r))};
// 画面を1つ開く。mode：'server'＝ターマックス、''＝この画面のみ。kind：はじめに見ている競技。sums：競技ごとの画面の中身、race：1レースのくわしい中身を返す関数（競技, id）
export async function open({mode='server',kind='keirin',sums={},state=null,read=true,race=null}={}){
  const scr=screen(),store=new Map(read?[['keirin-guide','7']]:[]);if(state)store.set('keirin-v5-state',JSON.stringify(state));if(kind!=='keirin')store.set('keirin-kind',kind);
  const query=scr.document.querySelector;scr.document.querySelector=s=>{const m=/meta\[name="([\w-]+)"\]/.exec(s);return m?{content:m[1]==='keirin-mode'?mode:'印'}:query(s)};
  const keep={},put=(k,v)=>{keep[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true})},timers=[],sent=[];
  put('document',scr.document);put('Node',scr.Node);put('window',{addEventListener(){}});put('scrollTo',()=>{});
  put('localStorage',{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)});
  put('setInterval',(f,ms)=>{timers.push({f,ms});return 0});
  put('fetch',async(u,o)=>{const s=String(u),k=KINDS.find(k=>s.includes('/api/'+k+'/'))||'keirin',m=/\/race\?id=(.+)$/.exec(s);sent.push({url:s,body:o?.body?JSON.parse(o.body):null});if(m){const v=race?.(k,decodeURIComponent(m[1]));return v?{ok:true,json:async()=>structuredClone(v)}:{ok:false,json:async()=>({error:'そのレースの記録がありません。'})}}return {ok:true,json:async()=>structuredClone(sums[k])}});
  await import('../app/app.mjs?'+(++turn));await tick();
  const {main,tabs,status,ver}=scr.ids;
  return {scr,main,status,ver,store,timers,sent,tick,
    go(t){tabs.onclick({target:tabs.children.find(b=>b.dataset.tab===t)});return main.textContent},
    // 折りたたみを全部開いた文字（くわしい中身は、あとから届く）
    async all(t){this.go(t);for(let i=0;i<4;i++){scr.openAll(main);await tick()}return main.textContent},
    find:text=>[...main.walk()].find(x=>x.tagName==='BUTTON'&&x.textContent.includes(text)),
    // 折りたたみを、見出しの言葉で探す
    fold:re=>[...main.walk()].find(x=>x.tagName==='DETAILS'&&re.test(x.children[0].textContent)),
    of:cls=>[...main.walk()].filter(x=>x.className.split(' ').includes(cls)),
    close(){for(const [k,d] of Object.entries(keep)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]}}};
}
export async function allTabs(a){const T={};for(const t of TABS){const text=await a.all(t);T[t]={text,folds:[...a.main.walk()].filter(x=>x.tagName==='DETAILS'&&x.open).length}}return T}
export const clean=(text,at='')=>{assert.doesNotMatch(text,/undefined|NaN|\[object|null/,at+'中身の無い言葉が画面に出ていない');assert.doesNotMatch(text,/でたらめ/,at+'システムがいい加減だと読める言葉を使わない（6.41.1）');
  // 6.65.0：丸めていない数・無限大・英語のサイト名・意味の無い境目が、画面に出ていない
  assert.deepEqual(text.match(/.{0,40}\d\.\d{6,}.{0,20}/g)||[],[],at+'丸めていない数');assert.doesNotMatch(text,/∞|Infinity/);assert.doesNotMatch(text,/Open-Meteo/);assert.doesNotMatch(text,/境目 0%/);
  // 7.3.0：見送りは利用者の指示で「あり」なので、「見送る線」などの言葉も許可。
  // 7.1.9：ねらいめ3帯は競輪専用として許可。旧来の荒れ限定や見送りを復活させない。
  const mae=(text.replace(/見送(らない|りなし|りは無い|らずに予想|り|った|る)/g,'').match(/.{0,30}(見送|荒れだけ|狙いやすい|まだ買わない|うまみ).{0,30}/)||[])[0];assert.equal(mae,undefined,at+'前の買い方の言葉「'+mae+'」')};
// サーバーがどの競技にも付ける中身
export const base=(o={})=>({server:{mode:'ターマックス',loopMs:20000,stops:[]},backup:{driveReady:true,folder:'試験',shared:true,files:[]},update:null,auto:true,fune:true,keiba:true,chihou:true,rules:[],zentai:null,matome:null,...o});
