// pipeline.js — a pinned, scroll-scrubbed RAG pipeline that "indexes" the resume:
// Load → Chunk → Embed → Store → Retrieve → Generate. Pure function of progress.
import { clamp, lerp, ease, hash, invLerp, env, scroll, onFrame, onMeasure, h, $, $$ } from './core.js';
import { StickySpace } from './build.js';

const CHUNKS = [
  'AI/ML Intern @ Gray Matrix — LangChain, RAG',
  'LangGraph agent: routing, grader loop, HITL',
  'Doc RAG: FastAPI + Atlas Vector Search',
  'SentimentAI: DistilBERT fine-tuned w/ LoRA',
  'B.E. AI & DS · CGPA 8.96 · Rank #1 (TE)',
  'Innovathon ’25 runner-up · HackUp ’26 lead',
];
const QUESTION = 'What has Divyesh built with LangGraph?';
const ANSWER = 'A customer-support agent that routes questions to RAG, web search or a direct answer, retries weak answers through a grader loop and asks a human before writing to the database.';
const HITS = [1, 0];
const SIMS = ['0.91', '0.84'];

// logical layouts: [x, y, w, h]
const LAYOUT = {
  land: {
    W: 1200, H: 560,
    doc: [20, 150, 170, 230],
    chunk: (i) => [240, 34 + i * 74, 250, 50],
    embed: [540, 210, 160, 120],
    vec: (i) => [750, 44 + i * 74, 168, 32],
    db: [975, 120, 205, 270],
    query: [930, 0, 260, 64],
    qvec: [990, 76, 168, 28],
    llm: [975, 430, 205, 92],
    answer: [300, 436, 600, 112],
    hit: (k) => [990, 330 + k * 34, 176, 26],
    hitTo: (k) => [990, 448 + k * 30, 176, 26],
  },
  port: {
    W: 420, H: 720,
    doc: [10, 6, 128, 160],
    chunk: (i) => [152, 4 + i * 28, 258, 24],
    embed: [110, 190, 200, 62],
    vec: (i) => [10 + (i % 2) * 206, 276 + Math.floor(i / 2) * 36, 194, 28],
    db: [10, 400, 190, 200],
    query: [212, 400, 198, 70],
    qvec: [218, 480, 186, 26],
    llm: [218, 520, 192, 80],
    answer: [10, 614, 400, 104],
    hit: (k) => [24, 520 + k * 30, 164, 24],
    hitTo: (k) => [228, 548 + k * 28, 172, 24],
  },
};
const PH = { load: [0, 0.1], chunk: [0.1, 0.26], embed: [0.26, 0.44], store: [0.44, 0.56], retrieve: [0.56, 0.76], gen: [0.76, 0.94] };

function cells(seed) {
  let html = '';
  for (let i = 0; i < 10; i++) {
    const v = hash(seed * 13.7 + i * 3.3) * 2 - 1;
    const c = v >= 0 ? '46,230,214' : '255,95,162';
    html += `<u style="background:rgba(${c},${(0.25 + Math.abs(v) * 0.75).toFixed(2)})"></u>`;
  }
  return html;
}

export function initPipeline(builder) {
  const track = $('#ragTrack'), stage = $('#ragStage'), host = $('#ragCanvas'), cta = $('#ragCta');
  if (!track || !host || env.reduced) return;
  const steps = $$('#ragSteps li');
  const stepsEl = $('#ragSteps');
  let lastStep = -1;

  /* ---- build the stage ---- */
  const pl = h('div', 'pl');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'pl-svg');
  const doc = h('div', 'pl-doc', `<div class="pl-doc__bar">divyesh_resume.pdf</div><div class="pl-doc__lines">${'<i></i>'.repeat(10)}</div><span class="pl-doc__scan"></span>`);
  const docLines = $$('.pl-doc__lines i', doc);
  const scan = $('.pl-doc__scan', doc);
  const chunks = CHUNKS.map((t, i) => h('div', 'pl-chunk', `<i>#${i + 1}</i>${t}`));
  const embed = h('div', 'pl-box pl-embed', '<b>Embedding model</b><span>text → ℝⁿ vector</span>');
  const vecs = CHUNKS.map((_, i) => h('div', 'pl-vec', `<i>v${i + 1}</i>${cells(i + 1)}`));
  const db = h('div', 'pl-db', `<span class="pl-db__top"></span><span class="pl-db__body"></span><span class="pl-db__label">Vector store</span><span class="pl-db__n">0 / 6 vectors</span><span class="pl-db__rows">${CHUNKS.map((_, i) => `<span>v${i + 1}<em></em></span>`).join('')}</span>`);
  const dbN = $('.pl-db__n', db);
  const dbRows = $$('.pl-db__rows > span', db);
  const query = h('div', 'pl-query', '<span class="pl-q"></span>');
  const qText = $('.pl-q', query);
  const qvec = h('div', 'pl-vec pl-vec--q', `<i>q</i>${cells(99)}`);
  const hits = HITS.map((ci, k) => h('div', 'pl-hit', `#${ci + 1} · sim ${SIMS[k]}`));
  const llm = h('div', 'pl-box pl-llm', '<b>LLM</b><span class="pl-dots"><i></i><i></i><i></i></span><span>grounded generation</span>');
  const answer = h('div', 'pl-answer', '<span class="pl-a"></span><span class="pl-src"><i>[2]</i><i>[1]</i></span>');
  const aText = $('.pl-a', answer);
  const src = $('.pl-src', answer);
  pl.append(svg, doc, ...chunks, embed, ...vecs, db, query, qvec, ...hits, llm, answer);
  host.appendChild(pl);

  const space = new StickySpace(stage, track);
  if (builder) builder.registerSpace('rag', space);

  let L = LAYOUT.land, mode = 'land', k = 1, ox = 0, oy = 0, hostX = 0, hostY = 0;
  const paths = [];
  const place = (el, [x, y, w, hh]) => { el.style.width = w + 'px'; el.style.height = hh + 'px'; el._b = [x, y, w, hh]; };
  const mid = (b) => [b[0] + b[2] / 2, b[1] + b[3] / 2];

  const layout = () => {
    const r = host.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    hostX = r.left - sr.left; hostY = r.top - sr.top;
    mode = r.width / Math.max(1, r.height) < 1.15 || r.width < 760 ? 'port' : 'land';
    L = LAYOUT[mode];
    pl.classList.toggle('is-port', mode === 'port');
    k = Math.min(r.width / L.W, r.height / L.H) * 0.97;
    ox = (r.width - L.W * k) / 2; oy = Math.max(0, (r.height - L.H * k) / 2);
    pl.style.width = L.W + 'px'; pl.style.height = L.H + 'px';
    pl.style.transform = `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px) scale(${k.toFixed(4)})`;
    place(doc, L.doc); place(embed, L.embed); place(db, L.db); place(query, L.query); place(qvec, L.qvec); place(llm, L.llm); place(answer, L.answer);
    chunks.forEach((c, i) => place(c, L.chunk(i)));
    vecs.forEach((v, i) => place(v, L.vec(i)));
    hits.forEach((x, i) => place(x, L.hit(i)));
    svg.setAttribute('width', L.W); svg.setAttribute('height', L.H); svg.setAttribute('viewBox', `0 0 ${L.W} ${L.H}`);
    // connectors
    svg.innerHTML = '';
    paths.length = 0;
    const add = (a, b, phase) => {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const dx = (b[0] - a[0]) * 0.5;
      p.setAttribute('d', mode === 'land'
        ? `M${a[0]} ${a[1]} C${a[0] + dx} ${a[1]} ${b[0] - dx} ${b[1]} ${b[0]} ${b[1]}`
        : `M${a[0]} ${a[1]} C${a[0]} ${(a[1] + b[1]) / 2} ${b[0]} ${(a[1] + b[1]) / 2} ${b[0]} ${b[1]}`);
      svg.appendChild(p);
      paths.push({ p, phase });
    };
    const D = L.doc, E = L.embed, B = L.db, Q = L.query, M = L.llm, A = L.answer;
    if (mode === 'land') {
      add([D[0] + D[2], D[1] + D[3] / 2], [L.chunk(0)[0], L.chunk(2)[1] + 50], 'chunk');
      add([L.chunk(2)[0] + L.chunk(2)[2], L.chunk(2)[1] + 25], [E[0], E[1] + E[3] / 2], 'embed');
      add([E[0] + E[2], E[1] + E[3] / 2], [L.vec(2)[0], L.vec(2)[1] + 16], 'embed');
      add([L.vec(2)[0] + L.vec(2)[2], L.vec(2)[1] + 16], [B[0], B[1] + B[3] / 2], 'store');
      add([Q[0] + Q[2] / 2, Q[1] + Q[3]], [B[0] + B[2] / 2, B[1] + 8], 'retrieve');
      add([B[0] + B[2] / 2, B[1] + B[3]], [M[0] + M[2] / 2, M[1]], 'retrieve');
      add([M[0], M[1] + M[3] / 2], [A[0] + A[2], A[1] + A[3] / 2], 'gen');
    } else {
      add([D[0] + D[2] / 2, D[1] + D[3]], [E[0] + 30, E[1]], 'chunk');
      add([L.chunk(5)[0] + 120, L.chunk(5)[1] + 24], [E[0] + E[2] - 30, E[1]], 'embed');
      add([E[0] + E[2] / 2, E[1] + E[3]], [L.vec(2)[0] + 100, L.vec(2)[1]], 'embed');
      add([L.vec(4)[0] + 90, L.vec(4)[1] + 28], [B[0] + B[2] / 2, B[1]], 'store');
      add([Q[0] + Q[2] / 2, Q[1] + Q[3]], [B[0] + B[2], B[1] + 60], 'retrieve');
      add([B[0] + B[2], B[1] + B[3] - 40], [M[0], M[1] + M[3] / 2], 'retrieve');
      add([M[0] + M[2] / 2, M[1] + M[3]], [A[0] + A[2] - 60, A[1]], 'gen');
    }
    last = -1;
  };
  onMeasure(layout, -5);

  /* ---- per-frame state (pure function of p) ---- */
  const tr = (el, x, y, s = 1, o = 1) => {
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${s.toFixed(3)})`;
    el.style.opacity = o.toFixed(3);
  };
  const ph = (name, p) => invLerp(PH[name][0], PH[name][1], p);
  let last = -1, curPoint = [0, 0], curState = '';

  const render = (p) => {
    const pLoad = ph('load', p), pChunk = ph('chunk', p), pEmbed = ph('embed', p), pStore = ph('store', p), pRet = ph('retrieve', p), pGen = ph('gen', p);
    const D = L.doc, E = L.embed, B = L.db;
    let point = mid(D), state = '';

    // document
    tr(doc, D[0], D[1], lerp(0.92, 1, ease.out(clamp(p / 0.05))), clamp(p / 0.04) * (1 - 0.35 * pStore));
    scan.style.transform = `translateY(${(pLoad * (D[3] - 30)).toFixed(1)}px)`;
    scan.style.opacity = pLoad > 0 && pLoad < 1 ? 1 : 0;
    if (pLoad > 0 && pLoad < 1) { point = [D[0] + D[2] * 0.8, D[1] + 40 + pLoad * (D[3] - 60)]; state = 'drag'; }

    // chunks: fly out of the doc, then into the embedder
    let movingChunk = -1, movingVec = -1;
    chunks.forEach((c, i) => {
      const slot = L.chunk(i);
      const ci = ease.inOut(invLerp(i * 0.1, i * 0.1 + 0.5, pChunk));
      const ei = invLerp(i * 0.09, i * 0.09 + 0.45, pEmbed);
      const from = [D[0] + 12, D[1] + 40 + i * 26];
      let x = lerp(from[0], slot[0], ci), y = lerp(from[1], slot[1], ci), s = lerp(0.6, 1, ci), o = ci > 0 ? 1 : 0;
      if (ei > 0) {
        const t = ease.inOut(clamp(ei / 0.5));
        x = lerp(slot[0], E[0] + E[2] / 2 - slot[2] / 2, t); y = lerp(slot[1], E[1] + E[3] / 2 - slot[3] / 2, t);
        s = lerp(1, 0.3, t); o = 1 - clamp((ei - 0.35) / 0.15);
      }
      tr(c, x, y, s, o);
      if (ci > 0 && ci < 1) movingChunk = i;
      if (ei > 0 && ei < 0.5) movingChunk = i;
      docLines[i]?.classList.toggle('is-cut', ci > 0.2);
    });
    if (pChunk > 0 && pChunk < 1 && movingChunk >= 0) { const b = chunks[movingChunk]._b; point = [lerp(D[0] + 30, b[0] + b[2] * 0.85, 0.5), b[1] + b[3]]; state = 'drag'; }

    // vectors: emerge from the embedder, then sink into the DB
    let stored = 0;
    vecs.forEach((v, i) => {
      const slot = L.vec(i);
      const ei = invLerp(i * 0.09, i * 0.09 + 0.45, pEmbed);
      const si = invLerp(i * 0.08, i * 0.08 + 0.5, pStore);
      const t = ease.inOut(clamp((ei - 0.5) / 0.5));
      let x = lerp(E[0] + E[2] / 2 - slot[2] / 2, slot[0], t), y = lerp(E[1] + E[3] / 2 - slot[3] / 2, slot[1], t);
      let s = lerp(0.4, 1, t), o = ei > 0.5 ? 1 : 0;
      if (si > 0) {
        const u = ease.inOut(si);
        x = lerp(slot[0], B[0] + B[2] / 2 - slot[2] / 2, u); y = lerp(slot[1], B[1] + B[3] * 0.45, u);
        s = lerp(1, 0.4, u); o = 1 - clamp((si - 0.75) / 0.25);
      }
      if (si >= 0.95) stored++;
      tr(v, x, y, s, o);
      if (ei > 0.5 && ei < 1) movingVec = i;
    });
    embed.classList.toggle('is-hot', pEmbed > 0 && pEmbed < 1);
    if (pEmbed > 0 && pEmbed < 1) { point = [E[0] + E[2] * 0.75, E[1] + E[3] * 0.8]; state = movingVec >= 0 ? 'drag' : ''; }

    // DB
    const nodeO = clamp(p / 0.04);
    tr(embed, E[0], E[1], 1, nodeO);
    tr(db, B[0], B[1], 1, nodeO);
    dbRows.forEach((row, i) => row.classList.toggle('is-in', i < stored));
    if (dbN._v !== stored) { dbN._v = stored; dbN.textContent = `${stored} / 6 vectors`; }
    if (pStore > 0 && pStore < 1) { point = [B[0] + B[2] * 0.5, B[1] + 20]; state = 'click'; }

    // retrieve: query typed, embedded, matched
    const qShow = clamp(pRet / 0.06);
    tr(query, L.query[0], L.query[1] + (1 - qShow) * 10, 1, qShow);
    const qLen = Math.round(QUESTION.length * ease.out(invLerp(0.04, 0.34, pRet)));
    if (qText._n !== qLen) { qText._n = qLen; qText.textContent = QUESTION.slice(0, qLen); }
    const qv = invLerp(0.38, 0.46, pRet), qm = ease.inOut(invLerp(0.46, 0.62, pRet));
    tr(qvec, lerp(L.qvec[0], B[0] + B[2] / 2 - L.qvec[2] / 2, qm), lerp(L.qvec[1], B[1] + 40, qm), lerp(1, 0.5, qm), qv * (1 - clamp((qm - 0.7) / 0.3)));
    const matched = pRet >= 0.62;
    db.classList.toggle('is-hot', pRet > 0.45 && pRet < 0.8);
    dbRows.forEach((row, i) => {
      const hi = HITS.indexOf(i);
      const on = matched && hi >= 0;
      row.classList.toggle('is-hit', on);
      const em = row.lastChild;
      const txt = on ? SIMS[hi] : '';
      if (em.textContent !== txt) em.textContent = txt;
    });
    hits.forEach((x, kk) => {
      const a = L.hit(kk), b = L.hitTo(kk);
      const t = ease.inOut(invLerp(0.72 + kk * 0.06, 0.92 + kk * 0.04, pRet));
      const o = invLerp(0.66, 0.72, pRet) * (1 - clamp((pGen - 0.15) / 0.1));
      tr(x, lerp(a[0], b[0], t), lerp(a[1], b[1], t), 1, o);
    });
    let abs = null;
    if (pRet > 0.04 && pRet < 0.36) { abs = caretAt(qText); state = 'typing'; }
    else if (pRet >= 0.36 && pRet < 1) { point = [B[0] + B[2] * 0.7, B[1] + B[3] * 0.55]; state = pRet < 0.62 ? 'drag' : ''; }

    // generate
    llm.classList.toggle('is-hot', pGen > 0 && pGen < 0.95);
    tr(llm, L.llm[0], L.llm[1], 1, nodeO);
    const aShow = clamp((pGen - 0.04) / 0.06);
    tr(answer, L.answer[0], L.answer[1] + (1 - aShow) * 12, 1, aShow);
    const aLen = Math.round(ANSWER.length * invLerp(0.1, 0.9, pGen));
    if (aText._n !== aLen) { aText._n = aLen; aText.textContent = ANSWER.slice(0, aLen); }
    src.classList.toggle('is-on', pGen >= 0.92);
    if (pGen > 0.1 && pGen < 0.95) { abs = caretAt(aText); state = 'typing'; }

    // connectors flow during their phase
    for (const { p: path, phase } of paths) {
      const v = ph(phase, p);
      path.classList.toggle('is-flow', v > 0 && v < 1);
      path.style.opacity = p >= PH[phase][0] ? 1 : 0.25;
    }

    // step rail
    const names = Object.keys(PH);
    let activeStep = -1;
    steps.forEach((li, i) => {
      const v = ph(names[i], p);
      const on = (v > 0 && v < 1) || (i === names.length - 1 && v >= 1);
      li.classList.toggle('is-on', on);
      if (on) activeStep = i;
      li.style.setProperty('--sp', v.toFixed(3));
    });
    // keep the active step visible when the rail scrolls horizontally (small screens)
    if (activeStep >= 0 && activeStep !== lastStep && stepsEl && stepsEl.scrollWidth > stepsEl.clientWidth + 4) {
      lastStep = activeStep;
      const li = steps[activeStep];
      stepsEl.scrollTo({ left: Math.max(0, li.offsetLeft - (stepsEl.clientWidth - li.offsetWidth) / 2), behavior: env.reduced ? 'auto' : 'smooth' });
    }
    cta?.classList.toggle('is-on', p >= 0.95);
    curPoint = abs || [hostX + ox + point[0] * k, hostY + oy + point[1] * k];
    curState = state;
  };

  /** Real caret position (end of the typed text node), in stage-local coordinates. */
  const caretAt = (textEl) => {
    const top = space.top(scroll.y);
    const node = textEl.firstChild;
    let r;
    if (node && node.length) {
      const rg = document.createRange();
      rg.setStart(node, node.length); rg.setEnd(node, node.length);
      const rects = rg.getClientRects();
      r = rects[rects.length - 1] || rg.getBoundingClientRect();
    } else {
      r = textEl.getBoundingClientRect();
    }
    curCaretH = Math.max(12, r.height || 16);
    return [r.right - space.L + 1, r.bottom - top];
  };
  let curCaretH = 16;

  onFrame(() => {
    const p = space.progress(scroll.sy);
    if (Math.abs(p - last) < 0.0002) return;
    last = p;
    render(p);
  }, 6);

  /* ---- Agent·Code narrates the pipeline with its cursor ---- */
  if (builder) {
    const task = builder.addCustom({
      el: stage, cursor: 'cd', label: 'rag_pipeline', verb: 'indexing', space,
      timing: () => [space.at(0.005), space.at(0.97)],
      point: () => { if (task) task.caretH = curCaretH; return curPoint; },
      state: () => curState,
    });
    builder.addCustom({
      el: stage, cursor: 'dt', label: 'vector_store', verb: 'querying', space,
      timing: () => [space.at(PH.store[0]), space.at(PH.retrieve[1])],
      point: (pp) => {
        const B = L.db; const t = pp * Math.PI * 3;
        return [hostX + ox + (B[0] + B[2] * (0.5 + Math.cos(t) * 0.3)) * k, hostY + oy + (B[1] + B[3] * (0.62 + Math.sin(t) * 0.18)) * k];
      },
    });
  }
}
