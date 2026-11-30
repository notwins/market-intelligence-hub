(() => {
  const launch = document.getElementById("nv-fin-focus-launch");
  const summary = document.getElementById("nv-quarter-summary");
  const controls = document.getElementById("nv-fin-focus-controls");
  const next = document.getElementById("nv-fin-focus-next");
  const exit = document.getElementById("nv-fin-focus-exit");
  const progress = document.getElementById("nv-fin-focus-progress");
  const announcement = document.getElementById("nv-fin-focus-announcement");
  const writeup = document.getElementById("nv-fin-focus-writeup");
  if (!launch || !summary || !controls || !next || !exit || !progress || !announcement || !writeup) return;

  const cards = [...summary.querySelectorAll("[data-fin-focus-card]")];
  if (cards.length === 0) return;

  let returnOffset;
  let current = 0;

  function showPoint(index, block = "nearest") {
    cards[current].removeAttribute("aria-current");
    current = index;
    const card = cards[current];
    const value = card.querySelector("[data-fin-focus-value]");
    card.setAttribute("aria-current", "step");
    progress.textContent = `${current + 1} of ${cards.length} · ${card.querySelector("dt").textContent}`;
    writeup.textContent = card.dataset.finFocusWriteup;
    announcement.textContent = `, ${value.textContent}. ${writeup.textContent}`;
    next.textContent = current === cards.length - 1 ? "Restart" : "Next";
    summary.style.setProperty("--nv-fin-focus-controls-height", controls.offsetHeight + "px");
    card.scrollIntoView({ block, inline: "nearest", behavior: "instant" });
  }

  function exitFocus() {
    cards[current].removeAttribute("aria-current");
    document.body.classList.remove("nv-fin-focus-active");
    launch.setAttribute("aria-pressed", "false");
    controls.hidden = true;
    launch.focus({ preventScroll: true });
    window.scrollBy({ top: launch.getBoundingClientRect().top - returnOffset, behavior: "instant" });
    returnOffset = undefined;
  }

  launch.addEventListener("click", () => {
    if (returnOffset !== undefined) {
      exitFocus();
      return;
    }
    returnOffset = launch.getBoundingClientRect().top;
    document.body.classList.add("nv-fin-focus-active");
    launch.setAttribute("aria-pressed", "true");
    controls.hidden = false;
    showPoint(0, "start");
    next.focus({ preventScroll: true });
  });
  next.addEventListener("click", () => showPoint((current + 1) % cards.length));
  exit.addEventListener("click", exitFocus);
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.defaultPrevented || returnOffset === undefined ||
        event.target.closest?.("dialog, #nv-presenter")) return;
    event.preventDefault();
    exitFocus();
  });
  launch.hidden = false;
})();
