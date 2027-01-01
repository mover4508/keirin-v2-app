// 地方競馬のまとめ役（6.68.0）：入れ物（控え・腕試し・画面へ渡すもの）は、競艇・中央競馬と同じ部品（fune/index.mjs の createKyogi）。ここでは、ちがう所だけを決める
//  中央競馬とのちがい：学び始めに過去の成績を集めない。出馬表に書いてある前5走と、初めの重みで、使い始めた日から予想する。結果は毎日たまり、3日分から学び直しに使う
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createKyogi,unpackOf} from '../fune/index.mjs';
import {KEIBA_X} from '../keiba/index.mjs';
import {ChihouSystem,chihouState,toRace,studyRace} from './hontai.mjs';
import {ChihouTecho} from './techo.mjs';
import {createToru,CFG} from './toru.mjs';
import {SITE,readK,readB,resultOfK} from './yomi.mjs';
const hit=f=>{try{return f()}catch{return null}};
export const CHIHOU_X={key:'chihou',Techo:ChihouTecho,studyRace,toRace,resultK:resultOfK,rev:2,zenDays:60,renDays:120,marks:{悪い馬場のレース:r=>/重|不良/.test(r.going||''),ばんえい:r=>/帯広/.test(r.venue)},people:t=>t.ck.H.size+t.cb.H.size,count:t=>[t.ck,t.cb].reduce((a,c)=>{for(const L of c.H.values())a+=L.length;return a},0),min:5,least:100,rate:.75,
  asa:(T,C)=>T.yomu(C), // その日の予想の前に、出馬表の前5走を手帳へ
  // 走ったことのない馬が半分より多いレースは、材料が無いので予想しない
  skip:r=>{const L=r.riders.filter(x=>!x.gone);return L.length<5||L.filter(x=>x.past?.length).length<L.length/2},
  erabu:KEIBA_X.erabu,cap:18,bands:[1,8,20,35,60,120,300,Infinity],plans:{anas:[12,15,30,40,60],adds:[.015,.03,.04],pays:[2000,3000]},
  hyo:(kako,day)=>readB(kako.get('B',day),day),readResult:(kako,day)=>readK(kako.get('K',day),day),
  read(kako,day){const K=hit(()=>readK(kako.get('K',day),day)),C=hit(()=>readB(kako.get('B',day),day));return K&&C?{K,C}:null}};
export const CHIHOU_Y={key:'chihou',name:'地方競馬',drive:'keirin-v5_chihou.json',PACK:'keirin-chihou-pack',FORMAT:'keirin-chihou',file:'chihou-hikae.json',src:path.dirname(fileURLToPath(import.meta.url)),site:SITE,CFG,Kind:ChihouSystem,empty:chihouState,X:CHIHOU_X,toru:createToru,sugu:true,zaiDays:60,ren:{warm:n=>n>=60?20:n>=20?5:n>=8?2:0,min:150}};
export const unpackChihou=unpackOf(CHIHOU_Y),createChihou=o=>createKyogi(CHIHOU_Y,o);
