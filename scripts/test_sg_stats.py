"""Keep shipped SG-STATS series, coverage and fiscal vintages in agreement."""

import json
import unittest
from datetime import date
from pathlib import Path

from import_sg_stats import STATUSES, TOPICS, publication_license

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
            set(TOPICS) - {'institutions'},
        )
        self.assertEqual(
            set(self.catalog['datasets']),
            {series['dataset'] for series in self.series.values()},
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

    def test_public_bundles_and_risk_indexes_match_licensed_catalog(self):
        for dataset in self.catalog['datasets'].values():
            self.assertTrue(publication_license(dataset['sourceUrl']))
            self.assertEqual(dataset['licenseUrl'], publication_license(dataset['sourceUrl']))
            self.assertEqual(dataset['accessedOn'], self.catalog['retrievedOn'])
        for withheld in ('MOF-ORIGINAL-BUDGET', 'AGD-AUDITED-OUTTURN', 'GIC-REAL-RETURN'):
            self.assertNotIn(withheld, self.catalog['datasets'])
        for years in (5, 10, 15, 20):
            risk = json.loads((DIRECTORY / f'risk-{years}.json').read_text(encoding='utf-8'))
            self.assertEqual(set(risk['series']), set(self.series))
            self.assertTrue(all(row['id'] in self.series for row in risk['crossings']))
        self.assertEqual(
            {p.name for p in DIRECTORY.glob('*.json')},
            {'catalog.json', 'risk-5.json', 'risk-10.json', 'risk-15.json', 'risk-20.json'} | self.bundles.keys(),
        )

    def test_open_budget_retain_actual_revised_and_original_source_labels(self):
        statuses = {row[3] for row in self.observations('MOF-FISCAL-OVERALL-FISCAL-POSITION') if row[2]}
        self.assertTrue({'actual', 'revised_estimate', 'budget_estimate'} <= statuses)


if __name__ == '__main__':
    unittest.main()
