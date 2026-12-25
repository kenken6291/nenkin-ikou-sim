/**
 * Shares.gs — 公開範囲と共有
 *   private   非公開（初期値）
 *   link      リンクを知っている人（会員登録していない人も）
 *   members   ログインした会員
 *   selected  選んだ会員だけ
 */
function setVisibility_(d, u) {
  var s = ownSim_(d.simId, u), patch = {};
  if (d.visibility !== undefined) {
    if (['private', 'link', 'members', 'selected'].indexOf(d.visibility) < 0) fail_('INPUT', '公開範囲を選んでください。');
    patch.visibility = d.visibility;
  }
  if (d.shareDetail !== undefined) patch.shareDetail = d.shareDetail === 'full' ? 'full' : 'summary';
  if (d.newLink) patch.shareToken = Utilities.getUuid().replace(/-/g, '');
  update_('Simulations', s, patch);
  audit_(u.userId, 'sim.visibility', 'ok', s.simId + ' ' + s.visibility + ' ' + s.shareDetail);
  return { sim: simHead_(s) };
}

// ---- 家族・友人の一覧
function contactRows_(u) {
  var users = {};
  rows_('Users').forEach(function (x) { users[x.userId] = x; });
  return filter_('Contacts', function (c) { return c.ownerId === u.userId && users[c.targetUserId]; }).map(function (c) {
    return { userId: c.targetUserId, label: c.label, nickname: users[c.targetUserId].nickname };
  });
}
function shareState_(d, u) {
  var on = {};
  filter_('Shares', function (x) { return x.ownerId === u.userId && isTrue_(x.active); }).forEach(function (x) { (on[x.simId] = on[x.simId] || []).push(x.targetUserId); });
  return { contacts: contactRows_(u), shares: on, sims: simList_(d, u).sims };
}
function contactAdd_(d, u) {
  if (!allow_('contact|' + u.userId, 20, 3600)) fail_('LIMIT', '続けて間違えたため、1時間ほどお待ちください。');
  var code = str_(d.memberCode, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
  var t = code ? find_('Users', 'memberCode', code) : null;
  if (!t || t.status !== 'active') fail_('NOT_FOUND', 'その会員番号は見つかりません。相手の画面の番号を確認してください。');
  if (t.userId === u.userId) fail_('INPUT', '自分の会員番号は追加できません。');
  if (!filter_('Contacts', function (c) { return c.ownerId === u.userId && c.targetUserId === t.userId; }).length) {
    insert_('Contacts', { contactId: id_('c_'), ownerId: u.userId, targetUserId: t.userId, label: str_(d.label, 20), createdAt: now_() });
  }
  return shareState_(d, u);
}
function contactRemove_(d, u) {
  var hit = function (r) { return r.ownerId === u.userId && r.targetUserId === d.userId; };
  remove_('Shares', hit); remove_('Contacts', hit);
  return shareState_(d, u);
}
/** 1回押すごとに、その人への公開を切り替える */
function shareToggle_(d, u) {
  var s = ownSim_(d.simId, u);
  var known = filter_('Contacts', function (c) { return c.ownerId === u.userId && c.targetUserId === d.userId; }).length;
  if (!known) fail_('INPUT', '先に家族・友人の一覧へ追加してください。');
  var row = filter_('Shares', function (x) { return x.simId === s.simId && x.targetUserId === d.userId; })[0];
  var on = d.active === true;
  if (row) update_('Shares', row, { active: on, updatedAt: now_() });
  else insert_('Shares', { shareId: id_('h_'), ownerId: u.userId, simId: s.simId, targetUserId: d.userId, active: on, updatedAt: now_() });
  // 非公開のまま人を選んだら「選んだ会員だけ」に変える
  if (on && s.visibility === 'private') update_('Simulations', s, { visibility: 'selected' });
  audit_(u.userId, 'share.toggle', 'ok', s.simId + ' → ' + d.userId + ' ' + on);
  return shareState_(d, u);
}

// ---- 見る側
function canView_(s, u) {
  if (s.visibility === 'link') return true;
  if (!u) return false;
  if (s.ownerId === u.userId || s.visibility === 'members') return true;
  return s.visibility === 'selected' && filter_('Shares', function (x) { return x.simId === s.simId && x.targetUserId === u.userId && isTrue_(x.active); }).length > 0;
}
function viewer_(token) {
  if (!token) return null;
  try { var u = session_(token); return isTrue_(u.mustChange) ? null : u; } catch (e) { return null; }
}
function sharedSim_(d, token) {
  var u = viewer_(token);
  var s = d.shareToken ? find_('Simulations', 'shareToken', str_(d.shareToken, 64)) : null;
  // 存在するかどうかも伝えない
  if (!s || !canView_(s, u)) fail_(u ? 'NOT_FOUND' : 'AUTH_VIEW', u ? 'この試算は見られません。公開が終わったか、公開相手に入っていません。' : 'この試算を見るにはログインが必要か、公開が終わっています。');
  return s;
}
function sharedGet_(d, u0, token) {
  var s = sharedSim_(d, token), owner = find_('Users', 'userId', s.ownerId), full = s.shareDetail === 'full';
  var out = { title: s.title, owner: owner ? owner.nickname : '', updatedAt: s.updatedAt, detail: full ? 'full' : 'summary', summary: json_(s.summaryJson, {}) };
  var events = bySim_('Events', s.simId).map(eventOut_);
  if (full) out.params = json_(s.paramsJson, {});
  // 概要だけの共有では、メモ・写真・リンクを渡さない
  out.events = full ? events : events.map(function (e) { return { eventId: e.eventId, date: e.date, endDate: e.endDate, title: e.title, place: e.place, budget: e.budget, category: e.category, hasPhoto: false }; });
  out.media = bySim_('Media', s.simId).map(mediaOut_);
  return out;
}
function sharedList_(d, u) {
  var names = {};
  rows_('Users').forEach(function (x) { names[x.userId] = x.nickname; });
  var mine = {};
  filter_('Shares', function (x) { return x.targetUserId === u.userId && isTrue_(x.active); }).forEach(function (x) { mine[x.simId] = true; });
  return { sims: filter_('Simulations', function (s) {
    return s.ownerId !== u.userId && (s.visibility === 'members' || (s.visibility === 'selected' && mine[s.simId]));
  }).map(function (s) { return { title: s.title, owner: names[s.ownerId] || '', shareToken: s.shareToken, visibility: s.visibility, updatedAt: s.updatedAt }; })
    .sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; }) };
}
function photoGet_(d, u0, token) {
  var e = find_('Events', 'eventId', d.eventId);
  if (!e || !e.fileId) fail_('NOT_FOUND', '写真がありません。');
  var s = find_('Simulations', 'simId', e.simId), u = viewer_(token);
  if (!s || !(u && s.ownerId === u.userId) && !(s.shareDetail === 'full' && d.shareToken && same_(s.shareToken, d.shareToken) && canView_(s, u))) fail_('NOT_FOUND', '写真がありません。');
  var f = find_('Files', 'fileId', e.fileId);
  if (!f) fail_('NOT_FOUND', '写真がありません。');
  return fileData_(f);
}
