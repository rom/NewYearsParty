import { h } from './dom.js';
export const CATS = {
  p_landmarks: 'catPictures', p_people: 'catPictures', p_culture: 'catPictures', p_snow: 'catPictures', p_fireworks: 'catPictures', p_year: 'catPictures', p_space: 'catPictures',
  v_fireworks: 'catVideos', v_people: 'catVideos', v_culture: 'catVideos', v_world: 'catVideos', v_fire: 'catVideos', v_snow: 'catVideos', v_countdown: 'catVideos',
  l_map: 'catLive', l_globe: 'catLive', l_places: 'catLive', l_facts: 'catLive', l_news: 'catLive', l_fireworks: 'catLive', l_count: 'catLive', l_schedule: 'catLive', l_join: 'catLive',
  g_photos: 'catGuests', g_words: 'catGuests', g_polls: 'catGuests',
};
export const DEFAULTS = {
  lang: (typeof navigator !== 'undefined' && /^(sv|nb|nn|da)/.test(navigator.language || '')) ? 'sv' : 'en', scale: 100, mode: 'all', cats: Object.keys(CATS), one: 'v_fire',
  photoSec: 20, videoSec: 60, infoSec: 25, timer: true, timerPos: 'tl', voiceVol: 90, fxVol: 60, videoVol: 25, qr: true, minis: true, miniVoice: true, recap: true, groupPhoto: true, reactions: true, captions: true, quality: 'auto', calm: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches,
};
const POS = ['tl', 'tm', 'tr', 'bl', 'bm', 'br'];
/** Accept only known keys with sane values, whatever was stored or pushed. */
export function tidy(raw, base = DEFAULTS) {
  const o = { ...base }, num = (v, a, b, d) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
  for (const [k, v] of Object.entries(raw || {})) {
    if (k === 'lang') o.lang = v === 'sv' ? 'sv' : 'en'; else if (k === 'mode') o.mode = ['all', 'some', 'one'].includes(v) ? v : o.mode;
    else if (k === 'cats' && Array.isArray(v)) o.cats = v.filter((c) => c in CATS); else if (k === 'one' && v in CATS) o.one = v; else if (k === 'timerPos' && POS.includes(v)) o.timerPos = v; else if (k === 'quality') o.quality = v === 'low' ? 'low' : 'auto';
    else if (k === 'scale') o.scale = num(v, 70, 180, 100); else if (k === 'photoSec') o.photoSec = num(v, 5, 600, 20); else if (k === 'infoSec') o.infoSec = num(v, 8, 600, 25); else if (k === 'videoSec') o.videoSec = num(v, 10, 3600, 60);
    else if (/Vol$/.test(k) && k in DEFAULTS) o[k] = num(v, 0, 100, DEFAULTS[k]); else if (typeof DEFAULTS[k] === 'boolean') o[k] = !!v;
  }
  return o;
}
export function settingsForm({ t, s, set, actions, footer, isEmpty = () => false }) {
  const name = (c) => (c[0] === 'v' && isEmpty(c) ? `${t(c)} (${t(s.calm ? 'calmHides' : 'noVideos')})` : t(c));
  const time = (n) => (n >= 60 ? t('min', { n: Math.round(n / 6) / 10 }) : t('sec', { n }));
  const range = (key, label, min, max, step, show) => { const out = h('output', show(s[key])); return h('label.row', h('span', t(label)), h('input', { type: 'range', min, max, step, value: s[key], oninput: (e) => { out.textContent = show(+e.target.value); set({ [key]: +e.target.value }); } }), out); };
  const steps = (key, label, list) => { const at = Math.max(0, list.findIndex((x) => x >= s[key])), out = h('output', time(s[key])); return h('label.row', h('span', t(label)), h('input', { type: 'range', min: 0, max: list.length - 1, step: 1, value: at, oninput: (e) => { const v = list[+e.target.value]; out.textContent = time(v); set({ [key]: v }); } }), out); };
  const check = (key, label) => h('label.check', h('input', { type: 'checkbox', checked: s[key], onchange: (e) => set({ [key]: e.target.checked }) }), t(label));
  const radio = (name, key, val, label, after) => h('label.check', h('input', { type: 'radio', name, checked: s[key] === val, onchange: () => { set({ [key]: val }); after?.(); } }), label);
  const uid = Math.random().toString(36).slice(2, 7), pct = (n) => `${n}%`;
  const groups = ['catPictures', 'catVideos', 'catLive', 'catGuests'], some = h('div'), one = h('div');
  some.append(...groups.map((g) => h('div', h('p.lab', { style: { margin: '.5em 0 0' } }, t(g)), h('div.two', Object.keys(CATS).filter((c) => CATS[c] === g).map((c) => h('label.check', h('input', { type: 'checkbox', checked: s.cats.includes(c), onchange: (e) => { s.cats = e.target.checked ? [...new Set([...s.cats, c])] : s.cats.filter((x) => x !== c); set({ cats: s.cats }); } }), name(c)))))));
  one.append(h('label.field', h('span', t('onlyThis')), h('select', { onchange: (e) => set({ one: e.target.value }) }, groups.map((g) => h('optgroup', { label: t(g) }, Object.keys(CATS).filter((c) => CATS[c] === g).map((c) => h('option', { value: c, selected: s.one === c }, name(c))))))));
  const mode = (m) => { some.hidden = m !== 'some'; one.hidden = m !== 'one'; }; mode(s.mode);
  return h('div.set',
    actions && h('section', h('h3', t('tryIt')), h('div.btns', [['demo', 'demoMode'], ['jump60', 'jump60'], ['jump20', 'jump20'], ['mini', 'mini'], ['recap', 'recapNow'], ['group', 'groupNow'], ['voice', 'testVoice'], ['full', 'fullscreen']].filter(([k]) => actions[k]).map(([k, l]) => h('button.btn', { type: 'button', onclick: actions[k] }, t(l)))), h('p.hint', t('testHint'))),
    h('section', h('h3', t('language')), h('div.btns', radio(`l${uid}`, 'lang', 'en', 'English', actions?.redraw), radio(`l${uid}`, 'lang', 'sv', 'Svenska', actions?.redraw))),
    h('section', range('scale', 'fontSize', 70, 180, 5, pct)),
    h('section', h('h3', t('flashing')), check('calm', 'calm'), h('p.hint', t('calmHint'))),
    h('section', h('h3', t('show')), h('div.btns', [['all', 'modeAll'], ['some', 'modeSome'], ['one', 'modeOne']].map(([m, l]) => radio(`m${uid}`, 'mode', m, t(l), () => mode(m)))), some, one,
      steps('photoSec', 'photoTime', [5, 8, 10, 15, 20, 30, 45, 60, 120, 300, 600]), steps('videoSec', 'videoTime', [10, 15, 20, 30, 45, 60, 90, 120, 300, 600, 1800, 3600]), steps('infoSec', 'infoTime', [8, 10, 15, 20, 25, 30, 45, 60, 120, 300, 600]), check('captions', 'captions')),
    h('section', h('h3', t('timer')), check('timer', 'timer'), h('div.corners', { role: 'radiogroup', 'aria-label': t('timerPos') }, POS.map((p) => h('label', h('input', { type: 'radio', name: `p${uid}`, checked: s.timerPos === p, onchange: () => set({ timerPos: p }) }), t(p))))),
    h('section', h('h3', t('sound')), range('voiceVol', 'voiceVol', 0, 100, 5, pct), range('fxVol', 'fxVol', 0, 100, 5, pct), range('videoVol', 'videoVol', 0, 100, 5, pct)),
    h('section', h('h3', t('extras')), h('div.two', check('minis', 'minis'), check('miniVoice', 'miniVoice'), check('qr', 'qrCorner'), check('recap', 'recap'), check('groupPhoto', 'groupPhoto'), check('reactions', 'reactions')), h('label.field', h('span', t('quality')), h('select', { onchange: (e) => set({ quality: e.target.value }) }, ['auto', 'low'].map((q) => h('option', { value: q, selected: s.quality === q }, t(q)))))),
    footer);
}
