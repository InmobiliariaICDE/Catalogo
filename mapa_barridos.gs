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

function saveCoords(codigoOrParams, lat, lng) {
  var codigo = codigoOrParams;
  if (codigoOrParams && typeof codigoOrParams === 'object') {
    codigo = codigoOrParams.codigo;
    lat = codigoOrParams.lat;
    lng = codigoOrParams.lng;
  }
  var ss = (typeof SHEET_ID !== 'undefined' && SHEET_ID)
    ? SpreadsheetApp.openById(SHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  var sheet = (typeof HOJA_NOMBRE !== 'undefined' && HOJA_NOMBRE)
    ? ss.getSheetByName(HOJA_NOMBRE)
    : (ss.getSheetByName('Base de Datos') || ss.getSheetByName('Hoja1') || ss.getSheetByName('Propiedades') || ss.getSheets()[0]);
  if (!sheet) return { ok: false, success: false, error: 'No se encontró la hoja' };

  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var norm = function(h) {
    return String(h || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  };

  var codIdx = -1, latIdx = -1, lngIdx = -1;
  for (var i = 0; i < headers.length; i++) {
    var nk = norm(headers[i]);
    if (nk === 'codigo' || nk === 'cdigo' || nk === 'cod' || nk === 'id') codIdx = i;
    if (nk === 'latitud' || nk === 'lat') latIdx = i;
    if (nk === 'longitud' || nk === 'lng' || nk === 'lon') lngIdx = i;
  }
  if (codIdx === -1) return { ok: false, success: false, error: 'No se encontró columna Código' };

  if (latIdx === -1) {
    latIdx = sheet.getLastColumn();
    sheet.getRange(1, latIdx + 1).setValue('Latitud');
  }
  if (lngIdx === -1) {
    lngIdx = sheet.getLastColumn();
    sheet.getRange(1, lngIdx + 1).setValue('Longitud');
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return { ok: false, success: false, error: 'Hoja vacía' };
  var codValues = sheet.getRange(2, codIdx + 1, lastRow - 1, 1).getValues();
  var target = String(codigo || '').trim();
  var rowIndex = -1;
  for (var r = 0; r < codValues.length; r++) {
    if (String(codValues[r][0]).trim() === target) {
      rowIndex = r + 2;
      break;
    }
  }
  if (rowIndex === -1) return { ok: false, success: false, error: 'Código no encontrado: ' + target };

  sheet.getRange(rowIndex, latIdx + 1).setValue(String(lat));
  sheet.getRange(rowIndex, lngIdx + 1).setValue(String(lng));
  return { ok: true, success: true, row: rowIndex, codigo: target, lat: String(lat), lng: String(lng) };
}

/*  AGREGAR UNA SOLA LÍNEA al inicio de tu doGet existente:

    if (e && e.parameter && e.parameter.action === 'getMapPoints') return ContentService.createTextOutput(JSON.stringify(leerPuntosBarridos())).setMimeType(ContentService.MimeType.JSON);

    Luego: Implementar > Administrar implementaciones > Editar > Nueva versión > Implementar
    (la URL /exec no cambia).
*/
