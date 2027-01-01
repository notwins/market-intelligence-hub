(() => {
  'use strict';
  const D=window.MarketData, P=window.MarketPrices;
  const el=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=n=>Number.isFinite(n)?n.toLocaleString('en-SG'):'—';
  const date=s=>s?.length===10?new Date(s+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):s||'—';
  const newest=a=>a.filter(Boolean).sort().at(-1)||null;
  const lag=r=>r.age&&r.date&&Math.floor((Date.now()-Date.parse(r.date))/86400000)>r.age;
  const issue=r=>lag(r)||['Partial','Unavailable','Undated','Retained','Check projection'].includes(r.status);
  const heat=r=>r.status==='Unavailable'?'bad':issue(r)?'warn':r.status==='Matched'?'good':'';
  const opened=new Set();
  let rows=[],loading=false;
  function details(r,query){
    const exact=r.key==='eps'&&r.detail.find(i=>query.includes(i.id.toLowerCase()));
    const filters=query.filter(t=>r.detail.some(i=>i.search.includes(t)));
    const items=exact?[exact]:r.detail.filter(i=>filters.every(t=>i.search.includes(t)));
    const path=esc(r.path||'Calculated in the reader');
    const link=r.path&&r.rights.startsWith('Public')?'<a href="'+encodeURI(r.path)+'">'+path+'</a>':path;
    return '<p><b>'+esc(r.owner)+'</b> · '+esc(r.cadence)+(r.checked?' · Checked '+esc(r.checked):'')+'</p>'+
      '<p>Used by '+esc(r.consumers)+'</p><p><code>'+link+'</code></p>'+
      '<details><summary>Field definitions &amp; lineage'+(r.detail.length?' · '+num(items.length)+(items.length===1?' match':' matches'):'')+'</summary><div class="detail">'+
      '<p class="desc">'+esc(r.definition)+'</p>'+
      (r.age?'<p>Review after '+r.age+' calendar days from the date shown.</p>':'')+
      (r.sha256?'<p>SHA-256 · <code>'+esc(r.sha256)+'</code></p>':'')+
      (items.length?'<ul>'+items.map(i=>'<li><b>'+esc(i.id)+'</b> · '+esc([i.unit,Number.isFinite(i.count)?num(i.count)+' records':'',i.basis,
        (i.through?'Disclosed ':'')+date(i.date),
        i.through&&i.through<latestClose?'Review ended before latest market close':''].filter(Boolean).join(' · '))+
        (/^https:\/\/(www\.sec\.gov|pr\.tsmc\.com|nvidianews\.nvidia\.com)\//.test(i.source)?
          ' · <a href="'+esc(i.source)+'" target="_blank" rel="noopener noreferrer">Disclosure</a>':'')+'</li>').join('')+'</ul>':'')+
      '</div></details>';
  }
  function render(){
    const tokens=el('search').value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const filter=el('status').value;
    const matches=rows.filter(r=>tokens.every(t=>r.search.includes(t))&&
      (!filter||filter==='issues'&&issue(r)||filter==='rights'&&!r.rights.startsWith('Public')||filter==='model'&&['strips','eps','forward','bos','rv','siModel'].includes(r.key)));
    if(el('sort').value==='date')matches.sort((a,b)=>(b.date||'').localeCompare(a.date||''));
    if(el('sort').value==='name')matches.sort((a,b)=>a.title.localeCompare(b.title));
    el('count').textContent=matches.length+' of '+rows.length+' datasets'+(!matches.length?' · Try another search':'');
    el('rows').innerHTML=matches.map(r=>{
      const open=opened.has(r.key);
      const status=r.status+(lag(r)?' · Older':'');
      return '<tr><td><button class="toggle" data-key="'+esc(r.key)+'" aria-controls="row-'+esc(r.key)+'" aria-expanded="'+open+'">'+esc(r.title)+'</button></td>'+
        '<td class="num"><b>'+num(r.count)+'</b><small>'+esc(r.unit)+'</small></td><td>'+esc(date(r.date))+'<small>'+esc(r.kind)+'</small></td>'+
        '<td class="'+heat(r)+'">'+esc(status)+'</td><td>'+esc(r.rights)+'</td></tr>'+
        '<tr class="more" id="row-'+esc(r.key)+'"'+(open?'':' hidden')+'><td colspan="5">'+(open?details(r,tokens):'')+'</td></tr>';
    }).join('');
  }
  el('rows').onclick=e=>{
    const b=e.target.closest('[data-key]');if(!b)return;
    const key=b.dataset.key,r=rows.find(row=>row.key===key),tr=el('row-'+key);
    if(tr.hidden){opened.add(key);tr.firstChild.innerHTML=details(r,el('search').value.toLowerCase().trim().split(/\s+/).filter(Boolean));}
    else opened.delete(key);
    tr.hidden=!tr.hidden;b.setAttribute('aria-expanded',String(!tr.hidden));
  };
  el('filters').onsubmit=e=>e.preventDefault();
  el('filters').oninput=()=>{el('scroll').scrollTop=0;render();};
  el('filters').onreset=()=>{opened.clear();setTimeout(render,0);};
  el('print').onclick=()=>window.print();
  let latestClose='';
  function publish(next){
    latestClose=next.find(r=>r.key==='prices')?.date||'';
    rows=next.map(r=>{
      const detail=r.detail.map(i=>({...i,search:[i.id,i.basis,i.date,i.unit].join(' ').toLowerCase()}));
      return {...r,detail,search:[r.title,r.path,r.definition,r.consumers,r.owner,r.unit,r.status,r.date,...detail.map(i=>i.search)].join(' ').toLowerCase()};
    });
    const get=k=>rows.find(r=>r.key===k)?.count;
    el('facts').innerHTML=[[get('prices'),'Registered instruments'],[get('iv'),'Listings with options IV'],[get('eps'),'EPS event histories'],[rows.filter(issue).length,'Sources to review']].map(([v,label])=>'<div><b>'+num(v)+'</b>'+label+'</div>').join('');
    render();
  }
  async function check(){
    if(loading)return;loading=true;el('refresh').disabled=true;el('error').textContent='Checking independent sources…';
    const problems=[];
    try {
      const catalog=await D.read('catalogue');
      if(catalog.schema!==1||!Array.isArray(catalog.sources))throw Error('Unrecognised catalogue version.');
      if(!rows.length)publish(catalog.sources);
      const names=['iv','iv60','desk','news','bos'];
      const values=await Promise.allSettled([P.refresh(true),...names.map(k=>D.read(k))]);
      const [_,iv,iv60,desk,news,bos]=values.map(x=>x.value);
      const snapshot=P.snapshot(),register=P.instruments(),extra=[];
      function add(key,title,count,unit,date,owner,cadence,definition,consumers,detail=[],options={}){
        const saved=rows.find(r=>r.key===key);
        if(options.kind!=='Model'&&(!Number.isFinite(count)||!date||(saved?.date&&date<saved.date))){
          problems.push(title);
          if(saved){extra.push({...saved,status:'Retained'});return;}
          count=null;date=null;
        }
        extra.push({key,title,count,unit,date,owner,cadence,definition,consumers,detail,path:D.paths[key],rights:'Reuse unverified',
          age:6,kind:'Observation',...options,status:options.kind==='Model'?'Model':date?options.status||'Dated':'Unavailable'});
      }
      const entries=register.map(i=>{
        const q=P.rawQuote(i);
        return {id:i.ticker+' · '+i.id,unit:[i.exchange||'Venue unspecified',i.currency||i.unit].filter(Boolean).join(' · '),
          date:q?.date,basis:[i.asset_type,i.basis,q?.status].join(' · ')};
      });
      const exceptions=entries.filter(i=>!/· (provider_checked|ok)$/.test(i.basis)).length;
      const byStatus=Object.entries(entries.reduce((m,i)=>{
        const key=i.basis.split(' · ').at(-1).replaceAll('_',' ')||'unknown';
        m[key]=(m[key]||0)+1;return m;
      },{})).map(([name,n])=>n+' '+name).join(', ');
      const stamp=newest(entries.map(i=>i.date));
      add('prices','Shares, indices & ETFs',snapshot.count,'instruments',stamp,'Market Prices register','Daily 08:30 & 23:00',
        'Match the exact instrument, venue, currency and session. Total return is separate. '+byStatus+'. A prior close keeps its original date while under review.',
        'Share history • NVDA • SI • Watchlist • Group 1 • Cross-Asset • Desktop',entries,
        {status:snapshot.error?'Retained':exceptions?'Partial':'Dated',checked:snapshot.generated,sha256:snapshot.generation});
      for(const [key,days,payload] of [['iv','30 / 90 / 180',iv],['iv60','60',iv60]]){
        const series=register.flatMap(i=>{
          const data=D.options(i.ticker,i.currency,[payload]);
          return data.sources.size?[{id:i.ticker+' · '+i.id,unit:i.currency,date:newest([...data.byDate.keys()]),count:data.sources.size,basis:days+' calendar days'}]:[];
        });
        const checks=payload?.checks||[],targets=new Set(checks.map(c=>c.ticker));
        const gaps=checks.filter(c=>c.status!=='updated'||!c.last_date||!series.some(i=>i.id.startsWith(c.ticker+' · ')));
        const unresolved=gaps.map(c=>({id:c.ticker,unit:c.days+' days',date:c.last_date,basis:c.status.replaceAll('_',' ')}));
        const tenors=key==='iv'?[30,90,180]:[60];
        const complete=targets.size>0&&!gaps.length&&checks.length===targets.size*tenors.length&&
          series.length===targets.size&&[...targets].every(ticker=>{
            const {byDate}=D.options(ticker,'USD',[payload]);
            return tenors.every(days=>checks.some(c=>c.ticker===ticker&&c.days===days&&byDate.get(c.last_date)?.[days]>0));
          });
        add(key,'Options IV • '+days+' days',series.length,'listings',newest(series.map(d=>d.date)),
          'Options archive','Daily checks','Observed annualised mean IV in %. '+num(series.reduce((n,i)=>n+i.count,0))+' observations. '+series.length+' of '+targets.size+' tracked listings. '+gaps.length+' tenor checks unresolved. Coverage applies to this watchlist only.',
          'Historical IV • SI FCN • SN • Group 1',[...unresolved,...series],{status:complete?'Matched':'Partial',checked:payload?.checked_at});
      }
      add('rv','Realised volatility',null,'',null,'Price history','On demand','Log close returns, sample standard deviation and √252 annualisation. Match the stated session window and gap rules. Never used as IV.',
        'Historical IV • SI FCN',[],{path:D.paths.prices,kind:'Model',rights:'Reference only'});
      add('bos','BOS • report editions',bos?.publicDisplayApproved?bos.editions?.length:null,'editions',bos?.latest?.reportDate,'BOS reader','Daily 10:00',
        'Quote date '+(bos?.latest?.priceAsOf||'unavailable')+'. Report date, provider selection and forward multiples are independent of exchange history.',
        'Stocks • SI • Valuation',[],{kind:'Report',checked:bos?.checkedAt});
      const items=desk?.schema_version===1?desk.editions:null;
      add('desk','Daily Desk',items?.length,'editions',newest((items||[]).map(i=>i.date)),'Content repository','Scheduled editions',
        'Edition date and cut-off. Published editions preserve the observations used at publication.','Desk • Research',[],{rights:'Reference only',kind:'Edition',age:2});
      add('news','Hourly archive',news?.schema_version===1?news.editions?.length:null,'editions',newest((news?.editions||[]).map(i=>i.report_at?.slice(0,10))),
        'Content repository','Archive','Original publication time and revision preserved. The latest archived edition is not a current news update.','News • Archive',[],{status:'Archive',checked:news?.publisher_checked_at,kind:'Edition'});
      publish([...extra,...catalog.sources]);
      el('error').textContent=problems.length?'Could not confirm the latest data for '+problems.join(', ')+'.':'';
    }catch(e){el('error').textContent='Source check failed. '+(rows.length?'Keeping the last verified coverage.':'Retry with Check sources.');}
    finally{loading=false;el('refresh').disabled=false;}
  }
  el('refresh').onclick=check;check();
})();
