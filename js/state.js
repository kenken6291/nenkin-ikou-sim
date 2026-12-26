/** 画面全体で共有する状態 */
import { DEFAULT_PARAMS, simulate, summarize, migrate } from './engine.js?v=1.5.3';
import { api } from './api.js?v=1.5.3';

const DRAFT = 'ikou-sim-draft';
const copyOf = (o) => JSON.parse(JSON.stringify(o));

export const state = {
  me: null, guest: false,
  sim: null,            // 保存済みの試算（題名・公開範囲など）
  title: 'わたしの移行プラン',
  params: copyOf(DEFAULT_PARAMS),
  events: [], media: [],
  dirty: false, result: null,
  chat: [],
};

const subs = new Set();
export const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const emit = () => subs.forEach((f) => f());

export function recalc() {
  state.result = simulate(state.params, state.events);
  emit();
}
export function setParams(patch) {
  Object.assign(state.params, patch);
  state.dirty = true;
  try { sessionStorage.setItem(DRAFT, JSON.stringify({ title: state.title, params: state.params })); } catch { /* 下書きなしで続ける */ }
  recalc();
}
export function resetSim(params, title) {
  Object.assign(state, { sim: null, title: title || 'わたしの移行プラン', params: copyOf({ ...DEFAULT_PARAMS, ...migrate(params) }), events: [], media: [], dirty: false, chat: [] });
  try { sessionStorage.removeItem(DRAFT); } catch { /* 何もしない */ }
  recalc();
}
export function restoreDraft() {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT));
    if (d?.params) { Object.assign(state, { title: d.title || state.title, params: { ...copyOf(DEFAULT_PARAMS), ...migrate(d.params) }, dirty: true }); }
  } catch { /* 下書きなし */ }
}
export async function openSim(simId) {
  const d = await api('sim.get', { simId });
  const { params, ...head } = d.sim;
  Object.assign(state, { sim: head, title: head.title, params: { ...copyOf(DEFAULT_PARAMS), ...migrate(params) }, events: d.events, media: d.media, dirty: false, chat: [] });
  recalc();
}
export async function saveSim() {
  if (!state.me) throw new Error('保存するには会員登録とログインが必要です。');
  recalc();
  const d = await api('sim.save', { simId: state.sim?.simId, title: state.title, params: state.result.params, summary: summarize(state.result) });
  state.sim = d.sim; state.dirty = false;
  try { sessionStorage.removeItem(DRAFT); } catch { /* 何もしない */ }
  emit();
  return d.sim;
}
/** 予定や映像は試算にひもづくので、まだなら先に保存する */
export async function ensureSaved() { return state.sim && !state.dirty ? state.sim : saveSim(); }

/** 予定が変わったあと、共有用の要約も新しくする */
export async function refreshSummary() { if (state.sim) await saveSim(); else recalc(); }

export const settings = () => ({
  mode: state.me?.settings?.mode || window.APP_CONFIG.DEFAULT_MODE,
  thinking: state.me?.settings?.thinking || window.APP_CONFIG.DEFAULT_THINKING,
});
