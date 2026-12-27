import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { PassThrough } from 'node:stream';
import { createApp, wifiCode } from '../server.js'; import { Store } from '../lib/store.js'; import { writeZip, crc32 } from '../lib/zip.js'; import { keepRunning } from '../start.js'; import { stringToBytes } from '../public/js/qrcode.js';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nyp-p-')), dir = tmp(), app = createApp({ dataDir: dir }); app.store.config.news = false; const base = `http://127.0.0.1:${await app.listen(0)}`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
test.after(async () => { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const fixture = (n) => fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const user = async (role) => { const pw = role === 'admin' ? app.store.newAdminPassword : app.store.auth.guest, l = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role, password: pw }) }), cookie = l.headers.getSetCookie()[0].split(';')[0];
  return async (method, u, b) => { const raw = Buffer.isBuffer(b), r = await fetch(base + u, { method, headers: { cookie, ...(b && !raw ? { 'content-type': 'application/json' } : {}) }, body: raw ? b : b && JSON.stringify(b) }), t = await r.text(); let j = t; try { j = JSON.parse(t); } catch { /* text */ } return { s: r.status, j }; }; };
const boot = async () => (await (await fetch(`${base}/api/bootstrap`)).json()), A = await user('admin'), config = (c) => A('POST', '/api/admin/config', c);
const screen = async (id, status = {}) => { const c = new AbortController(); const r = await fetch(`${base}/api/events?screen=${id}`, { signal: c.signal }); r.body.getReader().read(); await fetch(`${base}/api/screen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, ...status }) }); return async () => { c.abort(); await sleep(60); }; };

test('a full disk does not stop the party, and saving starts again by itself', async () => {
  const d = tmp(), s = new Store(d), write = s.write; const quiet = [console.error, console.log]; console.error = console.log = () => {};
  try { s.write = () => { throw Object.assign(new Error('no space left'), { code: 'ENOSPC' }); }; s.config.leadMin = 33; s.save(); await sleep(400); assert.equal(s.saveError, 'ENOSPC'); s.write = write; await sleep(1300); assert.equal(s.saveError, null); assert.equal(new Store(d).config.leadMin, 33); } finally { [console.error, console.log] = quiet; fs.rmSync(d, { recursive: true }); }
});
test('the server is started again after a crash, but not after a normal stop', async () => {
  const d = tmp(), f = path.join(d, 's.mjs'), log = path.join(d, 'log'); fs.writeFileSync(f, `import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(log)}, process.argv.slice(2).join() + '\\n'); const n = fs.readFileSync(${JSON.stringify(log)}, 'utf8').split('\\n').length - 1; if (n < 3) process.kill(process.pid, 'SIGKILL'); process.exit(+(process.env.LAST || 0));`);
  assert.equal(await keepRunning([f, '--open'], { wait: 5, log() {} }).done, 0); assert.deepEqual(fs.readFileSync(log, 'utf8').split('\n'), ['--open', '', '', '']); fs.rmSync(d, { recursive: true });
});
test('firework names wait for approval, and a hidden one cannot be sent again', async () => {
  const g = await user('guest'), send = async (name, shape = 'ring') => (await g('POST', '/api/guest/firework', { name, shape })).j, seen = async () => (await boot()).items.filter((i) => i.kind === 'firework').map((i) => i.name);
  await config({ moderation: true }); let f = await send('Rude'); assert.equal(f.ok, false); assert.deepEqual(await seen(), []);
  await A('POST', '/api/admin/item', { id: f.id, action: 'show' }); assert.deepEqual(await seen(), ['Rude']); assert.equal((await send('Rude', 'heart')).ok, true, 'an approved name may change its colours'); assert.equal((await send('Ruder')).ok, false); assert.deepEqual(await seen(), []);
  assert.equal((await send('')).ok, true, 'without a name there is nothing to approve'); await config({ moderation: false });
  f = await send('Rude'); assert.equal(f.ok, true); await A('POST', '/api/admin/item', { id: f.id, action: 'hide' }); assert.equal((await send('Rude')).ok, false); await g('POST', '/api/guest/remove', { id: (await g('GET', '/api/guest/me')).j.items[0].id }); f = await send('Rude'); assert.equal(f.ok, false); assert.deepEqual(await seen(), []);
  assert.equal(new Store(dir).held !== undefined, true); await A('POST', '/api/admin/item', { id: f.id, action: 'show' }); assert.equal((await send('Nice')).ok, true); assert.equal(app.store.held[Object.keys(app.store.held)[0]], undefined);
});
test('each setting for all screens remembers when it was changed', async () => { await config({ displayDefaults: { calm: true } }); const a = (await boot()).config.displayAt; await config({ displayDefaults: { videoVol: 10 } }); const b = (await boot()).config; assert.equal(b.displayAt.calm, a.calm); assert.ok(b.displayAt.videoVol > a.calm); assert.equal(b.displayDefaults.calm, true); });
test('votes stay with their answer when a question is edited, and saving twice loses none', async () => {
  const g = await user('guest'), q = { id: 'new1', q: { en: 'Q', sv: 'F' }, options: ['a', 'b', 'c'].map((x) => ({ id: x, en: x, sv: x })) }, votes = async () => (await boot()).votes.new1; await config({ polls: [q] });
  await g('POST', '/api/guest/vote', { poll: 'new1', option: 'c' }); await config({ polls: [q] }); assert.deepEqual(await votes(), [0, 0, 1]);
  q.options.shift(); await config({ polls: [q] }); assert.deepEqual(await votes(), [0, 1]); assert.equal((await g('GET', '/api/guest/me')).j.votes.new1, 'c'); q.options.pop(); q.options.push({ id: 'd', en: 'd', sv: 'd' }); await config({ polls: [q] }); assert.deepEqual(await votes(), [0, 0]); assert.equal((await g('POST', '/api/guest/vote', { poll: 'new1', option: 'c' })).s, 404);
});
test('votes from an earlier version are kept', () => { const d = tmp(); fs.writeFileSync(path.join(d, 'party.json'), JSON.stringify({ config: { polls: [{ id: 'x', q: { en: 'Q' }, options: [{ en: 'a' }, { en: 'b' }] }] }, votes: { x: { eva: 1, bo: 7 } } })); const s = new Store(d); assert.deepEqual(s.votes.x, { eva: s.config.polls[0].options[1].id }); fs.rmSync(d, { recursive: true }); });
test('iPhone video is accepted only when every connected TV can show it', async () => {
  const g = await user('guest'), up = async (n) => g('PUT', '/api/guest/upload', fixture(n)), files = () => fs.readdirSync(path.join(dir, 'uploads')).length, n = files();
  let r = await up('hevc.mp4'); assert.deepEqual([r.s, r.j.error], [415, 'video-format']); assert.equal(files(), n); const one = await screen('tv1', { hevc: true }); assert.equal((await g('GET', '/api/guest/me')).j.hevc, true); r = await up('hevc.mp4'); assert.equal(r.s, 200); await g('POST', '/api/guest/remove', { id: r.j.id });
  const two = await screen('tv2', { hevc: false }); assert.equal((await up('hevc.mp4')).s, 415); r = await up('located.mov'); assert.equal(r.s, 200); await g('POST', '/api/guest/remove', { id: r.j.id }); await one(); await two();
});
test('the admin page can tell TVs from phones', async () => {
  const phone = new AbortController(); (await fetch(`${base}/api/events?as=phone`, { signal: phone.signal })).body.getReader().read(); const st = async () => (await A('GET', '/api/admin/state')).j, by = (s, id) => s.screens.find((x) => x.id === id);
  let s = await st(); assert.equal(s.phones, 1); assert.equal(s.screens.filter((x) => x.on).length, 0); assert.equal((await A('POST', '/api/admin/command', { name: 'next' })).j.screens, 0);
  const off = await screen('tv9', { cat: 'l_map', mode: 'live', started: true, w: 1920, h: 1080 }); s = by(await st(), 'tv9'); assert.deepEqual([s.on, s.cat, s.w, s.sound], [true, 'l_map', 1920, false]); assert.equal((await A('POST', '/api/admin/command', { name: 'group' })).j.screens, 1); await off(); s = by(await st(), 'tv9'); assert.equal(s.on, false); assert.ok(s.gone); phone.abort();
});
test('the wifi code, and never on an address on the internet', async () => {
  assert.equal(wifiCode({ ssid: 'A;b', password: 'x"\\:y' }), 'WIFI:T:WPA;S:A\\;b;P:x\\"\\\\\\:y;;'); assert.equal(wifiCode({ ssid: 'Öppet', password: '' }), 'WIFI:T:nopass;S:Öppet;;'); assert.deepEqual(stringToBytes('Ö'), [0xc3, 0x96]);
  assert.equal((await boot()).config.wifi, null); await config({ wifi: { ssid: 'Hemma', password: 'två  mellanslag' } }); assert.match((await boot()).config.wifi.qr, /P:två {2}mellanslag;/); await config({ publicUrl: 'https://party.example.com' }); assert.ok(!JSON.stringify(await boot()).includes('mellanslag')); await config({ publicUrl: 'http://192.168.1.20:2027' }); assert.ok((await boot()).config.wifi); await config({ publicUrl: '', wifi: { ssid: '' } });
});
test('everything can be downloaded as one zip', async () => {
  const g = await user('guest'); assert.equal((await g('GET', '/api/admin/download')).s, 401); await g('PUT', `/api/guest/upload?name=${encodeURIComponent('Åsa/..')}&caption=${encodeURIComponent('Skål: 2027?')}`, fixture('located.jpg')); await g('POST', '/api/guest/message', { text: 'Gott nytt år!', name: 'Bo' });
  const l = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'admin', password: app.store.newAdminPassword }) }), r = await fetch(`${base}/api/admin/download`, { headers: { cookie: l.headers.getSetCookie()[0].split(';')[0] } }), z = Buffer.from(await r.arrayBuffer()); assert.equal(r.headers.get('content-type'), 'application/zip');
  const end = z.length - 22; assert.equal(z.readUInt32LE(end), 0x06054b50); const n = z.readUInt16LE(end + 10), names = []; let at = z.readUInt32LE(end + 16);
  for (let i = 0; i < n; i++) { const len = z.readUInt16LE(at + 28), name = z.toString('utf8', at + 46, at + 46 + len), size = z.readUInt32LE(at + 24), from = z.readUInt32LE(at + 42), data = z.subarray(from + 30 + len, from + 30 + len + size); assert.equal(crc32(data), z.readUInt32LE(at + 16)); names.push(name); if (name.endsWith('.txt')) assert.match(data.toString(), /Bo\r\nGreeting: Gott nytt år!/); at += 46 + len; }
  assert.equal(n, 2); assert.match(names[0], /^001 \d\d\.\d\d Åsa \.\. - Skål 2027\.jpg$/);
});
test('a missing file does not spoil the zip', async () => { const p = new PassThrough(), parts = []; p.on('data', (b) => parts.push(b)); await writeZip(p, [{ name: 'gone', at: 0, file: '/nowhere/x' }, { name: 'a.txt', at: Date.now(), data: Buffer.from('hi') }]); assert.equal(Buffer.concat(parts).at(-12), 1); });
