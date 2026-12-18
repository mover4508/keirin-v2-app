// 各買い目の勝因・敗因（必ず両方を書く）。学習データとして、押し上げた・押し下げたエンジンも残す。
import {engines} from './engines.mjs';
import {floor} from './combos.mjs';
import {TYPES,bandOf,cumFor,payClass} from './policy.mjs';
const pct=x=>(100*x).toFixed(1)+'%';
const name=id=>engines[id-1].name;

// 市場そのもの（オッズから出した確率。5.17.1まではエンジン1）と比べて、各エンジンがその組をどれだけ上げ下げしたか（重みつき）
function pushes(logs,w,i,base){
  return engines.map((e,k)=>({id:e.id,v:w[k]*(logs[k][i]-base[i])}));
}
export function bandName(cum,bands){return TYPES.find(t=>bandOf(t,cum,bands))}

export function review({ctx,logs,weights,q,tickets,type,bands,result,pol}){
  const win=ctx.keys.indexOf(result.k),top=new Set(result.k.split('-').map(Number));
  const order=[...q.keys()].sort((a,b)=>q[b]-q[a]),qRank=order.indexOf(win)+1;
  // 区分の当たり外れは、画面の「区分どおり」と同じ物差し（結果の払戻を、それまでの記録で3等分した位置）で言う
  const probBand=bandName(cumFor(ctx,q,pol)[win],bands),payBand=ctx.cuts?TYPES[payClass(+result.pay,ctx.cuts)]:null;
  const winBand=payBand??probBand,byPay=pol?.bandBy==='払戻'&&!!ctx.cuts;
  const base=Float64Array.from(floor(ctx.pm),Math.log);
  // 見送ったレース（6.6.0）：買い目が無いので、見送りの得失と、実際の組の位置を書く（次の観察に使う）
  if(!tickets.length){
    const wp=pushes(logs,weights,win,base).filter(x=>x.v>0).sort((a,b)=>b.v-a.v).slice(0,2);
    return [{k:'見送り',skip:true,hit:false,
      plus:'買わなかったので投資0円。'+(winBand!==type?'区分は「'+type+'」で、結果は「'+winBand+'」の範囲。':'区分「'+type+'」は合っていた。'),
      minus:'実際は'+result.k+'（人気'+ctx.rank[win]+'位・予想'+qRank+'位'+(payBand?'・払戻は「'+payBand+'」の範囲・'+result.pay+'円':'')+'）。'+(wp.length?'実際の組を高く見ていたのは：'+wp.map(x=>name(x.id)).join('・')+'。':''),
      support:[],oppose:[],actualRank:ctx.rank[win],actualQRank:qRank,actualBand:winBand}];
  }
  return tickets.map(t=>{
    const i=ctx.keys.indexOf(t.k),hit=t.k===result.k,p=pushes(logs,weights,i,base);
    const up=p.filter(x=>x.v>0).sort((a,b)=>b.v-a.v).slice(0,2),down=p.filter(x=>x.v<0).sort((a,b)=>a.v-b.v).slice(0,2);
    const same=t.k.split('-').map(Number).filter(n=>top.has(n));
    let plus,minus;
    if(hit){
      plus='予想'+pct(q[i])+'（市場'+pct(ctx.pm[i])+'）で的中。押し上げたエンジン：'+(up.map(x=>name(x.id)).join('・')||'なし')+'。';
      minus='危うかった点：'+(down.length?down.map(x=>name(x.id)).join('・')+'は低く見ていた。':'下げたエンジンなし。')+'配当'+t.odds+'倍（取りガミなし）。';
    }else{
      const wp=pushes(logs,weights,win,base).filter(x=>x.v>0).sort((a,b)=>b.v-a.v).slice(0,2);
      plus=(same.length?'3着内と'+same.length+'車一致（'+same.join('・')+'番）。':'3着内との一致なし。')+(winBand===type?'区分「'+type+'」は合っていた。':'');
      minus='実際は'+result.k+'（人気'+ctx.rank[win]+'位・予想'+qRank+'位'+(payBand?'・払戻は「'+payBand+'」の範囲':'・'+winBand+'の帯')+'）。'+
        (winBand!==type?'区分を「'+type+'」と見たが、結果は「'+winBand+'」の範囲。':'')+
        (payBand&&!byPay&&probBand!==payBand?'このときは買う帯を人気順の確率で決めていて、この組は「'+probBand+'」の帯に入っていた。':'')+
        '入れなかった車：'+[...top].filter(n=>!t.k.split('-').map(Number).includes(n)).join('・')+'番。'+
        (wp.length?'実際の組を高く見ていたのは：'+wp.map(x=>name(x.id)).join('・')+'。':'');
    }
    return {k:t.k,hit,plus,minus,support:up.map(x=>x.id),oppose:down.map(x=>x.id),actualRank:ctx.rank[win],actualQRank:qRank,actualBand:winBand};
  });
}
