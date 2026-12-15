/**
 * Google Apps Script para sincronización del CRM ICDE
 *
 * Versión 3.0 - Tiempo real, multi-computador, funciones completas
 *
 * ⚠️ IMPORTANTE: Reemplaza el ID de abajo con el ID de tu Google Sheet
 *    (lo encuentras en la URL del Sheet: docs.google.com/spreadsheets/d/[ID_AQUI]/edit)
 */

const SPREADSHEET_ID = '1TwqwHBo0yvkKwu9ZK1xm7fyRFEdaxSfDuNoeHA3KV-c';

/**
 * CRÍTICO: Siempre abrir por ID en Web Apps desplegados.
 * getActiveSpreadsheet() devuelve null fuera del editor.
 */
function getSpreadsheet() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

// ─────────────────────────────────────────────────────────────
// CONFIGURACIÓN DE NOTIFICACIONES PUSH EN SEGUNDO PLANO (ONESIGNAL)
// ─────────────────────────────────────────────────────────────
const ONE_SIGNAL_APP_ID = 'ebb863b8-75a9-4f85-931d-c98e7c9a00ee';
const ONE_SIGNAL_REST_API_KEY = 'os_v2_app_5o4ghodvvfhyley5zghhzgqa52mwfpkq7rxueh5suhkeoz3g5wdfgukv6arrfqevhth7fmqhxqcskbxc3rbw3sfl4pkctd72hqbbpmq';

function enviarWebPushNotificacion(titulo, mensaje, targetUrl) {
  if (!ONE_SIGNAL_APP_ID || !ONE_SIGNAL_REST_API_KEY || ONE_SIGNAL_REST_API_KEY.includes('REEMPLAZAR')) {
    Logger.log('OneSignal Web Push omitido: REST API Key no configurada.');
    return;
  }
  try {
    const payload = {
      app_id: ONE_SIGNAL_APP_ID,
      included_segments: ['All'],
      headings: { 'es': titulo, 'en': titulo },
      contents: { 'es': mensaje, 'en': mensaje },
      url: targetUrl || 'https://inmobiliariaicde.web.app/admin.html'
    };

    const options = {
      method: 'post',
      contentType: 'application/json; charset=utf-8',
      headers: {
        'Authorization': 'Key ' + ONE_SIGNAL_REST_API_KEY
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    };

    const res = UrlFetchApp.fetch('https://onesignal.com/api/v1/notifications', options);
    Logger.log('Respuesta de OneSignal: ' + res.getContentText());
  } catch (e) {
    Logger.log('Error enviando OneSignal Push: ' + e);
  }
}

// ─────────────────────────────────────────────────────────────
// ROUTER GET
// ─────────────────────────────────────────────────────────────
function doGet(e) {
  try {
    const action = e.parameter.action;
    if (action === 'getData')      return getData();
    if (action === 'getLeads')     return getLeads();
    if (action === 'getCitas')     return getCitas();
    if (action === 'getPendientes') return getPendientes();
    if (action === 'inicializarPendientes') {
      inicializarHojaPendientes();
      return createJsonResponse({ success: true, message: 'Hoja Pendientes inicializada' });
    }
    if (action === 'getLeadName')  return getLeadName(e.parameter.leadId);
    if (action === 'saveFeedback') return saveLeadFeedback(
      e.parameter.leadId, e.parameter.cod, e.parameter.type, e.parameter.comment
    );
    if (action === 'getAdminData') return getAdminData();
    if (action === 'deleteLead')   return deleteLeadFromSheet(e.parameter.id, e.parameter.celular);
    if (action === 'deleteLeadByPhone') return deleteLeadByPhoneFromSheet(e.parameter.celular);
    if (action === 'repairFullJSON')    return repairFullJSON();
    if (action === 'deduplicateLeads')  return deduplicateLeads();
    return createJsonResponse({ error: 'Acción no válida' });
  } catch (err) {
    return createJsonResponse({ error: err.toString() });
  }
}

// ─────────────────────────────────────────────────────────────
// ROUTER POST
// ─────────────────────────────────────────────────────────────
function doPost(e) {
  try {
    const params = JSON.parse(e.postData.contents);
    if (params.action === 'submitAdminForm')  return submitAdminForm(params);
    if (params.action === 'saveLead')         return saveLeadToSheet(JSON.parse(params.lead));
    if (params.action === 'deleteLead')       return deleteLeadFromSheet(params.id);
    if (params.action === 'saveCita')         return saveCitaToSheet(JSON.parse(params.cita));
    if (params.action === 'deleteCita')       return deleteCitaFromSheet(params.id);
    if (params.action === 'savePendiente')    return savePendienteToSheet(typeof params.pendiente === 'string' ? JSON.parse(params.pendiente) : params.pendiente);
    if (params.action === 'deletePendiente')  return deletePendienteFromSheet(params.id);
    if (params.action === 'saveProperty')     return savePropertyToSheet(JSON.parse(params.property));
    if (params.action === 'saveFeedback')     return saveLeadFeedback(params.leadId, params.cod, params.type, params.comment);
    if (params.action === 'saveAdminPayment') return saveAdminPaymentToSheet(params);
    if (params.action === 'saveAdminProperty') return saveAdminPropertyToSheet(params);
    return createJsonResponse({ error: 'Acción no válida' });
  } catch (err) {
    return createJsonResponse({ error: err.toString() });
  }
}

// ─────────────────────────────────────────────────────────────
// LEADS
// ─────────────────────────────────────────────────────────────
function getLeads() {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('CRM_Leads');
  if (!sheet) return createJsonResponse([]);

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return createJsonResponse([]);

  const headers = data[0].map(h => String(h).trim());
  const nh = h => headers.findIndex(c => normalizeHeader(c) === normalizeHeader(h));

  const jsonIdx       = nh('Full_JSON');
  const idIdx         = nh('ID');
  const nombreIdx     = nh('Nombre');
  const celularIdx    = nh('Celular');
  const tipoIdx       = nh('Tipo');
  const estadoIdx     = nh('Estado');
  const etiquetaIdx   = nh('Etiqueta');
  const notasIdx      = nh('Notas');
  const metodoPagoIdx = nh('Método Pago');
  const presupuestoIdx= nh('Presupuesto');
  const frecuenciaIdx = nh('Frecuencia');
  const procesoVentaIdx = nh('Proceso Venta') !== -1 ? nh('Proceso Venta') : (nh('Proceso de Venta') !== -1 ? nh('Proceso de Venta') : (nh('Proceso venta') !== -1 ? nh('Proceso venta') : nh('Proceso')));

  const leads = data.slice(1).map(row => {
    let lead = {};
    if (jsonIdx !== -1 && row[jsonIdx]) {
      try { lead = JSON.parse(row[jsonIdx]); } catch (e) {}
    }
    
    // Sobrescribir con valores de las columnas para respetar ediciones manuales
    if (idIdx !== -1 && row[idIdx] !== undefined && row[idIdx] !== '') lead.id = String(row[idIdx]);
    if (nombreIdx !== -1 && row[nombreIdx] !== undefined) lead.nombre = String(row[nombreIdx]);
    if (celularIdx !== -1 && row[celularIdx] !== undefined) lead.celular = String(row[celularIdx]);
    if (tipoIdx !== -1 && row[tipoIdx] !== undefined) lead.tipo = String(row[tipoIdx]);
    if (estadoIdx !== -1 && row[estadoIdx] !== undefined) lead.estado = String(row[estadoIdx]);
    if (etiquetaIdx !== -1 && row[etiquetaIdx] !== undefined) lead.etiqueta = String(row[etiquetaIdx]);
    if (notasIdx !== -1 && row[notasIdx] !== undefined) lead.notas = String(row[notasIdx]);
    if (frecuenciaIdx !== -1 && row[frecuenciaIdx] !== undefined) lead.frecuencia = String(row[frecuenciaIdx]);

    if (procesoVentaIdx !== -1 && row[procesoVentaIdx] !== undefined && row[procesoVentaIdx] !== '') {
      const pvStr = String(row[procesoVentaIdx]).trim();
      if (pvStr) {
        if (!lead.propEtapas) lead.propEtapas = {};
        pvStr.split('|').forEach(part => {
          const sub = part.split(':');
          if (sub.length === 2) {
            const cod = sub[0].trim();
            const valTxt = sub[1].trim();
            let etapaNum = parseInt(valTxt.match(/\d+/)?.[0] || '0', 10);
            if (!etapaNum) {
              const vLower = valTxt.toLowerCase();
              if (vLower.includes('disponible')) etapaNum = 1;
              else if (vLower.includes('solicit')) etapaNum = 2;
              else if (vLower.includes('agendad')) etapaNum = 3;
              else if (vLower.includes('visito') || vLower.includes('visitó')) etapaNum = 4;
              else if (vLower.includes('ok')) etapaNum = 5;
              else if (vLower.includes('proceso')) etapaNum = 6;
            }
            if (etapaNum && cod) {
              lead.propEtapas[cod] = etapaNum;
            }
          }
        });
      }
    }
    
    if (metodoPagoIdx !== -1 && row[metodoPagoIdx] !== undefined) {
      const val = String(row[metodoPagoIdx]).trim();
      lead.metodoPago = val ? val.split(',').map(s => s.trim()).filter(s => s) : [];
    } else if (!lead.metodoPago) {
      lead.metodoPago = [];
    }

    if (presupuestoIdx !== -1 && row[presupuestoIdx] !== undefined && row[presupuestoIdx] !== '') {
      if (!lead.filtros) lead.filtros = {};
      lead.filtros.maxPrice = parseFloat(String(row[presupuestoIdx]).replace(/[^\d.]/g, '')) || null;
    }
    
    if (!lead.id && row[0]) {
      lead.id = String(row[0]);
    }
    return lead;
  }).filter(l => l && l.id); // Filtrar filas vacías

  return createJsonResponse(leads);
}

// Helper: normaliza un header para comparación robusta (sin acentos, minúsculas, sin espacios extra)
function normalizeHeader(s) {
  return String(s || '').trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function saveLeadToSheet(lead) {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName('CRM_Leads');

  const headers = [
    'ID', 'Fecha Actualización', 'Nombre', 'Celular', 'Tipo',
    'Inmobiliaria/Agente', 'Estado', 'Etiqueta', 'Notas',
    'Preferencias (Filtros)', 'Método Pago', 'Presupuesto', 'Frecuencia',
    'Total Enviadas', 'Historial (Resumen)', 'Proceso Venta', 'Full_JSON'
  ];

  if (!sheet) {
    sheet = ss.insertSheet('CRM_Leads');
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  } else {
    // Leer headers actuales del sheet y detectar cuáles faltan
    const rawHeaders = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0];
    const normalizedExisting = rawHeaders.map(h => normalizeHeader(h));
    headers.forEach((h) => {
      if (normalizedExisting.indexOf(normalizeHeader(h)) === -1) {
        sheet.getRange(1, rawHeaders.length + 1).setValue(h);
        rawHeaders.push(h);
        normalizedExisting.push(normalizeHeader(h));
      }
    });
  }

  let filtrosTxt = '';
  if (lead.filtros) {
    const f = lead.filtros;
    const parts = [];
    if (f.tipoInmueble && f.tipoInmueble.length) parts.push('Tipos: ' + f.tipoInmueble.join(', '));
    if (f.zona && f.zona.length)                 parts.push('Zonas: ' + f.zona.join(', '));
    if (f.minPrice || f.maxPrice)                parts.push('Precio: ' + (f.minPrice || 0) + ' - ' + (f.maxPrice || 'Max'));
    if (f.habitaciones && f.habitaciones.length) parts.push('Hab: ' + f.habitaciones.join(', '));
    if (f.barrio && f.barrio.length)             parts.push('Barrios: ' + f.barrio.join(', '));
    filtrosTxt = parts.join(' | ');
  }

  const historialTxt = (lead.historialEnvios || [])
    .map(h => h.fecha + ' (' + (h.codigos || []).length + ')').join(' | ');

  const nombresEtapas = {
    1: '1. Disponible',
    2: '2. Solicito visita',
    3: '3. Visita agendada',
    4: '4. Visito',
    5: '5. OK',
    6: '6. Proceso de venta'
  };

  let procesoVentaParts = [];
  if (lead.propEtapas && typeof lead.propEtapas === 'object') {
    Object.keys(lead.propEtapas).forEach(cod => {
      const etapaNum = Number(lead.propEtapas[cod]);
      const label = nombresEtapas[etapaNum] || ('Etapa ' + etapaNum);
      procesoVentaParts.push(cod + ': ' + label);
    });
  }

  if (procesoVentaParts.length === 0 && Array.isArray(lead.visitas) && lead.visitas.length > 0) {
    lead.visitas.forEach(v => {
      let st = '1. Disponible';
      if (v.procesoVenta || v.estado === 'proceso_venta') st = '6. Proceso de venta';
      else if (v.oferto === 'si' || v.estado === 'ok') st = '5. OK';
      else if (v.estado === 'realizada') st = '4. Visito';
      else if (v.estado === 'agendada') st = '3. Visita agendada';
      else if (v.estado === 'solicito_visita') st = '2. Solicito visita';
      procesoVentaParts.push((v.codigo || 'Prop') + ': ' + st);
    });
  }

  if (procesoVentaParts.length === 0 && (lead.estado === 'proceso' || lead.estado === 'proceso_venta')) {
    procesoVentaParts.push('En proceso de venta');
  }

  const procesoVentaTxt = procesoVentaParts.join(' | ');

  // Leer cabeceras actuales UNA SOLA VEZ (después de haber añadido las que faltan)
  const currentHeaders = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0].map(h => String(h).trim());
  const normalizedHeaders = currentHeaders.map(h => normalizeHeader(h));

  // ── Buscar fila existente ──────────────────────────────────
  const data = sheet.getDataRange().getValues();
  let rowIndex = -1;
  const cleanPhoneInput = String(lead.celular || '').replace(/\D/g, '');
  const targetId = String(lead.id || '').trim();
  const idColIdx    = normalizedHeaders.indexOf(normalizeHeader('ID'));
  const phoneColIdx = normalizedHeaders.indexOf(normalizeHeader('Celular'));

  // 1. Buscar primero por ID exacto
  if (targetId && idColIdx !== -1) {
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][idColIdx] || '').trim() === targetId) { rowIndex = i + 1; break; }
    }
  }
  // 2. Si no coincide por ID, buscar por teléfono celular
  if (rowIndex === -1 && cleanPhoneInput && phoneColIdx !== -1) {
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][phoneColIdx] || '').replace(/\D/g, '') === cleanPhoneInput) { rowIndex = i + 1; break; }
    }
  }

  // Mapa de: nombre de header normalizado → valor a escribir
  const fieldMap = {
    [normalizeHeader('ID')]:                     lead.id,
    [normalizeHeader('Fecha Actualización')]:    new Date().toISOString(),
    [normalizeHeader('Nombre')]:                 lead.nombre,
    [normalizeHeader('Celular')]:                lead.celular,
    [normalizeHeader('Tipo')]:                   lead.tipo,
    [normalizeHeader('Inmobiliaria/Agente')]:    (lead.nombreInmobiliaria || lead.nombreAgente || ''),
    [normalizeHeader('Estado')]:                 lead.estado,
    [normalizeHeader('Etiqueta')]:               lead.etiqueta,
    [normalizeHeader('Notas')]:                  (lead.notes || lead.notas || ''),
    [normalizeHeader('Preferencias (Filtros)')]: filtrosTxt,
    [normalizeHeader('Método Pago')]:            (lead.metodoPago || []).join(', '),
    [normalizeHeader('Presupuesto')]:            (lead.filtros && lead.filtros.maxPrice) ? lead.filtros.maxPrice : '',
    [normalizeHeader('Frecuencia')]:             (lead.frecuencia || ''),
    [normalizeHeader('Total Enviadas')]:         (lead.propsEnviadas || []).length,
    [normalizeHeader('Historial (Resumen)')]:    historialTxt,
    [normalizeHeader('Proceso Venta')]:          procesoVentaTxt,
    [normalizeHeader('Proceso de Venta')]:       procesoVentaTxt,
    [normalizeHeader('Proceso Venda')]:          procesoVentaTxt,
    [normalizeHeader('Proceso')]:                procesoVentaTxt,
    [normalizeHeader('Full_JSON')]:              JSON.stringify(lead),
  };

  if (rowIndex > 0) {
    // ESCRIBIR CELDA POR CELDA para evitar corrimiento de columnas
    normalizedHeaders.forEach((nh, colIdx) => {
      if (nh in fieldMap) {
        sheet.getRange(rowIndex, colIdx + 1).setValue(fieldMap[nh]);
      }
    });
  } else {
    // Fila nueva: construir rowData completo y agregar
    const newRow = new Array(currentHeaders.length).fill('');
    normalizedHeaders.forEach((nh, colIdx) => {
      if (nh in fieldMap) newRow[colIdx] = fieldMap[nh];
    });
    sheet.appendRow(newRow);

    // Disparar Notificación Push en segundo plano
    enviarWebPushNotificacion(
      '👤 Nuevo Lead Registrado en ICDE',
      'Cliente: ' + (lead.nombre || 'Nuevo Cliente') + ' | Tel: ' + (lead.celular || '')
    );
  }

  return createJsonResponse({ success: true });
}

function deleteLeadFromSheet(id, phone) {
  Logger.log("Iniciando eliminación. ID recibido: '" + id + "', Celular recibido: '" + phone + "'");
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('CRM_Leads');
  if (!sheet) {
    Logger.log("ERROR: No se encontró la hoja CRM_Leads");
    return createJsonResponse({ error: 'No se encontró CRM_Leads' });
  }

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return createJsonResponse({ success: true, deletedCount: 0 });

  const cleanPhoneInput = String(phone || '').replace(/\D/g, '');
  const targetId = String(id || '').trim();

  if (!targetId && !cleanPhoneInput) {
    Logger.log("ERROR: ID y celular vacíos.");
    return createJsonResponse({ error: 'ID o teléfono requerido' });
  }

  const headerRow = data[0].map(h => String(h).trim());
  const idColIdx   = headerRow.findIndex(c => normalizeHeader(c) === normalizeHeader('ID'));
  const celColIdx  = headerRow.findIndex(c => normalizeHeader(c) === normalizeHeader('Celular'));
  const jsonColIdx = headerRow.findIndex(c => normalizeHeader(c) === normalizeHeader('Full_JSON'));

  let deletedCount = 0;
  for (let i = data.length - 1; i >= 1; i--) {
    const rowId    = idColIdx  !== -1 ? String(data[i][idColIdx]  || '').trim()            : '';
    const rowPhone = celColIdx !== -1 ? String(data[i][celColIdx] || '').replace(/\D/g, '') : '';
    let jsonId = '';
    let jsonPhone = '';
    if (jsonColIdx !== -1 && data[i][jsonColIdx]) {
      try {
        const item = JSON.parse(data[i][jsonColIdx]);
        if (item) {
          jsonId = String(item.id || item.ID || '').trim();
          jsonPhone = String(item.celular || item.Celular || '').replace(/\D/g, '');
        }
      } catch(e) {}
    }

    let match = false;
    if (targetId && (rowId === targetId || jsonId === targetId)) {
      match = true;
    }
    if (cleanPhoneInput) {
      if (rowPhone === cleanPhoneInput || jsonPhone === cleanPhoneInput) {
        match = true;
      }
      if (cleanPhoneInput.length >= 7) {
        const last10Input = cleanPhoneInput.slice(-10);
        if (rowPhone.length >= 7 && rowPhone.slice(-10) === last10Input) match = true;
        if (jsonPhone.length >= 7 && jsonPhone.slice(-10) === last10Input) match = true;
      }
    }

    if (match) {
      Logger.log("Match encontrado en fila " + (i + 1) + " (ID: '" + rowId + "', Celular: '" + rowPhone + "'). Borrando fila...");
      sheet.deleteRow(i + 1);
      deletedCount++;
    }
  }
  Logger.log("Eliminación completada. Total filas borradas: " + deletedCount);
  return createJsonResponse({ success: true, deletedCount: deletedCount });
}

function deleteLeadByPhoneFromSheet(phone) {
  return deleteLeadFromSheet(null, phone);
}

// ─────────────────────────────────────────────────────────────
// REPAIR: Regenerar Full_JSON para filas que lo tienen vacío
// ─────────────────────────────────────────────────────────────
function repairFullJSON() {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('CRM_Leads');
  if (!sheet) return createJsonResponse({ error: 'No se encontró CRM_Leads' });

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return createJsonResponse({ repaired: 0 });

  const headers = data[0].map(h => String(h).trim());
  const idIdx       = headers.indexOf('ID');
  const fechaIdx    = headers.indexOf('Fecha Actualización');
  const nombreIdx   = headers.indexOf('Nombre');
  const celularIdx  = headers.indexOf('Celular');
  const tipoIdx     = headers.indexOf('Tipo');
  const inmoIdx     = headers.indexOf('Inmobiliaria/Agente');
  const estadoIdx   = headers.indexOf('Estado');
  const etiquetaIdx = headers.indexOf('Etiqueta');
  const notasIdx    = headers.indexOf('Notas');
  const filtrosIdx  = headers.indexOf('Preferencias (Filtros)');
  const metodoIdx   = headers.indexOf('Método Pago');
  const presIdx     = headers.indexOf('Presupuesto');
  const frecIdx     = headers.indexOf('Frecuencia');
  const jsonIdx     = headers.indexOf('Full_JSON');

  if (jsonIdx === -1) return createJsonResponse({ error: 'Columna Full_JSON no encontrada' });

  let repaired = 0;

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const existingJson = row[jsonIdx];

    // Solo reparar filas que tienen ID pero sin Full_JSON
    const rowId = idIdx !== -1 ? String(row[idIdx] || '').trim() : '';
    if (!rowId) continue;
    if (existingJson && String(existingJson).trim().startsWith('{')) continue; // ya tiene JSON válido

    // Construir objeto base desde columnas
    const metodoPagoRaw = metodoIdx !== -1 ? String(row[metodoIdx] || '').trim() : '';
    const metodoPago = metodoPagoRaw ? metodoPagoRaw.split(',').map(s => s.trim()).filter(s => s) : [];

    const lead = {
      id:                rowId,
      fecha:             fechaIdx !== -1 ? String(row[fechaIdx] || '') : '',
      nombre:            nombreIdx !== -1 ? String(row[nombreIdx] || '') : '',
      celular:           celularIdx !== -1 ? String(row[celularIdx] || '') : '',
      tipo:              tipoIdx !== -1 ? String(row[tipoIdx] || 'cliente') : 'cliente',
      nombreInmobiliaria: inmoIdx !== -1 ? String(row[inmoIdx] || '') : '',
      nombreAgente:      inmoIdx !== -1 ? String(row[inmoIdx] || '') : '',
      estado:            estadoIdx !== -1 ? String(row[estadoIdx] || 'enviando') : 'enviando',
      etiqueta:          etiquetaIdx !== -1 ? String(row[etiquetaIdx] || 'activo') : 'activo',
      notas:             notasIdx !== -1 ? String(row[notasIdx] || '') : '',
      metodoPago:        metodoPago,
      frecuencia:        frecIdx !== -1 ? String(row[frecIdx] || 'manual') : 'manual',
      filtros:           {
        maxPrice: presIdx !== -1 && row[presIdx] !== '' ? (parseFloat(String(row[presIdx]).replace(/[^\d.]/g, '')) || null) : null
      },
      propsEnviadas:     [],
      proximosEnvios:    [],
      historialEnvios:   [],
      visitas:           [],
      creadoEn:          fechaIdx !== -1 ? String(row[fechaIdx] || new Date().toISOString()) : new Date().toISOString()
    };

    // Intentar parsear los filtros del texto resumido
    if (filtrosIdx !== -1 && row[filtrosIdx]) {
      const fTxt = String(row[filtrosIdx]);
      const tiposM = fTxt.match(/Tipos:\s*([^|]+)/);
      if (tiposM) lead.filtros.tipoInmueble = tiposM[1].split(',').map(s => s.trim());
      const zonaM = fTxt.match(/Zonas:\s*([^|]+)/);
      if (zonaM) lead.filtros.zona = zonaM[1].split(',').map(s => s.trim());
      const precioM = fTxt.match(/Precio:\s*(\d+)\s*-\s*(\w+)/);
      if (precioM) {
        lead.filtros.minPrice = parseInt(precioM[1]) || null;
        lead.filtros.maxPrice = precioM[2] === 'Max' ? null : (parseInt(precioM[2]) || null);
      }
    }

    try {
      sheet.getRange(i + 1, jsonIdx + 1).setValue(JSON.stringify(lead));
      repaired++;
    } catch(e) {
      Logger.log('Error reparando fila ' + (i + 1) + ': ' + e);
    }
  }

  return createJsonResponse({ success: true, repaired: repaired });
}

function deduplicateLeads() {
  try {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName('CRM_Leads');
    if (!sheet) return createJsonResponse({ error: 'No se encontró CRM_Leads' });

    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return createJsonResponse({ deduplicated: 0 });

    const headers = data[0];
    const celularIdx = headers.indexOf('Celular');
    const idIdx = headers.indexOf('ID');
    const jsonIdx = headers.indexOf('Full_JSON');

    if (celularIdx === -1) return createJsonResponse({ error: 'Columna Celular no encontrada' });

    const seenPhones = new Map();
    const rowsToDelete = [];

    for (let i = 1; i < data.length; i++) {
      const phone = String(data[i][celularIdx] || '').replace(/\D/g, '');
      if (!phone) continue;

      const hasJson = jsonIdx !== -1 && String(data[i][jsonIdx] || '').trim().startsWith('{');
      const rowNum = i + 1;

      if (seenPhones.has(phone)) {
        const prevRowIdx = seenPhones.get(phone);
        const prevRow = data[prevRowIdx - 1];
        const prevHasJson = jsonIdx !== -1 && String(prevRow[jsonIdx] || '').trim().startsWith('{');

        if (hasJson && !prevHasJson) {
          rowsToDelete.push(prevRowIdx);
          seenPhones.set(phone, rowNum);
        } else {
          rowsToDelete.push(rowNum);
        }
      } else {
        seenPhones.set(phone, rowNum);
      }
    }

    rowsToDelete.sort((a, b) => b - a);
    rowsToDelete.forEach(r => {
      sheet.deleteRow(r);
    });

    return createJsonResponse({ success: true, deletedCount: rowsToDelete.length });
  } catch(e) {
    return createJsonResponse({ error: e.toString() });
  }
}

function getLeadName(leadId) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('CRM_Leads');
  if (!sheet) return createJsonResponse({ nombre: 'Cliente', feedback: {} });

  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const jsonIdx = headers.indexOf('Full_JSON');

  for (let i = 1; i < data.length; i++) {
    if (data[i][0] == leadId) {
      let feedback = {};
      if (jsonIdx !== -1 && data[i][jsonIdx]) {
        try { feedback = (JSON.parse(data[i][jsonIdx]).feedback) || {}; } catch (e) {}
      }
      return createJsonResponse({ nombre: data[i][2] || 'Cliente', feedback: feedback });
    }
  }
  return createJsonResponse({ nombre: 'Cliente', feedback: {} });
}

function saveLeadFeedback(leadId, cod, type, comment) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('CRM_Leads');
  if (!sheet) return createJsonResponse({ error: 'No se encontró CRM_Leads' });

  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const jsonIdx = headers.indexOf('Full_JSON');
  const notasIdx = headers.indexOf('Notas');
  if (jsonIdx === -1) return createJsonResponse({ error: 'Columna Full_JSON no encontrada' });

  let rowIndex = -1;
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] == leadId) { rowIndex = i + 1; break; }
  }
  if (rowIndex === -1) return createJsonResponse({ error: 'Lead no encontrado' });

  let lead = {};
  const jsonVal = sheet.getRange(rowIndex, jsonIdx + 1).getValue();
  if (jsonVal) {
    try { lead = JSON.parse(jsonVal); } catch (e) {
      lead = { id: leadId, nombre: data[rowIndex - 1][2], celular: data[rowIndex - 1][3] };
    }
  }

  if (!lead.feedback) lead.feedback = {};
  if (!lead.feedback[cod]) lead.feedback[cod] = {};

  const fechaStr = new Date().toISOString().split('T')[0];
  let logMsg = '';

  if (type === 'like')    { lead.feedback[cod].interes = 'LIKE';    logMsg = '[❤️ Me Interesa: ' + cod + ' (' + fechaStr + ')]'; }
  if (type === 'dislike') { lead.feedback[cod].interes = 'DISLIKE'; logMsg = '[👎 Descartada: ' + cod + ' (' + fechaStr + ')]'; }
  if (type === 'comment') { lead.feedback[cod].comentario = comment || ''; logMsg = '[💬 Comentario ' + cod + ': "' + comment + '" (' + fechaStr + ')]'; }
  lead.feedback[cod].fecha = fechaStr;

  sheet.getRange(rowIndex, jsonIdx + 1).setValue(JSON.stringify(lead));

  if (notasIdx !== -1 && logMsg) {
    const current = String(sheet.getRange(rowIndex, notasIdx + 1).getValue() || '');
    sheet.getRange(rowIndex, notasIdx + 1).setValue(current ? current + '\n' + logMsg : logMsg);
  }

  return createJsonResponse({ success: true, feedback: lead.feedback });
}

// ─────────────────────────────────────────────────────────────
// CITAS
// ─────────────────────────────────────────────────────────────
function getCitas() {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('CRM_Citas');
  if (!sheet) return createJsonResponse([]);

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return createJsonResponse([]);

  const headers = data[0];
  const citas = data.slice(1).map(row => {
    let obj = {};
    headers.forEach((h, i) => { 
      let val = row[i];
      const hNorm = String(h || '').trim().toLowerCase(); // Normalizar cabecera

      if (val instanceof Date) {
        if (hNorm === 'fecha') {
          // Extraer YYYY-MM-DD
          const m = val.getMonth() + 1;
          const d = val.getDate();
          val = `${val.getFullYear()}-${m < 10 ? '0'+m : m}-${d < 10 ? '0'+d : d}`;
        } else if (hNorm === 'hora') {
          // Extraer HH:MM
          const hh = val.getHours();
          const mm = val.getMinutes();
          val = `${hh < 10 ? '0'+hh : hh}:${mm < 10 ? '0'+mm : mm}`;
        }
      }
      obj[hNorm] = val; // Guardar siempre en minúscula para evitar problemas en frontend
    });
    return obj;
  });

  return createJsonResponse(citas);
}

function saveCitaToSheet(cita) {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName('CRM_Citas');

  const headers = ['id', 'codigo', 'fecha', 'hora', 'estado', 'oferto', 'oferta', 'notas', 'cliente', 'celular', 'inmobiliaria', 'solicitudaliadoenviada', 'recibidoclienteenviado'];

  if (!sheet) {
    sheet = ss.insertSheet('CRM_Citas');
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  } else {
    const rawHeaders = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0];
    const normHeaders = rawHeaders.map(h => String(h || '').trim().toLowerCase());
    headers.forEach(h => {
      if (normHeaders.indexOf(h) === -1) {
        sheet.getRange(1, rawHeaders.length + 1).setValue(h);
        rawHeaders.push(h);
        normHeaders.push(h);
      }
    });
  }

  const rowData = headers.map(h => {
    if (h === 'solicitudaliadoenviada') return cita.solicitudAliadoEnviada || cita.solicitudaliadoenviada || '';
    if (h === 'recibidoclienteenviado') return cita.recibidoClienteEnviado || cita.recibidoclienteenviado || '';
    return cita[h] || '';
  });

  const data = sheet.getDataRange().getValues();
  let rowIndex = -1;
  if (cita.id) {
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] == cita.id) { rowIndex = i + 1; break; }
    }
  }

  if (rowIndex > 0) {
    sheet.getRange(rowIndex, 1, 1, rowData.length).setValues([rowData]);
  } else {
    sheet.appendRow(rowData);

    // Disparar Notificación Push en segundo plano
    enviarWebPushNotificacion(
      '📅 ¡Nueva Cita Agendada en ICDE!',
      'Cliente: ' + (cita.cliente || 'Cliente') + ' | Inmueble: ' + (cita.codigo || '') + ' | Fecha: ' + (cita.fecha || 'Hoy')
    );
  }

  // Sincronizar automáticamente con Google Calendar de icdesaladenegocios@gmail.com
  crearEventoGoogleCalendar(cita);

  return createJsonResponse({ success: true });
}

/**
 * Crea un evento en el Google Calendar principal del propietario del script (icdesaladenegocios@gmail.com)
 */
function crearEventoGoogleCalendar(cita) {
  try {
    if (!cita || !cita.fecha || !cita.hora) return;
    if (String(cita.estado || '').toLowerCase() === 'cancelada') return;

    const calendar = CalendarApp.getDefaultCalendar();
    if (!calendar) return;

    let fVal = cita.fecha;
    let hVal = cita.hora;

    if (fVal instanceof Date) {
      const m = fVal.getMonth() + 1;
      const d = fVal.getDate();
      fVal = `${fVal.getFullYear()}-${m < 10 ? '0' + m : m}-${d < 10 ? '0' + d : d}`;
    }
    if (hVal instanceof Date) {
      const hh = hVal.getHours();
      const mm = hVal.getMinutes();
      hVal = `${hh < 10 ? '0' + hh : hh}:${mm < 10 ? '0' + mm : mm}`;
    }

    const fParts = String(fVal).split(/[-\/]/).map(Number);
    const hParts = String(hVal).split(':').map(Number);

    if (fParts.length < 3 || hParts.length < 2) return;

    let y = fParts[0], m = fParts[1], d = fParts[2];
    if (y < 1000 && fParts[2] > 1000) { d = fParts[0]; m = fParts[1]; y = fParts[2]; }

    const startTime = new Date(y, m - 1, d, hParts[0], hParts[1], 0, 0);
    const endTime = new Date(startTime.getTime() + 60 * 60 * 1000); // 1 hora de duración

    const clienteNom = cita.cliente || 'Cliente';
    const codInm = cita.codigo || '';
    const title = `📅 Cita ICDE: ${clienteNom}${codInm ? ' - Inmueble ' + codInm : ''}`.trim();
    const description = `Cliente: ${clienteNom}\nCelular: ${cita.celular || ''}\nInmueble: ${codInm}\nOferta: ${cita.oferta || 'N/A'}\nNotas: ${cita.notas || ''}`.trim();
    const location = codInm ? `Inmueble ${codInm}, Neiva` : 'Neiva, Huila';

    // Evitar eventos duplicados en Google Calendar
    const existingEvents = calendar.getEvents(startTime, endTime);
    for (let i = 0; i < existingEvents.length; i++) {
      const evTitle = existingEvents[i].getTitle();
      if ((codInm && evTitle.includes(codInm)) || (clienteNom && evTitle.includes(clienteNom))) {
        return; // Ya existe en Google Calendar
      }
    }

    calendar.createEvent(title, startTime, endTime, {
      description: description,
      location: location
    });

    Logger.log('🟢 Evento agendado en Google Calendar (icdesaladenegocios@gmail.com): ' + title);
  } catch (e) {
    Logger.log('⚠️ Error en crearEventoGoogleCalendar: ' + e);
  }
}

/**
 * Función para sincronizar todas las citas existentes en la hoja CRM_Citas directamente con Google Calendar.
 * Ejecútala una sola vez desde el editor de Google Apps Script.
 */
function sincronizarGoogleCalendarCitas() {
  try {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName('CRM_Citas');
    if (!sheet) return;

    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return;

    const headers = data[0].map(h => String(h || '').trim().toLowerCase());
    const citas = data.slice(1).map(row => {
      let obj = {};
      headers.forEach((h, i) => { obj[h] = row[i]; });
      return obj;
    });

    let sincronizadas = 0;
    citas.forEach(cita => {
      if (cita.fecha && cita.hora && String(cita.estado || '').toLowerCase() !== 'cancelada') {
        crearEventoGoogleCalendar(cita);
        sincronizadas++;
      }
    });

    Logger.log('🟢 Sincronización completada. Se procesaron ' + sincronizadas + ' citas hacia Google Calendar.');
  } catch (e) {
    Logger.log('Error en sincronizarGoogleCalendarCitas: ' + e);
  }
}

function deleteCitaFromSheet(id) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('CRM_Citas');
  if (!sheet) return createJsonResponse({ success: true, note: 'No CRM_Citas sheet' });

  const idStr = String(id || '').trim();
  if (!idStr) return createJsonResponse({ error: 'ID requerido' });

  const data = sheet.getDataRange().getValues();
  let deleted = 0;
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][0] || '').trim() === idStr) {
      sheet.deleteRow(i + 1);
      deleted++;
    }
  }

  return createJsonResponse({ success: true, deleted: deleted });
}

// ─────────────────────────────────────────────────────────────
// PENDIENTES
// ─────────────────────────────────────────────────────────────
function inicializarHojaPendientes() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName('Pendientes') || ss.getSheetByName('PENDIENTES');
  const headers = ['ID', 'Texto', 'Área', 'Fecha Programada', 'Hora Programada', 'Fecha Creación', 'Estado', 'Tomada Por', 'Fecha Tomada', 'Completada', 'Full_JSON'];

  if (!sheet) {
    sheet = ss.insertSheet('Pendientes');
  }

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  if (lastRow === 0 || lastCol === 0) {
    sheet.clear();
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    return sheet;
  }

  const rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const normalizedExisting = rawHeaders.map(h => normalizeHeader(h));

  headers.forEach((h) => {
    if (normalizedExisting.indexOf(normalizeHeader(h)) === -1) {
      const nextCol = sheet.getLastColumn() + 1;
      sheet.getRange(1, nextCol).setValue(h);
      rawHeaders.push(h);
      normalizedExisting.push(normalizeHeader(h));
    }
  });

  return sheet;
}

function getPendientes() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName('Pendientes') || ss.getSheetByName('PENDIENTES');
  if (!sheet) return createJsonResponse([]);

  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return createJsonResponse([]);

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return createJsonResponse([]);

  const headers = data[0].map(h => String(h || '').trim().toLowerCase());
  const nh = h => headers.indexOf(normalizeHeader(h));

  const idIdx            = nh('id');
  const textoIdx         = nh('texto') !== -1 ? nh('texto') : nh('descripcion');
  const areaIdx          = nh('area');
  const fechaProgIdx     = nh('fechaprog') !== -1 ? nh('fechaprog') : (nh('fecha programada') !== -1 ? nh('fecha programada') : nh('fecha'));
  const horaProgIdx      = nh('horaprog') !== -1 ? nh('horaprog') : (nh('hora programada') !== -1 ? nh('hora programada') : nh('hora'));
  const fechaCreacionIdx = nh('fechacreacion') !== -1 ? nh('fechacreacion') : (nh('fecha creacion') !== -1 ? nh('fecha creacion') : nh('fecha creación'));
  const completadaIdx    = nh('completada') !== -1 ? nh('completada') : nh('estado');
  const jsonIdx          = nh('full_json');

  const pendientes = data.slice(1).map(row => {
    let item = {};
    if (jsonIdx !== -1 && row[jsonIdx]) {
      try { item = JSON.parse(row[jsonIdx]); } catch(e) {}
    }

    if (idIdx !== -1 && row[idIdx] !== undefined && row[idIdx] !== '') item.id = String(row[idIdx]);
    if (textoIdx !== -1 && row[textoIdx] !== undefined) item.texto = String(row[textoIdx]);
    if (areaIdx !== -1 && row[areaIdx] !== undefined) item.area = String(row[areaIdx]);

    if (fechaProgIdx !== -1 && row[fechaProgIdx] !== undefined && row[fechaProgIdx] !== '') {
      let fVal = row[fechaProgIdx];
      if (fVal instanceof Date) {
        const m = fVal.getMonth() + 1;
        const d = fVal.getDate();
        fVal = `${fVal.getFullYear()}-${m < 10 ? '0'+m : m}-${d < 10 ? '0'+d : d}`;
      }
      item.fechaProg = String(fVal);
    }
    if (horaProgIdx !== -1 && row[horaProgIdx] !== undefined && row[horaProgIdx] !== '') {
      let hVal = row[horaProgIdx];
      if (hVal instanceof Date) {
        const hh = hVal.getHours();
        const mm = hVal.getMinutes();
        hVal = `${hh < 10 ? '0'+hh : hh}:${mm < 10 ? '0'+mm : mm}`;
      }
      item.horaProg = String(hVal);
    }
    if (fechaCreacionIdx !== -1 && row[fechaCreacionIdx] !== undefined && row[fechaCreacionIdx] !== '') {
      item.fechaCreacion = String(row[fechaCreacionIdx]);
    }
    if (completadaIdx !== -1 && row[completadaIdx] !== undefined && row[completadaIdx] !== '') {
      const valStr = String(row[completadaIdx]).trim().toLowerCase();
      item.completada = (valStr === 'true' || valStr === 'si' || valStr === '1' || valStr === 'completada');
    }

    if (!item.id && row[0]) item.id = String(row[0]);
    return item;
  }).filter(p => p && p.id);

  return createJsonResponse(pendientes);
}

function savePendienteToSheet(pendiente) {
  if (typeof pendiente === 'string' && pendiente.trim().startsWith('{')) {
    try { pendiente = JSON.parse(pendiente); } catch(e) {}
  }
  if (!pendiente || typeof pendiente !== 'object' || !pendiente.id) {
    pendiente = {
      id: 'TASK-PRUEBA',
      texto: 'Tarea de prueba inicialización',
      area: 'personal',
      fechaProg: new Date().toISOString().split('T')[0],
      horaProg: '05:00 PM',
      fechaCreacion: new Date().toLocaleDateString('es-CO'),
      completada: false
    };
  }
  const sheet = inicializarHojaPendientes();

  const currentHeaders = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0].map(h => String(h).trim());
  const normalizedHeaders = currentHeaders.map(h => normalizeHeader(h));

  const data = sheet.getDataRange().getValues();
  let rowIndex = -1;
  const targetId = String(pendiente.id || '').trim();
  const idColIdx = normalizedHeaders.indexOf(normalizeHeader('id'));

  if (targetId && idColIdx !== -1) {
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][idColIdx] || '').trim() === targetId) {
        rowIndex = i + 1;
        break;
      }
    }
  }

  const fieldMap = {
    [normalizeHeader('id')]:                 pendiente.id,
    [normalizeHeader('texto')]:              pendiente.texto || '',
    [normalizeHeader('area')]:               pendiente.area || 'ventas',
    [normalizeHeader('fecha programada')]:  pendiente.fechaProg || '',
    [normalizeHeader('fechaprog')]:          pendiente.fechaProg || '',
    [normalizeHeader('hora programada')]:   pendiente.horaProg || '',
    [normalizeHeader('horaprog')]:           pendiente.horaProg || '',
    [normalizeHeader('fecha creación')]:    pendiente.fechaCreacion || '',
    [normalizeHeader('fechacreacion')]:      pendiente.fechaCreacion || '',
    [normalizeHeader('estado')]:             pendiente.completada ? 'Completada' : (pendiente.enProceso ? 'En Proceso' : 'Pendiente'),
    [normalizeHeader('tomada por')]:         pendiente.tomadaPor || '',
    [normalizeHeader('tomadapor')]:          pendiente.tomadaPor || '',
    [normalizeHeader('fecha tomada')]:       pendiente.fechaTomada || '',
    [normalizeHeader('completada')]:         pendiente.completada ? 'true' : 'false',
    [normalizeHeader('full_json')]:          JSON.stringify(pendiente),
  };

  if (rowIndex > 0) {
    normalizedHeaders.forEach((nh, colIdx) => {
      if (nh in fieldMap) {
        sheet.getRange(rowIndex, colIdx + 1).setValue(fieldMap[nh]);
      }
    });
  } else {
    const newRow = new Array(currentHeaders.length).fill('');
    normalizedHeaders.forEach((nh, colIdx) => {
      if (nh in fieldMap) newRow[colIdx] = fieldMap[nh];
    });
    sheet.appendRow(newRow);
  }

  return createJsonResponse({ success: true });
}

function deletePendienteFromSheet(id) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('Pendientes') || ss.getSheetByName('PENDIENTES');
  if (!sheet) return createJsonResponse({ success: true, note: 'No Pendientes sheet' });

  const idStr = String(id || '').trim();
  if (!idStr) return createJsonResponse({ error: 'ID requerido' });

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return createJsonResponse({ success: true, deleted: 0 });

  const headers = data[0].map(h => normalizeHeader(h));
  let idColIdx = headers.indexOf(normalizeHeader('id'));
  const jsonIdx = headers.indexOf(normalizeHeader('full_json'));

  let deleted = 0;
  for (let i = data.length - 1; i >= 1; i--) {
    let match = false;
    if (idColIdx !== -1 && String(data[i][idColIdx] || '').trim() === idStr) {
      match = true;
    } else if (String(data[i][0] || '').trim() === idStr) {
      match = true;
    } else if (jsonIdx !== -1 && data[i][jsonIdx]) {
      try {
        const item = JSON.parse(data[i][jsonIdx]);
        if (item && String(item.id || '').trim() === idStr) match = true;
      } catch(e) {}
    }

    if (match) {
      sheet.deleteRow(i + 1);
      deleted++;
    }
  }

  return createJsonResponse({ success: true, deleted: deleted });
}

// ─────────────────────────────────────────────────────────────
// PROPIEDADES
// ─────────────────────────────────────────────────────────────
function getData() {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('Base de Datos') || ss.getSheetByName('Hoja1') || ss.getSheetByName('Propiedades') || ss.getSheets()[0];
  if (!sheet) return createJsonResponse({ error: 'No se encontró la hoja de propiedades' });

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return createJsonResponse([]);

  const headers = data[0];
  const json = data.slice(1).map(row => {
    let obj = {};
    headers.forEach((h, i) => { if (h) obj[h] = row[i]; });
    return obj;
  });

  return createJsonResponse(json);
}

function savePropertyToSheet(prop) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('Base de Datos') || ss.getSheetByName('Hoja1') || ss.getSheetByName('Propiedades') || ss.getSheets()[0];
  if (!sheet) return createJsonResponse({ error: 'No se encontró la hoja de propiedades' });

  const data = sheet.getDataRange().getValues();
  const headers = data[0];

  const norm = h => String(h || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

  const codIdx = headers.findIndex(h => {
    const nk = norm(h);
    return nk === 'codigo' || nk === 'cdigo' || nk === 'cod' || nk === 'id';
  });
  if (codIdx === -1) return createJsonResponse({ error: 'No se encontró columna de Código' });

  const rowData = headers.map(h => {
    const nk = norm(h);
    if (nk === 'codigo' || nk === 'cdigo' || nk === 'cod' || nk === 'id') return prop['Código'] || '';
    if (nk === 'nombre' || nk === 'titulo' || nk === 'propiedad') return prop['Nombre'] || '';
    if (nk.includes('precio') && !nk.includes('rango')) return prop['Precio'] || '';
    if (nk === 'tipo' || nk === 'tipo de inmueble' || nk === 'clase') return prop['Tipo de inmueble'] || '';
    if (nk === 'zona' || nk === 'sector') return prop['Zona'] || '';
    if (nk === 'barrio') return prop['Barrio'] || '';
    if (nk.includes('ubicaci') || nk === 'direccion') return prop['Ubicación'] || '';
    if (nk.includes('habitaci') || nk === 'alcobas' || nk === 'cuartos') return prop['Habitaciones'] || '';
    if (nk.includes('bano') || nk === 'sanitarios') return prop['Baños'] || '';
    if (nk.includes('garaje') || nk.includes('parquea')) return prop['Garaje'] || '';
    if (nk.includes('area') || nk === 'mt2') return prop['Área'] || '';
    if (nk === 'latitud' || nk === 'lat') return prop['Latitud'] || '';
    if (nk === 'longitud' || nk === 'lng' || nk === 'lon') return prop['Longitud'] || '';
    if (nk.includes('inmobiliaria') || nk === 'aliado') return prop['Inmobiliaria'] || '';
    if (nk.includes('descrip') || nk === 'detalle') return prop['Descripción'] || '';
    if (nk.includes('imagen') || nk.includes('foto') || nk === 'galeria') return prop['Imagenes'] || '';
    return prop[h] !== undefined ? prop[h] : '';
  });

  const targetCod = String(prop['Código']).trim();
  let rowIndex = -1;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][codIdx]).trim() === targetCod) { rowIndex = i + 1; break; }
  }

  if (rowIndex > 0) {
    sheet.getRange(rowIndex, 1, 1, rowData.length).setValues([rowData]);
  } else {
    sheet.appendRow(rowData);
  }

  return createJsonResponse({ success: true });
}

// ─────────────────────────────────────────────────────────────
// ADMINISTRACIÓN
// ─────────────────────────────────────────────────────────────
function getAdminSheet() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName('ADMINISTRACION DETALLADA');
  if (sheet) return sheet;
  return ss.getSheets().find(s => s.getName().toUpperCase().includes('ADMINISTRACION')) || null;
}

function getAdminData() {
  const sheet = getAdminSheet();
  if (!sheet) return createJsonResponse({ error: 'No se encontró la hoja de administración' });

  const values = sheet.getDataRange().getValues();
  const properties = [];
  
  if (values.length <= 5) {
    return createJsonResponse({ last_update: new Date().toISOString(), properties: [], silvia_ledger: {} });
  }

  // Row 5 is values[4]
  const headers = values[4];
  
  // Find column indices (0-based) dynamically
  let ownerColIdx = -1;
  let ownerPhoneColIdx = -1;
  let nameColIdx = -1;
  let tenantColIdx = -1;
  let tenantPhoneColIdx = -1;
  let durationColIdx = -1;
  let depositColIdx = -1;
  let startDateColIdx = -1;
  let dueDayColIdx = -1;
  let maxDueDayColIdx = -1;
  let rentColIdx = -1;
  let damageNotesColIdx = -1;

  for (let c = 0; c < headers.length; c++) {
    const h = String(headers[c]).trim().toUpperCase();
    if (h === 'PROPIETARIO') {
      ownerColIdx = c;
    } else if (h === 'INQUILINO') {
      tenantColIdx = c;
    } else if (h.includes('DAÑOS Y REPORTES') || h.includes('DAÑOS') || h.includes('REPORTES')) {
      damageNotesColIdx = c;
    } else if (h.includes('INMUEBLE') || h.includes('INCREMENTOS')) {
      nameColIdx = c;
    } else if (h.includes('CONTRATO')) {
      durationColIdx = c;
    } else if (h.includes('DEPÓSITO') || h.includes('DEPOSITO')) {
      depositColIdx = c;
    } else if (h.includes('FECHA INICIO') || h.includes('FECHA')) {
      startDateColIdx = c;
    } else if (h.includes('DÍA PAGO') || h.includes('DIA PAGO') || h.includes('DÍA DE PAGO')) {
      dueDayColIdx = c;
    } else if (h.includes('LÍMITE PAGO') || h.includes('LIMITE PAGO') || h.includes('LÍMITE DE PAGO')) {
      maxDueDayColIdx = c;
    } else if (h === 'CANON') {
      rentColIdx = c;
    } else if (h === 'CELULAR') {
      if (ownerColIdx !== -1 && tenantColIdx === -1) {
        ownerPhoneColIdx = c;
      } else {
        tenantPhoneColIdx = c;
      }
    }
  }

  // Fallbacks if not found (defaulting to the expected indices)
  if (damageNotesColIdx === -1) damageNotesColIdx = 3;
  if (ownerColIdx === -1) ownerColIdx = 4;
  if (ownerPhoneColIdx === -1) ownerPhoneColIdx = 5;
  if (nameColIdx === -1) nameColIdx = 6;
  if (tenantColIdx === -1) tenantColIdx = 7;
  if (tenantPhoneColIdx === -1) tenantPhoneColIdx = 8;
  if (durationColIdx === -1) durationColIdx = 9;
  if (depositColIdx === -1) depositColIdx = 10;
  if (startDateColIdx === -1) startDateColIdx = 11;
  if (dueDayColIdx === -1) dueDayColIdx = 12;
  if (maxDueDayColIdx === -1) maxDueDayColIdx = 13;
  if (rentColIdx === -1) rentColIdx = 14;

  const yearsMap = {};
  const monthsNames = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];

  for (let c = 0; c < headers.length; c++) {
    const h = String(headers[c]).trim().toUpperCase();
    const match = h.match(/([A-Z]+)\s*\((\d{4})\)/);
    if (match) {
      const monthName = match[1];
      const year = match[2];
      const mIdx = monthsNames.indexOf(monthName);
      if (mIdx !== -1) {
        if (!yearsMap[year]) {
          yearsMap[year] = new Array(12).fill(-1);
        }
        yearsMap[year][mIdx] = c;
      }
    }
  }

  if (Object.keys(yearsMap).length === 0) {
    const standardYearsMap = {
      2023: [15,16,17,18,19,20,21,22,23,24,25,26],
      2024: [28,29,30,31,32,33,34,35,36,37,38,39],
      2025: [41,42,43,44,45,46,47,48,49,50,51,52],
      2026: [54,55,56,57,58,59,60,61,62,63,64,65],
      2027: [67,68,69,70,71,72,73,74,75,76,77,78]
    };
    Object.assign(yearsMap, standardYearsMap);
  }

  for (let i = 5; i < values.length; i++) {
    const row = values[i];
    if (!row || row.length <= nameColIdx) continue;
    const rawName = row[nameColIdx] ? String(row[nameColIdx]).trim() : '';
    if (!rawName || rawName.toLowerCase() === 'nan') continue;

    const rowId = row[0] ? String(row[0]).trim() : String(i - 4);
    const owner = row[ownerColIdx] ? String(row[ownerColIdx]).trim() : 'Sin Propietario';
    const ownerPhone = ownerPhoneColIdx !== -1 && row[ownerPhoneColIdx] ? String(row[ownerPhoneColIdx]).trim() : '';
    const nameParts = rawName.split(/\s{2,}|(?=Aumento)/);
    const propName = nameParts[0].trim().replace(/\.$/, '');
    const increaseNotes = nameParts.slice(1).map(p => p.trim()).filter(p => p).join(' | ');

    const tenantName = tenantColIdx !== -1 && row[tenantColIdx] ? String(row[tenantColIdx]).trim() : '';
    const tenantPhone = tenantPhoneColIdx !== -1 && row[tenantPhoneColIdx] ? String(row[tenantPhoneColIdx]).trim() : '';

    const duration = durationColIdx !== -1 && row[durationColIdx] ? String(row[durationColIdx]).trim() : '';
    const deposit = depositColIdx !== -1 && row[depositColIdx] ? String(row[depositColIdx]).trim() : '';
    const startDate = startDateColIdx !== -1 ? _formatDate(row[startDateColIdx]) : '';
    const dueDay = dueDayColIdx !== -1 ? _parseNum(row[dueDayColIdx]) : 5;
    const maxDueDay = maxDueDayColIdx !== -1 ? _parseNum(row[maxDueDayColIdx]) : 10;
    const monthlyRent = rentColIdx !== -1 ? _parseNum(row[rentColIdx]) : 0;

    const paymentsHistory = {};
    Object.keys(yearsMap).forEach(year => {
      paymentsHistory[year] = yearsMap[year].map((colIdx, mIdx) => {
        if (colIdx === -1 || colIdx >= row.length) {
          return { month: monthsNames[mIdx], value: '-', status: 'FUTURE' };
        }
        const cell = row[colIdx];
        const { status, value } = _getMonthStatus(cell, parseInt(year), mIdx, startDate, monthlyRent, dueDay);
        return { month: monthsNames[mIdx], value, status };
      });
    });

    const today = new Date();
    const currentYear = today.getFullYear();
    const currentMonthIdx = today.getMonth();

    // Chronological months sequence for propagation and healing
    const sortedYears = Object.keys(paymentsHistory).map(Number).sort((a, b) => a - b);
    const chronologicalMonths = [];
    sortedYears.forEach(year => {
      paymentsHistory[year].forEach((m, mIdx) => {
        chronologicalMonths.push({
          year,
          monthIdx: mIdx,
          cell: m
        });
      });
    });

    const paidIndices = [];
    const deliveryIndices = [];

    chronologicalMonths.forEach((item, idx) => {
      const m = item.cell;
      const valUpper = String(m.value).trim().toUpperCase();
      const numVal = parseFloat(m.value);
      const isPaidCell = (!isNaN(numVal) && numVal > 0) || m.status === 'PAID' || m.status === 'NEW_CONTRACT' || valUpper.includes('CONTRATO') || valUpper.includes('NUEVO');
      const isDeliveryCell = m.status === 'DELIVERY' || valUpper.includes('ENTREGA');

      if (isPaidCell) {
        paidIndices.push(idx);
      } else if (isDeliveryCell) {
        deliveryIndices.push(idx);
      }
    });

    const hasAnyPayment = paidIndices.length > 0;
    const maxPaidIdx = hasAnyPayment ? Math.max(...paidIndices) : -1;
    const defaultVacant = rawName.toUpperCase().includes('DESOCUPAD') || (!hasAnyPayment && (!tenantName || String(tenantName).trim() === ''));

    let overallStatus = defaultVacant ? 'Desocupado' : 'Ocupado';

    chronologicalMonths.forEach((item, idx) => {
      const m = item.cell;
      const valUpper = String(m.value).trim().toUpperCase();
      const numVal = parseFloat(m.value);
      const isPaidCell = (!isNaN(numVal) && numVal > 0) || m.status === 'PAID' || m.status === 'NEW_CONTRACT' || valUpper.includes('CONTRATO') || valUpper.includes('NUEVO');
      const isDeliveryCell = m.status === 'DELIVERY' || valUpper.includes('ENTREGA');
      const isVacantCell = (m.status === 'VACANT' || valUpper.includes('DESOCUPAD')) && !isPaidCell;

      const lastDelivery = deliveryIndices.filter(i => i <= idx).reduce((max, i) => Math.max(max, i), -1);
      const lastPaid = paidIndices.filter(i => i <= idx).reduce((max, i) => Math.max(max, i), -1);

      if (isPaidCell) {
        // Keep PAID
      } else if (isDeliveryCell) {
        m.status = 'DELIVERY';
      } else if (lastDelivery > lastPaid) {
        m.status = 'VACANT';
        m.value = 'DESOCUPADO';
      } else if (idx < maxPaidIdx) {
        if (isVacantCell || defaultVacant) {
          m.status = 'VACANT';
          m.value = 'DESOCUPADO';
        } else {
          m.status = 'PENDING';
        }
      } else {
        if (defaultVacant) {
          m.status = 'VACANT';
          m.value = 'DESOCUPADO';
        } else {
          const y = item.year;
          const mIdx = item.monthIdx;
          const isCurrent = (y === currentYear && mIdx === currentMonthIdx);
          const isFuture = (y > currentYear || (y === currentYear && mIdx > currentMonthIdx));

          if (isCurrent) {
            const todayDay = today.getDate();
            const limitDay = (dueDay && dueDay > 0) ? dueDay : 5;
            if (todayDay < limitDay) {
              m.status = 'AL_DIA';
            } else {
              m.status = 'PENDING';
            }
          } else if (isFuture) {
            m.status = 'FUTURE';
          } else {
            m.status = 'PENDING';
          }
        }
      }

      if (item.year === currentYear && item.monthIdx === currentMonthIdx) {
        overallStatus = (m.status === 'VACANT') ? 'Desocupado' : 'Ocupado';
      }
    });

    properties.push({
      id: rowId, excel_row: i, owner, owner_phone: ownerPhone, name: propName,
      tenant_name: tenantName, tenant_phone: tenantPhone,
      increase_notes: increaseNotes, damage_notes: damageNotesColIdx !== -1 && row[damageNotesColIdx] ? String(row[damageNotesColIdx]).trim() : '',
      duration: duration,
      deposit: deposit,
      start_date: startDate, due_day: dueDay, max_due_day: maxDueDay,
      monthly_rent: monthlyRent, status: overallStatus, payments: paymentsHistory
    });
  }

  return createJsonResponse({
    last_update: new Date().toISOString(),
    properties: properties,
    silvia_ledger: {}
  });
}

function saveAdminPaymentToSheet(params) {
  const sheet = getAdminSheet();
  if (!sheet) return createJsonResponse({ success: false, error: 'No se encontró la hoja de administración' });

  const year = parseInt(params.year, 10);
  const monthIndex = parseInt(params.monthIndex, 10);
  const monthsNames = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
  const targetMonthName = monthsNames[monthIndex];

  // Dynamic header search to find the correct column for payment status
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(5, 1, 1, lastCol).getValues()[0];
  let colIdx = -1;

  for (let c = 0; c < headers.length; c++) {
    const h = String(headers[c]).trim().toUpperCase();
    if (h.includes(targetMonthName) && h.includes(String(year))) {
      colIdx = c + 1;
      break;
    }
  }

  // Fallback to static mapping if not found dynamically
  if (colIdx === -1) {
    const standardYearsMap = { 2023: 16, 2024: 29, 2025: 42, 2026: 55, 2027: 68 };
    const colStart = standardYearsMap[year];
    if (colStart !== undefined) {
      colIdx = colStart + monthIndex;
    }
  }

  if (colIdx === -1) {
    return createJsonResponse({ success: false, error: 'Columna de pago no encontrada para ' + targetMonthName + ' (' + year + ')' });
  }

  const values = sheet.getDataRange().getValues();
  let rowIdx = -1;

  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim() === String(params.propertyId).trim()) { rowIdx = i + 1; break; }
  }
  if (rowIdx === -1 && params.propertyName) {
    const cleanName = String(params.propertyName || '').split('-')[0].replace(/1\.\s*\|/g, '').trim().toLowerCase();
    
    // Find Name Column index dynamically to perform safe approximate lookup
    let nameCol0Idx = 6; // default 0-indexed column 7
    for (let c = 0; c < headers.length; c++) {
      const h = String(headers[c]).trim().toUpperCase();
      if (h.includes('INMUEBLE') || h.includes('INCREMENTOS')) {
        nameCol0Idx = c;
        break;
      }
    }

    for (let i = 0; i < values.length; i++) {
      const cellName = String(values[i][nameCol0Idx] || '').trim().toLowerCase();
      if (cellName && (cellName.includes(cleanName) || cleanName.includes(cellName))) { rowIdx = i + 1; break; }
    }
  }
  if (rowIdx === -1) return createJsonResponse({ success: false, error: 'Propiedad no encontrada' });

  sheet.getRange(rowIdx, colIdx).setValue(params.value);

  // PROPAGATION & CLEARING LOGIC FOR VACANCY STATUS
  try {
    const monthsNames = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
    const yearsList = [2023, 2024, 2025, 2026, 2027];
    const sortedPaymentCols = [];

    yearsList.forEach(y => {
      monthsNames.forEach((mName, mIdx) => {
        for (let c = 0; c < headers.length; c++) {
          const h = String(headers[c]).trim().toUpperCase();
          if (h.includes(mName) && h.includes(String(y))) {
            sortedPaymentCols.push({ colIdx: c + 1, year: y, monthIdx: mIdx });
            break;
          }
        }
      });
    });

    const targetIndex = sortedPaymentCols.findIndex(item => item.colIdx === colIdx);
    if (targetIndex !== -1) {
      const valStr = String(params.value).trim().toUpperCase();
      const numVal = parseFloat(params.value);
      const isPaidOrNew = (!isNaN(numVal) && numVal > 0) || valStr.includes('NUEVO') || valStr.includes('CONTRATO') || valStr === 'PAGADO' || valStr === 'AL DIA' || valStr === 'AL_DIA';
      const isVacant = valStr.includes('DESOCUPAD') || valStr.includes('ENTREGA');

      if (isVacant) {
        // Propagate DESOCUPADO to subsequent cells until we hit a payment or active status
        for (let k = targetIndex + 1; k < sortedPaymentCols.length; k++) {
          const nextCol = sortedPaymentCols[k].colIdx;
          const nextValRaw = sheet.getRange(rowIdx, nextCol).getValue();
          const nextValStr = String(nextValRaw).trim().toUpperCase();
          const nextNum = parseFloat(nextValRaw);
          
          const isNextPaidOrActive = (!isNaN(nextNum) && nextNum > 0) || nextValStr.includes('NUEVO') || nextValStr.includes('CONTRATO') || nextValStr.includes('PREAVISO') || nextValStr.includes('RENOVA');
          
          if (!isNextPaidOrActive) {
            sheet.getRange(rowIdx, nextCol).setValue('DESOCUPADO');
          } else {
            break;
          }
        }
      } else if (isPaidOrNew) {
        // Clear stale DESOCUPADO from subsequent cells until we hit a payment or active status
        for (let k = targetIndex + 1; k < sortedPaymentCols.length; k++) {
          const nextCol = sortedPaymentCols[k].colIdx;
          const nextValRaw = sheet.getRange(rowIdx, nextCol).getValue();
          const nextValStr = String(nextValRaw).trim().toUpperCase();
          
          if (nextValStr.includes('DESOCUPAD') || nextValStr === '' || nextValStr === '-') {
            sheet.getRange(rowIdx, nextCol).setValue('-');
          } else {
            break;
          }
        }
      }
    }
  } catch (err) {
    Logger.log("Error in propagation: " + err.toString());
  }

  return createJsonResponse({ success: true, row: rowIdx, column: colIdx });
}

function saveAdminPropertyToSheet(params) {
  const sheet = getAdminSheet();
  if (!sheet) return createJsonResponse({ success: false, error: 'No se encontró la hoja de administración' });

  // Read headers from row 5
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(5, 1, 1, lastCol).getValues()[0];
  
  // Find column indices (1-based) dynamically
  let ownerCol = -1;
  let ownerPhoneCol = -1;
  let nameCol = -1;
  let tenantCol = -1;
  let tenantPhoneCol = -1;
  let durationCol = -1;
  let depositCol = -1;
  let startDateCol = -1;
  let dueDayCol = -1;
  let maxDueDayCol = -1;
  let rentCol = -1;
  let damageNotesCol = -1;

  for (let c = 0; c < headers.length; c++) {
    const h = String(headers[c]).trim().toUpperCase();
    const colNum = c + 1;
    
    if (h === 'PROPIETARIO') {
      ownerCol = colNum;
    } else if (h === 'INQUILINO') {
      tenantCol = colNum;
    } else if (h.includes('DAÑOS Y REPORTES') || h.includes('DAÑOS') || h.includes('REPORTES')) {
      damageNotesCol = colNum;
    } else if (h.includes('INMUEBLE') || h.includes('INCREMENTOS')) {
      nameCol = colNum;
    } else if (h.includes('CONTRATO')) {
      durationCol = colNum;
    } else if (h.includes('DEPÓSITO') || h.includes('DEPOSITO')) {
      depositCol = colNum;
    } else if (h.includes('FECHA INICIO') || h.includes('FECHA')) {
      startDateCol = colNum;
    } else if (h.includes('DÍA PAGO') || h.includes('DIA PAGO') || h.includes('DÍA DE PAGO')) {
      dueDayCol = colNum;
    } else if (h.includes('LÍMITE PAGO') || h.includes('LIMITE PAGO') || h.includes('LÍMITE DE PAGO')) {
      maxDueDayCol = colNum;
    } else if (h === 'CANON') {
      rentCol = colNum;
    } else if (h === 'CELULAR') {
      // Disambiguate owner vs tenant phone based on position relative to Propietario and Inquilino
      if (ownerCol !== -1 && tenantCol === -1) {
        ownerPhoneCol = colNum;
      } else {
        tenantPhoneCol = colNum;
      }
    }
  }

  // Fallbacks if not found (defaulting to the expected indices)
  if (damageNotesCol === -1) damageNotesCol = 4;
  if (ownerCol === -1) ownerCol = 5;
  if (ownerPhoneCol === -1) ownerPhoneCol = 6;
  if (nameCol === -1) nameCol = 7;
  if (tenantCol === -1) tenantCol = 8;
  if (tenantPhoneCol === -1) tenantPhoneCol = 9;
  if (durationCol === -1) durationCol = 10;
  if (depositCol === -1) depositCol = 11;
  if (startDateCol === -1) startDateCol = 12;
  if (dueDayCol === -1) dueDayCol = 13;
  if (maxDueDayCol === -1) maxDueDayCol = 14;
  if (rentCol === -1) rentCol = 15;

  const values = sheet.getDataRange().getValues();
  let rowIdx = -1;

  const isNew = params.isNew === true || params.isNew === 'true';

  if (isNew) {
    let maxId = 0;
    let maxItem = 0;
    for (let i = 5; i < values.length; i++) {
      const idVal = parseFloat(values[i][0]);
      if (!isNaN(idVal) && idVal > maxId) maxId = idVal;
      const itemVal = parseFloat(values[i][1]);
      if (!isNaN(itemVal) && itemVal > maxItem) maxItem = itemVal;
    }
    const newId = maxId + 1;
    const newItem = maxItem + 1;

    const totalCols = sheet.getLastColumn() || 81;
    const newRowValues = [];
    for (let c = 0; c < totalCols; c++) {
      newRowValues.push('');
    }

    newRowValues[0] = newId;
    newRowValues[1] = newItem;
    newRowValues[2] = newId;
    newRowValues[3] = newItem;
    newRowValues[4] = '';
    if (damageNotesCol !== -1) newRowValues[damageNotesCol - 1] = params.damage_notes || '';
    if (ownerCol !== -1) newRowValues[ownerCol - 1] = params.owner || '';
    if (ownerPhoneCol !== -1) newRowValues[ownerPhoneCol - 1] = params.owner_phone || '';

    let rawNameVal = params.name || '';
    if (params.increase_notes) {
      rawNameVal += "  " + params.increase_notes;
    }
    if (nameCol !== -1) newRowValues[nameCol - 1] = rawNameVal;

    if (tenantCol !== -1) newRowValues[tenantCol - 1] = params.tenant_name || '';
    if (tenantPhoneCol !== -1) newRowValues[tenantPhoneCol - 1] = params.tenant_phone || '';
    if (durationCol !== -1) newRowValues[durationCol - 1] = params.duration || '';
    if (depositCol !== -1) newRowValues[depositCol - 1] = params.deposit || '';
    if (startDateCol !== -1) newRowValues[startDateCol - 1] = params.start_date || '';
    if (dueDayCol !== -1) newRowValues[dueDayCol - 1] = params.due_day !== undefined ? Number(params.due_day) : 5;
    if (maxDueDayCol !== -1) newRowValues[maxDueDayCol - 1] = params.max_due_day !== undefined ? Number(params.max_due_day) : 10;
    if (rentCol !== -1) newRowValues[rentCol - 1] = params.monthly_rent !== undefined ? Number(params.monthly_rent) : 0;

    for (let c = 17; c < totalCols; c++) {
      const headerVal = String(values[4][c] || '').trim();
      if (headerVal && headerVal !== 'None' && headerVal !== '') {
        newRowValues[c] = 'DESOCUPADO';
      } else {
        newRowValues[c] = '';
      }
    }

    rowIdx = sheet.getLastRow() + 1;
    sheet.getRange(rowIdx, 1, 1, totalCols).setValues([newRowValues]);
    return createJsonResponse({ success: true, row: rowIdx, propertyId: newId });
  }

  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim() === String(params.propertyId).trim()) { rowIdx = i + 1; break; }
  }
  if (rowIdx === -1 && params.propertyNameOld) {
    const cleanName = String(params.propertyNameOld || '').split('-')[0].replace(/1\.\s*\|/g, '').trim().toLowerCase();
    const nameCol0Idx = nameCol - 1;
    for (let i = 0; i < values.length; i++) {
      const cellName = String(values[i][nameCol0Idx] || '').trim().toLowerCase();
      if (cellName && (cellName.includes(cleanName) || cleanName.includes(cellName))) { rowIdx = i + 1; break; }
    }
  }
  if (rowIdx === -1) return createJsonResponse({ success: false, error: 'Propiedad no encontrada' });

  if (params.damage_notes !== undefined) sheet.getRange(rowIdx, damageNotesCol).setValue(params.damage_notes);
  if (params.owner !== undefined) sheet.getRange(rowIdx, ownerCol).setValue(params.owner);
  if (params.owner_phone !== undefined) sheet.getRange(rowIdx, ownerPhoneCol).setValue(params.owner_phone);
  
  if (params.name !== undefined) {
    var rawNameVal = params.name;
    if (params.increase_notes) {
      rawNameVal += "  " + params.increase_notes;
    }
    sheet.getRange(rowIdx, nameCol).setValue(rawNameVal);
  }
  
  if (params.tenant_name !== undefined) sheet.getRange(rowIdx, tenantCol).setValue(params.tenant_name);
  if (params.tenant_phone !== undefined) sheet.getRange(rowIdx, tenantPhoneCol).setValue(params.tenant_phone);
  
  if (params.duration !== undefined) sheet.getRange(rowIdx, durationCol).setValue(params.duration);
  if (params.deposit !== undefined) sheet.getRange(rowIdx, depositCol).setValue(params.deposit);
  if (params.start_date !== undefined) sheet.getRange(rowIdx, startDateCol).setValue(params.start_date);
  
  if (params.due_day !== undefined) sheet.getRange(rowIdx, dueDayCol).setValue(Number(params.due_day));
  if (params.max_due_day !== undefined) sheet.getRange(rowIdx, maxDueDayCol).setValue(Number(params.max_due_day));
  if (params.monthly_rent !== undefined) sheet.getRange(rowIdx, rentCol).setValue(Number(params.monthly_rent));

  return createJsonResponse({ success: true, row: rowIdx });
}


// ─────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────
function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function _formatDate(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return val.getFullYear() + '-' +
      String(val.getMonth() + 1).padStart(2, '0') + '-' +
      String(val.getDate()).padStart(2, '0');
  }
  return String(val).split(' ')[0];
}

function _parseNum(val) {
  if (val === null || val === undefined || val === '' || val === '-') return 0;
  if (typeof val === 'number') return val;
  const cleaned = String(val).replace(/[$\.]/g, '').replace(',', '').trim();
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : parsed;
}

function _getMonthStatus(val, year, monthIdx, startDateStr, monthlyRent, dueDay) {
  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonthIdx = today.getMonth(); // 0-based: 0 = Enero, 1 = Febrero...
  if (val === null || val === undefined || val === '') val = '-';
  const valStr = String(val).trim().toUpperCase();

  if (valStr.includes('DESOCUPAD'))         return { status: 'VACANT', value: valStr };
  if (valStr.includes('PREAVISO'))          return { status: 'PREAVISO', value: valStr };
  if (valStr.includes('NUEVO') || valStr.includes('CONTRATO NUEVO')) return { status: 'NEW_CONTRACT', value: valStr };
  if (valStr.includes('NO RENOVARA'))       return { status: 'NO_RENEW', value: valStr };
  if (valStr.includes('ENTREGA'))           return { status: 'DELIVERY', value: valStr };
  if (valStr.includes('PENDIENTE'))          return { status: 'PENDING', value: 'Pendiente' };

  const numVal = _parseNum(val);
  if (numVal > 0) return { status: 'PAID', value: numVal };

  if (year > currentYear || (year === currentYear && monthIdx > currentMonthIdx)) {
    return { status: 'FUTURE', value: valStr };
  }

  // Si es el mes actual pero aún no se llega al día de cobro
  if (year === currentYear && monthIdx === currentMonthIdx) {
    const todayDay = today.getDate();
    const limitDay = (dueDay && dueDay > 0) ? dueDay : 1;
    if (todayDay < limitDay) {
      return { status: 'AL_DIA', value: valStr };
    }
  }

  if (startDateStr) {
    try {
      const parts = String(startDateStr).split('-');
      if (parts.length >= 2) {
        const startYear = parseInt(parts[0], 10);
        const startMonth = parseInt(parts[1], 10);
        if (startYear > year || (startYear === year && startMonth > (monthIdx + 1))) {
          return { status: 'UNSTARTED', value: valStr };
        }
      }
    } catch (e) {}
  }

  return { status: 'PENDING', value: valStr };
}

// ─────────────────────────────────────────────────────────────
// ENVIAR FORMULARIO DE ADMINISTRACIÓN WEB A SHEET Y CORREO
// ─────────────────────────────────────────────────────────────
function submitAdminForm(params) {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName('Solicitudes_Admin');
  
  const headers = [
    'Fecha', 'Nombre', 'WhatsApp', 'Tipo Inmueble', 'Barrio', 
    'Canon Estimado', 'Estado Inmueble', 'Necesidad', 'Comentarios'
  ];
  
  if (!sheet) {
    sheet = ss.insertSheet('Solicitudes_Admin');
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  
  const fecha = new Date();
  const rowData = [
    fecha,
    params.nombre || '',
    params.whatsapp || '',
    params.tipo || '',
    params.barrio || '',
    params.canon || '',
    params.estado || '',
    params.necesidad || '',
    params.comentarios || ''
  ];
  
  sheet.appendRow(rowData);
  
  // Enviar correo electrónico
  try {
    const emailDestino = 'icdesaladenegocios@gmail.com';
    const asunto = '🏠 Nueva Solicitud de Administración - ' + (params.nombre || 'Web');
    const cuerpoHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #d4a84b; padding: 20px; border-radius: 8px;">
        <h2 style="color: #d4a84b; border-bottom: 2px solid #d4a84b; padding-bottom: 10px;">Nueva Solicitud de Administración</h2>
        <p>Se ha recibido una nueva solicitud desde el sitio web:</p>
        <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
          <tr style="background-color: #f9f9f9;"><td style="padding: 8px; font-weight: bold; width: 40%;">Nombre:</td><td style="padding: 8px;">${params.nombre || ''}</td></tr>
          <tr><td style="padding: 8px; font-weight: bold;">WhatsApp:</td><td style="padding: 8px;">${params.whatsapp || ''}</td></tr>
          <tr style="background-color: #f9f9f9;"><td style="padding: 8px; font-weight: bold;">Tipo de Inmueble:</td><td style="padding: 8px;">${params.tipo || ''}</td></tr>
          <tr><td style="padding: 8px; font-weight: bold;">Barrio o Zona:</td><td style="padding: 8px;">${params.barrio || ''}</td></tr>
          <tr style="background-color: #f9f9f9;"><td style="padding: 8px; font-weight: bold;">Canon Estimado:</td><td style="padding: 8px;">$${params.canon || ''}</td></tr>
          <tr><td style="padding: 8px; font-weight: bold;">Estado del Inmueble:</td><td style="padding: 8px;">${params.estado || ''}</td></tr>
          <tr style="background-color: #f9f9f9;"><td style="padding: 8px; font-weight: bold;">Necesidad Principal:</td><td style="padding: 8px;">${params.necesidad || ''}</td></tr>
          <tr><td style="padding: 8px; font-weight: bold; vertical-align: top;">Comentarios:</td><td style="padding: 8px;">${params.comentarios || ''}</td></tr>
        </table>
        <div style="margin-top: 20px; text-align: center;">
          <a href="https://wa.me/${String(params.whatsapp || '').replace(/\D/g, '')}" style="background-color: #25D366; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">
            💬 Chatear por WhatsApp
          </a>
        </div>
      </div>
    `;
    
    MailApp.sendEmail({
      to: emailDestino,
      subject: asunto,
      htmlBody: cuerpoHtml
    });
  } catch (err) {
    Logger.log('Error al enviar correo: ' + err.toString());
  }
  
  return createJsonResponse({ success: true });
}

/**
 * ═════════════════════════════════════════════════════════════════
 * REVISIÓN Y DESPACHO AUTOMÁTICO DE ALERTAS PUSH EN LA NUBE (24/7)
 * Ejecuta este método desde un activador por tiempo (Time-driven Trigger)
 * en Apps Script (cada hora o diariamente a primera hora).
 * ═════════════════════════════════════════════════════════════════
 */
function ejecutarRevisionAlertasCronCloud() {
  const now = new Date();
  const currentDate = now.getDate();

  // 1. REVISAR CITAS (30 min antes)
  try {
    const citas = getCitas();
    if (Array.isArray(citas)) {
      citas.forEach(cita => {
        if (!cita.fecha || !cita.hora) return;
        if (String(cita.estado || '').toLowerCase() === 'cancelada') return;

        const [y, m, d] = cita.fecha.split('-').map(Number);
        const [hh, mm] = cita.hora.split(':').map(Number);
        if (!y || !m || !d || isNaN(hh) || isNaN(mm)) return;

        const citaDate = new Date(y, m - 1, d, hh, mm);
        const diffMins = Math.round((citaDate.getTime() - now.getTime()) / 60000);

        if (diffMins >= 15 && diffMins <= 45) {
          enviarWebPushNotificacion(
            '📅 Confirmar Cita (en 30 min)',
            'Debes confirmar la cita de las ' + cita.hora + ' con ' + (cita.cliente || 'Cliente') + ' (' + (cita.codigo || '') + ')'
          );
        }
      });
    }
  } catch(e) {
    Logger.log("Error revisando citas en cron: " + e);
  }

  // 2. REVISAR ARRIENDOS Y PREAVISOS
  try {
    const adminData = getAdminData();
    if (adminData && Array.isArray(adminData.properties)) {
      adminData.properties.forEach(p => {
        if (p.status !== 'Ocupado') return;
        const propName = p.name || 'Inmueble';
        const inquilino = p.tenant_name || 'Inquilino';

        // --- A. Cobro de arriendo ---
        if (p.due_day) {
          const dueDay = Math.round(p.due_day);
          const tomorrow = new Date(now);
          tomorrow.setDate(tomorrow.getDate() + 1);

          if (tomorrow.getDate() === dueDay) {
            enviarWebPushNotificacion(
              '💰 Mañana Vence Cobro de Arriendo',
              'Mañana vence el plazo para cobrar el arriendo de ' + propName + ' (' + inquilino + ')'
            );
          }
          if (currentDate === dueDay) {
            enviarWebPushNotificacion(
              '💰 Hoy Vence Cobro de Arriendo',
              'Hoy es el día de cobro de arriendo de ' + propName + ' (' + inquilino + ')'
            );
          }
        }

        // --- B. Preaviso de contrato ---
        const startDateStr = p.start_date;
        const durationMonths = parseInt(p.contract_duration_months, 10) || 12;
        if (startDateStr) {
          const endDateStr = calculateAdminEndDate(startDateStr, durationMonths);
          if (endDateStr) {
            const [endY, endM, endD] = endDateStr.split('-').map(Number);
            const endDate = new Date(endY, endM - 1, endD);
            const diffDays = Math.ceil((endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

            if (diffDays >= 28 && diffDays <= 32) {
              enviarWebPushNotificacion(
                '💼 Preaviso de Contrato (Faltan 30 días)',
                'Faltan 30 días para vencer el contrato de ' + inquilino + ' en ' + propName + '. Preparar preaviso o renovación.'
              );
            }
            if (diffDays === 1) {
              enviarWebPushNotificacion(
                '💼 Mañana Vence Contrato de Arriendo',
                'Mañana finaliza el contrato de arriendo de ' + inquilino + ' en ' + propName + '.'
              );
            }
          }
        }
      });
    }
  } catch(e) {
    Logger.log("Error revisando arriendos en cron: " + e);
  }
}

/**
 * Función para instalar o renovar el activador automático cada 5 minutos en Google Apps Script.
 * Ejecútala una sola vez desde el editor de Google Apps Script.
 */
function crearActivadorAutomaticoNube() {
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'ejecutarRevisionAlertasCronCloud') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('ejecutarRevisionAlertasCronCloud')
    .timeBased()
    .everyMinutes(5)
    .create();
  Logger.log('🟢 Activador automático de 5 minutos creado con éxito en Google Apps Script.');
}
