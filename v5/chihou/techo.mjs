// 地方競馬の手帳（6.68.0）：馬・騎手・調教師・競馬場ごとの数だけを持つ。名前は持たない（元に戻せない印だけ）。
//  ・材料の中心は、出馬表に書いてある「前5走」。過去のレースをまとめて集めなくても、その日の出馬表だけで、出走する全部の馬の近い5走が分かる
//  ・同じレースを走った馬が、何頭も見つかる。そこで、出馬表の前走を「レース」に組み直し（日付・競馬場・レースの番号が同じもの。中央の走りは番号が無いので、距離・勝ち時計・頭数で見分ける）、相手の強さから力の点を決める（keiba/chikara.mjs）
//  ・時計は、競馬場と距離ごとの「ふつうの勝ち時計」と、その日の馬場の速さを差し引いてくらべる。どちらも、読んだ走りから自分で決める
//  ・ばんえい（帯広）は、そりを引いて坂を越える別の競技なので、力の点も別にする（差は10秒を1とみる）。時計は、そりの重さと馬場の水分で倍近く変わるので、使わない
//  ・使うのは、いつも「その日より前」の成績だけ
import {Chikara} from '../keiba/chikara.mjs';
import {mark} from '../keiba/techo.mjs';
const DAY=864e5,cap=(v,a,b)=>Math.max(a,Math.min(b,v)),r3=x=>x==null||!Number.isFinite(x)?null:Math.round(1000*x)/1000,mean=L=>L.length?L.reduce((a,b)=>a+b,0)/L.length:null;
// 差をはかる目盛り：平地は1000mあたりの秒、ばんえいは10秒
export const meRi=(m,ban)=>ban?10:m/1000;
export const isBan=v=>/帯広|ばんえい/.test(v||''),kyori=(v,s,m,o)=>v+'|'+(s||'ダ')+'|'+m+(o||'');
// ふつうの勝ち時計（秒）の見当。手元に、その競馬場・距離の走りが無いうちだけ使う
const STD0=[[800,49],[1000,62],[1200,75],[1400,89],[1600,103],[1800,117.5],[2000,131.5],[2400,160],[2600,174]];
export const std0=m=>{let i=0;while(i<STD0.length-2&&STD0[i+1][0]<m)i++;const [a,b]=[STD0[i],STD0[i+1]];return a[1]+(b[1]-a[1])*(m-a[0])/(b[0]-a[0])};
const CK={naka:true,wt:1};
// クラスの強さの目安（1000mあたりの秒。地方競馬のまん中のクラスを0とみる）。初めの見当で、競馬場ごと・クラスごとに、勝ち時計から直していく（30レース分の重みで寄せる）
//  クラスの目安があると、走りが少ない馬の見当がつき、外れがはっきり減る（中央の本物の2,500レースを、地方と同じ読み方で予想して確かめた。目安なし 4.736 → 自分で直す目安 4.697）
const CLS={重賞:1.5,オープン:1.3,A1:1.1,A2:.9,A:.9,B1:.6,B2:.4,B3:.25,B4:.1,B:.4,C1:.05,C2:-.25,C3:-.6,C4:-.9,C:-.3,'3歳':-.1,'2歳':-.7,一般:0},JCLS=[.5,1.2,1.6,2,2.1,2.4,2.5,2.6]; // JCLS：中央の未勝利・1勝クラス…（地方より速い）
export const MEYASU=(l,j)=>j?JCLS[l]??.8:CLS[l]??0;
export class ChihouTecho{
  constructor(){this.ck=new Chikara(CK);this.cb=new Chikara(CK);this.jk=new Map();this.tk=new Map();this.el=new Map();this.jr=new Map();this.tr=new Map();this.st=new Map();this.ba=new Map();this.days=[];this.mita=null}
  of(ban){return ban?this.cb:this.ck}
  // 競馬場・芝ダート・距離ごとの、ふつうの勝ち時計と、ふつうの上がり（件数が少ないうちは見当に寄せる）
  //  k＝kyori の答え（競馬場|芝ダート|距離＋内回り・外回り）
  std(k,v,m){const e=this.st.get(k);return e?e[0]:isBan(v)?110:std0(m)}
  std3(k){return this.st.get(k)?.[1]??null}
  kazu(k){return this.st.get(k)?.[2]||0}
  baba(d,v,s){return this.ba.get(d+'|'+v+'|'+s)||0}
  rate(M,k){const e=k&&M.get(k);return e?(e[0]-e[1])/(e[2]+12):null}
  // 1走を足す。はじめて見た走りなら true。勝ち時計 W＝時計−勝ち馬との差（勝ち馬なら、自分の時計）
  _run(h,p){
    if(!h||!p?.d||!p.m||!p.t||!p.r)return false;const ban=isBan(p.v),W=Math.round(10*(p.r===1?p.t:p.t-Math.max(0,p.x??NaN)))/10;if(!Number.isFinite(W)||W<=0)return false;
    const C=this.of(ban);if(C.has(h,p.d))return false;const x=C.race([p.d,p.v,...(p.no?[p.no]:[p.m,W,p.f])].join('|'),{d:p.d,s:p.s||'ダ',x:{v:p.v,m:p.m,w:W,...(p.io?{o:p.io}:{}),...(p.l!=null?{l:p.l}:{}),...(p.jra?{j:1}:{})}});
    const y=(p.r===1?p.x!=null?-Math.abs(p.x):0:p.x)/meRi(p.m,ban);if(!C.add(h,x,y))return false;if(p.a>0&&!ban){x.x.a=Math.round(10*((x.x.a||0)+p.a))/10;x.x.n=(x.x.n||0)+1} // a・n：上がりの合計と、足した頭数
    if(p.j&&p.f>1)this._kisyu(this.jk,p.j,p.r<=3?1:0,p.f);return true;
  }
  _kisyu(M,k,top,f){const e=M.get(k)||[0,0,0];e[0]+=top;e[1]+=Math.min(1,3/f);e[2]++;M.set(k,e)}
  // その日の出馬表を読む（予想の前）。前5走を、古い順に足す。もう見た走りは足さないので、何度読んでも同じ
  yomu(C){
    if(!C||this.mita&&C.day<this.mita)return false;let n=0;for(const p of C.places)for(const r of p.races)for(const x of r.riders)for(const q of [...(x.past||[])].reverse())if(q.d<C.day&&this._run(x.h,q))n++;
    this.mita=C.day;if(n)this.toku();return true;
  }
  // ふつうの時計・馬場の速さ・レースの強さは、おたがいに決まるので、順にくり返して合わせる
  toku(){
    for(const [C,ban] of [[this.ck,false],[this.cb,true]]){const R=[...C.R.values()];if(!R.length)continue;const key=r=>kyori(r.x.v,r.s,r.x.m,r.x.o),kc=r=>(r.x.j?'J':r.x.v)+'|'+(r.x.l??''),me=r=>MEYASU(r.x.l,r.x.j)*(ban?.5:1),sp=new Map(),V=new Map(),c=r=>V.get(kc(r))??me(r);
      for(let z=0;z<3;z++){
        const M=new Map(),B=new Map(),Q=new Map();for(const r of R){const k=key(r),e=M.get(k)||{L:[],a:0,n:0,g:ban?110:std0(r.x.m)};e.L.push(r.x.w+c(r)*meRi(r.x.m,ban));e.a+=r.x.a||0;e.n+=r.x.n||0;M.set(k,e)}
        for(const [k,{L,a,n,g}] of M){L.sort((a,b)=>a-b);const q=Math.floor(L.length*.15),u=L.slice(q,L.length-q);this.st.set(k,[r3((u.reduce((a,b)=>a+b,0)+g)/(u.length+1)),n?r3(a/n):null,L.length])}
        for(const r of R){const k=r.d+'|'+r.x.v+'|'+r.s,v=(this.std(key(r),r.x.v,r.x.m)-r.x.w)/meRi(r.x.m,ban);sp.set(r,v);if(Math.abs(v)<6){const e=B.get(k)||[];e.push(v-c(r));B.set(k,e)}}
        for(const [k,L] of B){L.sort((a,b)=>a-b);const u=L.length>=5?L.slice(1,-1):L;this.ba.set(k,r3(u.reduce((a,b)=>a+b,0)/(u.length+1.5)))}
        for(const r of R){const v=sp.get(r);r.t=!ban&&Math.abs(v)<6&&this.kazu(key(r))>=5?r3(cap(v-this.baba(r.d,r.x.v,r.s),-4,4)):null;if(r.t!=null){const e=Q.get(kc(r))||[0,0,me(r)];e[0]+=r.t;e[1]++;Q.set(kc(r),e)}}
        V.clear();for(const [k,[a,n,m]] of Q)V.set(k,r3((a+30*m)/(n+30)))}
      for(const r of R)r.c=c(r);C.toku()}
  }
  // 番付（keiba/techo.mjs と同じ）：着順だけで決める強さ。馬・騎手・調教師の点を足したものを強さとみて、思いがけない着順ほど大きく直す
  _banAdd(L){
    const n=L.length,K=L.map(b=>b.h),v=L.map((b,i)=>(this.el.get(K[i])?.[0]||0)+(this.jr.get(b.jk)||0)+(this.tr.get(b.tk)||0)),mx=Math.max(...v),E=v.map(x=>Math.exp(x-mx)),on=E.map(()=>true),G=new Float64Array(n),I=new Float64Array(n);
    for(let k=0;k<Math.min(5,n-1);k++){const w=L.flatMap((b,i)=>b.rank===k+1?[i]:[]);if(w.length!==1)break;let z=0;for(let i=0;i<n;i++)if(on[i])z+=E[i];const g=[1,.85,.75,.6,.5][k];for(let i=0;i<n;i++)if(on[i]){const p=E[i]/z;G[i]+=g*((i===w[0]?1:0)-p);I[i]+=g*p*(1-p)}on[w[0]]=false}
    L.forEach((b,i)=>{if(K[i]){const e=this.el.get(K[i])||[0,0,''],c=e[1]+1;this.el.set(K[i],[r3(e[0]+.55*G[i]/(I[i]+1.2/(1+.15*c))),c])}for(const [M,k] of [[this.jr,b.jk],[this.tr,b.tk]])if(k)M.set(k,r3((M.get(k)||0)+.05*G[i]))})}
  // 1日分の成績を足す。日付の順に。同じ日は2回足さない
  add(K){
    if(this.days.length&&K.day<=this.days.at(-1))return false;
    for(const p of K.places)for(const r of p.races){const L=(r.boats||[]).filter(b=>!/取消|除外/.test(b.note||'')),f=L.length;if(f<2||r.void)continue;const W=L.find(b=>b.rank===1)?.time,W2=Math.min(...L.filter(b=>b.rank>1&&b.time).map(b=>b.time));this._banAdd(L);
      for(const b of L){if(W&&b.time&&b.rank)this._run(b.h,{d:K.day,v:p.venue,no:r.no,l:r.cls,s:r.surf,m:r.dist,io:r.io,f,r:b.rank,t:b.time,x:b.rank===1?(Number.isFinite(W2)?W2-W:null):b.time-W,a:b.a});if(b.jk)this._kisyu(this.jk,b.jk,b.rank&&b.rank<=3?1:0,f);if(b.tk)this._kisyu(this.tk,b.tk,b.rank&&b.rank<=3?1:0,f)}}
    this.toku();this.days.push(K.day);if(this.days.length>400)this.days.splice(0,this.days.length-400);
    const lim=new Date(Date.parse(K.day)-240*DAY).toISOString().slice(0,10);this.ck.katazuke(lim);this.cb.katazuke(lim);for(const k of this.ba.keys())if(k.slice(0,10)<lim)this.ba.delete(k);for(const h of this.el.keys())if(!this.ck.H.has(h)&&!this.cb.H.has(h))this.el.delete(h);return true;
  }
  toJSON(){const O={format:'chihou-techo',days:this.days,mita:this.mita,ck:this.ck,cb:this.cb};for(const k of ['jk','tk','el','jr','tr','st','ba'])O[k]=[...this[k]];return O}
  static from(j){if(j?.format!=='chihou-techo')throw Error('手帳の形ではありません');const t=new ChihouTecho();t.days=j.days;t.mita=j.mita||null;t.ck=Chikara.from(j.ck,CK);t.cb=Chikara.from(j.cb,CK);for(const k of ['jk','tk','el','jr','tr','st','ba'])t[k]=new Map(j[k]||[]);return t}
}
// 1頭の材料。名前は中央競馬（keiba/techo.mjs の chara）と同じ。past：出馬表の前5走（新しい順）。race：今日のレース
export function chara(past,race,{h=null,jk,tk,techo,kg}={}){
  const T=techo||new ChihouTecho(),ban=isBan(race.venue),C=T.of(ban),L=(past||[]).filter(x=>x.d<race.day&&isBan(x.v)===ban).slice(0,5),n=L.length,ms=L.map(x=>mark(x.r,x.f)),wt=[1,.8,.62,.5,.4],s=race.surf||'ダ',u=x=>meRi(x.m,ban),
    avg=f=>{let a=0,b=0;L.forEach((x,i)=>{const v=f(x);if(v!=null&&Number.isFinite(v)){a+=wt[i]*v;b+=wt[i]}});return b?a/b:null},same=f=>{const v=L.map((x,i)=>f(x)?ms[i]:null).filter(x=>x!=null);return v.length?mean(v)*v.length/(v.length+1):null},z=L[0],
    d={n,jk:r3(T.rate(T.jk,jk)),tk:r3(T.rate(T.tk,tk)),bn:r3(T.el.get(h)?.[0]||0),ja:r3(T.jr.get(jk)||0),ta:r3(T.tr.get(tk)||0)};
  d.jx=n&&z.j&&jk&&z.j!==jk?r3((T.jr.get(jk)||0)-(T.jr.get(z.j)||0)):0;const p=C.of(h,s,0);if(p!=null)d.pt=r3(p);if(!n)return d;
  const D=C.deki(h).filter(x=>x.d<race.day).slice(0,5),P=D.map(x=>x.p),sp=ban?[]:L.filter(x=>x.t&&x.m&&(x.s||'ダ')===s).map(x=>(T.std(kyori(x.v,x.s,x.m,x.io),x.v,x.m)-x.t)/u(x)-T.baba(x.d,x.v,x.s||'ダ')).filter(v=>Math.abs(v)<8);
  return {...d,pa:r3(P.length?P.reduce((a,x,i)=>a+wt[i]*x,0)/P.reduce((a,x,i)=>a+wt[i],0):null),ps:P.length?r3(Math.max(...P)):null,lr:r3(ms[0]),lx:z.x==null?null:r3(cap(z.x/(ban?8:1),-.6,3)),ar:r3(avg(x=>mark(x.r,x.f))),bx:(v=>v.length?r3(cap(Math.min(...v),-.6,3)):null)(L.map(x=>x.x).filter(x=>x!=null).map(x=>x/(ban?8:1))),
    sp:sp.length?r3(cap(Math.max(...sp),-3,3)):null,ag:ban?null:r3(avg(x=>{const a=x.a&&x.m?T.std3(kyori(x.v,x.s,x.m,x.io)):null;return a?cap(a-x.a,-4,4):null})),
    fr:ban?null:r3(avg(x=>x.c&&x.f>1?cap(1-2*(x.c[0]-1)/(x.f-1),-1,1):null)),sd:r3(same(x=>x.m&&race.dist&&Math.abs(x.m-race.dist)<=100)),ss:r3(same(x=>(x.s||'ダ')===s)),sv:r3(same(x=>x.v===race.venue)),wet:r3(same(x=>/重|不良/.test(x.g||''))),
    dd:ban?0:z.m&&race.dist?race.dist-z.m:null,iv:Math.round((Date.parse(race.day)-Date.parse(z.d))/DAY),sj:z.j&&jk?+(z.j===jk):null,...(z.j&&jk&&z.j!==jk?{jd:r3((T.rate(T.jk,jk)??0)-(T.rate(T.jk,z.j)??0))}:{}),...(kg&&z.k?{kd:r3((kg-z.k)/(ban?10:1))}:{}),
    ...(z.c&&z.r&&z.f>1?{ca:r3((z.c[1]-z.r)/z.f)}:{}),sc:r3(same(x=>x.v===race.venue&&x.m&&race.dist&&Math.abs(x.m-race.dist)<=50)),ba:z.v===race.venue?0:1,...(z.jra?{jra:1}:{})};
}
