/** 試算タブ：入力と結果 */
import { h, clear, field, number, select, busy, toast, ask, modal, man } from '../ui.js?v=1.7.0';
import { state, setParams, subscribe, saveSim, openSim, resetSim } from '../state.js?v=1.7.0';
import { api } from '../api.js?v=1.7.0';
import { phaseMonthly, phaseShaho, ageText, startFactor } from '../engine.js?v=1.7.0';
import { resultView, downloadCsv, csvOf, narration, aiContext } from './result.js?v=1.7.0';
import { speakButton } from '../speech.js?v=1.7.0';
import { settings } from '../state.js?v=1.7.0';
import { RATES } from '../rates.js?v=1.7.0';

export function simulateView(root, { onNeedLogin, onEvents }) {
  const form = h('div', { class: 'form' }), out = h('div', { class: 'result' }), bar = h('div', { class: 'savebar' });
  clear(root, bar, h('button', { type: 'button', class: 'main big to-form', onclick: () => form.scrollIntoView({ behavior: 'smooth' }) }, '条件を入力する'), h('div', { class: 'split' }, form, out));
  let timer, spJust = false;
  const later = () => { clearTimeout(timer); timer = setTimeout(() => { if (out.isConnected) resultView(out, state.result, { onEvents }); drawBar(); }, 180); };
  const set = (patch) => setParams(patch);

  function drawBar() {
    const title = h('input', { class: 'title', value: state.title, maxlength: 60, 'aria-label': '試算の題名', oninput: (e) => { state.title = e.target.value; state.dirty = true; mark.textContent = '未保存の変更があります'; } });
    const mark = h('span', { class: 'mark' }, !state.me ? '保存するには登録が必要です' : state.dirty || !state.sim ? '未保存の変更があります' : '保存済み');
    if (bar.contains(document.activeElement)) { bar.querySelector('.mark').replaceWith(mark); return; }
    clear(bar, title, mark, h('div', { class: 'row' },
      h('button', { type: 'button', class: 'main', onclick: busy(async () => { if (!state.me) { onNeedLogin(); return; } await saveSim(); toast('保存しました'); drawBar(); }) }, state.me ? '保存' : '登録して保存'),
      state.me ? h('button', { type: 'button', class: 'sub', onclick: busy(listDialog) }, '試算を選ぶ') : null,
      speakButton(() => narration(state.result), { label: '結果を読み上げる', cloud: () => !!state.me }),
      state.me ? h('button', { type: 'button', class: 'sub', onclick: busy(async () => {
        const d = await api('ai.summary', { ...settings(), context: aiContext(state.result, state.events) });
        modal('AIの要約', [h('p', { class: 'pre' }, d.text), h('div', { class: 'row' }, speakButton(() => d.text))]);
      }) }, 'AIで要約') : null,
      h('button', { type: 'button', class: 'sub', onclick: exportDialog }, '書き出す')));
  }

  async function listDialog() {
    const d = await api('sim.list');
    const dlg = modal('保存した試算', [
      d.sims.length ? h('ul', { class: 'list' }, d.sims.map((s) => h('li', {}, h('div', {}, h('b', {}, s.title), h('small', {}, `更新 ${new Date(s.updatedAt).toLocaleString('ja-JP')}`)),
        h('button', { type: 'button', class: 'sub', onclick: busy(async () => { if (state.dirty && !(await ask('保存していない変更があります', '開くと、今の変更は消えます。', '開く'))) return; await openSim(s.simId); dlg.close(); draw(); }) }, '開く'),
        h('button', { type: 'button', class: 'text danger-text', onclick: busy(async () => {
          if (!(await ask('試算を削除しますか', `「${s.title}」と、その予定・写真・空撮・共有の設定をすべて削除します。元に戻せません。`, '削除する', true))) return;
          await api('sim.delete', { simId: s.simId }); if (state.sim?.simId === s.simId) { resetSim(); draw(); } dlg.close(); toast('削除しました');
        }) }, '削除')))) : h('p', {}, 'まだ保存した試算はありません。'),
      h('button', { type: 'button', class: 'main', onclick: async () => { if (state.dirty && !(await ask('保存していない変更があります', '新しく作ると、今の変更は消えます。', '新しく作る'))) return; resetSim(); dlg.close(); draw(); } }, '新しい試算を作る'),
      h('button', { type: 'button', class: 'sub', onclick: () => { state.sim = null; state.events = []; state.media = []; state.title = `${state.title}（別案）`.slice(0, 60); setParams({}); dlg.close(); draw(); toast('別案にしました。保存すると新しい試算になります。'); } }, '今の試算をもとに別案を作る')]);
  }
  function exportDialog() {
    const files = h('div');
    const show = (d) => clear(files, d.files.length ? h('ul', { class: 'list' }, d.files.map((f) => h('li', {}, h('div', {}, h('b', {}, f.name), h('small', {}, new Date(f.createdAt).toLocaleString('ja-JP'))),
      h('button', { type: 'button', class: 'sub', onclick: busy(async () => { const r = await api('file.get', { fileId: f.fileId }); const a = h('a', { href: `data:${r.mime};base64,${r.data}`, download: r.name }); document.body.append(a); a.click(); a.remove(); }) }, '取り出す'),
      h('button', { type: 'button', class: 'text danger-text', onclick: busy(async () => { if (await ask('ファイルを削除しますか', f.name, '削除する', true)) show(await api('file.delete', { fileId: f.fileId })); }) }, '削除')))) : h('p', {}, 'Driveに保存したファイルはまだありません。'));
    modal('書き出す', [h('div', { class: 'row' },
      h('button', { type: 'button', class: 'main', onclick: () => downloadCsv(state.title, state.result) }, 'CSVをこの端末に保存'),
      h('button', { type: 'button', class: 'sub', onclick: () => { document.querySelector('dialog[open]')?.close(); setTimeout(() => window.print(), 100); } }, '印刷・PDF'),
      state.me ? h('button', { type: 'button', class: 'sub', onclick: busy(async () => { const s = state.sim && !state.dirty ? state.sim : await saveSim(); await api('file.export', { simId: s.simId, text: csvOf(state.result) }); show(await api('file.list')); toast('Google Driveに保存しました'); }) }, 'Google Driveに保存') : null), state.me ? [h('h3', {}, 'Driveに保存したファイル'), files] : null]);
    if (state.me) api('file.list').then(show).catch((e) => clear(files, e.message));
  }

  function draw() {
    const p = state.params;
    /** 働き方の一覧。本人は「いつまで」、配偶者は「何歳から何歳まで」で区切る */
    const phaseEditor = (key, spouse) => {
      const box = h('div');
      const list = () => state.params[key];
      const ageBox = (value, label, min, max, on) => h('input', { type: 'number', min, max, value, 'aria-label': label, oninput: (e) => e.target.value !== '' && on(+e.target.value) });
      function drawPhases() {
        clear(box, list().map((f, i) => {
          const info = h('p', { class: 'calc' });
          const upd = () => {
            const g = list()[i];
            if (!g) return;
            const bad = spouse && g.fromAge >= g.untilAge;
            info.classList.toggle('over', bad);
            info.textContent = bad ? '働き終える年齢を、働き始める年齢より後にしてください' : g.type === 'none' ? '' : `月${man(phaseMonthly(g))}、週${Math.round(g.daysPerWeek * g.hoursPerDay * 10) / 10}時間、${phaseShaho(g) ? '社会保険に入る' : '社会保険に入らない'}`;
          };
          const sp = (patch, re) => { set({ [key]: list().map((x, k) => (k === i ? { ...x, ...patch } : x)) }); if (re) drawPhases(); else upd(); };
          const el = h('fieldset', { class: `phase ${spouse ? 'sp' : ''}` }, h('legend', {}, spouse ? `配偶者の仕事 ${i + 1}` : `${i + 1}番目の働き方`),
            field('名前', h('input', { value: f.name, maxlength: 30, oninput: (e) => sp({ name: e.target.value }) })),
            h('div', { class: 'grid2 until' },
              field('勤務形態', select(f.type, [['employee', '会社で働く'], ['gig', '業務委託・自営'], ...(spouse ? [] : [['none', '働かない']])], (v) => sp({ type: v }, true))),
              spouse
                ? field('働く年齢', h('div', { class: 'num' }, ageBox(f.fromAge, '働き始める年齢', 15, 99, (v) => sp({ fromAge: v })), h('span', {}, '歳から'), ageBox(f.untilAge, '働き終える年齢', 16, 100, (v) => sp({ untilAge: v })), h('span', {}, '歳まで')))
                : field('いつまで', h('div', { class: 'num' }, ageBox(f.untilAge, '終わる年齢', 55, 100, (v) => sp({ untilAge: v })), h('span', {}, '歳'), ageBox(f.untilMonth, '終わる月', 0, 11, (v) => sp({ untilMonth: v })), h('span', {}, 'か月')))),
            f.type !== 'none' ? [
              h('div', { class: 'grid2' },
                field('収入の決め方', select(f.payMode, [['monthly', '月額'], ['hourly', '時給']], (v) => sp({ payMode: v }, true))),
                f.payMode === 'monthly' ? field('月収（額面）', number(f.monthly, (v) => sp({ monthly: v }), { unit: '万円', scale: 10000 })) : field('時給', number(f.hourly, (v) => sp({ hourly: v }), { unit: '円' })),
                field('週の勤務日数', number(f.daysPerWeek, (v) => sp({ daysPerWeek: v }), { unit: '日', max: 7 })),
                field('1日の時間', number(f.hoursPerDay, (v) => sp({ hoursPerDay: v }), { unit: '時間', max: 24 })),
                f.type === 'employee' ? field('賞与（年）', number(f.bonus, (v) => sp({ bonus: v }), { unit: '万円', scale: 10000 }), '6月と12月に半分ずつ') : field('経費の割合', number(f.expenseRate, (v) => sp({ expenseRate: v }), { unit: '%', max: 100 })),
                f.type === 'employee' ? field('社会保険', select(f.shaho, [['auto', '自動で判定'], ['yes', '入る'], ['no', '入らない']], (v) => sp({ shaho: v })), '自動：週20時間以上なら入る（従業員51人以上の会社を想定）') : null), info] : null,
            h('button', { type: 'button', class: 'text danger-text', onclick: () => { set({ [key]: list().filter((_, k) => k !== i) }); drawPhases(); } }, spouse ? 'この仕事を消す' : 'この働き方を消す'));
          upd();
          return el;
        }), list().length < 8 ? h('button', { type: 'button', class: 'sub', onclick: () => {
          const l = list()[list().length - 1];
          if (spouse) {
            // 始めの年の1月の時点の年齢から
            const from = l ? l.untilAge : Math.max(15, state.params.startYear - Number(state.params.spBirth.slice(0, 4)) - 1);
            set({ [key]: [...list(), { type: 'employee', payMode: 'monthly', monthly: 80000, hourly: 1200, daysPerWeek: 3, hoursPerDay: 5, bonus: 0, shaho: 'auto', expenseRate: 0, ...l, name: l ? '次の仕事' : 'パート', fromAge: from, untilAge: Math.min(100, l ? from + 5 : Math.max(from + 1, 65)), untilMonth: 0 }] });
          } else set({ [key]: [...list(), { ...(l || { type: 'employee', payMode: 'hourly', monthly: 100000, hourly: 1300, daysPerWeek: 2, hoursPerDay: 5, bonus: 0, shaho: 'auto', expenseRate: 0 }), name: '次の働き方', untilAge: Math.min(100, (l ? l.untilAge : 65) + 3), untilMonth: 0 }] });
          drawPhases();
        } }, spouse ? '配偶者の収入を追加' : '働き方を追加') : null);
      }
      drawPhases();
      return box;
    };
    const phases = phaseEditor('phases', false);

    const range = (key, label, other, birth) => {
      const text = h('output', {});
      const show = (v) => { const n = +v; text.textContent = `${ageText(n)}（${n < 780 ? `${((1 - startFactor(state.params[birth], n)) * 100).toFixed(1)}%減` : n >= 792 ? `${((n - 780) * 0.7).toFixed(1)}%増` : '増減なし'}）`; };
      const input = h('input', { type: 'range', min: 720, max: 900, step: 1, value: p[key], oninput: (e) => {
        let v = +e.target.value;
        if (v > 780 && v < 792) v = v < 786 ? 780 : 792;
        const patch = { [key]: v };
        // 繰上げは2つ同時という決まりに合わせて、もう片方も動かす
        if (v < 780) patch[other] = v; else if (p[other] < 780) patch[other] = 780;
        set(patch); refs.forEach((f) => f());
      } });
      refs.push(() => { input.value = p[key]; show(p[key]); });
      return h('div', { class: 'field' }, h('div', { class: 'row between' }, h('label', { for: `r-${key}` }, label), text), Object.assign(input, { id: `r-${key}` }));
    };
    const refs = [];
    const sec = (title, open, ...kids) => h('details', { class: 'sec', open }, h('summary', {}, title), h('div', { class: 'sec-body' }, kids));
    /** 西暦で入れて、そのときの年齢を横に出す */
    const ageIn = (year, birth) => { const y = +year - Number(String(birth).slice(0, 4)); return +year >= 2026 && y >= 0 && y < 130 ? `${y}歳になる年` : ''; };
    const deathField = (key, label, birth) => {
      const age = h('b');
      const show = (v) => { age.textContent = !v ? '想定しない' : +v < state.params.startYear || +v > 2100 ? `${state.params.startYear}〜2100年で入れてください` : ageIn(v, state.params[birth]); };
      show(p[key]);
      return field(label, h('div', { class: 'num' }, h('input', { type: 'number', inputmode: 'numeric', min: p.startYear, max: 2100, step: 1, placeholder: '例：2050', value: p[key] || '', 'aria-label': label, oninput: (e) => { const v = +e.target.value || 0; set({ [key]: v }); show(v); } }), h('span', {}, '年')), age);
    };
    const itemEditor = (key, word, example, addText) => {
      const box = h('div'), total = h('p', { class: 'calc' });
      const list = () => state.params[key];
      const showTotal = () => { total.textContent = list().length ? `${list().length}件、合計 ${man(list().reduce((t, e) => t + (+e.amount || 0), 0))}` : ''; };
      const drawList = () => {
        clear(box, list().map((e, i) => {
          const up = (patch) => { set({ [key]: list().map((x, k) => (k === i ? { ...x, ...patch } : x)) }); showTotal(); };
          const age = h('small', {}, ageIn(e.year, state.params.birth));
          return h('div', { class: 'expense' },
            h('input', { value: e.name, maxlength: 40, placeholder: example, 'aria-label': `${word}${i + 1}の内容`, oninput: (x) => up({ name: x.target.value }) }),
            h('div', { class: 'num' }, h('input', { type: 'number', inputmode: 'numeric', min: 2026, max: 2100, step: 1, value: e.year || '', 'aria-label': `${word}${i + 1}の年`, oninput: (x) => { up({ year: +x.target.value || 0 }); age.textContent = ageIn(x.target.value, state.params.birth); } }), h('span', {}, '年')),
            h('div', { class: 'num' }, h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: e.amount ? e.amount / 10000 : '', placeholder: '金額', 'aria-label': `${word}${i + 1}の金額`, oninput: (x) => up({ amount: (+x.target.value || 0) * 10000 }) }), h('span', {}, '万円')),
            age, h('button', { type: 'button', class: 'text danger-text', 'aria-label': `${word}${i + 1}を消す`, onclick: () => { set({ [key]: list().filter((_, k) => k !== i) }); drawList(); } }, '消す'));
        }), total, list().length < 50 ? h('button', { type: 'button', class: 'sub', onclick: () => {
          const l = list()[list().length - 1];
          set({ [key]: [...list(), { name: '', year: l ? Math.min(2100, l.year + 1) : state.params.startYear, amount: 0 }] }); drawList();
          box.querySelectorAll('.expense')[list().length - 1]?.querySelector('input').focus();
        } }, addText) : null);
        showTotal();
      };
      drawList();
      return box;
    };
    const spouseSec = () => sec('配偶者', p.spOn || spJust, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p.spOn, onchange: (e) => {
      const on = e.target.checked;
      spJust = true;
      set({ spOn: on, spouse: on ? 'auto' : p.spouse === 'auto' ? 'none' : p.spouse });
      const y = scrollY; draw(); scrollTo(0, y); form.querySelector('#sp-on')?.focus({ preventScroll: true });
    }, id: 'sp-on' }), '配偶者の年齢・年金・収入を計算に入れる'),
    p.spOn ? [
      h('p', { class: 'hint' }, '手取りは、2人を合わせた世帯の金額になります。年金額は配偶者の「ねんきん定期便」の年額を12で割って入れてください。'),
      h('div', { class: 'grid2' },
        field('配偶者の生年月日', h('input', { type: 'date', value: p.spBirth, min: '1930-01-01', max: '1995-12-31', onchange: (e) => { if (e.target.value) { set({ spBirth: e.target.value }); showAge(); } } }), spAge),
        h('span'),
        field('配偶者の基礎年金（65歳の月額）', number(p.spKiso65, (v) => set({ spKiso65: v }), { unit: '円' })),
        field('配偶者の厚生年金（65歳の月額）', number(p.spKosei65, (v) => set({ spKosei65: v }), { unit: '円' }))),
      range('spKisoStart', '配偶者の基礎年金の受給開始', 'spKoseiStart', 'spBirth'), range('spKoseiStart', '配偶者の厚生年金の受給開始', 'spKisoStart', 'spBirth'),
      h('h3', { class: 'sub-head' }, '配偶者の収入'), h('p', { class: 'hint' }, '額面で入れてください。税金と保険料は自動で計算します。働いていなければ、入れなくてかまいません。'),
      phaseEditor('spPhases', true)] : null);
    const spAge = h('b');
    const showAge = () => { const s = state.result?.years[0]; spAge.textContent = s && s.spAge !== null ? `${s.y}年末に${s.spAge}歳（あなたは${s.age}歳）` : ''; };
    showAge();
    clear(form,
      sec('基本', true, h('div', { class: 'grid2' },
        field('生年月日', h('input', { type: 'date', value: p.birth, min: '1940-01-01', max: '1990-12-31', onchange: (e) => e.target.value && set({ birth: e.target.value }) })),
        field('試算を始める年', number(p.startYear, (v) => v >= 2026 && v <= 2070 && set({ startYear: v }), { unit: '年', min: 2026, max: 2070, step: 1 }), '1月から計算します'),
        field('何歳まで見るか', number(p.endAge, (v) => v >= 61 && v <= 100 && set({ endAge: v }), { unit: '歳', min: 61, max: 100, step: 1 })),
        field('配偶者控除', select(p.spouse, [['none', 'なし'], ...(p.spOn ? [['auto', '自動で判定']] : []), ['spouse', 'あり（69歳まで）'], ['spouse70', 'あり（70歳以上）']], (v) => set({ spouse: v })), p.spOn ? '自動：配偶者の年齢と収入から毎年判定' : ''),
        field('前年の年収（額面）', number(p.prevSalary, (v) => set({ prevSalary: v }), { unit: '万円', scale: 10000 }), '始めの年の住民税に使います'))),
      sec('働き方', true, phases,
        h('div', { class: 'grid2' }, field('60歳になったときの月収', number(p.wage60, (v) => set({ wage60: v }), { unit: '万円', scale: 10000 }), '高年齢雇用継続給付の計算に使います')),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p.useKeizoku, onchange: (e) => set({ useKeizoku: e.target.checked }) }), '高年齢雇用継続給付を受ける（雇用保険に5年以上加入）')),
      sec('年金', true, h('p', { class: 'hint' }, '「ねんきん定期便」の65歳からの年額を12で割って入れてください。'),
        h('div', { class: 'grid2' },
          field('基礎年金（65歳の月額）', number(p.kiso65, (v) => set({ kiso65: v }), { unit: '円' }), `満額は${RATES.pension.kisoFull.toLocaleString()}円`),
          field('厚生年金（65歳の月額）', number(p.kosei65, (v) => set({ kosei65: v }), { unit: '円' }), '60歳以降に働いて増える分は自動で足します')),
        range('kisoStart', '基礎年金の受給開始', 'koseiStart', 'birth'), range('koseiStart', '厚生年金の受給開始', 'kisoStart', 'birth'),
        h('div', { class: 'grid2' }, field('加給年金（月額）', number(p.kakyu, (v) => set({ kakyu: v }), { unit: '円' }), `年下の配偶者がいて、厚生年金に20年以上入った人が対象。満額は月${Math.floor(RATES.spouse.kakyuYear / 12).toLocaleString()}円`), p.spOn ? h('p', { class: 'hint' }, '加給年金は、配偶者が65歳になる月で自動的に終わります。') : field('加給年金を受ける年齢', number(p.kakyuUntilAge, (v) => set({ kakyuUntilAge: v }), { unit: '歳まで' })))),
      spouseSec(),
      sec('死亡年の想定', !!(p.deathYear || p.spDeathYear), h('p', { class: 'hint' }, 'ひとりになったあとの暮らしや、必要な貯蓄を確かめるための欄です。空欄なら想定しません。その年の12月まで収入があるものとして計算します。'),
        h('div', { class: 'grid2' },
          deathField('deathYear', 'あなたの死亡年', 'birth'), p.spOn ? deathField('spDeathYear', '配偶者の死亡年', 'spBirth') : null),
        p.spOn ? [h('div', { class: 'grid2' },
          field('遺族厚生年金', select(p.izoku, [['auto', '60歳から'], ['wife', '60歳前も'], ['none', 'なし']], (v) => set({ izoku: v })), '受け取り始める時期。残されるのが妻なら「60歳前も」。厚生年金の加入などが25年以上あることが条件です')),
          h('p', { class: 'hint' }, '2人とも入れると、あとに残る人の死亡年まで計算します。ひとりになったあとの生活費は「暮らしと旅行」で入れます。葬儀などの費用は「大きい出費」に入れてください。')] : h('p', { class: 'hint' }, '入れた年まで計算します。')),
      sec('相続金（入金）', p.inherits.length > 0, h('p', { class: 'hint' }, '親などから受け取る（見込みの）相続金を、年と金額で入れます。相続税や手続きの費用を引いた、手元に残る額を入れてください。入金として、受け取った年の貯蓄に足します。手取りや税金・保険料の計算には入れません。'), itemEditor('inherits', '相続金', '内容（例：父からの相続）', '相続金を追加')),
      sec('大きい出費', p.expenses.length > 0, h('p', { class: 'hint' }, '家の修理、車の買い替え、子どもの結婚、葬儀などを、年と金額で入れます。貯蓄から引き、旅行予算は減らしません。金額は、そのときに払う額を入れてください。'), itemEditor('expenses', '出費', '内容（例：車の買い替え）', '出費を追加')),
      sec('暮らしと旅行', true, h('div', { class: 'grid2' },
        field(p.spOn ? '毎月の生活費（二人暮らし）' : '毎月の生活費', number(p.living, (v) => set({ living: v }), { unit: '万円', scale: 10000 }), '始めの年の物価で'),
        p.spOn ? field('毎月の生活費（一人暮らし）', number(p.livingAlone, (v) => set({ livingAlone: v }), { unit: '万円', scale: 10000 }), '「死亡年の想定」で、ひとりになった年から使います。始めの年の物価で。旅行の取り崩しも同じ割合で変わります') : null,
        field('物価上昇率（年）', number(p.livingUp, (v) => set({ livingUp: v }), { unit: '%', min: -5, max: 10 }), '生活費と、旅行の取り崩し額・上限が毎年この割合で増えます'),
        field('年金の改定率（年）', number(p.pensionUp, (v) => set({ pensionUp: v }), { unit: '%', min: -5, max: 10 }), '年金が毎年増える割合。物価上昇率より低めに入れると、慎重な試算になります'),
        field('家族の手取り（月）', number(p.family, (v) => set({ family: v }), { unit: '万円', scale: 10000 }), p.spOn ? '配偶者の分は「配偶者」の欄に入れてください' : ''),
        field('今の貯蓄', number(p.savings, (v) => set({ savings: v }), { unit: '万円', scale: 10000 })),
        field('貯蓄の利率（年）', number(p.savingsRate, (v) => set({ savingsRate: v }), { unit: '%', max: 20 }), '税引き前の利率。利息から税金20.315%を引いて足します'),
        field('退職金など（手取り）', number(p.lump, (v) => set({ lump: v }), { unit: '万円', scale: 10000 })),
        field('退職金を受け取る年齢', number(p.lumpAge, (v) => set({ lumpAge: Math.round(v) }), { unit: '歳', step: 1 })),
        field('余ったお金を旅行に回す割合', number(p.travelPct, (v) => set({ travelPct: v }), { unit: '%', max: 100 })),
        field('旅行のための取り崩し（年）', number(p.travelDraw, (v) => set({ travelDraw: v }), { unit: '万円', scale: 10000 })),
        field('取り崩す年齢', number(p.travelDrawUntil, (v) => set({ travelDrawUntil: v }), { unit: '歳まで' })),
        field('旅行予算の上限（年）', number(p.travelCap, (v) => set({ travelCap: v }), { unit: '万円', scale: 10000 }), '0なら上限なし'))),
      sec('料率の調整', false, h('p', { class: 'hint' }, `${RATES.label}で計算しています。国民健康保険と介護保険は市区町村で大きく変わるため、通知書の値に合わせると正確になります。`), h('div', { class: 'grid2' },
        field('仕事の社会保険を抜けたあと', select(p.healthMode, [['kokuho', '国民健康保険'], ['ninkei', '任意継続（2年）→国保'], ['fuyo', '家族の扶養']], (v) => set({ healthMode: v }))),
        field('健康保険料率（労使合計）', number(p.healthRate, (v) => set({ healthRate: v }), { unit: '%' }), '協会けんぽ東京は9.85%'),
        field('国保の所得割', number(p.kokuhoRate, (v) => set({ kokuhoRate: v }), { unit: '%' }), '目安の値です'),
        field('国保の均等割（年）', number(p.kokuhoHead, (v) => set({ kokuhoHead: v }), { unit: '円' }), '目安の値です'),
        field('後期高齢者医療の所得割（75歳から）', number(p.koukiRate, (v) => set({ koukiRate: v }), { unit: '%' }), '全国平均は10.42%（令和8・9年度の医療分＋令和8年度の子ども分）'),
        field('後期高齢者医療の均等割（年額・1人）', number(p.koukiHead, (v) => set({ koukiHead: v }), { unit: '円' }), '全国平均は57,434円。都道府県で違います'),
        field('介護保険の基準額（月）', number(p.care1Base, (v) => set({ care1Base: v }), { unit: '円' }), '65歳から。全国平均は6,225円'),
        field('その他の所得控除（年）', number(p.otherDeduction, (v) => set({ otherDeduction: v }), { unit: '万円', scale: 10000 }), 'iDeCo、生命保険料控除など'))));
    refs.forEach((f) => f());
    resultView(out, state.result, { onEvents }); drawBar();
  }
  draw();
  return subscribe(later);
}
