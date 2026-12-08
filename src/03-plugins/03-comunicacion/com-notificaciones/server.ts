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
 * - Para APIs con rutas propias (sin las puertas del registro), `crearNotificaciones()` devuelve el plugin con los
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
 * const notif = crearNotificaciones({ db, services: { alNotificar: (filas) => emitir(filas), enviarPush } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [notif] });
 * await notif.notificar({ destinatarios: ["*"], titulo: "Hay una noticia nueva", iactor: "u7", actor: "Ana" });
 * await notif.crearAviso({ iusuario: "ana", titulo: "Tu pago quedó aprobado", origen: "pago", enlace: "/pagos/7?s=aprobado" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { notificacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";
import { activasDe, bandeja, borrarPreferenciaAviso, contextoDe, contadorAvisos, crearAviso, desuscribir, digestAvisos, empresaActivaDe, guardarPreferenciaAviso, leer, leerAvisos, leerTodasAvisos, listarAvisos, marcarEstado, noLeidas, notificar, preferenciasAviso, purgarExpirados, quitarSilencio, resumenAvisos, silenciar, silenciosDe, suscribir, usuarioDeNotificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/lu/index.ts";
import { type Aviso, type Bandeja, type Bajas, type Borradas, type CrearAvisoInput, type DigestAvisos, type EstadoAvisoInput, type FiltroAvisos, type LeerInput, type Marcadas, type NoLeidas, type Notificacion, type NotificarInput, type PaginaAvisos, type PeriodoDigest, type PreferenciaAviso, type PreferenciaInput, type PreferenciasAviso, type ResumenAvisos, type SilencioAviso, type SilencioInput, type SuscribirInput, type SuscripcionPush, type VerbosAvisos, type VerbosNotificaciones, ZCfgNotificaciones, ZCrearAviso, ZDesuscribir, ZEstadoAviso, ZLeer, ZLeerAvisos, ZNotificar, ZPreferenciaAviso, ZSilencio, ZSuscribir } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/lu/index.ts";

/** JSON del server de notificaciones: `notificacionesPlugin` + handlers con la sesión + verbos de servidor. */
export const notificacionesServer: ServerPluginDef = Obj.insert(notificacionesPlugin, {
  /** La configuración: los canales de la app y sus preferencias por defecto (lo configurado manda si el usuario no guardó nada). */
  cfg: ZCfgNotificaciones,
  /** El MCP de este plugin (lo declara su server): sus entidades y sus procedimientos reales. */
  mcp: { entidades: ["notificaciones", "lecturas", "suscripciones", "avisos", "preferencias", "silencios"], acciones: [], procedimientos: ["bandeja", "leer", "notificar", "suscribir", "desuscribir", "avisos", "contadorAvisos", "resumenAvisos", "digestAvisos", "leerAvisos", "leerTodasAvisos", "marcarEstado", "crearAviso", "purgar", "preferencias", "guardarPreferencia", "borrarPreferencia", "silencios", "silenciar", "quitarSilencio"] },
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
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Bandeja> {
        return bandeja(contextoDe(this), usuarioDeNotificaciones(ctx.session), Number(i.query.get("limite") ?? 50) || 50);
      },
    },
    leer: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Marcadas> {
        const d = validado<LeerInput>(ZLeer, i.body ?? {});
        return leer(contextoDe(this), usuarioDeNotificaciones(ctx.session), d);
      },
    },
    notificar: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Notificacion[]> {
        usuarioDeNotificaciones(ctx.session);
        const d = validado<NotificarInput>(ZNotificar, i.body);
        return notificar(contextoDe(this), d);
      },
    },
    suscribir: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<SuscripcionPush> {
        const d = validado<SuscribirInput>(ZSuscribir, i.body);
        return suscribir(contextoDe(this), usuarioDeNotificaciones(ctx.session), d);
      },
    },
    desuscribir: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Bajas> {
        const d = validado<{ endpoint: string }>(ZDesuscribir, i.body);
        return desuscribir(contextoDe(this), usuarioDeNotificaciones(ctx.session), d.endpoint);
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
          iempresa: await empresaActivaDe(this, i.request, ctx.session ?? null),
        };
        return listarAvisos(contextoDe(this), usuarioDeNotificaciones(ctx.session), filtro);
      },
    },
    contadorAvisos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<NoLeidas> {
        const iempresa = await empresaActivaDe(this, i.request, ctx.session ?? null);
        return { noLeidas: await contadorAvisos(contextoDe(this), usuarioDeNotificaciones(ctx.session), { iempresa }) };
      },
    },
    resumenAvisos: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ResumenAvisos> {
        return resumenAvisos(contextoDe(this), usuarioDeNotificaciones(ctx.session), Number(i.query.get("limite") ?? 0) || undefined);
      },
    },
    digestAvisos: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DigestAvisos> {
        const periodo = i.query.get("periodo") ?? undefined;
        return digestAvisos(contextoDe(this), usuarioDeNotificaciones(ctx.session), periodo === "semanal" ? "semanal" : periodo === "diario" ? "diario" : undefined);
      },
    },
    leerAvisos: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Marcadas> {
        const d = validado<{ ids: string[] }>(ZLeerAvisos, i.body);
        return leerAvisos(contextoDe(this), usuarioDeNotificaciones(ctx.session), d.ids);
      },
    },
    leerTodasAvisos: {
      handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx): Promise<Marcadas> {
        return leerTodasAvisos(contextoDe(this), usuarioDeNotificaciones(ctx.session));
      },
    },
    marcarEstado: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Marcadas> {
        const d = validado<EstadoAvisoInput>(ZEstadoAviso, i.body);
        return marcarEstado(contextoDe(this), usuarioDeNotificaciones(ctx.session), d);
      },
    },
    crearAviso: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Aviso> {
        usuarioDeNotificaciones(ctx.session);
        const d = validado<CrearAvisoInput>(ZCrearAviso, i.body);
        return crearAviso(contextoDe(this), d);
      },
    },
    purgar: {
      handler(this: ServerPlugin, _i: ExtraRouteInput, _ctx: ServerCtx): Promise<{ notificaciones: number; avisos: number }> {
        return purgarExpirados(contextoDe(this));
      },
    },
    preferencias: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PreferenciasAviso> {
        const iempresa = await empresaActivaDe(this, i.request, ctx.session ?? null);
        return preferenciasAviso(contextoDe(this), usuarioDeNotificaciones(ctx.session), iempresa);
      },
    },
    guardarPreferencia: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PreferenciaAviso> {
        const canal = String(i.params["canal"] ?? "").trim().toLowerCase();
        const d = validado<PreferenciaInput>(ZPreferenciaAviso, i.body);
        const iempresa = await empresaActivaDe(this, i.request, ctx.session ?? null);
        return guardarPreferenciaAviso(contextoDe(this), usuarioDeNotificaciones(ctx.session), canal, d, iempresa);
      },
    },
    borrarPreferencia: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Borradas> {
        const canal = String(i.params["canal"] ?? "").trim().toLowerCase();
        return borrarPreferenciaAviso(contextoDe(this), usuarioDeNotificaciones(ctx.session), canal);
      },
    },
    silencios: {
      handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx): Promise<SilencioAviso[]> {
        return silenciosDe(contextoDe(this), usuarioDeNotificaciones(ctx.session));
      },
    },
    silenciar: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<SilencioAviso> {
        const d = validado<SilencioInput>(ZSilencio, i.body);
        return silenciar(contextoDe(this), usuarioDeNotificaciones(ctx.session), d);
      },
    },
    quitarSilencio: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Borradas> {
        const d = validado<SilencioInput>(ZSilencio, i.body);
        return quitarSilencio(contextoDe(this), usuarioDeNotificaciones(ctx.session), d);
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP): sustituyen a los `ops` de cliente. */
  setup(this: ServerPlugin) {
    this["notificar"] = (input: NotificarInput) => notificar(contextoDe(this), validado<NotificarInput>(ZNotificar, input));
    this["bandeja"] = (usuario: string, limite?: number) => bandeja(contextoDe(this), usuario, limite);
    this["leer"] = (usuario: string, input: LeerInput) => leer(contextoDe(this), usuario, validado<LeerInput>(ZLeer, input ?? {}));
    this["noLeidas"] = (usuario: string) => noLeidas(contextoDe(this), usuario);
    this["suscribir"] = (usuario: string, input: SuscribirInput) => suscribir(contextoDe(this), usuario, validado<SuscribirInput>(ZSuscribir, input));
    this["desuscribir"] = (usuario: string, endpoint: string) => desuscribir(contextoDe(this), usuario, endpoint);
    this["suscripciones"] = (usuario: string) => activasDe(contextoDe(this), [usuario]);
    /* la campana */
    this["crearAviso"] = (input: CrearAvisoInput) => crearAviso(contextoDe(this), validado<CrearAvisoInput>(ZCrearAviso, input));
    this["avisos"] = (usuario: string, filtro?: FiltroAvisos) => listarAvisos(contextoDe(this), usuario, filtro);
    this["contadorAvisos"] = (usuario: string, filtro?: FiltroAvisos) => contadorAvisos(contextoDe(this), usuario, filtro);
    this["leerAvisos"] = (usuario: string, ids: string[]) => leerAvisos(contextoDe(this), usuario, ids);
    this["leerTodasAvisos"] = (usuario: string) => leerTodasAvisos(contextoDe(this), usuario);
    this["marcarEstado"] = (usuario: string, input: EstadoAvisoInput) => marcarEstado(contextoDe(this), usuario, validado<EstadoAvisoInput>(ZEstadoAviso, input));
    this["resumenAvisos"] = (usuario: string, limite?: number) => resumenAvisos(contextoDe(this), usuario, limite);
    this["digestAvisos"] = (usuario: string, periodo?: PeriodoDigest) => digestAvisos(contextoDe(this), usuario, periodo);
    this["preferencias"] = (usuario: string, iempresa?: string | null) => preferenciasAviso(contextoDe(this), usuario, iempresa ?? null);
    this["guardarPreferencia"] = (usuario: string, canal: string, input: PreferenciaInput, iempresa?: string | null) => guardarPreferenciaAviso(contextoDe(this), usuario, canal, validado<PreferenciaInput>(ZPreferenciaAviso, input), iempresa ?? null);
    this["borrarPreferencia"] = (usuario: string, canal: string) => borrarPreferenciaAviso(contextoDe(this), usuario, canal);
    this["silenciar"] = (usuario: string, input: SilencioInput) => silenciar(contextoDe(this), usuario, validado<SilencioInput>(ZSilencio, input));
    this["quitarSilencio"] = (usuario: string, input: SilencioInput) => quitarSilencio(contextoDe(this), usuario, validado<SilencioInput>(ZSilencio, input));
    this["silencios"] = (usuario: string) => silenciosDe(contextoDe(this), usuario);
    this["purgarExpirados"] = () => purgarExpirados(contextoDe(this));
  },
  /** Crea sus tablas y les suma las columnas nuevas (idempotente): sirve también sin router. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;

/** `createServer(notificacionesServer, runtime)` con los verbos tipados (`services.alNotificar` y `enviarPush` opcionales). */
export function crearNotificaciones(runtime: ServerPluginRuntime): ServerPlugin & VerbosNotificaciones & VerbosAvisos {
  return createServer(notificacionesServer, runtime) as ServerPlugin & VerbosNotificaciones & VerbosAvisos;
}
