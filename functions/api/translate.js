export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const q = (url.searchParams.get("q") || "").trim();
  let sl = (url.searchParams.get("sl") || "auto").toLowerCase();
  let tl = (url.searchParams.get("tl") || "tr").toLowerCase();

  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "public, max-age=86400"
  };

  if (!q) {
    return new Response(JSON.stringify({ error: "Missing query parameter 'q'" }), {
      status: 400,
      headers
    });
  }

  async function fetchGtx(text, sourceLang, targetLang) {
    const endpoint =
      `https://translate.googleapis.com/translate_a/single?client=gtx` +
      `&sl=${encodeURIComponent(sourceLang)}` +
      `&tl=${encodeURIComponent(targetLang)}` +
      `&dt=t&dt=bd&dt=rm&q=${encodeURIComponent(text)}`;

    const res = await fetch(endpoint, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; MinevraTranslate/1.0)"
      }
    });

    if (!res.ok) {
      throw new Error(`Upstream error: ${res.status}`);
    }
    return await res.json();
  }

  try {
    let data = await fetchGtx(q, sl, tl);
    let detected = (data[2] || sl || "en").toLowerCase();

    // Auto-flip EN <-> TR if source and target languages match
    if (sl === "auto") {
      if (detected === "tr" && tl === "tr") {
        tl = "en";
        data = await fetchGtx(q, "tr", "en");
      } else if (detected === "en" && tl === "en") {
        tl = "tr";
        data = await fetchGtx(q, "en", "tr");
      }
    }

    // Main translation text
    const translation = Array.isArray(data[0])
      ? data[0]
          .filter((item) => Array.isArray(item) && typeof item[0] === "string")
          .map((item) => item[0])
          .join("")
      : "";

    // Dictionary meanings grouped by part of speech (noun, verb, adjective, adverb, etc.)
    const dictionary = [];
    if (Array.isArray(data[1])) {
      for (const group of data[1]) {
        const pos = group[0] || "other";
        const detailed = Array.isArray(group[2]) ? group[2] : [];
        const fallbackTerms = Array.isArray(group[1]) ? group[1] : [];

        const terms = detailed.length > 0
          ? detailed.map((entry) => ({
              word: entry[0] || "",
              reverse: Array.isArray(entry[1]) ? entry[1].slice(0, 4) : []
            })).filter((t) => t.word)
          : fallbackTerms.map((w) => ({ word: w, reverse: [] }));

        if (terms.length > 0) {
          dictionary.push({ pos, terms });
        }
      }
    }

    const payload = {
      query: q,
      detectedLang: detected,
      targetLang: tl,
      translation,
      dictionary
    };

    return new Response(JSON.stringify(payload), { status: 200, headers });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: "Translation service unavailable", details: err.message }),
      { status: 502, headers }
    );
  }
}
