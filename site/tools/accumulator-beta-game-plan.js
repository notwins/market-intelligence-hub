(() => {
  'use strict';

  const plan = document.getElementById('nvda-game-plan');
  if (!plan) return;

  // Each node adds one decision to its parent. Prices are illustrative checkpoints.
  const steps = {
    '': [150, 'Start with the first JPM SN', 'Compare the guarantee and KO before requesting terms. The first planning lot is USD 50,000, with an illustrative USD 142 buy strike.', 'Confirm sizing, dates, maximum purchase commitment and available USD funding.'],
    A: [160, 'First knock-out confirmed', 'Reconcile the first delivery and cash release, then compare a second JPM SN at a USD 152 planning strike.', 'A new quote uses its own reference price, guarantee and KO. Roll only after checking settlement and total exposure.'],
    B: [150, 'NVDA stays around the entry price', 'Keep the first note funded and check the next fixing. A normal note can continue buying shares even when spot is above strike.', 'Cash earmarked for remaining purchases is still committed.'],
    C: [142, 'NVDA falls to the first buy strike', 'Pause new exposure and check whether you can fund the first note through its full term.', 'A further fall can leave you committed to buying above market. Check the actual note terms and any multiplier.'],
    D: [160, 'Early rally during the guarantee', 'Ask for the issuer’s KO notice and the quantity still due under the guarantee.', 'Price on its own does not establish the contractual event, the number of shares due or the cash release date.'],

    AA: [170, 'Second knock-out confirmed', 'Review the two lots received, then request a third JPM SN indication against the USD 163 planning strike.', 'A third USD 50,000 planning lot needs its own funding and concentration check.'],
    AB: [160, 'Second note stays open', 'Keep the cash reserved. Track the second note’s fixing, delivery and next review date.', 'Current shares and shares still due both count towards NVDA exposure.'],
    AC: [160, 'Hold the first lot and skip the roll', 'Keep the delivered shares if the NVDA position fits your allocation. Retain the released cash.', 'The shares still participate in the full move in NVDA.'],
    AD: [160, 'Trim after the first knock-out', 'Compare selling some settled shares at the available bid with holding the rest.', 'Confirm settled, unpledged shares and the executable bid before sizing a sale.'],

    AAA: [180, 'Third knock-out confirmed', 'Compare four choices after the third KO: quote a decumulator, sell at spot, price a fourth accumulator, or hold.', 'Three confirmed KOs are the plan’s condition for considering a decumulator. Check how many shares actually settled and are free to deliver.'],
    AAB: [170, 'Third note stays open', 'Keep the third lot funded and reconcile scheduled deliveries before choosing another trade.', 'Reaching the next price checkpoint does not automatically end the third note.'],
    AAC: [163, 'Third note falls back to strike', 'Pause new trades and review the cash needed if the third note runs to maturity.', 'A purchase at the strike can sit above a later market bid.'],
    AAD: [170, 'Stop rolling after two knock-outs', 'Hold or trim settled shares and keep unused cash until the next review.', 'Two confirmed KOs leave the planned decumulator checkpoint open.'],

    AAAA: [180, 'Request a decumulator quote', 'Use USD 190 as a target sell strike for comparison. Ask how much stock could be sold, when, and under which KO terms.', 'Confirm the maximum deliverable shares, any multiplier and any pledged stock. Compare against an immediate sale at the actual bid.'],
    AAAB: [180, 'Sell part of the settled stock', 'Compare an immediate partial sale with keeping the remaining shares as a core position.', 'USD 180 is the scenario spot. Real proceeds depend on the bid, filled shares and costs.'],
    AAAC: [180, 'Price a fourth JPM SN', 'Compare illustrative buy strikes of USD 171, USD 162 and USD 153, equal to 95%, 90% and 85% of spot.', 'Request new terms and check total exposure before rolling. These are target levels and issuer terms may differ.'],
    AAAD: [180, 'Hold shares and keep cash free', 'Maintain the settled position and revisit at the next price or portfolio trigger.', 'The stock can fall while you wait. Review the size of the position as part of total exposure.'],

    AAAAA: [190, 'NVDA rallies to the target sell strike', 'Compare shares actually sold under the decumulator with any remaining shares still exposed to NVDA.', 'A USD 190 stock print does not settle the entire position. If NVDA rises further, scheduled sales at USD 190 give up upside on the shares sold.'],
    AAAAB: [170, 'NVDA pulls back before planned sales finish', 'Check the downside KO, where applicable, and the delivery or cash settlement still due. Review the shares retained.', 'A drop can leave the stock position exposed and future sales depend on final terms.'],
    AAAAC: [180, 'The decumulator quote misses the target', 'Compare a smaller spot sale with holding. Request revised terms only if there is still a reason to sell over time.', 'Review sale strike, maximum obligation and liquidity together before considering a changed quote.'],
    AAABA: [190, 'Keep a core position after the partial sale', 'Review whether to sell another portion or leave the retained shares exposed to further upside.', 'A higher stock price does not change the proceeds of the shares already sold.'],
    AAABB: [170, 'Reassess the remaining shares after a pullback', 'Compare keeping the retained position with reducing it further against your allocation.', 'The partial sale reduced exposure. The remaining position still moves with NVDA.'],
    AAACA: [190, 'Fourth note faces a rally', 'Check the fourth contract’s own official KO and settlement. Compare keeping or selling delivered shares.', 'USD 190 is a price checkpoint. The actual fourth KO follows its quoted level and fixing dates.'],
    AAACB: [153, 'Fourth note falls to the lowest target buy strike', 'Check funding for all outstanding purchases and pause another roll.', 'The selected strike defines the purchase obligation. Spot can move further below it.'],
    AAACC: [180, 'Skip the fourth note if terms miss the target', 'Keep cash available and compare holding with a partial sale of existing shares.', 'An appealing strike alone leaves the tenor, KO and concentration questions open.'],
    AAADA: [190, 'Review a trim on the next rally', 'Compare selling some settled shares on the rally with retaining your full allocation.', 'Check bids and the target portfolio weight before setting the quantity.'],
    AAADB: [170, 'Review a trim on a pullback', 'Reassess the holding against the original investment case and total NVDA exposure.', 'An accumulator has no role in reducing existing share exposure.'],

    AABA: [180, 'Third KO arrives later', 'Reconcile the third delivery and cash release. Compare a spot sale, decumulator quote, fourth SN or hold.', 'The delay can change the number of shares delivered and the pricing available.'],
    AABB: [170, 'Third note runs to maturity', 'Compare a staged cash sale with holding the shares delivered over the term.', 'Use the actual maturity settlement and share inventory.'],
    AACA: [180, 'Third note rebounds', 'Review the official KO before counting a third completed cycle.', 'Use the issuer confirmation and check remaining funding.'],
    AADA: [180, 'Share exposure rises without a third note', 'Review a partial spot sale or retain the two lots.', 'The stock rally does not create a third KO when no third note was entered.'],

    ABA: [170, 'Second KO arrives later', 'Confirm the second KO, reconcile the shares and ask for a fresh third-note indication.', 'The later KO may change the number of shares received and the cash available for the next note.'],
    ABB: [160, 'Second note reaches maturity', 'Reconcile the full settlement, then choose whether to hold or trim any delivered shares.', 'A maturity is a different event from a confirmed knock-out.'],
    ABC: [152, 'Second note falls back to strike', 'Pause new risk and review the funding required for the second note through maturity.', 'Check cash reserves and whether any delivered shares are pledged.'],
    ABD: [160, 'Ask for an early-unwind price', 'Compare the executable unwind value and fees with keeping the note funded through its remaining term.', 'An exit can be unavailable, or the available quote can reflect a material loss.'],

    ABCA: [170, 'Second note rebounds', 'Check the actual KO level and fixing before considering a third note.', 'A higher checkpoint on the chart is insufficient to confirm a KO.'],
    ABCB: [142, 'Second note falls further', 'Reserve cash for all scheduled purchases and revisit the share exposure limit.', 'The original USD 152 planning strike is above the USD 142 scenario price.'],
    ABCC: [152, 'Keep funding the open note', 'Reconcile the next fixing and delivery before reviewing the position again.', 'Allow for the full outstanding commitment and a further fall in spot.'],
    ABCD: [152, 'Reduce risk by reviewing an unwind', 'Ask for a firm unwind value and compare it with holding the note plus selling only settled shares, if appropriate.', 'An unwind and a spot sale address different exposures. A share sale leaves the active note’s commitments in place.'],
    ABCDA: [152, 'Accept the unwind if the price warrants it', 'Check written execution and settlement details, then reconcile the residual shares and cash.', 'Only a completed unwind releases the corresponding future note obligations.'],
    ABCDB: [142, 'Keep funding if the unwind price is unattractive', 'Keep the funding reserved and consider reducing only settled shares if the allocation warrants it.', 'Selling settled shares leaves the remaining contractual purchases in place.'],
    ACA: [170, 'Review the first lot on a rally', 'Compare keeping the first lot with taking a partial spot exit.', 'Use the next executable bid and the position size to assess the trade-off.'],
    ADA: [150, 'Reassess after trimming and a pullback', 'Choose whether to retain the remaining shares or keep the proceeds in cash.', 'A pullback alone does not free any commitments still due.'],

    BA: [160, 'First note rallies after a delay', 'Check the official KO, then compare rolling into a second SN with holding the shares.', 'A later KO can deliver more shares and leave less cash for another note.'],
    BB: [150, 'First note runs to maturity', 'Reconcile the full delivery. Compare holding the stock with a partial spot sale.', 'Budget for the full scheduled commitment if the note stays open to maturity.'],
    BC: [142, 'Sideways trading turns into a fall', 'Make sure the first note remains fully funded and pause any additional commitment.', 'A near-strike price can still fall below the note’s purchase price.'],
    BAA: [170, 'Check the second note for KO if you rolled', 'After confirming the fresh note’s KO, review the shares and the cash before pricing a third note.', 'Any new result depends on the second note’s own terms.'],
    BBA: [160, 'Consider a spot trim after maturity', 'Compare selling some of the delivered stock with keeping the whole position.', 'Actual prices and quantities at execution determine proceeds.'],
    BCA: [150, 'Reassess after a rebound', 'Check the original KO level and obligations before deploying more capital.', 'The note can stay open after a bounce.'],

    CA: [150, 'NVDA rebounds toward the entry', 'Recheck whether the note remains open and keep funding reserved until confirmed.', 'A return to the entry price can remain below the KO.'],
    CB: [142, 'NVDA stays around the buy strike', 'Keep funding available and compare holding with requesting an early-unwind quote.', 'The issue remains active until an applicable termination event or completion.'],
    CC: [null, 'NVDA breaks below the buy strike', 'Stress the full remaining purchase commitment and consider a firm unwind price if reducing risk is a priority.', 'The below-strike stress case has no numeric price checkpoint.'],
    CAA: [160, 'Watch for a confirmed KO after the rebound', 'Reconcile residual cash and stock deliveries before deciding whether the allocation supports another SN.', 'A higher quote alone does not confirm KO.'],
    CBA: [142, 'Retain the contract to the next fixing', 'Keep the purchase funding reserved and update the position with actual deliveries.', 'Recheck the available USD cash and downside exposure.'],
    CCA: [null, 'Review a firm unwind before acting', 'Compare the executable quote with holding and separately trimming settled shares.', 'An early exit can lock in a loss and the issuer may offer no bid.'],

    DA: [160, 'Wait for guaranteed delivery', 'Check the guaranteed share quantity, the delivery date and the cash release date on the trade confirmation.', 'Only settled, unpledged shares can back a later sale.'],
    DB: [150, 'NVDA retreats while settlement is pending', 'Separate the confirmed note status from the mark-to-market on shares still due.', 'A lower price can reduce the value of the delivered shares even after a confirmed KO.'],
    DC: [160, 'KO remains unconfirmed', 'Keep funding reserved and wait for confirmation of the fixing and event status.', 'A price print before an eligible observation does not establish a KO.'],
    DAA: [170, 'Compare a second SN after settlement', 'Once cash and shares reconcile, request fresh terms or keep the position and cash as they are.', 'Reserve for the whole proposed obligation alongside the existing stock exposure.'],
    DBA: [142, 'Reassess the delivered shares near the buy strike', 'Compare holding the delivered stock with a partial sale after settlement.', 'Check actual cost and bid rather than equating the KO price to the sale price.'],
    DCA: [150, 'Continue with the original note if active', 'Keep reserves in place and continue to the next fixing.', 'The original terms govern purchases and delivery.']
  };

  const options = [
    [6, 1, 105, 'Lower KO barrier for the same tenor'],
    [6, 1, 110, 'One-month minimum purchase window'],
    [9, 1, 110, 'Longer term with a one-month minimum'],
    [9, 2, 110, 'Two-month minimum purchase window'],
    [12, 2, 110, 'Longer term at the same KO level'],
    [12, 2, 115, 'Higher KO barrier for the same tenor']
  ];

  const usd = price => '$' + price.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const tag = (name, content, className) => {
    const node = document.createElement(name);
    if (content != null) node.textContent = content;
    if (className) node.className = className;
    return node;
  };
  const get = part => plan.querySelector('[data-plan-' + part + ']');
  const children = code => Object.keys(steps).filter(key =>
    key.length === code.length + 1 && key.startsWith(code));
  const name = code => code || 'Setup';
  const buttons = new Map();
  const groups = new Map();
  const chart = get('chart');
  const hashBase = '#' + plan.id;
  let selected = '';

  function buttonFor(code, className) {
    const button = tag('button', null, className);
    button.type = 'button';
    button.dataset.planSelect = code;
    button.append(tag('span', name(code), 'gp-code'), tag('span', steps[code][1]));
    return button;
  }

  function buildTree(codes) {
    const list = tag('ul');
    for (const code of codes) {
      const node = tag('li');
      const button = buttonFor(code, 'gp-node');
      buttons.set(code, button);
      node.append(button);
      const branches = children(code);
      if (branches.length) {
        const group = buildTree(branches);
        group.id = 'gp-branches-' + (code || 'start');
        groups.set(code, group);
        button.setAttribute('aria-controls', group.id);
        node.append(group);
      }
      list.append(node);
    }
    return list;
  }

  function drawChart() {
    const width = chart.clientWidth;
    if (!width) return;
    const height = chart.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    chart.width = Math.round(width * ratio);
    chart.height = Math.round(height * ratio);
    const ctx = chart.getContext('2d');
    if (!ctx) return;
    ctx.scale(chart.width / width, chart.height / height);

    const checkpoints = [''];
    for (let i = 1; i <= selected.length; i++) checkpoints.push(selected.slice(0, i));
    const points = checkpoints.filter(code => steps[code][0] !== null);
    const values = points.map(code => steps[code][0]);
    const lower = Math.floor((Math.min(...values) - 5) / 10) * 10;
    const upper = Math.ceil((Math.max(...values) + 5) / 10) * 10;
    const left = 46;
    const right = width - 27;
    const top = 20;
    const bottom = height - 31;
    const x = index => points.length === 1 ? (left + right) / 2 : left + index * (right - left) / (points.length - 1);
    const y = value => bottom - (value - lower) * (bottom - top) / (upper - lower);
    const palette = getComputedStyle(chart);
    const colour = token => palette.getPropertyValue(token).trim();
    ctx.font = '600 12px ' + palette.fontFamily;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    for (let value = lower; value <= upper; value += 10) {
      ctx.strokeStyle = colour('--gp-line');
      ctx.fillStyle = colour('--gp-muted');
      ctx.beginPath();
      ctx.moveTo(left, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.fillText(usd(value), left - 8, y(value));
    }

    ctx.beginPath();
    ctx.strokeStyle = colour('--gp-violet');
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    values.forEach((value, index) => {
      if (index === 0) ctx.moveTo(x(index), y(value));
      else ctx.lineTo(x(index), y(value));
    });
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'center';
    points.forEach((code, index) => {
      const latest = index === points.length - 1;
      ctx.beginPath();
      ctx.fillStyle = colour('--gp-violet');
      ctx.arc(x(index), y(values[index]), latest ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(name(code), x(index), bottom + 17);
    });
    chart.setAttribute('aria-label', 'Illustrative NVDA price in USD per share. ' +
      points.map(code => name(code) + ' ' + usd(steps[code][0])).join(', ') + '.');
  }

  function showTimeline(path) {
    const rows = path.map(code => {
      const [price, title, action] = steps[code];
      const row = tag('tr');
      const point = tag('th', name(code));
      point.scope = 'row';
      row.append(point, tag('td', price === null ? 'Unpriced' : usd(price)),
        tag('td', title), tag('td', action));
      return row;
    });
    get('rows').replaceChildren(...rows);
  }

  function showChoices(code) {
    const next = children(code);
    const alternatives = code ? children(code.slice(0, -1)).filter(key => key !== code) : [];
    get('next').replaceChildren(...next.map(key => buttonFor(key, 'gp-option')));
    get('next-caption').textContent = next.length
      ? 'Choose the next event or action to extend this path.'
      : 'Review the decision check above or compare another choice at this point.';
    get('alternatives').hidden = alternatives.length === 0;
    get('siblings').replaceChildren(...alternatives.map(key => buttonFor(key, 'gp-option')));
  }

  function rallyCard(months, quotes, results) {
    const fmt = window.AccumulatorFormat;
    const card = tag('article', null, 'gp-rally-card');
    const title = months + '-month rally';
    const difference = results[0].profitCents - results[1].profitCents;
    const leader = difference >= 0 ? 0 : 1;
    const gap = Math.abs(difference) / 100;
    const verdict = difference === 0 ? 'Both notes have the same gain' :
      quotes[leader].ko + '% KO leads by ' + (gap < 1 ? fmt.price(gap) : fmt.money(gap));
    card.append(tag('h4', title), tag('p', verdict, 'gp-rally-verdict'));

    const table = tag('table');
    table.setAttribute('aria-label', title + ' at $180');
    const header = table.createTHead().insertRow();
    const metric = tag('th', 'At $180');
    metric.scope = 'col';
    header.append(metric);
    for (const quote of quotes) {
      const heading = tag('th', quote.ko + '% KO');
      heading.scope = 'col';
      heading.append(tag('small', quote.minimum + ' GM / ' + quote.months + 'M'));
      header.append(heading);
    }
    const body = table.createTBody();
    const metrics = [
      ['Gross gain', result => fmt.signedMoney(result.profitCents / 100)],
      ['Shares', result => fmt.shares(result.shares)],
      ['Purchase cost', result => fmt.money(result.costCents / 100)],
      ['Knock-outs', result => String(result.kos)]
    ];
    for (const [label, format] of metrics) {
      const row = body.insertRow();
      const key = tag('th', label);
      key.scope = 'row';
      row.append(key);
      results.forEach((result, i) => {
        const highlight = label === 'Gross gain' && difference !== 0 && i === leader;
        row.append(tag('td', format(result), highlight ? 'gp-leading-gain' : ''));
      });
    }
    card.append(table);
    return card;
  }

  function rallyWorkings(months, quotes, results) {
    const fmt = window.AccumulatorFormat;
    const wrap = tag('div', null, 'gp-table-wrap');
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', months + '-month trade workings');
    const table = tag('table');
    table.createCaption().textContent = months + '-month rally';
    const header = table.createTHead().insertRow();
    for (const label of ['Note', 'Entry close', 'Buy strike', 'KO barrier', 'KO fixing', 'Note funding', 'Shares', 'Purchase cost']) {
      const heading = tag('th', label);
      heading.scope = 'col';
      header.append(heading);
    }
    const body = table.createTBody();
    results.forEach((result, i) => result.legs.forEach((leg, index) => {
      const row = body.insertRow();
      const note = tag('th', quotes[i].ko + '% KO · ' + (index + 1));
      note.scope = 'row';
      const fixing = leg.koDay === null ? 'Open at horizon' : 'Day ' + leg.koDay + ' · ' + fmt.price(leg.fixing);
      row.append(note, tag('td', 'Day ' + leg.entryDay + ' · ' + fmt.price(leg.entry)),
        tag('td', fmt.price(leg.strike)), tag('td', fmt.price(leg.barrier)), tag('td', fixing),
        tag('td', fmt.money(leg.payment)), tag('td', fmt.shares(leg.shares)), tag('td', fmt.price(leg.costCents / 100)));
    }));
    wrap.append(table);
    return wrap;
  }

  function showRally() {
    const ids = ['sn-12-120-3', 'sn-12-105-2'];
    const quotes = ids.map(id => Accumulator.quotes.find(quote => quote.id === id));
    const available = quotes.every(quote => Number.isFinite(quote?.strike) && quote.strike > 0);
    get('rally-workings').hidden = !available;
    const timing = plan.querySelector('input[name="gp-roll-timing"]:checked').value;
    get('rally-timing').textContent = timing === 'ko'
      ? 'Each roll assumes fresh funding and the same quoted percentages at the KO close. The next note starts observing on the following trading day.'
      : 'After a KO, the next note waits for the next $160 or $170 checkpoint. Each roll assumes fresh funding and the same quoted percentages at that close.';
    if (!available) {
      get('rally-pricing').textContent = 'The JPM SN grid needs both 12-month strikes to compare these trades.';
      get('rally-results').replaceChildren();
      get('rally-legs').replaceChildren();
      return;
    }
    const checkpoints = ['', 'A', 'AA', 'AAA'].map(code => steps[code][0]);
    const targetLot = 50000;
    const quotedTerms = quotes.map(quote => {
      const terms = window.AccumulatorModel.terms(quote, checkpoints[0], targetLot);
      return quote.ko + '% KO buys at ' + window.AccumulatorFormat.price(terms.strike) +
        ' (' + quote.strike.toFixed(2) + '% of entry) with ' + quote.minimum + ' guaranteed months';
    });
    get('rally-pricing').textContent = 'JPM SN indicative grid · ' + Accumulator.indicationDates(quotes) +
      '. ' + quotedTerms.join('. ') + '.';
    const horizons = window.AccumulatorRally.compare(quotes, checkpoints, targetLot, timing);
    get('rally-results').replaceChildren(...horizons.map(({months, results}) => rallyCard(months, quotes, results)));
    get('rally-legs').replaceChildren(...horizons.map(({months, results}) => rallyWorkings(months, quotes, results)));
  }

  function show(code, focus = false) {
    selected = code;
    const path = [''];
    for (let i = 1; i <= code.length; i++) path.push(code.slice(0, i));
    buttons.forEach((button, key) => {
      button.setAttribute('aria-pressed', String(key === code));
      button.classList.toggle('gp-ancestor', path.includes(key));
    });
    groups.forEach((list, key) => {
      list.hidden = !path.includes(key);
      buttons.get(key).setAttribute('aria-expanded', String(!list.hidden));
    });

    const [price, title, action, check] = steps[code];
    get('selected').textContent = (code ? 'Path ' + code : 'Setup') +
      (price === null ? ' · No price specified' : ' · ' + usd(price) + ' illustrative spot');
    get('title').textContent = title;
    get('action').textContent = action;
    get('check').textContent = check;
    const rally = code === 'AAAA';
    get('rally').hidden = !rally;
    if (rally) showRally();
    showTimeline(path);
    showChoices(code);
    drawChart();
    if (focus) get(rally ? 'rally-title' : 'title').focus();
  }

  function fillPricing() {
    const table = window.AccumulatorQuotes?.find(quote => quote.id === 'sn');
    if (!table) return;
    const date = new Intl.DateTimeFormat('en-SG', {
      day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
    }).format(new Date(table.asOf + 'T00:00:00Z'));
    const rows = options.map(([months, gm, ko, description]) => {
      const quote = table.rows.find(row => row.months === months && row.ko === ko);
      const strike = quote?.strikes[(quote.guarantees || table.guarantees).indexOf(gm)];
      const row = tag('tr');
      const structure = tag('th', gm + 'M / ' + months + 'M');
      structure.scope = 'row';
      const koPrice = 150 * ko / 100;
      row.append(structure, tag('td', ko + '% · ' + usd(koPrice)),
        tag('td', Number.isFinite(strike) ? strike + '%' : 'Unavailable'), tag('td', description));
      return row;
    });
    get('pricing-date').textContent = 'JPM SN indicative grid · ' + date +
      ' · Example KO levels use a USD 150 starting spot.';
    get('pricing-rows').replaceChildren(...rows);
  }

  function readHash() {
    const hash = window.location.hash;
    if (hash === hashBase) {
      show('');
    } else if (hash.startsWith(hashBase + '/')) {
      const code = hash.slice(hashBase.length + 1).toUpperCase();
      show(Object.hasOwn(steps, code) ? code : '');
      plan.scrollIntoView();
    }
  }

  fillPricing();
  get('tree').append(buildTree(['']));
  get('rally').addEventListener('change', event => {
    if (event.target.name === 'gp-roll-timing') showRally();
  });
  plan.addEventListener('click', event => {
    const button = event.target.closest('[data-plan-select]');
    if (!button) return;
    const code = button.dataset.planSelect;
    const hash = code ? hashBase + '/' + code : hashBase;
    if (window.location.hash !== hash) window.history.pushState(null, '', hash);
    show(code, code === 'AAAA' || !button.closest('[data-plan-tree]'));
  });
  window.addEventListener('hashchange', readHash);
  new ResizeObserver(drawChart).observe(chart);
  show('');
  readHash();
})();
