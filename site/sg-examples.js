// Local what-if calculations keyed to the illustrated reader, never PDF page numbers.
// All constants come from that reader. Only the simulated column changes.
export function example(pageNumber, amount) {
  const page = Number(pageNumber)
  function model(metric, period, input, note, lines) {
    const [label, unit, defaultValue, min, max, step] = input
    const n = amount === '' || amount == null ? NaN : Number(amount)
    const value = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaultValue
    const rows = lines(value).map(([item, base, test, places = 2, suffix = '']) => {
      const format = (x, digits = places, delta = false) => {
        const sign = Math.abs(x) < 0.5 * 10 ** -digits ? 0 : Math.sign(x)
        const rounded = Math.abs(x).toLocaleString('en-SG', {
          maximumFractionDigits: digits, minimumFractionDigits: digits === 4 && item.includes('USD/SGD') ? 4 : 0
        })
        return (sign < 0 ? '−' : sign > 0 && delta ? '+' : '') + rounded
      }
      const difference = test - base
      const differencePlaces = Math.abs(difference) > 1e-10 && Math.abs(difference) < 0.5 * 10 ** -places
        ? Math.min(8, Math.ceil(-Math.log10(Math.abs(difference))) + 1) : places
      return [item, format(base) + suffix, format(test) + suffix,
        format(difference, differencePlaces, true) + (suffix === '%' ? ' pp' : suffix)]
    })
    return {label, unit, defaultValue, min, max, step, amount:value, rows, note,
      columns:['Item', 'Base', 'Simulated', 'Change'], metric, period, market:'Singapore'}
  }
  const fx = ['Closing USD/SGD', 'S$ per US$1', 1.25, 0.8, 2, 0.005]
  const rate = x => ['USD/SGD', 1.3, x, 4]
  const gst = 0.09
  const nirc = 27.5228758645, operating = 130.04982209534
  const before = operating - 123.11993004507 - 23.3206476906
  const estimate = 4.176, budget = 'FY2026/27 · Budget estimate'
  switch (page) {
    case 10:
      return model('Budget balance sensitivity', 'FY2025/26 · audited base',
        ['Change in NIRC', '%', -5, -100, 100, 1],
        'Keep revenue from operations, expenditure and transfers fixed. This tests the recorded Budget contribution directly and excludes infrastructure adjustments.',
        a => {
          const revised = nirc * (1 + a / 100)
          return [['NIRC · S$bn', nirc, revised, 3], ['Combined revenue · S$bn', operating+nirc, operating+revised, 3],
            ['Budget balance · S$bn', before+nirc, before+revised, 3]]
        })
    case 11:
    case 12:
      return model('Corporate tax shortfall', budget,
        ['Corporate tax shortfall', '%', 10, 0, 100, 1],
        'Subtract the shortfall from the official S$4.176bn surplus estimate. All other entries stay fixed. The rounded component figures differ from the published total by S$1m.',
        a => {
          const loss = 37.768 * a / 100
          return [['Corporate tax · S$bn', 37.768, 37.768-loss, 4], ['Operating revenue · S$bn', 134.754, 134.754-loss, 4],
            ['Budget balance · S$m', estimate*1000, (estimate-loss)*1000, 2]]
        })
    case 14:
      return model('Matched invoices', 'One trade · US$100 sale',
        ['Fall in USD/SGD', 'SG cents', 5, 0, 25, 1],
        'Both invoices settle together. A lower USD/SGD reduces the cost of the US$90 purchase as well as the value of the US$100 sale. Only the US$10 margin is exposed.',
        a => [['Sales impact · S$', 0, -a], ['Cost impact · S$', 0, -0.9*a], ['Gross profit impact · S$', 0, -0.1*a]])
    case 15:
      return model('Invoice conversion', 'One US$10,000 sale', ['Invoice USD/SGD', ...fx.slice(1)],
        'A standard-rated sale before 9% GST. This is one invoice before input tax credits. Actual invoicing follows the applicable conversion rules.',
        x => [rate(x), ['Sale · S$', 13000, 10000*x], ['Output GST · S$', 1170, 10000*x*gst],
          ['Invoice including GST · S$', 14170, 10000*x*(1+gst)]])
    case 16:
      return model('Two sides of the FX quote', 'Illustrative bilateral rate', fx,
        'USD/SGD gives Singapore dollars per US dollar. Invert the quote to measure what S$1 buys. The Singapore dollar basket uses other currencies too.',
        x => [rate(x), ['US$ per S$1', 1/1.3, 1/x, 5], ['SGD gain against USD', 0, 100*(1.3/x-1), 2, '%']])
    case 19:
      return model('Who keeps the saving?', 'One appliance · before GST',
        ['Saving passed to shopper', '%', 50, 0, 100, 5],
        'The US$100 purchase moves from USD/SGD 1.3000 to 1.2500. Split the S$5 cost saving between the shopper and the seller. Volumes and local costs stay fixed.',
        a => [['Import cost · S$', 130, 125], ['Shelf price · S$', 160, 160-5*a/100],
          ['Gross profit · S$', 30, 35-5*a/100]])
    case 20:
      return model('Exporter profit', 'Simultaneous settlement', fx,
        'US$100,000 in sales less US$60,000 of imported inputs leaves US$40,000 exposed. Deduct S$45,000 of local costs. No hedge or volume change.',
        x => [rate(x), ['Sales · S$', 130000, 100000*x], ['Imported inputs · S$', 78000, 60000*x],
          ['Local costs · S$', 45000, 45000], ['Operating profit · S$', 7000, 40000*x-45000]])
    case 21:
      return model('Food import price response', 'Historical study · illustrative shocks',
        ['S$NEER appreciation', '%', 1, 0, 2, 0.1],
        'Both columns assume foreign food prices rise 1%. The base holds S$NEER steady. Linear scaling and addition are illustrations using the historical study. Retail CPI may respond differently.',
        a => [['Initial quarter', 0.18, 0.18-0.32*a, 3, '%'], ['After one year', 0.86, 0.86-0.63*a, 3, '%']])
    case 23:
      return model('Same-day liquidity', 'S$1bn of receipts',
        ['Government payments', 'S$bn', 0.5, 0, 2, 0.1],
        'Assume the same accounts and settlement day. Excess receipts reduce bank balances at MAS. No other flows or central bank response are modelled.',
        a => [['Receipts · S$bn', 1, 1], ['Payments · S$bn', 1, a],
          ['Net government inflow · S$bn', 0, 1-a], ['Change in bank balances · S$bn', 0, a-1]])
    case 25:
      return model('MAS spot purchase', 'Hypothetical US$1bn purchase', ['Trade USD/SGD', ...fx.slice(1)],
        'At the transaction price, foreign assets and bank deposit liabilities increase equally. This example excludes subsequent valuation and funding effects.',
        x => [rate(x), ['Assets added · S$bn', 1.3, x, 4], ['Liabilities added · S$bn', 1.3, x, 4], ['Immediate net gain · S$bn', 0, 0]])
    case 26:
      return model('Liquidity funding cost', 'One year · S$1bn balance',
        ['Annual funding rate', '%', 3, 0, 10, 0.25],
        'Use simple annual interest with a constant balance. This excludes income earned on foreign assets.',
        a => [['Funding rate', 1, a, 2, '%'], ['Interest cost · S$m', 10, 10*a]])
    case 28:
      return model('Foreign asset translation', 'US$100 held throughout', fx,
        'No interest, cash flow or hedge. Only the reporting currency changes. The US dollar balance stays intact.',
        x => [rate(x), ['Holding · US$', 100, 100], ['Translated value · S$', 130, 100*x]])
    case 32:
      return model('Remove the translation gain', 'FY2023/24 · rounded figures',
        ['Currency effect', 'S$bn', 0, -5, 5, 0.1],
        'Replace the S$1.7bn gain within the S$3.8bn result. Hold all other items fixed. A negative input represents a loss.',
        a => [['Currency effect · S$bn', 1.7, a], ['Net result · S$bn', 3.8, 3.8-1.7+a]])
    case 35:
      return model('Three equal payments', 'FY2025/26 charge alone',
        ['Statutory charge', 'S$m', 900, 0, 3000, 1],
        'Divide the assumed charge by three before rounding. This isolates one charge. Other years and other boards can add to the actual amount paid.',
        a => [['Charge · S$m', 1001, a], ...['FY2026/27','FY2027/28','FY2028/29'].map(y=>[y+' · S$m', 1001/3, a/3, 3])])
    case 40:
      return model('Compound a US$1m investment', '20 years · constant nominal return',
        ['Annual return', '%', 4.6, -10, 15, 0.1],
        'Use the published 5.6% annualised USD figure as a constant rate for illustration. There are no interim flows or adjustments for inflation. This does not reconstruct GIC’s annual results.',
        a => [['Annual return', 5.6, a, 2, '%'], ['Ending value · US$', 1e6*(1+5.6/100)**20, 1e6*(1+a/100)**20, 0]])
    case 45:
      return model('Unhedged SGD return', 'One year · 5% USD gain', fx,
        'Start with US$100,000 at 1.3000 and finish with US$105,000. The exact break-even rate is 1.3000 ÷ 1.05. Excludes tax, fees and hedging.',
        x => [rate(x), ['Ending value · S$', 136500, 105000*x], ['Profit or loss · S$', 6500, 105000*x-130000],
          ['SGD return', 5, (105000*x/130000-1)*100, 2, '%']])
    case 48:
      return model('Reserve spending ceiling', 'Illustrative smoothed net asset base',
        ['Smoothed net assets', 'S$bn', 95, 0, 200, 1],
        'Each ceiling is a separate case. Multiply net assets by the stated real rate and 50%. The S$100bn starting value is illustrative. The separate net income component is excluded.',
        a => [['Net assets · S$bn', 100, a], ['Ceiling at 4% · S$bn', 2, a*0.04*0.5, 4],
          ['Ceiling at 3.5% · S$bn', 1.75, a*0.035*0.5, 4]])
    case 49:
      return model('NIRC and the Budget', budget,
        ['Change in estimated NIRC', '%', -5, -100, 100, 1],
        'The official estimate is the base. Change NIRC alone, keeping receipts from operations, spending and transfers fixed. This does not estimate how FX feeds into NIRC.',
        a => {
          const revised = 28.482 * (1+a/100)
          return [['NIRC · S$bn', 28.482, revised, 4], ['Combined revenue · S$bn', 163.236, 134.754+revised, 4],
            ['NIRC share', 100*28.482/163.236, 100*revised/(134.754+revised), 2, '%'],
            ['Budget balance · S$bn', estimate, estimate+(revised-28.482), 4]]
        })
    default:
      return null
  }
}
