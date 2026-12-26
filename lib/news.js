// Pulls headlines from RSS feeds and keeps only the ones about New Year celebrations.
const WANT = /new year|new-year|nyår|gott nytt|midnight countdown|ball drop|times square|hogmanay|tolvslaget/i;
const GRIM = /\b(kill|dead|death|die[sd]?|attack|terror|bomb|shoot|shot|stab|murder|war|strike|crash|injur|victim|assault|rape|arrest|polic|blast|missile|drone|tragedy|mourn)|\b(död|dog|attentat|mord|skjut|krig|olyck|skada|gripen|gripna|polis|våldt|explosion|misshandel|sprängd|brand)/i;
const DULL = /\b(prices?|deals?|sales?|discounts?|slash(es)?|cheap|shop|supermarkets?|opening hours|bin collection|tv (schedule|guide|specials?)|on tv|streaming|movie|films?|at work|campaign|denies|horoscopes?|lottery|bus services?|stocks?|shares)\b|\b(pris(et|er)?|rea|öppettider|systembolaget|butiker|horoskop|tv-tablå|bolag(et)?|börsen)\b/i;
const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ent[e] ?? m)
  .replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

export function parseFeed(xml, lang, host = '') {
  const channel = decode((xml.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || host);
  const out = [];
  for (const [, it] of xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/g)) {
    const tag = (n) => decode((it.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`)) || [])[1] || '');
    let title = tag('title'); let source = tag('source');
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -source.length - 3);
    const when = Date.parse(tag('pubDate')) || 0;
    if (!title || title.length > 160 || !WANT.test(title) || GRIM.test(title) || DULL.test(title)) continue;
    out.push({ title, source: source || channel, when, lang });
  }
  return out;
}

export class News {
  constructor(store) { this.store = store; this.items = []; this.status = { at: 0, ok: 0, failed: 0 }; this.clockSkew = null; }
  async refresh() {
    if (!this.store.config.news) { this.items = []; return; }
    let ok = 0, failed = 0; const all = [];
    await Promise.all(this.store.config.newsFeeds.map(async (line) => {
      const [url, lang = 'en'] = line.split('|');
      try {
        const t0 = Date.now();
        const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
        const mid = (t0 + Date.now()) / 2; const d = Date.parse(r.headers.get('date') || '');
        if (d && !r.headers.get('age')) this.clockSkew = Math.round((mid - d - 500) / 1000); // + = this computer is ahead
        if (!r.ok) throw new Error(r.status);
        all.push(...parseFeed(await r.text(), lang, new URL(url).hostname)); ok++;
      } catch { failed++; }
    }));
    const seen = new Set();
    const fresh = all.filter((n) => n.when > Date.now() - 5 * 864e5).sort((a, b) => b.when - a.when)
      .filter((n) => { const k = n.title.toLowerCase().slice(0, 50); return !seen.has(k) && seen.add(k); });
    const pick = ['en', 'sv'].flatMap((l) => fresh.filter((n) => n.lang === l).slice(0, 15));
    if (ok) this.items = pick; // keep the last good headlines if the internet drops
    this.status = { at: Date.now(), ok, failed };
  }
}
