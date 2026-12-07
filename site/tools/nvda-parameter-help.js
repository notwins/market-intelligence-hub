'use strict';

// The examples use hypothetical prices and the simulator's own execution rules.
const parameterHelp = {
 spot:{
  effect:'Sets the NVDA reference for entry purchases, strikes and knock-out (KO) levels. The separately editable trade-day close controls the first daily observation.',
  math:'Entry strike or KO = entry spot × selected percentage ÷ 100.',
  when:'At entry. A later trade uses its own opening price if its rule calls for a new strike or KO. Changing this global does not scale fixed US-dollar thresholds.',
  examples:[
   ['90% entry strike','US$150 × 90% = US$135.'],
   ['120% accumulator KO','US$150 × 120% = US$180.'],
   ['90% decumulator KO','US$150 × 90% = US$135.']
  ]
 },
 tradeClose:{
  effect:'Sets the first modeled close independently of the entry reference. A blank value uses the entry spot.',
  math:'Daily observation starts on the trade-day close. Compare that close with the original KO barrier, using the entry reference to set the barrier.',
  when:'For an opening or rollover ticket, the trade-day close may trigger KO immediately. Any guaranteed deliveries still apply.',
  examples:[
   ['ACCU at its upper KO','US$150 reference × 120% = US$180 KO. A trade-day close of US$180 triggers KO.'],
   ['DECU at its lower KO','US$150 reference × 90% = US$135 KO. A trade-day close of US$135 triggers KO.']
  ]
 },
 capital:{
  effect:'Gives every strategy the same starting cash. It sizes the initial share order, each put or DCA sleeve, and the funded accumulator.',
  math:'Profit or loss = available cash + reserved cash + share value + signed open-position value − starting capital.',
  when:'At entry for sizing and whenever the simulator calculates P&L. Each strategy starts with its own full allocation.',
  examples:[
   ['Buy & hold','US$300,000 ÷ US$150 = 2,000 shares at a 100% allocation.'],
   ['12 put expiries','US$300,000 ÷ 12 = US$25,000 cash per expiry.']
  ]
 },
 globalRollBelow:{
  effect:'Supplies a fallback price for eligible rebuys and rollovers. A row override or its strategy-group default takes priority.',
  math:'Effective price = row override, otherwise strategy-group default, otherwise this global price.',
  when:'After a qualifying trade closes. The active trading rule sets the timing and whether equality is allowed.',
  examples:[
   ['Inherited US$180','A strict rollover can pass at US$179 and fails at US$180.'],
   ['Monthly covered call','The built-in group default is US$150. A US$180 global setting leaves that default at US$150.'],
   ['Row override','A US$170 row limit takes priority over the US$180 global limit.']
  ]
 },
 cashCarryRate:{
  effect:'Sets interest on available cash. The global cash benchmark uses this rate too.',
  math:'Daily rate = (1 + annual rate ÷ 100)^(1 ÷ 252) − 1. Daily interest = available cash × daily rate.',
  when:'Each model trading day while Cash interest is On. Reserved put cash has a separate rate.',
  examples:[['4% for 252 days','US$300,000 held entirely in cash grows to US$312,000.']]
 },
 cashCarryEnabled:{
  effect:'Turns the global cash carry rate on or off. Explicit cash-row rates and the reserved put cash rate are separate settings.',
  math:'Effective global rate = entered cash rate when On, or 0% when Off.',
  when:'Every day for available cash and at each valuation of the global cash benchmark.',
  examples:[
   ['On at 4%','US$300,000 held in the global cash row for 12 months earns US$12,000.'],
   ['Off','The global cash row earns US$0. An explicit 2% cash row still earns US$6,000 over 12 months.']
  ]
 },
 iv:{
  effect:'Sets the implied volatility used for theoretical opening option premiums and open entry-position values. Higher IV generally raises standard option premiums and the cost to close a short option.',
  math:'The option model uses spot, strike, time remaining, IV ÷ 100 and the pricing rate. Short-option mark = −model premium per share × shares covered.',
  when:'When a leg opens on day zero and while it is open. An entered opening bid replaces its theoretical entry premium. This field does not change the scenario’s price path.',
  examples:()=>[
   ['50% IV',callPriceExample(50,4,1)],
   ['40% IV',callPriceExample(40,4,1)]
  ]
 },
 renewalIV:{
  effect:'Sets implied volatility for options opened after day zero and for marks on renewed structures, including new decumulator overlays.',
  math:'New option premium = model value per share at the new IV × shares covered. Open structures use this IV in their barrier-pricing tree.',
  when:'When a later option is sold or a later structure is opened, and at each subsequent valuation while it stays open.',
  examples:[
   ['Initial versus later trade','At entry IV of 50% and rollover IV of 40%, the entry option uses 50%. A later put or rewritten call uses 40%.'],
   ['Rolled accumulator','A ticket reopened after KO uses 40% for its open-position mark. Its actual share purchases still follow the new strike and KO.']
  ]
 },
 rollEnabled:{
  effect:'Allows or blocks accumulator re-entry after KO for Standard, Overlay and Retracement modes. Plain accumulators open one ticket.',
  math:'Re-entry requires this switch, an eligible mode and close, sufficient free cash and a ticket amount at least equal to the minimum.',
  when:'After accumulator KO and before month 12. Scheduled maturity alone does not start another accumulator. An overlay can still open from qualifying shares already held.',
  examples:[
   ['On','An eligible KO close can open a new ticket if its wait and price terms pass and the ticket is large enough.'],
   ['Off','After KO, the simulator releases unused principal and retains shares already delivered.']
  ]
 },
 'global:rate':{
  effect:'Sets the risk-free rate used in theoretical option and structure valuations. Cash income uses the separate cash-interest settings.',
  math:'In Black–Scholes, present value of strike = strike × e^(−annual pricing rate × years), with the rate entered as a decimal.',
  when:'When the simulator calculates theoretical premiums and open-position values.',
  examples:[
   ['4%, one year','US$150 × e^(−0.04 × 1) ≈ US$144.12 present value of strike.'],
   ['0%, one year','US$150 × e^0 = US$150 present value of strike.']
  ]
 },
 collRate:{
  effect:'Sets interest earned on cash reserved for cash-secured puts. The model credits the interest to available cash.',
  math:'Daily interest = reserved put cash × [(1 + annual rate ÷ 100)^(1 ÷ 252) − 1].',
  when:'On days with reserved put cash, up to and including the settlement day before the collateral is used or released. This rate is independent of the free-cash switch.',
  examples:[
   ['0%','US$13,500 of reserved cash earns US$0.'],
   ['4%','US$13,500 of reserved cash earns about US$2.10 for one trading day.']
  ]
 },
 minTicket:{
  effect:'Sets the default minimum deal size for both accumulators and decumulators. A strategy row can set its own minimum.',
  math:'Ticket amount = whole shares per month × tenor × strike. Compare that amount with the minimum after share rounding.',
  when:'Every time the simulator tries to open or reopen a structure, including an overlay.',
  examples:[
   ['Eligible','100 shares × 12 months × US$135 = US$162,000. This clears a US$160,000 minimum.'],
   ['Too small','98 × 12 × US$135 = US$158,760. The trade stays closed.']
  ]
 },
 decOverlayMin:{
  effect:'Sets the default minimum market value of shares needed to activate a Decumulator overlay. An overlay row can override it.',
  math:'Holdings value = shares already held × current NVDA close. Holdings must be at least the minimum.',
  when:'On eligible daily closes before month 12, after processing any share deliveries for that close. The spot gate and the decumulator’s own ticket minimum also apply.',
  examples:[
   ['Threshold met','1,000 shares × US$160 = US$160,000. The holdings test passes at US$160,000.'],
   ['Below threshold','800 shares × US$180 = US$144,000. The holdings test fails at US$160,000.']
  ]
 },
 monitor:{
  effect:'Controls how often the simulator checks the KO barrier for accumulators and decumulators.',
  math:'An observed close at or above the accumulator barrier triggers KO. A close at or below the decumulator barrier triggers KO.',
  when:'Daily close checks every modeled trading close from the trade day, including the first trade-day close. Month-end close checks scenario days 21, 42, 63 and so on. Scheduled settlements still use their own timetable.',
  examples:[
   ['Exactly at KO','An accumulator closes at its US$180 KO barrier on day 9. Daily observation triggers KO.'],
   ['Touches then reverses','Day 9 closes at US$180, then day 21 closes at US$175. Month-end observation misses that US$180 touch.']
  ]
 },
 settlement:{
  effect:'Sets how often a live accumulator or decumulator delivers shares on schedule. KO or maturity can create a settlement between scheduled dates.',
  math:'Shares due at a scheduled settlement = elapsed whole ticket months × shares per month − shares already delivered.',
  when:'Every one, two or three model months from the ticket’s start. A model month is 21 trading days. KO settles on the trigger close.',
  examples:[
   ['Monthly','At 100 shares per month, 100 settle in M1 and 100 more in M2.'],
   ['Every two months','At the same share rate, 200 settle at M2 if the ticket is still open.'],
   ['Maturity between schedules','With a five-month ticket and two-month settlement, the last 100 shares settle in M5.']
  ]
 },
 lag:{
  effect:'Adds a trading-day wait after an accumulator knocks out before a new ticket can open. It does not delay release of unused principal in the simulator.',
  math:'First eligible day = KO day + wait. Retracement mode uses at least one trading day even when the wait is zero.',
  when:'After KO. Cash, price and ticket-size tests still apply on the first eligible close and later.',
  examples:[
   ['Zero days','A standard accumulator knocked out on day 21 can reopen on day 21 if eligible.'],
   ['Two days','Day 21 KO + 2 trading days = day 23 at the earliest.'],
   ['Retracement with zero wait','The earliest close for a day 21 KO is day 22, subject to the pullback and ceiling.']
  ]
 },
 name:{
  effect:'Identifies the strategy in the comparison, ledger and rankings. A custom name helps distinguish variations on the same strategy.',
  math:'The simulator uses the strategy family and effective parameters to calculate the result. The label itself has no input to P&L.',
  when:'Built-in names reflect selected terms where shown. For a custom row, edit the name beside its help button and apply the changes.',
  examples:[['Custom label','“NVDA 115% KO · 6M” is a label. Set the KO to 115% and tenor to 6 months in their own fields.']]
 },
 'row:cash':{
  effect:'Keeps the entire starting capital in cash as a benchmark for the other strategies.',
  math:'Ending value = starting capital + earned interest. An explicit row rate earns simple interest. The global cash row compounds.',
  when:'Interest accrues over the time selected for the comparison.',
  examples:[
   ['Simple 2% for six months','US$300,000 × 2% × 6 ÷ 12 = US$3,000 interest. Ending value is US$303,000.'],
   ['Global 4% for six months','US$300,000 × 1.04^(6 ÷ 12) ≈ US$305,941 ending value.']
  ]
 },
 'row:stock':{
  effect:'Buy Shares holds whole NVDA shares through the scenario. Sell Shares starts with whole shares and sells them at the trade-day close.',
  math:'Ending value = shares held × ending NVDA price + available cash and its interest. Sale proceeds = shares sold × trade-day close.',
  when:'The controls start at entry. The model revalues remaining shares at each comparison date.',
  examples:[
   ['Shares rise','US$300,000 at US$150 buys 2,000 shares. At US$180 they are worth US$360,000, a US$60,000 gain.'],
   ['Shares fall','At US$120 those 2,000 shares are worth US$240,000, a US$60,000 loss.']
  ]
 },
 'row:dca':{
  effect:'Buys whole NVDA shares in monthly instalments when the close meets the row’s price rule.',
  math:'Divide the smaller of the sleeve budget and available cash by the monthly close, then round down to a whole share.',
  when:'At month-end, beginning in M1. Skipped cash remains available and the next sleeve keeps its own budget.',
  examples:[
   ['Buy','A US$25,000 sleeve at US$150 buys 166 shares and spends US$24,900.'],
   ['Skip','A US$181 close exceeds a US$180 cap, so the month buys zero shares.']
  ]
 },
 'row:call':{
  effect:'Holds NVDA shares and earns premium by selling a call on them. An assigned call caps the sale price at the strike.',
  math:'Premium received = option premium per share × shares covered. At assignment, sale proceeds = strike × shares delivered.',
  when:'Enters at the start. Assignment is modeled at expiry when the close is strictly above strike. Plain calls renew at unassigned expiry for up to their chosen tenor, limited to the months left. Rebuy modes follow their selected price and cost rules.',
  examples:[
   ['Assigned','100 shares with a US$165 strike deliver for US$16,500 if the expiry close is US$180. The opening premium is retained.'],
   ['Unassigned','At US$165 or below, the model keeps the shares and the premium.']
  ]
 },
 'row:put':{
  effect:'Receives premium for agreeing to buy NVDA shares if the put is assigned and reserves the required cash.',
  math:'Reserved cash = strike × covered shares. Premium received = premium per share × covered shares.',
  when:'Monthly ladders and single-expiry puts open at entry. Assignment is modeled at expiry below strike. Plain ladders keep released cash. Rolling ladders and single-expiry puts can renew each eligible unassigned expiry.',
  examples:[
   ['Assigned','One 100-share US$135 put reserves US$13,500. At a US$130 expiry close, it buys 100 shares for US$13,500.'],
   ['Unassigned','At US$135 or above, the model releases US$13,500 and keeps the opening premium.']
  ]
 },
 'row:acc':{
  effect:'Commits cash to buy NVDA gradually at a fixed strike per ticket. An upside KO ends the current ticket early and releases unused cash after settlement.',
  math:'Funded amount = shares per month × tenor × strike. At KO, the cumulative share count includes at least the guarantee, subject to ticket size.',
  when:'At entry, scheduled settlement, maturity or KO. Only eligible non-Plain rules can start a new accumulator after KO.',
  examples:[
   ['Entry','100 shares/month × 12 × US$135 = US$162,000 committed.'],
   ['Early KO with a 3-month guarantee','If 300 shares are due in total and none have previously settled, the ticket spends US$40,500 and releases US$121,500.']
  ]
 },
 accPreset:{
  effect:'Chooses one of the two rolling accumulator rows as the source for the paired ACCU ticket.',
  math:'The selected row supplies strike, KO, guaranteed months, tenor and ticket minimum.',
  when:'The paired strategy determines when the ticket opens and how it transitions to the DECU.',
  examples:[['120% KO preset','90% strike, 120% KO and 3 of 12 months guaranteed at default settings.'],
   ['110% KO preset','90% strike, 110% KO and 2 of 12 months guaranteed at default settings.']]
 },
 decPreset:{
  effect:'Chooses the standalone decumulator row that supplies the covered DECU ticket terms.',
  math:'The selected row supplies strike, downside KO, guaranteed months, tenor and ticket minimum.',
  when:'Matched fixing strategies use the 12-month DECU to match the default 12-month ACCU. The covered share requirement applies at opening.',
  examples:[['110% / 90% · 1/9','110% sale strike, 90% downside KO and one of nine months guaranteed.']]
 },
 lookbackDays:{
  effect:'Sets how many daily closes the combination uses to identify a high or low.',
  math:'Include the current close in the lookback. A low equals the minimum close. A high equals the maximum close.',
  when:'After a full window is available. Ten trading closes represent two model weeks.'
 },
 decGain:{
  effect:'Requires the share price to be at least this percentage above the average cost of settled shares before opening a decumulator.',
  math:'Required spot = average share cost × (1 + gain percentage ÷ 100).',
  when:'All DECU price, lookback, coverage and minimum ticket conditions must also pass.',
  examples:[['10% above cost','At US$150 average cost, spot must be at least US$165.']]
 },
 sellGain:{
  effect:'Sets the gain over average share cost that triggers the sale of all settled shares.',
  math:'Required spot = average share cost × (1 + gain percentage ÷ 100).',
  when:'Shares must be held, and any configured minimum exit price must also be exceeded.',
  examples:[['45% above cost','At US$130 average cost, the gain test passes from US$188.50.']]
 },
 exitAbove:{
  effect:'Adds a minimum share price for the sell-all rule.',
  math:'The close must be strictly above this price and meet the gain target.',
  when:'Leave blank to apply the gain target by itself.',
  examples:[['Above US$200','A US$200 close fails the price test. A US$200.01 close passes it.']]
 },
 'row:pair':{
  effect:'Runs accumulator and covered decumulator legs in the same cash-and-share portfolio.',
  math:'Reserve the maximum accumulator purchase cash and cover every decumulator delivery with settled shares. Each ticket has independent KO and settlement rules.',
  when:'The row rule controls which leg can open and when. Later tickets use their own entry reference.'
 },
 'row:dec':{
  effect:'Sells shares already held at a fixed strike per ticket. A downside KO limits later deliveries, subject to the guarantee.',
  math:'Monthly share count = holdings ÷ tenor, rounded down. Proceeds = shares delivered × strike.',
  when:'At scheduled settlements, maturity or KO. An eligible later close can start a new ticket after KO if the row permits it.',
  examples:[
   ['Scheduled sale','1,200 shares over 12 months size to 100 per month. At US$165 strike, one month pays US$16,500.'],
   ['Early KO with a 3-month guarantee','If 300 shares are due and none have settled, the sale pays US$49,500 and leaves 900 shares held.']
  ]
 },
 mode:{
  effect:'Changes what the strategy does after entry.',
  math:'A later trade runs only if the chosen mode permits it and its price, timing and funding tests pass.',
  when:'At the first expiry, assignment or KO that qualifies under the rule.',
  examples:[
   ['Covered calls','Plain writes once. Monthly rebuy can buy shares at the next monthly close after assignment. Fast rebuy can also buy on the assignment close.'],
   ['Cash-secured puts','Plain lets each expiry finish. Roll on eligibility can reuse an unassigned sleeve after expiry. Assigned shares are held.'],
   ['Accumulators','Plain opens one ticket. Roll can reopen after KO. Overlay can add a decumulator to shares already received. Retracement waits for a later pullback.']
  ]
 },
 strike:{
  effect:'Sets the contractual price at which shares are bought or sold when an option is assigned or a structure delivers.',
  math:'Strike in US dollars = opening spot × strike percentage ÷ 100.',
  when:'At the original entry and any later call write or decumulator opening. Renewed puts and accumulators use their separate rollover-strike setting.',
  examples:[
   ['Covered call','US$150 × 110% = US$165. A modeled expiry close above US$165 calls the shares away at US$165.'],
   ['Cash-secured put','US$150 × 90% = US$135. A modeled expiry close below US$135 assigns shares at US$135.'],
   ['Accumulator / decumulator','On a US$150 entry, a 90% accumulator buys at US$135 and a 110% decumulator sells at US$165 when shares are due.']
  ]
 },
 ko:{
  effect:'Sets the price barrier that ends an accumulator or decumulator early.',
  math:'KO barrier = this ticket’s opening spot × KO percentage ÷ 100.',
  when:'On a qualifying observation close after entry. An accumulator triggers at or above its KO. A decumulator triggers at or below its KO.',
  examples:[
   ['Accumulator','US$150 × 120% = US$180. An observed close of US$180 triggers KO.'],
   ['Decumulator','US$150 × 90% = US$135. An observed close of US$135 triggers KO.'],
   ['Reopened ticket','A new accumulator entered at US$160 with a 120% KO has a US$192 barrier.']
  ]
 },
 gm:{
  effect:'Sets the minimum number of months’ worth of shares due if a structure knocks out early. The simulator caps guaranteed months at the ticket tenor.',
  math:'At KO, cumulative shares = greater of guaranteed shares, accrued whole shares and prior deliveries, capped at total ticket shares. Additional shares = cumulative shares − prior deliveries.',
  when:'At KO. Scheduled deliveries before KO follow their own timetable.',
  examples:[
   ['Early KO','100 shares/month × 3 guaranteed months = 300 shares total even if only 100 have accrued.'],
   ['Late KO','If 350 shares accrued and 300 were delivered earlier, the KO settlement delivers 50 more.'],
   ['Zero guaranteed months','If 40 whole shares accrued and none were delivered earlier, 40 settle at KO.']
  ]
 },
 tenor:{
  effect:'Sets the length of a covered call or structure. For structures it also changes how many whole shares can be committed per month.',
  math:'Expiry or maturity = opening day + tenor × 21 model trading days. For an accumulator, shares per month = funded budget ÷ (strike × tenor), rounded down.',
  when:'Every time a call, accumulator or decumulator opens. At month 12, the comparison values positions still open beyond the horizon.',
  examples:[
   ['Covered call','A 4-month call opened on day zero expires on day 84.'],
   ['Accumulator sizing','At US$300,000 and US$135 strike, a 12-month ticket sizes to 185 shares per month. A 6-month ticket sizes to 370.']
  ]
 },
 rate:{
  effect:'Sets the annual simple-interest rate for one cash benchmark. A blank uses the global effective compounded rate.',
  math:'Explicit cash interest = starting capital × annual rate ÷ 100 × elapsed months ÷ 12.',
  when:'At each valuation of this cash row. An explicit rate continues to apply if global Cash interest is Off.',
  examples:[
   ['2% for six months','US$300,000 × 2% × 6 ÷ 12 = US$3,000.'],
   ['Explicit zero','At 0%, the row earns US$0 even if the global cash rate is 4%.']
  ]
 },
 allocation:{
  effect:'Sets the share of capital used to size starting whole shares. Any balance stays in available cash.',
  math:'Whole shares = (starting capital × allocation ÷ 100) ÷ entry spot, rounded down. Cash remaining = starting capital − shares × entry spot.',
  when:'At entry. Buy Shares holds the shares through the scenario. Sell Shares sells them at the trade-day close.',
  examples:[
   ['75% allocation','US$300,000 × 75% ÷ US$150 = 1,500 shares, with US$75,000 remaining.'],
   ['0% allocation','No shares are bought. The money stays in available cash.']
  ]
 },
 buyAbove:{
  effect:'Sets the highest NVDA close at which a monthly DCA buy may go through. A blank removes the price cap.',
  math:'Buy if monthly close is positive and at or below the cap. Above the cap, shares bought that month = 0.',
  when:'At each monthly close. A skipped budget stays in cash and does not increase the following month’s sleeve.',
  examples:[
   ['Exactly at US$180','At a US$180 monthly close, a US$25,000 sleeve buys 138 shares and leaves US$160 unused.'],
   ['Above US$180','At a US$181 monthly close, the simulator skips the purchase.']
  ]
 },
 sleevePct:{
  effect:'Sets the monthly DCA budget as a share of starting capital. A blank uses one twelfth of capital.',
  math:'Monthly budget = starting capital × sleeve percentage ÷ 100. Divide the smaller of available cash and monthly budget by spot, then round down.',
  when:'At each eligible monthly close, subject to the price cap and remaining cash.',
  examples:[
   ['Blank','US$300,000 ÷ 12 = US$25,000 per month.'],
   ['5% sleeve','US$15,000 ÷ US$150 = 100 shares if cash is available.'],
   ['Only US$1,000 free','At US$150 the same sleeve buys just 6 shares.']
  ]
 },
 ceiling:{
  effect:'Sets a row’s fixed price threshold for a rebuy or rollover. A blank inherits the applicable strategy-level or global price.',
  math:'Monthly call rebuy uses close ≤ price. Fast call rebuy, rolling puts and ceiling-enabled accumulator rollovers use close < price.',
  when:'After covered-call assignment, an unassigned put expiry or accumulator KO. Each mode has its own eligibility dates.',
  examples:[
   ['Monthly call at US$150','At an eligible monthly close of US$150, the rebuy can proceed.'],
   ['Fast call or rolling put at US$180','US$179 can pass the price test. US$180 fails it.'],
   ['Accumulator ceiling off','A standard or overlay accumulator ignores this price if its ceiling switch is Off. Retracement mode always checks it.']
  ]
 },
 rewriteAboveCost:{
  effect:'Controls whether a new call can be written on shares the strategy still holds after the prior call ends.',
  math:'With the rule On, current spot must be strictly above average purchase cost = share cost basis ÷ shares held. Premium does not reduce this cost for the test.',
  when:'When a non-Plain covered-call strategy is ready to rewrite on shares it already owns. A fresh eligible rebuy opens its call immediately.',
  examples:[
   ['On, cost US$150','US$151 passes. US$150 and US$149 wait.'],
   ['Off, cost US$150','US$149 passes the cost rule, subject to the other rewrite conditions.']
  ]
 },
 sleeves:{
  effect:'Sets the number of monthly expiries in a cash-secured put ladder. Fewer sleeves give each expiry more cash.',
  math:'Cash per expiry = starting capital ÷ number of expiries. In standard contract mode, contracts per expiry = cash per expiry ÷ (strike × 100), rounded down.',
  when:'All initial sleeves open at entry, with expiries from M1 to the selected final expiry.',
  examples:[
   ['12 expiries','US$300,000 ÷ 12 = US$25,000 per expiry. At a US$135 strike, that funds one 100-share contract per expiry.'],
   ['6 expiries','US$300,000 ÷ 6 = US$50,000 per expiry. At the same strike, that funds three standard contracts per expiry.']
  ]
 },
 rollTenor:{
  effect:'Sets the requested length of a replacement cash-secured put.',
  math:'Actual months = smaller of requested tenor and months remaining. Core rolling ladders cap each renewal at four months.',
  when:'At unassigned expiry if the strategy has enough cash and meets its applicable price rules.',
  examples:[
   ['M4 expiry','At a 2-month rollover tenor, the new put expires in M6.'],
   ['M11 expiry','The same 2-month setting is shortened to 1 month, ending in M12.']
  ]
 },
 rollStrike:{
  effect:'Sets the strike of an eligible replacement put or accumulator from the new opening spot.',
  math:'New strike = re-entry spot × rollover strike percentage ÷ 100.',
  when:'At the roll. The simulator also resizes from available funding. A put is capped at its previous size and the cash allowed for its sleeve.',
  examples:[
   ['90% at US$170','US$170 × 90% = US$153 on the new ticket.'],
   ['95% at US$170','US$170 × 95% = US$161.50, increasing the cost per share if assigned or delivered.']
  ]
 },
 minimum:{
  effect:'Overrides the global structure ticket minimum for one row. When an overlay uses this decumulator row as its template, it uses this minimum too.',
  math:'Eligible if shares per month × tenor × strike is at least the effective minimum, after sizing in whole shares.',
  when:'At first opening and at any eligible reopening. Clearing the minimum is one of the entry tests.',
  examples:[
   ['Blank','The row uses the global minimum, for example US$160,000.'],
   ['US$200,000 override','A US$180,000 ticket passes the US$160,000 global default but fails this row’s US$200,000 minimum.']
  ]
 },
 useCeiling:{
  effect:'Controls whether a Standard or Overlay accumulator checks its rollover ceiling.',
  math:'Apply requires a positive close strictly below the effective ceiling. Off still requires a positive close and the other rollover conditions.',
  when:'After KO on an eligible close. Retracement mode always uses its price ceiling.',
  examples:[
   ['Apply at US$180','A US$180 close fails the ceiling test.'],
   ['Off at US$180','The same close passes the price check if the other tests pass.']
  ]
 },
 retracePct:{
  effect:'Sets the pullback required before a Complex 2 accumulator can reopen.',
  math:'Retracement target = tracked peak × (1 − retracement percentage ÷ 100). The close must be at or below that target and strictly below the rollover ceiling.',
  when:'On a later eligible daily close after KO. A new high while waiting raises the tracked peak and recalculates the target.',
  examples:[
   ['US$190 peak, 10%','The target is US$171. A US$171 close passes if the ceiling is US$180.'],
   ['Peak rises to US$200','The new target is US$180. A close at US$180 meets the retracement target but fails a strict US$180 ceiling.']
  ]
 },
 overlayAbove:{
  effect:'Sets the NVDA close needed to activate a Complex 1 decumulator overlay.',
  math:'The daily close must be strictly greater than this price. Holdings value and the overlay ticket size must also meet their minimums.',
  when:'Before month 12 when no overlay ticket is active. After an overlay closes, the simulator can check again on a later day.',
  examples:[
   ['US$160 threshold','US$160 fails the price test. US$161 passes it if the holdings and ticket tests pass.']
  ]
 },
 overlayMinimum:{
  effect:'Overrides the global minimum market value of shares for one overlay strategy.',
  math:'Holdings value = shares held × current close. It must be at least the effective holdings minimum.',
  when:'Before any new overlay opens. The selected decumulator’s separate ticket size test still applies.',
  examples:[
   ['US$180,000 override','1,000 shares at US$180 just meet the holdings test.'],
   ['Blank','The overlay row inherits the global holdings minimum.']
  ]
 },
 overlayPreset:{
  effect:'Chooses the decumulator row whose strike, KO, guarantee, tenor and ticket minimum the overlay uses. Edits to that decumulator row also affect its overlays.',
  math:'Overlay strike and KO use the overlay’s own opening spot. Monthly coverage = shares currently held ÷ selected tenor, rounded down.',
  when:'Each time an overlay opens. It uses shares the accumulator strategy already owns.',
  examples:[
   ['110% strike, 90% KO','An overlay opened at US$180 sells at US$198 and has a US$162 KO.'],
   ['3/12M template','1,200 shares size to 100 shares per month and 300 guaranteed shares.'],
   ['3/9M template','The same holdings size to 133 shares per month and 399 guaranteed shares.']
  ]
 },
 reopen:{
  effect:'Allows a standalone decumulator to open another ticket after KO if it still holds enough shares.',
  math:'On requires a later close above the reopening threshold and a whole-share ticket large enough to clear the minimum.',
  when:'After a KO and before M12. Ordinary maturity does not reopen the standalone ticket. Overlay strategies use their own entry conditions.',
  examples:[
   ['On','If 1,500 shares remain, a 12-month reopening sizes 125 shares per month. It can open when the price and minimum tests pass.'],
   ['Off','After KO, any undelivered shares stay in the portfolio.']
  ]
 },
 reopenAbove:{
  effect:'Sets the standalone decumulator’s price gate for reopening after KO. A blank inherits the original scenario entry spot.',
  math:'A later daily close must be strictly above the chosen level.',
  when:'After KO if Reopen after KO is On. The first opening is unaffected.',
  examples:[
   ['Blank, entry US$150','A later close of US$150 fails. US$151 passes the price test.'],
   ['Override US$165','US$165 fails. US$166 passes the price test, subject to holdings and ticket minimum.']
  ]
 },
 template:{
  effect:'Uses a built-in strategy as the starting point for a custom row. Its family determines which controls and trading rules are available.',
  math:'The new row starts from the selected template and copies its current row overrides. Its own settings then drive the results.',
  when:'When you click Add to comparison. The new row takes effect after you apply the Parameters settings.',
  examples:[
   ['Plain accumulator template','Start with the single-ticket rule. Then change the custom row’s KO, strike or tenor.'],
   ['Covered-call template','Start from one of the call rules and edit the custom row’s strike and expiry.']
  ]
 }
};

function callPriceExample(iv,rate,months){
 const premium=option('call',150,165,months/12,iv/100,rate/100);
 return 'At US$150 spot, US$165 strike, '+months+' month and '+rate+'% pricing rate, the model gives about US$'+
  precise.format(premium)+' per share.';
}

function parameterHelpButton(label,text,open){
 const button=document.createElement('button');
 button.type='button';
 button.className='parameter-help-button'+(text==='?'?' parameter-help-icon':'');
 button.textContent=text;
 button.setAttribute('aria-label',label);
 button.setAttribute('aria-haspopup','dialog');
 button.addEventListener('click',()=>open(button));
 return button;
}

function parameterHelpModal(){
 const dialog=$('parameter-help-dialog'),title=$('parameter-help-title'),context=$('parameter-help-context');
 const current=$('parameter-help-current'),body=$('parameter-help-body'),examples=$('parameter-help-examples');
 const close=$('close-parameter-help');
 let opener=null;
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{
  opener?.focus({preventScroll:true});
  opener=null;
 });
 return (button,key,label,{name='',type='',setting='',unavailable=''}={})=>{
  const help=parameterHelp[key];
  opener=button;
  dialog.className=type?family[type]:'';
  title.textContent=label;
  context.textContent=name;
  context.hidden=!name;
  current.textContent=unavailable||setting;
  current.hidden=!current.textContent;
  current.classList.toggle('is-unavailable',Boolean(unavailable));
  for(const item of body.querySelectorAll('[data-help-text]'))item.textContent=help[item.dataset.helpText];
  const items=typeof help.examples==='function'?help.examples():help.examples;
  examples.replaceChildren(...items.map(([heading,copy])=>{
   const li=document.createElement('li'),strong=document.createElement('strong');
   strong.textContent=heading+' ';
   li.append(strong,copy);
   return li;
  }));
  dialog.showModal();
  body.scrollTop=0;
  close.focus({preventScroll:true});
 };
}
