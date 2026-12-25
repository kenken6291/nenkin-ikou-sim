/** ログイン・会員登録・仮パスワード・パスワード変更 */
import { h, clear, field, passwordBox, busy, copy, modal, toast } from '../ui.js?v=1.3.0';
import { api, setToken } from '../api.js?v=1.3.0';
import { state } from '../state.js?v=1.3.0';

const TERMS = [
  ['notice', '注意書き', 'この試算は、公表されている制度をもとにした概算です。実際の年金額・税金・保険料とは異なります。AI機能を使うと、試算結果や送った写真・文章がGoogleのGeminiへ送られます。無料枠で運用している場合、Googleのサービス改善に使われることがあるため、予約番号や口座番号などが写った写真は送らないでください。'],
  ['disclaimer', '免責事項', '計算結果、AIの回答、保存したデータの正しさや継続的な提供は保証しません。利用によって生じた損害について、運営者は責任を負いません。'],
  ['ownRisk', '自己責任での利用', '退職、働き方、年金の請求などの判断は、年金事務所やハローワーク、税務署などで確認したうえで、ご自身の責任で行ってください。'],
  ['disputes', '当事者間での問題解決', '共有した内容をめぐって利用者どうしや第三者との間に問題が起きたときは、当事者の間で解決してください。'],
];

export function authView(root, { onLogin, onGuest, sharedNote }) {
  const box = h('div', { class: 'auth-card' });
  clear(root, h('div', { class: 'auth' },
    h('div', { class: 'auth-lead' },
      h('h1', {}, '再雇用〜65歳〜', h('br'), '年金受給', h('span', {}, '移行シミュレーター')),
      h('p', {}, '手取り、働く日数、旅行に使えるお金が、これから年ごとにどう変わるかを確かめられます。'),
      onGuest ? h('button', { type: 'button', class: 'sub', onclick: onGuest }, '登録せずに試算してみる') : null,
      h('p', { class: 'ver' }, `バージョン ${window.APP_CONFIG.APP_VERSION}`)),
    box));
  const show = { login, register, reset };
  login();

  function login(note) {
    const email = h('input', { type: 'email', required: true, autocomplete: 'username', inputmode: 'email' });
    const pw = passwordBox({ autocomplete: 'current-password' });
    const keep = h('input', { type: 'checkbox', id: 'keep' });
    clear(box, h('h2', {}, 'ログイン'), sharedNote ? h('p', { class: 'note' }, sharedNote) : null, note ? h('p', { class: 'note' }, note) : null,
      h('form', { onsubmit: busy(async () => {
        const d = await api('login', { email: email.value, password: pw.input.value, keep: keep.checked });
        setToken(d.token, keep.checked);
        onLogin(d.me, pw.input.value);
      }) },
      field('メールアドレス', email), field('パスワード', pw),
      h('label', { class: 'check' }, keep, 'この端末でログインしたままにする'),
      h('button', { class: 'main big' }, 'ログイン')),
      h('div', { class: 'row between' },
        h('button', { type: 'button', class: 'text', onclick: () => show.reset() }, 'パスワードを忘れた'),
        h('button', { type: 'button', class: 'text', onclick: () => show.register() }, '会員登録')),
      h('p', { class: 'ver' }, window.APP_CONFIG.APP_VERSION));
  }

  function register() {
    const nickname = h('input', { required: true, maxlength: 20, autocomplete: 'nickname' });
    const email = h('input', { type: 'email', required: true, autocomplete: 'email', inputmode: 'email' });
    const agree = {};
    const btn = h('button', { class: 'main big', disabled: true }, '同意して登録する');
    clear(box, h('h2', {}, '会員登録'), h('form', { onsubmit: busy(async () => {
      const d = await api('register', { nickname: nickname.value, email: email.value, agree });
      issued(email.value, d);
    }) },
    field('ニックネーム', nickname, '共有した相手に表示されます。本名でなくてかまいません。'), field('メールアドレス', email),
    h('fieldset', { class: 'terms' }, h('legend', {}, '4つすべてに同意が必要です'), TERMS.map(([k, name, text]) => h('div', { class: 'term' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', required: true, onchange: (e) => { agree[k] = e.target.checked; btn.disabled = !TERMS.every(([x]) => agree[x]); } }), `${name}を読み、同意します`),
      h('p', {}, text)))), btn),
    h('button', { type: 'button', class: 'text', onclick: () => login() }, 'ログインに戻る'));
  }

  function issued(email, d) {
    clear(box, h('h2', {}, '仮パスワードを発行しました'),
      h('p', { class: 'temp' }, d.tempPassword),
      h('button', { type: 'button', class: 'sub', onclick: () => copy(d.tempPassword) }, 'コピーする'),
      h('p', {}, `この画面を閉じると、もう表示されません。${d.hours}時間以内にログインして、新しいパスワードを決めてください。`),
      h('button', { type: 'button', class: 'main big', onclick: busy(async () => {
        const r = await api('login', { email, password: d.tempPassword });
        setToken(r.token, false); onLogin(r.me, d.tempPassword);
      }) }, 'このままログインする'));
  }

  function reset() {
    const email = h('input', { type: 'email', required: true, autocomplete: 'email', inputmode: 'email' });
    clear(box, h('h2', {}, '仮パスワードの再発行'), h('p', {}, '登録したメールアドレスに、新しい仮パスワードを送ります。次のログインで、パスワードを決め直します。'),
      h('form', { onsubmit: busy(async () => { const d = await api('requestReset', { email: email.value }); login(d.message); }) }, field('メールアドレス', email), h('button', { class: 'main big' }, '仮パスワードを送る')),
      h('button', { type: 'button', class: 'text', onclick: () => login() }, 'ログインに戻る'));
  }
}

function passwordForm(current, done) {
  const cur = passwordBox({ autocomplete: 'current-password' });
  if (current) cur.input.value = current;
  const a = passwordBox({ autocomplete: 'new-password', minlength: 8 }), b = passwordBox({ autocomplete: 'new-password', minlength: 8 });
  return h('form', { onsubmit: busy(async () => {
    if (a.input.value !== b.input.value) throw new Error('新しいパスワードが、2つの欄で違っています。');
    const d = await api('changePassword', { current: cur.input.value, next: a.input.value });
    state.me = d.me; toast('パスワードを変更しました'); done(d.me);
  }) }, field(current ? '仮パスワード' : '今のパスワード', cur), field('新しいパスワード', a, '8文字以上。英字と数字を両方入れてください。'), field('新しいパスワード（もう一度）', b), h('button', { class: 'main big' }, 'パスワードを変更する'));
}
/** 仮パスワードでログインしたとき。変更するまで先へ進めない */
export function forceChangeView(root, current, done, onLogout) {
  clear(root, h('div', { class: 'auth solo' }, h('div', { class: 'auth-card' }, h('h2', {}, '新しいパスワードを決めてください'),
    h('p', {}, '仮パスワードのままでは使えません。自分で覚えられるパスワードに変更すると、使い始められます。'), passwordForm(current || ' ', done),
    h('button', { type: 'button', class: 'text', onclick: onLogout }, 'ログアウト'))));
  if (!current) root.querySelector('input').value = '';
}
export function changePasswordDialog() { const d = modal('パスワードの変更', passwordForm('', () => d.close())); }
