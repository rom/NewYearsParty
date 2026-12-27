// The real Earth, now: day and night from the Sun's position, and the new year sweeping across real time zones.
import { program, QUAD } from './gl.js';
import { midnight, subsolar } from './time.js';

const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
let zones;
async function zoneData() {
  return zones ??= (async () => { try {
    const [img, names] = await Promise.all([load('/media/zones.png'), fetch('/media/zones.json').then((r) => r.json())]);
    const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
    const p = x.getImageData(0, 0, img.width, img.height).data, id = new Uint16Array(img.width * img.height);
    for (let i = 0; i < id.length; i++) id[i] = p[i * 4] | (p[i * 4 + 1] << 8);
    return { id, w: img.width, h: img.height, names, sea: names.map((n) => n.startsWith('Etc/')) };
  } catch (e) { zones = null; throw e; } })(); // a failed download is tried again next time
}
export class Earth {
  constructor(canvas, { flat = false } = {}) { this.canvas = canvas; this.flat = flat; this.lon = 0; this.lat = 15; this.ok = false; }
  async init(year) {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false }); if (!gl) throw new Error('no webgl2');
    const [day, night, z] = await Promise.all([load('/media/earth-day.jpg'), load('/media/earth-night.jpg'), zoneData()]);
    this.z = z; this.at = z.names.map((n) => { try { return midnight(n, year); } catch { return Infinity; } });
    this.pr = program(gl, QUAD, `uniform sampler2D day,night,zone; uniform vec2 res,view; uniform vec3 sun; uniform float flatMap,time; in vec2 uv; out vec4 o; const float PI=3.14159265;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      vec3 surf(vec3 n, vec2 t, float mu){ vec2 dx=dFdx(t), dy=dFdy(t); if(abs(dx.x)>.5) dx.x=0.; if(abs(dy.x)>.5) dy.x=0.;
        vec3 d=textureGrad(day,t,dx,dy).rgb, c=textureGrad(night,t,dx,dy).rgb; d=pow(d,vec3(1.9)); c=pow(c,vec3(1.7));
        float s=dot(n,sun), k=smoothstep(-.12,.16,s); vec4 z=texture(zone,vec2(t.x,t.y)); // r: celebrated, g: midnight right now, b: sea
        float tw=.82+.18*h(floor(t*1400.)+floor(time*3.));
        float g=dot(d,vec3(.3,.5,.2)); float cl2=max(c.r-c.b*.55,0.); vec3 dark=mix(vec3(g),d,.35)*vec3(.06,.08,.14)+cl2*vec3(3.4,2.35,1.2)*tw; vec3 lit=d*(1.25*max(s,0.)+.12);
        vec3 col=mix(dark,lit,k); col+=vec3(.5,.16,.04)*exp(-pow((s-.03)*20.,2.))*.05*(.3+d.g*2.);
        float land=1.-z.b; col+=z.r*vec3(1.,.55,.14)*mix(.018,.075,land)*(1.+cl2*3.);
        col+=z.g*vec3(1.,.3,.2)*mix(.09,.26,land)*(.72+.28*sin(time*2.6)); return col; }
      void main(){ vec3 col; float a=res.x/res.y;
        if(flatMap>.5){ vec2 t=vec2(uv.x,1.-uv.y); float la=(.5-t.y)*PI, lo=(t.x-.5)*2.*PI; vec3 n=vec3(cos(la)*cos(lo),cos(la)*sin(lo),sin(la)); col=surf(n,t,1.); }
        else { vec2 p=(uv-vec2(.64,.5))*vec2(a,1.)*2.28; float r=dot(p,p); float st=h(floor(gl_FragCoord.xy/1.6)); col=vec3(step(.9988,st)*(.3+.7*h(gl_FragCoord.yx))*.8);
          float cl=cos(view.y), sl=sin(view.y), co=cos(view.x), so=sin(view.x); vec3 f=vec3(cl*co,cl*so,sl), e=vec3(-so,co,0.), u=vec3(-sl*co,-sl*so,cl);
          float q=sqrt(r); vec3 rim=normalize(e*p.x+u*p.y+f*.05); float day0=smoothstep(-.3,.5,dot(rim,sun));
          if(r<1.){ float zc=sqrt(1.-r); vec3 n=e*p.x+u*p.y+f*zc; vec2 t=vec2(atan(n.y,n.x)/(2.*PI)+.5, .5-asin(clamp(n.z,-1.,1.))/PI); col=surf(n,t,zc);
            float s=dot(n,sun); col+=vec3(.16,.42,1.)*pow(1.-zc,3.)*(smoothstep(-.25,.4,s)*.95+.06); vec3 hv=normalize(sun+f); col+=vec3(1.,.9,.7)*pow(max(dot(n,hv),0.),60.)*.05*smoothstep(0.,.1,s); col=mix(vec3(0),col,smoothstep(1.,.992,q)); }
          col+=vec3(.12,.36,1.)*exp(-max(q-1.,0.)*17.)*smoothstep(.985,1.004,q)*(day0*.55+.04); }
        col=col*(2.51*col+.03)/(col*(2.43*col+.59)+.14); o=vec4(pow(clamp(col*1.12,0.,1.),vec3(1./2.05)),1.); }`);
    this.vao = gl.createVertexArray();
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const T = (src, mip) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); if (mip) { gl.generateMipmap(gl.TEXTURE_2D); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
    this.t = [T(day, true), T(night, true), T(null, false)]; this.painted = -1; this.ok = true;
  }
  paint(now) { // refresh the celebrated area once a minute
    const m = Math.floor(now / 60000); if (m === this.painted) return; this.painted = m;
    const { id, w, h, sea } = this.z, lut = this.at.map((a, i) => [now >= a ? 255 : 0, now >= a && now - a < 36e5 ? 255 : 0, sea[i] ? 255 : 0]), b = this.px ??= new Uint8Array(w * h * 4);
    for (let i = 0; i < id.length; i++) { const l = lut[id[i]]; b[i * 4] = l[0]; b[i * 4 + 1] = l[1]; b[i * 4 + 2] = l[2]; b[i * 4 + 3] = 255; }
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.t[2]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, b);
  }
  draw(now, time) {
    const gl = this.gl, c = this.canvas; if (!this.ok || gl.isContextLost()) return;
    const s = Math.min(1920 / Math.max(1, c.clientWidth), devicePixelRatio || 1), w = Math.max(2, (c.clientWidth * s) | 0), h = Math.max(2, (c.clientHeight * s) | 0); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.paint(now); const R = Math.PI / 180, [la, lo] = subsolar(now), u = this.pr.u;
    gl.viewport(0, 0, w, h); gl.useProgram(this.pr.p); gl.bindVertexArray(this.vao);
    ['day', 'night', 'zone'].forEach((n, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.t[i]); gl.uniform1i(u(n), i); });
    gl.uniform2f(u('res'), w, h); gl.uniform2f(u('view'), this.lon * R, this.lat * R); gl.uniform3f(u('sun'), Math.cos(la * R) * Math.cos(lo * R), Math.cos(la * R) * Math.sin(lo * R), Math.sin(la * R)); gl.uniform1f(u('flatMap'), this.flat ? 1 : 0); gl.uniform1f(u('time'), time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** Screen position (0..1) of a place, or null when it is on the far side. */
  project(lat, lon) {
    if (this.flat) return [(lon + 180) / 360, (90 - lat) / 180];
    const R = Math.PI / 180, a = this.canvas.clientWidth / this.canvas.clientHeight, la = lat * R, lo = (lon - this.lon) * R, v = this.lat * R;
    const x = Math.cos(la) * Math.sin(lo), y = Math.cos(v) * Math.sin(la) - Math.sin(v) * Math.cos(la) * Math.cos(lo), z = Math.sin(v) * Math.sin(la) + Math.cos(v) * Math.cos(la) * Math.cos(lo);
    return z < 0.12 ? null : [0.64 + x / 2.28 / a, 0.5 - y / 2.28];
  }
  destroy() { this.ok = false; this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
}
