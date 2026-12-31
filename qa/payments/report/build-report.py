import json,re,random,sys,os,subprocess
from playwright.sync_api import sync_playwright
from PIL import Image
from pypdf import PdfReader
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=HERE+'/_out'; os.makedirs(OUT,exist_ok=True)
import glob
raw=json.load(open(sys.argv[1]))['result']; rows=json.loads(re.search(r'<untrusted-data-[^>]*>\s*(\[.*?\])\s*</untrusted-data-',raw,re.S).group(1))
sets={}
for r in rows: sets.setdefault(r['ex'],[]).append(r)
def mk(title,rs,seed):
    rnd=random.Random(seed); qs=[]
    skip=rnd.randrange(len(rs))
    for i,r in enumerate(sorted(rs,key=lambda r:r['n'])):
        key='ABCD'[int(r['key'])]; mine=key if rnd.random()<0.8 else rnd.choice([l for l in 'ABCD' if l!=key])
        if i==skip: mine=None
        qs.append(dict(n=i+1,q=r['q'],opts=dict(A=r['a'],B=r['b'],C=r['c'],D=r['d']),key=key,expl=r['expl'],mine=mine,marks=1))
    return dict(test=title,profile=dict(name='Sample Student',loginLabel='Username',login='sample_10b',mobile='9876543210',course='10th Standard',track='Competitive exams',address='Sample Govt. High School, Main Road, Shivamogga, Karnataka 577201'),date='31 Dec 2026',questions=qs,history=[dict(label=l,pct=p) for l,p in [('12 Dec',55),('18 Dec',62),('24 Dec',71),('28 Dec',68)]])
results=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for i,(title,rs) in enumerate(sorted(sets.items())):
        d=mk(title,rs,i); name=re.sub(r'\W+','_',title)[:30]
        open(f'{OUT}/{name}.html','w').write(f'<!doctype html><html><head><meta charset="utf-8"><base href="../../../../"><link rel="stylesheet" href="qa/payments/report/report.css"><script src="qa/payments/report/report-charts.js"></script><script src="qa/payments/report/report.js"></script></head><body><script>renderReport({json.dumps(d)}).then(r=>window.__r=r)</script></body></html>')
        pg=b.new_page(); pg.route('**/cdn.jsdelivr.net/**',lambda r:r.abort()); pg.goto(f'http://127.0.0.1:8768/qa/payments/report/_out/{name}.html'); pg.wait_for_function('window.__r'); info=pg.evaluate('window.__r')
        pdf=f'{OUT}/{name}.pdf'
        dense=False
        def mkpdf():
          pg.pdf(path=pdf,format='A4',print_background=True,margin=dict(top='10mm',bottom='15mm',left='11mm',right='11mm'),display_header_footer=True,header_template='<span></span>',footer_template='<div style="width:100%;font:8px sans-serif;text-align:center;color:#3b4863">RIGHT MARK \u00b7 rightmarkexam.in \u00b7 Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>')
        mkpdf(); n=len(PdfReader(pdf).pages); n2=info['estimatedPages']; dense=info['hiddenExplanations']
        kb=os.path.getsize(pdf)//1024
        results.append((title,len(d['questions']),n,n2,dense,kb,info['correct'])); pg.close()
    b.close()
for t,q,n,est,hid,kb,cor in results: print(f'actual {n} pages (estimated {est}), explanations hidden: {hid} of {cor} correct answers, {kb} KB, {q} questions, {t}')
