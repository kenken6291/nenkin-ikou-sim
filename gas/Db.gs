/**
 * Db.gs — スプレッドシートの読み書き
 */
var SCHEMA = {
  Users: ['userId', 'memberCode', 'email', 'nickname', 'passHash', 'salt', 'tempHash', 'tempExpires', 'tempByMail',
    'mustChange', 'emailVerified', 'status', 'carbon', 'agreedAt', 'termsVersion', 'settingsJson', 'createdAt', 'lastLoginAt'],
  Sessions: ['tokenHash', 'userId', 'expiresAt', 'createdAt'],
  Simulations: ['simId', 'ownerId', 'title', 'paramsJson', 'summaryJson', 'visibility', 'shareDetail', 'shareToken', 'createdAt', 'updatedAt'],
  Events: ['eventId', 'ownerId', 'simId', 'date', 'endDate', 'title', 'place', 'lat', 'lng', 'budget', 'category', 'memo',
    'fileId', 'linkUrl', 'source', 'createdAt', 'updatedAt'],
  Shares: ['shareId', 'ownerId', 'simId', 'targetUserId', 'active', 'updatedAt'],
  Contacts: ['contactId', 'ownerId', 'targetUserId', 'label', 'createdAt'],
  Media: ['mediaId', 'ownerId', 'simId', 'eventId', 'title', 'kind', 'url', 'memo', 'createdAt', 'updatedAt'],
  Files: ['fileId', 'ownerId', 'simId', 'kind', 'name', 'mime', 'size', 'createdAt'],
  AuditLogs: ['at', 'userId', 'action', 'result', 'detail']
};

var _ss = null;
function ss_() {
  if (_ss) return _ss;
  var id = prop_('SPREADSHEET_ID', '');
  if (!id) fail_('SETUP', 'サーバーの初期設定がまだです。管理者が setup を実行してください。');
  _ss = SpreadsheetApp.openById(id);
  return _ss;
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) fail_('SETUP', 'シート「' + name + '」がありません。管理者が setup を実行してください。');
  return sh;
}

/** 文字列は先頭に ' を付けて書き、数式や日付に化けるのを防ぐ */
function cell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  v = String(v);
  if (v === '') return '';
  if (v.length > 49000) fail_('TOO_LARGE', '保存する内容が大きすぎます。');
  return "'" + v;
}
function uncell_(v) {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string' && v.charAt(0) === "'") return v.slice(1);
  return v;
}

function rows_(name) {
  var cols = SCHEMA[name];
  var sh = sheet_(name), last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, cols.length).getValues().map(function (r, i) {
    var o = { _row: i + 2 };
    cols.forEach(function (c, j) { o[c] = uncell_(r[j]); });
    return o;
  });
}
function filter_(name, fn) { return rows_(name).filter(fn); }
function find_(name, key, value) {
  var list = rows_(name);
  for (var i = 0; i < list.length; i++) if (String(list[i][key]) === String(value)) return list[i];
  return null;
}
function insert_(name, obj) {
  var line = SCHEMA[name].map(function (c) { return cell_(obj[c]); });
  sheet_(name).appendRow(line);
  return obj;
}
function update_(name, row, patch) {
  Object.keys(patch).forEach(function (k) { row[k] = patch[k]; });
  var line = SCHEMA[name].map(function (c) { return cell_(row[c]); });
  sheet_(name).getRange(row._row, 1, 1, line.length).setValues([line]);
  return row;
}
/** 条件に合う行を下から削除 */
function remove_(name, fn) {
  var hit = filter_(name, fn), sh = sheet_(name);
  for (var i = hit.length - 1; i >= 0; i--) sh.deleteRow(hit[i]._row);
  return hit;
}

function id_(prefix) { return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 20); }
function now_() { return new Date().toISOString(); }
function isTrue_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }
function str_(v, max) { return String(v === null || v === undefined ? '' : v).replace(/\u0000/g, '').trim().slice(0, max || 200); }
function num_(v, min, max) {
  var n = Number(v);
  if (!isFinite(n)) n = 0;
  return Math.min(max, Math.max(min, n));
}
function json_(text, fallback) { try { return JSON.parse(text); } catch (e) { return fallback; } }

function audit_(userId, action, result, detail) {
  try { insert_('AuditLogs', { at: now_(), userId: userId || '', action: action, result: result, detail: str_(detail, 500) }); }
  catch (e) { console.error('AuditLogs に書けませんでした: ' + e.message); }
}

/** 回数制限。上限を超えたら false */
function allow_(key, limit, seconds) {
  var c = CacheService.getScriptCache(), k = 'rl_' + digest_(key).slice(0, 40);
  var n = Number(c.get(k) || 0) + 1;
  c.put(k, String(n), seconds);
  return n <= limit;
}

/** 最初に1回、エディタから実行する */
function setup() {
  var P = PropertiesService.getScriptProperties();
  if (!P.getProperty('PASSWORD_PEPPER')) P.setProperty('PASSWORD_PEPPER', Utilities.getUuid() + Utilities.getUuid());
  if (!P.getProperty('SPREADSHEET_ID')) {
    P.setProperty('SPREADSHEET_ID', SpreadsheetApp.create('nenkin-ikou-sim データ').getId());
    console.log('スプレッドシートを新しく作りました');
  }
  _ss = null;
  var ss = ss_();
  Object.keys(SCHEMA).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange(1, 1, 1, SCHEMA[name].length).setValues([SCHEMA[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  if (!P.getProperty('DRIVE_FOLDER_ID')) P.setProperty('DRIVE_FOLDER_ID', DriveApp.createFolder('nenkin-ikou-sim ファイル').getId());
  MailApp.getRemainingDailyQuota();
  console.log('setup が完了しました。スプレッドシート: ' + ss.getUrl());
}

/** 設定の確認。キーの中身は表示しない */
function checkSettings() {
  ['SPREADSHEET_ID', 'ADMIN_EMAILS', 'APP_URL', 'DRIVE_FOLDER_ID', 'PASSWORD_PEPPER', 'GEMINI_API_KEY_1', 'GEMINI_API_KEY_2', 'GEMINI_API_KEY_3']
    .forEach(function (k) { console.log((prop_(k, '') ? '○ 設定済み ' : '× 未設定   ') + k); });
  geminiKeys_().forEach(function (k) {
    ['helium', 'neon', 'carbon'].forEach(function (m) {
      var r = geminiFetch_(k.key, { model: models_(m)[0], store: false, input: 'OKとだけ返してください。', generation_config: { thinking_level: 'low' } });
      console.log(k.rank + ' / ' + models_(m)[0] + ' : ' + (r.code === 200 ? '使えます' : '使えません（' + r.code + '）'));
    });
  });
}
