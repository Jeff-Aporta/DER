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
import { ACTORS_MAX, CHANNELS_NOTICE, ORIGINS_NOTICE, PRIORITIES_NOTICE, EVENT_NOTICE, LIMIT_INBOX_POR_DEFAULT, LIMIT_LISTS_MAX, TIPO_NOTICE_POR_DEFAULT, TODOS } from "../schemas.ts";
import type { ActorNotice, Aviso, Inbox, Drops, Deleted, NotificationsContext, CreateNoticeInput, DigestNotices, DigestGroup, StateNoticeInput, StateUsuario, FilterNotices, ReadInput, Marked, Notification, NotificarInput, OriginNotice, PageNotices, PeriodDigest, PreferenceNotice, PreferenceInput, PreferencesNotice, PriorityNotice, SummaryNotices, SilenceNotice, SilenceInput, SubscribeInput, PushSubscription } from "../schemas.ts";

/* ── Utilidades puras del plugin ───────────────────────────────────────────────────────── */

/** La fecha de ahora en ISO (las columnas `datetime` se guardan así en todos los motores). */
function moment(): string { return new Date().toISOString(); }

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
function unb64url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Fecha ISO de lo que devuelve el motor (texto o Date); vacía si no hay fecha. */
function dateOf(v: unknown): string {
  if (v == null) return "";
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

/** Una lista de textos (columna json) tal como la devuelve el motor. */
function listOf(v: unknown): string[] | null {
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
function dataOf(v: unknown): Record<string, unknown> | null {
  if (v == null) return null;
  if (typeof v === "string") {
    try {
      const p: unknown = JSON.parse(v);
      return dataOf(p);
    } catch {
      return null;
    }
  }
  if (typeof v !== "object" || Array.isArray(v)) return null;
  return Object.fromEntries(Object.entries(v));
}

/** Los actores de una notificación (columna json): los que guardó quien la creó. */
function actorsOf(v: unknown): ActorNotice[] | null {
  const data = dataOf(v);
  if (!data) return null;
  const list = Array.isArray(data["actores"]) ? data["actores"] : null;
  if (!list) return null;
  const actors: ActorNotice[] = [];
  for (const o of list) {
    if (!o || typeof o !== "object") continue;
    const iusuario = String((o as Record<string, unknown>)["iusuario"] ?? "");
    if (!iusuario) continue;
    actors.push({ iusuario, nombre: nameOf(o, "nombre"), avatar: nameOf(o, "avatar") });
  }
  return actors.length ? actors : null;
}

/** Un texto de un objeto plano (o `null` si no está). */
function nameOf(o: object, key: string): string | null {
  const v = (o as Record<string, unknown>)[key];
  return v == null ? null : String(v);
}

/** El resumen de los actores agrupados ("Ana y 3 más"), como lo muestra la campana. */
export function summaryOfActors(actors: ActorNotice[] | null): string | null {
  if (!actors || !actors.length) return null;
  const primero = actors[0];
  const name = primero?.nombre ?? primero?.iusuario ?? "";
  if (actors.length === 1) return name;
  return `${name} y ${actors.length - 1} más`;
}
/** @deprecated Renombrado a `summaryOfActors` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resumenDeActores = summaryOfActors;


/** La prioridad de un aviso (la del motor, o `normal` si no es una de las conocidas). */
function priorityOf(v: unknown): PriorityNotice {
  const s = String(v ?? "normal");
  return PRIORITIES_NOTICE.find((p) => p === s) ?? "normal";
}

/** El origen de un aviso (el del motor, o `sistema` si no es uno de los conocidos). */
function originOf(v: unknown): OriginNotice {
  const s = String(v ?? "sistema");
  return ORIGINS_NOTICE.find((o) => o === s) ?? "sistema";
}

/** Cursor opaco: el id del último aviso de la página, en base64url. */
function cursorOf(id: string): string { return b64url(new TextEncoder().encode(id)); }

/** Id del cursor (el último aviso de la página anterior). Un cursor que no es del plugin es un 400. */
function idOfCursor(cursor: string): string {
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
let secuenciaNotice = 0;

/** Id del aviso: ordenable por llegada (el reloj en base 36 + la secuencia del proceso + azar). */
function idNotice(): string {
  secuenciaNotice = (secuenciaNotice + 1) % 36 ** 5;
  return `${Date.now().toString(36).padStart(9, "0")}${secuenciaNotice.toString(36).padStart(5, "0")}${azar(2)}`;
}

/** Id ordenable por llegada (base 36 del reloj + azar): el historial se ordena por id sin empates. */
function idOrdenable(): string { return `${Date.now().toString(36).padStart(9, "0")}${azar(3)}`; }

/** La fila plana de un aviso, con las fechas en ISO y los datos ya parseados. */
function noticeOf(f: Record<string, unknown>): Aviso {
  const actors = actorsOf(f["actores"]);
  return {
    id: String(f["id"] ?? ""),
    iusuario: String(f["iusuario"] ?? ""),
    iempresa: f["iempresa"] == null ? null : String(f["iempresa"]),
    iapp: f["iapp"] == null ? null : String(f["iapp"]),
    tipo: String(f["tipo"] ?? TIPO_NOTICE_POR_DEFAULT),
    verbo: f["verbo"] == null ? null : String(f["verbo"]),
    titulo: String(f["titulo"] ?? ""),
    cuerpo: f["cuerpo"] == null ? null : String(f["cuerpo"]),
    enlace: f["enlace"] == null ? null : String(f["enlace"]),
    icono: f["icono"] == null ? null : String(f["icono"]),
    actores: actors,
    resumen: summaryOfActors(actors),
    tdespacio: f["tdespacio"] == null ? null : String(f["tdespacio"]),
    iref: f["iref"] == null ? null : String(f["iref"]),
    prioridad: priorityOf(f["prioridad"]),
    leida_en: f["leida_en"] == null ? null : dateOf(f["leida_en"]) || null,
    vista_en: f["vista_en"] == null ? null : dateOf(f["vista_en"]) || null,
    archivada_en: f["archivada_en"] == null ? null : dateOf(f["archivada_en"]) || null,
    creada_en: dateOf(f["creada_en"]),
    origen: originOf(f["origen"]),
    datos: dataOf(f["datos"] ?? null),
    silenciada: f["silenciada"] === true,
    expira_en: f["expira_en"] == null ? null : dateOf(f["expira_en"]) || null,
  };
}

/** La fila plana de una notificación (el aviso para todos o el propio). */
function notificacionOf(f: Record<string, unknown>, state?: StateUsuario): Notification {
  const actors = actorsOf(f["actores"]);
  return {
    id: String(f["id"] ?? ""),
    iusuario: String(f["iusuario"] ?? ""),
    iactor: f["iactor"] == null ? null : String(f["iactor"]),
    actor: f["actor"] == null ? null : String(f["actor"]),
    actores: actors,
    resumen: summaryOfActors(actors),
    titulo: String(f["titulo"] ?? ""),
    texto: f["texto"] == null ? null : String(f["texto"]),
    tipo: String(f["tipo"] ?? TIPO_NOTICE_POR_DEFAULT),
    verbo: f["verbo"] == null ? null : String(f["verbo"]),
    enlace: f["enlace"] == null ? null : String(f["enlace"]),
    tdespacio: f["tdespacio"] == null ? null : String(f["tdespacio"]),
    iref: f["iref"] == null ? null : String(f["iref"]),
    leida: state?.leida_en ?? (f["leida"] == null ? null : dateOf(f["leida"]) || null),
    vista_en: state?.vista_en ?? (f["vista_en"] == null ? null : dateOf(f["vista_en"]) || null),
    archivada_en: state?.archivada_en ?? (f["archivada_en"] == null ? null : dateOf(f["archivada_en"]) || null),
    expira_en: f["expira_en"] == null ? null : dateOf(f["expira_en"]) || null,
    fhcre: dateOf(f["fhcre"]),
  };
}

/** La fila plana de una suscripción de push. */
function subscriptionOf(f: Record<string, unknown>): PushSubscription {
  const keys = f["claves"];
  return {
    id: String(f["id"] ?? ""),
    iusuario: String(f["iusuario"] ?? ""),
    fhcre: dateOf(f["fhcre"]),
    canal: String(f["canal"] ?? "webpush") === "fcm" ? "fcm" : "webpush",
    endpoint: String(f["endpoint"] ?? ""),
    claves: keys && typeof keys === "object" ? Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, String(v)])) : null,
    agente: f["agente"] == null ? null : String(f["agente"]),
    activa: f["activa"] !== false,
  };
}

/** La fila plana de una preferencia. */
function preferenceOfRow(f: Record<string, unknown>): PreferenceNotice {
  return {
    id: f["id"] == null ? null : String(f["id"]),
    iusuario: String(f["iusuario"] ?? ""),
    iempresa: f["iempresa"] == null ? null : String(f["iempresa"]),
    canal: String(f["canal"] ?? ""),
    origenes: listOf(f["origenes"]),
    tipos: listOf(f["tipos"]),
    bactivo: f["bactivo"] !== false,
    fhcre: dateOf(f["fhcre"]) || null,
    fhmod: dateOf(f["fhmod"]) || null,
  };
}

/** La fila plana de un silencio (el objeto que el usuario silenció). */
function silenceOf(f: Record<string, unknown>): SilenceNotice {
  return {
    id: String(f["id"] ?? ""),
    iusuario: String(f["iusuario"] ?? ""),
    tdespacio: String(f["tdespacio"] ?? ""),
    iref: String(f["iref"] ?? ""),
    fhcre: dateOf(f["fhcre"]),
  };
}

/** El usuario de la sesión (el destinatario de la bandeja, de `leer` y de las suscripciones). */
export function notificationsUserOf(session: SessionInfo | null | undefined): string {
  const u = session?.id ? String(session.id) : "";
  if (!u) throw new ValidationError("Las notificaciones requieren iniciar sesión");
  return u;
}

/**
 * ¿La preferencia de ese canal deja pasar ese origen y ese tipo? Sin fila: sí (lo configurado manda).
 * Con la fila: si el canal está apagado, no; si tiene lista de orígenes, sólo los de la lista; y lo mismo con los tipos.
 */
export function allowsNotice(preferences: readonly PreferenceNotice[], channel: string, origin: string, tipo: string): boolean {
  const p = preferences.find((x) => x.canal === channel);
  if (!p) return true;
  if (!p.bactivo) return false;
  if (p.origenes && p.origenes.length && !p.origenes.includes(origin)) return false;
  if (p.tipos && p.tipos.length && !p.tipos.includes(tipo)) return false;
  return true;
}
/** @deprecated Renombrado a `allowsNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const permiteAviso = allowsNotice;


/** La preferencia del `cfg` (la configuración actual de la app) para ese canal. */
function porDefault(ctx: NotificationsContext, usuario: string, iempresa: string | null, channel: string): PreferenceNotice {
  const d = ctx.cfg.preferencias[channel];
  return {
    id: null,
    iusuario: usuario,
    iempresa,
    canal: channel,
    origenes: d?.origenes ? [...d.origenes] : null,
    tipos: d?.tipos ? [...d.tipos] : null,
    bactivo: d?.bactivo ?? true,
    fhcre: null,
    fhmod: null,
  };
}

/** El enlace profundo de un objeto (el `RefDespacio`): `/<espacio>/<ref>`. */
export function enlaceOf(tdespacio: string | null, iref: string | null): string | null {
  if (!tdespacio || !iref) return null;
  return `/${tdespacio}/${iref}`;
}
/** @deprecated Renombrado a `enlaceOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const enlaceDe = enlaceOf;


/** Cuándo caduca un aviso (la expiración de la configuración); `null` si no caduca. */
function expiresEnOf(ctx: NotificationsContext, ahora: string): string | null {
  if (!ctx.cfg.expiracion.activo) return null;
  const ms = Date.parse(ahora) + ctx.cfg.expiracion.dias * 24 * 60 * 60 * 1000;
  return new Date(ms).toISOString();
}

/** ¿Este aviso ya caducó? (lo que caducó no aparece ni cuenta). */
function caducado(expires_en: unknown, ahora: string): boolean {
  if (expires_en == null) return false;
  const f = dateOf(expires_en);
  if (!f) return false;
  return f <= ahora;
}

/* ── El aviso para todos y el push ─────────────────────────────────────────────────────── */

/** sha256 en hex (id estable de una suscripción a partir de su endpoint). */
async function hashHex(text: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Suscripciones activas de unos usuarios (`*` = todas). */
export async function activasOf(ctx: NotificationsContext, users: string[]): Promise<PushSubscription[]> {
  const where: Record<string, unknown> = { activa: true };
  if (!users.includes(TODOS)) where["iusuario"] = users;
  const rows = await ctx.controllers.suscripciones.query({ where });
  return rows.map((f) => subscriptionOf(f));
}
/** @deprecated Renombrado a `activasOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const activasDe = activasOf;


/** Push fuera de la app (si el consumidor dio `services.enviarPush`). Nunca rompe la creación de la notificación. */
async function empujar(ctx: NotificationsContext, creadas: Notification[]): Promise<void> {
  const send = ctx.servicios.enviarPush;
  if (typeof send !== "function" || !creadas.length) return;
  for (const n of creadas) {
    for (const s of await activasOf(ctx, [n.iusuario])) {
      try {
        if ((await send(s, n)) === "caducada") await ctx.controllers.suscripciones.put({ id: s.id, activa: false });
      } catch {
        // un dispositivo caído no frena a los demás
      }
    }
  }
}

/** Crea una notificación por destinatario, avisa al consumidor (`alNotificar`) y empuja el push (`enviarPush`). */
export async function notificar(ctx: NotificationsContext, input: NotificarInput): Promise<Notification[]> {
  const c = ctx.controllers.notificaciones;
  const fhcre = moment();
  const ahora = fhcre;
  const expires_en = input.expiraEn ?? expiresEnOf(ctx, ahora);
  const creada: Notification[] = [];
  for (const iusuario of [...new Set(input.destinatarios)]) {
    // Nadie se notifica a sí mismo de lo que hizo (como en las redes sociales).
    if (input.iactor && iusuario === input.iactor) continue;
    const actors = (input.actores ?? []).slice(0, ACTORS_MAX);
    const n: Notification = { id: azar(9), iusuario, iactor: input.iactor ?? null, actor: input.actor ?? null, actores: actors.length ? actors : null, resumen: summaryOfActors(actors.length ? actors : null), titulo: input.titulo, texto: input.texto ?? null, tipo: input.tipo ?? TIPO_NOTICE_POR_DEFAULT, verbo: input.verbo ?? null, enlace: input.enlace ?? enlaceOf(input.tdespacio ?? null, input.iref ?? null), tdespacio: input.tdespacio ?? null, iref: input.iref ?? null, leida: null, vista_en: null, archivada_en: null, expira_en: expires_en, fhcre };
    await c.post({ id: n.id, iusuario: n.iusuario, iactor: n.iactor, actor: n.actor, actores: n.actores, titulo: n.titulo, texto: n.texto, tipo: n.tipo, verbo: n.verbo, enlace: n.enlace, tdespacio: n.tdespacio, iref: n.iref, leida: null, vista_en: null, archivada_en: null, expira_en: n.expira_en, fhcre });
    creada.push(n);
  }
  const al = ctx.servicios.alNotificar;
  if (typeof al === "function" && creada.length) await al(creada);
  await empujar(ctx, creada);
  return creada;
}

/** El estado del usuario ante las notificaciones para todos (`*`), con sus fechas. */
async function lecturasOf(ctx: NotificationsContext, usuario: string): Promise<Map<string, StateUsuario>> {
  const leidas = await ctx.controllers.lecturas.query({ where: { iusuario: usuario } });
  const map = new Map<string, StateUsuario>();
  for (const l of leidas) {
    map.set(String(l["inotificacion"]), {
      vista_en: l["vista_en"] == null ? null : dateOf(l["vista_en"]) || null,
      leida_en: l["leida_en"] == null ? (dateOf(l["fhcre"]) || null) : dateOf(l["leida_en"]) || null,
      archivada_en: l["archivada_en"] == null ? null : dateOf(l["archivada_en"]) || null,
    });
  }
  return map;
}

/** Las últimas `limite` del usuario (propias y para todos), con su estado resuelto para él, y el contador. */
export async function inbox(ctx: NotificationsContext, usuario: string, limit = LIMIT_INBOX_POR_DEFAULT): Promise<Inbox> {
  const todas = await ctx.controllers.notificaciones.query({ where: { iusuario: [usuario, TODOS] }, orderBy: ["-fhcre"], pageSize: Math.min(Math.max(limit, 1), LIMIT_LISTS_MAX) });
  const leidas = await lecturasOf(ctx, usuario);
  const ahora = moment();
  // Lo de `*` que hizo el propio usuario no se le muestra (él publicó la noticia).
  const items = todas
    .filter((n) => !(String(n["iusuario"]) === TODOS && n["iactor"] === usuario))
    .filter((n) => !caducado(n["expira_en"], ahora))
    .map((n) => ({ fila: n, estado: String(n["iusuario"]) === TODOS ? leidas.get(String(n["id"])) : undefined }));
  return { items: items.map((i) => notificacionOf(i.fila, i.estado)), noLeidas: await noRead(ctx, usuario, leidas, ahora) };
}
/** @deprecated Renombrado a `inbox` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const bandeja = inbox;


/** Cuántas no ha leído el usuario (propias sin `leida` + para todos sin lectura suya, salvo las que él originó). */
export async function noRead(ctx: NotificationsContext, usuario: string, leidas?: Map<string, StateUsuario>, ahora?: string): Promise<number> {
  const moment_ = ahora ?? moment();
  const propias = await ctx.controllers.notificaciones.query({ where: { iusuario: usuario, leida: null }, select: ["id", "expira_en"] });
  const general = await ctx.controllers.notificaciones.query({ where: { iusuario: TODOS }, select: ["id", "iactor", "expira_en"] });
  const mias = leidas ?? await lecturasOf(ctx, usuario);
  const vivas = propias.filter((p) => !caducado(p["expira_en"], moment_)).length;
  const others = general.filter((g) => g["iactor"] !== usuario && !mias.has(String(g["id"])) && !caducado(g["expira_en"], moment_)).length;
  return vivas + others;
}
/** @deprecated Renombrado a `noRead` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const noLeidas = noRead;


/** Marca leídas unas (`ids`) o todas del usuario. Solo toca las suyas y las de todos. */
export async function leer(ctx: NotificationsContext, usuario: string, input: ReadInput): Promise<Marked> {
  if (!input.todas && !input.ids?.length) throw new ValidationError("Indica `ids` o `todas: true`");
  const c = ctx.controllers.notificaciones;
  const lecturas = ctx.controllers.lecturas;
  const where: Record<string, unknown> = { iusuario: [usuario, TODOS] };
  if (!input.todas) where["id"] = input.ids;
  const candidatas = await c.query({ where });
  const ya = await lecturasOf(ctx, usuario);
  const ahora = moment();
  let marked = 0;
  for (const n of candidatas) {
    const id = String(n["id"]);
    if (String(n["iusuario"]) === TODOS) {
      if (ya.has(id) || n["iactor"] === usuario) continue;
      await lecturas.post({ inotificacion: id, iusuario: usuario, vista_en: ahora, leida_en: ahora, archivada_en: null, fhcre: ahora });
      marked++;
    } else if (!n["leida"]) {
      await c.put({ id, leida: ahora, vista_en: ahora });
      marked++;
    }
  }
  return { marcadas: marked };
}

/** Alta (o reactivación) de la suscripción de push de un dispositivo. El id es el hash del endpoint: sin duplicados. */
export async function subscribe(ctx: NotificationsContext, usuario: string, input: SubscribeInput): Promise<PushSubscription> {
  const c = ctx.controllers.suscripciones;
  const id = (await hashHex(input.endpoint)).slice(0, 64);
  const s: PushSubscription = { id, iusuario: usuario, canal: input.canal, endpoint: input.endpoint, claves: input.claves ?? null, agente: input.agente ?? null, activa: true, fhcre: moment() };
  const previa = await c.get({ id });
  if (previa) await c.put({ ...s });
  else await c.post({ ...s });
  return s;
}
/** @deprecated Renombrado a `subscribe` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const suscribir = subscribe;


/** Baja de la suscripción de ese endpoint (solo si es del usuario). */
export async function unsubscribe(ctx: NotificationsContext, usuario: string, endpoint: string): Promise<Drops> {
  const c = ctx.controllers.suscripciones;
  const drops = await c.query({ where: { iusuario: usuario, endpoint, activa: true } });
  for (const f of drops) await c.put({ id: String(f["id"]), activa: false });
  return { bajas: drops.length };
}
/** @deprecated Renombrado a `unsubscribe` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const desuscribir = unsubscribe;


/* ── LA CAMPANA: avisos por usuario ────────────────────────────────────────────────────── */

/** La campana del usuario: sus avisos, los más recientes primero, paginados por cursor. */
export async function listNotices(ctx: NotificationsContext, usuario: string, filter: FilterNotices = {}): Promise<PageNotices> {
  const limit = Math.min(Math.max(Math.trunc(filter.limite ?? ctx.cfg.limite) || ctx.cfg.limite, 1), LIMIT_LISTS_MAX);
  const where: Record<string, unknown> = { iusuario: usuario };
  if (filter.noLeidas) where["leida_en"] = null;
  if (filter.origen) where["origen"] = filter.origen;
  if (filter.tipo) where["tipo"] = filter.tipo;
  if (filter.iempresa) where["iempresa"] = filter.iempresa;
  if (filter.cursor) where["id"] = { lt: idOfCursor(filter.cursor) };
  const page = await ctx.controllers.avisos.query({ where, orderBy: ["-id"], page: 1, pageSize: limit * 3 });
  const ahora = moment();
  const vivos = page.filter((f) => !caducado(f["expira_en"], ahora) && f["silenciada"] !== true && f["archivada_en"] == null);
  const items = vivos.slice(0, limit).map((f) => noticeOf(f));
  const hayMas = vivos.length > limit;
  const last = items[items.length - 1];
  return { items, cursor: hayMas && last ? cursorOf(last.id) : null, hayMas, noLeidas: await counterNotices(ctx, usuario, filter) };
}
/** @deprecated Renombrado a `listNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const listarAvisos = listNotices;


/** Cuántas no ha leído el usuario (las suyas; de la empresa si se filtra). */
export async function counterNotices(ctx: NotificationsContext, usuario: string, filter: FilterNotices = {}): Promise<number> {
  const where: Record<string, unknown> = { iusuario: usuario, leida_en: null };
  if (filter.iempresa) where["iempresa"] = filter.iempresa;
  const notices = await ctx.controllers.avisos.query({ where, select: ["id", "silenciada", "archivada_en", "expira_en"], page: 1, pageSize: 2000 });
  const ahora = moment();
  return notices.filter((a) => a["silenciada"] !== true && a["archivada_en"] == null && !caducado(a["expira_en"], ahora)).length;
}
/** @deprecated Renombrado a `counterNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contadorAvisos = counterNotices;


/** Marca leídos unos avisos del usuario (sólo los suyos). */
export async function readNotices(ctx: NotificationsContext, usuario: string, ids: string[]): Promise<Marked> {
  if (!ids.length) return { marcadas: 0 };
  const c = ctx.controllers.avisos;
  const ahora = moment();
  const notices = await c.query({ where: { iusuario: usuario, id: ids }, select: ["id", "leida_en"], page: 1, pageSize: ids.length });
  let marked = 0;
  for (const f of notices) {
    if (f["leida_en"] != null) continue;
    await c.put({ id: String(f["id"]), leida_en: ahora, vista_en: ahora });
    marked++;
  }
  return { marcadas: marked };
}
/** @deprecated Renombrado a `readNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const leerAvisos = readNotices;


/** Marca leídos todos los avisos no leídos del usuario. */
export async function readTodasNotices(ctx: NotificationsContext, usuario: string): Promise<Marked> {
  const c = ctx.controllers.avisos;
  const ahora = moment();
  const notices = await c.query({ where: { iusuario: usuario, leida_en: null }, select: ["id"] });
  for (const f of notices) await c.put({ id: String(f["id"]), leida_en: ahora, vista_en: ahora });
  return { marcadas: notices.length };
}
/** @deprecated Renombrado a `readTodasNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const leerTodasAvisos = readTodasNotices;


/**
 * El estado del usuario ante unos avisos: verlos (vista), leerlos (leída) o archivarlos (archivada).
 * Sólo los suyos: el estado es del usuario, no del aviso.
 */
export async function markState(ctx: NotificationsContext, usuario: string, input: StateNoticeInput): Promise<Marked> {
  if (!input.ids.length) return { marcadas: 0 };
  const c = ctx.controllers.avisos;
  const ahora = moment();
  const notices = await c.query({ where: { iusuario: usuario, id: input.ids }, select: ["id", "vista_en", "leida_en", "archivada_en"], page: 1, pageSize: input.ids.length });
  let marked = 0;
  for (const f of notices) {
    const id = String(f["id"]);
    if (input.accion === "ver") {
      if (f["vista_en"] != null) continue;
      await c.put({ id, vista_en: ahora });
      marked++;
      continue;
    }
    if (input.accion === "leer") {
      if (f["leida_en"] != null) continue;
      await c.put({ id, leida_en: ahora, vista_en: f["vista_en"] ?? ahora });
      marked++;
      continue;
    }
    if (f["archivada_en"] != null) continue;
    await c.put({ id, archivada_en: ahora });
    marked++;
  }
  return { marcadas: marked };
}
/** @deprecated Renombrado a `markState` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const marcarEstado = markState;


/** Lo que recibe quien se conecta: cuántas no leídas tiene y las que se perdió mientras no estaba. */
export async function summaryNotices(ctx: NotificationsContext, usuario: string, limit?: number): Promise<SummaryNotices> {
  const max = Math.min(Math.max(Math.trunc(limit ?? ctx.cfg.perdidas) || ctx.cfg.perdidas, 1), LIMIT_LISTS_MAX);
  const ahora = moment();
  const lost = await ctx.controllers.avisos.query({ where: { iusuario: usuario, leida_en: null }, orderBy: ["-id"], page: 1, pageSize: max });
  const vivos = lost.filter((f) => !caducado(f["expira_en"], ahora) && f["silenciada"] !== true && f["archivada_en"] == null);
  return { noLeidas: await counterNotices(ctx, usuario), perdidas: vivos.map((f) => noticeOf(f)) };
}
/** @deprecated Renombrado a `summaryNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resumenAvisos = summaryNotices;


/**
 * El digest: lo que se acumuló en el periodo, agrupado por tipo y origen (en vez de N avisos sueltos).
 * El que lo envía es el consumidor (una tarea diaria); aquí sólo se agrupa.
 */
export async function digestNotices(ctx: NotificationsContext, usuario: string, period?: PeriodDigest): Promise<DigestNotices> {
  const el = period ?? ctx.cfg.digest.periodo;
  const ahora = moment();
  const days = el === "semanal" ? 7 : 1;
  const desde = new Date(Date.parse(ahora) - days * 24 * 60 * 60 * 1000).toISOString();
  const notices = await ctx.controllers.avisos.query({ where: { iusuario: usuario, leida_en: null, creada_en: { gte: desde } }, orderBy: ["-id"], page: 1, pageSize: 500 });
  const vivos = notices.filter((f) => !caducado(f["expira_en"], ahora) && f["silenciada"] !== true && f["archivada_en"] == null);
  const groups = new Map<string, DigestGroup>();
  for (const f of vivos) {
    const notice = noticeOf(f);
    const key = `${notice.tipo}|${notice.origen}`;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { tipo: notice.tipo, origen: notice.origen, total: 1, titulo: `1 ${notice.tipo}`, items: [notice] });
      continue;
    }
    group.total++;
    group.titulo = `${group.total} ${group.tipo}`;
    if (group.items.length < ctx.cfg.digest.max) group.items.push(notice);
  }
  return { periodo: el, desde, hasta: ahora, total: vivos.length, noLeidas: await counterNotices(ctx, usuario), grupos: [...groups.values()] };
}
/** @deprecated Renombrado a `digestNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const digestAvisos = digestNotices;


/** Purgar lo caducado (lo que expiró no se muestra ni se cuenta: se puede borrar). */
export async function purgeExpired(ctx: NotificationsContext): Promise<{ notificaciones: number; avisos: number }> {
  const ahora = moment();
  const notifications = await ctx.controllers.notificaciones.query({ where: { expira_en: { lt: ahora } }, select: ["id"] });
  for (const f of notifications) await ctx.controllers.notificaciones.delete({ id: String(f["id"]) });
  const notices = await ctx.controllers.avisos.query({ where: { expira_en: { lt: ahora } }, select: ["id"] });
  for (const f of notices) await ctx.controllers.avisos.delete({ id: String(f["id"]) });
  return { notificaciones: notifications.length, avisos: notices.length };
}
/** @deprecated Renombrado a `purgeExpired` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const purgarExpirados = purgeExpired;


/** La preferencia efectiva de un canal: la guardada (de la empresa o global) o, si no hay, la del `cfg`. */
async function preferenceOf(ctx: NotificationsContext, usuario: string, channel: string, iempresa: string | null = null): Promise<PreferenceNotice> {
  const propias = await ctx.controllers.preferencias.query({ where: { iusuario: usuario, canal: channel, iempresa }, page: 1, pageSize: 5 });
  const own = propias[0] ? preferenceOfRow(propias[0]) : undefined;
  if (own) return own;
  if (iempresa) {
    const globales = await ctx.controllers.preferencias.query({ where: { iusuario: usuario, canal: channel, iempresa: null }, page: 1, pageSize: 5 });
    const global = globales[0] ? preferenceOfRow(globales[0]) : undefined;
    if (global) return global;
  }
  return porDefault(ctx, usuario, iempresa, channel);
}

/** Las preferencias efectivas del usuario: lo guardado (de su empresa o global) manda sobre lo configurado. */
export async function preferencesNotice(ctx: NotificationsContext, usuario: string, iempresa: string | null = null): Promise<PreferencesNotice> {
  const guardadas = (await ctx.controllers.preferencias.query({ where: { iusuario: usuario }, page: 1, pageSize: 200 })).map((f) => preferenceOfRow(f));
  const porChannel = new Map<string, PreferenceNotice>();
  for (const p of guardadas) {
    const previa = porChannel.get(p.canal);
    // la de la empresa manda sobre la global
    if (!previa || (previa.iempresa === null && p.iempresa !== null)) porChannel.set(p.canal, p);
  }
  const channels = [...new Set([...ctx.cfg.canales, ...porChannel.keys()])];
  const items = channels.map((channel) => porChannel.get(channel) ?? porDefault(ctx, usuario, iempresa, channel));
  return { items, canales: ctx.cfg.canales };
}
/** @deprecated Renombrado a `preferencesNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const preferenciasAviso = preferencesNotice;


/** Guarda (o cambia) la preferencia de un canal del usuario. */
export async function saveNoticePreference(ctx: NotificationsContext, usuario: string, channel: string, input: PreferenceInput, iempresa: string | null = null): Promise<PreferenceNotice> {
  const conocido = ctx.cfg.canales.includes(channel) || CHANNELS_NOTICE.some((c) => c === channel);
  if (!conocido) throw new ValidationError(`El canal "${channel}" no está configurado`);
  const c = ctx.controllers.preferencias;
  const previas = await c.query({ where: { iusuario: usuario, canal: channel, iempresa }, page: 1, pageSize: 5 });
  const previa = previas[0] ? preferenceOfRow(previas[0]) : undefined;
  const ahora = moment();
  const guardada: PreferenceNotice = {
    id: previa?.id ?? idOrdenable(),
    iusuario: usuario,
    iempresa,
    canal: channel,
    origenes: input.origenes !== undefined ? input.origenes : previa?.origenes ?? null,
    tipos: input.tipos !== undefined ? input.tipos : previa?.tipos ?? null,
    bactivo: input.bactivo ?? previa?.bactivo ?? true,
    fhcre: previa?.fhcre ?? ahora,
    fhmod: ahora,
  };
  const data = { ...guardada };
  if (previa) await c.put(data);
  else await c.post(data);
  return guardada;
}

/** Borra la preferencia de un canal del usuario (vuelve a lo configurado). */
export async function deletePreferenceNotice(ctx: NotificationsContext, usuario: string, channel: string): Promise<Deleted> {
  const c = ctx.controllers.preferencias;
  const prefs = await c.query({ where: { iusuario: usuario, canal: channel }, select: ["id"], page: 1, pageSize: 50 });
  for (const f of prefs) await c.delete({ id: String(f["id"]) });
  return { borradas: prefs.length };
}
/** @deprecated Renombrado a `deletePreferenceNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const borrarPreferenciaAviso = deletePreferenceNotice;


/* ── Los silencios (el usuario calla un objeto) ────────────────────────────────────────── */

/** Los silencios del usuario (los objetos de los que no quiere avisos). */
export async function silencesOf(ctx: NotificationsContext, usuario: string): Promise<SilenceNotice[]> {
  const rows = await ctx.controllers.silencios.query({ where: { iusuario: usuario }, orderBy: ["-fhcre"], page: 1, pageSize: 200 });
  return rows.map((f) => silenceOf(f));
}
/** @deprecated Renombrado a `silencesOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const silenciosDe = silencesOf;


/** Silencia un objeto (no habrá avisos de ese objeto para ese usuario). */
export async function silence(ctx: NotificationsContext, usuario: string, input: SilenceInput): Promise<SilenceNotice> {
  const c = ctx.controllers.silencios;
  const previas = await c.query({ where: { iusuario: usuario, tdespacio: input.tdespacio, iref: input.iref }, page: 1, pageSize: 5 });
  const previa = previas[0];
  const id = previa ? String(previa["id"]) : idOrdenable();
  const fhcre = previa && previa["fhcre"] ? dateOf(previa["fhcre"]) : moment();
  if (previa) await c.put({ id, iusuario: usuario, tdespacio: input.tdespacio, iref: input.iref, fhcre });
  else await c.post({ id, iusuario: usuario, tdespacio: input.tdespacio, iref: input.iref, fhcre });
  return { id, iusuario: usuario, tdespacio: input.tdespacio, iref: input.iref, fhcre };
}
/** @deprecated Renombrado a `silence` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const silenciar = silence;


/** Quita el silencio de un objeto (vuelve a recibirse sus avisos). */
export async function removeSilence(ctx: NotificationsContext, usuario: string, input: SilenceInput): Promise<Deleted> {
  const c = ctx.controllers.silencios;
  const previas = await c.query({ where: { iusuario: usuario, tdespacio: input.tdespacio, iref: input.iref }, page: 1, pageSize: 50 });
  for (const f of previas) await c.delete({ id: String(f["id"]) });
  return { borradas: previas.length };
}
/** @deprecated Renombrado a `removeSilence` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const quitarSilencio = removeSilence;


/** ¿El usuario silenció ese objeto? (si sí, sus avisos se guardan pero no se ven ni se avisan en vivo). */
async function silenciadaOf(ctx: NotificationsContext, usuario: string, tdespacio: string | null, iref: string | null): Promise<boolean> {
  if (!tdespacio || !iref) return false;
  const rows = await ctx.controllers.silencios.query({ where: { iusuario: usuario, tdespacio, iref }, page: 1, pageSize: 1 });
  return rows.length > 0;
}

/* ── La campana: crear el aviso y avisar en vivo ───────────────────────────────────────── */

/** Crea un aviso para un usuario (lo llaman los servicios internos) y lo avisa en vivo. */
export async function createNotice(ctx: NotificationsContext, input: CreateNoticeInput): Promise<Aviso> {
  const c = ctx.controllers.avisos;
  const ahora = moment();
  const expires_en = input.expiraEn ?? expiresEnOf(ctx, ahora);
  const silenciada = await silenciadaOf(ctx, input.iusuario, input.tdespacio ?? null, input.iref ?? null);
  const notice: Aviso = {
    id: idNotice(),
    iusuario: input.iusuario,
    iempresa: input.iempresa ?? null,
    iapp: input.iapp ?? null,
    tipo: input.tipo ?? TIPO_NOTICE_POR_DEFAULT,
    verbo: input.verbo ?? null,
    titulo: input.titulo,
    cuerpo: input.cuerpo ?? null,
    enlace: input.enlace ?? enlaceOf(input.tdespacio ?? null, input.iref ?? null),
    icono: input.icono ?? null,
    actores: input.actores?.length ? input.actores.slice(0, ACTORS_MAX) : null,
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
    expira_en: expires_en,
  };
  await c.post({ id: notice.id, iusuario: notice.iusuario, iempresa: notice.iempresa, iapp: notice.iapp, tipo: notice.tipo, verbo: notice.verbo, titulo: notice.titulo, cuerpo: notice.cuerpo, enlace: notice.enlace, icono: notice.icono, actores: notice.actores, tdespacio: notice.tdespacio, iref: notice.iref, prioridad: notice.prioridad, leida_en: null, vista_en: null, archivada_en: null, creada_en: notice.creada_en, origen: notice.origen, datos: notice.datos, silenciada: notice.silenciada, expira_en: notice.expira_en });
  await notifyEnAlive(ctx, notice);
  return { ...notice, resumen: summaryOfActors(notice.actores) };
}
/** @deprecated Renombrado a `createNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearAviso = createNotice;


/**
 * Avisa al consumidor del aviso nuevo (el evento WS «notificacion»). Si el usuario silenció ese
 * objeto, o apagó ese canal o ese tipo, no se avisa en vivo: el aviso queda guardado y lo ve al entrar.
 */
export async function notifyEnAlive(ctx: NotificationsContext, notice: Aviso): Promise<void> {
  if (notice.silenciada) return;
  const pref = await preferenceOf(ctx, notice.iusuario, "inapp", notice.iempresa);
  if (!allowsNotice([pref], "inapp", notice.origen, notice.tipo)) return;
  if (typeof ctx.servicios.alAviso === "function") {
    await ctx.servicios.alAviso(notice);
    return;
  }
  const room = ctx.servicios.sala;
  if (room && typeof room.publicar === "function") {
    room.publicar({ tipo: EVENT_NOTICE, para: [notice.iusuario], datos: { evento: "nueva", aviso: notice } });
  }
}
/** @deprecated Renombrado a `notifyEnAlive` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const avisarEnVivo = notifyEnAlive;


/** El filtro de los avisos que pide la ruta (`cursor`, `limite`, `noLeidas`, `origen` y `tipo`). */
export function filterOfNotices(query: URLSearchParams): FilterNotices {
  const cursor = query.get("cursor");
  const limit = Number(query.get("limite") ?? 0) || undefined;
  const origin = query.get("origen");
  const tipo = query.get("tipo");
  return {
    ...(cursor === null ? {} : { cursor }),
    ...(limit === undefined ? {} : { limite: limit }),
    noLeidas: query.get("noLeidas") === "1" || query.get("noLeidas") === "true",
    ...(origin === null ? {} : { origen: origin }),
    ...(tipo === null ? {} : { tipo }),
  };
}
/** @deprecated Renombrado a `filterOfNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filtroDeAvisos = filterOfNotices;


/** El periodo del digest que pide la ruta (`diario` o `semanal`). */
export function periodOf(query: URLSearchParams): PeriodDigest | undefined {
  const period = query.get("periodo");
  return period === "semanal" ? "semanal" : period === "diario" ? "diario" : undefined;
}
/** @deprecated Renombrado a `periodOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const periodoDe = periodOf;


/** El canal de la ruta de preferencias (en minúsculas). */
export function channelOfPreference(params: Record<string, string>): string { return String(params["canal"] ?? "").trim().toLowerCase(); }
/** @deprecated Renombrado a `channelOfPreference` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const canalDePreferencia = channelOfPreference;


/** El límite de las rutas de listado (si no viene, no se limita). */
export function limitOf(query: URLSearchParams): number | undefined { return Number(query.get("limite") ?? 0) || undefined; }
/** @deprecated Renombrado a `limitOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const limiteDe = limitOf;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `notificationsUserOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const usuarioOfNotifications = notificationsUserOf
/** @deprecated Renombrado a `usuarioOfNotifications` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const usuarioDeNotificaciones = usuarioOfNotifications;
;
/** @deprecated Renombrado a `saveNoticePreference` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const savePreferenceNotice = saveNoticePreference
/** @deprecated Renombrado a `savePreferenceNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const guardarPreferenciaAviso = savePreferenceNotice;
;
