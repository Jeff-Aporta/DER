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
 * const notif = createClient(notificacionesPlugin, { baseUrl: "/api", headers: auth.headers });
 * const { items, noLeidas } = await notif.bandeja();
 * await notif.leer({ todas: true });
 * const pagina = await notif.avisos({ limite: 20 });   // la campana
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import { listar, nonNullable, pk, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { CANAL_PUSH_POR_DEFECTO, CANALES_PUSH, ORIGEN_AVISO_POR_DEFECTO, ORIGENES_AVISO, PRIORIDAD_AVISO_POR_DEFECTO, PRIORIDADES_AVISO, TIPO_AVISO_POR_DEFECTO, VERBOS_AVISO, ZCrearAviso, ZDesuscribir, ZEstadoAviso, ZLeer, ZLeerAvisos, ZNotificar, ZPreferenciaAviso, ZSilencio, ZSuscribir } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts";
import type { Aviso, Bandeja, Bajas, Borradas, CrearAvisoInput, DigestAvisos, EstadoAvisoInput, FiltroAvisos, LeerInput, Marcadas, NoLeidas, Notificacion, NotificarInput, PaginaAvisos, PreferenciaAviso, PreferenciaInput, PreferenciasAviso, ResumenAvisos, SilencioAviso, SilencioInput, SuscribirInput, SuscripcionPush } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/fns/logica.ts";

/** JSON transversal de notificaciones: las entidades `notificaciones`, `lecturas` y `suscripciones` y sus paths. */
export const notificacionesPlugin: PluginDef = {
  name: "notificaciones",
  singular: "notificacion",
  plural: "notificaciones",
  entities: {
    notificaciones: {
      name: "@name.notificacion",
      singular: "@singular",
      plural: "@plural",
      table: "com_notificaciones",
      ...BASE_OCULTA,
      schema: {
        columns: {
          id: { type: "string", pk, length: 40, listar },
          iusuario: { type: "string", length: 120, nonNullable, listar },
          iactor: { type: "string", length: 120 },
          actor: { type: "string", length: 120, listar },
          actores: { type: "json" },
          titulo: { type: "string", length: 160, nonNullable, listar },
          texto: { type: "text" },
          tipo: { type: "string", length: 40, default: TIPO_AVISO_POR_DEFECTO, listar },
          verbo: { type: "string", length: 40, enum: VERBOS_AVISO },
          enlace: { type: "string", length: 300 },
          tdespacio: { type: "string", length: 60 },
          iref: { type: "string", length: 120 },
          leida: { type: "datetime", listar },
          vista_en: { type: "datetime" },
          archivada_en: { type: "datetime" },
          expira_en: { type: "datetime" },
          fhcre: { type: "datetime", nonNullable, listar },
        },
      },
    },
    lecturas: {
      name: "@name.lectura",
      singular: "lectura",
      plural: "lecturas",
      table: "com_lecturas",
      ...BASE_OCULTA,
      schema: {
        columns: {
          inotificacion: { type: "string", pk, length: 40 },
          iusuario: { type: "string", pk, length: 120 },
          vista_en: { type: "datetime" },
          leida_en: { type: "datetime" },
          archivada_en: { type: "datetime" },
          fhcre: { type: "datetime", nonNullable },
        },
      },
    },
    suscripciones: {
      name: "@name.suscripcion",
      singular: "suscripcion",
      plural: "suscripciones",
      table: "com_suscripciones",
      ...BASE_OCULTA,
      schema: {
        columns: {
          id: { type: "string", pk, length: 64 },
          iusuario: { type: "string", length: 120, nonNullable },
          canal: { type: "string", enum: CANALES_PUSH, default: CANAL_PUSH_POR_DEFECTO },
          endpoint: { type: "string", length: 1000, nonNullable },
          claves: { type: "json" },
          agente: { type: "string", length: 200 },
          activa: { type: "bool", default: true },
          fhcre: { type: "datetime", nonNullable },
        },
      },
    },
    /** La campana: una fila por aviso de un usuario (lo ve sólo él). */
    avisos: {
      name: "@name.aviso",
      singular: "aviso",
      plural: "avisos",
      table: "com_avisos",
      ...BASE_OCULTA,
      maxPageSize: 2000,
      schema: {
        columns: {
          id: { type: "string", pk, length: 40, listar },
          iusuario: { type: "string", length: 120, nonNullable },
          iempresa: { type: "string", length: 120 },
          iapp: { type: "string", length: 120 },
          tipo: { type: "string", length: 40, default: TIPO_AVISO_POR_DEFECTO, listar },
          verbo: { type: "string", length: 40, enum: VERBOS_AVISO },
          titulo: { type: "string", length: 160, nonNullable, listar },
          cuerpo: { type: "text" },
          enlace: { type: "string", length: 500 },
          icono: { type: "string", length: 120 },
          actores: { type: "json" },
          tdespacio: { type: "string", length: 60 },
          iref: { type: "string", length: 120 },
          prioridad: { type: "string", enum: PRIORIDADES_AVISO, default: PRIORIDAD_AVISO_POR_DEFECTO, listar },
          leida_en: { type: "datetime", listar },
          vista_en: { type: "datetime" },
          archivada_en: { type: "datetime" },
          creada_en: { type: "datetime", nonNullable, listar },
          origen: { type: "string", enum: ORIGENES_AVISO, default: ORIGEN_AVISO_POR_DEFECTO, listar, orden: 5 },
          datos: { type: "json" },
          silenciada: { type: "bool", default: false },
          expira_en: { type: "datetime" },
        },
      },
    },
    /** Las preferencias de notificación de un usuario, por canal y por tipo (la configuración de su campana). */
    preferencias: {
      name: "@name.preferencia",
      singular: "preferencia",
      plural: "preferencias",
      table: "com_preferencias",
      ...BASE_OCULTA,
      schema: {
        columns: {
          id: { type: "string", pk, length: 40, listar },
          iusuario: { type: "string", length: 120, nonNullable, listar },
          iempresa: { type: "string", length: 120 },
          canal: { type: "string", length: 40, nonNullable, listar },
          origenes: { type: "json", listar },
          tipos: { type: "json", listar },
          bactivo: { type: "bool", default: true, listar },
          fhcre: { type: "datetime", nonNullable },
          fhmod: { type: "datetime", listar },
        },
      },
    },
    /** Los objetos que el usuario silencia: de ellos no llegan avisos. */
    silencios: {
      name: "@name.silencio",
      singular: "silencio",
      plural: "silencios",
      table: "com_silencios",
      ...BASE_OCULTA,
      schema: {
        columns: {
          id: { type: "string", pk, length: 40, listar },
          iusuario: { type: "string", length: 120, nonNullable, listar },
          tdespacio: { type: "string", length: 60, nonNullable, listar },
          iref: { type: "string", length: 120, nonNullable, listar },
          fhcre: { type: "datetime", nonNullable, listar },
        },
      },
    },
  },
  irregularPaths: {
    bandeja: {
      method: "GET",
      path: "@plural/bandeja",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/bandeja`: las últimas de la sesión (propias y para todos) y cuántas no ha leído. */
        fn: function bandeja(this: ClientPlugin): Promise<Bandeja> {
          return this.call<Bandeja>("bandeja");
        },
      },
    },
    leer: {
      method: "POST",
      path: "@plural/leer",
      security: "protected",
      zod: ZLeer,
      returns: "json",
      action: {
        /** `POST notificaciones/leer`: marca leídas unas (`ids`) o todas (`todas: true`). */
        fn: function leer(this: ClientPlugin, input: LeerInput): Promise<Marcadas> {
          return this.call<Marcadas>("leer", input);
        },
      },
    },
    notificar: {
      method: "POST",
      path: "@plural/notificar",
      security: "protected",
      zod: ZNotificar,
      returns: "json",
      action: {
        /** `POST notificaciones/notificar`: crea una por destinatario (`*` = todos). */
        fn: function notificar(this: ClientPlugin, input: NotificarInput): Promise<Notificacion[]> {
          return this.call<Notificacion[]>("notificar", input);
        },
      },
    },
    suscribir: {
      method: "POST",
      path: "@plural/suscribir",
      security: "protected",
      zod: ZSuscribir,
      returns: "json",
      action: {
        /** `POST notificaciones/suscribir`: guarda la suscripción de push de este navegador/dispositivo. */
        fn: function suscribir(this: ClientPlugin, input: SuscribirInput): Promise<SuscripcionPush> {
          return this.call<SuscripcionPush>("suscribir", input);
        },
      },
    },
    desuscribir: {
      method: "POST",
      path: "@plural/desuscribir",
      security: "protected",
      zod: ZDesuscribir,
      returns: "json",
      action: {
        /** `POST notificaciones/desuscribir`: da de baja la suscripción de ese `endpoint`. */
        fn: function desuscribir(this: ClientPlugin, input: { endpoint: string }): Promise<Bajas> {
          return this.call<Bajas>("desuscribir", input);
        },
      },
    },
    /* ── La campana (avisos por usuario) ─────────────────────────────────────────────── */

    avisos: {
      method: "GET",
      path: "@plural/avisos",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/avisos?cursor=&limite=&noLeidas=1`: la campana, los más recientes primero. */
        fn: function avisos(this: ClientPlugin, filtro?: FiltroAvisos): Promise<PaginaAvisos> {
          const q: Record<string, string | number> = {};
          if (filtro?.cursor) q["cursor"] = filtro.cursor;
          if (filtro?.limite) q["limite"] = filtro.limite;
          if (filtro?.noLeidas) q["noLeidas"] = "1";
          if (filtro?.origen) q["origen"] = filtro.origen;
          if (filtro?.tipo) q["tipo"] = filtro.tipo;
          return this.call<PaginaAvisos>("avisos", q);
        },
      },
    },
    contadorAvisos: {
      method: "GET",
      path: "$avisos/contador",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/avisos/contador`: cuántas no leídas tiene la sesión. */
        fn: function contadorAvisos(this: ClientPlugin): Promise<NoLeidas> {
          return this.call<NoLeidas>("contadorAvisos");
        },
      },
    },
    resumenAvisos: {
      method: "GET",
      path: "$avisos/resumen",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/avisos/resumen`: el conteo y las perdidas (para cuando se conecta). */
        fn: function resumenAvisos(this: ClientPlugin, limite?: number): Promise<ResumenAvisos> {
          return this.call<ResumenAvisos>("resumenAvisos", limite ? { limite } : {});
        },
      },
    },
    digestAvisos: {
      method: "GET",
      path: "$avisos/digest",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/avisos/digest?periodo=diario`: lo acumulado, agrupado por tipo y origen. */
        fn: function digestAvisos(this: ClientPlugin, periodo?: string): Promise<DigestAvisos> {
          return this.call<DigestAvisos>("digestAvisos", periodo ? { periodo } : {});
        },
      },
    },
    leerAvisos: {
      method: "POST",
      path: "$avisos/leer",
      security: "protected",
      zod: ZLeerAvisos,
      returns: "json",
      action: {
        /** `POST notificaciones/avisos/leer`: marca leídos unos avisos (`ids`). */
        fn: function leerAvisos(this: ClientPlugin, input: { ids: string[] }): Promise<Marcadas> {
          return this.call<Marcadas>("leerAvisos", input);
        },
      },
    },
    leerTodasAvisos: {
      method: "POST",
      path: "$avisos/leer-todas",
      security: "protected",
      returns: "json",
      action: {
        /** `POST notificaciones/avisos/leer-todas`: marca leídos todos los avisos de la sesión. */
        fn: function leerTodasAvisos(this: ClientPlugin): Promise<Marcadas> {
          return this.call<Marcadas>("leerTodasAvisos", {});
        },
      },
    },
    marcarEstado: {
      method: "POST",
      path: "$avisos/estado",
      security: "protected",
      zod: ZEstadoAviso,
      returns: "json",
      action: {
        /** `POST notificaciones/avisos/estado`: marca unos avisos como vistos, leídos o archivados. */
        fn: function marcarEstado(this: ClientPlugin, input: EstadoAvisoInput): Promise<Marcadas> {
          return this.call<Marcadas>("marcarEstado", input);
        },
      },
    },
    crearAviso: {
      method: "POST",
      path: "$avisos",
      security,
      zod: ZCrearAviso,
      returns: "json",
      action: {
        /** `POST notificaciones/avisos`: crea un aviso (lo usan los servicios internos). */
        fn: function crearAviso(this: ClientPlugin, input: CrearAvisoInput): Promise<Aviso> {
          return this.call<Aviso>("crearAviso", input);
        },
      },
    },
    purgar: {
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
      method: "GET",
      path: "@plural/preferencias",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/preferencias`: las preferencias de la sesión por canal (lo guardado manda). */
        fn: function preferencias(this: ClientPlugin): Promise<PreferenciasAviso> {
          return this.call<PreferenciasAviso>("preferencias");
        },
      },
    },
    guardarPreferencia: {
      method: "PUT",
      path: "@plural/preferencias/{canal}",
      security: "protected",
      zod: ZPreferenciaAviso,
      returns: "json",
      action: {
        /** `PUT notificaciones/preferencias/{canal}`: guarda la preferencia de un canal (orígenes y tipos). */
        fn: function guardarPreferencia(this: ClientPlugin, canal: string, input: PreferenciaInput): Promise<PreferenciaAviso> {
          return this.call<PreferenciaAviso>("guardarPreferencia", input, { canal });
        },
      },
    },
    borrarPreferencia: {
      method: "DELETE",
      path: "$guardarPreferencia",
      security: "protected",
      returns: "json",
      action: {
        /** `DELETE notificaciones/preferencias/{canal}`: borra la preferencia de un canal. */
        fn: function borrarPreferencia(this: ClientPlugin, canal: string): Promise<Borradas> {
          return this.call<Borradas>("borrarPreferencia", {}, { canal });
        },
      },
    },
    silencios: {
      method: "GET",
      path: "@plural/silencios",
      security: "protected",
      returns: "json",
      action: {
        /** `GET notificaciones/silencios`: los objetos que la sesión ha silenciado. */
        fn: function silencios(this: ClientPlugin): Promise<SilencioAviso[]> {
          return this.call<SilencioAviso[]>("silencios");
        },
      },
    },
    silenciar: {
      method: "POST",
      path: "@plural/silenciar",
      security: "protected",
      zod: ZSilencio,
      returns: "json",
      action: {
        /** `POST notificaciones/silenciar`: silencia un objeto (de él no llegan avisos). */
        fn: function silenciar(this: ClientPlugin, input: SilencioInput): Promise<SilencioAviso> {
          return this.call<SilencioAviso>("silenciar", input);
        },
      },
    },
    quitarSilencio: {
      method: "POST",
      path: "@plural/silenciar/quitar",
      security: "protected",
      zod: ZSilencio,
      returns: "json",
      action: {
        /** `POST notificaciones/silenciar/quitar`: quita el silencio de un objeto. */
        fn: function quitarSilencio(this: ClientPlugin, input: SilencioInput): Promise<Borradas> {
          return this.call<Borradas>("quitarSilencio", input);
        },
      },
    },
  },
};
