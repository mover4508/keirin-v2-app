// 中央競馬のまとめ役（6.55.0）：入れ物（控え・学び始め・腕試し・画面へ渡すもの）は、競艇と同じ部品（fune/index.mjs の createKyogi）。ここでは、ちがう所だけを決める
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createKyogi,unpackOf} from '../fune/index.mjs';
import {KeibaSystem,keibaState,toRace,studyRace} from './hontai.mjs';
import {KeibaTecho} from './techo.mjs';
import {createToru,CFG} from './toru.mjs';
import {SITE,readK,readB,resultOfK} from './yomi.mjs';
const hit=f=>{try{return f()}catch{return null}};
// 出馬表がもう無い日は、成績から作る（着順・時計・上がり・通過順は入れない。前の走りは、手帳から）
const cardOf=K=>({day:K.day,places:K.places.map(p=>({code:p.code,venue:p.venue,races:p.races.filter(r=>r.boats?.length).map(({boats,wins,going,sky,...r})=>({...r,riders:boats.map(({rank,note,time,c,a,bw,bd,...b})=>b)}))}))});
export const KEIBA_X={key:'keiba',Techo:KeibaTecho,studyRace,toRace,resultK:resultOfK,rev:6,zenDays:120,renDays:200,marks:{悪い馬場のレース:r=>/重|不良/.test(r.going||''),芝のレース:r=>r.surf==='芝'},count:t=>[...t.who.values()].reduce((a,x)=>a+x.length,0),min:5,least:100,rate:.75,
  // 新馬（走ったことのない馬ばかり）と障害は、材料が無いので予想しない
  skip:r=>r.fresh||r.surf==='障'||r.riders.filter(x=>!x.gone).length<5,
  // レースの選び方：頭数が多いので、ほとんどのレースで穴（30回に1回より来にくい組）が来る。荒れの見込みだけで並べると、力の差が見えないレースばかりになる。
  //  そこで、まず堅そうな3分の1を外し、残りから、買う組（穴）の当たりやすい順に選ぶ
  erabu:(L,n)=>[...L].sort((a,b)=>b.are-a.are).slice(0,Math.max(n,Math.ceil(L.length*2/3))).sort((a,b)=>b.p-a.p).slice(0,n),cap:18,
  bands:[1,10,30,50,100,200,500,Infinity],plans:{anas:[20,40,50,70,100],adds:[.01,.02,.03],pays:[3000,5000]},
  hyo:(kako,day)=>readB(kako.get('B',day),day),readResult:(kako,day)=>readK(kako.get('K',day),day),
  read(kako,day){const K=hit(()=>readK(kako.get('K',day),day));return K?{K,C:(kako.has('B',day)&&hit(()=>readB(kako.get('B',day),day)))||cardOf(K)}:null}};
export const KEIBA_Y={key:'keiba',name:'中央競馬',drive:'keirin-v5_keiba.json',PACK:'keirin-keiba-pack',FORMAT:'keirin-keiba',file:'keiba-hikae.json',src:path.dirname(fileURLToPath(import.meta.url)),site:SITE,CFG,Kind:KeibaSystem,empty:keibaState,X:KEIBA_X,toru:createToru,ren:{warm:n=>n>=60?20:4,min:150}};
export const unpackKeiba=unpackOf(KEIBA_Y),createKeiba=o=>createKyogi(KEIBA_Y,o);
