/** 共有された試算を見る画面（読み取り専用） */
import { h, clear, man, yen } from '../ui.js?v=1.3.2';
import { state, resetSim } from '../state.js?v=1.3.2';
import { simulate } from '../engine.js?v=1.3.2';
import { bars, COLORS } from '../charts.js?v=1.3.2';
import { resultView } from './result.js?v=1.3.2';
import { eventsView } from './events.js?v=1.3.2';
import { mediaView } from './media.js?v=1.3.2';

export function sharedView(root, d, token, { onCopy }) {
  Object.assign(state, { sim: null, title: d.title, events: d.events, media: d.media });
  const main = h('div', { class: 'result' }), ev = h('div'), me = h('div');
  const net = d.summary?.household ? '世帯の手取り' : '手取り';
  const ys = d.summary?.years || [];
  state.result = d.detail === 'full' ? simulate(d.params, d.events) : { years: ys };
  if (d.detail === 'full') resultView(main, state.result);
  else clear(main, h('section', { class: 'card' }, h('h2', {}, `年ごとの${net}と旅行予算`), ys.length ? [
    bars({ grouped: true, label: '年ごとの手取りと旅行予算', series: [{ name: net, color: COLORS.work }, { name: '旅行予算', color: COLORS.budget }], data: ys.map((v) => ({ label: `${v.age}歳`, sub: `${v.y}`, title: `${v.y}年（${v.age}歳${v.spAge != null ? `、配偶者${v.spAge}歳` : ''}）`, values: [v.net, v.travel], tip: [[net, yen(v.net), COLORS.work], ['旅行予算', yen(v.travel), COLORS.budget], ['働き方', v.phase]] })) }),
    h('details', {}, h('summary', {}, '表で見る'), h('div', { class: 'table-box' }, h('table', {}, h('thead', {}, h('tr', {}, ['年', '働き方', net, '旅行予算', '働く日'].map((x) => h('th', {}, x)))), h('tbody', {}, ys.map((v) => h('tr', {}, h('th', {}, `${v.y}（${v.age}歳）`), h('td', {}, v.phase), h('td', {}, man(v.net)), h('td', {}, man(v.travel)), h('td', {}, `${v.workDays}日`))))))),
    h('ul', { class: 'plain' }, (d.summary.milestones || []).map((x) => h('li', {}, `${x.ym.replace('-', '年').replace(/年0?/, '年')}月　${x.label}`)))] : h('p', {}, 'まだ内容がありません。')));
  eventsView(ev, { readonly: true, shareToken: token }); mediaView(me, { readonly: true });
  clear(root, h('div', { class: 'shared-head' }, h('h1', {}, d.title), h('p', {}, `${d.owner}さんの試算（見るだけ）`), h('div', { class: 'row' }, d.params ? h('button', { type: 'button', class: 'main', onclick: () => { resetSim(d.params, `${d.title}の写し`.slice(0, 60)); onCopy(); } }, 'この条件で自分の試算を作る') : null, h('a', { class: 'button sub', href: location.pathname }, '自分の画面へ'))),
    main, d.events.length ? [h('h2', { class: 'sec-title' }, '予定'), ev] : null, d.media.length ? [h('h2', { class: 'sec-title' }, '空撮'), me] : null,
    h('p', { class: 'foot' }, 'この試算は概算です。実際の年金額や税金とは異なります。'));
}
