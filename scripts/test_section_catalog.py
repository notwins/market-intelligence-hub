import json
import re
import tempfile
import unittest
from pathlib import Path

from build_section_catalog import CATALOG, build_catalog, entries


class SectionCatalogTests(unittest.TestCase):
    def test_includes_public_documents_and_view_routes_only(self):
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory)
            pages = {
                CATALOG: '<script type="application/json" id="section-directory">[]</script>',
                'index.html': '<title>Home</title><script src="legacy-redirect.js?v=1"></script>',
                'desk.html': '<title>Desk</title><button data-mode="briefing">Read</button>'
                             '<button data-mode="markets"><span>◆</span>Prices &amp; charts</button>',
                'v4.html': '<title>Market Intel</title><button data-view="history/yield">Yields</button>'
                           '<script>`<button data-view="irrelevant">Template</button>`</script>',
                'research/sample/index.html': '<title>Research &lt;/script&gt; sample</title>',
                'legal/terms.html': '<title>Terms</title>',
                'tools/accumulator-saved-pricing.html': '<title>Private</title>',
            }
            for name, html in pages.items():
                file = site / name
                file.parent.mkdir(exist_ok=True, parents=True)
                file.write_text(html, encoding='utf-8')
            rows = {row[0]: row[1:] for row in entries(site)}
            self.assertEqual(rows['desk.html#markets'], ['Desk · Prices & charts', 'Hub pages', False])
            self.assertEqual(rows['research/sample/index.html'], ['Research </script> sample', 'Hub archive', True])
            self.assertIn('v4.html#history/yield', rows)
            self.assertIn('legal/terms.html', rows)
            self.assertEqual(rows[CATALOG], [CATALOG, 'Reference', True])
            self.assertFalse({'index.html', 'v4.html#irrelevant', 'tools/accumulator-saved-pricing.html'} & rows.keys())
            build_catalog(site)
            result = (site / CATALOG).read_text(encoding='utf-8')
            data = re.search(r'id="section-directory">(.*)</script>', result)[1]
            self.assertNotIn('</script>', data)
            self.assertEqual(json.loads(data), entries(site))
            build_catalog(site)
            self.assertEqual((site / CATALOG).read_text(encoding='utf-8'), result)


if __name__ == '__main__':
    unittest.main()
