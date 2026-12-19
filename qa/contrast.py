"""Run with Python 3, from any working directory. Uses the actual CSS tokens."""
from pathlib import Path
import re
s = (Path(__file__).resolve().parents[1] / 'system.css').read_text()
tokens = dict(re.findall(r'--([a-z0-9-]+):\s*#([0-9a-f]{6}|[0-9a-f]{3});', s))
def rgb(name):
    h = tokens[name]
    if len(h)==3: h=''.join(x*2 for x in h)
    return [int(h[i:i+2],16) for i in (0,2,4)]
def lum(values):
    def linear(v):
        x=v/255
        return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
    return sum(linear(v)*w for v,w in zip(values,[.2126,.7152,.0722]))
def test(text,bg,threshold=4.5):
    a,b=sorted([lum(rgb(text)),lum(rgb(bg))])
    ratio=(b+.05)/(a+.05)
    print(f'{text:16} {bg:16} {ratio:5.2f}   minimum {threshold}')
    assert ratio>=threshold
for fg in ('navy','secondary','muted','blue'):
    test(fg,'surface')
for fg in ('surface','yellow'):test(fg,'paper')
for bg in ('mint','peach','lilac','lemon'):
    for fg in ('navy','secondary'):test(fg,bg)
for bg in ('blue','primary-hover','primary-down','navy'):test('surface',bg)
for bg in ('yellow','accent-hover','accent-down','secondary-hover','secondary-down'):test('navy',bg)
for state in ('success','error','warning','info'):test(state,state+'-bg')
test('disabled-fg','disabled')
test('yellow','blue')
test('control','surface',3)
# Upper bound if the full white grid opacity fell beneath type.
tokens['grid']=''.join(f'{round(c*.88+255*.12):02x}' for c in rgb('blue'))
test('surface','grid')
test('yellow','grid',3)
