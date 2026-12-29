// 各買い目の勝因・敗因（必ず両方を書く）。学習データとして、押し上げた・押し下げたエンジンも残す。
import {enginesOf,kotobaOf} from './engines.mjs';
import {floor} from './combos.mjs';
import {TYPES,bandOf,cumFor,payClass} from './policy.mjs';
const pct=x=>(100*x).toFixed(1)+'%';

// 市場そのもの（オッズから出した確率。5.17.1まではエンジン1）と比べて、各エンジンがその組をどれだけ上げ下げしたか（重みつき）
function pushes(engines,logs,w,i,base){
  return engines.map((e,k)=>({id:e.id,v:w[k]*(logs[k][i]-base[i])}));
}
export function bandName(cum,bands){return TYPES.find(t=>bandOf(t,cum,bands))}
// 見立てと結果（6.23.0）：荒れ専門なので「荒れた・荒れなかった」で言う
const sayType=(type,win)=>type==='荒れ'?(win==='荒れ'?'見立てどおり荒れた。':'荒れると見たが、荒れなかった。'):win==='荒れ'?'荒れないと見たが、荒れた。':'見立てどおり荒れなかった。';

export function review({ctx,logs,weights,q,tickets,type,bands,result,pol,seen=ctx.rank}){
  // seen：みんなの見方での順位（人気）。予想だけで決めるレース（6.44.0）では、結果が出たあとに、締切後のオッズから付ける。無ければ人気は書かない
  const E=enginesOf(ctx.race),K=kotobaOf(ctx.race),name=id=>E[id-1].name;
  const free=!!ctx.free,rankOf=i=>seen?'人気'+seen[i]+'位・':'';
  const win=ctx.keys.indexOf(result.k),top=new Set(result.k.split('-').map(Number));
  const order=[...q.keys()].sort((a,b)=>q[b]-q[a]),qRank=order.indexOf(win)+1;
  // 区分の当たり外れは、画面の「区分どおり」と同じ物差し（結果の払戻を、それまでの記録で3等分した位置）で言う
  const probBand=bandName(cumFor(ctx,q,pol)[win],bands),payBand=ctx.cuts?TYPES[payClass(+result.pay,ctx.cuts)]:null;
  const winBand=payBand??probBand;
  const base=Float64Array.from(floor(ctx.pm),Math.log);
  // 見送ったレース（6.6.0）：買い目が無いので、見送りの得失と、実際の組の位置を書く（次の観察に使う）
  if(!tickets.length){
    const wp=pushes(E,logs,weights,win,base).filter(x=>x.v>0).sort((a,b)=>b.v-a.v).slice(0,2);
    return [{k:'見送り',skip:true,hit:false,
      plus:'買わなかったので投資0円。'+sayType(type,winBand),
      minus:'実際は'+result.k+'（'+rankOf(win)+'予想'+qRank+'位・払戻'+(+result.pay).toLocaleString('ja-JP')+'円）。'+(wp.length?'実際の組を高く見ていたのは：'+wp.map(x=>name(x.id)).join('・')+'。':''),
      support:[],oppose:[],actualRank:seen?seen[win]:null,actualQRank:qRank,actualBand:winBand}];
  }
  return tickets.map(t=>{
    const i=ctx.keys.indexOf(t.k),hit=t.k===result.k,p=pushes(E,logs,weights,i,base);
    const up=p.filter(x=>x.v>0).sort((a,b)=>b.v-a.v).slice(0,2),down=p.filter(x=>x.v<0).sort((a,b)=>a.v-b.v).slice(0,2);
    const same=t.k.split('-').map(Number).filter(n=>top.has(n));
    let plus,minus;
    if(hit){
      plus='予想'+pct(q[i])+(free?'':'（市場'+pct(ctx.pm[i])+'）')+'で的中。押し上げたエンジン：'+(up.map(x=>name(x.id)).join('・')||'なし')+'。';
      minus='危うかった点：'+(down.length?down.map(x=>name(x.id)).join('・')+'は低く見ていた。':'下げたエンジンなし。')+(free?'払戻は'+(+result.pay).toLocaleString('ja-JP')+'円。':'配当'+t.odds+'倍（取りガミなし）。');
    }else{
      const wp=pushes(E,logs,weights,win,base).filter(x=>x.v>0).sort((a,b)=>b.v-a.v).slice(0,2);
      plus=(same.length?'3着内と'+same.length+K.no+'一致（'+same.join('・')+'番）。':'3着内との一致なし。')+(winBand==='荒れ'&&type==='荒れ'?sayType(type,winBand):'');
      minus='実際は'+result.k+'（'+rankOf(win)+'予想'+qRank+'位・払戻'+(+result.pay).toLocaleString('ja-JP')+'円）。'+
        (type==='荒れ'&&winBand!=='荒れ'?sayType(type,winBand):'')+
        '入れなかった'+K.hito+'：'+[...top].filter(n=>!t.k.split('-').map(Number).includes(n)).join('・')+'番。'+
        (wp.length?'実際の組を高く見ていたのは：'+wp.map(x=>name(x.id)).join('・')+'。':'');
    }
    return {k:t.k,hit,plus,minus,support:up.map(x=>x.id),oppose:down.map(x=>x.id),actualRank:seen?seen[win]:null,actualQRank:qRank,actualBand:winBand};
  });
}
