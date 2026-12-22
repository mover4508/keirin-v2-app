// 止まっているときの案内役（6.21.0）：画面を開こうとしてサーバーにつながらなければ、ブラウザの「接続が拒否されました」の代わりに、直し方を出す。
// つながっている間は何もしない。画面も記録も鍵も、ここには置かない。動き出したら、自動で元の画面に戻る。
const PAGE=`<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>競輪予想</title>
<style>
@font-face{font-family:"Seed";src:url(/app/fonts/seed-400.woff2) format("woff2");font-weight:400}
@font-face{font-family:"Seed";src:url(/app/fonts/seed-700.woff2) format("woff2");font-weight:700}
:root{color-scheme:light dark;--ji:#eef2f5;--men:#fff;--sumi:#14233b;--usu:#56657b;--ki:#f2be00}
@media (prefers-color-scheme:dark){:root{--ji:#0d1728;--men:#15233a;--sumi:#f0f4f9;--usu:#a3b3c8;--ki:#ffcf24}}
*{box-sizing:border-box}
html{background:var(--ji);color:var(--sumi);font:400 1rem/1.7 "Seed","Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",sans-serif;-webkit-text-size-adjust:100%}
body{margin:0 auto;max-width:34rem;padding:calc(28px + env(safe-area-inset-top)) 18px 40px}
h1{margin:0 0 6px;font-size:1.4rem;line-height:1.4}
p{margin:0;font-size:.9rem;color:var(--usu)}
p,li{word-break:auto-phrase;text-wrap:pretty}
ol{margin:20px 0;padding:0;list-style:none;background:var(--men);border-radius:16px;overflow:hidden;counter-reset:n}
li{counter-increment:n;display:grid;grid-template-columns:2rem 1fr;align-items:center;padding:16px;font-weight:700}
li::before{content:counter(n);color:var(--usu);font-weight:400}
li+li{box-shadow:inset 0 1px 0 var(--ji)}
code{font:inherit;padding:2px 10px;border:2px solid var(--ki);border-radius:8px}
</style></head><body>
<h1>サーバーが止まっています</h1>
<p>記録は残っています。次の2つで動き出します。</p>
<ol><li>「ターマックス」（黒い画面のアプリ）を開く</li><li><span><code>keirin</code> と入力して、改行を押す</span></li></ol>
<p>動き出すと、この画面は自動で元に戻ります。</p>
<script>
let busy=false;
const look=async()=>{if(busy)return;busy=true;try{if((await fetch('/app/',{cache:'no-store'})).ok){location.replace('/app/');return}}catch{}busy=false};
setInterval(look,2000);document.addEventListener('visibilitychange',look);
</script></body></html>`;
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>new Response(PAGE,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})))});
