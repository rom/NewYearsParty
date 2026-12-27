import { h, api, clockSkew } from './dom.js';
import { translator, FLAGS } from './i18n.js';
import { localZone, partyYear, midnight, clockText } from './time.js';
let lang = null; try { lang = localStorage.getItem('nyp-lang'); } catch { /* fine */ }
lang ||= /^(sv|nb|nn|da)/.test(navigator.language) ? 'sv' : 'en';
export const getLang = () => lang, t = translator(() => lang), L = (o) => o?.[lang] ?? '';
export const party = { skew: 0, zone: localZone(), now() { return Date.now() + this.skew; }, get year() { return partyYear(this.now(), this.zone); }, get left() { return midnight(this.zone, this.year) - this.now(); } };
export function toast(msg, bad, ms = 4500) { const e = h(`div${bad ? '.bad' : ''}`, msg); document.querySelector('#live').replaceChildren(e); setTimeout(() => e.remove(), ms); }
export function header(title, redraw) {
  const b = h('b'), s = h('span'), f = h('button.flag', { type: 'button', onclick: () => { lang = lang === 'sv' ? 'en' : 'sv'; try { localStorage.setItem('nyp-lang', lang); } catch { /* fine */ } draw(); redraw(); } });
  const tick = () => { const l = party.left; b.textContent = l > 0 ? clockText(l) : t('happyY', { y: party.year }); s.textContent = l > 0 ? t('untilNY', { y: party.year }) : ''; };
  const draw = () => { document.documentElement.lang = lang; f.innerHTML = FLAGS[lang]; f.setAttribute('aria-label', lang === 'sv' ? 'Switch to English' : 'Byt till svenska'); tick(); };
  document.querySelector('#top').replaceChildren(h('div', title && h('span', `${title} `), b, ' ', s), f); draw(); setInterval(tick, 250); clockSkew().then((k) => { party.skew = k || 0; });
}
export function upload(url, file, onprogress) {
  return new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open('PUT', url); x.setRequestHeader('content-type', 'application/octet-stream'); x.upload.onprogress = (e) => onprogress?.(e.loaded / e.total); x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* handled below */ } x.status < 300 ? ok(d) : no(new Error(d.error || 'other')); }; x.onerror = () => no(new Error('net')); x.send(file); });
}
export { h, api };
