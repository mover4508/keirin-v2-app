/**
 * 競輪予想 Ver.3 自動保存の受け口（あなたのGoogleドライブに保存します）
 * 公開のしかた：右上の「デプロイ」、「新しいデプロイ」の順に押し、種類の選択で「ウェブアプリ」を選ぶ。
 *   次のユーザーとして実行は「自分」、アクセスできるユーザーは必ず「全員」にして「デプロイ」を押す。
 * 表示された「ウェブアプリ」のアドレスを、アプリの「保存」タブに貼り付けてください。
 * このアドレスは、ほかの人に教えないでください（知っている人は、このフォルダに保存だけできます。中身を読むことはできません）。
 */
const FOLDER_NAME = "競輪Ver3_予想_学習データ";   // Claudeのページの保存先と同じフォルダ（どこにあっても名前で探す）
const SUB_NAME = "競輪Ver3_レース記録";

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

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.app !== "keirin-v3" || !Array.isArray(body.files)) return out_({ ok: false, error: "形式が違います" });
    const main = folder_(null, FOLDER_NAME), saved = [];
    for (const x of body.files) {
      if (typeof x.name !== "string" || !/^競輪Ver3_[^\/\\]{1,120}\.txt$/.test(x.name) || typeof x.text !== "string") continue;
      const dest = x.sub === SUB_NAME ? folder_(main, SUB_NAME) : main;
      save_(dest, x.name, x.text); saved.push(x.name);
    }
    return out_({ ok: true, saved: saved, folder: main.getUrl(), at: new Date().toISOString() });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}

function doGet(e) {
  if (e && e.parameter && e.parameter.check) {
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
