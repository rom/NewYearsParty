import test from 'node:test'; import assert from 'node:assert/strict';
import { midnight, partyYear, split, clockText, wave, subsolar, eventTime, heads } from '../public/js/time.js';
import { PLACES } from '../public/js/places.js';
const utc = (s) => Date.parse(s);
test('midnight in different zones', () => {
  assert.equal(midnight('Europe/Stockholm', 2027), utc('2026-12-31T23:00Z')); assert.equal(midnight('Pacific/Kiritimati', 2027), utc('2026-12-31T10:00Z'));
  assert.equal(midnight('Asia/Kathmandu', 2027), utc('2026-12-31T18:15Z')); assert.equal(midnight('Pacific/Chatham', 2027), utc('2026-12-31T10:15Z')); assert.equal(midnight('Pacific/Pago_Pago', 2027), utc('2027-01-01T11:00Z')); assert.equal(midnight('Australia/Sydney', 2027), utc('2026-12-31T13:00Z'));
});
test('party year holds until noon on 2 January', () => { const z = 'Europe/Stockholm'; assert.equal(partyYear(utc('2026-12-26T12:00Z'), z), 2027); assert.equal(partyYear(utc('2026-12-31T23:00Z'), z), 2027); assert.equal(partyYear(utc('2027-01-02T10:59Z'), z), 2027); assert.equal(partyYear(utc('2027-01-02T11:00Z'), z), 2028); });
test('countdown shows ten when ten seconds remain', () => { assert.equal(split(10000).s, 10); assert.equal(split(9999).s, 10); assert.equal(split(9000).s, 9); assert.equal(split(1).s, 1); assert.equal(split(0).s, 0); assert.equal(clockText(3661000), '01:01:01'); assert.equal(clockText(60000), '01:00'); });
test('the wave runs for 25 hours over inhabited places', () => { const w = wave(PLACES, 2027); assert.equal(w[0].places[0].id, 'kiritimati'); assert.equal(w.at(-1).places[0].id, 'pagopago'); assert.equal((w.at(-1).at - w[0].at) / 36e5, 25); assert.ok(w.find((x) => x.places.some((p) => p.id === 'tokyo')).places.some((p) => p.id === 'seoul')); });
test('sun position', () => { const [la, lo] = subsolar(utc('2026-12-31T12:00Z')); assert.ok(Math.abs(la + 23.1) < 0.3, la); assert.ok(Math.abs(lo) < 1.5, lo); });
test('schedule after midnight lands on New Year’s Day', () => { assert.equal(eventTime({ day: 'day', time: '10:00' }, 'Europe/Stockholm', 2027), utc('2027-01-01T09:00Z')); assert.equal(eventTime({ day: 'eve', time: '19:00' }, 'Europe/Stockholm', 2027), utc('2026-12-31T18:00Z')); });
test('announcements come ahead, off the sharp hour, and never together', () => {
  for (const tz of ['Europe/Stockholm', 'Asia/Kolkata', 'Asia/Kathmandu', 'America/New_York', 'Pacific/Kiritimati']) for (const lead of [3, 5, 10, 15, 20, 30, 60]) {
    const w = wave(PLACES, 2027), target = midnight(tz, 2027), ev = []; for (const day of ['eve', 'day']) for (let h = 0; h < 24; h++) for (const m of ['00', '05', '10', '30', '45', '50']) ev.push({ id: `${day}${h}${m}`, at: eventTime({ day, time: `${String(h).padStart(2, '0')}:${m}` }, tz, 2027) });
    const l = heads(ev, lead, w, target); assert.equal(l.length, ev.length); let prev = -Infinity;
    for (const x of l) { assert.ok(x.event.at - x.at >= lead * 6e4); assert.ok(x.at - prev >= 6e4, 'one minute apart'); prev = x.at; assert.ok(![0, 30].includes(new Date(x.at).getUTCMinutes())); assert.ok(w.every((p) => Math.abs(p.at - x.at) >= 12e4), 'clear of every midnight'); assert.ok(x.at <= target - 18e4 || x.at >= target + 36e4, 'clear of the countdown'); }
  }
  const z = 'Europe/Stockholm', at = (time, lead) => heads([{ at: eventTime({ day: 'eve', time }, z, 2027) }], lead, wave(PLACES, 2027), midnight(z, 2027))[0].at;
  assert.equal(at('19:00', 10), utc('2026-12-31T17:50Z')); assert.equal(at('19:00', 30), utc('2026-12-31T17:28Z')); assert.equal(at('19:10', 10), utc('2026-12-31T17:58Z')); assert.equal(at('23:50', 10), utc('2026-12-31T22:40Z'));
});
