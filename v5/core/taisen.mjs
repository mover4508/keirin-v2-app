// 対戦の成績（6.48.0）：同じレースを走る人どうしが、前に当たったとき、どちらが先着したか。
//  ・よそのサイトの対戦表（1年分。hoka.mjs）があれば、それを使う（選手の sz.h＝［先着した数, 当たった数］）。無ければ、手元の記録の着順から数える
//  ・手元の分は、選手ごとに直近 KEEP 走の「レースの通し番号と着」だけを持つ。名前の組ごとに持つと、増え続けて重くなる
//  ・本物の記録（競輪、前に当たったことのある349レース）：先着の多い人を少し上げると、来た組をより高く見られる向き（良さ＋0.002〜0.008、はっきり度1.4〜2.0）。逆向きにすると、はっきり悪くなる（−0.016、−3.1）
export const KEEP=40;
const keyOf=x=>x?.name?x.name+'|'+(x.term??''):null;
export class Taisen{
  constructor(){this.n=0;this.m=new Map()}
  // 覚えた1人分の並びは、書き換えずに作り直す。だから写しは、入れ物だけを写せばよい
  copy(){const c=new Taisen();c.n=this.n;c.m=new Map(this.m);return c}
  // 着順で覚える（失格・落車など、着の無い人は数えない。同着は、どちらの勝ちにもしない）
  learn(race,finish){
    const by=new Map((race.riders||[]).map(x=>[+x.n,keyOf(x)])),L=(finish||[]).filter(f=>/^\d+$/.test(f.rank)&&by.get(+f.n));if(L.length<2)return;
    const id=++this.n;for(const f of L){const k=by.get(+f.n);this.m.set(k,[...(this.m.get(k)||[]),id,+f.rank].slice(-2*KEEP))}
  }
  // このレースの相手に対する［先着した数, 当たった数］（車番→値）
  of(race){
    const R=race.riders||[],seen=R.map(x=>{const a=this.m.get(keyOf(x)),o=new Map();if(a)for(let i=0;i<a.length;i+=2)o.set(a[i],a[i+1]);return o}),out=new Map();
    R.forEach((x,i)=>{let w=0,n=0;for(const [id,k] of seen[i])for(let j=0;j<R.length;j++){if(j===i)continue;const o=seen[j].get(id);if(o==null||o===k)continue;n++;if(k<o)w++}out.set(+x.n,[w,n])});
    return out;
  }
}
