// オートレースの記録（6.27.0）：足すだけの出来事を1行ずつ書く（auto/kiroku.jsonl）。競輪の記録とは分ける。前の出来事の指紋をつなぐので、書き換えや抜けが分かる。
// 出来事：hashiri（選手の過去走）・card（出走表）・result（結果）・chaku（後から出そろった、全員の着順とタイム）。取ってきた物を、そのまま残す所。
//  6.45.0から、予想・成績・学習は本体（auto/hontai.mjs、競輪と同じ部品）がする。前の版が書いた yosou（予想）は、本体へ引き継ぐために読むだけで、もう書かない
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {lines,writeAtomic} from '../store.mjs';
import {Gaps,derive,kindOf} from './yosoku.mjs';
import {verifiedPayoutAdd} from '../core/houshiki.mjs';
import {PLACES,runKey,baOf} from './yomi.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const hashOf=e=>sha(JSON.stringify([e.seq,e.at,e.type,e.data,e.prev]));
export const FORMAT='keirin-auto-1';
// 指紋がつながる所までを返す
export function check(events){const ok=[];let prev='';for(const e of events||[]){if(!e||e.seq!==ok.length+1||e.prev!==prev||e.hash!==hashOf(e))break;ok.push(e);prev=e.hash}return ok}

const complete=(d,r)=>{const valid=w=>typeof w.k==='string'&&w.k.split('-').length===3&&new Set(w.k.split('-')).size===3&&w.k.split('-').every(n=>/^\d$/.test(n)&&(+n>=1&&+n<=8)&&(!r?.riders?.length||r.riders.some(x=>+x.n===+n)))&&Number.isFinite(+w.pay)&&+w.pay>=100;return d?.state==='中止'||(d?.state==='確定'&&(d.wins?.length>1?d.wins.every(valid):valid(d)))};
const rawNormal=r=>r?.state==='確定'&&!(r.wins?.length>1)?{...r,kind:'normal'}:null;
export class Kiroku{
  constructor(dir,{now=()=>new Date().toISOString(),log=()=>{}}={}){
    this.dir=dir;this.now=now;this.log=log;this.file=path.join(dir,'kiroku.jsonl');fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const got=[];if(fs.existsSync(this.file))for(const l of lines(this.file)){if(!l.trim())continue;try{got.push(JSON.parse(l))}catch{break}}
    const ok=check(got);
    // 途中で切れた行があれば、元のファイルを残してから、つながる所までに直す
    if(fs.existsSync(this.file)){const text=ok.map(e=>JSON.stringify(e)+'\n').join('');if(Buffer.byteLength(text)!==fs.statSync(this.file).size){fs.copyFileSync(this.file,this.file+'.kowareta');writeAtomic(this.file,text);log('オート：記録の終わりが切れていたので、つながる所（'+ok.length+'件）までに直しました')}}
    this.load(ok);
  }
  load(events){
    this.events=[];this.races=new Map();this.runs=new Map();this.gaps=new Gaps();this.known=new Map();
    // 6.28までの記録は、走路を読み違えていた。過去走に書かれた本当の走路で直してから学ぶ
    for(const e of events)if(e.type==='hashiri')for(const L of Object.values(e.data.runs))for(const x of L)this.known.set(runKey(x),x[7]);
    for(const e of events)this.apply(e);
  }
  append(type,data){const last=this.events.at(-1),e={seq:this.events.length+1,at:this.now(),type,data,prev:last?.hash||''};e.hash=hashOf(e);fs.appendFileSync(this.file,JSON.stringify(e)+'\n',{mode:0o600});this.apply(e);return e}
  // 下見（6.52.0）：試走タイムが出る前の出走表を、予想できる形にするだけ。記録には残さない
  shitami(d){
    const gaps=this.gaps.get(),kind=kindOf(d.track);
    return {...d,gaps,cardAt:this.now(),riders:d.riders.map(({runs,x,...r})=>{const m=new Map(this.runs.get(r.code)||[]);for(const y of runs||[])if(!m.has(runKey(y)))m.set(runKey(y),y);
      return {...r,dev:r.dev??(x?.raceDev>0?x.raceDev/1000:null),d:r.code?derive(r,[...m.values()].filter(y=>y[0]<d.date),kind,gaps,d.date,baOf(d.place)):null}})};
  }
  apply(e){
    this.events.push(e);const d=e.data;
    if(e.type==='hashiri'){for(const [code,L] of Object.entries(d.runs)){let m=this.runs.get(code);if(!m)this.runs.set(code,m=new Map());for(const x of L){const k=runKey(x);if(!m.has(k)){m.set(k,x);this.gaps.add(x,code)}}}}
    else if(e.type==='card'){
      const track=d.v>=2?d.track:this.oldTrack(d),gaps=this.gaps.get(),kind=kindOf(track);
      this.races.set(d.id,{...(this.races.get(d.id)||{}),...d,track,gaps,cardAt:e.at,
        riders:d.riders.map(r=>({...r,dev:r.dev??(r.x?.raceDev>0?r.x.raceDev/1000:null),d:r.code?derive(r,[...(this.runs.get(r.code)?.values()||[])].filter(x=>x[0]<d.date),kind,gaps,d.date,baOf(d.place)):null}))});
    }
    else if(e.type==='yosou'){const r=this.races.get(d.id);if(r)r.yosou={...d,at:e.at}}
    else if(e.type==='result'){const r=this.races.get(d.id);if(r&&!r.result)r.result={...d,at:e.at}}
    else if(e.type==='result-fix'){const r=this.races.get(d.id);if(r?.result&&!complete(r.result,r)&&d.state==='確定'&&complete(d,r))r.result={...d,at:e.at}}
    else if(e.type==='payout-fill'){const r=this.races.get(d.id);if(r?.result){const got=new Map(r.result.pays||[]);for(const [k,p] of d.paysAdd||[])if(!got.has(k))got.set(k,p);r.result={...r.result,pays:[...got],...(r.result.finish?.length>=3?{}:{finish:d.finish})}}}
    else if(e.type==='chaku'){const r=this.races.get(d.id);if(r&&!r.full)r.full=d.finish}
  }
  // 6.28までの出走表の走路：過去走に出ていればその値、無ければ試走タイムの高さから
  oldTrack(d){const c=PLACES.find(p=>p.name===d.place)?.code,k=this.known.get(d.date+'|'+c+'|'+d.no);if(k)return k;const T=d.riders.map(r=>r.trial).filter(x=>x>0),m=T.length?T.reduce((a,x)=>a+x,0)/T.length:null;return m==null?d.track:m>=3.55?'湿':m>=3.43?'斑':'良'}
  // 出走表を記録する。選手の過去走は、まだ持っていない分だけを、別の出来事（hashiri）として先に書く
  card(d){
    const add={},riders=d.riders.map(({runs,x,...o})=>{const r=Object.fromEntries(Object.entries(o).filter(([,v])=>v!=null&&v!==false)),m=this.runs.get(r.code),L=(runs||[]).filter(x=>!m?.has(runKey(x)));if(r.code&&L.length)add[r.code]=L;return r});
    if(Object.keys(add).length)this.append('hashiri',{runs:add});
    return this.append('card',{v:2,...d,riders});
  }
  result(id,d){const r=this.races.get(id);if(!complete(d,r))return null;if(r?.result){if(complete(r.result,r)){const add=verifiedPayoutAdd(rawNormal(r.result),rawNormal(d));return add.length?this.append('payout-fill',{id,paysAdd:add,finish:d.finish}):null}if(d.state!=='確定')return null;return this.append('result-fix',{id,...d})}return this.append('result',{id,...d})}
  chaku(id,finish){return this.append('chaku',{id,finish})}
  // 4着より後ろがまだのレース（3日前まで）。新しい順
  lacking(since){return [...this.races.values()].filter(r=>r.date>=since&&r.result?.state==='確定'&&r.result.k&&!r.full&&!r.result.full&&r.result.finish.length<4).sort((a,b)=>b.close.localeCompare(a.close))}
  export(extra={}){return {format:FORMAT,at:this.now(),events:this.events,...extra}}
  // 控えから戻す：指紋を確かめ、今の記録より長く、今の記録の続きになっているものだけ（空なら、どれでもよい）
  import(json){
    if(json?.format!==FORMAT)throw Error('オートレースの控えではありません');const ok=check(json.events);
    if(ok.length!==json.events.length)throw Error('控えの記録がつながっていません（'+ok.length+'件目まで）');
    if(ok.length<=this.events.length)throw Error('今の記録（'+this.events.length+'件）の方が新しいので、戻しません');
    if(this.events.length&&ok[this.events.length-1].hash!==this.events.at(-1).hash)throw Error('今の記録とつながらない控えなので、戻しません');
    writeAtomic(this.file,ok.map(e=>JSON.stringify(e)+'\n').join(''));
    this.load(ok);return ok.length;
  }
}
