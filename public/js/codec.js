// Finds the picture format inside an MP4 or MOV, on the phone before sending and on the server after.
// read(at, n) gives the bytes from there, and may be asynchronous.
const HEVC = /^(hvc1|hev1|dvh1|dvhe)$/, FINE = /^(avc1|avc3|vp08|vp09|av01)$/;
const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0, four = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

async function* boxes(read, from, to) {
  for (let at = from, k = 0; at + 8 <= to && k < 5000; k++) {
    const h = await read(at, 8); let size = u32(h, 0), head = 8;
    if (size === 1) { const x = await read(at + 8, 8); size = u32(x, 0) * 2 ** 32 + u32(x, 4); head = 16; } else if (size === 0) size = to - at;
    if (size < head) return;
    yield { type: four(h, 4), from: at + head, to: Math.min(to, at + size) }; at += size;
  }
}
async function find(read, box, ...path) { for (const p of path) { let hit = null; for await (const x of boxes(read, box.from, box.to)) if (x.type === p) { hit = x; break; } if (!hit) return null; box = hit; } return box; }

/** 'ok' (any browser can show it), 'hevc' (only some can), 'other' (none can), or null when it is not such a file. */
export async function videoFormat(read, size) {
  try {
    if (size < 16 || four(await read(4, 4), 0) !== 'ftyp') return null;
    const moov = await find(read, { from: 0, to: size }, 'moov'); if (!moov) return null;
    for await (const t of boxes(read, moov.from, moov.to)) {
      if (t.type !== 'trak') continue; const hd = await find(read, t, 'mdia', 'hdlr'); if (!hd || four(await read(hd.from + 8, 4), 0) !== 'vide') continue;
      const sd = await find(read, t, 'mdia', 'minf', 'stbl', 'stsd'); if (!sd || sd.to - sd.from < 16) return 'other';
      const tag = four(await read(sd.from + 12, 4), 0); return HEVC.test(tag) ? 'hevc' : FINE.test(tag) ? 'ok' : 'other';
    }
    return 'other'; // sound only: nothing to look at
  } catch { return null; }
}
/** What this browser says about iPhone video, ordinary and HDR. */
export const playsHevc = () => { const v = document.createElement('video'); return ['hvc1.1.6.L123.B0', 'hvc1.2.4.L123.B0'].every((c) => v.canPlayType(`video/mp4; codecs="${c}"`) === 'probably'); };
