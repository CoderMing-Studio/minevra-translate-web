#!/usr/bin/env python3
"""
Generates public/data/common.json containing the top ~60,000 most frequent
English alphabetic words ordered by frequency using wordfreq.
"""

import json
import os
import re
from wordfreq import top_n_list

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTPUT_PATH = os.path.join(ROOT_DIR, "public", "data", "common.json")

TARGET_COUNT = 60000
ALPHA_RE = re.compile(r"^[a-z]{2,}$")


def main():
    # Fetch slightly more to account for filtered non-alpha tokens
    raw_words = top_n_list("en", TARGET_COUNT + 15000)
    common = []
    seen = set()

    for w in raw_words:
        clean = w.strip().lower()
        if clean not in seen and ALPHA_RE.match(clean):
            seen.add(clean)
            common.append(clean)
            if len(common) >= TARGET_COUNT:
                break

    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(common, f, ensure_ascii=False, separators=(",", ":"))

    print(f"Saved {len(common)} common English words (ranked by frequency) to {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
