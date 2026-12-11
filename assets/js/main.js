// main.js — boot sequence and wiring.
import { env, startLoop, measureNow, $ } from './core.js';
import { Builder } from './build.js';
import { initUI } from './ui.js';
import { initHero } from './hero.js';
import { initNeural } from './neural.js';
import { initEmbedding } from './embedding.js';
import { initLoss } from './loss.js';
import { initProjects } from './projects.js';
import { initPipeline } from './pipeline.js';
import { initChat } from './chat.js';
import { initGitHub } from './github.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fontsReady = (cap) => Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), wait(cap)]);

const LINES = [
  ['<span class="hl">divyesh@portfolio</span>:~$ npm run build:live', 0],
  ['› spawning agents  <b>divyesh · design · code · data</b>', 0.18],
  ['› loading weights  cgpa=8.96  sgpa=10.0', 0.42],
  ['› mounting neural canvas + embedding space', 0.64],
  ['› compiling scroll timeline (per-frame, reversible)', 0.84],
  ['<span class="ok">✓ ready — scroll to keep building</span>', 1],
];

async function bootScreen(fast) {
  const boot = $('#boot');
  if (!boot) return;
  const log = $('#bootLog'), bar = $('#bootBar'), pct = $('#bootPct');
  let skip = false;
  const onSkip = () => { skip = true; };
  $('#bootSkip')?.addEventListener('click', onSkip);
  window.addEventListener('keydown', onSkip, { once: true });
  boot.addEventListener('pointerdown', onSkip);
  const dur = fast ? 450 : 1500;
  const t0 = performance.now();
  let shown = 0;
  await new Promise((resolve) => {
    const step = () => {
      const p = skip ? 1 : Math.min(1, (performance.now() - t0) / dur);
      while (shown < LINES.length && LINES[shown][1] <= p + 1e-6) {
        log.insertAdjacentHTML('beforeend', (shown ? '\n' : '') + LINES[shown][0]);
        shown++;
      }
      bar.style.transform = `scaleX(${p.toFixed(3)})`;
      pct.textContent = Math.round(p * 100) + '%';
      if (p < 1) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  });
  await wait(skip ? 60 : 260);
  boot.classList.add('is-out');
  setTimeout(() => boot.remove(), 1000);
}

async function main() {
  window.__dpBooted = true;
  const reduced = env.reduced;
  let builder = null;
  if (!reduced) {
    builder = new Builder();
  }
  initUI(builder);
  initProjects(builder);
  initPipeline(builder);
  if (builder) builder.init();
  initHero(builder);
  initNeural($('#neural'));
  initEmbedding(builder);
  initLoss();
  initChat();
  initGitHub(builder);

  startLoop();
  if (reduced) { measureNow(); document.documentElement.classList.add('intro-done'); return; }

  let fast = false;
  try { fast = sessionStorage.getItem('dp-booted') === '1'; sessionStorage.setItem('dp-booted', '1'); } catch (e) { /* ignore */ }
  const bootP = bootScreen(fast);
  await fontsReady(1800);
  measureNow();
  await bootP;
  measureNow();
  builder.startIntro();
  builder.on('introEnd', () => {
    const say = (id, msg, delay) => setTimeout(() => builder.cursors.get(id)?.active && builder.cursors.get(id).say(msg), delay);
    if (window.scrollY < window.innerHeight * 0.5 && !builder.skip) {
      say('dv', 'scroll ↓ to keep building', 0);
      say('ds', 'pixel-perfect ✓', 500);
      say('cd', 'tests passing', 900);
      say('dt', 'loss → 0.021', 1300);
    }
  });
}

main().catch((err) => {
  console.error(err);
  document.documentElement.classList.remove('js');
  document.documentElement.classList.add('nojs');
});
