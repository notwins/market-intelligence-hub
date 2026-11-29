(() => {
  const launch = document.getElementById("nv-fin-focus-launch");
  const dialog = document.getElementById("nv-fin-focus");
  if (!launch || typeof dialog?.showModal !== "function") return;

  launch.addEventListener("click", () => dialog.showModal());
  launch.hidden = false;
})();
