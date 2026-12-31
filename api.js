// Capa de datos: Neon (Data API + Neon Auth), una instalación propia (API_LOCAL en config.js)
// o modo demostración (?demo=1).
import * as CFG from "./config.js";

// mismo criterio que la base (sql/parte31 y parte39): cuentas @antel.com.uy o @mail.antel.com.uy
export const CORREO_ANTEL = /^[^@\s]+@(mail\.)?antel\.com\.uy$/i;
const CAMPO_ESTADO = { estructura: "ESTADO", obra: "Estado" };
const CLAVE = { estructura: "estructura_id", obra: "obra_id" };

const sinConfirmar = (e) => /not.?verified|not.?confirmed/i.test(`${e?.code || ""} ${e?.message || ""}`);

// ---- fotos y audios del cuaderno guardados en el dispositivo hasta subirlos (IndexedDB: aguanta archivos grandes
// y sin señal; la lista de cambios pendientes solo guarda la clave)
const IDB_NOMBRE = "obras-oici-adjuntos";
function abrirIdb() {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(IDB_NOMBRE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("adjuntos");
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
}
async function idb(modo, fn) {
  const db = await abrirIdb();
  return new Promise((ok, mal) => {
    const tx = db.transaction("adjuntos", modo), st = tx.objectStore("adjuntos"), r = fn(st);
    tx.oncomplete = () => { ok(r?.result); db.close(); }; tx.onerror = () => { mal(tx.error); db.close(); };
  });
}
export async function guardarAdjuntoLocal(blob) {
  const clave = `a${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await idb("readwrite", (st) => st.put(blob, clave));
  return clave;
}
export const leerAdjuntoLocal = (clave) => idb("readonly", (st) => st.get(clave));
export const borrarAdjuntoLocal = (clave) => idb("readwrite", (st) => st.delete(clave)).catch(() => {});
export const blobABase64 = (blob) => new Promise((ok, mal) => {
  const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1] || ""); fr.onerror = () => mal(fr.error); fr.readAsDataURL(blob);
});
// con la clave de reintento (sql/parte65); si la base todavía no la tiene, sin ella
async function rpcClave(neon, fn, params) {
  const r = await neon.rpc(fn, params);
  if (r.error && /p_clave|could not find the function|schema cache/i.test(r.error.message || "") && "p_clave" in params) {
    const { p_clave, ...sin } = params;
    return neon.rpc(fn, sin);
  }
  return r;
}
const faltaParte64 = (e) => /cuaderno_agregar|adjunto|schema cache|could not find the function/i.test(e?.message || String(e || ""));

function chequear({ data, error }, que) {
  if (error) throw new Error(`${que}: ${error.message || error}`);
  return data;
}

async function crearNeon() {
  let neon;
  if (CFG.API_LOCAL) {
    const { crearClienteLocal } = await import("./cliente-local.js");
    neon = crearClienteLocal(CFG.API_LOCAL);
  } else {
    const { createClient } = await import("./vendor/neon.js");
    neon = createClient({ auth: { url: CFG.NEON_AUTH_URL }, dataApi: { url: CFG.NEON_DATA_API_URL } });
  }
  const editarCapa = async (tipo, id, cambios, que) => {
    const { error } = await neon.rpc("editar_capa", { p_tipo: tipo, p_id: id, p_cambios: cambios });
    if (!error) return;
    const m = error.message || String(error);
    if (/editar_capa|schema cache|function/i.test(m))
      throw new Error(`${que}: falta preparar la base. Corré sql/parte7_editar_por_funcion.sql en Neon y tocá Refresh schema cache en la Data API.`);
    throw new Error(`${que}: ${m}`);
  };

  return {
    async usuario() {
      const r = await neon.auth.getSession();
      return r?.data?.user || null;
    },
    // espera a tener la sesión con su token (al abrir, la sesión puede estar renovándose)
    async sesionLista() {
      for (let i = 0; i < 4; i++) {
        const r = await neon.auth.getSession();
        if (r?.data?.session?.token || !r?.data?.user) return !!r?.data?.session?.token;
        await new Promise((ok) => setTimeout(ok, 500 * (i + 1)));
      }
      return false;
    },
    // Si Neon pide confirmar el correo (Settings > Better Auth > Verify at Sign-up, con código),
    // entrar y crearCuenta devuelven "CODIGO": la web pide el código que llegó por correo.
    async entrar(email, password) {
      const r = await neon.auth.signIn.email({ email, password });
      if (r?.error) {
        if (sinConfirmar(r.error)) { await this.reenviarCodigo(email).catch(() => {}); return "CODIGO"; }
        throw new Error(r.error.message || "No se pudo iniciar sesión");
      }
      return this.usuario();
    },
    async crearCuenta(email, password, name) {
      const r = await neon.auth.signUp.email({ email, password, name });
      if (r?.error) {
        if (sinConfirmar(r.error)) return "CODIGO";
        throw new Error(r.error.message || "No se pudo crear la cuenta");
      }
      if (r?.data?.user && !r.data.token && !r.data.user.emailVerified) return "CODIGO";
      return this.usuario();
    },
    async reenviarCodigo(email) {
      const r = await neon.auth.emailOtp.sendVerificationOtp({ email, type: "email-verification" });
      if (r?.error) throw new Error(r.error.message || "No se pudo enviar el código");
    },
    // confirma el correo con el código; si Neon no deja la sesión abierta, entra con la contraseña
    async confirmarCorreo(email, otp, password) {
      const r = await neon.auth.emailOtp.verifyEmail({ email, otp });
      if (r?.error) throw new Error(r.error.message || "El código no es válido");
      return (await this.usuario()) || (password ? this.entrar(email, password) : null);
    },
    async salir() { await neon.auth.signOut(); },
    async pedirReseteo(email, redirectTo) {
      const r = await neon.auth.requestPasswordReset({ email, redirectTo });
      if (r?.error) throw new Error(r.error.message || "No se pudo enviar el correo");
    },
    async nuevaContrasena(token, newPassword) {
      const r = await neon.auth.resetPassword({ newPassword, token });
      if (r?.error) throw new Error(r.error.message || "No se pudo cambiar la contraseña");
    },
    async perfil() {
      return chequear(await neon.from("usuarios_web").select("*").maybeSingle(), "Perfil");
    },
    // sql/parte41: plantillas de exportación guardadas en la base (no en el repositorio público)
    async plantilla(nombre) {
      const { data, error } = await neon.rpc("plantilla", { p_nombre: nombre });
      if (error) throw new Error(/plantilla|schema cache|could not find/i.test(error.message)
        ? "Falta preparar la base: corré sql/parte41_plantillas_privadas.sql en Neon y tocá Refresh schema cache." : error.message);
      return (Array.isArray(data) ? data[0] : data) || null;
    },
    async adminPlantillas() { return chequear(await neon.rpc("admin_plantillas"), "Plantillas") || []; },
    // sql/parte43: colores de candado y lugares (departamentos y localidades)
    async candados() {
      const { data, error } = await neon.rpc("candados");
      if (error) throw new Error(/candados|schema cache|could not find/i.test(error.message)
        ? "Falta preparar la base: corré sql/parte43_candados_editables.sql en Neon y tocá Refresh schema cache." : error.message);
      return data;
    },
    async adminGuardarCandadoColor(clave, nombre, color) {
      return chequear(await neon.rpc("admin_guardar_candado_color", { p_clave: clave || null, p_nombre: nombre, p_color: color }), "Guardar color");
    },
    async adminBorrarCandadoColor(clave) { chequear(await neon.rpc("admin_borrar_candado_color", { p_clave: clave }), "Borrar color"); },
    async adminGuardarCandadoLugar(l) {
      return chequear(await neon.rpc("admin_guardar_candado_lugar", { p_id: l.id ?? null, p_nombre: l.nombre, p_departamento: l.departamento,
        p_color: l.color, p_lat: l.lat ?? null, p_lon: l.lon ?? null }), "Guardar lugar");
    },
    async adminBorrarCandadoLugar(id) { chequear(await neon.rpc("admin_borrar_candado_lugar", { p_id: id }), "Borrar lugar"); },
    // sql/parte42: firma de cada director de obra (título y nombre del usuario que lo tiene asignado)
    async firmasDO() { return chequear(await neon.rpc("firmas_do"), "Firmas") || []; },
    async adminGuardarTitulo(ini, titulo) {
      chequear(await neon.rpc("admin_guardar_titulo", { p_iniciales: ini, p_titulo: titulo }), "Guardar título");
    },
    async adminGuardarPlantilla(nombre, base64) {
      chequear(await neon.rpc("admin_guardar_plantilla", { p_nombre: nombre, p_contenido: base64 }), "Subir plantilla");
    },
    // sql/parte40: cambia el nombre propio; lo ya firmado pasa al nombre nuevo
    async cambiarMiNombre(nombre) {
      const { data, error } = await neon.rpc("cambiar_mi_nombre", { p_nombre: nombre });
      if (error) throw new Error(/cambiar_mi_nombre|schema cache|could not find/i.test(error.message)
        ? "Falta preparar la base: corré sql/parte40_cambiar_nombre_usuario.sql en Neon y tocá Refresh schema cache." : error.message);
      return data;
    },
    async estructuras() { return chequear(await neon.from("v_estructuras").select("*"), "Estructuras"); },
    async obras() { return chequear(await neon.from("v_obras").select("*"), "Obras"); },
    async relevamiento() { return chequear(await neon.from("v_relevamiento").select("*"), "Relevamiento"); },
    // Amojonamiento, Triángulos y Padrones (sql/parte15_agrimensura.sql)
    async agrimensura() {
      const [a, t, p] = await Promise.all([neon.from("v_amojonamiento").select("*"), neon.from("v_triangulos").select("*"),
        neon.from("v_padrones").select("*")]);
      return { amoj: chequear(a, "Amojonamiento"), tri: chequear(t, "Triángulos"), padr: chequear(p, "Padrones") };
    },
    // Cambiar la forma: el administrador la aplica; un editor deja el cambio pendiente (sql/parte17)
    async editarPoligono(tipo, id, vertices, datos) {
      const { data, error } = await neon.rpc("editar_poligono", { p_tipo: tipo, p_id: id, p_vertices: vertices, p_datos: datos });
      if (error) throw new Error(/editar_poligono|schema cache|could not find/i.test(error.message)
        ? "Falta preparar la base: corré sql/parte17_editar_poligonos.sql en Neon y tocá Refresh schema cache."
        : error.message);
      return data;
    },
    // Historial de cambios hechos desde la web (sql/parte19_historial.sql)
    async historial(dias = 30) {
      const { data, error } = await neon.rpc("historial_cambios", { p_dias: dias });
      if (error) throw new Error(/historial_cambios|schema cache|could not find/i.test(error.message)
        ? "Falta preparar la base: corré sql/parte19_historial.sql en Neon y tocá Refresh schema cache."
        : error.message);
      return data || [];
    },
    async deshacerCambio(tx, forzar = false) {
      const { data, error } = await neon.rpc("deshacer_cambio", { p_tx: tx, p_forzar: forzar });
      if (error) throw new Error(error.message);
      return data;
    },
    async cambiosForma() {
      const { data, error } = await neon.rpc("cambios_forma_pendientes");
      return error ? [] : data || []; // sin la parte 17 todavía no hay cambios
    },
    async resolverForma(id, aprobar) {
      chequear(await neon.rpc("resolver_forma", { p_solicitud: id, p_aprobar: aprobar }), "Resolver cambio");
    },
    async crearPoligono(capa, vertices, datos) {
      const { data, error } = await neon.rpc("crear_poligono", { p_capa: capa, p_vertices: vertices, p_datos: datos });
      if (error) throw new Error(/crear_poligono|schema cache|could not find/i.test(error.message)
        ? "Falta preparar la base: corré sql/parte15_agrimensura.sql en Neon y tocá Refresh schema cache."
        : error.message);
      return data;
    },
    async una(tipo, id) {
      const vista = tipo === "estructura" ? "v_estructuras" : "v_obras";
      return chequear(await neon.from(vista).select("*").eq("id", id).single(), "Obra");
    },
    async hitos(tipo, id) {
      return chequear(await neon.from("hitos").select("*").eq(CLAVE[tipo], id).order("orden"), "Hitos");
    },
    async cuaderno(tipo, id) {
      return chequear(await neon.from("cuaderno").select("*").eq(CLAVE[tipo], id)
        .order("fecha", { ascending: false }).order("id", { ascending: false }), "Cuaderno");
    },
    async marcarHito(id, cambios) {
      chequear(await neon.from("hitos").update(cambios).eq("id", id), "Guardar hito");
    },
    async agregarNota(tipo, id, nota) {
      // el origen solo va en las de mantenimiento (sql/parte46): las de obra andan igual sin esa parte
      const { origen, adjuntos, ...resto } = nota;
      if (!adjuntos?.length) {
        chequear(await neon.from("cuaderno").insert({ ...resto, ...(origen === "mantenimiento" ? { origen } : {}), [CLAVE[tipo]]: id }), "Guardar en el cuaderno");
        return;
      }
      // con fotos o audio (sql/parte64): la entrada primero, para tener su número, y después cada archivo
      // la clave hace que un reintento (con mala señal) siga con la misma entrada en vez de crear otra
      const { clave, ...campos } = resto;
      const { data: nid, error } = await rpcClave(neon, "cuaderno_agregar", { p_estructura: tipo === "estructura" ? id : null, p_obra: tipo === "obra" ? id : null,
        p_fecha: campos.fecha, p_tipo: campos.tipo, p_texto: campos.texto, p_origen: origen || "obra", p_clave: clave || null });
      if (error) throw new Error(faltaParte64(error) ? "Para guardar fotos y audios falta preparar la base (sql/parte64)." : `Guardar en el cuaderno: ${error.message}`);
      await this.agregarAdjuntos(nid, adjuntos);
      return nid;
    },
    // fotos y audios de una entrada: se suben de a uno, desde el dispositivo
    async agregarAdjuntos(notaId, adjuntos) {
      for (const a of adjuntos) {
        const blob = a.blob || await leerAdjuntoLocal(a.clave);
        if (!blob) continue;   // ya subido antes (un reintento)
        const { error } = await rpcClave(neon, "adjunto_agregar", { p_nota: notaId, p_tipo: a.tipo, p_mime: a.mime, p_datos: await blobABase64(blob),
          p_ancho: a.ancho ?? null, p_alto: a.alto ?? null, p_duracion: a.duracion_s ?? null, p_transcripcion: a.transcripcion ?? null, p_orden: a.orden ?? 0, p_clave: a.clave || null });
        if (error) throw new Error(faltaParte64(error) ? "Para guardar fotos y audios falta preparar la base (sql/parte64)." : `Subir ${a.tipo === "audio" ? "el audio" : "una foto"}: ${error.message}`);
        if (a.clave) await borrarAdjuntoLocal(a.clave);
      }
    },
    async adjuntos(notaIds) {
      if (!notaIds?.length) return [];
      const { data, error } = await neon.rpc("adjuntos_de", { p_notas: notaIds });
      if (error) { if (faltaParte64(error)) return []; throw new Error(`Fotos y audios: ${error.message}`); }
      return data || [];
    },
    async limpiezaSemanal() { const { data, error } = await neon.rpc("limpieza_semanal", {}); if (error) throw error; return data; },
    async adjuntoDatos(id) {
      const { data, error } = await neon.rpc("adjunto_datos", { p_id: id });
      if (error) throw new Error(`Foto o audio: ${error.message}`);
      return data;
    },
    async borrarAdjunto(id) {
      const { error } = await neon.rpc("adjunto_borrar", { p_id: id });
      if (error) throw new Error(`Quitar la foto o el audio: ${error.message}`);
    },
    // cambiar y borrar entradas (sql/parte33): si la base no deja, no vuelve ninguna fila
    async editarNota(idNota, cambios) {
      const filas = chequear(await neon.from("cuaderno").update(cambios).eq("id", idNota).select("id"), "Cambiar la entrada");
      if (!filas?.length) throw new Error("No se pudo cambiar la entrada. Si recién se agregó esta opción, falta correr sql/parte33 en Neon.");
    },
    async borrarNota(idNota) {
      const filas = chequear(await neon.from("cuaderno").delete().eq("id", idNota).select("id"), "Borrar la entrada");
      if (!filas?.length) throw new Error("No se pudo borrar la entrada. Si recién se agregó esta opción, falta correr sql/parte33 en Neon.");
    },
    // todas las entradas, para exportar los cuadernos
    async cuadernoTodo() {
      return chequear(await neon.from("cuaderno").select("*").order("fecha", { ascending: true }).order("id", { ascending: true }), "Cuaderno");
    },
    // Los cambios en las capas van por la función editar_capa: la Data API no encuentra
    // "Estructuras OICI Obra" por los espacios del nombre (sql/parte7_editar_por_funcion.sql).
    async cambiarEstado(tipo, id, valor) {
      await editarCapa(tipo, id, { [CAMPO_ESTADO[tipo]]: valor }, "Cambiar estado");
    },
    async guardarDatos(tipo, id, cambios) {
      await editarCapa(tipo, id, cambios, "Guardar datos");
    },
    async adminUsuarios() { return chequear(await neon.rpc("admin_usuarios"), "Usuarios"); },
    // Mediciones de campo: verticalidad, tensión de riendas (sql/parte25_mediciones.sql)
    async mediciones(estructuraId) {
      const { data, error } = await neon.rpc("mediciones_de", { p_estructura: estructuraId });
      if (error) throw new Error(/mediciones_de|schema cache|could not find/i.test(error.message)
        ? "Falta preparar la base para las mediciones: corré sql/parte25_mediciones.sql en Neon y tocá Refresh schema cache." : "Mediciones: " + error.message);
      return data || [];
    },
    async guardarMedicion(m) {
      // el origen solo se manda en las de mantenimiento: así las de obra siguen andando aunque falte sql/parte45
      const { error } = await neon.rpc("guardar_medicion", { p_id: m.id, p_estructura: m.estructura_id, p_tipo: m.tipo,
        p_fecha: m.fecha || null, p_datos: m.datos, p_resultado: m.resultado || null,
        ...(m.origen === "mantenimiento" ? { p_origen: "mantenimiento" } : {}) });
      if (error) throw new Error(/guardar_medicion|schema cache|could not find/i.test(error.message)
        ? "Falta preparar la base para las mediciones: corré sql/parte25_mediciones.sql en Neon y tocá Refresh schema cache." : "Guardar medición: " + error.message);
    },
    async borrarMedicion(id) { chequear(await neon.rpc("borrar_medicion", { p_id: id }), "Borrar medición"); },
    // Mantenimiento: estructuras con recepción definitiva (sql/parte45_mantenimiento.sql)
    async mantenimiento() {
      const { data, error } = await neon.rpc("mantenimiento_estructuras");
      if (error) throw new Error(/mantenimiento_estructuras|schema cache|could not find/i.test(error.message)
        ? "FALTA_MANTENIMIENTO" : "Mantenimiento: " + error.message);
      return data || [];
    },
    // Inspecciones realizadas (sql/parte46): la pendiente se calcula, al confirmarla se agrega una fila
    async mantenimientos(estructuraId) {
      const { data, error } = await neon.from("mantenimientos").select("*").eq("estructura_id", estructuraId).order("fecha", { ascending: false });
      if (error) throw new Error(/mantenimientos|schema cache|could not find|does not exist/i.test(error.message) ? "FALTA_PARTE46" : error.message);
      return data || [];
    },
    async mantRealizado(estructuraId, fecha, prevista) {
      chequear(await neon.rpc("mant_realizado", { p_estructura: estructuraId, p_fecha: fecha, p_prevista: prevista || null }), "Confirmar inspección");
    },
    async mantDeshacer(id) { chequear(await neon.rpc("mant_deshacer", { p_id: id }), "Deshacer mantenimiento"); },
    // Cargas reales por objeto, catálogo, propuestas y registro (sql/parte51)
    async objetos(estructuraId) {
      const { data, error } = await neon.rpc("objetos_de", { p_estructura: estructuraId });
      if (error) throw new Error(/objetos_de|schema cache|could not find/i.test(error.message) ? "FALTA_PARTE51" : error.message);
      return (Array.isArray(data) ? data[0] : data) || { objetos: [], registro: [] };
    },
    async catalogo() {
      const { data, error } = await neon.from("catalogo_objetos").select("*").order("empresa").order("tipo").order("nombre");
      if (error) throw new Error(/catalogo|schema cache|could not find|does not exist/i.test(error.message) ? "FALTA_PARTE51" : error.message);
      return (data || []).filter((x) => !x.eliminado);
    },
    async catalogoCrear(obj) { return chequear(await neon.rpc("catalogo_crear", { p: obj }), "Agregar al catálogo"); },
    async catalogoEliminar(id) { chequear(await neon.rpc("catalogo_eliminar", { p_id: id }), "Eliminar del catálogo"); },
    // catálogo editable y con varias empresas por objeto (sql/parte52)
    async catalogoEditar(id, obj) {
      const { error } = await neon.rpc("catalogo_editar", { p_id: id, p: obj });
      if (error) throw new Error(/catalogo_editar|schema cache|could not find/i.test(error.message) ? "FALTA_PARTE52" : error.message);
    },
    // empresas editables y objetos instalados editables (sql/parte57)
    async empresas() {
      const { data, error } = await neon.rpc("empresas_lista");
      if (error) throw new Error(/empresas_lista|schema cache|could not find/i.test(error.message) ? "FALTA_PARTE57" : error.message);
      return data || [];
    },
    async empresaGuardar(viejo, nuevo, propia) {
      const { error } = await neon.rpc("empresa_guardar", { p_viejo: viejo || null, p_nuevo: nuevo, p_propia: propia ?? null });
      if (error) throw new Error(/empresa_guardar|schema cache|could not find/i.test(error.message) ? "FALTA_PARTE57" : error.message);
    },
    async empresaBorrar(nombre) { chequear(await neon.rpc("empresa_borrar", { p_nombre: nombre }), "Eliminar empresa"); },
    async objetoEditar(id, obj) {
      const { error } = await neon.rpc("objeto_editar", { p_id: id, p: obj });
      if (error) throw new Error(/objeto_editar|schema cache|could not find/i.test(error.message) ? "FALTA_PARTE57" : error.message);
    },
    async registroCatalogo() {
      const { data, error } = await neon.rpc("registro_catalogo");
      if (error) return [];
      return data || [];
    },
    async objetoAgregar(estructuraId, obj) { return chequear(await neon.rpc("objeto_agregar", { p_estructura: estructuraId, p: obj }), "Agregar objeto"); },
    async objetoRetirar(id, nota) { chequear(await neon.rpc("objeto_retirar", { p_id: id, p_nota: nota || null }), "Retirar objeto"); },
    async objetoResolver(id, aprobar, nota) { chequear(await neon.rpc("objeto_resolver", { p_id: id, p_aprobar: aprobar, p_nota: nota || null }), "Resolver propuesta"); },
    async mantPlanos(estructuraId, url) {
      chequear(await neon.rpc("mant_planos", { p_estructura: estructuraId, p_url: url || null }), "Enlace de planos");
    },
    async mantFechaRD(estructuraId, fecha) {
      chequear(await neon.rpc("mant_fecha_rd", { p_estructura: estructuraId, p_fecha: fecha || null }), "Fecha de recepción definitiva");
    },
    // estructura ya construida ingresada desde Mantenimiento: hitos hechos sin fecha (sql/parte63)
    async estructuraExistente(estructuraId, fin, rd) {
      const { error } = await neon.rpc("estructura_existente", { p_estructura: estructuraId, p_fin: fin || null, p_rd: rd || null });
      if (error) throw new Error(/estructura_existente|schema cache|could not find/i.test(error.message) ? "FALTA_PARTE63" : "Estructura existente: " + error.message);
    },
    async adminSector(user_id, sector, jefe) {
      const { error } = await neon.rpc("admin_sector", { p_user_id: user_id, p_sector: sector, p_jefe: !!jefe });
      if (error) throw new Error(/admin_sector|schema cache|could not find/i.test(error.message)
        ? "Se guardó el resto, pero para el sector y el jefe falta correr sql/parte45_mantenimiento.sql en Neon." : error.message);
    },
    // Perfiles de modelos (sql/parte26_perfiles.sql)
    async perfiles() {
      const { data, error } = await neon.rpc("perfiles_lista");
      if (error) throw new Error(/perfiles_lista|schema cache|could not find/i.test(error.message) ? "FALTA_PARTE26" : "Perfiles: " + error.message);
      return data || [];
    },
    async guardarPerfil(p) {
      const { error } = await neon.rpc("guardar_perfil", { p_id: p.id, p_nombre: p.nombre, p_tipo: p.tipo, p_datos: p.datos });
      if (error) throw new Error(/guardar_perfil|schema cache|could not find/i.test(error.message)
        ? "Falta preparar la base para los perfiles: corré sql/parte26_perfiles.sql en Neon y tocá Refresh schema cache." : "Guardar perfil: " + error.message);
    },
    async borrarPerfil(id) { chequear(await neon.rpc("borrar_perfil", { p_id: id }), "Borrar perfil"); },
    async crearPunto(capa, lat, lon, datos) {
      return chequear(await neon.rpc("crear_punto", { p_capa: capa, p_lat: lat, p_lon: lon, p_datos: datos }), "Agregar punto");
    },
    // conObras: true = director de obra (ve primero sus obras), false = ve todas.
    // Sin la parte 14 la función no acepta el tipo: se guarda igual el resto y se avisa.
    async adminHabilitar(user_id, nombre, rol, iniciales, conObras) {
      const base = { p_user_id: user_id, p_nombre: nombre, p_rol: rol, p_iniciales: iniciales };
      const r = await neon.rpc("admin_habilitar", { ...base, p_con_obras: conObras });
      if (r.error && /p_con_obras|schema cache|could not find the function/i.test(r.error.message)) {
        chequear(await neon.rpc("admin_habilitar", base), "Habilitar");
        return { sinTipo: true };
      }
      chequear(r, "Habilitar");
      return {};
    },
    async elegirMiDO(iniciales) {
      const { error } = await neon.rpc("elegir_mi_do", { p_iniciales: iniciales });
      if (error) throw new Error(/elegir_mi_do|schema cache|could not find/i.test(error.message)
        ? "Falta preparar la base: el administrador tiene que correr sql/parte14_tipo_usuario.sql en Neon."
        : error.message);
    },
    async adminQuitar(user_id) { chequear(await neon.rpc("admin_quitar", { p_user_id: user_id }), "Quitar acceso"); },
    async adminEliminarCuenta(user_id) {
      const { data, error } = await neon.rpc("admin_eliminar_cuenta", { p_user_id: user_id });
      if (error) throw new Error(/admin_eliminar_cuenta|schema cache|could not find/i.test(error.message)
        ? "Falta preparar la base: corré sql/parte36_eliminar_cuentas.sql en Neon y tocá Refresh schema cache." : error.message);
      return data;
    },
    async pedirBorrado(tipo, id, motivo) {
      const { data, error } = await neon.rpc("pedir_borrado", { p_tipo: tipo, p_id: id, p_motivo: motivo });
      if (error) throw new Error(/pedir_borrado|schema cache/i.test(error.message)
        ? "Falta preparar la base para borrar: corré sql/parte9_borrar.sql en Neon y tocá Refresh schema cache."
        : /desconocida/i.test(error.message)
        ? "Falta preparar la base para borrar en esta capa: corré sql/parte16_borrar_agrimensura.sql en Neon."
        : "Borrar: " + error.message);
      return data;
    },
    async solicitudes() {
      const { data, error } = await neon.rpc("solicitudes_pendientes");
      if (error) return []; // sin la parte 9 todavía no hay pedidos
      return data || [];
    },
    async resolverBorrado(id, aprobar) {
      chequear(await neon.rpc("resolver_borrado", { p_solicitud: id, p_aprobar: aprobar }), "Resolver pedido");
    },
  };
}

// Perfiles inventados para el modo demostración (los reales están solo en la base, no en el repositorio)
const nivelesDemo = (base, completa) => {
  const n = base.map(([altura, nombre]) => ({ nombre, altura, A: 120 }));
  if (completa) for (let h = 6; h < base.at(-1)[0] - 3; h += 6)
    if (!base.some(([x]) => Math.abs(x - h) < 1.5)) n.push({ nombre: "Empalme", altura: h, A: 120 });
  return n.sort((x, y) => x.altura - y.altura);
};
const RIENDAS_DEMO = { 100: [["1", "1/2 19h", 1000], ["2", "1/2 19h", 1000], ["3", "1/2 19h", 1000], ["4", "1/2 19h", 1000], ["5", "5/8 19h", 1500],
  ["6d", "5/8 19h", 1500], ["6i", "5/8 19h", 1500], ["7d", "3/4 19h", 2500], ["7i", "3/4 19h", 2500]],
  60: [["1", "1/2 19h", 1000], ["2", "1/2 19h", 1000], ["3", "5/8 19h", 1500], ["4d", "3/4 19h", 2500], ["4i", "3/4 19h", 2500]] };
const NIVELES_DEMO = { 100: [[2, "Base"], [15, "Rienda"], [30, "Rienda"], [45, "Rienda"], [60, "Rienda"], [75, "Rienda"], [87, "Antirrotor"], [97, "Antirrotor"], [100, ""]],
  60: [[2, "Base"], [15, "Rienda"], [30, "Rienda"], [45, "Rienda"], [57, "Antirrotor"], [60, ""]] };
// un perfil por mástil: niveles de riendas y antirrotor, y los empalmes que se suman en la verticalidad completa
const mastilDemo = (m, n) => ({
  id: `6c0d5d2e-${String(n).padStart(4, "0")}-4a3e-9a51-000000000${m === 100 ? "100" : "060"}`,
  nombre: `Mástil de ejemplo ${m} m`, tipo: "mastil",
  datos: { fabricante: "Ejemplo", altura_m: m, licitaciones: "P000001", medio_parante: "", desplome_admisible: "",
    niveles: nivelesDemo(NIVELES_DEMO[m], false), empalmes: nivelesDemo(NIVELES_DEMO[m], true).filter((n) => n.nombre === "Empalme"), tolerancia: 30, anclajes: ["A", "B", "C"],
    riendas: RIENDAS_DEMO[m].map(([nombre, tipo, nominal]) => ({ nombre, tipo, nominal })),
    // cargas previstas con las medidas escritas como texto, como se cargaban antes (la app las pasa a números)
    cargas: [[0, "CELULAR SECTORIAL", 3, 55, "3000 x 500 x 200 · nivel 1"], [0, "RADIOS", 10, 25, "500 x 560 x 140 · nivel 1"], [-4, "CELULAR SECTORIAL", 3, 46, "3000 x 500 x 200 · nivel 2"],
      [-8, "GRID (2,0m)", 1, 44, "Ø 2000 · nivel 3"], [-12, "ESTANDAR 7FT (2,1M)", 1, 60, "Ø 2100 · 12 m bajo el tope"], [-22, "ESTANDAR 4FT (1,2M)", 1, 60, "Ø 1200"]]
      .map(([d, antena, cantidad, peso, comentario]) => ({ altura: m + d, antena, cantidad, peso, comentario })) } });
export const PERFILES_BASE = [
  { id: "6c0d5d2e-0001-4a3e-9a51-000000000040", nombre: "Monopolo de ejemplo 40 m", tipo: "monopolo",
    datos: { fabricante: "", altura_m: 40, tramos: [{ nombre: "1", ancho: 130, altura: 0 }, { nombre: "2", ancho: 110, altura: 1000 },
      { nombre: "3", ancho: 90, altura: 2000 }, { nombre: "4", ancho: 70, altura: 3000 }, { nombre: "Tope", ancho: 50, altura: 4000 }] } },
  mastilDemo(100, 2), mastilDemo(60, 3),
];

// ---------------------------------------------------------------- demostración
function crearDemo() {
  let vacioPrimero = new URLSearchParams(location.search).has("vacio");
  const hoy = new Date();
  const dia = (n) => new Date(hoy.getTime() + n * 864e5).toISOString().slice(0, 10);
  const E = (id, codigo, estado, etapa, lat, lon, extra = {}) => ({
    id, codigo, estado, etapa, lat, lon, estructura: id % 2 ? "MÁSTIL 100" : "MONOPOLO 40",
    licitacion: "P000001", anio: 2025, director_obra: id % 3 ? "G.S." : "J.P.", recepcion: null,
    fecha_inicio: dia(-120), fecha_fin: null, vence_recepcion: null, dias_para_recepcion: null,
    planos: null, observaciones: null, hitos_hechos: 0, hitos_total: 6,
    proximo_vencimiento: null, ...extra,
  });
  const fin = (d) => ({ fecha_fin: dia(-d), vence_recepcion: dia(730 - d), dias_para_recepcion: 730 - d });
  const est = [
    E(1, "CPD", "CONS", 2, -34.79, -55.85, { nombre: "Vichadero", proximo_vencimiento: dia(5), fin_previsto: dia(-12), fin_corregido: dia(20) }),
    E(2, "LR2", "CONS", 3, -34.88, -56.18, { fin_previsto: dia(40) }),
    E(3, "GDA", "CONS", 4, -30.95, -55.55),
    E(4, "R4E", "PROY", 1, -32.3, -57.6),
    E(5, "CIP", "PROY", 2, -32.0, -56.6),
    E(6, "PBS", "FIN", 5, -32.4, -54.4, fin(700)),
    E(7, "R6E", "FIN", 5, -33.2, -54.9, fin(600)),
    E(8, "CO1", "FIN", 5, -34.4, -57.8, fin(200)),
    E(9, "ATT", "FIN", 5, -34.9, -56.05, fin(800)),
    E(10, "MRJ", "FIN", 6, -34.7, -55.95, { ...fin(900), recepcion: "RD", nombre: "Marindia" }),
    E(11, "TBO", "FIN", 6, -31.72, -55.98, { ...fin(1500), recepcion: "RD", nombre: "Tacuarembó Norte" }),
    E(12, "SCL", "FIN", 6, -33.5, -56.9, { ...fin(1100), recepcion: "RD", nombre: "Sarandí del Yí" }),
    E(13, "RVA", "FIN", 6, -30.9, -55.53, { ...fin(1300), recepcion: "RD", nombre: "Rivera Centro" }),
    E(14, "PDE", "FIN", 6, -34.95, -54.95, { ...fin(1000), recepcion: "RD", nombre: "Punta del Este" }),
  ];
  // fecha de la recepción definitiva de las de mantenimiento (MRJ sin fecha cargada)
  const rdDemo = { 11: dia(-1400), 12: dia(-1000), 13: dia(-900), 14: dia(-300) };
  // inspecciones realizadas: RVA tuvo una hace 2 meses (queda al día)
  const mantsDemo = [{ id: 1, estructura_id: 13, fecha: dia(-60), fecha_prevista: dia(-170), autor: "Marta (mantenimiento)", autor_id: "u-marta" }];
  let mid = 2;
  const obr = [
    { id: 1, codigo: "SALA-12", estado: "PROY", etapa: 1, sala: "Sala Norte", localidad: "Rivera", departamento: "Rivera",
      licitacion: "L-22", tarea: "Ampliación", descripcion: "COSITIO", director_obra: "G.S.", planos: null,
      lat: -30.9, lon: -55.5, hitos_hechos: 0, hitos_total: 3, proximo_vencimiento: null },
    { id: 2, codigo: "SALA-07", estado: "CONS", etapa: 2, fin_previsto: dia(-3), sala: "Sala Este", localidad: "Rocha", departamento: "Rocha",
      licitacion: "L-19", tarea: "Energía", descripcion: "OBRA", director_obra: "J.P.", planos: null,
      lat: -34.48, lon: -54.33, hitos_hechos: 1, hitos_total: 3, proximo_vencimiento: null },
  ];
  const plant = { estructura: ["Proyecto ejecutivo realizado y aprobado", "Implantado", "Hormigonado", "Montado",
    "Infraestructura finalizada", "Recepción provisoria", "Recepción definitiva"],
    obra: ["Proyecto aprobado", "Implantación", "Infraestructura finalizada"] };
  const etapaDe = { estructura: [2, null, 3, 4, 5, null, 6], obra: [2, 3, 5] };
  const relev = [
    { id: 1, codigo: "P1", descripcion: "Poste de UTE frente al predio", z: "38.42", lat: -34.8812, lon: -56.1765 },
    { id: 2, codigo: "P2", descripcion: "Esquina del cerco", z: "37.95", lat: -34.8806, lon: -56.1781 },
    { id: 3, codigo: "BM", descripcion: "Mojón de referencia", z: null, lat: -34.7905, lon: -55.8512 },
  ];
  // Amojonamiento, Triángulos y Padrones junto a la estructura CPD
  const M = (id, codigo, lat, lon) => ({ id, codigo, descripcion: "VERTICE TRIANGULO", lat, lon });
  const pol = (pts) => JSON.stringify({ type: "Polygon", coordinates: [[...pts, pts[0]].map(([la, lo]) => [lo, la])] });
  const agri = {
    amoj: [M(1, "CPD", -34.7893, -55.8508), M(2, "CPD", -34.7905, -55.8489), M(3, "CPD", -34.7911, -55.8513),
      M(4, "CPD", -34.7899, -55.8524)],
    tri: [{ id: 1, codigo: "DC", area_m2: 1210, geojson: pol([[-34.7893, -55.8508], [-34.7905, -55.8489], [-34.7911, -55.8513]]) }],
    padr: [{ id: 1, padron: "21278", area_m2: 45230, geojson: pol([[-34.7880, -55.8540], [-34.7880, -55.8470], [-34.7925, -55.8470], [-34.7925, -55.8540]]) }],
  };
  let cambioResuelto = false;
  const hace = (min) => new Date(Date.now() - min * 60000).toISOString();
  const historialDemo = [
    { id: 9, tx: 104, cuando: hace(12), usuario: "Juan Pérez", usuario_id: "u-juan", tipo: "amojonamiento", objeto_id: 4, codigo: "CPD", op: "INSERT", antes: null, despues: { "CÓDIGO": "CPD", DESCRIPCION: "VERTICE TRIANGULO" }, deshecho: false },
    { id: 8, tx: 103, cuando: hace(40), usuario: "Juan Pérez", usuario_id: "u-juan", tipo: "triangulo", objeto_id: 1, codigo: "DC", op: "UPDATE", antes: { "CÓDIGO": "DC" }, despues: { "CÓDIGO": "DC" }, geom_cambio: true, deshecho: false },
    { id: 7, tx: 102, cuando: hace(95), usuario: "Ana", usuario_id: "u-ana", tipo: "estructura", objeto_id: 2, codigo: "LR2", op: "UPDATE",
      antes: { "FECHA FIN": null, "OBSERVACIONES": null, "D.O.": "G.S." }, despues: { "FECHA FIN": "2026-11-20", "OBSERVACIONES": "Terminaron el cerco", "D.O.": "G.S./J.P." }, deshecho: false },
    { id: 6, tx: 101, cuando: hace(180), usuario: "Juan Pérez", usuario_id: "u-juan", tipo: "estructura", objeto_id: 1, codigo: "CPD", op: "UPDATE", antes: { ETAPA: 2 }, despues: { ETAPA: 3 }, deshecho: false },
    { id: 5, tx: 101, cuando: hace(180), usuario: "Juan Pérez", usuario_id: "u-juan", tipo: "hito", objeto_id: 3, codigo: "CPD", detalle: "Hormigonado", padre_tipo: "estructura", padre_id: 1, op: "UPDATE",
      antes: { estado: "PENDIENTE", fecha_real: null }, despues: { estado: "HECHO", fecha_real: dia(0) }, deshecho: false },
    { id: 4, tx: 100, cuando: hace(1500), usuario: "Ana", usuario_id: "u-ana", tipo: "cuaderno", objeto_id: 9, codigo: "GDA", detalle: "Visita: falta la puesta a tierra", padre_tipo: "estructura", padre_id: 3, op: "INSERT",
      antes: null, despues: { tipo: "VISITA", texto: "Visita: falta la puesta a tierra" }, deshecho: true, deshecho_por: "Gonza", deshecho_cuando: hace(1400) },
  ];
  // una medición de obra y una de mantenimiento, para ver las dos en la lista
  const medDemo = (id, eid, tipo, f, origen) => ({ id, estructura_id: eid, tipo, fecha: f, origen, autor: origen === "mantenimiento" ? "Marta (mantenimiento)" : "Gonza",
    autor_id: origen === "mantenimiento" ? "u-marta" : "demo", datos: {}, resultado: { cumple: true }, creado: f + "T12:00:00Z" });
  const mediciones = [medDemo("6c0d5d2e-0000-4a3e-9a51-0000000000a1", 13, "verticalidad_mastil", dia(-950), "obra"),
    medDemo("6c0d5d2e-0000-4a3e-9a51-0000000000a2", 13, "verticalidad_mastil", dia(-60), "mantenimiento")];
  const perfilesDemo = structuredClone(PERFILES_BASE);
  // catálogo de ejemplo (el real se carga en la base)
  let oid = 1;
  const catDemo = [
    { id: oid++, empresa: "Tigo", tipo: "Radio", nombre: "RRU 5512", dimensiones: "480 x 356 x 140", peso: 25 },
    { id: oid++, empresa: "Tigo", tipo: "Antena", nombre: "Antena AQU4518R23", marca: "Huawei", modelo: "AQU4518R23", dimensiones: "1499 x 429 x 196", peso: 27.8 },
    { id: oid++, empresa: "Claro", tipo: "Radioenlace", nombre: "Radioenlace Ø120 Andrew VHLP4-11W/A", marca: "Andrew", modelo: "VHLP4-11W/A", diametro_cm: 120, peso: 52 },
    { id: oid++, empresa: "Antel", tipo: "Antena", nombre: "Antena sectorial 4G", dimensiones: "1500 x 400 x 150", peso: 20 },
  ].map((x) => ({ creado_por: "Relevamiento inicial", empresas: [x.empresa], ...x }));
  const objDemo = [], regDemo = [], empDemo = { extra: [], borradas: [], propia: "Antel" };
  let hid = 1, cid = 1;
  const hitos = [], cuaderno = [], adjDemo = []; let adjId = 1;
  for (const [tipo, lista] of [["estructura", est], ["obra", obr]]) {
    for (const o of lista) {
      plant[tipo].forEach((nombre, i) => {
        const et = etapaDe[tipo][i];
        const hecho = /^Implanta/.test(nombre) ? o.estado !== "PROY"
          : et != null && et <= o.etapa && !(et === 2 && o.etapa === 1);
        hitos.push({ id: hid++, [tipo === "estructura" ? "estructura_id" : "obra_id"]: o.id, orden: (i + 1) * 10, nombre,
          etapa: et, estado: hecho ? "HECHO" : "PENDIENTE", fecha_real: hecho ? dia(-30 * (6 - i)) : null,
          fecha_prevista: null, recordatorio: null, notas: null });
      });
    }
  }
  cuaderno.push({ id: cid++, estructura_id: 1, fecha: dia(-3), tipo: "VISITA", texto: "Excavación terminada, se coordina hormigonado para la semana próxima.", autor: "Gonza" });
  const clave = (t) => (t === "estructura" ? "estructura_id" : "obra_id");
  const lista = (t) => (t === "estructura" ? est : obr);
  const recalcular = (t, id) => {
    const o = lista(t).find((x) => x.id === id);
    const hs = hitos.filter((h) => h[clave(t)] === id);
    o.hitos_hechos = hs.filter((h) => h.estado === "HECHO").length;
    if (t === "estructura") {
      // mismas reglas que la base (sql/parte8 y parte10)
      const est = (e) => hs.find((h) => h.etapa === e)?.estado;
      const ok = (e) => ["HECHO", "NO APLICA"].includes(est(e));
      const impl = hs.find((h) => /^Implanta/.test(h.nombre))?.estado === "HECHO";
      const base = Math.max(1, ...hs.filter((h) => h.estado === "HECHO" && h.etapa >= 2 && h.etapa <= 4).map((h) => h.etapa));
      const cerrada = est(5) === "HECHO" && ok(3) && ok(4);
      o.etapa = cerrada ? (est(6) === "HECHO" ? 6 : 5) : est(5) === "EN CURSO" ? Math.max(base, 4) : base;
      const iniciada = impl || hs.some((h) => h.etapa >= 3 && h.etapa <= 5 && ["HECHO", "EN CURSO"].includes(h.estado));
      o.estado = cerrada ? "FIN" : iniciada ? "CONS" : "PROY";
      if (cerrada && !o.fecha_fin) Object.assign(o, fin(0));
      if (!cerrada) o.fecha_fin = null;
    } else {
      o.etapa = Math.max(1, ...hs.filter((h) => h.estado === "HECHO" && h.etapa).map((h) => h.etapa));
      if (o.etapa >= 5) { o.estado = "FIN"; if (!o.fecha_fin) Object.assign(o, fin(0)); }
      else if (o.etapa >= 3) o.estado = "CONS";
    }
    if (o.etapa >= 6) { o.recepcion = "RD"; o.dias_para_recepcion = null; }
  };
  const plantillasDemo = {};
  const titulosDemo = { "G.S.": "Arq." };
  // candados de ejemplo (los reales están solo en la base)
  const candadosDemo = {
    colores: [{ clave: "rojo", nombre: "Rojo", color: "#e53935", orden: 1 }, { clave: "azul", nombre: "Azul", color: "#1e63d6", orden: 2 },
      { clave: "blanco", nombre: "Blanco", color: "#f5f5f5", orden: 3 }, { clave: "negro", nombre: "Negro", color: "#141414", orden: 4 }],
    lugares: [{ id: 1, nombre: "Montevideo", departamento: "MONTEVIDEO", color: "blanco", lat: null, lon: null },
      { id: 2, nombre: "Canelones", departamento: "CANELONES", color: "blanco", lat: null, lon: null },
      { id: 3, nombre: "Localidad de ejemplo A", departamento: "CANELONES", color: "azul", lat: -34.77, lon: -55.76 },
      { id: 4, nombre: "Localidad de ejemplo B", departamento: "CANELONES", color: "rojo", lat: -34.72, lon: -55.96 },
      { id: 5, nombre: "Salto", departamento: "SALTO", color: "negro", lat: null, lon: null }],
  };
  const cuentas = [
    { user_id: "u-juan", email: "juan.perez@antel.com.uy", nombre_cuenta: "Juan Pérez", registrado: dia(-1), nombre: null, rol: null, iniciales_do: null, admin: false, habilitado: false, con_obras: false, correo_confirmado: false },
    { user_id: "demo", email: "gonza@antel.com.uy", nombre_cuenta: "G.S.", registrado: dia(-10), nombre: "Gonza", rol: "EDITOR", iniciales_do: "G.S.", admin: true, habilitado: true, con_obras: true },
    { user_id: "u-otro", email: "alguien@gmail.com", nombre_cuenta: "Alguien", registrado: dia(-2), nombre: null, rol: null, iniciales_do: null, admin: false, habilitado: false, con_obras: false },
    { user_id: "u-ana", email: "ana@antel.com.uy", nombre_cuenta: "Ana", registrado: dia(-6), nombre: "Ana", rol: "LECTOR", iniciales_do: null, admin: false, habilitado: true, con_obras: false },
    { user_id: "u-marta", email: "marta@antel.com.uy", nombre_cuenta: "Marta", registrado: dia(-20), nombre: "Marta (mantenimiento)", rol: "EDITOR", iniciales_do: null, admin: false, habilitado: true, con_obras: false, sector: "mantenimiento", jefe: false },
  ];
  cuentas.forEach((c) => { c.sector ??= "obras"; c.jefe ??= false; });
  // ?demo=1&do=0 entra como usuario "con obras" que todavía no eligió su D.O.; &do=todas, como usuario que ve todas
  const modoDO = new URLSearchParams(location.search).get("do");
  // &sector=mant entra como usuario de mantenimiento (no administrador); &jefe=1, como jefe; &rol=lector, de solo lectura
  const q = new URLSearchParams(location.search), mant = q.get("sector") === "mant";
  const yo = { user_id: "demo", nombre: "Gonza", rol: q.get("rol") === "lector" ? "LECTOR" : "EDITOR", admin: !mant && !q.has("jefe"),
    con_obras: !mant && modoDO !== "todas", iniciales_do: mant || modoDO === "0" || modoDO === "todas" ? null : "G.S.",
    sector: mant ? "mantenimiento" : "obras", jefe: q.has("jefe") };
  // en la demostración la sesión queda guardada en el navegador, como en la versión real
  let sesion = null;
  try { sesion = JSON.parse(localStorage.getItem("obras-oici-demo-sesion") || "null"); } catch (e) { /* sin almacenamiento */ }
  const recordar = (v) => { try { v ? localStorage.setItem("obras-oici-demo-sesion", JSON.stringify(v)) : localStorage.removeItem("obras-oici-demo-sesion"); } catch (e) { /* nada */ } };
  // sin conexión la demostración falla igual que la versión real
  const espera = () => new Promise((r, no) => setTimeout(() => (navigator.onLine ? r() : no(new Error("Failed to fetch"))), 120));
  return {
    demo: true,
    async usuario() { await espera(); return sesion; },
    async entrar(email) { await espera(); sesion = { id: "demo", email, name: "Gonza" }; recordar(sesion); return sesion; },
    async crearCuenta() { await espera(); return "CODIGO"; },
    async reenviarCodigo() { await espera(); },
    async confirmarCorreo(email, otp, p) {
      await espera();
      if (otp !== "123456") throw new Error("Invalid OTP");
      return this.entrar(email, p);
    },
    async salir() { sesion = null; recordar(null); },
    async pedirReseteo() { await espera(); },
    async nuevaContrasena() { await espera(); },
    async perfil() { await espera(); return structuredClone(yo); },
    async elegirMiDO(ini) { await espera(); yo.iniciales_do = ini; Object.assign(cuentas.find((c) => c.user_id === "demo"), { iniciales_do: ini }); },
    async adminUsuarios() { await espera(); return structuredClone(cuentas.filter((c) => c.habilitado || CORREO_ANTEL.test(c.email))); },
    async mediciones(eid) { await espera(); return structuredClone(mediciones.filter((m) => m.estructura_id === eid)).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))); },
    async guardarMedicion(m) {
      await espera();
      const i = mediciones.findIndex((x) => x.id === m.id);
      const fila = { ...structuredClone(m), autor: "Gonza", autor_id: "demo", modificado: new Date().toISOString() };
      if (i >= 0) mediciones[i] = { ...mediciones[i], ...fila }; else mediciones.push({ ...fila, creado: new Date().toISOString() });
    },
    async borrarMedicion(id) { await espera(); const i = mediciones.findIndex((x) => x.id === id); if (i >= 0) mediciones.splice(i, 1); },
    async mantenimiento() {
      await espera();
      const sumar3 = (f) => { const d = new Date(f + "T12:00:00"); d.setFullYear(d.getFullYear() + 3); return d.toISOString().slice(0, 10); };
      return est.filter((o) => o.recepcion === "RD").map((o) => {
        const ms = mediciones.filter((m) => m.estructura_id === o.id), mant = ms.filter((m) => m.origen === "mantenimiento");
        const ultima = ms.map((m) => m.fecha).sort().pop() || null;
        const hechos = mantsDemo.filter((x) => x.estructura_id === o.id), ultMant = hechos.map((x) => x.fecha).sort().pop() || null;
        const base = [rdDemo[o.id], ultMant].filter(Boolean).sort().pop();
        return { id: o.id, codigo: o.codigo, nombre: o.nombre || null, estructura: o.estructura, licitacion: o.licitacion, anio: String(o.anio),
          director_obra: o.director_obra, candado: o.candado || null, lat: o.lat, lon: o.lon, fecha_fin: o.fecha_fin, fecha_rd: rdDemo[o.id] || null,
          planos: o.planos || null, mediciones_obra: ms.length - mant.length, mediciones_mant: mant.length, ultima_medicion: ultima,
          mantenimientos: hechos.length, ultimo_mantenimiento: ultMant, proxima_medicion: base ? sumar3(base) : null };
      });
    },
    async mantFechaRD(id, f) { await espera(); if (f) rdDemo[id] = f; else delete rdDemo[id]; },
    async estructuraExistente(id, fin, rd) { await espera(); const o = est.find((x) => x.id === id); if (o) Object.assign(o, { estado: "FIN", etapa: 6, recepcion: "RD", fecha_fin: fin || null }); if (rd) rdDemo[id] = rd; },
    async mantenimientos(id) { await espera(); return structuredClone(mantsDemo.filter((x) => x.estructura_id === id)).sort((a, b) => b.fecha.localeCompare(a.fecha)); },
    async mantRealizado(id, f, prev) {
      await espera();
      if (!f || f > dia(0)) throw new Error("La fecha de la inspección no puede ser futura");
      if (mantsDemo.some((x) => x.estructura_id === id && x.fecha === f)) throw new Error(`Esta estructura ya tiene una inspección el ${f.split("-").reverse().join("/")}`);
      // lo mismo que sql/parte67: cuaderno, verticalidad y (mástil) tensiones de mantenimiento desde la inspección anterior o la RD
      const ant = mantsDemo.filter((x) => x.estructura_id === id && x.fecha < f).map((x) => x.fecha).sort().pop();
      const desde = ant ? new Date(new Date(ant + "T12:00:00").getTime() + 864e5).toISOString().slice(0, 10) : (rdDemo[id] || null);
      const en = (x) => { const d = String(x || "").slice(0, 10); return d && d <= f && (!desde || d >= desde); };
      const mastil = /^M[ÁA]STIL/i.test(est.find((x) => x.id === id)?.estructura || "");
      const falta = [];
      if (!cuaderno.some((n) => n.estructura_id === id && n.origen === "mantenimiento" && en(n.fecha))) falta.push("una entrada en el cuaderno de mantenimiento");
      if (!mediciones.some((m) => m.estructura_id === id && m.origen === "mantenimiento" && /^verticalidad_/.test(m.tipo) && en(m.fecha))) falta.push("la medición de verticalidad");
      if (mastil && !mediciones.some((m) => m.estructura_id === id && m.origen === "mantenimiento" && m.tipo === "tension_riendas" && en(m.fecha))) falta.push("la medición de tensiones");
      if (falta.length) throw new Error(`Para marcar la inspección falta ${falta.join(", ")}.`);
      mantsDemo.push({ id: mid++, estructura_id: id, fecha: f, fecha_prevista: prev || null, autor: yo.nombre, autor_id: "demo" });
    },
    async mantDeshacer(mantId) { await espera(); const i = mantsDemo.findIndex((x) => x.id === mantId); if (i >= 0) mantsDemo.splice(i, 1); },
    // objetos: en la demostración el usuario es de la oficina salvo con ?rol=lector
    async objetos(id) {
      await espera();
      const oficina = yo.rol === "EDITOR";
      return { objetos: structuredClone(objDemo.filter((x) => x.estructura_id === id && ["instalado", "propuesto", "retiro_propuesto"].includes(x.estado))),
        registro: structuredClone(regDemo.filter((x) => x.estructura_id === id)).reverse(), oficina, yo: yo.nombre };
    },
    async catalogo() { await espera(); return structuredClone(catDemo.filter((x) => !x.eliminado)); },
    async catalogoCrear(p) { await espera(); const x = { ...p, empresa: p.empresas?.[0] || p.empresa, id: oid++, creado_por: yo.nombre, creado: new Date().toISOString() }; catDemo.push(x); return x.id; },
    async catalogoEliminar(id) { await espera(); const x = catDemo.find((c) => c.id === id); if (x) { x.eliminado = new Date().toISOString(); x.eliminado_por = yo.nombre; } },
    async catalogoEditar(id, p) { await espera(); const x = catDemo.find((c) => c.id === id); Object.assign(x, p, { empresa: p.empresas[0], modificado_por: yo.nombre, modificado: new Date().toISOString() }); },
    async registroCatalogo() { await espera(); return []; },
    async empresas() {
      await espera();
      const n = new Set(["Antel", "Tigo", "Claro", ...empDemo.extra, ...catDemo.filter((c) => !c.eliminado).flatMap((c) => c.empresas || [c.empresa]), ...objDemo.map((x) => x.empresa)]);
      return [...n].filter((e) => !empDemo.borradas.includes(e)).map((nombre) => ({ nombre, propia: nombre === empDemo.propia,
        catalogo: catDemo.filter((c) => !c.eliminado && (c.empresas || [c.empresa]).includes(nombre)).length,
        instalados: objDemo.filter((x) => x.empresa === nombre && ["instalado", "retiro_propuesto"].includes(x.estado)).length }));
    },
    async empresaGuardar(viejo, nuevo, propia) {
      await espera();
      if (!viejo) empDemo.extra.push(nuevo);
      else if (viejo !== nuevo) {
        objDemo.forEach((x) => { if (x.empresa === viejo) x.empresa = nuevo; });
        catDemo.forEach((c) => { c.empresas = [...new Set((c.empresas || [c.empresa]).map((e) => (e === viejo ? nuevo : e)))]; c.empresa = c.empresas[0]; });
        empDemo.borradas.push(viejo); empDemo.extra.push(nuevo); if (empDemo.propia === viejo) empDemo.propia = nuevo;
      }
      if (propia) empDemo.propia = nuevo;
    },
    async empresaBorrar(n) { await espera(); empDemo.borradas.push(n); },
    async objetoEditar(id, p) { await espera(); Object.assign(objDemo.find((x) => x.id === id), p); },
    async objetoAgregar(est, p) {
      await espera();
      const oficina = yo.rol === "EDITOR";
      if (!oficina && String(p.empresa).toUpperCase() !== empDemo.propia.toUpperCase()) throw new Error(`Los objetos de cositio los carga la oficina; vos podés proponer objetos de ${empDemo.propia}`);
      const x = { ...p, id: oid++, estructura_id: est, estado: oficina ? "instalado" : "propuesto", cargado_por: yo.nombre, cargado: new Date().toISOString(),
        propuesto_por: oficina ? null : yo.nombre, propuesto: oficina ? null : new Date().toISOString() };
      objDemo.push(x); regDemo.push({ estructura_id: est, accion: oficina ? "instalar" : "proponer_instalar", detalle: `${p.cantidad || 1} × ${p.empresa} · ${p.nombre}`, quien: yo.nombre, cuando: new Date().toISOString() });
      return x.id;
    },
    async objetoRetirar(id) {
      await espera();
      const x = objDemo.find((o) => o.id === id), oficina = yo.rol === "EDITOR";
      x.estado = x.estado === "propuesto" ? "rechazado" : oficina ? "retirado" : "retiro_propuesto";
      if (x.estado === "retiro_propuesto") x.propuesto_por = yo.nombre;
      regDemo.push({ estructura_id: x.estructura_id, accion: x.estado === "rechazado" ? "cancelar_propuesta" : oficina ? "retirar" : "proponer_retiro", detalle: `${x.empresa} · ${x.nombre}`, quien: yo.nombre, cuando: new Date().toISOString() });
    },
    async objetoResolver(id, aprobar) {
      await espera();
      const x = objDemo.find((o) => o.id === id), antes = x.estado;
      x.estado = antes === "propuesto" ? (aprobar ? "instalado" : "rechazado") : (aprobar ? "retirado" : "instalado");
      x.resuelto_por = yo.nombre;
      regDemo.push({ estructura_id: x.estructura_id, accion: `${aprobar ? "aprobar" : "rechazar"}_${antes === "propuesto" ? "instalacion" : "retiro"}`, detalle: `${x.empresa} · ${x.nombre}`, quien: yo.nombre, cuando: new Date().toISOString() });
    },
    async mantPlanos(id, url) {
      await espera();
      if (url && !/^https?:\/\//i.test(url)) throw new Error("El enlace tiene que empezar con http:// o https://");
      est.find((x) => x.id === id).planos = url || null;
    },
    async adminSector(id, sector, jefe) {
      await espera();
      Object.assign(cuentas.find((c) => c.user_id === id), { sector, jefe: !!jefe });
      if (id === "demo") Object.assign(yo, { sector, jefe: !!jefe });
    },
    async perfiles() { await espera(); return structuredClone(perfilesDemo); },
    async guardarPerfil(p) {
      await espera();
      const i = perfilesDemo.findIndex((x) => x.id === p.id);
      if (i >= 0) perfilesDemo[i] = structuredClone(p); else perfilesDemo.push(structuredClone(p));
    },
    async borrarPerfil(id) { await espera(); const i = perfilesDemo.findIndex((x) => x.id === id); if (i >= 0) perfilesDemo.splice(i, 1); },
    async crearPunto(capa, lat, lon, d) {
      await espera();
      if (capa === "amojonamiento") {
        const id = Math.max(0, ...agri.amoj.map((x) => x.id)) + 1;
        agri.amoj.push({ id, codigo: d["CÓDIGO"] || null, descripcion: d.DESCRIPCION || null, lat, lon });
        return id;
      }
      if (capa === "relevamiento") {
        const id = Math.max(0, ...relev.map((x) => x.id)) + 1;
        relev.push({ id, codigo: d["CÓDIGO"] || null, descripcion: d["DESCRIPCIÓN"] || null, z: d["Z"] ?? null, lat, lon });
        return id;
      }
      const lista = capa === "estructura" ? est : obr;
      const id = Math.max(0, ...lista.map((x) => x.id)) + 1;
      if (capa === "estructura") {
        est.push(E(id, d["CÓDIGO"], d["ESTADO"] || "PROY", 1, lat, lon, { nombre: d["NOMBRE"] || null, estructura: d["ESTRUCTURA"], licitacion: d["LICITACIÓN"],
          anio: d["AÑO"], director_obra: d["D.O."], fecha_inicio: d["FECHA INICIO"] || null, planos: d["PLANOS"] || null, hitos_total: 6,
          fecha_fin: d["FECHA FIN"] || null, recepcion: d["RECEPCIÓN"] || null, fin_previsto: d["FIN PREVISTO"] || null, fin_corregido: d["FIN CORREGIDO"] || null, observaciones: d["OBSERVACIONES"] || null }));
      } else {
        obr.push({ id, codigo: d["CÓDIGO"], estado: d["Estado"] || "PROY", etapa: 1, sala: d["Sala"], localidad: d["Localidad"],
          departamento: d["Departamento"], licitacion: d["Licitación"], tarea: d["Tarea"], descripcion: d["Descripción"],
          director_obra: d["D.O."], planos: d["Planos"] || null, lat, lon, hitos_hechos: 0, hitos_total: 3, proximo_vencimiento: null });
      }
      return id;
    },
    // demo: las plantillas solo existen en una copia local (la carpeta plantillas/ no se publica)
    async plantilla(nombre) {
      if (plantillasDemo[nombre]) return plantillasDemo[nombre];
      const r = await fetch("plantillas/" + nombre).catch(() => null);
      if (!r?.ok) throw new Error("En modo demostración no hay plantillas para exportar.");
      const b = new Uint8Array(await r.arrayBuffer()); let s = "";
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return { contenido: btoa(s), actualizada: dia(-3) };
    },
    async candados() { await espera(); return structuredClone(candadosDemo); },
    async adminGuardarCandadoColor(clave, nombre, color) {
      await espera();
      clave = clave || nombre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_");
      const c = candadosDemo.colores.find((x) => x.clave === clave);
      if (c) Object.assign(c, { nombre, color }); else candadosDemo.colores.push({ clave, nombre, color, orden: 99 });
      return clave;
    },
    async adminBorrarCandadoColor(clave) {
      await espera();
      if (candadosDemo.lugares.some((l) => l.color === clave)) throw new Error("Hay lugares con ese color: cambialos antes de borrarlo");
      candadosDemo.colores = candadosDemo.colores.filter((c) => c.clave !== clave);
    },
    async adminGuardarCandadoLugar(l) {
      await espera();
      const fila = { ...l, departamento: l.departamento.toUpperCase() };
      if (l.id != null) Object.assign(candadosDemo.lugares.find((x) => x.id === l.id), fila);
      else candadosDemo.lugares.push({ ...fila, id: Math.max(0, ...candadosDemo.lugares.map((x) => x.id)) + 1 });
      return fila.id;
    },
    async adminBorrarCandadoLugar(id) { await espera(); candadosDemo.lugares = candadosDemo.lugares.filter((l) => l.id !== id); },
    async firmasDO() {
      await espera();
      const inis = [...new Set([...cuentas.filter((c) => c.habilitado && c.iniciales_do).map((c) => c.iniciales_do.toUpperCase()), ...Object.keys(titulosDemo)])].sort();
      return inis.map((i) => ({ iniciales: i, titulo: titulosDemo[i] || "Ing.",
        nombre: (i === "G.S." ? yo.nombre : null) || cuentas.find((c) => c.habilitado && (c.iniciales_do || "").toUpperCase() === i)?.nombre || null }));
    },
    async adminGuardarTitulo(ini, titulo) { await espera(); titulosDemo[ini.trim().toUpperCase()] = titulo || "Ing."; },
    async adminPlantillas() {
      await espera();
      return Object.entries(plantillasDemo).map(([nombre, p]) => ({ nombre, bytes: Math.round(p.contenido.length * 0.75), actualizada: p.actualizada, subida_por: "Gonza" }));
    },
    async adminGuardarPlantilla(nombre, base64) {
      await espera();
      if (!/^[a-z0-9][a-z0-9._-]{1,80}\.(xlsx|docx)$/.test(nombre)) throw new Error("Nombre de plantilla no válido");
      plantillasDemo[nombre] = { contenido: base64, actualizada: new Date().toISOString() };
    },
    async cambiarMiNombre(nombre) {
      await espera();
      nombre = nombre.trim();
      if (nombre.length < 2 || nombre.length > 60) throw new Error("El nombre tiene que tener entre 2 y 60 letras");
      return this.renombrarDemo("demo", nombre);
    },
    renombrarDemo(id, nombre) {
      const c = cuentas.find((x) => x.user_id === id), antes = c?.nombre ?? (id === "demo" ? yo.nombre : null);
      if (nombre === antes) return nombre;
      if (cuentas.some((x) => x.user_id !== id && (x.nombre || "").toLowerCase() === nombre.toLowerCase())) throw new Error(`Ya hay otro usuario con el nombre «${nombre}»`);
      if (antes) cuaderno.forEach((n) => { if (n.autor === antes) n.autor = nombre; });
      if (c) c.nombre = nombre;
      if (id === "demo") yo.nombre = nombre;
      return nombre;
    },
    async adminHabilitar(id, nombre, rol, ini, conObras) {
      const con = conObras ?? !!ini;
      if (cuentas.find((c) => c.user_id === id)?.habilitado) this.renombrarDemo(id, nombre.trim());
      Object.assign(cuentas.find((c) => c.user_id === id), { nombre, rol, iniciales_do: con ? ini || null : null, habilitado: true, con_obras: con });
      if (id === "demo") Object.assign(yo, { nombre, rol, iniciales_do: con ? ini || null : null, con_obras: con });
      return {};
    },
    async pedirBorrado(tipo, id, motivo) {
      await espera();
      const t = tipo === "relevamiento" ? relev : tipo === "amojonamiento" ? agri.amoj : tipo === "triangulo" ? agri.tri
        : tipo === "padron" ? agri.padr : lista(tipo);
      const o = t.find((x) => x.id === id);
      if (!o) throw new Error("Borrar: ya no existe");
      // en la demostración el usuario es administrador: borra directo
      t.splice(t.indexOf(o), 1);
      return "BORRADO";
    },
    async solicitudes() { await espera(); return []; },
    async resolverBorrado() { await espera(); },
    async adminEliminarCuenta(id) {
      await espera();
      if (id === "demo") throw new Error("No podés eliminar tu propia cuenta");
      cuentas.splice(cuentas.findIndex((c) => c.user_id === id), 1);
      return "BORRADA";
    },
    async adminQuitar(id) {
      if (id === "demo") throw new Error("No podés quitarte el acceso a vos mismo");
      Object.assign(cuentas.find((c) => c.user_id === id), { nombre: null, rol: null, iniciales_do: null, habilitado: false });
    },
    async estructuras() { await espera(); return structuredClone(est); },
    // ?vacio=1: la primera vez Obras llega vacía, como cuando el pedido sale sin sesión (para probar el reintento)
    async obras() { await espera(); if (vacioPrimero) { vacioPrimero = false; return []; } return structuredClone(obr); },
    async relevamiento() { await espera(); return structuredClone(relev); },
    async agrimensura() { await espera(); return structuredClone(agri); },
    // en la demostración el usuario es administrador: el cambio se aplica enseguida
    async editarPoligono(tipo, id, v, d) {
      await espera();
      const x = (tipo === "padron" ? agri.padr : agri.tri).find((y) => y.id === id);
      if (!x) throw new Error("Ya no existe");
      x.geojson = JSON.stringify({ type: "Polygon", coordinates: [[...v, v[0]]] });
      x.area_m2 = null;
      if (tipo === "padron" && "PADRON" in d) x.padron = d.PADRON || null;
      if (tipo === "triangulo" && "CÓDIGO" in d) x.codigo = d["CÓDIGO"] || null;
      return "APLICADO";
    },
    // ?demo=1&pendiente=1 muestra un cambio de forma pedido por otra persona
    // historial de la demostración: algunos cambios de ejemplo
    async historial() {
      await espera();
      return structuredClone(historialDemo);
    },
    async deshacerCambio(tx, forzar) {
      await espera();
      const filas = historialDemo.filter((h) => h.tx === tx && !h.deshecho);
      if (!filas.length) return "NADA";
      if (tx === 102 && !forzar) return "CAMBIADO_DESPUES";
      for (const h of filas) Object.assign(h, { deshecho: true, deshecho_por: "Gonza", deshecho_cuando: new Date().toISOString() });
      return "DESHECHO";
    },
    async cambiosForma() {
      await espera();
      if (!new URLSearchParams(location.search).has("pendiente") || cambioResuelto) return [];
      return [{ id: 1, tipo: "triangulo", objeto_id: 1, codigo: "DC", pedido_nombre: "Juan Pérez", creado: dia(0), mia: false, datos: { "CÓDIGO": "DC" },
        vertices: [[-55.8508, -34.7893], [-55.8489, -34.7905], [-55.8500, -34.7915], [-55.8513, -34.7911]] }];
    },
    async resolverForma(id, aprobar) {
      await espera();
      cambioResuelto = true;
      if (aprobar) { const t = agri.tri[0]; const v = [[-55.8508, -34.7893], [-55.8489, -34.7905], [-55.8500, -34.7915], [-55.8513, -34.7911]];
        t.geojson = JSON.stringify({ type: "Polygon", coordinates: [[...v, v[0]]] }); t.area_m2 = null; }
    },
    async crearPoligono(capa, v, d) {
      await espera();
      const lista = capa === "padron" ? agri.padr : agri.tri;
      const id = Math.max(0, ...lista.map((x) => x.id)) + 1;
      const anillo = [...v, v[0]];
      let a = 0; // área aproximada en m²
      for (let i = 0; i < v.length; i++) {
        const [x1, y1] = v[i], [x2, y2] = v[(i + 1) % v.length];
        a += (x1 * 94650) * (y2 * 110900) - (x2 * 94650) * (y1 * 110900);
      }
      const g = JSON.stringify({ type: "Polygon", coordinates: [anillo] });
      if (capa === "padron") lista.push({ id, padron: d.PADRON ?? null, area_m2: Math.abs(a / 2), geojson: g });
      else lista.push({ id, codigo: d["CÓDIGO"] ?? null, area_m2: Math.abs(a / 2), geojson: g });
      return id;
    },
    async una(t, id) { await espera(); return structuredClone(lista(t).find((x) => x.id === id)); },
    async hitos(t, id) { await espera(); return structuredClone(hitos.filter((h) => h[clave(t)] === id)); },
    async cuaderno(t, id) { await espera(); return structuredClone(cuaderno.filter((c) => c[clave(t)] === id).reverse()); },
    async marcarHito(id, cambios) {
      const h = hitos.find((x) => x.id === id);
      const fechaImpl = (x) => (x.estado === "HECHO" ? x.fecha_real || dia(0) : null);
      const antes = fechaImpl(h);
      Object.assign(h, cambios);
      // como sql/parte38: Implantado → fin previsto pliego a 2 meses, salvo que se haya cambiado a mano
      const e = h.estructura_id && /^implant/i.test(h.nombre) && est.find((x) => x.id === h.estructura_id);
      const mas2 = (f) => { const [a, m, d] = f.split("-").map(Number); const x = new Date(Date.UTC(a, m + 1, 1));
        x.setUTCDate(Math.min(d, new Date(Date.UTC(a, m + 2, 0)).getUTCDate())); return x.toISOString().slice(0, 10); };
      const ahora = fechaImpl(h);
      if (e && antes !== ahora && (!e.fin_previsto || (antes && e.fin_previsto === mas2(antes)))) e.fin_previsto = ahora ? mas2(ahora) : null;
      recalcular(h.estructura_id ? "estructura" : "obra", h.estructura_id || h.obra_id);
    },
    async agregarNota(t, id, nota) {
      const { adjuntos, ...resto } = nota;
      const ya = resto.clave && cuaderno.find((c) => c.clave === resto.clave);
      const nid = ya ? ya.id : cid++;
      if (!ya) cuaderno.push({ id: nid, [clave(t)]: id, ...resto });
      if (adjuntos?.length) await this.agregarAdjuntos(nid, adjuntos);
      return nid;
    },
    async agregarAdjuntos(nid, adjuntos) {
      for (const a of adjuntos) {
        const blob = a.blob || await leerAdjuntoLocal(a.clave);
        if (!blob) continue;
        adjDemo.push({ id: adjId++, nota_id: nid, tipo: a.tipo, mime: a.mime, ancho: a.ancho ?? null, alto: a.alto ?? null, duracion_s: a.duracion_s ?? null,
          transcripcion: a.transcripcion ?? null, orden: a.orden ?? 0, bytes: blob.size, autor: "Ana", creado: new Date().toISOString(), b64: await blobABase64(blob) });
        if (a.clave) await borrarAdjuntoLocal(a.clave);
      }
    },
    async adjuntos(ids) { await espera(); return adjDemo.filter((a) => ids.includes(a.nota_id)).map(({ b64, ...r }) => r); },
    async limpiezaSemanal() { return null; },
    async adjuntoDatos(id) { await espera(); return adjDemo.find((a) => a.id === id)?.b64 || null; },
    async borrarAdjunto(id) { const i = adjDemo.findIndex((a) => a.id === id); if (i >= 0) adjDemo.splice(i, 1); },
    async editarNota(idNota, cambios) { await espera(); Object.assign(cuaderno.find((c) => c.id === idNota), cambios); },
    async borrarNota(idNota) { await espera(); cuaderno.splice(cuaderno.findIndex((c) => c.id === idNota), 1); },
    async cuadernoTodo() { await espera(); return structuredClone(cuaderno).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) || a.id - b.id); },
    async cambiarEstado(t, id, v) { lista(t).find((x) => x.id === id).estado = v; },
    async guardarDatos(t, id, cambios) {
      await espera();
      const campo = { ESTRUCTURA: "estructura", "LICITACIÓN": "licitacion", "AÑO": "anio", "D.O.": "director_obra",
        "FECHA INICIO": "fecha_inicio", "FECHA FIN": "fecha_fin", "RECEPCIÓN": "recepcion", PLANOS: "planos",
        OBSERVACIONES: "observaciones", NOMBRE: "nombre", "FIN PREVISTO": "fin_previsto", "FIN CORREGIDO": "fin_corregido", Sala: "sala", Localidad: "localidad", Departamento: "departamento",
        "Licitación": "licitacion", Tarea: "tarea", "Descripción": "descripcion", Planos: "planos", ESTADO: "estado", Estado: "estado", OI: "oi", ART: "art", CANDADO: "candado" };
      const o = lista(t).find((x) => x.id === id);
      for (const [k, v] of Object.entries(cambios)) o[campo[k]] = v;
    },
  };
}

export async function crearApi() {
  return new URLSearchParams(location.search).has("demo") ? crearDemo() : crearNeon();
}
