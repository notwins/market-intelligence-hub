"""Daily Treasury decision sheet. Deterministic, vector tables and charts, no external calls."""
import math
import zlib
from datetime import date
from functools import lru_cache

W, H = 945, 690
NAVY, INK, MUTED = '142D45', '222D31', '45535A'
GREEN, BLUE, RED, TEAL = '166534', '1E40AF', 'A23131', '007190'
RULE, BG, WASH, WHITE = 'D8E3E4', 'F4F5F1', 'EBF4F6', 'FFFFFF'
DASH = '—'
BASE = 'https://notwins.github.io/market-intelligence-hub/'
SOURCES = {
    'Market Intel': BASE + 'ust-sweet-spot.html',
    'WSJ quotes': 'https://www.wsj.com/market-data/bonds/treasuries',
    'Fixed AR': BASE + 'data/master-v3.json',
    'TreasuryDirect': 'https://www.treasurydirect.gov/auctions/auction-query/',
    'FedInvest': 'https://www.treasurydirect.gov/GA-FI/FedInvest/selectSecurityPriceDate.htm',
    'US Treasury': 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve',
    'Method': 'https://home.treasury.gov/policy-issues/financing-the-government/interest-rate-statistics/treasury-yield-curve-methodology',
    **{'FRED '+i+'Y': 'https://fred.stlouisfed.org/series/DGS'+i for i in ('10','20','30')},
}
# Standard Type 1 Helvetica advance widths, in thousandths of an em.
_WIDTHS = [
    [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278]+[556]*10+
    [278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,
     556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,
     469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,
     556,556,333,500,278,556,500,722,500,500,500,334,260,334,584],
    [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278]+[556]*10+
    [333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,
     611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,
     584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,
     611,611,389,556,333,611,556,778,556,556,500,389,280,389,584],
]


def width(s, size, bold=False):
    widths = _WIDTHS[int(bold)]
    extra = {'·':278, '–':556, '—':1000, '’':278, '•':350, '÷':584}
    return size * sum(widths[ord(ch)-32] if 32 <= ord(ch) <= 126 else extra.get(ch,600)
                      for ch in s) / 1000


def lit(s):
    return '(' + str(s).replace('\\','\\\\').replace('(','\\(').replace(')','\\)').replace('\n',' ') + ')'


def n(x):
    return ('%.2f' % x).rstrip('0').rstrip('.') or '0'


@lru_cache(maxsize=512)
def rgb(h):
    return ' '.join('%.3f' % (int(h[i:i+2],16)/255) for i in (0,2,4))


def as_bytes(s):
    return s.encode('cp1252', 'replace')


def assemble(pages):
    """Small PDF 1.4 writer with per-page compressed graphics and URI annotations."""
    objects = [b'',b'']
    for font in ('Helvetica','Helvetica-Bold'):
        objects.append(as_bytes('<< /Type /Font /Subtype /Type1 /BaseFont /'+font+
                                ' /Encoding /WinAnsiEncoding >>'))
    kids = []
    for p in pages:
        stream = zlib.compress(as_bytes('\n'.join(p.ops)), 9)
        objects.append(as_bytes('<< /Length %d /Filter /FlateDecode >>\nstream\n'%len(stream))
                       +stream+b'\nendstream')
        content = len(objects)
        annotations = []
        for x,y,w,h,link in p.links:
            coords = ' '.join(map(n, (x,H-y-h,x+w,H-y)))
            objects.append(as_bytes(f'<< /Type /Annot /Subtype /Link /Rect [{coords}] '
                                    f'/Border [0 0 0] /A << /S /URI /URI {lit(link)} >> >>'))
            annotations.append(f'{len(objects)} 0 R')
        objects.append(as_bytes('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 945 690] '
                                '/Resources << /Font << /R 3 0 R /B 4 0 R >> >> '
                                f'/Contents {content} 0 R /Annots [{" ".join(annotations)}] >>'))
        kids.append(f'{len(objects)} 0 R')
    objects[0] = b'<< /Type /Catalog /Pages 2 0 R >>'
    objects[1] = as_bytes(f'<< /Type /Pages /Count {len(kids)} /Kids [{" ".join(kids)}] >>')
    objects.append(as_bytes('<< /Title (US Treasury sweet spot | 10-20 years) /Author (Market Intel) >>'))
    buf = bytearray(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
    offsets = []
    for index,obj in enumerate(objects,1):
        offsets.append(len(buf))
        buf.extend(as_bytes(f'{index} 0 obj\n')+obj+b'\nendobj\n')
    xref = len(buf)
    buf.extend(as_bytes(f'xref\n0 {len(objects)+1}\n0000000000 65535 f \n'))
    for start in offsets:
        buf.extend(as_bytes('%010d 00000 n \n'%start))
    buf.extend(as_bytes(f'trailer\n<< /Size {len(objects)+1} /Root 1 0 R '
                        f'/Info {len(objects)} 0 R >>\nstartxref\n{xref}\n%%EOF\n'))
    return bytes(buf)


class Page:
    def __init__(self):
        self.ops = ['1 J 1 j']
        self.links = []

    def text(self, x,y,s,size=11,col=INK,b=False,align='l',limit=None):
        s = str(s)
        w = width(s,size,b)
        if limit and w > limit:
            size *= limit/w
            w = limit
        if align == 'r':
            x -= w
        elif align == 'c':
            x -= w/2
        self.ops.append(f'BT /{"B" if b else "R"} {n(size)} Tf {rgb(col)} rg '
                        f'1 0 0 1 {n(x)} {n(H-y)} Tm {lit(s)} Tj ET')
        return w

    def rect(self,x,y,w,h,col,edge=None,r=0):
        p = [f'q {rgb(col)} rg']
        if edge:
            p.append(rgb(edge)+' RG .7 w')
        y = H-y-h
        if r:
            r = min(r,w/2,h/2)
            def pt(a,b):
                return n(a)+' '+n(b)
            p.append(f'{pt(x+r,y)} m {pt(x+w-r,y)} l {pt(x+w,y)} {pt(x+w,y+r)} v '
                     f'{pt(x+w,y+h-r)} l {pt(x+w,y+h)} {pt(x+w-r,y+h)} v '
                     f'{pt(x+r,y+h)} l {pt(x,y+h)} {pt(x,y+h-r)} v '
                     f'{pt(x,y+r)} l {pt(x,y)} {pt(x+r,y)} v h')
        else:
            p.append(' '.join(map(n,(x,y,w,h)))+' re')
        p.append('B Q' if edge else 'f Q')
        self.ops.append(' '.join(p))

    def path(self,pts,col=RULE,weight=.75,dash=''):
        p = [f'q {rgb(col)} RG {n(weight)} w [{dash}] 0 d']
        start = True
        for xy in pts:
            if xy is None:
                start = True
            else:
                p.append(f'{n(xy[0])} {n(H-xy[1])} '+('m' if start else 'l'))
                start = False
        self.ops.append(' '.join(p)+' S Q')

    def line(self,x1,y1,x2,y2,col=RULE,weight=.75,dash=''):
        self.path([(x1,y1),(x2,y2)],col,weight,dash)

    def point(self,x,y,col,r=2.5):
        self.rect(x-r,y-r,2*r,2*r,col,r=r)


def num(x, places=2, signed=False):
    if x is None:
        return DASH
    s = f'{x:.{places}f}'
    if places:
        s = s.rstrip('0').rstrip('.')
    if s == '-0':
        s = '0'
    return ('+' if signed and x>0 and s!='0' else '')+s


def pct(x,d=2,signed=False):
    return num(x,d,signed)+'%' if x is not None else DASH


def stamp(s,fmt='%d %b %Y'):
    return date.fromisoformat(s[:10]).strftime(fmt) if s else DASH


def label(b):
    return f"{pct(b['coupon'],3)}  ·  {stamp(b['mat'])}"


def ar(b):
    return pct(b.get('ar'),0)+('^' if b.get('est') and b.get('ar') is not None else '')


def boxrange(values, fallback=(0,1)):
    vals = [v for v in values if v is not None]
    return (min(vals),max(vals)) if vals else fallback


def heat(x,span,kind):
    if x is None:
        return BG
    a,b = span
    t = ((x-a)/(b-a)) if b>a else .5
    end = (185,216,248) if kind=='y' else (182,225,202)
    return ''.join('%02x'%round(255-(255-c)*(.08+.92*max(0,min(1,t)))) for c in end)


def header(data,sec,title,subtitle):
    p = Page()
    p.text(27,26,'MARKET INTEL    /    BONDS LIVE',10,GREEN,True)
    p.text(241,26,sec.upper(),10,NAVY,True)
    verified = data.get('checkedSGT','')
    check = (stamp(verified)+'  '+verified[11:16]+' SGT') if verified else DASH
    p.text(918,26,'Quotes  '+stamp(data['date'])+'  ET     /     Checked  '+check,10,MUTED,False,'r')
    p.line(27,37,918,37)
    p.text(27,68,title,24,NAVY,True,limit=887)
    p.text(27,89,subtitle,11.7,MUTED,limit=887)
    return p


def foot(p,number,total,links):
    p.line(27,649,918,649)
    p.text(27,670,'SOURCES',9.1,MUTED,True)
    x = 89
    for key in ['Market Intel']+links:
        w = p.text(x,670,key,10.2,TEAL,True)
        p.links.append((x,658,w,17,SOURCES[key]))
        p.line(x,672,x+w,672,TEAL,.45)
        x += w+17
    p.text(713,670,'Daily data screenshot unavailable',9.1,MUTED,False,'r')
    p.text(918,670,f'US TREASURIES     /     {number:02d}     OF     {total:02d}',9.5,NAVY,True,'r')


def delta(a,b,factor=1):
    return None if a is None or b is None else (a-b)*factor


def value(seq,i):
    return seq[i] if seq and i<len(seq) else None


def legend(p,x,y,label_,col,dash='',weight=2.1):
    p.line(x,y-3.5,x+26,y-3.5,col,weight,dash)
    p.text(x+33,y,label_,10.5,INK,True)


def ticks(vals,count=5):
    lo,hi=boxrange(vals)
    if hi-lo < .0001:
        lo,hi=lo-.1,hi+.1
    raw=(hi-lo)/count
    exp=10**math.floor(math.log10(raw))
    step=next(f for f in (1,1.5,2,2.5,3,4,5,6,7.5,8,10) if exp*f>=raw)*exp
    return [j*step for j in range(math.floor(lo/step),math.ceil(hi/step)+1)]


def overview(data,bonds,picks):
    first,early,top = picks
    t='Compare US Treasuries with 10–20 years left'
    if first:
        t=f"First quote to request   /   {label(first)}"
    caption = f"{len(bonds)} fixed-rate USD Treasuries with 10–20 years left and coupons above 4%. Indicative asks per US$100 face. Assumed settlement on {stamp(data['settle'])}."
    p=header(data,'01    /    Trade selection',t,caption)
    for j,(name,b,note) in enumerate([
            ('Lowest duration near the top',first,'Within 3 bp of the best yield'),
            ('Earlier maturity',early,'Highest yield with 10–17 years left'),
            ('Highest asked yield',top,'Highest yield with 10–20 years left')]):
        x=27+j*301
        p.rect(x,107,289,174,'F1F8F3' if j==0 else WHITE,'AACDB9' if j==0 else RULE,9)
        p.text(x+14,130,name,12.1,GREEN if j==0 else NAVY,True)
        p.text(x+14,150,note,10.5,MUTED)
        if not b:
            p.text(x+14,196,'No eligible quote',15,MUTED,True)
            continue
        p.text(x+14,178,label(b),16,NAVY,True)
        p.text(x+14,196,b['isin'],10.8,MUTED)
        p.text(x+14,227,pct(b['y'],3),24,BLUE,True)
        p.text(x+140,226,'Ask   '+num(b['ask']),14,GREEN,True)
        p.line(x+14,240,x+275,240)
        p.text(x+14,263,'Mod. duration   '+num(b['dur'])+'Y',11.6,INK,True)
        p.text(x+274,263,'AR   '+ar(b),11.6,INK,True,'r')
    p.text(27,309,'What the extra yield buys',16,NAVY,True)
    if first and top:
        gap = delta(top['y'],first['y'],100)
        diff = delta(top['dur'],first['dur'])
        sentence = ('The highest yield also has the lowest duration inside the 3 bp range.' if first['isin']==top['isin'] else
                    f"The top yield adds {num(gap,1)} bp and {num(diff)} years of modified duration versus the first choice.")
    else:
        sentence='Compare like-for-like clean offers and confirm accrued interest before trading.'
    p.text(27,329,sentence,11.8,INK,limit=880)
    mids=[b for b in bonds if b['mat'].startswith('2043-')]
    rows=[(name,b) for name,b in [('First quote',first),('Earlier',early),('Highest YTM',top)] if b]
    rows.extend(('2043 peer',b) for b in mids if b['isin'] not in {v['isin'] for _,v in rows})
    cols=[('Role',98),('Coupon  /  Maturity',159),('Ask',69),('Accrued',72),('Dirty',70),('YTM',73),('Current',70),('DV01',69),('-50 bp',72),('+50 bp',72),('AR',67)]
    draw_table(p,cols,[[role,label(b),num(b['ask']),num(b['ai']),num(b['dirty']),pct(b['y'],3),
                       pct(b['cur']),num(b['dv'],0),pct(b['down'],2,True),pct(b['up'],2,True),ar(b)] for role,b in rows],
               343,min(25,135/max(1,len(rows))),2,selected={0} if first else set(),
               accents={1:NAVY,5:BLUE,8:GREEN,9:RED},size=11.2)
    y = 343+25+min(25,135/max(1,len(rows)))*len(rows)
    p.text(27,y+17,'Current yield = annual coupon / clean ask. DV01 is the approximate USD change per 1 bp for US$100K face. Shocks reprice the dirty value.',10.4,MUTED,limit=891)
    if len(mids)==2:
        a,b=mids
        p.text(27,y+36,'2043 comparison',11.6,NAVY,True)
        p.text(137,y+36, f"{stamp(b['mat'],'%b')} versus {stamp(a['mat'],'%b')}   ·   "
               f"{num((b['y']-a['y'])*100,1,True)} bp of YTM   ·   {num(b['ask']-a['ask'],2,True)} clean price points   ·   "
               f"{num(b['dur']-a['dur'],2,True)} years of duration.",11.2,INK,limit=773)
    status = data.get('historyStatus') or {}
    if status:
        partial = status.get('status') != 'complete'
        text = 'Partial history' if partial else 'History coverage'
        detail = (f"{num(status.get('priceCount'),0)} of {num(status.get('priceExpected'),0)} eligible FedInvest prices"
                  f"    ·    {num(status.get('monthCount'),0)} of {len(data.get('histDates', []))} monthly curve observations")
        p.text(27,545,text,11.1,RED if partial else NAVY,True)
        p.text(137,545,detail,11,INK,limit=777)
    p.rect(27,556,891,80,BG,r=8)
    p.text(41,577,'Before trading',12,NAVY,True)
    p.text(41,596,'Request firm prices for the same face amount and settlement. Compare net yields after fees, accrued interest and any FX or financing cost.',11,INK,limit=863)
    master = ('the '+stamp(data['arDate'])+' master') if data.get('arDate') else 'Market Intel'
    p.text(41,615,f"Fixed AR is the advance ratio in {master}. ^ marks a two-bond estimate. Confirm the current lending value with the lender.",10.9,MUTED,limit=863)
    return p,['WSJ quotes','TreasuryDirect','Fixed AR']


def draw_table(p,cols,rows,y,rh,left=0,selected=(),colors=None,accents=None,size=11.1):
    colors,accents=colors or {},accents or {}
    scale=891/sum(w for _,w in cols)
    cols=[(name,w*scale) for name,w in cols]
    p.rect(27,y,891,25,NAVY)
    for i,items in enumerate([[s for s,_ in cols]]+rows):
        head=i==0
        top=y if head else y+25+rh*(i-1)
        h=25 if head else rh
        if not head:
            p.rect(27,top,891,h,'EEF6EF' if i-1 in selected else WHITE if i%2 else 'F7F9F8')
        x=27
        for j,((_,w),item) in enumerate(zip(cols,items)):
            if not head and (i-1,j) in colors:
                p.rect(x+.65,top+.45,w-1.3,h-.9,colors[i-1,j])
            fg=WHITE if head else ('718087' if item==DASH else accents.get(j,INK))
            bold=head or i-1 in selected or (j in accents and item!=DASH)
            fs=10.2 if head else min(size,.72*h)
            p.text(x+7 if j<left else x+w-7,top+h/2+.34*fs,item,fs,fg,bold,'l' if j<left else 'r',w-12)
            x+=w
        if not head and i-1 in selected:
            p.rect(27,top,3,h,GREEN)
            p.line(27,top+.3,918,top+.3,GREEN,.8)
            p.line(27,top+h-.3,918,top+h-.3,GREEN,.8)
    p.line(27,y+25+rh*len(rows),918,y+25+rh*len(rows))


def screen(data,allb,part,first,mode,partname):
    flags={i for i,b in enumerate(part) if first and b['isin']==first['isin']}
    rows,colors=[],{}
    if mode=='live':
        p=header(data,'02    /    Market quotes','The full Treasury screen'+partname,
                 'Ordered by maturity. Darker blue shows a higher asked YTM. The green outline marks the lowest duration within 3 bp of the top yield.')
        cols=list(zip(['Coupon','Maturity','ISIN','Years','Bid','Ask','YTM','Current','Mod. dur.','DV01','+50 bp','AR'],
                      [67,91,113,57,69,69,74,72,73,60,76,60]))
        span=boxrange(b['y'] for b in allb)
        for i,b in enumerate(part):
            rows.append([pct(b['coupon'],3),stamp(b['mat']),b['isin'],num(b['yrs'],1),
                         num(b['bid']),num(b['ask']),pct(b['y'],3),pct(b['cur']),num(b['dur']),
                         num(b['dv'],0),pct(b['up'],2,True),ar(b)])
            colors[i,6]=heat(b['y'],span,'y')
        accents={0:GREEN,5:NAVY,6:BLUE,10:RED}
        note='Clean USD prices per 100 face. Duration in years. DV01 in USD per US$100K face. The +50 bp column shows the immediate dirty-price change.'
        missing=sum(b.get('ar') is None for b in allb)
        est=sum(bool(b.get('est')) and b.get('ar') is not None for b in allb)
        sub=f"Fixed AR  /  {stamp(data.get('arDate'))} master   ·   {len(allb)-missing-est} direct   ·   {est} estimated (^)   ·   {missing} missing. Estimates average the two nearest terms and coupons, rounded to 1%."
        links=['WSJ quotes','Fixed AR','TreasuryDirect']
    else:
        yields=mode=='yy'
        col=BLUE if yields else GREEN
        cat='04    /    Yield history' if yields else '03    /    Price history'
        title='Yields implied by FedInvest prices' if yields else 'FedInvest price history'
        subtitle=('Darker blue shows a higher annual yield. Yields use the same-day reference price and the remaining contractual cash flows.' if yields else
                  'Darker green shows a higher price per US$100 face. The same scale applies to all six dates. Changes exclude coupon income.')
        p=header(data,cat,title+partname,subtitle)
        dates=data.get('historyStatus',{}).get('priceDates') or [r.get('date') for r in data['curves']]
        cols=list(zip(['Coupon','Maturity','ISIN','AR','Latest','1M','3M','6M','9M','12M','12M bp' if yields else '12M pts'],
                      [66,83,108,58,82,82,82,82,82,82,84]))
        span=boxrange(v for b in allb for v in b.get(mode,[]) if v is not None)
        for i,b in enumerate(part):
            seq=[value(b.get(mode),j) for j in range(6)]
            change=delta(seq[0],seq[-1],100 if yields else 1)
            rows.append([pct(b['coupon'],3),stamp(b['mat']),b['isin'],ar(b)]+
                        [pct(v) if yields else num(v) for v in seq]+[num(change,1 if yields else 2,True)])
            for j,v in enumerate(seq):
                colors[i,j+4]=heat(v,span,'y' if yields else 'p')
        accents={0:GREEN,4:col,10:NAVY}
        note='Dates    /    '+'     ·     '.join(k+'  '+stamp(value(dates,j),'%d %b %y') for j,k in enumerate(['Latest','1M','3M','6M','9M','12M']))
        sub='FedInvest BUY prices for special securities are treated as clean. A dash marks missing or pre-issue data. ^ marks an estimated advance ratio.'
        links=['FedInvest','TreasuryDirect','Fixed AR']
    draw_table(p,cols,rows,104,min(20.3,458/max(1,len(rows))),3,flags,colors,accents)
    p.text(27,608,note,10.9,NAVY,True,limit=890)
    p.text(27,628,sub,10.7,MUTED,limit=890)
    return p,links


def curve_page(data):
    cs=data['curves']
    tenors=['1','2','3','5','7','10','20','30']
    current=cs[0]
    spread=delta(current.get('20'),current.get('10'),100)
    far=delta(current.get('30'),current.get('20'),100)
    title='US Treasury par yields by maturity'
    if spread is not None and far is not None:
        title=f'10Y to 20Y   {num(spread,1,True)} bp      /      20Y to 30Y   {num(far,1,True)} bp'
    p=header(data,'05    /    Six yield curves',title,
             'Compare identical maturities across dates. Annual yields are in percent. Line segments join the published benchmarks. Gaps mark missing observations.')
    palette=[BLUE,GREEN,'94462D','007190','8C652D','566C85']
    styles=['','7 3','2 3','10 4 2 4','6 2 1 2','1 3']
    tags=['Latest','1M','3M','6M','9M','12M']
    for j,c in enumerate(cs):
        legend(p,38+147*j,123,tags[j]+'  '+stamp(c.get('date'),'%d %b %y'),palette[j],styles[j],2.8 if j==0 else 1.9)
    x0,x1=77,891
    y0,y1=151,389
    span=boxrange(c.get(t) for c in cs for t in tenors)
    yr=ticks(span,6)
    xx=lambda t:x0+(x1-x0)*(int(t)-1)/29
    yy=lambda v:y1-(v-yr[0])/(yr[-1]-yr[0])*(y1-y0)
    p.rect(xx('10'),y0,xx('20')-xx('10'),y1-y0,'F1F7F3')
    for v in yr:
        p.line(x0,yy(v),x1,yy(v))
        p.text(x0-10,yy(v)+3.5,pct(v,3),10.7,MUTED,False,'r')
    for t in tenors:
        p.line(xx(t),y1,xx(t),y1+4,MUTED)
        p.text(xx(t),y1+18,t+'Y',10.7,NAVY,True,'c')
    for j in reversed(range(len(cs))):
        c=cs[j]
        pts=[(xx(t),yy(c[t])) if c.get(t) is not None else None for t in tenors]
        p.path(pts,palette[j],2.8 if j==0 else 1.8,styles[j])
        for xy in pts:
            if xy:
                p.point(*xy,palette[j],3 if j==0 else 1.9)
    cols=[('Observation',144)]+[(t+'Y',80) for t in tenors]+[('20Y - 10Y',107)]
    rows,colors=[],{}
    for i,c in enumerate(cs):
        s=delta(c.get('20'),c.get('10'),100)
        rows.append([tags[i]+'    '+stamp(c.get('date'))]+[pct(c.get(t)) for t in tenors]+
                    [num(s,1,True)+' bp' if s is not None else DASH])
        for j,t in enumerate(tenors):
            colors[i,j+1]=heat(c.get(t),span,'y')
    draw_table(p,cols,rows,425,23,1,{0},colors,{6:BLUE,7:BLUE,9:NAVY})
    p.text(27,607,'The shaded band covers the 10–20 year screen. A steeper line pays more yield for extra maturity, with greater exposure to rate changes.',11,NAVY,True,limit=890)
    p.text(27,628,'Official par yields use indicative bids. The individual bonds on the trading screen use dealer-side asks. Basis and observation times can differ.',10.8,MUTED,limit=890)
    return p,['US Treasury','Method','FRED 10Y','FRED 20Y','FRED 30Y']


def history_page(data,part,axis,number):
    dates=data.get('histDates',[])
    first=next((d for d in dates if d),None)
    last=next((d for d in reversed(dates) if d),None)
    span=stamp(part[0]['mat'],'%b %Y')+' to '+stamp(part[-1]['mat'],'%b %Y')
    p=header(data,f'{number:02d}    /    Price simulation',f'Modelled clean prices   /   {span}',
             f"Monthly yield scenarios, {stamp(first,'%b %Y')} to {stamp(last,'%b %Y')}. USD per 100 face. A rise in market yields generally lowers the value of fixed cash flows.")
    legend(p,27,113,'Today’s remaining term at past yields',TEAL,'',2.4)
    legend(p,309,113,'Actual remaining term from issue date',NAVY,'6 2',1.9)
    p.point(638,109,GREEN,3)
    p.text(647,113,'Latest clean ask',10.5,INK,True)
    p.text(918,113,'All panels share one scale',10.4,MUTED,False,'r')
    rows=max(1,math.ceil(len(part)/2))
    slot=458/rows
    for j,b in enumerate(part):
        x=27+451*(j%2)
        top=126+(j//2)*slot
        height=slot-9
        p.rect(x,top,440,height,WHITE,RULE,8)
        p.text(x+12,top+18,label(b),12.3,NAVY,True)
        p.text(x+173,top+18,b['isin'],9.9,MUTED)
        p.text(x+427,top+18,'Ask  '+num(b.get('ask')),11.6,GREEN,True,'r')
        x0=x+40
        x1=x+418
        y0=top+32
        y1=top+height-24
        whole=max(1,len(dates)-1)
        xx=lambda j:x0+(x1-x0)*j/whole
        yy=lambda v:y1-(v-axis[0])/(axis[-1]-axis[0])*(y1-y0)
        for k in axis:
            p.line(x0,yy(k),x1,yy(k))
            p.text(x0-7,yy(k)+3.2,num(k,1),9.4,MUTED,False,'r')
        for jx in sorted(set(round(whole*j/4) for j in range(5))):
            d=value(dates,jx)
            p.text(xx(jx),y1+15,stamp(d,'%Y'),9.5,MUTED,False,'c')
        for which,color,dash,w in [(0,TEAL,'',2.05),(1,NAVY,'5 2',1.55)]:
            pts=[]
            for i,pair in enumerate(b.get('hist',[])[:len(dates)]):
                price=value(pair,which)
                pts.append((xx(i),yy(price)) if price is not None and dates[i] else None)
            p.path(pts,color,w,dash)
            for i,point in enumerate(pts):
                if point and (i==0 or not pts[i-1]) and (i==len(pts)-1 or not pts[i+1]):
                    p.point(*point,color,2.1)
        if b.get('ask') is not None:
            p.point(x1,yy(b['ask']),WHITE,4.4)
            p.point(x1,yy(b['ask']),GREEN,3.3)
    p.text(27,601,'Solid lines reprice the current cash flows against earlier curves. Dashed lines allow for the bond’s changing maturity after issue.',11.1,NAVY,True,limit=891)
    p.text(27,621,'Both paths use interpolated 10Y, 20Y and 30Y Treasury yields. Pre-issue simulations are hypothetical. Only the dot is a quoted ask. Gaps indicate missing data.',10.6,MUTED,limit=891)
    return p,['WSJ quotes','US Treasury','FRED 10Y','FRED 20Y','FRED 30Y']


def tables(data, root):
    """Return a complete PDF byte string. The caller owns all I/O and release checks."""
    bonds=sorted(data['bonds'],key=lambda b:(b['mat'],b['coupon'],b['isin']))
    lookup={b['isin']:b for b in bonds}
    picks=[lookup.get(data.get('picks',{}).get(k)) for k in ('primary','earlier','highest')]
    pages=[overview(data,bonds,picks)]
    for mode in ('live','vals','yy'):
        for j in range(0,len(bonds),28):
            suffix='   /   '+str(j//28+1) if len(bonds)>28 else ''
            pages.append(screen(data,bonds,bonds[j:j+28],picks[0],mode,suffix))
    pages.append(curve_page(data))
    vals=[v for b in bonds for pair in b.get('hist',[]) if pair for v in pair if v is not None]
    vals.extend(b['ask'] for b in bonds if b.get('ask') is not None)
    axis=ticks(vals,3)
    # Keep the final chart page readable even when only one or two issues roll in.
    start=0
    while start<len(bonds):
        remaining=len(bonds)-start
        take=4 if remaining in (7,8) else min(6,remaining)
        pages.append(history_page(data,bonds[start:start+take],axis,len(pages)+1))
        start+=take
    for i,(p,links) in enumerate(pages,1):
        foot(p,i,len(pages),links)
    return assemble([p for p,_ in pages])


def render(data, root):
    """Keep original auction evidence separate from current indicative offers."""
    from io import BytesIO
    from pathlib import Path
    from pypdf import PdfWriter
    body = tables(data, root)
    if not any(b['mat'].startswith('2043-') for b in data['bonds']):
        return body
    writer = PdfWriter()
    writer.append(BytesIO(body))
    writer.append(str(Path(root) / 'site/assets/ust-sweet/auctions.pdf'))
    writer.add_metadata({'/Title': 'UST sweet spot | Market Intel | ' + data['date'],
                         '/Author': 'Market Intel | Bonds Live'})
    out = BytesIO()
    writer.write(out)
    return out.getvalue()
