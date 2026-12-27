// Small JSON-file store. Everything the party creates lives in ./data (git-ignored).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DEFAULT_CONFIG = {
  title: { en: 'New Year’s Eve', sv: 'Nyårsafton' },
  timezone: 'auto',          // 'auto' = the timezone of each screen
  publicUrl: '',             // override for the QR code, e.g. a tunnel address
  qrSignsIn: false,          // true: the QR code carries the guest password
  moderation: false,         // true: guest content waits for approval
  news: true,
  newsFeeds: [
    'https://news.google.com/rss/search?q=%22new%20year%22%20%28Sydney%20OR%20Auckland%20OR%20Tokyo%20OR%20Dubai%20OR%20%22Times%20Square%22%20OR%20Copacabana%20OR%20Hogmanay%20OR%20%22Hong%20Kong%22%20OR%20Bangkok%20OR%20Paris%20OR%20Taipei%29%20%28countdown%20OR%20crowds%20OR%20fireworks%29%20when%3A3d&hl=en-GB&gl=GB&ceid=GB:en|en',
    'https://feeds.bbci.co.uk/news/world/rss.xml|en',
    'https://news.google.com/rss/search?q=ny%C3%A5rsfirande%20OR%20ny%C3%A5rsfyrverkeri%20OR%20tolvslaget%20when%3A3d&hl=sv&gl=SE&ceid=SE:sv|sv',
    'https://www.svt.se/nyheter/rss.xml|sv',
  ],
  groupAt: '00:30',          // group photo: when most people are back inside
  leadMin: 10,               // announcements come this many minutes ahead
  schedule: [
    { id: 's1', day: 'eve', time: '18:00', type: 'drinks', title: '', note: '', announce: true },
    { id: 's2', day: 'eve', time: '19:00', type: 'dinner', title: '', note: '', announce: true },
    { id: 's3', day: 'eve', time: '21:00', type: 'speeches', title: '', note: '', announce: true },
    { id: 's4', day: 'eve', time: '23:50', type: 'toast', title: '', note: '', announce: true },
    { id: 's5', day: 'day', time: '00:00', type: 'fireworks', title: '', note: '', announce: false },
    { id: 's6', day: 'day', time: '10:00', type: 'breakfast', title: '', note: '', announce: true },
  ],
  polls: [
    { id: 'p1', q: { en: 'What makes a perfect New Year’s Eve?', sv: 'Vad gör en perfekt nyårsafton?' },
      options: [{ en: 'The food', sv: 'Maten' }, { en: 'The people', sv: 'Människorna' }, { en: 'The fireworks', sv: 'Fyrverkerierna' }, { en: 'Dancing till dawn', sv: 'Dans till gryningen' }] },
    { id: 'p2', q: { en: 'Do you make New Year’s resolutions?', sv: 'Ger du nyårslöften?' },
      options: [{ en: 'Yes, and I keep them', sv: 'Ja, och jag håller dem' }, { en: 'Yes, until mid-January', sv: 'Ja, till mitten av januari' }, { en: 'Never', sv: 'Aldrig' }] },
    { id: 'p3', q: { en: 'Where would you celebrate next year?', sv: 'Var vill du fira nästa år?' },
      options: [{ en: 'Sydney Harbour', sv: 'Sydneys hamn' }, { en: 'Copacabana', sv: 'Copacabana' }, { en: 'A snowy cabin', sv: 'En snöig stuga' }, { en: 'Right here', sv: 'Precis här' }] },
  ],
  displayDefaults: {},       // settings pushed from the admin page to every screen
  wifi: { ssid: '', password: '' }, // shown as a QR code of its own
  wifiScreens: [],           // TVs, other than on this computer, that may show it
  displayAt: {},             // when each of them was last changed, so that a screen can catch up
  voice: {},                 // custom recordings: { countdown: '/uploads/..', declare: '/uploads/..' }
};

// Standard searches from earlier versions: a saved party that still uses them gets the new ones.
const OLD_FEEDS = {
  'https://news.google.com/rss/search?q=%22new+year%27s+eve%22+celebrations+OR+fireworks+when:3d&hl=en-GB&gl=GB&ceid=GB:en|en': DEFAULT_CONFIG.newsFeeds[0],
  'https://news.google.com/rss/search?q=ny%C3%A5rsfirande+OR+ny%C3%A5rsafton+when:3d&hl=sv&gl=SE&ceid=SE:sv|sv': DEFAULT_CONFIG.newsFeeds[2],
};

const scrypt = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.uploads = path.join(dir, 'uploads');
    fs.mkdirSync(this.uploads, { recursive: true });
    this.file = path.join(dir, 'party.json');
    let d = {};
    if (fs.existsSync(this.file)) {
      try { d = JSON.parse(fs.readFileSync(this.file, 'utf8')); }
      catch { // never overwrite a damaged file: keep it, and start from the last good copy
        fs.copyFileSync(this.file, `${this.file}.damaged-${Date.now()}`);
        try { d = JSON.parse(fs.readFileSync(this.file + '.bak', 'utf8')); } catch { d = {}; }
      }
    }
    this.config = { ...structuredClone(DEFAULT_CONFIG), ...d.config };
    this.config.newsFeeds = this.config.newsFeeds.map((f) => OLD_FEEDS[f] || f);
    this.items = d.items || [];
    for (const i of this.items) i.hidden ??= !i.ok; // from an earlier version: nobody knows if these were waiting or hidden on purpose
    this.votes = d.votes || {};
    optionIds(this.config.polls, this.votes);
    this.held = d.held || {}; // guests whose firework the host has hidden: the next one has to be approved
    this.auth = d.auth || {};
    this.auth.secret ||= crypto.randomBytes(32).toString('hex');
    this.auth.epoch ||= { admin: 1, guest: 1 };
    this.firstRun = !this.auth.admin;
    if (process.env.ADMIN_PASSWORD) this.setPassword('admin', process.env.ADMIN_PASSWORD, false);
    if (process.env.GUEST_PASSWORD) this.setPassword('guest', process.env.GUEST_PASSWORD, false);
    if (!this.auth.admin) { this.newAdminPassword = crypto.randomBytes(5).toString('hex'); this.setPassword('admin', this.newAdminPassword); }
    if (!this.auth.guest) this.setPassword('guest', `party-${crypto.randomInt(1000, 10000)}`);
    this.saveNow();
  }
  setPassword(role, pw, signOut = true) {
    if (role === 'admin') { const salt = crypto.randomBytes(16).toString('hex'); this.auth.admin = { salt, hash: scrypt(pw, salt) }; }
    else this.auth.guest = String(pw); // kept readable: the host has to be able to tell guests
    if (signOut) this.auth.epoch[role]++;
  }
  checkPassword(role, pw) {
    const eq = (a, b) => { const h = (s) => crypto.createHash('sha256').update(s).digest(); return crypto.timingSafeEqual(h(a), h(b)); };
    if (role === 'admin') return eq(scrypt(pw, this.auth.admin.salt), this.auth.admin.hash);
    return eq(String(pw).trim().toLowerCase(), this.auth.guest.trim().toLowerCase());
  }
  sign(role, id) {
    const body = `${role}.${this.auth.epoch[role]}.${id}`;
    return `${body}.${crypto.createHmac('sha256', this.auth.secret).update(body).digest('base64url')}`;
  }
  verify(token, role) {
    const p = String(token || '').split('.');
    if (p.length !== 4 || p[0] !== role || +p[1] !== this.auth.epoch[role]) return null;
    const want = Buffer.from(this.sign(role, p[2])), got = Buffer.from(token);
    return want.length === got.length && crypto.timingSafeEqual(want, got) ? p[2] : null;
  }
  save() { this.timer ||= setTimeout(() => { this.timer = null; this.saveNow(); }, 300); }
  /** A full disk or a locked file must not stop the party: keep going in memory, and try again until it works. */
  saveNow({ retry = true } = {}) {
    clearTimeout(this.timer); this.timer = null;
    try { this.write(); if (this.saveError) console.log('  Saving works again.'); this.saveError = null; this.failed = 0; return true; } catch (e) {
      if (!this.saveError) console.error(`  Could not save (${e.message}). The party goes on, and saving is tried again.`);
      this.saveError = e.code || e.message; this.failed = (this.failed || 0) + 1;
      if (retry) this.timer = setTimeout(() => { this.timer = null; this.saveNow(); }, Math.min(30e3, 500 * 2 ** this.failed)); return false;
    }
  }
  write() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ config: this.config, items: this.items, votes: this.votes, held: this.held, auth: this.auth }, null, 1), { mode: 0o600 });
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
    fs.renameSync(tmp, this.file);
  }
}

/** Votes belong to an option's id, not to its place in the list, so that options can be moved or deleted. */
export function optionIds(polls, votes = {}) {
  for (const p of polls) {
    p.options.forEach((o, i) => { o.id ||= `o${i + 1}`; });
    for (const [g, v] of Object.entries(votes[p.id] || {})) if (Number.isInteger(v)) { if (p.options[v]) votes[p.id][g] = p.options[v].id; else delete votes[p.id][g]; }
  }
}
