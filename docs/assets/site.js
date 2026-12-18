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

/* Feature cards each preview the motion of the tool they describe. */
(() => {
  const cards = [...document.querySelectorAll('#tools .card')];
  const demos = [
    ['Pixel Flow', '<div class="demo demo-flow" aria-hidden="true"><span class="dot"></span></div>'],
    ['Guide Shift', '<div class="demo demo-face" aria-hidden="true"><svg viewBox="0 0 78 48"><path d="M39 5C24 5 17 15 18 27c1 12 9 17 21 17s20-6 21-18C61 14 53 5 39 5Z"/><circle class="g1" cx="30" cy="21" r="1.7"/><circle class="g2" cx="47" cy="21" r="1.7"/><circle class="g3" cx="39" cy="29" r="1.7"/><circle cx="33" cy="36" r="1.4"/><circle cx="45" cy="36" r="1.4"/></svg></div>'],
    ['Heal + Sample', '<div class="demo demo-heal" aria-hidden="true"><span class="spot"></span><span class="brush"></span><span class="patch"></span></div>'],
    ['Layer Lift', '<div class="demo demo-layers" aria-hidden="true"><span></span><span></span><span></span></div>'],
    ['Marching Ants', '<svg class="demo demo-select" viewBox="0 0 78 48" aria-hidden="true"><rect x="12" y="7" width="52" height="34" rx="3"/></svg>'],
    ['Prompt to Layer', '<div class="demo demo-ai" aria-hidden="true"><span class="prompt"></span><span class="cursor"></span><span class="art"></span><span class="spark">✳</span></div>'],
  ];
  cards.forEach((card, i) => {
    const [name, markup] = demos[i] || [];
    if (!name) return;
    card.dataset.motion = name.toLowerCase().replaceAll(' ', '-').replaceAll('+', 'and');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-label', `${card.querySelector('h3')?.textContent}. Motion preview: ${name}.`);
    card.insertAdjacentHTML('beforeend', `${markup}<span class="motion-name">${name}</span>`);
    const activate = () => { if (!calm) card.classList.add('is-active'); };
    const deactivate = () => card.classList.remove('is-active');
    card.addEventListener('pointerenter', activate);
    card.addEventListener('pointerleave', deactivate);
    card.addEventListener('focus', activate);
    card.addEventListener('blur', deactivate);
    card.addEventListener('click', () => {
      if (calm || matchMedia('(hover: none)').matches) return;
      card.classList.remove('is-active');
      requestAnimationFrame(activate);
    });
  });
})();

/* Before / after with live adjustments */
(() => {
  const box = document.querySelector('.compare'); if (!box) return;
  const after = box.querySelector('.after'), tint = box.querySelector('.tint');
  const setSplit = (x) => { const r = box.getBoundingClientRect(); box.style.setProperty('--split', `${clamp((x - r.left) / r.width, 0, 1) * 100}%`); };
  box.addEventListener('pointerdown', (e) => { box.setPointerCapture(e.pointerId); setSplit(e.clientX); });
  box.addEventListener('pointermove', (e) => { if (e.buttons) setSplit(e.clientX); });
  const v = {};
  const apply = () => {
    after.style.filter = `brightness(${1 + v.exposure / 100}) contrast(${1 + v.contrast / 100}) saturate(${1 + v.saturation / 100})`;
    tint.style.background = v.temperature >= 0 ? '#ff8a3d' : '#3d8bff';
    tint.style.opacity = Math.abs(v.temperature) / 100 * 0.45;
  };
  document.querySelectorAll('.sliders input').forEach((inp) => {
    const out = inp.parentElement.querySelector('output');
    const upd = () => { v[inp.name] = +inp.value; out.textContent = (inp.value > 0 ? '+' : '') + inp.value; apply(); };
    inp.addEventListener('input', upd); upd();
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
