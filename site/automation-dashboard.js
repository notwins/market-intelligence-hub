(() => {
  "use strict";
  const firstDay = "2026-11-27";
  const dayMs = 86400000;
  const content = "https://notwins.github.io/market-intelligence-content/";
  const priceRoot = "https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/";
  const research = "market-understanding/#automated-research";
  const links = {
    prices: "https://github.com/notwins/market-intelligence-hub/actions/workflows/share-prices.yml",
    mas: "data/sgs-daily-status.json",
    wsj: "data/wsj-treasury-dashboard.json"
  };
  const channels = [
    { label: "Bonds & Credit", stem: "bond-credit-full" },
    { label: "Earnings / Companies", stem: "us-earnings-full" },
    { label: "Central Banks", stem: "central-banks-policy-full" }
  ];
  const windows = [["09:00", "Daily public publisher"], ["13:00", "Publisher retry"], ["17:00", "Publisher verification"]];
  const labels = { passed: "Passed", failed: "Failed / missed", scheduled: "Scheduled", unknown: "Unverified" };
  const archiveTag = '<script defer data-mih-archive-navigation src="/market-intelligence-hub/archive-navigation.js"></script>';
  const sgtFormatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
  const dateFormatter = new Intl.DateTimeFormat("en-SG", {
    timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric"
  });
  const shortFormatter = new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", day: "numeric", month: "short" });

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

  function datesThrough(day) {
    const count = Math.round((Date.parse(day) - Date.parse(firstDay)) / dayMs) + 1;
    return Array.from({ length: Math.max(0, count) }, (_, index) => shift(day, -index));
  }

  function collectRecords(feed, search) {
    if (feed.schema_version !== 1 || search.schema_version !== 1 ||
        !Array.isArray(feed.records) || !Array.isArray(search.entries)) throw new Error("Unavailable records");
    const indexed = new Map();
    for (const entry of search.entries) {
      if (!indexed.has(entry.id)) indexed.set(entry.id, []);
      indexed.get(entry.id).push(entry);
    }
    const editions = new Map();
    for (const channel of channels) {
      const idPattern = new RegExp(`^${channel.stem}-(\\d{4}-\\d{2}-\\d{2})(?:-r([2-9]|[1-9]\\d+))?$`);
      for (const record of feed.records) {
        const match = idPattern.exec(record.id);
        if (!match || record.kind !== "complete-report" ||
            stamp(record.cutoff_sgt).day !== match[1] || match[1] < firstDay ||
            !/^[a-f0-9]{64}$/.test(record.full_report_sha256) ||
            record.full_report_url !== `research/${record.id}/index.html`) continue;
        const url = content + record.full_report_url;
        const entries = indexed.get(`content-${record.id}`) || [];
        const key = `${match[1]}/${channel.stem}`;
        const edition = { ...record, url, indexOK: entries.length === 1 &&
          entries[0].href === url && entries[0].date === record.cutoff_sgt };
        if (!editions.has(key)) editions.set(key, []);
        editions.get(key).push(edition);
      }
    }
    for (const editionsForDay of editions.values()) {
      editionsForDay.sort((a, b) => b.cutoff_sgt.localeCompare(a.cutoff_sgt));
    }
    return editions;
  }

  function timeState(day, time, clock) {
    return day === clock.day && time > clock.time ? "scheduled" : "unknown";
  }

  function reportOutcome(channel, day, clock, evidence) {
    const candidates = evidence.editions?.get(`${day}/${channel.stem}`) || [];
    const pinned = channel === channels[2] && evidence.history[day]?.scheduledPolicy;
    const relevant = pinned ? candidates.filter(record => record.id === pinned) : candidates;
    const selected = relevant.find(record => record.indexOK && evidence.files.get(record.id) !== false &&
      evidence.files.get(record.id) !== "unknown");
    if (selected) {
      const checked = evidence.history[day]?.deliveryTime;
      const recordTime = stamp(selected.verified_at_sgt);
      const timing = checked ? `Verified live at ${checked} SGT.` :
        recordTime.day ? `Publication record ${shortFormatter.format(new Date(recordTime.day))} at ${recordTime.time} SGT.` : "";
      return { label: channel.label, state: "passed", time: checked || recordTime.time || "09:00",
        detail: `Full edition. Source cutoff ${stamp(selected.cutoff_sgt).time} SGT. ${timing}`, link: selected.url };
    }
    const future = timeState(day, "09:00", clock) === "scheduled";
    const unknown = !evidence.editions || relevant.some(record => evidence.files.get(record.id) === "unknown");
    const detail = future ? "Due from the morning publisher window." : unknown ?
      "Public feed, search or full-file verification was unavailable." : relevant.length ?
      "A dated record exists, but its file or search entry failed verification." : "No matching full public edition for this date.";
    return { label: channel.label, state: future ? "scheduled" : unknown ? "unknown" : "failed",
      time: "09:00", detail, link: research };
  }

  function auditRows(day, clock, evidence) {
    const audit = evidence.history[day];
    return windows.map(([time, label]) => {
      const logged = audit?.publisher?.[time];
      const state = logged?.[0] || timeState(day, time, clock);
      return { time, label, state, link: research, detail: logged?.[1] ||
        (state === "scheduled" ? "Checks for missing full editions and retries delivery." :
          "No public execution result was recorded for this exact window. See the individual delivery flags.") };
    });
  }

  function marketRows(day, clock, evidence) {
    const past = (evidence.history[day]?.market || []).map(([time, label, state, detail, key]) =>
      ({ time, label, state, detail, link: links[key] }));
    if (day !== clock.day) return past;
    const live = [];
    const prices = evidence.prices;
    const priceStamp = stamp(prices?.generated_at);
    const fresh = priceStamp.day === day;
    live.push({ time: fresh ? priceStamp.time : "08:30", label: "Share-price refresh",
      state: fresh ? "passed" : prices?.integrityError ? "failed" : timeState(day, "08:30", clock), link: links.prices,
      detail: fresh ? `Manifest hash matched. ${Object.keys(prices.quotes).length} instruments in the published close snapshot.` :
        prices?.integrityError ? "The published file did not match its manifest." :
          priceStamp.day ? `Latest verified refresh was ${shortFormatter.format(new Date(priceStamp.day))} at ${priceStamp.time} SGT.` : "Share-price readback unavailable." });
    if (prices?.quotes) {
      const exceptions = Object.entries(prices.quotes).filter(([, quote]) =>
        ["basis_review", "fetch_failed", "source_unverified"].includes(quote.status));
      const descriptions = { basis_review: "price-basis review", fetch_failed: "quote fetch failed", source_unverified: "source unverified" };
      live.push({ time: priceStamp.time || "08:30", label: "Share-price data checks",
        state: exceptions.length ? "failed" : fresh ? "passed" : "unknown", link: links.prices,
        detail: exceptions.length ? exceptions.map(([symbol, quote]) =>
          `${symbol.toUpperCase()} ${descriptions[quote.status]}`).join(" · ") : "No flagged quotes in the latest verified snapshot." });
    }
    const mas = evidence.mas;
    const masStamp = stamp(mas?.last_attempt);
    const checkedToday = masStamp.day === day;
    const observation = mas?.latest_observation_date;
    live.push({ time: checkedToday ? masStamp.time : "19:00", label: "MAS SGS refresh",
      state: checkedToday ? mas.status === "ok" ? "passed" : "failed" : timeState(day, "19:00", clock), link: links.mas,
      detail: observation ? `Latest observation ${shortFormatter.format(new Date(observation))}. ${
        checkedToday ? mas.status === "ok" ? "The source check completed." : "The latest source check reported an issue." :
          "A successful check for this date has not been confirmed."}` : "No published MAS readback available." });
    const wsj = evidence.wsj;
    const wsjFresh = wsj?.verified_on_sgt === day && wsj.quotes?.length > 0;
    live.push({ time: "07:00", label: "WSJ Treasury check", state: wsjFresh ? "passed" : timeState(day, "07:00", clock),
      link: links.wsj, detail: wsj?.as_of ? `Latest snapshot ${shortFormatter.format(new Date(wsj.as_of))} · ${wsj.quotes?.length || 0} quotes.${
        wsjFresh ? "" : " Today’s check has no public confirmation."}` : "WSJ snapshot readback unavailable." });
    return live;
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
      const response = await fetch(record.url, { cache: "no-cache", signal: AbortSignal.timeout(15000) });
      if (response.status === 404 || response.status === 410) return false;
      if (!response.ok) return "unknown";
      const html = await response.text();
      if (html.split(archiveTag).length !== 2) return false;
      return await hash(new TextEncoder().encode(html.replace(archiveTag, ""))) === record.full_report_sha256;
    } catch {
      return "unknown";
    }
  }

  async function load(clock) {
    const tasks = [Promise.all([json(content + "data/research-feed.json"), json(content + "data/site-search.json")])
      .then(([feed, search]) => collectRecords(feed, search)), json("data/automation-audit-history.json"),
      readPrices(), json(links.mas), json(links.wsj)];
    const results = await Promise.allSettled(tasks);
    const value = (index, fallback) => results[index].status === "fulfilled" ? results[index].value : fallback;
    const editions = value(0, null);
    const files = new Map();
    const recent = [...(editions || [])].filter(([key]) => key.slice(0, 10) >= shift(clock.day, -3));
    await Promise.all(recent.flatMap(([, records]) => records.filter(record => record.indexOK).map(async record => {
      files.set(record.id, await checkFile(record));
    })));
    return { editions, files, history: value(1, {}), prices: value(2, null), mas: value(3, null),
      wsj: value(4, null), failures: results.filter(item => item.status === "rejected").length };
  }

  if (typeof module !== "undefined") {
    module.exports = { channels, collectRecords, reportOutcome, auditRows, marketRows, datesThrough, stamp };
    return;
  }

  const get = id => document.getElementById(id);
  const dayInput = get("report-day");
  const refresh = get("refresh");
  const status = get("data-status");
  const historyRange = get("history-range");
  let clock = stamp(Date.now());
  let selectedDay = clock.day;
  let evidence;
  let selectedFlag;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function reportDay(day) {
    const reports = channels.map(channel => reportOutcome(channel, day, clock, evidence));
    const count = state => reports.filter(report => report.state === state).length;
    return { day, reports, passed: count("passed"), failed: count("failed"),
      unknown: count("unknown"), scheduled: count("scheduled") };
  }

  function setDay(day) {
    if (!evidence) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < firstDay || day > clock.day) {
      dayInput.value = selectedDay;
      return;
    }
    selectedDay = day;
    selectedFlag = undefined;
    render();
  }

  function showFlag(row, button) {
    document.querySelector("#flag-list [aria-pressed='true']")?.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-pressed", "true");
    selectedFlag = row.label;
    const detail = get("flag-detail");
    detail.className = `flag-detail ${row.state}`;
    detail.replaceChildren(element("h3", `${row.label} · ${labels[row.state]}`), element("p", row.detail));
    if (row.link) {
      const link = element("a", row.state === "passed" ? "Open verified evidence" : "Open evidence source");
      link.href = row.link;
      detail.append(link);
    }
  }

  function drawFlags(snapshot) {
    const rows = [...auditRows(snapshot.day, clock, evidence), ...snapshot.reports,
      ...marketRows(snapshot.day, clock, evidence)].sort((a, b) => a.time.localeCompare(b.time));
    const flagList = get("flag-list");
    const buttons = rows.map(row => {
      const item = element("li");
      const button = element("button", undefined, `flag-row ${row.state}`);
      button.type = "button";
      button.setAttribute("aria-pressed", "false");
      const time = element("time", row.time, "flag-clock");
      time.dateTime = row.time;
      const body = element("span");
      body.append(element("span", row.label, "flag-name"), element("span", labels[row.state], "flag-state"));
      button.append(time, body);
      button.addEventListener("click", () => showFlag(row, button));
      item.append(button);
      return item;
    });
    flagList.replaceChildren(...buttons);
    let initial = rows.findIndex(row => row.label === selectedFlag);
    if (initial < 0) initial = Math.max(0, rows.findIndex(row => row.state === "failed"));
    showFlag(rows[initial], buttons[initial].firstChild);
  }

  function drawTrend(history) {
    const target = element("p", "Target · 3 full reports per day", "target-line");
    const bars = element("div", undefined, "bars");
    const days = history.slice(0, 14).reverse();
    bars.style.setProperty("--columns", days.length);
    for (const day of days) {
      const state = day.unknown ? "unknown" : day.failed ? "failed" : day.scheduled ? "scheduled" : "passed";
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

  function drawHistory(history) {
    get("history-body").replaceChildren(...history.map(day => {
      const row = element("tr");
      const heading = element("th");
      heading.scope = "row";
      const button = element("button", dateFormatter.format(new Date(day.day)), "date-link");
      button.type = "button";
      if (day.day === selectedDay) button.setAttribute("aria-current", "date");
      button.addEventListener("click", () => setDay(day.day));
      heading.append(button);
      row.append(heading);
      for (const report of day.reports) {
        const cell = element("td");
        cell.append(element("span", labels[report.state], report.state));
        row.append(cell);
      }
      row.append(element("td", `${day.passed} / 3`), element("td", day.unknown || day.scheduled ? "—" : String(day.failed)));
      return row;
    }));
  }

  function render() {
    dayInput.value = selectedDay;
    dayInput.max = clock.day;
    get("previous-day").disabled = selectedDay <= firstDay;
    get("next-day").disabled = selectedDay >= clock.day;
    const history = datesThrough(clock.day).map(reportDay);
    const selected = reportDay(selectedDay);
    const upcoming = windows.find(([time]) => time > clock.time)?.[0];
    get("metric-live").textContent = `${selected.passed} / 3`;
    get("metric-missed").textContent = selected.unknown ? "—" : String(selected.failed);
    get("metric-rate").textContent = selected.unknown || selected.scheduled ? "—" : `${Math.round(selected.passed / 3 * 100)}%`;
    get("metric-next").textContent = upcoming || "09:00";
    get("next-note").textContent = upcoming ? "Today · Singapore time" : "Tomorrow · Singapore time";
    get("coverage-note").textContent = selected.unknown ? "Public evidence incomplete" : "Selected reporting day";
    get("day-caption").textContent = dateFormatter.format(new Date(selectedDay));
    drawFlags(selected);
    drawTrend(history);
    const range = historyRange.value === "all" ? history : history.slice(0, Number(historyRange.value));
    drawLanes(range);
    drawHistory(range);
  }

  async function refreshDashboard() {
    if (refresh.disabled) return;
    refresh.disabled = true;
    status.textContent = "Checking public evidence…";
    const lastDay = clock.day;
    clock = stamp(Date.now());
    if (selectedDay === lastDay) selectedDay = clock.day;
    try {
      evidence = await load(clock);
      render();
      dayInput.disabled = false;
      historyRange.disabled = false;
      const checked = stamp(Date.now());
      status.textContent = `Checked ${checked.time} SGT${evidence.failures ? " · Some sources unavailable" : ""}`;
    } catch {
      status.textContent = "Unable to load delivery evidence. Try Refresh.";
    } finally {
      refresh.disabled = false;
    }
  }

  dayInput.addEventListener("change", () => setDay(dayInput.value));
  get("previous-day").addEventListener("click", () => setDay(shift(selectedDay, -1)));
  get("next-day").addEventListener("click", () => setDay(shift(selectedDay, 1)));
  historyRange.addEventListener("change", render);
  refresh.addEventListener("click", refreshDashboard);
  for (const control of [dayInput, historyRange, get("previous-day"), get("next-day")]) control.disabled = true;
  refreshDashboard();
  setInterval(() => { if (!document.hidden) refreshDashboard(); }, 300000);
})();
