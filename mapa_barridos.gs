// ============================================================
//  MAPA DE BARRIDOS – casas por barrio (sin importar "Publicar")
//  Archivo NUEVO: pégalo como un archivo más en tu Apps Script.
//  Usa buildHeaderIndex, mapRowToObj, SHEET_ID y HOJA_NOMBRE ya existentes.
// ============================================================

// Barrios que deben aparecer en el mapa de barridos (agrega más si quieres)
var BARRIOS_BARRIDOS = ['las granjas'];

function _normBarrio(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
}

function leerPuntosBarridos() {
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(HOJA_NOMBRE);
  var data  = sheet.getDataRange().getValues();
  var idx   = buildHeaderIndex(data[0]);
  var out   = [];
  if (idx['Barrio'] === undefined) return out;
  for (var r = 1; r < data.length; r++) {
    var row = data[r];
    var b = _normBarrio(row[idx['Barrio']]);
    if (!b || BARRIOS_BARRIDOS.indexOf(b) === -1) continue;
    var obj = mapRowToObj(row, idx);
    delete obj['Dimensiones_Debug'];
    obj['_fila'] = String(r + 1);
    out.push(obj);
  }
  return out;
}

/*  AGREGAR UNA SOLA LÍNEA al inicio de tu doGet existente:

    if (e && e.parameter && e.parameter.action === 'getMapPoints') return ContentService.createTextOutput(JSON.stringify(leerPuntosBarridos())).setMimeType(ContentService.MimeType.JSON);

    Luego: Implementar > Administrar implementaciones > Editar > Nueva versión > Implementar
    (la URL /exec no cambia).
*/
