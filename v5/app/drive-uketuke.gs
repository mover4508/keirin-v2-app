// 競輪予想 Ver.5 のドライブ受け口（受け口を作ったグーグルアカウントのドライブに保存する）。
// ターマックスのサーバーから送られた記録を「10_Ver5_自動保存」フォルダへ保存する。フォルダが無ければ自動で作る。
// 最初に届いた鍵だけを登録し、それ以外の鍵からの保存は断る（不正アクセス防止）。
var FOLDER_ID = ''; // 決まった保存先フォルダがあれば、そのIDを入れる（空なら下の名前のフォルダを使う・無ければ作る）
var FOLDER_NAME = '10_Ver5_自動保存';

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: '形式が違います' }); }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var props = PropertiesService.getScriptProperties();
    var token = String(body.token || '');
    if (token.length < 32) return out({ ok: false, error: '鍵がありません' });
    var saved = props.getProperty('TOKEN');
    if (!saved) props.setProperty('TOKEN', token);
    else if (saved !== token) return out({ ok: false, error: '鍵が違います' });
    var folder = getFolder();
    if (body.ping) return out({ ok: true, folder: folder.getName(), url: folder.getUrl() });
    var name = String(body.name || '');
    if (!/^keirin-v5_[0-9A-Za-z_.\-]+\.json$/.test(name)) return out({ ok: false, error: '名前が違います' });
    var content = String(body.content || '');
    if (!content) return out({ ok: false, error: '中身がありません' });
    replace(folder, name, content);
    // 「latest」は、最後に届いた競輪の記録。ほかの競技の控えや、学ぶ材料では置き換えない（ゴミ箱へ行く量も半分になる）
    if (/_c[0-9a-f]{8}\.json$/.test(name)) replace(folder, 'keirin-v5_latest.json', content);
    return out({ ok: true, name: name, folder: folder.getName() });
  } finally {
    lock.releaseLock();
  }
}

// 同じ名前のファイルがあれば新しい中身に置き換える（古い方はゴミ箱へ。30日は戻せる）。
function replace(folder, name, content) {
  var old = folder.getFilesByName(name);
  while (old.hasNext()) old.next().setTrashed(true);
  folder.createFile(Utilities.newBlob(content, 'application/json', name));
}

function getFolder() {
  try {
    if (!FOLDER_ID) throw Error('なし');
    var f = DriveApp.getFolderById(FOLDER_ID);
    if (!f.isTrashed()) return f;
  } catch (err) {}
  var it = DriveApp.getFoldersByName(FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// 動作確認用（エディタで実行すると、フォルダの場所が記録に出る）
function test() { Logger.log(getFolder().getUrl()); }

// 鍵を登録し直したいとき（ターマックスを入れ直したときなど）に、エディタで1回だけ実行する。
function resetKey() { PropertiesService.getScriptProperties().deleteProperty('TOKEN'); Logger.log('鍵を消しました。次に届いた鍵を登録します。'); }
