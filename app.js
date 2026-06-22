/* ═══════════════════════════════════════════════════════════
   EducarIA · app.js
   Frontend estático — Google Apps Script (GAS) backend
   Comunicación: fetch GET con URLSearchParams (modo no-cors safe)
════════════════════════════════════════════════════════════ */

const API_URL = "PEGAR_AQUI_LA_URL_DE_APPS_SCRIPT";

/* ── REFERENCIAS AL DOM ───────────────────────────────── */
const el = {
  // Pantallas
  pantallaLogin:      document.getElementById("pantalla-login"),
  areaPrincipal:      document.getElementById("area-principal"),

  // Login
  loginCorreo:        document.getElementById("login-correo"),
  loginPin:           document.getElementById("login-pin"),
  btnIngresar:        document.getElementById("btn-ingresar"),
  loginMensajeError:  document.getElementById("login-mensaje-error"),
  loginMensajeCarga:  document.getElementById("login-mensaje-carga"),

  // Topbar
  topbarSaludo:       document.getElementById("topbar-saludo"),
  btnCerrarSesion:    document.getElementById("btn-cerrar-sesion"),

  // Formulario
  campoTipo:          document.getElementById("campo-tipo-solicitud"),
  campoTitulo:        document.getElementById("campo-titulo"),
  campoDescripcion:   document.getElementById("campo-descripcion"),
  campoPrioridad:     document.getElementById("campo-prioridad"),
  btnEnviar:          document.getElementById("btn-enviar-solicitud"),
  btnLimpiar:         document.getElementById("btn-limpiar-formulario"),
  formMensajeError:   document.getElementById("form-mensaje-error"),
  formMensajeCarga:   document.getElementById("form-mensaje-carga"),
  formMensajeExito:   document.getElementById("form-mensaje-exito"),

  // Tabla
  btnActualizar:      document.getElementById("btn-actualizar"),
  btnImprimir:        document.getElementById("btn-imprimir"),
  tablaContenedor:    document.getElementById("tabla-contenedor"),
  tablaCuerpo:        document.getElementById("tabla-cuerpo"),
  tablaMensajeCarga:  document.getElementById("tabla-mensaje-carga"),
  tablaMensajeError:  document.getElementById("tabla-mensaje-error"),
  tablaMensajeVacia:  document.getElementById("tabla-mensaje-vacia"),

  // Pie
  pieAnio:            document.getElementById("pie-anio"),
};


/* ── UTILIDADES DE UI ─────────────────────────────────── */

/**
 * Muestra u oculta un elemento usando el atributo hidden.
 * @param {HTMLElement} elemento
 * @param {boolean} visible
 */
function mostrar(elemento, visible) {
  if (!elemento) return;
  if (visible) {
    elemento.removeAttribute("hidden");
  } else {
    elemento.setAttribute("hidden", "");
  }
}

/**
 * Muestra un mensaje en un contenedor y lo oculta tras un tiempo opcional.
 * @param {HTMLElement} contenedor
 * @param {string} texto
 * @param {number|null} duracionMs  null = no se oculta automáticamente
 */
function mostrarMensaje(contenedor, texto, duracionMs = null) {
  if (!contenedor) return;
  contenedor.textContent = texto;
  mostrar(contenedor, true);
  if (duracionMs) {
    setTimeout(() => mostrar(contenedor, false), duracionMs);
  }
}

/** Oculta todos los mensajes de un conjunto de elementos */
function ocultarMensajes(...contenedores) {
  contenedores.forEach(c => mostrar(c, false));
}

/** Habilita o deshabilita un botón */
function setBtnEstado(btn, habilitado) {
  if (!btn) return;
  btn.disabled = !habilitado;
}

/** Genera un ID único de solicitud: SOL-YYYYMMDD-XXXX */
function generarIdSolicitud() {
  const hoy   = new Date();
  const fecha = hoy.toISOString().slice(0, 10).replace(/-/g, "");
  const rand  = Math.floor(1000 + Math.random() * 9000);
  return `SOL-${fecha}-${rand}`;
}

/** Formatea una fecha ISO a DD/MM/YYYY HH:MM */
function formatearFecha(isoString) {
  if (!isoString) return "—";
  const d = new Date(isoString);
  if (isNaN(d)) return isoString;
  const pad = n => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}


/* ── SESIÓN (sessionStorage) ──────────────────────────── */

function guardarSesion(usuario) {
  sessionStorage.setItem("educaria_usuario", JSON.stringify(usuario));
}

function obtenerSesion() {
  const raw = sessionStorage.getItem("educaria_usuario");
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function borrarSesion() {
  sessionStorage.removeItem("educaria_usuario");
}


/* ── NAVEGACIÓN ENTRE PANTALLAS ───────────────────────── */

function irALogin() {
  mostrar(el.pantallaLogin,  true);
  mostrar(el.areaPrincipal,  false);
  el.areaPrincipal.setAttribute("aria-hidden", "true");

  // Limpiar campos de login
  el.loginCorreo.value = "";
  el.loginPin.value    = "";
  ocultarMensajes(el.loginMensajeError, el.loginMensajeCarga);
  el.loginCorreo.focus();
}

function irAPortal(usuario) {
  mostrar(el.pantallaLogin,  false);
  mostrar(el.areaPrincipal,  true);
  el.areaPrincipal.removeAttribute("aria-hidden");

  el.topbarSaludo.textContent = `Bienvenido/a, ${usuario.nombre}`;
  el.pieAnio.textContent      = new Date().getFullYear();

  limpiarFormulario();
  cargarSolicitudes();
}


/* ── COMUNICACIÓN CON APPS SCRIPT ─────────────────────── */

/**
 * Realiza una petición GET al backend GAS usando URLSearchParams.
 * Google Apps Script requiere GET para solicitudes sin preflight (CORS simple).
 * @param {Object} params  Parámetros clave-valor
 * @returns {Promise<Object>} Respuesta JSON del backend
 */
async function llamarAPI(params) {
  const url = new URL(API_URL);
  Object.entries(params).forEach(([k, v]) => url.searchParams.append(k, v));

  const respuesta = await fetch(url.toString(), {
    method:  "GET",
    headers: { "Content-Type": "application/json" },
  });

  if (!respuesta.ok) {
    throw new Error(`Error de red: ${respuesta.status} ${respuesta.statusText}`);
  }

  const datos = await respuesta.json();
  return datos;
}


/* ── LOGIN ────────────────────────────────────────────── */

async function manejarLogin() {
  const correo = el.loginCorreo.value.trim();
  const pin    = el.loginPin.value.trim();

  ocultarMensajes(el.loginMensajeError, el.loginMensajeCarga);

  // Validación local previa
  if (!correo || !pin) {
    mostrarMensaje(el.loginMensajeError, "Ingresa tu correo y PIN para continuar.");
    return;
  }

  const regexCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!regexCorreo.test(correo)) {
    mostrarMensaje(el.loginMensajeError, "El formato del correo no es válido.");
    return;
  }

  // Estado de carga
  setBtnEstado(el.btnIngresar, false);
  mostrar(el.loginMensajeCarga, true);

  try {
    const datos = await llamarAPI({
      accion: "login",
      correo,
      pin,
    });

    if (datos.exito && datos.usuario) {
      guardarSesion(datos.usuario);
      irAPortal(datos.usuario);
    } else {
      mostrarMensaje(
        el.loginMensajeError,
        datos.mensaje || "Correo o PIN incorrectos. Verifica tus datos."
      );
    }
  } catch (error) {
    console.error("[EducarIA] Error en login:", error);
    mostrarMensaje(
      el.loginMensajeError,
      "No se pudo conectar con el servidor. Intenta de nuevo."
    );
  } finally {
    mostrar(el.loginMensajeCarga, false);
    setBtnEstado(el.btnIngresar, true);
  }
}


/* ── CERRAR SESIÓN ────────────────────────────────────── */

function manejarCerrarSesion() {
  borrarSesion();
  irALogin();
}


/* ── FORMULARIO DE SOLICITUD ──────────────────────────── */

function limpiarFormulario() {
  el.campoTipo.value         = "";
  el.campoTitulo.value       = "";
  el.campoDescripcion.value  = "";
  el.campoPrioridad.value    = "";
  ocultarMensajes(el.formMensajeError, el.formMensajeCarga, el.formMensajeExito);
}

function validarFormulario() {
  const tipo        = el.campoTipo.value.trim();
  const titulo      = el.campoTitulo.value.trim();
  const descripcion = el.campoDescripcion.value.trim();
  const prioridad   = el.campoPrioridad.value.trim();

  if (!tipo)        { mostrarMensaje(el.formMensajeError, "Selecciona el tipo de solicitud.");  return false; }
  if (!titulo)      { mostrarMensaje(el.formMensajeError, "El título no puede estar vacío.");   return false; }
  if (titulo.length > 120) { mostrarMensaje(el.formMensajeError, "El título no debe superar 120 caracteres."); return false; }
  if (!descripcion) { mostrarMensaje(el.formMensajeError, "Escribe una descripción detallada."); return false; }
  if (!prioridad)   { mostrarMensaje(el.formMensajeError, "Selecciona la prioridad.");          return false; }

  return true;
}

async function manejarEnviarSolicitud() {
  ocultarMensajes(el.formMensajeError, el.formMensajeCarga, el.formMensajeExito);

  if (!validarFormulario()) return;

  const usuario = obtenerSesion();
  if (!usuario) {
    mostrarMensaje(el.formMensajeError, "Tu sesión expiró. Vuelve a iniciar sesión.");
    irALogin();
    return;
  }

  const idSolicitud   = generarIdSolicitud();
  const fechaRegistro = new Date().toISOString();

  setBtnEstado(el.btnEnviar, false);
  mostrar(el.formMensajeCarga, true);

  try {
    const datos = await llamarAPI({
      accion:        "crearSolicitud",
      idSolicitud,
      fechaRegistro,
      idUsuario:     usuario.idUsuario,
      solicitante:   usuario.nombre,
      correo:        usuario.correo,
      tipoSolicitud: el.campoTipo.value.trim(),
      titulo:        el.campoTitulo.value.trim(),
      descripcion:   el.campoDescripcion.value.trim(),
      prioridad:     el.campoPrioridad.value.trim(),
      estado:        "Pendiente",
    });

    if (datos.exito) {
      limpiarFormulario();
      mostrarMensaje(
        el.formMensajeExito,
        `Solicitud ${idSolicitud} registrada correctamente.`,
        6000
      );
      // Refrescar tabla automáticamente
      await cargarSolicitudes();
    } else {
      mostrarMensaje(
        el.formMensajeError,
        datos.mensaje || "No se pudo guardar la solicitud. Intenta de nuevo."
      );
    }
  } catch (error) {
    console.error("[EducarIA] Error al enviar solicitud:", error);
    mostrarMensaje(
      el.formMensajeError,
      "Error de conexión. Verifica tu red e intenta de nuevo."
    );
  } finally {
    mostrar(el.formMensajeCarga, false);
    setBtnEstado(el.btnEnviar, true);
  }
}


/* ── TABLA DE SOLICITUDES ─────────────────────────────── */

async function cargarSolicitudes() {
  const usuario = obtenerSesion();
  if (!usuario) return;

  ocultarMensajes(el.tablaMensajeError, el.tablaMensajeVacia);
  mostrar(el.tablaContenedor,   false);
  mostrar(el.tablaMensajeCarga, true);
  setBtnEstado(el.btnActualizar, false);

  try {
    const datos = await llamarAPI({
      accion:    "listarSolicitudes",
      idUsuario: usuario.idUsuario,
    });

    if (!datos.exito) {
      mostrarMensaje(
        el.tablaMensajeError,
        datos.mensaje || "No se pudieron cargar las solicitudes."
      );
      return;
    }

    const lista = datos.solicitudes || [];

    if (lista.length === 0) {
      mostrar(el.tablaMensajeVacia, true);
    } else {
      construirTabla(lista);
      mostrar(el.tablaContenedor, true);
    }
  } catch (error) {
    console.error("[EducarIA] Error al cargar solicitudes:", error);
    mostrarMensaje(
      el.tablaMensajeError,
      "Error de conexión al cargar las solicitudes."
    );
  } finally {
    mostrar(el.tablaMensajeCarga, false);
    setBtnEstado(el.btnActualizar, true);
  }
}

/**
 * Construye las filas de la tabla con los datos recibidos.
 * Inyecta atributos data-label para el diseño responsive en móvil.
 * @param {Array<Object>} lista  Array de objetos solicitud del backend
 */
function construirTabla(lista) {
  el.tablaCuerpo.innerHTML = "";

  // Encabezados para responsive (data-label en <td>)
  const etiquetas = ["ID", "Fecha", "Tipo", "Título", "Prioridad", "Estado"];

  lista.forEach(sol => {
    const fila = document.createElement("tr");

    const celdas = [
      { valor: sol.idSolicitud   || "—",                etiqueta: etiquetas[0] },
      { valor: formatearFecha(sol.fechaRegistro),        etiqueta: etiquetas[1] },
      { valor: sol.tipoSolicitud || "—",                etiqueta: etiquetas[2] },
      { valor: sol.titulo        || "—",                etiqueta: etiquetas[3] },
      { valor: null, esPrioridad: true, prioridad: sol.prioridad || "", etiqueta: etiquetas[4] },
      { valor: null, esEstado: true,    estado: sol.estado || "Pendiente",      etiqueta: etiquetas[5] },
    ];

    celdas.forEach(celda => {
      const td = document.createElement("td");
      td.setAttribute("data-label", celda.etiqueta);

      if (celda.esPrioridad) {
        const badge = document.createElement("span");
        badge.className = `badge-prioridad badge-prioridad--${celda.prioridad}`;
        badge.textContent = celda.prioridad || "—";
        td.appendChild(badge);
      } else if (celda.esEstado) {
        const badge = document.createElement("span");
        badge.className = "badge-estado";
        badge.textContent = celda.estado;
        td.appendChild(badge);
      } else {
        td.textContent = celda.valor;
      }

      fila.appendChild(td);
    });

    el.tablaCuerpo.appendChild(fila);
  });
}


/* ── IMPRIMIR / GUARDAR PDF ───────────────────────────── */

function manejarImprimir() {
  window.print();
}


/* ── INICIALIZACIÓN ───────────────────────────────────── */

function inicializar() {
  // Año en el pie de página (siempre visible)
  if (el.pieAnio) el.pieAnio.textContent = new Date().getFullYear();

  // Verificar si ya hay sesión activa al recargar la página
  const sesionActiva = obtenerSesion();
  if (sesionActiva) {
    irAPortal(sesionActiva);
  } else {
    irALogin();
  }

  // ── Eventos ──────────────────────────────────────────

  // Login: botón y tecla Enter
  el.btnIngresar.addEventListener("click", manejarLogin);

  el.loginCorreo.addEventListener("keydown", (e) => {
    if (e.key === "Enter") el.loginPin.focus();
  });

  el.loginPin.addEventListener("keydown", (e) => {
    if (e.key === "Enter") manejarLogin();
  });

  // Cerrar sesión
  el.btnCerrarSesion.addEventListener("click", manejarCerrarSesion);

  // Formulario
  el.btnEnviar.addEventListener("click", manejarEnviarSolicitud);
  el.btnLimpiar.addEventListener("click", limpiarFormulario);

  // Ocultar mensaje de error del formulario al escribir en cualquier campo
  [el.campoTipo, el.campoTitulo, el.campoDescripcion, el.campoPrioridad].forEach(campo => {
    campo.addEventListener("input",  () => mostrar(el.formMensajeError, false));
    campo.addEventListener("change", () => mostrar(el.formMensajeError, false));
  });

  // Tabla
  el.btnActualizar.addEventListener("click", cargarSolicitudes);
  el.btnImprimir.addEventListener("click", manejarImprimir);
}

// Ejecutar cuando el DOM esté listo
document.addEventListener("DOMContentLoaded", inicializar);
