(() => {
  'use strict';

  const plan = document.getElementById('nvda-game-plan');
  if (!plan) return;

  // Each node adds one decision to its parent. Prices are illustrative checkpoints.
  const steps = {
    '': [150, 'Start with the first structured note', 'Compare the guarantee and KO before requesting terms. The rollover planner above sizes the note from your USD funding target.', 'Confirm sizing, dates, maximum purchase commitment and available USD funding.'],
    A: [160, 'First knock-out confirmed', 'Reconcile the first delivery and cash release, then compare a second structured note at a USD 152 planning strike.', 'A new quote uses its own reference price, guarantee and KO. Roll only after checking settlement and total exposure.'],
    B: [150, 'NVDA stays around the entry price', 'Keep the first note funded and check the next fixing. A normal note can continue buying shares even when spot is above strike.', 'Cash earmarked for remaining purchases is still committed.'],
    C: [142, 'NVDA falls to the first buy strike', 'Pause new exposure and check whether you can fund the first note through its full term.', 'A further fall can leave you committed to buying above market. Check the actual note terms and any multiplier.'],
    D: [160, 'Early rally during the guarantee', 'Ask for the issuer’s KO notice and the quantity still due under the guarantee.', 'Price on its own does not establish the contractual event, the number of shares due or the cash release date.'],

    AA: [170, 'Second knock-out confirmed', 'Review the two lots received, then request a third structured-note indication against the USD 163 planning strike.', 'Reserve the full funding for the third note, including any top-up shown in the rollover planner.'],
    AB: [160, 'Second note stays open', 'Keep the cash reserved. Track the second note’s fixing, delivery and next review date.', 'Current shares and shares still due both count towards NVDA exposure.'],
    AC: [160, 'Hold the first lot and skip the roll', 'Keep the delivered shares if the NVDA position fits your allocation. Retain the released cash.', 'The shares still participate in the full move in NVDA.'],
    AD: [160, 'Trim after the first knock-out', 'Compare selling some settled shares at the available bid with holding the rest.', 'Confirm settled, unpledged shares and the executable bid before sizing a sale.'],

    AAA: [180, 'Third knock-out confirmed', 'Compare four choices after the third KO: quote a decumulator, sell at spot, price a fourth accumulator, or hold.', 'Three confirmed KOs are the plan’s condition for considering a decumulator. Check how many shares actually settled and are free to deliver.'],
    AAB: [170, 'Third note stays open', 'Keep the third lot funded and reconcile scheduled deliveries before choosing another trade.', 'Reaching the next price checkpoint does not automatically end the third note.'],
    AAC: [163, 'Third note falls back to strike', 'Pause new trades and review the cash needed if the third note runs to maturity.', 'A purchase at the strike can sit above a later market bid.'],
    AAD: [170, 'Stop rolling after two knock-outs', 'Hold or trim settled shares and keep unused cash until the next review.', 'Two confirmed KOs leave the planned decumulator checkpoint open.'],

    AAAA: [180, 'Review Accu 4 and a Decu together', 'Open the rollover planner to choose Accu 4. It checks the USD 160,000 share-value threshold using eligible settled holdings.', 'Confirm the sale terms and the maximum deliverable shares before placing a decumulator.'],
    AAAB: [180, 'Sell part of the settled stock', 'Compare an immediate partial sale with keeping the remaining shares as a core position.', 'USD 180 is the scenario spot. Real proceeds depend on the bid, filled shares and costs.'],
    AAAC: [180, 'Price a fourth structured note', 'Compare illustrative buy strikes of USD 171, USD 162 and USD 153, equal to 95%, 90% and 85% of spot.', 'Request new terms and check total exposure before rolling. These are target levels and issuer terms may differ.'],
    AAAD: [180, 'Hold shares and keep cash free', 'Maintain the settled position and revisit at the next price or portfolio trigger.', 'The stock can fall while you wait. Review the size of the position as part of total exposure.'],

    AAAAA: [190, 'NVDA rallies to the target sell strike', 'Compare shares actually sold under the decumulator with any remaining shares still exposed to NVDA.', 'A USD 190 stock print does not settle the entire position. If NVDA rises further, scheduled sales at USD 190 give up upside on the shares sold.'],
    AAAAB: [170, 'NVDA pulls back without reaching $190', 'Use the comparison above to see how many shares the active Decu sells at its agreed strike and how many shares remain exposed at $170.', 'A live Decu can schedule sales even when NVDA stays below its sell strike. A downside KO may stop later sales under the quoted terms.'],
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

  const scenarioPaths = new Map([
    ['A', {mode: 'rise', month: 1}],
    ['AA', {mode: 'rise', month: 2}],
    ['AAA', {mode: 'rise', month: 3}],
    ['AAAA', {mode: 'rise', month: 3}],
    ['AAAAA', {mode: 'rise', month: 4}],
    ['AAAAB', {mode: 'pullback', month: 4}]
  ]);
  for (let month = 5; month <= 14; month++) {
    const rally = 'A'.repeat(month + 1);
    const pullback = 'AAAAB' + 'A'.repeat(month - 4);
    steps[rally] = [150 + month * 10, 'NVDA extends the rally',
      'Compare new KOs, their fresh cash top-ups and the shares still held at this checkpoint.',
      'The next note uses its own entry spot and KO barrier. Any Decu sales take place at the sale strike under the modeled terms.'];
    steps[pullback] = [170, 'NVDA holds steady',
      'Review cumulative sales and the remaining share exposure. Check how much cash is still committed to each open Accu.',
      'The $190 target is never reached on this path. Any Decu sales are subject to the downside KO, guarantee and tenor.'];
    scenarioPaths.set(rally, {mode: 'rise', month});
    scenarioPaths.set(pullback, {mode: 'pullback', month});
  }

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
  const months = {A: 1, AA: 2, AAB: 3, AAC: 3, AAD: 3, AAAB: 3, AAAC: 3, AAAD: 3, AAAAC: 4};
  const monthOf = code => scenarioPaths.get(code)?.month ?? months[code];
  const stressPaths = new Set(['C', 'AAC', 'AAACB', 'ABD', 'ABC', 'ABCB', 'ABCD', 'ABCDA', 'ABCDB', 'BC', 'CC', 'CCA']);
  const flatPaths = new Set(['B', 'AB', 'AAB', 'ABB', 'ABCC', 'AABB', 'BB', 'CB', 'CBA']);
  const buttons = new Map();
  const groups = new Map();
  const tree = get('tree');
  const chart = get('chart');
  const selectedPath = get('selected');
  const shortcuts = [...plan.querySelectorAll('.gp-shortcuts [data-plan-select]')];
  const hashBase = '#' + plan.id;
  const defaultScenario = 'AAAAB';
  let selected = '';
  const explore = plan.querySelector('[data-roll-explore]');
  const caseHash = code => hashBase + '/' + (code || 'SETUP');

  function updateExploreLink({prices, month, mode, daily}) {
    let match = '';
    if (!daily && prices[0] === steps[''][0]) {
      for (const [code, example] of scenarioPaths) {
        if (example.month !== month || (month > 3 && example.mode !== mode)) continue;
        const pathMatches = [...code].every((_, i) => {
          const step = code.slice(0, i + 1);
          return steps[step][0] === prices[monthOf(step)];
        });
        if (pathMatches) { match = code; break; }
      }
    }
    explore.dataset.planExample = match;
    explore.href = caseHash(match);
    explore.textContent = match ? 'Explore the month ' + month + ' decision' : 'Explore the $150 example tree';
  }

  function scenarioTone(code) {
    if (!code) return 'neutral';
    if (stressPaths.has(code)) return 'risk';
    const mode = scenarioPaths.get(code)?.mode;
    if (mode) return mode;
    const previous = steps[code.slice(0, -1)][0];
    const current = steps[code][0];
    if (flatPaths.has(code)) return 'sideways';
    if (previous === null || current === null || previous === current) return 'neutral';
    return current > previous ? 'rise' : 'pullback';
  }

  function buttonFor(code, className) {
    const button = tag('button', null, className);
    button.type = 'button';
    button.dataset.planSelect = code;
    const [price, title] = steps[code];
    const branch = code.at(-1) || 'setup';
    button.dataset.planBranch = branch;
    button.dataset.planTone = scenarioTone(code);
    if (monthOf(code) >= 5) button.dataset.planDeep = '';
    if (scenarioPaths.get(code)?.mode === 'pullback') button.dataset.planBranch = 'B';
    const label = tag('span', title, 'gp-node-label');
    const month = monthOf(code);
    const context = [month && 'Month ' + month, price !== null && usd(price)].filter(Boolean).join(' · ');
    if (context) label.append(tag('small', context));
    if (className === 'gp-node') button.append(tag('span', name(code), 'gp-code'));
    button.append(label);
    return button;
  }

  function buildTree(codes) {
    const list = tag('ul');
    const previousMonth = monthOf(codes[0].slice(0, -1));
    const month = monthOf(codes[0]);
    if (month >= 3 && month !== previousMonth) {
      list.append(tag('li', 'Month ' + month, 'gp-month-break'));
    }
    for (const code of codes) {
      const node = tag('li');
      if (monthOf(code) >= 5) node.dataset.planDeep = '';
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
    const monthly = scenarioPaths.has(selected);
    const points = checkpoints.filter(code => steps[code][0] !== null && (!monthly || code !== 'AAAA'));
    const values = points.map(code => steps[code][0]);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const tick = Math.max(10, Math.ceil((max - min) / 60) * 10);
    const lower = Math.floor((min - tick / 2) / tick) * tick;
    const upper = Math.ceil((max + tick / 2) / tick) * tick;
    const left = 46;
    const right = width - 32;
    const top = 24;
    const bottom = height - 31;
    const x = index => points.length === 1 ? (left + right) / 2 : left + index * (right - left) / (points.length - 1);
    const y = value => bottom - (value - lower) * (bottom - top) / (upper - lower);
    const palette = getComputedStyle(chart);
    const colour = token => palette.getPropertyValue(token).trim();
    const violet = colour('--gp-violet');
    const tone = colour('--gp-tone') || violet;
    const labelFor = code => !code ? 'Start' : monthly ? 'M' + monthOf(code) : 'Step ' + code.length;
    ctx.font = '600 12px ' + palette.fontFamily;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    for (let value = lower; value <= upper; value += tick) {
      ctx.strokeStyle = colour('--gp-line');
      ctx.fillStyle = colour('--gp-muted');
      ctx.beginPath();
      ctx.moveTo(left, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.fillText(usd(value), left - 8, y(value));
    }

    ctx.beginPath();
    ctx.strokeStyle = violet;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    values.forEach((value, index) => {
      if (index === 0) ctx.moveTo(x(index), y(value));
      else ctx.lineTo(x(index), y(value));
    });
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'center';
    const lastIndex = points.length - 1;
    const labelEvery = Math.max(1, Math.ceil(46 * lastIndex / Math.max(1, right - left)));
    points.forEach((code, index) => {
      const latest = index === lastIndex;
      ctx.beginPath();
      ctx.fillStyle = latest ? tone : violet;
      ctx.arc(x(index), y(values[index]), latest ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (index === 0 || latest || (index % labelEvery === 0 && lastIndex - index >= labelEvery)) {
        ctx.fillStyle = colour('--gp-muted');
        ctx.fillText(labelFor(code), x(index), bottom + 17);
      }
    });
    const finalPrice = usd(values[lastIndex]);
    const labelWidth = ctx.measureText(finalPrice).width / 2;
    const finalX = Math.min(x(lastIndex), width - labelWidth - 4);
    const finalY = y(values[lastIndex]) - 13;
    ctx.strokeStyle = colour('--gp-tone-pale') || colour('--gp-violet-pale');
    ctx.lineWidth = 4;
    ctx.strokeText(finalPrice, finalX, finalY);
    ctx.fillStyle = tone;
    ctx.fillText(finalPrice, finalX, finalY);

    chart.setAttribute('aria-label', 'Illustrative NVDA price in USD per share. ' +
      'Starts at ' + usd(values[0]) + ' and the last priced checkpoint is ' + finalPrice + '. View the path timeline for all values.');
  }

  function timelinePrice(price) {
    const cell = tag('td');
    if (price === null) {
      cell.textContent = 'Unpriced';
      return cell;
    }
    const value = usd(price);
    const button = tag('button', value, 'gp-value');
    button.type = 'button';
    button.dataset.gpValueLabel = 'NVDA spot price';
    button.dataset.gpValueExact = value;
    button.dataset.gpValueHelp = 'The illustrative NVDA share price in US dollars at this checkpoint.';
    button.setAttribute('aria-label', 'Explain the NVDA spot price of ' + value);
    button.setAttribute('aria-haspopup', 'dialog');
    cell.append(button);
    return cell;
  }

  function showTimeline(path) {
    let previousMonth;
    const rows = path.flatMap(code => {
      const [price, title, action] = steps[code];
      const row = tag('tr');
      if (code === selected) row.dataset.planTone = scenarioTone(code);
      const point = tag('th', name(code));
      point.scope = 'row';
      row.append(point, timelinePrice(price), tag('td', title), tag('td', action));
      const month = monthOf(code);
      const newMonth = month >= 3 && month !== previousMonth;
      previousMonth = month;
      if (!newMonth) return [row];
      const divider = tag('tr', null, 'gp-month-break');
      const cell = tag('th', 'Month ' + month);
      cell.colSpan = 4;
      divider.append(cell);
      return [divider, row];
    });
    get('rows').replaceChildren(...rows);
  }

  function showChoices(code) {
    const next = children(code);
    const alternatives = code ? children(code.slice(0, -1)).filter(key => key !== code) : [];
    get('next').replaceChildren(...next.map(key => buttonFor(key, 'gp-option')));
    get('next-caption').textContent = next.length ? 'What happens next?' : 'End of this example';
    get('alternatives').hidden = alternatives.length === 0;
    get('alternatives').open = false;
    get('siblings').replaceChildren(...alternatives.map(key => buttonFor(key, 'gp-option')));
  }

  function revealSelection(code) {
    if (tree.scrollHeight <= tree.clientHeight) return;
    const bounds = tree.getBoundingClientRect();
    const visibleTop = bounds.top + tree.clientTop + 4;
    const visibleBottom = bounds.top + tree.clientTop + tree.clientHeight - 4;
    const selectedBounds = buttons.get(code).getBoundingClientRect();
    if (selectedBounds.top < visibleTop) tree.scrollTop -= visibleTop - selectedBounds.top;
    else if (selectedBounds.bottom > visibleBottom) tree.scrollTop += selectedBounds.bottom - visibleBottom;
  }

  function syncComparison(code) {
    const scenario = scenarioPaths.get(code);
    if (scenario) plan.dispatchEvent(new CustomEvent('nvda-rollover-scenario', {
      detail: {code, mode: scenario.mode, month: scenario.month, months: Math.max(4, scenario.month)}
    }));
  }

  function show(code, focus = false, sync = false) {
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
    for (const button of shortcuts) button.setAttribute('aria-pressed', String(button.dataset.planSelect === code));

    const [price, title, action, check] = steps[code];
    const month = monthOf(code);
    const tone = scenarioTone(code);
    selectedPath.textContent = (month ? 'Month ' + month : code ? 'Step ' + code.length : 'Before the first trade') +
      (price === null ? ' · Unpriced' : ' · NVDA ' + usd(price)) + (code ? ' · Case ' + code : '');
    const back = get('back');
    back.hidden = !code;
    back.dataset.planSelect = code.slice(0, -1);
    get('title').textContent = title;
    get('title').closest('.gp-detail').dataset.planTone = tone;
    chart.dataset.planTone = tone;
    chart.closest('figure').dataset.planTone = tone;
    get('action').textContent = action;
    get('check').textContent = check;
    showTimeline(path);
    showChoices(code);
    drawChart();
    const scenario = scenarioPaths.get(code);
    get('compare').textContent = scenario ? 'See month ' + scenario.month + ' returns' : 'Compare modeled price paths';
    get('rollover').dataset.rollMonth = scenario?.month ?? '';
    get('rollover').textContent = scenario ? 'Review the next note' : 'Review the opening note';
    if (sync) syncComparison(code);
    revealSelection(code);
    if (focus) {
      get('title').focus({preventScroll: true});
      get('title').closest('.gp-detail').scrollIntoView({block: 'start'});
    }
  }

  function readHash() {
    const hash = window.location.hash;
    if (hash === hashBase) {
      show(selected);
    } else if (hash.startsWith(hashBase + '/')) {
      const route = hash.slice(hashBase.length + 1).toUpperCase();
      const code = route === 'SETUP' ? '' : route;
      show(Object.hasOwn(steps, code) ? code : '', true, !history.state?.inspectPlan);
    }
  }

  tree.append(buildTree(['']));
  selectedPath.setAttribute('aria-live', 'polite');
  for (const button of shortcuts) button.dataset.planTone = scenarioTone(button.dataset.planSelect);
  const valueDialog = document.getElementById('gp-value-dialog');
  plan.addEventListener('nvda-checkpoint-view', event => updateExploreLink(event.detail));
  // The rollover planner renders first. Request its already-calculated checkpoint once for the initial link.
  const initialMonth = Number(plan.querySelector('[data-roll-month-select]').value);
  if (initialMonth) plan.dispatchEvent(new CustomEvent('nvda-checkpoint-pick', {detail: {month: initialMonth}}));
  explore.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const code = explore.dataset.planExample || '';
    if (window.location.hash !== caseHash(code)) history.pushState({inspectPlan: true}, '', caseHash(code));
    else history.replaceState({...history.state, inspectPlan: true}, '', caseHash(code));
    show(code, true);
  });
  plan.addEventListener('click', event => {
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey &&
        event.target.closest('[data-plan-compare], [data-plan-rollover]')) syncComparison(selected);
  }, true);
  plan.addEventListener('click', event => {
    const value = event.target.closest('button[data-gp-value-exact]');
    if (!value || valueDialog.open) return;
    document.getElementById('gp-value-title').textContent = value.dataset.gpValueLabel;
    valueDialog.querySelector('[data-gp-exact]').textContent = value.dataset.gpValueExact;
    document.getElementById('gp-value-help').textContent = value.dataset.gpValueHelp;
    valueDialog.showModal();
  });
  plan.addEventListener('click', event => {
    const button = event.target.closest('[data-plan-select]');
    if (!button) return;
    const code = button.dataset.planSelect;
    const hash = caseHash(code);
    const inspect = Boolean(history.state?.inspectPlan);
    if (window.location.hash !== hash) window.history.pushState(inspect ? {inspectPlan: true} : null, '', hash);
    show(code, true, !inspect);
  });
  window.addEventListener('hashchange', readHash);
  new ResizeObserver(drawChart).observe(chart);
  show(defaultScenario);
  readHash();
})();
