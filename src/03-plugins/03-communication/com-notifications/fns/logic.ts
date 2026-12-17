/**
 * lu/logic.ts (plugin de notificaciones) — la LÓGICA del plugin: el modelo tipo Facebook (el destinatario, los
 * actores agrupados, el verbo, el objeto, el enlace profundo, los estados vista/leída/archivada, el contador de no
 * leídas, las preferencias por tipo y canal, el silencio de un objeto, el digest, el tiempo real y la expiración).
 * Aquí no hay rutas ni verbos: sólo reglas. El `server.ts` cablea.
 *
 * - El destinatario de la bandeja, de `leer` y de las suscripciones es el usuario que se le pase (la sesión, en el
 *   cableado del server).
 * - `*` = para todos: una sola fila, y el estado (vista/leída/archivada) se guarda por usuario en `com_lecturas`.
 * - Los actores se agrupan: `actores` guarda los primeros y `resumen` los cuenta ("Ana y 3 más").
 * - El objeto (`tdespacio` + `iref`) es el `RefDespacio` del aviso; sin `enlace`, el enlace profundo se arma con él.
 * - Push fuera de la app: `services.enviarPush(suscripcion, notificacion)` por cada suscripción activa. El consumidor
 *   implementa el envío: Web Push con VAPID en el navegador, FCM (Capacitor) en Android. Si responde «caducada», la
 *   suscripción se desactiva. Sin el servicio, no se envía nada.
 * - En vivo: `services.alAviso(aviso)` (o `services.sala.publicar(...)` si no das `alAviso`): el evento WS
 *   «notificacion». Si el usuario silenció ese objeto, o apagó ese canal o ese tipo, no se avisa en vivo (el aviso
 *   queda guardado).
 * - Los controllers se los pasa el server (`NotificationsContext`): aquí no se sabe de base de datos ni de HTTP.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ACTORES_MAX, CANALES_AVISO, ORIGENES_AVISO, PRIORIDADES_AVISO, EVENTO_AVISO, LIMITE_BANDEJA_POR_DEFECTO, LIMITE_LISTAS_MAXIMO, TIPO_AVISO_POR_DEFECTO, TODOS } from "../schemas.ts";
import type { ActorAviso, Aviso, Bandeja, Bajas, Borradas, NotificationsContext, CrearAvisoInput, DigestAvisos, DigestGrupo, EstadoAvisoInput, EstadoUsuario, FiltroAvisos, LeerInput, Marcadas, Notification, NotificarInput, OrigenAviso, PaginaAvisos, PeriodoDigest, PreferenciaAviso, PreferenciaInput, PreferenciasAviso, PrioridadAviso, ResumenAvisos, SilencioAviso, SilencioInput, SuscribirInput, PushSubscription } from "../schemas.ts";

/* ── Utilidades puras del plugin ───────────────────────────────────────────────────────── */

/** La fecha de ahora en ISO (las columnas `datetime` se guardan así en todos los motores). */
function momento(): string { return new Date().toISOString(); }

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

/** Los datos (columna json) tal como los devuelve el motor: un objeto plano o `null`. */
function datosDe(v: unknown): Record<string, unknown> | null {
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

/** Los actores de una notificación (columna json): los que guardó quien la creó. */
function actoresDe(v: unknown): ActorAviso[] | null {
  const datos = datosDe(v);
  if (!datos) return null;
  const lista = Array.isArray(datos["actores"]) ? datos["actores"] : null;
  if (!lista) return null;
  const actores: ActorAviso[] = [];
  for (const o of lista) {
    if (!o || typeof o !== "object") continue;
    const iusuario = String((o as Record<string, unknown>)["iusuario"] ?? "");
    if (!iusuario) continue;
    actores.push({ iusuario, nombre: nombreDe(o, "nombre"), avatar: nombreDe(o, "avatar") });
  }
  return actores.length ? actores : null;
}

/** Un texto de un objeto plano (o `null` si no está). */
function nombreDe(o: object, clave: string): string | null {
  const v = (o as Record<string, unknown>)[clave];
  return v == null ? null : String(v);
}

/** El resumen de los actores agrupados ("Ana y 3 más"), como lo muestra la campana. */
export function resumenDeActores(actores: ActorAviso[] | null): string | null {
  if (!actores || !actores.length) return null;
  const primero = actores[0];
  const nombre = primero?.nombre ?? primero?.iusuario ?? "";
  if (actores.length === 1) return nombre;
  return `${nombre} y ${actores.length - 1} más`;
}

/** La prioridad de un aviso (la del motor, o `normal` si no es una de las conocidas). */
function prioridadDe(v: unknown): PrioridadAviso {
  const s = String(v ?? "normal");
  return PRIORIDADES_AVISO.find((p) => p === s) ?? "normal";
}

/** El origen de un aviso (el del motor, o `sistema` si no es uno de los conocidos). */
function origenDe(v: unknown): OrigenAviso {
  const s = String(v ?? "sistema");
  return ORIGENES_AVISO.find((o) => o === s) ?? "sistema";
}

/** Cursor opaco: el id del último aviso de la página, en base64url. */
function cursorDe(id: string): string { return b64url(new TextEncoder().encode(id)); }

/** Id del cursor (el último aviso de la página anterior). Un cursor que no es del plugin es un 400. */
function idDeCursor(cursor: string): string {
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
function idAviso(): string {
  secuenciaAviso = (secuenciaAviso + 1) % 36 ** 5;
  return `${Date.now().toString(36).padStart(9, "0")}${secuenciaAviso.toString(36).padStart(5, "0")}${azar(2)}`;
}

/** Id ordenable por llegada (base 36 del reloj + azar): el historial se ordena por id sin empates. */
function idOrdenable(): string { return `${Date.now().toString(36).padStart(9, "0")}${azar(3)}`; }

/** La fila plana de un aviso, con las fechas en ISO y los datos ya parseados. */
function avisoDe(f: Record<string, unknown>): Aviso {
  const actores = actoresDe(f["actores"]);
  return {
    id: String(f["id"] ?? ""),
    iusuario: String(f["iusuario"] ?? ""),
    iempresa: f["iempresa"] == null ? null : String(f["iempresa"]),
    iapp: f["iapp"] == null ? null : String(f["iapp"]),
    tipo: String(f["tipo"] ?? TIPO_AVISO_POR_DEFECTO),
    verbo: f["verbo"] == null ? null : String(f["verbo"]),
    titulo: String(f["titulo"] ?? ""),
    cuerpo: f["cuerpo"] == null ? null : String(f["cuerpo"]),
    enlace: f["enlace"] == null ? null : String(f["enlace"]),
    icono: f["icono"] == null ? null : String(f["icono"]),
    actores,
    resumen: resumenDeActores(actores),
    tdespacio: f["tdespacio"] == null ? null : String(f["tdespacio"]),
    iref: f["iref"] == null ? null : String(f["iref"]),
    prioridad: prioridadDe(f["prioridad"]),
    leida_en: f["leida_en"] == null ? null : fechaDe(f["leida_en"]) || null,
    vista_en: f["vista_en"] == null ? null : fechaDe(f["vista_en"]) || null,
    archivada_en: f["archivada_en"] == null ? null : fechaDe(f["archivada_en"]) || null,
    creada_en: fechaDe(f["creada_en"]),
    origen: origenDe(f["origen"]),
    datos: datosDe(f["datos"] ?? null),
    silenciada: f["silenciada"] === true,
    expira_en: f["expira_en"] == null ? null : fechaDe(f["expira_en"]) || null,
  };
}

/** La fila plana de una notificación (el aviso para todos o el propio). */
function notificacionDe(f: Record<string, unknown>, estado?: EstadoUsuario): Notification {
  const actores = actoresDe(f["actores"]);
  return {
    id: String(f["id"] ?? ""),
    iusuario: String(f["iusuario"] ?? ""),
    iactor: f["iactor"] == null ? null : String(f["iactor"]),
    actor: f["actor"] == null ? null : String(f["actor"]),
    actores,
    resumen: resumenDeActores(actores),
    titulo: String(f["titulo"] ?? ""),
    texto: f["texto"] == null ? null : String(f["texto"]),
    tipo: String(f["tipo"] ?? TIPO_AVISO_POR_DEFECTO),
    verbo: f["verbo"] == null ? null : String(f["verbo"]),
    enlace: f["enlace"] == null ? null : String(f["enlace"]),
    tdespacio: f["tdespacio"] == null ? null : String(f["tdespacio"]),
    iref: f["iref"] == null ? null : String(f["iref"]),
    leida: estado?.leida_en ?? (f["leida"] == null ? null : fechaDe(f["leida"]) || null),
    vista_en: estado?.vista_en ?? (f["vista_en"] == null ? null : fechaDe(f["vista_en"]) || null),
    archivada_en: estado?.archivada_en ?? (f["archivada_en"] == null ? null : fechaDe(f["archivada_en"]) || null),
    expira_en: f["expira_en"] == null ? null : fechaDe(f["expira_en"]) || null,
    fhcre: fechaDe(f["fhcre"]),
  };
}

/** La fila plana de una suscripción de push. */
function suscripcionDe(f: Record<string, unknown>): PushSubscription {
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
function preferenciaDeFila(f: Record<string, unknown>): PreferenciaAviso {
  return {
    id: f["id"] == null ? null : String(f["id"]),
    iusuario: String(f["iusuario"] ?? ""),
    iempresa: f["iempresa"] == null ? null : String(f["iempresa"]),
    canal: String(f["canal"] ?? ""),
    origenes: listaDe(f["origenes"]),
    tipos: listaDe(f["tipos"]),
    bactivo: f["bactivo"] !== false,
    fhcre: fechaDe(f["fhcre"]) || null,
    fhmod: fechaDe(f["fhmod"]) || null,
  };
}

/** La fila plana de un silencio (el objeto que el usuario silenció). */
function silencioDe(f: Record<string, unknown>): SilencioAviso {
  return {
    id: String(f["id"] ?? ""),
    iusuario: String(f["iusuario"] ?? ""),
    tdespacio: String(f["tdespacio"] ?? ""),
    iref: String(f["iref"] ?? ""),
    fhcre: fechaDe(f["fhcre"]),
  };
}

/** El usuario de la sesión (el destinatario de la bandeja, de `leer` y de las suscripciones). */
export function notificationsUserOf(sesion: SessionInfo | null | undefined): string {
  const u = sesion?.id ? String(sesion.id) : "";
  if (!u) throw new ValidationError("Las notificaciones requieren iniciar sesión");
  return u;
}

/**
 * ¿La preferencia de ese canal deja pasar ese origen y ese tipo? Sin fila: sí (lo configurado manda).
 * Con la fila: si el canal está apagado, no; si tiene lista de orígenes, sólo los de la lista; y lo mismo con los tipos.
 */
export function permiteAviso(preferencias: readonly PreferenciaAviso[], canal: string, origen: string, tipo: string): boolean {
  const p = preferencias.find((x) => x.canal === canal);
  if (!p) return true;
  if (!p.bactivo) return false;
  if (p.origenes && p.origenes.length && !p.origenes.includes(origen)) return false;
  if (p.tipos && p.tipos.length && !p.tipos.includes(tipo)) return false;
  return true;
}

/** La preferencia del `cfg` (la configuración actual de la app) para ese canal. */
function porDefecto(ctx: NotificationsContext, usuario: string, iempresa: string | null, canal: string): PreferenciaAviso {
  const d = ctx.cfg.preferencias[canal];
  return {
    id: null,
    iusuario: usuario,
    iempresa,
    canal,
    origenes: d?.origenes ? [...d.origenes] : null,
    tipos: d?.tipos ? [...d.tipos] : null,
    bactivo: d?.bactivo ?? true,
    fhcre: null,
    fhmod: null,
  };
}

/** El enlace profundo de un objeto (el `RefDespacio`): `/<espacio>/<ref>`. */
export function enlaceDe(tdespacio: string | null, iref: string | null): string | null {
  if (!tdespacio || !iref) return null;
  return `/${tdespacio}/${iref}`;
}

/** Cuándo caduca un aviso (la expiración de la configuración); `null` si no caduca. */
function expiraEnDe(ctx: NotificationsContext, ahora: string): string | null {
  if (!ctx.cfg.expiracion.activo) return null;
  const ms = Date.parse(ahora) + ctx.cfg.expiracion.dias * 24 * 60 * 60 * 1000;
  return new Date(ms).toISOString();
}

/** ¿Este aviso ya caducó? (lo que caducó no aparece ni cuenta). */
function caducado(expira_en: unknown, ahora: string): boolean {
  if (expira_en == null) return false;
  const f = fechaDe(expira_en);
  if (!f) return false;
  return f <= ahora;
}

/* ── El aviso para todos y el push ─────────────────────────────────────────────────────── */

/** sha256 en hex (id estable de una suscripción a partir de su endpoint). */
async function hashHex(texto: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Suscripciones activas de unos usuarios (`*` = todas). */
export async function activasDe(ctx: NotificationsContext, usuarios: string[]): Promise<PushSubscription[]> {
  const where: Record<string, unknown> = { activa: true };
  if (!usuarios.includes(TODOS)) where["iusuario"] = usuarios;
  const filas = await ctx.controllers.suscripciones.query({ where });
  return filas.map((f) => suscripcionDe(f));
}

/** Push fuera de la app (si el consumidor dio `services.enviarPush`). Nunca rompe la creación de la notificación. */
async function empujar(ctx: NotificationsContext, creadas: Notification[]): Promise<void> {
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
export async function notificar(ctx: NotificationsContext, input: NotificarInput): Promise<Notification[]> {
  const c = ctx.controllers.notificaciones;
  const fhcre = momento();
  const ahora = fhcre;
  const expira_en = input.expiraEn ?? expiraEnDe(ctx, ahora);
  const creada: Notification[] = [];
  for (const iusuario of [...new Set(input.destinatarios)]) {
    // Nadie se notifica a sí mismo de lo que hizo (como en las redes sociales).
    if (input.iactor && iusuario === input.iactor) continue;
    const actores = (input.actores ?? []).slice(0, ACTORES_MAX);
    const n: Notification = { id: azar(9), iusuario, iactor: input.iactor ?? null, actor: input.actor ?? null, actores: actores.length ? actores : null, resumen: resumenDeActores(actores.length ? actores : null), titulo: input.titulo, texto: input.texto ?? null, tipo: input.tipo ?? TIPO_AVISO_POR_DEFECTO, verbo: input.verbo ?? null, enlace: input.enlace ?? enlaceDe(input.tdespacio ?? null, input.iref ?? null), tdespacio: input.tdespacio ?? null, iref: input.iref ?? null, leida: null, vista_en: null, archivada_en: null, expira_en, fhcre };
    await c.post({ id: n.id, iusuario: n.iusuario, iactor: n.iactor, actor: n.actor, actores: n.actores, titulo: n.titulo, texto: n.texto, tipo: n.tipo, verbo: n.verbo, enlace: n.enlace, tdespacio: n.tdespacio, iref: n.iref, leida: null, vista_en: null, archivada_en: null, expira_en: n.expira_en, fhcre });
    creada.push(n);
  }
  const al = ctx.servicios.alNotificar;
  if (typeof al === "function" && creada.length) await al(creada);
  await empujar(ctx, creada);
  return creada;
}

/** El estado del usuario ante las notificaciones para todos (`*`), con sus fechas. */
async function lecturasDe(ctx: NotificationsContext, usuario: string): Promise<Map<string, EstadoUsuario>> {
  const leidas = await ctx.controllers.lecturas.query({ where: { iusuario: usuario } });
  const mapa = new Map<string, EstadoUsuario>();
  for (const l of leidas) {
    mapa.set(String(l["inotificacion"]), {
      vista_en: l["vista_en"] == null ? null : fechaDe(l["vista_en"]) || null,
      leida_en: l["leida_en"] == null ? (fechaDe(l["fhcre"]) || null) : fechaDe(l["leida_en"]) || null,
      archivada_en: l["archivada_en"] == null ? null : fechaDe(l["archivada_en"]) || null,
    });
  }
  return mapa;
}

/** Las últimas `limite` del usuario (propias y para todos), con su estado resuelto para él, y el contador. */
export async function bandeja(ctx: NotificationsContext, usuario: string, limite = LIMITE_BANDEJA_POR_DEFECTO): Promise<Bandeja> {
  const todas = await ctx.controllers.notificaciones.query({ where: { iusuario: [usuario, TODOS] }, orderBy: ["-fhcre"], pageSize: Math.min(Math.max(limite, 1), LIMITE_LISTAS_MAXIMO) });
  const leidas = await lecturasDe(ctx, usuario);
  const ahora = momento();
  // Lo de `*` que hizo el propio usuario no se le muestra (él publicó la noticia).
  const items = todas
    .filter((n) => !(String(n["iusuario"]) === TODOS && n["iactor"] === usuario))
    .filter((n) => !caducado(n["expira_en"], ahora))
    .map((n) => ({ fila: n, estado: String(n["iusuario"]) === TODOS ? leidas.get(String(n["id"])) : undefined }));
  return { items: items.map((i) => notificacionDe(i.fila, i.estado)), noLeidas: await noLeidas(ctx, usuario, leidas, ahora) };
}

/** Cuántas no ha leído el usuario (propias sin `leida` + para todos sin lectura suya, salvo las que él originó). */
export async function noLeidas(ctx: NotificationsContext, usuario: string, leidas?: Map<string, EstadoUsuario>, ahora?: string): Promise<number> {
  const momento_ = ahora ?? momento();
  const propias = await ctx.controllers.notificaciones.query({ where: { iusuario: usuario, leida: null }, select: ["id", "expira_en"] });
  const general = await ctx.controllers.notificaciones.query({ where: { iusuario: TODOS }, select: ["id", "iactor", "expira_en"] });
  const mias = leidas ?? await lecturasDe(ctx, usuario);
  const vivas = propias.filter((p) => !caducado(p["expira_en"], momento_)).length;
  const others = general.filter((g) => g["iactor"] !== usuario && !mias.has(String(g["id"])) && !caducado(g["expira_en"], momento_)).length;
  return vivas + others;
}

/** Marca leídas unas (`ids`) o todas del usuario. Solo toca las suyas y las de todos. */
export async function leer(ctx: NotificationsContext, usuario: string, input: LeerInput): Promise<Marcadas> {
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
      await lecturas.post({ inotificacion: id, iusuario: usuario, vista_en: ahora, leida_en: ahora, archivada_en: null, fhcre: ahora });
      marcadas++;
    } else if (!n["leida"]) {
      await c.put({ id, leida: ahora, vista_en: ahora });
      marcadas++;
    }
  }
  return { marcadas };
}

/** Alta (o reactivación) de la suscripción de push de un dispositivo. El id es el hash del endpoint: sin duplicados. */
export async function suscribir(ctx: NotificationsContext, usuario: string, input: SuscribirInput): Promise<PushSubscription> {
  const c = ctx.controllers.suscripciones;
  const id = (await hashHex(input.endpoint)).slice(0, 64);
  const s: PushSubscription = { id, iusuario: usuario, canal: input.canal, endpoint: input.endpoint, claves: input.claves ?? null, agente: input.agente ?? null, activa: true, fhcre: momento() };
  const previa = await c.get({ id });
  if (previa) await c.put({ ...s });
  else await c.post({ ...s });
  return s;
}

/** Baja de la suscripción de ese endpoint (solo si es del usuario). */
export async function desuscribir(ctx: NotificationsContext, usuario: string, endpoint: string): Promise<Bajas> {
  const c = ctx.controllers.suscripciones;
  const bajas = await c.query({ where: { iusuario: usuario, endpoint, activa: true } });
  for (const f of bajas) await c.put({ id: String(f["id"]), activa: false });
  return { bajas: bajas.length };
}

/* ── LA CAMPANA: avisos por usuario ────────────────────────────────────────────────────── */

/** La campana del usuario: sus avisos, los más recientes primero, paginados por cursor. */
export async function listarAvisos(ctx: NotificationsContext, usuario: string, filtro: FiltroAvisos = {}): Promise<PaginaAvisos> {
  const limite = Math.min(Math.max(Math.trunc(filtro.limite ?? ctx.cfg.limite) || ctx.cfg.limite, 1), LIMITE_LISTAS_MAXIMO);
  const where: Record<string, unknown> = { iusuario: usuario };
  if (filtro.noLeidas) where["leida_en"] = null;
  if (filtro.origen) where["origen"] = filtro.origen;
  if (filtro.tipo) where["tipo"] = filtro.tipo;
  if (filtro.iempresa) where["iempresa"] = filtro.iempresa;
  if (filtro.cursor) where["id"] = { lt: idDeCursor(filtro.cursor) };
  const page = await ctx.controllers.avisos.query({ where, orderBy: ["-id"], page: 1, pageSize: limite * 3 });
  const ahora = momento();
  const vivos = page.filter((f) => !caducado(f["expira_en"], ahora) && f["silenciada"] !== true && f["archivada_en"] == null);
  const items = vivos.slice(0, limite).map((f) => avisoDe(f));
  const hayMas = vivos.length > limite;
  const ultimo = items[items.length - 1];
  return { items, cursor: hayMas && ultimo ? cursorDe(ultimo.id) : null, hayMas, noLeidas: await contadorAvisos(ctx, usuario, filtro) };
}

/** Cuántas no ha leído el usuario (las suyas; de la empresa si se filtra). */
export async function contadorAvisos(ctx: NotificationsContext, usuario: string, filtro: FiltroAvisos = {}): Promise<number> {
  const where: Record<string, unknown> = { iusuario: usuario, leida_en: null };
  if (filtro.iempresa) where["iempresa"] = filtro.iempresa;
  const avisos = await ctx.controllers.avisos.query({ where, select: ["id", "silenciada", "archivada_en", "expira_en"], page: 1, pageSize: 2000 });
  const ahora = momento();
  return avisos.filter((a) => a["silenciada"] !== true && a["archivada_en"] == null && !caducado(a["expira_en"], ahora)).length;
}

/** Marca leídos unos avisos del usuario (sólo los suyos). */
export async function leerAvisos(ctx: NotificationsContext, usuario: string, ids: string[]): Promise<Marcadas> {
  if (!ids.length) return { marcadas: 0 };
  const c = ctx.controllers.avisos;
  const ahora = momento();
  const avisos = await c.query({ where: { iusuario: usuario, id: ids }, select: ["id", "leida_en"], page: 1, pageSize: ids.length });
  let marcadas = 0;
  for (const f of avisos) {
    if (f["leida_en"] != null) continue;
    await c.put({ id: String(f["id"]), leida_en: ahora, vista_en: ahora });
    marcadas++;
  }
  return { marcadas };
}

/** Marca leídos todos los avisos no leídos del usuario. */
export async function leerTodasAvisos(ctx: NotificationsContext, usuario: string): Promise<Marcadas> {
  const c = ctx.controllers.avisos;
  const ahora = momento();
  const avisos = await c.query({ where: { iusuario: usuario, leida_en: null }, select: ["id"] });
  for (const f of avisos) await c.put({ id: String(f["id"]), leida_en: ahora, vista_en: ahora });
  return { marcadas: avisos.length };
}

/**
 * El estado del usuario ante unos avisos: verlos (vista), leerlos (leída) o archivarlos (archivada).
 * Sólo los suyos: el estado es del usuario, no del aviso.
 */
export async function marcarEstado(ctx: NotificationsContext, usuario: string, input: EstadoAvisoInput): Promise<Marcadas> {
  if (!input.ids.length) return { marcadas: 0 };
  const c = ctx.controllers.avisos;
  const ahora = momento();
  const avisos = await c.query({ where: { iusuario: usuario, id: input.ids }, select: ["id", "vista_en", "leida_en", "archivada_en"], page: 1, pageSize: input.ids.length });
  let marcadas = 0;
  for (const f of avisos) {
    const id = String(f["id"]);
    if (input.accion === "ver") {
      if (f["vista_en"] != null) continue;
      await c.put({ id, vista_en: ahora });
      marcadas++;
      continue;
    }
    if (input.accion === "leer") {
      if (f["leida_en"] != null) continue;
      await c.put({ id, leida_en: ahora, vista_en: f["vista_en"] ?? ahora });
      marcadas++;
      continue;
    }
    if (f["archivada_en"] != null) continue;
    await c.put({ id, archivada_en: ahora });
    marcadas++;
  }
  return { marcadas };
}

/** Lo que recibe quien se conecta: cuántas no leídas tiene y las que se perdió mientras no estaba. */
export async function resumenAvisos(ctx: NotificationsContext, usuario: string, limite?: number): Promise<ResumenAvisos> {
  const max = Math.min(Math.max(Math.trunc(limite ?? ctx.cfg.perdidas) || ctx.cfg.perdidas, 1), LIMITE_LISTAS_MAXIMO);
  const ahora = momento();
  const perdidas = await ctx.controllers.avisos.query({ where: { iusuario: usuario, leida_en: null }, orderBy: ["-id"], page: 1, pageSize: max });
  const vivos = perdidas.filter((f) => !caducado(f["expira_en"], ahora) && f["silenciada"] !== true && f["archivada_en"] == null);
  return { noLeidas: await contadorAvisos(ctx, usuario), perdidas: vivos.map((f) => avisoDe(f)) };
}

/**
 * El digest: lo que se acumuló en el periodo, agrupado por tipo y origen (en vez de N avisos sueltos).
 * El que lo envía es el consumidor (una tarea diaria); aquí sólo se agrupa.
 */
export async function digestAvisos(ctx: NotificationsContext, usuario: string, periodo?: PeriodoDigest): Promise<DigestAvisos> {
  const el = periodo ?? ctx.cfg.digest.periodo;
  const ahora = momento();
  const dias = el === "semanal" ? 7 : 1;
  const desde = new Date(Date.parse(ahora) - dias * 24 * 60 * 60 * 1000).toISOString();
  const avisos = await ctx.controllers.avisos.query({ where: { iusuario: usuario, leida_en: null, creada_en: { gte: desde } }, orderBy: ["-id"], page: 1, pageSize: 500 });
  const vivos = avisos.filter((f) => !caducado(f["expira_en"], ahora) && f["silenciada"] !== true && f["archivada_en"] == null);
  const grupos = new Map<string, DigestGrupo>();
  for (const f of vivos) {
    const aviso = avisoDe(f);
    const clave = `${aviso.tipo}|${aviso.origen}`;
    const grupo = grupos.get(clave);
    if (!grupo) {
      grupos.set(clave, { tipo: aviso.tipo, origen: aviso.origen, total: 1, titulo: `1 ${aviso.tipo}`, items: [aviso] });
      continue;
    }
    grupo.total++;
    grupo.titulo = `${grupo.total} ${grupo.tipo}`;
    if (grupo.items.length < ctx.cfg.digest.max) grupo.items.push(aviso);
  }
  return { periodo: el, desde, hasta: ahora, total: vivos.length, noLeidas: await contadorAvisos(ctx, usuario), grupos: [...grupos.values()] };
}

/** Purgar lo caducado (lo que expiró no se muestra ni se cuenta: se puede borrar). */
export async function purgarExpirados(ctx: NotificationsContext): Promise<{ notificaciones: number; avisos: number }> {
  const ahora = momento();
  const notificaciones = await ctx.controllers.notificaciones.query({ where: { expira_en: { lt: ahora } }, select: ["id"] });
  for (const f of notificaciones) await ctx.controllers.notificaciones.delete({ id: String(f["id"]) });
  const avisos = await ctx.controllers.avisos.query({ where: { expira_en: { lt: ahora } }, select: ["id"] });
  for (const f of avisos) await ctx.controllers.avisos.delete({ id: String(f["id"]) });
  return { notificaciones: notificaciones.length, avisos: avisos.length };
}

/** La preferencia efectiva de un canal: la guardada (de la empresa o global) o, si no hay, la del `cfg`. */
async function preferenciaDe(ctx: NotificationsContext, usuario: string, canal: string, iempresa: string | null = null): Promise<PreferenciaAviso> {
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
export async function preferenciasAviso(ctx: NotificationsContext, usuario: string, iempresa: string | null = null): Promise<PreferenciasAviso> {
  const guardadas = (await ctx.controllers.preferencias.query({ where: { iusuario: usuario }, page: 1, pageSize: 200 })).map((f) => preferenciaDeFila(f));
  const porCanal = new Map<string, PreferenciaAviso>();
  for (const p of guardadas) {
    const previa = porCanal.get(p.canal);
    // la de la empresa manda sobre la global
    if (!previa || (previa.iempresa === null && p.iempresa !== null)) porCanal.set(p.canal, p);
  }
  const canales = [...new Set([...ctx.cfg.canales, ...porCanal.keys()])];
  const items = canales.map((canal) => porCanal.get(canal) ?? porDefecto(ctx, usuario, iempresa, canal));
  return { items, canales: ctx.cfg.canales };
}

/** Guarda (o cambia) la preferencia de un canal del usuario. */
export async function saveNoticePreference(ctx: NotificationsContext, usuario: string, canal: string, input: PreferenciaInput, iempresa: string | null = null): Promise<PreferenciaAviso> {
  const conocido = ctx.cfg.canales.includes(canal) || CANALES_AVISO.some((c) => c === canal);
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
    tipos: input.tipos !== undefined ? input.tipos : previa?.tipos ?? null,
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
export async function borrarPreferenciaAviso(ctx: NotificationsContext, usuario: string, canal: string): Promise<Borradas> {
  const c = ctx.controllers.preferencias;
  const prefs = await c.query({ where: { iusuario: usuario, canal }, select: ["id"], page: 1, pageSize: 50 });
  for (const f of prefs) await c.delete({ id: String(f["id"]) });
  return { borradas: prefs.length };
}

/* ── Los silencios (el usuario calla un objeto) ────────────────────────────────────────── */

/** Los silencios del usuario (los objetos de los que no quiere avisos). */
export async function silenciosDe(ctx: NotificationsContext, usuario: string): Promise<SilencioAviso[]> {
  const filas = await ctx.controllers.silencios.query({ where: { iusuario: usuario }, orderBy: ["-fhcre"], page: 1, pageSize: 200 });
  return filas.map((f) => silencioDe(f));
}

/** Silencia un objeto (no habrá avisos de ese objeto para ese usuario). */
export async function silenciar(ctx: NotificationsContext, usuario: string, input: SilencioInput): Promise<SilencioAviso> {
  const c = ctx.controllers.silencios;
  const previas = await c.query({ where: { iusuario: usuario, tdespacio: input.tdespacio, iref: input.iref }, page: 1, pageSize: 5 });
  const previa = previas[0];
  const id = previa ? String(previa["id"]) : idOrdenable();
  const fhcre = previa && previa["fhcre"] ? fechaDe(previa["fhcre"]) : momento();
  if (previa) await c.put({ id, iusuario: usuario, tdespacio: input.tdespacio, iref: input.iref, fhcre });
  else await c.post({ id, iusuario: usuario, tdespacio: input.tdespacio, iref: input.iref, fhcre });
  return { id, iusuario: usuario, tdespacio: input.tdespacio, iref: input.iref, fhcre };
}

/** Quita el silencio de un objeto (vuelve a recibirse sus avisos). */
export async function quitarSilencio(ctx: NotificationsContext, usuario: string, input: SilencioInput): Promise<Borradas> {
  const c = ctx.controllers.silencios;
  const previas = await c.query({ where: { iusuario: usuario, tdespacio: input.tdespacio, iref: input.iref }, page: 1, pageSize: 50 });
  for (const f of previas) await c.delete({ id: String(f["id"]) });
  return { borradas: previas.length };
}

/** ¿El usuario silenció ese objeto? (si sí, sus avisos se guardan pero no se ven ni se avisan en vivo). */
async function silenciadaDe(ctx: NotificationsContext, usuario: string, tdespacio: string | null, iref: string | null): Promise<boolean> {
  if (!tdespacio || !iref) return false;
  const filas = await ctx.controllers.silencios.query({ where: { iusuario: usuario, tdespacio, iref }, page: 1, pageSize: 1 });
  return filas.length > 0;
}

/* ── La campana: crear el aviso y avisar en vivo ───────────────────────────────────────── */

/** Crea un aviso para un usuario (lo llaman los servicios internos) y lo avisa en vivo. */
export async function crearAviso(ctx: NotificationsContext, input: CrearAvisoInput): Promise<Aviso> {
  const c = ctx.controllers.avisos;
  const ahora = momento();
  const expira_en = input.expiraEn ?? expiraEnDe(ctx, ahora);
  const silenciada = await silenciadaDe(ctx, input.iusuario, input.tdespacio ?? null, input.iref ?? null);
  const aviso: Aviso = {
    id: idAviso(),
    iusuario: input.iusuario,
    iempresa: input.iempresa ?? null,
    iapp: input.iapp ?? null,
    tipo: input.tipo ?? TIPO_AVISO_POR_DEFECTO,
    verbo: input.verbo ?? null,
    titulo: input.titulo,
    cuerpo: input.cuerpo ?? null,
    enlace: input.enlace ?? enlaceDe(input.tdespacio ?? null, input.iref ?? null),
    icono: input.icono ?? null,
    actores: input.actores?.length ? input.actores.slice(0, ACTORES_MAX) : null,
    resumen: null,
    tdespacio: input.tdespacio ?? null,
    iref: input.iref ?? null,
    prioridad: input.prioridad ?? "normal",
    leida_en: null,
    vista_en: null,
    archivada_en: null,
    creada_en: ahora,
    origen: input.origen ?? "sistema",
    datos: input.datos ?? null,
    silenciada,
    expira_en,
  };
  await c.post({ id: aviso.id, iusuario: aviso.iusuario, iempresa: aviso.iempresa, iapp: aviso.iapp, tipo: aviso.tipo, verbo: aviso.verbo, titulo: aviso.titulo, cuerpo: aviso.cuerpo, enlace: aviso.enlace, icono: aviso.icono, actores: aviso.actores, tdespacio: aviso.tdespacio, iref: aviso.iref, prioridad: aviso.prioridad, leida_en: null, vista_en: null, archivada_en: null, creada_en: aviso.creada_en, origen: aviso.origen, datos: aviso.datos, silenciada: aviso.silenciada, expira_en: aviso.expira_en });
  await avisarEnVivo(ctx, aviso);
  return { ...aviso, resumen: resumenDeActores(aviso.actores) };
}

/**
 * Avisa al consumidor del aviso nuevo (el evento WS «notificacion»). Si el usuario silenció ese
 * objeto, o apagó ese canal o ese tipo, no se avisa en vivo: el aviso queda guardado y lo ve al entrar.
 */
export async function avisarEnVivo(ctx: NotificationsContext, aviso: Aviso): Promise<void> {
  if (aviso.silenciada) return;
  const pref = await preferenciaDe(ctx, aviso.iusuario, "inapp", aviso.iempresa);
  if (!permiteAviso([pref], "inapp", aviso.origen, aviso.tipo)) return;
  if (typeof ctx.servicios.alAviso === "function") {
    await ctx.servicios.alAviso(aviso);
    return;
  }
  const sala = ctx.servicios.sala;
  if (sala && typeof sala.publicar === "function") {
    sala.publicar({ tipo: EVENTO_AVISO, para: [aviso.iusuario], datos: { evento: "nueva", aviso } });
  }
}

/** El filtro de los avisos que pide la ruta (`cursor`, `limite`, `noLeidas`, `origen` y `tipo`). */
export function filtroDeAvisos(query: URLSearchParams): FiltroAvisos {
  const cursor = query.get("cursor");
  const limite = Number(query.get("limite") ?? 0) || undefined;
  const origen = query.get("origen");
  const tipo = query.get("tipo");
  return {
    ...(cursor === null ? {} : { cursor }),
    ...(limite === undefined ? {} : { limite }),
    noLeidas: query.get("noLeidas") === "1" || query.get("noLeidas") === "true",
    ...(origen === null ? {} : { origen }),
    ...(tipo === null ? {} : { tipo }),
  };
}

/** El periodo del digest que pide la ruta (`diario` o `semanal`). */
export function periodoDe(query: URLSearchParams): PeriodoDigest | undefined {
  const periodo = query.get("periodo");
  return periodo === "semanal" ? "semanal" : periodo === "diario" ? "diario" : undefined;
}

/** El canal de la ruta de preferencias (en minúsculas). */
export function canalDePreferencia(params: Record<string, string>): string { return String(params["canal"] ?? "").trim().toLowerCase(); }

/** El límite de las rutas de listado (si no viene, no se limita). */
export function limiteDe(query: URLSearchParams): number | undefined { return Number(query.get("limite") ?? 0) || undefined; }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `notificationsUserOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const usuarioDeNotificaciones = notificationsUserOf;
/** @deprecated Renombrado a `saveNoticePreference` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const guardarPreferenciaAviso = saveNoticePreference;
