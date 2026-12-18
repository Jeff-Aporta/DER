/**
 * Plugin de notificaciones (server): el transversal con sus particularidades inyectadas. Aquí sólo hay CABLEADO: los
 * handlers de las rutas, los índices de las tablas, los verbos, la semilla y la definición de su MCP. Las reglas viven
 * en `lu/` (la lógica y el puente con el server).
 *
 * - El destinatario de la bandeja, de `leer` y de las suscripciones es la sesión (`ctx.session.id`).
 * - `*` = para todos: una sola fila, y el estado (vista/leída/archivada) se guarda por usuario en `com_lecturas`.
 * - Crear (`notificar`) queda tras la puerta `permissions` del consumidor (la ruta es `protected`).
 * - Tiempo real dentro de la app: `services.alNotificar(filas)` tras crear (SSE, WebSocket…).
 * - Push fuera de la app: `services.enviarPush(suscripcion, notificacion)` por cada suscripción activa del
 *   destinatario. El consumidor implementa el envío: Web Push con VAPID en el navegador, FCM (Capacitor) en Android.
 *   Si responde «caducada», la suscripción se desactiva. Sin el servicio, no se envía nada.
 * - Para APIs con rutas propias (sin las puertas del registro), `createNotifications()` devuelve el plugin con los
 *   verbos como métodos: `notificar`, `bandeja`, `leer`, `noLeidas`, `suscribir`, `desuscribir`, `suscripciones`.
 *   Las tablas se crean (y se les suman columnas nuevas) con `router.seed()` o `plugin.seed()`.
 *
 * LA CAMPANA: avisos POR USUARIO en `com_avisos` y sus preferencias en `com_preferencias`.
 * - `avisos(usuario, filtro?)`: los avisos del usuario, los más recientes primero, paginados por cursor opaco.
 * - `contadorAvisos(usuario)`: cuántas no ha leído (la cuenta de la campana).
 * - `leerAvisos(usuario, ids)` / `leerTodasAvisos(usuario)`: marcar leídos (sólo los suyos).
 * - `marcarEstado(usuario, {ids, accion})`: ver, leer o archivar unos avisos (el estado es del usuario).
 * - `crearAviso(input)`: los crean los servicios internos (tiquetes, pagos, errores, mensajes…); guarda siempre,
 *   vaya o no el usuario conectado.
 * - `resumenAvisos(usuario)`: lo que recibe quien se conecta: el conteo y las perdidas.
 * - `digestAvisos(usuario, periodo?)`: lo acumulado, agrupado por tipo y origen (lo que se envía en vez de N avisos).
 * - `preferencias(usuario)` / `guardarPreferencia` / `borrarPreferencia`: la configuración del usuario por canal y tipo.
 * - `silenciar` / `quitarSilencio` / `silencios`: los objetos que el usuario silencia (de ellos no hay avisos).
 * - `purgarExpirados()`: borra lo que caducó (la expiración).
 * - En vivo: `services.alAviso(aviso)` (o `services.sala.publicar({tipo:"notificacion", …})` si no das `alAviso`).
 *   Si el usuario silenció ese objeto, o apagó ese canal o ese tipo, no se avisa en vivo (el aviso queda guardado).
 *
 * ```ts
 * const notif = createNotifications({ db, services: { alNotificar: (filas) => emitir(filas), enviarPush } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [notif] });
 * await notif.notificar({ destinatarios: ["*"], titulo: "Hay una noticia nueva", iactor: "u7", actor: "Ana" });
 * await notif.crearAviso({ iusuario: "ana", titulo: "Tu pago quedó aprobado", origen: "pago", enlace: "/pagos/7?s=aprobado" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { notificationsPlugin } from "./client.ts";
import { contextOf, companyActivaOf } from "./fns/context.ts";
import { activasOf, inbox, deletePreferenceNotice, channelOfPreference, counterNotices, createNotice, unsubscribe, digestNotices, filterOfNotices, saveNoticePreference, leer, readNotices, readTodasNotices, limitOf, listNotices, markState, noRead, notificar, periodOf, preferencesNotice, purgeExpired, removeSilence, summaryNotices, silence, silencesOf, subscribe, notificationsUserOf } from "./fns/logic.ts";
import { RENAMES_NOTIFICATIONS } from "./schemas.ts";
import { ZNotificationsConfig, ZCreateNotice, ZUnsubscribe, ZStateNotice, ZRead, ZReadNotices, ZNotificar, ZPreferenceNotice, ZSilence, ZSubscribe, MCP_NOTIFICATIONS, LIMIT_INBOX_POR_DEFAULT } from "./schemas.ts";
import type { Aviso, Inbox, Drops, Deleted, CreateNoticeInput, DigestNotices, StateNoticeInput, FilterNotices, ReadInput, Marked, NoRead, Notification, NotificarInput, PageNotices, PeriodDigest, PreferenceNotice, PreferenceInput, PreferencesNotice, SummaryNotices, SilenceNotice, SilenceInput, SubscribeInput, PushSubscription } from "./schemas.ts";

export * from "./client.ts";
export * from "./fns/logic.ts";
export { createNotifications } from "./fns/factory.ts";

/** JSON del server de notificaciones: `notificationsPlugin` + handlers con la sesión + verbos de servidor. */
export const notificationsServer: ServerPluginDef = Obj.insert(notificationsPlugin, {
  renombres: RENAMES_NOTIFICATIONS,
  mcp: MCP_NOTIFICATIONS,
  /** La configuración: los canales de la app y sus preferencias por defecto (lo configurado manda si el usuario no guardó nada). */
  cfg: ZNotificationsConfig,
  /** El MCP de este plugin (lo declara su server): sus entidades y sus procedimientos reales. */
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
    silencios: {
      indexes: [{ columns: ["iusuario", "tdespacio", "iref"], name: "ix_com_silencios_objeto" }],
    },
  },
  irregularPaths: {
    bandeja: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Inbox> {
        return inbox(contextOf(this), notificationsUserOf(ctx.session), limitOf(i.query) ?? LIMIT_INBOX_POR_DEFAULT);
      },
    },
    leer: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Marked> {
        const d = validado<ReadInput>(ZRead, i.body ?? {});
        return leer(contextOf(this), notificationsUserOf(ctx.session), d);
      },
    },
    notificar: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Notification[]> {
        notificationsUserOf(ctx.session);
        const d = validado<NotificarInput>(ZNotificar, i.body);
        return notificar(contextOf(this), d);
      },
    },
    suscribir: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PushSubscription> {
        const d = validado<SubscribeInput>(ZSubscribe, i.body);
        return subscribe(contextOf(this), notificationsUserOf(ctx.session), d);
      },
    },
    desuscribir: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Drops> {
        const d = validado<{ endpoint: string }>(ZUnsubscribe, i.body);
        return unsubscribe(contextOf(this), notificationsUserOf(ctx.session), d.endpoint);
      },
    },
    /* ── la campana (avisos por usuario) ── */
    avisos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PageNotices> {
        const filter = filterOfNotices(i.query);
        filter.iempresa = await companyActivaOf(this, i.request, ctx.session ?? null);
        return listNotices(contextOf(this), notificationsUserOf(ctx.session), filter);
      },
    },
    contadorAvisos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<NoRead> {
        const iempresa = await companyActivaOf(this, i.request, ctx.session ?? null);
        return { noLeidas: await counterNotices(contextOf(this), notificationsUserOf(ctx.session), { iempresa }) };
      },
    },
    resumenAvisos: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<SummaryNotices> {
        return summaryNotices(contextOf(this), notificationsUserOf(ctx.session), limitOf(i.query));
      },
    },
    digestAvisos: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DigestNotices> {
        return digestNotices(contextOf(this), notificationsUserOf(ctx.session), periodOf(i.query));
      },
    },
    leerAvisos: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Marked> {
        const d = validado<{ ids: string[] }>(ZReadNotices, i.body);
        return readNotices(contextOf(this), notificationsUserOf(ctx.session), d.ids);
      },
    },
    leerTodasAvisos: {
      handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx): Promise<Marked> {
        return readTodasNotices(contextOf(this), notificationsUserOf(ctx.session));
      },
    },
    marcarEstado: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Marked> {
        const d = validado<StateNoticeInput>(ZStateNotice, i.body);
        return markState(contextOf(this), notificationsUserOf(ctx.session), d);
      },
    },
    crearAviso: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Aviso> {
        notificationsUserOf(ctx.session);
        const d = validado<CreateNoticeInput>(ZCreateNotice, i.body);
        return createNotice(contextOf(this), d);
      },
    },
    purgar: {
      handler(this: ServerPlugin, _i: ExtraRouteInput, _ctx: ServerCtx): Promise<{ notificaciones: number; avisos: number }> {
        return purgeExpired(contextOf(this));
      },
    },
    preferencias: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PreferencesNotice> {
        const iempresa = await companyActivaOf(this, i.request, ctx.session ?? null);
        return preferencesNotice(contextOf(this), notificationsUserOf(ctx.session), iempresa);
      },
    },
    guardarPreferencia: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PreferenceNotice> {
        const channel = channelOfPreference(i.params);
        const d = validado<PreferenceInput>(ZPreferenceNotice, i.body);
        const iempresa = await companyActivaOf(this, i.request, ctx.session ?? null);
        return saveNoticePreference(contextOf(this), notificationsUserOf(ctx.session), channel, d, iempresa);
      },
    },
    borrarPreferencia: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Deleted> {
        const channel = channelOfPreference(i.params);
        return deletePreferenceNotice(contextOf(this), notificationsUserOf(ctx.session), channel);
      },
    },
    silencios: {
      handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx): Promise<SilenceNotice[]> {
        return silencesOf(contextOf(this), notificationsUserOf(ctx.session));
      },
    },
    silenciar: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<SilenceNotice> {
        const d = validado<SilenceInput>(ZSilence, i.body);
        return silence(contextOf(this), notificationsUserOf(ctx.session), d);
      },
    },
    quitarSilencio: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Deleted> {
        const d = validado<SilenceInput>(ZSilence, i.body);
        return removeSilence(contextOf(this), notificationsUserOf(ctx.session), d);
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP): sustituyen a las acciones de cliente. */
  setup(this: ServerPlugin) {
    this["notificar"] = (input: NotificarInput) => notificar(contextOf(this), validado<NotificarInput>(ZNotificar, input));
    this["bandeja"] = (usuario: string, limit?: number) => inbox(contextOf(this), usuario, limit);
    this["leer"] = (usuario: string, input: ReadInput) => leer(contextOf(this), usuario, validado<ReadInput>(ZRead, input ?? {}));
    this["noLeidas"] = (usuario: string) => noRead(contextOf(this), usuario);
    this["suscribir"] = (usuario: string, input: SubscribeInput) => subscribe(contextOf(this), usuario, validado<SubscribeInput>(ZSubscribe, input));
    this["desuscribir"] = (usuario: string, endpoint: string) => unsubscribe(contextOf(this), usuario, endpoint);
    this["suscripciones"] = (usuario: string) => activasOf(contextOf(this), [usuario]);
    /* la campana */
    this["crearAviso"] = (input: CreateNoticeInput) => createNotice(contextOf(this), validado<CreateNoticeInput>(ZCreateNotice, input));
    this["avisos"] = (usuario: string, filter?: FilterNotices) => listNotices(contextOf(this), usuario, filter);
    this["contadorAvisos"] = (usuario: string, filter?: FilterNotices) => counterNotices(contextOf(this), usuario, filter);
    this["leerAvisos"] = (usuario: string, ids: string[]) => readNotices(contextOf(this), usuario, ids);
    this["leerTodasAvisos"] = (usuario: string) => readTodasNotices(contextOf(this), usuario);
    this["marcarEstado"] = (usuario: string, input: StateNoticeInput) => markState(contextOf(this), usuario, validado<StateNoticeInput>(ZStateNotice, input));
    this["resumenAvisos"] = (usuario: string, limit?: number) => summaryNotices(contextOf(this), usuario, limit);
    this["digestAvisos"] = (usuario: string, period?: PeriodDigest) => digestNotices(contextOf(this), usuario, period);
    this["preferencias"] = (usuario: string, iempresa?: string | null) => preferencesNotice(contextOf(this), usuario, iempresa ?? null);
    this["guardarPreferencia"] = (usuario: string, channel: string, input: PreferenceInput, iempresa?: string | null) => saveNoticePreference(contextOf(this), usuario, channel, validado<PreferenceInput>(ZPreferenceNotice, input), iempresa ?? null);
    this["borrarPreferencia"] = (usuario: string, channel: string) => deletePreferenceNotice(contextOf(this), usuario, channel);
    this["silenciar"] = (usuario: string, input: SilenceInput) => silence(contextOf(this), usuario, validado<SilenceInput>(ZSilence, input));
    this["quitarSilencio"] = (usuario: string, input: SilenceInput) => removeSilence(contextOf(this), usuario, validado<SilenceInput>(ZSilence, input));
    this["silencios"] = (usuario: string) => silencesOf(contextOf(this), usuario);
    this["purgarExpirados"] = () => purgeExpired(contextOf(this));
  },
  /** Crea sus tablas y les suma las columnas nuevas (idempotente): sirve también sin router. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `notificationsServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const notificacionesServer = notificationsServer;
