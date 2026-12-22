import {getDocument, GlobalWorkerOptions, TextLayer} from './pdf-merge/vendor/pdf.min.mjs';

const vendor = new URL('./pdf-merge/vendor/', import.meta.url);
GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', vendor).href;

export function createPreview({view, picker, previous, next, feedback}) {
  let task;
  let renderTask;
  let textLayer;
  let version = 0;

  function cancelRender() {
    version++;
    renderTask?.cancel();
    textLayer?.cancel();
    renderTask = textLayer = undefined;
  }

  async function paint() {
    if (!task) return;
    cancelRender();
    const current = version;
    const number = Number(picker.value);
    previous.disabled = number <= 1;
    next.disabled = number >= picker.options.length;
    try {
      const pdf = await task.promise;
      if (version !== current) return;
      const page = await pdf.getPage(number);
      if (version !== current) return;
      const original = page.getViewport({scale: 1});
      const scale = Math.min(view.clientWidth, 1000) / original.width;
      const viewport = page.getViewport({scale});
      const pixelScale = Math.min(2, window.devicePixelRatio || 1);
      const paper = document.createElement('div');
      paper.className = 'nvda-pack-paper';
      paper.style.setProperty('--total-scale-factor', scale);
      paper.style.setProperty('--scale-factor', scale);
      paper.style.width = viewport.width + 'px';
      paper.style.height = viewport.height + 'px';
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width * pixelScale);
      canvas.height = Math.ceil(viewport.height * pixelScale);
      canvas.setAttribute('aria-hidden', 'true');
      const text = document.createElement('div');
      text.className = 'nvda-pack-text';
      paper.append(canvas, text);
      const parameters = {canvas, viewport, transform:[pixelScale,0,0,pixelScale,0,0]};
      renderTask = page.render(parameters);
      textLayer = new TextLayer({textContentSource:page.streamTextContent(), container:text, viewport});
      const [, , annotations] = await Promise.all([
        renderTask.promise, textLayer.render(), page.getAnnotations({intent:'display'})
      ]);
      if (version !== current) return;
      for (const {rect, url, dest} of annotations) {
        if (!url && !dest) continue;
        const [x1,y1] = viewport.convertToViewportPoint(rect[0], rect[1]);
        const [x2,y2] = viewport.convertToViewportPoint(rect[2], rect[3]);
        const link = document.createElement('a');
        link.className = 'nvda-pack-link';
        Object.assign(link.style, {left:Math.min(x1,x2)+'px',top:Math.min(y1,y2)+'px',
          width:Math.abs(x2-x1)+'px',height:Math.abs(y2-y1)+'px'});
        if (url) {
          link.href = url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.setAttribute('aria-label', new URL(url).hostname);
        } else {
          const destination = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
          if (!destination) continue;
          const target = typeof destination[0] === 'number' ? destination[0] : await pdf.getPageIndex(destination[0]);
          link.href = '#full-page-pdf';
          link.setAttribute('aria-label', 'Go to page ' + (target + 1));
          link.onclick = event => {
            event.preventDefault();
            picker.value = target + 1;
            paint();
            picker.focus();
          };
        }
        paper.append(link);
      }
      if (version !== current) return;
      view.replaceChildren(paper);
      feedback.textContent = '';
    } catch (error) {
      if (version !== current) return;
      console.warn('NVDA report preview:', error);
      view.replaceChildren();
      feedback.textContent = 'The preview could not be loaded. Try the PDF download.';
    } finally {
      if (version === current) view.removeAttribute('aria-busy');
    }
  }

  picker.addEventListener('change', paint);
  previous.addEventListener('click', () => { picker.selectedIndex--; paint(); });
  next.addEventListener('click', () => { picker.selectedIndex++; paint(); });
  let width = 0;
  new ResizeObserver(([entry]) => {
    const nextWidth = Math.round(entry.contentRect.width);
    if (task && nextWidth > 0 && width !== nextWidth) paint();
    width = nextWidth;
  }).observe(view);

  function clear() {
    cancelRender();
    task?.destroy().catch(() => {});
    task = undefined;
    view.replaceChildren();
    view.removeAttribute('aria-busy');
    previous.disabled = next.disabled = picker.disabled = true;
  }

  async function load(data, initialPage = 1) {
    picker.disabled = false;
    width = view.clientWidth;
    view.setAttribute('aria-busy', 'true');
    feedback.textContent = 'Loading report preview…';
    task = getDocument({
      data,
      standardFontDataUrl: new URL('standard_fonts/', vendor).href,
      wasmUrl: new URL('wasm/', vendor).href
    });
    const current = task;
    const {numPages} = await current.promise;
    if (task !== current) return;
    picker.replaceChildren();
    for (let page = 1; page <= numPages; page++) picker.add(new Option(page + ' / ' + numPages, page));
    picker.value = Math.max(1, Math.min(numPages, initialPage));
    return paint();
  }
  return {clear, load};
}
