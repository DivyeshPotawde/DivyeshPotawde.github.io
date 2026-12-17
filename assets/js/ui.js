// ui.js — theme (View Transitions reveal), nav, command palette, magnetic buttons,
// tilt cards, rulers, "you" cursor tag, HUD, build log, tape marquee, email copy.
import { clamp, damp, env, scroll, mouse, clock, onFrame, onMeasure, docMax, $, $$, esc } from './core.js';

const root = document.documentElement;

/* ---------------- Toast ---------------- */
let toastTimer = 0;
export function toast(msg) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), 2200);
}

/* ---------------- Theme ---------------- */
function applyTheme(theme) {
  root.dataset.theme = theme;
  try { localStorage.setItem('dp-theme', theme); } catch (e) { /* ignore */ }
  const meta = $('#themeColor');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f3f1ea' : '#07070b');
  const btn = $('#themeBtn');
  if (btn) btn.setAttribute('aria-label', theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode');
  document.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
}
export function toggleTheme(x = window.innerWidth - 60, y = 40) {
  const next = root.dataset.theme === 'light' ? 'dark' : 'light';
  if (!document.startViewTransition || env.reduced) { applyTheme(next); return; }
  const vt = document.startViewTransition(() => applyTheme(next));
  vt.ready.then(() => {
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 750, easing: 'cubic-bezier(.7,0,.2,1)', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => {});
}

/* ---------------- Init ---------------- */
export function initUI(builder) {
  applyTheme(root.dataset.theme === 'light' ? 'light' : 'dark');
  $('#year') && ($('#year').textContent = new Date().getFullYear());

  const themeBtn = $('#themeBtn');
  themeBtn?.addEventListener('click', (e) => {
    const r = themeBtn.getBoundingClientRect();
    toggleTheme(e.clientX || r.left + r.width / 2, e.clientY || r.top + r.height / 2);
  });

  initNav();
  initPalette(builder);
  initCopy();
  if (!env.reduced) {
    initMarquee();
    if (env.fine) { initMagnetic(); initTilt(); initYou(); initRulers(); }
    initHud(builder);
  }
  consoleHello();
}

/* ---------------- Nav ---------------- */
function initNav() {
  const nav = $('#nav');
  const links = $$('.nav__links a');
  const pill = $('.nav__pill');
  const sections = links.map((a) => $(a.getAttribute('href'))).filter(Boolean);
  let tops = [];
  onMeasure(() => { tops = sections.map((s) => s.getBoundingClientRect().top + window.scrollY); }, 9);
  let active = -1, hidden = false, lastY = 0, travel = 0;
  const movePill = (a) => {
    if (!pill) return;
    if (!a) { pill.style.opacity = 0; return; }
    const pr = a.parentElement.getBoundingClientRect(), r = a.getBoundingClientRect();
    pill.style.opacity = 1;
    pill.style.width = r.width + 'px';
    pill.style.transform = `translateX(${r.left - pr.left}px)`;
  };
  onFrame(() => {
    const y = scroll.y;
    // hide on scroll down, show on scroll up, but only after a deliberate distance in one
    // direction (90px down / 50px up) so small wheel or trackpad wobbles don't flicker it
    const dy = y - lastY;
    lastY = y;
    if (dy) {
      travel = Math.sign(dy) === Math.sign(travel) ? travel + dy : dy;
      const h = y > 480 && !document.querySelector('dialog[open]') && (travel > 90 ? true : travel < -50 ? false : hidden);
      if (h !== hidden) { hidden = h; nav.classList.toggle('is-hidden', h); }
    }
    let idx = -1;
    for (let i = 0; i < tops.length; i++) if (y + env.vh * 0.4 >= tops[i]) idx = i;
    if (idx !== active) {
      active = idx;
      links.forEach((a, i) => { if (i === idx) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      movePill(links[idx]);
    }
  }, 40);
  window.addEventListener('resize', () => movePill(links[active]));
}

/* ---------------- Command palette ---------------- */
function initPalette(builder) {
  const dlg = $('#palette');
  const input = $('#paletteInput');
  const list = $('#paletteList');
  if (!dlg || !input || !list || !dlg.showModal) return;
  const go = (id) => () => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: env.reduced ? 'auto' : 'smooth', block: 'start' });
  };
  const cmds = () => [
    { k: '↑', t: 'Top', h: 'section', run: go('top') },
    { k: '01', t: 'About — model card', h: 'section', run: go('about') },
    { k: '02', t: 'Skills — embedding space', h: 'section', run: go('skills') },
    { k: '03', t: 'Experience — training log', h: 'section', run: go('experience') },
    { k: '04', t: 'Projects — model zoo', h: 'section', run: go('projects') },
    { k: '05', t: 'RAG pipeline', h: 'section', run: go('pipeline') },
    { k: '06', t: 'Achievements & certifications', h: 'section', run: go('achievements') },
    { k: '07', t: 'Open source on GitHub', h: 'section', run: go('github') },
    { k: '08', t: 'Ask my resume (AI chat)', h: 'section', run: () => { go('ask')(); setTimeout(() => $('#chatInput')?.focus({ preventScroll: true }), 700); } },
    { k: '09', t: 'Contact', h: 'section', run: go('contact') },
    { k: '◐', t: root.dataset.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode', h: 'theme', run: () => toggleTheme() },
    { k: '@', t: 'Copy email address', h: 'action', run: () => copyEmail() },
    { k: '✉', t: 'Write an email', h: 'link', run: () => { location.href = 'mailto:divyeshpotawde45@gmail.com'; } },
    { k: 'gh', t: 'Open GitHub profile', h: 'link', run: () => window.open('https://github.com/DivyeshPotawde', '_blank', 'noopener') },
    { k: 'in', t: 'Open LinkedIn', h: 'link', run: () => window.open('https://www.linkedin.com/in/divyeshpotawde', '_blank', 'noopener') },
    ...(builder ? [
      { k: '⟲', t: 'Replay the live build', h: 'build', run: () => builder.replay() },
      { k: '⏭', t: builder.skip ? 'Turn build animations back on' : 'Skip build animations', h: 'build', run: () => { builder.setSkip(!builder.skip); toast(builder.skip ? 'Build skipped — everything is visible' : 'Live build is back on'); } },
      { k: '◎', t: builder.hiddenCursors ? 'Show agent cursors' : 'Hide agent cursors', h: 'build', run: () => builder.setCursorsHidden(!builder.hiddenCursors) },
    ] : []),
  ];
  let items = [], sel = 0;
  const render = () => {
    const q = input.value.trim().toLowerCase();
    items = cmds().filter((c) => !q || c.t.toLowerCase().includes(q) || c.h.includes(q));
    sel = clamp(sel, 0, Math.max(0, items.length - 1));
    list.innerHTML = items.length
      ? items.map((c, i) => `<li role="option" id="pc-${i}" aria-selected="${i === sel}" data-i="${i}"><span class="pi">${esc(c.k)}</span>${esc(c.t)}<span class="ph">${esc(c.h)}</span></li>`).join('')
      : '<li class="empty" role="option" aria-disabled="true">No matches — try “projects” or “theme”</li>';
    input.setAttribute('aria-activedescendant', items.length ? `pc-${sel}` : '');
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  const run = (i) => { const c = items[i]; if (!c) return; dlg.close(); setTimeout(c.run, 60); };
  const open = () => { if (dlg.open) return; input.value = ''; sel = 0; render(); dlg.showModal(); input.focus(); };
  $('#paletteBtn')?.addEventListener('click', open);
  $('#menuBtn')?.addEventListener('click', open);
  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); render(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(sel); }
  });
  list.addEventListener('click', (e) => { const li = e.target.closest('li[data-i]'); if (li) run(+li.dataset.i); });
  list.addEventListener('pointermove', (e) => { const li = e.target.closest('li[data-i]'); if (li && +li.dataset.i !== sel) { sel = +li.dataset.i; render(); } });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  window.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable;
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); dlg.open ? dlg.close() : open(); }
    else if (e.key === '/' && !typing && !dlg.open) { e.preventDefault(); open(); }
  });
}

/* ---------------- Email copy ---------------- */
async function copyEmail() {
  const email = 'divyeshpotawde45@gmail.com';
  try { await navigator.clipboard.writeText(email); toast('Email copied ✓  ' + email); }
  catch (e) { location.href = 'mailto:' + email; }
}
function initCopy() { $('#copyMail')?.addEventListener('click', copyEmail); }

/* ---------------- Tape marquee (slow, constant drift; ignores scroll speed) ---------------- */
function initMarquee() {
  const rows = $$('[data-marquee]');
  if (!rows.length) return;
  const state = rows.map((row) => {
    const unit = row.innerHTML;
    row.innerHTML = unit.repeat(6);
    return { row, dir: +row.dataset.marquee, x: 0, w: 0, unit };
  });
  const measure = () => state.forEach((s) => { s.w = s.row.scrollWidth / 6; });
  onMeasure(measure, 9);
  const SPEED = 24; // px per second
  onFrame((dt) => {
    if (scroll.y > env.vh * 2.4) return;
    for (const s of state) {
      if (!s.w) continue;
      s.x = (((s.x - SPEED * dt * s.dir) % s.w) + s.w) % s.w;
      s.row.style.transform = `translate3d(${(-s.x).toFixed(1)}px,0,0)`;
    }
  }, 41);
}

/* ---------------- Magnetic buttons ---------------- */
function initMagnetic() {
  $$('.magnetic').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      el.classList.add('is-mag');
      el.style.setProperty('--mx', (dx * 0.28).toFixed(1) + 'px');
      el.style.setProperty('--my', (dy * 0.36).toFixed(1) + 'px');
    });
    el.addEventListener('pointerleave', () => { el.classList.remove('is-mag'); el.style.setProperty('--mx', '0px'); el.style.setProperty('--my', '0px'); });
  });
}

/* ---------------- Tilt + glare cards ---------------- */
function initTilt() {
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('.tilt');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    el.classList.add('is-tilt');
    el.style.setProperty('--ry', ((px - 0.5) * 9).toFixed(2) + 'deg');
    el.style.setProperty('--rx', ((0.5 - py) * 7).toFixed(2) + 'deg');
    el.style.setProperty('--gx', (px * 100).toFixed(1) + '%');
    el.style.setProperty('--gy', (py * 100).toFixed(1) + '%');
    if (!el._tiltBound) {
      el._tiltBound = true;
      el.addEventListener('pointerleave', () => { el.classList.remove('is-tilt'); el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); });
    }
  }, { passive: true });
}

/* ---------------- "you" multiplayer tag ---------------- */
function initYou() {
  const you = $('#you');
  if (!you) return;
  const label = you.firstElementChild;
  let x = -100, y = -100, lastLabel = 'you';
  const LABELS = { open: 'open ↗', chat: 'ask ✦', repo: 'view repo', copy: 'copy ⧉', mail: 'say hi', top: 'beam me up', resume: 'resume pdf ↗' };
  onFrame((dt) => {
    const on = mouse.inside && clock.t - mouse.moved < 4;
    you.classList.toggle('is-on', on);
    if (!on) return;
    x = x < -50 ? mouse.x : damp(x, mouse.x, 20, dt);
    y = y < -50 ? mouse.y : damp(y, mouse.y, 20, dt);
    you.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    const t = mouse.el;
    let next = 'you';
    if (t && t.closest) {
      const hv = t.closest('[data-hover]');
      if (hv) next = LABELS[hv.dataset.hover] || hv.dataset.hover;
      else if (t.closest('a,button')) next = 'click';
      else if (t.closest('canvas#embed')) next = 'drag me';
      else if (t.closest('textarea,input')) next = 'type…';
    }
    if (next !== lastLabel) { lastLabel = next; label.textContent = next; you.classList.toggle('is-link', next !== 'you'); }
  }, 42);
}

/* ---------------- Design-tool rulers ---------------- */
function initRulers() {
  const rx = $('#rulerX'), ry = $('#rulerY');
  if (!rx || !ry) return;
  const cx = rx.getContext('2d'), cy = ry.getContext('2d');
  let dpr = 1, lastKey = '', shown = false;
  const size = () => {
    shown = getComputedStyle(rx).display !== 'none';
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    rx.width = window.innerWidth * dpr; rx.height = 16 * dpr;
    ry.width = 16 * dpr; ry.height = window.innerHeight * dpr;
    // set once per resize (resizing resets it): assigning ctx.font every frame forces a style recalc
    cx.font = cy.font = '9px "JetBrains Mono", monospace';
    lastKey = '';
  };
  onMeasure(size, 9);
  document.addEventListener('themechange', () => { lastKey = ''; });
  onFrame(() => {
    if (!shown) return;
    const y0 = Math.round(scroll.y), mx = Math.round(mouse.x), my = Math.round(mouse.y);
    const key = `${y0}|${mx}|${my}|${mouse.inside}`;
    if (key === lastKey) return;
    lastKey = key;
    const light = root.dataset.theme === 'light';
    const bg = light ? 'rgba(243,241,234,.92)' : 'rgba(7,7,11,.88)';
    const ink = light ? 'rgba(18,18,24,' : 'rgba(236,235,245,';
    const W = window.innerWidth, H = window.innerHeight;
    // X
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.fillStyle = bg; cx.fillRect(0, 0, W, 16);
    for (let x = 0; x < W; x += 10) {
      const major = x % 100 === 0;
      cx.fillStyle = ink + (major ? '.45)' : '.18)');
      cx.fillRect(x + 0.5, major ? 4 : 11, 1, major ? 12 : 5);
      if (major && x) cx.fillText(String(x), x + 3, 10);
    }
    cx.fillStyle = ink + '.1)'; cx.fillRect(0, 15, W, 1);
    // Y (document coordinates)
    cy.setTransform(dpr, 0, 0, dpr, 0, 0);
    cy.fillStyle = bg; cy.fillRect(0, 0, 16, H);
    const start = Math.floor(y0 / 10) * 10;
    for (let v = start; v < y0 + H; v += 10) {
      const yy = v - y0;
      const major = v % 100 === 0;
      cy.fillStyle = ink + (major ? '.45)' : '.18)');
      cy.fillRect(major ? 4 : 11, yy + 0.5, major ? 12 : 5, 1);
      if (major) { cy.save(); cy.translate(10, yy + 3); cy.rotate(-Math.PI / 2); cy.fillText(String(v), 0, 0); cy.restore(); }
    }
    cy.fillStyle = ink + '.1)'; cy.fillRect(15, 0, 1, H);
    if (mouse.inside) {
      cx.fillStyle = '#c8ff2e'; cx.fillRect(mx - 1, 0, 2, 16);
      cy.fillStyle = '#c8ff2e'; cy.fillRect(0, my - 1, 16, 2);
    }
  }, 43);
}

/* ---------------- HUD + build log ---------------- */
function initHud(builder) {
  const hud = $('#hud'), pctEl = $('#hudPct'), secEl = $('#hudSec'), lossEl = $('#hudLoss'), fill = $('#hudFill'), skipBtn = $('#hudSkip');
  const blog = $('#buildLog');
  const sections = $$('main > section[id]');
  let tops = [];
  onMeasure(() => { tops = sections.map((s) => [s.id, s.getBoundingClientRect().top + window.scrollY]); }, 9);
  if (skipBtn && builder) {
    const label = () => { skipBtn.textContent = builder.skip ? 'replay build' : 'skip build'; };
    label();
    skipBtn.addEventListener('click', () => { if (builder.skip) builder.replay(); else builder.setSkip(true); label(); });
  }
  let last = '', lastLog = '', logTick = 0, maxY = 1;
  // page height is read on measure, not per frame (reading it per frame forced a layout each frame)
  onMeasure(() => { maxY = docMax(); }, 99);
  onFrame((dt) => {
    const p = clamp(scroll.y / maxY);
    root.style.setProperty('--sp', p.toFixed(4));
    let sec = 'top';
    for (const [id, top] of tops) if (scroll.y + env.vh * 0.4 >= top) sec = id;
    const built = builder ? builder.completion : 1;
    const loss = (2.31 * Math.exp(-4.2 * p) + 0.021).toFixed(3);
    const key = `${Math.round(built * 100)}|${sec}|${loss}`;
    if (key !== last && hud) {
      last = key;
      pctEl.textContent = Math.round(built * 100) + '%';
      secEl.textContent = '#' + sec;
      lossEl.textContent = loss;
      fill?.style.setProperty('--bp', built.toFixed(3));
    }
    // build log (throttled)
    if (!blog || !builder) return;
    logTick += dt;
    if (logTick < 0.08) return;
    logTick = 0;
    const lines = builder.logLines();
    const html = lines.slice(0, 4).map((l) => `<p><b style="color:${l.color}">[${l.who}]</b> <span class="run">${l.verb}</span> ${esc(l.sel)} <span class="ok">${l.pct}%</span></p>`).join('');
    if (html !== lastLog) {
      lastLog = html;
      blog.innerHTML = html;
      blog.classList.toggle('has-lines', !!lines.length);
    }
  }, 44);
}

/* ---------------- Console hello ---------------- */
function consoleHello() {
  const s = 'font: 600 12px/1.6 monospace; color: #c8ff2e; background: #07070b; padding: 6px 10px; border-radius: 6px;';
  console.log('%cdp/ — hand-built with vanilla JS, a scroll-scrubbed build engine and two cursors.\nPress "/" for the command palette. Hiring? divyeshpotawde45@gmail.com', s);
}
