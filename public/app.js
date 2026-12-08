/* Minevra Translate Web — Dictionary & EN<->TR Engine */

const state = {
  mode: "dictionary",
  translateDir: "auto",
  wordSet: new Set(),
  wordSetReady: false,
  irregularMap: {},
  irregularLookup: {},
  prepositionsMap: {}
};

// ===== Theme =====
const themeToggle = document.getElementById("themeToggle");
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("minevra_theme", theme);
}
applyTheme(localStorage.getItem("minevra_theme") || "light");

themeToggle.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
});

// ===== Mode Switcher =====
const tabDictionary = document.getElementById("tabDictionary");
const tabTranslate = document.getElementById("tabTranslate");
const dictionarySection = document.getElementById("dictionarySection");
const translateSection = document.getElementById("translateSection");

function setMode(mode) {
  state.mode = mode;
  const isDict = mode === "dictionary";
  tabDictionary.classList.toggle("active", isDict);
  tabTranslate.classList.toggle("active", !isDict);
  dictionarySection.classList.toggle("hidden", !isDict);
  translateSection.classList.toggle("hidden", isDict);
}

tabDictionary.addEventListener("click", () => setMode("dictionary"));
tabTranslate.addEventListener("click", () => setMode("translate"));

// ===== Load Local Data + 370k Word List =====
async function initData() {
  try {
    const [irregRes, prepRes] = await Promise.all([
      fetch("data/irregular.json"),
      fetch("data/prepositions.json")
    ]);
    if (irregRes.ok) {
      state.irregularMap = await irregRes.json();
      for (const [base, forms] of Object.entries(state.irregularMap)) {
        forms.forEach((f) => {
          f.split("/").forEach((part) => {
            const clean = part.trim().toLowerCase();
            if (clean) state.irregularLookup[clean] = forms;
          });
        });
      }
    }
    if (prepRes.ok) {
      state.prepositionsMap = await prepRes.json();
    }
  } catch (e) {
    console.warn("Static data load warning:", e);
  }

  // Load 370k English word list in background for multi-form morphological detection
  const badge = document.getElementById("dictStatusBadge");
  try {
    const res = await fetch("https://cdn.jsdelivr.net/gh/dwyl/english-words@master/words_alpha.txt");
    if (res.ok) {
      const text = await res.text();
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const w = lines[i].trim().toLowerCase();
        if (w.length >= 2) state.wordSet.add(w);
      }
      state.wordSetReady = true;
      badge.textContent = "370k ready";
    }
  } catch (e) {
    badge.textContent = "online";
  }
}

initData();

// ===== Speech Synthesis =====
function speakText(text, lang = "en-US") {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.rate = 0.95;
  window.speechSynthesis.speak(utter);
}

// ===== Morphological Word Forms (supports MULTIPLE adj/adv/noun/verb) =====
const STRIP_RULES = [
  [/iness$/, "y"], [/ily$/, "y"], [/ically$/, "ic"], [/ably$/, "able"], [/ibly$/, "ible"],
  [/ation$/, "ate"], [/ation$/, ""], [/ition$/, ""], [/ition$/, "e"], [/tion$/, "te"],
  [/tion$/, "t"], [/sion$/, "de"], [/sion$/, "d"], [/sion$/, "s"], [/ment$/, ""],
  [/ness$/, ""], [/ity$/, ""], [/ity$/, "e"], [/ance$/, ""], [/ence$/, ""],
  [/ance$/, "ant"], [/ence$/, "ent"], [/able$/, ""], [/able$/, "e"], [/ible$/, ""],
  [/ible$/, "e"], [/ful$/, ""], [/less$/, ""], [/ous$/, ""], [/ous$/, "e"],
  [/ious$/, "y"], [/ive$/, ""], [/ive$/, "e"], [/al$/, ""], [/al$/, "e"],
  [/ic$/, ""], [/ic$/, "y"], [/ize$/, ""], [/ise$/, ""], [/ify$/, ""],
  [/ly$/, ""], [/ing$/, ""], [/ing$/, "e"], [/ed$/, ""], [/ed$/, "e"],
  [/er$/, ""], [/or$/, ""], [/y$/, ""]
];

function extractMultipleWordForms(rawWord) {
  const w = rawWord.trim().toLowerCase();
  if (!/^[a-z]+$/.test(w) || !state.wordSetReady) {
    return { noun: [], verb: [], adj: [], adv: [] };
  }

  const has = (c) => c.length >= 2 && state.wordSet.has(c);
  const stems = new Set([w]);

  for (const [regex, rep] of STRIP_RULES) {
    if (regex.test(w)) {
      const cand = w.replace(regex, rep);
      if (cand.length >= 3) {
        stems.add(cand);
        if (!cand.endsWith("e")) stems.add(cand + "e");
        if (cand.endsWith("e")) stems.add(cand.slice(0, -1));
      }
    }
  }

  const nouns = new Set();
  const verbs = new Set();
  const adjs = new Set();
  const advs = new Set();

  for (const s of stems) {
    const noE = s.endsWith("e") ? s.slice(0, -1) : s;
    const yToI = s.endsWith("y") ? s.slice(0, -1) + "i" : s;

    [
      noE + "ation", noE + "tion", noE + "sion", s + "ment",
      yToI + "ness", noE + "ity", noE + "ance", noE + "ence",
      noE + "er", noE + "or", s + "cy", s + "ism"
    ].forEach((c) => { if (has(c)) nouns.add(c); });

    [s, noE + "e", noE + "ize", noE + "ify", noE + "ate", s + "en"]
      .forEach((c) => { if (has(c) && (has(c + "ing") || has(c.replace(/e$/, "") + "ing") || has(c + "ed"))) verbs.add(c); });

    [
      noE + "ive", noE + "able", noE + "ible", yToI + "ful",
      s + "less", noE + "ous", noE + "ious", noE + "al",
      noE + "ic", noE + "ant", noE + "ent", s + "y", s + "ed", noE + "ing"
    ].forEach((c) => { if (has(c)) adjs.add(c); });

    const advList = [s + "ly"];
    if (s.endsWith("y") && s.length > 3) advList.push(s.slice(0, -1) + "ily");
    if (s.endsWith("le") && s.length > 3) advList.push(s.slice(0, -1) + "y");
    if (s.endsWith("ic")) advList.push(s + "ally");
    advList.forEach((c) => { if (has(c)) advs.add(c); });
  }

  // Derive adverbs from found adjectives too
  for (const a of adjs) {
    let derived = a + "ly";
    if (a.endsWith("ic")) derived = a + "ally";
    else if (a.endsWith("le")) derived = a.slice(0, -1) + "y";
    else if (a.endsWith("y")) derived = a.slice(0, -1) + "ily";
    if (has(derived)) advs.add(derived);
  }

  return {
    noun: Array.from(nouns).slice(0, 4),
    verb: Array.from(verbs).slice(0, 3),
    adj: Array.from(adjs).slice(0, 5),
    adv: Array.from(advs).slice(0, 4)
  };
}

// ===== HTML Escape =====
function esc(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ===== Dictionary Search =====
const dictForm = document.getElementById("dictForm");
const dictInput = document.getElementById("dictInput");
const dictClear = document.getElementById("dictClear");
const dictResults = document.getElementById("dictResults");

dictInput.addEventListener("input", () => {
  dictClear.classList.toggle("hidden", !dictInput.value.trim());
});

dictClear.addEventListener("click", () => {
  dictInput.value = "";
  dictClear.classList.add("hidden");
  dictInput.focus();
});

dictForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = dictInput.value.trim();
  if (q) lookupDictionary(q);
});

async function lookupDictionary(query) {
  const clean = query.trim().toLowerCase();
  dictResults.innerHTML = `<div class="loading-box">Looking up "${esc(clean)}"...</div>`;

  try {
    const [dictRes, synRes, antRes] = await Promise.all([
      fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`),
      fetch(`https://api.datamuse.com/words?rel_syn=${encodeURIComponent(clean)}&max=8`).catch(() => null),
      fetch(`https://api.datamuse.com/words?rel_ant=${encodeURIComponent(clean)}&max=6`).catch(() => null)
    ]);

    let entry = null;
    if (dictRes.ok) {
      const arr = await dictRes.json();
      entry = Array.isArray(arr) ? arr[0] : null;
    }

    const dmSyns = synRes && synRes.ok ? (await synRes.json()).map((x) => x.word) : [];
    const dmAnts = antRes && antRes.ok ? (await antRes.json()).map((x) => x.word) : [];

    renderDictionaryCard(clean, entry, dmSyns, dmAnts);
  } catch (err) {
    dictResults.innerHTML = `<div class="card"><p class="empty-sub">Could not fetch dictionary data. Check your connection and try again.</p></div>`;
  }
}

function renderDictionaryCard(word, entry, dmSyns, dmAnts) {
  const irregular = state.irregularLookup[word] || null;
  const preps = state.prepositionsMap[word] || [];
  const forms = extractMultipleWordForms(word);

  const phonetic = entry?.phonetic || entry?.phonetics?.find((p) => p.text)?.text || "";
  const meanings = entry?.meanings || [];

  const synSet = new Set(dmSyns);
  const antSet = new Set(dmAnts);
  meanings.forEach((m) => {
    (m.synonyms || []).forEach((s) => synSet.add(s));
    (m.antonyms || []).forEach((a) => antSet.add(a));
  });
  const synonyms = Array.from(synSet).slice(0, 10);
  const antonyms = Array.from(antSet).slice(0, 8);

  const badgeText = irregular ? "IRREGULAR" : word.includes(" ") ? "PHRASAL" : "WORD";

  let html = `<article class="card">`;
  html += `
    <div class="card-header">
      <div>
        <h1 class="headword">${esc(entry?.word || word)}</h1>
        ${phonetic ? `<div class="phonetic">${esc(phonetic)}</div>` : ""}
      </div>
      <div class="header-right">
        <button type="button" class="speak-btn" onclick="speakText('${esc(word)}', 'en-US')" title="Pronounce">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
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

  // Meanings
  if (meanings.length > 0) {
    meanings.forEach((m) => {
      html += `<div class="meaning-group"><div class="pos-label">${esc(m.partOfSpeech)}</div><ol class="def-list">`;
      (m.definitions || []).slice(0, 4).forEach((d, idx) => {
        html += `<li class="def-item"><span class="def-num">${idx + 1}.</span> ${esc(d.definition)}`;
        if (d.example) {
          html += `<div class="example-quote">${esc(d.example)}</div>`;
        }
        html += `</li>`;
      });
      html += `</ol></div>`;
    });
  } else {
    html += `<p class="empty-sub" style="text-align:left;margin:10px 0;">No English definition found in Free Dictionary API for "${esc(word)}".</p>`;
  }

  // Word Forms
  const formPills = [];
  forms.noun.forEach((w) => formPills.push(`<button type="button" class="form-pill" onclick="jumpToWord('${esc(w)}')"><span class="form-tag">N.</span>${esc(w)}</button>`));
  forms.verb.forEach((w) => formPills.push(`<button type="button" class="form-pill" onclick="jumpToWord('${esc(w)}')"><span class="form-tag">V.</span>${esc(w)}</button>`));
  forms.adj.forEach((w) => formPills.push(`<button type="button" class="form-pill" onclick="jumpToWord('${esc(w)}')"><span class="form-tag">ADJ.</span>${esc(w)}</button>`));
  forms.adv.forEach((w) => formPills.push(`<button type="button" class="form-pill" onclick="jumpToWord('${esc(w)}')"><span class="form-tag">ADV.</span>${esc(w)}</button>`));

  if (formPills.length > 0) {
    html += `<div class="section-block"><div class="section-label">Word Forms</div><div class="pill-row">${formPills.join("")}</div></div>`;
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

  // Synonyms & Antonyms
  if (synonyms.length > 0 || antonyms.length > 0) {
    html += `<div class="section-block">`;
    if (synonyms.length > 0) {
      html += `<div class="section-label">Synonyms</div><div class="pill-row" style="margin-bottom:${antonyms.length ? "10px" : "0"}">${synonyms.map((s) => `<span class="chip-pill" onclick="jumpToWord('${esc(s)}')">${esc(s)}</span>`).join("")}</div>`;
    }
    if (antonyms.length > 0) {
      html += `<div class="section-label">Antonyms</div><div class="pill-row">${antonyms.map((a) => `<span class="chip-pill" onclick="jumpToWord('${esc(a)}')">${esc(a)}</span>`).join("")}</div>`;
    }
    html += `</div>`;
  }

  html += `</article>`;
  dictResults.innerHTML = html;
}

window.jumpToWord = function (word) {
  setMode("dictionary");
  dictInput.value = word;
  dictClear.classList.remove("hidden");
  lookupDictionary(word);
  window.scrollTo({ top: 0, behavior: "smooth" });
};

window.speakText = speakText;

// ===== Translate Mode =====
const translateForm = document.getElementById("translateForm");
const translateInput = document.getElementById("translateInput");
const translateClear = document.getElementById("translateClear");
const translateResults = document.getElementById("translateResults");
const langChips = document.querySelectorAll(".lang-chip");

langChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    langChips.forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    state.translateDir = chip.dataset.dir;
  });
});

translateInput.addEventListener("input", () => {
  translateClear.classList.toggle("hidden", !translateInput.value.trim());
});

translateInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    const q = translateInput.value.trim();
    if (q) runTranslate(q);
  }
});

translateClear.addEventListener("click", () => {
  translateInput.value = "";
  translateClear.classList.add("hidden");
  translateInput.focus();
});

translateForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = translateInput.value.trim();
  if (q) runTranslate(q);
});

async function runTranslate(text) {
  let sl = "auto", tl = "tr";
  if (state.translateDir === "en-tr") { sl = "en"; tl = "tr"; }
  else if (state.translateDir === "tr-en") { sl = "tr"; tl = "en"; }

  translateResults.innerHTML = `<div class="loading-box">Translating...</div>`;

  try {
    const res = await fetch(`/api/translate?q=${encodeURIComponent(text)}&sl=${sl}&tl=${tl}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    renderTranslateCard(data);
  } catch (err) {
    translateResults.innerHTML = `<div class="card"><p class="empty-sub">Translation failed (${esc(err.message)}). Make sure /api/translate is active.</p></div>`;
  }
}

function renderTranslateCard(data) {
  const dirLabel = `${(data.detectedLang || "en").toUpperCase()} → ${(data.targetLang || "tr").toUpperCase()}`;
  const speakLang = data.targetLang === "tr" ? "tr-TR" : "en-US";

  let html = `
    <article class="card">
      <div class="card-header">
        <div class="translation-main">${esc(data.translation || "")}</div>
        <div class="header-right">
          <button type="button" class="speak-btn" onclick="speakText('${esc((data.translation || "").replace(/'/g, "\\'"))}', '${speakLang}')" title="Listen">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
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
        const clickAttr = isEnTarget ? `onclick="jumpToWord('${esc(t.word)}')"` : "";
        html += `
          <div class="tr-term-row">
            <span class="tr-word" ${clickAttr}>${esc(t.word)}</span>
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
