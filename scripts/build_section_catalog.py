"""Index the URLs of the public Hub HTML in the staged Pages artifact."""
import json
import re
from html.parser import HTMLParser


CATALOG = 'section-catalog.html'
ROUTERS = {'desk.html': 'data-mode', 'v2.html': 'data-view', 'v4.html': 'data-view'}
ARCHIVES = ('data/', 'research/', 'market-understanding/')
PRIVATE = {'tools/accumulator-saved-pricing.html', 'stocks-beta2-connect.html'}


class Page(HTMLParser):
    def __init__(self, html, route_attribute):
        super().__init__()
        self.route_attribute = route_attribute
        self.title = ''
        self.routes = {}
        self.redirect = False
        self.reading_title = False
        self.route = None
        self.label = ''
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'title':
            self.reading_title = True
        elif tag == 'script':
            script = (attrs.get('src') or '').split('?', 1)[0].rsplit('/', 1)[-1]
            self.redirect |= script == 'legacy-redirect.js'
        elif tag == 'button' and self.route_attribute:
            route = attrs.get(self.route_attribute) or ''
            if re.fullmatch(r'[a-z0-9-]+(?:/[a-z0-9-]+)?', route):
                self.route, self.label = route, ''

    def handle_endtag(self, tag):
        if tag == 'title':
            self.reading_title = False
        elif tag == 'button' and self.route:
            self.routes[self.route] = re.sub(r'^\W+', '', ' '.join(self.label.split()))
            self.route = None

    def handle_data(self, data):
        if self.reading_title:
            self.title += data
        if self.route:
            self.label += data


def entries(site):
    rows = []
    for file in sorted(site.rglob('*.html')):
        path = file.relative_to(site).as_posix()
        if path in PRIVATE:
            continue
        page = Page(file.read_text(encoding='utf-8'), ROUTERS.get(path))
        if page.redirect:
            continue
        title = ' '.join(page.title.split()) or path
        title = re.split(r'\s+[·|]\s+Market Intel(?:ligence Hub)?\b', title, maxsplit=1)[0]
        archived = path.startswith(ARCHIVES) and path != 'market-understanding/index.html'
        category = 'Hub archive' if archived else 'Tools' if path.startswith('tools/') else (
            'Reference' if path.startswith('legal/') or path == CATALOG else 'Hub pages')
        if path == 'v4.html':
            title = 'V4 workspace'
            page.routes.update({'history': 'History', 'master': 'Security master'})
        if path == 'v2.html':
            title = 'V2 workspace'
        if page.routes:
            for route, label in page.routes.items():
                rows.append([path + '#' + route, title + ' · ' + (label or route), category, False])
        else:
            rows.append([path, title, category, archived or path == CATALOG])
    return rows


def build_catalog(site):
    path = site / CATALOG
    if not path.is_file():
        return
    source = path.read_text(encoding='utf-8')
    payload = json.dumps(entries(site), ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
    marker = r'(<script type="application/json" id="section-directory">)[^<]*(</script>)'
    result, count = re.subn(marker, lambda match: match[1] + payload + match[2], source)
    if count != 1:
        raise ValueError('Expected one section directory in ' + CATALOG)
    path.write_text(result, encoding='utf-8', newline='\n')
