(() => {
  const launch = document.getElementById("nv-fin-focus-launch");
  const exit = document.getElementById("nv-fin-focus-exit");
  const summary = document.getElementById("nv-quarter-summary");
  if (!launch || !exit || !summary) return;

  let returnScroll;
  function exitFocus() {
    document.body.classList.remove("nv-fin-focus-active");
    launch.setAttribute("aria-pressed", "false");
    exit.hidden = true;
    launch.focus({ preventScroll: true });
    window.scrollTo({ top: returnScroll, behavior: "instant" });
    returnScroll = undefined;
  }

  launch.addEventListener("click", () => {
    if (returnScroll !== undefined) {
      exitFocus();
      return;
    }
    returnScroll = window.scrollY;
    document.body.classList.add("nv-fin-focus-active");
    launch.setAttribute("aria-pressed", "true");
    exit.hidden = false;
    exit.focus({ preventScroll: true });
    summary.scrollIntoView({ block: "start", behavior: "instant" });
  });
  exit.addEventListener("click", exitFocus);
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.defaultPrevented || returnScroll === undefined ||
        event.target.closest?.("dialog, #nv-presenter")) return;
    event.preventDefault();
    exitFocus();
  });
  launch.hidden = false;
})();
