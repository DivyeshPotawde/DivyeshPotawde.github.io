// neural.js — hero background: a living feed-forward network. Signals travel layer to
// layer (a forward pass); the pointer "activates" nearby neurons and fires extra pulses.
import { clamp, lerp, damp, rng, env, scroll, mouse, onFrame, onMeasure, visibility } from './core.js';

export function initNeural(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d', { alpha: true });
  const vis = visibility(canvas, '0px');
  const r = rng(7);
  let W = 0, H = 0, dpr = 1;
  let nodes = [], edges = [], pulses = [];
  let labels = []; // per layer: { text, w, idx: node indices }
  let colors = {};
  let spawnAcc = 0;

  const readColors = () => {
    const light = document.documentElement.dataset.theme === 'light';
    colors = light
      ? { text: '#121218', lime: '#5f9400', violet: '#5b45e0', cyan: '#06736b', pink: '#c2185b', edge: '95,148,0', light }
      : { text: '#ecebf5', lime: '#c8ff2e', violet: '#9d8cff', cyan: '#2ee6d6', pink: '#ff5fa2', edge: '200,255,46', light };
  };

  const build = () => {
    const rect = canvas.getBoundingClientRect();
    W = rect.width; H = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, env.mobile ? 1.5 : 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const layers = env.mobile ? [4, 6, 6, 3] : W < 1100 ? [4, 7, 8, 6, 3] : [5, 8, 10, 8, 4];
    const x0 = env.mobile ? W * 0.12 : W * (W < 1100 ? 0.3 : 0.46);
    const x1 = env.mobile ? W * 0.9 : W * 0.95;
    const y0 = env.mobile ? H * 0.5 : H * 0.14;
    const y1 = env.mobile ? H * 0.94 : H * 0.88;
    nodes = []; edges = [];
    layers.forEach((count, li) => {
      const x = lerp(x0, x1, li / (layers.length - 1));
      for (let ni = 0; ni < count; ni++) {
        const span = (y1 - y0) * (0.55 + 0.45 * (count / Math.max(...layers)));
        const yc = (y0 + y1) / 2;
        const y = yc - span / 2 + span * ((ni + 0.5) / count);
        nodes.push({ li, x, y, bx: x, by: y, ph: r() * 6.28, a: 0, out: [] });
      }
    });
    for (let i = 0; i < nodes.length; i++) {
      for (let j = 0; j < nodes.length; j++) {
        if (nodes[j].li === nodes[i].li + 1) {
          const e = { a: i, b: j, w: r() * 2 - 1, act: 0 };
          nodes[i].out.push(edges.length);
          edges.push(e);
        }
      }
    }
    pulses = [];
    // Font + label widths once per build (resizing the canvas resets ctx state). Setting
    // ctx.font and measuring text every frame forced a style recalc on each hero frame.
    ctx.font = '500 10.5px "JetBrains Mono", monospace';
    const last = layers.length - 1;
    labels = layers.map((_, li) => {
      const text = li === 0 ? 'input' : li === last ? 'output' : `h${li}`;
      return { text, w: ctx.measureText(text).width, idx: nodes.flatMap((n, i) => (n.li === li ? [i] : [])) };
    });
  };

  const fire = (ni, strength = 1, maxK = 2) => {
    const n = nodes[ni];
    if (!n || !n.out.length) return;
    const k = 1 + ((r() * maxK) | 0);
    for (let i = 0; i < k; i++) {
      const ei = n.out[(r() * n.out.length) | 0];
      pulses.push({ e: ei, t: 0, sp: 0.7 + r() * 0.9, s: strength, c: r() < 0.55 ? 'lime' : r() < 0.6 ? 'violet' : 'cyan' });
    }
  };

  readColors();
  // first build happens in the first measure pass (after fonts), not during startup:
  // reading the canvas size here forced an early full-page layout before the boot screen
  onMeasure(build, 8);
  document.addEventListener('themechange', readColors);

  onFrame((dt, t) => {
    if (!vis.on || scroll.y > env.vh * 1.2) return;
    const hp = clamp(scroll.y / (env.vh * 0.9));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const shiftY = -hp * 50;
    const mx = mouse.inside ? mouse.sx : -1e4;
    const my = mouse.inside ? mouse.sy : -1e4;
    const parX = mouse.inside ? (mouse.sx / env.vw - 0.5) * -10 : 0;
    const parY = mouse.inside ? (mouse.sy / env.vh - 0.5) * -6 : 0;
    const alpha = (1 - hp * 0.85) * (env.mobile ? 0.55 : 1);
    if (alpha <= 0.01) return;

    // node motion (a faint 2px breathing drift) + pointer activation
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      n.x = n.bx + Math.sin(t * 0.4 + n.ph) * 2 + parX * (0.4 + n.li * 0.2);
      n.y = n.by + Math.cos(t * 0.35 + n.ph * 1.3) * 2 + shiftY + parY * (0.4 + n.li * 0.2);
      const d = Math.hypot(mx - n.x, my - n.y);
      const near = clamp(1 - d / 150);
      n.a = Math.max(damp(n.a, 0, 2.2, dt), near);
      if (near > 0.6 && Math.random() < dt * 6) fire(i, 1.4);
    }

    // ambient forward pass from the input layer (a few signals at a time, not a storm)
    spawnAcc += dt * (env.mobile ? 0.6 : 1);
    while (spawnAcc > 1) { spawnAcc -= 1; const inputs = nodes.filter((n) => n.li === 0); fire(nodes.indexOf(inputs[(Math.random() * inputs.length) | 0])); }

    // edges
    const base = colors.light ? 'rgba(18,18,24,' : 'rgba(236,235,245,';
    ctx.lineWidth = 1;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i], a = nodes[e.a], b = nodes[e.b];
      e.act = damp(e.act, 0, 3, dt);
      const op = (0.035 + Math.abs(e.w) * 0.06 + e.act * 0.5 + (a.a + b.a) * 0.08) * alpha;
      ctx.strokeStyle = e.act > 0.05 ? `rgba(${colors.edge},${op})` : base + op + ')';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }

    // pulses
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      p.t += dt * p.sp;
      const e = edges[p.e];
      if (!e) { pulses.splice(i, 1); continue; }
      e.act = Math.max(e.act, 0.35 * p.s);
      if (p.t >= 1) {
        pulses.splice(i, 1);
        nodes[e.b].a = Math.min(1, nodes[e.b].a + 0.5);
        // single-branch, 70% hand-off: each signal walks ~3 layers then fades out
        // (the old 1-2 branches at 75% grew without bound until the cap)
        if (Math.random() < 0.7) fire(e.b, p.s * 0.9, 1);
        continue;
      }
      const a = nodes[e.a], b = nodes[e.b];
      const x = lerp(a.x, b.x, p.t), y = lerp(a.y, b.y, p.t);
      ctx.fillStyle = colors[p.c];
      ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.arc(x, y, 2.2 * p.s, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = alpha * 0.18;
      ctx.beginPath(); ctx.arc(x, y, 7 * p.s, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (pulses.length > 120) pulses.splice(0, pulses.length - 120);

    // neurons
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const rr = 3.2 + n.a * 3.5;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colors.light ? '#f3f1ea' : '#07070b';
      ctx.beginPath(); ctx.arc(n.x, n.y, rr + 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = n.a > 0.15 ? colors.lime : (colors.light ? 'rgba(18,18,24,.35)' : 'rgba(236,235,245,.35)');
      ctx.stroke();
      if (n.a > 0.15) {
        ctx.fillStyle = colors.lime;
        ctx.globalAlpha = alpha * n.a;
        ctx.beginPath(); ctx.arc(n.x, n.y, rr * 0.55, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // layer labels (font and widths cached in build)
    if (!env.mobile) {
      ctx.fillStyle = colors.light ? `rgba(18,18,24,${0.45 * alpha})` : `rgba(236,235,245,${0.4 * alpha})`;
      for (const L of labels) {
        if (!L.idx.length) continue;
        let yb = -Infinity;
        for (const i of L.idx) if (nodes[i].y > yb) yb = nodes[i].y;
        ctx.fillText(L.text, nodes[L.idx[0]].x - L.w / 2, yb + 24);
      }
    }
  }, 30);
}
