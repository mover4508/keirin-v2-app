// 予想の作り方を、過去の全レースで比べる（6.57.0、競艇・中央競馬）
//  前は、買ったレース（1日に数十）だけで案を比べていた。手元には、公式が配っている全レースの成績が数千あるので、学習のループ（core/loop.mjs）が、そちらで比べるようにする。
//  ・古い日から順に「その日より前の成績だけで材料を作る」ので、先の結果は1つも混ざらない。初めの warm 日は、学ぶだけで数えない
//  ・使うレースの組は、7日ごとの腕試しと同じ日までで止める（1件ごとに中身が変わると、いつまでも調べ終わらないため）
//  ・名前は入れない。スマホの記憶を使いすぎないように、新しい方から ZEN.days 日分だけ
import zlib from 'node:zlib';
import {sortRaces} from '../core/brain.mjs';
import {tyokuIn} from './manabi.mjs';
export const ZEN={days:45,min:300};
// 過去の全レースの置き場所（6.63.0）：60レースずつ縮めた形で持ち、使うときに、使う分だけほどく。順番は、締切の早い順
//  前は、約7,000レースを全部ほどいたまま持っていて、それだけでメモリを約130MB使っていた（競馬の1年分がそろうと、さらに増える）。今は約4MB。ほどく時間は、1回たどる計算の1〜2％。メモリを多く使うプログラムほど、スマホに止められやすい
//  （12/29の15:55に、259MBまで増えたサーバーがスマホに止められ、54分止まった）
export class Hako{
  constructor(size=60){Object.assign(this,{size,sorted:true,box:[],now:[],dates:[]})}
  push(...L){for(const r of L){this.dates.push(r.date);this.now.push(r);if(this.now.length>=this.size)this.shut()}}
  shut(){if(this.now.length)this.box.push(zlib.brotliCompressSync(JSON.stringify(this.now),{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:4}}));this.now=[];return this}
  get length(){return this.dates.length}
  *[Symbol.iterator](){for(const b of this.box)yield* JSON.parse(zlib.brotliDecompressSync(b,{maxOutputLength:50e6}).toString('utf8'));yield* this.now}
  map(f){const out=[];let i=0;for(const r of this)out.push(f(r,i++));return out}
  filter(f){const out=[];let i=0;for(const r of this)if(f(r,i++))out.push(r);return out}
  every(f){let i=0;for(const r of this)if(!f(r,i++))return false;return true}
  toJSON(){return [...this]}
}
export async function createZenbu({kako,days,X,warm=10,breath=()=>new Promise(r=>setImmediate(r))}){
  const {Techo,studyRace,resultK}=X,fan=kako.fan?.newest?.id||null,T=new Techo(),races=new Hako(),L=days.slice(-(X.zenDays||ZEN.days));let used=0,from=null;
  // それより古い日は、手帳にだけ入れる（6.65.0。1年分あるとき。本番と同じ、よく埋まった手帳でくらべるため。レースは持たないので、メモリはほとんど増えない）
  for(const day of days.slice(0,-L.length)){const G=X.read(kako,day);if(G?.K){X.asa?.(T,G.C);T.add(G.K,G.C)}await breath()}
  for(const day of L){
    const G=X.read(kako,day),K=G?.K;if(!K)continue;
    X.asa?.(T,G.C);if(G.C){if(used===warm)from=day;used++;const list=[];
      for(const p of G.C.places)for(const race of p.races){const kp=K.places.find(q=>q.code===p.code),k=kp?.races.find(q=>q.no===race.no);if(!k?.boats.length||race.riders.length<X.min||X.skip?.(race))continue;
        const r=studyRace({day,venue:p.venue,race,k,res:resultK(k),techo:T,fan:kako.fan,tyoku:tyokuIn(G,p.venue,race.no),mae:X.mae?.(kp,race.no)});if(!r)continue;delete r.fetched;for(const b of r.riders){delete b.name;delete b.jn;delete b.code}list.push(r);if(list.length%40===0)await breath()}races.push(...sortRaces(list))}
    T.add(K,G.C);await breath();
  }
  const on=from?races.shut().dates.filter(d=>d>=from):[],n=on.length;
  return n<ZEN.min?null:{key:[X.key,X.rev,L[0],L.at(-1),races.length,...(fan?[fan]:[])].join('|'),races,n,from,mid:on[n>>1],until:L.at(-1),fan};
}
