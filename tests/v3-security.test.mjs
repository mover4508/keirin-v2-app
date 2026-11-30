import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext,createContext,runInContext} from 'node:vm';

// Ver.3 の不正アクセス・不正なデータへの備えを確かめる
const html=readFileSync(new URL('../v3/index.html',import.meta.url),'utf8');
const gas=readFileSync(new URL('../v3/gas/Code.gs',import.meta.url),'utf8');

test('実行するプログラムは、指紋（sha256）で許したものだけ',()=>{
 const csp=(html.match(/m\.content="([^"]+)"/)||[])[1];
 assert.ok(csp,'守りの決まり（コンテンツ・セキュリティ・ポリシー）がない');
 const allowed=new Set([...csp.matchAll(/'sha256-([^']+)'/g)].map(m=>m[1]));
 const run=[...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)].filter(m=>!/application\/json/.test(m[1]||'')&&!m[2].includes('m.content="'));
 assert.equal(run.length,2);
 for(const m of run)assert.ok(allowed.has(createHash('sha256').update(m[2],'utf8').digest('base64')),'指紋が合わないプログラムがある');
 assert.ok(/default-src 'none'/.test(csp)&&/object-src 'none'/.test(csp)&&/base-uri 'none'/.test(csp)&&/form-action 'none'/.test(csp));
 assert.ok(!/unsafe-eval/.test(csp)&&!/script-src[^;]*unsafe-inline/.test(csp));
 const connect=(csp.match(/connect-src ([^;]+)/)||[])[1].trim().split(/\s+/);
 assert.deepEqual(connect.sort(),["'self'","https://api.open-meteo.com","https://script.google.com","https://script.googleusercontent.com"].sort());
 assert.ok(!/<script[^>]+src=/.test(html),'外のプログラムを読み込んでいる');
});

test('読み込むデータの「__proto__」などは捨てる',()=>{
 const start=html.indexOf('function safeJSON(');const end=html.indexOf('const okRace=',start);
 assert.ok(start>0&&end>start);
 const ctx={JSON,Error,MAX_TEXT:()=>60e6};runInNewContext(html.slice(start,end),ctx);
 const o=ctx.safeJSON('{"a":1,"__proto__":{"x":1},"b":{"constructor":{"prototype":{"y":1}},"c":2}}');
 assert.equal(o.a,1);assert.equal(Object.hasOwn(o,'__proto__'),false);assert.equal(({}).x,undefined);assert.deepEqual(Object.keys(o.b),['c']);
});

// 受け口：合言葉のない保存・確認は受け付けない
function receiver(token){
 const saved=[];const F={getUrl:()=>'u',getName:()=>'n',getFoldersByName:()=>({hasNext:()=>false}),createFolder:()=>F,getFilesByName:()=>({hasNext:()=>false}),createFile:n=>{saved.push(n);return{};}};
 const ctx=createContext({DriveApp:{getFoldersByName:()=>({hasNext:()=>true,next:()=>F}),createFolder:()=>F},MimeType:{PLAIN_TEXT:'t'},
  ContentService:{createTextOutput:t=>({setMimeType:()=>t}),MimeType:{JSON:'j'}},HtmlService:{createHtmlOutput:h=>({setTitle:()=>h})},ScriptApp:{getService:()=>({getUrl:()=>'u'})}});
 runInContext((token?gas.replace('__TOKEN__',token):gas)+';this.doPost=doPost;this.doGet=doGet;',ctx);
 return {saved,post:b=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(b)}})),get:p=>JSON.parse(ctx.doGet({parameter:p}))};
}
test('受け口は合言葉がないと保存も確認もできない',()=>{
 const tok='A'.repeat(16)+'b-_'+'c'.repeat(13), r=receiver(tok), f=[{name:'競輪Ver3_x.txt',text:'1'}];
 assert.equal(r.post({app:'keirin-v3',files:f}).ok,false);
 assert.equal(r.post({app:'keirin-v3',token:'B'.repeat(tok.length),files:f}).ok,false);
 assert.equal(r.get({check:'1'}).ok,false);
 assert.equal(r.post({app:'keirin-v3',token:tok,files:[...f,{name:'../x.txt',text:'2'}]}).ok,true);
 assert.deepEqual(r.saved,['競輪Ver3_x.txt']);
 assert.equal(r.get({check:'1',t:tok}).ok,true);
 assert.equal(r.post({app:'keirin-v3',token:tok,files:Array(61).fill(f[0])}).ok,false);
 const blank=receiver(null);assert.equal(blank.post({app:'keirin-v3',token:'__TOKEN__',files:f}).ok,false);
});
