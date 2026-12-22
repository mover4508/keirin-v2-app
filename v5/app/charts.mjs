// グラフ（外部の部品を使わず、SVGで描く）。印は細く、値だけを濃く、軸は薄く。色の意味はどの図でも同じ（s1＝実際、s2・s3＝比べる相手）。
const NS='http://www.w3.org/2000/svg';
const svg=(tag,attrs={},parent)=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);parent?.append(e);return e};
const yen=v=>(v>=0?'+':'−')+Math.abs(Math.round(v)).toLocaleString('ja-JP')+'円';
const W=340;
// 目盛り：きりのよい数字を3〜4本
function ticks(lo,hi){const span=hi-lo||1,raw=span/3,p=10**Math.floor(Math.log10(raw)),step=[1,2,5,10].map(x=>x*p).find(x=>x>=raw)||raw;
  const out=[];for(let v=Math.ceil(lo/step)*step;v<=hi+1e-9;v+=step)out.push(Math.round(v*1e6)/1e6);return out}
// 棒：先だけ丸く、根元は平ら
const barUp=(x,y,w,h)=>{const r=Math.min(4,w/2,h);return `M${x} ${y+h}V${y+r}Q${x} ${y} ${x+r} ${y}H${x+w-r}Q${x+w} ${y} ${x+w} ${y+r}V${y+h}Z`};
const barRight=(x,y,w,h)=>{const r=Math.min(4,h/2,w);return `M${x} ${y}H${x+w-r}Q${x+w} ${y} ${x+w} ${y+r}V${y+h-r}Q${x+w} ${y+h} ${x+w-r} ${y+h}H${x}Z`};
const legend=items=>{const l=document.createElement('div');l.className='legend';for(const [cls,text] of items){const i=document.createElement('span');i.className='key '+cls;i.textContent=text;l.append(i)}return l};
export const keys=legend;

// 折れ線（収支の推移など）。series: [{name,cls,values,start}]、labels: 各点の名前（なぞると出る）
export function lineChart(series,{height=190,unit=yen,labels=[]}={}){
  const H=height,P={l:70,r:10,t:10,b:10},list=series.filter(s=>s.values.length);
  const n=Math.max(...series.map(s=>(s.start||0)+s.values.length),1);
  const all=list.flatMap(s=>s.values).concat(0),lo=Math.min(...all),hi=Math.max(...all),pad=(hi-lo||1)*.06,a=lo-pad,b=hi+pad;
  const x=i=>P.l+(W-P.l-P.r)*(n<=1?1:i/(n-1)),y=v=>P.t+(H-P.t-P.b)*(1-(v-a)/(b-a));
  const root=svg('svg',{viewBox:`0 0 ${W} ${H}`,class:'chart',role:'img','aria-label':list.map(s=>s.name+' '+unit(s.values.at(-1))).join('、')});
  for(const t of ticks(lo,hi)){svg('line',{x1:P.l,x2:W-P.r,y1:y(t),y2:y(t),class:t===0?'zero':'grid'},root);
    svg('text',{x:P.l-8,y:y(t)+4,class:'axis','text-anchor':'end'},root).textContent=t===0?'0円':unit(t)}
  list.forEach(s=>{const o=s.start||0,pts=s.values.map((v,i)=>x(i+o).toFixed(1)+' '+y(v).toFixed(1));
    if(list.length===1)svg('path',{d:'M'+x(o).toFixed(1)+' '+y(0).toFixed(1)+'L'+pts.join('L')+'L'+x(o+s.values.length-1).toFixed(1)+' '+y(0).toFixed(1)+'Z',class:'area '+s.cls},root);
    svg('path',{d:'M'+pts.join('L'),class:'line '+s.cls},root);
    svg('circle',{cx:x(o+s.values.length-1),cy:y(s.values.at(-1)),r:4.5,class:'dot '+s.cls},root)});
  const cross=svg('line',{x1:0,x2:0,y1:P.t,y2:H-P.b,class:'cross',visibility:'hidden'},root),fig=document.createElement('figure');fig.className='figure';
  const tip=document.createElement('p');tip.className='tip';
  const rest=()=>{cross.setAttribute('visibility','hidden');tip.textContent=labels.length?'なぞると、その時点の数字が出ます':''};rest();
  const move=e=>{const r=root.getBoundingClientRect(),i=Math.max(0,Math.min(n-1,Math.round(((e.clientX-r.left)/r.width*W-P.l)/(W-P.l-P.r)*(n-1))));
    cross.setAttribute('x1',x(i));cross.setAttribute('x2',x(i));cross.setAttribute('visibility','visible');
    tip.textContent=[labels[i],...list.map(s=>{const v=s.values[i-(s.start||0)];return v==null?null:(list.length>1?s.name+' ':'')+unit(v)})].filter(Boolean).join('　')};
  if(labels.length){root.addEventListener('pointermove',move);root.addEventListener('pointerdown',move);root.addEventListener('pointerleave',rest)}
  fig.append(root);if(labels.length)fig.append(tip);
  if(series.length>1)fig.append(legend(series.map(s=>[s.cls,s.name+(s.values.length?'　'+unit(s.values.at(-1)):'　なし')])));
  return fig;
}
// 縦の棒（区分別・自信度別など）。items: [{label,value,note,cls}] か [{label,values:[{v,cls}],note}]
export function barChart(items,{max,format=v=>v,height=168}={}){
  const H=height,P={t:20,b:34},slot=(W-8)/items.length,top=max??Math.max(...items.flatMap(i=>i.values?i.values.map(s=>s.v):[i.value]),1e-9);
  const root=svg('svg',{viewBox:`0 0 ${W} ${H}`,class:'chart',role:'img','aria-label':items.map(it=>it.label+' '+(it.values?it.values.map(s=>s.v==null?'なし':format(s.v)).join('／'):format(it.value))).join('、')}),base=H-P.b;
  svg('line',{x1:4,x2:W-4,y1:base,y2:base,class:'zero'},root);
  items.forEach((it,i)=>{const mid=4+slot*(i+.5),vals=it.values||[{v:it.value,cls:it.cls}],w=Math.min(24,(slot*.78-2*(vals.length-1))/vals.length),x0=mid-(w*vals.length+2*(vals.length-1))/2;
    vals.forEach((s,j)=>{if(s.v==null)return;const h=(base-P.t)*Math.max(0,s.v)/top,x=x0+j*(w+2);
      if(h>.5)svg('path',{d:barUp(x,base-h,w,h),class:'bar '+(s.cls||'s1')},root);
      svg('text',{x:x+w/2,y:base-h-5,class:'val'+(vals.length>1?' small':''),'text-anchor':'middle'},root).textContent=format(s.v)});
    svg('text',{x:mid,y:base+15,class:'axis strong','text-anchor':'middle'},root).textContent=it.label;
    if(it.note)svg('text',{x:mid,y:base+28,class:'axis small','text-anchor':'middle'},root).textContent=it.note});
  return root;
}
// 横の棒（エンジンの重み・回収率の見比べなど）。items: [{label,value,cls}]、ref: 目安の線 {v,name}
export function hBars(items,{format=v=>v,max,left=112,ref}={}){
  const row=28,H=items.length*row+(ref?22:4),top=Math.max(max??0,...items.map(i=>i.value),ref?.v??0,1e-9),room=W-left-74;
  const root=svg('svg',{viewBox:`0 0 ${W} ${H}`,class:'chart',role:'img','aria-label':items.map(it=>it.label+' '+format(it.value,it)).join('、')}),y1=ref?18:0;
  // 目安の線は、棒と数字の下に敷く（数字に線が重なると読めないので、数字は地の色で縁取る）
  if(ref){const x=left+room*ref.v/top;svg('line',{x1:x,x2:x,y1:y1,y2:y1+items.length*row,class:'ref'},root);svg('text',{x,y:12,class:'axis','text-anchor':'middle'},root).textContent=ref.name}
  items.forEach((it,i)=>{const y=y1+i*row,w=Math.max(0,room*it.value/top);
    svg('text',{x:left-8,y:y+18,class:'axis strong','text-anchor':'end'},root).textContent=it.label;
    if(w>.5)svg('path',{d:barRight(left,y+7,w,14),class:'bar '+(it.cls||'s1')},root);
    svg('text',{x:left+w+6,y:y+18.5,class:'val edge'},root).textContent=format(it.value,it)});
  svg('line',{x1:left,x2:left,y1:y1+2,y2:y1+items.length*row-2,class:'zero'},root);
  return root;
}
