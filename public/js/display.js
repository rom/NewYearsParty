import { h, api, clockSkew } from './dom.js';
import { translator, FLAGS, locale } from './i18n.js';
import { CATS, DEFAULTS, tidy, settingsForm } from './settings.js';
import { Programme, crossed, shuffle } from './programme.js';
import { PLACES, BY_ID } from './places.js';
import { FACTS } from './facts.js';
import { Fireworks, COLOURS, randomDesign, SHAPES } from './fireworks.js';
import { Earth } from './earth.js';
import { Sound } from './audio.js';
import { playsHevc } from './codec.js';
import { localZone, partyYear, midnight, eventTime, groupTime, split, clockText, pad, wave, heads } from './time.js';
import qrcode from './qrcode.js';

const $ = (s) => document.querySelector(s), body = document.body, Q = new URLSearchParams(location.search);
const KEY = 'nyp-settings';
let stored = {}; try { stored = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* start afresh */ }
let S = tidy(stored), CFG = { schedule: [], polls: [], title: { en: '', sv: '' }, voice: {}, join: { url: location.origin + '/join', qr: location.origin + '/join' } };
let items = [], votes = {}, news = [], media = [], extra = [], online = true, WIFI = null, clockOff = null;
const t = translator(() => S.lang), L = (o) => o?.[S.lang] ?? o?.en ?? '';
const sound = new Sound(() => S);

// ---------- time: real, or shifted by a test ----------
let skew = 0, shift = 0, mode = 'live', modeEnds = 0;
const real = () => Date.now() + skew, now = () => real() + shift;
const zone = () => (CFG.timezone && CFG.timezone !== 'auto' ? CFG.timezone : localZone());
let YEAR = partyYear(now(), zone()), TARGET = midnight(zone(), YEAR), WAVE = wave(PLACES, YEAR), last = now(), lastSec = null;
function retime() { YEAR = partyYear(now(), zone()); TARGET = midnight(zone(), YEAR); WAVE = wave(PLACES, YEAR); earth.year !== YEAR && earth.reset?.(); }
const hhmm = (ts, tz = zone()) => new Intl.DateTimeFormat(locale(S.lang), { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ts);
const realTarget = () => midnight(zone(), partyYear(real(), zone()));
/** Tests are locked out while the real countdown is near, so nobody can miss the real midnight. */
const nearMidnight = () => { const d = realTarget() - real(); return d < 5 * 60e3 && d > -10 * 60e3; };
function jump(seconds, as = 'test') {
  if (nearMidnight()) return live();
  stopShow(); endRecap(); const y = partyYear(real(), zone()); shift = midnight(zone(), y) - seconds * 1000 - real(); last = now(); lastSec = null; setMode(as); retime(); hud();
  if (as === 'test') modeEnds = real() + seconds * 1000 + 5 * 60e3;
}
function setMode(m) { mode = m; hud(); }
function live() { if (mode === 'live') return; shift = 0; last = now(); lastSec = null; modeEnds = 0; demoRun++; stopShow(); endRecap(); setMode('live'); retime(); advance(); }

// ---------- content ----------
const demoGuests = () => [
  ['greeting', 'Best company, best night. Cheers to all of you!', 'Bästa sällskapet, bästa kvällen. Skål för er alla!', 'Astrid'], ['prediction', 'We will all finally learn the second verse of Auld Lang Syne.', 'Alla lär sig äntligen andra versen av ”Auld Lang Syne”.', 'Omar'],
  ['resolution', 'Swim in the sea every month. Yes, February too.', 'Bada i havet varje månad. Ja, även i februari.', 'Linnea'], ['memory', 'Watching the Sun disappear in August.', 'Att se solen försvinna i augusti.', 'Jonas'],
].map(([kind, en, sv, name], i) => ({ id: `demo${i}`, kind, text: S.lang === 'sv' ? sv : en, name, demo: true })).concat(media.filter((m) => m.cat === 'p_people' && m.type === 'photo').slice(0, 6).map((m, i) => ({ id: `demop${i}`, kind: 'photo', url: src(m), credit: m.credit, type: 'photo', text: '', name: ['Mira', 'Omar', 'Elsa', 'Viktor', 'Noor', 'Jonas'][i], demo: true })))
  .map((g, i) => ({ ...g, at: TARGET - (6 - (i * 7 % 10) * 0.55) * 36e5 })).concat(['Astrid', 'Omar', 'Linnea', 'Jonas', 'Mira', 'Elsa', 'Viktor', 'Noor'].map((name, i) => ({ id: `demof${i}`, kind: 'firework', name, demo: true, design: { ...randomDesign(), shape: SHAPES[i] } })));
let demoItems = [];
const guests = () => (mode === 'demo' ? [...items, ...demoItems] : items);
const rockets = () => guests().filter((i) => i.kind === 'firework');
const src = (m) => m.url || `/media/${m.file}`;
const byCat = (c) => [...media, ...extra].filter((m) => m.cat === c);
const past = () => WAVE.filter((w) => w.at <= now()), future = () => WAVE.filter((w) => w.at > now());
/** A picture with another year written in it is fine by itself, but not behind our own words. */
const timeless = (m) => m.type === 'photo' && (!m.shows || m.shows === YEAR);
const picFor = (...hints) => { for (const x of hints) { const m = media.filter((i) => timeless(i) && (i.id === x || i.place === x || i.tags?.includes(x))); if (m.length) return m[Math.floor(Math.random() * m.length)]; } return null; };
const anyPic = () => picFor('fireworks') || media.find(timeless);
const newsNow = () => { const own = news.filter((n) => n.lang === S.lang); return own.length ? own : news; };
const pollsNow = () => CFG.polls.map((p) => p.id);
const sched = () => CFG.schedule.map((s) => ({ ...s, at: eventTime(s, zone(), YEAR) })).sort((a, b) => a.at - b.at);
const title = (s) => s.title || t(s.type);
const listNames = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ${t('and')} ${a.at(-1)}`);

const SOURCES = {
  l_map: () => (earth.ready ? ['map'] : []), l_globe: () => (earth.ready ? ['globe'] : []), l_places: () => past().flatMap((w) => w.places).map((p) => p.id), l_facts: () => FACTS.map((f) => f.id), l_news: () => (CFG.news !== false && news.length ? ['news'] : []),
  l_fireworks: () => (sky.ok ? ['photo', 'lake'] : []), l_count: () => (now() < TARGET ? ['count'] : []), l_schedule: () => (CFG.schedule.length ? ['schedule'] : []), l_join: () => ['join'],
  g_photos: () => guests().filter((i) => i.kind === 'photo' || i.kind === 'video').map((i) => i.id), g_words: () => guests().filter((i) => ['greeting', 'prediction', 'resolution', 'memory'].includes(i.kind)).map((i) => i.id), g_polls: pollsNow,
};
const bad = new Set(); // files this screen could not show
const itemsOf = (c) => (SOURCES[c] ? SOURCES[c]() : byCat(c).filter((m) => !(S.calm && m.flash)).map((m) => m.id)).filter((id) => !bad.has(id));

// ---------- slides ----------
const DOT = { p: '--flare', v: '--red', l: '--blue', g: '--green' };
const kind = (txt, c) => h('div.kind', { style: { '--c': `var(${DOT[c[0]] || '--flare'})` } }, txt);
const text = (...k) => h('div.text', k);
const credit = (m) => (m?.credit ? h('div.credit', `${t(m.type === 'video' ? 'videoCredit' : 'photoCredit')}: ${m.credit}`) : null);
const img = (src, sec, still) => new Promise((ok, no) => { const i = h(`img.pic${still ? '' : '.move'}`, { alt: '', decoding: 'async', style: { '--t': `${sec + 4}s`, '--dx': `${Math.random() < 0.5 ? -1.6 : 1.6}%`, '--dy': `${Math.random() < 0.5 ? -1.2 : 1.2}%` } }); i.onload = () => ok(i); i.onerror = () => no(new Error('image')); i.src = src; });
const film = (src, loop) => new Promise((ok, no) => {
  const v = h('video', { playsInline: true, loop, preload: 'auto' }), loud = sound.on && S.videoVol > 0 && !overUntil; v.muted = !loud; v.volume = S.videoVol / 100;
  const fail = setTimeout(() => no(new Error('video')), 12000); v.oncanplay = () => { clearTimeout(fail); v.oncanplay = null; v.play().then(() => ok(v), () => { v.muted = true; v.play().then(() => ok(v), no); }); }; v.onerror = () => { clearTimeout(fail); no(new Error('video')); }; v.src = src;
});
async function backed(cls, pic, sec, ...kids) { const e = h(`div.slide.big-text${cls}`); if (pic) try { e.append(await img(src(pic), sec)); } catch { /* text works without it */ } e.append(h('div.shade.all'), ...kids.filter(Boolean)); const c = credit(pic); if (c) e.append(c); return e; }

const earth = { fails: 0, retry: 0, get ready() { return Date.now() >= this.retry; }, canvas: null, e: null, year: 0, reset() { this.e?.destroy(); this.e = null; this.year = 0; },
  async get(flat) { if (!this.e || !this.e.ok || this.e.gl.isContextLost()) { this.reset(); this.canvas = h('canvas'); this.e = new Earth(this.canvas); try { await this.e.init(YEAR); this.year = YEAR; this.fails = 0; } catch (x) { this.reset(); this.retry = Date.now() + Math.min(10, 0.5 * 2 ** this.fails++) * 60e3; throw x; } } // a moment without the server must not cost the map the whole evening
    this.e.flat = flat; return this.e; } };
async function earthSlide(flat, sec) {
  const e = await earth.get(flat), el = h(`div.slide.earth${flat ? '.flat' : ''}`), pins = h('div.pins'), info = h('div.text'); el.append(earth.canvas, pins);
  const marks = PLACES.map((p) => { const n = h('div.pin'); pins.append(n); return { p, n, at: midnight(p.tz, YEAR) }; });
  const fill = () => {
    const done = past(), up = future(), hot = done.at(-1), w = hot && now() - hot.at < 36e5 ? hot : null, focus = w || up[0] || hot; el.focusAt = focus?.places[0];
    for (const m of marks) { const isHot = w && m.at === w.at, isNext = !w && up[0]?.at === m.at; m.n.className = `pin${m.at <= now() ? ' done' : ''}${isHot ? ' hot' : ''}${m.p.lon > 125 ? ' flip' : ''}`; const label = isHot || isNext || (!flat && m.at <= now() && ['tokyo', 'sydney', 'auckland', 'bangkok', 'delhi', 'dubai', 'giza', 'rio', 'newyork', 'mexico', 'losangeles'].includes(m.p.id)); m.n.replaceChildren(...(label && focus.places.indexOf(m.p) < 3 ? [h('b', L(m.p.name))] : [])); }
    const head = !done.length ? t('notYet', { y: YEAR }) : !up.length ? t('allDone', { y: YEAR }) : w ? t('nowIn', { y: YEAR, p: listNames(w.places.slice(0, 3).map((p) => L(p.name))) }) : t('celebrated', { n: done.flatMap((x) => x.places).length, m: PLACES.length, y: YEAR });
    info.replaceChildren(kind(t('mapTitle'), 'l'), h('h2', head), ...(up.length ? [h('p', `${done.length ? t('waiting') + ': ' : ''}${done.length ? listNames(up[0].places.slice(0, 2).map((p) => L(p.name))) : t('firstIn', { p: L(up[0].places[0].name) })} `, h('b', { style: { color: 'var(--flare)' } }, t('inT', { t: clockText(up[0].at - now()) })))] : []), ...(flat ? [h('div.key', h('span', { style: { '--c': 'var(--red)' } }, t('mapKey1')), h('span', { style: { '--c': 'var(--flare)' } }, t('mapKey2', { y: YEAR })))] : []));
  };
  fill(); el.append(info); const t0 = performance.now(); let raf, clock = 0; if (el.focusAt) e.lon = el.focusAt.lon - 55;
  const loop = (ms) => { raf = requestAnimationFrame(loop); const s = (ms - t0) / 1000; if (!flat) { e.lon += ((((el.focusAt?.lon ?? 0) - 55 + Math.min(1, s / Math.max(8, sec * 0.7)) * 75 - e.lon + 540) % 360) - 180) * 0.02; e.lat = 14 + Math.sin(s / 9) * 6; } e.draw(now(), s); if (ms - clock > 500) { clock = ms; fill(); }
    for (const m of marks) { const q = e.project(m.p.lat, m.p.lon); m.n.style.opacity = q ? 1 : 0; if (q) { m.n.style.left = `${q[0] * 100}%`; m.n.style.top = `${q[1] * 100}%`; } } };
  raf = requestAnimationFrame(loop); el.leave = () => cancelAnimationFrame(raf); return el;
}

let live_ = null; // timer that keeps launching fireworks
function volley(every, make = () => ({})) { if (S.calm) every = Math.max(every, 1100); clearInterval(live_); live_ = setInterval(() => sky.launch(make()), every); sky.launch(make()); }
const quiet = () => { clearInterval(live_); live_ = null; };

const RENDER = {
  async place(id, sec) {
    const p = BY_ID[id], m = picFor(p.id), at = midnight(p.tz, YEAR), body = [kind(t('alreadyIn', { y: YEAR }), 'l'), h('h2', t('nowIn', { y: YEAR, p: L(p.name) })), h('div.hi', p.hi), h('p', L(p.tip)), h('p', { style: { color: 'var(--dim)' } }, `${t('localNow', { t: hhmm(now(), p.tz) })}, ${t('since', { t: hhmm(at) })}`)];
    if (m) { const e = h('div.slide'); e.append(await img(src(m), sec), h('div.shade'), text(body)); const c = credit(m); if (c) e.append(c); return e; }
    return backed('', anyPic(), sec, text(body));
  },
  async fact(id, sec) { const f = FACTS.find((x) => x.id === id); return backed('', picFor(f.pic) || anyPic(), sec, text(kind(t('didYouKnow'), 'l'), h('h2', L(f.head)), h('p', L(f.body)))); },
  async words(id, sec) { const g = guests().find((x) => x.id === id), y = g.kind === 'memory' ? YEAR - 1 : YEAR; return backed('.quote', picFor('sparkler', 'people', 'champagne') || anyPic(), sec, text(kind(t(g.kind, { y }), 'g'), h('p', g.text), g.name && h('p.by', g.name))); },
  async guest(id, sec, cat) {
    const g = guests().find((x) => x.id === id), e = h('div.slide.guest');
    if (g.kind === 'video') { const v = await film(g.url, false); v.style.objectFit = 'contain'; e.append(v); e.video = v; } else { const a = await img(g.url, sec, true), b = a.cloneNode(); a.className = 'shot'; b.className = 'blur'; e.append(b, a); }
    e.append(h('div.shade'), text(kind(`${cat === 'g_recap' && g.at ? `${hhmm(g.at)} · ` : ''}${g.name ? t('from', { p: g.name }) : t('tonight')}`, 'g'), g.text && h('h2', { style: { 'font-size': 'calc(3*var(--u))' } }, g.text))); const c = credit(g); if (c) e.append(c); return e;
  },
  async recap(id, sec, cat) {
    if (id !== 'open' && id !== 'close') { const g = guests().find((x) => x.id === id); return g.kind === 'photo' || g.kind === 'video' ? RENDER.guest(id, sec, cat) : RENDER.words(id, sec); }
    const all = tonight(), pics = all.filter((i) => i.kind === 'photo'), films = all.filter((i) => i.kind === 'video').length + pics.length, words = all.length - films, e = h('div.slide.big-text');
    const wall = shuffle(pics).slice(0, 12), shown = wall.slice(0, wall.length >= 12 ? 12 : wall.length >= 8 ? 8 : wall.length >= 6 ? 6 : wall.length >= 4 ? 4 : wall.length);
    if (shown.length) { const w = h('div.wall', { style: { '--n': shown.length > 3 ? Math.ceil(shown.length / (shown.length > 8 ? 3 : 2)) : shown.length } }); w.append(...(await Promise.all(shown.map((g) => img(g.url, sec, true).catch(() => null)))).filter(Boolean)); e.append(w); }
    const sum = [films && (films === 1 ? t(pics.length ? 'recapPic1' : 'recapFilm1') : t(films === pics.length ? 'recapOnly' : 'recapPics', { n: films })), words && (words === 1 ? t('recapWord1') : t('recapWords', { n: words }))].filter(Boolean);
    e.append(h('div.shade.all'), text(id === 'open' ? [kind(L(CFG.title) || t('tonight'), 'g'), h('h2', t('recapHead')), h('p', listNames(sum))] : [h('h2', t('recapEnd')), now() >= TARGET && h('div.hi', t('happyY', { y: YEAR }))].filter(Boolean))); return e;
  },
  async poll(id, sec) {
    let p = CFG.polls.find((x) => x.id === id); const CS = ['--flare', '--red', '--blue', '--green', '--violet', '--dim'], box = h('div.bars'), n = h('p');
    const fill = () => { p = CFG.polls.find((x) => x.id === id) || p; const v = votes[id] || [], sum = v.reduce((a, b) => a + b, 0); box.replaceChildren(...p.options.map((o, i) => h('div', { style: { '--v': `${sum ? (v[i] || 0) / sum * 100 : 0}%`, '--c': `var(${CS[i]})` } }, h('span', L(o)), h('b', v[i] || 0), h('i')))); n.textContent = sum === 1 ? t('vote1') : sum ? t('votes', { n: sum }) : t('noVotes'); }; fill();
    const e = await backed('', picFor('people') || anyPic(), sec, text(kind(t('poll'), 'g'), h('h2', { style: { 'font-size': 'calc(4.2*var(--u))' } }, L(p.q)), box, n)); e.votes = fill; return e;
  },
  news: async (_, sec) => { const top = newsNow(), k = Math.floor(Math.random() * Math.max(1, top.length - 3)); return backed('.news', picFor('newyork', 'sydney', 'london') || anyPic(), sec, text(kind(t('news'), 'l'), h('ul.list', top.slice(k, k + 4).map((n) => h('li', n.title, h('small', `${n.source}, ${hhmm(n.when)}`)))))); },
  async schedule(_, sec) {
    const s = sched(), nx = s.find((x) => x.at > now()), cur = s.filter((x) => x.at <= now()).at(-1), from = Math.max(0, Math.min(s.length - 6, s.indexOf(cur))); // six fit comfortably
    return backed('', picFor('table', 'champagne') || anyPic(), sec, text(kind(L(CFG.title) || t('programme'), 'l'), h('h2', { style: { 'font-size': 'calc(4.4*var(--u))' } }, nx ? `${t('next')}: ${title(nx)} ${t('at', { t: hhmm(nx.at) })}` : t('happyY', { y: YEAR })), h('ul.list', s.slice(from, from + 6).map((x) => h('li', { className: x === nx ? 'on' : x.at < now() ? 'past' : '' }, h('span.when', hhmm(x.at)), h('span', title(x), h('small', [x.day === 'day' && x.time > '04' ? t('tomorrow') : '', x.note].filter(Boolean).join('. '))))))));
  },
  async join(_, sec) {
    const n = rockets().length, up = now() >= TARGET, e = await backed('.join', picFor('fireworks'), sec, text(kind(t('joinShort'), 'g'), h('h2', t('joinHead')), h('p', t(up ? 'joinAfter' : 'joinBody')), h('p.addr', CFG.join.url.replace(/^https?:\/\//, '')), !CFG.join.qr.includes('#') && h('p', t('joinPw')), n > 0 && h('p.hi', t(up ? (n === 1 ? 'rocketUp1' : 'rocketsUp') : n === 1 ? 'rocket1' : 'rockets', { n })))); const W = WIFI; e.append(W ? h('div.qrs', h('div', h('div.qr', { svg: qr(W.qr) }), h('p', t('wifiStep', { s: W.ssid }))), h('div', h('div.qr', { svg: qr(CFG.join.qr) }), h('p', t('joinStep')))) : h('div.qr', { svg: qr(CFG.join.qr) })); return e;
  },
  async count(_, sec) { const m = picFor('midnight', 'fireworks'), c = h('h2'), e = h('div.slide.bigclock'); if (m) e.append(await img(src(m), sec)); const f = () => { const d = split(TARGET - now()); c.textContent = `${d.d ? `${d.d}:` : ''}${pad(d.h)}:${pad(d.m)}:${pad(d.s)}`; }; f(); const i = setInterval(f, 100); e.leave = () => clearInterval(i); e.append(h('div.shade'), text(h('div.hi', t('liveCount')), c)); return e; },
  async fireworks(id, sec) {
    const m = id === 'photo' && picFor('midnight'), e = h(`div.slide${m ? '' : '.lake'}`); if (m) { e.append(await img(src(m), sec, true)); const c = credit(m); if (c) e.append(c); }
    e.enter = e.resume = () => { sky.water = m ? 0 : 0.26; volley(1250); }; e.leave = () => { if (!showing && !overUntil) { quiet(); setTimeout(() => { if (!live_) sky.water = 0; }, 3500); } }; return e;
  },
  async media(id, sec, cat) {
    const m = [...media, ...extra].find((x) => x.id === id), e = h('div.slide'), loop = ['v_fire', 'v_snow'].includes(cat) || (S.mode === 'one' && itemsOf(cat).length === 1);
    if (m.type === 'video') {
      e.video = await film(src(m), loop); e.append(e.video);
      if (m.flash) { const v = e.video, w = h('div.warn', h('h2', t('flashNext')), h('p', t('flashHow'))); v.pause(); v.currentTime = 0; e.append(w); e.extra = 4; let i; e.enter = () => { v.pause(); i = setTimeout(() => { w.remove(); if (e === cur && !showing) v.play().catch(() => {}); }, 4000); }; e.leave = e.pause = () => clearTimeout(i); e.resume = () => { if (w.isConnected) e.enter(); }; } // time to look away
    } else e.append(await img(src(m), sec));
    if (S.captions && cat !== 'v_fire' && L(m)) { e.append(h('div.shade'), text(kind(cat === 'p_year' ? t('highlight', { y: m.year || YEAR - 1 }) : t(cat), cat), h('h2', L(m)), m.sub && h('p', L(m.sub)))); } const c = credit(m); if (c) e.append(c); return e;
  },
};
const qrCache = {}; const qr = (u) => (qrCache[u] ??= (() => { const q = qrcode(0, 'M'); q.addData(u); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); })());
const HOW = { l_map: (_, s) => earthSlide(true, s), l_globe: (_, s) => earthSlide(false, s), l_places: RENDER.place, l_facts: RENDER.fact, l_news: RENDER.news, l_fireworks: RENDER.fireworks, l_count: RENDER.count, l_schedule: RENDER.schedule, l_join: RENDER.join, g_photos: RENDER.guest, g_words: RENDER.words, g_polls: RENDER.poll, g_recap: RENDER.recap };

/** Keep the words clear of the timer, and shrink them just enough to fit, whatever text size is chosen. */
function fit(el, over) {
  const T = el?.querySelector(':scope > .text'); if (!T) return; const H = innerHeight, gap = H * 0.025, rects = (...z) => (over ? [] : z.flatMap((k) => [...$(`#hud .${k}`).children])).map((n) => n.getBoundingClientRect()).filter((b) => b.height);
  const top = Math.max(H * 0.04, ...rects('tl', 'tm').map((b) => b.bottom + gap)), low = Math.max(over ? H * 0.09 : el.matches('.flat') ? H * 0.02 : H * 0.055, ...rects('bl', 'bm').map((b) => H - b.top + gap));
  T.style.top = `${top}px`; T.style.bottom = `${low}px`; let f = 1; const tall = () => { T.style.setProperty('--fit', f); const k = [...T.children].map((n) => n.getBoundingClientRect()); return Math.max(...k.map((b) => b.bottom)) - Math.min(...k.map((b) => b.top)); };
  while (tall() > H - top - low && f > 0.35) f -= 0.05;
}
const prog = new Programme(); let cur = null, turn = 0, nextTimer, nextAt = 0, held = null;
const nextIn = (ms) => { clearTimeout(nextTimer); nextAt = Date.now() + ms; nextTimer = setTimeout(() => advance(), ms); };
/** While an announcement covers the screen the slide behind it stands still, and gets the rest of its time afterwards. */
function hold() { if (held) return; held = { left: Math.max(0, nextAt - Date.now()), skip: false }; clearTimeout(nextTimer); quiet(); sky.water = 0; cur?.pause?.(); cur?.video?.pause(); }
function release() {
  if (!held) return; const { left, skip } = held; held = null; if (skip || !cur) { advance(); return; }
  if (cur.video) { cur.video.muted = !(sound.on && S.videoVol > 0); cur.video.play().catch(() => {}); } (cur.fresh ? cur.enter : cur.resume)?.(); cur.fresh = false; nextIn(Math.max(left, 3000));
}
const secFor = (c, video) => (c === 'g_recap' ? (mode === 'demo' ? 4 : video ? 20 : 8) : mode === 'demo' ? 8 : video ? S.videoSec : c[0] === 'p' || c === 'g_photos' ? S.photoSec : S.infoSec);
async function showItem(pick, tries = 0) {
  const my = ++turn; nextIn(25000); // whatever goes wrong, the show moves on
  try {
    const isVid = [...media, ...extra].find((m) => m.id === pick.id)?.type === 'video' || guests().find((g) => g.id === pick.id)?.kind === 'video', sec = secFor(pick.cat, isVid);
    const el = await (HOW[pick.cat] || RENDER.media)(pick.id, sec, pick.cat); if (my !== turn) { drop(el, 0); return; }
    el.pick = pick; body.dataset.cat = pick.cat; $('#stage').append(el); fit(el); void el.offsetWidth; el.classList.add('in'); const old = cur; cur = el; if (old) { old.classList.add('out'); old.leave?.(); drop(old, 1800); } if (!overUntil) el.enter?.(); // in this order: leaving stops the fireworks that entering starts
    if (el.video && !el.video.loop) el.video.onended = () => { if (cur === el) advance(); };
    nextIn((sec + (el.extra || 0)) * 1000); if (overUntil) { clearTimeout(nextTimer); el.video?.pause(); el.fresh = true; held = { left: nextAt - Date.now(), skip: false }; } report();
  } catch (err) {
    if (my !== turn) return; console.warn('skipped', pick, err.message); if (!['map', 'globe'].includes(pick.id)) { bad.add(pick.id); setTimeout(() => bad.delete(pick.id), 10 * 60e3); } if (tries < 6) return advance(tries + 1);
  }
}
function drop(el, ms) { const v = el.video, end = () => { if (v) { v.pause(); v.removeAttribute('src'); v.load(); } el.remove(); }; if (v && ms) { const s = v.volume; let n = 10; const i = setInterval(() => { v.volume = Math.max(0, s * --n / 10); if (!n) clearInterval(i); }, ms / 12); } if (!ms) el.leave?.(); setTimeout(end, ms); }
function advance(tries = 0) {
  if (showing) return; if (held) { held.skip = true; return; }
  if (recap) {
    while (fresh.length) { const id = fresh.shift(); if (itemsOf('g_photos').includes(id)) { showItem({ cat: 'g_photos', id }, tries); return; } } // just sent, the group photo perhaps: do not make them wait
    let x; while ((x = recap.shift()) && !['open', 'close'].includes(x) && !guests().some((g) => g.id === x)); if (x) { showItem({ cat: 'g_recap', id: x }, tries); return; }
    endRecap(); if (mode === 'demo') { demoStep(); return; }
  }
  const p = mode === 'demo' && demoNext ? demoNext() : prog.next(S, Object.keys(CATS), itemsOf); if (p) showItem(p, tries); }

// ---------- the evening in pictures, after midnight ----------
let recap = null, fresh = [], anyDay = false; // what is left to show; a test may use older pictures too
const RECAP_AT = [40, 100]; // minutes past midnight: again, for those who were outside for the fireworks
function endRecap() { recap = null; for (const id of fresh.splice(0)) prog.push('g_photos', id); }
/** Everything guests sent for this party, in the order it came. */
const tonight = () => guests().filter((i) => i.kind !== 'firework' && !bad.has(i.id) && (!i.at || (i.at > TARGET - 36 * 36e5 && i.at < TARGET + 12 * 36e5) || anyDay)).sort((a, b) => a.at - b.at);
function startRecap(asked) {
  anyDay = !!asked || mode === 'test';
  const all = tonight(), pics = all.filter((i) => i.kind === 'photo' || i.kind === 'video'), words = all.filter((i) => !pics.includes(i));
  if (!all.length || (!asked && all.length < 3)) { if (asked) tell(t('nothingYet'), 10); return false; }
  const some = (l, n) => l.filter((_, i) => Math.floor(i * n / l.length) !== Math.floor((i - 1) * n / l.length)); // spread evenly over the evening
  const keep = new Set([...some(pics, Math.min(pics.length, 36)), ...some(words, Math.min(words.length, 12))]);
  endRecap(); recap = ['open', ...all.filter((i) => keep.has(i)).map((i) => i.id), 'close']; return true;
}

// ---------- heads-up display ----------
let timerB, timerS, note = '';
/** A line of text at the top of the screen for a while. */
function tell(txt, sec) { note = txt; hud(); setTimeout(() => { if (note === txt) { note = ''; hud(); } }, sec * 1000); }
function hud() {
  document.documentElement.style.setProperty('--scale', S.scale / 100); document.documentElement.lang = S.lang; body.dataset.timer = S.timer ? S.timerPos : '';
  const z = Object.fromEntries(['tl', 'tm', 'tr', 'bl', 'bm', 'br'].map((k) => [k, []]));
  z.tr.push(h('button.flag', { svg: FLAGS[S.lang], title: S.lang === 'sv' ? 'Switch to English' : 'Byt till svenska', 'aria-label': S.lang === 'sv' ? 'Switch to English' : 'Byt till svenska', onclick: () => change({ lang: S.lang === 'sv' ? 'en' : 'sv' }, true) }));
  timerB = h('b'); timerS = h('span'); if (S.timer) z[S.timerPos].push(h('div.timer', timerB, timerS));
  if (S.qr) z[S.timerPos === 'br' ? 'tr' : 'br'].push(h('div.minis', WIFI && h('div.miniqr.qr', { svg: qr(WIFI.qr) }, `1. ${t('wifiShort')}`), h('div.miniqr.qr', { svg: qr(CFG.join.qr) }, `${WIFI ? '2. ' : ''}${t('joinShort')}`)));
  if (mode !== 'live') z.tm.unshift(h('div.chip.mode', t(mode), h('button', { onclick: live }, t('back'))));
  if (clockOff !== null && Math.abs(clockOff) > 2 && now() < TARGET) { const n = Math.abs(clockOff); z.tm.push(h('div.chip.clock', t(clockOff > 0 ? 'clockFast' : 'clockSlow', { n: n < 120 ? t('sec', { n }) : t('min', { n: Math.round(n / 60) }) }))); }
  if (note) z.tm.push(h('div.chip.note', note)); if (!online) z.tm.push(h('div.chip', t('offline'))); if (begun && !sound.on && (S.voiceVol || S.fxVol)) z.tm.push(h('div.chip', t('soundOff')));
  z.tr.push(h('div.tools', h('button.btn', { onclick: openSettings }, t('settings')), h('button.btn', { onclick: full }, t('fullscreen'))));
  for (const [k, v] of Object.entries(z)) $(`#hud .${k}`).replaceChildren(...v); tickHud(); fit(cur);
}
/** The timer and the codes stand still all day: move them a few pixels now and then, so that they do not burn in.
    The white codes need more than that, and are away one minute in four. */
let minute = 0; function rest() { body.classList.toggle('rest', ++minute % 4 === 0); }
let spot = 0; function drift() { const a = ++spot * 2.4, r = 0.2 + 0.25 * (spot % 3) / 2; $('#hud').style.translate = `${(Math.cos(a) * r).toFixed(3)}vw ${(Math.sin(a) * r).toFixed(3)}vw`; }
function tickHud() { if (!timerB) return; const r = TARGET - now(); if (r > 0) { timerB.textContent = clockText(r); timerS.textContent = t('untilNY', { y: YEAR }); } else { $('.chip.clock')?.remove(); timerB.textContent = t('happyY', { y: YEAR }); timerS.textContent = hhmm(now()); } }

// ---------- the big moments ----------
const sky = new Fireworks($('#sky'), { calm: S.calm, quality: S.quality === 'low' ? 0.4 : 1, onSound: (...a) => sound.firework(...a), onBurst: (x, y, d, name) => { if (!name || $('#names').children.length > 14) return; const n = h('div.fwname', { style: { left: `${Math.min(92, Math.max(8, (x / sky.aspect + 0.5) * 100))}%`, top: `${Math.min(88, (1 - y) * 100 + 13)}%`, '--c': COLOURS[d.a]?.css } }, name); $('#names').append(n); setTimeout(() => n.remove(), 3400); } });
sky.start();
let showing = null, showRun = 0, overTimer, overUntil = 0, begun = false;
let midPic = null; // fetched early, so that midnight does not depend on the network
function readyMidnight() { midPic = picFor('midnight', 'fireworks'); if (midPic) (readyMidnight.keep = new Image()).src = src(midPic); }
async function backdrop(on) { const b = $('#backdrop'); if (!on) { b.classList.remove('in'); return; } const m = midPic; if (m) try { const i = await img(src(m), 300); b.replaceChildren(i); } catch { b.replaceChildren(); } b.classList.add('in'); }
function stopShow() { showRun++; const was = showing; showing = null; quiet(); sky.clear(); sky.water = 0; $('#big').className = ''; $('#big').replaceChildren(); $('#names').replaceChildren(); $('#over').classList.remove('in'); overUntil = 0; held = null; body.classList.remove('solo'); waiting = []; late_ = []; clearTimeout(overTimer); sound.hush(); backdrop(false); return was; }
function second(n) { // n = whole seconds left
  if ((n === 300 || n === 60) && !S.calm) tell(`${t('flashMidnight')}. ${t('flashHow')}`, n === 60 ? 25 : 40);
  if (n === 60 && n !== lastSec) sound.say(`/audio/${S.lang}/minute.mp3`);
  if (n > 15 || n < 1) return;
  if (showing !== 'count') { stopShow(); showing = 'count'; clearTimeout(nextTimer); turn++; cur?.pause?.(); cur?.video?.pause(); body.classList.add('solo'); backdrop(true); $('#big').className = 'in'; }
  $('#big').replaceChildren(h('div.num', n)); const s = 0.3 * sky.aspect, c = COLOURS[n <= 3 ? 'strontium' : n <= 6 ? 'calcium' : 'charcoal'].rgb; sky.sparks(-s, 0.5, 70, c, 0.7); sky.sparks(s, 0.5, 70, c, 0.7);
  if (n <= 10) { const own = CFG.voice?.countdown; if (own) { if (n === 10 || (lastSec === null || lastSec > 10)) sound.say(own, { offset: 10 - n }); } else sound.say(`/audio/${S.lang}/${n}.mp3`, { late: 0.35 }); } else sound.tick(n);
}
function midnightShow({ late = 0 } = {}) {
  stopShow(); showing = 'midnight'; const my = ++showRun, go = (s, f) => setTimeout(() => { if (my === showRun) f(); }, Math.max(0, s - late) * 1000), after = (s, f) => { if (s >= late) go(s, f); };
  clearTimeout(nextTimer); turn++; cur?.pause?.(); cur?.video?.pause(); body.classList.add('solo'); backdrop(true); const big = $('#big');
  if (late < 12) { big.className = 'in'; big.replaceChildren(h('div.num.year', String(YEAR), h('small', t('happy')))); sound.say(CFG.voice?.declare || `/audio/${S.lang}/happy.mp3`); sound.cheer(10); }
  const own = shuffle(rockets()), W = sky.aspect, demo = mode === 'demo', end = demo ? 32 : 300;
  after(0, () => { for (let i = 0; i < 9; i++) sky.launch({ x: (i / 8 - 0.5) * W * 0.86, y: 0.62 + 0.2 * Math.abs(Math.sin(i * 1.7)), delay: Math.abs(i - 4) * 0.12 }); });
  after(1.2, () => sound.church(demo ? 4 : 12));
  // everyone's firework at once: the whole party in the sky within the first seconds
  after(2.2, () => own.slice(0, 60).forEach((g, i) => sky.launch({ design: g.design, x: ((i * 0.618034) % 1 - 0.5) * W * 0.84, y: 0.5 + ((i * 0.414214) % 1) * 0.36, delay: i * Math.min(0.22, 8 / Math.max(1, own.length)) })));
  after(4, () => volley(520)); after(14, () => { big.className = ''; body.classList.remove('solo'); });
  // then each guest gets a solo, with their name in the sky
  if (own.length) { const gap = demo ? 2 : Math.min(6, Math.max(1.1, (end - 60) / own.length)); after(15, () => volley(1900)); own.forEach((g, i) => { if (15 + i * gap < end - 14) after(15 + i * gap, () => sky.launch({ design: { ...g.design, size: 3 }, name: g.name || t('someone'), x: ((i * 0.618034) % 1 - 0.5) * W * 0.66, y: 0.66 + (i % 3) * 0.07 })); }); }
  after(end - 12, () => volley(230)); after(end - 3, quiet); after(end, () => { stopShow(); if (S.recap && startRecap()) advance(); else if (mode === 'demo') demoStep(); else advance(); });
}
/** Announcements and other places' midnights share the screen and the voice: one at a time, the rest wait their turn. */
let waiting = [], free = 0, late_ = [];
function inTurn(run, until) { waiting.push({ run, until }); nextInLine(); }
function nextInLine() {
  if (showing || overUntil || Date.now() < free) return;
  while (waiting.length && !overUntil) { const x = waiting.shift(); if (now() <= x.until) x.run(); }
  if (!overUntil && late_.length) late_.splice(0).slice(-12).forEach((i, k) => setTimeout(() => flyGuest(i), k * 350));
}
function overlay(pic, sec, ...kids) { clearTimeout(overTimer); const o = $('#over'); overUntil = Date.now() + sec * 1000; body.classList.add('solo'); const base = h('div.slide.in', { style: { transition: 'none' } }); o.replaceChildren(base); if (pic) img(src(pic), sec).then((i) => base.prepend(i), () => {}); base.append(h('div.shade'), text(kids)); const c = credit(pic); if (c) base.append(c); fit(base, true); o.classList.add('in'); hold();
  overTimer = setTimeout(() => { o.classList.remove('in'); overUntil = 0; free = Date.now() + 1500; quiet(); if (!showing) body.classList.remove('solo'); release(); }, sec * 1000); return base; }
const FAMOUS = ['sydney', 'tokyo', 'dubai', 'paris', 'london', 'rio', 'newyork', 'losangeles', 'stockholm', 'giza', 'hongkong', 'bangkok', 'athens', 'reykjavik', 'delhi', 'auckland', 'kathmandu', 'chicago', 'honolulu'];
function mini(w, force) {
  if (showing || (!force && (!S.minis || Math.abs(TARGET - w.at) < 90e3))) return; const ps = [...w.places].sort((a, b) => (FAMOUS.indexOf(b.id) >= 0) - (FAMOUS.indexOf(a.id) >= 0) || (!!picFor(b.id)) - (!!picFor(a.id))), p = ps[0];
  sound.chime(); if (S.miniVoice) setTimeout(() => sound.say(`/audio/${S.lang}/place-${p.id}.mp3`), 1100);
  overlay(picFor(p.id) || picFor('fireworks'), 22, h('h2', t('nowIn', { y: YEAR, p: L(p.name) })), h('div.hi', p.hi), ps.length > 1 && h('p', t('alsoIn', { p: listNames(ps.slice(1, 5).map((x) => L(x.name))) })));
  sky.water = 0; volley(850); setTimeout(() => { if (overUntil) quiet(); }, 17000);
}
function announce(s, soon = true) {
  if (showing || Math.abs(TARGET - now()) < 40e3) return; sound.chime(); setTimeout(() => (s.type === 'other' || !overUntil ? 0 : sound.say(`/audio/${S.lang}/${soon ? 'soon-' : ''}${s.type}.mp3`, { late: 4 })), 1300);
  const n = Math.round((s.at - now()) / 60e3), head = !soon ? title(s) : n === 1 ? t('in1', { p: title(s) }) : n > 1 && n <= 90 ? t('inMin', { p: title(s), n }) : t('soonAt', { p: title(s) });
  const pic = { drinks: 'champagne', dinner: 'table', toast: 'champagne', speeches: 'table', fireworks: 'fireworks', games: 'people', dancing: 'people', breakfast: 'snow' }[s.type]; overlay(picFor(pic, 'champagne') || anyPic(), 25, h('div.hi', soon ? cap(t('at', { t: hhmm(s.at) })) : hhmm(now())), h('h2', head), s.note && h('p', s.note));
}
/** Gathers everyone, counts 3-2-1, and shows how to send the picture. */
function group() {
  if (showing || overUntil || Math.abs(TARGET - now()) < 90e3) return; sound.chime(); const lead = mode === 'demo' ? 8 : 35, end = Date.now() + lead * 1000, base = overlay(picFor('people', 'champagne') || anyPic(), lead + 21), T = base.querySelector('.text'); let was = null;
  const step = () => {
    if (!base.isConnected || !overUntil) { clearInterval(i); return; }
    const n = Math.ceil((end - Date.now()) / 1000), k = n > 3 ? n : n > 0 ? -n : n > -4 ? 'smile' : 'send'; if (k === was) return;
    if (n > 0 && n <= 3) { T.replaceChildren(h('h2.three', n)); sound.say(`/audio/${S.lang}/${n}.mp3`, { late: 0.35 }); } else if (k === 'smile') { T.replaceChildren(h('h2.three', t('groupSmile'))); sound.bell(1047, 0.3); }
    else if (k === 'send') { T.replaceChildren(h('h2', t('groupSend')), h('div.qr', { svg: qr(CFG.join.qr) }), h('p', t('groupHow'))); } else if (typeof was !== 'number' || was < 0) T.replaceChildren(h('h2', t('groupHead')), h('p', t('groupBody')), h('div.hi', t('groupIn', { n }))); else T.lastChild.textContent = t('groupIn', { n });
    if (typeof was !== typeof k || k < 0) fit(base, true); was = k;
  }; const i = setInterval(step, 100); step();
}
const cap = (x) => x[0].toUpperCase() + x.slice(1);
function flyGuest(i) {
  const p = i.name || t('someone'), up = now() >= TARGET; sky.launch({ design: i.design, name: up ? p : `${t('testShot')}: ${p}`, y: 0.68 });
  const e = h('div.chip', t(up ? 'rocketSent' : 'rocketIn', { p })); $('#hud .tm').append(e); setTimeout(() => e.remove(), 7000);
}
const emojis = { n: 0 };
/** Emojis from the phones float up across the picture: { heart: 3, clap: 1 }. */
function react(counts) {
  if (!S.reactions || !begun) return; const max = S.calm ? 10 : 45, all = shuffle(Object.entries(counts).flatMap(([e, n]) => Array(Math.min(n, 20)).fill(e)));
  for (const [i, e] of all.entries()) {
    if (emojis.n >= max) return; emojis.n++; const sec = (S.calm ? 9 : 5.5) + Math.random() * 2.5;
    const el = h('div', { style: { '--x': `${3 + Math.random() * 89}%`, '--w': `${(4 + Math.random() * 3.2).toFixed(1)}rem`, '--t': `${sec}s`, 'animation-delay': `${Math.min(i * 0.09, 1.5)}s` } }, h('img', { src: `/emoji/${e}.svg`, alt: '', style: { 'animation-delay': `${-Math.random() * 3}s` } }));
    $('#react').append(el); setTimeout(() => { el.remove(); emojis.n--; }, (sec + 1.6) * 1000);
  }
}
function arrived(i) {
  if (i.kind === 'photo' || i.kind === 'video') { if (recap) fresh.push(i.id); else prog.push('g_photos', i.id); } else if (i.kind !== 'firework') prog.push('g_words', i.id);
  else if (showing === 'midnight') flyGuest(i); else if (overUntil) late_.push(i); else if (!showing) flyGuest(i);
}

// ---------- heartbeat ----------
let zoneMin = 0; const groupAt = () => groupTime(CFG.groupAt || '00:30', zone(), YEAR);
function beat() {
  const n = now(), r = TARGET - n, sec = Math.ceil(r / 1000);
  if (mode !== 'live' && (nearMidnight() || (modeEnds && real() > modeEnds))) { live(); return; }
  if (sec !== lastSec) {
    if (sec >= 1) second(sec); else if (last < TARGET && n >= TARGET && n - TARGET < 5 * 60e3) midnightShow({ late: (n - TARGET) / 1000 });
    lastSec = sec; tickHud(); if (sec % 2 === 0) fit(cur);
    for (const w of crossed(WAVE, last, n)) inTurn(() => mini(w), n + 3 * 60e3);
    for (const x of crossed(heads(sched().filter((s) => s.announce), CFG.leadMin ?? 10, WAVE, TARGET, S.groupPhoto ? [groupAt()] : []), last, n)) inTurn(() => announce(x.event), x.event.at - 60e3);
    if (S.recap && !showing && mode !== 'demo' && crossed(RECAP_AT.map((m) => ({ at: TARGET + m * 60e3 })), last, n).length && !recap && startRecap()) advance();
    if (S.groupPhoto) for (const x of crossed([{ at: groupAt() }], last, n)) inTurn(group, x.at + 5 * 60e3);
    if (mode === 'demo' && sec % 7 === 0) react({ [['party', 'cheers', 'heart', 'laugh', 'clap', 'wow', 'fire'][Math.floor(Math.random() * 7)]]: 3, heart: 1 });
    nextInLine();
  }
  last = n; if (n - zoneMin > 60e3 || n < zoneMin) { zoneMin = n; if (partyYear(n, zone()) !== YEAR) { retime(); hud(); } }
}

// ---------- demo ----------
let demoRun = 0, demoNext = null;
function demo() {
  if (nearMidnight()) return; stopShow(); demoItems = demoGuests(); demoRun++;
  const tour = ['p_landmarks', 'v_fireworks', 'l_globe', 'p_people', 'l_facts', 'v_people', 'g_words', 'p_culture', 'l_map', 'v_culture', 'l_join', 'v_world', 'p_snow', 'g_polls', 'v_fire', 'l_places', 'p_year', 'v_snow', 'l_schedule', 'p_fireworks', 'l_news', 'g_photos', 'l_fireworks', 'v_countdown', 'p_space', 'l_count']; let i = 0;
  const step = () => { while (i < tour.length && !itemsOf(tour[i]).length) i++; if (i < tour.length) return prog.from(tour[i++], itemsOf); if (i++ === tour.length) { const w = WAVE.find((x) => x.places[0].id === 'tokyo') || WAVE[8]; mini(w, true); const my = demoRun; setTimeout(() => { if (my === demoRun && mode === 'demo') { jump(18, 'demo'); } }, 23000); clearTimeout(nextTimer); turn++; } return null; };
  // mid-afternoon of New Year's Eve, so that part of the world has already crossed over
  shift = midnight(zone(), partyYear(real(), zone())) - 5.5 * 36e5 - real(); last = now(); lastSec = null; demoNext = step; setMode('demo'); retime(); hud(); advance();
}
const demoStep = () => demo();

// ---------- settings ----------
function change(patch, redraw) {
  const lang = S.lang; S = tidy(patch, S); stored = S; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode: keep it for this session */ }
  sound.volumes(); if (S.lang !== lang) { sound.preload(S.lang, CFG.voice); if (mode === 'demo') demoItems = demoGuests(); } if (cur?.video) cur.video.volume = S.videoVol / 100; if ('calm' in patch) { sky.calm = S.calm; if (S.calm) { sky.clear(); note = ''; if (cur?.extra) advance(); } } if ('quality' in patch) sky.quality = S.quality === 'low' ? 0.4 : 1; hud(); if (redraw && begun && !showing) advance();
  if (['mode', 'cats', 'one'].some((k) => k in patch) && begun && cur && !showing && !recap && !prog.allowed(S, Object.keys(CATS)).includes(cur.pick.cat)) advance();
}
/** What the host has set for all screens since this one last heard, however long it has been away. */
let seen = null; try { seen = JSON.parse(localStorage.getItem(`${KEY}-seen`)); } catch { /* as new */ }
function catchUp() {
  const d = CFG.displayDefaults || {}, at = CFG.displayAt || {}, fresh = !Object.keys(stored).length, top = Math.max(seen || 0, ...Object.values(at));
  const p = Object.fromEntries(Object.entries(d).filter(([k, v]) => fresh || (at[k] || 0) > (seen || 0) || (seen === null && k === 'calm' && v === true)));
  if (top !== seen) { seen = top; try { localStorage.setItem(`${KEY}-seen`, JSON.stringify(seen)); } catch { /* private mode */ } }
  if (Object.keys(p).length) change(p, 'lang' in p && p.lang !== S.lang);
}
function openSettings() {
  const d = $('#settings'), acts = { demo: () => { d.close(); demo(); }, jump60: () => { d.close(); jump(60); advance(); }, jump20: () => { d.close(); jump(20); }, recap: () => { d.close(); if (!showing && startRecap(true)) advance(); }, group: () => { d.close(); inTurn(group, Infinity); }, mini: () => { d.close(); mini(WAVE[Math.floor(Math.random() * WAVE.length)], true); }, voice: async () => { await sound.unlock(); sound.say(`/audio/${S.lang}/happy.mp3`, { late: 5 }); }, full, redraw: () => { const y = d.scrollTop; openSettings(); d.scrollTop = y; } };
  d.replaceChildren(h('header', h('h2', t('settings')), h('button.btn', { onclick: () => d.close() }, t('close'))), settingsForm({ t, isEmpty: (c) => !itemsOf(c).length, s: { ...S }, set: (p) => change(p, 'lang' in p), actions: acts, footer: h('p.hint', t('thisScreen'), ' ', h('a', { href: '/admin', target: '_blank', style: { color: 'var(--flare)' } }, t('adminLink'))) })); if (!d.open) d.showModal();
}
function full() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }

// ---------- server ----------
async function sync() { const k = await clockSkew(); if (k !== null && !showing && Math.abs(k - skew) > 150) { skew = k; last = now(); } }
/** The wifi code is only given to TVs that may show it. */
async function askWifi() { let w = null; if (CFG.wifi) try { w = (await api('GET', `/api/wifi?screen=${ME}`)).wifi; } catch { return; } if (w?.qr !== WIFI?.qr) { WIFI = w; hud(); } }
function take(b) { if (b.config) { CFG = b.config; catchUp(); askWifi(); } if ('clock' in b) clockOff = b.clock; if (b.items) items = b.items; if (b.votes) votes = b.votes; if (b.news) news = b.news; if (b.extra) extra = b.extra; }
let lost = 0;
/** However short the break was, something may have been said meanwhile. */
async function refresh(es) { try { take(await api('GET', '/api/bootstrap')); retime(); hud(); } catch { if (es.readyState === 1) setTimeout(() => refresh(es), 3000); } }
let ME = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join(''); try { ME = localStorage.getItem(`${KEY}-id`) || ME; localStorage.setItem(`${KEY}-id`, ME); } catch { /* a new one each time */ }
const hevc = playsHevc();
/** Tells the admin page that this screen is alive, and what it shows. */
const report = () => api('POST', '/api/screen', { id: ME, cat: showing || (overUntil ? 'over' : cur?.pick.cat), mode, started: begun, sound: sound.on, calm: S.calm, hevc, w: innerWidth, h: innerHeight }).catch(() => {});
function listen() {
  const es = new EventSource(`/api/events?screen=${ME}`);
  es.onopen = () => { clearTimeout(lost); lost = 0; online = true; refresh(es); report(); };
  es.onerror = () => { lost ||= setTimeout(() => { online = false; hud(); }, 8000); if (es.readyState === 2) setTimeout(listen, 5000); };
  es.onmessage = (m) => { const { type, data } = JSON.parse(m.data);
    if (type === 'items') { items = data; if (cur && ['g_photos', 'g_words', 'g_recap'].includes(cur.pick?.cat) && !['open', 'close'].includes(cur.pick.id) && !guests().some((i) => i.id === cur.pick.id)) advance(); } else if (type === 'arrived') arrived(data); else if (type === 'votes') { votes = data; cur?.votes?.(); } else if (type === 'react') react(data); else if (type === 'news') news = data;
    else if (type === 'config') { take({ config: data }); sound.preload(S.lang, CFG.voice); retime(); hud(); cur?.votes?.(); } else if (type === 'clock') { clockOff = data; hud(); sync(); } else if (type === 'command') command(data); };
}
function command(c) { ({ jump: () => { jump(c.seconds); if (c.seconds > 20) advance(); }, mini: () => inTurn(() => mini(WAVE[Math.floor(Math.random() * WAVE.length)], true), Infinity), demo, live, next: () => advance(), reload: () => location.reload(), announce: () => { const s = sched().find((x) => x.id === c.id); if (s) inTurn(() => announce(s, c.when !== 'now'), Infinity); }, recap: () => { if (!showing && startRecap(true)) advance(); }, group: () => inTurn(group, Infinity) })[c.name]?.(); }

async function wake() { try { await navigator.wakeLock?.request('screen'); } catch { /* not allowed on plain http */ } }
async function begin(fullscreen) { if (begun) return; begun = true; $('#start').replaceChildren(); await sound.unlock(); if (fullscreen && !Q.has('window')) full(); sound.preload(S.lang, CFG.voice); wake(); hud(); if (!S.calm) tell(`${t('flashShow')}. ${t('flashHow')}`, 15); if (Q.get('demo')) demo(); else if (Q.get('test')) { jump(+Q.get('test') || 60); if (now() < TARGET - 16e3) advance(); } else if (now() >= TARGET && now() - TARGET < 5 * 60e3) midnightShow({ late: (now() - TARGET) / 1000 }); else if (!showing) advance(); }

async function main() {
  const [b, m] = await Promise.all([api('GET', '/api/bootstrap').catch(() => null), fetch('/media/media.json').then((r) => (r.ok ? r.json() : [])).catch(() => []), sync()]);
  if (b) take(b); else online = false; media = m; readyMidnight(); last = now(); retime(); hud(); listen(); setInterval(beat, 50); setInterval(report, 15e3); setInterval(drift, 3 * 60e3); setInterval(rest, 60e3); setInterval(sync, 10 * 60e3);
  setInterval(() => { if (document.visibilityState === 'visible') wake(); }, 5 * 60e3);
  const go = h('button.btn.go', { onclick: () => begin(true) }, t('start')); $('#start').append(h('div', h('h1', t('startHead')), h('p', t('startHint')), go, h('p.small', `${t('flashShow')}. ${t('flashHow')}.`))); go.focus();
  if (Q.has('go')) begin(false); else setTimeout(() => begin(false), 25000); // unattended screens start by themselves
}
let mouse; addEventListener('mousemove', () => { body.classList.add('mouse'); clearTimeout(mouse); mouse = setTimeout(() => body.classList.remove('mouse'), 3000); });
addEventListener('pointerdown', async () => { if (begun && !sound.on) { await sound.unlock(); sound.preload(S.lang, CFG.voice); hud(); } });
addEventListener('keydown', (e) => { if (!begun || $('#settings').open || e.ctrlKey || e.metaKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; const k = e.key.toLowerCase(); if (k === 's' || k === 'contextmenu') openSettings(); else if (k === 'f') full(); else if (k === 'arrowright') advance(); else if (k === 'escape' && mode !== 'live') live(); else if (k === 'enter' && e.target === body) openSettings(); });
window.party = { jump, demo, live, mini, group, drift, rest, announce, react, recap: () => startRecap(true) && advance(), get state() { return { mode, showing, over: overUntil > 0, waiting: waiting.length, recap: recap?.length ?? null, now: now(), target: TARGET, year: YEAR, cat: cur?.pick, left: held ? held.left : nextAt - Date.now(), calm: S.calm, voices: sound.voices, particles: sky.n, sound: sound.on }; }, showItem, sky, itemsOf };
main();
