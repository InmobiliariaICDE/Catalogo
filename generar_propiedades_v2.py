#!/usr/bin/env python3
"""
generar_propiedades_v2.py
=========================
Lee TODAS las propiedades directamente desde el Apps Script de Google
y genera un archivo HTML por propiedad con:

  ✓ Diseño idéntico al modal del homepage
  ✓ Galería con miniaturas y lightbox
  ✓ Tabla de características (zona, estrato, área, piscina, etc.)
  ✓ Iconos de habitaciones, baños, garaje, pisos, cocina
  ✓ Secciones Puntos Clave y Descripción separadas
  ✓ SEO 100%: title, meta description, H1, Schema, Breadcrumb, OG
  ✓ Sin redirect — página autónoma e indexable
  ✓ Genera TODAS las propiedades del Sheet (incluidas las que faltan)
  ✓ Misma función generarSlug que el index.html
"""

import json
import re
import unicodedata
import urllib.request
import urllib.error
from datetime import datetime
from pathlib import Path

# ──────────────────────────────────────────────
# CONFIGURACIÓN — ajusta solo estas variables
# ──────────────────────────────────────────────
APPS_SCRIPT_URL = (
    "https://script.google.com/macros/s/"
    "AKfycbxki98uXR_fXbFCPynfzvQN5ibiwQY23zKpLkLKTL7A26GlipdC20oQTKOrUwAMeIJ2gw"
    "/exec?action=getData"
)

BASE_URL    = "https://icdeinmobiliaria.com"
PHONE       = "573208762117"
PHONE_DISP  = "320 876 2117"
ADDRESS     = "Calle 32 #6-67, Las Granjas, Neiva, Huila"
LOGO_URL    = "https://i.imgur.com/XgfIulc.png"
FAVICON_URL = "https://i.imgur.com/4TfQXSf.png"
GTM_ID      = "GTM-PH2B85PT"

# Carpeta de salida — donde están los .html de propiedades
OUTPUT_DIR = Path(__file__).parent / "propiedad"

# ──────────────────────────────────────────────
# UTILIDADES
# ──────────────────────────────────────────────

def generar_slug(prop: dict) -> str:
    """Misma lógica que generarSlug() en el index.html"""
    nombre = str(prop.get("Nombre", ""))
    nombre = nombre.lower()
    # Normalizar acentos
    nombre = unicodedata.normalize("NFD", nombre)
    nombre = "".join(c for c in nombre if unicodedata.category(c) != "Mn")
    nombre = re.sub(r"\s+", "-", nombre)
    nombre = re.sub(r"[^a-z0-9-]", "", nombre)
    nombre = re.sub(r"-+", "-", nombre)
    nombre = nombre[:60]

    codigo = str(prop.get("Código", ""))
    codigo = re.sub(r"[^a-z0-9]", "", codigo.lower())

    if nombre:
        return nombre + "-" + codigo
    elif codigo:
        return "propiedad-" + codigo
    return ""


def parsear_imagenes(campo: str) -> list[str]:
    """Convierte el campo Imagenes (separado por |) en lista limpia."""
    if not campo:
        return []
    urls = [u.strip() for u in campo.replace("\r", "").replace("\n", "").split("|")]
    return [u for u in urls if len(u) > 10 and (u.lower().startswith("http://") or u.lower().startswith("https://"))]


def precio_corto(precio_str: str) -> str:
    nums = re.sub(r"[^\d]", "", precio_str)
    if not nums:
        return precio_str
    val = int(nums)
    if val >= 1_000_000_000:
        mil = val // 1_000_000_000
        dec = (val % 1_000_000_000) // 100_000_000
        return f"${mil}.{dec}Mil M"
    if val >= 1_000_000:
        return f"${val // 1_000_000}M"
    return precio_str


def precio_numerico(precio_str: str) -> str:
    return re.sub(r"[^\d]", "", precio_str)


def esc(text: str) -> str:
    """Escapa comillas dobles para usar en atributos HTML."""
    return str(text).replace('"', "&quot;").replace("<", "&lt;").replace(">", "&gt;")


def esc_json(text: str) -> str:
    """Escapa para usar dentro de JSON en script ld+json."""
    return str(text).replace("\\", "\\\\").replace('"', '\\"')


# ──────────────────────────────────────────────
# DESCARGA DE DATOS
# ──────────────────────────────────────────────

def descargar_propiedades() -> list[dict]:
    print("Descargando datos desde Apps Script...")
    try:
        req = urllib.request.Request(
            APPS_SCRIPT_URL,
            headers={"User-Agent": "Mozilla/5.0"}
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        print(f"[OK] {len(data)} propiedades descargadas")

        # Guardar automáticamente en datos_catalogo.json
        json_path = Path(__file__).parent / "datos_catalogo.json"
        with json_path.open("w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        print(f"[OK] Sincronizado {json_path.name}")

        return data
    except urllib.error.URLError as e:
        print(f"[ERROR] Error de conexión: {e}")
        print("   Verifica que tienes internet y que el Apps Script es público.")
        raise
    except json.JSONDecodeError as e:
        print(f"❌ Error al parsear JSON: {e}")
        raise


# ──────────────────────────────────────────────
# GENERADORES SEO
# ──────────────────────────────────────────────

def build_title(p: dict) -> str:
    tipo   = p.get("Tipo de inmueble") or "Propiedad"
    barrio = p.get("Barrio") or p.get("Ciudad") or "Neiva"
    zona   = barrio.split(",")[0].strip()
    precio = precio_corto(p.get("Precio", ""))
    hab    = p.get("Habitaciones", "")
    banos  = p.get("Baños", "")

    detalles = []
    if hab and hab != "0":
        detalles.append(f"{hab}hab")
    if banos and banos != "0":
        detalles.append(f"{banos}baños")
    if precio:
        detalles.append(precio)

    title = f"{tipo} en {zona}"
    if detalles:
        title += " – " + " · ".join(detalles)
    title += " | ICDE Neiva"

    if len(title) > 65:
        title = f"{tipo} en {zona} – {precio} | ICDE Neiva"
    if len(title) > 65:
        title = f"{tipo} en Neiva – {precio} | ICDE"
    return title


def build_meta_desc(p: dict) -> str:
    tipo   = p.get("Tipo de inmueble") or "Propiedad"
    barrio = (p.get("Barrio") or p.get("Ciudad") or "Neiva").split(",")[0].strip()
    precio = p.get("Precio", "")
    hab    = p.get("Habitaciones", "")
    banos  = p.get("Baños", "")
    area   = p.get("Área Construida", "")

    partes = [f"{tipo} en {barrio}, Neiva."]

    ficha = []
    if hab and hab != "0":
        ficha.append(f"{hab} habitaciones")
    if banos and banos != "0":
        ficha.append(f"{banos} baños")
    if area and area != "0":
        ficha.append(f"{area} m²")
    if precio:
        ficha.append(f"{precio} COP")
    if ficha:
        partes.append(", ".join(ficha) + ".")

    contenido = (p.get("Puntos Clave") or p.get("Descripción") or "").strip()
    if contenido:
        primera = contenido.split(".")[0].strip()
        if primera and len(primera) > 15:
            partes.append(primera[:80] + ".")

    partes.append("Contacta ICDE Inmobiliaria.")
    desc = " ".join(partes)
    if len(desc) > 155:
        desc = " ".join(partes[:2]) + " Contacta ICDE Inmobiliaria."
    if len(desc) > 155:
        desc = desc[:152] + "..."
    return desc


def build_h1(p: dict) -> str:
    tipo   = p.get("Tipo de inmueble") or "Propiedad"
    barrio = (p.get("Barrio") or p.get("Ciudad") or "Neiva").split(",")[0].strip()
    if "neiva" in barrio.lower():
        return f"{tipo} en Venta – {barrio}"
    return f"{tipo} en Venta – {barrio}, Neiva"


def build_schema(p: dict, slug: str, imagen: str) -> str:
    url_prop   = f"{BASE_URL}/propiedad/{slug}"
    nombre_esc = esc_json(p.get("Nombre") or p.get("Tipo de inmueble") or "Propiedad")
    desc_raw   = ((p.get("Descripción") or "") + " " + (p.get("Puntos Clave") or "")).strip()
    desc_esc   = esc_json(desc_raw[:500])
    localidad  = (p.get("Barrio") or p.get("Ciudad") or "Neiva").split(",")[0].strip()
    precio_num = precio_numerico(p.get("Precio", ""))

    hab   = p.get("Habitaciones", "")
    banos = p.get("Baños", "")
    area  = p.get("Área Construida", "")

    hab_line   = f'\n  "numberOfRooms": {hab},' if hab and hab != "0" else ""
    banos_line = f'\n  "numberOfBathroomsTotal": {banos},' if banos and banos != "0" else ""
    area_line  = f'\n  "floorSize": {{"@type":"QuantitativeValue","value":{area},"unitCode":"MTK"}},' if area and area != "0" else ""
    price_line = f'\n  "price": "{precio_num}",' if precio_num else ""
    img_line   = f'\n  "image": "{imagen}",' if imagen else ""

    return f'''{{{img_line}{hab_line}{banos_line}{area_line}{price_line}
  "@context": "https://schema.org",
  "@type": "RealEstateListing",
  "name": "{nombre_esc}",
  "description": "{desc_esc}",
  "url": "{url_prop}",
  "address": {{
    "@type": "PostalAddress",
    "streetAddress": "{esc_json(localidad)}",
    "addressLocality": "Neiva",
    "addressRegion": "Huila",
    "addressCountry": "CO"
  }},
  "offeredBy": {{
    "@type": "RealEstateAgent",
    "name": "ICDE Negocios Inmobiliarios",
    "url": "{BASE_URL}",
    "telephone": "+{PHONE}",
    "address": {{
      "@type": "PostalAddress",
      "streetAddress": "{ADDRESS}",
      "addressLocality": "Neiva",
      "addressRegion": "Huila",
      "addressCountry": "CO"
    }}
  }}
}}'''


def build_breadcrumb(p: dict, slug: str) -> str:
    tipo     = p.get("Tipo de inmueble") or "Propiedad"
    nombre_esc = esc_json(p.get("Nombre") or tipo)
    url_prop = f"{BASE_URL}/propiedad/{slug}"

    cat_map = {
        "apartamento": ("/", "Propiedades en Venta"),
        "casa campestre": ("/", "Propiedades en Venta"),
        "casa": ("/", "Propiedades en Venta"),
        "lote": ("/inversion-inmobiliaria-neiva", "Inversión Inmobiliaria"),
        "finca": ("/inversion-inmobiliaria-neiva", "Inversión Inmobiliaria"),
        "local": ("/inversion-inmobiliaria-neiva", "Inmuebles Comerciales"),
        "oficina": ("/inversion-inmobiliaria-neiva", "Inmuebles Comerciales"),
        "bodega": ("/inversion-inmobiliaria-neiva", "Inmuebles Comerciales"),
    }
    tipo_lower = tipo.lower()
    cat_url, cat_nombre = "/", "Propiedades"
    for k, v in cat_map.items():
        if k in tipo_lower:
            cat_url, cat_nombre = v
            break
    cat_url_full = BASE_URL + cat_url

    return f'''{{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    {{"@type":"ListItem","position":1,"name":"ICDE Inmobiliaria","item":"{BASE_URL}"}},
    {{"@type":"ListItem","position":2,"name":"{esc_json(cat_nombre)}","item":"{cat_url_full}"}},
    {{"@type":"ListItem","position":3,"name":"{nombre_esc}","item":"{url_prop}"}}
  ]
}}'''


def internal_link(p: dict) -> tuple:
    tipo = (p.get("Tipo de inmueble") or "").lower()
    if "apartamento" in tipo:
        return "/", "Ver todos los apartamentos"
    if "casa campestre" in tipo:
        return "/", "Ver casas campestres"
    if "casa" in tipo:
        return "/", "Ver todas las casas"
    return "/", "Ver todas las propiedades"


# ──────────────────────────────────────────────
# ICONO SVG helpers
# ──────────────────────────────────────────────

ICONOS = {
    "hab":    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 12V7a1 1 0 011-1h4a1 1 0 011 1v5M3 12h18M3 12v5h18v-5"/><path d="M13 6h4a1 1 0 011 1v5"/></svg>',
    "bano":   '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 12h16v4a4 4 0 01-4 4H8a4 4 0 01-4-4v-4z"/><path d="M6 12V5a2 2 0 012-2h1"/><circle cx="8" cy="3" r="1"/></svg>',
    "garaje": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M2 11h20M16 7l-1-4H9L8 7"/></svg>',
    "pisos":  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 21h18M3 7l9-4 9 4M4 11v10M20 11v10M8 11v10M16 11v10M12 11v10"/></svg>',
    "cocina": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M6 7V5a2 2 0 014 0v2M14 7V5a2 2 0 014 0v2"/><circle cx="8" cy="14" r="2"/><circle cx="16" cy="14" r="2"/></svg>',
    "lote":   '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>',
    "area":   '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 4h4M4 4v4M20 4h-4M20 4v4M4 20h4M4 20v-4M20 20h-4M20 20v-4"/><rect x="8" y="8" width="8" height="8" rx="1"/></svg>',
    "wa":     '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 00-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>',
}


# ──────────────────────────────────────────────
# GENERADOR DE HTML
# ──────────────────────────────────────────────

def build_html(p: dict, slug: str) -> str:
    imagenes  = parsear_imagenes(p.get("Imagenes") or p.get("Google Fotos") or p.get("Image") or "")
    if not imagenes:
        imagenes = ["https://i.imgur.com/Pc9M3I8.png"]
    imagen_og = imagenes[0] if imagenes else ""
    if imagen_og and "lh3.googleusercontent.com" in imagen_og:
        if re.search(r"=[ws]\d+[^/]*$", imagen_og):
            imagen_og = re.sub(r"=[ws]\d+[^/]*$", "=w1200-h630-c", imagen_og)
        else:
            imagen_og = imagen_og + "=w1200-h630-c"

    title      = build_title(p)
    meta_desc  = build_meta_desc(p)
    h1_text    = build_h1(p)
    schema_p   = build_schema(p, slug, imagen_og)
    schema_bc  = build_breadcrumb(p, slug)
    url_prop   = f"{BASE_URL}/propiedad/{slug}"
    int_url, int_text = internal_link(p)

    nombre     = esc(p.get("Nombre") or p.get("Tipo de inmueble") or "Propiedad")
    tipo       = esc(p.get("Tipo de inmueble") or "Propiedad")
    precio_raw = p.get("Precio") or ""
    precio_num_str = re.sub(r"[^\d]", "", precio_raw)
    if precio_num_str:
        precio = "$" + "{:,}".format(int(precio_num_str)).replace(",", ".")
    else:
        precio = esc(precio_raw)
    barrio     = esc(p.get("Barrio") or "")
    zona_corta = (p.get("Barrio") or p.get("Ciudad") or "Neiva").split(",")[0].strip()
    alt_img    = esc(f"{p.get('Tipo de inmueble','Propiedad')} en venta {zona_corta} Neiva – ICDE Inmobiliaria")

    # ── GALERÍA ──
    slides = []
    for i, u in enumerate(imagenes):
        activa = " activa" if i == 0 else ""
        loading = "eager" if i == 0 else "lazy"
        slides.append(f'<div class="carrusel-slide{activa}"><img src="{esc(u)}" alt="{alt_img} foto {i+1}" loading="{loading}" draggable="false" /></div>')
    slides_html = "".join(slides)

    miniaturas_html = ""
    if len(imagenes) > 1:
        miniaturas = "".join(
            f'<img src="{esc(u)}" alt="{alt_img} foto {i+1}" class="miniatura carrusel-min{" activa" if i==0 else ""}" onclick="carruselIr({i})" loading="lazy" draggable="false"/>'
            for i, u in enumerate(imagenes)
        )
        miniaturas_html = f'<div class="miniaturas-wrap carrusel-miniaturas-wrap"><div class="miniaturas carrusel-miniaturas">{miniaturas}</div></div>'

    # ── ETIQUETAS (modal-etiqueta idénticas al index.html) ──
    etiquetas = [
        f'<span class="modal-etiqueta"><img loading="lazy" src="https://i.imgur.com/ykKdGwE.png" alt="Habitaciones" class="icono-etiqueta" /> Habitaciones {esc(str(p.get("Habitaciones") or "-").strip())}</span>',
        f'<span class="modal-etiqueta"><img loading="lazy" src="https://i.imgur.com/h9NqA32.png" alt="Baños" class="icono-etiqueta" /> Baños {esc(str(p.get("Baños") or "-").strip())}</span>',
        f'<span class="modal-etiqueta"><img loading="lazy" src="https://i.imgur.com/4Yixa77.png" alt="Garaje" class="icono-etiqueta" /> Garaje {esc(str(p.get("Garaje") or "-").strip())}</span>',
        f'<span class="modal-etiqueta"><img loading="lazy" src="https://i.imgur.com/rH6cXMa.png" alt="Cocina" class="icono-etiqueta" /> Cocina {esc(str(p.get("Cocina") or "-").strip())}</span>',
        f'<span class="modal-etiqueta">Pisos {esc(str(p.get("Pisos") or "-").strip())}</span>',
        f'<span class="modal-etiqueta"><img loading="lazy" src="https://i.imgur.com/rz72lGC.png" alt="Área lote" class="icono-etiqueta" /> Lote {esc(str(p.get("Área lote") or "-").strip())} m²</span>',
    ]
    rent_val = str(p.get("Rentabilidad") or "").strip()
    if rent_val and rent_val != "-":
        etiquetas.append(f'<span class="modal-etiqueta">{esc(rent_val)}</span>')
    etiquetas_html = f'<div class="modal-etiquetas">{"".join(etiquetas)}</div>'

    # ── TABLA CARACTERÍSTICAS ──
    char_campos = [
        ("Ciudad",                p.get("Ciudad","")),
        ("Zona",                  p.get("Zona","")),
        ("Estrato",               p.get("Estrato","")),
        ("Ubicación",             p.get("Ubicación","")),
        ("Vía",                   p.get("Vía") or p.get("Via","")),
        ("Reja",                  p.get("Reja") or p.get("Reja Antejardín","")),
        ("Área construida",       p.get("Área Construida","")),
        ("Habitación en 1er piso", p.get("Habitacion en 1er piso") or p.get("Habitación en 1er piso","")),
        ("Área lote",             p.get("Área lote","")),
        ("Piscina",               p.get("Piscina","")),
        ("Administración",        p.get("Administración","")),
        ("Retorno de la inversión", p.get("Retorno de la Inversión","")),
        ("Rentabilidad",          p.get("Rentabilidad","")),
        ("Hipoteca",              p.get("Hipoteca","")),
        ("Permuta",               p.get("Permuta","")),
    ]
    filas = ""
    for label, val in char_campos:
        v = str(val).strip()
        if v and v not in ("", "0"):
            filas += f'<tr><td class="char-label">{esc(label)}</td><td class="char-val">{esc(v)}</td></tr>'
    tabla_html = f'<div class="char-section"><h2 class="section-title">CARACTERÍSTICAS</h2><table class="char-table"><tbody>{filas}</tbody></table></div>' if filas else ""

    # ── PUNTOS CLAVE ──
    puntos = str(p.get("Puntos Clave") or "").strip()
    puntos_html = f'<div class="content-section"><h2 class="section-title">PUNTOS CLAVE</h2><p class="content-text">{esc(puntos)}</p></div>' if puntos else ""

    # ── DESCRIPCIÓN ──
    desc = str(p.get("Descripción") or "").strip()
    desc_html = f'<div class="content-section"><h2 class="section-title">DESCRIPCIÓN</h2><p class="content-text">{esc(desc)}</p></div>' if desc else ""

    # ── COMBINADO PUNTOS + DESCRIPCIÓN ──
    desc_puntos_combined = puntos_html + desc_html

    # ── WA TEXT ──
    from urllib.parse import quote as urlquote
    cod_str = str(p.get("Código", "")).strip()
    nombre_str = str(p.get("Nombre", "Inmueble")).strip()
    msg_wa = f"Hola ICDE Inmobiliaria 🏠, quiero agendar una visita para ver el inmueble\n\n{nombre_str} (Cód. {cod_str}) - {precio}\n\n🔗 Mi catálogo personalizado:\nhttps://icdeinmobiliaria.com/?ids={cod_str}\n\n¿Cuándo podríamos coordinar?"
    wa_text = urlquote(msg_wa)

    # ── JS IMÁGENES ──
    imgs_js = json.dumps(imagenes)

    return f"""<!DOCTYPE html>
<html lang="es-CO">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>{esc(title)}</title>
<meta name="description" content="{esc(meta_desc)}"/>
<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large"/>
<link rel="canonical" href="{url_prop}"/>
<link rel="alternate" hreflang="es-CO" href="{url_prop}"/>
<meta property="og:title" content="{esc(title)}"/>
<meta property="og:description" content="{esc(meta_desc)}"/>
<meta property="og:url" content="{url_prop}"/>
<meta property="og:type" content="website"/>
<meta property="og:locale" content="es_CO"/>
<meta property="og:site_name" content="ICDE Negocios Inmobiliarios"/>
{f'<meta property="og:image" content="{esc(imagen_og)}"/><meta property="og:image:width" content="1200"/><meta property="og:image:height" content="630"/>' if imagen_og else ''}
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="{esc(title)}"/>
<meta name="twitter:description" content="{esc(meta_desc)}"/>
{f'<meta name="twitter:image" content="{esc(imagen_og)}"/>' if imagen_og else ''}
<script type="application/ld+json">{schema_p}</script>
<script type="application/ld+json">{schema_bc}</script>
<link rel="icon" type="image/png" href="{FAVICON_URL}"/>
<link rel="apple-touch-icon" href="{FAVICON_URL}"/>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&display=swap" rel="stylesheet" media="print" onload="this.media='all'"/>
<noscript><link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&display=swap" rel="stylesheet"/></noscript>
<script>(function(w,d,s,l,i){{w[l]=w[l]||[];w[l].push({{'gtm.start':new Date().getTime(),event:'gtm.js'}});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);}})(window,document,'script','dataLayer','{GTM_ID}');</script>
<style>
:root{{
  --gold: #d4a84b;
  --gold-hover: #b88d32;
  --gold-dim: rgba(212, 168, 75, 0.12);
  --gold-border: rgba(212, 168, 75, 0.25);
  --bg: #070605;
  --surface: #100f0d;
  --surface2: #161512;
  --text: #f3f1ed;
  --text-muted: #c4beb5;
  --text-faint: #7a7368;
  --border: rgba(212, 168, 75, 0.15);
  --r: 0px;
  --green: #22c55e;
}}

*{{
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}}

body{{
  font-family: 'Outfit', sans-serif;
  background: var(--bg);
  color: var(--text);
  min-height: 100vh;
  line-height: 1.7;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}}

/* ── MODAL LAYOUT (Usado como contenedor principal) ── */
.modal{{
  background: linear-gradient(144deg, rgb(28 22 15 / 97%) 0%, rgb(4 4 4 / 99%) 60%);
  border: 1px solid rgba(212,168,75,0.18);
  box-shadow: 0 0 0 1px rgba(255,255,255,0.04) inset, 0 32px 80px rgba(0,0,0,0.7), 0 0 60px rgba(212,168,75,0.06);
  width: 95vw;
  max-width: 980px;
  position: relative;
  display: flex;
  flex-direction: column;
  border-radius: 0 !important;
  overflow: hidden;
}}

.modal::before {{
  content: '';
  position: absolute;
  top: 0; left: 0; right: 0;
  height: 1px;
  background: rgba(212,168,75,0.7);
  z-index: 2;
  pointer-events: none;
}}

.modal::after {{
  content: '';
  position: absolute;
  top: 0; left: 0;
  width: 60%; height: 40%;
  background: radial-gradient(ellipse at 30% 0%, rgba(212,168,75,0.05) 0%, transparent 70%);
  pointer-events: none;
  z-index: 1;
}}

.modal-close{{
  position: absolute;
  top: 14px;
  right: 14px;
  font-size: 20px;
  cursor: pointer;
  border: 1px solid rgb(255 255 255 / 30%);
  background: rgb(0 0 0 / 50%);
  color: rgb(255 255 255 / 90%);
  border-radius: 50%;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  z-index: 10;
  transition: all 0.3s;
}}

.modal-close:hover{{
  background: var(--gold);
  color: #000;
  border-color: var(--gold);
}}

.modal-contenido{{
  display: flex;
  flex-direction: row;
  position: relative;
  z-index: 2;
}}

.modal-columna-izq{{
  flex: 1 1 420px;
  max-width: 420px;
  display: flex;
  flex-direction: column;
  gap: 0px;
}}

.modal-divisor-v{{
  width: 1px;
  flex-shrink: 0;
  background: rgba(212,168,75,0.2);
}}

.modal-columna-der-nueva{{
  flex: 1;
  padding: 28px 24px 20px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  max-height: 75vh;
  scrollbar-width: thin;
  scrollbar-color: rgba(212,168,75,0.3) transparent;
}}

.modal-columna-der-nueva::-webkit-scrollbar{{ width: 3px; }}
.modal-columna-der-nueva::-webkit-scrollbar-thumb{{ background: rgba(212,168,75,0.3); border-radius: 2px; }}

/* ── GALERÍA ── */
.carrusel-wrapper{{
  position: relative;
  width: 100%;
}}

.carrusel-principal{{
  width: 100%;
  height: 300px;
  position: relative;
  background: #000;
  overflow: hidden;
  user-select: none;
  cursor: grab;
}}

.carrusel-principal img{{
  -webkit-user-drag: none;
  user-drag: none;
  pointer-events: none;
}}

.carrusel-slide{{
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 0.6s ease;
  pointer-events: none;
}}

.carrusel-slide.activa{{
  opacity: 1;
  pointer-events: auto;
}}

.carrusel-slide img{{
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}}

.carrusel-counter{{
  position: absolute;
  top: 12px;
  left: 10px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 11px;
  font-family: 'Outfit', sans-serif;
  padding: 3px 10px;
  border-radius: 20px;
  z-index: 5;
  letter-spacing: 0.5px;
}}

.galeria-nav{{
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  background: rgba(7, 6, 5, 0.7);
  border: 1px solid var(--border);
  color: #fff;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  cursor: pointer;
  font-size: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.3s;
}}

.galeria-nav:hover{{
  background: var(--gold);
  color: #000;
}}

.galeria-nav.prev{{ left: 15px; }}
.galeria-nav.next{{ right: 15px; }}

.carrusel-expand{{
  position: absolute;
  bottom: 15px;
  right: 15px;
  background: rgba(7, 6, 5, 0.7);
  border: 1px solid var(--border);
  color: #fff;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}}

.miniaturas-wrap, .carrusel-miniaturas-wrap{{
  padding: 0px !important;
  margin: 0px !important;
  overflow-x: auto !important;
  overflow-y: hidden !important;
  background: transparent;
  width: 100%;
  scrollbar-width: none;
  -ms-overflow-style: none;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-x;
  cursor: grab;
  user-select: none;
}}
.miniaturas-wrap::-webkit-scrollbar, .carrusel-miniaturas-wrap::-webkit-scrollbar{{
  display: none;
}}
.miniaturas, .carrusel-miniaturas{{
  display: flex !important;
  flex-wrap: nowrap !important;
  gap: 2px !important;
  margin-top: 2px !important;
  padding: 0px !important;
  width: 100% !important;
  background: transparent !important;
}}
.miniatura, .carrusel-min{{
  flex: 0 0 calc((100% - 6px) / 4) !important;
  width: calc((100% - 6px) / 4) !important;
  min-width: calc((100% - 6px) / 4) !important;
  max-width: calc((100% - 6px) / 4) !important;
  height: 62px !important;
  object-fit: cover !important;
  border-radius: 6px !important;
  cursor: pointer;
  opacity: 0.4;
  transition: opacity 0.3s;
  border: none !important;
  box-sizing: border-box !important;
  margin: 0px 0px 0px 0px !important;
  user-select: none;
  -webkit-user-drag: none;
}}
.miniatura.activa, .carrusel-min.activa{{
  opacity: 1 !important;
  border: none !important;
  margin: 0px 0px 0px 0px !important;
}}
.miniatura:hover, .carrusel-min:hover{{
  opacity: 0.75;
}}
@media (max-width: 600px) {{
  .miniatura, .carrusel-min{{
    height: 52px !important;
    flex: 0 0 calc((100% - 6px) / 4) !important;
    width: calc((100% - 6px) / 4) !important;
    min-width: calc((100% - 6px) / 4) !important;
    max-width: calc((100% - 6px) / 4) !important;
    margin: 0px 0px 0px 0px !important;
  }}
}}

/* ── BLOQUE INFO ── */
.modal-bloque-info{{
  padding: 20px;
}}

.modal-bloque-info h1{{
  color: #fff;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.3;
  margin-bottom: 4px;
}}

.modal-bloque-info .tipo{{
  color: var(--gold);
  font-size: 13px;
  font-weight: 500;
  margin-bottom: 4px;
}}

.modal-bloque-info .modalCodigo{{
  color: #c0c0c0;
  font-size: 12px;
}}

.modal-bloque-info .precio{{
  font-size: 20px;
  font-weight: 700;
  color: var(--green);
  margin: 8px 0;
}}

.modal-etiquetas{{
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}}

.modal-etiqueta{{
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: rgb(151 151 151 / 8%);
  border: 1px solid rgb(145 145 145 / 20%);
  color: rgba(255,255,255,0.75);
  font-size: 11px;
  padding: 4px 10px;
  border-radius: 20px;
}}

.modal-etiqueta .icono-etiqueta{{
  width: 12px;
  height: 12px;
  margin: 0;
  border-radius: 0;
  filter: brightness(0) invert(1);
}}

/* ── COLUMNA DERECHA ── */
.modal-subtitulo-nuevo{{
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 2px;
  color: #d4a84b;
  text-transform: uppercase;
  margin-bottom: 14px;
  margin-top: 18px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: "Outfit", sans-serif;
}}
.modal-subtitulo-nuevo::after{{
  content: '';
  flex: 1;
  height: 1px;
  background: rgba(212,168,75,0.2);
}}
.modal-subtitulo-nuevo:first-child{{ margin-top: 0; }}

.modal-tabla-caracteristicas{{
  width: 100%;
  border-collapse: collapse;
  margin-bottom: 8px;
  font-size: 13px;
  border: 1px solid rgba(255, 255, 255, 0.14);
}}

.modal-tabla-caracteristicas tr{{
  border: 1px solid rgba(255, 255, 255, 0.14);
}}

.modal-tabla-caracteristicas td{{
  padding: 7px 10px;
  vertical-align: middle;
  border: 1px solid rgba(255, 255, 255, 0.14);
}}

.modal-tabla-caracteristicas td:first-child, .char-label{{
  color: rgba(192, 192, 192, 0.65);
  width: 45%;
  font-size: 13px;
  text-align: left;
}}

.modal-tabla-caracteristicas td:last-child, .char-val{{
  color: #ffffff;
  font-weight: 700;
  font-size: 13px;
  text-align: left;
}}

.modal-texto{{
  color: #d0d0d0;
  font-size: 13px;
  line-height: 1.6;
}}

/* ── ACCIONES ── */
.modal-acciones{{
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 18px 20px 20px;
  border-top: 1px solid rgba(212,168,75,0.08);
  position: relative;
  z-index: 2;
}}

.modal-btn-whatsapp-nuevo{{
  display: inline-flex;
  align-items: center;
  gap: 9px;
  background-color: #d4a84b;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  padding: 10px 16px;
  border-radius: 4px;
  transition: all 0.3s;
}}

.modal-btn-whatsapp-nuevo:hover{{
  background-color: var(--gold-hover);
}}

.cta-share{{
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 1px solid rgba(212,168,75,0.3);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  padding: 10px 16px;
  border-radius: 4px;
  cursor: pointer;
  background: transparent;
  transition: all 0.3s;
}}

.cta-share:hover{{
  border-color: var(--gold);
  background: var(--gold-dim);
}}

.share-confirm{{
  font-size: 12px;
  color: var(--gold);
  display: none;
}}

/* ── LIGHTBOX ── */
.lightbox{{
  display: none;
  position: fixed;
  inset: 0;
  background: rgba(7, 6, 5, 0.96);
  z-index: 1000;
  align-items: center;
  justify-content: center;
}}

.lightbox.open{{
  display: flex;
}}

.lightbox img{{
  max-width: 100vw;
  max-height: 85vh;
  object-fit: contain;
  border-radius: 0;
}}

.lightbox-close{{
  position: absolute;
  top: 20px;
  right: 24px;
  background: rgba(255,255,255,0.1);
  color: #fff;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  font-size: 20px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  z-index: 11;
}}

.lightbox-counter{{
  position: absolute;
  top: 20px;
  left: 20px;
  color: #fff;
  font-size: 14px;
  background: rgba(0,0,0,0.5);
  padding: 4px 10px;
  border-radius: 4px;
  z-index: 11;
}}

.lightbox-nav{{
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  background: rgba(255,255,255,0.1);
  border: none;
  color: #fff;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  cursor: pointer;
  font-size: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.2s;
  z-index: 11;
}}

.lightbox-nav:hover{{ background: rgba(212,168,75,0.5); }}
.lightbox-nav.prev{{ left: 20px; }}
.lightbox-nav.next{{ right: 20px; }}

.lightbox-miniaturas-wrap{{
  position: absolute;
  bottom: 20px;
  left: 0; right: 0;
  display: flex;
  justify-content: center;
  padding: 10px;
  z-index: 11;
}}

.lightbox-miniaturas{{
  display: flex;
  gap: 8px;
  overflow-x: auto;
  max-width: 90vw;
  scrollbar-width: none;
}}

.lightbox-miniaturas::-webkit-scrollbar {{
  display: none;
}}

.lightbox-miniatura{{
  width: 60px;
  height: 45px;
  object-fit: cover;
  border-radius: 4px;
  cursor: pointer;
  opacity: 0.5;
  transition: all 0.3s;
  border: 2px solid transparent;
}}

.lightbox-miniatura.activa, .lightbox-miniatura:hover{{
  opacity: 1;
  border-color: var(--gold);
}}

/* ── MÓVIL ── */
@media(max-width: 768px){{
  body{{
    padding: 0;
  }}
  .modal{{
    width: 100vw;
    max-width: 100%;
    border: none;
    box-shadow: none;
  }}
  .modal-contenido{{
    flex-direction: column;
  }}
  .modal-columna-izq{{
    max-width: 100%;
    flex: none;
  }}
  .modal-divisor-v{{
    display: none;
  }}
  .modal-columna-der-nueva{{
    max-height: none;
    padding: 16px;
  }}
  .modal-acciones{{
    padding: 16px;
  }}
}}
</style>
</head>
<body>
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id={GTM_ID}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>

<div class="modal">
  <!-- Botón cerrar actúa como volver al catálogo -->
  <a class="modal-close" href="{BASE_URL}" aria-label="Volver al catálogo">&#215;</a>

  <div class="modal-contenido">
    <!-- COLUMNA IZQUIERDA -->
    <div class="modal-columna-izq">
      <div class="carrusel-wrapper">
        <div class="carrusel-principal" id="carruselPrincipal">
          {slides_html}
          {f'<div class="carrusel-counter" id="carruselCounter">1 / {len(imagenes)}</div>' if len(imagenes) > 1 else ''}
          {f'<button class="galeria-nav prev" onclick="carruselIr(imgIndex-1)">&#8249;</button><button class="galeria-nav next" onclick="carruselIr(imgIndex+1)">&#8250;</button>' if len(imagenes) > 1 else ''}
          <button class="carrusel-expand" onclick="abrirLightbox(imgIndex)" aria-label="Ver galería">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="14" height="14">
              <polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/>
              <line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>
            </svg>
          </button>
        </div>
        {miniaturas_html}
      </div>
      
      <div class="modal-bloque-info">
        <h1>{nombre}</h1>
        <p class="tipo">{tipo}</p>
        <p class="modalCodigo"><strong>Código:</strong> {esc(str(p.get("Código","")))}</p>
        <p class="precio">{precio}</p>
        {etiquetas_html}
      </div>
    </div>

    <!-- DIVISOR VERTICAL -->
    <div class="modal-divisor-v"></div>

    <!-- COLUMNA DERECHA -->
    <div class="modal-columna-der-nueva">
      <div class="modal-subtitulo-nuevo">Características</div>
      <table class="modal-tabla-caracteristicas">
        <tbody>
          {filas}
        </tbody>
      </table>
      
      {f'<div class="modal-subtitulo-nuevo">Puntos clave</div><p class="modal-texto">{esc(puntos)}</p>' if puntos else ''}
      
      {f'<div class="modal-subtitulo-nuevo">Descripción</div><p class="modal-texto">{esc(desc)}</p>' if desc else ''}
    </div>
  </div>

  <!-- ACCIONES -->
  <div class="modal-acciones">
    <a href="https://api.whatsapp.com/send?phone={PHONE}&text={wa_text}"
       class="modal-btn-whatsapp-nuevo"
       target="_blank"
       rel="noopener noreferrer"
       aria-label="Agendar visita">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M11.999 2C6.477 2 2 6.477 2 12c0 1.846.497 3.576 1.362 5.065L2 22l5.07-1.33A9.953 9.953 0 0012 22c5.522 0 10-4.477 10-10S17.521 2 11.999 2zm.001 18a7.963 7.963 0 01-4.184-1.188l-.3-.178-3.012.79.803-2.93-.196-.31A7.944 7.944 0 014 12c0-4.411 3.589-8 8-8s8 3.589 8 8-3.589 8-8 8z"/></svg>
      Agendar visita
    </a>
    <button class="cta-share" onclick="compartir()">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
      Compartir
    </button>
    <p class="share-confirm" id="shareConfirm">¡Enlace copiado!</p>
  </div>
</div>

<div class="lightbox" id="lightbox" onclick="cerrarLightbox(event)">
  <div class="lightbox-counter" id="lightboxCounter"></div>
  <button class="lightbox-close" onclick="cerrarLightbox()">&#x2715;</button>
  <button class="lightbox-nav prev" onclick="lightboxNav(-1);event.stopPropagation()">&#8249;</button>
  <img id="lightboxImg" src="" alt="{alt_img}"/>
  <button class="lightbox-nav next" onclick="lightboxNav(1);event.stopPropagation()">&#8250;</button>
  <div class="lightbox-miniaturas-wrap">
    <div class="lightbox-miniaturas" id="lightboxMiniaturas"></div>
  </div>
</div>

<script>
var IMGS = {imgs_js};
var imgIndex = 0;
var carruselTimer = null;
var CARRUSEL_DELAY = 5000;

function carruselIr(idx, reiniciarTimer) {{
  if (reiniciarTimer === undefined) reiniciarTimer = true;
  if (!IMGS.length) return;
  imgIndex = ((idx % IMGS.length) + IMGS.length) % IMGS.length;
  
  var principal = document.getElementById('carruselPrincipal');
  if (principal) {{
    var slides = principal.querySelectorAll('.carrusel-slide');
    slides.forEach(function(s, i) {{
      s.classList.toggle('activa', i === imgIndex);
    }});
  }}
  
  var counter = document.getElementById('carruselCounter');
  if (counter) counter.textContent = (imgIndex + 1) + ' / ' + IMGS.length;
  
  var minis = document.querySelectorAll('.carrusel-min');
  minis.forEach(function(m, i) {{
    m.classList.toggle('activa', i === imgIndex);
  }});
  
  if (reiniciarTimer) carruselReiniciarProgreso();
}}

function carruselReiniciarProgreso() {{
  if (IMGS.length <= 1) return;
  clearTimeout(carruselTimer);
  carruselTimer = setTimeout(function() {{
    carruselIr(imgIndex + 1);
  }}, CARRUSEL_DELAY);
}}

function carruselDetener() {{
  clearTimeout(carruselTimer);
}}

function irImg(i) {{ carruselIr(i); }}
function cambiarImg(dir) {{ carruselIr(imgIndex + dir); }}

var _dragSx = 0, _dragPid = null, _dragMoved = false;
function initCarruselDrag() {{
  var el = document.getElementById('carruselPrincipal');
  if (!el) return;
  
  el.addEventListener('dragstart', function(e) {{ e.preventDefault(); }});
  
  el.addEventListener('pointerdown', function(e) {{
    if (e.target.closest('button')) return;
    _dragSx = e.clientX;
    _dragPid = e.pointerId;
    _dragMoved = false;
    try {{ el.setPointerCapture(e.pointerId); }} catch(err) {{}}
  }});
  
  el.addEventListener('pointermove', function(e) {{
    if (e.pointerId !== _dragPid) return;
    if (Math.abs(e.clientX - _dragSx) > 8) _dragMoved = true;
  }});
  
  el.addEventListener('pointerup', function(e) {{
    if (e.pointerId !== _dragPid) return;
    var d = _dragSx - e.clientX;
    _dragPid = null;
    if (Math.abs(d) >= 30) {{
      if (d > 0) carruselIr(imgIndex + 1);
      else carruselIr(imgIndex - 1);
    }}
  }});
  
  el.addEventListener('pointercancel', function() {{ _dragPid = null; }});
  
  el.addEventListener('click', function(e) {{
    if (_dragMoved && !e.target.closest('button')) {{
      e.stopPropagation();
      e.preventDefault();
      _dragMoved = false;
    }}
  }}, true);
  
  var _tSx = 0, _tSy = 0, _tMoved = false;
  el.addEventListener('touchstart', function(e) {{
    if (e.touches.length !== 1) return;
    _tSx = e.touches[0].clientX;
    _tSy = e.touches[0].clientY;
    _tMoved = false;
  }}, {{passive: true}});
  
  el.addEventListener('touchmove', function(e) {{
    if (Math.abs(e.touches[0].clientX - _tSx) > 10) _tMoved = true;
  }}, {{passive: true}});
  
  el.addEventListener('touchend', function(e) {{
    if (!_tMoved) return;
    var dx = e.changedTouches[0].clientX - _tSx;
    var dy = e.changedTouches[0].clientY - _tSy;
    _tMoved = false;
    if (Math.abs(dx) < 35 || Math.abs(dy) > Math.abs(dx)) return;
    if (dx < 0) carruselIr(imgIndex + 1);
    else carruselIr(imgIndex - 1);
  }}, {{passive: true}});
}}

document.addEventListener('DOMContentLoaded', function() {{
  initCarruselDrag();
  if (IMGS.length > 1) carruselReiniciarProgreso();
  
  // Swipe en lightbox (pantalla completa)
  var lightbox = document.getElementById('lightbox');
  if (lightbox) {{
    var lSx = 0, lEndX = 0;
    lightbox.addEventListener('touchstart', function(e) {{
      lSx = e.touches[0].clientX;
    }}, {{passive: true}});
    lightbox.addEventListener('touchend', function(e) {{
      lEndX = e.changedTouches[0].clientX;
      if (lSx - lEndX > 50) {{
        lightboxNav(1);
      }} else if (lEndX - lSx > 50) {{
        lightboxNav(-1);
      }}
    }}, {{passive: true}});
    
    var wrapMinis = lightbox.querySelector('.lightbox-miniaturas-wrap');
    if (wrapMinis) {{
      wrapMinis.addEventListener('touchstart', function(e) {{ e.stopPropagation(); }}, {{passive: true}});
      wrapMinis.addEventListener('touchend', function(e) {{ e.stopPropagation(); }}, {{passive: true}});
    }}
  }}
}});

function abrirLightbox(i) {{
  carruselDetener();
  carruselIr(i, false);
  var lb = document.getElementById('lightbox');
  document.getElementById('lightboxImg').src = IMGS[imgIndex];
  document.getElementById('lightboxCounter').textContent = (imgIndex+1) + ' / ' + IMGS.length;
  
  var minisDiv = document.getElementById('lightboxMiniaturas');
  if (minisDiv && !minisDiv.innerHTML) {{
    minisDiv.innerHTML = IMGS.map(function(url, index) {{
      return '<img src="'+url+'" class="lightbox-miniatura'+(index===imgIndex?' activa':'')+'" onclick="lightboxNav('+(index-imgIndex)+');event.stopPropagation()"/>';
    }}).join('');
  }}
  
  lb.classList.add('open');
  document.body.style.overflow = 'hidden';
  updateLightboxMiniaturas();
}}

function cerrarLightbox(e) {{
  if (e && e.target !== document.getElementById('lightbox') && e.type !== 'click') return;
  document.getElementById('lightbox').classList.remove('open');
  document.body.style.overflow = '';
  carruselReiniciarProgreso();
}}

function lightboxNav(dir) {{
  carruselIr(imgIndex + dir, false);
  document.getElementById('lightboxImg').src = IMGS[imgIndex];
  document.getElementById('lightboxCounter').textContent = (imgIndex+1) + ' / ' + IMGS.length;
  updateLightboxMiniaturas();
}}

function updateLightboxMiniaturas() {{
  var minis = document.querySelectorAll('.lightbox-miniatura');
  minis.forEach(function(m, j) {{
    m.classList.toggle('activa', j === imgIndex);
  }});
  var activa = minis[imgIndex];
  if (activa) {{
    var wrap = activa.closest('.lightbox-miniaturas');
    if (wrap) {{
      wrap.scrollTo({{ left: activa.offsetLeft - (wrap.offsetWidth/2) + (activa.offsetWidth/2), behavior:'smooth' }});
    }}
  }}
}}

function compartir() {{
  var url = window.location.href;
  if (navigator.clipboard) {{
    navigator.clipboard.writeText(url).then(function() {{
      var c = document.getElementById('shareConfirm');
      c.style.display = 'block';
      setTimeout(function(){{ c.style.display = 'none'; }}, 2000);
    }});
  }}
}}
</script>
</body>
</html>"""


# ──────────────────────────────────────────────
# MAIN
# ──────────────────────────────────────────────

def actualizar_sitemap(slugs_validos: list[str]):
    sitemap_path = Path(__file__).parent / "sitemap.xml"
    if not sitemap_path.exists():
        return

    content = sitemap_path.read_text(encoding="utf-8")
    non_prop_blocks = []
    for m in re.finditer(r'<url>(.*?)</url>', content, flags=re.DOTALL):
        block = m.group(0)
        loc_match = re.search(r'<loc>(.*?)</loc>', block)
        if loc_match and "/propiedad/" not in loc_match.group(1):
            non_prop_blocks.append(block.strip())

    today = datetime.now().strftime("%Y-%m-%d")
    prop_blocks = []
    for slug in sorted(slugs_validos):
        url = f"{BASE_URL}/propiedad/{slug}"
        block = f"<url>\n<loc>{url}</loc>\n<lastmod>{today}</lastmod>\n<changefreq>weekly</changefreq>\n<priority>0.9</priority>\n</url>"
        prop_blocks.append(block)

    xml = '<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="https://www.sitemaps.org/schemas/sitemap/0.9">\n'
    xml += "\n".join(non_prop_blocks) + "\n"
    xml += "\n".join(prop_blocks) + "\n</urlset>\n"

    sitemap_path.write_text(xml, encoding="utf-8")
    print(f"[OK] Sincronizado sitemap.xml ({len(non_prop_blocks)} estáticas + {len(prop_blocks)} propiedades)")


def main():
    OUTPUT_DIR.mkdir(exist_ok=True)

    # Descargar datos
    propiedades = descargar_propiedades()

    total = len(propiedades)
    ok = 0
    errores = []
    archivos_validos = set()
    slugs_validos = []

    print(f"Generando {total} archivos HTML en: {OUTPUT_DIR}")
    print("-" * 60)

    for i, p in enumerate(propiedades, 1):
        try:
            slug = generar_slug(p)
            if not slug:
                print(f"  [WARNING] Sin slug — Codigo: {p.get('Código','?')} | Nombre: {p.get('Nombre','?')}")
                continue

            slugs_validos.append(slug)
            html     = build_html(p, slug)
            filename = slug + ".html"
            archivos_validos.add(filename)
            out_path = OUTPUT_DIR / filename
            out_path.write_text(html, encoding="utf-8")
            ok += 1

            if i % 50 == 0 or i == total:
                print(f"  [OK] {i}/{total} — {filename}")

        except Exception as e:
            errores.append((p.get("Código","?"), p.get("Nombre","?"), str(e)))
            print(f"  [ERROR] [{p.get('Código','?')}] {p.get('Nombre','?')}: {e}")

    # Limpieza de archivos obsoletos en propiedad/
    archivos_existentes = list(OUTPUT_DIR.glob("*.html"))
    eliminados = 0
    for file_path in archivos_existentes:
        if file_path.name not in archivos_validos:
            try:
                file_path.unlink()
                eliminados += 1
            except Exception as e:
                print(f"  [ERROR] No se pudo eliminar {file_path.name}: {e}")

    if eliminados > 0:
        print(f"[OK] Eliminados {eliminados} archivos obsoletos en {OUTPUT_DIR.name}")

    actualizar_sitemap(slugs_validos)

    print("-" * 60)
    print(f"[OK] Completados: {ok}/{total}")
    if errores:
        print(f"[ERROR] Errores ({len(errores)}):")
        for cod, nom, err in errores:
            print(f"   [{cod}] {nom}: {err}")
    else:
        print("[SUCCESS] Todas las propiedades generadas con SEO al 100% y diseno del modal.")


if __name__ == "__main__":
    main()
