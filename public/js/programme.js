// Decides what comes next. Pure logic, no DOM, so it can be tested.
export const shuffle = (a, r = Math.random) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const WEIGHT = { p_landmarks: 5, p_people: 4, p_culture: 4, p_snow: 3, p_fireworks: 3, p_year: 3, p_space: 3, v_fireworks: 4, v_people: 3, v_culture: 3, v_world: 3, v_fire: 1.5, v_snow: 2, v_countdown: 1.5, l_map: 2.5, l_globe: 2.5, l_places: 4, l_facts: 5, l_news: 1.5, l_fireworks: 2.5, l_count: 1, l_schedule: 1.5, l_join: 1.5, g_photos: 5, g_words: 4, g_polls: 2 };
export class Programme {
  constructor(random = Math.random) { this.r = random; this.decks = {}; this.recent = []; this.soon = []; }
  /** Put something (a new guest photo, say) at the front of the queue. */
  push(cat, id) { this.soon = this.soon.filter((x) => x.id !== id); this.soon.push({ cat, id }); if (this.soon.length > 30) this.soon.shift(); }
  allowed(s, all) { return s.mode === 'one' ? [s.one] : s.mode === 'some' ? s.cats : all; }
  /** itemsOf(cat) gives the ids that can be shown right now. */
  next(s, all, itemsOf) {
    const ok = this.allowed(s, all);
    for (let i = 0; i < this.soon.length; i++) { const x = this.soon[i]; if (!ok.includes(x.cat)) continue; if (itemsOf(x.cat).includes(x.id)) { this.soon.splice(i, 1); this.remember(x.cat); return x; } }
    let cats = ok.filter((c) => itemsOf(c).length);
    if (!cats.length) { cats = ['l_facts', 'l_globe', 'l_fireworks'].filter((c) => itemsOf(c).length); if (!cats.length) return null; } // never a black screen
    const gap = Math.min(cats.length - 1, 4), fresh = cats.filter((c) => !this.recent.slice(-gap || this.recent.length + 1).includes(c)), pool = fresh.length ? fresh : cats;
    const w = pool.map((c) => (WEIGHT[c] || 1) * Math.min(1, 0.3 + itemsOf(c).length / 6)); let x = this.r() * w.reduce((a, b) => a + b, 0), i = 0; while (i < w.length - 1 && (x -= w[i]) > 0) i++;
    return this.from(pool[i], itemsOf);
  }
  from(cat, itemsOf) {
    const have = itemsOf(cat); let d = (this.decks[cat] || []).filter((id) => have.includes(id));
    if (!d.length) { d = shuffle(have, this.r); if (d.length > 1 && d[0] === this.last?.[cat]) d.push(d.shift()); }
    const id = d.shift(); this.decks[cat] = d; (this.last ||= {})[cat] = id; this.remember(cat); return { cat, id };
  }
  remember(c) { this.recent.push(c); if (this.recent.length > 8) this.recent.shift(); }
}
/** Things whose moment came between two looks at the clock. A jump in time never triggers a backlog. */
export const crossed = (list, before, now, slack = 60000) => list.filter((e) => e.at > before && e.at <= now && now - e.at < slack);
