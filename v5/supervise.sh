#!/data/data/com.termux/files/usr/bin/bash
# サーバーの見張り役：サーバーが止まったら（アンドロイドに止められた場合も）3秒後に自動で起動し直す。
APP="$(cd "$(dirname "$0")" && pwd)"
while true; do
  KEIRIN_SUPERVISED=1 node "$APP/server.mjs"
  code=$?
  if [ "$code" = "3" ]; then echo "$(date +%H:%M:%S) すでに起動しているため、見張りを終えます"; exit 0; fi
  echo "$(date +%H:%M:%S) サーバーが止まりました（終了コード $code）。3秒後に起動し直します"
  sleep 3
done
