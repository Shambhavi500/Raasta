"""Official Crime Statistics Ingestion & Normalisation Module.

Supports normalizing tabular CSV/JSON datasets from:
  - National Crime Records Bureau (NCRB) Crime in India
  - Open Government Data Platform India (data.gov.in)
  - State Crime Records Bureau (SCRB / Maharashtra Police)

Enforces mandatory geospatial integrity:
  - District/Commissionerate totals are stored strictly at DISTRICT or CITY_COMMISSIONERATE level.
  - Never manufactures street-level coordinates from district-level statistics.
  - Missing values remain explicitly null and unavailable datasets are surfaced honestly.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any


COMMON_SCHEMA_CATEGORIES = {
    "crimes_against_women": ["crimes against women", "assault on women", "354", "509", "376", "caw"],
    "assault": ["assault", "hurt", "grievous hurt", "323", "324", "325"],
    "sexual_harassment": ["sexual harassment", "509", "stalking", "354d", "voyeurism"],
    "robbery_snatching": ["robbery", "snatching", "dacoity", "392", "356", "theft"],
    "street_crime_other": ["kidnapping", "abduction", "rioting", "eve teasing"],
}


def map_crime_category(raw_label: str) -> str:
    low = (raw_label or "").strip().lower()
    for cat, keywords in COMMON_SCHEMA_CATEGORIES.items():
        if any(k in low for k in keywords):
            return cat
    return "street_crime_other"


def parse_optional_int(value: Any) -> int | None:
    if value is None:
        return None
    text = str(value).strip().replace(",", "")
    if text in ("", "NA", "N/A", "null", "None", "-"):
        return None
    try:
        return int(float(text))
    except ValueError:
        return None


def parse_optional_float(value: Any) -> float | None:
    if value is None:
        return None
    text = str(value).strip().replace(",", "")
    if text in ("", "NA", "N/A", "null", "None", "-"):
        return None
    try:
        return round(float(text), 2)
    except ValueError:
        return None


def normalize_official_csv(
    csv_path: Path,
    source_name: str,
    source_url: str,
    publication_year: int,
    granularity: str = "CITY_COMMISSIONERATE",
) -> dict[str, Any]:
    """Normalize an NCRB / data.gov.in / SCRB CSV file into the common Raasta crime schema."""
    if granularity not in ("CITY_COMMISSIONERATE", "DISTRICT", "POLICE_STATION_ZONE"):
        raise ValueError(f"Unsupported geographical granularity: {granularity}")

    records: list[dict[str, Any]] = []
    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            jurisdiction = (
                row.get("city")
                or row.get("district")
                or row.get("unit")
                or row.get("City/District")
                or "Unknown"
            ).strip()
            raw_cat = (row.get("category") or row.get("crime_head") or row.get("offence") or "").strip()
            count = parse_optional_int(row.get("cases") or row.get("count") or row.get("total"))
            rate = parse_optional_float(row.get("rate_per_lakh") or row.get("rate"))
            chargesheet_pct = parse_optional_float(row.get("chargesheeting_rate"))
            records.append(
                {
                    "jurisdiction": jurisdiction,
                    "granularity": granularity,
                    "publicationYear": publication_year,
                    "category": map_crime_category(raw_cat),
                    "rawCategory": raw_cat or None,
                    "reportedCases": count,
                    "ratePerLakh": rate,
                    "chargesheetingRatePct": chargesheet_pct,
                    "hasTimeOfDay": False,
                    "coordinatesManufactured": False,
                }
            )

    return {
        "schemaVersion": "1.0",
        "status": "AVAILABLE" if records else "EMPTY_DATASET",
        "streetLevelAvailable": False,
        "granularity": granularity,
        "publicationYear": publication_year,
        "source": {
            "title": source_name,
            "url": source_url,
            "license": "Government Open Data / Public Publication",
        },
        "limitations": [
            "Official NCRB / SCRB figures reflect registered FIRs, not actual prevalence of unreported incidents.",
            "City/District totals are never disaggregated into synthetic street-level coordinates.",
        ],
        "records": records,
    }


def build_honest_pune_official_context(csv_path: Path | None = None) -> dict[str, Any]:
    """Return normalized official Pune crime dataset if provided, or an honest unavailable-tabular state."""
    if csv_path and csv_path.exists():
        return normalize_official_csv(
            csv_path=csv_path,
            source_name="NCRB / data.gov.in Official Crime Dataset",
            source_url="https://ncrb.gov.in/",
            publication_year=2023,
            granularity="CITY_COMMISSIONERATE",
        )

    return {
        "schemaVersion": "1.0",
        "cityId": "pune",
        "status": "EXTERNAL_DATASET_REQUIRED",
        "streetLevelAvailable": False,
        "granularity": "CITY_COMMISSIONERATE",
        "publicationYear": 2023,
        "sources": [
            {
                "id": "ncrb_crime_in_india",
                "title": "National Crime Records Bureau (NCRB) — Crime in India (Table 1B.1, 1B.2, 3B.1, 3B.2)",
                "url": "https://ncrb.gov.in/",
                "granularity": "CITY_COMMISSIONERATE",
                "note": "Pune City is tracked as one of 19 metropolitan cities (>2M population). Official PDF/XLS tables are not bundled offline; supply CSV via tools/safety_intelligence/ingest_crime_stats.py.",
            },
            {
                "id": "ogd_data_gov_in",
                "title": "Open Government Data Platform India (data.gov.in)",
                "url": "https://data.gov.in/",
                "granularity": "DISTRICT",
                "note": "District-wise Maharashtra crime tables (Pune City & Pune Rural) can be ingested without modifying code.",
            },
            {
                "id": "maharashtra_scrb",
                "title": "Maharashtra State Crime Records Bureau (SCRB) — Crime in Maharashtra",
                "url": "https://mahapolice.gov.in/",
                "granularity": "CITY_COMMISSIONERATE",
                "note": "Publishes Pune City Commissionerate and Pune Rural annual jurisdiction statistics.",
            },
        ],
        "verifiedQualitativeContext": [
            {
                "jurisdiction": "Pune City Commissionerate",
                "granularity": "CITY_COMMISSIONERATE",
                "publicationYear": 2023,
                "metric": "IPC Chargesheeting Rate",
                "value": 94.0,
                "unit": "percent",
                "sourceRef": "NCRB Crime in India 2023 summary",
            }
        ],
        "limitations": [
            "No open, machine-readable street-level official crime dataset is published for Pune.",
            "District/city statistics are never converted into street-level scores or coordinates.",
            "Missing historical incident counts are explicitly treated as 'No local crime dataset available', never as zero crime.",
        ],
        "records": [],
    }


def emit_development_fixture(out_path: Path) -> None:
    """Emit a clearly flagged development-only fixture for unit tests (never real crime data)."""
    fixture = {
        "developmentOnly": True,
        "warning": "DEVELOPMENT TEST FIXTURE ONLY — Not real NCRB/police crime statistics. Excluded from production scoring.",
        "records": [
            {
                "id": "dev-fixture-1",
                "category": "robbery_snatching",
                "granularity": "AREA",
                "areaId": "kharadi-gaon",
                "reportedCases": None,
                "publicationYear": 2025,
                "hasTimeOfDay": True,
                "timeBucket": "NIGHT",
            }
        ],
    }
    out_path.write_text(json.dumps(fixture, indent=2) + "\n", encoding="utf-8")
