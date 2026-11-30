/**
 * 競輪予想 Ver.3 自動保存の受け口（あなたのGoogleドライブに保存します）
 * 公開のしかた：右上の「デプロイ」、「新しいデプロイ」の順に押し、種類の選択で「ウェブアプリ」を選ぶ。
 *   次のユーザーとして実行は「自分」、アクセスできるユーザーは必ず「全員」にして「デプロイ」を押す。
 * 表示された「ウェブアプリ」のアドレスを、アプリの「保存」タブに貼り付けてください。
 * 不正な書き込みへの備え：下の合言葉（TOKEN）は、あなたのアプリが自動で作ったものです。
 *   合言葉のない保存・確認は受け付けません（アドレスを知られても、ほかの人は保存も確認もできません）。
 *   保存できるのは「競輪Ver3_」で始まる文字のファイルだけで、1回に送れる数と大きさにも上限があります。
 */
const TOKEN = "__TOKEN__";
const FOLDER_NAME = "競輪Ver3_予想_学習データ";   // Claudeのページの保存先と同じフォルダ（どこにあっても名前で探す）
const SUB_NAME = "競輪Ver3_レース記録";
const MAX_FILES = 60, MAX_FILE = 5000000, MAX_TOTAL = 20000000;   // 1回の数・1ファイルの文字数・合計の文字数の上限

function folder_(parent, name) {
  const it = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);   // なければ作る
}

function save_(f, name, text) {
  const it = f.getFilesByName(name);
  if (it.hasNext()) { const x = it.next(); x.setContent(text); return x; }   // あれば上書き
  return f.createFile(name, text, MimeType.PLAIN_TEXT);
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// 合言葉の確かめ（長さの違いや途中の一致で時間が変わらないように、最後まで比べる）
function okToken_(t) {
  if (typeof t !== "string" || TOKEN === "__" + "TOKEN__" || t.length !== TOKEN.length) return false;   // 合言葉が入っていない受け口は使えない
  let d = 0;
  for (let i = 0; i < t.length; i++) d |= t.charCodeAt(i) ^ TOKEN.charCodeAt(i);
  return d === 0;
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (!body || body.app !== "keirin-v3" || !Array.isArray(body.files)) return out_({ ok: false, error: "形式が違います" });
    if (!okToken_(body.token)) return out_({ ok: false, error: "合言葉が合いません" });
    if (body.files.length > MAX_FILES) return out_({ ok: false, error: "ファイルの数が多すぎます" });
    let total = 0;
    for (const x of body.files) total += x && typeof x.text === "string" ? x.text.length : 0;
    if (total > MAX_TOTAL) return out_({ ok: false, error: "大きすぎます" });
    const main = folder_(null, FOLDER_NAME), saved = [];
    for (const x of body.files) {
      if (!x || typeof x.name !== "string" || !/^競輪Ver3_[^\/\\]{1,120}\.txt$/.test(x.name) || typeof x.text !== "string" || x.text.length > MAX_FILE) continue;
      const dest = x.sub === SUB_NAME ? folder_(main, SUB_NAME) : main;
      save_(dest, x.name, x.text); saved.push(x.name);
    }
    return out_({ ok: true, saved: saved, folder: main.getUrl(), at: new Date().toISOString() });
  } catch (err) {
    return out_({ ok: false, error: "保存できませんでした" });
  }
}

function doGet(e) {
  if (e && e.parameter && e.parameter.check) {
    if (!okToken_(e.parameter.t)) return out_({ ok: false, error: "合言葉が合いません" });
    const f = folder_(null, FOLDER_NAME);
    return out_({ ok: true, folder: f.getName(), url: f.getUrl() });
  }
  return HtmlService.createHtmlOutput(
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<div style="font-family:sans-serif;padding:16px;line-height:1.7"><h3>競輪予想 Ver.3 自動保存の受け口</h3>' +
    '<p>準備ができています。このページのアドレスを、アプリの「保存」タブに貼り付けてください。</p>' +
    '<p style="word-break:break-all;background:#eee;padding:10px;border-radius:8px">' + ScriptApp.getService().getUrl() + '</p>' +
    '<p>保存先：あなたのドライブの「' + FOLDER_NAME + '」フォルダ（なければ自動で作ります）</p></div>'
  ).setTitle("競輪予想 Ver.3 自動保存");
}
