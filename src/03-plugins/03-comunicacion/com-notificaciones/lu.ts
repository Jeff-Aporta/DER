/**
 * lu.ts (plugin de notificaciones) — la LÓGICA del plugin: las operaciones de negocio (el aviso para todos, la
 * bandeja, el push y la campana de avisos con sus preferencias) y las funciones puras (el cursor de paginación, la
 * fila → aviso, la empresa activa…). El `server.ts` cablea: aquí no hay rutas ni verbos, sólo reglas.
 *
 * - El destinatario de la bandeja, de `leer` y de las suscripciones es el usuario que se le pase (la sesión, en el
 *   cableado del server).
 * - `*` = para todos: una sola fila, y la lectura se guarda por usuario en `com_lecturas`.
 * - Push fuera de la app: `services.enviarPush(suscripcion, notificacion)` por cada suscripción activa. El consumidor
 *   implementa el envío: Web Push con VAPID en el navegador, FCM (Capacitor) en Android. Si responde «caducada», la
 *   suscripción se desactiva. Sin el servicio, no se envía nada.
 * - En vivo: `services.alAviso(aviso)` (o `services.sala.publicar(...)` si no das `alAviso`). Si el usuario silenció
 *   ese origen en la campana, no se avisa en vivo (el aviso queda guardado).
 * - Los controllers se los pasa el server (`ContextoNotificaciones`): aquí no se sabe de base de datos ni de HTTP.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { type Aviso, type Bandeja, type Bajas, type Borradas, type ContextoNotificaciones, type CrearAvisoInput, type FiltroAvisos, type LeerInput, type Marcadas, type Notificacion, type NotificarInput, type OrigenAviso, type PaginaAvisos, type PreferenciaAviso, type PreferenciaInput, type PreferenciasAviso, type PrioridadAviso, type ResumenAvisos, type SuscribirInput, type SuscripcionPush, CANALES_AVISO, ORIGENES_AVISO, PRIORIDADES_AVISO, TODOS } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts";

/* ── Utilidades puras del plugin ───────────────────────────────────────────────────────── */

/** La fecha de ahora en ISO (las columnas `datetime` se guardan así en todos los motores). */
export const momento = (): string => new Date().toISOString();

/** Azar url-safe en hexadecimal (la parte aleatoria de los ids). */
function azar(bytes: number): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Bytes → base64url sin relleno (el cursor opaco). */
function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** base64url → bytes (el cursor opaco). */
function unb64url(texto: string): Uint8Array {
  const b64 = texto.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(texto.length / 4) * 4, "=");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Fecha ISO de lo que devuelve el motor (texto o Date); vacía si no hay fecha. */
export function fechaDe(v: unknown): string {
  if (v == null) return "";
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

/** Una lista de textos (columna json) tal como la devuelve el motor. */
export function listaDe(v: unknown): string[] | null {
  if (Array.isArray(v)) return v.map((o) => String(o));
  if (typeof v === "string" && v.trim().startsWith("[")) {
    try {
      const p: unknown = JSON.parse(v);
      return Array.isArray(p) ? p.map((o) => String(o)) : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Los datos (columna json) tal como los devuelve el motor: un objeto plano o `null`. */
export function datosDe(v: unknown): Record<string, unknown> | null {
  if (v == null) return null;
  if (typeof v === "string") {
    try {
      const p: unknown = JSON.parse(v);
      return datosDe(p);
    } catch {
      return null;
    }
  }
  if (typeof v !== "object" || Array.isArray(v)) return null;
  return Object.fromEntries(Object.entries(v));
}

/** La prioridad de un aviso (la del motor, o `normal` si no es una de las conocidas). */
export function prioridadDe(v: unknown): PrioridadAviso {
  const s = String(v ?? "normal");
  return PRIORIDADES_AVISO.find((p) => p === s) ?? "normal";
}

/** El origen de un aviso (el del motor, o `sistema` si no es uno de los conocidos). */
export function origenDe(v: unknown): OrigenAviso {
  const s = String(v ?? "sistema");
  return ORIGENES_AVISO.find((o) => o === s) ?? "sistema";
}

/** Cursor opaco: el id del último aviso de la página, en base64url. */
export function cursorDe(id: string): string {
  return b64url(new TextEncoder().encode(id));
}

/** Id del cursor (el último aviso de la página anterior). Un cursor que no es del plugin es un 400. */
export function idDeCursor(cursor: string): string {
  let id = "";
  try {
    id = new TextDecoder().decode(unb64url(cursor));
  } catch {
    throw new ValidationError("cursor inválido");
  }
  if (!/^[0-9A-Za-z_-]{8,64}$/.test(id)) throw new ValidationError("cursor inválido");
  return id;
}

/** Secuencia del proceso: dos avisos del mismo milisegundo siguen en orden de creación. */
let secuenciaAviso = 0;

/** Id del aviso: ordenable por llegada (el reloj en base 36 + la secuencia del proceso + azar). */
export function idAviso(): string {
  secuenciaAviso = (secuenciaAviso + 1) % 36 ** 5;
  return `${Date.now().toString(36).padStart(9, "0")}${secuenciaAviso.toString(36).padStart(5, "0")}${azar(2)}`;
}

/** Id ordenable por llegada (base 36 del reloj + azar): el historial se ordena por id sin empates. */
export function idOrdenable(): string {
  return `${Date.now().toString(36).padStart(9, "0")}${azar(3)}`;
}

/** La fila plana de un aviso, con las fechas en ISO y los datos ya parseados. */
export function avisoDe(f: Record<string, unknown>): Aviso {
  return {
    id: String(f["id"] ?? ""),
    iusuario: String(f["iusuario"] ?? ""),
    iempresa: f["iempresa"] == null ? null : String(f["iempresa"]),
    iapp: f["iapp"] == null ? null : String(f["iapp"]),
    tipo: String(f["tipo"] ?? "info"),
    titulo: String(f["titulo"] ?? ""),
    cuerpo: f["cuerpo"] == null ? null : String(f["cuerpo"]),
    enlace: f["enlace"] == null ? null : String(f["enlace"]),
    icono: f["icono"] == null ? null : String(f["icono"]),
    prioridad: prioridadDe(f["prioridad"]),
    leida_en: f["leida_en"] == null ? null : fechaDe(f["leida_en"]) || null,
    creada_en: fechaDe(f["creada_en"]),
    origen: origenDe(f["origen"]),
    datos: datosDe(f["datos"] ?? null),
  };
}

/** La fila plana de una notificación (el aviso para todos o el propio). */
export function notificacionDe(f: Record<string, unknown>): Notificacion {
  return {
    id: String(f["id"] ?? ""),
    iusuario: String(f["iusuario"] ?? ""),
    iactor: f["iactor"] == null ? null : String(f["iactor"]),
    actor: f["actor"] == null ? null : String(f["actor"]),
    titulo: String(f["titulo"] ?? ""),
    texto: f["texto"] == null ? null : String(f["texto"]),
    tipo: String(f["tipo"] ?? "info"),
    enlace: f["enlace"] == null ? null : String(f["enlace"]),
    tdespacio: f["tdespacio"] == null ? null : String(f["tdespacio"]),
    iref: f["iref"] == null ? null : String(f["iref"]),
    leida: f["leida"] == null ? null : fechaDe(f["leida"]) || null,
    fhcre: fechaDe(f["fhcre"]),
  };
}

/** La fila plana de una suscripción de push. */
export function suscripcionDe(f: Record<string, unknown>): SuscripcionPush {
  const claves = f["claves"];
  return {
    id: String(f["id"] ?? ""),
    iusuario: String(f["iusuario"] ?? ""),
    fhcre: fechaDe(f["fhcre"]),
    canal: String(f["canal"] ?? "webpush") === "fcm" ? "fcm" : "webpush",
    endpoint: String(f["endpoint"] ?? ""),
    claves: claves && typeof claves === "object" ? Object.fromEntries(Object.entries(claves).map(([k, v]) => [k, String(v)])) : null,
    agente: f["agente"] == null ? null : String(f["agente"]),
    activa: f["activa"] !== false,
  };
}

/** La fila plana de una preferencia. */
export function preferenciaDeFila(f: Record<string, unknown>): PreferenciaAviso {
  return {
    id: f["id"] == null ? null : String(f["id"]),
    iusuario: String(f["iusuario"] ?? ""),
    iempresa: f["iempresa"] == null ? null : String(f["iempresa"]),
    canal: String(f["canal"] ?? ""),
    origenes: listaDe(f["origenes"]),
    bactivo: f["bactivo"] !== false,
    fhcre: fechaDe(f["fhcre"]) || null,
    fhmod: fechaDe(f["fhmod"]) || null,
  };
}

/** El usuario de la sesión (el destinatario de la bandeja, de `leer` y de las suscripciones). */
export function usuarioDeNotificaciones(sesion: SessionInfo | null | undefined): string {
  const u = sesion?.id ? String(sesion.id) : "";
  if (!u) throw new ValidationError("Las notificaciones requieren iniciar sesión");
  return u;
}

/** La configuración del plugin (los canales, las preferencias por defecto y los límites). */
export function cfgDeNotificaciones(ctx: ContextoNotificaciones): ContextoNotificaciones["cfg"] {
  return ctx.cfg;
}

/**
 * ¿La preferencia de ese canal deja pasar ese origen? Sin fila: sí (lo configurado manda).
 * Con la fila: si el canal está apagado, no; si tiene lista de orígenes, sólo los de la lista.
 */
export function permiteCanal(preferencias: readonly PreferenciaAviso[], canal: string, origen: string): boolean {
  const p = preferencias.find((x) => x.canal === canal);
  if (!p) return true;
  if (!p.bactivo) return false;
  if (p.origenes && p.origenes.length) return p.origenes.includes(origen);
  return true;
}

/** La preferencia del `cfg` (la configuración actual de la app) para ese canal. */
export function porDefecto(ctx: ContextoNotificaciones, usuario: string, iempresa: string | null, canal: string): PreferenciaAviso {
  const d = cfgDeNotificaciones(ctx).preferencias[canal];
  return {
    id: null,
    iusuario: usuario,
    iempresa,
    canal,
    origenes: d?.origenes ? [...d.origenes] : null,
    bactivo: d?.bactivo ?? true,
    fhcre: null,
    fhmod: null,
  };
}

/* ── El aviso para todos y el push ─────────────────────────────────────────────────────── */

/** sha256 en hex (id estable de una suscripción a partir de su endpoint). */
async function hashHex(texto: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Suscripciones activas de unos usuarios (`*` = todas). */
export async function activasDe(ctx: ContextoNotificaciones, usuarios: string[]): Promise<SuscripcionPush[]> {
  const where: Record<string, unknown> = { activa: true };
  if (!usuarios.includes(TODOS)) where["iusuario"] = usuarios;
  const filas = await ctx.controllers.suscripciones.query({ where });
  return filas.map((f) => suscripcionDe(f));
}

/** Push fuera de la app (si el consumidor dio `services.enviarPush`). Nunca rompe la creación de la notificación. */
async function empujar(ctx: ContextoNotificaciones, creadas: Notificacion[]): Promise<void> {
  const enviar = ctx.servicios.enviarPush;
  if (typeof enviar !== "function" || !creadas.length) return;
  for (const n of creadas) {
    for (const s of await activasDe(ctx, [n.iusuario])) {
      try {
        if ((await enviar(s, n)) === "caducada") await ctx.controllers.suscripciones.put({ id: s.id, activa: false });
      } catch {
        // un dispositivo caído no frena a los demás
      }
    }
  }
}

/** Crea una notificación por destinatario, avisa al consumidor (`alNotificar`) y empuja el push (`enviarPush`). */
export async function notificar(ctx: ContextoNotificaciones, input: NotificarInput): Promise<Notificacion[]> {
  const c = ctx.controllers.notificaciones;
  const fhcre = momento();
  const creadas: Notificacion[] = [];
  for (const iusuario of [...new Set(input.destinatarios)]) {
    // Nadie se notifica a sí mismo de lo que hizo (como en las redes sociales).
    if (input.iactor && iusuario === input.iactor) continue;
    const n: Notificacion = { id: azar(9), iusuario, iactor: input.iactor ?? null, actor: input.actor ?? null, titulo: input.titulo, texto: input.texto ?? null, tipo: input.tipo ?? "info", enlace: input.enlace ?? null, tdespacio: input.tdespacio ?? null, iref: input.iref ?? null, leida: null, fhcre };
    await c.post({ ...n });
    creadas.push(n);
  }
  const al = ctx.servicios.alNotificar;
  if (typeof al === "function" && creadas.length) await al(creadas);
  await empujar(ctx, creadas);
  return creadas;
}

/** Las lecturas del usuario de las notificaciones para todos (`*`), con su fecha. */
async function lecturasDe(ctx: ContextoNotificaciones, usuario: string): Promise<Map<string, string>> {
  const leidas = await ctx.controllers.lecturas.query({ where: { iusuario: usuario } });
  return new Map(leidas.map((l) => [String(l["inotificacion"]), String(l["fhcre"])]));
}

/** Las últimas `limite` del usuario (propias y para todos), con `leida` resuelta para él, y el contador. */
export async function bandeja(ctx: ContextoNotificaciones, usuario: string, limite = 50): Promise<Bandeja> {
  const todas = await ctx.controllers.notificaciones.query({ where: { iusuario: [usuario, TODOS] }, orderBy: ["-fhcre"], pageSize: Math.min(Math.max(limite, 1), 200) });
  const leidas = await lecturasDe(ctx, usuario);
  // Lo de `*` que hizo el propio usuario no se le muestra (él publicó la noticia).
  const items = todas.filter((n) => !(String(n["iusuario"]) === TODOS && n["iactor"] === usuario)).map((n) => (String(n["iusuario"]) === TODOS ? { ...n, leida: leidas.get(String(n["id"])) ?? null } : n));
  return { items: items.map((n) => notificacionDe(n)), noLeidas: await noLeidas(ctx, usuario, leidas) };
}

/** Cuántas no ha leído el usuario (propias sin `leida` + para todos sin lectura suya, salvo las que él originó). */
export async function noLeidas(ctx: ContextoNotificaciones, usuario: string, leidas?: Map<string, string>): Promise<number> {
  const propias = await ctx.controllers.notificaciones.query({ where: { iusuario: usuario, leida: null }, select: ["id"] });
  const general = await ctx.controllers.notificaciones.query({ where: { iusuario: TODOS }, select: ["id", "iactor"] });
  const mias = leidas ?? await lecturasDe(ctx, usuario);
  return propias.length + general.filter((g) => g["iactor"] !== usuario && !mias.has(String(g["id"]))).length;
}

/** Marca leídas unas (`ids`) o todas del usuario. Solo toca las suyas y las de todos. */
export async function leer(ctx: ContextoNotificaciones, usuario: string, input: LeerInput): Promise<Marcadas> {
  if (!input.todas && !input.ids?.length) throw new ValidationError("Indica `ids` o `todas: true`");
  const c = ctx.controllers.notificaciones;
  const lecturas = ctx.controllers.lecturas;
  const where: Record<string, unknown> = { iusuario: [usuario, TODOS] };
  if (!input.todas) where["id"] = input.ids;
  const candidatas = await c.query({ where });
  const ya = await lecturasDe(ctx, usuario);
  const ahora = momento();
  let marcadas = 0;
  for (const n of candidatas) {
    const id = String(n["id"]);
    if (String(n["iusuario"]) === TODOS) {
      if (ya.has(id) || n["iactor"] === usuario) continue;
      await lecturas.post({ inotificacion: id, iusuario: usuario, fhcre: ahora });
      marcadas++;
    } else if (!n["leida"]) {
      await c.put({ id, leida: ahora });
      marcadas++;
    }
  }
  return { marcadas };
}

/** Alta (o reactivación) de la suscripción de push de un dispositivo. El id es el hash del endpoint: sin duplicados. */
export async function suscribir(ctx: ContextoNotificaciones, usuario: string, input: SuscribirInput): Promise<SuscripcionPush> {
  const c = ctx.controllers.suscripciones;
  const id = (await hashHex(input.endpoint)).slice(0, 64);
  const s: SuscripcionPush = { id, iusuario: usuario, canal: input.canal, endpoint: input.endpoint, claves: input.claves ?? null, agente: input.agente ?? null, activa: true, fhcre: momento() };
  const previa = await c.get({ id });
  if (previa) await c.put({ ...s });
  else await c.post({ ...s });
  return s;
}

/** Baja de la suscripción de ese endpoint (solo si es del usuario). */
export async function desuscribir(ctx: ContextoNotificaciones, usuario: string, endpoint: string): Promise<Bajas> {
  const c = ctx.controllers.suscripciones;
  const bajas = await c.query({ where: { iusuario: usuario, endpoint, activa: true } });
  for (const f of bajas) await c.put({ id: String(f["id"]), activa: false });
  return { bajas: bajas.length };
}

/* ── LA CAMPANA: avisos por usuario ────────────────────────────────────────────────────── */

/** La campana del usuario: sus avisos, los más recientes primero, paginados por cursor. */
export async function listarAvisos(ctx: ContextoNotificaciones, usuario: string, filtro: FiltroAvisos = {}): Promise<PaginaAvisos> {
  const cfg = cfgDeNotificaciones(ctx);
  const limite = Math.min(Math.max(Math.trunc(filtro.limite ?? cfg.limite) || cfg.limite, 1), 200);
  const where: Record<string, unknown> = { iusuario: usuario };
  if (filtro.noLeidas) where["leida_en"] = null;
  if (filtro.origen) where["origen"] = filtro.origen;
  if (filtro.tipo) where["tipo"] = filtro.tipo;
  if (filtro.iempresa) where["iempresa"] = filtro.iempresa;
  if (filtro.cursor) where["id"] = { lt: idDeCursor(filtro.cursor) };
  const page = await ctx.controllers.avisos.query({ where, orderBy: ["-id"], page: 1, pageSize: limite + 1 });
  const items = page.slice(0, limite).map((f) => avisoDe(f));
  const hayMas = page.length > limite;
  const ultimo = items[items.length - 1];
  return { items, cursor: hayMas && ultimo ? cursorDe(ultimo.id) : null, hayMas, noLeidas: await contadorAvisos(ctx, usuario, filtro) };
}

/** Cuántas no ha leído el usuario (las suyas; de la empresa si se filtra). */
export async function contadorAvisos(ctx: ContextoNotificaciones, usuario: string, filtro: FiltroAvisos = {}): Promise<number> {
  const where: Record<string, unknown> = { iusuario: usuario, leida_en: null };
  if (filtro.iempresa) where["iempresa"] = filtro.iempresa;
  const avisos = await ctx.controllers.avisos.query({ where, select: ["id"], page: 1, pageSize: 2000 });
  return avisos.length;
}

/** Marca leídos unos avisos del usuario (sólo los suyos). */
export async function leerAvisos(ctx: ContextoNotificaciones, usuario: string, ids: string[]): Promise<Marcadas> {
  if (!ids.length) return { marcadas: 0 };
  const c = ctx.controllers.avisos;
  const ahora = momento();
  const avisos = await c.query({ where: { iusuario: usuario, id: ids }, select: ["id", "leida_en"], page: 1, pageSize: ids.length });
  let marcadas = 0;
  for (const f of avisos) {
    if (f["leida_en"] != null) continue;
    await c.put({ id: String(f["id"]), leida_en: ahora });
    marcadas++;
  }
  return { marcadas };
}

/** Marca leídos todos los avisos no leídos del usuario. */
export async function leerTodasAvisos(ctx: ContextoNotificaciones, usuario: string): Promise<Marcadas> {
  const c = ctx.controllers.avisos;
  const ahora = momento();
  const avisos = await c.query({ where: { iusuario: usuario, leida_en: null }, select: ["id"] });
  for (const f of avisos) await c.put({ id: String(f["id"]), leida_en: ahora });
  return { marcadas: avisos.length };
}

/** Lo que recibe quien se conecta: cuántas no leídas tiene y las que se perdió mientras no estaba. */
export async function resumenAvisos(ctx: ContextoNotificaciones, usuario: string, limite?: number): Promise<ResumenAvisos> {
  const cfg = cfgDeNotificaciones(ctx);
  const max = Math.min(Math.max(Math.trunc(limite ?? cfg.perdidas) || cfg.perdidas, 1), 200);
  const perdidas = await ctx.controllers.avisos.query({ where: { iusuario: usuario, leida_en: null }, orderBy: ["-id"], page: 1, pageSize: max });
  return { noLeidas: await contadorAvisos(ctx, usuario), perdidas: perdidas.map((f) => avisoDe(f)) };
}

/** La preferencia efectiva de un canal: la guardada (de la empresa o global) o, si no hay, la del `cfg`. */
async function preferenciaDe(ctx: ContextoNotificaciones, usuario: string, canal: string, iempresa: string | null = null): Promise<PreferenciaAviso> {
  const propias = await ctx.controllers.preferencias.query({ where: { iusuario: usuario, canal, iempresa }, page: 1, pageSize: 5 });
  const propia = propias[0] ? preferenciaDeFila(propias[0]) : undefined;
  if (propia) return propia;
  if (iempresa) {
    const globales = await ctx.controllers.preferencias.query({ where: { iusuario: usuario, canal, iempresa: null }, page: 1, pageSize: 5 });
    const global = globales[0] ? preferenciaDeFila(globales[0]) : undefined;
    if (global) return global;
  }
  return porDefecto(ctx, usuario, iempresa, canal);
}

/** Las preferencias efectivas del usuario: lo guardado (de su empresa o global) manda sobre lo configurado. */
export async function preferenciasAviso(ctx: ContextoNotificaciones, usuario: string, iempresa: string | null = null): Promise<PreferenciasAviso> {
  const cfg = cfgDeNotificaciones(ctx);
  const guardadas = (await ctx.controllers.preferencias.query({ where: { iusuario: usuario }, page: 1, pageSize: 200 })).map((f) => preferenciaDeFila(f));
  const porCanal = new Map<string, PreferenciaAviso>();
  for (const p of guardadas) {
    const previa = porCanal.get(p.canal);
    // la de la empresa manda sobre la global
    if (!previa || (previa.iempresa === null && p.iempresa !== null)) porCanal.set(p.canal, p);
  }
  const canales = [...new Set([...cfg.canales, ...porCanal.keys()])];
  const items = canales.map((canal) => porCanal.get(canal) ?? porDefecto(ctx, usuario, iempresa, canal));
  return { items, canales: cfg.canales };
}

/** Guarda (o cambia) la preferencia de un canal del usuario. */
export async function guardarPreferenciaAviso(ctx: ContextoNotificaciones, usuario: string, canal: string, input: PreferenciaInput, iempresa: string | null = null): Promise<PreferenciaAviso> {
  const cfg = cfgDeNotificaciones(ctx);
  const conocido = cfg.canales.includes(canal) || CANALES_AVISO.some((c) => c === canal);
  if (!conocido) throw new ValidationError(`El canal "${canal}" no está configurado`);
  const c = ctx.controllers.preferencias;
  const previas = await c.query({ where: { iusuario: usuario, canal, iempresa }, page: 1, pageSize: 5 });
  const previa = previas[0] ? preferenciaDeFila(previas[0]) : undefined;
  const ahora = momento();
  const guardada: PreferenciaAviso = {
    id: previa?.id ?? idOrdenable(),
    iusuario: usuario,
    iempresa,
    canal,
    origenes: input.origenes !== undefined ? input.origenes : previa?.origenes ?? null,
    bactivo: input.bactivo ?? previa?.bactivo ?? true,
    fhcre: previa?.fhcre ?? ahora,
    fhmod: ahora,
  };
  const datos = { ...guardada };
  if (previa) await c.put(datos);
  else await c.post(datos);
  return guardada;
}

/** Borra la preferencia de un canal del usuario (vuelve a lo configurado). */
export async function borrarPreferenciaAviso(ctx: ContextoNotificaciones, usuario: string, canal: string): Promise<Borradas> {
  const c = ctx.controllers.preferencias;
  const prefs = await c.query({ where: { iusuario: usuario, canal }, select: ["id"], page: 1, pageSize: 50 });
  for (const f of prefs) await c.delete({ id: String(f["id"]) });
  return { borradas: prefs.length };
}

/** Crea un aviso para un usuario (lo llaman los servicios internos) y lo avisa en vivo. */
export async function crearAviso(ctx: ContextoNotificaciones, input: CrearAvisoInput): Promise<Aviso> {
  const c = ctx.controllers.avisos;
  const aviso: Aviso = {
    id: idAviso(),
    iusuario: input.iusuario,
    iempresa: input.iempresa ?? null,
    iapp: input.iapp ?? null,
    tipo: input.tipo ?? "info",
    titulo: input.titulo,
    cuerpo: input.cuerpo ?? null,
    enlace: input.enlace ?? null,
    icono: input.icono ?? null,
    prioridad: input.prioridad ?? "normal",
    leida_en: null,
    creada_en: momento(),
    origen: input.origen ?? "sistema",
    datos: input.datos ?? null,
  };
  await c.post({ ...aviso });
  await avisarEnVivo(ctx, aviso);
  return aviso;
}

/**
 * Avisa al consumidor del aviso nuevo (el evento WS «notificacion»). Si el usuario silenció ese
 * origen en la campana, no se avisa en vivo: el aviso queda guardado y lo ve al entrar.
 */
export async function avisarEnVivo(ctx: ContextoNotificaciones, aviso: Aviso): Promise<void> {
  const pref = await preferenciaDe(ctx, aviso.iusuario, "inapp", aviso.iempresa);
  if (!permiteCanal([pref], "inapp", aviso.origen)) return;
  if (typeof ctx.servicios.alAviso === "function") {
    await ctx.servicios.alAviso(aviso);
    return;
  }
  const sala = ctx.servicios.sala;
  if (sala && typeof sala.publicar === "function") {
    sala.publicar({ tipo: "notificacion", para: [aviso.iusuario], datos: { evento: "nueva", aviso } });
  }
}
