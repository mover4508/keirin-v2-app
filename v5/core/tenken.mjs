// 自己点検（6.51.0）：「決まり」と「実際の数」を突き合わせ、ずれを自分で見つけて、直せるものは自分で直す。
//  ・もとは、12/28に見つかった3つの不具合。どれも、動いているように見えて、決まりどおりになっていなかった：
//     荒れは上位3分の1のはずが14％／選手コメントなど14の材料が、買い目に届いていない／学習の採点が、今の買い方の目的と合っていない
//    8つの進め方は画面にあったが、こういうずれを見つける働きは無かった
//  ・点検は、結果が10レース増えるたび（学習のループの初め）。競輪もオートも同じ
//  ・外れと言うのは、偶然では起きにくいときだけ（はっきり度3以上）。件数が足りないときは「まだ」
//  ・直したことは、記録に残す（adopt）。新しい結果で悪ければ、いつもの後検証で前の値に戻る。戻ったあとに同じ直しはしない（行ったり来たりを防ぐ）
import {forecast,settled,timeOf} from './brain.mjs';
import {imaNo,validTrio} from './hou.mjs';
import {isHou,haraiAri,houRules} from './hantei.mjs';
import {KUBUN} from './hou.mjs';
import {seisan,houOf,nameHou,RIN} from './houshiki.mjs';
export const TENKEN=Object.freeze({every:10,z:3,min:60,back:100,keep:30,days:3});
const pc=x=>Math.round(100*x)+'％',avg=L=>L.reduce((a,b)=>a+b,0)/L.length;
// 材料を1つずつ抜いて予想し直し、答えが変わるか。変わらなければ、取っているのに使えていない
const without=(r,f)=>({...r,riders:r.riders.map(x=>f({...x}))});
const uma=x=>x.sport==='keiba'||x.sport==='chihou';
export const INFO=[
  ['競走得点',r=>r.riders.some(x=>x.score!=null),r=>without(r,x=>({...x,score:null}))],
  ['記者の印',r=>r.riders.some(x=>x.mark),r=>without(r,x=>({...x,mark:0}))],
  ['並び',r=>!r.sport&&r.riders.some(x=>x.lineSize>1),r=>({...without(r,x=>({...x,line:'x'+x.n,lineSize:1,linePos:1})),groups:[]})],
  ['過去のレースの着順',r=>r.riders.some(x=>x.kf!=null||x.recent?.length),r=>without(r,x=>({...x,kf:null,form:null,recent:[]}))],
  ['選手コメントなど',r=>r.riders.some(x=>x.sz&&Object.keys(x.sz).some(k=>!['h','p','w','hm'].includes(k))),r=>without(r,x=>({...x,sz:x.sz&&Object.fromEntries(Object.entries(x.sz).filter(([k])=>['h','p','w','hm'].includes(k)))}))],
  ['試走タイム',r=>r.sport==='auto'&&r.riders.some(x=>x.trial>0),r=>without(r,x=>({...x,trial:null}))],
  ['展示タイム',r=>r.sport==='fune'&&r.riders.some(x=>x.ex>0),r=>without(r,x=>({...x,ex:null}))],
  ['選手の手帳',r=>r.sport==='fune'&&r.riders.some(x=>x.d?.n>0),r=>without(r,x=>({...x,d:null}))],
  ['前走までの成績',r=>uma(r)&&r.riders.some(x=>x.d?.n>0),r=>without(r,x=>({...x,d:{n:0,jk:x.d?.jk,tk:x.d?.tk}}))],
  ['騎手と調教師',r=>uma(r)&&r.riders.some(x=>x.d?.jk!=null),r=>without(r,x=>({...x,d:{...x.d,jk:null,tk:null}}))],
  ['馬体重',r=>uma(r)&&r.riders.some(x=>x.bw>0),r=>without(r,x=>({...x,bw:null,bd:null}))],
  ['風と波',r=>r.sport==='fune'&&r.weather?.wind!=null&&r.weather.wind!==3,r=>({...r,weather:null})],
  ['ほかのサイトの材料',r=>r.riders.some(x=>x.sz&&['h','p','w','hm'].some(k=>x.sz[k]!=null)),r=>without(r,x=>{const {h,p,w,hm,...sz}=x.sz||{};return {...x,sz}})]];
export function reach(brain,races,n=6){
  const L=[...races].reverse(),out=[];
  for(const [name,has,cut] of INFO){const T=L.filter(has).slice(0,n);if(T.length<3){out.push({name,n:T.length,ok:null});continue}
    let moved=0;for(const r of T){const {result,frozen,versions,...q}=r;try{const a=forecast(brain,q),b=forecast(brain,cut(q));if(a.some((v,i)=>Math.abs(v-b[i])>1e-9))moved++}catch{moved++}}out.push({name,n:T.length,ok:moved>0})}
  return out;
}
export function tenken(sys){
  const D=sys.brain.derived,R=[...sys.races.values()].filter(r=>r.source==='v5'&&!r.asa).sort((a,b)=>timeOf(a)-timeOf(b)),done=R.filter(settled),pol=sys.pol,out=[],put=(id,name,rule,ok,now,more={})=>out.push({id,name,rule,ok,now,...more});
  if(sys.hou)tenkenHou(sys,put,done);
  // ① 荒れと出す割合（予想だけで選ぶ、いまの決め方のとき）
  else{const o=[...sys.outcome(pol)].slice(-TENKEN.back),n=o.length,s=1-pol.typeQ[1],k=o.filter(([,x])=>x.stake>0).length,z=n?(k-n*s)/Math.sqrt(n*s*(1-s)):0,win=pol.typeWin||0,to=win?Math.max(40,Math.round(win/2)):100;
    put('are','荒れと出す割合','全体の約'+pc(s),n<TENKEN.min||!pol.noOdds||pol.areAll?null:Math.abs(z)<TENKEN.z,n&&pol.noOdds&&!pol.areAll?'直近'+n+'レースで'+pc(k/n):'まだ',pol.noOdds&&!pol.areAll&&Math.abs(z)>=TENKEN.z&&to!==win?{fix:{value:{...pol,typeWin:to},say:'比べる相手を、'+(win?'直近'+win+'レース':'全部のレース')+'から直近'+to+'レースに変えた'}}:{})}
  // ② 材料が予想に届いているか
  {const L=reach(sys.brain,done.slice(-120)),bad=L.filter(x=>x.ok===false),have=L.filter(x=>x.ok!==null);put('todoku','材料が予想に届いているか','抜くと、予想が変わる',have.length?!bad.length:null,!have.length?'まだ':bad.length?bad.map(x=>x.name).join('・')+'が、使えていない':have.length+'種類とも、届いている')}
  // ③ 荒れの見込みは正しいか・④ 買った組の当たりは、見込みどおりか
  const same=(id,name,rule,L)=>{if(sys.hou)return;const n=L.length,p=L.reduce((a,x)=>a+x[0],0),k=L.filter(x=>x[1]).length,v=L.reduce((a,x)=>a+x[0]*(1-x[0]),0),z=v>0?(k-p)/Math.sqrt(v):0;put(id,name,rule,n<30?null:Math.abs(z)<TENKEN.z,n<30?'まだ（'+n+'レース）':'見込み'+p.toFixed(1)+'回・実際'+k+'回',Math.abs(z)>=TENKEN.z?{again:true}:{})};
  {const A=done.slice(-TENKEN.back).map(r=>{const L=D.get(r.id)?.lite;if(!L?.free)return null;const line=1/pol.ownAna,y=L.keys.indexOf(L.result.k);return y<0?null:[Math.min(1,L.q.reduce((a,q)=>a+(q<=line?q:0),0)),L.q[y]<=line]}).filter(Boolean);same('ana','穴が来る見込み','見込みと実際の回数が合う',A)}
  {const B=done.filter(r=>r.frozen?.noOdds&&r.frozen.tickets?.length).slice(-TENKEN.back).map(r=>[Math.min(1,r.frozen.tickets.reduce((a,t)=>a+(t.pc??t.q??0),0)),r.frozen.tickets.some(t=>t.k===r.result.k)]);same('atari','買った組の当たり','見込みと実際の回数が合う',B)}
  // ⑤ 材料が急に読めなくなっていないか（サイトの作りが変わったときなど）：この3日と、その前を比べる
  {const F=R.filter(r=>r.fetched),last=F.at(-1)?.date,cut=last&&new Date(Date.parse(last+'T00:00:00Z')-(TENKEN.days-1)*864e5).toISOString().slice(0,10),W=[['並び',r=>sys.sport||r.div==='ガールズ'?null:r.riders.some(x=>x.lineSize>1)],['展示タイム',r=>sys.sport==='fune'?r.riders.some(x=>x.ex>0):null],['過去走',r=>sys.sport==='fune'?null:uma(sys)?r.riders.some(x=>x.d?.n>0):r.riders.some(x=>x.kf!=null||x.recent?.length)],['馬体重',r=>uma(sys)?r.riders.some(x=>x.bw>0):null],['天気',r=>sys.sport==='auto'?null:r.weather?.sky!=null],['着順',r=>r.result?r.result.finish?.length>=3:null]],bad=[];let n=0;
    if(cut)for(const [name,f] of W){const now=F.filter(r=>r.date>=cut).map(f).filter(x=>x!=null),was=F.filter(r=>r.date<cut).slice(-200).map(f).filter(x=>x!=null);if(now.length<15||was.length<15)continue;n++;const a=avg(now.map(Number)),b=avg(was.map(Number));if(b-a>.3)bad.push(name+'（'+pc(b)+'→'+pc(a)+'）')}
    put('nuke','材料の抜け','急に減っていない',n?!bad.length:null,!n?'まだ':bad.length?bad.join('・'):'抜けなし')}
  // ⑥ 締切前の決め直しが済んでいるか
  {const L=done.filter(r=>r.fetched&&r.close&&r.frozen).slice(-40),k=L.filter(r=>r.versions?.length).length,p=L.length?k/L.length:0;put('naosu','締切前の決め直し','ほとんどのレースで済む',L.length<20?null:p>=.7,L.length<20?'まだ':'直近'+L.length+'レースで'+pc(p))}
  return out;
}
// 方式と区分を判別するときの点検（7.0.0）：判別の抜け・見送り・区分の見立て・当たりの見込み・戻りの見込み・払戻の読み取り
function tenkenHou(sys,put,done){
  const D=sys.brain.derived,Z=TENKEN.z,all=[...sys.races.values()].filter(r=>sys.sport?isHou(r.frozen):imaNo(r.frozen)),pre=[...sys.races.values()].filter(r=>r.source==='v5'&&r.frozen&&!isHou(r.frozen)&&!r.result).length,bad=houRules(all.map(r=>({f:r.frozen})),!sys.sport).slice(0,2);void pre;
  put('hanbetsu','区分と方式の判別','どのレースでも、毎回、必ず行う',all.length?!bad[0].bad.length:null,all.length?all.length.toLocaleString('ja-JP')+'レースのうち、抜けは'+bad[0].bad.length:'まだ');
  put('miokuri','見送り',sys.sport?'1つも無い':'理由の記録と0点・0円',all.length?!bad[1].bad.length:null,all.length?bad[1].bad.length+'レース':'まだ');
  const hits=r=>{const x=seisan(r.result,r.frozen.tickets);return x.known?x.hit:r.result.finish?.length>=3?true:null},own=all.filter(r=>r.result?.kind==='normal'&&r.frozen.tickets.length).sort((a,b)=>timeOf(a)-timeOf(b)),
    test=(id,name,L)=>{const n=L.length,p=L.reduce((a,x)=>a+x[0],0),k=L.filter(x=>x[1]).length,v=L.reduce((a,x)=>a+x[0]*(1-x[0]),0),z=v>0?(k-p)/Math.sqrt(v):0;put(id,name,'見込みと実際の回数が合う',n<30?null:Math.abs(z)<Z,n<30?'まだ（'+n+'レース）':'見込み'+p.toFixed(0)+'回・実際'+k+'回',Math.abs(z)>=Z?{again:true}:{})};
  // 区分の見立て：いちばん見込みが高い区分が、本当にその回数だけ当たっているか（これまでの全レースを、いまの判別で見たとき）
  test('kubun','区分の見立て',done.slice(-300).map(r=>{const d=D.get(r.id);return d?.oP&&d.cuts&&KUBUN.includes(d.type)?[d.oP[KUBUN.indexOf(d.type)],KUBUN[+r.result.pay<d.cuts[0]?0:+r.result.pay<d.cuts[1]?1:2]===d.type]:null}).filter(Boolean));
  test('atari','買った組の当たり',own.slice(-300).map(r=>[Math.min(1,r.frozen.P),hits(r)]).filter(x=>x[1]!=null));
  // 戻りの見込み：当たり外れの運の幅（1点ごとの、当たる見込み×払戻の2乗）を入れて、見込みと実際をくらべる
  {const L=own.filter(r=>haraiAri(r.result,r.frozen.tickets)).slice(-300),n=L.length;let e=0,b=0,v=0,s=0;for(const r of L){b+=seisan(r.result,r.frozen.tickets).back;s+=100*r.frozen.tickets.length;for(const t of r.frozen.tickets){e+=t.e;v+=t.q>0?t.e*t.e*(1/t.q-1)*1.2:0}}const z=v>0?(b-e)/Math.sqrt(v):0;put('modori','戻りの見込み','見込みと実際が、運の幅の中で合う',n<50?null:Math.abs(z)<Z,n<50?'まだ（'+n+'レース）':'100円が見込み'+Math.round(100*e/s)+'円・実際'+Math.round(100*b/s)+'円')}
  // 払戻の読み取り：結果に、いろいろな方式の払戻が書いてあるか（サイトの作りが変わると、読めなくなる）
  {const L=own.slice(-30),k=L.filter(r=>sys.sport?r.result.pays?.length>=3:validTrio(r.result.k)&&r.result.pays?.some(([k])=>houOf(k)===RIN)).length;put('harai',sys.sport?'方式ごとの払戻の読み取り':nameHou(RIN)+'の払戻の読み取り','ほとんどの結果で読める',L.length<10?null:k/L.length>=.7,L.length<10?'まだ':'直近'+L.length+'レースで'+pc(k/L.length))}
}
// 点検して、直せるものを直す。変わったことだけを残す。返り値：この回で直したこと（無ければ null）
export function runTenken(sys,fixIt){
  const L=sys.state.loop,n=[...sys.races.values()].filter(settled).length,T=L.tenken||(L.tenken={n:-1,ver:null,bad:{},did:[],log:[]}),ver=sys.ver||'';
  if(T.ver===ver&&n-T.n<TENKEN.every)return null;T.n=n;T.ver=ver;T.at=sys.now();
  const list=tenken(sys);T.list=list.map(({fix,again,...x})=>x);let did=null;const note=(x,text)=>{T.log=[...(T.log||[]),{at:sys.now(),id:x.id,name:x.name,now:x.now,text}].slice(-TENKEN.keep)};
  for(const x of list){
    if(x.ok===false){const first=!T.bad[x.id];T.bad[x.id]=T.bad[x.id]||sys.now();
      const key=x.fix&&x.id+':'+x.fix.value.typeWin;
      if(x.fix&&!did&&!(T.did||[]).includes(key)){T.did=[...(T.did||[]),key].slice(-20);fixIt(x.fix.value,'自己点検：'+x.name+'が決まり（'+x.rule+'）から外れていた（'+x.now+'）。'+x.fix.say);note(x,x.fix.say);did=x}
      else if(x.again&&first){if(L.scan)delete L.scan.model;note(x,'予想の作り方を、調べ直すことにした')}
      else if(first)note(x,'見つけた。自動では直せないので、作り手に見てもらう')}
    else if(x.ok&&T.bad[x.id]){delete T.bad[x.id];note(x,'元に戻ったのを確かめた')}
  }
  return did;
}
