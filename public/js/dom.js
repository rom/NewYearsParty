/** h('div.card', {onclick}, 'text', child) — text always goes in as text, never as HTML. */
export function h(sel, props, ...kids) {
  const [tag, ...cls] = sel.split('.'), e = document.createElement(tag || 'div'); if (cls.length) e.className = cls.join(' ');
  if (props != null && props !== false && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b); else if (k === 'svg') e.innerHTML = v; else if (k in e && k !== 'list' && k !== 'form') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat(9).filter((x) => x != null && x !== false && x !== '')); return e;
}
export async function api(method, url, body) {
  let r; try { r = await fetch(url, { method, headers: body !== undefined ? { 'content-type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined }); } catch { throw new Error('net'); }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'other'); return d;
}
/** Server clock minus this device's clock, from the quickest of a few round trips. */
export async function clockSkew() {
  let best = { rtt: Infinity, skew: 0 };
  for (let i = 0; i < 4; i++) { try { const a = Date.now(), { now } = await api('GET', '/api/time'), b = Date.now(); if (b - a < best.rtt) best = { rtt: b - a, skew: now - (a + b) / 2 }; } catch { /* keep the best so far */ } }
  return best.rtt === Infinity ? null : Math.abs(best.skew) < 60 ? 0 : best.skew;
}
export const errText = (t, e) => { const k = `e_${e.message}`; return t(['wrong-password', 'slow-down', 'too-big', 'file-type', 'video-format', 'empty', 'login', 'net', 'short-password', 'url', 'timezone'].includes(e.message) ? k : 'e_other'); };
