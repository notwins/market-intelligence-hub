/* SI Tracker arithmetic and observation state. No network, DOM or storage side effects.
 * Prices are share prices, not the SI's market value. Dates are exchange-session ISO
 * dates; asOf is the Singapore reporting date. Unconfirmed schedules/memory never
 * become issuer-confirmed KO events. Equality uses >= for the indicative KO model.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SITrackerCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var validNumber = function (v) { return v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)); };
  var positive = function (v) { return validNumber(v) && Number(v) > 0; };
  function validDate(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    var d = new Date(v + 'T12:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }
  function addMonths(date, months) {
    if (!validDate(date) || !Number.isInteger(months)) return '';
    var d = new Date(date + 'T12:00:00Z'), day = d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + months);
    var last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d.toISOString().slice(0, 10);
  }
  function reportDate(now) {
    var date = now ? new Date(now) : new Date();
    if (!Number.isFinite(date.getTime())) date = new Date();
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  }
  function seriesFor(data, ticker, asOf) {
    var byDate = new Map();
    ((data && data.prices && data.prices[ticker]) || []).forEach(function (p) {
      if (p && validDate(p.date) && (!asOf || p.date <= asOf)) byDate.set(p.date, Object.assign({}, byDate.get(p.date) || {}, p));
    });
    return Array.from(byDate.values()).sort(function (a, b) { return a.date.localeCompare(b.date); });
  }
  function normalizePrice(p) {
    return p && positive(p.close) ? {
      value: Number(p.close), price: Number(p.close), close: Number(p.close), date: p.date,
      basis: p.basis || 'Daily close', source: p.source || 'Market Intel shares database'
    } : null;
  }
  function latestFor(data, ticker, asOf) {
    var cutoff = validDate(asOf) ? asOf : reportDate();
    var list = seriesFor(data, ticker, cutoff).filter(function (p) { return positive(p.close); });
    return normalizePrice(list[list.length - 1]);
  }
  function referenceFor(data, watch, ticker) {
    watch = watch || {};
    if (!validDate(watch.trade)) return null;
    var manual = watch.fixings && watch.fixings[ticker];
    if (manual && positive(manual.value) && manual.date === watch.trade) {
      return { value: Number(manual.value), price: Number(manual.value), date: watch.trade,
        basis: manual.basis || 'Manual trade-date reference', source: manual.source || 'User-entered reference',
        isFallback: false, isManual: true, contractual: /issuer|contractual/i.test(manual.basis || '') };
    }
    var p = seriesFor(data, ticker, watch.trade).find(function (v) { return v.date === watch.trade; });
    if (!p) return null;
    var useOpen = positive(p.open), value = useOpen ? Number(p.open) : positive(p.close) ? Number(p.close) : null;
    return value === null ? null : { value: value, price: value, date: watch.trade,
      basis: useOpen ? 'Exact trade-date open' : 'Exact trade-date close fallback',
      source: p.source || 'Market Intel shares database', isFallback: !useOpen, isManual: false, contractual: false };
  }
  function scheduleFor(row, watch) {
    row = row || {}; watch = watch || {};
    var start = validDate(watch.start) ? watch.start : validDate(row.start) ? row.start : '';
    var suppliedFirst = validDate(watch.firstObservation) ? watch.firstObservation : validDate(row.firstObservation) ? row.firstObservation : '';
    var months = validNumber(row.months) ? Math.max(0, Math.min(120, Math.floor(Number(row.months)))) : 0;
    var out = [];
    for (var i = 1; i <= months; i++) {
      var override = watch.observations && watch.observations[i] || {};
      var calendar = suppliedFirst ? addMonths(suppliedFirst, i - 1) : addMonths(start, i);
      var hasValidOverride = validDate(override.date);
      var date = hasValidOverride ? override.date : calendar;
      var firstConfirmed = i === 1 && !!suppliedFirst && date === suppliedFirst;
      var confirmed = hasValidOverride && override.confirmedDate === true || (firstConfirmed && override.confirmedDate !== false);
      var ko = validNumber(row.ko) && validNumber(row.step) ? Number(row.ko) - (i - 1) * Number(row.step) : null;
      out.push({ i: i, month: i, date: date, calendarDate: calendar, confirmedDate: confirmed,
        isDraft: !confirmed, weekend: !!date && [0, 6].includes(new Date(date + 'T12:00:00Z').getUTCDay()),
        ko: ko, koPercent: ko });
    }
    out.forEach(function (s, index) {
      s.chronological = !index || !s.date || !out[index - 1].date || s.date > out[index - 1].date;
      if (!s.chronological) { s.confirmedDate = false; s.isDraft = true; }
    });
    return out;
  }
  function barrier(level, reference, latest) {
    var l = validNumber(level) ? Number(level) : null;
    var price = l !== null && reference ? reference.value * l / 100 : null;
    var p = latest ? latest.value : null, currentLevel = reference && p !== null ? p / reference.value * 100 : null;
    return { level: l, price: price,
      gapUSD: price !== null && p !== null ? p - price : null,
      gapPP: l !== null && currentLevel !== null ? currentLevel - l : null,
      abovePct: price !== null && price > 0 && p !== null ? (p / price - 1) * 100 : null,
      moveToPct: price !== null && p !== null ? (price / p - 1) * 100 : null,
      fallToPct: price !== null && p !== null ? (1 - price / p) * 100 : null,
      denominators: { gapPP: 'Trade-date reference price', abovePct: 'Barrier price', moveToPct: 'Current share price', fallToPct: 'Current share price' } };
  }
  function observationFixing(data, row, watch, scheduled, ticker, reference, asOf) {
    var override = watch.observations && watch.observations[scheduled.i] || {};
    var value = override.prices && override.prices[ticker], manual = value && typeof value === 'object' ? value : null;
    var p = seriesFor(data, ticker, asOf).find(function (x) { return x.date === scheduled.date; });
    var manualValue = manual ? manual.value : value;
    var manualDateValid = !manual || !manual.date || manual.date === scheduled.date;
    var available = scheduled.date && scheduled.date <= asOf;
    var price = available && positive(manualValue) && manualDateValid ? Number(manualValue) : available && p && positive(p.close) ? Number(p.close) : null;
    var manualUsed = price !== null && positive(manualValue) && manualDateValid;
    var level = price !== null && reference ? 100 * price / reference.value : null;
    return { ticker: ticker, date: scheduled.date, price: price, value: price, level: level,
      source: price === null ? null : manualUsed ? (manual && manual.source || 'User-entered observation fixing') : (p.source || 'Market Intel shares database'),
      basis: price === null ? null : manualUsed ? (manual && manual.basis || 'Manual observation fixing') : 'Exact observation-date close',
      hit: level !== null && scheduled.ko !== null ? level >= scheduled.ko : null };
  }
  function compute(data, row, watch, options) {
    data = data || {}; row = row || {}; watch = watch || {}; options = options || {};
    var asOf = validDate(options.asOf) ? options.asOf : reportDate(options.now);
    var start = validDate(watch.start) ? watch.start : validDate(row.start) ? row.start : '';
    var expiry = validDate(watch.expiry) ? watch.expiry : validDate(row.expiry) ? row.expiry : '';
    var tickers = Array.isArray(row.basket) ? row.basket : [], warnings = [];
    var references = {};
    tickers.forEach(function (ticker) {
      references[ticker] = referenceFor(data, watch, ticker);
      var manual = watch.fixings && watch.fixings[ticker];
      if (manual && positive(manual.value) && manual.date !== watch.trade) warnings.push(ticker + ': manual reference ignored because its date does not match the trade date.');
      if (!references[ticker]) warnings.push(ticker + ': exact trade-date reference is unavailable.');
    });
    var anyGap = false, firstCandidate = null, memoryQualified = new Set();
    var memoryEnabled = row.memory === true || /^(y|yes)$/i.test(String(row.memory));
    var ruleConfirmed = watch.memoryRuleConfirmed === true && watch.memoryRule === 'per_leg_cumulative';
    var observations = scheduleFor(row, watch).map(function (s) {
      var fixes = tickers.map(function (ticker) { return observationFixing(data, row, watch, s, ticker, references[ticker], asOf); });
      var due = !!s.date && s.date <= asOf;
      var dateEligible = due && !!start && s.date >= start && (!expiry || s.date <= expiry) && validDate(watch.trade) && watch.trade <= s.date && s.chronological;
      var complete = fixes.length > 0 && fixes.every(function (f) { return f.level !== null; });
      var eligible = dateEligible && s.confirmedDate;
      var allHit = eligible && complete ? fixes.every(function (f) { return f.hit; }) : null;
      var statusCode = !s.date ? 'date_missing' : !due ? 'future' : !dateEligible ? 'outside_term' : !s.confirmedDate ? 'date_unconfirmed' : !complete ? 'fixing_missing' : allHit ? 'all_hit_indicative' : 'not_all_hit';
      var statuses = { date_missing: 'Date missing', future: s.isDraft ? 'Future · draft date' : 'Scheduled', outside_term: 'Outside confirmed tracking term', date_unconfirmed: 'Confirm observation date', fixing_missing: 'Awaiting observation fixing', all_hit_indicative: 'All shares met KO · indicative', not_all_hit: 'Not all shares met KO this observation' };
      if (due && dateEligible && (!eligible || !complete)) anyGap = true;
      if (eligible) fixes.forEach(function (f) { if (f.hit === true) memoryQualified.add(f.ticker); });
      var cumulativeHit = eligible && tickers.length > 0 && memoryQualified.size === tickers.length;
      var candidate = allHit === true || (memoryEnabled && cumulativeHit);
      if (candidate && !firstCandidate) firstCandidate = { date: s.date, month: s.i, level: s.ko,
        type: allHit ? 'simultaneous' : 'per_leg_cumulative', ruleConfirmed: allHit ? !memoryEnabled || ruleConfirmed : ruleConfirmed,
        earliestCertain: !anyGap, official: false,
        basis: allHit ? 'All shares met the indicative KO level on this confirmed date' : 'Provisional cumulative per-share memory interpretation' };
      return Object.assign({}, s, { fixings: fixes, complete: complete, due: due, eligible: eligible,
        allHit: allHit, statusCode: statusCode, status: statuses[statusCode], memoryQualified: Array.from(memoryQualified),
        memoryProvisional: memoryEnabled && !ruleConfirmed, provisionalCandidate: candidate });
    });
    var officialRaw = typeof watch.officialKO === 'string' ? watch.officialKO : watch.officialKO && watch.officialKO.date;
    var officialKO = validDate(officialRaw) && officialRaw <= asOf && start && officialRaw >= start && (!expiry || officialRaw <= expiry) ? {
      date: officialRaw, source: watch.officialKO && watch.officialKO.source || 'User-recorded issuer confirmation', official: true
    } : null;
    if (officialRaw && !officialKO) warnings.push('Recorded KO date is invalid, future-dated or outside the supplied term; it is not treated as confirmed.');
    var nextObservation = observations.find(function (o) { return o.date && (o.date > asOf || o.date === asOf && (!o.eligible || !o.complete)); }) || null;
    if (officialKO || expiry && asOf > expiry) nextObservation = null;
    var currentKO = nextObservation ? nextObservation.ko : null;
    var legs = tickers.map(function (ticker) {
      var list = seriesFor(data, ticker, asOf).filter(function (p) { return positive(p.close); });
      var latest = normalizePrice(list[list.length - 1]), previous = normalizePrice(list[list.length - 2]);
      var reference = references[ticker], level = reference && latest ? 100 * latest.value / reference.value : null;
      return { ticker: ticker, latest: latest, previous: previous, reference: reference, level: level,
        tradeMoveUSD: reference && latest ? latest.value - reference.value : null,
        tradeMovePct: level !== null ? level - 100 : null,
        dayMoveUSD: latest && previous ? latest.value - previous.value : null,
        dayMovePct: latest && previous ? (latest.value / previous.value - 1) * 100 : null,
        strike: barrier(row.strike, reference, latest), ki: barrier(row.ki, reference, latest), ko: barrier(currentKO, reference, latest) };
    });
    var dates = legs.map(function (l) { return l.latest && l.latest.date; });
    var commonDate = dates.length && dates.every(function (d) { return d && d === dates[0]; }) ? dates[0] : null;
    var worstLevel = commonDate && legs.every(function (l) { return l.level !== null; }) ? Math.min.apply(null, legs.map(function (l) { return l.level; })) : null;
    var statusCode, status;
    if (officialKO) { statusCode = 'official_ko'; status = 'Issuer-confirmed KO recorded'; }
    else if (!validDate(watch.trade)) { statusCode = 'trade_missing'; status = 'Trade date missing'; }
    else if (!start) { statusCode = 'start_missing'; status = 'Start date missing'; }
    else if (asOf < start) { statusCode = 'awaiting_start'; status = 'Awaiting commencement'; }
    else if (firstCandidate) { statusCode = 'provisional_ko'; status = 'Indicative KO candidate · issuer verification required'; }
    else if (expiry && asOf >= expiry) { statusCode = 'expiry_review'; status = 'Expiry reached · final fixing and redemption review'; }
    else if (anyGap) { statusCode = 'observation_review'; status = 'KO status incomplete · observation review needed'; }
    else { statusCode = 'active'; status = 'Active · awaiting next observation'; }
    if (observations.some(function (o) { return o.isDraft; })) warnings.push('Later observation dates are unadjusted calendar drafts until confirmed; supplied expiry remains separate.');
    if (memoryEnabled && !ruleConfirmed) warnings.push('KO memory mechanics are unconfirmed; cumulative memory results are provisional.');
    if (legs.some(function (l) { return l.reference && l.reference.isFallback; })) warnings.push('Closing-price fallback references produce indicative tracking barriers; issuer fixing prices may differ.');
    if (!commonDate && legs.length > 1) warnings.push('Latest share prices are missing or have different session dates; no same-date basket level is shown.');
    var terminal = { date: expiry || null, due: !!expiry && asOf >= expiry, complete: false, fixings: [], status: 'European KI is evaluated at the terminal valuation, not on an interim touch.', official: false };
    if (terminal.due) {
      terminal.fixings = tickers.map(function (ticker) {
        var p = seriesFor(data, ticker, asOf).find(function (q) { return q.date === expiry; }), reference = references[ticker];
        var price = p && positive(p.close) ? Number(p.close) : null, level = price !== null && reference ? 100 * price / reference.value : null;
        return { ticker: ticker, date: expiry, price: price, level: level, belowKI: level !== null && validNumber(row.ki) ? level < Number(row.ki) : null,
          atKI: level !== null && validNumber(row.ki) ? level === Number(row.ki) : null };
      });
      terminal.complete = terminal.fixings.length > 0 && terminal.fixings.every(function (f) { return f.level !== null; });
      terminal.status = terminal.complete ? 'Expiry close proximity only; contractual terminal fixing and equality rule need confirmation.' : 'Awaiting exact expiry-date closing prices and contractual terminal fixing.';
    }
    return { asOf: asOf, start: start, trade: validDate(watch.trade) ? watch.trade : null, status: status, statusCode: statusCode,
      legs: legs, observations: observations, nextObservation: nextObservation, currentKO: currentKO, expiry: expiry || null,
      officialKO: officialKO, officialKORecorded: officialRaw || null, provisionalKO: firstCandidate,
      memory: { enabled: memoryEnabled, rule: watch.memoryRule || 'unconfirmed', ruleConfirmed: ruleConfirmed, qualified: Array.from(memoryQualified), provisional: memoryEnabled && !ruleConfirmed },
      ki: terminal, warnings: warnings, commonDate: commonDate, worstLevel: worstLevel,
      observationDataIncomplete: anyGap, feedAsOf: data.feedAsOf || null,
      exactTouchRule: 'Indicative KO comparison uses greater than or equal; issuer terms control.' };
  }
  return { version: '1.0.0', validDate: validDate, addMonths: addMonths, reportDate: reportDate,
    referenceFor: referenceFor, latestFor: latestFor, scheduleFor: scheduleFor, compute: compute };
});
