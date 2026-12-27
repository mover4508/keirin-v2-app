// バンク（6.16.0）：次に買うレースの締切までの時間を、競輪場の1周で見せる。
// 買い目の3人が、決勝線（締切）へ向かって左回りに進む。走路の3本の線は、本物と同じ（内圏線・外帯線・イエローライン）。
const NS='http://www.w3.org/2000/svg';
const svg=(tag,attrs={},parent)=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);parent?.append(e);return e};
const W=360,H=216,cx=180,cy=98,A=86,R=72,BAND=40;      // 中心・直線の半分・走路の中心線の半径・走路の幅
const STRAIGHT=2*A,ARC=Math.PI*R,LAP=2*STRAIGHT+2*ARC,GOAL=cx+A-22; // 決勝線はホームの直線の終わり近く
// 決勝線から進んだ長さ s の位置。ホームの直線を右へ、コーナーを上へ、バックの直線を左へ、コーナーを下へ
function at(s){
  s=((s%LAP)+LAP)%LAP;const d=cx+A-GOAL;
  if(s<d)return [GOAL+s,cy+R];s-=d;
  if(s<ARC){const t=s/R;return [cx+A+R*Math.sin(t),cy+R*Math.cos(t)]}s-=ARC;
  if(s<STRAIGHT)return [cx+A-s,cy-R];s-=STRAIGHT;
  if(s<ARC){const t=s/R;return [cx-A-R*Math.sin(t),cy-R*Math.cos(t)]}s-=ARC;
  return [cx-A+s,cy+R];
}
const oval=(r,extra={})=>({d:`M${cx-A} ${cy+r}H${cx+A}A${r} ${r} 0 0 0 ${cx+A} ${cy-r}H${cx-A}A${r} ${r} 0 0 0 ${cx-A} ${cy+r}Z`,fill:'none',...extra});
// from：1周の始まり（締切の何分前か）、mark：最終の買い目が決まる時刻（締切の何分前か）、cars：買い目の車番
// plain：まだ決まっていないとき。車番と色を付けない（6.38.0。決まる前の車番を、買い目と間違えないように）
export function bank({from=60,mark=null,cars=[],label='',plain=false}={}){
  const box=document.createElement('div');box.className='bank';
  const root=svg('svg',{viewBox:`0 0 ${W} ${H}`,'aria-hidden':'true'});
  svg('path',oval(R-BAND/2,{class:'field'}),root);
  svg('path',oval(R,{class:'road','stroke-width':BAND}),root);
  svg('path',oval(R-BAND/2+5,{class:'l-in'}),root);
  svg('path',oval(R-BAND/2+10,{class:'l-red'}),root);
  svg('path',oval(R+BAND/2-13,{class:'l-yellow'}),root);
  const y0=cy+R-BAND/2,line=(x,cls)=>svg('line',{x1:x,x2:x,y1:y0,y2:y0+BAND,class:cls},root);
  const text=(x,t,cls)=>{svg('text',{x,y:cy+R+BAND/2+17,'text-anchor':'middle',class:cls},root).textContent=t};
  line(GOAL,'goal');if(cars.length)text(GOAL,'締切','flag');
  if(mark!=null){const x=at(LAP*(1-mark/from))[0];line(x,'mark');text(Math.min(x-4,GOAL-68),'買い目が決まる','flag soft')}
  const g=svg('g',{},root),riders=cars.map(n=>{const c=svg('g',{class:'rider '+(plain?'kari':'c'+n)},g);svg('circle',{r:15},c);svg('text',{'text-anchor':'middle',y:5.6},c).textContent=plain?'':n;return c});
  const mid=document.createElement('div');mid.className='infield';
  const top=document.createElement('p'),big=document.createElement('p'),sub=document.createElement('p');
  top.className='i-top';big.className='i-big';sub.className='i-sub';top.textContent=label;mid.append(top,big,sub);
  box.append(root,mid);
  // 残り（分）から位置を決める。先頭のうしろに2人が続く
  const move=left=>{const p=Math.max(0,Math.min(1,1-left/from));riders.forEach((c,i)=>{const [x,y]=at(p*LAP-i*32);c.setAttribute('transform',`translate(${x.toFixed(2)} ${y.toFixed(2)})`)})};
  return {node:box,move,big:nodes=>big.replaceChildren(...nodes),sub:t=>{sub.textContent=t},top:t=>{top.textContent=t},urgent:on=>box.classList.toggle('urgent',on)};
}
