// chat.js — "Ask my resume": a tiny retrieval model that runs in the browser.
// BM25 over hand-written chunks of the resume + GitHub, with query expansion,
// streamed answers, cited sources and CSS Custom Highlight API term highlighting.
import { env, esc, $, $$ } from './core.js';

const RESUME_URL = 'https://drive.google.com/file/d/1TM0UyiE7KHj-lM_VbQDxD5SFLcdRvyt5/view';

const KB = [
  { id: 'summary', title: 'Summary', tags: 'about who profile overview introduction background engineer', text: 'Divyesh Potawde is an AI & Data Science graduate (B.E., University of Mumbai, CGPA 8.96/10) based in Fort, Mumbai. He builds LLM-powered applications, RAG systems, ML models and Python backend APIs with LangChain, LangGraph, Hugging Face and FastAPI.' },
  { id: 'role-now', title: 'Current role', tags: 'current job role intern internship work working company employer gray matrix present position', text: 'He is currently an AI/ML Intern at Gray Matrix Solutions Pvt. Ltd. (Oct 2026 – present), building LangChain apps for summarisation, classification, structured extraction and conversational AI, RAG chatbots over YouTube transcripts and PDFs, LoRA fine-tuning with Hugging Face Transformers, and FastAPI + MongoDB REST APIs tested with pytest and Postman.' },
  { id: 'techdata', title: 'TechData Solutions', tags: 'experience training program machine learning techdata 2025 previous job', text: 'From Jul to Nov 2025 he completed the Machine Learning Training Program at TechData Solutions: data preprocessing, EDA and ML model building, interactive Power BI dashboards, and team projects applying data science and analytics.' },
  { id: 'smartmind', title: 'Smart Mind Trading', tags: 'experience research analyst analytics trading stocks finance startup equity market 2020 2024 previous job part-time', text: 'From Dec 2020 to Dec 2024 he worked part-time as a Research & Data Analytics Associate at Smart Mind Trading, a startup: fundamental and technical analysis of listed companies, Excel analysis of market datasets, Power BI dashboards and equity research reports.' },
  { id: 'education', title: 'Education', tags: 'education degree college university study studied cgpa gpa grades marks sgpa rank engineering school hsc ssc qualification academic', text: 'He holds a B.E. in Artificial Intelligence & Data Science from the University of Mumbai (AC Patil College of Engineering, 2022–2026) with a CGPA of 8.96/10, including a perfect 10 SGPA and 1st rank in college in the third-year exams. HSC from KC College, Mumbai (2022); SSC from The Blossoms School (2020, 91.8%).' },
  { id: 'skills-genai', title: 'Generative AI skills', tags: 'skills genai generative llm langchain langgraph lcel rag embeddings chunking vector retrievers gemini groq prompt', text: 'Generative AI: LangChain (LCEL), LangGraph, RAG, embeddings, text chunking, vector stores, retrievers, structured output with Pydantic, and Google Gemini and Groq LLMs.' },
  { id: 'skills-ml', title: 'ML & NLP skills', tags: 'skills machine learning ml nlp hugging face transformers distilbert lora qlora fine-tuning sentiment classification tfidf scikit regression', text: 'Machine learning & NLP: scikit-learn, Hugging Face Transformers, DistilBERT, LoRA/QLoRA fine-tuning, sentiment analysis, text classification, TF-IDF baselines, regression and feature engineering.' },
  { id: 'skills-backend', title: 'Backend skills', tags: 'skills backend api apis fastapi pydantic rest jwt auth authentication rbac docker streamlit pytest postman server', text: 'Backend: FastAPI, Pydantic, REST APIs, JWT authentication and role-based access control, Docker, Streamlit, and API testing with pytest and Postman.' },
  { id: 'skills-db', title: 'Database skills', tags: 'skills database databases db mongodb pymongo atlas mysql oracle sql redis chromadb faiss neo4j vector store storage', text: 'Databases: MongoDB (PyMongo, aggregation pipelines, Atlas Vector Search), MySQL, Oracle SQL and Redis, plus vector stores ChromaDB and FAISS. He is also a Neo4j Certified Professional.' },
  { id: 'skills-data', title: 'Data analytics skills', tags: 'skills data analytics analysis pandas numpy matplotlib eda power bi excel dashboards visualization', text: 'Data analytics: Pandas, NumPy, Matplotlib, EDA, Power BI and Excel — four years of turning market data into dashboards and reports.' },
  { id: 'skills-lang', title: 'Languages & tools', tags: 'skills programming languages python sql c tools git github vscode colab postman', text: 'Programming languages: Python (primary), SQL and C (basics). Tools: Git, GitHub, VS Code, Google Colab, Postman, pytest and Oracle SQL Developer.' },
  { id: 'p-langgraph', title: 'LangGraph Support Agent', tags: 'project projects langgraph agent agents customer support routing grader human loop hitl faiss tavily sqlite streamlit groq', text: 'LangGraph Customer Support Agent: routes each question to RAG, web search or a direct answer, runs a grader-driven retry loop (max 2 rewrites), and pauses for human-in-the-loop approval via interrupt() before any SQLite write. Built with LangGraph, Groq, FAISS, Tavily, SQLite and Streamlit.', link: 'https://github.com/DivyeshPotawde/langgraph-customer-support-agent' },
  { id: 'p-docrag', title: 'Document Intelligence RAG', tags: 'project projects rag pdf document documents citations fastapi mongodb atlas vector search gemini embeddings groq streamlit retrieval', text: 'Document Intelligence RAG: upload PDFs, ask questions and get grounded answers with page-level citations. PyMuPDF extraction, LangChain chunking, Gemini embeddings, MongoDB Atlas Vector Search and Groq generation behind a FastAPI backend with a Streamlit UI.', link: 'https://github.com/DivyeshPotawde/Document-Intelligence-RAG' },
  { id: 'p-ytrag', title: 'YouTube Transcript RAG Chatbot', tags: 'project projects rag youtube video transcript chatbot chromadb langchain streamlit retrieval', text: 'YouTube Transcript RAG Chatbot: extracts a video transcript, cleans and chunks it, stores embeddings in ChromaDB and answers questions with context-aware retrieval and an LLM, in a Streamlit app.', link: 'https://github.com/DivyeshPotawde/rag-youtube-chatbot' },
  { id: 'p-email', title: 'LangChain Email Intelligence', tags: 'project projects langchain lcel email emails summarise summarize classify rewrite extraction pydantic gemini groq structured', text: 'LangChain Email Intelligence: three LCEL chains (summarise, classify, rewrite), typed field extraction from 40 emails with with_structured_output and Pydantic, and a Gemini-vs-Groq comparison by swapping one config variable.', link: 'https://github.com/DivyeshPotawde/langchain-email-intelligence' },
  { id: 'p-sentiment', title: 'SentimentAI (LoRA)', tags: 'project projects sentiment sentimentai lora distilbert fine-tuning finetuning hugging face yelp classifier nlp model', text: 'SentimentAI: a sentiment classifier fine-tuned from DistilBERT with LoRA on the Yelp Reviews dataset, with text preprocessing and evaluation; the trained model is published on Hugging Face.' },
  { id: 'p-ratelimit', title: 'API Rate Limiting System', tags: 'project projects api rate limiting limiter throttling fastapi redis backend requests', text: 'API Rate Limiting System: a FastAPI + Redis service that tracks incoming requests per client and throttles excessive traffic to keep the API reliable.' },
  { id: 'p-techfarm', title: 'TechFarm Nexus', tags: 'project projects techfarm agriculture farming crop fertilizer plant disease detection mysql research icatm aavishkar paper', text: 'TechFarm Nexus: an AI-integrated agricultural platform with crop recommendations, fertilizer suggestions and plant-disease detection, backed by MySQL. Published at ICATM 2024 and an Aavishkar semi-finalist in 2023 and 2024.' },
  { id: 'p-library', title: 'SQL Library Management System', tags: 'project projects sql mysql library dbms database joins subqueries crud', text: 'SQL-Based Library Management System: a relational MySQL database for books, members and borrowing transactions, using joins, subqueries, constraints and CRUD operations.' },
  { id: 'p-fastapi', title: 'FastAPI · MongoDB · Auth', tags: 'project projects fastapi mongodb crud jwt authentication authorization rbac docker testing', text: 'FastAPI-MongoDB-CRUD-Authentication: REST APIs, MongoDB CRUD, JWT authentication, role-based authorization, validation, testing and Docker deployment.', link: 'https://github.com/DivyeshPotawde/FastAPI-MongoDB-CRUD-Authentication' },
  { id: 'p-nlphf', title: 'NLP with Hugging Face', tags: 'project projects nlp hugging face tokenizer bert gpt-2 t5 semantic search spam multilingual embeddings', text: 'NLP-Hugging-Face: tokenizer comparison (BERT, GPT-2, T5), semantic search, SMS spam classification and multilingual embeddings with Hugging Face and scikit-learn.', link: 'https://github.com/DivyeshPotawde/NLP-Hugging-Face' },
  { id: 'p-finetune', title: 'FineTuning-NLP', tags: 'project projects fine-tuning finetuning nlp tweeteval sentiment tfidf logistic regression evaluation macro-f1 error analysis', text: 'FineTuning-NLP: leakage-free dataset preparation, a reusable evaluation harness (accuracy, macro-F1, confusion matrix) and error analysis on TweetEval sentiment with a TF-IDF + logistic-regression baseline, plus LoRA/QLoRA concepts.', link: 'https://github.com/DivyeshPotawde/FineTuning-NLP' },
  { id: 'p-mongo', title: 'MongoDB schema design', tags: 'project projects mongodb schema design aggregation pymongo indexing validation backup', text: 'MongoDB-Schema-Design-Aggregation: document modelling, schema design, PyMongo CRUD, query operators, indexing, aggregation pipelines, validation and backup/restore in Python.', link: 'https://github.com/DivyeshPotawde/MongoDB-Schema-Design-Aggregation' },
  { id: 'research', title: 'Research', tags: 'research paper papers publication publications published journal conference icatm papernova swasthya sathi', text: 'Research publications: TechFarm Nexus (ICATM 2024) and Swasthya Sathi AI (PaperNova International Journal, 2026).' },
  { id: 'awards', title: 'Achievements', tags: 'achievements awards hackathon hackathons innovathon hackup winner runner-up organiser leadership aavishkar qspiders rank', text: 'Achievements: runner-up at Innovathon 2025 (Data Science track, 24-hour hackathon); co-lead organiser of HackUp 2026 with 200+ participants; Aavishkar semi-finalist in 2023 and 2024; 1st rank in college with a 10 SGPA; selected for the on-campus QSpiders CSR IT Training Program.' },
  { id: 'certs', title: 'Certifications', tags: 'certifications certificates certified courses infosys springboard deep learning python full stack neo4j ethical hacker cseh anudip', text: 'Certifications: Deep Learning for Developers (Infosys Springboard), Python Full Stack, Neo4j Certified Professional (Graph Database Fundamentals), Certified Ethical Hacker (CSEH + PRO), and Data Analytics & Visualization (Anudip Foundation, grade A1).' },
  { id: 'soft', title: 'Soft skills', tags: 'soft skills communication leadership teamwork team problem solving critical thinking adaptability learning', text: 'Soft skills: effective communication, leadership and team collaboration, problem-solving and critical thinking, analytical thinking, decision-making, adaptability and research & learning agility.' },
  { id: 'contact', title: 'Contact', tags: 'contact email mail reach hire linkedin github connect message touch location mumbai where', text: 'Reach Divyesh at divyeshpotawde45@gmail.com, on LinkedIn (linkedin.com/in/divyeshpotawde) or GitHub (github.com/DivyeshPotawde). He is based in Fort, Mumbai, India.' },
  { id: 'resume', title: 'Resume', tags: 'resume cv pdf download view document file copy full printable', text: 'His full resume is a PDF on Google Drive. Open it with the Resume button at the top of this site, or with the link below.' },
  { id: 'open', title: 'Availability', tags: 'available availability hire hiring open roles opportunities job looking relocate full-time freelance', text: 'He is open to AI/ML, GenAI, data and Python backend opportunities. The fastest way to start a conversation is email: divyeshpotawde45@gmail.com.' },
  { id: 'site', title: 'This website', tags: 'website site portfolio built how made cursors framework bm25 this', text: 'This portfolio is hand-written in vanilla HTML, CSS and JavaScript with no frameworks: a scroll-scrubbed build engine drives the multiplayer cursors, and this chat is a BM25 retriever running entirely in your browser.' },
];

const STOP = new Set('a an the and or of to in on for with at by from is are was were be been am do does did has have had i me my you your he his him she her it its they them their this that these those what which who whom whose when where why how can could would should will shall may might about tell show give any some much many more most also please know like does did there here into than then just get got as if so not no yes ok okay'.split(' '));
const SYN = {
  job: ['role', 'experience', 'work'], work: ['experience', 'role'], working: ['current', 'role'], currently: ['current'], now: ['current'],
  company: ['employer', 'current'], gpa: ['cgpa'], grades: ['cgpa', 'sgpa'], marks: ['cgpa', 'education'], college: ['education', 'university'],
  degree: ['education'], study: ['education'], studied: ['education'], llm: ['langchain', 'rag', 'genai'], llms: ['langchain', 'rag', 'genai'],
  ai: ['genai', 'ml'], genai: ['langchain', 'rag'], paper: ['research', 'publication'], papers: ['research', 'publication'], publish: ['published', 'research'],
  published: ['research', 'publication'], db: ['database'], databases: ['database'], hire: ['contact', 'available'], email: ['contact', 'mail'],
  reach: ['contact'], phone: ['contact'], linkedin: ['contact'], awards: ['achievements'], won: ['achievements', 'runner-up'], hackathon: ['achievements'],
  certificate: ['certifications'], certified: ['certifications'], skill: ['skills'], stack: ['skills'], tech: ['skills'], tools: ['skills'],
  projects: ['project'], built: ['project'], build: ['project'], made: ['project'], agent: ['langgraph'], agents: ['langgraph'], chatbot: ['rag'],
  finetune: ['fine-tuning', 'lora'], finetuning: ['fine-tuning', 'lora'], python: ['skills'], location: ['contact', 'mumbai'], live: ['contact', 'mumbai'],
};
/** Tiny suffix stemmer — consistent for singular/plural and simple verb forms. */
const stem = (w) => {
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('sses')) return w.slice(0, -2);
  if (/(ch|sh|x|z)es$/.test(w)) return w.slice(0, -2);
  if (w.length === 4 && w.endsWith('is')) return w.slice(0, -1); // apis → api
  if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  return w;
};
const tokenize = (s) => (s.toLowerCase().match(/[a-z0-9][a-z0-9+.#-]*/g) || [])
  .map((w) => w.replace(/[.\-]+$/, '')).filter((w) => w && !STOP.has(w));

// ---- index ----
const K1 = 1.4, B = 0.72;
const docs = KB.map((d) => {
  const toks = [...tokenize(d.title), ...tokenize(d.title), ...tokenize(d.tags), ...tokenize(d.text)].map(stem);
  const tf = new Map();
  toks.forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
  return { ...d, tf, len: toks.length };
});
const avgLen = docs.reduce((a, d) => a + d.len, 0) / docs.length;
const df = new Map();
docs.forEach((d) => d.tf.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1)));
const idf = (t) => { const n = df.get(t) || 0; return Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)); };

function search(q, k = 3) {
  const base = tokenize(q);
  const terms = new Map();
  base.forEach((w) => { terms.set(stem(w), 1); (SYN[w] || []).forEach((s) => { const st = stem(s); if (!terms.has(st)) terms.set(st, 0.55); }); });
  const scored = docs.map((d) => {
    let s = 0;
    terms.forEach((wt, t) => {
      const f = d.tf.get(t);
      if (!f) return;
      s += wt * idf(t) * (f * (K1 + 1)) / (f + K1 * (1 - B + B * d.len / avgLen));
    });
    return { d, s };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  return { hits: scored.slice(0, k), terms: base };
}

export function initChat() {
  const form = $('#chatForm'), input = $('#chatInput'), log = $('#chatLog');
  if (!form || !input || !log) return;
  let busy = false;
  const status = $('#chatStatus');
  if (status) status.lastChild.textContent = ` model loaded · bm25 · ${KB.length} chunks`;

  const scrollDown = () => { log.scrollTop = log.scrollHeight; };
  const addMsg = (cls, html) => {
    const m = document.createElement('div');
    m.className = `msg ${cls}`;
    m.innerHTML = html;
    log.appendChild(m);
    scrollDown();
    return m;
  };

  const highlight = (root, words) => {
    const stems = new Set(words.map(stem).filter((w) => w.length > 1));
    if (!stems.size) return;
    const ranges = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const re = /[A-Za-z0-9][A-Za-z0-9+.#-]*/g;
      let m;
      while ((m = re.exec(node.nodeValue))) {
        const w = m[0].toLowerCase().replace(/[.\-]+$/, '');
        if (stems.has(stem(w))) {
          const r = new Range();
          r.setStart(node, m.index);
          r.setEnd(node, m.index + w.length);
          ranges.push(r);
        }
      }
    }
    if (!ranges.length) return;
    if (window.CSS && CSS.highlights && window.Highlight) {
      const prev = CSS.highlights.get('rag-hit');
      const hl = prev || new Highlight();
      ranges.forEach((r) => hl.add(r));
      CSS.highlights.set('rag-hit', hl);
    } else {
      ranges.reverse().forEach((r) => { const mk = document.createElement('mark'); mk.className = 'hit'; try { r.surroundContents(mk); } catch (e) { /* skip */ } });
    }
  };

  const stream = (el, text) => new Promise((resolve) => {
    if (env.reduced) { el.textContent = text; resolve(); return; }
    const words = text.split(/(\s+)/);
    let i = 0;
    const step = () => {
      i += 2;
      el.textContent = words.slice(0, i).join('');
      scrollDown();
      if (i < words.length) setTimeout(step, 18 + Math.random() * 26);
      else resolve();
    };
    step();
  });

  const linkify = (p, d) => {
    if (d.link) {
      const a = document.createElement('a');
      a.href = d.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open repo ↗';
      p.append(' ', a);
    }
    if (d.id === 'contact' || d.id === 'open') {
      const a = document.createElement('a');
      a.href = 'mailto:divyeshpotawde45@gmail.com'; a.textContent = 'Email him ↗';
      p.append(' ', a);
    }
    if (d.id === 'resume') {
      const a = document.createElement('a');
      a.href = RESUME_URL; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open resume (PDF) ↗';
      p.append(' ', a);
    }
  };

  const answer = async (q) => {
    if (busy) return;
    const clean = q.trim().slice(0, 240);
    if (!clean) return;
    busy = true;
    addMsg('msg--me', `<p>${esc(clean)}</p>`);
    const thinking = addMsg('msg--bot', '<span class="typing-dots" aria-label="thinking"><i></i><i></i><i></i></span>');
    const t0 = performance.now();
    let hits, terms;
    if (/^(hi|hey|hello|yo|hola|namaste)\b/i.test(clean) && clean.split(/\s+/).length <= 3) {
      hits = []; terms = [];
    } else {
      ({ hits, terms } = search(clean, 3));
    }
    const ms = (performance.now() - t0).toFixed(2);
    await new Promise((r) => setTimeout(r, env.reduced ? 0 : 380));
    thinking.innerHTML = '';
    const p = document.createElement('p');
    thinking.appendChild(p);
    let text;
    if (!terms.length && !hits.length) {
      text = "Hi! Ask me anything about Divyesh — try \"What's he working on now?\", \"Show me RAG projects\" or \"Which databases does he use?\"";
    } else if (!hits.length || hits[0].s < 1.6) {
      text = "That isn't in my context window. I only know Divyesh's resume and GitHub — try asking about his projects, skills, experience, research or contact details.";
      hits = [];
    } else {
      const top = hits[0];
      text = top.d.text;
      const second = hits[1];
      if (second && second.s > top.s * 0.72 && second.d.id.startsWith('p-') && top.d.id.startsWith('p-')) text += ` Also: ${second.d.text}`;
    }
    await stream(p, text);
    if (hits.length) {
      linkify(p, hits[0].d);
      highlight(p, terms);
      const max = hits[0].s;
      const srcs = document.createElement('div');
      srcs.className = 'msg__src';
      srcs.innerHTML = hits.map((x, i) => `<span>[${i + 1}] ${esc(x.d.title)} <b>${(x.s / max).toFixed(2)}</b></span>`).join('');
      thinking.appendChild(srcs);
      const meta = document.createElement('p');
      meta.className = 'msg__meta';
      meta.textContent = `retrieved k=${hits.length} of ${KB.length} chunks · ${ms} ms · bm25`;
      thinking.appendChild(meta);
    }
    scrollDown();
    busy = false;
  };

  form.addEventListener('submit', (e) => { e.preventDefault(); const q = input.value; input.value = ''; answer(q); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  $$('#chatChips button').forEach((b) => b.addEventListener('click', () => answer(b.textContent)));
}

export const __test = { search, tokenize };
