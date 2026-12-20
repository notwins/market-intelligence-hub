"""Read the underlying H.10/H.15 releases if FRED CSV delivery is unavailable.

These are the Board's own SDMX packages. Keep the actual retrieval route
separate from the FRED series identifier. Never mix releases in one extract.
"""
import hashlib
from io import BytesIO
import math
from urllib.request import Request, urlopen
from xml.etree import ElementTree
from zipfile import ZipFile

URL = 'https://www.federalreserve.gov/datadownload/Output.aspx?rel={}&filetype=zip'
MAPPING = {
    **{'RXI$US_N.B.'+c: 'DEXUS'+c for c in ('AL','EU','NZ','UK')},
    **{'RXI_N.B.'+c: 'DEX'+c+'US' for c in
       'BZ CA CH DN HK IN KO MA MX NO SD SF SI SL SZ TA TH'.split()},
    'RXI_N.B.JA': 'DEXJPUS',
    'RXI_N.B.VES': 'DEXVZUS',
    **{f'RIFLGFCY{n:02}_N.B': f'DGS{n}' for n in (1,2,3,5,7,10,20,30)},
    **{f'RIFLGFCM{n:02}_N.B': f'DGS{n}MO' for n in (1,3,6)},
    **{f'RIFLGFCY{n:02}_XII_N.B': f'DFII{n}' for n in (5,7,10,20,30)},
}


def download(rel):
    with urlopen(Request(URL.format(rel), headers={"User-Agent":"MarketIntel/1.0 (+https://notwins.github.io/market-intelligence-hub/)"}), timeout=55) as res:
        package = res.read(16_000_001)
    if len(package) > 16_000_000:
        raise ValueError('Unexpected Board release size')
    return package


def extract(rel, first, today, fetch=download):
    from datetime import date
    package = fetch(rel)
    raw = {}
    with ZipFile(BytesIO(package)) as z:
        item = z.getinfo(rel+'_data.xml')
        if item.file_size > 180_000_000:
            raise ValueError('Unexpected size of release XML')
        with z.open(item) as xml:
            code = None
            for event, node in ElementTree.iterparse(xml, events=('start','end')):
                if event == 'start' and node.tag.endswith('}Series'):
                    code = MAPPING.get(node.get('SERIES_NAME')) if node.get('FREQ') == '9' else None
                    if code:
                        if code in raw or code.startswith('DEX') != (rel == 'H10'):
                            raise ValueError('Unexpected Board series '+code)
                        raw[code] = {}
                elif event == 'end':
                    if code and node.tag.endswith('}Obs'):
                        d = node.get('TIME_PERIOD')
                        if first <= d <= today.isoformat():
                            if d in raw[code] or date.fromisoformat(d).isoformat() != d:
                                raise ValueError('Duplicate or malformed Board observation')
                            value = None
                            if node.get('OBS_STATUS') == 'A':
                                value = float(node.get('OBS_VALUE'))
                                if not math.isfinite(value) or (value <= 0 if rel == 'H10' else not -10 <= value <= 100):
                                    raise ValueError('Invalid Board value '+code+' '+d)
                            raw[code][d] = value
                    if node.tag.endswith('}Series'):
                        code = None
                    node.clear()
    return raw, {'release':rel,'url':URL.format(rel),'sha256':hashlib.sha256(package).hexdigest()}
