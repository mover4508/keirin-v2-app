// 過去の記録で、予想時点の情報だけを使って時系列に再現する（node scripts/backtest.mjs 記録.json）。
import fs from 'node:fs';
import {fromV4} from '../core/import.mjs';
import {replay,settled} from '../core/brain.mjs';
const json=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const {races,skipped}=fromV4(json);
const t0=Date.now();const B=replay(races);const ms=Date.now()-t0;
let n=0,hit=0,stake=0,back=0,v4hit=0,v4stake=0,v4back=0,lm=0,lk=0;const byType={};
for(const r of races){const d=B.derived.get(r.id);if(!settled(r)||!d?.decision)continue;n++;
  hit+=d.hit?1:0;stake+=d.stake;back+=d.back;
  const t=byType[d.type]??={n:0,hit:0,stake:0,back:0};t.n++;t.hit+=d.hit?1:0;t.stake+=d.stake;t.back+=d.back;
  const vt=r.v4.tickets;v4stake+=100*vt.length;if(vt.some(x=>x.k===r.result.k)){v4hit++;v4back+=r.result.pay}
}
for(const x of B.loss){lm+=x.model;lk+=x.market}
console.log({skipped:skipped.length,settled:n,ms,levels:B.meta.levels.length+1});
console.log('Ver.5再現',{hit,stake,back,roi:(back/stake*100).toFixed(1)+'%'},'Ver.4実績',{hit:v4hit,stake:v4stake,back:v4back,roi:(v4back/v4stake*100).toFixed(1)+'%'});
console.log('区分別',byType);
console.log('対数損失 平均 モデル',(lm/B.loss.length).toFixed(4),'市場',(lk/B.loss.length).toFixed(4));
const s=B.meta.summary();console.log(JSON.stringify(s.perLevel),s.best.map(b=>b.scope+' η'+b.eta+' 強'+b.sharp+' '+b.influence.toFixed(3)).join(' / '));
const r=races.at(-1);const w=B.meta.engineWeights(r,'標準');console.log([...w.keys()].sort((a,b)=>w[b]-w[a]).slice(0,8).map(i=>(i+1)+':'+w[i].toFixed(3)).join(' '));
