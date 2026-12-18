// グラフ（外部の部品を使わず、SVGで描く）。
const NS='http://www.w3.org/2000/svg';
const svg=(tag,attrs={},parent)=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);parent?.append(e);return e};
const yen=v=>(v>=0?'+':'−')+Math.abs(Math.round(v)).toLocaleString('ja-JP')+'円';

// 折れ線（収支の推移など）。series: [{name,cls,values}]
export function lineChart(series,{height=180,unit=yen}={}){
  const W=340,H=height,P={l:8,r:8,t:14,b:22};
  const n=Math.max(...series.map(s=>(s.start||0)+s.values.length),1);
  const all=series.flatMap(s=>s.values).concat(0),lo=Math.min(...all),hi=Math.max(...all),span=hi-lo||1;
  const x=i=>P.l+(W-P.l-P.r)*(n<=1?1:i/(n-1)),y=v=>P.t+(H-P.t-P.b)*(1-(v-lo)/span);
  const root=svg('svg',{viewBox:`0 0 ${W} ${H}`,class:'chart',role:'img'});
  svg('line',{x1:P.l,x2:W-P.r,y1:y(0),y2:y(0),class:'zero'},root);
  svg('text',{x:P.l+2,y:y(0)-4,class:'axis'},root).textContent='0円';
  series.forEach((s,k)=>{
    if(!s.values.length)return;
    const o=s.start||0;
    svg('polyline',{points:s.values.map((v,i)=>x(i+o)+','+y(v)).join(' '),class:'line '+s.cls,fill:'none'},root);
    const last=s.values.at(-1);
    svg('circle',{cx:x(o+s.values.length-1),cy:y(last),r:3.5,class:'dot '+s.cls},root);
  });
  const legend=document.createElement('div');legend.className='legend';
  for(const s of series){const i=document.createElement('span');i.className='key '+s.cls;i.textContent=s.name+(s.values.length?'　'+unit(s.values.at(-1)):'　なし');legend.append(i)}
  const box=document.createElement('figure');box.className='figure';box.append(root,legend);return box;
}
// 縦の棒（区分別・自信度別など）。items: [{label,value,note,cls}]
export function barChart(items,{max,format=v=>v,height=150}={}){
  const W=340,H=height,P={t:18,b:30},bw=(W-16)/items.length;
  const top=max??Math.max(...items.flatMap(i=>i.values?i.values.map(s=>s.v):[i.value]),1e-9);
  const root=svg('svg',{viewBox:`0 0 ${W} ${H}`,class:'chart',role:'img'});
  items.forEach((it,i)=>{
    const x0=8+i*bw,vals=it.values||[{v:it.value,cls:it.cls}],w=bw*.64/vals.length;
    vals.forEach((s,j)=>{
      const h=(H-P.t-P.b)*Math.max(0,s.v)/top,xx=x0+bw*.18+j*w;
      svg('rect',{x:xx+1,y:H-P.b-h,width:w-2,height:Math.max(h,1),rx:2,class:'bar '+(s.cls||'')},root);
      svg('text',{x:xx+w/2,y:H-P.b-h-4,class:'val'+(vals.length>1?' small':''),'text-anchor':'middle'},root).textContent=format(s.v);
    });
    svg('text',{x:x0+bw/2,y:H-P.b+14,class:'axis','text-anchor':'middle'},root).textContent=it.label;
    if(it.note)svg('text',{x:x0+bw/2,y:H-P.b+26,class:'axis small','text-anchor':'middle'},root).textContent=it.note;
  });
  return root;
}
// 横の棒（エンジンの重みなど）。items: [{label,value,cls}]
export function hBars(items,{format=v=>v,max}={}){
  const W=340,row=20,H=items.length*row+6,top=max??Math.max(...items.map(i=>i.value),1e-9);
  const root=svg('svg',{viewBox:`0 0 ${W} ${H}`,class:'chart',role:'img'});
  items.forEach((it,i)=>{
    const y0=4+i*row,w=Math.max(1,(W-170)*it.value/top);
    svg('text',{x:118,y:y0+13,class:'axis','text-anchor':'end'},root).textContent=it.label;
    svg('rect',{x:124,y:y0+3,width:w,height:row-8,rx:2,class:'bar '+(it.cls||'')},root);
    svg('text',{x:128+w,y:y0+13,class:'val'},root).textContent=format(it.value,it);
  });
  return root;
}
