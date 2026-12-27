// Pulls headlines from RSS feeds and keeps only the ones about New Year celebrations.
const WANT = /new year|new-year|nyår|gott nytt|midnight countdown|ball drop|times square|hogmanay|tolvslaget/i;
// It must also be about the celebration itself …
const CHEER = /\b(celebrat|festivit|fireworks?\b|countdowns?\b|crowds?\b|revell?er|welcom|ring(s|ing)? in\b|rang in\b|ushers?\b|greets?\b|ball drops?|drone shows?|light shows?|lights? up|lit up|part(y|ies)\b|hogmanay|first in the world|enters? 20\d\d)|fyrverkeri|firande|\bfira(r|de|s)?\b|nedräkning|tolvslaget|välkomna|\blyste? upp|\blyser upp|\bfest(en|er|ligheter)?\b|folkfest|gott nytt|ringde? in/i;
// … and not about misery, crime, politics or trouble …
const GRIM = /\b(kill|dead|death|deadly|die[sd]?\b|dying|fatal|attack|terror|bomb|shoot|shot\b|stab|murder|war\b|strike|crash|injur|hurt|victim|assault|rape|arrest|polic|blast|missile|tragedy|mourn|claimed|emergenc|hospital|drug|drunk|alcohol|jail|prison|court|lawsuit|lawyer|sue[sd]?\b|illegal|legally|fine[sd]?\b|ban(s|ned)?\b|warn|threat|fear|danger|safe|risk|boycott|protest|vilif|israel|gaza|russia|ukrain|trump|election|missing|lost\b|loses\b|abuse|racis|cancel|scrap|axed|called off|disrupt|delay|chaos|anger|fury|outrage|pets?\b|dogs?\b)|\b(död|dog\b|dött|attentat|attack|mord|skjut|krig|olyck|skada|gripen|gripna|greps|polis|våld|explosion|misshandel|spräng|brand|knark|narkotika|drog|droger|berusad|fylle|alkohol|togs med|åtal|döms|dömd|fängelse|böter|förbud|förbjud|varna|varning|hot(ar|ade|et|ell)|oro\b|rädd|farlig|risk|trygg|säker|sjuk|akut|ambulans|förlora|hörsel|chock|tragedi|stämma|protest|bojkott|ryss|rysk|ukrain|israel|gaza|inställ|ställs in|kaos|hund|husdjur|katt(er)?\b|djur|decibel|insändare|debatt|tändstickor)/i;
// … and not advertising, listings or practical notices.
const DULL = /[£$€]\s?\d|\b(prices?|deals?|sales?|discounts?|slash(es)?|cheap|luxury|hotels?|resorts?|casino|disney\w*|universal|theme park|shop(s|ping)?|supermarkets?|opening hours|hours|admission|tickets?|book(ing)?|rules?|guide|where to|how to|how you can|what to know|what's on|places|expensive|tables|headlin\w*|rooftops?|outfits?|wear|cruise|off the shelves|responsibly|events (in|and|to)|things to do|best (places|parties|restaurants)|we won.t|you won.t|near (me|you)|for free|bin collection|tv (schedule|guide|specials?)|on tv|streaming|movie|films?|at work|campaign|denies|horoscopes?|lottery|bingo|betting|poker|bus(es)?|train|tube|rail|metro times|road closures?|traffic|parking|weather|forecast|stocks?|shares|instagram|facebook)\b|\b(pris(et|er)?|rea|erbjudande|öppettider|systembolaget|butiker|horoskop|tv-tablå|bolag(et)?|börs\w*|betala\w*|lön(en)?|jobba\w*|arbetsdag\w*|bnp|csn|v75|v85|bingo\w*|vinst\w*|poker\w*|casino|lott(er|ning)?|kronor|biljett\w*|boka(r|de)?|hyr(a|er)?|guide|trafiken?|vädret|väder\w*|prognos|bästa tipsen|svt ?\d|svt play|så (gör|slipper) du)\b/i;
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
    if (!title || title.length > 160 || !WANT.test(title) || !CHEER.test(title) || GRIM.test(title) || DULL.test(title)) continue;
    out.push({ title, source: source || channel, when, lang });
  }
  return out;
}

/** Seconds this computer is ahead of a web server (minus: behind), or null when its answer cannot be used. */
export function skewOf(r, t0, t1 = Date.now()) { const d = Date.parse(r.headers.get('date') || ''); return d && !r.headers.get('age') ? Math.round(((t0 + t1) / 2 - d - 500) / 1000) : null; }

export class News {
  constructor(store) { this.store = store; this.items = []; this.status = { at: 0, ok: 0, failed: 0 }; this.clockSkew = null; this.onClock = () => {}; }
  /** Some servers send an old date from a cache, so the answer closest to our own clock is the one to trust. */
  setClock(list) { if (!list.length) return; this.clockSkew = list.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a)); this.onClock(this.clockSkew); }
  async checkClock() {
    const hosts = [...new Set(this.store.config.newsFeeds.map((f) => { try { return new URL(f.split('|')[0]).origin; } catch { return null; } }).filter(Boolean))].slice(0, 3);
    this.setClock((await Promise.all(hosts.map(async (u) => { try { const t0 = Date.now(), r = await fetch(u, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(8000) }); return skewOf(r, t0); } catch { return null; } }))).filter((x) => x !== null));
  }
  async refresh() {
    if (!this.store.config.news) { this.items = []; return; }
    let ok = 0, failed = 0; const all = [], clocks = [];
    await Promise.all(this.store.config.newsFeeds.map(async (line) => {
      const [url, lang = 'en'] = line.split('|');
      try {
        const t0 = Date.now();
        const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
        const k = skewOf(r, t0); if (k !== null) clocks.push(k);
        if (!r.ok) throw new Error(r.status);
        all.push(...parseFeed(await r.text(), lang, new URL(url).hostname)); ok++;
      } catch { failed++; }
    }));
    this.setClock(clocks);
    const seen = new Set(), from = {};
    const fresh = all.filter((n) => n.when > Date.now() - 5 * 864e5).sort((a, b) => b.when - a.when)
      .filter((n) => { const k = n.title.toLowerCase().slice(0, 50); return !seen.has(k) && seen.add(k); })
      .filter((n) => { const k = `${n.lang} ${n.source}`; from[k] = (from[k] || 0) + 1; return from[k] <= 3; }); // no single paper takes over
    const pick = ['en', 'sv'].flatMap((l) => fresh.filter((n) => n.lang === l).slice(0, 15));
    if (ok) this.items = pick; // keep the last good headlines if the internet drops
    this.status = { at: Date.now(), ok, failed };
  }
}
