// 前の競艇の決め方（6.65.0まで：朝に12レースを決め、ほかは82円以上、2点目からは75円以上、払戻の見込みは.75の強さで混ぜる）で動かす試験のための下ごしらえ（6.66.0）。
//  いまの決め方は「100円で100円以上戻る見込みの組だけ」（gensen.test.mjs）。前の決め方も、変数を戻せばいつでも使えるので、1日の流れの試験はそのまま残してある
import {SPORTS} from '../core/engines.mjs';
import '../fune/enjin.mjs';
export const IMA={...SPORTS.get('fune').pol},MAE={ownUma:.75,addBack:75,pickMin:82,pickSure:12};
Object.assign(SPORTS.get('fune').pol,MAE);
