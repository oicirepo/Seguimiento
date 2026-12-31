import { crearApi, CORREO_ANTEL, guardarAdjuntoLocal, leerAdjuntoLocal, blobABase64 } from "./api.js?v=2026-12-31-03";

// ------------------------------------------------------------ categorías
// Mismos colores que la simbología de QGIS.
const CAT = {
  // la etapa dice lo que se está haciendo (Hormigonando); el hito, lo que ya se terminó (Hormigonado)
  proyecto:    { nombre: "En proyecto",             color: "#f6f6f6", grupo: "proyecto" },
  aprobado_e:  { nombre: "P. ejecutivo aprobado",   color: "#7ec8f0", grupo: "proyecto" },
  aprobado_o:  { nombre: "Proyecto aprobado",       color: "#7ec8f0", grupo: "proyecto" },
  hormigonado: { nombre: "Hormigonando",            color: "#d7191c", grupo: "obra" },
  montaje:     { nombre: "Montando",                color: "#f2d024", grupo: "obra" },
  infra:       { nombre: "En infraestructura",      color: "#2e9e44", grupo: "obra" },
  r6:          { nombre: "Recepción en 3 a 6 meses", color: "#f2d024", grupo: "recepcion", recepcion: true },
  r3:          { nombre: "Recepción en menos de 3 meses", color: "#f08a24", grupo: "recepcion", recepcion: true },
  vencida:     { nombre: "Recepción vencida",       color: "#c1272d", grupo: "recepcion", recepcion: true },
  plazo:       { nombre: "Recepción en plazo",      color: "#8fcf98", grupo: "recepcion", recepcion: true },
  sinfecha:    { nombre: "Recepción sin fecha de fin", color: "#bdbdbd", grupo: "recepcion", recepcion: true },
  // capa terminadas: todas las que tienen fin de obra, según la recepción que tengan
  sinrecep:    { nombre: "Terminada, sin provisoria", color: "#c8c8c8", grupo: "cerrada", terminada: true },
  provisoria:  { nombre: "Terminada, con provisoria", color: "#a9a9a9", grupo: "cerrada", terminada: true },
  recibida:    { nombre: "Terminada, con definitiva", color: "#838383", grupo: "cerrada", terminada: true },
  terminada:   { nombre: "Terminada",               color: "#838383", grupo: "cerrada", terminada: true },
  // Mantenimiento: estructuras con recepción definitiva, según cuándo toca la próxima inspección (cada 3 años)
  m_vencida:   { nombre: "Inspección vencida",        color: "#c1272d", grupo: "mant" },
  m_pronto:    { nombre: "Inspección en menos de 6 meses", color: "#f2d024", grupo: "mant" },
  m_aldia:     { nombre: "Al día",                    color: "#2e9e44", grupo: "mant" },
  m_sinfecha:  { nombre: "Sin fecha de RD",           color: "#bdbdbd", grupo: "mant" },
};
// Árbol de capas, igual que en QGIS / QField.
const CAPAS = [
  { id: "obra_e", grupo: "ESTRUCTURAS", nombre: "Estructuras OICI Obra", tipo: "estructura",
    cats: ["proyecto", "aprobado_e", "hormigonado", "montaje", "infra"], on: true },
  { id: "recep", grupo: "ESTRUCTURAS", nombre: "Estructuras OICI Recepciones", tipo: "estructura",
    cats: ["plazo", "r6", "r3", "vencida", "sinfecha"], on: true },
  { id: "term_e", grupo: "ESTRUCTURAS", nombre: "Estructuras OICI (terminadas)", tipo: "estructura",
    cats: ["sinrecep", "provisoria", "recibida"], on: false },
  { id: "obras", grupo: "OBRAS", nombre: "Obras", tipo: "obra",
    cats: ["proyecto", "aprobado_o", "infra", "terminada"], on: true, apagadas: ["terminada"] },
  // solo en Mantenimiento
  { id: "mant", grupo: "MANTENIMIENTO", nombre: "Estructuras en mantenimiento", tipo: "mant", modo: "mant",
    cats: ["m_vencida", "m_pronto", "m_aldia", "m_sinfecha"], on: true },
];
// Las capas del modo en que se está trabajando (Proyectos o Mantenimiento)
const capasDelModo = () => CAPAS.filter((c) => (c.modo || "obra") === S.modo);
// Qué símbolo queda arriba cuando dos se tocan: primero lo que está en obra, después recepciones,
// proyectos y al fondo las terminadas.
const PRIORIDAD = { obra: 3000, recepcion: 2000, proyecto: 1000, cerrada: 0 };
const capaDe = (tipo, cat) => CAPAS.find((c) => c.tipo === tipo && c.cats.includes(cat));

// Formas de QGIS: MÁSTIL triángulo, MONOPOLO círculo, Obras cuadrado, COSITIO asterisco.
function forma(tipo, o) {
  // las de mantenimiento son estructuras: misma forma (mástil o monopolo)
  if (tipo === "obra") return String(o.descripcion || "").toUpperCase() === "COSITIO" ? "asterisco" : "cuadrado";
  return /^M[ÁA]STIL/i.test(o.estructura || "") ? "triangulo" : "circulo";
}
function svgForma(f, relleno, borde, px, grosor = 1.2) {
  const h = px / 2, r = h - grosor;
  let d;
  if (f === "triangulo") d = `<polygon points="${h},${grosor} ${px - grosor},${px - grosor} ${grosor},${px - grosor}"/>`;
  else if (f === "cuadrado") d = `<rect x="${grosor + 1}" y="${grosor + 1}" width="${px - 2 * grosor - 2}" height="${px - 2 * grosor - 2}"/>`;
  else if (f === "asterisco") {
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI / 8) * i - Math.PI / 2, rr = i % 2 ? r * 0.42 : r;
      pts.push(`${(h + rr * Math.cos(a)).toFixed(2)},${(h + rr * Math.sin(a)).toFixed(2)}`);
    }
    d = `<polygon points="${pts.join(" ")}"/>`;
  } else d = `<circle cx="${h}" cy="${h}" r="${r}"/>`;
  return `<svg width="${px}" height="${px}" viewBox="0 0 ${px} ${px}" aria-hidden="true"><g fill="${relleno}" stroke="${borde}" stroke-width="${grosor}" stroke-linejoin="round">${d}</g></svg>`;
}
function simbolo(tipo, o, cat, escala = 1) {
  const c = CAT[cat], f = forma(tipo, o);
  const grande = f === "asterisco";
  const px = Math.round((grande ? 18 : 13) * escala);
  const borde = c.recepcion ? "#e0c200" : c.terminada ? "#1a1a1a" : "#7a7a7a";
  return svgForma(f, c.color, borde, px, c.recepcion ? 1.6 : 1.2);
}

const ESCALERA = {
  estructura: ["proyecto", "aprobado_e", "hormigonado", "montaje", "infra", "recepcion", "recibida"],
  obra: ["proyecto", "aprobado_o", "infra", "terminada"],
};
const NOMBRE_TRAMO = { recepcion: "Esperando recepción" };
// Qué hito completa cada tramo de la barra (por su etapa), para pintar los hechos fuera de orden
const HITO_TRAMO = { aprobado_e: 2, aprobado_o: 2, hormigonado: 3, montaje: 4, infra: 5, recibida: 6 };

// Estructuras terminadas: pueden estar en dos capas a la vez, como en QGIS.
//  - Recepciones: todas las que no tienen la definitiva, según cuánto falta para el vencimiento.
//  - Terminadas: todas, según la recepción que tengan (con o sin fecha de fin).
// Códigos del campo RECEPCIÓN: RD definitiva; PD (rev. pre definitiva) y PR (para recepcionar)
// también se cuentan como definitiva; RP provisoria.
const codRecepcion = (o) => String(o.recepcion ?? "").trim().toUpperCase();
const conDefinitiva = (o) => ["RD", "PD", "PR"].includes(codRecepcion(o)) || (o.etapa || 1) >= 6;
const conProvisoria = (o) => codRecepcion(o) === "RP";
function categoriaRecepcion(o) {
  if (conDefinitiva(o)) return null;
  const d = o.dias_para_recepcion;
  if (d == null) return "sinfecha"; // sin fecha de fin no se puede calcular el vencimiento
  return d < 0 ? "vencida" : d < 90 ? "r3" : d < 180 ? "r6" : "plazo";
}
function categoriaTerminada(o) {
  if (conDefinitiva(o)) return "recibida";
  return conProvisoria(o) ? "provisoria" : "sinrecep";
}
const terminadaEst = (tipo, o) => tipo === "estructura" && (o.estado === "FIN" || (o.etapa || 1) >= 5);

// Mantenimiento: la próxima inspección es 3 años después de la última realizada (o de la RD)
const diasAProxima = (o) => (o.proxima_medicion ? Math.round((new Date(String(o.proxima_medicion).slice(0, 10) + "T12:00:00") - new Date(hoy() + "T12:00:00")) / 864e5) : null);
function categoriaMant(o) {
  const d = diasAProxima(o);
  if (d == null) return "m_sinfecha";
  return d < 0 ? "m_vencida" : d < 183 ? "m_pronto" : "m_aldia";
}

function categoria(tipo, o) {
  if (tipo === "mant") return categoriaMant(o);
  const e = o.estado, et = o.etapa || 1;
  if (tipo === "obra") {
    if (e === "FIN") return "terminada";
    if (e === "CONS") return "infra";
    return et >= 2 ? "aprobado_o" : "proyecto";
  }
  if (e === "FIN" || et >= 5) return categoriaRecepcion(o) || categoriaTerminada(o);
  if (e === "CONS") return et <= 2 ? "hormigonado" : et === 3 ? "montaje" : "infra";
  return et >= 2 ? "aprobado_e" : "proyecto";
}

// ------------------------------------------------------------ utilidades
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// fecha de hoy en la hora del dispositivo (Uruguay); con toISOString después de las 21 h daba mañana
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const hoyLocal = hoy;
// Fin previsto ya pasado y la obra sin terminar
const atrasada = (o) => !!o.fin_previsto && o.estado !== "FIN" && String(o.fin_previsto).slice(0, 10) < hoyLocal();
// Días que faltan para el fin previsto (negativo = días de atraso); vacío si no tiene fin previsto o ya terminó
const diasAlFin = (o) => (!o.fin_previsto || o.estado === "FIN" ? null : -diasAtraso(o));
const textoDias = (n) => (n == null ? "" : n === 0 ? "vence hoy" : n > 0 ? `${n} día${n === 1 ? "" : "s"}` : `${-n} día${n === -1 ? "" : "s"} de atraso`);
const diasAtraso = (o) => Math.round((new Date(hoyLocal()) - new Date(String(o.fin_previsto).slice(0, 10))) / 864e5);
// Estructuras: además del fin previsto del pliego, un «fin corregido» (no marca nada en el mapa)
const diasAlCorregido = (o) => (!o.fin_corregido || o.estado === "FIN" ? null : Math.round((new Date(String(o.fin_corregido).slice(0, 10)) - new Date(hoyLocal())) / 864e5));
// nombres en pantalla: en las estructuras el fin previsto es el del pliego
const ETQ_FIN = (tipo) => (tipo === "estructura" ? "Fin previsto pliego" : "Fin previsto");
const ETQ_DIAS = (tipo) => (tipo === "estructura" ? "Días x pliego" : "Días");
const fecha = (iso) => (iso ? new Date(iso + "T12:00:00").toLocaleDateString("es-UY", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
const normal = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// ------------------------------------------------------------ mensajes y confirmaciones (guía visual única)
// Ningún error técnico en inglés llega a la pantalla: se traduce a qué pasó y qué hacer.
function msjError(e) {
  const m = String((e && typeof e === "object" ? e.message : e) ?? "").trim();
  if (!m) return "";
  if (/failed to fetch|networkerror|load failed|err_|se agotó el tiempo|timeout|timed out/i.test(m)) return "Sin conexión: no se pudo completar. Probá de nuevo cuando tengas señal.";
  if (/jwt|token.*(expired|invalid)|not authenticated|unauthorized|\b401\b/i.test(m)) return "Tu sesión venció. Volvé a ingresar.";
  if (/permission denied|row-level security|\b42501\b|insufficient.?privilege/i.test(m)) return "No tenés permiso para hacer eso.";
  if (/could not find the function|schema cache|does not exist/i.test(m) && /function|relation|column|schema/i.test(m)) return "Falta actualizar la base: corré el SQL pendiente en Neon y tocá Refresh schema cache.";
  if (/duplicate key|\b23505\b|unique constraint/i.test(m)) return "Ya existe un elemento igual.";
  if (/violates not-null|null value in column/i.test(m)) return "Falta completar un dato obligatorio.";
  if (/violates check constraint|invalid input syntax|out of range/i.test(m)) return "Algún dato no tiene el formato correcto.";
  if (/cannot read propert|is not a function|is not defined|undefined|unexpected token|before initialization/i.test(m))
    return "Algo falló en la página. Recargá y probá de nuevo; si sigue pasando, avisá al administrador.";
  // texto en inglés sin traducción conocida
  if (/^[\x00-\x7F]*$/.test(m) && /\b(the|of|is|not|cannot|could|error|failed|invalid)\b/i.test(m) && !/[¿¡áéíóúñ]/i.test(m))
    return "No se pudo completar. Probá de nuevo; si sigue pasando, avisá al administrador.";
  return m;
}

const ICONO_AVISO = {
  bien: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  mal: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.2"/></svg>',
  red: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9.5a13 13 0 0 1 18 0M6.5 13a8 8 0 0 1 11 0M10 16.5a3 3 0 0 1 4 0"/><path d="M4 4l16 16"/></svg>',
};
// aviso(texto) = hecho (verde) · aviso(texto, true) = error (rojo) · sin conexión o pendiente = ámbar
function aviso(texto, mal = false, ms = 0) {
  if (mal) texto = msjError(texto);
  const tipo = !mal ? "bien" : /^sin conexión|sin señal|esperan para subirse|pendiente/i.test(texto) ? "red" : "mal";
  const d = document.createElement("div");
  d.className = "aviso aviso-" + tipo + (tipo === "mal" ? " mal" : "");
  d.setAttribute("role", tipo === "bien" ? "status" : "alert");
  d.innerHTML = ICONO_AVISO[tipo] + "<span></span>";
  d.lastChild.textContent = texto;
  $("#avisos").append(d);
  setTimeout(() => d.remove(), ms || (tipo === "bien" ? 2500 : 6000));
  return d;
}

// Confirmación propia (reemplaza confirm() del navegador). Devuelve una promesa con true/false.
// El botón lleva el verbo de la pregunta («¿Eliminar…?» → «Eliminar») y va en rojo si destruye algo.
const VERBOS_PELIGRO = /^(eliminar|borrar|quitar|deshacer|descartar|salir|reemplazar|desmarcar|dejar)$/i;
function verboDe(pregunta) {
  if (/¿lo agrego igual\?/i.test(pregunta)) return "Agregar igual";
  if (/¿lo guardo igual\?/i.test(pregunta)) return "Guardar igual";
  const m = String(pregunta).match(/¿\s*([A-Za-zÁÉÍÓÚáéíóúñÑ]+)/);
  return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : "Aceptar";
}
function dialogoBase(titulo, cuerpo, { si, no = "Cancelar", peligro, campo } = {}) {
  return new Promise((listo) => {
    const antes = document.activeElement;
    const caja = document.createElement("div");
    caja.className = "dlg-conf";
    caja.innerHTML = `<form class="dlg-conf-caja" role="alertdialog" aria-modal="true" aria-labelledby="dlg-conf-t">
      <div class="dlg-cab"><h3 id="dlg-conf-t"></h3></div>
      ${cuerpo || campo ? `<div class="dlg-cuerpo">${cuerpo ? '<p class="dlg-texto"></p>' : ""}${campo ? `<${campo.largo ? "textarea rows='3'" : "input type='text'"} class="dlg-campo" aria-label="${esc(campo.etiqueta || titulo)}"></${campo.largo ? "textarea" : "input"}>` : ""}</div>` : ""}
      <div class="dlg-pie"><button type="button" class="boton" data-no></button><button type="submit" class="boton ${peligro ? "boton-peligro-lleno" : "boton-primario"}" data-si></button></div>
    </form>`;
    caja.querySelector("h3").textContent = titulo;
    if (cuerpo) caja.querySelector(".dlg-texto").textContent = cuerpo;
    caja.querySelector("[data-no]").textContent = no;
    caja.querySelector("[data-si]").textContent = si;
    const inp = caja.querySelector(".dlg-campo");
    if (inp) inp.value = campo.valor ?? "";
    const cerrar = (v) => { caja.remove(); document.removeEventListener("keydown", tecla, true); try { antes?.focus?.(); } catch {} listo(v); };
    const tecla = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cerrar(inp ? null : false); } };
    document.addEventListener("keydown", tecla, true);
    caja.querySelector("[data-no]").onclick = () => cerrar(inp ? null : false);
    caja.addEventListener("click", (e) => { if (e.target === caja) cerrar(inp ? null : false); });
    caja.querySelector("form").onsubmit = (e) => { e.preventDefault(); cerrar(inp ? inp.value : true); };
    document.body.append(caja);
    (inp || caja.querySelector(peligro ? "[data-no]" : "[data-si]")).focus();
    if (inp) inp.select();
  });
}
function confirmar(pregunta, op = {}) {
  const t = String(pregunta);
  // título = la pregunta; el resto (después del primer «?» o del primer salto de línea) = explicación
  let k = t.indexOf("?"); if (k < 0 || k > 220) k = t.indexOf("\n") - 1; if (k < 0) k = t.length - 1;
  const titulo = t.slice(0, k + 1).trim(), cuerpo = t.slice(k + 1).trim();
  const si = op.si || verboDe(t);
  const peligro = op.peligro ?? VERBOS_PELIGRO.test(si.split(" ")[0]);
  return dialogoBase(titulo, cuerpo, { si, peligro });
}
// Pedido de texto propio (reemplaza prompt()). Devuelve el texto o null si se cancela.
function pedirTexto(pregunta, valor = "", op = {}) {
  const t = String(pregunta);
  const k = t.indexOf("\n");
  return dialogoBase(k > 0 ? t.slice(0, k) : t, k > 0 ? t.slice(k + 1).trim() : "", { si: op.si || "Aceptar", campo: { valor, largo: op.largo, etiqueta: op.etiqueta } });
}

// ------------------------------------------------------------ modo sol (pantalla clara para el aire libre)
const CLAVE_TEMA = "obras-oici-tema-v1";
const CLARO_SISTEMA = matchMedia("(prefers-color-scheme: light)");
const temaElegido = () => { try { return localStorage.getItem(CLAVE_TEMA) || "oscuro"; } catch { return "oscuro"; } };
const conSol = () => document.documentElement.classList.contains("sol");
function aplicarTema(t = temaElegido()) {
  try { localStorage.setItem(CLAVE_TEMA, t); } catch {}
  const sol = t === "sol" || (t === "auto" && CLARO_SISTEMA.matches);
  document.documentElement.classList.toggle("sol", sol);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", sol ? "#F0F0F0" : "#1A1A1A");
  const b = document.getElementById("boton-sol");
  if (b) { b.setAttribute("aria-pressed", String(sol)); b.title = sol ? "Volver a la pantalla oscura" : "Modo sol: pantalla clara y letra más grande para usar al aire libre"; }
  document.querySelectorAll('input[name="tema"]').forEach((r) => (r.checked = r.value === t));
  // el mapa: en modo sol, fondo Claro; al salir, vuelve el que estaba
  try {
    if (S.mapa && S.base) {
      // el fondo que había antes del modo sol se recuerda en el dispositivo (sobrevive a recargar la página)
      const CL = "obras-oici-base-antes-sol";
      if (sol && S.baseNombre !== "Claro" && S.baseNombre !== "Satélite") { localStorage.setItem(CL, S.baseNombre); cambiarBase("Claro"); }
      else if (!sol) { const antes = localStorage.getItem(CL); localStorage.removeItem(CL); if (antes && S.baseNombre === "Claro" && S.base[antes]) cambiarBase(antes); }
    }
  } catch {}   // todavía no hay mapa: se aplica al prepararlo
}
CLARO_SISTEMA.addEventListener?.("change", () => { if (temaElegido() === "auto") aplicarTema("auto"); });
document.addEventListener("click", (e) => {
  if (e.target.closest?.("#boton-sol")) aplicarTema(conSol() ? "oscuro" : "sol");
});
document.addEventListener("change", (e) => { if (e.target.name === "tema" && e.target.type === "radio") aplicarTema(e.target.value); });
aplicarTema();

// ------------------------------------------------------------ fechas siempre dd/mm/aaaa
// El campo de fecha del navegador muestra el formato del sistema (mm/dd/aaaa en uno en inglés). Cada
// <input type="date"> se acompaña de un campo de texto dd/mm/aaaa y un botón de calendario; el campo
// original queda oculto y sigue siendo el que guarda (value en aaaa-mm-dd, mismos eventos).
const VALOR_INPUT = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
const isoADmy = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : "");
function dmyAIso(t) {
  const m = String(t || "").trim().match(/^(\d{1,2})[\/.\- ](\d{1,2})[\/.\- ](\d{2}|\d{4})$/);
  if (!m) return null;
  let [, d, mes, a] = m; if (a.length === 2) a = "20" + a;
  const iso = `${a}-${mes.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const f = new Date(iso + "T12:00:00");
  if (isNaN(f) || f.getDate() !== +d || f.getMonth() + 1 !== +mes || +a < 1990 || +a > 2100) return null;
  return iso;
}
const ICO_CALENDARIO = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/></svg>';
function mejorarFecha(o) {
  if (o.dataset.dmy || o.type !== "date") return;
  o.dataset.dmy = "1";
  const caja = document.createElement("span");
  caja.className = "fecha-caja";
  const t = document.createElement("input");
  t.type = "text"; t.inputMode = "numeric"; t.autocomplete = "off"; t.placeholder = "dd/mm/aaaa"; t.maxLength = 10;
  t.className = "fecha-texto " + o.className;
  t.setAttribute("aria-label", o.getAttribute("aria-label") || o.closest("label")?.firstChild?.textContent?.trim() || "Fecha");
  if (o.required) { t.required = true; o.required = false; }
  const bt = document.createElement("button");
  bt.type = "button"; bt.className = "fecha-cal"; bt.tabIndex = -1; bt.title = "Elegir en el calendario"; bt.setAttribute("aria-label", "Elegir en el calendario");
  bt.innerHTML = ICO_CALENDARIO;
  o.parentNode.insertBefore(caja, o);
  caja.append(t, bt, o);
  o.classList.add("fecha-oculta"); o.tabIndex = -1; o.setAttribute("aria-hidden", "true");
  const pintar = () => { t.value = isoADmy(VALOR_INPUT.get.call(o)); };
  Object.defineProperty(o, "value", { configurable: true, get: () => VALOR_INPUT.get.call(o), set: (v) => { VALOR_INPUT.set.call(o, v); pintar(); } });
  o.focus = () => t.focus();
  const sync = () => { t.disabled = o.disabled; bt.disabled = o.disabled; t.readOnly = o.readOnly; };
  new MutationObserver(sync).observe(o, { attributes: true, attributeFilter: ["disabled", "readonly"] });
  sync(); pintar();
  const avisar = (tipo, extra) => o.dispatchEvent(tipo === "keydown" ? new KeyboardEvent("keydown", { key: extra, bubbles: true }) : new Event(tipo, { bubbles: tipo !== "focus" && tipo !== "blur" }));
  // al escribir: dd/mm/aaaa con las barras solas
  t.addEventListener("input", (e) => {
    if (e.inputType?.startsWith("delete")) return;
    let d = t.value.replace(/[^\d\/]/g, "");
    if (/^\d{3,}$/.test(d.replace(/\//g, "")) && !d.includes("/")) d = d.slice(0, 2) + "/" + d.slice(2, 4) + (d.length > 4 ? "/" + d.slice(4, 8) : "");
    else if (/^\d{2}\/\d{3,}$/.test(d)) d = d.slice(0, 5) + "/" + d.slice(5, 9);
    else if (/^\d{2}$/.test(d) || /^\d{2}\/\d{2}$/.test(d)) d += "/";
    t.value = d.slice(0, 10);
  });
  let antes = "";
  t.addEventListener("focus", () => { antes = VALOR_INPUT.get.call(o); avisar("focus"); });
  const confirmarTexto = () => {
    const txt = t.value.trim();
    if (!txt) { if (VALOR_INPUT.get.call(o)) { VALOR_INPUT.set.call(o, ""); avisar("input"); avisar("change"); } return true; }
    const iso = dmyAIso(txt);
    if (!iso) {
      pintar();
      aviso(/^\d{1,2}[\/.\- ]\d{1,2}[\/.\- ](\d{2}|\d{4})$/.test(txt) ? "Esa fecha no existe o está fuera de 1990–2100." : "La fecha va como dd/mm/aaaa, por ejemplo 05/03/2026.", true, 4000);
      return false;
    }
    if (o.max && iso > o.max) { pintar(); aviso(`La fecha no puede ser posterior al ${isoADmy(o.max)}.`, true, 4000); return false; }
    if (o.min && iso < o.min) { pintar(); aviso(`La fecha no puede ser anterior al ${isoADmy(o.min)}.`, true, 4000); return false; }
    if (iso !== VALOR_INPUT.get.call(o)) { VALOR_INPUT.set.call(o, iso); avisar("input"); avisar("change"); }
    pintar();
    return true;
  };
  t.addEventListener("blur", () => { confirmarTexto(); if (VALOR_INPUT.get.call(o) !== antes || true) avisar("blur"); });
  t.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { const ok = confirmarTexto(); if (ok) avisar("keydown", "Enter"); if (t.closest("form") && ok) return; e.preventDefault(); }
    else if (e.key === "Escape") avisar("keydown", "Escape");
  });
  // calendario: el del navegador, sobre el campo original
  bt.onclick = () => { try { o.showPicker(); } catch { o.classList.remove("fecha-oculta"); o.focus = HTMLElement.prototype.focus; HTMLElement.prototype.focus.call(o); } };
  o.addEventListener("change", pintar);
}
function mejorarFechas(raiz = document) { raiz.querySelectorAll?.('input[type="date"]:not([data-dmy])').forEach(mejorarFecha); }
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches?.('input[type="date"]')) mejorarFecha(n); else mejorarFechas(n); } })
  .observe(document.documentElement, { childList: true, subtree: true });

// ------------------------------------------------------------ estado
const S = {
  api: null, usuario: null, perfil: null,
  datos: { estructura: [], obra: [], relev: [], amoj: [], tri: [], padr: [], mant: [] },
  modo: "obra", // "obra" (Proyectos OICI) o "mant" (Mantenimiento OICI)
  capaOn: { ...Object.fromEntries(CAPAS.map((c) => [c.id, c.on])), relev: true, amoj: true, tri: true, padr: true },
  catOn: Object.fromEntries(CAPAS.flatMap((c) => c.cats.map((k) => [`${c.id}:${k}`, !(c.apagadas || []).includes(k)]))),
  abiertoArbol: Object.fromEntries(CAPAS.map((c) => [c.id, c.on])),
  f: { mias: false, texto: "", director: "", licitacion: "", estructura: "", sub: "", anio: "", fcampo: "", fcond: "antes", fvalor: "" },
  abierta: null, tab: "capas",
  mapa: null, base: {}, marcadores: new Map(), primeraVez: true,
  baseNombre: "Gris", deptosOn: true, callesGris: 0.3, callesClaro: 0.6,
};
// Cada usuario es de un sector (obras o mantenimiento): ve los dos, pero edita solo en el suyo.
// El jefe y el administrador editan en los dos. Sin sql/parte45 todos son de obras.
const sectorDe = () => S.perfil?.sector || "obras";
const editorObra = () => S.perfil?.rol === "EDITOR" && (sectorDe() === "obras" || !!S.perfil.jefe || !!S.perfil.admin);
const editorMant = () => S.perfil?.rol === "EDITOR" && (sectorDe() === "mantenimiento" || !!S.perfil.jefe || !!S.perfil.admin);
const editor = () => (S.modo === "mant" ? editorMant() : editorObra());
// una medición la edita quien puede en el sector donde se hizo
const puedeMedicion = (m) => ((m?.origen || "obra") === "mantenimiento" ? editorMant() : editorObra());

// ------------------------------------------------------------ recordar cómo dejaste las capas (en este dispositivo)
const CLAVE_ESTADO = "obras-oici-capas-v1";
function guardarEstado() {
  try {
    localStorage.setItem(CLAVE_ESTADO, JSON.stringify({
      capaOn: S.capaOn, catOn: S.catOn, abiertoArbol: S.abiertoArbol, base: S.baseNombre, deptosOn: S.deptosOn,
      callesGris: S.callesGris, callesClaro: S.callesClaro, mias: !!S.f.mias, modo: S.modo,
    }));
  } catch (e) { /* sin almacenamiento: se usan los valores de siempre */ }
}
function leerEstado() {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE_ESTADO) || "null");
    if (!g) return;
    for (const k of ["capaOn", "catOn", "abiertoArbol"]) {
      for (const [id, v] of Object.entries(g[k] || {})) if (id in S[k]) S[k][id] = !!v;
    }
    if (typeof g.base === "string") S.baseNombre = g.base === "Gris (como QGIS)" ? "Gris" : g.base;
    if (typeof g.deptosOn === "boolean") S.deptosOn = g.deptosOn;
    if (typeof g.callesGris === "number") S.callesGris = Math.min(Math.max(g.callesGris, 0), 0.8);
    if (typeof g.callesClaro === "number") S.callesClaro = Math.min(Math.max(g.callesClaro, 0.1), 1);
    if (g.modo === "obra" || g.modo === "mant") S.modo = g.modo;
  } catch (e) { /* estado guardado inválido: se ignora */ }
}
// Tipo de usuario: "con obras" (es director de obra y ve primero las suyas) o "ve todas".
// Sin la parte 14 en la base no viene con_obras: tener iniciales equivale a "con obras".
// Todos los directores de obra que figuran en las estructuras y obras (aunque la capa esté apagada)
const todosLosDO = () => [...new Set([...LISTA_DO, ...[...S.datos.estructura, ...S.datos.obra].flatMap((o) => partesDO(o.director_obra))])]
  .sort((a, b) => a.localeCompare(b, "es"));
const conObras = () => !!S.perfil && (S.perfil.con_obras ?? !!S.perfil.iniciales_do);
const partesDO = (v) => String(v || "").split(/[\/,;]+|\s+y\s+/).map((p) => p.trim()).filter(Boolean);

function esMia(o) {
  const ini = normal(S.perfil?.iniciales_do);
  return !!ini && partesDO(o.director_obra).some((p) => normal(p) === ini);
}

function pasaFiltros(tipo, o) {
  const f = S.f, t = normal(f.texto);
  if (tipo === "mant") tipo = "estructura";       // en Mantenimiento son estructuras
  else if (f.mias && !esMia(o)) return false;      // «Mis obras» es de Seguimiento
  if (f.director && !partesDO(o.director_obra).some((p) => normal(p) === normal(f.director))) return false;
  if (f.licitacion && o.licitacion !== f.licitacion) return false;
  if (f.anio && String(o.anio ?? "") !== f.anio) return false;
  if (f.estructura) {
    // Tipo: Mástil, Monopolo u Obra; y según eso, la altura o el tipo de obra
    if (f.estructura === "obra") {
      if (tipo !== "obra") return false;
      if (f.sub && normal(o.descripcion) !== normal(f.sub)) return false;
    } else {
      if (tipo !== "estructura" || forma(tipo, o) !== f.estructura) return false;
      if (f.sub && alturaDe(o) !== f.sub) return false;
    }
  }
  if (t && ![o.codigo, o.nombre, o.localidad, o.licitacion, o.estructura, o.sala, o.tarea].some((v) => normal(v).includes(t))) return false;
  if (S.modo === "mant" && filtroFecha()) {
    // Mantenimiento: una de las fechas antes o después del día elegido (sin esa fecha, no pasa)
    const v = o[f.fcampo] ? String(o[f.fcampo]).slice(0, 10) : "";
    if (!v || (f.fcond === "despues" ? v < f.fvalor : v > f.fvalor)) return false;
  }
  return true;
}
// fechas por las que se filtra en Mantenimiento
const FECHAS_MANT = [["proxima_medicion", "Próxima inspección"], ["fecha_rd", "Recepción definitiva"], ["ultimo_mantenimiento", "Última inspección"], ["fecha_fin", "Fin de obra"]];
const filtroFecha = () => S.modo === "mant" && !!S.f.fcampo && /^(19[9]\d|20\d\d|2100)-/.test(S.f.fvalor || "");   // con el año completo
// altura de la estructura, sacada del tipo («MÁSTIL 100» → «100»)
const alturaDe = (o) => (String(o.estructura || "").match(/\d+(?:[.,]\d+)?/) || [""])[0].replace(",", ".");
const filtrosActivos = () => ["mias", "texto", "director", "licitacion", "estructura", "sub", "anio"].filter((k) => S.f[k]).length + (filtroFecha() ? 1 : 0);

// Una entrada por capa en la que está cada elemento (una estructura terminada sin
// recepción definitiva aparece en Recepciones y en Terminadas).
function todas() {
  if (S.modo === "mant") {
    const capa = CAPAS.find((c) => c.id === "mant");
    return (S.datos.mant || []).map((o) => ({ tipo: "mant", o, cat: categoriaMant(o), capa }));
  }
  const out = [];
  for (const tipo of ["estructura", "obra"]) for (const o of S.datos[tipo]) {
    if (terminadaEst(tipo, o)) {
      const r = categoriaRecepcion(o);
      if (r) out.push({ tipo, o, cat: r, capa: capaDe(tipo, r) });
      const t = categoriaTerminada(o);
      out.push({ tipo, o, cat: t, capa: capaDe(tipo, t) });
      continue;
    }
    const cat = categoria(tipo, o);
    out.push({ tipo, o, cat, capa: capaDe(tipo, cat) });
  }
  return out;
}
// Deja una sola entrada por elemento (la primera de la lista)
function unicos(xs) {
  const vistos = new Set();
  return xs.filter((x) => { const k = `${x.tipo}:${x.o.id}`; if (vistos.has(k)) return false; vistos.add(k); return true; });
}

const ORDEN_MANT = ["m_vencida", "m_pronto", "m_aldia", "m_sinfecha"];
function visibles() {
  // Mantenimiento: primero lo vencido y lo que vence antes
  if (S.modo === "mant") return todas().filter((x) => S.capaOn.mant && S.catOn[`mant:${x.cat}`] && pasaFiltros(x.tipo, x.o))
    .sort((a, b) => ORDEN_MANT.indexOf(a.cat) - ORDEN_MANT.indexOf(b.cat)
      || String(a.o.proxima_medicion || "9999").localeCompare(String(b.o.proxima_medicion || "9999"))
      || String(a.o.codigo).localeCompare(String(b.o.codigo)));
  const orden = ["obra", "recepcion", "proyecto", "cerrada"];
  // si está prendida en dos capas, se dibuja una vez, con el símbolo de la más importante
  return unicos(todas().filter((x) => x.capa && S.capaOn[x.capa.id] && S.catOn[`${x.capa.id}:${x.cat}`] && pasaFiltros(x.tipo, x.o))
    .sort((a, b) => orden.indexOf(CAT[a.cat].grupo) - orden.indexOf(CAT[b.cat].grupo)
      || String(a.o.codigo).localeCompare(String(b.o.codigo))));
}

// ------------------------------------------------------------ datos guardados en este dispositivo
// La web abre al instante con lo último que se vio y después se actualiza; sin señal sigue
// mostrando lo guardado. Al tocar Salir se borra todo.
const DEMO = new URLSearchParams(location.search).has("demo");
const CLAVE_DATOS = "obras-oici-datos-v1" + (DEMO ? "-demo" : "");
const CLAVE_FICHAS = "obras-oici-fichas-v1" + (DEMO ? "-demo" : "");
const CLAVE_VISTA = "obras-oici-vista-v1";
const leerJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
const escribirJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
function guardarDatos() {
  if (!S.usuario?.email || !S.perfil) return;
  escribirJSON(CLAVE_DATOS, { email: S.usuario.email, perfil: S.perfil, datos: S.datos, relevFalta: !!S.relevFalta, cuando: S.datosDe || Date.now() });
}
function borrarGuardado() {
  try { localStorage.removeItem(CLAVE_DATOS); localStorage.removeItem(CLAVE_FICHAS); localStorage.removeItem("obras-oici-plantillas-v1"); localStorage.removeItem("obras-oici-firmas-v1"); localStorage.removeItem("obras-oici-candados-v1"); } catch (e) { /* nada guardado */ }
}
const fichaGuardada = (tipo, id) => (leerJSON(CLAVE_FICHAS) || {})[`${tipo}:${id}`] || null;
function guardarFicha(tipo, id, o, hitos, notas) {
  const k = `${tipo}:${id}`, t = leerJSON(CLAVE_FICHAS) || {};
  t[k] = { o, hitos, notas, cuando: Date.now() };
  for (const v of Object.keys(t).sort((a, b) => t[b].cuando - t[a].cuando).slice(120)) delete t[v];
  if (!escribirJSON(CLAVE_FICHAS, t)) escribirJSON(CLAVE_FICHAS, { [k]: t[k] });
}
const sinRed = (e) => !navigator.onLine || /fetch|network|load failed|err_|se agotó el tiempo/i.test(String(e?.message || e));
const conTiempo = (pr, ms) => Promise.race([pr,
  new Promise((_, no) => setTimeout(() => no(new Error("Se agotó el tiempo de espera de la conexión")), ms))]);
function cuandoTexto(ms) {
  const d = new Date(ms), hora = d.toLocaleTimeString("es-UY", { hour: "2-digit", minute: "2-digit", hour12: false });
  return new Date().toDateString() === d.toDateString() ? `de las ${hora}`
    : `del ${d.toLocaleDateString("es-UY", { day: "2-digit", month: "2-digit" })}, ${hora}`;
}
// Cartelito arriba a la derecha del mapa: "Actualizando…" o "Sin conexión · datos de las 07:31".
function estadoDatos(modo) {
  S.estadoRed = modo;
  const el = $("#estado-datos");
  if (!el) return;
  el.hidden = !modo;
  el.dataset.modo = modo || "";
  el.textContent = modo === "actualizando" ? "Actualizando…"
    : modo === "sinred" ? `Sin conexión · datos ${cuandoTexto(S.datosDe || Date.now())}` : "";
  el.title = modo === "sinred" ? "Tocá para reintentar" : "";
}
async function salirCuenta() {
  const n = misPend().length;
  if (n && !(await confirmar(`Tenés ${n} cambio${n === 1 ? "" : "s"} hecho${n === 1 ? "" : "s"} sin conexión que todavía no se ${n === 1 ? "subió" : "subieron"}. Si salís, se pierden. ¿Salir igual?`))) return;
  try {
    if (!S.api) S.api = envolverApi(await conTiempo(crearApi(), 20000));
    await conTiempo(S.api.salir(), 15000);
  } catch (e) {
    aviso("No se pudo cerrar la sesión porque no hay conexión con la base de datos. Probá de nuevo en un rato.", true);
    return;
  }
  borrarGuardado();
  try { localStorage.removeItem(CLAVE_PEND); } catch (e) { /* nada */ }
  location.reload();
}

// ------------------------------------------------------------ cambios sin conexión
// Sin señal, los cambios de situación, datos, hitos, cuaderno y puntos nuevos quedan guardados en
// este dispositivo (lista de pendientes) y se suben solos, en orden, cuando vuelve la conexión.
// Si mientras tanto otra persona cambió lo mismo, no se pisa: queda marcado para que elijas.
const CLAVE_PEND = "obras-oici-pendientes-v1" + (DEMO ? "-demo" : "");
const OPS_SIN_RED = ["cambiarEstado", "guardarDatos", "marcarHito", "agregarNota", "crearPunto", "guardarMedicion"];
const DATOS_DE_CAPA = { estructura: "estructura", obra: "obra", relevamiento: "relev", amojonamiento: "amoj" };
const NOMBRE_NUEVO = { estructura: "Estructura", obra: "Obra", relevamiento: "Punto de relevamiento", amojonamiento: "Mojón" };
S.pend = leerJSON(CLAVE_PEND) || [];
const misPend = () => S.pend.filter((p) => p.email === S.usuario?.email);
const esperando = () => misPend().filter((p) => !p.conflicto && !p.error);
// el pedido no llegó al servidor (sin señal); un tiempo agotado no cuenta: pudo haberse guardado
const fallaDeRed = (e) => !navigator.onLine || /failed to fetch|networkerror|load failed|network request failed/i.test(String(e?.message || e));
function guardarPend() { escribirJSON(CLAVE_PEND, S.pend); pintarPend(); }

const buscarElemento = (tipo, id) => S.datos[DATOS_DE_CAPA[tipo] || tipo]?.find((x) => x.id === id);
// columna de la capa → campo de la web (ESTRUCTURA → estructura, FIN PREVISTO → fin_previsto…)
function campoDe(tipo, col) {
  if (col === "ESTADO" || col === "Estado") return "estado";
  if (col === "OI" || col === "ART" || col === "CANDADO") return col.toLowerCase();
  const c = (CAMPOS_EDITABLES[tipo] || []).find((x) => x[0] === col);
  return c ? c[1] : null;
}
const normalPend = (v, campo) => (v == null ? "" : /fecha|fin_previsto|fin_corregido/.test(campo || "") ? String(v).slice(0, 10) : String(v));
function cambiarFichaGuardada(tipo, id, fn) {
  const t = leerJSON(CLAVE_FICHAS) || {}, g = t[`${tipo}:${id}`];
  if (!g) return;
  fn(g);
  escribirJSON(CLAVE_FICHAS, t);
}
// hito → estructura u obra a la que pertenece (se busca en las fichas guardadas en el dispositivo)
function contextoHito(hid) {
  const t = leerJSON(CLAVE_FICHAS) || {};
  for (const [k, g] of Object.entries(t)) {
    const h = (g.hitos || []).find((x) => x.id === hid);
    if (h) { const [tipo, id] = k.split(":"); return { tipo, id: Number(id), h, codigo: g.o?.codigo }; }
  }
  return null;
}
function cambiosComoCampos(p) {
  const [tipo, , x] = p.args;
  return p.op === "cambiarEstado" ? { estado: x } : Object.fromEntries(Object.entries(x).map(([c, v]) => [campoDe(tipo, c), v]).filter(([c]) => c));
}

// El cambio se ve enseguida en el mapa, la lista y la ficha, aunque todavía no se haya subido
function aplicarLocal(p) {
  const [a0, a1, a2] = p.args;
  if (p.op === "crearPunto") {
    const [capa, lat, lon, d] = p.args, k = DATOS_DE_CAPA[capa];
    if (!k || !S.datos[k]) return;
    const o = { id: p.tmp, pendiente: true, lat, lon, codigo: d["CÓDIGO"] ?? null,
      descripcion: d.DESCRIPCION ?? d["Descripción"] ?? null, z: d.Z ?? null, hitos_hechos: 0, hitos_total: 0, etapa: 1 };
    if (capa === "estructura" || capa === "obra") o.estado = d.ESTADO || d.Estado || "PROY";
    for (const [col, campo] of CAMPOS_EDITABLES[capa] || []) if (d[col] != null) o[campo] = d[col];
    const i = S.datos[k].findIndex((x) => x.id === p.tmp);
    if (i >= 0) S.datos[k][i] = o; else S.datos[k].push(o);
  } else if (p.op === "guardarDatos" || p.op === "cambiarEstado") {
    const campos = cambiosComoCampos(p);
    const o = buscarElemento(a0, a1);
    if (o) Object.assign(o, campos);
    cambiarFichaGuardada(a0, a1, (g) => Object.assign(g.o, campos));
  } else if (p.op === "marcarHito") {
    const c = p.ctx || contextoHito(a0);
    if (c) cambiarFichaGuardada(c.tipo, c.id, (g) => { const h = (g.hitos || []).find((x) => x.id === a0); if (h) Object.assign(h, a1); });
  } else if (p.op === "agregarNota") {
    cambiarFichaGuardada(a0, a1, (g) => {
      g.notas = g.notas || [];
      if (!g.notas.some((n) => n.id === -p.n)) g.notas.unshift({ id: -p.n, ...a2, pendiente: true });
    });
  }
}
// después de bajar los datos de Neon, lo que falta subir se vuelve a poner encima
function reaplicarPendientes() { for (const p of misPend()) aplicarLocal(p); }

function descripcionPend(op, args) {
  const [a0, a1, a2] = args;
  const cod = (t, id) => buscarElemento(t, id)?.codigo || NOMBRE_TIPO[t] || "";
  if (op === "crearPunto") return `${NOMBRE_NUEVO[a0] || "Punto"} nuevo${args[3]["CÓDIGO"] ? ": " + args[3]["CÓDIGO"] : ""}`;
  if (op === "cambiarEstado") return `${cod(a0, a1)}: situación → ${(SITUACIONES.find((s) => s[0] === a2) || [, a2])[1]}`;
  if (op === "guardarDatos") {
    const nombres = Object.keys(a2).map((c) => (CAMPOS_EDITABLES[a0] || []).find((x) => x[0] === c)?.[2] || c);
    return `${cod(a0, a1)}: ${nombres.join(", ")}`;
  }
  if (op === "marcarHito") {
    const c = contextoHito(a0);
    return `${c?.codigo || "Hito"}: ${c?.h?.nombre || "hito"} → ${a1.estado ? a1.estado.toLowerCase() : "fecha " + fecha(a1.fecha_real)}`;
  }
  if (op === "agregarNota") return `${cod(a0, a1)}: nota en el cuaderno`;
  if (op === "guardarMedicion") return `${cod("estructura", a0.estructura_id)}: medición de ${MED_TIPO[a0.tipo]?.titulo.toLowerCase() || "campo"} del ${fecha(String(a0.fecha).slice(0, 10))}`;
  return op;
}

function encolar(op, args) {
  const [a0, a1] = args;
  // cambios a un punto nuevo que todavía no se subió: se suman al pedido de crearlo
  if ((op === "guardarDatos" || op === "cambiarEstado") && a1 < 0) {
    const c = S.pend.find((p) => p.op === "crearPunto" && p.tmp === a1);
    if (!c) throw new Error("Ese punto nuevo ya no está en la lista de cambios sin subir.");
    Object.assign(c.args[3], op === "guardarDatos" ? args[2] : { [a0 === "estructura" ? "ESTADO" : "Estado"]: args[2] });
    aplicarLocal(c); guardarPend(); guardarDatos(); avisoEncolado();
    return;
  }
  if ((op === "agregarNota" && a1 < 0) || (op === "marcarHito" && contextoHito(a0)?.id < 0))
    throw new Error("Este punto todavía no se subió: los hitos y el cuaderno se pueden cargar cuando vuelva la señal.");
  // una misma medición guardada varias veces sin señal: queda solo la última versión
  if (op === "guardarMedicion") {
    const antes = S.pend.find((p) => p.op === op && p.args[0].id === a0.id && !p.conflicto && !p.error);
    if (antes) { antes.args = structuredClone(args); antes.cuando = Date.now(); guardarPend(); avisoEncolado(); return; }
  }
  const p = { n: Date.now() + S.pend.length, op, args: structuredClone(args), email: S.usuario?.email, cuando: Date.now(), txt: descripcionPend(op, args) };
  if (op === "guardarDatos" || op === "cambiarEstado") {
    const o = buscarElemento(a0, a1);
    if (o) p.antes = Object.fromEntries(Object.keys(cambiosComoCampos(p)).map((c) => [c, o[c] ?? null]));
  }
  if (op === "marcarHito") {
    const c = contextoHito(a0);
    if (c) { p.ctx = { tipo: c.tipo, id: c.id }; p.antes = Object.fromEntries(Object.keys(args[1]).map((k) => [k, c.h[k] ?? null])); }
  }
  if (op === "crearPunto") p.tmp = -p.n;
  S.pend.push(p);
  aplicarLocal(p);
  guardarPend(); guardarDatos();
  avisoEncolado();
  pintar(false);
  return op === "crearPunto" ? p.tmp : undefined;
}
function avisoEncolado() {
  const n = esperando().length;
  aviso(`Sin señal: quedó guardado en este dispositivo y se sube solo cuando vuelva la conexión (${n} sin subir).`, false, 5000);
}

// Las funciones que cambian datos pasan por acá: con señal van directo; sin señal, a la lista
function envolverApi(api) {
  if (!api || api.__real) return api;
  const real = {};
  for (const op of OPS_SIN_RED) {
    if (typeof api[op] !== "function") continue;
    real[op] = api[op].bind(api);
    api[op] = async (...args) => {
      if (navigator.onLine) {
        if (esperando().length) await subirPendientes();       // primero lo anterior, para respetar el orden
        if (!esperando().length && !(args[1] < 0 && op !== "crearPunto")) {
          try { return await real[op](...args); }
          catch (e) { if (!fallaDeRed(e)) throw e; }
        }
      }
      return encolar(op, args);
    };
  }
  api.__real = real;
  return api;
}

// ¿Alguien cambió lo mismo mientras no había señal? Devuelve las diferencias o null
async function conflictoDe(p) {
  if (!p.antes) return null;
  let actual, nuevo;
  if (p.op === "marcarHito") {
    if (!p.ctx) return null;
    const hitos = await S.api.hitos(p.ctx.tipo, p.ctx.id);
    actual = (hitos || []).find((h) => h.id === p.args[0]);
    nuevo = p.args[1];
  } else {
    actual = await S.api.una(p.args[0], p.args[1]);
    nuevo = cambiosComoCampos(p);
  }
  if (!actual) return [{ campo: "", base: "ya no existe (alguien lo borró)", mio: "" }];
  const dif = [];
  for (const [c, antes] of Object.entries(p.antes)) {
    const b = normalPend(actual[c], c), a = normalPend(antes, c), m = normalPend(nuevo[c], c);
    if (b !== a && b !== m) dif.push({ campo: c, base: actual[c], mio: nuevo[c] });
  }
  return dif.length ? dif : null;
}

async function subirPendientes() {
  if (S.subiendo || !S.api?.__real || !navigator.onLine || !esperando().length) return;
  S.subiendo = true;
  pintarPend();
  let ok = 0, reabrir = null;
  const nuevos = [];
  try {
    for (const p of esperando()) {
      try {
        if (!p.forzar) {
          const c = await conflictoDe(p);
          if (c) { p.conflicto = c; guardarPend(); continue; }
        }
        const r = await S.api.__real[p.op](...p.args);
        if (p.op === "crearPunto") nuevos.push({ capa: p.args[0], id: r, codigo: p.args[3]["CÓDIGO"], planos: p.args[3].PLANOS || p.args[3].Planos });
        if (p.op === "crearPunto" && S.abierta?.id === p.tmp) reabrir = { tipo: S.abierta.tipo, id: Number(r) };
        S.pend = S.pend.filter((x) => x !== p);
        ok++;
        guardarPend();
      } catch (e) {
        if (fallaDeRed(e)) break;            // se cortó la señal otra vez: sigue la próxima
        p.error = e.message; guardarPend();
      }
    }
  } finally {
    S.subiendo = false;
    pintarPend();
  }
  if (ok) {
    aviso(`Se ${ok === 1 ? "subió 1 cambio hecho" : `subieron ${ok} cambios hechos`} sin conexión`, false, 6000);
    await cargar();
    // la ficha abierta era de un punto nuevo: se vuelve a abrir, ya con su número de la base
    if (reabrir?.id) await abrirFicha(reabrir.tipo, reabrir.id);
    else if (S.abierta && S.abierta.id > 0) await abrirFicha(S.abierta.tipo, S.abierta.id);
  }
  const revisar = misPend().filter((p) => p.conflicto || p.error).length;
  if (revisar && !S.avisoRevisar) {
    S.avisoRevisar = true;
    const d = aviso(`${revisar === 1 ? "Un cambio hecho" : `${revisar} cambios hechos`} sin conexión no se ${revisar === 1 ? "pudo" : "pudieron"} subir. Tocá acá para revisar${revisar === 1 ? "lo" : "los"}.`, true, 12000);
    d.style.cursor = "pointer"; d.style.pointerEvents = "auto";
    d.onclick = () => { d.remove(); abrirPendientes(); };
  }
}

// Botón «N sin subir» arriba del mapa y la ventana para revisar la lista
function pintarPend() {
  let b = $("#pendientes");
  if (!b) {
    const zona = $(".mapa-zona");
    if (!zona) return;
    b = document.createElement("button");
    b.id = "pendientes"; b.type = "button"; b.className = "pendientes";
    b.onclick = abrirPendientes;
    zona.append(b);
  }
  const mios = misPend(), revisar = mios.filter((p) => p.conflicto || p.error).length;
  b.hidden = !mios.length;
  b.dataset.revisar = revisar ? "1" : "";
  b.textContent = S.subiendo ? "Subiendo cambios…" : `${mios.length} sin subir${revisar ? ` · ${revisar} para revisar` : ""}`;
  b.title = "Cambios hechos sin conexión: tocá para verlos";
  if ($("#lista-pend")) llenarPendientes();
}
function etiquetaPend(p, campo) {
  if (campo === "estado") return p.op === "marcarHito" ? "el hito" : "Situación";
  if (campo === "fecha_real") return "la fecha del hito";
  return (CAMPOS_EDITABLES[p.args[0]] || []).find((x) => x[1] === campo)?.[2] || campo;
}
function llenarPendientes() {
  const ul = $("#lista-pend");
  const mios = misPend();
  const valor = (v) => (v == null || v === "" ? "vacío" : /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? fecha(String(v).slice(0, 10)) : String(v));
  ul.innerHTML = mios.length ? mios.map((p) => `<li data-n="${p.n}">
      <div><b>${esc(p.txt)}</b> <span class="nota">${esc(cuandoTexto(p.cuando))}</span></div>
      ${p.conflicto ? `<p class="pend-problema">Mientras tanto alguien lo cambió: ${p.conflicto.map((c) => c.campo
        ? `${esc(etiquetaPend(p, c.campo))} en la base dice «${esc(valor(c.base))}», vos pusiste «${esc(valor(c.mio))}»` : esc(c.base)).join("; ")}.</p>
        <div class="dos"><button class="boton boton-chico" type="button" data-forzar>Subir el mío igual</button><button class="boton boton-chico" type="button" data-descartar>Descartar el mío</button></div>`
      : p.error ? `<p class="pend-problema">No se pudo subir: ${esc(p.error)}</p>
        <div class="dos"><button class="boton boton-chico" type="button" data-reintentar>Probar de nuevo</button><button class="boton boton-chico" type="button" data-descartar>Descartar</button></div>`
      : `<p class="nota">Esperando señal para subirse.</p><div><button class="boton boton-chico" type="button" data-descartar>Descartar</button></div>`}
    </li>`).join("") : `<li class="nota">No quedan cambios sin subir.</li>`;
  ul.querySelectorAll("li[data-n]").forEach((li) => {
    const p = S.pend.find((x) => String(x.n) === li.dataset.n);
    if (!p) return;
    const quitar = async () => {
      if (!(await confirmar(`¿Descartar «${p.txt}»? Ese cambio no se va a subir.`))) return;
      S.pend = S.pend.filter((x) => x !== p);
      guardarPend();
      await cargar();
    };
    li.querySelector("[data-descartar]")?.addEventListener("click", quitar);
    li.querySelector("[data-forzar]")?.addEventListener("click", () => { delete p.conflicto; p.forzar = true; guardarPend(); subirPendientes(); });
    li.querySelector("[data-reintentar]")?.addEventListener("click", () => { delete p.error; guardarPend(); subirPendientes(); });
  });
}
function abrirPendientes() {
  document.querySelector(".modal-fondo")?.remove();
  const fondo = document.createElement("div");
  fondo.className = "modal-fondo";
  fondo.innerHTML = `<div class="modal form" role="dialog" aria-modal="true" aria-labelledby="titulo-pend">
      <h2 id="titulo-pend">Cambios sin subir</h2>
      <p class="nota">Los hiciste sin conexión. Están guardados en este dispositivo y se suben solos cuando hay señal. Si borrás los datos del navegador antes, se pierden.</p>
      <ul class="lista-pend" id="lista-pend"></ul>
      <div class="dos">
        <button class="boton" type="button" data-cerrar>Cerrar</button>
        <button class="boton boton-primario" type="button" id="subir-ahora">Subir ahora</button>
      </div>
    </div>`;
  document.body.append(fondo);
  const cerrar = () => fondo.remove();
  fondo.querySelector("[data-cerrar]").onclick = cerrar;
  fondo.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrar(); });
  $("#subir-ahora").onclick = () => {
    if (!navigator.onLine) return aviso("Todavía no hay señal: se suben solos cuando vuelva.", true);
    for (const p of misPend()) delete p.error;
    guardarPend();
    subirPendientes();
  };
  llenarPendientes();
}
window.addEventListener("online", () => setTimeout(subirPendientes, 1500));
setInterval(() => { if (esperando().length) subirPendientes(); }, 60000);

// ------------------------------------------------------------ vistas
function mostrar(vista) {
  for (const id of ["vista-ingreso", "vista-pendiente", "vista-app"]) $("#" + id).hidden = id !== vista;
}

async function iniciar() {
  const guardado = new URLSearchParams(location.search).get("token") ? null : leerJSON(CLAVE_DATOS);
  if (guardado?.perfil && guardado.datos && guardado.email) {
    // Abre al instante con lo último que se vio y después busca lo nuevo.
    S.usuario = { email: guardado.email };
    S.perfil = guardado.perfil;
    S.datos = { estructura: [], obra: [], relev: [], amoj: [], tri: [], padr: [], mant: [], ...guardado.datos };
    S.relevFalta = guardado.relevFalta;
    S.datosDe = guardado.cuando;
    mostrarApp();
    aplicarCandados(normalizarCandados(leerJSON(CLAVE_CANDADOS))); // los colores guardados, hasta que lleguen los de la base
    pintar();
    await actualizar();
    return;
  }
  try {
    S.api = envolverApi(await conTiempo(crearApi(), 20000));
    S.usuario = await conTiempo(S.api.usuario(), 20000);
  } catch (e) {
    mostrar("vista-ingreso");
    $("#error-ingreso").hidden = false;
    $("#error-ingreso").textContent = "No se pudo conectar con la base de datos desde esta red. Revisá la conexión y recargá la página; si estás en una red de empresa, puede estar bloqueando el acceso.";
    return;
  }
  prepararIngreso();
  if (!S.usuario || new URLSearchParams(location.search).get("token")) return mostrar("vista-ingreso");
  await entrarApp();
}

function prepararIngreso() {
  let modo = "entrar";
  const poner = (m) => {
    modo = m;
    $("#tab-entrar").setAttribute("aria-selected", m === "entrar");
    $("#tab-crear").setAttribute("aria-selected", m === "crear");
    $("#campo-nombre").hidden = m !== "crear";
    $("#campo-repetir").hidden = m !== "crear";
    $("#form-ingreso").password2.required = m === "crear";
    $("#boton-ingreso").textContent = m === "crear" ? "Crear cuenta" : "Ingresar";
    $("#form-ingreso").password.autocomplete = m === "crear" ? "new-password" : "current-password";
    $("#error-ingreso").hidden = true;
  };
  $("#tab-entrar").onclick = () => poner("entrar");
  $("#tab-crear").onclick = () => poner("crear");
  $("#form-ingreso").onsubmit = async (ev) => {
    ev.preventDefault();
    const f = ev.target, b = $("#boton-ingreso");
    $("#error-ingreso").hidden = true;
    if (modo === "crear" && !CORREO_ANTEL.test(f.email.value.trim())) {
      $("#error-ingreso").textContent = "Solo se pueden crear cuentas con un correo @antel.com.uy o @mail.antel.com.uy.";
      $("#error-ingreso").hidden = false;
      f.email.focus();
      return;
    }
    if (modo === "crear" && f.password.value !== f.password2.value) {
      $("#error-ingreso").textContent = "Las dos contraseñas no coinciden. Escribilas de nuevo.";
      $("#error-ingreso").hidden = false;
      f.password2.value = ""; f.password2.focus();
      return;
    }
    b.disabled = true;
    try {
      S.usuario = modo === "crear"
        ? await S.api.crearCuenta(f.email.value.trim(), f.password.value, f.nombre.value.trim() || f.email.value.trim())
        : await S.api.entrar(f.email.value.trim(), f.password.value);
      if (S.usuario === "CODIGO") { S.usuario = null; return pedirCodigo(f.email.value.trim(), f.password.value, modo === "crear"); }
      if (!S.usuario) throw new Error("No se pudo iniciar sesión. Revisá el correo y la contraseña.");
      await entrarApp();
    } catch (e) {
      $("#error-ingreso").textContent = traducir(e.message);
      $("#error-ingreso").hidden = false;
    } finally {
      b.disabled = false;
    }
  };
  // ---- olvidé mi contraseña
  const verForm = (id) => {
    for (const f of ["form-ingreso", "form-codigo", "form-olvido", "form-nueva"]) $("#" + f).hidden = f !== id;
    document.querySelector("#vista-ingreso .pestanas").hidden = id !== "form-ingreso";
  };
  // ---- confirmar el correo con el código que manda Neon (si está activado «Verify at Sign-up»)
  const pedirCodigo = (email, password, nueva) => {
    const f = $("#form-codigo");
    f.reset(); $("#error-codigo").hidden = true; $("#ok-codigo").hidden = true;
    $("#codigo-texto").innerHTML = `${nueva ? "Cuenta creada. " : "Todavía no confirmaste tu correo. "}Te mandamos un código de 6 números a <b>${esc(email)}</b>: escribilo acá. Si no llega en un par de minutos, revisá el correo no deseado.`;
    verForm("form-codigo");
    f.otp.focus();
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const b = f.querySelector("button[type=submit]");
      b.disabled = true; $("#error-codigo").hidden = true; $("#ok-codigo").hidden = true;
      try {
        S.usuario = await S.api.confirmarCorreo(email, f.otp.value.trim(), password);
        if (S.usuario === "CODIGO" || !S.usuario) throw new Error("Correo confirmado. Ingresá con tu contraseña.");
        verForm("form-ingreso");
        await entrarApp();
      } catch (e) {
        $("#error-codigo").textContent = traducir(e.message); $("#error-codigo").hidden = false;
        if (/confirmado/.test(e.message)) { verForm("form-ingreso"); $("#error-ingreso").textContent = e.message; $("#error-ingreso").hidden = false; }
      } finally { b.disabled = false; }
    };
    $("#reenviar-codigo").onclick = async (ev) => {
      ev.target.disabled = true; $("#error-codigo").hidden = true;
      try { await S.api.reenviarCodigo(email); $("#ok-codigo").textContent = "Te mandamos un código nuevo. El anterior ya no sirve."; $("#ok-codigo").hidden = false; }
      catch (e) { $("#error-codigo").textContent = traducir(e.message); $("#error-codigo").hidden = false; }
      finally { setTimeout(() => (ev.target.disabled = false), 30000); }
    };
    $("#codigo-volver").onclick = () => verForm("form-ingreso");
  };
  $("#olvide").onclick = () => { $("#form-olvido").email.value = $("#form-ingreso").email.value; verForm("form-olvido"); };
  $("#volver-ingreso").onclick = () => verForm("form-ingreso");
  $("#form-olvido").onsubmit = async (ev) => {
    ev.preventDefault();
    const f = ev.target, b = f.querySelector("button[type=submit]");
    b.disabled = true; b.textContent = "Enviando…"; $("#error-olvido").hidden = true; $("#ok-olvido").hidden = true;
    try {
      await Promise.race([
        S.api.pedirReseteo(f.email.value.trim(), location.origin + location.pathname),
        new Promise((_, no) => setTimeout(() => no(new Error("El servidor no respondió. Probá de nuevo en un rato.")), 20000)),
      ]);
      $("#ok-olvido").textContent = `Si ${f.email.value.trim()} tiene cuenta, te llega un correo con el enlace. Revisá también la carpeta de spam.`;
      $("#ok-olvido").hidden = false;
    } catch (e) { $("#error-olvido").textContent = traducir(e.message) || "No se pudo enviar el correo."; $("#error-olvido").hidden = false; }
    finally { b.disabled = false; b.textContent = "Enviar enlace"; }
  };
  const q = new URLSearchParams(location.search);
  if (q.get("error")) {
    $("#error-ingreso").textContent = "El enlace para cambiar la contraseña no es válido o ya venció. Pedí uno nuevo.";
    $("#error-ingreso").hidden = false;
  }
  if (q.get("token")) {
    verForm("form-nueva");
    $("#form-nueva").onsubmit = async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      if (f.password.value !== f.password2.value) {
        $("#error-nueva").textContent = "Las dos contraseñas no coinciden."; $("#error-nueva").hidden = false; return;
      }
      try {
        await S.api.nuevaContrasena(q.get("token"), f.password.value);
        history.replaceState(null, "", location.pathname);
        verForm("form-ingreso");
        $("#error-ingreso").hidden = true;
        aviso("Contraseña cambiada. Ingresá con la nueva.");
      } catch (e) {
        $("#error-nueva").textContent = /invalid|expired/i.test(e.message)
          ? "El enlace no es válido o ya venció. Pedí uno nuevo desde Olvidé mi contraseña." : traducir(e.message);
        $("#error-nueva").hidden = false;
      }
    };
  }
  const salir = salirCuenta;
  $("#salir").onclick = salir;
  $("#salir-pendiente").onclick = salir;
}

function traducir(m = "") {
  if (/invalid otp|invalid.?code/i.test(m)) return "El código no es correcto. Revisá el último correo que te llegó.";
  if (/otp expired|expired/i.test(m) && /otp|code/i.test(m)) return "El código venció. Tocá «Mandarme otro código».";
  if (/too many attempts|too many requests|rate limit/i.test(m)) return "Demasiados intentos. Esperá unos minutos y pedí otro código.";
  if (/invalid email or password|invalid credentials/i.test(m)) return "El correo o la contraseña no coinciden.";
  if (/already exists|already registered/i.test(m)) return "Ya hay una cuenta con ese correo. Usá Ingresar.";
  if (/password.*(short|least)/i.test(m)) return "La contraseña tiene que tener al menos 8 caracteres.";
  if (/fetch|network/i.test(m)) return "No hay conexión con el servidor. Probá de nuevo en unos segundos.";
  return m;
}

async function entrarApp() {
  try {
    S.perfil = await conTiempo(S.api.perfil(), 20000);
  } catch (e) {
    S.perfil = null;
    if (sinRed(e)) {
      // no es que la cuenta no esté habilitada: no hay conexión con la base
      mostrar("vista-ingreso");
      $("#error-ingreso").hidden = false;
      $("#error-ingreso").textContent = "No se pudo conectar con la base de datos desde esta red. Probá de nuevo; si estás en una red de empresa, puede estar bloqueando el acceso.";
      return;
    }
  }
  if (!S.perfil) {
    $("#correo-pendiente").textContent = S.usuario?.email || "";
    $("#pendiente-no-antel").hidden = CORREO_ANTEL.test(S.usuario?.email || "");
    return mostrar("vista-pendiente");
  }
  // si entra otra persona en este dispositivo, no se mezclan los datos guardados
  const g = leerJSON(CLAVE_DATOS);
  if (g && g.email !== S.usuario?.email) borrarGuardado();
  S.verificado = true;
  mostrarApp();
  aplicarCandados(normalizarCandados(leerJSON(CLAVE_CANDADOS)));
  cargarCandados().catch(() => {});
  // la base borra una vez por semana las fotos y audios de entradas borradas hace más de 30 días (sql/parte66)
  setTimeout(() => S.api.limpiezaSemanal?.().catch(() => {}), 15000);
  await cargar();
}

function ponerUsuario() {
  $("#nombre-usuario").textContent = S.perfil.nombre;
  $("#boton-usuarios").hidden = !S.perfil.admin;
  $("#boton-historial").hidden = !S.perfil.admin;
  ponerModo();
}

// ------------------------------------------------------------ Proyectos OICI / Mantenimiento OICI
// Todos ven los dos modos; cada uno edita solo en el de su sector (el jefe y el administrador, en los dos).
function ponerModo() {
  const mant = S.modo === "mant";
  document.querySelectorAll("[data-modo-app]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modoApp === S.modo)));
  $("#vista-app").classList.toggle("modo-mant", mant);
  $("#boton-nuevo").hidden = !editor();   // en Mantenimiento: ingresar estructuras existentes
  $("#boton-poligono").hidden = mant || !editor();
  $("#abrir-tabla").hidden = false;
  document.title = mant ? "Mantenimiento OICI" : "Proyectos OICI";
  requestAnimationFrame(ajustarModos);
}
// Si en la barra no entran los dos títulos (celular con botones de editor), queda solo el activo, con ⇄ para cambiar
function ajustarModos() {
  const barra = $(".barra");
  if (!barra) return;
  barra.classList.remove("compacta", "agrupada", "desborda");
  // ¿el último botón de la derecha se sale de la barra?
  const modos = barra.querySelector(".modos");
  const seSale = () => {
    const botones = [...barra.querySelectorAll(".usuario > *")].filter((x) => x.offsetParent);
    const derecha = Math.max(0, ...botones.map((x) => x.getBoundingClientRect().right));
    return derecha > Math.min(barra.getBoundingClientRect().right, innerWidth) - 2 || barra.scrollWidth > barra.clientWidth + 1
      || (modos && modos.scrollWidth > modos.clientWidth + 1);
  };
  // si no entra: 1) el selector de sección muestra solo la activa; 2) «+ Nuevo punto» y «+ Nuevo polígono» pasan a un «+»
  // con menú; 3) si aun así no entra, la fila de botones se puede deslizar con el dedo
  const hayNuevos = ["#boton-nuevo", "#boton-poligono"].some((q) => !barra.querySelector(q)?.hidden);
  barra.querySelector(".menu-mas-caja").hidden = !hayNuevos;
  if (seSale()) barra.classList.add("compacta");
  if (hayNuevos && seSale()) barra.classList.add("agrupada");
  if (seSale()) barra.classList.add("desborda");
  const compacta = barra.classList.contains("compacta");
  document.querySelectorAll("[data-modo-app]").forEach((b) => {
    const activo = b.dataset.modoApp === S.modo, otro = S.modo === "mant" ? "Proyectos" : "Mantenimiento";
    b.title = activo ? (compacta ? `Tocá para pasar a ${otro}` : "") : `Pasar a ${b.dataset.modoApp === "mant" ? "Mantenimiento" : "Proyectos"}`;
  });
}
addEventListener("resize", () => requestAnimationFrame(ajustarModos));
// menú «+» (barra angosta): Nuevo punto / Nuevo polígono
function cerrarMenuMas() { const m = $("#menu-mas"); if (m && !m.hidden) { m.hidden = true; $("#boton-mas").setAttribute("aria-expanded", "false"); } }
document.addEventListener("click", (e) => {
  const bm = e.target.closest?.("#boton-mas");
  if (bm) {
    const m = $("#menu-mas");
    if (!m.hidden) return cerrarMenuMas();
    m.querySelectorAll("[data-mas]").forEach((it) => (it.hidden = !!document.getElementById(it.dataset.mas)?.hidden));
    const r = bm.getBoundingClientRect();   // fijo en pantalla: la barra recorta lo que se sale
    m.style.top = Math.round(r.bottom + 6) + "px"; m.style.right = Math.max(8, Math.round(innerWidth - r.right)) + "px";
    m.hidden = false; bm.setAttribute("aria-expanded", "true");
    m.querySelector("[data-mas]:not([hidden])")?.focus();
    return;
  }
  const it = e.target.closest?.("[data-mas]");
  if (it) { cerrarMenuMas(); document.getElementById(it.dataset.mas)?.click(); return; }
  if (!e.target.closest?.("#menu-mas")) cerrarMenuMas();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarMenuMas(); });
function cambiarModo(m) {
  if (m === S.modo) return;
  if (S.abierta) { S.abierta = null; $("#ficha").hidden = true; fichaAlCostado(false); }
  if (!$("#tabla").hidden) cerrarTabla();
  S.modo = m;
  ponerModo();
  if (UI.modo === "capas") $("#titulo-panel").textContent = m === "mant" ? "Capas de mantenimiento" : TITULOS_PANEL.capas;
  pintar();
  if (m === "mant" && S.mantFalta) aviso("Para ver Mantenimiento falta preparar la base: corré sql/parte45_mantenimiento.sql en Neon y tocá Refresh schema cache.", true, 9000);
}
function notaMantenimiento() {
  if (S.mantFalta) return `<p class="nota aviso-filtro">Falta preparar la base para Mantenimiento (sql/parte45_mantenimiento.sql).</p>`;
  const sin = (S.datos.mant || []).filter((o) => !o.fecha_rd).length;
  return `<p class="nota aviso-filtro">Estructuras con recepción definitiva. La próxima inspección toca 3 años después de la última realizada, o de la recepción definitiva si todavía no hubo.${sin ? ` ${sin === 1 ? "Una no tiene" : `${sin} no tienen`} cargada la fecha de RD: se carga en su ficha.` : ""}</p>`;
}
// Vuelve a pedir las estructuras de mantenimiento (después de confirmar un mantenimiento, la RD o los planos)
async function refrescarMant() {
  try {
    S.datos.mant = (await S.api.mantenimiento()) || [];
    S.mantFalta = false;
    guardarDatos();
    if (S.abierta?.tipo === "mant" && !$("#ficha").hidden) await abrirFichaMant(S.abierta.id);
    else pintar();
  } catch (e) { if (!sinRed(e)) aviso(e.message === "FALTA_MANTENIMIENTO" ? "Falta preparar la base para Mantenimiento." : e.message, true); }
}

// Ficha de mantenimiento: lo de la lista al instante; el cuaderno y las inspecciones realizadas, cuando llegan
async function abrirFichaMant(id) {
  const o = (S.datos.mant || []).find((x) => x.id === id);
  if (!o) return aviso("Esa estructura no está en mantenimiento.", true);
  const nueva = S.abierta?.tipo !== "mant" || S.abierta.id !== id;
  S.abierta = { tipo: "mant", id };
  if (nueva || S.fm?.id !== id) S.fm = { id, notas: null, hechos: null };
  $("#ficha").hidden = false;
  fichaAlCostado(true);
  pintarFichaMant(o);
  pintar();
  const m = S.marcadores.get(`mant:${id}`);
  if (nueva && m && window.innerWidth > 760) S.mapa.panTo(m.getLatLng());
  try {
    const [notas, hechos, meds] = await conTiempo(Promise.all([
      S.api.cuaderno("estructura", id),
      S.api.mantenimientos(id).catch((e) => { if (e.message === "FALTA_PARTE46") return "falta"; throw e; }),
      S.api.mediciones(id).catch(() => null)]), 20000);
    if (S.abierta?.tipo !== "mant" || S.abierta.id !== id) return;
    S.fm = { id, notas: (notas || []).filter((n) => n.origen === "mantenimiento"), hechos, meds };
    const viva = (S.datos.mant || []).find((x) => x.id === id) || o;
    const alto = $("#ficha").scrollTop, borrador = $("#form-nota textarea")?.value;
    pintarFichaMant(viva);
    if (borrador) $("#form-nota textarea").value = borrador;
    $("#ficha").scrollTop = alto;
  } catch (e) { if (!sinRed(e)) aviso(e.message, true); }
}

// Requisitos para marcar una inspección (sql/parte67): desde la inspección anterior (o la RD) hasta la fecha que se marca,
// una entrada en el cuaderno de mantenimiento, la verticalidad y, en los mástiles, las tensiones (mediciones de mantenimiento).
function requisitosInspeccion(o, fechaIso, hechos, notas, meds) {
  const f10 = (v) => (v ? String(v).slice(0, 10) : "");
  const lista = Array.isArray(hechos) ? hechos : [];
  const ant = lista.map((h) => f10(h.fecha)).filter((f) => f < fechaIso).sort().pop();
  const desde = ant ? new Date(new Date(ant + "T12:00:00").getTime() + 864e5).toISOString().slice(0, 10) : (f10(o.fecha_rd) || null);
  const enRango = (f) => { f = f10(f); return !!f && f <= fechaIso && (!desde || f >= desde); };
  const mastil = tipoEstructura(o) === "mastil";
  const med = (re) => (meds || []).some((m) => m.origen === "mantenimiento" && re.test(m.tipo) && enRango(m.fecha));
  const items = [
    { k: "cuaderno", t: "Entrada en el cuaderno de mantenimiento", ok: (notas || []).some((n) => n.origen === "mantenimiento" && enRango(n.fecha)), accion: "Agregar" },
    { k: "vert", t: "Medición de verticalidad", ok: med(/^verticalidad_/), accion: "Medir", tipo: mastil ? "verticalidad_mastil" : "verticalidad_monopolo" },
    ...(mastil ? [{ k: "tens", t: "Medición de tensiones", ok: med(/^tension_riendas$/), accion: "Medir", tipo: "tension_riendas" }] : []),
  ];
  return { desde, items, completo: items.every((x) => x.ok), cargando: notas == null || meds == null || !Array.isArray(hechos) };
}
const ICO_OK = '<svg class="req-ico ok" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/></svg>';
const ICO_FALTA = '<svg class="req-ico falta" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>';

function pintarFichaMant(o) {
  const cat = categoriaMant(o), c = CAT[cat], d = diasAProxima(o);
  const detalle = d == null ? "falta la fecha de recepción definitiva" : d < 0 ? `vencida hace ${-d} día${d === -1 ? "" : "s"}` : d === 0 ? "toca hoy" : `faltan ${d} día${d === 1 ? "" : "s"}`;
  const puedeMant = editorMant(), puedeDatos = editorMant() || editorObra();
  const { notas, hechos, meds } = S.fm?.id === o.id ? S.fm : { notas: null, hechos: null, meds: null };
  const f10 = (v) => (v ? String(v).slice(0, 10) : "");
  // hitos de mantenimiento: la RD, los realizados (los 3 últimos a la vista) y el próximo (calculado, no se guarda)
  const lista = Array.isArray(hechos) ? hechos : [];
  const n = lista.length, visibles = S.fm?.todos ? lista : lista.slice(0, 3);
  const realizado = (h, k) => `<div class="hito hecho mant-hecho" data-mant="${h.id}">
      <input type="checkbox" checked ${puedeMant ? 'data-destildar title="Destildá para deshacerla"' : "disabled"} aria-label="Inspección ${k} realizada">
      <span class="nom">Inspección ${k}${h.autor ? ` <small>· ${esc(h.autor)}</small>` : ""}</span>
      <span class="fecha-hecho">${fecha(f10(h.fecha))}</span></div>`;
  const toca = cat === "m_vencida" || cat === "m_pronto";
  const proximo = !o.proxima_medicion ? ""
    : toca ? (() => {
      const rq = requisitosInspeccion(o, hoy(), hechos, notas, meds);
      const listo = !rq.cargando && rq.completo;
      return `<div class="hito mant-proximo${cat === "m_vencida" ? " vencido" : ""}" id="mant-proximo">
        <input type="checkbox" ${puedeMant && listo ? "" : "disabled"} aria-label="Confirmar inspección ${n + 1}" ${listo ? "" : 'title="Falta lo necesario para marcarla"'}>
        <span class="nom">Inspección ${n + 1}</span>
        <span class="pend">${cat === "m_vencida" ? "vencida" : "prevista"} ${fecha(f10(o.proxima_medicion))}</span></div>
      <div class="insp-requisitos${listo ? " completo" : ""}" aria-live="polite">
        <p class="req-titulo">${rq.cargando ? "Revisando lo que se cargó…" : listo ? "Tiene todo lo necesario: ya se puede marcar." : `Para marcarla hace falta${rq.desde ? `, desde el ${fecha(rq.desde)}` : ""}:`}</p>
        ${rq.cargando ? "" : `<ul>${rq.items.map((x) => `<li class="${x.ok ? "ok" : "falta"}">${x.ok ? ICO_OK : ICO_FALTA}<span>${x.t}</span>${!x.ok && puedeMant ? `<button type="button" class="boton boton-chico" data-req="${x.k}"${x.tipo ? ` data-tipo="${x.tipo}"` : ""}>${x.accion}</button>` : ""}</li>`).join("")}</ul>`}
      </div>`;
    })()
    : `<p class="nota mant-siguiente">Próxima inspección: <b>${fecha(f10(o.proxima_medicion))}</b>. Aparece para confirmar 6 meses antes.</p>`;
  const hitos = hechos === "falta" ? `<p class="nota">Para confirmar inspecciones falta preparar la base (sql/parte46_mantenimiento_hitos.sql).</p>`
    : `<div class="hito${o.fecha_rd ? " hecho" : ""}">
        <input type="checkbox" ${o.fecha_rd ? "checked" : ""} disabled aria-label="Recepción definitiva">
        <span class="nom">Recepción definitiva</span>
        ${puedeDatos ? `<input type="date" id="fecha-rd" value="${esc(f10(o.fecha_rd))}" aria-label="Fecha de recepción definitiva">`
          : `<span class="${o.fecha_rd ? "fecha-hecho" : "pend"}">${o.fecha_rd ? fecha(f10(o.fecha_rd)) : "sin fecha"}</span>`}</div>
      ${hechos == null ? `<p class="nota">Cargando las inspecciones…</p>` : [...visibles].reverse().map((h) => realizado(h, n - lista.indexOf(h))).join("")}
      ${n > visibles.length ? `<button type="button" class="enlace" id="mant-todos">Ver los ${n - visibles.length} anteriores</button>` : ""}
      ${hechos == null ? "" : proximo}`;
  const planosFila = `<dt>Planos</dt><dd class="planos-fila">${o.planos ? `<a href="${esc(o.planos)}" target="_blank" rel="noopener">Abrir carpeta</a>` : "—"}
      ${puedeDatos ? `<button type="button" class="lapiz chico" id="editar-planos" aria-label="Cambiar el enlace de planos" title="Pegar o cambiar el enlace de planos">${ICONO.editar}</button>` : ""}</dd>`;
  const datos = [["Nombre", o.nombre], ["Estructura", o.estructura], ["Licitación", o.licitacion], ["Año", o.anio],
    ["Director de obra", o.director_obra], ["Fin de obra", fecha(f10(o.fecha_fin))],
    ["Mediciones", `${o.mediciones_mant || 0} de mantenimiento · ${o.mediciones_obra || 0} de obra${o.ultima_medicion ? ` · última ${fecha(f10(o.ultima_medicion))}` : ""}`]];
  const ficha = $("#ficha");
  ficha.innerHTML = `
    <div class="ficha-cabeza">
      ${barraCerrar("Volver a la lista")}
      <div class="codigo-fila"><p class="codigo">${esc(o.codigo)}</p>${candadoHtml("estructura", o, editorObra())}</div>
      <p class="tipo-obra">Estructura en mantenimiento${o.nombre ? ` · <b class="nombre-estructura">${esc(o.nombre)}</b>` : ""}</p>
      <p class="etapa-actual">${simbolo("mant", o, cat)}${esc(c.nombre)} <small>${esc(detalle)}</small></p>
      <div class="atajos">
        ${atajo(o.planos, "planos", "Planos")}
        ${atajo(o.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${o.lat}%2C${o.lon}&travelmode=driving` : "", "maps", "Maps")}
        ${atajo(o.lat != null ? `https://waze.com/ul?ll=${o.lat},${o.lon}&navigate=yes` : "", "waze", "Waze")}
      </div>
    </div>
    ${herramientasBloque("estructura", o)}
    <div class="ficha-bloque">
      <h2>Inspecciones</h2>
      ${hitos}
      ${puedeMant ? "" : `<p class="nota">Tu usuario es de solo lectura en Mantenimiento.</p>`}
    </div>
    <div class="ficha-bloque">
      <div class="bloque-titulo"><h2>Cuaderno de mantenimiento</h2>
</div>
      ${barraCuadernoHtml(puedeMant, notas)}
      ${notas == null ? `<p class="nota">Cargando el cuaderno…</p>` : notas.length ? notas.map((x) => entradaHtml(x, puedeMant)).join("")
        : `<p class="nota">Todavía no hay entradas de mantenimiento.${puedeMant ? " Agregá la primera con «Agregar al cuaderno»." : ""}</p>`}
    </div>
    <div class="ficha-bloque">
      <h2>Datos de la estructura</h2>
      <dl class="datos">${datos.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v ?? "—") || "—"}</dd>`).join("")}${planosFila}</dl>
      <button type="button" class="enlace" id="ver-en-obra">Ver su ficha de obra (hitos y cuaderno de obra)</button>
    </div>`;
  enlazarCerrar(ficha, cerrarFicha);
  enlazarCandado(ficha, "estructura", o, editorObra());
  enlazarHerramientas(ficha, "estructura", o);
  const volver = () => abrirFichaMant(o.id);
  ficha.querySelectorAll("[data-req]").forEach((b) => (b.onclick = () => {
    if (b.dataset.req === "cuaderno") ventanaNota({ tipo: "estructura", o, origen: "mantenimiento", volver, placeholder: "Qué se revisó, qué se hizo o qué falta" });
    else abrirMediciones(o, b.dataset.tipo);
  }));
  // fecha de RD
  const rd = $("#fecha-rd", ficha);
  // se guarda con la fecha completa, al salir del campo o con Enter
  if (rd) alCambiarFecha(rd, async () => {
    if (!navigator.onLine) return aviso("Para cambiar la fecha hace falta conexión.", true);
    rd.disabled = true;
    try {
      await S.api.mantFechaRD(o.id, rd.value || null);
      aviso(rd.value ? `Recepción definitiva: ${fecha(rd.value)}` : "Fecha de recepción definitiva borrada");
      await refrescarMant();
    } catch (e) { aviso(e.message, true, 8000); rd.disabled = false; }
  });
  // confirmar la próxima inspección: se tilda, se elige la fecha (hoy, salvo que se cambie) y se confirma
  const px = $("#mant-proximo", ficha);
  const chk = px?.querySelector("input[type=checkbox]");
  if (chk && puedeMant) chk.onchange = () => {
    if (!chk.checked) return pintarFichaMant(o);
    px.querySelector(".pend").outerHTML = `<span class="mant-confirmar"><input type="date" value="${hoy()}" max="${hoy()}" aria-label="Fecha en que se hizo">
      <button type="button" class="boton boton-primario boton-chico">Confirmar</button></span>`;
    const f = px.querySelector("input[type=date]"), b = px.querySelector(".mant-confirmar .boton");
    f.focus();
    b.onclick = async () => {
      if (!f.value) return f.focus();
      if (!navigator.onLine) return aviso("Para confirmar el mantenimiento hace falta conexión.", true);
      if ((Array.isArray(hechos) ? hechos : []).some((h) => f10(h.fecha) === f.value)) return aviso(`Esta estructura ya tiene una inspección el ${fecha(f.value)}.`, true, 7000);
      const rq = requisitosInspeccion(o, f.value, hechos, notas, meds);
      if (!rq.cargando && !rq.completo)
        return aviso(`Para marcarla el ${fecha(f.value)} falta: ${rq.items.filter((x) => !x.ok).map((x) => x.t.toLowerCase()).join(", ")}${rq.desde ? ` (desde el ${fecha(rq.desde)})` : ""}.`, true, 9000);
      b.disabled = true;
      try {
        await S.api.mantRealizado(o.id, f.value, f10(o.proxima_medicion) || null);
        aviso(`Inspección ${n + 1} realizada el ${fecha(f.value)}. La próxima, en 3 años.`);
        S.fm.hechos = null;
        await refrescarMant();
      } catch (e) { aviso(e.message, true, 8000); b.disabled = false; }
    };
  };
  // deshacer una inspección confirmada por error: destildándola, o desde el menú (mantener apretado o clic derecho)
  const deshacerInsp = async (el) => {
    const h = lista.find((x) => String(x.id) === el.dataset.mant);
    if (!h || !(await confirmar(`¿Deshacer la inspección del ${fecha(f10(h.fecha))}? Vuelve a quedar pendiente.`))) return false;
    try { await S.api.mantDeshacer(h.id); aviso("Inspección deshecha"); S.fm.hechos = null; await refrescarMant(); return true; }
    catch (e) { aviso(e.message, true, 8000); return false; }
  };
  if (puedeMant) ficha.querySelectorAll("[data-mant]").forEach((el) => {
    mantenerParaMenu(el, () => [["Deshacer esta inspección", () => deshacerInsp(el), true]]);
    const c = el.querySelector("[data-destildar]");
    if (c) c.onchange = async () => { c.disabled = true; if (!(await deshacerInsp(el))) { c.checked = true; c.disabled = false; } };
  });
  const todos = $("#mant-todos", ficha);
  if (todos) todos.onclick = () => { S.fm.todos = true; pintarFichaMant(o); };
  // enlace de planos (el mismo de la ficha de obra)
  const ep = $("#editar-planos", ficha);
  if (ep) ep.onclick = () => {
    const dd = ep.closest("dd");
    dd.innerHTML = `<form class="planos-form"><input type="url" name="url" value="${esc(o.planos || "")}" placeholder="https://…" aria-label="Enlace de la carpeta de planos">
      <button class="boton boton-chico" type="button" data-cancelar>Cancelar</button><button class="boton boton-chico boton-primario" type="submit">Guardar</button></form>`;
    const f = dd.querySelector("form");
    f.url.focus(); f.url.select();
    f.querySelector("[data-cancelar]").onclick = () => pintarFichaMant(o);
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const url = f.url.value.trim();
      if (url && !/^https?:\/\//i.test(url)) return aviso("El enlace tiene que empezar con http:// o https://", true);
      f.querySelectorAll("button").forEach((x) => (x.disabled = true));
      try {
        await S.api.mantPlanos(o.id, url || null);
        const base = S.datos.estructura.find((y) => y.id === o.id);
        if (base) base.planos = url || null;
        aviso(url ? "Enlace de planos guardado" : "Enlace de planos borrado");
        await refrescarMant();
      } catch (e) { aviso(e.message, true, 8000); f.querySelectorAll("button").forEach((x) => (x.disabled = false)); }
    };
  };
  // cuaderno de mantenimiento
  enlazarCuaderno(ficha, { tipo: "estructura", o, notas, puede: puedeMant, origen: "mantenimiento", volver: () => abrirFichaMant(o.id), placeholder: "Qué se revisó, qué se hizo o qué falta" });
  const xc = $("#exportar-cuaderno", ficha);
  if (xc) xc.onclick = () => exportarCuadernos(xc, { estructura: new Set([o.id]) }, o, "mantenimiento");
  $("#ver-en-obra", ficha).onclick = () => { const id = o.id; cambiarModo("obra"); abrirFicha("estructura", id); };
}

function mostrarApp() {
  setTimeout(pintarPend, 0);
  mostrar("vista-app");
  ponerUsuario();
  if (S.appLista) return;
  S.appLista = true;
  // quien tiene obras entra viendo las suyas (después puede apagar «Mis obras» en Filtros)
  // quien tiene obras entra viendo las suyas la primera vez; después, como lo dejó
  if (conObras() && S.perfil.iniciales_do) {
    const g = leerJSON(CLAVE_ESTADO);
    S.f.mias = typeof g?.mias === "boolean" ? g.mias : true;
  }
  // modo: como lo dejó en este dispositivo; la primera vez, el de su sector
  const g0 = leerJSON(CLAVE_ESTADO);
  S.modo = g0?.modo === "obra" || g0?.modo === "mant" ? g0.modo : sectorDe() === "mantenimiento" ? "mant" : "obra";
  document.querySelectorAll("[data-modo-app]").forEach((b) => (b.onclick = () => {
    // en la barra compacta solo se ve el activo: tocarlo pasa al otro
    if (b.dataset.modoApp !== S.modo) return cambiarModo(b.dataset.modoApp);
    if ($(".barra").classList.contains("compacta")) cambiarModo(S.modo === "mant" ? "obra" : "mant");
  }));
  $("#mi-do").onclick = () => preguntarDO(true);
  $("#boton-nuevo").onclick = abrirNuevo;
  $("#boton-poligono").onclick = () => abrirDibujo(DIB.ultimoDestino || "triangulo");
  document.addEventListener("paste", alPegar);
  $("#recargar").onclick = () => {
    $("#recargar").classList.add("girando");
    if (navigator.onLine) { try { localStorage.removeItem(CLAVE_DATOS); } catch (e) { /* nada */ } }
    location.reload();
  };
  $("#boton-usuarios").onclick = abrirAdmin;
  $("#boton-plantillas").onclick = abrirPlantillasAdmin;
  $("#boton-firmas").onclick = abrirFirmasAdmin;
  $("#boton-candados").onclick = abrirCandadosAdmin;
  // cambiar el nombre propio (sql/parte40)
  const fNom = $("#form-mi-nombre");
  const verFormNombre = (si) => { fNom.hidden = !si; $("#cambiar-nombre").hidden = si; if (si) { fNom.nombre.value = S.perfil.nombre || ""; fNom.nombre.select(); } };
  $("#cambiar-nombre").onclick = () => verFormNombre(true);
  $("#cancelar-nombre").onclick = () => verFormNombre(false);
  fNom.onsubmit = async (ev) => {
    ev.preventDefault();
    const nuevo = fNom.nombre.value.trim(), b = fNom.querySelector("button[type=submit]");
    if (nuevo === S.perfil.nombre) return verFormNombre(false);
    if (!navigator.onLine) return aviso("Para cambiar el nombre hace falta conexión.", true);
    b.disabled = true;
    try {
      S.perfil.nombre = (await S.api.cambiarMiNombre(nuevo)) || nuevo;
      $("#nombre-usuario").textContent = S.perfil.nombre;
      guardarDatos(); verFormNombre(false);
      aviso("Nombre cambiado. Lo que ya firmaste ahora aparece con el nombre nuevo.");
    } catch (e) { aviso(e.message, true); }
    finally { b.disabled = false; }
  };
  $("#boton-historial").onclick = () => abrirHistorial();
  $("#boton-perfiles").onclick = () => abrirPerfiles(null, cerrarMedicion);
  $("#boton-catalogo").onclick = () => abrirCatalogo(cerrarMedicion);
  // desde Mantenimiento se exportan los cuadernos de mantenimiento; desde Seguimiento, los de obra
  $("#boton-cuadernos").onclick = (ev) => exportarCuadernos(ev.currentTarget, null, null, S.modo === "mant" ? "mantenimiento" : "obra");
  $("#salir").onclick = salirCuenta;
  $("#estado-datos").onclick = () => { if (S.estadoRed === "sinred") actualizar(); };
  $("#actualizar-ahora").onclick = async () => { await actualizar(); pintarAjustes(); };
  $("#abrir-tabla").onclick = abrirTabla;
  prepararMapa();
  prepararPanel();
  pintar();
  // al volver la señal, o al volver a la app después de un rato, se actualiza sola
  addEventListener("online", () => actualizar());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - (S.datosDe || 0) > 5 * 60e3) actualizar();
  });
}

// Si no se pudo actualizar, se vuelve a intentar sola: a los 10 s, 30 s, 1 min y 2 min.
function reintentarLuego() {
  const esperas = [10, 30, 60, 120];
  S.reintentos = (S.reintentos || 0);
  if (S.reintentos >= esperas.length || S.timerReintento) return;
  const s = esperas[S.reintentos++];
  S.timerReintento = setTimeout(() => { S.timerReintento = null; actualizar(); }, s * 1000);
}
function anotarError(e) {
  S.ultimoError = { texto: String(e?.message || e).slice(0, 200), hora: new Date().toLocaleTimeString("es-UY", { hour: "2-digit", minute: "2-digit", hour12: false }) };
}

// Revisa la sesión (si arrancó con lo guardado) y trae los datos nuevos.
async function actualizar() {
  if (S.actualizando) return;
  S.actualizando = true;
  try {
    estadoDatos("actualizando");
    if (!S.api) {
      try { S.api = envolverApi(await conTiempo(crearApi(), 30000)); prepararIngreso(); }
      catch (e) { S.api = null; anotarError(e); reintentarLuego(); return estadoDatos("sinred"); }
    }
    if (!S.verificado) {
      let u;
      try { u = await conTiempo(S.api.usuario(), 30000); } catch (e) { anotarError(e); reintentarLuego(); return estadoDatos("sinred"); }
      if (!u) {
        if (!navigator.onLine) return estadoDatos("sinred");
        estadoDatos(null);
        return mostrar("vista-ingreso"); // la sesión venció: hay que volver a ingresar
      }
      if (u.email !== S.usuario.email) { borrarGuardado(); location.reload(); return; }
      S.usuario = u;
      let p;
      try { p = await conTiempo(S.api.perfil(), 30000); } catch (e) { anotarError(e); reintentarLuego(); return estadoDatos("sinred"); }
      if (!p) { borrarGuardado(); location.reload(); return; } // le quitaron el acceso
      S.perfil = p;
      S.verificado = true;
      ponerUsuario();
      cargarCandados().catch(() => {});
    }
    await cargar();
  } finally {
    S.actualizando = false;
  }
}

// Si una capa que tenía datos vuelve vacía, casi seguro el pedido salió sin sesión (la sesión se estaba
// renovando al abrir la web): se pide de nuevo un par de veces antes de dar por buena la capa vacía.
async function traerSinVaciar(pedir, antes, nombre) {
  let r = await pedir();
  for (let i = 0; i < 3 && (!r || !r.length) && antes?.length; i++) {
    anotarError(new Error(`${nombre} llegó vacía (antes había ${antes.length}): reintento ${i + 1}`));
    await new Promise((ok) => setTimeout(ok, 1200 * (i + 1)));
    await S.api.sesionLista?.().catch(() => {});
    r = await pedir();
  }
  return r;
}

// Una sola carga a la vez: si se pide otra mientras tanto, se hace una más al terminar
// (así una respuesta vieja nunca pisa a una nueva).
function cargar() {
  if (S.cargando) { S.otraCarga = true; return S.cargando; }
  S.cargando = (async () => {
    try {
      do { S.otraCarga = false; await cargarUnaVez(); } while (S.otraCarga);
    } finally { S.cargando = null; }
  })();
  return S.cargando;
}

async function cargarUnaVez() {
  const habia = S.datos.estructura.length || S.datos.obra.length;
  estadoDatos("actualizando");
  try {
    // primero que la sesión esté lista: si un pedido sale sin sesión, la base contesta «nada» en vez de un error
    await conTiempo(S.api.sesionLista?.() ?? Promise.resolve(), 20000).catch(() => {});
    const [e, o] = await conTiempo(Promise.all([
      traerSinVaciar(() => S.api.estructuras(), S.datos.estructura, "Estructuras"),
      traerSinVaciar(() => S.api.obras(), S.datos.obra, "Obras")]), 45000);
    S.datos.estructura = e || [];
    S.datos.obra = o || [];
  } catch (e) {
    anotarError(e);
    // sin señal: se siguen mostrando los datos guardados
    estadoDatos(sinRed(e) ? "sinred" : null);
    reintentarLuego();
    if (!(habia && sinRed(e))) {
      const d = document.createElement("div");
      d.className = "aviso mal";
      d.textContent = sinRed(e)
        ? "No llegan los datos de la base: esta red no responde o está bloqueando el acceso. Probá con otra conexión."
        : "No se pudieron cargar las obras: " + e.message;
      $("#avisos").append(d);
      setTimeout(() => d.remove(), 9000);
    }
    pintar();
    return;
  }
  try {
    S.datos.relev = (await conTiempo(traerSinVaciar(() => S.api.relevamiento(), S.datos.relev, "Relevamiento"), 30000)) || [];
    S.relevFalta = false;
  } catch (e) {
    if (!sinRed(e)) {
      S.datos.relev = [];
      S.relevFalta = true; // falta correr sql/parte5_relevamiento.sql
    }
  }
  try {
    const a = await conTiempo(S.api.agrimensura(), 20000);
    Object.assign(S.datos, { amoj: a.amoj || [], tri: a.tri || [], padr: a.padr || [] });
    S.agriFalta = false;
  } catch (e) {
    if (!sinRed(e)) { Object.assign(S.datos, { amoj: [], tri: [], padr: [] }); S.agriFalta = true; } // falta sql/parte15_agrimensura.sql
  }
  try {
    S.datos.mant = (await conTiempo(S.api.mantenimiento(), 20000)) || [];
    S.mantFalta = false;
  } catch (e) {
    if (!sinRed(e)) { S.datos.mant = []; S.mantFalta = true; } // falta sql/parte45_mantenimiento.sql
  }
  S.datosDe = Date.now();
  S.reintentos = 0;
  reaplicarPendientes();
  guardarDatos();
  if (esperando().length) setTimeout(subirPendientes, 500);
  estadoDatos(null);
  cargarSolicitudes();
  pintar();
  if (S.verificado && !S.preguntadoDO && conObras() && !S.perfil.iniciales_do) { S.preguntadoDO = true; preguntarDO(false); }
  if (UI.modo === "ajustes" && !UI.plegado) pintarAjustes();
  if (!$("#tabla").hidden && !document.querySelector("#tabla .editando")) pintarTabla();
}

// ------------------------------------------------------------ paneles
// Abre un panel (capas, filtros, lista…) aunque ya esté abierto otro
function verTab(t) {
  UI.modo = t;
  UI.plegado = false;
  guardarUI(); aplicarUI();
  pintarPanel();
}

// ------------------------------------------------------------ capas (como el panel de QField)
function pintarCapas() {
  const t = todas().filter((x) => pasaFiltros(x.tipo, x.o));
  const n = (capa, cat) => t.filter((x) => x.capa === capa && (!cat || x.cat === cat)).length;
  const ejemplo = (capa) => (capa.tipo === "obra" ? { descripcion: "OBRA" } : { estructura: "MONOPOLO" });
  const grupos = [...new Set(capasDelModo().map((c) => c.grupo))];
  const html = grupos.map((g) => {
    const capas = capasDelModo().filter((c) => c.grupo === g);
    const alguna = capas.some((c) => S.capaOn[c.id]), todasOn = capas.every((c) => S.capaOn[c.id]);
    return `<div class="arbol-grupo">
      <label class="nodo nodo-grupo"><input type="checkbox" data-grupo="${g}" ${alguna ? "checked" : ""} data-medio="${alguna && !todasOn}"> ${esc(g)}</label>
      ${capas.map((c) => `<div class="arbol-capa${S.capaOn[c.id] ? "" : " apagada"}">
        <div class="nodo nodo-capa">
          <button class="plegar" data-plegar="${c.id}" aria-expanded="${!!S.abiertoArbol[c.id]}" aria-label="Mostrar categorías de ${esc(c.nombre)}"><svg class="ico-orden" viewBox="0 0 24 24" aria-hidden="true"><path d="${S.abiertoArbol[c.id] ? "M7 10l5 5 5-5" : "M10 7l5 5-5 5"}"/></svg></button>
          <label><input type="checkbox" data-capa="${c.id}" ${S.capaOn[c.id] ? "checked" : ""}> ${esc(c.nombre)}</label>
          <span class="n">${n(c)}</span>
        </div>
        ${S.abiertoArbol[c.id] ? `<ul class="cats">${c.cats.map((k) => `<li><label class="nodo">
          <input type="checkbox" data-cat="${c.id}:${k}" ${S.catOn[`${c.id}:${k}`] ? "checked" : ""}>
          <span class="sim">${simbolo(c.tipo, ejemplo(c), k, 0.85)}</span><span>${esc(CAT[k].nombre)}</span>
          <span class="n">${n(c, k)}</span></label></li>`).join("")}</ul>` : ""}
      </div>`).join("")}
    </div>`;
  }).join("");
  const p = $("#panel-capas");
  p.innerHTML = `${html}
    ${S.modo === "mant" ? notaMantenimiento() : ""}
    ${filtrosActivos() ? `<p class="nota aviso-filtro">Hay ${filtrosActivos()} filtro${filtrosActivos() > 1 ? "s" : ""} activo${filtrosActivos() > 1 ? "s" : ""}: las cantidades ya los tienen en cuenta.</p>` : ""}`;
  p.querySelectorAll('[data-medio="true"]').forEach((el) => (el.indeterminate = true));
  p.onchange = (ev) => {
    const el = ev.target;
    if (el.dataset.grupo) capasDelModo().filter((c) => c.grupo === el.dataset.grupo).forEach((c) => (S.capaOn[c.id] = el.checked));
    if (el.dataset.capa) S.capaOn[el.dataset.capa] = el.checked;
    if ("relev" in el.dataset) S.capaOn.relev = el.checked;
    if (el.dataset.cat) S.catOn[el.dataset.cat] = el.checked;
    pintar();
  };
  p.onclick = (ev) => {
    const b = ev.target.closest("[data-plegar]");
    if (b) { S.abiertoArbol[b.dataset.plegar] = !S.abiertoArbol[b.dataset.plegar]; guardarEstado(); pintarCapas(); }
  };
}

// ------------------------------------------------------------ editar los datos de una estructura u obra
// Campos que se pueden cambiar desde la web: [columna en la capa, campo de la vista, etiqueta, tipo]
const CAMPOS_EDITABLES = {
  estructura: [
    ["CÓDIGO", "codigo", "Código", "codigo"],
    ["NOMBRE", "nombre", "Nombre", "texto"],
    ["ESTRUCTURA", "estructura", "Estructura", "estructura"],
    ["LICITACIÓN", "licitacion", "Licitación", "texto"],
    ["AÑO", "anio", "Año", "anio"],
    ["D.O.", "director_obra", "Director de obra", "do"],
    ["FECHA INICIO", "fecha_inicio", "Inicio", "fecha"],
    ["FECHA FIN", "fecha_fin", "Fin de obra", "fecha"],
    ["RECEPCIÓN", "recepcion", "Recepción", "recepcion"],
    ["PLANOS", "planos", "Planos (enlace a la carpeta)", "url"],
    ["FIN PREVISTO", "fin_previsto", "Fin previsto pliego", "fecha"],
    ["FIN CORREGIDO", "fin_corregido", "Fin corregido", "fecha"],
    ["OBSERVACIONES", "observaciones", "Observaciones", "largo"],
  ],
  obra: [
    ["CÓDIGO", "codigo", "Código", "codigo"],
    ["NOMBRE", "nombre", "Nombre", "texto"],
    ["Sala", "sala", "Sala", "texto"],
    ["Localidad", "localidad", "Localidad", "texto"],
    ["Departamento", "departamento", "Departamento", "texto"],
    ["Licitación", "licitacion", "Licitación", "texto"],
    ["Tarea", "tarea", "Tarea", "texto"],
    ["Descripción", "descripcion", "Tipo", "descripcion"],
    ["D.O.", "director_obra", "Director de obra", "do"],
    ["Planos", "planos", "Planos (enlace a la carpeta)", "url"],
    ["FECHA FIN", "fecha_fin", "Fin", "fecha"],
    ["FIN PREVISTO", "fin_previsto", "Fin previsto", "fecha"],
  ],
};

function editarDatos(tipo, o) {
  const cuerpo = $("#datos-cuerpo"), lapiz = $("#editar-datos");
  if (!cuerpo) return;
  lapiz.hidden = true;
  const valores = (k) => [...new Set(S.datos[tipo].map((x) => x[k]).filter((v) => v != null && v !== ""))]
    .map(String).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  const opciones = (lista, actual) => {
    const todas = [...new Set(["", ...lista, ...(actual ? [String(actual)] : [])])];
    return todas.map((v) => `<option value="${esc(v)}" ${String(actual ?? "") === v ? "selected" : ""}>${esc(v) || "—"}</option>`).join("");
  };
  const lista = (id, vals) => `<datalist id="${id}">${vals.map((v) => `<option value="${esc(v)}">`).join("")}</datalist>`;
  const campo = ([col, k, etiqueta, clase]) => {
    const v = o[k] ?? "";
    const nombre = `name="${esc(col)}"`;
    if (clase === "codigo") return `<label>${etiqueta}<input ${nombre} required maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(v)}"></label>`;
    if (clase === "estructura") return `<label>${etiqueta}<select ${nombre}>${opciones([...LISTA_ESTRUCTURA, ...valores(k)], v)}</select></label>`;
    if (clase === "descripcion") return `<label>${etiqueta}<select ${nombre}>${opciones(["OBRA", "COSITIO", ...valores(k)], v)}</select></label>`;
    if (clase === "recepcion") return `<label>${etiqueta}<select ${nombre}>${opciones(["RP", "RD", ...valores(k)], v)}</select></label>`;
    if (clase === "anio") return `<label>${etiqueta}<input ${nombre} type="number" min="1990" max="2100" inputmode="numeric" value="${esc(v)}"></label>`;
    if (clase === "fecha") return `<label>${etiqueta}<input ${nombre} type="date" value="${esc(String(v).slice(0, 10))}"></label>`;
    if (clase === "url") return `<label>${etiqueta}<input ${nombre} type="url" value="${esc(v)}" placeholder="https://…"></label>`;
    if (clase === "largo") return `<label>${etiqueta}<textarea ${nombre} rows="3">${esc(v)}</textarea></label>`;
    if (clase === "do") return `<label>${etiqueta}<input ${nombre} list="dl-ed-do" autocomplete="off" value="${esc(v)}" placeholder="Ej. G.S."></label>`;
    return `<label>${etiqueta}<input ${nombre} list="dl-ed-${k}" autocomplete="off" value="${esc(v)}"></label>`;
  };
  const campos = CAMPOS_EDITABLES[tipo];
  const dos = [...new Set([...LISTA_DO, ...valores("director_obra").flatMap(partesDO)])].sort();
  cuerpo.innerHTML = `<form class="form form-datos" id="form-datos" novalidate>
      ${campos.map(campo).join("")}
      ${lista("dl-ed-do", dos)}
      ${campos.filter((c) => c[3] === "texto").map((c) => lista(`dl-ed-${c[1]}`, valores(c[1]))).join("")}
      ${tipo === "estructura" ? `<p class="nota" style="margin:0">El fin también se completa solo al tildar el hito de fin de obra.</p>` : ""}
      <p class="error" id="error-datos" hidden></p>
      <div class="dos">
        <button class="boton" type="button" id="cancelar-datos">Cancelar</button>
        <button class="boton boton-primario" type="submit">Guardar</button>
      </div>
    </form>`;
  const f = $("#form-datos");
  f.querySelector("input, select, textarea")?.focus({ preventScroll: true });
  $("#cancelar-datos").onclick = () => pintarFicha(tipo, o, ...ultimaFicha(tipo, o.id));
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const err = $("#error-datos");
    err.hidden = true;
    const cambios = {};
    for (const [col, k, etiqueta, clase] of campos) {
      const el = f.elements[col];
      let v = el.value.trim();
      if (clase === "url" && v && !/^https?:\/\//i.test(v)) v = "https://" + v;
      if (clase === "codigo") {
        v = v.toUpperCase();
        if (!v) { err.textContent = "El código no puede quedar vacío."; err.hidden = false; el.focus(); return; }
        const otro = S.datos[tipo].find((x) => x.id !== o.id && normal(x.codigo) === normal(v));
        if (otro) { err.textContent = `Ya hay ${tipo === "obra" ? "una obra" : "una estructura"} con el código ${v}.`; err.hidden = false; el.focus(); return; }
      }
      if (clase === "anio" && v && !/^\d{4}$/.test(v)) { err.textContent = "El año tiene que tener 4 cifras, por ejemplo 2025."; err.hidden = false; el.focus(); return; }
      const antes = o[k] == null ? "" : String(clase === "fecha" ? String(o[k]).slice(0, 10) : o[k]);
      if (v !== antes) cambios[col] = v === "" ? null : (clase === "anio" ? Number(v) : v);
    }
    if (!Object.keys(cambios).length) return pintarFicha(tipo, o, ...ultimaFicha(tipo, o.id));
    const b = f.querySelector("button[type=submit]");
    b.disabled = true; b.textContent = "Guardando…";
    try {
      await S.api.guardarDatos(tipo, o.id, cambios);
      aviso("Datos guardados");
      await abrirFicha(tipo, o.id);
    } catch (e) {
      err.textContent = /fetch|network|tiempo/i.test(e.message) ? "Sin conexión: no se guardó. Probá de nuevo cuando tengas señal." : e.message;
      err.hidden = false;
      b.disabled = false; b.textContent = "Guardar";
    }
  };
}
// hitos y cuaderno que se estaban mostrando, para volver a pintar la ficha sin pedirlos de nuevo
function ultimaFicha(tipo, id) {
  const g = fichaGuardada(tipo, id);
  return g ? [g.hitos, g.notas] : [null, null];
}

// ------------------------------------------------------------ mapa base (Gris, Claro, Satélite)
function cambiarBase(nombre) {
  if (!S.base[nombre]) return;
  S.baseNombre = nombre;
  for (const [k, l] of Object.entries(S.base)) k === nombre ? l.addTo(S.mapa) : l.remove();
  $("#mapa").classList.toggle("fondo-oscuro", nombre.startsWith("Gris"));
  $("#mapa").classList.toggle("fondo-blanco", nombre === "Claro");
  guardarEstado();
  if (UI.modo === "ajustes" && !UI.plegado) pintarAjustes();
  pintarMenuBase();
}
// radios de base y control de calles dentro de un contenedor (Ajustes o el menú del botón del mapa)
function enlazarBase(cont) {
  const r = cont.querySelector("input[name=calles]");
  if (r) r.oninput = () => {
    const v = Number(r.value) / 100;
    if (S.baseNombre === "Claro") { S.callesClaro = v; S.base["Claro"].setOpacity(v); }
    else { S.callesGris = v; S.base["Gris"].setOpacity(v); }
    cont.querySelector(".valor-calles").textContent = r.value + "%";
  };
  cont.onchange = (ev) => {
    if (ev.target.name === "base") cambiarBase(ev.target.value);
    if (ev.target.name === "calles") guardarEstado();
  };
}
const ICONO_BASE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 4v13.5M15 6.5V20" stroke="currentColor" stroke-width="1.8"/></svg>';
function pintarMenuBase() {
  const m = $(".menu-base");
  if (!m) return;
  m.innerHTML = `<p class="ref-titulo">Mapa de fondo</p>
    ${Object.keys(S.base).map((b) => `<label class="opcion-base"><input type="radio" name="base" value="${b}" ${S.baseNombre === b ? "checked" : ""}>
      <span class="muestra muestra-${b === "Satélite" ? "sat" : b === "Claro" ? "calles" : "gris"}"></span>${b}</label>`).join("")}
    ${S.baseNombre === "Gris" ? `<label class="rango">Calles en el fondo gris <span class="valor-calles">${Math.round(S.callesGris * 100)}%</span>
      <input type="range" name="calles" min="0" max="80" step="5" value="${Math.round(S.callesGris * 100)}"></label>`
    : S.baseNombre === "Claro" ? `<label class="rango">Calles en el fondo blanco <span class="valor-calles">${Math.round(S.callesClaro * 100)}%</span>
      <input type="range" name="calles" min="10" max="100" step="5" value="${Math.round(S.callesClaro * 100)}"></label>` : ""}`;
  enlazarBase(m);
}
function agregarBotonBase() {
  const Ctrl = L.Control.extend({
    options: { position: "topright" },
    onAdd() {
      const div = L.DomUtil.create("div", "leaflet-bar ctrl-base");
      const a = L.DomUtil.create("a", "", div);
      a.href = "#"; a.role = "button"; a.title = "Mapa de fondo"; a.setAttribute("aria-label", "Mapa de fondo"); a.setAttribute("aria-expanded", "false");
      a.innerHTML = ICONO_BASE;
      const menu = L.DomUtil.create("div", "menu-base", div);
      menu.hidden = true;
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.disableScrollPropagation(div);
      const cerrar = () => { menu.hidden = true; a.setAttribute("aria-expanded", "false"); div.classList.remove("activo"); };
      L.DomEvent.on(a, "click", (ev) => {
        L.DomEvent.preventDefault(ev);
        if (!menu.hidden) return cerrar();
        pintarMenuBase();
        menu.hidden = false; a.setAttribute("aria-expanded", "true"); div.classList.add("activo");
      });
      S.mapa.on("click movestart", cerrar);
      document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") cerrar(); });
      return div;
    },
  });
  new Ctrl().addTo(S.mapa);
}

// ------------------------------------------------------------ borrar (el administrador borra; un editor lo pide)
const NOMBRE_TIPO = { estructura: "estructura", obra: "obra", relevamiento: "punto de relevamiento",
  amojonamiento: "mojón", triangulo: "triángulo", padron: "padrón" };
// tipo de borrado <-> clave de los datos y de la ficha abierta
const DATOS_DE_TIPO = { relevamiento: "relev", amojonamiento: "amoj", triangulo: "tri", padron: "padr" };
const TIPO_DE_FICHA = { relev: "relevamiento", amoj: "amojonamiento", tri: "triangulo", padr: "padron" };
const conHitos = (tipo) => tipo === "estructura" || tipo === "obra";
const nombreBorrar = (tipo, o) => (tipo === "padron" ? (o.padron ? "Padrón " + o.padron : "padrón sin número") : o.codigo || NOMBRE_TIPO[tipo]);
// abre la ficha del elemento, sea de la capa que sea
function abrirElemento(tipo, id) {
  if (tipo === "relevamiento" || tipo === "relev") return abrirRelev(id);
  const k = DATOS_DE_TIPO[tipo] || tipo;
  if (k === "amoj" || k === "tri" || k === "padr") return abrirAgri(k, id);
  return abrirFicha(tipo, id);
}
const pedidoDe = (tipo, id) => (S.solicitudes || []).find((x) => x.tipo === tipo && x.objeto_id === id);
function bloqueBorrar(tipo, o) {
  if (!editor()) return "";
  const p = pedidoDe(tipo, o.id);
  const nombre = NOMBRE_TIPO[tipo];
  let cuerpo;
  if (p && S.perfil?.admin) {
    cuerpo = `<p class="nota" style="margin:0 0 10px">${esc(p.pedido_nombre || "Alguien")} pidió que se borre${p.motivo ? `: "${esc(p.motivo)}"` : "."}</p>
      <div class="acciones"><button class="boton" type="button" data-resolver="${p.id}" data-aprobar="0">Rechazar</button>
      <button class="boton boton-peligro-lleno" type="button" data-resolver="${p.id}" data-aprobar="1">Aprobar y borrar</button></div>`;
  } else if (p) {
    cuerpo = `<p class="nota" style="margin:0">Pediste que se borre. Queda así hasta que un administrador lo apruebe o lo rechace.</p>`;
  } else if (S.perfil?.admin) {
    cuerpo = `<button class="boton boton-peligro" type="button" id="borrar-elemento">Borrar ${nombre}</button>
      <p class="nota" style="margin:8px 0 0">${conHitos(tipo) ? "Se borra también su historial de hitos y cuaderno. " : ""}Queda una copia de respaldo en la base por 30 días.</p>`;
  } else {
    cuerpo = `<button class="boton boton-peligro" type="button" id="pedir-borrado">Pedir que se borre</button>
      <form class="form" id="form-borrado" hidden style="margin-top:10px">
        <label>¿Por qué hay que borrarlo?<textarea name="motivo" rows="2" placeholder="Ej. está duplicado, o quedó mal ubicado"></textarea></label>
        <div class="acciones"><button class="boton" type="button" id="cancelar-borrado">Cancelar</button>
        <button class="boton boton-peligro-lleno" type="submit">Enviar pedido</button></div>
      </form>
      <p class="nota" style="margin:8px 0 0">Un administrador recibe el pedido y lo aprueba o lo rechaza.</p>`;
  }
  const hist = S.perfil?.admin ? `<div class="ficha-bloque"><h2>Historial</h2>
      <button class="boton" type="button" data-historial="${tipo}:${o.id}">Ver los cambios hechos desde la web</button></div>` : "";
  return `${hist}<div class="ficha-bloque zona-borrar"><h2>Borrar</h2>${cuerpo}</div>`;
}
function enlazarBorrar(ficha, tipo, o) {
  const cod = nombreBorrar(tipo, o);
  const despues = async (texto) => {
    aviso(texto);
    cerrarFicha();
    await cargar();
  };
  const b = $("#borrar-elemento", ficha);
  if (b) b.onclick = async () => {
    if (!(await confirmar(`¿Borrar ${cod}? Se borra para todos (web, QGIS y QField)${conHitos(tipo) ? ", con sus hitos y su cuaderno" : ""}. Queda una copia de respaldo en la base por 30 días.`))) return;
    b.disabled = true;
    try {
      await S.api.pedirBorrado(tipo, o.id, null);
      await despues(`${cod} borrado`);
    }
    catch (e) { aviso(e.message, true); b.disabled = false; }
  };
  const pb = $("#pedir-borrado", ficha), fb = $("#form-borrado", ficha);
  if (pb) {
    pb.onclick = () => { pb.hidden = true; fb.hidden = false; fb.motivo.focus(); };
    $("#cancelar-borrado", ficha).onclick = () => { pb.hidden = false; fb.hidden = true; };
    fb.onsubmit = async (ev) => {
      ev.preventDefault();
      const enviar = fb.querySelector("button[type=submit]");
      enviar.disabled = true;
      try {
        const r = await S.api.pedirBorrado(tipo, o.id, fb.motivo.value.trim());
        aviso(r === "YA_PEDIDO" ? "Ya había un pedido para borrarlo." : "Pedido enviado al administrador");
        await cargarSolicitudes();
        if (conHitos(tipo)) pintarFicha(tipo, o, ...ultimaFicha(tipo, o.id)); else abrirElemento(tipo, o.id);
      } catch (e) { aviso(e.message, true); enviar.disabled = false; }
    };
  }
  ficha.querySelectorAll("[data-historial]").forEach((b) => (b.onclick = () => {
    const [t, id] = b.dataset.historial.split(":");
    abrirHistorial({ tipo: t, id: Number(id), nombre: cod });
  }));
  ficha.querySelectorAll("[data-resolver]").forEach((x) => {
    x.onclick = () => resolverPedido(Number(x.dataset.resolver), x.dataset.aprobar === "1", cod, true);
  });
}
async function resolverPedido(id, aprobar, cod, desdeFicha) {
  if (aprobar && !(await confirmar(`¿Aprobar y borrar ${cod}? Se borra para todos (web, QGIS y QField). Queda una copia de respaldo en la base por 30 días.`))) return;
  try {
    await S.api.resolverBorrado(id, aprobar);
    aviso(aprobar ? `${cod} borrado` : "Pedido rechazado");
    if (desdeFicha && aprobar) cerrarFicha();
    await cargar();
    if (desdeFicha && !aprobar && S.abierta) {
      const { tipo, id: oid } = S.abierta;
      abrirElemento(tipo, oid);
    }
  } catch (e) { aviso(e.message, true); }
}
// Pedidos pendientes: el administrador los ve en Ajustes y con un número en el botón
async function cargarSolicitudes() {
  try {
    const [sol, cf] = await conTiempo(Promise.all([S.api.solicitudes(), S.api.cambiosForma ? S.api.cambiosForma() : []]), 20000);
    S.solicitudes = sol || []; S.cambiosForma = cf || [];
  } catch (e) { S.solicitudes = S.solicitudes || []; S.cambiosForma = S.cambiosForma || []; return; }
  const n = S.perfil?.admin ? S.solicitudes.length + S.cambiosForma.length : 0;
  insignia("ajustes", n);
  if (n && !S.avisoSolicitudes) {
    S.avisoSolicitudes = true;
    aviso(`Tenés ${n} pedido${n > 1 ? "s" : ""} para revisar (borrar o cambiar algo). Miralo${n > 1 ? "s" : ""} en Ajustes.`);
  }
  if (UI.modo === "ajustes" && !UI.plegado) pintarAjustes();
}
function pintarSolicitudes() {
  const cont = $("#ajustes-solicitudes");
  if (!cont) return;
  const lista = S.perfil?.admin ? (S.solicitudes || []) : [];
  const formas = S.perfil?.admin ? (S.cambiosForma || []) : [];
  cont.hidden = !lista.length && !formas.length;
  if (!lista.length && !formas.length) return;
  const nombreDe = (x) => {
    const o = S.datos[DATOS_DE_TIPO[x.tipo] || x.tipo]?.find((y) => y.id === x.objeto_id);
    return (o ? nombreBorrar(x.tipo, o) : x.codigo || "Sin código") + " · " + NOMBRE_TIPO[x.tipo];
  };
  const nombreForma = (c) => {
    const o = S.datos[DATOS_DE_TIPO[c.tipo]]?.find((y) => y.id === c.objeto_id);
    return (o ? nombreBorrar(c.tipo, o) : c.codigo || "Sin código") + " · " + NOMBRE_TIPO[c.tipo];
  };
  cont.innerHTML = `${formas.length ? `<h3>Cambios de forma <span class="cuenta">${formas.length}</span></h3>
    ${formas.map((c) => `<div class="pedido">
      <p><b>${esc(nombreForma(c))}</b><br><small>${esc(c.pedido_nombre || "")} · ${fecha(String(c.creado).slice(0, 10))} · ${c.vertices.length} vértices</small></p>
      <div class="acciones">
        <button class="boton boton-chico pie-izq" type="button" data-fver="${c.id}">Ver</button>
        <button class="boton boton-chico" type="button" data-fno="${c.id}">Rechazar</button>
        <button class="boton boton-chico boton-primario" type="button" data-fok="${c.id}">Aprobar</button>
      </div></div>`).join("")}` : ""}
    ${lista.length ? `<h3>Pedidos para borrar <span class="cuenta">${lista.length}</span></h3>
    ${lista.map((x) => `<div class="pedido">
      <p><b>${esc(nombreDe(x))}</b><br><small>${esc(x.pedido_nombre || "")} · ${fecha(String(x.creado).slice(0, 10))}</small>
      ${x.motivo ? `<br><span>"${esc(x.motivo)}"</span>` : ""}</p>
      <div class="acciones">
        <button class="boton boton-chico pie-izq" type="button" data-ver="${x.id}">Ver</button>
        <button class="boton boton-chico" type="button" data-no="${x.id}">Rechazar</button>
        <button class="boton boton-chico boton-peligro-lleno" type="button" data-ok="${x.id}">Aprobar y borrar</button>
      </div></div>`).join("")}` : ""}`;
  const porF = (id) => formas.find((c) => c.id === Number(id));
  cont.querySelectorAll("[data-fver]").forEach((b) => (b.onclick = () => { const c = porF(b.dataset.fver); abrirElemento(c.tipo, c.objeto_id); }));
  cont.querySelectorAll("[data-fok]").forEach((b) => (b.onclick = () => resolverCambioForma(Number(b.dataset.fok), true, nombreForma(porF(b.dataset.fok)))));
  cont.querySelectorAll("[data-fno]").forEach((b) => (b.onclick = () => resolverCambioForma(Number(b.dataset.fno), false, nombreForma(porF(b.dataset.fno)))));
  const por = (id) => lista.find((x) => x.id === Number(id));
  cont.querySelectorAll("[data-ver]").forEach((b) => (b.onclick = () => {
    const x = por(b.dataset.ver);
    abrirElemento(x.tipo, x.objeto_id);
  }));
  cont.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = () => resolverPedido(Number(b.dataset.ok), true, nombreDe(por(b.dataset.ok)), false)));
  cont.querySelectorAll("[data-no]").forEach((b) => (b.onclick = () => resolverPedido(Number(b.dataset.no), false, nombreDe(por(b.dataset.no)), false)));
}

// ------------------------------------------------------------ capas para informes y tabla
// Cada "capa" de esta lista sale de las mismas categorías que el árbol de Capas.
const CAPAS_LISTA = [
  { id: "est_todas", nombre: "Estructuras OICI (todas)", tipo: "estructura" },
  { id: "obra_e", nombre: "Estructuras OICI Obra", tipo: "estructura" },
  { id: "recep", nombre: "Estructuras OICI Recepciones", tipo: "estructura" },
  { id: "term_e", nombre: "Estructuras OICI (terminadas)", tipo: "estructura" },
  { id: "obras", nombre: "Obras", tipo: "obra" },
  { id: "relev", nombre: "Relevamiento", tipo: "relevamiento" },
  { id: "amoj", nombre: "Amojonamiento", tipo: "amojonamiento" },
  { id: "tri", nombre: "Triángulos", tipo: "triangulo" },
  { id: "padr", nombre: "Padrones", tipo: "padron" },
  { id: "mant", nombre: "Estructuras en mantenimiento", tipo: "mant", modo: "mant" },
];
// En la Tabla se eligen las capas del modo en que se está (Proyectos o Mantenimiento)
const capasTablaDelModo = () => CAPAS_LISTA.filter((c) => (c.modo || "obra") === S.modo);
// los informes en PDF y Excel son de estructuras, obras y mantenimiento
const conInformes = (tipo) => tipo === "estructura" || tipo === "obra" || tipo === "mant";
const nombreModo = () => (S.modo === "mant" ? "Mantenimiento OICI" : "Proyectos OICI");
const ORDEN_CAT = ["infra", "montaje", "hormigonado", "aprobado_e", "aprobado_o", "proyecto", "vencida", "r3", "r6", "plazo", "sinfecha", "sinrecep", "provisoria", "recibida", "terminada"];
const porCodigo = (a, b) => String(a.o.codigo ?? "").localeCompare(String(b.o.codigo ?? ""), "es", { numeric: true });

// Elementos de una capa. Con "respetar", solo lo que dejan ver los filtros y las categorías tildadas.
function filasDeCapa(id, respetar) {
  if (id === "relev") {
    return (respetar ? relevFiltrados() : S.datos.relev).map((o) => ({ tipo: "relevamiento", o, cat: null }));
  }
  if (id === "amoj" || id === "tri" || id === "padr") {
    if (respetar && !S.capaOn[id]) return [];
    return (S.datos[id] || []).map((o) => ({ tipo: TIPO_DE_FICHA[id], o, cat: null }));
  }
  const lista = id === "est_todas" ? unicos(todas()) : todas();
  return lista.filter((x) => {
    if (id === "est_todas") { if (x.tipo !== "estructura") return false; }
    else if (!x.capa || x.capa.id !== id) return false;
    if (!respetar) return true;
    return pasaFiltros(x.tipo, x.o) && (!x.capa || S.catOn[`${x.capa.id}:${x.cat}`] !== false);
  });
}
const opcionesCapas = (sel) => capasTablaDelModo().map((c) => `<option value="${c.id}" ${c.id === sel ? "selected" : ""}>${esc(c.nombre)}</option>`).join("");

// ------------------------------------------------------------ informes en PDF (A4 apaisado, las hojas que hagan falta)
const cargarScript = (src) => new Promise((ok, no) => {
  if (document.querySelector(`script[src="${src}"]`)) return ok();
  const el = document.createElement("script");
  el.src = src; el.onload = ok; el.onerror = () => no(new Error("No se pudo cargar el generador de PDF. Revisá la conexión."));
  document.head.append(el);
});
async function prepararPDF() {
  await cargarScript("vendor/jspdf/jspdf.umd.min.js");
  await cargarScript("vendor/jspdf/jspdf.plugin.autotable.min.js");
  return window.jspdf.jsPDF;
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const txt = (v) => (v == null || v === "" ? "—" : String(v));

// En los informes, la carpeta de planos va como la palabra «abrir» con el enlace detrás
const ENLACE = Symbol("enlace");

// Símbolo de QGIS dibujado en el PDF (triángulo, círculo, cuadrado o asterisco con su color)
function simboloPDF(doc, f, x, y, r, color, borde) {
  doc.setFillColor(...rgb(color));
  doc.setDrawColor(...rgb(borde));
  doc.setLineWidth(borde === "#e0c200" ? 0.6 : 0.25);
  if (f === "triangulo") doc.triangle(x, y - r, x + r, y + r * 0.8, x - r, y + r * 0.8, "FD");
  else if (f === "cuadrado") doc.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7, "FD");
  else if (f === "asterisco") {
    doc.setDrawColor(...rgb(color)); doc.setLineWidth(0.7);
    for (let k = 0; k < 4; k++) { const a = (Math.PI / 4) * k; doc.line(x - r * Math.cos(a), y - r * Math.sin(a), x + r * Math.cos(a), y + r * Math.sin(a)); }
  } else doc.circle(x, y, r, "FD");
}

const hitosTxt = (o) => (o.hitos_total ? `${o.hitos_hechos ?? 0} de ${o.hitos_total}` : "—");
const situacionRecepcion = (o) => {
  const d = o.dias_para_recepcion;
  return d == null ? "—" : d < 0 ? `vencida hace ${-d} días` : d === 0 ? "vence hoy" : `faltan ${d} días`;
};
const grupoRecepcion = (x) => {
  if (x.cat === "recibida") return "Con recepción definitiva";
  if (x.cat === "provisoria") return "Con recepción provisoria (falta la definitiva)";
  const d = x.o.dias_para_recepcion;
  return d == null ? "Sin fecha de fin (no se puede calcular el vencimiento)" : d < 0 ? "Vencidas"
    : d < 90 ? "Vencen en menos de 3 meses" : d < 180 ? "Vencen en 3 a 6 meses" : "Vencen en más de 6 meses";
};
const diasOrden = (x) => (x.cat === "recibida" ? 2e9 : x.cat === "provisoria" ? 1e9 + (x.o.dias_para_recepcion ?? 0) : x.o.dias_para_recepcion == null ? 1e8 : x.o.dias_para_recepcion);

// Qué columnas, grupos y orden lleva el informe de cada capa
function armadoInforme(id) {
  const porEtapa = { grupo: (x) => CAT[x.cat].nombre, ordenar: (a, b) => ORDEN_CAT.indexOf(a.cat) - ORDEN_CAT.indexOf(b.cat) || porCodigo(a, b) };
  const porVencimiento = { grupo: grupoRecepcion, ordenar: (a, b) => diasOrden(a) - diasOrden(b) || porCodigo(a, b) };
  if (id === "mant") return {
    grupo: (x) => CAT[x.cat].nombre,
    ordenar: (a, b) => ORDEN_MANT.indexOf(a.cat) - ORDEN_MANT.indexOf(b.cat)
      || String(a.o.proxima_medicion || "9999").localeCompare(String(b.o.proxima_medicion || "9999")) || porCodigo(a, b),
    cols: ["Código", "Nombre", "Estructura", "Licitación", "D.O.", "Recepción definitiva", "Inspecciones", "Última inspección", "Próxima inspección", "Días a la inspección", "Planos"],
    fila: (o) => [o.codigo, o.nombre, o.estructura, o.licitacion, o.director_obra, fecha(o.fecha_rd && String(o.fecha_rd).slice(0, 10)),
      String(o.mantenimientos ?? 0), fecha(o.ultimo_mantenimiento && String(o.ultimo_mantenimiento).slice(0, 10)),
      fecha(o.proxima_medicion && String(o.proxima_medicion).slice(0, 10)), textoDias(diasAProxima(o)), { [ENLACE]: o.planos || null }],
    anchos: { 9: { fontStyle: "bold" } } };
  if (id === "relev") return { simbolo: false, grupo: () => null, ordenar: porCodigo,
    cols: ["Código", "Descripción", "Latitud", "Longitud", "Z (m)"],
    fila: (o) => [o.codigo, o.descripcion, Number(o.lat).toFixed(6), Number(o.lon).toFixed(6), o.z == null || o.z === "" ? "—" : numero(o.z, 2)],
    anchos: { 1: { cellWidth: 110 } } };
  if (id === "obras") return { ...porEtapa,
    cols: ["Código", "Nombre", "Sala", "Localidad", "Departamento", "Licitación", "Tarea", "D.O.", "Fin previsto", "Días", "Hitos hechos"],
    fila: (o) => [o.codigo, o.nombre, o.sala, o.localidad, o.departamento, o.licitacion, o.tarea, o.director_obra, fecha(o.fin_previsto), textoDias(diasAlFin(o)), hitosTxt(o)] };
  if (id === "recep" || id === "term_e") return { ...(id === "term_e"
      ? { grupo: (x) => CAT[x.cat].nombre, ordenar: (a, b) => ORDEN_CAT.indexOf(a.cat) - ORDEN_CAT.indexOf(b.cat) || diasOrden(a) - diasOrden(b) || porCodigo(a, b) }
      : porVencimiento),
    cols: ["Código", "Nombre", "Estructura", "Licitación", "D.O.", "Fin de obra", "Vence la recepción", "Situación", "Recepción hecha"],
    fila: (o) => [o.codigo, o.nombre, o.estructura, o.licitacion, o.director_obra, fecha(o.fecha_fin), fecha(o.vence_recepcion), situacionRecepcion(o),
      conDefinitiva(o) ? "Definitiva" : conProvisoria(o) ? "Provisoria" : "Ninguna"],
    anchos: { 8: { fontStyle: "bold" } } };
  if (id === "est_todas") return { ...porEtapa,
    cols: ["Código", "Nombre", "Estructura", "Licitación", "Año", "D.O.", "Inicio", "Fin de obra", "Recepción", "Hitos hechos"],
    fila: (o) => [o.codigo, o.nombre, o.estructura, o.licitacion, o.anio, o.director_obra, fecha(o.fecha_inicio), fecha(o.fecha_fin), o.recepcion, hitosTxt(o)] };
  return { ...porEtapa,
    cols: ["Código", "Nombre", "Estructura", "Licitación", "Año", "D.O.", "Inicio", "Fin previsto pliego", "Días x pliego", "Fin corregido", "Días x corregido", "Hitos hechos", "Observaciones"],
    fila: (o) => [o.codigo, o.nombre, o.estructura, o.licitacion, o.anio, o.director_obra, fecha(o.fecha_inicio),
      o.fin_previsto ? fecha(o.fin_previsto) : "", textoDias(diasAlFin(o)), o.fin_corregido ? fecha(o.fin_corregido) : "", textoDias(diasAlCorregido(o)), hitosTxt(o), o.observaciones],
    anchos: { 13: { cellWidth: 46 } } };
}

// PDF de una capa con las filas dadas (las de la Tabla: capa, filtros y búsqueda)
async function hacerInforme(boton, id, filas, respetar) {
  const original = boton.textContent;
  boton.disabled = true; boton.textContent = "Armando el PDF…";
  try {
    const JsPDF = await prepararPDF();
    const capa = CAPAS_LISTA.find((c) => c.id === id);
    const a = armadoInforme(id);
    const xs = [...filas].sort(a.ordenar);
    const conSimbolo = a.simbolo !== false;
    const cols = conSimbolo ? ["", ...a.cols] : a.cols;
    const anchos = {};
    for (const [k, v] of Object.entries(a.anchos || {})) anchos[conSimbolo ? Number(k) : Number(k) - 1] = v;
    const doc = new JsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    const pie = `${respetar ? "Con los filtros y las categorías tildadas en la web" : "Todos los elementos de la capa"} · datos ${S.datosDe ? cuandoTexto(S.datosDe) : "de hoy"}`;
    const cabeza = () => {
      doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(30);
      doc.text(capa.nombre, 12, 14);
      doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(90);
      doc.text(`${nombreModo()} · ${fecha(hoy())}`, W - 12, 14, { align: "right" });
      doc.text(pie, 12, 19.5);
    };
    cabeza();
    if (!xs.length) {
      doc.setFontSize(11); doc.setTextColor(60);
      doc.text("No hay nada para listar" + (respetar ? " con los filtros y categorías elegidos." : " en esta capa."), 12, 32);
    } else {
      const body = [], meta = [], enlaces = [];
      let actual;
      for (const x of xs) {
        const g = a.grupo(x);
        if (g && g !== actual) {
          actual = g;
          const n = xs.filter((z) => a.grupo(z) === g).length;
          body.push([{ content: `${g}  (${n})`, colSpan: cols.length, styles: { fillColor: [236, 238, 240], fontStyle: "bold", textColor: 30 } }]);
          meta.push(null); enlaces.push(null);
        }
        const vals = a.fila(x.o), links = {};
        vals.forEach((v, i) => { if (v && typeof v === "object" && ENLACE in v && v[ENLACE]) links[i + (conSimbolo ? 1 : 0)] = v[ENLACE]; });
        body.push([...(conSimbolo ? [""] : []), ...vals.map((v) => (v && typeof v === "object" && ENLACE in v ? (v[ENLACE] ? "abrir" : "") : txt(v)))]);
        enlaces.push(links);
        meta.push(conSimbolo ? { f: forma(x.tipo, x.o), color: CAT[x.cat].color, borde: CAT[x.cat].recepcion ? "#e0c200" : "#555555" } : null);
      }
      doc.autoTable({
        startY: 25,
        head: [cols],
        body,
        theme: "grid",
        margin: { top: 25, left: 12, right: 12, bottom: 14 },
        styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.6, lineColor: [210, 210, 210], lineWidth: 0.15, textColor: 40, overflow: "linebreak" },
        headStyles: { fillColor: [60, 60, 60], textColor: 255, fontStyle: "bold" },
        columnStyles: { ...(conSimbolo ? { 0: { cellWidth: 7 }, 1: { fontStyle: "bold" } } : { 0: { fontStyle: "bold" } }), ...anchos },
        rowPageBreak: "avoid",
        // «abrir» en azul; el enlace se agrega al dibujar la celda
        didParseCell: (d) => {
          if (d.section === "body" && enlaces[d.row.index]?.[d.column.index]) d.cell.styles.textColor = [26, 102, 190];
          // días de atraso (y su fin previsto) en rojo
          const col = cols[d.column.index];
          for (const [cf, cd] of [["Fin previsto", "Días"], ["Fin previsto pliego", "Días x pliego"], ["Fin corregido", "Días x corregido"], ["Próxima inspección", "Días a la inspección"]]) {
            if (d.section === "body" && (col === cd || col === cf) && cols.includes(cd) && / de atraso$/.test(String(d.row.raw?.[cols.indexOf(cd)] ?? ""))) {
              d.cell.styles.textColor = [192, 57, 43]; d.cell.styles.fontStyle = "bold";
            }
          }
        },
        didDrawCell: (d) => {
          const url = d.section === "body" ? enlaces[d.row.index]?.[d.column.index] : null;
          if (url) {
            const p = d.cell.padding("left"), y = d.cell.y + d.cell.height / 2 + 1.2, ancho = doc.getTextWidth("abrir");
            doc.setDrawColor(26, 102, 190); doc.setLineWidth(0.2);
            doc.line(d.cell.x + p, y, d.cell.x + p + ancho, y);
            doc.link(d.cell.x, d.cell.y, d.cell.width, d.cell.height, { url });
          }
          const m = conSimbolo && d.section === "body" && d.column.index === 0 ? meta[d.row.index] : null;
          if (m) simboloPDF(doc, m.f, d.cell.x + d.cell.width / 2, d.cell.y + d.cell.height / 2, 1.7, m.color, m.borde);
        },
        didDrawPage: () => cabeza(),
      });
    }
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120);
      doc.text(`Hoja ${i} de ${n}`, W - 12, H - 7, { align: "right" });
      doc.text(`${xs.length} en total`, 12, H - 7);
    }
    const archivo = `${capa.nombre.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${hoy()}.pdf`;
    doc.save(archivo);
    aviso("PDF listo: se descargó " + archivo);
  } catch (e) {
    aviso("No se pudo armar el PDF: " + e.message, true);
  } finally {
    boton.disabled = false; boton.textContent = original;
  }
}

// ------------------------------------------------------------ tabla de atributos (en la computadora, como en QGIS)
// [campo de la web, título, tipo] — "editable" dice qué columna de la capa cambia
const COLUMNAS_TABLA = {
  estructura: [["codigo", "Código"], ["nombre", "Nombre"], ["etapa_nombre", "Etapa"], ["estado", "Situación", "estado"], ["estructura", "Estructura"],
    ["licitacion", "Licitación"], ["anio", "Año"], ["director_obra", "D.O."], ["fecha_inicio", "Inicio", "fecha"], ["fecha_fin", "Fin de obra", "fecha"],
    ["fin_previsto", "Fin previsto pliego", "fecha"], ["dias_fin", "Días x pliego", "dias"], ["fin_corregido", "Fin corregido", "fecha"],
    ["dias_corregido", "Días x corregido", "dias"], ["recepcion", "Recepción"], ["vence_recepcion", "Vence recepción", "fecha"],
    ["dias_para_recepcion", "Días a recepción", "num"], ["hitos", "Hitos hechos"], ["planos", "Planos"], ["observaciones", "Observaciones"]],
  obra: [["codigo", "Código"], ["nombre", "Nombre"], ["etapa_nombre", "Etapa"], ["estado", "Situación", "estado"], ["sala", "Sala"], ["localidad", "Localidad"],
    ["departamento", "Departamento"], ["licitacion", "Licitación"], ["tarea", "Tarea"], ["descripcion", "Tipo"], ["director_obra", "D.O."],
    ["fecha_fin", "Fin", "fecha"], ["fin_previsto", "Fin previsto", "fecha"], ["dias_fin", "Días", "dias"], ["hitos", "Hitos hechos"], ["planos", "Planos"]],
  relevamiento: [["codigo", "Código"], ["descripcion", "Descripción"], ["lat", "Latitud", "num"], ["lon", "Longitud", "num"], ["z", "Z (m)", "num"]],
  amojonamiento: [["codigo", "Código"], ["descripcion", "Descripción"], ["lat", "Latitud", "num"], ["lon", "Longitud", "num"]],
  triangulo: [["codigo", "Código"], ["area", "Área (m²)", "num"], ["vertices", "Vértices", "num"]],
  padron: [["padron", "Padrón"], ["area", "Área (m²)", "num"], ["vertices", "Vértices", "num"]],
  mant: [["codigo", "Código"], ["nombre", "Nombre"], ["etapa_nombre", "Inspección"], ["estructura", "Estructura"], ["licitacion", "Licitación"],
    ["anio", "Año"], ["director_obra", "D.O."], ["fecha_fin", "Fin de obra", "fecha"], ["fecha_rd", "Recepción definitiva", "fecha"],
    ["mantenimientos", "Inspecciones hechas", "num"], ["ultimo_mantenimiento", "Última inspección", "fecha"], ["proxima_medicion", "Próxima inspección", "fecha"],
    ["dias_insp", "Días a la inspección", "dias"], ["mediciones", "Mediciones"], ["planos", "Planos"]],
};
// Cada capa muestra solo lo suyo: Obra sin los datos de recepción; Recepciones sin los fines previstos
const OCULTAS_TABLA = {
  obra_e: ["recepcion", "vence_recepcion", "dias_para_recepcion"],
  recep: ["fin_previsto", "dias_fin", "fin_corregido", "dias_corregido"],
};
const columnasTabla = (capaId) => {
  const c = CAPAS_LISTA.find((x) => x.id === capaId), fuera = OCULTAS_TABLA[capaId] || [];
  return COLUMNAS_TABLA[c.tipo].filter(([k]) => !fuera.includes(k));
};
const SITUACIONES = [["PROY", "Proyecto"], ["CONS", "En obra"], ["FIN", "Terminada"]];
// columna editable de la capa para cada campo de la web
function columnaEditable(tipo, k) {
  if (k === "estado") return tipo === "estructura" ? ["ESTADO", "estado"] : tipo === "obra" ? ["Estado", "estado"] : null;
  const c = (CAMPOS_EDITABLES[tipo] || []).find((x) => x[1] === k);
  return c ? [c[0], c[3]] : null;
}
const T = { capa: "obra_e", texto: "", respetar: false, orden: "codigo", desc: false, sel: new Set() };

function valorTabla(x, k) {
  const o = x.o;
  if (k === "etapa_nombre") return x.cat ? CAT[x.cat].nombre : "";
  if (k === "dias_fin") return diasAlFin(o) ?? "";
  if (k === "dias_corregido") return diasAlCorregido(o) ?? "";
  if (k === "dias_insp") return diasAProxima(o) ?? "";
  if (k === "mediciones") return o.mediciones_mant != null || o.mediciones_obra != null ? `${o.mediciones_mant || 0} de mant. · ${o.mediciones_obra || 0} de obra` : "";
  if (k === "hitos") return o.hitos_total ? `${o.hitos_hechos ?? 0} de ${o.hitos_total}` : "";
  if (k === "estado") return (SITUACIONES.find((s) => s[0] === o.estado) || [, o.estado ?? ""])[1];
  if (k === "area" || k === "vertices") {
    const ll = anillosDe(o);
    if (!ll) return "";
    const v = ll[0][0].slice(0, -1).map(([lat, lon]) => ({ lat, lon }));
    return k === "vertices" ? v.length : Math.round(o.area_m2 != null ? Number(o.area_m2) : medidasDe(v).area);
  }
  return o[k] ?? "";
}
function mostrarTabla(x, k, tipoCol) {
  const v = valorTabla(x, k);
  if (v === "" || v == null) return "";
  if (tipoCol === "fecha") return fecha(String(v).slice(0, 10));
  if (tipoCol === "dias") return v < 0 ? `<span class="dias-atraso">${textoDias(v)}</span>` : textoDias(v);
  if (k === "lat" || k === "lon") return Number(v).toFixed(6);
  if (k === "area") return numero(v, 0);
  if (k === "planos") return `<a href="${esc(v)}" target="_blank" rel="noopener">abrir</a>`;
  return esc(v);
}

function abrirTabla() {
  if (MED.activo) terminarMedida();
  if (!capasTablaDelModo().some((c) => c.id === T.capa)) {
    T.capa = S.modo === "mant" ? "mant" : "obra_e"; T.sel.clear(); T.desc = false;
    T.orden = T.capa === "mant" ? "proxima_medicion" : columnasTabla(T.capa)[0][0];   // en Mantenimiento, lo que vence antes arriba
  }
  $("#tabla").hidden = false;
  S.verBotonDxf?.();
  document.body.classList.add("con-tabla");
  pintarTabla();
}
// En la computadora, «Ver en el mapa» deja el mapa a la izquierda y la Tabla más angosta a la derecha
function tablaAlCostado(si) {
  document.body.classList.toggle("tabla-lado", si);
  if (si) ponerAnchoTabla(UI.tablaAncho);
  S.verBotonDxf?.();
  setTimeout(() => S.mapa.invalidateSize(), 60);
}
// Ancho de la Tabla al costado (se arrastra el borde izquierdo, como el panel); se recuerda
const anchoZonaMapa = () => $("#tabla").parentElement.getBoundingClientRect().width - ($("#vista-app").classList.contains("plegado") || movil.matches ? 0 : UI.ancho);
function ponerAnchoTabla(w) {
  if (!w) return document.body.style.removeProperty("--tabla-lado");
  const total = anchoZonaMapa();
  const ok = Math.round(Math.min(Math.max(w, 380), Math.max(380, total - 220)));
  document.body.style.setProperty("--tabla-lado", ok + "px");
  return ok;
}
function enlazarAsaTabla(asa) {
  asa.onpointerdown = (ev) => {
    ev.preventDefault();
    asa.setPointerCapture(ev.pointerId);
    asa.classList.add("arrastrando");
    const derecha = $("#tabla").getBoundingClientRect().right;
    let ancho = UI.tablaAncho;
    const mover = (e) => {
      ancho = derecha - e.clientX;
      ponerAnchoTabla(ancho);
      S.mapa.invalidateSize();
    };
    const soltar = () => {
      asa.classList.remove("arrastrando");
      asa.onpointermove = asa.onpointerup = asa.onpointercancel = null;
      // llevándola casi hasta la izquierda, la tabla queda sola
      if (ancho > anchoZonaMapa() - 160) { tablaAlCostado(false); pintarTabla(); return; }
      UI.tablaAncho = ponerAnchoTabla(ancho);
      guardarUI();
      S.mapa.invalidateSize();
    };
    asa.onpointermove = mover;
    asa.onpointerup = asa.onpointercancel = soltar;
  };
  // con el teclado: flechas para achicar o agrandar
  asa.onkeydown = (ev) => {
    if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
    ev.preventDefault();
    UI.tablaAncho = ponerAnchoTabla(($("#tabla").getBoundingClientRect().width) + (ev.key === "ArrowLeft" ? 40 : -40));
    guardarUI(); S.mapa.invalidateSize();
  };
}
function cerrarTabla() {
  document.body.classList.remove("tabla-lado");
  setTimeout(() => S.verBotonDxf?.(), 0);
  setTimeout(() => S.mapa && S.mapa.invalidateSize(), 60);
  $("#tabla").hidden = true;
  document.body.classList.remove("con-tabla");
}

function filasTabla() {
  const t = normal(T.texto);
  const tipo = CAPAS_LISTA.find((c) => c.id === T.capa).tipo;
  const cols = columnasTabla(T.capa);
  if (!cols.some(([k]) => k === T.orden)) T.orden = cols[0][0];
  let xs = filasDeCapa(T.capa, T.respetar);
  if (t) xs = xs.filter((x) => cols.some(([k]) => normal(valorTabla(x, k)).includes(t)));
  const num = (v) => (v === "" || v == null || isNaN(Number(v)) ? null : Number(v));
  xs.sort((a, b) => {
    const va = valorTabla(a, T.orden), vb = valorTabla(b, T.orden);
    const na = num(va), nb = num(vb);
    let r;
    if (va === "" && vb !== "") r = 1;
    else if (vb === "" && va !== "") r = -1;
    else if (na != null && nb != null) r = na - nb;
    else r = String(va).localeCompare(String(vb), "es", { numeric: true });
    return T.desc ? -r : r;
  });
  return { xs, tipo, cols };
}

function pintarTabla() {
  const caja = $("#tabla");
  if (caja.hidden) return;
  // se conserva dónde estabas (antes, cada cambio volvía la tabla al principio)
  const viejo = caja.querySelector(".tabla-scroll");
  const pos = viejo && T.capaPintada === T.capa ? [viejo.scrollTop, viejo.scrollLeft] : [0, 0];
  T.capaPintada = T.capa;
  const { xs, tipo, cols } = filasTabla();
  const ids = new Set(xs.map((x) => x.o.id));
  for (const id of [...T.sel]) if (!ids.has(id)) T.sel.delete(id);
  const puede = editor() && conInformes(tipo) && tipo !== "mant";   // editar celdas y en masa (Mantenimiento se edita en la ficha)
  const elige = true;                             // elegir filas (para ver en el mapa, editar o borrar)
  const editables = puede ? cols.filter(([k]) => columnaEditable(tipo, k)) : [];
  const admin = !!S.perfil?.admin, nSel = T.sel.size;
  const todosSel = xs.length && xs.every((x) => T.sel.has(x.o.id));
  const flecha = (k) => (T.orden === k ? `<svg class="ico-orden" viewBox="0 0 24 24" aria-hidden="true"><path d="${T.desc ? "M7 10l5 5 5-5" : "M7 14l5-5 5 5"}"/></svg>` : "");
  caja.innerHTML = `
    ${document.body.classList.contains("tabla-lado") ? `<div class="asa-tabla solo-compu" id="t-asa" role="separator" aria-orientation="vertical" tabindex="0"
      title="Arrastrá para cambiar el ancho de la tabla (hasta la izquierda: solo tabla)" aria-label="Cambiar el ancho de la tabla"></div>` : ""}
    <div class="tabla-barra">
      <button class="boton boton-chico volver" type="button" id="t-cerrar" title="Cerrar la tabla">${ICO_VOLVER} Volver</button>
      <h2>Tabla de atributos</h2>
      <select id="t-capa" aria-label="Capa">${opcionesCapas(T.capa)}</select>
      <input id="t-buscar" type="search" placeholder="Buscar en la tabla" value="${esc(T.texto)}" aria-label="Buscar">
      <label class="t-check"><input type="checkbox" id="t-respetar" ${T.respetar ? "checked" : ""}> Respetar filtros y categorías</label>
      <span class="t-cuenta">${xs.length} fila${xs.length === 1 ? "" : "s"}${T.sel.size ? ` · ${T.sel.size} elegida${T.sel.size === 1 ? "" : "s"}` : ""}</span>
      ${!conInformes(tipo) ? "" : `<button class="boton boton-chico" type="button" id="t-pdf" title="PDF A4 de las filas de la tabla, listo para imprimir">Descargar PDF</button>
      <button class="boton boton-chico" type="button" id="t-excel">Descargar Excel</button>
      <button class="boton boton-chico" type="button" id="t-cuadernos" title="Documento Word con el cuaderno de ${tipo === "mant" ? "mantenimiento" : "obra"} de las filas de la tabla">Descargar cuadernos</button>`}
      ${puede ? `<button class="boton boton-chico" type="button" id="t-importar" title="Subir un Excel exportado desde acá, con datos cambiados">Importar Excel</button>
        <input type="file" id="t-archivo" accept=".xlsx,.xls" hidden>` : ""}
      ${document.body.classList.contains("tabla-lado")
        ? `<button class="boton boton-chico solo-compu t-modo" type="button" id="t-ancha" title="La tabla ocupa todo el ancho y se oculta el mapa">Solo tabla</button>`
        : `<button class="boton boton-chico solo-compu t-modo" type="button" id="t-lado" title="El mapa a la izquierda y la tabla a la derecha">Tabla y mapa</button>`}

    </div>
    <div class="tabla-import" id="t-import" hidden></div>
    ${elige ? `<form class="tabla-masivo" id="t-masivo" ${nSel ? "" : "hidden"}>
      ${puede ? `<b>Cambiar en ${nSel} elegida${nSel === 1 ? "" : "s"}:</b>
      <select name="campo" aria-label="Campo">${editables.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select>
      <span id="t-valor"></span>
      <button class="boton boton-primario boton-chico" type="submit">Aplicar</button>` : `<b>${nSel} elegida${nSel === 1 ? "" : "s"}</b>`}
      <button class="boton boton-chico" type="button" id="t-ver">Ver en el mapa</button>
      <button class="boton boton-chico" type="button" id="t-limpiar">Limpiar selección</button>
      <span class="t-progreso" id="t-progreso"></span>
      ${editor() && tipo !== "mant" ? `<button class="boton boton-peligro boton-chico" type="button" id="t-borrar">${admin ? "Eliminar" : "Pedir eliminar"} ${nSel === 1 ? "fila" : "filas"}</button>` : ""}
    </form>` : ""}
    <div class="tabla-scroll">
      <table class="tabla-datos">
        <thead><tr>
          ${elige ? `<th class="t-sel"><input type="checkbox" id="t-todos" ${todosSel ? "checked" : ""} aria-label="Elegir todas"></th>` : ""}
          <th class="t-sim"></th>
          ${cols.map(([k, n]) => `<th data-orden="${k}" class="${columnaEditable(tipo, k) && puede ? "editable" : ""}">${n}${flecha(k)}</th>`).join("")}
        </tr></thead>
        <tbody>
          ${xs.map((x) => `<tr data-id="${x.o.id}" class="${T.sel.has(x.o.id) ? "elegida" : ""}">
            ${elige ? `<td class="t-sel"><input type="checkbox" ${T.sel.has(x.o.id) ? "checked" : ""} aria-label="Elegir ${esc(x.o.codigo ?? x.o.padron ?? "")}"></td>` : ""}
            <td class="t-sim">${x.cat ? simbolo(x.tipo, x.o, x.cat, 0.8) : x.tipo === "amojonamiento" ? svgMojon(10)
              : x.tipo === "triangulo" ? svgTri(normal(x.o.codigo) === "DC") : x.tipo === "padron" ? svgPadron() : svgRelev(9)}</td>
            ${cols.map(([k, , tc]) => `<td data-k="${k}" class="${columnaEditable(tipo, k) && puede ? "editable" : ""}${tc === "num" ? " num" : ""}">${mostrarTabla(x, k, tc)}</td>`).join("")}
          </tr>`).join("")}
        </tbody>
      </table>
      ${xs.length ? "" : `<p class="nota" style="padding:16px">No hay filas${T.texto ? " con esa búsqueda" : ""}.</p>`}
    </div>
    <p class="tabla-ayuda nota">${puede ? "Doble clic en una celda con fondo claro para editarla. Doble clic en el código abre la ficha. Elegí filas para cambiar un campo en todas juntas, verlas en el mapa o eliminarlas."
      : editor() && tipo !== "mant" ? "Doble clic en una fila abre la ficha. Elegí filas para verlas en el mapa o eliminarlas." : "Doble clic en una fila abre la ficha. Elegí filas para verlas en el mapa."}</p>`;

  const sc = caja.querySelector(".tabla-scroll");
  sc.scrollTop = pos[0]; sc.scrollLeft = pos[1];
  $("#t-cerrar").onclick = cerrarTabla;
  const ta = $("#t-ancha");
  if (ta) ta.onclick = () => { tablaAlCostado(false); pintarTabla(); };
  const tl = $("#t-lado");
  if (tl) tl.onclick = () => { tablaAlCostado(true); pintarTabla(); };
  const asa = $("#t-asa");
  if (asa) enlazarAsaTabla(asa);
  $("#t-capa").onchange = (ev) => {
    T.capa = ev.target.value; T.sel.clear(); T.desc = false;
    T.orden = columnasTabla(T.capa)[0][0];
    pintarTabla();
  };
  const b = $("#t-buscar");
  b.oninput = () => { T.texto = b.value; clearTimeout(T.timer); T.timer = setTimeout(() => { pintarTabla(); const nb = $("#t-buscar"); nb.focus(); nb.setSelectionRange(nb.value.length, nb.value.length); }, 250); };
  $("#t-respetar").onchange = (ev) => {
    T.respetar = ev.target.checked;
    if (T.respetar) verTab("filtros"); // abre los filtros al costado para ajustarlos
    pintarTabla();
  };
  // los informes son solo de estructuras y obras
  if ($("#t-excel")) $("#t-excel").onclick = (ev) => exportarExcel(T.capa, xs, ev.currentTarget);
  if ($("#t-cuadernos")) $("#t-cuadernos").onclick = (ev) => {
    const tipo = CAPAS_LISTA.find((c) => c.id === T.capa).tipo;
    if (tipo === "mant") return exportarCuadernos(ev.currentTarget, { estructura: new Set(xs.map((x) => x.o.id)) }, null, "mantenimiento");
    exportarCuadernos(ev.currentTarget, { [tipo]: new Set(xs.map((x) => x.o.id)) });
  };
  if ($("#t-pdf")) $("#t-pdf").onclick = (ev) => hacerInforme(ev.currentTarget, T.capa, xs, T.respetar || !!T.texto);
  const imp = $("#t-importar");
  if (imp) {
    imp.onclick = () => $("#t-archivo").click();
    $("#t-archivo").onchange = (ev) => { const f = ev.target.files[0]; if (f) importarExcel(f); ev.target.value = ""; };
  }
  caja.querySelectorAll("th[data-orden]").forEach((th) => (th.onclick = () => {
    const k = th.dataset.orden;
    T.desc = T.orden === k ? !T.desc : false;
    T.orden = k;
    pintarTabla();
  }));
  const todos = $("#t-todos");
  if (todos) todos.onchange = () => { xs.forEach((x) => (todos.checked ? T.sel.add(x.o.id) : T.sel.delete(x.o.id))); pintarTabla(); };
  const tbody = caja.querySelector("tbody");
  tbody.onchange = (ev) => {
    const tr = ev.target.closest("tr");
    if (!ev.target.matches(".t-sel input")) return;
    const id = Number(tr.dataset.id);
    ev.target.checked ? T.sel.add(id) : T.sel.delete(id);
    pintarTabla();
  };
  tbody.ondblclick = (ev) => {
    const td = ev.target.closest("td"), tr = ev.target.closest("tr");
    if (!td || !tr || td.classList.contains("t-sel")) return;
    const id = Number(tr.dataset.id), k = td.dataset.k;
    const x = xs.find((z) => z.o.id === id);
    if (td.classList.contains("editable") && k !== "codigo") return editarCelda(td, x, k, tipo);
    abrirElemento(tipo, id);
  };
  const m = $("#t-masivo");
  if (m && m.campo) {
    const ponerValor = () => { $("#t-valor").innerHTML = controlValor(tipo, m.campo.value, ""); };
    m.campo.onchange = ponerValor;
    ponerValor();
    m.onsubmit = (ev) => { ev.preventDefault(); aplicarMasivo(tipo, m.campo.value, leerControl($("#t-valor")), [...T.sel]); };
  } else if (m) m.onsubmit = (ev) => ev.preventDefault();
  const tb = $("#t-borrar");
  if (tb) tb.onclick = () => borrarElegidas(tipo, xs.filter((x) => T.sel.has(x.o.id)));
  const tl2 = $("#t-limpiar");
  if (tl2) tl2.onclick = () => { T.sel.clear(); pintarTabla(); };
  const tv = $("#t-ver");
  if (tv) tv.onclick = () => verElegidasEnMapa(tipo, xs.filter((x) => T.sel.has(x.o.id)));
}

// Cierra la Tabla, acerca el mapa a las filas elegidas y las marca un rato en celeste
function verElegidasEnMapa(tipo, filas) {
  const marcas = [], pts = [];
  for (const x of filas) {
    const ll = x.o.geojson ? anillosDe(x.o) : null;
    if (ll) {
      for (const pol of ll) { marcas.push(L.polygon(pol, { color: "#6CC4D1", weight: 4, fill: false, interactive: false })); pts.push(...pol.flat()); }
    } else if (x.o.lat != null && x.o.lon != null) {
      marcas.push(L.circleMarker([x.o.lat, x.o.lon], { radius: 16, color: "#6CC4D1", weight: 3, fill: false, interactive: false, className: "resalte" }));
      pts.push([x.o.lat, x.o.lon]);
    }
  }
  if (!pts.length) return aviso("Las filas elegidas no tienen ubicación en el mapa.", true);
  // se respeta lo que tenés prendido: solo si alguna elegida no se ve, se prende su capa (nada más)
  const k = DATOS_DE_TIPO[tipo];
  if (k) S.capaOn[k] = true;
  else {
    const vis = new Set((S.ultimosVisibles || []).filter((x) => x.tipo === tipo).map((x) => x.o.id));
    const capa = CAPAS.find((c) => c.id === T.capa);
    if (capa && filas.some((x) => !vis.has(x.o.id))) S.capaOn[capa.id] = true;
  }
  if (movil.matches) cerrarTabla();
  else { tablaAlCostado(true); pintarTabla(); }
  S.mapa.invalidateSize();
  // las capas de agrimensura y relevamiento se ven de cerca: se acerca al menos hasta ahí
  const deCerca = k != null;
  const b = L.latLngBounds(pts);
  if (pts.length === 1 || b.getNorthEast().equals(b.getSouthWest())) S.mapa.setView(b.getCenter(), Math.max(S.mapa.getZoom(), 17));
  else {
    S.mapa.fitBounds(b, { padding: [50, 50], maxZoom: 18 });
    if (deCerca && S.mapa.getZoom() < ZOOM_AGRI) S.mapa.setView(b.getCenter(), ZOOM_AGRI);
  }
  pintar(false);
  S.resalte?.remove();
  S.resalte = L.featureGroup(marcas).addTo(S.mapa);
  clearTimeout(S.resalteTimer);
  S.resalteTimer = setTimeout(() => { S.resalte?.remove(); S.resalte = null; }, 8000);
  aviso(`${filas.length === 1 ? "La elegida está marcada" : `Las ${filas.length} elegidas están marcadas`} en celeste.${movil.matches ? " Tocá Tabla para volver." : ""}`);
}

// Eliminar varias filas de la Tabla: el administrador borra; un editor deja los pedidos
async function borrarElegidas(tipo, filas) {
  if (!filas.length) return;
  const admin = !!S.perfil?.admin, n = filas.length;
  const nombres = filas.slice(0, 6).map((x) => nombreBorrar(tipo, x.o)).join(", ") + (n > 6 ? ` y ${n - 6} más` : "");
  let motivo = null;
  if (admin) {
    if (!(await confirmar(`¿Eliminar ${n === 1 ? "1 elemento" : `${n} elementos`} de ${CAPAS_LISTA.find((c) => c.id === T.capa).nombre}?\n${nombres}\n\nSe borran para todos (web, QGIS y QField)${conHitos(tipo) ? ", con sus hitos y su cuaderno" : ""}. Queda una copia de respaldo en la base por 30 días.`))) return;
  } else {
    motivo = (await pedirTexto(`Vas a pedir que se eliminen ${n === 1 ? "1 elemento" : `${n} elementos`}: ${nombres}.\n¿Por qué? (lo ve el administrador)`, ""));
    if (motivo === null) return;
  }
  const prog = $("#t-progreso"), b = $("#t-borrar");
  if (b) b.disabled = true;
  const r = { BORRADO: 0, PEDIDO: 0, YA_PEDIDO: 0 }, fallas = [];
  for (const [i, x] of filas.entries()) {
    if (prog) prog.textContent = `${i + 1} de ${n}…`;
    try {
      const res = await S.api.pedirBorrado(tipo, x.o.id, motivo || null); r[res] = (r[res] || 0) + 1;
    }
    catch (e) {
      fallas.push(`${nombreBorrar(tipo, x.o)}: ${e.message}`);
      if (/parte9|parte16|permiso|editor|failed to fetch|networkerror/i.test(e.message)) break;
    }
  }
  const partes = [];
  if (r.BORRADO) partes.push(`${r.BORRADO} eliminado${r.BORRADO === 1 ? "" : "s"}`);
  if (r.PEDIDO) partes.push(`${r.PEDIDO} pedido${r.PEDIDO === 1 ? "" : "s"} enviado${r.PEDIDO === 1 ? "" : "s"} al administrador`);
  if (r.YA_PEDIDO) partes.push(`${r.YA_PEDIDO} ya estaba${r.YA_PEDIDO === 1 ? "" : "n"} pedido${r.YA_PEDIDO === 1 ? "" : "s"}`);
  if (partes.length) aviso(partes.join(" · "));
  if (fallas.length) aviso(`No se pudieron eliminar ${fallas.length}: ${fallas.slice(0, 3).join(" · ")}`, true);
  T.sel.clear();
  await cargar();
  await cargarSolicitudes();
  pintarTabla();
}

// Control para escribir un valor según el tipo de campo
function controlValor(tipo, k, v) {
  const [, clase] = columnaEditable(tipo, k) || [];
  const val = esc(v ?? "");
  if (clase === "estado") return `<select data-valor>${SITUACIONES.map(([c, n]) => `<option value="${c}" ${v === c ? "selected" : ""}>${n}</option>`).join("")}</select>`;
  if (clase === "fecha") return `<input data-valor type="date" value="${esc(String(v ?? "").slice(0, 10))}">`;
  if (clase === "anio") return `<input data-valor type="number" min="1990" max="2100" value="${val}" placeholder="Año">`;
  if (clase === "recepcion") return `<select data-valor>${["", "RP", "RD"].map((c) => `<option value="${c}" ${v === c ? "selected" : ""}>${c || "(vacío)"}</option>`).join("")}</select>`;
  if (clase === "estructura") return `<select data-valor>${["", ...LISTA_ESTRUCTURA].map((c) => `<option ${v === c ? "selected" : ""}>${c}</option>`).join("")}</select>`;
  if (clase === "descripcion") return `<select data-valor>${["", "OBRA", "COSITIO"].map((c) => `<option ${v === c ? "selected" : ""}>${c}</option>`).join("")}</select>`;
  return `<input data-valor value="${val}" placeholder="Vacío para borrar">`;
}
const leerControl = (cont) => {
  const el = cont.querySelector("[data-valor]");
  const v = el.value.trim();
  return v === "" ? null : el.type === "number" ? Number(v) : v;
};

function editarCelda(td, x, k, tipo) {
  if (td.querySelector("[data-valor]")) return;
  const antes = td.innerHTML;
  td.classList.add("editando");
  td.innerHTML = controlValor(tipo, k, x.o[k]);
  const el = td.querySelector("[data-valor]");
  el.focus();
  let listo = false;
  const terminar = async (guardar) => {
    if (listo) return;
    listo = true;
    if (!guardar) { td.classList.remove("editando"); td.innerHTML = antes; return; }
    const v = leerControl(td);
    const viejo = x.o[k] == null || x.o[k] === "" ? null : String(x.o[k]).slice(0, el.type === "date" ? 10 : undefined);
    if (String(v ?? "") === String(viejo ?? "")) { td.classList.remove("editando"); td.innerHTML = antes; return; }
    const [col] = columnaEditable(tipo, k);
    td.innerHTML = '<span class="nota">Guardando…</span>';
    try {
      await S.api.guardarDatos(tipo, x.o.id, { [col]: v });
      x.o[k] = v;
      aviso("Guardado");
      await cargar();
    } catch (e) { aviso(e.message, true); }
    pintarTabla();
  };
  el.onkeydown = (ev) => { if (ev.key === "Enter") terminar(true); if (ev.key === "Escape") terminar(false); };
  el.onblur = () => terminar(true);
  if (el.tagName === "SELECT") el.onchange = () => terminar(true);
}

async function aplicarMasivo(tipo, k, v, ids) {
  const [col] = columnaEditable(tipo, k);
  const nombre = COLUMNAS_TABLA[tipo].find((c) => c[0] === k)[1];
  if (!ids.length) return;
  if (!(await confirmar(`¿Poner ${nombre} = ${v ?? "(vacío)"} en ${ids.length} elemento${ids.length === 1 ? "" : "s"}?`))) return;
  const prog = $("#t-progreso"), boton = $("#t-masivo button[type=submit]");
  boton.disabled = true;
  let hechos = 0, errores = 0, ultimo = "";
  const cola = [...ids];
  const trabajar = async () => {
    while (cola.length) {
      const id = cola.shift();
      try { await S.api.guardarDatos(tipo, id, { [col]: v }); hechos++; }
      catch (e) { errores++; ultimo = e.message; }
      prog.textContent = `${hechos + errores} de ${ids.length}…`;
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, ids.length) }, trabajar));
  aviso(errores ? `Se cambiaron ${hechos}; fallaron ${errores}: ${ultimo}` : `${nombre} cambiado en ${hechos} elemento${hechos === 1 ? "" : "s"}`, errores > 0);
  await cargar();
  pintarTabla();
}


// ------------------------------------------------------------ Excel: exportar y volver a subir con cambios
async function prepararExcel() {
  // xlsx-js-style: SheetJS 0.18.5 que además escribe colores, bordes y letra
  await cargarScript("vendor/xlsx/xlsx-estilos.min.js");
  return window.XLSX;
}
const TITULO_CORTO = { "Planos (enlace a la carpeta)": "Planos" };
// Columnas de la hoja: [título, cómo leer el valor, columna de la capa si se puede cambiar, tipo]
// capaId: la hoja lleva las mismas columnas que la Tabla de esa capa (ver OCULTAS_TABLA)
const OCULTAS_EXCEL = {
  obra_e: ["Recepción", "Vence recepción", "Días a recepción"],
  recep: ["Fin previsto pliego", "Días x pliego", "Fin corregido", "Días x corregido"],
};
function columnasExcel(tipo, capaId) {
  const fuera = OCULTAS_EXCEL[capaId] || [];
  return columnasExcelTodas(tipo).filter((c) => !fuera.includes(c[0]));
}
function columnasExcelTodas(tipo) {
  if (tipo === "mant") {
    const f = (v) => (v ? new Date(String(v).slice(0, 10) + "T12:00:00") : null);
    return [["ID", (x) => x.o.id], ["Código", (x) => x.o.codigo], ["Nombre", (x) => x.o.nombre ?? null], ["Inspección", (x) => CAT[x.cat].nombre],
      ["Estructura", (x) => x.o.estructura ?? null], ["Licitación", (x) => x.o.licitacion ?? null], ["Año", (x) => (x.o.anio ? Number(x.o.anio) || x.o.anio : null)],
      ["D.O.", (x) => x.o.director_obra ?? null], ["Fin de obra", (x) => f(x.o.fecha_fin)], ["Recepción definitiva", (x) => f(x.o.fecha_rd)],
      ["Inspecciones hechas", (x) => x.o.mantenimientos ?? 0], ["Última inspección", (x) => f(x.o.ultimo_mantenimiento)],
      ["Próxima inspección", (x) => f(x.o.proxima_medicion)], ["Días a la inspección", (x) => diasAProxima(x.o)],
      ["Mediciones", (x) => `${x.o.mediciones_mant || 0} de mantenimiento · ${x.o.mediciones_obra || 0} de obra`]];
  }
  if (tipo === "relevamiento") return [
    ["ID", (x) => x.o.id], ["Código", (x) => x.o.codigo], ["Descripción", (x) => x.o.descripcion],
    ["Latitud", (x) => Number(x.o.lat)], ["Longitud", (x) => Number(x.o.lon)], ["Z (m)", (x) => (x.o.z == null || x.o.z === "" ? null : Number(x.o.z))]];
  const comoFecha = (v) => (v ? new Date(String(v).slice(0, 10) + "T12:00:00") : null);
  const cols = [["ID", (x) => x.o.id], ["Código", (x) => x.o.codigo], ["Etapa", (x) => CAT[x.cat].nombre],
    ["Situación", (x) => x.o.estado, tipo === "estructura" ? "ESTADO" : "Estado", "estado"]];
  for (const [col, k, etq, clase] of CAMPOS_EDITABLES[tipo]) {
    if (clase === "url" || clase === "codigo") continue; // los planos no van en el Excel; el código ya está
    cols.push([TITULO_CORTO[etq] || etq, (x) => (clase === "fecha" ? comoFecha(x.o[k]) : clase === "anio" && x.o[k] != null && x.o[k] !== "" ? Number(x.o[k]) : x.o[k] ?? null), col, clase, k]);
  }
  cols.push([ETQ_DIAS(tipo), (x) => diasAlFin(x.o)]);
  if (tipo === "estructura") cols.push(["Días x corregido", (x) => diasAlCorregido(x.o)]);
  if (tipo === "estructura") cols.push(["Vence recepción", (x) => comoFecha(x.o.vence_recepcion)], ["Días a recepción", (x) => x.o.dias_para_recepcion ?? null]);
  cols.push(["Hitos hechos", (x) => (x.o.hitos_total ? `${x.o.hitos_hechos ?? 0} de ${x.o.hitos_total}` : null)]);
  // mismo orden que la Tabla: Fin, Fin previsto (pliego), sus días, Fin corregido y sus días
  const mover = (titulo, despues) => {
    const i = cols.findIndex((c) => c[0] === titulo), j = cols.findIndex((c) => c[0] === despues);
    if (i >= 0 && j >= 0 && i !== j + 1) { const [x] = cols.splice(i, 1); cols.splice(cols.findIndex((c) => c[0] === despues) + 1, 0, x); }
  };
  if (tipo === "estructura") mover("Nombre", "Código");
  const fin = tipo === "estructura" ? "Fin de obra" : "Fin";
  mover(ETQ_FIN(tipo), fin);
  mover(ETQ_DIAS(tipo), ETQ_FIN(tipo));
  if (tipo === "estructura") { mover("Fin corregido", ETQ_DIAS(tipo)); mover("Días x corregido", "Fin corregido"); }
  return cols;
}

// Estilos del Excel, parecidos al PDF
const XL_BORDE = { style: "thin", color: { rgb: "D2D2D2" } };
const XL = {
  titulo: { font: { bold: true, sz: 15, color: { rgb: "1E1E1E" } } },
  sub: { font: { sz: 9, color: { rgb: "5A5A5A" } } },
  cabeza: { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "3C3C3C" } },
    alignment: { vertical: "center", wrapText: true }, border: { top: XL_BORDE, bottom: XL_BORDE, left: XL_BORDE, right: XL_BORDE } },
  celda: { font: { sz: 10, color: { rgb: "282828" } }, alignment: { vertical: "center" },
    border: { top: XL_BORDE, bottom: XL_BORDE, left: XL_BORDE, right: XL_BORDE } },
};
const hexXL = (c) => String(c || "").replace("#", "").toUpperCase().padStart(6, "0").slice(-6);
// letra blanca o negra según lo oscuro del color de fondo
function letraSobre(hex) {
  const n = parseInt(hexXL(hex), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? "1E1E1E" : "FFFFFF";
}

// Formato condicional en la hoja de datos (SheetJS no lo escribe): se agrega al XML del archivo ya armado.
// - Etapa: el fondo sigue al texto (si se escribe «Montando» se pone amarillo). También acepta el nombre del hito.
// - Fin previsto: en rojo si ya pasó y la situación no es FIN.
const ALIAS_ETAPA = { hormigonado: ["Hormigonado"], montaje: ["Montado"], proyecto: ["Proyecto"], terminada: ["Terminado"] };
function reglasExcel(XLSX, bytes, { etapa, finPrevisto, finCorregido = -1, situacion, desde, hasta, cats }) {
  const CFB = XLSX.CFB;
  const zip = CFB.read(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), { type: "buffer" });
  const leer = (n) => new TextDecoder().decode(CFB.find(zip, "/" + n).content);
  const poner = (n, txt) => { const e = CFB.find(zip, "/" + n); e.content = new TextEncoder().encode(txt); e.size = e.content.length; };
  const xml = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const col = (c) => XLSX.utils.encode_col(c);
  const dxfs = [], reglas = [];
  let prioridad = 1;
  if (etapa >= 0) {
    const rango = `${col(etapa)}${desde}:${col(etapa)}${hasta}`;
    const reglasEtapa = [];
    const vistos = new Set();
    for (const c of cats) {
      for (const nombre of [CAT[c].nombre, ...(ALIAS_ETAPA[c] || [])]) {
        if (vistos.has(nombre.toLowerCase())) continue;
        vistos.add(nombre.toLowerCase());
        reglasEtapa.push(`<cfRule type="cellIs" dxfId="${dxfs.length}" priority="${prioridad++}" operator="equal"><formula>"${xml(nombre.replace(/"/g, '""'))}"</formula></cfRule>`);
      }
      // un formato por etapa (los alias usan el mismo)
      const fondo = "FF" + hexXL(CAT[c].color), letra = "FF" + letraSobre(CAT[c].color);
      dxfs.push(`<dxf><font><b/><color rgb="${letra}"/></font><fill><patternFill patternType="solid"><fgColor rgb="${fondo}"/><bgColor rgb="${fondo}"/></patternFill></fill></dxf>`);
    }
    reglas.push(`<conditionalFormatting sqref="${rango}">${reglasEtapa.join("")}</conditionalFormatting>`);
  }
  for (const cf of [finPrevisto, finCorregido].filter((x) => x >= 0)) {
    const P = `${col(cf)}${desde}`, Sx = situacion >= 0 ? `$${col(situacion)}${desde}` : null;
    const cond = `AND(${P}&lt;&gt;"",${P}&lt;TODAY()${Sx ? `,UPPER(${Sx})&lt;&gt;"FIN"` : ""})`;
    reglas.push(`<conditionalFormatting sqref="${col(cf)}${desde}:${col(cf)}${hasta}"><cfRule type="expression" dxfId="${dxfs.length}" priority="${prioridad++}"><formula>${cond}</formula></cfRule></conditionalFormatting>`);
    dxfs.push(`<dxf><font><b/><color rgb="FFC0392B"/></font></dxf>`);
  }
  if (!reglas.length) return bytes;
  // estilos: la lista de formatos (dxfs) va después de cellStyles
  let est = leer("xl/styles.xml");
  const lista = `<dxfs count="${dxfs.length}">${dxfs.join("")}</dxfs>`;
  if (/<dxfs[^>]*\/>/.test(est)) est = est.replace(/<dxfs[^>]*\/>/, lista);
  else if (/<dxfs[\s\S]*?<\/dxfs>/.test(est)) est = est.replace(/<dxfs[\s\S]*?<\/dxfs>/, lista);
  else est = est.replace(/(<\/cellStyles>|<cellStyles[^>]*\/>)/, `$1${lista}`);
  poner("xl/styles.xml", est);
  // hoja: las reglas van después de sheetData/autoFilter/mergeCells y antes de hyperlinks, márgenes, etc.
  let hoja = leer("xl/worksheets/sheet1.xml");
  const m = hoja.match(/<(dataValidations|hyperlinks|printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b|<\/worksheet>/);
  hoja = hoja.slice(0, m.index) + reglas.join("") + hoja.slice(m.index);
  poner("xl/worksheets/sheet1.xml", hoja);
  return CFB.write(zip, { fileType: "zip", type: "array" });
}

async function exportarExcel(id, filasTabla, boton) {
  let xs = filasTabla;
  const original = boton?.textContent;
  if (boton) { boton.disabled = true; boton.textContent = "Armando el Excel…"; }
  try {
    const XLSX = await prepararExcel();
    const capa = CAPAS_LISTA.find((c) => c.id === id);
    const cols = columnasExcel(capa.tipo, capa.id);
    // mismo orden que el PDF (por etapa o por vencimiento)
    xs = [...xs].sort(armadoInforme(id).ordenar);
    const C = 3; // fila de los títulos de columna (0 = título de la hoja)
    const colS = cols.findIndex((c) => c[0] === "Situación");
    // columnas de días calculadas en el Excel → su columna de fecha
    const PARES_DIAS = capa.tipo === "mant" ? { "Días a la inspección": ["Próxima inspección", diasAProxima] }
      : { [ETQ_DIAS(capa.tipo)]: [ETQ_FIN(capa.tipo), diasAlFin], "Días x corregido": ["Fin corregido", diasAlCorregido] };
    const colP = cols.findIndex((c) => c[0] === ETQ_FIN(capa.tipo)), colC = cols.findIndex((c) => c[0] === "Fin corregido");
    const filas = [
      [capa.nombre], [`${nombreModo()} · exportado el ${fecha(hoy())} · ${xs.length} en total`], [],
      cols.map((c) => c[0]), ...xs.map((x) => cols.map((c) => c[1](x) ?? null))];
    const hoja = XLSX.utils.aoa_to_sheet(filas, { cellDates: true, dateNF: "dd/mm/yyyy" });
    const ref = (r, c) => XLSX.utils.encode_cell({ r, c });
    hoja.A1.s = XL.titulo;
    hoja.A2.s = XL.sub;
    cols.forEach(([titulo, , , clase], c) => {
      hoja[ref(C, c)].s = XL.cabeza;
      xs.forEach((x, i) => {
        const r = C + 1 + i, k = ref(r, c);
        if (!hoja[k]) hoja[k] = { t: "s", v: "" }; // vacía pero con bordes
        const cel = hoja[k];
        const st = { ...XL.celda, font: { ...XL.celda.font } };
        if (titulo === "Código") st.font.bold = true;
        // Etapa y Fin previsto atrasado: el color lo ponen reglas de formato condicional (ver reglasExcel),
        // así cambia solo si se escribe otra etapa u otra fecha en el Excel
        if (titulo === "Etapa" || titulo === "Inspección") st.font.bold = true;
        const par = PARES_DIAS[titulo], colF = par ? cols.findIndex((c2) => c2[0] === par[0]) : -1;
        if (par && colF >= 0) {
          // calculado en el Excel: se actualiza solo cada día y si se cambia la fecha o la situación
          const P = ref(r, colF), Sx = colS >= 0 ? ref(r, colS) : null;
          const n = par[1](x.o);
          hoja[k] = n == null ? { t: "s", v: "" } : { t: "n", v: n };
          hoja[k].f = `IF(OR(${P}=""${Sx ? `,${Sx}="FIN"` : ""}),"",INT(${P})-TODAY())`;
          hoja[k].z = '0" días";[Red]0" días de atraso";"vence hoy"';
          st.alignment = { ...st.alignment, horizontal: "right" };
        }
        if (titulo === "Días a recepción" && typeof cel.v === "number" && cel.v < 0) st.font = { ...st.font, bold: true, color: { rgb: "C0392B" } };
        if (clase === "url" && cel.v) {
          // Planos: la celda dice «abrir» y el enlace queda detrás (como en la Tabla de la web)
          const url = String(cel.v);
          hoja[k] = { t: "s", v: "abrir", l: { Target: url, Tooltip: url } };
          st.font = { ...st.font, underline: true, color: { rgb: "1A66BE" } };
        }
        if (cel.t === "d" && hoja[k] === cel) hoja[k].z = "dd/mm/yyyy";
        hoja[k].s = st;
      });
    });
    hoja["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: filas.length - 1, c: cols.length - 1 } });
    hoja["!cols"] = cols.map(([t]) => ({ wch: t === "Observaciones" ? 40 : t === "Etapa" || t === "Inspección" ? 30 : t === "Mediciones" ? 34 : t === "Código" ? 12 : t === "Días" || t === "Días a la inspección" ? 21 : Math.max(10, t.length + 2) }));
    hoja["!rows"] = [{ hpt: 22 }, {}, { hpt: 6 }, { hpt: 20 }];
    hoja["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: C, c: 0 }, e: { r: filas.length - 1, c: cols.length - 1 } }) };
    const editables = cols.filter((c) => c[2]).map((c) => c[0]);
    const leeme = XLSX.utils.aoa_to_sheet([
      [nombreModo(), ""],
      ["Capa", capa.nombre],
      ["Tipo", capa.tipo],
      ["Exportado", new Date().toLocaleString("es-UY")],
      [""],
      ["Cómo usar este archivo"],
      ["1. Podés cambiar los valores de estas columnas:", editables.join(", ") || "(ninguna: esta capa no se edita desde la web)"],
      ["2. No cambies la columna ID: es la que identifica cada fila en la base."],
      ["3. Las demás columnas (Código, Etapa, vencimientos, hitos) son informativas: si las cambiás, no pasa nada."],
      ["4. Situación: PROY (proyecto), CONS (en obra) o FIN (terminada). Recepción: RP, RD, PD o PR."],
      ["5. Guardá el archivo y en la web andá a Tabla > Importar Excel. Antes de guardar te muestra la lista de cambios."],
    ]);
    leeme["!cols"] = [{ wch: 48 }, { wch: 90 }];
    leeme.A1.s = XL.titulo; leeme.A6.s = { font: { bold: true } };
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, capa.tipo === "obra" ? "Obras" : capa.tipo === "relevamiento" ? "Relevamiento" : "Estructuras");
    XLSX.utils.book_append_sheet(libro, leeme, "Leeme");
    const archivo = `${capa.nombre.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${hoy()}.xlsx`;
    const bytes = XLSX.write(libro, { bookType: "xlsx", type: "array", cellDates: true });
    const listo = reglasExcel(XLSX, bytes, {
      etapa: cols.findIndex((c) => c[0] === "Etapa" || c[0] === "Inspección"), finPrevisto: colP, finCorregido: colC, situacion: colS,
      desde: C + 2, hasta: C + 1 + Math.max(xs.length, 1) + 300, cats: [...new Set(CAPAS.filter((c) => c.tipo === capa.tipo).flatMap((c) => c.cats))],
    });
    const url = URL.createObjectURL(new Blob([listo], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: archivo });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    aviso("Excel listo: se descargó " + archivo);
  } catch (e) {
    aviso("No se pudo armar el Excel: " + e.message, true);
  } finally {
    if (boton) { boton.disabled = false; boton.textContent = original; }
  }
}

// Valor de una celda del Excel llevado al formato de la base
function normalizarExcel(v, clase) {
  if (v == null || (typeof v === "string" && v.trim() === "")) return null;
  if (clase === "fecha") {
    if (v instanceof Date) {
      // fecha local; si cae a última hora (redondeo de Excel), es el día siguiente
      const d = v.getHours() >= 18 ? new Date(v.getTime() + 6 * 3600e3) : v;
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
    if (m) { const a = m[3].length === 2 ? "20" + m[3] : m[3]; return `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    throw new Error(`"${s}" no es una fecha (usá dd/mm/aaaa)`);
  }
  if (clase === "anio") {
    const n = Number(String(v).trim());
    if (!Number.isInteger(n) || n < 1990 || n > 2100) throw new Error(`"${v}" no es un año`);
    return n;
  }
  if (clase === "estado") {
    const s = String(v).trim().toUpperCase();
    const m = { PROY: "PROY", PROYECTO: "PROY", CONS: "CONS", "EN OBRA": "CONS", FIN: "FIN", TERMINADA: "FIN" }[s];
    if (!m) throw new Error(`"${v}" no es una situación (PROY, CONS o FIN)`);
    return m;
  }
  if (clase === "recepcion") return String(v).trim().toUpperCase();
  return String(v).trim();
}
const igualBase = (antes, ahora, clase) => {
  const a = antes == null || antes === "" ? null : clase === "fecha" ? String(antes).slice(0, 10) : String(antes);
  return a === (ahora == null ? null : String(ahora));
};

async function importarExcel(archivo) {
  try {
    const XLSX = await prepararExcel();
    const libro = XLSX.read(await archivo.arrayBuffer(), { cellDates: true });
    const nombre = libro.SheetNames.find((n) => n !== "Leeme");
    const tipo = nombre === "Obras" ? "obra" : nombre === "Estructuras" ? "estructura" : null;
    if (!tipo) throw new Error("Este archivo no es un Excel exportado desde la web (o es de Relevamiento, que no se puede importar).");
    const ws = libro.Sheets[nombre];
    const filas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
    const r0 = XLSX.utils.decode_range(ws["!ref"] || "A1").s.r;
    // la fila de títulos es la que tiene «ID» (en los archivos nuevos hay un título arriba)
    const iCab = Math.max(0, filas.findIndex((f, i) => i < 15 && (f || []).some((t) => String(t ?? "").trim() === "ID")));
    const titulos = (filas[iCab] || []).map((t) => String(t ?? "").trim());
    const iId = titulos.indexOf("ID");
    if (iId < 0) throw new Error("Falta la columna ID.");
    const cols = columnasExcel(tipo).filter((c) => c[2]).map((c) => ({ titulo: c[0], col: c[2], clase: c[3], k: c[4] || "estado", i: titulos.indexOf(c[0]) }))
      .filter((c) => c.i >= 0);
    const porId = new Map(S.datos[tipo].map((o) => [o.id, o]));
    const cambios = [], problemas = [];
    let sinId = 0;
    for (const [n, f] of filas.entries()) {
      if (n <= iCab) continue;
      if (!f || f.every((v) => v == null || v === "")) continue;
      const id = Number(f[iId]), o = porId.get(id);
      if (!o) { sinId++; continue; }
      const c = {}, detalle = [];
      for (const col of cols) {
        let v;
        let bruto = f[col.i];
        if (col.clase === "url") {
          const celda = ws[XLSX.utils.encode_cell({ r: r0 + n, c: col.i })];
          if (celda?.l?.Target) bruto = celda.l.Target;            // «abrir» con su enlace detrás
          else if (/^abrir$/i.test(String(bruto ?? "").trim())) continue; // perdió el enlace: no se toca
        }
        try { v = normalizarExcel(bruto, col.clase); }
        catch (e) { problemas.push(`${o.codigo} · ${col.titulo}: ${e.message}`); continue; }
        if (!igualBase(o[col.k], v, col.clase)) {
          c[col.col] = v;
          const ver = (x) => (x == null || x === "" ? "vacío" : col.clase === "fecha" ? fecha(String(x).slice(0, 10)) : String(x));
          detalle.push(`${col.titulo}: ${ver(o[col.k])} → ${ver(v)}`);
        }
      }
      if (detalle.length) cambios.push({ id, codigo: o.codigo, c, detalle });
    }
    mostrarImportacion(tipo, archivo.name, cambios, problemas, sinId);
  } catch (e) {
    aviso("No se pudo leer el Excel: " + e.message, true);
  }
}

function mostrarImportacion(tipo, nombre, cambios, problemas, sinId) {
  const caja = $("#t-import");
  const n = cambios.reduce((s, x) => s + x.detalle.length, 0);
  caja.hidden = false;
  caja.innerHTML = `<div class="imp-cabeza"><b>${esc(nombre)}</b>
      <span>${cambios.length ? `${n} cambio${n === 1 ? "" : "s"} en ${cambios.length} ${tipo === "obra" ? "obra" : "estructura"}${cambios.length === 1 ? "" : "s"}` : "No hay cambios: el archivo tiene los mismos datos que la base."}</span>
      ${cambios.length ? `<button class="boton boton-primario boton-chico" type="button" id="imp-aplicar">Guardar estos cambios</button>` : ""}
      <button class="boton boton-chico" type="button" id="imp-cancelar">${cambios.length ? "Cancelar" : "Cerrar"}</button></div>
    ${problemas.length ? `<p class="imp-mal">No se toman ${problemas.length} valor${problemas.length === 1 ? "" : "es"} con problemas: ${problemas.slice(0, 6).map(esc).join(" · ")}${problemas.length > 6 ? " …" : ""}</p>` : ""}
    ${sinId ? `<p class="nota">${sinId} fila${sinId === 1 ? "" : "s"} sin un ID que exista en la base: se ignoran.</p>` : ""}
    ${cambios.length ? `<ul class="imp-lista">${cambios.map((x) => `<li><b>${esc(x.codigo)}</b> ${x.detalle.map(esc).join(" · ")}</li>`).join("")}</ul>` : ""}`;
  $("#imp-cancelar").onclick = () => { caja.hidden = true; caja.innerHTML = ""; };
  const ap = $("#imp-aplicar");
  if (ap) ap.onclick = async () => {
    ap.disabled = true;
    let hechos = 0, errores = 0, ultimo = "";
    const cola = [...cambios];
    const trabajar = async () => {
      while (cola.length) {
        const x = cola.shift();
        try { await S.api.guardarDatos(tipo, x.id, x.c); hechos++; }
        catch (e) { errores++; ultimo = `${x.codigo}: ${e.message}`; }
        ap.textContent = `Guardando ${hechos + errores} de ${cambios.length}…`;
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, cambios.length) }, trabajar));
    aviso(errores ? `Se actualizaron ${hechos}; fallaron ${errores}. ${ultimo}` : `Listo: ${hechos} actualizada${hechos === 1 ? "" : "s"} desde el Excel`, errores > 0);
    caja.hidden = true; caja.innerHTML = "";
    await cargar();
    pintarTabla();
  };
}

// ------------------------------------------------------------ ajustes (cuenta, mapa y datos guardados)
const iniciales = (t) => String(t).replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";
function pintarAjustes() {
  pintarSolicitudes();
  const chips = [editor() ? "Editor" : "Solo visualizar", S.perfil?.admin ? "Administrador" : "",
    conObras() ? (S.perfil.iniciales_do ? "D.O. " + S.perfil.iniciales_do : "D.O. sin elegir") : "Ve todas las obras"].filter(Boolean);
  $("#nombre-usuario").textContent = S.perfil?.nombre || "";
  $("#aj-avatar").textContent = iniciales(S.perfil?.nombre || S.usuario?.email || "?");
  $("#cuenta-mail").textContent = S.usuario?.email || "";
  $("#cuenta-detalle").innerHTML = chips.map((c) => `<span>${esc(c)}</span>`).join("");
  $("#mi-do").hidden = !conObras();
  $("#mi-do").querySelector("small").textContent = S.perfil?.iniciales_do ? `Ahora: ${S.perfil.iniciales_do}` : "Todavía sin elegir";
  $("#aj-admin").hidden = !S.perfil?.admin;
  const fichas = Object.keys(leerJSON(CLAVE_FICHAS) || {}).length;
  $("#ajustes-datos").textContent = S.datosDe
    ? `Datos ${cuandoTexto(S.datosDe)} · ${fichas} ficha${fichas === 1 ? "" : "s"} para ver sin señal`
    : "Todavía no hay datos guardados";
  $("#ajustes-error").hidden = !S.ultimoError;
  if (S.ultimoError) $("#ajustes-error").textContent = `Último problema de conexión (${S.ultimoError.hora}): ${S.ultimoError.texto}`;
}

// ------------------------------------------------------------ referencias (la leyenda, como en QGIS)
function pintarReferencias() {
  const f = (tp, o, nm) => `<li>${svgForma(forma(tp, o), "#ffffff", "#7a7a7a", forma(tp, o) === "asterisco" ? 17 : 14)}<span>${nm}</span></li>`;
  const c = (cat, tp = "estructura", o = { estructura: "MONOPOLO" }) => `<li>${simbolo(tp, o, cat, 0.95)}<span>${esc(CAT[cat].nombre)}</span></li>`;
  const linea = '<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><path d="M1 9 6 3l5 5 6-6" fill="none" stroke="#9a9a9a" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const mant = S.modo === "mant" ? `<section class="ajustes-bloque"><h3>Mantenimiento: próxima inspección (cada 3 años)</h3><ul class="leyenda">
      ${c("m_vencida", "mant")}${c("m_pronto", "mant")}${c("m_aldia", "mant")}${c("m_sinfecha", "mant")}</ul>
      <p class="nota" style="margin:8px 0 0">Se cuenta desde la última inspección confirmada o, si todavía no hubo, desde la recepción definitiva.</p></section>` : "";
  $("#panel-referencias").innerHTML = `${mant}
    <section class="ajustes-bloque"><h3>Formas</h3><ul class="leyenda">
      ${f("estructura", { estructura: "MÁSTIL" }, "Mástil")}${f("estructura", { estructura: "MONOPOLO" }, "Monopolo")}
      ${f("obra", { descripcion: "OBRA" }, "Obra")}${f("obra", { descripcion: "COSITIO" }, "Cositio")}</ul></section>
    <section class="ajustes-bloque"><h3>Etapa de la obra (color)</h3><ul class="leyenda">
      ${c("proyecto")}${c("aprobado_e")}${c("hormigonado")}${c("montaje")}${c("infra")}</ul>
      <p class="nota" style="margin:8px 0 0">La etapa dice lo que se está haciendo; los hitos, lo que ya se terminó. En la capa Obras solo hay En proyecto, Proyecto aprobado y En infraestructura.</p></section>
    <section class="ajustes-bloque"><h3>Recepciones: terminadas sin recepción definitiva (borde amarillo)</h3><ul class="leyenda">
      ${c("plazo")}${c("r6")}${c("r3")}${c("vencida")}${c("sinfecha")}</ul></section>
    <section class="ajustes-bloque"><h3>Terminadas: todas con fin de obra (borde oscuro)</h3><ul class="leyenda">
      ${c("sinrecep")}${c("provisoria")}${c("recibida")}</ul>
      <p class="nota" style="margin:8px 0 0">Una terminada sin recepción definitiva está en las dos capas; si las dos están prendidas, se ve con el símbolo de Recepciones.</p></section>
    <section class="ajustes-bloque"><h3>Atraso</h3><ul class="leyenda">
      <li><span class="mk-demo">${simbolo("estructura", { estructura: "MONOPOLO" }, "montaje", 0.95)}<i class="atraso"></i></span><span>Punto rojo: pasó la fecha prevista de finalización y no está terminada</span></li></ul></section>
    <section class="ajustes-bloque"><h3>Capas de utilidad</h3><ul class="leyenda">
      <li>${svgRelev(11)}<span>Relevamiento</span></li>
      <li>${svgMojon(11)}<span>Amojonamiento (mojón)</span></li>
      <li>${svgTri(false)}<span>Triángulo</span></li><li>${svgTri(true)}<span>Triángulo usable (DC)</span></li>
      <li>${svgPadron()}<span>Padrón, con su número</span></li>
      <li>${linea}<span>Límites de departamentos</span></li></ul></section>`;
}

// ------------------------------------------------------------ capas de utilidad
function pintarUtilidad() {
  const u = $("#panel-utilidad");
  const linea = '<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><path d="M1 9 6 3l5 5 6-6" fill="none" stroke="#9a9a9a" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  u.innerHTML = `<div class="arbol-grupo">
      <div class="nodo-capa">
        <span class="sim">${svgRelev(11)}</span>
        <label><input type="checkbox" data-relev ${S.capaOn.relev ? "checked" : ""}> Relevamiento</label>
        <span class="n">${relevFiltrados().length}</span>
      </div>
      ${S.relevFalta ? `<p class="nota" style="margin:2px 0 6px 26px">Todavía no se puede leer desde la web: hay que correr sql/parte5_relevamiento.sql en Neon.</p>`
        : `<p class="nota" style="margin:0 0 6px 26px">Puntos tomados con el GPS, con su Z. Como en QGIS, se ven solo de cerca (1:20.000).${S.capaOn.relev && !relevDeCerca() ? ` <button type="button" class="enlace" id="acercar-relev">Acercar para verlos</button>` : ""}</p>`}
      ${pintarUtilidadAgri()}
      <div class="nodo-capa">
        <span class="sim">${linea}</span>
        <label><input type="checkbox" name="deptos" ${S.deptosOn ? "checked" : ""}> Límites de departamentos</label>
        <span class="n">19</span>
      </div>
    </div>`;
  const ac = $("#acercar-relev", u);
  if (ac) ac.onclick = () => S.mapa.setZoom(ZOOM_RELEV);
  const aa = $("#acercar-agri", u);
  if (aa) aa.onclick = () => S.mapa.setZoom(ZOOM_AGRI);
  u.onchange = (ev) => {
    const el = ev.target;
    if ("relev" in el.dataset) { S.capaOn.relev = el.checked; pintar(); }
    if (el.dataset.agri) { S.capaOn[el.dataset.agri] = el.checked; pintar(); pintarUtilidad(); }
    if (el.name === "deptos") { S.deptosOn = el.checked; el.checked ? S.deptos.addTo(S.mapa) : S.deptos.remove(); guardarEstado(); }
  };
}

// ------------------------------------------------------------ filtros
function pintarFiltros() {
  const vals = (fn) => [...new Set(todas().flatMap((x) => fn(x)).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "es", { numeric: true }));
  const opciones = (lista, actual, todos) => `<option value="">${todos}</option>` +
    lista.map((v) => `<option ${String(v) === actual ? "selected" : ""}>${esc(v)}</option>`).join("");
  const directores = vals((x) => partesDO(x.o.director_obra));
  const p = $("#panel-filtros");
  p.innerHTML = `<form class="form filtros" id="form-filtros">
    <label>Buscar<input type="search" name="texto" value="${esc(S.f.texto)}" placeholder="Código, localidad, licitación o tarea"></label>
    ${S.perfil.iniciales_do ? `<label class="interruptor-fila"><input type="checkbox" name="mias" ${S.f.mias ? "checked" : ""}>
      <span><b>Mis obras</b><br><small>Solo donde el director de obra es ${esc(S.perfil.iniciales_do)}</small></span></label>` : ""}
    ${S.modo === "mant" ? `<fieldset class="filtro-fecha"><legend>Fecha</legend>
      <label>Cuál<select name="fcampo"><option value="">Ninguna</option>${FECHAS_MANT.map(([k, t]) => `<option value="${k}" ${S.f.fcampo === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <div class="dos">
      <label>Cuándo<select name="fcond"><option value="antes" ${S.f.fcond !== "despues" ? "selected" : ""}>Antes de</option><option value="despues" ${S.f.fcond === "despues" ? "selected" : ""}>Posterior a</option></select></label>
      <label>Día<input type="date" name="fvalor" value="${esc(S.f.fvalor || "")}"></label></div>
      <p class="nota">Incluye el día elegido. Las que no tienen esa fecha no aparecen.</p></fieldset>` : ""}
    <label>Director de obra<select name="director">${opciones(directores, S.f.director, "Todos")}</select></label>
    <label>Licitación<select name="licitacion">${opciones(vals((x) => [x.o.licitacion]), S.f.licitacion, "Todas")}</select></label>
    <div class="dos">
    <label>Tipo<select name="estructura">
      <option value="">Todos</option>
      <option value="triangulo" ${S.f.estructura === "triangulo" ? "selected" : ""}>Mástil</option>
      <option value="circulo" ${S.f.estructura === "circulo" ? "selected" : ""}>Monopolo</option>
      <option value="obra" ${S.f.estructura === "obra" ? "selected" : ""}>Obra</option></select></label>
    ${!S.f.estructura ? "" : S.f.estructura === "obra"
      ? `<label>Tipo de obra<select name="sub"><option value="">Todas</option>${[...new Set(S.datos.obra.map((o) => String(o.descripcion || "").trim().toUpperCase()).filter(Boolean))].sort()
          .map((v) => `<option value="${esc(v)}" ${normal(S.f.sub) === normal(v) ? "selected" : ""}>${esc(v[0] + v.slice(1).toLowerCase())}</option>`).join("")}</select></label>`
      : `<label>Altura<select name="sub"><option value="">Todas</option>${[...new Set(S.datos.estructura.filter((o) => forma("estructura", o) === S.f.estructura).map(alturaDe).filter(Boolean))]
          .sort((a, b) => Number(a) - Number(b)).map((v) => `<option value="${v}" ${S.f.sub === v ? "selected" : ""}>${v.replace(".", ",")} m</option>`).join("")}</select></label>`}
    </div>
    <label>Año<select name="anio">${opciones(vals((x) => [x.o.anio]), S.f.anio, "Todos")}</select></label>
    <button class="boton" type="button" id="limpiar-filtros" ${filtrosActivos() ? "" : "disabled"}>Quitar filtros</button>
    <p class="nota">Los filtros se aplican a todas las capas del mapa y a la lista.</p>
  </form>`;
  const form = $("#form-filtros");
  const leer = () => {
    const cambioTipo = form.estructura.value !== S.f.estructura;
    S.f = { mias: !!form.mias?.checked, texto: form.texto.value, director: form.director.value,
      licitacion: form.licitacion.value, estructura: form.estructura.value, sub: cambioTipo ? "" : (form.sub?.value || ""), anio: form.anio.value,
      fcampo: form.fcampo ? form.fcampo.value : S.f.fcampo, fcond: form.fcond ? form.fcond.value : S.f.fcond, fvalor: form.fvalor ? form.fvalor.value : S.f.fvalor };
    S.primeraVez = true;
    pintar(cambioTipo); // al cambiar el tipo se rehace el panel para mostrar Altura o Tipo de obra
    $("#limpiar-filtros").disabled = !filtrosActivos();
  };
  form.onchange = leer;
  form.texto.oninput = leer;
  $("#limpiar-filtros").onclick = () => {
    S.f = { mias: false, texto: "", director: "", licitacion: "", estructura: "", sub: "", anio: "", fcampo: "", fcond: "antes", fvalor: "" };
    pintar();
  };
}

function pintarLista(v) {
  const que = S.modo === "mant" ? ["estructura visible", "estructuras visibles"] : ["obra visible", "obras visibles"];
  $("#resumen-lista").textContent = `${v.length} ${v.length === 1 ? que[0] : que[1]}` +
    (filtrosActivos() ? `, con ${filtrosActivos()} filtro${filtrosActivos() > 1 ? "s" : ""}` : "");
  const lista = $("#lista");
  lista.innerHTML = v.length ? v.map((x) => filaHtml(x)).join("")
    : `<li class="vacio">Ninguna obra coincide. Revisá las capas prendidas y los filtros.</li>`;
  enlazarFilas(lista);
}

function pintarPanel(rehacerFiltros = true) {
  const v = visibles();
  insignia("filtros", filtrosActivos(), "suave");
  if (UI.modo === "capas") pintarCapas();
  if (UI.modo === "filtros" && rehacerFiltros) pintarFiltros();
  if (UI.modo === "lista") pintarLista(v);
  if (UI.modo === "ajustes") pintarAjustes();
  if (UI.modo === "utilidad") pintarUtilidad();
  if (UI.modo === "referencias") pintarReferencias();
  return v;
}

function pintar(rehacerFiltros = true) {
  guardarEstado();
  pintarMapa(pintarPanel(rehacerFiltros));
  // la Tabla que respeta filtros se actualiza sola al cambiar filtros o categorías
  if (T.respetar && !$("#tabla").hidden && !document.querySelector("#tabla .editando")) pintarTabla();
}

function filaHtml({ tipo, o, cat }, eti = "") {
  const c = CAT[cat];
  if (tipo === "mant" && !eti && o.proxima_medicion) eti = `${esc(c.nombre)} · próxima ${fecha(String(o.proxima_medicion).slice(0, 10))}`;
  const sub = tipo === "estructura" || tipo === "mant"
    ? [o.estructura, o.licitacion, o.director_obra].filter(Boolean).join(", ")
    : [o.sala, o.localidad, o.director_obra].filter(Boolean).join(", ");
  const actual = S.abierta && S.abierta.tipo === tipo && S.abierta.id === o.id;
  return `<li class="fila" tabindex="0" data-tipo="${tipo}" data-id="${o.id}" aria-current="${actual}">
    <span class="sim">${simbolo(tipo, o, cat, 0.95)}</span>
    <span class="cod">${esc(o.codigo)}</span>
    <span class="eti">${eti || esc(c.nombre)}${atrasada(o) ? ` <span class="atraso-txt">atrasada</span>` : ""}</span>
    <span class="sub">${esc(tipo === "mant" && o.nombre ? [o.nombre, sub].filter(Boolean).join(", ") : sub) || (tipo === "obra" ? "Obra" : "Estructura")}</span></li>`;
}

function enlazarFilas(cont) {
  cont.querySelectorAll(".fila").forEach((li) => {
    const abrir = () => abrirFicha(li.dataset.tipo, Number(li.dataset.id));
    li.onclick = abrir;
    li.onkeydown = (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); abrir(); } };
  });
}


// ------------------------------------------------------------ mapa
function prepararMapa() {
  if (S.mapa) return;
  S.mapa = L.map("mapa", { zoomControl: false, attributionControl: true, maxZoom: 21 }).setView([-32.6, -56.0], 7);
  if (new URLSearchParams(location.search).has("demo")) { window.__mapa = S.mapa; window.__S = S; window.__candadoAuto = candadoAuto; window.__calcVert = calcularVerticalidad; Object.defineProperty(window, "__MD", { configurable: true, get: () => MD }); window.__pintarMed = () => pintarMedicion(); window.__abrirFicha = abrirFicha; } // para las pruebas de la demostración
  agregarBotonesPaneles();
  L.control.zoom({ position: "topright", zoomInTitle: "Acercar", zoomOutTitle: "Alejar" }).addTo(S.mapa);
  agregarBotonUbicacion();
  agregarBotonVerTodo();
  agregarBotonMedir();
  leerEstado();
  const vista = leerJSON(CLAVE_VISTA);
  if (vista?.centro && vista.zoom) { S.mapa.setView(vista.centro, vista.zoom, { animate: false }); S.primeraVez = false; }
  S.mapa.on("moveend", () => {
    const c = S.mapa.getCenter();
    escribirJSON(CLAVE_VISTA, { ...(leerJSON(CLAVE_VISTA) || {}), centro: [c.lat, c.lng], zoom: S.mapa.getZoom() });
  });
  // Gris: calles en escala de grises invertida, muy atenuadas sobre el gris #212121.
  S.base["Gris"] = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 21, maxNativeZoom: 19, attribution: "© OpenStreetMap", className: "tiles-gris", opacity: S.callesGris, crossOrigin: "anonymous" });
  // Claro: las calles en color, atenuadas sobre blanco
  S.base["Claro"] = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 21, maxNativeZoom: 19, attribution: "© OpenStreetMap", opacity: S.callesClaro, crossOrigin: "anonymous" });
  S.base["Satélite"] = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 21, maxNativeZoom: 18, attribution: "Imágenes © Esri", crossOrigin: "anonymous" });
  if (S.baseNombre === "Calles") S.baseNombre = "Claro";
  if (!S.base[S.baseNombre]) S.baseNombre = "Gris";
  agregarBotonBase();
  agregarBotonDxf();
  S.base[S.baseNombre].addTo(S.mapa);
  ponerModo();
  $("#mapa").classList.toggle("fondo-oscuro", S.baseNombre.startsWith("Gris"));
  $("#mapa").classList.toggle("fondo-blanco", S.baseNombre === "Claro");
  aplicarTema();   // modo sol: fondo Claro
  // Departamentos va de fondo: su panel queda debajo de los símbolos (que van en markerPane, 600).
  const panel = S.mapa.createPane("deptos");
  panel.style.zIndex = 350;
  panel.style.pointerEvents = "none";
  S.deptos = L.layerGroup();
  if (S.deptosOn) S.deptos.addTo(S.mapa);
  fetch("datos/departamentos.geojson").then((r) => r.json()).then((gj) => {
    S.deptosGeo = gj;
    refrescarCandadoAbierto();
    L.geoJSON(gj, {
      pane: "deptos", interactive: false, pointToLayer: () => null,
      style: { color: "#626262", weight: 1, fill: false },
      onEachFeature: (f, capa) => {
        const nombre = String(f.properties.nombre || "").toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
        L.marker(capa.getBounds().getCenter(), { pane: "deptos", interactive: false, keyboard: false,
          icon: L.divIcon({ className: "depto-nombre", html: `<span>${esc(nombre)}</span>`, iconSize: [0, 0] }) }).addTo(S.deptos);
      },
    }).addTo(S.deptos);
  }).catch(() => {});
  // al cruzar el zoom en que aparece Relevamiento, se vuelven a dibujar los puntos
  let cercaAntes = relevDeCerca();
  S.mapa.on("zoomend", () => {
    if (relevDeCerca() !== cercaAntes) {
      cercaAntes = relevDeCerca();
      if ((S.capaOn.relev && S.datos.relev.length) || S.datos.amoj?.length || S.datos.tri?.length || S.datos.padr?.length || DIB.activo) pintar(false);
      if (UI.modo === "utilidad" && !UI.plegado) pintarUtilidad();
    }
  });
  const lejos = () => $("#mapa").classList.toggle("lejos", S.mapa.getZoom() < 8);
  S.mapa.on("zoomend", lejos); lejos();
}

function icono(tipo, o, cat) {
  const activo = S.abierta && S.abierta.tipo === tipo && S.abierta.id === o.id;
  const grande = forma(tipo, o) === "asterisco";
  const px = grande ? 18 : 13;
  return L.divIcon({
    className: `mk${activo ? " activo" : ""}`,
    html: `${simbolo(tipo, o, cat)}${atrasada(o) ? `<i class="atraso" title="Fin previsto pasado"></i>` : ""}<span style="left:${px + 3}px">${esc(o.codigo)}</span>`,
    iconSize: [px, px], iconAnchor: [px / 2, px / 2],
  });
}

function pintarMapa(v) {
  S.ultimosVisibles = v;
  for (const m of S.marcadores.values()) m.remove();
  S.marcadores.clear();
  const puntos = [];
  for (const x of v) {
    if (x.o.lat == null || x.o.lon == null) continue;
    const m = L.marker([x.o.lat, x.o.lon], { icon: icono(x.tipo, x.o, x.cat), title: `${x.o.codigo}: ${CAT[x.cat].nombre}`, keyboard: false,
      zIndexOffset: PRIORIDAD[CAT[x.cat].grupo] || 0 })
      .on("click", (ev) => (MED.activo ? agregarMedida(ev.target.getLatLng()) : abrirFicha(x.tipo, x.o.id))).addTo(S.mapa);
    S.marcadores.set(`${x.tipo}:${x.o.id}`, m);
    puntos.push([x.o.lat, x.o.lon]);
  }
  for (const r of relevFiltrados()) {
    if (!S.capaOn.relev || !relevDeCerca() || r.lat == null || r.lon == null) continue;
    const m = L.marker([r.lat, r.lon], { icon: iconoRelev(r), title: `${r.codigo || "Punto"}: relevamiento`, keyboard: false, zIndexOffset: -500 })
      .on("click", (ev) => (MED.activo ? agregarMedida(ev.target.getLatLng()) : abrirRelev(r.id))).addTo(S.mapa);
    S.marcadores.set(`relev:${r.id}`, m);
  }
  pintarAgrimensura();
  if (S.primeraVez && puntos.length) {
    S.mapa.fitBounds(puntos, { padding: [30, 30], maxZoom: 11 });
    S.primeraVez = false;
  }
}

// ------------------------------------------------------------ ficha
// Planos, Google Maps y Waze en una fila (mismos enlaces que arma QGIS).
const ICONO = {
  editar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m13.5 6.5 4 4" stroke="currentColor" stroke-width="1.8"/></svg>',
  borrar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5M10 11v5.5M14 11v5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  medir: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M8 21h8M12 3l-5 9M12 3l5 9M5 14h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  planos: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  maps: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.5s-6.5-6.2-6.5-11.3a6.5 6.5 0 0 1 13 0c0 5.1-6.5 11.3-6.5 11.3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10.2" r="2.4" fill="currentColor"/></svg>',
  waze: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 20 20.5 12 16.3 4 20.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  // herramientas de la estructura, en el mismo trazo que Maps y Waze
  verticalidad: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="3.6" r="1.4" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 5v8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M9.5 13h5l1 2.5L12 21l-3.5-5.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  tension: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12h10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M6.5 8 2.5 12l4 4M17.5 8l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cargas: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v14M8.5 21h7M8.5 8.5h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><rect x="4" y="3" width="4.5" height="10" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><rect x="15.5" y="3" width="4.5" height="10" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  cargasReales: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v14M8.5 21h7M8.5 8.5h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><rect x="4" y="3" width="4.5" height="10" rx="1.2" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><rect x="15.5" y="3" width="4.5" height="10" rx="1.2" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  copiar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11.5" height="11.5" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15.5 5.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
};
function atajo(href, icono, texto) {
  return href
    ? `<a class="atajo" href="${esc(href)}" target="_blank" rel="noopener">${ICONO[icono]}<span>${texto}</span></a>`
    : `<span class="atajo apagado" title="Sin ${texto.toLowerCase()} cargados">${ICONO[icono]}<span>${texto}</span></span>`;
}

// Guía visual: íconos de trazo para volver y cerrar (no caracteres de texto)
const ICO_VOLVER = '<svg class="ico-nav" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg>';
const ICO_CERRAR = '<svg class="ico-nav" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
// Ficha (panel lateral): «‹ Volver a la lista» y ✕. Abierta desde el mapa: solo ✕ (volver al mapa = cerrar).
const barraCerrar = (texto) => `<div class="cabeza-acciones${texto === "Volver al mapa" ? " solo-cerrar" : ""}">
  ${texto === "Volver al mapa" ? "" : `<button type="button" class="volver">${ICO_VOLVER} ${texto}</button>`}
  <button type="button" class="cerrar" aria-label="Cerrar" title="Cerrar">${ICO_CERRAR}</button></div>`;
// Pantalla de trabajo (administración, herramientas, tabla): barra fija con ‹ Volver, título (y sección en gris) y una acción
const barraPagina = (titulo, accion = "") => {
  const [t, ...r] = String(titulo).split(" · ");
  return `<header class="med-barra barra-pagina"><button type="button" class="boton boton-chico volver" data-volver>${ICO_VOLVER} Volver</button>
  <h2>${t}${r.length ? ` <small>· ${r.join(" · ")}</small>` : ""}</h2>${accion}</header>`;
};
function enlazarCerrar(cont, fn) {
  cont.querySelectorAll(".volver, .cerrar").forEach((b) => (b.onclick = fn));
  cont.classList.toggle("pagina", !!cont.querySelector(":scope > .cab-pagina"));
}
// Computadora: la ficha ocupa la columna del panel y el mapa (con sus botones) se corre a la derecha.
// Un botón de panel (Capas, Filtros…) abre su panel encima de la ficha; volver a la estructura lo cierra.
function fichaAlCostado(abrir) {
  if (movil.matches) return;
  const app = $("#vista-app");
  if (abrir) {
    if (!app.classList.contains("con-ficha")) UI.antesFicha = { plegado: UI.plegado, modo: UI.modo };
    app.classList.add("con-ficha");
    UI.plegado = true;
  } else {
    app.classList.remove("con-ficha");
    if (UI.antesFicha) UI.plegado = UI.antesFicha.plegado, UI.modo = UI.antesFicha.modo;
    UI.antesFicha = null;
  }
  guardarUI(); aplicarUI();
  if (!UI.plegado) pintarPanel();
}
async function abrirFicha(tipo, id) {
  if (tipo === "mant") return abrirFichaMant(id);
  S.abierta = { tipo, id };
  const ficha = $("#ficha");
  ficha.hidden = false;
  fichaAlCostado(true);
  const g = fichaGuardada(tipo, id);
  const base = S.datos[tipo].find((x) => x.id === id);
  if (id < 0) {
    // punto nuevo cargado sin señal: todavía no está en la base
    if (base) pintarFicha(tipo, base, null, null);
    pintar();
    return;
  }
  if (g) pintarFicha(tipo, g.o, g.hitos, g.notas);
  else {
    ficha.innerHTML = `<div class="ficha-cabeza">${barraCerrar("Volver a la lista")}<p class="tipo-obra">Cargando…</p></div>`;
    enlazarCerrar(ficha, cerrarFicha);
  }
  pintar();
  const m = S.marcadores.get(`${tipo}:${id}`);
  if (m && window.innerWidth > 760) S.mapa.panTo(m.getLatLng());
  const sigue = () => S.abierta && S.abierta.tipo === tipo && S.abierta.id === id;
  try {
    if (!S.api) throw new Error("Failed to fetch");
    const [o, hitos, notas] = await conTiempo(Promise.all([S.api.una(tipo, id), S.api.hitos(tipo, id), S.api.cuaderno(tipo, id)]), 20000);
    const lista = S.datos[tipo];
    const i = lista.findIndex((x) => x.id === id);
    if (i >= 0) {
      const cambio = JSON.stringify(lista[i]) !== JSON.stringify(o);
      lista[i] = o;
      guardarDatos();
      if (cambio) pintar(false);
    }
    guardarFicha(tipo, id, o, hitos || [], notas || []);
    if (!sigue()) return;
    if (g && JSON.stringify([g.o, g.hitos, g.notas]) === JSON.stringify([o, hitos || [], notas || []])) return;
    // se repinta sin perder lo que estabas escribiendo en el cuaderno (con fotos, una grabación o una entrada
    // abierta para editar, no se repinta: lo nuevo se ve la próxima vez)
    if (ficha.querySelector("#form-nota[data-ocupado], .entrada form")) return;
    const borrador = $("#form-nota textarea", ficha)?.value, alto = ficha.scrollTop;
    pintarFicha(tipo, o, hitos || [], notas || []);
    if (borrador) $("#form-nota textarea", ficha).value = borrador;
    ficha.scrollTop = alto;
  } catch (e) {
    if (!sigue()) return;
    if (sinRed(e)) {
      if (!g && base) pintarFicha(tipo, base, null, null);
      estadoDatos("sinred");
    } else aviso("No se pudo abrir la obra: " + e.message, true);
  }
}

function cerrarFicha() {
  S.abierta = null;
  $("#ficha").hidden = true;
  fichaAlCostado(false);
  pintar();
}

function pintarFicha(tipo, o, hitos, notas) {
  notas = notas && notas.filter((n) => (n.origen || "obra") === "obra");   // el de mantenimiento está en su ficha
  const cat = categoria(tipo, o), c = CAT[cat];
  const pasos = ESCALERA[tipo];
  const clave = ["r6", "r3", "vencida", "plazo", "sinfecha", "sinrecep", "provisoria"].includes(cat) ? "recepcion" : cat === "terminada" ? "terminada" : cat;
  const pos = Math.max(0, pasos.indexOf(clave));
  const hechas = new Set((hitos || []).filter((h) => h.estado === "HECHO" && h.etapa).map((h) => h.etapa));
  const tramos = pasos.map((p, i) => {
    const col = CAT[p]?.color || c.color;
    // ej.: infraestructura terminada antes del montaje: el tramo verde queda lleno aunque la obra esté en montaje
    // los tramos de obra (hormigonado, montaje, infraestructura) siguen a su hito, no al orden
    const deObra = hitos && [3, 4, 5].includes(HITO_TRAMO[p]);
    const cls = i === pos ? "tramo actual"
      : deObra ? (hechas.has(HITO_TRAMO[p]) ? "tramo hecho" : "tramo")
      : i < pos || hechas.has(HITO_TRAMO[p]) ? "tramo hecho" : "tramo";
    return `<span class="${cls}" style="--c:${i === pos ? c.color : col}" title="${esc(CAT[p]?.nombre || NOMBRE_TRAMO[p])}"></span>`;
  }).join("");
  const detalle = tipo === "estructura" && (c.recepcion || cat === "plazo") && o.dias_para_recepcion != null
    ? (o.dias_para_recepcion < 0 ? `vencida hace ${-o.dias_para_recepcion} días` : `vence el ${fecha(o.vence_recepcion)}`) : "";

  const datos = tipo === "estructura"
    ? [["Nombre", o.nombre], ["Estructura", o.estructura], ["Licitación", o.licitacion], ["Año", o.anio], ["Director de obra", o.director_obra],
       ["Inicio", fecha(o.fecha_inicio)], ["Fin de obra", fecha(o.fecha_fin)], ["Recepción", o.recepcion || "—"],
       ["Fin previsto pliego", fecha(o.fin_previsto)], ["Fin corregido", fecha(o.fin_corregido)], ["Observaciones", o.observaciones]]
    : [["Nombre", o.nombre], ["Sala", o.sala], ["Localidad", o.localidad], ["Departamento", o.departamento], ["Licitación", o.licitacion],
       ["Tarea", o.tarea], ["Descripción", o.descripcion], ["Director de obra", o.director_obra], ["Fin", fecha(o.fecha_fin)],
       ["Fin previsto", fecha(o.fin_previsto)]];
  const boton = atajo;
  const enlaces = `<div class="atajos">
      ${boton(o.planos, "planos", "Planos")}
      ${boton(o.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${o.lat}%2C${o.lon}&travelmode=driving` : "", "maps", "Maps")}
      ${boton(o.lat != null ? `https://waze.com/ul?ll=${o.lat},${o.lon}&navigate=yes` : "", "waze", "Waze")}
    </div>`;

  const opciones = [["PROY", "Proyecto"], ["CONS", "En obra"], ["FIN", "Terminada"]]
    .map(([v, n]) => `<option value="${v}" ${o.estado === v ? "selected" : ""}>${n}</option>`).join("");

  const ficha = $("#ficha");
  ficha.innerHTML = `
    <div class="ficha-cabeza">
      ${barraCerrar("Volver a la lista")}
      <div class="codigo-fila"><p class="codigo">${esc(o.codigo)}</p>${candadoHtml(tipo, o)}</div>
      <p class="tipo-obra">${tipo === "estructura" ? "Estructura" : "Obra"}${o.nombre ? ` · <b class="nombre-estructura">${esc(o.nombre)}</b>` : ""}${o.localidad ? ", " + esc(o.localidad) : ""}</p>
      <div class="escalera" aria-hidden="true">${tramos}</div>
      <p class="etapa-actual">${simbolo(tipo, o, cat)}${esc(c.nombre)} <small>${esc(detalle)}</small></p>
      ${enlaces}
    </div>
    ${herramientasBloque(tipo, o)}

    <div class="ficha-bloque">
      ${ayudamemoriaHtml(o, tipo)}
      <h2>Hitos</h2>
      ${hitos == null ? `<p class="nota">Sin conexión: los hitos se ven cuando vuelva la señal.</p>`
        : hitos.length ? hitos.map((h) => hitoHtml(h) + (h.estado === "HECHO" && (tipo === "estructura" ? /^implant/i.test(h.nombre || "") : h.etapa === 2) ? finPrevistoHtml(o, tipo, h) : "")
            + (tipo === "estructura" && /^infraestructura finalizada/i.test(h.nombre || "") ? finCorregidoHtml(o) : "")).join("")
        : `<p class="nota">Esta obra no tiene hitos cargados.</p>`}
      ${editor() ? "" : `<p class="nota">Tu usuario es de solo lectura.</p>`}
    </div>

    <div class="ficha-bloque">
      <div class="bloque-titulo"><h2>Cuaderno de obra</h2>
</div>
      ${barraCuadernoHtml(editor(), notas)}
      ${notas == null ? `<p class="nota">Sin conexión: el cuaderno se ve cuando vuelva la señal.</p>` : notas.length ? notas.map((n) => entradaHtml(n, editor())).join("")
        : `<p class="nota">Todavía no hay entradas. ${editor() ? "Agregá la primera con «Agregar al cuaderno»." : ""}</p>`}
    </div>

    <div class="ficha-bloque">
      <div class="bloque-titulo"><h2>Datos</h2>
        ${editor() ? `<button type="button" class="lapiz" id="editar-datos" aria-label="Editar datos" title="Editar datos"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m13.5 6.5 4 4" stroke="currentColor" stroke-width="1.8"/></svg></button>` : ""}</div>
      <div id="datos-cuerpo"><dl class="datos">${datos.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v ?? "—") || "—"}</dd>`).join("")}</dl></div>
      ${editor() ? `<label class="form" style="margin-top:10px">Situación
        <select id="cambiar-estado">${opciones}</select></label>
        <p class="nota" style="margin-top:6px">${tipo === "estructura" ? 'Pasa sola a "En obra" al marcar Implantado, y a "Terminada" con Hormigonado, Montado e Infraestructura finalizada.' : 'Pasá a "En obra" cuando arranca. El fin se marca con su hito.'}</p>` : ""}
    </div>
    ${bloqueBorrar(tipo, o)}`;

  enlazarCerrar(ficha, cerrarFicha);
  enlazarBorrar(ficha, tipo, o);
  ficha.querySelectorAll(".hito").forEach((row) => enlazarHito(row, tipo, o.id));
  enlazarCuaderno(ficha, { tipo, o, notas, puede: editor(), volver: () => abrirFicha(tipo, o.id), placeholder: "Qué pasó, qué se resolvió o qué falta" });
  const xc = $("#exportar-cuaderno", ficha);
  if (xc) xc.onclick = () => exportarCuadernos(xc, { [tipo]: new Set([o.id]) }, o);
  const fp = $("#fin-previsto", ficha);
  if (fp) alCambiarFecha(fp, async () => {
    try {
      await S.api.guardarDatos(tipo, o.id, { "FIN PREVISTO": fp.value || null });
      aviso(fp.value ? `${ETQ_FIN(tipo)}: ${fecha(fp.value)}` : `${ETQ_FIN(tipo)} borrado`);
      await abrirFicha(tipo, o.id);
    } catch (e) { aviso(e.message, true); }
  });
  const fcor = $("#fin-corregido", ficha);
  if (fcor) alCambiarFecha(fcor, async () => {
    try {
      await S.api.guardarDatos(tipo, o.id, { "FIN CORREGIDO": fcor.value || null });
      aviso(fcor.value ? `Fin corregido: ${fecha(fcor.value)}` : "Fin corregido borrado");
      await abrirFicha(tipo, o.id);
    } catch (e) { aviso(e.message, true); }
  });
  enlazarAyudamemoria(ficha, tipo, o);
  enlazarHerramientas(ficha, tipo, o);
  enlazarCandado(ficha, tipo, o);
  const ed = $("#editar-datos", ficha);
  if (ed) ed.onclick = () => editarDatos(tipo, o);
  const ce = $("#cambiar-estado", ficha);
  if (ce) ce.onchange = async () => {
    try {
      await S.api.cambiarEstado(tipo, o.id, ce.value);
      aviso("Situación actualizada");
      await abrirFicha(tipo, o.id);
    } catch (e) { aviso(e.message, true); }
  };
}

// Fecha prevista de finalización (se puede cambiar cuando sea). Estructuras: debajo de Implantado, y la base
// la completa sola a 2 meses de la implantación (sql/parte38). Obras: debajo del proyecto aprobado.
const PLAZO_PLIEGO_MESES = 2;
const sumarMeses = (f, n) => {
  const [a, m, d] = String(f).slice(0, 10).split("-").map(Number);
  const fin = new Date(Date.UTC(a, m - 1 + n, 1)), ult = new Date(Date.UTC(a, m + n, 0)).getUTCDate();
  fin.setUTCDate(Math.min(d, ult));
  return fin.toISOString().slice(0, 10);
};
function finPrevistoHtml(o, tipo, h) {
  const tarde = atrasada(o);
  const auto = tipo === "estructura" && h?.fecha_real && o.fin_previsto
    && String(o.fin_previsto).slice(0, 10) === sumarMeses(h.fecha_real, PLAZO_PLIEGO_MESES);
  const estado = !o.fin_previsto ? "Sin fecha prevista"
    : o.estado === "FIN" ? "Obra terminada"
    : tarde ? `Pasada hace ${diasAtraso(o)} día${diasAtraso(o) === 1 ? "" : "s"}`
    : `Faltan ${-diasAtraso(o)} días`;
  return `<div class="fin-previsto${tarde ? " tarde" : ""}">
    <label for="fin-previsto">${ETQ_FIN(tipo)}</label>
    ${editor() ? `<input type="date" id="fin-previsto" value="${esc(String(o.fin_previsto || "").slice(0, 10))}">` : `<b>${fecha(o.fin_previsto)}</b>`}
    <span>${estado}${auto ? ` · ${PLAZO_PLIEGO_MESES} meses desde la implantación` : ""}</span></div>`;
}

// Cuaderno: la entrada se cambia en el lugar (fecha, tipo y texto)
const TIPOS_NOTA = ["NOTA", "VISITA", "PROBLEMA", "PEDIDO", "ACTA"];
// ------------------------------------------------------------ cuaderno: notas de voz y fotos
// Fotos: se achican en el dispositivo como en WhatsApp (lado mayor 1600 px, JPEG ~70 %) antes de subir.
// Notas de voz: se graba con el micrófono (Opus en Chrome/Android, AAC en iPhone, ~24 kbit/s); sin transcripción.
// Hasta subirlos quedan guardados en el dispositivo (sirve sin señal).
const ICONO_MIC = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const ICONO_FOTO = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="13.2" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const minSeg = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.round(s || 0) % 60).padStart(2, "0")}`;

async function comprimirFoto(file, lado = 1600, calidad = 0.7) {
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch (e) { img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error("No se pudo leer la foto")); i.src = URL.createObjectURL(file); }); }
  const w0 = img.width, h0 = img.height, k = Math.min(1, lado / Math.max(w0, h0));
  const w = Math.round(w0 * k), h = Math.round(h0 * k);
  const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
  cv.getContext("2d").drawImage(img, 0, 0, w, h);
  const blob = await new Promise((ok) => cv.toBlob(ok, "image/jpeg", calidad));
  return { blob, ancho: w, alto: h };
}
const tipoAudio = () => ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || "";

// botones y vista previa para el formulario de una entrada (nueva o al editar)
const adjuntosFormHtml = () => `<div class="adj-form">
  <div class="adj-acciones">
    <button type="button" class="boton boton-chico" data-grabar>${ICONO_MIC}<span>Nota de voz</span></button>
    <label class="boton boton-chico">${ICONO_FOTO}<span>Fotos</span><input type="file" accept="image/*" multiple hidden data-fotos></label>
  </div>
  <p class="adj-estado" hidden></p>
  <div class="adj-lista"></div></div>`;

function enlazarAdjuntosForm(form) {
  const st = { items: [], grabando: null };
  const lista = form.querySelector(".adj-lista"), estado = form.querySelector(".adj-estado"), bGrab = form.querySelector("[data-grabar]");
  const decir = (t) => { estado.hidden = !t; estado.innerHTML = t || ""; };
  const marcar = () => { if (st.items.length || st.grabando) form.dataset.ocupado = "1"; else delete form.dataset.ocupado; };
  const pintarLista = () => {
    marcar();
    lista.innerHTML = st.items.map((x, i) => x.tipo === "foto"
      ? `<span class="adj-mini"><img src="${x.url}" alt="Foto ${i + 1}"><button type="button" class="adj-quitar" data-quitar="${i}" aria-label="Quitar foto">${ICO_CERRAR}</button></span>`
      : `<span class="adj-mini adj-mini-audio"><audio controls src="${x.url}"></audio><small>${minSeg(x.duracion_s)}</small><button type="button" class="adj-quitar" data-quitar="${i}" aria-label="Quitar nota de voz">${ICO_CERRAR}</button></span>`).join("");
    lista.querySelectorAll("[data-quitar]").forEach((b) => (b.onclick = () => { const [x] = st.items.splice(+b.dataset.quitar, 1); URL.revokeObjectURL(x.url); pintarLista(); }));
  };
  form.querySelector("[data-fotos]").onchange = async (ev) => {
    const fs = [...ev.target.files]; ev.target.value = "";
    for (const f of fs) {
      decir(`Achicando ${fs.length > 1 ? "fotos" : "la foto"}…`);
      try { const c = await comprimirFoto(f); st.items.push({ tipo: "foto", mime: "image/jpeg", ...c, url: URL.createObjectURL(c.blob) }); }
      catch (e) { aviso(e.message, true); }
    }
    decir(""); pintarLista();
  };
  const parar = () => { const g = st.grabando; if (!g) return; g.mr.state !== "inactive" && g.mr.stop(); };
  bGrab.onclick = async () => {
    if (st.grabando) return parar();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return aviso("Este navegador no puede grabar audio.", true);
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { return aviso("No hay permiso para usar el micrófono. Habilitalo en el navegador y probá de nuevo.", true); }
    const mime = tipoAudio(), partes = [], t0 = Date.now();
    const mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24000 });
    const g = st.grabando = { mr, t0 };
    mr.ondataavailable = (e) => e.data.size && partes.push(e.data);
    mr.onstop = () => {
      stream.getTracks().forEach((t) => t.stop()); clearInterval(g.reloj);
      const blob = new Blob(partes, { type: (mr.mimeType || mime || "audio/webm").split(";")[0] });
      st.grabando = null;
      bGrab.classList.remove("grabando"); bGrab.querySelector("span").textContent = "Nota de voz";
      if (blob.size) st.items.push({ tipo: "audio", mime: blob.type, blob, url: URL.createObjectURL(blob), duracion_s: Math.round((Date.now() - t0) / 100) / 10 });
      decir("");
      pintarLista();
    };
    mr.start(1000);
    marcar();
    bGrab.classList.add("grabando");
    const tick = () => { bGrab.querySelector("span").textContent = `Detener ${minSeg((Date.now() - t0) / 1000)}`; };
    tick(); g.reloj = setInterval(tick, 500);
  };
  return {
    hay: () => st.items.length > 0,
    grabando: () => !!st.grabando,
    // los deja en el dispositivo y devuelve lo que se manda con la entrada
    async preparar() {
      const out = [];
      for (const [i, x] of st.items.entries()) out.push({ tipo: x.tipo, mime: x.mime, ancho: x.ancho ?? null, alto: x.alto ?? null, duracion_s: x.duracion_s ?? null,
        transcripcion: x.transcripcion ?? null, orden: i, clave: await guardarAdjuntoLocal(x.blob) });
      return out;
    },
  };
}

// lo ya guardado de cada entrada: se muestra debajo del texto (las fotos chicas; tocándolas, grandes)
S.adjUrl = S.adjUrl || new Map();
async function urlAdjunto(a) {
  if (a.clave) { const b = await leerAdjuntoLocal(a.clave); return b ? URL.createObjectURL(b) : null; }
  if (S.adjUrl.has(a.id)) return S.adjUrl.get(a.id);
  const b64 = await S.api.adjuntoDatos(a.id);
  if (!b64) return null;
  const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([u8], { type: a.mime }));
  S.adjUrl.set(a.id, url);
  return url;
}
// visor de fotos: en el celular se pasa a la siguiente arrastrando para el costado; en la computadora,
// con las flechas de los costados o las del teclado. Recorre las fotos de la misma entrada.
function verFoto(urls, desde = 0) {
  if (typeof urls === "string") urls = [urls];
  let i = desde;
  const varias = urls.length > 1;
  const d = Object.assign(document.createElement("div"), { className: "adj-visor", innerHTML: `<img src="${urls[i]}" alt="Foto" draggable="false">
    <button type="button" class="boton boton-chico visor-cerrar" aria-label="Cerrar">${ICO_CERRAR}</button>
    ${varias ? `<button type="button" class="visor-flecha visor-ant" aria-label="Foto anterior"><svg class="ico-nav" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg></button><button type="button" class="visor-flecha visor-sig" aria-label="Foto siguiente"><svg class="ico-nav" viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5.5 6.5 6.5-6.5 6.5"/></svg></button><span class="visor-cuenta"></span>` : ""}` });
  const img = d.querySelector("img"), cuenta = d.querySelector(".visor-cuenta");
  const mostrarN = () => { img.src = urls[i]; if (cuenta) cuenta.textContent = `${i + 1} / ${urls.length}`; img.style.transform = ""; };
  const ir = (paso) => { if (!varias) return; i = (i + paso + urls.length) % urls.length; mostrarN(); };
  const cerrar = () => { d.remove(); document.removeEventListener("keydown", teclas); };
  const teclas = (e) => {
    if (e.key === "Escape") cerrar();
    else if (e.key === "ArrowRight") ir(1);
    else if (e.key === "ArrowLeft") ir(-1);
  };
  document.addEventListener("keydown", teclas);
  d.querySelector(".visor-cerrar").onclick = cerrar;
  if (varias) { d.querySelector(".visor-ant").onclick = (e) => { e.stopPropagation(); ir(-1); }; d.querySelector(".visor-sig").onclick = (e) => { e.stopPropagation(); ir(1); }; }
  // arrastrar: la foto acompaña el dedo y, pasado un tramo, cambia
  let x0 = null, y0 = 0, movido = false;
  d.addEventListener("pointerdown", (e) => { if (e.target.closest("button")) return; x0 = e.clientX; y0 = e.clientY; movido = false; });
  d.addEventListener("pointermove", (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0;
    if (Math.abs(dx) > 8) movido = true;
    if (varias && movido) { img.style.transition = "none"; img.style.transform = `translateX(${dx}px)`; }
  });
  const soltar = (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; img.style.transition = "";
    if (varias && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) ir(dx < 0 ? 1 : -1);
    else if (!movido && e.target === d) cerrar();   // un toque en el fondo cierra
    else img.style.transform = "";
  };
  d.addEventListener("pointerup", soltar);
  d.addEventListener("pointercancel", () => { x0 = null; img.style.transform = ""; });
  mostrarN();
  document.body.append(d);
}
async function pintarAdjuntos(cont, notas) {
  const conAdj = cont.querySelectorAll("[data-adj-nota]");
  if (!conAdj.length) return;
  let lista = [];
  const ids = (notas || []).filter((n) => !n.pendiente && n.id > 0).map((n) => n.id);
  try { lista = await S.api.adjuntos(ids); } catch (e) { /* sin señal: solo los del dispositivo */ }
  for (const n of notas || []) if (n.pendiente && n.adjuntos?.length) lista.push(...n.adjuntos.map((a) => ({ ...a, nota_id: n.id })));
  for (const el of conAdj) {
    const propios = lista.filter((a) => String(a.nota_id) === el.dataset.adjNota);
    if (!propios.length) continue;
    el.innerHTML = propios.map((a, i) => a.tipo === "foto" ? `<button type="button" class="adj-foto" data-i="${i}" aria-label="Ver foto"><span class="cargando"></span></button>`
      : `<div class="adj-audio" data-i="${i}"><span class="nota">Nota de voz ${minSeg(a.duracion_s)}</span></div>`).join("");
    propios.forEach(async (a, i) => {
      const nodo = el.querySelector(`[data-i="${i}"]`);
      try {
        const url = await urlAdjunto(a);
        if (!url || !nodo.isConnected) return;
        if (a.tipo === "foto") { nodo.innerHTML = `<img src="${url}" alt="Foto" loading="lazy">`; nodo.onclick = () => {
          const imgs = [...el.querySelectorAll(".adj-foto img")];
          verFoto(imgs.map((x) => x.src), Math.max(0, imgs.findIndex((x) => x.closest(".adj-foto") === nodo)));
        }; }
        else nodo.insertAdjacentHTML("beforeend", `<audio controls preload="metadata" src="${url}"></audio>`);
      } catch (e) { nodo.innerHTML = `<span class="nota">No se pudo cargar</span>`; }
    });
  }
}

// entradas del cuaderno con su botón Editar (adentro: Guardar, Eliminar y Cancelar)
const entradaHtml = (n, puede) => `<div class="entrada" data-nota="${n.id}"><div class="meta"><b>${fecha(String(n.fecha).slice(0, 10))}</b><span>${esc(n.tipo[0] + n.tipo.slice(1).toLowerCase())}</span><span>${esc(n.autor || "")}</span>${n.pendiente ? `<span class="sin-subir">sin subir</span>` : ""}
  ${puede && !n.pendiente ? `<button type="button" class="boton boton-chico entrada-editar" data-editar-nota="${n.id}">Editar</button>` : ""}</div>${n.texto ? `<p>${esc(n.texto)}</p>` : ""}<div class="adj-entrada" data-adj-nota="${n.id}"></div></div>`;
// barra del cuaderno: solo «Agregar al cuaderno» y, si hay entradas, «Descargar»; escribir se hace en una ventana
const barraCuadernoHtml = (puede, notas) => (puede || notas?.length) ? `<div class="cuaderno-barra">
  ${puede ? `<button type="button" class="boton boton-primario" data-nueva-nota>Agregar al cuaderno</button>` : ""}
  ${notas?.length ? `<button type="button" class="boton" id="exportar-cuaderno" title="Descargar este cuaderno en Word"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Descargar</button>` : ""}
</div>` : "";
function enlazarCuaderno(ficha, { tipo, o, notas, puede, origen = "obra", volver, placeholder = "" }) {
  const nb = ficha.querySelector("[data-nueva-nota]");
  if (nb) nb.onclick = () => ventanaNota({ tipo, o, origen, volver, placeholder });
  ficha.querySelectorAll("[data-editar-nota]").forEach((bt) => {
    const n = (notas || []).find((x) => String(x.id) === bt.dataset.editarNota);
    if (n) bt.onclick = () => ventanaNota({ tipo, o, origen, volver, n });
  });
  pintarAdjuntos(ficha, notas);
}
// compatibilidad: abrir una entrada para editar desde otro lado
const editarNota = (el, n, tipo, o, volver = () => abrirFicha(tipo, o.id)) => ventanaNota({ tipo, o, origen: n.origen || "obra", volver, n });

// Ventana para escribir o editar una entrada. Arriba solo el código y el nombre de la obra; abajo Guardar,
// Eliminar (si la entrada ya existe) y Cancelar. En el celular ocupa toda la pantalla.
function ventanaNota({ tipo, o, origen = "obra", volver, n = null, placeholder = "" }) {
  document.querySelector(".cn-modal")?.remove();
  const nueva = !n, mant = origen === "mantenimiento";
  const caja = document.createElement("div");
  caja.className = "cn-modal";
  caja.innerHTML = `<form class="cn-dialogo form-nota" role="dialog" aria-modal="true" aria-labelledby="cn-titulo">
    <div class="cn-cabeza"><h3 id="cn-titulo">${esc(o.codigo || "")}${o.nombre ? ` <span>${esc(o.nombre)}</span>` : ""}</h3>
      <small>${mant ? "Cuaderno de mantenimiento" : "Cuaderno de obra"}${nueva ? "" : " · editar entrada"}</small></div>
    <div class="cn-cuerpo">
      <div class="cn-fila">
        <label>Fecha<input type="date" name="fecha" value="${nueva ? hoy() : esc(String(n.fecha).slice(0, 10))}" required></label>
        <label>Tipo<select name="tipo">${TIPOS_NOTA.map((t) => `<option value="${t}" ${!nueva && n.tipo === t ? "selected" : ""}>${t[0] + t.slice(1).toLowerCase()}</option>`).join("")}</select></label>
      </div>
      <textarea name="texto" placeholder="${esc(placeholder)}" aria-label="Texto de la entrada">${nueva ? "" : esc(n.texto || "")}</textarea>
      ${nueva ? "" : `<div class="adj-guardados"></div>`}
      ${adjuntosFormHtml()}
    </div>
    <div class="acciones cn-pie">${nueva ? "" : `<button class="boton boton-peligro pie-izq" type="button" data-eliminar>Eliminar</button>`}
      <button class="boton" type="button" data-cancelar>Cancelar</button>
      <button class="boton boton-primario" type="submit">Guardar</button></div>
  </form>`;
  document.body.appendChild(caja);
  document.body.classList.add("cn-abierta");
  const f = caja.querySelector("form"), adj = enlazarAdjuntosForm(f), quitar = new Set();
  const textoInicial = f.texto.value;
  const cerrar = () => { caja.remove(); document.body.classList.remove("cn-abierta"); };
  const cancelar = async () => {
    if (adj.grabando()) return aviso("Primero detené la grabación.", true);
    const cambio = f.texto.value !== textoInicial || adj.hay() || quitar.size;
    if (cambio && !(await confirmar("¿Descartar lo que escribiste?"))) return;
    cerrar();
  };
  f.querySelector("[data-cancelar]").onclick = cancelar;
  caja.addEventListener("click", (ev) => { if (ev.target === caja) cancelar(); });
  caja.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { ev.preventDefault(); cancelar(); } });
  setTimeout(() => { f.texto.focus(); if (!nueva) f.texto.setSelectionRange(f.texto.value.length, f.texto.value.length); }, 50);

  if (!nueva) {
    // fotos y audios ya guardados: se pueden quitar
    const guard = f.querySelector(".adj-guardados");
    S.api.adjuntos([n.id]).then((lista) => {
      if (!lista.length || !guard.isConnected) return;
      guard.innerHTML = `<div class="adj-lista">${lista.map((a) => `<span class="adj-mini${a.tipo === "audio" ? " adj-mini-audio" : ""}" data-adj="${a.id}">${a.tipo === "foto" ? '<span class="cargando"></span>' : `<small>Nota de voz · ${minSeg(a.duracion_s)}</small>`}<button type="button" class="adj-quitar" aria-label="Quitar">${ICO_CERRAR}</button></span>`).join("")}</div>`;
      for (const a of lista) {
        const nodo = guard.querySelector(`[data-adj="${a.id}"]`);
        if (a.tipo === "foto") urlAdjunto(a).then((u) => { if (u) nodo.querySelector(".cargando").outerHTML = `<img src="${u}" alt="Foto">`; }).catch(() => {});
        nodo.querySelector(".adj-quitar").onclick = () => { const q = quitar.has(a.id); q ? quitar.delete(a.id) : quitar.add(a.id); nodo.classList.toggle("quitado", !q); };
      }
    }).catch(() => {});
    f.querySelector("[data-eliminar]").onclick = async () => {
      if (!(await confirmar(`¿Eliminar la entrada del ${fecha(String(n.fecha).slice(0, 10))}?\n«${String(n.texto || "").slice(0, 120)}»`))) return;
      try { await S.api.borrarNota(n.id); cerrar(); aviso("Entrada eliminada (se puede deshacer en el historial)"); await volver(); }
      catch (e) { aviso(e.message, true); }
    };
  }

  f.onsubmit = async (ev) => {
    ev.preventDefault();
    if (adj.grabando()) return aviso("Primero detené la grabación.", true);
    const texto = f.texto.value.trim();
    if (nueva && !texto && !adj.hay()) return aviso("Escribí algo, grabá una nota de voz o agregá una foto.", true);
    const b = f.querySelector("[type=submit]"); b.disabled = true; b.textContent = adj.hay() ? "Subiendo…" : "Guardando…";
    try {
      if (nueva) {
        // una sola vez por entrada: si se corta y se vuelve a apretar, sigue con la misma entrada y las mismas fotos
        if (adj.hay() && !f._envio) f._envio = { clave: `n${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, adjuntos: await adj.preparar() };
        const env = f._envio;
        await S.api.agregarNota(tipo, o.id, { fecha: f.fecha.value, tipo: f.tipo.value, texto, autor: S.perfil.nombre, ...(mant ? { origen } : {}),
          ...(env ? { adjuntos: env.adjuntos, clave: env.clave } : {}) });
        f._envio = null;
        cerrar();
        aviso(mant ? "Entrada agregada al cuaderno de mantenimiento" : "Entrada agregada al cuaderno");
      } else {
        await S.api.editarNota(n.id, { fecha: f.fecha.value, tipo: f.tipo.value, texto });
        for (const id of quitar) await S.api.borrarAdjunto(id);
        quitar.clear();
        if (adj.hay()) {
          if (!f._envio) f._envio = await adj.preparar();   // un reintento sigue con las mismas fotos (no se repiten)
          await S.api.agregarAdjuntos(n.id, f._envio);
          f._envio = null;
        }
        cerrar();
        aviso("Entrada guardada");
      }
      await volver();
    } catch (e) {
      aviso(f._envio ? `${e.message} Volvé a apretar «Seguir subiendo»: no se repite la entrada.` : e.message, true, 9000);
      b.disabled = false; b.textContent = f._envio ? "Seguir subiendo" : "Guardar";
    }
  };
}

// Fechas de la ficha que se guardan solas. En la computadora el año se escribe cifra por cifra
// (0002, 0020, 0202, 2027) y cada cifra dispara «change»: se guarda recién con un año completo, un rato
// después de dejar de escribir o al salir de la casilla; así no se repinta la ficha en medio del año.
function alCambiarFecha(inp, guardar, permiteVacio = true) {
  // Un campo de fecha avisa «change» con cada parte que se escribe (día, mes, cada dígito del año).
  // Por eso, mientras se escribe, se guarda solo con Enter o al salir del campo; si se elige en el
  // calendario sin que el campo tenga el foco (celular), se guarda enseguida. Solo fechas completas
  // (año 1990–2100); vaciarlo borra la fecha al salir; una fecha a medio escribir vuelve a la anterior.
  let reloj = null, ultimo = inp.value;
  const completa = (v) => !!v && +v.slice(0, 4) >= 1990 && +v.slice(0, 4) <= 2100;
  const ya = (final) => {
    clearTimeout(reloj); reloj = null;
    const v = inp.value;
    if (v === ultimo) return;
    if (inp.validity?.badInput) { if (final) inp.value = ultimo; return; }   // a medio escribir
    if (!(completa(v) || (final && !v && permiteVacio))) { if (final && v) inp.value = ultimo; return; }
    ultimo = v;
    guardar();
  };
  let enfocado = false;   // con los eventos focus y blur, que no saltan al pasar de una parte a otra
  inp.addEventListener("focus", () => (enfocado = true));
  inp.addEventListener("change", () => { clearTimeout(reloj); reloj = !enfocado && completa(inp.value) ? setTimeout(() => ya(false), 300) : null; });
  inp.addEventListener("blur", () => { enfocado = false; ya(true); });
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") ya(true); });
}

// Estructuras: fin corregido, entre «Infraestructura finalizada» y «Recepción provisoria» (no marca nada en el mapa)
// Fin corregido: plegado hasta que falten 30 días (o menos) para el fin previsto pliego, o ya tenga fecha
const DIAS_ABRIR_CORREGIDO = 30;
function finCorregidoHtml(o) {
  const dp = diasAlFin(o);
  if (!o.fin_corregido && !(dp != null && dp <= DIAS_ABRIR_CORREGIDO))
    return `<details class="fin-corregido-plegado"><summary>Fin corregido</summary>${finCorregidoCaja(o)}</details>`;
  return finCorregidoCaja(o);
}
function finCorregidoCaja(o) {
  const n = diasAlCorregido(o), tarde = n != null && n < 0;
  const estado = !o.fin_corregido ? "Sin fecha corregida" : o.estado === "FIN" ? "Obra terminada"
    : n === 0 ? "Vence hoy" : tarde ? `Pasada hace ${-n} día${n === -1 ? "" : "s"}` : `Faltan ${n} día${n === 1 ? "" : "s"}`;
  return `<div class="fin-previsto fin-corregido${tarde ? " tarde" : ""}">
    <label for="fin-corregido">Fin corregido</label>
    ${editor() ? `<input type="date" id="fin-corregido" value="${esc(String(o.fin_corregido || "").slice(0, 10))}">` : `<b>${fecha(o.fin_corregido)}</b>`}
    <span>${estado}</span></div>`;
}

// Ayudamemoria: OI, Notificación (solo estructuras) y ART (solo estructuras). No cambian etapas ni hitos.
// OI: al marcarla arma y descarga la planilla de solicitud (plantilla «solicitud-oi.xlsx», sql/parte41-42).
// Notificación: copia al portapapeles la nota de pedido con la fecha del día; se puede volver a copiar.
const tildado = (v) => v === true || v === "true" || v === "t" || v === 1;
const CHECK_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="2.5"/><path d="m4.5 8.2 2.3 2.3 4.7-4.9"/></svg>';
function ayudamemoriaHtml(o, tipo) {
  const ed = editor() ? "" : "disabled";
  const oi = tildado(o.oi), art = tildado(o.art), notif = !!o.notificacion;
  const notifTitulo = notif ? `Copiada el ${fecha(String(o.notificacion).slice(0, 10))}. Tocá para copiarla de nuevo con la fecha de hoy` : "Copia la nota de pedido con la fecha de hoy";
  return `<div class="ayudamemoria">
    <label class="ayuda${oi ? " hecho" : ""}" title="${oi ? "Tocá para desmarcar" : "Arma y descarga la planilla de solicitud de OI"}"><span data-texto-oi>${oi ? "OI solicitada" : "Solicitar OI"}</span>
      <input type="checkbox" data-ayuda="OI" ${oi ? "checked" : ""} ${ed}></label>
    ${tipo === "estructura" ? `<button type="button" class="ayuda ayuda-boton${notif ? " hecho" : ""}" data-notif title="${notifTitulo}">Notificación${CHECK_SVG}</button>
    <label class="ayuda${art ? " hecho" : ""}" title="Ayudamemoria: tildalo cuando esté hecho">ART cargado
      <input type="checkbox" data-ayuda="ART" ${art ? "checked" : ""} ${ed}></label>` : ""}</div>`;
}
// guarda un dato suelto de la ficha (OI, ART, NOTIFICACIÓN) y lo refleja en los datos y la copia del dispositivo
async function guardarAyuda(tipo, o, col, k, valor) {
  await S.api.guardarDatos(tipo, o.id, { [col]: valor });
  o[k] = valor;
  const base = S.datos[tipo].find((x) => x.id === o.id);
  if (base) base[k] = valor;
  cambiarFichaGuardada(tipo, o.id, (g) => { g.o[k] = valor; });
  guardarDatos();
}
const errorAyuda = (e) => /no hay campos|column/i.test(e.message)
  ? "Falta preparar la base: corré sql/parte42_nombre_obras_oi_notificacion.sql en Neon y tocá Refresh schema cache." : e.message;
function enlazarAyudamemoria(ficha, tipo, o) {
  ficha.querySelectorAll("[data-ayuda]").forEach((c) => (c.onchange = async () => {
    const col = c.dataset.ayuda, k = col.toLowerCase(), valor = c.checked;
    c.disabled = true;
    try {
      if (col === "OI" && valor) {
        const fila = tipo === "estructura" ? filaOIEstructura(o) : await elegirFilaOI(o);
        if (!fila) throw new Error("");
        await descargarSolicitudOI(o, fila);
      } else if (col === "OI" && !(await confirmar("¿Desmarcar «OI solicitada»? Vuelve a quedar sin solicitar."))) throw new Error("");
      await guardarAyuda(tipo, o, col, k, valor);
      c.closest(".ayuda").classList.toggle("hecho", valor);
      if (col === "OI") c.closest(".ayuda").querySelector("[data-texto-oi]").textContent = valor ? "OI solicitada" : "Solicitar OI";
    } catch (e) {
      c.checked = !valor;
      if (e.message) aviso(errorAyuda(e), true, 9000);
    } finally { c.disabled = !editor(); }
  }));
  const bn = ficha.querySelector("[data-notif]");
  if (bn) precargarNotificacion().catch(() => {});   // así la copia sale enseguida (el portapapeles necesita el toque reciente)
  if (bn) bn.onclick = async () => {
    bn.disabled = true;
    try {
      const hoyISO = hoy();
      await copiarNotificacion(o, hoyISO);
      aviso("Notificación copiada: pegala en el correo o en Word");
      bn.classList.add("hecho");
      bn.title = `Copiada el ${fecha(hoyISO)}. Tocá para copiarla de nuevo con la fecha de hoy`;
      if (editor()) await guardarAyuda(tipo, o, "NOTIFICACIÓN", "notificacion", hoyISO).catch((e) => aviso(errorAyuda(e), true, 9000));
    } catch (e) { aviso(e.message, true, 9000); }
    finally { bn.disabled = false; }
  };
}

// ---- Solicitud de OI: planilla (privada) con una fila por tipo de obra, de la 4 a la 9; se llena la columna D
// (Localidad: nombre), la E (Código) y una X en la F. Los nombres de las filas se leen de la propia planilla.
// Las filas 7 y 8 son de estructuras; a las obras se les ofrecen las otras 4.
const FILAS_OI = [4, 5, 6, 7, 8, 9], FILAS_OI_OBRA = [4, 5, 6, 9];
// estructuras: «de porte», salvo los monopolos de 25 m (columnas)
const filaOIEstructura = (o) => (/MONOPOLO\s*25\b/i.test(String(o.estructura || "")) ? 8 : 7);
async function elegirFilaOI(o) {
  const XLSX = await prepararExcel();
  const hoja = XLSX.read(await bajarPlantilla("solicitud-oi.xlsx"), { type: "array" }).Sheets;
  const ws = hoja[Object.keys(hoja)[0]];
  const opciones = FILAS_OI_OBRA.map((f) => [f, String(ws["A" + f]?.v ?? `Fila ${f}`).trim()]);
  return new Promise((listo) => {
    document.querySelector(".modal-fondo")?.remove();
    const fondo = document.createElement("div");
    fondo.className = "modal-fondo";
    fondo.innerHTML = `<form class="modal form" role="dialog" aria-modal="true" aria-labelledby="titulo-oi">
        <h2 id="titulo-oi">¿Qué tipo de obra es?</h2>
        <p class="nota">${esc(o.codigo || "")}${o.nombre ? " · " + esc(o.nombre) : ""}: se marca con X en esa fila de la planilla de solicitud de OI.</p>
        <div class="opciones-oi">${opciones.map(([f, t], n) => `<label><input type="radio" name="fila" value="${f}" ${n === 0 ? "required" : ""}> ${esc(t)}</label>`).join("")}</div>
        <div class="dos"><button class="boton" type="button" data-cancelar>Cancelar</button>
          <button class="boton boton-primario" type="submit">Crear y descargar</button></div>
      </form>`;
    document.body.append(fondo);
    const f = fondo.querySelector("form");
    const cerrar = (v) => { fondo.remove(); listo(v); };
    f.querySelector("[data-cancelar]").onclick = () => cerrar(null);
    fondo.addEventListener("keydown", (ev) => { if (ev.key === "Escape") cerrar(null); });
    f.onsubmit = (ev) => { ev.preventDefault(); cerrar(Number(f.fila.value) || null); };
    f.querySelector("input").focus();
  });
}
async function descargarSolicitudOI(o, fila) {
  if (!o.nombre) aviso("Ojo: no tiene nombre cargado, la columna Localidad queda vacía", true, 7000);
  const { XLSX, zip, leer, poner } = await abrirPlantilla("solicitud-oi.xlsx");
  let h = leer("xl/worksheets/sheet1.xml");
  for (const f of FILAS_OI) for (const c of ["D", "E", "F"]) h = ponerCelda(h, c + f, null);
  h = ponerCelda(h, "D" + fila, o.nombre || null);
  h = ponerCelda(h, "E" + fila, o.codigo || null);
  h = ponerCelda(h, "F" + fila, "X");
  poner("xl/worksheets/sheet1.xml", h);
  const limpio = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ._-]+/g, "").trim();
  descargarZip(XLSX, zip, `Solicitud OI ${limpio(o.codigo)}${o.nombre ? " - " + limpio(o.nombre) : ""}.xlsx`);
}

// ---- Notificación: se arma con la plantilla Word privada «notificacion.docx» (Plantillas de exportación), que lleva
// {FECHA}, {OBJETO} (nombre + RBS + (código)), {FIRMA}, {NOMBRE}, {CODIGO} y {DO}; se copia con formato para pegar
// en Word o en el correo. Se respetan la negrita y la alineación de cada párrafo.
function leerParrafosWord(XLSX, bytes, valores) {
  const zip = XLSX.CFB.read(bytes, { type: "buffer" });
  const doc = XLSX.CFB.find(zip, "/word/document.xml");
  if (!doc) throw new Error("La plantilla de la Notificación no es un Word (.docx) válido");
  const xml = new DOMParser().parseFromString(new TextDecoder().decode(doc.content), "application/xml");
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const cuerpo = xml.getElementsByTagNameNS(W, "body")[0];
  const res = [];
  for (const p of cuerpo.getElementsByTagNameNS(W, "p")) {
    const jc = [...p.getElementsByTagNameNS(W, "jc")].find((x) => x.parentNode.localName === "pPr");
    const letras = [];   // [letra, negrita]
    for (const r of p.getElementsByTagNameNS(W, "r")) {
      const rPr = [...r.childNodes].find((x) => x.localName === "rPr");
      const b = rPr && [...rPr.childNodes].find((x) => x.localName === "b");
      const neg = !!b && !/^(0|false)$/.test(b.getAttributeNS(W, "val") || "");
      for (const n of r.childNodes) {
        const t = n.localName === "t" ? n.textContent : n.localName === "tab" ? "\t" : n.localName === "br" ? "\n" : "";
        for (const c of t) letras.push([c, neg]);
      }
    }
    // reemplaza {CLAVE} aunque Word la haya partido en varios trozos; toma la negrita de la primera letra
    const texto = letras.map(([c]) => c).join("");
    const salida = [];
    let k = 0;
    for (const m of texto.matchAll(/\{([A-ZÁÉÍÓÚ]+)\}/g)) {
      if (!(m[1] in valores)) continue;
      salida.push(...letras.slice(k, m.index));
      for (const c of String(valores[m[1]])) salida.push([c, letras[m.index][1]]);
      k = m.index + m[0].length;
    }
    salida.push(...letras.slice(k));
    const partes = [];
    for (const [c, neg] of salida) {
      if (partes.length && partes.at(-1)[1] === neg) partes.at(-1)[0] += c; else partes.push([c, neg]);
    }
    res.push({ alinear: jc?.getAttributeNS(W, "val") || "", partes });
  }
  return res;
}
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fechaLarga = (iso) => { const [a, m, d] = iso.split("-").map(Number); return `${d === 1 ? "1°" : d} de ${MESES[m - 1]} de ${a}`; };
let FIRMAS = null, NOTIF_PREVIA = null;
// se baja al abrir la ficha: el portapapeles exige que la copia ocurra enseguida después del toque
function precargarNotificacion() {
  NOTIF_PREVIA ||= Promise.all([prepararExcel(), bajarPlantilla("notificacion.docx"), firmasDO()])
    .then(([XLSX, bytes]) => ({ XLSX, bytes }))
    .catch((e) => { NOTIF_PREVIA = null; throw e; });
  return NOTIF_PREVIA;
}
async function firmasDO() {
  if (FIRMAS) return FIRMAS;
  try { FIRMAS = await S.api.firmasDO(); escribirJSON("obras-oici-firmas-v1", FIRMAS); }
  catch (e) { FIRMAS = leerJSON("obras-oici-firmas-v1"); if (!FIRMAS) throw new Error(errorAyuda(e)); }
  return FIRMAS;
}
async function copiarNotificacion(o, hoyISO) {
  // firma: quien copia, si es director de obra; si no, el director de obra de la estructura
  const mias = (S.perfil?.iniciales_do || "").trim();
  const ini = mias || partesDO(o.director_obra)[0];
  if (!ini) throw new Error("La estructura no tiene director de obra (D.O.): cargalo en Datos para que la nota lleve la firma.");
  const firmas = await firmasDO();
  const firma = mias
    ? { titulo: firmas.find((f) => normal(f.iniciales) === normal(mias))?.titulo || "Ing.", nombre: S.perfil.nombre }
    : firmas.find((f) => normal(f.iniciales) === normal(ini));
  if (!firma?.nombre) throw new Error(`Ningún usuario tiene asignado el director de obra ${ini}: asignáselo a su usuario en Ajustes > Usuarios y permisos, para que la nota lleve su nombre.`);
  if (!o.nombre) aviso("Ojo: no tiene nombre cargado, en el objeto va solo el código", true, 7000);
  // (si el nombre ya dice RBS, no se repite)
  const valores = {
    FECHA: fechaLarga(hoyISO), NOMBRE: o.nombre || "", CODIGO: o.codigo || "", DO: ini,
    OBJETO: [o.nombre, /\bRBS\b/i.test(o.nombre || "") ? "" : "RBS", o.codigo ? `(${o.codigo})` : ""].filter(Boolean).join(" "),
    FIRMA: `${firma.titulo} ${firma.nombre}`,
  };
  const { XLSX, bytes } = await precargarNotificacion();
  const parrafos = leerParrafosWord(XLSX, bytes, valores);
  const html = `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt">` + parrafos.map((q) => {
    const al = q.alinear === "right" || q.alinear === "end" ? "right" : q.alinear === "center" ? "center" : q.alinear === "both" ? "justify" : "";
    const cuerpo = q.partes.map(([t, neg]) => (neg ? `<b>${esc(t)}</b>` : esc(t))).join("") || "&nbsp;";
    return `<p${al ? ` align="${al}"` : ""} style="margin:0 0 10pt;line-height:115%;${al ? `text-align:${al};` : ""}">${cuerpo}</p>`;
  }).join("") + `</div>`;
  const lineas = parrafos.map((q) => q.partes.map(([t]) => t).join(""));
  const texto = lineas.join("\n");
  // Primero con el evento «copy» del navegador: pasa el HTML tal cual (Word respeta la alineación y la negrita).
  // La API nueva del portapapeles limpia el HTML y Word pierde la alineación a la derecha.
  let ok = false;
  const alCopiar = (ev) => { ev.clipboardData.setData("text/html", html); ev.clipboardData.setData("text/plain", texto); ev.preventDefault(); ok = true; };
  document.addEventListener("copy", alCopiar);
  try { document.execCommand("copy"); } catch (e) { /* sigue con la otra forma */ }
  document.removeEventListener("copy", alCopiar);
  if (ok) return;
  try {
    await navigator.clipboard.write([new ClipboardItem({
      "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([texto], { type: "text/plain" }) })]);
  } catch (e) {
    try { await navigator.clipboard.writeText(texto); }
    catch (e2) { throw new Error("El navegador no dejó copiar al portapapeles. Probá de nuevo tocando el botón."); }
  }
}

// ------------------------------------------------------------ color de candado (listado de llaves por zona)
// El listado (colores y lugares) está en la base (sql/parte43) y se edita en Ajustes > Candados; acá no hay datos.
// Automático según dónde está el punto: si su departamento tiene localidades con ubicación, el color de la más
// cercana; si no, el del departamento. Si está mal, se elige otro a mano (columna CANDADO; vacía = automático).
const CLAVE_CANDADOS = "obras-oici-candados-v1";
let CANDADOS = {}, CANDADO_LUGARES = [];
const bordeCandado = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.12 ? "#9a9a9a" : null;
};
function aplicarCandados(cfg) {
  if (!cfg) return;
  CANDADOS = Object.fromEntries((cfg.colores || []).map((c) => [c.clave, { nombre: c.nombre, color: c.color, borde: bordeCandado(c.color) }]));
  CANDADO_LUGARES = cfg.lugares || [];
}
// la respuesta puede venir como objeto, como lista de una fila o como texto
function normalizarCandados(d) {
  if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { return null; } }
  if (Array.isArray(d)) d = d[0];
  if (d && !d.colores && d.candados) d = normalizarCandados(d.candados);
  return d && Array.isArray(d.colores) ? d : null;
}
async function cargarCandados(intento = 0) {
  let cfg = null;
  try {
    cfg = normalizarCandados(await S.api.candados());
    if (cfg) escribirJSON(CLAVE_CANDADOS, cfg);
  } catch (e) {
    cfg = normalizarCandados(leerJSON(CLAVE_CANDADOS));
    // la base puede tardar en despertar: se reintenta; si sigue fallando, se avisa
    if (intento < 2) { setTimeout(() => cargarCandados(intento + 1).catch(() => {}), 4000 * (intento + 1)); }
    else if (!cfg) aviso("No se pudieron cargar los colores de candado: " + e.message, true, 9000);
  }
  aplicarCandados(cfg);
  refrescarCandadoAbierto();
  return cfg;
}
// si la ficha se abrió antes de que llegaran los colores o el mapa de departamentos, se actualiza sola
let candadoAbierto = null;
function refrescarCandadoAbierto() {
  const ficha = $("#ficha"), b = ficha && $("#candado", ficha);
  if (!b || !candadoAbierto) return;
  const { tipo, o, puede } = candadoAbierto;
  b.outerHTML = candadoHtml(tipo, o, puede);
  enlazarCandado(ficha, tipo, o, puede);
}
// departamentoDe(lat, lon) está más abajo (es el mismo que usa «Punto nuevo»)
// puntos justo en la frontera o la costa (Rivera, Chuy…) que caen apenas fuera del dibujo: el departamento más cercano
function deptoMasCerca(lat, lon) {
  let mejor = null, dmin = Infinity;
  for (const f of S.deptosGeo?.features || []) {
    const polis = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const pol of polis) for (const [x, y] of pol[0]) {
      const d = (x - lon) ** 2 + (y - lat) ** 2;
      if (d < dmin) { dmin = d; mejor = f.properties.nombre; }
    }
  }
  return dmin < 0.05 ? mejor : null; // hasta unos 20 km
}
function candadoAuto(o) {
  if (o.lat == null || o.lon == null) return null;
  const d = departamentoDe(Number(o.lat), Number(o.lon)) || deptoMasCerca(Number(o.lat), Number(o.lon));
  if (!d) return null;
  const delDepto = CANDADO_LUGARES.filter((l) => clave(l.departamento) === clave(d));
  const locs = delDepto.filter((l) => l.lat != null && l.lon != null);
  if (locs.length) {
    const km = (l) => (l.lat - o.lat) ** 2 + ((l.lon - o.lon) * Math.cos((o.lat * Math.PI) / 180)) ** 2;
    return locs.reduce((m, l) => (km(l) < km(m) ? l : m)).color;
  }
  return delDepto.find((l) => l.lat == null)?.color || null;
}
const candadoDe = (o) => (CANDADOS[o.candado] ? { clave: o.candado, auto: false } : { clave: candadoAuto(o), auto: true });
const puntoCandado = (clave, px = 12) => {
  const c = CANDADOS[clave];
  if (!c) return `<span class="candado-punto vacio" style="width:${px}px;height:${px}px"></span>`;
  return `<span class="candado-punto${c.punta ? " punta" : ""}" style="width:${px}px;height:${px}px;background:${c.color};border-color:${c.borde || "rgba(255,255,255,.35)"}"></span>`;
};
function candadoHtml(tipo, o, puede = editor()) {
  candadoAbierto = { tipo, o, puede };
  const { clave, auto } = candadoDe(o);
  const nombre = CANDADOS[clave]?.nombre || "sin datos";
  return `<button type="button" class="candado" id="candado" ${puede ? "" : "disabled"}
      title="Candado: ${esc(nombre)}${auto ? " (automático, según la zona)" : " (elegido a mano)"}${puede ? ". Tocá para cambiarlo" : ""}">
      <span>${esc(nombre)}</span>${puntoCandado(clave, 11)}</button>`;
}
function enlazarCandado(ficha, tipo, o, puede = editor()) {
  const b = $("#candado", ficha);
  if (!b || !puede) return;
  b.onclick = (ev) => {
    ev.stopPropagation();
    document.querySelector(".candado-menu")?.remove();
    const auto = candadoAuto(o), actual = CANDADOS[o.candado] ? o.candado : "";
    const m = document.createElement("div");
    m.className = "candado-menu";
    m.innerHTML = `<p class="nota">Color de candado</p>
      <button type="button" data-c="" aria-pressed="${!actual}">${puntoCandado(auto)} Automático${auto ? ` (${esc(CANDADOS[auto].nombre.toLowerCase())})` : ""}</button>
      ${Object.entries(CANDADOS).map(([k, c]) => `<button type="button" data-c="${k}" aria-pressed="${actual === k}">${puntoCandado(k)} ${esc(c.nombre)}</button>`).join("")}`;
    b.after(m);
    const cerrar = () => { m.remove(); document.removeEventListener("click", fuera); };
    const fuera = (e) => { if (!m.contains(e.target)) cerrar(); };
    setTimeout(() => document.addEventListener("click", fuera), 0);
    m.querySelectorAll("[data-c]").forEach((x) => (x.onclick = async () => {
      const v = x.dataset.c || null;
      cerrar();
      try {
        await S.api.guardarDatos(tipo, o.id, { CANDADO: v });
        o.candado = v;
        const base = S.datos[tipo].find((y) => y.id === o.id);
        if (base) base.candado = v;
        cambiarFichaGuardada(tipo, o.id, (g) => { g.o.candado = v; });
        guardarDatos();
        b.outerHTML = candadoHtml(tipo, o, puede);
        enlazarCandado(ficha, tipo, o, puede);
        aviso(v ? `Candado: ${CANDADOS[v].nombre}` : "Candado automático, según la zona");
      } catch (e) {
        aviso(/no hay campos|column/i.test(e.message) ? "Falta preparar la base para el candado: corré sql/parte23_candado.sql en Neon y tocá Refresh schema cache." : e.message, true, 9000);
      }
    }));
  };
}

function hitoHtml(h) {
  const hecho = h.estado === "HECHO";
  const dis = editor() ? "" : "disabled";
  return `<div class="hito${hecho ? " hecho" : ""}" data-id="${h.id}">
    <input type="checkbox" ${hecho ? "checked" : ""} ${dis} aria-label="${esc(h.nombre)} hecho">
    <span class="nom">${esc(h.nombre)}</span>
    ${hecho ? `<input type="date" value="${h.fecha_real || ""}" ${dis} aria-label="Fecha de ${esc(h.nombre)}">`
      // infraestructura: se puede marcar "en curso" (se está haciendo antes del montaje)
      : h.etapa === 5 && h.estructura_id && editor()
      ? `<button type="button" class="en-curso" aria-pressed="${h.estado === "EN CURSO"}" title="Marcá si se está haciendo la infraestructura">${h.estado === "EN CURSO" ? "En curso" : "¿En curso?"}</button>`
      : `<span class="pend">${h.estado === "PENDIENTE" ? (h.fecha_prevista ? "prevista " + fecha(h.fecha_prevista) : "pendiente") : esc(h.estado.toLowerCase())}</span>`}
  </div>`;
}

function enlazarHito(row, tipo, obraId) {
  const id = Number(row.dataset.id);
  const chk = row.querySelector("input[type=checkbox]");
  const fec = row.querySelector("input[type=date]");
  const guardar = async (cambios, texto) => {
    chk.disabled = true;
    try {
      await S.api.marcarHito(id, cambios);
      aviso(texto);
      await abrirFicha(tipo, obraId);
    } catch (e) { aviso(e.message, true); chk.disabled = false; }
  };
  chk.onchange = () => chk.checked
    ? guardar({ estado: "HECHO", fecha_real: hoy() }, "Hito marcado como hecho")
    : guardar({ estado: "PENDIENTE", fecha_real: null }, "Hito vuelto a pendiente");
  if (fec) alCambiarFecha(fec, () => fec.value && guardar({ fecha_real: fec.value }, "Fecha del hito guardada"), false);
  const ec = row.querySelector(".en-curso");
  if (ec) ec.onclick = () => {
    ec.disabled = true;
    ec.getAttribute("aria-pressed") === "true"
      ? guardar({ estado: "PENDIENTE" }, "Infraestructura vuelta a pendiente")
      : guardar({ estado: "EN CURSO" }, "Infraestructura en curso: la estructura pasa a En infraestructura");
  };
}

// ------------------------------------------------------------ usuarios (solo administradores)
async function abrirAdmin() {
  const caja = $("#admin");
  caja.hidden = false;
  caja.innerHTML = `<div class="ficha-cabeza cab-pagina">${barraPagina("Usuarios")}</div><p class="nota" style="padding:0 16px">Cargando…</p>`;
  enlazarCerrar(caja, () => { caja.hidden = true; });
  let cuentas;
  try { cuentas = await S.api.adminUsuarios(); }
  catch (e) {
    caja.querySelector(".nota").textContent = /admin_usuarios|function|schema cache/i.test(e.message)
      ? "Falta preparar la base para administrar usuarios: corré sql/parte3_admin_usuarios.sql en Neon y tocá Refresh schema cache en la Data API."
      : e.message;
    return;
  }
  const dirs = todosLosDO();
  const pend = cuentas.filter((c) => !c.habilitado), con = cuentas.filter((c) => c.habilitado);
  const tipoSel = (con) => `<select name="tipo"><option value="obras" ${con ? "selected" : ""}>Con obras (director de obra)</option>
      <option value="todas" ${con ? "" : "selected"}>Ve todas las obras</option></select>`;
  const doSel = (actual, con) => {
    const lista = [...new Set([...dirs, ...(actual ? [actual] : [])])].sort((a, b) => a.localeCompare(b, "es"));
    return `<div class="campo-do" ${con ? "" : "hidden"}><label>Director de obra<select name="ini">
        <option value="">Que lo elija el usuario al entrar</option>
        ${lista.map((d) => `<option ${d === actual ? "selected" : ""}>${esc(d)}</option>`).join("")}
        <option value="__otro">Otro (escribir)…</option></select></label>
      <input name="ini_otro" placeholder="Iniciales como figuran en D.O., ej. G.S." autocomplete="off" hidden></div>`;
  };
  const tipoTexto = (c) => (c.sector === "mantenimiento" ? "Mantenimiento" : (c.con_obras ?? !!c.iniciales_do) ? `con obras${c.iniciales_do ? " · " + esc(c.iniciales_do) : " · D.O. sin elegir"}` : "ve todas")
    + (c.jefe ? " · jefe" : "");
  // Sector: dónde edita (en el otro solo mira). El jefe edita en los dos.
  const sectorSel = (c) => `<div class="dos"><label>Sector<select name="sector">
      <option value="obras" ${(c?.sector || "obras") === "obras" ? "selected" : ""}>Proyectos</option>
      <option value="mantenimiento" ${c?.sector === "mantenimiento" ? "selected" : ""}>Mantenimiento</option></select></label>
    <label class="check jefe-check"><input type="checkbox" name="jefe" ${c?.jefe ? "checked" : ""}> Jefe de oficina (edita en los dos)</label></div>`;
  const rolSel = (r) => `<select name="rol"><option value="EDITOR" ${r === "EDITOR" ? "selected" : ""}>Editor</option><option value="LECTOR" ${r === "LECTOR" ? "selected" : ""}>Solo visualizar</option></select>`;
  const reg = (c) => (c.registrado ? "se registró el " + fecha(String(c.registrado).slice(0, 10)) : "");
  caja.innerHTML = `<div class="ficha-cabeza cab-pagina">${barraPagina("Usuarios")}
      <p class="nota">Quien se registra en la web con un correo @antel.com.uy o @mail.antel.com.uy aparece acá. Aprobala: por defecto entra como <b>Solo visualizar</b> (ve todas las obras, sin D.O.); si es director de obra, elegí «Con obras» y cuál.
        El <b>sector</b> dice dónde edita: Proyectos o Mantenimiento; el otro lo ve sin poder cambiar nada. El <b>jefe de oficina</b> edita en los dos.</p></div>
    <div class="ficha-bloque">
      <h2>Esperando habilitación <span class="cuenta">${pend.length || ""}</span></h2>
      ${pend.length ? pend.map((c) => `<form class="form cuenta-form" data-id="${esc(c.user_id)}">
          <p class="cuenta-mail"><b>${esc(c.email)}</b>${c.correo_confirmado === false ? ' <span class="etiqueta etiqueta-aviso" title="Todavía no escribió el código que le llegó al correo: puede no ser el dueño de ese correo">correo sin confirmar</span>' : ""}<br><small>${esc(c.nombre_cuenta || "")} ${reg(c)}</small></p>
          <label>Nombre<input name="nombre" value="${esc(c.nombre_cuenta || "")}" required></label>
          ${sectorSel(null)}
          <div class="dos"><label>Permiso${rolSel("LECTOR")}</label>
          <label class="campo-tipo">Tipo de usuario${tipoSel(false)}</label></div>
          ${doSel("", false)}
          <div class="acciones"><button class="boton boton-peligro pie-izq" type="button" data-eliminar>Descartar pedido</button>
          <button class="boton boton-primario" type="submit">Habilitar</button></div>
        </form>`).join("") : `<p class="nota">No hay cuentas nuevas. Cuando alguien use "Crear cuenta" en la web, va a aparecer acá.</p>`}
    </div>
    <div class="ficha-bloque">
      <h2>Con acceso <span class="cuenta">${con.length}</span></h2>
      ${con.map((c) => `<form class="form cuenta-form" data-id="${esc(c.user_id)}">
          <p class="cuenta-mail"><b>${esc(c.nombre)}</b>${c.admin ? ' <span class="etiqueta">administrador</span>' : ""}<br><small>${esc(c.email)} · ${tipoTexto(c)}</small></p>
          <label>Nombre<input name="nombre" value="${esc(c.nombre)}" maxlength="60" required autocomplete="off"></label>
          ${sectorSel(c)}
          <div class="dos"><label>Permiso${rolSel(c.rol)}</label>
          <label class="campo-tipo" ${c.sector === "mantenimiento" ? "hidden" : ""}>Tipo de usuario${tipoSel(c.con_obras ?? !!c.iniciales_do)}</label></div>
          ${doSel(c.iniciales_do || "", c.sector !== "mantenimiento" && (c.con_obras ?? !!c.iniciales_do))}
          <div class="acciones">${c.user_id === S.perfil.user_id ? "" : `<button class="boton boton-peligro pie-izq" type="button" data-quitar>Quitar acceso</button>
          ${c.admin ? "" : `<button class="boton boton-peligro" type="button" data-eliminar>Eliminar cuenta</button>`}`}
          <button class="boton boton-primario" type="submit">Guardar cambios</button></div>
        </form>`).join("")}
    </div>`;
  enlazarCerrar(caja, () => { caja.hidden = true; });
  caja.querySelectorAll(".cuenta-form").forEach((f) => {
    const campoDO = f.querySelector(".campo-do"), campoTipo = f.querySelector(".campo-tipo");
    // los de mantenimiento no son directores de obra: no se elige tipo ni D.O.
    const verTipo = () => {
      const obras = f.sector.value === "obras";
      campoTipo.hidden = !obras;
      campoDO.hidden = !obras || f.tipo.value !== "obras";
    };
    f.tipo.onchange = verTipo;
    f.sector.onchange = verTipo;
    verTipo();
    f.ini.onchange = () => { f.ini_otro.hidden = f.ini.value !== "__otro"; if (!f.ini_otro.hidden) f.ini_otro.focus(); };
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const con = f.sector.value === "obras" && f.tipo.value === "obras";
      const ini = !con ? "" : f.ini.value === "__otro" ? f.ini_otro.value.trim() : f.ini.value;
      if (con && f.ini.value === "__otro" && !ini) { f.ini_otro.focus(); return aviso("Escribí las iniciales del director de obra.", true); }
      f.querySelectorAll("button").forEach((b) => (b.disabled = true));
      try {
        const r = await S.api.adminHabilitar(f.dataset.id, f.nombre.value.trim(), f.rol.value, ini, con);
        await S.api.adminSector(f.dataset.id, f.sector.value, f.jefe.checked);
        aviso(f.closest(".ficha-bloque").querySelector("h2").textContent.startsWith("Esperando") ? `${f.nombre.value} aprobado` : "Cambios guardados");
        if (r?.sinTipo) aviso("Se guardó el permiso, pero para el tipo de usuario falta correr sql/parte14_tipo_usuario.sql en Neon.", true);
        if (f.dataset.id === S.perfil.user_id) {
          S.perfil = await S.api.perfil();
          $("#nombre-usuario").textContent = S.perfil.nombre;
          if (!conObras() || !S.perfil.iniciales_do) S.f.mias = false;
          ponerModo(); guardarDatos(); pintar(); pintarAjustes();
        }
        abrirAdmin();
      } catch (e) { aviso(e.message, true); f.querySelectorAll("button").forEach((b) => (b.disabled = false)); }
    };
    const del = f.querySelector("[data-eliminar]");
    if (del) del.onclick = async () => {
      const quien = f.querySelector(".cuenta-mail b")?.textContent || "esta cuenta";
      if (!(await confirmar(`¿Eliminar la cuenta de ${quien}?\n\nNo va a poder entrar más a la web (si quiere volver, tiene que crear la cuenta de nuevo). Lo que cargó (cuaderno, mediciones) queda.`))) return;
      f.querySelectorAll("button").forEach((b) => (b.disabled = true));
      try {
        const r = await S.api.adminEliminarCuenta(f.dataset.id);
        aviso(r === "DESCARTADA" ? "Cuenta descartada: sin acceso y fuera de la lista (para borrarla del todo: Neon > Auth > Users)" : "Cuenta eliminada");
        abrirAdmin();
      } catch (e) { aviso(e.message, true); f.querySelectorAll("button").forEach((b) => (b.disabled = false)); }
    };
    const q = f.querySelector("[data-quitar]");
    if (q) q.onclick = async () => {
      if (!(await confirmar(`¿Quitarle el acceso a ${f.nombre.value}? Su cuenta sigue existiendo y la podés volver a habilitar.`))) return;
      try { await S.api.adminQuitar(f.dataset.id); aviso("Acceso quitado"); abrirAdmin(); }
      catch (e) { aviso(e.message, true); }
    };
  });
}

// ------------------------------------------------------------ mi director de obra (usuarios "con obras")
// Se pregunta la primera vez que entra un usuario con obras que todavía no tiene D.O.;
// también se puede cambiar desde Ajustes > Mi cuenta.
function preguntarDO(desdeAjustes) {
  document.querySelector(".modal-fondo")?.remove();
  const actual = S.perfil?.iniciales_do || "";
  const dirs = [...new Set([...todosLosDO(), ...(actual ? [actual] : [])])].sort((a, b) => a.localeCompare(b, "es"));
  const fondo = document.createElement("div");
  fondo.className = "modal-fondo";
  fondo.innerHTML = `<form class="modal form" novalidate role="dialog" aria-modal="true" aria-labelledby="titulo-do">
      <h2 id="titulo-do">¿Qué director de obra sos?</h2>
      <p class="nota">Elegí cómo figurás en el campo D.O. de las obras. Al entrar vas a ver primero las tuyas (filtro «Mis obras»), y podés ver todas cuando quieras.</p>
      <label>Director de obra<select name="ini">
        <option value="">Elegí…</option>
        ${dirs.map((d) => `<option ${d === actual ? "selected" : ""}>${esc(d)}</option>`).join("")}
        <option value="__otro">No estoy en la lista (escribir)…</option></select></label>
      <input name="otro" placeholder="Tus iniciales como van en D.O., ej. G.S." autocomplete="off" hidden>
      <p class="error" hidden></p>
      <div class="dos">
        <button class="boton" type="button" data-luego>${desdeAjustes ? "Cancelar" : "Ahora no"}</button>
        <button class="boton boton-primario" type="submit">Guardar</button>
      </div>
    </form>`;
  document.body.append(fondo);
  const f = fondo.querySelector("form"), err = f.querySelector(".error");
  const cerrar = () => fondo.remove();
  f.querySelector("[data-luego]").onclick = cerrar;
  fondo.addEventListener("keydown", (ev) => { if (ev.key === "Escape") cerrar(); });
  f.ini.onchange = () => { f.otro.hidden = f.ini.value !== "__otro"; if (!f.otro.hidden) f.otro.focus(); };
  f.ini.focus();
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const ini = f.ini.value === "__otro" ? f.otro.value.trim() : f.ini.value;
    if (!ini) { err.textContent = "Elegí tu nombre de la lista o escribí tus iniciales."; err.hidden = false; return; }
    const b = f.querySelector("[type=submit]");
    b.disabled = true; b.textContent = "Guardando…";
    try {
      await S.api.elegirMiDO(ini);
      S.perfil = { ...S.perfil, iniciales_do: ini };
      S.f.mias = true;
      guardarDatos();
      cerrar();
      aviso(`Guardado (${ini}). Ahora ves tus obras`);
      pintar();
      if (UI.modo === "ajustes" && !UI.plegado) pintarAjustes();
    } catch (e) {
      err.textContent = e.message; err.hidden = false;
      b.disabled = false; b.textContent = "Guardar";
    }
  };
}

// ------------------------------------------------------------ sugerencias propias (en lugar de <datalist>)
// En Android la lista de un <datalist> sale como una tira arriba del teclado y casi no se ve.
// Cada campo con lista muestra sus opciones en un desplegable propio debajo (o arriba) del campo.
// En el campo D.O. se pueden poner varios directores separados con "/": se completa el último.
const SG = { caja: null, campo: null, items: [], activa: -1 };
function convertirListas(raiz) {
  raiz.querySelectorAll?.("input[list]").forEach((i) => {
    i.dataset.lista = i.getAttribute("list");
    i.removeAttribute("list");
    i.setAttribute("autocomplete", "off");
  });
}
convertirListas(document);
new MutationObserver((cambios) => {
  for (const c of cambios) for (const n of c.addedNodes) if (n.nodeType === 1) convertirListas(n.matches("input[list]") ? n.parentNode : n);
}).observe(document.body, { childList: true, subtree: true });

const variosDO = (input) => input.name === "D.O.";
function parteActual(input) {
  const v = input.value;
  if (!variosDO(input)) return { antes: "", texto: v };
  const i = v.lastIndexOf("/");
  return { antes: v.slice(0, i + 1), texto: v.slice(i + 1) };
}
function cerrarSugerencias() {
  SG.caja?.remove();
  SG.caja = null; SG.campo = null; SG.items = []; SG.activa = -1;
}
function mostrarSugerencias(input) {
  const dl = document.getElementById(input.dataset.lista);
  const todasOp = dl ? [...new Set([...dl.options].map((o) => o.value).filter(Boolean))] : [];
  const t = clave(parteActual(input).texto);
  const items = (t ? todasOp.filter((o) => clave(o).includes(t)) : todasOp).slice(0, 80);
  // si lo escrito ya es exactamente la única opción, no hace falta mostrar nada
  if (!items.length || (items.length === 1 && clave(items[0]) === t)) return cerrarSugerencias();
  if (!SG.caja) {
    SG.caja = document.createElement("ul");
    SG.caja.className = "sugerencias";
    SG.caja.setAttribute("role", "listbox");
    // pointerdown: elige sin sacarle el foco al campo
    SG.caja.addEventListener("pointerdown", (ev) => {
      const li = ev.target.closest("li");
      if (!li) return;
      ev.preventDefault();
      elegirSugerencia(Number(li.dataset.i));
    });
    document.body.append(SG.caja);
  }
  SG.campo = input; SG.items = items; SG.activa = -1;
  SG.caja.innerHTML = items.map((o, i) => `<li role="option" data-i="${i}">${esc(o)}</li>`).join("");
  ubicarSugerencias();
}
function ubicarSugerencias() {
  if (!SG.caja || !SG.campo) return;
  const r = SG.campo.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) return cerrarSugerencias();
  const vv = window.visualViewport;
  const alto = vv ? vv.height + vv.offsetTop : innerHeight; // el teclado del celular achica la parte visible
  const abajo = alto - r.bottom - 8, arriba = r.top - 8;
  const haciaArriba = abajo < 150 && arriba > abajo;
  Object.assign(SG.caja.style, {
    left: `${r.left}px`, width: `${r.width}px`,
    top: haciaArriba ? "" : `${r.bottom + 2}px`,
    bottom: haciaArriba ? `${innerHeight - r.top + 2}px` : "",
    maxHeight: `${Math.max(110, Math.min(260, haciaArriba ? arriba : abajo))}px`,
  });
}
function elegirSugerencia(i) {
  const input = SG.campo, v = SG.items[i];
  if (!input || v == null) return;
  input.value = parteActual(input).antes + v;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  cerrarSugerencias();
}
document.addEventListener("focusin", (ev) => {
  if (ev.target.matches?.("input[data-lista]")) mostrarSugerencias(ev.target);
});
document.addEventListener("input", (ev) => {
  if (ev.target.matches?.("input[data-lista]") && ev.isTrusted) mostrarSugerencias(ev.target);
});
document.addEventListener("focusout", (ev) => {
  if (ev.target === SG.campo) setTimeout(() => { if (document.activeElement !== SG.campo) cerrarSugerencias(); }, 120);
});
document.addEventListener("keydown", (ev) => {
  if (!SG.caja || ev.target !== SG.campo) return;
  if (ev.key === "Escape") { ev.stopPropagation(); return cerrarSugerencias(); }
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
    ev.preventDefault();
    SG.activa = (SG.activa + (ev.key === "ArrowDown" ? 1 : -1) + SG.items.length) % SG.items.length;
    SG.caja.querySelectorAll("li").forEach((li, i) => li.classList.toggle("activa", i === SG.activa));
    SG.caja.children[SG.activa]?.scrollIntoView({ block: "nearest" });
  } else if (ev.key === "Enter" && SG.activa >= 0) { ev.preventDefault(); elegirSugerencia(SG.activa); }
}, true);
document.addEventListener("scroll", (ev) => { if (SG.caja && ev.target !== SG.caja) ubicarSugerencias(); }, true);
window.visualViewport?.addEventListener("resize", ubicarSugerencias);
window.addEventListener("resize", ubicarSugerencias);

// ------------------------------------------------------------ historial de cambios (solo administradores)
// Todo lo que se agrega, cambia o borra desde la web queda anotado 30 días; desde acá se puede deshacer.
const H = { filas: [], usuario: "", tipo: "", texto: "", elemento: null };
const NOMBRE_HIST = { estructura: "la estructura", obra: "la obra", relevamiento: "el punto de relevamiento", amojonamiento: "el mojón",
  triangulo: "el triángulo", padron: "el padrón", hito: "el hito", cuaderno: "el cuaderno" };
const CAPA_HIST = { estructura: "Estructuras", obra: "Obras", relevamiento: "Relevamiento", amojonamiento: "Amojonamiento",
  triangulo: "Triángulos", padron: "Padrones" };
// campos que calcula la base: no hace falta mostrarlos
const HIST_SIN_MOSTRAR = new Set(["modificado", "creado", "LAT", "LONG", "Maps", "MAPS", "WAZE", "Waze", "X", "Y", "fid", "id", "estructura_id", "obra_id"]);
const NOMBRE_CAMPO = { estado: "Estado", fecha_real: "Fecha", fecha_prevista: "Fecha prevista", recordatorio: "Recordatorio", notas: "Notas", texto: "Texto", tipo: "Tipo" };
// el nombre de la columna como se ve en la web (Fin, Director de obra…)
function nombreCampo(c) {
  if (NOMBRE_CAMPO[c]) return NOMBRE_CAMPO[c];
  for (const lista of Object.values(CAMPOS_EDITABLES)) { const x = lista.find((y) => y[0] === c); if (x) return TITULO_CORTO[x[2]] || x[2]; }
  return { ESTADO: "Situación", Estado: "Situación", ETAPA: "Etapa", "CÓDIGO": "Código", DESCRIPCION: "Descripción", "DESCRIPCIÓN": "Descripción", PADRON: "Padrón" }[c] || c;
}
function valorHist(v) {
  if (v == null || v === "") return "vacío";
  const t = String(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return fecha(t.slice(0, 10));
  return t.length > 60 ? t.slice(0, 57) + "…" : t;
}
function cambiosDe(h) {
  if (h.op !== "UPDATE") return [];
  const k = [...new Set([...Object.keys(h.antes || {}), ...Object.keys(h.despues || {})])]
    .filter((c) => !HIST_SIN_MOSTRAR.has(c) && JSON.stringify(h.antes?.[c] ?? null) !== JSON.stringify(h.despues?.[c] ?? null));
  const l = k.map((c) => `${nombreCampo(c)}: ${valorHist(h.antes?.[c])} → ${valorHist(h.despues?.[c])}`);
  if (h.geom_cambio) l.push(h.tipo === "triangulo" || h.tipo === "padron" ? "Cambió la forma" : "Cambió la ubicación");
  return l;
}
// Una «acción» = todo lo que se guardó junto (por ejemplo, marcar un hito cambia también la etapa)
function agruparHistorial(filas) {
  const g = new Map();
  for (const h of filas) { if (!g.has(h.tx)) g.set(h.tx, []); g.get(h.tx).push(h); }
  return [...g.values()].map((hs) => {
    hs.sort((a, b) => a.id - b.id);
    const principal = hs.find((h) => h.tipo === "hito" && h.op === "UPDATE") || hs.find((h) => h.tipo !== "hito" && h.tipo !== "cuaderno") || hs[0];
    return { tx: principal.tx, hs, principal, cuando: principal.cuando, usuario: principal.usuario || "Alguien",
      usuario_id: principal.usuario_id, deshecho: hs.every((h) => h.deshecho), deshace: hs.some((h) => h.deshace_tx), h: principal };
  });
}
function tituloAccion(a) {
  const h = a.h, cod = h.codigo ? ` ${h.codigo}` : "";
  if (a.deshace) return `Deshizo un cambio en ${NOMBRE_HIST[h.tipo] || h.tipo}${cod}`;
  if (h.tipo === "hito") return h.op === "UPDATE" ? `Marcó el hito «${h.detalle}» de${cod}` : `${h.op === "INSERT" ? "Agregó" : "Sacó"} el hito «${h.detalle}» de${cod}`;
  if (h.tipo === "cuaderno") return h.op === "INSERT" ? `Escribió en el cuaderno de${cod}` : h.op === "DELETE" ? `Borró una nota del cuaderno de${cod}` : `Cambió una nota del cuaderno de${cod}`;
  const verbo = { INSERT: "Agregó", UPDATE: "Cambió", DELETE: "Borró" }[h.op];
  return `${verbo} ${NOMBRE_HIST[h.tipo] || h.tipo}${cod}`;
}
function lineasAccion(a) {
  const l = [];
  for (const h of a.hs) {
    if (h.tipo === "cuaderno" && h.op === "INSERT") l.push(`«${valorHist(h.despues?.texto || h.detalle)}»`);
    else if (h === a.h || (h.tipo !== "hito" || h.op === "UPDATE")) l.push(...cambiosDe(h).map((c) => (h !== a.h && h.tipo !== a.h.tipo ? `${CAPA_HIST[h.tipo] ? "" : (NOMBRE_HIST[h.tipo] || "") + " · "}${c}` : c)));
  }
  const hitos = a.hs.filter((h) => h.tipo === "hito" && h.op !== "UPDATE").length;
  if (hitos && a.h.tipo !== "hito") l.push(`(con sus ${hitos} hitos)`);
  return [...new Set(l)];
}

// ---- Candados (solo administrador): colores y lugares (departamento entero o localidad con ubicación)
const CD = { depto: null };
async function abrirCandadosAdmin() {
  if (!S.perfil?.admin) return;
  const caja = $("#admin");
  $("#ficha").hidden = true;
  caja.hidden = false;
  const cabeza = `<div class="ficha-cabeza cab-pagina">${barraPagina("Candados")}</div>`;
  caja.innerHTML = cabeza + `<p class="nota" style="padding:0 16px">Cargando…</p>`;
  enlazarCerrar(caja, () => { caja.hidden = true; });
  let cfg;
  try { cfg = normalizarCandados(await S.api.candados()); aplicarCandados(cfg); if (cfg) escribirJSON(CLAVE_CANDADOS, cfg); refrescarCandadoAbierto(); }
  catch (e) { caja.querySelector(".nota").textContent = e.message; return; }
  const colores = cfg.colores || [], lugares = cfg.lugares || [];
  const deptos = [...new Set([...(S.deptosGeo?.features || []).map((f) => f.properties.nombre), ...lugares.map((l) => l.departamento)])]
    .filter(Boolean).sort((a, b) => a.localeCompare(b, "es"));
  const nombreDepto = (d) => lugares.find((l) => clave(l.departamento) === clave(d) && l.lat == null)?.nombre
    || d.toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());
  if (!CD.depto || !deptos.includes(CD.depto)) CD.depto = deptos.includes("CANELONES") ? "CANELONES" : deptos[0];
  const elegirColor = (nombre, actual, vacio) => `<select name="${nombre}" aria-label="Color">${vacio ? `<option value="">${vacio}</option>` : ""}
    ${colores.map((c) => `<option value="${esc(c.clave)}" ${c.clave === actual ? "selected" : ""}>${esc(c.nombre)}</option>`).join("")}</select>`;
  const coords = (l) => (l.lat != null ? `${Number(l.lat).toFixed(5)}, ${Number(l.lon).toFixed(5)}` : "");
  const delDepto = lugares.filter((l) => clave(l.departamento) === clave(CD.depto));
  const general = delDepto.find((l) => l.lat == null);
  const locs = delDepto.filter((l) => l.lat != null).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const resumen = (d) => {
    const ls = lugares.filter((l) => clave(l.departamento) === clave(d));
    const cs = [...new Set(ls.map((l) => l.color))];
    return cs.map((k) => puntoCandado(k, 10)).join("") || '<span class="falta">sin color</span>';
  };
  caja.innerHTML = cabeza + `
    <div class="ficha-bloque">
      <h3>Colores</h3>
      <p class="nota">Cómo se ve cada candado en la ficha. Un color que usa algún lugar no se puede borrar.</p>
      <div class="cand-colores">${colores.map((c) => `<form class="cand-color" data-clave="${esc(c.clave)}">
        <input type="color" name="color" value="${esc(c.color)}" aria-label="Color de ${esc(c.nombre)}">
        <input name="nombre" value="${esc(c.nombre)}" required aria-label="Nombre">
        <button class="boton" type="submit">Guardar</button>
        <button class="boton boton-peligro" type="button" data-borrar title="Borrar el color">${ICO_CERRAR}</button></form>`).join("")}
        <form class="cand-color" data-clave="">
        <input type="color" name="color" value="#888888" aria-label="Color nuevo">
        <input name="nombre" placeholder="Color nuevo" required aria-label="Nombre del color nuevo">
        <button class="boton" type="submit">Agregar</button><span></span></form>
      </div>
    </div>
    <div class="ficha-bloque">
      <h3>Lugares</h3>
      <p class="nota">Si un departamento tiene localidades con ubicación, cada estructura u obra toma el color de la más cercana; si no, el del departamento. El color elegido a mano en la ficha manda sobre esto.</p>
      <div class="cand-deptos">${deptos.map((d) => `<button type="button" class="cand-chip${d === CD.depto ? " activo" : ""}" data-d="${esc(d)}">${esc(nombreDepto(d))} ${resumen(d)}</button>`).join("")}</div>
      <form class="cand-general" data-id="${general?.id ?? ""}">
        <b>Todo ${esc(nombreDepto(CD.depto))}</b>${elegirColor("color", general?.color, "Sin color")}
        <button class="boton" type="submit">Guardar</button></form>
      ${locs.length ? "" : `<p class="nota">Sin localidades: todo el departamento usa el mismo color.</p>`}
      <div class="cand-locs">${locs.map((l) => `<form class="cand-loc" data-id="${l.id}">
        <input name="nombre" value="${esc(l.nombre)}" required aria-label="Localidad">
        ${elegirColor("color", l.color)}
        <input name="coords" value="${esc(coords(l))}" placeholder="-34.70, -55.90" aria-label="Ubicación (latitud, longitud)">
        <button class="boton" type="submit">Guardar</button>
        <button class="boton boton-peligro" type="button" data-borrar title="Borrar la localidad">${ICO_CERRAR}</button></form>`).join("")}
      </div>
      <h3>Agregar localidad en ${esc(nombreDepto(CD.depto))}</h3>
      <form class="cand-loc cand-nueva" data-id="">
        <input name="nombre" placeholder="Nombre de la localidad" required aria-label="Localidad nueva">
        ${elegirColor("color", colores[0]?.clave)}
        <input name="coords" placeholder="-34.70, -55.90" required aria-label="Ubicación (latitud, longitud)">
        <button class="boton boton-primario" type="submit">Agregar</button><span></span></form>
      <p class="nota">Ubicación: latitud y longitud en grados (en Google Maps, clic derecho sobre el lugar copia las coordenadas) o en UTM.</p>
    </div>`;
  enlazarCerrar(caja, () => { caja.hidden = true; });
  const otraVez = () => abrirCandadosAdmin();
  const probar = async (f, fn, ok) => {
    f.querySelectorAll("button").forEach((b) => (b.disabled = true));
    try { await fn(); aviso(ok); otraVez(); }
    catch (e) { aviso(e.message, true); f.querySelectorAll("button").forEach((b) => (b.disabled = false)); }
  };
  caja.querySelectorAll(".cand-chip").forEach((b) => (b.onclick = () => { CD.depto = b.dataset.d; otraVez(); }));
  caja.querySelectorAll(".cand-color").forEach((f) => {
    f.onsubmit = (ev) => { ev.preventDefault(); probar(f, () => S.api.adminGuardarCandadoColor(f.dataset.clave, f.nombre.value.trim(), f.color.value), `Color «${f.nombre.value.trim()}» guardado`); };
    const b = f.querySelector("[data-borrar]");
    if (b) b.onclick = async () => (await confirmar(`¿Borrar el color «${f.nombre.value}»?`)) && probar(f, () => S.api.adminBorrarCandadoColor(f.dataset.clave), "Color borrado");
  });
  const general_f = caja.querySelector(".cand-general");
  general_f.onsubmit = (ev) => {
    ev.preventDefault();
    const id = general_f.dataset.id ? Number(general_f.dataset.id) : null, color = general_f.color.value;
    if (!color) return id != null ? probar(general_f, () => S.api.adminBorrarCandadoLugar(id), "El departamento quedó sin color") : null;
    probar(general_f, () => S.api.adminGuardarCandadoLugar({ id, nombre: nombreDepto(CD.depto), departamento: CD.depto, color, lat: null, lon: null }),
      `${nombreDepto(CD.depto)}: ${CANDADOS[color]?.nombre || color}`);
  };
  const leerUbic = (t) => {
    const s = String(t || "").trim();
    const c = leerCoordenadas(s);
    if (c && dentroDeUruguay(c.lat, c.lon)) return c;
    const p = leerListaCoordenadas(s)[0];
    if (!p) return null;
    const g = p.grados ? { lat: p.y, lon: p.x } : utmAGrados(p.x, p.y, 21);
    return dentroDeUruguay(g.lat, g.lon) ? g : null;
  };
  caja.querySelectorAll(".cand-loc").forEach((f) => {
    f.onsubmit = (ev) => {
      ev.preventDefault();
      const u = leerUbic(f.coords.value);
      if (!u) return aviso("No entiendo la ubicación: escribí latitud y longitud, por ejemplo -34.70, -55.90", true);
      const id = f.dataset.id ? Number(f.dataset.id) : null;
      probar(f, () => S.api.adminGuardarCandadoLugar({ id, nombre: f.nombre.value.trim(), departamento: CD.depto, color: f.color.value, lat: u.lat, lon: u.lon }),
        `${f.nombre.value.trim()} ${id == null ? "agregada" : "guardada"}`);
    };
    const b = f.querySelector("[data-borrar]");
    if (b) b.onclick = async () => (await confirmar(`¿Borrar la localidad «${f.nombre.value}»?`)) && probar(f, () => S.api.adminBorrarCandadoLugar(Number(f.dataset.id)), "Localidad borrada");
  });
}
// ---- Firmas de los directores de obra (solo administrador): el título (Arq. o Ing.) de cada D.O.
// El nombre de la firma es el del usuario que tiene asignado ese D.O. (se cambia en Usuarios o en Ajustes).
async function abrirFirmasAdmin() {
  if (!S.perfil?.admin) return;
  const caja = $("#admin");
  $("#ficha").hidden = true;
  caja.hidden = false;
  caja.innerHTML = `<div class="ficha-cabeza cab-pagina">${barraPagina("Firmas de directores de obra")}</div><p class="nota" style="padding:0 16px">Cargando…</p>`;
  enlazarCerrar(caja, () => { caja.hidden = true; });
  let firmas;
  try { FIRMAS = null; firmas = await firmasDO(); }
  catch (e) { caja.querySelector(".nota").textContent = e.message; return; }
  const por = Object.fromEntries(firmas.map((f) => [normal(f.iniciales), f]));
  const inis = [...new Set([...todosLosDO(), ...firmas.map((f) => f.iniciales)].map((x) => x.toUpperCase()))].sort((a, b) => a.localeCompare(b, "es"));
  const fila = (ini) => { const f = por[normal(ini)]; return `<form class="firma-fila" data-ini="${esc(ini)}">
      <b>${esc(ini)}</b>
      <select name="titulo" aria-label="Título de ${esc(ini)}">${["Arq.", "Ing."].map((t) => `<option ${(f?.titulo || "Ing.") === t ? "selected" : ""}>${t}</option>`).join("")}</select>
      <span class="firma-nombre${f?.nombre ? "" : " falta"}">${f?.nombre ? esc(`${f.titulo || "Ing."} ${f.nombre}`) : "Ningún usuario tiene este D.O."}</span></form>`; };
  caja.innerHTML = `<div class="ficha-cabeza cab-pagina">${barraPagina("Firmas de directores de obra")}</div>
    <div class="ficha-bloque">
      <p class="nota">Así firma cada director de obra la Notificación. El nombre es el del usuario que tiene asignado ese D.O. (se cambia en Usuarios y permisos); acá se elige el título.</p>
      <div class="firmas-lista">${inis.map(fila).join("")}</div>
    </div>`;
  enlazarCerrar(caja, () => { caja.hidden = true; });
  caja.querySelectorAll(".firma-fila select").forEach((sel) => (sel.onchange = async () => {
    const f = sel.closest("form"), ini = f.dataset.ini, n = por[normal(ini)]?.nombre;
    sel.disabled = true;
    try {
      await S.api.adminGuardarTitulo(ini, sel.value);
      FIRMAS = null; NOTIF_PREVIA = null;
      if (n) f.querySelector(".firma-nombre").textContent = `${sel.value} ${n}`;
      aviso(`${ini}: firma como ${sel.value}`);
    } catch (e) { aviso(errorAyuda(e), true); }
    finally { sel.disabled = false; }
  }));
}
// ---- Plantillas de exportación (solo administrador): ver cuáles hay en la base y subir o reemplazar
async function abrirPlantillasAdmin() {
  if (!S.perfil?.admin) return;
  const caja = $("#admin");
  $("#ficha").hidden = true;
  caja.hidden = false;
  caja.innerHTML = `<div class="ficha-cabeza cab-pagina">${barraPagina("Plantillas de exportación")}</div><p class="nota" style="padding:0 16px">Cargando…</p>`;
  enlazarCerrar(caja, () => { caja.hidden = true; });
  let hay;
  try { hay = await S.api.adminPlantillas(); }
  catch (e) {
    caja.querySelector(".nota").textContent = /admin_plantillas|schema cache|could not find/i.test(e.message)
      ? "Falta preparar la base: corré sql/parte41_plantillas_privadas.sql en Neon y tocá Refresh schema cache." : e.message;
    return;
  }
  const porNombre = Object.fromEntries(hay.map((p) => [p.nombre, p]));
  const nombres = [...new Set([...PLANTILLAS_USADAS, ...hay.map((p) => p.nombre)])];
  const kb = (n) => n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
  const fila = (n) => {
    const p = porNombre[n];
    return `<li class="plantilla-fila" data-nombre="${esc(n)}">
      <span class="aj-texto"><b>${esc(n)}</b><small>${p ? `${kb(p.bytes)} · subida ${fecha(String(p.actualizada).slice(0, 10))}${p.subida_por ? " por " + esc(p.subida_por) : ""}` : `<span class="falta">Falta: la exportación que la usa no funciona</span>`}</small></span>
      <button class="boton" type="button" data-subir>${p ? "Reemplazar" : "Subir"}</button></li>`;
  };
  caja.innerHTML = `<div class="ficha-cabeza cab-pagina">${barraPagina("Plantillas de exportación")}</div>
    <div class="ficha-bloque">
      <p class="nota">Las planillas que usa la web para exportar. Están guardadas en la base: solo las bajan las cuentas habilitadas, y no están en el repositorio público. Para cambiar el formato, reemplazá la plantilla por un archivo con el mismo diseño de celdas. En «notificacion.docx» la web reemplaza {FECHA}, {OBJETO} (nombre, RBS y código), {FIRMA}, {NOMBRE}, {CODIGO} y {DO}.</p>
      <ul class="plantillas-lista">${nombres.map(fila).join("")}</ul>
      <button class="boton" type="button" id="plantilla-nueva">Subir otra plantilla</button>
      <input type="file" id="plantilla-archivo" accept=".xlsx,.docx" hidden>
    </div>`;
  enlazarCerrar(caja, () => { caja.hidden = true; });
  const input = caja.querySelector("#plantilla-archivo");
  let destino = null;
  const elegir = (nombre) => { destino = nombre; input.value = ""; input.click(); };
  caja.querySelectorAll("[data-subir]").forEach((b) => (b.onclick = () => elegir(b.closest("li").dataset.nombre)));
  caja.querySelector("#plantilla-nueva").onclick = () => elegir(null);
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    const nombre = destino || f.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9._-]+/g, "-").replace(/^-+/, "");
    if (!/\.(xlsx|docx)$/.test(nombre)) return aviso("La plantilla tiene que ser un .xlsx o un .docx", true);
    if (destino && nombre.split(".").pop() !== f.name.toLowerCase().split(".").pop()) return aviso(`«${destino}» se reemplaza por un archivo del mismo tipo`, true);
    if (porNombre[nombre] && !(await confirmar(`¿Reemplazar la plantilla «${nombre}»? Las próximas exportaciones van a usar el archivo nuevo.`))) return;
    try {
      const b64 = await new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = mal; r.readAsDataURL(f); });
      await S.api.adminGuardarPlantilla(nombre, b64);
      const copias = leerJSON(CLAVE_PLANTILLAS) || {}; delete copias[nombre]; escribirJSON(CLAVE_PLANTILLAS, copias);
      NOTIF_PREVIA = null;
      aviso(`Plantilla «${nombre}» guardada`);
      abrirPlantillasAdmin();
    } catch (e) { aviso(e.message, true); }
  };
}
async function abrirHistorial(elemento = null) {
  if (!S.perfil?.admin) return;
  H.elemento = elemento;
  const caja = $("#admin");
  $("#ficha").hidden = true;
  caja.hidden = false;
  caja.innerHTML = `<div class="ficha-cabeza cab-pagina">${barraPagina("Historial de cambios")}</div><p class="nota" style="padding:0 16px">Cargando…</p>`;
  enlazarCerrar(caja, () => { caja.hidden = true; });
  try { H.filas = await S.api.historial(30); }
  catch (e) { caja.querySelector(".nota").textContent = e.message; return; }
  pintarHistorial();
}

function pintarHistorial() {
  const caja = $("#admin");
  const acciones = agruparHistorial(H.filas);
  const usuarios = [...new Map(acciones.map((a) => [a.usuario_id, a.usuario])).entries()].filter(([id]) => id);
  const t = normal(H.texto), el = H.elemento;
  const vale = (a) => (!H.usuario || a.usuario_id === H.usuario)
    && (!H.tipo || a.hs.some((h) => h.tipo === H.tipo || h.padre_tipo === H.tipo))
    && (!t || a.hs.some((h) => normal(h.codigo).includes(t) || normal(h.detalle).includes(t)))
    && (!el || a.hs.some((h) => (h.tipo === el.tipo && h.objeto_id === el.id) || (h.padre_tipo === el.tipo && h.padre_id === el.id)));
  const lista = acciones.filter(vale);
  const cuando = (iso) => { const d = new Date(iso); return `${fecha(iso.slice(0, 10))} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  caja.innerHTML = `<div class="ficha-cabeza cab-pagina">${barraPagina("Historial de cambios")}
      <p class="nota" style="margin:0">Lo que se agregó, cambió o borró desde la web en los últimos 30 días, de quién y cuándo. Lo hecho desde QGIS o QField no aparece.</p></div>
    <form class="form hist-filtros" id="hist-filtros">
      ${el ? `<p class="hist-elemento">Solo <b>${esc(el.nombre)}</b> <button type="button" class="enlace" id="hist-todos">Ver todo</button></p>` : ""}
      <div class="dos">
        <label>Usuario<select name="usuario"><option value="">Todos</option>${usuarios.map(([id, n]) => `<option value="${esc(id)}" ${H.usuario === id ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
        <label>Capa<select name="tipo"><option value="">Todas</option>${Object.entries(CAPA_HIST).map(([k, n]) => `<option value="${k}" ${H.tipo === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      </div>
      <label>Buscar<input type="search" name="texto" value="${esc(H.texto)}" placeholder="Código, padrón o hito"></label>
    </form>
    <div class="ficha-bloque hist-lista">
      ${lista.length ? lista.map((a) => {
        const ls = lineasAccion(a);
        return `<div class="hist-accion${a.deshecho ? " deshecha" : ""}">
          <p class="hist-quien"><b>${esc(a.usuario)}</b> <small>${cuando(a.cuando)}</small></p>
          <p class="hist-que">${esc(tituloAccion(a))}</p>
          ${ls.length ? `<ul>${ls.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
          ${a.deshecho ? `<p class="nota hist-deshecho">Deshecho${a.hs[0].deshecho_por ? ` por ${esc(a.hs[0].deshecho_por)}` : ""}${a.hs[0].deshecho_cuando ? ` el ${cuando(a.hs[0].deshecho_cuando)}` : ""}.</p>` : ""}
          <div class="acciones">
            <button class="boton boton-chico" type="button" data-hver="${a.tx}">Ver</button>
            ${a.deshecho || a.deshace ? "" : `<button class="boton boton-chico" type="button" data-hdeshacer="${a.tx}">Deshacer</button>`}
          </div></div>`;
      }).join("") : `<p class="nota">No hay cambios${H.usuario || H.tipo || H.texto || el ? " con esos filtros" : " en los últimos 30 días"}.</p>`}
    </div>`;
  enlazarCerrar(caja, () => { caja.hidden = true; });
  const f = $("#hist-filtros");
  f.usuario.onchange = () => { H.usuario = f.usuario.value; pintarHistorial(); };
  f.tipo.onchange = () => { H.tipo = f.tipo.value; pintarHistorial(); };
  f.texto.oninput = () => { H.texto = f.texto.value; clearTimeout(H.timer); H.timer = setTimeout(() => { pintarHistorial(); const n = $("#hist-filtros").texto; n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  f.onsubmit = (e) => e.preventDefault();
  const todos = $("#hist-todos");
  if (todos) todos.onclick = () => { H.elemento = null; pintarHistorial(); };
  const de = (tx) => acciones.find((a) => a.tx === Number(tx));
  caja.querySelectorAll("[data-hver]").forEach((b) => (b.onclick = () => {
    const h = de(b.dataset.hver).h;
    const tipo = h.padre_tipo || h.tipo, id = h.padre_id || h.objeto_id;
    const lista = S.datos[DATOS_DE_TIPO[tipo] || tipo] || [];
    if (!lista.some((o) => o.id === id)) return aviso("Ese elemento ya no está en el mapa (puede que esté borrado).", true);
    caja.hidden = true;
    abrirElemento(tipo, id);
  }));
  caja.querySelectorAll("[data-hdeshacer]").forEach((b) => (b.onclick = () => deshacerAccion(de(b.dataset.hdeshacer), b)));
}

async function deshacerAccion(a, b) {
  if (!(await confirmar(`¿Deshacer este cambio de ${a.usuario}?\n${tituloAccion(a)}\n\nVuelve a quedar como estaba antes, para todos (web, QGIS y QField).`))) return;
  b.disabled = true;
  try {
    let r = await S.api.deshacerCambio(a.tx, false);
    if (r === "CAMBIADO_DESPUES") {
      if (!(await confirmar("Después de este cambio, alguien volvió a cambiar lo mismo. Si lo deshacés, esos cambios posteriores también se pierden (quedan anotados en el historial). ¿Deshacer igual?"))) { b.disabled = false; return; }
      r = await S.api.deshacerCambio(a.tx, true);
    }
    aviso(r === "NADA" ? "Ese cambio ya estaba deshecho." : "Cambio deshecho");
    await cargar();
    H.filas = await S.api.historial(30);
    pintarHistorial();
  } catch (e) { aviso(e.message, true); b.disabled = false; }
}

// ------------------------------------------------------------ instalar como app
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
let pedidoInstalar = null;
window.addEventListener("beforeinstallprompt", (ev) => {
  ev.preventDefault();
  pedidoInstalar = ev;
  $("#instalar").hidden = false;
});
$("#instalar").onclick = async () => {
  if (!pedidoInstalar) return;
  pedidoInstalar.prompt();
  await pedidoInstalar.userChoice;
  pedidoInstalar = null;
  $("#instalar").hidden = true;
};
window.addEventListener("appinstalled", () => { $("#instalar").hidden = true; aviso("App instalada"); });

// ------------------------------------------------------------ panel: tamaño y minimizar
// PC: arrastrar el borde derecho cambia el ancho; "‹" lo oculta.
// Celular: arrastrar la agarradera de arriba cambia el alto; tocarla o "▾" lo minimiza.
const CLAVE_UI = "obras-oici-panel-v1";
const movil = matchMedia("(max-width: 760px)");

// ---- Google Maps y Waze: en el celular abren directo la aplicación; en la computadora, la página
// Los enlaces siguen siendo los de la web (https), así funcionan igual en la computadora y como respaldo.
const SO = (() => {
  const ua = navigator.userAgent || "";
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return "";
})();
function destinoNav(href) {
  try {
    const u = new URL(href);
    if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname.startsWith("/maps/dir")) {
      const [lat, lon] = (u.searchParams.get("destination") || "").split(",").map(Number);
      return isFinite(lat) && isFinite(lon) ? { app: "maps", lat, lon } : null;
    }
    if (/(^|\.)waze\.com$/.test(u.hostname) && u.pathname.startsWith("/ul")) {
      const [lat, lon] = (u.searchParams.get("ll") || "").split(",").map(Number);
      return isFinite(lat) && isFinite(lon) ? { app: "waze", lat, lon } : null;
    }
  } catch (e) { /* no es un enlace de navegación */ }
  return null;
}
function abrirAppNav(dest, web) {
  const ll = `${dest.lat},${dest.lon}`, respaldo = encodeURIComponent(web);
  if (SO === "android") {
    // intent: abre la app; si no está instalada, Chrome va solo a la página
    location.href = dest.app === "maps"
      ? `intent://navigation?q=${ll}&mode=d#Intent;scheme=google.navigation;package=com.google.android.apps.maps;S.browser_fallback_url=${respaldo};end`
      : `intent://?ll=${ll}&navigate=yes#Intent;scheme=waze;package=com.waze;S.browser_fallback_url=${respaldo};end`;
    return;
  }
  // iPhone: esquema de la app; si en un momento la página sigue a la vista, la app no está y se abre la web
  const t = setTimeout(() => { if (document.visibilityState === "visible") location.href = web; }, 1600);
  const cancelar = () => { if (document.visibilityState === "hidden") clearTimeout(t); };
  document.addEventListener("visibilitychange", cancelar, { once: true });
  addEventListener("pagehide", () => clearTimeout(t), { once: true });
  location.href = dest.app === "maps" ? `comgooglemaps://?daddr=${ll}&directionsmode=driving` : `waze://?ll=${ll}&navigate=yes`;
}
document.addEventListener("click", (e) => {
  if (!SO || e.defaultPrevented || e.button) return;
  const a = e.target.closest?.("a[href]");
  const dest = a && destinoNav(a.href);
  if (!dest) return;
  e.preventDefault();
  abrirAppNav(dest, a.href);
});
const UI = { ancho: 380, alto: Math.round(innerHeight * 0.45), plegado: false, modo: "capas" };
try { Object.assign(UI, JSON.parse(localStorage.getItem(CLAVE_UI) || "{}")); } catch (e) { /* valores de siempre */ }
// Ajustes es una pantalla entera: al recargar no se vuelve a abrir sola, queda el panel que había antes
if (UI.modo === "ajustes") { UI.modo = UI.antes?.modo && UI.antes.modo !== "ajustes" ? UI.antes.modo : "capas"; UI.plegado = UI.antes?.plegado ?? UI.plegado; }
const guardarUI = () => { try { localStorage.setItem(CLAVE_UI, JSON.stringify(UI)); } catch (e) { /* sin almacenamiento */ } };
const HOJA_MIN = 70;

function aplicarUI() {
  const raiz = document.documentElement.style;
  const app = $("#vista-app");
  // mínimo 380 px: con menos, los botones de la ficha (Cargas previstas, Planos…) se cortan
  UI.ancho = Math.min(Math.max(UI.ancho, 380), Math.min(680, innerWidth - 200));
  UI.alto = Math.min(Math.max(UI.alto, HOJA_MIN + 60), innerHeight - 90);
  raiz.setProperty("--panel", UI.ancho + "px");
  raiz.setProperty("--panel-ancho", movil.matches ? "100%" : UI.ancho + "px");
  raiz.setProperty("--hoja", UI.alto + "px");
  app.classList.toggle("plegado", UI.plegado);
  if (!TITULOS_PANEL[UI.modo]) UI.modo = "capas";
  const ajPagina = UI.modo === "ajustes" && !UI.plegado;
  app.classList.toggle("aj-pagina", ajPagina);
  $("#titulo-panel").textContent = UI.modo === "capas" && S.modo === "mant" ? "Capas de mantenimiento" : TITULOS_PANEL[UI.modo];
  document.querySelectorAll("[data-panel]").forEach((d) => (d.hidden = d.dataset.panel !== UI.modo));
  document.querySelectorAll(".ctrl-paneles a").forEach((a) => {
    const on = !UI.plegado && a.dataset.modo === UI.modo;
    a.classList.toggle("activo", on);
    a.setAttribute("aria-pressed", on);
  });
  const b = $("#plegar-panel");
  b.innerHTML = ajPagina ? `${ICO_VOLVER} Volver` : ICO_CERRAR;
  b.className = ajPagina ? "plegar-panel boton boton-chico volver" : "plegar-panel";
  b.setAttribute("aria-label", ajPagina ? "Volver al mapa" : "Cerrar panel");
  b.title = b.getAttribute("aria-label");
  $("#abrir-panel").hidden = true;
  setTimeout(() => S.mapa && S.mapa.invalidateSize(), 220);
}

function plegar(v) { UI.plegado = v; guardarUI(); aplicarUI(); }
const TITULOS_PANEL = { capas: "Capas de obra", filtros: "Filtros", lista: "Lista de lo visible",
  utilidad: "Capas de utilidad", referencias: "Referencias", ajustes: "Ajustes" };
// Número chico sobre un botón de la izquierda (filtros activos, pedidos de borrado)
function insignia(modo, n, clase = "") {
  const a = document.querySelector(`.ctrl-paneles a[data-modo="${modo}"]`);
  if (!a) return;
  let ins = a.querySelector(".insignia");
  if (n && !ins) { ins = document.createElement("span"); a.append(ins); }
  if (ins) { ins.className = `insignia ${clase}`; ins.textContent = n || ""; ins.hidden = !n; }
}

// Botones a la izquierda del mapa: abren y cierran el panel de Capas o el de Ajustes.
function abrirModo(modo) {
  if (modo === "ajustes" && UI.modo === "ajustes" && !UI.plegado) return cerrarAjustes();
  if (!UI.plegado && UI.modo === modo) return plegar(true);
  if (modo === "ajustes" && (UI.modo !== "ajustes" || UI.plegado)) UI.antes = { modo: UI.modo === "ajustes" ? "capas" : UI.modo, plegado: UI.plegado };
  UI.modo = modo;
  UI.plegado = false;
  guardarUI(); aplicarUI();
  pintarPanel();
}
// Volver de Ajustes (pantalla entera): queda el panel como estaba antes de abrirlo
function cerrarAjustes() {
  const a = UI.antes || {};
  UI.modo = a.modo && a.modo !== "ajustes" ? a.modo : "capas";
  UI.plegado = a.plegado ?? movil.matches;
  guardarUI(); aplicarUI(); pintarPanel();
}
function agregarBotonesPaneles() {
  const ICONOS = {
    utilidad: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 21s-6-5.6-6-10.4a6 6 0 0 1 12 0C18 15.4 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.2 10.6h5.6M12 7.8v5.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    referencias: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 4.5 8 9.5H2zM20.5 6.8h-9.5M20.5 12.3h-9.5M20.5 17.8h-9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="5" cy="12.3" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3" y="15.8" width="4" height="4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    filtros: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3.5 5h17l-6.6 7.8v5.6l-3.8 1.8v-7.4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    lista: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 6.5h11.5M9 12h11.5M9 17.5h11.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="4.8" cy="6.5" r="1.4" fill="currentColor"/><circle cx="4.8" cy="12" r="1.4" fill="currentColor"/><circle cx="4.8" cy="17.5" r="1.4" fill="currentColor"/></svg>',
    capas: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3.5 21 8l-9 4.5L3 8z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m3 12 9 4.5 9-4.5M3 16l9 4.5 9-4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    ajustes: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M10.3 2.8h3.4l.5 2.6 1.6.9 2.5-.9 1.7 2.9-2 1.8v1.8l2 1.8-1.7 2.9-2.5-.9-1.6.9-.5 2.6h-3.4l-.5-2.6-1.6-.9-2.5.9-1.7-2.9 2-1.8v-1.8l-2-1.8 1.7-2.9 2.5.9 1.6-.9z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.8" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
  };
  const Ctrl = L.Control.extend({
    options: { position: "topleft" },
    onAdd() {
      const div = L.DomUtil.create("div", "leaflet-bar ctrl-paneles");
      for (const [modo, titulo] of [["capas", "Capas de obra"], ["utilidad", "Capas de utilidad: relevamiento, amojonamiento, triángulos, padrones y departamentos"], ["filtros", "Filtros"], ["lista", "Lista de lo que se ve en el mapa"], ["referencias", "Referencias: qué quiere decir cada símbolo"], ["ajustes", "Ajustes: cuenta, pedidos, historial y datos guardados"]]) {
        const a = L.DomUtil.create("a", "", div);
        a.href = "#"; a.role = "button"; a.dataset.modo = modo; a.title = titulo; a.setAttribute("aria-label", titulo);
        a.innerHTML = ICONOS[modo];
        L.DomEvent.on(a, "click", (ev) => { L.DomEvent.preventDefault(ev); abrirModo(modo); });
      }
      L.DomEvent.disableClickPropagation(div);
      return div;
    },
  });
  new Ctrl().addTo(S.mapa);
}

function prepararPanel() {
  const asa = $("#asa"), panel = $("#panel");
  $("#plegar-panel").onclick = () => (UI.modo === "ajustes" && !UI.plegado ? cerrarAjustes() : plegar(!UI.plegado));
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !$("#vista-app")?.classList.contains("aj-pagina")) return;
    if (document.querySelector(".admin.pagina:not([hidden]), .medicion:not([hidden]), .dlg-conf, .modal-fondo:not([hidden])")) return;
    cerrarAjustes();
  });
  $("#abrir-panel").onclick = () => plegar(false);
  let inicio = null;
  asa.onpointerdown = (ev) => {
    inicio = { x: ev.clientX, y: ev.clientY, movio: false };
    asa.setPointerCapture(ev.pointerId);
    asa.classList.add("arrastrando"); panel.classList.add("arrastrando");
  };
  asa.onpointermove = (ev) => {
    if (!inicio) return;
    if (Math.abs(ev.clientX - inicio.x) + Math.abs(ev.clientY - inicio.y) > 4) inicio.movio = true;
    if (!inicio.movio) return;
    if (movil.matches) {
      const alto = innerHeight - ev.clientY;
      if (alto < HOJA_MIN + 30) { UI.plegado = true; } else { UI.plegado = false; UI.alto = alto; }
    } else {
      UI.ancho = ev.clientX;
      UI.plegado = false;
    }
    aplicarUI();
  };
  const soltar = () => {
    if (!inicio) return;
    if (!inicio.movio && movil.matches) UI.plegado = !UI.plegado;
    inicio = null;
    asa.classList.remove("arrastrando"); panel.classList.remove("arrastrando");
    guardarUI(); aplicarUI();
  };
  asa.onpointerup = soltar;
  asa.onpointercancel = soltar;
  asa.onkeydown = (ev) => {
    const paso = ev.shiftKey ? 60 : 20;
    if (movil.matches) {
      if (ev.key === "ArrowUp") UI.alto += paso; else if (ev.key === "ArrowDown") UI.alto -= paso; else return;
    } else {
      if (ev.key === "ArrowRight") UI.ancho += paso; else if (ev.key === "ArrowLeft") UI.ancho -= paso; else return;
    }
    ev.preventDefault(); UI.plegado = false; guardarUI(); aplicarUI();
  };
  movil.addEventListener("change", aplicarUI);
  addEventListener("resize", aplicarUI);
  aplicarUI();
}

// ------------------------------------------------------------ punto nuevo
// Listas del proyecto de QGIS (se suman los valores que ya existen en las capas).
const LISTA_ESTRUCTURA = ["MONOPOLO 25", "MONOPOLO 40", "MONOPOLO 50", "MÁSTIL 60", "MÁSTIL 75", "MÁSTIL 80", "MÁSTIL 100"];
const LISTA_DO = ["E.V.", "G.S.", "N.R.", "P.C.", "R.P."];

// Lee coordenadas WGS 84 escritas de muchas formas:
//   -32.28313, -54.85191            (grados decimales, como en QGIS)
//   32°16'59.3"S 54°51'06.9"W       (con símbolos)
//   31 27 55.41 sur 54 57 49.19 oeste  /  31, 27, 55.41 S, 54, 57, 49.19 O  (sin símbolos)
//   31 27 55.41 54 57 49.19         (grados, minutos, segundos; sin signo ni letra)
//   31 27.923 54 57.82              (grados y minutos con decimales)
function leerCoordenadas(texto) {
  let t = String(texto || "").trim().toLowerCase();
  if (!t) return null;
  // palabras y letras de hemisferio; los símbolos de grados, minutos y segundos pasan a ser separadores
  t = t.replace(/oeste/g, " o ").replace(/sur/g, " s ").replace(/norte/g, " n ").replace(/este/g, " e ")
    .replace(/[°º'’′"”″]/g, " ");
  // coma decimal ("55,41") solo si no hay puntos; si no, la coma separa
  if (!t.includes(".")) t = t.replace(/(\d),(\d)/g, "$1.$2");
  const piezas = t.match(/-?\d+(?:\.\d+)?|\b[nsewo]\b/g) || [];
  // se arman dos grupos: latitud y longitud, cada uno con sus números y su letra
  const nums = piezas.filter((x) => /\d/.test(x)).map(Number);
  const letras = piezas.filter((x) => !/\d/.test(x));
  let grupos;
  const conLetra = letras.length >= 1 && /\d/.test(piezas[0]);
  if (conLetra && letras.length >= 2) {
    // "31 27 55.41 s 54 57 49.19 o": cada letra cierra su grupo
    grupos = [[], []];
    let g = 0;
    for (const x of piezas) {
      if (/\d/.test(x)) { if (g < 2) grupos[g].push(Number(x)); }
      else g++;
    }
  } else if (nums.length === 2 || nums.length === 4 || nums.length === 6) {
    const n = nums.length / 2;
    grupos = [nums.slice(0, n), nums.slice(n)];
  } else return null;
  if (!grupos[0].length || !grupos[1].length || grupos.some((g) => g.length > 3)) return null;
  const decimal = (g) => {
    const [d, m = 0, sg = 0] = g;
    if (m < 0 || m >= 60 || sg < 0 || sg >= 60) return NaN;
    const v = Math.abs(d) + m / 60 + sg / 3600;
    return d < 0 || Object.is(d, -0) ? -v : v;
  };
  let lat = decimal(grupos[0]), lon = decimal(grupos[1]);
  if (isNaN(lat) || isNaN(lon)) return null;
  // letras explícitas: S y O/W negativas
  const [l1, l2] = letras;
  if (l1 === "s" || (!l1 && lat > 0 && lon > 0)) lat = -Math.abs(lat);
  if (l2 === "o" || l2 === "w" || (!l2 && lon > 0 && (l1 === "s" || !l1))) lon = -Math.abs(lon);
  // en Uruguay latitud y longitud son negativas: si faltan los signos, se agregan
  if (lat > 0 && lon > 0 && !letras.length) { lat = -lat; lon = -lon; }
  let invertidas = false;
  if (lat < -45 && lon > -45) { [lat, lon] = [lon, lat]; invertidas = true; }
  return { lat, lon, invertidas };
}
const dentroDeUruguay = (lat, lon) => lat >= -35.2 && lat <= -29.9 && lon >= -58.6 && lon <= -53;

function departamentoDe(lat, lon) {
  const dentro = (anillo) => {
    let c = false;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  for (const f of S.deptosGeo?.features || []) {
    const g = f.geometry, polis = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    if (polis.some((p) => dentro(p[0]) && !p.slice(1).some(dentro))) return f.properties.nombre;
  }
  return "";
}

const NV = { capa: "estructura", marca: null, lat: null, lon: null, z: "" };

function iconoNuevo() {
  return L.divIcon({ className: "mk-nuevo", iconSize: [34, 34], iconAnchor: [17, 17],
    html: `<svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="12" fill="none" stroke="#fff" stroke-width="3"/><circle cx="17" cy="17" r="12" fill="none" stroke="#6CC4D1" stroke-width="1.5"/><path d="M17 1v9M17 24v9M1 17h9M24 17h9" stroke="#fff" stroke-width="2"/><circle cx="17" cy="17" r="2.5" fill="#6CC4D1"/></svg>` });
}

function ponerMarca(lat, lon, centrar) {
  NV.lat = lat; NV.lon = lon;
  if (!NV.marca) {
    NV.marca = L.marker([lat, lon], { draggable: true, icon: iconoNuevo(), zIndexOffset: 2000, autoPan: true })
      .addTo(S.mapa)
      .on("drag", (ev) => actualizarCoordenadas(ev.latlng.lat, ev.latlng.lng))
      .on("dragend", (ev) => actualizarCoordenadas(ev.target.getLatLng().lat, ev.target.getLatLng().lng));
  } else NV.marca.setLatLng([lat, lon]);
  if (centrar) centrarEnMarca();
  actualizarCoordenadas(lat, lon);
}

// En el celular el formulario tapa la mitad de abajo: la marca se centra en la parte visible.
function centrarEnMarca() {
  if (NV.lat == null) return;
  S.mapa.setView([NV.lat, NV.lon], Math.max(S.mapa.getZoom(), 17), { animate: false });
  if (movil.matches) S.mapa.panBy([0, $("#nuevo").offsetHeight / 2], { animate: false });
}

function actualizarCoordenadas(lat, lon) {
  NV.lat = lat; NV.lon = lon;
  const f = $("#form-nuevo");
  if (!f) return;
  f.lat.value = lat.toFixed(6);
  f.lon.value = lon.toFixed(6);
  $("#ubicacion-ok").hidden = false;
  $("#aviso-fuera").hidden = dentroDeUruguay(lat, lon);
  const dep = departamentoDe(lat, lon);
  $("#depto-detectado").textContent = dep ? "Departamento: " + dep.charAt(0) + dep.slice(1).toLowerCase() : "";
  if (f.Departamento && !f.Departamento.dataset.tocado) f.Departamento.value = valorExistente(S.datos.obra.map((o) => o.departamento), dep);
  $("#enlaces-previos").innerHTML = `Se van a cargar los enlaces para llegar:
    <a href="https://www.google.com/maps/dir/?api=1&destination=${lat}%2C${lon}&travelmode=driving" target="_blank" rel="noopener">Google Maps</a> ·
    <a href="https://waze.com/ul?ll=${lat},${lon}&navigate=yes" target="_blank" rel="noopener">Waze</a>`;
}

// Usa la forma en que ya está escrito un valor en la capa (mayúsculas, tildes), si existe.
function valorExistente(lista, v) {
  if (!v) return "";
  return lista.find((x) => x && normal(x) === normal(v)) || v;
}

function quitarMarca() {
  if (NV.marca) { NV.marca.remove(); NV.marca = null; }
  NV.lat = NV.lon = null;
}

function clickMapaNuevo(ev) {
  if ($("#nuevo").hidden || MED.activo) return;
  ponerMarca(ev.latlng.lat, ev.latlng.lng, false);
}

function cerrarNuevo() {
  if (DIB.activo) { DIB.activo = false; DIB.grupo?.remove(); DIB.grupo = null; S.mapa.off("click", clickDibujo); }
  $("#nuevo").hidden = true;
  if (PG.marcas) { PG.marcas.remove(); PG.marcas = null; }
  quitarMarca();
  S.mapa.off("click", clickMapaNuevo);
  $("#mapa").classList.remove("modo-nuevo");
}

function abrirNuevo() {
  if (MED.activo) terminarMedida();
  $("#ficha").hidden = true; $("#admin").hidden = true;
  const capasOn = { estructura: CAPAS.some((c) => c.tipo === "estructura" && S.capaOn[c.id]), obra: S.capaOn.obras, relevamiento: S.capaOn.relev, amojonamiento: S.capaOn.amoj };
  if (!capasOn[NV.capa]) NV.capa = capasOn.estructura ? "estructura" : capasOn.obra ? "obra" : "estructura";
  if (S.modo === "mant") NV.capa = "estructura";   // en Mantenimiento solo se ingresan estructuras existentes
  pintarNuevo();
  $("#nuevo").hidden = false;
  S.mapa.off("click", clickMapaNuevo).on("click", clickMapaNuevo);
  $("#mapa").classList.add("modo-nuevo");
}

function pintarNuevo() {
  const caja = $("#nuevo");
  const vals = (tipo, k) => [...new Set((S.datos[tipo] || []).map((o) => o[k]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "es", { numeric: true }));
  const opts = (lista, sel) => lista.map((v) => `<option ${v === sel ? "selected" : ""}>${esc(v)}</option>`).join("");
  const dl = (id, lista) => `<datalist id="${id}">${lista.map((v) => `<option value="${esc(v)}">`).join("")}</datalist>`;
  const dos = [...new Set([...LISTA_DO, ...vals(NV.capa, "director_obra").flatMap(partesDO)])].sort();
  const miDO = S.perfil.iniciales_do || "";
  const est = NV.capa === "estructura";
  const relev = NV.capa === "relevamiento";
  const amoj = NV.capa === "amojonamiento";
  const descs = [...new Set(["VERTICE TRIANGULO", ...S.datos.amoj.map((m) => m.descripcion)].filter(Boolean))].sort();
  const campos = amoj ? `
      <label>Código<input name="CÓDIGO" list="dl-cod-agri" autocomplete="off" placeholder="El del sitio, ej. TSO"></label>
      <label>Descripción<input name="DESCRIPCION" list="dl-desc-amoj" autocomplete="off" placeholder="Ej. VERTICE TRIANGULO"></label>
      ${listaCodigosAgri()}${dl("dl-desc-amoj", descs)}
      <p class="nota" style="margin:0">Cada mojón es un punto aparte. Las coordenadas X e Y se completan solas.</p>` : relev ? `
      <label>Código<input name="CÓDIGO" autocomplete="off" placeholder="Ej. P1"></label>
      <label>Descripción<textarea name="DESCRIPCIÓN" rows="2" placeholder="Qué es el punto"></textarea></label>
      <label>Z (altura en metros)<input name="Z" inputmode="decimal" autocomplete="off" value="${esc(NV.z)}" placeholder="Se completa con el GPS"></label>
      <p class="nota" style="margin:0">Con "Usar mi ubicación (GPS)" se cargan la posición y la Z que da el celular, como en QField. Si el celular no da la altura, escribila a mano.</p>` : est ? `
      <div class="dos">
        <label>Código *<input name="CÓDIGO" required autocomplete="off" placeholder="Ej. CPD"></label>
        <label>Nombre<input name="NOMBRE" autocomplete="off" placeholder="Nombre del sitio"></label>
      </div>
      <label>Estructura<select name="ESTRUCTURA">${opts([...new Set([...LISTA_ESTRUCTURA, ...vals("estructura", "estructura")])], "")}</select></label>
      ${S.modo === "mant" ? `
      <div class="dos">
        <label>Licitación<input name="LICITACIÓN" list="dl-lic" autocomplete="off"></label>
        <label>Año<input name="AÑO" type="number" min="1950" max="2100" placeholder="Opcional"></label>
      </div>
      <div class="dos">
        <label>Fin de obra<input name="_fin" type="date"></label>
        <label>Recepción definitiva<input name="_rd" type="date"></label>
      </div>
      <p class="nota" style="margin:0">Estructura ya construida: queda con todos los hitos hechos y <b>sin fecha</b>. Solo se guardan las fechas que escribas acá (las demás se pueden cargar después en su ficha).</p>
      <label>Planos (enlace a la carpeta)<input name="PLANOS" type="url" placeholder="https://…"></label>
      <label>Observaciones<textarea name="OBSERVACIONES" rows="2"></textarea></label>
      ${dl("dl-lic", vals("estructura", "licitacion"))}` : `
      <div class="dos">
        <label>Situación<select name="ESTADO"><option value="PROY" selected>Proyecto</option><option value="CONS">En obra</option></select></label>
        <label>Director de obra<select name="D.O."><option value=""></option>${opts(dos, miDO)}</select></label>
      </div>
      <div class="dos">
        <label>Licitación<input name="LICITACIÓN" list="dl-lic" autocomplete="off"></label>
        <label>Año<input name="AÑO" type="number" min="2000" max="2100" value="${new Date().getFullYear()}"></label>
      </div>
      <label>Fecha de inicio<input name="FECHA INICIO" type="date"></label>
      <label>Planos (enlace a la carpeta)<input name="PLANOS" type="url" placeholder="https://…"></label>
      <label>Observaciones<textarea name="OBSERVACIONES" rows="2"></textarea></label>
      ${dl("dl-lic", vals("estructura", "licitacion"))}`}` : `
      <div class="dos">
        <label>Código *<input name="CÓDIGO" required autocomplete="off"></label>
        <label>Nombre<input name="NOMBRE" autocomplete="off" placeholder="Nombre de la obra"></label>
      </div>
      <div class="dos">
        <label>Tipo<select name="Descripción">${opts([...new Set(["OBRA", "COSITIO", ...vals("obra", "descripcion")])], "OBRA")}</select></label>
        <label>Situación<select name="Estado"><option value="PROY" selected>Proyecto</option><option value="CONS">En obra</option></select></label>
      </div>
      <label>Sala<input name="Sala" list="dl-sala" autocomplete="off"></label>
      <div class="dos">
        <label>Localidad<input name="Localidad" list="dl-loc" autocomplete="off"></label>
        <label>Departamento<input name="Departamento" list="dl-dep" autocomplete="off"></label>
      </div>
      <div class="dos">
        <label>Licitación<input name="Licitación" list="dl-lic" autocomplete="off"></label>
        <label>Director de obra<select name="D.O."><option value=""></option>${opts(dos, miDO)}</select></label>
      </div>
      <label>Tarea<input name="Tarea" list="dl-tarea" autocomplete="off"></label>
      <label>Planos (enlace a la carpeta)<input name="Planos" type="url" placeholder="https://…"></label>
      ${dl("dl-sala", vals("obra", "sala"))}${dl("dl-loc", vals("obra", "localidad"))}${dl("dl-dep", vals("obra", "departamento"))}
      ${dl("dl-lic", vals("obra", "licitacion"))}${dl("dl-tarea", vals("obra", "tarea"))}`;

  caja.innerHTML = `
    <div class="ficha-cabeza">${barraCerrar("Volver al mapa")}<h2 class="admin-titulo">Nuevo punto</h2>
      <p class="nota" style="margin:0">Buscá las coordenadas o tocá el mapa. Después podés arrastrar la marca para corregir la ubicación.</p>
      <div class="botones-nuevo">
        <button class="boton boton-chico boton-pegar" type="button" id="abrir-pegar" title="Pegar puntos copiados en QGIS o coordenadas de Excel" ${S.modo === "mant" ? "hidden" : ""}>Pegar desde QGIS o Excel</button>
      </div></div>
    <form class="form" id="form-nuevo" novalidate>
      ${S.modo === "mant" ? `<div class="ficha-bloque"><h2>Estructura existente</h2><p class="nota" style="margin:0">Para una estructura que ya está construida y entra a Mantenimiento.</p></div>` : `<div class="ficha-bloque">
        <h2>Capa</h2>
        <div class="segmentado cuatro" role="radiogroup">
          <label><input type="radio" name="capa" value="estructura" ${est ? "checked" : ""}> Estructuras OICI Obra</label>
          <label><input type="radio" name="capa" value="obra" ${NV.capa === "obra" ? "checked" : ""}> Obras</label>
          <label><input type="radio" name="capa" value="relevamiento" ${relev ? "checked" : ""}> Relevamiento</label>
          <label><input type="radio" name="capa" value="amojonamiento" ${amoj ? "checked" : ""}> Amojonamiento</label>
        </div>
      </div>`}
      <div class="ficha-bloque">
        <h2>Ubicación (WGS 84)</h2>
        <button class="boton boton-gps" type="button" id="usar-gps">${ICONO_GPS}<span>Usar mi ubicación (GPS)</span></button>
        <p class="nota" id="gps-info" hidden style="margin:6px 0 0"></p>
        <p class="nota pista" style="margin:10px 0 6px">O buscá por coordenadas:</p>
        <div class="buscar-coord">
          <input name="coord" placeholder="-32.28313, -54.85191" aria-label="Coordenadas WGS 84" autocomplete="off" inputmode="text">
          <button class="boton" type="button" id="buscar-coord">Buscar</button>
        </div>
        <p class="nota pista">Grados decimales como en QGIS (-31.46539, -54.96366) o grados, minutos y segundos sin símbolos: 31 27 55.41 S 54 57 49.19 O.</p>
        <p class="error" id="error-coord" hidden></p>
        <div id="ubicacion-ok" hidden>
          <div class="dos">
            <label>Latitud<input name="lat" inputmode="decimal"></label>
            <label>Longitud<input name="lon" inputmode="decimal"></label>
          </div>
          <p class="nota" id="depto-detectado" style="margin:6px 0 0"></p>
          <p class="error" id="aviso-fuera" hidden>Esa ubicación queda fuera de Uruguay. Revisá las coordenadas.</p>
          <p class="nota" id="enlaces-previos" style="margin:6px 0 0"></p>
          <button class="boton" type="button" id="ir-marca">Centrar el mapa en la marca</button>
        </div>
      </div>
      <div class="ficha-bloque">
        <h2>Datos</h2>
        <div class="form">${campos}</div>
      </div>
      <div class="ficha-bloque acciones-nuevo">
        <p class="error" id="error-nuevo" hidden></p>
        <button class="boton" type="button" id="cancelar-nuevo">Cancelar</button>
        <button class="boton boton-primario" type="submit">Agregar punto</button>
      </div>
    </form>`;

  enlazarCerrar(caja, cerrarNuevo);
  const f = $("#form-nuevo");
  $("#cancelar-nuevo").onclick = cerrarNuevo;
  $("#abrir-pegar").onclick = () => pegarDesdePortapapeles(NV.capa);
  f.querySelectorAll("input[name=capa]").forEach((r) => (r.onchange = () => {
    NV.capa = r.value;
    const lat = NV.lat, lon = NV.lon;
    pintarNuevo();
    if (lat != null) actualizarCoordenadas(lat, lon);
  }));
  const buscar = () => {
    const c = leerCoordenadas(f.coord.value);
    $("#error-coord").hidden = !!c;
    if (!c) { $("#error-coord").textContent = "No entendí esas coordenadas. Escribí latitud y longitud, por ejemplo -32.28313, -54.85191."; return; }
    if (c.invertidas) aviso("Las coordenadas parecían invertidas: puse primero la latitud");
    ponerMarca(c.lat, c.lon, true);
  };
  $("#buscar-coord").onclick = buscar;
  f.coord.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); buscar(); } };
  const aMano = () => {
    const lat = parseFloat(f.lat.value.replace(",", ".")), lon = parseFloat(f.lon.value.replace(",", "."));
    if (!isNaN(lat) && !isNaN(lon)) ponerMarca(lat, lon, false);
  };
  f.lat.onchange = aMano; f.lon.onchange = aMano;
  $("#ir-marca").onclick = centrarEnMarca;
  if (f.Departamento) f.Departamento.oninput = () => (f.Departamento.dataset.tocado = "1");
  if (f.Z) f.Z.oninput = () => (NV.z = f.Z.value);
  $("#usar-gps").onclick = usarGps;
  f.onsubmit = guardarNuevo;
  if (NV.lat != null) { $("#ubicacion-ok").hidden = false; }
}

const ICONO_GPS = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

// Posición del celular para el punto nuevo; en Relevamiento también la altura (Z).
function usarGps() {
  if (!navigator.geolocation) return aviso("Este navegador no permite obtener la ubicación.", true);
  const b = $("#usar-gps"), txt = b.querySelector("span"), info = $("#gps-info");
  b.disabled = true; txt.textContent = "Buscando ubicación…";
  const listo = () => { b.disabled = false; txt.textContent = "Usar mi ubicación (GPS)"; };
  navigator.geolocation.getCurrentPosition((pos) => {
    listo();
    const c = pos.coords;
    ponerMarca(c.latitude, c.longitude, true);
    const f = $("#form-nuevo");
    let texto = `Ubicación del GPS, precisión ±${Math.round(c.accuracy)} m.`;
    if (f && f.Z) {
      if (c.altitude != null) {
        NV.z = f.Z.value = c.altitude.toFixed(2);
        texto += ` Z ${numero(c.altitude, 2)} m` + (c.altitudeAccuracy != null ? ` (±${Math.round(c.altitudeAccuracy)} m).` : ".");
      } else texto += " El celular no dio la altura: escribí la Z a mano.";
    }
    info.textContent = texto; info.hidden = false;
  }, (err) => {
    listo();
    aviso(err.code === 1 ? "No diste permiso para ver tu ubicación. Activalo en los permisos del navegador para este sitio."
      : "No se pudo obtener tu ubicación. Revisá que el GPS esté prendido.", true);
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
}

async function guardarNuevo(ev) {
  ev.preventDefault();
  const f = ev.target, err = $("#error-nuevo"), b = f.querySelector("button[type=submit]");
  const mal = (t) => { err.textContent = t; err.hidden = false; };
  err.hidden = true;
  if (NV.lat == null) return mal("Falta la ubicación: buscá las coordenadas o tocá el mapa.");
  if (!dentroDeUruguay(NV.lat, NV.lon)) return mal("La ubicación queda fuera de Uruguay. Revisá las coordenadas.");
  const relev = NV.capa === "relevamiento", amoj = NV.capa === "amojonamiento";
  const codigo = f["CÓDIGO"].value.trim();
  if (!codigo && !relev && !amoj) { f["CÓDIGO"].focus(); return mal("Falta el código."); }
  if (relev && f.Z.value.trim() && isNaN(Number(f.Z.value.trim().replace(",", ".")))) { f.Z.focus(); return mal("La Z tiene que ser un número en metros, por ejemplo 34,5."); }
  const existentes = amoj ? [] : S.datos[relev ? "relev" : NV.capa]; // varios mojones comparten el código del sitio
  const repetido = codigo && existentes.find((o) => normal(o.codigo) === normal(codigo));
  if (amoj && S.datos.amoj.some((m) => distM(m, NV) < 0.5) && !(await confirmar("Ya hay un mojón en ese mismo lugar. ¿Lo agrego igual?"))) return;
  const que = { estructura: "una estructura", obra: "una obra", relevamiento: "un punto de relevamiento", amojonamiento: "un mojón" }[NV.capa];
  if (repetido && !(await confirmar(`Ya hay ${que} con el código ${repetido.codigo}. ¿Lo agrego igual?`))) return;
  const datos = {};
  f.querySelectorAll(".form [name]").forEach((el) => {
    if (["capa", "coord", "lat", "lon", "_fin", "_rd"].includes(el.name)) return;
    const v = el.value.trim();
    if (v !== "") datos[el.name] = el.name === "Z" ? v.replace(",", ".") : v;
  });
  // en Mantenimiento se ingresa una estructura ya construida: hitos hechos sin fecha (salvo las que se escriban)
  const existente = S.modo === "mant" && NV.capa === "estructura";
  const finEx = f._fin?.value || "", rdEx = f._rd?.value || "";
  if (existente && !navigator.onLine) return mal("Para ingresar una estructura existente hace falta conexión.");
  if (existente) datos.ESTADO = "FIN";
  b.disabled = true; b.textContent = "Agregando…";
  try {
    const id = await S.api.crearPunto(NV.capa, NV.lat, NV.lon, datos);
    const tipo = NV.capa;
    if (existente && id > 0) {
      try { await S.api.estructuraExistente(Number(id), finEx, rdEx); }
      catch (e) { aviso(e.message === "FALTA_PARTE63" ? "Se agregó, pero para dejar los hitos hechos sin fecha falta actualizar la base (sql/parte63)." : e.message, true, 10000); }
      aviso(`${codigo} agregada como estructura existente`);
      cerrarNuevo();
      await cargar();
      if (typeof refrescarMant === "function") await refrescarMant();
      abrirFichaMant(Number(id));
      return;
    }
    aviso(`${codigo || "Punto"} agregado`);
    cerrarNuevo();
    NV.z = "";
    if (tipo === "relevamiento") {
      S.capaOn.relev = true;
      await cargar();
      if (id) abrirRelev(Number(id));
      return;
    }
    if (tipo === "amojonamiento") {
      S.capaOn.amoj = true;
      await cargar();
      if (id) abrirAgri("amoj", Number(id));
      return;
    }
    // que se vea aunque su capa o categoría estuvieran apagadas
    const capa = tipo === "estructura" ? "obra_e" : "obras";
    S.capaOn[capa] = true;
    S.catOn[`${capa}:proyecto`] = true;
    S.catOn[`${capa}:hormigonado`] = true;
    S.catOn[`${capa}:infra`] = true;
    await cargar();
    if (id) await abrirFicha(tipo, Number(id));
  } catch (e) {
    mal(NV.capa === "amojonamiento" && /crear_punto|function|schema cache|desconocida/i.test(e.message)
      ? "Falta preparar la base para el amojonamiento: corré sql/parte15_agrimensura.sql en Neon y tocá Refresh schema cache en la Data API."
      : NV.capa === "relevamiento" && /crear_punto|function|schema cache|desconocida|Relevamiento/i.test(e.message)
      ? "Falta preparar la base para el relevamiento: corré sql/parte5_relevamiento.sql en Neon y tocá Refresh schema cache en la Data API."
      : /crear_punto|function|schema cache/i.test(e.message)
      ? "Falta preparar la base para agregar puntos: corré sql/parte4_puntos_nuevos.sql en Neon y tocá Refresh schema cache en la Data API."
      : e.message);
    b.disabled = false; b.textContent = "Agregar punto";
  }
}

// ------------------------------------------------------------ pegar elementos copiados en QGIS (Ctrl+C en QGIS, Ctrl+V acá)
// QGIS copia las entidades seleccionadas como texto: una fila de títulos y una fila por entidad,
// separadas por tabulaciones, con la geometría en WKT (columna wkt_geom). También puede copiar GeoJSON.
// Las coordenadas vienen en el sistema de la capa de QGIS (en este proyecto, UTM 21 S) o en grados.
const PG = { lote: null, capa: "estructura", sistema: "auto", saltearRepetidos: true, marcas: null, corriendo: false, cancelar: false };
const clave = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
// columnas que no se copian: las pone o las calcula la base
const NO_SE_COPIAN = new Set(["WKTGEOM", "FID", "ID", "GEOM", "ETAPA", "LAT", "LONG", "LON", "MAPS", "WAZE"].map(clave));
const SISTEMAS = {
  utm21: "UTM 21 S (EPSG 31981 / 32721, el de la capa en QGIS)",
  utm22: "UTM 22 S (EPSG 31982 / 32722)",
  grados: "Grados, WGS 84 (EPSG 4326)",
};

// UTM (hemisferio sur) a latitud y longitud; elipsoide GRS 80 (SIRGAS 2000, igual a WGS 84 para esto)
function utmAGrados(x, y, zona) {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const X = x - 500000, M = (y - 10000000) / k0;
  const mu = M / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const s = Math.sin(p1), c = Math.cos(p1), t = Math.tan(p1);
  const N1 = a / Math.sqrt(1 - e2 * s * s), T1 = t * t, C1 = ep2 * c * c, R1 = a * (1 - e2) / (1 - e2 * s * s) ** 1.5, D = X / (N1 * k0);
  const lat = p1 - (N1 * t / R1) * (D ** 2 / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ep2 - 3 * C1 ** 2) * D ** 6 / 720);
  const lon = (zona * 6 - 183) * Math.PI / 180 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6
    + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120) / c;
  return { lat: lat * 180 / Math.PI, lon: lon * 180 / Math.PI };
}

// Geometría WKT -> { x, y, z } de un punto, { anillo: [[x, y], …] } de un polígono, o { tipo } si no sirve
function leerWkt(w) {
  const s = String(w || "").trim();
  if (!s) return { tipo: "sin geometría" };
  // QGIS escribe "PointZ", "MultiPointZ", "Point Z"…: se saca la Z o M del final
  const tipo = (s.match(/^[A-Za-z]+/) || [""])[0].toUpperCase().replace(/(Z|M|ZM)$/, "").replace(/^(MULTI)?(POINT|POLYGON|LINESTRING|CURVE).*/, "$1$2");
  if (tipo === "POLYGON" || tipo === "MULTIPOLYGON") {
    // primer anillo del (primer) polígono: lo que hay entre los primeros paréntesis más internos
    const dentro = s.replace(/^[^(]*\(+/, "").split(")")[0];
    const anillo = sinCierre(dentro.split(",").map((p) => p.trim().split(/\s+/).map(Number)).filter((p) => p.length >= 2 && p.every(isFinite)));
    if (anillo.length < 3) return { tipo: "un polígono vacío" };
    return { anillo, tipo: "un polígono", varios: tipo === "MULTIPOLYGON" && /\)\s*\)\s*,\s*\(/.test(s) };
  }
  if (tipo !== "POINT" && tipo !== "MULTIPOINT") {
    const nombres = { LINESTRING: "una línea", MULTILINESTRING: "una línea" };
    return { tipo: nombres[tipo] || "otra geometría" };
  }
  const n = s.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi);
  if (!n || n.length < 2) return { tipo: "punto vacío" };
  const tieneZ = /^\s*(multi)?point\s*z/i.test(s);
  // en un multipunto se toma el primero
  const primero = s.replace(/^[^(]*\(+/, "").split(/[,)]/)[0].trim().split(/\s+/).map(Number);
  return { x: primero[0], y: primero[1], z: tieneZ && primero.length > 2 ? primero[2] : null, varios: tipo === "MULTIPOINT" && /,/.test(s) };
}
// el último vértice repetido (el que cierra el anillo) no hace falta
function sinCierre(pts) {
  if (pts.length > 1) { const a = pts[0], b = pts[pts.length - 1]; if (a[0] === b[0] && a[1] === b[1]) return pts.slice(0, -1); }
  return pts;
}

// Lista de coordenadas copiada de Excel (o escrita): una por renglón, en UTM, en grados
// o en grados, minutos y segundos. Se ignoran los títulos y los números de vértice.
function leerListaCoordenadas(texto) {
  const lineas = String(texto || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const pts = [];
  const num = (c) => {
    let s = String(c).trim().replace(/\s/g, "");
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); // 6.139.429,68
    else if (/^-?\d+,\d+$/.test(s)) s = s.replace(",", ".");                              // 698909,35
    return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  };
  const esX = (v) => v >= 150000 && v <= 950000, esY = (v) => v >= 5900000 && v <= 6800000;
  const esLat = (v) => v >= -36 && v <= -29, esLon = (v) => v >= -59.5 && v <= -52;
  for (const l of lineas) {
    const celdas = /\t|;/.test(l) ? l.split(/\t|;/) : l.split(/\s+|,\s+/);
    const ns = celdas.map(num).filter((v) => !isNaN(v));
    let p = null;
    for (let i = 0; i + 1 < ns.length && !p; i++) {
      const [a, b] = [ns[i], ns[i + 1]];
      if (esX(a) && esY(b)) p = { x: a, y: b };
      else if (esY(a) && esX(b)) p = { x: b, y: a };          // Norte y después Este
      else if (esLat(a) && esLon(b)) p = { x: b, y: a, grados: true };
      else if (esLon(a) && esLat(b)) p = { x: a, y: b, grados: true };
    }
    if (!p) { const c = leerCoordenadas(l); if (c && dentroDeUruguay(c.lat, c.lon)) p = { x: c.lon, y: c.lat, grados: true }; }
    if (p) pts.push(p);
  }
  return pts;
}

// Texto del portapapeles -> { titulos, filas: [{ datos, geo }] } o null si no parece copiado de QGIS ni una lista de coordenadas
function leerPegado(texto) {
  const t = String(texto || "").replace(/^﻿/, "").trim();
  if (!t) return null;
  if (t[0] === "{") {
    let j;
    try { j = JSON.parse(t); } catch (e) { return null; }
    const fs = j.type === "FeatureCollection" ? j.features : j.type === "Feature" ? [j] : null;
    if (!fs || !fs.length) return null;
    const titulos = [...new Set(fs.flatMap((f) => Object.keys(f.properties || {})))];
    return {
      origen: "GeoJSON", titulos,
      filas: fs.map((f) => {
        const g = f.geometry || {};
        let geo;
        if (g.type === "Point" && Array.isArray(g.coordinates)) geo = { x: g.coordinates[0], y: g.coordinates[1], z: g.coordinates[2] ?? null };
        else if (g.type === "MultiPoint" && g.coordinates?.length) geo = { x: g.coordinates[0][0], y: g.coordinates[0][1], z: g.coordinates[0][2] ?? null, varios: g.coordinates.length > 1 };
        else if (g.type === "Polygon" && g.coordinates?.[0]?.length >= 3) geo = { anillo: sinCierre(g.coordinates[0]), tipo: "un polígono" };
        else if (g.type === "MultiPolygon" && g.coordinates?.[0]?.[0]?.length >= 3) geo = { anillo: sinCierre(g.coordinates[0][0]), tipo: "un polígono", varios: g.coordinates.length > 1 };
        else geo = { tipo: !g.type ? "sin geometría" : /line/i.test(g.type) ? "una línea" : "otra geometría" };
        return { datos: f.properties || {}, geo };
      }),
    };
  }
  const lineas = t.split(/\r?\n/).filter((l) => l.trim() !== "");
  const cab = (lineas[0] || "").split("\t").map((x) => x.trim());
  const iGeo = cab.findIndex((x) => /^wkt_geom$/i.test(x));
  if (iGeo >= 0 && lineas.length >= 2) {
    const filas = [];
    for (const l of lineas.slice(1)) {
      const celdas = l.split("\t");
      // un valor con salto de línea parte la fila: se ignora el pedazo
      if (celdas.length < cab.length && filas.length && celdas.length === 1 && !/^[A-Za-z]+\s*Z?\s*\(/.test(l.trim())) continue;
      const datos = {};
      cab.forEach((tt, i) => { if (i !== iGeo) datos[tt] = celdas[i]; });
      filas.push({ datos, geo: leerWkt(celdas[iGeo]) });
    }
    if (filas.length) return { origen: "QGIS", titulos: cab.filter((_, i) => i !== iGeo), filas };
  }
  // Lista de coordenadas (por ejemplo, los vértices de un padrón copiados de Excel)
  const pts = leerListaCoordenadas(t);
  if (pts.length) {
    const nro = t.match(/padr[oó]n\D{0,6}(\d{1,7})/i);
    return { origen: "lista", titulos: [], padron: nro ? nro[1] : "", grados: pts.every((p) => p.grados),
      filas: pts.map((p) => ({ datos: {}, geo: { x: p.x, y: p.y } })) };
  }
  if (lineas.length >= 2 && cab.length > 1) return { origen: "QGIS", titulos: cab, sinGeometria: true, filas: lineas.slice(1).map(() => ({ datos: {}, geo: { tipo: "sin geometría" } })) };
  return null;
}

// Qué sistema de coordenadas usan los puntos pegados
function sistemaDe(lote) {
  const pts = lote.filas.flatMap((f) => (f.geo.anillo ? f.geo.anillo.map(([x, y]) => ({ x, y })) : f.geo.x != null ? [f.geo] : []));
  if (!pts.length) return "utm21";
  if (pts.every((g) => Math.abs(g.x) <= 180 && Math.abs(g.y) <= 90)) return "grados";
  const enUy = (z) => pts.filter((g) => { const p = utmAGrados(g.x, g.y, z); return dentroDeUruguay(p.lat, p.lon); }).length;
  return enUy(22) > enUy(21) ? "utm22" : "utm21";
}
function aGrados(g, sistema) {
  if (g.x == null || !isFinite(g.x) || !isFinite(g.y)) return null;
  if (sistema === "grados") return { lat: g.y, lon: g.x };
  return utmAGrados(g.x, g.y, sistema === "utm22" ? 22 : 21);
}

// Capas de destino: las de puntos y las de polígonos
const NOMBRE_DESTINO = { estructura: "Estructuras OICI Obra", obra: "Obras", relevamiento: "Relevamiento",
  amojonamiento: "Amojonamiento", triangulo: "Triángulos", padron: "Padrones" };
const DESTINO_POLIGONO = new Set(["triangulo", "padron"]);

// Columnas de la capa de destino que la web conoce, para emparejar títulos sin importar mayúsculas ni tildes
function columnasDestino(capa) {
  if (capa === "relevamiento") return ["CÓDIGO", "DESCRIPCIÓN", "Z"];
  if (capa === "amojonamiento") return ["CÓDIGO", "DESCRIPCION"];
  if (capa === "triangulo") return ["CÓDIGO"];
  if (capa === "padron") return ["PADRON"];
  return ["CÓDIGO", capa === "estructura" ? "ESTADO" : "Estado", ...CAMPOS_EDITABLES[capa].map((c) => c[0])];
}
function emparejar(titulos, capa) {
  const conocidas = new Map(columnasDestino(capa).map((c) => [clave(c), c]));
  // en Obras "Descripción" es el tipo (OBRA / COSITIO); en Relevamiento es el texto del punto
  return titulos.map((t) => {
    const k = clave(t);
    if (NO_SE_COPIAN.has(k) || ((capa === "amojonamiento") && (k === "X" || k === "Y")))
      return { titulo: t, col: null, motivo: "la calcula la base" };
    return { titulo: t, col: conocidas.get(k) || t, conocida: conocidas.has(k) };
  });
}
function valorPegado(v, col) {
  if (v == null) return null;
  let s = String(v).trim();
  if (s === "" || /^null$/i.test(s)) return null;
  if (col === "ESTADO" || col === "Estado" || col === "RECEPCIÓN") s = s.toUpperCase();
  if (/^FECHA|FIN PREVISTO|FIN CORREGIDO/i.test(col)) {
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/) || s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
    if (m) s = m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  if (col === "Z") s = s.replace(",", ".");
  return s;
}
const nombreDe = (capa, d) => (capa === "padron" ? (d.PADRON ? "Padrón " + d.PADRON : "Padrón sin número") : d["CÓDIGO"] || "");
// distancia aproximada en metros entre dos puntos cercanos
const distM = (a, b) => Math.hypot((a.lat - b.lat) * 110900, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));

// Lo que se va a pegar, con el motivo de cada uno que se saltea
function prepararPegado() {
  const { lote, capa, sistema } = PG;
  const poligono = DESTINO_POLIGONO.has(capa);
  const cols = emparejar(lote.titulos, capa);
  const leerDatos = (f) => {
    const datos = {};
    for (const c of cols) {
      if (!c.col) continue;
      const v = valorPegado(f.datos[c.titulo], c.col);
      if (v != null && datos[c.col] == null) datos[c.col] = v;
    }
    if (capa === "relevamiento" && datos.Z == null && f.geo.z != null && f.geo.z !== 0) datos.Z = String(f.geo.z);
    if (capa === "estructura" && datos.ESTADO && !["PROY", "CONS", "FIN"].includes(datos.ESTADO)) delete datos.ESTADO;
    if (capa === "obra" && datos.Estado && !["PROY", "CONS", "FIN"].includes(datos.Estado)) delete datos.Estado;
    return datos;
  };
  // ya cargados en la capa: por código (por número de padrón en Padrones; por lugar en Amojonamiento)
  const lista = capa === "relevamiento" ? S.datos.relev : capa === "amojonamiento" ? S.datos.amoj
    : capa === "triangulo" ? S.datos.tri : capa === "padron" ? S.datos.padr : S.datos[capa];
  const existentes = new Set((lista || []).map((o) => normal(capa === "padron" ? o.padron : o.codigo)).filter(Boolean));
  const vistos = new Set();
  const repetido = (nombre, p) => {
    if (capa === "amojonamiento") return p && S.datos.amoj.some((m) => distM(m, p) < 0.5) ? "ya hay un mojón en ese lugar" : null;
    if (!nombre || capa === "relevamiento") return null;
    if (vistos.has(nombre)) return "repetido en lo copiado";
    if (existentes.has(nombre) && PG.saltearRepetidos) return "ya existe en la capa";
    return null;
  };

  // Polígono a partir de puntos: se unen todos, en el orden en que se copiaron
  const soloPuntos = lote.filas.every((f) => !f.geo.anillo);
  if (poligono && soloPuntos) {
    const verts = lote.filas.map((f) => aGrados(f.geo, sistema)).filter(Boolean);
    const datos = lote.filas.length ? leerDatos(lote.filas[0]) : {};
    for (const [k, v] of Object.entries(PG.datosUnir || {})) if (v) datos[k] = v; else delete datos[k];
    let salta = null;
    if (verts.length < 3) salta = "hacen falta al menos 3 puntos para un polígono";
    else if (verts.some((p) => !dentroDeUruguay(p.lat, p.lon))) salta = "hay vértices fuera de Uruguay";
    else salta = repetido(normal(capa === "padron" ? datos.PADRON : datos["CÓDIGO"]), null);
    const clvU = normal(capa === "padron" ? datos.PADRON : datos["CÓDIGO"]);
    return [{ datos, codigo: nombreDe(capa, datos), verts, salta, unidos: true, yaEstaba: !!clvU && existentes.has(clvU) }];
  }

  return lote.filas.map((f) => {
    const datos = leerDatos(f);
    const codigo = poligono ? nombreDe(capa, datos) : datos["CÓDIGO"] || "";
    const clv = normal(capa === "padron" ? datos.PADRON : datos["CÓDIGO"]);
    let salta = null, p = null, verts = null;
    if (poligono) {
      verts = f.geo.anillo ? f.geo.anillo.map(([x, y]) => aGrados({ x, y }, sistema)) : null;
      if (!verts) salta = f.geo.tipo === "sin geometría" ? "no tiene ubicación" : `es ${f.geo.tipo || "un punto"}; esta capa es de polígonos`;
      else if (verts.some((v) => !v || !dentroDeUruguay(v.lat, v.lon))) salta = "queda fuera de Uruguay";
      else salta = repetido(clv, null);
    } else {
      p = f.geo.anillo ? null : aGrados(f.geo, sistema);
      if (!p) salta = f.geo.tipo === "sin geometría" ? "no tiene ubicación" : `es ${f.geo.tipo}; esta capa es de puntos`;
      else if (!dentroDeUruguay(p.lat, p.lon)) salta = "queda fuera de Uruguay";
      else if (!codigo && (capa === "estructura" || capa === "obra")) salta = "no tiene código";
      else salta = repetido(clv, p);
    }
    if (clv) vistos.add(clv);
    const yaEstaba = !!clv && capa !== "relevamiento" && capa !== "amojonamiento" && existentes.has(clv);
    return { datos, codigo, p, verts, salta, varios: f.geo.varios, yaEstaba };
  });
}

// Lee el portapapeles y abre «Pegar elementos» proponiendo la capa del panel desde el que se pidió
async function pegarDesdePortapapeles(preferida) {
  let lote = null;
  try { lote = leerPegado(await navigator.clipboard.readText()); } catch (e) { /* sin permiso: se pega a mano */ }
  abrirPegar(lote, preferida);
}
function abrirPegar(lote, preferida) {
  if (!editor()) return aviso("Solo un usuario con permiso de editor puede pegar elementos.", true);
  if (MED.activo) terminarMedida();
  if (DIB.activo) terminarDibujo();
  if (!$("#nuevo").hidden) cerrarNuevo();
  $("#ficha").hidden = true; $("#admin").hidden = true;
  PG.lote = lote;
  PG.corriendo = false;
  if (preferida !== undefined) PG.preferida = preferida; // undefined: sigue la de antes (pegado a mano en el cuadro)
  if (lote) {
    PG.sistema = sistemaDe(lote);
    PG.capa = capaSugerida(lote);
    PG.datosUnir = lote.origen === "lista" && lote.padron ? { PADRON: lote.padron } : null;
    PG.vistoUnaVez = false;
  }
  $("#nuevo").hidden = false; // antes de dibujar, para encuadrar el mapa sabiendo cuánto tapa el panel
  pintarPegar();
}

// La capa de destino: la que se parece a las columnas y a la geometría copiadas
function capaSugerida(lote) {
  const k = new Set(lote.titulos.map(clave));
  // si la mayoría de lo copiado son polígonos, va a una capa de polígonos
  const nPol = lote.filas.filter((f) => f.geo.anillo).length, nPt = lote.filas.filter((f) => f.geo.x != null).length;
  const pref = PG.preferida;
  if (nPol > nPt) return pref === "padron" || pref === "triangulo" ? (k.has("PADRON") ? "padron" : pref) : k.has("PADRON") ? "padron" : "triangulo";
  // puntos pegados desde «Polígono nuevo»: se unen en un polígono de esa capa
  if (nPt && DESTINO_POLIGONO.has(pref)) return pref;
  // coordenadas pegadas desde «Punto nuevo»: van a la capa de puntos elegida, cada una por separado
  if (pref && !DESTINO_POLIGONO.has(pref) && (lote.origen === "lista" || !lote.titulos.length)) return pref;
  if (lote.origen === "lista") return lote.filas.length >= 3 ? "padron" : "amojonamiento";
  const puntaje = (capa) => columnasDestino(capa).filter((c) => k.has(clave(c))).length
    + (capa === "estructura" && k.has("ESTRUCTURA") ? 3 : 0) + (capa === "obra" && (k.has("SALA") || k.has("LOCALIDAD")) ? 3 : 0)
    + (capa === "relevamiento" && k.has("Z") ? 2 : 0) + (capa === "amojonamiento" && k.has("X") && k.has("Y") ? 3 : 0);
  const orden = ["estructura", "obra", "relevamiento", "amojonamiento"].map((c) => [c, puntaje(c)]).sort((a, b) => b[1] - a[1]);
  return orden[0][1] > 0 ? orden[0][0] : NV.capa;
}

function cerrarPegar() {
  if (PG.corriendo) { PG.cancelar = true; return; }
  quitarMarcasPegar();
  PG.lote = null;
  $("#nuevo").hidden = true;
}

function pintarPegar() {
  const caja = $("#nuevo");
  const cabeza = `<div class="ficha-cabeza">${barraCerrar("Volver al mapa")}<h2 class="admin-titulo">Pegar elementos</h2>
      <p class="nota" style="margin:0">Copiá en QGIS lo seleccionado (Ctrl+C), o una lista de coordenadas de Excel, y pegalo acá (Ctrl+V).</p></div>`;
  if (!PG.lote) {
    caja.innerHTML = `${cabeza}
      <div class="ficha-bloque">
        <h2>Pegá lo copiado</h2>
        <textarea id="pegar-texto" class="pegar-texto" rows="6" placeholder="Pegá acá (Ctrl+V o mantené apretado y Pegar)"></textarea>
        <p class="error" id="pegar-error" hidden></p>
        <p class="nota pista">Desde QGIS: seleccioná los puntos o polígonos y Editar > Copiar objetos espaciales (Ctrl+C). Desde Excel: copiá las columnas de coordenadas (X e Y en UTM, o latitud y longitud), un vértice por renglón.</p>
        <p class="nota pista">Si lo pegado de QGIS no trae coordenadas, en QGIS andá a Configuración > Opciones > Fuentes de datos y en «Copiar objetos como» elegí «Texto sin formato, geometría WKT» o «GeoJSON».</p>
      </div>`;
    enlazarCerrar(caja, cerrarPegar);
    const ta = $("#pegar-texto");
    const probar = () => {
      const lote = leerPegado(ta.value);
      if (lote && !lote.sinGeometria) return abrirPegar(lote);
      $("#pegar-error").hidden = !ta.value.trim();
      $("#pegar-error").textContent = lote?.sinGeometria
        ? "Lo copiado no trae la geometría (falta la columna wkt_geom). Mirá la nota de abajo para que QGIS la copie."
        : "No encontré coordenadas ni elementos de QGIS en lo pegado.";
    };
    ta.oninput = probar;
    ta.focus();
    return;
  }
  quitarMarcasPegar();
  const poligono = DESTINO_POLIGONO.has(PG.capa);
  const items = prepararPegado();
  const van = items.filter((x) => !x.salta);
  const unidos = items.length === 1 && items[0].unidos;
  const motivos = {};
  for (const x of items) if (x.salta) motivos[x.salta] = (motivos[x.salta] || 0) + 1;
  const repetidosEnCapa = items.filter((x) => x.yaEstaba).length;
  const cols = emparejar(PG.lote.titulos, PG.capa);
  const copian = cols.filter((c) => c.col && c.conocida).map((c) => c.col);
  const otras = cols.filter((c) => c.col && !c.conocida).map((c) => c.col);
  const calculadas = cols.filter((c) => !c.col).map((c) => c.titulo);
  const n = PG.lote.filas.length;
  const hayPoligonos = PG.lote.filas.some((f) => f.geo.anillo);
  const soloPoligonos = hayPoligonos && !PG.lote.filas.some((f) => f.geo.x != null);
  const desc = (x) => poligono ? `${x.verts?.length || 0} vértices` : PG.capa === "estructura" ? [x.datos.ESTRUCTURA, x.datos.ESTADO].filter(Boolean).join(" · ")
    : PG.capa === "obra" ? [x.datos.Localidad, x.datos.Estado].filter(Boolean).join(" · ")
    : PG.capa === "amojonamiento" ? x.datos.DESCRIPCION || ""
    : [x.datos["DESCRIPCIÓN"], x.datos.Z != null ? `Z ${x.datos.Z}` : ""].filter(Boolean).join(" · ");
  const lista = van.slice(0, 40).map((x) => `<li><b>${esc(x.codigo || "(sin código)")}</b> <span class="nota">${esc(desc(x))}</span></li>`).join("");
  const origen = PG.lote.origen === "GeoJSON" ? " (GeoJSON)" : PG.lote.origen === "lista" ? "" : " de QGIS";
  const titulo = PG.lote.origen === "lista" ? `${n} ${n === 1 ? "coordenada pegada" : "coordenadas pegadas"}`
    : `${n} ${n === 1 ? "elemento copiado" : "elementos copiados"}${origen}`;
  const opcion = (k) => `<option value="${k}" ${PG.capa === k ? "selected" : ""}>${NOMBRE_DESTINO[k]}</option>`;
  const datoUnido = unidos ? items[0].datos : {};
  caja.innerHTML = `${cabeza}
    <form class="form" id="form-pegar" novalidate>
      <div class="ficha-bloque">
        <h2>${titulo}</h2>
        <label>Pegar en la capa
          <select name="destino">
            ${soloPoligonos ? "" : `<optgroup label="Puntos (cada uno por separado)">${["estructura", "obra", "relevamiento", "amojonamiento"].map(opcion).join("")}</optgroup>`}
            <optgroup label="${hayPoligonos ? "Polígonos" : "Polígono (se unen todos los puntos)"}">${["triangulo", "padron"].map(opcion).join("")}</optgroup>
          </select></label>
        <label style="margin-top:10px">Coordenadas de lo copiado
          <select name="sistema">${Object.entries(SISTEMAS).map(([k, nn]) => `<option value="${k}" ${PG.sistema === k ? "selected" : ""}>${nn}</option>`).join("")}</select>
        </label>
        <p class="nota pista">Se detectó solo. Lo que se va a pegar se ve en el mapa: si aparece corrido, cambiá el sistema.</p>
      </div>
      ${unidos ? `<div class="ficha-bloque">
        <h2>Datos del ${PG.capa === "padron" ? "padrón" : "triángulo"}</h2>
        <p class="nota" style="margin:0 0 8px">Los ${n} puntos se unen en un solo polígono, en el orden en que los copiaste. Se cierra solo.</p>
        ${PG.capa === "padron"
          ? `<label>Número de padrón<input name="unir_padron" inputmode="numeric" autocomplete="off" value="${esc(datoUnido.PADRON || "")}"></label>`
          : `<label>Código<input name="unir_codigo" list="dl-cod-agri" autocomplete="off" value="${esc(datoUnido["CÓDIGO"] || "")}" placeholder="Ej. el código del sitio, o DC si es usable"></label>${listaCodigosAgri()}`}
        <button class="boton boton-chico" type="button" id="pegar-a-dibujo" ${items[0].verts.length ? "" : "disabled"}>Ajustar los vértices en el mapa antes de guardar</button>
      </div>` : PG.lote.origen === "lista" ? "" : `<div class="ficha-bloque">
        <h2>Columnas</h2>
        <p class="nota" style="margin:0">${copian.length ? `Se copian: ${copian.map(esc).join(", ")}.` : "Ninguna columna coincide con las de la capa."}</p>
        ${otras.length ? `<p class="nota" style="margin:6px 0 0">También se intentan: ${otras.map(esc).join(", ")} (se guardan si la capa tiene esa columna; si no, se ignoran).</p>` : ""}
        ${calculadas.length ? `<p class="nota" style="margin:6px 0 0">No se copian, las pone la base: ${calculadas.map(esc).join(", ")}.${PG.capa === "estructura" || PG.capa === "obra" ? " La etapa empieza en Proyecto; los hitos se marcan después en la ficha." : ""}</p>` : ""}
      </div>`}
      <div class="ficha-bloque">
        <h2>Se ${van.length === 1 ? "va" : "van"} a pegar ${van.length}</h2>
        ${repetidosEnCapa ? `<label class="check"><input type="checkbox" name="saltear" ${PG.saltearRepetidos ? "checked" : ""}> No pegar los ${repetidosEnCapa} que ya existen en la capa (mismo ${PG.capa === "padron" ? "número" : "código"})</label>` : ""}
        ${Object.keys(motivos).length ? `<ul class="pegar-saltea">${Object.entries(motivos).map(([m, nn]) => `<li>${nn} ${nn === 1 ? "se saltea" : "se saltean"}: ${esc(m)}</li>`).join("")}</ul>` : ""}
        ${items.some((x) => x.varios) ? `<p class="nota">Hay ${poligono ? "multipolígonos" : "multipuntos"} con más de una parte: se usa la primera.</p>` : ""}
        ${unidos ? "" : `<ul class="pegar-lista">${lista}${van.length > 40 ? `<li class="nota">y ${van.length - 40} más…</li>` : ""}</ul>`}
      </div>
      <div class="ficha-bloque acciones-nuevo">
        <p class="nota" id="pegar-progreso" hidden></p>
        <p class="error" id="pegar-error" hidden></p>
        <button class="boton" type="button" id="cancelar-pegar">Cancelar</button>
        <button class="boton boton-primario" type="submit" ${van.length ? "" : "disabled"}>Pegar ${van.length === 1 && unidos ? "el polígono" : van.length} en ${NOMBRE_DESTINO[PG.capa]}</button>
      </div>
    </form>`;
  enlazarCerrar(caja, cerrarPegar);
  const f = $("#form-pegar");
  $("#cancelar-pegar").onclick = cerrarPegar;
  f.destino.onchange = () => { PG.capa = f.destino.value; pintarPegar(); };
  f.sistema.onchange = () => { PG.sistema = f.sistema.value; PG.vistoUnaVez = false; pintarPegar(); };
  if (f.saltear) f.saltear.onchange = () => { PG.saltearRepetidos = f.saltear.checked; pintarPegar(); };
  // datos del polígono armado con puntos sueltos
  const datoCampo = f.unir_padron || f.unir_codigo;
  if (datoCampo) datoCampo.onchange = () => {
    PG.datosUnir = { ...(PG.datosUnir || {}), [f.unir_padron ? "PADRON" : "CÓDIGO"]: datoCampo.value.trim() };
    pintarPegar();
  };
  const aDib = $("#pegar-a-dibujo");
  if (aDib) aDib.onclick = () => {
    const x = items[0], capa = PG.capa, datos = { ...x.datos };
    if (datoCampo) datos[f.unir_padron ? "PADRON" : "CÓDIGO"] = datoCampo.value.trim();
    quitarMarcasPegar(); PG.lote = null;
    abrirDibujo(capa, x.verts, datos);
  };
  f.onsubmit = (ev) => {
    ev.preventDefault();
    if (datoCampo) { const k = f.unir_padron ? "PADRON" : "CÓDIGO"; van.forEach((x) => { if (datoCampo.value.trim()) x.datos[k] = datoCampo.value.trim(); else delete x.datos[k]; }); }
    pegarTodo(van);
  };
  ponerMarcasPegar(items);
}

function quitarMarcasPegar() { if (PG.marcas) { PG.marcas.remove(); PG.marcas = null; } }
function ponerMarcasPegar(items) {
  quitarMarcasPegar();
  const capas = [];
  for (const x of items) {
    const tip = `${esc(x.codigo || "(sin código)")}${x.salta ? " · " + esc(x.salta) : ""}`;
    if (x.verts?.length) {
      const ll = x.verts.filter(Boolean).map((v) => [v.lat, v.lon]);
      capas.push(L.polygon(ll, { color: x.salta ? "#8a8a8a" : "#6CC4D1", weight: 2.5, dashArray: "6 4", fillColor: "#6CC4D1", fillOpacity: x.salta ? 0.05 : 0.15 }).bindTooltip(tip));
      for (const p of ll) capas.push(L.circleMarker(p, { radius: 4, weight: 1.5, color: "#ffffff", fillColor: "#6CC4D1", fillOpacity: 1, interactive: false }));
    } else if (x.p) {
      capas.push(L.circleMarker([x.p.lat, x.p.lon], { radius: 7, weight: 2, color: x.salta ? "#8a8a8a" : "#ffffff",
        fillColor: x.salta ? "#bdbdbd" : "#6CC4D1", fillOpacity: 0.95 }).bindTooltip(tip));
    }
  }
  PG.marcas = L.featureGroup(capas).addTo(S.mapa);
  if (!PG.vistoUnaVez) { PG.vistoUnaVez = true; verMarcasPegar(); }
}
// todos los puntos de una capa de Leaflet (marcador o polígono)
const puntosDe = (c) => (c.getLatLng ? [c.getLatLng()] : c.getLatLngs ? c.getLatLngs().flat(3) : []);
function verMarcasPegar() {
  // solo los que quedan en Uruguay (uno con coordenadas mal no tiene que llevar el mapa al otro lado del mundo)
  const pts = (PG.marcas?.getLayers() || []).flatMap(puntosDe).filter((l) => dentroDeUruguay(l.lat, l.lng));
  if (!pts.length) return;
  encuadrar(L.latLngBounds(pts));
}
// encuadrar el mapa dejando libre la parte que tapa el panel en el celular
function encuadrar(b, maxZoom = 16) {
  const tapa = movil.matches ? Math.min($("#nuevo").offsetHeight, S.mapa.getSize().y * 0.55) : 0;
  S.mapa.invalidateSize();
  S.mapa.fitBounds(b, { maxZoom, paddingTopLeft: [60, 60], paddingBottomRight: [60, tapa + 30] });
}

// Al terminar de agregar: que se vea la capa aunque estuviera apagada
function prenderCapaDestino(capa) {
  if (capa === "relevamiento") S.capaOn.relev = true;
  else if (capa === "amojonamiento") S.capaOn.amoj = true;
  else if (capa === "triangulo") S.capaOn.tri = true;
  else if (capa === "padron") S.capaOn.padr = true;
  else {
    const id = capa === "estructura" ? "obra_e" : "obras";
    S.capaOn[id] = true;
    CAPAS.filter((c) => c.tipo === capa).forEach((c) => (S.capaOn[c.id] = true));
  }
}

async function pegarTodo(van) {
  const f = $("#form-pegar"), b = f.querySelector("button[type=submit]"), prog = $("#pegar-progreso"), err = $("#pegar-error");
  PG.corriendo = true; PG.cancelar = false;
  b.disabled = true;
  f.querySelectorAll("input, select, button:not(#cancelar-pegar)").forEach((x) => (x.disabled = true));
  $("#cancelar-pegar").textContent = "Detener";
  prog.hidden = false;
  const capa = PG.capa, fallas = [];
  let ok = 0;
  for (const [i, x] of van.entries()) {
    if (PG.cancelar) break;
    prog.textContent = `Pegando ${i + 1} de ${van.length}… (${x.codigo || "elemento"})`;
    try {
      if (DESTINO_POLIGONO.has(capa)) await S.api.crearPoligono(capa, x.verts.map((v) => [v.lon, v.lat]), x.datos);
      else {
        await S.api.crearPunto(capa, x.p.lat, x.p.lon, x.datos);
      }
      ok++;
    } catch (e) {
      fallas.push(`${x.codigo || "elemento " + (i + 1)}: ${e.message}`);
      if (/crear_p|function|schema cache|permiso|editor|failed to fetch|networkerror|parte15/i.test(e.message)) break; // no tiene sentido seguir
    }
  }
  PG.corriendo = false;
  const detenido = PG.cancelar && ok + fallas.length < van.length;
  prog.textContent = `Se ${ok === 1 ? "pegó 1 elemento" : `pegaron ${ok} elementos`} en ${NOMBRE_DESTINO[capa]}${detenido ? " (detenido antes de terminar)" : ""}.`;
  if (fallas.length) { err.hidden = false; err.innerHTML = `No se pudieron pegar ${fallas.length}:<br>${fallas.slice(0, 8).map(esc).join("<br>")}${fallas.length > 8 ? "<br>…" : ""}`; }
  b.hidden = true;
  $("#cancelar-pegar").textContent = "Listo";
  $("#cancelar-pegar").onclick = cerrarPegar;
  if (ok) {
    aviso(`${ok} ${ok === 1 ? "elemento pegado" : "elementos pegados"}`);
    prenderCapaDestino(capa);
    quitarMarcasPegar();
    await cargar();
  }
}

// Ctrl+V en cualquier parte de la web (menos dentro de un campo de texto)
function alPegar(ev) {
  const t = ev.target;
  if (t && (t.closest?.("input, textarea, select, [contenteditable]"))) return;
  if (!S.perfil || $("#vista-app")?.hidden) return;
  const lote = leerPegado(ev.clipboardData?.getData("text/plain"));
  if (!lote) return;
  ev.preventDefault();
  if (PG.corriendo) return aviso("Esperá a que termine de pegar lo anterior.", true);
  abrirPegar(lote, null);
}

// ------------------------------------------------------------ agrimensura: Amojonamiento, Triángulos y Padrones
// Como en QGIS: se ven de 1:15.000 para acá (zoom 15). Mojones: medio triángulo rojo sin relleno.
// Triángulos: borde verde claro; los «Usable» (CÓDIGO DC) rayados. Padrones: borde claro con su número.
const AG = { capas: null, renderer: null, geo: new WeakMap() };
const ZOOM_AGRI = 15;
const agriDeCerca = () => S.mapa && S.mapa.getZoom() >= ZOOM_AGRI;
const COLOR_TRI = "#c3f4ca", COLOR_PADRON = "#fffef3", COLOR_MOJON = "#ff2e2e";
const svgMojon = (px = 10) => `<svg width="${px}" height="${px}" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1 9 9H5z" fill="none" stroke="${COLOR_MOJON}" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
const svgTri = (usable) => `<svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true">${usable
  ? `<defs><pattern id="ray-ref" patternUnits="userSpaceOnUse" width="4" height="4" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="4" stroke="${COLOR_TRI}" stroke-width="1"/></pattern></defs>` : ""}
  <path d="M2 12 9 2l7 10z" fill="${usable ? "url(#ray-ref)" : "none"}" stroke="${COLOR_TRI}" stroke-width="${usable ? 1.8 : 1.2}" stroke-linejoin="round"/></svg>`;
const svgPadron = () => `<svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true"><path d="M2 3h12l2 9H3z" fill="none" stroke="#d8d6c8" stroke-width="1.2"/></svg>`;

// anillos [lat, lon] de un polígono guardado como GeoJSON (el texto se lee una sola vez)
function anillosDe(x) {
  if (!AG.geo.has(x)) {
    let ll = null;
    try {
      const g = typeof x.geojson === "string" ? JSON.parse(x.geojson) : x.geojson;
      const polis = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
      ll = polis.map((p) => p.map((anillo) => anillo.map(([lon, lat]) => [lat, lon])));
    } catch (e) { ll = null; }
    AG.geo.set(x, ll && ll.length ? ll : null);
  }
  return AG.geo.get(x);
}

function prepararAgri() {
  if (AG.capas) return;
  const pane = S.mapa.createPane("agri");
  pane.style.zIndex = 380; // arriba de los departamentos, abajo de los símbolos
  const etq = S.mapa.createPane("agriEtiquetas");
  etq.style.zIndex = 385;
  etq.style.pointerEvents = "none";
  AG.renderer = L.svg({ pane: "agri", padding: 0.3 });
  AG.capas = { padr: L.layerGroup().addTo(S.mapa), tri: L.layerGroup().addTo(S.mapa), amoj: L.layerGroup().addTo(S.mapa) };
}
// rayado de los triángulos «Usable», dentro del mismo SVG en que Leaflet dibuja los polígonos
function ponerRayado() {
  const svg = AG.renderer?._container;
  if (svg && !svg.querySelector("#rayado-dc")) {
    svg.insertAdjacentHTML("afterbegin", `<defs><pattern id="rayado-dc" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="7" stroke="${COLOR_TRI}" stroke-width="1.2"/></pattern></defs>`);
  }
}

// Un toque en un mojón o polígono: mide, dibuja, ubica el punto nuevo o abre su ficha, según el modo
function tocarAgri(ev, abrir, mojon) {
  const ll = mojon ? L.latLng(mojon.lat, mojon.lon) : ev.latlng;
  if (MED.activo) { L.DomEvent.stopPropagation(ev); agregarMedida(ll); return; }
  if (DIB.activo) { L.DomEvent.stopPropagation(ev); agregarVertice(ll, mojon ? candidatoMojon(mojon) : null); return; }
  if (!$("#nuevo").hidden) { L.DomEvent.stopPropagation(ev); if ($("#form-nuevo")) ponerMarca(ll.lat, ll.lng, false); return; }
  L.DomEvent.stopPropagation(ev);
  abrir();
}

function pintarAgrimensura() {
  if (!S.mapa) return;
  prepararAgri();
  for (const g of Object.values(AG.capas)) g.clearLayers();
  if (!agriDeCerca()) return;
  const ab = S.abierta || {};
  const editando = (capa, id) => DIB.activo && DIB.editar && DIB.destino === capa && DIB.editar.id === id;
  if (S.capaOn.padr) for (const p of S.datos.padr || []) {
    const ll = anillosDe(p);
    if (!ll || editando("padron", p.id)) continue;
    const sel = ab.tipo === "padr" && ab.id === p.id;
    const pol = L.polygon(ll, { renderer: AG.renderer, pane: "agri", color: sel ? "#6CC4D1" : COLOR_PADRON, weight: sel ? 3 : 1,
      fill: true, fillOpacity: 0, bubblingMouseEvents: false })
      .on("click", (ev) => tocarAgri(ev, () => abrirAgri("padr", p.id))).addTo(AG.capas.padr);
    if (p.padron != null && p.padron !== "") L.marker(pol.getBounds().getCenter(), { pane: "agriEtiquetas", interactive: false, keyboard: false,
      icon: L.divIcon({ className: "padron-num", html: `<span>${esc(p.padron)}</span>`, iconSize: [0, 0] }) }).addTo(AG.capas.padr);
  }
  if (S.capaOn.tri) for (const t of S.datos.tri || []) {
    const ll = anillosDe(t);
    if (!ll || editando("triangulo", t.id)) continue;
    const usable = normal(t.codigo) === "DC", sel = ab.tipo === "tri" && ab.id === t.id;
    L.polygon(ll, { renderer: AG.renderer, pane: "agri", color: sel ? "#6CC4D1" : COLOR_TRI, weight: sel ? 3 : usable ? 1.8 : 1,
      fill: true, fillColor: COLOR_TRI, fillOpacity: 0, className: usable ? "tri-usable" : "", bubblingMouseEvents: false })
      .on("click", (ev) => tocarAgri(ev, () => abrirAgri("tri", t.id))).addTo(AG.capas.tri);
  }
  ponerRayado();
  const tipoAb = TIPO_DE_FICHA[ab.tipo], prop = tipoAb && !DIB.activo ? cambioDe(tipoAb, ab.id) : null;
  if (prop) L.polygon(prop.vertices.map(([lon, lat]) => [lat, lon]), { renderer: AG.renderer, pane: "agri", color: "#f08a24",
    weight: 2.5, dashArray: "6 4", fill: false, interactive: false }).addTo(AG.capas.tri);
  // mientras se dibuja un polígono, los mojones se ven siempre (para engancharse a ellos)
  if (S.capaOn.amoj || DIB.activo) for (const m of S.datos.amoj || []) {
    if (m.lat == null || m.lon == null) continue;
    const sel = ab.tipo === "amoj" && ab.id === m.id;
    L.marker([m.lat, m.lon], { keyboard: false, zIndexOffset: -600, title: `${m.codigo || "Mojón"}${m.descripcion ? ": " + m.descripcion : ""}`,
      icon: L.divIcon({ className: `mk mk-mojon${sel ? " activo" : ""}`, html: svgMojon(sel ? 14 : 10), iconSize: [14, 14], iconAnchor: [7, 7] }) })
      .on("click", (ev) => tocarAgri(ev, () => abrirAgri("amoj", m.id), m)).addTo(AG.capas.amoj);
  }
}

// Área (m²) y perímetro (m) aproximados de una lista de vértices {lat, lon}
function medidasDe(v) {
  let per = 0, a = 0;
  if (v.length < 2) return { area: 0, perimetro: 0 };
  const lat0 = v.reduce((s, p) => s + p.lat, 0) / v.length, k = Math.cos(lat0 * Math.PI / 180);
  for (let i = 0; i < v.length; i++) {
    const p = v[i], q = v[(i + 1) % v.length];
    if (i < v.length - 1 || v.length > 2) per += distM(p, q);
    a += (p.lon * 111320 * k) * (q.lat * 110900) - (q.lon * 111320 * k) * (p.lat * 110900);
  }
  return { area: v.length >= 3 ? Math.abs(a / 2) : 0, perimetro: per };
}
const areaTxt = (m2) => (m2 >= 10000 ? `${numero(m2 / 10000, 2)} ha` : `${numero(m2, 0)} m²`);

function abrirAgri(tipo, id) {
  const lista = { amoj: S.datos.amoj, tri: S.datos.tri, padr: S.datos.padr }[tipo] || [];
  const x = lista.find((y) => y.id === id);
  if (!x) return;
  $("#admin").hidden = true;
  S.abierta = { tipo, id };
  const ficha = $("#ficha");
  ficha.hidden = false;
  let cuerpo, titulo, sub, centro, copiar;
  if (tipo === "amoj") {
    titulo = x.codigo || "Sin código"; sub = "Mojón (amojonamiento)";
    centro = [x.lat, x.lon];
    copiar = `${Number(x.lat).toFixed(6)}, ${Number(x.lon).toFixed(6)}`;
    cuerpo = `<dt>Descripción</dt><dd>${esc(x.descripcion) || "—"}</dd>
      <dt>Latitud</dt><dd>${Number(x.lat).toFixed(6)}</dd><dt>Longitud</dt><dd>${Number(x.lon).toFixed(6)}</dd>`;
  } else {
    const ll = anillosDe(x) || [[[]]];
    const v = ll[0][0].slice(0, -1).map(([lat, lon]) => ({ lat, lon }));
    const md = medidasDe(v);
    const b = L.latLngBounds(ll.flat(2));
    centro = [b.getCenter().lat, b.getCenter().lng];
    titulo = tipo === "padr" ? (x.padron ? "Padrón " + x.padron : "Padrón sin número") : x.codigo || "Sin código";
    sub = tipo === "padr" ? "Padrón" : normal(x.codigo) === "DC" ? "Triángulo usable" : "Triángulo";
    copiar = v.map((p) => `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`).join("\n");
    cuerpo = `<dt>Área</dt><dd>${areaTxt(x.area_m2 != null ? Number(x.area_m2) : md.area)}</dd>
      <dt>Perímetro</dt><dd>${numero(md.perimetro, 1)} m</dd>
      <dt>Vértices</dt><dd>${v.length}</dd>`;
  }
  ficha.innerHTML = `
    <div class="ficha-cabeza">
      ${barraCerrar("Volver al mapa")}
      <p class="codigo">${esc(titulo)}</p>
      <p class="tipo-obra">${sub}</p>
      <div class="atajos">
        ${atajo(`https://www.google.com/maps/dir/?api=1&destination=${centro[0]}%2C${centro[1]}&travelmode=driving`, "maps", "Maps")}
        ${atajo(`https://waze.com/ul?ll=${centro[0]},${centro[1]}&navigate=yes`, "waze", "Waze")}
        <button type="button" class="atajo" id="copiar-coord">${ICONO.copiar}<span>${tipo === "amoj" ? "Copiar" : "Vértices"}</span></button>
      </div>
    </div>
    <div class="ficha-bloque"><h2>Datos</h2><dl class="datos">${cuerpo}</dl>
      ${tipo === "amoj" ? "" : `<p class="nota" style="margin:8px 0 0">«Vértices» copia la latitud y longitud de cada vértice, uno por renglón.</p>`}</div>
    ${tipo === "amoj" ? "" : bloqueForma(TIPO_DE_FICHA[tipo], x, titulo)}
    ${bloqueBorrar(TIPO_DE_FICHA[tipo], x)}`;
  enlazarCerrar(ficha, cerrarFicha);
  enlazarBorrar(ficha, TIPO_DE_FICHA[tipo], x);
  if (tipo !== "amoj") enlazarForma(ficha, TIPO_DE_FICHA[tipo], x, titulo);
  $("#copiar-coord", ficha).onclick = async () => {
    try { await navigator.clipboard.writeText(copiar); aviso(tipo === "amoj" ? "Coordenadas copiadas: " + copiar : "Vértices copiados"); }
    catch (e) { aviso("No se pudo copiar. " + copiar.replace(/\n/g, " · "), true); }
  };
  pintar();
  // si el mapa está lejos (no se vería), se acerca al elemento; si no, en la PC se centra
  if (!agriDeCerca()) {
    const ll = tipo === "amoj" ? null : anillosDe(x);
    const b = ll ? L.latLngBounds(ll.flat(2)) : L.latLngBounds([centro, centro]);
    const tapa = movil.matches ? Math.min(ficha.offsetHeight, S.mapa.getSize().y * 0.55) : 0;
    S.mapa.fitBounds(b, { maxZoom: 18, paddingTopLeft: [60, 60], paddingBottomRight: [60, tapa + 30] });
  } else if (window.innerWidth > 760) S.mapa.panTo(centro);
}

// ------------------------------------------------------------ cambiar la forma de un polígono (con aprobación)
const cambioDe = (tipo, id) => (S.cambiosForma || []).find((c) => c.tipo === tipo && c.objeto_id === id);
function bloqueForma(tipo, x, nombre) {
  if (!editor()) return "";
  const c = cambioDe(tipo, x.id);
  let cuerpo;
  if (c && S.perfil?.admin) {
    cuerpo = `<p class="nota" style="margin:0 0 10px">${esc(c.pedido_nombre || "Alguien")} pidió cambiar la forma: queda con ${c.vertices.length} vértices${
      c.datos && (c.datos["CÓDIGO"] !== undefined || c.datos.PADRON !== undefined) ? ` y ${tipo === "padron" ? "número" : "código"} «${esc((tipo === "padron" ? c.datos.PADRON : c.datos["CÓDIGO"]) || "vacío")}»` : ""}.
      En el mapa, la forma propuesta se ve en naranja.</p>
      <div class="acciones"><button class="boton" type="button" data-forma="${c.id}" data-aprobar="0">Rechazar</button>
      <button class="boton boton-primario" type="button" data-forma="${c.id}" data-aprobar="1">Aprobar cambio</button></div>`;
  } else if (c && c.mia) {
    cuerpo = `<p class="nota" style="margin:0 0 10px">Pediste un cambio de forma. Queda así hasta que un administrador lo apruebe o lo rechace. En el mapa se ve en naranja.</p>
      <button class="boton" type="button" id="editar-forma">Corregir mi pedido</button>`;
  } else {
    cuerpo = `<button class="boton" type="button" id="editar-forma">Editar forma y datos</button>
      <p class="nota" style="margin:8px 0 0">Mover, agregar o sacar vértices y cambiar el ${tipo === "padron" ? "número de padrón" : "código"}.</p>`;
  }
  return `<div class="ficha-bloque"><h2>Forma</h2>${cuerpo}</div>`;
}
function enlazarForma(ficha, tipo, x, nombre) {
  const b = $("#editar-forma", ficha);
  if (b) b.onclick = () => {
    const c = cambioDe(tipo, x.id);
    // si había un pedido mío, se sigue desde la forma que pedí
    const anillo = c ? c.vertices.map(([lon, lat]) => [lat, lon]) : (anillosDe(x) || [[[]]])[0][0].slice(0, -1);
    const datos = tipo === "padron" ? { PADRON: x.padron ?? "" } : { "CÓDIGO": x.codigo ?? "" };
    if (c?.datos) Object.assign(datos, c.datos);
    cerrarFicha();
    abrirDibujo(tipo, anillo.map(([lat, lon]) => ({ lat, lon })), datos, { id: x.id, nombre });
  };
  ficha.querySelectorAll("[data-forma]").forEach((bt) => (bt.onclick = () => resolverCambioForma(Number(bt.dataset.forma), bt.dataset.aprobar === "1", nombre)));
}
async function resolverCambioForma(id, aprobar, nombre) {
  if (aprobar && !(await confirmar(`¿Aprobar el cambio de ${nombre}? Se cambia para todos (web, QGIS y QField); la forma anterior queda de respaldo por 30 días.`))) return;
  try {
    await S.api.resolverForma(id, aprobar);
    aviso(aprobar ? `${nombre}: cambio aprobado` : "Cambio rechazado");
    await cargar();
    await cargarSolicitudes();
    if (S.abierta && (S.abierta.tipo === "tri" || S.abierta.tipo === "padr")) abrirAgri(S.abierta.tipo, S.abierta.id);
  } catch (e) { aviso(e.message, true); }
}

function pintarUtilidadAgri() {
  if (S.agriFalta) return `<p class="nota" style="margin:2px 0 6px 26px">Amojonamiento, Triángulos y Padrones: todavía no se pueden leer desde la web. Hay que correr sql/parte15_agrimensura.sql en Neon.</p>`;
  const fila = (k, sim, nombre, n) => `<div class="nodo-capa"><span class="sim">${sim}</span>
      <label><input type="checkbox" data-agri="${k}" ${S.capaOn[k] ? "checked" : ""}> ${nombre}</label><span class="n">${n}</span></div>`;
  const algunaOn = S.capaOn.amoj || S.capaOn.tri || S.capaOn.padr;
  return `${fila("amoj", svgMojon(11), "Amojonamiento", S.datos.amoj.length)}
    ${fila("tri", svgTri(false), "Triángulos", S.datos.tri.length)}
    ${fila("padr", svgPadron(), "Padrones", S.datos.padr.length)}
    <p class="nota" style="margin:0 0 6px 26px">Como en QGIS, se ven solo de cerca (1:15.000). Triángulo rayado: usable (código DC).${algunaOn && !agriDeCerca() ? ` <button type="button" class="enlace" id="acercar-agri">Acercar para verlos</button>` : ""}</p>`;
}

// ------------------------------------------------------------ dibujar un polígono (Triángulos o Padrones)
// Cada toque en el mapa agrega un vértice. Cerca de un mojón (o de un vértice de otro polígono)
// se engancha a él; si no, queda como punto extra. Los vértices se arrastran para corregirlos.
const DIB = { activo: false, destino: "triangulo", v: [], datos: {}, tocado: false, grupo: null, editar: null, pasos: [] };
// antes de cada cambio se guarda cómo estaba, para «Deshacer»
function guardarPaso() { DIB.pasos.push(DIB.v.map((p) => ({ ...p }))); if (DIB.pasos.length > 60) DIB.pasos.shift(); }
const RADIO_ENGANCHE = 24; // píxeles

function candidatoMojon(m) { return { lat: m.lat, lon: m.lon, mojon: m.id, codigo: m.codigo || "" }; }
// el mojón o vértice existente más cercano a un punto de la pantalla, si está a menos de RADIO_ENGANCHE
function enganche(ll) {
  const p0 = S.mapa.latLngToContainerPoint(ll);
  let mejor = null, dmin = RADIO_ENGANCHE;
  const probar = (lat, lon, c) => {
    const d = p0.distanceTo(S.mapa.latLngToContainerPoint([lat, lon]));
    if (d < dmin) { dmin = d; mejor = c; }
  };
  for (const m of S.datos.amoj || []) if (m.lat != null) probar(m.lat, m.lon, candidatoMojon(m));
  // si no hay un mojón cerca, sirven los vértices de los triángulos y padrones que ya existen
  if (!mejor) for (const x of [...(S.datos.tri || []), ...(S.datos.padr || [])]) {
    for (const [lat, lon] of (anillosDe(x) || []).flat(2)) probar(lat, lon, { lat, lon, mojon: null, vertice: true });
  }
  return mejor;
}

// editar = { id, nombre } para cambiar la forma de un polígono que ya existe
function abrirDibujo(destino = "triangulo", verts = [], datos = {}, editar = null) {
  if (!editor()) return aviso("Solo un usuario con permiso de editor puede agregar polígonos.", true);
  if (MED.activo) terminarMedida();
  quitarMarcasPegar(); PG.lote = null;
  if (!$("#nuevo").hidden) cerrarNuevo();
  $("#ficha").hidden = true; $("#admin").hidden = true;
  Object.assign(DIB, { activo: true, destino, datos: { ...datos }, tocado: Object.keys(datos).length > 0, editar, pasos: [] });
  DIB.v = verts.map((p) => {
    const m = (S.datos.amoj || []).find((x) => distM(x, p) < 0.5);
    return m ? candidatoMojon(m) : { lat: p.lat, lon: p.lon, mojon: null };
  });
  DIB.original = DIB.v.map((p) => ({ ...p }));
  DIB.grupo = L.layerGroup().addTo(S.mapa);
  S.mapa.off("click", clickDibujo).on("click", clickDibujo);
  $("#mapa").classList.add("modo-nuevo");
  $("#nuevo").hidden = false;
  pintarDibujo();
  dibujarDibujo();
  pintar(false);
  if (DIB.v.length) encuadrar(L.latLngBounds(DIB.v.map((p) => [p.lat, p.lon])), 18);
}

function terminarDibujo() {
  DIB.activo = false;
  DIB.editar = null;
  DIB.grupo?.remove(); DIB.grupo = null;
  S.mapa.off("click", clickDibujo);
  $("#mapa").classList.remove("modo-nuevo");
  $("#nuevo").hidden = true;
  pintar(false);
}

function clickDibujo(ev) {
  if (DIB.mantenido) return; // el clic de soltar el dedo después de mantener apretado
  if (!MED.activo) agregarVertice(ev.latlng);
}
// índice donde insertar un punto para que quede en el lado del polígono más cercano
function ladoCercano(ll) {
  const p = S.mapa.latLngToContainerPoint(ll);
  let mejor = DIB.v.length, dmin = Infinity;
  DIB.v.forEach((a, i) => {
    const b = DIB.v[(i + 1) % DIB.v.length];
    const d = L.LineUtil.pointToSegmentDistance(p, S.mapa.latLngToContainerPoint([a.lat, a.lon]), S.mapa.latLngToContainerPoint([b.lat, b.lon]));
    if (d < dmin) { dmin = d; mejor = i + 1; }
  });
  return mejor;
}

function agregarVertice(ll, cand) {
  const c = cand || enganche(ll) || { lat: ll.lat, lon: ll.lng, mojon: null };
  const ult = DIB.v[DIB.v.length - 1];
  if (ult && distM(ult, c) < 0.05) return; // el mismo punto dos veces seguidas
  // tocar de nuevo el primer vértice cierra el polígono: no hace falta repetirlo
  if (DIB.v.length >= 3 && distM(DIB.v[0], c) < 0.05) return DIB.editar ? null : cerrarPoligono();
  guardarPaso();
  if (DIB.editar && DIB.v.length >= 3) DIB.v.splice(ladoCercano(L.latLng(c.lat, c.lon)), 0, c);
  else DIB.v.push(c);
  sugerirCodigo();
  dibujarDibujo();
  actualizarMedidas();
}

function cerrarPoligono() {
  aviso(`Polígono cerrado con ${DIB.v.length} vértices: completá los datos y guardá`);
  const f = $("#form-dibujo");
  (f?.padron || f?.codigo)?.focus({ preventScroll: true });
  $("#dib-guardar")?.scrollIntoView({ block: "nearest" });
}

// El código del triángulo: el que más se repite entre los mojones usados (si no se escribió otro)
function sugerirCodigo() {
  if (DIB.destino !== "triangulo" || DIB.tocado) return;
  const cuenta = {};
  for (const p of DIB.v) if (p.codigo) cuenta[p.codigo] = (cuenta[p.codigo] || 0) + 1;
  const mas = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0];
  if (mas) {
    DIB.datos["CÓDIGO"] = mas[0];
    const f = $("#form-dibujo");
    if (f?.codigo) f.codigo.value = mas[0];
  }
}

// Mantener apretado un vértice (unos 0,6 s sin moverlo) abre el menú para eliminarlo
let relojMantener = null;
const cancelarMantener = () => { clearTimeout(relojMantener); relojMantener = null; };
function mantenerApretado(mk, alMantener) {
  const el = mk.getElement();
  if (!el) return;
  let x0 = 0, y0 = 0;
  const empezar = (x, y) => {
    if (relojMantener) return; // touchstart y pointerdown llegan los dos
    x0 = x; y0 = y;
    relojMantener = setTimeout(() => {
      relojMantener = null; DIB.mantenido = true; navigator.vibrate?.(30); alMantener();
      // al soltar (donde sea) deja de contar el clic de soltar
      const soltar = () => setTimeout(() => (DIB.mantenido = false), 400);
      document.addEventListener("pointerup", soltar, { once: true, capture: true });
      document.addEventListener("touchend", soltar, { once: true, capture: true });
    }, 600);
  };
  const mover = (x, y) => { if (Math.hypot(x - x0, y - y0) > 8) cancelarMantener(); };
  el.addEventListener("pointerdown", (e) => empezar(e.clientX, e.clientY));
  el.addEventListener("pointermove", (e) => mover(e.clientX, e.clientY));
  el.addEventListener("touchstart", (e) => empezar(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
  el.addEventListener("touchmove", (e) => mover(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
  for (const t of ["pointerup", "pointercancel", "touchend", "touchcancel"]) el.addEventListener(t, cancelarMantener);
  el.addEventListener("contextmenu", (e) => e.preventDefault()); // que el celular no abra su propio menú
}
function menuVertice(i) {
  const p = DIB.v[i];
  if (!p) return;
  const div = document.createElement("div");
  div.className = "menu-vertice";
  div.innerHTML = `<b>Vértice ${i + 1}</b><button type="button" class="boton boton-chico boton-peligro">Eliminar punto</button>`;
  // closeOnClick: false porque al soltar el dedo llega un clic que lo cerraría enseguida
  const pop = L.popup({ closeButton: true, autoClose: true, closeOnClick: false, className: "popup-vertice", offset: [0, -8] })
    .setLatLng([p.lat, p.lon]).setContent(div).openOn(S.mapa);
  setTimeout(() => S.mapa.once("click", () => S.mapa.closePopup(pop)), 400);
  div.querySelector("button").onclick = () => {
    S.mapa.closePopup(pop);
    if (DIB.editar && DIB.v.length <= 3) return aviso("Un polígono necesita al menos 3 vértices: mové este en lugar de sacarlo.", true);
    guardarPaso();
    DIB.v.splice(i, 1);
    aviso(`Vértice ${i + 1} eliminado`);
    dibujarDibujo(); actualizarMedidas();
  };
}

function dibujarDibujo() {
  if (!DIB.grupo) return;
  DIB.grupo.clearLayers();
  const ll = DIB.v.map((p) => [p.lat, p.lon]);
  if (ll.length >= 3) L.polygon(ll, { color: "#6CC4D1", weight: 2.5, dashArray: "6 4", fillColor: "#6CC4D1", fillOpacity: 0.15, interactive: false }).addTo(DIB.grupo);
  else if (ll.length === 2) L.polyline(ll, { color: "#6CC4D1", weight: 2.5, dashArray: "6 4", interactive: false }).addTo(DIB.grupo);
  DIB.v.forEach((p, i) => {
    const cls = `vertice${p.mojon ? " en-mojon" : p.vertice ? " en-vertice" : ""}${i === 0 ? " primero" : ""}`;
    const mk = L.marker([p.lat, p.lon], { draggable: true, keyboard: false, zIndexOffset: 3000, autoPan: true,
      title: i === 0 && DIB.v.length >= 3 ? "Primer vértice: tocalo para cerrar" : p.mojon ? `Mojón ${p.codigo || ""}` : "Punto extra",
      icon: L.divIcon({ className: cls, html: `<span>${i + 1}</span>`, iconSize: [22, 22], iconAnchor: [11, 11] }) });
    // un toque no borra (era muy fácil equivocarse): dejándolo apretado aparece «Eliminar punto»
    mk.on("click", (ev) => {
      L.DomEvent.stopPropagation(ev);
      if (DIB.mantenido) return;
      if (i === 0 && DIB.v.length >= 3 && !DIB.editar) return cerrarPoligono();
    });
    mk.on("contextmenu", (ev) => { L.DomEvent.stopPropagation(ev); L.DomEvent.preventDefault(ev.originalEvent); menuVertice(i); });
    mk.on("add", () => mantenerApretado(mk, () => menuVertice(i)));
    mk.on("dragstart", () => { cancelarMantener(); guardarPaso(); });
    mk.on("drag", (ev) => {
      const q = ev.target.getLatLng();
      DIB.v[i] = { lat: q.lat, lon: q.lng, mojon: null };
      const otros = DIB.grupo.getLayers().find((c) => c instanceof L.Polygon || c instanceof L.Polyline);
      if (otros) otros.setLatLngs(DIB.v.map((x) => [x.lat, x.lon]));
    });
    mk.on("dragend", (ev) => {
      const q = ev.target.getLatLng();
      DIB.v[i] = enganche(q) || { lat: q.lat, lon: q.lng, mojon: null };
      sugerirCodigo(); dibujarDibujo(); actualizarMedidas();
    });
    mk.addTo(DIB.grupo);
  });
  // «+» en la mitad de cada lado: tocarlo agrega un vértice ahí; arrastrarlo, donde lo sueltes
  if (DIB.v.length >= 3 || (DIB.editar && DIB.v.length >= 2)) DIB.v.forEach((a, i) => {
    if (!DIB.editar && i === DIB.v.length - 1) return; // al dibujar, el último lado todavía no existe
    const b = DIB.v[(i + 1) % DIB.v.length];
    const medio = L.latLng((a.lat + b.lat) / 2, (a.lon + b.lon) / 2);
    const mk = L.marker(medio, { draggable: true, keyboard: false, zIndexOffset: 2900, title: "Agregar un vértice acá",
      icon: L.divIcon({ className: "vertice-medio", html: "<span>+</span>", iconSize: [18, 18], iconAnchor: [9, 9] }) });
    const insertar = (ll) => {
      guardarPaso();
      DIB.v.splice(i + 1, 0, enganche(ll) || { lat: ll.lat, lon: ll.lng, mojon: null });
      dibujarDibujo(); actualizarMedidas();
    };
    mk.on("click", (ev) => { L.DomEvent.stopPropagation(ev); insertar(medio); });
    mk.on("dragend", (ev) => insertar(ev.target.getLatLng()));
    mk.addTo(DIB.grupo);
  });
}

function actualizarMedidas() {
  const el = $("#dib-medidas");
  if (!el) return;
  const n = DIB.v.length, md = medidasDe(DIB.v), enMojon = DIB.v.filter((p) => p.mojon).length;
  el.innerHTML = n === 0 ? "Todavía no hay vértices: tocá el mapa."
    : `<b>${n} ${n === 1 ? "vértice" : "vértices"}</b>${enMojon ? ` (${enMojon} en mojones)` : ""}${n >= 3 ? ` · área ${areaTxt(md.area)} · perímetro ${numero(md.perimetro, 1)} m` : n === 2 ? ` · ${numero(md.perimetro, 1)} m` : ""}`;
  $("#dib-deshacer").disabled = !DIB.pasos.length;
  $("#dib-borrar").disabled = DIB.editar ? !DIB.pasos.length : n === 0;
  $("#dib-guardar").disabled = n < 3;
  $("#dib-zoom").hidden = agriDeCerca();
}

function listaCodigosAgri() {
  const cods = [...new Set(["DC", ...S.datos.amoj.map((m) => m.codigo), ...S.datos.tri.map((t) => t.codigo), ...S.datos.estructura.map((e) => e.codigo)]
    .filter(Boolean).map(String))].sort((a, b) => a.localeCompare(b, "es"));
  return `<datalist id="dl-cod-agri">${cods.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>`;
}

function pintarDibujo() {
  const caja = $("#nuevo"), tri = DIB.destino === "triangulo", ed = DIB.editar;
  caja.innerHTML = `
    <div class="ficha-cabeza">${barraCerrar("Volver al mapa")}<h2 class="admin-titulo">${ed ? `Editar ${esc(ed.nombre)}` : "Nuevo polígono"}</h2>
      <p class="nota" style="margin:0">${ed
        ? "Arrastrá un vértice para moverlo. Para eliminarlo, dejalo apretado un momento (en la computadora, clic derecho). Para agregar uno, tocá el + en la mitad de un lado (o arrastralo), o tocá el mapa cerca del lado. Cerca de un mojón, el vértice se engancha a él. Nada se guarda hasta que aceptes."
        : "Tocá el mapa para marcar cada vértice. Cerca de un mojón, el vértice se engancha a él (rojo); en otro lugar queda como punto extra (blanco). Arrastrá un vértice para moverlo; para eliminarlo, dejalo apretado un momento (en la computadora, clic derecho). Tocá el 1 para cerrar."}</p>
      ${ed ? "" : `<div class="botones-nuevo"><button class="boton boton-chico boton-pegar" type="button" id="dib-pegar" title="Pegar polígonos copiados en QGIS, o los vértices de un padrón copiados de Excel">Pegar desde QGIS o Excel</button></div>`}</div>
    <form class="form" id="form-dibujo" novalidate>
      ${ed ? "" : `<div class="ficha-bloque">
        <h2>Capa</h2>
        <div class="segmentado" role="radiogroup">
          <label><input type="radio" name="destino" value="triangulo" ${tri ? "checked" : ""}> Triángulos</label>
          <label><input type="radio" name="destino" value="padron" ${tri ? "" : "checked"}> Padrones</label>
        </div>
      </div>`}
      <div class="ficha-bloque">
        <h2>Vértices</h2>
        <p class="nota" id="dib-medidas" style="margin:0 0 8px"></p>
        <p class="nota" id="dib-zoom" hidden style="margin:0 0 8px">Acercate en el mapa para ver los mojones: se muestran desde 1:15.000. <button type="button" class="enlace" id="dib-acercar">Acercar</button></p>
        <div class="dos">
          <button class="boton" type="button" id="dib-deshacer">Deshacer</button>
          <button class="boton" type="button" id="dib-borrar">${ed ? "Volver a como estaba" : "Borrar todos"}</button>
        </div>
        <details class="dib-coords">
          <summary>Cargar vértices desde coordenadas (Excel)</summary>
          <textarea id="dib-texto" class="pegar-texto" rows="4" placeholder="Pegá X e Y (UTM) o latitud y longitud, un vértice por renglón"></textarea>
          <p class="error" id="dib-error-coord" hidden></p>
          <button class="boton boton-chico" type="button" id="dib-cargar">Cargar vértices</button>
        </details>
      </div>
      <div class="ficha-bloque">
        <h2>Datos</h2>
        ${tri ? `<label>Código<input name="codigo" list="dl-cod-agri" autocomplete="off" value="${esc(DIB.datos["CÓDIGO"] || "")}" placeholder="Se completa con el de los mojones; DC si es usable"></label>${listaCodigosAgri()}`
          : `<label>Número de padrón<input name="padron" inputmode="numeric" autocomplete="off" value="${esc(DIB.datos.PADRON || "")}"></label>`}
      </div>
      <div class="ficha-bloque acciones-nuevo">
        <p class="error" id="dib-error" hidden></p>
        <button class="boton" type="button" id="dib-cancelar">Cancelar</button>
        <button class="boton boton-primario" type="submit" id="dib-guardar">${ed ? "Guardar cambios" : `Guardar ${tri ? "triángulo" : "padrón"}`}</button>
      </div>
    </form>`;
  enlazarCerrar(caja, salirDibujo);
  const f = $("#form-dibujo");
  $("#dib-cancelar").onclick = salirDibujo;
  const dp = $("#dib-pegar");
  if (dp) dp.onclick = async () => {
    if (DIB.v.length >= 2 && !(await confirmar("¿Dejar el polígono que estás dibujando para pegar lo copiado?"))) return;
    pegarDesdePortapapeles(DIB.destino);
  };
  f.querySelectorAll("input[name=destino]").forEach((r) => (r.onchange = () => { DIB.destino = DIB.ultimoDestino = r.value; pintarDibujo(); }));
  if (f.codigo) f.codigo.oninput = () => { DIB.tocado = true; DIB.datos["CÓDIGO"] = f.codigo.value.trim(); };
  if (f.padron) f.padron.oninput = () => { DIB.datos.PADRON = f.padron.value.trim(); };
  $("#dib-deshacer").onclick = () => { if (DIB.pasos.length) DIB.v = DIB.pasos.pop(); dibujarDibujo(); actualizarMedidas(); };
  $("#dib-borrar").onclick = async () => {
    if (ed) { guardarPaso(); DIB.v = DIB.original.map((p) => ({ ...p })); dibujarDibujo(); actualizarMedidas(); return; }
    if ((await confirmar("¿Borrar todos los vértices dibujados?"))) { guardarPaso(); DIB.v = []; dibujarDibujo(); actualizarMedidas(); }
  };
  $("#dib-acercar").onclick = () => S.mapa.setZoom(ZOOM_AGRI);
  $("#dib-cargar").onclick = async () => {
    const pts = leerListaCoordenadas($("#dib-texto").value), err = $("#dib-error-coord");
    const sis = sistemaDe({ filas: pts.map((p) => ({ geo: p })) });
    const verts = pts.map((p) => aGrados(p, sis)).filter((p) => p && dentroDeUruguay(p.lat, p.lon));
    if (verts.length < 1) { err.textContent = "No encontré coordenadas en Uruguay en lo pegado."; err.hidden = false; return; }
    err.hidden = true;
    if (DIB.v.length && !(await confirmar(`¿Reemplazar los ${DIB.v.length} vértices dibujados por los ${verts.length} pegados?`))) return;
    guardarPaso();
    const nro = $("#dib-texto").value.match(/padr[oó]n\D{0,6}(\d{1,7})/i);
    if (nro && !tri) { DIB.datos.PADRON = nro[1]; f.padron.value = nro[1]; }
    DIB.v = verts.map((p) => { const m = (S.datos.amoj || []).find((x) => distM(x, p) < 0.5); return m ? candidatoMojon(m) : { ...p, mojon: null }; });
    sugerirCodigo(); dibujarDibujo(); actualizarMedidas();
    encuadrar(L.latLngBounds(DIB.v.map((p) => [p.lat, p.lon])), 18);
    $(".dib-coords").open = false;
  };
  f.onsubmit = guardarDibujo;
  actualizarMedidas();
}

async function salirDibujo() {
  const cambio = DIB.editar ? DIB.pasos.length > 0 : DIB.v.length >= 2;
  if (cambio && !(await confirmar(DIB.editar ? "¿Salir sin guardar los cambios?" : "¿Salir sin guardar el polígono dibujado?"))) return;
  const ed = DIB.editar;
  terminarDibujo();
  if (ed) abrirAgri(DIB.destino === "padron" ? "padr" : "tri", ed.id);
}

async function guardarDibujo(ev) {
  ev.preventDefault();
  const f = ev.target, err = $("#dib-error"), b = $("#dib-guardar");
  const mal = (t) => { err.textContent = t; err.hidden = false; };
  err.hidden = true;
  if (DIB.v.length < 3) return mal("Un polígono necesita al menos 3 vértices.");
  const datos = {};
  if (DIB.destino === "triangulo") { const c = f.codigo.value.trim(); if (c) datos["CÓDIGO"] = c; }
  else {
    const n = f.padron.value.trim();
    if (n && !/^\d{1,9}$/.test(n)) { f.padron.focus(); return mal("El número de padrón tiene que ser un número entero, sin puntos."); }
    if (n) datos.PADRON = n;
    if (n && S.datos.padr.some((p) => String(p.padron) === n && p.id !== DIB.editar?.id) && !(await confirmar(`Ya hay un padrón ${n}. ¿Lo guardo igual?`))) return;
    if (DIB.editar) datos.PADRON = n; // al editar, vacío borra el número
  }
  if (DIB.editar && DIB.destino === "triangulo") datos["CÓDIGO"] = f.codigo.value.trim();
  const destino = DIB.destino;
  if (DIB.editar) return aceptarEdicion(datos, b, mal);
  b.disabled = true; b.textContent = "Guardando…";
  try {
    const id = await S.api.crearPoligono(destino, DIB.v.map((p) => [p.lon, p.lat]), datos);
    aviso(destino === "padron" ? `Padrón ${datos.PADRON || ""} agregado` : `Triángulo ${datos["CÓDIGO"] || ""} agregado`);
    prenderCapaDestino(destino);
    DIB.v = [];
    terminarDibujo();
    await cargar();
    if (id) abrirAgri(destino === "padron" ? "padr" : "tri", Number(id));
  } catch (e) {
    mal(e.message);
    b.disabled = false; b.textContent = `Guardar ${destino === "triangulo" ? "triángulo" : "padrón"}`;
  }
}

// Guarda la forma nueva de un polígono existente, después de que la aceptes
async function aceptarEdicion(datos, b, mal) {
  const ed = DIB.editar, destino = DIB.destino, admin = !!S.perfil?.admin;
  const md = medidasDe(DIB.v);
  if (!(await confirmar(`¿Aceptar los cambios de ${ed.nombre}? Queda con ${DIB.v.length} vértices y ${areaTxt(md.area)}. Se cambia para todos (web, QGIS y QField)${admin ? "" : "; queda anotado en el historial"}.`))) return;
  const texto = b.textContent;
  b.disabled = true; b.textContent = "Guardando…";
  try {
    const r = await S.api.editarPoligono(destino, ed.id, DIB.v.map((p) => [p.lon, p.lat]), datos);
    aviso(r === "PEDIDO" ? "Cambio enviado: queda pendiente hasta que lo apruebe un administrador" : `${ed.nombre}: cambios guardados`);
    terminarDibujo();
    await cargar();
    await cargarSolicitudes();
    abrirAgri(destino === "padron" ? "padr" : "tri", ed.id);
  } catch (e) {
    mal(e.message);
    b.disabled = false; b.textContent = texto;
  }
}

// ------------------------------------------------------------ relevamiento (como en QGIS: círculo blanco chico con el código)
const svgRelev = (px = 9) => svgForma("circulo", "#ffffff", "#000000", px, 1);
// Como en QGIS, la capa solo se dibuja de cerca (escala 1:20.000 o más cerca, que en el mapa es el zoom 15).
const ZOOM_RELEV = 15;
const relevDeCerca = () => S.mapa && S.mapa.getZoom() >= ZOOM_RELEV;
function relevFiltrados() {
  const t = normal(S.f.texto);
  return S.datos.relev.filter((r) => !t || [r.codigo, r.descripcion].some((v) => normal(v).includes(t)));
}
function iconoRelev(r) {
  const activo = S.abierta && S.abierta.tipo === "relev" && S.abierta.id === r.id;
  return L.divIcon({ className: `mk mk-relev${activo ? " activo" : ""}`,
    html: `${svgRelev()}<span style="left:12px">${esc(r.codigo || "")}</span>`, iconSize: [9, 9], iconAnchor: [4.5, 4.5] });
}
const numero = (v, dec) => (v == null || v === "" || isNaN(Number(v)) ? "—"
  : Number(v).toLocaleString("es-UY", { minimumFractionDigits: dec, maximumFractionDigits: dec }));

function abrirRelev(id) {
  const r = S.datos.relev.find((x) => x.id === id);
  if (!r) return;
  $("#admin").hidden = true;
  S.abierta = { tipo: "relev", id };
  const ficha = $("#ficha");
  ficha.hidden = false;
  const coord = `${Number(r.lat).toFixed(6)}, ${Number(r.lon).toFixed(6)}`;
  ficha.innerHTML = `
    <div class="ficha-cabeza">
      ${barraCerrar("Volver al mapa")}
      <p class="codigo">${esc(r.codigo || "Sin código")}</p>
      <p class="tipo-obra">Punto de relevamiento</p>
      <div class="atajos">
        ${atajo(`https://www.google.com/maps/dir/?api=1&destination=${r.lat}%2C${r.lon}&travelmode=driving`, "maps", "Maps")}
        ${atajo(`https://waze.com/ul?ll=${r.lat},${r.lon}&navigate=yes`, "waze", "Waze")}
        <button type="button" class="atajo" id="copiar-coord">${ICONO.copiar}<span>Copiar</span></button>
      </div>
    </div>
    <div class="ficha-bloque">
      <h2>Datos</h2>
      <dl class="datos">
        <dt>Descripción</dt><dd>${esc(r.descripcion) || "—"}</dd>
        <dt>Latitud</dt><dd>${Number(r.lat).toFixed(6)}</dd>
        <dt>Longitud</dt><dd>${Number(r.lon).toFixed(6)}</dd>
        <dt>Z</dt><dd>${r.z == null || r.z === "" ? "—" : numero(r.z, 2) + " m"}</dd>
      </dl>
    </div>
    ${bloqueBorrar("relevamiento", r)}`;
  enlazarCerrar(ficha, cerrarFicha);
  enlazarBorrar(ficha, "relevamiento", r);
  $("#copiar-coord", ficha).onclick = async () => {
    try { await navigator.clipboard.writeText(coord); aviso("Coordenadas copiadas: " + coord); }
    catch (e) { aviso("No se pudo copiar. Coordenadas: " + coord, true); }
  };
  pintar();
  const m = S.marcadores.get(`relev:${id}`);
  if (m && window.innerWidth > 760) S.mapa.panTo(m.getLatLng());
}

// ------------------------------------------------------------ mi ubicación
function agregarBotonUbicacion() {
  let punto = null, radio = null, buscando = false;
  const Ctrl = L.Control.extend({
    options: { position: "topright" },
    onAdd() {
      const div = L.DomUtil.create("div", "leaflet-bar ctrl-ubicacion");
      const a = L.DomUtil.create("a", "", div);
      a.href = "#"; a.role = "button"; a.title = "Ir a mi ubicación"; a.setAttribute("aria-label", "Ir a mi ubicación");
      a.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.on(a, "click", (ev) => {
        L.DomEvent.preventDefault(ev);
        if (!navigator.geolocation) return aviso("Este navegador no permite obtener la ubicación.", true);
        if (buscando) return;
        buscando = true; div.classList.add("buscando");
        navigator.geolocation.getCurrentPosition((pos) => {
          buscando = false; div.classList.remove("buscando");
          const ll = [pos.coords.latitude, pos.coords.longitude], prec = pos.coords.accuracy;
          if (!punto) {
            radio = L.circle(ll, { radius: prec, color: "#4A90E2", weight: 1, fillColor: "#4A90E2", fillOpacity: 0.12, interactive: false }).addTo(S.mapa);
            punto = L.circleMarker(ll, { radius: 7, color: "#fff", weight: 2.5, fillColor: "#2F80ED", fillOpacity: 1 })
              .bindTooltip("Estás acá").addTo(S.mapa);
          } else { punto.setLatLng(ll); radio.setLatLng(ll).setRadius(prec); }
          S.mapa.setView(ll, Math.max(S.mapa.getZoom(), 17));
          if (movil.matches && !$("#nuevo").hidden) S.mapa.panBy([0, $("#nuevo").offsetHeight / 2], { animate: false });
        }, (err) => {
          buscando = false; div.classList.remove("buscando");
          aviso(err.code === 1 ? "No diste permiso para ver tu ubicación. Activalo en los permisos del navegador para este sitio."
            : "No se pudo obtener tu ubicación. Revisá que el GPS esté prendido.", true);
        }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
      });
      return div;
    },
  });
  new Ctrl().addTo(S.mapa);
}

// ------------------------------------------------------------ medir distancias (como la regla de QField)
const MED = { activo: false, puntos: [], grupo: null, guia: null, caja: null, boton: null, cursor: null };

// Distancia sobre el elipsoide WGS 84 (Vincenty), igual que mide QGIS.
function distancia(a, b) {
  const A = 6378137, F = 1 / 298.257223563, B = A * (1 - F), rad = Math.PI / 180;
  const L0 = (b.lng - a.lng) * rad;
  const U1 = Math.atan((1 - F) * Math.tan(a.lat * rad)), U2 = Math.atan((1 - F) * Math.tan(b.lat * rad));
  const sU1 = Math.sin(U1), cU1 = Math.cos(U1), sU2 = Math.sin(U2), cU2 = Math.cos(U2);
  let l = L0, lp, it = 0, sS, cS, sg, c2A, c2Sm;
  do {
    const sl = Math.sin(l), cl = Math.cos(l);
    sS = Math.sqrt((cU2 * sl) ** 2 + (cU1 * sU2 - sU1 * cU2 * cl) ** 2);
    if (sS === 0) return 0;
    cS = sU1 * sU2 + cU1 * cU2 * cl;
    sg = Math.atan2(sS, cS);
    const sA = (cU1 * cU2 * sl) / sS;
    c2A = 1 - sA * sA;
    c2Sm = c2A ? cS - (2 * sU1 * sU2) / c2A : 0;
    const C = (F / 16) * c2A * (4 + F * (4 - 3 * c2A));
    lp = l;
    l = L0 + (1 - C) * F * sA * (sg + C * sS * (c2Sm + C * cS * (-1 + 2 * c2Sm * c2Sm)));
  } while (Math.abs(l - lp) > 1e-12 && ++it < 200);
  if (it >= 200) return L.latLng(a).distanceTo(b);
  const u2 = (c2A * (A * A - B * B)) / (B * B);
  const kA = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const kB = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dS = kB * sS * (c2Sm + (kB / 4) * (cS * (-1 + 2 * c2Sm * c2Sm) - (kB / 6) * c2Sm * (-3 + 4 * sS * sS) * (-3 + 4 * c2Sm * c2Sm)));
  return B * kA * (sg - dS);
}
const metros = (m) => (m < 1000
  ? `${m.toLocaleString("es-UY", { maximumFractionDigits: m < 100 ? 2 : 1 })} m`
  : `${(m / 1000).toLocaleString("es-UY", { maximumFractionDigits: m < 10000 ? 3 : 2 })} km`);

const ICONO_REGLA = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3.2 15.6 15.6 3.2l5.2 5.2L8.4 20.8z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 11.8l1.8 1.8M9.6 9.2l2.6 2.6M12.2 6.6l1.8 1.8M14.8 4l2.6 2.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

// ------------------------------------------------------------ exportar a DXF (como Proyecto > Importar/Exportar > DXF en QGIS)
// De cerca (desde 1:20.000) se puede bajar lo que se ve en pantalla, en SIRGAS 2000 / UTM 21 S
// (EPSG 31981, en metros, las mismas coordenadas que QGIS), una capa de CAD por capa del mapa.
function gradosAUtm(lat, lon, zona = 21) {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const p = lat * Math.PI / 180, l = lon * Math.PI / 180, l0 = (zona * 6 - 183) * Math.PI / 180;
  const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p);
  const N = a / Math.sqrt(1 - e2 * s * s), T = t * t, C = ep2 * c * c, A = c * (l - l0);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - (35 * e2 ** 3 / 3072) * Math.sin(6 * p));
  const x = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
  const y = k0 * (M + N * t * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720)) + 10000000;
  return [x, y];
}
const ZOOM_DXF = ZOOM_RELEV; // 1:20.000 o más cerca
// capas de CAD: nombre, color (índice de AutoCAD) y qué juntar de lo que se ve
const DXF_CAPAS = [
  { id: "estructuras", nombre: "ESTRUCTURAS", color: 1, titulo: "Estructuras" },
  { id: "obras", nombre: "OBRAS", color: 4, titulo: "Obras" },
  { id: "relev", nombre: "RELEVAMIENTO", color: 7, titulo: "Relevamiento (con su Z)" },
  { id: "amoj", nombre: "AMOJONAMIENTO", color: 1, titulo: "Amojonamiento" },
  { id: "tri", nombre: "TRIANGULOS", color: 3, titulo: "Triángulos" },
  { id: "padr", nombre: "PADRONES", color: 7, titulo: "Padrones" },
];

// Lo que se ve en la pantalla, por capa
function elementosEnVista() {
  const b = S.mapa.getBounds().pad(0.02);
  const dentro = (lat, lon) => lat != null && b.contains([lat, lon]);
  const vis = S.ultimosVisibles || [];
  const r = {
    estructuras: vis.filter((x) => x.tipo === "estructura" && dentro(x.o.lat, x.o.lon)).map((x) => x.o),
    obras: vis.filter((x) => x.tipo === "obra" && dentro(x.o.lat, x.o.lon)).map((x) => x.o),
    relev: S.datos.relev.filter((o) => dentro(o.lat, o.lon)),
    amoj: S.datos.amoj.filter((o) => dentro(o.lat, o.lon)),
    tri: S.datos.tri.filter((o) => { const ll = anillosDe(o); return ll && b.intersects(L.latLngBounds(ll.flat(2))); }),
    padr: S.datos.padr.filter((o) => { const ll = anillosDe(o); return ll && b.intersects(L.latLngBounds(ll.flat(2))); }),
  };
  // sin repetir la misma estructura (puede estar en dos capas del árbol)
  r.estructuras = [...new Map(r.estructuras.map((o) => [o.id, o])).values()];
  return r;
}
const prendidaEnMapa = (id) => (id === "estructuras" ? CAPAS.some((c) => c.tipo === "estructura" && S.capaOn[c.id])
  : id === "obras" ? !!S.capaOn.obras : !!S.capaOn[id]);

function armarDxf(sel, alturaTexto) {
  const out = [];
  const g = (codigo, valor) => out.push(String(codigo), String(valor));
  const n = (v) => (Math.round(v * 1000) / 1000).toFixed(3);
  const capas = DXF_CAPAS.filter((c) => sel[c.id]?.length);
  const nombresCapa = capas.flatMap((c) => [c.nombre, c.nombre + "_TEXTO"]);
  let xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
  const ent = [];
  const e = (...pares) => ent.push(pares);
  const caja = ([x, y]) => { xmin = Math.min(xmin, x); ymin = Math.min(ymin, y); xmax = Math.max(xmax, x); ymax = Math.max(ymax, y); };
  const punto = (capa, lat, lon, z = 0) => { const p = gradosAUtm(lat, lon); caja(p); e([0, "POINT"], [8, capa], [10, n(p[0])], [20, n(p[1])], [30, n(z)]); return p; };
  const texto = (capa, p, t, dx = 0) => {
    if (t == null || t === "") return;
    e([0, "TEXT"], [8, capa + "_TEXTO"], [10, n(p[0] + dx)], [20, n(p[1])], [30, "0.000"], [40, n(alturaTexto)], [1, String(t)]);
  };
  const poligono = (capa, anillo) => {
    const pts = anillo.map(([lat, lon]) => gradosAUtm(lat, lon));
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
    pts.forEach(caja);
    e([0, "POLYLINE"], [8, capa], [66, 1], [10, "0.000"], [20, "0.000"], [30, "0.000"], [70, 1]);
    for (const p of pts) e([0, "VERTEX"], [8, capa], [10, n(p[0])], [20, n(p[1])], [30, "0.000"]);
    e([0, "SEQEND"], [8, capa]);
    return pts;
  };
  const centro = (pts) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  for (const o of sel.estructuras || []) texto("ESTRUCTURAS", punto("ESTRUCTURAS", o.lat, o.lon), o.codigo, alturaTexto * 0.6);
  for (const o of sel.obras || []) texto("OBRAS", punto("OBRAS", o.lat, o.lon), o.codigo, alturaTexto * 0.6);
  for (const o of sel.relev || []) {
    const z = o.z == null || o.z === "" ? 0 : Number(o.z);
    texto("RELEVAMIENTO", punto("RELEVAMIENTO", o.lat, o.lon, isNaN(z) ? 0 : z), o.codigo, alturaTexto * 0.6);
  }
  for (const o of sel.amoj || []) texto("AMOJONAMIENTO", punto("AMOJONAMIENTO", o.lat, o.lon), o.codigo, alturaTexto * 0.6);
  for (const o of sel.tri || []) for (const pol of anillosDe(o)) { const pts = poligono("TRIANGULOS", pol[0]); texto("TRIANGULOS", centro(pts), o.codigo); }
  for (const o of sel.padr || []) for (const pol of anillosDe(o)) { const pts = poligono("PADRONES", pol[0]); texto("PADRONES", centro(pts), o.padron); }

  // DXF R12 (AC1009): lo abren AutoCAD, QGIS, LibreCAD y casi cualquier programa de CAD
  g(0, "SECTION"); g(2, "HEADER");
  g(9, "$ACADVER"); g(1, "AC1009");
  g(9, "$DWGCODEPAGE"); g(3, "ANSI_1252");
  g(9, "$INSBASE"); g(10, "0.0"); g(20, "0.0"); g(30, "0.0");
  g(9, "$EXTMIN"); g(10, n(xmin)); g(20, n(ymin)); g(30, "0.0");
  g(9, "$EXTMAX"); g(10, n(xmax)); g(20, n(ymax)); g(30, "0.0");
  g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES");
  g(0, "TABLE"); g(2, "LTYPE"); g(70, 1);
  g(0, "LTYPE"); g(2, "CONTINUOUS"); g(70, 0); g(3, "Solid line"); g(72, 65); g(73, 0); g(40, "0.0");
  g(0, "ENDTAB");
  g(0, "TABLE"); g(2, "LAYER"); g(70, nombresCapa.length + 1);
  g(0, "LAYER"); g(2, "0"); g(70, 0); g(62, 7); g(6, "CONTINUOUS");
  for (const c of capas) for (const nom of [c.nombre, c.nombre + "_TEXTO"]) { g(0, "LAYER"); g(2, nom); g(70, 0); g(62, c.color); g(6, "CONTINUOUS"); }
  g(0, "ENDTAB");
  g(0, "TABLE"); g(2, "STYLE"); g(70, 1);
  g(0, "STYLE"); g(2, "STANDARD"); g(70, 0); g(40, "0.0"); g(41, "1.0"); g(50, "0.0"); g(71, 0); g(42, n(alturaTexto)); g(3, "txt"); g(4, "");
  g(0, "ENDTAB");
  g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  for (const pares of ent) for (const [c, v] of pares) g(c, v);
  g(0, "ENDSEC"); g(0, "EOF");
  return out.join("\r\n") + "\r\n";
}
// El DXF R12 va en Windows-1252 (tildes y eñes bien en AutoCAD); lo que no entra, con "?"
function aWindows1252(txt) {
  const extra = { "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c,
    "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f };
  const b = new Uint8Array(txt.length);
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i], c = txt.charCodeAt(i);
    b[i] = c < 0x80 || (c >= 0xa0 && c <= 0xff) ? c : extra[ch] ?? 0x3f;
  }
  return b;
}

function abrirDxf() {
  if (S.mapa.getZoom() < ZOOM_DXF) return aviso("Acercate en el mapa (1:20.000 o más cerca) para exportar a DXF.", true);
  document.querySelector(".modal-fondo")?.remove();
  const ev = elementosEnVista();
  const escala = Math.round(S.mapa.distance(S.mapa.containerPointToLatLng([0, 0]), S.mapa.containerPointToLatLng([100, 0])) / 100 / 0.000265);
  const filas = DXF_CAPAS.map((c) => `<label class="check"><input type="checkbox" name="${c.id}" ${ev[c.id].length && prendidaEnMapa(c.id) ? "checked" : ""} ${ev[c.id].length ? "" : "disabled"}>
      ${c.titulo} <span class="nota">(${ev[c.id].length})</span></label>`).join("");
  const fondo = document.createElement("div");
  fondo.className = "modal-fondo";
  fondo.innerHTML = `<form class="modal form" novalidate role="dialog" aria-modal="true" aria-labelledby="titulo-dxf">
      <h2 id="titulo-dxf">Exportar a DXF</h2>
      <p class="nota">Lo que se ve en la pantalla (escala 1:${numero(escala, 0)}), en SIRGAS 2000 / UTM 21 S (EPSG 31981), en metros: las mismas coordenadas que en QGIS. Cada capa del mapa va en su capa de CAD, con los códigos como texto en otra capa aparte.</p>
      <div class="dxf-capas">${filas}</div>
      <label>Altura de los textos (m)<input name="altura" inputmode="decimal" value="${numero(Math.min(20, Math.max(0.5, escala * 0.0018)), 1)}"></label>
      <p class="error" hidden></p>
      <div class="dos">
        <button class="boton" type="button" data-cerrar>Cancelar</button>
        <button class="boton boton-primario" type="submit">Descargar DXF</button>
      </div>
    </form>`;
  document.body.append(fondo);
  const f = fondo.querySelector("form"), err = f.querySelector(".error");
  const cerrar = () => fondo.remove();
  f.querySelector("[data-cerrar]").onclick = cerrar;
  fondo.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrar(); });
  f.querySelector("input[type=checkbox]:not(:disabled)")?.focus();
  f.onsubmit = (e) => {
    e.preventDefault();
    const sel = {};
    for (const c of DXF_CAPAS) if (f[c.id].checked) sel[c.id] = ev[c.id];
    if (!Object.keys(sel).length) { err.textContent = "Elegí al menos una capa."; err.hidden = false; return; }
    const alt = Number(String(f.altura.value).replace(",", "."));
    if (!(alt > 0 && alt < 1000)) { err.textContent = "La altura de los textos tiene que ser un número de metros, por ejemplo 2,5."; err.hidden = false; return; }
    // el nombre del archivo lleva el código de la estructura más cercana al centro
    const c = S.mapa.getCenter();
    const cerca = [...(ev.estructuras || []), ...(ev.obras || [])].sort((a, b) => c.distanceTo([a.lat, a.lon]) - c.distanceTo([b.lat, b.lon]))[0];
    const nombre = `obras-oici-${cerca ? String(cerca.codigo).replace(/[^\w-]+/g, "") + "-" : ""}${hoy()}.dxf`;
    const blob = new Blob([aWindows1252(armarDxf(sel, alt))], { type: "application/dxf" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = nombre;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    aviso("DXF listo: se descargó " + nombre);
    cerrar();
  };
}
// Botón DXF en la barra de arriba: aparece solo de cerca (1:20.000 o más), como antes
function agregarBotonDxf() {
  const bt = $("#boton-dxf");
  bt.onclick = abrirDxf;
  const ver = () => { bt.hidden = S.mapa.getZoom() < ZOOM_DXF || !$("#tabla").hidden && !document.body.classList.contains("tabla-lado"); };
  S.mapa.on("zoomend", ver); ver();
  S.verBotonDxf = ver;
}

// Ver todo: aleja el mapa hasta que entra todo lo que está cargado y prendido
function verTodo() {
  const pts = (S.ultimosVisibles || []).filter((x) => x.o.lat != null).map((x) => [x.o.lat, x.o.lon]);
  if (S.capaOn.relev) pts.push(...S.datos.relev.filter((r) => r.lat != null).map((r) => [r.lat, r.lon]));
  if (S.capaOn.amoj) pts.push(...S.datos.amoj.filter((m) => m.lat != null).map((m) => [m.lat, m.lon]));
  for (const [k, lista] of [["tri", S.datos.tri], ["padr", S.datos.padr]]) {
    if (S.capaOn[k]) for (const x of lista) { const ll = anillosDe(x); if (ll) pts.push(...ll.flat(2)); }
  }
  const dentro = pts.filter(([la, lo]) => dentroDeUruguay(la, lo));
  if (!dentro.length) return S.mapa.fitBounds([[-35.0, -58.5], [-30.1, -53.1]]);
  S.mapa.fitBounds(dentro, { padding: [40, 40], maxZoom: 15 });
}
function agregarBotonVerTodo() {
  const Ctrl = L.Control.extend({
    options: { position: "topright" },
    onAdd() {
      const div = L.DomUtil.create("div", "leaflet-bar ctrl-todo");
      const a = L.DomUtil.create("a", "", div);
      a.href = "#"; a.role = "button"; a.title = "Ver todo lo cargado"; a.setAttribute("aria-label", "Ver todo lo cargado");
      a.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><rect x="9" y="9" width="6" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.on(a, "click", (ev) => { L.DomEvent.preventDefault(ev); verTodo(); });
      return div;
    },
  });
  new Ctrl().addTo(S.mapa);
}

function agregarBotonMedir() {
  const Ctrl = L.Control.extend({
    options: { position: "topright" },
    onAdd() {
      const div = L.DomUtil.create("div", "leaflet-bar ctrl-medir");
      const a = L.DomUtil.create("a", "", div);
      a.href = "#"; a.role = "button"; a.title = "Medir distancias"; a.setAttribute("aria-label", "Medir distancias");
      a.innerHTML = ICONO_REGLA;
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.on(a, "click", (ev) => { L.DomEvent.preventDefault(ev); MED.activo ? terminarMedida() : empezarMedida(); });
      MED.boton = div;
      return div;
    },
  });
  new Ctrl().addTo(S.mapa);
  MED.grupo = L.layerGroup().addTo(S.mapa);
}

function empezarMedida() {
  if (!$("#nuevo").hidden) cerrarNuevo();
  MED.activo = true; MED.puntos = []; MED.cursor = null;
  MED.boton.classList.add("activo");
  $("#mapa").classList.add("modo-medir");
  const caja = document.createElement("div");
  caja.className = "medida";
  caja.setAttribute("role", "status");
  caja.innerHTML = `<div class="medida-cifras"><b id="med-total">0 m</b><span id="med-detalle"></span></div>
    <div class="medida-botones">
      <button type="button" class="boton boton-chico" id="med-deshacer">Deshacer</button>
      <button type="button" class="boton boton-chico" id="med-borrar">Borrar</button>
      <button type="button" class="cerrar" id="med-cerrar" aria-label="Terminar de medir" title="Terminar de medir">${ICO_CERRAR}</button>
    </div>`;
  $(".mapa-zona").appendChild(caja);
  MED.caja = caja;
  $("#med-deshacer").onclick = () => { MED.puntos.pop(); dibujarMedida(); };
  $("#med-borrar").onclick = () => { MED.puntos = []; dibujarMedida(); };
  $("#med-cerrar").onclick = terminarMedida;
  S.mapa.on("click", clickMedida).on("mousemove", moverMedida).on("mouseout", salirMedida);
  document.addEventListener("keydown", teclaMedida);
  dibujarMedida();
}

function terminarMedida() {
  MED.activo = false; MED.puntos = []; MED.cursor = null;
  MED.grupo.clearLayers();
  MED.caja?.remove(); MED.caja = null;
  MED.boton.classList.remove("activo");
  $("#mapa").classList.remove("modo-medir");
  S.mapa.off("click", clickMedida).off("mousemove", moverMedida).off("mouseout", salirMedida);
  document.removeEventListener("keydown", teclaMedida);
}

function clickMedida(ev) { agregarMedida(ev.latlng); }
function agregarMedida(ll) { MED.puntos.push(L.latLng(ll.lat, ll.lng)); dibujarMedida(); }
function moverMedida(ev) { if (MED.puntos.length) { MED.cursor = ev.latlng; dibujarMedida(); } }
function salirMedida() { if (MED.cursor) { MED.cursor = null; dibujarMedida(); } }
function teclaMedida(ev) {
  if (ev.target.closest("input, textarea, select")) return;
  if (ev.key === "Escape") terminarMedida();
  else if (ev.key === "Backspace" || (ev.key === "z" && (ev.ctrlKey || ev.metaKey))) { ev.preventDefault(); MED.puntos.pop(); dibujarMedida(); }
}

function dibujarMedida() {
  const g = MED.grupo, p = MED.puntos;
  g.clearLayers();
  const linea = (pts, extra = {}) => {
    L.polyline(pts, { color: "#1a1a1a", weight: 6, opacity: 0.55, interactive: false, ...extra }).addTo(g);
    L.polyline(pts, { color: "#FFC53D", weight: 3, interactive: false, ...extra }).addTo(g);
  };
  if (p.length > 1) linea(p);
  if (p.length && MED.cursor) linea([p[p.length - 1], MED.cursor], { dashArray: "6 6" });
  let total = 0;
  p.forEach((q, i) => {
    if (i) {
      const d = distancia(p[i - 1], q);
      total += d;
      const medio = L.latLng((p[i - 1].lat + q.lat) / 2, (p[i - 1].lng + q.lng) / 2);
      L.marker(medio, { interactive: false, keyboard: false,
        icon: L.divIcon({ className: "med-eti", html: `<span>${metros(d)}</span>`, iconSize: [0, 0] }) }).addTo(g);
    }
    L.circleMarker(q, { radius: i ? 4.5 : 5.5, color: "#1a1a1a", weight: 2, fillColor: i ? "#ffffff" : "#FFC53D", fillOpacity: 1, interactive: false }).addTo(g);
  });
  if (!MED.caja) return;
  const extra = p.length && MED.cursor ? distancia(p[p.length - 1], MED.cursor) : 0;
  $("#med-total").textContent = metros(total + extra);
  $("#med-detalle").textContent = !p.length ? "Tocá el mapa para marcar el primer punto"
    : p.length === 1 && !extra ? "Tocá el siguiente punto"
    : extra ? `hasta el cursor, ${metros(extra)} el último tramo`
    : `${p.length - 1} tramo${p.length > 2 ? "s" : ""}, el último ${metros(distancia(p[p.length - 2], p[p.length - 1]))}`;
  $("#med-deshacer").disabled = !p.length;
  $("#med-borrar").disabled = !p.length;
}

iniciar();

// ------------------------------------------------------------ mediciones de campo (verticalidad, tensión de riendas)
// Pantalla completa para cargar en el lugar las lecturas y ver al instante si cumple.
// - Cada medición se guarda en Neon (tabla «mediciones», sql/parte25), vinculada a la estructura; mientras se
//   carga queda como borrador en el dispositivo y, sin señal, se sube sola después.
// - Los perfiles (sql/parte26) son los modelos de estructura (marca y altura): qué planilla usa y sus datos
//   (tramos, niveles, riendas). Se crean y se cambian desde la web. Cada medición copia los datos del perfil y
//   después se ajustan los del sitio; la próxima medición de esa estructura arranca con los de la anterior.
const MED_TIPO = {
  verticalidad_monopolo: { titulo: "Verticalidad", estructura: "monopolo" },
  verticalidad_mastil: { titulo: "Verticalidad", estructura: "mastil" },
  tension_riendas: { titulo: "Tensiones", estructura: "mastil" },
};
// lugares que tiene cada planilla (si un perfil tiene más, el Excel muestra solo estos)
// nombres sugeridos para los niveles del mástil (se puede escribir otro)
const NOMBRES_NIVEL = ["Rienda", "Empalme", "Antirrotor", "Base", "Tope"];
// opciones de nombre: las fijas más las que se escribieron en cualquier perfil o en esta tabla
const nombresNivel = (filas = []) => {
  const vistos = new Map(NOMBRES_NIVEL.map((x) => [x.toLowerCase(), x]));
  for (const n of [...(MD.perfiles || []).flatMap((p) => p.datos?.niveles || []), ...filas]) {
    const t = String(n?.nombre || "").trim();
    if (t && !vistos.has(t.toLowerCase())) vistos.set(t.toLowerCase(), t);
  }
  return [...vistos.values()];
};
// al terminar de escribir un nombre nuevo, queda en la lista para las otras filas
function sumarNombreNivel(inp) {
  const t = inp.value.trim(), dl = document.getElementById("lista-niveles");
  if (!t || !dl || [...dl.options].some((o) => o.value.toLowerCase() === t.toLowerCase())) return;
  dl.append(Object.assign(document.createElement("option"), { value: t }));
}
// A (ancho de cara) es el mismo en todos los niveles: se carga una vez
const campoA = (niveles, dis) => `<label>A, ancho de la cara (cm), igual para todos los niveles<input data-a-todos inputmode="decimal" value="${esc(niveles.find((n) => n.A !== "" && n.A != null)?.A ?? "")}" ${dis}></label>`;
const COLS_NIVELES = [["nombre", "Nombre", "lista"], ["altura", "Altura (m)"]];
const MAX_FILAS = { monopolo: 20, mastil: 30, riendas: 30 };   // mástil: la planilla se arma con las filas que haya
const LADOS = ["lado1", "lado2"];
const CLAVE_BORRADORES = "obras-oici-mediciones-v1" + (DEMO ? "-demo" : "");
const CLAVE_PERFILES = "obras-oici-perfiles-v1" + (DEMO ? "-demo" : "");
const MD = { m: null, o: null, pestana: "", tramo: 0, lista: [], perfiles: null, perfilesFalta: false };

const numeroCampo = (v) => (v === "" || v == null ? null : Number(String(v).replace(",", ".")));
const aDecimal = (g) => {
  if (!g) return null;
  const [a, b, c] = g.map(numeroCampo);
  if (a == null) return null;
  return a + (b || 0) / 60 + (c || 0) / 3600;
};
const alturaMetros = (o) => {
  const m = String(o.estructura || "").match(/\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(",", ".")) : null;
};
const nuevoId = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const tipoEstructura = (o) => (forma("estructura", o) === "circulo" ? "monopolo" : "mastil");

// ---- perfiles
async function cargarPerfiles(forzar) {
  if (MD.perfiles && !forzar) return MD.perfiles;
  try {
    MD.perfiles = await S.api.perfiles();
    MD.perfilesFalta = false;
    escribirJSON(CLAVE_PERFILES, MD.perfiles);
  } catch (e) {
    MD.perfilesFalta = e.message === "FALTA_PARTE26";
    MD.perfiles = leerJSON(CLAVE_PERFILES) || [];
  }
  return MD.perfiles;
}
// el perfil que más le corresponde a una estructura: el de su tipo con la misma altura, o el primero de su tipo
// versión del perfil de mástil: «basica» (riendas y antirrotor) o «completa» (todos los empalmes)
// Un perfil de mástil tiene dos variantes de verticalidad: «niveles» (riendas y antirrotor) y la completa,
// que son esos mismos niveles más los «empalmes», ordenados por altura. El perfil guarda solo los empalmes.
// (Perfiles de antes: «niveles_completa» con todo junto, o un perfil aparte marcado «completa».)
const esViejoCompleto = (p) => p?.tipo === "mastil" && p?.datos?.version === "completa";
const mismaAltura = (a, b) => Math.round(Number(String(a?.altura).replace(",", ".")) * 10) === Math.round(Number(String(b?.altura).replace(",", ".")) * 10);
// los empalmes de un perfil (de un perfil viejo, los niveles completos que no están en riendas y antirrotor)
function empalmesDe(p) {
  const d = p?.datos || {};
  if (Array.isArray(d.empalmes)) return d.empalmes;
  if (d.niveles_completa?.length) return d.niveles_completa.filter((c) => !(d.niveles || []).some((b) => mismaAltura(b, c)));
  return [];
}
function nivelesDe(p, version = "basica") {
  const d = p?.datos || {};
  if (esViejoCompleto(p)) return version === "completa" ? d.niveles : null;
  if (version !== "completa") return d.niveles;
  const emp = empalmesDe(p);
  if (!emp.length) return null;
  const num = (n) => Number(String(n.altura ?? "").replace(",", ".")) || 0;
  return [...(d.niveles || []), ...emp].sort((a, b) => num(a) - num(b));
}
const tieneCompleta = (p) => esViejoCompleto(p) || empalmesDe(p).length > 0;
const licitacionesDe = (p) => String(p?.datos?.licitaciones || "").split(/[,;\s]+/).map(normal).filter(Boolean);
// el perfil de cada estructura sale de su licitación y su altura (el tipo y la altura del perfil tienen que coincidir).
// Si ningún perfil tiene la licitación de la estructura, queda sin perfil hasta que se cree.
function perfilSugerido(o, perfiles, version = "basica") {
  const t = tipoEstructura(o), h = alturaMetros(o), lic = normal(o.licitacion);
  if (!lic) return null;
  const cand = perfiles.filter((p) => p.tipo === t && (t === "monopolo" || nivelesDe(p, version)?.length));
  const conLic = cand.filter((p) => licitacionesDe(p).includes(lic));
  const deAlt = (p) => h != null && Number(p.datos.altura_m) === h;
  return conLic.find(deAlt) || (h == null && conLic.length === 1 ? conLic[0] : null);
}
// por qué una estructura no tiene perfil (para avisar)
function sinPerfilTexto(o) {
  if (!o.licitacion) return "Esta estructura no tiene licitación, así que no tiene perfil asociado.";
  const h = alturaMetros(o);
  const deLic = (MD.perfiles || []).filter((p) => p.tipo === tipoEstructura(o) && licitacionesDe(p).includes(normal(o.licitacion)));
  return deLic.length ? `La licitación ${o.licitacion} tiene perfiles, pero ninguno de ${h != null ? numero(h) + " m" : "esta altura"}. Queda sin perfil hasta que lo crees en Perfiles.`
    : `Ningún perfil tiene la licitación ${o.licitacion}. Queda sin perfil hasta que lo crees en Perfiles.`;
}

// ---- datos de una medición nueva, desde el perfil (o desde la medición anterior de la misma estructura)
function filasDePerfil(tipo, perfil, o, version = "basica") {
  const d = perfil?.datos || {};
  if (tipo === "verticalidad_monopolo") {
    const h = alturaMetros(o);
    const tramos = d.tramos?.length ? structuredClone(d.tramos)
      : ["1", "2", "3", "4", "Tope"].map((nombre, i) => ({ nombre, ancho: null, altura: i === 0 ? 0 : i === 4 && h ? h * 100 : null }));
    return { altura: d.altura_m ? d.altura_m * 100 : h ? h * 100 : "", tramos,
      lado1: tramos.map((t, i) => ({ iz: i ? ["", "", ""] : CERO_GMS(), de: ["", "", ""] })), lado2: tramos.map((t, i) => ({ iz: i ? ["", "", ""] : CERO_GMS(), de: ["", "", ""] })) };
  }
  if (tipo === "verticalidad_mastil") return {
    medio_parante: d.medio_parante ?? "", desplome_admisible: d.desplome_admisible ?? "", unidad: "parante",
    niveles: (nivelesDe(perfil, version) || nivelesDe(perfil, "basica") || []).map((n) => ({ nombre: n.nombre || "", altura: n.altura, A: n.A, D: ["", "", ""] })),
  };
  return {
    tolerancia: d.tolerancia ?? 30,
    anclajes: (d.anclajes?.length ? d.anclajes : ["A", "B", "C"]).map((nombre) => ({
      nombre, riendas: (d.riendas || []).map((r) => ({ nombre: r.nombre, tipo: r.tipo, nominal: r.nominal, L: ["", "", ""] })) })),
  };
}
function nuevaMedicion(o, tipo, perfil, anterior, version = "basica") {
  const dep = (departamentoDe(Number(o.lat), Number(o.lon)) || "").toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  const h = perfil?.datos?.altura_m || alturaMetros(o);
  const comunes = { perfil_id: perfil?.id || null, perfil_nombre: perfil?.nombre || "", version: tipo === "verticalidad_mastil" ? version : "basica", fabricante: perfil?.datos?.fabricante || "",
    radiobase: o.codigo || "", estacion: o.codigo || "", departamento: dep, altura_txt: h ? `${numero(h, 0)} mts` : "",
    instrumento: "", observaciones: "", licitacion: o.licitacion || "", empresa: "", representante: "", firma: "",
    responsable: "", vencimiento: "", viento: "" };
  let datos = { ...comunes, ...filasDePerfil(tipo, perfil, o, version) };
  // la medición anterior de esta estructura trae los datos del sitio (sin las lecturas)
  if (anterior) {
    const a = structuredClone(anterior.datos);
    for (const k of ["instrumento", "empresa", "representante", "firma", "responsable", "vencimiento", "observaciones"]) delete a[k];
    a.lado1?.forEach((l, i) => (l.iz = i ? ["", "", ""] : CERO_GMS(), l.de = ["", "", ""]));
    a.lado2?.forEach((l, i) => (l.iz = i ? ["", "", ""] : CERO_GMS(), l.de = ["", "", ""]));
    a.niveles?.forEach((n) => (n.D = ["", "", ""]));
    a.anclajes?.forEach((an) => an.riendas.forEach((r) => (r.L = ["", "", ""])));
    datos = { ...datos, ...a, instrumento: anterior.datos.instrumento || "", empresa: anterior.datos.empresa || "",
      representante: anterior.datos.representante || "", responsable: anterior.datos.responsable || "" };
  }
  return { id: nuevoId(), estructura_id: o.id, tipo, fecha: hoy(), nueva: true, datos, origen: MD.origen || "obra" };
}
// cambiar el perfil de una medición: se reemplazan los datos del modelo y se conservan las lecturas por posición
function aplicarPerfil(m, perfil, o) {
  const version = m.datos.version || "basica", viejo = m.datos, nuevo = filasDePerfil(m.tipo, perfil, o, version);
  if (m.tipo === "verticalidad_monopolo") nuevo.tramos.forEach((t, i) => {
    if (viejo.lado1?.[i]) nuevo.lado1[i] = viejo.lado1[i];
    if (viejo.lado2?.[i]) nuevo.lado2[i] = viejo.lado2[i];
  });
  if (m.tipo === "verticalidad_mastil") nuevo.niveles.forEach((n, i) => { if (viejo.niveles?.[i]) n.D = viejo.niveles[i].D; });
  if (m.tipo === "tension_riendas") nuevo.anclajes.forEach((a, i) => a.riendas.forEach((r, j) => { const v = viejo.anclajes?.[i]?.riendas?.[j]; if (v) r.L = v.L; }));
  const h = perfil.datos?.altura_m;
  Object.assign(m.datos, nuevo, { perfil_id: perfil.id, perfil_nombre: perfil.nombre, version, fabricante: perfil.datos?.fabricante || m.datos.fabricante,
    altura_txt: h ? `${numero(h, 0)} mts` : m.datos.altura_txt });
}

// ---- cálculos
// Monopolo, igual que su planilla: φ med = punto medio entre los bordes; el desplazamiento de cada tramo es
// sen(Δφ med) / sen(φ der − φ izq) × ancho, respecto del tramo 1 (las lecturas que pasan por 0°/360° se acomodan).
function desplazamientos(lado, tramos) {
  const medios = lado.map((l) => {
    const iz = aDecimal(l.iz), de0 = aDecimal(l.de);
    if (iz == null || de0 == null) return null;
    let de = de0;
    while (de < iz - 180) de += 360;
    while (de > iz + 180) de -= 360;
    return { medio: iz + (de - iz) / 2, ang: de - iz };
  });
  const base = medios[0];
  return medios.map((m, i) => {
    if (i === 0) return m ? 0 : null;
    const ancho = numeroCampo(tramos[i]?.ancho);
    if (!m || !base || !ancho || Math.abs(Math.sin((m.ang * Math.PI) / 180)) < 1e-9) return null;
    let dj = m.medio - base.medio;
    dj = ((((dj + 180) % 360) + 360) % 360) - 180;
    return (Math.sin((dj * Math.PI) / 180) / Math.sin((m.ang * Math.PI) / 180)) * ancho;
  });
}
function calcularVerticalidad(d) {
  const x = desplazamientos(d.lado1, d.tramos), y = desplazamientos(d.lado2, d.tramos);
  const filas = d.tramos.map((t, i) => {
    const r = x[i] != null && y[i] != null ? Math.hypot(x[i], y[i]) : null;
    return { nombre: t.nombre, h: numeroCampo(t.altura), x: x[i], y: y[i], r };
  });
  const tol = numeroCampo(d.altura) ? numeroCampo(d.altura) / 200 : null;
  const conR = filas.filter((f) => f.r != null);
  const max = conR.length ? Math.max(...conR.map((f) => f.r)) : null;
  let incl = null;
  for (let i = 1; i < filas.length; i++) {
    const a = filas[i - 1], b = filas[i];
    if (a.r == null || b.r == null || !(b.h - a.h)) continue;
    const v = Math.hypot(b.x - a.x, b.y - a.y) / Math.abs(b.h - a.h);
    if (incl == null || v > incl.v) incl = { v, de: a.nombre, a: b.nombre };
  }
  const completo = conR.length === filas.length && filas.length > 1;
  return { filas, tol, max, incl, completo, cumple: max != null && tol != null ? max <= tol : null };
}
// Mástil, igual que su planilla: d = (D1+D2+D3)/3; e = d·√3/A; α = arcsen(e) (giro respecto de la base);
// x = (D2−D3)/√3; y = (2·D1−D2−D3)/3; r = √(x²+y²) (desplome). Tolerancias de la planilla:
// α ≤ 5° en total; entre dos puntos a 3 m, no más de 0,5° (se toma proporcional a la distancia);
// desplome entre dos puntos ≤ 0,25 % de su separación vertical; y el desplome máximo admisible si se cargó.
// lecturas siempre en «medios parantes», de a cuartos (columna «completar en sitio» de la planilla)
const factorMastil = (d) => numeroCampo(d.medio_parante) || null;
const SEPARACION_MIN_M = 3;
function calcularMastil(d) {
  const fac = factorMastil(d);
  const filas = d.niveles.map((n, i) => {
    const [D1, D2, D3] = n.D.map((v) => (numeroCampo(v) == null || fac == null ? null : numeroCampo(v) * fac)), A = numeroCampo(n.A), h = numeroCampo(n.altura);
    if ([D1, D2, D3].some((v) => v == null || isNaN(v))) return { i, h, A, falta: true };
    const dm = (D1 + D2 + D3) / 3, e = A ? (dm * Math.sqrt(3)) / A : null;
    const a = e != null && Math.abs(e) <= 1 ? (Math.asin(e) * 180) / Math.PI : null;
    const x = (D2 - D3) / Math.sqrt(3), y = (2 * D1 - D2 - D3) / 3;
    return { i, h, A, d: dm, e, a, x, y, r: Math.hypot(x, y) };
  });
  const giroMal = new Set(), despMal = new Set();   // niveles que forman algún par fuera de tolerancia
  const ok = filas.filter((f) => !f.falta);
  const problemas = [];
  const aMax = ok.reduce((m, f) => (f.a != null && (m == null || Math.abs(f.a) > Math.abs(m.a)) ? f : m), null);
  if (ok.some((f) => f.a == null)) problemas.push("hay un nivel con un giro imposible (revisá A y las lecturas)");
  if (aMax && Math.abs(aMax.a) > 5) problemas.push(`giro de ${numero(aMax.a, 2)}° a ${numero(aMax.h, 1)} m (máx. 5°)`);
  let giro = null, desp = null;
  for (let i = 0; i < ok.length; i++) for (let j = i + 1; j < ok.length; j++) {
    const a = ok[i], b = ok[j], dh = Math.abs(b.h - a.h);
    // en la app solo se comparan niveles separados 3 m o más («cualquier par de puntos que disten 3 m»): más cerca,
    // un cuarto de parante ya supera la tolerancia. El Excel exportado sigue comparando todos los pares, como la planilla.
    if (dh < SEPARACION_MIN_M) continue;
    if (a.a != null && b.a != null) {
      const lim = (0.5 * dh) / 3, v = Math.abs(b.a - a.a);
      if (!giro || v / lim > giro.v / giro.lim) giro = { v, lim, de: a.h, a: b.h };
      if (v > lim) giroMal.add(a.i).add(b.i);
    }
    const ratio = Math.hypot(b.x - a.x, b.y - a.y) / (dh * 100);
    if (ratio > 0.0025) despMal.add(a.i).add(b.i);
    if (!desp || ratio > desp.v) desp = { v: ratio, de: a.h, a: b.h };
  }
  if (giro && giro.v > giro.lim) problemas.push(`giro de ${numero(giro.v, 2)}° entre ${numero(giro.de, 1)} y ${numero(giro.a, 1)} m (máx. ${numero(giro.lim, 2)}°)`);
  if (desp && desp.v > 0.0025) problemas.push(`desplome del ${numero(desp.v * 100, 2)} % entre ${numero(desp.de, 1)} y ${numero(desp.a, 1)} m (máx. 0,25 %)`);
  const rMax = ok.length ? Math.max(...ok.map((f) => f.r)) : null;
  const adm = numeroCampo(d.desplome_admisible);
  if (adm != null && rMax != null && rMax > adm) problemas.push(`desplome de ${numero(rMax, 1)} cm (admisible ${numero(adm, 1)} cm)`);
  const completo = ok.length === filas.length && filas.length > 0;
  return { filas, aMax, giro, desp, rMax, adm, problemas, completo, giroMal, despMal, cumple: ok.length >= 2 ? !problemas.length : null };
}
// Tensiones, igual que su planilla: promedio de L1, L2 y L3 y error = (promedio / lectura − 1) × 100,
// que tiene que quedar dentro de ± la tolerancia (30 %).
function calcularTension(d) {
  const tol = numeroCampo(d.tolerancia) ?? 30;
  const anclajes = d.anclajes.map((a) => ({
    nombre: a.nombre,
    riendas: a.riendas.map((r) => {
      const L = r.L.map(numeroCampo).filter((v) => v != null && !isNaN(v));
      const nom = numeroCampo(r.nominal);
      if (!L.length || !nom) return { ...r, prom: null, err: null, completa: false };
      const prom = L.reduce((s, v) => s + v, 0) / L.length, err = (prom / nom - 1) * 100;
      return { ...r, prom, err, completa: L.length === 3, bien: Math.abs(err) <= tol };
    }),
  }));
  const todas = anclajes.flatMap((a) => a.riendas.map((r) => ({ ...r, anclaje: a.nombre })));
  const medidas = todas.filter((r) => r.completa);
  const fuera = medidas.filter((r) => !r.bien);
  const peor = medidas.reduce((m, r) => (!m || Math.abs(r.err) > Math.abs(m.err) ? r : m), null);
  return { anclajes, tol, medidas: medidas.length, total: todas.length, fuera, peor,
    completo: medidas.length === todas.length && todas.length > 0, cumple: medidas.length ? !fuera.length : null };
}
const calcularMedicion = (m) => (m.tipo === "verticalidad_monopolo" ? calcularVerticalidad(m.datos) : m.tipo === "verticalidad_mastil" ? calcularMastil(m.datos) : calcularTension(m.datos));
function resumenMedicion(m, r) {
  if (m.tipo === "verticalidad_monopolo") return { cumple: r.cumple, completo: r.completo, max_cm: r.max, tolerancia_cm: r.tol };
  if (m.tipo === "verticalidad_mastil") return { cumple: r.cumple, completo: r.completo, desplome_max_cm: r.rMax, giro_max: r.aMax?.a ?? null, problemas: r.problemas };
  return { cumple: r.cumple, completo: r.completo, fuera: r.fuera.length, peor_error: r.peor?.err ?? null, tolerancia: r.tol };
}
function textoResumen(m, r) {
  if (r.cumple == null && !r.max_cm && r.max == null) return "faltan lecturas";
  if (m.tipo === "verticalidad_monopolo") { const mx = r.max ?? r.max_cm, t = r.tol ?? r.tolerancia_cm; return mx != null ? `máx. ${numero(mx, 1)} cm de ${numero(t, 1)} cm` : "faltan lecturas"; }
  if (m.tipo === "verticalidad_mastil") {
    const rr = r.rMax ?? r.desplome_max_cm;
    // si no cumple, se dice por qué (el desplome máximo puede estar bien y fallar otra tolerancia)
    const porque = r.cumple === false && r.problemas?.length ? r.problemas[0] : null;
    return porque || (rr != null ? `desplome máx. ${numero(rr, 1)} cm` : "faltan lecturas");
  }
  const f = Array.isArray(r.fuera) ? r.fuera.length : r.fuera;
  return f ? `${f} rienda${f === 1 ? "" : "s"} fuera de tolerancia` : "todas dentro de tolerancia";
}

// ---- borradores en el dispositivo
const leerBorradores = () => leerJSON(CLAVE_BORRADORES) || {};
function guardarBorrador() {
  // solo lo que tiene cambios sin guardar: una medición ya guardada y sin tocar no se copia como borrador
  if (!MD.m || !(MD.m.nueva || MD.m.cambiado)) return;
  if (MD.original) return;   // editando una medición ya guardada: si no se guarda, se descarta
  const t = leerBorradores();
  t[MD.m.id] = { ...MD.m, borrador: Date.now() };
  escribirJSON(CLAVE_BORRADORES, t);
}
function quitarBorrador(id) { const t = leerBorradores(); delete t[id]; escribirJSON(CLAVE_BORRADORES, t); }

// ---- botones en la ficha (debajo de la cabecera fija: se van con el scroll)
const herramientasBloque = (tipo, o) => { const h = herramientasHtml(tipo, o); return h ? `<div class="ficha-bloque ficha-herramientas">${h}</div>` : ""; };
function herramientasHtml(tipo, o) {
  if (tipo !== "estructura") return "";
  // mismos botones que Planos, Maps y Waze, dos por renglón: arriba las mediciones, abajo las dos cargas (en Proyectos y en Mantenimiento)
  const b = (t, icono, txt, ayuda = txt) => `<button class="atajo herramienta" type="button" data-medir="${t}" title="${ayuda}">${icono}<span>${txt}</span></button>`;
  const c = (cual, txt) => `<button class="atajo herramienta" type="button" data-cargas="${cual}">${cual === "reales" ? ICONO.cargasReales : ICONO.cargas}<span>${txt}</span></button>`;
  const mastil = tipoEstructura(o) !== "monopolo";
  const medir = mastil ? b("verticalidad_mastil", ICONO.verticalidad, "Verticalidad") + b("tension_riendas", ICONO.tension, "Tensiones", "Tensión de riendas")
    : b("verticalidad_monopolo", ICONO.verticalidad, "Verticalidad").replace('class="atajo herramienta"', 'class="atajo herramienta ancho"');
  return `<div class="herramientas">${medir}${c("previstas", "Cargas previstas")}${c("reales", "Cargas reales")}</div>`;
}
function enlazarHerramientas(ficha, tipo, o) {
  ficha.querySelectorAll("[data-cargas]").forEach((b) => (b.onclick = () => abrirCargas(o, b.dataset.cargas)));
  const botones = [...ficha.querySelectorAll("[data-medir]")];
  botones.forEach((b) => (b.onclick = () => abrirMediciones(o, b.dataset.medir)));
  if (!botones.length) return;
  // sin mediciones cargadas el botón queda apagado (como «Planos» sin carpeta); sigue andando para cargar la primera
  const pintar = (tipos) => botones.forEach((b) => b.classList.toggle("apagado", !tipos.has(b.dataset.medir)));
  const locales = () => [...Object.values(leerBorradores()).filter((m) => m.estructura_id === o.id),
    ...misPend().filter((x) => x.op === "guardarMedicion" && x.args[0].estructura_id === o.id).map((x) => x.args[0])];
  MD.hechas ||= {};
  const revisar = () => {
    pintar(new Set([...(MD.hechas[o.id] || []), ...locales().map((m) => m.tipo)]));
    S.api.mediciones(o.id).then((ms) => {
      MD.hechas[o.id] = [...new Set(ms.map((m) => m.tipo))];
      if (botones[0].isConnected) pintar(new Set([...MD.hechas[o.id], ...locales().map((m) => m.tipo)]));
    }).catch(() => {});
  };
  revisar();
  MD.revisarHerramientas = () => botones[0].isConnected && revisar();   // al cerrar las mediciones (pudo cargar o borrar)
}

// ---- cargas previstas (del perfil) y cargas reales (de la estructura), con el total instalado
const ICONO_CARGAS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M8 21h8M12 6l-5 2v4l5-2M12 6l5 2v4l-5-2M12 14l-3 1.2v2.6l3-1.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
const kg = (v) => `${numero(v, 0)} kg`;
const pesoTxt = (v) => `${numero(Number(v), Number.isInteger(Number(v)) ? 0 : 1)} kg`;
const numCarga = (v) => { const n = numeroCampo(v); return n == null || isNaN(n) ? null : n; };
// el perfil de la estructura: el de su última medición; si no tiene, el de su licitación y altura
async function perfilDeEstructura(o) {
  const perfiles = await cargarPerfiles();
  let ms = [];
  try { ms = await S.api.mediciones(o.id); } catch (e) { /* sin mediciones a mano */ }
  const ult = [...ms].sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || ""))).find((m) => perfiles.some((p) => p.id === m.datos?.perfil_id));
  if (ult) return { perfil: perfiles.find((p) => p.id === ult.datos.perfil_id), por: "el de su última medición" };
  const sug = perfilSugerido(o, perfiles, "basica");
  return { perfil: sug, por: sug ? `el de su licitación (${o.licitacion})` : sinPerfilTexto(o) };
}
// totales por altura: cantidad de antenas y peso (si alguna fila no tiene peso, queda marcado)
function totalesCargas(filas) {
  const t = new Map();
  for (const c of filas || []) {
    const h = numCarga(c.altura), n = numCarga(c.cantidad) ?? 0, pu = numCarga(c.peso);
    if (!String(c.antena || "").trim() && !String(c.comentario || "").trim() && !textoDims(dimsDe(c))) continue;
    const k = h == null ? "—" : String(Math.round(h * 10) / 10);
    const x = t.get(k) || { h, antenas: 0, peso: 0, sinPeso: 0 };
    x.antenas += n; if (pu == null) x.sinPeso++; else x.peso += pu * n;
    t.set(k, x);
  }
  return t;
}
function tablaPrevistasHtml(filas) {
  if (!filas?.length) return `<p class="nota">Este perfil no tiene cargas previstas. Se cargan en Perfiles.</p>`;
  const orden = [...filas].sort((a, b) => (numCarga(b.altura) ?? -1) - (numCarga(a.altura) ?? -1));
  const tot = [...totalesCargas(filas).values()];
  const peso = tot.reduce((a, x) => a + x.peso, 0), sin = tot.reduce((a, x) => a + x.sinPeso, 0), ant = tot.reduce((a, x) => a + x.antenas, 0);
  return `<div class="med-cargas-caja"><table class="med-geo tabla-cargas"><thead><tr><th>Altura (m)</th><th>Antena</th><th>Cant.</th><th>Medidas <small>(an × al × pr)</small></th><th>Peso unit.</th><th>Peso total</th></tr></thead><tbody>
    ${orden.map(cargaConMedidas).map((c) => { const pu = numCarga(c.peso), n = numCarga(c.cantidad) ?? 0, md = dimsCorto(dimsDe(c));
      return `<tr><td>${esc(c.altura ?? "")}</td><td>${esc(c.antena || "")}</td><td>${esc(c.cantidad ?? "")}</td><td><span class="sin-corte">${esc(md)}</span>${c.comentario ? `${md ? "<br>" : ""}<small>${esc(c.comentario)}</small>` : ""}</td>
        <td>${pu == null ? '<span class="falta">sin peso</span>' : kg(pu)}</td><td>${pu == null ? "—" : kg(pu * n)}</td></tr>`; }).join("")}
    </tbody><tfoot><tr><td colspan="2">Total</td><td>${numero(ant, 0)}</td><td></td><td></td><td>${kg(peso)}${sin ? " *" : ""}</td></tr></tfoot></table></div>
    ${sin ? `<p class="nota">* ${sin === 1 ? "Una fila no tiene" : `${sin} filas no tienen`} peso: el total no las cuenta. El peso de cada antena se carga en el perfil.</p>` : ""}`;
}
// Cargas reales: solo el total instalado (cantidad de objetos y peso). La comparación de peso con las previstas se sacó:
// para la estructura pesa más el viento (área expuesta y altura) que el peso, y eso lo evalúa el ingeniero.
function resumenCargasHtml(reales, conPropuestas = null) {
  const sumar = (filas) => {
    let n = 0, peso = 0, sin = 0;
    for (const c of filas || []) { const k = numCarga(c.cantidad) ?? 0, pu = numCarga(c.peso); n += k; if (pu == null) sin += k; else peso += pu * k; }
    return { n, peso, sin };
  };
  const linea = (t) => `<b>${numero(t.n, 0)} ${t.n === 1 ? "objeto" : "objetos"}</b> · <b>${kg(t.peso)}</b> en total`;
  const r = sumar(reales);
  if (!r.n) return `<p class="nota">Todavía no hay objetos instalados.</p>`;
  const p = conPropuestas ? sumar(conPropuestas) : null;
  return `<p class="cg-total">${linea(r)}</p>
    ${r.sin ? `<p class="nota">${r.sin === 1 ? "Un objeto no tiene" : `${numero(r.sin, 0)} objetos no tienen`} peso cargado: no se suma${r.sin === 1 ? "" : "n"}. El peso se carga en el catálogo o en el objeto.</p>` : ""}
    ${p ? `<p class="nota">Si se aprueban las propuestas pendientes: ${linea(p)}.</p>` : ""}`;
}
// Viento (orientativo), debajo del alzado: compara el área que los objetos instalados le ponen de frente al viento,
// y esa área por su altura («efecto en la base»), con las cargas previstas del perfil. Solo para dar una idea:
// no usa la velocidad del viento de la zona, la forma de cada antena ni las que se tapan entre sí.
function vientoHtml(objs, perfil, cat = []) {
  const sumar = (filas, medidas) => {
    const m = new Map(); let sin = 0;
    for (const x of filas || []) {
      const h = numCarga(x.altura), k = Math.max(0, numCarga(x.cantidad) ?? 0);
      if (h == null || !k) continue;
      const a = areaFrente(medidas(x));
      if (a == null) { sin += k; continue; }
      const b = Math.round(h); m.set(b, (m.get(b) || 0) + a * k);
    }
    const area = [...m.values()].reduce((s, v) => s + v, 0), mom = [...m].reduce((s, [h, v]) => s + h * v, 0);
    return { m, sin, area, mom };
  };
  const dObj = (x) => { const d = dimsDe(x); if (areaFrente(d) != null) return d; const c = cat.find((c) => String(c.id) === String(x.objeto_id)); return c ? dimsDe(c) : d; };
  const R = sumar(objs, dObj), P = sumar(perfil?.datos?.cargas, (c) => dimsDe(cargaConMedidas(c)));
  const m2 = (v) => `${numero(v, v < 10 ? 1 : 0)} m²`, pct = (a, b) => Math.round((a / b) * 100);
  const pie = `<p class="viento-nota">Área de frente: caja = ancho × alto; cilíndrica = círculo del diámetro. Efecto en la base = área × altura. Cada altura se compara con la carga prevista más cercana (hasta 5 m). No reemplaza la verificación del ingeniero.${R.sin ? ` ${R.sin === 1 ? "Un objeto no tiene" : `${numero(R.sin, 0)} objetos no tienen`} medidas: no se cuenta${R.sin === 1 ? "" : "n"}.` : ""}</p>`;
  if (!objs?.length) return "";
  if (!R.area) return `<section class="viento"><h4>Viento <small>orientativo</small></h4><p class="viento-linea">Los objetos instalados no tienen medidas: no se puede estimar.</p>${pie}</section>`;
  if (!P.area) return `<section class="viento"><h4>Viento <small>orientativo</small></h4>
    <p class="viento-linea">Área de frente instalada: <b>${m2(R.area)}</b>.</p>
    <p class="viento-linea suave">${perfil ? "El perfil no tiene medidas en sus cargas previstas" : "La estructura no tiene perfil"}: no se puede comparar con lo previsto.</p>${pie}</section>`;
  const p = pct(R.mom, P.mom), estado = p > 100 ? "mal" : p > 90 ? "justo" : "bien";
  // cada altura instalada se compara con la carga prevista más cercana, si está a 5 m o menos
  const niveles = [...P.m.keys()], cerca = new Map();
  for (const [h, a] of R.m) {
    const hp = niveles.reduce((mej, x) => (Math.abs(x - h) <= 5 && (mej == null || Math.abs(x - h) < Math.abs(mej - h)) ? x : mej), null);
    const k = hp ?? h; cerca.set(k, (cerca.get(k) || 0) + a);
  }
  R.m = cerca;
  const alturas = [...new Set([...R.m.keys(), ...P.m.keys()])].sort((a, b) => b - a);
  const avisos = alturas.map((h) => { const r = R.m.get(h) || 0, q = P.m.get(h) || 0;
    if (r > 0.005 && !q) return { h, txt: `a ${h} m hay ${m2(r)} sin carga prevista cerca`, cls: "nueva" };
    if (q && r > q * 1.05) return { h, txt: `a ${h} m: ${m2(r)} de ${m2(q)} previstos (${pct(r, q)} %)`, cls: "mal" };
    return null; }).filter(Boolean);
  const max = Math.max(...alturas.map((h) => Math.max(R.m.get(h) || 0, P.m.get(h) || 0)));
  const ancho = (v) => `${Math.max(v ? 2 : 0, (v / max) * 100).toFixed(1)}%`;
  const ESCALA = 150;   // la barra llega hasta 150 % de lo previsto; la marca es el 100 %
  return `<section class="viento"><h4>Viento <small>orientativo</small></h4>
    <p class="viento-linea"><b class="v-${estado}">Efecto en la base: ${p} %</b> de lo previsto · área ${m2(R.area)} de ${m2(P.area)}</p>
    <div class="viento-medidor" role="img" aria-label="${p} % de lo previsto"><i class="v-${estado}" style="width:${Math.min(p, ESCALA) / ESCALA * 100}%"></i><b style="left:${100 / ESCALA * 100}%"></b></div>
    ${avisos.length ? `<ul class="viento-avisos">${avisos.slice(0, 3).map((a) => `<li class="v-${a.cls}">${a.cls === "mal" ? "▲ " : ""}${a.txt.replace(/^a /, "A ")}</li>`).join("")}${avisos.length > 3 ? `<li>y ${avisos.length - 3} alturas más</li>` : ""}</ul>` : ""}
    <details class="viento-detalle"><summary>Por altura</summary>
      <div class="viento-niveles">${alturas.map((h) => { const r = R.m.get(h) || 0, q = P.m.get(h) || 0, cls = !q ? "nueva" : r > q * 1.05 ? "mal" : "";
        return `<div class="viento-nivel"><span class="h">${h} m</span><span class="barras"><i class="prev" style="width:${ancho(q)}"></i><i class="inst ${cls}" style="width:${ancho(r)}"></i></span><span class="v">${numero(r, 1)}${q ? ` / ${numero(q, 1)}` : ""}</span></div>`; }).join("")}</div>
      <p class="viento-ley"><span class="prev"></span>Previsto <span class="inst"></span>Instalado · m² instalado / previsto</p>
    </details>${pie}</section>`;
}
async function abrirCargas(o, cual) {
  if (cual === "reales") return abrirObjetos(o);
  const p = pantallaMedicion();
  p.innerHTML = `${barraMed(`Cargas previstas · ${esc(o.codigo)}`, "Volver")}<div class="med-cuerpo"><p class="nota">Cargando…</p></div>`;
  p.querySelector("[data-volver]").onclick = cerrarMedicion;
  const { perfil, por } = await perfilDeEstructura(o);
  if (p.hidden) return;
  const C = { perfil };
  const pintar = () => {
    p.querySelector(".med-cuerpo").innerHTML = `${elegirPerfilHtml(o, C.perfil, perfil, por)}${tablaPrevistasHtml(C.perfil?.datos?.cargas || [])}`;
    enlazarElegirPerfil(p, o, C, pintar, () => abrirCargas(o, cual));
  };
  pintar();
}
// selector del perfil con que se comparan (solo para ver: no se guarda)
function elegirPerfilHtml(o, actual, propio, por) {
  const perfiles = (MD.perfiles || []).filter((x) => x.tipo === tipoEstructura(o));
  return `<label class="cargas-perfil">Perfil${perfiles.length ? `<select id="cg-perfil">${perfiles.map((x) => `<option value="${esc(x.id)}" ${x.id === actual?.id ? "selected" : ""}>${esc(x.nombre)}</option>`).join("")}${actual ? "" : '<option value="" selected>— sin perfil —</option>'}</select>` : " <b>no hay perfiles de este tipo</b>"}</label>
    <p class="nota">${actual && por && actual === propio ? `Es ${por}.` : actual ? "Elegido a mano (solo para ver; no se guarda)." : `${esc(por || "Esta estructura no tiene perfil.")} Mientras tanto podés elegir uno para ver sus cargas.`}${editorObra() || editorMant() ? ' <button type="button" class="enlace" id="cg-perfiles">Editar perfiles</button>' : ""}</p>`;
}
function enlazarElegirPerfil(p, o, C, pintar, volver) {
  $("#cg-perfil", p)?.addEventListener("change", (e) => { C.perfil = MD.perfiles.find((x) => x.id === e.target.value) || null; pintar(); });
  $("#cg-perfiles", p)?.addEventListener("click", () => abrirPerfiles(tipoEstructura(o), volver));
}

// ---- cargas reales: los objetos instalados en la estructura (cositio y Antel), con propuestas y registro
const EMPRESAS_BASE = ["Antel", "Tigo", "Claro"];   // si la base todavía no tiene la lista de empresas
// la lista de empresas (editable en Ajustes > Catálogo); «propia» es la que se puede proponer desde afuera de la oficina
let EMPRESAS = EMPRESAS_BASE.map((nombre) => ({ nombre, propia: nombre === "Antel" }));
async function cargarEmpresas() {
  try { const l = await S.api.empresas(); if (Array.isArray(l) && l.length) EMPRESAS = l; } catch (e) { /* base sin la parte 57: la lista fija */ }
  return EMPRESAS;
}
const empresaPropia = () => EMPRESAS.find((e) => e.propia)?.nombre || "Antel";
const nombresEmpresas = () => EMPRESAS.map((e) => e.nombre);
const TIPOS_OBJETO = ["Antena", "Radio", "Radioenlace", "Cámara", "Otro"];   // RRU y AAU son radios
const ACCIONES_OBJ = {
  instalar: "instaló", retirar: "retiró", proponer_instalar: "propuso instalar", proponer_retiro: "propuso retirar",
  aprobar_instalacion: "aprobó instalar", rechazar_instalacion: "rechazó instalar", aprobar_retiro: "aprobó retirar",
  rechazar_retiro: "rechazó retirar", cancelar_propuesta: "canceló la propuesta de", editar: "cambió",
  empresa_crear: "agregó la empresa", empresa_renombrar: "renombró la empresa", empresa_unir: "unió las empresas", empresa_borrar: "eliminó la empresa", empresa_propia: "marcó como empresa propia a", catalogo_crear: "agregó al catálogo", catalogo_eliminar: "eliminó del catálogo", catalogo_editar: "cambió en el catálogo",
};
const esAntel = (e) => String(e || "").trim().toUpperCase() === empresaPropia().toUpperCase();   // la empresa propia
// fecha y hora locales (no la fecha UTC, que de noche ya es el día siguiente)
const fechaHora = (v) => { if (!v) return ""; const d = new Date(v); if (isNaN(d)) return String(v); const z = (n) => String(n).padStart(2, "0"); return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}`; };
const objComoCarga = (x) => ({ antena: x.nombre, altura: x.altura, cantidad: x.cantidad, peso: x.peso, comentario: x.medidas });
const empresasDe = (c) => (Array.isArray(c?.empresas) && c.empresas.length ? c.empresas : c?.empresa ? [c.empresa] : []);
const usaEmpresa = (c, e) => !e || empresasDe(c).some((x) => x.toUpperCase() === String(e).toUpperCase());
// ---- medidas de un objeto o de una carga prevista. Dos formas:
//   caja (cubo):   ancho, alto y profundidad, en mm
//   cilíndrica:    diámetro (cm) y profundidad (mm), como un radioenlace
// La forma no se guarda aparte en el catálogo ni en los objetos: sale de los campos que tienen valor.
// Si solo hay texto (lo que se escribía antes, p. ej. «3000 x 500 x 200 · nivel 1» o «Ø 600»), se pasa a números:
//   tres números = alto x ancho x prof. (como el pliego); con «(an × pr × al)» al final, en ese orden;
//   dos números = el mayor es el alto y el menor el ancho; Ø sin unidad = mm (Ø 600 → 60 cm).
const RE_DIAM = /[ØøΦ⌀]\s*(\d+(?:[.,]\d+)?)\s*(cm|mm|m(?![a-z]))?/i;
const RE_CAJA = /(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*[x×X]\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?(?:\s*[x×X]\s*(\d+(?:[.,]\d+)?))?\s*(?:mm)?\s*(\((?:an|ancho)\s*[x×]\s*(?:pr|prof)\.?\s*[x×]\s*(?:al|alto)\))?/;
function medidasDeTexto(t) {
  t = String(t || ""); const num = (v) => Number(String(v).replace(",", "."));
  const limpiar = (r) => r.replace(/^[\s·,;:-]+|[\s·,;:-]+$/g, "").replace(/\s*·\s*·\s*/g, " · ").trim();
  let m = t.match(RE_DIAM);
  if (m) { const v = num(m[1]), u = (m[2] || "mm").toLowerCase(); return { forma: "cilindro", diam: u === "cm" ? v : u === "m" ? v * 100 : v / 10, resto: limpiar(t.replace(m[0], "")) }; }
  m = t.match(RE_CAJA);
  if (m) {
    const a = num(m[1]), b = num(m[2]), c = m[3] != null ? num(m[3]) : null;
    const d = c == null ? { alto: Math.max(a, b), ancho: Math.min(a, b) } : m[4] ? { ancho: a, prof: b, alto: c } : { alto: a, ancho: b, prof: c };
    return { forma: "caja", ...d, resto: limpiar(t.replace(m[0], "")) };
  }
  return null;
}
const formaDe = (d, tipo = "") => (d?.forma === "caja" || d?.forma === "cilindro" ? d.forma
  : d?.diam != null && d?.ancho == null && d?.alto == null ? "cilindro" : d?.ancho != null || d?.alto != null ? "caja" : tipo === "Radioenlace" ? "cilindro" : "caja");
function dimsDe(x) {
  const n = (v) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));
  let d = { ancho: n(x?.ancho_mm), prof: n(x?.prof_mm), alto: n(x?.alto_mm), diam: n(x?.diametro_cm) };
  if (d.ancho == null && d.prof == null && d.alto == null && d.diam == null) {
    const t = medidasDeTexto(x?.dimensiones || x?.medidas || x?.comentario);
    if (t) d = { ancho: t.ancho ?? null, prof: t.prof ?? null, alto: t.alto ?? null, diam: t.diam ?? null };
  }
  d.forma = formaDe({ ...d, forma: x?.forma }, x?.tipo);
  return d;
}
// área que el objeto le pone de frente al viento (m²), sin contar la cantidad: caja = ancho × alto; cilíndrico = círculo del diámetro
const areaFrente = (d) => (formaDe(d) === "cilindro" ? (d.diam ? Math.PI * (d.diam / 100) ** 2 / 4 : null) : d.ancho && d.alto ? (d.ancho / 1000) * (d.alto / 1000) : null);
const textoDims = (d) => {
  if (!d) return "";
  if (formaDe(d) === "cilindro") return d.diam != null || d.prof != null ? [d.diam != null ? `Ø ${numero(d.diam, Number.isInteger(d.diam) ? 0 : 1)} cm` : "", d.prof != null ? `prof. ${d.prof} mm` : ""].filter(Boolean).join(" · ") : "";
  return d.ancho != null || d.prof != null || d.alto != null ? `ancho ${d.ancho ?? "—"} · alto ${d.alto ?? "—"} · prof. ${d.prof ?? "—"} mm` : "";
};
const medidasCat = (c) => (c ? textoDims(dimsDe(c)) : "");
// corto, para tablas: caja «an × al × pr mm»; cilíndrica «Ø 120 cm»
const dimsCorto = (d) => (formaDe(d) === "cilindro" ? (d.diam != null ? `Ø ${numero(d.diam, Number.isInteger(d.diam) ? 0 : 1)} cm` : "")
  : d.ancho != null || d.alto != null ? `${d.ancho ?? "—"} × ${d.alto ?? "—"}${d.prof != null ? ` × ${d.prof}` : ""} mm` : "");
// los campos de medidas: la forma y, según ella, ancho, alto y profundidad (caja) o diámetro y profundidad (cilíndrica)
const camposDims = (d = {}, dis = "", tipo = "") => { const fo = formaDe(d, tipo);
  return `<div class="dims-forma"><label>Forma<select name="forma" ${dis}><option value="caja" ${fo === "caja" ? "selected" : ""}>Caja (cubo): ancho, alto y profundidad</option><option value="cilindro" ${fo === "cilindro" ? "selected" : ""}>Cilíndrica: diámetro y profundidad</option></select></label></div>
  <div class="tres dims-campos">
  <label class="dim-caja" ${fo === "caja" ? "" : "hidden"}>Ancho (mm)<input name="ancho_mm" inputmode="decimal" value="${d.ancho ?? ""}" ${dis}></label>
  <label class="dim-caja" ${fo === "caja" ? "" : "hidden"}>Alto (mm)<input name="alto_mm" inputmode="decimal" value="${d.alto ?? ""}" ${dis}></label>
  <label class="dim-cil" ${fo === "cilindro" ? "" : "hidden"}>Diámetro (cm)<input name="diametro_cm" inputmode="decimal" value="${d.diam ?? ""}" ${dis}></label>
  <label>Profundidad (mm)<input name="prof_mm" inputmode="decimal" value="${d.prof ?? ""}" ${dis}></label></div>`; };
// muestra los campos de la forma elegida; si nadie la cambió a mano y no hay medidas escritas, la forma sale del tipo
const mostrarForma = (f) => { const cil = f.forma.value === "cilindro";
  f.querySelectorAll(".dim-caja, .dims-nota").forEach((x) => (x.hidden = cil)); f.querySelectorAll(".dim-cil, .dims-nota-re").forEach((x) => (x.hidden = !cil)); };
const ajustarDims = (f, tipo) => {
  if (!f.forma) return;
  if (!f.forma.dataset.tocada) {
    const v = (k) => numCarga(f[k].value);
    f.forma.value = formaDe({ ancho: v("ancho_mm"), alto: v("alto_mm"), diam: v("diametro_cm") }, tipo);
  }
  f.forma.onchange = () => { f.forma.dataset.tocada = "1"; mostrarForma(f); };
  mostrarForma(f);
};
const leerDims = (f) => { const cil = f.forma?.value === "cilindro", v = (k) => numCarga(f[k].value);
  const d = { forma: cil ? "cilindro" : "caja", ancho_mm: cil ? null : v("ancho_mm"), alto_mm: cil ? null : v("alto_mm"), prof_mm: v("prof_mm"), diametro_cm: cil ? v("diametro_cm") : null };
  // texto también, para una base sin los campos nuevos (alto x ancho x prof., como el pliego)
  const txt = cil ? [d.diametro_cm != null ? `Ø ${d.diametro_cm} cm` : "", d.prof_mm != null ? `prof. ${d.prof_mm} mm` : ""].filter(Boolean).join(" · ")
    : d.alto_mm != null || d.ancho_mm != null || d.prof_mm != null ? `${d.alto_mm ?? "—"} x ${d.ancho_mm ?? "—"} x ${d.prof_mm ?? "—"}` : "";
  return { ...d, texto: txt }; };
const ponerDims = (f, d) => { f.ancho_mm.value = d.ancho ?? ""; f.prof_mm.value = d.prof ?? ""; f.alto_mm.value = d.alto ?? ""; f.diametro_cm.value = d.diam ?? "";
  if (f.forma && (d.ancho != null || d.alto != null || d.diam != null)) { f.forma.value = formaDe(d); delete f.forma.dataset.tocada; mostrarForma(f); } };
// carga prevista con sus medidas en números (las viejas, solo con texto en el comentario, se pasan acá)
function cargaConMedidas(c) {
  if (!c || c.forma || ["ancho_mm", "alto_mm", "prof_mm", "diametro_cm"].some((k) => c[k] != null && c[k] !== "")) return { ...c, forma: formaDe(dimsDe(c)) };
  const t = medidasDeTexto(c.comentario);
  if (!t) {   // sin medidas escritas: parábolas, grillas y estándar son cilíndricas; el diámetro, si el nombre lo trae en metros («(2.0M)»)
    if (!/PAR[ÁA]BOLA|GRID|EST[ÁA]NDAR|RADIOENLACE|\d\s*FT\b/i.test(c.antena || "")) return { ...c, forma: "caja" };
    const m = String(c.antena).match(/\(\s*(\d+(?:[.,]\d+)?)\s*M\s*\)/i);
    return { ...c, forma: "cilindro", diametro_cm: m ? Math.round(Number(m[1].replace(",", ".")) * 1000) / 10 : "" };
  }
  return { ...c, forma: t.forma, ancho_mm: t.ancho ?? "", alto_mm: t.alto ?? "", prof_mm: t.prof ?? "", diametro_cm: t.diam ?? "", comentario: t.resto };
}
// ---- esquema de elevación de la estructura con sus objetos (Cargas reales)
// Todo a escala real (10 unidades por metro, igual en alto y en ancho), como el alzado de los planos:
// cotas a la izquierda, la estructura al centro y, a la derecha, la empresa que usa cada sector.
// Mástil: cara, base piramidal, riendas y antirrotores del perfil (o los del Prosecco si no tiene), soporte de
// antenas de doble aro en la punta y pararrayos. Monopolo: el fuste con los diámetros de sus tramos.
const ESQ_K = 10, ESQ_CX = 140, ESQ_ARR = 40, ESQ_W = 320;
const tipoDeObjeto = (x, cat) => {
  const c = cat.find((y) => String(y.id) === String(x.objeto_id));
  if (c?.tipo) return c.tipo;
  if (x.diametro_cm != null || /enlace|grid|parab|uky|vhlp|\bmw\b/i.test(x.nombre || "")) return "Radioenlace";
  if (/rru|aau|radio/i.test(x.nombre || "")) return "Radio";
  if (/c[aá]mara/i.test(x.nombre || "")) return "Cámara";
  return "Antena";
};
function esquemaElevacion(o, perfil, objs, cat, selId) {
  const K = ESQ_K, CX = ESQ_CX, mastil = tipoEstructura(o) === "mastil";
  const alts = objs.map((x) => Number(x.altura)).filter((h) => !isNaN(h));
  const H = Math.max(alturaMetros(o) || 0, ...alts, 10);
  const y = (h) => ESQ_ARR + (H - h) * K, suelo = y(0), m = (v) => v * K;
  const f2 = (v) => Number(v).toFixed(2);
  let s = "";
  // media anchura del fuste a cada altura (m)
  let media;
  if (mastil) {
    const niv = (nivelesDe(perfil, "basica") || []).map((n) => ({ h: numeroCampo(n.altura), nombre: String(n.nombre || ""), A: numeroCampo(n.A) })).filter((n) => n.h != null);
    const cara = (niv.find((n) => n.A)?.A || 120) / 100;   // ancho de cara entre montantes (m)
    media = () => cara / 2;
    const esc_ = H / 100;   // sin perfil: los niveles del Prosecco de 100 m, llevados a esta altura
    const base = niv.find((n) => /base/i.test(n.nombre))?.h ?? 1.9;
    const riendas = niv.length ? niv.filter((n) => /rienda/i.test(n.nombre)).map((n) => n.h) : [14.5, 28.9, 41.5, 54.7, 69.1].map((h) => h * esc_).filter((h) => h < H * 0.8);
    const antir = niv.length ? niv.filter((n) => /antirr?otor|e\.?a\.?t/i.test(n.nombre)).map((n) => n.h) : (H >= 80 ? [84.7, 96.7] : [56.7]).map((h) => h * (H >= 80 ? esc_ : H / 60));
    const xl = CX - m(cara / 2), xr = CX + m(cara / 2);
    // base piramidal (rótula) y montantes
    s += `<path class="esq-fuste" d="M${CX} ${suelo}L${xl} ${y(base)}V${y(H)}M${CX} ${suelo}L${xr} ${y(base)}V${y(H)}"/>`;
    // celosía: zigzag cada 0,6 m; en el tercio superior (tramos dobles), cruces cada 1,2 m
    let p = "", lado = 0; const hx = H * 0.62;
    for (let h = base; h <= hx; h += 0.6) { p += `${p ? "L" : "M"}${lado ? xr : xl} ${y(h)}`; lado ^= 1; }
    for (let h = hx; h + 1.2 <= H + 0.01; h += 1.2) p += `M${xl} ${y(h)}L${xr} ${y(h + 1.2)}M${xr} ${y(h)}L${xl} ${y(h + 1.2)}`;
    s += `<path class="esq-celosia" d="${p}"/>`;
    // riendas: tramo hacia los anclajes (cortado), y travesaño en el nivel
    const tramoRienda = (x0, h, dir) => { const dx = Math.min(m(9), m(h) * 0.42); return `<line class="esq-rienda" x1="${x0}" y1="${y(h)}" x2="${x0 + dir * dx}" y2="${y(h) + dx * 1.15}"/>`; };
    for (const h of riendas) s += `<line class="esq-trav" x1="${xl}" y1="${y(h)}" x2="${xr}" y2="${y(h)}"/>${tramoRienda(xl, h, -1)}${tramoRienda(xr, h, 1)}`;
    // antirrotores (E.A.T.): brazos hasta 2,13 m del eje, con las riendas desde las puntas
    for (const h of antir) {
      const a = m(2.13);
      s += `<path class="esq-antir" d="M${xl} ${y(h) - m(0.6)}L${CX - a} ${y(h)}L${xl} ${y(h) + m(0.6)}M${xr} ${y(h) - m(0.6)}L${CX + a} ${y(h)}L${xr} ${y(h) + m(0.6)}M${CX - a} ${y(h)}H${CX + a}"/>${tramoRienda(CX - a, h, -1)}${tramoRienda(CX + a, h, 1)}`;
    }
    // coronamiento: soporte de antenas de doble aro Ø2,5 m (0,5 m bajo la punta, aros a 0,956 m) y pararrayos de 2 m
    const r = m(1.25);
    for (const h of [H - 0.5, H - 0.5 - 0.956]) s += `<line class="esq-aro" x1="${CX - r}" y1="${y(h)}" x2="${CX + r}" y2="${y(h)}"/>`;
    s += `<line class="esq-aro" x1="${CX - r}" y1="${y(H - 0.5)}" x2="${CX - r}" y2="${y(H - 1.456)}"/><line class="esq-aro" x1="${CX + r}" y1="${y(H - 0.5)}" x2="${CX + r}" y2="${y(H - 1.456)}"/>`;
    s += `<line class="esq-fuste" x1="${xl}" y1="${y(H)}" x2="${xr}" y2="${y(H)}"/><line class="esq-pararrayos" x1="${CX}" y1="${y(H)}" x2="${CX}" y2="${y(H + 2)}"/>`;
  } else {
    // monopolo: diámetros de los tramos del perfil (cm a las alturas en cm), o un fuste de 1,1 a 0,5 m
    const tr = (perfil?.datos?.tramos || []).map((t) => ({ h: numeroCampo(t.altura) / 100, d: numeroCampo(t.ancho) / 100 })).filter((t) => t.h != null && !isNaN(t.h) && t.d > 0).sort((a, b) => a.h - b.h);
    const pts = tr.length >= 2 ? tr : [{ h: 0, d: 0.6 + H * 0.012 }, { h: H, d: 0.5 }];
    media = (h) => { for (let i = 1; i < pts.length; i++) if (h <= pts[i].h) { const a = pts[i - 1], b = pts[i]; return (a.d + (b.d - a.d) * ((h - a.h) / Math.max(0.01, b.h - a.h))) / 2; } return pts[pts.length - 1].d / 2; };
    const hs = [0, ...pts.map((t) => t.h), H].filter((h, i, l) => l.indexOf(h) === i).sort((a, b) => a - b);
    s += `<path class="esq-mono" d="M${hs.map((h) => `${CX - m(media(h))} ${y(h)}`).join("L")}L${[...hs].reverse().map((h) => `${CX + m(media(h))} ${y(h)}`).join("L")}Z"/>`;
    for (const t of pts.slice(1, -1)) s += `<line class="esq-trav" x1="${CX - m(media(t.h))}" y1="${y(t.h)}" x2="${CX + m(media(t.h))}" y2="${y(t.h)}"/>`;
    s += `<line class="esq-pararrayos" x1="${CX}" y1="${y(H)}" x2="${CX}" y2="${y(H + 2)}"/>`;
  }
  s += `<line class="esq-suelo" x1="${CX - m(6)}" y1="${suelo}" x2="${CX + m(6)}" y2="${suelo}"/>`;
  // cotas: la punta y cada altura con objetos
  const cotas = [...new Set([H, ...alts].map((h) => Math.round(h * 100) / 100))].sort((a, b) => b - a);
  let ultY = -99;
  for (const h of cotas) {
    const yy = Math.max(y(h), ultY + 13); ultY = yy;
    s += `<g class="esq-cota"><text x="2" y="${yy - 3}">+${f2(h)}</text><path d="M38 ${y(h) - 6}h12l-6 6z"/><line x1="2" y1="${y(h)}" x2="${CX - m(2.6)}" y2="${y(h)}"/></g>`;
  }
  // objetos a escala real: antenas en sus soportes (a 0,6 m de la cara), radios pegados a la estructura
  // (otro grupo a la misma altura va debajo), radioenlaces en la cara; con 3 o más, uno se ve de frente
  const lista = [...objs].sort((a, b) => (Number(b.altura) || 0) - (Number(a.altura) || 0));
  const porAlt = new Map();
  for (const x of lista) { const k = Math.round((Number(x.altura) || 0) * 10); if (!porAlt.has(k)) porAlt.set(k, []); porAlt.get(k).push(x); }
  let simb = "", etq = "", etqY = -99;
  for (const grupo of porAlt.values()) {
    const h = Number(grupo[0].altura) || 0, yc = y(h), mh = media(h);
    let antOff = mh + 0.6, radioBaja = 0;
    for (const x of grupo) {
      const t = tipoDeObjeto(x, cat), d = dimsDe(x), n = Math.max(1, Number(x.cantidad) || 1);
      const pend = x.estado === "propuesto" ? " pend" : x.estado === "retiro_propuesto" ? " retiro" : "";
      const rect = (cx, cy, w, hh, cls = "") => `<rect${cls ? ` class="${cls}"` : ""} x="${cx - w / 2}" y="${cy - hh / 2}" width="${w}" height="${hh}" rx="${Math.min(w, hh) * 0.12}"/>`;
      let g = "", cyT = yc;
      if (t === "Radioenlace") {
        // la parte curva (el plato) mira a la estructura; la boca, hacia afuera
        const r = m((d.diam || 60) / 200), off = CX + m(mh + 0.1) + r * 0.45;
        g = `<path d="M${off} ${yc - r}a${r * 0.45} ${r} 0 0 0 0 ${r * 2}z"/><line x1="${CX + m(mh)}" y1="${yc}" x2="${off - r * 0.45}" y2="${yc}"/>`;
      } else if (t === "Radio") {
        const w = m((d.ancho || 350) / 1000), hh = m((d.alto || 450) / 1000), cy = yc + m(radioBaja) ;
        const dx = m(mh) + w / 2 + m(0.03);
        g = rect(CX - dx, cy, w, hh) + (n > 1 ? rect(CX + dx, cy, w, hh) : "") + (n > 2 ? rect(CX, cy, w, hh, "frente") : "");
        cyT = cy;
        radioBaja += (d.alto || 450) / 1000 + 0.15;
      } else if (t === "Cámara") {
        g = `<circle cx="${CX + m(mh + 0.2)}" cy="${yc}" r="${m(0.12)}"/>`;
      } else {
        const w = m((d.ancho || 450) / 1000), hh = m((d.alto || 2000) / 1000), dx = m(antOff) + w / 2;
        g = rect(CX - dx, yc, w, hh) + (n > 1 ? rect(CX + dx, yc, w, hh) : "") + (n > 2 ? rect(CX, yc, w, hh, "frente") : "")
          + `<line x1="${CX - m(mh)}" y1="${yc}" x2="${CX - dx + w / 2}" y2="${yc}"/>${n > 1 ? `<line x1="${CX + m(mh)}" y1="${yc}" x2="${CX + dx - w / 2}" y2="${yc}"/>` : ""}`;
        antOff += (d.ancho || 450) / 1000 + 0.25;
      }
      // zona para tocar, más grande que el objeto (los radios a escala son chiquitos)
      simb += `<g class="esq-obj${pend}${String(x.id) === String(selId) ? " sel" : ""}" data-esq-obj="${x.id}"><rect class="toque" x="${CX - m(mh + 2.5)}" y="${cyT - 6}" width="${m(2 * (mh + 2.5))}" height="12"/>${g}</g>`;
    }
    // la empresa (o empresas) de ese sector
    const emps = [...new Set(grupo.map((x) => x.empresa).filter(Boolean))];
    const sel = grupo.some((x) => String(x.id) === String(selId));
    const ty = Math.max(yc, etqY + 16); etqY = ty;
    etq += `<g class="esq-etq${sel ? " sel" : ""}" data-esq-obj="${(grupo.find((x) => String(x.id) === String(selId)) || grupo[0]).id}"><path d="M${CX + m(mh + 3.2)} ${yc}L${CX + m(6.4)} ${ty}H${CX + m(6.8)}"/><text x="${CX + m(7)}" y="${ty}" dominant-baseline="central">${esc(emps.join(" · ") || "—")}</text></g>`;
  }
  const alto = Math.max(suelo, etqY + 10) + 16;
  const top = y(H + 3);
  const yo0 = alts.length ? Math.max(0, Math.min(top, y(Math.max(...alts)) - 30)) : 0, yo1 = alts.length ? Math.min(alto, Math.max(etqY + 14, y(Math.min(...alts)) + 40)) : alto;
  const vbObj = alts.length && (yo1 - yo0) < alto * 0.7 ? `0 ${Math.round(yo0)} ${ESQ_W} ${Math.round(Math.max(yo1 - yo0, 200))}` : `0 0 ${ESQ_W} ${alto}`;
  return { svg: `<svg class="esq-svg" viewBox="${vbObj}" data-vb="0 0 ${ESQ_W} ${alto}" data-vb-obj="${vbObj}" preserveAspectRatio="xMidYMin meet" role="img" aria-label="Esquema de elevación de ${esc(o.codigo)}">${s}${etq}${simb}</svg>`, alto };
}
async function abrirObjetos(o) {
  const p = pantallaMedicion();
  p.innerHTML = `${barraMed(`Cargas reales · ${esc(o.codigo)}`, "Volver", `<button class="boton boton-chico" type="button" id="ob-catalogo">Catálogo</button>`)}<div class="med-cuerpo"><p class="nota">Cargando…</p></div>`;
  p.querySelector("[data-volver]").onclick = cerrarMedicion;
  $("#ob-catalogo", p).onclick = () => abrirCatalogo(() => abrirObjetos(o));
  let datos, cat;
  await cargarPerfiles(true).catch(() => {});   // al día: si se acaba de crear el perfil de la licitación, lo toma
  const [{ perfil, por }] = await Promise.all([perfilDeEstructura(o),
    S.api.objetos(o.id).then((d) => (datos = d)).catch((e) => (datos = { error: e.message })),
    S.api.catalogo().then((c) => (cat = c)).catch(() => (cat = [])), cargarEmpresas()]);
  if (p.hidden) return;
  const cuerpo = p.querySelector(".med-cuerpo");
  if (datos.error) {
    cuerpo.innerHTML = `<p class="error">${datos.error === "FALTA_PARTE51" ? "Para las cargas reales falta preparar la base (db/esquema.sql)." : esc(datos.error)}</p>`;
    return;
  }
  const oficina = !!datos.oficina, yo = datos.yo || S.perfil?.nombre || "";
  const objs = datos.objetos || [];
  const instalados = objs.filter((x) => x.estado === "instalado" || x.estado === "retiro_propuesto");
  const pendientes = objs.filter((x) => x.estado === "propuesto" || x.estado === "retiro_propuesto");
  const propia = empresaPropia();
  const C = { perfil, empresa: oficina ? "" : propia, tipo: "", editando: null, formAbierto: false, sel: null, zoom: false };
  cuerpo.classList.add("ob-ancho");
  const empresas = [...new Set([...nombresEmpresas(), ...cat.flatMap(empresasDe), ...objs.map((x) => x.empresa)].filter((e) => e && !/^sin empresa$/i.test(e)))];
  const desc = (x) => `${numero(Number(x.cantidad) || 0, 0)} × ${esc(x.nombre)}${x.altura != null && x.altura !== "" ? ` a ${numero(Number(x.altura), Number.isInteger(Number(x.altura)) ? 0 : 1)} m` : ""}`;
  const filaInst = (x) => {
    const pt = x.peso != null && x.peso !== "" ? Number(x.peso) * (Number(x.cantidad) || 0) : null;
    const accion = x.estado === "retiro_propuesto" ? `<span class="ob-estado">retiro propuesto</span>`
      : oficina ? `<span class="ob-botones"><button type="button" class="boton boton-chico" data-editar-obj="${x.id}">Editar</button><button type="button" class="boton boton-chico" data-retirar="${x.id}">Retirar</button></span>`
      : esAntel(x.empresa) ? `<button type="button" class="boton boton-chico" data-retirar="${x.id}">Proponer retiro</button>` : "";
    return `<tr data-fila-obj="${x.id}" class="${x.estado === "retiro_propuesto" ? "ob-pend " : ""}${String(x.id) === String(C.sel) ? "sel" : ""}"><td>${x.altura ?? "—"}</td><td><b>${esc(x.nombre)}</b>${textoDims(dimsDe(x)) ? `<small>${esc(textoDims(dimsDe(x)))}</small>` : ""}</td><td>${numero(Number(x.cantidad) || 0, 0)}</td>
      <td>${x.peso != null && x.peso !== "" ? pesoTxt(x.peso) : '<span class="falta">sin peso</span>'}</td><td>${pt == null ? "—" : kg(pt)}</td>
      <td><small>${esc(x.cargado_por || "")}${x.cargado ? `<br>${fecha(String(x.cargado).slice(0, 10))}` : ""}</small></td><td>${accion}</td></tr>`;
  };
  const porEmpresa = (lista) => {
    const g = new Map();
    for (const x of lista) { if (!g.has(x.empresa)) g.set(x.empresa, []); g.get(x.empresa).push(x); }
    return [...g.entries()].sort(([a], [b]) => (esAntel(b) - esAntel(a)) || a.localeCompare(b, "es"));
  };
  const pintar = () => {
    const cmpReal = instalados.map(objComoCarga), cmpProp = [...instalados.filter((x) => x.estado !== "retiro_propuesto"), ...objs.filter((x) => x.estado === "propuesto")].map(objComoCarga);
    // primero la empresa, después el tipo: el objeto se elige solo entre los del catálogo que cumplen las dos
    const catEmp = cat.filter((c) => usaEmpresa(c, C.empresa));
    const tipos = [...new Set([...catEmp.map((c) => c.tipo || "Otro")])].sort((a, b) => TIPOS_OBJETO.indexOf(a) - TIPOS_OBJETO.indexOf(b));
    if (C.tipo && !tipos.includes(C.tipo)) C.tipo = "";
    const catFil = catEmp.filter((c) => !C.tipo || (c.tipo || "Otro") === C.tipo);
    const esqObjs = [...instalados, ...objs.filter((x) => x.estado === "propuesto")];
    const selObj = objs.find((x) => String(x.id) === String(C.sel));
    cuerpo.innerHTML = `<div class="ob-layout">
      <aside class="ob-esq" id="ob-esq">
        <div class="ob-esq-dibujo">${esquemaElevacion(o, C.perfil, esqObjs, cat, C.sel).svg}</div>
        <div class="ob-esq-botones"><button type="button" class="boton boton-chico" id="esq-mas" title="Acercar">+</button><button type="button" class="boton boton-chico" id="esq-menos" title="Alejar">−</button><button type="button" class="boton boton-chico" id="esq-todo" title="Ver toda la estructura o solo la zona con objetos">${C.vista === "todo" ? "Objetos" : "Todo"}</button></div>
        ${selObj ? `<div class="ob-esq-info"><b>${esc(selObj.empresa)}</b>${esAntel(selObj.empresa) ? "" : " <small>cositio</small>"} <br>${numero(Number(selObj.cantidad) || 0, 0)} × ${esc(selObj.nombre)} · ${selObj.altura ?? "—"} m${selObj.peso != null && selObj.peso !== "" ? ` · ${pesoTxt(selObj.peso)} c/u` : ""}${selObj.estado === "propuesto" ? " · <i>propuesto</i>" : selObj.estado === "retiro_propuesto" ? " · <i>retiro propuesto</i>" : ""}${textoDims(dimsDe(selObj)) ? `<br><small>${esc(textoDims(dimsDe(selObj)))}</small>` : ""}</div>`
          : `<p class="ob-esq-ayuda">Tocá un objeto de la lista o del dibujo para marcarlo.</p>`}
        <p class="ob-esq-ayuda">${C.perfil ? `Estructura según el perfil «${esc(C.perfil.nombre)}».` : `Sin perfil: ${tipoEstructura(o) === "mastil" ? "riendas, antirrotores y cara como el Prosecco de 100 m" : "fuste de 1,1 a 0,5 m"}, llevado a ${numero(alturaMetros(o) || 0, 0)} m.`}</p>
        ${vientoHtml(instalados, C.perfil, cat)}
      </aside>
      <div class="ob-mini-ancla"><button type="button" class="ob-mini" id="ob-mini" aria-label="Volver al esquema" tabindex="-1"></button></div>
      <div class="ob-principal">
      <p class="nota">${oficina ? `Los objetos de cositio los carga la oficina; los de ${esc(propia)} también se pueden proponer desde afuera y quedan pendientes hasta aprobarlos.`
        : `Podés proponer instalar o retirar objetos de ${esc(propia)}. La oficina de mantenimiento los aprueba.`}</p>
      ${pendientes.length ? `<h3>Pendientes de aprobar (${pendientes.length})</h3><ul class="ob-pendientes">${[...pendientes].sort((a, b) => (Number(b.altura) || 0) - (Number(a.altura) || 0)).map((x) => `<li>
        <span><b>${x.estado === "propuesto" ? "Instalar" : "Retirar"}</b> ${desc(x)} <span class="med-chip">${esc(x.empresa)}</span><br><small>Propuesto por ${esc(x.propuesto_por || "—")}${x.propuesto ? `, ${fechaHora(x.propuesto)}` : ""}${x.nota ? ` · ${esc(x.nota)}` : ""}</small></span>
        <span class="ob-botones">${oficina ? `<button type="button" class="boton boton-chico boton-primario" data-resolver="${x.id}:1">Aprobar</button><button type="button" class="boton boton-chico" data-resolver="${x.id}:0">Rechazar</button>`
          : x.estado === "propuesto" && x.propuesto_por === yo ? `<button type="button" class="boton boton-chico" data-retirar="${x.id}">Cancelar</button>` : '<small class="nota">esperando a la oficina</small>'}</span></li>`).join("")}</ul>` : ""}
      <div class="ob-titulo-inst"><h3>Instalados</h3><button type="button" class="boton boton-primario boton-chico" id="ob-abrir-form">${oficina ? "+ Agregar objeto" : "+ Proponer objeto"}</button></div>
      ${instalados.length ? porEmpresa(instalados).map(([emp, l]) => `<h4 class="ob-empresa">${esc(emp)} <small>${esAntel(emp) || /^sin empresa$/i.test(emp) ? "" : "cositio"}</small></h4>
        <div class="med-cargas-caja"><table class="med-geo tabla-cargas tabla-obj"><thead><tr><th>Altura (m)</th><th>Objeto</th><th>Cant.</th><th>Peso unit.</th><th>Peso total</th><th>Cargado por</th><th></th></tr></thead>
        <tbody>${[...l].sort((a, b) => (Number(b.altura) || 0) - (Number(a.altura) || 0)).map(filaInst).join("")}</tbody></table></div>`).join("")
        : `<p class="nota">Todavía no hay objetos cargados en esta estructura.</p>`}
      <div class="ob-modal" id="ob-modal" ${C.formAbierto ? "" : "hidden"}><div class="ob-dialogo" role="dialog" aria-modal="true" aria-labelledby="ob-titulo">
      <div class="ob-dialogo-barra"><h3 id="ob-titulo">${C.editando ? `Editar: ${esc(C.editando.nombre)}` : oficina ? "Agregar objeto" : `Proponer instalar un objeto de ${esc(propia)}`}</h3><button type="button" class="boton boton-chico" id="ob-cerrar-form" aria-label="Cerrar">${ICO_CERRAR}</button></div>
      <form class="form ob-form" id="ob-form" novalidate>
        <div class="dos"><label>Empresa<select name="empresa" ${oficina ? "" : "disabled"}>${(oficina ? ["", ...empresas] : [propia]).map((e) => `<option value="${esc(e)}" ${e === C.empresa ? "selected" : ""}>${esc(e) || "— elegí —"}</option>`).join("")}</select></label>
        <label>Tipo<select name="tipo"><option value="">${tipos.length ? "— todos —" : "—"}</option>${tipos.map((t) => `<option ${t === C.tipo ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label></div>
        <label>Objeto<select name="objeto"><option value="">${catFil.length ? `— ${catFil.length} en el catálogo —` : "— no hay en el catálogo —"}</option>${catFil.map((c) => `<option value="${c.id}">${esc(c.nombre)}${c.peso != null ? ` · ${pesoTxt(c.peso)}` : ""}</option>`).join("")}<option value="otro">Otro (escribir)</option></select></label>
        <label class="ob-nombre" hidden>Nombre del objeto<input name="nombre" autocomplete="off"></label>
        <div class="tres"><label>Altura (m)<input name="altura" inputmode="decimal"></label><label>Cantidad<input name="cantidad" inputmode="numeric" value="1"></label><label>Peso unit. (kg)<input name="peso" inputmode="decimal"></label></div>
        ${camposDims()}
        <label>Nota (opcional)<input name="nota" autocomplete="off" placeholder="Ej. sector, orden de trabajo"></label>
        <p class="error" id="ob-error" hidden></p>
        <div class="dos"><button class="boton" type="button" id="ob-cancelar">Cancelar</button><button class="boton boton-primario" type="submit">${C.editando ? "Guardar cambios" : oficina ? "Instalar" : "Proponer instalación"}</button></div>
      </form></div></div>
      <h3>Total instalado</h3>
      <div id="cg-cmp">${resumenCargasHtml(cmpReal, objs.some((x) => x.estado === "propuesto" || x.estado === "retiro_propuesto") ? cmpProp : null)}</div>
      <h3>Perfil de la estructura</h3>${elegirPerfilHtml(o, C.perfil, perfil, por)}
      <details class="ob-registro" ${datos.registro?.length ? "" : "hidden"}><summary>Registro (${datos.registro?.length || 0})</summary>
        <ul>${(datos.registro || []).map((r) => `<li><small>${fechaHora(r.cuando)}</small> <b>${esc(r.quien || "—")}</b> ${esc(ACCIONES_OBJ[r.accion] || r.accion)} ${esc(r.detalle || "")}</li>`).join("")}</ul></details>
      </div></div>`;
    enlazar();
    enlazarEsquema();
  };
  const enlazar = () => {
    enlazarElegirPerfil(p, o, C, pintar, () => abrirObjetos(o));
    const f = $("#ob-form", p);
    const elegido = () => cat.find((c) => String(c.id) === f.objeto.value);
    const dimsSegunTipo = () => ajustarDims(f, elegido()?.tipo || C.tipo || (C.editando ? cat.find((c) => String(c.id) === String(C.editando.objeto_id))?.tipo : "") || "");
    const volverAlForm = () => { pintar(); };
    f.empresa.onchange = () => { C.empresa = f.empresa.value; volverAlForm(); };
    f.tipo.onchange = () => { C.tipo = f.tipo.value; volverAlForm(); $("#ob-form [name=objeto]", p)?.focus(); };
    f.objeto.onchange = () => {
      const c = elegido(), otro = f.objeto.value === "otro";
      $(".ob-nombre", p).hidden = !otro;
      if (c) { f.peso.value = c.peso ?? ""; ponerDims(f, dimsDe(c)); }
      dimsSegunTipo();
      if (otro) f.nombre.focus();
    };
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const err = $("#ob-error", p), mal = (t, el) => { err.textContent = t; err.hidden = false; el?.focus(); };
      err.hidden = true;
      const c = elegido(), empresa = oficina ? f.empresa.value : propia;
      const nombre = c ? c.nombre : f.nombre.value.trim();
      if (!empresa) return mal("Elegí la empresa.", f.empresa);
      if (!nombre) return mal(f.objeto.value === "otro" ? "Escribí el nombre del objeto." : "Elegí el objeto del catálogo, o «Otro».", f.objeto.value === "otro" ? f.nombre : f.objeto);
      if (numCarga(f.altura.value) == null) return mal("Falta la altura.", f.altura);
      const cant = numCarga(f.cantidad.value);
      if (!cant || cant < 0) return mal("La cantidad tiene que ser 1 o más.", f.cantidad);
      const b = f.querySelector("button[type=submit]"); b.disabled = true;
      try {
        const datosObj = { empresa, nombre, objeto_id: c?.id ?? (C.editando && f.objeto.value === "otro" ? null : C.editando?.objeto_id ?? null), altura: numCarga(f.altura.value), cantidad: cant,
          peso: numCarga(f.peso.value), nota: f.nota.value.trim() };
        const dm = leerDims(f); Object.assign(datosObj, { ancho_mm: dm.ancho_mm, prof_mm: dm.prof_mm, alto_mm: dm.alto_mm, diametro_cm: dm.diametro_cm, medidas: dm.texto });
        if (C.editando) { await S.api.objetoEditar(C.editando.id, datosObj); aviso(`${nombre}: cambios guardados`); }
        else {
          await S.api.objetoAgregar(o.id, datosObj);
          aviso(oficina ? `${nombre}: instalado` : `${nombre}: propuesto; queda pendiente hasta que lo apruebe la oficina`);
        }
        abrirObjetos(o);
      } catch (e) { mal(sinRed(e) ? "Sin conexión: no se guardó." : e.message); b.disabled = false; }
    };
    if (C.editando && !C.lleno) {
      const x = C.editando, enCat = cat.find((c) => String(c.id) === String(x.objeto_id) && c.nombre === x.nombre);
      C.lleno = true;
      if (enCat) f.objeto.value = String(enCat.id); else { f.objeto.value = "otro"; $(".ob-nombre", p).hidden = false; f.nombre.value = x.nombre; }
      f.altura.value = x.altura ?? ""; f.cantidad.value = x.cantidad ?? 1; f.peso.value = x.peso ?? ""; ponerDims(f, dimsDe(x)); f.nota.value = x.nota || "";
    }
    dimsSegunTipo();
    const cerrarForm = () => { C.editando = null; C.lleno = false; C.formAbierto = false; C.empresa = oficina ? "" : propia; C.tipo = ""; pintar(); };
    $("#ob-cancelar", p)?.addEventListener("click", cerrarForm);
    $("#ob-cerrar-form", p)?.addEventListener("click", cerrarForm);
    $("#ob-modal", p)?.addEventListener("click", (ev) => { if (ev.target.id === "ob-modal") cerrarForm(); });
    $("#ob-modal", p)?.addEventListener("keydown", (ev) => { if (ev.key === "Escape") cerrarForm(); });
    $("#ob-abrir-form", p)?.addEventListener("click", () => { C.formAbierto = true; C.editando = null; C.lleno = false; pintar(); setTimeout(() => $("#ob-form [name=" + (oficina ? "empresa" : "tipo") + "]", p)?.focus(), 30); });
    p.querySelectorAll("[data-editar-obj]").forEach((b) => (b.onclick = () => {
      const x = objs.find((y) => String(y.id) === b.dataset.editarObj);
      const enCat = cat.find((c) => String(c.id) === String(x.objeto_id));
      C.editando = x; C.lleno = false; C.empresa = x.empresa; C.tipo = enCat ? enCat.tipo || "Otro" : ""; C.formAbierto = true;
      pintar();
    }));
    p.querySelectorAll("[data-retirar]").forEach((b) => (b.onclick = async () => {
      const x = objs.find((y) => String(y.id) === b.dataset.retirar);
      const pregunta = x.estado === "propuesto" ? `¿Cancelar tu propuesta de instalar ${x.nombre}?`
        : oficina ? `¿Retirar ${x.cantidad} × ${x.nombre} (${x.empresa})? Queda en el registro.` : `¿Proponer retirar ${x.cantidad} × ${x.nombre}? La oficina lo tiene que aprobar.`;
      if (!(await confirmar(pregunta))) return;
      try { await S.api.objetoRetirar(x.id); aviso(x.estado === "propuesto" ? "Propuesta cancelada" : oficina ? "Retirado" : "Retiro propuesto"); abrirObjetos(o); }
      catch (e) { aviso(e.message, true, 8000); }
    }));
    p.querySelectorAll("[data-resolver]").forEach((b) => (b.onclick = async () => {
      const [id, ap] = b.dataset.resolver.split(":"), x = objs.find((y) => String(y.id) === id), aprobar = ap === "1";
      const nota = aprobar ? "" : (await pedirTexto("Motivo del rechazo (opcional):")) ?? null;
      if (nota === null) return;
      try { await S.api.objetoResolver(x.id, aprobar, nota); aviso(aprobar ? "Propuesta aprobada" : "Propuesta rechazada"); abrirObjetos(o); }
      catch (e) { aviso(e.message, true, 8000); }
    }));
  };
  // el esquema: tocar un objeto (en la lista o en el dibujo) lo marca; + / − / Todo para el zoom.
  // En el celular va arriba y se achica al bajar por la lista (tocándolo vuelve a crecer).
  const enlazarEsquema = () => {
    const esq = $("#ob-esq", p), svg = $(".esq-svg", p);
    if (!esq || !svg) return;
    const todo = svg.dataset.vb.split(" ").map(Number);
    // el viewBox siempre con la proporción del dibujo en pantalla (agranda lo que haga falta alrededor del centro)
    const ajustar = (vb) => { const r = svg.getBoundingClientRect(); if (!r.width || !r.height) return vb; const a = r.height / r.width;
      let [x, yy, w, h] = vb; if (h / w > a) { const w2 = h / a; x -= (w2 - w) / 2; w = w2; } else { const h2 = w * a; yy -= (h2 - h) / 2; h = h2; } return [x, yy, w, h]; };
    // los textos y las líneas mantienen su tamaño en pantalla con cualquier zoom (--k: unidades por píxel)
    const ponerVb = (vb, crudo) => { const v = crudo ? vb : ajustar(vb); C.vb = v; svg.setAttribute("viewBox", v.map((n) => Math.round(n * 10) / 10).join(" "));
      const r = svg.getBoundingClientRect(); if (r.width) svg.style.setProperty("--k", (v[2] / r.width).toFixed(4)); };
    const animar = (dest) => {
      const ini = (svg.getAttribute("viewBox") || "").split(" ").map(Number), t0 = performance.now(), fin = ajustar(dest);
      const paso = (t) => { const k = Math.min(1, (t - t0) / 260), e = 1 - (1 - k) ** 3; ponerVb(ini.map((v, i) => v + (fin[i] - v) * e), true); if (k < 1) requestAnimationFrame(paso); };
      requestAnimationFrame(paso);
    };
    const aObjeto = (id, animado = true) => {
      const g = svg.querySelector(`.esq-obj[data-esq-obj="${id}"]`), e = svg.querySelector(`.esq-etq[data-esq-obj="${id}"]`);
      if (!g) return;
      const b1 = g.getBBox(), b2 = e ? e.getBBox() : b1;
      const x0 = Math.min(b1.x, b2.x) - 14, x1 = Math.max(b1.x + b1.width, b2.x + b2.width) + 10, cy = (b1.y + b1.height / 2 + b2.y + b2.height / 2) / 2;
      const dib = $(".ob-esq-dibujo", p) || esq;
      const w = Math.max(x1 - x0, 150), h = w * (dib.clientHeight / Math.max(1, dib.clientWidth)) || w * 1.2;
      const dest = [Math.max(0, x0 - (w - (x1 - x0)) / 2), cy - h / 2, w, h];
      animado ? animar(dest) : ponerVb(dest);
    };
    const vbObj = svg.dataset.vbObj.split(" ").map(Number);
    if (C.vb) ponerVb(C.vb, true); else ponerVb(C.vista === "todo" ? todo : vbObj);
    // si cambia el tamaño del recuadro (se achica al bajar en el celular), se mantiene el centro
    new ResizeObserver(() => {
      if (!svg.isConnected) return;
      ponerVb(vbAhoraR());
    }).observe(svg);
    $("#esq-todo", p).onclick = (ev) => { C.vista = C.vista === "todo" ? "obj" : "todo"; ev.currentTarget.textContent = C.vista === "todo" ? "Objetos" : "Todo"; animar(C.vista === "todo" ? todo : vbObj); };
    const escala = (f) => { const vb = (svg.getAttribute("viewBox") || "").split(" ").map(Number), cx = vb[0] + vb[2] / 2, cy = vb[1] + vb[3] / 2;
      const w = Math.min(todo[2] * 1.2, Math.max(60, vb[2] * f)), h = vb[3] * (w / vb[2]); animar([cx - w / 2, cy - h / 2, w, h]); };
    $("#esq-mas", p).onclick = () => escala(0.6);
    $("#esq-menos", p).onclick = () => escala(1 / 0.6);
    const elegir = (id, desdeDibujo) => {
      C.sel = String(C.sel) === String(id) ? null : String(id);
      C.irA = C.sel; C.aFila = desdeDibujo && C.sel;
      pintar();
    };
    // celular: cuando el esquema queda arriba, fuera de la vista, se ve uno chico fijo (encima de la lista, sin correrla)
    const mini = $("#ob-mini", p);
    if (mini) {
      const cl = svg.cloneNode(true); cl.removeAttribute("id"); cl.removeAttribute("role"); cl.removeAttribute("aria-label"); cl.setAttribute("aria-hidden", "true"); cl.classList.replace("esq-svg", "esq-mini"); cl.setAttribute("viewBox", vbObj.join(" ")); cl.setAttribute("preserveAspectRatio", "xMidYMid meet");
      const info = $(".ob-esq-info", p);
      mini.replaceChildren(cl); mini.insertAdjacentHTML("beforeend", `<span class="ob-mini-info">${info ? info.innerHTML.split("<br>").slice(0, 2).join(" · ") : "<small>Tocá un objeto de la lista para marcarlo acá. Tocá el dibujo para volver al esquema.</small>"}</span>`);
      const k = () => { const r = cl.getBoundingClientRect(); if (r.width) cl.style.setProperty("--k", Math.max(vbObj[2] / r.width, vbObj[3] / r.height).toFixed(4)); };
      mini.onclick = () => cuerpo.scrollTo({ top: 0, behavior: "smooth" });
      C.miniK = k; revisarMini();
    }
    if (C.irA) { const id = C.irA; C.irA = null; requestAnimationFrame(() => aObjeto(id)); }
    if (C.aFila) { const id = C.aFila; C.aFila = null; p.querySelector(`tr[data-fila-obj="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
    function vbAhoraR() { return (svg.getAttribute("viewBox") || "").split(" ").map(Number); }
    // paneo: arrastrar con el dedo, con el botón izquierdo o con la rueda apretada; acercar: rueda o dos dedos
    const vbAhora = () => (svg.getAttribute("viewBox") || "").split(" ").map(Number);
    const punteros = new Map(); let arrastre = null, movio = false;
    svg.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0 && ev.button !== 1) return;
      if (ev.button === 1) ev.preventDefault();
      punteros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      svg.setPointerCapture(ev.pointerId);
      movio = false;
      arrastre = { vb: vbAhora(), pts: new Map([...punteros].map(([k, v]) => [k, { ...v }])) };
    });
    svg.addEventListener("pointermove", (ev) => {
      if (!punteros.has(ev.pointerId) || !arrastre) return;
      punteros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const r = svg.getBoundingClientRect(), vb0 = arrastre.vb, k = vb0[2] / r.width;
      const lista = [...punteros.entries()], ini = (id) => arrastre.pts.get(id);
      if (lista.length === 1) {
        const [id, p1] = lista[0], p0 = ini(id); if (!p0) return;
        const dx = p1.x - p0.x, dy = p1.y - p0.y;
        if (!movio && Math.hypot(dx, dy) < 5) return;
        movio = true; ponerVb([vb0[0] - dx * k, vb0[1] - dy * k, vb0[2], vb0[3]], true);
      } else if (lista.length >= 2) {
        const [[ia, a], [ib, b]] = lista, a0 = ini(ia), b0 = ini(ib); if (!a0 || !b0) return;
        movio = true;
        const f = Math.hypot(a0.x - b0.x, a0.y - b0.y) / Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
        const c0 = aUnidadesVb(vb0, r, (a0.x + b0.x) / 2, (a0.y + b0.y) / 2), w = Math.min(todo[2] * 1.5, Math.max(30, vb0[2] * f)), h = vb0[3] * (w / vb0[2]);
        const cx = ((a.x + b.x) / 2 - r.left) / r.width, cy = ((a.y + b.y) / 2 - r.top) / r.height;
        ponerVb([c0.x - w * cx, c0.y - h * cy, w, h], true);
      }
    });
    const aUnidadesVb = (vb, r, px, py) => ({ x: vb[0] + ((px - r.left) / r.width) * vb[2], y: vb[1] + ((py - r.top) / r.height) * vb[3] });
    const soltar = (ev) => { punteros.delete(ev.pointerId); arrastre = punteros.size ? { vb: vbAhora(), pts: new Map([...punteros].map(([k, v]) => [k, { ...v }])) } : null; };
    svg.addEventListener("pointerup", soltar); svg.addEventListener("pointercancel", soltar);
    svg.addEventListener("auxclick", (ev) => ev.preventDefault());
    svg.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      const r = svg.getBoundingClientRect(), vb = vbAhora(), f = Math.exp(ev.deltaY * 0.0015);
      const c = aUnidadesVb(vb, r, ev.clientX, ev.clientY), w = Math.min(todo[2] * 1.5, Math.max(30, vb[2] * f)), h = vb[3] * (w / vb[2]);
      const fx = (ev.clientX - r.left) / r.width, fy = (ev.clientY - r.top) / r.height;
      ponerVb([c.x - w * fx, c.y - h * fy, w, h], true);
    }, { passive: false });
    svg.addEventListener("click", (ev) => { if (movio) { movio = false; return; } const g = ev.target.closest("[data-esq-obj]"); if (g) elegir(g.dataset.esqObj, true); else if (C.sel) elegir(C.sel); });
    p.querySelectorAll("tr[data-fila-obj]").forEach((tr) => tr.addEventListener("click", (ev) => { if (!ev.target.closest("button")) elegir(tr.dataset.filaObj, false); }));
  };
  // el chico aparece cuando el esquema grande ya pasó (solo en el celular); mostrarlo no cambia el alto de nada
  const revisarMini = () => {
    const esq = $("#ob-esq", p), mini = $("#ob-mini", p);
    if (!esq || !mini) return;
    const ver = !matchMedia("(min-width: 980px)").matches && cuerpo.scrollTop > esq.offsetHeight - 60;
    if (ver !== mini.classList.contains("ver")) { mini.classList.toggle("ver", ver); mini.tabIndex = ver ? 0 : -1; if (ver) C.miniK?.(); }
  };
  cuerpo.addEventListener("scroll", revisarMini, { passive: true });
  pintar();
}
// catálogo de objetos (Ajustes): cualquier editor agrega, cambia o elimina; queda registrado quién
async function abrirCatalogo(volver, filtro = { empresa: "", tipo: "", texto: "" }) {
  const p = pantallaMedicion(), puede = editorObra() || editorMant();
  p.innerHTML = `${barraMed("Catálogo de objetos", "Volver", puede ? `<button class="boton boton-primario boton-chico" type="button" id="cat-nuevo">+ Nuevo objeto</button>` : "")}<div class="med-cuerpo"><p class="nota">Cargando…</p></div>`;
  p.querySelector("[data-volver]").onclick = volver;
  let cat, reg = [];
  try { [cat, reg] = await Promise.all([S.api.catalogo(), S.api.registroCatalogo().catch(() => []), cargarEmpresas()]); }
  catch (e) { p.querySelector(".med-cuerpo").innerHTML = `<p class="error">${e.message === "FALTA_PARTE51" ? "Para el catálogo falta preparar la base (db/esquema.sql)." : esc(e.message)}</p>`; return; }
  const empresas = [...new Set([...nombresEmpresas(), ...cat.flatMap(empresasDe)])];
  const F = filtro;
  const pintar = () => {
    const t = normal(F.texto);
    const lista = cat.filter((c) => usaEmpresa(c, F.empresa) && (!F.tipo || (c.tipo || "Otro") === F.tipo)
      && (!t || normal([c.nombre, c.marca, c.modelo, c.dimensiones].join(" ")).includes(t)));
    const grupos = new Map();
    for (const c of lista) { const k = c.tipo || "Otro"; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(c); }
    p.querySelector(".med-cuerpo").innerHTML = `<p class="nota">Equipos que se instalan en las estructuras, con su peso y las empresas que los usan. Al cargar las cargas reales se eligen de acá.${puede ? " Tocá un objeto para cambiarlo." : ""}</p>
      <details class="ob-registro cat-empresas-caja" ${F.verEmpresas ? "open" : ""}><summary>Empresas (${EMPRESAS.length})</summary>
        <ul class="cat-empresas-lista">${EMPRESAS.map((e) => `<li><span><b>${esc(e.nombre)}</b>${e.propia ? ' <span class="med-chip">propia</span>' : ""}
          <small>${e.catalogo ?? 0} en el catálogo · ${e.instalados ?? 0} instalados</small></span>
          ${puede ? `<span class="ob-botones"><button type="button" class="boton boton-chico" data-emp-renombrar="${esc(e.nombre)}">Renombrar</button>${e.propia ? "" : `<button type="button" class="boton boton-chico" data-emp-propia="${esc(e.nombre)}">Hacer propia</button>`}${(e.catalogo || e.instalados) ? "" : `<button type="button" class="boton boton-chico boton-peligro" data-emp-borrar="${esc(e.nombre)}">Eliminar</button>`}</span>` : ""}</li>`).join("")}</ul>
        ${puede ? '<button type="button" class="boton boton-chico" id="cat-emp-nueva">+ Empresa</button>' : ""}
        <p class="nota">La empresa propia (${esc(empresaPropia())}) es la que se puede proponer desde afuera de la oficina. Renombrar a un nombre que ya existe une las dos empresas (por ejemplo, Movistar → Tigo).</p></details>
      <div class="cat-filtros"><select id="cat-f-emp"><option value="">Todas las empresas</option>${empresas.map((e) => `<option ${e === F.empresa ? "selected" : ""}>${esc(e)}</option>`).join("")}</select>
        <select id="cat-f-tipo"><option value="">Todos los tipos</option>${TIPOS_OBJETO.map((x) => `<option ${x === F.tipo ? "selected" : ""}>${x}</option>`).join("")}</select>
        <input id="cat-f-txt" type="search" placeholder="Buscar nombre, marca o modelo" value="${esc(F.texto)}"></div>
      <p class="nota">${lista.length} de ${cat.length} objetos</p>
      ${[...grupos.entries()].sort(([a], [b]) => TIPOS_OBJETO.indexOf(a) - TIPOS_OBJETO.indexOf(b)).map(([tipo, l]) => `<h3>${esc(tipo)} <small class="nota">${l.length}</small></h3>
        <ul class="med-lista cat-lista">${l.map((c) => `<li><button type="button" class="cat-item" data-cat-obj="${c.id}" ${puede ? "" : "disabled"}><span><b>${esc(c.nombre)}</b> ${empresasDe(c).map((e) => `<span class="med-chip">${esc(e)}</span>`).join(" ")}
          <small>${[c.marca, c.modelo && c.modelo !== c.nombre ? c.modelo : "", medidasCat(c), c.peso != null ? pesoTxt(c.peso) : "sin peso", c.nota].filter(Boolean).map(esc).join(" · ")}</small>
          <small class="nota">${c.modificado_por ? `Cambiado por ${esc(c.modificado_por)}${c.modificado ? `, ${fecha(String(c.modificado).slice(0, 10))}` : ""}` : `Agregado por ${esc(c.creado_por || "—")}${c.creado ? `, ${fecha(String(c.creado).slice(0, 10))}` : ""}`}</small></span></button></li>`).join("")}</ul>`).join("")}
      ${reg.length ? `<details class="ob-registro"><summary>Registro del catálogo (${reg.length})</summary><ul>${reg.map((r) => `<li><small>${fechaHora(r.cuando)}</small> <b>${esc(r.quien || "—")}</b> ${esc(ACCIONES_OBJ[r.accion] || r.accion)} ${esc(r.detalle || "")}</li>`).join("")}</ul></details>` : ""}`;
    const q = (id) => $(id, p);
    q("#cat-f-emp").onchange = (e) => { F.empresa = e.target.value; pintar(); };
    q("#cat-f-tipo").onchange = (e) => { F.tipo = e.target.value; pintar(); };
    q("#cat-f-txt").oninput = (e) => { F.texto = e.target.value; const pos = e.target.selectionStart; pintar(); const i = q("#cat-f-txt"); i.focus(); i.setSelectionRange(pos, pos); };
    const empresaHecho = async (fn, msj) => { try { await fn(); aviso(msj); F.verEmpresas = true; abrirCatalogo(volver, F); } catch (e) { aviso(e.message === "FALTA_PARTE57" ? "Para editar las empresas falta actualizar la base (db/esquema.sql)." : e.message, true, 9000); } };
    p.querySelectorAll("[data-emp-renombrar]").forEach((b) => (b.onclick = async () => {
      const viejo = b.dataset.empRenombrar, nuevo = (await pedirTexto(`Nuevo nombre para ${viejo}:`, viejo))?.trim();
      if (!nuevo || nuevo === viejo) return;
      const existe = EMPRESAS.find((e) => e.nombre.toUpperCase() === nuevo.toUpperCase() && e.nombre !== viejo);
      if (existe && !(await confirmar(`Ya existe ${existe.nombre}. ¿Unir ${viejo} con ${existe.nombre}? Los objetos del catálogo y los instalados pasan a ${existe.nombre}.`))) return;
      empresaHecho(() => S.api.empresaGuardar(viejo, nuevo), existe ? `${viejo} unida con ${existe.nombre}` : `${viejo} ahora se llama ${nuevo}`);
    }));
    p.querySelectorAll("[data-emp-propia]").forEach((b) => (b.onclick = async () => {
      const n = b.dataset.empPropia;
      if (!(await confirmar(`¿Hacer de ${n} la empresa propia? Desde afuera de la oficina se van a poder proponer objetos de ${n} (y ya no de ${empresaPropia()}).`))) return;
      empresaHecho(() => S.api.empresaGuardar(n, n, true), `${n} es ahora la empresa propia`);
    }));
    p.querySelectorAll("[data-emp-borrar]").forEach((b) => (b.onclick = async () => {
      const n = b.dataset.empBorrar;
      if ((await confirmar(`¿Eliminar la empresa ${n}?`))) empresaHecho(() => S.api.empresaBorrar(n), `${n} eliminada`);
    }));
    $("#cat-emp-nueva", p)?.addEventListener("click", async () => {
      const n = (await pedirTexto("Nombre de la empresa nueva:"))?.trim();
      if (n) empresaHecho(() => S.api.empresaGuardar(null, n), `${n} agregada`);
    });
    p.querySelectorAll("[data-cat-obj]").forEach((b) => (b.onclick = () => editarObjetoCatalogo(cat.find((c) => String(c.id) === b.dataset.catObj), empresas, () => abrirCatalogo(volver, F))));
  };
  const nuevo = $("#cat-nuevo", p);
  if (nuevo) nuevo.onclick = () => editarObjetoCatalogo({ empresas: F.empresa ? [F.empresa] : [], tipo: F.tipo || "Antena" }, empresas, () => abrirCatalogo(volver, F));
  pintar();
}
function editarObjetoCatalogo(c, empresas, volver) {
  const p = pantallaMedicion(), nuevo = !c.id, elegidas = new Set(empresasDe(c));
  const campo = (k, t, extra = "") => `<label>${t}<input name="${k}" value="${esc(c[k] ?? "")}" autocomplete="off" ${extra}></label>`;
  p.innerHTML = `${barraMed(nuevo ? "Nuevo objeto" : esc(c.nombre), "Catálogo", `<button class="boton boton-primario boton-chico" type="button" id="cat-guardar">Guardar</button>`)}
    <div class="med-cuerpo"><form class="form" id="cat-form" novalidate>
      <fieldset class="cat-empresas"><legend>Empresas que lo usan</legend>
        ${empresas.map((e) => `<label class="check"><input type="checkbox" name="emp" value="${esc(e)}" ${elegidas.has(e) ? "checked" : ""}> ${esc(e)}</label>`).join("")}
        <input name="otra" placeholder="Otra empresa" autocomplete="off"></fieldset>
      <div class="dos"><label>Tipo<select name="tipo">${TIPOS_OBJETO.map((t) => `<option ${t === (c.tipo || "Otro") ? "selected" : ""}>${t}</option>`).join("")}</select></label>${campo("nombre", "Nombre", 'required placeholder="Ej. RRU 5512"')}</div>
      <div class="dos">${campo("marca", "Marca")}${campo("modelo", "Modelo")}</div>
      ${camposDims(dimsDe(c), "", c.tipo)}
      <p class="nota dims-nota">Ancho y profundidad dan la planta; ancho y alto, el alzado.</p><p class="nota dims-nota-re" hidden>El radioenlace se dibuja con su diámetro.</p>
      ${campo("peso", "Peso (kg)", 'inputmode="decimal"')}
      ${campo("nota", "Nota")}
      <p class="error" id="cat-error" hidden></p>
      ${nuevo ? "" : `<p class="nota">Agregado por ${esc(c.creado_por || "—")}${c.modificado_por ? `; último cambio de ${esc(c.modificado_por)}` : ""}. Los cambios quedan en el registro; los objetos ya instalados no cambian.</p>
        <button class="boton boton-peligro" type="button" id="cat-borrar">Eliminar del catálogo</button>`}
    </form></div>`;
  p.querySelector("[data-volver]").onclick = volver;
  const f = $("#cat-form", p), err = $("#cat-error", p);
  ajustarDims(f, f.tipo.value); f.tipo.onchange = () => ajustarDims(f, f.tipo.value);
  $("#cat-guardar", p).onclick = async (ev) => {
    err.hidden = true;
    const emps = [...f.querySelectorAll("[name=emp]:checked")].map((x) => x.value);
    if (f.otra.value.trim()) emps.push(f.otra.value.trim());
    const d = { empresas: [...new Set(emps)], tipo: f.tipo.value, nombre: f.nombre.value.trim(), marca: f.marca.value.trim(), modelo: f.modelo.value.trim(),
      peso: numCarga(f.peso.value), nota: f.nota.value.trim() };
    const dm = leerDims(f); Object.assign(d, { ancho_mm: dm.ancho_mm, prof_mm: dm.prof_mm, alto_mm: dm.alto_mm, diametro_cm: dm.diametro_cm, dimensiones: dm.texto });
    if (!d.empresas.length) { err.textContent = "Marcá al menos una empresa."; err.hidden = false; return; }
    d.empresa = d.empresas[0];   // para una base sin la parte de varias empresas
    if (!d.nombre) { err.textContent = "Falta el nombre."; err.hidden = false; f.nombre.focus(); return; }
    const b = ev.currentTarget; b.disabled = true;
    try {
      if (nuevo) await S.api.catalogoCrear(d); else await S.api.catalogoEditar(c.id, d);
      aviso(nuevo ? `${d.nombre} agregado al catálogo` : `${d.nombre} guardado`); volver();
    } catch (e) {
      err.textContent = e.message === "FALTA_PARTE52" ? "Para cambiar objetos del catálogo falta actualizar la base (db/esquema.sql)." : e.message;
      err.hidden = false; b.disabled = false;
    }
  };
  $("#cat-borrar", p)?.addEventListener("click", async () => {
    if (!(await confirmar(`¿Eliminar «${c.nombre}» del catálogo? Los objetos ya instalados no cambian, y queda registrado quién lo eliminó.`))) return;
    try { await S.api.catalogoEliminar(c.id); aviso("Eliminado del catálogo"); volver(); } catch (e) { aviso(e.message, true); }
  });
}

// ---- pantalla completa
const ALTO_PANTALLA = { v: 0 };
addEventListener("orientationchange", () => (ALTO_PANTALLA.v = 0));
// Con el teclado abierto, la pantalla de medición ocupa solo lo visible (así el dibujo de arriba no se va)
function ajustarAlTeclado() {
  const p = $("#medicion"), vv = window.visualViewport;
  if (!p || p.hidden || !vv) return;
  // alto de la pantalla sin teclado (con «resizes-content» innerHeight también se achica, por eso se recuerda)
  const escribiendo = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || "");
  if (!escribiendo) ALTO_PANTALLA.v = Math.max(vv.height, innerHeight);
  const teclado = escribiendo && vv.height < ALTO_PANTALLA.v * 0.8;
  p.style.top = teclado ? `${vv.offsetTop}px` : "";
  p.style.height = teclado ? `${vv.height}px` : "";
  p.style.bottom = teclado ? "auto" : "";
  p.classList.toggle("con-teclado", teclado);
  const foco = document.activeElement;
  if (foco?.closest?.("#medicion") && escribiendo) requestAnimationFrame(() => bajoElDibujo(foco));
}
window.visualViewport?.addEventListener("resize", ajustarAlTeclado);
window.visualViewport?.addEventListener("scroll", ajustarAlTeclado);
function pantallaMedicion() {
  if (!/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || "")) ALTO_PANTALLA.v = Math.max(window.visualViewport?.height || 0, innerHeight);
  let p = $("#medicion");
  if (!p) {
    p = document.createElement("section");
    p.id = "medicion"; p.className = "medicion"; p.setAttribute("role", "dialog"); p.setAttribute("aria-modal", "true");
    document.body.append(p);
  }
  p.hidden = false;
  document.body.classList.add("con-medicion");
  return p;
}
function cerrarMedicion() {
  guardarBorrador();
  MD.m = null;
  $("#medicion").hidden = true;
  document.body.classList.remove("con-medicion");
  MD.revisarHerramientas?.();
  if (S.modo === "mant" && S.api && navigator.onLine) refrescarMant();   // la próxima medición pudo cambiar
}
const barraMed = (titulo, volver, extra = "") => barraPagina(titulo, extra).replace('class="boton boton-chico volver" data-volver>', `class="boton boton-chico volver" data-volver title="Volver${volver && volver !== "Volver" ? " a " + volver : ""}">`);

// Lista de mediciones de la estructura (con los borradores y las que esperan señal)
async function abrirMediciones(o, tipo) {
  const p = pantallaMedicion();
  MD.o = o; MD.tipo = tipo;
  MD.origen = S.modo === "mant" ? "mantenimiento" : "obra";   // las nuevas son del sector en que se está
  cargarPerfiles();
  const def = MED_TIPO[tipo];
  p.innerHTML = `${barraMed(`${esc(def.titulo)} · ${esc(o.codigo)}`, "Volver", `<button class="boton boton-chico" type="button" id="med-perfiles">Perfiles</button>`)}
    <div class="med-cuerpo">
      ${editor() ? (tipo === "verticalidad_mastil"
        ? `<div class="dos"><button class="boton boton-primario med-nueva" type="button" id="med-nueva">+ Nueva (riendas y antirrotor)</button><button class="boton boton-primario med-nueva" type="button" id="med-nueva-completa">+ Nueva completa (con empalmes)</button></div>`
        : `<button class="boton boton-primario med-nueva" type="button" id="med-nueva">+ Nueva medición</button>`) : ""}
      <ul class="med-lista" id="med-lista"><li class="nota">Cargando…</li></ul>
    </div>`;
  p.querySelector("[data-volver]").onclick = cerrarMedicion;
  $("#med-perfiles").onclick = () => abrirPerfiles(tipoEstructura(o), () => abrirMediciones(o, tipo));
  let guardadas = [], aviso_ = "";
  try { guardadas = await S.api.mediciones(o.id); }
  catch (e) { aviso_ = sinRed(e) ? "Sin conexión: se muestran solo las que están en este dispositivo." : e.message; }
  const borr = Object.values(leerBorradores()).filter((m) => m.estructura_id === o.id && m.tipo === tipo);
  const pend = misPend().filter((x) => x.op === "guardarMedicion" && x.args[0].estructura_id === o.id).map((x) => ({ ...x.args[0], pendiente: true }));
  const porId = new Map();
  for (const m of [...guardadas, ...pend, ...borr]) porId.set(m.id, { ...porId.get(m.id), ...m });
  MD.todas = [...porId.values()];
  MD.lista = MD.todas.filter((m) => m.tipo === tipo).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.creado || "").localeCompare(String(a.creado || "")));
  const nueva = async (version) => {
    const perfiles = await cargarPerfiles();
    // la anterior de la misma versión trae los datos del sitio; si no hay, el perfil del modelo de esta estructura
    const anterior = MD.lista.find((m) => (!m.borrador || m.creado) && (tipo !== "verticalidad_mastil" || (m.datos.version || "basica") === version));
    const perfil = perfiles.find((x) => x.id === anterior?.datos?.perfil_id) || perfilSugerido(o, perfiles, version);
    if (version === "completa" && !(anterior || tieneCompleta(perfil))) return aviso(perfil ? `El perfil «${perfil.nombre}» todavía no tiene los niveles con empalmes. Cargalos en Perfiles.` : "No hay un perfil con los niveles con empalmes para el modelo de esta estructura. Cargalos en Perfiles.", true, 9000);
    if (!perfil && !anterior) aviso(sinPerfilTexto(o), false, 9000);
    editarMedicion(nuevaMedicion(o, tipo, perfil, anterior, version));
  };
  $("#med-nueva")?.addEventListener("click", () => nueva("basica"));
  $("#med-nueva-completa")?.addEventListener("click", () => nueva("completa"));
  const ul = $("#med-lista");
  if (!ul) return;
  ul.innerHTML = (aviso_ ? `<li class="nota">${esc(aviso_)}</li>` : "") + (MD.lista.length ? MD.lista.map((m) => {
    const r = m.resultado || resumenMedicion(m, calcularMedicion(m));
    const est = r.cumple == null ? `<span class="med-chip">incompleta</span>` : r.cumple ? `<span class="med-chip si">Cumple</span>` : `<span class="med-chip no">No cumple</span>`;
    return `<li><button type="button" data-abrir="${esc(m.id)}" ${puedeMedicion(m) ? 'title="Mantené apretado (o clic derecho) para eliminarla"' : ""}>
        <span><b>${fecha(String(m.fecha).slice(0, 10))}</b> ${est} <span class="med-origen${(m.origen || "obra") === "mantenimiento" ? " mant" : ""}">${(m.origen || "obra") === "mantenimiento" ? "Mantenimiento" : "Obra"}</span>${m.borrador && !m.creado ? ` <span class="sin-subir">borrador</span>` : m.pendiente ? ` <span class="sin-subir">sin subir</span>` : ""}</span>
        <small>${esc(textoResumen(m, r))}${m.datos?.perfil_nombre ? ` · ${esc(m.datos.perfil_nombre)}` : ""}${m.autor ? ` · ${esc(m.autor)}` : ""}</small></button>
</li>`;
  }).join("") : `<li class="nota">Todavía no hay mediciones de esta estructura.${editor() ? " Tocá «Nueva medición» para cargar la primera." : ""}</li>`);
  ul.querySelectorAll("[data-abrir]").forEach((b) => (b.onclick = () => editarMedicion(structuredClone(MD.lista.find((m) => m.id === b.dataset.abrir)))));
  // eliminar: manteniendo apretada la medición (o con clic derecho) aparece la opción
  ul.querySelectorAll("[data-abrir]").forEach((b) => puedeMedicion(MD.lista.find((x) => x.id === b.dataset.abrir)) && mantenerParaMenu(b, () => [["Eliminar medición", async () => {
    const m = MD.lista.find((x) => x.id === b.dataset.abrir);
    if (await borrarMedicion(m)) abrirMediciones(o, tipo);
  }, true]]));

}

function pestanasDe(m) {
  if (m.tipo === "verticalidad_monopolo") return [["lado1", "Lado 1"], ["lado2", "Lado 2"], ["resultado", "Resultado"], ["datos", "Datos"]];
  if (m.tipo === "verticalidad_mastil") return [...ANCLAJES_V.map((a, k) => [`lado${k}`, `Anclaje ${a}`]), ["resultado", "Resultado"], ["datos", "Datos"]];
  return [...m.datos.anclajes.map((a, i) => [`anclaje${i}`, `Anclaje ${a.nombre}`]), ["resultado", "Resultado"], ["datos", "Datos"]];
}
// Una medición nueva (o con cambios sin subir guardados en el dispositivo) se abre para cargar; una ya guardada se abre
// para ver: hay que tocar «Editar», y lo que no se guarde se descarta al salir.
function editarMedicion(m, editando = !!(m.nueva || m.borrador)) {
  MD.m = m;
  MD.editando = editando;
  MD.original = editando && !m.nueva && !m.borrador ? MD.original : null;
  const pest = pestanasDe(m).map((x) => x[0]);
  if (m.nueva || !pest.includes(MD.pestana)) MD.pestana = pest[0];
  MD.tramo = 0;
  pintarMedicion();
}

// Al volver a dibujar la misma pantalla (agregar o quitar una fila, cambiar el perfil…) se queda donde estaba
function guardarScroll(p, clave) {
  const c = p.querySelector(".med-cuerpo");
  return c && p.dataset.vista === clave ? c.scrollTop : 0;
}
function volverAlScroll(p, clave, y) {
  p.dataset.vista = clave;
  const c = p.querySelector(".med-cuerpo");
  if (c && y) c.scrollTop = y;
}
// después de agregar una fila: el cursor en su primera casilla, sin que la pantalla salte
function enfocarFilaNueva(p, clave) {
  const filas = p.querySelectorAll(`[data-tabla="${clave}"] tbody tr`);
  const inp = filas[filas.length - 1]?.querySelector("input");
  if (!inp) return;
  inp.focus({ preventScroll: true });
  inp.scrollIntoView({ block: "nearest" });
}

function pintarMedicion() {
  const p = pantallaMedicion(), m = MD.m, o = MD.o, d = m.datos;
  const r = calcularMedicion(m);
  const permitido = puedeMedicion(m), puede = permitido && MD.editando;
  const pest = pestanasDe(m), k = MD.pestana;
  const vista = `med:${m.id}:${k}`, y = guardarScroll(p, vista);
  const cuerpo = k === "datos" ? datosHtml(m, puede)
    : k === "resultado" ? (m.tipo === "verticalidad_monopolo" ? resultadoHtml(r, d) : m.tipo === "verticalidad_mastil" ? resultadoMastilHtml(r) : resultadoTensionHtml(r))
    : m.tipo === "verticalidad_monopolo" ? ladoHtml(k, d, r, puede)
    : m.tipo === "verticalidad_mastil" ? nivelesHtml(Number(k.slice(4)), d, r, puede) : anclajeHtml(Number(k.slice(7)), d, r, puede);
  p.innerHTML = `${barraMed(`${esc(MED_TIPO[m.tipo].titulo)} · ${esc(o.codigo)}`, "Mediciones",
      `<button class="boton boton-chico" type="button" id="med-excel" title="Descargar la planilla con estos datos">Excel</button>
      ${puede ? `${MD.original ? '<button class="boton boton-chico" type="button" id="med-cancelar">Cancelar</button>' : ""}<button class="boton boton-primario boton-chico" type="button" id="med-guardar">Guardar</button>`
        : permitido ? '<button class="boton boton-primario boton-chico" type="button" id="med-editar">Editar</button>' : ""}`)}
    <nav class="med-pestanas" role="tablist">${pest.map(([c, t]) => `<button type="button" role="tab" data-pest="${c}" aria-selected="${k === c}">${t}</button>`).join("")}</nav>
    <div class="med-cuerpo" id="med-cuerpo">${cuerpo}</div>
    <footer class="med-pie" id="med-pie">${pieHtml(m, r)}</footer>`;
  p.querySelector("[data-volver]").onclick = async () => {
    if (MD.original && m.cambiado && !(await confirmar("Hay cambios sin guardar en esta medición. ¿Descartarlos?"))) return;
    guardarBorrador(); MD.m = null; MD.original = null; MD.editando = false; abrirMediciones(o, m.tipo);
  };
  $("#med-editar")?.addEventListener("click", () => { MD.original = structuredClone(m); MD.editando = true; pintarMedicion(); aviso("Editando: los cambios se guardan con «Guardar»"); });
  $("#med-cancelar")?.addEventListener("click", async () => {
    if (m.cambiado && !(await confirmar("¿Descartar los cambios?"))) return;
    MD.m = MD.original; MD.original = null; MD.editando = false; quitarBorrador(m.id); pintarMedicion();
  });
  p.querySelectorAll("[data-pest]").forEach((b) => (b.onclick = () => { MD.pestana = b.dataset.pest; pintarMedicion(); }));
  volverAlScroll(p, vista, y);
  $("#med-excel").onclick = (ev) => exportarMedicion(m, o, ev.currentTarget);
  $("#med-guardar")?.addEventListener("click", guardarMedicionActual);
  $("#med-pie").onclick = () => { if (MD.pestana !== "resultado") { MD.pestana = "resultado"; pintarMedicion(); } };
  enlazarMedicion(p, m);
}

const fmtCm = (v, dec = 1) => (v == null ? "—" : `${numero(v, dec)} cm`);
const chip = (c) => (c == null ? "" : `<span class="med-chip ${c ? "si" : "no"}">${c ? "Cumple" : "No cumple"}</span>`);
function pieHtml(m, r) {
  if (m.tipo === "verticalidad_monopolo") {
    if (r.cumple == null) {
      const faltan = r.filas.filter((f) => f.r == null).length;
      return `<span class="med-chip">${faltan ? `Faltan lecturas en ${faltan} tramo${faltan === 1 ? "" : "s"}` : "Faltan datos"}</span><span>Tolerancia H/200: ${fmtCm(r.tol)}</span>`;
    }
    return `${chip(r.cumple)}<span>Desplazamiento máx. <b>${fmtCm(r.max)}</b> · tolerancia ${fmtCm(r.tol)}${r.completo ? "" : " (con los tramos cargados)"}</span>`;
  }
  if (m.tipo === "verticalidad_mastil") {
    if (r.cumple == null) return `<span class="med-chip">Faltan lecturas</span><span>Cargá D1, D2 y D3 en al menos dos niveles</span>`;
    return `${chip(r.cumple)}<span>Desplome máx. <b>${fmtCm(r.rMax)}</b> · giro máx. <b>${r.aMax?.a != null ? numero(r.aMax.a, 2) + "°" : "—"}</b>${r.completo ? "" : " (con los niveles cargados)"}</span>`;
  }
  if (r.cumple == null) return `<span class="med-chip">Faltan lecturas</span><span>${r.medidas} de ${r.total} riendas con L1, L2 y L3 · tolerancia ±${numero(r.tol, 0)} %</span>`;
  return `${chip(r.cumple)}<span>${r.fuera.length ? `<b>${r.fuera.length}</b> fuera de ±${numero(r.tol, 0)} %` : `Todas dentro de ±${numero(r.tol, 0)} %`} · ${r.medidas} de ${r.total} medidas</span>`;
}

// ---- monopolo: esquema y lecturas en ° ′ ″
// Línea roja con la deformada de lo medido (exagerada): parte de la base y quiebra en cada nivel con lectura.
// «minimo» es lo que llega al ancho máximo cuando las lecturas son chicas (así un cuarto no parece enorme).
function lineaDeformada(ys, cx, base, vals, minimo, fija) {
  const pts = vals.map((v, i) => (v == null || isNaN(v) ? null : [v, ys[i]])).filter(Boolean);
  if (!pts.length) return "";
  const esc_ = fija || 15 / Math.max(minimo, ...pts.map(([v]) => Math.abs(v)));
  const lista = [[cx, base], ...pts.sort((a, b) => b[1] - a[1]).map(([v, y]) => [cx + v * esc_, y])];
  return `<polyline class="deforma" points="${lista.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}"/>
    ${pts.map(([v, y]) => `<circle class="deforma-punto" cx="${(cx + v * esc_).toFixed(1)}" cy="${y.toFixed(1)}" r="1.6"/>`).join("")}`;
}
function esquemaCostado(niveles, actual, nombre, mastil = false, deforma = null, minimo = 1) {
  const n = niveles.length, alto = 200, base = 186, arriba = 18;
  const H = Math.max(...niveles.map((x) => x.h ?? 0), 1);
  const ys = niveles.map((x, i) => (x.h != null ? base - ((base - arriba) * x.h) / H : base - ((base - arriba) * i) / Math.max(1, n - 1)));
  // etiquetas que se pisarían: se oculta la de abajo, y siempre se deja ver la del nivel actual
  const oculto = (i, y) => (i !== actual && ((i < n - 1 && i + 1 !== actual && Math.abs(ys[i + 1] - y) < 11) || (actual != null && Math.abs(ys[actual] - y) < 11)) ? 'opacity="0"' : "");
  if (mastil) {
    // mástil recto (como el alzado del plano), con las riendas y los antirrotores hacia el anclaje
    const cx = 62, w = 6, ax = 116, ay = base + 4;   // la línea roja: ±1 llega justo a las paredes (escala fija = w)
    const tipo = (i) => (/antirr/i.test(niveles[i].nombre || "") ? "anti" : /rienda|cintur/i.test(niveles[i].nombre || "") ? "rienda" : "");
    const zig = [];
    for (let y = base, k = 0; y > arriba + 3; y -= 6, k++) zig.push(`${cx + (k % 2 ? w : -w)},${y}`);
    return `<svg viewBox="0 0 120 ${alto}" class="med-costado" aria-label="El mástil de costado: ${esc(nombre)}">
    <line x1="4" y1="${ay}" x2="118" y2="${ay}" stroke="#666" stroke-width="2"/>
    <rect x="${cx - w}" y="${arriba}" width="${2 * w}" height="${base - arriba}" fill="#333" stroke="#999" stroke-width="1"/>
    <polyline points="${zig.join(" ")}" fill="none" stroke="#777" stroke-width=".7"/>
    ${ys.map((y, i) => { const t = tipo(i); if (!t) return "";
      const x0 = t === "anti" ? cx + w + 7 : cx + w;
      return `<g data-i="${i}" class="rienda${i === actual ? " actual" : ""}">${t === "anti" ? `<line x1="${cx - w - 7}" y1="${y}" x2="${cx + w + 7}" y2="${y}"/>` : ""}<line x1="${x0}" y1="${y}" x2="${ax}" y2="${ay}"/></g>`; }).join("")}
    <rect x="${ax - 3}" y="${ay - 3}" width="6" height="6" fill="none" stroke="#999"/>
    ${deforma ? lineaDeformada(ys, cx, base, deforma, minimo, w) : ""}
    ${ys.map((y, i) => `<g data-i="${i}" class="${i === actual ? "actual" : ""}"><line x1="${cx - w - 4}" y1="${y}" x2="${cx + w + 4}" y2="${y}"/>
      <text x="${cx - (deforma ? 2 * w + 6 : w + 6)}" y="${y + 3.5}" text-anchor="end" ${oculto(i, y)}>${esc(niveles[i].etq)}</text></g>`).join("")}
  </svg>`;
  }
  const ancho = (i) => 6 + 9 * (1 - i / Math.max(1, n - 1));
  return `<svg viewBox="0 0 120 ${alto}" class="med-costado" aria-label="La estructura de costado: ${esc(nombre)}">
    <line x1="10" y1="${base + 4}" x2="110" y2="${base + 4}" stroke="#666" stroke-width="2"/>
    <path d="M${60 - ancho(0)} ${base} L${60 - ancho(n - 1)} ${arriba} L${60 + ancho(n - 1)} ${arriba} L${60 + ancho(0)} ${base}Z" fill="#3a3a3a" stroke="#888" stroke-width="1"/>
    ${deforma ? lineaDeformada(ys, 60, base, deforma, minimo) : ""}
    ${ys.map((y, i) => `<g data-i="${i}" class="${i === actual ? "actual" : ""}"><line x1="${60 - ancho(i) - 6}" y1="${y}" x2="${60 + ancho(i) + 6}" y2="${y}"/>
      <text x="${deforma ? 80 : 60 + ancho(i) + 10}" y="${y + 4}" ${oculto(i, y)}>${esc(niveles[i].etq)}</text></g>`).join("")}
  </svg>`;
}
const costadoMonopolo = (lado, d, tramo) => {
  const f = calcularVerticalidad(d).filas, c = lado === "lado1" ? "x" : "y";
  return esquemaCostado(d.tramos.map((t) => ({ h: numeroCampo(t.altura), etq: t.nombre })), tramo, `tramo ${d.tramos[tramo]?.nombre}`, false,
    f.map((x) => x[c]), 2);   // cm: hasta 2 cm se dibuja proporcional; más, al ancho máximo
};
function esquemaHtml(lado, d, tramo) {
  const costado = costadoMonopolo(lado, d, tramo);
  const ang = lado === "lado1" ? 90 : 0;
  const tx = 60 + 46 * Math.cos((ang * Math.PI) / 180), ty = 60 + 46 * Math.sin((ang * Math.PI) / 180);
  const otro = lado === "lado1" ? [106, 60] : [60, 106];
  const planta = `<svg viewBox="0 0 120 120" class="med-planta" aria-label="Vista de arriba: el teodolito en el ${lado === "lado1" ? "lado 1" : "lado 2"}">
    <circle cx="60" cy="60" r="11" fill="#3a3a3a" stroke="#aaa" stroke-width="1.5"/>
    <line x1="${tx}" y1="${ty}" x2="60" y2="60" stroke="var(--acento)" stroke-width="1.5" stroke-dasharray="4 3"/>
    <g transform="translate(${tx} ${ty})"><circle r="8" fill="var(--acento-fuerte)" stroke="var(--acento)"/><text y="4" text-anchor="middle" class="t">${lado === "lado1" ? "1" : "2"}</text></g>
    <g transform="translate(${otro[0]} ${otro[1]})" opacity=".45"><circle r="6" fill="none" stroke="#888" stroke-dasharray="2 2"/><text y="3.5" text-anchor="middle" class="t2">${lado === "lado1" ? "2" : "1"}</text></g>
  </svg>`;
  return `<div class="med-esquema fijo">${planta}${costado}</div>`;
}
function gmsHtml(lado, i, cual, v, puede) {
  const nombres = ["°", "′", "″"], max = [359, 59, 59.9];
  return `<div class="gms" role="group" aria-label="${cual === "iz" ? "Borde izquierdo" : "Borde derecho"}">${v.map((x, k) =>
    `<label><input inputmode="${k === 2 ? "decimal" : "numeric"}" autocomplete="off" data-gms="${lado}:${i}:${cual}:${k}" value="${esc(x)}" ${puede ? "" : "disabled"}
      maxlength="${k === 0 ? 3 : k === 1 ? 2 : 5}" aria-label="${["grados", "minutos", "segundos"][k]}" data-max="${max[k]}"><span>${nombres[k]}</span></label>`).join("")}</div>`;
}
// Orden de lectura en campo, alternado: tramo 1 izquierda→derecha, tramo 2 derecha→izquierda, tramo 3 izquierda→derecha…
// (el teodolito sigue desde donde quedó). Vale para cualquier monopolo.
const ordenLecturas = (i) => (i % 2 ? ["de", "iz"] : ["iz", "de"]);
// el tramo 1 izquierda siempre arranca en 0° 0′ 0″
const CERO_GMS = () => ["0", "0", "0"];
function ladoHtml(lado, d, r, puede) {
  const t = MD.tramo, desp = lado === "lado1" ? "x" : "y";
  return `${esquemaHtml(lado, d, t)}
    <p class="nota med-ayuda">Parate en el <b>${lado === "lado1" ? "lado 1" : "lado 2"}</b> (a 90° del otro). En cada tramo, apuntá al borde izquierdo y al derecho del fuste y anotá el ángulo horizontal.</p>
    <div class="med-tramos">${d.tramos.map((tr, i) => {
      const l = d[lado][i], v = r.filas[i][desp];
      return `<section class="med-tramo${i === t ? " actual" : ""}" data-tramo="${i}">
        <h3>Tramo ${esc(tr.nombre)} <small>${tr.altura != null && tr.altura !== "" ? `a ${numero(numeroCampo(tr.altura) / 100, 2)} m` : "falta la altura"} · ancho ${tr.ancho != null && tr.ancho !== "" ? numero(numeroCampo(tr.ancho), 1) + " cm" : "—"}</small></h3>
        ${ordenLecturas(i).map((c) => `<div class="med-lect"><span>${c === "iz" ? "Izquierda" : "Derecha"}</span>${gmsHtml(lado, i, c, l[c], puede)}</div>`).join("")}
        <p class="med-desp" data-desp="${i}">${i === 0 ? "Tramo de referencia (desplazamiento 0)" : v == null ? "Desplazamiento: —" : `Desplazamiento ${desp}: <b>${numero(v, 1)} cm</b>`}</p>
      </section>`;
    }).join("")}</div>`;
}

// ---- mástil: D1, D2 y D3 en cada nivel (con signo)
const campoNum = (attr, v, puede, etq, conSigno = true) => `<label class="med-num"><span>${etq}</span><span class="med-num-caja">
  ${conSigno ? `<button type="button" class="signo" data-signo tabindex="-1" aria-label="Cambiar el signo de ${etq}" ${puede ? "" : "disabled"}>±</button>` : ""}
  <input inputmode="decimal" autocomplete="off" ${attr} value="${esc(v ?? "")}" ${puede ? "" : "disabled"} aria-label="${etq}"></span></label>`;
// Se mide desde un lado a la vez (el teodolito en el anclaje 1, después el 2 y el 3): cada pestaña es un lado,
// con todos los niveles. En medios parantes se elige con un toque, de −1 a +1 de a cuartos (+ = se corrió a la derecha).
const CUARTOS = [[-2, "−2"], [-1.75, "−1¾"], [-1.5, "−1½"], [-1.25, "−1¼"], [-1, "−1"], [-0.75, "−¾"], [-0.5, "−½"], [-0.25, "−¼"], [0, "0"],
  [0.25, "+¼"], [0.5, "+½"], [0.75, "+¾"], [1, "+1"], [1.25, "+1¼"], [1.5, "+1½"], [1.75, "+1¾"], [2, "+2"]];
// con el dibujo fijo arriba, la casilla que se está llenando no tiene que quedar tapada por él
function bajoElDibujo(el) {
  const c = el.closest(".med-cuerpo"), fijo = c?.querySelector(".med-esquema.fijo");
  if (!fijo) return;
  const tope = fijo.getBoundingClientRect().bottom + 8, fondo = c.getBoundingClientRect().bottom - 8;
  const caja = el.closest(".med-lect") || el.closest(".med-tramo") || el, r = caja.getBoundingClientRect();
  if (r.top < tope) c.scrollTop -= tope - r.top;
  else if (r.bottom > fondo) c.scrollTop += Math.min(r.bottom - fondo, r.top - tope);
}
// Con mouse: arrastrar la fila de valores la corre hacia los costados (como el dedo en el celular).
// Si se arrastró, el soltar no cuenta como clic en un botón.
function arrastrarConMouse(fila) {
  let x0 = 0, s0 = 0, movio = false, activo = false;
  fila.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button) return;
    activo = true; movio = false; x0 = e.clientX; s0 = fila.scrollLeft;
  });
  fila.addEventListener("pointermove", (e) => {
    if (!activo) return;
    const dx = e.clientX - x0;
    if (!movio && Math.abs(dx) > 5) { movio = true; fila.setPointerCapture(e.pointerId); fila.classList.add("arrastrando"); }
    if (movio) fila.scrollLeft = s0 - dx;
  });
  const soltar = (e) => {
    if (!activo) return;
    activo = false;
    if (movio) {
      fila.classList.remove("arrastrando");
      fila.releasePointerCapture?.(e.pointerId);
      const tragar = (c) => { c.stopPropagation(); c.preventDefault(); };
      fila.addEventListener("click", tragar, { capture: true });
      setTimeout(() => { fila.removeEventListener("click", tragar, { capture: true }); movio = false; }, 0);
    }
  };
  fila.addEventListener("pointerup", soltar);
  fila.addEventListener("pointercancel", soltar);
}
// la fila muestra de −1 a +1; deslizando a los costados aparecen los valores mayores (muy torcido)
function ubicarCuartos(p) {
  p.querySelectorAll(".cuartos").forEach((fila) => {
    const b = [...fila.children], paso = b[1].offsetLeft - b[0].offsetLeft;
    const sel = b.findIndex((x) => x.getAttribute("aria-pressed") === "true");
    const inicio = sel < 0 || (sel >= 4 && sel <= 12) ? 4 : sel < 4 ? sel : sel - 8;
    fila.scrollLeft = inicio * paso;
    arrastrarConMouse(fila);
  });
}
// Mástil de planta: la sección triangular al medio y los tres anclajes (A da D1, B da D2, C da D3).
// El anclaje donde está el teodolito va resaltado, con la visual al mástil y hacia dónde es + (a la derecha de quien mira).
const ANCLAJES_V = ["A", "B", "C"];
function plantaMastil(k) {
  const c = 60, R = 47, ang = [90, 210, 330].map((g) => (g * Math.PI) / 180);
  const pt = (a, r) => [c + r * Math.cos(a), c + r * Math.sin(a)];
  const tri = ang.map((a) => pt(a + Math.PI, 9).map((v) => v.toFixed(1)).join(",")).join(" ");
  const [ax, ay] = pt(ang[k], R), vx = c - ax, vy = c - ay, L = Math.hypot(vx, vy), rx = -vy / L, ry = vx / L;
  const f0 = [c - rx * 13 + (ax - c) * 0.33, c - ry * 13 + (ay - c) * 0.33], f1 = [c + rx * 13 + (ax - c) * 0.33, c + ry * 13 + (ay - c) * 0.33];
  return `<svg viewBox="0 0 120 120" class="med-planta" aria-label="El mástil visto de arriba: teodolito en el anclaje ${ANCLAJES_V[k]}">
    <defs><marker id="flecha-mas" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L6 3L0 6z" fill="#9BE1EA"/></marker></defs>
    ${ang.map((a, i) => { const [x, y] = pt(a, R); return `<line x1="${c}" y1="${c}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${i === k ? "var(--acento)" : "#555"}" stroke-width="${i === k ? 1.5 : 0.8}" ${i === k ? 'stroke-dasharray="4 3"' : ""}/>`; }).join("")}
    <polygon points="${tri}" fill="#3a3a3a" stroke="#aaa" stroke-width="1.5"/>
    <line x1="${f0[0].toFixed(1)}" y1="${f0[1].toFixed(1)}" x2="${f1[0].toFixed(1)}" y2="${f1[1].toFixed(1)}" stroke="#9BE1EA" stroke-width="1.3" marker-end="url(#flecha-mas)"/>
    <text x="${(f1[0] + rx * 6).toFixed(1)}" y="${(f1[1] + ry * 6 + 3).toFixed(1)}" text-anchor="middle" class="mas">+</text>
    ${ang.map((a, i) => { const [x, y] = pt(a, R); return i === k
      ? `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="9" fill="var(--acento-fuerte)" stroke="var(--acento)"/><text y="4" text-anchor="middle" class="t">${ANCLAJES_V[i]}</text></g>`
      : `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" opacity=".5"><circle r="7" fill="none" stroke="#888" stroke-dasharray="2 2"/><text y="3.5" text-anchor="middle" class="t2">${ANCLAJES_V[i]}</text></g>`; }).join("")}
  </svg>`;
}
function nivelesHtml(k, d, r, puede) {
  const t = MD.tramo;
  const costado = esquemaCostado(d.niveles.map((n) => ({ h: numeroCampo(n.altura), etq: `${numero(numeroCampo(n.altura), numeroCampo(n.altura) % 1 ? 1 : 0)} m`, nombre: n.nombre })), t, `nivel a ${d.niveles[t]?.altura} m`, true,
    d.niveles.map((n) => numeroCampo(n.D[k])), 1);
  const hechos = d.niveles.filter((n) => numeroCampo(n.D[k]) != null).length;
  return `<div class="med-esquema fijo">${plantaMastil(k)}${costado}</div>
    ${numeroCampo(d.medio_parante) ? `<p class="nota med-unidad">Lecturas en medios parantes (1 = ${numero(numeroCampo(d.medio_parante), 1)} cm).</p>` : ""}
    ${!numeroCampo(d.medio_parante) ? `<p class="nota med-alerta">Falta la medida del medio parante (en Datos) para pasar las lecturas a cm y calcular.</p>` : ""}
    <p class="nota med-ayuda">Teodolito en el <b>anclaje ${ANCLAJES_V[k]}</b> (da D${k + 1}): para cada nivel, mirá el medio del parante y marcá cuánto se corrió: <b>+ a la derecha</b>, − a la izquierda. Van ${hechos} de ${d.niveles.length}.</p>
    <div class="med-tramos">${d.niveles.map((n, i) => {
      const v = numeroCampo(n.D[k]);
      return `<section class="med-tramo med-nivel${i === t ? " actual" : ""}" data-tramo="${i}">
        <h3><span class="med-donde">Nivel ${i + 1} · ${numero(numeroCampo(n.altura), 1)} m</span><span class="med-nombre">${esc(n.nombre || "")}</span><span class="med-valor">${v != null ? `D${k + 1} = ${CUARTOS.find((c) => c[0] === v)?.[1] ?? numero(v, 2)}` : ""}</span></h3>
        <div class="cuartos" role="group" aria-label="D${k + 1} del nivel ${i + 1}">${CUARTOS.map(([c, txt]) =>
            `<button type="button" data-q="${i}:${k}:${c}" aria-pressed="${v === c}" ${puede ? "" : "disabled"} class="${c === 0 ? "cero" : c > 0 ? "mas" : "menos"}${Math.abs(c) > 1 ? " extra" : ""}">${txt}</button>`).join("")}</div>
        <p class="med-desp" data-desp="${i}">${resNivel(r.filas[i])}</p>
      </section>`;
    }).join("")}</div>
    ${k < 2 ? `<button type="button" class="boton med-seguir" data-pest="lado${k + 1}">Seguir con el anclaje ${ANCLAJES_V[k + 1]} <svg class="ico-nav" viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5.5 6.5 6.5-6.5 6.5"/></svg></button>` : `<button type="button" class="boton med-seguir" data-pest="resultado">Ver el resultado ›</button>`}`;
}
const resNivel = (f) => (f.falta ? "Desplome: — (faltan lados)" : `d ${numero(f.d, 1)} cm · giro <b>${f.a != null ? numero(f.a, 2) + "°" : "—"}</b> · x ${numero(f.x, 1)} · y ${numero(f.y, 1)} · desplome <b>${numero(f.r, 1)} cm</b>`);
function resultadoMastilHtml(r) {
  const grande = r.cumple == null ? `<div class="med-veredicto">Faltan lecturas</div>`
    : `<div class="med-veredicto ${r.cumple ? "si" : "no"}">${r.cumple ? "CUMPLE" : "NO CUMPLE"}<small>${r.cumple ? "Giro y desplome dentro de las tolerancias de la planilla" : esc(r.problemas.join(" · "))}</small></div>`;
  return `${grande}
    <table class="med-res"><thead><tr><th>Altura</th><th>d</th><th>α</th><th>x</th><th>y</th><th>r</th></tr></thead><tbody>
      ${r.filas.map((f) => {
        const mal = (c) => (c ? ' class="mal"' : "");
        const aMal = f.a == null || Math.abs(f.a) > 5 || r.giroMal?.has(f.i), xyMal = r.despMal?.has(f.i), rMal = r.adm != null && f.r > r.adm;
        return `<tr class="${!f.falta && (aMal || xyMal || rMal) ? "fuera" : ""}"><td>${numero(f.h, 1)} m</td>${f.falta ? `<td colspan="5" class="nota">sin lecturas</td>` : `<td>${numero(f.d, 1)}</td>
        <td${mal(aMal)}>${f.a != null ? numero(f.a, 2) + "°" : "—"}</td><td${mal(xyMal)}>${numero(f.x, 1)}</td><td${mal(xyMal)}>${numero(f.y, 1)}</td><td${mal(rMal)}><b>${numero(f.r, 1)}</b></td>`}</tr>`;
      }).join("")}
    </tbody></table>
    <ul class="med-checks">
      <li class="${r.aMax?.a != null && Math.abs(r.aMax.a) > 5 ? "mal" : ""}">Giro total máx.: <b>${r.aMax?.a != null ? numero(r.aMax.a, 2) + "°" : "—"}</b> (tolerancia 5°)</li>
      <li class="${r.giro && r.giro.v > r.giro.lim ? "mal" : ""}">Giro entre niveles: <b>${r.giro ? `${numero(r.giro.v, 2)}° entre ${numero(r.giro.de, 1)} y ${numero(r.giro.a, 1)} m` : "—"}</b> (0,5° cada 3 m${r.giro ? `: máx. ${numero(r.giro.lim, 2)}°` : ""}; niveles a 3 m o más)</li>
      <li class="${r.desp && r.desp.v > 0.0025 ? "mal" : ""}">Desplome entre niveles: <b>${r.desp ? `${numero(r.desp.v * 100, 2)} % entre ${numero(r.desp.de, 1)} y ${numero(r.desp.a, 1)} m` : "—"}</b> (tolerancia 0,25 %; niveles a 3 m o más)</li>
      ${r.adm != null ? `<li class="${r.rMax != null && r.rMax > r.adm ? "mal" : ""}">Desplome máx.: <b>${fmtCm(r.rMax)}</b> (admisible ${fmtCm(r.adm)})</li>` : ""}
    </ul>
    <p class="nota">Cálculo igual que la planilla: d = (D1+D2+D3)/3, e = d·√3/A, α = arcsen(e), x = (D2−D3)/√3, y = (2·D1−D2−D3)/3, r = √(x²+y²).</p>`;
}

// ---- tensiones: L1, L2 y L3 de cada rienda, por anclaje
function anclajeHtml(ia, d, r, puede) {
  const a = d.anclajes[ia], ra = r.anclajes[ia];
  return `<p class="nota med-ayuda">Anclaje <b>${esc(a.nombre)}</b>: cargá las tres lecturas del tensiómetro de cada rienda. La lectura de referencia es la del perfil (se cambia en Datos). Tolerancia ±${numero(r.tol, 0)} %.</p>
    <div class="med-tramos">${a.riendas.map((x, i) => {
      const f = ra.riendas[i];
      return `<section class="med-tramo${i === MD.tramo ? " actual" : ""}" data-tramo="${i}">
        <h3>Rienda ${esc(x.nombre)} <small>${esc(x.tipo || "")} · referencia ${x.nominal != null && x.nominal !== "" ? numero(numeroCampo(x.nominal), 0) : "—"}</small></h3>
        <div class="med-tres">${[0, 1, 2].map((k) => campoNum(`data-l="${ia}:${i}:${k}"`, x.L[k], puede, `L${k + 1}`, false)).join("")}</div>
        <p class="med-desp" data-desp="${i}">${resRienda(f, r.tol)}</p>
      </section>`;
    }).join("")}</div>`;
}
const resRienda = (f, tol) => (f.prom == null ? "Promedio: —" : `Promedio <b>${numero(f.prom, 0)}</b> · error <b class="${f.bien ? "bien" : "mal"}">${f.err > 0 ? "+" : ""}${numero(f.err, 1)} %</b>${f.completa ? "" : " (faltan lecturas)"}`);
function resultadoTensionHtml(r) {
  const grande = r.cumple == null ? `<div class="med-veredicto">Faltan lecturas</div>`
    : `<div class="med-veredicto ${r.cumple ? "si" : "no"}">${r.cumple ? "CUMPLE" : "NO CUMPLE"}<small>${r.cumple ? `Todas las riendas medidas dentro de ±${numero(r.tol, 0)} %` : `${r.fuera.length} rienda${r.fuera.length === 1 ? "" : "s"} fuera de ±${numero(r.tol, 0)} %`}${r.completo ? "" : ` (${r.medidas} de ${r.total} medidas)`}</small></div>`;
  return `${grande}${r.anclajes.map((a) => `<h3 class="med-sub">Anclaje ${esc(a.nombre)}</h3>
    <table class="med-res"><thead><tr><th>Rienda</th><th>Tipo</th><th>Ref.</th><th>Prom.</th><th>Error</th></tr></thead><tbody>
      ${a.riendas.map((f) => `<tr class="${f.prom != null && !f.bien ? "fuera" : ""}"><td>${esc(f.nombre)}</td><td>${esc(f.tipo || "")}</td><td>${numero(numeroCampo(f.nominal), 0)}</td>
        <td>${f.prom != null ? numero(f.prom, 0) : "—"}</td><td${f.prom != null && !f.bien ? ' class="mal"' : ""}><b>${f.err != null ? `${f.err > 0 ? "+" : ""}${numero(f.err, 1)} %` : "—"}</b></td></tr>`).join("")}
    </tbody></table>`).join("")}
    <p class="nota">Cálculo igual que la planilla: error = (promedio / lectura − 1) × 100, dentro de ±${numero(r.tol, 0)} %.</p>`;
}

// ---- datos generales y del sitio
function datosHtml(m, puede) {
  const d = m.datos, dis = puede ? "" : "disabled";
  const campo = (k, t, extra = "") => `<label>${t}<input data-dato="${k}" value="${esc(d[k] ?? "")}" ${dis} ${extra}></label>`;
  const perfiles = MD.perfiles || [];
  const delTipo = perfiles.filter((p) => p.tipo === MED_TIPO[m.tipo].estructura);
  const perfil = `<label>Perfil (modelo)<select id="med-perfil" ${dis}><option value="">${d.perfil_id ? "" : "Sin perfil"}</option>
      ${delTipo.map((p) => `<option value="${esc(p.id)}" ${p.id === d.perfil_id ? "selected" : ""}>${esc(p.nombre)}</option>`).join("")}</select></label>
    <p class="nota">Al elegir otro perfil se cargan sus datos (las lecturas se mantienen). <button type="button" class="enlace" id="med-ver-perfiles">Ver y editar perfiles</button>${puede ? ` · <button type="button" class="enlace" id="med-a-perfil">Guardar estos datos como perfil</button>` : ""}</p>`;
  let gen, sitio;
  if (m.tipo === "verticalidad_monopolo") {
    gen = `<div class="dos">${campo("radiobase", "Radiobase")}${campo("departamento", "Departamento")}</div>
      ${campo("altura", "Altura total (cm)", 'inputmode="decimal"')}${campo("instrumento", "Instrumento y fecha de calibración")}
      <label>Observaciones<textarea data-dato="observaciones" rows="2" ${dis}>${esc(d.observaciones || "")}</textarea></label>
      ${campo("licitacion", "Licitación de la inspección")}${campo("empresa", "Empresa responsable")}${campo("representante", "Representante técnico")}${campo("firma", "Firma y n° de Caja Profesional")}`;
    sitio = `<h3>Tramos del monopolo</h3><p class="nota">Ancho del fuste y altura de cada punto donde se lee. La planilla se arma con los tramos que cargues.</p>
      ${tablaFilas("tramos", d.tramos, [["nombre", "Tramo", "text"], ["ancho", "Ancho (cm)"], ["altura", "Altura (cm)"]], dis)}`;
  } else {
    gen = `<div class="dos">${campo("estacion", "Estación")}${campo("altura_txt", "Altura")}</div>${campo("fabricante", "Fabricante")}
      ${campo("instrumento", "Instrumento")}${m.tipo === "tension_riendas" ? campo("vencimiento", "Fecha de vencimiento de calibración") : ""}
      ${campo("responsable", "Responsable")}${m.tipo === "tension_riendas" ? campo("viento", "Indicaciones: viento") : ""}`;
    sitio = m.tipo === "verticalidad_mastil"
      ? `<div class="dos">${campo("medio_parante", "Medida de medio parante (cm)", 'inputmode="decimal"')}${campo("desplome_admisible", "Desplome máx. admisible (cm)", 'inputmode="decimal"')}</div>
        <h3>Niveles</h3><p class="nota">Nombre (rienda, empalme, antirrotor, base u otro) y altura de cada nivel. La planilla se arma con los niveles que cargues.</p>
        ${campoA(d.niveles, dis)}${tablaFilas("niveles", d.niveles, COLS_NIVELES, dis)}`
      : `${campo("tolerancia", "Tolerancia (± %)", 'inputmode="decimal"')}
        <h3>Riendas</h3><p class="nota">Las mismas en los tres anclajes. La planilla se arma con las riendas que cargues.</p>
        ${tablaFilas("riendas", d.anclajes[0].riendas, [["nombre", "Rienda", "text"], ["tipo", "Tipo", "text"], ["nominal", "Lectura de referencia"]], dis)}`;
  }
  return `<div class="form med-datos">
    <label>Fecha<input type="date" data-fecha value="${esc(String(m.fecha || "").slice(0, 10))}" ${dis}></label>
    ${perfil}${gen}${sitio}
    ${puede ? `<button class="boton boton-peligro" type="button" id="med-quitar">${m.nueva ? "Descartar esta medición" : "Borrar esta medición"}</button>` : ""}
  </div>`;
}
function tablaFilas(clave, filas, cols, dis, max) {
  const tope = max || MAX_FILAS[clave === "tramos" ? "monopolo" : clave === "niveles" ? "mastil" : "riendas"];
  return `<table class="med-geo" data-tabla="${clave}"><thead><tr>${cols.map(([, t]) => `<th>${t}</th>`).join("")}<th></th></tr></thead><tbody>
    ${filas.map((f, i) => `<tr>${cols.map(([k, t, tipo]) => `<td><input ${tipo === "lista" ? 'list="lista-niveles" autocomplete="off"' : tipo === "text" ? "" : 'inputmode="decimal"'} data-fila="${clave}:${i}:${k}" value="${esc(f[k] ?? "")}" ${dis} aria-label="${t} ${i + 1}"></td>`).join("")}
      <td>${dis ? "" : `<button type="button" class="quitar" data-quitar="${clave}:${i}" aria-label="Quitar la fila ${i + 1}" ${filas.length <= 1 && clave !== "empalmes" ? "disabled" : ""}>${ICO_CERRAR}</button>`}</td></tr>`).join("")}
  </tbody></table>${cols.some((c) => c[2] === "lista") ? `<datalist id="lista-niveles">${nombresNivel(filas).map((x) => `<option value="${esc(x)}">`).join("")}</datalist>` : ""}${dis ? "" : `<button type="button" class="boton boton-chico" data-agregar="${clave}" ${filas.length >= tope ? "disabled" : ""}>+ Agregar fila</button>${filas.length >= tope ? ` <span class="nota">(la planilla no tiene más lugar)</span>` : ""}`}`;
}
// agregar o quitar filas en la medición (tramos, niveles o riendas) manteniendo las lecturas a la par
function cambiarFilas(m, clave, accion, i) {
  const d = m.datos;
  if (clave === "tramos") {
    if (accion === "agregar") { d.tramos.push({ nombre: String(d.tramos.length + 1), ancho: "", altura: "" }); LADOS.forEach((l) => d[l].push({ iz: ["", "", ""], de: ["", "", ""] })); }
    else { d.tramos.splice(i, 1); LADOS.forEach((l) => d[l].splice(i, 1)); }
  } else if (clave === "niveles") {
    if (accion === "agregar") d.niveles.push({ nombre: d.niveles.at(-1)?.nombre || "", altura: "", A: d.niveles.find((n) => n.A !== "" && n.A != null)?.A ?? "", D: ["", "", ""] }); else d.niveles.splice(i, 1);
  } else {
    d.anclajes.forEach((a) => { if (accion === "agregar") a.riendas.push({ nombre: String(a.riendas.length + 1), tipo: a.riendas.at(-1)?.tipo || "", nominal: a.riendas.at(-1)?.nominal ?? "", L: ["", "", ""] }); else a.riendas.splice(i, 1); });
  }
}

// gráfico del monopolo: desplazamientos según la altura, con la tolerancia
function graficoHtml(r) {
  const f = r.filas.filter((x) => x.h != null);
  if (!f.length) return "";
  const W = 300, H = 260, m = { l: 40, r: 12, t: 10, b: 26 };
  const hmax = Math.max(...f.map((x) => x.h), 1);
  const lim = Math.max(r.tol || 0, ...f.flatMap((x) => [Math.abs(x.x ?? 0), Math.abs(x.y ?? 0)]), 1) * 1.15;
  const X = (v) => m.l + ((v + lim) / (2 * lim)) * (W - m.l - m.r), Y = (h) => H - m.b - (h / hmax) * (H - m.t - m.b);
  const linea = (k, c) => {
    const pts = f.filter((x) => x[k] != null).map((x) => `${X(x[k]).toFixed(1)},${Y(x.h).toFixed(1)}`);
    return pts.length ? `<polyline points="${pts.join(" ")}" fill="none" stroke="${c}" stroke-width="2"/>${pts.map((p) => `<circle cx="${p.split(",")[0]}" cy="${p.split(",")[1]}" r="3" fill="${c}"/>`).join("")}` : "";
  };
  const tol = r.tol ? `<line x1="${X(-r.tol)}" y1="${m.t}" x2="${X(-r.tol)}" y2="${H - m.b}" class="tol"/><line x1="${X(r.tol)}" y1="${m.t}" x2="${X(r.tol)}" y2="${H - m.b}" class="tol"/>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" class="med-grafico" role="img" aria-label="Desplazamiento de cada lado según la altura">
    <line x1="${X(0)}" y1="${m.t}" x2="${X(0)}" y2="${H - m.b}" stroke="#555"/>
    <line x1="${m.l}" y1="${H - m.b}" x2="${W - m.r}" y2="${H - m.b}" stroke="#555"/>
    ${tol}${linea("x", "#6CC4D1")}${linea("y", "#F2C14E")}
    <text x="${m.l - 4}" y="${m.t + 8}" text-anchor="end">${numero(hmax / 100, 0)} m</text>
    <text x="${m.l - 4}" y="${H - m.b}" text-anchor="end">0</text>
    <text x="${X(-lim)}" y="${H - 8}">−${numero(lim, 0)} cm</text><text x="${X(lim)}" y="${H - 8}" text-anchor="end">+${numero(lim, 0)} cm</text>
  </svg>
  <p class="med-leyenda"><span style="--c:#6CC4D1">Lado 1 (x)</span><span style="--c:#F2C14E">Lado 2 (y)</span>${r.tol ? `<span class="tol">Tolerancia ±${numero(r.tol, 1)} cm</span>` : ""}</p>`;
}
function resultadoHtml(r) {
  const grande = r.cumple == null ? `<div class="med-veredicto">Faltan lecturas</div>`
    : `<div class="med-veredicto ${r.cumple ? "si" : "no"}">${r.cumple ? "CUMPLE" : "NO CUMPLE"}<small>desplazamiento máx. ${fmtCm(r.max)} · tolerancia H/200 = ${fmtCm(r.tol)} (TIA-222-G)</small></div>`;
  return `${grande}
    <table class="med-res"><thead><tr><th>Tramo</th><th>Altura</th><th>x</th><th>y</th><th>r</th></tr></thead><tbody>
      ${r.filas.map((f) => `<tr class="${f.r != null && r.tol != null && f.r > r.tol ? "fuera" : ""}"><td>${esc(f.nombre)}</td><td>${f.h != null ? numero(f.h / 100, 2) + " m" : "—"}</td>
        <td>${fmtCm(f.x)}</td><td>${fmtCm(f.y)}</td><td${f.r != null && r.tol != null && f.r > r.tol ? ' class="mal"' : ""}><b>${fmtCm(f.r)}</b></td></tr>`).join("")}
    </tbody></table>
    ${graficoHtml(r)}
    ${r.incl ? `<p class="nota">Mayor inclinación entre tramos seguidos: 1/${numero(1 / r.incl.v, 0)} (entre ${esc(r.incl.de)} y ${esc(r.incl.a)}).</p>` : ""}
    <p class="nota">Cálculo igual que la planilla: r = √(x² + y²) en cada tramo, con x del lado 1 e y del lado 2, respecto del tramo 1.</p>`;
}

function refrescarCalculo() {
  const m = MD.m, r = calcularMedicion(m);
  $("#med-pie").innerHTML = pieHtml(m, r);
  const k = MD.pestana;
  const cost = document.querySelector("#medicion .med-costado");
  if (cost && m.tipo === "verticalidad_monopolo" && (k === "lado1" || k === "lado2")) cost.outerHTML = costadoMonopolo(k, m.datos, MD.tramo);
  document.querySelectorAll("[data-desp]").forEach((p) => {
    const i = Number(p.dataset.desp);
    if (m.tipo === "verticalidad_monopolo" && (k === "lado1" || k === "lado2")) {
      const c = k === "lado1" ? "x" : "y", v = r.filas[i][c];
      if (i > 0) p.innerHTML = v == null ? "Desplazamiento: —" : `Desplazamiento ${c}: <b>${numero(v, 1)} cm</b>`;
    } else if (m.tipo === "verticalidad_mastil" && k.startsWith("lado")) p.innerHTML = resNivel(r.filas[i]);
    else if (m.tipo === "tension_riendas" && k.startsWith("anclaje")) p.innerHTML = resRienda(r.anclajes[Number(k.slice(7))].riendas[i], r.tol);
  });
}

function enlazarMedicion(p, m) {
  const d = m.datos;
  const cambio = () => { m.cambiado = true; guardarBorrador(); refrescarCalculo(); };
  const marcarTramo = (i) => {
    if (MD.tramo === i) return;
    MD.tramo = i;
    p.querySelectorAll(".med-tramo").forEach((s) => s.classList.toggle("actual", Number(s.dataset.tramo) === i));
    p.querySelectorAll(".med-costado g[data-i]").forEach((g) => g.classList.toggle("actual", Number(g.dataset.i) === i));
  };
  const entradas = [...p.querySelectorAll("[data-gms], [data-d], [data-l]")];
  entradas.forEach((inp, idx) => {
    const fila = Number((inp.dataset.gms || inp.dataset.d || inp.dataset.l).split(":")[inp.dataset.l ? 1 : inp.dataset.gms ? 1 : 0]);
    inp.onfocus = () => { marcarTramo(fila); inp.select(); bajoElDibujo(inp); };
    inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); entradas[idx + 1]?.focus(); } };
    inp.oninput = () => {
      if (inp.dataset.gms) {
        const [lado, i, cual, k] = inp.dataset.gms.split(":");
        const v = inp.value.replace(/[^\d.,]/g, "");
        if (v !== inp.value) inp.value = v;
        const n = numeroCampo(v);
        inp.classList.toggle("mal", n != null && (isNaN(n) || n < 0 || n > Number(inp.dataset.max)));
        d[lado][Number(i)][cual][Number(k)] = v;
        cambio();
        // grados: una cifra (0 o 1) y pasa solo; minutos y segundos: al completar 2 cifras
        if (((k === "0" && /^\d$/.test(v)) || (k !== "0" && /^\d{2}$/.test(v))) && entradas[idx + 1]) entradas[idx + 1].focus();
        return;
      }
      const v = inp.value.replace(/[^\d.,-]/g, "");
      if (v !== inp.value) inp.value = v;
      inp.classList.toggle("mal", v !== "" && v !== "-" && isNaN(numeroCampo(v)));
      if (inp.dataset.d) { const [i, k] = inp.dataset.d.split(":").map(Number); d.niveles[i].D[k] = v; }
      else { const [a, i, k] = inp.dataset.l.split(":").map(Number); d.anclajes[a].riendas[i].L[k] = v; }
      cambio();
    };
  });
  p.querySelectorAll("[data-signo]").forEach((b) => (b.onclick = () => {
    const inp = b.parentElement.querySelector("input");
    inp.value = inp.value.startsWith("-") ? inp.value.slice(1) : "-" + inp.value;
    inp.dispatchEvent(new Event("input"));
    inp.focus();
  }));
  p.querySelectorAll(".med-tramo").forEach((s) => s.addEventListener("click", () => marcarTramo(Number(s.dataset.tramo))));
  p.querySelectorAll("[data-q]").forEach((b) => (b.onclick = (ev) => {
    ev.stopPropagation();
    const [i, k, v] = b.dataset.q.split(":");
    // tocar de nuevo el valor marcado lo borra (el nivel queda sin medir)
    const quitar = b.getAttribute("aria-pressed") === "true";
    d.niveles[Number(i)].D[Number(k)] = quitar ? "" : v;
    m.cambiado = true; guardarBorrador();
    MD.tramo = quitar ? Number(i) : Math.min(Number(i) + 1, d.niveles.length - 1);
    const y = document.querySelector("#med-cuerpo").scrollTop;
    pintarMedicion();
    const c = document.querySelector("#med-cuerpo"); c.scrollTop = y;
    c.querySelector(`.med-tramo[data-tramo="${MD.tramo}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }));
  if (p.querySelector(".cuartos")) ubicarCuartos(p);
  p.querySelectorAll("[data-dato]").forEach((inp) => (inp.oninput = () => { d[inp.dataset.dato] = inp.value; cambio(); }));
  p.querySelector("[data-fecha]")?.addEventListener("input", (e) => { m.fecha = e.target.value; cambio(); });
  p.querySelector("[data-a-todos]")?.addEventListener("input", (e) => { d.niveles.forEach((n) => (n.A = e.target.value)); cambio(); });
  p.querySelectorAll('[data-fila$=":nombre"][list]').forEach((i) => i.addEventListener("change", () => sumarNombreNivel(i)));
  p.querySelectorAll("[data-fila]").forEach((inp) => (inp.oninput = () => {
    const [clave, i, k] = inp.dataset.fila.split(":");
    if (clave === "riendas") d.anclajes.forEach((a) => (a.riendas[Number(i)][k] = inp.value));
    else d[clave][Number(i)][k] = inp.value;
    cambio();
  }));
  p.querySelectorAll('[data-fila$=":altura"]').forEach((inp) => inp.addEventListener("change", () => {
    const clave = inp.dataset.fila.split(":")[0];
    if (clave === "niveles" && ordenarPorAltura("niveles", d.niveles)) { m.cambiado = true; guardarBorrador(); pintarMedicion(); }
    if (clave === "tramos") {
      // los tramos van con sus lecturas de los dos lados
      const orden = d.tramos.map((t, i) => i);
      const h = (i) => { const n = numeroCampo(d.tramos[i].altura); return n == null || isNaN(n) ? null : n; };
      orden.sort((a, b) => (h(a) == null) - (h(b) == null) || h(a) - h(b));
      if (orden.some((x, i) => x !== i)) {
        d.tramos = orden.map((i) => d.tramos[i]);
        LADOS.forEach((l) => { if (d[l]) d[l] = orden.map((i) => d[l][i]); });
        m.cambiado = true; guardarBorrador(); pintarMedicion();
      }
    }
  }));
  p.querySelectorAll("[data-agregar]").forEach((b) => (b.onclick = () => {
    cambiarFilas(m, b.dataset.agregar, "agregar"); m.cambiado = true; guardarBorrador(); pintarMedicion(); enfocarFilaNueva($("#medicion"), b.dataset.agregar);
  }));
  p.querySelectorAll("[data-quitar]").forEach((b) => (b.onclick = async () => {
    const [clave, i] = b.dataset.quitar.split(":");
    if (!(await confirmar("¿Quitar esta fila? Se borran también sus lecturas."))) return;
    cambiarFilas(m, clave, "quitar", Number(i)); m.cambiado = true; guardarBorrador(); pintarMedicion();
  }));
  $("#med-perfil")?.addEventListener("change", async (e) => {
    const perfil = (await cargarPerfiles()).find((x) => x.id === e.target.value);
    if (!perfil) return;
    aplicarPerfil(m, perfil, MD.o); m.cambiado = true; guardarBorrador(); pintarMedicion();
    aviso(`Perfil «${perfil.nombre}» aplicado`);
  });
  $("#med-ver-perfiles")?.addEventListener("click", () => { guardarBorrador(); const vuelta = structuredClone(m); abrirPerfiles(MED_TIPO[m.tipo].estructura, () => editarMedicion(vuelta, MD.editando)); });
  $("#med-a-perfil")?.addEventListener("click", () => {
    guardarBorrador();
    const vuelta = structuredClone(m);
    const seguia = MD.editando;
    editarPerfil(perfilDesdeMedicion(m), () => editarMedicion(vuelta, seguia));
  });
  $("#med-quitar")?.addEventListener("click", async () => {
    if (!(await borrarMedicion(m))) return;
    MD.m = null;
    abrirMediciones(MD.o, m.tipo);
  });
}

// Menú chico que aparece al mantener apretado un elemento (unos 0,6 s sin moverlo) o con clic derecho.
// El toque normal sigue haciendo lo de siempre.
function mantenerParaMenu(el, opciones) {
  let reloj = null, x0 = 0, y0 = 0, abierto = false;
  const cancelar = () => { clearTimeout(reloj); reloj = null; };
  const abrir = (x, y) => {
    abierto = true;
    navigator.vibrate?.(30);
    document.querySelector(".menu-ctx")?.remove();
    const m = document.createElement("div");
    m.className = "menu-ctx"; m.setAttribute("role", "menu");
    m.innerHTML = opciones().map(([t, , peligro, icono], i) => `<button type="button" role="menuitem" data-i="${i}" class="${peligro ? "peligro" : ""}">${ICONO[icono || "borrar"]}${esc(t)}</button>`).join("");
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(x - r.width / 2, innerWidth - r.width - 8)) + "px";
    m.style.top = Math.max(8, Math.min(y - r.height - 12, innerHeight - r.height - 8)) + "px";
    const cerrar = () => { m.remove(); document.removeEventListener("pointerdown", fuera, true); setTimeout(() => (abierto = false), 300); };
    const fuera = (e) => { if (!m.contains(e.target)) cerrar(); };
    setTimeout(() => document.addEventListener("pointerdown", fuera, true), 0);
    m.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => { cerrar(); setTimeout(() => (abierto = false), 0); opciones()[Number(b.dataset.i)][1](); }));
    m.querySelector("button")?.focus();
  };
  el.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; cancelar(); reloj = setTimeout(() => { reloj = null; abrir(x0, y0); }, 600); });
  el.addEventListener("pointermove", (e) => { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 8) cancelar(); });
  for (const t of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(t, cancelar);
  el.addEventListener("contextmenu", (e) => { e.preventDefault(); cancelar(); abrir(e.clientX, e.clientY); });
  // el toque que termina de mantener apretado no abre la medición
  el.addEventListener("click", (e) => { if (abierto) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}

// Borra una medición: de la base (si ya se había subido), de los pendientes sin señal y del borrador del dispositivo
async function borrarMedicion(m) {
  if (!m || !(await confirmar(`¿Borrar la medición del ${fecha(String(m.fecha).slice(0, 10))}? No se puede deshacer.`))) return false;
  try {
    // ¿ya está en la base? Las que vienen de la base traen autor; las recién guardadas en esta sesión, «creado».
    // Las guardadas sin señal (todavía en pendientes) no se subieron: alcanza con sacarlas de la cola.
    const sinSubir = S.pend.some((x) => x.op === "guardarMedicion" && x.args[0].id === m.id);
    if (m.autor || (m.creado && !sinSubir)) await S.api.borrarMedicion(m.id);
    S.pend = S.pend.filter((x) => !(x.op === "guardarMedicion" && x.args[0].id === m.id));
    guardarPend();
    if (MD.m?.id === m.id) MD.m = null;   // si no, al cerrar se volvería a guardar como borrador
    quitarBorrador(m.id);
    aviso("Medición borrada");
    return true;
  } catch (e) {
    aviso(sinRed(e) ? "Sin conexión: para borrar una medición que ya se subió hace falta señal." : e.message, true, 8000);
    return false;
  }
}

async function guardarMedicionActual() {
  const m = MD.m, r = calcularMedicion(m);
  const b = $("#med-guardar");
  b.disabled = true;
  const fila = { id: m.id, estructura_id: m.estructura_id, tipo: m.tipo, fecha: m.fecha || hoy(), datos: m.datos, resultado: resumenMedicion(m, r), origen: m.origen || "obra" };
  try {
    await S.api.guardarMedicion(fila);
    quitarBorrador(m.id);
    m.nueva = false; m.cambiado = false; m.resultado = fila.resultado; m.creado = m.creado || new Date().toISOString();
    MD.editando = false; MD.original = null;
    if (!esperando().some((x) => x.op === "guardarMedicion" && x.args[0].id === m.id))
      aviso(r.cumple == null ? "Medición guardada (faltan lecturas)" : `Medición guardada: ${r.cumple ? "cumple" : "no cumple"}`);
    pintarMedicion();
  } catch (e) { aviso(e.message, true, 9000); b.disabled = false; }
}

// ---- pantalla de perfiles
async function abrirPerfiles(tipoEst, volver) {
  const p = pantallaMedicion();
  p.innerHTML = `${barraMed("Perfiles de modelos", "Volver")}
    <div class="med-cuerpo"><p class="nota">Cada perfil es un modelo de estructura (marca y altura) con los datos de su planilla. Al cargar una medición se elige el perfil y después se ajustan los datos del sitio.</p>
      ${editorObra() || editorMant() ? `<div class="dos"><button class="boton boton-primario" type="button" data-nuevo="monopolo">+ Nuevo perfil de monopolo</button><button class="boton boton-primario" type="button" data-nuevo="mastil">+ Nuevo perfil de mástil</button></div>` : ""}
      <ul class="med-lista" id="perfiles-lista"><li class="nota">Cargando…</li></ul></div>`;
  p.querySelector("[data-volver]").onclick = volver;
  const perfiles = await cargarPerfiles(true);
  const ul = $("#perfiles-lista");
  if (!ul) return;
  // ordenados por licitación (los que no tienen, al final); dentro de cada una, monopolos, mástiles y por altura
  const licDe = (x) => licitacionesDe(x)[0] || "";
  const orden = [...perfiles].sort((a, b) => (!licDe(a)) - (!licDe(b)) || licDe(a).localeCompare(licDe(b), "es", { numeric: true })
    || (a.tipo === "monopolo" ? 0 : 1) - (b.tipo === "monopolo" ? 0 : 1) || (Number(a.datos.altura_m) || 0) - (Number(b.datos.altura_m) || 0) || a.nombre.localeCompare(b.nombre, "es"));
  // agrupados por licitación, cada una se pliega y despliega (se recuerda cuáles quedaron abiertas); arriba, un buscador
  const CLAVE_ABIERTAS = "obras-oici-perfiles-abiertos-v1";
  const abiertas = new Set(leerJSON(CLAVE_ABIERTAS) || []);
  const grupos = new Map();
  for (const x of orden) { const g = licDe(x); if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(x); }
  const nombreLic = (l) => (l[0] && licDe(l[0]) ? `Licitación ${esc(String(l[0].datos.licitaciones).split(/[,;\s]+/).filter(Boolean)[0])}` : "Sin licitación");
  const cargasTxt = (x) => (x.datos.cargas?.length ? `${x.datos.cargas.length} ${x.datos.cargas.length === 1 ? "carga prevista" : "cargas previstas"}` : "sin cargas previstas");
  const itemHtml = (x) => `<li><button type="button" data-perfil="${esc(x.id)}"><span><b>${esc(x.nombre)}</b> <span class="med-chip">${x.tipo === "monopolo" ? "Monopolo" : "Mástil"}</span></span>
      <small>${esc(x.datos.fabricante || "sin fabricante")}${x.datos.licitaciones ? ` · ${esc(x.datos.licitaciones)}` : ""} · ${x.tipo === "monopolo" ? `${x.datos.tramos?.length || 0} tramos` : `${nivelesDe(x)?.length || 0} niveles${tieneCompleta(x) ? ` + ${empalmesDe(x).length} empalmes` : " · sin empalmes"} · ${x.datos.riendas?.length || 0} riendas por anclaje`} · ${cargasTxt(x)}${x.autor ? ` · cambiado por ${esc(x.autor)}` : ""}</small></button></li>`;
  if (grupos.size > 1 && !$("#pf-buscar", p)) ul.insertAdjacentHTML("beforebegin", `<div class="form pf-buscar"><label>Buscar licitación<input id="pf-buscar" type="search" placeholder="Ej. P104556" autocomplete="off"></label></div>`);
  ul.innerHTML = (MD.perfilesFalta ? `<li class="nota">Para guardar perfiles hay que correr sql/parte26_perfiles.sql en Neon. Mientras tanto se usan los que vienen con la web.</li>` : "")
    + [...grupos].map(([g, l]) => `<li class="pf-lic" data-lic="${esc(g)}" data-buscar="${esc([g, ...l.map((x) => `${x.datos.licitaciones || ""} ${x.nombre}`)].join(" ").toLowerCase())}">
      <details ${abiertas.has(g) || grupos.size === 1 ? "open" : ""}><summary>${nombreLic(l)} <small>${l.length} ${l.length === 1 ? "perfil" : "perfiles"}</small></summary>
      <ul class="med-lista">${l.map(itemHtml).join("")}</ul></details></li>`).join("")
    + `<li class="nota pf-nada" hidden>No hay perfiles de esa licitación.</li>`;
  ul.querySelectorAll(".pf-lic details").forEach((d) => d.addEventListener("toggle", () => {
    if ($("#pf-buscar", p)?.value.trim()) return;   // lo que abre el buscador no se recuerda
    const g = d.parentElement.dataset.lic; if (d.open) abiertas.add(g); else abiertas.delete(g);
    escribirJSON(CLAVE_ABIERTAS, [...abiertas]);
  }));
  const buscar = $("#pf-buscar", p);
  if (buscar) buscar.oninput = () => {
    const t = buscar.value.trim().toLowerCase(); let n = 0;
    ul.querySelectorAll(".pf-lic").forEach((li) => { const ok = !t || li.dataset.buscar.includes(t); li.hidden = !ok; if (ok) n++;
      li.querySelector("details").open = t ? ok : abiertas.has(li.dataset.lic); });
    ul.querySelector(".pf-nada").hidden = n > 0;
  };
  ul.querySelectorAll("[data-perfil]").forEach((b) => (b.onclick = () => editarPerfil(structuredClone(perfiles.find((x) => x.id === b.dataset.perfil)), () => abrirPerfiles(tipoEst, volver))));
  p.querySelectorAll("[data-nuevo]").forEach((b) => (b.onclick = () => editarPerfil(perfilVacio(b.dataset.nuevo), () => abrirPerfiles(tipoEst, volver))));
}
const perfilVacio = (tipo) => ({ id: nuevoId(), nombre: "", tipo, nuevo: true, datos: tipo === "monopolo"
  ? { fabricante: "", altura_m: "", cargas: [], tramos: ["1", "2", "3", "4", "Tope"].map((nombre) => ({ nombre, ancho: "", altura: "" })) }
  : { fabricante: "", altura_m: "", cargas: [], medio_parante: "", desplome_admisible: "", tolerancia: 30, anclajes: ["A", "B", "C"],
      niveles: [{ nombre: "", altura: "", A: 120 }], empalmes: [], riendas: [{ nombre: "1", tipo: "", nominal: "" }] } });
function perfilDesdeMedicion(m) {
  const d = m.datos, p = perfilVacio(MED_TIPO[m.tipo].estructura);
  const base = MD.perfiles?.find((x) => x.id === d.perfil_id);
  if (base) Object.assign(p.datos, structuredClone(base.datos));
  p.nombre = base ? `${base.nombre} (copia)` : "";
  p.datos.fabricante = d.fabricante || p.datos.fabricante;
  if (m.tipo === "verticalidad_monopolo") { p.datos.tramos = d.tramos.map(({ nombre, ancho, altura }) => ({ nombre, ancho, altura })); p.datos.altura_m = numeroCampo(d.altura) ? numeroCampo(d.altura) / 100 : ""; }
  if (m.tipo === "verticalidad_mastil") {
    const niv = d.niveles.map(({ nombre, altura, A }) => ({ nombre: nombre || "", altura, A }));
    if (d.version === "completa" && p.datos.niveles?.length) p.datos.empalmes = niv.filter((c) => !p.datos.niveles.some((b) => mismaAltura(b, c)));
    else if (d.version === "completa") p.datos.empalmes = niv.filter((n) => /empalme/i.test(n.nombre));
    else p.datos.niveles = niv;
    Object.assign(p.datos, { medio_parante: d.medio_parante, desplome_admisible: d.desplome_admisible });
  }
  if (m.tipo === "tension_riendas") Object.assign(p.datos, { riendas: d.anclajes[0].riendas.map(({ nombre, tipo, nominal }) => ({ nombre, tipo, nominal })), tolerancia: d.tolerancia, anclajes: d.anclajes.map((a) => a.nombre) });
  return p;
}
// ---- cargas previstas del modelo (las mismas columnas que la carga prevista del ART)
const ANTENAS_ART = ["CELULAR SECTORIAL", "RADIOS", "GRID (0.60M)", "GRID (2,0m)", "ESTANDAR 4FT (1,2M)", "ESTANDAR 7FT (2,1M)"];
const COLS_CARGAS = [["antena", "Antena", "antena"], ["altura", "Altura (m)"], ["cantidad", "Cantidad"], ["peso", "Peso unit. (kg)"], ["forma", "Forma", "forma"],
  ["ancho_mm", "Ancho (mm)", "caja"], ["alto_mm", "Alto (mm)", "caja"], ["prof_mm", "Prof. (mm)"], ["diametro_cm", "Ø (cm)", "cil"], ["comentario", "Comentario", "text"]];
function tablaCargas(filas, dis, vacio = "Todavía no tiene cargas previstas.") {
  const antenas = [...new Set([...ANTENAS_ART, ...(MD.perfiles || []).flatMap((p) => (p.datos?.cargas || []).map((c) => String(c.antena || "").trim())), ...filas.map((c) => String(c.antena || "").trim())].filter(Boolean))];
  const celda = (f, i, k, t, tipo) => {
    const fo = f.forma === "cilindro" ? "cilindro" : "caja";
    if (tipo === "forma") return `<td><select data-fila="cargas:${i}:forma" ${dis} aria-label="Forma ${i + 1}"><option value="caja" ${fo === "caja" ? "selected" : ""}>Caja</option><option value="cilindro" ${fo === "cilindro" ? "selected" : ""}>Cilíndrica</option></select></td>`;
    if ((tipo === "caja" && fo === "cilindro") || (tipo === "cil" && fo === "caja")) return `<td class="celda-no"></td>`;
    return `<td><input ${tipo === "antena" ? 'list="lista-antenas" autocomplete="off"' : tipo === "text" ? "" : 'inputmode="decimal"'} data-fila="cargas:${i}:${k}" value="${esc(f[k] ?? "")}" ${dis} aria-label="${t} ${i + 1}"></td>`;
  };
  const cuerpo = filas.length ? filas.map((f, i) => `<tr>${COLS_CARGAS.map(([k, t, tipo]) => celda(f, i, k, t, tipo)).join("")}
      <td>${dis ? "" : `<button type="button" class="quitar" data-quitar="cargas:${i}" aria-label="Quitar la carga ${i + 1}">${ICO_CERRAR}</button>`}</td></tr>`).join("")
    : `<tr><td colspan="${COLS_CARGAS.length + 1}" class="nota">${vacio}</td></tr>`;
  return `<div class="med-cargas-caja"><table class="med-geo med-cargas" data-tabla="cargas"><thead><tr>${COLS_CARGAS.map(([, t]) => `<th>${t}</th>`).join("")}<th></th></tr></thead><tbody>${cuerpo}</tbody></table></div>
    <datalist id="lista-antenas">${antenas.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>
    <p class="nota">Caja: ancho × alto es la cara que da al viento. Cilíndrica (parábolas): el diámetro. La profundidad queda anotada.</p>
    ${dis ? "" : `<button type="button" class="boton boton-chico" data-agregar="cargas">+ Agregar carga</button>`}`;
}
// ordena las filas de una tabla del perfil por altura: las cargas de arriba hacia abajo, los niveles desde la base;
// las filas sin altura quedan al final. Devuelve si cambió el orden.
function ordenarPorAltura(clave, filas) {
  if (!Array.isArray(filas) || !["cargas", "niveles", "empalmes", "tramos"].includes(clave)) return false;
  const h = (f) => { const n = numeroCampo(f.altura); return n == null || isNaN(n) ? null : n; };
  const baja = clave === "cargas";
  const antes = filas.slice();
  filas.sort((a, b) => (h(a) == null) - (h(b) == null) || (baja ? h(b) - h(a) : h(a) - h(b)));
  return filas.some((f, i) => f !== antes[i]);
}
function editarPerfil(pf, volver) {
  const p = pantallaMedicion(), d = pf.datos, puede = editorObra() || editorMant(), dis = puede ? "" : "disabled";
  if (!Array.isArray(d.cargas)) d.cargas = [];
  // las medidas escritas como texto en el comentario pasan a números (quedan así al guardar)
  const pasadas = d.cargas.filter((c) => !c.forma && (medidasDeTexto(c.comentario) || cargaConMedidas(c).diametro_cm)).length;
  d.cargas = d.cargas.map(cargaConMedidas);
  if (pasadas && puede) pf.medidasPasadas = (pf.medidasPasadas || 0) + pasadas;
  if (pf.tipo === "mastil") {
    if (!Array.isArray(d.empalmes)) d.empalmes = esViejoCompleto(pf) ? (d.niveles || []).filter((n) => /empalme/i.test(n.nombre)) : structuredClone(empalmesDe(pf));
    delete d.niveles_completa; delete d.version;   // formato viejo: ya pasado a «empalmes»
  }
  const vista = `perfil:${pf.id}`, y = guardarScroll(p, vista);
  const campo = (k, t, extra = "") => `<label>${t}<input data-pd="${k}" value="${esc(d[k] ?? "")}" ${dis} ${extra}></label>`;
  p.innerHTML = `${barraMed(pf.nuevo ? "Nuevo perfil" : esc(pf.nombre), "Perfiles", puede ? `<button class="boton boton-primario boton-chico" type="button" id="pf-guardar">Guardar</button>` : "")}
    <div class="med-cuerpo"><div class="form med-datos">
      <label>Nombre<input id="pf-nombre" value="${esc(pf.nombre)}" placeholder="Ej. Mástil 100 m" ${dis}></label>
      <p class="nota">Planilla: <b>${pf.tipo === "monopolo" ? "verticalidad de monopolo" : "mástil (verticalidad y tensión de riendas)"}</b></p>
      <div class="dos">${campo("fabricante", "Fabricante")}${campo("altura_m", "Altura (m)", 'inputmode="decimal"')}</div>
      ${campo("licitaciones", "Licitaciones con este modelo (separadas por coma)", 'placeholder="Ej. P123456" autocapitalize="characters"')}
      <p class="nota">Las estructuras de esas licitaciones (y de esta altura) toman este perfil solas al empezar una medición.</p>
      ${pf.tipo === "monopolo"
        ? `<h3>Tramos</h3>${tablaFilas("tramos", d.tramos, [["nombre", "Tramo", "text"], ["ancho", "Ancho (cm)"], ["altura", "Altura (cm)"]], dis)}`
        : `<div class="dos">${campo("medio_parante", "Medio parante (cm)", 'inputmode="decimal"')}${campo("desplome_admisible", "Desplome admisible (cm)", 'inputmode="decimal"')}</div>
          <h3>Verticalidad</h3>${campoA(d.niveles, dis)}
          <h4 class="pf-variante">Riendas y antirrotor <small>«+ Nueva (riendas y antirrotor)»</small></h4>${tablaFilas("niveles", d.niveles, COLS_NIVELES, dis)}
          <h4 class="pf-variante">Empalmes <small>se suman a los de arriba en «+ Nueva completa»</small></h4>
          ${d.empalmes.length ? "" : '<p class="nota">Todavía no tiene empalmes: cargá solo los que faltan arriba; la medición completa los une con los de riendas y antirrotor, por altura.</p>'}
          ${tablaFilas("empalmes", d.empalmes, COLS_NIVELES, dis, MAX_FILAS.mastil)}
          <h3>Riendas (iguales en cada anclaje)</h3>
          <div class="dos">${campo("tolerancia", "Tolerancia (± %)", 'inputmode="decimal"')}<label>Anclajes<input data-pd-anclajes value="${esc((d.anclajes || ["A", "B", "C"]).join(", "))}" ${dis}></label></div>
          ${tablaFilas("riendas", d.riendas, [["nombre", "Rienda", "text"], ["tipo", "Tipo", "text"], ["nominal", "Lectura de referencia"]], dis)}`}
      <h3>Cargas previstas</h3>
      <p class="nota">Antenas que el modelo tiene que soportar, por altura (las que se cargan en la carga prevista del ART).</p>
      ${pf.medidasPasadas ? `<p class="nota aviso-suave">Las medidas que estaban escritas en el comentario (${pf.medidasPasadas === 1 ? "una carga" : `${pf.medidasPasadas} cargas`}) se pasaron a números. Revisalas y tocá Guardar para que queden así.</p>` : ""}
      ${tablaCargas(d.cargas, dis)}
      ${puede && !pf.nuevo && S.perfil?.admin ? `<button class="boton boton-peligro" type="button" id="pf-borrar">Borrar este perfil</button>` : ""}
      ${puede && !pf.nuevo ? `<button class="boton" type="button" id="pf-duplicar">Duplicar (para otra marca o altura)</button>` : ""}
    </div></div>`;
  volverAlScroll(p, vista, y);
  p.querySelector("[data-volver]").onclick = volver;
  p.querySelectorAll("[data-pd]").forEach((i) => (i.oninput = () => (d[i.dataset.pd] = i.value)));
  p.querySelector("[data-pd-anclajes]")?.addEventListener("input", (e) => (d.anclajes = e.target.value.split(/[,;\s]+/).filter(Boolean).slice(0, 3)));
  $("#pf-nombre")?.addEventListener("input", (e) => (pf.nombre = e.target.value));
  p.querySelector("[data-a-todos]")?.addEventListener("input", (e) => [...d.niveles, ...(d.empalmes || [])].forEach((n) => (n.A = e.target.value)));
  p.querySelectorAll("[data-fila]").forEach((i) => (i.oninput = () => { const [c, n, k] = i.dataset.fila.split(":"); d[c][Number(n)][k] = i.value; }));
  p.querySelectorAll('[data-fila$=":nombre"][list]').forEach((i) => i.addEventListener("change", () => sumarNombreNivel(i)));
  p.querySelectorAll('select[data-fila$=":forma"]').forEach((i) => i.addEventListener("change", () => editarPerfil(pf, volver)));
  // al terminar de escribir una altura, la tabla se reordena
  p.querySelectorAll('[data-fila$=":altura"]').forEach((i) => i.addEventListener("change", () => {
    const c = i.dataset.fila.split(":")[0];
    if (ordenarPorAltura(c, d[c])) editarPerfil(pf, volver);
  }));
  p.querySelectorAll("[data-agregar]").forEach((b) => (b.onclick = () => {
    const c = b.dataset.agregar, ult = d[c].at(-1) || {};
    d[c].push(c === "cargas" ? { antena: "", altura: ult.altura ?? "", cantidad: "", forma: "caja", ancho_mm: "", alto_mm: "", prof_mm: "", diametro_cm: "", comentario: "" } : c === "tramos" ? { nombre: String(d[c].length + 1), ancho: "", altura: "" } : c === "niveles" || c === "empalmes" ? { nombre: c === "empalmes" ? "Empalme" : ult.nombre || "", altura: "", A: d.niveles.find((n) => n.A !== "" && n.A != null)?.A ?? "" } : { nombre: String(d[c].length + 1), tipo: ult.tipo || "", nominal: ult.nominal ?? "" });
    editarPerfil(pf, volver);
    enfocarFilaNueva(p, c);
  }));
  p.querySelectorAll("[data-quitar]").forEach((b) => (b.onclick = () => { const [c, n] = b.dataset.quitar.split(":"); d[c].splice(Number(n), 1); editarPerfil(pf, volver); }));
  $("#pf-duplicar")?.addEventListener("click", () => editarPerfil({ ...structuredClone(pf), id: nuevoId(), nombre: `${pf.nombre} (copia)`, nuevo: true }, volver));
  $("#pf-borrar")?.addEventListener("click", async () => {
    if (!(await confirmar(`¿Borrar el perfil «${pf.nombre}»? Las mediciones ya hechas no cambian.`))) return;
    try { await S.api.borrarPerfil(pf.id); await cargarPerfiles(true); aviso("Perfil borrado"); volver(); } catch (e) { aviso(e.message, true); }
  });
  $("#pf-guardar")?.addEventListener("click", async () => {
    if (!pf.nombre.trim()) return aviso("Ponele un nombre al perfil.", true);
    const limpio = (v) => (v === "" || v == null ? "" : isNaN(numeroCampo(v)) ? v : numeroCampo(v));
    const datos = structuredClone(d);
    datos.altura_m = limpio(datos.altura_m);
    for (const c of ["cargas", "niveles", "empalmes", "tramos"]) ordenarPorAltura(c, datos[c]);
    datos.riendas?.sort((a, b) => String(a.nombre ?? "").localeCompare(String(b.nombre ?? ""), "es", { numeric: true }));
    for (const c of ["tramos", "niveles", "empalmes", "riendas", "cargas"]) datos[c]?.forEach((f) => { for (const k of ["ancho", "altura", "A", "nominal", "cantidad", "peso", "ancho_mm", "alto_mm", "prof_mm", "diametro_cm"]) if (k in f) f[k] = limpio(f[k]); });
    // una carga sin antena, medidas ni comentario no se guarda (el nombre de la antena queda tal cual, como en el ART);
    // de las medidas quedan solo las de su forma: caja → ancho, alto y prof.; cilíndrica → diámetro y prof.
    const MED = ["ancho_mm", "alto_mm", "prof_mm", "diametro_cm"];
    datos.cargas = (datos.cargas || []).filter((c) => [c.antena, c.comentario, ...MED.map((k) => c[k])].some((v) => String(v ?? "").trim() !== ""))
      .map((c) => { const cil = c.forma === "cilindro";
        return { ...c, forma: cil ? "cilindro" : "caja", antena: String(c.antena || "").trim(), comentario: String(c.comentario || "").trim(),
          ancho_mm: cil ? "" : c.ancho_mm ?? "", alto_mm: cil ? "" : c.alto_mm ?? "", prof_mm: c.prof_mm ?? "", diametro_cm: cil ? c.diametro_cm ?? "" : "" }; });
    try {
      await S.api.guardarPerfil({ id: pf.id, nombre: pf.nombre.trim(), tipo: pf.tipo, datos });
      await cargarPerfiles(true);
      aviso(`Perfil «${pf.nombre.trim()}» guardado`);
      volver();
    } catch (e) { aviso(sinRed(e) ? "Sin conexión: los perfiles se guardan con señal." : e.message, true, 9000); }
  });
}

// ---- Excel: se rellena la planilla original sin tocar su formato, imágenes, fórmulas ni gráfico.
// Excel recalcula al abrir; igual se dejan escritos los resultados (para los programas que no recalculan).
const colNum = (ref) => [...ref.match(/^[A-Z]+/)[0]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const RE_F = /<f\b[^>]*\/>|<f\b[^>]*>[\s\S]*?<\/f>/;
function ponerCelda(hoja, ref, v) {
  const xml = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const re = new RegExp(`<c r="${ref}"((?:\\s+[a-z:]+="[^"]*")*)\\s*(?:/>|>([\\s\\S]*?)</c>)`);
  const m = hoja.match(re);
  const attrs = m ? m[1].replace(/\s+t="[^"]*"/, "") : "";
  const f = m?.[2]?.match(RE_F)?.[0] || "";
  let cel;
  if (f) cel = v == null ? `<c r="${ref}"${attrs}>${f}</c>` : typeof v === "number" ? `<c r="${ref}"${attrs}>${f}<v>${v}</v></c>` : `<c r="${ref}"${attrs} t="str">${f}<v>${xml(v)}</v></c>`;
  else if (v == null || v === "") cel = `<c r="${ref}"${attrs}/>`;
  else if (typeof v === "number") cel = `<c r="${ref}"${attrs}><v>${v}</v></c>`;
  else cel = `<c r="${ref}"${attrs} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  if (m) return hoja.replace(m[0], cel);
  const fila = ref.match(/\d+$/)[0];
  const rm = hoja.match(new RegExp(`<row r="${fila}"[^>]*?(?:/>|>([\\s\\S]*?)</row>)`));
  if (!rm) return hoja;
  if (rm[0].endsWith("/>")) return hoja.replace(rm[0], rm[0].replace(/\s*\/>$/, `>${cel}</row>`));
  const sig = [...rm[1].matchAll(/<c r="([A-Z]+)\d+"/g)].find((x) => colNum(x[1]) > colNum(ref));
  const dentro = sig ? rm[1].replace(new RegExp(`<c r="${sig[1]}${fila}"`), `${cel}<c r="${sig[1]}${fila}"`) : rm[1] + cel;
  return hoja.replace(rm[0], rm[0].replace(rm[1], dentro));
}
// Las plantillas están en la base (sql/parte41), no en el repositorio público. Se guarda una copia en el
// dispositivo para exportar sin señal; se borra al salir de la cuenta.
const CLAVE_PLANTILLAS = "obras-oici-plantillas-v1";
const PLANTILLAS_USADAS = ["mastil-verticalidad.xlsx", "mastil-riendas.xlsx", "verticalidad-monopolo.xlsx", "solicitud-oi.xlsx", "notificacion.docx"];
async function bajarPlantilla(nombre) {
  const copias = leerJSON(CLAVE_PLANTILLAS) || {};
  let p = null, falla = null;
  if (navigator.onLine) {
    try { p = await S.api.plantilla(nombre); } catch (e) { falla = e; }
    if (p?.contenido) { copias[nombre] = p; escribirJSON(CLAVE_PLANTILLAS, copias); }
  }
  p = p?.contenido ? p : copias[nombre];
  if (!p?.contenido) {
    if (falla) throw falla;
    throw new Error(navigator.onLine
      ? `Falta la plantilla «${nombre}» en la base. Un administrador la sube en Ajustes > Plantillas de exportación.`
      : `Sin conexión y sin copia de la plantilla «${nombre}» en este dispositivo. Exportá una vez con señal.`);
  }
  const bin = atob(p.contenido), b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}
async function abrirPlantilla(archivo) {
  const XLSX = await prepararExcel();
  const zip = XLSX.CFB.read(await bajarPlantilla(archivo.replace(/^plantillas\//, "")), { type: "buffer" });
  return {
    XLSX, zip,
    leer: (n) => new TextDecoder().decode(XLSX.CFB.find(zip, "/" + n).content),
    poner: (n, t) => { const e = XLSX.CFB.find(zip, "/" + n); e.content = new TextEncoder().encode(t); e.size = e.content.length; },
  };
}
// ---- Cuadernos de obra a un documento Word (.docx armado a mano: título, una sección por estructura u obra)
// «cuales»: { estructura: Set de ids, obra: Set de ids } para limitar a las filas de la Tabla; sin nada, todos.
async function exportarCuadernos(boton, cuales = null, uno = null, origen = "obra") {
  const mant = origen === "mantenimiento";
  const original = boton?.textContent, conTexto = boton && !boton.querySelector("svg");
  if (boton) { boton.disabled = true; if (conTexto) boton.textContent = "Armando el documento…"; }
  try {
    const [XLSX, todasNotas] = await Promise.all([prepararExcel(), conTiempo(S.api.cuadernoTodo(), 30000)]);
    const notas = todasNotas.filter((n) => (n.origen || "obra") === origen);
    const grupos = [];
    for (const [tipo, clave, nombre] of [["estructura", "estructura_id", "Estructuras"], ["obra", "obra_id", "Obras"]]) {
      const porId = new Map();
      for (const n of notas) if (n[clave] != null && (!cuales || cuales[tipo]?.has(n[clave]))) (porId.get(n[clave]) || porId.set(n[clave], []).get(n[clave])).push(n);
      const elems = [...porId.entries()].map(([id, ns]) => ({ o: buscarElemento(tipo, id) || { codigo: `#${id}` }, ns }))
        .sort((a, b) => String(a.o.codigo).localeCompare(String(b.o.codigo), "es", { numeric: true }));
      if (elems.length) grupos.push({ nombre, tipo, elems });
    }
    const total = grupos.reduce((t, g) => t + g.elems.reduce((u, e) => u + e.ns.length, 0), 0);
    if (!total) return aviso("No hay entradas de cuaderno para exportar", true);
    // fotos (van en el Word, debajo de su entrada) y notas de voz (van aparte, en la carpeta «audios», con un enlace en el Word)
    const idsNotas = grupos.flatMap((g) => g.elems.flatMap((e) => e.ns.map((n) => n.id)));
    let adjs = [];
    try { adjs = await S.api.adjuntos(idsNotas); } catch (e) { aviso("No se pudieron bajar las fotos y audios: el Word sale solo con el texto.", true); }
    const binarios = new Map();
    for (const [i, a] of adjs.entries()) {
      if (boton && conTexto) boton.textContent = `Bajando fotos y audios ${i + 1}/${adjs.length}…`;
      const b64 = await S.api.adjuntoDatos(a.id).catch(() => null);
      if (!b64) continue;
      const bin = atob(b64), u8 = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
      binarios.set(a.id, u8);
    }
    const adjDe = (id) => adjs.filter((a) => a.nota_id === id && binarios.has(a.id));
    const medias = [], rels = [], audios = [];
    const extAudio = (m) => (/mp4|aac|m4a/.test(m) ? "m4a" : /ogg/.test(m) ? "ogg" : /mpeg|mp3/.test(m) ? "mp3" : "webm");
    const x = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const corrida = (t, extra = "") => String(t ?? "").split("\n").map((l, i) => `${i ? "<w:br/>" : ""}<w:t xml:space="preserve">${x(l)}</w:t>`).join("").replace(/^/, `<w:r>${extra}`) + "</w:r>";
    const par = (t, estilo, extra = "") => `<w:p>${estilo ? `<w:pPr><w:pStyle w:val="${estilo}"/></w:pPr>` : ""}${corrida(t, extra)}</w:p>`;
    const nombreCuad = mant ? "mantenimiento" : "obra";
    const cuerpo = [par(uno ? `Cuaderno de ${nombreCuad} ${uno.codigo}` : `Cuadernos de ${nombreCuad}`, "Title"), par(`${mant ? "Mantenimiento OICI" : "Proyectos OICI"} · exportado el ${fecha(hoy())} · ${total} entrada${total === 1 ? "" : "s"}`, "Subtitle")];
    for (const g of grupos) {
      cuerpo.push(par(g.nombre, "Heading1"));
      for (const { o, ns } of g.elems) {
        const sub = g.tipo === "estructura" ? [o.nombre, o.estructura, o.licitacion].filter(Boolean).join(" · ") : [o.sala, o.localidad].filter(Boolean).join(" · ");
        cuerpo.push(par(`${o.codigo}${sub ? ` — ${sub}` : ""}`, "Heading2"));
        for (const n of ns) {
          cuerpo.push(`<w:p><w:pPr><w:pStyle w:val="Meta"/></w:pPr>${corrida(`${fecha(n.fecha)} · ${n.tipo[0] + n.tipo.slice(1).toLowerCase()}${n.autor ? ` · ${n.autor}` : ""}`, "<w:rPr><w:b/></w:rPr>")}</w:p>`);
          if (n.texto) cuerpo.push(par(n.texto));
          // notas de voz: un enlace al archivo, que queda en la carpeta «audios» al lado del Word
          // cada audio lleva un número: «Audio 03» en el Word es audios/Audio 03.webm en el .zip
          for (const a of adjDe(n.id).filter((y) => y.tipo === "audio")) {
            const num = String(audios.length + 1).padStart(2, "0"), nombre = `audios/Audio ${num}.${extAudio(a.mime)}`;
            audios.push([nombre, binarios.get(a.id)]);
            const rid = `rIdH${rels.length + 1}`;
            rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(nombre.replace(/ /g, "%20"))}" TargetMode="External"/>`);
            cuerpo.push(`<w:p><w:pPr><w:spacing w:before="40" w:after="80"/></w:pPr><w:hyperlink r:id="${rid}"><w:r><w:rPr><w:rFonts w:ascii="Segoe UI Emoji" w:hAnsi="Segoe UI Emoji"/><w:sz w:val="28"/></w:rPr><w:t xml:space="preserve">🔊 </w:t></w:r><w:r><w:rPr><w:b/><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">Audio ${num}</w:t></w:r><w:r><w:rPr><w:color w:val="666666"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">  (${minSeg(a.duracion_s)})</w:t></w:r></w:hyperlink></w:p>`);
          }
          // fotos debajo del texto, de a dos por renglón: las dos con la misma altura y, juntas, el ancho de la hoja
          // (dos horizontales quedan más bajas y anchas; dos verticales, a 9 cm de alto). Va en una tabla sin
          // bordes para que Word no pase la segunda al renglón de abajo.
          const fotos = adjDe(n.id).filter((y) => y.tipo === "foto");
          const CM = 360000, TW = 567, ANCHO = 16.4, HUECO = 0.4, ALTO_MAX = 9;
          const dibujo = (a, wcm, hcm) => {
            medias.push([`media/foto${a.id}.jpg`, binarios.get(a.id)]);
            const rid = `rIdF${a.id}`, num = medias.length + 100, w = Math.round(wcm * CM), h = Math.round(hcm * CM);
            rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/foto${a.id}.jpg"/>`);
            return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w}" cy="${h}"/><wp:docPr id="${num}" name="Foto ${num}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${num}" name="foto${a.id}.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
          };
          const prop = (a) => (a.alto && a.ancho) ? a.ancho / a.alto : 4 / 3;   // ancho / alto
          const celda = (wcm, contenido = "") => `<w:tc><w:tcPr><w:tcW w:w="${Math.round(wcm * TW)}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>${contenido}</w:p></w:tc>`;
          const sinBordes = `<w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((b) => `<w:${b} w:val="nil"/>`).join("")}</w:tblBorders>`;
          for (let k = 0; k < fotos.length; k += 2) {
            const par2 = fotos.slice(k, k + 2), props = par2.map(prop);
            // misma altura para las dos, y entre las dos el ancho de la hoja
            const alto = Math.min(ALTO_MAX, par2.length === 2 ? (ANCHO - HUECO) / (props[0] + props[1]) : (ANCHO - HUECO) / 2 / props[0]);
            const anchos = props.map((r) => alto * r);
            const cols = par2.length === 2 ? [anchos[0], HUECO, anchos[1]] : [anchos[0]];
            const celdas = par2.length === 2 ? [celda(anchos[0], dibujo(par2[0], anchos[0], alto)), celda(HUECO), celda(anchos[1], dibujo(par2[1], anchos[1], alto))]
              : [celda(anchos[0], dibujo(par2[0], anchos[0], alto))];
            cuerpo.push(`<w:tbl><w:tblPr><w:jc w:val="center"/><w:tblW w:w="0" w:type="auto"/><w:tblLayout w:type="fixed"/>${sinBordes}<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0000"/></w:tblPr><w:tblGrid>${cols.map((c) => `<w:gridCol w:w="${Math.round(c * TW)}"/>`).join("")}</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>${celdas.join("")}</w:tr></w:tbl>`);
            cuerpo.push(`<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${k + 2 < fotos.length ? 160 : 240}" w:lineRule="exact"/></w:pPr></w:p>`);   // separación entre renglones de fotos
          }
        }
      }
    }
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const NS = `${W} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"`;
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${cuerpo.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const estilo = (id, nombre, rpr, ppr = "") => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nombre}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
    const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}>
      <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="es-UY"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
      ${estilo("Title", "Title", '<w:b/><w:sz w:val="40"/>', '<w:spacing w:after="60"/>')}
      ${estilo("Subtitle", "Subtitle", '<w:color w:val="5A5A5A"/><w:sz w:val="20"/>', '<w:spacing w:after="240"/>')}
      ${estilo("Heading1", "heading 1", '<w:b/><w:sz w:val="32"/><w:color w:val="1F4E79"/>', '<w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/>')}
      ${estilo("Heading2", "heading 2", '<w:b/><w:sz w:val="26"/>', '<w:keepNext/><w:spacing w:before="240" w:after="80"/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="BFBFBF"/></w:pBdr><w:outlineLvl w:val="1"/>')}
      ${estilo("Meta", "Entrada", '<w:color w:val="404040"/><w:sz w:val="20"/>', '<w:keepNext/><w:spacing w:before="120" w:after="20"/>')}
    </w:styles>`;
    const archivos = {
      "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
      "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
      "word/_rels/document.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${rels.join("")}</Relationships>`,
      "word/document.xml": doc, "word/styles.xml": estilos,
    };
    const zip = XLSX.CFB.utils.cfb_new();
    for (const [ruta, txt] of Object.entries(archivos)) XLSX.CFB.utils.cfb_add(zip, ruta, new TextEncoder().encode(txt));
    for (const [ruta, u8] of medias) XLSX.CFB.utils.cfb_add(zip, "word/" + ruta, u8);
    const bytes = XLSX.CFB.write(zip, { fileType: "zip", type: "array" });
    const base = uno ? `cuaderno-${mant ? "mantenimiento-" : ""}${String(uno.codigo).replace(/[^\w-]+/g, "")}-${hoy()}` : `cuadernos-de-${nombreCuad}-${hoy()}`;
    let blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), nombreArch = base + ".docx";
    // con notas de voz: un .zip con el Word y la carpeta «audios» (los enlaces del Word apuntan ahí)
    if (audios.length) {
      const z2 = XLSX.CFB.utils.cfb_new();
      XLSX.CFB.utils.cfb_add(z2, `${base}/${base}.docx`, new Uint8Array(bytes));
      for (const [ruta, u8] of audios) XLSX.CFB.utils.cfb_add(z2, `${base}/${ruta}`, u8);
      XLSX.CFB.utils.cfb_add(z2, `${base}/LEEME.txt`, new TextEncoder().encode("Los audios están en la carpeta «audios», numerados como en el documento (Audio 01, Audio 02…).\r\nSi descomprimís esta carpeta y abrís el documento desde acá, tocando cada audio en el documento se abre su archivo.\r\n"));
      blob = new Blob([XLSX.CFB.write(z2, { fileType: "zip", type: "array" })], { type: "application/zip" }); nombreArch = base + ".zip";
    }
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href: url, download: nombreArch });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    aviso(`Cuadernos exportados: ${total} entrada${total === 1 ? "" : "s"}${medias.length ? ` · ${medias.length} foto${medias.length === 1 ? "" : "s"}` : ""}${audios.length ? ` · ${audios.length} nota${audios.length === 1 ? "" : "s"} de voz (en un .zip, con el Word)` : ""}`);
  } catch (e) { aviso(e.message, true); }
  finally { if (boton) { boton.disabled = false; if (conTexto) boton.textContent = original; } }
}

function descargarZip(XLSX, zip, nombre) {
  const bytes = XLSX.CFB.write(zip, { fileType: "zip", type: "array" });
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: nombre });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
async function exportarMedicion(m, o, boton) {
  const original = boton?.textContent;
  if (boton) { boton.disabled = true; boton.textContent = "Armando…"; }
  try {
    const nombre = await (m.tipo === "verticalidad_monopolo" ? exportarVerticalidad(m, o) : m.tipo === "verticalidad_mastil" ? exportarVerticalidadMastil(m, o) : exportarRiendas(m, o));
    aviso("Planilla lista: se descargó " + nombre);
  } catch (e) {
    aviso("No se pudo armar la planilla: " + (sinRed(e) ? "sin conexión (abrí la planilla una vez con señal para que quede guardada)" : e.message), true, 9000);
  } finally {
    if (boton) { boton.disabled = false; boton.textContent = original; }
  }
}
// Monopolo: la hoja se arma con los tramos que tenga la medición (la original trae 5). Los bloques fijos de la
// planilla (títulos, notas, gráfico) se copian y se corren; las filas de datos, fórmulas y el gráfico se ajustan.
async function exportarVerticalidad(m, o) {
  const { XLSX, zip, leer, poner } = await abrirPlantilla("plantillas/verticalidad-monopolo.xlsx");
  const d = m.datos, N = d.tramos.length, dz = N - 5;
  if (N < 2) throw new Error("hacen falta al menos 2 tramos");
  let h = leer("xl/worksheets/sheet1.xml");
  const textos = { D3: m.fecha ? fecha(String(m.fecha).slice(0, 10)) : "", D4: d.radiobase, D5: d.departamento, F8: d.instrumento, E9: d.observaciones,
    E11: d.licitacion, E12: d.empresa, E13: d.representante, E14: d.firma };
  for (const [ref, v] of Object.entries(textos)) h = ponerCelda(h, ref, v || null);
  const altTotal = numeroCampo(d.altura);
  h = ponerCelda(h, "B7", altTotal);
  const orig = new Map([...h.matchAll(/<row r="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g)].map((x) => [+x[1], x[0]]));
  const copiar = (desde, hasta, corr) => { let t = ""; for (let n = desde; n <= hasta; n++) if (orig.has(n)) t += orig.get(n).replace(/<row r="(\d+)"/, `<row r="${n + corr}"`).replace(/<c r="([A-Z]+)(\d+)"/g, (x, c, k) => `<c r="${c}${+k + corr}"`); return t; };
  // posiciones (la original, con 5 tramos: lado 1 en 20, lado 2 en 30, desplazamientos en 40, verificación en 48–56)
  const f1 = 20, f2 = 30 + dz, fd = 40 + 2 * dz, fh = 48 + 3 * dz, fm = 52 + 3 * dz;
  const tr = d.tramos.map((t) => ({ nombre: /^\d+$/.test(String(t.nombre).trim()) ? Number(t.nombre) : t.nombre, ancho: numeroCampo(t.ancho), alt: numeroCampo(t.altura) }));
  const rad = (g) => (g * Math.PI) / 180;
  // un lado: igual que la planilla (las casillas vacías cuentan 0)
  const lado = (L, f0) => {
    const base = L[0] ? ((aDecimal(L[0].iz) ?? 0) + (aDecimal(L[0].de) ?? 0)) / 2 : 0;
    return tr.map((t, i) => {
      const iz = L[i]?.iz || ["", "", ""], de = L[i]?.de || ["", "", ""], k = aDecimal(iz) ?? 0, l = aDecimal(de) ?? 0, mm = (k + l) / 2, n = i ? mm - base : 0;
      const o = i ? (t.ancho ?? 0) * Math.sin(rad(n)) / Math.sin(rad(l - k)) : 0;
      const f = f0 + i, ult = i === N - 1, st = i === 0 ? [102, 103, 104, 105, 107, 108, 108, 109] : ult ? [114, 115, 116, 117, 31, 32, 32, 36] : [110, 111, 112, 113, 23, 24, 24, 25];
      const g = (v, k2) => numeroCampo(v[k2]);
      return { o: finito(o), xml: filaXml(f, [["A", st[0], t.nombre], ["B", st[1], g(iz, 0)], ["C", st[2], g(iz, 1)], ["D", st[3], g(iz, 2)],
        ["E", st[1], g(de, 0)], ["F", st[2], g(de, 1)], ["G", st[3], g(de, 2)], ["H", 106, t.ancho], ["I", 106, t.alt], ["J", 2],
        ["K", st[4], k, `+B${f}+C${f}/60+D${f}/3600`], ["L", st[5], l, `+E${f}+F${f}/60+G${f}/3600`], ["M", st[6], mm, `+(L${f}+K${f})/2`],
        ["N", st[6], n, i ? `+M${f}-$M$${f0}` : null], ["O", st[7], finito(o), i ? `+(SIN(RADIANS(N${f}))/SIN(RADIANS(L${f}-K${f})))*H${f}` : null]]) };
    });
  };
  const l1 = lado(d.lado1, f1), l2 = lado(d.lado2, f2);
  // desplazamientos x, y, r (y la tolerancia H/200 al costado)
  const desp = tr.map((t, i) => {
    const f = fd + i, x = l1[i].o, y = l2[i].o, ult = i === N - 1, st = i === 0 ? [41, 42, 43, 44] : ult ? [47, 48, 49, 36] : [45, 46, 37, 25];
    const tol = i === 0 ? [["H", 118, "Tolerancia de desplazamiento (Según TIA 222- G):"], ["I", 119], ["J", 119], ["K", 120], ["L", 120], ["M", 121]]
      : i === 1 ? [["H", 122, "H/200"], ["I", 123, altTotal != null ? altTotal / 200 : null, "B7/200"], ["J", 124, "cm"], ["K", 125], ["L", 125], ["M", 126]] : [];
    return filaXml(f, [["B", st[0], t.nombre, `+A${f1 + i}`], ["C", st[1], x, `+O${f1 + i}`], ["D", st[2], y, `+O${f2 + i}`],
      ["E", st[3], x != null && y != null ? Math.hypot(x, y) : null, `+SQRT(C${f}^2+D${f}^2)`], ...tol]);
  });
  // verificación de puesta a plomo entre pares de tramos
  const col = (j) => letraCol(6 + j);   // F, G, …
  const P = tr.map((t, i) => ({ h: i === 0 ? 0 : t.alt, hh: t.alt, x: l1[i].o, y: l2[i].o }));
  const ver = [
    filaXml(fh, [["B", 2], ["C", 2], ["E", 41, "h"], ...P.map((p, j) => [col(j), j === 0 ? 127 : j === N - 1 ? 44 : 43, j === 0 ? 0 : p.hh, j === 0 ? null : `+I${f2 + j}`]), [col(N), 34]]),
    filaXml(fh + 1, [["B", 2], ["C", 2], ["E", 45, "Y"], ...P.map((p, j) => [col(j), j === 0 ? 128 : j === N - 1 ? 25 : 37, p.y, `+D${fd + j}`]), [col(N), 37]]),
    filaXml(fh + 2, [["B", 2], ["C", 2], ["E", 47, "X"], ...P.map((p, j) => [col(j), j === 0 ? 129 : j === N - 1 ? 36 : 49, p.x, `+C${fd + j}`]), [col(N), 37]]),
    filaXml(fh + 3, [["B", 60, "h"], ["C", 61, "X"], ["D", 62, "Y"], ["E", 2], ["F", 63], ...P.slice(1).map((p, j) => [col(j + 1), 34])]),
    ...P.map((p, i) => { const f = fm + i, pri = i === 0, ult = i === N - 1;
      return filaXml(f, [["B", pri ? 130 : 64, p.hh, `+I${f2 + i}`], ["C", pri ? 51 : ult ? 131 : 54, p.x, `+C${fd + i}`], ["D", pri ? 52 : 55, p.y, `+D${fd + i}`], ["E", pri ? 2 : 54],
        ...P.map((q, j) => { const c = col(j);
          if (i === j) return [c, pri ? 66 : ult && j === N - 1 ? 132 : 70];
          const v = p.x != null && q.x != null && p.y != null && q.y != null && (p.hh ?? 0) !== (q.h ?? 0) ? Math.abs(Math.hypot(p.x - q.x, p.y - q.y) / ((p.hh ?? 0) - (q.h ?? 0))) : null;
          return [c, j === 0 ? 69 : j === N - 1 ? (pri ? 68 : 72) : pri ? 67 : 71, finito(v), `+ABS(SQRT((C${f}-${c}$${fh + 2})^2+(D${f}-${c}$${fh + 1})^2)/(B${f}-${c}$${fh}))`]; })]); }),
    filaXml(fm + N, [["B", 73], ["C", 58], ["D", 59], ["E", 54], ...P.map((p, j) => [col(j), j === 0 ? 74 : j === N - 1 ? 133 : 75])]),
  ];
  const cuerpo = copiar(1, 19, 0) + l1.map((x) => x.xml).join("") + copiar(25, 29, dz) + l2.map((x) => x.xml).join("") + copiar(35, 39, 2 * dz)
    + desp.join("") + copiar(45, 47, 3 * dz) + ver.join("") + copiar(58, 62, 4 * dz) + copiar(63, 400, 4 * dz);
  h = h.replace(/<sheetData>[\s\S]*<\/sheetData>/, `<sheetData>${cuerpo}</sheetData>`)
    .replace(/<brk id="45"/, `<brk id="${45 + 3 * dz}"`).replace(/<brk id="58"/, `<brk id="${58 + 4 * dz}"`)
    .replace(/<dimension ref="[^"]*"\s*\/>/, `<dimension ref="A1:R${337 + 4 * dz}"/>`);
  poner("xl/worksheets/sheet1.xml", h);
  poner("xl/workbook.xml", leer("xl/workbook.xml").replace(/Monopolo!\$A\$1:\$O\$45/, `Monopolo!$A$1:$O$${45 + 3 * dz}`));
  poner("xl/drawings/drawing1.xml", leer("xl/drawings/drawing1.xml").replace(/(<xdr:(?:from|to)><xdr:col>\d+<\/xdr:col><xdr:colOff>-?\d+<\/xdr:colOff><xdr:row>)(\d+)(<\/xdr:row>)/g, (t, a, n, b) => a + (+n + 4 * dz) + b));
  // gráfico: las series toman exactamente las filas de los tramos
  let g = leer("xl/charts/chart1.xml");
  const serie = (viejo, nuevo, vals) => {
    g = g.replace(new RegExp(`<c:f>${viejo.replace(/\$/g, "\\$")}</c:f><c:numCache>([\\s\\S]*?)<c:ptCount val="\\d+"\\s*/>[\\s\\S]*?</c:numCache>`),
      (t, fmt) => `<c:f>${nuevo}</c:f><c:numCache>${fmt}<c:ptCount val="${vals.length}"/>${vals.map((v, i) => (v == null ? "" : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)).join("")}</c:numCache>`);
  };
  const alts = tr.map((t) => t.alt);
  serie("Monopolo!$O$20:$O$24", `Monopolo!$O$${f1}:$O$${f1 + N - 1}`, l1.map((x) => x.o)); serie("Monopolo!$I$20:$I$24", `Monopolo!$I$${f1}:$I$${f1 + N - 1}`, alts);
  serie("Monopolo!$O$30:$O$34", `Monopolo!$O$${f2}:$O$${f2 + N - 1}`, l2.map((x) => x.o)); serie("Monopolo!$I$30:$I$34", `Monopolo!$I$${f2}:$I$${f2 + N - 1}`, alts);
  poner("xl/charts/chart1.xml", g);
  const nombre = `verticalidad-monopolo-${String(o.codigo || "monopolo").replace(/[^\w-]+/g, "")}-${String(m.fecha || hoy()).slice(0, 10)}.xlsx`;
  descargarZip(XLSX, zip, nombre);
  return nombre;
}
// Mástil: cada medición se exporta en su propio libro, de una sola hoja, armado con las filas que tenga
// (riendas por anclaje o niveles). Formato, logo, dibujos y fórmulas son los de la planilla original (T0 y V1).
const letraCol = (n) => (n > 26 ? letraCol(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));
const finito = (v) => (typeof v === "number" && isFinite(v) ? v : null);
function celdaXml(ref, s, v, f) {
  const xml = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const fx = f ? `<f>${xml(f)}</f>` : "";
  if (v == null || v === "") return fx ? `<c r="${ref}" s="${s}">${fx}</c>` : `<c r="${ref}" s="${s}"/>`;
  if (typeof v === "number") return `<c r="${ref}" s="${s}">${fx}<v>${v}</v></c>`;
  return fx ? `<c r="${ref}" s="${s}" t="str">${fx}<v>${xml(v)}</v></c>` : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
}
// celdas: [[col, estilo, valor, fórmula], …]
const filaXml = (f, celdas, extra = "") => `<row r="${f}" spans="1:26" ht="12.75" customHeight="1"${extra}>${celdas.map(([c, s, v, fx]) => celdaXml(c + f, s, v, fx)).join("")}</row>`;
const nombreRienda = (n) => (/^\d+$/.test(String(n).trim()) ? Number(n) : n);
const nombreArchivo = (pre, o, m) => `${pre}-${String(o.codigo || "mastil").replace(/[^\w-]+/g, "")}-${String(m.fecha || hoy()).slice(0, 10)}.xlsx`;

async function exportarRiendas(m, o) {
  const { XLSX, zip, leer, poner } = await abrirPlantilla("plantillas/mastil-riendas.xlsx");
  const d = m.datos, tol = (numeroCampo(d.tolerancia) ?? 30) / 100;
  let h = leer("xl/worksheets/sheet1.xml");
  for (const [ref, v] of Object.entries({ B10: d.estacion, B11: d.altura_txt, B12: d.fabricante, B13: m.fecha ? fecha(String(m.fecha).slice(0, 10)) : "",
    B14: d.instrumento, D15: d.vencimiento, B16: d.responsable, C17: d.viento })) h = ponerCelda(h, ref, v || null);
  const filas = [], cf = [];
  let f = 23;
  d.anclajes.forEach((a) => {
    filas.push(filaXml(f, [["A", 68, `Anclaje ${a.nombre}`], ["B", 69, "Tipo de rienda"], ["C", 69, "Lectura"], ["D", 70, -tol], ["E", 70, tol],
      ["F", 69, "L1"], ["G", 69, "L2"], ["H", 69, "L3"], ["I", 69, "Promedio"], ["J", 71, "Error (%)"]]));
    const f1 = ++f;
    a.riendas.forEach((x, i) => {
      const ult = i === a.riendas.length - 1, [sA, s, sJ] = ult ? [76, 77, 78] : [72, 74, 75];
      const nom = numeroCampo(x.nominal), L = x.L.map(numeroCampo), prom = L.reduce((t, v) => t + (v || 0), 0) / 3;
      filas.push(filaXml(f, [["A", sA, nombreRienda(x.nombre)], ["B", ult ? 77 : 73, x.tipo || null], ["C", s, nom],
        ["D", s, nom != null ? nom * (1 - tol) : null, `+C${f}*(1+$D$23)`], ["E", s, nom != null ? nom * (1 + tol) : null, `+C${f}*(1+$E$23)`],
        ["F", s, L[0]], ["G", s, L[1]], ["H", s, L[2]], ["I", s, prom, `+(F${f}+G${f}+H${f})/3`],
        ["J", sJ, nom ? (prom / nom - 1) * 100 : null, `+((I${f}/C${f})-1)*100`]], ult ? ' thickBot="1"' : ""));
      f++;
    });
    // promedio fuera de la lectura ±tolerancia: en rojo (promedio y error)
    if (a.riendas.length) cf.push(`<conditionalFormatting sqref="I${f1}:J${f - 1}"><cfRule type="expression" dxfId="0" priority="${cf.length + 1}"><formula>AND($I${f1}&gt;0,OR($I${f1}&lt;$D${f1},$I${f1}&gt;$E${f1}))</formula></cfRule></conditionalFormatting>`);
    filas.push(filaXml(f, [["F", 19], ["G", 19], ["H", 19], ["J", 20]]));
    f++;
  });
  h = h.replace("</sheetData>", filas.join("") + "</sheetData>").replace(/<dimension ref="[^"]*"\s*\/>/, `<dimension ref="A1:Z${f}"/>`)
    .replace("<pageMargins", cf.join("") + "<pageMargins");
  poner("xl/worksheets/sheet1.xml", h);
  const nombre = nombreArchivo("tensiones-riendas", o, m);
  descargarZip(XLSX, zip, nombre);
  return nombre;
}

async function exportarVerticalidadMastil(m, o) {
  const { XLSX, zip, leer, poner } = await abrirPlantilla("plantillas/mastil-verticalidad.xlsx");
  const d = m.datos, N = d.niveles.length, dz = N - 9;   // la original tiene 9 niveles: lo de abajo se corre dz filas
  let h = leer("xl/worksheets/sheet1.xml");
  for (const [ref, v] of Object.entries({ B12: d.estacion, B13: d.altura_txt, B14: d.fabricante, B15: m.fecha ? fecha(String(m.fecha).slice(0, 10)) : "",
    B16: d.instrumento, B17: d.responsable })) h = ponerCelda(h, ref, v || null);
  const filasPl = [...h.matchAll(/<row r="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g)];
  const cab = filasPl.filter((x) => +x[1] <= 20).map((x) => x[0]).join("");
  let pie = filasPl.filter((x) => +x[1] >= 30).map((x) => x[0].replace(/<row r="(\d+)"/, (t, n) => `<row r="${+n + dz}"`)
    .replace(/<c r="([A-Z]+)(\d+)"/g, (t, c, n) => `<c r="${c}${+n + dz}"`)).join("");
  const fK = 32 + dz, fac = numeroCampo(d.medio_parante) ?? 0;
  // niveles (desde la fila 21). C–E en cm = lectura en medios parantes (M–O) × medida del medio parante (K32)
  const P = [], niveles = d.niveles.map((nv, i) => {
    const f = 21 + i, hh = numeroCampo(nv.altura), A = numeroCampo(nv.A), q = nv.D.map(numeroCampo), [c1, c2, c3] = q.map((v) => (v ?? 0) * fac);
    const dm = (c1 + c2 + c3) / 3, e = A ? (dm * Math.sqrt(3)) / A : null, a = e != null && Math.abs(e) <= 1 ? (Math.asin(e) * 180) / Math.PI : null;
    const x = (c2 - c3) / Math.sqrt(3), y = (2 * c1 - c2 - c3) / 3;
    P.push({ h: hh, x, y });
    return filaXml(f, [["A", 67, hh], ["B", 36, A],
      ["C", 37, c1, `M${f}*$K$${fK}`], ["D", 37, c2, `N${f}*$K$${fK}`], ["E", 37, c3, `O${f}*$K$${fK}`],
      ["F", 36, dm, `(C${f}+D${f}+E${f})/3`], ["G", 38, finito(e), `F${f}*SQRT(3)/B${f}`], ["H", 39, finito(a), `DEGREES(ASIN(G${f}))`],
      ["I", 39, x, `(D${f}-E${f})/SQRT(3)`], ["J", 39, y, `(2*C${f}-D${f}-E${f})/3`], ["K", 40, Math.hypot(x, y), `SQRT((I${f}*I${f}+J${f}*J${f}))`],
      ["L", 11], ["M", 41, q[0]], ["N", 41, q[1]], ["O", 41, q[2]]]);
  });
  // verificación entre pares de niveles (inclinación entre puntos ≤ 0,25 %)
  const fb = 55 + dz, fi = fb + 4, col = (j) => letraCol(5 + j), ultCol = col(N - 1);
  const enc = (fila, et, sEt, sv, k, ref) => filaXml(fila, [["A", 51], ["B", 51], ["C", 11], ["D", sEt, et],
    ...P.map((p, j) => [col(j), sv, p[k], `+${ref}${fi + j}`])]);
  const matriz = [enc(fb, "h", 52, 53, "h", "A"), enc(fb + 1, "Y", 54, 55, "y", "C"), enc(fb + 2, "X", 58, 55, "x", "B"),
    filaXml(fb + 3, [["A", 59, "h"], ["B", 60, "X"], ["C", 61, "Y"], ["D", 51], ...P.map((p, j) => [col(j), 63])]),
    ...P.map((p, i) => { const f = fi + i; return filaXml(f, [["A", 53, p.h, `+A${21 + i}`], ["B", 55, p.x, `+I${21 + i}`], ["C", 55, p.y, `+J${21 + i}`], ["D", i === 0 || i === N - 1 ? 51 : 66],
      ...P.map((q, j) => { const c = col(j);
        if (i === j) return [c, 64];
        const v = p.h != null && q.h != null && p.h !== q.h ? Math.abs(Math.hypot(p.x - q.x, p.y - q.y) / (p.h - q.h)) / 100 : null;
        return [c, 65, v, `+ABS(SQRT((B${f}-${c}$${fb + 2})^2+(C${f}-${c}$${fb + 1})^2)/(A${f}-${c}$${fb}))/100`]; })]); })];
  h = h.replace(/<sheetData>[\s\S]*<\/sheetData>/, `<sheetData>${cab}${niveles.join("")}${pie}${matriz.join("")}</sheetData>`);
  h = ponerCelda(h, "K" + (31 + dz), numeroCampo(d.desplome_admisible));
  h = ponerCelda(h, "K" + fK, numeroCampo(d.medio_parante));
  const cf = `<conditionalFormatting sqref="H21:H${20 + N}"><cfRule type="cellIs" dxfId="0" priority="2" stopIfTrue="1" operator="greaterThan"><formula>5</formula></cfRule></conditionalFormatting>`
    + `<conditionalFormatting sqref="E${fi}:${ultCol}${fi + N - 1}"><cfRule type="cellIs" dxfId="1" priority="1" stopIfTrue="1" operator="greaterThan"><formula>0.0025</formula></cfRule></conditionalFormatting>`;
  h = h.replace(/<dimension ref="[^"]*"\s*\/>/, `<dimension ref="A1:Z${fi + N - 1}"/>`).replace("<pageMargins", cf + "<pageMargins");
  poner("xl/worksheets/sheet1.xml", h);
  // el dibujo de la planilla y las notas de abajo bajan (o suben) con la tabla
  poner("xl/drawings/drawing1.xml", leer("xl/drawings/drawing1.xml").replace(/(<xdr:from><xdr:col>\d+<\/xdr:col><xdr:colOff>-?\d+<\/xdr:colOff><xdr:row>)(\d+)(<\/xdr:row>)/g,
    (t, a, n, b) => a + (+n >= 29 ? +n + dz : n) + b));
  const nombre = nombreArchivo("verticalidad-mastil", o, m);
  descargarZip(XLSX, zip, nombre);
  return nombre;
}
