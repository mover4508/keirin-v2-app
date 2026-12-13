// ドライブ受け口（グーグルのアプリスクリプト）へ記録を送る。外部の部品は使わない。
async function post(url,body,timeout=90000){
  const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),timeout);
  try{
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain; charset=utf-8'},body:JSON.stringify(body),redirect:'follow',signal:ctl.signal});
    const text=await res.text();
    try{return JSON.parse(text)}catch{return {ok:false,error:res.status===200?'受け口の応答を読めません（公開の設定が「全員」になっているか確認してください）':'受け口の応答 '+res.status}}
  }catch(e){return {ok:false,error:e.name==='AbortError'?'時間切れ':'通信できません（'+e.message+'）'}}
  finally{clearTimeout(t)}
}
export const pingDrive=({url,token})=>post(url,{token,ping:true},30000);
export const sendDrive=({url,token},name,content)=>post(url,{token,name,content});
