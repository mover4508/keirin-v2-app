#!/data/data/com.termux/files/usr/bin/bash
# サーバーの見張り役：サーバーが止まったら（アンドロイドに止められた場合も）3秒後に自動で起動し直す。
# 更新のあと、起動してすぐ落ちるのが5回続いたら、前の版に戻す（6.26.0。前の版の印は、サーバーが1分動くと消える）
APP="$(cd "$(dirname "$0")" && pwd)"
DATA="${KEIRIN_HOME:-$HOME/keirin-data}"
# メモリを少なく使う動かし方（6.63.0）：メモリを多く使うプログラムほど、アンドロイドに止められやすい。本物の記録で、重い計算の間のメモリが約4割減り、計算の時間は1割ほど長くなる。
# この指定を知らないノードでは付けない（付けると起動できなくなるため、先に確かめる）
OPT=""; node --optimize-for-size -e 0 >/dev/null 2>&1 && OPT="--optimize-for-size"
fast=0
while true; do
  began=$(date +%s)
  KEIRIN_SUPERVISED=1 node $OPT "$APP/server.mjs"
  code=$?
  if [ "$code" = "3" ]; then echo "$(date +%H:%M:%S) すでに起動しているため、見張りを終えます"; exit 0; fi
  if [ $(( $(date +%s) - began )) -lt 20 ]; then fast=$((fast+1)); else fast=0; fi
  if [ "$fast" -ge 5 ] && [ -s "$DATA/koushin-mae" ]; then
    git -C "$APP/.." reset -q --keep "$(cat "$DATA/koushin-mae")" && echo "$(date +%H:%M:%S) 新しい版が起動できないので、前の版に戻しました"
    rm -f "$DATA/koushin-mae"; fast=0
  fi
  echo "$(date +%H:%M:%S) サーバーが止まりました（終了コード $code）。3秒後に起動し直します"
  sleep "${KEIRIN_AGAIN:-3}"
done
