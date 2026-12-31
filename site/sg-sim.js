/* Isolated sensitivity calculations. The report, its heat scales and exports stay historical. */
const finite = Number.isFinite
const countries = { SG:'Singapore', MY:'Malaysia', US:'United States', JP:'Japan', CH:'Switzerland', AU:'Australia', CN:'China' }
const keys = { fiscal:'operating', tax:'total', mas:'masNet', invest:'gicReal', ofr:'ofr', monthly:'ofr', fx:'USD', rates:'10Y', macro:'yoy' }
const fiscalName = { operating:'Operating revenue', cit:'Corporate tax', pit:'Individual income tax', wht:'Withholding tax', boards:'Board contributions', assets:'Asset taxes', customs:'Customs, excise and carbon taxes', gst:'GST', motor:'Motor vehicle taxes', vqp:'Vehicle quota premiums', betting:'Betting taxes', stamp:'Stamp duty', otherTax:'Other taxes', fees:'Fees', other:'Other receipts', nirc:'NIRC', combined:'Operating revenue + NIRC', governmentTax:'Government taxes', governmentExpenditure:'Spending', estateDuty:'Estate duty', propertyTax:'Property tax', total:'IRAS receipts' }
const reserveName = { ofr:'Total reserves', fx:'Foreign exchange', imf:'IMF position', sdr:'SDRs', gold:'Gold', goldOz:'Gold volume', other:'Other assets', deposits:'Currency and deposits', securities:'Securities' }
const metricName = { gicReal:'GIC · 20y real', gicUsd:'GIC · 20y USD', gicTen:'GIC · 10y USD', gicFive:'GIC · 5y USD', tem1:'Temasek · 1y SGD', tem20:'Temasek · 20y SGD', masNet:'MAS net result', masGain:'Investment gains', masFx:'Currency translation', yoy:'CPI change YoY', yoyQ:'Quarterly CPI change YoY', cpi:'CPI index', cpiQ:'Quarterly CPI index', indicator:'Monthly CPI indicator YoY', unemp:'Unemployment', emp:'Employment', chg:'Employment change', chgEx:'Change ex. migrant domestic workers', ON:'Overnight' }
const fmt = new Map()
function number(v, digits = 2, signed = false) {
  if (!finite(v)) return '—'
  if (!fmt.has(digits)) fmt.set(digits, new Intl.NumberFormat('en-SG',{maximumFractionDigits:digits}))
  return (signed && v >= .5 * Math.pow(10, -digits) ? '+' : '') + fmt.get(digits).format(Math.abs(v) < .5 * Math.pow(10, -digits) ? 0 : v)
}
function period(d) {
  return d.length === 4 ? 'FY' + d + '/' + String(+d+1).slice(-2) : d.length === 10 ? '31 Mar ' + d.slice(0,4) : d
}
function balances(D, tab, key, c) {
  if (tab === 'fiscal' || tab === 'tax') {
    const f = D.fiscal10
    return f.years.map((year,i) => {
      const item = {date:String(year)}
      for (const group of tab === 'fiscal' ? [f.government,f.subtotals] : [f.iras]) {
        for(const [k,v] of Object.entries(group)) item[k] = finite(v[i]) ? v[i]/1000 : null
      }
      if(tab === 'fiscal') item.combined = item.operating + item.nirc
      return item
    })
  }
  if (['ofr','mas','invest'].includes(tab)) return D.invest10.rows
  const group = tab === 'monthly' ? D.masMonthly.rows : tab === 'fx' ? D.fx10.rates : tab === 'macro' ? D.macro[c] : D.rates.rates[c]
  return Object.entries(group || {}).map(([date,row]) => {
    if(tab !== 'rates') return {...row,date}
    const [low,close,high,n,last] = row?.[key] || []
    return {date,low,[key]:close,high,n,last}
  })
}

// context uses the published snapshot D and current explorer controls.
// Optional dates restrict the stress test to the same visible observation set.
export function scenario(tab, context = {}, amount) {
  if (!Object.hasOwn(keys,tab)) return null
  const {D,start='',end='',country='SG',quality='all'} = context
  const key = context.var || keys[tab]
  const fallback = tab === 'tax' && key === 'assets' ? 'Property tax' : ['fiscal','tax'].includes(tab) ? fiscalName[key] : ['ofr','monthly'].includes(tab) ? reserveName[key] : metricName[key]
  const metric = context.metric || fallback || key
  const market = ['rates','macro'].includes(tab) ? countries[country] || country : ''
  const allowed = context.dates ? new Set(Array.from(context.dates,String)) : null
  const all = D ? balances(D,tab,key,country) : []
  const eligible = all.filter(r => {
    if (!finite(r[key]) || (start && r.date < String(start)) || (end && r.date > String(end)) || (allowed && !allowed.has(r.date))) return false
    const thin = tab === 'rates' && r.n > 0 && r.n < 15
    return quality === 'all' || (quality === 'thin' && thin) || (quality === 'recorded' && !thin)
  })
  const item = eligible.reduce((latest,r)=>!latest || latest.date<r.date ? r : latest,null)
  const out = {label:'Change', unit:'%', defaultValue:5, step:1, min:-25, max:25, columns:['Item','Base','Simulated','Change'], rows:[], note:'', metric, market, date:item?.date || '', period:item ? period(item.date) : ''}
  if(context.listPeriods)out.periods=eligible.map(r=>({date:r.date,label:period(r.date)})).sort((a,b)=>b.date.localeCompare(a.date))
  if(!item) {
    out.note='No recorded value matches the selected series and dates. Widen the range or change the availability filter.'
    return out
  }
  function vary(label, unit='%', initial=5, step=1, min=-25, max=25) {
    const selected = amount === '' || amount == null ? initial : Number(amount)
    const a = Math.max(min,Math.min(max,finite(selected) ? selected : initial))
    Object.assign(out, {label,unit,defaultValue:initial,step,min,max,amount:a})
    return a
  }
  function row(name, base, simulated, digits=2, suffix='', deltaSuffix=suffix, scale=1) {
    if (!finite(base) || !finite(simulated)) return
    const diff = (simulated - base) * scale
    const dp = Math.abs(diff)>1e-10 && Math.abs(diff)<.5*Math.pow(10,-digits) ? Math.min(8,1-Math.floor(Math.log10(Math.abs(diff)))) : digits
    out.rows.push([name,number(base,dp)+suffix,number(simulated,dp)+suffix,number(diff,dp,true)+deltaSuffix])
  }
  const pct = (name,b,s) => row(name,b,s,2,'%',' pp')
  const v = item[key]
  const labels = [market,metric].filter(Boolean).join(' · ')
  if(tab === 'fiscal' || tab === 'tax') {
    const rate = vary(metric + ' change') / 100, delta = v*rate
    const bn = (title,x,y)=>row(title+' · S$bn',x,y,Math.abs(x)<.01?6:3)
    bn(metric,v,v+delta)
    if(tab === 'tax') {
      if(key === 'total') {
        for(const k of ['cit','gst','pit']) bn(fiscalName[k],item[k],item[k]*(1+rate))
        out.note='The IRAS total and its components move proportionally. Published amounts are rounded independently.'
      } else {
        bn('IRAS total',item.total,item.total+delta)
        pct('Share of IRAS',100*v/item.total,100*(v+delta)/(item.total+delta))
        out.note='Only this tax line moves. The same dollar change enters the reported IRAS total once.'
      }
    } else {
      const spending = key === 'governmentExpenditure'
      const total = item.combined + (spending ? 0 : delta)
      const expenditure = item.governmentExpenditure + (spending ? delta : 0)
      const nirc = item.nirc + (key === 'nirc' ? delta : key === 'combined' ? item.nirc * rate : 0)
      if(key === 'combined') {
        bn('Operating revenue',item.operating,item.operating*(1+rate))
        bn('NIRC',item.nirc,nirc)
      } else bn('Operating revenue + NIRC',item.combined,total)
      if(!spending && key !== 'combined') pct('NIRC share of receipts',100*item.nirc/item.combined,100*nirc/total)
      bn('Receipts less spending',item.combined-item.governmentExpenditure,total-expenditure)
      out.note=(key==='combined' ? 'Revenue and NIRC move proportionally.' : 'All other lines stay fixed.')+' Simple difference before special transfers and other Budget adjustments.'
    }
  } else if(tab === 'invest') {
    const shift = vary('Annualised return shift','pp',1,.25,-5,5)
    const years = {gicReal:20,gicUsd:20,gicTen:10,gicFive:5,tem1:1,tem20:20}[key]
    const currency = key==='gicReal' ? 'real units' : key.startsWith('tem') ? 'SGD' : 'USD'
    pct('Annualised return',v,v+shift)
    row('100 after '+years+(years===1?' year':' years'),100*(1+v/100)**years,100*(1+(v+shift)/100)**years)
    out.note='Start with 100 '+currency+'. Compound the selected annual rate over this single reporting horizon, with no cash flows. Illustrative values only.'
  } else if(tab === 'mas') {
    const gain = key === 'masGain'
    const a = vary(gain?'Investment gain shift':'Currency translation shift','S$bn',-1,.5,-10,10)
    const changed = gain ? item.masGain : item.masFx
    row(gain?'Investment gains · S$bn':'Translation · S$bn',changed,changed+a)
    row('Gains + translation · S$bn',item.masGain+item.masFx,item.masGain+item.masFx+a)
    row('MAS net result · S$bn',item.masNet,item.masNet+a)
    out.note='Each extra S$1bn of '+(gain?'gains':'translation')+' changes net profit by S$1bn with costs and statutory contributions held fixed. NIRC is separate.'
  } else if(tab === 'ofr' || tab === 'monthly') {
    const rate=vary(metric+' change')/100, oz=key==='goldOz'
    const delta=(oz?item.gold:v)*rate
    const bn=(title,x,y)=>row(title+' · US$bn',x,y,4)
    if(oz) row('Fine troy ounces',v,v*(1+rate),0)
    bn(oz?'Gold book value':metric,oz?item.gold:v,(oz?item.gold:v)+delta)
    if(key==='ofr') {
      bn('Foreign exchange',item.fx,item.fx*(1+rate))
      bn('Gold',item.gold,item.gold*(1+rate))
      out.note='All components move proportionally. US dollars are the reporting unit.'
    } else {
      bn('Total reserves',item.ofr,item.ofr+delta)
      pct('Share of reserves',100*(oz?item.gold:v)/item.ofr,100*((oz?item.gold:v)+delta)/(item.ofr+delta))
      out.note=(oz?'Gold book value per ounce stays fixed. ':'')+'All other components stay fixed. The change enters reserves once, with no offsetting sale.'
    }
  } else if(tab === 'fx') {
    const rate = vary('SGD move against '+key)/100, next=v*(1+rate)
    row(key+' per S$1',v,next,4)
    row('S$ per '+key+' 1',1/v,1/next,v>100?6:4)
    row(key+' bought with S$10,000',10000*v,10000*next,2)
    row('S$ for '+key+' 10,000',10000/v,10000/next,2)
    out.note='Positive means a stronger SGD. The reverse quote uses the reciprocal of the new monthly average. Examples exclude dealing costs.'
  } else if(tab === 'rates') {
    const bp=vary(labels+' shift','bp',25,5,-200,200)
    const move=bp/100
    const rate=(name,v)=>row(name,v,v+move,2,'%',' bp',100)
    rate('Last observation',v)
    rate('Monthly low',item.low)
    rate('Monthly high',item.high)
    const other=country==='SG'?'US':'SG', peer=D.rates.rates[other]?.[item.date]?.[key]?.[1]
    if(finite(peer)) row(country+' minus '+other+' · bp',(v-peer)*100,(v+move-peer)*100,2)
    out.note=(item.n<15?'Thin month. ':'')+item.n+' observations. The full monthly range shifts equally. '+(finite(peer)?'The '+countries[other]+' close stays fixed. ':'')+'100 bp = 1 percentage point.'
  } else if(tab === 'macro') {
    if(key==='unemp') {
      const pp=vary('Unemployment shift','pp',.5,.1,-Math.min(v,5),5)
      pct('Unemployment rate',v,v+pp)
      row('Unemployed per 10,000',100*v,100*(v+pp),0)
      out.note='Hold the labour force at an illustrative 10,000. Actual survey coverage varies by country.'
    } else if(['emp','chg','chgEx'].includes(key)) {
      const level=key==='emp', amount=level?v*vary('Employment change')/100:vary('Additional workers','thousand',10,1,-100,100)
      row(level?'Employment · thousands':key==='chgEx'?'Excluding MDWs · thousands':'Net change · thousands',v,v+amount,3)
      if(level || key==='chgEx') {
        if(finite(item.chg))row('Net change · thousands',item.chg,item.chg+amount,3)
        else row('Workers per 1,000 base',1000,1000*(1+amount/v),1)
      } else row('Employment · thousands',item.emp,item.emp+amount,3)
      out.note=(country==='CN'?'Annual':country==='SG'||country==='CH'?'Quarterly':'Monthly')+' interval. Hold the prior level and other adjustments fixed.'+(key==='chgEx'?' Migrant domestic worker changes stay fixed.':'')
    } else if(['cpi','cpiQ'].includes(key)) {
      const rate=vary('Price level change')/100
      row('CPI index',v,v*(1+rate),3)
      row('Basket priced at 100',100,100*(1+rate))
      row('Buying power of 100',100,100/(1+rate))
      out.note='The price level moves relative to the selected observation. The basket and nominal budget stay fixed.'
    } else {
      const pp=vary('Annual inflation shift','pp',1,.25,-5,5)
      pct('Annual inflation',v,v+pp)
      row('Basket at 100 a year ago',100+v,100+v+pp)
      row('Buying power of 100',100/(1+v/100),100/(1+(v+pp)/100))
      out.note='An illustrative basket cost 100 a year earlier. Buying power uses year-earlier prices at a fixed nominal budget.'
    }
  }
  if(end && item.date < String(end)) out.note='Latest eligible observation is '+out.period+'. '+out.note
  return out
}
