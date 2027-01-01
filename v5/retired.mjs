// The discontinued sports have separate data directories. Never remove the
// keirin journal, shared backups, tokens or other files outside these four.
import fs from 'node:fs';
import path from 'node:path';
const keys=Object.freeze(['auto','fune','keiba','chihou']);
const names=Object.freeze({auto:'オートレース',fune:'競艇',keiba:'中央競馬',chihou:'地方競馬'});
const marker=/^(toru\.json|yosou\.jsonl|kiroku\.jsonl|asa\.jsonl|loop\.json|okutta\.json|manabi\.bin|renshu\.json|tane.*\.json)$/;
const safeBase=home=>{const base=fs.realpathSync(home);if(base===path.parse(base).root||!fs.statSync(base).isDirectory())throw Error('記録の保存場所を確認してください。');return base};
function inspect(base,k){
  const file=path.join(base,k);
  try{
    const st=fs.lstatSync(file);
    if(st.isSymbolicLink()||!st.isDirectory())return 'blocked';
    const entries=fs.readdirSync(file);
    // An extra manually placed backup is never silently removed.
    if(entries.some(f=>/^(backups?|backup[-_.]|keirin-v5_|.*-hikae\.json$)/i.test(f)))return 'blocked';
    // Match app-owned directories only. Do not remove unrelated folders.
    return !entries.length||entries.some(f=>marker.test(f))?'present':'blocked';
  }catch(e){if(e.code==='ENOENT')return 'missing';return 'blocked'}
}
export function retiredStatus(home){
  const base=safeBase(home);
  return {sports:keys.map(k=>({name:names[k],key:k,state:inspect(base,k)}))};
}
export function purgeRetired(home,confirmation){
  if(confirmation!=='other-four-device-data-only')throw Error('他4競技の端末データの削除を確認してください。');
  const base=safeBase(home),removed=[],blocked=[];
  for(const k of keys){
    const state=inspect(base,k);if(state==='missing')continue;
    if(state==='blocked'){blocked.push(names[k]);continue}
    // Only this fixed direct directory. Backups live in the separate backups
    // directory/shared Documents/Drive and are deliberately untouched.
    try{fs.rmSync(path.join(base,k),{recursive:true,force:false});if(inspect(base,k)==='missing')removed.push(names[k]);else blocked.push(names[k])}catch{blocked.push(names[k])}
  }
  return {removed,blocked,...retiredStatus(home)};
}
