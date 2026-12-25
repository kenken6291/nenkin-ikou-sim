/** GASとの通信 */
const KEY = 'ikou-sim-token';
let token = '';
try { token = localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || ''; } catch { /* 保存できない環境 */ }

export const hasToken = () => !!token;
export function setToken(t, keep) {
  token = t || '';
  try {
    localStorage.removeItem(KEY); sessionStorage.removeItem(KEY);
    if (t) (keep ? localStorage : sessionStorage).setItem(KEY, t);
  } catch { /* 保存できない環境では、この画面の間だけ有効 */ }
}
export const isConfigured = () => /^https?:\/\//.test(window.APP_CONFIG.GAS_URL);

export class ApiError extends Error { constructor(code, message) { super(message); this.code = code; } }

let onAuthLost = () => {};
export const setAuthLost = (fn) => { onAuthLost = fn; };

export async function api(action, data = {}) {
  if (!isConfigured()) throw new ApiError('CONFIG', 'サーバーの設定がまだです。config.js の GAS_URL を設定してください。');
  let json;
  try {
    // text/plain にすると、GASでも事前確認（プリフライト）なしで通信できる
    const res = await fetch(window.APP_CONFIG.GAS_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token, data }), redirect: 'follow',
    });
    json = await res.json();
  } catch (e) {
    console.error(e);
    throw new ApiError('NETWORK', 'サーバーにつながりませんでした。通信状態を確認して、もう一度お試しください。');
  }
  if (!json.ok) {
    const err = new ApiError(json.error?.code, json.error?.message || 'うまくいきませんでした。');
    if (err.code === 'AUTH' && action !== 'login') { setToken(''); onAuthLost(); }
    throw err;
  }
  return json.data;
}
