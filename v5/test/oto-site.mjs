// オートレースの試験用の、作りもののレースとサイト（6.27.0。7.0.0で auto.test.mjs から分けた）。名前と数字は、すべて架空
import {rng} from '../core/explore.mjs';
import {closeISO} from '../auto/toru.mjs';
import {haraiTsukuru,only} from './harai-tsukuru.mjs';
export const NAMES=['青木 一','石井 二','上田 三','江口 四','大野 五','加藤 六','木村 七','久保 八'];
export function trios(n){const a=[];for(let i=1;i<=n;i++)for(let j=i+1;j<=n;j++)for(let k=j+1;k<=n;k++)a.push([i,j,k]);return a}
// 1レースの作りもの：r＝乱数。速い人ほど勝ちやすい
export function make(seed,n=8){const r=rng(seed),g=()=>Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(6.283*r()),R=[];
  for(let i=0;i<n;i++){const h=[0,0,10,10,20,20,30,30][i],s=g()*.03,ave=3.48-h*.0011+s;R.push({n:i+1,name:NAMES[i],h,trial:+(ave-.08+g()*.012).toFixed(2),at:+(ave-.08).toFixed(3),ar:+ave.toFixed(3),st:+(.1+Math.abs(g())*.04).toFixed(2),pt:+(75-s*200).toFixed(3),r3:+Math.min(95,Math.max(5,45-s*500)).toFixed(1),t:ave*(3100+h)/100+g()*.8})}
  const fin=[...R].sort((a,b)=>a.t-b.t),k=fin.slice(0,3).map(x=>x.n).sort((a,b)=>a-b),w=R.map(x=>Math.exp(-(x.t-106.5)*.5)),O=new Map(trios(n).map(c=>[c.join('-'),+Math.max(1.5,Math.min(900,3/(c.reduce((a,i)=>a*w[i-1],1)))).toFixed(1)]));
  return {R,fin,k:k.join('-'),O}}
// 全部の方式の払戻も付ける（7.0.0）：タイムの運の分を除いた、もとの速さから作る
export const makeS=(seed,n=8)=>{const x=make(seed,n),harai=haraiTsukuru(Object.fromEntries(x.R.map(p=>[p.n,Math.exp(-1.6*(p.ar*(3100+p.h)/100-106.5))])),x.fin.map(p=>p.n),'auto');return {...x,harai,pay:only(harai,'R')[0][2]}};
const NA={F:'fns',T:'tns',W:'wid',Q:'rfw',E:'rtw',S:'rt3'},refund=x=>Object.fromEntries(Object.entries(NA).map(([h,k])=>[k,{list:only(x.harai,h).map(([,c,y],i)=>({...(c.length===1?{carNo:c[0]}:Object.fromEntries(c.map((n,j)=>[(j+1)+'thCarNo',n]))),refund:y,pop:i+1}))}]));
// 形その1：公式サイトにありそうな名前（入れ子のオッズ）
export const cardA=(x,trial=true)=>({result:'Success',body:{raceInfo:{distance:3100,trackConditionCode:0,startTime:'10:45',telVoteCloseTime:'10:43'},playerList:x.R.map(p=>({carNo:p.n,playerCode:1000+p.n,playerName:p.name,placeName:'飯塚',rank:'A-'+(p.n*10),point:String(p.pt),handicap:p.h,trialRunTime:trial?String(p.trial):'',goodTrackTrialRunAve:p.at,goodTrackRaceAve:p.ar,stAve:p.st,raceDev:'0.08'+p.n,rate2:p.r3/2,rate3:p.r3,absent:'0',trialRetryCode:null})),latest3List:[],salesInfo:{rf3:1}}});
// 本物と同じ形（6.29.0）：選手の番号ごとの表に、過去走・平均・2連対率が入っている。過去走の走路（斑）を、今日の走路と読み違えないこと
export const RUN=(p,i,sc)=>({raceDate:'2026-12-'+String(20-i*3).padStart(2,'0'),placeCode:5,placeName:'飯　塚',raceNo:i+1,order:String(1+(p.n+i)%8),raceTime:(p.ar+(sc?.2:0)+i*.002).toFixed(3),raceClassCode:3,accidentName:null,situationCode:sc,trialTime:(p.at+(sc?.2:0)).toFixed(2),stTime:String(p.st)});
export const cardR=(x,trial=true,no=1)=>{const by=f=>Object.fromEntries(x.R.map(p=>[String(1000+p.n),f(p)]));return {result:'Success',errors:[],body:{twicePlayerExist:0,
  playerList:x.R.map(p=>({carNo:p.n,playerCode:String(1000+p.n),playerName:p.name,retireFlag:0,placeCode:5,placeName:'飯塚',age:20+p.n*3,bikeClass:1,rank:(p.n>6?'S-':'B-')+(p.n*7),handicap:p.h,trialRunTime:trial?p.trial.toFixed(2):null,trialRetryCode:null,absent:null,raceDev:'0'+(80+p.n),rate2:'20.0',rate3:String(p.r3)})),
  latest3List:by(p=>[RUN(p,0,5)]),latest10List:by(p=>[RUN(p,0,5),RUN(p,1,0),RUN(p,2,0),RUN(p,3,1)]),latest5GoodTrackList:by(p=>({aveOrder:3,rate2:null,raceList:[RUN(p,1,0),RUN(p,2,0),RUN(p,4,0)]})),latest5WetTrackList:by(p=>({raceList:[RUN(p,3,1)]})),latest5SpotsTrackList:by(()=>({raceList:[]})),
  latest90List:by(p=>({runCount:20,winCount:3,stAve:String(p.st),goodTrackTraialAve:p.at.toFixed(2),goodTrackRaceAve:p.ar.toFixed(3),goodTrackRaceBest:(p.ar-.03).toFixed(3)})),latest180List:by(p=>({goodTrackOdds:{rate2:'3'+p.n+'.0'},wetTrackOdds:{rate2:'1'+p.n+'.0'}})),winList:by(p=>({countOf1th:100,rate1:'1'+p.n+'.5',rate2:'24.3',rate3:'38.3'}))}}};
export const resA=x=>{const pay=x.pay||Math.round(x.O.get(x.k)*10)*10,[a,b,c]=x.k.split('-').map(Number),f=x.fin.map(p=>p.n);return {result:'Success',body:{raceResult:x.fin.map((p,i)=>({carNo:p.n,playerName:p.name,order:i+1,handicap:p.h,traialTime:String(p.trial),raceTime:(p.t/(3100+p.h)*100).toFixed(3),st:p.st})),refundInfo:{...(x.harai?refund(x):{rt3:{list:[{'1thCarNo':f[0],'2thCarNo':f[1],'3thCarNo':f[2],refund:pay*5,pop:9}]}}),rf3:{list:[{'1thCarNo':a,'2thCarNo':b,'3thCarNo':c,refund:pay,pop:3}]}}}}};

export const top3A=x=>{const j=structuredClone(resA(x));j.body.raceResult=j.body.raceResult.slice(0,3).map(p=>({...p,traialTime:null,raceTime:null,st:null}));return j};

// 作りもののサイト：1日2場。印（csrf）が無いと断る
//  shiki：全部の方式の払戻も出す（7.0.0）。tsuzuku：開催が毎日つづく（無ければ、12月25日だけ）
export function site({races=3,kinds={},real=true,shiki=false,tsuzuku=false}={}){
  const jst=()=>new Date(Date.parse(clock)+9*36e5).toISOString().slice(0,10),nth=d=>tsuzuku?1000*Math.round((Date.parse(d)-Date.parse('2026-12-25'))/864e5):0;
  const seen=[],X=new Map();let clock='2026-12-24T23:00:00Z';const race=(c,n,d='2026-12-25')=>{const k=c+'|'+n+'|'+nth(d);if(!X.has(k))X.set(k,(shiki?makeS:make)(c*100+n+nth(d)));return X.get(k)},hm=(c,n)=>{const m=9*60+30+(n-1)*30+(c===5?10:0);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')};
  const f=async(url,o={})=>{seen.push({url,at:clock,o});const p=url.replace('https://autorace.jp',''),res=(b,s=200,h={})=>({ok:s<400,status:s,url,headers:{getSetCookie:()=>h.cookie||[]},text:async()=>typeof b==='string'?b:JSON.stringify(b)});
    if(kinds.down)return res('だめ',kinds.down);
    if(p.startsWith('/race_info/Program/'))return res('<html><meta name="csrf-token" content="しるし"></html>',200,{cookie:['ses=abc; path=/; HttpOnly']});
    if(p==='/race_info/XML/Hold/Today')return res({result:'Success',errors:[],body:{date:(tsuzuku?jst():'2026-12-25')+' 08:00:00',today:[{placeCode:5,placeKey:'iizuka',placeName:'飯塚',cancelFlg:'0',telvoteTime:'09:40'},{placeCode:2,placeKey:'kawaguchi',placeName:'川口',cancelFlg:'0'},{placeCode:6,placeName:'山陽',cancelFlg:'1'}],next:[{placeCode:4,placeName:'浜松',periodStartDate:'2027-01-01'}],tomorrow:[{placeCode:3,placeName:'伊勢崎'}],yesterday:[{placeCode:3,placeName:'伊勢崎'}]}});
    if(o.headers['X-CSRF-TOKEN']!=='しるし'||!/ses=abc/.test(o.headers.Cookie||''))return res('印がちがう',419);
    const b=JSON.parse(o.body),x=race(b.placeCode,b.raceNo,b.raceDate),close=Date.parse(closeISO(b.raceDate,hm(b.placeCode,b.raceNo))),t=Date.parse(clock);
    if(p==='/race_info/OtherRaceInfo')return res(![2,5].includes(b.placeCode)||b.raceNo>races?{result:'Failure',errors:[{code:'4101',message:'レスポンス件数0件'}],body:[]}:{result:'Success',errors:[],body:{placeCode:b.placeCode,raceNo:b.raceNo,distance:3100,situationCode:0,raceSituationCode:1,finalRaceNo:races,raceStartTime:'23:59',telvoteTime:hm(b.placeCode,b.raceNo)}});
    if(p==='/race_info/Program')return kinds.card?res(kinds.card):res((real?cardR:cardA)(x,t>close-13*6e4));
    if(p==='/race_info/RaceResult'&&kinds.full&&t>close+30*6e4)return res('だめ',500);
    if(p==='/race_info/RaceResult')return res(t>close+30*6e4?resA(x):t>close+7*6e4?top3A(x):{result:'Success',body:{raceResult:[]}});
    return res('無い',404)};
  return {f,seen,race,at:x=>{clock=x},now:()=>clock,step(sec){clock=new Date(Date.parse(clock)+sec*1e3).toISOString()}};
}
