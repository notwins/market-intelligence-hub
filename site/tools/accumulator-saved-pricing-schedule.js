((root) => {
  'use strict';

  // Nasdaq U.S. equity calendars, including full-day and early closures.
  const holidays = new Set([
    '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25',
    '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
    '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31',
    '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24'
  ]);
  const earlyCloses = new Set(['2026-11-27', '2026-12-24', '2027-11-26']);
  const firstCalendarDate = '2026-01-01';
  const lastCalendarDate = '2027-12-31';
  const marketTime = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  const utcDate = date => new Date(date + 'T12:00:00Z');
  const iso = date => date.toISOString().slice(0, 10);
  const offsetDays = (date, days) => iso(new Date(utcDate(date).getTime() + days * 86400000));

  function clock(now) {
    const parts = Object.fromEntries(marketTime.formatToParts(now).map(part => [part.type, part.value]));
    return {date: parts.year + '-' + parts.month + '-' + parts.day, hour: Number(parts.hour)};
  }

  function weekday(date) {
    const day = utcDate(date).getUTCDay();
    return day > 0 && day < 6;
  }

  function session(date) {
    return date >= firstCalendarDate && date <= lastCalendarDate && !holidays.has(date) && weekday(date);
  }

  function projectObservations(start, days) {
    const dates = [];
    for (let date = offsetDays(start, 1); dates.length < days; date = offsetDays(date, 1)) {
      const covered = date >= firstCalendarDate && date <= lastCalendarDate;
      if (covered ? session(date) : weekday(date)) dates.push(date);
    }
    return dates;
  }

  function sessionComplete(date, now) {
    return date < now.date || date === now.date && now.hour >= (earlyCloses.has(date) ? 13 : 16);
  }

  function endOfTenor(start, months) {
    const end = utcDate(start);
    const day = end.getUTCDate();
    end.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() + months);
    const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
    end.setUTCDate(Math.min(day, last));
    return iso(end);
  }

  function build(trade, closes, now, strike, ko) {
    const first = trade.firstObservation || offsetDays(trade.tradeDate, 1);
    const inferredEnd = trade.tenor ? endOfTenor(trade.tradeDate, trade.tenor) : null;
    const endByDate = trade.lastObservation || trade.maturity || inferredEnd;
    const dayLimit = trade.lastObservation ? null : trade.tradingDays;
    const end = endByDate || (dayLimit ? lastCalendarDate : offsetDays(now.date, 30));
    const cutoff = trade.eventDate && trade.eventDate < end ? trade.eventDate : end;
    const last = cutoff < lastCalendarDate ? cutoff : lastCalendarDate;
    const recorded = new Map(trade.purchases.map(entry => [entry.date, entry]));
    const rows = [];

    for (let date = first < firstCalendarDate ? firstCalendarDate : first; date <= last; date = offsetDays(date, 1)) {
      if (!session(date)) continue;
      const complete = sessionComplete(date, now);
      const close = complete ? closes?.get(date) ?? null : null;
      let result = complete ? 'missing' : 'scheduled';
      if (close !== null) result = close >= ko - 4 * Number.EPSILON * ko ? 'candidate' : 'below';
      if (trade.status === 'ko' && date === trade.eventDate) result = 'confirmed';
      const planned = close !== null && close < strike && trade.belowShares ? trade.belowShares : trade.dailyShares;
      rows.push({date, close, result, planned, purchase: recorded.get(date)});
      if (dayLimit && first >= firstCalendarDate && rows.length >= dayLimit) break;
    }

    const firstCandidate = rows.find(row => row.result === 'candidate');
    const completeByCount = dayLimit && rows.length >= dayLimit;
    const uncovered = first < firstCalendarDate || first > lastCalendarDate ||
      (!completeByCount && (cutoff > lastCalendarDate || !endByDate && dayLimit && cutoff === lastCalendarDate));
    const preCandidate = firstCandidate ? rows.slice(0, rows.indexOf(firstCandidate)) : rows;
    const plannedToDate = preCandidate.reduce((sum, row) => sum + (row.result === 'below' ? row.planned : 0), 0);
    return {rows, firstCandidate, uncovered, hasTerm: !!(endByDate || dayLimit), plannedToDate};
  }

  const api = {clock, session, sessionComplete, build, projectObservations};
  if (typeof module !== 'undefined') module.exports = api;
  else root.AccumulatorDailySchedule = api;
})(typeof window !== 'undefined' ? window : globalThis);
