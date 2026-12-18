(() => {
  'use strict';

  function snapshotSvg(source) {
    const bounds = source.getBoundingClientRect();
    const viewBox = source.viewBox.baseVal;
    const width = viewBox.width || Number(source.getAttribute('width')) || bounds.width;
    const height = viewBox.height || Number(source.getAttribute('height')) || bounds.height;
    const copy = source.cloneNode(true);
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', width);
    copy.setAttribute('height', height);
    copy.setAttribute('viewBox', viewBox.width ? source.getAttribute('viewBox') : `0 0 ${width} ${height}`);
    copy.removeAttribute('style');
    // A chart export uses the entire canvas, regardless of the on-screen scroll.
    copy.querySelectorAll('[data-overview-clipped]').forEach(tick => tick.removeAttribute('visibility'));
    const parts = copy.querySelectorAll('*');
    source.querySelectorAll('*').forEach((original, index) => {
      const style = getComputedStyle(original);
      for (const property of ['fill', 'stroke', 'font-family', 'font-size', 'font-weight']) {
        parts[index].style.setProperty(property, style.getPropertyValue(property));
      }
    });
    return {copy, width, height};
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });
  }

  async function rasterize(block, maxSize = 2200) {
    const url = block.svg ? URL.createObjectURL(new Blob([block.svg], {type: 'image/svg+xml;charset=utf-8'})) : block.url;
    try {
      const image = await loadImage(url);
      const canvas = document.createElement('canvas');
      const scale = Math.min(block.svg ? 2 : 1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      return {data: canvas.toDataURL('image/png'), ratio: canvas.width / canvas.height};
    } finally {
      if (block.svg) URL.revokeObjectURL(url);
    }
  }

  window.AccumulatorBetaPdfGraphics = {snapshotSvg, rasterize};
})();
