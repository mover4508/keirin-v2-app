// 競艇版のまとめ役（6.53.0）：本体（hontai.mjs）・取りに行く段取り（toru.mjs）・学び始め（manabi.mjs）・手帳・控えをつなぐ。
//  記録の入れ物は fune フォルダ。オート（auto/index.mjs）と同じ形の受け渡しなので、サーバーと画面は同じ部品で扱える
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {writeAtomic} from '../store.mjs';
import {createHokan} from '../auto/index.mjs';
import {look} from '../core/brain.mjs';
import {shirase} from '../core/shirase.mjs';
import {ownAre,decide,kimeru} from '../core/policy.mjs';
import {TANE,fits} from '../core/tane.mjs';
import {sumOf} from '../tane.mjs';
import {payoutPending} from '../core/hantei.mjs';
import {FuneSystem,funeState,idOf,repairableResult} from './hontai.mjs';
import {createKako,createTechoFile,study,FUNE_X} from './manabi.mjs';
import {createToru,CFG} from './toru.mjs';
import {renshu,REN,erabuOf} from './renshu.mjs';
import {canonical} from '../core/sha256.mjs';
import {VERSION} from '../core/system.mjs';
import {withDefaults} from '../core/engines.mjs';
import {useKako,modoKako,takeNext,dropNext} from '../core/loop.mjs';
import {createZenbu} from './zenbu.mjs';
import {SITE} from './yomi.mjs';
export const DRIVE_NAME='keirin-v5_fune.json',PACK='keirin-fune-pack',FORMAT='keirin-fune';
const HERE=path.dirname(fileURLToPath(import.meta.url)),Z=zlib.constants;
// 競技ごとにちがう所（6.55.0）：この入れ物は、中央競馬（keiba/index.mjs）も使う。X＝読み方と学び方、toru＝取りに行く段取り
export const FUNE_Y={key:'fune',name:'競艇',drive:DRIVE_NAME,PACK,FORMAT,file:'fune-hikae.json',src:HERE,site:SITE,CFG,Kind:FuneSystem,empty:funeState,X:FUNE_X,toru:createToru,zaiDays:60};
export const packOf=Y=>json=>JSON.stringify({format:Y.PACK,説明:Y.name+'の予想の記録の控え。競輪の記録ではありません。アプリの「'+Y.name+'」の画面から戻せます。中身（data）は、brotli で縮めて base64 にしたもの。',at:json.at,events:json.予想.events.length,要約:json.要約,
  data:zlib.brotliCompressSync(Buffer.from(JSON.stringify(json)),{params:{[Z.BROTLI_PARAM_QUALITY]:6,[Z.BROTLI_PARAM_LGWIN]:24,[Z.BROTLI_PARAM_MODE]:Z.BROTLI_MODE_TEXT}}).toString('base64')});
export const unpackOf=Y=>j=>j?.format===Y.PACK?JSON.parse(zlib.brotliDecompressSync(Buffer.from(String(j.data),'base64'),{maxOutputLength:800e6}).toString('utf8')):j;
export const pack=packOf(FUNE_Y),unpackFune=unpackOf(FUNE_Y);
export const createFune=o=>createKyogi(FUNE_Y,o);
// A missing race in a partial official file is not an explicit cancellation.
export function officialResultFor(K,r,resultK){const k=K.day===r.date?K.places.find(p=>p.venue===r.venue)?.races.find(x=>x.no===r.round):null;return k?.boats?.length||k?.void?resultK(k):{state:'待ち',finish:[]}}
export function createKyogi(Y,{home,now,log=()=>{},send=null,after=()=>{},shared=null,notify=()=>{},settings=()=>({}),run=async fn=>fn(),fetchImpl,sleep,days,nen,jidou=false,every=12*3600e3,ren={},hataraku=null}){
  ren={...Y.ren,...ren};
  const {key,name,X,Kind,FORMAT,CFG}=Y,{resultK,toRace}=X,pack=packOf(Y),unpack=unpackOf(Y),dir=path.join(home,key);fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const SENT=path.join(dir,'okutta.json'),RF=path.join(dir,'renshu.json'),st={local:null,drive:null,error:null,sentN:0,kinds:''};
  // 学び始めの数値（このスマホで作ったもの）。記録の最初の出来事に、番号と指紋を残してある
  const putTane=T=>{if(T?.format==='keirin-tane'&&T.sport===key&&sumOf(T)===T.sum){TANE.set(T.id,T);return true}return false};
  //  ファイルは、数値ごとに1つ（tane-番号.json。6.55.0までは tane.json の1つ）。使うのは、初めの数値と、いちばん新しい学び直し（6.56.0）の2つ
  const taneFiles=()=>fs.readdirSync(dir).filter(f=>/^tane.*\.json$/.test(f)),keepTane=T=>{if(!/^[\w-]{1,60}$/.test(T?.id||'')||!putTane(T))return false;writeAtomic(path.join(dir,'tane-'+T.id+'.json'),JSON.stringify(T));return true};
  for(const f of taneFiles())try{if(!putTane(JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'))))log(name+'：学んだ数値の中身が合いません（'+f+'）')}catch{}
  const kako=createKako(dir),TFile=createTechoFile(dir,X.Techo),H=createHokan(dir,{now,log,Kind,empty:Y.empty,name,src:Y.src});let sys=H.load(),techo=TFile.load()||(Y.sugu?new X.Techo():null),prog=null; // sugu（6.68.0、地方競馬）：過去の成績を集めずに、すぐ始める
  try{Object.assign(st,JSON.parse(fs.readFileSync(SENT,'utf8')));if(st.zairyo&&!st.zaiN)st.zaiN=kako.list('K').length}catch{}
  const breath=()=>new Promise(r=>setImmediate(r)),R0=x=>x.mono&&x.now.mikomi!=null?x.n:x.now.n;
  // hyo：その日の番組表（出馬表）だけを読む（成績がまだ無い、今日の分のため。7.0.0）
  const cardOf=day=>{try{return X.read(kako,day)?.C||null}catch{return null}},hyoOf=day=>{try{return kako.has('B',day)?X.hyo(kako,day):null}catch{return null}};
  // 1日分の公式の成績から、そのレースの結果を引く
  const resOf=(K,r)=>officialResultFor(K,r,resultK);
  // 7.0.0の誤りの直し（7.1.0）：朝の予想だけのレースの結果を「対象外」と書いてしまっていたものを、公式の成績で正しく数え直す
  const machigai=repairableResult,tadasu=(K,day=K.day)=>{const L=[...sys.races.values()].filter(r=>r.date===day&&machigai(r)).map(r=>[r.id,resOf(K,r)]),n=L.length?sys.tadasu(L):0;if(n)log(name+'：「対象外」と書いてしまっていた結果を、正しく数え直しました（'+day+'の'+n+'レース）');return n};
  // 公式の一日分ファイルが既に端末にあるなら、ネットを使わず未照合の記録だけを再照合する。
  // 予想・原本・手帳の順序は変えない。再試行は日付単位で1時間に1回まで。
  const checkedCache=new Map();
  const rec={
    pending:()=>[...sys.races.values()].filter(r=>r.frozen&&(!r.result||payoutPending(r))&&Date.parse(r.close)<=Date.parse(now())).map(r=>r.id),
    recoverCached:()=>run(()=>{
      const t=Date.parse(now()),days=[...new Set([...sys.races.values()].filter(r=>r.frozen&&(!r.result||machigai(r)||payoutPending(r))&&Date.parse(r.close)<=t&&t-Date.parse(r.close)<=7*864e5).map(r=>r.date))];
      for(const d of days){if(!kako.has('K',d)||(checkedCache.has(d)&&t-checkedCache.get(d)<3600e3))continue;checkedCache.set(d,t);
        try{const K=X.readResult?.(kako,d)||X.read(kako,d)?.K;if(K?.day!==d)continue;
          const before=sys.state.events.length;tadasu(K,d);const L=[...sys.races.values()].filter(r=>r.date===d&&r.frozen&&!r.result).map(r=>[r.id,resOf(K,r)]);
          if(sys.hou)sys.kekkaAll(L);else for(const [id,R] of L)sys.kekka(id,R);for(const r of [...sys.races.values()].filter(r=>r.date===d&&payoutPending(r)))sys.kekka(r.id,resOf(K,r));
          if(sys.state.events.length>before)H.save(sys);
        }catch(e){log(name+'：保存済み成績の再照合：'+e.message)}
      }
    }),
    ready:()=>!!sys.taneEv||!sys.blank,lastDay:()=>techo?.days.at(-1)||null,
    // 今日の全レースに、荒れの見込みを付ける（記録には残さない）
    //  asa（6.68.0、地方競馬）：予想の前に、出馬表に書いてある前の走りを、手帳へ入れる
    async cards(day,C){if(techo&&X.asa?.(techo,C))TFile.save(techo);const out=[];for(const p of C.places)for(const race of p.races){if(race.riders.length<X.min||X.skip?.(race))continue;try{const r=toRace({day,venue:p.venue,race,techo,fan:T.fan,at:now()}),{ctx,q}=look(sys.brain,r);out.push({id:r.id,code:p.code,venue:p.venue,race,close:r.close,are:ownAre(q,sys.pol),...(({P,uma,tickets})=>({p:P,uma,t:tickets.map(x=>x.k)}))(decide(ctx,q,'荒れ',sys.pol))})}catch(e){log(name+'：'+p.venue+race.no+'R：'+e.message)}if(out.length%6===0)await breath()}return out},
    // 7.0.0：その日の全レースを判別して、朝の予想として記録する。答え：点数（s。高いほど、当たりやすくて戻りも良い）つきの一覧
    hou:()=>sys.hou,
    async asa(day,C){if(techo&&X.asa?.(techo,C))TFile.save(techo);const L=[];let k=0;for(const p of C.places)for(const race of p.races){if(race.riders.filter(r=>!r.gone).length<5)continue;try{const r=toRace({day,venue:p.venue,race,techo,fan:T.fan,at:now()}),f=sys.handan(r);if(f)L.push({r,f,id:r.id,code:p.code,venue:p.venue,race,close:r.close,s:f.starValue,t:f.tickets.map(x=>x.k)});else log(name+'：'+p.venue+race.no+'R：判別できませんでした')}catch(e){log(name+'：'+p.venue+race.no+'R：'+e.message)}if(++k%4===0)await breath()}
      await run(()=>{sys.yosouAsa(L,Y.site);H.save(sys)});return L},
    yosou:d=>run(async()=>{const r=await sys.yosou({...d,techo,fan:T.fan});H.save(sys);return r}),
    kekka:(id,R)=>run(()=>{const r=sys.kekka(id,R);H.save(sys);return r}),
    narImport:entries=>run(()=>{
      if(key!=='chihou')throw Error('地方競馬のレース情報ではありません');
      const before=sys.state.events.length;let checked=0,settled=0;for(const [id,R] of entries){const r=sys.races.get(id);if(!r?.frozen||r.result&&!payoutPending(r)||!Number.isFinite(Date.parse(r.close))||Date.parse(r.close)>Date.parse(now()))continue;
        // 出走番号の集合を保存済みの記録と照合。朝の圧縮記録でも頭数か番号集合を確認。
        const actual=R.finish.map(x=>x.n).sort((a,b)=>a-b),expected=(r.riders?.length?r.riders.map(x=>x.n):Array.isArray(r.ns)?r.ns:[]).slice().sort((a,b)=>a-b);
        if(expected.length?expected.join(',')!==actual.join(','):r.n!==actual.length)continue;
        checked++;const out=sys.kekka(id,R,'地方競馬情報サイト（本人が取得した公式レース情報ZIP）');if(out.state==='照合'||out.state==='訂正')settled++;
      }if(sys.state.events.length>before)H.save(sys);return {checked,settled};
    }),
    // 1日分の成績：手帳に足し、結果がまだのレースを片づける
    //  番組表もいっしょに渡す（6.61.0、競艇：相手の強さとモーターは、番組表にしか書いていない）
    seiseki:K=>run(()=>{if(techo?.add(K,cardOf(K.day)))TFile.save(techo);tadasu(K);const L=[...sys.races.values()].filter(r=>r.date===K.day&&!r.result).map(r=>[r.id,resOf(K,r)]);if(sys.hou)sys.kekkaAll(L);else for(const [id,R] of L)sys.kekka(id,R);for(const r of [...sys.races.values()].filter(r=>r.date===K.day&&payoutPending(r)))sys.kekka(r.id,resOf(K,r));H.save(sys);return [...sys.races.values()].filter(r=>r.date===K.day&&(!r.result||payoutPending(r)||repairableResult(r)&&resOf(K,r).state!=='中止')).map(r=>r.id)}),
    async study(L){
      const only=rec.ready(),id=key+'-'+(L.at(-1)||'').replace(/-/g,'')+'-'+L.length;log(name+'：過去の成績'+L.length+'日分で'+(only?'手帳を作り直します':'学び始めます'));
      try{const R=await study({kako,days:L,cfg:sys.cfg,pol:sys.pol,id,only,X,say:x=>{prog=x}});
        if(!only&&!R.tane)return false;
        await run(()=>{techo=R.techo;TFile.save(techo);if(R.tane&&sys.blank&&keepTane(R.tane)){sys.begin(id);H.save(sys)}});
        log(name+'：'+(only?'手帳を作り直しました':R.races+'レースを学びました'));return true}
      finally{prog=null}
    }};
  // 過去のレースで腕試し（6.54.0、renshu.mjs）：手のあいた時に、7日に1回。買い方が変わったら、その翌日にやり直す。
  //  計算は細かく区切り、使った時間と同じだけ休みながら進める（競輪・オートの締切前の仕事を待たせないため）
  let R=null,renNow=null,renTry=0;try{const x=JSON.parse(fs.readFileSync(RF,'utf8'));if(x?.rev===REN.rev)R=x}catch{}
  // 使う日（6.65.0）：手元にある全部（新しい方から400日まで）。うしろの REN.days 日で本当の戻りを数え、それより前の日は、学ぶだけに使う（はじめの warm 日）
  //  前は、手元に何日分あっても、120日より前は使わなかった
  const kakoDays=()=>kako.list('K').slice(-400),ago=at=>Date.parse(now())-Date.parse(at);
  //  すぐ行うとき：予想の材料が増えた版になった（X.rev）・学んだ数値が見つからない
  const evNow=()=>sys.againEv||sys.taneEv,lost=()=>!!evNow()&&!TANE.has(evNow().id);
  //   次に使う作り方が決まった（loop.next）・学んだ数値が、今の作り方と合わない（6.57.0）
  //   競艇の期別成績が新しくなった（6.63.0。予想の材料が増えるので、それを使って学び直す）
  //   中央競馬の年度別の成績に、方式ごとの払戻がそろった（7.0.0）
  const fanId=()=>T.fan?.newest?.id||T.zaiId?.()||null;
  const next=()=>sys.state.loop.next||null,misfit=()=>{const T=evNow()&&TANE.get(evNow().id);return !!T&&!fits(T,sys.brain)},base=()=>typeof ren.warm==='function'?ren.warm(kakoDays().length):ren.warm??REN.warm,warm=()=>Math.max(base(),kakoDays().length-(X.renDays||REN.days)),enough=()=>kakoDays().length>=warm()+3,
    // 過去の日が、前の腕試しのときから大きく増えた（6.60.0。競馬の1年分の成績など）
    //  競艇の1年分を集めている間は待つ（6.65.0。少し増えるたびに、何度も学び直さない）
    grown=()=>!!R?.k&&!T.atsumeru?.()&&kakoDays().length>=1.2*R.k+3;
  // 別の働き手（6.65.0、hataraki.mjs。サーバーが hataraku を渡したとき）：続けて止められたら、次は新しい130日分だけで行う
  let komatta=0;const yaru=async a=>{
    if(!hataraku)return renshu(a);const days=komatta>=2?a.days.slice(-130):a.days;
    try{const r=await hataraku({id:a.id,days,cfg:a.cfg,pol:a.pol,at:now(),warm:days===a.days?a.warm:Math.max(REN.warm,days.length-(X.renDays||REN.days)),min:a.min??null},a.say);komatta=0;return {...r,...(r.techo?{techo:X.Techo.from(r.techo)}:{})}}
    catch(e){komatta++;throw e}};
  const renDue=()=>{if(sys.blank&&!evNow()||renNow||hataraku?.busy||Date.parse(now())-renTry<(next()?.5:REN.again)*3600e3||!enough())return false;
    return !R||!!next()||misfit()||grown()||R.x!==X.rev||(R.fan||null)!==fanId()||lost()||ago(R.at)>=REN.every*864e5||(R.pol!==canonical(sys.pol)&&ago(R.at)>=864e5)||(R.few&&ago(R.at)>=864e5)};
  // 学び直し（6.56.0）：腕試しで学び終えた数値に入れ替える。数値のファイルを先に置き、そのあとで記録に印を残す
  function naosu(tane,book){
    tane.sum=sumOf(tane);if(!keepTane(tane)||!sys.again(tane.id))return;H.save(sys);const use=[sys.taneEv?.id,sys.againEv.id].map(i=>'tane-'+i+'.json');for(const f of taneFiles())if(f!=='tane.json'&&!use.includes(f))fs.rmSync(path.join(dir,f),{force:true});
    if(book&&(book.days.at(-1)||'')>=(techo?.days.at(-1)||'')){techo=book;TFile.save(techo)}
    log(name+'：学び直しました（'+tane.races+'レース、'+tane.until+'まで）');
  }
  // 予想の作り方を、過去の全レースで比べる用意（6.57.0、zenbu.mjs）。使う日は、前の腕試しと同じ日まで
  //  zenNo：数えられるレースがまだ少ない日。そのときは、これまでどおり、このスマホの記録で比べる
  //  zenOn：どの腕試しの日・日数で用意したか。過去の日が増えたら（競馬の1年分など）、最後の日が同じでも、用意し直す（6.65.0。前は、次の開催の結果が出るまで、少ない日のままだった）
  let zen=null,zenNow=false,zenNo=null,zenOn=null;const zenAt=()=>[R?.to,R?.k,fanId()].join('|'),putZen=()=>{sys.zen=zen;sys.zenWait=enough()&&!R?.few&&!(R&&zenNo===zenAt())};
  async function zenTick(){
    putZen();if(zenNow||renNow||!R||R.few||R.x!==X.rev||!enough()||zen&&zenOn===zenAt()||zenNo===zenAt()||!T.quiet(300))return zen;zenNow=true;let t0=Date.now();const on=zenAt();
    try{const Z=await createZenbu({kako,days:kakoDays().filter(d=>d<=R.to),X,warm:base(),breath:async()=>{const used=Date.now()-t0;await(ren.breath?ren.breath():new Promise(r=>setTimeout(r,Math.min(500,used))));t0=Date.now()}});zen=Z;zenOn=on;zenNo=Z?null:on;putZen();if(Z)log(name+'：予想の作り方は、過去の'+Z.n+'レースで比べます')}
    catch(e){log(name+'：過去のレースの用意：'+e.message)}finally{zenNow=false}return zen;
  }
  async function renshuTick(){
    if(!renDue()||zenNow||!T.quiet(300))return null;await T.junbi?.();if(!renDue())return null;renTry=Date.parse(now());renNow={done:0,of:0};const fan0=fanId(),pol=sys.pol,was=canonical(pol),same=!!next()&&!!R&&!R.few&&!grown()&&R.x===X.rev&&(R.fan||null)===fanId()&&ago(R.at)<REN.every*864e5&&!lost()&&!misfit(),nx=same?next():null,cfg=nx?withDefaults({...nx.value,comb:sys.cfg.comb}):sys.cfg;let t0=Date.now();
    const rest=async()=>{const used=Date.now()-t0;await(ren.breath?ren.breath():new Promise(r=>setTimeout(r,Math.min(500,used))));t0=Date.now()};
    try{const D=same?kakoDays().filter(d=>d<=R.to):kakoDays(),old=R,id=key+'-'+(D.at(-1)||'').replace(/-/g,'')+'-'+now().slice(0,16).replace(/\D/g,''),mae=R&&!R.few?{at:R.at,x:R.x||null,from:R.from,to:R.to,n:R.n,loss:R.loss,rate:R.now.rate,mikomi:R.now.mikomi??null,hit:R.now.hit,races:R.now.n}:R?.mae||null,{tane,techo:book,...x}=await yaru({id,kako,days:D,cfg,pol,now,breath:rest,say:p=>{renNow=p},warm:warm(),min:ren.min,X});
      // 次に使う作り方（前の腕試しから7日たっていたら、先に今の作り方で腕試しをし直し、次の回で比べる）：同じレースで、本番と同じ通しの予想でも良くなったときだけ、学び直した数値と一緒に入れ替える
      if(nx&&!nx.back&&(x.few||x.loss.own>=old.loss.own)){await run(()=>{const e=dropNext(sys,'通しで予想し直すと、外れ具合が'+old.loss.own+'→'+x.loss?.own+'で、良くならなかった');H.saveLoop(sys);if(e)log(name+'：'+e.text)});return R}
      if(nx){let ok=false;await run(()=>{if(next()?.at!==nx.at)return;const e=takeNext(sys,D.at(-1));ok=true;if(tane)naosu(tane,book);H.save(sys);H.saveLoop(sys);if(e)log(name+'：'+e.text)});if(!ok)return null}
      // 使っている案より、版の初めの買い方のほうが良かったとき（6.64.0）：先に戻す。このあとの数（now・plans）は、戻した買い方のもの
      const md=x.modosu;if(md)delete x.modosu;let use=was;
      if(md&&canonical(sys.pol)===was)await run(()=>{const g=t=>(x.hou?t.rate:t.mikomi??t.rate)/100,e=modoKako(sys,md.value,{n:R0(x),base:g(md.from),cand:g(md.to)});if(e){use=canonical(sys.pol);H.save(sys);H.saveLoop(sys);log(name+'：'+e.text)}});
      R={...x,...(md?{modosu:{from:md.from,to:md.to}}:{}),k:kakoDays().length,pol:use,x:X.rev,...(fan0?{fan:fan0}:{}),mae};writeAtomic(RF,JSON.stringify(R));
      log(name+'：腕試し：'+(R.few?'過去のレースがまだ足りません':'過去'+R.days+'日・'+R.now.n+'レースで、100円あたり'+Math.round(R.now.rate)+'円'));
      if(R.good&&canonical(sys.pol)===use)await run(()=>{const g=R.plans.find(p=>p.id===R.good.id),e=useKako(sys,R.good.value,R.good.change,R.good.uma?{n:R.n,base:R.good.base/100,cand:R.good.cand/100,z:R.good.z,uma:true}:{n:R.now.n,base:R.now.rate/100,cand:g.rate/100,z:g.z});if(e){H.save(sys);H.saveLoop(sys);log(name+'：'+e.text)}});
      if(tane&&!nx)await run(()=>naosu(tane,book));
      if(tane)await run(()=>naosuAsa());
      return R}
    catch(e){log(name+'：腕試し：'+e.message);return null}finally{renNow=null}
  }
  const T=Y.toru({erabu:(L,n)=>erabuOf(X,sys.pol)(L,n),asa:i=>kimeru(sys.pol,i),dir,kako,rec,settings,now,log,notify,fetchImpl,sleep,days,nen,jidou}),size=()=>sys.blank?0:sys.state.events.length;kako.fan=T.fan||null;
  // 朝の予想の決め直し（7.1.0）：学び直したあとと、新しい版になったあとに、今日のこれからのレース（まだ締切前の見直しをしていないもの）を、いまの学びで判別し直す。番組表は手元のものを使うので、サイトへは行かない
  function naosuAsa(){
    if(!sys.hou||!techo)return 0;const t=Date.parse(now()),day=new Date(t+9*3600e3).toISOString().slice(0,10),yet=new Map([...sys.races.values()].filter(r=>r.date===day&&r.asa&&!r.result&&Date.parse(r.close)>t+10*60e3).map(r=>[r.id,r]));if(!yet.size)return 0;const C=hyoOf(day);if(!C)return 0;
    const L=[];for(const p of C.places)for(const race of p.races)if(yet.has([day,p.venue,race.no].join('|')))try{const r=toRace({day,venue:p.venue,race,techo,fan:T.fan,at:now()}),f=sys.handan(r);if(f)L.push({r,f})}catch{}
    const n=sys.yosouAsa(L,Y.site,true).length;if(n){H.save(sys);log(name+'：今日のこれからの'+yet.size+'レースを判別し直し、'+n+'レースの予想が変わりました')}return n;
  }
  // 公式の成績が、もう手元にある日の分は、起動のときに直す
  try{let n=0;for(const day of new Set([...sys.races.values()].filter(machigai).map(r=>r.date))){const K=kako.has('K',day)&&X.read(kako,day)?.K;if(K)n+=tadasu(K,day)}if(n)H.save(sys)}catch(e){log(name+'：結果の数え直し：'+e.message)}
  const digest=()=>{const S=sys.summary(),L=S.stats.live;return {版:S.version,レース:S.counts.races,成績:{レース:L.n,当たり:L.hit,使った円:L.stake,戻った円:L.back},予想の点数:S.learning.loss.points&&Math.round(S.learning.loss.points.all),学習のループ:{周:S.learning.loop.rounds,様子:S.learning.loop.status,使い始めた案:S.learning.adoptions.length}}};
  // 直前情報（6.64.0、競艇）：取り直せない物なので、月に1回の「学ぶ材料の控え」より後の分を、いつもの控えにも入れる（1日およそ3KB）
  const tyokuNew=()=>{const from=st.zairyo?new Date(Date.parse(st.zairyo)+9*3600e3-864e5).toISOString().slice(0,10):'',L=kako.list('I').filter(d=>d>=from).map(d=>[d,kako.tyoku(d)]).filter(([,x])=>x);return L.length?{直前情報:Object.fromEntries(L)}:{}};
  const whole=extra=>pack({format:FORMAT,at:now(),要約:digest(),...tyokuNew(),予想:{events:sys.state.events,loop:sys.state.loop},tane:TANE.get(evNow()?.id)||null,...(sys.againEv?{hajime:TANE.get(sys.taneEv?.id)||null}:{}),...extra});
  // 控え：ドライブへは12時間に1回まで（1日およそ22レース×1.2KB。100日で1回3MBほど×2回＝1日5MBほどが、古い控えとしてゴミ箱へ行く）
  let saving=null;const writeSent=()=>writeAtomic(SENT,JSON.stringify({local:st.local,drive:st.drive,error:st.error,sentN:st.sentN,kinds:st.kinds,size:st.size,zairyo:st.zairyo||null,zaiN:st.zaiN||null,zaiFan:st.zaiFan||null,tsuki:st.tsuki||null}));
  async function backup(force=false){
    if(saving)return saving;
    saving=(async()=>{try{
      const n=size(),S=T.samples();if(!n&&!S.length)return;const kinds=[...S.map(x=>x.name).sort(),R?'腕'+R.at:'',[...sys.races.values()].some(r=>r.result)?'結果':''].join(),ago=st.drive?Date.parse(now())-Date.parse(st.drive):Infinity,fresh=kinds!==st.kinds;
      if(!force&&(ago<(fresh?20*60e3:every)||(st.sentN===n&&!fresh)))return;
      const text=whole({見本:S,様子:T.status(),腕試し:R});st.size=text.length;
      if(n)for(const d of [path.join(home,'backups'),shared].filter(Boolean))try{fs.mkdirSync(d,{recursive:true});const f=path.join(d,Y.file);try{writeAtomic(f,text)}catch{fs.writeFileSync(f,text)}st.local=now()}catch{}
      if(send){const r=await send(Y.drive,text);if(r?.ok){st.drive=now();st.sentN=n;st.kinds=kinds;st.error=null;after()}else if(r)st.error=r.error}
      writeSent();
    }catch(e){st.error=e.message;log(name+'：控え：',e.message)}})();
    try{await saving}finally{saving=null}
  }
  // 学ぶ材料の控え（6.56.0）：手元の公式の成績を、30日に1回だけ、本人のドライブへまとめて置く。入れ直したときに、もう一度取りに行かずに済む。
  //  1回およそ競艇4MB・競馬1MB（1年分がそろうと2MB）。同じ名前で入れ替えるので、ゴミ箱へ行くのは月に1回だけ。日数が大きく増えたとき（競馬の1年分がそろったとき）は、待たずに1回送る（6.60.0）。競艇は、選手の期別成績が新しくなったときも（半年に1回、6.61.0）
  //  6.65.0：いつもの材料の控えは、新しい方から60日分だけ（競馬は全部）。1年分のうち古い月は、月ごとのファイルにして1回だけ送る（同じものは二度と送らないので、ゴミ箱へは行かない。競艇の1年分で、合わせておよそ25MB）
  const ZAI='keirin-zairyo',zaiName=Y.drive.replace('.json','_zairyo.json');let zaiTry=0,tsukiTry=0;
  async function zairyo(force=false){
    const L=kako.list('K').slice(-(Y.zaiDays||1e9));if(!send||!sys.taneEv||L.length<10||!force&&(!T.quiet(300)||Date.parse(now())-zaiTry<24*3600e3||st.zairyo&&ago(st.zairyo)<30*864e5&&L.length<1.2*(st.zaiN||L.length)+3&&(T.fan?.newest?.id||null)===(st.zaiFan||null)))return null;zaiTry=Date.parse(now());
    const pick=k=>Object.fromEntries(kako.list(k).slice(-(Y.zaiDays||1e9)).map(d=>[d,kako.raw(k,d).toString('base64')])),text=JSON.stringify({format:ZAI,sport:key,説明:name+'の公式の過去の成績（学ぶ材料）の控え。自分だけで使うもの。人に渡さない',at:now(),K:pick('K'),B:pick('B'),...(kako.list('I').length?{I:pick('I')}:{}),...(T.fan?.newest?{期別:T.fan.raw().toString('base64')}:{})});
    try{const r=await send(zaiName,text);if(r?.ok){st.zairyo=now();st.zaiN=L.length;st.zaiFan=T.fan?.newest?.id||null;writeSent();after();log(name+'：学ぶ材料の控え：'+L.length+'日分（'+Math.round(text.length/1e5)/10+'MB）')}return r||null}catch(e){log(name+'：学ぶ材料の控え：'+e.message);return null}
  }
  // 古い月の材料：1回に1か月分ずつ。集め終わってから
  async function tsuki(){
    if(!send||!Y.zaiDays||T.atsumeru?.()||!T.quiet(300)||Date.parse(now())-tsukiTry<20*60e3)return null;const L=kako.list('K').slice(0,-Y.zaiDays),sent=new Set(st.tsuki||[]),by=new Map();for(const d of L){const m=d.slice(0,7);if(!sent.has(m))by.set(m,[...(by.get(m)||[]),d])}
    // その月の終わりまで、60日の外に出てから送る（同じ月を、2回送らないため）
    const lim=L.at(-1)?.slice(0,7),m=[...by.keys()].filter(m=>m<lim).at(-1);if(!m)return null;tsukiTry=Date.parse(now());
    const pick=k=>Object.fromEntries(by.get(m).filter(d=>kako.has(k,d)).map(d=>[d,kako.raw(k,d).toString('base64')])),text=JSON.stringify({format:ZAI,sport:key,説明:name+'の公式の過去の成績（'+m+'）の控え。自分だけで使うもの。人に渡さない',at:now(),K:pick('K'),B:pick('B')});
    try{const r=await send(Y.drive.replace('.json','_nen_'+m+'.json'),text);if(r?.ok){st.tsuki=[...sent,m].sort();writeSent();after();log(name+'：'+m+'の成績の控え：'+by.get(m).length+'日分（'+Math.round(text.length/1e5)/10+'MB）')}return r||null}catch(e){log(name+'：古い月の控え：'+e.message);return null}
  }
  function putZairyo(j){if(j.sport!==key)throw Error(name+'の材料ではありません');let n=0;for(const k of ['K','B','I'])for(const [d,b] of Object.entries(j[k]||{}))if(/^\d{4}-\d\d-\d\d$/.test(d)&&!kako.has(k,d))try{kako.putRaw(k,d,Buffer.from(String(b),'base64'));n+=k==='K'?1:0}catch{}if(j.期別&&T.fan)try{T.fan.putRaw(Buffer.from(String(j.期別),'base64'))}catch{}return n}
  function restore(j){
    // いくつかをまとめて（6.65.0）：先に記録の控え、そのあとで学ぶ材料。答えは、記録の件数
    if(j?.format==='keirin-v5-set'&&Array.isArray(j.files)){let n=0;for(const x of [...j.files].sort((a,b)=>(a?.format===ZAI)-(b?.format===ZAI))){const k=restore(x);if(x?.format!==ZAI)n=k}return n||sys.state.events.length}
    if(j?.format===ZAI)return putZairyo(j);
    const json=unpack(j);if(json?.format!==FORMAT||!Array.isArray(json.予想?.events))throw Error(name+'の控えではありません');
    for(const T of [json.hajime,json.tane])if(T)keepTane(T);
    for(const [d,x] of Object.entries(json.直前情報||{}))if(/^\d{4}-\d\d-\d\d$/.test(d)&&!kako.has('I',d))try{kako.put('I',d,JSON.stringify(x))}catch{}
    const like={format:sys.state.format,sport:key,events:json.予想.events,loop:json.予想.loop};sys=sys.blank?Kind.restore(like,{now}):Kind.merge(like,sys.state,{now}).sys;
    putZen();if(!sys.integrity.ok)throw Error('控えの記録が書き換えられています（'+sys.integrity.message+'）');H.rewrite(sys);H.saveLoop(sys);return sys.state.events.length;
  }
  function fetchView(){
    const F=T.status(),c=settings(),day=new Date(Date.parse(now())+9*3600e3).toISOString().slice(0,10),L=[...sys.races.values()].filter(r=>r.date===day),cfg={enabled:F.on,notify:c.notify!==false,kiroku:c.kiroku!==false,leadFirst:60,leadLast:F.leadLast,gapMs:CFG.gap,dailyMax:CFG.dailyMax};
    return {site:Y.site,cfg,places:F.places?.map(name=>({name})),known:F.known,noB:!!F.noB,study:F.study?{...F.study,now:prog}:null,all:F.all,kouho:F.kouho||0,today:{races:L.length,predicted:L.filter(r=>r.frozen).length,results:L.filter(r=>r.result).length},next:F.next?{at:F.next.at,race:F.next.race}:null,nextFirst:F.yet?{at:F.yet.at,race:F.yet.race,close:F.yet.close,left:F.yet.n}:null,nextDay:F.nextDay||null,
      done:F.sure,undone:F.unsure,asa:F.asa||[],noEx:F.noEx,pausedUntil:F.rest,count:{n:F.count},year:F.year||null,yomi:F.yomi||null,nen:F.nen||null,cast:F.cast||0,...(key==='fune'?{nichi:kako.list('K').length}:{}),fill:{left:0},errors:F.errors,trouble:F.on?shirase(F,now()):[],ban:F.ban};
  }
  // 画面に渡す腕試し：案は、100円あたりの戻りが大きい順に6つまで（点数や組が今と同じになる案は省く）
  const renView=()=>{if(renNow&&!R)return {now:renNow};if(!R||R.few)return R?.hou&&R.few?{hou:true,few:true,n:R.n,of:R.of||0}:null;
    if(R.hou)return {hou:true,at:R.at,from:R.from,to:R.to,days:R.days,now:R.now,byHou:R.byHou,byType:R.byType,byStar:R.byStar,kubun:R.kubun,awase:R.awase,loss:R.loss,good:R.good?.change||null,modosu:R.modosu?{from:R.modosu.from.rate,to:R.modosu.to.rate}:null,again:!!sys.turn,until:sys.turn?.until||null,tried:R.plans.length,plans:[...R.plans].sort((a,b)=>b.rate-a.rate).filter((p,i,L)=>i===L.findIndex(q=>q.pts===p.pts&&q.back===p.back)).slice(0,6).map(({change,n,hit,up,rate,se,z,zh})=>({change,n,hit,up,rate,se,z,zh}))};
    const seen=new Set([[R.now.pts,R.now.back].join()]);return {at:R.at,from:R.from,to:R.to,days:R.days,now:R.now,halves:R.halves,bands:R.bands,ana:Math.max(12,...R.bands.map(b=>b.from).filter(f=>f<=sys.pol.ownAna)),loss:R.loss,good:R.good?.change||null,modosu:R.modosu?{from:R.modosu.from.mikomi??R.modosu.from.rate,to:R.modosu.to.mikomi??R.modosu.to.rate}:null,mono:R.mono?.z>=REN.z?R.mono:null,...(R.sen!=null?{sen:R.sen}:{}),kijun:sys.pol.pickMin||null,mae:R.mae?{rate:R.mae.rate,mikomi:R.mae.mikomi??null,loss:R.mae.loss,x:R.mae.x!==R.x}:null,again:!!sys.turn,until:sys.turn?.until||null,
    plans:[...R.plans].sort((a,b)=>b.rate-a.rate).filter(p=>{const k=[p.pts,p.back].join();return !seen.has(k)&&seen.add(k)}).slice(0,6).map(({change,n,hit,pts,rate,se,z,mikomi})=>({change,n,hit,pts,rate,se,z,mikomi})),tried:R.plans.length}};
  const timers=[];putZen();
  return {T,rec,backup,quiet:T.quiet,fetch:fetchView,get sys(){return sys},get techo(){return techo},
    // 1レースのくわしい中身（7.0.0）：朝の予想だけのレースは、選手の一覧を記録に残していないので、手元の番組表（出馬表）から作って添える
    detail(id){const r=sys.races.get(id);if(r?.asa)try{const C=hyoOf(r.date),p=C?.places.find(p=>p.venue===r.venue),race=p?.races.find(x=>x.no===r.round);if(race){const q=toRace({day:r.date,venue:r.venue,race,techo,fan:T.fan,at:r.at}),v=sys.view({...q,...r,riders:q.riders,grade:q.grade,surf:q.surf,dist:q.dist,going:q.going,scratched:q.scratched}),why=v.why||sys.konkyo(q,r.frozen);return why?{...v,why}:v}}catch{}return sys.detail(id)},
    renshu:renshuTick,zairyo,tsuki,zenbu:zenTick,summary:()=>({...sys.screen(),renshu:renView(),fetch:fetchView(),osusume:T.osusume(),runs:techo?{people:X.people?X.people(techo):techo.who.size,n:X.count?X.count(techo):[...techo.who.values()].reduce((a,x)=>a+x.length/(techo.w||5),0)}:null,store:{local:st.local,drive:st.drive,error:st.error,size:st.size||null}}),
    set:on=>T.set(on),setNen:on=>T.setNen?.(on),tick:()=>T.tick(),import:restore,exportText:()=>whole({}),save:()=>H.save(sys),saveLoop:()=>H.saveLoop(sys),saveStash:()=>H.stash(sys),
    // 新しい版になっていたら、今日の朝の予想を、すぐ判別し直す
    naosuAsa,start(){T.start();const v=[...sys.races.values()].findLast?.(r=>r.asa&&!r.result)?.frozen.version;if(v&&v!==VERSION)setTimeout(()=>run(()=>naosuAsa()).catch(e=>log(name+'：'+e.message)),20e3).unref?.();const b=setInterval(()=>backup().then(()=>zairyo()).then(()=>tsuki()),10*60e3),r=setInterval(()=>renshuTick().then(()=>zenTick()),10*60e3),z=setTimeout(()=>zenTick(),90e3);z.unref?.();timers.push(z);for(const x of [b,r]){x.unref?.();timers.push(x)}},stop(){T.stop();timers.forEach(clearInterval)}};
}
export {idOf};
