/**
 * Auth.gs — 会員登録・ログイン・パスワード
 */
function digest_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8));
}

/** ソルト＋ペッパー付き HMAC-SHA256 を繰り返す */
function hashPassword_(password, salt) {
  var pepper = prop_('PASSWORD_PEPPER', '');
  if (!pepper) fail_('SETUP', 'サーバーの初期設定がまだです。管理者が setup を実行してください。');
  var v = salt + '|' + password;
  for (var i = 0; i < CONFIG.HASH_ROUNDS; i++) {
    v = Utilities.base64Encode(Utilities.computeHmacSha256Signature(v, pepper, Utilities.Charset.UTF_8));
  }
  return v;
}
function same_(a, b) {
  a = String(a); b = String(b);
  if (!a || !b || a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function randomText_(len, chars) {
  var out = '';
  while (out.length < len) {
    var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid());
    for (var i = 0; i < bytes.length && out.length < len; i++) {
      var b = bytes[i] & 255;
      if (b < 256 - (256 % chars.length)) out += chars.charAt(b % chars.length);
    }
  }
  return out;
}
// 0とO、1とlなど見間違えやすい字は使わない
function tempPassword_() { return randomText_(10, 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'); }
function memberCode_() {
  for (var i = 0; i < 20; i++) {
    var c = randomText_(8, 'ABCDEFGHJKMNPQRSTUVWXYZ23456789');
    if (!find_('Users', 'memberCode', c)) return c;
  }
  return fail_('RETRY', 'もう一度お試しください。');
}
function email_(v) {
  var e = str_(v, 200).toLowerCase();
  if (!/^[^\s@,;<>"']+@[^\s@,;<>"']+\.[^\s@,;<>"']+$/.test(e)) fail_('INPUT', 'メールアドレスの形を確認してください。');
  return e;
}
function checkNewPassword_(pw) {
  pw = String(pw || '');
  if (pw.length < 8 || pw.length > 100) fail_('INPUT', 'パスワードは8文字以上にしてください。');
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) fail_('INPUT', 'パスワードには英字と数字を両方入れてください。');
  return pw;
}

/** 管理者かどうか。メールで本人確認が済んだ人だけを管理者とみなす */
function isAdmin_(u) {
  if (!isTrue_(u.emailVerified)) return false;
  return prop_('ADMIN_EMAILS', '').toLowerCase().split(/[,\s]+/).filter(String).indexOf(String(u.email).toLowerCase()) >= 0;
}
function canCarbon_(u) { return isAdmin_(u) || isTrue_(u.carbon) || prop_('CARBON_FOR_ALL', '') === 'true'; }

/** 画面へ返してよい本人の情報だけ */
function publicMe_(u) {
  return {
    userId: u.userId, memberCode: u.memberCode, nickname: u.nickname, email: u.email,
    mustChange: isTrue_(u.mustChange), isAdmin: isAdmin_(u), canCarbon: canCarbon_(u), settings: json_(u.settingsJson, {}) || {}
  };
}

function sendTemp_(email, nickname, temp) {
  var url = prop_('APP_URL', '');
  MailApp.sendEmail({
    to: email, name: CONFIG.APP_NAME, subject: '【移行シミュレーター】仮パスワードのお知らせ',
    body: nickname + ' 様\n\n仮パスワードをお送りします。\n\n  ' + temp + '\n\n有効期限は' + CONFIG.TEMP_PASSWORD_HOURS +
      '時間です。ログインすると、新しいパスワードを決める画面になります。\n' + (url ? '\n' + url + '\n' : '') +
      '\n心当たりがない場合は、このメールを破棄してください。\nこのメールは送信専用です。'
  });
}

function register_(d) {
  var a = d.agree || {};
  if (!(a.notice === true && a.disclaimer === true && a.ownRisk === true && a.disputes === true)) fail_('AGREE', '4つの項目すべてに同意が必要です。');
  if (!allow_('register', 40, 3600)) fail_('LIMIT', '登録が混み合っています。1時間ほどあけてお試しください。');
  var email = email_(d.email), nickname = str_(d.nickname, 20);
  if (!nickname) fail_('INPUT', 'ニックネームを入力してください。');
  if (find_('Users', 'email', email)) fail_('EXISTS', 'このメールアドレスは登録済みです。パスワードを忘れた場合は再発行してください。');
  var temp = tempPassword_(), salt = Utilities.getUuid();
  var u = insert_('Users', {
    userId: id_('u_'), memberCode: memberCode_(), email: email, nickname: nickname, passHash: '', salt: salt,
    tempHash: hashPassword_(temp, salt), tempExpires: new Date(Date.now() + CONFIG.TEMP_PASSWORD_HOURS * 3600000).toISOString(),
    tempByMail: false, mustChange: true, emailVerified: false, status: 'active', carbon: false,
    agreedAt: now_(), termsVersion: CONFIG.TERMS_VERSION, settingsJson: '{}', createdAt: now_(), lastLoginAt: ''
  });
  audit_(u.userId, 'register', 'ok', '');
  return { tempPassword: temp, hours: CONFIG.TEMP_PASSWORD_HOURS };
}

function login_(d) {
  var email = email_(d.email), pw = String(d.password || '');
  var bad = 'メールアドレスかパスワードが違います。';
  if (!allow_('login|' + email, 8, 900)) fail_('LOCK', '続けて間違えたため、15分ほどログインを止めています。');
  var u = find_('Users', 'email', email);
  if (!u) { hashPassword_(pw, 'dummy'); fail_('LOGIN', bad); }
  var h = hashPassword_(pw, u.salt);
  var byTemp = same_(h, u.tempHash) && new Date(u.tempExpires).getTime() > Date.now();
  if (!byTemp && !same_(h, u.passHash)) {
    audit_(u.userId, 'login', 'ng', '');
    fail_('LOGIN', same_(h, u.tempHash) ? '仮パスワードの期限が切れています。再発行してください。' : bad);
  }
  if (u.status !== 'active') fail_('STOPPED', 'このアカウントは利用を停止しています。');
  var patch = { lastLoginAt: now_() };
  if (byTemp) {
    patch.mustChange = true;
    if (isTrue_(u.tempByMail)) {
      // メールを受け取れる本人だと確認できた。以前のパスワードとログインは無効にする
      patch.emailVerified = true; patch.passHash = '';
      dropSessions_(u.userId, '');
    }
  }
  update_('Users', u, patch);
  CacheService.getScriptCache().remove('rl_' + digest_('login|' + email).slice(0, 40));
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  var ms = d.keep ? CONFIG.SESSION_DAYS * 86400000 : CONFIG.SESSION_HOURS_SHORT * 3600000;
  remove_('Sessions', function (s) { return new Date(s.expiresAt).getTime() < Date.now(); });
  insert_('Sessions', { tokenHash: digest_(token), userId: u.userId, expiresAt: new Date(Date.now() + ms).toISOString(), createdAt: now_() });
  audit_(u.userId, 'login', 'ok', byTemp ? 'temp' : '');
  return { token: token, me: publicMe_(u) };
}

/** 登録の有無が分からないよう、いつも同じ返事をする */
function requestReset_(d) {
  var email = email_(d.email);
  var ok = allow_('reset|' + email, 3, 3600) && allow_('reset', 60, 3600);
  var u = ok ? find_('Users', 'email', email) : null;
  if (u && u.status === 'active') {
    var temp = tempPassword_();
    update_('Users', u, {
      tempHash: hashPassword_(temp, u.salt), tempByMail: true, mustChange: true,
      tempExpires: new Date(Date.now() + CONFIG.TEMP_PASSWORD_HOURS * 3600000).toISOString()
    });
    try { sendTemp_(email, u.nickname, temp); audit_(u.userId, 'reset', 'ok', ''); }
    catch (e) { console.error('メール送信に失敗: ' + e.message); audit_(u.userId, 'reset', 'ng', 'mail'); }
  }
  return { message: '登録があるメールアドレスなら、仮パスワードを送りました。届かないときは迷惑メールも確認してください。' };
}

function session_(token) {
  if (!token) fail_('AUTH', 'ログインしてください。');
  var s = find_('Sessions', 'tokenHash', digest_(token));
  if (!s || new Date(s.expiresAt).getTime() < Date.now()) fail_('AUTH', 'ログインの期限が切れました。もう一度ログインしてください。');
  var u = find_('Users', 'userId', s.userId);
  if (!u || u.status !== 'active') fail_('AUTH', 'ログインしてください。');
  return u;
}
function dropSessions_(userId, exceptToken) {
  var keep = exceptToken ? digest_(exceptToken) : '';
  remove_('Sessions', function (s) { return s.userId === userId && s.tokenHash !== keep; });
}
function logout_(d, u, token) {
  var h = digest_(token);
  remove_('Sessions', function (s) { return s.tokenHash === h; });
  return {};
}
function changePassword_(d, u, token) {
  if (!allow_('chpw|' + u.userId, 10, 900)) fail_('LOCK', '続けて間違えたため、15分ほどお待ちください。');
  var h = hashPassword_(String(d.current || ''), u.salt);
  var tempOk = same_(h, u.tempHash) && new Date(u.tempExpires).getTime() > Date.now();
  if (!same_(h, u.passHash) && !tempOk) fail_('LOGIN', '今のパスワードが違います。');
  var pw = checkNewPassword_(d.next);
  if (pw === String(d.current)) fail_('INPUT', '今と違うパスワードにしてください。');
  var salt = Utilities.getUuid();
  update_('Users', u, { salt: salt, passHash: hashPassword_(pw, salt), tempHash: '', tempExpires: '', tempByMail: false, mustChange: false });
  dropSessions_(u.userId, token);
  audit_(u.userId, 'changePassword', 'ok', '');
  return { me: publicMe_(u) };
}
function updateProfile_(d, u) {
  var patch = {};
  if (d.nickname !== undefined) {
    patch.nickname = str_(d.nickname, 20);
    if (!patch.nickname) fail_('INPUT', 'ニックネームを入力してください。');
  }
  if (d.settings) {
    var s = d.settings;
    patch.settingsJson = JSON.stringify({
      mode: ['auto', 'helium', 'neon', 'carbon'].indexOf(s.mode) >= 0 ? s.mode : 'auto',
      thinking: ['low', 'standard', 'high'].indexOf(s.thinking) >= 0 ? s.thinking : 'low'
    });
  }
  update_('Users', u, patch);
  return { me: publicMe_(u) };
}
function deleteAccount_(d, u) {
  if (!allow_('del|' + u.userId, 5, 900)) fail_('LOCK', '15分ほどお待ちください。');
  if (!same_(hashPassword_(String(d.password || ''), u.salt), u.passHash)) fail_('LOGIN', 'パスワードが違います。');
  filter_('Files', function (f) { return f.ownerId === u.userId; }).forEach(function (f) { trashFile_(f.fileId); });
  ['Simulations', 'Events', 'Media', 'Files'].forEach(function (n) { remove_(n, function (r) { return r.ownerId === u.userId; }); });
  ['Shares', 'Contacts'].forEach(function (n) { remove_(n, function (r) { return r.ownerId === u.userId || r.targetUserId === u.userId; }); });
  dropSessions_(u.userId, '');
  remove_('Users', function (r) { return r.userId === u.userId; });
  audit_(u.userId, 'deleteAccount', 'ok', '');
  return {};
}

// ---- 管理者（メールアドレスは返さない）
function adminUsers_() {
  return { users: rows_('Users').map(function (x) {
    return { userId: x.userId, nickname: x.nickname, memberCode: x.memberCode, status: x.status, carbon: isTrue_(x.carbon), createdAt: x.createdAt, lastLoginAt: x.lastLoginAt, isAdmin: isAdmin_(x) };
  }) };
}
function adminUpdate_(d, u) {
  var t = find_('Users', 'userId', d.userId);
  if (!t) fail_('NOT_FOUND', '会員が見つかりません。');
  var patch = {};
  if (typeof d.carbon === 'boolean') patch.carbon = d.carbon;
  if (d.status === 'active' || d.status === 'stopped') {
    if (t.userId === u.userId) fail_('INPUT', '自分自身は停止できません。');
    patch.status = d.status;
    if (d.status === 'stopped') dropSessions_(t.userId, '');
  }
  update_('Users', t, patch);
  audit_(u.userId, 'admin.update', 'ok', t.userId + ' ' + JSON.stringify(patch));
  return adminUsers_();
}
