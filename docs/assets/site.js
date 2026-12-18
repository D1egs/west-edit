// West Edit site. No libraries.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* Nav background once scrolled */
const nav = document.querySelector('.nav');
const onScroll = () => nav.classList.toggle('scrolled', scrollY > 8);
addEventListener('scroll', onScroll, { passive: true }); onScroll();

/* Reveal on scroll */
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('on'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

/* Hero: a halftone of a photo, made of dots, that you liquify with the cursor.
   Push it around and it slowly heals, like the Liquify tool's reconstruct. */
(() => {
  const cv = document.getElementById('field'); if (!cv) return;
  const ctx = cv.getContext('2d');
  const S = 13;                     // dot pitch, CSS px
  let W = 0, H = 0, cols = 0, rows = 0, dpr = 1;
  let bx, by, dx, dy, size;         // base position, displacement, dot radius
  let lum = null, born = performance.now(), visible = true, raf = 0;
  const ptr = { x: -1e4, y: -1e4, vx: 0, vy: 0, last: 0, inside: false };

  const photo = new Image();
  photo.src = 'assets/photo.jpg';
  photo.onload = () => { sample(); kick(); };

  function sample() {
    if (!photo.complete || !cols) return;
    const c = document.createElement('canvas'); c.width = cols; c.height = rows;
    const g = c.getContext('2d', { willReadFrequently: true });
    const k = Math.max(cols / photo.width, rows / photo.height);   // cover
    const w = photo.width * k, h = photo.height * k;
    g.drawImage(photo, (cols - w) / 2, (rows - h) / 2 - rows * 0.06, w, h);
    const d = g.getImageData(0, 0, cols, rows).data;
    lum = new Float32Array(cols * rows);
    let lo = 1, hi = 0;
    for (let i = 0; i < lum.length; i++) { const l = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.55 + d[i * 4 + 2] * 0.15) / 255; lum[i] = l; lo = Math.min(lo, l); hi = Math.max(hi, l); }
    for (let i = 0; i < lum.length; i++) lum[i] = Math.pow((lum[i] - lo) / (hi - lo || 1), 1.5); // stretch so the scene reads
  }

  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    cols = Math.ceil(W / S) + 1; rows = Math.ceil(H / S) + 1;
    const n = cols * rows;
    bx = new Float32Array(n); by = new Float32Array(n); dx = new Float32Array(n); dy = new Float32Array(n); size = new Float32Array(n);
    for (let j = 0, i = 0; j < rows; j++) for (let k = 0; k < cols; k++, i++) { bx[i] = k * S + (j & 1 ? S / 2 : 0); by[i] = j * S; }
    sample(); kick();
  }

  function push(x, y, vx, vy) {
    const R = 120, R2 = R * R, sig = 2 * (R * 0.45) ** 2;
    const k0 = Math.max(0, Math.floor((x - R) / S) - 1), k1 = Math.min(cols - 1, Math.ceil((x + R) / S) + 1);
    const j0 = Math.max(0, Math.floor((y - R) / S) - 1), j1 = Math.min(rows - 1, Math.ceil((y + R) / S) + 1);
    for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
      const i = j * cols + k, px = bx[i] + dx[i] - x, py = by[i] + dy[i] - y, d2 = px * px + py * py;
      if (d2 > R2) continue;
      const w = Math.exp(-d2 / sig) * 0.55;
      dx[i] = clamp(dx[i] + vx * w, -110, 110); dy[i] = clamp(dy[i] + vy * w, -110, 110);
    }
  }

  let energy = 1, idle = 0;
  function frame(t) {
    raf = 0;
    if (!visible || !lum) return;
    const intro = calm ? 1 : clamp((t - born) / 1400, 0, 1);
    // autopilot brush while nobody is touching it, so it looks alive
    if (!calm && intro === 1 && t - ptr.last > 3500) {
      idle += 1 / 60;
      const ax = W * (0.5 + 0.36 * Math.sin(idle * 0.33)), ay = H * (0.62 + 0.22 * Math.sin(idle * 0.51 + 1));
      const px = W * (0.5 + 0.36 * Math.sin((idle - 1 / 60) * 0.33)), py = H * (0.62 + 0.22 * Math.sin((idle - 1 / 60) * 0.51 + 1));
      push(ax, ay, (ax - px) * 0.9, (ay - py) * 0.9);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    const cx = W / 2, cy = H * 0.42, maxR = Math.hypot(W, H) * 0.6;
    let e = 0;
    ctx.beginPath();
    for (let i = 0; i < lum.length; i++) {
      const ddx = dx[i] *= 0.965, ddy = dy[i] *= 0.965;
      const m = Math.abs(ddx) + Math.abs(ddy); e += m;
      let r = 0.25 + lum[i] * 3.6 + Math.min(1.2, m * 0.03);
      if (intro < 1) { // dots grow outward from the centre on load
        const d = Math.hypot(bx[i] - cx, by[i] - cy) / maxR;
        r *= clamp((intro * 1.35 - d) * 4, 0, 1);
      }
      if (r < 0.3) continue;
      const x = bx[i] + ddx, y = by[i] + ddy;
      ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.2832);
    }
    ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
    energy = e;
    if (!calm && (intro < 1 || energy > 2 || t - ptr.last > 3500)) kick();
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  const hero = cv.parentElement;
  hero.addEventListener('pointermove', (ev) => {
    const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    if (ptr.inside && !calm) push(x, y, x - ptr.x, y - ptr.y);
    ptr.x = x; ptr.y = y; ptr.inside = true; ptr.last = performance.now(); kick();
  });
  hero.addEventListener('pointerleave', () => { ptr.inside = false; });
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) kick(); }).observe(cv);
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; if (visible) kick(); });
  new ResizeObserver(resize).observe(cv);
})();

/* Run a loop only while its element is on screen (and the tab is visible). */
function whenVisible(el, onChange) {
  let vis = false;
  new IntersectionObserver(([e]) => { vis = e.isIntersecting; onChange(vis && !document.hidden); }, { rootMargin: '80px' }).observe(el);
  document.addEventListener('visibilitychange', () => onChange(vis && !document.hidden));
}
const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const photoP = loadImg('assets/photo.jpg');
const ease = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const toast = (() => { const el = document.querySelector('.toast'); let t = 0; return (msg) => { el.textContent = msg; el.classList.add('on'); clearTimeout(t); t = setTimeout(() => el.classList.remove('on'), 2800); }; })();

/* Cards you can pick up. Same spring as the app's drag preview: it hangs from where
   you grabbed it, swings with your movement, and jiggles home. Each card runs its
   tool's effect while held and again on release. */
(() => {
  const cards = [...document.querySelectorAll('#tools .card')];
  const warpMap = document.querySelector('#warp feDisplacementMap');
  const NS = 'http://www.w3.org/2000/svg';

  // Face outlines: two shapes with the same number of points, morphed by the drag.
  const faceA = [[48,4],[66,8],[76,24],[74,42],[62,56],[48,60],[34,56],[22,42],[20,24],[30,8]];
  const faceB = [[48,6],[70,10],[84,26],[78,40],[60,52],[48,58],[36,52],[18,40],[12,26],[26,10]];
  const facePath = (t) => {
    const p = faceA.map((a, i) => [a[0] + (faceB[i][0] - a[0]) * t, a[1] + (faceB[i][1] - a[1]) * t]);
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(p[p.length - 1], p[0]), d = `M${m[0]},${m[1]}`;
    for (let i = 0; i < p.length; i++) { const n = mid(p[i], p[(i + 1) % p.length]); d += ` Q${p[i][0]},${p[i][1]} ${n[0]},${n[1]}`; }
    return d + 'Z';
  };

  const fx = [
    { // Liquify: displacement warp scaled by drag speed
      held(c, s, sp) { c.warp = Math.max(c.warp * 0.85, Math.min(60, sp * 2.2)); },
      drop(c) { c.warp = Math.max(c.warp, 26); },
      tick(c) { c.warp *= c.s.held ? 1 : 0.9; const on = c.warp > 0.4; c.el.classList.toggle('warping', on); if (on) warpMap.setAttribute('scale', c.warp.toFixed(1)); return on; },
    },
    { // Face reshape: outline morphs between two shapes
      init(c) { c.fxEl.innerHTML = `<svg viewBox="0 0 96 64"><path d="${facePath(0)}"/><circle cx="38" cy="26" r="2"/><circle cx="58" cy="26" r="2"/><circle cx="48" cy="38" r="1.6"/></svg>`; c.path = c.fxEl.querySelector('path'); c.m = 0; c.mv = 0; c.mt = 0; },
      held(c, s) { c.mt = clamp(Math.hypot(s.x, s.y) / 120, 0, 1); }, drop(c) { c.mt = 0; },
      tick(c) { const d = c.mt - c.m; c.mv = (c.mv + d * 0.2) * 0.72; c.m += c.mv; c.path.setAttribute('d', facePath(clamp(c.m, -0.3, 1.3))); return Math.abs(d) + Math.abs(c.mv) > 0.002; },
    },
    { // Healing: spots appear while held, fade out one by one on release
      init(c) { const pts = [[10,12,8],[40,6,6],[64,22,9],[28,34,7],[78,44,6],[52,46,8]]; c.fxEl.innerHTML = pts.map(([x, y, sz]) => `<i style="left:${x}px;top:${y}px;--s:${sz}px"></i>`).join(''); c.spots = [...c.fxEl.children]; },
      grab(c) { c.spots.forEach((sp, i) => { sp.className = ''; setTimeout(() => c.s.held && sp.classList.add('on'), 60 + i * 70); }); },
      drop(c) { c.spots.forEach((sp, i) => setTimeout(() => { if (sp.classList.contains('on')) sp.classList.add('gone'); }, 120 + i * 110)); },
    },
    { // Layers: three sheets fan apart with the drag, then stack back
      init(c) { c.fxEl.innerHTML = '<span></span><span></span><span></span>'; c.sheets = [...c.fxEl.children]; },
      tick(c) { const s = c.s, f = clamp(Math.hypot(s.x, s.y) / 90, 0, 1.4) + clamp(Math.abs(s.vx) / 30, 0, 0.4), dir = s.x < 0 ? -1 : 1;
        c.sheets.forEach((el, i) => { const k = i - 1; el.style.transform = `translate(${k * f * 18 * dir}px,${-k * f * 6}px) rotate(${k * f * 14 * dir}deg)`; });
        return false; },
    },
    { // Selections: marching ants around the card
      init(c) { const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'ants'); svg.setAttribute('aria-hidden', 'true');
        svg.innerHTML = '<rect class="b" x="7" y="7" rx="11"/><rect x="7" y="7" rx="11"/>'; c.el.append(svg); c.rects = [...svg.children]; c.off = 0; c.ants = 0; },
      grab(c) { const w = c.el.offsetWidth, h = c.el.offsetHeight; c.rects.forEach((r) => { r.setAttribute('width', w - 14); r.setAttribute('height', h - 14); r.style.opacity = 1; }); c.ants = 1; },
      drop(c) { c.ants = 2; c.antsEnd = performance.now() + 900; },
      tick(c) { if (!c.ants) return false; c.off -= 0.6; c.rects[1].style.strokeDashoffset = c.off; c.rects[0].style.strokeDashoffset = c.off + 6.5;
        if (c.ants === 2 && performance.now() > c.antsEnd) { c.rects.forEach((r) => { r.style.opacity = 0; }); c.ants = 0; } return !!c.ants; },
    },
    { // Assistant: typed prompt turns into a small drawing
      init(c) { c.fxEl.classList.add('fx-ai'); c.fxEl.innerHTML = '<div class="pr"></div><svg viewBox="0 0 70 44"><circle cx="52" cy="14" r="8"/><path d="M4 40h62"/><path d="M24 40V12a4 4 0 0 1 8 0v28"/><path d="M24 26h-5a3 3 0 0 1-3-3v-6"/><path d="M32 22h5a3 3 0 0 0 3-3v-5"/></svg>';
        c.pr = c.fxEl.querySelector('.pr'); c.parts = [...c.fxEl.querySelectorAll('svg circle, svg path')]; c.pr.style.opacity = 0;
        c.parts.forEach((p) => { const L = Math.ceil(p.getTotalLength()) + 1; p.style.strokeDasharray = L; p.style.strokeDashoffset = 0; p.dataset.l = L; }); c.txt = 'draw a cactus at sundown'; },
      grab(c) { c.t0 = performance.now(); c.pr.textContent = ''; c.pr.style.opacity = 1; c.pr.style.transform = ''; c.parts.forEach((p) => { p.style.transition = 'stroke-dashoffset .2s'; p.style.strokeDashoffset = p.dataset.l; }); },
      drop(c) { c.pr.textContent = c.txt; c.pr.style.opacity = 0; c.pr.style.transform = 'translateY(-6px) scale(.96)';
        c.parts.forEach((p, i) => { p.style.transition = `stroke-dashoffset .7s ${0.15 + i * 0.12}s cubic-bezier(.16,1,.3,1)`; p.style.strokeDashoffset = 0; }); },
      tick(c) { if (!c.s.held) return false; const n = Math.min(c.txt.length, Math.floor((performance.now() - c.t0) / 45)); c.pr.textContent = c.txt.slice(0, n); return true; },
    },
  ];

  cards.forEach((el, i) => {
    const tilt = parseFloat(getComputedStyle(el).getPropertyValue('--tilt')) || 0;
    const s = { x: 0, y: 0, vx: 0, vy: 0, r: tilt, vr: 0, sc: 1, vs: 0, tx: 0, ty: 0, held: false, ox: 0, oy: 0 };
    const f = fx[i] || {};
    const c = { el, s, warp: 0 };
    c.fxEl = document.createElement('div'); c.fxEl.className = 'fx fx-' + ['liquify', 'face', 'heal', 'layers', 'select', 'ai'][i]; c.fxEl.setAttribute('aria-hidden', 'true');
    el.append(c.fxEl); f.init?.(c);
    let raf = 0, start = { x: 0, y: 0 }, lastMove = { x: 0, y: 0, t: 0 }, speed = 0;
    const step = () => {
      s.vx = (s.vx + (s.tx - s.x) * (s.held ? 0.24 : 0.12)) * (s.held ? 0.7 : 0.78);
      s.vy = (s.vy + (s.ty - s.y) * (s.held ? 0.24 : 0.12)) * (s.held ? 0.7 : 0.78);
      s.x += s.vx; s.y += s.vy;
      const swing = (s.held ? tilt * 0.3 : tilt) + clamp(-s.vx * 1.4, -24, 24);
      s.vr = (s.vr + (swing - s.r) * 0.18) * 0.8; s.r += s.vr;
      s.vs = (s.vs + ((s.held ? 1.05 : 1) - s.sc) * 0.25) * 0.68; s.sc += s.vs;
      const sp = Math.min(0.06, Math.hypot(s.vx, s.vy) * 0.003);
      el.style.transformOrigin = `${s.ox}px ${s.oy}px`;
      el.style.transform = `translate(${s.x}px,${s.y}px) rotate(${s.r}deg) scale(${s.sc * (1 + sp)},${s.sc / (1 + sp)})`;
      speed *= 0.9;
      if (s.held) f.held?.(c, s, speed);
      const busy = f.tick?.(c);
      const still = !s.held && Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(s.r - tilt) + Math.abs(s.vr) < 0.05;
      if (still && !busy) { el.style.transform = ''; el.classList.remove('held'); raf = 0; } else raf = requestAnimationFrame(step);
    };
    el.addEventListener('pointerdown', (e) => {
      if (calm || e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      const r = el.getBoundingClientRect();
      s.ox = e.clientX - r.left - s.x; s.oy = e.clientY - r.top - s.y;
      start = { x: e.clientX - s.x, y: e.clientY - s.y }; lastMove = { x: e.clientX, y: e.clientY, t: performance.now() };
      s.held = true; s.sc = 0.97; el.classList.add('held');
      f.grab?.(c);
      if (!raf) raf = requestAnimationFrame(step);
    });
    el.addEventListener('pointermove', (e) => {
      if (!s.held) return;
      s.tx = e.clientX - start.x; s.ty = e.clientY - start.y;
      const now = performance.now(), dt = Math.max(8, now - lastMove.t);
      speed = Math.max(speed, Math.hypot(e.clientX - lastMove.x, e.clientY - lastMove.y) / dt * 16);
      lastMove = { x: e.clientX, y: e.clientY, t: now };
    });
    const drop = () => { if (!s.held) return; s.held = false; s.tx = 0; s.ty = 0; f.drop?.(c); if (!raf) raf = requestAnimationFrame(step); };
    el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop); el.addEventListener('lostpointercapture', drop);
  });
})();

/* Rust engine, compiled to WebAssembly: the same file the desktop app ships. */
const engine = (async () => {
  if (!window.WebAssembly) return null;
  const { instance } = await WebAssembly.instantiate(await (await fetch('assets/engine.wasm')).arrayBuffer(), {});
  const ex = instance.exports, mem = () => new Uint8Array(ex.memory.buffer);
  const put = (d, n) => { const p = ex.alloc(n); if (d) mem().set(d, p); return p; };
  return {
    adjust(px, w, h, a) {
      const vals = [a.exposure || 0, a.brightness || 0, a.contrast || 0, a.saturation || 0, a.vibrance || 0, a.hue || 0, a.temperature || 0, a.tint || 0, a.vignette || 0, a.grain || 0, 0, 255, 1];
      const ap = ex.alloc(52); new Float32Array(ex.memory.buffer, ap, 13).set(vals);
      const pp = put(px, px.length);
      ex.adjust(pp, w, h, ap, 0, 0);
      px.set(mem().subarray(pp, pp + px.length)); ex.dealloc(pp, px.length); ex.dealloc(ap, 52);
    },
    gaussian(px, w, h, sigma) { const pp = put(px, px.length); ex.gaussian(pp, w, h, sigma, 0); px.set(mem().subarray(pp, pp + px.length)); ex.dealloc(pp, px.length); },
    liquify(src, w, h) {
      const p = put(src, src.length); let hd = ex.liq_new(p, w, h); ex.dealloc(p, src.length);
      return {
        dab(cx, cy, vx, vy, mode, size, hard, str) {
          if (!ex.liq_dab(hd, cx, cy, vx, vy, mode, size, hard, str)) return null;
          const [x, y, bw, bh] = new Uint32Array(ex.memory.buffer, ex.liq_bbox(hd), 4);
          const rp = ex.liq_region(hd);
          return { x, y, w: bw, h: bh, data: new Uint8ClampedArray(ex.memory.buffer.slice(rp, rp + bw * bh * 4)) };
        },
        dispose() { if (hd) ex.liq_free(hd); hd = 0; },
      };
    },
  };
})().catch(() => null);

/* Mini editor on the hero photo */
(async () => {
  const cv = document.getElementById('ed'); if (!cv) return;
  const stage = cv.parentElement, ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
  const badge = stage.querySelector('.ed-engine'), split = stage.querySelector('.split'), knob = split.querySelector('.knob');
  const cursor = document.createElement('div'); cursor.className = 'ed-cursor'; stage.append(cursor);
  const img = await photoP;
  const base = document.createElement('canvas'); base.width = W; base.height = H;
  const bctx = base.getContext('2d', { willReadFrequently: true }); bctx.drawImage(img, 0, 0, W, H);
  const orig = bctx.getImageData(0, 0, W, H);
  const origC = document.createElement('canvas'); origC.width = W; origC.height = H; origC.getContext('2d').putImageData(orig, 0, 0);
  const paint = document.createElement('canvas'); paint.width = W; paint.height = H; const pctx = paint.getContext('2d');
  const eng = await engine;
  badge.textContent = eng ? 'Rust engine · WebAssembly' : 'Canvas preview'; badge.classList.toggle('ok', !!eng);
  if (!eng) cv.closest('.ed').querySelectorAll('[data-tool=liquify],[data-tool=twirl]').forEach((b) => { b.disabled = true; });
  let liq = eng ? eng.liquify(orig.data, W, H) : null;
  const warped = new ImageData(new Uint8ClampedArray(orig.data), W, H);
  const LOOKS = {
    none: null,
    golden: { exposure: 0.15, contrast: 12, saturation: 22, vibrance: 20, temperature: 55, tint: 8, vignette: -25 },
    noir: { contrast: 45, saturation: -100, vignette: -45, grain: 18, exposure: -0.05 },
    dust: { contrast: -12, saturation: -35, temperature: 45, brightness: 6, grain: 22, vignette: -20 },
    frost: { exposure: 0.1, saturation: -25, temperature: -60, tint: -6, contrast: 8 },
    soft: { blur: 1.6, brightness: 8, contrast: -8, vignette: -15 },
  };
  const CSSF = { golden: 'sepia(.35) saturate(1.5) brightness(1.08)', noir: 'grayscale(1) contrast(1.35)', dust: 'sepia(.6) contrast(.9) brightness(1.05)', frost: 'hue-rotate(-12deg) saturate(.7) brightness(1.1)', soft: 'blur(1px) brightness(1.05)' };
  let tool = eng ? 'liquify' : 'brush', look = 'none', color = '#f4e9d8', size = 70, comparing = false, splitX = 0.5, raf = 0, refilter = true;
  const out = new ImageData(W, H), tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; const tctx = tmp.getContext('2d');
  const render = () => {
    raf = 0;
    if (refilter) {
      out.data.set(warped.data);
      const a = LOOKS[look];
      if (a && eng) { if (a.blur) eng.gaussian(out.data, W, H, a.blur); eng.adjust(out.data, W, H, a); }
      tctx.putImageData(out, 0, 0); refilter = false;
    }
    ctx.filter = !eng && look !== 'none' ? CSSF[look] : 'none';
    ctx.drawImage(tmp, 0, 0); ctx.filter = 'none';
    ctx.drawImage(paint, 0, 0);
    if (comparing) { const sw = Math.round(W * splitX); if (sw > 0) ctx.drawImage(origC, 0, 0, sw, H, 0, 0, sw, H); }
  };
  const redraw = (re) => { if (re) refilter = true; if (!raf) raf = requestAnimationFrame(render); };
  redraw(true);

  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H, k: W / r.width }; };
  const MODES = { liquify: 0, twirl: 4, restore: 6 };
  let last = null, held = false, spin = 0;
  const write = (r) => { for (let row = 0; row < r.h; row++) warped.data.set(r.data.subarray(row * r.w * 4, (row + 1) * r.w * 4), ((r.y + row) * W + r.x) * 4); };
  const stroke = (p) => {
    const prev = last || p; last = p;
    if (tool === 'brush') {
      pctx.strokeStyle = color; pctx.lineCap = pctx.lineJoin = 'round'; pctx.lineWidth = size * 0.22; pctx.globalAlpha = 0.9;
      pctx.beginPath(); pctx.moveTo(prev.x, prev.y); pctx.lineTo(p.x + 0.01, p.y); pctx.stroke(); redraw(false); return;
    }
    if (tool === 'restore') { pctx.save(); pctx.globalCompositeOperation = 'destination-out'; pctx.beginPath(); pctx.arc(p.x, p.y, size / 2, 0, 7); pctx.fill(); pctx.restore(); }
    if (!liq) { redraw(false); return; }
    const n = Math.max(1, Math.ceil(Math.hypot(p.x - prev.x, p.y - prev.y) / 6));
    for (let i = 1; i <= n; i++) {
      const x = prev.x + (p.x - prev.x) * i / n, y = prev.y + (p.y - prev.y) * i / n;
      const r = liq.dab(x, y, (p.x - prev.x) / n, (p.y - prev.y) / n, MODES[tool], size, 0.35, tool === 'twirl' ? 0.2 : tool === 'restore' ? 0.5 : 0.8);
      if (r) write(r);
    }
    redraw(true);
  };
  // Twirl and restore keep working while the pointer is held still, like the app.
  const hold = () => { spin = 0; if (!held || !last || !['twirl', 'restore'].includes(tool)) return; const p = last; last = p; stroke(p); spin = requestAnimationFrame(hold); };
  cv.addEventListener('pointerdown', (e) => { if (comparing) return; cv.setPointerCapture(e.pointerId); held = true; last = null; stroke(pos(e)); if (!spin) spin = requestAnimationFrame(hold); });
  cv.addEventListener('pointermove', (e) => {
    const r = cv.getBoundingClientRect(), p = pos(e);
    cursor.style.width = cursor.style.height = `${(tool === 'brush' ? size * 0.22 : size) / p.k}px`;
    cursor.style.left = `${e.clientX - r.left}px`; cursor.style.top = `${e.clientY - r.top}px`; cursor.style.opacity = comparing || e.pointerType === 'touch' ? 0 : 1;
    if (held) stroke(p);
  });
  const up = () => { held = false; last = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', () => { cursor.style.opacity = 0; });

  const root = stage.closest('.ed');
  const radio = (sel, fn) => { const bs = root.querySelectorAll(sel); bs.forEach((b) => b.addEventListener('click', () => { bs.forEach((x) => x.setAttribute('aria-checked', x === b)); fn(b); })); };
  radio('.seg button', (b) => { tool = b.dataset.tool; });
  radio('.looks button', (b) => { look = b.dataset.look; redraw(true); });
  if (!eng) root.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-checked', x.dataset.tool === 'brush'));
  root.querySelectorAll('.swatches button').forEach((b) => b.addEventListener('click', () => {
    root.querySelectorAll('.swatches button').forEach((x) => x.setAttribute('aria-pressed', x === b)); color = getComputedStyle(b).getPropertyValue('--c').trim();
    tool = 'brush'; root.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-checked', x.dataset.tool === 'brush'));
  }));
  root.querySelector('.size input').addEventListener('input', (e) => { size = +e.target.value; });
  const cmp = root.querySelector('[data-act=compare]');
  const setSplit = (v) => { splitX = clamp(v, 0, 1); split.style.setProperty('--split', `${splitX * 100}%`); knob.setAttribute('aria-valuenow', Math.round(splitX * 100)); redraw(false); };
  cmp.addEventListener('click', () => { comparing = !comparing; cmp.setAttribute('aria-pressed', comparing); split.hidden = !comparing; setSplit(0.5); });
  split.addEventListener('pointerdown', (e) => { split.setPointerCapture(e.pointerId); const r = split.getBoundingClientRect(); setSplit((e.clientX - r.left) / r.width); });
  split.addEventListener('pointermove', (e) => { if (e.buttons) { const r = split.getBoundingClientRect(); setSplit((e.clientX - r.left) / r.width); } });
  knob.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') setSplit(splitX - 0.05); if (e.key === 'ArrowRight') setSplit(splitX + 0.05); });
  root.querySelector('[data-act=reset]').addEventListener('click', () => {
    warped.data.set(orig.data); pctx.clearRect(0, 0, W, H);
    if (eng) { liq.dispose(); liq = eng.liquify(orig.data, W, H); }
    redraw(true);
  });
})();

/* Workspaces: Image (layers), GIF (frames), Video (timeline) */
(async () => {
  const tabs = [...document.querySelectorAll('.ws-tabs [role=tab]')]; if (!tabs.length) return;
  const ink = document.querySelector('.ws-ink');
  const img = await photoP, alt = await loadImg('assets/editor.jpg');
  const cover = (g, im, w, h, z = 1, ox = 0, oy = 0) => { const k = Math.max(w / im.width, h / im.height) * z, dw = im.width * k, dh = im.height * k; g.drawImage(im, (w - dw) / 2 + ox, (h - dh) / 2 + oy, dw, dh); };
  const title = (g, w, h, text, a, y = 0.5, sz = 64) => { if (a <= 0) return; g.save(); g.globalAlpha = a; g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `${sz}px Rye, Georgia, serif`; g.shadowColor = 'rgb(0 0 0/.6)'; g.shadowBlur = 20; g.fillText(text, w / 2, h * y); g.restore(); };
  const loops = {};

  // Image: toggle layers
  const ic = document.getElementById('ws-img'), ig = ic.getContext('2d'), on = { title: true, grade: true, vignette: true };
  const drawImgWs = () => {
    const { width: w, height: h } = ic; cover(ig, img, w, h);
    if (on.grade) { ig.globalCompositeOperation = 'soft-light'; ig.fillStyle = '#ff8a3d'; ig.globalAlpha = 0.55; ig.fillRect(0, 0, w, h); ig.globalAlpha = 1; ig.globalCompositeOperation = 'source-over'; }
    if (on.vignette) { const gr = ig.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.7); gr.addColorStop(0, 'rgb(0 0 0/0)'); gr.addColorStop(1, 'rgb(0 0 0/.75)'); ig.fillStyle = gr; ig.fillRect(0, 0, w, h); }
    if (on.title) title(ig, w, h, 'High Country', 1, 0.56, 54);
  };
  drawImgWs(); document.fonts.ready.then(drawImgWs);
  document.querySelectorAll('.layers button[data-layer]:not(:disabled)').forEach((b) => b.addEventListener('click', () => { on[b.dataset.layer] = !on[b.dataset.layer]; b.setAttribute('aria-pressed', on[b.dataset.layer]); drawImgWs(); }));

  // GIF: frames built from the photo (a slow push-in while the light goes from day to dusk)
  const gc = document.getElementById('ws-gif'), gg = gc.getContext('2d'), N = 12, frames = [], use = Array(N).fill(true);
  const strip = document.getElementById('frames'), badge = document.getElementById('gif-badge'), fpsIn = document.getElementById('gif-fps');
  const label = () => { badge.textContent = `${use.filter(Boolean).length} frames · ${fpsIn.value} fps`; };
  for (let i = 0; i < N; i++) {
    const f = document.createElement('canvas'); f.width = 640; f.height = 400; const g = f.getContext('2d'), t = i / N, s = Math.sin(t * Math.PI * 2);
    g.filter = `sepia(${0.15 + 0.35 * (1 - s) / 2}) saturate(${1.1 + 0.3 * s}) brightness(${1 + 0.08 * s})`;
    cover(g, img, 640, 400, 1.08 + 0.06 * s, 24 * Math.cos(t * Math.PI * 2), 0); g.filter = 'none';
    g.globalCompositeOperation = 'soft-light'; g.fillStyle = `rgb(255 150 70/${0.35 * (1 - s) / 2})`; g.fillRect(0, 0, 640, 400);
    frames.push(f);
    const b = document.createElement('button'); b.setAttribute('aria-pressed', 'true'); b.setAttribute('aria-label', `Frame ${i + 1}`);
    const th = document.createElement('canvas'); th.width = 96; th.height = 60; th.getContext('2d').drawImage(f, 0, 0, 96, 60); b.append(th); strip.append(b);
    b.addEventListener('click', () => { if (use.filter(Boolean).length === 1 && use[i]) return; use[i] = !use[i]; b.setAttribute('aria-pressed', use[i]); label(); });
  }
  fpsIn.addEventListener('input', label);
  let gi = 0, gl = 0;
  const gifTick = (t) => {
    loops.gif = requestAnimationFrame(gifTick);
    if (t - gl < 1000 / fpsIn.value) return; gl = t;
    do gi = (gi + 1) % N; while (!use[gi]);
    gg.drawImage(frames[gi], 0, 0); strip.querySelectorAll('button').forEach((b, k) => b.classList.toggle('now', k === gi));
  };
  gg.drawImage(frames[0], 0, 0);

  // Video: scrub a timeline of two clips that cross-fade, with a title and a credit
  const vc = document.getElementById('ws-vid'), vg = vc.getContext('2d'), tl = document.getElementById('tl'), ph = document.getElementById('ph'), tm = document.getElementById('vid-time'), play = document.getElementById('vid-play');
  const D = 8; let vt = 0, playing = false, vlast = 0;
  const wave = document.getElementById('wave'); for (let i = 0; i < 90; i++) { const x = document.createElement('i'); x.style.height = `${18 + 70 * Math.abs(Math.sin(i * 0.37) * Math.cos(i * 0.11))}%`; wave.append(x); }
  const drawVid = () => {
    const w = 640, h = 400, a1 = 0.56 * D, b0 = 0.44 * D, fade = clamp((vt - b0) / (a1 - b0), 0, 1);
    vg.globalAlpha = 1; vg.fillStyle = '#000'; vg.fillRect(0, 0, w, h);
    if (fade < 1) cover(vg, img, w, h, 1 + vt / D * 0.25, -vt * 6, 0);
    if (fade > 0) { vg.globalAlpha = fade; cover(vg, alt, w, h, 1.15 - Math.max(0, vt - b0) / D * 0.15, 0, 0); vg.globalAlpha = 1; }
    const tIn = (s, e) => clamp(Math.min((vt - s * D) / 0.4, (e * D - vt) / 0.4), 0, 1);
    title(vg, w, h, 'West Edit', tIn(0.08, 0.4), 0.55, 62);
    title(vg, w, h, 'cut in a 1.6 MB app', tIn(0.62, 0.92), 0.88, 26);
    ph.style.setProperty('--x', `${vt / D * (tl.clientWidth - 60)}px`);
    tm.textContent = `00:0${Math.floor(vt)}.${Math.floor(vt * 10) % 10}`;
    tl.setAttribute('aria-valuenow', vt.toFixed(1));
  };
  const setPlay = (p) => { playing = p; vlast = 0; play.setAttribute('aria-pressed', p); play.textContent = p ? 'Pause' : 'Play'; };
  const scrub = (e) => { const r = tl.getBoundingClientRect(); vt = clamp((e.clientX - r.left - 48) / (r.width - 60), 0, 1) * D; drawVid(); };
  tl.addEventListener('pointerdown', (e) => { tl.setPointerCapture(e.pointerId); setPlay(false); scrub(e); });
  tl.addEventListener('pointermove', (e) => { if (e.buttons) scrub(e); });
  tl.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { setPlay(false); vt = clamp(vt + (e.key === 'ArrowRight' ? 0.25 : -0.25), 0, D); drawVid(); e.preventDefault(); } });
  const vidTick = (t) => { loops.vid = requestAnimationFrame(vidTick); if (!playing) return; vt = (vt + Math.min(0.05, (t - (vlast || t)) / 1000)) % D; vlast = t; drawVid(); };
  play.addEventListener('click', () => setPlay(!playing));
  drawVid(); document.fonts.ready.then(drawVid); new ResizeObserver(drawVid).observe(tl);

  // Tabs
  let cur = 0, shown = false;
  const run = () => {
    cancelAnimationFrame(loops.gif); cancelAnimationFrame(loops.vid);
    if (!shown) return;
    if (cur === 1 && !calm) loops.gif = requestAnimationFrame(gifTick);
    if (cur === 2) loops.vid = requestAnimationFrame(vidTick);
  };
  const select = (i, focus) => {
    cur = i; tabs.forEach((t, k) => { t.setAttribute('aria-selected', k === i); t.tabIndex = k === i ? 0 : -1; document.getElementById(t.getAttribute('aria-controls')).hidden = k !== i; });
    ink.style.transform = `translateX(${i * 100}%)`; if (focus) tabs[i].focus();
    if (i === 2) { setPlay(!calm); drawVid(); }
    run();
  };
  tabs.forEach((t, i) => { t.addEventListener('click', () => select(i)); t.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') select((i + 1) % 3, true); if (e.key === 'ArrowLeft') select((i + 2) % 3, true); }); });
  whenVisible(document.querySelector('.ws'), (v) => { shown = v; run(); });
})();

/* Scroll story: select > reshape > filter > text > export */
(async () => {
  const sec = document.getElementById('story'), cv = sec?.querySelector('canvas'); if (!cv) return;
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, img = await photoP;
  const stageEl = sec.querySelector('.story-stage'), file = sec.querySelector('.file'), steps = [...sec.querySelectorAll('.steps li')], bar = sec.querySelector('.story-bar');
  const src = document.createElement('canvas'); src.width = W; src.height = H; src.getContext('2d').drawImage(img, 0, 0, W, H);
  const warped = document.createElement('canvas'); warped.width = W; warped.height = H; const wg = warped.getContext('2d');
  // Selection: a loose lasso around the main peak
  const sel = [[0.24,0.62],[0.33,0.42],[0.42,0.24],[0.5,0.14],[0.58,0.22],[0.68,0.4],[0.78,0.6],[0.62,0.7],[0.4,0.7]].map(([x, y]) => [x * W, y * H]);
  const path = () => { sel.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  let lastWarp = -1, raf = 0, dash = 0;
  const draw = () => {
    raf = 0;
    const r = sec.getBoundingClientRect(), p = calm ? 1 : clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1);
    const ph = p * 5, step = Math.min(4, Math.floor(ph)), t = (k) => ease(ph - k);
    steps.forEach((li, i) => li.classList.toggle('on', i === step));
    bar.style.setProperty('--p', `${p * 100}%`);
    // reshape: lift the peak with a smooth vertical bulge, drawn in strips
    const wv = t(1);
    if (Math.abs(wv - lastWarp) > 0.002) {
      lastWarp = wv; wg.clearRect(0, 0, W, H);
      const cx = 0.5 * W, cy = 0.36 * H + 40, R = 0.3 * W;
      for (let x = 0; x < W; x += 3) {
        const lift = 60 * wv * Math.exp(-(((x - cx) / R) ** 2) * 2);
        wg.drawImage(src, x, 0, 3, cy, x, 0, 3, cy - lift);
        wg.drawImage(src, x, cy, 3, H - cy, x, cy - lift, 3, H - cy + lift);
      }
    }
    // filter: a warm dusty grade fades in
    const f = t(2);
    g.filter = f ? `sepia(${0.45 * f}) saturate(${1 + 0.35 * f}) contrast(${1 + 0.12 * f}) brightness(${1 - 0.04 * f})` : 'none';
    g.drawImage(warped, 0, 0); g.filter = 'none';
    if (f) { const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.7); vg.addColorStop(0, 'rgb(0 0 0/0)'); vg.addColorStop(1, `rgb(20 8 0/${0.55 * f})`); g.fillStyle = vg; g.fillRect(0, 0, W, H); }
    // selection: dim outside and march the ants; it lets go once the filter starts
    const s = t(0) * (1 - t(2));
    if (s > 0) {
      g.save(); g.fillStyle = `rgb(0 0 0/${0.45 * s})`; g.beginPath(); g.rect(0, 0, W, H); path(); g.fill('evenodd');
      g.beginPath(); path(); g.globalAlpha = s; g.lineWidth = 3; g.setLineDash([12, 10]);
      g.strokeStyle = '#000'; g.lineDashOffset = dash; g.stroke(); g.strokeStyle = '#fff'; g.lineDashOffset = dash + 11; g.stroke(); g.restore();
    }
    // text on its own layer
    const tx = t(3);
    if (tx > 0) {
      g.save(); g.textAlign = 'center'; g.fillStyle = '#fff'; g.shadowColor = 'rgb(0 0 0/.5)'; g.shadowBlur = 30;
      g.globalAlpha = tx; g.font = '112px Rye, Georgia, serif'; g.fillText('High Country', W / 2, H * 0.82 + (1 - tx) * 40);
      g.font = '600 24px Inter, sans-serif'; g.globalAlpha = tx * 0.85; g.fillText('M O N T A N A', W / 2, H * 0.92 + (1 - tx) * 30); g.restore();
    }
    // export: the canvas settles back and a file card fills up
    const ex = t(4);
    stageEl.style.transform = ex ? `scale(${1 - 0.08 * ex}) translateY(${-10 * ex}px)` : '';
    file.style.opacity = ex; file.style.transform = `translateY(${(ex - 1) * 20}px)`; file.style.setProperty('--p', `${clamp((ph - 4) * 1.6, 0, 1) * 100}%`);
    if (!calm && s > 0) dash -= 0.6;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(draw); };
  let on = false, antsRaf = 0;
  const ants = () => { if (!on) return; kick(); antsRaf = requestAnimationFrame(ants); };
  whenVisible(sec, (v) => { on = v; cancelAnimationFrame(antsRaf); if (v) { kick(); if (!calm) ants(); } });
  addEventListener('scroll', () => { if (on) kick(); }, { passive: true });
  addEventListener('resize', kick);
  kick(); document.fonts.ready.then(() => { lastWarp = -1; kick(); });
})();

/* Filter lens */
(() => {
  const box = document.getElementById('lensbox'); if (!box) return;
  const inner = box.querySelector('.lens-in'), inImg = inner.querySelector('img'), ht = inner.querySelector('canvas'), ring = box.querySelector('.lens-ring');
  const F = { noir: 'grayscale(1) contrast(1.5) brightness(.95)', sundown: 'sepia(.55) saturate(2.1) hue-rotate(-18deg) contrast(1.1)', infra: 'hue-rotate(160deg) saturate(2.4) contrast(1.2)' };
  let mode = 'noir', x = 0.5, y = 0.5, touched = 0, raf = 0, shown = false, made = false;
  const halftone = async () => {
    if (made) return; made = true;
    const im = await loadImg('assets/editor.jpg'), w = 1280, h = 800, S = 9;
    ht.width = w; ht.height = h; const g = ht.getContext('2d');
    const sm = document.createElement('canvas'); sm.width = Math.ceil(w / S); sm.height = Math.ceil(h / S); const sg = sm.getContext('2d', { willReadFrequently: true }); sg.drawImage(im, 0, 0, sm.width, sm.height);
    const d = sg.getImageData(0, 0, sm.width, sm.height).data;
    g.fillStyle = '#efe4cc'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b130b'; g.beginPath();
    for (let j = 0; j < sm.height; j++) for (let i = 0; i < sm.width; i++) { const k = (j * sm.width + i) * 4, l = (d[k] * 0.3 + d[k + 1] * 0.55 + d[k + 2] * 0.15) / 255, r = (1 - l) * S * 0.62; if (r > 0.3) { const cx = i * S + S / 2, cy = j * S + S / 2; g.moveTo(cx + r, cy); g.arc(cx, cy, r, 0, 7); } }
    g.fill();
  };
  const set = (mx, my) => { x = clamp(mx, 0, 1); y = clamp(my, 0, 1); box.style.setProperty('--x', `${x * 100}%`); box.style.setProperty('--y', `${y * 100}%`); ring.setAttribute('aria-valuetext', `${Math.round(x * 100)}% across, ${Math.round(y * 100)}% down`); };
  const apply = () => { inImg.style.filter = F[mode] || 'none'; ht.hidden = mode !== 'halftone'; inImg.hidden = mode === 'halftone'; if (mode === 'halftone') halftone(); };
  document.querySelectorAll('[data-lens]').forEach((b) => b.addEventListener('click', () => { document.querySelectorAll('[data-lens]').forEach((o) => o.setAttribute('aria-checked', o === b)); mode = b.dataset.lens; apply(); }));
  const at = (e) => { const r = box.getBoundingClientRect(); set((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); touched = performance.now(); };
  box.addEventListener('pointerdown', (e) => { box.setPointerCapture(e.pointerId); at(e); });
  box.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') at(e); });
  ring.addEventListener('keydown', (e) => { const k = { ArrowLeft: [-0.04, 0], ArrowRight: [0.04, 0], ArrowUp: [0, -0.04], ArrowDown: [0, 0.04] }[e.key]; if (k) { e.preventDefault(); set(x + k[0], y + k[1]); touched = performance.now(); } });
  // drifts on its own while nobody is using it
  const drift = (t) => { raf = 0; if (!shown || calm) return; if (t - touched > 2500) { const s = t / 1000; set(0.5 + 0.28 * Math.sin(s * 0.5), 0.5 + 0.22 * Math.sin(s * 0.8 + 1)); } raf = requestAnimationFrame(drift); };
  whenVisible(box, (v) => { shown = v; if (v && !raf) raf = requestAnimationFrame(drift); });
  set(0.5, 0.5); apply();
})();

/* Easter egg: type "west" for a halftone western poster. */
(() => {
  let buf = '';
  const toggle = () => {
    const h = document.documentElement, on = !h.classList.contains('poster');
    h.classList.toggle('poster', on); h.classList.toggle('poster-in', on && !calm);
    toast(on ? 'Wanted: good photos. Type west again, or press Esc, to ride home.' : 'Back to the present.');
  };
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
    if (e.key === 'Escape' && document.documentElement.classList.contains('poster')) { toggle(); return; }
    if (e.key.length !== 1) return;
    buf = (buf + e.key.toLowerCase()).slice(-4);
    if (buf === 'west') { buf = ''; toggle(); }
  });
})();

/* Download button picks the right installer when a release exists */
fetch('https://api.github.com/repos/D1egs/west-edit/releases/latest').then((r) => r.ok ? r.json() : null).then((rel) => {
  if (!rel) return;
  const ua = navigator.userAgent, os = /Mac/.test(ua) ? 'mac' : /Linux|X11/.test(ua) && !/Android/.test(ua) ? 'linux' : 'win';
  const pick = { win: /x64-setup\.exe$/, mac: /aarch64\.dmg$/, linux: /amd64\.AppImage$/ }[os];
  const a = rel.assets.find((x) => pick.test(x.name));
  const label = { win: 'Download for Windows', mac: 'Download for macOS', linux: 'Download for Linux' }[os];
  document.querySelectorAll('[data-dl]').forEach((el) => { if (a) el.href = a.browser_download_url; const t = el.querySelector('[data-dltext]'); if (t) t.textContent = label; });
  document.querySelectorAll('[data-ver]').forEach((el) => { el.textContent = rel.tag_name; });
}).catch(() => {});
