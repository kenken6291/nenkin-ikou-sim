/** 空撮タブ：Google Earth Studio の映像や連番素材を予定にひもづける */
import { h, clear, field, select, busy, toast, ask, modal, dateText } from '../ui.js?v=1.5.3';
import { state, ensureSaved } from '../state.js?v=1.5.3';
import { api } from '../api.js?v=1.5.3';
import { exportKml } from './events.js?v=1.5.3';

/** 埋め込んでよいURLだけをプレビューにする */
function preview(m) {
  let u; try { u = new URL(m.url); } catch { return null; }
  const frame = (src) => h('iframe', { src, title: m.title, loading: 'lazy', allow: 'fullscreen; encrypted-media; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' });
  if (u.hostname === 'drive.google.com') {
    const folder = /\/folders\/([\w-]+)/.exec(u.pathname);
    if (folder) return frame(`https://drive.google.com/embeddedfolderview?id=${folder[1]}#grid`);
    const id = /\/file\/d\/([\w-]+)/.exec(u.pathname)?.[1] || u.searchParams.get('id');
    return id && /^[\w-]+$/.test(id) ? frame(`https://drive.google.com/file/d/${id}/preview`) : null;
  }
  if (/^(www\.|m\.)?youtube\.com$|^youtu\.be$/.test(u.hostname)) {
    const id = u.hostname === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v') || /\/(?:shorts|embed)\/([\w-]+)/.exec(u.pathname)?.[1];
    return id && /^[\w-]+$/.test(id) ? frame(`https://www.youtube-nocookie.com/embed/${id}`) : null;
  }
  if (/\.(mp4|webm|mov)$/i.test(u.pathname)) return h('video', { src: u.href, controls: true, playsinline: true, preload: 'metadata' });
  if (/\.(jpe?g|png|webp)$/i.test(u.pathname)) return h('img', { src: u.href, alt: m.title, loading: 'lazy' });
  return null;
}
const KIND = { video: '動画', frames: '連番素材', project: 'Earth Studioのプロジェクト' };

export function mediaView(root, { readonly } = {}) {
  const grid = h('div', { class: 'media-grid' });
  const draw = () => clear(grid, state.media.length ? state.media.map((m) => {
    const ev = state.events.find((e) => e.eventId === m.eventId);
    return h('article', { class: 'card media' }, preview(m) || h('div', { class: 'noprev' }, KIND[m.kind]), h('h3', {}, m.title),
      h('p', {}, [KIND[m.kind], ev ? `${dateText(ev.date)} ${ev.title}` : ''].filter(Boolean).join('　')), m.memo ? h('p', { class: 'pre' }, m.memo) : null,
      h('div', { class: 'row' }, /^https:\/\//.test(m.url) ? h('a', { class: 'button sub', href: m.url, target: '_blank', rel: 'noopener noreferrer' }, '開く') : null, readonly ? null : h('button', { type: 'button', class: 'text', onclick: () => edit(m) }, '直す')));
  }) : h('p', { class: 'empty' }, readonly ? '空撮はありません。' : 'まだ空撮はありません。作った動画のURLを登録すると、ここで見られます。'));
  function edit(init) {
    const m = { title: '', kind: 'video', url: '', memo: '', eventId: '', ...init };
    const d = modal(m.mediaId ? '空撮を直す' : '空撮を登録', h('form', { onsubmit: busy(async () => {
      const sim = await ensureSaved(), r = await api('media.save', { simId: sim.simId, media: m });
      const i = state.media.findIndex((x) => x.mediaId === r.media.mediaId);
      if (i >= 0) state.media[i] = r.media; else state.media.push(r.media);
      d.close(); draw(); toast('登録しました');
    }) }, field('題名', h('input', { value: m.title, required: true, maxlength: 80, oninput: (e) => { m.title = e.target.value; } })),
    field('種類', select(m.kind, Object.entries(KIND), (v) => { m.kind = v; })),
    field('URL', h('input', { type: 'url', value: m.url, required: true, placeholder: 'https://', oninput: (e) => { m.url = e.target.value; } }), 'Google Driveの動画やフォルダ、YouTube、mp4のURLはその場で再生できます。Driveは「リンクを知っている全員」が見られる設定にしてください。'),
    field('予定とつなぐ', select(m.eventId, [['', 'つながない'], ...state.events.map((e) => [e.eventId, `${dateText(e.date)} ${e.title}`])], (v) => { m.eventId = v; })),
    field('メモ', h('textarea', { rows: 2, maxlength: 500, value: m.memo, oninput: (e) => { m.memo = e.target.value; } })),
    h('div', { class: 'row between' }, m.mediaId ? h('button', { type: 'button', class: 'text danger-text', onclick: busy(async () => { if (!(await ask('空撮の登録を削除しますか', '元の動画は消えません。', '削除する', true))) return; await api('media.delete', { mediaId: m.mediaId }); state.media = state.media.filter((x) => x.mediaId !== m.mediaId); d.close(); draw(); }) }, '削除') : h('span'), h('button', { class: 'main' }, '登録する'))));
  }
  clear(root, readonly ? null : h('section', { class: 'card' }, h('h2', {}, '旅の空撮を作って登録する'),
    h('ol', { class: 'steps' }, h('li', {}, '予定に地図の位置を入れて、ルートのファイル（KML）を書き出す'), h('li', {}, 'Google Earth Studioで新しいプロジェクトを作り、KMLを読み込んでカメラを動かす'), h('li', {}, '書き出した動画や連番画像をGoogle Driveに置き、URLをここに登録する')),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'main', onclick: () => edit({}) }, '空撮を登録'), h('button', { type: 'button', class: 'sub', onclick: exportKml }, 'ルートを書き出す（KML）'), h('a', { class: 'button sub', href: 'https://earth.google.com/studio/', target: '_blank', rel: 'noopener noreferrer' }, 'Google Earth Studioを開く')),
    h('p', { class: 'hint' }, 'Google Earth Studioはパソコン版のChromeで使います。映像には「Google Earth」のクレジットを残してください。')), grid);
  draw();
}
