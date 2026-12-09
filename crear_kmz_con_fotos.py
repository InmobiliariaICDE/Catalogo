import base64
import json
import os
import re
import sys
import zipfile
from pathlib import Path

SRC_KMZ = Path("Mapa Interactivo ICDE 🌎🔍.kmz")
OUT_KMZ = Path("Mapa_ICDE_con_fotos.kmz")


def find_fotos_json() -> Path:
    if len(sys.argv) > 1:
        p = Path(sys.argv[1])
        if p.exists():
            return p
    local = Path("fotos_kmz.json")
    if local.exists():
        return local
    downloads = Path.home() / "Downloads" / "fotos_kmz.json"
    if downloads.exists():
        return downloads
    raise FileNotFoundError(
        "No se encontró fotos_kmz.json ni en la carpeta actual ni en Descargas. "
        "Pásalo como argumento: python crear_kmz_con_fotos.py ruta/a/fotos_kmz.json"
    )


def main():
    if not SRC_KMZ.exists():
        raise FileNotFoundError(f"No se encontró el KMZ original: {SRC_KMZ}")

    fotos_path = find_fotos_json()
    print(f"Leyendo fotos de: {fotos_path}")
    with open(fotos_path, "r", encoding="utf-8") as f:
        fotos = json.load(f)

    with zipfile.ZipFile(SRC_KMZ, "r") as zin:
        kml = zin.read("doc.kml").decode("utf-8", errors="replace")
        other_files = {
            name: zin.read(name)
            for name in zin.namelist()
            if name != "doc.kml" and not name.endswith("/")
        }

    url_to_path = {}
    image_files = {}
    counter = 0

    def replace_img(match):
        nonlocal counter
        prefix, url, suffix = match.group(1), match.group(2), match.group(3)
        clean_url = url.replace("&amp;", "&")
        data_url = fotos.get(clean_url) or fotos.get(url)
        if not data_url:
            return match.group(0)

        if clean_url not in url_to_path:
            counter += 1
            header, b64 = data_url.split(",", 1)
            ext = "png" if "image/png" in header else "jpg"
            rel_path = f"images/foto-{counter:04d}.{ext}"
            url_to_path[clean_url] = rel_path
            image_files[rel_path] = base64.b64decode(b64)

        return f"{prefix}{url_to_path[clean_url]}{suffix}"

    new_kml = re.sub(
        r'(<img[^>]+src=["\'])([^"\']+)(["\'])',
        replace_img,
        kml,
        flags=re.IGNORECASE,
    )

    with zipfile.ZipFile(OUT_KMZ, "w", compression=zipfile.ZIP_DEFLATED) as zout:
        zout.writestr("doc.kml", new_kml.encode("utf-8"))
        for name, content in other_files.items():
            zout.writestr(name, content)
        for rel_path, img_bytes in image_files.items():
            zout.writestr(rel_path, img_bytes)

    print(f"¡Listo! Se creó {OUT_KMZ} con {len(image_files)} fotos incrustadas.")
    print(f"El archivo original {SRC_KMZ} NO fue modificado.")


if __name__ == "__main__":
    main()
