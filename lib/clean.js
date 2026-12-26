// Takes hidden details (where and when it was made, by which phone) out of uploads.
// Pictures are rewritten without them. In videos they are overwritten with zeros in place, so nothing has to be converted.
import fs from 'node:fs';

class Broken extends Error {}
const latin = (b, i, n) => b.toString('latin1', i, i + n);

/** The one thing worth keeping from EXIF: which way up the picture goes. */
function orientation(seg) {
  if (latin(seg, 0, 6) !== 'Exif\0\0') return 0;
  const t = seg.subarray(6), le = latin(t, 0, 2) === 'II', u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), u32 = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  try { const at = u32(4), n = u16(at); for (let i = 0; i < n; i++) { const o = at + 2 + i * 12; if (u16(o) === 0x112) { const v = u16(o + 8); return v > 1 && v < 9 ? v : 0; } } } catch { /* damaged EXIF: do without */ }
  return 0;
}
const exif = (v) => Buffer.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, v, 0, 0, 0, 0, 0, 0]);

export function cleanJpeg(b) {
  const out = [b.subarray(0, 2)]; let i = 2, seen = false, turned = 0;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new Broken('jpeg');
    while (b[i + 1] === 0xff) i++;
    const m = b[i + 1]; if (m === 0xd9) { out.push(b.subarray(i, i + 2)); return Buffer.concat(out); } // whatever follows (another picture, a short film) is left out
    if (i + 4 > b.length) break;
    const end = i + 2 + b.readUInt16BE(i + 2), seg = b.subarray(i + 4, end); if (end < i + 4 || end > b.length) break;
    if (m === 0xe1 && !turned) { turned = orientation(seg); if (turned) out.push(exif(turned)); }
    const keep = m < 0xe0 || (m > 0xef && m !== 0xfe) || (m === 0xe0 && latin(seg, 0, 5) === 'JFIF\0') || (m === 0xe2 && latin(seg, 0, 11) === 'ICC_PROFILE') || (m === 0xee && latin(seg, 0, 5) === 'Adobe');
    if (keep) out.push(b.subarray(i, end)); i = end;
    if (m === 0xda) { // picture data runs until the next real marker
      seen = true; const from = i; while (i < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && b[i + 1] !== 0xff && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++;
      out.push(b.subarray(from, i));
    }
  }
  if (!seen) throw new Broken('jpeg');
  return Buffer.concat(out); // cut short, but it can still be shown
}

const PNG_DROP = ['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'];
export function cleanPng(b) {
  const out = [b.subarray(0, 8)];
  for (let i = 8; i + 12 <= b.length;) {
    const type = latin(b, i + 4, 4), end = i + 12 + b.readUInt32BE(i); if (end > b.length) break;
    if (!PNG_DROP.includes(type)) out.push(b.subarray(i, end)); i = end; if (type === 'IEND') return Buffer.concat(out);
  }
  throw new Broken('png');
}

export function cleanWebp(b) {
  const out = []; let picture = false;
  for (let i = 12; i + 8 <= b.length;) {
    const type = latin(b, i, 4), size = b.readUInt32LE(i + 4), end = i + 8 + size + (size & 1); if (i + 8 + size > b.length) break;
    if (['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP'].includes(type)) { const c = Buffer.from(b.subarray(i, end)); if (type === 'VP8X') c[8] &= ~0x0c; else if (type !== 'ICCP') picture = true; out.push(c); }
    i = end;
  }
  if (!picture) throw new Broken('webp');
  const body = Buffer.concat(out), head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'); head.writeUInt32LE(body.length + 4, 4); return Buffer.concat([head, body]);
}

export function cleanGif(b) {
  const table = (f) => (f & 0x80 ? 3 * 2 ** ((f & 7) + 1) : 0); let i = 13 + table(b[10]), picture = false; const out = [b.subarray(0, i)];
  const blocks = (at) => { while (b[at]) at += b[at] + 1; if (at >= b.length) throw new Broken('gif'); return at + 1; };
  while (i < b.length) {
    if (b[i] === 0x3b) break;
    let end, keep = true;
    if (b[i] === 0x2c) { end = blocks(i + 11 + table(b[i + 9])); picture = true; } else if (b[i] === 0x21) { end = blocks(i + 2); keep = b[i + 1] === 0xf9 || (b[i + 1] === 0xff && ['NETSCAPE2.0', 'ANIMEXTS1.0'].includes(latin(b, i + 3, 11))); } else throw new Broken('gif');
    if (keep) out.push(b.subarray(i, end)); i = end;
  }
  if (!picture) throw new Broken('gif');
  return Buffer.concat([...out, Buffer.from([0x3b])]);
}

// ---------- videos: edited in place ----------
const zeros = Buffer.alloc(1 << 16);
const file = (fd) => ({
  size: fs.fstatSync(fd).size,
  read(at, n) { const b = Buffer.alloc(n); if (fs.readSync(fd, b, 0, n, at) !== n) throw new Broken('short'); return b; },
  write(at, b) { fs.writeSync(fd, b, 0, b.length, at); },
  blank(at, n) { for (; n > 0; at += zeros.length, n -= zeros.length) fs.writeSync(fd, zeros, 0, Math.min(n, zeros.length), at); },
});

const TOP = ['ftyp', 'styp', 'moov', 'moof', 'mdat', 'sidx', 'mfra', 'wide'], MOOV = ['mvhd', 'trak', 'mvex', 'iods', 'cmov'], TRAK = ['tkhd', 'mdia', 'edts', 'tapt', 'clip', 'matt'];
function* boxes(f, from, to) {
  for (let at = from; at + 8 <= to;) {
    const h = f.read(at, 8), type = latin(h, 4, 4); let size = h.readUInt32BE(0), head = 8;
    if (size === 1) { size = Number(f.read(at + 8, 8).readBigUInt64BE(0)); head = 16; } else if (size === 0) size = to - at;
    if (size < head || at + size > to) { if (type === 'mdat' && from === 0) yield { at, type, head, end: to }; else yield { at, type: 'junk', head: 0, end: to }; return; }
    yield { at, type, head, end: at + size }; at += size;
  }
}
const wipe = (f, x) => { if (x.head) { f.write(x.at + 4, Buffer.from('free')); f.blank(x.at + x.head, x.end - x.at - x.head); } else f.blank(x.at, x.end - x.at); };
const inside = (f, x, ...path) => { for (const p of path) { x = x && [...boxes(f, x.at + x.head, x.end)].find((y) => y.type === p); } return x; };

/** Phones can log the position second by second in a track of its own. Blank its samples as well as its index. */
function blankSamples(f, trak) {
  const stbl = inside(f, trak, 'mdia', 'minf', 'stbl'); if (!stbl) return;
  const get = (n) => { const x = inside(f, stbl, n); return x && f.read(x.at + x.head, x.end - x.at - x.head); };
  const co = get('stco'), co64 = get('co64'), sc = get('stsc'), sz = get('stsz'); if (!(co || co64) || !sc || !sz) return;
  const chunks = (co || co64).readUInt32BE(4), at = (i) => (co ? co.readUInt32BE(8 + i * 4) : Number(co64.readBigUInt64BE(8 + i * 8))), runs = sc.readUInt32BE(4), fixed = sz.readUInt32BE(4), count = sz.readUInt32BE(8);
  for (let c = 0, r = 0, s = 0; c < chunks && s < count; c++) {
    while (r + 1 < runs && sc.readUInt32BE(8 + (r + 1) * 12) <= c + 1) r++;
    let n = 0; for (let k = sc.readUInt32BE(8 + r * 12 + 4); k > 0 && s < count; k--, s++) n += fixed || sz.readUInt32BE(12 + s * 4);
    const from = at(c); if (from < f.size) f.blank(from, Math.min(n, f.size - from));
  }
}
function cleanMp4(f) {
  const top = [...boxes(f, 0, f.size)], moov = top.find((x) => x.type === 'moov'); if (!moov) throw new Broken('mp4');
  for (const x of boxes(f, moov.at + moov.head, moov.end)) {
    if (!MOOV.includes(x.type)) { wipe(f, x); continue; } if (x.type !== 'trak') continue;
    const hd = inside(f, x, 'mdia', 'hdlr'), what = hd && latin(f.read(hd.at + hd.head, 12), 8, 4);
    if (!['vide', 'soun'].includes(what)) { blankSamples(f, x); wipe(f, x); continue; }
    for (const y of boxes(f, x.at + x.head, x.end)) if (!TRAK.includes(y.type)) wipe(f, y);
  }
  for (const x of top) if (!TOP.includes(x.type)) wipe(f, x);
}

function cleanWebm(f) {
  const vint = (at, keep) => { const a = f.read(at, 1)[0]; let n = 1; while (n < 9 && !(a & (0x100 >> n))) n++; if (n > 8) throw new Broken('webm'); const b = f.read(at, n); if (!keep) b[0] &= 0xff >> n; let v = 0, open = !keep && b[0] === (0xff >> n); for (let i = 0; i < n; i++) { v = v * 256 + b[i]; if (i && b[i] !== 255) open = false; } return { n, v, open }; };
  const next = (at) => { const id = vint(at, true), size = vint(at + id.n); return { id: id.v, head: id.n + size.n, end: size.open ? f.size : Math.min(f.size, at + id.n + size.n + size.v), open: size.open }; };
  const start = next(0), seg = next(start.end); if (seg.id !== 0x18538067) throw new Broken('webm');
  for (let at = start.end + seg.head; at + 2 < seg.end;) {
    const x = next(at); if (x.open) return; // a live recording: one endless cluster, with nothing after it that we could reach
    if (x.id === 0x1254c367 || x.id === 0x1941a469) { const n = x.end - at; if (n < 9) return; const h = Buffer.alloc(9); h.writeBigUInt64BE((1n << 56n) | BigInt(n - 9), 1); h[0] = 0xec; f.write(at, h); f.blank(at + 9, n - 9); } // tags and attachments become padding
    at = x.end;
  }
}

/** Throws if the file is damaged: better to refuse it than to show something that could not be cleaned. */
export function cleanFile(name) {
  const ext = name.slice(name.lastIndexOf('.')), picture = { '.jpg': cleanJpeg, '.png': cleanPng, '.webp': cleanWebp, '.gif': cleanGif }[ext];
  if (picture) { const was = fs.readFileSync(name), b = picture(was); if (b.length !== was.length || !b.equals(was)) { fs.writeFileSync(`${name}.part`, b); fs.renameSync(`${name}.part`, name); } return; }
  const film = { '.mp4': cleanMp4, '.m4a': cleanMp4, '.webm': cleanWebm }[ext]; if (!film) return;
  const fd = fs.openSync(name, 'r+'); try { film(file(fd)); } finally { fs.closeSync(fd); }
}
