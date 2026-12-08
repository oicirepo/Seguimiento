// Cliente para una instalación propia (PostgREST + PostgreSQL), sin Neon.
// Imita la parte del cliente de Neon que usa api.js: from(), rpc() y auth.
// La sesión es un JWT que entrega la función local_entrar de la base y se guarda en este dispositivo.
const CLAVE_SESION = "obras-oici-sesion-local";

function leerSesion() {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE_SESION) || "null");
    if (!s?.token || !s?.user) return null;
    const exp = JSON.parse(atob(s.token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp;
    if (exp && exp * 1000 < Date.now() + 60000) { localStorage.removeItem(CLAVE_SESION); return null; }
    return s;
  } catch { return null; }
}
function guardarSesion(s) {
  try { s ? localStorage.setItem(CLAVE_SESION, JSON.stringify(s)) : localStorage.removeItem(CLAVE_SESION); } catch {}
}

export function crearClienteLocal(base) {
  base = base.replace(/\/$/, "");

  async function pedir(ruta, { method = "GET", body, prefer, anonimo = false } = {}) {
    const h = { Accept: "application/json" };
    if (body !== undefined) h["Content-Type"] = "application/json";
    if (prefer) h.Prefer = prefer;
    const s = !anonimo && leerSesion();
    if (s) h.Authorization = "Bearer " + s.token;
    let r;
    try { r = await fetch(base + ruta, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch (e) { return { data: null, error: { message: "Failed to fetch: " + (e.message || e) } }; }
    const txt = await r.text();
    let data = null;
    if (txt) { try { data = JSON.parse(txt); } catch { data = txt; } }
    if (!r.ok) {
      if (r.status === 401 && s) guardarSesion(null);
      return { data: null, error: { message: data?.message || data || r.statusText, code: data?.code, details: data?.details, hint: data?.hint, status: r.status } };
    }
    return { data, error: null };
  }

  // consulta encadenable: from("t").select("*").eq("id", 1).order("x", { ascending: false })
  function from(tabla) {
    const q = { metodo: "GET", select: null, filtros: [], orden: [], cuerpo: undefined, uno: null };
    const api = {
      select(cols = "*") { q.select = cols; return api; },
      insert(fila) { q.metodo = "POST"; q.cuerpo = fila; return api; },
      update(cambios) { q.metodo = "PATCH"; q.cuerpo = cambios; return api; },
      delete() { q.metodo = "DELETE"; return api; },
      eq(col, v) { q.filtros.push([col, "eq." + v]); return api; },
      neq(col, v) { q.filtros.push([col, "neq." + v]); return api; },
      filter(col, op, v) { q.filtros.push([col, `${op}.${v}`]); return api; },
      order(col, o = {}) { q.orden.push(`${col}.${o.ascending === false ? "desc" : "asc"}`); return api; },
      maybeSingle() { q.uno = "quizas"; return api; },
      single() { q.uno = "si"; return api; },
      then(ok, mal) { return ejecutar().then(ok, mal); },
    };
    async function ejecutar() {
      const p = new URLSearchParams();
      if (q.metodo === "GET") p.set("select", q.select || "*");
      else if (q.select) p.set("select", q.select);
      for (const [c, v] of q.filtros) p.append(c, v);
      if (q.orden.length) p.set("order", q.orden.join(","));
      const prefer = q.metodo === "GET" ? undefined : (q.select ? "return=representation" : "return=minimal");
      const r = await pedir(`/${encodeURIComponent(tabla)}?${p}`, { method: q.metodo, body: q.cuerpo, prefer });
      if (r.error || !q.uno) return r;
      const filas = Array.isArray(r.data) ? r.data : [];
      if (q.uno === "si" && filas.length !== 1)
        return { data: null, error: { message: filas.length ? "Hay más de una fila" : "No se encontró la fila", code: "PGRST116" } };
      return { data: filas[0] ?? null, error: null };
    }
    return api;
  }

  const rpc = (fn, args = {}, anonimo = false) => pedir(`/rpc/${fn}`, { method: "POST", body: args, anonimo });

  const sesionActual = () => {
    const s = leerSesion();
    return { data: s ? { user: s.user, session: { token: s.token } } : { user: null, session: null }, error: null };
  };
  const entrarCon = (r) => {
    if (r.error) return { data: null, error: r.error };
    guardarSesion({ token: r.data.token, user: r.data.user });
    return { data: { user: r.data.user, token: r.data.token }, error: null };
  };
  const sinCorreo = { message: "En esta instalación no se envían correos: pedile al administrador que te asigne una contraseña nueva." };

  const auth = {
    async getSession() { return sesionActual(); },
    signIn: { email: async ({ email, password }) => entrarCon(await rpc("local_entrar", { p_email: email, p_clave: password }, true)) },
    signUp: { email: async ({ email, password, name }) => entrarCon(await rpc("local_crear_cuenta", { p_email: email, p_clave: password, p_nombre: name || null }, true)) },
    emailOtp: {
      async sendVerificationOtp() { return { data: null, error: sinCorreo }; },
      async verifyEmail() { return { data: null, error: sinCorreo }; },
    },
    async signOut() { guardarSesion(null); return { error: null }; },
    async requestPasswordReset() { return { data: null, error: sinCorreo }; },
    async resetPassword() { return { data: null, error: sinCorreo }; },
  };

  return { from, rpc: (fn, args) => rpc(fn, args), auth };
}
