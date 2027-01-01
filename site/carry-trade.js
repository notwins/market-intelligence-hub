"use strict";
(() => {
  let records = [],
    selected = 0;
  const tenors = { us: 5, ch: 5 };
  // V1.2: format only at the display boundary. Applied observations keep their source values.
  const $ = (id) => document.getElementById(id);
  const paletteKey = "market-intel:carry:theme";
  const buttons = [...document.querySelectorAll(".palette button")];
  function palette(id) {
    if (!buttons.some((b) => b.dataset.theme === id)) id = "08";
    document.documentElement.dataset.carryTheme = id;
    for (const b of buttons)
      b.setAttribute("aria-pressed", String(b.dataset.theme === id));
  }
  try {
    palette(localStorage.getItem(paletteKey));
  } catch {
    palette("08");
  }
  for (const b of buttons)
    b.onclick = () => {
      palette(b.dataset.theme);
      try {
        localStorage.setItem(paletteKey, b.dataset.theme);
      } catch {
        /* Device storage is optional. */
      }
    };
  const formats = new Map();
  const decimals = (n, min, max = min, group = false) => {
    const key = [min, max, group].join("/");
    if (!formats.has(key))
      formats.set(
        key,
        new Intl.NumberFormat("en-US", {
          minimumFractionDigits: min,
          maximumFractionDigits: max,
          useGrouping: group,
        }),
      );
    return formats.get(key).format(n);
  };
  const clean = (v) => (Math.abs(v) < 1e-9 ? 0 : v);
  const sign = (v) => (clean(v) < 0 ? "−" : clean(v) > 0 ? "+" : "");
  const money = (v, signed = false, detail = false) => {
    const amount = Math.abs(clean(v));
    const dp = detail || (amount > 0 && amount < 1) ? 2 : 0;
    const prefix = signed || v < 0 ? sign(v) : "";
    if (amount && amount < 0.005) return prefix + "<$0.01";
    return prefix + "$" + decimals(amount, dp, dp, true);
  };
  const tone = (v) => (clean(v) < 0 ? "down" : clean(v) > 0 ? "up" : "");
  const fixed = (v, p) => clean(v).toFixed(p);
  const rateText = (v, exact = false) => {
    const n = clean(v);
    if (exact) return decimals(n, 2, 6);
    if (n !== 0 && Math.abs(n) < 0.01) {
      const places = Math.max(
        3,
        Math.min(6, Math.ceil(-Math.log10(Math.abs(n)))),
      );
      if (Math.abs(n) < 0.0000005) return n < 0 ? "−<0.000001" : "<0.000001";
      return decimals(n, places);
    }
    return decimals(n, 2);
  };
  const pct = (v, exact = false) => rateText(v, exact) + "%";
  const fxfmt = (v) => decimals(v, 4, v > 0 && v < 0.0001 ? 10 : 4);
  const bp = (v, signed = true) =>
    (signed ? sign(v) : "") + decimals(Math.abs(clean(v)), 0, 4) + " bp";
  const inputText = (c, v) => (c.data ? rateText(v, true) : fxfmt(v));
  const actualDate = (c, r, k = tenors[c.id]) =>
    c.data ? r[c.id + "Dates"][k] : r.fxDate;
  const dayFormatter = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const dayLabel = (d) =>
    !d
      ? "—"
      : d.length === 7
        ? monthLabel(d)
        : dayFormatter.format(new Date(d + "T00:00Z"));
  let period = 1,
    exportRows = [],
    state;
  const terms = ["1M", "6M", "12M", "2Y", "5Y", "10Y"];
  const charts = [
    {
      id: "fx",
      title: "USD/CHF exchange rate",
      label: "CHF per USD",
      min: 0.45,
      max: 1.25,
      step: 0.0001,
      initial: 0.85,
      foot: "Lower USD/CHF raises the USD cost of repayment.",
    },
    {
      id: "us",
      title: "USD investment yield",
      label: "Annual yield",
      min: -1,
      max: 10,
      step: 0.000001,
      initial: 4.5,
      data: true,
      foot: "This yield applies to your own capital and the borrowed funds.",
    },
    {
      id: "ch",
      title: "CHF borrowing rate",
      label: "Annual cost",
      min: -2,
      max: 7,
      step: 0.000001,
      initial: 0.7,
      data: true,
      foot: "Government yields are benchmarks. Your lender may charge more.",
    },
  ];
  for (const c of charts) {
    const { id, title, label, min, max, step, initial, data, foot } = c;
    $("cards").insertAdjacentHTML(
      "beforeend",
      `<section class="panel card"><h2>${title}</h2><small id="${id}sub"></small><div class="rate"><div><input id="${id}num" aria-label="${title} value" inputmode="decimal">${data ? "<span>%</span>" : ""}</div><label for="${id}">${label}</label></div><input class="range" type="range" aria-label="${title}" id="${id}" min="${min}" max="${max}" step="${step}" value="${initial}"><div class="row bounds"><span>${data ? pct(min) : fxfmt(min)}</span><span>${data ? pct(max) : fxfmt(max)}</span></div><div class="graph" id="${id}plot"></div><div class="choices ${id}" id="${id}choices"></div><div class="ref" id="${id}ref"></div><div class="takeaway" id="${id}Note"></div><div class="foot">${foot}</div></section>`,
    );
    $(id).oninput = () => {
      // Drag in whole basis points. Typed and imported observations retain sub-bp precision.
      if (data) $(id).value = decimals(+$(id).value, 2);
      sync(c);
    };
    if (data)
      $(id).onkeydown = (e) => {
        const shifts = {
          ArrowRight: 0.01,
          ArrowUp: 0.01,
          ArrowLeft: -0.01,
          ArrowDown: -0.01,
          PageUp: 0.1,
          PageDown: -0.1,
        };
        if (!(e.key in shifts)) return;
        e.preventDefault();
        $(id).value = decimals(+$(id).value + shifts[e.key], 2);
        sync(c);
      };
    const field = $(id + "num");
    field.oninput = () => {
      let v = Number(field.value);
      field.style.width =
        Math.max(2, Math.min(6, field.value.length * 0.56)) + "em";
      if (
        field.value.trim() &&
        v >= min &&
        v <= max &&
        Number(v.toFixed(data ? 6 : 4)) === v
      ) {
        $(id).value = v;
        sync(c, true);
      } else field.setAttribute("aria-invalid", "true");
    };
    field.onblur = () => sync(c);
    field.onkeydown = (e) => {
      if (e.key === "Enter") field.blur();
    };
    $(id + "choices").onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (data) tenors[id] = +b.value;
      else $("window").value = b.value;
      refresh();
      $(id + "choices")
        .querySelector(".active")
        ?.focus({ preventScroll: true });
    };
    $(id + "ref").onclick = (e) => {
      if (e.target.closest("button")) applyReference(c);
    };
  }
  function sync(c, typing = false) {
    const { id, min, max } = c,
      v = +$(id).value,
      n = $(id + "num");
    n.setAttribute("aria-invalid", "false");
    if (!typing) n.value = inputText(c, v);
    const punctuation =
      (n.value.includes(".") ? 0.5 : 0) + (n.value.startsWith("-") ? 0.35 : 0);
    n.style.width =
      Math.max(2, Math.min(10, n.value.length) - punctuation + 0.19) + "ch";
    $(id).setAttribute(
      "aria-valuetext",
      inputText(c, v) + (c.data ? "%" : " CHF per USD"),
    );
    $(id).style.setProperty("--v", ((v - min) / (max - min)) * 100 + "%");
    draw(c);
    calculate();
  }
  const swissKeys = ["3M", "6M", "12M", "2Y", "5Y", "10Y"];
  const monthFormatter = new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const monthLabel = (m) => monthFormatter.format(new Date(m + "-01T00:00Z"));
  const display = (v, isRate = true) =>
    v == null ? "—" : isRate ? pct(v) : fxfmt(v);
  const reference = (c, r) => (c.data ? r[c.id][tenors[c.id]] : r.fx);
  const isCurve = (c) => c.data && $("plotMode").value === "curve";
  const start = () => Math.max(0, records.length - Number($("window").value));
  async function loadHistory() {
    try {
      const fetchJSON = async (name) => {
        const res = await fetch("data/" + name + ".json", { cache: "no-cache" });
        if (!res.ok) throw Error(name);
        return res.json();
      };
      const [swiss, status] = await Promise.all([
        fetchJSON("swiss-government-yields"),
        fetchJSON("swiss-government-yields-status").catch(() => null),
      ]);
      if (status?.status === "failed") {
        $("swissStatus").textContent = "Latest check failed. Showing the last verified month.";
      } else if (status?.status === "awaiting_release") {
        $("swissStatus").textContent = "Awaiting the " + monthLabel(status.target_month) + " release. Checked daily until published.";
      } else if (status?.last_success) {
        $("swissStatus").textContent = "Monthly refresh · last verified " + status.last_success.slice(0, 10) + ".";
      }
      const rows = swiss.rows.slice(-120);
      if (
        rows.length !== 120 ||
        !rows.every(
          (r) =>
            /^\d{4}-\d\d$/.test(r.month) &&
            swissKeys.every((k) => Number.isFinite(r[k]) || r[k] === null),
        )
      )
        throw Error("Invalid Swiss data");
      $("swissSummary").textContent =
        monthLabel(rows[0].month) +
        " – " +
        monthLabel(swiss.through) +
        " · " +
        rows.length +
        " months · " +
        rows.filter((r) => r["6M"] !== null).length +
        " months with 6M bills · Annual yields in percent.";
      const renderSwiss = (exact) => {
        for (const b of $("precision").children) {
          const active = (b.value === "exact") === exact;
          b.classList.toggle("active", active);
          b.setAttribute("aria-pressed", String(active));
        }
        $("swissRows").innerHTML = [...rows]
          .reverse()
          .map(
            (r) =>
              '<tr><th scope="row">' +
              monthLabel(r.month) +
              "</th>" +
              swissKeys
                .map(
                  (k) =>
                    "<td>" +
                    (r[k] == null ? "—" : pct(r[k], exact)) +
                    "</td>" +
                    (["3M", "6M"].includes(k)
                      ? "<td>" + dayLabel(r[k + "Date"]) + "</td>"
                      : ""),
                )
                .join("") +
              "</tr>",
          )
          .join("");
      };
      renderSwiss(false);
      $("precision").onclick = (e) => {
        if (e.target.value) renderSwiss(e.target.value === "exact");
      };
      const fred = await fetchJSON("fred-daily");
      const ids = [
        "DEXSZUS",
        "DGS1MO",
        "DGS6MO",
        "DGS1",
        "DGS2",
        "DGS5",
        "DGS10",
      ];
      const monthly = ids.map((id) => {
        const series = fred.series.find((s) => s.provider_series === id);
        const months = new Map();
        for (const [day, v] of series.points) {
          if (!Number.isFinite(v)) continue;
          const m = day.slice(0, 7);
          if (!months.has(m) || months.get(m)[0] < day) months.set(m, [day, v]);
        }
        return months;
      });
      const combined = rows.map((r) => {
        const points = monthly.map(
          (series) => series.get(r.month) || [null, null],
        );
        return {
          month: r.month,
          fx: points[0][1],
          us: points.slice(1).map((p) => p[1]),
          ch: swissKeys.map((k) => r[k]),
          fxDate: points[0][0],
          usDates: points.slice(1).map((p) => p[0]),
          chDates: swissKeys.map((k) => r[k + "Date"] || r.month),
        };
      });
      if (!combined.some((r) => r.fx !== null && r.us.some(Number.isFinite)))
        throw Error("No overlapping FRED months");
      records = combined;
      selected = records.length - 1;
      $("month").disabled = false;
      $("observations").hidden = false;
      refresh();
    } catch (error) {
      $("coverage").textContent =
        "History unavailable. Reload to retry. Manual scenarios still work.";
      console.error(error);
    }
  }
  function explain(c) {
    if (!records.length) return;
    const r = records[selected],
      actual = reference(c, r),
      scenario = +$(c.id).value;
    const label = $(c.id + "Note");
    if (actual == null) {
      label.textContent =
        "No " +
        terms[tenors[c.id]] +
        " observation in " +
        monthLabel(r.month) +
        ". The slider stays independent.";
      return;
    }
    const gap = clean(scenario - actual);
    const name =
      c.id === "fx" ? "FX" : c.id === "ch" ? "Loan rate" : "USD yield";
    const delta = c.data
      ? bp(gap * 100, false)
      : fxfmt(Math.abs(gap)) + " CHF per USD";
    label.textContent =
      gap === 0
        ? name + " matches the selected observation."
        : name +
          " is " +
          delta +
          (gap > 0 ? " above " : " below ") +
          (c.id === "fx"
            ? "the selected rate."
            : c.id === "ch" && tenors.ch === 0
              ? "the 3M proxy."
              : "the government yield.");
  }
  function observationTable() {
    const visible = records.slice(start());
    const chName = tenors.ch === 0 ? "3M proxy" : terms[tenors.ch];
    const labels = [
      "Month",
      "USD/CHF",
      "FX date",
      "UST " + terms[tenors.us],
      "US date",
      "US Δ",
      "Swiss " + chName,
      "Swiss date",
      "Swiss Δ",
    ];
    $("observationHead").innerHTML = labels
      .map(
        (t, i) =>
          '<th scope="col" class="' +
          (i === 1
            ? "hist-fx"
            : i === 3
              ? "hist-us"
              : i === 6
                ? "hist-ch"
                : "") +
          '">' +
          t +
          "</th>",
      )
      .join("");
    $("observationLabel").textContent =
      "· " +
      visible.length +
      " months · UST " +
      terms[tenors.us] +
      " · Swiss " +
      chName;
    const cacheKey = [start(), tenors.us, tenors.ch].join("/");
    if ($("observationRows").dataset.key === cacheKey) {
      $("observationRows")
        .querySelector(".selected")
        ?.removeAttribute("aria-current");
      $("observationRows")
        .querySelector(".selected")
        ?.classList.remove("selected");
      const current = $("observationRows").rows[records.length - 1 - selected];
      current.classList.add("selected");
      current.setAttribute("aria-current", "true");
      return;
    }
    $("observationRows").dataset.key = cacheKey;

    $("observationRows").innerHTML = visible
      .map((r, i) => {
        const fields = [];
        for (const c of charts) {
          const v = reference(c, r);
          fields.push(
            v == null ? "—" : c.data ? pct(v, true) : fxfmt(v),
            v == null ? "—" : dayLabel(actualDate(c, r)),
          );
          if (c.data) {
            const last = i ? reference(c, visible[i - 1]) : null;
            fields.push(v == null || last == null ? "—" : bp((v - last) * 100));
          }
        }
        return (
          "<tr" +
          (i + start() === selected
            ? ' class="selected" aria-current="true"'
            : "") +
          '><th scope="row">' +
          monthLabel(r.month) +
          "</th>" +
          fields.map((x) => "<td>" + x + "</td>").join("") +
          "</tr>"
        );
      })
      .reverse()
      .join("");
  }

  function revealObservation() {
    if (!$("observations").open) return;
    const row = $("observationRows").querySelector(".selected");
    if (!row) return;
    const frame = row.closest(".scroll");
    const { top, bottom } = row.getBoundingClientRect();
    const box = frame.getBoundingClientRect();
    const header = $("observationHead").offsetHeight;
    if (top < box.top + header || bottom > box.bottom) {
      frame.scrollTop +=
        top - box.top - (frame.clientHeight + header - row.offsetHeight) / 2;
    }
  }

  $("observations").addEventListener("toggle", revealObservation);

  function refresh() {
    if (!records.length) return;
    selected = Math.max(start(), selected);
    const r = records[selected];
    observationTable();
    revealObservation();
    $("reading").textContent =
      $("plotMode").value === "curve"
        ? "Select a maturity on either curve. Maturities are evenly spaced. FX stays monthly."
        : "Select a point to compare that month. Choose “Apply month” to set all three sliders.";

    $("coverage").textContent =
      monthLabel(records[start()].month) +
      " – " +
      monthLabel(records.at(-1).month) +
      " · Monthly observations";
    $("month").innerHTML = records
      .slice(start())
      .map(
        (d, i) =>
          '<option value="' +
          (i + start()) +
          '">' +
          monthLabel(d.month) +
          "</option>",
      )
      .join("");
    $("month").value = selected;
    $("apply").disabled = !charts.every((c) =>
      Number.isFinite(reference(c, r)),
    );
    if ($("apply").disabled)
      $("coverage").textContent += " · No complete set for this month";
    $("apply").title = $("apply").disabled
      ? "One or more yields are unavailable for this month"
      : "Apply the selected month to all sliders";
    for (const c of charts) {
      const { id, data } = c,
        i = tenors[id],
        v = reference(c, r);
      const term = id === "ch" && i === 0 ? "3M proxy for 1M" : terms[i];
      $(id + "sub").textContent =
        id === "fx"
          ? "Federal Reserve H.10 · CHF per USD"
          : (id === "us"
              ? "US Treasury · H.15"
              : i < 2
                ? "Swiss bills via FFA"
                : "Swiss Confederation · SNB") +
            " · " +
            term +
            " · % p.a.";
      $(id + "choices").innerHTML = data
        ? terms
            .map(
              (t, k) =>
                `<button value="${k}" class="${k === i ? "active" : ""}" aria-pressed="${k === i}" title="${id === "ch" && !k ? "3M proxy for 1M" : t} · ${monthLabel(r.month)} · ${r[id][k] == null ? "No observation" : pct(r[id][k], true)}">${t}${id === "ch" && !k ? "*" : ""}<b>${display(r[id][k])}</b></button>`,
            )
            .join("")
        : [12, 36, 60, 120]
            .map(
              (n) =>
                `<button value="${n}" class="${n === +$("window").value ? "active" : ""}" aria-pressed="${n === +$("window").value}">${n / 12}Y</button>`,
            )
            .join("");
      const date = actualDate(c, r);
      $(id + "ref").innerHTML =
        v == null
          ? monthLabel(r.month) +
            " · " +
            (id === "ch" ? "No auction yield" : "No observation")
          : `<b>${data ? pct(v, true) : fxfmt(v)}</b> · ${dayLabel(date)} <button>Apply ${id === "fx" ? "FX" : "rate"}</button>`;
      draw(c);
    }
  }
  function applyReference(c) {
    const v = reference(c, records[selected]);
    if (!Number.isFinite(v)) return;
    $(c.id).value = v;
    sync(c);
  }
  $("apply").onclick = () => charts.forEach(applyReference);
  $("window").onchange = $("plotMode").onchange = refresh;
  $("month").onchange = () => {
    selected = +$("month").value;
    refresh();
  };
  function draw(c) {
    const { id, data } = c,
      box = $(id + "plot"),
      w = box.clientWidth,
      h = 200,
      L = data && pct(+$(id).value, true).length > 8 ? 79 : 63,
      R = w - 14,
      T = 15,
      B = 169,
      v = +$(id).value;
    if (!records.length || w < 100) return;
    explain(c);
    const curve = isCurve(c),
      visible = records.slice(start()),
      a = curve ? records[selected][id] : visible.map((r) => reference(c, r));
    const values = a.filter(Number.isFinite);
    let lo = Math.min(...values, v),
      hi = Math.max(...values, v),
      pad = Math.max(data ? 0.045 : 0.002, (hi - lo) * 0.12);
    lo -= pad;
    hi += pad;
    const x = (i) => L + (i * (R - L)) / (a.length - 1),
      y = (z) => B - ((z - lo) / (hi - lo)) * (B - T);
    let line = "",
      area = "",
      segment = "",
      first = 0;
    a.forEach((z, i) => {
      if (z == null) return;
      if (!segment) first = i;
      segment +=
        (segment ? "L" : "M") + x(i).toFixed(2) + " " + y(z).toFixed(2);
      if (a[i + 1] == null) {
        line += segment;
        area += segment + "L" + x(i) + " " + B + "H" + x(first) + "Z";
        segment = "";
      }
    });
    let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-describedby="${id}sub ${id}Note" aria-label="${c.title}, ${curve ? "yield curve" : "monthly observations"}, scenario ${data ? pct(v, true) : fxfmt(v)}"><defs><linearGradient id="${id}fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--c)" stop-opacity=".16"/><stop offset="1" stop-color="var(--c)" stop-opacity=".015"/></linearGradient></defs>`;
    for (let i = 0; i < 5; i++) {
      const z = lo + ((hi - lo) * i) / 4;
      svg += `<path d="M${L} ${y(z)}H${R}" stroke="var(--line)"/><text opacity="${Math.abs(y(z) - y(v)) < 17 ? 0 : 1}" x="${L - 6}" y="${y(z) + 4}" text-anchor="end">${data ? pct(z) : fxfmt(z)}</text>`;
    }
    svg += `<path d="${area}" fill="url(#${id}fill)"/><path d="${line}" stroke="var(--c)" stroke-width="2" fill="none" stroke-linejoin="round"/>`;
    const index = curve ? tenors[id] : selected - start();
    svg += `<path d="M${x(index)} ${T}V${B}" stroke="var(--c)" opacity=".55" stroke-dasharray="3 4"/>`;
    a.forEach((z, i) => {
      if (
        z !== null &&
        (curve ||
          i === index ||
          a.length <= 12 ||
          a[i - 1] == null ||
          a[i + 1] == null)
      )
        svg += `<circle cx="${x(i)}" cy="${y(z)}" r="${i === index ? 5 : curve ? 4 : 2.9}" stroke="${i === index ? "var(--c)" : "white"}" stroke-width="${i === index ? 2.5 : 1}" fill="${i === index ? "white" : "var(--c)"}"/>`;
      if (curve)
        svg += `<text x="${x(i)}" y="191" text-anchor="middle">${terms[i]}${id === "ch" && !i ? "*" : ""}</text>`;
    });
    if (!curve) {
      const ticks = w < 330 ? 3 : 4;
      for (let i = 0; i < ticks; i++) {
        const k = Math.round(((a.length - 1) * i) / (ticks - 1));
        svg += `<text x="${x(k)}" y="191" text-anchor="${i === 0 ? "start" : i === ticks - 1 ? "end" : "middle"}">${monthLabel(visible[k].month).replace(" 20", " ’")}</text>`;
      }
    }
    svg += `<path d="M${L} ${y(v)}H${R}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="5 4"/><rect x="0" y="${y(v) - 10}" width="${L}" height="20" fill="var(--ink)" rx="5"/><text class="badge" x="${L / 2}" y="${y(v) + 4}" text-anchor="middle">${data ? pct(v, true) : fxfmt(v)}</text></svg><div hidden class="tip"></div>`;
    box.innerHTML = svg;
    const tip = box.lastChild,
      nearest = (e) =>
        Math.min(
          a.length - 1,
          Math.max(
            0,
            Math.round(
              ((e.clientX - box.getBoundingClientRect().left - L) / (R - L)) *
                (a.length - 1),
            ),
          ),
        );
    box.onpointermove = (e) => {
      const i = nearest(e);
      tip.hidden = false;
      tip.textContent =
        (curve
          ? terms[i] + (id === "ch" && !i ? " proxy" : "")
          : monthLabel(visible[i].month)) +
        " · " +
        (a[i] == null
          ? "No observation"
          : data
            ? pct(a[i], true)
            : fxfmt(a[i]));
      tip.style.left =
        Math.max(0, Math.min(w - tip.offsetWidth, x(i) - tip.offsetWidth / 2)) +
        "px";
      tip.style.top =
        (a[i] == null ? 5 : y(a[i]) < 42 ? y(a[i]) + 12 : y(a[i]) - 36) + "px";
    };
    box.onpointerleave = () => (tip.hidden = true);
    box.onclick = (e) => {
      const i = nearest(e);
      if (curve) tenors[id] = i;
      else selected = start() + i;
      refresh();
    };
  }
  const inputs = ["capital", "funded", "loan"],
    read = (id) => Number($(id).value.replaceAll(",", "").trim());
  const headings = [
    "Period",
    "USD interest",
    "CHF interest in USD",
    "Net income",
    "Cumulative carry",
    "FX P/L",
    "Trade P/L",
    "Exit equity",
    "Net margin left",
  ];
  $("head").innerHTML = headings
    .map((x) => '<th scope="col">' + x + "</th>")
    .join("");
  function calculate() {
    let [capital, funded, loan] = inputs.map(read),
      invalid = false;
    inputs.forEach((id) => {
      const amount = read(id);
      const bad =
        !/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:[.][0-9]{0,2})?$/.test(
          $(id).value.trim(),
        ) ||
        amount > 1e10 ||
        (id !== "capital" && amount === 0);
      $(id).parentElement.classList.toggle("invalid", bad);
      invalid ||= bad;
    });
    $("download").disabled = invalid;
    $("warning").hidden = true;
    if (invalid) {
      state = null;
      $("rolled").textContent = "Check the highlighted amounts.";
      $("warning").hidden = false;
      $("warning").textContent =
        "Enter amounts up to 10 billion. Only own capital can be zero.";
      for (let id of ["stats", "flows", "basis", "marginBasis", "hold"])
        $(id).innerHTML = "";
      $("entry").value = "";
      return;
    }
    let fx = read("fx"),
      us = read("us") / 100,
      ch = read("ch") / 100,
      t = read("years"),
      entry = loan / funded,
      deposit = capital + funded,
      loanUSD = loan / fx,
      openingMargin = deposit - 1.07 * loanUSD,
      interest = deposit * us,
      cost = (loan * ch) / fx,
      net = interest - cost,
      carry = funded * us - cost,
      fxPL = funded - loanUSD,
      profit = fxPL + carry * t,
      equity = capital + net * t + fxPL,
      be = (entry * (1 + ch * t)) / (1 + us * t);
    $("entry").value = fxfmt(entry);
    const stat = (name, value, desc, cls = "") =>
      `<div class="stat"><div>${name}</div><strong class="${cls}">${value}</strong><small>${desc}</small></div>`;
    state = { capital, funded, loan, carry, t, profit, equity, us, ch, fx };
    updateRoll();
    let horizon = $("years").selectedOptions[0].textContent;
    $("stats").innerHTML =
      stat(
        "Annual net income",
        money(net, true),
        money(capital * us) + " own · " + money(carry) + " carry",
        tone(net),
      ) +
      stat(
        "Trade P/L · " + horizon,
        money(profit, true),
        money(fxPL, true) + " FX · " + money(carry * t, true) + " carry",
        tone(profit),
      ) +
      stat(
        "Exit equity · " + horizon,
        money(equity),
        capital === 0
          ? "Return on capital N/A · $0 own capital"
          : pct((equity / capital - 1) * 100) + " total return on capital",
        equity < 0 ? "down" : "",
      ) +
      stat(
        "Break-even USD/CHF",
        fxfmt(be),
        "To match investing own capital only",
      );
    const warnings = [];
    if (capital + fxPL < 0 || equity < 0)
      warnings.push(
        "Equity falls below zero. You may need additional funds to repay the loan, and a lender could force an earlier exit.",
      );
    if (clean(carry) <= 0)
      warnings.push(
        "The loan-funded position earns no positive carry. Waiting at these rates cannot offset an FX loss.",
      );
    else if (clean(fxPL) < 0)
      warnings.push(
        "FX loss of " +
          money(-fxPL) +
          ". At unchanged rates and FX, carry offsets it after about " +
          Math.ceil((-fxPL / carry) * 12 - 1e-8).toLocaleString("en-US") +
          " months. Refinancing is not guaranteed.",
      );
    if (warnings.length) {
      $("warning").hidden = false;
      $("warning").textContent = warnings.join(" ");
    }
    $("basis").textContent =
      "USD · " +
      money(deposit) +
      " invested · CHF " +
      loan.toLocaleString("en-US") +
      " due on exit (" +
      money(loanUSD) +
      ") · Flat FX " +
      fxfmt(fx);
    const marginAt = (years) => openingMargin + net * years;
    const marginText = (value) =>
      `<strong class="${tone(value)}">${money(value, true, true)}</strong>`;
    $("marginBasis").innerHTML =
      `Opening margin ${marginText(openingMargin)} · Net margin after ${horizon} ${marginText(marginAt(t))}` +
      '<br><span class="muted">Deposit AR 100% · Loan AR −107% · Negative margin means a shortfall.</span>';
    let html = "";
    exportRows = [
      [
        "Own USD",
        "Funded USD",
        "Loan CHF",
        "Entry CHF per USD",
        "Scenario CHF per USD",
        "USD rate %",
        "CHF rate %",
        "Months",
        "Loan interest cash flow (CHF)",
        "Principal if repaid (USD)",
        "Own capital interest (USD)",
        "Period carry (USD)",
        ...headings,
      ],
    ];
    for (let m = 0; m < t * 12; ) {
      let end = Math.min(t * 12, m + period),
        dt = (end - m) / 12,
        elapsed = end / 12;
      let label =
        period === 1
          ? "Month " + end
          : period === 12 && end - m === 12
            ? "Year " + end / 12
            : "Months " + (m + 1) + "–" + end;
      let cells = [
        interest * dt,
        -cost * dt,
        net * dt,
        carry * elapsed,
        fxPL,
        fxPL + carry * elapsed,
        capital + net * elapsed + fxPL,
        marginAt(elapsed),
      ];
      html +=
        '<tr><th scope="row">' +
        label +
        "</th>" +
        cells
          .map(
            (z, i) =>
              '<td class="' +
              ([2, 3, 4, 5, 7].includes(i) ? tone(z) : "") +
              '">' +
              money(z, i !== 6, true) +
              "</td>",
          )
          .join("") +
        "</tr>";
      exportRows.push([
        capital,
        funded,
        loan,
        entry,
        fxfmt(fx),
        rateText(read("us"), true),
        rateText(read("ch"), true),
        end,
        fixed(-loan * ch * dt, 2),
        fixed(-loanUSD, 2),
        fixed(capital * us * dt, 2),
        fixed(carry * dt, 2),
        label,
        ...cells.map((z) => fixed(z, 2)),
      ]);
      m = end;
    }
    $("flows").innerHTML = html;
    $("hold").innerHTML =
      "<strong>Hold one more year?</strong> At unchanged rates and FX, trade P/L goes from <b>" +
      money(profit, true) +
      "</b> to <b>" +
      money(profit + carry, true) +
      "</b> if you can renew the loan. Each row assumes a separate exit. FX P/L is counted once.";
  }
  let customRoll = false;
  function updateRoll() {
    if (!state) return;
    const { funded, loan, t, carry, profit, equity, capital } = state;
    if (!customRoll)
      for (let c of charts)
        $("next" + c.id).value = inputText(c, +$(c.id).value);
    if (["nextfx", "nextus", "nextch"].some((id) => !$(id).validity.valid)) {
      $("rolled").textContent = "Enter a valid value in each field.";
      return;
    }
    let x = read("nextfx"),
      u = read("nextus") / 100,
      c = read("nextch") / 100;
    let pl = carry * t + funded * (1 + u) - (loan * (1 + c)) / x,
      change = pl - profit,
      threshold = (loan * (1 + c)) / (loan / state.fx + funded * u);
    $("rolled").innerHTML =
      'Extended trade P/L <b class="' +
      tone(pl) +
      '">' +
      money(pl, true) +
      "</b> (" +
      money(change, true) +
      " vs closing at the selected horizon). Extended exit equity <b>" +
      money(equity + change + capital * u) +
      "</b>. " +
      (threshold > 0
        ? "USD/CHF must reach " +
          fxfmt(threshold) +
          " to match the earlier trade P/L."
        : "The extra year reduces trade P/L at any positive FX rate.");
  }
  for (let id of ["nextfx", "nextus", "nextch"])
    $(id).oninput = () => {
      customRoll = true;
      updateRoll();
    };
  $("match").onclick = () => {
    customRoll = false;
    updateRoll();
  };
  inputs.forEach((id) => {
    $(id).oninput = calculate;
    $(id).onblur = () => {
      if (!$(id).parentElement.classList.contains("invalid"))
        $(id).value = read(id).toLocaleString("en-US", {
          maximumFractionDigits: 2,
        });
      calculate();
    };
  });
  $("years").onchange = calculate;
  function setPeriod(p) {
    period = p;
    for (let b of $("periods").children) {
      b.classList.toggle("active", +b.value === p);
      b.setAttribute("aria-pressed", +b.value === p);
    }
    calculate();
    document.querySelector(".cash .scroll").scrollTop = 0;
  }
  $("periods").onclick = (e) => {
    if (e.target.value) setPeriod(+e.target.value);
  };
  $("reset").onclick = () => {
    customRoll = false;
    $("renew").open = false;
    inputs.forEach((id) => ($(id).value = $(id).defaultValue));
    $("years").value = 1;
    $("window").value = "120";
    $("plotMode").value = "history";
    tenors.us = tenors.ch = 5;
    selected = records.length - 1;
    refresh();
    charts.forEach((c) => {
      $(c.id).value = c.initial;
      sync(c);
    });
    setPeriod(1);
  };

  $("download").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\uFEFF" + exportRows.map((r) => r.join(",")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    a.download = "USD-CHF-carry-" + period + "m.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  let sizeFrame;
  window.onresize = () => {
    cancelAnimationFrame(sizeFrame);
    sizeFrame = requestAnimationFrame(() => charts.forEach(draw));
  };
  $("reset").click();

  loadHistory();
})();
