#!/usr/bin/env python3
"""
Fetches English phrasal verbs from Wiktionary MediaWiki API,
normalizes base verbs using public/data/irregular.json,
sorts by common particles first, and writes public/data/phrasal.json.
"""

import json
import os
import re
import time
import urllib.parse
import urllib.request
from collections import defaultdict

API_URL = "https://en.wiktionary.org/w/api.php"
USER_AGENT = "MinevraTranslateBot/1.0 (https://translate.coderming.com; contact@coderming.com)"

COMMON_PARTICLES = [
    "up", "out", "off", "on", "in", "over", "down", "away",
    "back", "along", "around", "through", "by", "into", "across"
]
PARTICLE_RANK = {p: i for i, p in enumerate(COMMON_PARTICLES)}

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IRREGULAR_PATH = os.path.join(ROOT_DIR, "public", "data", "irregular.json")
OUTPUT_PATH = os.path.join(ROOT_DIR, "public", "data", "phrasal.json")


def load_irregular_lookup():
    lookup = {}
    if not os.path.exists(IRREGULAR_PATH):
        return lookup
    with open(IRREGULAR_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    for base, forms in data.items():
        base_clean = base.strip().lower()
        for form in forms:
            for part in form.split("/"):
                p = part.strip().lower()
                if p:
                    lookup[p] = base_clean
    return lookup


def normalize_base_verb(word, irreg_lookup):
    w = word.lower().strip()
    if w in irreg_lookup:
        return irreg_lookup[w]
    if w.endswith("ies") and len(w) > 4:
        return w[:-3] + "y"
    if w.endswith("ing") and len(w) > 5:
        stem = w[:-3]
        if len(stem) >= 2 and stem[-1] == stem[-2]:
            return stem[:-1]
        return stem
    if w.endswith("ed") and len(w) > 4:
        stem = w[:-2]
        if len(stem) >= 2 and stem[-1] == stem[-2]:
            return stem[:-1]
        return stem
    return w


def fetch_all_phrasal_verbs():
    titles = []
    cmcontinue = None
    page_count = 0

    while True:
        params = {
            "action": "query",
            "list": "categorymembers",
            "cmtitle": "Category:English_phrasal_verbs",
            "cmnamespace": "0",
            "cmlimit": "500",
            "format": "json"
        }
        if cmcontinue:
            params["cmcontinue"] = cmcontinue

        url = f"{API_URL}?{urllib.parse.urlencode(params)}"
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})

        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))

        members = data.get("query", {}).get("categorymembers", [])
        for m in members:
            t = m.get("title", "").strip()
            if t and " " in t:
                titles.append(t)

        page_count += 1
        print(f"Fetched page {page_count} ({len(titles)} titles so far)...")

        cont = data.get("continue", {})
        cmcontinue = cont.get("cmcontinue")
        if not cmcontinue:
            break

        # Respect Wiktionary API rate limits
        time.sleep(0.35)

    return titles


def sort_key(phrase):
    parts = phrase.split()
    second = parts[1] if len(parts) > 1 else ""
    rank = PARTICLE_RANK.get(second, 999)
    return (rank, phrase)


def main():
    irreg_lookup = load_irregular_lookup()
    titles = fetch_all_phrasal_verbs()

    grouped = defaultdict(set)
    valid_re = re.compile(r"^[a-z]+(?: [a-z'-]+)+$")

    for raw in titles:
        clean = raw.lower().strip()
        if not valid_re.match(clean):
            continue
        words = clean.split()
        if len(words) < 2 or len(words) > 4:
            continue
        base = normalize_base_verb(words[0], irreg_lookup)
        grouped[base].add(clean)

    result = {}
    for base in sorted(grouped.keys()):
        items = sorted(grouped[base], key=sort_key)
        result[base] = items

    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))

    total_phrases = sum(len(v) for v in result.values())
    print(f"Saved {len(result)} base verbs ({total_phrases} phrasal verbs) to {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
