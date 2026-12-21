/* Shared by the historical peer table and the Group 09 daily-close simulator. */
(() => {
  "use strict";
  const series = { cap: "Market cap", revenue: "Revenue", income: "Net income" };
  const valid = Number.isFinite;
  const positive = n => valid(n) && n > 0;
  const fixed = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const billions = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const fmt = (n, suffix = "") => valid(n) ? fixed.format(n) + suffix : "N/M";
  const amount = n => !valid(n) ? "—" : n !== 0 && Math.abs(n) < .01 ? (n < 0 ? "−" : "") + "<0.01" : billions.format(n);
  const stamp = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
  const day = date => date ? stamp.format(new Date(date)) : "—";

  function node(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  // Keep the zero line visible, with negative net income below it.
  function scale(values) {
    const low = Math.min(0, ...values), high = Math.max(0, ...values);
    const raw = (high - low || 1) / 4;
    const unit = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].find(n => n * unit >= raw) * unit;
    const first = Math.floor(low / step), last = Math.ceil((high || (low ? 0 : 1)) / step);
    const position = v => (v / step - first) * 100 / (last - first);
    const ticks = Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
    return { position, ticks };
  }

  function mount(root, mark, options = {}) {
    const heat = options.heat ? window.NvdaChartOverlay : null;
    const group9 = root.id === "g9-valuation";
    const body = root.querySelector(".nvs-body");
    body.innerHTML = `
      <div class="nvs-browse" hidden>
        <span role="status"></span>
        <button type="button" aria-label="Previous price cards">←</button>
        <button type="button" aria-label="Next price cards">→</button>
      </div>
      <div class="nvs-cards" role="region" aria-label="Share price controls" tabindex="0"></div>
      <div class="nvs-charts">
        <figure class="nvs-fig">
          <figcaption><strong>Company comparison <span>USD Bil</span></strong>
            <div class="nvs-key" role="group" aria-label="Show or hide financial measures"></div>
          </figcaption>
          <div class="nvs-chart" role="region" aria-label="USD billions by company" tabindex="0">
            <div class="nvs-axis" aria-hidden="true"></div>
            <div class="nvs-plot"><div class="nvs-grid" aria-hidden="true"></div></div>
          </div>
        </figure>
        <figure class="nvs-fig">
          <figcaption><strong>Trailing P/E <span>×</span></strong></figcaption>
          <div class="nvs-multiples" role="region" aria-label="Trailing P/E comparison" tabindex="0"></div>
        </figure>
      </div>`;
    const get = selector => body.querySelector(selector);
    const rail = get(".nvs-cards"), browse = get(".nvs-browse"), legend = get(".nvs-key");
    const [prev, next] = browse.querySelectorAll("button");
    const chartBox = get(".nvs-chart");
    const plot = get(".nvs-plot"), axis = get(".nvs-axis"), grid = get(".nvs-grid");
    const multiples = get(".nvs-multiples");
    if (group9) {
      rail.classList.add("g9-pricegrid");
      multiples.id = "g9-pe-chart";
    }
    const edits = new Map();
    let cards = [];
    const measures = new Map();
    for (const [key, label] of Object.entries(series)) {
      const button = node("button", "nvs-" + key, label);
      button.type = "button";
      button.title = "Show or hide " + label.toLowerCase();
      button.setAttribute("aria-pressed", String(!heat || key !== "cap"));
      measures.set(key, button);
      button.onclick = () => {
        const selected = button.getAttribute("aria-pressed") === "true";
        if (selected && enabled().length === 1) return;
        button.setAttribute("aria-pressed", String(!selected));
        update();
      };
      legend.append(button);
    }
    const enabled = () => [...measures.keys()].filter(key => measures.get(key).getAttribute("aria-pressed") === "true");

    function page() {
      const count = cards.length;
      if (!count || !rail.clientWidth) return;
      browse.hidden = rail.scrollWidth <= rail.clientWidth + 1;
      if (browse.hidden) return;
      const width = cards[0].el.getBoundingClientRect().width + 10;
      const atEnd = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1;
      const start = atEnd ? count - Math.max(1, Math.round((rail.clientWidth + 10) / width)) : Math.round(rail.scrollLeft / width);
      const end = Math.min(count, start + Math.max(1, Math.floor((rail.clientWidth + 11) / width)));
      browse.firstElementChild.textContent = (end === start + 1 ? end : (start + 1) + "–" + end) + " of " + count;
      prev.disabled = rail.scrollLeft < 1;
      next.disabled = atEnd;
    }
    function scroll(direction) {
      const step = cards[0].el.getBoundingClientRect().width + 10;
      rail.scrollBy({ left: direction * step * Math.max(1, Math.floor((rail.clientWidth + 11) / step)) });
    }
    prev.onclick = () => scroll(-1);
    next.onclick = () => scroll(1);
    rail.addEventListener("scroll", () => {
      page();
      if (!cards.length) return;
      const stride = cards[0].el.getBoundingClientRect().width + 10;
      const start = Math.round(rail.scrollLeft / stride);
      const last = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1;
      const leading = cards[last ? cards.length - 1 : start];
      if (leading) leading.follow();
    }, { passive: true });
    new ResizeObserver(page).observe(rail);

    function makeCard(row) {
      const { company, eps } = row;
      const { ticker, quoteCurrency: currency } = company;
      const decimals = currency === "KRW" ? 0 : 2;
      const el = node("article", "nvs-card");
      el.dataset.ticker = ticker;
      el.setAttribute("aria-label", company.name);
      const head = node("div", "nvs-brand");
      const delta = node("span", "nvs-delta");
      head.append(mark(company), node("b", "", ticker), delta);
      const quote = node("div", "nvs-quote");
      const field = node("label", "nvs-field", "Price · " + currency);
      const input = node("input", "nvs-price"), slider = node("input", "nvs-slider");
      input.type = "number";
      input.inputMode = "decimal";
      input.max = "1000000000000";
      input.min = input.step = decimals ? "0.01" : "1";
      input.setAttribute("aria-label", ticker + " hypothetical price in " + currency);
      field.append(input);
      slider.type = "range";
      slider.min = "25";
      slider.max = "300";
      slider.setAttribute("aria-label", ticker + " price as percentage of close");
      const stats = node("dl", "");
      function stat(label) {
        const value = node("dd", "");
        stats.append(node("dt", "", label), value);
        return value;
      }
      const cap = stat("Cap · USD Bil");
      const pe = stat("Trailing P/E"), ey = stat("Earnings yield");
      const base = ticker === "NVDA" ? "QCOM" : "NVDA";
      let parity, adjusted;
      if (group9) {
        const epsValue = stat("Trailing EPS");
        epsValue.textContent = "$" + fmt(eps);
        parity = stat("At " + base + " P/E");
        if (ticker === "QCOM") adjusted = stat("P/E ex tax benefit");
        el.classList.add("g9-pricecard");
        el.dataset.g9Ticker = ticker;
        for (const [key, target] of Object.entries({ input, slider, quote, pe, ey, parity, adjusted, mode: delta })) {
          if (target) target.setAttribute("data-g9-" + key, "");
        }
      }
      el.append(head, quote, field, slider, stats);
      rail.append(el);

      function companyButton() {
        const button = node("button", "nvs-company", ticker);
        button.type = "button";
        button.prepend(mark(company));
        button.title = "Edit " + company.name + " price";
        button.setAttribute("aria-label", button.title);
        button.onclick = () => {
          el.scrollIntoView({ block: "nearest", inline: "center" });
          input.focus({ preventScroll: true });
          input.select();
        };
        return button;
      }
      const column = node("div", "nvs-column");
      column.dataset.ticker = ticker;
      const bars = node("div", "nvs-bars");
      column.append(bars, companyButton());
      const chart = {};
      for (const key of Object.keys(series)) {
        const bar = node("div", "nvs-" + key), value = node("span", "nvs-" + key);
        bar.setAttribute("aria-hidden", "true");
        bars.append(bar);
        column.append(value);
        chart[key] = { bar, value };
      }
      plot.append(column);
      const line = node("div", "nvs-line");
      line.dataset.ticker = ticker;
      const track = node("div", "nvs-track"), fill = node("div", ""), multiple = node("b", "");
      if (group9) line.classList.add("g9-barrow");
      track.append(fill);
      line.append(companyButton(), track, multiple);
      multiples.append(line);

      const card = { row, ticker, decimals, el, column, line, input, slider, quote, delta, cap, pe, ey, base, parity, adjusted, chart, fill, multiple };
      // Reveal the edited ticker inside both charts without moving the page.
      function follow() {
        const left = column.offsetLeft, top = line.offsetTop;
        if (left < chartBox.scrollLeft || left + column.offsetWidth > chartBox.scrollLeft + chartBox.clientWidth - axis.offsetWidth) {
          chartBox.scrollLeft = left - (chartBox.clientWidth - axis.offsetWidth - column.offsetWidth) / 2;
        }
        if (top < multiples.scrollTop || top + line.offsetHeight > multiples.scrollTop + multiples.clientHeight) {
          multiples.scrollTop = top - (multiples.clientHeight - line.offsetHeight) / 2;
        }
      }
      card.follow = follow;
      input.onfocus = slider.onfocus = follow;
      input.oninput = () => {
        edits.set(ticker, { text: input.value, price: input.valueAsNumber });
        update();
      };
      slider.oninput = () => {
        const price = card.row.price * slider.valueAsNumber / 100;
        input.value = price.toFixed(decimals);
        edits.set(ticker, { text: input.value, price });
        update();
      };
      return card;
    }

    function reference(c) {
      const { price, date, stale, archived, retained } = c.row;
      const ready = positive(price);
      c.input.disabled = c.slider.disabled = !ready;
      c.line.querySelector("button").disabled = c.column.querySelector("button").disabled = !ready;
      c.quote.classList.toggle("nv-old-price", Boolean(archived || retained || stale));
      c.quote.textContent = ready ? (archived ? "Archive" : retained ? "Retained" : "Close") + " " +
        (c.decimals ? fmt(price) : amount(price)) + " · " + day(date) + (stale ? " · stale" : "") : "No close this month";
      c.input.value = ready ? edits.get(c.ticker)?.text ?? price.toFixed(c.decimals) : "";
    }

    function update() {
      const keys = enabled();
      for (const [key, button] of measures) {
        button.setAttribute("aria-disabled", String(keys.length === 1 && keys[0] === key));
      }
      const values = cards.map(c => {
        const { price, cap, pe, eps, revenue, income } = c.row;
        // A displayed rounded close must reproduce the original unrounded observation.
        const current = edits.get(c.ticker)?.price ?? price;
        const factor = positive(current) && current >= Number(c.input.min) && current <= Number(c.input.max) && positive(price)
          ? current / price : null;
        return {
          current, factor, revenue, income,
          cap: factor && positive(cap) ? cap * factor : null,
          pe: !factor ? null : group9 ? current / eps : positive(pe) ? pe * factor : null,
        };
      });
      const byTicker = new Map(cards.map((c, i) => [c.ticker, values[i]]));
      const maxPE = Math.max(...values.map(v => v.pe || 0)) || 1;
      const { ticks, position } = scale(values.flatMap(v => keys.map(k => v[k])).filter(valid));
      const zero = position(0);
      axis.replaceChildren();
      grid.replaceChildren();
      for (const tick of ticks) {
        const label = node("span", "", amount(tick)), line = node("i", tick === 0 ? "nvs-zero" : "");
        label.style.bottom = line.style.bottom = position(tick) + "%";
        axis.append(label);
        grid.append(line);
      }
      const captions = node("div", "nvs-labels");
      for (const key of keys) captions.append(node("span", "nvs-" + key, series[key]));
      axis.append(captions);
      cards.forEach((c, i) => {
        const v = values[i], { factor, current, pe, cap } = v;
        const change = factor ? (factor - 1) * 100 : 0;
        c.el.dataset.move = change > .005 ? "up" : change < -.005 ? "down" : "flat";
        c.line.classList.toggle("nvs-edited", c.el.dataset.move !== "flat");
        c.column.classList.toggle("nvs-edited", c.el.dataset.move !== "flat");
        c.delta.textContent = !factor ? (c.input.disabled ? "—" : "Check price") :
          Math.abs(change) < .005 ? "At close" : (change > 0 ? "+" : "") + amount(change) + "%";
        c.input.setAttribute("aria-invalid", String(!factor && !c.input.disabled));
        c.slider.value = factor ? Math.round(factor * 100) : 100;
        c.slider.setAttribute("aria-valuetext", c.delta.textContent);
        c.cap.textContent = positive(cap) ? "$" + amount(cap) : "—";
        c.pe.textContent = c.multiple.textContent = factor ? fmt(pe, "×") : "—";
        if (heat) {
          c.pe.style.color = c.multiple.style.color = heat.peHeat(pe);
          c.input.style.color = factor ? heat.changeHeat(change / 100) : "";
        }
        c.ey.textContent = positive(pe) ? fmt(100 / pe, "%") : factor ? "N/M" : "—";
        if (group9) {
          const base = byTicker.get(c.base).pe;
          c.parity.textContent = positive(base) ? "$" + fmt(base * c.row.eps) : "—";
          if (c.adjusted) c.adjusted.textContent = factor ? fmt(current / (7928 / 1073), "×") : "—";
        }
        c.fill.style.width = (positive(pe) ? pe / maxPE * 100 : 0) + "%";
        for (const [key, { bar, value }] of Object.entries(c.chart)) {
          bar.hidden = value.hidden = !keys.includes(key);
          const end = valid(v[key]) ? position(v[key]) : zero;
          bar.style.bottom = Math.min(end, zero) + "%";
          bar.style.height = Math.abs(end - zero) + "%";
          value.textContent = amount(v[key]);
          const period = key === "cap" ? c.row.date : c.row.end;
          bar.title = value.title = c.ticker + " · " + series[key] + " · " + day(period) + " · " +
            (valid(v[key]) ? "USD " + amount(v[key]) + " Bil" : "Unavailable");
          value.setAttribute("aria-label", value.title);
        }
      });
    }

    function setRows(rows, reset = false) {
      if (reset) edits.clear();
      if (rows.length !== cards.length || rows.some((row, i) => cards[i].ticker !== row.company.ticker)) {
        rail.replaceChildren();
        plot.replaceChildren(grid);
        multiples.replaceChildren();
        cards = rows.map(makeCard);
        rail.scrollLeft = multiples.scrollTop = chartBox.scrollLeft = 0;
      }
      cards.forEach((c, i) => {
        c.row = rows[i];
        reference(c);
      });
      update();
      page();
    }
    root.querySelector("[data-scenario-reset]").onclick = () => setRows(cards.map(c => c.row), true);
    return { setRows };
  }

  window.NvidiaPriceScenarios = { mount };
})();
