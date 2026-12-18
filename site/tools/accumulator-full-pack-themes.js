(() => {
  'use strict';

  const classic = {
    paper: '#FAF9F5', white: '#FFFFFF', ink: '#172D3E', muted: '#4A5D69', line: '#D7E1E4',
    wash: '#EFF4F4', nvda: '#6D28D9', violet: '#F2EBFA', teal: '#0F766E', tealWash: '#E8F5F1',
    ko: '#166534', strike: '#B91C1C', riskWash: '#FDF1EE', blue: '#1E40AF', grey: '#64748B',
    reserve: '#BFC9D0', equity: '#4338CA', liabilities: '#BFC9F0', costs: '#B3DDD5',
    profit: '#0F766E', pe: '#6D28D9', pb: '#0F766E', figure: '#172D3E',
    positiveWash: '#EFF4F4', outerBand: '#F2EBFA', innerBand: '#DBCCF2',
    outerKey: '#D9C9F2', innerKey: '#BA9DE2', paid: '#854D0E', maturity: '#86198F',
    priceAbove: '#F1EAF9', target: '#155E75'
  };
  const purple = {
    ...classic,
    paper: '#FCFCFA', white: '#FCFCFA', ink: '#202D31', muted: '#475569', line: '#DCE3E5',
    wash: '#F3F3F0', violet: '#F3F3F0', teal: '#2D7580', tealWash: '#F3F3F0',
    riskWash: '#FEF2F2', blue: '#0369A1', reserve: '#DCE3E5', equity: '#DDE8E0',
    liabilities: '#F1D3D5', costs: '#B91C1C', profit: '#166534', pe: '#0369A1',
    pb: '#334155', figure: '#111827', positiveWash: '#F0FDF4', outerBand: '#F3F3F0',
    innerBand: '#DCE3E5', outerKey:'#CBD5E1', innerKey:'#94A3B8', accent: '#6D28D9'
  };
  const themes = {
    'classic-ivory': {id: 'classic-ivory', label: 'Classic Ivory', filename: 'Classic-Ivory',
      font: 'helvetica', titleFont: 'helvetica', titleWeight: 'bold', colors: classic},
    'clean-purple': {id: 'clean-purple', label: 'Clean Purple', filename: 'Clean-Purple',
      font: 'Lato', titleFont: 'Lato', titleWeight: 'black', colors: purple}
  };
  for (const theme of Object.values(themes)) {
    Object.freeze(theme.colors);
    Object.freeze(theme);
  }
  const scriptUrl = globalThis.document?.currentScript?.src;
  const faces = [['normal', 'Lato-Regular.ttf'], ['bold', 'Lato-Bold.ttf'],
    ['black', 'Lato-Black.ttf']];
  let fontData;

  function loadFonts() {
    fontData ??= Promise.all(faces.map(async ([weight, name]) => {
      const response = await fetch(new URL('../assets/nvda-report/' + name, scriptUrl));
      if (!response.ok) throw Error('Missing font');
      const bytes = new Uint8Array(await response.arrayBuffer());
      // A fallback HTML page can also be served with a 200 status. Only use TrueType data.
      if (bytes.length < 12 || new DataView(bytes.buffer).getUint32(0) !== 0x00010000) throw Error('Invalid font');
      let data = '';
      for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return {weight, name, data:btoa(data)};
    })).catch(error => {
      fontData = undefined;
      throw new Error('Could not load the Clean Purple fonts. Retry or select Classic Ivory.', {cause:error});
    });
    return fontData;
  }

  async function installFonts(pdf, theme) {
    if (theme.id !== 'clean-purple') return;
    for (const {weight, name, data} of await loadFonts()) {
      pdf.addFileToVFS(name, data);
      pdf.addFont(name, theme.font, weight);
    }
  }

  const api = Object.freeze({
    get: id => Object.hasOwn(themes, id) ? themes[id] : themes['classic-ivory'],
    other: id => themes[id === 'clean-purple' ? 'classic-ivory' : 'clean-purple'],
    installFonts
  });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.AccumulatorFullPackThemes = api;
})();
