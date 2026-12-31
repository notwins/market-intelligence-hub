(() => {
  'use strict';

  const factsheets = 'https://www.bondsupermart.com/bsm/bond-factsheet/';
  const kinds = {
    fx: {
      label: 'Currency pairs',
      example: 'USD/SGD, USD/CHF',
      help: 'Use the quoted direction and separate pairs with commas.',
      invalid: 'Enter currency pairs like USD/SGD, separated by commas.',
      source: 'Use the existing approved FX feed. Match the base and quote currencies in the stated direction.',
    },
    shares: {
      label: 'Share tickers',
      example: 'NVDA, D05.SI',
      help: 'Use exchange-qualified tickers where needed. Separate tickers with commas.',
      invalid: 'Enter tickers like NVDA or D05.SI, separated by commas.',
      source: 'Use the existing approved share-price feed. Match each ticker, exchange and trading currency.',
    },
    bond: {
      label: 'Bond ISIN',
      example: 'US87973RAW07',
      help: 'Enter one bond ISIN or paste its Bondsupermart factsheet link.',
      invalid: 'Enter a 12-character ISIN such as US87973RAW07.',
    },
  };

  const form = document.getElementById('refresh-form');
  const instrument = document.getElementById('refresh-instrument');
  const label = document.getElementById('refresh-instrument-label');
  const help = document.getElementById('refresh-instrument-help');
  const target = document.getElementById('refresh-target');
  const sourceRow = document.getElementById('refresh-source-row');
  const bondLink = document.getElementById('refresh-bond-link');
  const preview = document.getElementById('refresh-prompt');
  const copy = document.getElementById('refresh-copy');
  const status = document.getElementById('refresh-copy-status');
  const drafts = {};
  let kind = 'fx';

  function pairList(raw) {
    const pairs = raw.split(',').map(part => part.trim().match(/^([A-Z]{3})\s*[/\-]?\s*([A-Z]{3})$/));
    return pairs.every(Boolean) ? pairs.map(pair => pair[1] + '/' + pair[2]).join(', ') : '';
  }

  function tickerList(raw) {
    const tickers = raw.split(',').map(part => part.trim());
    return tickers.every(ticker => /^[A-Z0-9][A-Z0-9.^:_-]{0,24}$/.test(ticker)) ? tickers.join(', ') : '';
  }

  function bondISIN(raw) {
    const pasted = raw.match(/^HTTPS:\/\/WWW\.BONDSUPERMART\.COM\/BSM\/BOND-FACTSHEET\/([A-Z0-9]{12})\/?(?:[?#].*)?$/);
    const isin = pasted ? pasted[1] : raw;
    return /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin) ? isin : '';
  }

  function buildPrompt(code, destination) {
    const scope = {
      fx: 'FX rates',
      shares: 'share prices',
      bond: 'the bond quote',
    }[kind];
    const subject = code ? ' for ' + code : ' shown in the named view';
    const request = 'Refresh ' + scope + subject + ' in Market Intel.';
    const view = destination ? 'Chart, table or page — ' + destination : '';
    const source = kind === 'bond'
      ? [
        'Check the exact ISIN on this Bondsupermart factsheet.',
        factsheets + code,
        'Use the displayed indicative bid and ask and their yields where shown. Record the provider’s as-of time, currency and price basis where stated.',
        'Update only quote data the existing workflow is permitted to use. Keep theoretical prices and historical observations separate from this quote.',
      ].join('\n')
      : kinds[kind].source + ' Record the source and its as-of time, and label the observation as live, delayed, reference or closing as reported.';
    const apply = [
      'Update the affected chart or table with verified newer observations through the existing Market Intel refresh workflow.',
      'Keep exact values, units, dates and formulas. Retain the last verified value with its source date when a newer quote is unavailable.',
      'Verify the affected view and report the instrument, source link, observation time and what changed.',
    ].join('\n');
    return [[request, view].filter(Boolean).join('\n'), source, apply].join('\n\n');
  }

  function update() {
    const selected = kinds[kind];
    const raw = instrument.value.trim().toUpperCase();
    const destination = target.value.trim();
    const code = {fx: pairList, shares: tickerList, bond: bondISIN}[kind](raw);
    const invalid = Boolean(raw && !code);
    const ready = !invalid && Boolean(code || (kind !== 'bond' && destination));
    label.textContent = selected.label;
    instrument.placeholder = selected.example;
    instrument.setAttribute('aria-invalid', String(invalid));
    help.dataset.error = String(invalid);
    help.textContent = invalid ? selected.invalid : selected.help;

    const hasBondLink = kind === 'bond' && Boolean(code);
    sourceRow.hidden = !hasBondLink;
    if (hasBondLink) bondLink.href = factsheets + code;
    else bondLink.removeAttribute('href');

    preview.value = ready ? buildPrompt(code, destination) : '';
    preview.placeholder = kind === 'bond'
      ? 'Enter an ISIN to prepare the bond refresh prompt.'
      : 'Enter an instrument or name a Market Intel chart or table to prepare the refresh prompt.';
    copy.disabled = !ready;
    status.textContent = '';
  }

  form.addEventListener('change', event => {
    if (event.target.name !== 'kind') return;
    drafts[kind] = instrument.value;
    kind = event.target.value;
    instrument.value = drafts[kind] || '';
    update();
  });
  instrument.addEventListener('input', update);
  target.addEventListener('input', update);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (copy.disabled) return;
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(preview.value);
      status.textContent = 'Prompt copied. Paste it into your Market Intel chat.';
    } catch {
      preview.focus();
      preview.select();
      const copied = document.execCommand('copy');
      status.textContent = copied ? 'Prompt copied. Paste it into your Market Intel chat.' : 'Prompt selected. Use Copy to copy it.';
    }
  });

  update();
})();
