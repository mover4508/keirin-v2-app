#!/data/data/com.termux/files/usr/bin/bash
# 見回り（6.23.0）：アンドロイドの予約（Termux:API）から15分ごとに、または電源を入れ直したとき（Termux:Boot）に呼ばれる。
# スマホが Termux ごと止めると、見張り役（supervise.sh）も一緒に止まる。予約はアンドロイドの側に残るので、そこから起動し直せる。画面は開かない。
export PREFIX="${PREFIX:-/data/data/com.termux/files/usr}" HOME="${HOME:-/data/data/com.termux/files/home}"
export PATH="$PREFIX/bin:$PATH"
exec bash "$PREFIX/bin/keirin" mimawari
