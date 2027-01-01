import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,HouYard} from '../core/system.mjs';
import {AutoSystem,PayYard} from '../auto/hontai.mjs';
import {FuneSystem} from '../fune/hontai.mjs';
import {KeibaSystem} from '../keiba/hontai.mjs';
import {ChihouSystem} from '../chihou/hontai.mjs';
import {compareEV} from '../core/yard.mjs';
import {MODE} from '../core/policy.mjs';

// 架空の確定結果と、7.0以降の圧縮した分析。旧形式の keys/q は持っていない。
const now=()=> '2027-01-01T01:00:00Z',id='2026-12-31|試験場|1';
const result={kind:'normal',k:'1-2-3',pay:520,pays:[['T:1',190],['F:1',130],['W:1-2',260]],finish:[1,2,3,4,5,6].map(n=>({n,rank:String(n)}))};
const lite={result,hou:{list:[{h:'T',k:['T:1'],p:[.4],y:[200]},{h:'F',k:['F:1'],p:[.7],y:[130]},{h:'W',k:['W:1-2'],p:[.3],y:[250]}]}};
for(const [sport,C] of [['fune',FuneSystem],['auto',AutoSystem],['keiba',KeibaSystem],['chihou',ChihouSystem]])test(sport+'：方式別の確定結果の比較が旧形式を参照して例外にならない',()=>{
  const S=new C(emptyState(now(),sport),{now});
  S.brain.derived.set(id,{lite});
  const Y=S.newYard();Y.add({id,result});
  const a=new Map([[id,{tk:'F:1',stake:100,hit:true}]]),b=new Map([[id,{tk:'W:1-2',stake:100,hit:true}]]);
  const v=compareEV(Y,a,b,[id]);
  assert.deepEqual(v.ev,[130,260],'方式ごとの確定払戻をそのまま数える');
  assert.ok(Number.isFinite(v.sd)&&v.sd>0);
  assert.ok(Y instanceof HouYard);
});
test('旧形式の検証を行う場合だけ旧PayYardを使う',()=>{
  const old=MODE.hou;try{MODE.hou=false;const S=new FuneSystem(emptyState(now(),'fune'),{now});assert.ok(S.newYard() instanceof PayYard)}finally{MODE.hou=old}
});
test('競艇タブの集計：過去の確定レース・変更後の検証があっても開ける（記録は変更しない）',()=>{
  const S=new FuneSystem(emptyState(now(),'fune'),{now});
  const r={id,sport:'fune',source:'v5',venue:'試験場',date:'2026-12-31',round:1,grade:'不明',div:'',riders:[1,2,3,4,5,6].map(n=>({n,name:'見本'+n,win:8-n*.6,cls:'A1'})),odds:[],at:'2026-12-31T01:00:00Z',close:'2026-12-31T01:30:00Z',groups:[],scratched:[],weather:null,result:{...result,pays:[...result.pays,['Q:1-2',330],['E:1>2',550],['S:1>2>3',810]]}};
  S.append('import',{from:'試験',races:[r]});S.rebuild();
  const h=S.outcome(S.pol).get(id).f.hou,prev={...S.pol,houOff:[h]};
  assert.notEqual(S.outcome(prev).get(id).tk,S.outcome(S.pol).get(id).tk);
  S.state.loop.post=[{kind:'policy',prev,value:S.pol,since:0,done:false,change:'試験'}];
  const before=JSON.stringify(S.state.events),summary=S.screen();
  assert.equal(summary.sport,'fune');assert.equal(summary.postChecks[0].n,1);
  assert.deepEqual([summary.postChecks[0].was.back,summary.postChecks[0].now.back],[130,190]);
  assert.equal(JSON.stringify(S.state.events),before);
  assert.ok(S.verify().ok);
});
