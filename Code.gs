/* ═══════════════════════════════════════════════════════════
   EducarIA · Code.gs
   Backend Google Apps Script — Portal de Solicitudes Internas
   Vinculado a: Base_Datos_Portal_Solicitudes (Google Sheets)
════════════════════════════════════════════════════════════ */

const SPREADSHEET_ID = "PEGAR_AQUI_EL_ID_DE_GOOGLE_SHEETS";

/* ── NOMBRES DE HOJA (deben coincidir exactamente con el Excel) */
const HOJA_USUARIOS     = "Usuarios";
const HOJA_SOLICITUDES  = "Solicitudes";

/* ── COLUMNAS · USUARIOS (orden del Excel)
   A=idUsuario  B=nombre  C=correo  D=pin  E=estado            */
const COL_U = { idUsuario: 1, nombre: 2, correo: 3, pin: 4, estado: 5 };

/* ── COLUMNAS · SOLICITUDES (orden del Excel)
   A=idSolicitud  B=fechaRegistro  C=idUsuario  D=solicitante
   E=correo  F=tipoSolicitud  G=titulo  H=descripcion
   I=prioridad  J=estado                                        */
const COL_S = {
  idSolicitud:   1,
  fechaRegistro: 2,
  idUsuario:     3,
  solicitante:   4,
  correo:        5,
  tipoSolicitud: 6,
  titulo:        7,
  descripcion:   8,
  prioridad:     9,
  estado:        10
};


/* ═══════════════════════════════════════════════════════════
   UTILIDADES
════════════════════════════════════════════════════════════ */

/** Devuelve el Spreadsheet por ID. Lanza error si no se puede abrir. */
function obtenerSpreadsheet() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

/** Construye una respuesta JSON con CORS habilitado para GitHub Pages. */
function respuestaJSON(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Respuesta de éxito estándar. */
function ok(datos, mensaje) {
  const res = { exito: true };
  if (mensaje !== undefined) res.mensaje = mensaje;
  if (datos   !== undefined) res.datos   = datos;
  return respuestaJSON(res);
}

/** Respuesta de error estándar. */
function error(mensaje) {
  return respuestaJSON({ exito: false, mensaje: mensaje || "Error desconocido." });
}

/** Limpia y normaliza un string (trim + toLowerCase para comparaciones). */
function limpiar(v) {
  return (v || "").toString().trim();
}

/** Genera un ID de solicitud: SOL-YYYYMMDD-XXXX */
function generarIdSolicitud() {
  var ahora = new Date();
  var fecha = Utilities.formatDate(ahora, Session.getScriptTimeZone(), "yyyyMMdd");
  var rand  = Math.floor(1000 + Math.random() * 9000);
  return "SOL-" + fecha + "-" + rand;
}

/** Devuelve la fecha y hora actual en formato ISO 8601. */
function fechaActualISO() {
  return new Date().toISOString();
}


/* ═══════════════════════════════════════════════════════════
   VALIDAR ESTRUCTURA (solo verifica acceso, no crea nada)
════════════════════════════════════════════════════════════ */

/**
 * Comprueba que las hojas existen y tienen al menos la fila de encabezados.
 * No crea hojas ni encabezados — el Excel ya los contiene.
 * Devuelve { ok: true } o lanza un error descriptivo.
 */
function validarEstructura() {
  var ss      = obtenerSpreadsheet();
  var hojaU   = ss.getSheetByName(HOJA_USUARIOS);
  var hojaS   = ss.getSheetByName(HOJA_SOLICITUDES);

  if (!hojaU) throw new Error("Hoja '" + HOJA_USUARIOS + "' no encontrada en el Spreadsheet.");
  if (!hojaS) throw new Error("Hoja '" + HOJA_SOLICITUDES + "' no encontrada en el Spreadsheet.");

  if (hojaU.getLastRow() < 1) throw new Error("La hoja Usuarios no tiene encabezados.");
  if (hojaS.getLastRow() < 1) throw new Error("La hoja Solicitudes no tiene encabezados.");

  return { ok: true };
}


/* ═══════════════════════════════════════════════════════════
   LOGIN
════════════════════════════════════════════════════════════ */

/**
 * Busca al usuario por correo + PIN y valida que esté Activo.
 * @param {string} correo
 * @param {string} pin
 * @returns {Object} Resultado { exito, usuario?, mensaje? }
 */
function login(correo, pin) {
  if (!correo || !pin) {
    return { exito: false, mensaje: "Correo y PIN son obligatorios." };
  }

  var ss    = obtenerSpreadsheet();
  var hoja  = ss.getSheetByName(HOJA_USUARIOS);

  if (!hoja) {
    return { exito: false, mensaje: "Hoja Usuarios no disponible." };
  }

  var ultimaFila = hoja.getLastRow();
  if (ultimaFila < 2) {
    return { exito: false, mensaje: "No hay usuarios registrados." };
  }

  // Leer todas las filas de datos (sin encabezado)
  var datos = hoja.getRange(2, 1, ultimaFila - 1, Object.keys(COL_U).length).getValues();

  var correoNorm = limpiar(correo).toLowerCase();
  var pinNorm    = limpiar(pin);

  for (var i = 0; i < datos.length; i++) {
    var fila        = datos[i];
    var correoFila  = limpiar(fila[COL_U.correo - 1]).toLowerCase();
    var pinFila     = limpiar(fila[COL_U.pin    - 1]);
    var estadoFila  = limpiar(fila[COL_U.estado - 1]).toLowerCase();

    if (correoFila === correoNorm && pinFila === pinNorm) {
      if (estadoFila !== "activo") {
        return { exito: false, mensaje: "Tu cuenta no está activa. Contacta al administrador." };
      }
      return {
        exito: true,
        usuario: {
          idUsuario: limpiar(fila[COL_U.idUsuario - 1]),
          nombre:    limpiar(fila[COL_U.nombre    - 1]),
          correo:    limpiar(fila[COL_U.correo    - 1])
        }
      };
    }
  }

  return { exito: false, mensaje: "Correo o PIN incorrectos." };
}


/* ═══════════════════════════════════════════════════════════
   CREAR SOLICITUD
════════════════════════════════════════════════════════════ */

/**
 * Agrega una nueva fila en la hoja Solicitudes.
 * El estado siempre se fija como "Pendiente" en el servidor.
 * @param {Object} p  Parámetros del request (e.parameter)
 * @returns {Object} Resultado { exito, idSolicitud?, mensaje? }
 */
function crearSolicitud(p) {
  var idUsuario     = limpiar(p.idUsuario);
  var solicitante   = limpiar(p.solicitante);
  var correo        = limpiar(p.correo);
  var tipoSolicitud = limpiar(p.tipoSolicitud);
  var titulo        = limpiar(p.titulo);
  var descripcion   = limpiar(p.descripcion);
  var prioridad     = limpiar(p.prioridad);

  // Validaciones mínimas en el servidor
  if (!idUsuario)     return { exito: false, mensaje: "idUsuario es obligatorio."     };
  if (!solicitante)   return { exito: false, mensaje: "solicitante es obligatorio."   };
  if (!correo)        return { exito: false, mensaje: "correo es obligatorio."         };
  if (!tipoSolicitud) return { exito: false, mensaje: "tipoSolicitud es obligatorio." };
  if (!titulo)        return { exito: false, mensaje: "titulo es obligatorio."         };
  if (!descripcion)   return { exito: false, mensaje: "descripcion es obligatoria."   };
  if (!prioridad)     return { exito: false, mensaje: "prioridad es obligatoria."     };

  var ss    = obtenerSpreadsheet();
  var hoja  = ss.getSheetByName(HOJA_SOLICITUDES);

  if (!hoja) {
    return { exito: false, mensaje: "Hoja Solicitudes no disponible." };
  }

  var idSolicitud   = generarIdSolicitud();
  var fechaRegistro = fechaActualISO();
  var estado        = "Pendiente";

  // Fila en el mismo orden que las columnas del Excel
  var nuevaFila = [
    idSolicitud,    // A · idSolicitud
    fechaRegistro,  // B · fechaRegistro
    idUsuario,      // C · idUsuario
    solicitante,    // D · solicitante
    correo,         // E · correo
    tipoSolicitud,  // F · tipoSolicitud
    titulo,         // G · titulo
    descripcion,    // H · descripcion
    prioridad,      // I · prioridad
    estado          // J · estado
  ];

  hoja.appendRow(nuevaFila);

  return { exito: true, idSolicitud: idSolicitud, mensaje: "Solicitud registrada correctamente." };
}


/* ═══════════════════════════════════════════════════════════
   LISTAR SOLICITUDES
════════════════════════════════════════════════════════════ */

/**
 * Devuelve únicamente las solicitudes del usuario autenticado.
 * @param {string} idUsuario
 * @returns {Object} Resultado { exito, solicitudes?, mensaje? }
 */
function listarSolicitudes(idUsuario) {
  idUsuario = limpiar(idUsuario);

  if (!idUsuario) {
    return { exito: false, mensaje: "idUsuario es obligatorio para listar solicitudes." };
  }

  var ss    = obtenerSpreadsheet();
  var hoja  = ss.getSheetByName(HOJA_SOLICITUDES);

  if (!hoja) {
    return { exito: false, mensaje: "Hoja Solicitudes no disponible." };
  }

  var ultimaFila = hoja.getLastRow();

  // Sin datos aún (solo encabezado o vacía)
  if (ultimaFila < 2) {
    return { exito: true, solicitudes: [] };
  }

  var numCols = Object.keys(COL_S).length;
  var datos   = hoja.getRange(2, 1, ultimaFila - 1, numCols).getValues();
  var lista   = [];

  for (var i = 0; i < datos.length; i++) {
    var fila          = datos[i];
    var idUsuarioFila = limpiar(fila[COL_S.idUsuario - 1]);

    if (idUsuarioFila === idUsuario) {
      lista.push({
        idSolicitud:   limpiar(fila[COL_S.idSolicitud   - 1]),
        fechaRegistro: limpiar(fila[COL_S.fechaRegistro - 1]),
        idUsuario:     idUsuarioFila,
        solicitante:   limpiar(fila[COL_S.solicitante   - 1]),
        correo:        limpiar(fila[COL_S.correo        - 1]),
        tipoSolicitud: limpiar(fila[COL_S.tipoSolicitud - 1]),
        titulo:        limpiar(fila[COL_S.titulo        - 1]),
        descripcion:   limpiar(fila[COL_S.descripcion   - 1]),
        prioridad:     limpiar(fila[COL_S.prioridad     - 1]),
        estado:        limpiar(fila[COL_S.estado        - 1])
      });
    }
  }

  // Orden descendente por fecha (más reciente primero)
  lista.sort(function(a, b) {
    return new Date(b.fechaRegistro) - new Date(a.fechaRegistro);
  });

  return { exito: true, solicitudes: lista };
}


/* ═══════════════════════════════════════════════════════════
   doGet — PUNTO DE ENTRADA GET
════════════════════════════════════════════════════════════ */

/**
 * Maneja solicitudes GET desde el frontend (app.js usa solo GET con URLSearchParams).
 * El parámetro "accion" determina la operación a ejecutar.
 */
function doGet(e) {
  try {
    var p      = e.parameter || {};
    var accion = limpiar(p.accion);

    // Prueba de servicio sin parámetros
    if (!accion) {
      var estructura = validarEstructura();
      return respuestaJSON({
        exito:   true,
        servicio: "EducarIA · Portal de Solicitudes",
        estado:   "operativo",
        hojas:    estructura.ok ? "verificadas" : "error"
      });
    }

    if (accion === "login") {
      var resultado = login(limpiar(p.correo), limpiar(p.pin));
      return respuestaJSON(resultado);
    }

    if (accion === "crearSolicitud") {
      var resultado = crearSolicitud(p);
      return respuestaJSON(resultado);
    }

    if (accion === "listarSolicitudes") {
      var resultado = listarSolicitudes(limpiar(p.idUsuario));
      return respuestaJSON(resultado);
    }

    if (accion === "validarEstructura") {
      var resultado = validarEstructura();
      return respuestaJSON({ exito: true, estructura: resultado });
    }

    return error("Acción no reconocida: " + accion);

  } catch (err) {
    return error("Error interno del servidor: " + err.message);
  }
}


/* ═══════════════════════════════════════════════════════════
   doPost — PUNTO DE ENTRADA POST (soporte adicional)
════════════════════════════════════════════════════════════ */

/**
 * Maneja solicitudes POST como alternativa al GET.
 * Lee los parámetros desde e.parameter (formulario URL-encoded).
 */
function doPost(e) {
  try {
    var p      = e.parameter || {};
    var accion = limpiar(p.accion);

    if (!accion) {
      return error("El parámetro 'accion' es obligatorio.");
    }

    if (accion === "login") {
      var resultado = login(limpiar(p.correo), limpiar(p.pin));
      return respuestaJSON(resultado);
    }

    if (accion === "crearSolicitud") {
      var resultado = crearSolicitud(p);
      return respuestaJSON(resultado);
    }

    if (accion === "listarSolicitudes") {
      var resultado = listarSolicitudes(limpiar(p.idUsuario));
      return respuestaJSON(resultado);
    }

    if (accion === "validarEstructura") {
      var resultado = validarEstructura();
      return respuestaJSON({ exito: true, estructura: resultado });
    }

    return error("Acción no reconocida: " + accion);

  } catch (err) {
    return error("Error interno del servidor: " + err.message);
  }
}
