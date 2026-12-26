/** AI相談タブ：モード、思考レベル、相談 */
import { h, clear, busy, toast } from '../ui.js?v=1.5.2';
import { state, settings } from '../state.js?v=1.5.2';
import { api } from '../api.js?v=1.5.2';
import { aiContext } from './result.js?v=1.5.2';
import { voicePanel, speakButton } from '../speech.js?v=1.5.2';

const C = () => window.APP_CONFIG;
export function aiView(root) {
  const conf = h('section', { class: 'card' }), log = h('div', { class: 'chat', 'aria-live': 'polite' });
  const change = (patch) => {
    const next = { ...settings(), ...patch };
    state.me.settings = next; draw();
    api('profile.update', { settings: next }).catch((e) => toast(`設定を保存できませんでした。${e.message}`, true));
  };
  function draw() {
    const s = settings();
    clear(conf, h('h2', {}, 'モード'), h('div', { class: 'radios', role: 'radiogroup', 'aria-label': 'モード' }, C().MODES.map((m) => {
      const lock = m.locked && !state.me.canCarbon;
      return h('label', { class: `${s.mode === m.id ? 'on' : ''} ${lock ? 'locked' : ''}` }, h('input', { type: 'radio', name: 'mode', checked: s.mode === m.id, disabled: lock, onchange: () => change({ mode: m.id }) }),
        h('span', {}, h('b', {}, lock ? h('span', { class: 'lock', role: 'img', 'aria-label': '鍵' }, '🔒') : null, m.name, m.isNew ? h('em', {}, 'New') : null), h('small', {}, [m.model, lock ? '管理者が許可した会員のみ使えます' : m.note].filter(Boolean).join('　')), s.mode === m.id ? h('small', { class: 'sel' }, '選択中') : null));
    })), h('h2', {}, '思考レベル'), h('div', { class: 'radios three', role: 'radiogroup', 'aria-label': '思考レベル' }, C().THINKING.map((t) => h('label', { class: s.thinking === t.id ? 'on' : '' }, h('input', { type: 'radio', name: 'think', checked: s.thinking === t.id, onchange: () => change({ thinking: t.id }) }), h('span', {}, h('b', {}, t.name), h('small', {}, t.note), s.thinking === t.id ? h('small', { class: 'sel' }, '選択中') : null)))));
  }
  const drawLog = () => clear(log, state.chat.map((m) => h('div', { class: `msg ${m.role}` }, h('p', { class: 'pre' }, m.text), m.role === 'ai' && !m.wait ? speakButton(() => m.text) : null)));
  async function send(text) {
    const history = state.chat.map(({ role, text: t }) => ({ role, text: t }));
    state.chat.push({ role: 'user', text }, { role: 'ai', text: '考えています…', wait: true }); drawLog();
    const list = state.chat;
    try { const r = await api('ai.chat', { ...settings(), question: text, history, context: aiContext(state.result, state.events) }); list[list.length - 1] = { role: 'ai', text: r.text.replace(/\*\*/g, '') }; }
    catch (e) { list.splice(-2, 2); throw e; }
    finally { drawLog(); }
    log.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const samples = ['65歳からの働き方で、手取りと自由な日のバランスがよいのは？', '年金を70歳まで繰り下げると、旅行の予算はどうなる？', '貯蓄を減らさずに旅行を続けるには？'];
  clear(root, h('section', { class: 'card' }, h('h2', {}, '今の試算について相談する'), h('p', { class: 'hint' }, `「${state.title}」の試算結果と予定をAIに渡します。生年月日と名前は渡しません。`), log,
    h('div', { class: 'samples' }, samples.map((q) => h('button', { type: 'button', class: 'sub', onclick: busy(() => send(q)) }, q))),
    voicePanel({ placeholder: '聞きたいことを話すか、入力してください', actions: [{ label: '相談する', main: true, run: send }] })), conf);
  draw(); drawLog();
}
