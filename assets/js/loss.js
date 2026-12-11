// loss.js — the experience timeline as a training run. The loss curves draw themselves
// with scroll; checkpoints light up as each role is reached.
import { clamp, lerp, ease, rng, env, scroll, onFrame, onMeasure, $, $$ } from './core.js';

const NS = 'http://www.w3.org/2000/svg';
const X0 = 48, X1 = 580, Y0 = 24, Y1 = 316, STEPS = 140;

export function initLoss() {
  const svg = $('#lossSvg');
  const list = $('#xpList');
  if (!svg || !list) return;
  const jobs = $$('.job', list);
  const stepEl = $('#lsStep'), trEl = $('#lsTrain'), vaEl = $('#lsVal'), epEl = $('#lossEpoch');

  /* ---- synthetic but deterministic loss curves ---- */
  const r = rng(11);
  const train = [], val = [];
  let noise = 0;
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    noise = noise * 0.7 + (r() - 0.5) * 0.3;
    const base = 0.09 + 2.2 * Math.exp(-3.3 * t);
    train.push(base + noise * 0.09 * (1 - t * 0.7));
    val.push(base + 0.07 + 0.1 * Math.exp(-2.2 * t) + noise * 0.05 + (t > 0.85 ? (t - 0.85) * 0.12 : 0));
  }
  const yOf = (v) => lerp(Y1, Y0, clamp(v / 2.45));
  const xOf = (i) => lerp(X0, X1, i / STEPS);
  const path = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`).join(' ');
  const ckIdx = [14, 58, 98, 132];

  const el = (tag, attrs, parent = svg) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); parent.appendChild(n); return n; };
  const defs = el('defs', {});
  const grad = el('linearGradient', { id: 'lossFill', x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
  el('stop', { offset: '0', 'stop-color': '#c8ff2e', 'stop-opacity': '.35' }, grad);
  el('stop', { offset: '1', 'stop-color': '#c8ff2e', 'stop-opacity': '0' }, grad);
  const clip = el('clipPath', { id: 'lossClip' }, defs);
  const clipRect = el('rect', { x: X0 - 4, y: 0, width: 0, height: 360 }, clip);

  for (let g = 0; g <= 4; g++) {
    const y = lerp(Y0, Y1, g / 4);
    el('line', { x1: X0, x2: X1, y1: y, y2: y, class: 'ax' });
    const t = el('text', { x: 6, y: y + 4, class: 'ax-t' }); t.textContent = (2.4 * (1 - g / 4)).toFixed(1);
  }
  ['2020', '2022', '2024', '2025', '2026'].forEach((lab, i, a) => {
    const t = el('text', { x: lerp(X0, X1, i / (a.length - 1)) - 14, y: 344, class: 'ax-t' }); t.textContent = lab;
  });
  const g = el('g', { 'clip-path': 'url(#lossClip)' });
  el('path', { d: `${path(train)} L${X1} ${Y1} L${X0} ${Y1} Z`, class: 'area' }, g);
  el('path', { d: path(val), class: 'va' }, g);
  el('path', { d: path(train), class: 'tr' }, g);
  const cks = ckIdx.map((i, k) => {
    const ck = el('g', { class: 'ck' });
    el('circle', { cx: xOf(i), cy: yOf(train[i]), r: 6 }, ck);
    const t = el('text', { x: xOf(i) - 22, y: yOf(train[i]) - 14 }, ck); t.textContent = `ckpt-0${k + 1}`;
    return ck;
  });
  const halo = el('circle', { r: 11, class: 'dot-halo' });
  const dot = el('circle', { r: 5, class: 'dot' });

  /* ---- geometry ---- */
  let top = 0, height = 1, jobTops = [], chartTop = 0;
  const chart = $('#lossChart');
  const measure = () => {
    const lr = list.getBoundingClientRect();
    top = lr.top + window.scrollY;
    height = lr.height;
    jobTops = jobs.map((j) => j.getBoundingClientRect().top + window.scrollY);
    chartTop = chart.getBoundingClientRect().top + window.scrollY;
  };
  onMeasure(measure, 7);

  let last = -1;
  onFrame(() => {
    const y = scroll.sy;
    const anchor = y + env.vh * 0.6;
    let fi = 0;
    if (env.vw < 900) {
      fi = ease.inOut(clamp((y + env.vh * 0.95 - chartTop) / (env.vh * 0.75))) * STEPS;
    } else {
      // piecewise: each checkpoint on the curve lines up with its role in the timeline
      const pts = [[top - env.vh * 0.45, 0], ...jobTops.map((jt, k) => [jt, ckIdx[k]]), [top + height, STEPS]];
      if (anchor <= pts[0][0]) fi = 0;
      else if (anchor >= pts[pts.length - 1][0]) fi = STEPS;
      else {
        for (let i = 0; i < pts.length - 1; i++) {
          if (anchor < pts[i + 1][0]) { fi = lerp(pts[i][1], pts[i + 1][1], (anchor - pts[i][0]) / Math.max(1, pts[i + 1][0] - pts[i][0])); break; }
        }
      }
    }
    // timeline rail fill + reached markers
    const railP = clamp((anchor - top) / Math.max(1, height));
    list.style.setProperty('--xp', railP.toFixed(4));
    if (Math.abs(fi - last) < 0.02) return;
    last = fi;
    const e = fi / STEPS;
    const i0 = Math.floor(fi), i1 = Math.min(STEPS, i0 + 1), fr = fi - i0;
    const tv = lerp(train[i0], train[i1], fr), vv = lerp(val[i0], val[i1], fr);
    const x = lerp(xOf(i0), xOf(i1), fr), yy = yOf(tv);
    clipRect.setAttribute('width', (x - X0 + 6).toFixed(1));
    dot.setAttribute('cx', x.toFixed(1)); dot.setAttribute('cy', yy.toFixed(1));
    halo.setAttribute('cx', x.toFixed(1)); halo.setAttribute('cy', yy.toFixed(1));
    let reached = -1;
    ckIdx.forEach((ci, k) => { const on = fi >= ci - 0.5; cks[k].classList.toggle('is-on', on); if (on) reached = k; });
    jobs.forEach((j, k) => j.classList.toggle('is-reached', y + env.vh * 0.6 >= jobTops[k]));
    if (stepEl) stepEl.textContent = Math.round(e * 12000).toLocaleString('en-US');
    if (trEl) trEl.textContent = tv.toFixed(3);
    if (vaEl) vaEl.textContent = vv.toFixed(3);
    if (epEl) epEl.textContent = `ckpt-0${reached + 1}`;
  }, 32);
}
