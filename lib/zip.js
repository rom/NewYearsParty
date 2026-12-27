// Writes a zip straight to a stream, without compression: pictures and videos are compressed already.
import fs from 'node:fs';
import { once } from 'node:events';

const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
export const crc32 = (b, c = 0) => { c = ~c; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
const BIG = 0xffffffff;
const dos = (t) => { const d = new Date(t); return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()]; };

/** entries: { name, at, data } or { name, at, file }. Files that have gone missing are left out. */
export async function writeZip(out, entries) {
  let pos = 0; const list = [], put = async (b) => { pos += b.length; if (out.destroyed) throw new Error('closed'); if (!out.write(b)) await Promise.race([once(out, 'drain'), once(out, 'close')]); };
  for (const e of entries) {
    let size, crc = 0; if (e.data) { size = e.data.length; crc = crc32(e.data); } else { try { size = 0; for await (const c of fs.createReadStream(e.file)) { crc = crc32(c, crc); size += c.length; } } catch (x) { if (x.code === 'ENOENT') continue; throw x; } }
    const name = Buffer.from(e.name), [time, day] = dos(e.at), h = Buffer.alloc(30), at = pos;
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(time, 10); h.writeUInt16LE(day, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(size, 18); h.writeUInt32LE(size, 22); h.writeUInt16LE(name.length, 26);
    await put(Buffer.concat([h, name])); if (e.data) await put(e.data); else for await (const c of fs.createReadStream(e.file)) await put(c);
    if (pos !== at + 30 + name.length + size) throw new Error('changed while reading'); list.push({ name, size, crc, at, time, day });
  }
  const start = pos;
  for (const e of list) { // places beyond 4 GB need the longer form
    const far = e.at >= BIG, x = Buffer.alloc(far ? 12 : 0); if (far) { x.writeUInt16LE(1, 0); x.writeUInt16LE(8, 2); x.writeBigUInt64LE(BigInt(e.at), 4); }
    const h = Buffer.alloc(46); h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(far ? 45 : 20, 4); h.writeUInt16LE(far ? 45 : 20, 6); h.writeUInt16LE(0x800, 8); h.writeUInt16LE(e.time, 12); h.writeUInt16LE(e.day, 14); h.writeUInt32LE(e.crc, 16); h.writeUInt32LE(e.size, 20); h.writeUInt32LE(e.size, 24); h.writeUInt16LE(e.name.length, 28); h.writeUInt16LE(x.length, 30); h.writeUInt32LE(far ? BIG : e.at, 42);
    await put(Buffer.concat([h, e.name, x]));
  }
  const size = pos - start, far = start >= BIG || list.length >= 0xffff;
  if (far) { const at = pos, z = Buffer.alloc(76); z.writeUInt32LE(0x06064b50, 0); z.writeBigUInt64LE(44n, 4); z.writeUInt16LE(45, 12); z.writeUInt16LE(45, 14); z.writeBigUInt64LE(BigInt(list.length), 24); z.writeBigUInt64LE(BigInt(list.length), 32); z.writeBigUInt64LE(BigInt(size), 40); z.writeBigUInt64LE(BigInt(start), 48); z.writeUInt32LE(0x07064b50, 56); z.writeBigUInt64LE(BigInt(at), 64); z.writeUInt32LE(1, 72); await put(z); }
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Math.min(list.length, 0xffff), 8); e.writeUInt16LE(Math.min(list.length, 0xffff), 10); e.writeUInt32LE(size, 12); e.writeUInt32LE(far ? BIG : start, 16); await put(e);
}
