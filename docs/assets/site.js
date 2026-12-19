// West Edit site. No libraries.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* Nav background once scrolled */
const nav = document.querySelector('.nav');
const onScroll = () => nav.classList.toggle('scrolled', scrollY > 8);
addEventListener('scroll', onScroll, { passive: true }); onScroll();

/* Reveal on scroll */
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('on'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -4% 0px' });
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
  // click (or tap) the dots: a splash that pushes them out in a ring
  hero.addEventListener('pointerdown', (ev) => {
    if (calm || !lum || ev.target.closest('a, button')) return;
    const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, R = 190;
    for (let i = 0; i < lum.length; i++) {
      const px = bx[i] + dx[i] - x, py = by[i] + dy[i] - y, d = Math.hypot(px, py);
      if (d > R || d < 1) continue;
      const k = Math.sin(d / R * Math.PI) * 46 / d;
      dx[i] = clamp(dx[i] + px * k, -110, 110); dy[i] = clamp(dy[i] + py * k, -110, 110);
    }
    ptr.last = performance.now(); kick();
  });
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

/* Rust engine, compiled to WebAssembly: the same file the desktop app ships. */
const engine = (async () => {
  if (!window.WebAssembly) return null;
  const { instance } = await WebAssembly.instantiate(await (await fetch('assets/engine.wasm')).arrayBuffer(), {});
  const ex = instance.exports, mem = () => new Uint8Array(ex.memory.buffer);
  const put = (d, n) => { const p = ex.alloc(n); if (d) mem().set(d, p); return p; };
  return {
    adjust(px, w, h, a, mask) {
      const vals = [a.exposure || 0, a.brightness || 0, a.contrast || 0, a.saturation || 0, a.vibrance || 0, a.hue || 0, a.temperature || 0, a.tint || 0, a.vignette || 0, a.grain || 0, 0, 255, 1];
      const ap = ex.alloc(52); new Float32Array(ex.memory.buffer, ap, 13).set(vals);
      const pp = put(px, px.length), mp = mask ? put(mask, mask.length) : 0;
      ex.adjust(pp, w, h, ap, 0, mp);
      px.set(mem().subarray(pp, pp + px.length)); ex.dealloc(pp, px.length); ex.dealloc(ap, 52); if (mp) ex.dealloc(mp, mask.length);
    },
    // moving-least-squares warp; pts = n × (px, py, qx, qy)
    mls(src, w, h) {
      const n = w * h * 4, sp = put(src, n), dp = ex.alloc(n), pp = ex.alloc(128 * 16);
      return {
        run(pts, reach) { const k = Math.min(128, pts.length / 4); new Float32Array(ex.memory.buffer, pp, k * 4).set(pts.subarray(0, k * 4)); ex.mls_warp(sp, dp, w, h, pp, k, reach); return new Uint8ClampedArray(ex.memory.buffer.slice(dp, dp + n)); },
        dispose() { ex.dealloc(sp, n); ex.dealloc(dp, n); ex.dealloc(pp, 128 * 16); },
      };
    },
    polygon(flat, w, h) {
      const k = flat.length / 2, pp = ex.alloc(k * 8); new Float32Array(ex.memory.buffer, pp, k * 2).set(flat);
      const op = ex.alloc(w * h); ex.sel_polygon(pp, k, w, h, 1, op);
      const m = new Uint8Array(ex.memory.buffer.slice(op, op + w * h)); ex.dealloc(pp, k * 8); ex.dealloc(op, w * h); return m;
    },
    feather(m, w, h, r) { const p = put(m, m.length); ex.sel_feather(p, w, h, r); m.set(mem().subarray(p, p + m.length)); ex.dealloc(p, m.length); },
    gaussian(px, w, h, sigma) { const pp = put(px, px.length); ex.gaussian(pp, w, h, sigma, 0); px.set(mem().subarray(pp, pp + px.length)); ex.dealloc(pp, px.length); },
    fx(px, w, h, kind, a, b, c) { const pp = put(px, px.length); ex.fx(pp, w, h, kind, a, b, c, 0); px.set(mem().subarray(pp, pp + px.length)); ex.dealloc(pp, px.length); },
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

const coverDraw = (g, im, w, h, z = 1, ox = 0, oy = 0) => { const k = Math.max(w / im.width, h / im.height) * z, dw = im.width * k, dh = im.height * k; g.drawImage(im, (w - dw) / 2 + ox, (h - dh) / 2 + oy, dw, dh); };
const mk = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
const local = (e, el) => { const r = el.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]; };
const hovering = (e) => e.pointerType === 'mouse' || e.buttons;

/* Tool cards. Each card holds a big photo pad with a working version of its tool,
   most of them run by the Rust engine. Grab a card by its text and it swings from
   your pointer, then springs straight home when you let go. Cards never collide. */
const PW = 640, PH = 400;
const scene = photoP.then((img) => {
  const c = mk('canvas'); c.width = PW; c.height = PH;
  const g = c.getContext('2d', { willReadFrequently: true });
  coverDraw(g, img, PW, PH);
  const base = g.getImageData(0, 0, PW, PH), d = base.data;
  const lum = (i) => d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15;
  // the first ridge line under the sky, per column (the sun counts as sky)
  const raw = new Float32Array(PW);
  for (let x = 0; x < PW; x++) {
    let r = PH * 0.7;
    for (let y = Math.floor(PH * 0.3); y < PH - 2; y++) {
      const a = (y * PW + x) * 4, b = ((y + 2) * PW + x) * 4;
      if (Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2]) > 45 && lum(b) < 150) { r = y + 1.5; break; }
    }
    raw[x] = r;
  }
  const ridge = new Float32Array(PW);
  for (let x = 0; x < PW; x++) { const w = []; for (let k = -3; k <= 3; k++) w.push(raw[clamp(x + k, 0, PW - 1)]); ridge[x] = w.sort((a, b) => a - b)[3]; }
  const sky = new Uint8Array(PW * PH);
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) sky[y * PW + x] = clamp(ridge[x] - y, 0, 1) * 255;
  const skyC = mk('canvas'); skyC.width = PW; skyC.height = PH;
  const sd = new ImageData(PW, PH); for (let i = 0; i < sky.length; i++) { sd.data[i * 4] = sd.data[i * 4 + 1] = sd.data[i * 4 + 2] = 255; sd.data[i * 4 + 3] = sky[i]; }
  skyC.getContext('2d').putImageData(sd, 0, 0);
  // where the sun is, and the sky without it
  let sx = 0, sy = 0, sn = 0;
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) { const i = y * PW + x; if (sky[i] > 200 && lum(i * 4) > 225) { sx += x; sy += y; sn++; } }
  const sun = sn ? { x: sx / sn, y: sy / sn } : { x: PW * 0.68, y: PH * 0.5 };
  const clean = new ImageData(new Uint8ClampedArray(d), PW, PH);
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    const i = y * PW + x; if (!sky[i]) continue;
    const w = clamp(1 - (Math.hypot(x - sun.x, y - sun.y) - 40) / 170, 0, 1) * sky[i] / 255; if (!w) continue;
    const ref = (y * PW + 14) * 4, o = i * 4;
    for (let c2 = 0; c2 < 3; c2++) clean.data[o + c2] = d[o + c2] + (d[ref + c2] - d[o + c2]) * w;
  }
  return { base, ridge, sky, skyC, sun, clean };
});

(() => {
  const table = document.querySelector('#tools .table'); if (!table) return;
  const bodies = [];
  let raf = 0, shown = false;
  const kick = () => { if (!raf && shown) raf = requestAnimationFrame(loop); };

  /* ---------- shared bits for the pads ---------- */
  const stage = (pad, w = PW, h = PH) => { const cv = mk('canvas'); cv.width = w; cv.height = h; cv.setAttribute('aria-hidden', 'true'); pad.prepend(cv); return [cv, cv.getContext('2d', { willReadFrequently: true })]; };
  const label = (pad, text) => { const l = mk('span', 'pl'); l.textContent = text; pad.append(l); return l; };
  const button = (pad, text, fn) => { const b = mk('button', pad.classList.contains('chips') ? '' : 'pbtn'); b.type = 'button'; b.textContent = text; b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); }); pad.append(b); return b; };
  const at = (e, cv) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * cv.width, y: (e.clientY - r.top) / r.height * cv.height, k: cv.width / r.width }; };
  // press-and-drag on a pad, with pointer capture; hover for a mouse with no button down
  const drag = (el, cv, h) => {
    let on = false;
    el.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('button,[contenteditable]')) return; try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ }; on = true; e.preventDefault(); h.down?.(at(e, cv), e); });
    el.addEventListener('pointermove', (e) => { const p = at(e, cv); if (on) h.move?.(p, e); else if (e.pointerType === 'mouse') h.hover?.(p, e); });
    const end = (e) => { if (!on) return; on = false; h.up?.(e); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
    el.addEventListener('pointerleave', () => { if (!on) h.leave?.(); });
  };
  // a brush ring drawn over the pad (the system cursor stays visible too)
  const ringOf = (pad, cls = '') => {
    const r = mk('i', 'bring ' + cls); pad.append(r);
    return { show(e, dia, cv, dx = 0, dy = 0) { const pr = pad.getBoundingClientRect(), k = cv.getBoundingClientRect().width / cv.width; r.style.width = r.style.height = `${dia * k}px`; r.style.left = `${e.clientX - pr.left + dx * k}px`; r.style.top = `${e.clientY - pr.top + dy * k}px`; r.style.opacity = 1; }, hide() { r.style.opacity = 0; } };
  };
  // an animation loop that only runs while its pad is on screen
  const animator = (el, step) => {
    let id = 0, vis = false;
    const run = (t) => { id = 0; if (vis && step(t)) id = requestAnimationFrame(run); };
    const go = () => { if (!id && vis) id = requestAnimationFrame(run); };
    whenVisible(el, (v) => { vis = v; if (v) go(); });
    return go;
  };
  const copy = (im) => new ImageData(new Uint8ClampedArray(im.data), im.width, im.height);
  const graded = (eng, src, a) => { const o = copy(src); if (eng) eng.adjust(o.data, o.width, o.height, a); return o; };

  const FX = {};

  FX.liquify = (b, pad) => {
    const [cv, g] = stage(pad), ring = ringOf(pad); label(pad, 'Move across the picture');
    let orig = null, liq = null, last = null, idle = 0;
    const fresh = async () => { const eng = await engine; liq?.dispose(); liq = eng ? eng.liquify(orig.data, PW, PH) : null; };
    scene.then((s) => {
      g.putImageData(s.base, 0, 0);
      g.strokeStyle = 'rgb(255 255 255/.2)'; g.lineWidth = 1; g.beginPath();
      for (let x = 0; x <= PW; x += 32) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, PH); }
      for (let y = 0; y <= PH; y += 32) { g.moveTo(0, y + 0.5); g.lineTo(PW, y + 0.5); }
      g.stroke(); orig = g.getImageData(0, 0, PW, PH); fresh();
    });
    const heal = () => { if (!orig) return; cv.classList.add('fade'); setTimeout(() => { g.putImageData(orig, 0, 0); fresh(); cv.classList.remove('fade'); }, 260); };
    const SIZE = 130;
    pad.addEventListener('pointermove', (e) => {
      ring.show(e, SIZE, cv);
      if (!hovering(e)) { last = null; return; }
      const p = at(e, cv);
      if (last && liq) {
        const dx = p.x - last.x, dy = p.y - last.y, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 8));
        for (let i = 1; i <= n; i++) { const r = liq.dab(last.x + dx * i / n, last.y + dy * i / n, dx / n, dy / n, 0, SIZE, 0.35, 0.9); if (r) g.putImageData(new ImageData(r.data, r.w, r.h), r.x, r.y); }
      }
      last = p; clearTimeout(idle); idle = setTimeout(heal, 2200);
    });
    pad.addEventListener('pointerleave', () => { last = null; ring.hide(); });
  };

  FX.face = (b, pad) => {
    const [cv, g] = stage(pad), lab = label(pad, 'Drag a point on the face');
    const H = [[172, 152], [468, 152], [320, 64], [290, 197], [350, 197], [290, 216], [350, 216], [318, 256], [296, 288], [344, 288], [258, 292], [382, 292], [320, 332], [246, 236], [394, 236]];
    const A = [[0, 0], [320, 0], [640, 0], [0, 200], [640, 200], [0, 400], [320, 400], [640, 400], [40, 60], [600, 60], [40, 330], [600, 330]];
    const pts = new Float32Array((H.length + A.length) * 4);
    H.concat(A).forEach(([x, y], i) => pts.set([x, y, x, y], i * 4));
    let src = null, warp = null, act = -1, grab = null, raf2 = 0, back = 0;
    const draw = () => {
      raf2 = 0; if (!src) return;
      if (warp) g.putImageData(new ImageData(warp.run(pts, 300), PW, PH), 0, 0); else g.putImageData(src, 0, 0);
      H.forEach((_, i) => {
        const px = pts[i * 4], py = pts[i * 4 + 1], qx = pts[i * 4 + 2], qy = pts[i * 4 + 3];
        if (Math.hypot(qx - px, qy - py) > 1) { g.strokeStyle = 'rgb(255 255 255/.35)'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(px, py); g.lineTo(qx, qy); g.stroke(); g.setLineDash([]); }
        g.beginPath(); g.arc(qx, qy, i === act ? 8 : 6, 0, 7); g.fillStyle = i === act ? '#ff7a2f' : 'rgb(0 0 0/.55)'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
      });
    };
    const redraw = () => { if (!raf2) raf2 = requestAnimationFrame(draw); };
    scene.then(async (s) => {
      const f = mk('canvas'); f.width = PW; f.height = PH; const c = f.getContext('2d', { willReadFrequently: true });
      c.putImageData(s.base, 0, 0); c.fillStyle = 'rgb(0 0 0/.35)'; c.fillRect(0, 0, PW, PH);
      const fill = (col, fn) => { c.fillStyle = col; c.beginPath(); fn(); c.fill(); };
      fill('#a0634a', () => { c.rect(288, 300, 64, 100); });
      fill('#8e2a1f', () => { c.moveTo(230, 400); c.lineTo(320, 338); c.lineTo(410, 400); });
      fill('#c98a63', () => { c.ellipse(242, 236, 12, 20, 0, 0, 7); c.ellipse(398, 236, 12, 20, 0, 0, 7); });
      const skin = c.createRadialGradient(305, 215, 20, 320, 235, 120); skin.addColorStop(0, '#e6ad80'); skin.addColorStop(1, '#b97650');
      fill(skin, () => { c.moveTo(320, 128); c.bezierCurveTo(270, 128, 246, 160, 245, 200); c.bezierCurveTo(243, 250, 250, 280, 266, 300); c.bezierCurveTo(285, 322, 300, 334, 320, 334); c.bezierCurveTo(340, 334, 355, 322, 374, 300); c.bezierCurveTo(390, 280, 397, 250, 395, 200); c.bezierCurveTo(394, 160, 370, 128, 320, 128); });
      const sh = c.createLinearGradient(0, 150, 0, 200); sh.addColorStop(0, 'rgb(40 20 10/.55)'); sh.addColorStop(1, 'rgb(40 20 10/0)'); fill(sh, () => { c.rect(240, 150, 160, 50); });
      [290, 350].forEach((x) => { fill('#f3eee6', () => { c.ellipse(x, 216, 15, 7, 0, 0, 7); }); fill('#3b2a1e', () => { c.arc(x + 1, 216, 5.5, 0, 7); }); });
      c.lineCap = 'round'; c.strokeStyle = '#3a2416'; c.lineWidth = 6;
      c.beginPath(); c.moveTo(274, 199); c.quadraticCurveTo(290, 191, 306, 197); c.moveTo(334, 197); c.quadraticCurveTo(350, 191, 366, 199); c.stroke();
      c.lineWidth = 3; c.strokeStyle = '#8c5236'; c.beginPath(); c.moveTo(322, 222); c.quadraticCurveTo(312, 250, 312, 258); c.quadraticCurveTo(320, 266, 330, 259); c.stroke();
      fill('#4a2e1c', () => { c.moveTo(320, 274); c.bezierCurveTo(300, 268, 284, 276, 282, 296); c.bezierCurveTo(292, 284, 306, 284, 320, 282); c.bezierCurveTo(334, 284, 348, 284, 358, 296); c.bezierCurveTo(356, 276, 340, 268, 320, 274); });
      c.strokeStyle = '#6b2e22'; c.lineWidth = 4; c.beginPath(); c.moveTo(300, 296); c.quadraticCurveTo(320, 306, 340, 296); c.stroke();
      fill('#6b4a2b', () => { c.moveTo(262, 152); c.bezierCurveTo(262, 110, 270, 76, 300, 68); c.quadraticCurveTo(320, 78, 340, 68); c.bezierCurveTo(370, 76, 378, 110, 378, 152); });
      fill('#2c1d12', () => { c.rect(264, 132, 112, 16); });
      fill('#7b5634', () => { c.ellipse(320, 152, 150, 20, 0, 0, 7); });
      fill('rgb(255 255 255/.12)', () => { c.ellipse(320, 147, 140, 10, 0, Math.PI, 7); });
      src = c.getImageData(0, 0, PW, PH);
      const eng = await engine; warp = eng ? eng.mls(src.data, PW, PH) : null;
      if (!warp) lab.textContent = 'Points only: the engine did not load';
      draw();
    });
    drag(pad, cv, {
      down(p) {
        cancelAnimationFrame(back); let best = 80, bi = -1;
        H.forEach((_, i) => { const d = Math.hypot(pts[i * 4 + 2] - p.x, pts[i * 4 + 3] - p.y); if (d < best) { best = d; bi = i; } });
        act = bi; if (bi < 0) return; grab = { x: p.x - pts[bi * 4 + 2], y: p.y - pts[bi * 4 + 3] }; redraw();
      },
      move(p) { if (act < 0) return; pts[act * 4 + 2] = clamp(p.x - grab.x, 4, PW - 4); pts[act * 4 + 3] = clamp(p.y - grab.y, 4, PH - 4); lab.textContent = 'Moving-least-squares warp · Rust'; redraw(); },
      up() { act = -1; redraw(); },
    });
    button(pad, 'Reset', () => {
      const from = Float32Array.from(pts), t0 = performance.now();
      const step = (t) => { const k = calm ? 1 : ease((t - t0) / 450); H.forEach((_, i) => { pts[i * 4 + 2] = from[i * 4 + 2] + (pts[i * 4] - from[i * 4 + 2]) * k; pts[i * 4 + 3] = from[i * 4 + 3] + (pts[i * 4 + 1] - from[i * 4 + 3]) * k; }); draw(); if (k < 1) back = requestAnimationFrame(step); };
      back = requestAnimationFrame(step);
    });
  };

  FX.heal = (b, pad) => {
    const [cv, g] = stage(pad), lab = label(pad, ''), ring = ringOf(pad), srcRing = ringOf(pad, 'src');
    const R = 26, D = R * 2, tmp = mk('canvas'); tmp.width = tmp.height = D; const tg = tmp.getContext('2d');
    let spots = [], left = 0, last = null, off = 0, wait = 0, ready = false;
    const say = () => { lab.textContent = left ? `${left} spot${left > 1 ? 's' : ''} left · paint over them` : 'Clean. New dust in a moment.'; };
    const seed = (s) => {
      g.putImageData(s.base, 0, 0); spots = [];
      for (let k = 0; k < 40 && spots.length < 9; k++) {
        const x = 50 + Math.random() * (PW - 100), y = 40 + Math.random() * (PH - 80);
        if (Math.hypot(x - s.sun.x, y - s.sun.y) < 60 || spots.some((o) => Math.hypot(o.x - x, o.y - y) < 70)) continue;
        spots.push({ x, y });
        if (spots.length % 3) { const r = 5 + Math.random() * 9, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgb(18 10 6/.9)'); gr.addColorStop(0.55, 'rgb(18 10 6/.6)'); gr.addColorStop(1, 'rgb(18 10 6/0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
        else { g.strokeStyle = 'rgb(15 10 8/.75)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - 14, y + 6); g.quadraticCurveTo(x, y - 12, x + 15, y + 3); g.stroke(); }
      }
      left = spots.length; say(); ready = true;
    };
    scene.then(seed);
    const dab = (x, y) => {
      tg.globalCompositeOperation = 'copy'; tg.drawImage(cv, x + off - R, y - R, D, D, 0, 0, D, D);
      tg.globalCompositeOperation = 'destination-in'; const gr = tg.createRadialGradient(R, R, R * 0.35, R, R, R); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgb(0 0 0/0)'); tg.fillStyle = gr; tg.fillRect(0, 0, D, D);
      g.drawImage(tmp, x - R, y - R);
      spots.forEach((s) => { if (!s.done && Math.hypot(s.x - x, s.y - y) < R * 0.75) { s.done = true; left--; say(); if (!left) wait = setTimeout(() => { cv.classList.add('fade'); setTimeout(() => { scene.then(seed); cv.classList.remove('fade'); }, 260); }, 2200); } });
    };
    drag(pad, cv, {
      down(p, e) { if (!ready) return; clearTimeout(wait); off = (p.x > PW / 2 ? -1 : 1) * R * 2.4; last = p; dab(p.x, p.y); ring.show(e, D, cv); srcRing.show(e, D, cv, off); },
      move(p, e) { ring.show(e, D, cv); srcRing.show(e, D, cv, off); if (!last) return; const n = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / (R * 0.3))); for (let i = 1; i <= n; i++) dab(last.x + (p.x - last.x) * i / n, last.y + (p.y - last.y) * i / n); last = p; },
      hover(p, e) { ring.show(e, D, cv); },
      up() { last = null; srcRing.hide(); },
      leave() { ring.hide(); srcRing.hide(); },
    });
  };

  FX.layers = (b, pad) => {
    pad.classList.add('lpad');
    pad.innerHTML = '<div class="lstack"><canvas class="lc" width="640" height="400"></canvas><canvas class="lc" width="640" height="400"></canvas><div class="lc ltext"><span>High Country</span></div></div>';
    const stack = pad.querySelector('.lstack'), layers = [...stack.children], tx = layers[2].firstChild, lab = label(pad, 'Move over it to pull the layers apart · drag the title');
    scene.then((s) => {
      [[0, (m) => m], [1, (m) => 255 - m]].forEach(([i, f]) => { const o = copy(s.base); for (let k = 0; k < s.sky.length; k++) o.data[k * 4 + 3] = f(s.sky[k]); layers[i].getContext('2d').putImageData(o, 0, 0); });
    });
    const chips = mk('div', 'chips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Layers');
    ['Title', 'Mountains', 'Sky'].forEach((n, k) => { const el = layers[2 - k]; button(chips, n, (bt) => { const on = bt.getAttribute('aria-pressed') !== 'true'; bt.setAttribute('aria-pressed', on); el.classList.toggle('off', !on); }).setAttribute('aria-pressed', 'true'); });
    pad.append(chips);
    const st = { sep: 0, vs: 0, ts: 0, rx: 0, ry: 0, trx: 0, try: 0, x: 0, y: 0 };
    let tdrag = null;
    const go = animator(pad, () => {
      st.vs = (st.vs + (st.ts - st.sep) * 0.12) * 0.75; st.sep += st.vs;
      st.rx += (st.trx - st.rx) * 0.12; st.ry += (st.try - st.ry) * 0.12;
      if (calm) { st.sep = st.ts; st.rx = st.trx; st.ry = st.try; }
      stack.style.transform = `rotateX(${st.rx.toFixed(2)}deg) rotateY(${st.ry.toFixed(2)}deg)`;
      layers.forEach((l, i) => { l.style.transform = `translateZ(${(st.sep * i).toFixed(1)}px)`; });
      tx.style.transform = `translate(${st.x.toFixed(1)}px,${st.y.toFixed(1)}px)`;
      return Math.abs(st.ts - st.sep) + Math.abs(st.vs) + Math.abs(st.trx - st.rx) + Math.abs(st.try - st.ry) > 0.02;
    });
    const aim = (e) => { const r = pad.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height; st.ts = 46; st.try = (u - 0.5) * 34; st.trx = (0.5 - v) * 22 + 8; go(); };
    pad.addEventListener('pointermove', (e) => { if (tdrag) { st.x = e.clientX - tdrag.x; st.y = e.clientY - tdrag.y; go(); } aim(e); });
    pad.addEventListener('pointerdown', (e) => { if (!e.button && !e.target.closest('button')) { e.preventDefault(); aim(e); } });
    pad.addEventListener('pointerleave', () => { if (tdrag) return; st.ts = 0; st.trx = 0; st.try = 0; go(); });
    tx.addEventListener('pointerdown', (e) => { if (e.button) return; tx.setPointerCapture(e.pointerId); tdrag = { x: e.clientX - st.x, y: e.clientY - st.y }; tx.classList.add('up'); lab.textContent = 'Title layer'; });
    const end = () => { tdrag = null; tx.classList.remove('up'); };
    tx.addEventListener('pointerup', end); tx.addEventListener('pointercancel', end);
  };

  FX.select = (b, pad) => {
    const [cv, g] = stage(pad), lab = label(pad, 'Draw a loop around something');
    const comp = mk('canvas'); comp.width = PW; comp.height = PH; const cg = comp.getContext('2d');
    let base = null, grey = null, pop = null, pts = [], closed = false, drawing = false, dash = 0, eng = null;
    const trace = () => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (closed) g.closePath(); };
    const draw = () => {
      g.drawImage(comp, 0, 0); if (pts.length < 2) return;
      trace(); g.lineWidth = 2; g.setLineDash([7, 6]); g.lineJoin = 'round';
      g.strokeStyle = '#000'; g.lineDashOffset = dash; g.stroke(); g.strokeStyle = '#fff'; g.lineDashOffset = dash + 6.5; g.stroke(); g.setLineDash([]);
    };
    const apply = () => {
      let m;
      if (eng) { m = eng.polygon(pts.flat(), PW, PH); eng.feather(m, PW, PH, 2.5); }
      else { const t = mk('canvas'); t.width = PW; t.height = PH; const tg = t.getContext('2d'); tg.beginPath(); pts.forEach(([x, y], i) => (i ? tg.lineTo(x, y) : tg.moveTo(x, y))); tg.fill(); const a = tg.getImageData(0, 0, PW, PH).data; m = new Uint8Array(PW * PH); for (let i = 0; i < m.length; i++) m[i] = a[i * 4 + 3]; }
      const o = new ImageData(PW, PH), od = o.data;
      for (let i = 0; i < m.length; i++) { const k = m[i] / 255, j = i * 4; for (let c = 0; c < 3; c++) od[j + c] = grey.data[j + c] + (pop.data[j + c] - grey.data[j + c]) * k; od[j + 3] = 255; }
      cg.putImageData(o, 0, 0);
    };
    const go = animator(pad, () => { if (!calm) dash -= 0.5; draw(); return closed && !calm; });
    scene.then(async (s) => {
      eng = await engine; base = s.base;
      grey = graded(eng, base, { saturation: -100, exposure: -0.45, contrast: -8 });
      pop = graded(eng, base, { saturation: 30, vibrance: 35, contrast: 12, exposure: 0.08 });
      if (!eng) { const t = mk('canvas'); t.width = PW; t.height = PH; const tg = t.getContext('2d'); tg.filter = 'grayscale(1) brightness(.6)'; tg.drawImage(cv, 0, 0); }
      pts = Array.from({ length: 40 }, (_, i) => { const a = i / 40 * Math.PI * 2; return [s.sun.x - 10 + 150 * Math.cos(a) + 8 * Math.sin(a * 3), s.sun.y + 40 + 85 * Math.sin(a) + 6 * Math.cos(a * 2)]; });
      closed = true; apply(); go();
    });
    drag(pad, cv, {
      down(p) { if (!base) return; drawing = true; closed = false; pts = [[p.x, p.y]]; cg.putImageData(base, 0, 0); lab.textContent = 'Lasso'; go(); },
      move(p) { if (!drawing) return; const q = pts[pts.length - 1]; if (Math.hypot(p.x - q[0], p.y - q[1]) > 3) { pts.push([p.x, p.y]); go(); } },
      up() { if (!drawing) return; drawing = false; if (pts.length < 8) { pts = []; lab.textContent = 'Draw a loop around something'; go(); return; } closed = true; apply(); lab.textContent = eng ? 'Selected: colour pops inside, grey outside · Rust' : 'Selected'; go(); },
    });
  };

  FX.filters = (b, pad) => {
    const LIST = { Blur: [[0, 'Motion blur', 0, 18], [5, 'Pixelate', 9]], Artistic: [[6, 'Oil paint', 3, 20], [7, 'Halftone', 7, 45], [1, 'Emboss', 135, 2], [2, 'Edge detect', 2]], Distort: [[10, 'Wave', 7, 60], [11, 'Ripple', 6, 30], [12, 'Twirl', 180, 0.8], [17, 'Pinch / bulge', 0, 0.8, 0.5]], Color: [[3, 'Posterize', 6], [4, 'Threshold', 128], [14, 'Invert'], [15, 'Solarize', 128], [16, 'Sepia', 0.8]], Light: [[8, 'Glow', 12, 1.2], [9, 'Chromatic aberration', 5]], Noise: [[13, 'Add noise', 30, 1]] };
    const cats = Object.keys(LIST), [cv, g] = stage(pad);
    const chips = mk('div', 'chips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Filter group');
    const lab = label(pad, ''), tags = mk('div', 'ftags', '<span>Before</span><span>After</span>'); pad.append(chips, tags);
    const origC = mk('canvas'); origC.width = PW; origC.height = PH;
    let orig = null, out = null, split = 0.5, ci = 0, idx = cats.map(() => 0), touched = 0, next = 0;
    const show = () => { if (!out) return; g.putImageData(out, 0, 0); const sx = Math.round(split * PW); if (sx > 0) g.drawImage(origC, 0, 0, sx, PH, 0, 0, sx, PH); g.fillStyle = '#fff'; g.fillRect(sx - 1, 0, 2, PH); g.beginPath(); g.arc(sx, PH / 2, 13, 0, 7); g.fill(); g.fillStyle = '#000'; g.beginPath(); g.moveTo(sx - 9, PH / 2); g.lineTo(sx - 3, PH / 2 - 5); g.lineTo(sx - 3, PH / 2 + 5); g.moveTo(sx + 9, PH / 2); g.lineTo(sx + 3, PH / 2 - 5); g.lineTo(sx + 3, PH / 2 + 5); g.fill(); };
    const run = async () => {
      if (!orig) return; const f = LIST[cats[ci]][idx[ci]], eng = await engine;
      out = copy(orig); if (eng) eng.fx(out.data, PW, PH, f[0], f[2] || 0, f[3] || 0, f[4] || 0);
      chips.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-pressed', i === ci));
      lab.textContent = `${f[1]} · ${cats[ci]}${eng ? ' · Rust' : ''}`; show();
    };
    cats.forEach((c, i) => button(chips, c, () => { if (ci === i) idx[i] = (idx[i] + 1) % LIST[c].length; ci = i; touched = performance.now(); run(); }));
    scene.then((s) => { origC.getContext('2d').putImageData(s.base, 0, 0); orig = s.base; run(); go(); });
    const slide = (p) => { split = clamp(p.x / PW, 0, 1); touched = performance.now(); show(); };
    drag(pad, cv, { down: slide, move: slide, hover: slide });
    const go = animator(pad, (t) => {
      if (calm || !orig) return false;
      if (t - touched > 4000) { split = 0.5 + 0.3 * Math.sin(t / 1400); show(); if (t > next) { if (next) { ci = (ci + 1) % cats.length; run(); } next = t + 2600; } }
      return true;
    });
  };

  FX.text = (b, pad) => {
    const [cv, g] = stage(pad);
    const box = mk('div', 'tbox', '<span class="tt" contenteditable="true" spellcheck="false" role="textbox" aria-label="Title text">High Country</span><i class="th" aria-hidden="true"></i>');
    pad.append(box); const tt = box.firstChild, th = box.lastChild, lab = label(pad, 'Drag to move · corner to stretch · click to type');
    scene.then((s) => g.putImageData(s.base, 0, 0));
    const st = { x: 50, y: 58, sx: 1, sy: 1 };
    const put = () => { box.style.left = `${st.x}%`; box.style.top = `${st.y}%`; tt.style.transform = `scale(${st.sx.toFixed(3)},${st.sy.toFixed(3)})`; th.style.transform = `translate(${((st.sx - 1) * tt.offsetWidth / 2).toFixed(1)}px,${((st.sy - 1) * tt.offsetHeight / 2).toFixed(1)}px)`; };
    let mode = null, s0 = null;
    tt.addEventListener('pointerdown', (e) => {
      if (e.button || document.activeElement === tt) return;
      e.preventDefault(); tt.setPointerCapture(e.pointerId); mode = 'move'; s0 = { cx: e.clientX, cy: e.clientY, x: st.x, y: st.y, moved: false }; box.classList.add('on');
    });
    th.addEventListener('pointerdown', (e) => {
      if (e.button) return; e.preventDefault(); e.stopPropagation(); th.setPointerCapture(e.pointerId); mode = 'scale';
      const r = tt.getBoundingClientRect(); s0 = { ox: r.left + r.width / 2, oy: r.top + r.height / 2, dx: Math.max(10, e.clientX - (r.left + r.width / 2)), dy: Math.max(6, e.clientY - (r.top + r.height / 2)), sx: st.sx, sy: st.sy }; box.classList.add('on');
    });
    const mv = (e) => {
      if (mode === 'move') { const r = pad.getBoundingClientRect(), dx = e.clientX - s0.cx, dy = e.clientY - s0.cy; if (Math.hypot(dx, dy) > 3) s0.moved = true; st.x = clamp(s0.x + dx / r.width * 100, 5, 95); st.y = clamp(s0.y + dy / r.height * 100, 8, 92); put(); }
      if (mode === 'scale') { st.sx = clamp(s0.sx * (e.clientX - s0.ox) / s0.dx, 0.4, 3); st.sy = clamp(s0.sy * (e.clientY - s0.oy) / s0.dy, 0.4, 3); put(); lab.textContent = `scale ${Math.round(st.sx * 100)}% × ${Math.round(st.sy * 100)}%`; }
    };
    const up = () => {
      if (mode === 'move' && !s0.moved) { tt.focus(); const r = document.createRange(); r.selectNodeContents(tt); getSelection().removeAllRanges(); getSelection().addRange(r); }
      mode = null; box.classList.remove('on');
    };
    [tt, th].forEach((el) => { el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); });
    tt.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); tt.blur(); } });
    tt.addEventListener('input', () => { if (tt.textContent.length > 22) tt.textContent = tt.textContent.slice(0, 22); put(); });
    tt.addEventListener('blur', () => { if (!tt.textContent.trim()) tt.textContent = 'High Country'; getSelection().removeAllRanges(); put(); });
    document.fonts.ready.then(put); put();
    button(pad, 'Reset', () => { Object.assign(st, { x: 50, y: 58, sx: 1, sy: 1 }); tt.textContent = 'High Country'; lab.textContent = 'Drag to move · corner to stretch · click to type'; put(); });
  };

  FX.ai = (b, pad) => {
    const [cv, g] = stage(pad); pad.classList.add('fx-ai');
    const bar = mk('div', 'pr', '<i></i><span></span>'), log = mk('ol', 'alog'), chips = mk('div', 'chips bottom'); pad.append(bar, log, chips);
    const pr = bar.lastChild; label(pad, 'Scripted demo: no model runs on this page').classList.add('top');
    const RUNS = [
      { p: 'Give it a golden-hour grade', steps: [{ t: 'adjust · temperature +55, vibrance +30', a: { temperature: 55, vibrance: 30, exposure: 0.1, contrast: 10, tint: 6 } }, { t: 'adjust · vignette −35', a: { temperature: 55, vibrance: 30, exposure: 0.1, contrast: 10, tint: 6, vignette: -35 } }] },
      { p: 'Make it a starry night', steps: [{ t: 'adjust · exposure −0.7, temperature −45', a: { exposure: -0.7, temperature: -45, saturation: -25, contrast: 8 } }, { t: 'draw · 70 stars, sky only', d: 'stars' }] },
      { p: 'Add a lone cactus on the left hill', steps: [{ t: 'new layer · Cactus' }, { t: 'draw · vector path, fill #1d2b22', d: 'cactus' }] },
    ];
    let s = null, eng = null, cur = { a: {}, stars: 0, cactus: 0 }, token = 0, stars = [];
    const CACT = new Path2D('M18 100V22a8 8 0 0 1 16 0v78zM18 62h-9a8 8 0 0 1-8-8V36a4 4 0 0 1 8 0v16h9zM34 52h8V30a4 4 0 0 1 8 0v18a8 8 0 0 1-8 8h-8z');
    const render = () => {
      if (!s) return;
      const o = copy(s.base); if (eng && Object.keys(cur.a).length) eng.adjust(o.data, PW, PH, cur.a); g.putImageData(o, 0, 0);
      const n = Math.floor(stars.length * cur.stars);
      for (let i = 0; i < n; i++) { const [x, y, r] = stars[i]; g.fillStyle = `rgb(255 250 235/${0.5 + r / 3})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
      if (cur.cactus) {
        const x = 90, y = s.ridge[110] + 70, k = 1.25; g.save(); g.translate(x, y - 100 * k * cur.cactus); g.scale(k, k * cur.cactus);
        g.fillStyle = '#1d2b22'; g.fill(CACT); g.strokeStyle = 'rgb(255 170 110/.55)'; g.lineWidth = 1; g.stroke(CACT); g.restore();
      }
    };
    const tween = (fn, ms) => new Promise((ok) => { const t0 = performance.now(); const st = (t) => { const k = calm ? 1 : ease((t - t0) / ms); fn(k); render(); if (k < 1) requestAnimationFrame(st); else ok(); }; requestAnimationFrame(st); });
    const wait = (ms) => new Promise((ok) => setTimeout(ok, calm ? 0 : ms));
    const start = async (i) => {
      const me = ++token, R = RUNS[i]; chips.querySelectorAll('button').forEach((x, k) => x.setAttribute('aria-pressed', k === i));
      cur = { a: {}, stars: 0, cactus: 0 }; render(); log.innerHTML = ''; pr.textContent = '';
      for (let k = 1; k <= R.p.length; k++) { if (me !== token) return; pr.textContent = R.p.slice(0, k); await wait(28 + Math.random() * 30); }
      for (const stp of R.steps) {
        if (me !== token) return; const li = mk('li'); li.textContent = stp.t; log.append(li); await wait(350); if (me !== token) return;
        if (stp.a) { const from = { ...cur.a }, keys = new Set([...Object.keys(from), ...Object.keys(stp.a)]); await tween((k) => { if (me !== token) return; const a = {}; keys.forEach((q) => { a[q] = (from[q] || 0) + ((stp.a[q] || 0) - (from[q] || 0)) * k; }); cur.a = a; }, 800); }
        if (stp.d === 'stars') await tween((k) => { if (me === token) cur.stars = k; }, 1200);
        if (stp.d === 'cactus') await tween((k) => { if (me === token) cur.cactus = k; }, 900);
        li.classList.add('done');
      }
    };
    RUNS.forEach((r, i) => button(chips, r.p, () => start(i)));
    scene.then(async (sc) => {
      s = sc; eng = await engine;
      for (let k = 0; k < 400 && stars.length < 70; k++) { const x = Math.random() * PW, y = Math.random() * PH; if (s.sky[(y | 0) * PW + (x | 0)] === 255 && y < s.ridge[x | 0] - 14 && Math.hypot(x - s.sun.x, y - s.sun.y) > 50) stars.push([x, y, 0.5 + Math.random() * 1.2]); }
      render();
      const once = new IntersectionObserver(([e]) => { if (e.isIntersecting) { start(0); once.disconnect(); } }, { threshold: 0.5 }); once.observe(pad);
    });
  };

  FX.gif = (b, pad) => {
    const N = 16, [cv, g] = stage(pad), strip = mk('div', 'strip', Array.from({ length: N }, () => '<i></i>').join('')), lab = label(pad, 'Building frames…');
    pad.append(strip); const ticks = [...strip.children], frames = [];
    let cur = -1, last = 0, touched = 0;
    const frame = (i) => { if (i === cur || !frames[i]) return; cur = i; g.drawImage(frames[i], 0, 0); ticks.forEach((x, k) => x.classList.toggle('on', k === i)); lab.textContent = `frame ${i + 1} / ${N} · 8 fps`; };
    scene.then(async (s) => {
      const eng = await engine, sunC = mk('canvas'); sunC.width = PW; sunC.height = PH; const sg = sunC.getContext('2d');
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1), f = mk('canvas'); f.width = PW; f.height = PH; const fg = f.getContext('2d', { willReadFrequently: true });
        fg.putImageData(s.clean, 0, 0);
        const y = s.sun.y - 50 + t * 150, r = 26;
        sg.globalCompositeOperation = 'source-over'; sg.clearRect(0, 0, PW, PH);
        const gl = sg.createRadialGradient(s.sun.x, y, r, s.sun.x, y, 190); gl.addColorStop(0, `rgb(255 214 160/${0.55 * (1 - t * 0.7)})`); gl.addColorStop(1, 'rgb(255 190 130/0)'); sg.fillStyle = gl; sg.fillRect(0, 0, PW, PH);
        sg.fillStyle = '#fde3b8'; sg.beginPath(); sg.arc(s.sun.x, y, r, 0, 7); sg.fill();
        sg.globalCompositeOperation = 'destination-in'; sg.drawImage(s.skyC, 0, 0);
        fg.drawImage(sunC, 0, 0);
        if (eng) { const d = fg.getImageData(0, 0, PW, PH); eng.adjust(d.data, PW, PH, { exposure: -0.85 * t ** 1.4, temperature: 25 * (1 - t) - 35 * t, saturation: -18 * t }); fg.putImageData(d, 0, 0); }
        const sa = clamp((t - 0.55) / 0.45, 0, 1);
        if (sa) { fg.fillStyle = `rgb(255 250 235/${sa * 0.8})`; for (let k = 0; k < 60; k++) { const x = (k * 97.3) % PW, yy = (k * 53.7) % (PH * 0.45); if (s.sky[(yy | 0) * PW + (x | 0)] === 255) { fg.beginPath(); fg.arc(x, yy, 0.6 + (k % 3) * 0.4, 0, 7); fg.fill(); } } }
        frames.push(f);
      }
      frame(0); go();
    });
    const scrub = (p) => { touched = performance.now(); frame(clamp(Math.floor(p.x / PW * N), 0, N - 1)); };
    drag(pad, cv, { down: scrub, move: scrub, hover: scrub });
    const go = animator(pad, (t) => { if (calm || !frames.length) return false; if (t - touched > 1500 && t - last > 125) { last = t; frame((cur + 1) % N); } return true; });
  };

  FX.video = (b, pad) => {
    const D = 6, VW = 640, VH = 330, [cv, g] = stage(pad, VW, VH);
    pad.insertAdjacentHTML('beforeend', '<div class="vtl"><span class="c a">Dusk</span><span class="c b">Night</span><span class="c t">Title</span><i class="vph"></i></div>');
    const ph = pad.querySelector('.vph'), tc = label(pad, '00:00.0'), tl = pad.querySelector('.vtl');
    let t = 0, touched = 0, last = 0, A = null, B = null;
    const draw = () => {
      if (!A) return; const fade = clamp((t - 2.64) / 0.72, 0, 1);
      g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, VW, VH);
      if (fade < 1) coverDraw(g, A, VW, VH, 1.04 + t * 0.03, -t * 6, 0);
      if (fade > 0) { g.globalAlpha = fade; coverDraw(g, B, VW, VH, 1.14 - t * 0.015, (t - 3) * 8, 0); g.globalAlpha = 1; }
      const ta = clamp(Math.min((t - 0.4) / 0.4, (2.4 - t) / 0.4), 0, 1);
      if (ta > 0) { g.save(); g.globalAlpha = ta; g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '58px Rye, Georgia, serif'; g.shadowColor = 'rgb(0 0 0/.6)'; g.shadowBlur = 18; g.fillText('West Edit', VW / 2, VH * 0.58); g.restore(); }
      ph.style.left = `${t / D * 100}%`; tc.textContent = `00:0${Math.floor(t)}.${Math.floor(t * 10) % 10}${fade > 0 && fade < 1 ? ' · cross-fade' : ''}`;
    };
    scene.then(async (s) => {
      const eng = await engine, a = mk('canvas'), bb = mk('canvas'); a.width = bb.width = PW; a.height = bb.height = PH;
      a.getContext('2d').putImageData(s.base, 0, 0);
      const n = graded(eng, s.clean, { exposure: -0.75, temperature: -50, saturation: -20, contrast: 6 }), bg = bb.getContext('2d'); bg.putImageData(n, 0, 0);
      bg.fillStyle = 'rgb(255 250 235/.85)'; for (let k = 0; k < 80; k++) { const x = (k * 131.7) % PW, y = (k * 71.3) % (PH * 0.5); if (s.sky[(y | 0) * PW + (x | 0)] === 255) { bg.beginPath(); bg.arc(x, y, 0.6 + (k % 3) * 0.45, 0, 7); bg.fill(); } }
      if (!eng) { bg.globalCompositeOperation = 'multiply'; bg.fillStyle = '#334'; bg.fillRect(0, 0, PW, PH); }
      A = a; B = bb; draw(); go();
    });
    const scrub = (e) => { const r = pad.getBoundingClientRect(); touched = performance.now(); t = clamp((e.clientX - r.left) / r.width, 0, 0.999) * D; draw(); };
    drag(pad, cv, { down: (p, e) => scrub(e), move: (p, e) => scrub(e), hover: (p, e) => scrub(e) });
    const go = animator(pad, (now) => { if (calm || !A) return false; if (now - touched > 1500) { t = (t + Math.min(0.05, (now - (last || now)) / 1000)) % D; draw(); } last = now; return true; });
    document.fonts.ready.then(draw); tl.setAttribute('aria-hidden', 'true');
  };

  /* ---------- bodies: pick up, swing, spring home. No collisions. ---------- */
  [...table.querySelectorAll('.card')].forEach((el) => {
    const pad = el.querySelector('.pad'), tilt = parseFloat(el.style.getPropertyValue('--tilt')) || 0;
    const b = { el, tilt, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, r: tilt, vr: 0, sc: 1, vs: 0, rx: 0, ry: 0, vrx: 0, vry: 0, held: false, hover: false, overPad: false, hu: 0.5, hv: 0.5, ox: 0, oy: 0, hist: [], w: 0, h: 0, idle: true };
    bodies.push(b);
    if (pad) FX[el.dataset.fx]?.(b, pad);
    let start = { x: 0, y: 0 };
    el.addEventListener('pointerdown', (e) => {
      if (calm || e.button !== 0 || e.target.closest('.pad')) return;
      try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ };
      const r = el.getBoundingClientRect(); b.w = el.offsetWidth; b.h = el.offsetHeight;
      b.ox = clamp(e.clientX - r.left, 0, b.w); b.oy = clamp(e.clientY - r.top, 0, b.h);
      start = { x: e.clientX - b.x, y: e.clientY - b.y }; b.tx = b.x; b.ty = b.y;
      b.hist = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
      b.held = true; el.classList.add('held'); kick();
    });
    el.addEventListener('pointermove', (e) => {
      if (b.held) {
        b.tx = e.clientX - start.x; b.ty = e.clientY - start.y;
        const now = performance.now(); b.hist.push({ x: e.clientX, y: e.clientY, t: now }); while (b.hist.length > 2 && now - b.hist[0].t > 90) b.hist.shift();
      } else if (e.pointerType === 'mouse' && !calm) {
        const r = el.getBoundingClientRect();
        b.hu = clamp((e.clientX - r.left) / r.width, 0, 1); b.hv = clamp((e.clientY - r.top) / r.height, 0, 1);
        b.hover = true; b.overPad = !!e.target.closest('.pad'); kick();
      }
    });
    el.addEventListener('pointerleave', () => { b.hover = false; kick(); });
    const drop = () => {
      if (!b.held) return; b.held = false; el.classList.remove('held');
      const now = performance.now(), a = b.hist[0], z = b.hist[b.hist.length - 1], dt = Math.max(16, z.t - a.t), fresh = now - z.t < 80;
      // a throw only adds a little swing; the card always heads straight home
      b.vx = fresh ? clamp((z.x - a.x) / dt * 16.7, -30, 30) : 0; b.vy = fresh ? clamp((z.y - a.y) / dt * 16.7, -30, 30) : 0;
      kick();
    };
    el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop); el.addEventListener('lostpointercapture', drop);
  });

  function loop() {
    raf = 0; if (!shown) return;
    let busy = false;
    for (const b of bodies) {
      const { el } = b;
      if (b.held) { b.vx = (b.vx + (b.tx - b.x) * 0.24) * 0.7; b.vy = (b.vy + (b.ty - b.y) * 0.24) * 0.7; }
      else { b.vx = (b.vx - b.x * 0.1) * 0.78; b.vy = (b.vy - b.y * 0.1) * 0.78; }
      b.x += b.vx; b.y += b.vy;
      const swing = (b.held ? b.tilt * 0.3 : b.tilt) + clamp(-b.vx * (b.held ? 1.4 : 0.5), -20, 20);
      b.vr = clamp((b.vr + (swing - b.r) * 0.16) * 0.8, -6, 6); b.r = clamp(b.r + b.vr, -24, 24);
      b.vs = (b.vs + ((b.held ? 1.04 : 1) - b.sc) * 0.25) * 0.68; b.sc += b.vs;
      // lean toward the cursor over the text; stay flat over the pad so the tools stay precise
      let trx = 0, try_ = 0;
      if (b.hover && !b.held && !b.overPad) { trx = (0.5 - b.hv) * 10; try_ = (b.hu - 0.5) * 12; }
      if (b.held) { trx += clamp(-b.vy * 0.7, -18, 18); try_ += clamp(b.vx * 0.7, -18, 18); }
      b.vrx = (b.vrx + (trx - b.rx) * 0.14) * 0.75; b.rx += b.vrx;
      b.vry = (b.vry + (try_ - b.ry) * 0.14) * 0.75; b.ry += b.vry;
      const away = Math.abs(b.x) + Math.abs(b.y) + Math.abs(b.vx) + Math.abs(b.vy);
      const moving = b.held || away + Math.abs(b.r - b.tilt) + Math.abs(b.vr) + Math.abs(b.rx) + Math.abs(b.ry) + Math.abs(b.sc - 1) > 0.05 || (b.hover && !b.overPad);
      el.classList.toggle('flying', !b.held && away > 0.5);
      if (moving) {
        el.style.transformOrigin = b.held ? `${b.ox}px ${b.oy}px` : '';
        el.style.transform = `translate3d(${b.x.toFixed(2)}px,${b.y.toFixed(2)}px,0) perspective(900px) rotateX(${b.rx.toFixed(2)}deg) rotateY(${b.ry.toFixed(2)}deg) rotate(${b.r.toFixed(2)}deg) scale(${b.sc.toFixed(4)})`;
        el.style.setProperty('--gx', `${b.hu * 100}%`); el.style.setProperty('--gy', `${b.hv * 100}%`);
        el.style.setProperty('--go', clamp((b.hover && !b.overPad ? 0.8 : 0) + (Math.abs(b.rx) + Math.abs(b.ry)) / 20, 0, 1).toFixed(2));
        b.idle = false; busy = true;
      } else if (!b.idle) {
        el.style.transform = ''; el.style.transformOrigin = ''; el.style.setProperty('--go', 0); el.classList.remove('flying');
        b.x = b.y = b.vx = b.vy = b.rx = b.ry = b.vr = b.vrx = b.vry = b.vs = 0; b.sc = 1; b.r = b.tilt; b.idle = true;
      }
    }
    if (busy) raf = requestAnimationFrame(loop);
  }
  whenVisible(table, (v) => { shown = v; if (v) kick(); });
})();


/* Mini West Edit: a small copy of the app's editor. Every control works on the photo,
   and every pixel operation runs in the Rust engine (canvas fallbacks if it fails to load). */
(async () => {
  const app = document.getElementById('app'); if (!app) return;
  const cv = document.getElementById('ed'), stage = cv.parentElement, ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
  const split = stage.querySelector('.split'), knob = split.querySelector('.knob'), textsEl = stage.querySelector('.ed-texts');
  const optsEl = app.querySelector('.app-opts'), layersEl = app.querySelector('.app-layers');
  const stEng = app.querySelector('.st-eng'), stXY = app.querySelector('.st-xy'), stLayers = app.querySelector('.st-layers'), stMsg = app.querySelector('.st-msg');
  const cursor = mk('div', 'ed-cursor'); stage.append(cursor);
  const img = await photoP;
  const bctx = mk('canvas'); bctx.width = W; bctx.height = H; const bg = bctx.getContext('2d', { willReadFrequently: true }); coverDraw(bg, img, W, H);
  const orig = bg.getImageData(0, 0, W, H);
  const origC = mk('canvas'); origC.width = W; origC.height = H; origC.getContext('2d').putImageData(orig, 0, 0);
  const paint = mk('canvas'); paint.width = W; paint.height = H; const pctx = paint.getContext('2d', { willReadFrequently: true });
  const eng = await engine;
  stEng.textContent = eng ? 'Rust engine · WebAssembly' : 'Canvas preview (engine unavailable)'; stEng.classList.toggle('ok', !!eng);
  if (!eng) app.querySelectorAll('[data-tool=liquify],[data-tool=twirl],[data-tool=filters]').forEach((b) => b.remove());

  /* document state */
  const warped = new ImageData(new Uint8ClampedArray(orig.data), W, H);
  const ADJ = [['exposure', 'Exposure', -1, 1, 0.05], ['contrast', 'Contrast', -60, 60, 1], ['saturation', 'Saturation', -100, 100, 1], ['temperature', 'Temperature', -100, 100, 1]];
  const FILTERS = [[-1, 'None'], [8, 'Glow', 12, 1.2], [6, 'Oil paint', 3, 20], [7, 'Halftone', 6, 45], [10, 'Wave', 6, 50], [16, 'Sepia', 0.8], [3, 'Posterize', 6], [0, 'Motion blur', 0, 14]];
  const FP = { 8: [['Radius', 2, 30, 1], ['Intensity', 0, 2, 0.05]], 6: [['Radius', 1, 6, 1], ['Levels', 4, 40, 1]], 7: [['Dot size', 3, 14, 1], ['Angle', 0, 90, 1]], 10: [['Amplitude', 0, 20, 1], ['Wavelength', 10, 120, 1]], 16: [['Amount', 0, 1, 0.05]], 3: [['Levels', 2, 12, 1]], 0: [['Angle', 0, 180, 1], ['Distance', 0, 40, 1]] };
  const fpInit = () => FILTERS.map((f) => [f[2] || 0, f[3] || 0]);
  const st = { adj: { exposure: 0, contrast: 0, saturation: 0, temperature: 0 }, filter: 0, fp: fpInit(), texts: [], vis: { photo: true, paint: true } };
  let tool = 'brush', color = '#f4e9d8', size = 40, strength = 0.8, textSize = 44, comparing = false, splitX = 0.5, raf = 0, refilter = true, nextId = 1;
  const out = new ImageData(W, H), tmp = mk('canvas'); tmp.width = W; tmp.height = H; const tctx = tmp.getContext('2d');
  const say = (m) => { stMsg.textContent = m; };

  /* history: whole-state snapshots, capped */
  const undo = [], redo = [];
  const snap = () => ({ warped: new Uint8ClampedArray(warped.data), paint: pctx.getImageData(0, 0, W, H), adj: { ...st.adj }, filter: st.filter, fp: st.fp.map((a) => [...a]), texts: st.texts.map((t) => ({ ...t })), vis: { ...st.vis } });
  let cur = snap();
  const commit = (msg) => { undo.push(cur); if (undo.length > 24) undo.shift(); redo.length = 0; cur = snap(); say(msg); sync(); };
  const restore = (s) => { warped.data.set(s.warped); pctx.putImageData(s.paint, 0, 0); st.adj = { ...s.adj }; st.filter = s.filter; st.fp = s.fp.map((a) => [...a]); st.texts = s.texts.map((t) => ({ ...t })); st.vis = { ...s.vis }; cur = s; renderTexts(); options(); redraw(true); sync(); };
  const doUndo = () => { if (!undo.length) return; redo.push(cur); restore(undo.pop()); say('Undo'); };
  const doRedo = () => { if (!redo.length) return; undo.push(cur); restore(redo.pop()); say('Redo'); };

  /* render: photo layer (warp, filter, adjustments) + paint layer; text layers are live DOM on top */
  const render = () => {
    raf = 0;
    if (refilter) {
      out.data.set(warped.data);
      const f = FILTERS[st.filter];
      if (eng && f[0] >= 0) eng.fx(out.data, W, H, f[0], st.fp[st.filter][0], st.fp[st.filter][1], 0);
      if (Object.values(st.adj).some(Boolean)) {
        if (eng) eng.adjust(out.data, W, H, st.adj);
      }
      tctx.putImageData(out, 0, 0); refilter = false;
    }
    ctx.clearRect(0, 0, W, H);
    if (st.vis.photo) {
      ctx.filter = !eng && Object.values(st.adj).some(Boolean) ? `brightness(${1 + st.adj.exposure * 0.5}) contrast(${1 + st.adj.contrast / 100}) saturate(${1 + st.adj.saturation / 100})` : 'none';
      ctx.drawImage(tmp, 0, 0); ctx.filter = 'none';
    }
    if (st.vis.paint) ctx.drawImage(paint, 0, 0);
    if (comparing) { const sw = Math.round(W * splitX); if (sw > 0) { ctx.clearRect(0, 0, sw, H); ctx.drawImage(origC, 0, 0, sw, H, 0, 0, sw, H); } }
  };
  const redraw = (re) => { if (re) refilter = true; if (!raf) raf = requestAnimationFrame(render); };

  /* layers panel */
  const EYE = '<svg class="ico" viewBox="0 0 24 24"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const sync = () => {
    const rows = [...st.texts].reverse().map((t) => ({ id: 't' + t.id, name: `T  ${t.text}`, on: t.on })).concat([{ id: 'paint', name: 'Paint', on: st.vis.paint }, { id: 'photo', name: 'Photo', on: st.vis.photo }]);
    layersEl.innerHTML = rows.map((r) => `<li><button type="button" class="eye" aria-pressed="${r.on}" data-layer="${r.id}" aria-label="Show ${r.name.replace('T  ', 'text ')}">${EYE}</button><span>${r.name.replace(/</g, '&lt;')}</span></li>`).join('');
    stLayers.textContent = `${rows.length} layers`;
    app.querySelectorAll('[data-cmd=undo]').forEach((b) => { b.disabled = !undo.length; });
    app.querySelectorAll('[data-cmd=redo]').forEach((b) => { b.disabled = !redo.length; });
  };
  layersEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-layer]'); if (!b) return; const id = b.dataset.layer;
    if (id[0] === 't') { const t = st.texts.find((x) => 't' + x.id === id); t.on = !t.on; renderTexts(); } else { st.vis[id] = !st.vis[id]; redraw(false); }
    commit('Layer visibility');
  });

  /* text layers */
  const renderTexts = () => {
    textsEl.innerHTML = '';
    st.texts.forEach((t) => {
      const el = mk('div', 'ed-text'); el.textContent = t.text; el.hidden = !t.on;
      el.style.left = `${t.x * 100}%`; el.style.top = `${t.y * 100}%`; el.style.fontSize = `calc(${t.size / W * 100} * var(--sw, 1%))`; el.style.color = t.color;
      el.dataset.id = t.id; textsEl.append(el);
    });
    fit();
  };
  const fit = () => { stage.style.setProperty('--sw', `${stage.clientWidth / 100}px`); };
  new ResizeObserver(fit).observe(stage);
  let tdrag = null;
  textsEl.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.ed-text'); if (!el || el.isContentEditable || e.button) return;
    e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ };
    const t = st.texts.find((x) => x.id === +el.dataset.id); tdrag = { el, t, sx: e.clientX, sy: e.clientY, x: t.x, y: t.y, moved: false };
  });
  textsEl.addEventListener('pointermove', (e) => {
    if (!tdrag) return; const r = stage.getBoundingClientRect(), dx = e.clientX - tdrag.sx, dy = e.clientY - tdrag.sy;
    if (Math.hypot(dx, dy) > 3) tdrag.moved = true;
    tdrag.t.x = clamp(tdrag.x + dx / r.width, 0.02, 0.98); tdrag.t.y = clamp(tdrag.y + dy / r.height, 0.04, 0.98);
    tdrag.el.style.left = `${tdrag.t.x * 100}%`; tdrag.el.style.top = `${tdrag.t.y * 100}%`;
  });
  const tup = () => { if (!tdrag) return; const d = tdrag; tdrag = null; if (d.moved) commit('Move text'); else edit(d.el, d.t); };
  textsEl.addEventListener('pointerup', tup); textsEl.addEventListener('pointercancel', tup);
  const edit = (el, t) => {
    el.contentEditable = 'true'; el.spellcheck = false; el.focus();
    const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r);
    const done = () => { el.removeEventListener('blur', done); el.contentEditable = 'false'; const v = el.textContent.trim().slice(0, 30); if (!v) { st.texts = st.texts.filter((x) => x !== t); renderTexts(); commit('Delete text'); return; } if (v !== t.text) { t.text = v; commit('Edit text'); } el.textContent = v; };
    el.addEventListener('blur', done);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); el.blur(); } });
  };

  /* tool options in the right panel */
  const slider = (key, label, min, max, step, val) => `<label class="app-sl"><span>${label}<b>${val}</b></span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-k="${key}" /></label>`;
  const options = () => {
    const name = { brush: 'Brush', eraser: 'Eraser', liquify: 'Liquify', twirl: 'Twirl', adjust: 'Adjustments', filters: 'Filters', text: 'Text' }[tool];
    let h = `<h4>${name}</h4>`;
    if (['brush', 'eraser', 'liquify', 'twirl'].includes(tool)) h += slider('size', 'Size', 8, 140, 1, size);
    if (tool === 'liquify' || tool === 'twirl') h += slider('strength', 'Strength', 0.1, 1, 0.05, strength);
    if (tool === 'brush') h += `<div class="app-sw" role="radiogroup" aria-label="Colour">${['#f4e9d8', '#ff7a2f', '#4fc3ff', '#111111'].map((c) => `<button type="button" role="radio" aria-checked="${c === color}" style="--c:${c}" data-c="${c}" aria-label="Colour ${c}"></button>`).join('')}</div>`;
    if (tool === 'eraser') h += '<p class="app-hint">Erases paint and restores warped pixels from the original.</p>';
    if (tool === 'liquify') h += '<p class="app-hint">Drag to push pixels.</p>';
    if (tool === 'twirl') h += '<p class="app-hint">Hold or drag to twist.</p>';
    if (tool === 'adjust') h += ADJ.map(([k, l, a, b, s]) => slider(k, l, a, b, s, st.adj[k])).join('') + '<button type="button" class="app-btn" data-act="adj-reset">Reset adjustments</button>';
    if (tool === 'filters') {
      h += `<div class="app-fl">${FILTERS.map((f, i) => `<button type="button" aria-pressed="${i === st.filter}" data-f="${i}">${f[1]}</button>`).join('')}</div>`;
      (FP[FILTERS[st.filter][0]] || []).forEach(([l, a, b, stp], i) => { h += slider(`fp${i}`, l, a, b, stp, st.fp[st.filter][i]); });
    }
    if (tool === 'text') h += slider('tsize', 'Size', 18, 90, 1, textSize) + `<div class="app-sw" role="radiogroup" aria-label="Text colour">${['#ffffff', '#f4e9d8', '#ff7a2f'].map((c) => `<button type="button" role="radio" aria-checked="${c === color}" style="--c:${c}" data-c="${c}" aria-label="Colour ${c}"></button>`).join('')}</div><p class="app-hint">Click the photo to add text. Drag to move, click to edit.</p>`;
    optsEl.innerHTML = h;
  };
  optsEl.addEventListener('input', (e) => {
    const k = e.target.dataset.k; if (!k) return; const v = +e.target.value; e.target.previousElementSibling.querySelector('b').textContent = v;
    if (k === 'size') size = v; else if (k === 'tsize') textSize = v; else if (k === 'strength') strength = v; else if (k[0] === 'f' && k[1] === 'p') { st.fp[st.filter][+k[2]] = v; redraw(true); } else { st.adj[k] = v; redraw(true); }
  });
  optsEl.addEventListener('change', (e) => { const k = e.target.dataset.k; if (k && k in st.adj) commit(`Adjust ${k}`); else if (k?.startsWith('fp')) commit(`${FILTERS[st.filter][1]}: ${e.target.previousElementSibling.firstChild.textContent}`); });
  optsEl.addEventListener('click', (e) => {
    const c = e.target.closest('[data-c]'), f = e.target.closest('[data-f]'), a = e.target.closest('[data-act]');
    if (c) { color = c.dataset.c; options(); }
    if (f) { st.filter = +f.dataset.f; redraw(true); options(); commit(`Filter: ${FILTERS[st.filter][1]}`); }
    if (a) { Object.keys(st.adj).forEach((k) => { st.adj[k] = 0; }); redraw(true); options(); commit('Reset adjustments'); }
  });
  const setTool = (t) => {
    if (!app.querySelector(`[data-tool=${t}]`)) return; tool = t;
    app.querySelectorAll('[data-tool]').forEach((x) => x.setAttribute('aria-checked', x.dataset.tool === t));
    stage.dataset.tool = t; if (t === 'text' && !['#ffffff', '#f4e9d8', '#ff7a2f'].includes(color)) color = '#ffffff'; options();
  };
  app.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

  /* painting and warping on the canvas */
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H, k: W / r.width }; };
  let last = null, held = false, spin = 0, liq = null, dirty = false;
  const write = (r) => { for (let row = 0; row < r.h; row++) warped.data.set(r.data.subarray(row * r.w * 4, (row + 1) * r.w * 4), ((r.y + row) * W + r.x) * 4); };
  const restoreDab = (x, y) => { // eraser: blend the original back in with a soft round brush
    const R = size / 2, x0 = Math.max(0, x - R | 0), y0 = Math.max(0, y - R | 0), x1 = Math.min(W - 1, x + R | 0), y1 = Math.min(H - 1, y + R | 0), d = warped.data, o = orig.data;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const q = Math.hypot(i - x, j - y) / R; if (q >= 1) continue; const a = (1 - q * q) * 0.5, p = (j * W + i) * 4; for (let c = 0; c < 3; c++) d[p + c] += (o[p + c] - d[p + c]) * a; }
  };
  const stroke = (p) => {
    const prev = last || p; last = p; dirty = true;
    if (tool === 'brush' || tool === 'eraser') {
      pctx.save(); pctx.lineCap = pctx.lineJoin = 'round'; pctx.lineWidth = size * (tool === 'brush' ? 0.5 : 1);
      if (tool === 'eraser') pctx.globalCompositeOperation = 'destination-out'; pctx.strokeStyle = color;
      pctx.beginPath(); pctx.moveTo(prev.x, prev.y); pctx.lineTo(p.x + 0.01, p.y); pctx.stroke(); pctx.restore();
      if (tool === 'eraser') { const n = Math.max(1, Math.ceil(Math.hypot(p.x - prev.x, p.y - prev.y) / 4)); for (let i = 1; i <= n; i++) restoreDab(prev.x + (p.x - prev.x) * i / n, prev.y + (p.y - prev.y) * i / n); redraw(true); } else redraw(false);
      return;
    }
    if (!liq) return;
    const n = Math.max(1, Math.ceil(Math.hypot(p.x - prev.x, p.y - prev.y) / 6));
    for (let i = 1; i <= n; i++) {
      const r = liq.dab(prev.x + (p.x - prev.x) * i / n, prev.y + (p.y - prev.y) * i / n, (p.x - prev.x) / n, (p.y - prev.y) / n, tool === 'twirl' ? 4 : 0, size * 1.6, 0.35, tool === 'twirl' ? strength * 0.25 : strength);
      if (r) write(r);
    }
    redraw(true);
  };
  const hold = () => { spin = 0; if (!held || !last || tool !== 'twirl') return; stroke(last); spin = requestAnimationFrame(hold); };
  cv.addEventListener('pointerdown', (e) => {
    if (comparing || e.button) return;
    if (tool === 'adjust' || tool === 'filters') { say(tool === 'adjust' ? 'Use the sliders on the right' : 'Pick a filter on the right'); return; }
    if (tool === 'text') {
      e.preventDefault();
      const p = pos(e), t = { id: nextId++, text: 'Howdy', x: p.x / W, y: p.y / H, size: textSize, color, on: true };
      st.texts.push(t); renderTexts(); commit('Add text'); edit(textsEl.lastChild, t); return;
    }
    cv.setPointerCapture(e.pointerId); held = true; last = null; dirty = false;
    if ((tool === 'liquify' || tool === 'twirl') && eng) { liq?.dispose(); liq = eng.liquify(warped.data, W, H); }
    stroke(pos(e)); if (!spin) spin = requestAnimationFrame(hold);
  });
  cv.addEventListener('pointermove', (e) => {
    const r = cv.getBoundingClientRect(), p = pos(e);
    stXY.textContent = `X ${Math.floor(clamp(p.x, 0, W - 1))} · Y ${Math.floor(clamp(p.y, 0, H - 1))}`;
    const ring = ['brush', 'eraser', 'liquify', 'twirl'].includes(tool) && !comparing && e.pointerType !== 'touch';
    const d = tool === 'brush' ? size * 0.5 : tool === 'eraser' ? size : size * 1.6;
    cursor.style.width = cursor.style.height = `${d / p.k}px`;
    cursor.style.left = `${e.clientX - r.left}px`; cursor.style.top = `${e.clientY - r.top}px`; cursor.style.opacity = ring ? 1 : 0;
    if (held) stroke(p);
  });
  const up = () => { if (!held) return; held = false; last = null; if (dirty) commit({ brush: 'Brush stroke', eraser: 'Erase', liquify: 'Liquify', twirl: 'Twirl' }[tool]); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', () => { cursor.style.opacity = 0; stXY.textContent = ''; });

  /* compare, menus, commands, shortcuts */
  const setSplit = (v) => { splitX = clamp(v, 0, 1); split.style.setProperty('--split', `${splitX * 100}%`); knob.setAttribute('aria-valuenow', Math.round(splitX * 100)); redraw(false); };
  const toggleCompare = () => { comparing = !comparing; app.querySelectorAll('.app-ib[data-cmd=compare]').forEach((b) => b.setAttribute('aria-pressed', comparing)); split.hidden = !comparing; textsEl.hidden = comparing; setSplit(0.5); say(comparing ? 'Comparing with the original' : ''); };
  split.addEventListener('pointerdown', (e) => { split.setPointerCapture(e.pointerId); const r = split.getBoundingClientRect(); setSplit((e.clientX - r.left) / r.width); });
  split.addEventListener('pointermove', (e) => { if (e.buttons) { const r = split.getBoundingClientRect(); setSplit((e.clientX - r.left) / r.width); } });
  knob.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') setSplit(splitX - 0.05); if (e.key === 'ArrowRight') setSplit(splitX + 0.05); });
  const resetDoc = () => { warped.data.set(orig.data); pctx.clearRect(0, 0, W, H); Object.keys(st.adj).forEach((k) => { st.adj[k] = 0; }); st.filter = 0; st.fp = fpInit(); st.texts = []; st.vis = { photo: true, paint: true }; renderTexts(); options(); redraw(true); commit('Reverted to original'); };
  const CMD = { undo: doUndo, redo: doRedo, compare: toggleCompare, reset: resetDoc };
  const menus = [...app.querySelectorAll('.app-menu')];
  const closeMenus = () => menus.forEach((m) => { m.lastElementChild.hidden = true; m.firstElementChild.setAttribute('aria-expanded', 'false'); });
  menus.forEach((m) => m.firstElementChild.addEventListener('click', (e) => { e.stopPropagation(); const open = m.lastElementChild.hidden; closeMenus(); m.lastElementChild.hidden = !open; m.firstElementChild.setAttribute('aria-expanded', open); }));
  document.addEventListener('click', closeMenus);
  app.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => { closeMenus(); CMD[b.dataset.cmd](); }));
  const active = () => app.matches(':hover') || app.contains(document.activeElement);
  addEventListener('keydown', (e) => {
    if (!active() || e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); return; }
    if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); doRedo(); return; }
    if (mod || e.altKey) return;
    const t = { b: 'brush', e: 'eraser', y: 'liquify', a: 'adjust', t: 'text' }[k]; if (t) { setTool(t); return; }
    if (k === '\\') toggleCompare();
    if (k === '[' || k === ']') { size = clamp(size + (k === ']' ? 8 : -8), 8, 140); options(); }
  });

  setTool('brush'); sync(); redraw(true); say('Ready');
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

/* Easter egg: type "west" anywhere. A 25-second title sequence in five acts:
   I   Intrusion: the page glitches, a CRT powers on, rain falls through light, a terminal breaks in
       and a radar traces the network.
   II  Proof: three kinetic-type cards, cut together with whip pans.
   III Title: decryption, a datamosh, the rain converges into WEST EDIT and hits.
   IV  Flight: the CRT drops out and back in over a wireframe flythrough of the photo's own
       heightmap, then a portal opens on the title.
   V   The app: a full-screen copy of the page's editor boots and edits by itself, then the camera
       pulls back and lands exactly on the real editor.
   Pictures go through one WebGL post pass (barrel, chromatic aberration, phosphor bloom, scanlines,
   CRT power, datamosh, motion blur), with a plain canvas fallback. Sound is synthesized live with
   WebAudio and starts only from the keystrokes that typed "west". Esc or a click skips. */
(() => {
  const MUTE = 'westedit.egg.muted';
  const GLY = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン#*+=<>WESTEDIT01';
  const CODE = '{}[]()<>;=+-*/&|!?$#%@01ABCDEFabcdef';
  const LINES = ['> connecting to localhost… ok', '> injecting Rust engine… liquify.wasm ok', '> bypassing bloat… 0 MB of Electron found', '> uploading your photos… 0 KB (they stay on your computer)', '> unlocking 18 filters… done'];
  const FACTS = ['installer      1.6 MB', 'cold start     0.3 s', 'engine         Rust → wasm', 'filters        18', 'face mesh      21 points', 'telemetry      none', 'account        none', 'licence        MIT', 'workspaces     image · gif · video', 'gif encoder    rust, per-frame palettes', 'video export   h.264 + aac', 'liquify        lossless restore', 'undo           every step', 'platforms      win · mac · linux', 'web view       system (no chromium)'];
  const KINE = [['0 MB', 'OF ELECTRON'], ['167 KB', 'RUST ENGINE, IN WEBASSEMBLY'], ['NEVER LEAVE', 'YOUR PHOTOS STAY ON YOUR COMPUTER']];
  // the timeline, in ms
  const A = { on: 900, term: 1700, trace: 4300, w1: 6600, w2: 7900, w3: 9200, w4: 10500, mosh: 11500, conv: 11700, boom: 12700, off: 14000, on2: 14350, title2: 15400, portal: 16500, app: 16500, back: 27500 };
  // inside the app (ms after it starts booting): montage beats, then the hero shot
  const FIN = { montage: 5000, beat: 650, hero: 8250, fade: 10650, end: 11000 };
  const WHIP = 420;
  let run = null, buf = '';
  const ease2 = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const backOut = (t) => { t = clamp(t, 0, 1) - 1; return 1 + 2.2 * t * t * t + 1.2 * t * t; };
  const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);

  /* ---------------- sound: a small WebAudio engine ----------------
     master: buses -> compressor -> master gain -> limiter. A ducking bus carries the beds; a
     convolution reverb (impulse response generated here) takes sends. No square waves. */
  const S = (() => {
    let c = null, comp, out, duck, bed, fx, verb, nb = null, gb = null, level = 0.75;
    const live = new Set();
    let muted = localStorage.getItem(MUTE) === '1';
    const T = (at) => c.currentTime + (at || 0);
    const gain = (v = 1) => { const g = c.createGain(); g.gain.value = v; return g; };
    const biq = (type, f, q = 0.7) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const keep = (n, end) => { live.add(n); n.onended = () => live.delete(n); return n; };
    const osc = (type, f, t, end) => { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(end); return keep(o); };
    const nz = (t, end, off = Math.random()) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.start(t, off * 1.9); s.stop(end); return keep(s); };
    const env = (p, t, a, peak, d) => { p.setValueAtTime(0.0001, t); p.exponentialRampToValueAtTime(peak, t + a); p.exponentialRampToValueAtTime(0.0001, t + a + d); };
    const route = (n, o = {}) => {
      const p = c.createStereoPanner ? c.createStereoPanner() : gain(); if (p.pan) p.pan.value = o.pan || 0;
      n.connect(p); p.connect(gain(o.dry ?? 1)).connect(o.bus || fx);
      if (o.wet) p.connect(gain(o.wet)).connect(verb);
      return p;
    };
    const init = (vol) => {
      level = vol;
      if (!c) {
        try { c = new (window.AudioContext || window.webkitAudioContext)(); } catch { return false; }
        const set = (n, o) => { for (const k in o) n[k].value = o[k]; return n; };
        comp = set(c.createDynamicsCompressor(), { threshold: -20, knee: 10, ratio: 3.5, attack: 0.005, release: 0.3 });
        const lim = set(c.createDynamicsCompressor(), { threshold: -3, knee: 0, ratio: 20, attack: 0.001, release: 0.08 });
        out = gain(0); comp.connect(out).connect(lim).connect(c.destination);
        duck = gain(1); bed = gain(1); bed.connect(duck).connect(comp);
        fx = gain(1); fx.connect(comp);
        const n = Math.floor(c.sampleRate * 3.2), ir = c.createBuffer(2, n, c.sampleRate);
        for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) - lp) * (0.6 - 0.45 * i / n); d[i] = lp * Math.pow(1 - i / n, 3.2) * Math.min(1, i / (c.sampleRate * 0.012)); } }
        verb = c.createConvolver(); verb.buffer = ir; verb.connect(gain(0.45)).connect(comp);
        nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        // a short tone/noise bed that the glitch stutter slices into grains
        gb = c.createBuffer(1, c.sampleRate * 1.2, c.sampleRate); const e = gb.getChannelData(0);
        for (let i = 0; i < e.length; i++) { const s = i / c.sampleRate; e[i] = 0.35 * Math.sin(6.283 * 220 * s) * Math.sin(6.283 * 3 * s) + 0.25 * Math.sin(6.283 * 331 * s + Math.sin(6.283 * 7 * s) * 3) + 0.2 * Math.sin(6.283 * 587 * s) + 0.25 * (Math.random() * 2 - 1) * Math.abs(Math.sin(6.283 * 11 * s)); e[i] = Math.round(e[i] * 28) / 28; }
      }
      c.resume?.();
      out.gain.cancelScheduledValues(c.currentTime); out.gain.setTargetAtTime(muted ? 0 : level, c.currentTime, 0.12);
      return true;
    };
    const stop = (fade = 0.4) => {
      if (!c) return; const t = c.currentTime;
      out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, fade / 4);
      const nodes = [...live]; setTimeout(() => nodes.forEach((n) => { try { n.stop(); } catch { /* done */ } }), fade * 1000 + 80);
    };
    const mute = (m) => { muted = m; localStorage.setItem(MUTE, m ? '1' : '0'); if (c) out.gain.setTargetAtTime(m ? 0 : level, c.currentTime, 0.08); };
    const ducker = (at, amt, rel) => { const t = T(at); duck.gain.cancelScheduledValues(t); duck.gain.setTargetAtTime(amt, t, 0.012); duck.gain.setTargetAtTime(1, t + 0.1, rel); };
    const q = (fn) => (...a) => { if (c) try { fn(...a); } catch { /* never let sound break the film */ } };
    return {
      init, stop, mute, get muted() { return muted; },
      // a sub drone with slowly opening saw pad, under acts I and II
      drone: q((at, dur) => {
        const t = T(at), end = t + dur, g = gain(0), lp = biq('lowpass', 90, 2.5);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 2.5); g.gain.setValueAtTime(0.2, end - 1.6); g.gain.exponentialRampToValueAtTime(0.0001, end);
        lp.frequency.setValueAtTime(90, t); lp.frequency.exponentialRampToValueAtTime(520, end - 1);
        osc('sine', 41.2, t, end).connect(gain(0.9)).connect(g);
        for (const f of [82.4, 82.4 * 1.004, 123.5]) osc('sawtooth', f, t, end).connect(gain(0.22)).connect(lp);
        const lfo = osc('sine', 0.13, t, end), lg = gain(60); lfo.connect(lg).connect(lp.frequency);
        lp.connect(g); g.connect(bed);
      }),
      // a band-passed noise riser with a rising sine, sucked into the next hit
      riser: q((at, dur, peak = 0.12) => {
        const t = T(at), end = t + dur, bp = biq('bandpass', 250, 5), g = gain(0);
        bp.frequency.setValueAtTime(250, t); bp.frequency.exponentialRampToValueAtTime(5200, end);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, end - 0.05); g.gain.linearRampToValueAtTime(0.0001, end);
        nz(t, end).connect(bp).connect(g); route(g, { wet: 0.3, bus: bed });
        const o = osc('sine', 160, t, end), og = gain(0); o.frequency.exponentialRampToValueAtTime(760, end);
        og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(peak * 0.35, end - 0.05); og.gain.linearRampToValueAtTime(0.0001, end);
        o.connect(og); route(og, { wet: 0.4, bus: bed });
      }),
      // keyboard: a noise transient and a tiny tick, randomized
      click: q((at) => {
        const t = T(at), hp = biq('bandpass', 2400 + Math.random() * 2600, 1.1), g = gain(0);
        env(g.gain, t, 0.0015, 0.05 + Math.random() * 0.05, 0.02 + Math.random() * 0.015); nz(t, t + 0.05).connect(hp).connect(g);
        const b = gain(0); env(b.gain, t, 0.002, 0.05, 0.025); osc('sine', 150 + Math.random() * 60, t, t + 0.05).connect(b);
        route(g, { pan: (Math.random() - 0.5) * 0.5, wet: 0.04 }); route(b, { pan: 0 });
      }),
      // data chirp: a short FM sweep, band-limited
      chirp: q((at) => {
        const t = T(at), o = osc('sine', 1300 + Math.random() * 500, t, t + 0.12), g = gain(0);
        o.frequency.exponentialRampToValueAtTime(2800 + Math.random() * 600, t + 0.045); o.frequency.exponentialRampToValueAtTime(1900, t + 0.09);
        env(g.gain, t, 0.004, 0.03, 0.08); o.connect(biq('bandpass', 2200, 0.8)).connect(g); route(g, { pan: (Math.random() - 0.5) * 1.2, wet: 0.25 });
      }),
      // radar ping with a filtered feedback echo
      ping: q((at, pan = 0) => {
        const t = T(at), g = gain(0); env(g.gain, t, 0.003, 0.08, 1.3);
        osc('sine', 1180, t, t + 1.5).connect(g); const h = gain(0.25); osc('sine', 2365, t, t + 1.5).connect(h).connect(g);
        const d = c.createDelay(1); d.delayTime.value = 0.31; const fb = gain(0.36), lp = biq('lowpass', 1700);
        const p = route(g, { pan, wet: 0.3 }); p.connect(d); d.connect(lp).connect(fb).connect(d); lp.connect(gain(0.6)).connect(fx);
      }),
      // small kinetic-type impact
      hit: q((at, k = 1) => {
        const t = T(at), o = osc('sine', 78, t, t + 0.6), g = gain(0); o.frequency.exponentialRampToValueAtTime(36, t + 0.4); env(g.gain, t, 0.004, 0.32 * k, 0.45); o.connect(g); route(g, {});
        const n = gain(0), lp = biq('lowpass', 1800); lp.frequency.setValueAtTime(2600, t); lp.frequency.exponentialRampToValueAtTime(300, t + 0.3); env(n.gain, t, 0.002, 0.2 * k, 0.28); nz(t, t + 0.4).connect(lp).connect(n); route(n, { wet: 0.35 });
        ducker(at, 0.45, 0.25);
      }),
      // the braam: detuned saw brass through a slammed-open filter, a sub drop, a noise burst, long tail
      braam: q((at) => {
        const t = T(at), end = t + 4, lp = biq('lowpass', 160, 3), g = gain(0), sh = c.createWaveShaper();
        const cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(x * 2.2); } sh.curve = cv;
        lp.frequency.setValueAtTime(160, t); lp.frequency.exponentialRampToValueAtTime(1900, t + 0.14); lp.frequency.exponentialRampToValueAtTime(240, t + 3);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, end);
        for (const f of [55, 55.35, 54.7, 82.4, 110.1]) osc('sawtooth', f, t, end).connect(gain(0.2)).connect(lp);
        lp.connect(sh).connect(g); route(g, { wet: 0.55 });
        const s = osc('sine', 96, t, t + 2.4), sg = gain(0); s.frequency.exponentialRampToValueAtTime(27, t + 1.8); env(sg.gain, t, 0.006, 0.55, 2); s.connect(sg); route(sg, {});
        const nl = biq('lowpass', 2400), ng = gain(0); nl.frequency.setValueAtTime(2400, t); nl.frequency.exponentialRampToValueAtTime(220, t + 1.4); env(ng.gain, t, 0.003, 0.3, 1.3); nz(t, t + 1.6).connect(nl).connect(ng); route(ng, { wet: 0.8 });
        const tr = gain(0); env(tr.gain, t, 0.001, 0.12, 0.03); nz(t, t + 0.06).connect(biq('highpass', 3200)).connect(tr); route(tr, { wet: 0.4 });
        ducker(at, 0.12, 0.9);
      }),
      // whoosh: band-passed noise with a Doppler-like sweep up then down, panned across
      whoosh: q((at, dur = 0.5, from = -0.8, to = 0.8, peak = 0.22) => {
        const t = T(at), end = t + dur, bp = biq('bandpass', 300, 1.3), g = gain(0);
        bp.frequency.setValueAtTime(320, t); bp.frequency.exponentialRampToValueAtTime(2800, t + dur * 0.55); bp.frequency.exponentialRampToValueAtTime(420, end);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, end);
        nz(t, end).connect(bp).connect(g); const p = route(g, { wet: 0.25 }); if (p.pan) { p.pan.setValueAtTime(from, t); p.pan.linearRampToValueAtTime(to, end); }
      }),
      // glitch: granular stutter over the generated bed
      stutter: q((at, n = 10, peak = 0.11) => {
        let off = Math.random() * 1.1;
        for (let i = 0; i < n; i++) {
          const t = T(at) + i * 0.048, s = c.createBufferSource(), g = gain(0); s.buffer = gb;
          if (i % 3 === 0) off = Math.random() * 1.1; s.playbackRate.value = [1, 1, 2, 0.5, 1.5][(Math.random() * 5) | 0];
          g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.004); g.gain.setValueAtTime(peak, t + 0.036); g.gain.linearRampToValueAtTime(0.0001, t + 0.044);
          s.connect(biq('bandpass', 1300, 0.6)).connect(g); route(g, { pan: i % 2 ? 0.35 : -0.35, wet: 0.1 }); s.start(t, off); s.stop(t + 0.05); keep(s);
        }
      }),
      // CRT: power on thunk with a faint flyback whine; power off as a falling tone
      crtOn: q((at) => {
        const t = T(at), g = gain(0); env(g.gain, t, 0.004, 0.35, 0.3); const o = osc('sine', 62, t, t + 0.4); o.frequency.exponentialRampToValueAtTime(38, t + 0.3); o.connect(g); route(g, {});
        const n = gain(0); env(n.gain, t, 0.002, 0.12, 0.18); nz(t, t + 0.25).connect(biq('lowpass', 900)).connect(n); route(n, { wet: 0.2 });
        const w = gain(0); env(w.gain, t + 0.05, 0.2, 0.004, 1.4); osc('sine', 7800, t, t + 1.8).connect(w); route(w, {});
      }),
      crtOff: q((at) => {
        const t = T(at), o = osc('sine', 900, t, t + 0.45), g = gain(0); o.frequency.exponentialRampToValueAtTime(55, t + 0.35); env(g.gain, t, 0.004, 0.06, 0.38); o.connect(g); route(g, { wet: 0.3 });
        const p = gain(0); env(p.gain, t + 0.33, 0.001, 0.1, 0.05); nz(t + 0.33, t + 0.42).connect(biq('lowpass', 1200)).connect(p); route(p, {});
      }),
      // app boot: a soft FM bell arpeggio
      chime: q((at, k = 1) => {
        [659.25, 987.77, 1318.5].forEach((f, i) => {
          const t = T(at) + i * 0.07, o = osc('sine', f, t, t + 2.2), m = osc('sine', f * 2, t, t + 2.2), mg = gain(0), g = gain(0);
          mg.gain.setValueAtTime(f * 1.1, t); mg.gain.exponentialRampToValueAtTime(1, t + 1.2); m.connect(mg).connect(o.frequency);
          env(g.gain, t, 0.006, 0.06 * k, 1.9); o.connect(g); route(g, { pan: (i - 1) * 0.3, wet: 0.45 });
        });
      }),
      // tool foley
      brush: q((at) => {
        const t = T(at), bp = biq('bandpass', 900, 1.4), g = gain(0); bp.frequency.setValueAtTime(800, t); bp.frequency.exponentialRampToValueAtTime(2600, t + 0.7);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
        nz(t, t + 0.85).connect(bp).connect(g); const p = route(g, { wet: 0.15 }); if (p.pan) { p.pan.setValueAtTime(-0.4, t); p.pan.linearRampToValueAtTime(0.35, t + 0.8); }
      }),
      swirl: q((at, dur = 1) => {
        const t = T(at), end = t + dur, bp = biq('bandpass', 1100, 3), g = gain(0);
        const l = osc('sine', 7, t, end), lg = gain(650); l.connect(lg).connect(bp.frequency);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.2); g.gain.setValueAtTime(0.08, end - 0.3); g.gain.exponentialRampToValueAtTime(0.0001, end);
        nz(t, end).connect(bp).connect(g); const p = route(g, { wet: 0.25 });
        if (p.pan) { const pl = osc('sine', 1.4, t, end), pg = gain(0.6); pl.connect(pg).connect(p.pan); }
      }),
      shimmer: q((at) => {
        for (let i = 0; i < 14; i++) { const t = T(at) + i * 0.05 + Math.random() * 0.03, g = gain(0); env(g.gain, t, 0.004, 0.014, 0.5); osc('sine', 2200 + Math.random() * 3300, t, t + 0.6).connect(g); route(g, { pan: Math.random() * 1.6 - 0.8, wet: 0.5 }); }
        const t = T(at), hp = biq('highpass', 4000), g = gain(0); hp.frequency.setValueAtTime(3500, t); hp.frequency.exponentialRampToValueAtTime(9000, t + 0.9);
        env(g.gain, t, 0.15, 0.025, 0.8); nz(t, t + 1).connect(hp).connect(g); route(g, { wet: 0.4 });
      }),
      // finale beats
      stack: q((at) => { [116, 155, 207].forEach((f, i) => { const t = T(at) + i * 0.09, o = osc('sine', f, t, t + 0.4), g = gain(0); o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.25); env(g.gain, t, 0.003, 0.2, 0.3); o.connect(g); route(g, { pan: (i - 1) * 0.4, wet: 0.2 }); const n = gain(0); env(n.gain, t, 0.001, 0.05, 0.05); nz(t, t + 0.08).connect(biq('bandpass', 1800 + i * 600, 1)).connect(n); route(n, { pan: (i - 1) * 0.4 }); }); }),
      ticks: q((at, n = 21) => { for (let i = 0; i < n; i++) { const t = T(at) + i * 0.022, g = gain(0); env(g.gain, t, 0.001, 0.03, 0.03); osc('sine', 1400 + i * 70, t, t + 0.05).connect(g); route(g, { pan: Math.sin(i) * 0.6, wet: 0.15 }); } }),
      rattle: q((at) => { for (let i = 0; i < 14; i++) { const t = T(at) + i * 0.04, g = gain(0), bp = biq('bandpass', 2600 - i * 80, 2); env(g.gain, t, 0.001, 0.06, 0.025); nz(t, t + 0.04).connect(bp).connect(g); route(g, { pan: i % 2 ? 0.5 : -0.5 }); } }),
      scrub: q((at, dur = 0.6) => {
        const t = T(at), end = t + dur, bp = biq('bandpass', 700, 2), g = gain(0), l = osc('sine', 6, t, end), lg = gain(500); l.connect(lg).connect(bp.frequency);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, end); nz(t, end).connect(bp).connect(g); route(g, { wet: 0.15 });
        const o = osc('sine', 320, t + dur * 0.6, end), og = gain(0); o.frequency.exponentialRampToValueAtTime(70, end); env(og.gain, t + dur * 0.6, 0.01, 0.05, dur * 0.35); o.connect(og); route(og, {});
      }),
      sweep: q((at) => { const t = T(at), bp = biq('bandpass', 1500, 6), g = gain(0); bp.frequency.setValueAtTime(1500, t); bp.frequency.exponentialRampToValueAtTime(7000, t + 0.9); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 1); nz(t, t + 1).connect(bp).connect(g); const pn = route(g, { wet: 0.5 }); if (pn.pan) { pn.pan.setValueAtTime(-0.7, t); pn.pan.linearRampToValueAtTime(0.7, t + 1); } }),
      // landing: a warm D major 9 pad
      resolve: q((at, k = 1) => {
        const t = T(at);
        for (const f of [146.83, 220, 369.99, 554.37, 659.25]) for (const det of [-0.0025, 0.0025]) {
          const g = gain(0), lp = biq('lowpass', 1600); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03 * k, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.2);
          osc('triangle', f * (1 + det), t, t + 4.3).connect(lp).connect(g); route(g, { wet: 0.6, pan: det * 120 });
        }
        const s = gain(0); env(s.gain, t, 0.5, 0.07 * k, 3); osc('sine', 73.42, t, t + 3.8).connect(s); route(s, {});
      }),
    };
  })();

  /* ---------------- the WebGL post pass ---------------- */
  const makePost = () => {
    const cv = mk('canvas'); let x = null;
    try { x = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: false }); } catch { x = null; }
    if (!x) return null;
    const VS = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
    const FS = `precision mediump float;varying vec2 v;uniform sampler2D T;uniform vec2 R;uniform float tm,pw,ab,br,mo,fl,wp,zb;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 tx(vec2 u,vec2 c){return vec3(texture2D(T,u+c*ab).r,texture2D(T,u).g,texture2D(T,u-c*ab).b);}
void main(){
  vec2 c=v-.5,u=.5+c*(1.+br*dot(c,c));
  float sx=clamp(pw*3.,.004,1.),sy=clamp((pw-.3)*1.43,.004,1.);
  u=.5+(u-.5)/vec2(sx,sy);
  if(mo>0.){vec2 b=floor(u*vec2(22.,13.));float n=h(b+floor(tm*13.));if(n<mo*.65){u.x+=(h(b+3.1)-.5)*.3*mo;u.y+=(h(b+7.7)-.5)*.05*mo;}}
  if(u.x<0.||u.x>1.||u.y<0.||u.y>1.){gl_FragColor=vec4(0.,0.,0.,1.);return;}
  vec2 d=vec2(wp,0.)+c*zb;vec3 col=vec3(0.);
  if(abs(wp)+zb>.0005){for(int i=0;i<9;i++){col+=tx(u+d*(float(i)-4.)/8.,c);}col/=9.;}else col=tx(u,c);
  vec2 px=3.5/R;vec3 bl=texture2D(T,u+vec2(px.x,0.)).rgb+texture2D(T,u-vec2(px.x,0.)).rgb+texture2D(T,u+vec2(0.,px.y)).rgb+texture2D(T,u-vec2(0.,px.y)).rgb;
  col+=max(bl*.25-.3,0.)*.8;
  col+=vec3(.8,.95,1.)*(1.-smoothstep(.004,.25,sy))*.9;
  col*=.9+.1*sin(v.y*R.y*1.7);
  col*=1.-dot(c,c)*1.15;
  col=mix(col,vec3(1.),fl);
  col+=(h(v*R+tm)-.5)*.03;
  gl_FragColor=vec4(col,1.);}`;
    const sh = (type, src) => { const s = x.createShader(type); x.shaderSource(s, src); x.compileShader(s); return x.getShaderParameter(s, x.COMPILE_STATUS) ? s : null; };
    const vs = sh(x.VERTEX_SHADER, VS), fs = sh(x.FRAGMENT_SHADER, FS); if (!vs || !fs) return null;
    const pr = x.createProgram(); x.attachShader(pr, vs); x.attachShader(pr, fs); x.linkProgram(pr); if (!x.getProgramParameter(pr, x.LINK_STATUS)) return null;
    x.useProgram(pr);
    const b = x.createBuffer(); x.bindBuffer(x.ARRAY_BUFFER, b); x.bufferData(x.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), x.STATIC_DRAW);
    const loc = x.getAttribLocation(pr, 'p'); x.enableVertexAttribArray(loc); x.vertexAttribPointer(loc, 2, x.FLOAT, false, 0, 0);
    const tex = x.createTexture(); x.bindTexture(x.TEXTURE_2D, tex);
    for (const [k, v] of [[x.TEXTURE_MIN_FILTER, x.LINEAR], [x.TEXTURE_MAG_FILTER, x.LINEAR], [x.TEXTURE_WRAP_S, x.CLAMP_TO_EDGE], [x.TEXTURE_WRAP_T, x.CLAMP_TO_EDGE]]) x.texParameteri(x.TEXTURE_2D, k, v);
    const U = {}; for (const n of ['R', 'tm', 'pw', 'ab', 'br', 'mo', 'fl', 'wp', 'zb']) U[n] = x.getUniformLocation(pr, n);
    return {
      cv,
      size: (w, h) => { cv.width = w; cv.height = h; x.viewport(0, 0, w, h); x.uniform2f(U.R, w, h); },
      draw: (src, u) => {
        x.texImage2D(x.TEXTURE_2D, 0, x.RGB, x.RGB, x.UNSIGNED_BYTE, src);
        for (const k in u) x.uniform1f(U[k], u[k]);
        x.drawArrays(x.TRIANGLES, 0, 6);
      },
      lost: () => x.isContextLost(),
    };
  };

  /* ---------------- glyph sprites, pre-blurred per depth layer ---------------- */
  const LAY = [{ sz: 11, blur: 1.1, a: 0.32, sp: 0.55, dep: 0.35, gap: 14, len: 10 }, { sz: 16, blur: 0, a: 0.9, sp: 1, dep: 0.7, gap: 21, len: 14 }, { sz: 30, blur: 4.5, a: 0.4, sp: 1.9, dep: 1.4, gap: 52, len: 7 }];
  const atlas = (sz, blur, color) => {
    const n = 40, cell = Math.ceil(sz * 1.4 + blur * 4), c = mk('canvas'); c.width = cell * n; c.height = cell; const x = c.getContext('2d');
    if (blur) x.filter = `blur(${blur}px)`;
    x.fillStyle = color; x.font = `${sz}px ui-monospace, Consolas, monospace`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 0; i < n; i++) x.fillText(GLY[(i * 7) % GLY.length], i * cell + cell / 2, cell / 2);
    return { c, cell, n };
  };
  let sprites = null;
  const getSprites = () => sprites || (sprites = LAY.map((l) => ({ g: atlas(l.sz, l.blur, '#8dffb0'), w: atlas(l.sz, l.blur, '#ffffff'), a: atlas(l.sz, l.blur, '#ffb070') })));
  const rayImg = (() => { let r = null; return () => { if (r) return r; r = mk('canvas'); r.width = r.height = 512; const x = r.getContext('2d'); x.filter = 'blur(10px)'; x.translate(256, 0);
    for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.16 + (Math.random() - 0.5) * 0.08, w = 0.03 + Math.random() * 0.05, gr = x.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, `rgb(255 214 170/${0.5 + Math.random() * 0.4})`); gr.addColorStop(1, 'rgb(255 214 170/0)'); x.fillStyle = gr; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.sin(a - w) * 700, Math.cos(a - w) * 700); x.lineTo(Math.sin(a + w) * 700, Math.cos(a + w) * 700); x.fill(); }
    return r; }; })();

  function start() {
    if (run) { run.end(); return; }
    const root = document.documentElement, realApp = document.getElementById('app');
    const box = mk('div', 'hk'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Easter egg. Press Escape to skip.');
    const skip = mk('span', 'hk-skip', 'Esc or click to skip'), ringEl = mk('div', 'hk-ring');
    const muteBtn = mk('button', 'hk-mute'); muteBtn.type = 'button';
    const label = () => { muteBtn.setAttribute('aria-pressed', S.muted); muteBtn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/>${S.muted ? '<path d="m22 9-6 6M16 9l6 6"/>' : '<path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>'}</svg>${S.muted ? 'Sound off' : 'Sound on'}`; };
    label();
    muteBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    muteBtn.addEventListener('click', (e) => { e.stopPropagation(); S.mute(!S.muted); label(); });
    const sc = mk('canvas'), g = sc.getContext('2d'), post = calm ? null : makePost(), view = post ? post.cv : sc;
    view.classList.add('hk-view');
    box.append(view); const extras = [ringEl, muteBtn, skip]; document.body.append(box, ...extras);
    let W = 0, H = 0, q = Math.min(1.5, devicePixelRatio || 1), detail = 1;
    const size = () => { W = innerWidth; H = innerHeight; sc.width = Math.round(W * q); sc.height = Math.round(H * q); post?.size(sc.width, sc.height); };
    size(); addEventListener('resize', size);

    // the page's own text turns to code for the opening glitch, and is put back at the title hit
    const saved = new Map();
    const walker = document.createTreeWalker(document.querySelector('main') || document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim() && n.parentElement && !n.parentElement.closest('script,style,.hk') ? 1 : 2) });
    for (let n; (n = walker.nextNode());) { const r = n.parentElement.getBoundingClientRect(); if (r.bottom > -50 && r.top < innerHeight + 50) saved.set(n, n.nodeValue); }
    const scramble = (k) => saved.forEach((v, n) => { n.nodeValue = [...v].map((ch) => (ch === ' ' || Math.random() > k ? ch : CODE[(Math.random() * CODE.length) | 0])).join(''); });
    const restoreText = () => saved.forEach((v, n) => { n.nodeValue = v; });

    // the page must not scroll under the film; blocking input keeps the scrollbar, so nothing shifts
    const block = (e) => { if (e.type !== 'keydown' || [' ', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) e.preventDefault(); };
    const blockers = [['wheel', block, { passive: false }], ['touchmove', block, { passive: false }], ['keydown', block, true]];
    blockers.forEach(([n, f, o]) => addEventListener(n, f, o));

    let raf = 0, done = false, clone = null;
    const toEditor = () => { if (realApp) scrollTo({ top: realApp.getBoundingClientRect().top + scrollY - Math.max(72, (innerHeight - realApp.offsetHeight) / 2), behavior: 'instant' }); };
    const end = (skipped) => {
      if (done) return; done = true; cancelAnimationFrame(raf);
      restoreText(); root.classList.remove('hk-glitch');
      blockers.forEach(([n, f, o]) => removeEventListener(n, f, o));
      if (skipped !== false) { toEditor(); S.stop(0.35); }
      box.classList.add('out'); clone?.classList.add('out'); extras.forEach((e) => e.remove());
      removeEventListener('resize', size); removeEventListener('keydown', onKey, true);
      setTimeout(() => { box.remove(); clone?.remove(); }, 450); run = null;
      toast('Relax. It was only a photo editor showing off. Nothing left your computer.');
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); end(); } };
    addEventListener('keydown', onKey, true); box.addEventListener('pointerdown', () => end());
    run = { end };

    if (calm) { // reduced motion: a still title card, one quiet chime, then the editor
      S.init(0.25); S.chime(0.1, 0.6);
      box.classList.add('calm'); view.classList.add('on'); g.setTransform(q, 0, 0, q, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = `${Math.min(W * 0.12, 110)}px Rye, Georgia, serif`; g.fillText('WEST EDIT', W / 2, H / 2 - 20);
      g.font = '600 13px Inter, sans-serif'; g.fillStyle = '#a3a3a3'; g.fillText('0 MB OF ELECTRON  ·  167 KB RUST ENGINE  ·  YOUR PHOTOS NEVER LEAVE', W / 2, H / 2 + 40);
      setTimeout(() => end(), 4000); return;
    }

    /* ---- sound timeline (seconds from now) ---- */
    S.init(0.75);
    S.stutter(0, 14, 0.09); S.crtOn(A.on / 1000); S.drone(A.on / 1000, (A.boom - A.on) / 1000 + 1.2);
    S.riser(3.2, (A.w1 - 3200) / 1000, 0.09);
    [A.w1, A.w2, A.w3, A.w4].forEach((w, i) => S.whoosh(w / 1000 - 0.05, WHIP / 1000 + 0.15, i % 2 ? 0.8 : -0.8, i % 2 ? -0.8 : 0.8, 0.2));
    [A.w1, A.w2, A.w3].forEach((w) => S.hit(w / 1000 + 0.62, 0.9));
    S.riser(A.w4 / 1000, (A.boom - A.w4) / 1000, 0.13); S.stutter(A.mosh / 1000, 6, 0.12);
    S.braam(A.boom / 1000); S.crtOff(A.off / 1000); S.crtOn(A.on2 / 1000 + 0.02);
    S.riser(A.on2 / 1000 + 0.6, (A.portal - A.on2 - 600) / 1000, 0.07);
    S.whoosh(A.portal / 1000 - 0.1, 1.3, -0.2, 0.2, 0.3);
    S.chime(A.app / 1000 + 0.2); S.brush(A.app / 1000 + 1.7); S.swirl(A.app / 1000 + 2.6, 1.1); S.shimmer(A.app / 1000 + 3.7);
    { const a0 = A.app / 1000, m = (FIN.montage) / 1000, b = FIN.beat / 1000;
      S.stack(a0 + m); S.ticks(a0 + m + b + 0.1); S.rattle(a0 + m + 2 * b); S.scrub(a0 + m + 3 * b + 0.02, 0.6); S.shimmer(a0 + m + 4 * b);
      S.hit(a0 + FIN.hero / 1000, 1.2); S.sweep(a0 + FIN.hero / 1000 + 0.5); [0.95, 1.25, 1.55].forEach((d) => S.hit(a0 + FIN.hero / 1000 + d, 0.45)); S.resolve(a0 + FIN.hero / 1000 + 0.95, 1.7); }
    S.whoosh(A.back / 1000, 1.4, 0.3, -0.3, 0.12);

    /* ---- scene state ---- */
    const sp = getSprites(), rays = rayImg();
    const drops = LAY.map((l) => Array.from({ length: Math.ceil(W / l.gap) + 6 }, (_, i) => ({ x: (i - 3) * l.gap, y: Math.random() * H * 1.4 - H * 0.2, v: (180 + Math.random() * 260) * l.sp, s: (Math.random() * 40) | 0 })));
    const motes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), v: 0.004 + Math.random() * 0.01 }));
    const map = []; for (let i = 0; i < 900; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()); const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.55; if (Math.sin(x * 7 + 1.3) + Math.cos(y * 11 - x * 3) + Math.sin((x + y) * 5) > 0.4) map.push([x, y]); }
    const hops = [[-0.62, -0.1], [-0.3, -0.22], [0.05, -0.05], [0.32, -0.25], [0.55, 0.05], [0.2, 0.22]];
    let hm = null; photoP.then((im) => { const c = mk('canvas'); c.width = 96; c.height = 64; const x = c.getContext('2d', { willReadFrequently: true }); x.filter = 'blur(1.2px)'; x.drawImage(im, 0, 0, 96, 64); const d = x.getImageData(0, 0, 96, 64).data; const L = new Float32Array(96 * 64); for (let i = 0; i < L.length; i++) L[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
      // the land half of the photo, darkness as height (the mountains are dark against the sky), normalized
      const out = new Float32Array(96 * 64); let lo = 1, hi = 0;
      for (let z = 0; z < 64; z++) for (let x = 0; x < 96; x++) { const v = 1 - L[(20 + Math.floor(z * 44 / 64)) * 96 + x]; out[z * 96 + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / Math.max(0.05, hi - lo); hm = out; });
    const titlePts = () => {
      const o = mk('canvas'), ow = Math.min(W * 0.78, 1000), oh = Math.round(ow * 0.22); o.width = ow; o.height = oh; const og = o.getContext('2d');
      og.fillStyle = '#fff'; og.textAlign = 'center'; og.textBaseline = 'middle'; og.font = `${oh * 0.8}px Rye, Georgia, serif`; og.fillText('WEST EDIT', ow / 2, oh / 2);
      const d = og.getImageData(0, 0, ow, oh).data, pts = [], st = Math.max(5, Math.round(ow / 170));
      for (let y = 0; y < oh; y += st) for (let x = 0; x < ow; x += st) if (d[(y * ow + x) * 4 + 3] > 128) pts.push([x + (W - ow) / 2, y + (H - oh) / 2]);
      return pts;
    };

    // terminal, drawn into its own small canvas whenever its text changes
    const term = mk('canvas'), tg = term.getContext('2d'), TW = Math.min(560, W * 0.92), TH = 236; let termText = '';
    term.width = TW * q; term.height = TH * q;
    const drawTerm = (text, cursor) => {
      tg.setTransform(q, 0, 0, q, 0, 0); tg.clearRect(0, 0, TW, TH);
      tg.fillStyle = 'rgb(6 10 7/.92)'; tg.strokeStyle = 'rgb(120 255 160/.35)'; tg.lineWidth = 1; tg.beginPath(); if (tg.roundRect) tg.roundRect(0.5, 0.5, TW - 1, TH - 1, 10); else tg.rect(0.5, 0.5, TW - 1, TH - 1); tg.fill(); tg.stroke();
      tg.fillStyle = '#2a3a2e'; [16, 32, 48].forEach((x) => { tg.beginPath(); tg.arc(x, 15, 5, 0, 7); tg.fill(); });
      tg.font = '12px ui-monospace, Consolas, monospace'; tg.fillStyle = '#7c9'; tg.fillText('west@edit: ~', 64, 19);
      tg.fillStyle = 'rgb(120 255 160/.2)'; tg.fillRect(0, 30, TW, 1);
      tg.font = `${TW < 480 ? 11 : 13}px ui-monospace, Consolas, monospace`; tg.fillStyle = '#9dffb5'; tg.shadowColor = 'rgb(80 255 140/.6)'; tg.shadowBlur = 8;
      const rows = []; for (const ln of text.split('\n')) { let s = ln; const max = Math.floor((TW - 32) / (TW < 480 ? 6.7 : 7.9)); while (s.length > max) { rows.push(s.slice(0, max)); s = s.slice(max); } rows.push(s); }
      const vis = rows.slice(-8); vis.forEach((r, i) => tg.fillText(r, 16, 54 + i * 22));
      if (cursor) { const l = vis[vis.length - 1] || ''; tg.fillRect(16 + tg.measureText(l).width + 2, 54 + (vis.length - 1) * 22 - 12, 8, 15); }
      tg.shadowBlur = 0;
    };

    /* ---- drawing helpers ---- */
    const rain = (t, dt, alpha, cam) => {
      if (alpha <= 0) return;
      for (let L = 0; L < LAY.length; L++) {
        const l = LAY[L], s = sp[L], len = Math.max(3, Math.round(l.len * detail));
        const px = cam.x * l.dep, py = cam.y * l.dep, k = 1 + (cam.z - 1) * l.dep;
        g.save(); g.translate(W / 2 + px, H / 2 + py); g.scale(k, k); g.translate(-W / 2, -H / 2);
        const cell = s.g.cell, step = l.sz * 1.15;
        for (const d of drops[L]) {
          d.y += d.v * dt; if (d.y - len * step > H + 40) { d.y = -Math.random() * 200; d.s = (Math.random() * 40) | 0; }
          if (Math.random() < 0.05) d.s = (d.s + 1) % 40;
          for (let j = 0; j < len; j++) {
            const y = d.y - j * step; if (y < -cell || y > H + cell) continue;
            const atl = j === 0 ? s.w : (d.s + j) % 11 === 0 ? s.a : s.g;
            g.globalAlpha = alpha * l.a * (j === 0 ? 1 : (1 - j / len) * 0.85);
            g.drawImage(atl.c, ((d.s + j * 3) % atl.n) * cell, 0, cell, cell, d.x - cell / 2, y - cell / 2, cell, cell);
          }
        }
        g.restore();
      }
      g.globalAlpha = 1;
    };
    const lightRays = (t, a, x, y, scale, rot = 0) => {
      if (a <= 0) return;
      g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; g.translate(x, y); g.rotate(Math.sin(t / 2300) * 0.06 + rot); g.scale(scale, scale); g.drawImage(rays, -256, 0); g.restore();
      // dust in the beams, with depth of field: near motes are big and soft
      g.save(); g.globalCompositeOperation = 'lighter';
      for (const m of motes) {
        m.y += m.v * 0.016; if (m.y > 1) { m.y = 0; m.x = Math.random(); }
        const r = 0.8 + m.z * m.z * 6, mx = x + (m.x - 0.5) * W * 0.9 * scale / 2.2, my = y + m.y * H;
        g.globalAlpha = a * (m.z > 0.75 ? 0.25 : 0.7) * (1 - m.y); g.fillStyle = '#ffd9b0'; g.beginPath(); g.arc(mx, my, r, 0, 7); g.fill();
      }
      g.restore();
    };
    const radar = (t, a) => {
      if (a <= 0) return;
      const cx = W * 0.5, cy = H * 0.5, R = Math.min(W * 0.46, H * 0.8);
      g.save(); g.globalAlpha = a;
      g.fillStyle = 'rgb(0 0 0/.5)'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgb(120 255 170/.35)'; for (const [x, y] of map) g.fillRect(cx + x * R - 1, cy + y * R * 1.6 - 1, 2, 2);
      const sweep = (t - A.trace) / 900;
      if (g.createConicGradient) { const grd = g.createConicGradient(sweep, cx, cy); grd.addColorStop(0, 'rgb(120 255 170/.3)'); grd.addColorStop(0.08, 'rgb(120 255 170/0)'); grd.addColorStop(1, 'rgb(120 255 170/0)'); g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, R * 0.75, 0, 7); g.fill(); }
      g.strokeStyle = 'rgb(120 255 170/.25)'; g.lineWidth = 1; [0.25, 0.5, 0.75].forEach((k) => { g.beginPath(); g.arc(cx, cy, R * k, 0, 7); g.stroke(); });
      const hp = seg(t, A.trace + 300, A.trace + 2000) * (hops.length - 1);
      g.strokeStyle = '#ffb070'; g.lineWidth = 2; g.shadowColor = '#ffb070'; g.shadowBlur = 10; g.beginPath();
      for (let i = 0; i <= Math.floor(hp); i++) { const [x, y] = hops[i]; i ? g.lineTo(cx + x * R, cy + y * R * 1.6) : g.moveTo(cx + x * R, cy + y * R * 1.6); }
      if (hp < hops.length - 1) { const i = Math.floor(hp), f = hp - i, p = hops[i], n = hops[i + 1]; g.lineTo(cx + (p[0] + (n[0] - p[0]) * f) * R, cy + (p[1] + (n[1] - p[1]) * f) * R * 1.6); }
      g.stroke(); g.shadowBlur = 0;
      hops.forEach(([x, y], i) => {
        if (i > hp) return; const age = (hp - i) * 340; g.fillStyle = '#fff'; g.beginPath(); g.arc(cx + x * R, cy + y * R * 1.6, 3.5, 0, 7); g.fill();
        const pr = (t - A.trace - 300 - i * 340) / 900; if (pr > 0 && pr < 1) { g.strokeStyle = `rgb(255 200 150/${1 - pr})`; g.beginPath(); g.arc(cx + x * R, cy + y * R * 1.6, 4 + pr * 40, 0, 7); g.stroke(); }
        void age;
      });
      // facts scroller, right
      g.font = '12px ui-monospace, Consolas, monospace'; const fx = W - Math.min(300, W * 0.4) - W * 0.03, off = ((t - A.trace) / 1000 * 26) % (FACTS.length * 24);
      for (let i = 0; i < FACTS.length * 2; i++) { const y = i * 24 - off; if (y < -20 || y > H + 20) continue; g.globalAlpha = a * 0.7 * Math.min(1, y / (H * 0.2), (H - y) / (H * 0.2)); g.fillStyle = '#9dffb5'; g.fillText(FACTS[i % FACTS.length], fx, y); }
      g.restore();
    };
    const kine = (big, small, k) => {
      const cx = W / 2, cy = H / 2, bs = Math.min(W * (big.length > 7 ? 0.1 : 0.17), H * 0.24);
      const land = clamp((k - 520) / 260, 0, 1), punch = 1 + Math.sin(land * Math.PI) * 0.05;
      g.save(); g.translate(cx, cy); g.scale(punch, punch); g.translate(-cx, -cy);
      g.font = `${bs}px Rye, Georgia, serif`; g.textBaseline = 'alphabetic';
      const ch = [...big], ws = ch.map((c) => g.measureText(c).width), track = (1 - ease(k / 1300)) * bs * 0.22 + bs * 0.03;
      let x = cx - (ws.reduce((a, b) => a + b, 0) + track * (ch.length - 1)) / 2;
      ch.forEach((c, i) => {
        const lt = clamp((k - 80 - i * 50) / 420, 0, 1), e = backOut(lt), y = cy + bs * 0.28 + (1 - e) * bs * 0.7;
        if (lt < 1) for (let s = 1; s <= 3; s++) { g.globalAlpha = lt * 0.22 / s; g.fillStyle = '#ffb070'; g.fillText(c, x, y + s * (1 - e) * bs * 0.22); }
        g.globalAlpha = lt; g.fillStyle = '#fff'; g.shadowColor = 'rgb(255 190 140/.6)'; g.shadowBlur = 24 * land; g.fillText(c, x, y); g.shadowBlur = 0; x += ws[i] + track;
      });
      const sa = seg(k, 560, 860), lw = Math.min(W * 0.5, bs * 3.4) * ease(sa);
      g.globalAlpha = sa; g.fillStyle = 'rgb(255 176 112/.8)'; g.fillRect(cx - lw / 2, cy + bs * 0.48, lw, 1.5);
      g.font = `600 ${Math.max(12, bs * 0.13)}px Inter, sans-serif`; g.textAlign = 'center'; g.fillStyle = '#c8c8c8';
      if ('letterSpacing' in g) g.letterSpacing = `${(0.35 - 0.15 * sa).toFixed(2)}em`;
      g.fillText(small, cx, cy + bs * 0.48 + Math.max(26, bs * 0.32));
      if ('letterSpacing' in g) g.letterSpacing = '0px';
      g.restore();
    };
    const terrain = (t) => {
      const k = t - A.on2, fov = Math.min(W, H) * 0.9, hor = H * 0.42 - ease2(seg(t, A.title2, A.portal)) * H * 0.06, camH = 1.05 + Math.sin(k / 1400) * 0.06, cz = k / 1000 * 2.6, DZ = 0.32;
      // sky, sun and its rays, stars
      const sky = g.createLinearGradient(0, 0, 0, hor); sky.addColorStop(0, '#000'); sky.addColorStop(1, '#1a0f08'); g.fillStyle = sky; g.fillRect(0, 0, W, hor + 2);
      g.fillStyle = '#000'; g.fillRect(0, hor, W, H - hor);
      const sun = g.createRadialGradient(W / 2, hor, 0, W / 2, hor, W * 0.45); sun.addColorStop(0, 'rgb(255 170 100/.75)'); sun.addColorStop(0.15, 'rgb(255 120 60/.25)'); sun.addColorStop(1, 'rgb(255 120 60/0)'); g.fillStyle = sun; g.fillRect(0, 0, W, H);
      lightRays(t, 0.22, W / 2, hor - H * 0.05, 2.6, Math.PI);
      if (!hm) return hor;
      const NZ = Math.round(72 * Math.max(0.6, detail)), NX = 96, zi0 = Math.floor(cz / DZ);
      for (let i = NZ; i >= 1; i--) {
        const wz = zi0 + i, depth = wz * DZ - cz; if (depth < 0.3) continue;
        const row = ((wz % 128) + 128) % 128, ry = row < 64 ? row : 127 - row, s = fov / depth, fog = 1 - depth / (NZ * DZ);
        g.beginPath();
        for (let xi = 0; xi < NX; xi++) {
          const edge = Math.min(1, Math.abs(xi - NX / 2) / (NX * 0.18)), h = Math.pow(hm[ry * 96 + xi], 1.4) * (0.5 + 1.1 * edge), X = (xi - NX / 2) * 0.12, px = W / 2 + X * s, py = hor + (camH - h) * s * 0.5;
          xi ? g.lineTo(px, py) : g.moveTo(px, py);
        }
        g.lineTo(W / 2 + (NX / 2) * 0.12 * s, H + 10); g.lineTo(W / 2 - (NX / 2) * 0.12 * s, H + 10); g.closePath();
        g.fillStyle = '#000'; g.fill();
        g.strokeStyle = `rgb(${Math.round(255 - 135 * fog)} ${Math.round(170 + 85 * fog)} ${Math.round(110 + 50 * fog)}/${(0.15 + fog * 0.85).toFixed(3)})`; g.lineWidth = 0.6 + fog * 1.2; g.stroke();
      }
      return hor;
    };

    let t0 = performance.now(), last = t0, typed = 0, chars = 0, lineAt = 0, parts = null, ema = 16, slow = 0, nextChirp = 0, hopSeen = -1, built = false, tApp = -1, appStart = -1;
    const cam = { x: 0, y: 0, z: 1 };
    const app = { phase: -1 };
    const buildApp = () => {
      if (!realApp || clone) return;
      realApp.classList.add('on');
      clone = realApp.cloneNode(true); clone.removeAttribute('id'); clone.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
      clone.classList.remove('reveal', 'on'); clone.classList.add('hk-app', 'boot'); clone.setAttribute('aria-hidden', 'true');
      clone.querySelectorAll('.ed-cursor,.ed-text,.split').forEach((e) => e.remove());
      clone.querySelector('.st-msg').textContent = 'Booting';
      const r = realApp.getBoundingClientRect();
      Object.assign(clone.style, { width: `${r.width}px`, height: `${r.height}px`, clipPath: 'circle(0px at 50% 50%)', transformOrigin: '0 0' });
      document.body.append(clone); clone.addEventListener('pointerdown', () => end());
      const c = clone.querySelector('canvas'), cg = c.getContext('2d'); cg.fillStyle = '#000'; cg.fillRect(0, 0, c.width, c.height);
      Object.assign(app, { c, cg, w: c.width, h: c.height });
      photoP.then((im) => { const t = mk('canvas'); t.width = app.w; t.height = app.h; const tg2 = t.getContext('2d', { willReadFrequently: true }); coverDraw(tg2, im, app.w, app.h); app.photo = t; });
      loadImg('assets/logo.png').then((im) => { app.logo = im; }).catch(() => {});
      engine.then((e) => { app.eng = e; });
    };
    const fill = () => { const w = parseFloat(clone.style.width), h = parseFloat(clone.style.height), s = Math.min(W * 0.94 / w, H * 0.9 / h); return { s, x: (W - w * s) / 2, y: (H - h * s) / 2 }; };
    const sl = (l, v, a = 0, b = 100) => `<label class="app-sl"><span>${l}<b>${v}</b></span><input type="range" min="${a}" max="${b}" value="${v}" tabindex="-1" /></label>`;
    const OPTS = {
      brush: `<h4>Brush</h4>${sl('Size', 40, 8, 140)}<div class="app-sw">${['#f4e9d8', '#ff7a2f', '#4fc3ff', '#111111'].map((c) => `<button type="button" tabindex="-1" aria-checked="${c === '#ff7a2f'}" style="--c:${c}"></button>`).join('')}</div>`,
      twirl: `<h4>Twirl</h4>${sl('Size', 96, 8, 140)}${sl('Strength', 0.8, 0, 1)}`,
      filters: `<h4>Filters</h4><div class="app-fl">${['None', 'Glow', 'Oil paint', 'Halftone', 'Wave', 'Sepia', 'Posterize', 'Motion blur'].map((f) => `<button type="button" tabindex="-1" aria-pressed="${f === 'Glow'}">${f}</button>`).join('')}</div>${sl('Radius', 12, 2, 30)}${sl('Intensity', 1.1, 0, 2)}`,
    };
    const tool = (name, msg, opts) => { clone.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-checked', b.dataset.tool === name)); clone.querySelector('.st-msg').textContent = msg; const o = clone.querySelector('.app-opts'); if (o) o.innerHTML = opts ?? OPTS[name] ?? ''; };
    /* the finale, inside the app window: a montage of real features, then the hero shot */
    const pill = (txt) => { const { cg } = app; cg.font = '600 13px Inter, sans-serif'; const tw = cg.measureText(txt).width; cg.fillStyle = 'rgb(0 0 0/.65)'; cg.beginPath(); if (cg.roundRect) cg.roundRect(14, app.h - 40, tw + 24, 26, 13); else cg.rect(14, app.h - 40, tw + 24, 26); cg.fill(); cg.fillStyle = '#fff'; cg.fillText(txt, 26, app.h - 22); };
    const thumbs = () => {
      if (app.thumbs) return app.thumbs;
      app.thumbs = [[8, 'Glow', 12, 1.2], [6, 'Oil paint', 3, 20], [7, 'Halftone', 6, 45], [10, 'Wave', 6, 50], [16, 'Sepia', 0.8, 0], [3, 'Posterize', 6, 0]].map(([kind, name, a, b]) => {
        const c = mk('canvas'); c.width = 160; c.height = 100; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(app.photo, 0, 0, 160, 100);
        if (app.eng) { const d = x.getImageData(0, 0, 160, 100); app.eng.fx(d.data, 160, 100, kind, a, b, 0); x.putImageData(d, 0, 0); }
        return { c, name };
      });
      return app.thumbs;
    };
    const FACE = (() => { const p = []; for (let i = 0; i < 9; i++) { const a = Math.PI * (0.05 + 0.9 * i / 8); p.push([Math.cos(a) * 0.36, 0.05 + Math.sin(a) * 0.42]); }
      return p.concat([[-0.2, -0.18], [-0.08, -0.18], [0.08, -0.18], [0.2, -0.18], [-0.15, -0.06], [0.15, -0.06], [-0.06, -0.06], [0.06, -0.06], [0, 0.08], [-0.1, 0.22], [0.1, 0.22], [0, 0.26]]); })();
    const finale = (k) => {
      const { cg, w, h } = app, m = k - FIN.montage;
      if (k < FIN.hero) {
        const i = Math.floor(m / FIN.beat), p = (m % FIN.beat) / FIN.beat, e = backOut(clamp(p * 2.2, 0, 1));
        if (app.beat !== i) { app.beat = i; tool(['brush', 'twirl', 'liquify', 'adjust', 'filters'][i] || 'filters', ['Layers', 'Face sculpt', 'GIF workspace', 'Video workspace', 'Filter gallery'][i], `<h4>${['Layers', 'Face sculpt', 'GIF', 'Video', 'Filter gallery'][i]}</h4><p class="app-hint">${['Paint, photo and text layers, each with its own visibility.', '21 points on a moving-least-squares warp. You place them.', 'Frames with per-frame palettes, encoded in Rust.', 'Timeline export to H.264 with AAC audio.', '18 filters, written in Rust.'][i]}</p>`); }
        cg.fillStyle = '#060606'; cg.fillRect(0, 0, w, h);
        if (i === 0) { // layers fan out in 3D
          const L = [[app.photo, 'Photo'], [app.final, 'Paint'], [app.photo, 'Text']];
          L.forEach(([im, name], j) => {
            const off = (j - 1) * 70 * e; cg.save(); cg.setTransform(0.62, 0.2, -0.62, 0.2, w / 2, h / 2 - off); cg.globalAlpha = j === 2 ? 0.55 : 1;
            if (j === 2) { cg.fillStyle = 'rgb(255 255 255/.06)'; cg.fillRect(-w / 2, -h / 2, w, h); cg.font = '64px Rye, Georgia, serif'; cg.fillStyle = '#fff'; cg.textAlign = 'center'; cg.fillText('Howdy', 0, 20); } else cg.drawImage(im, -w / 2, -h / 2, w, h);
            cg.strokeStyle = 'rgb(255 176 112/.9)'; cg.lineWidth = 3; cg.strokeRect(-w / 2, -h / 2, w, h); cg.restore();
            cg.fillStyle = `rgb(255 255 255/${e})`; cg.font = '12px Inter, sans-serif'; cg.fillText(name, w * 0.8, h / 2 - off + 4);
          });
        } else if (i === 1) { // the face mesh snaps on
          cg.globalAlpha = 0.35; cg.drawImage(app.photo, 0, 0); cg.globalAlpha = 1; const cx = w / 2, cy = h * 0.46, R = h * 0.7;
          cg.strokeStyle = 'rgb(255 255 255/.25)'; cg.beginPath(); cg.ellipse(cx, cy + R * 0.02, R * 0.38, R * 0.5, 0, 0, 7); cg.stroke();
          FACE.forEach(([x, y], j) => { const q = backOut(clamp((p - j * 0.025) * 4, 0, 1)), px = cx + x * R * q + (1 - q) * (j % 2 ? 80 : -80), py = cy + y * R * q; cg.fillStyle = q >= 1 ? '#ffb070' : '#fff'; cg.beginPath(); cg.arc(px, py, 4, 0, 7); cg.fill(); });
          cg.strokeStyle = 'rgb(255 176 112/.6)'; cg.beginPath(); FACE.slice(0, 9).forEach(([x, y], j) => { const q = clamp((p - 0.4) * 3, 0, 1); (j ? cg.lineTo : cg.moveTo).call(cg, cx + x * R, cy + y * R); void q; }); if (p > 0.5) cg.stroke();
        } else if (i === 2) { // a GIF strip spins
          const fr = [0, 40, 80, 140, 200, 260, 320].map((hue, j) => ({ hue, a: j * Math.PI * 2 / 7 + m / 1000 * 2.4 })).sort((a, b) => Math.cos(a.a) - Math.cos(b.a));
          for (const f of fr) { const z = (Math.cos(f.a) + 1.6) / 2.6, fw = 170 * z, fh = 106 * z, x = w / 2 + Math.sin(f.a) * w * 0.34 - fw / 2, y = h / 2 - fh / 2; cg.globalAlpha = 0.4 + z * 0.6; cg.filter = `hue-rotate(${f.hue}deg)`; cg.drawImage(app.photo, x, y, fw, fh); cg.filter = 'none'; cg.fillStyle = '#000'; for (let s2 = 0; s2 < 8; s2++) { cg.fillRect(x + 6 + s2 * fw / 8, y - 8 * z, 8 * z, 5 * z); cg.fillRect(x + 6 + s2 * fw / 8, y + fh + 3 * z, 8 * z, 5 * z); } }
          cg.globalAlpha = 1;
        } else if (i === 3) { // the video timeline scrubs
          const ph = 0.5 + Math.sin(p * Math.PI * 2.2) * 0.42; cg.drawImage(app.photo, 0, 0); cg.fillStyle = `rgb(10 14 40/${(ph * 0.55).toFixed(3)})`; cg.fillRect(0, 0, w, h);
          cg.fillStyle = 'rgb(0 0 0/.75)'; cg.fillRect(0, h - 78, w, 78); cg.fillStyle = '#4fc3ff'; cg.fillRect(20, h - 68, w * 0.55, 18); cg.fillStyle = '#ff7a2f'; cg.fillRect(20 + w * 0.56, h - 68, w * 0.36, 18); cg.fillStyle = '#7c9'; cg.fillRect(20, h - 44, w * 0.85, 10);
          const px = 20 + ph * (w - 40); cg.fillStyle = '#fff'; cg.fillRect(px - 1, h - 76, 2, 50); cg.font = '12px ui-monospace, Consolas, monospace'; cg.fillText(`00:00:${String(Math.floor(ph * 12)).padStart(2, '0')}:${String(Math.floor(ph * 720) % 30).padStart(2, '0')}`, w - 120, 22);
        } else { // the filter gallery cycles
          const th = thumbs(), on = Math.floor(m / 90) % th.length;
          th.forEach((t2, j) => { const x = 22 + (j % 3) * ((w - 44) / 3), y = 24 + Math.floor(j / 3) * 130, tw = (w - 44) / 3 - 12; cg.drawImage(t2.c, x, y, tw, tw * 0.625); cg.strokeStyle = j === on ? '#fff' : 'rgb(255 255 255/.15)'; cg.lineWidth = j === on ? 3 : 1; cg.strokeRect(x, y, tw, tw * 0.625); cg.fillStyle = j === on ? '#fff' : '#9a9a9a'; cg.font = '11px Inter, sans-serif'; cg.fillText(t2.name, x, y + tw * 0.625 + 15); });
        }
        if (i < 4) pill(['Layers', 'Face mesh · 21 points', 'GIF · per-frame palettes', 'Video · H.264 + AAC'][i]);
        else pill('18 filters, written in Rust');
        if (p < 0.08) { cg.fillStyle = `rgb(255 255 255/${(0.5 - p * 6).toFixed(3)})`; cg.fillRect(0, 0, w, h); }
        return;
      }
      if (k < FIN.fade) { // hero shot: the logo with a light sweep, and the closing line
        const hk = k - FIN.hero;
        if (app.beat !== 9) { app.beat = 9; tool('', 'West Edit 0.3.0', '<h4>West Edit</h4><p class="app-hint">Version 0.3.0 for Windows, macOS and Linux. MIT licence.</p>'); }
        const gr = cg.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, w * 0.6); gr.addColorStop(0, '#1b120b'); gr.addColorStop(1, '#000'); cg.fillStyle = gr; cg.fillRect(0, 0, w, h);
        const z = 1.08 - 0.08 * ease(hk / 2400); cg.save(); cg.translate(w / 2, h * 0.4); cg.scale(z, z);
        const la = ease(hk / 400); cg.globalAlpha = la; if (app.logo) cg.drawImage(app.logo, -22, -86, 44, 44);
        cg.textAlign = 'center'; cg.textBaseline = 'middle'; cg.font = '58px Rye, Georgia, serif'; cg.fillStyle = '#fff4e6'; cg.shadowColor = 'rgb(255 180 120/.6)'; cg.shadowBlur = 24; cg.fillText('WEST EDIT', 0, 0); cg.shadowBlur = 0;
        // light sweep across the title
        const sx = -320 + ease2(clamp((hk - 450) / 900, 0, 1)) * 640; cg.globalCompositeOperation = 'source-atop'; const sw = cg.createLinearGradient(sx - 60, 0, sx + 60, 0); sw.addColorStop(0, 'rgb(255 255 255/0)'); sw.addColorStop(0.5, 'rgb(255 255 255/.95)'); sw.addColorStop(1, 'rgb(255 255 255/0)'); cg.fillStyle = sw; cg.fillRect(-300, -40, 600, 80); cg.globalCompositeOperation = 'source-over';
        cg.restore(); cg.globalAlpha = 1;
        ['Fast.', 'Light.', 'Yours.'].forEach((wd, j) => { const q = backOut(clamp((hk - 950 - j * 300) / 380, 0, 1)); if (q <= 0) return; cg.save(); cg.globalAlpha = clamp((hk - 950 - j * 300) / 200, 0, 1); cg.font = '700 26px Inter, sans-serif'; cg.textAlign = 'center'; cg.fillStyle = j === 2 ? '#ffb070' : '#fff'; cg.translate(w / 2 + (j - 1) * 110, h * 0.66 + (1 - q) * 30); cg.scale(0.7 + 0.3 * q, 0.7 + 0.3 * q); cg.fillText(wd, 0, 0); cg.restore(); });
        const va = clamp((hk - 1900) / 300, 0, 1); cg.globalAlpha = va; cg.font = '12px ui-monospace, Consolas, monospace'; cg.textAlign = 'center'; cg.fillStyle = '#9a9a9a'; cg.fillText('v0.3.0  ·  Windows · macOS · Linux  ·  MIT', w / 2, h * 0.8); cg.textAlign = 'start'; cg.globalAlpha = 1;
        return;
      }
      // back to the edited photo, ready to land
      if (app.beat !== 10) { app.beat = 10; tool('filters', 'Glow · warm grade · Rust'); }
      cg.globalAlpha = 1; cg.drawImage(app.final, 0, 0); cg.globalAlpha = 1 - clamp((k - FIN.fade) / (FIN.end - FIN.fade), 0, 1); cg.fillStyle = '#000'; cg.fillRect(0, 0, w, h); cg.globalAlpha = 1;
    };
    const appFrame = (k) => {
      const { cg, w, h } = app; if (!app.photo) return;
      if (k < 1700) { const rows = Math.floor(clamp((k - 600) / 1100, 0, 1) * h); cg.fillStyle = '#000'; cg.fillRect(0, 0, w, h); if (rows) { cg.drawImage(app.photo, 0, 0, w, rows, 0, 0, w, rows); cg.fillStyle = 'rgb(160 255 190/.8)'; cg.fillRect(0, rows, w, 2); } if (k > 600 && app.phase < 0) { app.phase = 0; clone.querySelector('.st-msg').textContent = 'Opening high-country.jpg'; } return; }
      if (app.phase < 1) { app.phase = 1; cg.drawImage(app.photo, 0, 0); tool('brush', 'Brush'); }
      if (k < 2600) {
        const p = clamp((k - 1700) / 800, 0, 1), pts = 40; cg.drawImage(app.photo, 0, 0); cg.strokeStyle = '#ff7a2f'; cg.lineWidth = 9; cg.lineCap = 'round'; cg.beginPath();
        for (let i = 0; i <= pts * p; i++) { const u = i / pts, x = 60 + u * 200, y = 250 - Math.sin(u * Math.PI) * 120; i ? cg.lineTo(x, y) : cg.moveTo(x, y); } cg.stroke();
        app.base = cg.getImageData(0, 0, w, h); return;
      }
      if (k < 3700) {
        if (app.phase < 2) { app.phase = 2; tool('twirl', 'Twirl'); if (app.eng) app.liq = app.eng.liquify(app.base.data, w, h); }
        if (app.liq) { const a = k / 120, r = app.liq.dab(380 + Math.cos(a) * 6, 150 + Math.sin(a) * 6, 0, 0, 4, 150, 0.35, 0.25); if (r) cg.putImageData(new ImageData(r.data, r.w, r.h), r.x, r.y); }
        return;
      }
      if (app.phase < 3) {
        app.phase = 3; tool('filters', 'Filters'); const d = cg.getImageData(0, 0, w, h); app.before = mk('canvas'); app.before.width = w; app.before.height = h; app.before.getContext('2d').putImageData(d, 0, 0);
        if (app.eng) { app.eng.adjust(d.data, w, h, { temperature: 40, vibrance: 30, contrast: 12, vignette: -30 }); app.eng.fx(d.data, w, h, 8, 12, 1.1, 0); }
        app.after = mk('canvas'); app.after.width = w; app.after.height = h; app.after.getContext('2d').putImageData(d, 0, 0); app.liq?.dispose();
      }
      const x = Math.round(ease2((k - 3700) / 900) * w); cg.drawImage(app.before, 0, 0); if (x) cg.drawImage(app.after, 0, 0, x, h, 0, 0, x, h); if (x < w) { cg.fillStyle = '#fff'; cg.fillRect(x - 1, 0, 2, h); }
      if (x >= w && app.phase < 4) { app.phase = 4; clone.querySelector('.st-msg').textContent = 'Glow · warm grade · Rust'; app.final = mk('canvas'); app.final.width = w; app.final.height = h; app.final.getContext('2d').drawImage(app.c, 0, 0); }
      if (k >= FIN.montage) finale(k);
    };
    // a whip pan: the outgoing beat slides out with motion blur and the next one slides in
    const whip = (t) => { for (const w of [A.w1, A.w2, A.w3, A.w4]) { const p = (t - w) / WHIP; if (p >= 0 && p < 1) return p; } return -1; };

    const frame = (now) => {
      if (done) return; raf = requestAnimationFrame(frame);
      const t = now - t0, dt = Math.min(0.05, (now - last) / 1000); last = now;
      // adaptive quality: if frames run long, render fewer pixels and fewer glyphs
      ema = ema * 0.9 + (dt * 1000) * 0.1;
      if (t > 1500 && ema > 20) { if (++slow > 24 && q > 0.55) { q = Math.max(0.55, q * 0.8); detail = Math.max(0.5, detail * 0.85); size(); term.width = TW * q; term.height = TH * q; termText = ''; slow = 0; } } else slow = 0;

      if (t < A.on) { scramble(Math.min(1, t / 600)); root.classList.add('hk-glitch'); return; }
      root.classList.remove('hk-glitch'); view.classList.add('on');
      const u = { tm: t / 1000, pw: 1, ab: 0.0025, br: 0.12, mo: 0, fl: 0, wp: 0, zb: 0 };
      u.pw = seg(t, A.on, A.on + 650);
      g.setTransform(q, 0, 0, q, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none';
      g.fillStyle = t < A.off ? 'rgb(0 0 0/.55)' : '#000'; g.fillRect(0, 0, W, H);

      const wp = whip(t), beatShift = wp < 0 ? 0 : (wp < 0.5 ? -ease2(wp * 2) : 1 - ease2((wp - 0.5) * 2)) * W * 0.7;
      if (wp >= 0) u.wp = Math.sin(wp * Math.PI) * 0.09;
      cam.z = 1 + seg(t, A.on, A.w1) * 0.08; cam.x = Math.sin(t / 1700) * 14 + beatShift * 0.4; cam.y = Math.cos(t / 2300) * 8;

      if (t < A.off) {
        // the bed under acts I-III: rain through light
        const rainA = t < A.conv ? 1 : clamp(1 - (t - A.conv) / 500, 0, 1), dim = t > A.w1 + WHIP / 2 && t < A.w4 + WHIP / 2 ? 0.35 : 1;
        lightRays(t, 0.18 * rainA, W * 0.5 + cam.x * 0.3, -H * 0.12, 2.6);
        rain(t, dt, rainA * dim, cam);
      }
      g.save(); g.translate(beatShift, 0);
      if (t < A.w1 + WHIP / 2) {
        // act I: terminal, then rack focus onto the radar trace
        const focus = ease2(seg(t, A.trace, A.trace + 700));
        radar(t, focus);
        if (t > A.term) {
          if (typed < LINES.length) {
            if (!lineAt) lineAt = t;
            const n = Math.floor((t - lineAt) / 16);
            while (chars < Math.min(n, LINES[typed].length)) { chars++; if (chars % 2) S.click(0); }
            const txt = LINES.slice(0, typed).join('\n') + (typed ? '\n' : '') + LINES[typed].slice(0, n);
            if (txt !== termText) { termText = txt; drawTerm(txt, true); }
            if (n >= LINES[typed].length + 9) { typed++; chars = 0; lineAt = t; }
          } else if (termText !== 'done') { termText = 'done'; drawTerm(LINES.join('\n'), true); }
          const ta = seg(t, A.term, A.term + 250) * (1 - focus * 0.55), tb = focus * 7, sc2 = 0.96 + 0.04 * seg(t, A.term, A.term + 300) + focus * 0.06;
          g.save(); g.globalAlpha = ta; if (tb > 0.2) g.filter = `blur(${tb.toFixed(1)}px)`;
          g.translate(W / 2 + cam.x * 0.6, H / 2 + cam.y * 0.6); g.scale(sc2, sc2); g.drawImage(term, -TW / 2, -TH / 2, TW, TH); g.restore();
        }
        if (t > A.trace + 300 && t < A.trace + 2100 && t > nextChirp) { S.chirp(0); nextChirp = t + 90 + Math.random() * 120; }
        const hp = Math.floor(seg(t, A.trace + 300, A.trace + 2000) * (hops.length - 1));
        if (t > A.trace + 300 && hp > hopSeen) { hopSeen = hp; S.ping(0, hops[hp][0]); }
      } else if (t < A.w4 + WHIP / 2) {
        // act II: kinetic type, one card per beat
        const i = t < A.w2 + WHIP / 2 ? 0 : t < A.w3 + WHIP / 2 ? 1 : 2, st = [A.w1, A.w2, A.w3][i] + WHIP / 2;
        kine(KINE[i][0], KINE[i][1], t - st);
      } else if (t < A.boom) {
        // act III: decrypt, datamosh, converge
        const p = seg(t, A.w4 + WHIP / 2, A.mosh), n = 28, f = Math.round(p * n);
        if (t < A.conv + 200) {
          g.font = '14px ui-monospace, Consolas, monospace'; g.textAlign = 'center'; g.fillStyle = '#9dffb5'; g.shadowColor = '#5f9'; g.shadowBlur = 10;
          g.fillText(`DECRYPTING WEST-EDIT  [${'█'.repeat(f)}${'░'.repeat(n - f)}]  ${String(Math.round(p * 100)).padStart(3)}%`, W / 2, H / 2);
          g.globalAlpha = 0.4; for (let r = 0; r < 6; r++) g.fillText(Array.from({ length: 36 }, () => CODE[(Math.random() * CODE.length) | 0]).join(''), W / 2, H / 2 + (r - 2.5) * 34 + (r > 2 ? 34 : 0));
          g.globalAlpha = 1; g.shadowBlur = 0; g.textAlign = 'start';
          if (t > nextChirp) { S.chirp(0); nextChirp = t + 140 + Math.random() * 120; }
        }
        u.mo = Math.sin(seg(t, A.mosh - 150, A.conv + 350) * Math.PI) * 1; u.ab += u.mo * 0.01;
        if (t >= A.conv && !parts) {
          const lay = LAY[1], s = sp[1];
          parts = titlePts().map(([x, y]) => { const c = (Math.random() * drops[1].length) | 0; return { x: drops[1][c].x, y: drops[1][c].y, tx: x, ty: y, s: (Math.random() * 40) | 0, d: Math.random() * 260 }; });
          void lay; void s;
        }
      }
      g.restore();
      if (parts && t < A.off) {
        // the rain becomes the title; then it hits
        const k = t - A.conv, s = sp[1], cell = s.g.cell, hold = seg(t, A.boom, A.off), z = 1 + hold * 0.07;
        g.save(); g.translate(W / 2, H / 2); g.scale(z, z); g.translate(-W / 2, -H / 2);
        if (t > A.boom) lightRays(t, 0.35 * (1 - hold * 0.4), W / 2, H / 2 - H * 0.55, 3);
        for (const p of parts) {
          const e = ease((k - p.d) / 750), x = p.x + (p.tx - p.x) * e, y = p.y + (p.ty - p.y) * e;
          if (Math.random() < 0.03) p.s = (p.s + 1) % 40;
          g.globalAlpha = 0.5 + e * 0.5; g.drawImage((e > 0.98 && t > A.boom ? s.w : e > 0.98 ? s.a : s.g).c, (p.s % s.g.n) * cell, 0, cell, cell, x - cell / 2, y - cell / 2, cell, cell);
        }
        g.globalAlpha = 1;
        if (t > A.boom) { // the solid title burns in under the glyphs at the hit
          const ow = Math.min(W * 0.78, 1000); g.save(); g.globalAlpha = 0.92 * seg(t, A.boom, A.boom + 260); g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = `${ow * 0.22 * 0.8}px Rye, Georgia, serif`; g.shadowColor = 'rgb(255 180 120/.9)'; g.shadowBlur = 40; g.fillStyle = '#fff4e6'; g.fillText('WEST EDIT', W / 2, H / 2); g.restore();
        }
        if (t > A.boom) { const sh = (t - A.boom) / 800; if (sh < 1) { g.strokeStyle = `rgb(255 220 180/${1 - sh})`; g.lineWidth = 8 * (1 - sh) + 1; g.beginPath(); g.arc(W / 2, H / 2, ease(sh) * Math.hypot(W, H) * 0.7, 0, 7); g.stroke(); } }
        g.restore();
        if (t > A.boom && !run.hit) { run.hit = true; restoreText(); }
        const b = seg(t, A.boom, A.boom + 550); if (t > A.boom) { u.fl = (1 - b) * 0.85 * (b < 1 ? 1 : 0); u.ab += (1 - b) * 0.02; const shk = (1 - seg(t, A.boom, A.boom + 700)) * 14; g.setTransform(q, 0, 0, q, 0, 0); cam.x += (Math.random() - 0.5) * shk; view.style.translate = `${((Math.random() - 0.5) * shk).toFixed(1)}px ${((Math.random() - 0.5) * shk).toFixed(1)}px`; }
        if (t > A.boom + 700) view.style.translate = '';
      }
      // CRT drops out, then back in over the mountains
      if (t >= A.off && t < A.on2) u.pw = 1 - seg(t, A.off, A.off + 330);
      if (t >= A.on2) {
        u.pw = seg(t, A.on2, A.on2 + 450);
        if (!built && t > A.portal - 500) { built = true; buildApp(); }
        const hor = terrain(t);
        // the title waits in the sky ahead; the camera dollies at it and goes through
        const ta = seg(t, A.title2, A.title2 + 600), grow = 1 + Math.pow(ease2(seg(t, A.title2, A.portal + 600)), 2) * 5;
        if (ta > 0) {
          g.save(); g.translate(W / 2, hor - H * 0.08); g.scale(grow, grow); g.globalAlpha = ta * (1 - seg(t, A.portal, A.portal + 450)); g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = `${Math.min(W * 0.09, 80)}px Rye, Georgia, serif`; g.shadowColor = 'rgb(255 180 120/.8)'; g.shadowBlur = 30; g.fillStyle = '#fff4e6'; g.fillText('WEST EDIT', 0, 0); g.restore();
        }
        const pp = seg(t, A.portal, A.portal + 1100); u.zb = Math.sin(pp * Math.PI) * 0.12; u.ab += u.zb * 0.08;
        if (clone && t >= A.portal && tApp < 0) {
          const f = fill(), r = Math.pow(pp, 2.2) * Math.hypot(W, H) * 0.62, cx = W / 2, cy = hor - H * 0.08 + (H / 2 - (hor - H * 0.08)) * pp;
          const m = 1.3 - 0.3 * ease2(pp), S2 = f.s * m, X = W / 2 - (W / 2 - f.x) * m, Y = H / 2 - (H / 2 - f.y) * m;
          clone.style.clipPath = `circle(${(r / S2).toFixed(1)}px at ${((cx - X) / S2).toFixed(1)}px ${((cy - Y) / S2).toFixed(1)}px)`;
          clone.style.transform = `translate(${X}px,${Y}px) scale(${S2})`;
          if (appStart < 0) appStart = t;
          if (t > A.portal + 300) clone.classList.remove('boot');
          Object.assign(ringEl.style, { width: `${2 * r}px`, height: `${2 * r}px`, left: `${cx}px`, top: `${cy}px`, opacity: String(pp < 1 ? 1 : 0) });
          if (pp >= 1) { tApp = t; clone.style.clipPath = ''; clone.style.transform = `translate(${f.x}px,${f.y}px) scale(${f.s})`; ringEl.style.opacity = '0'; toEditor(); }
        }
      }
      if (clone && appStart >= 0 || (tApp > 0 && t >= A.app)) {
        if (appStart < 0) appStart = t;
        if (tApp > 0) { clone.classList.remove('boot'); box.classList.add('clear'); }
        appFrame(t - appStart);
      }
      if (t >= A.back && clone) {
        // pull back and land exactly on the real editor, measured every frame
        const p = ease2(seg(t, A.back, A.back + 1500)), f = fill(), r = realApp.getBoundingClientRect();
        const s = f.s + (r.width / parseFloat(clone.style.width) - f.s) * p, x = f.x + (r.left - f.x) * p, y = f.y + (r.top - f.y) * p;
        clone.style.transform = `translate(${x}px,${y}px) scale(${s})`;
        if (p >= 1) { end(false); return; }
      }
      if (!box.classList.contains('clear')) {
        if (post) post.draw(sc, u);
        else { view.style.transform = `scale(${clamp(u.pw * 3, 0.004, 1)},${clamp((u.pw - 0.3) * 1.43, 0.004, 1)})`; }
      }
    };
    raf = requestAnimationFrame(frame);
  }

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
    if (e.key.length !== 1) return;
    buf = (buf + e.key.toLowerCase()).slice(-4);
    if (buf === 'west') { buf = ''; if (run) { run.end(); setTimeout(start, 450); } else start(); }
  });
})();

/* Knock it over: the cursor becomes a rook and you knock the tiles over yourself. The tiles are
   small rigid bodies (boxes with mass, spin, friction and restitution) and "Tidy up" springs
   every one of them back to its slot. */
(() => {
  const sec = document.getElementById('everything'), grid = sec?.querySelector('.grid'), btn = document.getElementById('knock');
  if (!grid || !btn) return;
  if (calm) { btn.hidden = true; return; }
  const tiles = [...grid.children], root = document.documentElement;
  const ROOK = `<svg viewBox="0 0 40 56" aria-hidden="true"><defs><linearGradient id="rk-g" x1="0" x2="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#ececec"/><stop offset="1" stop-color="#b9b9b9"/></linearGradient></defs>
<g fill="url(#rk-g)" stroke="#1a1a1a" stroke-width="1.4" stroke-linejoin="round">
<path d="M7 3.5h5.5v4h4.2v-4h6.6v4h4.2v-4H33v9.5l-4 3.2H11L7 13z"/>
<path d="M11 16.2h18l-1.6 21.6H12.6z"/>
<path d="M10 37.8h20l2.6 5.2H7.4z"/>
<rect x="4.5" y="43" width="31" height="8.5" rx="2.2"/></g>
<path d="M14 20h3.2l-.8 15h-2.4z" fill="#fff" opacity=".8"/><path d="M8.5 46h23" stroke="#1a1a1a" stroke-width="1" opacity=".35"/></svg>`;
  const rook = mk('div', 'rook-cur', ROOK); rook.setAttribute('aria-hidden', 'true'); document.body.append(rook);
  const fx = mk('canvas', 'k-fx'), cx = fx.getContext('2d'), combo = mk('div', 'k-combo'), mate = mk('div', 'k-mate', '<b>CHECKMATE</b><span>every tile is down</span>');
  const M = 80; // the effects canvas reaches this far past the grid
  const G = 2600, REST = 0.35, MU = 0.55, DT = 1 / 120, SLOP = 0.6, RW = 17, RH = 26;
  let state = 'idle', armed = false, inSec = false, touching = false, raf = 0, shown = true;
  let B = [], FW = 0, FH = 0, acc = 0, last = 0, stop = 0, shake = 0, parts = [], rings = [], hits = 0, hitT = 0, mated = false;
  const R = { x: -999, y: -999, px: 0, py: 0, vx: 0, vy: 0, tilt: 0, tv: 0, cx: -999, cy: -999, on: false, inv: 0, a: 0, w: 0, hw: RW, hh: RH };
  let ac = null, lastSnd = 0;
  const thud = (k) => {
    const now = performance.now(); if (!ac || now - lastSnd < 40) return; lastSnd = now;
    const t = ac.currentTime, g = ac.createGain(), o = ac.createOscillator();
    o.frequency.setValueAtTime(110 + 50 * k, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.16);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25 * k + 0.02, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.22);
    const n = ac.createBufferSource(), buf = ac.createBuffer(1, ac.sampleRate * 0.08, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
    const f = ac.createBiquadFilter(), ng = ac.createGain(); f.type = 'lowpass'; f.frequency.value = 700 + 900 * k; ng.gain.value = 0.18 * k;
    n.buffer = buf; n.connect(f).connect(ng).connect(ac.destination); n.start(t);
  };

  /* ---------- rigid bodies ---------- */
  const corners = (b) => {
    const c = Math.cos(b.a), s = Math.sin(b.a), out = [];
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) out.push([b.x + c * i * b.hw - s * j * b.hh, b.y + s * i * b.hw + c * j * b.hh]);
    return out;
  };
  const inside = (b, p, tol) => {
    const c = Math.cos(b.a), s = Math.sin(b.a), dx = p[0] - b.x, dy = p[1] - b.y;
    return Math.abs(dx * c + dy * s) <= b.hw + tol && Math.abs(-dx * s + dy * c) <= b.hh + tol;
  };
  // Separating-axis test between two boxes; contact points are the corners of each box inside the other.
  const collide = (A, Bb, out) => {
    const ax = [Math.cos(A.a), Math.sin(A.a)], bx = [Math.cos(Bb.a), Math.sin(Bb.a)];
    const axes = [ax, [-ax[1], ax[0]], bx, [-bx[1], bx[0]]], ca = corners(A), cb = corners(Bb);
    let best = Infinity, n = null;
    for (const u of axes) {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const p of ca) { const d = p[0] * u[0] + p[1] * u[1]; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const p of cb) { const d = p[0] * u[0] + p[1] * u[1]; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      const o = Math.min(a1, b1) - Math.max(a0, b0); if (o <= 0) return;
      if (o < best) { best = o; n = u; }
    }
    if ((Bb.x - A.x) * n[0] + (Bb.y - A.y) * n[1] < 0) n = [-n[0], -n[1]];
    let pts = cb.filter((p) => inside(A, p, 0.5)).concat(ca.filter((p) => inside(Bb, p, 0.5)));
    if (!pts.length) pts = [[(A.x + Bb.x) / 2, (A.y + Bb.y) / 2]];
    if (pts.length > 2) { pts.sort((p, q) => (p[0] * n[0] + p[1] * n[1]) - (q[0] * n[0] + q[1] * n[1])); pts = [pts[0], pts[pts.length - 1]]; }
    for (const p of pts) out.push({ A, B: Bb, n, p, d: best / pts.length * pts.length, k: pts.length });
  };
  const STATIC = { x: 0, y: 0, a: 0, vx: 0, vy: 0, w: 0, inv: 0, invI: 0 };
  const walls = (b, out) => {
    for (const p of corners(b)) {
      if (p[1] > FH) out.push({ A: b, B: STATIC, n: [0, 1], p, d: p[1] - FH, k: 1, floor: true });
      if (p[0] < 0) out.push({ A: b, B: STATIC, n: [-1, 0], p, d: -p[0], k: 1 });
      if (p[0] > FW) out.push({ A: b, B: STATIC, n: [1, 0], p, d: p[0] - FW, k: 1 });
    }
  };
  const inv = (b) => (b === R ? 0 : b.pin || b.sleep ? 0 : b.inv), invI = (b) => (b === R ? 0 : b.pin || b.sleep ? 0 : b.invI);
  const velAt = (b, rx, ry) => [b.vx - b.w * ry, b.vy + b.w * rx];
  const wake = (b) => { if (b.sleep) { b.sleep = false; b.still = 0; } };
  const free = (b) => { if (b.pin) { b.pin = false; b.still = 0; } };

  const impact = (c, speed) => {
    const k = clamp((speed - 250) / 1600, 0, 1);
    if (speed < 250) return;
    const [px, py] = c.p, dir = Math.atan2(R.vy, R.vx);
    rings.push({ x: px, y: py, t: 0, k });
    for (let i = 0; i < 6 + k * 16; i++) {
      const a = dir + (Math.random() - 0.5) * 1.6, v = (200 + Math.random() * 600) * (0.4 + k);
      parts.push({ x: px, y: py, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: 0, max: 0.5 + Math.random() * 0.5, s: 1.5 + Math.random() * 2.5, chip: Math.random() < 0.45, r: Math.random() * 6, vr: (Math.random() - 0.5) * 20 });
    }
    for (let i = 0; i < 4 + k * 8; i++) parts.push({ x: px, y: py, vx: (Math.random() - 0.5) * 160 + Math.cos(dir) * 120, vy: -Math.random() * 90, life: 0, max: 0.7 + Math.random() * 0.6, s: 8 + Math.random() * 14, dust: true });
    shake = Math.min(18, shake + 3 + k * 14);
    if (k > 0.35) stop = performance.now() + 40 + k * 20;
    thud(k);
    const now = performance.now(); hits = now - hitT < 700 ? hits + 1 : 1; hitT = now;
    if (hits >= 2) { combo.textContent = `×${hits} STRIKE!`; combo.classList.remove('pop'); void combo.offsetWidth; combo.classList.add('pop'); }
  };

  const step = () => {
    for (const b of B) if (!b.pin && !b.sleep) { b.vy += G * DT; b.vx *= 0.999; b.w *= 0.995; }
    const cs = [];
    const all = R.on ? [R, ...B] : B;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      if ((a.pin || a.sleep || a === R) && (b.pin || b.sleep)) { if (a !== R) continue; }
      const n0 = cs.length; collide(a, b, cs);
      if (cs.length > n0) {
        const c = cs[n0], sp = Math.hypot(a.vx - b.vx, a.vy - b.vy);
        if (a === R) {
          const rel = (R.vx - b.vx) * c.n[0] + (R.vy - b.vy) * c.n[1];
          if (rel > 40) { free(b); wake(b); if (!b.hitCool) { impact(c, rel); b.hitCool = 0.12; } }
        } else {
          if (sp > 60) { if (!a.pin) wake(a); if (!b.pin) wake(b); }
          if (sp > 700) { if (a.pin && !b.pin && !b.sleep) free(a); if (b.pin && !a.pin && !a.sleep) free(b); }
        }
      }
    }
    for (const b of B) if (!b.pin && !b.sleep) walls(b, cs);
    for (const c of cs) {
      const { A, B: Bb, n } = c;
      c.ra = [c.p[0] - A.x, c.p[1] - A.y]; c.rb = [c.p[0] - Bb.x, c.p[1] - Bb.y];
      const rna = c.ra[0] * n[1] - c.ra[1] * n[0], rnb = c.rb[0] * n[1] - c.rb[1] * n[0];
      c.kn = inv(A) + inv(Bb) + rna * rna * invI(A) + rnb * rnb * invI(Bb);
      const t = [-n[1], n[0]], rta = c.ra[0] * t[1] - c.ra[1] * t[0], rtb = c.rb[0] * t[1] - c.rb[1] * t[0];
      c.t = t; c.kt = inv(A) + inv(Bb) + rta * rta * invI(A) + rtb * rtb * invI(Bb);
      const va = velAt(A, ...c.ra), vb = velAt(Bb, ...c.rb), vn = (vb[0] - va[0]) * n[0] + (vb[1] - va[1]) * n[1];
      c.bias = vn < -140 ? -REST * vn : 0; c.P = 0; c.T = 0;
      if (c.floor && vn < -500 && !A.pin) { A.sq = Math.min(0.12, -vn / 9000); if (vn < -700) thud(clamp(-vn / 3000, 0, 0.5)); }
    }
    for (let it = 0; it < 8; it++) for (const c of cs) {
      if (!c.kn) continue;
      const { A, B: Bb, n, t } = c, ia = inv(A), ib = inv(Bb), Ia = invI(A), Ib = invI(Bb);
      let va = velAt(A, ...c.ra), vb = velAt(Bb, ...c.rb);
      const vn = (vb[0] - va[0]) * n[0] + (vb[1] - va[1]) * n[1];
      let dP = (c.bias - vn) / c.kn; const P = Math.max(c.P + dP, 0); dP = P - c.P; c.P = P;
      const apply = (jx, jy) => {
        A.vx -= jx * ia; A.vy -= jy * ia; A.w -= (c.ra[0] * jy - c.ra[1] * jx) * Ia;
        Bb.vx += jx * ib; Bb.vy += jy * ib; Bb.w += (c.rb[0] * jy - c.rb[1] * jx) * Ib;
      };
      apply(n[0] * dP, n[1] * dP);
      if (!c.kt) continue;
      va = velAt(A, ...c.ra); vb = velAt(Bb, ...c.rb);
      const vt = (vb[0] - va[0]) * t[0] + (vb[1] - va[1]) * t[1];
      let dT = -vt / c.kt; const T = clamp(c.T + dT, -MU * c.P, MU * c.P); dT = T - c.T; c.T = T;
      apply(t[0] * dT, t[1] * dT);
    }
    for (const b of B) if (!b.pin && !b.sleep) { b.x += b.vx * DT; b.y += b.vy * DT; b.a += b.w * DT; }
    // push overlaps apart (positions only), shared by inverse mass
    for (const c of cs) {
      const ia = inv(c.A), ib = inv(c.B), s = ia + ib; if (!s) continue;
      const m = Math.max(c.d - SLOP, 0) * 0.35 / c.k / s;
      c.A.x -= c.n[0] * m * ia; c.A.y -= c.n[1] * m * ia; c.B.x += c.n[0] * m * ib; c.B.y += c.n[1] * m * ib;
    }
    for (const b of B) {
      if (b.hitCool) b.hitCool = Math.max(0, b.hitCool - DT);
      if (b.pin || b.sleep) continue;
      if (Math.hypot(b.vx, b.vy) < 14 && Math.abs(b.w) < 0.12) { if (++b.still > 30) { b.sleep = true; b.vx = b.vy = b.w = 0; } } else b.still = 0;
    }
  };

  /* ---------- tidy ---------- */
  const tidyStep = (dt) => {
    let done = true;
    for (const b of B) {
      b.a = Math.atan2(Math.sin(b.a), Math.cos(b.a));
      const k = 140, c = 2 * Math.sqrt(k) * 0.8;
      b.vx += ((b.hx - b.x) * k - b.vx * c) * dt; b.vy += ((b.hy - b.y) * k - b.vy * c) * dt; b.w += ((0 - b.a) * k - b.w * c) * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;
      if (Math.abs(b.x - b.hx) + Math.abs(b.y - b.hy) > 0.4 || Math.abs(b.a) > 0.002 || Math.hypot(b.vx, b.vy) > 4) done = false;
    }
    return done;
  };

  /* ---------- drawing ---------- */
  const draw = (dt) => {
    for (const b of B) {
      b.sq = (b.sq || 0) * Math.pow(0.0005, dt);
      const sp = Math.hypot(b.vx, b.vy), st = state === 'live' ? Math.min(sp / 5000, 0.18) : 0, va = Math.atan2(b.vy, b.vx);
      let t = `translate(${(b.x - b.hx).toFixed(2)}px,${(b.y - b.hy).toFixed(2)}px)`;
      if (st > 0.01) t += ` rotate(${va}rad) scale(${1 + st},${1 - st * 0.5}) rotate(${-va}rad)`;
      if (b.sq > 0.004) t += ` scale(${1 + b.sq},${1 - b.sq})`;
      t += ` rotate(${b.a.toFixed(4)}rad)`;
      b.el.style.transform = t;
    }
    shake *= Math.pow(0.002, dt);
    grid.style.translate = shake > 0.3 ? `${((Math.random() - 0.5) * shake).toFixed(1)}px ${((Math.random() - 0.5) * shake).toFixed(1)}px` : '';
    const w = fx.width, h = fx.height, dpr = fx._d; cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h); cx.translate(M, M);
    parts = parts.filter((p) => (p.life += dt) < p.max);
    for (const p of parts) {
      const f = 1 - p.life / p.max;
      if (p.dust) { p.vx *= 0.94; p.vy *= 0.94; p.x += p.vx * dt; p.y += p.vy * dt; cx.fillStyle = `rgb(200 200 200/${(0.16 * f).toFixed(3)})`; cx.beginPath(); cx.arc(p.x, p.y, p.s * (1.6 - f * 0.6), 0, 7); cx.fill(); continue; }
      p.vy += 1500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      if (p.y > FH) { p.y = FH; p.vy *= -0.3; p.vx *= 0.7; }
      cx.fillStyle = `rgb(255 255 255/${f.toFixed(3)})`;
      if (p.chip) { cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r); cx.fillRect(-p.s, -p.s * 0.6, p.s * 2, p.s * 1.2); cx.restore(); }
      else { cx.beginPath(); cx.arc(p.x, p.y, p.s * 0.6, 0, 7); cx.fill(); }
    }
    rings = rings.filter((r) => (r.t += dt) < 0.35);
    for (const r of rings) {
      const f = r.t / 0.35;
      cx.strokeStyle = `rgb(255 255 255/${(1 - f).toFixed(3)})`; cx.lineWidth = 3 * (1 - f) + 0.5;
      cx.beginPath(); cx.arc(r.x, r.y, 8 + f * (40 + r.k * 50), 0, 7); cx.stroke();
      if (r.t < 0.07) { cx.fillStyle = `rgb(255 255 255/${(0.9 - r.t * 12).toFixed(3)})`; cx.beginPath(); cx.arc(r.x, r.y, 10 + r.k * 16, 0, 7); cx.fill(); }
    }
  };
  const drawRook = (dt) => {
    // the rook leans into its travel and swings a little when it stops
    const target = clamp(R.vx / 55, -30, 30);
    R.tv += ((target - R.tilt) * 260 - R.tv * 14) * dt; R.tilt += R.tv * dt; R.a = R.tilt * Math.PI / 180;
    rook.style.transform = `translate3d(${R.cx - 20}px,${R.cy - 28}px,0) rotate(${R.tilt.toFixed(2)}deg)`;
  };

  /* ---------- loop ---------- */
  const loop = (now) => {
    raf = 0; const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const r = grid.getBoundingClientRect();
    if (R.on) {
      const lx = R.cx - r.left, ly = R.cy - r.top;
      if (dt > 0) { R.vx = R.vx * 0.4 + clamp((lx - R.x) / dt, -6000, 6000) * 0.6; R.vy = R.vy * 0.4 + clamp((ly - R.y) / dt, -6000, 6000) * 0.6; }
      R.x = lx; R.y = ly; drawRook(dt);
    } else { R.vx = R.vy = 0; }
    if (state === 'live') {
      if (now >= stop) { acc += dt; let n = 0; while (acc >= DT && n++ < 8) { step(); acc -= DT; } if (n >= 8) acc = 0; }
      if (!mated && B.every((b) => !b.pin && b.sleep)) { mated = true; mate.classList.remove('on'); void mate.offsetWidth; mate.classList.add('on'); thud(0.6); }
    } else if (state === 'tidy') {
      if (tidyStep(dt)) return finish();
    }
    draw(dt);
    if (shown && (state !== 'idle')) raf = requestAnimationFrame(loop);
  };
  const kick = () => { if (!raf) { last = 0; raf = requestAnimationFrame(loop); } };

  /* ---------- rook mode ---------- */
  const setRook = () => {
    const on = state === 'live' && armed && (inSec || touching);
    if (on === R.on) return;
    R.on = on; root.classList.toggle('rook', on); rook.classList.toggle('on', on);
    if (on) { const r = grid.getBoundingClientRect(); R.x = R.cx - r.left; R.y = R.cy - r.top; R.vx = R.vy = 0; }
  };
  addEventListener('pointermove', (e) => {
    if (state === 'idle') return;
    if (e.pointerType === 'touch' && !touching) return;
    R.cx = e.clientX; R.cy = e.clientY; inSec = !!e.target.closest?.('#everything') || touching; setRook();
  }, { passive: true, capture: true });
  document.addEventListener('pointerleave', () => { inSec = false; setRook(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && armed) { armed = false; setRook(); } });
  grid.addEventListener('pointerdown', (e) => {
    if (state !== 'live') return;
    R.cx = e.clientX; R.cy = e.clientY;
    if (e.pointerType === 'touch') { touching = true; try { grid.setPointerCapture(e.pointerId); } catch { /* no capture */ } }
    armed = true; inSec = true; setRook();
  });
  const lift = () => { if (touching) { touching = false; setRook(); } };
  grid.addEventListener('pointerup', lift); grid.addEventListener('pointercancel', lift);
  addEventListener('scroll', () => { if (R.on && !touching) { const t = document.elementFromPoint(R.cx, R.cy); inSec = !!t?.closest('#everything'); setRook(); } }, { passive: true });

  /* ---------- start / tidy ---------- */
  const fit = () => {
    const d = Math.min(2, devicePixelRatio || 1); fx._d = d;
    fx.width = (FW + M * 2) * d; fx.height = (FH + M * 2) * d;
    Object.assign(fx.style, { left: `${-M}px`, top: `${-M}px`, width: `${FW + M * 2}px`, height: `${FH + M * 2}px` });
  };
  const start = () => {
    FW = grid.clientWidth; const h0 = grid.clientHeight; FH = h0 + 150;
    B = tiles.map((el) => {
      const w = el.offsetWidth, h = el.offsetHeight, hx = el.offsetLeft + w / 2, hy = el.offsetTop + h / 2, m = (w * h) / 10000;
      return { el, hx, hy, x: hx, y: hy, a: 0, vx: 0, vy: 0, w: 0, hw: w / 2, hh: h / 2, inv: 1 / m, invI: 12 / (m * (w * w + h * h)), pin: true, sleep: false, still: 0, sq: 0, hitCool: 0 };
    });
    grid.style.height = `${FH}px`; grid.classList.add('knocked'); grid.append(fx, combo, mate); fit();
    state = 'live'; armed = true; inSec = true; mated = false; parts = []; rings = []; hits = 0;
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac = null; } }
    btn.textContent = 'Tidy up'; btn.setAttribute('aria-pressed', 'true'); setRook(); kick();
  };
  const tidy = () => {
    state = 'tidy'; armed = false; setRook(); mate.classList.remove('on'); combo.classList.remove('pop');
    for (const b of B) { b.pin = false; b.sleep = false; }
    btn.textContent = 'Knock it over'; btn.setAttribute('aria-pressed', 'false'); kick();
  };
  const finish = () => {
    state = 'idle'; raf = 0;
    for (const b of B) b.el.style.transform = '';
    grid.style.height = ''; grid.style.translate = ''; grid.classList.remove('knocked'); fx.remove(); combo.remove(); mate.remove(); B = [];
  };
  btn.addEventListener('click', (e) => { R.cx = e.clientX || R.cx; R.cy = e.clientY || R.cy; if (state === 'live') tidy(); else if (state === 'idle') start(); });
  whenVisible(grid, (v) => { shown = v; if (v && state !== 'idle') kick(); });
})();

/* Custom cursor: a dot and a ring. The ring wears the tool for whatever you're over. */
(() => {
  if (calm || !matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  const I = {
    liquify: '<path d="M2 8c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/><path d="M2 16c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/>',
    brush: '<path d="m9 12 8-8a2.8 2.8 0 1 1 4 4l-8 8"/><path d="M7 15c-1.7 0-3 1.3-3 3 0 1.3-2.5 1.5-2 2 1 1 2.5 2 4 2 2.2 0 4-1.8 4-4a3 3 0 0 0-3-3z"/>',
    grab: '<path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
    scroll: '<path d="M12 4v16"/><path d="m6 14 6 6 6-6"/>',
    lens: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    split: '<path d="M12 3v18"/><path d="m7 8-4 4 4 4"/><path d="m17 8 4 4-4 4"/>',
    knock: '<path d="M4 20h16"/><rect x="5" y="10" width="6" height="6" rx="1" transform="rotate(-12 8 13)"/><rect x="13" y="6" width="6" height="6" rx="1" transform="rotate(10 16 9)"/>',
    ask: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    face: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/>',
    heal: '<path d="M18 6v12M6 6v12"/><rect x="2" y="6" width="20" height="12" rx="2"/>',
    select: '<path d="M7 22a5 5 0 0 1-2-4"/><path d="M3.3 14A6.8 6.8 0 0 1 2 10c0-4.4 4.5-8 10-8s10 3.6 10 8-4.5 8-10 8a12 12 0 0 1-5-1"/><circle cx="5" cy="16" r="2"/>',
    ai: '<path d="M22 17a2 2 0 0 1-2 2H7l-4 3V5a2 2 0 0 1 2-2h15a2 2 0 0 1 2 2z"/>',
    text: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
    filters: '<circle cx="9" cy="9" r="6"/><circle cx="15" cy="15" r="6"/>',
    gif: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16M17 4v16"/>',
    video: '<path d="m16 13 6 4V7l-6 4"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  };
  const cur = mk('div', 'cur', `<i class="cur-ring"><b><svg viewBox="0 0 24 24"></svg></b></i><i class="cur-dot"></i>`);
  cur.setAttribute('aria-hidden', 'true'); document.body.append(cur);
  const ring = cur.firstChild, dot = cur.lastChild, svg = ring.querySelector("svg");
  let x = -100, y = -100, rx = -100, ry = -100, raf = 0, icon = '';
  document.documentElement.classList.add('cc');
  // The dot is always exactly at the pointer; the ring trails by a hair. Position comes from every
  // pointer event (move, down, up, captured drags) and from native drag events, which otherwise
  // freeze pointer events mid-drag and made the cursor jump on release.
  const frame = () => {
    raf = 0; rx += (x - rx) * 0.6; ry += (y - ry) * 0.6;
    if (Math.abs(x - rx) + Math.abs(y - ry) < 0.3) { rx = x; ry = y; }
    ring.style.transform = `translate3d(${rx.toFixed(1)}px,${ry.toFixed(1)}px,0)`; dot.style.transform = `translate3d(${x}px,${y}px,0)`;
    if (rx !== x || ry !== y) raf = requestAnimationFrame(frame);
  };
  const track = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    if (!e.clientX && !e.clientY) return; // synthetic or end-of-drag events report 0,0
    x = e.clientX; y = e.clientY; dot.style.transform = `translate3d(${x}px,${y}px,0)`;
    cur.classList.remove('gone'); if (!raf) raf = requestAnimationFrame(frame);
  };
  ['pointermove', 'pointerdown', 'pointerup', 'pointerrawupdate', 'dragover', 'drag'].forEach((n) => addEventListener(n, track, { passive: true, capture: true }));
  addEventListener('dragstart', (e) => { if (e.target.closest?.('img, canvas')) e.preventDefault(); }, true);
  document.addEventListener('pointerleave', () => cur.classList.add('gone'));
  document.addEventListener('pointerover', (e) => {
    const t = e.target;
    const hide = t.closest('#ed, .ed-stage .split');
    const link = !hide && t.closest('a, button, summary, [role=slider], [role=tab], input, label');
    const pad = t.closest('.card .pad'), card = t.closest('.card'), sec = t.closest('[data-cur]');
    const name = hide || link ? '' : pad ? pad.closest('.card').dataset.fx : card ? 'grab' : sec?.dataset.cur || '';
    cur.classList.toggle('hide', !!hide); cur.classList.toggle('link', !!link); cur.classList.toggle('icon', !!name);
    if (name !== icon) { icon = name; svg.innerHTML = I[name] || ''; }
  });
})();

/* Images lean with scroll speed */
(() => {
  if (calm) return;
  const root = document.documentElement; let last = scrollY, v = 0, raf = 0;
  const tick = () => { raf = 0; const d = scrollY - last; last = scrollY; v += (clamp(d * 0.06, -3.5, 3.5) - v) * 0.2; root.style.setProperty('--sv', v.toFixed(3)); if (Math.abs(v) > 0.01 || d) raf = requestAnimationFrame(tick); else root.style.setProperty('--sv', 0); };
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(tick); }, { passive: true });
})();

/* Headings decode once, the first time they come into view; numbers count up. */
(() => {
  if (calm) return;
  const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ$#*+%&';
  const scramble = (el) => {
    if (el.dataset.busy) return; el.dataset.busy = 1;
    const text = el.dataset.text || (el.dataset.text = el.textContent); el.setAttribute('aria-label', text);
    el.style.minHeight = `${el.offsetHeight}px`;
    const t0 = performance.now(), dur = 300 + text.length * 28;
    const step = (t) => {
      const p = (t - t0) / dur, n = Math.floor(p * text.length);
      el.textContent = p >= 1 ? text : text.slice(0, n) + [...text.slice(n)].map((ch) => (ch === ' ' || ch === '.' ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join('');
      if (p < 1) requestAnimationFrame(step); else { el.style.minHeight = ''; delete el.dataset.busy; }
    };
    requestAnimationFrame(step);
  };
  const seen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { scramble(e.target); seen.unobserve(e.target); } }), { rootMargin: '0px 0px -15% 0px' });
  document.querySelectorAll('main h2').forEach((h) => seen.observe(h));
  const count = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return; count.unobserve(e.target);
    const el = e.target, m = el.textContent.match(/^([\d.]+)(.*)$/); if (!m) return;
    const end = parseFloat(m[1]), dec = (m[1].split('.')[1] || '').length, t0 = performance.now();
    const step = (t) => { const p = ease((t - t0) / 1100); el.textContent = (end * p).toFixed(dec) + m[2]; if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), { threshold: 0.6 });
  document.querySelectorAll('.facts b').forEach((b) => count.observe(b));
})();


/* Download: pick the visitor's platform, link its installer, and highlight it in the list. */
(() => {
  const ua = navigator.userAgent, os = /Android|iPhone|iPad/.test(ua) ? '' : /Mac/.test(ua) ? 'mac' : /Linux|X11|CrOS/.test(ua) ? 'linux' : /Win/.test(ua) ? 'win' : '';
  const NAME = { win: 'Windows', mac: 'macOS', linux: 'Linux' };
  const FILE = { win: /x64-setup\.exe$/, mac: /aarch64\.dmg$/, linux: /amd64\.AppImage$/ };
  const BASE = 'https://github.com/D1egs/west-edit/releases/download/v0.3.0/';
  const KNOWN = { win: 'West.Edit_0.3.0_x64-setup.exe', mac: 'West.Edit_0.3.0_aarch64.dmg', linux: 'West.Edit_0.3.0_amd64.AppImage' };
  const set = (href, ver) => {
    document.querySelectorAll('[data-dl]').forEach((el) => { if (href) el.href = href; const t = el.querySelector('[data-dltext]'); if (t && os) t.textContent = `Download for ${NAME[os]}`; });
    if (ver) document.querySelectorAll('[data-ver]').forEach((el) => { el.textContent = ver; });
  };
  document.querySelectorAll('.dl-grid [data-os]').forEach((el) => el.classList.toggle('mine', el.dataset.os === os));
  const note = document.querySelector('[data-dlnote]');
  if (note) note.textContent = os ? `We picked the ${NAME[os]} build for you. Other platforms are below.` : 'West Edit runs on Windows, macOS and Linux desktops. Pick your platform below.';
  if (os) set(BASE + KNOWN[os]);
  fetch('https://api.github.com/repos/D1egs/west-edit/releases/latest').then((r) => (r.ok ? r.json() : null)).then((rel) => {
    if (!rel) return;
    const a = os && rel.assets.find((x) => FILE[os].test(x.name));
    set(a ? a.browser_download_url : null, rel.tag_name);
  }).catch(() => {});
})();
