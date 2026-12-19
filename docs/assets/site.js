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
    adjust(px, w, h, a) {
      const vals = [a.exposure || 0, a.brightness || 0, a.contrast || 0, a.saturation || 0, a.vibrance || 0, a.hue || 0, a.temperature || 0, a.tint || 0, a.vignette || 0, a.grain || 0, 0, 255, 1];
      const ap = ex.alloc(52); new Float32Array(ex.memory.buffer, ap, 13).set(vals);
      const pp = put(px, px.length);
      ex.adjust(pp, w, h, ap, 0, 0);
      px.set(mem().subarray(pp, pp + px.length)); ex.dealloc(pp, px.length); ex.dealloc(ap, 52);
    },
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

/* Tool cards: a small physics table. Grab a card by its text and throw it: it keeps
   its momentum, bounces off the edges and the other cards, then springs home. While
   it hangs from your pointer it swings like the app's drag preview. With a mouse,
   cards lean toward the cursor and catch the light. The picture on each card is a
   toy version of its tool, and it reacts to being thrown too. */
(() => {
  const table = document.querySelector('#tools .table'); if (!table) return;
  const warpMap = document.querySelector('#warp feDisplacementMap');
  const bodies = [];
  let raf = 0, shown = false, W = 0, H = 0;
  const kick = () => { if (!raf && shown) raf = requestAnimationFrame(loop); };

  /* ---------- per-tool toys ---------- */
  const FX = {};

  FX.liquify = { // the picture really is liquified, by the Rust engine
    init(b, pad) {
      const cv = mk('canvas'), w = 480, h = 190; cv.width = w; cv.height = h; pad.append(cv, mk('span', 'pl', 'Move across the picture'));
      const g = cv.getContext('2d', { willReadFrequently: true });
      let orig = null, liq = null, last = null, idle = 0;
      const fresh = async () => { const eng = await engine; liq?.dispose(); liq = eng ? eng.liquify(orig.data, w, h) : null; };
      photoP.then(async (img) => {
        coverDraw(g, img, w, h, 1.1);
        g.strokeStyle = 'rgb(255 255 255/.22)'; g.lineWidth = 1; g.beginPath();
        for (let x = 0; x <= w; x += 24) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); }
        for (let y = 0; y <= h; y += 24) { g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); }
        g.stroke(); orig = g.getImageData(0, 0, w, h); fresh();
      });
      const heal = () => { if (!orig) return; cv.classList.add('fade'); setTimeout(() => { g.putImageData(orig, 0, 0); fresh(); cv.classList.remove('fade'); }, 260); };
      pad.addEventListener('pointermove', (e) => {
        if (!hovering(e)) return;
        const [u, v] = local(e, pad), p = { x: u * w, y: v * h };
        if (last && liq) {
          const dx = p.x - last.x, dy = p.y - last.y, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 8));
          for (let i = 1; i <= n; i++) { const r = liq.dab(last.x + dx * i / n, last.y + dy * i / n, dx / n, dy / n, 0, 80, 0.35, 0.9); if (r) g.putImageData(new ImageData(r.data, r.w, r.h), r.x, r.y); }
        } else if (last && !liq) { b.warp = Math.max(b.warp, 30); kick(); }
        last = p; clearTimeout(idle); idle = setTimeout(heal, 1800);
      });
      pad.addEventListener('pointerleave', () => { last = null; });
    },
    held(b, sp) { b.warp = Math.max(b.warp * 0.85, Math.min(90, sp * 3)); },
    thrown(b, sp) { b.warp = Math.max(b.warp, Math.min(90, 20 + sp * 2.5)); },
    tick(b) { b.warp *= b.held ? 1 : 0.92; const on = b.warp > 0.4; b.el.classList.toggle('warping', on); if (on) warpMap.setAttribute('scale', b.warp.toFixed(1)); return on; },
  };

  FX.face = { // 21-point front mesh plus a side profile; slide for forward growth
    init(b, pad) {
      const front = [[60,8],[36,18],[28,42],[32,70],[42,90],[60,104],[78,90],[88,70],[92,42],[84,18],[42,44],[53,45],[67,45],[78,44],[45,34],[75,34],[60,48],[60,62],[53,66],[67,66],[60,80]];
      const pA = [[150,6],[158,32],[155,42],[176,58],[162,66],[165,74],[160,79],[162,85],[155,92],[158,103],[148,113],[128,117],[124,120]];
      const pB = [[150,6],[159,32],[157,42],[181,57],[170,64],[175,72],[171,78],[174,84],[168,90],[176,100],[166,111],[136,115],[128,120]];
      const edges = new Set();
      front.forEach((p, i) => front.map((q, j) => [Math.hypot(p[0] - q[0], p[1] - q[1]), j]).sort((a, c) => a[0] - c[0]).slice(1, 4).forEach(([, j]) => edges.add(i < j ? i + '-' + j : j + '-' + i)));
      b.edges = [...edges].map((s) => s.split('-').map(Number));
      pad.innerHTML = `<svg viewBox="0 0 240 124"><g class="mesh"></g><path class="ghost"/><path class="live"/><g class="pts">${front.map(() => '<circle r="1.8"/>').join('')}${pA.map(() => '<circle r="1.5" class="pp"/>').join('')}</g></svg><span class="pl">forward growth <b>0%</b></span>`;
      const smooth = (p) => { let d = `M${p[0][0]},${p[0][1]}`; for (let i = 0; i < p.length - 1; i++) { const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2; d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`; } return d; };
      const mesh = pad.querySelector('.mesh'), live = pad.querySelector('.live'), dots = [...pad.querySelectorAll('.pts circle')], lab = pad.querySelector('.pl b');
      pad.querySelector('.ghost').setAttribute('d', smooth(pA));
      mesh.innerHTML = b.edges.map(() => '<line/>').join(''); const lines = [...mesh.children];
      b.g = 0; b.gv = 0; b.gt = 0.35;
      b.drawFace = () => {
        const g = b.g, wob = Math.sin(performance.now() / 90) * Math.min(3, Math.abs(b.gv) * 30);
        const fp = front.map(([x, y], i) => { let dx = 0, dy = 0; if ([3, 4].includes(i)) dx = -3 * g; if ([6, 7].includes(i)) dx = 3 * g; if (i === 5) dy = 5 * g; if (i === 20) dy = 2 * g; return [x + dx, y + dy + (i % 2 ? wob : -wob) * 0.3]; });
        const pp = pA.map((a, i) => [a[0] + (pB[i][0] - a[0]) * g, a[1] + (pB[i][1] - a[1]) * g]);
        live.setAttribute('d', smooth(pp));
        b.edges.forEach(([i, j], k) => { const l = lines[k]; l.setAttribute('x1', fp[i][0]); l.setAttribute('y1', fp[i][1]); l.setAttribute('x2', fp[j][0]); l.setAttribute('y2', fp[j][1]); });
        fp.concat(pp).forEach(([x, y], i) => { dots[i].setAttribute('cx', x.toFixed(1)); dots[i].setAttribute('cy', y.toFixed(1)); });
        lab.textContent = `${Math.round(clamp(g, 0, 1) * 100)}%`;
      };
      b.drawFace();
      pad.addEventListener('pointermove', (e) => { if (!hovering(e)) return; b.gt = clamp(local(e, pad)[0] * 1.25 - 0.12, 0, 1); b.toy = true; kick(); });
    },
    thrown(b, sp) { b.gv += Math.min(0.3, sp * 0.01); b.toy = true; },
    tick(b) { const d = b.gt - b.g; b.gv = (b.gv + d * 0.14) * 0.78; b.g += b.gv; b.drawFace(); const on = Math.abs(d) + Math.abs(b.gv) > 0.001; if (!on) b.toy = false; return on; },
  };

  FX.heal = { // rub the spots away
    init(b, pad) {
      pad.classList.add('photo'); const lab = mk('span', 'pl'); pad.append(lab);
      const spots = []; let left = 0, last = null, wait = 0;
      const label = () => { lab.textContent = left ? `${left} spot${left > 1 ? 's' : ''} left. Rub them out.` : 'Clean.'; };
      b.respawn = () => {
        clearTimeout(wait); spots.forEach((s) => s.el.remove()); spots.length = 0; left = 9;
        for (let i = 0; i < left; i++) { const s = { x: 0.07 + Math.random() * 0.86, y: 0.12 + Math.random() * 0.7, hp: 1, el: mk('i') }; s.el.style.cssText = `left:${s.x * 100}%;top:${s.y * 100}%;--s:${8 + Math.random() * 10}px`; pad.append(s.el); spots.push(s); }
        label();
      };
      pad.addEventListener('pointermove', (e) => {
        if (!hovering(e)) return;
        const r = pad.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, d = last ? Math.hypot(x - last.x, y - last.y) : 0; last = { x, y };
        spots.forEach((s) => {
          if (s.hp <= 0 || Math.hypot(s.x * r.width - x, s.y * r.height - y) > 24) return;
          s.hp -= d / 55; s.el.style.opacity = Math.max(0, s.hp);
          if (s.hp <= 0) { const ring = mk('span', 'ring'); ring.style.cssText = `left:${s.x * 100}%;top:${s.y * 100}%`; pad.append(ring); ring.addEventListener('animationend', () => ring.remove()); setTimeout(() => ring.remove(), 900); left--; label(); if (!left) wait = setTimeout(b.respawn, 2400); }
        });
      });
      pad.addEventListener('pointerleave', () => { last = null; });
      b.respawn();
    },
    thrown(b, sp) { if (sp > 10) b.respawn(); },
  };

  FX.layers = { // three translucent sheets: drag them apart, throw the card to fan them
    init(b, pad) {
      pad.innerHTML = '<span class="ly l0"><em>Photo</em></span><span class="ly l1"><em>Warm grade · soft light</em></span><span class="ly l2"><em>Text</em>Howdy</span><span class="pl">Drag the layers</span>';
      b.sheets = [...pad.querySelectorAll('.ly')].map((el) => ({ el, x: 0, y: 0, vx: 0, vy: 0, held: false, tx: 0, ty: 0, sx: 0, sy: 0 }));
      b.sheets.forEach((s) => {
        s.el.addEventListener('pointerdown', (e) => { if (e.button) return; s.el.setPointerCapture(e.pointerId); s.held = true; s.sx = e.clientX - s.x; s.sy = e.clientY - s.y; s.tx = s.x; s.ty = s.y; s.el.classList.add('up'); b.toy = true; kick(); });
        s.el.addEventListener('pointermove', (e) => { if (s.held) { s.tx = e.clientX - s.sx; s.ty = e.clientY - s.sy; } });
        const up = () => { s.held = false; s.el.classList.remove('up'); };
        s.el.addEventListener('pointerup', up); s.el.addEventListener('pointercancel', up);
      });
    },
    thrown(b) { b.toy = true; },
    tick(b) {
      const f = clamp(Math.hypot(b.vx, b.vy) / 12 + Math.hypot(b.x, b.y) / 160, 0, 1.4), dir = b.vx < 0 ? -1 : 1; let busy = false;
      b.sheets.forEach((s, i) => {
        const k = i - 1, hx = s.held ? s.tx : k * f * 30 * dir, hy = s.held ? s.ty : -k * f * 10;
        s.vx = (s.vx + (hx - s.x) * 0.2) * 0.72; s.vy = (s.vy + (hy - s.y) * 0.2) * 0.72; s.x += s.vx; s.y += s.vy;
        s.el.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px) rotate(${(k * f * 10 * dir + s.vx * 0.6).toFixed(2)}deg)`;
        if (s.held || Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.vx) + Math.abs(s.vy) > 0.05) busy = true;
      });
      if (!busy) b.toy = false; return busy;
    },
  };

  FX.select = { // draw a lasso; it closes and the ants march
    init(b, pad) {
      pad.classList.add('photo');
      pad.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><defs><mask id="selmask"><rect width="100" height="100" fill="#fff"/><polygon fill="#000"/></mask></defs><rect class="dim" width="100" height="100" mask="url(#selmask)"/><polyline class="ln b" vector-effect="non-scaling-stroke"/><polyline class="ln" vector-effect="non-scaling-stroke"/></svg><span class="pl">Draw a loop</span>';
      const svg = pad.querySelector('svg'), poly = pad.querySelector('polygon'), ls = [...pad.querySelectorAll('polyline')], lab = pad.querySelector('.pl');
      let pts = [], drawing = false;
      const put = (close) => { const s = pts.map((p) => p.join(',')).join(' ') + (close && pts.length ? ' ' + pts[0].join(',') : ''); ls.forEach((l) => l.setAttribute('points', s)); };
      pad.addEventListener('pointerdown', (e) => { if (e.button) return; pad.setPointerCapture(e.pointerId); drawing = true; pts = []; svg.classList.remove('closed'); poly.setAttribute('points', ''); lab.textContent = 'Lasso'; });
      pad.addEventListener('pointermove', (e) => { if (!drawing) return; const [u, v] = local(e, pad), p = [+(u * 100).toFixed(1), +(v * 100).toFixed(1)], q = pts[pts.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.2) { pts.push(p); put(false); } });
      const end = () => { if (!drawing) return; drawing = false; if (pts.length < 6) { pts = []; put(false); lab.textContent = 'Draw a loop'; return; } put(true); poly.setAttribute('points', pts.map((p) => p.join(',')).join(' ')); svg.classList.add('closed'); lab.textContent = 'Selected. Every tool stays inside.'; };
      pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
      // start with a loose loop so the idea reads before anyone draws
      pts = Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2; return [+(50 + 30 * Math.cos(a) + 4 * Math.sin(a * 3)).toFixed(1), +(52 + 32 * Math.sin(a) + 3 * Math.cos(a * 2)).toFixed(1)]; });
      put(true); poly.setAttribute('points', pts.map((p) => p.join(',')).join(' ')); svg.classList.add('closed');
    },
  };

  FX.ai = { // a typed prompt turns into a line drawing
    init(b, pad) {
      const ARTS = [
        { p: 'draw a cactus at sundown', d: ['<circle cx="88" cy="20" r="10"/>', '<path d="M8 58h104"/>', '<path d="M54 58V20a5 5 0 0 1 10 0v38"/>', '<path d="M54 38h-7a4 4 0 0 1-4-4v-9"/>', '<path d="M64 32h7a4 4 0 0 0 4-4v-7"/>', '<path d="M18 58c4-6 10-6 14 0"/>'] },
        { p: 'a horseshoe and two stars', d: ['<path d="M46 10v22a14 14 0 0 0 28 0V10"/>', '<path d="M53 10v22a7 7 0 0 0 14 0V10"/>', '<path d="M20 12l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z"/>', '<path d="M98 30l1.8 3.7 4.1.6-3 2.9.7 4-3.6-1.9-3.6 1.9.7-4-3-2.9 4.1-.6z"/>', '<path d="M10 58h100"/>'] },
        { p: 'mountains under a crescent moon', d: ['<path d="M6 58l24-28 12 12 20-26 30 42"/>', '<path d="M50 28l6 4 6-8"/>', '<path d="M92 8a10 10 0 1 0 8 16 8 8 0 1 1-8-16z"/>', '<path d="M4 58h112"/>'] },
      ];
      pad.classList.add('fx-ai');
      pad.innerHTML = '<div class="pr"><i></i><span></span></div><svg viewBox="0 0 120 64"></svg><span class="pl">Click for another prompt</span>';
      const pr = pad.querySelector('.pr span'), svg = pad.querySelector('svg');
      let n = -1, timer = 0;
      b.prompt = () => {
        clearTimeout(timer); n = (n + 1) % ARTS.length; const a = ARTS[n]; svg.innerHTML = ''; let k = 0;
        const type = () => {
          pr.textContent = a.p.slice(0, ++k);
          if (k < a.p.length && !calm) { timer = setTimeout(type, 34 + Math.random() * 40); return; }
          pr.textContent = a.p;
          svg.innerHTML = a.d.join(''); [...svg.children].forEach((el, i) => { el.setAttribute('pathLength', '1'); el.style.transitionDelay = `${0.1 + i * 0.14}s`; });
          requestAnimationFrame(() => requestAnimationFrame(() => svg.classList.add('drawn')));
        };
        svg.classList.remove('drawn'); type();
      };
      pad.addEventListener('click', () => b.prompt());
      const once = new IntersectionObserver(([e]) => { if (e.isIntersecting) { b.prompt(); once.disconnect(); } }, { threshold: 0.6 }); once.observe(pad);
    },
    thrown(b, sp) { if (sp > 6) b.prompt(); },
  };

  FX.text = { // tracking and stroke, live
    init(b, pad) {
      pad.innerHTML = '<svg viewBox="0 0 240 110"><text x="120" y="70" text-anchor="middle">Howdy</text></svg><span class="pl">tracking <b>0</b> · stroke <b>0</b></span>';
      const t = pad.querySelector('text'), bs = pad.querySelectorAll('.pl b');
      b.tr = 0; b.trv = 0; b.trt = 2; b.st = 0; b.stv = 0; b.stt = 1.5;
      b.drawText = () => { t.setAttribute('letter-spacing', b.tr.toFixed(1)); t.style.strokeWidth = Math.max(0, b.st).toFixed(2); bs[0].textContent = Math.round(b.tr); bs[1].textContent = Math.max(0, b.st).toFixed(1); };
      pad.addEventListener('pointermove', (e) => { if (!hovering(e)) return; const [u, v] = local(e, pad); b.trt = -4 + u * 22; b.stt = (1 - v) * 6; b.toy = true; kick(); });
      b.drawText();
    },
    thrown(b, sp) { b.trv += Math.min(8, sp * 0.4); b.toy = true; },
    tick(b) { const a = b.trt - b.tr, c = b.stt - b.st; b.trv = (b.trv + a * 0.16) * 0.74; b.stv = (b.stv + c * 0.16) * 0.74; b.tr += b.trv; b.st += b.stv; b.drawText(); const on = Math.abs(a) + Math.abs(b.trv) + Math.abs(c) + Math.abs(b.stv) > 0.01; if (!on) b.toy = false; return on; },
  };

  FX.filters = { // 18 real Rust filters in six groups, with a split to compare
    init(b, pad) {
      const LIST = { Blur: [[0, 'Motion blur', 0, 14], [5, 'Pixelate', 7]], Artistic: [[6, 'Oil paint', 2, 20], [7, 'Halftone', 6, 45], [1, 'Emboss', 135, 2], [2, 'Edge detect', 2]], Distort: [[10, 'Wave', 6, 50], [11, 'Ripple', 5, 26], [12, 'Twirl', 180, 0.8], [17, 'Pinch / bulge', 0, 0.8, 0.5]], Color: [[3, 'Posterize', 6], [4, 'Threshold', 128], [14, 'Invert'], [15, 'Solarize', 128], [16, 'Sepia', 0.8]], Light: [[8, 'Glow', 10, 1.2], [9, 'Chromatic aberration', 4]], Noise: [[13, 'Add noise', 30, 1]] };
      const cats = Object.keys(LIST), w = 480, h = 200;
      pad.removeAttribute('aria-hidden');
      const cv = mk('canvas'); cv.width = w; cv.height = h; cv.setAttribute('aria-hidden', 'true');
      const chips = mk('div', 'chips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Filter group');
      chips.innerHTML = cats.map((c) => `<button type="button" aria-pressed="false">${c}</button>`).join('');
      const lab = mk('span', 'pl'); pad.append(cv, chips, lab);
      const g = cv.getContext('2d'), origC = mk('canvas'); origC.width = w; origC.height = h;
      let orig = null, out = null, split = 0.5, ci = 0, idx = cats.map(() => 0), touched = 0;
      const show = () => { if (!out) return; g.putImageData(out, 0, 0); const sx = Math.round(split * w); if (sx > 0) g.drawImage(origC, 0, 0, sx, h, 0, 0, sx, h); g.fillStyle = '#fff'; g.fillRect(sx - 1, 0, 2, h); };
      const run = async () => {
        if (!orig) return; const f = LIST[cats[ci]][idx[ci]], eng = await engine;
        out = new ImageData(new Uint8ClampedArray(orig.data), w, h);
        if (eng) eng.fx(out.data, w, h, f[0], f[2] || 0, f[3] || 0, f[4] || 0);
        chips.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-pressed', i === ci));
        lab.textContent = `${f[1]} · ${cats[ci]}${eng ? ' · Rust' : ''}`; show();
      };
      photoP.then((img) => { const o = origC.getContext('2d', { willReadFrequently: true }); coverDraw(o, img, w, h, 1.05); orig = o.getImageData(0, 0, w, h); run(); });
      chips.querySelectorAll('button').forEach((x, i) => x.addEventListener('click', (e) => { e.stopPropagation(); if (ci === i) idx[i] = (idx[i] + 1) % LIST[cats[i]].length; ci = i; touched = performance.now(); run(); }));
      cv.addEventListener('pointermove', (e) => { if (!hovering(e)) return; split = local(e, cv)[0]; touched = performance.now(); show(); });
      cv.addEventListener('click', () => { idx[ci] = (idx[ci] + 1) % LIST[cats[ci]].length; touched = performance.now(); run(); });
      let next = 0;
      b.auto = (t) => { // wander through the catalogue while nobody is using it
        if (calm || t - touched < 4000) return false;
        split = 0.5 + 0.3 * Math.sin(t / 1400); show();
        if (t > next) { next = t + 2600; if (next - 2600 > 0) { ci = (ci + 1) % cats.length; run(); } }
        return true;
      };
    },
    tick(b, t) { return b.auto(t); },
  };

  FX.gif = { // a loop of frames you can scrub
    init(b, pad) {
      const N = 12, w = 480, h = 200, frames = [];
      const scrib = Array.from({ length: 9 }, (_, i) => [Math.sin(i * 7.1) * 0.5, Math.cos(i * 3.7) * 0.5, 0.35 + (i % 3) * 0.2, i * 0.9]);
      for (let i = 0; i < N; i++) {
        const c = mk('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), t = i / N;
        const x = 60 + t * 360, bounce = Math.abs(Math.sin(t * Math.PI * 3)), y = 150 - bounce * 70, r = 26, ang = t * Math.PI * 6;
        g.fillStyle = '#060606'; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgb(255 255 255/.25)'; g.beginPath(); g.moveTo(0, 177); g.lineTo(w, 177); g.stroke();
        g.fillStyle = `rgb(255 255 255/${0.05 + (1 - bounce) * 0.1})`; g.beginPath(); g.ellipse(x, 178, r * (1.2 - bounce * 0.4), 4, 0, 0, 7); g.fill();
        g.save(); g.translate(x, y); g.rotate(ang); g.scale(1 + (1 - bounce) * 0.08, 1 - (1 - bounce) * 0.08); g.strokeStyle = '#e9dcc0'; g.lineWidth = 1.4;
        g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke();
        scrib.forEach(([a, bb, s, o]) => { g.beginPath(); g.arc(a * r, bb * r, r * s, o, o + 2.4); g.stroke(); });
        g.restore(); frames.push(c);
      }
      const cv = mk('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
      const strip = mk('div', 'strip', Array.from({ length: N }, () => '<i></i>').join('')), lab = mk('span', 'pl');
      pad.append(cv, strip, lab); const ticks = [...strip.children];
      let cur = -1, last = 0, touched = 0;
      b.frame = (i) => { if (i === cur) return; cur = i; g.drawImage(frames[i], 0, 0); ticks.forEach((x, k) => x.classList.toggle('on', k === i)); lab.textContent = `frame ${i + 1} / ${N} · 10 fps`; };
      pad.addEventListener('pointermove', (e) => { if (!hovering(e)) return; touched = performance.now(); b.frame(Math.min(N - 1, Math.floor(local(e, pad)[0] * N))); });
      b.frame(0);
      b.auto = (t) => { if (calm || t - touched < 1500) return false; if (t - last > 100) { last = t; b.frame((cur + 1) % N); } return true; };
    },
    tick(b, t) { return b.auto(t); },
  };

  FX.video = { // two clips, a title, a playhead you can drag
    init(b, pad) {
      const w = 480, h = 150, D = 6;
      pad.innerHTML = '<canvas width="480" height="150"></canvas><div class="vtl"><span class="c a">Peaks</span><span class="c b">Studio</span><span class="c t">Title</span><i class="vph"></i></div><span class="pl tc">00:00.0</span>';
      const cv = pad.querySelector('canvas'), g = cv.getContext('2d'), ph = pad.querySelector('.vph'), tc = pad.querySelector('.tc');
      let t = 0, touched = 0, last = 0, imgs = null;
      Promise.all([photoP, loadImg('assets/editor.jpg')]).then((x) => { imgs = x; draw(); });
      const draw = () => {
        if (!imgs) return; const fade = clamp((t - 2.6) / 0.8, 0, 1);
        g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        if (fade < 1) coverDraw(g, imgs[0], w, h, 1.05 + t * 0.03, -t * 6, 0);
        if (fade > 0) { g.globalAlpha = fade; coverDraw(g, imgs[1], w, h, 1.12 - t * 0.015); g.globalAlpha = 1; }
        const ta = clamp(Math.min((t - 0.4) / 0.4, (2.6 - t) / 0.4), 0, 1);
        if (ta > 0) { g.save(); g.globalAlpha = ta; g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '40px Rye, Georgia, serif'; g.shadowColor = 'rgb(0 0 0/.6)'; g.shadowBlur = 16; g.fillText('West Edit', w / 2, h * 0.6); g.restore(); }
        ph.style.left = `${t / D * 100}%`; tc.textContent = `00:0${Math.floor(t)}.${Math.floor(t * 10) % 10}`;
      };
      pad.addEventListener('pointermove', (e) => { if (!hovering(e)) return; touched = performance.now(); t = local(e, pad)[0] * D; draw(); });
      b.auto = (now) => { if (calm || now - touched < 1500) return false; t = (t + Math.min(0.05, (now - (last || now)) / 1000)) % D; last = now; draw(); return true; };
      document.fonts.ready.then(draw);
    },
    tick(b, t) { return b.auto(t); },
  };

  /* ---------- bodies ---------- */
  [...table.querySelectorAll('.card')].forEach((el) => {
    const f = FX[el.dataset.fx] || {}, pad = el.querySelector('.pad');
    const tilt = parseFloat(el.style.getPropertyValue('--tilt')) || 0;
    const b = { el, f, pad, tilt, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, r: tilt, vr: 0, sc: 1, vs: 0, rx: 0, ry: 0, vrx: 0, vry: 0, mx: 0, my: 0, held: false, free: false, freeT: 0, hover: false, hu: 0.5, hv: 0.5, ox: 0, oy: 0, warp: 0, speed: 0, toy: false, hist: [], home: { x: 0, y: 0, w: 0, h: 0 }, idle: true };
    bodies.push(b);
    if (pad) f.init?.(b, pad);
    let start = { x: 0, y: 0 };
    el.addEventListener('pointerdown', (e) => {
      if (calm || e.button !== 0 || e.target.closest('.pad')) return;
      el.setPointerCapture(e.pointerId);
      const tr = table.getBoundingClientRect();
      b.ox = clamp(e.clientX - tr.left - b.home.x - b.x, 0, b.home.w); b.oy = clamp(e.clientY - tr.top - b.home.y - b.y, 0, b.home.h);
      start = { x: e.clientX - b.x, y: e.clientY - b.y }; b.tx = b.x; b.ty = b.y;
      b.hist = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
      b.held = true; b.free = false; b.sc = 0.97; el.classList.add('held'); f.grab?.(b); kick();
    });
    el.addEventListener('pointermove', (e) => {
      if (b.held) {
        b.tx = e.clientX - start.x; b.ty = e.clientY - start.y;
        const now = performance.now(), p = b.hist[b.hist.length - 1];
        b.speed = Math.max(b.speed, Math.hypot(e.clientX - p.x, e.clientY - p.y) / Math.max(8, now - p.t) * 16);
        b.hist.push({ x: e.clientX, y: e.clientY, t: now }); while (b.hist.length > 2 && now - b.hist[0].t > 90) b.hist.shift();
      } else if (e.pointerType === 'mouse' && !calm) {
        const tr = table.getBoundingClientRect();
        b.hu = clamp((e.clientX - tr.left - b.home.x - b.x) / b.home.w, 0, 1); b.hv = clamp((e.clientY - tr.top - b.home.y - b.y) / b.home.h, 0, 1);
        b.hover = true; b.overPad = !!e.target.closest('.pad'); kick();
      }
    });
    el.addEventListener('pointerleave', () => { b.hover = false; kick(); });
    const drop = () => {
      if (!b.held) return; b.held = false; el.classList.remove('held');
      const now = performance.now(), a = b.hist[0], z = b.hist[b.hist.length - 1], dt = Math.max(16, z.t - a.t);
      const fresh = now - z.t < 80;
      b.vx = fresh ? clamp((z.x - a.x) / dt * 16.7, -70, 70) : 0; b.vy = fresh ? clamp((z.y - a.y) / dt * 16.7, -70, 70) : 0;
      const sp = Math.hypot(b.vx, b.vy); b.free = sp > 1.5; b.freeT = now;
      f.thrown?.(b, sp); kick();
    };
    el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop); el.addEventListener('lostpointercapture', drop);
  });

  const measure = () => { W = table.clientWidth; H = table.clientHeight; bodies.forEach((b) => { b.home = { x: b.el.offsetLeft, y: b.el.offsetTop, w: b.el.offsetWidth, h: b.el.offsetHeight }; }); };
  new ResizeObserver(() => { measure(); kick(); }).observe(table); measure();

  const M = 18, REST = 0.62, INSET = 6;
  const wake = (b, t) => { if (!b.held) { b.free = true; b.freeT = t; } };
  function collide(t) {
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], c = bodies[j];
      if (!(a.held || a.free || c.held || c.free)) continue;
      const ma = a.held ? 0 : 1, mc = c.held ? 0 : 1; if (!ma && !mc) continue;
      const ax = a.home.x + a.x + INSET, ay = a.home.y + a.y + INSET, aw = a.home.w - INSET * 2, ah = a.home.h - INSET * 2;
      const cx = c.home.x + c.x + INSET, cy = c.home.y + c.y + INSET, cw = c.home.w - INSET * 2, chh = c.home.h - INSET * 2;
      const ox = Math.min(ax + aw, cx + cw) - Math.max(ax, cx), oy = Math.min(ay + ah, cy + chh) - Math.max(ay, cy);
      if (ox <= 0 || oy <= 0) continue;
      const tot = ma + mc;
      if (ox < oy) {
        const s = ax + aw / 2 < cx + cw / 2 ? -1 : 1; a.x += s * ox * ma / tot; c.x -= s * ox * mc / tot;
        const rv = a.vx - c.vx; if (rv * s < 0) { const k = (1 + REST) * rv / tot; a.vx -= k * ma; c.vx += k * mc; a.vr += rv * 0.25 * ma; c.vr -= rv * 0.25 * mc; }
      } else {
        const s = ay + ah / 2 < cy + chh / 2 ? -1 : 1; a.y += s * oy * ma / tot; c.y -= s * oy * mc / tot;
        const rv = a.vy - c.vy; if (rv * s < 0) { const k = (1 + REST) * rv / tot; a.vy -= k * ma; c.vy += k * mc; a.vr -= rv * 0.2 * ma; c.vr += rv * 0.2 * mc; }
      }
      if (ma) wake(a, t); if (mc) wake(c, t);
      if (Math.max(Math.abs(a.vx - c.vx), Math.abs(a.vy - c.vy)) > 6) { a.f.thrown?.(a, 8); c.f.thrown?.(c, 8); }
    }
  }

  function loop(t) {
    raf = 0; if (!shown) return;
    let busy = false;
    for (const b of bodies) {
      if (b.held) {
        b.vx = (b.vx + (b.tx - b.x) * 0.24) * 0.7; b.vy = (b.vy + (b.ty - b.y) * 0.24) * 0.7;
      } else if (b.free) {
        b.vx *= 0.972; b.vy *= 0.972;
        const L = b.home.x + b.x, T = b.home.y + b.y;
        if (L < -M && b.vx < 0) { b.x = -M - b.home.x; b.vx *= -REST; b.vr += b.vy * 0.2; }
        if (L + b.home.w > W + M && b.vx > 0) { b.x = W + M - b.home.w - b.home.x; b.vx *= -REST; b.vr -= b.vy * 0.2; }
        if (T < -M && b.vy < 0) { b.y = -M - b.home.y; b.vy *= -REST; b.vr -= b.vx * 0.2; }
        if (T + b.home.h > H + M && b.vy > 0) { b.y = H + M - b.home.h - b.home.y; b.vy *= -REST; b.vr += b.vx * 0.2; }
        if (Math.hypot(b.vx, b.vy) < 0.8 && t - b.freeT > 500) b.free = false;
      } else {
        b.vx = (b.vx + -b.x * 0.09) * 0.8; b.vy = (b.vy + -b.y * 0.09) * 0.8;
      }
      b.x += b.vx; b.y += b.vy;
    }
    collide(t);
    for (const b of bodies) {
      const { el, f } = b;
      const swing = (b.held ? b.tilt * 0.3 : b.tilt) + clamp(-b.vx * (b.held ? 1.4 : 0.5), -26, 26);
      b.vr = clamp((b.vr + (swing - b.r) * 0.16) * 0.8, -6, 6); b.r = clamp(b.r + b.vr, -30, 30);
      b.vs = (b.vs + ((b.held ? 1.05 : 1) - b.sc) * 0.25) * 0.68; b.sc += b.vs;
      // lean: toward the cursor on hover, into the motion in flight
      const k = b.overPad ? 0.35 : 1;
      let trx = 0, try_ = 0, tmx = 0, tmy = 0;
      if (b.hover && !b.held) { trx = (0.5 - b.hv) * 16 * k; try_ = (b.hu - 0.5) * 18 * k; tmx = (b.hu - 0.5) * 10 * k; tmy = (b.hv - 0.5) * 8 * k; }
      if (b.free || b.held) { trx += clamp(-b.vy * 0.7, -22, 22); try_ += clamp(b.vx * 0.7, -22, 22); }
      b.vrx = (b.vrx + (trx - b.rx) * 0.14) * 0.75; b.rx += b.vrx;
      b.vry = (b.vry + (try_ - b.ry) * 0.14) * 0.75; b.ry += b.vry;
      b.mx += (tmx - b.mx) * 0.15; b.my += (tmy - b.my) * 0.15;
      b.speed *= 0.9;
      if (b.held) f.held?.(b, b.speed);
      const fxBusy = !!f.tick?.(b, t);
      const moving = b.held || b.free || b.hover || Math.abs(b.x) + Math.abs(b.y) + Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.r - b.tilt) + Math.abs(b.vr) + Math.abs(b.rx) + Math.abs(b.ry) + Math.abs(b.mx) + Math.abs(b.my) > 0.06;
      el.classList.toggle('flying', b.free);
      if (moving) {
        const sp = Math.min(0.06, Math.hypot(b.vx, b.vy) * 0.003);
        el.style.transformOrigin = b.held ? `${b.ox}px ${b.oy}px` : '';
        el.style.transform = `translate3d(${(b.x + b.mx).toFixed(2)}px,${(b.y + b.my).toFixed(2)}px,0) perspective(900px) rotateX(${b.rx.toFixed(2)}deg) rotateY(${b.ry.toFixed(2)}deg) rotate(${b.r.toFixed(2)}deg) scale(${(b.sc * (1 + sp)).toFixed(4)},${(b.sc / (1 + sp)).toFixed(4)})`;
        el.style.setProperty('--gx', `${(b.hover ? b.hu : 0.5 - b.ry / 40) * 100}%`); el.style.setProperty('--gy', `${(b.hover ? b.hv : 0.5 + b.rx / 40) * 100}%`);
        el.style.setProperty('--go', clamp((b.hover ? 0.8 : 0) + (Math.abs(b.rx) + Math.abs(b.ry)) / 20, 0, 1).toFixed(2));
        b.idle = false;
      } else if (!b.idle) { el.style.transform = ''; el.style.transformOrigin = ''; el.style.setProperty('--go', 0); b.x = b.y = b.vx = b.vy = b.rx = b.ry = b.mx = b.my = 0; b.r = b.tilt; b.idle = true; }
      if (moving || fxBusy) busy = true;
    }
    if (busy) raf = requestAnimationFrame(loop);
  }
  whenVisible(table, (v) => { shown = v; if (v) { measure(); kick(); } });
})();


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
  let tool = 'brush', look = 'none', color = '#f4e9d8', size = 70, comparing = false, splitX = 0.5, raf = 0, refilter = true;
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


/* Before and after: the "after" is graded by the Rust engine. The divider has momentum:
   flick it and it glides, then bumps off the edges. */
(async () => {
  const box = document.getElementById('ba'); if (!box) return;
  const after = box.querySelector('.ba-a'), before = box.querySelector('.ba-b'), knob = box.querySelector('.ba-knob');
  const img = await photoP, w = 1074, h = 672;
  [after, before].forEach((c) => { c.width = w; c.height = h; coverDraw(c.getContext('2d'), img, w, h); });
  const eng = await engine, ag = after.getContext('2d', { willReadFrequently: true });
  if (eng) {
    const d = ag.getImageData(0, 0, w, h);
    eng.adjust(d.data, w, h, { exposure: 0.12, contrast: 16, saturation: 18, vibrance: 26, temperature: 48, tint: 6, vignette: -38 });
    eng.fx(d.data, w, h, 8, 14, 0.5, 0); // glow
    ag.putImageData(d, 0, 0);
    document.querySelector('.ba-note').textContent = 'After: warm grade and glow, run by the Rust engine';
  } else { ag.filter = 'sepia(.35) saturate(1.5) brightness(1.08)'; ag.drawImage(before, 0, 0); ag.filter = 'none'; }
  let p = 0.5, v = 0, raf = 0, held = false, last = null;
  const set = (x) => { p = x; box.style.setProperty('--p', `${p * 100}%`); knob.setAttribute('aria-valuenow', Math.round(p * 100)); };
  const glide = () => {
    raf = 0; if (held) return;
    p += v; v *= 0.93;
    if (p < 0) { p = 0; v = -v * 0.5; } if (p > 1) { p = 1; v = -v * 0.5; }
    set(p); if (Math.abs(v) > 0.0004) raf = requestAnimationFrame(glide);
  };
  const at = (e) => clamp((e.clientX - box.getBoundingClientRect().left) / box.clientWidth, 0, 1);
  box.addEventListener('pointerdown', (e) => { if (e.button) return; box.setPointerCapture(e.pointerId); held = true; v = 0; last = { x: at(e), t: performance.now() }; set(last.x); });
  box.addEventListener('pointermove', (e) => { if (!held) return; const x = at(e), t = performance.now(); v = (x - last.x) / Math.max(8, t - last.t) * 16; last = { x, t }; set(x); });
  const up = () => { if (!held) return; held = false; if (calm) v = 0; if (performance.now() - last.t > 80) v = 0; if (!raf) raf = requestAnimationFrame(glide); };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  knob.addEventListener('keydown', (e) => { const k = { ArrowLeft: -0.05, ArrowRight: 0.05, Home: -1, End: 1 }[e.key]; if (k) { e.preventDefault(); set(clamp(p + k, 0, 1)); } });
  set(0.5);
})();

/* Knock it over: a rook slides across in a straight line and bowls the tiles over; then you can throw them. */
(() => {
  const grid = document.querySelector('#everything .grid'), btn = document.getElementById('knock'); if (!grid || !btn) return;
  if (calm) { btn.hidden = true; return; }
  const tiles = [...grid.children];
  let on = false, raf = 0, B = [], GW = 0, GH = 0, shown = true, rook = null;
  const ROOK = '<svg viewBox="0 0 40 56" aria-hidden="true"><path fill="#ececec" d="M5 3h6v5h5V3h8v5h5V3h6v11l-5 4v21l5 5v5H5v-5l5-5V18l-5-4z"/><path fill="#0a0a0a" opacity=".18" d="M10 18h20v3H10zM10 36h20v3H10z"/><rect fill="#ececec" x="2" y="49" width="36" height="7" rx="2"/></svg>';
  const G = 0.7, REST = 0.42, FR = 0.985;
  const loop = () => {
    raf = 0; if (!shown) return;
    let busy = false;
    if (rook) {
      rook.vx = Math.min(rook.vx + 1.6, 30); rook.x += rook.vx; busy = true;
      rook.el.style.transform = `translateX(${rook.x.toFixed(1)}px)`;
      const front = rook.x + rook.w;
      for (const b of B) if (!b.free && front > b.hx + b.w * 0.15) { b.free = true; b.vx = rook.vx * (0.7 + Math.random() * 0.5); b.vy = -5 - Math.random() * 7; b.vr = 6 + Math.random() * 8; }
      if (rook.x > GW + 40) { rook.el.remove(); rook = null; }
    }
    for (const b of B) {
      if (b.held) { b.vx = (b.tx - b.x) * 0.5; b.vy = (b.ty - b.y) * 0.5; }
      else if (on && !b.free) { b.vx = b.vy = 0; }
      else if (on) { b.vy += G; b.vx *= FR; b.vy *= FR; }
      else { b.vx = (b.vx - b.x * 0.1) * 0.78; b.vy = (b.vy - b.y * 0.1) * 0.78; }
      b.x += b.vx; b.y += b.vy;
      if (on && !b.held && b.free) {
        const L = b.hx + b.x, T = b.hy + b.y;
        if (L < 0) { b.x = -b.hx; b.vx = Math.abs(b.vx) * REST; }
        if (L + b.w > GW) { b.x = GW - b.w - b.hx; b.vx = -Math.abs(b.vx) * REST; }
        if (T + b.h > GH) { b.y = GH - b.h - b.hy; b.vy = -Math.abs(b.vy) * REST; b.vx *= 0.8; b.vr *= 0.6; }
        if (T < -30) { b.y = -30 - b.hy; b.vy = Math.abs(b.vy) * REST; }
      }
    }
    if (on) for (let it = 0; it < 2; it++) for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], c = B[j], ax = a.hx + a.x, ay = a.hy + a.y, cx = c.hx + c.x, cy = c.hy + c.y;
      const ox = Math.min(ax + a.w, cx + c.w) - Math.max(ax, cx), oy = Math.min(ay + a.h, cy + c.h) - Math.max(ay, cy);
      if (ox <= 0 || oy <= 0) continue;
      const ma = a.held || !a.free ? 0 : 1, mc = c.held || !c.free ? 0 : 1, tot = ma + mc; if (!tot) continue;
      if (ox < oy) { const s = ax < cx ? -1 : 1; a.x += s * ox * ma / tot; c.x -= s * ox * mc / tot; const rv = a.vx - c.vx; if (rv * s < 0) { const k = (1 + REST) * rv / tot; a.vx -= k * ma; c.vx += k * mc; } }
      else { const s = ay < cy ? -1 : 1; a.y += s * oy * ma / tot; c.y -= s * oy * mc / tot; const rv = a.vy - c.vy; if (rv * s < 0) { const k = (1 + REST) * rv / tot; a.vy -= k * ma; c.vy += k * mc; a.vx *= 0.9; c.vx *= 0.9; } }
    }
    for (const b of B) {
      const tr = on && b.free ? clamp(b.vx * 1.6, -14, 14) : 0; b.vr = (b.vr + (tr - b.r) * 0.12) * 0.82; b.r += b.vr;
      const m = Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.vr) + (on ? 0 : Math.abs(b.x) + Math.abs(b.y) + Math.abs(b.r));
      if (m > 0.05 || b.held) busy = true;
      b.el.style.transform = on || m > 0.05 ? `translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px) rotate(${b.r.toFixed(2)}deg)` : '';
    }
    if (busy) raf = requestAnimationFrame(loop);
    else if (!on) { grid.classList.remove('knocked'); grid.style.height = ''; }
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  btn.addEventListener('click', () => {
    on = !on; btn.setAttribute('aria-pressed', on); btn.textContent = on ? 'Tidy up' : 'Knock it over';
    if (on) {
      GW = grid.clientWidth; GH = grid.clientHeight + 120; grid.style.height = `${GH}px`; grid.classList.add('knocked');
      B = tiles.map((el) => ({ el, hx: el.offsetLeft, hy: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, x: 0, y: 0, vx: 0, vy: 0, r: 0, vr: 0, held: false, free: false, tx: 0, ty: 0 }));
      const h = Math.min(260, grid.clientHeight * 0.9), w = h * 40 / 56, el = mk('div', 'rook', ROOK);
      Object.assign(el.style, { width: `${w}px`, height: `${h}px`, bottom: '120px' }); grid.append(el);
      rook = { el, x: -w - 30, w, vx: 4 };
    } else if (rook) { rook.el.remove(); rook = null;
    }
    kick();
  });
  tiles.forEach((el, i) => {
    let sx = 0, sy = 0;
    el.addEventListener('pointerdown', (e) => { if (!on || e.button || !B[i]?.free) return; const b = B[i]; el.setPointerCapture(e.pointerId); b.held = true; sx = e.clientX - b.x; sy = e.clientY - b.y; b.tx = b.x; b.ty = b.y; el.classList.add('held'); kick(); });
    el.addEventListener('pointermove', (e) => { const b = B[i]; if (b?.held) { b.tx = e.clientX - sx; b.ty = e.clientY - sy; } });
    const up = () => { const b = B[i]; if (b?.held) { b.held = false; el.classList.remove('held'); kick(); } };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  whenVisible(grid, (v) => { shown = v; if (v) kick(); });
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
  const cur = mk('div', 'cur', `<i class="cur-ring"><svg viewBox="0 0 24 24"></svg></i><i class="cur-dot"></i>`);
  cur.setAttribute('aria-hidden', 'true'); document.body.append(cur);
  const ring = cur.firstChild, dot = cur.lastChild, svg = ring.firstChild;
  let x = -100, y = -100, rx = -100, ry = -100, raf = 0, icon = '';
  document.documentElement.classList.add('cc');
  const frame = () => {
    raf = 0; rx += (x - rx) * 0.45; ry += (y - ry) * 0.45;
    ring.style.transform = `translate(${rx.toFixed(1)}px,${ry.toFixed(1)}px)`; dot.style.transform = `translate(${x}px,${y}px)`;
    if (Math.abs(x - rx) + Math.abs(y - ry) > 0.2) raf = requestAnimationFrame(frame);
  };
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; x = e.clientX; y = e.clientY; cur.classList.remove('gone'); if (!raf) raf = requestAnimationFrame(frame); }, { passive: true });
  document.addEventListener('pointerleave', () => cur.classList.add('gone'));
  addEventListener('pointerdown', () => cur.classList.add('down')); addEventListener('pointerup', () => cur.classList.remove('down'));
  document.addEventListener('pointerover', (e) => {
    const t = e.target;
    const hide = t.closest('#ed, .ed-stage .split');
    const link = !hide && t.closest('a, button, summary, [role=slider], [role=tab], input, label');
    const pad = t.closest('.card .pad'), card = t.closest('.card'), sec = t.closest('[data-cur]');
    const name = hide || link ? '' : pad ? pad.closest('.card').dataset.fx : card ? 'grab' : t.closest('#everything .grid.knocked') ? 'grab' : sec?.dataset.cur || '';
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
