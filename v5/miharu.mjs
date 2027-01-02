// 新しい版の見張り（6.31.0）：自動で切り替える前に、今の版のプログラムが、新しい版の中身を（動かさずに）調べる。
//  合流した版は30分以内に自動で入るので、ギットハブのアカウントが乗っ取られると、悪いプログラムもそのまま入ってしまう。
//  新しい接続先や、ほかのプログラムを動かす命令・文字をプログラムとして動かす命令が増えていたら、自動では切り替えず、利用者に知らせて止まる（「更新する」を押せば入る）。
//  調べるのは「今の版」の側なので、新しい版がこの見張りを消しても、その切り替えのときには効いている。隠し方しだいで見落とすことはある（これだけで安全とは言えない）
//  6.61.0：中身は、ギットの検索の命令ではなく、このプログラムの中で調べる。スマホ（アンドロイド）の検索の部品は「\b」という書き方を受けつけないので、
//  6.31.0から、スマホの中だけで必ず失敗して「自動では入れません」になっていた（パソコンの試験では動いてしまうので、気づけなかった）
const HANI=p=>p.startsWith('v5/')&&!p.startsWith('v5/test/')&&!p.endsWith('.md'),HOST=/(?:https?|wss?):\/\/[A-Za-z0-9.-]+/g;
const USES=[['ほかのプログラムを動かす命令',/child_process|worker_threads|node:vm/],['文字をプログラムとして動かす命令',/\beval *\(|new +Function|\batob *\(|from\([^)]{1,80},.(base64|hex).\)/],['外とつなぐ命令',/\bfetch *\(|XMLHttpRequest|WebSocket|sendBeacon|node:(net|http|https|http2|tls|dgram)/],['ターマックスで外から取り込む命令',/\b(curl|wget|npm|npx|pip|nc|ssh|scp) |pkg install|apt install/]];
// git：引数の並びを受けて {ok,out,err} を返すもの。from・to：比べる2つの版。all：変わっていないファイルも読む（この見張りが、そのスマホで動くかを確かめるとき）
export async function lookNew(git,from='HEAD',to='origin/main',{all=false}={}){
  const why=[],must=async args=>{const r=await git(args);if(!r.ok)throw Error('新しい版の中身を調べられません（'+(String(r.err||'').trim().split('\n').pop()||'理由不明').slice(0,80)+'）');return r.out};
  const files=async rev=>{const m=new Map();for(const x of (await must(['ls-tree','-r','-z',rev,'--','v5'])).split('\0')){const k=/^(\d+) (\w+) ([0-9a-f]+)\t([\s\S]+)$/.exec(x);if(k&&HANI(k[4]))m.set(k[4],{mode:k[1],type:k[2],id:k[3]})}if(!m.size)throw Error('新しい版の中身を調べられません（ファイルがありません）');return m};
  const text=id=>must(['show',id]),hosts=t=>(t.match(HOST)||[]).map(u=>u.replace(/^.*:\/\//,'').toLowerCase()),list=L=>L.slice(0,4).map(f=>f.replace(/^v5\//,'')).join('、');
  const A=await files(from),B=await files(to),odd=[...B].filter(([p,x])=>(x.type!=='blob'||x.mode==='120000')&&A.get(p)?.id!==x.id).map(([p])=>p);if(odd.length)why.push('別の置き場所を指すファイル：'+list(odd));
  const plain=[...A.values()].filter(x=>x.type==='blob'),known=new Set();for(let i=0;i<plain.length;i+=10)for(const h of hosts(await must(['show',...plain.slice(i,i+10).map(x=>x.id)])))known.add(h);
  const more=new Set(),found=USES.map(()=>[]);
  for(const [p,x] of B){const o=A.get(p);if(x.type!=='blob'||(!all&&o?.id===x.id))continue;const t=await text(x.id),was=o?.type==='blob'?await text(o.id):'';for(const h of hosts(t))if(!known.has(h))more.add(h);USES.forEach(([,re],i)=>{if(re.test(t)&&!re.test(was))found[i].push(p)})}
  if(more.size)why.push('新しい接続先：'+[...more].slice(0,4).join('、'));USES.forEach(([name],i)=>{if(found[i].length)why.push(name+'：'+list(found[i]))});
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
// 合流が、本当にギットハブの中で行われたか（7.6.0）：上の viaMerge が見ている文面は、だれでもまねできる。ギットハブの中で合流すると、ギットハブ自身の署名が付く。
//  署名はまねできないので、正しいかどうかを、ギットハブに聞いて確かめる（1つの変更につき1回だけ。読むだけで、鍵や記録は送らない）
//  get：決まった住所の続きを受けて、答えの中身を返すもの。返り値：{why:入れない理由, net:つながらなかっただけか}。null＝確かめられた
export const SHOMEI='https://api.github.com/repos/mover4508/keirin-v2-app/commits/';
const sumi=new Set();
export async function shomei(git,get,from,to){
  const L=await git(['rev-list','--first-parent','--max-count=51',from+'..'+to]);if(!L.ok)return {why:'変更の道すじを調べられません',net:true};
  for(const id of L.out.trim().split('\n').filter(Boolean)){if(sumi.has(id))continue;if(!/^[0-9a-f]{40}$/.test(id))return {why:'変更の番号が正しくありません'};
    let x;try{x=await get(SHOMEI+id)}catch(e){return {why:'ギットハブの署名を確かめられません（'+String(e?.message||e).slice(0,60)+'）。あとでもう一度確かめます',net:true}}
    if(x?.sha!==id||x.commit?.verification?.verified!==true||x.committer?.login!=='web-flow')return {why:'ギットハブの中で合流したことを示す署名がありません'};sumi.add(id)}
  return null;
}
// このシステムの置き場所（受け取るのは、ここからだけ）
export const HOME_REPO=/^https:\/\/github\.com\/mover4508\/keirin-v2-app(\.git)?\/?$/;
