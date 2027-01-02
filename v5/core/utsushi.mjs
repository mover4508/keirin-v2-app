// 学びの写し（6.23.0）：途中まで学んだ状態をファイルに残し、起動のときは続きから計算する。
//  前は、起動のたびに過去の全レースを初めから学び直していた。レースが増えるほど遅くなり、数か月で起動に何分もかかる作りだった。
//  ・写しは答えを速く出すためのもので、記録そのものではない。無くても、壊れていても、初めから計算し直せば同じ答えになる。
//  ・版・予想の値・買い方の値・写しに入っているレースの中身が、1つでも変わっていれば使わない（stashKey と、レースの中身の指紋で確かめる）。
//  ・続きから計算した答えが、初めから計算した答えと1けたも違わないことを、試験で確かめている（test/utsushi.test.mjs）。
import {Memory} from './engines.mjs';
import {StatModel,Combiner} from './stat.mjs';
import {Meta,Stack} from './meta.mjs';
import {Kau,Flow,Move} from './closing.mjs';
import {Ranked,Hist} from './ranked.mjs';
import {Haba} from './policy.mjs';
import {Kb} from './brain.mjs';
import {Mio} from './miotoshi.mjs';
import {Naoshi} from './naoshi.mjs';
import {Harai} from './harai.mjs';
import {Taisen} from './taisen.mjs';
import {Minna} from './minna.mjs';
import {Nedan} from './nedan.mjs';
import {Genin} from './genin.mjs';
import {Shurui} from './shurui.mjs';
import {Hou,liteH} from './hou.mjs';
import {Mikiwame} from './mikiwame.mjs';

const KINDS={Memory,StatModel,Combiner,Meta,Stack,Kau,Flow,Move,Hist,Haba,Kb,Mio,Naoshi,Harai,Taisen,Minna,Nedan,Genin,Shurui,Hou,Mikiwame},NAME=new Map(Object.entries(KINDS).map(([k,c])=>[c,k]));
// 競技ごとの部品（オートの統計の模型など）を足す
export const addKind=(name,C)=>{KINDS[name]=C;NAME.set(C,name)};
// ファイルに書ける形（部品の種類を名札に替える）。知らない種類があれば止める（あいまいなまま残さない）
export function fold(o){
  if(!o||typeof o!=='object'){if(typeof o==='function')throw Error('写しにできない値');return o}
  if(ArrayBuffer.isView(o))return o;
  if(o instanceof Ranked)return {'#':'Ranked',a:Array.from(o),s:o.s.slice()};
  if(Array.isArray(o))return o.map(fold);
  if(o instanceof Map)return new Map([...o].map(([k,v])=>[k,fold(v)]));
  const kind=NAME.get(o.constructor);if(!kind&&o.constructor!==Object)throw Error('写しにできない部品：'+o.constructor?.name);
  const v={};for(const k of Object.keys(o))v[k]=fold(o[k]);return kind?{'#':kind,v}:v;
}
export function unfold(o){
  if(!o||typeof o!=='object'||ArrayBuffer.isView(o))return o;
  if(Array.isArray(o))return o.map(unfold);
  if(o instanceof Map)return new Map([...o].map(([k,v])=>[k,unfold(v)]));
  if(o['#']==='Ranked'){const r=new Ranked();for(const x of o.a)Array.prototype.push.call(r,x);r.s=o.s;return r}
  if(o['#']){const C=KINDS[o['#']];if(!C)throw Error('知らない部品：'+o['#']);const r=Object.create(C.prototype);for(const k of Object.keys(o.v))r[k]=unfold(o.v[k]);return r}
  const v={};for(const k of Object.keys(o))v[k]=unfold(o[k]);return v;
}
// 学んだ状態（brain）を丸ごと。1レースごとの答え（derived）は数字と文字だけなので、そのまま入れる（中をたどらない）
export const foldBrain=B=>({rest:fold({...B,derived:null}),derived:B.derived});
//  判別の表は、ファイルの中ではひらいた形なので、もう一度たたむ（7.2.0）
export const unfoldBrain=x=>{for(const d of x.derived.values())if(d.lite?.hou)d.lite.hou=liteH(d.lite.hou);return Object.assign(unfold(x.rest),{derived:x.derived})};
