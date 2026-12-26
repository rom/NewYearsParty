import test from 'node:test'; import assert from 'node:assert/strict';
import { midnight, partyYear, split, clockText, wave, subsolar, eventTime } from '../public/js/time.js';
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
