/** 試算結果の表示（自分の試算と、共有された試算の両方で使う） */
import { h, clear, man, yen, toast, download } from '../ui.js?v=1.3.2';
import { bars, lines, COLORS } from '../charts.js?v=1.3.2';
import { compareStarts, ageText } from '../engine.js?v=1.3.2';

/** 働き方と年金の状態が同じ期間ごとにまとめる */
export function stagesOf(result) {
  const list = [];
  for (const r of result.months) {
    const on = r.kiso + r.kosei > 0;
    const spOn = r.spKiso + r.spKosei > 0;
    const key = `${r.phase}|${on}|${spOn}|${r.spPhase}`;
    let g = list[list.length - 1];
    if (!g || g.key !== key) list.push(g = { key, phase: r.phase, type: r.type, pension: on, spPension: spOn, rows: [] });
    g.rows.push(r);
  }
  return list.filter((g) => g.rows.length >= 3).map((g) => {
    const n = g.rows.length, avg = (k) => g.rows.reduce((t, r) => t + r[k], 0) / n;
    return { ...g, from: g.rows[0], to: g.rows[n - 1], net: avg('net'), work: avg('wage') + avg('bonus') + avg('business'), spIn: avg('spIncome'), pensionIn: avg('kiso') + avg('kosei') + avg('kakyu'), travel: avg('travel') * 12, days: g.rows[0].workDays * 12 / 52, weekly: g.rows[0].weekly };
  });
}

/** 上は働き方、下は年金。どこで切り替わるかを1本の線路で見せる */
export function track(result) {
  const { months: ms } = result, n = ms.length, pos = (m) => `${(m / n) * 100}%`;
  const m0 = ms[0].y * 12;
  const seg = (keyOf) => ms.reduce((a, r, i) => { const k = keyOf(r); const l = a[a.length - 1]; if (l && l.k === k) l.n++; else a.push({ k, i, n: 1, r }); return a; }, []);
  const work = seg((r) => r.phase), pen = seg((r) => (r.kiso > 0 ? 1 : 0) + (r.kosei > 0 || r.stopped > 0 ? 2 : 0));
  const name = ['', '基礎年金', '厚生年金', '年金'];
  const spw = result.params.spOn && ms.some((r) => r.spPhase) ? seg((r) => r.spPhase) : null;
  const sp = result.params.spOn ? seg((r) => (r.spKiso > 0 ? 1 : 0) + (r.spKosei > 0 || r.spStopped > 0 ? 2 : 0)) : null;
  return h('div', { class: 'track', role: 'img', 'aria-label': `移行の流れ。${result.milestones.map((x) => `${x.ym} ${x.label}`).join('、')}` },
    h('div', { class: 'lane' }, work.map((s) => h('span', { class: `seg ${s.r.type === 'none' ? 'off' : 'work'}`, style: `left:${pos(s.i)};width:${pos(s.n)}` }, h('b', {}, s.r.type === 'none' ? '' : s.k)))),
    h('div', { class: 'lane' }, pen.map((s) => h('span', { class: `seg ${s.k ? 'pen' : 'off'}`, style: `left:${pos(s.i)};width:${pos(s.n)}` }, h('b', {}, name[s.k])))),
    spw ? h('div', { class: 'lane' }, spw.map((s) => h('span', { class: `seg ${s.k ? 'spw' : 'off'}`, style: `left:${pos(s.i)};width:${pos(s.n)}` }, h('b', {}, s.k ? `配偶者：${s.k}` : '')))) : null,
    sp ? h('div', { class: 'lane' }, sp.map((s) => h('span', { class: `seg ${s.k ? 'sp' : 'off'}`, style: `left:${pos(s.i)};width:${pos(s.n)}` }, h('b', {}, s.k ? `配偶者の${name[s.k]}` : '')))) : null,
    h('div', { class: 'stations' }, result.milestones.filter((x) => x.kind === 'age').map((x) => h('span', { style: `left:${pos(x.m - m0)}` }, x.label))));
}

export const stageCards = (result) => h('div', { class: 'stages' }, stagesOf(result).map((g) => h('article', { class: `stage ${g.pension ? 'pen' : ''}` },
  h('h3', {}, g.type === 'none' ? (g.pension ? '年金の暮らし' : '仕事も年金もない期間') : g.phase, g.type !== 'none' && g.pension ? h('span', {}, '＋年金') : null, g.spPension ? h('span', { class: 'sp' }, '＋配偶者の年金') : null),
  h('p', { class: 'span' }, `${ageText(Math.max(0, g.from.ageM))}〜${ageText(g.to.ageM)}`, g.from.spAgeM !== null ? [h('br'), `配偶者 ${ageText(Math.max(0, g.from.spAgeM))}〜${ageText(g.to.spAgeM)}`] : null),
  h('p', { class: 'big-num' }, h('small', {}, g.from.spAgeM !== null ? '世帯の手取り 月平均' : '手取り 月平均'), h('b', {}, man(g.net))),
  h('dl', {}, h('dt', {}, '働く日'), h('dd', {}, g.type === 'none' ? 'なし' : `週${Math.round(g.days * 10) / 10}日`),
    g.from.spPhase ? [h('dt', {}, '配偶者の働く日'), h('dd', {}, `週${g.from.spWeekDays}日`)] : null,
    h('dt', {}, '旅行に使えるお金'), h('dd', {}, `年 ${man(g.travel)}`)))));

const yearTip = (v, sp) => [[sp ? '世帯の手取り' : '手取り', yen(v.net), COLORS.ink], ['仕事', yen(v.work), COLORS.work], ['雇用継続給付', yen(v.benefit), COLORS.benefit], ['基礎年金', yen(v.kiso), COLORS.kiso], ['厚生年金', yen(v.kosei), COLORS.kosei], ['税金', yen(v.incomeTax + v.resident)], ['社会保険料', yen(v.health + v.care + v.pensionPrem + v.empPrem)],
  ['配偶者の年金', yen(v.spKiso + v.spKosei), COLORS.spouse], ['配偶者の仕事', yen(v.spWork), COLORS.spouse], ['配偶者の税・保険料', yen(v.spCost)]].filter((x) => x[1] !== '0円');
const SERIES = [{ name: '仕事の収入', color: COLORS.work }, { name: '雇用継続給付', color: COLORS.benefit }, { name: '基礎年金', color: COLORS.kiso }, { name: '厚生年金', color: COLORS.kosei }, { name: '配偶者の収入', color: COLORS.spouse }];

export function resultView(root, result, { withCompare = true, onEvents } = {}) {
  const sp = result.params.spOn, netName = sp ? '世帯の手取り' : '手取り';
  const spText = (a) => (sp ? `、配偶者${a}歳` : '');
  const chart = h('div'), compareBox = h('div');
  let year = 0;
  const title = h('h2');
  const picker = h('select', { 'aria-label': '表示する期間', onchange: (e) => { year = +e.target.value; draw(); } }, h('option', { value: 0 }, '年ごと'), result.years.map((v) => h('option', { value: v.y }, `${v.y}年（${v.age}歳${spText(v.spAge)}）の月ごと`)));
  const table = h('div', { class: 'table-box' });
  function draw() {
    picker.value = year;
    title.textContent = year ? `${year}年の月ごとの収入と${netName}` : `年ごとの収入と${netName}`;
    const used = (rows) => SERIES.filter((_, i) => rows.some((d) => d.values[i] > 0));
    const rows = year
      ? result.months.filter((r) => r.y === year).map((r) => ({ label: `${r.month}月`, title: `${year}年${r.month}月（${ageText(r.ageM)}${sp ? `、配偶者${ageText(r.spAgeM)}` : ''}）`, values: [r.wage + r.bonus + r.business, r.benefit, r.kiso, r.kosei + r.kakyu, r.spIncome], mark: Math.max(0, r.net),
        tip: yearTip({ ...r, work: r.wage + r.bonus + r.business, kosei: r.kosei + r.kakyu }, sp) }))
      : result.years.map((v) => ({ y: v.y, label: `${v.age}歳`, sub: `${v.y}`, title: `${v.y}年（${v.age}歳${spText(v.spAge)}）`, values: [v.work, v.benefit, v.kiso, v.kosei, v.spIncome], mark: Math.max(0, v.net), tip: yearTip(v, sp) }));
    const keep = used(rows).map((x) => SERIES.indexOf(x));
    clear(chart, bars({ data: rows.map((d) => ({ ...d, values: keep.map((i) => d.values[i]) })), series: keep.map((i) => SERIES[i]), markName: netName, label: title.textContent }));
    clear(table, dataTable(year ? result.months.filter((r) => r.y === year) : result.years, !!year, sp, result.params.savingsRate));
  }
  draw();
  const last = result.years[result.years.length - 1];
  clear(root,
    track(result), stageCards(result),
    result.notes.length ? h('section', { class: 'notes' }, h('h2', {}, '気をつけたいこと'), h('ul', {}, result.notes.map((x) => h('li', {}, x)))) : null,
    h('section', { class: 'card' }, h('div', { class: 'row between' }, title, picker), chart,
      h('details', {}, h('summary', {}, '表で見る'), table)),
    h('section', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, '旅行に使えるお金と、入れた予定'), onEvents ? h('button', { type: 'button', class: 'main', onclick: onEvents }, '予定と費用を入れる') : null),
      onEvents && !result.years.some((v) => v.travelEvent || v.otherEvent) ? h('p', { class: 'hint' }, '旅行の予定と費用を入れると、その年の予算の横に並びます。') : null,
      bars({ grouped: true, height: 230, label: '旅行予算と予定の費用', series: [{ name: '旅行予算', color: COLORS.budget }, { name: '予定の費用', color: COLORS.ink }],
        data: result.years.map((v) => ({ label: `${v.age}歳`, sub: `${v.y}`, title: `${v.y}年（${v.age}歳）`, values: [v.travel, v.travelEvent], tip: [['旅行予算', yen(v.travel), COLORS.budget], ['予定の費用', yen(v.travelEvent), COLORS.ink], ['仕事のない日', `約${v.freeDays}日`]] })) })),
    h('section', { class: 'card' }, h('h2', {}, '貯蓄の残り'), h('p', {}, `${last.y}年末（${last.age}歳）の見込みです。`),
      h('div', { class: 'two-nums' }, [['旅行予算を引いた場合', last.balance, last.real, COLORS.work], ['旅行予算を引かない場合', last.balanceNoTravel, last.realNoTravel, COLORS.kosei]].map(([t, v, real, c]) => h('div', { style: `border-color:${c}` }, h('small', {}, t), h('b', { class: v < 0 ? 'over' : '' }, man(v)), result.params.livingUp ? h('small', {}, `${result.years[0].y}年の物価で ${man(real)}`) : null))),
      h('p', { class: 'hint' }, `差は、期間中の旅行予算の合計 ${man(result.years.reduce((t, v) => t + v.travel, 0))}${result.years.some((v) => v.travelEvent > v.travel) ? 'と、予算を超えた予定の費用' : ''}${result.params.savingsRate ? 'と、その分の利息' : ''}です。${result.params.savingsRate ? `利息は年${result.params.savingsRate}%で、旅行予算を引いた場合は税引き後の合計で ${man(result.years.reduce((t, v) => t + v.interest, 0))} つきます。` : ''}`),
      lines({ height: 260, label: '貯蓄の推移', lines: [{ name: '旅行予算を引いた場合', color: COLORS.work, points: result.years.map((v) => ({ x: v.age, y: v.balance })) }, { name: '旅行予算を引かない場合', color: COLORS.kosei, points: result.years.map((v) => ({ x: v.age, y: v.balanceNoTravel })) }], xText: (v) => `${v}歳` })),
    withCompare ? h('section', { class: 'card' }, h('h2', {}, '年金を何歳から受け取るか'), compareBox) : null);
  if (withCompare) {
    const cs = compareStarts(result.params), colors = [COLORS.work, COLORS.benefit, COLORS.kiso, COLORS.kosei];
    const at = (c, age) => c.points.find((p) => p.age === age)?.total;
    const ages = [75, 80, 85, 90, 95].filter((a) => a >= result.years[0].age);
    clear(compareBox, cs.length ? [
      h('p', {}, '基礎年金と厚生年金をあなたが同じ年齢から受け取った場合の、'.concat(netName, 'の累計です。', sp ? '配偶者の年金や' : '', '働き方などの条件は今の入力と同じです。')),
      lines({ label: '受給開始年齢ごとの手取り累計', lines: cs.map((c, i) => ({ name: `${c.start}歳から`, color: colors[i + 4 - cs.length], points: c.points.map((p) => ({ x: p.age, y: p.total })) })), xText: (v) => `${v}歳` }),
      h('div', { class: 'table-box' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'ここまでの累計'), cs.map((c) => h('th', {}, `${c.start}歳から`)))),
        h('tbody', {}, ages.map((a) => { const best = Math.max(...cs.map((c) => at(c, a))); return h('tr', {}, h('th', {}, `${a}歳`), cs.map((c) => h('td', { class: at(c, a) === best ? 'best' : '' }, man(at(c, a))))); }))))] : h('p', {}, '受給開始の年齢を過ぎているため、比較はありません。'));
  }
}

const COLS = [['work', '仕事'], ['benefit', '継続給付'], ['kiso', '基礎年金'], ['kosei', '厚生年金'], ['incomeTax', '所得税'], ['resident', '住民税'], ['health', '健康保険'], ['care', '介護保険'], ['pensionPrem', '年金保険料'], ['empPrem', '雇用保険'], ['spKiso', '配偶者の基礎年金'], ['spKosei', '配偶者の厚生年金'], ['spWork', '配偶者の仕事'], ['spCost', '配偶者の税・保険料'], ['net', '手取り'], ['living', '生活費'], ['travel', '旅行予算'], ['interest', '利息（税引き後）'], ['balance', '貯蓄（旅行予算を引く）'], ['balanceNoTravel', '貯蓄（引かない）']];
const colsOf = (sp, rate) => COLS.filter(([k]) => (sp || !k.startsWith('sp')) && (rate || k !== 'interest')).map(([k, t]) => [k, k === 'net' && sp ? '世帯の手取り' : t]);
const val = (r, k, monthly) => (monthly && k === 'work' ? r.wage + r.bonus + r.business : monthly && k === 'kosei' ? r.kosei + r.kakyu : r[k]);
function dataTable(rows, monthly, sp, rate) {
  const COLS = colsOf(sp, rate);
  return h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, monthly ? '月' : '年'), COLS.map((c) => h('th', {}, c[1])))),
    h('tbody', {}, rows.map((r) => h('tr', {}, h('th', {}, monthly ? `${r.month}月` : `${r.y}（${r.age}歳）`), COLS.map(([k]) => h('td', { class: k === 'net' ? 'strong' : '' }, Math.round(val(r, k, monthly)).toLocaleString()))))));
}
export function csvOf(result) {
  const sp = result.params.spOn, COLS = colsOf(sp, result.params.savingsRate);
  const line = (a) => a.map((v) => `"${String(v).replace(/"/g, '""').replace(/^(?=[=+@])/, "'")}"`).join(',');
  return [
    line(['年ごと', ...COLS.map((c) => c[1]), '働く日数', '働き方', ...(sp ? ['配偶者の年齢'] : [])]), ...result.years.map((v) => line([`${v.y}（${v.age}歳）`, ...COLS.map(([k]) => v[k]), v.workDays, v.phase, ...(sp ? [`${v.spAge}歳`] : [])])), '',
    line(['月ごと', ...COLS.map((c) => c[1]), '年齢', '働き方', ...(sp ? ['配偶者の年齢'] : [])]), ...result.months.map((r) => line([r.ym, ...COLS.map(([k]) => Math.round(val(r, k, true))), ageText(r.ageM), r.phase, ...(sp ? [ageText(r.spAgeM)] : [])])),
  ].join('\r\n');
}
export const downloadCsv = (title, result) => { download(`${title.replace(/[\\/:*?"<>|]/g, '_')}.csv`, `\uFEFF${csvOf(result)}`, 'text/csv'); toast('CSVを保存しました'); };

/** 読み上げ用の定型文（AIを使わずに作る） */
export function narration(result) {
  const say = (v) => man(v).replace('.0', '');
  const out = [];
  stagesOf(result).forEach((g, i) => {
    out.push(`${ageText(g.from.ageM)}から${ageText(g.to.ageM)}までは、${g.type === 'none' ? '仕事をせず、' : `${g.phase}で週に${Math.round(g.days * 10) / 10}日働き、`}${g.pension ? '年金を受け取って、' : ''}${g.spPension ? '配偶者の年金も入って、' : ''}${result.params.spOn ? '世帯の' : ''}手取りは月におよそ${say(g.net)}です。旅行に使えるのは年におよそ${say(g.travel)}です。`);
  });
  const last = result.years[result.years.length - 1], minus = result.years.find((v) => v.balance < 0);
  out.push(minus ? `貯蓄は${minus.age}歳でマイナスになる見込みです。` : `${last.age}歳の年末に、貯蓄はおよそ${say(last.balance)}残る見込みです。`);
  return out.join('\n');
}
/** AIに渡す内容。生年月日や名前は入れない */
export function aiContext(result, events) {
  return {
    単位: '円', 手取りの範囲: result.params.spOn ? '配偶者を含む世帯' : '本人', 受給開始: { 基礎年金: ageText(result.params.kisoStart), 厚生年金: ageText(result.params.koseiStart) },
    期間ごと: stagesOf(result).map((g) => ({ 期間: `${ageText(g.from.ageM)}〜${ageText(g.to.ageM)}`, 働き方: g.phase, 週の勤務日数: g.days, 仕事の月収: Math.round(g.work), 年金の月額: Math.round(g.pensionIn), ...(result.params.spOn ? { 配偶者の仕事: g.from.spPhase || 'なし', 配偶者の年齢: `${ageText(Math.max(0, g.from.spAgeM))}〜${ageText(g.to.spAgeM)}`, 配偶者の収入月額: Math.round(g.spIn) } : {}), 手取り月平均: Math.round(g.net), 旅行予算年額: Math.round(g.travel) })),
    年ごと: result.years.map((v) => ({ 年: v.y, 年齢: v.age, 手取り: v.net, 生活費: v.living, 税金: v.incomeTax + v.resident, 社会保険料: v.health + v.care + v.pensionPrem + v.empPrem, 旅行予算: v.travel, 旅行予算を引いた年末の貯蓄: v.balance, 旅行予算を引かない年末の貯蓄: v.balanceNoTravel })),
    貯蓄の利率: `年${result.params.savingsRate}%（税引き前）`, 物価上昇率: `年${result.params.livingUp}%`, 年金の改定率: `年${result.params.pensionUp}%`, 注意点: result.notes, 予定: (events || []).slice(0, 20).map((e) => ({ 日付: e.date, 題名: e.title, 場所: e.place, 費用: e.budget })),
  };
}
