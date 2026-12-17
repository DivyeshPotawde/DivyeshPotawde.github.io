// hero.js — variable-font proximity on the name, rotating role word, hero scroll-out, IST clock.
import { clamp, damp, ease, env, scroll, mouse, onFrame, onMeasure, $, $$ } from './core.js';

const WORDS = ['LLM apps', 'RAG pipelines', 'LangGraph agents', 'FastAPI backends', 'NLP models', 'data products'];

export function initHero(builder) {
  const hero = $('#top');
  if (!hero) return;
  const root = document.documentElement;

  /* ---- hero scroll-out progress (CSS var --hp) ---- */
  let lastHp = -1;
  onFrame(() => {
    const hp = clamp(scroll.y / (env.vh * 0.95));
    if (Math.abs(hp - lastHp) > 0.002) { lastHp = hp; hero.style.setProperty('--hp', hp.toFixed(3)); }
  }, 20);

  /* ---- rotating word: a calm left-to-right letter swap every 4.5s ---- */
  const rot = $('#rotator');
  if (rot) {
    let idx = 0, from = WORDS[0], to = WORDS[0], t0 = 0, animating = false;
    const tick = () => {
      if (document.hidden) return;
      idx = (idx + 1) % WORDS.length;
      from = rot.textContent; to = WORDS[idx]; t0 = performance.now(); animating = true;
    };
    const start = () => { if (!env.reduced) setInterval(tick, 4500); };
    if (builder) builder.on('introEnd', start); else start();
    onFrame(() => {
      if (!animating) return;
      const p = clamp((performance.now() - t0) / 420);
      const len = Math.round(from.length + (to.length - from.length) * ease.out(p));
      let out = '';
      for (let i = 0; i < len; i++) out += (p >= i / Math.max(1, len) ? to[i] : from[i]) ?? ' ';
      rot.textContent = out;
      if (p >= 1) { rot.textContent = to; animating = false; }
    }, 21);
  }

  /* ---- variable-font proximity: letters soften (wght/wdth) near the pointer, gently ---- */
  const lines = $$('.hero__line', hero);
  let chars = [];
  let centers = [];
  const state = [];
  let enabled = false;
  const measureChars = () => {
    chars = lines.flatMap((l) => $$('.ch', l));
    centers = chars.map((c) => {
      const r = c.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + window.scrollY + r.height / 2];
    });
    while (state.length < chars.length) state.push(0);
  };
  const enable = () => { if (env.fine && !env.reduced) { enabled = true; measureChars(); } };
  if (builder) builder.on('introEnd', enable); else enable();
  onMeasure(() => { if (enabled) measureChars(); }, 6);

  onFrame((dt) => {
    if (!enabled || scroll.y > env.vh) return;
    const R = Math.max(180, env.vw * 0.16);
    const mx = mouse.inside ? mouse.sx : -1e4, my = mouse.sy + scroll.y;
    for (let i = 0; i < chars.length; i++) {
      const [cx, cy] = centers[i];
      const d = Math.hypot(mx - cx, my - cy);
      const target = mouse.inside ? ease.out(clamp(1 - d / R)) : 0;
      const v = damp(state[i], target, 10, dt);
      if (Math.abs(v - state[i]) < 0.002 && Math.abs(v - target) < 0.002) continue;
      state[i] = v;
      const c = chars[i];
      const wght = Math.round(800 - v * 280);
      const wdth = Math.round(100 - v * 12);
      c.style.fontVariationSettings = `"wght" ${wght}, "wdth" ${wdth}`;
      c.classList.toggle('is-hot', v > 0.45);
    }
  }, 22);

  /* ---- clock (Asia/Kolkata) ---- */
  const clocks = $$('[data-clock]');
  if (clocks.length) {
    const fmt = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    const upd = () => { const s = fmt.format(new Date()); clocks.forEach((c) => { c.textContent = s; }); };
    upd();
    setInterval(upd, 1000);
  }
  root.classList.toggle('has-hero', true);
}
