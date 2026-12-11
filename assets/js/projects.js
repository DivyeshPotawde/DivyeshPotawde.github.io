// projects.js — the "model zoo": a pinned horizontal rail on large screens
// (vertical scroll maps 1:1 to sideways travel), a plain grid on small ones.
import { clamp, env, scroll, onFrame, onMeasure, $, $$ } from './core.js';
import { TrackSpace } from './build.js';

export function initProjects(builder) {
  const section = $('#projects');
  const track = $('#zooTrack');
  const stage = $('#zooStage');
  const rail = $('#zooRail');
  if (!section || !track || !rail) return null;
  const bar = $('#zooBar');
  const count = $('#zooCount');
  const cards = $$('.proj', rail).filter((c) => !c.classList.contains('proj--more'));
  const space = new TrackSpace(stage, track, rail);
  if (builder) builder.registerSpace('zoo', space);

  const wants = () => !env.reduced && env.vw >= 900 && env.vh >= 560;

  const measure = () => {
    const on = wants();
    section.classList.toggle('is-h', on);
    space.enabled = on;
    if (!on) {
      track.style.height = '';
      rail.style.transform = '';
      space.curTx = 0;
      return;
    }
    // natural size first, then the pinned length: 1px of scroll = 1px of travel
    rail.style.transform = 'translate3d(0,0,0)';
    space.curTx = 0;
    const dist = Math.max(0, rail.scrollWidth - stage.clientWidth);
    space.dist = dist;
    track.style.height = `${Math.round(dist + window.innerHeight)}px`;
  };
  onMeasure(measure, -10);

  let lastTx = -1, lastIdx = -1;
  onFrame(() => {
    if (!space.enabled) return;
    const tx = space.tx(scroll);
    if (Math.abs(tx - lastTx) > 0.05) {
      lastTx = tx;
      space.curTx = tx;
      rail.style.transform = `translate3d(${(-tx).toFixed(2)}px,0,0)`;
      const p = space.dist ? tx / space.dist : 0;
      if (bar) bar.style.transform = `scaleX(${p.toFixed(4)})`;
      const idx = clamp(Math.round(p * (cards.length - 1)), 0, cards.length - 1);
      if (idx !== lastIdx && count) { lastIdx = idx; count.textContent = `${String(idx + 1).padStart(2, '0')} / ${String(cards.length).padStart(2, '0')}`; }
    }
  }, 5);
  return space;
}
