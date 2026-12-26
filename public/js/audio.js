// Voice clips plus synthesised booms, crackles, bells and cheering.
export class Sound {
  constructor(settings) { this.s = settings; this.clips = new Map(); this.voices = 0; }
  get on() { return this.ctx?.state === 'running'; }
  async unlock() {
    if (!this.ctx) {
      const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.voiceBus = c.createGain(); this.fxBus = c.createGain(); this.duck = c.createGain(); const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 12; lim.release.value = 0.2;
      this.voiceBus.connect(lim); this.fxBus.connect(this.duck).connect(lim); lim.connect(c.destination);
      const n = this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.volumes();
    }
    // resume() never settles while the browser is still waiting for a click, so do not wait for ever
    await Promise.race([this.ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]); return this.on;
  }
  volumes() { if (!this.ctx) return; this.voiceBus.gain.value = this.s().voiceVol / 100 * 1.3; this.fxBus.gain.value = (this.s().fxVol / 100) ** 1.5; }
  load(url) { if (!this.ctx) return Promise.resolve(null); let p = this.clips.get(url); if (!p) this.clips.set(url, p = fetch(url).then((r) => { if (!r.ok) throw r.status; return r.arrayBuffer(); }).then((b) => this.ctx.decodeAudioData(b)).catch(() => { this.clips.delete(url); return null; })); return p; }
  preload(lang, custom = {}) { for (const k of [...Array(10).keys()].map((i) => i + 1).concat('happy', 'minute')) this.load(`/audio/${lang}/${k}.mp3`); for (const u of Object.values(custom)) if (u) this.load(u); }
  async say(url, { late = 0.5, offset = 0 } = {}) {
    if (!this.on) return false; const t0 = performance.now(), b = await this.load(url); const lag = (performance.now() - t0) / 1000;
    if (!b || !this.on || lag > late || offset >= b.duration) return false;
    const n = this.ctx.createBufferSource(); n.buffer = b; n.connect(this.voiceBus); n.start(0, offset); this.speaking = n; this.voices++;
    const g = this.duck.gain, now = this.ctx.currentTime; g.cancelScheduledValues(now); g.setTargetAtTime(0.4, now, 0.05); g.setTargetAtTime(1, now + b.duration - offset, 0.4); return true;
  }
  hush() { try { this.speaking?.stop(); } catch { /* already over */ } }
  _n(when, dur, type, f0, f1, vol, pan = 0, q = 0.7, attack = 0.004) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, when); f.frequency.exponentialRampToValueAtTime(f1, when + dur); g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(vol, when + attack); g.gain.exponentialRampToValueAtTime(0.0001, when + dur); p.pan.value = Math.max(-1, Math.min(1, pan * 1.6));
    s.connect(f).connect(g).connect(p).connect(this.fxBus); s.start(when, Math.random() * 1.5, dur + 0.05);
  }
  firework(kind, pan, size = 1, crackle) {
    if (!this.on || !this.s().fxVol) return; const t = this.ctx.currentTime, now = performance.now();
    if (kind === 'launch') { if (now - (this.lastL || 0) < 90) return; this.lastL = now; this._n(t, 0.18, 'lowpass', 260, 70, 0.35, pan); if (Math.random() < 0.4) this._n(t + 0.05, 1.1, 'bandpass', 900, 2600, 0.03, pan, 9, 0.2); return; }
    if (now - (this.lastB || 0) < 45) return; this.lastB = now; const d = t + 0.12 + Math.random() * 0.12;
    this._n(d, 0.09, 'highpass', 1800, 900, 0.3 * size, pan); this._n(d, 0.9, 'lowpass', 420, 45, 1.25 * size, pan); this._n(d + 0.2, 2.2, 'lowpass', 190, 50, 0.28 * size, -pan * 0.5, 0.7, 0.2);
    if (crackle) for (let i = 0; i < 26; i++) this._n(d + 1.3 + Math.random() * 0.9, 0.03, 'highpass', 3500, 2500, 0.16 * Math.random(), pan + Math.random() * 0.3 - 0.15);
  }
  bell(f = 523, vol = 0.3, at = 0, long = 3.5) { if (!this.on) return; const c = this.ctx, t = c.currentTime + at; for (const [m, v, l] of [[0.5, 0.5, 1], [1, 1, 0.9], [1.19, 0.5, 0.6], [1.5, 0.35, 0.5], [2, 0.5, 0.4], [2.74, 0.25, 0.25], [4.07, 0.12, 0.12]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * v * 0.5, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + long * l); o.connect(g).connect(this.fxBus); o.start(t); o.stop(t + long * l + 0.1); } }
  chime() { [523, 659, 784, 1047].forEach((f, i) => this.bell(f, 0.22, i * 0.16, 2.6)); }
  church(n = 12, every = 2.1) { for (let i = 0; i < n; i++) this.bell(196, 0.42, i * every, 6); }
  tick(n) { this.bell(n <= 3 ? 330 : 220, 0.2, 0, 0.9); }
  cheer(sec = 9) { // many short vowel-like voices plus applause
    if (!this.on) return; const c = this.ctx, t = c.currentTime, out = c.createGain(); out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(0.55, t + 0.35); out.gain.setValueAtTime(0.55, t + sec * 0.45); out.gain.exponentialRampToValueAtTime(0.0001, t + sec); out.connect(this.fxBus);
    for (let i = 0; i < 34; i++) { const s = t + Math.random() * sec * 0.55, d = 0.8 + Math.random() * 1.8, f = (Math.random() < 0.5 ? 170 : 300) * (0.8 + Math.random() * 0.6), o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, s); o.frequency.linearRampToValueAtTime(f * 1.35, s + d * 0.3); o.frequency.linearRampToValueAtTime(f * 0.9, s + d);
      const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(); f1.type = f2.type = 'bandpass'; f1.frequency.value = 650 + Math.random() * 250; f1.Q.value = 4; f2.frequency.value = 1150 + Math.random() * 500; f2.Q.value = 6; g.gain.setValueAtTime(0.0001, s); g.gain.linearRampToValueAtTime(0.09, s + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, s + d); p.pan.value = Math.random() * 1.8 - 0.9; o.connect(f1).connect(g); o.connect(f2).connect(g); g.connect(p).connect(out); o.start(s); o.stop(s + d + 0.05); }
    for (let i = 0; i < 260; i++) { const s = t + 0.2 + Math.random() * (sec - 0.6), n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 1500; f.Q.value = 1.2; g.gain.setValueAtTime(0.16 * Math.random() + 0.04, s); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.06); n.connect(f).connect(g).connect(out); n.start(s, Math.random() * 2, 0.08); }
  }
}
