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
    priceArea: '#F1EAF9', target: '#155E75'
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
  const swiss = {
    ...classic,
    paper: '#FFFFFF', white: '#FFFFFF', ink: '#142C3B', muted: '#4F6671', figure: '#142C3B',
    line: '#D8E4E6', wash: '#F4F8F7', teal: '#13665E', tealWash: '#E4F5ED',
    nvda: '#6942A0', violet: '#F7F1FB', ko: '#16634B', strike: '#963D48',
    blue: '#36547B', target: '#6A458A', profit: '#176242',
    sell: '#17604F', hold: '#354E78', focus: '#E4F5ED', focusInk: '#145D46',
    ruleStrong: '#176B62', termsWash: '#F4F8F7'
  };
  const bank = {
    ...swiss,
    paper: '#FBF7ED', white: '#FBF7ED', ink: '#34282C', muted: '#66554F', figure: '#34282C',
    line: '#DFD2C5', wash: '#F8F0E2', teal: '#793F50', tealWash: '#E6EDDF',
    blue: '#576259', nvda: '#73547D', violet: '#F4EBF4', target: '#6A458A',
    sell: '#773C50', hold: '#555E4C', focus: '#E6EDDF', focusInk: '#345740',
    ruleStrong: '#93745F', termsWash: '#F8F0E2'
  };
  const brief = {
    ...swiss,
    ink: '#172C4C', muted: '#516584', figure: '#172C4C', line: '#D7E0EE', wash: '#F3F6FF',
    teal: '#234A91', tealWash: '#E5EFFE', blue: '#21458A', violet: '#F7F2FD',
    sell: '#21458A', hold: '#17634E', focus: '#E5EFFE', focusInk: '#1E4791',
    ruleStrong: '#234A91', termsWash: '#F3F6FF'
  };
  const ledger = {
    ...swiss,
    ink: '#27233B', muted: '#655873', figure: '#27233B', line: '#E7DEED', wash: '#F5F0FB',
    teal: '#714E9E', tealWash: '#E9F5EE', nvda: '#714E9E', violet: '#F6F1FA', target: '#67459A',
    sell: '#17604F', hold: '#67459A', focus: '#E9F5EE', ruleStrong: '#714E9E', termsWash: '#F5F0FB'
  };
  const themes = {
    'swiss-grid': {id: 'swiss-grid', label: 'Swiss Grid',
      font: 'DM Sans', titleFont: 'DM Sans', titleWeight: 'bold', colors: swiss},
    'private-bank': {id: 'private-bank', label: 'Private Bank',
      font: 'DM Sans', titleFont: 'STIX Two Text', titleWeight: 'bold', colors: bank},
    'decision-brief': {id: 'decision-brief', label: 'Decision Brief',
      font: 'DM Sans', titleFont: 'DM Sans', titleWeight: 'bold', colors: brief},
    'mobile-ledger': {id: 'mobile-ledger', label: 'Mobile Ledger',
      font: 'Lato', titleFont: 'Lato', titleWeight: 'bold', colors: ledger},
    // Keep the original programmatic render styles available for existing callers.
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
  const families = {
    'DM Sans': [['normal', 'DMSans-Regular.ttf'], ['bold', 'DMSans-Bold.ttf']],
    'STIX Two Text': [['bold', 'STIXTwoText-Semibold.ttf']],
    Lato: [['normal', 'Lato-Regular.ttf'], ['bold', 'Lato-Bold.ttf'], ['black', 'Lato-Black.ttf']]
  };
  const fontData = new Map();

  function loadFont(name) {
    if (!fontData.has(name)) {
      fontData.set(name, fetch(new URL('../assets/nvda-report/' + name, scriptUrl))
        .then(response => {
          if (!response.ok) throw Error('Missing font');
          return response.arrayBuffer();
        }).then(buffer => {
          const bytes = new Uint8Array(buffer);
          if (bytes.length < 12 || new DataView(buffer).getUint32(0) !== 0x00010000) throw Error('Invalid TrueType font');
          let data = '';
          for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192));
          return btoa(data);
        }).catch(error => {
          fontData.delete(name);
          throw error;
        }));
    }
    return fontData.get(name);
  }

  async function installFonts(pdf, theme) {
    const faces = [];
    for (const family of new Set([theme.font, theme.titleFont])) {
      for (const [weight, name] of families[family] ?? []) {
        if (weight !== 'black' || theme.titleWeight === 'black') faces.push({family, weight, name});
      }
    }
    try {
      const binaries = await Promise.all(faces.map(({name}) => loadFont(name)));
      for (const [index, {family, weight, name}] of faces.entries()) {
        pdf.addFileToVFS(name, binaries[index]);
        pdf.addFont(name, family, weight);
      }
    } catch (error) {
      throw new Error('Could not load the ' + theme.label + ' fonts. Try again.', {cause:error});
    }
  }

  const aliases = Object.freeze({'classic-ivory':'private-bank', 'clean-purple':'mobile-ledger'});
  const get = id => Object.hasOwn(themes, id) ? themes[id] : themes['classic-ivory'];
  function select(id) {
    const choice = get(Object.hasOwn(aliases, id) ? aliases[id] : id);
    return choice.id === 'classic-ivory' ? themes['swiss-grid'] : choice;
  }
  const api = Object.freeze({
    get,
    select,
    other: id => themes[id === 'clean-purple' ? 'classic-ivory' : 'clean-purple'],
    installFonts
  });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.AccumulatorFullPackThemes = api;
})();
