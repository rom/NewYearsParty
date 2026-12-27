import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { Store } from './lib/store.js';
import { News } from './lib/news.js';
import { listExtra, makeFolders } from './lib/extra.js';
import { openKiosk } from './lib/kiosk.js';
import { cleanFile } from './lib/clean.js';
import { writeZip } from './lib/zip.js';
import { keepsake } from './lib/keepsake.js';
import { videoFormat } from './public/js/codec.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/mp4', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const MB = 1 << 20;
const KINDS = ['greeting', 'prediction', 'resolution', 'memory'];
export const SHAPES = ['peony', 'willow', 'ring', 'heart', 'star', 'palm', 'crossette', 'spiral'];
export const COLOURS = ['strontium', 'calcium', 'sodium', 'barium', 'copper', 'violet', 'magnesium', 'charcoal'];
export const REACTIONS = ['party', 'cheers', 'heart', 'laugh', 'clap', 'wow', 'fire']; // pictures in public/emoji
const SCHEDULE_TYPES = ['drinks', 'dinner', 'toast', 'speeches', 'fireworks', 'games', 'dancing', 'breakfast', 'other'];
const COMMANDS = ['jump', 'mini', 'demo', 'live', 'next', 'reload', 'announce', 'recap', 'group'];

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const both = (v, n) => (typeof v === 'object' && v ? { en: clean(v.en || v.sv, n), sv: clean(v.sv || v.en, n) } : { en: clean(v, n), sv: clean(v, n) });
class Bad extends Error { constructor(code, status = 400) { super(code); this.status = status; } }

// Decide what a file is from its bytes, never from its name.
export function sniff(b) {
  const a = (i, n) => b.toString('latin1', i, i + n);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['photo', '.jpg'];
  if (a(1, 3) === 'PNG') return ['photo', '.png'];
  if (a(0, 4) === 'GIF8') return ['photo', '.gif'];
  if (a(0, 4) === 'RIFF' && a(8, 4) === 'WEBP') return ['photo', '.webp'];
  if (a(0, 4) === 'RIFF' && a(8, 4) === 'WAVE') return ['audio', '.wav'];
  if (a(4, 4) === 'ftyp') return a(8, 3) === 'M4A' ? ['audio', '.m4a'] : /^(heic|heix|mif1|msf1|avif)/.test(a(8, 4)) ? null : ['video', '.mp4'];
  if (b.readUInt32BE(0) === 0x1a45dfa3) return ['video', '.webm'];
  if (a(0, 4) === 'OggS') return ['audio', '.ogg'];
  if (a(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return ['audio', '.mp3'];
  return null;
}

/** Reads just the parts of a video that tell its format. */
async function formatOf(file) {
  const f = await fs.promises.open(file, 'r'); try { return await videoFormat(async (at, n) => { const b = Buffer.alloc(n), r = await f.read(b, 0, n, at); if (r.bytesRead !== n) throw new Error('short'); return b; }, (await f.stat()).size); } finally { await f.close(); }
}
const nearby = (url) => { try { const h = new URL(url).hostname; return /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[f[cde])/.test(h) || h.endsWith('.local') || !/[.:]/.test(h); } catch { return false; } };
const esc = (s) => s.replace(/[\\;,:"]/g, '\\$&');
export const wifiCode = ({ ssid, password }) => (password ? `WIFI:T:WPA;S:${esc(ssid)};P:${esc(password)};;` : `WIFI:T:nopass;S:${esc(ssid)};;`);

export function cleanSchedule(list) {
  return (Array.isArray(list) ? list : []).slice(0, 60).filter((s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s?.time)).map((s) => ({
    id: clean(s.id, 20) || crypto.randomUUID().slice(0, 8), day: s.day === 'day' ? 'day' : 'eve', time: s.time,
    type: SCHEDULE_TYPES.includes(s.type) ? s.type : 'other', title: clean(s.title, 60), note: clean(s.note, 140), announce: !!s.announce,
  }));
}

export function lanAddresses() {
  const score = (n, ip) => (/^(docker|br-|veth|vmnet|vEthernet|utun|tun|tap|wsl)/i.test(n) ? 10 : 0) + (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
  return Object.entries(os.networkInterfaces()).flatMap(([n, l]) => l.filter((i) => i.family === 'IPv4' && !i.internal).map((i) => [score(n, i.address), i.address])).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

export function createApp({ dataDir = process.env.DATA_DIR || path.join(ROOT, 'data'), port = +(process.env.PORT || 2027) } = {}) {
  const extra = path.join(dataDir, 'extra'); makeFolders(extra);
  const store = new Store(dataDir), news = new News(store);
  const streams = new Map(), screens = new Map(), tries = new Map(), rates = new Map();
  let realPort = port;

  const emit = (type, data) => { const m = `data: ${JSON.stringify({ type, data })}\n\n`; for (const s of streams.keys()) s.write(m); };
  /** A TV counts as connected while its line is open and it keeps reporting: a lost wifi does not close the line for minutes. */
  const connected = (id) => !!screens.get(id)?.on && Date.now() - screens.get(id).seen < 90e3;
  const tvs = () => [...screens.keys()].filter(connected);
  const hevcWorks = () => { const l = tvs(); return l.length > 0 && l.every((id) => screens.get(id).hevc); };
  const joinUrl = () => {
    const c = store.config, base = c.publicUrl || `http://${lanAddresses()[0] || 'localhost'}:${realPort}`;
    return { url: `${base.replace(/\/$/, '')}/join`, qr: `${base.replace(/\/$/, '')}/join${c.qrSignsIn ? '#k=' + encodeURIComponent(store.auth.guest) : ''}` };
  };
  // With an address on the internet, guests need no wifi, and its password must not be readable from outside.
  const wifi = () => { const c = store.config; return c.wifi.ssid && (!c.publicUrl || nearby(c.publicUrl)) ? { ssid: c.wifi.ssid, qr: wifiCode(c.wifi) } : null; };
  const tally = () => Object.fromEntries(store.config.polls.map((p) => { const v = Object.values(store.votes[p.id] || {}); return [p.id, p.options.map((o) => v.filter((x) => x === o.id).length)]; }));
  const pub = ({ guest, clean: _, ...i }) => i;
  const publicConfig = () => { const { title, timezone, schedule, leadMin, polls, displayDefaults, displayAt, voice, news: n, groupAt } = store.config; return { title, timezone, schedule, leadMin, polls, displayDefaults, displayAt, voice, news: n, groupAt, join: joinUrl(), wifi: !!wifi() }; };
  /** The wifi password goes to the computer itself, and to the TVs the host has picked. Nobody else can read it. */
  const local = (req) => /^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress || '') && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '') && !req.headers['x-forwarded-for'] && !req.headers.forwarded;
  /** What everyone may see. A firework that waits for approval goes up all the same, but without the name: only the name needs approval. */
  const open = (i) => (i.ok ? pub(i) : i.kind === 'firework' && !i.hidden ? { ...pub(i), name: '' } : null);
  const visible = () => store.items.map(open).filter(Boolean);
  const pushItems = () => emit('items', visible());

  // Reactions are gathered for a moment, so that a cheering room does not mean hundreds of messages a second.
  let cheers = {}, cheerTimer = null;
  const cheer = (e) => { cheers[e] = (cheers[e] || 0) + 1; cheerTimer ||= setTimeout(() => { emit('react', cheers); cheers = {}; cheerTimer = null; }, 250); };

  const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => { const i = c.indexOf('='); return [c.slice(0, i).trim(), c.slice(i + 1).trim()]; }));
  const who = (req, role) => store.verify(cookies(req)[`nyp_${role}`], role);
  const need = (req, role) => { const id = who(req, role); if (!id) throw new Bad('login', 401); return id; };
  const send = (res, data, status = 200, h = {}) => { res.writeHead(status, { 'content-type': TYPES['.json'], 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(data)); };
  const body = async (req) => {
    if (!(req.headers['content-type'] || '').startsWith('application/json')) throw new Bad('json');
    let n = 0; const parts = [];
    for await (const c of req) { if ((n += c.length) > 256 * 1024) throw new Bad('too-big', 413); parts.push(c); }
    try { const v = JSON.parse(Buffer.concat(parts)); if (v && typeof v === 'object') return v; } catch { /* below */ }
    throw new Bad('json');
  };
  const limit = (map, key, max, ms) => {
    const now = Date.now(); let r = map.get(key);
    if (!r || r.until < now) map.set(key, r = { n: 0, until: now + ms });
    if (++r.n > max) throw new Bad('slow-down', 429);
    if (map.size > 5000) for (const [k, v] of map) if (v.until < now) map.delete(k);
  };

  async function receive(req, kinds, maxMB) {
    const max = maxMB * MB; if (+(req.headers['content-length'] || 0) > max) throw new Bad('too-big', 413);
    const tmp = path.join(store.uploads, `${crypto.randomUUID()}.part`);
    let head = Buffer.alloc(0), size = 0;
    try {
      await pipeline(req, new Transform({ transform(c, _, cb) { size += c.length; if (head.length < 16) head = Buffer.concat([head, c.subarray(0, 16)]); cb(size > max ? new Bad('too-big', 413) : null, c); } }), fs.createWriteStream(tmp));
      const kind = head.length >= 12 ? sniff(head) : null;
      if (!kind || !kinds.includes(kind[0])) throw new Bad('file-type', 415);
      const name = crypto.randomUUID() + kind[1], file = path.join(store.uploads, name);
      fs.renameSync(tmp, file); // takes out where and when it was made; a file that cannot be read is refused
      try { cleanFile(file); } catch { fs.rmSync(file, { force: true }); fs.rmSync(`${file}.part`, { force: true }); throw new Bad('file-type', 415); }
      return { kind: kind[0], url: `/uploads/${name}` };
    } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  }
  const dropFile = (url) => { if (/^\/uploads\/[\w-]+\.\w+$/.test(url || '')) fs.rmSync(path.join(store.uploads, path.basename(url)), { force: true }); };
  const removeItem = (id) => { const i = store.items.findIndex((x) => x.id === id); if (i < 0) throw new Bad('not-found', 404); dropFile(store.items[i].url); store.items.splice(i, 1); store.save(); pushItems(); };
  const addItem = (guest, item) => {
    if (store.items.filter((i) => i.guest === guest).length >= 200) throw new Bad('slow-down', 429);
    const it = { id: crypto.randomUUID().slice(0, 12), at: Date.now(), ok: !store.config.moderation, hidden: false, guest, clean: true, ...item };
    store.items.push(it); store.save();
    if (open(it)) { pushItems(); emit('arrived', open(it)); }
    emit('admin-ping', 1);
    return pub(it);
  };

  // Uploads from before hidden details were taken out: do it now. What cannot be cleaned is hidden until the host decides.
  for (const i of store.items) if (i.url && !i.clean) { try { cleanFile(path.join(store.uploads, path.basename(i.url))); i.clean = true; } catch (e) { if (e.code !== 'ENOENT') { i.ok = false; i.hidden = true; } } store.save(); }

  const routes = {
    'GET /api/time': (req, res) => send(res, { now: Date.now() }),
    'GET /api/wifi': (req, res, u) => { send(res, { wifi: local(req) || store.config.wifiScreens.includes(u.searchParams.get('screen')) ? wifi() : null }); },
    'GET /api/bootstrap': (req, res) => send(res, { now: Date.now(), config: publicConfig(), items: visible(), votes: tally(), news: news.items, clock: news.clockSkew, extra: listExtra(extra) }),
    'POST /api/screen': async (req, res) => { // a TV tells what it is doing, for the admin page
      const b = await body(req), s = screens.get(clean(b.id, 40)); if (!s) throw new Bad('not-found', 404);
      const a = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      Object.assign(s, { seen: Date.now(), local: local(req), at: /^(127\.|::1$)/.test(a) ? '' : a, cat: clean(b.cat, 20), mode: clean(b.mode, 10), started: !!b.started, sound: !!b.sound, calm: !!b.calm, hevc: !!b.hevc, w: Math.round(+b.w) || 0, h: Math.round(+b.h) || 0 }); send(res, { ok: true });
    },
    'GET /api/events': (req, res, u) => {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      const id = clean(u.searchParams.get('screen'), 40), s = id && (screens.get(id) || (screens.size < 200 && { id, on: 0 }));
      res.write('retry: 2000\n\n'); streams.set(res, id ? 'screen' : u.searchParams.get('as') || 'other');
      if (s) { screens.set(id, s); s.on++; s.seen = Date.now(); s.gone = 0; emit('admin-ping', 1); }
      req.on('close', () => { streams.delete(res); if (s) { s.on--; if (!s.on) s.gone = Date.now(); emit('admin-ping', 1); } });
    },
    'POST /api/login': async (req, res) => {
      const b = await body(req), role = b.role === 'admin' ? 'admin' : 'guest';
      const key = `${role}:${req.socket.remoteAddress}`;
      limit(tries, key, role === 'admin' ? 10 : 60, 5 * 60e3); // guests may share one address behind a router
      if (!store.checkPassword(role, String(b.password ?? '').slice(0, 200))) throw new Bad('wrong-password', 403);
      const id = who(req, role) || crypto.randomBytes(9).toString('hex');
      send(res, { ok: true }, 200, { 'set-cookie': `nyp_${role}=${store.sign(role, id)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${role === 'admin' ? 172800 : 604800}` });
    },
    'GET /api/guest/me': (req, res) => { const id = need(req, 'guest'); send(res, { items: store.items.filter((i) => i.guest === id).map(pub), hevc: hevcWorks(), votes: Object.fromEntries(store.config.polls.map((p) => [p.id, store.votes[p.id]?.[id] ?? null])) }); },
    'POST /api/guest/message': async (req, res) => {
      const g = need(req, 'guest'); limit(rates, g, 40, 60e3); const b = await body(req), text = clean(b.text, 240);
      if (!text) throw new Bad('empty');
      send(res, addItem(g, { kind: KINDS.includes(b.kind) ? b.kind : 'greeting', text, name: clean(b.name, 30) }));
    },
    'POST /api/guest/firework': async (req, res) => {
      const g = need(req, 'guest'); limit(rates, g, 40, 60e3); const b = await body(req);
      const old = store.items.find((i) => i.guest === g && i.kind === 'firework'); // one rocket each; designing again replaces it
      const name = clean(b.name, 30), held = store.held[g], known = old?.ok && old.name === name; // the same name does not need a second approval
      if (old) store.items.splice(store.items.indexOf(old), 1);
      const c = (x, d) => (COLOURS.includes(x) ? x : d);
      send(res, addItem(g, { kind: 'firework', name, ok: !held && (!store.config.moderation || !name || !!known), design: { shape: SHAPES.includes(b.shape) ? b.shape : 'peony', a: c(b.a, 'strontium'), b: c(b.b, 'magnesium'), size: Math.min(3, Math.max(1, Math.round(+b.size) || 2)), crackle: !!b.crackle } }));
    },
    'POST /api/guest/react': async (req, res) => {
      const g = need(req, 'guest'); limit(rates, `react:${g}`, 40, 10e3); const b = await body(req);
      if (!REACTIONS.includes(b.e)) throw new Bad('not-found', 404);
      cheer(b.e); send(res, { ok: true });
    },
    'POST /api/guest/vote': async (req, res) => {
      const g = need(req, 'guest'), b = await body(req), p = store.config.polls.find((x) => x.id === b.poll), o = Number.isInteger(b.option) ? p?.options[b.option] : p?.options.find((x) => x.id === b.option);
      if (!o) throw new Bad('not-found', 404);
      (store.votes[p.id] ||= {})[g] = o.id; store.save(); emit('votes', tally()); send(res, { ok: true, votes: tally() });
    },
    'PUT /api/guest/upload': async (req, res, u) => {
      const g = need(req, 'guest'); limit(rates, g, 40, 60e3);
      const f = await receive(req, ['photo', 'video'], 200);
      if (f.kind === 'video' && f.url.endsWith('.mp4')) { // better to say so now than to have the TV skip it in silence
        const v = await formatOf(path.join(store.uploads, path.basename(f.url))); if (v !== 'ok' && !(v === 'hevc' && hevcWorks())) { dropFile(f.url); throw new Bad('video-format', 415); }
      }
      send(res, addItem(g, { ...f, name: clean(u.searchParams.get('name'), 30), text: clean(u.searchParams.get('caption'), 120) }));
    },
    'POST /api/guest/remove': async (req, res) => {
      const g = need(req, 'guest'), b = await body(req);
      if (!store.items.some((i) => i.id === b.id && i.guest === g)) throw new Bad('not-found', 404);
      removeItem(b.id); send(res, { ok: true });
    },
    'GET /api/admin/state': (req, res) => {
      need(req, 'admin'); const { ...config } = store.config;
      send(res, { config, guestPassword: store.auth.guest, items: store.items.map(pub), votes: tally(), join: joinUrl(), addresses: lanAddresses().map((a) => `http://${a}:${realPort}`), wifi: wifi(), saveError: store.saveError || null, phones: [...streams.values()].filter((x) => x === 'phone').length,
        now: Date.now(), screens: [...screens.values()].filter((s) => connected(s.id) || Date.now() - s.seen < 12 * 36e5).map(({ on, ...s }) => ({ ...s, on: connected(s.id), wifi: s.local || store.config.wifiScreens.includes(s.id) })), news: { ...news.status, count: news.items.length }, clockSkew: news.clockSkew });
    },
    'POST /api/admin/config': async (req, res) => {
      need(req, 'admin'); const b = await body(req), c = store.config;
      if ('title' in b) c.title = both(b.title, 60);
      if ('timezone' in b) { try { if (b.timezone !== 'auto') new Intl.DateTimeFormat('en', { timeZone: b.timezone }); c.timezone = b.timezone; } catch { throw new Bad('timezone'); } }
      if ('publicUrl' in b) { const v = clean(b.publicUrl, 200); if (v && !/^https?:\/\/[^\s/]+/.test(v)) throw new Bad('url'); c.publicUrl = v; }
      for (const k of ['qrSignsIn', 'moderation', 'news']) if (k in b) c[k] = !!b[k];
      if (b.wifi && typeof b.wifi === 'object') { const v = (x, n) => String(x ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, n); c.wifi = { ssid: v(b.wifi.ssid, 32).trim(), password: v(b.wifi.password, 63) }; }
      if ('leadMin' in b) c.leadMin = Math.min(60, Math.max(3, Math.round(+b.leadMin) || 10));
      if ('groupAt' in b) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.groupAt)) throw new Bad('time'); c.groupAt = b.groupAt; }
      if (b.wifiScreen && typeof b.wifiScreen === 'object') { const id = clean(b.wifiScreen.id, 40); c.wifiScreens = c.wifiScreens.filter((x) => x !== id); if (id && b.wifiScreen.on) c.wifiScreens = [...c.wifiScreens, id].slice(-20); }
      if ('schedule' in b) c.schedule = cleanSchedule(b.schedule);
      if (Array.isArray(b.polls)) c.polls = b.polls.slice(0, 20).map((p) => ({ id: clean(p.id, 20) || crypto.randomUUID().slice(0, 8), q: both(p.q, 120), options: (p.options || []).slice(0, 6).map((o) => ({ id: clean(o?.id, 20) || crypto.randomUUID().slice(0, 8), ...both(o, 50) })).filter((o) => o.en) })).filter((p) => p.q.en && p.options.length > 1);
      if (Array.isArray(b.newsFeeds)) c.newsFeeds = b.newsFeeds.map((s) => clean(s, 400)).filter((s) => /^https?:\/\//.test(s)).slice(0, 12);
      if (b.displayDefaults && typeof b.displayDefaults === 'object') { const at = Math.max(Date.now(), 1 + Math.max(0, ...Object.values(c.displayAt))); c.displayDefaults = { ...c.displayDefaults, ...b.displayDefaults }; c.displayAt = { ...c.displayAt, ...Object.fromEntries(Object.keys(b.displayDefaults).map((k) => [k, at])) }; }
      if (b.guestPassword !== undefined) { const p = clean(b.guestPassword, 60); if (p.length < 4) throw new Bad('short-password'); if (p !== store.auth.guest) store.setPassword('guest', p); }
      if (b.adminPassword) {
        if (String(b.adminPassword).length < 6) throw new Bad('short-password');
        store.setPassword('admin', b.adminPassword);
        res.setHeader('set-cookie', `nyp_admin=${store.sign('admin', crypto.randomBytes(9).toString('hex'))}; Path=/; HttpOnly; SameSite=Strict; Max-Age=172800`);
      }
      store.save(); emit('config', publicConfig()); if (Array.isArray(b.polls)) emit('votes', tally());
      if ('news' in b || 'newsFeeds' in b) news.refresh().then(() => emit('news', news.items)).catch(() => {});
      send(res, { ok: true });
    },
    'GET /api/admin/download': async (req, res) => {
      need(req, 'admin'); res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="new-year-party.zip"', 'cache-control': 'no-store' });
      try { await writeZip(res, keepsake(store)); res.end(); } catch (e) { if (!res.destroyed) console.error('download', e); res.destroy(); } // cut off, so that the browser does not take half a zip for a whole one
    },
    'POST /api/admin/item': async (req, res) => {
      need(req, 'admin'); const b = await body(req);
      if (Array.isArray(b.ids)) { // approve several: only those the host has seen in the list, and none that were hidden on purpose
        const l = store.items.filter((x) => !x.ok && !x.hidden && b.ids.includes(x.id)); for (const x of l) { x.ok = true; if (x.kind === 'firework') delete store.held[x.guest]; }
        store.save(); pushItems(); for (const x of l) if (x.kind !== 'firework') emit('arrived', pub(x)); // the fireworks have had their test shot
        return send(res, { ok: true, n: l.length });
      }
      const i = store.items.find((x) => x.id === b.id); if (!i) throw new Bad('not-found', 404);
      if (i.kind === 'firework') { if (b.action === 'show') delete store.held[i.guest]; else store.held[i.guest] = 1; } // or the guest could just send it again
      if (b.action === 'delete') removeItem(b.id);
      else { const was = i.ok; i.ok = b.action === 'show'; i.hidden = !i.ok; store.save(); pushItems(); if (i.ok && !was) emit('arrived', pub(i)); }
      send(res, { ok: true });
    },
    'POST /api/admin/command': async (req, res) => {
      need(req, 'admin'); const b = await body(req);
      if (!COMMANDS.includes(b.name)) throw new Bad('command');
      emit('command', { name: b.name, id: clean(b.id, 20), when: b.when === 'now' ? 'now' : 'soon', seconds: Math.min(3600, Math.max(5, +b.seconds || 60)), at: Date.now() }); send(res, { ok: true, screens: tvs().length });
    },
    'PUT /api/admin/voice': async (req, res, u) => {
      need(req, 'admin'); const slot = u.searchParams.get('slot');
      if (!['countdown', 'declare'].includes(slot)) throw new Bad('not-found', 404);
      const f = await receive(req, ['audio', 'video'], 20); // phone recorders often save sound in a video container
      dropFile(store.config.voice[slot]); store.config.voice = { ...store.config.voice, [slot]: f.url }; store.save(); emit('config', publicConfig()); send(res, { ok: true, url: f.url });
    },
    'POST /api/admin/voice/reset': async (req, res) => { need(req, 'admin'); await body(req); Object.values(store.config.voice).forEach(dropFile); store.config.voice = {}; store.save(); emit('config', publicConfig()); send(res, { ok: true }); },
  };

  function serveFile(req, res, base, rel, immutable) {
    const file = path.normalize(path.join(base, rel));
    if (!file.startsWith(base + path.sep)) throw new Bad('not-found', 404);
    let st; try { st = fs.statSync(file); } catch { throw new Bad('not-found', 404); }
    const type = TYPES[path.extname(file).toLowerCase()];
    if (!st.isFile() || !type) throw new Bad('not-found', 404);
    const etag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
    const h = { 'content-type': type, 'accept-ranges': 'bytes', etag, 'cache-control': immutable ? 'public, max-age=604800' : 'no-cache' };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let start = 0, end = st.size - 1, code = 200;
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(end, +m[2]); } else start = Math.max(0, st.size - +m[2]);
      if (start > end) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
      code = 206; h['content-range'] = `bytes ${start}-${end}/${st.size}`;
    }
    h['content-length'] = end - start + 1; res.writeHead(code, h);
    if (req.method === 'HEAD') return res.end();
    pipeline(fs.createReadStream(file, { start, end }), res).catch(() => {});
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('content-security-policy', "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'");
    try {
      const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname);
      const r = routes[`${req.method} ${p}`];
      if (r) return await r(req, res, u);
      if (!['GET', 'HEAD'].includes(req.method) || p.startsWith('/api/')) throw new Bad('not-found', 404);
      if (p.startsWith('/uploads/')) {
        const it = store.items.find((i) => i.url === p); // unapproved photos are for the host only
        if (it && !it.ok && !who(req, 'admin') && who(req, 'guest') !== it.guest) throw new Bad('not-found', 404);
        if (p.endsWith('.part')) throw new Bad('not-found', 404);
        return serveFile(req, res, store.uploads, p.slice(9), false);
      }
      if (p.startsWith('/extra/')) return serveFile(req, res, extra, p.slice(7), false);
      const page = { '/': 'index.html', '/join': 'join.html', '/admin': 'admin.html' }[p];
      serveFile(req, res, PUBLIC, page || p.slice(1), /^\/(media|audio|fonts)\//.test(p) && !p.endsWith('.json'));
    } catch (e) {
      if (!(e instanceof Bad) && !(e instanceof URIError)) console.error(e);
      if (!res.headersSent) send(res, { error: e instanceof Bad ? e.message : 'server' }, e.status || (e instanceof URIError ? 400 : 500), { connection: 'close' }); else res.end();
    }
  });
  server.requestTimeout = 15 * 60e3;
  const beat = setInterval(() => { for (const s of streams.keys()) s.write(': hi\n\n'); }, 20e3);
  const poll = setInterval(() => news.refresh().then(() => emit('news', news.items)).catch(() => {}), 10 * 60e3);
  let told = null; news.onClock = (s) => { if (s !== told) { told = s; emit('clock', s); emit('admin-ping', 1); } };
  // a clock that is wrong, or not checked yet, is looked at more often, so that the warning goes away soon after it is put right
  const clock = setInterval(() => { if (news.clockSkew === null || Math.abs(news.clockSkew) > 2) news.checkClock(); }, 60e3);
  server.on('close', () => { clearInterval(clock); clearInterval(beat); clearInterval(poll); clearTimeout(cheerTimer); store.saveNow({ retry: false }); });
  return { server, store, news, joinUrl, listen: (p = port) => new Promise((ok, no) => { server.once('error', no); server.listen(p, () => { realPort = server.address().port; ok(realPort); }); }), close: () => { for (const s of streams.keys()) s.end(); server.closeAllConnections(); return new Promise((r) => server.close(r)); } };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = createApp();
  if (process.argv.includes('--reset-password')) {
    const pw = crypto.randomBytes(5).toString('hex'); app.store.setPassword('admin', pw); if (!app.store.saveNow({ retry: false })) process.exit(2);
    console.log(`\n  New admin password: ${pw}\n`); process.exit(0);
  }
  try {
    const port = await app.listen();
    console.log(`\n  ✦ New Year's party is running\n\n  TV screen   http://localhost:${port}/\n  Admin       http://localhost:${port}/admin\n  Guests      ${app.joinUrl().url}\n\n  Guest password   ${app.store.auth.guest}`);
    if (app.store.newAdminPassword) console.log(`  Admin password   ${app.store.newAdminPassword}   (shown once: change it on the admin page)`);
    console.log('\n  Forgot the admin password? Run: node server.js --reset-password\n');
    app.news.refresh().catch(() => {}); app.news.checkClock();
    if (process.argv.includes('--open')) openKiosk(`http://localhost:${port}/?go=1`, path.join(app.store.dir, 'browser'));
  } catch (e) { console.error(e.code === 'EADDRINUSE' ? `Port ${process.env.PORT || 2027} is already in use. Is the party already running? Try PORT=2028 node server.js` : e); process.exit(2); }
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await app.close(); process.exit(0); });
}
