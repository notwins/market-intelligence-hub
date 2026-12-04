// Investor decisions shown before the full scenario tables.
(function (root) {
  'use strict';

  function create(panel, {model, quotes, ui, enabled, element, makeTable, appendRow, money, sharePrice,
    whole, percentage, ranked, noteIndices, putIndices}) {
    const get = part => panel.querySelector('[data-investor-' + part + ']');
    const routes = [105, 110, 115, 120];
    const routeFor = index => noteIndices.includes(index) ? noteIndices.indexOf(index) :
      ({0:0, 1:0, 11:1, 12:2, 13:3})[index];
    const memo = {};
    let state;

    function table(target, title, headings, entries, note) {
      const {wrap, body} = makeTable(title, headings);
      wrap.classList.add('gp-investor-table');
      entries.forEach(([key, ...cells]) => appendRow(body, key, cells));
      if (note) get(target).replaceChildren(element('p', note, 'gp-meta'), wrap);
      else get(target).replaceChildren(wrap);
    }

    function shortfall(failure, interval) {
      if (!failure) return 'None on this path';
      return 'M' + Math.ceil(failure.day / interval) + ' · ' + failure.kind + ' · ' +
        money(failure.required - failure.available) + ' short (' + money(failure.required) + ' required)';
    }

    function funding() {
      const {settings, comparison} = state;
      const {scenario, run} = state.stress;
      const rows = enabled().map(index => {
        const items = scenario.months.map(month => month.results[index]);
        const end = items.at(-1);
        const worst = items.reduce((low, item) => Math.min(low, item.pnl), 0);
        const trough = items.findIndex(item => item.pnl === worst) + 1;
        const initial = scenario.openingAccus[routeFor(index)];
        const put = run.puts[putIndices.indexOf(index)];
        const cashAtLoss = worst ? items[trough - 1] : null;
        const peakShares = Math.max(initial?.committed ?? 0, ...items.map(item => Math.max(item.committed ?? 0, item.committedDuring ?? 0)));
        const peakCash = Math.max(initial?.reserved ?? 0,
          ...items.map(item => item.reserved ?? (item.committedDuring ?? 0) * (put?.strike ?? 0)));
        return [ui[index].label, worst ? element('strong', money(worst) + ' · M' + trough, 'gp-loss') : money(0),
          percentage(worst / comparison.capital * 100), (cashAtLoss ? money(cashAtLoss.unencumbered ?? cashAtLoss.cash) : '—') +
          ' / ' + money(end.unencumbered ?? end.cash), money(peakCash),
          whole.format(peakShares) + ' / ' + whole.format(end.committed ?? 0), whole.format(end.shares),
          element('span', shortfall(end.fundingFailure, settings.interval), end.fundingFailure ? 'gp-loss' : '')];
      });
      table('funding', 'Funding and downside at month ends', ['Strategy', 'Largest loss from entry', 'Loss %', 'Free cash · at loss / end',
        'Peak cash tied up', 'Shares still committed · peak / end', 'Shares held or due at end', 'First cash shortfall'],
      rows, 'Tested through month ' + settings.months +
        '. Cash-secured puts are blocked before sale if full collateral is unavailable. Open Accu reserves are valued at face value.');
    }

    function explanation() {
      const {scenario, checkpoint, comparison, settings, active} = state;
      const month = scenario.months[checkpoint];
      const indices = enabled();
      const marks = ranked(indices.map(index => month.results[index]));
      const names = tag => indices.filter((_, i) => marks[i]?.label === tag).map(index =>
        ui[index].label + ' ' + percentage(month.results[index].pnl / comparison.capital * 100));
      const firstKos = noteIndices.map((index, i) => {
        const result = month.results[index];
        const first = result.firstKo;
        return routes[i] + '% ' + (first ? 'KO in M' + Math.ceil(first.day / settings.interval) + ' at ' + sharePrice(Math.round(first.mark * 100))
          : result.fundingFailure ? 'funding blocked' : 'no KO through M' + (checkpoint + 1));
      });
      const baseline = month.accus[0];
      const lastLeg = baseline.legs.at(-1);
      const bestNote = month.accus.map((item, i) => ({item, i})).filter(({item}) => item.legs.length)
        .sort((a, b) => b.item.netGain - a.item.netGain)[0];
      const noteComment = lastLeg ? 'The 105% route paid ' + money(baseline.cost) + ' for ' + whole.format(baseline.shares) +
        ' shares bought or due. Its latest note opened at ' + sharePrice(Math.round(lastLeg.spot * 100)) +
        ' with a ' + sharePrice(Math.round(lastLeg.terms.strike * 100)) + ' buy strike.' : 'The cash limit blocked the 105% opening note.';
      get('explanation').replaceChildren(
        element('h4', model.presets[active].name + ' · M' + (checkpoint + 1) + ' at ' + money(month.mark)),
        element('p', (names('Best 1').length ? 'Leaders · ' + [...names('Best 1'), ...names('Best 2')].join(' / ') : 'Funded plays are tied.') +
          (names('Worst 1').length ? '. Lowest · ' + [...names('Worst 1'), ...names('Worst 2')].join(' / ') + '.' : '')),
        element('p', firstKos.join(' · '), 'gp-meta'),
        element('p', noteComment + (bestNote ? ' Best funded standalone Accu · ' + routes[bestNote.i] + '% (' +
          money(bestNote.item.netGain) + ').' : ''))
      );
    }

    function ledger() {
      const {scenario, checkpoint, settings} = state;
      const selected = get('route').value;
      const snapshots = [scenario.openingAccus, ...scenario.months.slice(0, checkpoint + 1).map(month => month.accus)];
      const rows = [];
      snapshots.forEach((notes, month) => notes.forEach((note, route) => {
        if (selected !== 'all' && Number(selected) !== route) return;
        const previous = snapshots[month - 1]?.[route];
        note.legs.forEach((leg, index) => {
          const last = previous?.legs[index];
          if (last && last.status !== 'Open') return;
          const next = note.legs[index + 1];
          const newShares = leg.acquired - (last?.acquired ?? 0);
          rows.push(['M' + month + ' · ' + routes[route] + '% · Note ' + (index + 1),
            sharePrice(Math.round(leg.spot * 100)), sharePrice(Math.round(leg.terms.strike * 100)),
            sharePrice(Math.round(leg.terms.ko * 100)), leg.entryDay === leg.endDay ? '—' :
              sharePrice(Math.round(leg.mark * 100)) + ' · day ' + leg.endDay,
            whole.format(newShares), money(leg.spent - (last?.spent ?? 0)),
            next ? sharePrice(Math.round(next.terms.strike * 100)) : '—',
            leg.entryDay === leg.endDay ? 'Opened' : leg.status]);
        });
        if (note.fundingFailure && !previous?.fundingFailure) {
          rows.push(['M' + month + ' · ' + routes[route] + '%', '—', '—', '—', '—', '—', '—', '—',
            shortfall(note.fundingFailure, settings.interval)]);
        }
      }));
      table('ledger', 'Month-by-month accumulator trade ledger', ['Checkpoint · route', 'Opening spot', 'Buy strike',
        'KO barrier', 'Observed fixing', 'New shares bought or due', 'New share cost', 'Next strike', 'Outcome'], rows,
      'Opening and rollover rows share the same checkpoint when a KO releases cash and the next note opens immediately.');
    }

    function atFinalMark(item, mark, capital) {
      return item ? item.cash + item.shares * mark + (item.reserved ?? 0) - (item.call?.liability ?? 0) : capital;
    }

    function tradeName(index, now, prior) {
      if (now.fundingFailure && !prior?.fundingFailure) return now.fundingFailure.kind.toLowerCase() + ' blocked';
      if ((now.assigned ?? 0) > (prior?.assigned ?? 0)) return 'full put assignment';
      if ((now.called ?? 0) > (prior?.called ?? 0) || (now.call?.sold ?? 0) > (prior?.call?.sold ?? 0)) return 'shares called away';
      if ((now.decu?.sold ?? 0) > (prior?.decu?.sold ?? 0)) return 'scheduled Decu sale';
      if ((now.notes ?? 0) > (prior?.notes ?? 0) && prior) return 'Accu rollover';
      if (now.notes) return 'Accu buying at its strike';
      if (index === 6) return 'DCA purchase';
      if (index === 5) return 'opening share purchase';
      if (now.callPremium > (prior?.callPremium ?? 0)) return 'call premium';
      return 'put premium';
    }

    function samePaths() {
      const {comparison, settings} = state;
      const {scenarios} = state.same;
      const codes = ['AAACCC', 'CCCAAA', 'ACACAC'];
      const titles = ['Best 1', 'Best 2', 'Worst 1', 'Worst 2'];
      const final = scenarios[0].months[5].mark;
      const indices = enabled();
      const marks = scenarios.map(scenario => ranked(indices.map(i => scenario.months[5].results[i])));
      const rows = titles.map(tag => [tag, ...scenarios.map((scenario, pathIndex) => {
        const cell = element('div');
        indices.filter((_, i) => marks[pathIndex][i]?.label === tag).forEach(index => {
          const item = scenario.months[5].results[index];
          let change = 0, monthOfChange = 0, driver = '';
          for (let month = 0; month < 6; month++) {
            const now = scenario.months[month].results[index];
            const prior = scenario.months[month - 1]?.results[index];
            const own = atFinalMark(now, final, comparison.capital) - atFinalMark(prior, final, comparison.capital);
            let difference = own;
            if (pathIndex) {
              const baseline = scenarios[0].months[month].results[index];
              const baselinePrior = scenarios[0].months[month - 1]?.results[index];
              difference -= atFinalMark(baseline, final, comparison.capital) - atFinalMark(baselinePrior, final, comparison.capital);
            }
            if (Math.abs(difference) > Math.abs(change)) {
              change = difference;
              monthOfChange = month + 1;
              driver = own === 0 && pathIndex ? 'different trades vs AAACCC' : tradeName(index, now, prior);
            }
          }
          cell.append(element('strong', ui[index].label + ' · ' + money(item.pnl) + ' · ' +
            percentage(item.pnl / comparison.capital * 100)), element('small', monthOfChange ?
            'M' + monthOfChange + ' · ' + driver + ' · ' + money(change) : 'No change in ending wealth'));
        });
        return cell.childElementCount ? cell : '—';
      })]);
      rows.push(['Monthly DCA', ...scenarios.map(scenario => money(scenario.months[5].results[6].pnl))],
        ['Outright', ...scenarios.map(scenario => money(scenario.months[5].results[5].pnl))]);
      table('paths', 'Three paths to the same month-six closing price', ['Rank at M6', ...codes], rows,
        'Every path starts and ends at $150 with ' + money(comparison.capital) +
        ' and the same ' + Math.max(6, settings.months) + '-month DCA schedule. The driver shows the largest month’s contribution to ending wealth for AAACCC and the largest difference versus AAACCC for the other paths.');
    }

    function exits() {
      const {settings, comparison, scenario, checkpoint, stress} = state;
      const source = get('shares-source').value;
      const useStress = get('exit-path').value === 'stress';
      const market = useStress ? stress.scenario : scenario;
      const assumptions = useStress ? stress.settings : settings;
      const putSheet = useStress ? stress.run.puts : comparison.puts;
      const horizon = (checkpoint + 1) * settings.interval;
      let entry, strike;
      panel.querySelectorAll('[data-investor-manual]').forEach(label => { label.hidden = source !== 'manual'; });
      const message = text => get('exits').replaceChildren(element('p', text, 'gp-meta'));
      if (source === 'manual') {
        const shares = get('shares'), start = get('start');
        if (![shares, start].every(input => input.validity.valid && Number.isFinite(input.valueAsNumber))) {
          return message('Enter a whole share count and starting checkpoint.');
        }
        entry = {day:start.valueAsNumber * settings.interval, shares:shares.valueAsNumber};
      } else if (source === 'accu') {
        const leg = market.months[checkpoint].accus[0].legs.find(position => position.status !== 'Open' &&
          position.eligibleShares * position.mark >= 160000 && position.endDay < market.stopDay);
        if (!leg) return message('The 105% Accu has no eligible settled lot by this checkpoint. Choose another source or enter your settled shares.');
        entry = {day:leg.endDay, shares:leg.eligibleShares};
        strike = settings.decuStrikeMode === 'entry' ? settings.decu.strike * leg.mark /
          (assumptions.decuReference ?? settings.spot + 3 * settings.rise) : settings.decu.strike;
      } else {
        const put = market.months[checkpoint].results[Number(source)];
        if (!put.assigned) return message('This put has no full assignment by the selected checkpoint. Try the funding stress path or a later checkpoint.');
        entry = {day:put.firstAssignment * settings.interval, shares:put.assigned};
        strike = putSheet[putIndices.indexOf(Number(source))].ko / 100;
      }
      if (entry.day > horizon) return message('Choose a starting checkpoint on or before the comparison checkpoint.');
      const input = get('strike');
      if (!input.validity.valid) return message('Enter a valid common sell strike.');
      strike = Math.round((input.valueAsNumber || strike || settings.decu.strike) * 100) / 100;
      const choices = model.exits(market, assumptions, entry.day, entry.shares, horizon, strike);
      table('exits', 'Three exit choices on a matched lot of shares', ['Choice', 'Call premiums', 'Sale proceeds',
        'Shares remaining', 'Open call liability', 'Ending wealth', 'Difference vs holding', 'Activity'],
      choices.map(item => [item.name, money(item.premium), money(item.proceeds), whole.format(item.shares),
        money(item.liability), money(item.wealth), money(item.delta), item.comment]),
      'All three take the same ' + whole.format(entry.shares) + ' shares on trading day ' + entry.day +
        ' at ' + sharePrice(Math.round(market.path[entry.day] * 100)) + '. Common sell strike ' +
        sharePrice(Math.round(strike * 100)) + '. Existing cash and pre-entry premiums are identical and excluded.');
    }

    function sensitivity() {
      const {settings, comparison, scenario, checkpoint} = state;
      const input = get('low-iv');
      if (!input.validity.valid || !Number.isFinite(input.valueAsNumber)) {
        get('volatility').replaceChildren(element('p', 'Enter a valid lower implied volatility.', 'gp-meta'));
        return;
      }
      const labels = settings.chain ? ['Pasted chain', 'Flat ' + input.valueAsNumber + '% IV'] :
        ['Flat ' + (settings.iv * 100).toFixed(1) + '% IV', 'Flat ' + input.valueAsNumber + '% IV'];
      const cases = [settings, {...settings, iv:input.valueAsNumber / 100, chain:undefined}];
      const indices = enabled();
      const rows = cases.flatMap((terms, source) => [0, .25, .5, 1].map(haircut => {
        const run = model.compare([scenario.code], {...terms, haircut, capitalLimit:comparison.capital}, quotes);
        const values = run.scenarios[0].months[checkpoint].results;
        const best = Math.max(...indices.filter(i => values[i].fundingFailure?.day !== 0).map(i => values[i].pnl));
        const leaders = indices.filter(i => values[i].pnl === best && values[i].fundingFailure?.day !== 0);
        return [labels[source] + ' · ' + Math.round(haircut * 100) + '%',
          ...run.puts.map((put, i) => {
            const cell = element('div');
            const cash = put.strike * 100 * put.contracts;
            const result = values[putIndices[i]];
            cell.append(element('strong', sharePrice(put.credit) + ' premium · ' + sharePrice(put.strike - put.credit) + ' break-even'),
              element('small', whole.format(put.contracts) + ' contracts · ' + money(cash) + ' collateral'),
              element('small', result.fundingFailure?.day === 0 ? 'Opening put blocked' :
                'M' + (checkpoint + 1) + ' P&L ' + money(result.pnl) + ' · ' + percentage(result.pnl / comparison.capital * 100)));
            return cell;
          }),
          leaders.map(i => ui[i].label).join(' / ') + ' · ' + percentage(best / comparison.capital * 100)];
      }));
      table('volatility', 'Short put volatility and premium haircut comparison', ['IV · time-value haircut',
        '105% route', '110% route', '120% route', 'Leader at selected checkpoint'], rows,
      'The haircut applies to time value. Break-even uses the first premium. Collateral covers full assignment before any premium credit. The winner uses gross P&L through the selected month.');
    }

    function render(settings, comparison, active, checkpoint) {
      const scenario = comparison.scenarios[active];
      if (memo.comparison !== comparison) {
        const fixed = {...settings, capitalLimit:comparison.capital, spot:150, decuReference:settings.spot + 3 * settings.rise};
        const stressSettings = {...fixed, rise:30};
        const stressRun = model.compare(['CC'], stressSettings, quotes);
        memo.stress = {run:stressRun, scenario:stressRun.scenarios[0], settings:stressSettings};
        memo.same = model.compare(['AAACCC', 'CCCAAA', 'ACACAC'],
          {...fixed, rise:10, months:Math.max(6, settings.months)}, quotes);
        memo.comparison = comparison;
      }
      state = {settings, comparison, active, checkpoint, scenario, stress:memo.stress, same:memo.same};
      funding();
      explanation();
      ledger();
      samePaths();
      exits();
      sensitivity();
    }

    get('route').addEventListener('change', () => state && ledger());
    ['shares-source', 'shares', 'start', 'strike', 'exit-path'].forEach(part =>
      get(part).addEventListener('change', () => state && exits()));
    get('low-iv').addEventListener('change', () => state && sensitivity());
    return {render, clear() { state = undefined; get('funding').replaceChildren(); }};
  }

  root.AccumulatorInvestor = {create};
})(globalThis);
