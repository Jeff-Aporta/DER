/**
 * Plugin de notificaciones (server): el transversal con las particularidades del servidor.
 *
 * - El destinatario de la bandeja, de `leer` y de las suscripciones es la sesión (`ctx.session.id`).
 * - `*` = para todos: una sola fila, y la lectura se guarda por usuario en `notificaciones_lecturas`.
 * - Crear (`notificar`) queda tras la puerta `permissions` del consumidor (la ruta es `protected`).
 * - Tiempo real dentro de la app: `services.alNotificar(filas)` tras crear (SSE, WebSocket…).
 * - Push fuera de la app: `services.enviarPush(suscripcion, notificacion)` por cada suscripción activa del
 *   destinatario (las de `*` van a todas). El consumidor implementa el envío: Web Push con VAPID en el navegador,
 *   FCM (Capacitor) en Android. Si responde «caducada», la suscripción se desactiva. Sin el servicio, no se envía nada.
 * - Para APIs con rutas propias (sin las puertas del registro), `crearNotificaciones()` devuelve el plugin con los
 *   verbos como métodos: `notificar`, `bandeja`, `leer`, `noLeidas`, `suscribir`, `desuscribir`, `suscripciones`.
 *   Las tablas se crean (y se les suman columnas nuevas) con `router.seed()` o `plugin.seed()`.
 *
 * LA CAMPANA (lo nuevo, sin romper lo de arriba): avisos POR USUARIO en `notificaciones_avisos` y sus preferencias
 * en `notificaciones_preferencias`.
 * - `avisos(usuario, filtro?)`: los avisos del usuario, los más recientes primero, paginados por cursor opaco.
 * - `contadorAvisos(usuario)`: cuántas no ha leído (la cuenta de la campana).
 * - `leerAvisos(usuario, ids)` / `leerTodasAvisos(usuario)`: marcar leídos (sólo los suyos).
 * - `crearAviso(input)`: los crean los servicios internos (tiquetes, pagos, errores, mensajes…); guarda siempre,
 *   vaya o no el usuario conectado.
 * - `resumenAvisos(usuario)`: lo que recibe quien se conecta: el conteo y las perdidas.
 * - `preferencias(usuario)` / `guardarPreferencia` / `borrarPreferencia`: la configuración del usuario por canal.
 * - En vivo: `services.alAviso(aviso)` (o `services.sala.publicar({tipo:"notificacion", …})` si no das `alAviso`).
 *   Si el usuario silenció ese origen en la campana, no se avisa en vivo (el aviso queda guardado).
 *
 * ```ts
 * const notif = crearNotificaciones({ db, services: { alNotificar: (filas) => emitir(filas), enviarPush } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [notif] });
 * await notif.notificar({ destinatarios: ["*"], titulo: "Hay una noticia nueva", iactor: "u7", actor: "Ana" });
 * await notif.crearAviso({ iusuario: "ana", titulo: "Tu pago quedó aprobado", origen: "pago", enlace: "/pagos/7?s=aprobado" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import type { z } from "zod";
import { Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { b64urlDecode, b64urlEncode, randomId } from "@Jeff-Aporta/DER/src/03-plugins/common/crypto.ts";
import { ahora, idNuevo } from "@Jeff-Aporta/DER/src/03-plugins/common/tablas.ts";
import { notificacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";
import { type Aviso, type Bandeja, type CanalAviso, type CfgNotificaciones, type CrearAvisoInput, type EnviarPush, type FiltroAvisos, type LeerInput, type Notificacion, type NotificarInput, type PaginaAvisos, type PreferenciaAviso, type PreferenciaInput, type PreferenciasAviso, type ResumenAvisos, type SalaAvisos, type SuscribirInput, type SuscripcionPush, type VerbosAvisos, type VerbosNotificaciones, CANALES_AVISO, ZCfgNotificaciones, ZCrearAviso, ZDesuscribir, ZLeer, ZLeerAvisos, ZNotificar, ZPreferenciaAviso, ZSuscribir, TODOS, permiteCanal } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";

/** Valida con un Zod y lanza 400 con el detalle. */
function validado<T>(zod: z.ZodType<T>, v: unknown): T {
  const r = zod.safeParse(v);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

const fila = (p: unknown): Record<string, unknown> => (p && typeof p === "object" && "toJSON" in p && typeof (p as { toJSON: unknown }).toJSON === "function" ? (p as { toJSON(): Record<string, unknown> }).toJSON() : (p as Record<string, unknown>));

const usuarioDe = (ctx: ServerCtx): string => {
  const u = ctx.session?.id ? String(ctx.session.id) : "";
  if (!u) throw new ValidationError("Las notificaciones requieren iniciar sesión");
  return u;
};

const ctrl = (plugin: ServerPlugin, nombre: string) => plugin.controllers[nombre]!;

/** sha256 en hex (id estable de una suscripción a partir de su endpoint). */
async function hashHex(texto: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Suscripciones activas de unos usuarios (`*` = todas). */
async function activasDe(plugin: ServerPlugin, usuarios: string[]): Promise<SuscripcionPush[]> {
  const where: Record<string, unknown> = { activa: true };
  if (!usuarios.includes(TODOS)) where["iusuario"] = usuarios;
  return (await ctrl(plugin, "suscripciones").query({ where } as never)).map(fila) as SuscripcionPush[];
}

/** Push fuera de la app (si el consumidor dio `services.enviarPush`). Nunca rompe la creación de la notificación. */
async function empujar(plugin: ServerPlugin, creadas: Notificacion[]): Promise<void> {
  const enviar = plugin.services?.["enviarPush"] as EnviarPush | undefined;
  if (typeof enviar !== "function" || !creadas.length) return;
  for (const n of creadas) {
    for (const s of await activasDe(plugin, [n.iusuario])) {
      try {
        if ((await enviar(s, n)) === "caducada") await ctrl(plugin, "suscripciones").put(ctrl(plugin, "suscripciones").pojo({ id: s.id, activa: false }));
      } catch { /* un dispositivo caído no frena a los demás */ }
    }
  }
}

/** Crea una notificación por destinatario, avisa al consumidor (`alNotificar`) y empuja el push (`enviarPush`). */
async function notificar(plugin: ServerPlugin, input: NotificarInput): Promise<Notificacion[]> {
  const d = validado<NotificarInput>(ZNotificar, input);
  const c = ctrl(plugin, "notificaciones");
  const fhcre = new Date().toISOString();
  const creadas: Notificacion[] = [];
  for (const iusuario of [...new Set(d.destinatarios)]) {
    // Nadie se notifica a sí mismo de lo que hizo (como en las redes sociales).
    if (d.iactor && iusuario === d.iactor) continue;
    const n: Notificacion = { id: randomId(12), iusuario, iactor: d.iactor ?? null, actor: d.actor ?? null, titulo: d.titulo, texto: d.texto ?? null, tipo: d.tipo ?? "info", enlace: d.enlace ?? null, tdespacio: d.tdespacio ?? null, iref: d.iref ?? null, leida: null, fhcre };
    await c.post(c.pojo(n));
    creadas.push(n);
  }
  const al = plugin.services?.["alNotificar"];
  if (typeof al === "function" && creadas.length) await (al as (f: Notificacion[]) => unknown)(creadas);
  await empujar(plugin, creadas);
  return creadas;
}

async function lecturasDe(plugin: ServerPlugin, usuario: string): Promise<Map<string, string>> {
  const filas = (await ctrl(plugin, "lecturas").query({ where: { iusuario: usuario } } as never)).map(fila) as { inotificacion: string; fhcre: string }[];
  return new Map(filas.map((l) => [l.inotificacion, l.fhcre]));
}

/** Las últimas `limite` del usuario (propias y para todos), con `leida` resuelta para él, y el contador. */
async function bandeja(plugin: ServerPlugin, usuario: string, limite = 50): Promise<Bandeja> {
  const todas = (await ctrl(plugin, "notificaciones").query({ where: { iusuario: [usuario, TODOS] }, orderBy: ["-fhcre"], pageSize: Math.min(Math.max(limite, 1), 200) } as never)).map(fila) as Notificacion[];
  const leidas = await lecturasDe(plugin, usuario);
  // Lo de `*` que hizo el propio usuario no se le muestra (él publicó la noticia).
  const items = todas.filter((n) => !(n.iusuario === TODOS && n.iactor === usuario)).map((n) => (n.iusuario === TODOS ? { ...n, leida: leidas.get(n.id) ?? null } : n));
  return { items, noLeidas: await noLeidas(plugin, usuario, leidas) };
}

/** Cuántas no ha leído el usuario (propias sin `leida` + para todos sin lectura suya, salvo las que él originó). */
async function noLeidas(plugin: ServerPlugin, usuario: string, leidas?: Map<string, string>): Promise<number> {
  const c = ctrl(plugin, "notificaciones");
  const propias = await c.query({ where: { iusuario: usuario, leida: null }, select: ["id"] } as never);
  const general = (await c.query({ where: { iusuario: TODOS }, select: ["id", "iactor"] } as never)).map(fila) as { id: string; iactor: string | null }[];
  const mias = leidas ?? await lecturasDe(plugin, usuario);
  return propias.length + general.filter((g) => g.iactor !== usuario && !mias.has(g.id)).length;
}

/** Marca leídas unas (`ids`) o todas las del usuario. Solo toca las suyas y las de todos. */
async function leer(plugin: ServerPlugin, usuario: string, input: LeerInput): Promise<{ marcadas: number }> {
  const d = validado<LeerInput>(ZLeer, input ?? {});
  if (!d.todas && !d.ids?.length) throw new ValidationError("Indica `ids` o `todas: true`");
  const c = ctrl(plugin, "notificaciones");
  const lecturas = ctrl(plugin, "lecturas");
  const where: Record<string, unknown> = { iusuario: [usuario, TODOS] };
  if (!d.todas) where["id"] = d.ids;
  const candidatas = (await c.query({ where } as never)).map(fila) as Notificacion[];
  const ya = await lecturasDe(plugin, usuario);
  const ahora = new Date().toISOString();
  let marcadas = 0;
  for (const n of candidatas) {
    if (n.iusuario === TODOS) {
      if (ya.has(n.id) || n.iactor === usuario) continue;
      await lecturas.post(lecturas.pojo({ inotificacion: n.id, iusuario: usuario, fhcre: ahora }));
      marcadas++;
    } else if (!n.leida) {
      await c.put(c.pojo({ id: n.id, leida: ahora }));
      marcadas++;
    }
  }
  return { marcadas };
}

/** Alta (o reactivación) de la suscripción de push de un dispositivo. El id es el hash del endpoint: sin duplicados. */
async function suscribir(plugin: ServerPlugin, usuario: string, input: SuscribirInput): Promise<SuscripcionPush> {
  const d = validado<SuscribirInput>(ZSuscribir, input);
  const c = ctrl(plugin, "suscripciones");
  const id = (await hashHex(d.endpoint)).slice(0, 64);
  const s: SuscripcionPush = { id, iusuario: usuario, canal: d.canal, endpoint: d.endpoint, claves: d.claves ?? null, agente: d.agente ?? null, activa: true, fhcre: new Date().toISOString() };
  const previa = await c.get(c.pojo({ id }), { include: {} } as never);
  if (previa) await c.put(c.pojo(s));
  else await c.post(c.pojo(s));
  return s;
}

/** Baja de la suscripción de ese endpoint (solo si es del usuario). */
async function desuscribir(plugin: ServerPlugin, usuario: string, endpoint: string): Promise<{ bajas: number }> {
  const d = validado<{ endpoint: string }>(ZDesuscribir, { endpoint });
  const c = ctrl(plugin, "suscripciones");
  const filas = (await c.query({ where: { iusuario: usuario, endpoint: d.endpoint, activa: true } } as never)).map(fila) as SuscripcionPush[];
  for (const f of filas) await c.put(c.pojo({ id: f.id, activa: false }));
  return { bajas: filas.length };
}

/* ── LA CAMPANA: avisos por usuario ──────────────────────────────────────────────────── */

/** Config del plugin (la validó `createServer`): canales, preferencias por defecto y límites. */
function cfgDe(plugin: ServerPlugin): CfgNotificaciones {
  return (plugin.cfg ?? {}) as CfgNotificaciones;
}

/** Fecha ISO de lo que devuelve el motor (texto o Date); vacía si no hay fecha. */
function fechaDe(v: unknown): string {
  if (v == null) return "";
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

/** Una lista de textos (columna json) tal como la devuelve el motor. */
function listaDe(v: unknown): string[] | null {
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

/** Cursor opaco: el id del último aviso de la página, en base64url. */
function cursorDe(id: string): string {
  return b64urlEncode(new TextEncoder().encode(id));
}

/** Secuencia del proceso: dos avisos del mismo milisegundo siguen en orden de creación. */
let secuenciaAviso = 0;

/** Id del aviso: ordenable por llegada (el reloj en base 36 + la secuencia del proceso + azar). */
function idAviso(): string {
  secuenciaAviso = (secuenciaAviso + 1) % 36 ** 5;
  return `${Date.now().toString(36).padStart(9, "0")}${secuenciaAviso.toString(36).padStart(5, "0")}${randomId(4)}`;
}

/** Id del cursor (el último aviso de la página anterior). Un cursor que no es del plugin es un 400. */
function idDeCursor(cursor: string): string {
  let id = "";
  try {
    id = new TextDecoder().decode(b64urlDecode(cursor));
  } catch {
    throw new ValidationError("cursor inválido");
  }
  if (!/^[0-9A-Za-z_-]{8,64}$/.test(id)) throw new ValidationError("cursor inválido");
  return id;
}

/** La fila plana de un aviso, con las fechas en ISO y los datos ya parseados. */
function avisoDe(f: Record<string, unknown>): Aviso {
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
    prioridad: String(f["prioridad"] ?? "normal") as Aviso["prioridad"],
    leida_en: f["leida_en"] == null ? null : fechaDe(f["leida_en"]) || null,
    creada_en: fechaDe(f["creada_en"]),
    origen: String(f["origen"] ?? "sistema") as Aviso["origen"],
    datos: (f["datos"] ?? null) as Record<string, unknown> | null,
  };
}

/** La fila plana de una preferencia. */
function preferenciaDeFila(f: Record<string, unknown>): PreferenciaAviso {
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

/** La empresa activa: la que resuelve el consumidor (`services.contexto`) o la cabecera `X-Empresa`. */
async function empresaDe(plugin: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<string | null> {
  const svc = plugin.services?.["contexto"] as ((req: Request, sesion: SessionInfo | null) => Promise<{ iempresa?: string | null } | null> | null) | undefined;
  if (typeof svc === "function") {
    const r = await svc(i.request, ctx.session ?? null);
    const e = r?.iempresa ? String(r.iempresa).trim() : "";
    if (e) return e;
    return null;
  }
  const cab = (i.request.headers.get("x-empresa") ?? "").trim();
  return cab || null;
}

/** La campana del usuario: sus avisos, los más recientes primero, paginados por cursor. */
async function listarAvisos(plugin: ServerPlugin, usuario: string, filtro: FiltroAvisos = {}): Promise<PaginaAvisos> {
  const cfg = cfgDe(plugin);
  const limite = Math.min(Math.max(Math.trunc(filtro.limite ?? cfg.limite) || cfg.limite, 1), 200);
  const where: Record<string, unknown> = { iusuario: usuario };
  if (filtro.noLeidas) where["leida_en"] = null;
  if (filtro.origen) where["origen"] = filtro.origen;
  if (filtro.tipo) where["tipo"] = filtro.tipo;
  if (filtro.iempresa) where["iempresa"] = filtro.iempresa;
  if (filtro.cursor) where["id"] = { lt: idDeCursor(filtro.cursor) };
  const c = ctrl(plugin, "avisos");
  const page = (await c.query({ where, orderBy: ["-id"], page: 1, pageSize: limite + 1 } as never)).map(fila);
  const items = page.slice(0, limite).map((f) => avisoDe(f));
  const hayMas = page.length > limite;
  const ultimo = items[items.length - 1];
  return { items, cursor: hayMas && ultimo ? cursorDe(ultimo.id) : null, hayMas, noLeidas: await contadorAvisos(plugin, usuario, filtro) };
}

/** Cuántas no ha leído el usuario (las suyas; de la empresa si se filtra). */
async function contadorAvisos(plugin: ServerPlugin, usuario: string, filtro: FiltroAvisos = {}): Promise<number> {
  const where: Record<string, unknown> = { iusuario: usuario, leida_en: null };
  if (filtro.iempresa) where["iempresa"] = filtro.iempresa;
  const c = ctrl(plugin, "avisos");
  return (await c.query({ where, select: ["id"], page: 1, pageSize: 2000 } as never)).length;
}

/** Marca leídos unos avisos del usuario (sólo los suyos). */
async function leerAvisos(plugin: ServerPlugin, usuario: string, ids: string[]): Promise<{ marcadas: number }> {
  if (!ids.length) return { marcadas: 0 };
  const c = ctrl(plugin, "avisos");
  const momento = ahora();
  const filas = (await c.query({ where: { iusuario: usuario, id: ids }, select: ["id", "leida_en"], page: 1, pageSize: ids.length } as never)).map(fila);
  let marcadas = 0;
  for (const f of filas) {
    if (f["leida_en"] != null) continue;
    await c.put(c.pojo({ id: String(f["id"]), leida_en: momento }));
    marcadas++;
  }
  return { marcadas };
}

/** Marca leídos todos los avisos no leídos del usuario. */
async function leerTodasAvisos(plugin: ServerPlugin, usuario: string): Promise<{ marcadas: number }> {
  const c = ctrl(plugin, "avisos");
  const momento = ahora();
  const filas = (await c.query({ where: { iusuario: usuario, leida_en: null }, select: ["id"] } as never)).map(fila);
  for (const f of filas) await c.put(c.pojo({ id: String(f["id"]), leida_en: momento }));
  return { marcadas: filas.length };
}

/** Lo que recibe quien se conecta: cuántas no leídas tiene y las que se perdió mientras no estaba. */
async function resumenAvisos(plugin: ServerPlugin, usuario: string, limite?: number): Promise<ResumenAvisos> {
  const cfg = cfgDe(plugin);
  const max = Math.min(Math.max(Math.trunc(limite ?? cfg.perdidas) || cfg.perdidas, 1), 200);
  const c = ctrl(plugin, "avisos");
  const perdidas = (await c.query({ where: { iusuario: usuario, leida_en: null }, orderBy: ["-id"], page: 1, pageSize: max } as never)).map((f) => avisoDe(fila(f)));
  return { noLeidas: await contadorAvisos(plugin, usuario), perdidas };
}

/** La preferencia del `cfg` (la configuración actual de la app) para ese canal. */
function porDefecto(plugin: ServerPlugin, usuario: string, iempresa: string | null, canal: string): PreferenciaAviso {
  const d = cfgDe(plugin).preferencias[canal];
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

/** La preferencia efectiva de un canal: la guardada (de la empresa o global) o, si no hay, la del `cfg`. */
async function preferenciaDe(plugin: ServerPlugin, usuario: string, canal: string, iempresa: string | null = null): Promise<PreferenciaAviso> {
  const c = ctrl(plugin, "preferencias");
  const propia = (await c.query({ where: { iusuario: usuario, canal, iempresa }, page: 1, pageSize: 5 } as never)).map((f) => preferenciaDeFila(fila(f)))[0];
  if (propia) return propia;
  if (iempresa) {
    const global = (await c.query({ where: { iusuario: usuario, canal, iempresa: null }, page: 1, pageSize: 5 } as never)).map((f) => preferenciaDeFila(fila(f)))[0];
    if (global) return global;
  }
  return porDefecto(plugin, usuario, iempresa, canal);
}

/** Las preferencias efectivas del usuario: lo guardado (de su empresa o global) manda sobre lo configurado. */
async function preferenciasAviso(plugin: ServerPlugin, usuario: string, iempresa: string | null = null): Promise<PreferenciasAviso> {
  const cfg = cfgDe(plugin);
  const c = ctrl(plugin, "preferencias");
  const guardadas = (await c.query({ where: { iusuario: usuario }, page: 1, pageSize: 200 } as never)).map((f) => preferenciaDeFila(fila(f)));
  const porCanal = new Map<string, PreferenciaAviso>();
  for (const p of guardadas) {
    const previa = porCanal.get(p.canal);
    // la de la empresa manda sobre la global
    if (!previa || (previa.iempresa === null && p.iempresa !== null)) porCanal.set(p.canal, p);
  }
  const canales = [...new Set([...cfg.canales, ...porCanal.keys()])];
  const items = canales.map((canal) => porCanal.get(canal) ?? porDefecto(plugin, usuario, iempresa, canal));
  return { items, canales: cfg.canales };
}

/** Guarda (o cambia) la preferencia de un canal del usuario. */
async function guardarPreferenciaAviso(plugin: ServerPlugin, usuario: string, canal: string, input: PreferenciaInput, iempresa: string | null = null): Promise<PreferenciaAviso> {
  const d = validado<PreferenciaInput>(ZPreferenciaAviso, input);
  const cfg = cfgDe(plugin);
  if (!cfg.canales.includes(canal) && !CANALES_AVISO.includes(canal as CanalAviso)) {
    throw new ValidationError(`El canal "${canal}" no está configurado`);
  }
  const c = ctrl(plugin, "preferencias");
  const previa = (await c.query({ where: { iusuario: usuario, canal, iempresa }, page: 1, pageSize: 5 } as never)).map((f) => preferenciaDeFila(fila(f)))[0];
  const momento = ahora();
  const guardada: PreferenciaAviso = {
    id: previa?.id ?? idNuevo(),
    iusuario: usuario,
    iempresa,
    canal,
    origenes: d.origenes !== undefined ? d.origenes : previa?.origenes ?? null,
    bactivo: d.bactivo ?? previa?.bactivo ?? true,
    fhcre: previa?.fhcre ?? momento,
    fhmod: momento,
  };
  const pojo = c.pojo({ ...guardada });
  if (previa) await c.put(pojo);
  else await c.post(pojo);
  return guardada;
}

/** Borra la preferencia de un canal del usuario (vuelve a lo configurado). */
async function borrarPreferenciaAviso(plugin: ServerPlugin, usuario: string, canal: string): Promise<{ borradas: number }> {
  const c = ctrl(plugin, "preferencias");
  const filas = (await c.query({ where: { iusuario: usuario, canal }, select: ["id"], page: 1, pageSize: 50 } as never)).map(fila);
  for (const f of filas) await c.delete(c.pojo({ id: String(f["id"]) }));
  return { borradas: filas.length };
}

/** Crea un aviso para un usuario (lo llaman los servicios internos) y lo avisa en vivo. */
async function crearAviso(plugin: ServerPlugin, input: CrearAvisoInput): Promise<Aviso> {
  const d = validado<CrearAvisoInput>(ZCrearAviso, input);
  const c = ctrl(plugin, "avisos");
  const aviso: Aviso = {
    id: idAviso(),
    iusuario: d.iusuario,
    iempresa: d.iempresa ?? null,
    iapp: d.iapp ?? null,
    tipo: d.tipo ?? "info",
    titulo: d.titulo,
    cuerpo: d.cuerpo ?? null,
    enlace: d.enlace ?? null,
    icono: d.icono ?? null,
    prioridad: d.prioridad ?? "normal",
    leida_en: null,
    creada_en: ahora(),
    origen: d.origen ?? "sistema",
    datos: d.datos ?? null,
  };
  await c.post(c.pojo({ ...aviso }));
  await avisarEnVivo(plugin, aviso);
  return aviso;
}

/**
 * Avisa al consumidor del aviso nuevo (el evento WS «notificacion»). Si el usuario silenció ese
 * origen en la campana, no se avisa en vivo: el aviso queda guardado y lo ve al entrar.
 */
async function avisarEnVivo(plugin: ServerPlugin, aviso: Aviso): Promise<void> {
  const pref = await preferenciaDe(plugin, aviso.iusuario, "inapp", aviso.iempresa);
  if (!permiteCanal([pref], "inapp", aviso.origen)) return;
  const al = plugin.services?.["alAviso"];
  if (typeof al === "function") {
    await (al as (a: Aviso) => unknown)(aviso);
    return;
  }
  const sala = plugin.services?.["sala"] as SalaAvisos | undefined;
  if (sala && typeof sala.publicar === "function") {
    sala.publicar({ tipo: "notificacion", para: [aviso.iusuario], datos: { evento: "nueva", aviso } });
  }
}

/** JSON del server de notificaciones: `notificacionesPlugin` + handlers con la sesión + verbos de servidor. */
export const notificacionesServer: ServerPluginDef = Obj.insert(notificacionesPlugin, {
  /** La configuración: los canales de la app y sus preferencias por defecto (lo configurado manda si el usuario no guardó nada). */
  cfg: ZCfgNotificaciones,
  entities: {
    avisos: {
      indexes: [
        { columns: ["iusuario", "id"], name: "ix_com_avisos_usuario" },
        { columns: ["iusuario", "leida_en"], name: "ix_com_avisos_no_leidas" },
      ],
    },
    preferencias: {
      indexes: [{ columns: ["iusuario", "canal"], name: "ix_com_preferencias_canal" }],
    },
  },
  irregularPaths: {
    bandeja: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Bandeja> {
        return await bandeja(this, usuarioDe(ctx), Number(i.query.get("limite") ?? 50) || 50);
      },
    },
    leer: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ marcadas: number }> {
        return await leer(this, usuarioDe(ctx), i.body as LeerInput);
      },
    },
    notificar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Notificacion[]> {
        usuarioDe(ctx);
        return await notificar(this, i.body as NotificarInput);
      },
    },
    suscribir: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<SuscripcionPush> {
        return await suscribir(this, usuarioDe(ctx), i.body as SuscribirInput);
      },
    },
    desuscribir: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ bajas: number }> {
        return await desuscribir(this, usuarioDe(ctx), String((i.body as { endpoint?: unknown } | null)?.endpoint ?? ""));
      },
    },
    /* ── la campana (avisos por usuario) ── */
    avisos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PaginaAvisos> {
        const q = i.query;
        const filtro: FiltroAvisos = {
          cursor: q.get("cursor") ?? undefined,
          limite: Number(q.get("limite") ?? 0) || undefined,
          noLeidas: q.get("noLeidas") === "1" || q.get("noLeidas") === "true",
          origen: q.get("origen") ?? undefined,
          tipo: q.get("tipo") ?? undefined,
          iempresa: await empresaDe(this, i, ctx),
        };
        return await listarAvisos(this, usuarioDe(ctx), filtro);
      },
    },
    contadorAvisos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ noLeidas: number }> {
        return { noLeidas: await contadorAvisos(this, usuarioDe(ctx), { iempresa: await empresaDe(this, i, ctx) }) };
      },
    },
    resumenAvisos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ResumenAvisos> {
        return await resumenAvisos(this, usuarioDe(ctx), Number(i.query.get("limite") ?? 0) || undefined);
      },
    },
    leerAvisos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ marcadas: number }> {
        const d = validado<{ ids: string[] }>(ZLeerAvisos, i.body);
        return await leerAvisos(this, usuarioDe(ctx), d.ids);
      },
    },
    leerTodasAvisos: {
      async handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx): Promise<{ marcadas: number }> {
        return await leerTodasAvisos(this, usuarioDe(ctx));
      },
    },
    crearAviso: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Aviso> {
        usuarioDe(ctx);
        return await crearAviso(this, i.body as CrearAvisoInput);
      },
    },
    preferencias: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PreferenciasAviso> {
        return await preferenciasAviso(this, usuarioDe(ctx), await empresaDe(this, i, ctx));
      },
    },
    guardarPreferencia: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PreferenciaAviso> {
        const canal = String(i.params["canal"] ?? "").trim().toLowerCase();
        if (!canal) throw new ValidationError("Falta el canal");
        const d = validado<PreferenciaInput>(ZPreferenciaAviso, i.body);
        return await guardarPreferenciaAviso(this, usuarioDe(ctx), canal, d, await empresaDe(this, i, ctx));
      },
    },
    borrarPreferencia: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ borradas: number }> {
        const canal = String(i.params["canal"] ?? "").trim().toLowerCase();
        if (!canal) throw new ValidationError("Falta el canal");
        return await borrarPreferenciaAviso(this, usuarioDe(ctx), canal);
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP): sustituyen a los `ops` de cliente. */
  setup(this: ServerPlugin) {
    this["notificar"] = (input: NotificarInput) => notificar(this, input);
    this["bandeja"] = (usuario: string, limite?: number) => bandeja(this, usuario, limite);
    this["leer"] = (usuario: string, input: LeerInput) => leer(this, usuario, input);
    this["noLeidas"] = (usuario: string) => noLeidas(this, usuario);
    this["suscribir"] = (usuario: string, input: SuscribirInput) => suscribir(this, usuario, input);
    this["desuscribir"] = (usuario: string, endpoint: string) => desuscribir(this, usuario, endpoint);
    this["suscripciones"] = (usuario: string) => activasDe(this, [usuario]);
    /* la campana */
    this["crearAviso"] = (input: CrearAvisoInput) => crearAviso(this, input);
    this["avisos"] = (usuario: string, filtro?: FiltroAvisos) => listarAvisos(this, usuario, filtro);
    this["contadorAvisos"] = (usuario: string, filtro?: FiltroAvisos) => contadorAvisos(this, usuario, filtro);
    this["leerAvisos"] = (usuario: string, ids: string[]) => leerAvisos(this, usuario, ids);
    this["leerTodasAvisos"] = (usuario: string) => leerTodasAvisos(this, usuario);
    this["resumenAvisos"] = (usuario: string, limite?: number) => resumenAvisos(this, usuario, limite);
    this["preferencias"] = (usuario: string, iempresa?: string | null) => preferenciasAviso(this, usuario, iempresa ?? null);
    this["guardarPreferencia"] = (usuario: string, canal: string, input: PreferenciaInput, iempresa?: string | null) => guardarPreferenciaAviso(this, usuario, canal, input, iempresa ?? null);
    this["borrarPreferencia"] = (usuario: string, canal: string) => borrarPreferenciaAviso(this, usuario, canal);
  },
  /** Crea sus tablas y les suma las columnas nuevas (idempotente): sirve también sin router. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema({ keepExtra: true });
    }
  },
}) as ServerPluginDef;

/** `createServer(notificacionesServer, runtime)` con los verbos tipados (`services.alNotificar` y `enviarPush` opcionales). */
export function crearNotificaciones(runtime: ServerPluginRuntime): ServerPlugin & VerbosNotificaciones & VerbosAvisos {
  return createServer(notificacionesServer, runtime) as ServerPlugin & VerbosNotificaciones & VerbosAvisos;
}
