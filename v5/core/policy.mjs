import {naoX} from './naoshi.mjs';
import {RIN} from './houshiki.mjs';
import {voteClass} from './extras.mjs';
import {calProbs} from './money.mjs';
import {Ranked,Hist,sorted,quant,lower,upper} from './ranked.mjs';
// 予想の決め方の順番：①区分（堅め・標準・荒れ）→②自信度→③自信度に合わせた点数と買い目。
// 固定は「1点100円」と「見送りなし（1レース1点以上）」（利用者の決まり。見送りなしは2026-12-18）。指針Ver.6の「1レース3点まで（1点・2点も可）」は点数の変数の初めの値で、
// 上限・★ごとの下限と上限は学習のループが結果で直す（上限に天井なし、下限は1点＝見送りなし）。
// 決め方の切り替え（6.44.0）：いつも、予想だけで決める（利用者の決まり）。保存した記録の値では変わらない。false は、前の決め方（買うところだけオッズを使う）の試験のためだけ
//  hou（7.0.0）：レースごとに方式（単勝〜3連単）と区分を判別して選ぶ（利用者の指示、12/30「3連複専用、穴専用ではなく、レースごとに的中しやすい方式、区分で予想する」「その分、見送りは無くなります」）。
//   false は、前の決め方（3連複の穴だけを買う）の試験のためだけ
export const MODE={noOdds:true,hou:true};
export const freeOf=pol=>MODE.noOdds&&pol?.noOdds!==false;
export const houMode=pol=>MODE.hou&&freeOf(pol);
export const PTS_MIN=1;
export const OWN_ANA_MIN=10; // 穴専用（利用者の決まり）：予想で10回に1回より来やすい組は、穴とみなさない
const toPts=(x,d)=>Math.max(0,Math.round(Number.isFinite(+x)?+x:d));
// 数値は人が決めない。区分の境目は過去の全レースの割合（3等分）から、帯と買う基準は理論の値から始め、学習のループが結果で直す。
export const policyDefaults=Object.freeze({
  // オッズを使わない（6.44.0。利用者の決まり、2026-12-28「競輪でも、オートレースでも、買うレースと組を選ぶところ、でも、オッズを使わない形にして下さい」）。学習のループは動かさない
  noOdds:true,
  // 予想だけで決めるときの変数（学習のループが直す）
  ownAna:12,       // 穴とみなす境目：予想で、約何回に1回より来にくい組か（12＝払戻の目安が約9倍）。穴専用なので10回に1回より来やすい組へは広げない
  ownBig:60,       // 大穴とみなす境目：約何回に1回より来にくい組か（払戻の目安が約45倍）
  ownAdd:.045,     // 2点目からの条件：来る見込みがこの割合以上の穴だけを足す（6.50.0で5.5％→4.5％。当たりを増やすため）
  ownEdge:.8,      // うまみの下の限り（来る見込み÷みんなの選び方の先読み。minna.mjs、6.50.0）。これより小さい＝みんなが選びすぎる組は、買う組から外す。0＝外さない
  // 穴の組の並べ方（6.61.0）：来る見込み×払戻の見込み（円）の ownUma 乗 の大きい順。0＝来やすい順だけ、1＝100円あたりの見込みの順。払戻の見込みは、終わったレースの払戻から学んだもの（harai.mjs）で、これから走るレースのオッズは使わない
  //  根拠：競艇の本物の5,446レースで、「来る見込み×払戻の見込み」が大きい穴ほど、本当の戻りも大きかった（傾き0.73±0.20）。競輪（632レース）は-0.38±0.33、オート（60レース）は0.27±0.77で、はっきりしないので0のまま
  ownUma:0,
  // 2点目からの条件（6.63.0）：うまみ（来る見込み×払戻の見込み。100円あたり何円か）が、この額以上の組だけを足す。0＝条件なし。1点目はいつも買う（見送りなし）
  //  根拠：競艇の本物の5,625レースで、うまみの大きい穴ほど、本当の戻りも大きい（うまみが1円高いと、戻りは約1.2円高い。差÷ばらつき4.8）。うまみの小さい2点目・3点目は、戻りが悪い
  addBack:0,
  // 買うレースの選び方（6.63.0。その日の全部のレースから先に選ぶ競技＝競艇・中央競馬だけ）：false＝競技ごとの元の選び方（荒れそうな順など）、true＝買うことになる組の、うまみの平均が大きい順
  pickUma:false,
  // 締切前の見きわめ（6.64.0。競艇・中央競馬だけ）：朝に決めるのは、選んだ順に pickSure レースまで。ほかの候補は、締切前の情報（展示タイムなど）まで見てから、
  //  いちばんうまみの大きい組が pickMin 円以上あるレースだけを買う。0＝見きわめをせず、選んだレースは全部買う（6.63.0まで）
  pickMin:0,
  pickSure:12,
  ownPay:0,        // 6.50.0で700→0（当たりを増やすため。みんなが選びすぎる組は ownEdge で外す）。 買う組から外す、払戻の見込みの下の限り（円。過去の結果の払戻から学ぶ。harai.mjs、6.47.0）。0＝外さない
  bands:[1/3,2/3], // 人気順に並べた全組の確率の合計を3等分（全数と割合）
  tau:1,           // 予想の確率が市場の確率の何倍以上なら買うか（1＝理論と同じ）
  bandBasis:'市場', // 3等分に使う確率：「市場」（オッズ）か「予想」（実際の結果で補正された確率）。並び順はどちらも人気順
  // 取りガミ防止：締切までにオッズが下がる幅の、下から何割の所まで見込むか。6.8.3で5%→25%（条件付き採用・後検証）。
  // 5%では下がりを0.3〜0.5倍と厳しく見込み、来やすい組を落として2点に減っていた（12/19の荒れのレースはすべて2点）。
  // 記録（荒れの区分94R、各レースより前の結果だけ）：的中25→32（前半17→19・後半8→13）、回収率75.4％→77.8％、平均2.39→2.96点、取りガミ0→1
  gamiQ:.25,
  ptsMin:[1,1,1,1,1], // ③自信度（★1〜★5）ごとの点数の下限と上限。初めは指針どおり1〜3点で、学習のループが結果で直す
  ptsMax:[3,3,3,3,3],
  // 帯の中の並べ方：「割安」「予想」「市場」「補正」（補正した確率）「期待値」。学習のループが新しい結果で比べる。
  // 6.17.0で「予想」→「割安」：3連単のオッズ（票数が3連複の10倍以上）から見た来やすさに比べて、3連複のオッズが高い組から買う（来やすさ×オッズ＝100円あたりの見込みの高い順）。3連単が無いレースでは「予想」と同じ。
  //  根拠：同じ3人の組なのに、2つの賭式の確率は組ごとに15〜24%ずれる（実物の4レース）。穴の組の見込みの回収率は平均67%で、割安な2点に絞ると約91%。買う帯（区分通り）は変えない
  // 6.24.0で「割安」→「予想」（買うための確率の高い順＝来やすい順）。利用者の指示（2026-12-23「買ったレースを的中するようにしなさい」「買い目の決め方など、今までのデータを活かして」）
  rankBasis:'予想',
  // 割安さを見る割合（6.35.0）：「予想」の順に、払戻の見込みを混ぜる。並べる点数＝来やすさ×払戻の見込みの valueMix 乗。0＝来やすさだけ（6.24.0〜6.34.1）、1＝100円あたりの見込みだけ（割安と同じ）
  //  根拠（12/27までの記録、締切後のオッズから出す見込み。運を除いた値）：荒れのレース44で 0：78.8円・当たり13.2％ → .7（点数の条件4.5％と合わせて）：80.9円（+2.1±.8）・当たり13.2％。
  //  荒れ以外にも当てはめた159レースで 77.0円・10.6％ → 78.1円（+1.2±.5）・10.9％。割合を上げるほど回収率は上がるが、.8からは当たりが減るので .7 から始める。学習のループが直す
  valueMix:.7,
  // 穴とみなす境目（6.24.0）：荒れのレースで買う組の下の限り。過去の払戻（同じ車立て）を並べて、下から何割の所か。払戻の見込みがこの額以上の組だけを買う。
  //  前は区分の境目（typeQ の 2/3。いま約14倍）と同じだった。穴の組としては高すぎて、当たりが少なかった。0.55＝いま約10倍。
  //  区分（どのレースを荒れと見るか）と、荒れたかどうかの判定は、今までどおり typeQ で決める。学習のループが新しい結果で直す
  anaQ:.55,
  // 大穴とみなす境目（6.25.0）：過去の払戻の、下から何割の所か。.9＝上位10％（いま約45倍）
  bigQ:.9,
  // 大穴の1点（6.25.0。利用者の指示「穴、大穴専用って伝えてますよね？」）：いちばん来やすい大穴の、100円あたりの見込みがこの倍率以上なら、必ず1点入れる。
  //  6.24.0で来やすい順にしたら、大穴がほとんど選ばれなくなっていた。0＝分けない（6.24.0まで）。穴・大穴専用は利用者の運用なので、学習のループは動かさない
  bigMin:.6,
  // 2点目からの条件（6.25.0。利用者の指示「いつも2点予想はおかしい」）：来る見込みがこの割合以上の穴だけを足す。来やすい穴が多いレースは3点、少ないレースは1点になる。0＝いつも上限まで
  //  6.35.0で5％→4.5％：割安さを混ぜると来る見込みが少し下がるので、当たりが減らないように少しゆるめた
  addMin:.045,
  evMin:0,         // 2点目からの条件（6.18.0）：100円あたりの見込み（買うための確率×オッズ×締切までの下がり）がこの倍率以上の組だけを足す。0＝条件なし。1点目はいつも買う（見送りなし）。学習のループが動かす
  valueMax:10,     // 割安の順で選ぶときの、オッズの上の限り（帯の下の境目の何倍まで）。高すぎるオッズの組は、来やすさの見積もりが粗く、割安に見えやすいため
  // ①区分の決め方：「1番人気の配当」（いちばん低いオッズ×100円）・「混戦度」（市場の確率の散らばり）・「荒れ具合」（結果の荒れ具合の見込み）。学習のループが、区分と結果の一致で比べる。
  // 6.7.0で既定を「1番人気の配当」に（利用者の指示：区分・配当・オッズの関係をシンプルな形で）。同じ車立ての過去レースの1番人気の配当を3等分して区分を決める。
  // 記録（確定206R、その時点より前の記録だけで判定）：実際の払戻との順位相関 混戦度0.400→0.426、区分と結果の一致 47.1%→47.6%（重み付きκ 0.248→0.270）。差は偶然の範囲で、劣らず簡単
  // 6.10.0で既定を「荒れの見込み」に（利用者の指示「確実性を完璧に」。荒れ寄りになる確率そのもので区分する。条件付き採用・後検証）。
  // 記録の再現（荒れの区分で買ったレース）：的中33→38（的中率33%→41%）・回収率75%→88%・本当に荒れた割合39%→40%
  // 6.36.0で既定を「穴の狙いやすさ」に：荒れそうかだけでなく、そのレースで買う穴の組の見込みまで見て、買うレースを選ぶ（利用者の指示「回収率を最重視」「買ったレースを的中するように」）。
  //  点数＝買う組の見込み（100円あたり）×来る見込みの aimPow 乗。それまでのレースと並べて、上から typeQ の割合を選ぶ。荒れの見込みが下から aimGate に入るレースは、荒れそうにないので選ばない
  //  3連単のオッズが無いレースでは、買う組の見込みを正しく出せないので「荒れの見込み」で決める
  typeBasis:'穴の狙いやすさ',
  aimPow:.1,
  aimNao:true,     // 6.40.0：見込みの甘さを直してから、レースを選ぶ（naoshi.mjs）
  aimFav:0,        // 6.38.0：1番人気の組に票が集まっているレースを、どれだけ避けるか（0＝見ない）
  aimVote:0,       // 6.38.0：票が多く入っているレースを、どれだけ選びやすくするか（0＝見ない）。どちらもループが動かす
  aimGate:.2,
  // 6.23.0 荒れの見込みに、オッズが締切までに動く幅を入れる。前は、境目（払戻の3等分）のすぐ上の組もすぐ下の組も「必ずその荒れ具合になる」と言い切っていて、
  //  人気の組のオッズが境目をほんの少し上回っただけで「堅い結果になる見込み0％」になっていた（12/22 小松島8R：0％と言って、堅い結果）。
  //  幅は、それまでの来た組の「確定の払戻÷見込んだ払戻」から、票数の区分ごとに学ぶ（票が少ないほど大きく動く。1万票以上で約±26％、300票未満で約±65％）。
  //  根拠（12/23までの464R、各レースより前の記録だけ）：結果の荒れ具合の外れ 1.198→0.983（前半でも後半でも小さい。偶然でこうなる確率 0.3％未満）、荒れを見分ける力 0.621→0.633
  //  typeSpread：幅の初めの値（対数。0＝動かないとみなす、前の出し方）　typeSpreadN：初めの値の強さ（何レース分か）　typeTan：3連単のオッズがあれば、来やすさと締切のオッズの見込み（closing.mjs）で出す
  typeSpread:.3,typeSpreadN:10,typeTan:true,
  // ── 5.10.0：固定は「1点100円」だけ。ほかは変数（初めの値は今までの値、学習のループが結果で直す）
  // 6.13.0で3→2（利用者の指示「的中率よりも回収率を最重視」。荒れの区分107Rの再現で、中穴の帯から来やすい順に 3点 回収率99% → 2点 109%。条件付き採用・後検証）
  // 6.24.0で2→3（利用者の指示：当たりを増やす。穴の組なら3点買っても、当たれば必ず投資を上回る）
  ptsCap:3,              // 1レースで買う点数の上限（候補として見る上位の組の数も同じ）
  // 区分ごとに買う帯（6.5.0で変数にした）。学習のループが結果で確かめて直す（利用者の了承：2026-12-17「おすすめでおまかせ」）。見送りは選べない（利用者の決まり：2026-12-18「見送り無しで」）。
  // 6.6.0で既定を「区分より1段人気寄りの帯」（堅め→堅め・標準→堅め・荒れ→標準）に変えた（条件付き採用）。根拠（12/18の記録239R、各レースはその時点より前の記録だけで再現）：
  //  ・勝った組の帯：堅め110・標準80・荒れ49（理論は各79.7。堅めが多く荒れが少ない、片側検定 p<0.1%）＝人気薄の過大評価
  //  ・回収率 今までの既定62.2% → 新しい既定88.9%（前半119R 88.2%・後半120R 89.5%。実際に予想した160Rでは59.2%→96.1%）。的中55→83
  //  ・見送りなしのほかの組み合わせ（標準・荒れとも堅め）は89.4%（前半94.0%・後半84.4%）で差はわずか。前半と後半の差が小さく、的中の多い方を選んだ
  //  ・後検証（変えた後の新しい結果で前の既定と比べる）に登録する
  // 6.15.0 利用者の指示（2026-12-22「買う帯を、区分通りに」）：区分と同じ帯の配当の組から買う（荒れ→荒れ＝穴の配当の組だけ）。利用者が決めた運用なので、学習のループは動かさない（withPolicyDefaults でそろえる）。
  //  そのため、帯を問わない「来やすい順」も使わない（帯で来やすい順にそろえる）
  buyBand:{堅め:'堅め',標準:'標準',荒れ:'荒れ'},
  // 購入する区分（利用者の運用、2026-12-19「荒れ専門運用」）：この区分のレースだけ購入候補を出す。ほかの区分も予想・並行記録・学習はする。
  // 利用者が決める運用なので、学習のループは動かさない。見送りなしは、購入する区分のレースに当てはまる
  buyTypes:['荒れ'],
  // 買い目の選び方：'帯で来やすい順'＝買う帯の配当の組から、帯の中の並べ方の順に点数の上限まで。'帯'＝買う帯の中から、市場より有利な組を自信度に合わせた点数。
  //  6.8.2〜6.14.0にあった '来やすい順'（帯を問わず、確率の高い順）は、利用者の運用「区分通り」で選ばれなくなったので、6.21.0 で消した
  //  記録（荒れの区分94R、各レースより前の結果だけ）：帯（今）的中28・回収率77.2％ → 来やすい順に3点 的中32・76.7％（前半・後半とも16）。学習のループが結果で直す
  // 6.13.0 '帯で来やすい順'＝区分ごとに買う帯（buyBand。荒れの区分は「標準」＝中穴の配当）の組の中から、帯の中の並べ方（初めは予想の確率）の順に点数の上限まで。
  //  利用者の指示（2026-12-21）「予想されているオッズや配当は、穴や大穴、荒れではない」「的中率よりも回収率を最重視」→ 回収率で選ぶ（利用者の選択）。
  //  記録の再現（荒れの区分107R、各レースより前の結果だけ。1点100円）：来やすい順3点 的中48・回収率94% ／ 穴（荒れの配当）だけ3点 的中7・48% ／
  //  中穴（標準の配当）3点 的中36・99% ／ 中穴2点 的中28・109%（前半114%・後半103%）。50通りの中で最も良かった値なので、後検証で確かめる。学習のループは回収率で帯・点数・選び方を直す
  pickMode:'帯で来やすい順',
  // ①区分の割合（6.7.0で共通にした）：堅め｜標準、標準｜荒れの境目を、並べたときの割合で決める。
  // 区分（1番人気の配当などを並べる）・結果（払戻を並べる）・買う帯（払戻の見込み）は同じ割合で分ける（利用者の指示：区分の割合・オッズ・配当の関係をしっかり組み込む）。
  // 例：[1/3,2/3]なら、区分も結果も3分の1ずつ。学習のループはこの1つの割合を動かす
  typeQ:[1/3,2/3],
  // 6.14.0 区分の境目を決める履歴の長さ（直近のR数。0＝全部）。12/20〜21の自動取得では堅めが約半分・荒れが約2割と偏ったが、
  //  再現（411R・各レースより前の結果だけ）で 全部 回収率104% ／ 直近60R 90% ／ 100R 96% ／ 150R 98% ／ 200R 100%。全部のまま。学習のループが回収率で確かめる
  typeWin:100, // 6.50.0で「全部」→直近100レース。予想は、学ぶほどはっきりしていき、荒れの見込みの数字が全体に小さくなる。昔のレースとも比べていたため、上位3分の1のはずが14％しか荒れにならず、買える機会を逃していた
  payQ:[1/3,2/3],        // 結果（払戻）の境目の割合。区分の割合（typeQ）といつも同じ（withPolicyDefaults でそろえる）
  starQ:[.2,.4,.6,.8],   // ②自信度★の境目：これまでの★の元の値（期待値など）を並べた時の割合
  starInit:[.9,1,1.15,1.3], // 記録が少ない間の★の境目（★の元が有利さ＝予想÷市場のとき。ほかの元では★3）
  // ②自信度★の元：「期待値」（補正した確率×オッズ×締切までの下がり、買い目の平均）・「有利さ」（予想÷市場）・「当たる確率」（補正した確率の合計）。
  // 5.13.0で「有利さ」→「期待値」：有利さの★は結果と関係が見られなかった（189R、それまでの記録だけで★にして、的中との順位相関0.08・回収との相関0.09）。
  // 期待値は理論の値（市場の確率を、それまでの結果で補正）から出す回収の見込みで、★と回収の相関0.24（z=3.3）。学習のループがほかの元に替える案も試し続ける
  // 6.26.0で「期待値」→「当たる確率」：買い方を当たり重視に変えたあと、★と当たりが合わなくなっていた（166R：★1〜5の当たり 11・19・19・7・14％）。
  //  当たる確率で並べると、低い方から 4％・15％・25％ と、きれいに分かれる。比べる相手も、買う区分（荒れ）のレースだけにした
  starBasis:'当たる確率',
  // 買うための確率（5.17.0）：「組み合わせ」＝予想（市場なし）と市場を、来た組の記録から統計的に組み合わせた確率。「予想」＝市場なしの予想そのまま。
  // 初めの値は組み合わせ：207Rで、それより前の結果だけで組み合わせると、市場そのものより来た組に高い確率を付けた（外れ具合 2.62 対 2.66、z=1.84）。学習のループが「予想」に替える案も試す
  buyProb:'組み合わせ',
  // 方式と区分の選び方（7.0.0、hou.mjs の erabu）。競艇の本物の6,083レースを、見送りなしで買った試算から決めた初めの値。学習のループが直す
  //  houA：当たりやすさの重み（大きいほど、戻りより当たりを優先）　houGoal：「増えた」とみなす戻り（使った分の何倍か。区分ごとに 堅め・標準・荒れ）　houOff：使わない方式
  houA:1,houGoal:[1.2,1.2,1.2],houOff:[],
  //  競輪（3連単だけ。7.3.0）
  //     7.5.0で5.5％→5.4％：見込みが正確になって、線に届く組が少し減ったので、点数が前の版と同じくらいになる値に合わせた
  //     7.10.0で5.4％→5.3％：同じわけで、点数（1点・2点・3点の割合）が前の版と同じくらいになる値に合わせ直した
  //   honYen：穴とみなす線。当たったときの戻りの見込みが、この額より安い組は、本命とみなして買わない
  //   houMin：1点ごとに求める、当たる見込みの増え方の下限（ほかの組と重なる分は引く）。届く組だけを1〜3点で選ぶ
  //   miMin：選んだ組の、どれか1つでも当たる見込みが、これに届かないレースは見送る（7.4.0。3点のときの線）
  //   miTen：点数が少ないレースの線の下げ方（7.8.0。線＝miMin×(点数÷3)のmiTen乗。0なら、何点でも同じ線）
  //     7.8.0で7％→16％・下げ方0.5：線を13〜18％のどこに置いても、ほぼ同じ結果だったので、まん中あたりで、2点のレースも残る所にした（わけは hou.mjs の SKIP_UNI）
  //   modoB：組を選ぶときの、戻りの見込みの重み（大きいほど、方式ごとの戻りの良さを重く見る。7.4.0）
  //   wakuMin：中穴の枠に求める、当たる見込みの下限（大穴は、額の割合だけ下げる）。届く組があれば、3点のレースの、いちばん後の1点をその組にする
  //     7.5.0で2.2％→2.7％：額の見込みを「みんなの選び方」から出すように変えると、2.2％のままでは中穴・大穴が全体の約2割に増え、当たりが減った。前と同じくらいの割合（100点に3点ほど）になる値に合わせた
  //     7.9.0で2.7％→3％：みんなの集まり方をレースごとに読むようにすると、中穴・大穴がまた増えたので、同じ割合に合わせ直した
  //   obi：中穴・大穴とみなす線（円。7.5.0で変数にした）
  //   jikuN：軸（どの組にも入れる選手）の候補。3着までに入る見込みが高い順に、この人数まで（1＝いちばん頼れる人に決める。7.4.0）
  //   houRin：どの方式のための値か。前の方式（3連複）のころに決まった線と下限を、3連単に使わないための印
  //   初めの値は、本物の記録（約1,040レース）を、そのレースより前の結果だけで予想し直して決めた。線1,200〜2,200円・下限0〜3％のほとんどで、ほぼ同じ戻り（運の幅の中）だったので、まん中あたりで、点数が1〜3点に散らばる所にした
  //  7.11.0（利用者の指示「点数も制限なし」）：競輪は、点数の上限（ptsCap）を使わない。何点にするかは、「当たって、使った額の masu 倍より多く戻る見込み」がいちばん高くなる所で決まる（kumiai.mjs の erande）
  //   masu：「増えた」とみなす倍率。本物の記録 約1,090レースで、1〜1.5倍のどれでも、増えて終わったレースは約33％で同じだった。1.5倍は、その中で、使う額と取りガミがいちばん少ない（当たりのうち取りガミは、1倍で3割・1.5倍で1割）
  //   houMin を5.3％→2％（来やすい組から、増える見込みが伸びる間だけ足すので、下限は低くてよい）。miMin を16％→23.5％（見送りの割合を、前と同じ約3分の1にするため。3点なら24％・5点なら30％・7点なら36％）
  //   modoB を3→0（自分の見込みの高い順に、そのまま選ぶ）。市場と比べた「うまみ」で重みを付けるほど、本当の戻りは下がる向きだった（重み0で88円・1で86円・3で85円。比の2乗で重くすると74円）。利用者の指示「市場に近づけるようなことはしないこと」
  //   wakuMin を3％→3.1％（中穴か大穴の入るレースを、前と同じ10レースに1つほどにするため）
  //   tenNashi：点数の上限をなくした後に決まった値か。前の値（上限3点のときの下限と線）を、使い続けないための印
  houMin:.02,honYen:1000,miMin:.235,miTen:.5,tenNashi:true,masu:1.5,wakuMin:.031,obi:[3000,10000],modoB:0,jikuN:1,houRin:RIN,
  minN:{hist:9,pay:15,drift:10,star:10}, // 記録の割合を使い始める件数（区分・払戻の境目・オッズの下がり・★）
  bandBy:'払戻'      // 買う帯の決め方：「払戻」（払戻の見込み＝オッズ×締切までの下がりが、結果の荒れ具合の3等分のどこに入るか）か「確率」（人気順に確率を3等分）。
                    // 5.7.0で「払戻」に：区分の当たり外れと同じ物差しにそろえる。過去156R（その時点より前の記録だけで計算）で的中20→32・損失−15,280→−7,700円。学習のループが「確率」に戻す案も試し続ける
});
// 締切までのオッズの動き：的中組の「確定の払戻÷予想時のオッズ」を票数の区分ごとにためる（予想時点より前の結果だけ）。
export function driftFactor(pools,votes,q,min=10){
  const own=pools.get(voteClass(votes)),all=pools.get('all');
  const a=own&&own.length>=min?own:all&&all.length>=min?all:null;
  if(!a)return 1;
  return Math.min(1,quant(a,q));
}
export function addDrift(pools,votes,samples){for(const v of samples)for(const k of [voteClass(votes),'all']){if(!pools.has(k))pools.set(k,new Ranked());pools.get(k).push(v)}}
// 見送りなし（利用者の決まり、6.6.0）：前の版の値に「見送り」や下限0があっても、区分と同じ帯・下限1点に読み替える
export const withPolicyDefaults=p=>{const x={...structuredClone(policyDefaults),...structuredClone(p||{})};
  x.noOdds=MODE.noOdds;x.houA=x.houA>0?+x.houA:policyDefaults.houA;x.houGoal=[0,1,2].map(i=>x.houGoal?.[i]>0?+x.houGoal[i]:policyDefaults.houGoal[i]);x.houMin=x.houMin>0&&x.houMin<.5?+x.houMin:policyDefaults.houMin;delete x.honMax;x.miMin=x.miMin>=.01&&x.miMin<=.5?+x.miMin:policyDefaults.miMin;x.miTen=x.miTen>=0&&x.miTen<=1?+x.miTen:policyDefaults.miTen;x.modoB=x.modoB>=0&&x.modoB<=20?+x.modoB:policyDefaults.modoB;x.jikuN=x.jikuN>=1&&x.jikuN<=9?Math.round(x.jikuN):policyDefaults.jikuN;x.wakuMin=x.wakuMin>=.001&&x.wakuMin<=.2?+x.wakuMin:policyDefaults.wakuMin;x.honYen=x.honYen>=500&&x.honYen<2500?Math.round(x.honYen):policyDefaults.honYen;x.obi=(o=>Array.isArray(o)&&o.length===2&&o.every(Number.isFinite)&&o[0]>=2500&&o[0]<o[1]&&o[1]<=100000?o.map(Math.round):[...policyDefaults.obi])(x.obi);x.houRin=RIN;x.tenNashi=true;x.masu=x.masu>=1&&x.masu<=5?+x.masu:policyDefaults.masu;x.houOff=(Array.isArray(x.houOff)?x.houOff:[]).filter(h=>/^[TFQWERS]$/.test(h));x.ownAna=Math.max(OWN_ANA_MIN,+x.ownAna||policyDefaults.ownAna);
  // 6.15.0 買う帯は区分通り（利用者の運用）：前の版の採用や検証中の案の値も、この形にそろえる。帯を問わない「来やすい順」は「帯で来やすい順」に
  x.buyBand={堅め:'堅め',標準:'標準',荒れ:'荒れ'};if(x.pickMode==='来やすい順')x.pickMode='帯で来やすい順';delete x.gamiPick; // 帯を問わない選び方と、その取りガミ防止のしかたは 6.21.0 で消した
  if(Array.isArray(x.ptsMin))x.ptsMin=x.ptsMin.map(v=>Math.max(PTS_MIN,Number.isFinite(+v)?Math.round(+v):1));
  // 購入する区分（6.8.0）：区分でない値は外す。空なら荒れ（利用者の運用）
  x.buyTypes=Array.isArray(x.buyTypes)?x.buyTypes.filter(t=>['堅め','標準','荒れ'].includes(t)):['荒れ'];if(!x.buyTypes.length)x.buyTypes=['荒れ'];
  // 区分の割合は共通（6.7.0）：結果（払戻）と買う帯の境目も、区分と同じ割合で分ける
  if(Array.isArray(x.typeQ))x.payQ=[...x.typeQ];
  return x};
// 帯を決める累積の確率。人気順（オッズの順）に並べ、市場または予想の確率を足していく。
export function cumFor(ctx,q,pol){
  if((pol?.bandBasis||'市場')!=='予想')return ctx.cum;
  const order=[...ctx.pm.keys()].sort((a,b)=>ctx.pm[b]-ctx.pm[a]),cum=new Float64Array(ctx.pm.length);
  let acc=0;for(const i of order){cum[i]=acc;acc+=q[i]}
  return cum;
}
export const TYPES=['堅め','標準','荒れ'];
// 購入する区分でなければ、購入候補を出さない（予想・自信度の元・並行記録は残す）。自信度の順位は全レースで数えたまま
export function inScope(type,pol){return !pol?.buyTypes||pol.buyTypes.includes(type)}
export function applyScope(dec,type,pol){return inScope(type,pol)?dec:{...dec,tickets:[],P:0,edge:0,expected:0,stake:0,skip:true,outOfScope:true}}

// ①区分：オッズの散らばり（混戦度：0＝1組に集中、1＝全組均等）を、同じ車立ての過去レースの3等分で分ける。
// ── 区分のもう一つの決め方：「結果の荒れ具合の見込み」
// 結果の荒れ具合＝3連複の払戻を、それまでの記録で3等分した位置（堅め寄り・標準寄り・荒れ寄り）。
// 見込み＝各組の確率×その組の払戻の位置。確率は市場の確率を γ 乗して補正（人気薄の過大評価。γ はそれまでの勝った組で最も当てはまる値）、
// 払戻は予想時のオッズ×締切までの下がり方（それまでの結果の中央）。どの値も、その時点より前の記録だけで決める。
export const gammaGrid=g=>{const lo=g?.lo??.8,hi=g?.hi??2,st=g?.step??.05,n=Math.max(1,Math.round((hi-lo)/st)+1);return Array.from({length:n},(_,i)=>+(lo+st*i).toFixed(4))};
export const GAMMAS=gammaGrid();
export const KUBUN_RESULT=['堅め寄り','標準寄り','荒れ寄り'];
export function payCuts(pays,field,q=[1/3,2/3],min=15){
  const [same,all]=pays instanceof Hist?[pays.of(field),pays.all]:[pays.filter(x=>x.field===field).map(x=>x.pay),pays.map(x=>x.pay)],pool=same.length>=min?same:all.length>=min?all:null;
  return pool?[quant(pool,q[0]),quant(pool,q[1])]:null;
}
// 穴とみなす境目（円。6.24.0）：同じ車立ての過去の払戻の、下から q の所
export const anaCut=(pays,field,q,min=15)=>q>0&&q<1?payCuts(pays,field,[q,q],min)?.[0]??null:null;
export const payClass=(pay,cuts)=>cuts?(pay<cuts[0]?0:pay<cuts[1]?1:2):null;
export function bestGamma(ll,n){if(n<20)return 1;let b=0;for(let i=1;i<ll.length;i++)if(ll[i]>ll[b])b=i;return GAMMAS[b]}
// 標準正規分布で、x より下になる確率（区分の境目をぼかすのに使う。誤差は0.0000002以下）
const below=x=>{const t=1/(1+.2316419*Math.abs(x)),p=.3989422804014327*Math.exp(-x*x/2)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return x<0?p:1-p};
// オッズが締切までに動く幅（6.23.0）：来た組の「確定の払戻÷見込んだ払戻」の対数の散らばりを、票数の区分ごとと、3連単から見込んだときとで、別々にためる
export class Haba{
  constructor(){this.by=new Map()}
  add(key,ratios){for(const v of ratios||[]){if(!(v>0))continue;const e=this.by.get(key)||[0,0];this.by.set(key,[e[0]+1,e[1]+Math.min(1,Math.log(v)**2)])}} // 1回の大きな動きに引っ張られないように、上は2.7倍（対数で1）まで
  of(key,first,n0){const [n,s]=this.by.get(key)||[0,0];return Math.sqrt((n0*first*first+s)/Math.max(1e-9,n0+n))}
  copy(){const c=new Haba();c.by=new Map(this.by);return c}
}
// 区分の材料：結果が堅め寄り・標準寄り・荒れ寄りになる見込み（6.23.0）。x：pm・odds・gamma・dmed と、3連単があれば p3・qc（来やすさ）・oc（締切のオッズの見込み）
export function outlookOf(x,cuts,pol,haba,votes){
  if(!cuts)return null;const first=pol.typeSpread??policyDefaults.typeSpread;
  if(!(first>0))return outlookP(x,{gamma:x.gamma||1,drift:x.dmed||1,cuts});
  const tan=(pol.typeTan??true)&&!!x.p3&&!!x.oc&&!!x.qc,n0=pol.typeSpreadN??policyDefaults.typeSpreadN,s=haba.of(tan?'3連単':voteClass(votes),first,n0),[a,b]=cuts.map(Math.log),P=[0,0,0];let z=0;
  for(let i=0;i<x.pm.length;i++){const w=tan?x.qc[i]:x.pm[i]**(x.gamma||1),m=Math.log(100*(tan?x.oc[i]:x.odds[i]*(x.dmed||1))),u=below((a-m)/s),v=below((b-m)/s);z+=w;P[0]+=w*u;P[1]+=w*(v-u);P[2]+=w*(1-v)}
  return P.map(v=>v/z);
}
export function outlookP(ctx,{gamma=1,drift=1,cuts}){
  if(!cuts)return null;
  const w=ctx.pm.map(p=>p**gamma),s=w.reduce((a,b)=>a+b,0),P=[0,0,0];
  for(let i=0;i<w.length;i++)P[payClass(ctx.odds[i]*100*drift,cuts)]+=w[i]/s;
  return P;
}
export function outlook(ctx,opt){const P=outlookP(ctx,opt);return P?P[1]+2*P[2]:null}
// 区分の境目の初めの値（Ver.4の記録87Rの混戦度を3等分した値）。記録がたまれば、その割合（typeQ）で決め直す。
export const SEED=Object.freeze({all:[.8249,.8625],5:[.8249,.8625],6:[.8249,.8625],7:[.8152,.858],9:[.8621,.8933]});
export function classify(h,history,field,seed,q=[1/3,2/3],min=9,win=0){
  // 6.14.0 win：区分の境目を決める履歴の長さ（直近 win R。0＝全部）。取り込み方（貼り付け→自動取得）などで物差しの値の出方が変わっても、境目が追いつくように
  // 6.18.0 history は、並べた記録（Hist）か、{field,h} の配列
  const [own,every]=history instanceof Hist?[history.of(field),history.all]:[history.filter(x=>x.field===field).map(x=>x.h),history.map(x=>x.h)],cut=a=>win>0?a.slice(-win):a,same=cut(own),hs=cut(every);
  const pool=same.length>=min?same:hs.length>=min?hs:null;
  const bounds=pool?[quant(pool,q[0]),quant(pool,q[1])]:(seed?.[field]||seed?.all||SEED.all);
  const type=h<bounds[0]?'堅め':h<bounds[1]?'標準':'荒れ';
  return {type,bounds,basis:pool?(same.length>=min?'同じ車立て'+same.length+'R':'全車立て'+hs.length+'R')+(win>0?'（直近'+win+'Rまで）':''):'初期値（Ver.4の記録から計算）'};
}
// 区分ごとの人気帯（重ならない）。人気順に並べたとき、その組より前にある確率の合計で決める。
export function bandOf(type,cum,bands){
  const [b1,b2]=bands;
  return type==='堅め'?cum<b1:type==='標準'?cum>=b1&&cum<b2:cum>=b2;
}
// 票の散らばりと厚み（6.38.0）：1番人気の組に票が集まっていないほど、票が多く入っているほど、穴の見込みを読み違えにくい。点数に掛ける
export function spreadOf(L,pol){
  const f=pol.aimFav??policyDefaults.aimFav,g=pol.aimVote??policyDefaults.aimVote;let top=0;for(const x of L.pm)if(x>top)top=x;
  return Math.max(1-top,.05)**f*(L.votes>0?(L.votes/1e4)**g:1);
}
// 穴の狙いやすさ（6.36.0）：荒れの帯で実際に選ぶ組から出す。3連単が無ければ null
//  aimPick：選ぶ組と、その見込み（said、円）・来る見込みの合計（p）・買う時の様子（x）　aimScore：点数。nao（naoshi.mjs）があれば、見込みの甘さを直してから使う（6.40.0）
export const aimOf=(L,q,pol,drift=1,nao=null)=>{const a=aimPick(L,q,pol,drift);return a?aimScore(a,L,pol,nao):null};
export function aimPick(L,q,pol,drift=1){
  if(!L.p3)return null;const T=decide(L,q,'荒れ',pol,drift).tickets;if(!T.length)return null;let ev=0,p=0,top=0;const ix=[];
  for(const x of L.pm)if(x>top)top=x;
  for(const t of T){const i=L.keys.indexOf(t.k);ix.push(i);ev+=q[i]*(L.oc?L.oc[i]*(L.honest||1):L.odds[i]*(L.dmed||1));p+=q[i]}
  const said=100*ev/T.length;return {ix,said,p,x:naoX(said,L.tv,top)};
}
export const naoed=(a,pol,nao)=>nao&&(pol.aimNao??policyDefaults.aimNao)?nao.say(a.x,a.said):a.said;
export const aimScore=(a,L,pol,nao)=>naoed(a,pol,nao)/100*Math.max(a.p,1e-6)**(pol.aimPow??policyDefaults.aimPow)*spreadOf(L,pol);
// 狙いやすさでの区分：荒れの見込み are が、それまでのレースの下から aimGate に入るときは、荒れと見ない
export function aimClass(aim,are,histAim,histAre,field,pol,min){
  const c=classify(aim,histAim,field,null,pol.typeQ,min,pol.typeWin||0),g=pol.aimGate??policyDefaults.aimGate;
  if(c.type==='荒れ'&&g>0&&are!=null&&histAre.length>=min){const own=histAre.of(field),gate=quant(own.length>=min?own:histAre.all,g);if(are<gate)return {...c,type:'標準',gated:true}}
  return c;
}
// ②③自信度と買い目。帯の中で来やすい上位 W 組（W＝点数の上限、初めは3）のうち、市場より有利（q/市場 ≥ tau）な組を買う。
// 有利な組が無いときは、帯の中で最も来やすい1点だけにする（見送りなし：どのレースも1点以上買う）。
// どの組も当たれば必ず投資を上回る（取りガミ無し）。オッズ表示の上限（9999.9倍＝発売なし）の組は買わない。
// 固定は「1点100円」だけ。点数の上限・下限、境目、基準はすべて変数で、学習のループが新しい結果で確かめて決める。
// ── 予想だけで決める（6.44.0）。オッズ・人気・票数は受け取らない
//  荒れる見込み：穴の組（予想で約 ownAna 回に1回より来にくい組）のどれかが来る確率。それまでのレース（同じ車立て）と並べて、高い方の3分の1を「荒れ」と見る。
//  根拠（12/27までの681R、各レースより前の記録だけ。5通りの見分け方を比べた）：この形が 88R・当たり23・100円→130円、締切後のオッズから出した見込み77.0円。前の、払戻の境目で見る式をそのまま使うと72.5円
export const ownAre=(q,pol)=>{const line=1/(pol.ownAna??policyDefaults.ownAna);let z=0;for(const p of q)if(p<=line)z+=p;return z};
//  払戻の目安（円）で言いかえた境目。rate＝売上のうち払い戻される割合（競輪75％・オート70％）
export const ownCuts=(pol,rate=.75)=>{const ana=100*rate*(pol.ownAna??policyDefaults.ownAna);return {ana,big:100*rate*(pol.ownBig??policyDefaults.ownBig),cuts:[ana/2,ana]}};
//  areAll（6.53.0、競艇）：荒れそうなレースを、全国のレースの中から先に選んである。だから、残ったレースは全部「荒れ」
export const ownType=(are,hist,field,pol,min)=>pol.areAll?{type:'荒れ',bounds:[0,0],basis:'その日の全国のレースから、先に選んだもの'}:hist.length>=min?classify(are,hist,field,null,pol.typeQ,min,pol.typeWin||0):null;
const bestOf=(L,v)=>L.length?[L.reduce((a,i)=>v[i]>v[a]?i:a)]:null;
// 並べ方に、払戻の見込みを混ぜる。来にくすぎる組（ownBig 回に1回より来にくい）は、払戻の見込みが当てにならないので、うしろへ回す
function umaSort(L,ctx,q,pol){
  const w=ctx.yen?pol.ownUma||0:0;if(!(w>0)||L.length<2)return L;const v=new Map(L.map(i=>[i,q[i]*Math.max(1,ctx.yen[i])**w])),far=i=>q[i]<1/pol.ownBig?1:0;
  return [...L].sort((a,b)=>far(a)-far(b)||v.get(b)-v.get(a)||q[b]-q[a]||a-b);
}
// 締切前の見きわめ（6.64.0）：選んだ順で i 番目（0から）のレースを買うか。best：締切前の予想で、いちばん大きいうまみ（まだ分からなければ null）
export const kimeru=(pol,i,best=-Infinity)=>!(pol.pickMin>0)||i<pol.pickSure||best==null||best>=pol.pickMin;
function decideOwn(ctx,q,pol){
  const line=1/pol.ownAna,all=[...q.keys()].sort((a,b)=>q[b]-q[a]||a-b),own=all.filter(i=>q[i]<=line),
    // 予想では穴でも、来たら安くなりそうな組は外す（6.47.0）。全部が外れるときは、外さない（見送らないため）
    dear0=ctx.yen&&pol.ownPay>0?own.filter(i=>ctx.yen[i]>=pol.ownPay):own,dear=dear0.length?dear0:own,
    // みんなが選びすぎる組も外す（6.50.0）。全部が外れるときは、来にくすぎない組（60回に1回まで）の中で、うまみのいちばん大きい1組にする（見送らないため）
    nice=ctx.edge&&pol.ownEdge>0?dear.filter(i=>ctx.edge[i]>=pol.ownEdge&&q[i]>=1/pol.ownBig):dear,list=nice.length?nice:bestOf(dear.filter(i=>q[i]>=1/pol.ownBig),ctx.edge)||dear,L=umaSort(list.length?list:all.slice(-1),ctx,q,pol),pick=L.slice(0,Math.max(1,toPts(pol.ptsCap,3))).filter((i,j)=>j===0||q[i]>=pol.ownAdd&&!(pol.addBack>0&&ctx.yen&&q[i]*ctx.yen[i]<pol.addBack)),P=pick.reduce((s,i)=>s+q[i],0);
  return {uma:ctx.yen?pick.reduce((s,i)=>s+q[i]*ctx.yen[i],0)/pick.length:null,best:ctx.yen?Math.max(...pick.map(i=>q[i]*ctx.yen[i])):null,tickets:pick.map(i=>({k:ctx.keys[i],odds:ctx.odds[i],q:q[i],pm:q[i],...(ctx.yen?{yen:Math.round(ctx.yen[i])}:{}),...(ctx.edge?{edge:Math.round(100*ctx.edge[i])/100}:{})})),P,cut:own.length-list.length,edge:1,skip:false,expected:Math.round(pick.reduce((s,i)=>s+100*q[i]*ctx.odds[i],0)),stake:100*pick.length,candidates:L.length,drift:null,band:'荒れ',mode:'予想だけ',rank:pol.ownUma>0&&ctx.yen?'両方':'来やすい',add:pol.ownAdd};
}
export function decide(ctx,q,type,pol=policyDefaults,drift=1,star=null){
  if(freeOf(pol))return decideOwn(ctx,q,pol);
  const ok=i=>ctx.odds[i]<9999,cum=cumFor(ctx,q,pol);
  // 帯の中の並べ方：予想の確率／市場の確率／補正した確率（人気薄の過大評価を補正）／期待値（補正した確率×オッズ×締切までの下がり）
  const pc=pol.rankBasis==='補正'||pol.rankBasis==='期待値'?calProbs(ctx.pm,ctx.gamma||1):null;
  // 割安（6.17.0・6.19.0）：買うための確率（3連単を含む）×締切のオッズの見込み＝100円あたりの見込みの高い順。3連単が無いレースでは、買うための確率の順
  const value=pol.rankBasis==='割安'&&!!ctx.p3;
  // 払戻の見込み（円）：3連単があれば締切のオッズの見込み（closing.mjs）、無ければ今のオッズ×これまでの下がり方のまん中
  const payAt=i=>100*(ctx.oc?ctx.oc[i]:ctx.odds[i]*(ctx.dmed||1));
  const by0=value?q.map((p,i)=>p*payAt(i)/100*(ctx.honest||1)):pol.rankBasis==='市場'?ctx.pm:pol.rankBasis==='補正'?pc:pol.rankBasis==='期待値'?pc.map((p,i)=>p*ctx.odds[i]*(ctx.dmed||1)):q;
  // 割安さを見る割合（6.35.0）：並べる点数＝来やすさ×払戻の見込みの w 乗。0＝来やすさだけ、1＝100円あたりの見込みだけ
  const mix=pol.rankBasis==='予想'&&ctx.p3?Math.max(0,+pol.valueMix||0):0,by=mix>0?by0.map((p,i)=>p*(payAt(i)/100)**mix):by0;
  let idx;
  // 6.13.0 帯で来やすい順：区分ごとに買う帯（buyBand）の配当（払戻の見込み＝オッズ×締切までの下がりが、結果の3等分のどこに入るか）の組を、帯の中の並べ方の順に点数の上限まで。
  // 帯に組が無いとき（境目がまだ無い・帯に当てはまる組が無い）は、人気順の確率の帯で選ぶ。取りガミ防止は同じ
  if(pol.pickMode==='帯で来やすい順'){
    const b0=pol.buyBand?.[type],band=TYPES.includes(b0)?b0:type,t=TYPES.indexOf(band),lo0=ctx.cuts?(t===2&&ctx.ana!=null?ctx.ana:ctx.cuts[t-1]??0):0,hi0=ctx.cuts&&t<2?ctx.cuts[t]:Infinity;
    // 荒れの帯の下の限りは、穴とみなす境目（anaQ）。ほかの帯は区分の境目のまま
    const own=ctx.cuts?[...q.keys()].filter(i=>ok(i)&&payAt(i)>=lo0&&payAt(i)<hi0):[];
    let list=(own.length?own:[...q.keys()].filter(i=>ok(i)&&bandOf(band,cum[i],pol.bands))).sort((a,b)=>by[b]-by[a]);
    if(!list.length)list=[...q.keys()].filter(ok).sort((a,b)=>q[b]-q[a]);
    // 割安の順のときは、帯の下の境目の valueMax 倍までの組から選ぶ（当てはまる組が無ければ帯の全部から）
    if(value&&ctx.cuts){const lo=Math.max(lo0,Math.min(...list.map(payAt))),near=list.filter(i=>payAt(i)<=lo*(pol.valueMax??10));if(near.length)list=near}
    const W=Math.max(1,toPts(pol.ptsCap,3));
    // 荒れの帯：大穴は大穴だけで比べて1点（見込みが bigMin 以上のときだけ）、残りを穴から。穴が無ければ大穴の1点（6.25.0）
    let big=null,rest=list;
    if(t===2&&ctx.cuts&&own.length&&ctx.big!=null&&pol.bigMin>0){const B=own.filter(i=>payAt(i)>=ctx.big).sort((a,b)=>by[b]-by[a]),A=list.filter(i=>payAt(i)<ctx.big),b=B[0];if(A.length){rest=A;if(b!=null&&W>1&&q[b]*payAt(b)/100*(ctx.honest||1)>=pol.bigMin)big=b}else rest=B.slice(0,1)}
    let pick=rest.slice(0,W-(big!=null?1:0));if(t===2&&pol.addMin>0)pick=pick.filter((i,j)=>j===0||q[i]>=pol.addMin);if(big!=null)pick.push(big);
    // 2点目からの条件（6.18.0）：見込みが evMin 倍に届かない組は足さない
    if(value&&pol.evMin>0)pick=pick.filter((i,j)=>j===0||by[i]>=pol.evMin);
    for(let k=pick.length;k>=1;k--){const g=pick.filter(i=>ctx.odds[i]*drift>k);if(g.length>=k||k===1){pick=(g.length?g:pick).slice(0,k);break}}
    const P=pick.reduce((s,i)=>s+q[i],0),M=pick.reduce((s,i)=>s+ctx.pm[i],0);
    return {tickets:pick.map(i=>({k:ctx.keys[i],odds:ctx.odds[i],q:q[i],pm:ctx.pm[i]})),P,edge:M>0?P/M:0,skip:!pick.length,
      expected:Math.round(pick.reduce((s,i)=>s+q[i]*payAt(i),0)),stake:100*pick.length,candidates:list.length,drift,band,mode:'帯で来やすい順',rank:value?'割安':mix>0?'両方':'来やすい',add:t===2&&pol.addMin>0?pol.addMin:undefined};
  }
  // 払戻の帯：払戻の見込み（オッズ×締切までの下がり）が、区分と同じ荒れ具合に入る組（組ごとに荒れ具合は1つなので、帯は重ならない）。
  // 区分と同じ荒れ具合の組が1つも無いとき（例：堅めなのに払戻の低い組が無い）だけ、人気順の確率の帯で選ぶ。
  // 区分ごとに買う帯（変数 buyBand）。見送りなし：帯でない値（前の版の「見送り」など）は区分と同じ帯にする
  const b0=pol.buyBand?.[type],band=TYPES.includes(b0)?b0:type;
  const cls=i=>payClass(payAt(i),ctx.cuts),t=TYPES.indexOf(band);
  const own=pol.bandBy==='払戻'&&ctx.cuts?[...q.keys()].filter(i=>ok(i)&&cls(i)===t):[];
  idx=(own.length?own:[...q.keys()].filter(i=>ok(i)&&bandOf(band,cum[i],pol.bands))).sort((a,b)=>by[b]-by[a]);
  if(!idx.length)idx=[[...q.keys()].filter(ok).sort((a,b)=>by[b]-by[a])[0]];
  const W=Math.max(1,toPts(pol.ptsCap,3)),top=idx.slice(0,W);
  let pick=top.filter(i=>q[i]/ctx.pm[i]>=pol.tau);const none=!pick.length;
  if(none)pick=[idx[0]];
  // ③自信度に合わせた点数：★ごとの上限まで減らし、下限に足りなければ帯の中で次に来やすい組を足す（上位 W 組まで）。
  // 下限は1点（見送りなし）。上限・下限は学習のループが結果で直す。
  if(star){
    const lo=Math.min(W,Math.max(PTS_MIN,toPts(pol.ptsMin?.[star-1],1))),hi=Math.min(W,Math.max(lo,toPts(pol.ptsMax?.[star-1],W)));
    {pick=pick.slice(0,hi);for(const i of top){if(pick.length>=lo)break;if(!pick.includes(i))pick.push(i)}}
    pick.sort((a,b)=>by[b]-by[a]);
  }
  // 取りガミ防止：k点買うなら、締切までにオッズが下がっても（drift倍まで）払戻が投資を上回る組だけ。満たせなければ点数を減らす。
  for(let k=pick.length;k>=1;k--){const ok=pick.filter(i=>ctx.odds[i]*drift>k);if(ok.length>=k||k===1){pick=(ok.length?ok:pick).slice(0,k);break}}
  // 1点でも下がると割れる組なら、帯の中で次に来やすく、割れない組に替える（無ければそのまま）
  if(pick.length===1&&!(ctx.odds[pick[0]]*drift>1)){const alt=idx.find(i=>ctx.odds[i]*drift>1);if(alt!=null)pick=[alt]}
  const P=pick.reduce((s,i)=>s+q[i],0),M=pick.reduce((s,i)=>s+ctx.pm[i],0);
  return {tickets:pick.map(i=>({k:ctx.keys[i],odds:ctx.odds[i],q:q[i],pm:ctx.pm[i]})),P,edge:M>0?P/M:0,skip:!pick.length,
    expected:Math.round(pick.reduce((s,i)=>s+q[i]*payAt(i),0)),stake:100*pick.length,
    candidates:idx.length,drift,band};
}
// 自信度（レース単位）：理論より何倍有利か（edge）を、これまでの全予想の中の順位で5段階にする（割合）。
export const STAR_BASES=['期待値','有利さ','当たる確率'];
// ★の元の値（3つとも出す）。L は keys・pm（市場の確率）・odds・gamma（人気薄の補正）・dmed（締切までの下がり）
export function starValues(dec,L){
  const idx=(dec.tickets||[]).map(t=>L.keys.indexOf(t.k)).filter(i=>i>=0);
  if(!idx.length)return {有利さ:dec.edge||0,期待値:0,当たる確率:0};
  // 3連単があるレースでは、買うための確率（3連単を含む）で期待値を出す（6.17.0）
  const pc=L.p3&&L.qc?L.qc:calProbs(L.pm,L.gamma||1),dm=L.dmed||1;
  return {有利さ:dec.edge,期待値:(L.p3&&L.honest||1)*idx.reduce((a,i)=>a+pc[i]*(L.oc?L.oc[i]:L.odds[i]*dm),0)/idx.length,当たる確率:idx.reduce((a,i)=>a+pc[i],0)};
}
export function stars(edge,history,q=[.2,.4,.6,.8],min=10,init=[.9,1,1.15,1.3],basis='有利さ'){
  if(history.length<min)return basis==='有利さ'?1+init.filter(x=>edge>=x).length:3;
  const x=sorted(history),lo=lower(x,edge),below=(lo+.5*(upper(x,edge)-lo))/x.length;
  return 1+q.filter(x=>below>=x).length;
}
