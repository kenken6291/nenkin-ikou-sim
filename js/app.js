/** 起動と画面の切り替え */
import { h, clear, toast, busy, ask } from './ui.js?v=1.5.1';
import { api, hasToken, setToken, setAuthLost, isConfigured } from './api.js?v=1.5.1';
import { state, recalc, restoreDraft, resetSim } from './state.js?v=1.5.1';
import { authView, forceChangeView } from './views/auth.js?v=1.5.1';
import { simulateView } from './views/simulate.js?v=1.5.1';
import { eventsView } from './views/events.js?v=1.5.1';
import { mediaView } from './views/media.js?v=1.5.1';
import { shareView } from './views/share.js?v=1.5.1';
import { aiView } from './views/ai.js?v=1.5.1';
import { sharedView } from './views/shared.js?v=1.5.1';
import { accountDialog } from './views/account.js?v=1.5.1';
import { guide } from './views/guide.js?v=1.5.1';
import { stopListening, stopSpeaking } from './speech.js?v=1.5.1';

const root = document.getElementById('app');
const shareToken = new URLSearchParams(location.search).get('s');
const TABS = [['sim', '試算', simulateView], ['events', '予定', eventsView], ['media', '空撮', mediaView], ['share', '公開', shareView], ['ai', 'AI相談', aiView]];
let tab = 'sim', off = null;

function shell(content, { tabs = true } = {}) {
  const nav = h('nav', { 'aria-label': 'メニュー' }, TABS.map(([id, name]) => h('button', { type: 'button', 'aria-current': id === tab ? 'page' : undefined, onclick: () => go(id) }, name)));
  clear(root, h('header', {}, h('div', { class: 'brand' }, h('b', {}, '移行シミュレーター'), h('small', {}, window.APP_CONFIG.APP_VERSION)), tabs ? nav : null,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'head-btn', onclick: guide }, '使い方'),
      state.me ? h('button', { type: 'button', class: 'head-btn', onclick: () => accountDialog({ onLogout: logout, onChanged: () => go(tab) }) }, state.me.nickname) : h('button', { type: 'button', class: 'head-btn', onclick: () => login() }, 'ログイン'))),
  h('main', {}, content));
}
function go(id) {
  stopListening(); stopSpeaking(); off?.(); off = null;
  if (id !== 'sim' && !state.me) { toast('この機能を使うには、会員登録とログインが必要です。'); login(); return; }
  tab = id;
  const view = h('div', { class: `view view-${id}` });
  shell(view);
  const r = TABS.find((t) => t[0] === id)[2](view, { onNeedLogin: () => login(), onEvents: () => go('events') });
  if (typeof r === 'function') off = r;
  scrollTo(0, 0);
}
function login(note) {
  off?.(); off = null; stopListening(); stopSpeaking();
  authView(root, { sharedNote: note, onGuest: shareToken ? null : () => { state.guest = true; go('sim'); },
    onLogin: (me, pw) => { state.me = me; me.mustChange ? forceChange(pw) : enter(); } });
}
function forceChange(pw) { forceChangeView(root, pw, (me) => { state.me = me; enter(); }, busy(() => logout())); }
async function logout(gone) {
  if (gone !== true && state.dirty && state.me && !state.me.mustChange && !(await ask('保存していない変更があります', 'ログアウトすると消えます。', 'ログアウトする'))) return;
  if (gone !== true) await api('logout').catch(() => {});
  setToken(''); state.me = null; state.guest = false; resetSim(); login();
}
async function enter() { if (shareToken) await openShared(); else go('sim'); }

async function openShared() {
  shell(h('p', { class: 'loading' }, '読み込んでいます…'), { tabs: false });
  try {
    const d = await api('shared.get', { shareToken });
    const box = h('div', { class: 'view' });
    shell(box, { tabs: false });
    sharedView(box, d, shareToken, { onCopy: () => { history.replaceState(null, '', location.pathname); go('sim'); } });
  } catch (e) {
    if (e.code === 'AUTH_VIEW') { login(e.message); return; }
    shell(h('div', { class: 'view' }, h('p', { class: 'empty' }, e.message), h('a', { class: 'button main', href: location.pathname }, '自分の画面へ')), { tabs: false });
  }
}

setAuthLost(() => { state.me = null; login('ログインの期限が切れました。もう一度ログインしてください。'); });
addEventListener('beforeunload', (e) => { if (state.dirty && state.me) e.preventDefault(); });

(async function start() {
  document.title = window.APP_CONFIG.APP_NAME;
  if (!shareToken) restoreDraft();
  recalc();
  if (hasToken() && isConfigured()) {
    clear(root, h('p', { class: 'loading' }, '読み込んでいます…'));
    try { state.me = (await api('me')).me; } catch (e) { if (e.code === 'AUTH') { if (shareToken) return openShared(); return; } toast(e.message, true); }
    if (state.me?.mustChange) { forceChange(''); return; }
  }
  if (shareToken) await openShared(); else if (state.me) go('sim'); else login();
}());
