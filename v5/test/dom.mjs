// 画面の試験に使う、ごく小さな画面の代わり（6.16.0）。描く途中で止まらないか・何が出るかだけを確かめる（見た目は確かめない）。
class Node{
  constructor(tag){this.tagName=String(tag||'').toUpperCase();this.childNodes=[];this.parent=null;this.attrs={};this.handlers={};this.dataset={};this.className='';this.hidden=false;this.disabled=false;this.value='';this._text='';this.open=false;this.style={}}
  get childElementCount(){return this.childNodes.filter(x=>x instanceof Node&&x.tagName).length}
  get children(){return this.childNodes.filter(x=>x instanceof Node)}
  get classList(){const me=this,list=()=>me.className.split(/\s+/).filter(Boolean);return {add:(...c)=>{me.className=[...new Set([...list(),...c])].join(' ')},remove:c=>{me.className=list().filter(x=>x!==c).join(' ')},toggle:(c,on)=>{const has=list().includes(c),want=on??!has;if(want&&!has)me.className=[...list(),c].join(' ');if(!want&&has)me.className=list().filter(x=>x!==c).join(' ')},contains:c=>list().includes(c)}}
  append(...kids){for(const k of kids){if(k===null||k===undefined)throw Error('空のものを画面に入れようとしました');if(k instanceof Node){if(k.parent)k.parent.childNodes=k.parent.childNodes.filter(x=>x!==k);k.parent=this;this.childNodes.push(k)}else this.childNodes.push({text:String(k)})}}
  replaceChildren(...kids){this.childNodes=[];this._text='';this.append(...kids)}
  remove(){if(this.parent)this.parent.childNodes=this.parent.childNodes.filter(x=>x!==this);this.parent=null}
  set textContent(v){this.childNodes=v===''||v==null?[]:[{text:String(v)}]}
  get textContent(){return this.childNodes.map(x=>x instanceof Node?x.textContent:x.text).join('')}
  setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]??null}removeAttribute(k){delete this.attrs[k]}
  addEventListener(t,f){(this.handlers[t]??=[]).push(f)}
  closest(){return this}
  click(){this.onclick?.({target:this})}
  getBoundingClientRect(){return {left:0,top:0,width:340,height:190}}
  cloneNode(){const n=new Node(this.tagName);Object.assign(n.attrs,this.attrs);n.className=this.className;for(const k of this.childNodes)n.append(k instanceof Node?k.cloneNode(true):k.text);return n}
  *walk(){yield this;for(const k of this.childNodes)if(k instanceof Node)yield* k.walk()}
}
export function screen(){
  const ids={};for(const id of ['main','status','ver','toast','tabs','kind','title'])ids[id]=new Node('div');
  for(const k of ['keirin','auto']){const b=new Node('button');b.dataset.kind=k;ids.kind.append(b)}
  for(const t of ['yoso','kekka','seiseki','gakushu','hozon']){const b=new Node('button');b.dataset.tab=t;ids.tabs.append(b)}
  const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),querySelector:s=>s[0]==='#'?ids[s.slice(1)]||null:null,activeElement:null,visibilityState:'visible',body:new Node('body')};
  return {Node,document,ids,make:t=>new Node(t),
    // 折りたたみを全部開く（開いた時に作る中身も、作れるか確かめる）
    openAll(root){let n=0;for(let i=0;i<9;i++){const closed=[...root.walk()].filter(x=>x.tagName==='DETAILS'&&!x.open);if(!closed.length)break;for(const d of closed){d.open=true;n++;for(const f of d.handlers.toggle||[])f()}}return n}};
}
