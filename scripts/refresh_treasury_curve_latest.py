"""Keep a small, public window of U.S. Treasury's daily par yields for Watchlist estimates."""

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen

from import_ust_curves import SOURCE_URL, YEARS, annual_url, parse_csv

DESTINATION = Path(__file__).resolve().parents[1] / 'site/data/treasury-curve-latest.json'


def refresh(destination, today):
    start = today - timedelta(days=45)
    observations = []
    for year in range(start.year, today.year + 1):
        request = Request(annual_url(year), headers={'Accept': 'text/csv', 'User-Agent': 'Market-Intelligence-Hub/1.0'})
        with urlopen(request, timeout=20) as response:
            raw = response.read(1_000_001)
        if len(raw) > 1_000_000:
            raise ValueError('Treasury CSV exceeded the size limit')
        # The current-year release can open with holidays. Retain the last complete prior-year curve.
        if year == today.year and today.month == 1 and today.day <= 3 and len(raw.splitlines()) <= 1:
            continue
        rows, _ = parse_csv(raw, year, today)
        observations.extend(row for row in rows if row['date'] >= start.isoformat() and row['values'][8] is not None)
    if not observations:
        raise ValueError('No recent U.S. Treasury par yields')
    snapshot = {'schema_version': 1, 'source_url': SOURCE_URL, 'tenors': YEARS, 'observations': observations}
    if destination.exists():
        previous = json.loads(destination.read_text(encoding='utf-8'))
        if observations[-1]['date'] < previous['observations'][-1]['date']:
            raise ValueError('The Treasury observation date regressed. Retained the prior snapshot.')
        if snapshot == previous:
            return observations[-1]['date']
    candidate = destination.with_suffix('.tmp')
    try:
        candidate.write_text(json.dumps(snapshot, indent=2)+'\n', encoding='utf-8')
        candidate.replace(destination)
    finally:
        candidate.unlink(missing_ok=True)
    return observations[-1]['date']


if __name__ == '__main__':
    date = refresh(DESTINATION, datetime.now(timezone.utc).date())
    print(f'U.S. Treasury par yields through {date}.')
