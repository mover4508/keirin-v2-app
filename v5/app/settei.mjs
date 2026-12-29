// 設定タブ（6.16.0。前の「保存」）：自動取得の入・切、記録の保存と復元、更新、安全の確かめ。使い方とことばの説明もここに置く。
import {kyogi} from './kyogi.mjs';
import {el,add,yen,hm,num,fold,section,panel,facts,button,toggle,toast} from './parts.mjs';
import {chips} from './charts.mjs';

const when=iso=>new Date(iso).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
const size=b=>b>=1e6?(b/1e6).toFixed(1)+'MB':Math.max(1,Math.round(b/1e3))+'KB';

// 使い方（順番のある3つ）と、ことばの説明
export function guide(box,done,seen=true,S=null){
  const W=kyogi(S),oto=!!S?.sport,pol=S?.learning?.pol||{},ana=Math.round(pol.ownAna||12),oana=Math.round(pol.ownBig||60),ten=Math.max(1,Math.round(pol.ptsCap||3)),lead=S?.fetch?.cfg?.leadLast||5,ol=el('ol','steps'),kijun=pol.areAll&&pol.pickMin>0?Math.round(pol.pickMin):0; // 6.66.0：うまみの基準で買うレースを決める競技（競艇）は、その言葉で説明する
  for(const [t,s] of [['「まだ買わない」の間は、待つ',(W.matsu||'')+(kijun?'100円で100円以上戻る見込みの穴があるレースだけを選んで出します。数は、日によって変わります。締切の前に、':'「荒れ」そうで、穴を狙いやすいレースだけを選んで出します。締切の前に、')+W.kie+'などを確かめて決まるので、その時刻まで待ちます。'],
    ['「いま買えます」と出たら、買う','初めは「記録だけ」なので、買う知らせは出ません。買うときは、設定の「記録だけにする」を切ります。締切の'+lead+'分前に出ます（設定で変えられます）。1点100円で、'+(kijun?'100円以上戻る見込みの':'来やすい')+'穴が多いレースほど点数が増えます'+(ten>1?'（1〜'+ten+'点）':'')+'。このアプリは'+W.ken+'を買わないので、'+W.mise+'自分で買います。投票した額の1％がポイントで戻るサイトを使うと、そのぶん得です。'],
    ['結果を待つ','締切の10分ほどあとに、結果と収支が自動で入ります。']])ol.append(add(el('li'),el('b',null,t),el('span',null,s)));
  const dl=el('dl','words');
  for(const [k,t] of [['3連複','3着までに入る3人を当てる買い方です。順番は関係ありません。'],
    ['1点','買う組1つのことです。1点は100円です。'],
    ['オッズ','当たると何倍になるか。このアプリは、買うレースのオッズを見ません。'+(oto?'':'終わったレースのオッズだけを、採点と、「みんなの選び方」を先読みする練習に使います。')],
    ['荒れ','人気のない選手が来て、払戻が高くなりそうなレースです。このアプリは、'+(kijun?'その中から、うまみの大きい穴があるレースだけを選びます。':'予想で「穴の組が来やすい」と出たレースだけを選びます。')],
    ...(!oto&&S?.learning?.pol?.ownEdge>0?[['みんなが選びすぎる組','当たっても払戻が安くなりやすい組です。出走表から「みんなの選び方」を先読みして、買う組から外します。']]:[]),
    ['穴・大穴','買う組の種類です。穴は、予想で約'+ana+'回に1回より来にくい組。大穴は、その中でもとくに来にくい（約'+oana+'回に1回より少ない）組です。'+(S?.learning?.pol?.ownPay>0?'来ても約'+Math.round(S.learning.pol.ownPay)+'円より安くなりそうな組は、外します。':'')],
    ['見込み','当たり外れの運をならした、100円あたりの戻りです。'+W.hiku+'がふつうで、100円を超えて初めてもうかる計算です。'],
    ...W.kotoba.map(([k,t])=>[k,t+(kijun&&k==='うまみ'?'いまは、うまみが100円あたり'+kijun+'円以上の組だけを買います。過去のレースで、それより上の組は、100円で100円以上戻る見込みだったからです。':'')]),
    ['回収率','使ったお金のうち、戻ってきた割合です。100％を超えると黒字です。']])dl.append(el('dt',null,k),el('dd',null,t));
  box.append(ol,el('h4',null,'ことば'),dl,el('p','note',W.ken+'を買えるのは20歳からです。なくなっても困らない金額で楽しんでください。このアプリは、もうかることを約束しません。'),el('p','note','のめり込みが心配なときの相談先：公営競技ギャンブル依存症カウンセリングセンター 0120-321-153（予約の受付は平日9〜17時。年末年始は休み）'));
  if(!seen)box.append(button('読みました',()=>{done();toast('いつでも、ここと設定から読めます')},'main'));
}

export function settei(m,x){
  const {S,api,take,render,work}=x,W=kyogi(S),oto=!!S.sport,both=S.auto||S.fune?'。どの競技も共通です':'',F=S.fetch,b=S.backup||{},onServer=S.server.mode==='ターマックス';
  if(F){const s=section(m,'自動取得'),p=panel(s),C=F.cfg,T=F.today;
    p.append(toggle(oto?W.name+'の自動取得':'自動取得',W.toru+'・結果を '+F.site+' から取ります',C.enabled,q=>work(q,'',async()=>{const r=await api.fetchSet({enabled:!C.enabled});take(r.summary);render();toast('自動取得を'+(r.fetch.cfg.enabled?'入れました':'切りました'))})),
      toggle('買い目の通知','追加アプリ「Termux:API」を入れているときだけ届きます'+both,C.notify,q=>work(q,'',async()=>{const r=await api.fetchSet({notify:!C.notify});take(r.summary);render();toast('通知を'+(!C.notify?'入れました':'切りました'))})));
    // 記録だけ（6.39.0）：100円を超えるまで、買わずに確かめる
    p.append(toggle('記録だけにする（買わない）','100円あたりの見込みが、100円を超えるまでのおすすめです'+(S.gaiin?.top?'（いま約'+Math.round(S.gaiin.top.now)+'円）':'')+'。成績と学習は、同じように進みます'+both,C.kiroku,q=>work(q,'',async()=>{const r=await api.fetchSet({kiroku:!C.kiroku});take(r.summary);render();toast(r.fetch.cfg.kiroku?'記録だけにしました':'買う時を知らせるようにしました')})));
    // 1年分に増やす（6.65.0、競艇）：途中でやめられる。やめても、集めた分は使う
    if(S.sport==='fune'&&C.enabled&&!F.study){const N=F.nen,going=N&&!N.done;p.append(toggle('過去の成績を1年分に増やす',N?.done&&!N.off?'そろいました（'+num(N.days)+'日分）':going?'集めています（'+Math.floor(100*N.got/Math.max(1,N.of))+'％）。1日300回までの中で、5日ほどかかります':'選手・モーター・場のくせを、もっと正確に読めるようになります。公式が配っているファイルを、1日300回までの中で、5日ほどかけて集めます',!!N&&!N.off,q=>work(q,'',async()=>{const r=await api.fetchSet({nen:!(N&&!N.off)});take(r.summary);render();toast(r.fetch.nen&&!r.fetch.nen.off?'集めます':'止めました。集めた分は、そのまま使います')})))}
    // ほかのサイト（6.48.0）
    if(!oto&&F.hoka){const H=F.hoka;p.append(toggle('ほかのサイトも見る',H.site+'から、対戦表・記者の順位・並びの位置での勝率を取って、予想の材料にします',H.on,q=>work(q,'',async()=>{const r=await api.fetchSet({hoka:!H.on});take(r.summary);render();toast(r.fetch.hoka?.on?'ほかのサイトも見ます':'ほかのサイトは見ません')})))}
    // 買い目を決める時刻（6.37.0）：締切に近いほど払戻を読みやすい。買う時間が短くなるので、選ぶのは使う人
    if(C.enabled){const at=[10,5,3],pick=async n=>{try{const r=await api.fetchSet({leadLast:n});take(r.summary);render();toast('締切の'+r.fetch.cfg.leadLast+'分前に決めます')}catch(e){toast(e.message)}};
      p.append(add(el('div','line jikoku'),el('b',null,'買い目を決める時刻'),el('small',null,'締切に近いほど、'+({fune:'展示タイム',keiba:'馬体重や取消',chihou:'馬体重や取消'}[S.sport]||'欠車')+'などを見落としません。そのかわり、買う時間は短くなります'+(both||'')+'。'),chips((at.includes(C.leadLast)?at:[C.leadLast,...at]).map(n=>[n,n+'分前']),C.leadLast,pick)));
      p.append(add(el('div','line'),facts([['今日',T.races+'レースのうち、予想 '+T.predicted+'・結果 '+T.results+(F.off?'・中止 '+F.off.n:'')],['次',F.next?hm(F.next.at)+(F.next.race?'　'+F.next.race:''):null],['補っている抜け',F.fill?.left?W.nuke+'　残り'+F.fill.left+'レース':null],['今日の通信',num(F.count?.n||0)+'回（上限'+num(C.dailyMax)+'回・間隔'+Math.round(C.gapMs/1000)+'秒以上）'],['ほかのサイト',!oto&&F.hoka?.on?(F.hoka.rest?F.hoka.rest.why:F.hoka.tried?F.hoka.races+'レースぶん取れました'+(F.hoka.why?'。読めなかった所：'+F.hoka.why:''):'これから取りに行きます'):null],['貼り付けとの一致',F.cross?.n?F.cross.same+'／'+F.cross.n+'件':null]]),
        button('今すぐ取りに行く',q=>work(q,'取りに行っています…',async()=>{const r=await api.fetchRun();take(r.summary);render();toast('取りに行きました')}))));
      fold(p,'f-saito','見ているサイト',{lazy:z=>{const ul=el('ul','plain');
        for(const [k,t] of W.sites?W.sites:[[F.site,'出走表・並び・選手コメント・結果'],...(F.hoka?[[F.hoka.site,'対戦表・記者の順位・並びの位置での勝率']]:[]),['天気（オープンメテオ）','天気・風']])ul.append(el('li',null,k+'：'+t));
        z.append(ul,oto?'':el('p','note','自動で見に行かないサイト：チャリロト（外へのデータの提供はしていない、と回答がありました）、ウィンチケット（競輪のレースのページを、機械で読まないように書いてあります）、KEIRIN.JPとオッズパーク（読んでよいかを、まだ確かめられていません）。'))}});
      if(F.events?.length)fold(p,'f-events','取得の記録',{lazy:z=>{const ul=el('ul','plain');for(const e of F.events)ul.append(el('li',null,hm(e.at)+'　'+e.kind+'：'+e.text));z.append(ul)}})}
  }
  // 版
  const v=panel(section(m,'アプリ'));
  v.append(add(el('div','line'),facts([['いまの版','Ver.'+S.version],['動き方',S.server.mode],['学習の計算',S.server.loopRest?'休み中（新しい結果を待っています）':'していることがあります（昼は全体の5％、夜中は20％まで）'],['記録',num(S.counts.races)+'レース・'+num(S.counts.events)+'件']]),
    onServer?button('新しい版を確かめる',q=>work(q,'確かめています…',async()=>{const r=await api.updateCheck();S.update=r.update;if(r.update?.available){render();scrollTo(0,0)}else toast(r.update?.error?'確かめられませんでした：'+r.update.error:'今の版（Ver.'+S.version+'）が最新です')})):null));
  if(onServer&&S.update)v.append(toggle('自動で更新する','作り手が出した新しい版に、自分で切り替えます。先に中身を見張り、試してから入れます。新しい接続先などが増えていたら、自動では入れずに知らせます',S.update.auto!==false,q=>work(q,'',async()=>{const r=await api.updateAuto(S.update.auto===false);S.update=r.update;render();toast('自動の更新を'+(r.update.auto?'入れました':'切りました'))})));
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
    p.append(add(el('div','line'),facts([['グーグルドライブ',b.driveReady?'つながっています（「'+(b.folder||'')+'」）':'まだつながっていません'],['ドライブへの保存',b.drive?hm(b.drive.at)+'に保存しました':null],['スマホの中の控え',b.local?hm(b.local.at)+'に保存しました':null],['控えの大きさ',b.size?size(b.size.full)+(b.size.diff?'　＋増えた分 '+size(b.size.diff):''):null]]),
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
