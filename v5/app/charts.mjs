// 図（6.22.0で作り直し）。はじめての人が見て、すぐ分かることを最優先にする。
//  ・どの図も、上に「結論」を文で書き、その下に図を置く。図は結論の根拠。
//  ・お金の戻りは、％ではなく「100円あたり何円」で見せる。黄色い線が100円（元どおり）。
//  ・どの図でも同じ約束：塗り＝実際、白い札＝見込み・計画（数字つき）、緑＝増えた・来やすい、赤＝減った・来にくい、青＝今のやり方、灰色＝比べる相手。
//  ・増える方と減る方は、左右（上下）に分ける。同じ向きには伸ばさない。
// 外部の部品は使わない。棒や点はふつうの箱（div）、線とバンクは SVG で描く。
const NS='http://www.w3.org/2000/svg';
const svg=(tag,attrs={},parent)=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);parent?.append(e);return e};
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const add=(p,...kids)=>{for(const k of kids)if(k!=null)p.append(k);return p};
const num=v=>Math.round(v).toLocaleString('ja-JP');
const signed=v=>(Math.round(v)>0?'+':Math.round(v)<0?'−':'')+num(Math.abs(v))+'円';
const per=x=>(Math.max(0,Math.min(1,Number.isFinite(x)?x:0))*100).toFixed(2)+'%';
// 数字は大きく、単位は小さく：「48円」「88点」「±12％」
const figure=(text,cls)=>{const m=/^([^\d]*[\d,.]+)(.*)$/.exec(String(text)),s=el('span',cls);if(!m){s.textContent=text;return s}add(s,el('b',null,m[1]));if(m[2])s.append(el('small',null,m[2]));return s};

// 図の入れ物：結論（太字）→ 読み方（小さい字）→ 図
export function zu(title,body,{how='',keys=null}={}){
  const f=el('figure','zu'),c=el('figcaption');if(title)c.append(el('b',null,title));if(how)c.append(el('span',null,how));
  if(c.childNodes.length)f.append(c);add(f,...[].concat(body));if(keys)f.append(legend(keys));return f;
}
// 印の意味：[形, 言葉]。形＝s1 s0 up down（塗り）・pin（白い札）・goal（黄色い線）
export const legend=list=>{const l=el('div','legend');for(const [cls,text] of list)l.append(el('span','key '+cls,text));return l};

// ── バンクで見る「100円あたり」：1周で100円（元どおり）。予想タブの締切のバンクと同じ走路を、決勝線から左回りに塗る
export function lap({value,unit='円',top='',sub='',flag='',full=100}){
  const W=360,H=210,cx=180,cy=91,A=88,R=69,B=28,goal=cx+A-22,v=Math.max(0,value||0),box=el('div','bank lap'),root=svg('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':top+' '+Math.round(v)+unit+' '+sub});
  // 決勝線から始まって1周する道（ホームの直線→コーナー→バックの直線→コーナー→ホームの直線）
  const ring=(r,x0=goal)=>`M${x0} ${cy+r}H${cx+A}A${r} ${r} 0 0 0 ${cx+A} ${cy-r}H${cx-A}A${r} ${r} 0 0 0 ${cx-A} ${cy+r}H${x0}`;
  svg('path',{d:ring(R-B/2)+'Z',class:'field'},root);svg('path',{d:ring(R),class:'road','stroke-width':B,fill:'none'},root);
  for(const [r,cls] of [[R-B/2+4,'l-in'],[R-B/2+8,'l-red'],[R+B/2-9,'l-yellow']])svg('path',{d:ring(r),class:cls,fill:'none'},root);
  const p=Math.min(1,v/full);
  if(p>0){svg('path',{d:ring(R),class:'run'+(v>=full?' up':''),'stroke-width':B,fill:'none',pathLength:100,'stroke-dasharray':(100*p).toFixed(2)+' 200'},root);
    // 走っている先頭：塗りの先に、白い点
    const [x,y]=around(p,{cx,cy,A,R,goal});if(p<1)svg('circle',{cx:x.toFixed(1),cy:y.toFixed(1),r:B/2,class:'head-dot'},root),svg('circle',{cx:x.toFixed(1),cy:y.toFixed(1),r:4.5,class:'head-eye'},root)}
  svg('line',{x1:goal,x2:goal,y1:cy+R-B/2-3,y2:cy+R+B/2+3,class:'l-goal'},root);
  if(flag)svg('text',{x:goal,y:cy+R+B/2+20,'text-anchor':'middle',class:'flag'},root).textContent=flag;
  const mid=el('div','infield'),big=el('p','i-big');add(big,el('b',null,num(v)),el('i',null,unit));add(mid,el('p','i-top',top),big,el('p','i-sub',sub));return add(box,root,mid);
}
// 1周のうち p（0〜1）だけ進んだ位置
function around(p,{cx,cy,A,R,goal}){
  const arc=Math.PI*R,all=4*A+2*arc;let s=p*all;const d=cx+A-goal;
  if(s<d)return [goal+s,cy+R];s-=d;if(s<arc){const t=s/R;return [cx+A+R*Math.sin(t),cy+R*Math.cos(t)]}s-=arc;
  if(s<2*A)return [cx+A-s,cy-R];s-=2*A;if(s<arc){const t=s/R;return [cx-A-R*Math.sin(t),cy-R*Math.cos(t)]}s-=arc;return [cx-A+s,cy+R];
}

// ── 横の棒：名前の下に、画面いっぱいの棒。items: [{name,sub,value,pin,now,cls}]
//  goal：黄色い線（元どおりなど）の値。max：右端の値。pin：白い札（見込み・計画。中に数字）。slim：1行に縮めた形（項目が多いとき）
export function bars(items,{goal=null,max=null,format=v=>num(v)+'円',tag=v=>num(v),slim=false}={}){
  const vals=items.flatMap(i=>[i.value,i.pin]).filter(Number.isFinite),most=Math.max(...vals,goal??0,1e-9),top=max??(goal!=null&&most>goal?most*1.04:most),box=el('div','bars'+(slim?' slim':''));
  for(const it of items){const r=el('div','bar'+(it.now?' now':'')),n=el('span','b-name',it.name),t=el('span','b-track'),none=!Number.isFinite(it.value);
    if(it.sub)n.append(el('small',null,it.sub));
    if(!none){const f=el('i','b-fill '+(it.cls||(it.now===false?'s0':'s1')));f.style.width=per(it.value/top);t.append(f)}
    if(Number.isFinite(it.pin)){const p=el('i','b-pin',tag(it.pin));p.style.left=per(it.pin/top);t.append(p)}
    if(goal!=null){const g=el('i','b-goal');g.style.left=per(goal/top);t.append(g)}
    add(r,n,none?el('span','b-val none','まだ'):figure(format(it.value,it),'b-val'),t);box.append(r)}
  return box;
}

// ── 縦の棒：日ごとの戻りなど。items: [{label,value,detail,strong}]。押すと下に、その中身が出る
export function columns(items,{goal=null,goalName='',format=v=>num(v),good=null,tip=''}={}){
  const top=Math.max(...items.map(i=>i.value||0),goal??0,1e-9)*1.02,box=el('div','cols'),plot=el('div','c-plot'),x=el('div','c-x'),say=el('p','tip',tip),up=v=>'calc((100% - 22px) * '+Math.max(0,v/top).toFixed(4)+')',all=[];
  if(goal!=null){const g=el('i','c-goal');g.style.bottom=up(goal);if(goalName)g.append(el('span',null,goalName));plot.append(g)}
  for(const it of items){const b=el(it.detail?'button':'div','col'+(it.strong?' strong':'')),f=el('i','c-bar '+(good!=null&&it.value>=good?'up':'s1'));
    if(it.detail){b.type='button';b.setAttribute('aria-label',it.label+' '+format(it.value)+'。'+it.detail);b.onclick=()=>{for(const o of all)o.classList.toggle('pick',o===b);say.textContent=it.detail}}
    f.style.height=up(it.value||0);add(b,el('span','c-val',Number.isFinite(it.value)?format(it.value):'—'),f);all.push(b);plot.append(b);x.append(el('span',it.strong?'strong':'',it.label))}
  add(box,plot,x);if(tip)box.append(say);return box;
}

// ── 左右の棒：増えた・減った、来やすい・来にくい。まん中が0。名前は棒と反対の側に置く。items: [{name,value,mark}]
export function sides(items,{format=signed,left='減った',right='増えた'}={}){
  const top=Math.max(...items.map(i=>Math.abs(i.value)),1e-9),box=el('div','sides'),head=el('div','side head');add(head,el('span','s-name','← '+left),el('span','s-name',right+' →'));box.append(head);
  for(const it of items){const plus=it.value>=0,r=el('div','side '+(plus?'up':'down')),n=el('span','s-name'),b=el('span','s-bar'),f=el('i','s-fill');
    if(it.mark)n.append(it.mark);n.append(el('span',null,it.name));f.style.width='calc((100% - 62px) * '+(Math.abs(it.value)/top).toFixed(4)+')';add(b,f,el('b',null,format(it.value)));if(plus)add(r,n,b);else add(r,b,n);box.append(r)}
  return box;
}
// ラインの絵：●＝選んだ人、○＝選ばない人。左が先頭
export function katachi(text){const g=el('span','kata');g.setAttribute('aria-hidden','true');for(const line of text.split(' ')){const l=el('span','k-line');for(const c of line)l.append(el('i',c==='●'?'on':''));g.append(l)}return g}

// ── 幅：悪いとき〜良いとき。0円の線を基準に、左が損・右が得
export function range({lo,mid,hi},{format=signed,names=['悪いと','ふつう','良いと']}={}){
  const a=Math.min(lo,0),b=Math.max(hi,0),pad=(b-a||1)*.05,at=v=>(v-a+pad)/(b-a+2*pad),box=el('div','range'),t=el('div','r-track'),zero=el('i','r-zero');zero.style.left=per(at(0));zero.append(el('span',null,'0円'));
  const seg=(x,y,cls)=>{if(y<=x)return;const s=el('i','r-band '+cls);s.style.left=per(at(x));s.style.width=per(at(y)-at(x));if(x===lo)s.classList.add('from');if(y===hi)s.classList.add('to');t.append(s)};
  seg(lo,Math.min(hi,0),'down');seg(Math.max(lo,0),hi,'up');const m=el('i','r-mid');m.style.left=per(at(mid));add(t,zero,m);
  const cell=(name,v,cls)=>add(el('div',cls),el('span',null,name),el('b',v<0?'minus':'plus',format(v)));
  return add(box,t,add(el('div','r-names'),cell(names[0],lo,'l'),cell(names[1],mid,'c'),cell(names[2],hi,'r')));
}

// ── 割合の帯：全体を1本にして、中の分かれ方を見せる。parts: [{name,value,on}]（on＝注目する所だけ青）
export function share(parts,{format=p=>Math.round(100*p)+'％'}={}){
  const all=parts.reduce((a,x)=>a+x.value,0)||1,b=el('div','share');b.setAttribute('role','img');b.setAttribute('aria-label',parts.map(x=>x.name+' '+format(x.value/all)).join('、'));
  for(const x of parts){if(!(x.value>0))continue;const s=el('span',x.on?'on':''),p=x.value/all;s.style.flexGrow=String(p);if(p>=.13)add(s,el('b',null,format(p)),p>=.2?el('small',null,x.name):null);b.append(s)}
  return b;
}
// ── 10回に何回：点10個のうち、色のついた分
export function dots(p,{n=10,cls=''}={}){const b=el('span','dots'+(cls?' '+cls:''));b.setAttribute('role','img');b.setAttribute('aria-label',n+'回に'+(n*p).toFixed(1).replace(/\.0$/,'')+'回');for(let i=0;i<n;i++){const d=el('i'),f=el('i');f.style.width=per(n*p-i);d.append(f);b.append(d)}return b}
// ── 当たり外れの並び：古い順に、右がいちばん新しい
export function strip(hits){const b=el('div','strip');b.setAttribute('role','img');b.setAttribute('aria-label',hits.length+'レースのうち'+hits.filter(Boolean).length+'回当たり');for(const h of hits)b.append(el('i',h?'on':''));return b}

// ── 線：お金の流れ。目盛りは、3本以上入る中で、いちばん大きい、きりのよい間隔（1・2・5・10…）
export function ticks(lo,hi){
  const p=10**Math.floor(Math.log10((hi-lo||1)/3)),at=s=>{const out=[];for(let v=Math.ceil(lo/s-1e-9)*s;v<=hi+1e-9;v+=s)out.push(Math.round(v*1e6)/1e6||0);return out};
  for(const k of [10,5,2,1]){const t=at(k*p);if(t.length>=3)return t}return at(p);
}
// 「−2万円」「+500円」：万の位でそろうときだけ「万」にまとめる
const short=v=>v===0?'0円':(v>0?'+':'−')+(Math.abs(v)>=1e4&&Math.abs(v)%1e3===0?Math.abs(v)/1e4+'万円':num(Math.abs(v))+'円');
// 目盛りの文字の幅（おおよそ）：数字は細く、漢字と符号は広い
const wide=t=>[...t].reduce((a,c)=>a+(/\d/.test(c)?7:c===','?3.5:11.5),0);
let uid=0,last=0;
// 図をなぞっている最中か（最後に指が動いてから3秒まで）。30秒ごとの描き直しは、この間は見送る（札が急に消えないように）
export const touching=()=>Date.now()-last<3000;
//  series：[{name,cls,values,start}]。1本だけなら、0円の線との間を塗る（下＝減った分・赤、上＝増えた分・緑）
//  xs：横の位置（0〜1）を自分で決めるとき。無ければ等間隔。marks：横の目盛り [{at,text}]（at＝何番目か）か [{x,text}]（x＝横の位置0〜1）
//  tell(i)：なぞった所の説明 [小見出し, 太字, 補足]
export function flow(series,{marks=[],tell=null,height=212,hint='なぞると、その時点の数字が出ます',xs=null}={}){
  const W=340,H=height,list=series.filter(s=>s.values.length),n=Math.max(...series.map(s=>(s.start||0)+s.values.length),1),one=list.length===1;
  const all=list.flatMap(s=>s.values).concat(0),lo=Math.min(...all),hi=Math.max(...all),pad=(hi-lo||1)*.07,a=lo-pad,b=hi+pad,T=ticks(lo,hi),P={l:10+Math.max(...T.map(t=>wide(short(t)))),r:10,t:12,b:26};
  const X=p=>P.l+(W-P.l-P.r)*p,x=i=>X(xs?xs[i]:n<=1?1:i/(n-1)),y=v=>P.t+(H-P.t-P.b)*(1-(v-a)/(b-a)),f1=v=>v.toFixed(1);
  const root=svg('svg',{viewBox:`0 0 ${W} ${H}`,class:'chart',role:'img','aria-label':list.map(s=>s.name+' '+signed(s.values.at(-1))).join('、')});
  const id='zu'+(++uid),defs=svg('defs',{},root);
  for(const [k,y0,y1] of [['u',0,y(0)],['d',y(0),H]]){const c=svg('clipPath',{id:id+k},defs);svg('rect',{x:0,y:f1(y0),width:W,height:f1(Math.max(0,y1-y0))},c)}
  for(const m of marks)svg('text',{x:f1(m.x!=null?X(m.x):Math.min(W-16,x(m.at))),y:H-7,class:'axis','text-anchor':m.x!=null?'middle':m.at<=0?'start':m.at>=n-1?'end':'middle'},root).textContent=m.text;
  for(const t of T){svg('text',{x:P.l-8,y:f1(y(t)+4),class:'axis','text-anchor':'end'},root).textContent=short(t);svg('line',{x1:P.l,x2:W-P.r,y1:f1(y(t)),y2:f1(y(t)),class:t===0?'zero':'grid'},root)}
  list.forEach(s=>{const o=s.start||0,pts=s.values.map((v,i)=>f1(x(i+o))+' '+f1(y(v))),end=x(o+s.values.length-1);
    if(one)for(const [k,cls] of [['u','up'],['d','down']])svg('path',{d:'M'+f1(x(o))+' '+f1(y(0))+'L'+pts.join('L')+'L'+f1(end)+' '+f1(y(0))+'Z',class:'area '+cls,'clip-path':'url(#'+id+k+')'},root);
    svg('path',{d:'M'+pts.join('L'),class:'line '+(one?'ink':s.cls),pathLength:1},root)});
  list.forEach(s=>svg('circle',{cx:f1(x((s.start||0)+s.values.length-1)),cy:f1(y(s.values.at(-1))),r:5.5,class:'now-dot '+(one?'goal':s.cls)},root));
  const cross=svg('line',{x1:0,x2:0,y1:P.t,y2:H-P.b,class:'cross',visibility:'hidden'},root),spot=svg('circle',{r:5,class:'spot',visibility:'hidden'},root),fig=el('div','flow'),tip=el('div','bubble');tip.hidden=true;
  fig.append(root,tip);if(tell&&hint)fig.append(el('p','tip',hint));
  const rest=()=>{last=0;for(const e of [cross,spot])e.setAttribute('visibility','hidden');tip.hidden=true};
  const near=q=>{let b=0;for(let i=1;i<n;i++)if(Math.abs(xs[i]-q)<=Math.abs(xs[b]-q))b=i;return b}; // いちばん近い所（同じ近さなら新しい方）
  const move=e=>{last=Date.now();const r=root.getBoundingClientRect(),q=((e.clientX-r.left)/r.width*W-P.l)/(W-P.l-P.r),i=xs?near(q):Math.max(0,Math.min(n-1,Math.round(q*(n-1)))),t=tell(i);if(!t){rest();return}
    cross.setAttribute('x1',f1(x(i)));cross.setAttribute('x2',f1(x(i)));cross.setAttribute('visibility','visible');
    if(one){const v=list[0].values[i-(list[0].start||0)];if(v!=null){spot.setAttribute('cx',f1(x(i)));spot.setAttribute('cy',f1(y(v)));spot.setAttribute('visibility','visible')}}
    tip.replaceChildren(el('span',null,t[0]),el('b',null,t[1]),...(t[2]?[el('small',null,t[2])]:[]));tip.hidden=false;tip.style.left=per(Math.max(.2,Math.min(.8,x(i)/W)))};
  if(tell){for(const k of ['pointermove','pointerdown'])root.addEventListener(k,move);for(const k of ['pointerleave','pointercancel'])root.addEventListener(k,rest)}
  return fig;
}
// 期間の切り替え：[[値, 言葉]…]
export function chips(list,now,pick){const b=el('div','chips');for(const [k,t] of list){const c=el('button',k===now?'on':'',t);c.type='button';c.setAttribute('aria-pressed',String(k===now));c.onclick=()=>pick(k);b.append(c)}return b}
