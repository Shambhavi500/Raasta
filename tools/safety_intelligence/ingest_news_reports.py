"""AI-Assisted Public News & Police Press Release Ingestion Module.

Extracts structured incident metadata from legally accessible public news
summaries or official press releases using either an environment-configured
LLM API (OPENAI_API_KEY or GEMINI_API_KEY) or a deterministic NLP extractor.

Mandatory safeguards:
  - Retains original source URL and assigns source reliability level.
  - Deduplicates identical or near-duplicate reports by content signature.
  - Flags ambiguous location references for human review (`needsReview: true`).
  - Never converts vague neighbourhood mentions into fabricated coordinates.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import urllib.request
from typing import Any

CATEGORY_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("harassment", ("harass", "stalk", "molest", "eve teasing", "catcall", "inappropriate")),
    ("robbery_snatching", ("snatch", "robbery", "chain snatch", "loot", "mug", "stolen")),
    ("assault", ("assault", "attack", "stab", "physical", "injured")),
    ("street_lighting", ("streetlight", "dark stretch", "unlit", "power outage", "broken lamp")),
    ("pedestrian_infra", ("footpath", "pothole", "crossing", "barricade", "waterlogging")),
]

KNOWN_PUNE_CORRIDOR_AREAS: dict[str, str] = {
    "kharadi": "wtc-kharadi",
    "wtc": "wtc-kharadi",
    "eon": "wtc-kharadi",
    "kharadi gaon": "kharadi-gaon",
    "bypass": "kharadi-gaon",
    "ramwadi": "ramwadi-nagar-rd",
    "nagar road": "ramwadi-nagar-rd",
    "viman nagar": "ramwadi-nagar-rd",
    "bund garden": "central-aqua-line",
    "district court": "central-aqua-line",
    "pune station": "central-aqua-line",
    "deccan": "deccan-gymkhana",
    "fc road": "deccan-gymkhana",
    "kothrud": "kothrud-vanaz",
    "anand nagar": "kothrud-vanaz",
    "vanaz": "kothrud-vanaz",
}

RELIABILITY_LEVELS = {
    "POLICE_PRESS_RELEASE": 0.95,
    "GOVERNMENT_PORTAL": 0.90,
    "MAINSTREAM_NEWS": 0.72,
    "LOCAL_PORTAL": 0.55,
    "UNVERIFIED_BLOG": 0.30,
}


def deterministic_extract(article: dict[str, str]) -> dict[str, Any]:
    """Deterministic fallback extractor when no LLM API key is configured."""
    title = article.get("title", "")
    body = article.get("body", "")
    combined = f"{title} {body}".lower()

    category = "other"
    for cat, keywords in CATEGORY_RULES:
        if any(kw in combined for kw in keywords):
            category = cat
            break

    matched_area_id: str | None = None
    matched_location: str | None = None
    for phrase, area_id in sorted(KNOWN_PUNE_CORRIDOR_AREAS.items(), key=lambda kv: len(kv[0]), reverse=True):
        if phrase in combined:
            matched_area_id = area_id
            matched_location = phrase.title()
            break

    date_match = re.search(r"\b(20\d{2}-\d{2}-\d{2})\b", f"{article.get('publishedAt', '')} {body}")
    extracted_date = date_match.group(1) if date_match else article.get("publishedAt")

    time_match = re.search(r"\b(\d{1,2}:\d{2}\s*(?:am|pm)?|late night|night|evening|morning|afternoon)\b", combined)
    time_context = time_match.group(1) if time_match else None

    geo_precision = "COARSE_AREA" if matched_area_id else "AMBIGUOUS"
    needs_review = matched_area_id is None

    source_type = article.get("sourceType", "MAINSTREAM_NEWS")
    reliability = RELIABILITY_LEVELS.get(source_type, 0.5)

    sig_input = f"{category}|{matched_area_id or 'unknown'}|{extracted_date or ''}|{title.lower().strip()}"
    dedupe_hash = hashlib.sha256(sig_input.encode("utf-8")).hexdigest()[:16]

    return {
        "dedupeHash": dedupe_hash,
        "category": category,
        "reportedDate": extracted_date,
        "timeContext": time_context,
        "locationMention": matched_location,
        "areaId": matched_area_id,
        "geoPrecision": geo_precision,
        "coordinatesManufactured": False,
        "lat": None,
        "lon": None,
        "needsReview": needs_review,
        "sourceUrl": article.get("url", ""),
        "sourceTitle": article.get("sourceName", "Public report"),
        "sourceType": source_type,
        "reliabilityScore": reliability,
        "extractionMethod": "deterministic_nlp",
        "confidence": 0.68 if matched_area_id else 0.42,
    }


def extract_with_configured_llm(article: dict[str, str]) -> dict[str, Any]:
    """Use GEMINI_API_KEY or OPENAI_API_KEY if configured; fall back safely otherwise."""
    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
    openai_key = os.environ.get("OPENAI_API_KEY", "").strip()

    base = deterministic_extract(article)
    if not gemini_key and not openai_key:
        return base

    prompt = (
        "Extract ONLY explicitly stated facts from this public safety news item into JSON with keys: "
        "category (harassment|robbery_snatching|assault|street_lighting|pedestrian_infra|other), "
        "reportedDate (YYYY-MM-DD or null), locationMention (string or null), "
        "geoPrecision (EXACT_NAMED_LANDMARK|COARSE_AREA|CITY_ONLY|AMBIGUOUS), "
        "summary (1 sentence). NEVER invent coordinates or statistics.\n"
        f"Title: {article.get('title', '')}\nBody: {article.get('body', '')[:1500]}"
    )

    try:
        if openai_key:
            payload = json.dumps(
                {
                    "model": os.environ.get("OPENAI_MODEL", "gpt-4o-mini"),
                    "messages": [{"role": "user", "content": prompt}],
                    "response_format": {"type": "json_object"},
                    "temperature": 0.1,
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                "https://api.openai.com/v1/chat/completions",
                data=payload,
                headers={"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                parsed = json.loads(data["choices"][0]["message"]["content"])
                base.update({k: v for k, v in parsed.items() if k in ("category", "reportedDate", "locationMention", "geoPrecision", "summary")})
                base["extractionMethod"] = "openai_llm"
                base["confidence"] = 0.82
        elif gemini_key:
            model = os.environ.get("GEMINI_MODEL", "gemini-2.0-flash")
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={gemini_key}"
            payload = json.dumps(
                {
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
                }
            ).encode("utf-8")
            req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                text = data["candidates"][0]["content"]["parts"][0]["text"]
                parsed = json.loads(text)
                base.update({k: v for k, v in parsed.items() if k in ("category", "reportedDate", "locationMention", "geoPrecision", "summary")})
                base["extractionMethod"] = "gemini_llm"
                base["confidence"] = 0.82
    except Exception:
        base["extractionFallbackReason"] = "LLM API unavailable; used deterministic extraction"

    return base


def ingest_articles(articles: list[dict[str, str]]) -> dict[str, Any]:
    """Process and deduplicate a batch of public articles."""
    seen: set[str] = set()
    items: list[dict[str, Any]] = []
    duplicates_removed = 0
    for article in articles:
        extracted = extract_with_configured_llm(article)
        if extracted["dedupeHash"] in seen:
            duplicates_removed += 1
            continue
        seen.add(extracted["dedupeHash"])
        items.append(extracted)
    return {
        "processed": len(articles),
        "uniqueItems": len(items),
        "duplicatesRemoved": duplicates_removed,
        "flaggedForReview": sum(1 for item in items if item["needsReview"]),
        "items": items,
    }
