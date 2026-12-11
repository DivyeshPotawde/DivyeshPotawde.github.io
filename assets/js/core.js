// core.js — math helpers, environment, the single rAF loop, scroll/mouse state,
// measurement scheduling and accessible text splitting.

/* ---------------- Math ---------------- */
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / ((b - a) || 1e-6));
/** Frame-rate independent exponential smoothing. */
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const ease = {
  linear: (t) => t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  outQuart: (t) => 1 - Math.pow(1 - t, 4),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
};
/** Deterministic 0..1 hash so scroll-scrubbed effects look identical every time. */
export const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return x - Math.floor(x); };
/** Seeded PRNG (mulberry32). */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const gauss = (r) => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

/* ---------------- Environment ---------------- */
const root = document.documentElement;
const mq = (q) => window.matchMedia(q);
export const env = {
  reduced: root.classList.contains('reduced'),
  fine: mq('(hover: hover) and (pointer: fine)').matches,
  vw: window.innerWidth,
  vh: window.innerHeight,
  dpr: Math.min(window.devicePixelRatio || 1, 2),
  get mobile() { return this.vw < 700; },
};
export const cssVar = (name, el = root) => getComputedStyle(el).getPropertyValue(name).trim();
export const docMax = () => Math.max(1, root.scrollHeight - env.vh);

/* ---------------- Shared state ---------------- */
// y = native scroll, sy = smoothed (progress/scrubbing), ry = lightly smoothed (spatial motion)
export const scroll = { y: 0, sy: 0, ry: 0, py: 0, psy: 0, pry: 0, vel: 0, dir: 1 };
export const mouse = { x: -1e4, y: -1e4, sx: -1e4, sy: -1e4, inside: false, moved: 0, el: null };
export const clock = { t: 0, dt: 1 / 60 };

/* ---------------- Frame loop ---------------- */
const frameSubs = [];
export function onFrame(fn, order = 0) {
  const s = { fn, order };
  frameSubs.push(s);
  frameSubs.sort((a, b) => a.order - b.order);
  return () => { const i = frameSubs.indexOf(s); if (i >= 0) frameSubs.splice(i, 1); };
}

let last = 0;
let running = false;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000 || 1 / 60));
  last = now;
  clock.dt = dt;
  clock.t += dt;

  scroll.py = scroll.y; scroll.psy = scroll.sy; scroll.pry = scroll.ry;
  const y = window.scrollY;
  scroll.y = y;
  scroll.sy = Math.abs(y - scroll.sy) < 0.1 ? y : damp(scroll.sy, y, 8.5, dt);
  scroll.ry = Math.abs(y - scroll.ry) < 0.1 ? y : damp(scroll.ry, y, 15, dt);
  scroll.vel = damp(scroll.vel, (y - scroll.py) / dt, 7, dt);
  if (y !== scroll.py) scroll.dir = y > scroll.py ? 1 : -1;

  mouse.sx = mouse.sx < -9e3 ? mouse.x : damp(mouse.sx, mouse.x, 14, dt);
  mouse.sy = mouse.sy < -9e3 ? mouse.y : damp(mouse.sy, mouse.y, 14, dt);

  for (let i = 0; i < frameSubs.length; i++) {
    try { frameSubs[i].fn(dt, clock.t); } catch (err) { console.error(err); }
  }
  requestAnimationFrame(frame);
}
export function startLoop() {
  if (running) return;
  running = true;
  const y = window.scrollY;
  Object.assign(scroll, { y, sy: y, ry: y, py: y, psy: y, pry: y });
  requestAnimationFrame((t) => { last = t; frame(t); });
}

/* ---------------- Measurement ---------------- */
const measureSubs = [];
export function onMeasure(fn, order = 0) {
  measureSubs.push({ fn, order });
  measureSubs.sort((a, b) => a.order - b.order);
}
let mTimer = 0;
export function measureNow() {
  env.vw = window.innerWidth;
  env.vh = window.innerHeight;
  env.dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const s of measureSubs) {
    try { s.fn(); } catch (err) { console.error(err); }
  }
}
export function requestMeasure(delay = 120) {
  clearTimeout(mTimer);
  mTimer = setTimeout(() => requestAnimationFrame(measureNow), delay);
}

let lastW = window.innerWidth, lastH = window.innerHeight;
window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  // Mobile URL-bar show/hide only changes height a little: keep layout stable.
  if (!env.fine && w === lastW && Math.abs(h - lastH) < 160) return;
  lastW = w; lastH = h;
  requestMeasure(160);
}, { passive: true });

if ('ResizeObserver' in window) {
  let lastHeight = 0;
  new ResizeObserver(() => {
    const h = document.body.scrollHeight;
    if (Math.abs(h - lastHeight) > 2) { lastHeight = h; requestMeasure(220); }
  }).observe(document.body);
}
if (document.fonts && document.fonts.addEventListener) {
  document.fonts.addEventListener('loadingdone', () => requestMeasure(60));
}

/* ---------------- Pointer ---------------- */
window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true; mouse.moved = clock.t; mouse.el = e.target;
}, { passive: true });
root.addEventListener('mouseleave', () => { mouse.inside = false; });
window.addEventListener('blur', () => { mouse.inside = false; });

/* ---------------- Text splitting ---------------- */
/**
 * Splits an element's text into per-character (or per-word) spans while keeping
 * a screen-reader copy of the original text. Nested markup (marks, syntax spans) is preserved.
 */
export function split(el, mode = 'chars') {
  if (el._split) return el._split;
  const text = el.textContent.replace(/\s+/g, ' ').trim();
  const vis = document.createElement('span');
  vis.className = 'sx';
  vis.setAttribute('aria-hidden', 'true');
  while (el.firstChild) vis.appendChild(el.firstChild);
  const sr = document.createElement('span');
  sr.className = 'sr-only';
  sr.textContent = text;
  el.append(sr, vis);

  const units = [];
  const walker = document.createTreeWalker(vis, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const str = node.nodeValue;
    if (!str) continue;
    const frag = document.createDocumentFragment();
    if (mode === 'chars') {
      for (const ch of str) {
        if (ch === '\n') { frag.appendChild(document.createTextNode('\n')); continue; }
        const s = document.createElement('span');
        s.className = 'ch';
        s.textContent = ch;
        s.style.setProperty('--i', units.length);
        units.push(s);
        frag.appendChild(s);
      }
    } else {
      for (const part of str.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); continue; }
        const s = document.createElement('span');
        s.className = 'wd';
        s.textContent = part;
        s.style.setProperty('--i', units.length);
        units.push(s);
        frag.appendChild(s);
      }
    }
    node.parentNode.replaceChild(frag, node);
  }
  el._split = { units, vis, sr };
  return el._split;
}

/* ---------------- Small DOM helpers ---------------- */
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
export function h(tag, cls, html) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html != null) el.innerHTML = html;
  return el;
}
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Calls fn when el is (roughly) on screen; returns a getter. */
export function visibility(el, margin = '120px') {
  const state = { on: true };
  if ('IntersectionObserver' in window && el) {
    new IntersectionObserver((entries) => { for (const e of entries) state.on = e.isIntersecting; }, { rootMargin: margin }).observe(el);
  }
  return state;
}
