/* SI creator shortcuts. All documents and ZIPs stay in the browser. */
(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  const zip = byId('pdf-zip'), shortcut = byId('library-zip');
  const selection = byId('pdf-selection-summary');
  function syncSelection() {
    byId('library-export-count').textContent = byId('pdf-selection').hidden
      ? 'Add a page from the table to begin.' : selection.textContent;
    shortcut.disabled = zip.disabled;
  }
  const observer = new MutationObserver(syncSelection);
  observer.observe(selection, {childList: true});
  observer.observe(zip, {attributes: true, attributeFilter: ['disabled']});
  syncSelection();
  byId('library-review').addEventListener('click', () => { byId('pdf-selection').open = true; });
  shortcut.addEventListener('click', () => {
    byId('export-progress').hidden = false;
    zip.click();
    (byId('export-progress').textContent ? byId('export-progress') : zip).scrollIntoView({block: 'center'});
  });

  const archive = byId('archive-zip'), status = byId('archive-status'), link = byId('archive-ready');
  const sources = [...document.querySelectorAll('#sweet-spot-one-pagers tbody a[href$=".pdf"]')];
  archive.hidden = !sources.length;
  archive.textContent = 'Download ' + sources.length + ' PDFs · ZIP';
  archive.addEventListener('click', async () => {
    archive.disabled = true;
    if (link.href) URL.revokeObjectURL(link.href);
    link.hidden = true;
    try {
      const items = [];
      for (const source of sources) {
        const url = new URL(source.href);
        status.textContent = 'Preparing PDF ' + (items.length + 1) + ' of ' + sources.length + '…';
        const response = await fetch(url, {mode:'same-origin', signal:AbortSignal.timeout(60000)});
        if (!response.ok) throw Error('Download failed');
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (String.fromCharCode(...bytes.slice(0,5)) !== '%PDF-' ||
            !new TextDecoder().decode(bytes.slice(-1024)).includes('%%EOF')) throw Error('Incomplete PDF');
        items.push({name:decodeURIComponent(url.pathname.split('/').pop()), bytes});
      }
      const blob = window.SIExport.zip(items);
      link.href = URL.createObjectURL(blob);
      link.download = 'SI-One-Pagers-' + document.querySelector('#sweet-spot-title time').dateTime + '.zip';
      link.hidden = false;
      status.textContent = items.length + ' original PDFs · ' + (blob.size / 1e6).toFixed(2) + ' MB';
      link.click();
    } catch {
      status.textContent = 'Could not retrieve all PDFs. Retry the ZIP or open individual PDFs below.';
    } finally {
      archive.disabled = false;
    }
  });
})();
