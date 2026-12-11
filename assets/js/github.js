// github.js — refreshes the static repo snapshot with live data from the GitHub API
// (cached for an hour) and keeps "updated x ago" labels honest.
import { esc, $, $$, requestMeasure } from './core.js';

const USER = 'DivyeshPotawde';
const KEY = 'dp-gh-v1';
const TTL = 60 * 60 * 1000;
const LANG = { Python: '#3572A5', 'Jupyter Notebook': '#DA5B0B', JavaScript: '#f1e05a', TypeScript: '#3178c6', HTML: '#e34c26', CSS: '#563d7c' };

const rel = (iso) => {
  const d = new Date(iso), s = (Date.now() - d.getTime()) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)}d ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

async function load() {
  try {
    const c = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (c && Date.now() - c.t < TTL) return c;
  } catch (e) { /* ignore */ }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const [u, r] = await Promise.all([
      fetch(`https://api.github.com/users/${USER}`, { signal: ctrl.signal, headers: { Accept: 'application/vnd.github+json' } }),
      fetch(`https://api.github.com/users/${USER}/repos?per_page=100&sort=pushed`, { signal: ctrl.signal, headers: { Accept: 'application/vnd.github+json' } }),
    ]);
    if (!u.ok || !r.ok) return null;
    const data = { t: Date.now(), user: await u.json(), repos: await r.json() };
    try { sessionStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
    return data;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function initGitHub(builder) {
  const grid = $('#repos');
  if (!grid) return;
  const meta = $('#ghMeta');
  const refreshTimes = () => $$('time', grid).forEach((t) => { const v = rel(t.getAttribute('datetime')); if (v) t.textContent = v; });
  refreshTimes();

  load().then((data) => {
    if (!data || !Array.isArray(data.repos)) return;
    const repos = data.repos.filter((r) => !r.fork && r.name.toLowerCase() !== USER.toLowerCase());
    let added = false;
    repos.forEach((r) => {
      let card = grid.querySelector(`[data-repo="${CSS.escape(r.name)}"]`);
      if (!card) {
        card = document.createElement('a');
        card.className = 'repo surface tilt';
        card.dataset.repo = r.name;
        card.dataset.b = 'draw';
        card.dataset.c = 'ds';
        card.href = r.html_url; card.target = '_blank'; card.rel = 'noopener';
        card.innerHTML = '<span class="repo__name"></span><span class="repo__desc"></span><span class="repo__meta"><i class="lang"></i><span class="repo__lang"></span><time></time></span>';
        grid.appendChild(card);
        added = true;
        if (builder) builder.add(card);
      }
      card.querySelector('.repo__name').textContent = r.name;
      if (r.description) card.querySelector('.repo__desc').textContent = r.description;
      const t = card.querySelector('time');
      t.setAttribute('datetime', r.pushed_at);
      const langEl = card.querySelector('.repo__lang');
      if (langEl) langEl.textContent = r.language || 'Code';
      const dot = card.querySelector('.lang');
      if (dot) dot.style.setProperty('--lc', LANG[r.language] || '#8b8aa3');
      if (r.stargazers_count > 0 && !card.querySelector('.repo__stars')) {
        const s = document.createElement('span');
        s.className = 'repo__stars';
        s.textContent = `★ ${r.stargazers_count}`;
        card.querySelector('.repo__meta').insertBefore(s, t);
      }
    });
    // order by most recent push
    const order = repos.map((r) => r.name);
    $$('.repo', grid).sort((a, b) => order.indexOf(a.dataset.repo) - order.indexOf(b.dataset.repo)).forEach((c) => grid.appendChild(c));
    refreshTimes();
    if (meta && repos[0] && !meta.querySelector('.wd')) {
      meta.textContent = `${repos.length} repositories pulled live from the GitHub API — last push ${rel(repos[0].pushed_at)}.`;
    }
    requestMeasure(added ? 50 : 120);
  });
}
