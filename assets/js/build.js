// build.js — the "live build" engine.
// Every element marked with data-b becomes a Task whose visual state is a pure
// function of progress p∈[0,1]. Progress comes from scroll (or from time for the
// hero intro), so building is fully reversible frame by frame. Four multiplayer
// cursors are scheduled across the tasks and glide between them.
import { clamp, lerp, damp, ease, hash, env, scroll, clock, onFrame, onMeasure, split, docMax } from './core.js';

// Two cursors keep the page calm. Work tagged for the retired design/data agents
// (data-c="ds" / "dt") is folded into these two.
export const CURSORS = [
  { id: 'dv', name: 'Divyesh', color: '#c8ff2e', park: [0.46, 0.86], entry: [-0.08, 0.95] },
  { id: 'cd', name: 'Agent·Code', color: '#2ee6d6', park: [0.86, 0.8], entry: [1.08, 1.04] },
];
const ALIAS = { ds: 'dv', dt: 'cd' };
const alias = (id) => ALIAS[id] || id;
const COLOR = Object.fromEntries(CURSORS.map((c) => [c.id, c.color]));
const DEFAULT_CURSOR = { type: 'dv', scramble: 'dv', code: 'cd', words: 'cd', draw: 'ds', drop: 'dv', count: 'dt', seq: 'dt', bar: 'dt', custom: 'cd' };
const VERB = { type: 'typing', scramble: 'decoding', code: 'writing', words: 'streaming', seq: 'placing', draw: 'drawing', drop: 'dropping', count: 'counting', bar: 'filling', custom: 'running' };
const GLYPHS = '01<>/{}[]#$%&*+=?λΣΔ∇';
const NAME = { dv: 'divyesh', ds: 'design', cd: 'code', dt: 'data' };

const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const pair = (v) => { if (!v) return null; const [a, b] = v.split(',').map(Number); return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null; };

/* ---------------- Spaces: local coordinates -> viewport ---------------- */
export const VIEW = { kind: 'view', vp: (x, y) => [x, y] };

export class DocSpace {
  constructor() { this.kind = 'doc'; }
  local(r) { return { x: r.left, y: r.top + window.scrollY, w: r.width, h: r.height }; }
  vp(x, y, s) { return [x, y - s.y]; }
  when(lx, ly, f) { return ly - f * env.vh; }
}

/** A position:sticky stage pinned inside a taller track. */
export class StickySpace {
  constructor(stage, track) {
    this.kind = 'sticky'; this.stage = stage; this.track = track;
    this.N = 0; this.B = 1; this.H = 1; this.S = 0; this.L = 0; this.enabled = true;
  }
  measure() {
    const tr = this.track.getBoundingClientRect();
    const sr = this.stage.getBoundingClientRect();
    this.N = tr.top + window.scrollY;
    this.B = tr.bottom + window.scrollY;
    this.H = sr.height;
    this.L = sr.left;
    this.S = parseFloat(getComputedStyle(this.stage).top) || 0;
    this._sr = sr;
  }
  /** Viewport top of the stage for a given native scroll position. */
  top(y) { return Math.min(Math.max(this.N - y, this.S), this.B - y - this.H); }
  span() { return Math.max(1, this.B - this.N - this.H); }
  progress(y) { return clamp((y - (this.N - this.S)) / this.span()); }
  at(p) { return this.N - this.S + p * this.span(); }
  local(r) { const s = this._sr; return { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height }; }
  vp(x, y, s) { return [x + this.L, y + this.top(s.y)]; }
  when(lx, ly, f) { return Math.min(this.N + ly - f * env.vh, this.at(0) + 1); }
}

/** Horizontal rail inside a sticky stage; scroll maps 1:1 to horizontal travel. */
export class TrackSpace extends StickySpace {
  constructor(stage, track, rail) {
    super(stage, track);
    this.kind = 'track'; this.rail = rail; this.dist = 0; this.curTx = 0; this.rx = 0; this.ryo = 0; this.enabled = false;
  }
  measure() {
    super.measure();
    const rr = this.rail.getBoundingClientRect();
    this.rx = rr.left - this._sr.left + this.curTx;
    this.ryo = rr.top - this._sr.top;
    this._rr = rr;
  }
  tx(s) { return clamp(s.y - (this.N - this.S), 0, this.dist); }
  local(r) { const q = this._rr; return { x: r.left - q.left, y: r.top - q.top, w: r.width, h: r.height }; }
  vp(x, y, s) { return [this.L + this.rx + x - this.tx(s), this.top(s.y) + this.ryo + y]; }
  when(lx, ly, f) {
    const vertical = this.N + this.ryo + ly - 0.9 * env.vh;
    const horizontal = this.N - this.S + (this.L + this.rx + lx - Math.min(f, 0.86) * env.vw);
    return Math.max(vertical, horizontal);
  }
}

/* ---------------- Tasks ---------------- */
/** Scroll pacing for document tasks: build lengths, delays and row staggers (all in viewport
 *  heights) are multiplied by this, so content finishes building soon after it enters the
 *  screen instead of while you're already reading it. */
const PACE = 0.4;

function defaultLen(kind, n) {
  switch (kind) {
    case 'type': return clamp(n * 0.0075, 0.14, 0.4);
    case 'scramble': return clamp(n * 0.012, 0.16, 0.36);
    case 'code': return clamp(n * 0.0021, 0.24, 0.66);
    case 'words': return clamp(n * 0.011, 0.14, 0.42);
    case 'seq': return clamp(n * 0.028, 0.1, 0.34);
    case 'draw': return 0.3;
    case 'drop': return 0.14;
    case 'count': return 0.3;
    default: return 0.25;
  }
}

function describe(el, kind) {
  const tag = el.tagName.toLowerCase();
  const id = el.id ? '#' + el.id : '';
  const cls = !id && el.classList.length ? '.' + [...el.classList].find((c) => !c.startsWith('b-') && !c.startsWith('is-') && c !== 'surface') : '';
  const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 26);
  return { verb: VERB[kind] || kind, sel: tag + (id || (cls && cls !== '.undefined' ? cls : '')), txt };
}

export class Task {
  constructor(el, kind, o = {}) {
    this.el = el;
    this.kind = kind;
    this.cid = alias(o.cursor || el.dataset.c || DEFAULT_CURSOR[kind] || 'dv');
    this.at = o.at ?? num(el.dataset.at, 0.92); // start once the element's top is 8% into the viewport
    this.len = o.len ?? num(el.dataset.len, NaN);
    this.delay = o.delay ?? num(el.dataset.delay, 0);
    this.intro = o.intro || pair(el.dataset.intro);
    this.pp = o.pp || pair(el.dataset.pp);
    this.custom = o.custom || null;
    this.fixedSpace = o.space || null;
    this.space = null; this.box = null;
    this.p = -1; this.start = 0; this.end = 1; this.domain = this.intro ? 'time' : 'scroll';
    this.n = 0; this.units = null; this.caretH = 18;
    this.info = o.label ? { verb: o.verb || 'running', sel: o.label, txt: '' } : describe(el, kind);
    this.prepare();
  }

  prepare() {
    const el = this.el, k = this.kind;
    if (k === 'custom') return;
    el.style.setProperty('--c', COLOR[this.cid] || COLOR.dv);
    if (k === 'type' || k === 'code' || k === 'scramble') {
      const s = split(el, 'chars');
      this.units = s.units; this.n = s.units.length;
      el.classList.add(k === 'scramble' ? 'b-scramble' : 'b-chars');
      if (k === 'scramble') { this.us = new Uint8Array(this.n); for (const u of this.units) u.dataset.s = '0'; }
    } else if (k === 'words') {
      const s = split(el, 'words');
      this.units = s.units; this.n = s.units.length;
      el.classList.add('b-words');
    } else if (k === 'seq') {
      this.units = [...el.children]; this.n = this.units.length;
      this.units.forEach((u, i) => u.style.setProperty('--i', i));
      el.classList.add('b-seq');
    } else if (k === 'draw') {
      this.needsPos = true; // positioned host for the overlays, resolved in Builder.fixPositions
      const ghost = document.createElement('span'); ghost.className = 'ghost'; ghost.setAttribute('aria-hidden', 'true');
      const sel = document.createElement('span'); sel.className = 'sel'; sel.setAttribute('aria-hidden', 'true');
      sel.innerHTML = '<i></i><i></i><i></i><i></i>';
      el.append(ghost, sel);
      el.classList.add('b-draw');
    } else if (k === 'drop') {
      el.classList.add('b-drop');
    } else if (k === 'count') {
      this.prepCount();
    }
    this.apply(0);
  }

  prepCount() {
    const el = this.el;
    const raw = el.textContent.trim();
    const m = raw.match(/^([^0-9]*)([0-9]+(?:\.[0-9]+)?)(.*)$/);
    if (!m) { this.kind = 'drop'; el.classList.add('b-drop'); return; }
    const [, pre, numStr, post] = m;
    const dec = (numStr.split('.')[1] || '').length;
    this.target = Math.round(parseFloat(numStr) * Math.pow(10, dec));
    const total = numStr.replace('.', '').length;
    let place = total - 1;
    let html = `<span class="sr-only">${raw}</span><span class="odo" aria-hidden="true">${pre}`;
    const strip = '<span class="od__s">' + '01234567890'.split('').map((d) => `<span>${d}</span>`).join('') + '</span>';
    for (const ch of numStr) {
      if (ch === '.') { html += '<span class="odo__dot">.</span>'; continue; }
      html += `<span class="od" data-p="${place}">${strip}</span>`;
      place--;
    }
    html += `${post}</span>`;
    el.innerHTML = html;
    this.digits = [...el.querySelectorAll('.od')].map((d) => ({ el: d, s: d.firstChild, p: +d.dataset.p, o: -1 }));
    el.classList.add('b-count');
  }

  measure(space) {
    this.space = space;
    if (this.kind === 'custom') { this.custom.measure && this.custom.measure(); return; }
    const r = this.el.getBoundingClientRect();
    this.box = space.local(r);
    if (this.units && this.n) {
      const n = this.n;
      if (this.kind === 'seq') {
        this.cx = new Float32Array(n); this.cy = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const q = space.local(this.units[i].getBoundingClientRect());
          this.cx[i] = q.x + q.w * 0.55; this.cy[i] = q.y + q.h * 0.7;
        }
      } else {
        this.gx0 = new Float32Array(n); this.gx1 = new Float32Array(n); this.gy = new Float32Array(n); this.gh = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const q = space.local(this.units[i].getBoundingClientRect());
          this.gx0[i] = q.x; this.gx1[i] = q.x + q.w; this.gy[i] = q.y; this.gh[i] = q.h || 16;
        }
      }
    }
  }

  timing(introDur) {
    if (this.intro) { this.domain = 'time'; this.start = this.intro[0] * introDur; this.end = this.intro[1] * introDur; return; }
    this.domain = 'scroll';
    const sp = this.space, vh = env.vh;
    if (this.kind === 'custom' && this.custom.timing) { const [a, b] = this.custom.timing(); this.start = a; this.end = Math.max(a + 1, b); return; }
    if (this.pp && sp.at) { this.start = sp.at(this.pp[0]); this.end = Math.max(this.start + 1, sp.at(this.pp[1])); return; }
    const lenPx = (Number.isFinite(this.len) ? this.len : defaultLen(this.kind, this.n)) * vh * PACE;
    let s = sp.when(this.box.x, this.box.y, this.at) + this.delay * vh * PACE;
    let e = s + lenPx;
    const max = docMax() - 2;
    if (e > max) { e = max; s = Math.min(s, e - Math.min(lenPx, 0.12 * vh)); }
    if (s < -vh) s = -vh;
    if (e <= s) e = s + 1;
    this.start = s; this.end = e;
  }

  apply(p) {
    if (p === this.p) return;
    this.p = p;
    const el = this.el;
    if (this.kind !== 'custom') {
      const on = p > 0 && p < 1, done = p >= 1, pre = p <= 0;
      if (on !== this._on) { el.classList.toggle('is-on', on); this._on = on; }
      if (done !== this._done) { el.classList.toggle('is-done', done); this._done = done; }
      if (pre !== this._pre) { el.classList.toggle('is-pre', pre); this._pre = pre; }
    }
    switch (this.kind) {
      case 'type': case 'code':
        el.style.setProperty('--n', (p * this.n).toFixed(2)); break;
      case 'words': case 'seq':
        el.style.setProperty('--n', (p * (this.n + 1.5)).toFixed(2)); break;
      case 'scramble': this.applyScramble(p); break;
      case 'draw': {
        const d = ease.inOut(clamp(p / 0.55)), f = ease.out(clamp((p - 0.45) / 0.55));
        el.style.setProperty('--d', d.toFixed(4));
        el.style.setProperty('--f', f.toFixed(4));
        break;
      }
      case 'drop': {
        // plain ease-out: no overshoot "bounce" while scrubbing
        const k = p < 0.42 ? 0 : ease.out(clamp((p - 0.42) / 0.58));
        el.style.setProperty('--k', k.toFixed(4));
        break;
      }
      case 'count': this.applyCount(p); break;
      case 'custom': this.custom.apply && this.custom.apply(p); break;
    }
  }

  applyScramble(p) {
    const W = 5, N = this.n, f = p * (N + W), tick = Math.floor(f * 2.4);
    for (let i = 0; i < N; i++) {
      const st = i < f - W ? 2 : i < f ? 1 : 0;
      const u = this.units[i];
      if (st !== this.us[i]) { this.us[i] = st; u.dataset.s = st; }
      if (st === 1 && u.textContent.trim()) {
        const g = GLYPHS[(hash(i * 7.31 + tick) * GLYPHS.length) | 0];
        if (u._g !== g) { u._g = g; u.dataset.g = g; }
      }
    }
  }

  applyCount(p) {
    if (!this.digits) return;
    const v = this.target * ease.outQuart(p);
    let lower = 0;
    for (let i = this.digits.length - 1; i >= 0; i--) {
      const d = this.digits[i];
      const pw = Math.pow(10, d.p);
      let off;
      if (d.p === 0) off = v % 10;
      else off = (Math.floor(v / pw) % 10) + Math.max(0, lower - 9);
      lower = off;
      if (Math.abs(off - d.o) > 0.001) { d.o = off; d.s.style.transform = `translateY(${(-off).toFixed(3)}em)`; }
      const lit = p >= 1 || d.p === 0 || v >= pw;
      d.el.style.opacity = lit ? 1 : 0.28;
    }
  }

  /** Cursor anchor in space-local coordinates for progress p. */
  point(p) {
    const b = this.box;
    if (this.kind === 'custom') return this.custom.point(p);
    if (!b) return [0, 0];
    switch (this.kind) {
      case 'type': case 'code': case 'scramble': case 'words': {
        const N = this.n;
        if (!N || !this.gx0) return [b.x + b.w * p, b.y + b.h];
        let n = this.kind === 'scramble' ? p * (N + 5) - 5 : this.kind === 'words' ? p * (N + 1.5) : p * N;
        n = clamp(n, 0, N);
        if (n >= N) { this.caretH = this.gh[N - 1]; return [this.gx1[N - 1], this.gy[N - 1] + this.gh[N - 1]]; }
        const k = Math.floor(n), fr = n - k;
        this.caretH = this.gh[k];
        return [lerp(this.gx0[k], this.gx1[k], fr), this.gy[k] + this.gh[k]];
      }
      case 'seq': {
        const N = this.n;
        if (!N || !this.cx) return [b.x + b.w * 0.5, b.y + b.h * 0.5];
        const k = clamp(Math.floor(p * (N + 1.5)), 0, N - 1);
        return [this.cx[k], this.cy[k]];
      }
      case 'draw': {
        if (p < 0.55) { const d = ease.inOut(clamp(p / 0.55)); return [b.x + b.w * d, b.y + b.h * d]; }
        const t = ease.inOut(clamp((p - 0.55) / 0.45));
        return [b.x + b.w * lerp(1, 0.8, t), b.y + b.h * lerp(1, 0.7, t)];
      }
      case 'drop': return [b.x + b.w * 0.62, b.y + b.h * 0.62];
      case 'count': return [b.x + b.w + 2, b.y + b.h * 0.82];
      default: return [b.x + b.w * 0.5, b.y + b.h * 0.5];
    }
  }

  state(p) {
    if (p <= 0 || p >= 1) return '';
    switch (this.kind) {
      case 'type': case 'code': case 'scramble': case 'words': return 'typing';
      case 'draw': return p < 0.55 ? 'drag' : '';
      case 'drop': return p > 0.3 && p < 0.56 ? 'click' : '';
      case 'custom': return this.custom.state ? this.custom.state(p) : '';
      default: return '';
    }
  }
}

/* ---------------- Cursors ---------------- */
class Cursor {
  constructor(def, layer, index) {
    this.def = def; this.id = def.id; this.index = index;
    const el = document.createElement('div');
    el.className = 'cur';
    el.style.setProperty('--c', def.color);
    el.innerHTML = `<span class="cur__caret"></span><svg class="cur__arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 2.6 4.4 20.4 9.1 15.9 12.4 22.6 15.6 21.1 12.4 14.5 19 14.2Z"/></svg><span class="cur__ring"></span><span class="cur__tag">${def.name}</span><span class="cur__msg"></span>`;
    layer.appendChild(el);
    this.el = el;
    this.msgEl = el.querySelector('.cur__msg');
    this.x = def.entry[0] * env.vw; this.y = def.entry[1] * env.vh;
    this.tasks = []; this.introTasks = [];
    this.st = ''; this.ch = 0; this.msgTimer = 0; this.parked = false; this.active = true;
  }
  setState(st, caretH) {
    if (st !== this.st) {
      if (this.st) this.el.classList.remove('is-' + this.st);
      if (st) this.el.classList.add('is-' + st);
      this.st = st;
    }
    if (st === 'typing' && Math.abs(caretH - this.ch) > 0.5) { this.ch = caretH; this.el.style.setProperty('--ch', caretH.toFixed(1) + 'px'); }
  }
  setParked(v) { if (v !== this.parked) { this.parked = v; this.el.classList.toggle('is-parked', v); } }
  say(text, ms = 2800) {
    clearTimeout(this.msgTimer);
    this.msgEl.textContent = text;
    this.el.classList.add('has-msg');
    this.msgTimer = setTimeout(() => this.el.classList.remove('has-msg'), ms);
  }
  /** Idle spot: fixed, so parked cursors stay perfectly still. */
  park() {
    const [px, py] = this.def.park;
    return { sp: VIEW, lx: px * env.vw, ly: py * env.vh };
  }
  entry() { return { sp: VIEW, lx: this.def.entry[0] * env.vw, ly: this.def.entry[1] * env.vh }; }
  render() {
    // Figma-style: name tags flip to the left near the right edge so they never clip.
    const flip = this.x > env.vw - (env.mobile ? 130 : 170);
    if (flip !== this.flip) { this.flip = flip; this.el.classList.toggle('is-flip', flip); }
    this.el.style.transform = `translate3d(${this.x.toFixed(1)}px,${this.y.toFixed(1)}px,0)`;
  }
}

function anchorOf(task, p) { const pt = task.point(p); return { sp: task.space, lx: pt[0], ly: pt[1] }; }
function evalAnchor(a, s) { return a.sp.vp(a.lx, a.ly, s); }
function evalTarget(r, s) {
  const pa = evalAnchor(r.a, s);
  if (!r.b) return pa;
  const pb = evalAnchor(r.b, s);
  return [lerp(pa[0], pb[0], r.g), lerp(pa[1], pb[1], r.g)];
}

/** Decide where a cursor should be: on its active task, or travelling between tasks. */
function resolve(list, v, cfg) {
  let active = null, prev = null, next = null;
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (v >= t.start && v < t.end) { if (!active || t.start > active.start) active = t; }
    else if (v >= t.end) { if (!prev || t.end > prev.end) prev = t; }
    else if (!next || t.start < next.start) next = t;
  }
  if (active) {
    const a = anchorOf(active, active.p);
    return { a, b: null, g: 0, st: active.state(active.p), caretH: active.caretH, task: active };
  }
  const A = prev ? anchorOf(prev, 1) : null;
  const B = next ? anchorOf(next, 0) : null;
  if (!A && !B) return { a: cfg.home, b: null, g: 0, parked: true };
  if (!A) {
    const g = ease.inOut(clamp((v - (next.start - cfg.approach)) / cfg.approach));
    return { a: cfg.from, b: B, g, parked: g <= 0 };
  }
  if (!B) {
    const g = ease.inOut(clamp((v - prev.end) / cfg.leave));
    return { a: A, b: cfg.home, g, parked: g >= 1 };
  }
  const gap = next.start - prev.end;
  if (gap <= cfg.longGap) return { a: A, b: B, g: ease.inOut(clamp((v - prev.end) / gap)) };
  const g2 = (v - (next.start - cfg.approach)) / cfg.approach;
  if (g2 > 0) return { a: cfg.home, b: B, g: ease.inOut(clamp(g2)) };
  const g1 = ease.inOut(clamp((v - prev.end) / cfg.leave));
  return { a: A, b: cfg.home, g: g1, parked: g1 >= 1 };
}

/* ---------------- Builder ---------------- */
export class Builder {
  constructor() {
    this.tasks = [];
    this.cursors = new Map();
    this.spaces = new Map();
    this.doc = new DocSpace();
    this.introDur = 2.4;
    this.introT = 0;
    this.introSpeed = 1;
    this.mode = 'idle'; // idle → intro → scroll
    this.skip = false;
    this.hiddenCursors = false;
    this.layer = document.getElementById('cursors');
    this.listeners = { introEnd: [] };
    this.log = [];
    this.completion = 0;
    this.measured = false;
  }

  init() {
    CURSORS.forEach((d, i) => this.cursors.set(d.id, new Cursor(d, this.layer, i)));
    document.querySelectorAll('[data-b]').forEach((el) => this.add(el));
    this.fixPositions(this.tasks);
    this.ready = true;
    onMeasure(() => this.measure(), 0);
    onFrame((dt, t) => this.frame(dt, t), 10);
    try { this.skip = sessionStorage.getItem('dp-skip') === '1'; } catch (e) { /* storage blocked */ }
    if (this.skip) this.layer.classList.add('is-hidden');
  }

  add(el, opts = {}) {
    if (el._task) return el._task;
    const t = new Task(el, opts.kind || el.dataset.b, opts);
    el._task = t;
    this.tasks.push(t);
    if (this.ready) this.fixPositions([t]);
    return t;
  }

  /** Draw overlays need a positioned host. All reads happen before any write, so startup pays
   *  for one style recalc instead of one per card (each read after a write forced a new one). */
  fixPositions(tasks) {
    const hosts = tasks.filter((t) => t.needsPos);
    const statics = hosts.filter((t) => getComputedStyle(t.el).position === 'static');
    for (const t of statics) t.el.style.position = 'relative';
    for (const t of hosts) t.needsPos = false;
  }
  addCustom(def) { const t = new Task(def.el || document.body, 'custom', { ...def, custom: def }); this.tasks.push(t); return t; }
  remove(el) { const i = this.tasks.findIndex((t) => t.el === el); if (i >= 0) this.tasks.splice(i, 1); el._task = null; }
  registerSpace(name, space) { this.spaces.set(name, space); }

  spaceFor(t) {
    if (t.fixedSpace) return t.fixedSpace;
    const host = t.el.closest('[data-space]');
    if (host) { const sp = this.spaces.get(host.dataset.space); if (sp && sp.enabled) return sp; }
    return this.doc;
  }

  measure() {
    for (const sp of this.spaces.values()) if (sp.enabled !== false && sp.measure) sp.measure();
    for (const t of this.tasks) {
      if (!t.el.isConnected && t.kind !== 'custom') continue;
      t.measure(this.spaceFor(t));
      t.timing(this.introDur);
    }
    this.stagger();
    this.assign();
    this.measured = true;
  }

  /** Siblings laid out on the same row (grids) would start together: offset them left→right. */
  stagger() {
    const rows = new Map();
    for (const t of this.tasks) {
      if (t.domain !== 'scroll' || !t.box || t.el.dataset.delay || !['draw', 'drop', 'count'].includes(t.kind)) continue;
      if (t.space !== this.doc) continue;
      const key = `${t.kind}|${Math.round(t.box.y / 6)}|${t.el.parentElement ? t.el.parentElement.className : ''}`;
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push(t);
    }
    for (const list of rows.values()) {
      if (list.length < 2) continue;
      list.sort((a, b) => a.box.x - b.box.x);
      const max = docMax() - 2;
      list.forEach((t, i) => {
        const off = i * 0.07 * PACE * env.vh;
        t.start += off; t.end = Math.min(max, t.end + off);
        if (t.start >= t.end) t.start = t.end - 1;
      });
    }
  }

  cursorFor(id) {
    return this.cursors.get(alias(id)) || this.cursors.get('dv');
  }

  assign() {
    for (const c of this.cursors.values()) {
      c.tasks = []; c.introTasks = [];
      c.active = true;
      c.el.classList.remove('is-off');
    }
    for (const t of this.tasks) {
      if (!t.space) continue;
      const c = this.cursorFor(t.cid);
      (t.domain === 'time' ? c.introTasks : c.tasks).push(t);
    }
    for (const c of this.cursors.values()) c.tasks.sort((a, b) => a.start - b.start);
  }

  on(evt, fn) { (this.listeners[evt] ||= []).push(fn); }
  emit(evt) { (this.listeners[evt] || []).forEach((fn) => fn()); }

  startIntro() {
    this.mode = 'intro'; this.introT = 0; this.introSpeed = 1;
    document.documentElement.classList.remove('intro-done');
    for (const c of this.cursors.values()) { const e = c.entry(); c.x = e.lx; c.y = e.ly; c.render(); }
  }
  replay() {
    window.scrollTo({ top: 0, behavior: 'instant' });
    this.setSkip(false);
    this.startIntro();
  }
  setSkip(v) {
    this.skip = v;
    this.layer.classList.toggle('is-hidden', v || this.hiddenCursors);
    try { sessionStorage.setItem('dp-skip', v ? '1' : '0'); } catch (e) { /* ignore */ }
    if (v && this.mode === 'intro') this.introT = this.introDur + 1;
  }
  setCursorsHidden(v) { this.hiddenCursors = v; this.layer.classList.toggle('is-hidden', v || this.skip); }

  frame(dt, t) {
    if (!this.measured) return;
    // ---- intro clock ----
    if (this.mode === 'intro') {
      if (scroll.y > env.vh * 0.35) this.introSpeed = 5;
      this.introT += dt * this.introSpeed;
      if (this.introT >= this.introDur + 0.35) {
        this.mode = 'scroll';
        document.documentElement.classList.add('intro-done');
        this.emit('introEnd');
      }
    }

    // ---- progress for every task (native scroll: building stops the instant scrolling does) ----
    const v = scroll.y;
    let done = 0, total = 0;
    for (let i = 0; i < this.tasks.length; i++) {
      const task = this.tasks[i];
      if (!task.space) continue;
      let p;
      if (this.skip) p = 1;
      else if (task.domain === 'time') p = this.mode === 'idle' ? 0 : this.mode === 'scroll' ? 1 : clamp((this.introT - task.start) / (task.end - task.start));
      else p = clamp((v - task.start) / (task.end - task.start));
      task.apply(p);
      if (task.domain === 'scroll' && task.kind !== 'custom') { total++; if (p >= 1) done++; }
    }
    this.completion = total ? done / total : 1;

    // ---- cursors ----
    if (this.skip || this.mode === 'idle') return;
    const s = scroll;
    const sPrev = { y: s.py };
    const vw = env.vw, vh = env.vh;
    const running = [];
    for (const c of this.cursors.values()) {
      if (!c.active) continue;
      let r;
      if (this.mode === 'intro') {
        r = resolve(c.introTasks, this.introT, { approach: 0.5, leave: 0.7, longGap: 0.9, home: c.park(t), from: c.entry() });
      } else {
        r = resolve(c.tasks, v, { approach: 0.26 * vh, leave: 0.22 * vh, longGap: 0.5 * vh, home: c.park(t), from: c.park(t) });
      }
      const T = evalTarget(r, s), T0 = evalTarget(r, sPrev);
      const intro = this.mode === 'intro';
      const kx = (q) => (intro ? q[0] : clamp(q[0], 6, vw - 30));
      const ky = (q) => (intro ? q[1] : clamp(q[1], 6, vh - 24));
      const tx = kx(T), ty = ky(T);
      // Carry the cursor with its anchor's on-screen motion (glued to scrolling content, but
      // never dragged past the screen edge and back when the anchor is off-screen)...
      c.x += tx - kx(T0);
      c.y += ty - ky(T0);
      // ...then glide toward the target: settles ~0.25s after scrolling stops, then snaps.
      const lam = r.st === 'typing' ? 30 : r.st === 'drag' ? 24 : intro ? 11 : 18;
      c.x = damp(c.x, tx, lam, clock.dt);
      c.y = damp(c.y, ty, lam, clock.dt);
      if (Math.abs(tx - c.x) < 0.5) c.x = tx;
      if (Math.abs(ty - c.y) < 0.5) c.y = ty;
      c.setState(r.st || '', r.caretH || 16);
      c.setParked(!!r.parked);
      c.render();
      if (r.task) running.push({ c, task: r.task });
    }
    this.running = running;
  }

  /** Short human-readable log of what each agent is doing right now. */
  logLines() {
    const lines = [];
    for (const { c, task } of this.running || []) {
      const i = task.info;
      lines.push({ who: NAME[c.id], color: c.def.color, verb: i.verb, sel: i.sel, txt: i.txt, pct: Math.round(task.p * 100) });
    }
    return lines;
  }
}
