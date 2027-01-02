// 控えの保存（6.20.0で作り直し）：スマホの中とグーグルドライブへ。
// ・「全部の控え」を1回作ったら、そのあとは増えた分だけの控え（差分）を保存する。差分に使った量の合計が全部の控えの大きさに届いたら、全部を作り直す
//   （使う量の合計は、いちばん良いやり方の2倍を超えない。記録が大きくなるほど、全部を作る間隔は自分でのびる）。
// ・6.19.0までは、30分ごとに記録全部（12/22で7MB）を2つずつ送っていた。受け口は同じ名前の古い控えをゴミ箱へ移すので、ドライブのゴミ箱に1日約0.45GBたまり、
//   保存容量（ゴミ箱も数えられる。無料は15GB）を数週間で使い切るところだった。
import fs from 'node:fs';
import path from 'node:path';
import {packEvents,unpack} from './pack.mjs';
import {writeAtomic} from './store.mjs';
import {join} from './core/hikae.mjs';
import {VERSION} from './core/system.mjs';

export const SLOTS=4,KEEP=5; // ドライブに置く「全部の控え」の枚数（順番に置き換える）、スマホの中に残す「全部の控え」の数
const NAME=/^keirin-v5_[\w.\-]+\.json$/,DIFF=/^keirin-v5_sabun_/,CHAIN=/_c([0-9a-f]{8})\.json$/,PIECE=/_(\d+)of(\d+)_c/;
// extra：縮めた中身に入れるもの（自動取得の状態など）、top：縮めずに先頭へ置くもの（サーバーの動き）
export function createBackup({home,shared,getSys,extra=()=>({}),top=()=>({}),driveConfig=()=>null,send,log=()=>{},every=60*60e3}){
  const FILE=path.join(home,'backup-sent.json'),sent=(()=>{try{return JSON.parse(fs.readFileSync(FILE,'utf8'))||{}}catch{return {}}})();
  const st={local:null,drive:null,driveReady:false,folder:null,error:null,skipped:null,shared:false,size:null};
  const dirs=()=>[{key:'termux',label:'ターマックスの中',dir:path.join(home,'backups')},...(fs.existsSync(path.dirname(shared))?[{key:'shared',label:'スマホの「ドキュメント／競輪予想Ver5」',dir:shared}]:[])];
  // 何件目から後ろを控えるか。1＝全部（初めて・記録が別のものになった・差分に使った量が全部の大きさに届いた）
  const fromOf=s=>{const sys=getSys(),ev=sys.state.events;return !s||s.chain!==sys.chain||!(s.n<=ev.length)||ev[s.n-1]?.hash!==s.hash||s.spent>=s.size?1:s.n+1};
  // スマホの共有の場所は、置き換え（名前の変更）ができないことがあるので、そのときは直接書く
  const put=(file,text)=>{try{writeAtomic(file,text)}catch{fs.writeFileSync(file,text);fs.rmSync(file+'.tmp',{force:true})}};
  const bytes=p=>p.reduce((a,x)=>a+Buffer.byteLength(x.text),0);
  async function once(reason){
    const sys=getSys(),ev=sys.state.events,n=ev.length,made=new Map();
    st.shared=fs.existsSync(path.dirname(shared));
    // 記録が空のときは保存しない（入れ直した直後などに、空の記録で控えを上書きしない）
    if(!n||sys.blank){st.skipped='記録が空のため、保存していません';return}
    st.skipped=null;const chain=sys.chain,hash=ev[n-1].hash,at=()=>new Date().toISOString(),now={chain,n,hash};let head=null,tail=null;
    const make=from=>{if(!made.has(from)){head||={version:VERSION,exportedAt:sys.now(),integrity:sys.integrity,自己分析:sys.analysis(),...top()};tail||={loop:sys.state.loop,drafts:sys.state.drafts,...extra()};made.set(from,packEvents(ev,{from,to:n,head,tail}))}return made.get(from)};
    // 差分が1つに収まらないほど大きければ、全部を作り直す
    const plan=async(s,again=false)=>{let from=again?1:fromOf(s),parts=await make(from);if(from>1&&parts.length>1){from=1;parts=await make(1)}return {from,parts,size:bytes(parts)}};
    const names=(parts,f)=>parts.map((p,i)=>f(parts.length>1?'_'+(i+1)+'of'+parts.length:''));
    let ng=null,ngDrive=null; // スマホの中・ドライブの、うまくいかなかった理由（うまくいけば消える）
    for(const {key,dir} of dirs()){
      try{fs.mkdirSync(dir,{recursive:true});
        const s=sent[key],{from,parts,size}=await plan(s,!!s&&!(s.files||[]).every(f=>fs.existsSync(path.join(dir,f)))),diff='keirin-v5_sabun_c'+chain+'.json';
        if(from===1){const stamp=at().replace(/[:.]/g,'-'),files=names(parts,k=>'keirin-v5_'+stamp+k+'_c'+chain+'.json');
          parts.forEach((p,i)=>put(path.join(dir,files[i]),p.text));sent[key]={...now,size,spent:0,files};fs.rmSync(path.join(dir,diff),{force:true});tidy(dir,chain)}
        else{put(path.join(dir,diff),parts[0].text);s.spent+=size}
        st.local={at:at(),dir};st.size={full:sent[key].size,diff:from===1?0:size}}catch(e){ng='スマホの中の控え：'+e.message;log(ng)}
    }
    const cfg=driveConfig();st.driveReady=!!cfg;st.folder=cfg?.folder||null;
    if(cfg){const s=sent.drive?.url===cfg.url?sent.drive:null,{from,parts,size}=await plan(s),slot=from===1?(s?.slot||0)%SLOTS+1:s.slot;
      // 差分は、前に送ったときから何も増えていなければ送らない（手で押したときは送る）
      if(!(from>1&&s.last===n&&reason!=='手動')){const files=from===1?names(parts,k=>'keirin-v5_zenbu-'+slot+k+'_c'+chain+'.json'):['keirin-v5_sabun_c'+chain+'.json'];let ok=true;
        for(const [i,p] of parts.entries()){const r=await send(cfg,files[i],p.text);if(!r.ok){ok=false;ngDrive='ドライブ：'+r.error;log('ドライブ保存：',r.error);break}}
        if(ok){sent.drive=from===1?{...now,size,spent:0,slot,url:cfg.url,last:n}:{...s,spent:s.spent+size,last:n};st.drive={at:at(),reason,part:from>1}}}}
    st.error=[ng,ngDrive].filter(Boolean).join('。')||null;
    try{writeAtomic(FILE,JSON.stringify(sent))}catch{}
  }
  // 同じ記録の古い「全部の控え」を消す。新しいもの KEEP 回分を残す（新しい控えは、古い控えの中身を全部含む）。別の記録の控えには触れない
  function tidy(dir,chain){
    const old=new Map();for(const f of fs.readdirSync(dir).sort())if(NAME.test(f)&&!DIFF.test(f)&&f.endsWith('_c'+chain+'.json')){const k=f.replace(PIECE,'_c');old.set(k,[...(old.get(k)||[]),f])}
    for(const [,list] of [...old].slice(0,-KEEP))for(const f of list)fs.unlinkSync(path.join(dir,f));
  }
  // 保存は1つずつ。保存している間に頼まれたら、終わってからもう1回だけ保存する
  let busy=null,again=null;
  const run=reason=>{if(busy){again=again||reason;return busy}
    busy=(async()=>{for(let r=reason;r;){again=null;await once(r);r=again}})().catch(e=>{st.error='控え：'+e.message;log('控え：',e.message)}).finally(()=>{busy=null});return busy};
  // 自動取得の控えは、まとめて1時間に1回
  let timer=null,last=0;
  const auto=reason=>{if(timer)return;timer=setTimeout(()=>{timer=null;last=Date.now();run(reason)},Math.max(0,last+every-Date.now()));timer.unref?.()};

  // 控えの中身の目印（最初の出来事の指紋の先頭8文字）と出来事の数。名前に目印が無い古い形式の控えは、中身を読んで調べる（1回読んだら覚えておく）
  const seen=new Map();
  function info(file,name,s){
    const key=file+'|'+s.mtimeMs+'|'+s.size;if(seen.has(key))return seen.get(key);
    let chain=CHAIN.exec(name)?.[1]||null,count=null;
    try{const fd=fs.openSync(file,'r'),buf=Buffer.alloc(600);fs.readSync(fd,buf,0,600,0);fs.closeSync(fd);count=+(/"integrity":\{"ok":(?:true|false),"count":(\d+)/.exec(buf.toString('utf8'))?.[1]??NaN)}catch{}
    if(!chain){try{chain=/"hash":"([0-9a-f]{8})[0-9a-f]{56}"/.exec(fs.readFileSync(file,'utf8'))?.[1]||null}catch{}}
    const v={chain,count:Number.isFinite(count)?count:null};seen.set(key,v);return v;
  }
  // 復元に使える控え：記録の目印ごとに新しいものを1つずつ（今の記録のもの・中身が空のものは除く）。新しい順に5つまで
  function files(){
    const all=[],cur=getSys()?.chain;
    for(const d of dirs()){try{for(const name of fs.readdirSync(d.dir)){if(!NAME.test(name)||DIFF.test(name)||+(PIECE.exec(name)?.[1]||1)>1)continue;const file=path.join(d.dir,name),s=fs.statSync(file),i=info(file,name,s);
      if(!i.chain||i.count===0)continue;
      all.push({where:d.key,label:d.label,name,at:s.mtime.toISOString(),size:s.size,chain:i.chain,count:i.count})}}catch{}}
    all.sort((a,b)=>b.at.localeCompare(a.at));
    const had=new Set(),out=[];
    for(const f of all){if(f.chain===cur||had.has(f.chain))continue;had.add(f.chain);
      // 差分があれば、その件数を出す
      try{const x='keirin-v5_sabun_c'+f.chain+'.json',file=path.join(dirs().find(d=>d.key===f.where).dir,x);if(fs.existsSync(file)){const s=fs.statSync(file),c=info(file,x,s).count;if(c>(f.count||0)){f.count=c;f.at=s.mtime.toISOString()}}}catch{}
      out.push(f);if(out.length>=5)break}
    return out;
  }
  // スマホの中の控えを読む。分けた控えと、同じ記録の差分があれば、つないで返す
  function read(where,name){
    const d=dirs().find(x=>x.key===where);if(!d||!NAME.test(String(name||''))||!fs.existsSync(path.join(d.dir,name)))return null;
    const load=f=>unpack(JSON.parse(fs.readFileSync(path.join(d.dir,f),'utf8'))),chain=CHAIN.exec(name)?.[1],m=PIECE.exec(name),diff='keirin-v5_sabun_c'+chain+'.json';
    const list=(m?Array.from({length:+m[2]},(_,i)=>name.replace(PIECE,'_'+(i+1)+'of'+m[2]+'_c')):[name]).map(load);
    if(chain&&diff!==name&&fs.existsSync(path.join(d.dir,diff)))try{return join([...list,load(diff)])}catch{}
    return join(list);
  }
  // 控えが壊れていたとき（7.7.0、hikae-tameshi.mjs）：次は、増えた分だけでなく、全部の控えを作り直す
  const renew=reason=>{for(const s of Object.values(sent))if(s)s.spent=s.size;return run(reason)};
  return {run,auto,renew,files,read,state:st,first:()=>!sent.termux||(!!driveConfig()&&!sent.drive),refresh(){const cfg=driveConfig();st.driveReady=!!cfg;st.folder=cfg?.folder||null;st.shared=fs.existsSync(path.dirname(shared));return cfg}};
}
