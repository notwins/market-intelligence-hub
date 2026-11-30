(() => {
  "use strict";

  const scope = document.getElementById("investment-alternatives");
  if (!scope) return;
  const notes = document.getElementById("nv-embedded-disclosures");
  const reportGroups = [...scope.querySelectorAll(".nv-alt-group")].map(group => ({
    host: group, topics: [...group.querySelectorAll(".nv-alt-topic-rail article h5 a")],
  }));
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const collectedNotes = new Set();
  let active, observer, filingData, touchStart;

  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  function button(text, action) {
    const el = node("button", text);
    el.type = "button";
    el.onclick = action;
    return el;
  }

  function anchor(text, href) {
    const el = node("a", text);
    el.href = href;
    return el;
  }

  const reader = node("section", "", "nv-inline-reader");
  const bar = node("div", "", "nv-inline-toolbar");
  const caption = node("h5", "", "nv-inline-caption");
  caption.id = "nv-inline-article-title";
  reader.setAttribute("aria-labelledby", caption.id);
  const pager = node("div", "", "nv-inline-actions");
  const back = button("← Prev", () => open(active.group, active.index - 1));
  back.setAttribute("aria-label", "Previous card");
  const next = button("Next →", () => open(active.group, active.index + 1));
  const switchView = button("Full report", () => {
    setMode(!active.full);
    reader.scrollIntoView({ block: "start", behavior: "instant" });
  });
  const share = button("Copy card link", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      status.textContent = "Card link copied.";
    } catch {
      status.textContent = "Copy the card link from the address bar.";
    }
  });
  const closeButton = button("Close", () => {
    const old = active;
    close();
    history.replaceState(history.state, "", "#" + reportGroups[old.group].host.id);
    old.link.focus();
  });
  const original = anchor("Original report ↗", "#");
  original.target = "_blank";
  original.rel = "noopener";
  const reportNotes = anchor("Sources & terms", "#nv-embedded-notes");
  reportNotes.addEventListener("click", () => { document.getElementById("nv-embedded-notes").open = true; });
  const links = node("div", "", "nv-inline-actions nv-inline-links");
  const status = node("p", "", "nv-inline-status");
  status.setAttribute("role", "status");
  const body = node("div", "", "nv-inline-body");
  const geography = node("div", "", "nv-inline-geo");
  geography.hidden = true;
  pager.append(back, next, switchView, closeButton);
  links.append(share, original, reportNotes);
  bar.append(caption, pager, links, status);
  reader.append(bar, geography, body);
  bar.addEventListener("pointerdown", event => {
    touchStart = event.pointerType === "touch" && !event.target.closest("button,a") ? [event.clientX, event.clientY] : null;
  });
  bar.addEventListener("pointercancel", () => { touchStart = null; });
  bar.addEventListener("pointerup", event => {
    if (!touchStart || !active) return;
    const [x, y] = touchStart;
    touchStart = null;
    const dx = event.clientX - x;
    if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(event.clientY - y)) open(active.group, active.index - Math.sign(dx));
  });

  function allowed(url) {
    return url.origin === location.origin && (url.pathname.startsWith("/market-intelligence-content/research/")
      || url.pathname.endsWith("/nvda-peer-group-04-hbm.html"));
  }

  function cardHash(group, index) {
    return "#peer-article-" + (group + 1) + "-" + (index + 1);
  }

  function close() {
    if (!active) return;
    observer?.disconnect();
    active.link.removeAttribute("aria-current");
    active = null;
    body.replaceChildren();
    reader.remove();
  }

  function open(group, index, updateUrl = true) {
    const entry = reportGroups[group];
    const link = entry?.topics[index];
    if (!link) return;
    const source = new URL(link.href);
    if (!allowed(source)) return;
    const hash = cardHash(group, index);
    if (updateUrl && location.hash !== hash) history.pushState(history.state, "", hash);
    if (active?.link === link) return;

    observer?.disconnect();
    active?.link.removeAttribute("aria-current");
    const frame = node("iframe", "", "nv-inline-frame");
    frame.title = link.textContent.trim();
    const fragment = source.hash.slice(1);
    source.hash = "";
    const direction = active?.group === group ? Math.sign(index - active.index) : 0;
    active = { group, index, link, frame, source, fragment, direction, full: !fragment };
    reader.id = hash.slice(1);
    if (reader.parentElement !== entry.host) entry.host.querySelector(".nv-alt-topic-rail").closest(".nv-alt-rail-frame").after(reader);
    link.setAttribute("aria-current", "true");
    caption.textContent = "Card " + (index + 1) + " of " + entry.topics.length + " · " + frame.title;
    back.disabled = index === 0;
    next.disabled = index + 1 === entry.topics.length;
    switchView.hidden = !fragment;
    switchView.textContent = "Full report";
    share.hidden = !navigator.clipboard;
    original.href = link.href;
    status.textContent = "Loading the report…";
    showNvidiaGeography(active);
    body.replaceChildren(frame);
    frame.addEventListener("load", () => {
      if (active?.frame === frame) mountFrame();
    });
    frame.src = source.href;
    revealSelectedTopic(link);
    requestAnimationFrame(() => reader.scrollIntoView({ block: "start", behavior: "instant" }));
  }

  function showNvidiaGeography(selection) {
    geography.hidden = true;
    geography.replaceChildren();
    if (!/country|geograph|where the sales are booked/i.test(selection.link.textContent)) return;
    filingData ??= fetch(document.querySelector("#nv-peer-pair-comparison a[download]").href)
      .then(response => response.ok ? response.json() : null)
      .catch(() => null);
    filingData.then(data => {
      if (!data || selection !== active) return;
      const geo = data.nvidiaQuarterGeography;
      const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
      geography.append(node("h6", "NVIDIA country revenue · quarter ended 25 Oct 2026"));
      const list = node("dl");
      for (const [country, amount] of geo.items) {
        const item = node("div");
        item.append(node("dt", country), node("dd", "US$" + numbers.format(amount / 1000) + "B"));
        list.append(item);
      }
      const citation = anchor("SEC exhibit · direct customer headquarters ↗", geo.source);
      citation.target = "_blank";
      citation.rel = "noopener";
      geography.append(list, citation);
      geography.hidden = false;
    });
  }

  function revealSelectedTopic(link) {
    const track = link.closest(".nv-alt-topic-rail");
    const card = link.closest("article");
    const animated = !reduceMotion.matches && track.closest(".nv-stage-enabled");
    track.scrollTo({ left: card.offsetLeft - track.firstElementChild.offsetLeft,
      behavior: animated ? "smooth" : "instant" });
  }

  function findSection(doc, id) {
    const target = doc.getElementById(id);
    return target?.closest("section, figure, article") || target;
  }

  function setMode(full) {
    active.full = full;
    active.doc?.body.classList.toggle("nv-embed-focused", !full && Boolean(active.selected));
    switchView.textContent = full ? "Selected card" : "Full report";
    switchView.setAttribute("aria-pressed", String(full));
    active.resize?.();
  }

  function collectDisclosures(doc) {
    const selectors = ".legal-footer, .disclaimer, .legal-notice, .investment-disclaimer, #disclaimer, [data-legal-footer], #mih-terms-glossary";
    const boilerplate = Array.from(doc.querySelectorAll("p")).filter(p =>
      /^(?:for (?:general )?informational purposes only|(?:this (?:report|research|analysis|material|article|page)|the (?:report|research)) [^.]{0,160}(?:not (?:constitute |provide |intended as )?(?:investment|financial) advice|for informational purposes only))/i.test(p.textContent.trim()));
    const glossaries = Array.from(doc.querySelectorAll("details > summary"))
      .filter(summary => /^(?:plain-english )?glossary$|^terms of use$/i.test(summary.textContent.trim()))
      .map(summary => summary.parentElement);
    const paragraphs = [...new Set([...doc.querySelectorAll(selectors), ...glossaries, ...boilerplate])];
    const text = [];
    for (const statement of paragraphs) {
      if (statement.closest("[data-nv-legal]")) continue;
      const copy = statement.textContent.trim().replace(/\s+/g, " ");
      if (!copy) continue;
      statement.setAttribute("data-nv-legal", "");
      if (!collectedNotes.has(copy)) {
        collectedNotes.add(copy);
        const definitions = [...statement.querySelectorAll("dt")];
        if (definitions.length) {
          text.push(...definitions.map(term => term.textContent.trim() + " · " + (term.nextElementSibling?.textContent.trim() || "")));
        } else text.push(copy);
      }
    }
    if (!text.length) return;
    if (notes.children.length === 1 && notes.firstChild.tagName === "P") notes.replaceChildren();
    const source = node("section");
    const reportLink = anchor(doc.title || active.frame.title, active.source.href);
    reportLink.target = "_blank";
    reportLink.rel = "noopener";
    const title = node("h3");
    title.append(reportLink);
    source.append(title, ...text.map(copy => node("p", copy)));
    notes.append(source);
  }

  function mountFrame() {
    const frame = active.frame;
    const doc = frame.contentDocument;
    if (!doc?.body) {
      status.textContent = "Use Original report to open this source.";
      return;
    }
    active.doc = doc;
    const style = doc.createElement("style");
    const theme = getComputedStyle(scope);
    const code = [
      ":root { color-scheme: light; " + ["--nv-ink", "--nv-white", "--nv-muted", "--nv-paper", "--nv-sans", "--nv-serif"]
        .map(key => key + ":" + theme.getPropertyValue(key)).join(";") + " }",
      "html { scroll-behavior:auto; min-height:0!important; height:auto!important; }",
      "body { margin:0!important; min-height:0!important; height:auto!important; overflow-wrap:break-word; background:var(--nv-white)!important; color:var(--nv-ink); font-family:var(--nv-sans)!important; }",
      "h1,h2,h3,h4 { font-family:var(--nv-serif)!important; }",
      "[data-nv-legal] { display:none!important; }",
      "body.nv-embed-focused .nv-embed-path:not(.nv-embed-selected)>:not(.nv-embed-path) { display:none!important; }",
      "body.nv-embed-focused .nv-embed-path:not(.nv-embed-selected) { width:100%!important; max-width:100%!important; grid-template-columns:minmax(0,1fr)!important; padding-block:0!important; margin-block:0!important; }",
      "body.nv-embed-focused .nv-embed-selected { min-width:0!important; max-width:100%!important; }",
    ];
    style.textContent = code.join("\n");
    const fonts = doc.createElement("link");
    fonts.rel = "stylesheet";
    fonts.href = new URL("nvda-presentation.css?v=3", location.href).href;
    doc.head.append(fonts, style);
    const selected = active.fragment && findSection(doc, active.fragment);
    if (selected) {
      selected.classList.add("nv-embed-selected");
      for (let el = selected; el && el !== doc.documentElement; el = el.parentElement) el.classList.add("nv-embed-path");
    }
    active.selected = selected;
    collectDisclosures(doc);

    let scheduled = false;
    active.resize = () => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        if (active?.frame !== frame) return;
        const rect = doc.body.getBoundingClientRect();
        const height = Math.ceil(Math.max(rect.height, doc.body.offsetHeight)) + 2;
        if (height !== frame.offsetHeight) frame.style.height = Math.max(80, height) + "px";
      });
    };
    observer?.disconnect();
    observer = new ResizeObserver(active.resize);
    observer.observe(doc.body);
    setMode(!selected || active.full);
    switchView.hidden = !selected;
    status.textContent = "";
    body.dispatchEvent(new CustomEvent("nvda-report-ready", {
      bubbles: true,
      detail: { direction: active.direction }
    }));
    doc.addEventListener("click", event => {
      const link = event.target.closest?.("a[href]");
      if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.hasAttribute("download")) return;
      const destination = new URL(link.href);
      if (destination.href.split("#")[0] === active.source.href && destination.hash) {
        const target = doc.getElementById(destination.hash.slice(1));
        if (!target) return;
        event.preventDefault();
        if (target.closest("[data-nv-legal]")) {
          document.getElementById("nv-embedded-notes").open = true;
          reportNotes.click();
          return;
        }
        if (!active.selected?.contains(target)) setMode(true);
        requestAnimationFrame(() => {
          const offset = reader.querySelector(".nv-inline-toolbar").offsetHeight + 80;
          window.scrollBy({ top: frame.getBoundingClientRect().top + target.getBoundingClientRect().top - offset,
            behavior: reduceMotion.matches ? "instant" : "smooth" });
        });
      } else if (destination.protocol === "https:" || destination.protocol === "http:") {
        link.target = "_blank";
        link.rel = "noopener";
      }
    });
  }

  function openFromHash() {
    const match = location.hash.match(/^#peer-article-(\d+)-(\d+)$/);
    if (match) open(Number(match[1]) - 1, Number(match[2]) - 1, false);
  }

  reportGroups.forEach((entry, group) => entry.topics.forEach((link, index) => {
    if (!allowed(new URL(link.href))) return;
    link.addEventListener("click", event => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open(group, index);
    });
  }));
  window.addEventListener("hashchange", openFromHash);
  window.addEventListener("popstate", () => {
    if (!/^#peer-article-/.test(location.hash)) close();
  });
  openFromHash();
  if (active) {
    const initial = active;
    const initialPosition = new MutationObserver(() => {
      initialPosition.disconnect();
      if (active === initial) reader.scrollIntoView({ block: "start", behavior: "instant" });
    });
    initialPosition.observe(document.body, { attributes: true, attributeFilter: ["data-nvda-history"] });
    for (const event of ["wheel", "pointerdown", "keydown"]) {
      window.addEventListener(event, () => initialPosition.disconnect(), { passive: true, once: true });
    }
  }
})();
