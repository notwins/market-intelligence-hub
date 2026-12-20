const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.join(__dirname,'../site'),ctx={window:{},Date,Number};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(root,'history-context.js'),'utf8'),ctx);const H=ctx.window.HistoryContext;
const published=JSON.parse(fs.readFileSync(path.join(root,'data/history-fed.json'))),workbook=JSON.parse(fs.readFileSync(path.join(root,'data/history-v3.json'))),source=fs.readFileSync(path.join(root,'v4-tools.js'),'utf8'),events=JSON.parse(source.match(/const events=(\[.*?\]);/s)[1]);
const before=JSON.stringify({published,workbook}),html=H.render({events,published,workbook});assert.equal(events.length,12);assert.equal(Object.keys(H.stories).length,12);for(const ev of events){assert(html.includes(ev.url));assert(html.includes('history-window-'+ev.id));assert(html.includes(H.month(ev.date,-12).slice(0,7)));assert(html.includes(H.month(ev.date,12).slice(0,7)));}
assert.equal((html.match(/class="history-window-chart"/g)||[]).length,24);assert.equal((html.match(/<tbody>/g)||[]).length,24);assert.equal((html.match(/25 months/g)||[]).length,48);assert(!html.includes('NaN'));assert.equal(JSON.stringify({published,workbook}),before,'no source mutation');
assert.equal(H.month('2024-03-31',-1),'2024-02-01');const s={id:'UST 10Y',family:'ust',points:[['2020-01-01',1],['2020-03-01',3]]},win=H.seriesWindow(s,'2020-02-29');assert.equal(win.points.length,25);assert.equal(win.points[12][0],'2020-02-01');assert.equal(win.points[12][1],null);const gap=H.plot([s],{date:'2020-02-01',title:'Test'});assert.equal((gap.match(/<polyline/g)||[]).length,2);assert.match(gap,/2\/25 months · incomplete/);assert.match(H.plot([],{date:'2020-01-01',fx:true,title:'Empty'}),/No observations/);
const shared=JSON.parse(fs.readFileSync(path.join(root,'data/fed-monthly.json')));
const current=H.render({events,published:shared,workbook});
for (const id of ['DEXSIUS','DEXSZUS','DGS10']) assert(current.includes('/series/'+id+'"'));
assert(current.includes(shared.retrieval_route));
assert(current.includes('monthly average of daily USD/SGD ÷ USD/CHF'));
assert(!current.includes('divides the monthly average'));
assert(html.includes('divides the monthly average'));
assert(html.includes('/series/EXSIUS"'));
const spx=H.spxView();assert.match(spx,/not connected/);assert.match(spx,/prior written permission/);assert.match(spx,/https:\/\/fred.stlouisfed.org\/series\/SP500/);assert(!spx.includes('<svg'));assert(!html.includes('<iframe'));assert.match(source,/historySets.combined/);assert.match(source,/source_kind:'supplied_sgs'/);assert.match(source,/\['yield','shares','beta2-shares','beta4-shares','fx','curves','spx','si'\]/);
console.log('PASS 12 official event stories, 24 fixed 25-month charts, source immutability, month boundaries, real gaps, incomplete coverage, separate SPX rights notice');
