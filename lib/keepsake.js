// Everything the guests sent, as a list of files for one zip.
import path from 'node:path';

const KIND = { greeting: 'Greeting', prediction: 'Prediction', resolution: 'New Year’s resolution', memory: 'Best moment' };
const safe = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');

export function keepsake(store) {
  const { config, items, uploads } = store, tz = config.timezone === 'auto' ? undefined : config.timezone;
  const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }), when = (t) => clock.format(t);
  const all = [...items].sort((a, b) => a.at - b.at), out = [], line = (i) => `${when(i.at)}  ${i.name || 'A guest'}${i.ok ? '' : '  (not shown)'}`; let n = 0;
  for (const i of all) if (i.url) { // the number keeps names apart and in order
    const what = safe(`${String(++n).padStart(3, '0')} ${when(i.at).slice(11).replace(':', '.')} ${[i.name, i.text].filter(Boolean).join(' - ')}`).slice(0, 90).trim();
    out.push({ name: `${i.ok ? '' : 'Not shown/'}${what}${path.extname(i.url)}`, at: i.at, file: path.join(uploads, path.basename(i.url)) });
  }
  const words = all.filter((i) => KIND[i.kind]), rockets = all.filter((i) => i.kind === 'firework');
  const polls = config.polls.map((p) => { const v = Object.values(store.votes[p.id] || {}); return `${p.q.en}\r\n${p.options.map((o) => `  ${v.filter((x) => x === o.id).length}  ${o.en}`).join('\r\n')}`; });
  const text = [`${config.title.en || 'New Year’s party'}`, ...words.map((i) => `${line(i)}\r\n${KIND[i.kind]}: ${i.text}`), ...(rockets.length ? [`Fireworks from: ${rockets.map((i) => i.name || 'A guest').join(', ')}`] : []), ...polls].join('\r\n\r\n');
  out.push({ name: 'Greetings and votes.txt', at: Date.now(), data: Buffer.from(`\ufeff${text}\r\n`) });
  return out;
}
