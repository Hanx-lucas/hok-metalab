import hashlib
import json
import unittest
from pathlib import Path

from scripts.refresh_current import build, score_scene

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data/current'


class CurrentEdition(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.feed = json.loads((DATA/'feed.json').read_bytes())
        cls.receipts = json.loads((DATA/'receipts.json').read_bytes())

    def test_frozen_responses_reproduce_every_number(self):
        raw = {k: (DATA/'raw'/(k+'.json')).read_bytes() for k in self.receipts}
        for key, body in raw.items():
            self.assertEqual(hashlib.sha256(body).hexdigest(), self.receipts[key]['sha256'])
        self.assertEqual(build(raw, self.receipts), self.feed)

    def test_catalog_coverage_weights_and_sample_eligibility(self):
        ids = {h['id'] for h in self.feed['heroes']}
        self.assertEqual(len(ids), len(self.feed['heroes']))
        for scene, rows in {'arena': self.feed['arena'], **self.feed['daily']}.items():
            self.assertEqual({r['id'] for r in rows}, ids)
            self.assertEqual(len(rows), len(ids))
            for r in rows:
                if r['score'] is None:
                    self.assertTrue(r['reason'])
                    continue
                self.assertFalse(r['reason'])
                self.assertAlmostEqual(.65*r['E']+.35*r['B'], r['score'], places=6)
                self.assertLessEqual(r['score'], 100)
                self.assertGreaterEqual(r['score'], 0)
                if scene == 'arena':
                    self.assertGreaterEqual(r['n'], 30)
                    self.assertAlmostEqual(r['wRaw'], (10+r['wins'])/(20+r['n']), places=7)
                else:
                    self.assertIsNone(r['n'])
                    self.assertAlmostEqual(r['win'], r['wRaw'])

    def test_bp_years_preserve_missing_drafts(self):
        for row in self.feed['bpEvents']:
            self.assertEqual(row['blue']+row['red'], row['complete'])
            self.assertLessEqual(row['complete'], row['games'])

    def test_empty_pool_cannot_replace_edition(self):
        with self.assertRaisesRegex(ValueError, 'Too few'):
            score_scene([], self.feed['heroes'], True)
