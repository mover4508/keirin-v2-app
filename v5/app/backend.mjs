// 画面とシステムのつなぎ。ターマックスのサーバーがあればそこへ、無ければこの画面の中で同じシステムを動かす。
import {System,emptyState} from '../core/system.mjs';
import {forecast} from '../core/weather.mjs';
import {join,isRecord,SET} from '../core/hikae.mjs';

const meta=n=>document.querySelector('meta[name="'+n+'"]')?.content||'';

// 鍵（合言葉）をしまう所（6.21.0）：このブラウザの中だけ。サーバーは、しまい終えた知らせを受けると、画面のページに鍵を入れなくなる
const KEY='keirin-key',locker={get(){try{return localStorage.getItem(KEY)||''}catch{return ''}},put(v){try{localStorage.setItem(KEY,v);return localStorage.getItem(KEY)===v}catch{return false}}};
// 開けなかったとき（6.21.0）：数秒おきに確かめて、サーバーが動き出すか、鍵つきのページが来たら、自分で開き直す
export function comeBack(e){const look=async()=>{try{const r=await fetch('./',{cache:'no-store'});if(r.ok&&(e.cut||/"keirin-token" content="[0-9a-f]/.test(await r.text()))){location.reload();return}}catch{}setTimeout(look,3000)};setTimeout(look,3000)}
export async function connect(){
  const given=meta('keirin-token'),token=given||locker.get(),mode=meta('keirin-mode');
  if(mode==='server'){
    if(!token)throw Error('この画面には鍵がありません。ターマックスを開いて keirin と入力すると、鍵つきで開き直します。');
    const call=async(path,body)=>{
      let res;
      try{res=await fetch(path,body===undefined?{headers:{'X-Keirin':token}}:{method:'POST',headers:{'Content-Type':'application/json','X-Keirin':token},body:JSON.stringify(body)})}
      catch{throw Object.assign(Error('ターマックスのサーバーにつながりません。ターマックスで keirin と入力して起動し直してから、もう一度お試しください。'),{cut:true})}
      const j=await res.json().catch(()=>({error:'応答を読めません'}));
      if(res.status===403&&!given)throw Error('この画面の鍵が合いません。ターマックスを開いて keirin と入力すると、鍵つきで開き直します。');
      if(!res.ok)throw Error(j.error||'失敗しました');
      return j;
    };
    const file=async path=>{const r=await fetch(path,{headers:{'X-Keirin':token}});if(!r.ok)throw Error('書き出せませんでした');return URL.createObjectURL(await r.blob())};
    if(given&&locker.put(given))call('/api/paired',{}).catch(()=>{});
    return {mode:'server',
      summary:()=>call('/api/summary'),
      race:id=>call('/api/race?id='+encodeURIComponent(id)),
      paste:text=>call('/api/paste',{text}),
      importJSON:json=>call('/api/import',json),
      backup:()=>call('/api/backup',{}),
      drive:url=>call('/api/drive',{url}),
      restoreLocal:(where,name)=>call('/api/restore-local',{where,name}),
      update:()=>call('/api/update',{}),
      updateCheck:()=>call('/api/update-check',{}),
      updateAuto:on=>call('/api/update-auto',{on}),
      // 自動取得（6.9.0）：入・切と、今すぐ取りに行く
      fetchSet:patch=>call('/api/fetch',patch),
      fetchRun:()=>call('/api/fetch/run',{}),
      resultCheck:()=>call('/api/result-check',{}),
      // オートレース版（6.27.0）
      //  6.45.0から、競輪と同じ画面を使うので、同じ名前の操作をそろえる
      //  6.53.0で競艇、6.55.0で中央競馬、6.68.0で地方競馬も、同じ形で足した
      ...Object.fromEntries(['auto','fune','keiba','chihou'].map(k=>[k,{mode:'server',summary:()=>call('/api/'+k+'/summary'),race:id=>call('/api/'+k+'/race?id='+encodeURIComponent(id)),fetchSet:patch=>call('/api/'+k+'/fetch',patch),fetchRun:()=>call('/api/'+k+'/run',{}),resultCheck:()=>call('/api/'+k+'/run',{}),...(k==='chihou'?{narImport:data=>call('/api/chihou/narresults',{data})}:{}),backup:()=>call('/api/'+k+'/backup',{}),importJSON:j=>call('/api/'+k+'/import',j),
        drive:url=>call('/api/drive',{url}),update:()=>call('/api/update',{}),updateCheck:()=>call('/api/update-check',{}),updateAuto:on=>call('/api/update-auto',{on}),exportURL:()=>file('/api/'+k+'/export')}])),
      // 書き出しも合言葉つきで受け取り、端末の中でファイルにする
      exportURL:()=>file('/api/export')};
  }
  // この画面だけで動かす（ターマックスが無いとき）。記録はこの端末のブラウザに保存する。
  const STATE='keirin-v5-state';
  let sys;
  try{const raw=localStorage.getItem(STATE);sys=raw?new System(JSON.parse(raw),{weather:forecast}):new System(emptyState(),{weather:forecast})}
  catch{sys=new System(emptyState(),{weather:forecast})}
  const save=()=>{try{localStorage.setItem(STATE,JSON.stringify(sys.state))}catch(e){throw Error('この端末の保存領域がいっぱいです。設定タブから書き出してください。')}};
  const sum=()=>({...sys.screen(),backup:{local:null,drive:null,driveReady:false},server:{mode:'この画面のみ',loopMs:15000}});
  let busy=false;setInterval(async()=>{if(busy||document.visibilityState!=='visible')return;busy=true;try{const e=await sys.explore(()=>new Promise(r=>setTimeout(r)));if(!e.rest)save();if(e.adopt)window.dispatchEvent(new Event('keirin-changed'))}catch{}finally{busy=false}},15000);
  return {mode:'local',
    summary:async()=>sum(),
    race:async id=>sys.detail(id),
    paste:async text=>{const out=await sys.paste(text);save();return {out,summary:sum()}},
    // 記録があっても復元できる（控えを土台に、今の記録にしかないレース・結果を足す）
    importJSON:async json=>{let out;
      // 縮めた控え（6.11.0）は、ブラウザの中でほどく。いくつかいっしょに選んだら、つなぐ（6.20.0）
      const open=async j=>{const how={'keirin-v5-gz':'gzip','keirin-v5-pack':j?.縮め方==='br'?'brotli':'gzip'}[j?.format];if(!how)return j;
        let ds;try{ds=new DecompressionStream(how)}catch{throw Error('この控えは、ターマックスで動かしているときに戻せます。')}
        return JSON.parse(await new Response(new Blob([Uint8Array.from(atob(j.data),c=>c.charCodeAt(0))]).stream().pipeThrough(ds)).text())};
      const list=await Promise.all((json?.format===SET?json.files:[json]).map(open));json=list.some(isRecord)?join(list):list[0];
      if(json?.format==='keirin-v5'){if(sys.state.events.length){const r=System.merge(json,sys.state,{weather:forecast});sys=r.sys;out={restored:sys.state.events.length,added:r.added}}else{sys=System.restore(json,{weather:forecast});out={restored:sys.state.events.length,added:{races:0,updates:0,results:0}}}}else out=sys.importV4(json);save();return {out,summary:sum()}},
    restoreLocal:async()=>{throw Error('スマホ内の控えからの復元は、ターマックスで動かしているときに使えます。')},
    update:async()=>{throw Error('更新は、ターマックスで動かしているときに使えます。')},
    updateCheck:async()=>{throw Error('新しい版の確認は、ターマックスで動かしているときに使えます。')},
    backup:async()=>({backup:{}}),
    drive:async()=>{throw Error('ドライブ保存は、ターマックスで動かしているときに使えます。')},
    exportURL:async()=>URL.createObjectURL(new Blob([JSON.stringify(sys.exportJSON())],{type:'application/json'}))};
}
