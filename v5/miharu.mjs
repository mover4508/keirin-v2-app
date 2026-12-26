// 新しい版の見張り（6.31.0）：自動で切り替える前に、今の版のプログラムが、新しい版の中身を（動かさずに）調べる。
//  合流した版は30分以内に自動で入るので、ギットハブのアカウントが乗っ取られると、悪いプログラムもそのまま入ってしまう。
//  新しい接続先や、ほかのプログラムを動かす命令・文字をプログラムとして動かす命令が増えていたら、自動では切り替えず、利用者に知らせて止まる（「更新する」を押せば入る）。
//  調べるのは「今の版」の側なので、新しい版がこの見張りを消しても、その切り替えのときには効いている。隠し方しだいで見落とすことはある（これだけで安全とは言えない）
const WHERE=['--','v5',':!v5/test',':!v5/*.md'];
const USES=[['ほかのプログラムを動かす命令','child_process|worker_threads|node:vm'],['文字をプログラムとして動かす命令','\\beval *\\(|new +Function|\\batob *\\(|from\\([^)]{1,80},.(base64|hex).\\)'],['外とつなぐ命令','\\bfetch *\\(|XMLHttpRequest|WebSocket|sendBeacon|node:(net|http|https|http2|tls|dgram)'],['ターマックスで外から取り込む命令','\\b(curl|wget|npm|npx|pip|nc|ssh|scp) |pkg install|apt install']];
const setOf=t=>new Set(t.split('\n').map(x=>x.trim()).filter(Boolean));
// git：引数の並びを受けて {ok,out,err} を返すもの。from・to：比べる2つの版
export async function lookNew(git,from='HEAD',to='origin/main'){
  const why=[],grep=async(rev,args)=>{const r=await git(['grep',...args,rev,...WHERE]);if(!r.ok&&r.err.trim())throw Error('新しい版の中身を調べられません（'+r.err.trim().split('\n').pop().slice(0,80)+'）');return r.out};
  const hosts=async rev=>new Set([...setOf(await grep(rev,['-hoE','(https?|wss?)://[A-Za-z0-9.-]+']))].map(u=>u.replace(/^.*:\/\//,'').toLowerCase()));
  const a=await hosts(from),more=[...await hosts(to)].filter(h=>!a.has(h));if(more.length)why.push('新しい接続先：'+more.slice(0,4).join('、'));
  for(const [name,re] of USES){const files=async rev=>new Set([...setOf(await grep(rev,['-lE',re]))].map(f=>f.slice(rev.length+1).replace(/^v5\//,''))),o=await files(from),n=[...await files(to)].filter(f=>!o.has(f));if(n.length)why.push(name+'：'+n.slice(0,4).join('、'))}
  return why;
}
// 合流の手続き（6.32.0）：利用者がギットハブで「合流」を押して入った変更だけか。直に書き込まれた変更がまじっていれば、その理由を返す。
//  ほかのAIや、盗まれた鍵で直に書き込まれても、自動では入らないようにするため（文面はまねできるので、これだけで安全とは言えない）
export async function viaMerge(git,from,to){
  const L=await git(['rev-list','--first-parent','--max-count=51',from+'..'+to]);if(!L.ok)return '変更の道すじを調べられません';
  const ids=L.out.trim().split('\n').filter(Boolean);if(!ids.length)return null;if(ids.length>50)return '変更の数が多すぎます';
  for(const id of ids){const c=await git(['cat-file','-p',id]);if(!c.ok)return '変更の道すじを調べられません';
    const [head,...body]=c.out.split('\n\n'),parents=(head.match(/^parent /gm)||[]).length;if(parents!==2||!/^Merge pull request #\d+ from mover4508\//.test(body.join('\n\n')))return '合流の手続きを通っていない変更があります'}
  return null;
}
// このシステムの置き場所（受け取るのは、ここからだけ）
export const HOME_REPO=/^https:\/\/github\.com\/mover4508\/keirin-v2-app(\.git)?\/?$/;
