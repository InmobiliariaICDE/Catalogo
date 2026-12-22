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

var BARRIDOS_SYNC_SHEET = 'Barridos_Sync';

function getBarridosSyncSheet_() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(BARRIDOS_SYNC_SHEET);
  if (!sh) {
    sh = ss.insertSheet(BARRIDOS_SYNC_SHEET);
    sh.getRange(1, 1, 1, 5).setValues([['id', 'ok', 'updated', 'deleted', 'item_json']]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function leerBarridosItems() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(BARRIDOS_SYNC_SHEET);
  if (!sh || sh.getLastRow() < 2) return { ok: true, items: [] };
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues();
  var items = [];
  for (var i = 0; i < vals.length; i++) {
    var raw = vals[i][4];
    if (!raw) continue;
    try {
      var obj = JSON.parse(String(raw));
      if (obj && obj.id) items.push(obj);
    } catch (_) {}
  }
  return { ok: true, items: items };
}

function trimItemForSheet_(it) {
  var json = JSON.stringify(it);
  if (json.length <= 45000) return json;
  var clone = JSON.parse(json);
  if (Array.isArray(clone.photos)) {
    clone.photos = clone.photos.map(function (p) {
      if (!p) return p;
      var c = {};
      for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k) && k !== 'data') c[k] = p[k];
      return c;
    });
    clone._phTrimmed = 1;
  }
  json = JSON.stringify(clone);
  if (json.length > 48000) {
    clone.photos = [];
    clone._phTrimmed = 1;
    json = JSON.stringify(clone);
  }
  return json;
}

function guardarBarridosItems(itemsList) {
  if (!Array.isArray(itemsList)) return { ok: false, error: 'items requerido' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = getBarridosSyncSheet_();
    var lastRow = sh.getLastRow();
    var vals = lastRow >= 2 ? sh.getRange(2, 1, lastRow - 1, 5).getValues() : [];
    var byId = {};
    var byOk = {};
    for (var r = 0; r < vals.length; r++) {
      var rowId = String(vals[r][0] || '').trim();
      var rowOk = String(vals[r][1] || '').trim();
      if (rowId) byId[rowId] = r;
      if (rowOk) byOk[rowOk] = r;
    }

    var saved = 0;
    for (var i = 0; i < itemsList.length; i++) {
      var it = itemsList[i];
      if (!it || !it.id) continue;
      var idStr = String(it.id).trim();
      var okStr = it.ok ? String(it.ok).trim() : '';
      var upd = Number(it.updated) || Date.now();
      var del = it.deleted ? Number(it.deleted) : (it._perm ? upd : 0);
      it.updated = upd;
      if (it._perm && !it.deleted) it.deleted = upd;

      var idx = Object.prototype.hasOwnProperty.call(byId, idStr) ? byId[idStr] : (okStr && Object.prototype.hasOwnProperty.call(byOk, okStr) ? byOk[okStr] : -1);
      if (idx >= 0) {
        var curUpd = Number(vals[idx][2]) || 0;
        if (upd < curUpd) continue;
        // Conservar el id original de la nube si coincidió por ok para evitar duplicados
        var existingId = String(vals[idx][0] || '').trim();
        if (existingId && existingId !== idStr) it.id = existingId;
        var rowArr = [it.id, okStr, upd, del, trimItemForSheet_(it)];
        sh.getRange(idx + 2, 1, 1, 5).setValues([rowArr]);
        vals[idx] = rowArr;
        byId[String(it.id).trim()] = idx;
      } else {
        var newRow = [idStr, okStr, upd, del, trimItemForSheet_(it)];
        sh.appendRow(newRow);
        var newIdx = vals.length;
        vals.push(newRow);
        byId[idStr] = newIdx;
        if (okStr) byOk[okStr] = newIdx;
      }
      saved++;
    }
    return { ok: true, saved: saved };
  } finally {
    lock.releaseLock();
  }
}

/*  doGet y doPost en ExtractorFotos.gs ya incluyen:
    - action=getMapPoints / getBarridosItems
    - action=saveBarridosItems
    Al actualizar código en Apps Script: Implementar > Administrar implementaciones > Editar > Nueva versión > Implementar
    (la URL /exec no cambia).
*/
