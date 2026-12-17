# Divyesh Potawde — live-built portfolio

**Live:** https://divyeshpotawde.github.io/

![Preview](assets/og.png)

A scroll-driven developer portfolio for an AI/ML engineer. When the page opens, two multiplayer cursors
(**Divyesh** and **Agent·Code**) build the site in front of you. They draw frames, type headings and code and
roll counters, then fade out when idle. Everything after the hero is scrubbed by your scroll, frame by frame,
stops the moment you stop, and reverses when you scroll back up. The hero's **Resume** button opens the PDF.

## Highlights

- **Live-build engine** (`assets/js/build.js`): every `data-b` element is a task whose look is a pure function of
  progress `p ∈ [0, 1]` (type, code, words, seq, draw, drop, count). Cursors are scheduled across tasks,
  stay glued to scrolling content and flip their name tags near screen edges. One `PACE` constant sets how much
  scroll each build takes.
- **Neural-network hero**: a live forward pass on canvas. Your pointer fires neurons, and the name reacts with
  variable-font proximity (`wght`/`wdth` axes of Bricolage Grotesque).
- **Skills in embedding space**: a 3D point cloud that "trains" from noise into clusters as you scroll. The camera
  follows whichever category card is centred. Drag to rotate, hover to see nearest neighbours.
- **Training-log timeline**: train/val loss curves draw themselves, and each checkpoint lines up with a role.
- **Model zoo**: a pinned horizontal rail of projects with code typed live (falls back to a grid on small screens).
- **RAG pipeline scene**: Load → Chunk → Embed → Store → Retrieve → Generate, indexing the resume itself.
- **Ask my resume**: an in-browser BM25 retriever with query expansion, cited sources and term highlighting
  through the CSS Custom Highlight API. No server and no API keys.
- **Modern platform features**: native CSS scroll-driven animations (Baseline since Oct 2026), View Transitions
  for the circular dark/light reveal, `@starting-style`, `field-sizing`, `text-box` trim, `<dialog>` command
  palette (`/` or `Ctrl/⌘ K`).
- **Responsive, accessible and light**: no frameworks and no build step. HTML, CSS and JS come to about 73 KB gzipped.
  `prefers-reduced-motion` gets a calm static page. All content is real HTML for SEO and screen readers, plus
  JSON-LD and [`llms.txt`](llms.txt).

## Run locally

Any static server works:

```bash
npx serve .
# or
python -m http.server 8080
```

## Structure

```
index.html            content (all text lives here)
assets/css/main.css   themes, layout, build states
assets/js/
  core.js             math, rAF loop, scroll/mouse state, text splitting
  build.js            tasks, spaces, cursor scheduler (the live-build engine)
  hero.js neural.js   hero name effects + neural canvas
  embedding.js        3D skills embedding space
  loss.js             experience loss chart
  projects.js         horizontal model zoo
  pipeline.js         RAG pipeline scene
  chat.js             BM25 "Ask my resume"
  github.js           live repo refresh (GitHub API, cached)
  ui.js               theme, nav, command palette, HUD, rulers, marquee
  main.js             boot sequence
```

## Editing content

Text, projects and links are plain HTML in `index.html`. The chatbot's knowledge base is the `KB` array at the
top of `assets/js/chat.js`.

© 2026 Divyesh Potawde
