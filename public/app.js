/* Minevra Translate Web — Step 4 Complete App Logic */

const state = {
  mode: "dictionary",
  translateDir: "auto",
  voiceLang: localStorage.getItem("minevra_voice") || "en-US",
  irregularMap: {},
  irregularLookup: {},
  prepositionsMap: {},
  phrasalMap: {},
  lastDictQuery: "",
  lastTransQuery: "",
  lastTransDir: "",
  dictAbort: null,
  transAbort: null,
  dictDebounce: null,
  transDebounce: null,
  worker: null,
  workerReady: false,
  workerReqId: 0,
  workerPending: new Map()
};

// ===== HTML Escape (including single quote) =====
function esc(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripHtml(htmlStr) {
  const tmp = document.createElement("div");
  tmp.innerHTML = htmlStr || "";
  return (tmp.textContent || tmp.innerText || "").replace(/\s+/g, " ").trim();
}

// ===== 3-Theme System (dark -> light -> white) =====
const THEME_CYCLE = ["dark", "light", "white"];
const themeToggle = document.getElementById("themeToggle");
const themeIcon = document.getElementById("themeIcon");

const THEME_ICONS = {
  dark: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  light: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
  white: '<circle cx="12" cy="12" r="9"/>'
};

function getInitialTheme() {
  const saved = localStorage.getItem("minevra_theme");
  if (saved && THEME_CYCLE.includes(saved)) return saved;
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyTheme(theme) {
  const valid = THEME_CYCLE.includes(theme) ? theme : "light";
  document.documentElement.setAttribute("data-theme", valid);
  localStorage.setItem("minevra_theme", valid);
  if (themeIcon) {
    themeIcon.innerHTML = THEME_ICONS[valid];
  }
  if (themeToggle) {
    themeToggle.title = `Theme: ${valid} (click to switch)`;
  }
  // Re-apply accent so default neutral adapts to the active theme
  applyAccent(localStorage.getItem("minevra_accent") || "default", false);
}

// ===== Accent Color Popover =====
const accentToggle = document.getElementById("accentToggle");
const accentPopover = document.getElementById("accentPopover");
const swatchGrid = document.getElementById("swatchGrid");
const customAccentInput = document.getElementById("customAccentInput");

function getContrastInk(hex) {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#FFFFFF";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#111111" : "#FFFFFF";
}

function applyAccent(value, save = true) {
  const root = document.documentElement;
  if (!value || value === "default") {
    root.style.removeProperty("--accent");
    root.style.removeProperty("--accent-ink");
    if (save) localStorage.setItem("minevra_accent", "default");
  } else {
    root.style.setProperty("--accent", value);
    root.style.setProperty("--accent-ink", getContrastInk(value));
    if (save) localStorage.setItem("minevra_accent", value);
    if (customAccentInput && /^#[0-9a-fA-F]{6}$/.test(value)) {
      customAccentInput.value = value;
    }
  }

  if (swatchGrid) {
    swatchGrid.querySelectorAll(".swatch-btn").forEach((btn) => {
      const target = btn.dataset.accent;
      btn.classList.toggle("active", target === (value || "default"));
    });
  }
}

function setPopoverOpen(open) {
  if (!accentPopover || !accentToggle) return;
  accentPopover.classList.toggle("hidden", !open);
  accentToggle.setAttribute("aria-expanded", String(open));
}

if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    const next = THEME_CYCLE[(THEME_CYCLE.indexOf(current) + 1) % THEME_CYCLE.length];
    applyTheme(next);
  });
}

if (accentToggle) {
  accentToggle.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = accentPopover.classList.contains("hidden");
    setPopoverOpen(isHidden);
  });
}

if (swatchGrid) {
  swatchGrid.addEventListener("click", (e) => {
    const btn = e.target.closest(".swatch-btn");
    if (!btn) return;
    applyAccent(btn.dataset.accent);
    setPopoverOpen(false);
  });
}

if (customAccentInput) {
  customAccentInput.addEventListener("input", (e) => {
    applyAccent(e.target.value);
  });
}

document.addEventListener("click", (e) => {
  if (accentPopover && !accentPopover.classList.contains("hidden")) {
    if (!accentPopover.contains(e.target) && !accentToggle.contains(e.target)) {
      setPopoverOpen(false);
    }
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") setPopoverOpen(false);
});

applyTheme(getInitialTheme());

// ===== Mode Switcher =====
const tabDictionary = document.getElementById("tabDictionary");
const tabTranslate = document.getElementById("tabTranslate");
const dictionarySection = document.getElementById("dictionarySection");
const translateSection = document.getElementById("translateSection");

function setMode(mode) {
  state.mode = mode;
  const isDict = mode === "dictionary";
  tabDictionary.classList.toggle("active", isDict);
  tabDictionary.setAttribute("aria-pressed", String(isDict));
  tabTranslate.classList.toggle("active", !isDict);
  tabTranslate.setAttribute("aria-pressed", String(!isDict));
  dictionarySection.classList.toggle("hidden", !isDict);
  translateSection.classList.toggle("hidden", isDict);
}

tabDictionary.addEventListener("click", () => setMode("dictionary"));
tabTranslate.addEventListener("click", () => setMode("translate"));

// ===== Web Worker + Static Data Init =====
function initWorker() {
  if (!window.Worker) return;
  try {
    state.worker = new Worker("dict-worker.js");
    state.worker.onmessage = (e) => {
      const msg = e.data || {};
      if (msg.type === "ready") {
        state.workerReady = true;
      } else if (msg.type === "analysis") {
        const resolver = state.workerPending.get(msg.id);
        if (resolver) {
          state.workerPending.delete(msg.id);
          resolver({ inflections: msg.inflections || [], forms: msg.forms || { noun: [], verb: [], adj: [], adv: [] } });
        }
      }
    };
  } catch (err) {
    console.warn("Worker init failed:", err);
  }
}

function analyzeWordInWorker(word) {
  if (!state.worker) {
    return Promise.resolve({ inflections: [], forms: { noun: [], verb: [], adj: [], adv: [] } });
  }
  return new Promise((resolve) => {
    const id = ++state.workerReqId;
    const timer = setTimeout(() => {
      if (state.workerPending.has(id)) {
        state.workerPending.delete(id);
        resolve({ inflections: [], forms: { noun: [], verb: [], adj: [], adv: [] } });
      }
    }, 1500);

    state.workerPending.set(id, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
    state.worker.postMessage({ type: "analyze", id, word });
  });
}

async function initData() {
  initWorker();
  try {
    const [irregRes, prepRes, phrasalRes] = await Promise.all([
      fetch("data/irregular.json").catch(() => null),
      fetch("data/prepositions.json").catch(() => null),
      fetch("data/phrasal.json").catch(() => null)
    ]);

    if (irregRes && irregRes.ok) {
      state.irregularMap = await irregRes.json();
      for (const [base, forms] of Object.entries(state.irregularMap)) {
        const b = base.trim().toLowerCase();
        forms.forEach((f) => {
          f.split("/").forEach((part) => {
            const clean = part.trim().toLowerCase();
            if (clean) state.irregularLookup[clean] = { base: b, forms };
          });
        });
      }
    }

    if (prepRes && prepRes.ok) {
      state.prepositionsMap = await prepRes.json();
    }

    if (phrasalRes && phrasalRes.ok) {
      state.phrasalMap = await phrasalRes.json();
    }
  } catch (e) {
    console.warn("Static data load warning:", e);
  }
}

initData();

// ===== Speech Synthesis (US / UK) =====
function speakText(text, lang) {
  if (!("speechSynthesis" in window) || !text) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang || state.voiceLang || "en-US";
  utter.rate = 0.95;
  window.speechSynthesis.speak(utter);
}

// ===== Base Verb Normalization for Phrasal Verbs =====
function normalizeToBaseVerb(word) {
  const w = word.trim().toLowerCase();
  if (state.irregularLookup[w]) return state.irregularLookup[w].base;
  if (state.phrasalMap[w]) return w;
  if (w.endsWith("ies") && w.length > 4) {
    const cand = w.slice(0, -3) + "y";
    if (state.phrasalMap[cand]) return cand;
  }
  if (w.endsWith("ing") && w.length > 5) {
    let stem = w.slice(0, -3);
    if (state.phrasalMap[stem]) return stem;
    if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      const undoubled = stem.slice(0, -1);
      if (state.phrasalMap[undoubled]) return undoubled;
    }
    if (state.phrasalMap[stem + "e"]) return stem + "e";
  }
  if (w.endsWith("ed") && w.length > 4) {
    let stem = w.slice(0, -2);
    if (state.phrasalMap[stem]) return stem;
    if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      const undoubled = stem.slice(0, -1);
      if (state.phrasalMap[undoubled]) return undoubled;
    }
    if (state.phrasalMap[stem + "e"]) return stem + "e";
  }
  if (w.endsWith("es") && w.length > 3 && state.phrasalMap[w.slice(0, -2)]) {
    return w.slice(0, -2);
  }
  if (w.endsWith("s") && w.length > 3 && state.phrasalMap[w.slice(0, -1)]) {
    return w.slice(0, -1);
  }
  return w;
}

function getRelatedPhrasals(query) {
  const clean = query.trim().toLowerCase();
  const firstWord = clean.split(/\s+/)[0];
  const base = normalizeToBaseVerb(firstWord);
  const list = state.phrasalMap[base] || [];
  if (!list.length) return [];
  // Exclude exact self if user searched a phrasal verb
  return list.filter((item) => item !== clean);
}

// ===== Multi-Source Definition Fetcher =====
async function fetchDefinitionsWithFallback(word, signal) {
  // 1. Primary: Free Dictionary API
  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { signal });
    if (res.ok) {
      const arr = await res.json();
      if (Array.isArray(arr) && arr[0]?.meanings?.length) {
        return {
          word: arr[0].word || word,
          phonetic: arr[0].phonetic || arr[0].phonetics?.find((p) => p.text)?.text || "",
          meanings: arr[0].meanings
        };
      }
    }
  } catch (err) {
    if (err.name === "AbortError") throw err;
  }

  // 2. Fallback 1: Wiktionary REST API
  try {
    const wikiWord = word.replace(/\s+/g, "_");
    const res = await fetch(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(wikiWord)}`, { signal });
    if (res.ok) {
      const data = await res.json();
      const enSections = data.en || [];
      if (enSections.length > 0) {
        const meanings = enSections
          .map((sec) => ({
            partOfSpeech: (sec.partOfSpeech || "other").toLowerCase(),
            definitions: (sec.definitions || [])
              .map((d) => ({
                definition: stripHtml(d.definition),
                example: Array.isArray(d.examples) && d.examples[0] ? stripHtml(d.examples[0]) : ""
              }))
              .filter((d) => d.definition),
            synonyms: [],
            antonyms: []
          }))
          .filter((m) => m.definitions.length > 0);

        if (meanings.length > 0) {
          return { word, phonetic: "", meanings };
        }
      }
    }
  } catch (err) {
    if (err.name === "AbortError") throw err;
  }

  // 3. Fallback 2: Datamuse WordNet definitions
  try {
    const res = await fetch(`https://api.datamuse.com/words?sp=${encodeURIComponent(word)}&md=d&max=1`, { signal });
    if (res.ok) {
      const arr = await res.json();
      const defs = arr[0]?.defs || [];
      if (defs.length > 0) {
        const grouped = {};
        const posNames = { n: "noun", v: "verb", adj: "adjective", adv: "adverb", u: "other" };
        defs.forEach((line) => {
          const [tag, ...rest] = line.split("\t");
          const pos = posNames[tag] || "other";
          const text = rest.join("\t").trim();
          if (!text) return;
          if (!grouped[pos]) grouped[pos] = [];
          grouped[pos].push({ definition: text, example: "" });
        });
        const meanings = Object.entries(grouped).map(([partOfSpeech, definitions]) => ({
          partOfSpeech,
          definitions,
          synonyms: [],
          antonyms: []
        }));
        if (meanings.length > 0) {
          return { word, phonetic: "", meanings };
        }
      }
    }
  } catch (err) {
    if (err.name === "AbortError") throw err;
  }

  return { word, phonetic: "", meanings: [] };
}

// ===== Order POS Groups (verb first if more common as verb) =====
function sortMeanings(meanings, word, isIrregular, hasPhrasals) {
  if (!Array.isArray(meanings) || meanings.length <= 1) return meanings;
  const copy = [...meanings];
  const verbEntry = copy.find((m) => m.partOfSpeech === "verb");
  const nounEntry = copy.find((m) => m.partOfSpeech === "noun");
  const preferVerb =
    Boolean(verbEntry) &&
    (isIrregular ||
      hasPhrasals ||
      word.includes(" ") ||
      !nounEntry ||
      (verbEntry.definitions?.length || 0) >= (nounEntry.definitions?.length || 0));

  const order = preferVerb
    ? { verb: 0, noun: 1, adjective: 2, adverb: 3 }
    : { noun: 0, verb: 1, adjective: 2, adverb: 3 };

  return copy.sort((a, b) => {
    const ra = order[a.partOfSpeech] ?? 99;
    const rb = order[b.partOfSpeech] ?? 99;
    return ra - rb;
  });
}

// ===== Empty States =====
const DICT_EMPTY_HTML = `
  <div class="empty-state">
    <p class="empty-title">English Dictionary</p>
    <p class="empty-sub">Definitions, inflections, word forms, phrasal verbs, prepositions, and Turkish equivalents.</p>
  </div>
`;

const TRANS_EMPTY_HTML = `
  <div class="empty-state">
    <p class="empty-title">EN &harr; TR Translate</p>
    <p class="empty-sub">Single words show all meanings with parts of speech. Sentences translate directly.</p>
  </div>
`;

// ===== Dictionary Auto-Search (500ms Debounce + AbortController) =====
const dictForm = document.getElementById("dictForm");
const dictInput = document.getElementById("dictInput");
const dictClear = document.getElementById("dictClear");
const dictResults = document.getElementById("dictResults");

function resetDictView() {
  if (state.dictAbort) state.dictAbort.abort();
  clearTimeout(state.dictDebounce);
  state.lastDictQuery = "";
  dictResults.innerHTML = DICT_EMPTY_HTML;
}

dictInput.addEventListener("input", () => {
  const val = dictInput.value.trim();
  dictClear.classList.toggle("hidden", !val);
  clearTimeout(state.dictDebounce);

  if (!val) {
    resetDictView();
    return;
  }
  if (val.length < 2) return;

  state.dictDebounce = setTimeout(() => {
    lookupDictionary(val);
  }, 500);
});

dictClear.addEventListener("click", () => {
  dictInput.value = "";
  dictClear.classList.add("hidden");
  resetDictView();
  dictInput.focus();
});

dictForm.addEventListener("submit", (e) => {
  e.preventDefault();
  clearTimeout(state.dictDebounce);
  const q = dictInput.value.trim();
  if (q.length >= 2) lookupDictionary(q, true);
});

async function lookupDictionary(query, force = false) {
  const clean = query.trim().toLowerCase();
  if (clean.length < 2) return;
  if (!force && clean === state.lastDictQuery) return;
  state.lastDictQuery = clean;

  if (state.dictAbort) state.dictAbort.abort();
  state.dictAbort = new AbortController();
  const { signal } = state.dictAbort;

  dictResults.innerHTML = `<div class="loading-box">Looking up &ldquo;${esc(clean)}&rdquo;...</div>`;

  try {
    const [entry, synRes, trRes, workerAnalysis] = await Promise.all([
      fetchDefinitionsWithFallback(clean, signal),
      fetch(`https://api.datamuse.com/words?rel_syn=${encodeURIComponent(clean)}&max=8`, { signal }).catch(() => null),
      fetch(`/api/translate?q=${encodeURIComponent(clean)}&sl=en&tl=tr`, { signal }).catch(() => null),
      analyzeWordInWorker(clean)
    ]);

    if (signal.aborted) return;

    let dmSyns = [];
    if (synRes && synRes.ok) {
      const synArr = await synRes.json();
      if (Array.isArray(synArr)) {
        // Keep only reliable synonyms (higher Datamuse score or top results)
        dmSyns = synArr
          .filter((x) => x.word && (!x.score || x.score >= 500))
          .map((x) => x.word);
      }
    }

    let trData = null;
    if (trRes && trRes.ok) {
      trData = await trRes.json();
    }

    if (signal.aborted) return;
    renderDictionaryCard(clean, entry, dmSyns, trData, workerAnalysis);
  } catch (err) {
    if (err.name === "AbortError") return;
    dictResults.innerHTML = `<div class="card"><p class="empty-sub">Could not fetch dictionary data. Check your connection and try again.</p></div>`;
  }
}

function renderDictionaryCard(word, entry, dmSyns, trData, workerAnalysis) {
  const irregInfo = state.irregularLookup[word] || null;
  const irregular = irregInfo ? irregInfo.forms : null;
  const preps = state.prepositionsMap[word] || [];
  const phrasals = getRelatedPhrasals(word);
  const inflections = workerAnalysis?.inflections || [];
  const forms = workerAnalysis?.forms || { noun: [], verb: [], adj: [], adv: [] };

  const phonetic = entry?.phonetic || "";
  const meanings = sortMeanings(entry?.meanings || [], word, Boolean(irregular), phrasals.length > 0);

  // Reliable synonyms (max 8, no Datamuse antonyms)
  const synSet = new Set();
  meanings.forEach((m) => (m.synonyms || []).forEach((s) => synSet.add(s)));
  dmSyns.forEach((s) => synSet.add(s));
  const synonyms = Array.from(synSet).filter((s) => s.toLowerCase() !== word).slice(0, 8);

  const badgeText = irregular ? "IRREGULAR" : word.includes(" ") ? "PHRASAL" : "WORD";
  const isUS = state.voiceLang === "en-US";

  let html = `<article class="card">`;
  html += `
    <div class="card-header">
      <div>
        <h1 class="headword">${esc(entry?.word || word)}</h1>
        ${phonetic ? `<div class="phonetic">${esc(phonetic)}</div>` : ""}
      </div>
      <div class="header-right">
        <div class="voice-group" role="group" aria-label="Accent">
          <button type="button" class="voice-btn ${isUS ? "active" : ""}" data-voice="en-US" aria-pressed="${isUS}">US</button>
          <button type="button" class="voice-btn ${!isUS ? "active" : ""}" data-voice="en-GB" aria-pressed="${!isUS}">UK</button>
        </div>
        <button type="button" class="speak-btn" data-speak="${esc(word)}" title="Pronounce" aria-label="Pronounce ${esc(word)}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
          </svg>
        </button>
        <span class="type-badge">${badgeText}</span>
      </div>
    </div>
  `;

  // Irregular Verb Strip
  if (irregular) {
    html += `
      <div class="irregular-strip">
        <div class="irreg-box"><span class="irreg-label">V1 BASE</span><span class="irreg-val">${esc(irregular[0])}</span></div>
        <div class="irreg-box"><span class="irreg-label">V2 PAST</span><span class="irreg-val">${esc(irregular[1])}</span></div>
        <div class="irreg-box"><span class="irreg-label">V3 PART.</span><span class="irreg-val">${esc(irregular[2])}</span></div>
      </div>
    `;
  }

  // English Meanings (first 3 visible, rest in <details> "More")
  if (meanings.length > 0) {
    meanings.forEach((m) => {
      const defs = m.definitions || [];
      const firstThree = defs.slice(0, 3);
      const rest = defs.slice(3);

      html += `<div class="meaning-group"><div class="pos-label">${esc(m.partOfSpeech)}</div><ol class="def-list">`;
      firstThree.forEach((d, idx) => {
        html += `<li class="def-item"><span class="def-num">${idx + 1}.</span> ${esc(d.definition)}`;
        if (d.example) html += `<div class="example-quote">${esc(d.example)}</div>`;
        html += `</li>`;
      });
      html += `</ol>`;

      if (rest.length > 0) {
        html += `<details class="more-defs"><summary>More (+${rest.length})</summary><ol class="def-list">`;
        rest.forEach((d, idx) => {
          html += `<li class="def-item"><span class="def-num">${idx + 4}.</span> ${esc(d.definition)}`;
          if (d.example) html += `<div class="example-quote">${esc(d.example)}</div>`;
          html += `</li>`;
        });
        html += `</ol></details>`;
      }
      html += `</div>`;
    });
  } else if (trData && trData.translation) {
    // Fallback to Turkish translation when English definition is missing
    html += `
      <div class="meaning-group">
        <div class="pos-label">Turkish Translation</div>
        <div class="translation-main" style="font-size:20px;">${esc(trData.translation)}</div>
      </div>
    `;
  }

  // Turkish Equivalents (POS-based from /api/translate)
  if (trData && ((Array.isArray(trData.dictionary) && trData.dictionary.length > 0) || (meanings.length > 0 && trData.translation))) {
    html += `<div class="section-block"><div class="section-label">Turkish Equivalents</div>`;
    if (Array.isArray(trData.dictionary) && trData.dictionary.length > 0) {
      trData.dictionary.forEach((group) => {
        const terms = group.terms.slice(0, 6).map((t) => esc(t.word)).join(", ");
        html += `<div class="tr-term-row"><span class="pos-label" style="margin:0;">${esc(group.pos)}</span><span class="tr-reverse" style="color:var(--ink);font-size:13.5px;">${terms}</span></div>`;
      });
    } else if (trData.translation) {
      html += `<div class="tr-term-row"><span class="tr-word">${esc(trData.translation)}</span></div>`;
    }
    html += `</div>`;
  }

  // Inflections (separate from Word Forms)
  if (inflections.length > 0) {
    html += `
      <div class="section-block">
        <div class="section-label">Inflections</div>
        <div class="pill-row">
          ${inflections.map((inf) => `<button type="button" class="chip-pill" data-jump="${esc(inf)}">${esc(inf)}</button>`).join("")}
        </div>
      </div>
    `;
  }

  // Word Forms (narrowed derivational forms)
  const formPills = [];
  forms.noun.forEach((w) => formPills.push(`<button type="button" class="form-pill" data-jump="${esc(w)}"><span class="form-tag">N.</span>${esc(w)}</button>`));
  forms.verb.forEach((w) => formPills.push(`<button type="button" class="form-pill" data-jump="${esc(w)}"><span class="form-tag">V.</span>${esc(w)}</button>`));
  forms.adj.forEach((w) => formPills.push(`<button type="button" class="form-pill" data-jump="${esc(w)}"><span class="form-tag">ADJ.</span>${esc(w)}</button>`));
  forms.adv.forEach((w) => formPills.push(`<button type="button" class="form-pill" data-jump="${esc(w)}"><span class="form-tag">ADV.</span>${esc(w)}</button>`));

  if (formPills.length > 0) {
    html += `<div class="section-block"><div class="section-label">Word Forms</div><div class="pill-row">${formPills.join("")}</div></div>`;
  }

  // Phrasal Verbs (only if matches exist)
  if (phrasals.length > 0) {
    const showFilter = phrasals.length > 30;
    const initial = phrasals.slice(0, 12);
    const hasMore = phrasals.length > 12;

    html += `
      <div class="section-block" id="phrasalSection" data-all-phrasals="${esc(JSON.stringify(phrasals))}">
        <div class="section-header-row">
          <div class="section-label">Phrasal Verbs (${phrasals.length})</div>
          ${showFilter ? `<input type="text" class="phrasal-filter" id="phrasalFilterInput" placeholder="Filter..." aria-label="Filter phrasal verbs" />` : ""}
        </div>
        <div class="pill-row" id="phrasalChipList">
          ${initial.map((pv) => `<button type="button" class="chip-pill" data-jump="${esc(pv)}">${esc(pv)}</button>`).join("")}
        </div>
        ${hasMore ? `<button type="button" class="show-all-btn" id="phrasalShowAllBtn">Show all (${phrasals.length})</button>` : ""}
      </div>
    `;
  }

  // Common Prepositions
  if (preps.length > 0) {
    html += `
      <div class="section-block">
        <div class="section-label">Common Prepositions</div>
        <div class="pill-row">
          ${preps.map((p) => `<span class="prep-pill">${esc(word)} <strong>${esc(p)}</strong></span>`).join("")}
        </div>
      </div>
    `;
  }

  // Synonyms (max 8)
  if (synonyms.length > 0) {
    html += `
      <div class="section-block">
        <div class="section-label">Synonyms</div>
        <div class="pill-row">
          ${synonyms.map((s) => `<button type="button" class="chip-pill" data-jump="${esc(s)}">${esc(s)}</button>`).join("")}
        </div>
      </div>
    `;
  }

  html += `</article>`;
  dictResults.innerHTML = html;
}

// ===== Event Delegation for Dictionary Results (No inline onclick) =====
dictResults.addEventListener("click", (e) => {
  const jumpBtn = e.target.closest("[data-jump]");
  if (jumpBtn) {
    jumpToWord(jumpBtn.dataset.jump);
    return;
  }

  const speakBtn = e.target.closest("[data-speak]");
  if (speakBtn) {
    speakText(speakBtn.dataset.speak, state.voiceLang);
    return;
  }

  const voiceBtn = e.target.closest("[data-voice]");
  if (voiceBtn) {
    state.voiceLang = voiceBtn.dataset.voice;
    localStorage.setItem("minevra_voice", state.voiceLang);
    dictResults.querySelectorAll(".voice-btn").forEach((b) => {
      const active = b.dataset.voice === state.voiceLang;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    return;
  }

  const showAllBtn = e.target.closest("#phrasalShowAllBtn");
  if (showAllBtn) {
    const section = document.getElementById("phrasalSection");
    const listEl = document.getElementById("phrasalChipList");
    if (section && listEl) {
      const all = JSON.parse(section.dataset.allPhrasals || "[]");
      listEl.innerHTML = all.map((pv) => `<button type="button" class="chip-pill" data-jump="${esc(pv)}">${esc(pv)}</button>`).join("");
      showAllBtn.remove();
    }
  }
});

dictResults.addEventListener("input", (e) => {
  if (e.target.id === "phrasalFilterInput") {
    const section = document.getElementById("phrasalSection");
    const listEl = document.getElementById("phrasalChipList");
    const showAllBtn = document.getElementById("phrasalShowAllBtn");
    if (!section || !listEl) return;

    const q = e.target.value.trim().toLowerCase();
    const all = JSON.parse(section.dataset.allPhrasals || "[]");
    const filtered = q ? all.filter((pv) => pv.includes(q)) : all.slice(0, 12);

    listEl.innerHTML = filtered.length
      ? filtered.map((pv) => `<button type="button" class="chip-pill" data-jump="${esc(pv)}">${esc(pv)}</button>`).join("")
      : `<span class="hint-text">No matching phrasal verbs</span>`;

    if (showAllBtn) {
      showAllBtn.classList.toggle("hidden", Boolean(q));
    }
  }
});

function jumpToWord(word) {
  setMode("dictionary");
  dictInput.value = word;
  dictClear.classList.remove("hidden");
  lookupDictionary(word, true);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ===== Translate Auto-Search (500ms Debounce + AbortController) =====
const translateForm = document.getElementById("translateForm");
const translateInput = document.getElementById("translateInput");
const translateClear = document.getElementById("translateClear");
const translateResults = document.getElementById("translateResults");
const langChips = document.querySelectorAll(".lang-chip");

function resetTransView() {
  if (state.transAbort) state.transAbort.abort();
  clearTimeout(state.transDebounce);
  state.lastTransQuery = "";
  translateResults.innerHTML = TRANS_EMPTY_HTML;
}

langChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    langChips.forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    state.translateDir = chip.dataset.dir;
    const q = translateInput.value.trim();
    if (q.length >= 2) runTranslate(q, true);
  });
});

translateInput.addEventListener("input", () => {
  const val = translateInput.value.trim();
  translateClear.classList.toggle("hidden", !val);
  clearTimeout(state.transDebounce);

  if (!val) {
    resetTransView();
    return;
  }
  if (val.length < 2) return;

  state.transDebounce = setTimeout(() => {
    runTranslate(val);
  }, 500);
});

translateInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    clearTimeout(state.transDebounce);
    const q = translateInput.value.trim();
    if (q.length >= 2) runTranslate(q, true);
  }
});

translateClear.addEventListener("click", () => {
  translateInput.value = "";
  translateClear.classList.add("hidden");
  resetTransView();
  translateInput.focus();
});

translateForm.addEventListener("submit", (e) => {
  e.preventDefault();
  clearTimeout(state.transDebounce);
  const q = translateInput.value.trim();
  if (q.length >= 2) runTranslate(q, true);
});

async function runTranslate(text, force = false) {
  const clean = text.trim();
  if (clean.length < 2) return;
  if (!force && clean === state.lastTransQuery && state.translateDir === state.lastTransDir) return;
  state.lastTransQuery = clean;
  state.lastTransDir = state.translateDir;

  if (state.transAbort) state.transAbort.abort();
  state.transAbort = new AbortController();
  const { signal } = state.transAbort;

  let sl = "auto", tl = "tr";
  if (state.translateDir === "en-tr") { sl = "en"; tl = "tr"; }
  else if (state.translateDir === "tr-en") { sl = "tr"; tl = "en"; }

  translateResults.innerHTML = `<div class="loading-box">Translating...</div>`;

  try {
    const res = await fetch(`/api/translate?q=${encodeURIComponent(clean)}&sl=${sl}&tl=${tl}`, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (signal.aborted) return;
    renderTranslateCard(data);
  } catch (err) {
    if (err.name === "AbortError") return;
    translateResults.innerHTML = `<div class="card"><p class="empty-sub">Translation failed (${esc(err.message)}).</p></div>`;
  }
}

function renderTranslateCard(data) {
  const dirLabel = `${(data.detectedLang || "en").toUpperCase()} → ${(data.targetLang || "tr").toUpperCase()}`;
  const speakLang = data.targetLang === "tr" ? "tr-TR" : state.voiceLang;

  let html = `
    <article class="card">
      <div class="card-header">
        <div class="translation-main">${esc(data.translation || "")}</div>
        <div class="header-right">
          <button type="button" class="speak-btn" data-speak="${esc(data.translation || "")}" data-lang="${esc(speakLang)}" title="Listen" aria-label="Listen">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
            </svg>
          </button>
          <span class="type-badge">${esc(dirLabel)}</span>
        </div>
      </div>
  `;

  if (Array.isArray(data.dictionary) && data.dictionary.length > 0) {
    data.dictionary.forEach((group) => {
      html += `<div class="tr-dict-group"><div class="pos-label">${esc(group.pos)}</div>`;
      group.terms.forEach((t) => {
        const isEnTarget = data.targetLang === "en";
        const jumpAttr = isEnTarget ? `data-jump="${esc(t.word)}"` : "";
        html += `
          <div class="tr-term-row">
            <span class="tr-word" ${jumpAttr}>${esc(t.word)}</span>
            ${t.reverse && t.reverse.length ? `<span class="tr-reverse">${esc(t.reverse.join(", "))}</span>` : ""}
          </div>
        `;
      });
      html += `</div>`;
    });
  }

  html += `</article>`;
  translateResults.innerHTML = html;
}

// ===== Event Delegation for Translate Results =====
translateResults.addEventListener("click", (e) => {
  const jumpBtn = e.target.closest("[data-jump]");
  if (jumpBtn) {
    jumpToWord(jumpBtn.dataset.jump);
    return;
  }

  const speakBtn = e.target.closest("[data-speak]");
  if (speakBtn) {
    speakText(speakBtn.dataset.speak, speakBtn.dataset.lang || state.voiceLang);
  }
});
