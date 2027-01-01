// 新しいやり方（7.0.0：レースごとに区分と方式を判別して、全部のレースを予想する）の1日を、作り物のサイトで動かす、試験の土台。
//  どれも、本番と同じ部品（取りに行く段取り・記録・学び）を、時計を早送りして動かす。名前と数字は、すべて架空
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {makeSite} from './site.mjs';
import {site as otoSite} from './oto-site.mjs';
import {funeWorld} from './fune-world.mjs';
import {site as funeSite} from './fune-site.mjs';
import {keibaWorld} from './keiba-world.mjs';
import {keibaSite} from './keiba-site.mjs';
import {chihouWorld} from './chihou-world.mjs';
import {chihouSite} from './chihou-site.mjs';
import {createFetcher} from '../fetcher.mjs';
import {createAuto} from '../auto/index.mjs';
import {createFune} from '../fune/index.mjs';
import {createKeiba} from '../keiba/index.mjs';
import {createChihou} from '../chihou/index.mjs';
import {System,emptyState} from '../core/system.mjs';
export const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'keirin-hi-'));t?.after?.(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const at=(day,hm)=>Date.parse(day+'T'+hm+':00+09:00'),iso=t=>new Date(t).toISOString();
// どの競技も、{sys, fetch(), summary(), detail(id), now(), told, seen, until(時刻)} の同じ形で返す。until は、その時刻まで時計を進める
export function keirinHi(t,{day='2026-12-23',places=['熊本','宇都宮'],rounds=8,every=22,seed=21,fault=0,home=tmp(t),shiki=true,kiroku=true,houMin=.008}={}){
  let clock=iso(at(day,'07:00'));const now=()=>clock,sys=new System(emptyState(clock),{now}),S=makeSite({day,places,rounds,every,seed,now,shiki}),told=[];let q=Promise.resolve();const run=fn=>{const p=q.then(fn);q=p.catch(()=>{});return p};
  // 作り物の世界は、選手の力の差が小さく、3連単の見込みが本物より低い。本物の下限のままだと全部見送りになるので、下限だけ下げて始める（記録に残すので、控えから戻しても同じ）
  if(houMin){sys.append('adopt',{kind:'policy',value:{...sys.pol,houMin},change:'試験の下限'});sys.rebuild()}
  const f=createFetcher({home,getSys:()=>sys,run,save:()=>{},backup:async()=>{},now,fetchImpl:S.fetchImpl(fault),sleep:async()=>{},notify:(a,b)=>told.push(a+' '+b)});f.set({enabled:true,kiroku,hoka:false});
  return {S,f,sys,home,now,told,seen:S.hits,races:[...S.races.values()].map(r=>({id:r.id,close:r.close})),fetch:()=>f.status(),summary:()=>({...sys.screen(),fetch:f.status()}),detail:id=>sys.detail(id,f.asaOf(id)),tobu(hm){clock=iso(at(day,hm))},async until(hm,step=60){for(let x=Date.parse(clock)+step*1e3;x<=at(day,hm);x+=step*1e3){clock=iso(x);await f.tick()}}};
}
export function autoHi(t,{races=8,home=tmp(t),kiroku=true}={}){
  const S=otoSite({races,shiki:true,tsuzuku:true}),told=[],day='2026-12-25';S.at(iso(at(day,'08:00')));const A=createAuto({home,now:S.now,fetchImpl:S.f,sleep:async()=>{},notify:(a,b)=>told.push(a+' '+b),settings:()=>({kiroku,leadLast:5})});
  return {S,A,sys:A.sys,home,now:S.now,told,seen:S.seen,fetch:()=>A.fetch(),summary:()=>A.summary(),detail:id=>A.detail(id),tobu(hm){S.at(iso(at(day,hm)))},async until(hm,step=30){while(Date.parse(S.now())<at(day,hm)){await A.T.tick();S.step(step)}}};
}
const hako=(S,A,told,day,extra={})=>({S,A,now:S.now,told,seen:S.seen,get sys(){return A.sys},fetch:()=>A.fetch(),summary:()=>A.summary(),detail:id=>A.detail(id),async until(hm,step=30,d=day){while(Date.parse(S.now())<at(d,hm)){await A.tick();S.step(step)}},...extra});
export async function funeHi(t,{seed=21,places=[2,12,24],people=60,days=8,home=tmp(t),kiroku=true,cast=()=>'まだ',o={},W=funeWorld({seed,places,people,shiki:true}),from='2026-12-28T05:30:00Z'}={}){
  const S=funeSite(W,cast,o),told=[];S.at(from);const A=createFune({home,now:S.now,fetchImpl:S.f,sleep:async()=>{},notify:(a,b)=>told.push(a+' '+b),days,settings:()=>({kiroku,leadLast:5}),ren:{breath:async()=>{}}});A.set(true);for(let i=0;i<14;i++){await A.tick();S.step(30)}
  S.at('2026-12-28T20:20:00Z');return hako(S,A,told,'2026-12-29',{W,home,day:'2026-12-29'});
}
export async function keibaHi(t,{seed=5,home=tmp(t),kiroku=true,W=keibaWorld({seed,places:[6,9],from:'2026-11-01',to:'2026-12-31',shiki:true}),site:o={}}={}){
  const S=keibaSite(W,{at:'2026-12-24T10:00:00Z',...o}),told=[],A=createKeiba({home,now:S.now,fetchImpl:S.f,sleep:async()=>{},notify:(a,b)=>told.push(a+' '+b),settings:()=>({kiroku,leadLast:5}),ren:{breath:async()=>{}}});A.set(true);for(let i=0;i<140;i++){await A.tick();S.step(30)}
  S.at('2026-12-25T21:00:00Z');return hako(S,A,told,'2026-12-26',{W,home,day:'2026-12-26'});
}
export async function chihouHi(t,{seed=3,home=tmp(t),kiroku=true,W=chihouWorld({seed,pool:200,to:'2026-12-31',shiki:true}),site:o={}}={}){
  const S=chihouSite(W,{at:'2026-12-27T15:06:00Z',...o}),told=[],A=createChihou({home,now:S.now,fetchImpl:S.f,notify:(a,b)=>told.push(a+' '+b),settings:()=>({kiroku,leadLast:5})});A.set(true);return hako(S,A,told,'2026-12-28',{W,home,day:'2026-12-28'});
}
