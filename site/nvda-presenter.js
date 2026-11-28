/* The narration and action cues live in the collapsed script in nvda-history.html. */
(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const main = byId("main");
  const launch = byId("nv-presenter-open");
  const panel = byId("nv-presenter");
  const heading = byId("nv-presenter-label");
  const confirmation = byId("nv-presenter-confirm");
  const start = byId("nv-presenter-start");
  const deck = byId("nv-presenter-deck");
  const speed = byId("nv-presenter-speed");
  const replay = byId("nv-presenter-replay");
  const picker = byId("nv-presenter-chapter");
  const caption = byId("nv-presenter-caption");
  const status = byId("nv-presenter-status");
  const progress = byId("nv-presenter-progress");
  const scrub = byId("nv-presenter-scrub");
  const seekPreview = byId("nv-presenter-seek-preview");
  const seekNumber = byId("nv-presenter-seek-number");
  const seekTitle = byId("nv-presenter-seek-title");
  const play = byId("nv-presenter-toggle");
  const prev = byId("nv-presenter-prev");
  const next = byId("nv-presenter-next");
  const voice = byId("nv-presenter-voice");
  const close = byId("nv-presenter-close");
  const synth = window.SpeechSynthesisUtterance && window.speechSynthesis;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const desktop = matchMedia("(min-width: 761px)");
  const firstStops = new Map();
  const stopNodes = byId("nv-presenter-script").querySelectorAll("li[data-chapter]");
  const stops = Array.from(stopNodes, (item, index) => {
    const chapter = item.dataset.chapter;
    if (!firstStops.has(chapter)) firstStops.set(chapter, index);
    return {
      chapter,
      title: item.querySelector("h3").textContent.trim(),
      target: item.dataset.target,
      actions: JSON.parse(item.dataset.actions || "[]"),
      cues: Array.from(item.querySelectorAll("p"), paragraph => ({
        words: paragraph.textContent.trim(),
        target: paragraph.dataset.target,
        actions: JSON.parse(paragraph.dataset.actions || "[]"),
      })),
    };
  });
  if (!stops.length) return;

  for (const [chapter, index] of firstStops) picker.add(new Option(chapter, index));
  scrub.max = String(stops.length);
  let index = 0;
  let previewStop = null;
  let cueIndex = 0;
  let pageIndex = 0;
  let started = false;
  let playing = false;
  let complete = false;
  let highlighted;
  let utterance;
  let generation = 0;
  const timers = new Set();
  voice.disabled = !synth;
  voice.checked = Boolean(synth);
  launch.disabled = false;
  const playbackRate = () => Number(speed.value);

  function later(delay, callback) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      callback();
    }, delay);
    timers.add(timer);
    return timer;
  }

  function stopSpeech() {
    if (!utterance) return;
    utterance.onstart = utterance.onend = utterance.onerror = null;
    utterance = null;
    synth.cancel();
  }

  function stopDelivery() {
    generation++;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    stopSpeech();
  }

  function updateProgress() {
    const position = previewStop ?? index;
    const number = position + 1;
    const label = number + " of " + stops.length;
    const stop = stops[position];
    if (scrub.valueAsNumber !== number) scrub.value = String(number);
    progress.textContent = label;
    seekPreview.hidden = previewStop === null;
    if (!seekPreview.hidden) {
      seekNumber.textContent = "Stop " + number;
      seekTitle.textContent = stop.title;
    }
    scrub.setAttribute("aria-valuetext", "Stop " + label + ", " + stop.title);
    scrub.style.setProperty("--stop-progress", (100 * position / Math.max(1, stops.length - 1)) + "%");
  }

  function previewSliderStop() {
    if (!started) return;
    previewStop = scrub.valueAsNumber - 1;
    updateProgress();
  }

  function clearPreview() {
    if (previewStop === null) return;
    previewStop = null;
    updateProgress();
  }

  function refresh() {
    panel.dataset.playing = String(playing);
    confirmation.hidden = started;
    deck.hidden = !started;
    start.textContent = voice.checked ? "Start with voice" : "Start with captions";
    play.textContent = playing ? "Pause" : complete ? "Restart" : "Play";
    play.setAttribute("aria-label", complete ? "Restart tour" : play.textContent);
    prev.disabled = index === 0;
    next.disabled = index === stops.length - 1;
    panel.dataset.cue = String(cueIndex);
    picker.value = firstStops.get(stops[index].chapter);
    updateProgress();
    caption.setAttribute("aria-live", playing && voice.checked ? "off" : "polite");
  }

  function revealRow(node) {
    if (!node.matches("tr")) return;
    const scroller = node.closest(".nv-table-scroll");
    if (!scroller || scroller.scrollHeight <= scroller.clientHeight) return;
    const row = node.getBoundingClientRect();
    const frame = scroller.getBoundingClientRect();
    const header = node.closest("table").tHead;
    const top = frame.top + (header?.offsetHeight || 0) + 8;
    if (row.top < top || row.bottom > frame.bottom - 8) scroller.scrollTop += row.top - top;
  }

  function revealTableCell(node) {
    const cell = node.closest("th, td");
    const scroller = cell?.closest(".nv-table-scroll");
    if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    const item = cell.getBoundingClientRect();
    const frame = scroller.getBoundingClientRect();
    if (item.left < frame.left + 12 || item.right > frame.right - 12) {
      scroller.scrollLeft += (item.left + item.right - frame.left - frame.right) / 2;
    }
  }

  function revealRankingBar(node) {
    const scroller = node.closest(".lab-rank-window");
    if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    const bar = node.getBoundingClientRect();
    const frame = scroller.getBoundingClientRect();
    if (bar.left < frame.left || bar.right > frame.right) {
      scroller.scrollLeft += (bar.left + bar.right - frame.left - frame.right) / 2;
    }
  }

  function spotlight(node) {
    highlighted?.classList.remove("nv-presenter-highlight");
    highlighted = node;
    if (!node) return;
    node.classList.add("nv-presenter-highlight");
    revealRow(node);
    revealTableCell(node);
    // Leave room for the sticky navigation and the dock on a phone.
    const nav = document.querySelector(".nv-jump");
    const navStyle = nav && getComputedStyle(nav);
    let top = (nav ? nav.offsetHeight + Math.max(0, parseFloat(navStyle.top) || 0) : 0) + 24;
    const rect = node.getBoundingClientRect();
    const rightSide = rect.left >= innerWidth * .53 && rect.width <= innerWidth * .45;
    panel.toggleAttribute("data-dock-left", desktop.matches && rightSide);
    const dock = panel.getBoundingClientRect();
    const overlapsDock = rect.right > dock.left && rect.left < dock.right;
    let bottom = innerHeight;
    if (overlapsDock) {
      if (dock.top - top >= 100) bottom = dock.top;
      else if (innerHeight - dock.bottom >= 100) top = dock.bottom + 12;
    }
    const room = Math.max(0, bottom - top - 16);
    const spare = Math.max(0, room - rect.height);
    // Keep the plot above its readout whenever the readout is the focus.
    const inset = node.matches(".nv-chart-values") ? spare : Math.min(32, spare / 2);
    const max = document.documentElement.scrollHeight - innerHeight;
    const y = Math.max(0, Math.min(max, scrollY + rect.top - top - inset));
    const smooth = playing && !reduced.matches && Math.abs(scrollY - y) > 6;
    window.scrollTo({ top: y, behavior: smooth ? "smooth" : "instant" });
    return smooth ? y : null;
  }

  function pointTo(selector) {
    const node = selector && main.querySelector(selector);
    return node?.getClientRects().length ? spotlight(node) : null;
  }

  function afterSpotlight(target, delivery, ready) {
    const timeout = performance.now() + 1050;

    function frame() {
      if (delivery !== generation) return;
      const anchor = highlighted?.getBoundingClientRect();
      const rail = document.querySelector(".nv-jump")?.getBoundingClientRect();
      if (anchor) {
        // The shared header and mobile dock can move as the scroll direction changes.
        const top = rail && rail.top < 150 ? rail.bottom + 12 : 12;
        const dock = panel.getBoundingClientRect();
        const aboveDock = dock.top - top > 90 && anchor.right > dock.left && anchor.left < dock.right;
        const bottom = (aboveDock ? dock.top : innerHeight) - 12;
        const visibleHeight = Math.min(anchor.height, Math.max(0, bottom - top));
        const shift = anchor.top < top ? anchor.top - top : Math.max(0, anchor.top + visibleHeight - bottom);
        if (Math.abs(shift) > 2 && (target !== null || rail?.top < 150)) {
          window.scrollTo({ top: Math.max(0, scrollY + shift), behavior: "instant" });
          requestAnimationFrame(() => { if (delivery === generation) ready(); });
          return;
        }
      }
      ready();
    }

    function check(now) {
      if (delivery !== generation) return;
      if (target !== null && Math.abs(scrollY - target) > 5) {
        if (now < timeout) requestAnimationFrame(check);
        else {
          window.scrollTo({ top: target, behavior: "instant" });
          requestAnimationFrame(frame);
        }
        return;
      }
      frame();
    }
    requestAnimationFrame(check);
  }

  function interact(action) {
    const [kind, selector, value] = action;
    const node = main.querySelector(selector);
    if (!node || node.disabled || node.closest("[hidden]")) return;
    switch (kind) {
      case "click": {
        const focused = panel.contains(document.activeElement) && document.activeElement;
        node.click();
        if (node.matches(".lab-rank-company")) revealRankingBar(node);
        if (focused && document.activeElement !== focused) focused.focus({ preventScroll: true });
        break;
      }
      case "check":
        if (node.checked !== value) node.click();
        break;
      case "choose": {
        const option = Array.from(node.options).find(item => !item.disabled && (item.value === value || item.label === value));
        if (option && node.value !== option.value) {
          node.value = option.value;
          node.dispatchEvent(new Event("change", { bubbles: true }));
        }
        break;
      }
      case "input":
        node.value = value;
        node.dispatchEvent(new Event("input", { bubbles: true }));
        break;
      case "sort": {
        const header = node.closest("th");
        if (header.getAttribute("aria-sort") !== value) node.click();
        if (header.getAttribute("aria-sort") !== value) node.click();
        break;
      }
      case "seek":
        window.NvidiaCharts?.seek(node, value);
        break;
    }
  }

  function scanChart([, selector, values]) {
    const node = main.querySelector(selector);
    if (!node?.getClientRects().length) return 0;
    const fractions = values || [0, .24, .48, .72, 1];
    const seek = fraction => window.NvidiaCharts?.seek(node, fraction);
    if (reduced.matches || !playing) {
      seek(fractions.at(-1));
      return 0;
    }
    seek(fractions[0]);
    const stepTime = 520 / playbackRate();
    fractions.slice(1).forEach((fraction, index) => later((index + 1) * stepTime, () => seek(fraction)));
    return (fractions.length - 1) * stepTime;
  }

  function finishCue() {
    pageIndex = 0;
    if (cueIndex + 1 < stops[index].cues.length) {
      cueIndex++;
      deliverCue();
      return;
    }
    if (index + 1 < stops.length) {
      show(index + 1, true);
      return;
    }
    stopDelivery();
    playing = false;
    complete = true;
    status.textContent = "Tour complete.";
    refresh();
  }

  function narrationText(words) {
    return words
      .replace(/\bNVIDIA\b/g, "Nvidia")
      .replace(/\bAMD\b/g, "A M D")
      .replace(/\b(\d+\.\d*?[1-9])0+(?= percent\b)/g, "$1")
      .replace(/\$(\d+(?:,\d{3})*)(?:\.(\d+))?(?: (billion|million|trillion))?/g, (_, whole, fraction, scale) => {
        const decimal = fraction ? whole + "." + fraction : whole;
        if (scale) return decimal + " " + scale + " dollars";
        if (fraction?.length > 2) return decimal + " dollars";
        const cents = Number(fraction?.padEnd(2, "0")) || 0;
        const amount = whole + (whole === "1" ? " dollar" : " dollars");
        return cents ? amount + " and " + cents + (cents === 1 ? " cent" : " cents") : amount;
      });
  }

  function speak(words, scans, onComplete) {
    if (!started || !playing || panel.hidden) return;
    const rate = playbackRate();
    const spoken = narrationText(words);
    const readingTime = Math.max(2800, 700 + spoken.split(/\s+/).length * 390) / rate;
    let visibleUntil;
    // Keep this caption on screen until its speech and chart sweep finish.
    function startVisuals() {
      if (visibleUntil === undefined) visibleUntil = performance.now() + Math.max(0, ...scans.map(scanChart));
    }
    function captionsOnly(message) {
      status.textContent = message;
      startVisuals();
      later(Math.max(readingTime, visibleUntil - performance.now()), onComplete);
    }
    if (!synth || !voice.checked) {
      captionsOnly("Playing with captions.");
      return;
    }
    status.textContent = "";
    const fallback = () => {
      clearTimeout(startWatch);
      clearTimeout(endWatch);
      stopSpeech();
      voice.checked = false;
      refresh();
      captionsOnly("Voice unavailable. The tour will continue with captions.");
    };
    const startWatch = later(4000, fallback);
    const endWatch = later(readingTime * 2 + 7000, fallback);
    try {
      utterance = new SpeechSynthesisUtterance(spoken);
      utterance.lang = "en-US";
      const localVoices = synth.getVoices().filter(item => item.localService && /^en(?:-|$)/i.test(item.lang));
      const local = localVoices.find(item => /\b(natural|enhanced|premium)\b/i.test(item.name))
        || localVoices.find(item => item.default) || localVoices[0];
      if (local) {
        utterance.voice = local;
        utterance.lang = local.lang;
      }
      utterance.rate = rate;
      utterance.onstart = () => {
        clearTimeout(startWatch);
        startVisuals();
      };
      utterance.onend = () => {
        utterance = null;
        clearTimeout(startWatch);
        clearTimeout(endWatch);
        startVisuals();
        later(Math.max(230 / rate, visibleUntil - performance.now() + 200 / rate), onComplete);
      };
      utterance.onerror = fallback;
      synth.speak(utterance);
    } catch {
      fallback();
    }
  }

  function captionPages(text, paragraph) {
    const lines = Number(getComputedStyle(caption).getPropertyValue("--nv-caption-lines"));
    if (!lines) return [text];
    const limit = lines * parseFloat(getComputedStyle(paragraph).lineHeight) + 1;
    const words = text.split(/\s+/);
    const pages = [];
    let start = 0;
    while (start < words.length) {
      let end = start + 1;
      while (end < words.length) {
        paragraph.textContent = words.slice(start, end + 1).join(" ");
        if (paragraph.getBoundingClientRect().height > limit) break;
        end++;
      }
      if (end < words.length) {
        const segment = words.slice(start, end);
        const sentence = segment.findLastIndex(word => /[.!?…][”’)]?$/.test(word));
        const clause = segment.findLastIndex(word => /[;,][”’)]?$/.test(word));
        const preferred = sentence + 1 >= segment.length * .65 ? sentence
          : clause + 1 >= segment.length * .8 ? clause : -1;
        if (preferred >= 0 && words.length - start - preferred > 2) end = start + preferred + 1;
        else if (words.length - end < 3 && end - start > 6) end -= 3 - (words.length - end);
        // Keep a value and its unit together so a split cannot change how it is spoken.
        const unit = words[end];
        const value = words[end - 1];
        if (end - start > 1 && (
          (/^(?:million|billion|trillion)\b/i.test(unit) && /^\$\d[\d.,]*$/.test(value))
          || (/^percent\b/i.test(unit) && /^\d[\d.,]*$/.test(value))
        )) end--;
      }
      pages.push(words.slice(start, end).join(" "));
      start = end;
    }
    return pages;
  }

  function deliverCue() {
    if (!started) return;
    stopDelivery();
    const stop = stops[index];
    const cue = stop.cues[cueIndex];
    const delivery = generation;
    refresh();
    const title = document.createElement("h3");
    title.textContent = stop.title;
    const words = document.createElement("p");
    const speaking = playing && voice.checked;
    // Keep the intermediate text measurements out of the live region.
    caption.setAttribute("aria-live", "off");
    caption.replaceChildren(title, words);
    const pages = captionPages(cue.words, words);
    pageIndex = Math.min(pageIndex, pages.length - 1);

    function showPage() {
      panel.dataset.captionPart = String(pageIndex);
      panel.dataset.captionParts = String(pages.length);
      words.textContent = pages[pageIndex];
    }

    function playPage() {
      speak(pages[pageIndex], pageIndex === 0 ? scans : [], () => {
        if (pageIndex + 1 === pages.length) finishCue();
        else {
          pageIndex++;
          showPage();
          playPage();
        }
      });
    }

    showPage();
    caption.setAttribute("aria-live", speaking ? "off" : "polite");
    status.textContent = playing ? "" : "Paused.";
    const begin = performance.now();
    const visualActions = [...(cueIndex === 0 ? stop.actions : []), ...cue.actions];
    const scans = visualActions.filter(action => action[0] === "scan");

    function apply() {
      if (delivery !== generation) return;
      // Interactive views share the same snapshots as the rest of the page.
      if (visualActions.length && document.body.dataset.nvdaHistory !== "ready"
        && byId("nv-retry").hidden && performance.now() - begin < 7000) {
        status.textContent = "Waiting for dashboard data…";
        later(180, apply);
        return;
      }
      if (visualActions.length && document.body.dataset.nvdaHistory !== "ready") {
        pause();
        status.textContent = "Dashboard data unavailable. Load the charts before continuing.";
        return;
      }
      visualActions.filter(action => action[0] !== "scan").forEach(interact);
      requestAnimationFrame(() => {
        if (delivery !== generation) return;
        const target = cue.target || (cueIndex === 0 ? stop.target : null);
        const landing = target ? pointTo(target) : null;
        if (!playing) {
          scans.forEach(scanChart);
          status.textContent = "Paused.";
          return;
        }
        afterSpotlight(landing, delivery, playPage);
      });
    }
    apply();
  }

  function show(position, preservePreview = false) {
    if (!started || !stops[position]) return;
    if (!preservePreview) previewStop = null;
    index = position;
    cueIndex = 0;
    pageIndex = 0;
    complete = false;
    deliverCue();
  }

  function pause() {
    stopDelivery();
    window.scrollTo({ top: window.scrollY, behavior: "instant" });
    playing = false;
    refresh();
    status.textContent = "Paused. Play resumes here.";
  }

  function closePlayer() {
    stopDelivery();
    started = false;
    playing = false;
    previewStop = null;
    spotlight(null);
    panel.hidden = true;
    launch.setAttribute("aria-expanded", "false");
    launch.focus({ preventScroll: true });
  }

  launch.addEventListener("click", () => {
    if (panel.hidden) {
      panel.hidden = false;
      complete = false;
      status.textContent = "";
      launch.setAttribute("aria-expanded", "true");
      refresh();
    }
    heading.focus({ preventScroll: true });
  });
  start.addEventListener("click", () => {
    if (panel.hidden || started) return;
    started = true;
    playing = true;
    show(0);
    play.focus({ preventScroll: true });
  });
  close.addEventListener("click", closePlayer);
  play.addEventListener("click", () => {
    if (!started) return;
    if (playing) pause();
    else {
      playing = true;
      if (complete) show(0);
      else deliverCue();
    }
  });
  prev.addEventListener("click", () => show(index - 1));
  next.addEventListener("click", () => show(index + 1));
  picker.addEventListener("change", () => show(Number(picker.value)));
  scrub.addEventListener("pointerdown", event => {
    if (event.isPrimary && event.button === 0) previewSliderStop();
  });
  scrub.addEventListener("input", previewSliderStop);
  scrub.addEventListener("change", () => {
    if (!started) return;
    const position = scrub.valueAsNumber - 1;
    if (position === index) clearPreview();
    else show(position);
  });
  scrub.addEventListener("pointerup", () => requestAnimationFrame(clearPreview));
  scrub.addEventListener("pointercancel", clearPreview);
  replay.addEventListener("click", () => show(index));
  speed.addEventListener("change", () => {
    if (started && playing) deliverCue();
  });
  voice.addEventListener("change", () => {
    refresh();
    if (playing) deliverCue();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !event.defaultPrevented && !panel.hidden && panel.contains(document.activeElement)) closePlayer();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && playing) pause();
  });

  const handle = panel.querySelector(".nv-presenter-header");
  let drag;
  handle.addEventListener("pointerdown", event => {
    if (!desktop.matches || event.button !== 0 || event.target.closest("button, label")) return;
    const { left, top } = panel.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX - left, y: event.clientY - top };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    const clamp = (value, max) => Math.max(8, Math.min(max - 8, value));
    panel.style.setProperty("--nv-presenter-left", clamp(event.clientX - drag.x, innerWidth - panel.offsetWidth) + "px");
    panel.style.setProperty("--nv-presenter-top", clamp(event.clientY - drag.y, innerHeight - panel.offsetHeight) + "px");
    panel.style.setProperty("--nv-presenter-right", "auto");
    panel.style.setProperty("--nv-presenter-bottom", "auto");
  });
  handle.addEventListener("lostpointercapture", () => { drag = null; });
  let layoutWidth = innerWidth;
  window.addEventListener("resize", () => {
    if (layoutWidth === innerWidth) return;
    layoutWidth = innerWidth;
    panel.removeAttribute("style");
    if (started && !complete) {
      pageIndex = 0;
      deliverCue();
    }
  });
})();
