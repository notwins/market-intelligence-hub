"use strict";
(() => {
  let records = [],
    selected = 0;
  const tenors = { us: 5, ch: 5 };
  const $ = (id) => document.getElementById(id),
    money = (v, signed = false) =>
      (v < -0.499 ? "−" : signed && v > 0.499 ? "+" : "") +
      "$" +
      Math.round(Math.abs(v)).toLocaleString("en-US"),
    tone = (v) => (v < -0.499 ? "down" : v > 0.499 ? "up" : ""),
    fixed = (v, p) => v.toFixed(p),
    pct = (v) => Number(v.toFixed(3)) + "%",
    fxfmt = (v) => fixed(v, 4);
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
      digits: 4,
      foot: "Lower USD/CHF raises the USD cost of repayment.",
    },
    {
      id: "us",
      title: "USD investment yield",
      label: "Annual yield",
      min: -1,
      max: 10,
      step: 0.001,
      initial: 4.5,
      digits: 2,
      data: true,
      foot: "Applies to own capital and loan proceeds.",
    },
    {
      id: "ch",
      title: "CHF borrowing rate",
      label: "Annual cost",
      min: -2,
      max: 7,
      step: 0.001,
      initial: 0.7,
      digits: 2,
      data: true,
      foot: "Personal borrowing costs can differ from government yields.",
    },
  ];
  for (const c of charts) {
    const { id, title, sub, label, min, max, step, initial, data, foot } = c;
    $("cards").insertAdjacentHTML(
      "beforeend",
      `<section class="panel card"><h2><i class="dot"></i>${title}</h2><small id="${id}sub"></small><div class="rate"><div><input id="${id}num" aria-label="${title} value" inputmode="decimal">${data ? "<span>%</span>" : ""}</div><label for="${id}">${label}</label></div><input class="range" type="range" aria-label="${title}" id="${id}" min="${min}" max="${max}" step="${step}" value="${initial}"><div class="row bounds"><span>${data ? pct(min) : min.toFixed(2)}</span><span>${data ? pct(max) : max.toFixed(2)}</span></div><div class="graph" id="${id}plot"></div><div class="choices ${id}" id="${id}choices"></div><div class="ref" id="${id}ref"></div><div class="foot">${foot}</div></section>`,
    );
    $(id).oninput = () => sync(c);
    const field = $(id + "num");
    field.oninput = () => {
      let v = Number(field.value);
      field.style.width =
        Math.max(2, Math.min(6, field.value.length * 0.56)) + "em";
      if (field.value.trim() && v >= min && v <= max) {
        $(id).value = v;
        sync(c, true);
      } else field.style.outline = "2px solid #cc5249";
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
    };
    $(id + "ref").onclick = (e) => {
      if (e.target.closest("button")) applyReference(c);
    };
  }
  function sync(c, typing = false) {
    const { id, min, max, data, digits } = c,
      v = +$(id).value,
      n = $(id + "num");
    n.style.outline = "";
    if (!typing)
      n.value =
        data && Math.round(v * 1000) % 10 ? fixed(v, 3) : fixed(v, digits);
    n.style.width = n.value.length * 0.56 - 0.12 + "em";
    $(id).style.setProperty("--v", ((v - min) / (max - min)) * 100 + "%");
    draw(c);
    calculate();
  }
  const swissKeys = ["3M", "6M", "12M", "2Y", "5Y", "10Y"];
  const monthLabel = (m) =>
    new Date(m + "-01T00:00Z").toLocaleDateString("en-GB", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  const display = (v, isRate = true) =>
    v == null ? "—" : isRate ? pct(+v.toFixed(3)) : fxfmt(v);
  const reference = (c, r) => (c.data ? r[c.id][tenors[c.id]] : r.fx);
  const isCurve = (c) => c.data && $("plotMode").value === "curve";
  const start = () => Math.max(0, records.length - Number($("window").value));
  async function loadHistory() {
    try {
      const fetchJSON = async (name) => {
        const res = await fetch("data/" + name + ".json");
        if (!res.ok) throw Error(name);
        return res.json();
      };
      const swiss = await fetchJSON("swiss-government-yields");
      const rows = swiss.rows;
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
        monthLabel(swiss.from) +
        " – " +
        monthLabel(swiss.through) +
        " · " +
        rows.length +
        " months · " +
        rows.filter((r) => r["6M"] !== null).length +
        " months with 6M bills · Annual yields in percent.";
      $("swissRows").innerHTML = [...rows]
        .reverse()
        .map(
          (r) =>
            "<tr><td>" +
            monthLabel(r.month) +
            "</td>" +
            swissKeys
              .map(
                (k) =>
                  "<td>" +
                  display(r[k]) +
                  "</td>" +
                  (["3M", "6M"].includes(k)
                    ? "<td>" + (r[k + "Date"] || "—") + "</td>"
                    : ""),
              )
              .join("") +
            "</tr>",
        )
        .join("");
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
      refresh();
    } catch (error) {
      $("coverage").textContent =
        "History unavailable. Reload to retry. Manual scenarios still work.";
      console.error(error);
    }
  }
  function refresh() {
    if (!records.length) return;
    selected = Math.max(start(), selected);
    const r = records[selected];
    $("coverage").textContent =
      monthLabel(records[start()].month) +
      " – " +
      monthLabel(records.at(-1).month) +
      " · Select a point to compare that month.";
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
          ? "Federal Reserve via FRED · CHF per USD"
          : (id === "us"
              ? "US Treasury via FRED"
              : i < 2
                ? "Swiss federal bills"
                : "Swiss Confederation · SNB") +
            " · " +
            term;
      $(id + "choices").innerHTML = data
        ? terms
            .map(
              (t, k) =>
                `<button value="${k}" class="${k === i ? "active" : ""}" aria-pressed="${k === i}" title="${id === "ch" && !k ? "3M proxy for 1M" : t} · ${monthLabel(r.month)}">${t}${id === "ch" && !k ? "*" : ""}<b>${display(r[id][k])}</b></button>`,
            )
            .join("")
        : [12, 36, 60, 120]
            .map(
              (n) =>
                `<button value="${n}" class="${n === +$("window").value ? "active" : ""}" aria-pressed="${n === +$("window").value}">${n / 12}Y</button>`,
            )
            .join("");
      const date = data ? r[id + "Dates"][i] : r.fxDate;
      $(id + "ref").innerHTML =
        v == null
          ? monthLabel(r.month) +
            " · " +
            (id === "ch" ? "No auction yield" : "No observation")
          : `<b>${display(v, data === true)}</b> · ${date.length === 7 ? monthLabel(date) : date} <button>Apply ${id === "fx" ? "FX" : "rate"}</button>`;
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
      h = 182,
      L = 56,
      R = w - 14,
      T = 15,
      B = 153,
      v = +$(id).value;
    if (!records.length || w < 100) return;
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
    let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${c.title}, ${curve ? "yield curve" : "monthly observations"}, scenario ${display(v, !!data)}"><defs><linearGradient id="${id}fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--c)" stop-opacity=".16"/><stop offset="1" stop-color="var(--c)" stop-opacity=".015"/></linearGradient></defs>`;
    for (let i = 0; i < 5; i++) {
      const z = lo + ((hi - lo) * i) / 4;
      svg += `<path d="M${L} ${y(z)}H${R}" stroke="#e6ebf1"/><text opacity="${Math.abs(y(z) - y(v)) < 17 ? 0 : 1}" x="${L - 6}" y="${y(z) + 4}" text-anchor="end">${data ? fixed(z, 2) + "%" : fixed(z, 3)}</text>`;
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
        svg += `<circle cx="${x(i)}" cy="${y(z)}" r="${i === index ? 5 : curve ? 4 : 2.9}" stroke="white" stroke-width="1" fill="var(--c)"/>`;
      if (curve)
        svg += `<text x="${x(i)}" y="175" text-anchor="middle">${terms[i]}${id === "ch" && !i ? "*" : ""}</text>`;
    });
    if (!curve) {
      const ticks = w < 330 ? 3 : 4;
      for (let i = 0; i < ticks; i++) {
        const k = Math.round(((a.length - 1) * i) / (ticks - 1));
        svg += `<text x="${x(k)}" y="175" text-anchor="${i === 0 ? "start" : i === ticks - 1 ? "end" : "middle"}">${monthLabel(visible[k].month).replace(" 20", " ’")}</text>`;
      }
    }
    svg += `<path d="M${L} ${y(v)}H${R}" stroke="#203b55" stroke-width="1.5" stroke-dasharray="5 4"/><rect x="0" y="${y(v) - 10}" width="56" height="20" fill="#203b55" rx="5"/><text class="badge" x="28" y="${y(v) + 4}" text-anchor="middle">${data ? fixed(v, Math.round(v * 1000) % 10 ? 3 : 2) + "%" : fxfmt(v)}</text></svg><div hidden class="tip"></div>`;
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
        display(a[i], !!data);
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
  ];
  $("head").innerHTML = headings.map((x) => "<th>" + x + "</th>").join("");
  function calculate() {
    let [capital, funded, loan] = inputs.map(read),
      invalid = false;
    inputs.forEach((id, i) => {
      let bad =
        !/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:[.][0-9]{0,2})?$/.test(
          $(id).value.trim(),
        ) || !(read(id) > 0 && read(id) <= 1e10);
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
        "Enter positive amounts up to 10 billion in each highlighted field.";
      for (let id of ["stats", "flows", "basis", "hold"]) $(id).innerHTML = "";
      $("entry").value = "";
      return;
    }
    let fx = read("fx"),
      us = read("us") / 100,
      ch = read("ch") / 100,
      t = read("years"),
      entry = loan / funded,
      interest = (capital + funded) * us,
      cost = (loan * ch) / fx,
      net = interest - cost,
      carry = funded * us - cost,
      fxPL = funded - loan / fx,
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
        fixed((equity / capital - 1) * 100, 2) + "% total return on capital",
        equity < 0 ? "down" : "",
      ) +
      stat(
        "Break-even USD/CHF",
        fxfmt(be),
        "To match investing own capital only",
      );
    const warnings = [];
    if (capital + fxPL <= 0 || equity <= 0)
      warnings.push(
        "Equity reaches zero or less. You may need additional funds to repay the loan, and a lender could force an earlier exit.",
      );
    if (carry <= 0)
      warnings.push(
        "The loan-funded position earns no positive carry. Waiting at these rates cannot offset an FX loss.",
      );
    else if (fxPL < -0.5)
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
      money(capital + funded) +
      " invested · CHF " +
      loan.toLocaleString("en-US") +
      " due on exit (" +
      money(loan / fx) +
      ") · Flat FX " +
      fxfmt(fx);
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
      ];
      html +=
        "<tr><td>" +
        label +
        "</td>" +
        cells
          .map(
            (z, i) =>
              '<td class="' +
              ([2, 3, 5].includes(i) ? tone(z) : "") +
              '">' +
              money(z, i !== 6) +
              "</td>",
          )
          .join("") +
        "</tr>";
      exportRows.push([
        capital,
        funded,
        loan,
        entry,
        fx,
        read("us"),
        read("ch"),
        end,
        fixed(-loan * ch * dt, 2),
        fixed(-loan / fx, 2),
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
      for (let id of ["fx", "us", "ch"]) $("next" + id).value = $(id).value;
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
    document.querySelector(".scroll").scrollTop = 0;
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
  window.onresize = () => charts.forEach(draw);
  $("reset").click();

  loadHistory();
})();
