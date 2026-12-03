const $ = (id) => document.getElementById(id);
const list = $("order-list");
const zone = $("dropzone");
const input = $("input");
const mergeButton = $("merge");
const sources = new Map();
let order = [];
let nextSource = 1;
let view = "pages";
const zoomSteps = [65, 80, 100, 125, 150, 200, 250];
const initialZoom = zoomSteps.indexOf(100);
let gridZoom = initialZoom;
let previewZoom = initialZoom;
const dialog = $("preview-dialog");
const previewBody = $("preview-body");
let inspectedPage;
let previewRequest = 0;
let previewRender;
let suppressPreviewClick = false;
let importing = false;
let merging = false;
let result = null;
let pdfjs;
let gesture;
let queuedThumbnails = [];
let activeThumbnails = 0;
const visibleThumbnails = new Map();
const thumbnailObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    thumbnailObserver.unobserve(entry.target);
    const page = visibleThumbnails.get(entry.target.dataset.page);
    if (page && !page.preview) {
      page.preview = "queued";
      queuedThumbnails.push(page);
    }
  }
  fillThumbnailSlots();
}, {rootMargin: "170px"});

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(svg.namespaceURI, "use");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}

function element(tag, className, label) {
  const node = document.createElement(tag);
  node.className = className;
  if (label !== undefined) node.textContent = label;
  return node;
}

function iconButton(symbol, label, action, disabled = false) {
  const button = element("button", "icon-button");
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.dataset.action = action;
  button.disabled = disabled;
  button.append(icon(symbol));
  return button;
}

function announce(message) {
  $("live").textContent = message;
}

function plural(count, noun) {
  return count + " " + noun + (count === 1 ? "" : "s");
}

function fileOrder() {
  return [...new Set(order.map((page) => page.source))];
}

function addItemInfo(container, title, subtitle) {
  const info = element("div", "item-info");
  const heading = element("span", "item-title", title);
  heading.title = title;
  const detail = element("span", "item-source", subtitle);
  detail.title = subtitle;
  info.append(heading, detail);
  container.append(info);
}

function itemControls(label, index, total) {
  const actions = element("div", "item-actions");
  actions.append(
    iconButton("before", "Move " + label + " earlier", "before", index === 0 || merging),
    iconButton("after", "Move " + label + " later", "after", index === total - 1 || merging),
  );
  return actions;
}

function dragHandle(label) {
  const button = iconButton("grip", "Drag to move " + label, "handle", merging);
  button.classList.add("handle");
  button.setAttribute("aria-keyshortcuts", "Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown");
  return button;
}

function renderFile(source, index, total) {
  const item = element("li", "order-item file");
  item.dataset.id = source.id;
  const badge = element("span", "file-icon");
  badge.append(icon("file"));
  item.append(dragHandle(source.name), badge);
  const kept = source.pages.filter((page) => page.keep).length;
  const totalPages = source.pages.length;
  addItemInfo(item, source.name, kept === totalPages ? plural(totalPages, "page") : kept + " of " + totalPages + " pages kept");
  const actions = itemControls(source.name, index, total);
  actions.append(iconButton("close", "Remove " + source.name, "remove", merging));
  item.append(actions);
  return item;
}

function renderPage(page, index, total, outputPosition) {
  const item = element("li", "order-item page");
  item.dataset.id = page.id;
  item.classList.toggle("page-excluded", !page.keep);
  const label = "page " + (page.index + 1) + " from " + page.source.name;
  const toolbar = element("div", "page-toolbar");
  const position = element("span", "page-position", page.keep ? String(outputPosition) : "Excluded");
  position.title = page.keep ? "Output position " + outputPosition : "Omitted from the merged PDF";
  toolbar.append(position, dragHandle(label));
  const preview = element("button", "thumb");
  preview.type = "button";
  preview.dataset.action = "preview";
  preview.dataset.page = page.id;
  preview.id = "preview-" + page.id;
  preview.setAttribute("aria-label", "Preview " + label);
  preview.title = "Open page preview";
  visibleThumbnails.set(page.id, page);
  paintThumbnail(preview, page);
  item.append(toolbar, preview);
  addItemInfo(item, "Page " + (page.index + 1), page.source.name);
  const actions = element("div", "page-actions");
  const keep = element("label", "keep-page");
  const check = document.createElement("input");
  check.type = "checkbox";
  check.checked = page.keep;
  check.disabled = merging;
  check.dataset.action = "keep";
  check.setAttribute("aria-label", "Keep " + label);
  keep.append(check, document.createTextNode("Keep"));
  actions.append(keep, itemControls(label, index, total));
  item.append(actions);
  return item;
}

function paintThumbnail(node, page) {
  const inspect = element("span", "thumb-inspect");
  inspect.append(icon("inspect"));
  inspect.setAttribute("aria-hidden", "true");
  if (page.preview instanceof HTMLCanvasElement) {
    node.replaceChildren(page.preview, inspect);
    return;
  }
  const placeholder = element("div", "thumb-placeholder");
  placeholder.append(icon("file"), document.createTextNode(page.preview === "failed" ? "Preview unavailable" : "Loading preview"));
  node.replaceChildren(placeholder, inspect);
  if (!page.preview) thumbnailObserver.observe(node);
}

async function openPreview(source) {
  if (!source.previewDocument) {
    pdfjs ??= import("./vendor/pdf.min.mjs").then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
      return lib;
    });
    source.previewDocument = pdfjs.then((lib) => {
      if (!sources.has(source.id)) return null;
      source.previewTask = lib.getDocument({
        data: source.bytes.slice(),
        cMapUrl: new URL("./vendor/cmaps/", import.meta.url).href,
        standardFontDataUrl: new URL("./vendor/standard_fonts/", import.meta.url).href,
        wasmUrl: new URL("./vendor/wasm/", import.meta.url).href,
        cMapPacked: true,
        isEvalSupported: false,
        enableXfa: false,
      });
      return source.previewTask.promise;
    });
  }
  return source.previewDocument;
}

async function drawThumbnail(page) {
  try {
    const documentProxy = await openPreview(page.source);
    if (!documentProxy || !sources.has(page.source.id)) return;
    const pdfPage = await documentProxy.getPage(page.index + 1);
    const dimensions = pdfPage.getViewport({scale: 1});
    const viewport = pdfPage.getViewport({scale: Math.min(360 / dimensions.width, 360 / dimensions.height)});
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await pdfPage.render({canvas, viewport}).promise;
    pdfPage.cleanup();
    page.preview = canvas;
  } catch {
    page.preview = "failed";
  }
  const current = visibleThumbnails.has(page.id) ? document.getElementById("preview-" + page.id) : null;
  if (current) paintThumbnail(current, page);
}

function fillThumbnailSlots() {
  while (activeThumbnails < 2 && queuedThumbnails.length) {
    const page = queuedThumbnails.shift();
    if (view !== "pages" || !sources.has(page.source.id)) {
      page.preview = null;
      continue;
    }
    activeThumbnails += 1;
    void drawThumbnail(page).finally(() => {
      activeThumbnails -= 1;
      fillThumbnailSlots();
    });
  }
}

function updateZoom(prefix, index) {
  $(prefix + "-zoom").textContent = zoomSteps[index] + "%";
  $(prefix + "-out").disabled = index === 0;
  $(prefix + "-in").disabled = index === zoomSteps.length - 1;
}

function changeGridZoom(direction) {
  const zoom = gridZoom + direction;
  if (zoom < 0 || zoom >= zoomSteps.length) return;
  gridZoom = zoom;
  list.dataset.zoom = zoomSteps[zoom];
  updateZoom("grid", zoom);
}

function openInspector(page) {
  inspectedPage = page;
  previewZoom = initialZoom;
  $("preview-heading").textContent = "Page " + (page.index + 1);
  $("preview-source").textContent = page.source.name;
  previewBody.replaceChildren(element("p", "preview-message", "Loading page…"));
  dialog.showModal();
  updateZoom("preview", previewZoom);
  void drawInspector();
}

async function drawInspector() {
  const request = ++previewRequest;
  const page = inspectedPage;
  const multiplier = zoomSteps[previewZoom] / 100;
  previewRender?.cancel();
  try {
    const documentProxy = await openPreview(page.source);
    const pdfPage = await documentProxy.getPage(page.index + 1);
    if (request !== previewRequest || !dialog.open) return;
    const base = pdfPage.getViewport({scale: 1});
    const fit = Math.min(830, previewBody.clientWidth - 32) / base.width;
    const scale = Math.min(fit * multiplier, 3500 / Math.max(base.width, base.height));
    const viewport = pdfPage.getViewport({scale});
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    previewRender = pdfPage.render({canvas, viewport});
    await previewRender.promise;
    if (request === previewRequest && dialog.open) previewBody.replaceChildren(canvas);
  } catch {
    if (request === previewRequest && dialog.open) {
      previewBody.replaceChildren(element("p", "preview-message", "This page could not be previewed."));
    }
  }
}

function changePreviewZoom(direction) {
  const zoom = previewZoom + direction;
  if (zoom < 0 || zoom >= zoomSteps.length) return;
  previewZoom = zoom;
  updateZoom("preview", zoom);
  void drawInspector();
}

function render() {
  const files = fileOrder();
  const keptPages = order.filter((page) => page.keep);
  const hasPages = order.length > 0;
  zone.classList.toggle("has-files", hasPages);
  $("browse-label").textContent = hasPages ? "Add PDFs" : "Choose PDFs";
  $("browse").disabled = importing || merging;
  $("file-count").textContent = files.length;
  $("page-count").textContent = hasPages ? keptPages.length + " of " + order.length : "0";
  mergeButton.disabled = !keptPages.length || importing || merging;
  $("merge-label").textContent = merging ? "Merging…" : "Merge & download";
  $("output-hint").classList.toggle("success", Boolean(result?.success));
  let outputHint = "Add a PDF to get started.";
  if (hasPages) outputHint = keptPages.length ? "Downloads the kept pages in order." : "Keep at least one page to download.";
  if (importing) outputHint = "Reading PDFs…";
  $("output-hint").textContent = result?.message ?? outputHint;
  const note = $("feature-note");
  const keptSources = [...new Set(keptPages.map((page) => page.source))];
  const warning = new Set(keptSources.flatMap((source) => source.special));
  note.hidden = !warning.size;
  note.textContent = warning.size ? "Page content will be copied. " + [...warning].join(" ") : "";

  $("files-tab").setAttribute("aria-pressed", String(view === "files"));
  $("pages-tab").setAttribute("aria-pressed", String(view === "pages"));
  const fileRuns = order.filter((page, index) => page.source !== order[index - 1]?.source);
  const interleaved = fileRuns.length > files.length;
  let hint = "";
  if (hasPages && view === "pages") hint = "Uncheck Keep to skip a page. Drag the grip to reorder.";
  if (hasPages && view === "files") hint = interleaved ? "Pages are interleaved. See Pages for the exact order." : "Drag files to change their order, or switch to Pages.";
  $("order-hint").hidden = !hint;
  $("order-hint").textContent = hint;
  $("empty").hidden = hasPages || importing;
  list.hidden = !hasPages;
  $("page-controls").hidden = !hasPages || view !== "pages";
  $("keep-all").disabled = merging || keptPages.length === order.length;
  $("unselect-all").disabled = merging || !keptPages.length;
  list.classList.toggle("pages", view === "pages");
  list.dataset.zoom = zoomSteps[gridZoom];
  thumbnailObserver.disconnect();
  visibleThumbnails.clear();
  let outputPosition = 0;
  const items = view === "pages"
    ? order.map((page, index) => {
      if (page.keep) outputPosition += 1;
      return renderPage(page, index, order.length, outputPosition);
    })
    : files.map((source, index) => renderFile(source, index, files.length));
  const fragment = document.createDocumentFragment();
  for (const item of items) fragment.append(item);
  list.replaceChildren(fragment);
}

function showErrors(errors) {
  const container = $("errors");
  container.hidden = !errors.length;
  container.replaceChildren(...errors.map((message) => element("p", "", message)));
}

async function addFiles(files) {
  if (!files.length || importing || merging) return;
  importing = true;
  result = null;
  showErrors([]);
  render();
  const errors = [];
  let added = 0;
  const {PDFDocument, PDFName, EncryptedPDFError} = globalThis.PDFLib ?? {};
  for (const file of files) {
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      errors.push(file.name + " is not a PDF.");
      continue;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdf = await PDFDocument.load(bytes, {updateMetadata: false, throwOnInvalidObject: true});
      const count = pdf.getPageCount();
      if (!count) {
        errors.push(file.name + " has no pages.");
        continue;
      }
      const special = [];
      if (pdf.catalog.has(PDFName.of("AcroForm"))) special.push("Interactive form fields and digital signatures may be lost.");
      if (pdf.catalog.has(PDFName.of("Outlines"))) special.push("Document bookmarks will be omitted.");
      const source = {id: "f" + nextSource++, name: file.name, bytes, pdf, special};
      source.pages = Array.from({length: count}, (_, index) => ({id: source.id + "p" + index, source, index, keep: true}));
      sources.set(source.id, source);
      for (const page of source.pages) order.push(page);
      added += 1;
    } catch (error) {
      const encrypted = EncryptedPDFError && error instanceof EncryptedPDFError;
      errors.push(file.name + (encrypted ? " is encrypted. Unlock it and add it again." : " could not be opened as a PDF."));
    }
  }
  importing = false;
  showErrors(errors);
  render();
  const status = [added ? plural(added, "file") + " added." : "", ...errors];
  announce(status.filter(Boolean).join(" "));
}

function focusItem(id, action) {
  const item = [...list.children].find((node) => node.dataset.id === id);
  if (!item) return;
  const button = item.querySelector('[data-action="' + action + '"]');
  (button && !button.disabled ? button : item.querySelector(".handle"))?.focus({preventScroll: true});
}

function moveItem(id, targetId, after, action) {
  if (id === targetId || merging) return;
  let label, position;
  if (view === "pages") {
    const moving = order.find((page) => page.id === id);
    const remainder = order.filter((page) => page.id !== id);
    position = remainder.findIndex((page) => page.id === targetId) + Number(after);
    remainder.splice(position, 0, moving);
    order = remainder;
    label = "Page " + (moving.index + 1) + " from " + moving.source.name;
  } else {
    const source = sources.get(id);
    const target = sources.get(targetId);
    const moving = order.filter((page) => page.source === source);
    const remainder = order.filter((page) => page.source !== source);
    const targetStart = remainder.findIndex((page) => page.source === target);
    let insertion = targetStart;
    if (after) {
      while (remainder[insertion]?.source === target) insertion++;
    }
    remainder.splice(insertion, 0, ...moving);
    order = remainder;
    position = fileOrder().indexOf(source);
    label = source.name;
  }
  result = null;
  render();
  focusItem(id, action);
  announce(label + " moved to position " + (position + 1) + ".");
}

function stepItem(item, after, action) {
  const target = after ? item.nextElementSibling : item.previousElementSibling;
  if (target) moveItem(item.dataset.id, target.dataset.id, after, action);
}

function removeFile(item) {
  const source = sources.get(item.dataset.id);
  const neighbor = item.nextElementSibling ?? item.previousElementSibling;
  sources.delete(source.id);
  order = order.filter((page) => page.source !== source);
  if (source.previewTask) void source.previewTask.destroy().catch(() => {});
  result = null;
  render();
  if (neighbor) focusItem(neighbor.dataset.id, "remove");
  else $("browse").focus();
  announce(source.name + " removed.");
}

list.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button || merging) return;
  const item = button.closest(".order-item");
  const action = button.dataset.action;
  if (action === "remove") removeFile(item);
  if (action === "preview" && (!suppressPreviewClick || event.detail === 0)) {
    const page = order.find((record) => record.id === item.dataset.id);
    if (page) openInspector(page);
  }
  if (action === "before" || action === "after") stepItem(item, action === "after", action);
});

function updatePageSelection(pages, keep) {
  if (merging) return;
  for (const page of pages) page.keep = keep;
  result = null;
  render();
  announce(plural(order.filter((page) => page.keep).length, "page") + " kept.");
}

list.addEventListener("change", (event) => {
  const check = event.target.closest('[data-action="keep"]');
  if (!check) return;
  const id = check.closest(".order-item").dataset.id;
  const page = order.find((record) => record.id === id);
  updatePageSelection([page], check.checked);
  focusItem(id, "keep");
});

let keepTouch;
list.addEventListener("touchstart", (event) => {
  const label = event.target.closest(".keep-page");
  keepTouch = label && event.touches.length === 1 ? {label, start: event.touches[0]} : null;
}, {passive: true});

list.addEventListener("touchend", (event) => {
  if (!keepTouch) return;
  const {label, start} = keepTouch;
  keepTouch = null;
  if (!event.cancelable || event.touches.length) return;
  const end = Array.from(event.changedTouches).find((touch) => touch.identifier === start.identifier);
  if (!end || Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) > 12) return;
  if (!label.contains(document.elementFromPoint(end.clientX, end.clientY))) return;
  // Activate this tap directly when a preceding card drag suppresses the browser's click.
  event.preventDefault();
  label.querySelector("input").click();
}, {passive: false});

list.addEventListener("touchcancel", () => { keepTouch = null; });

list.addEventListener("keydown", (event) => {
  if (!event.altKey || !event.target.closest(".handle") || !event.key.startsWith("Arrow")) return;
  event.preventDefault();
  stepItem(event.target.closest(".order-item"), ["ArrowDown", "ArrowRight"].includes(event.key), "handle");
});

function clearTarget() {
  gesture.target?.classList.remove("place-before", "place-after");
  gesture.target = null;
}

function updateTarget() {
  clearTarget();
  const hovered = document.elementFromPoint(gesture.x, gesture.y);
  let item = hovered?.closest(".order-item");
  if (!item && hovered && list.contains(hovered)) {
    let shortest = Infinity;
    for (const candidate of list.children) {
      const bounds = candidate.getBoundingClientRect();
      const distance = Math.hypot(Math.max(bounds.left - gesture.x, gesture.x - bounds.right, 0), Math.max(bounds.top - gesture.y, gesture.y - bounds.bottom, 0));
      if (distance < shortest) {
        shortest = distance;
        item = candidate;
      }
    }
  }
  if (!item || item === gesture.item) return;
  const bounds = item.getBoundingClientRect();
  const grid = view === "pages" && getComputedStyle(list).gridTemplateColumns.split(" ").length > 1;
  gesture.after = grid ? gesture.x >= bounds.left + bounds.width / 2 : gesture.y >= bounds.top + bounds.height / 2;
  gesture.target = item;
  item.classList.add(gesture.after ? "place-after" : "place-before");
}

function edgeScroll() {
  if (!gesture?.active) return;
  const edge = 65;
  const top = gesture.y < edge ? gesture.y - edge : 0;
  const bottom = gesture.y > innerHeight - edge ? gesture.y - (innerHeight - edge) : 0;
  if (top || bottom) {
    const lastScroll = scrollY;
    scrollBy(0, Math.round((top || bottom) / 4));
    if (lastScroll !== scrollY) updateTarget();
  }
  gesture.frame = requestAnimationFrame(edgeScroll);
}

list.addEventListener("pointerdown", (event) => {
  suppressPreviewClick = false;
  const card = event.target.closest(".page");
  const desktopDrag = event.pointerType === "mouse" && card && !event.target.closest("input, label, button:not(.thumb)");
  const handle = event.target.closest(".handle") ?? (desktopDrag ? event.target.closest(".thumb") ?? card : null);
  if (!handle || !event.isPrimary || event.button !== 0 || gesture || merging) return;
  gesture = {handle, item: handle.closest(".order-item"), pointerId: event.pointerId, startX: event.clientX, startY: event.clientY};
  handle.setPointerCapture(event.pointerId);
});

list.addEventListener("pointermove", (event) => {
  if (gesture?.pointerId !== event.pointerId) return;
  gesture.x = event.clientX;
  gesture.y = event.clientY;
  if (!gesture.active && Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY) >= 5) {
    gesture.active = true;
    gesture.item.classList.add("is-lifted");
    document.body.classList.add("is-sorting");
    gesture.frame = requestAnimationFrame(edgeScroll);
  }
  if (gesture.active) updateTarget();
});

function finishGesture(event) {
  if (gesture?.pointerId !== event.pointerId) return;
  const {handle, item, target, after, frame, pointerId, active} = gesture;
  suppressPreviewClick = Boolean(active);
  clearTarget();
  gesture = null;
  cancelAnimationFrame(frame);
  item.classList.remove("is-lifted");
  document.body.classList.remove("is-sorting");
  if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
  if (target && event.type === "pointerup") moveItem(item.dataset.id, target.dataset.id, after, "handle");
}
list.addEventListener("pointerup", finishGesture);
list.addEventListener("pointercancel", finishGesture);
list.addEventListener("lostpointercapture", finishGesture);

function setView(next) {
  if (view === next) return;
  view = next;
  render();
}

$("files-tab").addEventListener("click", () => setView("files"));
$("pages-tab").addEventListener("click", () => setView("pages"));
$("grid-out").addEventListener("click", () => changeGridZoom(-1));
$("grid-in").addEventListener("click", () => changeGridZoom(1));
$("preview-out").addEventListener("click", () => changePreviewZoom(-1));
$("preview-in").addEventListener("click", () => changePreviewZoom(1));
$("close-preview").addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => {
  previewRequest += 1;
  previewRender?.cancel();
  previewRender = null;
  inspectedPage = null;
  previewBody.replaceChildren();
});
$("keep-all").addEventListener("click", () => {
  updatePageSelection(order, true);
  $("unselect-all").focus();
});
$("unselect-all").addEventListener("click", () => {
  updatePageSelection(order, false);
  $("keep-all").focus();
});
$("browse").addEventListener("click", () => input.click());
input.addEventListener("change", () => {
  const files = Array.from(input.files);
  input.value = "";
  void addFiles(files);
});

let fileDragDepth = 0;
const isFileDrag = (event) => event.dataTransfer?.types.includes("Files");
window.addEventListener("dragenter", (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  fileDragDepth += 1;
  if (!importing && !merging) zone.classList.add("drag-over");
});
window.addEventListener("dragover", (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = importing || merging ? "none" : "copy";
});
window.addEventListener("dragleave", () => {
  fileDragDepth = Math.max(0, fileDragDepth - 1);
  if (!fileDragDepth) zone.classList.remove("drag-over");
});
window.addEventListener("drop", (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  fileDragDepth = 0;
  zone.classList.remove("drag-over");
  void addFiles(Array.from(event.dataTransfer.files));
});

function downloadName() {
  const base = $("filename").value.trim().replace(/(?:\.pdf)+$/i, "")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/^[.\s]+|[.\s]+$/g, "");
  return (base || "merged") + ".pdf";
}

async function merge() {
  if (importing || merging) return;
  const pages = order.filter((page) => page.keep);
  if (!pages.length) return;
  const requestedName = downloadName();
  const title = requestedName.slice(0, -4);
  $("filename").value = title;
  const filename = globalThis.MarketIntelPdfNames?.filename({
    section: "Tools", subsection: "PDF Merge", type: "Utility", title
  }) ?? requestedName;
  const fileGroups = new Map();
  for (const page of pages) {
    if (!fileGroups.has(page.source)) fileGroups.set(page.source, []);
    fileGroups.get(page.source).push(page);
  }
  merging = true;
  result = null;
  render();
  try {
    const output = await globalThis.PDFLib.PDFDocument.create();
    const copied = new Map();
    for (const [source, batch] of fileGroups) {
      const copies = await output.copyPages(source.pdf, batch.map((page) => page.index));
      batch.forEach((page, index) => copied.set(page, copies[index]));
    }
    for (const page of pages) output.addPage(copied.get(page));
    const bytes = await output.save();
    const url = URL.createObjectURL(new Blob([bytes], {type: "application/pdf"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    result = {success: true, message: "Download started · " + plural(pages.length, "page")};
  } catch {
    result = {success: false, message: "The PDF could not be merged. Try removing a file and merging again."};
  } finally {
    merging = false;
    render();
    announce(result.message);
  }
}

mergeButton.addEventListener("click", () => void merge());
render();
