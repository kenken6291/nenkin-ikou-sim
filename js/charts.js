/** SVGグラフ（外部ライブラリなし） */
import { h, man, yen } from './ui.js?v=1.6.1';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, text) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
};
export const COLORS = { work: '#1F6FB8', benefit: '#E08A1E', kiso: '#7A5BC0', kosei: '#1E9A6E', spouse: '#E58FB0', ink: '#16324A', budget: '#8FB9DE' };

const legend = (items) => h('ul', { class: 'legend' }, items.map((i) => h('li', {}, h('i', { class: i.line ? 'line' : '', style: `background:${i.color}` }), i.name)));
/** 目盛りが切りのよい数になる範囲を決める */
function scale(lo, hi) {
  const raw = Math.max((hi - lo) / 4, 10000), p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p).find((x) => x >= raw * 0.999);
  const min = Math.floor(lo / step) * step, max = Math.max(Math.ceil(hi / step) * step, min + step);
  return { min, max, step };
}
/** 幅が変わったら描き直す入れ物 */
function responsive(draw, height, label) {
  const tip = h('div', { class: 'tip', hidden: true });
  const box = h('div', { class: 'chart', role: 'img', 'aria-label': label, style: `height:${height}px` });
  const wrap = h('div', { class: 'chart-wrap' }, box, tip);
  let last = 0;
  new ResizeObserver(() => {
    const w = Math.floor(box.clientWidth);
    if (!w || w === last) return;
    last = w;
    const svg = s('svg', { width: w, height, viewBox: `0 0 ${w} ${height}` });
    draw(svg, w, height, (x, rows) => {
      if (x === null) { tip.hidden = true; return; }
      tip.replaceChildren(...rows.map((r, i) => (i ? h('div', { class: 'tr' }, r[2] ? h('i', { style: `background:${r[2]}` }) : null, h('span', {}, r[0]), h('b', {}, r[1])) : h('strong', {}, r))));
      tip.hidden = false;
      tip.style.left = `${Math.min(Math.max(0, x - tip.offsetWidth / 2), w - tip.offsetWidth)}px`;
    });
    box.replaceChildren(svg);
  }).observe(box);
  wrap.addEventListener('pointerleave', () => { tip.hidden = true; });
  return wrap;
}
const M = { l: 64, r: 12, t: 14, b: 40 };
function axis(svg, w, { min, max, step }, y) {
  for (let v = min; v <= max + 1; v += step) {
    svg.append(s('line', { x1: M.l, x2: w - M.r, y1: y(v), y2: y(v), class: Math.abs(v) < 1 ? 'zero' : 'grid' }));
    svg.append(s('text', { x: M.l - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' }, `${Math.round(v / 10000).toLocaleString()}万`));
  }
}
/** 棒グラフ。data:[{label, sub, values:[], mark, tip}] series:[{name,color}] */
export function bars({ data, series, markName, height = 280, label, grouped, onpick }) {
  const chart = responsive((svg, w, H, tip) => {
    const sc = scale(0, Math.max(...data.map((d) => Math.max(grouped ? Math.max(...d.values) : d.values.reduce((a, b) => a + b, 0), d.mark || 0))));
    const top = sc.max;
    const y = (v) => M.t + (H - M.t - M.b) * (1 - v / top);
    axis(svg, w, sc, y);
    const bw = (w - M.l - M.r) / data.length, inner = Math.min(38, bw * 0.72);
    const every = Math.ceil(38 / bw);
    data.forEach((d, i) => {
      const cx = M.l + bw * (i + 0.5);
      let acc = 0;
      d.values.forEach((v, k) => {
        if (v <= 0) return;
        const gw = grouped ? inner / d.values.length : inner;
        const x = grouped ? cx - inner / 2 + gw * k + (k ? 1 : 0) : cx - inner / 2;
        const y1 = y(acc + v), y0 = y(acc);
        const last = grouped || !d.values.slice(k + 1).some((q) => q > 0);
        svg.append(s('path', { d: bar(x, y1, gw - (grouped ? 1 : 0), Math.max(0, y0 - y1 - (acc ? 2 : 0)), last ? 4 : 0), fill: series[k].color }));
        if (!grouped) acc += v;
      });
      if (d.mark !== undefined) {
        svg.append(s('rect', { x: cx - inner / 2 - 3, y: y(d.mark) - 3, width: inner + 6, height: 6, rx: 2, fill: '#fff' }));
        svg.append(s('rect', { x: cx - inner / 2 - 3, y: y(d.mark) - 1.5, width: inner + 6, height: 3, rx: 1, fill: COLORS.ink }));
      }
      if (i % every === 0) {
        svg.append(s('text', { x: cx, y: H - 22, 'text-anchor': 'middle', class: 'tick strong' }, d.label));
        svg.append(s('text', { x: cx, y: H - 6, 'text-anchor': 'middle', class: 'tick' }, d.sub || ''));
      }
      const hit = s('rect', { x: M.l + bw * i, y: 0, width: bw, height: H, fill: 'transparent', class: onpick ? 'pick' : '' });
      const show = () => tip(cx, [d.title, ...d.tip]);
      hit.addEventListener('pointerenter', show); hit.addEventListener('pointerdown', show);
      if (onpick) hit.addEventListener('click', () => onpick(d));
      svg.append(hit);
    });
  }, height, label);
  const items = series.map((x) => ({ ...x }));
  if (markName) items.push({ name: markName, color: COLORS.ink, line: true });
  return h('div', {}, items.length > 1 ? legend(items) : null, chart);
}
function bar(x, y, w, hh, r) {
  r = Math.min(r, hh, w / 2);
  return `M${x},${y + hh}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + hh}Z`;
}
/** 折れ線。lines:[{name,color,points:[{x,y}]}] */
export function lines({ lines: ls, height = 260, label, xText, xEvery = 5, marks = [], extra }) {
  const chart = responsive((svg, w, H, tip) => {
    const all = ls.flatMap((l) => l.points), xs = [...new Set(all.map((p) => p.x))].sort((a, b) => a - b);
    const lo = Math.min(0, ...all.map((p) => p.y)), hi = Math.max(...all.map((p) => p.y), 0);
    const sc = scale(lo, hi), { min, max } = sc;
    const y = (v) => M.t + (H - M.t - M.b) * (1 - (v - min) / (max - min || 1));
    const X = (v) => M.l + 6 + (w - M.l - M.r - 12) * (v - xs[0]) / (xs[xs.length - 1] - xs[0] || 1);
    axis(svg, w, sc, y);
    // 目盛りの文字が重ならない間隔まで広げる
    let gap = xEvery;
    while (gap < 100 && X(xs[0] + gap) - X(xs[0]) < 52) gap += xEvery;
    xs.forEach((v) => { if (v % gap === 0) svg.append(s('text', { x: X(v), y: H - 16, 'text-anchor': X(v) > w - 30 ? 'end' : 'middle', class: 'tick strong' }, xText(v))); });
    ls.forEach((l) => svg.append(s('path', { d: l.points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x)},${y(p.y)}`).join(''), fill: 'none', stroke: l.color, 'stroke-width': 2.5, 'stroke-linejoin': 'round' })));
    // 出費などの印
    marks.forEach((k) => svg.append(s('circle', { cx: X(k.x), cy: y(k.y), r: 5.5, fill: k.color || COLORS.benefit, stroke: '#fff', 'stroke-width': 2 })));
    const cross = s('line', { y1: M.t, y2: H - M.b, class: 'cross', visibility: 'hidden' });
    svg.append(cross);
    const hit = s('rect', { x: M.l, y: 0, width: Math.max(0, w - M.l), height: H, fill: 'transparent' });
    const move = (e) => {
      const px = e.clientX - svg.getBoundingClientRect().left;
      const v = xs.reduce((a, b) => (Math.abs(X(b) - px) < Math.abs(X(a) - px) ? b : a));
      cross.setAttribute('x1', X(v)); cross.setAttribute('x2', X(v)); cross.setAttribute('visibility', 'visible');
      tip(X(v), [xText(v), ...ls.map((l) => { const p = l.points.find((q) => q.x === v); return [l.name, p ? man(p.y) : '-', l.color]; }), ...(extra ? extra(v) : [])]);
    };
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
    svg.append(hit);
  }, height, label);
  return h('div', {}, ls.length > 1 ? legend(ls.map((l) => ({ ...l, line: true }))) : null, chart);
}
export { yen };
