(() => {
  'use strict';
  const url = 'https://notwins.github.io/market-intelligence-hub/tools/japanese-colors.html';
  const roles = [
    ['canvas','Page background'], ['surface','Foreground panel'], ['tint','Alternate row'],
    ['ink','Main text'], ['muted','Notes & axes'], ['rule','Divider & grid'],
    ['heading','Headings'], ['subject','Table subjects'], ['key','Keywords & links'],
    ['head','Table header'], ['onHead','Header text'], ['highlight','Keyword fill'],
    ['up','Up bar'], ['down','Down bar'], ['nav','NAV / net value'],
    ['gain','Profit / assets'], ['loss','Loss / liabilities'], ['focus','Focus ring']
  ];
  const themes = [
    {
      id:'indigo', name:'Indigo & Washi', kanji:'藍', use:'Everyday dashboards',
      story:'Indigo headings keep a busy screen easy to scan. Reserve vermilion for declines and teal for gains.',
      title:'Shippori Mincho', body:'Zen Kaku Gothic New',
      colors:[
        'F5F5EF','FFFFFF','E8EFF2','152B3B','4B6271','C4D3DB',
        '214E78','254F61','874812','193F60','FFFFFF','F9E7BE',
        '128375','C34730','2349A0','00665D','A32D1B','995413'
      ],
      stops:['942D1A','DE7359','F8D9CC','E8EFF2','C6EAE1','43AC9D','006157'],
      ramps:{
        Indigo:['E0EBF4','A7C6DE','5D8FB6','214E78','142F4B'],
        Jade:['D9F2EC','90D1C2','43AC9D','128375','005049'],
        Vermilion:['FBE7DE','F4B09B','DE7359','C34730','842513']
      }
    },
    {
      id:'sakura', name:'Sakura & Plum', kanji:'桜', use:'Client reports',
      story:'Use plum for section titles and a light petal tint for alternate rows. A violet NAV line stands apart from green and red bars.',
      title:'Zen Maru Gothic', body:'Noto Sans JP',
      colors:[
        'FCF6F2','FFFEFC','F8E9EC','392633','715361','E1C8CE',
        '913754','693B56','773055','702B48','FFFAF8','F9D8E4',
        '36804D','C04A52','714297','286337','A02B40','875A1A'
      ],
      stops:['9D263F','E57986','F7C8D1','F3ECE7','D3E8C2','89BC83','33603C'],
      ramps:{
        Blossom:['FCEBF1','F5CAD8','E991AC','B14E74','822D50'],
        Moss:['E4F0D7','BAD9AB','7DB07A','36804D','204E30'],
        Wisteria:['F0E7F6','D8C3E6','AC88C6','714297','4A2966']
      }
    },
    {
      id:'sumi', name:'Sumi & Gold', kanji:'墨', use:'Low-light screens',
      story:'Keep most text off-white against charcoal. Use gold for NAV and reserve the brighter mint and coral for changes in value.',
      title:'Zen Kaku Gothic New', body:'Noto Sans JP',
      colors:[
        '111C26','1B2A36','223746','F2F2E7','B2C4CE','415567',
        'EBC672','C0D9EF','FFDA88','293F50','FFEDC3','453924',
        '48CDA8','FA857A','F3C35D','83E8C4','FFAB99','8DBFFF'
      ],
      stops:['FFAB99','FB796E','763E46','304352','1A605C','48CDA8','A3F3D3'],
      ramps:{
        Ink:['D7E3EC','93B2C6','536F84','293F50','111C26'],
        Gold:['FFF3CD','F9DB95','EBC672','B4802F','614316'],
        Bamboo:['DFF9EC','A3F3D3','48CDA8','138377','124841']
      }
    }
  ];
  const mono = 'IBM Plex Mono';
  const num = i => String(i).padStart(2,'0');
  const keys = ['canvas','ink','up','down','nav'];
  themes.forEach((t,i)=>{
    t.n = num(i+1);
    t.c = Object.fromEntries(roles.map(([token],j)=>[token,'#'+t.colors[j]]));
    t.style = Object.entries(t.c).map(([k,v])=>'--'+k+':'+v).join(';')+
      ";--title:'"+t.title+"',serif;--body:'"+t.body+"',sans-serif";
  });
  function labelInk(hex) {
    const [r,g,b] = hex.match(/../g).map(v=>parseInt(v,16)/255)
      .map(x=>x<=.04045 ? x/12.92 : ((x+.055)/1.055)**2.4);
    return .2126*r+.7152*g+.0722*b > .179 ? '#000000' : '#FFFFFF';
  }
  const heatLabels = ['−3%','−2%','−1%','0%','+1%','+2%','+3%'];
  const copyIcon = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="7" y="7" width="10" height="11" rx="1.5"/><path d="M4.5 13H3V2h10v2.5"/></svg>';
  function css(t) {
    const rows = Object.entries(t.c);
    t.stops.forEach((v,i)=>{
      const key='heat-'+['neg3','neg2','neg1','flat','pos1','pos2','pos3'][i];
      rows.push([key,'#'+v],[key+'-text',labelInk(v)]);
    });
    for (const [name,shades] of Object.entries(t.ramps))
      shades.forEach((v,i)=>rows.push([name.toLowerCase()+'-'+(i*200+100),'#'+v]));
    rows.push(['title-font','"'+t.title+'", serif'], ['body-font','"'+t.body+'", sans-serif'],
      ['number-font','"'+mono+'", monospace'], ['title-weight',700],['body-weight',400],['label-weight',700],['number-weight',500]);
    return '/* '+t.name+' | Market Intel | Load the named fonts separately. */\n:root {\n'+
      rows.map(([k,v])=>'  --'+k+': '+v+';').join('\n')+'\n}';
  }
  // Draw the ornaments as vectors so they stay sharp in print.
  function scene(t,place) {
    const id = place+t.id;
    const waves = Array.from({length:6},(_,i)=>
      '<circle cx="0" cy="0" r="'+(4+i*4)+'" fill="none" stroke="#E9EFED" stroke-width="1.2"/>').join('');
    const blossom=(x,y,r,angle,color)=>`<g transform="translate(${x} ${y}) rotate(${angle}) scale(${r})">
      ${[0,72,144,216,288].map(a=>`<path transform="rotate(${a})" d="M0 1C-6 -3 -8 -10 -2 -13L0 -10L2 -13C8 -10 6 -3 0 1" fill="${color}" stroke="#993656" stroke-width=".25"/>`).join('')}
      <circle r="2.5" fill="#B67229"/></g>`;
    const leaves=(x,y,r,a,ink)=>`<g transform="translate(${x} ${y}) rotate(${a}) scale(${r})" fill="${ink}">
      <path d="M0 0Q-20 -2 -49 27Q-31 -1 0 0M0 0Q-9 -22 -34 -32Q-7 -27 0 0M0 0Q-28 2 -64 -5Q-25 -13 0 0M0 0Q-22 8 -25 45Q-11 25 0 0M0 0Q-5 11 7 35Q10 10 0 0"/></g>`;
    const art = {
      indigo:`<defs><pattern id="${id}" width="48" height="24" patternUnits="userSpaceOnUse">
        <g transform="translate(24 0)">${waves}</g><g transform="translate(0 12)"><circle r="24" fill="#214E78"/>${waves}</g>
        <g transform="translate(48 12)"><circle r="24" fill="#214E78"/>${waves}</g>
        <g transform="translate(24 24)"><circle r="24" fill="#214E78"/>${waves}</g></pattern></defs>
        <circle cx="245" cy="55" r="37" fill="#C34730"/>
        <path fill="#A7C6D6" d="M80 111L140 73 160 81 218 63 270 82 347 45 360 47V170H80Z"/>
        <path fill="#557F9B" d="M26 152Q131 99 168 42L184 41Q231 99 347 128V170H26Z"/>
        <path fill="#F5F5EF" d="M139 77Q156 61 168 42L184 41Q194 53 217 72L194 65L198 75L182 63L175 82L169 68L151 82L158 68Z"/>
        <path fill="#255278" d="M60 143L151 115 214 109 294 81 360 68V170H60Z"/>
        <path fill="#183955" d="M0 142 Q60 116 128 131T254 123T360 97V171H0Z"/>
        <path fill="url(#${id})" opacity=".56" d="M0 142 Q60 116 128 131T254 123T360 97V171H0Z"/>
        <path stroke="#F5F5EF" stroke-width="2" d="M211 46h70m-13 -5h44M51 102h99M73 96h57"/> `,
      sakura:`<circle cx="177" cy="70" r="53" fill="#F4C9C0"/>
        <path fill="#E4C7D5" d="M30 161 Q100 121 138 128T240 118T360 85V171H30Z"/>
        <path fill="#C889A6" d="M25 165Q97 132 146 148T264 135T360 112V170H25Z"/>
        <path fill="#913754" d="M67 170Q138 143 188 157T322 139L360 137V170Z"/>
        <path fill="#583142" d="M366 34Q293 26 263 63L218 67Q164 94 109 80L155 79 199 70 221 55 264 52 299 30 353 16 365 10Z"/>
        <path stroke="#583142" stroke-width="3.5" fill="none" d="M271 53l-29 39-5 32m28-58 9 32 27 15M236 55l-34-22-29 2m23 37-24-17m-17 26-14 16-40 9m203-73L292 6"/>
        ${[[205,34,.88,5],[179,32,.6,-24],[231,54,1.21,14],[268,57,1.05,-4],[247,87,.65,25],[238,112,1.08,23],[277,97,1,14],[301,110,.65,-22],[194,75,.85,-8],[167,61,.96,7],[147,89,1.02,-19],[121,99,.68,16],[291,17,1,42],[310,38,.8,15],[327,18,1.16,25]].map((p,i)=>blossom(...p,['#FFF9F2','#E991AC','#F6BBCB'][i%3])).join('')}
        <path fill="#C66982" d="M105 59q-5 11-14 9q3-8 14-9M183 123q-10 1-11-9q10 2 11 9M315 77q-9 1-10-8q10 1 10 8M107 129q-4 8-12 6q6-8 12-6"/> `,
      sumi:`<circle cx="212" cy="78" r="51" fill="#EBC672"/>
        <path fill="#395568" d="M56 145L138 84 191 113 257 71 324 107 367 85V171H56Z"/>
        <path fill="#254355" d="M44 160Q141 138 178 105L238 131 330 101 360 108V171H44Z"/>
        <path fill="#162F3D" d="M54 161L156 134 215 145 300 119 360 102V171H54Z"/>
        <path stroke="#91AAAE" opacity=".65" d="M95 119h94m-74 4h58m28 19h105m-34 4h44"/>
        <path stroke="#83B6A3" stroke-width="5" d="M338 171L310 -12m-14 183 30 -184"/>
        <path fill="none" stroke="#B6D4B8" stroke-width="2" d="M332 130L267 54 232 42M321 61L272 21M302 127L246 93M323 41L366 23M337 155L360 89"/>
        ${[[268,55,.94,7],[230,41,.77,13],[270,21,.78,-16],[249,95,.86,-22],[316,55,.78,25],[355,92,.86,65],[349,32,.83,80],[293,127,.91,-12]].map((p,i)=>leaves(...p,['#68A693','#438377','#A4C7A2'][i%3])).join('')}`
    };
    return `<svg class="scene" viewBox="0 0 360 170" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <defs><linearGradient id="fade${id}"><stop stop-color="var(--canvas)"/><stop offset=".37" stop-color="var(--canvas)" stop-opacity="0"/></linearGradient></defs>
      ${art[t.id]}<rect width="360" height="170" fill="url(#fade${id})"/></svg>`;
  }
  function chart() {
    const changes=[3,4,-2,6,-3,7];
    const series=[105];
    changes.forEach(v=>series.push(series.at(-1)+v));
    const xs=i=>42+i*51;
    const ys=v=>58-(v-105)*3;
    const points=series.map((v,i)=>[xs(i),ys(v)]);
    return `<svg class="chart" viewBox="0 0 390 151" role="img" aria-label="Illustrative NAV in thousands of SGD. Opening 105, Jan 108, Feb 112, Mar 110, Apr 116, May 113, Jun 120. Signed bars show each monthly change.">
      <g fill="none" stroke="var(--rule)"><path d="M42 13h306M42 58h306M42 104h321"/></g>
      <g font-size="12" fill="var(--muted)" text-anchor="end"><text x="33" y="17">120</text><text x="33" y="62">105</text><text x="33" y="108">0</text><text x="5" y="87" text-anchor="start">Change</text></g>
      <polyline fill="none" stroke="var(--nav)" stroke-width="3" stroke-linejoin="round" points="${points.map(p=>p.join(',')).join(' ')}"/>
      ${points.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="4" stroke-width="2.5" fill="var(--surface)" stroke="var(--nav)"/><text x="${x}" y="147" font-size="12" fill="var(--muted)" text-anchor="middle">${['Open','Jan','Feb','Mar','Apr','May','Jun'][i]}</text>`).join('')}
      ${changes.map((v,i)=>{
        const x=xs(i+1), top=104-4*Math.max(0,v), bottom=104-4*Math.min(0,v);
        return `<rect x="${x-14}" y="${top}" width="28" height="${bottom-top}" fill="var(--${v>0?'up':'down'})"/>
          <text x="${x}" y="${v>0?top-4:bottom+13}" text-anchor="middle" fill="var(--${v>0?'gain':'loss'})" font-size="13">${v>0?'+'+v:'−'+(-v)}</text>`;
      }).join('')}
    </svg>`;
  }
  function specimen() {
    return `<div class="demo">
      <div class="plot">
        <div class="minihead"><b>Monthly NAV</b><span>SGD thousands</span></div>
        <div class="legend"><span><i></i>NAV level</span><span><i></i>Gain</span><span><i></i>Loss</span></div>
        ${chart()}
      </div>
      <div class="statement">
        <div class="minihead"><b>June balance sheet</b><mark>Example</mark></div>
        <table><thead><tr><th scope="col">Subject</th><th scope="col">SGD</th></tr></thead>
          <tbody><tr><th scope="row">Assets</th><td>150,000</td></tr>
            <tr><th scope="row">Liabilities</th><td>30,000</td></tr>
            <tr><th scope="row">Net asset value</th><td>120,000</td></tr></tbody>
        </table>
        <p>Subtract liabilities from assets to get NAV.</p>
      </div>
    </div>`;
  }
  function swatches(t) {
    return roles.map(([k,label])=>`<button type="button" class="swatch" data-copy="${t.c[k]}" aria-label="Copy ${label} ${t.c[k]}"><i style="background:${t.c[k]}"></i><span>${label}</span><code>${t.c[k]}</code>${copyIcon}</button>`).join('');
  }
  function chip(value,caption,name) {
    const text=labelInk(value);
    return `<button type="button" data-copy="#${value}" aria-label="Copy ${name} #${value}" style="background:#${value};color:${text}">${caption?'<span>'+caption+'</span>':''}<code>#${value}</code></button>`;
  }
  function footer(n,id='') {
    return `<footer class="folio"><a href="${url}${id?'#'+id:''}">Market Intel &nbsp; / &nbsp; Japanese Color Templates</a><span>${num(n)} &nbsp;/&nbsp; 04</span></footer>`;
  }
  function sheet(t,i) {
    return `<article aria-label="${t.name}" data-theme-id="${t.id}" style="${t.style}" class="sheet">
      <header class="mast">
        ${scene(t,'sheet')}
        <div class="mast-copy"><div class="eyebrow">${t.n} &nbsp; / &nbsp; ${t.use}</div>
          <h2>${t.name} <span lang="ja">${t.kanji}</span></h2><p>${t.story}</p>
        </div>
      </header>
      <div class="inside">
        ${specimen()}
        <section>
          <div class="sectiontop"><h3>Color roles</h3><span class="screen">Select any swatch to copy its hex code</span><span class="paper">sRGB &nbsp; / &nbsp; Hex codes</span></div>
          <div class="swatches">${swatches(t)}</div>
        </section>
        <section class="heat">
          <div class="sectiontop"><h3>Heat map</h3><span>Daily change (%)</span></div>
          <div class="strip">${t.stops.map((v,j)=>chip(v,heatLabels[j],heatLabels[j]+' heat cell')).join('')}</div>
          <p>Keep zero neutral. For gains and losses, use the first shade up to 1%, the second above 1% through 2% and the third above 2%. Keep the sign on each value.</p>
        </section>
        <section>
          <div class="sectiontop"><h3>Shade families</h3><span>Light fills to deep accents</span></div>
          ${Object.entries(t.ramps).map(([name,ramp])=>`<div class="ramp"><b>${name}</b><div class="strip">${ramp.map((v,j)=>chip(v,'',name+' shade '+(j+1))).join('')}</div></div>`).join('')}
        </section>
        <section class="type">
          <div class="sectiontop"><h3>Typography</h3><span>Suggested screen sizes</span></div>
          <div class="faces">
            <div><small>Titles</small><strong>${t.title}</strong><span>32 px · Bold 700</span></div>
            <div><small>Body / table subjects</small><strong>${t.body}</strong><span>16 px · Regular 400 / Bold 700</span></div>
            <div><small>Figures / hex codes</small><strong>${mono}</strong><span>14 px · Medium 500</span></div>
          </div>
        </section>
      </div>
      ${footer(i+2,t.id)}
    </article>`;
  }
  function cover() {
    return `<section class="cover paper">
      <div class="overline"><span>Market Intel &nbsp; / &nbsp; Design guide</span><span lang="ja">日本配色見本</span></div>
      <div class="lede"><h1>Japanese Color Templates</h1>
        <p>Three palettes for financial charts, tables and reports</p>
      </div>
      <div class="index">${themes.map((t,i)=>`
        <a href="${url}#${t.id}" style="${t.style}" class="sample">
          ${scene(t,'index')}
          <div class="eyebrow">${t.use} &nbsp; / &nbsp; p. ${num(i+2)}</div>
          <h2>${t.name} <span lang="ja">${t.kanji}</span></h2>
          <p>${t.title} &nbsp; + &nbsp; ${t.body}</p>
          <div class="tiles">${['heading','up','down','nav','highlight','key'].map(k=>`<i style="background:${t.c[k]}"></i>`).join('')}</div>
        </a>`).join('')}</div>
      <div class="overview">
        <h3>Compare the core colors</h3>
        <table><thead><tr><th>Palette</th>${['Page','Text','Up bar','Down bar','NAV'].map(s=>'<th>'+s+'</th>').join('')}</tr></thead>
          <tbody>${themes.map(t=>`<tr><th>${t.name.split(' &')[0]}</th>${keys.map(k=>`<td><i style="background:${t.c[k]}"></i><code>${t.c[k]}</code></td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
      <p class="note">All three examples use the same illustrative figures. Open a palette above to copy individual colors or its full set of CSS variables. <a href="${url.replace('.html','/fonts/licenses.txt')}">Font credits</a></p>
      ${footer(1)}
    </section>`;
  }
  const chooser=document.querySelector('.chooser');
  chooser.innerHTML=themes.map(t=>`<a href="#${t.id}" style="${t.style}">
      <span lang="ja">${t.kanji}</span><div><b>${t.name}</b><small>${t.use}</small></div>
      <div class="tiles">${['heading','up','down','nav'].map(k=>`<i style="background:${t.c[k]}"></i>`).join('')}</div>
    </a>`).join('');
  document.getElementById('reference').innerHTML=cover()+themes.map(sheet).join('');
  function current() { return themes.find(t=>t.id===location.hash.slice(1)) || themes[0]; }
  function select() {
    const t=current();
    chooser.querySelectorAll('a').forEach(a=>a.setAttribute('aria-current',a.hash==='#'+t.id?'true':'false'));
    document.querySelectorAll('.sheet').forEach(s=>s.classList.toggle('selected',s.dataset.themeId===t.id));
    document.getElementById('export').setAttribute('aria-label','Copy CSS for '+t.name);
  }
  addEventListener('hashchange',select);
  select();
  let timer;
  async function copy(text,name) {
    try {
      await navigator.clipboard.writeText(text);
      const note=document.getElementById('notice');
      note.textContent='Copied '+name;
      clearTimeout(timer);
      timer=setTimeout(()=>{ note.textContent=''; },1900);
    } catch {
      const box=document.getElementById('copyText');
      box.value=text;
      document.getElementById('manual').showModal();
      box.select();
    }
  }
  document.getElementById('export').addEventListener('click',()=>copy(css(current()),current().name+' CSS'));
  document.querySelector('.iro').addEventListener('click',e=>{
    const el=e.target.closest('[data-copy]');
    if(el) copy(el.dataset.copy,el.dataset.copy);
    if(e.target.closest('#share-view')) copy(location.href,'link');
  });
  document.getElementById('wada-css').addEventListener('click', e=>{
    const {css, name} = e.currentTarget.dataset;
    if(css) copy(css, name+' CSS');
  });
})();
