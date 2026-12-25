/** 音声入力（間が空いても続ける）と読み上げ */
import { api } from './api.js?v=1.3.2';
import { h, toast } from './ui.js?v=1.3.2';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = !!SR;

/**
 * ブラウザは無音が続くと勝手に聞き取りを終えるため、「止める」を押すまで自動で再開する。
 * Androidは続けて聞くモードで同じ言葉を重ねて返すことがあるので、1文ずつ区切って再開する。
 */
export function createListener({ onText, onInterim, onState }) {
  const android = /Android/i.test(navigator.userAgent);
  let rec = null, want = false, timer = 0, fails = 0, lastFinal = '';
  function start() {
    rec = new SR();
    rec.lang = 'ja-JP'; rec.interimResults = true; rec.continuous = !android; rec.maxAlternatives = 1;
    const done = new Set();
    rec.onstart = () => onState('listening');
    rec.onresult = (e) => {
      fails = 0;
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript.trim();
        if (!e.results[i].isFinal) { interim += t; continue; }
        if (done.has(i) || !t) continue;
        done.add(i);
        lastFinal = t; onText(t);
      }
      onInterim(interim);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { want = false; toast('マイクの使用が許可されていません。ブラウザの設定でマイクを許可してください。', true); }
      else if (e.error === 'audio-capture') { want = false; toast('マイクが見つかりません。', true); }
      else if (e.error === 'network') fails += 1;
      // no-speech（無音）と aborted は、そのまま再開する
    };
    rec.onend = () => {
      onInterim('');
      if (want && fails < 6) { onState('waiting'); timer = setTimeout(start, 200 + fails * 700); }
      else { if (want) toast('通信が不安定なため、聞き取りを止めました。', true); want = false; onState('stopped'); }
    };
    try { rec.start(); } catch { timer = setTimeout(() => { if (want) start(); }, 500); }
  }
  return {
    get active() { return want; },
    start() { if (!want) { want = true; fails = 0; lastFinal = ''; start(); } },
    stop() { want = false; clearTimeout(timer); if (rec) rec.stop(); else onState('stopped'); },
  };
}

/** 音声入力の部品。確定ボタンを押すまで、どこにも送らない */
let current = null;
export const stopListening = () => { if (current?.active) current.stop(); };
export function voicePanel({ actions, placeholder }) {
  const area = h('textarea', { rows: 4, placeholder, 'aria-label': '聞き取った文章' });
  const live = h('p', { class: 'interim', 'aria-live': 'off' });
  const status = h('span', { class: 'voice-state' }, canListen ? '止まっています' : 'このブラウザは音声入力に対応していません。文字で入力してください。');
  const lis = canListen ? createListener({
    onText: (t) => { area.value += (area.value && !/[\n。、]$/.test(area.value) ? '、' : '') + t; area.scrollTop = area.scrollHeight; },
    onInterim: (t) => { live.textContent = t; },
    onState: (st) => {
      const on = st !== 'stopped';
      btn.textContent = on ? '聞き取りを止める' : 'マイクで話す';
      btn.classList.toggle('rec', on); btn.setAttribute('aria-pressed', String(on));
      status.textContent = on ? '聞いています。間が空いても止まりません' : '止まっています。文章は直せます';
    },
  }) : null;
  const btn = h('button', { type: 'button', class: 'mic', 'aria-pressed': 'false', disabled: !canListen, onclick: () => {
    if (lis.active) lis.stop(); else { stopListening(); stopSpeaking(); current = lis; lis.start(); }
  } }, 'マイクで話す');
  return h('div', { class: 'voice' }, h('div', { class: 'row' }, btn, status), area, live,
    h('div', { class: 'row' }, actions.map((a) => h('button', { type: 'button', class: a.main ? 'main' : 'sub', onclick: async (e) => {
      if (lis?.active) lis.stop();
      const text = area.value.trim();
      if (!text) { toast('先に話すか、文字を入力してください。', true); return; }
      const b = e.currentTarget; b.disabled = true; b.classList.add('busy');
      try { if (await a.run(text) !== false) area.value = ''; } catch (err) { toast(err.message, true); } finally { b.disabled = false; b.classList.remove('busy'); }
    } }, a.label)), h('button', { type: 'button', class: 'text', onclick: () => { area.value = ''; } }, '消す')));
}

// ---------------------------------------------------------------- 読み上げ
/** 前置き・指示文・記号を取り除く（サーバーの cleanNarration_ と同じ規則） */
export function cleanNarration(text) {
  let t = String(text || '')
    .replace(/```[\s\S]*?```/g, '').replace(/https?:\/\/\S+/g, '').replace(/<[^>]*>/g, '')
    .replace(/^\s*[#>*\-・●■◆]+\s*/gm, '').replace(/[*_`#|~]/g, '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/^\s*[（(\[【][^）)\]】]{0,40}(口調|トーン|声|読み|ナレーション|要約|音声)[^）)\]】]{0,20}[）)\]】]\s*/gm, '');
  t = t.replace(/[^。！？!?\n：:]*(読み上げ|読上げ|よみあげ|朗読し|音読し|ナレーション|音声でお届け)[^。！？!?\n：:]*(?:[。！？!?：:]|\n|$)/g, '');
  const head = /^\s*(?:(?:はい|承知(?:いた)?しました|かしこまりました|了解(?:です|しました|いたしました)|もちろん(?:です)?|わかりました|分かりました)[、。！!\s]+|(?:以下|次|こちら|それでは|では)[^。！!\n：:]{0,30}(?:文章|原稿|要約|まとめ|結果|内容|とおり|通り)(?:です|になります|でございます|を(?:お伝え|お届け|ご紹介|説明)します)?[。！!：:\n]+|(?:要約|本文|原稿|まとめ)\s*[：:\n]\s*)/;
  for (let i = 0; i < 5 && head.test(t); i++) t = t.replace(head, '');
  t = t.replace(/以上(?:です|になります|が[^。]{0,20}です)[。！!]?\s*$/, '');
  return t.replace(/[ \t　]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
}
export function chunk(text, max = 220) {
  const out = [];
  for (const p of text.match(/[^。！？!?\n]+[。！？!?]?/g) || []) {
    const q = p.trim();
    if (!q) continue;
    if (out.length && out[out.length - 1].length + q.length <= max) out[out.length - 1] += q;
    else for (let i = 0; i < q.length; i += max) out.push(q.slice(i, i + max));
  }
  return out;
}
const cache = new Map();
const load = (t) => {
  if (!cache.has(t)) cache.set(t, api('tts', { text: t }).then((r) => `data:${r.mime.split(';')[0]};base64,${r.data}`).catch((e) => { cache.delete(t); throw e; }));
  return cache.get(t);
};
let run = 0, notify = null, cancel = null;
const audio = new Audio();
export function stopSpeaking() {
  run++; cancel?.(); cancel = null; audio.pause(); window.speechSynthesis?.cancel();
  notify?.('stopped'); notify = null;
}
export async function speak(raw, onState, { cloud = true } = {}) {
  stopSpeaking(); stopListening();
  const id = ++run; notify = onState;
  const parts = chunk(cleanNarration(raw));
  if (!parts.length) { onState('stopped'); return; }
  onState('loading');
  // スマホで音を出す許可を、ボタンを押した瞬間に取っておく
  if (cloud) { audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='; audio.play().catch(() => {}); }
  let useCloud = cloud;
  for (let i = 0; i < parts.length && id === run; i++) {
    if (useCloud) {
      try {
        const src = await load(parts[i]);
        if (id !== run) return;
        if (parts[i + 1]) load(parts[i + 1]).catch(() => {});
        onState('playing');
        await new Promise((res, rej) => { cancel = res; audio.src = src; audio.onended = res; audio.onerror = () => rej(new Error('audio')); audio.play().catch(rej); });
        continue;
      } catch (e) {
        if (id !== run) return;
        console.warn(e); useCloud = false; toast('AI音声を使えないため、端末の声で再生します。');
      }
    }
    if (!window.speechSynthesis) { toast('この端末では音声を再生できません。', true); break; }
    onState('playing');
    await new Promise((res) => {
      const u = new SpeechSynthesisUtterance(parts[i]);
      u.lang = 'ja-JP'; u.rate = 0.95; u.onend = res; u.onerror = res; speechSynthesis.speak(u);
    });
  }
  if (id === run) { notify = null; onState('stopped'); }
}
export function speakButton(getText, { label = '読み上げる', cloud = () => true } = {}) {
  let on = false;
  const b = h('button', { type: 'button', class: 'sub speak', onclick: async () => {
    if (on) { stopSpeaking(); return; }
    on = true;
    const set = (st) => { on = st !== 'stopped'; b.textContent = st === 'loading' ? '音声を準備中（押すと中止）' : on ? '読み上げを止める' : label; };
    try { await speak(await getText(), set, { cloud: cloud() }); } catch (e) { set('stopped'); toast(e.message, true); }
  } }, label);
  return b;
}
