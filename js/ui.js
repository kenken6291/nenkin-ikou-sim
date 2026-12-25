/** 画面部品。文字は必ず textContent で入れるので、入力内容がHTMLとして動くことはない */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'required' || k === 'open' || k === 'hidden') el[k] = !!v;
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  if (tag === 'select' && attrs && attrs.value !== undefined) el.value = attrs.value;
  return el;
}
function add(el, kids) {
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
}
export const clear = (el, ...kids) => { el.replaceChildren(); add(el, kids); return el; };

export const yen = (v) => `${Math.round(v).toLocaleString('ja-JP')}円`;
export const man = (v) => {
  const x = v / 10000;
  return `${(Math.abs(x) < 100 ? Math.round(x * 10) / 10 : Math.round(x)).toLocaleString('ja-JP')}万円`;
};
export const dateText = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? `${m[1]}年${+m[2]}月${+m[3]}日` : ''; };

let toastTimer;
export function toast(text, bad) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' }); }
  // ダイアログの上にも見えるよう、開いているダイアログの中へ移す
  (document.querySelector('dialog[open]:last-of-type') || document.body).append(t);
  t.textContent = text; t.className = bad ? 'show bad' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, bad ? 7000 : 3500);
}

/** 押している間は二度押しできないボタン処理。失敗は画面に知らせる */
export function busy(fn) {
  return async (e) => {
    e?.preventDefault?.();
    const el = e?.submitter || e?.currentTarget;
    const btn = el?.tagName === 'BUTTON' ? el : null;
    if (btn?.disabled) return;
    if (btn) { btn.disabled = true; btn.classList.add('busy'); }
    try { return await fn(e); }
    catch (err) { console.error(err); toast(err.message || 'うまくいきませんでした。', true); }
    finally { if (btn) { btn.disabled = false; btn.classList.remove('busy'); } }
  };
}

export function modal(title, body, { wide } = {}) {
  const d = h('dialog', { class: wide ? 'wide' : '', 'aria-label': title },
    h('div', { class: 'dlg-head' }, h('h2', {}, title), h('button', { type: 'button', class: 'icon', 'aria-label': '閉じる', onclick: () => d.close() }, '×')),
    h('div', { class: 'dlg-body' }, body));
  d.addEventListener('close', () => { const t = document.getElementById('toast'); if (t && d.contains(t)) document.body.append(t); d.remove(); });
  document.body.append(d);
  d.showModal();
  return d;
}
export function ask(title, text, okLabel, danger) {
  return new Promise((res) => {
    let ok = false;
    const d = modal(title, [h('p', {}, text), h('div', { class: 'row end' },
      h('button', { type: 'button', class: 'sub', onclick: () => d.close() }, 'やめる'),
      h('button', { type: 'button', class: danger ? 'danger' : 'main', onclick: () => { ok = true; d.close(); } }, okLabel))]);
    d.addEventListener('close', () => res(ok));
  });
}

let fid = 0;
export function field(label, input, hint) {
  const id = input.id || (input.id = `f${++fid}`);
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('small', {}, hint) : null);
}
/** 単位付きの数字入力。scale:10000 なら万円で入力して円で返す */
export function number(value, onchange, { unit = '', scale = 1, step = 'any', min = 0, max } = {}) {
  const input = h('input', { type: 'number', inputmode: 'decimal', value: Math.round(value / scale * 1000) / 1000, step, min, max,
    oninput: (e) => { if (e.target.value !== '' && Number.isFinite(+e.target.value)) onchange(+e.target.value * scale); } });
  const id = input.id = `f${++fid}`;
  const wrap = h('div', { class: 'num' }, input, unit ? h('span', {}, unit) : null);
  Object.defineProperty(wrap, 'id', { get: () => id, set: () => {} });
  return wrap;
}
export function select(value, options, onchange) {
  return h('select', { value, onchange: (e) => onchange(e.target.value) }, options.map(([v, t]) => h('option', { value: v }, t)));
}
export function passwordBox(attrs) {
  const input = h('input', { type: 'password', required: true, ...attrs });
  const btn = h('button', { type: 'button', class: 'eye', 'aria-pressed': 'false', onclick: () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password'; btn.textContent = show ? '隠す' : '表示'; btn.setAttribute('aria-pressed', String(show));
  } }, '表示');
  const wrap = h('div', { class: 'pw' }, input, btn);
  input.id = `f${++fid}`;
  Object.defineProperty(wrap, 'id', { get: () => input.id, set: () => {} });
  wrap.input = input;
  return wrap;
}
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = h('textarea', { value: text, style: 'position:fixed;opacity:0' });
    (document.querySelector('dialog[open]') || document.body).append(t); t.select(); document.execCommand('copy'); t.remove();
  }
  toast('コピーしました');
}
export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
