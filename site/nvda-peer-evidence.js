(() => {
  "use strict";

  const scope = document.getElementById("investment-alternatives");
  const index = document.getElementById("nv-peer-sources");
  if (!scope || !index) return;

  const citationSelector = [
    ".g1-source", ".v-source", ".source", ".sources", ".source-links", ".source-note", ".source-row",
    ".source-register", ".argument-sources", ".chart-sources", ".citations", ".refs", ".g9-source", ".g9-quote-source",
    "a[id$='-source']", "a[id*='-source-']", "a[id$='-reference']", "a[data-g9-source]", "blockquote"
  ].join(",");
  const methods = {
    1: "#method", 2: "#methodology", 3: "div#limitations", 5: "#revision-method",
    6: "#methods", 7: "footer.methodology", 8: "footer#sources, details.card-method", 10: "section#sources"
  };
  const methodTitle = /^(?:(?:plain.english )?glossary|methodology and coverage limitations|sources[,\s]+(?:and calculations|definitions and (?:limitations|review notes)))$/i;
  const limits = "p[id$='-limit'],p[id$='-limits'],p[id$='-limitations'],p#limitations,p.case-limit";
  const colors = {
    NVDA: "#285c27", AMD: "#9b3234", INTC: "#225b8a", AVGO: "#a22e42", MRVL: "#674290",
    GOOGL: "#21568f", TSM: "#92372a", ASML: "#285b8a", AMAT: "#674290", MU: "#225b8a",
    "SK hynix":"#a04427", "Samsung Electronics":"#633e8d", ANET: "#225783", MSFT: "#963c21",
    AMZN: "#854618", META: "#654190", DELL: "#21588a", HPE: "#1d6762", SMCI: "#8c3e26",
    ORCL: "#a12f3d", CRWV: "#284d92", NBIS: "#654190", ARM: "#177275", QCOM: "#225391",
    AAPL: "#634770", PLTR: "#225d84", NOW: "#17685d", CRM: "#60438b"
  };
  const aliases = {
    NVDA: ["Nvidia"], GOOGL: ["Google", "GOOG"], ARM: ["Arm Holdings"], TSM: ["Taiwan Semiconductor"],
    SMCI: ["Super Micro Computer", "Super Micro"], META: ["Meta Platforms"], HPE: ["Hewlett Packard Enterprise"],
    MRVL: ["Marvell Technology"], ANET: ["Arista"], MU: ["Micron Technology"], DELL: ["Dell Technologies"],
    NBIS: ["Nebius Group"], PLTR: ["Palantir Technologies"], AVGO: ["Broadcom Inc."]
  };
  const clean = text => text.trim().replace(/\s+/g, " ");

  function create(tag, text = "", className = "") {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function sourceLink(text, href) {
    const link = create("a", text);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener";
    return link;
  }

  const groups = [...scope.querySelectorAll(".nv-alt-group")].map((section, position) => {
    const number = position + 1;
    const title = clean(section.querySelector(".nv-peer-group-title a").firstChild.textContent);
    const details = create("details");
    details.id = "nv-peer-sources-" + number;
    details.append(create("summary", "Group " + String(number).padStart(2, "0") + " · " + title));
    const bibliography = create("ul", "", "nv-peer-source-links");
    const notes = create("details", "", "nv-peer-source-notes");
    notes.append(create("summary", "Definitions, limitations and quotations"));
    const notesList = create("ul");
    notes.append(notesList);
    notes.hidden = true;
    details.append(bibliography, notes);
    index.querySelector(".nv-peer-source-groups").append(details);

    const reports = new Map();
    for (const link of section.querySelectorAll(".nv-alt-topic-rail article h5 a")) {
      const url = new URL(link.href);
      url.hash = "";
      if (!reports.has(url.href)) reports.set(url.href, number === 9 ? clean(link.textContent) : title);
    }
    const primary = section.querySelector(".nv-peer-group-title a");
    if (primary.origin === location.origin && primary.pathname.startsWith("/market-intelligence-content/research/")) {
      reports.set(primary.href, title);
    }
    const companyNames = new Map();
    for (const company of section.querySelectorAll("[data-peer-ticker]")) {
      const ticker = company.dataset.peerTicker;
      for (const name of [ticker, clean(company.textContent), ...(aliases[ticker] || [])]) {
        companyNames.set(name, colors[ticker]);
      }
    }
    const escape = value => value.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&");
    const names = [...companyNames.keys()].sort((a, b) => b.length - a.length).map(escape);
    const pattern = new RegExp("(?<![\\p{L}\\p{N}])(?:" + names.join("|") + ")(?![\\p{L}\\p{N}])", "gu");
    return {
      number, section, details, bibliography, notes, notesList, reports, pattern, companyNames,
      links: new Map(), definitions: new Map()
    };
  });

  function addLink(group, href, label, base) {
    if (!href || href.startsWith("#") || !label) return;
    const url = new URL(href, base);
    if (!["https:", "http:"].includes(url.protocol)) return;
    if (/\/(?:search|legal\/[^/]+)\.html$/.test(url.pathname)) return;
    const current = group.links.get(url.href);
    if (!current || current.startsWith("Primary source")) group.links.set(url.href, clean(label));
  }

  function addNote(group, note) {
    const value = clean(note);
    if (value) group.definitions.set(value.toLowerCase(), value);
  }

  function evidenceBlocks(root, group) {
    const selectors = [citationSelector, limits, methods[group.number], group.number === 4 ? "p.links" : ""].filter(Boolean);
    const blocks = new Set(root.querySelectorAll(selectors.join(",")));
    for (const heading of root.querySelectorAll("summary, h2, h3")) {
      if (methodTitle.test(clean(heading.textContent))) {
        const container = heading.closest("details, section, footer");
        if (container && container !== root) blocks.add(container);
      }
    }
    return [...blocks].filter(block => {
      const parent = block.parentElement;
      return parent && ![...ancestors(parent, root)].some(element => blocks.has(element));
    });
  }

  function* ancestors(element, root) {
    for (let current = element; current && current !== root; current = current.parentElement) yield current;
  }

  function collect(group, root, base, hide = false) {
    const blocks = evidenceBlocks(root, group);
    for (const block of blocks) {
      const links = block.matches("a[href]") ? [block] : block.querySelectorAll("a[href]");
      for (const link of links) {
        if (!link.matches("[data-mih-auto],[data-mih-semantic]")) {
          addLink(group, link.getAttribute("href"), citationLabel(link, base), base);
        }
      }
      const paragraphs = block.querySelectorAll("p,dd");
      if (paragraphs.length) {
        for (const paragraph of paragraphs) {
          if (!paragraph.matches(citationSelector)) addNote(group, paragraph.textContent);
        }
      } else if (!links.length || block.matches("blockquote")) {
        addNote(group, block.textContent);
      }
      if (hide) block.setAttribute("data-nv-peer-evidence", "");
    }

    const inlineLinks = new Set();
    for (const link of root.querySelectorAll("a[href]")) {
      if (link.closest("nav, [data-mih-auto], .mih-colour-chip") || link.matches("[data-mih-semantic]")) continue;
      const href = link.getAttribute("href");
      const url = new URL(href, base);
      if (url.origin !== location.origin || /\/(?:data|research)\//.test(url.pathname)) {
        addLink(group, href, citationLabel(link, base), base);
        if (hide && !link.closest("[data-nv-peer-evidence]") && !link.matches("[download], .button") &&
            (url.origin !== location.origin || /\/data\//.test(url.pathname))) inlineLinks.add(link);
      }
    }
    for (const link of inlineLinks) {
      const paragraph = link.closest("p, figcaption");
      if (paragraph && [...paragraph.querySelectorAll("a[href]")].every(item => inlineLinks.has(item))) {
        const text = [...paragraph.childNodes].filter(item => !item.matches?.("a")).map(item => item.textContent).join("");
        if (!clean(text).replace(/^(?:sources?|filings?|references?)\s*[:·]?\s*/i, "").replace(/[\s·,:;/|()\-–—]+/g, "")) {
          paragraph.setAttribute("data-nv-peer-evidence", "");
          continue;
        }
      }
      if (link.closest("td, th") && /filing|source|10-[kq]|8-k|quote|reference/i.test(link.textContent)) {
        link.setAttribute("data-nv-peer-evidence", "");
      } else if (!link.closest("[data-nv-peer-evidence]")) {
        link.removeAttribute("href");
        link.setAttribute("data-nv-peer-unlinked", "");
      }
    }
  }

  function citationLabel(link, base) {
    const label = clean(link.textContent);
    if (!/^primary source$/i.test(label)) return label;
    const context = link.closest("figure, article, section")?.querySelector("figcaption h3, figcaption h4, h2, h3, h4");
    return label + " · " + (context ? clean(context.textContent) : new URL(link.getAttribute("href"), base).hostname);
  }

  function render(group) {
    const links = [...group.links].map(([href, label]) => {
      const item = create("li");
      item.append(sourceLink(label, href));
      return item;
    });
    group.bibliography.replaceChildren(...links);
    group.notes.hidden = !group.definitions.size;
    group.notesList.replaceChildren(...[...group.definitions.values()].map(note => create("li", note)));
    highlight(group.bibliography, group);
    highlight(group.notesList, group);
  }

  for (const group of groups) {
    for (const [href, name] of group.reports) addLink(group, href, name + " · original report", location.href);
    for (const element of group.section.querySelectorAll("[data-peer-source]")) {
      addLink(group, element.dataset.peerSource, element.dataset.peerSourceLabel, location.href);
    }
    render(group);
  }
  const edgeBrief = document.getElementById("g9-visual-overview");
  collect(groups[8], edgeBrief, location.href, true);
  render(groups[8]);

  function compile() {
    const status = index.querySelector("[role=status]");
    index.dataset.sourceState = "loading";
    status.textContent = "Compiling group sources…";
    collect(groups[8], edgeBrief, location.href, true);
    Promise.all(groups.map(async group => {
      const results = await Promise.allSettled([...group.reports].map(async ([href]) => {
        const response = await fetch(href, { signal: AbortSignal.timeout(18000) });
        if (!response.ok) throw Error("Source unavailable");
        const doc = new DOMParser().parseFromString(await response.text(), "text/html");
        collect(group, doc.querySelector("main") || doc.body, href);
      }));
      render(group);
      return results.some(result => result.status === "rejected");
    })).then(results => {
      const partial = results.some(Boolean);
      index.dataset.sourceState = partial ? "partial" : "ready";
      status.textContent = partial ? "Some source lists could not load. The original reports are linked by group." : "";
    });
  }
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    compile();
  }, { rootMargin: "320px 0px" });
  observer.observe(index);

  function highlight(root, group) {
    const doc = root.ownerDocument;
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(text) {
        return text.parentElement?.closest("svg,script,style,option,textarea,button,[data-nv-peer-evidence],.nv-evidence-name")
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);
    for (const text of textNodes) {
      const value = text.nodeValue;
      const matches = [...value.matchAll(group.pattern)];
      if (!matches.length) continue;
      const result = doc.createDocumentFragment();
      let start = 0;
      for (const match of matches) {
        result.append(value.slice(start, match.index));
        const name = doc.createElement("span");
        name.className = "nv-evidence-name";
        name.style.setProperty("--nv-evidence-company", group.companyNames.get(match[0]));
        name.textContent = match[0];
        result.append(name);
        start = match.index + match[0].length;
      }
      result.append(value.slice(start));
      text.replaceWith(result);
    }
  }

  function addRackFigure(doc, source) {
    if (!source.pathname.includes("group-09-nvidia-vs-qualcomm-")) return;
    const reason = [...doc.querySelectorAll(".reasons li > strong")].find(el => clean(el.textContent) === "Direct rack demand");
    if (!reason) return;
    const figure = doc.createElement("figure");
    figure.className = "nv-rack-figure";
    figure.setAttribute("aria-label", "Reported data center revenue and management target");
    const facts = [
      ["NVIDIA", "$108B", "Reported Data Center revenue · Q3 FY2027", "Quarter ended 25 Oct 2026 · up 110% year over year"],
      ["Qualcomm", "$5B", "Management’s Data Center revenue target · FY2027", "Full-year target reiterated 4 Nov 2026"]
    ];
    for (const [name, amount, basis, date] of facts) {
      const box = doc.createElement("div");
      for (const [tag, text] of [["b", name], ["strong", amount], ["span", basis], ["small", date]]) {
        const item = doc.createElement(tag);
        item.textContent = text;
        box.append(item);
      }
      figure.append(box);
    }
    reason.parentElement.querySelector("p").after(figure);
  }

  function moveFilingDates(selected, groupIndex) {
    const doc = selected.ownerDocument;
    const periods = new Set();
    const dateText = /\b(?:20\d{2}(?:-\d\d-\d\d)?|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*)\b/i;
    const periodLabel = /^(?:(?:latest|fiscal|reported)\s+)*(?:quarter|period|year)[ -]+(?:ends?|ended|end dates?)(?:\s|:|$)/i;
    let quarterSummary = "";
    for (const item of selected.querySelectorAll("p[id$='-date'], p.meta, p.chart-meta, p.fine, p.guide, p.g1-small")) {
      if (item.closest("[data-nv-peer-evidence]")) continue;
      const text = clean(item.textContent);
      if (!dateText.test(text)) continue;
      const match = text.match(/^((?:US\$|USD|EUR|TWD|KRW)\s+(?:millions|billions))\s*·\s*((?:quarter|period|year)\s+ended\b.+)$/i);
      if (match) {
        item.textContent = match[1];
        periods.add(match[2]);
      } else if (item.id.endsWith("-date") || periodLabel.test(text)) {
        if (/^quarter[ -]+ends(?:\s+in\b|:)/i.test(text)) {
          if (!quarterSummary || /^quarter ends:/i.test(text)) quarterSummary = text;
        } else {
          periods.add(text);
        }
        item.setAttribute("data-nv-filing-meta", "");
      }
    }
    const bridgeTicker = selected.querySelector("#cash-bridge-instrument");
    bridgeTicker?.setAttribute("data-nv-filing-meta", "");
    const figures = [...selected.querySelectorAll("details.data-detail")].filter(detail =>
      /^Exact figures and fiscal dates$/i.test(clean(detail.querySelector("summary")?.textContent || ""))
    );
    if (!quarterSummary && !periods.size && !figures.length) return;

    const filing = doc.createElement("details");
    filing.className = "nv-peer-filing-details";
    const label = doc.createElement("summary");
    label.textContent = quarterSummary || figures.length || [...periods].some(text => /\bquarter\b|\bQ[1-4]\b/i.test(text))
      ? "Latest quarter filings" : "Filing periods";
    filing.append(label);
    const list = doc.createElement("ul");
    for (const date of [quarterSummary, ...periods]) {
      const singlePeriod = date.match(/^quarter ended (.+)$/i);
      if (!date || (singlePeriod && quarterSummary.includes(singlePeriod[1]))) continue;
      const item = doc.createElement("li");
      item.textContent = date;
      list.append(item);
    }
    if (list.childElementCount) filing.append(list);
    if (figures.length) {
      const tables = doc.createElement("div");
      tables.className = "nv-peer-filing-tables";
      for (const detail of figures) {
        detail.querySelector("summary").textContent = "Exact figures";
        tables.append(detail);
      }
      filing.append(tables);
    }
    const sources = doc.createElement("button");
    sources.type = "button";
    sources.className = "nv-peer-filing-sources";
    sources.textContent = "Group sources";
    sources.addEventListener("click", () => openGroupSources(groupIndex));
    filing.append(sources);
    const destination = selected.matches("figure") && selected.lastElementChild?.matches("figcaption")
      ? selected.lastElementChild : selected;
    destination.append(filing);
  }

  function openGroupSources(groupIndex) {
    const group = groups[groupIndex];
    render(group);
    group.details.open = true;
    group.details.scrollIntoView({ block: "start" });
  }

  window.NvidiaPeerEvidence = {
    cite(groupIndex, href, label) {
      const group = groups[groupIndex];
      addLink(group, href, label, location.href);
      if (group.details.open) render(group);
    },
    decorate(doc, selected, { source, groupIndex }) {
      const group = groups[groupIndex];
      collect(group, doc.querySelector("main") || doc.body, source.href, true);
      addRackFigure(doc, source);
      moveFilingDates(selected, groupIndex);
      highlight(selected, group);
      if (group.details.open) render(group);
    },
    open: openGroupSources
  };
})();
