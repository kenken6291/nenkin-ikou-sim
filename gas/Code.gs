/**
 * Code.gs — WebアプリAPIの入口
 * 画面からは { action, token, data } をPOSTします（Content-Type: text/plain）。
 *   open  だれでも / temp  仮パスワードのままでも可 / user  会員 / admin  管理者
 */
// ファイルの並び順に左右されないよう、呼ばれたときに組み立てる
function routes_() { return {
  'register': [register_, 'open', true],
  'login': [login_, 'open', true],
  'requestReset': [requestReset_, 'open', true],
  'shared.get': [sharedGet_, 'open'],
  'photo.get': [photoGet_, 'open'],

  'me': [function (d, u) { return { me: publicMe_(u) }; }, 'temp'],
  'logout': [logout_, 'temp', true],
  'changePassword': [changePassword_, 'temp', true],

  'profile.update': [updateProfile_, 'user', true],
  'account.delete': [deleteAccount_, 'user', true],
  'sim.list': [simList_, 'user'],
  'sim.get': [simGet_, 'user'],
  'sim.save': [simSave_, 'user', true],
  'sim.delete': [simDelete_, 'user', true],
  'sim.visibility': [setVisibility_, 'user', true],
  'event.save': [eventSave_, 'user', true],
  'event.delete': [eventDelete_, 'user', true],
  'media.save': [mediaSave_, 'user', true],
  'media.delete': [mediaDelete_, 'user', true],
  'file.export': [fileExport_, 'user', true],
  'file.list': [fileList_, 'user'],
  'file.get': [fileGet_, 'user'],
  'file.delete': [fileDelete_, 'user', true],
  'share.state': [shareState_, 'user'],
  'share.toggle': [shareToggle_, 'user', true],
  'contact.add': [contactAdd_, 'user', true],
  'contact.remove': [contactRemove_, 'user', true],
  'shared.list': [sharedList_, 'user'],
  'geocode': [geocode_, 'user'],
  'ai.chat': [aiChat_, 'user'],
  'ai.summary': [aiSummary_, 'user'],
  'ai.extract': [aiExtract_, 'user'],
  'tts': [tts_, 'user'],

  'admin.users': [adminUsers_, 'admin'],
  'admin.update': [adminUpdate_, 'admin', true]
}; }

function doGet() { return out_({ ok: true, data: { app: CONFIG.APP_NAME, version: CONFIG.API_VERSION } }); }

function doPost(e) {
  var action = '', lock = null;
  try {
    var req = json_(e && e.postData ? e.postData.contents : '', null);
    if (!req) fail_('INPUT', '通信の内容を読み取れませんでした。');
    action = String(req.action || '');
    var routes = routes_();
    var route = Object.prototype.hasOwnProperty.call(routes, action) ? routes[action] : null;
    if (!route) fail_('INPUT', 'この操作には対応していません。');
    var token = String(req.token || ''), data = req.data || {};
    if (route[2]) {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(20000)) { lock = null; fail_('RETRY', '混み合っています。少し待ってからお試しください。'); }
    }
    var user = null;
    if (route[1] !== 'open') {
      user = session_(token);
      if (route[1] !== 'temp' && isTrue_(user.mustChange)) fail_('MUST_CHANGE', '先に新しいパスワードを決めてください。');
      if (route[1] === 'admin' && !isAdmin_(user)) fail_('FORBIDDEN', 'この操作はできません。');
    }
    var result = route[0](data, user, token);
    if (lock) SpreadsheetApp.flush();
    return out_({ ok: true, data: result || {} });
  } catch (err) {
    if (err instanceof AppError) return out_({ ok: false, error: { code: err.code, message: err.message } });
    console.error(action + ': ' + (err && err.stack ? err.stack : err));
    return out_({ ok: false, error: { code: 'SERVER', message: 'サーバーで問題が起きました。もう一度お試しください。' } });
  } finally {
    if (lock) lock.releaseLock();
  }
}

function out_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
