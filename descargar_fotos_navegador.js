// Ejecuta este script en la consola del navegador (F12 -> Console)
// estando en una pestaña de https://mymaps.usercontent.google.com/... con tu sesión iniciada.
(function () {
  const old = document.getElementById('__kmz_dl_box');
  if (old) old.remove();

  const box = document.createElement('div');
  box.id = '__kmz_dl_box';
  box.style.cssText = 'position:fixed;top:16px;left:16px;z-index:999999;background:#111827;color:#fff;padding:14px 16px;border-radius:12px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.4);max-width:360px';
  box.innerHTML = `
    <div style="font-weight:700;margin-bottom:8px">Exportar fotos del KMZ</div>
    <div id="__kmz_st" style="color:#d1d5db;margin-bottom:10px">Selecciona el archivo <b>urls_kmz.json</b></div>
    <input id="__kmz_in" type="file" accept=".json" style="display:none">
    <button id="__kmz_btn" style="background:#2563eb;color:#fff;border:0;padding:8px 12px;border-radius:8px;cursor:pointer;font-weight:600">📂 Seleccionar urls_kmz.json</button>
  `;
  document.body.appendChild(box);

  const st = document.getElementById('__kmz_st');
  const inp = document.getElementById('__kmz_in');
  const btn = document.getElementById('__kmz_btn');

  btn.onclick = () => inp.click();

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  async function shrinkBlob(blob) {
    try {
      const bmp = await createImageBitmap(blob);
      const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close();
      return c.toDataURL('image/jpeg', 0.8);
    } catch (_) {
      return blobToDataUrl(blob);
    }
  }

  inp.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    btn.disabled = true;
    btn.style.opacity = '0.6';

    const parsed = JSON.parse(await file.text());
    const items = Array.isArray(parsed) ? [] : (parsed.items || []);
    const allUrls = Array.isArray(parsed)
      ? parsed
      : [...new Set(items.flatMap(it => it.urls || []))];

    const byUrl = {};
    let ok = 0, err = 0;
    const BATCH = 5;

    for (let i = 0; i < allUrls.length; i += BATCH) {
      const slice = allUrls.slice(i, i + BATCH);
      await Promise.all(slice.map(async (u) => {
        try {
          const res = await fetch(u, { credentials: 'include' });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const blob = await res.blob();
          byUrl[u] = await shrinkBlob(blob);
          ok++;
        } catch (ex) {
          err++;
          console.warn('Error en:', u, ex);
        }
      }));
      st.textContent = `Descargando: ${Math.min(i + BATCH, allUrls.length)} / ${allUrls.length} (OK: ${ok}, errores: ${err})`;
    }

    const byKey = {};
    for (const it of items) {
      const arr = (it.urls || []).map(u => byUrl[u]).filter(Boolean);
      if (arr.length) byKey[it.key] = arr;
    }

    st.textContent = `¡Listo! ${Object.keys(byKey).length} casas, ${ok} fotos (errores: ${err}). Descargando fotos_kmz.json…`;
    const jsonBlob = new Blob([JSON.stringify({ byKey, byUrl })], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(jsonBlob);
    a.download = 'fotos_kmz.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
    btn.disabled = false;
    btn.style.opacity = '1';
  };
})();
