(() => {
  "use strict";

  const section = document.getElementById("investment-alternatives");
  if (!section) return;

  const status = document.getElementById("nv-alt-status");
  const cards = document.getElementById("nv-alt-cards");
  const benchmarkData = document.getElementById("nv-alt-benchmark-data");
  const dataLink = section.querySelector("a[download]");
  const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const share = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
  const preciseShare = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

  function el(tag, label, className) {
    const node = document.createElement(tag);
    if (label) node.textContent = label;
    if (className) node.className = className;
    return node;
  }

  function link(label, href) {
    const anchor = el("a", label);
    anchor.href = href;
    if (anchor.origin !== location.origin) {
      anchor.target = "_blank";
      anchor.rel = "noopener";
    }
    return anchor;
  }

  function cash(company, amount) {
    return company.currency + " " + number.format(amount / 1000) + "B";
  }

  function fcf(company) {
    return company.amounts.operatingCashFlow - company.amounts.cashCapex;
  }

  function metrics(company) {
    const { revenue, operatingIncome } = company.amounts;
    const list = el("dl", "", "nv-alt-metrics");
    for (const [label, value] of [
      ["Revenue", cash(company, revenue)],
      ["Operating margin", share.format(operatingIncome / revenue)],
      ["Free cash flow margin", share.format(fcf(company) / revenue)],
    ]) {
      const tile = el("div");
      tile.append(el("dt", label), el("dd", value));
      list.append(tile);
    }
    return list;
  }

  function fiscalEnd(company) {
    const period = el("time", date.format(new Date(company.fiscalEnd)));
    period.dateTime = company.fiscalEnd;
    return period;
  }

  function geography(company) {
    const block = el("div", "", "nv-alt-geography");
    block.append(el("p", company.geographyBasis + ".", "nv-alt-basis"));
    const list = el("dl", "", "nv-alt-geo-list");
    for (const [label, value] of Object.entries(company.geography)) {
      const ratio = value / company.amounts.revenue;
      const country = el("div");
      country.append(el("dt", label), el("dd", preciseShare.format(ratio)));
      list.append(country);
    }
    block.append(list, link("Geography disclosure ↗", company.geographySource));
    return block;
  }

  function financials(company, benchmark, ticker) {
    const container = el("div", "", "nv-alt-comparison");
    const table = el("table", "", "nv-alt-table");
    table.append(el("caption", "Annual amounts in billions of reporting currency"));
    const header = table.createTHead().insertRow();
    for (const label of ["Measure", ticker + " · " + company.currency, "NVDA · " + benchmark.currency]) {
      const cell = el("th", label);
      cell.scope = "col";
      header.append(cell);
    }
    const body = table.createTBody();
    const moneyLine = field => item => number.format(item.amounts[field] / 1000);
    const margin = field => item => share.format(item.amounts[field] / item.amounts.revenue);
    const rows = [
      ["Fiscal year ended", fiscalEnd],
      ["Revenue", moneyLine("revenue")],
      ["Gross margin", margin("grossProfit")],
      ["Operating margin", margin("operatingIncome")],
      ["Operating cash flow", moneyLine("operatingCashFlow")],
      ["Cash capital spending", moneyLine("cashCapex")],
      ["Free cash flow", item => number.format(fcf(item) / 1000)],
      ["Free cash flow margin", item => share.format(fcf(item) / item.amounts.revenue)],
      ["Total assets", moneyLine("assets")],
      ["Total liabilities", moneyLine("liabilities")],
      ["Liabilities / assets", item => share.format(item.amounts.liabilities / item.amounts.assets)],
    ];
    for (const [label, value] of rows) {
      const row = body.insertRow();
      const heading = el("th", label);
      heading.scope = "row";
      row.append(heading);
      for (const item of [company, benchmark]) row.insertCell().append(value(item));
    }
    container.append(table);
    return container;
  }

  function card(ticker, company, benchmark) {
    const article = el("article", "", "nv-alt-card");
    article.id = "alternative-" + ticker.toLowerCase();
    const header = el("header", "", "nv-alt-card-head");
    const logo = el("img");
    logo.src = "assets/company-logos/" + company.logo + ".webp";
    logo.alt = "";
    logo.width = 42;
    logo.height = 42;
    logo.loading = "lazy";
    const title = el("div");
    title.append(el("h4", company.name + " · " + ticker), el("p", company.sector));
    header.append(logo, title);

    const reasons = el("dl", "", "nv-alt-reasons");
    reasons.append(
      el("dt", "Why consider it"), el("dd", company.caseFor),
      el("dt", "Trade-off against NVIDIA"), el("dd", company.tradeoff),
    );
    const details = el("details", "", "nv-alt-details");
    details.append(el("summary", "Financials vs NVIDIA and country revenue"), financials(company, benchmark, ticker));
    details.append(el("h5", "Revenue by country or region"), geography(company));
    const sources = el("p", "", "nv-alt-links");
    sources.append(link(company.form + " annual filing ↗", company.filing));
    if (company.beta3PeerId) {
      const query = new URLSearchParams({ ticker: "NVDA US", peers: company.beta3PeerId });
      sources.append(link("NVIDIA vs " + ticker + " in BETA 3 ↗", "stocks-beta3.html?" + query + "#comparison"));
    }
    if (company.financingSource) sources.append(link("Financing disclosure ↗", company.financingSource));
    if (company.businessSource) sources.append(link("TPU and cloud update ↗", company.businessSource));
    article.append(header, metrics(company), reasons, details, sources);
    return article;
  }

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function setupRail(track) {
    const items = Array.from(track.children);
    if (!items.length) return;
    const context = track.classList.contains("nv-alt-topic-rail");
    const rtl = track.dir === "rtl";
    const sign = rtl ? -1 : 1;
    const label = track.getAttribute("aria-label") ||
      document.getElementById(track.getAttribute("aria-labelledby")).textContent.trim();

    track.setAttribute("role", "region");
    const controls = el("div", "", "nv-alt-scroll-controls");
    if (context) controls.classList.add("nv-alt-context-controls");
    if (rtl) controls.dir = "rtl";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", label + " scroll controls");
    const count = el("span", "", "nv-alt-scroll-count");
    const positionTrack = el("span", "", "nv-alt-position-track");
    const positionThumb = el("span", "", "nv-alt-position-thumb");
    positionTrack.setAttribute("aria-hidden", "true");
    positionTrack.append(positionThumb);
    const progress = el("div", "", "nv-alt-scroll-progress");
    progress.append(count, positionTrack);

    const buttons = ["previous", "next"].map((direction, i) => {
      const button = el("button", "", "nv-alt-slide-button");
      const mark = el("span", Boolean(i) !== rtl ? "→" : "←", "nv-alt-slide-icon");
      mark.setAttribute("aria-hidden", "true");
      const label = el("span", i ? "Next" : "Previous", "nv-alt-slide-label");
      const hint = el("span", "", "nv-alt-slide-title");
      const copy = el("span", "", "nv-alt-slide-copy");
      copy.append(label, hint);
      button.append(mark, copy);
      button.type = "button";
      button.setAttribute("aria-label", "Scroll to " + direction + " card");
      button.setAttribute("aria-controls", track.id);
      return { button, hint };
    });
    const [{ button: back, hint: backHint }, { button: next, hint: nextHint }] = buttons;
    controls.append(back, progress, next);
    const frame = el("div", "", "nv-alt-rail-frame");
    let endControls;
    let endButtons;
    if (context) {
      const carousel = el("div", "", "nv-alt-context-carousel");
      endControls = el("div", "", "nv-alt-context-end-controls");
      endControls.hidden = true;
      if (rtl) endControls.dir = "rtl";
      endControls.setAttribute("role", "group");
      endControls.setAttribute("aria-label", label + " end controls");
      endButtons = buttons.map(({ button }, i) => {
        const endButton = el("button", button.querySelector(".nv-alt-slide-icon").textContent);
        endButton.type = "button";
        endButton.setAttribute("aria-label", i ? "Next research card" : "Previous research card");
        endButton.setAttribute("aria-controls", track.id);
        endButton.onclick = () => {
          track.focus({ preventScroll: true });
          move(i ? 1 : -1);
        };
        endControls.append(endButton);
        return endButton;
      });
      frame.classList.add("nv-alt-context-frame");
      track.before(carousel);
      carousel.append(controls, frame, endControls);
    } else {
      track.before(controls, frame);
    }
    frame.append(track);

    const topics = items.map(item => item.querySelector("h5, h4, strong")?.textContent.trim() || item.textContent.trim());
    const position = item => sign * (item.offsetLeft - items[0].offsetLeft);
    const startPadding = parseFloat(getComputedStyle(track).paddingInlineStart) || 0;
    const max = () => Math.max(0, track.scrollWidth - track.clientWidth);
    const goTo = (start, instant = false) => {
      const animated = !instant && !reducedMotion.matches && track.closest(".nv-stage-enabled");
      track.scrollTo({ left: sign * start, behavior: animated ? "smooth" : "instant" });
    };
    function move(direction) {
      const current = sign * track.scrollLeft;
      if (direction < 0 ? current <= 2 : current >= max() - 2) return;
      const target = direction > 0
        ? items.find(item => position(item) > current + 2)
        : items.findLast(item => position(item) < current - 2);
      if (context && controls.getBoundingClientRect().bottom <= (document.querySelector(".nv-jump")?.offsetHeight || 0)) {
        controls.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
      }
      goTo(target ? position(target) : direction > 0 ? max() : 0);
    }

    let selected;
    function fitCard() {
      track.style.setProperty("--nv-context-height", selected.offsetHeight + "px");
      endControls.hidden = controls.hidden || selected.offsetHeight <= window.innerHeight - 90;
    }
    const cardSize = context && new ResizeObserver(fitCard);
    let queued = false;
    function update() {
      queued = false;
      const start = Math.max(0, Math.min(max(), sign * track.scrollLeft));
      const width = track.clientWidth;
      if (!width) return;
      const end = start + width;
      const scrollWidth = track.scrollWidth;
      const total = scrollWidth - width;
      const offsets = items.map(item => ({ left: position(item) + startPadding, width: item.offsetWidth }));
      back.disabled = start <= 2;
      next.disabled = start >= total - 2;
      controls.hidden = total <= 2;
      if (context) {
        endButtons[0].disabled = back.disabled;
        endButtons[1].disabled = next.disabled;
      }
      frame.classList.toggle("has-more-left", !(rtl ? next : back).disabled);
      frame.classList.toggle("has-more-right", !(rtl ? back : next).disabled);

      const fullyVisible = offsets.map(({ left, width }) => left >= start - 2 && left + width <= end + 2);
      let first = fullyVisible.indexOf(true);
      if (first < 0) first = Math.max(0, offsets.findIndex(({ left, width }) => left + width / 2 >= start));
      const last = Math.max(first, fullyVisible.lastIndexOf(true));
      if (context && items[first] !== selected) {
        cardSize.disconnect();
        selected = items[first];
        for (const item of items) {
          item.classList.toggle("is-current", item === selected);
          item.inert = item !== selected;
        }
        cardSize.observe(selected);
        track.dispatchEvent(new CustomEvent("nvda-context-card", { bubbles: true, detail: selected }));
      }
      if (context) fitCard();
      count.textContent = (first === last ? String(first + 1) : (first + 1) + "–" + (last + 1)) + " of " + items.length;
      positionThumb.style.insetInlineStart = 100 * start / scrollWidth + "%";
      positionThumb.style.width = 100 * width / scrollWidth + "%";
      for (const [button, hint, index] of [[back, backHint, first - 1], [next, nextHint, last + 1]]) {
        const title = button.disabled ? "" : topics[index] || "";
        hint.textContent = title;
        button.title = title;
        button.setAttribute("aria-description", title);
      }

      offsets.forEach(({ left, width }, i) => {
        const ratio = width > 0 ? Math.max(0, Math.min(1, (Math.min(end, left + width) - Math.max(start, left)) / width)) : 1;
        items[i].style.setProperty("--nv-rail-presence", reducedMotion.matches ? 1 : ratio.toFixed(3));
      });
    }
    function queueUpdate() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    }

    back.onclick = () => move(-1);
    next.onclick = () => move(1);
    if (context) {
      let pan = 0;
      let stepped = false;
      let panEnd;
      track.addEventListener("nvda-context-step", event => move(sign * event.detail));
      track.addEventListener("nvda-context-pan", event => {
        clearTimeout(panEnd);
        panEnd = setTimeout(() => { pan = 0; stepped = false; }, 165);
        pan += event.detail;
        if (!stepped && Math.abs(pan) >= 45) {
          stepped = true;
          move(sign * Math.sign(pan));
        }
      });
      track.addEventListener("nvda-context-select", event => {
        goTo(position(event.detail), true);
        update();
      });
    }
    track.addEventListener("scroll", queueUpdate, { passive: true });
    track.addEventListener("keydown", event => {
      if (event.target !== track) return;
      switch (event.key) {
        case "ArrowLeft": move(-sign); break;
        case "ArrowRight": move(sign); break;
        case "Home": goTo(0); break;
        case "End": goTo(max()); break;
        default: return;
      }
      event.preventDefault();
    });
    new ResizeObserver(queueUpdate).observe(track);
    if (context) window.addEventListener("resize", queueUpdate, { passive: true });
    reducedMotion.addEventListener("change", queueUpdate);
    update();
  }

  function markVisibleGroups() {
    const groupLinks = new Map([...section.querySelectorAll(".nv-alt-index-card")].map(link => [link.hash, link]));
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        target.classList.toggle("is-active", isIntersecting);
        const link = groupLinks.get("#" + target.id);
        if (!link) continue;
        if (isIntersecting) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
    }, { rootMargin: "-24% 0px -30% 0px" });
    section.querySelectorAll(".nv-alt-band").forEach(band => observer.observe(band));
  }

  function alignInitialSectionLink() {
    const hash = location.hash;
    const target = document.getElementById(hash.slice(1));
    if (!target || !section.contains(target)) return;

    const events = new AbortController();
    const align = () => {
      if (!events.signal.aborted && location.hash === hash) {
        target.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
      }
    };
    // The charts above this section can grow after the browser's first fragment scroll.
    const historyReady = new MutationObserver(() => {
      historyReady.disconnect();
      requestAnimationFrame(align);
    });
    historyReady.observe(document.body, { attributes: true, attributeFilter: ["data-nvda-history"] });
    for (const name of ["pointerdown", "wheel", "keydown", "hashchange"]) {
      window.addEventListener(name, () => {
        events.abort();
        historyReady.disconnect();
      }, { once: true, passive: true, signal: events.signal });
    }
    window.addEventListener("load", align, { once: true, signal: events.signal });
    requestAnimationFrame(align);
  }

  function openLinkedCard() {
    const hash = location.hash;
    if (!/^#alternative-[a-z]+$/.test(hash)) return;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    target.querySelector("details").open = true;
    target.scrollIntoView({ block: "start", inline: "start", behavior: "instant" });
  }

  async function render() {
    try {
      const response = await fetch(dataLink.href);
      if (!response.ok) throw new Error("Filing comparison data unavailable");
      const { companies: { NVDA: benchmark, ...alternatives } } = await response.json();
      const reference = el("p", "NVIDIA fiscal year ended ", "nv-alt-basis");
      reference.append(fiscalEnd(benchmark), " · ", link("10-K ↗", benchmark.filing));
      const locations = el("details", "", "nv-alt-details");
      locations.append(el("summary", "NVIDIA revenue by country or region"), geography(benchmark));
      benchmarkData.append(reference, metrics(benchmark), locations);
      cards.replaceChildren(...Object.entries(alternatives).map(([ticker, company]) => card(ticker, company, benchmark)));
      setupRail(cards);
      status.hidden = true;
      openLinkedCard();
    } catch (error) {
      status.textContent = "The cards could not load. Open the linked JSON for the figures and filing URLs.";
      console.error(error);
    }
  }

  section.querySelectorAll("[data-nv-alt-rail]:not(#nv-alt-cards)").forEach(setupRail);
  markVisibleGroups();
  alignInitialSectionLink();
  window.addEventListener("hashchange", openLinkedCard);
  render();
})();
