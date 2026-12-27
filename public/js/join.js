import { h, api, t, L, party, header, toast, upload, getLang } from './page.js';
import { errText } from './dom.js';
import { videoFormat } from './codec.js';
import { Fireworks, COLOURS, SHAPES } from './fireworks.js';

const app = document.querySelector('#app'); let tab = 'rocket', me = { items: [], votes: {} }, info = { config: { polls: [] }, votes: {} }, sky = null, inside = false;
const mem = { get name() { try { return localStorage.getItem('nyp-name') || ''; } catch { return ''; } }, set name(v) { try { localStorage.setItem('nyp-name', v); } catch { /* fine */ } } };
let design = { shape: 'peony', a: 'strontium', b: 'magnesium', size: 2, crackle: true }, wordKind = 'greeting';
const fail = (e) => { toast(errText(t, e), true, e.message === 'video-format' ? 14000 : undefined); if (e.message === 'login') { inside = false; draw(); } };
const after = () => party.left <= 0; // from midnight, fireworks go up straight away
const calm = () => info.config.displayDefaults?.calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
const refresh = async () => { me = await api('GET', '/api/guest/me'); const d = me.items.find((i) => i.kind === 'firework'); if (d) design = { ...d.design }; };
const nameField = () => h('label.field', h('span', t('yourName')), h('input', { type: 'text', maxLength: 30, value: mem.name, autocomplete: 'given-name', oninput: (e) => { mem.name = e.target.value; } }));

function login() {
  const pw = h('input', { type: 'password', autocomplete: 'current-password', autocapitalize: 'none', required: true });
  return h('form', { onsubmit: async (e) => { e.preventDefault(); try { await api('POST', '/api/login', { role: 'guest', password: pw.value }); await refresh(); inside = true; draw(); } catch (x) { fail(x); pw.select(); } } }, h('h1', t('pwHead')), h('p', t('pwBody')), h('label.field', h('span', t('password')), pw), h('button.btn.go', t('enter')));
}
const choice = (cls, legend, name, list, val, set) => h(`fieldset.pick${cls}`, h('legend', legend), list.map(([v, label, c]) => h('label', h('input', { type: 'radio', name, checked: v === val, onchange: () => set(v) }), c && h('i', { style: { '--c': c } }), label)));
function rocket() {
  const cv = h('canvas'), mine = me.items.some((i) => i.kind === 'firework'); let wait;
  const again = () => { clearTimeout(wait); wait = setTimeout(fire, 120); }; const fire = () => { if (!sky?.ok) return; sky.launch({ design, x: 0, y: 0.6 }); };
  const up = (k) => (v) => { design = { ...design, [k]: v }; again(); }; const sv = getLang() === 'sv';
  setTimeout(() => { if (!cv.isConnected) return; sky = new Fireworks(cv, { quality: 0.6, max: 6000, calm: calm() }); sky.start(); fire(); sky.timer = setInterval(fire, 4200); }, 30);
  return h('form', { onsubmit: async (e) => { e.preventDefault(); try { const r = await api('POST', '/api/guest/firework', { ...design, name: mem.name }); await refresh(); toast(t(!r.ok ? (after() ? 'firedWait' : 'loadedWait') : after() ? 'fired' : 'loaded')); draw(); } catch (x) { fail(x); } } },
    h('div', h('h1', t('rocketHead')), h('p.hint', t(after() ? 'rocketNow' : 'rocketBody'))), h('div.pad', { onclick: fire }, cv), nameField(),
    choice('', t('shape'), 'shape', SHAPES.map((s) => [s, t(`s_${s}`)]), design.shape, up('shape')),
    choice('', t('colour1'), 'a', Object.entries(COLOURS).map(([k, c]) => [k, (sv ? c.sv : c.en).split(',')[0], c.css]), design.a, up('a')), choice('', t('colour2'), 'b', Object.entries(COLOURS).map(([k, c]) => [k, (sv ? c.sv : c.en).split(',')[0], c.css]), design.b, up('b')),
    choice('.three', t('size'), 'size', [[1, t('sizeS')], [2, t('sizeM')], [3, t('sizeL')]], design.size, up('size')), h('label.check', h('input', { type: 'checkbox', checked: design.crackle, onchange: (e) => up('crackle')(e.target.checked) }), t('crackle')), h('button.btn.go', t(after() ? (mine ? 'fireAgain' : 'fireIt') : mine ? 'reloadIt' : 'loadIt')));
}
/** Phones take huge photos (iPhones in a format TVs cannot show): shrink to a screen-sized JPEG first. */
async function shrink(file) {
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) return file; if (file.type === 'image/gif') return file;
  const url = URL.createObjectURL(file);
  try { const i = new Image(); i.src = url; await i.decode(); const k = Math.min(1, 2200 / Math.max(i.naturalWidth, i.naturalHeight)), c = h('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return await new Promise((ok) => c.toBlob((b) => ok(b || file), 'image/jpeg', 0.86)); } catch { return file; } finally { URL.revokeObjectURL(url); }
}
/** Ask before sending 200 MB that the TV would only skip. */
async function check(file) {
  if (file.type.startsWith('image/')) return; const f = await videoFormat(async (at, n) => new Uint8Array(await file.slice(at, at + n).arrayBuffer()), file.size);
  if (f === 'other' || (f === 'hevc' && !(await api('GET', '/api/guest/me')).hevc)) throw new Error('video-format');
}
function photo() {
  const input = h('input', { type: 'file', accept: 'image/*,video/*', multiple: true, hidden: true }), cap = h('input', { type: 'text', maxLength: 120 }), go = h('button.btn.go', { disabled: true }, t('sendPhoto')), prev = h('div.btns'), bar = h('progress', { max: 1, value: 0, hidden: true });
  input.onchange = () => { const f = [...input.files]; go.disabled = !f.length; go.textContent = f.length > 1 ? t('sendN', { n: f.length }) : t('sendPhoto'); prev.replaceChildren(...f.slice(0, 6).map((x) => { const u = URL.createObjectURL(x), e = h(x.type.startsWith('video') ? 'video' : 'img', { style: { width: '96px', height: '96px', 'object-fit': 'cover', 'border-radius': '10px' } }); e.src = u; return e; })); };
  return h('form', { onsubmit: async (e) => { e.preventDefault(); const f = [...input.files]; go.disabled = true; bar.hidden = false; let ok = true, bad = null; try { for (let i = 0; i < f.length; i++) try { await check(f[i]); const r = await upload(`/api/guest/upload?name=${encodeURIComponent(mem.name)}&caption=${encodeURIComponent(cap.value)}`, await shrink(f[i]), (p) => { bar.value = (i + p) / f.length; go.textContent = t('sending', { n: Math.round((i + p) / f.length * 100) }); }); ok = r.ok; } catch (x) { if (!['video-format', 'file-type', 'too-big'].includes(x.message)) throw x; bad = x; } if (bad) fail(bad); else toast(t(ok ? 'sent' : 'sentWait')); } catch (x) { fail(x); } await refresh().catch(() => {}); if (inside) draw(); } },
    h('div', h('h1', t('photoHead')), h('p.hint', t('photoBody'))), input, h('button.btn', { type: 'button', onclick: () => input.click() }, t('choose')), prev, h('label.field', h('span', t('caption')), cap), nameField(), bar, go);
}
function words() {
  const y = party.year, area = h('textarea', { rows: 4, maxLength: 240, required: true }), hint = () => { area.placeholder = t(`h_${wordKind}`, { y: wordKind === 'memory' ? y - 1 : y }); }; hint();
  return h('form', { onsubmit: async (e) => { e.preventDefault(); try { const r = await api('POST', '/api/guest/message', { kind: wordKind, text: area.value, name: mem.name }); await refresh(); toast(t(r.ok ? 'sent' : 'sentWait')); draw(); } catch (x) { fail(x); } } }, h('h1', t('wordsHead')), choice('.two', '', 'kind', ['greeting', 'prediction', 'resolution', 'memory'].map((k) => [k, t(`k_${k}`)]), wordKind, (v) => { wordKind = v; hint(); }), area, nameField(), h('button.btn.go', t('send')));
}
function vote() {
  return h('div.stack', h('h1', t('voteHead')), info.config.polls.length ? info.config.polls.map((p) => { const v = info.votes[p.id] || [], sum = v.reduce((a, b) => a + b, 0), my = me.votes[p.id]; return h('div.stack', { style: { gap: '.5em' } }, h('h2', L(p.q)), p.options.map((o, i) => h('button.btn.opt', { type: 'button', 'aria-pressed': String(my === o.id), style: { '--v': my != null && sum ? `${(v[i] || 0) / sum * 100}%` : '0%' }, onclick: async () => { try { info.votes = (await api('POST', '/api/guest/vote', { poll: p.id, option: o.id })).votes; me.votes[p.id] = o.id; draw(); } catch (x) { fail(x); } } }, h('i'), h('span', L(o)), my != null && h('b', v[i] || 0)))); }) : h('p', t('noPolls')));
}
function mine() {
  const l = me.items.filter((i) => i.kind !== 'firework'); if (!l.length || !['photo', 'words'].includes(tab)) return null;
  return h('section.stack', h('h2', t('mine')), h('ul.mine', l.reverse().map((i) => h('li', i.kind === 'photo' ? h('img', { src: i.url, alt: '' }) : h('span', i.kind === 'video' ? '▶' : ''), h('div', h('p', i.text), h('small', i.kind in { photo: 1, video: 1 } ? '' : t(`k_${i.kind}`))), h('button.btn.bad', { type: 'button', onclick: async () => { try { await api('POST', '/api/guest/remove', { id: i.id }); await refresh(); draw(); } catch (x) { fail(x); } } }, t('remove'))))));
}
const REACT = ['party', 'cheers', 'heart', 'laugh', 'clap', 'wow', 'fire'];
function reactions() {
  return h('div.react', { role: 'group', 'aria-label': t('react') }, REACT.map((e) => h('button', { type: 'button', 'aria-label': t(`r_${e}`), onclick: async (ev) => {
    const b = ev.currentTarget, up = h('img', { src: `/emoji/${e}.svg`, alt: '' }); b.append(up); setTimeout(() => up.remove(), 900); navigator.vibrate?.(12);
    try { await api('POST', '/api/guest/react', { e }); } catch (x) { fail(x); }
  } }, h('img', { src: `/emoji/${e}.svg`, alt: '' }))));
}
function draw() {
  if (sky) { clearInterval(sky.timer); sky.destroy(); sky = null; } document.querySelector('nav')?.remove(); document.querySelector('.react')?.remove();
  if (!inside) { app.replaceChildren(login()); return; }
  const at = scrollY; app.replaceChildren(...[{ rocket, photo, words, vote }[tab](), mine()].filter(Boolean)); scrollTo(0, at);
  document.body.append(reactions(), h('nav.tabs', [['rocket', 'tabRocket'], ['photo', 'tabPhoto'], ['words', 'tabWords'], ['vote', 'tabVote']].map(([k, l]) => h('button', { type: 'button', 'aria-current': String(tab === k), onclick: () => { tab = k; draw(); scrollTo(0, 0); } }, t(l)))));
}
function boom() { // midnight, in every hand
  if (document.querySelector('#boom')) return; const c = h('canvas'), b = h('div', { id: 'boom', onclick: () => { clearInterval(i); s.destroy(); b.remove(); } }, c, h('h1', t('happy'), h('div', { style: { 'font-size': '.42em', 'margin-top': '.6em' } }, t('lookUp')))); document.body.append(b);
  const s = new Fireworks(c, { quality: 0.6, max: 6000, calm: calm() }); s.start(); const own = me.items.find((i) => i.kind === 'firework')?.design; let n = 0; const f = () => s.launch({ design: n++ % 2 || !own ? undefined : own, y: 0.6 + Math.random() * 0.25 }); f(); const i = setInterval(f, 1100); setTimeout(() => b.click(), 45000); navigator.vibrate?.([200, 80, 200, 80, 500]);
}
async function main() {
  header('', draw); try { info = await api('GET', '/api/bootstrap'); if (info.config.timezone !== 'auto') party.zone = info.config.timezone; } catch (e) { fail(e); }
  const k = new URLSearchParams(location.hash.slice(1)).get('k'); if (k) { history.replaceState(null, '', '/join'); try { await api('POST', '/api/login', { role: 'guest', password: k }); } catch { /* fall back to typing it */ } }
  try { await refresh(); inside = true; } catch { inside = false; } draw();
  const es = new EventSource('/api/events?as=phone'); es.onopen = async () => { try { info = await api('GET', '/api/bootstrap'); if (sky) sky.calm = calm(); } catch { /* keep what we have */ } }; es.onmessage = (m) => { const { type, data } = JSON.parse(m.data); if (type === 'votes') { info.votes = data; if (tab === 'vote' && inside) draw(); } else if (type === 'config') { info.config = data; if (sky) sky.calm = calm(); if (tab === 'vote' && inside) draw(); } };
  let before = party.left; setInterval(() => { const l = party.left; if (before > 0 && before < 5000 && l <= 0) boom(); if ((before > 0) !== (l > 0) && tab === 'rocket' && inside) draw(); before = l; }, 100);
}
main();
