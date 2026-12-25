/**
 * Simulations.gs — 試算・イベント・映像・ファイル
 */
function ownSim_(simId, u) {
  var s = find_('Simulations', 'simId', simId);
  if (!s || s.ownerId !== u.userId) fail_('NOT_FOUND', '試算が見つかりません。');
  return s;
}
function simHead_(s) {
  return { simId: s.simId, title: s.title, visibility: s.visibility, shareDetail: s.shareDetail, shareToken: s.shareToken, updatedAt: s.updatedAt };
}
function eventOut_(e) {
  return {
    eventId: e.eventId, simId: e.simId, date: e.date, endDate: e.endDate, title: e.title, place: e.place,
    lat: e.lat === '' ? null : Number(e.lat), lng: e.lng === '' ? null : Number(e.lng), budget: Number(e.budget) || 0,
    category: e.category, memo: e.memo, hasPhoto: !!e.fileId, linkUrl: e.linkUrl, source: e.source
  };
}
function mediaOut_(m) { return { mediaId: m.mediaId, simId: m.simId, eventId: m.eventId, title: m.title, kind: m.kind, url: m.url, memo: m.memo }; }
function bySim_(name, simId) { return filter_(name, function (r) { return r.simId === simId; }); }

function simList_(d, u) {
  return { sims: filter_('Simulations', function (s) { return s.ownerId === u.userId; })
    .sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; }).map(simHead_) };
}
function simGet_(d, u) {
  var s = ownSim_(d.simId, u);
  return { sim: Object.assign(simHead_(s), { params: json_(s.paramsJson, {}) }), events: bySim_('Events', s.simId).map(eventOut_), media: bySim_('Media', s.simId).map(mediaOut_) };
}
function simSave_(d, u) {
  var title = str_(d.title, 60) || '無題の試算';
  var params = JSON.stringify(d.params || {}), summary = JSON.stringify(d.summary || {});
  if (params.length > 20000 || summary.length > 45000) fail_('TOO_LARGE', '保存する内容が大きすぎます。');
  if (d.simId) {
    var s = ownSim_(d.simId, u);
    return { sim: simHead_(update_('Simulations', s, { title: title, paramsJson: params, summaryJson: summary, updatedAt: now_() })) };
  }
  if (filter_('Simulations', function (x) { return x.ownerId === u.userId; }).length >= CONFIG.MAX_SIMS) fail_('LIMIT', '保存できる試算は' + CONFIG.MAX_SIMS + '件までです。');
  return { sim: simHead_(insert_('Simulations', {
    simId: id_('s_'), ownerId: u.userId, title: title, paramsJson: params, summaryJson: summary,
    visibility: 'private', shareDetail: 'summary', shareToken: Utilities.getUuid().replace(/-/g, ''), createdAt: now_(), updatedAt: now_()
  })) };
}
function simDelete_(d, u) {
  var s = ownSim_(d.simId, u), hit = function (r) { return r.simId === s.simId; };
  filter_('Files', hit).forEach(function (f) { trashFile_(f.fileId); });
  ['Events', 'Media', 'Files', 'Shares', 'Simulations'].forEach(function (n) { remove_(n, hit); });
  audit_(u.userId, 'sim.delete', 'ok', s.simId);
  return {};
}

// ---- イベント
function eventSave_(d, u) {
  var s = ownSim_(d.simId, u), e = d.event || {};
  var date = str_(e.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail_('INPUT', '日付を入力してください。');
  var link = str_(e.linkUrl, 500);
  if (link && !/^https:\/\//.test(link)) fail_('INPUT', 'リンクは https:// で始まるURLにしてください。');
  var end = /^\d{4}-\d{2}-\d{2}$/.test(e.endDate || '') && e.endDate >= date ? e.endDate : '';
  var hasPos = e.lat !== null && e.lat !== '' && e.lat !== undefined && e.lng !== null && e.lng !== '' && e.lng !== undefined;
  var patch = {
    date: date, endDate: end, title: str_(e.title, 80) || '（題名なし）', place: str_(e.place, 120),
    lat: hasPos ? num_(e.lat, -90, 90) : '', lng: hasPos ? num_(e.lng, -180, 180) : '',
    budget: Math.round(num_(e.budget, 0, 100000000)), category: e.category === 'other' ? 'other' : 'travel',
    memo: str_(e.memo, 1000), linkUrl: link, source: ['manual', 'photo', 'voice'].indexOf(e.source) >= 0 ? e.source : 'manual', updatedAt: now_()
  };
  var row = e.eventId ? find_('Events', 'eventId', e.eventId) : null;
  if (e.eventId && (!row || row.ownerId !== u.userId || row.simId !== s.simId)) fail_('NOT_FOUND', '予定が見つかりません。');
  if (d.photo && d.photo.data) {
    var f = saveFile_(u, s.simId, 'photo', 'event_' + date, d.photo.mime, Utilities.base64Decode(d.photo.data));
    if (row && row.fileId) dropFile_(row.fileId);
    patch.fileId = f.fileId;
  }
  if (row) return { event: eventOut_(update_('Events', row, patch)) };
  patch.eventId = id_('e_'); patch.ownerId = u.userId; patch.simId = s.simId; patch.createdAt = now_();
  return { event: eventOut_(insert_('Events', patch)) };
}
function eventDelete_(d, u) {
  remove_('Events', function (e) { return e.eventId === d.eventId && e.ownerId === u.userId; })
    .forEach(function (e) { if (e.fileId) dropFile_(e.fileId); });
  return {};
}

// ---- 空撮・映像（Google Earth Studio など）
function mediaSave_(d, u) {
  var s = ownSim_(d.simId, u), m = d.media || {}, url = str_(m.url, 500);
  if (!/^https:\/\//.test(url)) fail_('INPUT', 'https:// で始まるURLを入れてください。');
  var patch = {
    title: str_(m.title, 80) || '空撮', url: url, memo: str_(m.memo, 500), eventId: str_(m.eventId, 40), updatedAt: now_(),
    kind: ['video', 'frames', 'project'].indexOf(m.kind) >= 0 ? m.kind : 'video'
  };
  if (m.mediaId) {
    var row = find_('Media', 'mediaId', m.mediaId);
    if (!row || row.ownerId !== u.userId) fail_('NOT_FOUND', '映像が見つかりません。');
    return { media: mediaOut_(update_('Media', row, patch)) };
  }
  patch.mediaId = id_('m_'); patch.ownerId = u.userId; patch.simId = s.simId; patch.createdAt = now_();
  return { media: mediaOut_(insert_('Media', patch)) };
}
function mediaDelete_(d, u) {
  remove_('Media', function (m) { return m.mediaId === d.mediaId && m.ownerId === u.userId; });
  return {};
}
function geocode_(d, u) {
  var place = str_(d.place, 120);
  if (!place) fail_('INPUT', '場所を入力してください。');
  if (!allow_('geo|' + u.userId, 60, 21600)) fail_('LIMIT', '位置の検索が多すぎます。時間をあけてください。');
  var r = Maps.newGeocoder().setLanguage('ja').setRegion('jp').geocode(place);
  if (r.status !== 'OK' || !r.results.length) fail_('NOT_FOUND', '場所が見つかりませんでした。地名を詳しくしてみてください。');
  var g = r.results[0];
  return { lat: g.geometry.location.lat, lng: g.geometry.location.lng, address: g.formatted_address };
}

// ---- Drive（ファイルは非公開のまま、権限を確かめてサーバー経由で渡す）
function saveFile_(u, simId, kind, name, mime, bytes) {
  var ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'text/csv': '.csv', 'application/json': '.json' }[mime];
  if (!ext || (kind === 'photo') !== /^image\//.test(mime)) fail_('INPUT', 'この形式のファイルは保存できません。');
  if (bytes.length > CONFIG.MAX_PHOTO_BYTES) fail_('TOO_LARGE', 'ファイルが大きすぎます。');
  var root = DriveApp.getFolderById(prop_('DRIVE_FOLDER_ID', ''));
  var it = root.getFoldersByName(u.userId), folder = it.hasNext() ? it.next() : root.createFolder(u.userId);
  var fname = name.replace(/[\\\/:*?"<>|]/g, '_').slice(0, 80) + '_' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMMdd-HHmmss') + ext;
  var file = folder.createFile(Utilities.newBlob(bytes, mime, fname));
  return insert_('Files', { fileId: file.getId(), ownerId: u.userId, simId: simId, kind: kind, name: fname, mime: mime, size: bytes.length, createdAt: now_() });
}
function trashFile_(fileId) { try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { console.warn('ファイルを消せませんでした: ' + e.message); } }
function dropFile_(fileId) { trashFile_(fileId); remove_('Files', function (f) { return f.fileId === fileId; }); }
function fileData_(f) { return { name: f.name, mime: f.mime, data: Utilities.base64Encode(DriveApp.getFileById(f.fileId).getBlob().getBytes()) }; }
function fileOut_(f) { return { fileId: f.fileId, name: f.name, size: Number(f.size), createdAt: f.createdAt }; }

function fileExport_(d, u) {
  var s = ownSim_(d.simId, u), text = String(d.text || '');
  if (!text || text.length > 2000000) fail_('INPUT', '書き出す内容がありません。');
  var bytes = Utilities.newBlob('\uFEFF' + text).getBytes();
  return { file: fileOut_(saveFile_(u, s.simId, 'export', s.title, 'text/csv', bytes)) };
}
function fileList_(d, u) {
  return { files: filter_('Files', function (f) { return f.ownerId === u.userId && f.kind === 'export'; }).reverse().map(fileOut_) };
}
function fileGet_(d, u) {
  var f = find_('Files', 'fileId', d.fileId);
  if (!f || f.ownerId !== u.userId) fail_('NOT_FOUND', 'ファイルが見つかりません。');
  return fileData_(f);
}
function fileDelete_(d, u) {
  var f = find_('Files', 'fileId', d.fileId);
  if (!f || f.ownerId !== u.userId || f.kind !== 'export') fail_('NOT_FOUND', 'ファイルが見つかりません。');
  dropFile_(f.fileId);
  return fileList_(d, u);
}
