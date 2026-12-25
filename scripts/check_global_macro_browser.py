"""Chromium UI + A3 PDF regression checks; supports staged or published URL."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlencode
import fitz
from playwright.sync_api import sync_playwright

p=argparse.ArgumentParser()
p.add_argument('--url',default='http://127.0.0.1:8765/global-macro.html')
p.add_argument('--out',default='macro-ui-evidence')
args=p.parse_args()
out=Path(args.out);out.mkdir(parents=True,exist_ok=True)
query='&' if '?' in args.url else '?'
url=args.url+query+urlencode({'edition':'2026-12-25 19:00'})
results=[]
def ready(page):
    page.goto(url,wait_until='domcontentloaded',timeout=60000)
    page.locator('html[data-ready="true"]').wait_for(timeout=30000)
    assert page.locator('.nation').count()==5
    assert page.locator('.matrix').count()==4
    assert page.locator('.matrix td').count()==100
    assert page.locator('.fx-value').count()==80
    assert page.locator('#print').is_enabled() and page.locator('#print-gray').is_enabled()
def no_overflow(page):
    size=page.evaluate('''()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth,inner:innerWidth,body:document.body.scrollWidth,visual:visualViewport.width,nav:document.querySelector('.hub-primary')?.getBoundingClientRect().width})''')
    if size['s']>size['w']+2:
        overflow=page.evaluate('''()=>[...document.querySelectorAll('*')].filter(e=>{let r=e.getBoundingClientRect();return r.right>document.documentElement.clientWidth+2&&r.width>0}).slice(0,25).map(e=>[e.tagName,e.className,Math.round(e.getBoundingClientRect().right),getComputedStyle(e).overflowX])''')
        print('Page overflow candidates:',overflow)
    assert size['s']<=size['w']+2,size
def test_pdf(path):
    doc=fitz.open(path); assert len(doc)==1, f'{path}: {len(doc)} pages'
    pg=doc[0]; assert abs(pg.rect.width-1190.55)<3 and abs(pg.rect.height-841.89)<3,pg.rect
    text=pg.get_text()
    for part in ['United States','Singapore','Switzerland','China','Australia','3 months','6 months','9 months','12 months','Government yields','Financing and policy','18M','2026-12-25 19:00 SGT']:
        assert part in text,(path,part)
    assert 'Loading official observations' not in text
    assert 'Data could not be loaded' not in text
    for b in pg.get_text('blocks'):
        if b[4].strip():
            assert b[0]>=0 and b[1]>=0 and b[2]<=pg.rect.width+1 and b[3]<=pg.rect.height+1,(path,b[:4])
    pg.get_pixmap(matrix=fitz.Matrix(1,1)).save(str(path.with_suffix('.png')))
    return text
with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--no-sandbox'])
    for width,height in [(1920,1080),(1366,768),(390,844),(320,740)]:
        page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1,is_mobile=width<=390,has_touch=width<=390)
        errors=[];page.on('pageerror',lambda exc:errors.append(str(exc)))
        ready(page);no_overflow(page)
        assert page.locator('html').get_attribute('data-history')==('compact' if width<=390 else 'full')
        assert page.locator('.history').first.locator('thead th:visible').count()==(5 if width<=390 else 9)
        page.screenshot(path=str(out/f'dashboard-{width}.png'),full_page=True,animations='disabled')
        page.locator('#font-size').select_option('large');assert page.locator('html').get_attribute('data-font')=='large'
        no_overflow(page)
        page.locator('#full').click();assert page.locator('.history').first.locator('thead th:visible').count()==9
        if width<=390:
            overflow=page.locator('.scroll').first.evaluate('(e)=>({scroll:e.scrollWidth,client:e.clientWidth,sticky:getComputedStyle(e.querySelector("th")).position})')
            assert overflow['scroll']>overflow['client'] and overflow['sticky']=='sticky',overflow
            scroll=page.locator('.scroll').first
            assert scroll.evaluate('(e)=>{e.scrollLeft=e.scrollWidth;return e.scrollLeft}')>0
            page.screenshot(path=str(out/f'full-history-{width}.png'),animations='disabled')
            scroll.evaluate('(e)=>{e.scrollLeft=0}')
        no_overflow(page)
        page.locator('#compact').click()
        page.locator('.nation.US .measure[data-key="policy"]').click()
        assert page.locator('#notes').is_visible()
        assert 'Exact source value' in page.locator('#notes').inner_text()
        assert 'Fed midpoint' in page.locator('#notes').inner_text()
        page.locator('#notes button').click()
        assert not page.locator('#notes').is_visible()
        page.locator('.matrix .fx-value[data-b="2"][data-q="1"][data-h="1"]').click()
        assert 'CHF/SGD' in page.locator('#notes').inner_text()
        assert 'Exact calculated cross' in page.locator('#notes').inner_text()
        if width==390:page.screenshot(path=str(out/'fx-detail-mobile.png'),animations='disabled')
        page.locator('#notes button').click()
        page.locator('#fx-rate').click()
        assert page.locator('.matrix .fx-rate').first.is_visible() and not page.locator('.matrix .fx-return').first.is_visible()
        no_overflow(page)
        page.locator('#fx-return').click()
        page.locator('.yield-value[data-c="AU"][data-t="10Y"]').click()
        assert 'Indicative market quote' in page.locator('#notes').inner_text()
        page.locator('#notes button').click()
        assert not errors,errors
        results.append({'viewport':f'{width}x{height}','status':'PASS','mobile':width<=390,'tables':5,'heatmaps':4,'cells':80,'overflow':False})
        if width==1920:
            # Deliberately leave the screen in compact, large and actual-rate modes:
            # print must still show six full quarterly columns and return heatmaps.
            page.locator('#fx-rate').click()
            page.emulate_media(media='print')
            assert page.locator('.history').first.locator('thead th:visible').count()==9
            assert page.locator('.matrix .fx-return').first.is_visible()
            colour=out/'Global-Macro-Dashboard-Colour.pdf'
            page.pdf(path=str(colour),prefer_css_page_size=True,print_background=True,display_header_footer=False)
            color_text=test_pdf(colour)
            page.locator('html').evaluate("(e)=>e.dataset.print='gray'")
            gray=out/'Global-Macro-Dashboard-Grayscale.pdf'
            page.pdf(path=str(gray),prefer_css_page_size=True,print_background=True,display_header_footer=False)
            gray_text=test_pdf(gray)
            # Both preserve the same source/return figures; historical direction
            # glyphs are additionally rendered in grayscale.
            import re
            numbers=lambda t:re.findall(r'[+−-]?\d+(?:\.\d+)?',t)
            assert numbers(color_text)==numbers(gray_text),'Colour/grayscale numeric text changed'
            results.append({'print':'A3 landscape','colour_pages':1,'gray_pages':1,'numeric_parity':True,'status':'PASS'})
        page.close()
    browser.close()
(out/'results.json').write_text(json.dumps(results,indent=2))
print(json.dumps(results,indent=2))
