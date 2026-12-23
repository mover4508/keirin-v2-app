// メモリを小さく使う（6.23.0）。大きいまま動いていると、スマホに止められやすい。実物の記録で測ると、メモリのまん中が169MB→156MB（画面の返事の速さは同じ）。
// ほかの部品より先に読み込む（server.mjs のいちばん上）
import v8 from 'node:v8';
v8.setFlagsFromString('--optimize-for-size');
