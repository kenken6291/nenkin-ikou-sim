/** 会員情報と、管理者用の会員一覧 */
import { h, clear, field, busy, toast, modal, ask, passwordBox } from '../ui.js?v=1.5.1';
import { state } from '../state.js?v=1.5.1';
import { api } from '../api.js?v=1.5.1';
import { changePasswordDialog } from './auth.js?v=1.5.1';

export function accountDialog({ onLogout, onChanged }) {
  const nick = h('input', { value: state.me.nickname, maxlength: 20, required: true });
  const d = modal('会員情報', [
    h('p', {}, `${state.me.email}　会員番号 ${state.me.memberCode}`),
    h('form', { onsubmit: busy(async () => { state.me = (await api('profile.update', { nickname: nick.value })).me; toast('変更しました'); onChanged(); }) }, field('ニックネーム', nick), h('button', { class: 'sub' }, '変更する')),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'sub', onclick: changePasswordDialog }, 'パスワードを変更'),
      state.me.isAdmin ? h('button', { type: 'button', class: 'sub', onclick: busy(adminDialog) }, '会員の管理') : null,
      h('button', { type: 'button', class: 'main', onclick: busy(async () => { d.close(); await onLogout(); }) }, 'ログアウト')),
    h('button', { type: 'button', class: 'text danger-text', onclick: () => leave(() => { d.close(); onLogout(true); }) }, '退会する'),
    h('p', { class: 'ver' }, `バージョン ${window.APP_CONFIG.APP_VERSION}`)]);
}
function leave(done) {
  const pw = passwordBox({ autocomplete: 'current-password' });
  const d = modal('退会', [h('p', {}, '保存した試算、予定、写真、共有の設定をすべて削除します。元に戻せません。'), h('form', { onsubmit: busy(async () => { await api('account.delete', { password: pw.input.value }); d.close(); toast('退会しました'); done(); }) }, field('確認のため、パスワードを入れてください', pw), h('button', { class: 'danger' }, 'すべて削除して退会する'))]);
}
async function adminDialog() {
  const box = h('div', { class: 'table-box' });
  const draw = (r) => clear(box, h('table', {}, h('thead', {}, h('tr', {}, ['会員', '会員番号', '最終ログイン', 'Carbon', '利用'].map((x) => h('th', {}, x)))), h('tbody', {}, r.users.map((u) => h('tr', {}, h('th', {}, u.nickname, u.isAdmin ? h('small', {}, '管理者') : null), h('td', {}, u.memberCode), h('td', {}, u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString('ja-JP') : 'なし'),
    h('td', {}, u.isAdmin ? '使える' : h('button', { type: 'button', class: `switch ${u.carbon ? 'on' : ''}`, 'aria-pressed': String(u.carbon), onclick: busy(async () => draw(await api('admin.update', { userId: u.userId, carbon: !u.carbon }))) }, u.carbon ? '許可' : '不可')),
    h('td', {}, u.userId === state.me.userId ? '自分' : h('button', { type: 'button', class: `switch ${u.status === 'active' ? 'on' : ''}`, onclick: busy(async () => { const stop = u.status === 'active'; if (stop && !(await ask('利用を停止しますか', `${u.nickname}さんはログインできなくなります。`, '停止する', true))) return; draw(await api('admin.update', { userId: u.userId, status: stop ? 'stopped' : 'active' })); }) }, u.status === 'active' ? '利用中' : '停止中')))))));
  draw(await api('admin.users'));
  modal('会員の管理', box, { wide: true });
}
