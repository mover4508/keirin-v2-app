#!/data/data/com.termux/files/usr/bin/bash
# 競輪予想 Ver.5 をターマックスに入れる（2回目以降は更新になる）。
set -e
echo "競輪予想 Ver.5 を入れます。"
pkg install -y nodejs git rclone >/dev/null
DIR="$HOME/keirin-app"
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" pull --ff-only
else
  git clone --depth 1 https://github.com/mover4508/keirin-v2-app "$DIR"
fi
install -m 755 "$DIR/v5/keirin" "$PREFIX/bin/keirin"
mkdir -p "$HOME/keirin-data" && chmod 700 "$HOME/keirin-data"
# スマホ内の「ドキュメント」フォルダにも控えを置くため、初回だけ許可を求める
if [ ! -d "$HOME/storage/shared" ]; then termux-setup-storage || true; fi
echo
echo "入りました。次からは  keirin  と入力するだけで起動します。"
echo "グーグルドライブへの保存は  keirin drive  で設定できます。"
