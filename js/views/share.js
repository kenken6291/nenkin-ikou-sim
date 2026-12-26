/** 公開タブ：公開範囲、家族・友人の切り替え、LINE共有 */
import { h, clear, field, busy, toast, ask, modal, copy, man } from '../ui.js?v=1.7.0';
import { state, ensureSaved, openSim } from '../state.js?v=1.7.0';
import { api } from '../api.js?v=1.7.0';
import { stagesOf } from './result.js?v=1.7.0';
import { ageText } from '../engine.js?v=1.7.0';

const LEVELS = [['private', '非公開', '自分だけが見られます'], ['link', 'リンクを知っている人', '会員登録していない人も見られます'], ['members', '登録会員', 'ログインした会員全員が見られます'], ['selected', '選んだ会員だけ', '下の一覧でオンにした人だけが見られます']];
export const baseUrl = () => location.origin + location.pathname;
export const shareUrl = (s) => `${baseUrl()}?s=${s.shareToken}`;

export function lineDialog(text, note) {
  const area = h('textarea', { rows: 8, value: text, 'aria-label': 'LINEで送る文章' });
  modal('LINEで共有', [note ? h('p', { class: 'note' }, note) : null, field('送る文章（直せます）', area),
    h('div', { class: 'row' },
      // 押した瞬間に開かないとスマホで止められるため、通信をはさまない
      h('button', { type: 'button', class: 'main line-btn', onclick: () => { const w = window.open(`https://line.me/R/msg/text/?${encodeURIComponent(area.value)}`, '_blank'); if (w) w.opener = null; else copy(area.value); } }, 'LINEを開く'),
      navigator.share ? h('button', { type: 'button', class: 'sub', onclick: () => navigator.share({ text: area.value }).catch(() => {}) }, 'ほかのアプリで送る') : null,
      h('button', { type: 'button', class: 'sub', onclick: () => copy(area.value) }, '文章をコピー')),
    h('p', { class: 'hint' }, 'LINEが開かないときは、コピーしてトークに貼り付けてください。')]);
}
function shareText(sim) {
  const lines = [`「${sim.title}」`];
  if (state.sim?.simId === sim.simId && sim.visibility !== 'private') stagesOf(state.result, false, false).filter((g) => g.alive && g.spAlive !== false).slice(0, 5).forEach((g) => lines.push(`${ageText(g.from.ageM)}〜 ${state.result.params.spOn ? '世帯の' : ''}手取り 月約${man(g.net)}、旅行 年約${man(g.travel)}`));
  if (sim.visibility !== 'private') lines.push('', shareUrl(sim));
  return lines.join('\n');
}

export function shareView(root) {
  let data = null;
  const box = h('div'), people = h('div'), shared = h('div');
  const code = state.me.memberCode;
  clear(root, box, people, h('section', { class: 'card' }, h('h2', {}, '自分の会員番号'), h('p', {}, '家族や友人に伝えると、相手の試算を見せてもらえます。'), h('p', { class: 'temp' }, code),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'sub', onclick: () => copy(code) }, 'コピー'), h('button', { type: 'button', class: 'sub', onclick: () => lineDialog(`移行シミュレーターの会員番号です：${code}\n「公開」の画面で、家族・友人に追加してください。\n${baseUrl()}`) }, 'LINEで伝える'))),
  shared);
  const load = busy(async () => {
    if (!state.sim || state.dirty) await ensureSaved();
    data = await api('share.state'); draw();
    const s = await api('shared.list');
    clear(shared, h('section', { class: 'card' }, h('h2', {}, '共有された試算'), s.sims.length ? h('ul', { class: 'list' }, s.sims.map((x) => h('li', {}, h('div', {}, h('b', {}, x.title), h('small', {}, `${x.owner}さん　${x.visibility === 'members' ? '会員に公開' : 'あなたに公開'}`)), h('a', { class: 'button sub', href: `?s=${x.shareToken}` }, '見る')))) : h('p', {}, 'まだありません。')));
  });
  function apply(sim) { if (state.sim?.simId === sim.simId) Object.assign(state.sim, sim); const i = data.sims.findIndex((x) => x.simId === sim.simId); if (i >= 0) data.sims[i] = sim; draw(); }

  function draw() {
    const cur = data.sims.find((s) => s.simId === state.sim?.simId) || data.sims[0];
    if (!cur) return;
    if (state.sim?.simId === cur.simId) Object.assign(state.sim, cur);
    const setV = (patch) => busy(async () => {
      if (patch.visibility === 'link' && !(await ask('リンクを知っている人に公開しますか', `会員でない人も見られます。${cur.shareDetail === 'full' ? '生年月日や収入など、入力した内容もすべて見えます。' : '見えるのは、年ごとの手取り・旅行予算・予定の概要です。'}`, '公開する'))) { draw(); return; }
      if (patch.shareDetail === 'full' && !(await ask('入力内容もすべて見せますか', '生年月日、収入、貯蓄（配偶者の分を入れていればそれも）、予定のメモと写真も、公開した相手に見えます。', 'すべて見せる'))) { draw(); return; }
      const r = await api('sim.visibility', { simId: cur.simId, ...patch }); toast('公開範囲を変更しました'); apply(r.sim);
    })();
    clear(box, h('section', { class: 'card' },
      h('div', { class: 'row between' }, h('h2', {}, `「${cur.title}」の公開範囲`), data.sims.length > 1 ? h('select', { 'aria-label': '試算を選ぶ', value: cur.simId, onchange: busy(async (e) => { await openSim(e.target.value); draw(); }) }, data.sims.map((s) => h('option', { value: s.simId }, s.title))) : null),
      h('div', { class: 'radios', role: 'radiogroup', 'aria-label': '公開範囲' }, LEVELS.map(([v, t, n]) => h('label', { class: cur.visibility === v ? 'on' : '' }, h('input', { type: 'radio', name: 'vis', value: v, checked: cur.visibility === v, onchange: () => setV({ visibility: v }) }), h('span', {}, h('b', {}, t), h('small', {}, n))))),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: cur.shareDetail === 'full', onchange: (e) => setV({ shareDetail: e.target.checked ? 'full' : 'summary' }) }), '入力した内容もすべて見せる（オフなら概要だけ）'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'main line-btn', onclick: () => lineDialog(shareText(cur), cur.visibility === 'private' ? '今は非公開なので、リンクは付きません。見てもらうには、先に公開範囲を変えてください。' : cur.visibility === 'link' ? '' : '相手がリンクを開くには、会員登録とログインが必要です。') }, 'LINEで共有'),
        cur.visibility !== 'private' ? [h('button', { type: 'button', class: 'sub', onclick: () => copy(shareUrl(cur)) }, 'リンクをコピー'), h('a', { class: 'button sub', href: shareUrl(cur), target: '_blank' }, '相手の見え方を確かめる'),
          h('button', { type: 'button', class: 'text', onclick: busy(async () => { if (await ask('リンクを作り直しますか', '今までのリンクは使えなくなります。', '作り直す')) apply((await api('sim.visibility', { simId: cur.simId, newLink: true })).sim); }) }, 'リンクを作り直す')] : null)));

    const add = h('input', { placeholder: '例：AB23CD45', maxlength: 12, autocapitalize: 'characters', required: true }), label = h('input', { placeholder: '例：長女', maxlength: 20 });
    clear(people, h('section', { class: 'card' }, h('h2', {}, '家族・友人への公開'), h('p', {}, 'ボタンを押すたびに、その人への公開を切り替えます。'),
      data.contacts.length ? h('div', { class: 'table-box' }, h('table', { class: 'matrix' }, h('thead', {}, h('tr', {}, h('th', {}, '会員'), data.sims.map((s) => h('th', {}, s.title)), h('th', {}, ''))),
        h('tbody', {}, data.contacts.map((c) => h('tr', {}, h('th', {}, c.label || c.nickname, c.label ? h('small', {}, c.nickname) : null),
          data.sims.map((s) => { const on = (data.shares[s.simId] || []).includes(c.userId); return h('td', {}, h('button', { type: 'button', class: `switch ${on ? 'on' : ''}`, 'aria-pressed': String(on), 'aria-label': `${c.label || c.nickname}に「${s.title}」を公開`, onclick: busy(async () => { data = await api('share.toggle', { simId: s.simId, userId: c.userId, active: !on }); draw(); }) }, on ? '公開中' : '非公開'),
            on && s.visibility !== 'selected' && s.visibility !== 'private' ? h('small', {}, LEVELS.find((l) => l[0] === s.visibility)[1] + 'にも公開') : on && s.visibility === 'private' ? h('small', {}, '試算が非公開です') : null); }),
          h('td', {}, h('button', { type: 'button', class: 'text danger-text', onclick: busy(async () => { if (await ask('一覧から外しますか', `${c.label || c.nickname}さんへの公開もすべて止まります。`, '外す', true)) { data = await api('contact.remove', { userId: c.userId }); draw(); } }) }, '外す'))))))) : h('p', { class: 'empty' }, 'まだ登録がありません。相手の会員番号を入れて追加してください。'),
      h('form', { class: 'add-contact', onsubmit: busy(async () => { data = await api('contact.add', { memberCode: add.value, label: label.value }); toast('追加しました'); draw(); }) }, field('相手の会員番号', add), field('呼び名（自分だけに見えます）', label), h('button', { class: 'main' }, '追加'))));
  }
  load();
}
