"""Keep shipped SG-STATS series, coverage and fiscal vintages in agreement."""

import json
import unittest
from datetime import date
from pathlib import Path

from import_sg_stats import STATUSES, TOPICS

DIRECTORY = Path(__file__).resolve().parents[1] / 'site' / 'data' / 'sg-stats'


class SingaporeStatisticsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog = json.loads((DIRECTORY / 'catalog.json').read_text(encoding='utf-8'))
        cls.series = {row['id']: row for row in cls.catalog['series']}
        cls.bundles = {
            name: json.loads((DIRECTORY / name).read_text(encoding='utf-8'))
            for name in {row['file'] for row in cls.series.values()}
        }

    def observations(self, series_id):
        return self.bundles[self.series[series_id]['file']][series_id]

    def test_index_resolves_each_series_with_exact_numeric_coverage(self):
        self.assertEqual(len(self.series), len(self.catalog['series']))
        self.assertEqual(
            {key for bundle in self.bundles.values() for key in bundle},
            set(self.series),
        )
        self.assertEqual(
            {series['topic'] for series in self.series.values()},
            set(TOPICS),
        )
        self.assertEqual(
            set(self.catalog['datasets']),
            {dataset_id for datasets in TOPICS.values() for dataset_id in datasets},
        )
        self.assertTrue(set(self.catalog['featured']) <= set(self.series))
        for series_id, series in self.series.items():
            with self.subTest(series=series_id):
                records = self.observations(series_id)
                dates = [row[0] for row in records]
                numeric = [row[0] for row in records if row[2] != '']
                self.assertEqual(dates, sorted(set(dates)))
                self.assertEqual((dates[0], dates[-1]), (series['recordStart'], series['recordEnd']))
                self.assertEqual(len(numeric), series['observations'])
                self.assertEqual((numeric[0], numeric[-1]), (series['firstDate'], series['lastDate']))
                self.assertTrue(all(date.fromisoformat(row[0]) and row[3] in STATUSES for row in records))
                self.assertIn(series['riskMode'], ('level', 'yoy', 'year_change'))
                if series['frequency'] == 'Fiscal year':
                    self.assertTrue(all(row[0][5:] == '04-01' for row in records))

    def test_original_budgets_and_audited_actuals_keep_distinct_statuses(self):
        self.assertEqual(
            {row[3] for row in self.observations('MOF-ORIGINAL-BUDGET-TOTAL-EXPENDITURE')},
            {'original_budget'},
        )
        self.assertEqual(
            {row[3] for row in self.observations('AGD-AUDITED-OUTTURN-FISCAL-POSITION')},
            {'actual'},
        )


if __name__ == '__main__':
    unittest.main()
