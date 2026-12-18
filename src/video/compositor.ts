// WebGL compositor: draws the visual layers of a project at a time t.
import type { Clip, Project } from './types';
import { layersAt, propAt, sourceTime, titleAnim, gainAt, clipEnd, EPS, clamp, mediaOf } from './model';
import { rt } from './media';

const VS = `
attribute vec2 aP;
uniform vec4 uCrop; uniform vec2 uSize; uniform float uScale; uniform float uRot; uniform vec2 uOff; uniform vec2 uRes;
varying vec2 vUv;
void main() {
  vec2 uv = mix(uCrop.xy, vec2(1.0) - uCrop.zw, aP);
  vUv = uv;
  vec2 p = (uv - 0.5) * uSize * uScale;
  float c = cos(uRot), s = sin(uRot);
  p = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + uRes * 0.5 + uOff;
  vec2 cl = p / uRes * 2.0 - 1.0;
  gl_Position = vec4(cl.x, -cl.y, 0.0, 1.0);
}`;

const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uBlur;
uniform float uOpacity; uniform float uExp; uniform float uCon; uniform float uSat; uniform float uTemp;
uniform vec4 uKey; uniform vec2 uKeyP; uniform float uWipe; uniform vec2 uRes; uniform float uVig;
vec2 cbcr(vec3 c) { return vec2(dot(c, vec3(-0.169, -0.331, 0.5)), dot(c, vec3(0.5, -0.419, -0.081))); }
void main() {
  if (uWipe >= 0.0 && gl_FragCoord.x / uRes.x > uWipe) discard;
  vec4 c;
  if (uBlur > 0.0) {
    c = vec4(0.0); float tot = 0.0;
    for (int i = -4; i <= 4; i++) for (int j = -4; j <= 4; j++) {
      vec2 o = vec2(float(i), float(j));
      float w = exp(-dot(o, o) / 8.0);
      c += texture2D(uTex, clamp(vUv + o * uTexel * uBlur * 0.25, 0.0, 1.0)) * w; tot += w;
    }
    c /= tot;
  } else c = texture2D(uTex, vUv);
  vec3 rgb = c.a > 0.0 ? c.rgb : vec3(0.0);
  float a = c.a;
  if (uKey.w > 0.5) {
    float d = distance(cbcr(uKey.rgb), cbcr(rgb));
    float m = smoothstep(uKeyP.x * 0.5, uKeyP.x * 0.5 + uKeyP.y, d);
    a *= m;
    // remove the key colour's spill from what remains
    float l = dot(rgb, vec3(0.299, 0.587, 0.114));
    rgb = mix(vec3(l), rgb, m);
  }
  rgb *= exp2(uExp);
  rgb = (rgb - 0.5) * (1.0 + uCon) + 0.5;
  float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = mix(vec3(lum), rgb, 1.0 + uSat);
  rgb += vec3(uTemp, uTemp * 0.15, -uTemp) * 0.12;
  if (uVig > 0.0) rgb *= 1.0 - uVig * smoothstep(0.2, 0.75, length(vUv - 0.5) * 1.15);
  rgb = clamp(rgb, 0.0, 1.0);
  a *= uOpacity;
  gl_FragColor = vec4(rgb * a, a);
}`;

type MediaEl = HTMLVideoElement | HTMLAudioElement;

/** One media element per clip, so two clips of the same file play independently. */
export class Sources {
  els = new Map<string, MediaEl>();
  constructor(public muted: boolean) {}

  el(c: Clip): MediaEl | null {
    const r = rt(c.mediaId);
    if (!r) return null;
    let e = this.els.get(c.id);
    if (e && e.dataset.src !== r.url) { this.drop(c.id); e = undefined; }
    if (!e) {
      e = document.createElement(c.kind === 'audio' ? 'audio' : 'video');
      e.preload = 'auto'; e.muted = this.muted; e.crossOrigin = 'anonymous';
      if (e instanceof HTMLVideoElement) e.playsInline = true;
      e.dataset.src = r.url; e.src = r.url;
      this.els.set(c.id, e);
    }
    return e;
  }

  drop(id: string) {
    const e = this.els.get(id);
    if (!e) return;
    e.pause(); e.removeAttribute('src'); e.load(); this.els.delete(id);
  }

  /** Clips needing a media element at t (current clips plus transition outgoing clips). */
  static needed(p: Project, t: number) {
    const ids = new Map<string, Clip>();
    for (const l of layersAt(p, t)) if (l.clip.kind === 'video') ids.set(l.clip.id, l.clip);
    for (const c of p.clips) {
      if (c.kind !== 'audio') continue;
      const tr = p.tracks.find((x) => x.id === c.track);
      if (tr && !tr.muted && t >= c.start - EPS && t < clipEnd(c) - EPS) ids.set(c.id, c);
    }
    return ids;
  }

  /** Preview: keep elements roughly in sync with the playhead. */
  sync(p: Project, t: number, playing: boolean) {
    const need = Sources.needed(p, t);
    for (const [id, e] of this.els) if (!need.has(id)) { if (!e.paused) e.pause(); if (!p.clips.some((c) => c.id === id)) this.drop(id); }
    for (const c of need.values()) {
      const e = this.el(c);
      if (!e) continue;
      const m = mediaOf(p, c);
      const target = clamp(sourceTime(c, t), 0, Math.max(0, (m?.duration ?? 0) - 0.01));
      const tr = p.tracks.find((x) => x.id === c.track);
      e.volume = clamp(gainAt(c, t), 0, 1);
      e.muted = this.muted || !!tr?.muted;
      if (e.playbackRate !== c.speed) e.playbackRate = c.speed;
      if (playing) {
        if (Math.abs(e.currentTime - target) > 0.25) e.currentTime = target;
        if (e.paused) e.play().catch(() => {});
      } else {
        if (!e.paused) e.pause();
        if (Math.abs(e.currentTime - target) > 0.5 / p.fps && !e.seeking) e.currentTime = target;
      }
    }
  }

  /** Export: seek every needed video element exactly and wait for the frame. */
  async seek(p: Project, t: number) {
    const jobs: Promise<void>[] = [];
    for (const c of Sources.needed(p, t).values()) {
      if (c.kind !== 'video') continue;
      const e = this.el(c) as HTMLVideoElement | null;
      if (!e) continue;
      const m = mediaOf(p, c);
      const target = clamp(sourceTime(c, t), 0, Math.max(0, (m?.duration ?? 0) - 0.01));
      jobs.push(seekTo(e, target));
    }
    await Promise.all(jobs);
  }

  pauseAll() { for (const e of this.els.values()) e.pause(); }
  dispose() { for (const id of [...this.els.keys()]) this.drop(id); }
}

function seekTo(e: HTMLVideoElement, t: number) {
  return new Promise<void>((res) => {
    const ready = () => e.readyState >= 2;
    if (Math.abs(e.currentTime - t) < 1e-3 && ready() && !e.seeking) return res();
    let done = false;
    const finish = () => { if (done) return; done = true; clearTimeout(to); e.removeEventListener('seeked', on); res(); };
    const on = () => { if (ready()) finish(); else e.addEventListener('canplay', finish, { once: true }); };
    const to = setTimeout(finish, 4000);
    e.addEventListener('seeked', on);
    if (e.readyState === 0) e.addEventListener('loadedmetadata', () => { e.currentTime = t; }, { once: true });
    else e.currentTime = t;
  });
}

interface TextCache { key: string; canvas: HTMLCanvasElement }

export class Compositor {
  gl: WebGLRenderingContext;
  prog: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null> = {};
  tex = new Map<string, WebGLTexture>();
  texSrc = new Map<string, unknown>();
  text = new Map<string, TextCache>();

  constructor(public canvas: HTMLCanvasElement, public sources: Sources) {
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL is not available');
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    this.prog = p;
    gl.useProgram(p);
    for (const n of ['uCrop', 'uSize', 'uScale', 'uRot', 'uOff', 'uRes', 'uTex', 'uTexel', 'uBlur', 'uOpacity', 'uExp', 'uCon', 'uSat', 'uTemp', 'uKey', 'uKeyP', 'uWipe', 'uVig'])
      this.u[n] = gl.getUniformLocation(p, n);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'aP');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  private texture(key: string, src: TexImageSource, always: boolean) {
    const gl = this.gl;
    let t = this.tex.get(key);
    const fresh = !t;
    if (!t) {
      t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      this.tex.set(key, t);
    } else gl.bindTexture(gl.TEXTURE_2D, t);
    if (fresh || always || this.texSrc.get(key) !== src) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      this.texSrc.set(key, src);
    }
    return t;
  }

  private titleCanvas(c: Clip, chars: number) {
    const s = c.text!;
    const shown = s.content.slice(0, Math.round(s.content.length * chars));
    const key = JSON.stringify([shown, s.size, s.color, s.weight, s.box]);
    const hit = this.text.get(c.id);
    if (hit && hit.key === key) return hit.canvas;
    const cv = hit?.canvas ?? document.createElement('canvas');
    const x = cv.getContext('2d')!;
    const font = `${s.weight} ${s.size}px "Segoe UI Variable Display", "Segoe UI", Inter, system-ui, sans-serif`;
    x.font = font;
    const lines = s.content.split('\n');
    const lh = s.size * 1.18, pad = s.box ? s.size * 0.4 : s.size * 0.12;
    const w = Math.max(1, ...lines.map((l) => x.measureText(l).width));
    cv.width = Math.ceil(w + pad * 2); cv.height = Math.ceil(lh * lines.length + pad * 2);
    x.font = font; x.textBaseline = 'middle'; x.textAlign = 'center';
    if (s.box) { x.fillStyle = 'rgba(0,0,0,0.62)'; x.beginPath(); x.roundRect(0, 0, cv.width, cv.height, s.size * 0.2); x.fill(); }
    x.fillStyle = s.color;
    let left = shown.length;
    lines.forEach((l, i) => {
      const part = l.slice(0, Math.max(0, left)); left -= l.length + 1;
      // keep the line's full-width centring while typing
      const full = x.measureText(l).width, cur = x.measureText(part).width;
      x.fillText(part, cv.width / 2 - (full - cur) / 2, pad + lh * (i + 0.5));
    });
    this.text.set(c.id, { key, canvas: cv });
    return cv;
  }

  /** Draw the frame at time t. Returns false if a needed video frame was not ready. */
  render(p: Project, t: number) {
    const gl = this.gl, W = p.width, H = p.height;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    let complete = true;
    for (const L of layersAt(p, t)) {
      const c = L.clip;
      let src: TexImageSource | null = null, sw = 0, sh = 0, always = false, key = c.id;
      let anim = { o: 1, dy: 0, dx: 0, s: 1, chars: 1 };
      if (c.kind === 'video') {
        const e = this.sources.el(c) as HTMLVideoElement | null;
        if (!e || e.readyState < 2 || !e.videoWidth) { complete = false; continue; }
        src = e; sw = e.videoWidth; sh = e.videoHeight; always = true;
      } else if (c.kind === 'image') {
        const r = rt(c.mediaId);
        if (!r?.image) continue;
        src = r.image; sw = r.image.width; sh = r.image.height; key = 'img:' + c.mediaId;
      } else if (c.kind === 'text' && c.text) {
        anim = titleAnim(c, L.t);
        const cv = this.titleCanvas(c, anim.chars);
        src = cv; sw = cv.width; sh = cv.height; always = true;
      }
      if (!src) continue;
      const fitK = c.kind === 'text' ? 1 : Math.min(W / sw, H / sh);
      this.texture(key, src, always);
      const scale = propAt(c, 'scale', L.t) * L.scaleMul * anim.s;
      const x = (propAt(c, 'x', L.t) + L.dx + anim.dx) * W, y = (propAt(c, 'y', L.t) + anim.dy) * H;
      const op = clamp(propAt(c, 'opacity', L.t), 0, 1) * L.opacityMul * anim.o;
      if (op <= 0.001) continue;
      const u = this.u;
      gl.uniform4f(u.uCrop, c.crop.l, c.crop.t, c.crop.r, c.crop.b);
      gl.uniform2f(u.uSize, sw * fitK, sh * fitK);
      gl.uniform1f(u.uScale, scale);
      gl.uniform1f(u.uRot, (propAt(c, 'rotation', L.t) * Math.PI) / 180);
      gl.uniform2f(u.uOff, x, y);
      gl.uniform2f(u.uRes, W, H);
      gl.uniform1i(u.uTex, 0);
      gl.uniform2f(u.uTexel, 1 / Math.max(1, sw * fitK * scale), 1 / Math.max(1, sh * fitK * scale));
      gl.uniform1f(u.uBlur, c.blur);
      gl.uniform1f(u.uOpacity, op);
      gl.uniform1f(u.uExp, c.color.exposure);
      gl.uniform1f(u.uCon, c.color.contrast);
      gl.uniform1f(u.uSat, c.color.saturation);
      gl.uniform1f(u.uTemp, c.color.temperature);
      gl.uniform4f(u.uKey, c.chroma.color[0], c.chroma.color[1], c.chroma.color[2], c.chroma.on ? 1 : 0);
      gl.uniform2f(u.uKeyP, c.chroma.similarity, c.chroma.smoothness);
      gl.uniform1f(u.uWipe, L.wipe);
      gl.uniform1f(u.uVig, c.vignette ?? 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    return complete;
  }

  dispose() {
    for (const t of this.tex.values()) this.gl.deleteTexture(t);
    this.tex.clear(); this.texSrc.clear(); this.text.clear();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
