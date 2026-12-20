"""Check the published Swiss dataset and Market Intel inputs for the carry simulator."""
import csv
import json
from pathlib import Path
import unittest

SITE = Path(__file__).resolve().parents[1] / "site"
DATA = SITE / "data"


class CarryHistoryTests(unittest.TestCase):
    def test_swiss_exports(self):
        data = json.loads((DATA / "swiss-government-yields.json").read_text())
        rows = data["rows"]
        with (DATA / "swiss-government-yields.csv").open() as file:
            export = list(csv.DictReader(file))
        self.assertGreaterEqual(len(rows), 120)
        self.assertEqual(len(export), len(rows))
        self.assertEqual(rows[0]["month"], data["from"])
        self.assertEqual(rows[-1]["month"], data["through"])
        self.assertGreaterEqual(sum(r["6M"] is not None for r in rows), 50)
        for i, row in enumerate(rows):
            year, month = map(int, row["month"].split("-"))
            if i:
                self.assertEqual(year*12+month, previous+1)
            previous = year*12+month
            self.assertNotIn("1M", row)
            for key in ("3M", "6M", "12M", "2Y", "5Y", "10Y"):
                if key == "6M" and row[key] is None:
                    self.assertEqual(export[i][key], "")
                    self.assertNotIn("6MDate", row)
                    continue
                self.assertTrue(-10 < row[key] < 20)
                self.assertEqual(float(export[i][key]), row[key])
                if key in ("3M", "6M"):
                    self.assertTrue(row[key+"Date"].startswith(row["month"]+"-"))
                    self.assertEqual(export[i][key+"Date"], row[key+"Date"])
                    self.assertLess(abs(row[key+"Days"] - (91 if key == "3M" else 182)), 12)

    def test_history_sources_and_entry_points(self):
        series = json.loads((DATA / "fred-daily.json").read_text())["series"]
        for code in ("DEXSZUS", "DGS1MO", "DGS6MO", "DGS1", "DGS2", "DGS5", "DGS10"):
            points = next(s["points"] for s in series if s["provider_series"] == code)
            self.assertGreaterEqual(len({d[:7] for d, v in points if v is not None}), 120)
        for path in (SITE / "quick-access.html", next(SITE.glob("Primary Navigation*js"))):
            self.assertIn("carry-trade.html", path.read_text())
        self.assertTrue((SITE / "carry-trade.html").is_file())
