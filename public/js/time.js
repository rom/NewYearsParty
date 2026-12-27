// Pure time functions, shared by the TV, the phones and the tests.
const fmts = new Map();
const fmt = (tz) => { let f = fmts.get(tz); if (!f) fmts.set(tz, f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })); return f; };

export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export function parts(ts, tz) {
  const o = {}; for (const p of fmt(tz).formatToParts(ts)) if (p.type !== 'literal') o[p.type] = +p.value;
  return o;
}
export function offsetMs(ts, tz) {
  const p = parts(ts, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000;
}
export function zonedToUtc(tz, y, m, d, hh = 0, mm = 0) {
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let ts = wall - offsetMs(wall, tz);
  return wall - offsetMs(ts, tz);
}
/** The year being welcomed. Stays on the new year until noon on 2 January, so the show keeps celebrating. */
export function partyYear(now, tz) {
  const p = parts(now, tz);
  return p.month === 1 && (p.day === 1 || (p.day === 2 && p.hour < 12)) ? p.year : p.year + 1;
}
export const midnight = (tz, year) => zonedToUtc(tz, year, 1, 1);
export function eventTime(item, tz, year) {
  const [h, m] = item.time.split(':').map(Number);
  return item.day === 'day' ? zonedToUtc(tz, year, 1, 1, h, m) : zonedToUtc(tz, year - 1, 12, 31, h, m);
}
const MIN = 60e3;
/** When to gather for the group photo. Morning times are on New Year's Day. It keeps clear of the countdown and the show at midnight. */
export function groupTime(time, tz, year) {
  const at = eventTime({ time, day: +time.slice(0, 2) < 12 ? 'day' : 'eve' }, tz, year), target = midnight(tz, year);
  return at > target - 3 * MIN && at < target + 6 * MIN ? target + 6 * MIN : at;
}
/** When to announce each event: `lead` minutes ahead, moved a little earlier when that moment is taken. Every full and
    half hour is kept free, and so is each place's midnight, our own countdown and show, and the other announcements. */
export function heads(events, lead, wave, target, busy = []) {
  const out = [], near = (a, b, m) => Math.abs(a - b) < m * MIN;
  const taken = (at) => near(at, Math.round(at / (30 * MIN)) * 30 * MIN, 2) || wave.some((w) => near(at, w.at, 2)) || (at > target - 3 * MIN && at < target + 6 * MIN) || busy.some((b) => near(at, b, 2)) || out.some((o) => near(at, o.at, 1));
  for (const event of [...events].sort((a, b) => b.at - a.at)) { let at = event.at - lead * MIN; while (taken(at)) at -= MIN; out.push({ at, event }); }
  return out.reverse();
}
/** Splits a remaining time so the seconds tick over exactly when they should. */
export function split(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return { total: s, d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 };
}
export const pad = (n) => String(n).padStart(2, '0');
export function clockText(ms) { const t = split(ms); return `${t.d ? `${t.d}d ` : ''}${t.d || t.h ? `${pad(t.h)}:` : ''}${pad(t.m)}:${pad(t.s)}`; }
/** Groups places by the instant their new year starts, in order. */
export function wave(places, year) {
  const m = new Map();
  for (const p of places) { const at = midnight(p.tz, year); m.has(at) ? m.get(at).push(p) : m.set(at, [p]); }
  return [...m].sort((a, b) => a[0] - b[0]).map(([at, list]) => ({ at, places: list }));
}
/** Where the sun is overhead: [latitude, longitude] in degrees. */
export function subsolar(ts) {
  const n = ts / 864e5 + 2440587.5 - 2451545, r = Math.PI / 180;
  const L = (280.46 + 0.9856474 * n) % 360, g = (357.528 + 0.9856003 * n) * r;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r, e = 23.439 * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(lam), Math.cos(lam)) / r, dec = Math.asin(Math.sin(e) * Math.sin(lam)) / r;
  const gmst = (280.46062 + 360.98564737 * n) % 360;
  return [dec, ((ra - gmst) % 360 + 540) % 360 - 180];
}
