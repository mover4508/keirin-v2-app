// 画面とシステムのつなぎ。ターマックスのサーバーがあればそこへ、無ければこの画面の中で同じシステムを動かす。
import {System,emptyState} from '../core/system.mjs';
import {forecast} from '../core/weather.mjs';

const meta=n=>document.querySelector('meta[name="'+n+'"]')?.content||'';

export async function connect(){
  const token=meta('keirin-token'),mode=meta('keirin-mode');
  if(mode==='server'){
    const call=async(path,body)=>{
      let res;
      try{res=await fetch(path,body===undefined?{headers:{'X-Keirin':token}}:{method:'POST',headers:{'Content-Type':'application/json','X-Keirin':token},body:JSON.stringify(body)})}
      catch{throw Error('ターマックスのサーバーにつながりません。ターマックスで keirin と入力して起動し直してから、もう一度お試しください。')}
      const j=await res.json().catch(()=>({error:'応答を読めません'}));
      if(!res.ok)throw Error(j.error||'失敗しました');
      return j;
    };
    return {mode:'server',
      summary:()=>call('/api/summary'),
      paste:text=>call('/api/paste',{text}),
      importJSON:json=>call('/api/import',json),
      backup:()=>call('/api/backup',{}),
      drive:url=>call('/api/drive',{url}),
      // 書き出しも合言葉つきで受け取り、端末の中でファイルにする
      exportURL:async()=>{const r=await fetch('/api/export',{headers:{'X-Keirin':token}});if(!r.ok)throw Error('書き出せませんでした');return URL.createObjectURL(await r.blob())}};
  }
  // この画面だけで動かす（ターマックスが無いとき）。記録はこの端末のブラウザに保存する。
  const KEY='keirin-v5-state';
  let sys;
  try{const raw=localStorage.getItem(KEY);sys=raw?new System(JSON.parse(raw),{weather:forecast}):new System(emptyState(),{weather:forecast})}
  catch{sys=new System(emptyState(),{weather:forecast})}
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(sys.state))}catch(e){throw Error('この端末の保存領域がいっぱいです。保存タブから書き出してください。')}};
  const sum=()=>({...sys.summary(),backup:{local:null,drive:null,driveReady:false},server:{mode:'この画面のみ',loopMs:15000}});
  setInterval(()=>{if(document.visibilityState!=='visible')return;try{const n=sys.state.events.length;sys.exploreOnce();save();if(sys.state.events.length>n)window.dispatchEvent(new Event('keirin-changed'))}catch{}},15000);
  return {mode:'local',
    summary:async()=>sum(),
    paste:async text=>{const out=await sys.paste(text);save();return {out,summary:sum()}},
    importJSON:async json=>{let out;if(json?.format==='keirin-v5'){if(sys.state.events.length)throw Error('Ver.5の記録がすでにあります。');sys=System.restore(json,{weather:forecast});out={restored:sys.state.events.length}}else out=sys.importV4(json);save();return {out,summary:sum()}},
    backup:async()=>({backup:{}}),
    drive:async()=>{throw Error('ドライブ保存は、ターマックスで動かしているときに使えます。')},
    exportURL:async()=>URL.createObjectURL(new Blob([JSON.stringify(sys.exportJSON())],{type:'application/json'}))};
}
