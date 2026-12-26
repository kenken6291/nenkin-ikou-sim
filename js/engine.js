/**
 * 計算エンジン（画面にもサーバーにも依存しない純粋な関数だけ）
 * 1月〜12月を月ごとに計算し、所得税は年末に確定させて各月へ割り戻します。
 */
import { RATES } from './rates.js?v=1.7.0';

export const DEFAULT_PARAMS = {
  birth: '1964-06-15',
  startYear: new Date().getFullYear() + 1,
  endAge: 80,
  spouse: 'none',
  prevSalary: 6000000,
  wage60: 400000,
  useKeizoku: true,
  phases: [
    { name: '再雇用', type: 'employee', payMode: 'monthly', monthly: 260000, hourly: 1300, daysPerWeek: 5, hoursPerDay: 7.5, bonus: 300000, untilAge: 65, untilMonth: 0, shaho: 'auto', expenseRate: 0 },
    { name: '65歳からの働き方', type: 'employee', payMode: 'hourly', monthly: 120000, hourly: 1300, daysPerWeek: 3, hoursPerDay: 6, bonus: 0, untilAge: 70, untilMonth: 0, shaho: 'auto', expenseRate: 0 },
  ],
  kiso65: RATES.pension.kisoFull,
  kosei65: 100000,
  kisoStart: 780,   // 受給開始（月齢）780 = 65歳0か月
  koseiStart: 780,
  kakyu: 0, kakyuUntilAge: 70,
  healthMode: 'kokuho',
  living: 230000, livingAlone: 161000, // 配偶者を入れたときは、ふたりの間とひとりになったあとの生活費
  // 死亡年の想定（0 = 想定しない）。その年の12月まで収入があるものとして計算する
  deathYear: 0, spDeathYear: 0, izoku: 'auto',
  expenses: [],     // 大きい出費 { name, year, amount }
  inherits: [],     // 相続金（相続税などを引いた額） { name, year, amount }
  family: 0,
  // 配偶者（spOn が true のときだけ計算に入る）
  spOn: false, spBirth: '1967-04-10',
  spKiso65: RATES.pension.kisoFull, spKosei65: 20000, spKisoStart: 780, spKoseiStart: 780,
  spPhases: [],     // 配偶者の働き方（fromAge〜untilAge の期間だけ収入がある）
  savings: 10000000, savingsRate: 0,   // 利率は年%（税引き前）
  lump: 0, lumpAge: 65,
  otherDeduction: 0,
  travelPct: 30, travelDraw: 200000, travelDrawUntil: 75, travelCap: 0,
  pensionUp: 0, livingUp: 0,
  koukiRate: RATES.kouki.incomeRate * 100, koukiHead: RATES.kouki.perHead,
  healthRate: RATES.health.rate * 100,
  kokuhoRate: RATES.kokuho.incomeRate * 100, kokuhoHead: RATES.kokuho.perHead,
  care1Base: RATES.care1.base,
};

const HEALTH_GRADES = [58, 68, 78, 88, 98, 104, 110, 118, 126, 134, 142, 150, 160, 170, 180, 190, 200, 220, 240, 260,
  280, 300, 320, 340, 360, 380, 410, 440, 470, 500, 530, 560, 590, 620, 650, 680, 710, 750, 790, 830, 880, 930, 980,
  1030, 1090, 1150, 1210, 1270, 1330, 1390].map((v) => v * 1000);

const num = (v, d = 0) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);

/** 標準報酬月額（健康保険の等級） */
export function healthStd(wage) {
  for (let i = HEALTH_GRADES.length - 1; i > 0; i--) {
    if (wage >= (HEALTH_GRADES[i] + HEALTH_GRADES[i - 1]) / 2) return HEALTH_GRADES[i];
  }
  return HEALTH_GRADES[0];
}
export function pensionStd(wage, ym, R = RATES) {
  const cap = R.pension.stdCaps.find((c) => ym >= c.from).cap;
  let s = healthStd(wage);
  // 65万円より上の等級は健保と区切りが違うため、上限で丸める
  return clamp(s, R.pension.stdMin, cap);
}

export function salaryDeduction(y, s, R = RATES) {
  let d;
  if (s <= 1800000) d = s * 0.4 - 100000;
  else if (s <= 3600000) d = s * 0.3 + 80000;
  else if (s <= 6600000) d = s * 0.2 + 440000;
  else if (s <= 8500000) d = s * 0.1 + 1100000;
  else d = 1950000;
  return Math.min(s, Math.max(R.incomeTax.salaryMin(y), d));
}
export function pensionDeduction(p, over65) {
  let d;
  if (p <= 4100000) d = p * 0.25 + 275000;
  else if (p <= 7700000) d = p * 0.15 + 685000;
  else if (p <= 10000000) d = p * 0.05 + 1455000;
  else d = 1955000;
  return Math.min(p, Math.max(over65 ? 1100000 : 600000, d));
}
/** 1年分の所得 */
export function incomeOf({ y, salary = 0, pension = 0, business = 0, over65 = false }, R = RATES) {
  let sal = salary - salaryDeduction(y, salary, R);
  const pen = pension - pensionDeduction(pension, over65);
  if (sal > 0 && pen > 0) sal -= Math.max(0, Math.min(sal, 100000) + Math.min(pen, 100000) - 100000);
  return { salaryIncome: sal, pensionIncome: pen, business, total: sal + pen + business };
}
/** 配偶者の所得から、所得税と住民税の控除額を出す */
export function spouseDeduction(ownTotal, spTotal, over70, R = RATES) {
  const s = R.spouse;
  if (ownTotal > s.ownLimit) return { income: 0, resident: 0 };
  if (spTotal <= s.main) { const k = over70 ? 'spouse70' : 'spouse'; return { income: R.incomeTax.spouse[k], resident: R.residentTax.spouse[k] }; }
  if (spTotal <= s.full) return { income: 380000, resident: 330000 };
  const row = s.steps.find((x) => spTotal <= x[0]);
  return row ? { income: row[1], resident: row[2] } : { income: 0, resident: 0 };
}
/** spouse は 'none' などの選択肢、または { income, resident, dependent } */
const spDed = (spouse, kind, R) => (typeof spouse === 'object' ? spouse[kind] : R[kind === 'income' ? 'incomeTax' : 'residentTax'].spouse[spouse]);
export function incomeTaxOf(y, total, deductions, spouse, R = RATES) {
  const t = Math.floor(Math.max(0, total - deductions - R.incomeTax.basic(y, total) - spDed(spouse, 'income', R)) / 1000) * 1000;
  const b = R.incomeTax.brackets.find((x) => t <= x[0]);
  return Math.floor(Math.max(0, t * b[1] - b[2]) * (1 + R.incomeTax.surtax) / 100) * 100;
}
export function residentTaxOf(total, deductions, spouse, R = RATES) {
  const r = R.residentTax;
  const dep = typeof spouse === 'object' ? spouse.dependent : spouse !== 'none';
  if (total <= (dep ? r.exemptSpouse : r.exemptSingle)) return 0;
  const t = Math.floor(Math.max(0, total - deductions - r.basic - spDed(spouse, 'resident', R)) / 1000) * 1000;
  return Math.floor(Math.max(0, t * r.rate - (t > 0 ? r.adjust : 0)) / 100) * 100 + r.flat;
}
/** 高年齢雇用継続給付（月額と支給率） */
export function keizokuBenefit(wage, wage60, oldRule, R = RATES) {
  const e = R.employment;
  const base = Math.min(wage60, e.wage60Cap);
  if (!(base > 0) || !(wage > 0) || wage >= e.benefitWageCap) return { amount: 0, rate: 0 };
  const r = wage / base;
  if (r >= 0.75) return { amount: 0, rate: 0 };
  let a = oldRule
    ? (r <= 0.61 ? wage * 0.15 : (-183 * wage + 137.25 * base) / 280)
    : (r <= 0.64 ? wage * 0.10 : (-64 * wage + 48 * base) / 110);
  a = Math.min(a, e.benefitWageCap - wage);
  if (a <= e.benefitMin) return { amount: 0, rate: 0 };
  return { amount: Math.floor(a), rate: a / wage };
}

/** 以前の版で保存した「配偶者の仕事の手取り」を、額面の働き方に置き換える */
export function migrate(input) {
  const p = { ...(input || {}) };
  if (num(p.spWork) > 0 && !(p.spPhases && p.spPhases.length)) {
    const own = p.spWork >= 90000;
    p.spPhases = [{ name: '配偶者の仕事', type: 'employee', payMode: 'monthly', monthly: Math.round(own ? p.spWork / 0.82 : p.spWork), hourly: 1200, daysPerWeek: own ? 5 : 3, hoursPerDay: own ? 7 : 5, bonus: 0, fromAge: 15, untilAge: num(p.spWorkUntil, 65), untilMonth: 0, shaho: own ? 'yes' : 'no', expenseRate: 0 }];
  }
  delete p.spWork; delete p.spWorkUntil;
  // 以前の版の「2人のときの何%」を金額に置き換える
  if (p.livingAlone === undefined && (p.living !== undefined || p.aloneLiving !== undefined)) p.livingAlone = Math.round(num(p.living, DEFAULT_PARAMS.living) * clamp(num(p.aloneLiving, 70), 0, 150) / 100);
  delete p.aloneLiving;
  return p;
}
const cleanPhase = (f, minAge) => ({
  name: String(f.name || '働き方').slice(0, 30),
  type: ['employee', 'gig', 'none'].includes(f.type) ? f.type : 'employee',
  payMode: f.payMode === 'hourly' ? 'hourly' : 'monthly',
  monthly: Math.max(0, num(f.monthly)), hourly: Math.max(0, num(f.hourly)),
  daysPerWeek: clamp(num(f.daysPerWeek), 0, 7), hoursPerDay: clamp(num(f.hoursPerDay), 0, 24),
  bonus: Math.max(0, num(f.bonus)),
  untilAge: clamp(Math.round(num(f.untilAge, 65)), minAge, 100), untilMonth: clamp(Math.round(num(f.untilMonth)), 0, 11),
  shaho: ['auto', 'yes', 'no'].includes(f.shaho) ? f.shaho : 'auto',
  expenseRate: clamp(num(f.expenseRate), 0, 100),
});

/** 入力の抜けや範囲外を直す */
export function normalize(input) {
  const p = { ...DEFAULT_PARAMS, ...migrate(input) };
  for (const k of Object.keys(DEFAULT_PARAMS)) {
    if (typeof DEFAULT_PARAMS[k] === 'number') p[k] = num(p[k], DEFAULT_PARAMS[k]);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.birth) || Number.isNaN(Date.parse(p.birth))) p.birth = DEFAULT_PARAMS.birth;
  p.spOn = p.spOn === true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.spBirth) || Number.isNaN(Date.parse(p.spBirth))) p.spBirth = DEFAULT_PARAMS.spBirth;
  for (const k of ['spKiso65', 'spKosei65']) p[k] = Math.max(0, p[k]);
  if (!['none', 'auto', 'spouse', 'spouse70'].includes(p.spouse)) p.spouse = 'none';
  if (p.spouse === 'auto' && !p.spOn) p.spouse = 'none';
  if (!['kokuho', 'ninkei', 'fuyo'].includes(p.healthMode)) p.healthMode = 'kokuho';
  p.startYear = clamp(Math.round(p.startYear), 2026, 2070);
  p.endAge = clamp(Math.round(p.endAge), 61, 100);
  for (const k of ['prevSalary', 'wage60', 'kiso65', 'kosei65', 'kakyu', 'living', 'livingAlone', 'family', 'lump', 'otherDeduction',
    'travelDraw', 'travelCap', 'kokuhoHead', 'care1Base']) p[k] = Math.max(0, p[k]);
  if (!['auto', 'wife', 'none'].includes(p.izoku)) p.izoku = 'auto';
  p.deathYear = Math.round(p.deathYear) >= p.startYear && p.deathYear <= 2100 ? Math.round(p.deathYear) : 0;
  p.spDeathYear = p.spOn && Math.round(p.spDeathYear) >= p.startYear && p.spDeathYear <= 2100 ? Math.round(p.spDeathYear) : 0;
  for (const k of ['expenses', 'inherits']) p[k] = (Array.isArray(p[k]) ? p[k] : []).slice(0, 50).map((e) => ({ name: String(e.name || '').slice(0, 40), year: Math.round(num(e.year)), amount: Math.max(0, num(e.amount)) }));
  p.savingsRate = clamp(p.savingsRate, 0, 20);
  p.travelPct = clamp(p.travelPct, 0, 100);
  p.pensionUp = clamp(p.pensionUp, -5, 10); p.livingUp = clamp(p.livingUp, -5, 10);
  p.healthRate = clamp(p.healthRate, 0, 20); p.kokuhoRate = clamp(p.kokuhoRate, 0, 30); p.koukiRate = clamp(p.koukiRate, 0, 30); p.koukiHead = Math.max(0, p.koukiHead);
  for (const [a, b] of [['kisoStart', 'koseiStart'], ['spKisoStart', 'spKoseiStart']]) {
    p[a] = clamp(Math.round(p[a]), 720, 900); p[b] = clamp(Math.round(p[b]), 720, 900);
    // 繰上げは基礎・厚生を同時に請求する決まり
    if (p[a] < 780 || p[b] < 780) p[a] = p[b] = Math.min(p[a], p[b]);
    // 繰下げは66歳0か月から
    for (const k of [a, b]) if (p[k] > 780 && p[k] < 792) p[k] = 792;
  }
  p.phases = (Array.isArray(p.phases) ? p.phases : []).slice(0, 8).map((f) => cleanPhase(f, 55))
    .sort((a, b) => (a.untilAge * 12 + a.untilMonth) - (b.untilAge * 12 + b.untilMonth));
  p.spPhases = (Array.isArray(p.spPhases) ? p.spPhases : []).slice(0, 8)
    .map((f) => ({ ...cleanPhase(f, 16), fromAge: clamp(Math.round(num(f.fromAge, 15)), 15, 100) })).sort((a, b) => a.fromAge - b.fromAge);
  return p;
}

export const ymOf = (m) => `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`;
export const ageText = (months) => `${Math.floor(months / 12)}歳${months % 12 ? `${months % 12}か月` : ''}`;
export const phaseMonthly = (f) => (f.type === 'none' ? 0 : f.payMode === 'hourly' ? Math.round(f.hourly * f.hoursPerDay * f.daysPerWeek * 52 / 12) : f.monthly);
export const phaseShaho = (f) => f.type === 'employee' && (f.shaho === 'yes' || (f.shaho === 'auto' && f.daysPerWeek * f.hoursPerDay >= 20));

/** 受給開始の月齢から、65歳の額に対する倍率を出す */
export function startFactor(birth, start, R = RATES) {
  const early = birth <= R.pension.earlyOldBirthTo ? R.pension.earlyRateOld : R.pension.earlyRate;
  return start < 780 ? 1 - early * (780 - start) : 1 + R.pension.lateRate * (start - 780);
}
/** 生年月日 → 年齢の基準になる月（誕生日の前日の月）と、誕生月 */
function birthMonths(birth) {
  const [y, m, d] = birth.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 1, d - 1));
  return { m0: prev.getUTCFullYear() * 12 + prev.getUTCMonth(), birthday: y * 12 + m - 1 };
}

export function simulate(input, events = [], R = RATES) {
  const p = normalize(input);
  // 法律上の年齢は誕生日の前日に上がる
  const { m0, birthday: birthdayMonth } = birthMonths(p.birth);
  const at = (months) => m0 + months;
  const A60 = at(720), A65 = at(780), A70 = at(840), M75 = birthdayMonth + 900;
  const Y0 = p.startYear;
  // 最後に残る人の死亡年が決まっていれば、その年まで計算する
  const lastDeath = !p.spOn ? p.deathYear : p.deathYear && p.spDeathYear ? Math.max(p.deathYear, p.spDeathYear) : 0;
  const Y1 = lastDeath || Math.max(Y0, Math.floor(at(p.endAge * 12) / 12));
  const deadM = p.deathYear ? p.deathYear * 12 + 11 : Infinity, spDeadM = p.spDeathYear ? p.spDeathYear * 12 + 11 : Infinity;
  const hr = p.healthRate / 100;

  // ---- 年金の増減率
  const kS = p.kisoStart, wS = p.koseiStart;
  const kisoFactor = startFactor(p.birth, kS, R);
  const koseiEarly = wS < 780 ? startFactor(p.birth, wS, R) : 1;
  let koseiBase = p.kosei65 * koseiEarly;   // 在職調整の対象になる本体
  let deferAdd = wS > 780 && at(wS) + 1 < Y0 * 12 ? p.kosei65 * R.pension.lateRate * (wS - 780) : 0; // 試算より前に繰下げ受給を始めている場合
  let ratioSum = 0, ratioN = 0;
  let pending = 0, prevInsured = false;     // 60歳以降の加入で増える厚生年金

  // ---- 配偶者
  const sb = birthMonths(p.spBirth), sAt = (months) => sb.m0 + months;
  const S65 = sAt(780), S75 = sb.birthday + 900;
  const S70 = sAt(840), sS = p.spKoseiStart;
  const spKisoF = startFactor(p.spBirth, p.spKisoStart, R), spKoseiF = startFactor(p.spBirth, sS, R);
  const spPhaseAt = (m) => (p.spOn ? p.spPhases.find((f) => m > sAt(f.fromAge * 12) && m <= sAt(f.untilAge * 12 + f.untilMonth)) : null) || null;
  let spBase = p.spKosei65 * Math.min(1, spKoseiF), spPending = 0, spPrevIns = false, spRatio = 0, spRatioN = 0;
  let spDefer = sS > 780 && sAt(sS) + 1 < Y0 * 12 ? p.spKosei65 * (spKoseiF - 1) : 0; // 試算より前に繰下げ受給を始めている場合
  const spTaxOf = (y, { salary, business, pension }, ded) => {
    const over65 = y * 12 + 11 >= S65, inc = incomeOf({ y, salary, business, pension, over65 }, R);
    return { total: inc.total, over65, pensionIncome: inc.pensionIncome, pensionGross: pension, taxable: salary + business + pension,
      incomeTax: incomeTaxOf(y, inc.total, ded, 'none', R), resident: residentTaxOf(inc.total, ded, 'none', R) };
  };
  /** 試算を始める前の年。働き方は始めの年と同じだったとみなす */
  const spPast = (y) => {
    const f = spPhaseAt(Y0 * 12), year = f ? phaseMonthly(f) * 12 : 0;
    const salary = f && f.type === 'employee' ? year + f.bonus : 0, business = f && f.type === 'gig' ? year * (1 - f.expenseRate / 100) : 0;
    let pension = 0;
    for (let m = y * 12; m < y * 12 + 12; m++) pension += (m > sAt(p.spKisoStart) ? p.spKiso65 * spKisoF : 0) + (m > sAt(sS) ? p.spKosei65 * spKoseiF : 0);
    return spTaxOf(y, { salary, business, pension }, salary * (f && phaseShaho(f) ? 0.15 : 0));
  };
  const spTax = {};
  if (p.spOn) { spTax[Y0 - 1] = spPast(Y0 - 1); spTax[Y0 - 2] = spPast(Y0 - 2); }
  /** 本人の税金で使う配偶者控除 */
  const spouseFor = (y, ownTotal) => {
    if (p.spOn && y * 12 > spDeadM) return 'none';
    if (p.spouse !== 'auto') return p.spouse;
    const d = spouseDeduction(ownTotal, spTax[y].total, y * 12 + 11 >= sAt(840), R);
    return { ...d, dependent: spTax[y].total <= R.spouse.main };
  };

  // ---- 前年の所得（住民税・国保・介護の計算に使う）
  const tax = {};
  const past = (y) => {
    const inc = incomeOf({ y, salary: p.prevSalary }, R);
    const ded = p.prevSalary * 0.15 + p.otherDeduction;
    return { total: inc.total, over65: false, pensionIncome: 0, pensionGross: 0, resident: residentTaxOf(inc.total, ded, spouseFor(y, inc.total), R) };
  };
  tax[Y0 - 1] = past(Y0 - 1); tax[Y0 - 2] = past(Y0 - 2);

  // 均等割の軽減は、世帯の所得と人数で決まる
  const cutOf = (list) => {
    const n = list.length;
    const judge = list.reduce((a, t) => a + t.total - (t.over65 ? Math.min(150000, t.pensionIncome) : 0), 0);
    return judge <= 430000 ? 0.7 : judge <= 430000 + R.kokuho.cut5 * n ? 0.5 : judge <= 430000 + R.kokuho.cut2 * n ? 0.2 : 0;
  };
  const kokuhoYear = (t, care, cut) => {
    const base = Math.max(0, t.total - 430000);
    const rate = p.kokuhoRate / 100 + (care ? R.kokuho.care2Rate : 0);
    const head = p.kokuhoHead + (care ? R.kokuho.care2PerHead : 0);
    return Math.min(R.kokuho.cap, base * rate + head * (1 - cut));
  };
  const koukiYear = (t, cut) => {
    const base = Math.max(0, t.total - 430000);
    return Math.min(R.kouki.cap, base * p.koukiRate / 100 + p.koukiHead * (1 - cut));
  };
  const care1Year = (t, other) => {
    // 本人は非課税でも、夫婦の片方が課税なら段階が上がる
    if (t.resident <= 0 && other && other.resident > 0) return p.care1Base * 12 * (t.pensionGross + Math.max(0, t.total - t.pensionIncome) <= R.care1.exempt[0][0] ? 0.9 : 1);
    const key = t.resident > 0 ? t.total : t.pensionGross + Math.max(0, t.total - t.pensionIncome);
    const row = (t.resident > 0 ? R.care1.taxed : R.care1.exempt).find((x) => key <= x[0]);
    return p.care1Base * 12 * row[1];
  };

  /** 遺族厚生年金（月額）。dead: 亡くなった人の報酬比例部分、base: 自分の老齢厚生年金の本体、full: 繰下げの増額も含めた額 */
  const survivorPension = ({ dead, age, kiso, kosei, base, full, early }) => {
    if (p.izoku === 'none' || (age < 720 && !early)) return { amount: 0, replace: false };
    const three = dead * R.survivor.base;
    // 65歳までは、自分の老齢年金とどちらか多いほうを選ぶ
    if (age <= 780) return three > kiso + kosei ? { amount: three, replace: true } : { amount: 0, replace: false };
    // 65歳からは自分の厚生年金が優先で、差額だけを受け取る
    return { amount: Math.max(0, Math.max(three, (dead + base) * R.survivor.half) - full), replace: false };
  };
  let ownAccrued = 0, spAccrued = 0; // 60歳以降の加入で増えた分の合計

  const evByMonth = {};
  for (const e of events) {
    if (!/^\d{4}-\d{2}/.test(e.date || '')) continue;
    (evByMonth[e.date.slice(0, 7)] ||= []).push(e);
  }

  const months = [], years = [];
  let keepBalance = p.savings; // 旅行にまったく使わなかった場合の貯蓄
  let balance = p.savings, lastStd = 0, shahoEnd = null;
  let fukkin = false, spKokunenNote = false, spStopNote = false, izokuNote = false;

  for (let y = Y0; y <= Y1; y++) {
    const rows = [];
    for (let i = 0; i < 12; i++) {
      const m = y * 12 + i, ym = ymOf(m);
      const ageM = m - m0;
      const alive = m <= deadM, spAlive = p.spOn && m <= spDeadM;
      const f = alive ? p.phases.find((x) => m <= at(x.untilAge * 12 + x.untilMonth)) : null;
      const type = f ? f.type : 'none';
      const wage = f && type === 'employee' ? phaseMonthly(f) : 0;
      const bonus = f && type === 'employee' && (i === 5 || i === 11) ? Math.round(f.bonus / 2) : 0;
      const business = f && type === 'gig' ? phaseMonthly(f) : 0;
      const weekly = f && type !== 'none' ? f.daysPerWeek * f.hoursPerDay : 0;
      const fullLike = !!f && phaseShaho(f) && wage > 0;
      const inShaho = fullLike && m < M75;
      const insured = fullLike && m < A70;
      const empIns = type === 'employee' && weekly >= 20 && wage > 0;
      const upP = Math.pow(1 + p.pensionUp / 100, Math.max(0, i >= 3 ? y - Y0 : y - Y0 - 1));
      const upL = Math.pow(1 + p.livingUp / 100, y - Y0);

      const hs = inShaho ? healthStd(wage) : 0;
      const ps = fullLike ? pensionStd(wage, ym, R) : 0;
      const bh = Math.floor(bonus / 1000) * 1000, bp = Math.min(bh, R.pension.bonusCap);

      // ---- 年金の土台の更新
      if (m === A65 + 1) { if (wS < 780) koseiBase += pending; else koseiBase = p.kosei65 + pending; pending = 0; }
      const started = alive && m > at(wS);
      if (m > A65 && pending > 0 && ((i === 9) || (prevInsured && !insured))) { koseiBase += pending; pending = 0; }

      // ---- 在職老齢年金
      const annualBonus = f && type === 'employee' ? Math.min(f.bonus, R.pension.bonusCap * 2) : 0;
      const soho = fullLike ? ps + annualBonus / 12 : 0;
      const kb = koseiBase * upP;
      let stop = fullLike ? clamp((kb + soho - R.pension.zaishokuLimit) / 2, 0, kb) : 0;
      if (wS > 780 && m > A65 && m <= at(wS)) { ratioSum += kb > 0 ? 1 - stop / kb : 1; ratioN++; }
      if (wS > 780 && m === at(wS) + 1) deferAdd = koseiBase * R.pension.lateRate * (wS - 780) * (ratioN ? ratioSum / ratioN : 1);

      // ---- 高年齢雇用継続給付（65歳になる月まで）
      let benefit = 0;
      if (p.useKeizoku && empIns && m >= A60 && m <= A65) {
        const b = keizokuBenefit(wage, p.wage60, p.birth <= R.employment.oldRuleBirthTo, R);
        benefit = b.amount;
        if (started && benefit > 0) stop = Math.min(kb, stop + ps * b.rate * 0.4);
      }

      let kiso = alive && m > at(kS) ? p.kiso65 * kisoFactor * upP : 0;
      let kosei = started ? kb - stop + deferAdd * upP : 0;
      const kakyu = p.kakyu > 0 && started && m > A65 && kb - stop > 0 && m <= (p.spOn ? Math.min(S65, spDeadM) : at(p.kakyuUntilAge * 12)) ? p.kakyu * upP : 0;
      const stopped = started ? stop : 0;
      if (stopped > 0) fukkin = true;
      let izoku = 0, izokuBase = 0; // izokuBase: 亡くなった人の厚生年金（遺族年金の計算のもと）
      if (p.spOn && alive && !spAlive) {
        const v = survivorPension({ dead: (p.spKosei65 + spAccrued) * upP, age: ageM, kiso, kosei, base: kb, full: kb + (started ? deferAdd * upP : 0) });
        izoku = v.amount; izokuBase = (p.spKosei65 + spAccrued) * upP;
        if (v.replace) { kiso = 0; kosei = 0; }
      }

      // ---- 社会保険料
      const prevTax = tax[i >= 3 ? y - 1 : y - 2] || tax[y - 1];
      const care2 = ageM >= 480 && m < A65;
      const prevSp = spAlive ? spTax[i >= 3 ? y - 1 : y - 2] : null;
      const cut = cutOf([alive ? prevTax : null, prevSp].filter(Boolean));
      let health = 0, care = 0, pensionPrem = 0, plan = ''; // plan: 入っている健康保険
      if (!alive) { /* 負担なし */ } else if (inShaho) {
        const b = hs + bh;
        plan = '勤め先の健康保険';
        health = b * (hr + R.health.kodomo) / 2;
        if (care2) care = b * R.health.care2 / 2;
        lastStd = hs; shahoEnd = null;
      } else {
        if (shahoEnd === null && lastStd) shahoEnd = m;
        if (m >= M75) { plan = '後期高齢者医療'; health = koukiYear(prevTax, cut) / 12; }
        else if (p.healthMode === 'fuyo') plan = '家族の扶養';
        else if (p.healthMode === 'ninkei' && lastStd && m < shahoEnd + 24) {
          const s = Math.min(lastStd, R.health.ninkeiStdCap);
          plan = '任意継続';
          health = s * (hr + R.health.kodomo);
          if (care2) care = s * R.health.care2;
        } else { plan = '国民健康保険'; health = kokuhoYear(prevTax, care2, cut) / 12; }
      }
      if (alive && m >= A65) care = care1Year(prevTax, prevSp) / 12;
      if (insured) pensionPrem = (ps + bp) * R.pension.premium / 2;
      else if (alive && m < A60) pensionPrem = R.pension.kokunen;
      const empPrem = empIns ? (wage + bonus) * R.employment.rate : 0;
      const resident = alive ? (tax[i >= 5 ? y - 1 : y - 2] || tax[y - 1]).resident / 12 : 0;

      // ---- 配偶者の収入と負担
      const sp = { spPlan: '', spPhase: '', spWeekDays: 0, spIzoku: 0, izokuBase: 0, spKiso: 0, spKosei: 0, spStopped: 0, spWork: 0, spSalary: 0, spHealth: 0, spCare: 0, spKokunen: 0, spPensionPrem: 0, spEmpPrem: 0, spIncomeTax: 0, spResident: 0 };
      if (spAlive) {
        const a = m - sb.m0, g = spPhaseAt(m), pay = g ? phaseMonthly(g) : 0;
        const emp = !!g && g.type === 'employee', gw = emp ? pay : 0, gb = emp && (i === 5 || i === 11) ? Math.round(g.bonus / 2) : 0;
        const full = emp && gw > 0 && phaseShaho(g), ownIns = full && m < S75, ownPen = full && m < S70;
        const gps = full ? pensionStd(gw, ym, R) : 0, gbh = Math.floor(gb / 1000) * 1000, gbp = Math.min(gbh, R.pension.bonusCap);
        if (g && pay > 0) { sp.spPhase = g.name; sp.spWeekDays = g.daysPerWeek; }
        sp.spSalary = gw + gb;
        sp.spWork = sp.spSalary + (g && g.type === 'gig' ? pay * (1 - g.expenseRate / 100) : 0);

        // 厚生年金：60歳以降の加入で増える分、在職による停止、繰下げの増額
        if (m === S65 + 1) { spBase = (sS < 780 ? spBase : p.spKosei65) + spPending; spPending = 0; }
        const on = m > sAt(sS);
        if (m > S65 && spPending > 0 && (i === 9 || (spPrevIns && !ownPen))) { spBase += spPending; spPending = 0; }
        const kbs = spBase * upP;
        const stopS = full ? clamp((kbs + gps + Math.min(g.bonus, R.pension.bonusCap * 2) / 12 - R.pension.zaishokuLimit) / 2, 0, kbs) : 0;
        if (sS > 780 && m > S65 && !on) { spRatio += kbs > 0 ? 1 - stopS / kbs : 1; spRatioN++; }
        if (sS > 780 && m === sAt(sS) + 1) spDefer = spBase * R.pension.lateRate * (sS - 780) * (spRatioN ? spRatio / spRatioN : 1);
        sp.spKiso = m > sAt(p.spKisoStart) ? p.spKiso65 * spKisoF * upP : 0;
        sp.spKosei = on ? kbs - stopS + spDefer * upP : 0;
        if (on && stopS > 0) { sp.spStopped = stopS; spStopNote = true; }
        if (!alive) {
          const v = survivorPension({ dead: (p.kosei65 + ownAccrued) * upP, age: a, kiso: sp.spKiso, kosei: sp.spKosei, base: kbs, full: kbs + (on ? spDefer * upP : 0), early: p.izoku === 'wife' });
          sp.spIzoku = v.amount; sp.izokuBase = (p.kosei65 + ownAccrued) * upP;
          if (v.replace) { sp.spKiso = 0; sp.spKosei = 0; }
          if (a < 720 && p.izoku === 'auto') izokuNote = true;
        }
        if (ownPen && m >= sAt(720)) { const add = (gps + gbp) * R.pension.accrual / 12; spPending += add; spAccrued += add; }
        spPrevIns = ownPen;

        // 保険料。勤め先の社会保険 → 本人の扶養 → 国民健康保険・国民年金 の順に判定
        const careAge = a >= 480 && m < S65;
        const yearly = (sp.spKiso + sp.spKosei + sp.spIzoku) * 12 + (emp ? gw * 12 + g.bonus : sp.spWork * 12);
        const canDep = yearly < (a >= 720 ? R.spouse.dependentLimit60 : R.spouse.dependentLimit);
        const onIns = inShaho || (alive && p.healthMode === 'ninkei' && lastStd && m < shahoEnd + 24 && m < M75);
        if (ownIns) {
          const base = healthStd(gw) + gbh;
          sp.spPlan = '勤め先の健康保険';
          sp.spHealth = base * (hr + R.health.kodomo) / 2;
          if (careAge) sp.spCare = base * R.health.care2 / 2;
        } else if (m >= S75) { sp.spPlan = '後期高齢者医療'; sp.spHealth = koukiYear(prevSp, cut) / 12; }
        else if (!(canDep && (onIns || p.healthMode === 'fuyo'))) { sp.spPlan = '国民健康保険'; sp.spHealth = kokuhoYear(prevSp, careAge, cut) / 12; }
        else sp.spPlan = '家族の扶養';
        if (m >= S65) sp.spCare = care1Year(prevSp, alive ? prevTax : null) / 12;
        if (ownPen) sp.spPensionPrem = (gps + gbp) * R.pension.premium / 2;
        // 60歳未満で扶養に入れないとき（本人が65歳になった、厚生年金を抜けた、収入が多い）は国民年金
        else if (a < 720 && !(canDep && insured && m <= A65)) { sp.spKokunen = R.pension.kokunen; spKokunenNote = true; }
        if (emp && gw > 0 && g.daysPerWeek * g.hoursPerDay >= 20) sp.spEmpPrem = sp.spSalary * R.employment.rate;
        sp.spResident = spTax[i >= 5 ? y - 1 : y - 2].resident / 12;
      }

      if (insured && m >= A60) { const add = (ps + bp) * R.pension.accrual / 12; pending += add; ownAccrued += add; }
      prevInsured = insured;

      const evs = evByMonth[ym] || [];
      rows.push({
        ...sp, izokuBase: izokuBase || sp.izokuBase, spAgeM: p.spOn ? m - sb.m0 : null,
        ym, y, month: i + 1, ageM, phase: f ? f.name : alive ? '仕事なし' : '死亡後', type, alive, spAlive: p.spOn ? spAlive : null, izoku,
        wage, bonus, business, benefit, kiso, kosei, kakyu, stopped,
        health, care, pensionPrem, empPrem, resident, incomeTax: 0, plan, ownAdd: ownAccrued, spAdd: spAccrued,
        weekly, workDays: f && type !== 'none' ? f.daysPerWeek * 52 / 12 : 0,
        living: (p.spOn && alive !== spAlive ? p.livingAlone : p.living) * upL, family: p.family,
        bigExpense: i === 5 ? sum(p.expenses.filter((e) => e.year === y), (e) => e.amount) : 0, // 6月に払うものとする
        inherit: i === 5 ? sum(p.inherits.filter((e) => e.year === y), (e) => e.amount) : 0, // 6月に受け取るものとする
        lump: alive && p.lump > 0 && m === at(p.lumpAge * 12) ? p.lump : 0,
        travelEvent: sum(evs.filter((e) => e.category !== 'other'), (e) => num(e.budget)),
        otherEvent: sum(evs.filter((e) => e.category === 'other'), (e) => num(e.budget)),
        eventCount: evs.length,
        expense: f && type === 'gig' ? business * f.expenseRate / 100 : 0,
      });
    }

    // ---- 年末に税金を確定
    const salary = sum(rows, (r) => r.wage + r.bonus);
    const pensionGross = sum(rows, (r) => r.kiso + r.kosei + r.kakyu);
    const biz = sum(rows, (r) => r.business - r.expense);
    const social = sum(rows, (r) => r.health + r.care + r.pensionPrem + r.empPrem);
    const over65 = y * 12 + 11 >= A65;
    const inc = incomeOf({ y, salary, pension: pensionGross, business: biz, over65 }, R);
    const ded = social + p.otherDeduction;
    if (p.spOn) {
      const spPension = sum(rows, (r) => r.spKiso + r.spKosei), spSalary = sum(rows, (r) => r.spSalary);
      spTax[y] = spTaxOf(y, { salary: spSalary, business: sum(rows, (r) => r.spWork) - spSalary, pension: spPension }, sum(rows, (r) => r.spHealth + r.spCare + r.spKokunen + r.spPensionPrem + r.spEmpPrem));
    }
    const spouse = spouseFor(y, inc.total);
    const itax = incomeTaxOf(y, inc.total, ded, spouse, R);
    tax[y] = { total: inc.total, over65, pensionIncome: inc.pensionIncome, pensionGross, resident: residentTaxOf(inc.total, ded, spouse, R) };
    const taxable = salary + pensionGross + biz;
    for (const r of rows) {
      r.incomeTax = taxable > 0 ? itax * (r.wage + r.bonus + r.business - r.expense + r.kiso + r.kosei + r.kakyu) / taxable : 0;
      r.gross = r.wage + r.bonus + r.business + r.benefit + r.kiso + r.kosei + r.kakyu + r.izoku;
      const spPen = r.spKiso + r.spKosei;
      r.spIncomeTax = p.spOn && spTax[y].taxable > 0 ? spTax[y].incomeTax * (spPen + r.spWork) / spTax[y].taxable : 0;
      r.spIncome = spPen + r.spIzoku + r.spWork;
      r.spCost = r.spHealth + r.spCare + r.spKokunen + r.spPensionPrem + r.spEmpPrem + r.spIncomeTax + r.spResident;
      r.ownNet = r.gross - r.expense - r.health - r.care - r.pensionPrem - r.empPrem - r.resident - r.incomeTax;
      r.net = r.ownNet + r.spIncome - r.spCost; // 配偶者を入れたときは世帯の手取り
      r.surplus = r.net + r.family - r.living;
    }

    // ---- 旅行予算と貯蓄
    const surplus = sum(rows, (r) => r.surplus);
    const ageEnd = Math.floor((y * 12 + 11 - m0) / 12);
    const price = Math.pow(1 + p.livingUp / 100, y - Y0); // 物価。取り崩し額と上限も同じだけ増やす
    const big = sum(rows, (r) => r.bigExpense - r.inherit), alone = p.spOn && rows[0].alive !== rows[0].spAlive && p.living > 0 ? Math.min(1.5, p.livingAlone / p.living) : 1; // 旅行の取り崩しも生活費と同じ割合にする
    const draw = ageEnd <= p.travelDrawUntil ? Math.min(p.travelDraw * price * alone, Math.max(0, balance + Math.min(0, surplus) - big)) : 0;
    const fromSurplus = Math.max(0, surplus) * p.travelPct / 100;
    let travel = fromSurplus + draw;
    if (p.travelCap > 0) travel = Math.min(travel, p.travelCap * price);
    travel = Math.floor(travel / 1000) * 1000;
    const travelEvent = sum(rows, (r) => r.travelEvent);
    const over = Math.max(0, travelEvent - travel);
    // 利息は月初の残高にかかり、税引き後の額が年末につく。手取りや旅行予算には入れない
    let accrued = 0, keepAccrued = 0;
    rows.forEach((r, i) => {
      r.travel = travel / 12;
      r.travelSurplus = fromSurplus / 12; r.travelDrawn = draw / 12; // 旅行予算の内訳（上限と端数の調整前）
      accrued += Math.max(0, balance) * p.savingsRate / 100 / 12;
      r.interestM = Math.max(0, balance) * p.savingsRate / 100 / 12 * (1 - R.interestTax); // その月の分の利息（税引き後）
      r.price = price;
      r.interest = i === 11 ? Math.floor(accrued * (1 - R.interestTax)) : 0;
      balance += r.surplus + r.lump + r.inherit - r.travel - r.otherEvent - r.bigExpense - (i === 11 ? over : 0) + r.interest;
      r.balance = balance;
      keepAccrued += Math.max(0, keepBalance) * p.savingsRate / 100 / 12;
      keepBalance += r.surplus + r.lump + r.inherit - r.otherEvent - r.bigExpense + (i === 11 ? Math.floor(keepAccrued * (1 - R.interestTax)) : 0);
      r.balanceNoTravel = keepBalance;
    });
    const S = (k) => Math.round(sum(rows, (r) => r[k]));
    years.push({
      y, age: ageEnd, alive: rows[0].alive, spAlive: rows[0].spAlive, phase: [...new Set(rows.map((r) => r.phase))].join('→'),
      work: S('wage') + S('bonus') + S('business'), benefit: S('benefit'),
      kiso: S('kiso'), kosei: S('kosei') + S('kakyu'), stopped: S('stopped'), izoku: S('izoku'),
      gross: S('gross'), expense: S('expense'),
      health: S('health'), care: S('care'), pensionPrem: S('pensionPrem'), empPrem: S('empPrem'),
      incomeTax: S('incomeTax'), resident: S('resident'), net: S('net'), ownNet: S('ownNet'),
      spAge: p.spOn ? Math.floor((y * 12 + 11 - sb.m0) / 12) : null,
      spKiso: S('spKiso'), spKosei: S('spKosei'), spWork: S('spWork'), spIncome: S('spIncome'), spIzoku: S('spIzoku'), spCost: S('spCost'),
      living: S('living'), family: S('family'), surplus: Math.round(surplus),
      travel, travelEvent, otherEvent: S('otherEvent'), bigExpense: S('bigExpense'), bigItems: p.expenses.filter((e) => e.year === y && e.amount > 0), inherit: S('inherit'), inheritItems: p.inherits.filter((e) => e.year === y && e.amount > 0), lump: S('lump'), interest: S('interest'),
      workDays: S('workDays'), freeDays: 365 - S('workDays'), balance: Math.round(balance), balanceNoTravel: Math.round(keepBalance), realNoTravel: Math.round(keepBalance / price), real: Math.round(balance / price), // real は始めの年の物価に直した額
      weekly: rows[11].weekly,
    });
    months.push(...rows);
  }

  // ---- 節目
  const ms = [];
  const push = (m, label, kind) => {
    if (kind === 'spouse' ? m > spDeadM : kind !== 'death' && m > deadM) return;
    if (m >= Y0 * 12 && m <= Y1 * 12 + 11) ms.push({ m, ym: ymOf(m), label, kind });
  };
  if (p.deathYear) push(deadM, 'あなたの死亡（想定）', 'death');
  if (p.spDeathYear) push(spDeadM, '配偶者の死亡（想定）', 'death');
  push(A65, '65歳', 'age'); push(A70, '70歳', 'age'); push(M75, '75歳', 'age');
  p.phases.forEach((f) => push(at(f.untilAge * 12 + f.untilMonth), `${f.name}が終わる`, 'work'));
  if (kS === wS) push(at(kS) + 1, '年金の受給開始', 'pension');
  else { push(at(kS) + 1, '基礎年金の受給開始', 'pension'); push(at(wS) + 1, '厚生年金の受給開始', 'pension'); }
  if (p.spOn) {
    push(S65, '配偶者が65歳', 'spouse');
    if (p.spKisoStart === p.spKoseiStart) push(sAt(p.spKisoStart) + 1, '配偶者の年金の受給開始', 'spouse');
    else { push(sAt(p.spKisoStart) + 1, '配偶者の基礎年金の受給開始', 'spouse'); push(sAt(p.spKoseiStart) + 1, '配偶者の厚生年金の受給開始', 'spouse'); }
    p.spPhases.forEach((f) => {
      if (phaseMonthly(f) <= 0) return;
      push(sAt(f.fromAge * 12) + 1, `配偶者の「${f.name}」が始まる`, 'spouse');
      push(sAt(f.untilAge * 12 + f.untilMonth), `配偶者の「${f.name}」が終わる`, 'spouse');
    });
  }
  ms.sort((a, b) => a.m - b.m);

  // ---- 気をつけたいこと
  const notes = [];
  const y0 = years[0];
  if (y0 && y0.resident > 0 && p.prevSalary > y0.work * 1.3) notes.push(`${Y0}年は前年の収入にかかる住民税が残ります（年 約${Math.round(y0.resident / 10000)}万円）。収入が下がった最初の年は手取りが特に少なくなります。`);
  if (fukkin) notes.push('賃金と厚生年金の合計が月65万円を超える月、または65歳前に雇用継続給付と年金が重なる月があり、厚生年金の一部が止まります。止まった分は繰り下げても増えません。');
  if (kS < 780) notes.push(`繰上げで年金は一生 ${((1 - kisoFactor) * 100).toFixed(1)}% 減ります。あとから取り消せず、障害年金などにも影響します。`);
  if (p.kakyu > 0 && wS > 780) notes.push('厚生年金を繰り下げている間は、加給年金も受け取れません。');
  if (p.spOn && p.spKisoStart < 780) notes.push(`配偶者の繰上げで、配偶者の年金は一生 ${((1 - spKisoF) * 100).toFixed(1)}% 減ります。`);
  if (spStopNote) notes.push('配偶者の賃金と厚生年金の合計が月65万円を超える月があり、配偶者の厚生年金の一部が止まります。');
  if (p.livingUp > 0 && p.pensionUp < p.livingUp) notes.push(`物価が年${p.livingUp}%上がるのに対し、年金の改定は年${p.pensionUp}%の設定です。年金で買えるものは、年々少なくなります。`);
  if (izokuNote) notes.push('遺族厚生年金は、配偶者が60歳になってからの分だけを計算しています。残されるのが妻なら、60歳前から受け取れる場合があります。「死亡年の想定」で切り替えられます。');
  const lost = p.expenses.filter((e) => e.amount > 0 && (e.year < Y0 || e.year > Y1));
  if (lost.length) notes.push(`大きい出費のうち${lost.length}件は、試算の期間（${Y0}〜${Y1}年）の外なので計算に入っていません。`);
  const lostIn = p.inherits.filter((e) => e.amount > 0 && (e.year < Y0 || e.year > Y1));
  if (lostIn.length) notes.push(`相続金のうち${lostIn.length}件は、試算の期間（${Y0}〜${Y1}年）の外なので計算に入っていません。`);
  if (spKokunenNote) notes.push(`60歳未満の配偶者は、あなたが65歳になる、厚生年金を抜ける、亡くなる、または配偶者の年収が130万円以上になると、国民年金保険料（月${R.pension.kokunen.toLocaleString('ja-JP')}円）を自分で払うことになります。役所での届出が必要です。`);
  if (p.birth <= '1966-04-01' || (p.spOn && p.spBirth <= '1966-04-01')) notes.push('昭和41年4月1日以前に生まれた女性（男性は昭和36年4月1日以前）は、65歳前に「特別支給の老齢厚生年金」を受けられる場合があります。この試算には含めていません。');
  if (p.healthMode === 'fuyo') notes.push('家族の健康保険の扶養に入れるのは、60歳以上なら原則、年金も含めた年収が180万円未満のときです。');
  const minus = years.find((v) => v.balance < 0);
  if (minus) notes.push(`${minus.y}年（${whoText(minus)}）に貯蓄がマイナスになります。生活費、働き方、旅行の取り崩し額を見直してみてください。`);

  return { params: p, months, years, milestones: ms, notes, kisoFactor, koseiFactor: wS < 780 ? koseiEarly : 1 + R.pension.lateRate * (wS - 780) };
}

/** その年の2人の年齢を文にする */
export function whoText(v) {
  const own = v.alive === false ? 'あなたの死亡後' : `${v.age}歳`;
  return v.spAge === null || v.spAge === undefined ? own : `${own}、${v.spAlive === false ? '配偶者の死亡後' : `配偶者${v.spAge}歳`}`;
}
/** グラフの軸に出す短い年齢 */
export const axisAge = (v) => (v.alive === false ? `配${v.spAge}歳` : `${v.age}歳`);

/** 受給開始年齢ごとの、手取り累計の比較 */
export function compareStarts(input, ages = [60, 65, 70, 75], untilAge = 95) {
  const p = normalize(input);
  const ageNow = p.startYear - Number(p.birth.slice(0, 4));
  // すでに過ぎた年齢は比較できないので外す
  return ages.filter((a) => a >= ageNow).map((a) => {
    const r = simulate({ ...input, deathYear: 0, spDeathYear: 0, endAge: untilAge, kisoStart: a * 12, koseiStart: a * 12 });
    let c = 0;
    return { start: a, points: r.years.map((v) => ({ y: v.y, age: v.age, total: (c += v.net) })) };
  });
}

/** 共有や一覧で使う要約（入力内容は含めない） */
export function summarize(r) {
  return {
    v: 1, household: r.params.spOn,
    years: r.years.map((v) => ({ y: v.y, age: v.age, spAge: v.spAge, phase: v.alive ? v.phase : '', net: v.net, travel: v.travel, travelEvent: v.travelEvent, workDays: v.workDays })),
    // 死亡年の想定は、概要だけの共有には出さない
    milestones: r.milestones.filter((x) => x.kind !== 'death').map((x) => ({ ym: x.ym, label: x.label, kind: x.kind })),
  };
}
