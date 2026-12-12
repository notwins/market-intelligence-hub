import json
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from capture_automation_ledger import ARCHIVE_TAG, CONTENT, LANES, PRICES, append, research, prices


class AutomationLedgerTests(unittest.TestCase):
    def test_earlier_check_survives_a_later_pass_and_a_retry(self):
        with TemporaryDirectory() as root:
            folder = Path(root)
            day = "2026-11-30"
            early = {"lanes": {LANES[0]: {"state": "failed"}}}
            late = {"lanes": {LANES[0]: {"state": "passed"}}}
            path = append(folder, day, "1000", lambda: early)
            append(folder, day, "1400", lambda: late)
            before = path.read_bytes()
            append(folder, day, "1000", lambda: self.fail("a retry should reuse the existing snapshot"))
            self.assertEqual(path.read_bytes(), before)
            self.assertEqual(json.loads(before)["checks"], {"1000": early, "1400": late})

    def test_public_posts_require_matching_search_and_exact_full_file(self):
        day = "2026-11-30"
        body = b"<html><body>Verified full report</body></html>"
        report_id = LANES[0] + "-" + day
        path = f"research/{report_id}/index.html"
        report = {
            "id": report_id, "kind": "complete-report", "title": "Credit report",
            "cutoff_sgt": day + "T08:02:01+08:00", "verified_at_sgt": day + "T09:13:15+08:00",
            "full_report_url": path, "full_report_sha256": sha256(body).hexdigest(),
        }
        lookup = {
            CONTENT + "data/research-feed.json": json.dumps({"schema_version": 1, "records": [report]}).encode(),
            CONTENT + "data/site-search.json": json.dumps({"schema_version": 1, "entries": [
                {"id": "content-" + report_id, "href": CONTENT + path, "date": report["cutoff_sgt"]}
            ]}).encode(),
            CONTENT + path: body + ARCHIVE_TAG,
        }
        result = research(day, lookup.__getitem__)
        self.assertEqual(result["lanes"][LANES[0]]["state"], "passed")
        self.assertEqual(result["lanes"][LANES[1]]["state"], "failed")
        self.assertEqual(result["posts"][0]["id"], report_id)
        weekly = {**report, "title": "Weekly Corporate Credit", "category": "Weekly Corporate Credit"}
        lookup[CONTENT + "data/research-feed.json"] = json.dumps({"schema_version": 1, "records": [weekly]}).encode()
        result = research(day, lookup.__getitem__)
        self.assertEqual(result["lanes"][LANES[0]]["state"], "failed")
        self.assertEqual(result["posts"][0]["title"], weekly["title"])
        lookup[CONTENT + "data/research-feed.json"] = json.dumps({"schema_version": 1, "records": [report]}).encode()
        lookup[CONTENT + path] += b"Edited"
        result = research(day, lookup.__getitem__)
        self.assertEqual(result["lanes"][LANES[0]]["state"], "failed")
        self.assertEqual(result["posts"], [])

    def test_original_earnings_passes_only_with_exact_manifest_search_and_bytes(self):
        day = "2026-12-10"
        body = b"<html><body>Original Earnings edition</body></html>"
        report_id = f"original-us-earnings-daily-{day}"
        path = f"original-reports/{report_id}/index.html"
        report = {
            "id": report_id, "channel": "earnings", "edition_type": "daily", "date": day,
            "title": "Original Earnings", "cutoff_sgt": day + "T08:00:40+08:00",
            "verified_at_sgt": day + "T11:57:22+08:00", "full_report_url": path,
            "full_report_sha256": sha256(body).hexdigest(), "bytes": len(body),
        }
        lookup = {
            CONTENT + "data/research-feed.json": b'{"schema_version":1,"records":[]}',
            CONTENT + "data/site-search.json": json.dumps({"schema_version": 1, "entries": [
                {"id": "content-" + report_id, "href": CONTENT + path,
                 "date": report["cutoff_sgt"], "title": report["title"]},
            ]}).encode(),
            CONTENT + "data/original-reports.json": json.dumps({"schema": 1, "records": [report]}).encode(),
            CONTENT + path: body,
        }
        result = research(day, lookup.__getitem__)
        self.assertEqual(result["lanes"][LANES[1]]["state"], "passed")
        self.assertEqual(result["lanes"][LANES[1]]["post_id"], report_id)
        self.assertEqual(result["posts"][0]["url"], CONTENT + path)
        lookup[CONTENT + path] = body.replace(b"Original", b"Modified")
        result = research(day, lookup.__getitem__)
        self.assertEqual(result["lanes"][LANES[1]]["state"], "failed")
        self.assertEqual(result["posts"], [])
        del lookup[CONTENT + "data/original-reports.json"]
        self.assertEqual(research(day, lookup.__getitem__)["lanes"][LANES[1]]["state"], "unknown")

    def test_price_refresh_and_quote_quality_have_independent_results(self):
        path = "latest/2026/Shares_Latest_30-Nov.json"
        data = json.dumps({"generated_at": "2026-11-30T08:30:00+08:00", "quotes": {
            "move": {"status": "source_unverified", "date": "2026-11-13", "value": 50}
        }}).encode()
        manifest = json.dumps({"latest": {"path": path, "sha256": sha256(data).hexdigest()}}).encode()
        result = prices("2026-11-30", {PRICES + "manifest.json": manifest, PRICES + path: data}.__getitem__)
        self.assertEqual(result["refresh"]["state"], "passed")
        self.assertEqual(result["quality"]["state"], "failed")
        self.assertEqual(result["quality"]["exceptions"], [
            {"symbol": "MOVE", "state": "source_unverified", "date": "2026-11-13"}
        ])
