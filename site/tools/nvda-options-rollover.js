(() => {
  'use strict';

  const dayMs = 86400000;
  const maximumCandidates = 3000;
  const shareMultiplier = 100;
  const number = new Intl.NumberFormat('en-SG', { maximumFractionDigits: 0 });
  const exactMoney = new Intl.NumberFormat('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const colors = ['#6d28d9','#0f766e','#9d174d','#4338ca'];
  const groups = ['1–30 days','31–60 days','61–90 days','Over 90 days'];
  const get = id => root.querySelector('#nvda-roll-' + id);
  const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
  const field = id => {
    const control = get(id);
    return control.tagName === 'SELECT' ? Number(control.value) : control.valueAsNumber;
  };
  const finite = Number.isFinite;
  const usd = amount => (amount < -.00001 ? '−' : '') + '$' + number.format(Math.abs(amount));
  const perShare = amount => (amount < -.00001 ? '−' : '') + '$' + exactMoney.format(Math.abs(amount));
  const formattedDate = iso => date.format(new Date(iso + 'T00:00:00Z'));

  let root;
  let api;
  let model = [];
  let frontier = [];
  let lastSignature = '';
  let chartSignature = '';
  let plotted = [];
  let activePoint = null;
  let drawingFrame = 0;
  let controlsFrame = 0;
  let currentConfig = null;
  let viewed = false;

  const styles = `
    .nvda-roll{min-width:0;scroll-margin-top:12px}
    .nvda-roll h2,.nvda-roll h3,.nvda-roll p{margin:0}.nvda-roll h3{font-size:1rem}
    .nvda-roll .roll-intro,.nvda-roll .roll-note{font-size:.84rem;color:var(--muted);margin:6px 0}
    .nvda-roll .roll-settings{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,142px),1fr));gap:9px;margin:13px 0;align-items:end}
    .nvda-roll label{display:grid;min-width:0;gap:3px;font-weight:700;font-size:.76rem;color:var(--muted)}
    .nvda-roll input,.nvda-roll select{width:100%;min-width:0;margin:0}
    .nvda-roll input[type=number]{min-height:35px}
    .nvda-roll [hidden]{display:none!important}
    .nvda-roll .roll-target{border:1px solid var(--line);background:#fbfaff;padding:12px;border-radius:10px;margin:12px 0}
    .nvda-roll .roll-target .roll-settings{margin:8px 0;grid-template-columns:repeat(2,minmax(0,1fr))}
    .nvda-roll .roll-target-result{margin-top:8px;font-size:.84rem;color:var(--ink)}
    .nvda-roll .roll-chart-panel{position:relative;min-width:0;border:1px solid var(--line);border-radius:10px;padding:11px;margin:12px 0;background:white}
    .nvda-roll canvas{width:100%;height:287px;display:block;touch-action:pan-y}
    .nvda-roll .roll-legend{display:flex;gap:7px 14px;flex-wrap:wrap;font-size:.74rem;color:var(--muted);margin:6px 0}
    .nvda-roll .roll-legend span{display:inline-flex;align-items:center;gap:5px}
    .nvda-roll .roll-legend i{width:9px;height:9px;border-radius:50%;display:inline-block}
    .nvda-roll .roll-legend b{display:inline-block;width:14px;border-top:2px dashed #171527}
    .nvda-roll .roll-chart-selection{font-size:.8rem;color:var(--ink);min-height:1.4em;font-variant-numeric:tabular-nums}
    .nvda-roll .roll-results-head{display:flex;align-items:end;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:12px 0 8px}
    .nvda-roll .roll-sort{width:min(190px,100%)}
    .nvda-roll .roll-save{display:flex;align-items:end;gap:8px;flex-wrap:wrap;margin-top:10px}
    .nvda-roll .roll-save label{flex:1 1 210px}
    .nvda-roll .roll-save input{min-height:35px;padding:5px 7px;border:1px solid #cfc9db;border-radius:7px}
    .nvda-roll .roll-save-status{font-size:.8rem;margin:6px 0}
    .nvda-roll .roll-table-wrap{overflow:auto;max-height:468px;border:1px solid var(--line);border-radius:8px}
    .nvda-roll .roll-table{width:100%;border-spacing:0;border-collapse:separate;font-size:.79rem;white-space:nowrap;font-variant-numeric:tabular-nums}
    .nvda-roll .roll-table td,.nvda-roll .roll-table th{padding:7px 9px;text-align:right;border-bottom:1px solid var(--line)}
    .nvda-roll .roll-table th{background:#f5f1fd;position:sticky;top:0;z-index:1}
    .nvda-roll .roll-table th:first-child,.nvda-roll .roll-table td:first-child{text-align:left;position:sticky;left:0;background:white}
    .nvda-roll .roll-table th:first-child{background:#f5f1fd;z-index:3}
    .nvda-roll .roll-table tr.roll-active td{background:#f2ebff}
    .nvda-roll .roll-table td small{display:block;font-size:.71rem}
    .nvda-roll .roll-pick{white-space:nowrap;padding:4px 6px;min-width:58px}
    .nvda-roll .roll-pick[aria-pressed=true]{color:var(--violet);border-color:#9d78df;background:#f2ebff}
    .nvda-roll .roll-pick[disabled]{opacity:.45;cursor:default}
    .nvda-roll .roll-caption{max-width:1000px}
    @media(max-width:620px){.nvda-roll canvas{height:242px}.nvda-roll .roll-chart-panel{padding:8px}.nvda-roll .roll-settings{grid-template-columns:repeat(2,minmax(0,1fr))}.nvda-roll .roll-table td,.nvda-roll .roll-table th{padding:6px}}
  `;

  function configure() {
    const state = api.read();
    if (!state?.scenario) return null;
    const side = get('side').value;
    const quoted = get('basis').value === 'quote';
    const expiries = quoted ? state.expiries : (state.rollExpiries ?? state.expiries);
    const spot = quoted ? state.marketSpot : state.scenario.spot;
    const d = quoted ? 0 : state.scenario.days;
    const target = field('target') / 100;
    const distance = field('distance') / 100;
    const longest = field('longest');
    const cash = field('cash');
    const shares = field('shares');
    const fee = field('fee');
    const strikeBound = field('strike-bound');
    const basisCost = field('stock-cost');
    if (!(spot > 0) || !finite(d) || !finite(target) || target < 0 || target > 1
      || !finite(distance) || distance < 0 || distance > 1 || !Number.isInteger(longest) || longest < 1 || longest > 12
      || !finite(fee) || fee < 0 || (side === 'P' && (!finite(cash) || cash < 0)) ||
      (side === 'C' && (!Number.isInteger(shares) || shares < 0))) return null;
    return { state, side, quoted, expiries, spot, d, target, distance, longest, cash, shares, fee,
      strikeBound, basisCost };
  }

  function previousLeg(config) {
    const target = field('target') / 100;
    const sold = field('sold');
    const mark = field('mark');
    if (!(sold > 0) || !finite(target) || target < 0 || target > 1) return null;
    const threshold = sold * (1 - target);
    if (!finite(mark) || mark < 0) return { threshold, sold, target };
    const captured = (sold - mark) / sold;
    const fee = config?.fee ?? (finite(field('fee')) ? field('fee') : 0);
    const estimatedNet = (sold - mark) * shareMultiplier - 2 * fee;
    const reached = mark <= threshold + 1e-9;
    return { threshold, sold, target, mark, captured, estimatedNet, reached, fee };
  }

  function updateTarget(config) {
    const leg = previousLeg(config);
    const note = get('target-result');
    if (!leg) {
      note.textContent = 'Enter your sell premium to calculate the buyback target.';
      return;
    }
    const { mathUSD, mathNumber } = api;
    const trigger = 'Buyback target ' + mathButton(perShare(leg.threshold), 'Buyback target per share',
      'Target price = sell premium × (1 − capture target)',
      [mathUSD(leg.sold) + ' × (1 − ' + mathNumber(leg.target * 100) + '%) = ' + mathUSD(leg.threshold)]) + ' per share.';
    if (leg.mark === undefined) {
      note.innerHTML = trigger + ' Enter the current buyback mark to compare.';
      return;
    }
    const captured = mathButton(api.formatPercent(leg.captured * 100), 'Gross premium captured',
      'Captured (%) = (sell premium − buyback mark) ÷ sell premium × 100',
      ['(' + mathUSD(leg.sold) + ' − ' + mathUSD(leg.mark) + ') ÷ ' + mathUSD(leg.sold) +
        ' × 100 = ' + mathNumber(leg.captured * 100) + '%']);
    const pnl = mathButton(usd(leg.estimatedNet), 'Estimated close P&L per contract',
      'Net P&L = (sell premium − buyback mark) × 100 − 2 × fee per side',
      ['(' + mathUSD(leg.sold) + ' − ' + mathUSD(leg.mark) + ') × 100 − 2 × ' + mathUSD(leg.fee) +
        ' = ' + mathUSD(leg.estimatedNet)]);
    note.innerHTML = trigger + ' Captured ' + captured + ' gross. '
      + (leg.reached ? 'Target reached at this mark.' : 'Mark is above target.')
      + ' Estimated close P&L ' + pnl + ' per contract after entered fees.';
  }

  function calculate(config) {
    const { side, quoted, expiries, d, longest, cash, shares, spot, distance, strikeBound, basisCost, target, fee } = config;
    const settledShares = Math.floor(shares / shareMultiplier);
    const unique = new Set();
    const candidates = [];
    for (const exp of expiries ?? []) {
      if (!exp.date || exp.month > longest || unique.has(exp.date)) continue;
      unique.add(exp.date);
      if (finite(exp.offsetDays) && exp.offsetDays <= d) continue;
      const strikes = api.strikes({ expiry: exp.date, side, spot });
      for (const entry of strikes ?? []) {
        const strike = typeof entry === 'number' ? entry : entry.strike;
        if (!(strike > 0)) continue;
        const width = side === 'P' ? (spot - strike) / spot : (strike - spot) / spot;
        if (width + 1e-9 < distance) continue;
        if (finite(strikeBound) && strikeBound > 0 && (side === 'P' ? strike > strikeBound : strike < strikeBound)) continue;
        const count = side === 'P' ? Math.floor(cash / (shareMultiplier * strike)) : settledShares;
        if (count < 1) continue;
        const scenario = quoted ? null : config.state.scenario;
        const cell = api.cell({ expiry: exp.date, strike, side, scenario, allowSynthetic:false });
        if (!cell) continue;
        const left = finite(cell.daysToExpiry) ? cell.daysToExpiry : exp.offsetDays - d;
        const premium = quoted ? cell.market : cell.model;
        if (!finite(premium) || premium <= 0 || !finite(left) || left <= 0) continue;
        const exposure = (side === 'P' ? strike : spot) * shareMultiplier;
        const basis = side === 'P' ? strike : basisCost;
        const assignment = side === 'P' ? strike - premium : strike + premium;
        const breakEven = finite(basis) && basis > 0 ? basis - premium : null;
        const year = 365 / left;
        const termReturn = premium * shareMultiplier / exposure;
        const annualized = termReturn * year;
        const buybackTarget = premium * (1 - target);
        const atTargetNet = premium * target * shareMultiplier - 2 * fee;
        const group = left <= 30 ? 0 : left <= 60 ? 1 : left <= 90 ? 2 : 3;
        const valueMode = quoted ? 'quote' : 'model';
        const id = exp.date + ':' + strike;
        const roll = { takeProfitPercent: target * 100, buybackTarget, feePerSide: fee, contracts: count };
        const pick = {
          ...cell, side, expiry: exp.date, strike, price: premium, valueMode, month: exp.month, daysToExpiry: left, roll,
          remarks: 'Rollover candidate · TP ' + api.formatPercent(target * 100)
        };
        candidates.push({ id, month: exp.month, expiry: exp.date, strike, side, width, left, group, premium, exposure, count,
          termReturn, annualized, buybackTarget, atTargetNet, assignment, breakEven, pick });
        if (candidates.length >= maximumCandidates) return candidates;
      }
    }
    return candidates;
  }

  function efficient(candidates) {
    const walk = [...candidates].sort((a,b) => b.width - a.width || b.annualized - a.annualized);
    let highest = -1;
    const edge = [];
    for (const candidate of walk) {
      if (candidate.annualized <= highest + 1e-9) continue;
      edge.push(candidate);
      highest = candidate.annualized;
    }
    return edge.reverse();
  }

  function paintChart() {
    const canvas = get('chart');
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr,dpr);
    const width = rect.width;
    const height = rect.height;
    const left = 51, right = 20, top = 21, bottom = 40;
    const span = Math.max(1, width - left - right);
    const tall = Math.max(1, height - top - bottom);
    plotted = [];
    if (!model.length) {
      ctx.fillStyle = '#59566d';
      ctx.font = '12px system-ui';
      ctx.fillText('Eligible contracts will appear here.', 8, 22);
      return;
    }
    const xMax = Math.max(.05, Math.ceil(Math.max(...model.map(a => a.width)) * 20) / 20);
    const yMax = Math.max(.05, Math.ceil(Math.max(...model.map(a => a.annualized)) * 20) / 20);
    const xp = value => left + value / xMax * span;
    const yp = value => top + tall - value / yMax * tall;
    ctx.font = '11px system-ui';
    ctx.strokeStyle = '#e6e2ed';
    ctx.fillStyle = '#59566d';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const yy = yp(yMax * i / 4);
      const xx = xp(xMax * i / 4);
      ctx.beginPath();
      ctx.moveTo(left,yy);
      ctx.lineTo(left + span,yy);
      ctx.moveTo(xx,top);
      ctx.lineTo(xx,top + tall);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(api.formatPercent(yMax * i / 4 * 100),left - 6,yy);
      ctx.textAlign = 'center';
      ctx.fillText(api.formatPercent(xMax * i / 4 * 100),xx,top + tall + 11);
    }
    ctx.textAlign = 'left';
    ctx.fillText('Annualized gross premium yield', left, 8);
    ctx.textAlign = 'center';
    ctx.fillText('Out-of-the-money strike distance', left + span / 2, height - 8);
    if (frontier.length > 1) {
      ctx.setLineDash([4,3]);
      ctx.strokeStyle = '#171527';
      ctx.lineWidth = 1;
      ctx.beginPath();
      frontier.forEach((candidate, i) => ctx[i ? 'lineTo' : 'moveTo'](xp(candidate.width),yp(candidate.annualized)));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const candidate of model) {
      const x = xp(candidate.width);
      const y = yp(candidate.annualized);
      ctx.globalAlpha = .78;
      ctx.fillStyle = colors[candidate.group];
      ctx.beginPath();
      ctx.arc(x,y,3.7,0,Math.PI * 2);
      ctx.fill();
      plotted.push({ x, y, candidate });
    }
    ctx.globalAlpha = 1;
    const selected = plotted.find(point => point.candidate.id === activePoint);
    if (selected) {
      ctx.strokeStyle = '#171527';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(selected.x,selected.y,6.7,0,Math.PI * 2);
      ctx.stroke();
    }
  }

  function scheduleChart() {
    if (!drawingFrame) drawingFrame = requestAnimationFrame(() => {
      drawingFrame = 0;
      paintChart();
    });
  }

  function describePoint(candidate) {
    if (!candidate) return 'Select a chart point to locate its contract in the table.';
    return formattedDate(candidate.expiry) + ' · Strike ' + api.formatStrike(candidate.strike) +
      ' · ' + candidate.left + ' days · ' + api.formatPercent(candidate.width * 100) +
      ' from spot · ' + api.formatPercent(candidate.annualized * 100) + ' annualized gross premium yield.';
  }

  function sortCandidates() {
    const sorted = [...model];
    const sort = get('sort').value;
    const byExpiry = (a,b) => a.expiry.localeCompare(b.expiry) || a.width - b.width;
    if (sort === 'yield') sorted.sort((a,b) => b.annualized - a.annualized || byExpiry(a,b));
    else if (sort === 'distance') sorted.sort((a,b) => b.width - a.width || byExpiry(a,b));
    else if (sort === 'credit') sorted.sort((a,b) => b.premium - a.premium || byExpiry(a,b));
    else sorted.sort(byExpiry);
    return sorted;
  }

  function capture() {
    if (!model.length || !currentConfig) return null;
    const config = currentConfig;
    const name = config.side === 'P' ? 'Cash-secured put' : 'Covered call';
    const title = name + ' rollover comparison';
    const referenceSpot = config.spot;
    const sorted = sortCandidates();
    const picked = candidate => Boolean(api.isPicked?.(candidate.pick));
    const headers = ['Selection', 'US expiry', 'Strike', 'OTM', 'Sell / share', 'Buyback target',
      'Net at target / lot', 'Annualized gross', config.side === 'P' ? 'Cash collateral / lot' : 'Shares at spot / lot',
      'Max lots', config.side === 'P' ? 'Net buy if assigned' : 'Gross sale + premium', 'Gross breakeven'];
    const rows = sorted.map(c => [picked(c) ? 'Picked' : '', formattedDate(c.expiry) + ' · ' + c.left + 'd',
      api.formatStrike(c.strike), api.formatPercent(c.width * 100), api.formatPrice(c.premium), perShare(c.buybackTarget),
      usd(c.atTargetNet), api.formatPercent(c.annualized * 100) + ' annualized / ' + api.formatPercent(c.termReturn * 100) + ' term',
      usd(c.exposure), number.format(c.count), perShare(c.assignment), c.breakEven === null ? '—' : perShare(c.breakEven)]
      .map(text => ({text, selected: picked(c)})));
    const scenario = config.quoted ? { ...config.state.scenario, spot: config.spot, days: 0, iv: 0, mode:'shift' } : config.state.scenario;
    const basis = (config.quoted ? 'Imported quote midpoints' : 'Theoretical model')
      + ' · TP ' + api.formatPercent(config.target * 100) + ' · Min OTM '
      + api.formatPercent(config.distance * 100) + ' · Up to ' + config.longest + 'M';
    const tables = [{title,headers,rows,strikeColumn:2}];
    const leg = previousLeg(config);
    if (leg) tables.push({
      title:'Existing short leg',
      headers:['Original sell / share','Buyback mark / share','Target premium capture','Target buyback / share','Captured gross','Est. close after fees / lot','Target state'],
      rows:[[perShare(leg.sold),finite(leg.mark) ? perShare(leg.mark) : '—',api.formatPercent(leg.target * 100),
        perShare(leg.threshold), finite(leg.captured) ? api.formatPercent(leg.captured * 100) : '—',
        finite(leg.estimatedNet) ? usd(leg.estimatedNet) : '—',
        leg.mark === undefined ? 'Buyback mark needed' : leg.reached ? 'Target reached at this mark' : 'Mark is above target']],
      strikeColumn:0
    });
    return {view:'rollover',title,referenceSpot,scenario,basis,
      quoteDate: config.state.quoteDate ?? sorted[0].pick.quoteDate,
      reportDate: config.quoted ? config.state.quoteDate : config.state.valuationDate,
      remarks: get('save-remarks').value, tables,
      picks: sorted.filter(picked).map(c => c.pick)};
  }

  function renderRows(config) {
    const sorted = sortCandidates();
    const title = config.side === 'P' ? 'Cash collateral' : 'Shares at spot';
    get('exposure-heading').textContent = title + ' / lot';
    get('assignment-heading').textContent = config.side === 'P' ? 'Net buy if assigned' : 'Gross sale + premium';
    get('rows').innerHTML = sorted.map(candidate => {
      const selected = api.isPicked?.(candidate.pick) ?? false;
      const { mathUSD, mathNumber } = api;
      const put = config.side === 'P';
      const { left, strike, premium, width, buybackTarget, atTargetNet, exposure, count,
        termReturn, annualized, assignment, breakEven } = candidate;
      const spot = config.spot;
      const fee = config.fee;
      const strikeOrSpot = put ? strike : spot;
      const basis = put ? strike : config.basisCost;
      const premiumYield = mathButton(api.formatPercent(termReturn * 100), 'Gross premium yield over the term',
        'Term yield (%) = premium per share × 100 shares ÷ value per lot × 100',
        [mathUSD(premium) + ' × 100 ÷ ' + mathUSD(exposure) + ' × 100 = ' + mathNumber(termReturn * 100) + '%']);
      const annualizedYield = mathButton(api.formatPercent(annualized * 100), 'Annualized gross premium yield',
        'Annualized yield (%) = term yield (%) × 365 ÷ calendar days to expiry',
        [mathNumber(termReturn * 100) + '% × 365 ÷ ' + left + ' = ' + mathNumber(annualized * 100) + '%'],
        'Linear annualization before fees. This is a premium yield based on the selected inputs.');
      return '<tr data-roll-row="' + esc(candidate.id) + '"' + (candidate.id === activePoint ? ' class="roll-active"' : '') + '>' +
        '<td><button type="button" class="roll-pick" data-roll-pick="' + esc(candidate.id) + '" aria-pressed="' + selected + '"' +
        (api.pick ? '' : ' disabled') + '>' + (selected ? 'Picked' : 'Pick') + '</button></td>' +
        '<td>' + esc(formattedDate(candidate.expiry)) + '<small>' + candidate.month + 'M target · ' +
        mathButton(left + 'd', 'Calendar days to expiry', 'Days = US expiry date − valuation date', [
          candidate.expiry + ' − ' + (config.quoted ? config.state.quoteDate : config.state.valuationDate) + ' = ' + left + ' days'
        ]) + '</small></td>' +
        '<td>' + mathButton(api.formatStrike(strike), 'Listed strike', 'Strike = selected option contract strike',
          [mathUSD(strike) + ' per share · US expiry ' + candidate.expiry]) + '</td>' +
        '<td>' + mathButton(api.formatPercent(width * 100), 'Distance out of the money',
          put ? 'OTM (%) = (spot − strike) ÷ spot × 100' : 'OTM (%) = (strike − spot) ÷ spot × 100',
          ['(' + mathUSD(put ? spot : strike) + ' − ' + mathUSD(put ? strike : spot) + ') ÷ ' +
            mathUSD(spot) + ' × 100 = ' + mathNumber(width * 100) + '%']) + '</td>' +
        '<td>' + mathButton(api.formatPrice(premium), ...api.priceDetails(candidate.pick,config.quoted)) + '</td>' +
        '<td>' + mathButton(perShare(buybackTarget), 'Buyback target per share', 'Target = sell premium × (1 − capture target)',
          [mathUSD(premium) + ' × (1 − ' + mathNumber(config.target * 100) + '%) = ' + mathUSD(buybackTarget)]) + '</td>' +
        '<td>' + mathButton(usd(atTargetNet), 'Net P&L at target per contract',
          'P&L = sell premium × capture target × 100 shares − 2 × fee per side',
          [mathUSD(premium) + ' × ' + mathNumber(config.target * 100) + '% × 100 − 2 × ' + mathUSD(fee) +
            ' = ' + mathUSD(atTargetNet)]) + '</td>' +
        '<td>' + annualizedYield + '<small>' + premiumYield + ' over term</small></td>' +
        '<td>' + mathButton(usd(exposure), title + ' per lot',
          (put ? 'Collateral = strike' : 'Share value = spot') + ' × 100 shares',
          [mathUSD(strikeOrSpot) + ' × 100 = ' + mathUSD(exposure)]) + '</td>' +
        '<td>' + mathButton(number.format(count), 'Maximum whole contracts',
          put ? 'Contracts = floor(available cash ÷ collateral per lot)' : 'Contracts = floor(available shares ÷ 100)',
          [put ? 'floor(' + mathUSD(config.cash) + ' ÷ ' + mathUSD(exposure) + ') = ' + count
            : 'floor(' + number.format(config.shares) + ' ÷ 100) = ' + count]) + '</td>' +
        '<td>' + mathButton(perShare(assignment), put ? 'Net purchase price if assigned' : 'Gross sale proceeds per share',
          put ? 'Net purchase price = strike − premium' : 'Gross sale proceeds = strike + premium',
          [mathUSD(strike) + (put ? ' − ' : ' + ') + mathUSD(premium) + ' = ' + mathUSD(assignment)],
          'Before fees.') + '</td>' +
        '<td>' + (breakEven === null ? '—' : mathButton(perShare(breakEven), 'Gross breakeven',
          (put ? 'Breakeven = strike' : 'Breakeven = share cost') + ' − premium',
          [mathUSD(basis) + ' − ' + mathUSD(premium) + ' = ' + mathUSD(breakEven)], 'Before fees.')) + '</td>' +
        '</tr>';
    }).join('');
  }

  function render() {
    if (!root || !viewed) return;
    const side = get('side').value;
    get('cash-label').hidden = side !== 'P';
    get('shares-label').hidden = side !== 'C';
    get('stock-cost-label').hidden = side !== 'C';
    get('strike-bound-label').textContent = side === 'P' ? 'Maximum buy strike (USD)' : 'Minimum sale strike (USD)';
    const config = configure();
    updateTarget(config);
    if (!config) {
      lastSignature = '';
      chartSignature = '';
      currentConfig = null;
      model = [];
      frontier = [];
      get('status').textContent = 'Enter valid scenario and comparison inputs.';
      get('table-wrap').hidden = true;
      get('save').disabled = true;
      get('selection').textContent = describePoint(null);
      scheduleChart();
      return;
    }
    currentConfig = config;
    const {state, quoted, spot, expiries} = config;
    const signature = JSON.stringify([
      config.side, quoted, config.longest, config.cash, config.shares, config.distance, config.strikeBound, config.basisCost,
      config.target, config.fee, state.revision, state.basis, spot, expiries,
      quoted ? [state.scenario.rate,state.scenario.dividend] : state.scenario
    ]);
    const sort = get('sort').value;
    const rowsSignature = signature + ':' + sort;
    if (lastSignature === rowsSignature) return;
    lastSignature = rowsSignature;
    if (chartSignature !== signature) {
      chartSignature = signature;
      model = calculate(config);
      frontier = efficient(model);
      activePoint = null;
      get('selection').textContent = describePoint(null);
      scheduleChart();
    }
    get('table-wrap').hidden = model.length === 0;
    get('save').disabled = model.length === 0;
    get('status').textContent = model.length > 0
      ? number.format(model.length) + ' eligible contracts · Spot ' + api.formatStrike(spot)
        + ' · ' + (quoted ? 'Imported quote midpoints at the snapshot' : 'Theoretical scenario prices')
      : quoted
        ? 'No imported two-sided midpoints meet your filters. Load a Cboe CSV or use theoretical scenario prices.'
        : 'No listed contracts meet the selected capital, strike and expiry filters.';
    if (model.length) renderRows(config);
  }

  function refreshPicks() {
    if (!currentConfig || !model.length || !api.isPicked) return;
    const byId = new Map(model.map(candidate => [candidate.id,candidate]));
    for (const button of get('rows').querySelectorAll('[data-roll-pick]')) {
      const candidate = byId.get(button.dataset.rollPick);
      const selected = candidate && api.isPicked(candidate.pick);
      button.setAttribute('aria-pressed',String(Boolean(selected)));
      button.textContent = selected ? 'Picked' : 'Pick';
    }
  }

  function scheduleRender() {
    if (!controlsFrame) controlsFrame = requestAnimationFrame(() => {
      controlsFrame = 0;
      render();
    });
  }

  function pointAt(event) {
    const canvas = get('chart');
    const bounds = canvas.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    let match = null;
    let distance = 12 ** 2;
    for (const point of plotted) {
      const delta = (point.x - x) ** 2 + (point.y - y) ** 2;
      if (delta < distance) { match = point.candidate; distance = delta; }
    }
    return match;
  }

  function selectPoint(candidate) {
    if (!candidate || !currentConfig) return;
    activePoint = candidate.id;
    get('selection').textContent = describePoint(candidate);
    renderRows(currentConfig);
    const row = Array.from(get('rows').rows).find(item => item.dataset.rollRow === candidate.id);
    if (row) {
      const clip = get('table-wrap');
      const offset = row.getBoundingClientRect().top - clip.getBoundingClientRect().top;
      clip.scrollTop += offset - 42;
    }
    scheduleChart();
  }

  function mount(container, services) {
    root = container;
    api = services;
    root.classList.add('nvda-roll','panel');
    if (!root.getAttribute('aria-labelledby')) root.setAttribute('aria-labelledby','nvda-roll-title');
    root.innerHTML = `
      <style>${styles}</style>
      <h2 id="nvda-roll-title">Compare the next short option</h2>
      <p class="roll-intro"><strong>Choose acceptable assignment terms first.</strong> For a cash-secured put, set the highest strike you would pay for NVDA. For a covered call, set the lowest strike at which you would deliver shares you own.</p>
      <div class="roll-settings">
        <label for="nvda-roll-side">Next short leg<select id="nvda-roll-side"><option value="P">Cash-secured put</option><option value="C">Covered call</option></select></label>
        <label for="nvda-roll-basis">Premium basis<select id="nvda-roll-basis"><option value="model">Theoretical scenario</option><option value="quote">Imported midpoint</option></select></label>
        <label for="nvda-roll-target">Take profit (% of credit)<input id="nvda-roll-target" type="number" min="0" max="100" step="1" value="50"></label>
        <label for="nvda-roll-distance">Minimum OTM distance (%)<input id="nvda-roll-distance" type="number" min="0" max="100" step=".5" value="5"></label>
        <label for="nvda-roll-strike-bound"><span id="nvda-roll-strike-bound-label">Maximum buy strike (USD)</span><input id="nvda-roll-strike-bound" type="number" min=".01" step=".01" placeholder="Optional"></label>
        <label for="nvda-roll-longest">Furthest month to compare<select id="nvda-roll-longest">${Array.from({length:12},(_,index) => '<option value="' + (index + 1) + '"' + (index === 2 ? ' selected' : '') + '>' + (index + 1) + 'M</option>').join('')}</select></label>
        <label id="nvda-roll-cash-label" for="nvda-roll-cash">Available cash (USD)<input id="nvda-roll-cash" type="number" min="0" step="100" value="20000"></label>
        <label id="nvda-roll-shares-label" for="nvda-roll-shares" hidden>Available shares<input id="nvda-roll-shares" type="number" min="0" step="1" value="100"></label>
        <label id="nvda-roll-stock-cost-label" for="nvda-roll-stock-cost" hidden>Share cost basis (USD)<input id="nvda-roll-stock-cost" type="number" min=".01" step=".01" placeholder="Optional"></label>
        <label for="nvda-roll-fee">Fee per contract per side (USD)<input id="nvda-roll-fee" type="number" min="0" step=".01" value="0"></label>
      </div>
      <div class="roll-target">
        <h3>Check your existing short leg</h3>
        <div class="roll-settings">
          <label for="nvda-roll-sold">Original sell premium per share (USD)<input id="nvda-roll-sold" type="number" min=".01" step=".01" placeholder="e.g. 2.00"></label>
          <label for="nvda-roll-mark">Current buyback mark per share (USD)<input id="nvda-roll-mark" type="number" min="0" step=".01" placeholder="e.g. 1.00"></label>
        </div>
        <p id="nvda-roll-target-result" class="roll-target-result" aria-live="polite"></p>
      </div>
      <figure class="roll-chart-panel">
        <h3>Premium yield versus strike distance</h3>
        <p class="roll-note"><strong>The frontier shows the trade-off.</strong> Each dot is an eligible contract. The line connects contracts for which no other candidate has both more strike room and as much premium yield, or more premium yield and as much room.</p>
        <canvas id="nvda-roll-chart" role="img" aria-label="Scatter plot of annualized gross option premium yield against out-of-the-money strike distance. The candidate table provides an accessible view."></canvas>
        <div class="roll-legend">${groups.map((label,i) => '<span><i style="background:' + colors[i] + '"></i>' + label + '</span>').join('')}<span><b></b> Frontier</span></div>
        <figcaption id="nvda-roll-selection" class="roll-chart-selection">Select a chart point to locate its contract in the table.</figcaption>
      </figure>
      <div class="roll-results-head">
        <p id="nvda-roll-status" class="roll-note" role="status"></p>
        <label class="roll-sort" for="nvda-roll-sort">Sort candidates<select id="nvda-roll-sort"><option value="expiry">Nearest expiry</option><option value="yield">Highest annualized gross yield</option><option value="distance">Furthest out of the money</option><option value="credit">Highest premium</option></select></label>
      </div>
      <div id="nvda-roll-table-wrap" class="roll-table-wrap" role="region" aria-label="Short option comparison" tabindex="0" hidden>
        <table class="roll-table">
          <thead><tr><th scope="col">Pick</th><th scope="col">US expiry</th><th scope="col">Strike</th><th scope="col">OTM</th>
          <th scope="col">Sell / share</th><th scope="col">Buyback target</th><th scope="col">Net at target / lot</th><th scope="col">Annualized gross</th>
          <th id="nvda-roll-exposure-heading" scope="col">Exposure / lot</th><th scope="col">Max lots</th>
          <th id="nvda-roll-assignment-heading" scope="col">If assigned</th><th scope="col">Gross breakeven</th></tr></thead>
          <tbody id="nvda-roll-rows"></tbody>
        </table>
      </div>
      <div class="roll-save" id="nvda-roll-save-controls" hidden>
        <label for="nvda-roll-save-remarks">Table remarks<input id="nvda-roll-save-remarks" type="text" maxlength="600" placeholder="E.g. Prefer 1M, buy only at $130 or less"></label>
        <button id="nvda-roll-save" type="button" disabled>Save rollover table</button>
      </div>
      <p id="nvda-roll-save-status" class="roll-save-status" role="status"></p>
      <p class="roll-note roll-caption"><strong>The target is based on the option premium.</strong> A 50% target on a $2 sell premium means a $1 buyback before fees. After an unassigned expiry, a put releases the reserved cash and a covered call leaves the shares in your account. An assigned put uses cash to buy shares. An assigned call delivers shares for cash. Confirm what is available after closing or expiry before sizing the fresh leg.</p>
      <p class="roll-note roll-caption"><strong>Gross yield is a comparison at expiry.</strong> It is premium divided by the cash secured at the put strike, or the shares valued at spot for a covered call, annualized using actual calendar days. The calculation excludes fees, stock P&amp;L and repeat trades. Buyback targets display to cents. Strike distance describes price room. American-style equity options can be assigned before expiry. <a href="https://www.optionseducation.org/referencelibrary/faq/options-assignment">OIC assignment reference</a></p>`;
    root.addEventListener('input',scheduleRender);
    root.addEventListener('change',scheduleRender);
    get('chart').addEventListener('pointermove', event => {
      const candidate = pointAt(event);
      get('selection').textContent = describePoint(candidate);
    });
    get('chart').addEventListener('pointerleave', () => {
      get('selection').textContent = describePoint(model.find(candidate => candidate.id === activePoint));
    });
    get('chart').addEventListener('click', event => selectPoint(pointAt(event)));
    get('rows').addEventListener('click', event => {
      const button = event.target.closest('[data-roll-pick]');
      if (!button || !api.pick) return;
      const candidate = model.find(item => item.id === button.dataset.rollPick);
      if (!candidate) return;
      const selected = api.pick(candidate.pick);
      button.setAttribute('aria-pressed',String(Boolean(selected)));
      button.textContent = selected ? 'Picked' : 'Pick';
    });
    get('save-controls').hidden = !api.saveTable;
    get('save').addEventListener('click', () => {
      const snapshot = capture();
      if (snapshot && api.saveTable?.(snapshot) !== false) {
        get('save-status').textContent = 'Saved rollover table to the table archive.';
        get('save-remarks').value = '';
      }
    });
    if (window.ResizeObserver) new ResizeObserver(scheduleChart).observe(get('chart'));
    if (window.IntersectionObserver) {
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        viewed = true;
        render();
      }, {rootMargin:'300px'});
      observer.observe(root);
    } else {
      viewed = true;
      render();
    }
  }

  window.NvdaRollLadder = { mount, render, capture, refreshPicks };
})();
