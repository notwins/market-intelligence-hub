from html.parser import HTMLParser
from pathlib import Path
import struct
import unittest

from audit_pages_artifact import protected_paths

SITE = Path(__file__).resolve().parents[1] / 'site'
LEGACY_REDIRECTS = {'v1.html', 'v3.html', 'v3-backup.html', 'v3-settings-preview.html'}
ICON_SIZES = {'icon': 32, 'apple-touch-icon': 180}


class IconLinks(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.icons = {}
        html = page.read_text(encoding='utf-8-sig')
        self.feed(html[:html.lower().index('</head>')])

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        rel = values.get('rel', '')
        if tag == 'link' and rel in ICON_SIZES:
            self.icons.setdefault(rel, []).append(values)


class PageFaviconTests(unittest.TestCase):
    def test_current_pages_declare_distinct_matching_favicon_and_home_screen_icons(self):
        protected = protected_paths(SITE)
        matched = {}
        for page in sorted(SITE.rglob('*.html')):
            name = page.relative_to(SITE).as_posix()
            if name in protected:
                continue
            with self.subTest(page=name):
                links = IconLinks(page).icons
                self.assertEqual(links.keys(), ICON_SIZES.keys())
                paths = {}
                for rel, size in ICON_SIZES.items():
                    self.assertEqual(len(links[rel]), 1)
                    link = links[rel][0]
                    self.assertEqual(link['sizes'], f'{size}x{size}')
                    image = (page.parent / link['href']).resolve()
                    self.assertTrue(image.is_relative_to(SITE))
                    self.assertTrue(image.name.endswith(f'-{size}.png'))
                    with image.open('rb') as png:
                        header = png.read(24)
                    self.assertEqual(header[:16], b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR')
                    self.assertEqual(struct.unpack('>II', header[16:24]), (size, size))
                    paths[rel] = image.with_name(image.name.rsplit('-', 1)[0])
                self.assertEqual(paths['icon'], paths['apple-touch-icon'])
                if name not in LEGACY_REDIRECTS:
                    self.assertNotIn(paths['icon'], matched, matched.get(paths['icon']))
                    matched[paths['icon']] = name
