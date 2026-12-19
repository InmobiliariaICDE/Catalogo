import shutil
shutil.copy('imagenes/logo_icde_inmobiliaria.png', 'propuesta_pdf/logo_index.png')
s = open('propuesta_pdf/propuesta_v3B.html', encoding='utf-8').read()
old = '<div class="top"><img src="logo_tri.jpg" alt=""><span>ICDE<small>INMOBILIARIA</small></span></div>'
print(s.count(old))
s = s.replace(old, '<div class="top"><img src="logo_index.png" alt="ICDE Inmobiliaria"></div>')
s = s.replace('.top img { height: 52px; border-radius: 6px; }', '.top img { height: 62px; width:auto; }')
open('propuesta_pdf/propuesta_v4.html', 'w', encoding='utf-8').write(s)
