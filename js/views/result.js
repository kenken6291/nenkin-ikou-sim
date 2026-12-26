/** 試算結果の表示（自分の試算と、共有された試算の両方で使う） */
import { h, clear, man, yen, toast, download } from '../ui.js?v=1.7.0';
import { bars, lines, COLORS } from '../charts.js?v=1.7.0';
import { startFactor, compareStarts, ageText, whoText, axisAge } from '../engine.js?v=1.7.0';

/** 期間カードで使う金額の項目。「今の物価」で見せるときに割り戻す */
const MONEY = ['wage', 'bonus', 'business', 'benefit', 'kiso', 'kosei', 'kakyu', 'izoku', 'izokuBase', 'stopped', 'expense', 'incomeTax', 'resident', 'health', 'care', 'pensionPrem', 'empPrem', 'net', 'ownNet',
  'spSalary', 'spWork', 'spKiso', 'spKosei', 'spIzoku', 'spStopped', 'spIncome', 'spCost', 'spIncomeTax', 'spResident', 'spHealth', 'spCare', 'spPensionPrem', 'spKokunen', 'spEmpPrem',
  'family', 'living', 'travel', 'travelSurplus', 'travelDrawn', 'interestM'];
const toReal = (r) => { const x = { ...r }; for (const k of MONEY) x[k] = (r[k] || 0) / r.price; return x; };

/** 働き方と年金の状態が同じ期間ごとにまとめる。real を付けると、始めの年の物価に直した額になる */
export function stagesOf(result, real, splitPlan = true) { // splitPlan: 健康保険が変わるところ（75歳など）でも分ける
  const list = [];
  for (const r of real ? result.months.map(toReal) : result.months) {
    const on = r.kiso + r.kosei > 0;
    const spOn = r.spKiso + r.spKosei > 0;
    // 基礎と厚生で受給開始が違うときも分ける（受け取っていない月を平均に混ぜない）
    const kinds = [r.kiso > 0, r.kosei + r.stopped > 0, r.spKiso > 0, r.spKosei + r.spStopped > 0];
    const key = `${r.phase}|${on}|${spOn}|${kinds}|${splitPlan ? `${r.plan}/${r.spPlan}` : ''}|${r.spPhase}|${r.alive}|${r.spAlive}|${r.izoku + r.spIzoku > 0}`;
    let g = list[list.length - 1];
    if (!g || g.key !== key) list.push(g = { key, kinds, plan: r.plan, spPlan: r.spPlan, phase: r.phase, type: r.type, pension: on, spPension: spOn, alive: r.alive, spAlive: r.spAlive, survivor: r.izoku + r.spIzoku > 0, rows: [] });
    g.rows.push(r);
  }
  return list.filter((g) => g.rows.length >= 3).map((g) => {
    const n = g.rows.length, avg = (k) => g.rows.reduce((t, r) => t + r[k], 0) / n;
    return { ...g, from: g.rows[0], to: g.rows[n - 1], net: avg('net'), ownNet: avg('ownNet'), spNet: avg('spIncome') - avg('spCost'), interest: avg('interestM'), inherit: avg('inherit') * n, work: avg('wage') + avg('bonus') + avg('business'), spIn: avg('spIncome'), pensionIn: avg('kiso') + avg('kosei') + avg('kakyu') + avg('izoku'), travel: avg('travel') * 12, days: g.rows[0].workDays * 12 / 52, weekly: g.rows[0].weekly };
  });
}

/** 上は働き方、下は年金。どこで切り替わるかを1本の線路で見せる */
export function track(result) {
  const { months: ms } = result, n = ms.length, pos = (m) => `${(m / n) * 100}%`;
  const m0 = ms[0].y * 12;
  const seg = (keyOf) => ms.reduce((a, r, i) => { const k = keyOf(r); const l = a[a.length - 1]; if (l && l.k === k) l.n++; else a.push({ k, i, n: 1, r }); return a; }, []);
  const work = seg((r) => r.phase), pen = seg((r) => (r.kiso > 0 ? 1 : 0) + (r.kosei > 0 || r.stopped > 0 ? 2 : 0) || (r.izoku > 0 ? 4 : 0));
  const name = ['', '基礎年金', '厚生年金', '年金', '遺族年金'];
  const spw = result.params.spOn && ms.some((r) => r.spPhase) ? seg((r) => r.spPhase) : null;
  const sp = result.params.spOn ? seg((r) => (r.spKiso > 0 ? 1 : 0) + (r.spKosei > 0 || r.spStopped > 0 ? 2 : 0) || (r.spIzoku > 0 ? 4 : r.spAlive ? 0 : 9)) : null;
  return h('div', { class: 'track', role: 'img', 'aria-label': `移行の流れ。${result.milestones.map((x) => `${x.ym} ${x.label}`).join('、')}` },
    h('div', { class: 'lane' }, work.map((s) => h('span', { class: `seg ${s.r.type === 'none' ? 'off' : 'work'}`, style: `left:${pos(s.i)};width:${pos(s.n)}` }, h('b', {}, s.r.alive === false ? '死亡後（想定）' : s.r.type === 'none' ? '' : s.k)))),
    h('div', { class: 'lane' }, pen.map((s) => h('span', { class: `seg ${s.k ? 'pen' : 'off'}`, style: `left:${pos(s.i)};width:${pos(s.n)}` }, h('b', {}, name[s.k])))),
    spw ? h('div', { class: 'lane' }, spw.map((s) => h('span', { class: `seg ${s.k ? 'spw' : 'off'}`, style: `left:${pos(s.i)};width:${pos(s.n)}` }, h('b', {}, s.k ? `配偶者：${s.k}` : '')))) : null,
    sp ? h('div', { class: 'lane' }, sp.map((s) => h('span', { class: `seg ${s.k && s.k !== 9 ? 'sp' : 'off'}`, style: `left:${pos(s.i)};width:${pos(s.n)}` }, h('b', {}, s.k === 9 ? '死亡後（想定）' : s.k ? `配偶者の${name[s.k]}` : '')))) : null,
    h('div', { class: 'stations' }, result.milestones.filter((x) => x.kind === 'age').map((x) => h('span', { style: `left:${pos(x.m - m0)}` }, x.label))));
}

const planLine = (t) => (t && t !== '家族の扶養' ? `健康保険（${{ 国民健康保険: '国保', 勤め先の健康保険: '勤め先', 後期高齢者医療: '後期高齢者' }[t] || t}）` : '健康保険');
/** 期間カードの内訳。合計が必ず合うように、円に丸めた各行を足して小計を出す */
export function breakdownOf(g, params) {
  const avg = (k) => g.rows.reduce((t, r) => t + (r[k] || 0), 0) / g.rows.length;
  const pick = (list) => list.map(([t, v]) => [t, Math.round(v)]).filter((x) => x[1] !== 0);
  const total = (list) => list.reduce((t, x) => t + x[1], 0);
  const person = (who, income, cost) => { const a = pick(income), b = pick(cost); return { who, income: a, cost: b, net: total(a) - total(b) }; };
  const spSalary = avg('spSalary');
  const people = [
    person('あなた', [['給与', avg('wage')], ['賞与（月割り）', avg('bonus')], ['業務委託などの収入', avg('business')], ['雇用継続給付', avg('benefit')], ['基礎年金', avg('kiso')], ['厚生年金', avg('kosei')], ['加給年金', avg('kakyu')], ['遺族厚生年金', avg('izoku')]],
      [['必要経費', avg('expense')], ['所得税', avg('incomeTax')], ['住民税', avg('resident')], [planLine(g.plan), avg('health')], ['介護保険', avg('care')], ['年金保険料', avg('pensionPrem')], ['雇用保険', avg('empPrem')]]),
    person('配偶者', [['給与・賞与', spSalary], ['業務委託などの収入（経費を引いた額）', avg('spWork') - spSalary], ['基礎年金', avg('spKiso')], ['厚生年金', avg('spKosei')], ['遺族厚生年金', avg('spIzoku')]],
      [['所得税', avg('spIncomeTax')], ['住民税', avg('spResident')], [planLine(g.spPlan), avg('spHealth')], ['介護保険', avg('spCare')], ['年金保険料', avg('spPensionPrem') + avg('spKokunen')], ['雇用保険', avg('spEmpPrem')]]),
  ].filter((x) => x.income.length || x.cost.length);
  const travel = Math.round(avg('travel') * 12), parts = pick([[`家計の余りの${params.travelPct}%`, avg('travelSurplus') * 12], ['貯蓄の取り崩し', avg('travelDrawn') * 12]]);
  const adjust = travel - total(parts);
  if (adjust) parts.push([adjust <= -1000 ? '上限を超えた分など' : '端数の調整', adjust]);
  return { people, net: total(people.map((x) => ['', x.net])), stopped: Math.round(avg('stopped') + avg('spStopped')),
    interest: Math.round(avg('interestM')), izokuBase: Math.round(avg('izokuBase')), inherit: avg('inherit') * g.rows.length,
    home: pick([['家族の手取り', avg('family')], [params.spOn ? (g.alive && g.spAlive ? '生活費（二人）' : '生活費（一人）') : '生活費', -avg('living')]]), travel: { parts, total: travel } };
}
const kindName = (k, w) => (k && w ? '基礎＋厚生' : k ? '基礎だけ' : w ? '厚生だけ' : 'まだ');
function pensionKinds(g, params) {
  const [k, w, sk, sw] = g.kinds, rows = [];
  if (g.alive && (k || w)) rows.push(['受け取る年金', kindName(k, w)]);
  if (params.spOn && g.spAlive && (sk || sw)) rows.push(['配偶者の年金', kindName(sk, sw)]);
  const both = params.spOn && g.alive && g.spAlive;
  if (g.alive && g.plan) rows.push([both ? 'あなたの健康保険' : '健康保険', g.plan.replace('勤め先の健康保険', '勤め先')]);
  if (params.spOn && g.spAlive && g.spPlan) rows.push(['配偶者の健康保険', g.spPlan.replace('勤め先の健康保険', '勤め先')]);
  return rows.length ? h('dl', { class: 'kinds' }, rows.map(([t, v]) => [h('dt', {}, t), h('dd', {}, v)])) : null;
}
/** 年金額のもと。65歳の額と受給開始の年齢を書いて、設定の違いに気づけるようにする */
function pensionNote(g, p, sp) {
  const [k, w] = sp ? g.kinds.slice(2) : g.kinds, birth = sp ? p.spBirth : p.birth;
  const one = (name, base, start) => { const d = (startFactor(birth, start) - 1) * 100; return `${name}は65歳の額 ${yen(base)}を${ageText(start)}から（${Math.abs(d) < 0.05 ? '増減なし' : `${Math.abs(d).toFixed(1)}%${d < 0 ? '減' : '増'}`}）`; };
  const list = [k && one('基礎年金', sp ? p.spKiso65 : p.kiso65, sp ? p.spKisoStart : p.kisoStart), w && one('厚生年金', sp ? p.spKosei65 : p.kosei65, sp ? p.spKoseiStart : p.koseiStart)].filter(Boolean);
  const add = w && (sp ? g.to.spAdd : g.to.ownAdd) >= 1 ? '厚生年金には、60歳以降に働いて増えた分も足しています。' : '';
  return list.length ? h('p', { class: 'bd-note' }, `${list.join('、')}。${add}`) : null;
}
const signed = (v) => (v < 0 ? `−${yen(-v)}` : yen(v));
const openStages = new Set(); // 入力を変えて描き直しても、開いた内訳を閉じない
/** 期間の始めと終わりの月額。年金と生活費が毎年上がっていくことを見せる */
function growth(g, params, real) {
  if (real || g.from.y === g.to.y) return null;
  const row = (t, up, f) => { const a = Math.round(f(g.from)), b = Math.round(f(g.to)); return up && a > 0 && b > 0 ? h('div', { class: 'grow' }, h('dt', {}, `${t}（年${up > 0 ? '＋' : '−'}${Math.abs(up)}%）`), h('dd', {}, `${yen(a)} → ${yen(b)}`)) : null; };
  const rows = [row(params.spOn ? 'あなたの年金' : '年金', params.pensionUp, (x) => x.kiso + x.kosei + x.izoku), params.spOn ? row('配偶者の年金', params.pensionUp, (x) => x.spKiso + x.spKosei + x.spIzoku) : null, row('生活費', params.livingUp, (x) => x.living)].filter(Boolean);
  return rows.length ? [h('h4', {}, `月額の上がり方（${g.from.y}年 → ${g.to.y}年）`), h('dl', {}, rows)] : null;
}
function breakdown(g, params, onToggle, real) {
  const b = breakdownOf(g, params), netName = params.spOn ? '世帯の手取り' : '手取り';
  const line = ([t, v], cls) => h('div', { class: cls }, h('dt', {}, t), h('dd', {}, signed(v)));
  const left = b.net + b.home.reduce((t, x) => t + x[1], 0);
  return h('details', { class: 'bd', open: openStages.has(g.key), ontoggle: (e) => { openStages[e.target.open ? 'add' : 'delete'](g.key); onToggle(); } },
    h('summary', {}, '内訳'),
    h('p', { class: 'bd-unit' }, '月平均'),
    b.people.map((x) => [params.spOn ? h('h4', { class: x.who === '配偶者' ? 'sp' : '' }, x.who) : null,
      h('dl', {}, x.income.map((r) => line(r)), x.cost.map(([t, v]) => line([t, -v], 'minus')), params.spOn ? line([`${x.who}の手取り`, x.net], 'sum') : null), pensionNote(g, params, x.who === '配偶者')]),
    (g.pension || g.spPension) && params.pensionUp !== params.livingUp ? h('p', { class: 'bd-note' }, real ? `年金の改定率（年${params.pensionUp}%）が物価上昇率（年${params.livingUp}%）${params.pensionUp < params.livingUp ? 'より低いため、受け取る円の額は減っていなくても、今の物価に直すと年々小さく見えます' : 'より高いため、今の物価に直しても年々大きく見えます'}。` : `年金は毎年${params.pensionUp}%ずつ改定した、将来の額の平均です。`) : null,
    h('dl', {}, line([netName, b.net], 'sum total'), b.home.map((r) => line(r, r[1] < 0 ? 'minus' : '')), line([left < 0 ? '家計の不足' : '家計の余り', left], 'sum'),
      line(['貯蓄の利子', b.interest]), b.interest ? line([left + b.interest < 0 ? '利子を足した不足' : '利子を足した余り', left + b.interest], 'sum') : null),
    b.interest ? h('p', { class: 'bd-note' }, '利子は税引き後の額で、貯蓄に足されます。旅行に使えるお金の計算には入れていません。') : null,
    g.survivor && b.izokuBase ? h('p', { class: 'bd-note' }, `遺族厚生年金は、亡くなった人の厚生年金 月${yen(b.izokuBase)}がもとです。65歳からは、その4分の3（または夫婦の厚生年金の半分ずつの合計の、多いほう）から、残された人の厚生年金を引いた額になります。`) : null,
    b.stopped > 0 ? h('p', { class: 'bd-note' }, `働いているため止まる厚生年金が、月${yen(b.stopped)}あります（上の額には入っていません）。`) : null,
    b.inherit > 0 ? [h('h4', {}, 'この期間の一度きりの入金'),
      h('dl', {}, g.rows.filter((r) => r.inherit > 0).map((r) => h('div', {}, h('dt', {}, `相続金（${r.y}年）`), h('dd', {}, `＋${yen(r.inherit)}`)))),
      h('p', { class: 'bd-note' }, '受け取った年の貯蓄に足します。毎月の額ではないので、月平均には入れていません。')] : null,
    growth(g, params, real),
    h('h4', {}, '旅行に使えるお金（年）'),
    h('dl', {}, b.travel.parts.map((r) => line(r, r[1] < 0 ? 'minus' : '')), line(['合計', b.travel.total], 'sum')),
    h('p', { class: 'bd-note' }, '旅行の額は1月〜12月の家計で決まるため、年の途中で切り替わる期間は、前後の期間の余りも含みます。'));
}

let realOn = false; // カードを今の物価に直して見せるか。選んだ方をこの端末で覚える
try { realOn = localStorage.getItem('ikou-sim-unit') === 'real'; } catch { /* 保存できない環境 */ }
export function stageCards(result) {
  const y0 = result.years[0].y, canReal = result.params.livingUp !== 0;
  const box = h('div', { class: 'stages' });
  const all = () => [...box.querySelectorAll('details.bd')];
  const btn = h('button', { type: 'button', class: 'text', onclick: () => { const open = !all().every((d) => d.open); all().forEach((d) => { d.open = open; }); } });
  const sync = () => { btn.textContent = all().every((d) => d.open) ? '内訳をすべて閉じる' : '内訳をすべて開く'; };
  const hint = h('p', { class: 'hint' });
  const draw = () => {
    const real = canReal && realOn;
    clear(box, cards(result, sync, real)); sync();
    hint.textContent = real ? `下の枠は、${y0}年の物価に直した額です。グラフと表は、その年に実際に受け取る額（将来の額）です。` : `下の枠は、その年に実際に受け取る額（将来の額）です。物価上昇率 年${result.params.livingUp}%と年金の改定率 年${result.params.pensionUp}%の分だけ、先の期間ほど大きく見えます。`;
  };
  const unit = canReal ? h('select', { 'aria-label': '枠の金額の表し方', value: realOn ? 'real' : 'future', onchange: (e) => { realOn = e.target.value === 'real'; try { localStorage.setItem('ikou-sim-unit', e.target.value); } catch { /* 保存できない環境 */ } draw(); } }, h('option', { value: 'future' }, '将来の額（受け取る額）'), h('option', { value: 'real' }, '今の物価に直した額')) : null;
  draw();
  return [h('div', { class: 'row between stages-tool' }, unit || h('span'), btn), canReal ? hint : null, box];
}
/** 手取りに配偶者の分と利子を足す。表示どおりに足し算が合うよう、0.1万円単位にしてから合計する */
function plusRows(g, params) {
  const r = (v) => Math.round(v / 1000) * 1000;
  const rows = [[g.alive ? 'あなたの手取り' : '配偶者の手取り', r(g.alive ? g.ownNet : g.net)]];
  if (params.spOn && g.alive && g.spAlive) rows.push(['配偶者の手取り', r(g.spNet)]);
  rows.push([`貯蓄の利子${params.savingsRate ? '' : '（利率0%）'}`, r(g.interest)]);
  return [h('dl', { class: 'plus' }, rows.map(([t, v], i) => [h('dt', {}, i ? `${v < 0 ? '−' : '＋'} ${t}` : t), h('dd', {}, man(i ? Math.abs(v) : v))])),
    h('p', { class: 'big-num' }, h('small', {}, '合計 月平均'), h('b', {}, man(rows.reduce((t, x) => t + x[1], 0))))];
}
const cards = (result, onToggle, real) => stagesOf(result, real).map((g) => h('article', { class: `stage ${g.pension ? 'pen' : ''}` },
  h('h3', {}, !g.alive ? '配偶者ひとりの暮らし' : g.type === 'none' ? (g.pension ? '年金の暮らし' : '仕事も年金もない期間') : g.phase, g.type !== 'none' && g.pension ? h('span', {}, '＋年金') : null, g.spPension ? h('span', { class: 'sp' }, g.alive ? '＋配偶者の年金' : '＋年金') : null, g.survivor ? h('span', { class: g.alive ? '' : 'sp' }, '＋遺族年金') : null),
  h('p', { class: 'span' }, g.alive ? `${ageText(Math.max(0, g.from.ageM))}〜${ageText(g.to.ageM)}` : 'あなたの死亡後', g.from.spAgeM !== null ? [h('br'), g.spAlive ? `配偶者 ${ageText(Math.max(0, g.from.spAgeM))}〜${ageText(g.to.spAgeM)}` : '配偶者の死亡後'] : null),
  plusRows(g, result.params),
  g.inherit > 0 ? h('dl', { class: 'once' }, h('dt', {}, '相続金の入金'), h('dd', {}, `＋${man(g.inherit)}`)) : null,
  pensionKinds(g, result.params),
  h('dl', {}, g.alive ? [h('dt', {}, '働く日'), h('dd', {}, g.type === 'none' ? 'なし' : `週${Math.round(g.days * 10) / 10}日`)] : null,
    g.from.spPhase ? [h('dt', {}, '配偶者の働く日'), h('dd', {}, `週${g.from.spWeekDays}日`)] : null,
    h('dt', {}, '旅行に使えるお金'), h('dd', {}, `年 ${man(g.travel)}`)),
  breakdown(g, result.params, onToggle, real)));

const yearTip = (v, sp) => [[sp ? '世帯の手取り' : '手取り', yen(v.net), COLORS.ink], ['仕事', yen(v.work), COLORS.work], ['雇用継続給付', yen(v.benefit), COLORS.benefit], ['基礎年金', yen(v.kiso), COLORS.kiso], ['厚生年金', yen(v.kosei), COLORS.kosei], ['税金', yen(v.incomeTax + v.resident)], ['社会保険料', yen(v.health + v.care + v.pensionPrem + v.empPrem)],
  ['遺族厚生年金', yen(v.izoku), COLORS.kosei], ['配偶者の年金', yen(v.spKiso + v.spKosei), COLORS.spouse], ['配偶者の遺族厚生年金', yen(v.spIzoku), COLORS.spouse], ['配偶者の仕事', yen(v.spWork), COLORS.spouse], ['配偶者の税・保険料', yen(v.spCost)]].filter((x) => x[1] !== '0円');
const SERIES = [{ name: '仕事の収入', color: COLORS.work }, { name: '雇用継続給付', color: COLORS.benefit }, { name: '基礎年金', color: COLORS.kiso }, { name: '厚生年金', color: COLORS.kosei }, { name: '配偶者の収入', color: COLORS.spouse }];

export function resultView(root, result, { withCompare = true, onEvents } = {}) {
  const sp = result.params.spOn, netName = sp ? '世帯の手取り' : '手取り';
  const byAge = new Map(result.years.map((v) => [v.age, v]));
  const ageAxis = (x) => (byAge.has(x) ? axisAge(byAge.get(x)) : `${x}歳`);
  const chart = h('div'), compareBox = h('div');
  let year = 0;
  const title = h('h2');
  const picker = h('select', { 'aria-label': '表示する期間', onchange: (e) => { year = +e.target.value; draw(); } }, h('option', { value: 0 }, '年ごと'), result.years.map((v) => h('option', { value: v.y }, `${v.y}年（${whoText(v)}）の月ごと`)));
  const table = h('div', { class: 'table-box' });
  function draw() {
    picker.value = year;
    title.textContent = year ? `${year}年の月ごとの収入と${netName}` : `年ごとの収入と${netName}`;
    const used = (rows) => SERIES.filter((_, i) => rows.some((d) => d.values[i] > 0));
    const rows = year
      ? result.months.filter((r) => r.y === year).map((r) => ({ label: `${r.month}月`, title: `${year}年${r.month}月（${r.alive ? ageText(r.ageM) : 'あなたの死亡後'}${sp ? `、${r.spAlive ? `配偶者${ageText(r.spAgeM)}` : '配偶者の死亡後'}` : ''}）`, values: [r.wage + r.bonus + r.business, r.benefit, r.kiso, r.kosei + r.kakyu + r.izoku, r.spIncome], mark: Math.max(0, r.net),
        tip: yearTip({ ...r, work: r.wage + r.bonus + r.business, kosei: r.kosei + r.kakyu }, sp) }))
      : result.years.map((v) => ({ y: v.y, label: axisAge(v), sub: `${v.y}`, title: `${v.y}年（${whoText(v)}）`, values: [v.work, v.benefit, v.kiso, v.kosei + v.izoku, v.spIncome], mark: Math.max(0, v.net), tip: yearTip(v, sp) }));
    const keep = used(rows).map((x) => SERIES.indexOf(x));
    clear(chart, bars({ data: rows.map((d) => ({ ...d, values: keep.map((i) => d.values[i]) })), series: keep.map((i) => SERIES[i]), markName: netName, label: title.textContent }));
    clear(table, dataTable(year ? result.months.filter((r) => r.y === year) : result.years, !!year, result));
  }
  draw();
  const last = result.years[result.years.length - 1], bigs = result.years.flatMap((v) => v.bigItems || []), gets = result.years.flatMap((v) => v.inheritItems || []);
  clear(root,
    track(result), stageCards(result),
    result.notes.length ? h('section', { class: 'notes' }, h('h2', {}, '気をつけたいこと'), h('ul', {}, result.notes.map((x) => h('li', {}, x)))) : null,
    h('section', { class: 'card' }, h('div', { class: 'row between' }, title, picker), chart,
      result.years.some((v) => !v.alive) ? h('p', { class: 'hint' }, 'グラフの「配」は、あなたの死亡後の配偶者の年齢です。') : null,
      h('details', {}, h('summary', {}, '表で見る'), table)),
    h('section', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, '旅行に使えるお金と、入れた予定'), onEvents ? h('button', { type: 'button', class: 'main', onclick: onEvents }, '予定と費用を入れる') : null),
      onEvents && !result.years.some((v) => v.travelEvent || v.otherEvent) ? h('p', { class: 'hint' }, '旅行の予定と費用を入れると、その年の予算の横に並びます。') : null,
      bars({ grouped: true, height: 230, label: '旅行予算と予定の費用', series: [{ name: '旅行予算', color: COLORS.budget }, { name: '予定の費用', color: COLORS.ink }],
        data: result.years.map((v) => ({ label: axisAge(v), sub: `${v.y}`, title: `${v.y}年（${whoText(v)}）`, values: [v.travel, v.travelEvent], tip: [['旅行予算', yen(v.travel), COLORS.budget], ['予定の費用', yen(v.travelEvent), COLORS.ink], ['仕事のない日', `約${v.freeDays}日`]] })) })),
    h('section', { class: 'card' }, h('h2', {}, '貯蓄の残り'), h('p', {}, `${last.y}年末（${whoText(last)}）の見込みです。${bigs.length ? `大きい出費 ${bigs.length}件、合計 ${man(bigs.reduce((t, e) => t + e.amount, 0))} を引いています（グラフのだいだい色の丸印）。` : ''}${gets.length ? `相続金の入金 ${gets.length}件、合計 ${man(gets.reduce((t, e) => t + e.amount, 0))} を足しています（グラフの緑の丸印）。` : ''}`),
      h('div', { class: 'two-nums' }, [['旅行予算を引いた場合', last.balance, last.real, COLORS.work], ['旅行予算を引かない場合', last.balanceNoTravel, last.realNoTravel, COLORS.kosei]].map(([t, v, real, c]) => h('div', { style: `border-color:${c}` }, h('small', {}, t), h('b', { class: v < 0 ? 'over' : '' }, man(v)), result.params.livingUp ? h('small', {}, `${result.years[0].y}年の物価で ${man(real)}`) : null))),
      h('p', { class: 'hint' }, `差は、期間中の旅行予算の合計 ${man(result.years.reduce((t, v) => t + v.travel, 0))}${result.years.some((v) => v.travelEvent > v.travel) ? 'と、予算を超えた予定の費用' : ''}${result.params.savingsRate ? 'と、その分の利息' : ''}です。${result.params.savingsRate ? `利息は年${result.params.savingsRate}%で、旅行予算を引いた場合は税引き後の合計で ${man(result.years.reduce((t, v) => t + v.interest, 0))} つきます。` : ''}`),
      lines({ height: 260, label: '貯蓄の推移', lines: [{ name: '旅行予算を引いた場合', color: COLORS.work, points: result.years.map((v) => ({ x: v.age, y: v.balance })) }, { name: '旅行予算を引かない場合', color: COLORS.kosei, points: result.years.map((v) => ({ x: v.age, y: v.balanceNoTravel })) }], xText: ageAxis,
        marks: [...result.years.filter((v) => v.bigExpense > 0).map((v) => ({ x: v.age, y: v.balance })), ...result.years.filter((v) => v.inherit > 0).map((v) => ({ x: v.age, y: v.balanceNoTravel, color: COLORS.kosei }))],
        extra: (x) => [...(byAge.get(x)?.inheritItems || []).map((e) => [e.name || '相続金', `＋${man(e.amount)}`, COLORS.kosei]), ...(byAge.get(x)?.bigItems || []).map((e) => [e.name || '大きい出費', `−${man(e.amount)}`, COLORS.benefit])] })),
    withCompare ? h('section', { class: 'card' }, h('h2', {}, '年金を何歳から受け取るか'), compareBox) : null);
  if (withCompare) {
    const cs = compareStarts(result.params), colors = [COLORS.work, COLORS.benefit, COLORS.kiso, COLORS.kosei];
    const at = (c, age) => c.points.find((p) => p.age === age)?.total;
    const ages = [75, 80, 85, 90, 95].filter((a) => a >= result.years[0].age);
    clear(compareBox, cs.length ? [
      h('p', {}, '基礎年金と厚生年金をあなたが同じ年齢から受け取った場合の、'.concat(netName, 'の累計です。', sp ? '配偶者の年金や' : '', '働き方などの条件は今の入力と同じです。', result.params.deathYear || result.params.spDeathYear ? '死亡年の想定は入れていません。' : '')),
      lines({ label: '受給開始年齢ごとの手取り累計', lines: cs.map((c, i) => ({ name: `${c.start}歳から`, color: colors[i + 4 - cs.length], points: c.points.map((p) => ({ x: p.age, y: p.total })) })), xText: (v) => `${v}歳` }),
      h('div', { class: 'table-box' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'ここまでの累計'), cs.map((c) => h('th', {}, `${c.start}歳から`)))),
        h('tbody', {}, ages.map((a) => { const best = Math.max(...cs.map((c) => at(c, a))); return h('tr', {}, h('th', {}, `${a}歳`), cs.map((c) => h('td', { class: at(c, a) === best ? 'best' : '' }, man(at(c, a))))); }))))] : h('p', {}, '受給開始の年齢を過ぎているため、比較はありません。'));
  }
}

const COLS = [['work', '仕事'], ['benefit', '継続給付'], ['kiso', '基礎年金'], ['kosei', '厚生年金'], ['izoku', '遺族厚生年金'], ['incomeTax', '所得税'], ['resident', '住民税'], ['health', '健康保険'], ['care', '介護保険'], ['pensionPrem', '年金保険料'], ['empPrem', '雇用保険'], ['spKiso', '配偶者の基礎年金'], ['spKosei', '配偶者の厚生年金'], ['spIzoku', '配偶者の遺族厚生年金'], ['spWork', '配偶者の仕事'], ['spCost', '配偶者の税・保険料'], ['net', '手取り'], ['living', '生活費'], ['travel', '旅行予算'], ['bigExpense', '大きい出費'], ['inherit', '相続金（入金）'], ['interest', '利息（税引き後）'], ['balance', '貯蓄（旅行予算を引く）'], ['balanceNoTravel', '貯蓄（引かない）']];
const OPTIONAL = ['interest', 'izoku', 'spIzoku', 'bigExpense', 'inherit']; // 金額があるときだけ出す列
const colsOf = ({ params: { spOn: sp }, years }) => COLS.filter(([k]) => (sp || !k.startsWith('sp')) && (!OPTIONAL.includes(k) || years.some((v) => v[k] > 0))).map(([k, t]) => [k, k === 'net' && sp ? '世帯の手取り' : t]);
const val = (r, k, monthly) => (monthly && k === 'work' ? r.wage + r.bonus + r.business : monthly && k === 'kosei' ? r.kosei + r.kakyu : r[k]);
function dataTable(rows, monthly, result) {
  const COLS = colsOf(result);
  return h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, monthly ? '月' : '年'), COLS.map((c) => h('th', {}, c[1])))),
    h('tbody', {}, rows.map((r) => h('tr', {}, h('th', {}, monthly ? `${r.month}月` : `${r.y}（${axisAge(r)}）`), COLS.map(([k]) => h('td', { class: k === 'net' ? 'strong' : '' }, Math.round(val(r, k, monthly)).toLocaleString()))))));
}
export function csvOf(result) {
  const sp = result.params.spOn, COLS = colsOf(result);
  const line = (a) => a.map((v) => `"${String(v).replace(/"/g, '""').replace(/^(?=[=+@])/, "'")}"`).join(',');
  return [
    line(['年ごと', ...COLS.map((c) => c[1]), '働く日数', '働き方', ...(sp ? ['配偶者の年齢'] : [])]), ...result.years.map((v) => line([`${v.y}（${axisAge(v)}）`, ...COLS.map(([k]) => v[k]), v.workDays, v.phase, ...(sp ? [v.spAlive ? `${v.spAge}歳` : '死亡後'] : [])])), '',
    line(['月ごと', ...COLS.map((c) => c[1]), '年齢', '働き方', ...(sp ? ['配偶者の年齢'] : [])]), ...result.months.map((r) => line([r.ym, ...COLS.map(([k]) => Math.round(val(r, k, true))), r.alive ? ageText(r.ageM) : '死亡後', r.phase, ...(sp ? [r.spAlive ? ageText(r.spAgeM) : '死亡後'] : [])])),
  ].join('\r\n');
}
export const downloadCsv = (title, result) => { download(`${title.replace(/[\\/:*?"<>|]/g, '_')}.csv`, `\uFEFF${csvOf(result)}`, 'text/csv'); toast('CSVを保存しました'); };

/** 読み上げ用の定型文（AIを使わずに作る） */
export function narration(result) {
  const say = (v) => man(v).replace('.0', '');
  const out = [];
  stagesOf(result, false, false).forEach((g, i) => {
    if (!g.alive) { out.push(`配偶者がひとりになってから、配偶者が${ageText(g.from.spAgeM)}から${ageText(g.to.spAgeM)}までは、${g.survivor ? '遺族年金を含めて、' : ''}手取りは月におよそ${say(g.net)}です。`); return; }
    out.push(`${ageText(g.from.ageM)}から${ageText(g.to.ageM)}までは、${g.spAlive === false ? 'ひとりの暮らしで、' : ''}${g.type === 'none' ? '仕事をせず、' : `${g.phase}で週に${Math.round(g.days * 10) / 10}日働き、`}${g.pension ? '年金を受け取って、' : ''}${g.spPension ? '配偶者の年金も入って、' : ''}${result.params.spOn ? '世帯の' : ''}手取りは月におよそ${say(g.net)}です。旅行に使えるのは年におよそ${say(g.travel)}です。`);
  });
  const last = result.years[result.years.length - 1], minus = result.years.find((v) => v.balance < 0);
  out.push(minus ? `貯蓄は${minus.y}年にマイナスになる見込みです。` : `${last.y}年の年末に、貯蓄はおよそ${say(last.balance)}残る見込みです。`);
  return out.join('\n');
}
/** AIに渡す内容。生年月日や名前は入れない */
export function aiContext(result, events) {
  return {
    単位: '円', 手取りの範囲: result.params.spOn ? '配偶者を含む世帯' : '本人', 受給開始: { 基礎年金: ageText(result.params.kisoStart), 厚生年金: ageText(result.params.koseiStart) },
    期間ごと: stagesOf(result).map((g) => ({ 期間: g.alive ? `${ageText(g.from.ageM)}〜${ageText(g.to.ageM)}` : '本人の死亡後（想定）', 働き方: g.phase, 週の勤務日数: g.days, 仕事の月収: Math.round(g.work), 年金の月額: Math.round(g.pensionIn), ...(result.params.spOn ? { 配偶者の仕事: g.from.spPhase || 'なし', 配偶者の年齢: g.spAlive ? `${ageText(Math.max(0, g.from.spAgeM))}〜${ageText(g.to.spAgeM)}` : '死亡後（想定）', 配偶者の収入月額: Math.round(g.spIn) } : {}), 手取り月平均: Math.round(g.net), 旅行予算年額: Math.round(g.travel) })),
    年ごと: result.years.map((v) => ({ 年: v.y, 年齢: whoText(v), 手取り: v.net, 生活費: v.living, 税金: v.incomeTax + v.resident, 社会保険料: v.health + v.care + v.pensionPrem + v.empPrem, 旅行予算: v.travel, 旅行予算を引いた年末の貯蓄: v.balance, 旅行予算を引かない年末の貯蓄: v.balanceNoTravel })),
    貯蓄の利率: `年${result.params.savingsRate}%（税引き前）`, 物価上昇率: `年${result.params.livingUp}%`, 年金の改定率: `年${result.params.pensionUp}%`, 大きい出費: result.years.flatMap((v) => v.bigItems.map((e) => ({ 年: v.y, 内容: e.name, 金額: e.amount }))), 相続金: result.years.flatMap((v) => v.inheritItems.map((e) => ({ 年: v.y, 内容: e.name, 金額: e.amount }))), 注意点: result.notes, 予定: (events || []).slice(0, 20).map((e) => ({ 日付: e.date, 題名: e.title, 場所: e.place, 費用: e.budget })),
  };
}
