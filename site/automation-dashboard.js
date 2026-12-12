(() => {
  "use strict";
  const firstDay = "2026-11-27";
  const morningStart = "2026-12-11";
  const releaseCheckStart = "2026-12-04";
  const releaseCheckWindows = [
    ["04:30", "Release checklist audit", "Review outstanding publications, UI changes and new sections."],
    ["05:30", "Release progress recheck", "Verify a completed deployment before advancing. Do not duplicate a running batch."],
    ["06:30", "Release progress recheck", "Advance eligible work after verification, or record all done if the queue is clear."]
  ];
  const releaseChecklist = "#release-checklist-title";
  const dayMs = 86400000;
  const content = "https://notwins.github.io/market-intelligence-content/";
  const priceRoot = "https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/";
  const ledgerRoot = "https://raw.githubusercontent.com/notwins/market-intelligence-hub/automation-history/days/";
  const research = "market-understanding/#automated-research";
  const links = {
    prices: "https://github.com/notwins/market-intelligence-hub/actions/workflows/share-prices.yml",
    mas: "data/sgs-daily-status.json",
    wsj: "data/wsj-treasury-dashboard.json"
  };
  const archivedFeeds = {
    prices: ["Share-price refresh", "prices"],
    price_quality: ["Share-price data checks", "prices"],
    mas: ["MAS SGS refresh", "mas"],
    wsj: ["WSJ Treasury check", "wsj"]
  };
  const channels = [
    { label: "Bonds & Credit", title: "Global Markets & Credit", stem: "bond-credit-full", produce: "07:20", upload: "08:30" },
    { label: "Earnings / Companies", title: "US Earnings", stem: "us-earnings-full", produce: "07:00", upload: "08:00" },
    { label: "Central Banks", title: "Central Banks, Rates & FX", stem: "central-banks-policy-full", produce: "07:10", upload: "08:15" }
  ];
  const morningChannels = [...channels].sort((a, b) => a.produce.localeCompare(b.produce));
  const checkpoints = [
    ["07:45", "Readiness target", "Check producer handoffs. Complete all three HTML validations before 08:00."],
    ["08:00", "First scheduled upload", "US Earnings uploads at 08:00. Central Banks and Credit have separate 08:15 and 08:30 upload runs. Each release waits for any active Pages build."],
    ["08:45", "Credit run delivery checkpoint", "The 08:30 Credit run also checks the three current public reports, the public feed, search and Hub links. Recover missing eligible reports in that run."],
    ["09:00", "Morning PDF", "Use the latest verified edition of each report. Show any missing or older edition with its date."],
    ["11:00", "Recovery only", "Recheck missing or held public editions. Already verified releases require no duplicate upload."],
    ["13:00", "Afternoon PDF", "Refresh all three report sections from the latest verified editions after recovery."]
  ];
  const timelineLanes = ["US Treasuries", "Singapore SGS", "Releases & publisher", ...channels.map(channel => channel.label),
    "Share prices", "Price checks"];
  const researchViews = [
    ["Research Explained · automated editions", research],
    ["Daily Automations · Published posts", "#published-title"],
    ["Hub site search", "search.html"],
    ["Public research index", content]
  ];
  const priceViews = [
    ["Market Desk · Stock prices", "desk.html#stock-prices"],
    ["Cross-Market History Beta 2 · Watchlist shares table", "cross-market-history-beta2.html#watchlist-title"],
    ["Stocks Beta 2 · company price cards and their price-history tables", "stocks-beta2.html"]
  ];
  const researchFeed = ["Public research feed", content + "data/research-feed.json"];
  const priceManifest = ["Public closing-price manifest", priceRoot + "manifest.json"];
  const publication = "Full HTML editions and publication records go to the Market Intelligence Content site. Its public feed and search index supply the Hub readers.";
  const flows = {
    wsj: {
      lane: 1, icon: "≋", color: "#8fcfff",
      source: ["WSJ Treasury market data · dated bill, note and bond quotes", "https://www.wsj.com/market-data/bonds/treasuries"],
      destination: "The check reads the Hub’s saved WSJ Treasury snapshot. Quote dates are carried into the displayed bid, ask and asked yield.",
      views: [["Market Desk · US T-bill cards", "desk.html#pulse-yields"],
        ["Market Desk · US Treasury yield curve and WSJ bond prices and asked yields table", "desk.html#yield-curves"],
        ["Bonds Beta · instrument detail’s latest saved WSJ quote", "bonds-beta.html"]]
    },
    mas: {
      lane: 2, icon: "▥", color: "#76dfcc",
      source: ["MAS · SGS Benchmark Issue Closing Levels", "https://eservices.mas.gov.sg/statistics/fdanet/SgsBenchmarkIssuePrices.aspx"],
      destination: "Benchmark yields, prices and history go to the Hub’s SGS snapshot. The refresh writes a separate status file and updates the SGS rows in the Desk data.",
      output: ["Public SGS snapshot", "data/sgs-daily-snapshot.json"],
      views: [["Market Desk · Singapore T-bill cards and SGS yield curve", "desk.html#yield-curves"],
        ["Market Desk · daily SGS yields and historical prices", "desk.html#yields"],
        ["Historical Charts · SGS yields and prices", "v4.html#history/yield"],
        ["Cross-Market History Beta 2 · Market moves", "cross-market-history-beta2.html#market-title"]]
    },
    releaseCheck: {
      lane: 3, icon: "✓", color: "#b6e4c8",
      source: ["Public Hub Pages runs", "https://github.com/notwins/market-intelligence-hub/actions/workflows/publish.yml"],
      destination: "Checks missing publications, UI changes and new sections. Eligible work is grouped in batches of up to three, with one deployment per batch.",
      output: ["Release checklist and verification rules", releaseChecklist],
      views: [["Daily Automations · release checklist", releaseChecklist],
        ["Daily Automations · published posts", "#published-title"]]
    },
    publisher: {
      lane: 3, icon: "↗", color: "#d0b7ff",
      source: ["Reviewed, dated research briefs for the three daily editions", research],
      destination: publication,
      output: researchFeed,
      views: researchViews
    },
    "bond-credit-full": {
      lane: 4, icon: "▤", color: "#f4c583",
      source: ["Global Markets & Credit Research brief and its dated macro, rates and credit sources", research],
      destination: "The Bonds & Credit edition is published as a standalone HTML report and listed in the public research feed and index.",
      output: researchFeed,
      views: researchViews,
      reportTables: "Within the edition, look for Treasury yields, issuance and credit exhibits. Tables vary by date."
    },
    "us-earnings-full": {
      lane: 5, icon: "▦", color: "#ffb4cb",
      source: ["US Earnings Command Centre brief and its dated company, earnings and market sources", research],
      destination: "The Earnings / Companies edition is published as a standalone HTML report and listed in the public research feed and index.",
      output: researchFeed,
      views: researchViews,
      reportTables: "Within the edition, look for earnings, company movers and market exhibits. Tables vary by date."
    },
    "central-banks-policy-full": {
      lane: 6, icon: "▰", color: "#a8bfff",
      source: ["Central Banks, Rates, FX & US Administration brief and its dated policy and market sources", research],
      destination: "The Central Banks edition is published as a standalone HTML report and listed in the public research feed and index.",
      output: researchFeed,
      views: researchViews,
      reportTables: "Within the edition, look for policy decisions, rates, FX and event exhibits. Tables vary by date."
    },
    prices: {
      lane: 7, icon: "↟", color: "#a5e598",
      source: ["Yahoo Finance · completed daily closes for instruments in the public feed", "https://finance.yahoo.com/"],
      destination: "Verified close snapshots are indexed by the public market-prices manifest. The workflow is scheduled at 08:30 and 23:00 SGT. Observed snapshots are shown at their recorded times.",
      output: priceManifest,
      views: priceViews
    },
    priceQuality: {
      lane: 8, icon: "◎", color: "#f9b696",
      source: ["Daily closing-prices workflow · instrument identity, price basis and quote status", links.prices],
      destination: "Quote status travels with the price snapshot. When the feed retains a prior valid close, it keeps that close’s original date.",
      output: priceManifest,
      views: [["Daily Automations · Saved checks", "#archive-title"], ...priceViews]
    }
  };
  const historicalWindows = [["09:00", "Daily public publisher"], ["13:00", "Publisher retry"], ["17:00", "Publisher verification"]];
  const nextSteps = [...checkpoints.map(([time, label]) => [time, label]),
    ...morningChannels.flatMap(lane => [[lane.produce, lane.title + " producer"], [lane.upload, lane.title + " upload"]])]
    .sort(([a], [b]) => a.localeCompare(b));
  const labels = { passed: "Passed", failed: "Failed / missed", scheduled: "Scheduled", unknown: "Unverified" };
  const laneLabels = { passed: "LIVE", failed: "STALE", scheduled: "WAITING", unknown: "UNVERIFIED" };
  const quoteIssues = { basis_review: "price-basis review", fetch_failed: "quote fetch failed", source_unverified: "source unverified" };
  const originalDailyId = /^original-us-earnings-daily-(\d{4}-\d{2}-\d{2})$/;
  const archiveTag = '<script defer data-mih-archive-navigation src="/market-intelligence-hub/archive-navigation.js"></script>';
  const sgtFormatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
  const dateFormatter = new Intl.DateTimeFormat("en-SG", {
    timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric"
  });
  const shortFormatter = new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", day: "numeric", month: "short" });
  const monthFormatter = new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", month: "long", year: "numeric" });
  const exactCutoff = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/;

  function stamp(value) {
    if (value == null) return {};
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return {};
    const [day, time] = sgtFormatter.format(date).split(" ");
    return { day, time };
  }

  function shift(day, offset) {
    return new Date(Date.parse(day) + offset * dayMs).toISOString().slice(0, 10);
  }

  function shiftMonth(month, offset) {
    const date = new Date(month + "-01");
    date.setUTCMonth(date.getUTCMonth() + offset);
    return date.toISOString().slice(0, 7);
  }

  function outcomeState(day) {
    return day.failed ? "failed" : day.unknown ? "unknown" : day.scheduled ? "scheduled" : "passed";
  }

  function feedFacts(result) {
    return [result?.detail, result?.observation_date && `Observation ${result.observation_date}`,
      result?.refreshed_sgt && `Snapshot ${stamp(result.refreshed_sgt).day} ${stamp(result.refreshed_sgt).time} SGT`,
      result?.exceptions?.map(row => row.symbol + " " + row.state.replaceAll("_", " ")).join(" · ")].filter(Boolean);
  }

  function archivedMarketRows(day, checks) {
    return Object.entries(archivedFeeds).flatMap(([key, [label, link]]) => {
      const available = checks.filter(check => {
        if (!Object.hasOwn(labels, check.feeds?.[key]?.state)) return false;
        if (key !== "price_quality") return true;
        const snapshotDay = stamp(check.feeds.prices?.refreshed_sgt).day;
        return !snapshotDay || snapshotDay === day;
      });
      const latest = available.at(-1);
      if (!latest) return [];
      // A late snapshot can lack same-day evidence. Keep the last known outcome for that day.
      const check = available.findLast(entry => ["passed", "failed"].includes(entry.feeds[key].state)) || latest;
      const result = check.feeds[key];
      const when = stamp(check.checked_at_sgt);
      const observed = result.attempted_sgt || result.refreshed_sgt ||
        (key === "price_quality" ? check.feeds.prices?.refreshed_sgt : result.verified_on_sgt);
      const facts = feedFacts(result);
      const summary = !result.observation_date && !result.refreshed_sgt && !result.exceptions?.length ?
        result.detail : facts.slice(1).join(" · ");
      return [{ kind: key === "price_quality" ? "priceQuality" : key, time: when.time, observed, label, state: result.state, link: links[link],
        summary, detail: [`Saved check observed ${when.day} at ${when.time} SGT`, ...facts].join(" · ") }];
    });
  }

  function datesThrough(day) {
    const count = Math.round((Date.parse(day) - Date.parse(firstDay)) / dayMs) + 1;
    return Array.from({ length: Math.max(0, count) }, (_, index) => shift(day, -index));
  }

  function weeklyCredit(record) {
    return /^bond-credit-full-/.test(record.id) &&
      [record.category, record.title].some(value => /^weekly\b/i.test(value?.trim() || ""));
  }

  function collectPublished(feed, search) {
    if (feed.schema_version !== 1 || search.schema_version !== 1 ||
        !Array.isArray(feed.records) || !Array.isArray(search.entries)) throw new Error("Unavailable records");
    const indexed = new Map();
    for (const entry of search.entries) {
      if (!indexed.has(entry.id)) indexed.set(entry.id, []);
      indexed.get(entry.id).push(entry);
    }
    return feed.records.filter(record => record.kind === "complete-report" && /^[a-z0-9][a-z0-9-]{0,143}$/.test(record.id) &&
      /^[a-f0-9]{64}$/.test(record.full_report_sha256) && record.assets?.["index.html"] === record.full_report_sha256 &&
      record.full_report_url === `research/${record.id}/index.html` && exactCutoff.test(record.cutoff_sgt) &&
      Number.isFinite(Date.parse(record.cutoff_sgt)))
      .map(record => {
        const url = content + record.full_report_url;
        const entries = indexed.get(`content-${record.id}`) || [];
        return { ...record, url, indexOK: entries.length === 1 &&
          entries[0].href === url && entries[0].date === record.cutoff_sgt && entries[0].title === record.title };
      });
  }

  function collectOriginalEarnings(manifest, search) {
    if (manifest?.schema !== 1 || !Array.isArray(manifest.records)) return [];
    const ids = new Map();
    const indexed = new Map();
    for (const record of manifest.records) ids.set(record.id, (ids.get(record.id) || 0) + 1);
    for (const entry of search.entries) {
      const entries = indexed.get(entry.id) || [];
      entries.push(entry);
      indexed.set(entry.id, entries);
    }
    return manifest.records.flatMap(record => {
      const date = originalDailyId.exec(record.id)?.[1];
      const path = `original-reports/${record.id}/index.html`;
      if (!date || date !== record.date || record.channel !== "earnings" || record.edition_type !== "daily" ||
          ids.get(record.id) !== 1 || record.full_report_url !== path ||
          !/^[a-f0-9]{64}$/.test(record.full_report_sha256) || !Number.isSafeInteger(record.bytes) || record.bytes <= 0 ||
          !exactCutoff.test(record.cutoff_sgt) || !Number.isFinite(Date.parse(record.cutoff_sgt)) ||
          stamp(record.cutoff_sgt).day !== date) return [];
      const url = content + path;
      const entries = indexed.get(`content-${record.id}`) || [];
      return [{ ...record, url, originalEarnings: true, indexOK: entries.length === 1 &&
        entries[0].href === url && entries[0].date === record.cutoff_sgt && entries[0].title === record.title }];
    });
  }

  function groupDaily(posts) {
    const editions = new Map();
    for (const channel of channels) {
      const idPattern = new RegExp(`^${channel.stem}-(\\d{4}-\\d{2}-\\d{2})(?:-r([2-9]|[1-9]\\d+))?$`);
      for (const edition of posts) {
        if (weeklyCredit(edition)) continue;
        const match = edition.originalEarnings && channel.stem === "us-earnings-full" ?
          originalDailyId.exec(edition.id) : idPattern.exec(edition.id);
        const revision = Number(match?.[2] || 1);
        if (!match || !Number.isSafeInteger(revision) || stamp(edition.cutoff_sgt).day !== match[1] || match[1] < firstDay) continue;
        const key = `${match[1]}/${channel.stem}`;
        if (!editions.has(key)) editions.set(key, []);
        editions.get(key).push({ ...edition, revision });
      }
    }
    for (const editionsForDay of editions.values()) {
      editionsForDay.sort((a, b) => b.revision - a.revision || b.cutoff_sgt.localeCompare(a.cutoff_sgt));
      // An indexed original is the canonical link for an equivalent edition.
      const newest = editionsForDay[0];
      const original = editionsForDay.findIndex(record => record.originalEarnings && record.indexOK &&
        record.cutoff_sgt >= newest.cutoff_sgt);
      if (original > 0) editionsForDay.unshift(...editionsForDay.splice(original, 1));
    }
    return editions;
  }

  function collectRecords(feed, search, originals) {
    return groupDaily([...collectPublished(feed, search), ...collectOriginalEarnings(originals, search)]);
  }

  function timeState(day, time, clock) {
    return day === clock.day && time > clock.time ? "scheduled" : "unknown";
  }

  function uploadTime(channel, day) {
    return day >= morningStart ? channel.upload : "09:00";
  }

  function fallbackEdition(channel, day, evidence) {
    const prefix = "/" + channel.stem;
    const earlier = Array.from(evidence.editions || [])
      .filter(([key]) => key.endsWith(prefix) && key.slice(0, 10) <= day)
      .sort(([a], [b]) => b.localeCompare(a));
    return earlier.flatMap(([, records]) => records).find(record => record.indexOK && evidence.files.get(record.id) === true);
  }

  function reportOutcome(channel, day, clock, evidence) {
    const candidates = evidence.editions?.get(`${day}/${channel.stem}`) || [];
    const pinned = channel === channels[2] && evidence.history[day]?.scheduledPolicy;
    const relevant = pinned ? candidates.filter(record => record.id === pinned) : candidates;
    const self = relevant[0];
    const fileState = self && evidence.files.get(self.id);
    const hasCurrentFile = fileState === true || (fileState === undefined && day < shift(clock.day, -3));
    const selected = self?.indexOK && hasCurrentFile && self;
    const due = uploadTime(channel, day);
    if (selected) {
      const checked = selected.originalEarnings ? null : evidence.history[day]?.deliveryTime;
      const recordTime = stamp(selected.verified_at_sgt);
      const timing = checked ? `Verified live at ${checked} SGT.` :
        recordTime.day ? `Publication record ${shortFormatter.format(new Date(recordTime.day))} at ${recordTime.time} SGT.` : "";
      return { kind: channel.stem, label: channel.label, state: "passed", time: checked || recordTime.time || due,
        edition: selected, fileVerified: fileState === true,
        detail: `${selected.originalEarnings ? "Original HTML edition." : "Full edition."} Source cutoff ${stamp(selected.cutoff_sgt).time} SGT. ${timing}`, link: selected.url };
    }
    const future = timeState(day, due, clock) === "scheduled";
    const originalEvidenceMissing = channel.stem === "us-earnings-full" && evidence.missingOriginalDays?.has(day);
    const unknown = !evidence.editions || originalEvidenceMissing || (self?.indexOK && fileState !== false);
    const weekly = channel === channels[0] && evidence.posts?.some(record =>
      weeklyCredit(record) && stamp(record.cutoff_sgt).day === day);
    const detail = future ? `Upload scheduled at ${due} SGT. Waiting for public delivery.` : unknown ?
      "Public feed, search or full-file verification was unavailable." : relevant.length ?
      "A dated record exists, but its file or search entry failed verification." : weekly ?
      "Weekly Credit is listed in Published posts. The full daily Bonds & Credit edition is missing." :
      "No matching full public edition for this date.";
    return { kind: channel.stem, label: channel.label, state: future ? "scheduled" : unknown ? "unknown" : "failed",
      time: due, detail, link: research };
  }

  function auditRows(day, clock, evidence) {
    const audit = evidence.history[day];
    const isMorning = day >= morningStart;
    const rows = (isMorning ? checkpoints : historicalWindows).map(([time, label, planned]) => {
      const logged = audit?.publisher?.[time];
      const state = logged?.[0] || timeState(day, time, clock);
      if (isMorning) return { kind: "publisher", time, label, state, link: "#daily-research-timetable",
        description: planned, detail: planned + (state === "unknown" ? " Public evidence does not confirm this checkpoint ran." : "") };
      return { kind: "publisher", time, label, state, link: research, detail: logged?.[1] ||
        (state === "scheduled" ? (time === "09:00" ? "Publishes the three reviewed daily editions." :
          time === "13:00" ? "Checks for missing full editions and retries delivery." :
            "Rechecks the public report files, feed entries, search results and Hub cards.") :
          "No public execution result was recorded for this exact window. See the individual delivery flags.") };
    });
    if (day >= releaseCheckStart) {
      rows.unshift(...releaseCheckWindows.map(([time, label, scheduledDetail]) => {
        const state = timeState(day, time, clock);
        return { kind: "releaseCheck", time, label, state, link: releaseChecklist,
          detail: state === "scheduled" ? scheduledDetail :
            "The scheduled time has passed. No matching public check result is shown here." };
      }));
    }
    return rows;
  }

  function marketRows(day, clock, evidence) {
    const past = (evidence.history[day]?.market || []).map(([time, label, state, detail, key]) =>
      ({ kind: label === "Share-price data checks" ? "priceQuality" : key, time, label, state, detail, link: links[key] }));
    if (day !== clock.day) return past;
    const live = [];
    const prices = evidence.prices;
    const priceStamp = stamp(prices?.generated_at);
    const fresh = priceStamp.day === day;
    live.push({ kind: "prices", time: fresh ? priceStamp.time : "08:30", label: "Share-price refresh", placeholder: !fresh && !prices?.integrityError, observed: prices?.generated_at,
      state: fresh ? "passed" : prices?.integrityError ? "failed" : timeState(day, "08:30", clock), link: links.prices,
      detail: fresh ? `Manifest hash matched. ${Object.keys(prices.quotes).length} instruments in the published close snapshot.` :
        prices?.integrityError ? "The published file did not match its manifest." :
          priceStamp.day ? `Latest verified refresh was ${shortFormatter.format(new Date(priceStamp.day))} at ${priceStamp.time} SGT.` : "Share-price readback unavailable." });
    if (prices?.quotes) {
      const exceptions = Object.entries(prices.quotes).filter(([, quote]) => Object.hasOwn(quoteIssues, quote.status));
      live.push({ kind: "priceQuality", time: fresh ? priceStamp.time : "08:30", label: "Share-price data checks", placeholder: !fresh, observed: prices.generated_at,
        state: exceptions.length ? "failed" : fresh ? "passed" : "unknown", link: links.prices,
        detail: exceptions.length ? exceptions.map(([symbol, quote]) =>
          `${symbol.toUpperCase()} ${quoteIssues[quote.status]}`).join(" · ") : "No flagged quotes in the latest verified snapshot." });
    }
    if (!fresh || priceStamp.time < "23:00") {
      live.push({ kind: "prices", time: "23:00", label: "Share-price evening window", window: true,
        state: timeState(day, "23:00", clock), link: links.prices,
        detail: "The evening window picks up completed Asian market sessions. Published snapshots appear at their observed times." });
    }
    const mas = evidence.mas;
    const masStamp = stamp(mas?.last_attempt);
    const checkedToday = masStamp.day === day;
    const observation = mas?.latest_observation_date;
    live.push({ kind: "mas", time: checkedToday ? masStamp.time : "19:00", label: "MAS SGS refresh", placeholder: !checkedToday, observed: mas?.last_attempt,
      state: checkedToday ? mas.status === "ok" ? "passed" : "failed" : timeState(day, "19:00", clock), link: links.mas,
      detail: observation ? `Latest observation ${shortFormatter.format(new Date(observation))}. ${
        checkedToday ? mas.status === "ok" ? "The source check completed." : "The latest source check reported an issue." :
          "A successful check for this date has not been confirmed."}` : "No published MAS readback available." });
    const wsj = evidence.wsj;
    const wsjFresh = wsj?.verified_on_sgt === day && wsj.quotes?.length > 0;
    live.push({ kind: "wsj", time: "07:00", label: "WSJ Treasury check", observed: wsj?.verified_on_sgt, state: wsjFresh ? "passed" : timeState(day, "07:00", clock),
      link: links.wsj, detail: wsj?.as_of ? `Latest snapshot ${shortFormatter.format(new Date(wsj.as_of))} · ${wsj.quotes?.length || 0} quotes.${
        wsjFresh ? "" : " Today’s check has no public confirmation."}` : "WSJ snapshot readback unavailable." });
    return [...live, ...past];
  }

  function recordedMarketRows(day, checks) {
    const rows = [];
    for (const check of checks) {
      const { prices, price_quality: quality, mas } = check.feeds || {};
      const priceStamp = stamp(prices?.refreshed_sgt);
      const masStamp = stamp(mas?.attempted_sgt);
      if (priceStamp.day === day && Object.hasOwn(labels, prices.state)) {
        rows.push({ kind: "prices", time: priceStamp.time, label: "Share-price refresh", state: prices.state,
          detail: prices.detail, link: links.prices, observed: prices.refreshed_sgt });
        if (Object.hasOwn(labels, quality?.state)) {
          const issues = (quality.exceptions || []).filter(quote => Object.hasOwn(quoteIssues, quote.state))
            .map(quote => `${quote.symbol} ${quoteIssues[quote.state]}`);
          rows.push({ kind: "priceQuality", time: priceStamp.time, label: "Share-price data checks", state: quality.state,
            detail: [quality.detail, ...issues].filter(Boolean).join(" · "), link: links.prices, observed: prices.refreshed_sgt });
        }
      }
      if (masStamp.day === day && Object.hasOwn(labels, mas.state)) {
        rows.push({ kind: "mas", time: masStamp.time, label: "MAS SGS refresh", state: mas.state,
          detail: [mas.detail, mas.observation_date && `Observation ${mas.observation_date}`].filter(Boolean).join(" · "),
          link: links.mas, observed: mas.attempted_sgt });
      }
    }
    return rows;
  }

  function timelineRows(rows, recorded) {
    const actualKinds = new Set(recorded.map(row => row.kind));
    const unique = new Map();
    for (const row of [...rows, ...recorded]) {
      if (!Object.hasOwn(flows, row.kind) || (row.placeholder && actualKinds.has(row.kind))) continue;
      if (row.window && recorded.some(run => run.kind === row.kind && run.time >= row.time)) continue;
      const key = `${row.kind}/${row.time}/${row.observed ? Date.parse(row.observed) : ""}`;
      const untimedKey = `${row.kind}/${row.time}/`;
      if (!unique.has(key) && !unique.has(untimedKey)) unique.set(key, row);
    }
    return [...unique.values()].sort((a, b) => a.time.localeCompare(b.time) || flows[a.kind].lane - flows[b.kind].lane);
  }

  async function read(url, options = {}) {
    const response = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(15000), ...options });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  }

  async function json(url) { return (await read(url)).json(); }

  async function hash(bytes) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
  }

  async function readPrices() {
    const manifest = await json(priceRoot + "manifest.json");
    const item = manifest.latest;
    if (!item || !/^latest\/\d{4}\/[A-Za-z0-9_.-]+\.json$/.test(item.path)) throw new Error("Invalid price manifest");
    const bytes = await (await read(priceRoot + item.path)).arrayBuffer();
    if (await hash(bytes) !== item.sha256) return { integrityError: true };
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!data.quotes || typeof data.quotes !== "object") throw new Error("Invalid price data");
    return data;
  }

  async function checkFile(record) {
    try {
      const response = await fetch(record.url, { cache: "no-cache", redirect: "error", signal: AbortSignal.timeout(15000) });
      if (response.status === 404 || response.status === 410) return false;
      if (!response.ok) return "unknown";
      if (record.originalEarnings) {
        const bytes = await response.arrayBuffer();
        return bytes.byteLength === record.bytes && await hash(bytes) === record.full_report_sha256;
      }
      const html = await response.text();
      if (html.split(archiveTag).length !== 2) return false;
      return await hash(new TextEncoder().encode(html.replace(archiveTag, ""))) === record.full_report_sha256;
    } catch {
      return "unknown";
    }
  }

  async function load(clock) {
    const publicJson = name => read(content + "data/" + name, { redirect: "error" }).then(response => response.json());
    const tasks = [Promise.all([publicJson("research-feed.json"), publicJson("site-search.json"),
      publicJson("original-reports.json").catch(() => null)])
      .then(([feed, search, originals]) => {
        const posts = [...collectPublished(feed, search), ...collectOriginalEarnings(originals, search)];
        const missingOriginalDays = new Set();
        if (originals?.schema !== 1 || !Array.isArray(originals.records)) {
          for (const entry of search.entries) {
            const day = entry.id.startsWith("content-") ? originalDailyId.exec(entry.id.slice(8))?.[1] : null;
            if (day) missingOriginalDays.add(day);
          }
        }
        return { posts, missingOriginalDays };
      }),
      json("data/automation-audit-history.json"),
      readPrices(), json(links.mas), json(links.wsj)];
    const results = await Promise.allSettled(tasks);
    const value = (index, fallback) => results[index].status === "fulfilled" ? results[index].value : fallback;
    const research = value(0, null);
    const posts = research?.posts ?? null;
    const editions = posts && groupDaily(posts);
    const files = new Map();
    const recent = (posts || []).filter(record => record.indexOK &&
      (record.originalEarnings || stamp(record.cutoff_sgt).day >= shift(clock.day, -3)));
    const priorFallbacks = channels.map(({stem}) => Array.from(editions || [])
      .filter(([key]) => key.endsWith("/" + stem) && key.slice(0, 10) < clock.day)
      .sort(([a], [b]) => b.localeCompare(a))
      .flatMap(([, records]) => records).find(record => record.indexOK)).filter(Boolean);
    const targets = new Map([...recent, ...priorFallbacks].map(record => [record.id, record]));
    await Promise.all(Array.from(targets.values(), async record => {
      files.set(record.id, await checkFile(record));
    }));
    return { editions, posts, files, missingOriginalDays: research?.missingOriginalDays,
      history: value(1, {}), prices: value(2, null), mas: value(3, null),
      wsj: value(4, null), failures: results.filter(item => item.status === "rejected").length };
  }

  if (typeof module !== "undefined") {
    module.exports = { channels, morningStart, checkpoints, collectRecords, reportOutcome, fallbackEdition,
      auditRows, marketRows, datesThrough, stamp, shiftMonth, outcomeState, archivedMarketRows, recordedMarketRows, timelineRows };
    return;
  }

  const get = id => document.getElementById(id);
  const dayInput = get("report-day");
  const refresh = get("refresh");
  const status = get("data-status");
  const historyRange = get("history-range");
  const historyView = get("history-view");
  const flagList = get("flag-list");
  const flagCards = get("flag-cards");
  const flagFilter = get("flag-filter");
  const flagScope = get("flag-scope");
  const flagViews = [["show-list", flagCards], ["show-timeline", get("flag-timeline")]];
  const flagDialog = get("flag-detail");
  let clock = stamp(Date.now());
  let selectedDay = clock.day;
  let calendarMonth = selectedDay.slice(0, 7);
  let evidence;
  let lastResearchEvidence;
  let flagOpener;
  let flagFocusTarget;
  let dailyFlags;
  let flagView = "show-list";
  let historyRequest = 0;
  const archiveCache = new Map();

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function anchor(label, href) {
    const node = element("a", label);
    node.href = href;
    return node;
  }

  function reportDay(day) {
    const reports = channels.map(channel => reportOutcome(channel, day, clock, evidence));
    const count = state => reports.filter(report => report.state === state).length;
    return { day, reports, passed: count("passed"), failed: count("failed"),
      unknown: count("unknown"), scheduled: count("scheduled") };
  }

  function planTime(time) {
    const label = element("time", time);
    label.dateTime = time + "+08:00";
    return label;
  }

  function addDatedEdition(lane, record, label) {
    const when = element("p");
    const date = shortFormatter.format(new Date(record.cutoff_sgt.slice(0, 10)));
    const cutoff = element("time", date + " " + record.cutoff_sgt.slice(11, 19) + " SGT");
    cutoff.dateTime = record.cutoff_sgt;
    when.append("Cutoff ", cutoff, " · Revision " + record.revision);
    lane.append(when, anchor(label, record.url));
  }

  function drawMorning(snapshot) {
    const day = snapshot.day;
    get("morning-date").textContent = dateFormatter.format(new Date(day)) + " · Singapore time · Public report delivery";
    const start = dateFormatter.format(new Date(morningStart));
    get("morning-policy").textContent =
      "From " + start + ", all three HTML editions validate before 08:00. Each lane has its own scheduled producer and upload. Public status verifies report delivery. Producer, uploader and PDF execution require their own run evidence." +
      (day < morningStart ? " This selected date uses the earlier publication schedule." : "");
    get("morning-lanes").replaceChildren(...morningChannels.map(channel => {
      const outcome = snapshot.reports.find(report => report.kind === channel.stem);
      const lane = element("li");
      lane.dataset.researchLane = channel.stem;
      const indexed = outcome.state === "passed" && !outcome.fileVerified;
      const badge = indexed ? "INDEXED" : laneLabels[outcome.state];
      const scheduled = element("p");
      scheduled.append(planTime(channel.produce), " producer · ", planTime(channel.upload), " upload");
      lane.append(element("h3", channel.title), scheduled, element("strong", badge, "lane-badge " + outcome.state));
      if (outcome.edition) {
        if (indexed) lane.append(element("p", "Dated entry and search match. File checks on this page cover the most recent four days."));
        addDatedEdition(lane, outcome.edition, "Open dated full report");
      } else {
        lane.append(element("p", outcome.detail));
        const earlier = fallbackEdition(channel, day, lastResearchEvidence || evidence);
        if (earlier) addDatedEdition(lane, earlier, "Open last verified edition");
      }
      return lane;
    }));
    get("morning-checkpoints").replaceChildren(...checkpoints.map(([time, label, detail]) => {
      const checkpoint = element("li");
      const heading = element("strong");
      heading.append(planTime(time), " · " + label);
      checkpoint.append(heading, element("p", detail));
      return checkpoint;
    }));
  }

  function setDay(day) {
    if (!evidence) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < firstDay || day > clock.day) {
      dayInput.value = selectedDay;
      return;
    }
    selectedDay = day;
    calendarMonth = day.slice(0, 7);
    render();
  }

  function showFlag(row, button) {
    const flow = flows[row.kind];
    flagOpener = button.dataset.flagKey;
    flagFocusTarget = undefined;
    flagDialog.style.setProperty("--automation", flow.color);
    get("flag-detail-time").textContent = `${dateFormatter.format(new Date(selectedDay))} · ${row.time} SGT`;
    get("flag-detail-title").textContent = row.label;
    const result = element("div", undefined, `flag-result ${row.state}`);
    result.append(element("span", labels[row.state], "flag-state"));
    if (row.detail) result.append(element("p", row.detail));
    if (row.link) {
      const label = flow.reportTables && row.state === "passed" ? "Open full edition" :
        row.link === research ? "Open Research Explained" :
          row.link === releaseChecklist ? "Open release checklist" : "Open evidence source";
      const evidenceLink = anchor(label, row.link);
      if (row.link.startsWith("#")) evidenceLink.addEventListener("click", () => {
        flagFocusTarget = get(row.link.slice(1));
        flagDialog.close();
      });
      result.append(evidenceLink);
    }
    const source = element("section");
    const sourceText = element("p");
    sourceText.append(anchor(...flow.source));
    source.append(element("h3", "Where the data comes from"), sourceText);
    const destination = element("section");
    const description = row.description || (row.kind === "publisher" && row.time === "17:00" ?
      "This window verifies the live HTML editions, feed entries, search results and Hub cards. The outcomes appear in Daily flags when public run evidence is available." : flow.destination);
    destination.append(element("h3", "What it publishes or checks"), element("p", description));
    if (flow.output) {
      const reference = element("p", undefined, "flag-reference");
      reference.append(anchor(...flow.output));
      destination.append(reference);
    }
    const consumers = element("section");
    const list = element("ul");
    for (const view of flow.views) {
      const item = element("li");
      const link = anchor(...view);
      if (view[1].startsWith("#")) link.addEventListener("click", () => {
        flagFocusTarget = get(view[1].slice(1));
        flagDialog.close();
      });
      item.append(link);
      list.append(item);
    }
    consumers.append(element("h3", "Pages and tables that use it"), list);
    if (flow.reportTables) consumers.append(element("p", flow.reportTables));
    get("flag-detail-body").replaceChildren(result, source, destination, consumers);
    flagDialog.showModal();
    flagDialog.scrollTop = 0;
  }

  function findTile(key) {
    const target = flagView === "show-list" ? flagCards : flagList;
    return Array.from(target.querySelectorAll("button")).find(button => button.dataset.flagKey === key);
  }

  function flagButton(row, day, className) {
    const button = element("button", undefined, `${className} ${row.state}`);
    button.type = "button";
    button.dataset.flagKey = `${day}/${row.kind}/${row.time}/${row.observed || ""}`;
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", `${row.label}, ${row.time} Singapore time, ${labels[row.state]}`);
    button.style.setProperty("--automation", flows[row.kind].color);
    button.addEventListener("click", () => showFlag(row, button));
    return button;
  }

  function flagGroup(row) {
    if (channels.some(channel => channel.stem === row.kind)) return "reports";
    return ["wsj", "mas", "prices", "priceQuality"].includes(row.kind) ? "feeds" : "checks";
  }

  function drawFeedMetric(rows) {
    const outcomes = new Map(rows.filter(row => flagGroup(row) === "feeds" && !row.window)
      .map(row => [row.kind, row.state]));
    const counts = [...outcomes.values()];
    const passed = counts.filter(state => state === "passed").length;
    const failed = counts.filter(state => state === "failed").length;
    get("metric-feeds").textContent = passed || failed ? `${passed} / 4` : "—";
    get("feeds-note").textContent = failed ? `${failed} flagged · Prices, SGS and WSJ` :
      "Prices, quote quality, SGS and WSJ";
  }

  function drawFlags(snapshot, recorded = []) {
    dailyFlags = { snapshot, recorded };
    const all = timelineRows([...auditRows(snapshot.day, clock, evidence), ...snapshot.reports,
      ...marketRows(snapshot.day, clock, evidence)], recorded);
    drawFeedMetric(all);
    const rows = all.filter(row => (flagFilter.value === "all" || row.state === flagFilter.value) &&
      (flagScope.value === "all" || flagGroup(row) === flagScope.value));
    const counts = ["passed", "failed", "scheduled", "unknown"].flatMap(state => {
      const count = rows.filter(row => row.state === state).length;
      return count ? [element("span", `${count} ${labels[state].toLowerCase()}`, state)] : [];
    });
    get("flag-count").replaceChildren(rows.length ? element("span", `${rows.length} of ${all.length} flags`) :
      element("span", "No flags match these filters."), ...counts);
    const focusedKey = document.activeElement.dataset.flagKey;
    if (flagView === "show-list") {
      flagCards.replaceChildren(...rows.map(row => {
        const item = element("li");
        const button = flagButton(row, snapshot.day, "flag-card");
        const time = element("time", row.time, "flag-card-time");
        time.dateTime = row.time;
        time.setAttribute("aria-hidden", "true");
        button.append(time, element("span", row.label, "flag-name"),
          element("span", labels[row.state], "flag-state"));
        item.append(button);
        return item;
      }));
      if (focusedKey) (findTile(focusedKey) || flagCards.querySelector("button"))?.focus({ preventScroll: true });
      return;
    }
    get("timeline-columns").hidden = !rows.length;
    const times = new Map();
    for (const row of rows) {
      const flow = flows[row.kind];
      if (!times.has(row.time)) times.set(row.time, new Map());
      const lanes = times.get(row.time);
      if (!lanes.has(flow.lane)) {
        const slot = element("li", undefined, "timeline-slot");
        slot.style.setProperty("--column", flow.lane);
        lanes.set(flow.lane, slot);
      }
      const button = flagButton(row, snapshot.day, "flag-tile");
      const top = element("span", undefined, "flag-tile-top");
      top.setAttribute("aria-hidden", "true");
      top.append(element("span", flow.icon, "flag-icon"), element("span", "↗", "flag-expand"));
      button.append(top, element("span", row.label, "flag-name"), element("span", labels[row.state], "flag-state"));
      lanes.get(flow.lane).append(button);
    }
    flagList.replaceChildren(...Array.from(times, ([time, lanes]) => {
      const item = element("li", undefined, "timeline-time");
      const clockLabel = element("time", time, "timeline-clock");
      clockLabel.dateTime = time;
      const slots = element("ul", undefined, "timeline-slots");
      slots.append(...lanes.values());
      item.append(clockLabel, slots);
      return item;
    }));
    if (focusedKey) (findTile(focusedKey) || flagList.querySelector("button"))?.focus({ preventScroll: true });
  }

  function drawTrend(history) {
    const target = element("p", "Target · 3 full reports per day", "target-line");
    const bars = element("div", undefined, "bars");
    const days = history.slice(0, 14).reverse();
    bars.style.setProperty("--columns", days.length);
    for (const day of days) {
      const state = outcomeState(day);
      const button = element("button", undefined, `day-bar ${state}`);
      button.type = "button";
      button.setAttribute("aria-label", `${dateFormatter.format(new Date(day.day))} · ${day.passed} of 3 live`);
      if (day.day === selectedDay) button.setAttribute("aria-current", "date");
      button.addEventListener("click", () => setDay(day.day));
      const slot = element("span", undefined, "bar-slot");
      const mark = element("span", undefined, "bar-fill");
      mark.style.setProperty("--count", day.passed);
      slot.append(element("span", day.unknown ? "?" : String(day.passed), "bar-value"), mark);
      const date = new Date(day.day);
      button.append(slot, element("span", days.length > 8 ? String(date.getUTCDate()) : shortFormatter.format(date), "bar-date"));
      bars.append(button);
    }
    get("delivery-chart").replaceChildren(target, bars);
  }

  function drawCalendar() {
    const first = new Date(calendarMonth + "-01");
    const offset = (first.getUTCDay() + 6) % 7;
    const end = new Date(shiftMonth(calendarMonth, 1) + "-01");
    const count = (end - first) / dayMs;
    const days = get("calendar-days");
    get("calendar-month").textContent = monthFormatter.format(first);
    get("previous-month").disabled = calendarMonth <= firstDay.slice(0, 7);
    get("next-month").disabled = calendarMonth >= clock.day.slice(0, 7);
    days.replaceChildren(...Array.from({ length: count }, (_, index) => {
      const date = shift(calendarMonth + "-01", index);
      const item = element("li");
      if (index === 0) item.style.gridColumnStart = offset + 1;
      if (date < firstDay || date > clock.day) {
        item.append(element("span", String(index + 1), "calendar-inactive"));
        return item;
      }
      const snapshot = reportDay(date);
      const state = outcomeState(snapshot);
      const button = element("button", undefined, `calendar-day ${state}`);
      button.type = "button";
      button.dataset.day = date;
      button.setAttribute("aria-label", `${dateFormatter.format(new Date(date))} · ${snapshot.passed} of 3 live · ${labels[state]}`);
      if (date === selectedDay) button.setAttribute("aria-current", "date");
      button.append(element("span", String(index + 1)), element("small", snapshot.unknown && !snapshot.failed ? "?" : `${snapshot.passed}/3`));
      button.addEventListener("click", () => {
        setDay(date);
        days.querySelector(`[data-day="${date}"]`)?.focus({ preventScroll: true });
      });
      item.append(button);
      return item;
    }));
  }

  function drawLanes(history) {
    const days = history.filter(day => !day.scheduled);
    get("lane-period").textContent = `${days.length} due reporting days in the selected range`;
    get("lane-chart").replaceChildren(...channels.map((channel, index) => {
      const item = element("li");
      const total = state => days.filter(day => day.reports[index].state === state).length;
      const passed = total("passed");
      const heading = element("div", undefined, "lane-title");
      heading.append(element("span", channel.label), element("span", `${passed} / ${days.length} live`));
      const track = element("div", undefined, "lane-track");
      track.setAttribute("role", "img");
      track.setAttribute("aria-label", `${passed} passed · ${total("failed")} failed · ${total("unknown")} unverified`);
      for (const [name, state] of [["pass", "passed"], ["fail", "failed"], ["unknown", "unknown"]]) {
        const section = element("span", undefined, `lane-${name}`);
        section.style.flexGrow = total(state);
        track.append(section);
      }
      item.append(heading, track);
      return item;
    }));
  }

  function historyRow(day, target) {
    const row = element("tr");
    const heading = element("th");
    heading.scope = "row";
    const button = element("button", dateFormatter.format(new Date(day)), "date-link");
    button.type = "button";
    if (day === selectedDay) button.setAttribute("aria-current", "date");
    button.addEventListener("click", () => {
      if (day !== selectedDay) setDay(day);
      const section = get(target);
      section.focus({ preventScroll: true });
      section.scrollIntoView({ block: "start" });
    });
    heading.append(button);
    row.append(heading);
    return row;
  }

  function historyCell(result, detail, link) {
    const cell = element("td");
    const state = result?.state || "unknown";
    const status = link ? anchor(labels[state], link) : element("span", labels[state]);
    status.className = `history-flag ${state}`;
    cell.append(status);
    if (detail) cell.append(element("small", detail, "history-detail"));
    return cell;
  }

  function feedHistoryRow(day, checks) {
    const saved = archivedMarketRows(day, checks);
    const current = marketRows(day, clock, evidence).filter(result => !result.window && !result.placeholder);
    const kinds = ["prices", "priceQuality", "mas", "wsj"];
    const matches = kinds.map(kind => {
      const audit = saved.find(result => result.kind === kind);
      const live = current.findLast(result => result.kind === kind);
      const liveResult = day === clock.day && live && live.state !== "unknown" && live.state !== "scheduled";
      const savedResult = audit && audit.state !== "unknown";
      if (liveResult && (!savedResult || Date.parse(live.observed) > Date.parse(audit.observed))) return live;
      return audit || live;
    });
    const row = historyRow(day, "archive-title");
    row.append(...matches.map(result => historyCell(result, result?.summary || result?.detail || "No saved result")));
    return { row, matches };
  }

  async function drawHistory(history) {
    const request = ++historyRequest;
    const feeds = historyView.value === "feeds";
    const columns = ["Reporting day", ...(feeds ? Object.values(archivedFeeds).map(([label]) => label) :
      [...channels.map(channel => channel.label), "Live / target", "Gap"])];
    const caption = get("history-caption");
    const note = get("history-status");
    const body = get("history-body");
    get("history-columns").replaceChildren(...columns.map(label => {
      const heading = element("th", label);
      heading.scope = "col";
      return heading;
    }));
    if (!feeds) {
      caption.textContent = "Daily delivery against the three-report target. Choose a date to see its published posts.";
      note.textContent = "";
      body.replaceChildren(...history.map(day => {
        const row = historyRow(day.day, "published-title");
        row.append(...day.reports.map(report => historyCell(report, "", report.state === "passed" ? report.link : null)));
        row.append(element("td", `${day.passed} / 3`), element("td", day.unknown || day.scheduled ? "—" : String(day.failed)));
        return row;
      }));
      return;
    }
    const days = datesThrough(selectedDay).slice(0, Number(historyRange.value));
    caption.textContent = `Days ending ${shortFormatter.format(new Date(selectedDay))} SGT. Choose a date above to see earlier feeds.`;
    note.textContent = "Reading saved feed checks…";
    body.replaceChildren();
    const results = await Promise.allSettled(days.map(archiveFor));
    if (request !== historyRequest) return;
    const unavailable = results.filter(result => result.status === "rejected").length;
    const rows = days.map((day, index) => feedHistoryRow(day, checksFrom(results[index].value)));
    const outcomes = rows.flatMap(({ matches }) => matches);
    const count = state => outcomes.filter(result => (result?.state || "unknown") === state).length;
    note.textContent = [
      `${count("passed")} passed`, `${count("failed")} failed`, `${count("unknown")} unverified`,
      count("scheduled") && `${count("scheduled")} scheduled`,
      unavailable && `${unavailable} archive ${unavailable === 1 ? "day" : "days"} unavailable`
    ].filter(Boolean).join(" · ");
    body.replaceChildren(...rows.map(({ row }) => row));
  }

  function archiveFor(day) {
    if (!archiveCache.has(day)) {
      archiveCache.set(day, fetch(ledgerRoot + day + ".json", { cache: "no-cache", signal: AbortSignal.timeout(12000) })
        .then(response => {
          if (response.status === 404) return null;
          if (!response.ok) throw new Error("Archive unavailable");
          return response.json().then(archive => {
            if (archive.schema_version !== 1 || archive.day !== day) throw new Error("Unexpected archive day");
            return archive;
          });
        }));
    }
    return archiveCache.get(day);
  }

  function checksFrom(archive) {
    return Object.values(archive?.checks || {}).filter(check => stamp(check.checked_at_sgt).day)
      .sort((a, b) => a.checked_at_sgt.localeCompare(b.checked_at_sgt));
  }

  function postRows(day, archive, checks) {
    const posts = new Map();
    const add = (row, observed, archived = false) => {
      const id = row.id;
      if (!/^[a-z0-9][a-z0-9-]{0,143}$/.test(id) || posts.has(id)) return;
      const directory = originalDailyId.test(id) ? "original-reports" : "research";
      if (row.url !== content + `${directory}/${id}/index.html`) return;
      posts.set(id, { ...row, observed, archived });
    };
    for (const check of checks) for (const post of check.posts || []) add(post, check.checked_at_sgt, true);
    for (const post of archive?.reconstructed_posts || []) add(post, undefined, true);
    for (const post of evidence.posts || []) {
      if (!post.indexOK || evidence.files.get(post.id) === false || evidence.files.get(post.id) === "unknown") continue;
      if (stamp(post.cutoff_sgt).day === day || stamp(post.verified_at_sgt).day === day) add(post);
    }
    return [...posts.values()].sort((a, b) => (b.recorded_sgt || b.verified_at_sgt || b.cutoff_sgt)
      .localeCompare(a.recorded_sgt || a.verified_at_sgt || a.cutoff_sgt));
  }

  function drawPosts(day, archive, checks) {
    const posts = postRows(day, archive, checks);
    get("post-empty").textContent = posts.length ? `${posts.length} public research ${posts.length === 1 ? "post" : "posts"}` :
      evidence.posts ? "No verified public research posts for this date." : "The current research feed could not be verified.";
    get("published-posts").replaceChildren(...posts.map(post => {
      const item = element("li");
      const link = element("a", post.title || post.id);
      link.href = post.url;
      const cutoff = stamp(post.cutoff_sgt);
      const received = stamp(post.recorded_sgt || post.verified_at_sgt);
      const observed = stamp(post.observed);
      const timeLabel = value => `${shortFormatter.format(new Date(value.day))} ${value.time} SGT`;
      const facts = [];
      if (cutoff.day) facts.push(`Report cutoff ${timeLabel(cutoff)}`);
      if (received.day) facts.push(`Publication record ${timeLabel(received)}`);
      if (observed.day) facts.push(`Seen live in the ${timeLabel(observed)} check`);
      else if (post.archived) facts.push("Verified historical backfill");
      item.append(link, element("p", facts.join(" · ")));
      return item;
    }));
  }

  function drawSavedChecks(checks) {
    get("archive-status").textContent = checks.length ?
      `${checks.length} saved ${checks.length === 1 ? "check" : "checks"}` :
      "No automated checks are saved for this date. Earlier audit notes appear in Daily flags.";
    get("archive-rows").replaceChildren(...checks.map(check => {
      const panel = element("details", undefined, "saved-check");
      const when = stamp(check.checked_at_sgt);
      const title = check.scheduled_sgt ? `${check.scheduled_sgt} SGT scheduled check` : "Manual verification";
      const rows = channels.map(channel => {
        const result = check.lanes?.[channel.stem];
        const post = check.posts?.find(entry => entry.id === result?.post_id) ||
          evidence.posts?.find(entry => entry.id === result?.post_id);
        return [channel.label, post && weeklyCredit(post) ?
          { state: "failed", detail: "This check matched the weekly Credit post. No daily Credit delivery was verified." } : result];
      })
        .concat(Object.entries(archivedFeeds).map(([key, [label]]) => [label, check.feeds?.[key]]));
      const counts = ["passed", "failed", "scheduled", "unknown"].map(state => {
        const count = rows.filter(([, result]) => (result?.state || "unknown") === state).length;
        return count && element("span", `${count} ${state === "unknown" ? "unverified" : state}`, `flag-state ${state}`);
      }).filter(Boolean);
      const summary = element("summary", `${title} · Observed at ${shortFormatter.format(new Date(when.day))} ${when.time} SGT`);
      const totals = element("span", undefined, "saved-totals");
      totals.append(...counts);
      summary.append(totals);
      const list = element("ul", undefined, "saved-flags");
      for (const [label, result] of rows) {
        const state = Object.hasOwn(labels, result?.state) ? result.state : "unknown";
        const item = element("li");
        item.append(element("strong", label), element("span", labels[state], `flag-state ${state}`),
          element("p", feedFacts(result).join(" · ")));
        list.append(item);
      }
      panel.append(summary, list);
      if (/^https:\/\/github\.com\/notwins\/market-intelligence-hub\/actions\/runs\/\d+$/.test(check.run_url || "")) {
        const link = element("a", "Open verification run");
        link.href = check.run_url;
        panel.append(link);
      }
      return panel;
    }));
  }

  async function drawArchive(snapshot) {
    const { day } = snapshot;
    const source = evidence;
    get("archive-rows").replaceChildren();
    get("archive-status").textContent = "Reading saved checks…";
    drawPosts(day, null, []);
    try {
      const archive = await archiveFor(day);
      if (selectedDay !== day || evidence !== source) return;
      const checks = checksFrom(archive);
      drawSavedChecks(checks);
      drawPosts(day, archive, checks);
      const recorded = recordedMarketRows(day, checks);
      const currentKinds = new Set([...recorded, ...marketRows(day, clock, evidence)].map(row => row.kind));
      if (day !== clock.day) recorded.push(...archivedMarketRows(day, checks).filter(row => !currentKinds.has(row.kind)));
      if (recorded.length) drawFlags(snapshot, recorded);
    } catch {
      if (selectedDay === day && evidence === source) get("archive-status").textContent = "Saved checks could not be reached. Use Refresh to try again.";
    }
  }

  function render() {
    dayInput.value = selectedDay;
    dayInput.max = clock.day;
    get("previous-day").disabled = selectedDay <= firstDay;
    get("next-day").disabled = selectedDay >= clock.day;
    const history = datesThrough(clock.day).map(reportDay);
    const selected = reportDay(selectedDay);
    const currentSteps = clock.day >= morningStart ? nextSteps : historicalWindows;
    const upcoming = currentSteps.find(([time]) => time > clock.time);
    const [next, nextLabel] = upcoming || (shift(clock.day, 1) >= morningStart ? nextSteps : historicalWindows)[0];
    get("metric-live").textContent = `${selected.unknown === channels.length ? "—" : selected.passed} / 3`;
    get("metric-missed").textContent = selected.unknown && !selected.failed ? "—" : String(selected.failed);
    get("metric-next").textContent = next;
    get("next-note").textContent = (upcoming ? "Today" : "Tomorrow") + " · " + nextLabel + " · SGT";
    get("coverage-note").textContent = selected.unknown ? "Public evidence incomplete" : "Daily target · 3";
    get("day-caption").textContent = dateFormatter.format(new Date(selectedDay));
    drawMorning(selected);
    drawFlags(selected);
    drawCalendar();
    drawArchive(selected);
    drawTrend(history);
    renderHistory(history);
  }

  function renderHistory(history = datesThrough(clock.day).map(reportDay)) {
    const range = historyRange.value === "all" ? history : history.slice(0, Number(historyRange.value));
    drawLanes(range);
    drawHistory(range);
  }

  async function refreshDashboard() {
    if (refresh.disabled || flagDialog.open) return;
    refresh.disabled = true;
    status.textContent = "Checking public evidence…";
    archiveCache.clear();
    historyRequest++;
    const lastDay = clock.day;
    clock = stamp(Date.now());
    if (selectedDay === lastDay && lastDay !== clock.day) {
      selectedDay = clock.day;
      if (calendarMonth === lastDay.slice(0, 7)) calendarMonth = clock.day.slice(0, 7);
    }
    try {
      evidence = await load(clock);
      if (evidence.editions) {
        const files = new Map(lastResearchEvidence?.files);
        for (const [id, state] of evidence.files) {
          if (state !== "unknown") files.set(id, state);
        }
        lastResearchEvidence = { editions: evidence.editions, files };
      }
      render();
      dayInput.disabled = false;
      historyRange.disabled = false;
      historyView.disabled = false;
      flagFilter.disabled = false;
      flagScope.disabled = false;
      for (const [id] of flagViews) get(id).disabled = false;
      const checked = stamp(Date.now());
      status.textContent = `Checked ${checked.time} SGT${evidence.failures ? " · Some sources unavailable" : ""}`;
    } catch {
      status.textContent = "Unable to load delivery evidence. Try Refresh.";
    } finally {
      refresh.disabled = false;
    }
  }

  dayInput.addEventListener("change", () => setDay(dayInput.value));
  get("timeline-columns").replaceChildren(...["Time SGT", ...timelineLanes].map(label => element("span", label)));
  flagDialog.addEventListener("close", () => (flagFocusTarget || findTile(flagOpener) || get(flagView))
    ?.focus({ preventScroll: true }));
  get("previous-day").addEventListener("click", () => setDay(shift(selectedDay, -1)));
  get("next-day").addEventListener("click", () => setDay(shift(selectedDay, 1)));
  for (const [id, offset] of [["previous-month", -1], ["next-month", 1]]) {
    get(id).addEventListener("click", () => {
      calendarMonth = shiftMonth(calendarMonth, offset);
      drawCalendar();
    });
  }
  for (const control of [flagFilter, flagScope]) {
    control.addEventListener("change", () => drawFlags(dailyFlags.snapshot, dailyFlags.recorded));
  }
  for (const [id] of flagViews) {
    get(id).addEventListener("click", () => {
      flagView = id;
      for (const [key, panel] of flagViews) {
        panel.hidden = key !== id;
        get(key).setAttribute("aria-pressed", String(key === id));
      }
      drawFlags(dailyFlags.snapshot, dailyFlags.recorded);
    });
  }
  historyRange.addEventListener("change", () => renderHistory());
  historyView.addEventListener("change", () => {
    const feeds = historyView.value === "feeds";
    if (feeds && historyRange.value === "all") historyRange.value = "14";
    historyRange.querySelector('[value="all"]').disabled = feeds;
    renderHistory();
  });
  refresh.addEventListener("click", refreshDashboard);
  for (const control of [dayInput, historyRange, historyView, flagFilter, flagScope,
    ...flagViews.map(([id]) => get(id)), get("previous-day"), get("next-day")]) control.disabled = true;
  refreshDashboard();
  setInterval(() => { if (!document.hidden) refreshDashboard(); }, 300000);
})();
