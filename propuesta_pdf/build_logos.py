from PIL import Image
import numpy as np
im = Image.open('propuesta_pdf/logo_full_src.jpg').convert('RGB')
a = np.array(im).astype(float); m = a.max(axis=2)
alpha = np.clip((m - 22) / 60, 0, 1)
r = Image.fromarray(np.dstack([a, alpha * 255]).astype('uint8'), 'RGBA')
bb = r.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox(); r = r.crop(bb)
r.thumbnail((700, 700), Image.LANCZOS); r.save('propuesta_pdf/logoB_clean.png'); print(r.size)
A = Image.open('propuesta_pdf/logoA.png')
A = A.resize((int(A.size[0] * 1.6), int(A.size[1] * 1.6)), Image.LANCZOS); A.save('propuesta_pdf/logoA.png'); print(A.size)
s = open('propuesta_pdf/propuesta_v2.html', encoding='utf-8').read()
old = '<img class="logo" src="logo_full.jpg" alt="ICDE Inmobiliaria">'
assert old in s
ta = '<img class="logo" src="logoA.png" alt="ICDE Inmobiliaria" style="width:230px;background:#fff;padding:20px 26px;border-radius:22px;box-shadow:0 8px 30px rgba(0,0,0,.45)">'
tb = '<img class="logo" src="logoB_clean.png" alt="ICDE Inmobiliaria" style="width:250px;border-radius:0;filter:drop-shadow(0 4px 14px rgba(0,0,0,.7))">'
open('propuesta_pdf/propuesta_v3A.html', 'w', encoding='utf-8').write(s.replace(old, ta))
open('propuesta_pdf/propuesta_v3B.html', 'w', encoding='utf-8').write(s.replace(old, tb))
