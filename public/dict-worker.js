/* Minevra Translate — Web Worker for 370k + 60k Common Word Forms & Inflections */

let wordSet = new Set();
let commonRank = new Map();
let irregularMap = {};
let irregularToBase = {};
let isReady = false;

const STRIP_RULES = [
  [/iness$/, "y"], [/ily$/, "y"], [/ically$/, "ic"], [/ably$/, "able"], [/ibly$/, "ible"],
  [/ation$/, "ate"], [/ation$/, ""], [/ition$/, ""], [/ition$/, "e"], [/tion$/, "te"],
  [/tion$/, "t"], [/sion$/, "de"], [/sion$/, "d"], [/sion$/, "s"], [/ment$/, ""],
  [/ness$/, ""], [/ity$/, ""], [/ity$/, "e"], [/ance$/, ""], [/ence$/, ""],
  [/ance$/, "ant"], [/ence$/, "ent"], [/able$/, ""], [/able$/, "e"], [/ible$/, ""],
  [/ible$/, "e"], [/ful$/, ""], [/less$/, ""], [/ous$/, ""], [/ous$/, "e"],
  [/ious$/, "y"], [/ive$/, ""], [/ive$/, "e"], [/al$/, ""], [/al$/, "e"],
  [/ize$/, ""], [/ise$/, ""], [/ify$/, ""], [/ly$/, ""],
  [/ing$/, ""], [/ing$/, "e"], [/ed$/, ""], [/ed$/, "e"], [/er$/, ""], [/y$/, ""]
];

async function initWorkerData() {
  try {
    const [alphaRes, commonRes, irregRes] = await Promise.all([
      fetch("data/words_alpha.txt"),
      fetch("data/common.json").catch(() => null),
      fetch("data/irregular.json").catch(() => null)
    ]);

    if (alphaRes && alphaRes.ok) {
      const text = await alphaRes.text();
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const w = lines[i].trim().toLowerCase();
        if (w.length >= 2) wordSet.add(w);
      }
    }

    if (commonRes && commonRes.ok) {
      const list = await commonRes.json();
      if (Array.isArray(list)) {
        for (let i = 0; i < list.length; i++) {
          commonRank.set(list[i], i);
        }
      }
    }

    if (irregRes && irregRes.ok) {
      irregularMap = await irregRes.json();
      for (const [base, forms] of Object.entries(irregularMap)) {
        const b = base.trim().toLowerCase();
        forms.forEach((f) => {
          f.split("/").forEach((part) => {
            const p = part.trim().toLowerCase();
            if (p) irregularToBase[p] = b;
          });
        });
      }
    }

    isReady = true;
    self.postMessage({ type: "ready", wordCount: wordSet.size, commonCount: commonRank.size });
  } catch (err) {
    self.postMessage({ type: "error", message: err.message });
  }
}

function hasInAlpha(w) {
  return w.length >= 2 && wordSet.has(w);
}

function isCommonValid(w) {
  if (!hasInAlpha(w)) return false;
  if (commonRank.size > 0) return commonRank.has(w);
  return true;
}

function rankOf(w) {
  return commonRank.has(w) ? commonRank.get(w) : 999999;
}

function sortByFrequency(arr) {
  return arr.sort((a, b) => rankOf(a) - rankOf(b));
}

function isConsonant(ch) {
  return /^[bcdfghjklmnpqrstvwxz]$/.test(ch);
}

function extractInflections(rawWord) {
  const w = rawWord.trim().toLowerCase();
  if (!/^[a-z]+$/.test(w) || !isReady) return [];

  const base = irregularToBase[w] || w;
  const set = new Set();

  // Irregular forms (V1, V2, V3)
  if (irregularMap[base]) {
    irregularMap[base].forEach((f) => {
      f.split("/").forEach((part) => {
        const p = part.trim().toLowerCase();
        if (p && p !== w && isCommonValid(p)) set.add(p);
      });
    });
  }

  const noE = base.endsWith("e") ? base.slice(0, -1) : base;
  const endsConsY = base.length >= 3 && base.endsWith("y") && isConsonant(base[base.length - 2]);
  const yToI = endsConsY ? base.slice(0, -1) + "i" : base;
  const last = base[base.length - 1];
  const prev = base.length >= 2 ? base[base.length - 2] : "";
  const canDouble = base.length >= 3 && isConsonant(last) && "aeiou".includes(prev) && !"wxy".includes(last);

  const candidates = [
    base,
    base + "s",
    base + "es",
    endsConsY ? yToI + "es" : "",
    base + "ing",
    noE + "ing",
    canDouble ? base + last + "ing" : "",
    base + "ed",
    noE + "ed",
    endsConsY ? yToI + "ed" : "",
    canDouble ? base + last + "ed" : "",
    base + "er",
    noE + "er",
    endsConsY ? yToI + "er" : "",
    canDouble ? base + last + "er" : "",
    base + "est",
    noE + "est",
    endsConsY ? yToI + "est" : "",
    canDouble ? base + last + "est" : ""
  ];

  candidates.forEach((c) => {
    if (c && c !== w && isCommonValid(c)) set.add(c);
  });

  return sortByFrequency(Array.from(set)).slice(0, 8);
}

function extractMultipleWordForms(rawWord, inflectionsSet) {
  const w = rawWord.trim().toLowerCase();
  if (!/^[a-z]+$/.test(w) || !isReady) {
    return { noun: [], verb: [], adj: [], adv: [] };
  }

  // Disable derivational morphology for short 3-4 letter roots (e.g., "get", "look")
  if (w.length <= 4) {
    return { noun: [], verb: [], adj: [], adv: [] };
  }

  const stems = new Set([w]);
  for (const [regex, rep] of STRIP_RULES) {
    if (regex.test(w)) {
      const cand = w.replace(regex, rep);
      if (cand.length >= 5) {
        stems.add(cand);
        if (!cand.endsWith("e")) stems.add(cand + "e");
        if (cand.endsWith("e") && cand.length > 5) stems.add(cand.slice(0, -1));
      }
    }
  }

  const nouns = new Set();
  const verbs = new Set();
  const adjs = new Set();
  const advs = new Set();

  const accept = (c) => c && c !== w && !inflectionsSet.has(c) && isCommonValid(c);

  for (const s of stems) {
    if (s.length < 5) continue;
    const noE = s.endsWith("e") ? s.slice(0, -1) : s;
    const yToI = s.endsWith("y") ? s.slice(0, -1) + "i" : s;

    // Nouns (removed noisy -or, -ism)
    [
      noE + "ation", noE + "tion", noE + "sion", s + "ment",
      yToI + "ness", noE + "ity", noE + "ance", noE + "ence",
      s + "cy"
    ].forEach((c) => { if (accept(c)) nouns.add(c); });

    // Verbs (removed noisy +en)
    [s, noE + "e", noE + "ize", noE + "ify", noE + "ate"].forEach((c) => {
      if (accept(c) && (hasInAlpha(c + "ing") || hasInAlpha(c.replace(/e$/, "") + "ing"))) {
        verbs.add(c);
      }
    });

    // Adjectives (removed noisy -ic, -al, -ed, -ing)
    [
      noE + "ive", noE + "able", noE + "ible", yToI + "ful",
      s + "less", noE + "ous", noE + "ious", noE + "ant", noE + "ent"
    ].forEach((c) => { if (accept(c)) adjs.add(c); });

    // Adverbs
    const advList = [s + "ly"];
    if (s.endsWith("y") && s.length > 4) advList.push(s.slice(0, -1) + "ily");
    if (s.endsWith("le") && s.length > 4) advList.push(s.slice(0, -1) + "y");
    if (s.endsWith("ic")) advList.push(s + "ally");
    advList.forEach((c) => { if (accept(c)) advs.add(c); });
  }

  // Derive adverbs from valid adjectives
  for (const a of adjs) {
    let derived = a + "ly";
    if (a.endsWith("ic")) derived = a + "ally";
    else if (a.endsWith("le")) derived = a.slice(0, -1) + "y";
    else if (a.endsWith("y")) derived = a.slice(0, -1) + "ily";
    if (accept(derived)) advs.add(derived);
  }

  return {
    noun: sortByFrequency(Array.from(nouns)).slice(0, 4),
    verb: sortByFrequency(Array.from(verbs)).slice(0, 3),
    adj: sortByFrequency(Array.from(adjs)).slice(0, 4),
    adv: sortByFrequency(Array.from(advs)).slice(0, 4)
  };
}

self.onmessage = function (e) {
  const { type, id, word } = e.data || {};
  if (type === "analyze") {
    const inflections = extractInflections(word || "");
    const inflectionsSet = new Set(inflections);
    const forms = extractMultipleWordForms(word || "", inflectionsSet);
    self.postMessage({ type: "analysis", id, word, inflections, forms });
  }
};

initWorkerData();
