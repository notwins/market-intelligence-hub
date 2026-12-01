(() => {
  "use strict";

  const scope = document.getElementById("investment-alternatives");
  if (!scope) return;
  const notes = document.getElementById("nv-embedded-disclosures");
  const disclosures = document.getElementById("nv-embedded-notes");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const collectedNotes = new Set();
  const cards = new Map();
  let filingData;

  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  function anchor(text, href) {
    const el = node("a", text);
    el.href = href;
    el.target = "_blank";
    el.rel = "noopener";
    return el;
  }

  function showNvidiaGeography({ card, heading, content, groupIndex }) {
    if (!/country|geograph|where the sales are booked/i.test(heading.textContent)) return;
    filingData ??= fetch(document.querySelector("#nv-peer-pair-comparison a[download]").href)
      .then(response => response.ok ? response.json() : null)
      .catch(() => null);
    filingData.then(data => {
      const geo = data?.nvidiaQuarterGeography;
      if (!geo) return;
      const block = node("div", "", "nv-inline-geo");
      const list = node("dl");
      const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
      for (const [country, amount] of geo.items) {
        const item = node("div");
        item.append(node("dt", country), node("dd", "US$" + numbers.format(amount / 1000) + "B"));
        list.append(item);
      }
      block.append(node("h6", "NVIDIA country revenue · quarter ended 25 Oct 2026"), list);
      window.NvidiaPeerEvidence?.cite(groupIndex, geo.source, "NVIDIA SEC exhibit · quarterly country revenue");
      card.insertBefore(block, content);
    });
  }

  function collectDisclosures(doc, { frame, source }) {
    for (const footer of doc.querySelectorAll(".mih-legal-footer")) footer.setAttribute("data-nv-legal", "");
    const selectors = ".legal-footer, .disclaimer, .legal-notice, .investment-disclaimer, #disclaimer, [data-legal-footer], #mih-terms-glossary";
    const boilerplate = Array.from(doc.querySelectorAll("p")).filter(p =>
      /^(?:for (?:general )?informational purposes only|(?:this (?:report|research|analysis|material|article|page)|the (?:report|research)) [^.]{0,160}(?:not (?:constitute |provide |intended as )?(?:investment|financial) advice|for informational purposes only))/i.test(p.textContent.trim()));
    const glossaries = Array.from(doc.querySelectorAll("details > summary"))
      .filter(summary => /^(?:plain-english )?glossary$|^terms of use$/i.test(summary.textContent.trim()))
      .map(summary => summary.parentElement);
    const statements = new Set([...doc.querySelectorAll(selectors), ...glossaries, ...boilerplate]);
    const text = [];
    function add(value) {
      const copy = value.trim().replace(/\s+/g, " ");
      const key = copy.toLocaleLowerCase("en-US");
      if (!copy || collectedNotes.has(key)) return;
      collectedNotes.add(key);
      text.push(copy);
    }
    for (const statement of statements) {
      if (statement.closest("[data-nv-legal], [data-nv-peer-evidence]")) continue;
      statement.setAttribute("data-nv-legal", "");
      const definitions = [...statement.querySelectorAll("dt")];
      const paragraphs = [...statement.querySelectorAll("p, li")].filter(item => !item.closest("dd"));
      for (const term of definitions) {
        add(term.textContent.trim() + " · " + (term.nextElementSibling?.textContent.trim() || ""));
      }
      for (const paragraph of paragraphs) add(paragraph.textContent);
      if (!definitions.length && !paragraphs.length) add(statement.textContent);
    }
    if (!text.length) return;
    if (notes.children.length === 1 && notes.firstChild.tagName === "P") notes.replaceChildren();
    const note = node("section");
    const reportLink = anchor(doc.title || frame.title, source.href);
    const title = node("h3");
    title.append(reportLink);
    note.append(title, ...text.map(copy => node("p", copy)));
    notes.append(note);
  }

  function keepNavigationInContext(doc, frame, source, selected, groupIndex) {
    doc.addEventListener("click", event => {
      const link = event.target.closest?.("a[href]");
      if (!link || event.defaultPrevented || link.hasAttribute("download")) return;
      const destination = new URL(link.href);
      if (!["https:", "http:"].includes(destination.protocol)) return;
      link.target = "_blank";
      link.rel = "noopener";
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
          destination.href.split("#")[0] !== source.href || !destination.hash) return;

      const target = doc.getElementById(destination.hash.slice(1));
      if (target?.closest("[data-nv-peer-evidence]")) {
        event.preventDefault();
        window.NvidiaPeerEvidence?.open(groupIndex);
      } else if (target?.closest("[data-nv-legal]")) {
        event.preventDefault();
        disclosures.open = true;
        disclosures.scrollIntoView({ block: "start" });
      } else if (selected.contains(target)) {
        event.preventDefault();
        const controls = frame.closest(".nv-alt-rail-frame").previousElementSibling;
        window.scrollBy({
          top: frame.getBoundingClientRect().top + target.getBoundingClientRect().top -
            parseFloat(getComputedStyle(controls).top) - controls.offsetHeight - 12,
          behavior: reduceMotion.matches ? "instant" : "smooth"
        });
      }
    });
  }

  function forwardHorizontalGestures(doc, track) {
    function hasOwnPan(target) {
      for (let el = target; el && el !== doc.body; el = el.parentElement) {
        if (el.matches("input, select, textarea, button, [contenteditable]")) return true;
        if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(doc.defaultView.getComputedStyle(el).overflowX)) return true;
      }
      return false;
    }

    let start;
    doc.addEventListener("touchstart", event => {
      start = event.touches.length === 1 && !hasOwnPan(event.target) ? event.touches[0] : null;
    }, { passive: true });
    doc.addEventListener("touchend", event => {
      if (!start) return;
      const end = event.changedTouches[0];
      const dx = end.clientX - start.clientX;
      const dy = end.clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (event.cancelable) event.preventDefault();
        track.dispatchEvent(new CustomEvent("nvda-context-step", { detail: -Math.sign(dx) }));
      }
    }, { passive: false });
    doc.addEventListener("touchcancel", () => { start = null; }, { passive: true });
    doc.addEventListener("wheel", event => {
      if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY) || hasOwnPan(event.target)) return;
      if (event.cancelable) event.preventDefault();
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? track.clientWidth : 1;
      track.dispatchEvent(new CustomEvent("nvda-context-pan", { detail: event.deltaX * scale }));
    }, { passive: false });
  }

  function mountFrame(state) {
    const { frame, source, fragment, heading, summary, content, status, track } = state;
    const doc = frame.contentDocument;
    const target = fragment && doc?.getElementById(fragment);
    const selected = fragment ? target?.closest("section, figure, article") || target : doc?.querySelector("main");
    if (!selected) {
      frame.remove();
      status.textContent = "The card could not load. Use the original report link above.";
      const retry = node("button", "Retry");
      retry.type = "button";
      retry.addEventListener("click", () => {
        retry.remove();
        loadCard(state);
      });
      content.append(retry);
      return;
    }

    const theme = getComputedStyle(scope);
    const style = node("style");
    style.textContent = [
      ":root { color-scheme: light; " + ["--nv-ink", "--nv-white", "--nv-sans", "--nv-serif"]
        .map(key => key + ":" + theme.getPropertyValue(key)).join(";") + " }",
      "html { scroll-behavior:auto!important; min-height:0!important; height:auto!important; }",
      "body { display:flow-root!important; margin:0!important; min-height:0!important; height:auto!important; overflow-wrap:break-word; background:var(--nv-white)!important; color:var(--nv-ink); font-family:var(--nv-sans)!important; touch-action:pan-y pinch-zoom; }",
      "h1,h2,h3,h4 { font-family:var(--nv-serif)!important; }",
      "[data-nv-legal], .nv-embed-duplicate-title, .nv-embed-path:not(.nv-embed-selected)>:not(.nv-embed-path) { display:none!important; }",
      ".nv-embed-path:not(.nv-embed-selected) { width:100%!important; max-width:100%!important; grid-template-columns:minmax(0,1fr)!important; padding-block:0!important; margin-block:0!important; }",
      ".nv-embed-selected { box-sizing:border-box!important; min-width:0!important; max-width:100%!important; margin-block:0!important; }",
      ".nv-embed-selected :is(.table-scroll,.table-wrap) { max-width:100%; overflow-x:auto; }"
    ].join("\n");
    for (const file of ["nvda-presentation.css?v=4", "nvda-peer-evidence.css?v=1"]) {
      const sheet = doc.createElement("link");
      sheet.rel = "stylesheet";
      sheet.href = new URL(file, location.href).href;
      doc.head.append(sheet);
    }
    selected.classList.add("nv-embed-selected");
    const normalizeTitle = title => title.trim().replace(/\s+/g, " ").replace(/[.!?]+$/, "").toLocaleLowerCase("en-US");
    const reportTitle = selected.querySelector("h1, h2, h3, h4, h5");
    if (reportTitle && normalizeTitle(reportTitle.textContent) === normalizeTitle(heading.textContent)) {
      reportTitle.classList.add("nv-embed-duplicate-title");
    }
    if (summary) summary.hidden = true;
    for (let el = selected; el && el !== doc.documentElement; el = el.parentElement) el.classList.add("nv-embed-path");
    window.NvidiaPeerEvidence?.decorate(doc, selected, state);
    collectDisclosures(doc, state);
    doc.head.append(style);

    // Keep the interactive report at its natural height so reading uses the page scroll.
    const resize = () => {
      const height = Math.ceil(Math.max(doc.body.getBoundingClientRect().height, doc.body.offsetHeight)) + 2;
      if (height !== frame.offsetHeight) frame.style.height = Math.max(48, height) + "px";
    };
    const observer = new ResizeObserver(resize);
    observer.observe(doc.body);
    resize();
    status.textContent = "";
    keepNavigationInContext(doc, frame, source, selected, state.groupIndex);
    forwardHorizontalGestures(doc, track);
  }

  function loadCard(state) {
    const { heading, source, status, content } = state;
    const frame = node("iframe", "", "nv-inline-frame");
    state.frame = frame;
    frame.title = heading.textContent.trim();
    status.textContent = "Loading research…";
    frame.addEventListener("load", () => mountFrame(state), { once: true });
    frame.src = source.href;
    content.append(frame);
  }

  const nearViewport = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      nearViewport.unobserve(target);
      const state = cards.get(target.id);
      if (state.frame || !target.classList.contains("is-current")) continue;
      loadCard(state);
      showNvidiaGeography(state);
    }
  }, { rootMargin: "240px 0px" });

  for (const [groupIndex, track] of [...scope.querySelectorAll(".nv-alt-topic-rail")].entries()) {
    for (const [index, link] of [...track.querySelectorAll("article h5 a")].entries()) {
      const source = new URL(link.href);
      if (source.origin !== location.origin ||
          !(source.pathname.startsWith("/market-intelligence-content/research/") ||
            source.pathname.endsWith("/nvda-peer-group-04-hbm.html"))) continue;
      const fragment = source.hash.slice(1);
      source.hash = "";
      const card = link.closest("article");
      card.id = "peer-article-" + (groupIndex + 1) + "-" + (index + 1);
      card.dir = "ltr";
      const heading = link.closest("h5");
      heading.replaceChildren(...link.childNodes);
      const tools = node("div", "", "nv-context-links");
      tools.append(anchor("Original report ↗", link.href));
      if (navigator.clipboard) {
        const share = node("button", "Copy card link");
        share.type = "button";
        share.addEventListener("click", async () => {
          const url = new URL(location.href);
          url.hash = card.id;
          try {
            await navigator.clipboard.writeText(url.href);
            share.textContent = "Card link copied";
          } catch {
            history.replaceState(history.state, "", url.hash);
            share.textContent = "Card link in address bar";
          }
          setTimeout(() => { share.textContent = "Copy card link"; }, 2500);
        });
        tools.append(share);
      }
      const status = node("p", "", "nv-inline-status");
      status.setAttribute("role", "status");
      const content = node("div", "", "nv-inline-body");
      content.append(status);
      card.append(tools, content);
      const summary = card.querySelector(":scope > p");
      cards.set(card.id, { card, track, heading, summary, source, fragment, status, content, groupIndex });
    }
  }

  scope.addEventListener("nvda-context-card", event => {
    const state = cards.get(event.detail.id);
    if (state && !state.frame) nearViewport.observe(state.card);
  });
  for (const state of cards.values()) {
    if (state.card.classList.contains("is-current")) nearViewport.observe(state.card);
  }

  function revealHash() {
    const state = cards.get(location.hash.slice(1));
    if (!state) return;
    state.track.dispatchEvent(new CustomEvent("nvda-context-select", { detail: state.card }));
    state.card.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
  }

  window.addEventListener("hashchange", revealHash);
  if (cards.has(location.hash.slice(1))) {
    const initialHash = location.hash;
    const historyReady = new MutationObserver(() => {
      historyReady.disconnect();
      if (location.hash === initialHash) requestAnimationFrame(revealHash);
    });
    historyReady.observe(document.body, { attributes: true, attributeFilter: ["data-nvda-history"] });
    for (const event of ["wheel", "pointerdown", "keydown"]) {
      window.addEventListener(event, () => historyReady.disconnect(), { passive: true, once: true });
    }
    requestAnimationFrame(revealHash);
  }
})();
