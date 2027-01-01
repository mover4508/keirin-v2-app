// Both the local client and server reject retired-sport backups. The common
// legacy format may carry a sport field, so format alone is not enough.
export function assertKeirinImport(json){
 if(json?.sport&&!['keirin','rin'].includes(json.sport)||/^keirin-(auto|fune|keiba|chihou)(-|$)/.test(String(json?.format||'')))throw Error('競輪専用です。他競技の控えは取り込めません。');
 return json?.sport?{...json,sport:null}:json;
}
