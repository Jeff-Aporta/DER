/**
 * Plugin de notificaciones: el JSON TRANSVERSAL. El modelo es el de una red social (tipo Facebook): el destinatario,
 * los actores agrupados ("Ana y 3 más"), el verbo, el objeto (`tdespacio` + `iref`), el enlace profundo, y el estado
 * del usuario ante el aviso (vista / leída / archivada). Con contador de no leídas, preferencias por tipo y canal,
 * silencio de un objeto, digest, tiempo real (el evento «notificacion» del WebSocket) y expiración.
 *
 *   notificaciones_notificaciones (id, iusuario, iactor, actor, actores, titulo, texto, tipo, verbo, enlace,
 *                                   tdespacio, iref, leida, vista_en, archivada_en, expira_en, fhcre)
 *   notificaciones_lecturas       (inotificacion, iusuario, vista_en, leida_en, archivada_en, fhcre)
 *                                  ← el estado del usuario ante las notificaciones para todos (`*`)
 *   notificaciones_suscripciones  (id, iusuario, canal, endpoint, claves, agente, activa, fhcre) ← webpush / fcm
 *   notificaciones_avisos         (id, iusuario, iempresa, iapp, tipo, verbo, titulo, cuerpo, enlace, icono, actores,
 *                                  tdespacio, iref, prioridad, leida_en, vista_en, archivada_en, creada_en, origen,
 *                                  datos, silenciada, expira_en)  ← LA CAMPANA: un aviso por usuario
 *   notificaciones_preferencias    (id, iusuario, iempresa, canal, origenes, tipos, bactivo, fhcre, fhmod)
 *                                  ← por usuario, canal y tipo
 *   notificaciones_silencios      (id, iusuario, tdespacio, iref, fhcre) ← los objetos que el usuario silencia
 *
 * Rutas (irregulares: las tablas nunca se publican por CRUD, cada quien ve solo lo suyo): `GET notificaciones/bandeja`,
 * `POST notificaciones/leer`, `POST notificaciones/notificar` (quién puede lo decide la puerta `permissions` del
 * consumidor), `POST notificaciones/suscribir` y `POST notificaciones/desuscribir`.
 *
 * Y la campana (por usuario): `GET notificaciones/avisos` (paginado por cursor, lo más reciente primero),
 * `GET notificaciones/avisos/contador`, `GET notificaciones/avisos/resumen` (el conteo y las perdidas al conectarse),
 * `GET notificaciones/avisos/digest` (lo acumulado, agrupado), `POST notificaciones/avisos/leer`,
 * `POST notificaciones/avisos/leer-todas`, `POST notificaciones/avisos/estado` (ver / leer / archivar),
 * `POST notificaciones/avisos` (crear: lo usan los servicios internos), `POST notificaciones/purgar` (lo caducado) y
 * las preferencias `GET/PUT/DELETE notificaciones/preferencias[/{canal}]` y los silencios
 * `GET notificaciones/silencios`, `POST/DELETE notificaciones/silenciar`.
 *
 * ```ts
 * const notif = createClient(notificationsPlugin, { baseUrl: "/api", headers: auth.headers });
 * const { items, noLeidas } = await notif.bandeja();
 * await notif.leer({ todas: true });
 * const pagina = await notif.avisos({ limite: 20 });   // la campana
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import { list, nonNullable, pk, security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import { BASE_HIDDEN } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { CHANNEL_PUSH_POR_DEFAULT, CHANNELS_PUSH, ORIGIN_NOTICE_POR_DEFAULT, ORIGINS_NOTICE, PRIORITY_NOTICE_POR_DEFAULT, PRIORITIES_NOTICE, TIPO_NOTICE_POR_DEFAULT, VERBS_NOTICE, ZCreateNotice, ZUnsubscribe, ZStateNotice, ZRead, ZReadNotices, ZNotificar, ZPreferenceNotice, ZSilence, ZSubscribe } from "./schemas.ts";
import type { Aviso, Inbox, Drops, Deleted, CreateNoticeInput, DigestNotices, StateNoticeInput, FilterNotices, ReadInput, Marked, NoRead, Notification, NotificarInput, PageNotices, PreferenceNotice, PreferenceInput, PreferencesNotice, SummaryNotices, SilenceNotice, SilenceInput, SubscribeInput, PushSubscription } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/logic.ts";

/** JSON transversal de notificaciones: las entidades `notificaciones`, `lecturas` y `suscripciones` y sus paths. */
export const notificationsPlugin: PluginDef = {
  name: "notificaciones",
  description: "Notificaciones tipo red social: avisos a un usuario o a todos, con actores agrupados, estados de vista, lectura y archivado, campana por usuario, preferencias, silencios y suscripciones push.",
  singular: "notificacion",
  plural: "notificaciones",
  groups: {
    difusion: { name: "Difusión", description: "Notificaciones para uno o para todos los usuarios y el estado de lectura de cada quien." },
    campana: { name: "Campana", description: "Avisos por usuario que alimentan la campana, con contador y estados." },
    preferencias: { name: "Preferencias y entrega", description: "Lo que cada usuario decide recibir (preferencias, silencios) y los dispositivos push donde se entrega." },
  },
  entities: {
    notificaciones: {
      description: "Notificación difundida por el sistema: una fila por destinatario, o una sola con `*` para todos, con actor, verbo y objeto.",
      groups: ["difusion"],
      name: "@name.notificacion",
      singular: "@singular",
      plural: "@plural",
      table: "com_notificaciones",
      ...BASE_HIDDEN,
      schema: {
        description: "Notificaciones dirigidas a un usuario o a todos, con el modelo de una red social (actores, verbo, objeto y estados).",
        columns: {
          id: { type: "string", pk, length: 40, listar: list, description: "Identificador único de la notificación." },
          iusuario: { type: "string", length: 120, nonNullable, listar: list, description: "Destinatario de la notificación; `*` significa que es para todos los usuarios (una sola fila)." },
          iactor: { type: "string", length: 120, description: "Identificador de quien provocó la notificación (el actor principal)." },
          actor: { type: "string", length: 120, listar: list, description: "Nombre visible del actor principal, para mostrarlo sin consultar otra tabla." },
          actores: { type: "json", description: "Actores agrupados (hasta 5, con su avatar) para armar resúmenes como «Ana y 3 más»." },
          titulo: { type: "string", length: 160, nonNullable, listar: list, description: "Título corto de la notificación que se muestra en la bandeja." },
          texto: { type: "text", description: "Texto largo opcional con el detalle de la notificación." },
          tipo: { type: "string", length: 40, default: TIPO_NOTICE_POR_DEFAULT, listar: list, description: "Tipo de notificación, texto libre; `info` por defecto." },
          verbo: { type: "string", length: 40, enum: VERBS_NOTICE, description: "Lo que hizo el actor sobre el objeto (comentó, reaccionó, publicó, respondió, mencionó, asignó, cambió, solicitó, invitó o añadió)." },
          enlace: { type: "string", length: 300, description: "Enlace profundo hacia el objeto; lo interpreta el front." },
          tdespacio: { type: "string", length: 60, description: "Tipo de contexto del objeto al que se refiere la notificación (relación abierta, sin FK)." },
          iref: { type: "string", length: 120, description: "Identificador del objeto al que se refiere la notificación dentro de su tipo de contexto." },
          leida: { type: "datetime", listar: list, description: "Fecha y hora en que se leyó; sirve de estado de lectura para las notificaciones dirigidas a un usuario." },
          vista_en: { type: "datetime", description: "Fecha y hora en que el usuario vio la notificación en la bandeja, sin necesariamente abrirla." },
          archivada_en: { type: "datetime", description: "Fecha y hora en que el usuario la archivó; lo archivado no cuenta como pendiente." },
          expira_en: { type: "datetime", description: "Fecha y hora a partir de la cual la notificación caduca y puede purgarse." },
          fhcre: { type: "datetime", nonNullable, listar: list, description: "Fecha y hora de creación de la notificación." },
        },
      },
    },
    lecturas: {
      description: "Estado propio de cada usuario ante una notificación para todos (`*`): vista, leída o archivada.",
      groups: ["difusion"],
      name: "@name.lectura",
      singular: "lectura",
      plural: "lecturas",
      table: "com_lecturas",
      ...BASE_HIDDEN,
      schema: {
        description: "Una fila por usuario y notificación para todos, con su vista, lectura y archivado propios.",
        columns: {
          inotificacion: { type: "string", pk, length: 40, description: "Notificación para todos (`*`) cuyo estado se registra." },
          iusuario: { type: "string", pk, length: 120, description: "Usuario que tiene su propio estado ante esa notificación." },
          vista_en: { type: "datetime", description: "Fecha y hora en que ese usuario vio la notificación." },
          leida_en: { type: "datetime", description: "Fecha y hora en que ese usuario la leyó." },
          archivada_en: { type: "datetime", description: "Fecha y hora en que ese usuario la archivó." },
          fhcre: { type: "datetime", nonNullable, description: "Fecha y hora en que se creó el registro de lectura." },
        },
      },
    },
    suscripciones: {
      description: "Dispositivo de un usuario suscrito al envío push, por navegador (webpush) o móvil (fcm).",
      groups: ["preferencias"],
      name: "@name.suscripcion",
      singular: "suscripcion",
      plural: "suscripciones",
      table: "com_suscripciones",
      ...BASE_HIDDEN,
      schema: {
        description: "Suscripciones push por usuario y dispositivo; una respuesta de caducada las desactiva.",
        columns: {
          id: { type: "string", pk, length: 64, description: "Identificador de la suscripción de este dispositivo." },
          iusuario: { type: "string", length: 120, nonNullable, description: "Usuario dueño del dispositivo suscrito." },
          canal: { type: "string", enum: CHANNELS_PUSH, default: CHANNEL_PUSH_POR_DEFAULT, description: "Canal de envío push: `webpush` (navegador con VAPID) o `fcm` (móvil con Capacitor)." },
          endpoint: { type: "string", length: 1000, nonNullable, description: "Dirección del servicio push del dispositivo; identifica la suscripción y evita duplicados." },
          claves: { type: "json", description: "Claves de cifrado de la suscripción push, tal como las entrega el navegador." },
          agente: { type: "string", length: 200, description: "Descripción del navegador o dispositivo que se suscribió (user agent)." },
          activa: { type: "bool", default: true, description: "Si la suscripción sigue vigente; se desactiva cuando el servicio push responde que caducó." },
          fhcre: { type: "datetime", nonNullable, description: "Fecha y hora en que se registró la suscripción." },
        },
      },
    },
    /** La campana: una fila por aviso de un usuario (lo ve sólo él). */
    avisos: {
      description: "La campana: un aviso por usuario, con su lectura, prioridad, origen y datos propios; solo lo ve su dueño.",
      groups: ["campana"],
      name: "@name.aviso",
      singular: "aviso",
      plural: "avisos",
      table: "com_avisos",
      ...BASE_HIDDEN,
      maxPageSize: 2000,
      schema: {
        description: "Avisos de la campana, una fila por usuario y aviso, con estados de vista, lectura y archivado.",
        columns: {
          id: { type: "string", pk, length: 40, listar: list, description: "Identificador único del aviso." },
          iusuario: { type: "string", length: 120, nonNullable, description: "Usuario al que pertenece el aviso; solo él lo ve en su campana." },
          iempresa: { type: "string", length: 120, description: "Empresa (inquilino) en cuyo contexto se generó el aviso." },
          iapp: { type: "string", length: 120, description: "Aplicación en cuyo contexto se generó el aviso." },
          tipo: { type: "string", length: 40, default: TIPO_NOTICE_POR_DEFAULT, listar: list, description: "Tipo del aviso, texto libre usado por las preferencias; `info` por defecto." },
          verbo: { type: "string", length: 40, enum: VERBS_NOTICE, description: "Lo que hizo el actor sobre el objeto (comentó, reaccionó, publicó, respondió, mencionó, asignó, cambió, solicitó, invitó o añadió)." },
          titulo: { type: "string", length: 160, nonNullable, listar: list, description: "Título corto del aviso que se muestra en la campana." },
          cuerpo: { type: "text", description: "Texto largo opcional con el detalle del aviso." },
          enlace: { type: "string", length: 500, description: "Enlace profundo hacia el objeto; si no viene, se arma con el objeto (`/<espacio>/<ref>`)." },
          icono: { type: "string", length: 120, description: "Nombre del icono con que el front pinta el aviso." },
          actores: { type: "json", description: "Actores agrupados (hasta 5, con su avatar) para armar resúmenes como «Ana y 3 más»." },
          tdespacio: { type: "string", length: 60, description: "Tipo de contexto del objeto al que se refiere el aviso (relación abierta, sin FK)." },
          iref: { type: "string", length: 120, description: "Identificador del objeto al que se refiere el aviso dentro de su tipo de contexto." },
          prioridad: { type: "string", enum: PRIORITIES_NOTICE, default: PRIORITY_NOTICE_POR_DEFAULT, listar: list, description: "Prioridad del aviso: `baja`, `normal` (por defecto) o `alta`." },
          leida_en: { type: "datetime", listar: list, description: "Fecha y hora en que el usuario leyó el aviso; vacío significa que está sin leer." },
          vista_en: { type: "datetime", description: "Fecha y hora en que el usuario vio el aviso en la campana." },
          archivada_en: { type: "datetime", description: "Fecha y hora en que el usuario archivó el aviso; lo archivado no sale ni cuenta." },
          creada_en: { type: "datetime", nonNullable, listar: list, description: "Fecha y hora de creación del aviso; ordena la campana (lo más reciente primero)." },
          origen: { type: "string", enum: ORIGINS_NOTICE, default: ORIGIN_NOTICE_POR_DEFAULT, listar: list, orden: 5, description: "Módulo que generó el aviso: `tiquete`, `pago`, `error`, `mensaje` o `sistema` (por defecto)." },
          datos: { type: "json", description: "Datos libres en JSON que el origen adjunta al aviso." },
          silenciada: { type: "bool", default: false, description: "Si el aviso se guardó marcado como silenciado porque el usuario silenció su objeto; no se ve, no cuenta ni se avisa en vivo." },
          expira_en: { type: "datetime", description: "Fecha y hora a partir de la cual el aviso caduca y se purga." },
        },
      },
    },
    /** Las preferencias de notificación de un usuario, por canal y por tipo (la configuración de su campana). */
    preferencias: {
      description: "Preferencias de aviso de un usuario por canal: qué orígenes y tipos quiere recibir.",
      groups: ["preferencias"],
      name: "@name.preferencia",
      singular: "preferencia",
      plural: "preferencias",
      table: "com_preferencias",
      ...BASE_HIDDEN,
      schema: {
        description: "Configuración de la campana por usuario y canal, con los orígenes y tipos permitidos.",
        columns: {
          id: { type: "string", pk, length: 40, listar: list, description: "Identificador de la preferencia." },
          iusuario: { type: "string", length: 120, nonNullable, listar: list, description: "Usuario al que pertenece la preferencia." },
          iempresa: { type: "string", length: 120, description: "Empresa (inquilino) a la que aplica la preferencia." },
          canal: { type: "string", length: 40, nonNullable, listar: list, description: "Canal de entrega al que aplica la preferencia (por ejemplo el de la campana o un push)." },
          origenes: { type: "json", listar: list, description: "Lista JSON de los orígenes de aviso que el usuario quiere recibir por este canal." },
          tipos: { type: "json", listar: list, description: "Lista JSON de los tipos de aviso que el usuario quiere recibir por este canal." },
          bactivo: { type: "bool", default: true, listar: list, description: "Si el canal está activo para el usuario; verdadero por defecto." },
          fhcre: { type: "datetime", nonNullable, description: "Fecha y hora de creación de la preferencia." },
          fhmod: { type: "datetime", listar: list, description: "Fecha y hora de la última modificación de la preferencia." },
        },
      },
    },
    /** Los objetos que el usuario silencia: de ellos no llegan avisos. */
    silencios: {
      description: "Objeto que un usuario silencia: de él ya no llegan avisos.",
      groups: ["preferencias"],
      name: "@name.silencio",
      singular: "silencio",
      plural: "silencios",
      table: "com_silencios",
      ...BASE_HIDDEN,
      schema: {
        description: "Objetos silenciados por cada usuario, identificados por su tipo de contexto y referencia.",
        columns: {
          id: { type: "string", pk, length: 40, listar: list, description: "Identificador del silencio." },
          iusuario: { type: "string", length: 120, nonNullable, listar: list, description: "Usuario que silenció el objeto." },
          tdespacio: { type: "string", length: 60, nonNullable, listar: list, description: "Tipo de contexto del objeto silenciado." },
          iref: { type: "string", length: 120, nonNullable, listar: list, description: "Identificador del objeto silenciado dentro de su tipo de contexto." },
          fhcre: { type: "datetime", nonNullable, listar: list, description: "Fecha y hora en que se silenció el objeto." },
        },
      },
    },
  },
  irregularPaths: {
    bandeja: {
      description: "Devuelve las últimas notificaciones de la sesión (propias y para todos) y cuántas no ha leído.",
      method: "GET",
      path: "@plural/bandeja",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/bandeja`: las últimas de la sesión (propias y para todos) y cuántas no ha leído. */
        fn: function bandeja(this: ClientPlugin): Promise<Inbox> { return this.call<Inbox>("bandeja"); },
      },
    },
    leer: {
      description: "Marca como leídas unas notificaciones por sus `ids` o todas con `todas: true`.",
      method: "POST",
      path: "@plural/leer",
      security: "protected",
      zod: ZRead,
      returns: "json",
      action: {
        /** `POST notificaciones/leer`: marca leídas unas (`ids`) o todas (`todas: true`). */
        fn: function leer(this: ClientPlugin, input: ReadInput): Promise<Marked> {
          return this.call<Marked>("leer", input);
        },
      },
    },
    notificar: {
      description: "Crea una notificación por destinatario (`*` para todos); quién puede hacerlo lo decide la puerta `permissions` del consumidor.",
      method: "POST",
      path: "@plural/notificar",
      security: "protected",
      zod: ZNotificar,
      returns: "json",
      action: {
        /** `POST notificaciones/notificar`: crea una por destinatario (`*` = todos). */
        fn: function notificar(this: ClientPlugin, input: NotificarInput): Promise<Notification[]> {
          return this.call<Notification[]>("notificar", input);
        },
      },
    },
    suscribir: {
      description: "Guarda la suscripción de envío push de este navegador o dispositivo, sin duplicar el `endpoint`.",
      method: "POST",
      path: "@plural/suscribir",
      security: "protected",
      zod: ZSubscribe,
      returns: "json",
      action: {
        /** `POST notificaciones/suscribir`: guarda la suscripción de push de este navegador/dispositivo. */
        fn: function suscribir(this: ClientPlugin, input: SubscribeInput): Promise<PushSubscription> {
          return this.call<PushSubscription>("suscribir", input);
        },
      },
    },
    desuscribir: {
      description: "Da de baja la suscripción push identificada por su `endpoint`.",
      method: "POST",
      path: "@plural/desuscribir",
      security: "protected",
      zod: ZUnsubscribe,
      returns: "json",
      action: {
        /** `POST notificaciones/desuscribir`: da de baja la suscripción de ese `endpoint`. */
        fn: function desuscribir(this: ClientPlugin, input: { endpoint: string }): Promise<Drops> {
          return this.call<Drops>("desuscribir", input);
        },
      },
    },
    /* ── La campana (avisos por usuario) ─────────────────────────────────────────────── */

    avisos: {
      description: "Lista la campana de la sesión por cursor, lo más reciente primero, con filtros de no leídas, origen y tipo.",
      method: "GET",
      path: "@plural/avisos",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/avisos?cursor=&limite=&noLeidas=1`: la campana, los más recientes primero. */
        fn: function avisos(this: ClientPlugin, filter?: FilterNotices): Promise<PageNotices> {
          const q: Record<string, string | number> = {};
          if (filter?.cursor) q["cursor"] = filter.cursor;
          if (filter?.limite) q["limite"] = filter.limite;
          if (filter?.noLeidas) q["noLeidas"] = "1";
          if (filter?.origen) q["origen"] = filter.origen;
          if (filter?.tipo) q["tipo"] = filter.tipo;
          return this.call<PageNotices>("avisos", q);
        },
      },
    },
    contadorAvisos: {
      description: "Devuelve cuántos avisos sin leer tiene la sesión.",
      method: "GET",
      path: "$avisos/contador",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/avisos/contador`: cuántas no leídas tiene la sesión. */
        fn: function contadorAvisos(this: ClientPlugin): Promise<NoRead> {
          return this.call<NoRead>("contadorAvisos");
        },
      },
    },
    resumenAvisos: {
      description: "Devuelve el conteo de no leídos y los avisos perdidos, para quien se acaba de conectar.",
      method: "GET",
      path: "$avisos/resumen",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/avisos/resumen`: el conteo y las perdidas (para cuando se conecta). */
        fn: function resumenAvisos(this: ClientPlugin, limit?: number): Promise<SummaryNotices> {
          return this.call<SummaryNotices>("resumenAvisos", limit ? { limite: limit } : {});
        },
      },
    },
    digestAvisos: {
      description: "Devuelve lo acumulado en un periodo, agrupado por tipo y origen, para mandarlo en vez de avisos sueltos.",
      method: "GET",
      path: "$avisos/digest",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/avisos/digest?periodo=diario`: lo acumulado, agrupado por tipo y origen. */
        fn: function digestAvisos(this: ClientPlugin, period?: string): Promise<DigestNotices> {
          return this.call<DigestNotices>("digestAvisos", period ? { periodo: period } : {});
        },
      },
    },
    leerAvisos: {
      description: "Marca como leídos los avisos indicados en `ids`; solo los de la propia sesión.",
      method: "POST",
      path: "$avisos/leer",
      security: "protected",
      zod: ZReadNotices,
      returns: "json",
      action: {
        /** `POST notificaciones/avisos/leer`: marca leídos unos avisos (`ids`). */
        fn: function leerAvisos(this: ClientPlugin, input: { ids: string[] }): Promise<Marked> {
          return this.call<Marked>("leerAvisos", input);
        },
      },
    },
    leerTodasAvisos: {
      description: "Marca como leídos todos los avisos de la sesión.",
      method: "POST",
      path: "$avisos/leer-todas",
      security: "protected",
      returns: "json",
      action: {
        /** `POST notificaciones/avisos/leer-todas`: marca leídos todos los avisos de la sesión. */
        fn: function leerTodasAvisos(this: ClientPlugin): Promise<Marked> {
          return this.call<Marked>("leerTodasAvisos", {});
        },
      },
    },
    marcarEstado: {
      description: "Marca unos avisos como vistos, leídos o archivados.",
      method: "POST",
      path: "$avisos/estado",
      security: "protected",
      zod: ZStateNotice,
      returns: "json",
      action: {
        /** `POST notificaciones/avisos/estado`: marca unos avisos como vistos, leídos o archivados. */
        fn: function marcarEstado(this: ClientPlugin, input: StateNoticeInput): Promise<Marked> {
          return this.call<Marked>("marcarEstado", input);
        },
      },
    },
    crearAviso: {
      description: "Crea un aviso para un usuario; lo usan los servicios internos y se guarda aunque el usuario no esté conectado.",
      method: "POST",
      path: "$avisos",
      security,
      zod: ZCreateNotice,
      returns: "json",
      action: {
        /** `POST notificaciones/avisos`: crea un aviso (lo usan los servicios internos). */
        fn: function crearAviso(this: ClientPlugin, input: CreateNoticeInput): Promise<Aviso> {
          return this.call<Aviso>("crearAviso", input);
        },
      },
    },
    purgar: {
      description: "Borra las notificaciones y avisos que ya caducaron por su fecha de expiración.",
      method: "POST",
      path: "@plural/purgar",
      security: "protected",
      returns: "json",
      action: {
        /** `POST notificaciones/purgar`: borra lo que ya caducó (la expiración). */
        fn: function purgar(this: ClientPlugin): Promise<{ notificaciones: number; avisos: number }> {
          return this.call<{ notificaciones: number; avisos: number }>("purgar", {});
        },
      },
    },
    preferencias: {
      description: "Devuelve las preferencias de aviso de la sesión por canal; lo guardado manda sobre lo configurado por la app.",
      method: "GET",
      path: "@plural/preferencias",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/preferencias`: las preferencias de la sesión por canal (lo guardado manda). */
        fn: function preferencias(this: ClientPlugin): Promise<PreferencesNotice> {
          return this.call<PreferencesNotice>("preferencias");
        },
      },
    },
    guardarPreferencia: {
      description: "Guarda la preferencia de un canal con sus orígenes y tipos permitidos.",
      method: "PUT",
      path: "@plural/preferencias/{canal}",
      security: "protected",
      zod: ZPreferenceNotice,
      returns: "json",
      action: {
        /** `PUT notificaciones/preferencias/{canal}`: guarda la preferencia de un canal (orígenes y tipos). */
        fn: function guardarPreferencia(this: ClientPlugin, channel: string, input: PreferenceInput): Promise<PreferenceNotice> {
          return this.call<PreferenceNotice>("guardarPreferencia", input, { canal: channel });
        },
      },
    },
    borrarPreferencia: {
      description: "Borra la preferencia de un canal para volver a lo configurado por la app.",
      method: "DELETE",
      path: "$guardarPreferencia",
      security: "protected",
      returns: "json",
      action: {
        /** `DELETE notificaciones/preferencias/{canal}`: borra la preferencia de un canal. */
        fn: function borrarPreferencia(this: ClientPlugin, channel: string): Promise<Deleted> {
          return this.call<Deleted>("borrarPreferencia", {}, { canal: channel });
        },
      },
    },
    silencios: {
      description: "Lista los objetos que la sesión ha silenciado.",
      method: "GET",
      path: "@plural/silencios",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/silencios`: los objetos que la sesión ha silenciado. */
        fn: function silencios(this: ClientPlugin): Promise<SilenceNotice[]> {
          return this.call<SilenceNotice[]>("silencios");
        },
      },
    },
    silenciar: {
      description: "Silencia un objeto: de él ya no llegan avisos visibles ni en vivo.",
      method: "POST",
      path: "@plural/silenciar",
      security: "protected",
      zod: ZSilence,
      returns: "json",
      action: {
        /** `POST notificaciones/silenciar`: silencia un objeto (de él no llegan avisos). */
        fn: function silenciar(this: ClientPlugin, input: SilenceInput): Promise<SilenceNotice> {
          return this.call<SilenceNotice>("silenciar", input);
        },
      },
    },
    quitarSilencio: {
      description: "Quita el silencio de un objeto para volver a recibir sus avisos.",
      method: "POST",
      path: "@plural/silenciar/quitar",
      security: "protected",
      zod: ZSilence,
      returns: "json",
      action: {
        /** `POST notificaciones/silenciar/quitar`: quita el silencio de un objeto. */
        fn: function quitarSilencio(this: ClientPlugin, input: SilenceInput): Promise<Deleted> {
          return this.call<Deleted>("quitarSilencio", input);
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `notificationsPlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const notificacionesPlugin = notificationsPlugin;
