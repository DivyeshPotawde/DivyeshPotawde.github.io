// embedding.js — skills as points in a 3D "embedding space". Scroll trains the
// projection (noise → clusters); the centred category card steers the camera.
import { clamp, lerp, damp, ease, rng, gauss, env, scroll, mouse, onFrame, onMeasure, cssVar, visibility, $, $$ } from './core.js';
import { StickySpace } from './build.js';

const PALETTE = ['--lime', '--violet', '--cyan', '--pink', '--orange', '--blue'];
const PALETTE_LIGHT = ['#5f9400', '#5b45e0', '#06736b', '#c2185b', '#a34a06', '#2f5bd3'];

export function initEmbedding(builder) {
  const canvas = $('#embed');
  const grid = $('#skillsGrid');
  const viz = $('#skillsViz');
  if (!canvas || !grid) return;
  const cards = $$('.skill', grid);
  const ctx = canvas.getContext('2d');
  const vis = visibility(viz, '100px');
  const iterEl = $('#embIter'), lossEl = $('#embLoss'), focusEl = $('#embFocus');

  /* ---- data from the DOM (single source of truth) ---- */
  const r = rng(42);
  const cats = cards.map((c, i) => ({ name: c.querySelector('h3').textContent.trim(), color: '#fff', varName: PALETTE[i % PALETTE.length] }));
  const centers = cats.map((_, i) => {
    // spread cluster centres on a sphere (golden spiral)
    const k = cats.length, y = 1 - (i + 0.5) * (2 / k), rad = Math.sqrt(1 - y * y), th = i * 2.39996;
    return [Math.cos(th) * rad * 1.55, y * 1.2, Math.sin(th) * rad * 1.55];
  });
  const pts = [];
  cards.forEach((card, ci) => {
    $$('.chips li', card).forEach((li) => {
      const c = centers[ci];
      const f = [c[0] + gauss(r) * 0.38, c[1] + gauss(r) * 0.34, c[2] + gauss(r) * 0.38];
      const s = [gauss(r) * 1.9, gauss(r) * 1.5, gauss(r) * 1.9];
      pts.push({ label: li.textContent.trim(), c: ci, f, s, p: [0, 0, 0], sx: 0, sy: 0, sz: 0, nn: [] });
    });
  });
  // k-nearest neighbours in the trained space (for edges + hover inspector)
  for (const a of pts) {
    a.nn = pts.filter((b) => b !== a)
      .map((b) => ({ b, d: Math.hypot(a.f[0] - b.f[0], a.f[1] - b.f[1], a.f[2] - b.f[2]) }))
      .sort((x, y) => x.d - y.d).slice(0, 3);
  }
  const cos = (a, b) => {
    const d = a.f[0] * b.f[0] + a.f[1] * b.f[1] + a.f[2] * b.f[2];
    return d / (Math.hypot(...a.f) * Math.hypot(...b.f));
  };

  const readColors = () => {
    light = document.documentElement.dataset.theme === 'light';
    cats.forEach((c, i) => { c.color = light ? PALETTE_LIGHT[i % PALETTE_LIGHT.length] : (cssVar(c.varName) || '#fff'); });
  };
  let light = false;
  readColors();
  document.addEventListener('themechange', readColors);

  /* ---- geometry ---- */
  let W = 0, H = 0, dpr = 1;
  const space = new StickySpace(viz, grid);
  let cardCenters = [];
  let offX = 0, offY = 0;
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const vr = viz.getBoundingClientRect();
    offX = rect.left - vr.left; offY = rect.top - vr.top;
    W = rect.width; H = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    space.measure();
    cardCenters = cards.map((c) => { const q = c.getBoundingClientRect(); return q.top + window.scrollY + q.height / 2; });
  };
  onMeasure(resize, 7);

  /* ---- interaction ---- */
  let dragX = 0, dragY = 0, dragging = false, lastX = 0, lastY = 0, hoverIdx = -1, localMouse = null;
  canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    localMouse = [e.clientX - rect.left, e.clientY - rect.top];
    if (!dragging) return;
    dragX += (e.clientX - lastX) * 0.008; dragY += (e.clientY - lastY) * 0.005;
    dragY = clamp(dragY, -0.8, 0.8);
    lastX = e.clientX; lastY = e.clientY;
  });
  const end = () => { dragging = false; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { localMouse = null; });

  /* ---- cursor choreography: Agent·Data "rotates" the space while it trains ---- */
  if (builder) {
    builder.registerSpace('skills', space);
    builder.addCustom({
      el: viz, cursor: 'dt', label: 'canvas#embed', verb: 'training', space,
      timing: () => [space.at(0) - env.vh * 0.25, space.at(0.32)],
      point: (p) => {
        const cx = offX + W / 2, cy = offY + H / 2;
        const a = p * Math.PI * 2.2;
        return [cx + Math.cos(a) * W * 0.22, cy + Math.sin(a) * H * 0.18];
      },
      state: (p) => (p > 0.05 && p < 0.95 ? 'drag' : ''),
    });
  }

  let rotY = 0.4, rotX = 0.32, zoom = 1, focus = -1, lastFocus = -2, lastHud = '', fa = 0;
  const fc = [0, 0, 0];
  onFrame((dt) => {
    if (!vis.on) return;
    const y = scroll.y;
    const prog = space.progress(y);
    const train = ease.inOut(clamp((prog + 0.06) / 0.36));

    // focus = category card closest to viewport centre (after training)
    const mid = y + env.vh * (env.mobile ? 0.68 : 0.5);
    let best = -1, bd = Infinity;
    cardCenters.forEach((cy, i) => { const d = Math.abs(cy - mid); if (d < bd) { bd = d; best = i; } });
    focus = train > 0.9 && bd < env.vh * 0.42 ? best : -1;
    if (focus !== lastFocus) {
      cards.forEach((c, i) => c.classList.toggle('is-focus', i === focus));
      if (focusEl) focusEl.textContent = focus >= 0 ? `focus: ${cats[focus].name.toLowerCase()}` : 'all clusters';
      lastFocus = focus;
    }

    // camera: rotation comes from scroll (and drag) only, so the scene rests when you stop
    let targetRot = prog * 2.4 + dragX;
    if (focus >= 0 && !dragging) {
      const c = centers[focus];
      const want = Math.atan2(c[0], c[2]);
      // pick the nearest equivalent angle
      const base = rotY;
      let a = -want; while (a - base > Math.PI) a -= Math.PI * 2; while (a - base < -Math.PI) a += Math.PI * 2;
      targetRot = a + dragX * 0.2;
    }
    // Short glides (~0.3s) that snap once the remaining error is sub-pixel, so the scene
    // comes to a complete rest instead of creeping for seconds.
    const glide = (v, to, lam, eps = 0.0015) => { const n = damp(v, to, lam, dt); return Math.abs(to - n) < eps ? to : n; };
    rotY = glide(rotY, targetRot, 14);
    rotX = glide(rotX, 0.3 + dragY, 12);
    // focus: glide the camera onto the active cluster and zoom in
    fa = glide(fa, focus >= 0 ? 1 : 0, 14);
    if (focus >= 0) for (let d = 0; d < 3; d++) fc[d] = glide(fc[d], centers[focus][d], 14);
    zoom = glide(zoom, focus >= 0 ? (env.mobile ? 1.45 : 1.75) : 1, 14);
    if (!dragging) dragX = glide(dragX, 0, 2.5);

    // project
    const cyR = Math.cos(rotY), syR = Math.sin(rotY), cxR = Math.cos(rotX), sxR = Math.sin(rotX);
    const S = Math.min(W, H) * 0.25 * zoom, D = 5.2, ox = W / 2, oy = H / 2;
    const proj = (x, y2, z) => {
      x -= fc[0] * fa; y2 -= fc[1] * fa; z -= fc[2] * fa;
      const x1 = x * cyR + z * syR, z1 = -x * syR + z * cyR;
      const y1 = y2 * cxR - z1 * sxR, z2 = y2 * sxR + z1 * cxR;
      const k = Math.min(2.6, D / Math.max(0.8, D + z2));
      return [ox + x1 * S * k, oy + y1 * S * k, z2, k];
    };
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      // pre-training noise is keyed to scroll progress, not the clock: it only moves while you scroll
      const jitter = (1 - train) * 0.08;
      for (let d = 0; d < 3; d++) p.p[d] = lerp(p.s[d], p.f[d], train) + Math.sin(prog * 60 + i * 1.3 + d) * jitter;
      const q = proj(p.p[0], p.p[1], p.p[2]);
      p.sx = q[0]; p.sy = q[1]; p.sz = q[2]; p.k = q[3];
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const ink = light ? '18,18,24' : '236,235,245';

    // axes
    ctx.lineWidth = 1;
    ctx.font = '500 10px "JetBrains Mono", monospace';
    [[1.9, 0, 0, 'x'], [0, 1.6, 0, 'y'], [0, 0, 1.9, 'z']].forEach(([x, y2, z, n]) => {
      const a = proj(-x, -y2, -z), b = proj(x, y2, z);
      ctx.strokeStyle = `rgba(${ink},.09)`;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.fillStyle = `rgba(${ink},.35)`; ctx.fillText(n, b[0] + 4, b[1] + 4);
    });

    // hover detection
    hoverIdx = -1;
    if (localMouse && !dragging) {
      let hd = 18;
      pts.forEach((p, i) => { const d = Math.hypot(p.sx - localMouse[0], p.sy - localMouse[1]); if (d < hd) { hd = d; hoverIdx = i; } });
    }

    // kNN edges (fade in as training converges)
    if (train > 0.4) {
      const ea = (train - 0.4) / 0.6;
      for (const p of pts) {
        for (const { b } of p.nn.slice(0, 2)) {
          if (b.c !== p.c) continue;
          const dim = focus >= 0 && p.c !== focus ? 0.25 : 1;
          ctx.strokeStyle = cats[p.c].color;
          ctx.globalAlpha = 0.22 * ea * dim;
          ctx.beginPath(); ctx.moveTo(p.sx, p.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    // points (back to front)
    const order = pts.map((p, i) => i).sort((a, b) => pts[b].sz - pts[a].sz);
    for (const i of order) {
      const p = pts[i];
      const dim = focus >= 0 && p.c !== focus ? 0.28 : 1;
      const rad = (2.6 + p.k * 2.6) * (focus === p.c ? 1.35 : 1) * (hoverIdx === i ? 1.6 : 1);
      ctx.globalAlpha = (0.35 + 0.65 * clamp(p.k - 0.4)) * dim;
      ctx.fillStyle = cats[p.c].color;
      ctx.beginPath(); ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2); ctx.fill();
      if (focus === p.c || hoverIdx === i) {
        ctx.globalAlpha = 0.18 * dim;
        ctx.beginPath(); ctx.arc(p.sx, p.sy, rad * 3, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // labels
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    if (focus >= 0) {
      for (const p of pts) {
        if (p.c !== focus) continue;
        ctx.fillStyle = `rgba(${ink},.92)`;
        ctx.fillText(p.label, p.sx + 9, p.sy);
      }
    } else if (train > 0.85) {
      ctx.font = '700 12px "Bricolage Grotesque", sans-serif';
      centers.forEach((c, i) => {
        const q = proj(c[0], c[1] - 0.55, c[2]);
        ctx.globalAlpha = (train - 0.85) / 0.15;
        ctx.fillStyle = cats[i].color;
        const name = cats[i].name;
        ctx.fillText(name, q[0] - ctx.measureText(name).width / 2, q[1]);
      });
      ctx.globalAlpha = 1;
    }

    // hover inspector: nearest neighbours with cosine similarity
    if (hoverIdx >= 0) {
      const p = pts[hoverIdx];
      ctx.font = '500 10.5px "JetBrains Mono", monospace';
      for (const { b } of p.nn) {
        ctx.strokeStyle = cats[p.c].color; ctx.globalAlpha = 0.9; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(p.sx, p.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = `rgba(${ink},.8)`;
        ctx.fillText(`${b.label} · ${cos(p, b).toFixed(2)}`, b.sx + 8, b.sy + 12);
      }
      ctx.globalAlpha = 1;
      const label = p.label;
      ctx.font = '700 13px "JetBrains Mono", monospace';
      const w = ctx.measureText(label).width + 16;
      ctx.fillStyle = cats[p.c].color;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(p.sx + 10, p.sy - 28, w, 22, 6) : ctx.rect(p.sx + 10, p.sy - 28, w, 22); ctx.fill();
      ctx.fillStyle = '#0b0b10';
      ctx.fillText(label, p.sx + 18, p.sy - 17);
    }

    // HUD
    const iter = Math.round(train * 1000);
    const kl = (4.2 * Math.exp(-3.4 * train) + 0.12).toFixed(3);
    const hud = iter + kl;
    if (hud !== lastHud) {
      lastHud = hud;
      if (iterEl) iterEl.textContent = `iter ${String(iter).padStart(4, '0')}/1000`;
      if (lossEl) lossEl.textContent = `kl ${kl}`;
    }
  }, 31);
}
