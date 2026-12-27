// The host's own pictures and videos: drop files into data/extra/<folder>/ and they join the show.
import fs from 'node:fs';
import path from 'node:path';

export const FOLDERS = {
  'pictures-landmarks': 'p_landmarks', 'pictures-people': 'p_people', 'pictures-culture': 'p_culture', 'pictures-snow': 'p_snow', 'pictures-fireworks': 'p_fireworks', 'pictures-highlights': 'p_year', 'pictures-space': 'p_space',
  'videos-fireworks': 'v_fireworks', 'videos-people': 'v_people', 'videos-culture': 'v_culture', 'videos-world': 'v_world', 'videos-fireplace': 'v_fire', 'videos-snow': 'v_snow', 'videos-countdown': 'v_countdown',
};
const PHOTO = ['.jpg', '.jpeg', '.png', '.webp', '.gif'], VIDEO = ['.mp4', '.m4v', '.mov', '.webm'];

export function makeFolders(dir) { for (const f of Object.keys(FOLDERS)) fs.mkdirSync(path.join(dir, f), { recursive: true }); }

// An optional "<file>.json" next to a file gives captions in both languages, the credit, and "flash": true for flashing lights.
function details(file) {
  try { const d = JSON.parse(fs.readFileSync(file, 'utf8')), o = {}; for (const k of ['en', 'sv', 'credit']) if (typeof d[k] === 'string') o[k] = d[k].slice(0, 200); if (d.flash === true) o.flash = true; return o; } catch { return {}; }
}

/** A file name with a space in it, such as "Ice swimming 2026.jpg", is used as the caption. IMG_1234.jpg is not. */
export function listExtra(dir) {
  return Object.entries(FOLDERS).flatMap(([folder, cat]) => {
    let names = []; try { names = fs.readdirSync(path.join(dir, folder)); } catch { return []; }
    return names.filter((n) => !n.startsWith('.')).sort().flatMap((n) => {
      const ext = path.extname(n).toLowerCase(), base = n.slice(0, -ext.length || undefined).trim(), type = PHOTO.includes(ext) ? 'photo' : VIDEO.includes(ext) ? 'video' : null;
      if (!type) return [];
      return [{ id: `x_${folder}/${n}`, url: `/extra/${folder}/${encodeURIComponent(n)}`, type, cat, own: true, ...(/\s/.test(base) ? { en: base, sv: base } : {}), ...details(path.join(dir, folder, `${n}.json`)) }];
    });
  });
}
