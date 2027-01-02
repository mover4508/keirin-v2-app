// 設定タブ：自動取得の入・切、記録の保存と復元、更新、安全の確かめ。使い方とことばの説明もここに置く。
import {kyogi,HOUSHIKI} from './kyogi.mjs';
import {skipHidden} from '../core/miokuri.mjs';
import {predictionHouList,nameHou,fukuN,SHIRASERU} from '../core/houshiki.mjs';
import {kubunChip,hoshi,shiki} from './fuda.mjs';
import {el,add,yen,pct,hm,num,fold,section,panel,facts,button,toggle,toast} from './parts.mjs';
import {chips} from './charts.mjs';

const when=iso=>new Date(iso).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
const size=b=>b>=1e6?(b/1e6).toFixed(1)+'MB':Math.max(1,Math.round(b/1e3))+'KB';

// 使い方（順番のある3つ）と、ことばの説明
export function guide(box,done,seen=true,S=null){
  const W=kyogi(S),sp=S?.sport||null,lead=S?.fetch?.cfg?.leadLast||5,ol=el('ol','steps');
  for(const [t,s] of [['予想は、自動で出ます',sp?W.saki+'全部のレースで、「堅め・標準・荒れ」のどれになりそうかと、いちばん当たりやすそうな買い方を、1レースずつ見分けます。':W.saki+'全部のレースを1つずつ見て、「堅め・標準・荒れ」のどれになりそうかを見分けます。当たる見込みが低すぎるレースは見送り、残りを予想に出します。'],
    ['締切の前に、確かめ直します','締切の'+lead+'分前に、'+W.minaosu+(sp==='fune'?'（1日54レースまで。ほかは、朝の予想のままです）':'')+'買う'+W.ken+'が変わることもあります。'],
    ['結果も、自動で入ります','当たりはずれと、戻った額が出ます。結果が出るたびに学んで、次の予想を直します。']])ol.append(add(el('li'),el('b',null,t),el('span',null,s)));
  box.append(ol,el('h4',null,'お金を使うかどうか'),el('p',null,!sp?'お金は使いません。予想を、1点100円で買ったつもりで記録し、成績を確かめます。このアプリは'+W.ken+'を買いません。':'はじめは「記録だけ」なので、お金は使いません。買ってみるときは、設定の「記録だけにする」を切ると、自信度が★'+SHIRASERU+'つ以上のレースを、締切の前に知らせます。このアプリは'+W.ken+'を買いません。買うのは自分です。'));
  const sub=(h,dl)=>box.append(el('h4',null,h),dl),dl=rows=>{const d=el('dl','words');for(const [k,t] of rows)d.append(add(el('dt'),k instanceof Node?k:el('span',null,k)),el('dd',null,t));return d};
  sub('区分（どんなレースになりそうか）',dl([[kubunChip('堅め'),'強い'+W.hito+'が、そのまま上位に来そうなレースです。当たりやすく、戻りは少なめです。'],[kubunChip('標準'),'堅めと荒れの、間くらいのレースです。'],[kubunChip('荒れ'),'思いがけない'+W.hito+'が上位に来そうなレースです。当たりにくく、戻りは大きくなります。']]));
  if(!sp)sub('ねらいめと見送り',dl([['穴・中穴・大穴','当たると、100円が約'+yen(S?.sen?.hon||1000)+'以上になりそうな組が「穴」、約'+yen(S?.sen?.obi?.[0]||3000)+'以上が「中穴」、約'+yen(S?.sen?.obi?.[1]||10000)+'以上が「大穴」です。どの方式でも同じです。それより安そうな組（本命）は買いません。いくらになるかは、これまでの結果から学んだ見込みです。本当の戻りは、ずれます。過去の記録では、当たったときの約半分が、線より安い戻りでした。'],['何点買うか','1点足すごとに、当たる見込みがしっかり増える組だけを、1〜3点選びます。3点のときの最後の1点は、見込みのある中穴か大穴があれば、その組にします。'],['見送り','選べる組が1つも無いレースと、どれか1つでも当たる見込みが、低いレースです。'+(S?.sen?.mi?'いまの線は、3点で'+pct(S.sen.mi[2],0)+'、2点で'+pct(S.sen.mi[1],0)+'、1点で'+pct(S.sen.mi[0],0)+'です。':'')+'お金は使わず、一覧にも出しません。結果は、学習と答え合わせに使います。'],...(S?.sen?.miki?[['見送りに使う情報','並び・得点・記者の印・対戦・天気・競輪場など、予想に使う情報の全部です。'+num(S.sen.miki.kazu)+'個の情報で、見込みをもっと正しくできないかも、毎レース試しています。'+(S.sen.miki.tsukau?'いまは、効いているので、使っています。':'いまは、見込みだけのほうが正しいので、使っていません。効き始めたら、自動で使います。')]]:[])])) ;
  // 競輪（7.4.0）：考える順番
  if(!sp)sub('考える順番',dl([['① 並びを見る','同じラインの選手は、縦に並んで走ります。先頭の選手が風を受け、後ろの選手（番手）が最後に抜きにいきます。'],['② 先に動く人を読む','ラインの先頭で、前を走った回数（B）が多い人です。この回数が多い人ほど、最後は、すぐ後ろの番手に抜かれやすくなります。'],['③ 軸を決める','いちばん頼れる選手を1人決めます。どの組にも、この人を入れて、相手を選びます。'],['④ 方式を選ぶ','順番まで読めるなら3連単や2車単、3人までなら3連複、2人までならワイドや2車複です。1つのレースで、組み合わせて選びます。']]));
  // 方式：その競技で選べるものだけ
  const have=predictionHouList(sp,9),f=fukuN(sp,9);sub('方式（買い方の種類）',dl(HOUSHIKI.filter(([h])=>have.includes(h)).map(([h,t])=>[shiki(nameHou(h,sp)),t.replaceAll('{h}',W.hito).replaceAll('{n}',W.nin).replaceAll('{f}',f)+(h==='F'&&sp!=='fune'?'（7'+W.no+'立て以下は、2着まで）':'')])));
  sub('ことば',dl([[hoshi(3),'自信度です。当たりやすさと、戻りの見込みを合わせて付けています。★5つがいちばん高い自信です。'],
    ['10回に6回くらい','同じようなレースを10回予想したら、6回くらい当たりそう、という見込みです。'],
    ['100円が','当たりはずれをならした、100円あたりの戻りです。100円を超えると、増えている計算です。'+W.hiku+'がふつうです。'],
    ['1点','買う組1つのことです。1点は100円です。'],...W.kotoba,
    ['オッズ',sp?'当たると何倍になるか。このアプリは、予想にも、組を選ぶのにも、オッズを使いません。':'当たると何倍になるか。これから走るレースのオッズは見ません。終わったレースのオッズだけを、「みんなが何を選びやすいか」の練習に使い、見込みに少し混ぜます。']]));
  box.append(el('p','note',W.ken+'を買えるのは20歳からです。なくなっても困らない金額で楽しんでください。このアプリは、もうかることを約束しません。'),el('p','note','のめり込みが心配なときの相談先：公営競技ギャンブル依存症カウンセリングセンター 0120-321-153（予約の受付は平日9〜17時。年末年始は休み）'));
  if(!seen)box.append(button('読みました',()=>{done();toast('いつでも、ここと設定から読めます')},'main'));
}

export function settei(m,x){
  const {S,api,take,render,work}=x,W=kyogi(S),oto=!!S.sport,both=S.auto||S.fune?'。どの競技も共通です':'',F=S.fetch,b=S.backup||{},onServer=S.server.mode==='ターマックス';
  const old=S.retired?.sports||[];
  if(onServer&&api.purgeRetired&&old.some(r=>r.state!=='missing')){
    const p=panel(section(m,'他4競技の端末データ'),'pad');
    p.append(el('p','note','競輪専用になりました。他4競技の端末内の記録・取得データを削除できます。競輪の記録と保存済みバックアップには触れません。'));
    p.append(el('p',null,old.map(r=>r.name+'：'+(r.state==='missing'?'なし':r.state==='present'?'削除対象':'安全確認が必要')).join(' ／ ')));
    if(old.some(r=>r.state==='present'))p.append(button('他4競技の端末データを削除',q=>{if(!confirm('他4競技の端末データだけを完全削除します。競輪・保存済みバックアップは残します。よろしいですか？'))return;return work(q,'削除しています…',async()=>{const r=await api.purgeRetired();take(r.summary);render();toast(r.out.blocked.length?'一部は安全のため残しました':'他4競技の端末データを削除しました')})}));
  }
  if(F){const s=section(m,'自動取得'),p=panel(s),C=F.cfg,T=F.today;
    p.append(toggle(oto?W.name+'の自動取得':'自動取得',W.toru+'・結果を '+F.site+' から取ります',C.enabled,q=>work(q,'',async()=>{const r=await api.fetchSet({enabled:!C.enabled});take(r.summary);render();toast('自動取得を'+(r.fetch.cfg.enabled?'入れました':'切りました'))})),
      toggle('買う時の知らせ','自信度が★'+SHIRASERU+'つ以上のレースを、締切の前に知らせます。追加アプリ「Termux:API」を入れているときだけ届きます'+both,C.notify,q=>work(q,'',async()=>{const r=await api.fetchSet({notify:!C.notify});take(r.summary);render();toast('通知を'+(!C.notify?'入れました':'切りました'))})));
    // 記録だけ（6.39.0）：100円を超えるまで、お金を使わずに確かめる
    p.append(toggle('記録だけにする（買わない）','100円の戻りが、平均で100円を超えるまでのおすすめです'+(S.hou?.all?.n>=20?'（いま平均'+Math.round(100*S.hou.all.back/S.hou.all.stake)+'円）':'')+'。成績と学習は、同じように進みます'+(!oto?'。切っても、買う知らせは出しません':'')+both,C.kiroku,q=>work(q,'',async()=>{const r=await api.fetchSet({kiroku:!C.kiroku});take(r.summary);render();toast(r.fetch.cfg.kiroku?'記録だけにしました':oto?'買う時を知らせるようにしました':'「記録だけ」を切りました')})));
    // 1年分に増やす（6.65.0、競艇）：途中でやめられる。やめても、集めた分は使う
    if(S.sport==='fune'&&C.enabled&&!F.study){const N=F.nen,going=N&&!N.done;p.append(toggle('過去の成績を1年分に増やす',N?.done&&!N.off?'そろいました（'+num(N.days)+'日分）':going?'集めています（'+Math.floor(100*N.got/Math.max(1,N.of))+'％）。1日300回までの中で、5日ほどかかります':'選手・モーター・場のくせを、もっと正確に読めるようになります。公式が配っているファイルを、1日300回までの中で、5日ほどかけて集めます',!!N&&!N.off,q=>work(q,'',async()=>{const r=await api.fetchSet({nen:!(N&&!N.off)});take(r.summary);render();toast(r.fetch.nen&&!r.fetch.nen.off?'集めます':'止めました。集めた分は、そのまま使います')})))}
    // ほかのサイト（6.48.0）
    if(!oto&&F.hoka){const H=F.hoka;p.append(toggle('ほかのサイトも見る',H.site+'から、対戦表・記者の順位・並びの位置での勝率を取って、予想の材料にします',H.on,q=>work(q,'',async()=>{const r=await api.fetchSet({hoka:!H.on});take(r.summary);render();toast(r.fetch.hoka?.on?'ほかのサイトも見ます':'ほかのサイトは見ません')})))}
    // 最後に確かめる時刻（6.37.0）：締切に近いほど、取りやめなどを見落とさない。買う時間が短くなるので、選ぶのは使う人
    if(C.enabled){const at=[10,5,3],pick=async n=>{try{const r=await api.fetchSet({leadLast:n});take(r.summary);render();toast('締切の'+r.fetch.cfg.leadLast+'分前に確かめます')}catch(e){toast(e.message)}};
      p.append(add(el('div','line jikoku'),el('b',null,'最後に確かめる時刻'),el('small',null,'締切に近いほど、'+({fune:'展示タイム',keiba:'馬体重や取消',chihou:'馬体重や取消'}[S.sport]||'欠車')+'などを見落としません。そのかわり、買う時間は短くなります'+(both||'')+'。'),chips((at.includes(C.leadLast)?at:[C.leadLast,...at]).map(n=>[n,n+'分前']),C.leadLast,pick)));
      p.append(add(el('div','line'),facts([['今日',T.races+'レース。予想 '+T.predicted+'・結果 '+T.results+(F.off?'・中止 '+F.off.n:'')],['次',F.next?hm(F.next.at)+(F.next.race&&!S.pending.some(v=>skipHidden(v,S.sport)&&v.venue+v.round+'R'===F.next.race)?'　'+F.next.race:''):null],['補っている抜け',F.fill?.left?W.nuke+'　残り'+F.fill.left+'レース':null],['今日の通信',num(F.count?.n||0)+'回（上限'+num(C.dailyMax)+'回・間隔'+Math.round(C.gapMs/1000)+'秒以上）'],['ほかのサイト',!oto&&F.hoka?.on?(F.hoka.rest?F.hoka.rest.why:F.hoka.tried?F.hoka.races+'レースぶん取れました'+(F.hoka.why?'。読めなかった所：'+F.hoka.why:''):'これから取りに行きます'):null],['貼り付けとの一致',F.cross?.n?F.cross.same+'／'+F.cross.n+'件':null]]),
        button('今すぐ取りに行く',q=>work(q,'取りに行っています…',async()=>{const r=await api.fetchRun();take(r.summary);render();toast('取りに行きました')}))));
      fold(p,'f-saito','見ているサイト',{lazy:z=>{const ul=el('ul','plain');
        for(const [k,t] of W.sites?W.sites:[[F.site,'出走表・並び・選手コメント・結果'],...(F.hoka?[[F.hoka.site,'対戦表・記者の順位・並びの位置での勝率']]:[]),['天気（オープンメテオ）','天気・風']])ul.append(el('li',null,k+'：'+t));
        z.append(ul,oto?'':el('p','note','自動で見に行かないサイト：チャリロト（外へのデータの提供はしていない、と回答がありました）、ウィンチケット（競輪のレースのページを、機械で読まないように書いてあります）、KEIRIN.JPとオッズパーク（読んでよいかを、まだ確かめられていません）。'))}});
      if(F.events?.length)fold(p,'f-events','取得の記録',{lazy:z=>{const ul=el('ul','plain');for(const e of F.events)ul.append(el('li',null,hm(e.at)+'　'+e.kind+'：'+e.text));z.append(ul)}})}
  }
  // 版
  const v=panel(section(m,'アプリ'));
  v.append(add(el('div','line'),facts([['いまの版','Ver.'+S.version],['動き方',S.server.mode],['学習の計算',S.server.loopRest?'休み中（新しい結果を待っています）':'していることがあります（ふだんは全体の5％、夜中と充電中は20％まで）'],['記録',num(S.counts.races)+'レース・'+num(S.counts.events)+'件']]),
    onServer?button('新しい版を確かめる',q=>work(q,'確かめています…',async()=>{const r=await api.updateCheck();S.update=r.update;if(r.update?.available){render();scrollTo(0,0)}else toast(r.update?.error?'確かめられませんでした：'+r.update.error:'今の版（Ver.'+S.version+'）が最新です')})):null));
  if(onServer&&S.update)v.append(toggle('自動で更新する','作り手が出した新しい版に、自分で切り替えます。ギットハブの中で合流したものかを署名で確かめ、中身を見張り、試してから入れます。新しい接続先などが増えていたら、自動では入れずに知らせます',S.update.auto!==false,q=>work(q,'',async()=>{const r=await api.updateAuto(S.update.auto===false);S.update=r.update;render();toast('自動の更新を'+(r.update.auto?'入れました':'切りました'))})));
  if(S.update?.last)v.append(add(el('div','line'),facts([['前の更新',when(S.update.last.at)+'　Ver.'+S.update.last.from+' → '+S.update.last.to+'（'+S.update.last.how+'）'],['動かなかった版',S.update.bad?'Ver.'+S.update.bad+'（前の版のまま続けました）':null]])));
  // 止められても自動で起動し直すか（6.23.0）
  if(S.server.watch){const w=S.server.watch,ol=el('ol','plain-ol');
    if(w.on)v.append(add(el('div','line'),facts([['止められたとき','15分おきの見回りが、自動で起動し直します']])));
    else fold(v,'v-watch','止められても、自動で起動し直すようにする',{note:'まだ',lazy:z=>{for(const t of ['Termux を入れたのと同じ所（F-Droid など）から、追加アプリ「Termux:API」を入れる','Termux で pkg install termux-api と入力する','つづけて keirin と入力する'])ol.append(el('li',null,t));
      z.append(el('p',null,'夜などに、スマホが電池を守るために Termux を止めることがあります。次の3つをすると、15分おきに見回り、止まっていれば自動で起動し直します（夜中など、スマホが深く眠っている間は、見回りが遅れることがあります）。'),ol,el('p','note','あわせて、スマホの設定で Termux の電池の使い方を「制限なし」にすると、止められにくくなります。'))}})}
  if(S.server.stops?.length)fold(v,'v-stops','止まっていた間',{note:S.server.stops.length+'回',lazy:z=>{const ul=el('ul','plain');for(const e of S.server.stops)ul.append(el('li',null,when(e.from)+'〜'+hm(e.to)+'（約'+e.min+'分・'+e.how+'）'));z.append(ul,el('p','note','「スマホに止められた可能性」が続くときは、スマホの設定で Termux の電池の使い方を「制限なし」にしてください。'))}});
  fold(v,'v-guide','使い方とことば',{lazy:z=>guide(z,null,true,S)});
  // 保存
  const s=section(m,'記録の保存'),p=panel(s);
  if(onServer){
    p.append(add(el('div','line'),facts([['グーグルドライブ',b.driveReady?'つながっています（「'+(b.folder||'')+'」）':'まだつながっていません'],['ドライブへの保存',b.drive?hm(b.drive.at)+'に保存しました':null],['スマホの中の控え',b.local?hm(b.local.at)+'に保存しました':null],['控えから戻せるか',b.modosu?.ok?when(b.modosu.checked)+'に自動で確かめました（'+num(b.modosu.n)+'件、全部戻ります）':b.modosu?.ok===false?(b.modosu.naosu?'壊れていたので、作り直しています':'戻せません（'+b.modosu.why+'）'):'1日に1回、自動で確かめます（まだ）'],['控えの大きさ',b.size?size(b.size.full)+(b.size.diff?'　＋増えた分 '+size(b.size.diff):''):null]]),
      button('今すぐ保存する',q=>work(q,'保存しています…',async()=>{await api.backup();take(await api.summary());render();toast('保存しました')}))));
    if(b.skipped)p.append(el('p','note in',b.skipped));
    // 6.19.0までの控えがゴミ箱に残っている間（30日で自動で消える）だけの案内
    if(!oto&&b.driveReady&&Date.parse(S.now)<Date.parse('2027-01-23T00:00:00+09:00'))p.append(el('p','note in','前の版（6.19.0まで）の控えが、ドライブのゴミ箱に1GB以上残っていて、保存容量を使っています。ドライブのアプリで「ゴミ箱」を開き、「ゴミ箱を空にする」を押すと空きます（30日たつと自動で消えます）。'));
    if(!b.shared)p.append(el('p','msg ng','スマホの「ドキュメント」に控えを作れていません。ターマックスで termux-setup-storage と入力し、出た画面で「許可」を押してください。'));
    if(b.error)p.append(el('p','msg ng',b.error));
    if(oto)p.append(el('p','note in',W.name+'の記録は、ドライブの「'+W.file+'」に、'+W.every+'に1回まで保存します。'+(b.driveReady?'':'ドライブのつなぎ方は、競輪の「設定」にあります。')));
    else fold(p,'d-setup',b.driveReady?'ドライブをつなぎ直す':'ドライブのつなぎ方',{open:!b.driveReady,lazy:z=>{const ol=el('ol','plain-ol');
      for(const t of ['「受け口のコードをコピー」を押します。','保存したいグーグルアカウントで script.new を開き、中身を全部消して貼り、保存します。','「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」・実行「自分」・アクセス「全員」→「デプロイ」→ 承認します。','出たアドレス（…/exec）を下の欄に貼り、「つなぐ」を押します。'])ol.append(el('li',null,t));
      const inp=el('textarea','short');inp.placeholder='https://script.google.com/macros/s/…/exec';inp.rows=2;inp.setAttribute('aria-label','受け口のアドレス');
      z.append(ol,button('受け口のコードをコピー',async()=>{try{await navigator.clipboard.writeText(await (await fetch('drive-uketuke.gs')).text());toast('受け口のコードをコピーしました')}catch{toast('コピーできませんでした')}}),inp,
        button('つなぐ',q=>work(q,'つないでいます…',async()=>{const r=await api.drive(inp.value.trim());take(r.summary);render();toast('つなぎました。「'+r.folder+'」へ保存します')}),'main'))}});
  }else p.append(el('p','note in','この画面だけで動いています。記録はこの端末のブラウザに入っています。下の「書き出す」でファイルに保存してください。'));
  const f=el('input');f.type='file';f.accept='application/json,.json';f.multiple=true;f.hidden=true;
  f.onchange=async()=>{const list=[...f.files];if(!list.length)return;toast('取り込んでいます。このままお待ちください…');
    try{const js=[];for(const x of list)js.push(JSON.parse(await x.text()));f.value='';const r=await api.importJSON(js.length>1?{format:'keirin-v5-set',files:js}:js[0]);take(r.summary);render();toast(r.out.restored!=null?'記録を戻しました'+(r.out.added?.races||r.out.added?.results?'（今の記録から足したレース '+r.out.added.races+'・結果 '+r.out.added.results+'）':''):'取り込み '+r.out.added+'レース（重複 '+r.out.same+'・読めない '+r.out.skipped.length+'）')}catch(e){toast(e.message)}};
  p.append(add(el('div','line'),add(el('div','btns'),button('書き出す',async()=>{try{const u=await api.exportURL(),a=el('a');a.href=u;a.download='keirin-v5_'+(oto?S.sport+'_':'')+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),6e4)}catch(e){toast(e.message)}}),button('取り込む',()=>f.click())),
    el('p','note',oto?'取り込みは、書き出したファイルか、ドライブの「'+W.file+'」から。'+(S.sport==='auto'?'今の記録の続きになっているものだけを受け付けます。':'今ある記録は消えず、足し合わさります。名前に zairyo や nen と付く、学ぶ材料のファイルも、いっしょに選べます。'):'取り込みは、書き出したファイルやVer.4の記録から。今ある記録は消えず、足し合わさります。ドライブの控えから戻すときは、名前に zenbu と付くいちばん新しいものと、sabun と付くものの2つを、いっしょに選びます。'),f));
  // スマホの中の控えから戻す（今とは別の記録の控えがあるときだけ出る）
  if(b.files?.length){const r=panel(section(m,'控えから戻す',{note:'今とは別の記録の控えがあります。戻すと、今の記録と足し合わさります。どちらのレースも消えません。'}));
    for(const k of b.files)r.append(add(el('div','line'),facts([[when(k.at),(k.count!=null?num(k.count)+'件・':'')+size(k.size)+'　'+k.label]]),
      button('この控えから戻す',q=>work(q,'戻しています…',async()=>{const o=await api.restoreLocal(k.where,k.name);take(o.summary);render();const a=o.out.added||{};toast('戻しました（今の記録から足したレース '+(a.races||0)+'・結果 '+(a.results||0)+'）')}))))}
  // 安全
  const dn=S.server?.denied,g=panel(section(m,'安全'));
  g.append(add(el('div','line'),facts([['記録の書き換え',S.integrity.ok?el('span','plus','異常なし（'+num(S.integrity.count)+'件を検査）'):el('span','minus',S.integrity.message)],['不正なアクセス',dn?(dn.count?dn.count+'回断りました'+(dn.last?'（最後 '+hm(dn.last)+'・'+dn.reason+'）':''):'ありません'):null],['画面の鍵',S.server?.paired?'このブラウザだけが持っています':null]]),
    el('p','note','このスマホの中からだけ使えます。操作にも読み取りにも鍵が要り、ほかのアプリやサイトからは開けません。画面が開けなくなったら、ターマックスで keirin と入力すると、鍵つきで開き直します。記録は1件ごとに前の記録の印を含み、書き換えると分かります。')));
}
