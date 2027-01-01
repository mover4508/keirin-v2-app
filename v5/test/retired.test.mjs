import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {retiredStatus,purgeRetired} from '../retired.mjs';
import {assertKeirinImport} from '../core/keirin-only.mjs';
test('削除対象は4競技の直接フォルダだけ：別のフォルダ、リンク、追加のバックアップは残す',t=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'retired-test-'));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const home=path.join(base,'keirin-data'),dest=path.join(base,'outside');fs.mkdirSync(home);fs.mkdirSync(dest);
  fs.writeFileSync(path.join(dest,'toru.json'),'outside');fs.symlinkSync(dest,path.join(home,'auto'));
  fs.mkdirSync(path.join(home,'fune'));fs.writeFileSync(path.join(home,'fune','toru.json'),'data');
  fs.mkdirSync(path.join(home,'keiba'));fs.writeFileSync(path.join(home,'keiba','unknown.txt'),'unknown');
  fs.mkdirSync(path.join(home,'chihou'));fs.writeFileSync(path.join(home,'chihou','yosou.jsonl'),'data');fs.writeFileSync(path.join(home,'chihou','chihou-hikae.json'),'backup');
  fs.writeFileSync(path.join(home,'state.json'),'keirin');
  assert.deepEqual(retiredStatus(home).sports.map(x=>x.state),['blocked','present','blocked','blocked']);
  assert.throws(()=>purgeRetired(home,'bad'));assert.ok(fs.existsSync(path.join(home,'fune')));
  const r=purgeRetired(home,'other-four-device-data-only');assert.deepEqual(r.removed,['競艇']);assert.equal(r.blocked.length,3);
  assert.equal(fs.readFileSync(path.join(dest,'toru.json'),'utf8'),'outside');assert.equal(fs.readFileSync(path.join(home,'state.json'),'utf8'),'keirin');
  assert.equal(fs.readFileSync(path.join(home,'chihou','chihou-hikae.json'),'utf8'),'backup');
});
test('他競技の控えは旧共通形式でも拒否し、競輪の元データを変更しない',()=>{
  const x={format:'keirin-v5',events:[]};assert.equal(assertKeirinImport(x),x);
  for(const sport of ['auto','fune','keiba','chihou']){assert.throws(()=>assertKeirinImport({...x,sport}));assert.throws(()=>assertKeirinImport({format:'keirin-'+sport+'-pack'}))}
});
