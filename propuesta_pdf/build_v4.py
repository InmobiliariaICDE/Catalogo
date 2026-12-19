import re
s = open('propuesta_pdf/propuesta_v3B.html', encoding='utf-8').read()
tag = '<img class="logo" src="logo_index.png" alt="ICDE Inmobiliaria" style="width:500px;top:56px;border-radius:0;filter:drop-shadow(0 4px 16px rgba(0,0,0,.8))">'
n = re.sub(r'<img class="logo"[^>]*>', lambda m: tag, s, count=1)
assert n != s
open('propuesta_pdf/propuesta_v4.html', 'w', encoding='utf-8').write(n)
