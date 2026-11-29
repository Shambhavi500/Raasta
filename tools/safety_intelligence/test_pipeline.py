"""Unit tests for Raasta Safety Intelligence geospatial & news/crime ingestion pipeline."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from ingest_crime_stats import build_honest_pune_official_context, normalize_official_csv  # noqa: E402
from ingest_news_reports import deterministic_extract, ingest_articles  # noqa: E402


class SafetyPipelineTests(unittest.TestCase):
    def test_honest_missing_crime_dataset_does_not_fabricate_counts(self) -> None:
        ctx = build_honest_pune_official_context(None)
        self.assertEqual(ctx["status"], "EXTERNAL_DATASET_REQUIRED")
        self.assertFalse(ctx["streetLevelAvailable"])
        self.assertEqual(ctx["records"], [])

    def test_csv_normalization_preserves_missing_values_and_no_street_coords(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_path = Path(tmp) / "ncrb_sample.csv"
            csv_path.write_text(
                "city,crime_head,cases,rate_per_lakh\n"
                "Pune City,Assault on Women (Sec 354),412,11.2\n"
                "Pune Rural,Robbery,NA,-\n",
                encoding="utf-8",
            )
            res = normalize_official_csv(csv_path, "NCRB Sample", "https://ncrb.gov.in/", 2023)
            self.assertEqual(res["status"], "AVAILABLE")
            self.assertFalse(res["streetLevelAvailable"])
            self.assertEqual(res["records"][0]["category"], "crimes_against_women")
            self.assertEqual(res["records"][0]["reportedCases"], 412)
            self.assertFalse(res["records"][0]["coordinatesManufactured"])
            self.assertIsNone(res["records"][1]["reportedCases"])
            self.assertIsNone(res["records"][1]["ratePerLakh"])

    def test_news_extraction_deduplicates_and_flags_ambiguous_locations(self) -> None:
        articles = [
            {
                "title": "Broken streetlight reported near Kharadi Gaon bypass",
                "body": "Commuters reported an unlit stretch near Kharadi Gaon on 2026-10-12 around 21:30.",
                "url": "https://example.org/news/1",
                "sourceName": "Pune Civic Bulletin",
                "sourceType": "LOCAL_PORTAL",
                "publishedAt": "2026-10-12",
            },
            {
                "title": "Broken streetlight reported near Kharadi Gaon bypass",
                "body": "Duplicate copy of the Kharadi Gaon report.",
                "url": "https://example.org/news/1-copy",
                "sourceName": "Pune Civic Bulletin",
                "sourceType": "LOCAL_PORTAL",
                "publishedAt": "2026-10-12",
            },
            {
                "title": "Chain snatching incident in eastern suburbs",
                "body": "Police registered a case after an evening snatching incident.",
                "url": "https://example.org/news/2",
                "sourceName": "City Press Release",
                "sourceType": "POLICE_PRESS_RELEASE",
                "publishedAt": "2026-10-15",
            },
        ]
        result = ingest_articles(articles)
        self.assertEqual(result["duplicatesRemoved"], 1)
        self.assertEqual(result["uniqueItems"], 2)
        self.assertEqual(result["items"][0]["areaId"], "kharadi-gaon")
        self.assertFalse(result["items"][0]["needsReview"])
        self.assertIsNone(result["items"][1]["lat"])
        self.assertTrue(result["items"][1]["needsReview"])
        self.assertEqual(result["flaggedForReview"], 1)


if __name__ == "__main__":
    unittest.main()
