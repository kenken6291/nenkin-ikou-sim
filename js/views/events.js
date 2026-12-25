/** 予定・旅行タブ：手入力、写真、音声からの登録 */
import { h, clear, field, number, select, busy, toast, ask, modal, yen, man, dateText, download } from '../ui.js?v=1.2.0';
import { state, ensureSaved, refreshSummary } from '../state.js?v=1.2.0';
import { api } from '../api.js?v=1.2.0';
import { voicePanel } from '../speech.js?v=1.2.0';

/** スマホ写真を送りやすい大きさのJPEGにする（位置情報なども消える） */
export async function shrink(file, max = 1600) {
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error('この写真は読み込めませんでした。JPEGかPNGの写真を選んでください。'); }
  const r = Math.min(1, max / Math.max(img.width, img.height));
  const c = h('canvas', { width: Math.round(img.width * r), height: Math.round(img.height * r) });
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.85);
  return { mime: 'image/jpeg', data: url.split(',')[1], url };
}

export function eventsView(root, { readonly, shareToken } = {}) {
  const list = h('div');
  const today = new Date().toLocaleDateString('sv-SE');

  function draw() {
    const evs = [...state.events].sort((a, b) => (a.date < b.date ? -1 : 1));
    const years = {};
    evs.forEach((e) => (years[e.date.slice(0, 4)] ||= []).push(e));
    clear(list, evs.length ? Object.entries(years).map(([y, es]) => {
      const b = state.result?.years.find((v) => v.y === +y);
      const total = es.filter((e) => e.category === 'travel').reduce((t, e) => t + e.budget, 0);
      return h('section', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, `${y}年`), b ? h('p', { class: total > b.travel ? 'over' : '' }, total > b.travel ? `旅行予算 ${man(b.travel)} を ${man(total - b.travel)} 超えています` : `旅行予算 ${man(b.travel)}、残り ${man(b.travel - total)}`) : h('p', {}, '試算の期間外です')),
        h('ul', { class: 'list' }, es.map((e) => h('li', {}, h('div', {}, h('b', {}, e.title), h('small', {}, [dateText(e.date) + (e.endDate ? `〜${dateText(e.endDate)}` : ''), e.place, e.budget ? yen(e.budget) : '', e.category === 'other' ? '旅行以外' : ''].filter(Boolean).join('　')), e.memo ? h('small', { class: 'pre' }, e.memo) : null),
          e.hasPhoto ? h('button', { type: 'button', class: 'text', onclick: busy(async () => { const f = await api('photo.get', { eventId: e.eventId, shareToken }); modal(e.title, h('img', { class: 'photo', src: `data:${f.mime};base64,${f.data}`, alt: `${e.title}の写真` })); }) }, '写真') : null,
          /^https:\/\//.test(e.linkUrl || '') ? h('a', { href: e.linkUrl, target: '_blank', rel: 'noopener noreferrer' }, 'リンク') : null,
          readonly ? null : h('button', { type: 'button', class: 'sub', onclick: () => edit(e) }, '直す')))));
    }) : h('p', { class: 'empty' }, readonly ? '予定はありません。' : 'まだ予定はありません。旅行や大きな買い物を入れると、その年の予算と比べられます。'));
  }

  /** 登録・修正。写真は選んだときだけDriveへ保存する */
  function edit(init, { photo, onSaved } = {}) {
    const e = { title: '', date: today, endDate: '', place: '', budget: 0, category: 'travel', memo: '', linkUrl: '', lat: null, lng: null, source: 'manual', ...init };
    let pic = photo || null, keepPic = !!photo;
    const pos = h('small', {});
    const showPos = () => { pos.textContent = e.lat !== null ? `地図の位置あり（${(+e.lat).toFixed(4)}, ${(+e.lng).toFixed(4)}）` : '地図の位置はまだありません。空撮のルート作りに使います。'; };
    showPos();
    const place = h('input', { value: e.place, maxlength: 120, oninput: (x) => { e.place = x.target.value; } });
    const prev = h('div');
    const showPic = () => clear(prev, pic ? [h('img', { class: 'photo small', src: pic.url, alt: '選んだ写真' }), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: keepPic, onchange: (x) => { keepPic = x.target.checked; } }), 'この写真もGoogle Driveに保存する')] : null);
    showPic();
    const d = modal(e.eventId ? '予定を直す' : '予定を登録', h('form', { onsubmit: busy(async () => {
      const sim = await ensureSaved();
      const r = await api('event.save', { simId: sim.simId, event: e, photo: pic && keepPic ? { mime: pic.mime, data: pic.data } : undefined });
      const i = state.events.findIndex((x) => x.eventId === r.event.eventId);
      if (i >= 0) state.events[i] = r.event; else state.events.push(r.event);
      d.close(); await refreshSummary(); draw(); toast('登録しました'); onSaved?.();
    }) },
    field('題名', h('input', { value: e.title, required: true, maxlength: 80, oninput: (x) => { e.title = x.target.value; } })),
    h('div', { class: 'grid2' }, field('日付', h('input', { type: 'date', required: true, value: e.date, onchange: (x) => { e.date = x.target.value; } }), e.date ? '' : '読み取れなかったので入れてください'), field('終わりの日（任意）', h('input', { type: 'date', value: e.endDate, onchange: (x) => { e.endDate = x.target.value; } })),
      field('費用', number(e.budget, (v) => { e.budget = v; }, { unit: '円' })), field('種類', select(e.category, [['travel', '旅行・外出'], ['other', 'それ以外']], (v) => { e.category = v; }), '旅行・外出は旅行予算と比べ、それ以外は貯蓄から引きます')),
    field('場所', place), h('div', { class: 'row' }, h('button', { type: 'button', class: 'sub', onclick: busy(async () => { const g = await api('geocode', { place: e.place }); e.lat = g.lat; e.lng = g.lng; showPos(); toast(g.address); }) }, '場所から地図の位置を調べる'), pos),
    field('メモ', h('textarea', { rows: 3, maxlength: 1000, value: e.memo, oninput: (x) => { e.memo = x.target.value; } })),
    field('リンク（Google Driveや予約ページ）', h('input', { type: 'url', value: e.linkUrl, placeholder: 'https://', oninput: (x) => { e.linkUrl = x.target.value; } })),
    field('写真', h('input', { type: 'file', accept: 'image/*', onchange: busy(async (x) => { if (x.target.files[0]) { pic = await shrink(x.target.files[0]); keepPic = true; showPic(); } }) })), prev,
    h('div', { class: 'row between' }, e.eventId ? h('button', { type: 'button', class: 'text danger-text', onclick: busy(async () => {
      if (!(await ask('予定を削除しますか', `「${e.title}」と写真を削除します。`, '削除する', true))) return;
      await api('event.delete', { eventId: e.eventId }); state.events = state.events.filter((x) => x.eventId !== e.eventId); d.close(); await refreshSummary(); draw();
    }) }, '削除') : h('span'), h('button', { class: 'main' }, '登録する'))));
  }

  /** AIが読み取った結果を確かめてから登録する */
  function review(found, photo, source) {
    if (!found.length) { toast('予定は見つかりませんでした。', true); return; }
    if (found.length === 1) { edit({ ...found[0], source }, { photo }); return; }
    const d = modal(`${found.length}件の予定が見つかりました`, [h('p', {}, '内容を確かめながら、1件ずつ登録してください。'), h('ul', { class: 'list' }, found.map((f, i) => {
      const li = h('li', {}, h('div', {}, h('b', {}, f.title), h('small', {}, [dateText(f.date) || '日付なし', f.place, f.budget ? yen(f.budget) : ''].filter(Boolean).join('　'))), h('button', { type: 'button', class: 'main', onclick: () => edit({ ...f, source }, { photo: i ? null : photo, onSaved: () => { li.remove(); if (!d.querySelector('li')) d.close(); } }) }, '確かめて登録'));
      return li;
    }))]);
  }

  const addArea = readonly ? null : h('section', { class: 'card' }, h('h2', {}, '予定を登録する'),
    h('div', { class: 'row' },
      h('label', { class: 'button main' }, '写真から読み取る', h('input', { type: 'file', accept: 'image/*', class: 'sr', onchange: busy(async (e) => {
        const f = e.target.files[0]; if (!f) return;
        const pic = await shrink(f); e.target.value = ''; toast('写真を読み取っています…');
        const r = await api('ai.extract', { image: { mime: pic.mime, data: pic.data } }); review(r.events, pic, 'photo');
      }) })),
      h('button', { type: 'button', class: 'sub', onclick: () => edit({}) }, '自分で入力する')),
    h('p', { class: 'hint' }, 'パンフレット、予約票、手書きのメモを撮ると、日付・題名・費用・場所を読み取ります。'),
    voicePanel({ placeholder: '例：来年の5月10日から2泊で金沢、費用は8万円くらい', actions: [{ label: '予定として読み取る', main: true, run: async (t) => { const r = await api('ai.extract', { text: t }); review(r.events, null, 'voice'); return r.events.length > 0; } }] }));
  clear(root, addArea, list);
  draw();
}

/** 位置のある予定を日付順につないだKML（Google Earth / Earth Studio で読み込める） */
export function exportKml() {
  const pts = state.events.filter((e) => e.lat !== null && e.lat !== undefined).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!pts.length) { toast('地図の位置がある予定がありません。予定の「場所から地図の位置を調べる」を使ってください。', true); return; }
  const x = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const co = (e) => `${e.lng},${e.lat},0`;
  download('旅のルート.kml', `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(state.title)}</name>\n${pts.map((e) => `<Placemark><name>${x(e.title)}</name><description>${x(`${e.date} ${e.place}`)}</description><Point><coordinates>${co(e)}</coordinates></Point></Placemark>`).join('\n')}\n${pts.length > 1 ? `<Placemark><name>ルート</name><LineString><tessellate>1</tessellate><coordinates>${pts.map(co).join(' ')}</coordinates></LineString></Placemark>` : ''}\n</Document></kml>`, 'application/vnd.google-earth.kml+xml');
}
