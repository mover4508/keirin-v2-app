// オートレースの記録（6.27.0）：足すだけの出来事を1行ずつ書く（auto/kiroku.jsonl）。競輪の記録とは分ける。前の出来事の指紋をつなぐので、書き換えや抜けが分かる。
// 出来事：hashiri（選手の過去走）・card（出走表）・yosou（予想）・result（結果）・chaku（後から出そろった、全員の着順とタイム）。予想は、締切より前に記録したものだけを成績に数える
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {lines,writeAtomic} from '../store.mjs';
import {Brain,Kaikata,SEEDS,TEAM,Gaps,derive,kindOf,features,picks,power} from './yosoku.mjs';
import {timeRows} from './jikan.mjs';
import {gradeOf,BUY} from './yosoku.mjs';
import {shapes,kinds,causesOf,shapeOf,AUTO,autoKinds} from '../core/gaiin.mjs';
import {autoRules} from '../core/kimari.mjs';
import {PLACES,runKey} from './yomi.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const hashOf=e=>sha(JSON.stringify([e.seq,e.at,e.type,e.data,e.prev]));
export const FORMAT='keirin-auto-1',GEN=7;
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
    this.events=[];this.races=new Map();this.rows=[];this.runs=new Map();this.gaps=new Gaps();this.kau=[];this.known=new Map();this._why=null;
    // 6.28までの記録は、走路を読み違えていた。過去走に書かれた本当の走路で直してから学ぶ
    for(const e of events)if(e.type==='hashiri')for(const L of Object.values(e.data.runs))for(const x of L)this.known.set(runKey(x),x[7]);
    let team=null;try{team=JSON.parse(fs.readFileSync(this.teamFile,'utf8'))}catch{}
    // 組は、作り（GEN）が同じときだけ引き継ぐ。変わったら、初めの組から全部の記録で学び直す
    const same=team?.gen===GEN&&Array.isArray(team.params)&&team.params.length>=3;this.brain=new Brain(same?team.params.slice(0,TEAM):SEEDS,same?team.pens||[]:[],same?team.posts||[]:[]);if(!same)team=null;this.brain.rounds=team?.rounds||0;this.brain.changes=team?.changes||0;
    this.kai=new Kaikata(team?.buy?.b,team?.buy);
    for(const e of events)this.apply(e);
  }
  append(type,data){const last=this.events.at(-1),e={seq:this.events.length+1,at:this.now(),type,data,prev:last?.hash||''};e.hash=hashOf(e);fs.appendFileSync(this.file,JSON.stringify(e)+'\n',{mode:0o600});this.apply(e);return e}
  apply(e){
    this.events.push(e);const d=e.data;
    if(e.type==='hashiri'){for(const [code,L] of Object.entries(d.runs)){let m=this.runs.get(code);if(!m)this.runs.set(code,m=new Map());for(const x of L){const k=runKey(x);if(!m.has(k)){m.set(k,x);this.gaps.add(x,code)}}}}
    else if(e.type==='card'){
      const track=d.v>=2?d.track:this.oldTrack(d),gaps=this.gaps.get(),kind=kindOf(track);
      this.races.set(d.id,{...(this.races.get(d.id)||{}),...d,track,gaps,cardAt:e.at,
        riders:d.riders.map(r=>({...r,dev:r.dev??(r.x?.raceDev>0?r.x.raceDev/1000:null),d:r.code?derive(r,[...(this.runs.get(r.code)?.values()||[])].filter(x=>x[0]<d.date),kind,gaps,d.date):null}))});
    }
    else if(e.type==='yosou'){const r=this.races.get(d.id);if(r){if(!r.yosou)r.hajime=d.picks.map(p=>p.k);r.yosou={...d,at:e.at};r.times=(r.times||0)+1}}
    else if(e.type==='result'){const r=this.races.get(d.id);if(!r||r.result)return;r.result={...d,at:e.at};
      const y=r.yosou,ok=y&&Date.parse(y.at)<Date.parse(r.close);
      if(d.state!=='確定'||!d.k)return;
      const F=features(r);if(d.finish.slice(0,3).some(f=>!F.n.includes(f.n)))return;
      const memo=new Map();r.lesson={finish:d.finish,k:d.k,t:this.timeOf(r),at:keep=>{let f=memo.get(keep);if(!f){if(memo.size>12)memo.clear();memo.set(keep,f=features(r,keep))}return f}};
      // 買い方は、このレースの結果を学ぶ前の予想と、実際の払戻で確かめる
      if(d.pay)this.kau.push({id:r.id,k:d.k,pay:d.pay,P:this.brain.predict(r.lesson)});
      this.brain.add(r.lesson);
      // 予想の力：締切前の予想だけを数える
      if(ok)this.rows.push({id:r.id,p:y.all?.[d.k]??null,m:Object.keys(y.all||{}).length})}
    else if(e.type==='chaku'){const r=this.races.get(d.id);if(!r||r.full)return;r.full=d.finish;
      if(r.lesson&&r.lesson.finish.length<4&&r.lesson.finish.slice(0,3).every((f,i)=>f.n===d.finish[i]?.n))this.brain.more(r.lesson,d.finish)}
  }
  timeOf(r){const kind=kindOf(r.track);return timeRows(r,kind,r.gaps[kind],gradeOf)}
  // 6.28までの出走表の走路：過去走に出ていればその値、無ければ試走タイムの高さから
  oldTrack(d){const c=PLACES.find(p=>p.name===d.place)?.code,k=this.known.get(d.date+'|'+c+'|'+d.no);if(k)return k;const T=d.riders.map(r=>r.trial).filter(x=>x>0),m=T.length?T.reduce((a,x)=>a+x,0)/T.length:null;return m==null?d.track:m>=3.55?'湿':m>=3.43?'斑':'良'}
  team(){return {gen:GEN,params:this.brain.params,pens:this.brain.pens,rounds:this.brain.rounds,changes:this.brain.changes,buy:this.buyState(),posts:this.brain.checks}}
  saveTeam(){try{writeAtomic(this.teamFile,JSON.stringify(this.team()))}catch{}}
  buyState(){return {b:this.kai.b,rounds:this.kai.rounds,changes:this.kai.changes,posts:this.kai.posts}}
  // メタループ1回：予想の組と、買い方を1つずつ試す
  loop(){const g=this.trial();for(;;){const x=g.next();if(x.done)return x.value}}
  *trial(){const c=this.brain.changes+this.kai.changes,x=yield* this.brain.trial(this.gaiin().causes);this.kai.loop(this.kau);if(this.brain.changes+this.kai.changes!==c||this.brain.rounds%10===0)this.saveTeam();return x}
  // 出走表を記録する。選手の過去走は、まだ持っていない分だけを、別の出来事（hashiri）として先に書く
  card(d){
    const add={},riders=d.riders.map(({runs,x,...o})=>{const r=Object.fromEntries(Object.entries(o).filter(([,v])=>v!=null&&v!==false)),m=this.runs.get(r.code),L=(runs||[]).filter(x=>!m?.has(runKey(x)));if(r.code&&L.length)add[r.code]=L;return r});
    if(Object.keys(add).length){this.append('hashiri',{runs:add});
      // 6.28までの出走表の走路が、過去走でまちがいと分かったら、その分を直して学び直す
      const old=new Map([...this.races.values()].filter(r=>!r.v).map(r=>[r.date+'|'+PLACES.find(p=>p.name===r.place)?.code+'|'+r.no,r.track]));
      if(old.size&&Object.values(add).flat().some(x=>old.has(runKey(x))&&old.get(runKey(x))!==x[7])){this.saveTeam();this.load(this.events)}}
    return this.append('card',{v:2,...d,riders});
  }
  // 予想して記録する。オッズは受け取らない（6.30.0）
  yosou(id){
    const r=this.races.get(id);if(!r||r.result)return null;const P=this.brain.predict({at:keep=>features(r,keep),t:this.timeOf(r)}),all=Object.fromEntries(P.map(x=>[x.k,+x.p.toFixed(5)]));
    return this.append('yosou',{id,trial:r.riders.some(x=>!x.gone&&x.trial!=null),learned:this.brain.done.length,all,picks:picks(P,this.kai.b),buy:this.kai.b});
  }
  result(id,d){return this.append('result',{id,...d})}
  chaku(id,finish){return this.append('chaku',{id,finish})}
  // 4着より後ろがまだのレース（3日前まで）。新しい順
  lacking(since){return [...this.races.values()].filter(r=>r.date>=since&&r.result?.state==='確定'&&r.result.k&&!r.full&&!r.result.full&&r.result.finish.length<4).sort((a,b)=>b.close.localeCompare(a.close))}
  view(r){const y=r.yosou,ok=!!y&&Date.parse(y.at)<Date.parse(r.close),P=ok?Object.entries(y.all).map(([k,p])=>({k,p})).sort((a,b)=>b.p-a.p):[],W=r.result?.wins||(r.result?.k?[{k:r.result.k,pay:r.result.pay}]:[]),won=ok?W.filter(w=>y.picks.some(p=>p.k===w.k)):[],hit=won.length>0;
    return {id:r.id,place:r.place,no:r.no,date:r.date,close:r.close,basis:r.basis,track:r.track,distance:r.distance,cars:r.riders.filter(x=>!x.gone).length,trial:!!y?.trial,at:ok?y.at:null,picks:ok?y.picks.map(p=>({k:p.k,p:p.p})):[],top:P.slice(0,3),
      riders:r.riders.map(x=>({n:x.n,name:x.name||null,hande:x.hande??null,trial:x.trial??null,gone:!!x.gone,rank:x.rank||null})),
      result:r.result?{state:r.result.state,k:r.result.k||W.map(w=>w.k).join('・')||null,pay:r.result.pay??W[0]?.pay??null,rank:ok&&r.result.k?P.findIndex(x=>x.k===r.result.k)+1||null:null,finish:(r.result.finish||[]).slice(0,3).map(f=>f.n)}:null,
      chance:ok?Math.min(1,y.picks.reduce((a,p)=>a+p.p,0)):0,stake:ok?100*y.picks.length:0,back:won.reduce((a,w)=>a+(w.pay||0),0),hit,
      ...(ok&&!hit&&r.result?.k&&y.picks.length?{miss:shapeOf(y.picks.map(p=>p.k),r.result.k,(y.all[r.result.k]||0)>1/(y.buy?.ana||BUY.ana))}:{})}}
  // 決まりの点検（6.34.0、core/kimari.mjs）：オッズを使わない買い方（6.30.0）になってからの予想を見る
  kimari(){return autoRules([...this.races.values()].filter(r=>r.yosou?.buy?.ana).map(r=>{const y=r.yosou;return {label:+r.date.slice(5,7)+'/'+ +r.date.slice(8,10)+' '+r.place+' '+r.no+'R',date:r.date,picks:y.picks.map(p=>p.p),line:1/y.buy.ana,cap:Math.max(3,y.buy.cap||3),odds:'odds' in y||'votes' in y,late:Date.parse(y.at)>=Date.parse(r.close)}}))}
  // 外れの中身（6.33.0、core/gaiin.mjs）：締切前に出した予想だけで、見込みと実際を比べる
  gaiin(){
    if(this._why?.n===this.rows.length)return this._why.v;const S=[],M=[];
    for(const {id} of this.rows){const r=this.races.get(id),y=r.yosou,keys=Object.keys(y.all),p=Object.values(y.all),k=keys.indexOf(r.result.k),line=1/(y.buy?.ana||BUY.ana);if(k<0)continue;
      M.push({keys,p,y:k,of:autoKinds(r)});if(y.picks.length)S.push({keys,p,y:k,T:y.picks.map(x=>x.k),low:i=>p[i]>line})}
    const shape=shapes(S),kind=kinds(M,AUTO),v={shape,kinds:kind,from:M.length,causes:causesOf(shape,kind)};this._why={n:this.rows.length,v};return v;
  }
  // 締切前の決め直しは役に立っているか（6.43.0）：同じレースを、はじめの買い目のまま買った場合と比べる
  redo(){const o={n:0,changed:0,hit:[0,0],stake:[0,0],back:[0,0]};
    for(const r of this.races.values()){const y=r.yosou;if((r.times||0)<2||!r.hajime||r.result?.state!=='確定'||!r.result.k||Date.parse(y.at)>=Date.parse(r.close))continue;const T=[r.hajime,y.picks.map(p=>p.k)],W=r.result.wins||[{k:r.result.k,pay:r.result.pay}];o.n++;if(T[0].join()!==T[1].join())o.changed++;
      T.forEach((L,i)=>{const w=W.filter(x=>L.includes(x.k));o.stake[i]+=100*L.length;if(w.length){o.hit[i]++;o.back[i]+=w.reduce((a,x)=>a+(x.pay||0),0)}})}
    return o}
  dayView(day){return [...this.races.values()].filter(r=>r.date===day).map(r=>this.view(r))}
  summary(day){
    // 結果が出たレースは、もう変わらないので、1度作ったものを使い回す（6.42.0）
    const M=this._views||(this._views=new Map()),one=r=>{if(!r.result)return this.view(r);const c=M.get(r.id);if(c&&c.r===r.result&&c.y===r.yosou&&c.n===r.riders)return c.v;const v=this.view(r);M.set(r.id,{r:r.result,y:r.yosou,n:r.riders,v});return v};
    const V=[...this.races.values()].map(one),done=V.filter(v=>v.result?.state==='確定'&&v.at),buys=done.filter(v=>v.picks.length&&!(v.hit&&!v.back)),sum=k=>buys.reduce((a,v)=>a+v[k],0);
    // 結果のタブ（6.42.0）：今日より前の7日分と、まだ結果が来ていないレース（3日前まで）
    const ago=n=>new Date(Date.parse(day+'T00:00:00Z')-n*864e5).toISOString().slice(0,10),had=V.filter(v=>v.date<day&&v.result);
    return {day,races:had.filter(v=>v.date>=ago(7)),wait:V.filter(v=>v.date<day&&v.date>=ago(3)&&v.at&&!v.result),olderDays:new Set(had.filter(v=>v.date<ago(7)).map(v=>v.date)).size,
      today:V.filter(v=>v.date===day).sort((a,b)=>a.close.localeCompare(b.close)),days:[...new Set(done.map(v=>v.date))].sort().reverse().slice(0,14).map(d=>{const L=buys.filter(v=>v.date===d);return {day:d,n:done.filter(v=>v.date===d).length,hit:L.filter(v=>v.hit).length,stake:L.reduce((a,v)=>a+v.stake,0),back:L.reduce((a,v)=>a+v.back,0)}}),
      total:{n:done.length,buys:buys.length,hit:buys.filter(v=>v.hit).length,stake:sum('stake'),back:sum('back'),top1:done.filter(v=>v.result.rank===1).length,top3:done.filter(v=>v.result.rank&&v.result.rank<=3).length,noPay:done.length-buys.length},
      curve:buys.sort((a,b)=>a.close.localeCompare(b.close)).map(v=>({id:v.id,d:v.back-v.stake,hit:v.hit})),power:power(this.rows),gaiin:this.gaiin(),marks:[...this.races.values()].filter(r=>r.lesson&&r.riders.some(x=>x.mk)).length,learned:this.brain.done.length,events:this.events.length,loop:{rounds:this.brain.rounds,changes:this.brain.changes,team:this.brain.team.length,time:this.brain.timeShare,top:this.brain.done.length?this.brain.top():[],buyRounds:this.kai.rounds,buyChanges:this.kai.changes},buy:this.kai.b,redo:this.redo(),posts:[...this.kai.posts.map(x=>({...x,kind:'買い方'})),...this.brain.checks.map(x=>({...x,kind:'予想'}))].map(({kind,text,since,n,done,state})=>({kind,text,since,n,done,state:done?state:'確かめ中'})).sort((a,b)=>b.since-a.since),hashiri:[...this.runs.values()].reduce((a,m)=>a+m.size,0),riders:this.runs.size,gaps:this.gaps.get()};
  }
  export(extra={}){return {format:FORMAT,at:this.now(),events:this.events,...extra}}
  // 控えから戻す：指紋を確かめ、今の記録より長く、今の記録の続きになっているものだけ（空なら、どれでもよい）
  import(json){
    if(json?.format!==FORMAT)throw Error('オートレースの控えではありません');const ok=check(json.events);
    if(ok.length!==json.events.length)throw Error('控えの記録がつながっていません（'+ok.length+'件目まで）');
    if(ok.length<=this.events.length)throw Error('今の記録（'+this.events.length+'件）の方が新しいので、戻しません');
    if(this.events.length&&ok[this.events.length-1].hash!==this.events.at(-1).hash)throw Error('今の記録とつながらない控えなので、戻しません');
    writeAtomic(this.file,ok.map(e=>JSON.stringify(e)+'\n').join(''));
    // 控えに入っていた組と買い方も戻す（作りが同じときだけ使われる）
    if(json.組?.gen===GEN)try{writeAtomic(this.teamFile,JSON.stringify(json.組))}catch{}
    this.load(ok);return ok.length;
  }
}
