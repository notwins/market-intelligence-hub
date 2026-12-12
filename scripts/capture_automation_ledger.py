"""Append public delivery and market-data evidence to one Singapore reporting day."""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import json
import re


SGT = timezone(timedelta(hours=8))
CONTENT = "https://notwins.github.io/market-intelligence-content/"
HUB = "https://notwins.github.io/market-intelligence-hub/"
PRICES = "https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/"
ARCHIVE_TAG = b'<script defer data-mih-archive-navigation src="/market-intelligence-hub/archive-navigation.js"></script>'
LANES = ("bond-credit-full", "us-earnings-full", "central-banks-policy-full")
SLOTS = {"0 2 * * *": "10:00", "0 6 * * *": "14:00", "0 10 * * *": "18:00", "50 15 * * *": "23:50"}
FLAGS = {"basis_review", "fetch_failed", "source_unverified"}
ID = re.compile(r"[a-z0-9][a-z0-9-]{0,143}")
DAY = re.compile(r"\d{4}-\d{2}-\d{2}")
HASH = re.compile(r"[a-f0-9]{64}")
ORIGINAL_DAILY_ID = re.compile(r"original-us-earnings-daily-(\d{4}-\d{2}-\d{2})")


def read(url):
    req = Request(url, headers={"User-Agent": "Market-Intel-Automation-Ledger", "Cache-Control": "no-cache"})
    with urlopen(req, timeout=15) as response:
        return response.read()


def stamp(value):
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed.astimezone(SGT).isoformat() if parsed.tzinfo else None


def date_value(value):
    return value if isinstance(value, str) and DAY.fullmatch(value) else None


def flag(status, detail, **evidence):
    return {"state": status, "detail": detail, **evidence}


def safe_check(function, *args):
    try:
        return function(*args)
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        return flag("unknown", "Public evidence could not be read.")


def weekly_credit(record):
    return record["id"].startswith("bond-credit-full-") and any(
        re.match(r"weekly\b", (record.get(field) or "").strip(), re.IGNORECASE)
        for field in ("category", "title")
    )


def original_earnings(day, read_bytes):
    manifest = json.loads(read_bytes(CONTENT + "data/original-reports.json"))
    if manifest["schema"] != 1 or not isinstance(manifest["records"], list):
        raise ValueError("Unknown original Earnings schema")
    ids = Counter(record["id"] for record in manifest["records"])
    candidates = []
    for record in manifest["records"]:
        report_id = record["id"]
        match = ORIGINAL_DAILY_ID.fullmatch(report_id)
        cutoff = stamp(record.get("cutoff_sgt"))
        received = stamp(record.get("verified_at_sgt"))
        path = f"original-reports/{report_id}/index.html"
        if (not match or ids[report_id] != 1 or record.get("channel") != "earnings"
                or record.get("edition_type") != "daily" or not cutoff
                or record.get("date") != match[1] or cutoff[:10] != match[1]
                or record.get("full_report_url") != path or not HASH.fullmatch(record.get("full_report_sha256") or "")
                or type(record.get("bytes")) is not int or record["bytes"] <= 0):
            continue
        if cutoff[:10] == day or (received and received[:10] == day):
            candidates.append((record, CONTENT + path, cutoff, received))
    return candidates


def research(day, read_bytes):
    feed = json.loads(read_bytes(CONTENT + "data/research-feed.json"))
    search = json.loads(read_bytes(CONTENT + "data/site-search.json"))
    if feed["schema_version"] != 1 or search["schema_version"] != 1:
        raise ValueError("Unknown public research schema")
    index_counts = Counter(entry["id"] for entry in search["entries"])
    index = {entry["id"]: entry for entry in search["entries"]}
    ids = Counter(record["id"] for record in feed["records"])
    candidates = []
    for record in feed["records"]:
        report_id = record["id"]
        cutoff = stamp(record.get("cutoff_sgt"))
        received = stamp(record.get("verified_at_sgt"))
        path = f"research/{report_id}/index.html"
        if (record.get("kind") != "complete-report" or not ID.fullmatch(report_id)
                or record.get("full_report_url") != path or not cutoff
                or not HASH.fullmatch(record.get("full_report_sha256") or "")):
            continue
        if cutoff[:10] == day or (received and received[:10] == day):
            candidates.append((record, CONTENT + path, cutoff, received))

    originals = safe_check(original_earnings, day, read_bytes)
    originals_available = isinstance(originals, list)
    if originals_available:
        candidates.extend(originals)

    def inspect(candidate):
        record, url, cutoff, received = candidate
        report_id = record["id"]
        index_id = "content-" + report_id
        original = ORIGINAL_DAILY_ID.fullmatch(report_id)
        entry = index.get(index_id, {})
        if ((not original and ids[report_id] != 1) or index_counts[index_id] != 1
                or entry.get("href") != url or entry.get("date") != record["cutoff_sgt"]
                or (original and entry.get("title") != record.get("title"))):
            return flag("failed", "The feed and search entry did not agree.")
        try:
            raw = read_bytes(url)
        except HTTPError as error:
            if error.code in (404, 410):
                return flag("failed", "The full report was missing at its public URL.")
            raise
        if original:
            valid = len(raw) == record["bytes"] and sha256(raw).hexdigest() == record["full_report_sha256"]
        else:
            valid = (raw.count(ARCHIVE_TAG) == 1
                     and sha256(raw.replace(ARCHIVE_TAG, b"", 1)).hexdigest() == record["full_report_sha256"])
        if not valid:
            return flag("failed", "The full report did not match its published hash.")
        title = record.get("title")
        return flag("passed", "Full report, feed and search verified.", post={
            "id": report_id, "title": title[:200] if isinstance(title, str) else report_id,
            "url": url, "cutoff_sgt": cutoff, "recorded_sgt": received,
        })

    with ThreadPoolExecutor(max_workers=6) as pool:
        checked = pool.map(lambda item: safe_check(inspect, item), candidates)
        results = {item[0]["id"]: result for item, result in zip(candidates, checked)}
    daily_ids = {record["id"] for record, _, cutoff, _ in candidates
                 if cutoff[:10] == day and not weekly_credit(record)}
    lanes = {}
    for lane in LANES:
        pattern = re.compile(rf"{lane}-{day}(?:-r(?:[2-9]|[1-9]\d+))?")
        matching = [result for key, result in results.items() if key in daily_ids and pattern.fullmatch(key)]
        original_id = f"original-us-earnings-daily-{day}"
        is_earnings = lane == "us-earnings-full"
        if is_earnings and original_id in daily_ids:
            matching.insert(0, results[original_id])
        if not matching:
            outcome = flag("failed", "No matching full daily edition in the public feed.")
        else:
            outcome = next((result for result in matching if result["state"] == "passed"), None)
            outcome = outcome or next((result for result in matching if result["state"] == "unknown"), matching[0])
        if (is_earnings and not originals_available and outcome["state"] != "passed"
                and "content-" + original_id in index):
            outcome = flag("unknown", "The original Earnings manifest could not be read.")
        lanes[lane] = {key: value for key, value in outcome.items() if key != "post"}
        if "post" in outcome:
            lanes[lane]["post_id"] = outcome["post"]["id"]
    posts = sorted((result["post"] for result in results.values() if "post" in result),
                   key=lambda post: (post["recorded_sgt"] or post["cutoff_sgt"], post["id"]))
    return {"lanes": lanes, "posts": posts}


def prices(day, read_bytes):
    manifest = json.loads(read_bytes(PRICES + "manifest.json"))["latest"]
    path = manifest["path"]
    if not re.fullmatch(r"latest/\d{4}/[A-Za-z0-9_.-]+\.json", path):
        raise ValueError("Invalid price manifest")
    raw = read_bytes(PRICES + path)
    if sha256(raw).hexdigest() != manifest["sha256"]:
        return {"refresh": flag("failed", "The published file did not match its manifest."),
                "quality": flag("unknown", "The file failed integrity verification.")}
    data = json.loads(raw)
    refreshed = stamp(data["generated_at"])
    quotes = data["quotes"]
    if not refreshed or not isinstance(quotes, dict):
        raise ValueError("Invalid published price data")
    exceptions = [{"symbol": name.upper(), "state": quote["status"], "date": date_value(quote.get("date"))}
                  for name, quote in sorted(quotes.items()) if re.fullmatch(r"[A-Za-z0-9.^=_-]{1,24}", name)
                  and quote.get("status") in FLAGS]
    same_day = refreshed[:10] == day
    return {
        "refresh": flag("passed" if same_day else "unknown", "Published snapshot matches its manifest hash.",
                        refreshed_sgt=refreshed, instruments=len(quotes)),
        "quality": flag("failed" if exceptions else "passed" if same_day else "unknown",
                        f"{len(exceptions)} quote exceptions in the last verified snapshot.", exceptions=exceptions),
    }


def mas(day, read_bytes):
    source = json.loads(read_bytes(HUB + "data/sgs-daily-status.json"))
    attempt = stamp(source.get("last_attempt"))
    today = attempt and attempt[:10] == day
    state = ("passed" if source["status"] == "ok" else "failed") if today else "unknown"
    return flag(state, {"passed": "MAS source check completed.", "failed": "MAS reported a source check failure.",
                        "unknown": "No same-day MAS check in the public status."}[state],
                attempted_sgt=attempt, observation_date=date_value(source.get("latest_observation_date")))


def wsj(day, read_bytes):
    source = json.loads(read_bytes(HUB + "data/wsj-treasury-dashboard.json"))
    snapshot = date_value(source.get("as_of"))
    verified = date_value(source.get("verified_on_sgt"))
    quotes = source.get("quotes")
    count = len(quotes) if isinstance(quotes, list) else 0
    today = verified == day and snapshot and count > 0
    return flag("passed" if today else "unknown", "Dated WSJ Treasury snapshot.",
                observation_date=snapshot, verified_on_sgt=verified, quotes=count)


def capture(day, checked, slot, run_id, read_bytes=read):
    checks = (research, prices, mas, wsj)
    with ThreadPoolExecutor(max_workers=len(checks)) as pool:
        report_data, share_data, sgs, treasury = pool.map(lambda check: safe_check(check, day, read_bytes), checks)
    if "lanes" not in report_data:
        report_data = {"lanes": {lane: report_data for lane in LANES}, "posts": []}
    if checked[:10] == day and checked[11:16] < "09:00":
        for lane, outcome in report_data["lanes"].items():
            if outcome["detail"] == "No matching full daily edition in the public feed.":
                report_data["lanes"][lane] = flag("scheduled", "The morning publisher window has not opened.")
    if "refresh" not in share_data:
        share_data = {"refresh": share_data, "quality": share_data}
    output = {"checked_at_sgt": checked, "scheduled_sgt": slot, **report_data,
              "feeds": {"prices": share_data["refresh"], "price_quality": share_data["quality"],
                        "mas": sgs, "wsj": treasury}}
    if run_id:
        output["run_url"] = f"https://github.com/notwins/market-intelligence-hub/actions/runs/{run_id}"
    return output


def append(archive, day, key, make_snapshot):
    path = archive / "days" / f"{day}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    data = json.loads(path.read_bytes()) if path.exists() else {"schema_version": 1, "day": day, "checks": {}}
    if data["schema_version"] != 1 or data["day"] != day:
        raise ValueError("Refusing to replace incompatible public history")
    if key in data["checks"]:
        return path
    data["checks"][key] = make_snapshot()
    with NamedTemporaryFile("w", encoding="utf-8", newline="\n", dir=path.parent, delete=False) as temporary:
        json.dump(data, temporary, ensure_ascii=False, indent=2, sort_keys=True)
        temporary.write("\n")
    Path(temporary.name).replace(path)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--schedule", choices=["", *SLOTS], default="")
    parser.add_argument("--run-id", default="")
    args = parser.parse_args()
    if args.run_id and not re.fullmatch(r"\d+", args.run_id):
        parser.error("Invalid GitHub run ID")
    checked = datetime.now(SGT)
    slot = SLOTS.get(args.schedule)
    day = checked.date().isoformat()
    if slot and checked.strftime("%H:%M") < slot:
        day = (checked.date() - timedelta(days=1)).isoformat()
    key = slot.replace(":", "") if slot else f"manual-{args.run_id or checked.strftime('%H%M%S%f')}"
    print(append(args.archive, day, key, lambda: capture(day, checked.isoformat(timespec="seconds"), slot, args.run_id)))


if __name__ == "__main__":
    main()
