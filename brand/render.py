#!/usr/bin/env python3
"""render.py in.svg|in.html out.png WIDTH [HEIGHT] : draws with headless Chrome, transparent background."""
import sys,subprocess,tempfile,pathlib,os
src,out,w=sys.argv[1],os.path.abspath(sys.argv[2]),int(sys.argv[3]);h=int(sys.argv[4]) if len(sys.argv)>4 else w
p=pathlib.Path(src).resolve()
with tempfile.TemporaryDirectory() as t:
    if p.suffix=='.svg':
        f=pathlib.Path(t)/'a.html'
        f.write_text(f'<!doctype html><style>*{{margin:0}}body{{overflow:hidden}}img{{display:block;width:{w}px;height:{h}px}}</style><img src="{p.as_uri()}">')
    else: f=p
    W,H=max(w,600),max(h,600)
    raw=pathlib.Path(t)/'r.png'
    subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','--headless=new','--mute-audio','--hide-scrollbars','--disable-gpu','--allow-file-access-from-files','--force-device-scale-factor=1','--default-background-color=00000000',f'--user-data-dir={t}/p',f'--window-size={W},{H}','--virtual-time-budget=4000',f'--screenshot={raw}',f.as_uri()],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=90)
    from PIL import Image
    Image.open(raw).crop((0,0,w,h)).save(out)
