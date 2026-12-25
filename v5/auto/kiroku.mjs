// オートレースの記録（6.27.0）：足すだけの出来事を1行ずつ書く（auto/kiroku.jsonl）。競輪の記録とは分ける。前の出来事の指紋をつなぐので、書き換えや抜けが分かる。
// 出来事：card（出走表）・yosou（予想）・result（結果）。予想は、締切より前に記録したものだけを成績に数える
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {lines,writeAtomic} from '../store.mjs';
import {Brain,SEEDS,TEAM,features,picks,score,market,BUY} from './yosoku.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const hashOf=e=>sha(JSON.stringify([e.seq,e.at,e.type,e.data,e.prev]));
export const FORMAT='keirin-auto-1',GEN=2;
// 指紋がつながる所までを返す
export function check(events){const ok=[];let prev='';for(const e of events||[]){if(!e||e.seq!==ok.length+1||e.prev!==prev||e.hash!==hashOf(e))break;ok.push(e);prev=e.hash}return ok}

export class Kiroku{
  constructor(dir,{now=()=>new Date().toISOString(),log=()=>{}}={}){
    this.dir=dir;this.now=now;this.log=log;this.file=path.join(dir,'kiroku.jsonl');this.teamFile=path.join(dir,'kumi.json');fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const got=[];if(fs.existsSync(this.file))for(const l of lines(this.file)){if(!l.trim())continue;try{got.push(JSON.parse(l))}catch{break}}
    const ok=check(got);
    // 途中で切れた行があれば、元のファイルを残してから、つながる所までに直す
    if(fs.existsSync(this.file)){const text=ok.map(e=>JSON.stringify(e)+'\n').join('');if(Buffer.byteLength(text)!==fs.statSync(this.file).size){fs.copyFileSync(this.file,this.file+'.kowareta');writeAtomic(this.file,text);log('オート：記録の終わりが切れていたので、つながる所（'+ok.length+'件）までに直しました')}}
    this.load(ok);
  }
  load(events){
    this.events=[];this.races=new Map();this.rows=[];
    let team=null;try{team=JSON.parse(fs.readFileSync(this.teamFile,'utf8'))}catch{}
    // 組は、作り（GEN）が同じときだけ引き継ぐ。変わったら、初めの組から全部の記録で学び直す
    const same=team?.gen===GEN&&Array.isArray(team.params)&&team.params.length>=3;this.brain=new Brain(same?team.params.slice(0,TEAM):SEEDS,same?team.pens||[]:[]);if(!same)team=null;this.brain.rounds=team?.rounds||0;this.brain.changes=team?.changes||0;
    for(const e of events)this.apply(e);
  }
  append(type,data){const last=this.events.at(-1),e={seq:this.events.length+1,at:this.now(),type,data,prev:last?.hash||''};e.hash=hashOf(e);fs.appendFileSync(this.file,JSON.stringify(e)+'\n',{mode:0o600});this.apply(e);return e}
  apply(e){
    this.events.push(e);const d=e.data;
    if(e.type==='card')this.races.set(d.id,{...(this.races.get(d.id)||{}),...d,cardAt:e.at});
    else if(e.type==='yosou'){const r=this.races.get(d.id);if(r){r.yosou={...d,at:e.at};r.times=(r.times||0)+1}}
    else if(e.type==='result'){const r=this.races.get(d.id);if(!r||r.result)return;r.result={...d,at:e.at};
      if(d.state!=='確定'||!d.k)return;
      const F=features(r);if(d.finish.slice(0,3).some(f=>!F.n.includes(f.n)))return;
      this.brain.add({F,finish:d.finish,k:d.k});
      // 点数：締切前の予想だけを数える
      const y=r.yosou;if(y&&Date.parse(y.at)<Date.parse(r.close)){const M=y.odds?.length?market(y.odds):null;this.rows.push({id:r.id,p:y.all?.[d.k]??null,q:M?.get(d.k)??null,m:Object.keys(y.all||{}).length})}}
  }
  saveTeam(){try{writeAtomic(this.teamFile,JSON.stringify({gen:GEN,params:this.brain.params,pens:this.brain.pens,rounds:this.brain.rounds,changes:this.brain.changes}))}catch{}}
  loop(){const c=this.brain.changes,x=this.brain.loop();if(this.brain.changes!==c||this.brain.rounds%50===0)this.saveTeam();return x}
  card(d){return this.append('card',d)}
  // 予想して記録する。odds は買い目の候補を選ぶためだけに使う
  yosou(id,odds){
    const r=this.races.get(id);if(!r||r.result)return null;const P=this.brain.predict(features(r)),all=Object.fromEntries(P.map(x=>[x.k,+x.p.toFixed(5)]));
    return this.append('yosou',{id,trial:r.riders.some(x=>!x.gone&&x.trial!=null),learned:this.brain.done.length,all,odds:odds||null,picks:picks(P,odds),buy:BUY});
  }
  result(id,d){return this.append('result',{id,...d})}
  view(r){const y=r.yosou,ok=!!y&&Date.parse(y.at)<Date.parse(r.close),P=ok?Object.entries(y.all).map(([k,p])=>({k,p,o:y.odds?.find(o=>o.k===k)?.o??null})).sort((a,b)=>b.p-a.p):[],hit=ok&&r.result?.k?y.picks.find(p=>p.k===r.result.k):null;
    return {id:r.id,place:r.place,no:r.no,date:r.date,close:r.close,basis:r.basis,track:r.track,distance:r.distance,cars:r.riders.filter(x=>!x.gone).length,trial:!!y?.trial,at:ok?y.at:null,picks:ok?y.picks:[],top:P.slice(0,3),
      riders:r.riders.map(x=>({n:x.n,name:x.name,hande:x.hande,trial:x.trial,gone:x.gone})),
      result:r.result?{state:r.result.state,k:r.result.k,pay:r.result.pay,rank:ok&&r.result.k?P.findIndex(x=>x.k===r.result.k)+1||null:null,finish:(r.result.finish||[]).slice(0,3).map(f=>f.n)}:null,
      chance:ok?Math.min(1,y.picks.reduce((a,p)=>a+p.p,0)):0,stake:ok?100*y.picks.length:0,back:hit&&r.result.pay?r.result.pay:0,hit:!!hit}}
  summary(day){
    const V=[...this.races.values()].map(r=>this.view(r)),done=V.filter(v=>v.result?.state==='確定'&&v.at),buys=done.filter(v=>v.picks.length&&!(v.hit&&!v.back)),sum=k=>buys.reduce((a,v)=>a+v[k],0);
    return {today:V.filter(v=>v.date===day).sort((a,b)=>a.close.localeCompare(b.close)),days:[...new Set(done.map(v=>v.date))].sort().reverse().slice(0,14).map(d=>{const L=buys.filter(v=>v.date===d);return {day:d,n:done.filter(v=>v.date===d).length,hit:L.filter(v=>v.hit).length,stake:L.reduce((a,v)=>a+v.stake,0),back:L.reduce((a,v)=>a+v.back,0)}}),
      total:{n:done.length,buys:buys.length,hit:buys.filter(v=>v.hit).length,stake:sum('stake'),back:sum('back'),top1:done.filter(v=>v.result.rank===1).length,top3:done.filter(v=>v.result.rank&&v.result.rank<=3).length,noPay:done.length-buys.length},
      score:score(this.rows),learned:this.brain.done.length,events:this.events.length,loop:{rounds:this.brain.rounds,changes:this.brain.changes,team:this.brain.team.length,top:this.brain.done.length?this.brain.top():[]}};
  }
  export(extra={}){return {format:FORMAT,at:this.now(),events:this.events,...extra}}
  // 控えから戻す：指紋を確かめ、今の記録より長く、今の記録の続きになっているものだけ（空なら、どれでもよい）
  import(json){
    if(json?.format!==FORMAT)throw Error('オートレースの控えではありません');const ok=check(json.events);
    if(ok.length!==json.events.length)throw Error('控えの記録がつながっていません（'+ok.length+'件目まで）');
    if(ok.length<=this.events.length)throw Error('今の記録（'+this.events.length+'件）の方が新しいので、戻しません');
    if(this.events.length&&ok[this.events.length-1].hash!==this.events.at(-1).hash)throw Error('今の記録とつながらない控えなので、戻しません');
    writeAtomic(this.file,ok.map(e=>JSON.stringify(e)+'\n').join(''));this.load(ok);return ok.length;
  }
}
