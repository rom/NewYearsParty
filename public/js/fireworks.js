// HDR particle fireworks. World units: y 0 (ground) to 1 (top), x centred on 0.
import { program, QUAD } from './gl.js';

export const COLOURS = { // the real chemistry
  strontium: { rgb: [1, 0.1, 0.07], css: '#ff3b2f', en: 'Strontium red', sv: 'Strontiumrött' },
  calcium: { rgb: [1, 0.36, 0.05], css: '#ff8a2b', en: 'Calcium orange', sv: 'Kalciumorange' },
  sodium: { rgb: [1, 0.68, 0.1], css: '#ffd23e', en: 'Sodium yellow', sv: 'Natriumgult' },
  barium: { rgb: [0.12, 1, 0.24], css: '#4bea6a', en: 'Barium green', sv: 'Bariumgrönt' },
  copper: { rgb: [0.1, 0.36, 1], css: '#4d8bff', en: 'Copper blue', sv: 'Kopparblått' },
  violet: { rgb: [0.62, 0.16, 1], css: '#b061ff', en: 'Strontium + copper violet', sv: 'Strontium + koppar, violett' },
  magnesium: { rgb: [0.95, 0.97, 1], css: '#f4f7ff', en: 'Magnesium white', sv: 'Magnesiumvitt' },
  charcoal: { rgb: [1, 0.5, 0.14], css: '#e8a04c', en: 'Charcoal gold', sv: 'Kolguld' },
};
export const SHAPES = ['peony', 'willow', 'ring', 'heart', 'star', 'palm', 'crossette', 'spiral'];
const KEYS = Object.keys(COLOURS), TAU = Math.PI * 2, R = Math.random;
const rand = (a, b) => a + R() * (b - a), pick = (a) => a[(R() * a.length) | 0];
export const randomDesign = () => ({ shape: pick(['peony', 'peony', 'peony', 'willow', 'willow', 'ring', 'palm', 'crossette', 'spiral']), a: pick(KEYS), b: pick(KEYS), size: 1 + ((R() * 3) | 0), crackle: R() < 0.3 });

const N = 12; // floats per particle: x y vx vy r g b life max size drag kind
const STAR = 0, SPARK = 1, SHELL = 2, SPLIT = 3, CRACK = 4, SMOKE = 5, WILLOW = 6, PALM = 7;

export class Fireworks {
  constructor(canvas, { quality = 1, max = 16000, water = 0, calm = false, onSound = () => {}, onBurst = () => {} } = {}) {
    this.canvas = canvas; this.max = Math.round(max * quality); this.quality = quality; this.water = water; this.calm = calm; this.wait = 0; this.onSound = onSound; this.onBurst = onBurst;
    this.d = new Float32Array(this.max * N); this.meta = new Array(this.max); this.n = 0; this.flash = [0, 0, 0]; this.queue = []; this.slow = 0;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    this.ok = !!gl; if (!gl) return;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.setup(); });
    this.setup();
  }
  setup() {
    const gl = this.gl;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.pt = program(gl, `layout(location=0) in vec4 a; layout(location=1) in vec4 c; uniform vec2 scale; uniform float px; out vec4 col;
      void main(){ gl_Position=vec4(a.x*scale.x, a.y*2.-1.,0,1); gl_PointSize=max(1.5,a.z*px); col=vec4(c.rgb,a.w); }`,
      `in vec4 col; out vec4 o; void main(){ vec2 p=gl_PointCoord*2.-1.; float d=dot(p,p); if(d>1.) discard; float g=col.a>.5? pow(1.-d,2.)*.5 : exp(-d*4.5)-.011; o=vec4(col.rgb*g,1.); }`);
    this.fade = program(gl, QUAD, 'uniform sampler2D t; uniform float k, sub; uniform vec2 drift; in vec2 uv; out vec4 o; void main(){ o=vec4(max(texture(t,uv+drift).rgb*k-sub,0.),1.); }');
    // Every pixel within reach is counted: with gaps between them, each spark's glow turns into a grid of copies.
    const gauss = (sigma, reach) => { // neighbours are read two at a time, from a point between them
      const w = [...Array(reach + 1).keys()].map((x) => Math.exp(-x * x / (2 * sigma * sigma))), sum = w[0] + 2 * w.slice(1).reduce((a, b) => a + b, 0), f = (x) => x.toFixed(6); let c = `vec3 c=texture(t,uv).rgb*${f(w[0] / sum)};`;
      for (let x = 1; x < reach; x += 2) { const two = w[x] + w[x + 1], at = f(x + w[x + 1] / two); c += `c+=(texture(t,uv+d*${at}).rgb+texture(t,uv-d*${at}).rgb)*${f(two / sum)};`; }
      return program(gl, QUAD, `uniform sampler2D t; uniform vec2 d; in vec2 uv; out vec4 o; void main(){ ${c} o=vec4(c,1.); }`);
    };
    this.near = gauss(1.8, 4); this.wide = gauss(4, 12);
    this.half = program(gl, QUAD, 'uniform sampler2D t; uniform vec2 d; in vec2 uv; out vec4 o; void main(){ o=vec4((texture(t,uv+d).rgb+texture(t,uv-d).rgb+texture(t,uv+vec2(d.x,-d.y)).rgb+texture(t,uv+vec2(-d.x,d.y)).rgb)*.25,1.); }');
    // The glow is worked out on small pictures. Enlarged the plain way their pixels show as a grid, so they are enlarged along a smooth curve instead.
    const smooth = `vec3 soft(sampler2D s, vec2 p){ vec2 z=vec2(textureSize(s,0)), q=p*z-.5, f=fract(q), i=q-f; vec2 a=(1.-f)*(1.-f)*(1.-f)/6., b=(4.-6.*f*f+3.*f*f*f)/6., d=f*f*f/6., c=1.-a-b-d, g0=a+b, g1=c+d, h0=(i-.5+b/g0)/z, h1=(i+1.5+d/g1)/z;
      return (texture(s,h0).rgb*g0.x+texture(s,vec2(h1.x,h0.y)).rgb*g1.x)*g0.y+(texture(s,vec2(h0.x,h1.y)).rgb*g0.x+texture(s,h1).rgb*g1.x)*g1.y; }`;
    this.join = program(gl, QUAD, `uniform sampler2D b1,b2; in vec2 uv; out vec4 o; ${smooth} void main(){ o=vec4(texture(b1,uv).rgb*.8+soft(b2,uv)*1.2,1.); }`);
    this.out = program(gl, QUAD, `uniform sampler2D t,b1; uniform vec3 flash; uniform float water,time; in vec2 uv; out vec4 o;
      ${smooth}
      vec3 S(vec2 p){ return texture(t,p).rgb + texture(b1,p).rgb; }
      void main(){ vec3 c;
        if(uv.y<water){ float d=(water-uv.y)/water; vec2 p=vec2(uv.x, water+(water-uv.y)*2.6);
          float w=sin(uv.y*420./(1.+d*2.)+time*1.7+sin(uv.x*30.+time)*1.5)*.5+sin(uv.y*170.-time*1.1+uv.x*55.)*.5;
          p.x+=w*.006*(1.+d*4.); p.y+=w*.01; vec3 r=S(p)*.4+S(p+vec2(0,.05))*.16+S(p+vec2(0,.11))*.1; c=r*(.75+.35*w)*(1.-d*.35)+flash*.05*(1.-d); }
        else { float h=(uv.y-water)/(1.-water); c=texture(t,uv).rgb+soft(b1,uv)+flash*.055*(1.-h*.7); }
        c=1.-exp(-c*1.25); c=pow(c,vec3(.88)); c=max(c+(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.,0.); float a=max(c.r,max(c.g,c.b)); o=vec4(c,a); }`);
    this.vbo = gl.createBuffer(); this.vao = gl.createVertexArray(); this.empty = gl.createVertexArray();
    this.buf = new Float32Array(this.max * 8 * 3); // room for in-between points on slow screens
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); }
    this.w = 0; this.size();
  }
  tex(w, h) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h };
  }
  size() {
    const c = this.canvas, s = Math.min(1, (this.quality < 0.6 ? 800 : 1280) / Math.max(1, c.clientWidth)) * Math.min(devicePixelRatio || 1, 1.5);
    const w = Math.max(2, Math.round(c.clientWidth * s)), h = Math.max(2, Math.round(c.clientHeight * s));
    if (w === this.w && h === this.h) return;
    for (const b of this.bufs || []) { this.gl.deleteTexture(b.t); this.gl.deleteFramebuffer(b.f); }
    this.w = c.width = w; this.h = c.height = h; const q = (k) => [Math.max(1, (w / k) | 0), Math.max(1, (h / k) | 0)];
    this.bufs = [this.tex(w, h), this.tex(w, h), this.tex(...q(4)), this.tex(...q(4)), this.tex(...q(12)), this.tex(...q(12))];
  }
  get aspect() { return this.w / this.h; }
  add(x, y, vx, vy, c, life, size, drag, kind, meta) {
    if (this.n >= this.max) return -1;
    const i = this.n++, d = this.d, o = i * N;
    d[o] = x; d[o + 1] = y; d[o + 2] = vx; d[o + 3] = vy; d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; d[o + 7] = life; d[o + 8] = life; d[o + 9] = size; d[o + 10] = drag; d[o + 11] = kind;
    this.meta[i] = meta; return i;
  }
  /** Launch a shell. `design` is a guest design; `name` is shown where it bursts. */
  launch({ design = randomDesign(), name = '', x = rand(-0.36, 0.36) * this.aspect, y = rand(0.58, 0.8) - (design.size === 3 ? 0.06 : 0), delay = 0 } = {}) {
    if (delay) { this.queue.push({ t: delay, o: { design, name, x, y } }); return; }
    if (this.calm) { if (this.wait > 0) { this.queue.push({ t: this.wait, o: { design, name, x, y } }); return; } this.wait = 0.55; } // one at a time
    const g = 0.55, y0 = this.water || 0, vy = Math.sqrt(2 * g * (y - y0)), t = vy / g;
    this.add(x - rand(-0.05, 0.05), y0, 0, vy, COLOURS.charcoal.rgb, t * 0.94, 0.006, 0, SHELL, { design, name, tx: x });
    const i = this.n - 1; if (i >= 0 && this.meta[i]) this.d[i * N + 2] = (x - this.d[i * N]) / t;
    this.onSound('launch', x / this.aspect);
  }
  burst(x, y, design, name) {
    const a = COLOURS[design.a]?.rgb || COLOURS.strontium.rgb, b = COLOURS[design.b]?.rgb || a, S = [0.75, 1, 1.35][design.size - 1] || 1, q = this.quality;
    const v = 0.52 * S, cnt = Math.round([130, 200, 280][design.size - 1] * q) || 150, m = design.crackle && !this.calm ? { crackle: 1 } : undefined;
    const sphere = (n, f) => { const off = R() * 9; for (let i = 0; i < n; i++) { const z = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - z * z), t = off + i * 2.399963; f(r * Math.cos(t), r * Math.sin(t), z, i); } };
    const flat = (n, f, size) => { const rot = rand(-0.2, 0.2), cs = Math.cos(rot), sn = Math.sin(rot); for (let i = 0; i < n; i++) { const [px, py] = f(i / n); const k = v * size; this.add(x, y, (px * cs - py * sn) * k, (px * sn + py * cs) * k, a, rand(1.7, 2.1), 0.0075, 1.9, STAR, m); } };
    switch (design.shape) {
      case 'willow': sphere(cnt * 0.8, (X, Y, Z) => this.add(x, y, X * v * rand(0.7, 0.95), Y * v * rand(0.7, 0.95), R() < 0.75 ? a : b, rand(2.8, 3.9), 0.006, 1.75, WILLOW, m)); break;
      case 'ring': { const tilt = rand(0.25, 0.95), rot = R() * TAU, n = cnt * 0.45; for (let i = 0; i < n; i++) { const t = i / n * TAU, X = Math.cos(t), Y = Math.sin(t) * tilt; this.add(x, y, (X * Math.cos(rot) - Y * Math.sin(rot)) * v * 1.05, (X * Math.sin(rot) + Y * Math.cos(rot)) * v * 1.05, a, rand(1.7, 2), 0.0085, 1.8, STAR, m); } sphere(cnt * 0.35, (X, Y) => this.add(x, y, X * v * 0.42, Y * v * 0.42, b, rand(1.4, 1.8), 0.007, 1.9, STAR, m)); break; }
      case 'heart': flat(cnt * 0.62, (t) => { const u = t * TAU; return [Math.sin(u) ** 3, (13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)) / 16]; }, 1); sphere(cnt * 0.25, (X, Y) => this.add(x, y, X * v * 0.3, Y * v * 0.3, b, rand(1.2, 1.7), 0.006, 1.9, STAR, m)); break;
      case 'star': flat(cnt * 0.65, (t) => { const s = t * 10, i = Math.floor(s), f = s - i, P = (k) => { const r = k % 2 ? 0.42 : 1, u = k / 10 * TAU + Math.PI / 2; return [r * Math.cos(u), r * Math.sin(u)]; }, [p, r] = [P(i), P(i + 1)]; return [p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f]; }, 1.05); sphere(cnt * 0.2, (X, Y) => this.add(x, y, X * v * 0.25, Y * v * 0.25, b, rand(1.2, 1.7), 0.006, 1.9, STAR, m)); break;
      case 'palm': for (let i = 0; i < 13; i++) { const t = i / 13 * TAU + rand(-0.1, 0.1); this.add(x, y, Math.cos(t) * v * rand(0.75, 1), Math.sin(t) * v * rand(0.7, 0.95) + 0.08, i % 3 ? a : b, rand(2, 2.6), 0.013, 1.35, PALM, m); } break;
      case 'crossette': sphere(28, (X, Y) => this.add(x, y, X * v * 0.85, Y * v * 0.85, a, rand(0.75, 0.9), 0.009, 1.2, SPLIT, { c: b, ...m })); break;
      case 'spiral': { const n = cnt * 0.8; for (let i = 0; i < n; i++) { const arm = i % 5, f = i / n, t = arm / 5 * TAU + f * 2.4, k = v * (0.15 + f); this.add(x, y, Math.cos(t) * k, Math.sin(t) * k, f < 0.5 ? b : a, rand(1.6, 2.1), 0.0075, 1.8, STAR, m); } break; }
      default: sphere(cnt, (X, Y, Z, i) => { const s = rand(0.93, 1.04); this.add(x, y, X * v * s, Y * v * s, a, rand(1.7, 2.3), 0.0075, 1.9, STAR, m); }); sphere(cnt * 0.4, (X, Y) => this.add(x, y, X * v * 0.45, Y * v * 0.45, b, rand(1.4, 1.9), 0.007, 1.9, STAR, m));
    }
    for (let i = 0; i < 5 * q; i++) this.add(x + rand(-0.03, 0.03), y + rand(-0.03, 0.03), rand(-0.05, 0.07), rand(-0.04, 0.03), [(a[0] + 0.4) * 0.011, (a[1] + 0.4) * 0.011, (a[2] + 0.4) * 0.011], rand(2.5, 4), 0.3 * S, 0.8, SMOKE);
    if (!this.calm) this.add(x, y, 0, 0, [6, 5.6, 5], 0.1, 0.11 * S, 0, CRACK);
    if (!this.calm) for (let i = 0; i < 3; i++) this.flash[i] += (a[i] * 0.7 + 0.3) * S;
    this.onSound('burst', x / this.aspect, S, design.crackle); this.onBurst(x, y, design, name);
  }
  sparks(x, y, n = 60, c = COLOURS.charcoal.rgb, v = 0.5) { for (let i = 0; i < n * this.quality; i++) { const t = R() * TAU, k = v * Math.sqrt(R()); this.add(x, y, Math.cos(t) * k, Math.sin(t) * k + 0.12, c, rand(0.5, 1.3), 0.005, 1.4, STAR); } }
  step(dt) {
    this.wait -= dt;
    for (let i = this.queue.length - 1; i >= 0; i--) if ((this.queue[i].t -= dt) <= 0) { const { o } = this.queue.splice(i, 1)[0]; this.launch(o); }
    const d = this.d;
    for (let i = this.n - 1; i >= 0; i--) {
      const o = i * N, k = d[o + 11]; d[o + 7] -= dt;
      if (d[o + 7] <= 0 || (d[o + 3] < 0 && d[o + 1] < (this.water || -0.05))) {
        const m = this.meta[i], x = d[o], y = d[o + 1], vx = d[o + 2], vy = d[o + 3], died = d[o + 7] <= 0; const l = --this.n;
        if (i !== l) { d.copyWithin(o, l * N, l * N + N); this.meta[i] = this.meta[l]; } this.meta[l] = undefined;
        if (died && k === SHELL) this.burst(x, y, m.design, m.name);
        else if (died && k === SPLIT) for (let j = 0; j < 4; j++) { const t = j / 4 * TAU + 0.6; this.add(x, y, vx * 0.4 + Math.cos(t) * 0.2, vy * 0.4 + Math.sin(t) * 0.2, m.c, rand(0.8, 1.1), 0.0075, 1.9, STAR, m); }
        else if (died && m?.crackle && k !== CRACK && R() < 0.55) for (let j = 0; j < 3; j++) this.add(x + rand(-0.014, 0.014), y + rand(-0.014, 0.014), rand(-0.1, 0.1), rand(-0.1, 0.1), [2.6, 2.3, 1.7], rand(0.05, 0.4), 0.007, 1, CRACK);
        continue;
      }
      const f = Math.exp(-d[o + 10] * dt), g = k === SHELL ? 0.55 : k === SMOKE ? -0.004 : k === WILLOW ? 0.1 : 0.13;
      d[o + 2] *= f; d[o + 3] = d[o + 3] * f - g * dt; if (k === SMOKE) d[o + 2] += 0.006 * dt;
      d[o] += d[o + 2] * dt; d[o + 1] += d[o + 3] * dt;
      if (k === SHELL && R() < dt * 90) this.add(d[o], d[o + 1], rand(-0.012, 0.012), rand(-0.05, 0), COLOURS.charcoal.rgb, rand(0.2, 0.55), 0.0035, 1, SPARK);
      if (k === PALM && R() < dt * 100 * this.quality) this.add(d[o], d[o + 1], rand(-0.02, 0.02), rand(-0.02, 0.02), COLOURS.charcoal.rgb, rand(0.5, 1.2), 0.004, 1.2, SPARK);
    }
    const e = Math.exp(-dt * 5); for (let i = 0; i < 3; i++) this.flash[i] *= e;
  }
  draw(dt, time) {
    const gl = this.gl; if (!this.ok || this.lost) return; this.size();
    const { d, buf } = this, room = buf.length / 8; let n = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * N, p = n * 8, k = d[o + 11], t = d[o + 7] / d[o + 8]; let b;
      if (k === SMOKE) b = Math.min(1, (1 - t) * 6) * t;
      else if (k === SHELL) b = 0.9 * (0.6 + R() * 0.4);
      else if (k === CRACK) b = R() < 0.5 ? 1.6 : 0.3;
      else if (k === SPARK) b = t * 1.1 * (0.5 + R() * 0.5);
      else { b = Math.min(1, t * 2.2) * 2.3; if (t < 0.4 && !this.calm) b *= 0.35 + R() * 1.1; if (this.calm) b *= Math.min(1, 0.25 + (1 - t) * 5); if (k === WILLOW) b *= 0.62; if (k === PALM) b *= 1.3; }
      const hot = k === STAR || k === WILLOW || k === PALM || k === SPLIT ? Math.max(0, (t - 0.8) * 5) * (this.calm ? 0.2 : 0.8) : 0;
      buf[p] = d[o]; buf[p + 1] = d[o + 1]; buf[p + 2] = d[o + 9] * (k === SMOKE ? 0.6 + (1 - t) : 1); buf[p + 3] = k === SMOKE ? 1 : 0;
      // on a slow screen a star moves several of its own widths per frame: fill the gap so trails stay smooth
      const dx = d[o + 2] * dt, dy = d[o + 3] * dt, more = k === SMOKE || k === CRACK || k === SPARK ? 0 : Math.min(5, Math.floor(Math.hypot(dx, dy) / (d[o + 9] * 0.28)), room - n - (this.n - i));
      for (let c = 0; c < 3; c++) buf[p + 4 + c] = (d[o + 4 + c] * (1 - hot) + hot) * b; n++;
      for (let j = 1; j <= more; j++) { const q = n++ * 8, f = j / (more + 1), dim = Math.exp(-f * dt * 3.4) * 0.9; buf[q] = d[o] - dx * f; buf[q + 1] = d[o + 1] - dy * f; buf[q + 2] = buf[p + 2]; buf[q + 3] = 0; for (let c = 4; c < 7; c++) buf[q + c] = buf[p + c] * dim; }
    }
    const [A, B, C, D, E, F] = this.bufs; const Q = (f, prog) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f ? f.f : null); gl.viewport(0, 0, f ? f.w : this.w, f ? f.h : this.h); gl.useProgram(prog.p); gl.bindVertexArray(this.empty); };
    const T = (u, t, prog, name) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(prog.u(name), u); };
    gl.disable(gl.BLEND);
    Q(B, this.fade); T(0, A.t, this.fade, 't'); gl.uniform1f(this.fade.u('k'), Math.exp(-dt * 3.4)); gl.uniform1f(this.fade.u('sub'), this.hdr ? 0.0006 : 0.005); gl.uniform2f(this.fade.u('drift'), 0, 0.006 * dt); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(this.pt.p); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf, 0, n * 8);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform2f(this.pt.u('scale'), 2 / this.aspect, 1); gl.uniform1f(this.pt.u('px'), this.h);
    if (n) gl.drawArrays(gl.POINTS, 0, n); gl.disable(gl.BLEND);
    const run = (prog, src, dst, x, y) => { Q(dst, prog); T(0, src.t, prog, 't'); gl.uniform2f(prog.u('d'), x / src.w, y / src.h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    run(this.half, B, D, 1, 1); run(this.near, D, C, 1, 0); run(this.near, C, D, 0, 1);
    run(this.half, D, F, 0.75, 0.75); run(this.wide, F, E, 1, 0); run(this.wide, E, F, 0, 1);
    Q(C, this.join); T(0, D.t, this.join, 'b1'); T(1, F.t, this.join, 'b2'); gl.drawArrays(gl.TRIANGLES, 0, 3);
    Q(null, this.out); T(0, B.t, this.out, 't'); T(1, C.t, this.out, 'b1'); gl.uniform3fv(this.out.u('flash'), this.flash); gl.uniform1f(this.out.u('water'), this.water || 0); gl.uniform1f(this.out.u('time'), time); gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.bufs[0] = B; this.bufs[1] = A;
  }
  get idle() { return !this.n && !this.queue.length; }
  start() {
    if (this.raf || !this.ok) return; let last = performance.now(), quiet = 0;
    const loop = (t) => {
      this.raf = requestAnimationFrame(loop); const real = (t - last) / 1000, dt = Math.min(0.05, Math.max(0.001, real)); last = t;
      quiet = this.idle ? quiet + dt : 0; if (quiet > 2.5) return; // nothing in the sky: let the machine rest
      this.slow = real > 0.04 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
      if (this.slow > 60 && this.quality > 0.35) { this.quality = Math.max(0.35, this.quality * 0.7); this.slow = 0; } // adapt to modest TV boxes
      this.step(dt); this.draw(dt, t / 1000);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  clear() { this.n = 0; this.queue = []; this.wait = 0; }
  destroy() { this.stop(); this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
}
