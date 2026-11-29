/**
 * Plugin de notificaciones: el JSON TRANSVERSAL. Avisos para un usuario (o para todos) con contador de no leídas, al
 * estilo de una red social (quién, qué, cuándo, visto o no), y suscripciones de push fuera de la app.
 *
 *   notificaciones_notificaciones (id, iusuario, iactor, actor, titulo, texto, tipo, enlace, tdespacio, iref, leida, fhcre)
 *   notificaciones_lecturas       (inotificacion, iusuario, fhcre)   ← lecturas de las notificaciones para todos (`*`)
 *   notificaciones_suscripciones  (id, iusuario, canal, endpoint, claves, agente, activa, fhcre) ← webpush / fcm
 *   notificaciones_avisos         (id, iusuario, iempresa, iapp, tipo, titulo, cuerpo, enlace, icono, prioridad,
 *                                   leida_en, creada_en, origen, datos)  ← LA CAMPANA: un aviso por usuario
 *   notificaciones_preferencias    (id, iusuario, iempresa, canal, origenes, bactivo, fhcre, fhmod) ← por usuario y canal
 *
 * Rutas (irregulares: las tablas nunca se publican por CRUD, cada quien ve solo lo suyo): `GET notificaciones/bandeja`,
 * `POST notificaciones/leer`, `POST notificaciones/notificar` (quién puede lo decide la puerta `permissions` del
 * consumidor), `POST notificaciones/suscribir` y `POST notificaciones/desuscribir`.
 *
 * Y la campana (por usuario): `GET notificaciones/avisos` (paginado por cursor, lo más reciente primero),
 * `GET notificaciones/avisos/contador`, `GET notificaciones/avisos/resumen` (el conteo y las perdidas al conectarse),
 * `POST notificaciones/avisos/leer`, `POST notificaciones/avisos/leer-todas`, `POST notificaciones/avisos` (crear:
 * lo usan los servicios internos) y las preferencias `GET/PUT/DELETE notificaciones/preferencias[/{canal}]`.
 *
 * ```ts
 * const notif = createClient(notificacionesPlugin, { baseUrl: "/api", headers: auth.headers });
 * const { items, noLeidas } = await notif.bandeja();
 * await notif.leer({ todas: true });
 * const pagina = await notif.avisos({ limite: 20 });   // la campana
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/skills/notificaciones.md
 */
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { type Aviso, type Bandeja, type CrearAvisoInput, type FiltroAvisos, type LeerInput, type Notificacion, type NotificarInput, type PaginaAvisos, type PreferenciaAviso, type PreferenciaInput, type PreferenciasAviso, type ResumenAvisos, type SuscribirInput, type SuscripcionPush, ZCrearAviso, ZDesuscribir, ZLeer, ZLeerAvisos, ZNotificar, ZPreferenciaAviso, ZSuscribir } from "@Jeff-Aporta/DER/src/03-plugins/notificaciones/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/notificaciones/schemas.ts";

/** JSON transversal de notificaciones: las entidades `notificaciones`, `lecturas` y `suscripciones` y sus paths. */
export const notificacionesPlugin: PluginDef = {
  name: "notificaciones",
  entities: {
    notificaciones: {
      name: "notificaciones.notificacion",
      singular: "notificacion",
      plural: "notificaciones",
      table: "notificaciones_notificaciones",
      exposed: false,
      administrable: false,
      security: true,
      schema: {
        columns: {
          id: { type: "string", pk: true, length: 40 },
          iusuario: { type: "string", length: 120, nullable: false },
          iactor: { type: "string", length: 120, nullable: true },
          actor: { type: "string", length: 120, nullable: true },
          titulo: { type: "string", length: 160, nullable: false },
          texto: { type: "text", nullable: true },
          tipo: { type: "string", length: 40, default: "info" },
          enlace: { type: "string", length: 300, nullable: true },
          tdespacio: { type: "string", length: 60, nullable: true },
          iref: { type: "string", length: 120, nullable: true },
          leida: { type: "datetime", nullable: true },
          fhcre: { type: "datetime", nullable: false },
        },
      },
      listColumns: ["id", "iusuario", "actor", "titulo", "tipo", "leida", "fhcre"],
    },
    lecturas: {
      name: "notificaciones.lectura",
      singular: "lectura",
      plural: "lecturas",
      table: "notificaciones_lecturas",
      exposed: false,
      administrable: false,
      security: true,
      schema: {
        columns: {
          inotificacion: { type: "string", pk: true, length: 40 },
          iusuario: { type: "string", pk: true, length: 120 },
          fhcre: { type: "datetime", nullable: false },
        },
      },
    },
    suscripciones: {
      name: "notificaciones.suscripcion",
      singular: "suscripcion",
      plural: "suscripciones",
      table: "notificaciones_suscripciones",
      exposed: false,
      administrable: false,
      security: true,
      schema: {
        columns: {
          id: { type: "string", pk: true, length: 64 },
          iusuario: { type: "string", length: 120, nullable: false },
          canal: { type: "string", enum: ["webpush", "fcm"], default: "webpush" },
          endpoint: { type: "string", length: 1000, nullable: false },
          claves: { type: "json", nullable: true },
          agente: { type: "string", length: 200, nullable: true },
          activa: { type: "bool", default: true },
          fhcre: { type: "datetime", nullable: false },
        },
      },
    },
    /** La campana: una fila por aviso de un usuario (lo ve sólo él). */
    avisos: {
      name: "notificaciones.aviso",
      singular: "aviso",
      plural: "avisos",
      table: "notificaciones_avisos",
      exposed: false,
      administrable: false,
      security: true,
      maxPageSize: 2000,
      schema: {
        columns: {
          id: { type: "string", pk: true, length: 40 },
          iusuario: { type: "string", length: 120, nullable: false },
          iempresa: { type: "string", length: 120, nullable: true },
          iapp: { type: "string", length: 120, nullable: true },
          tipo: { type: "string", length: 40, default: "info" },
          titulo: { type: "string", length: 160, nullable: false },
          cuerpo: { type: "text", nullable: true },
          enlace: { type: "string", length: 500, nullable: true },
          icono: { type: "string", length: 120, nullable: true },
          prioridad: { type: "string", enum: ["baja", "normal", "alta"], default: "normal" },
          leida_en: { type: "datetime", nullable: true },
          creada_en: { type: "datetime", nullable: false },
          origen: { type: "string", enum: ["tiquete", "pago", "error", "mensaje", "sistema"], default: "sistema" },
          datos: { type: "json", nullable: true },
        },
      },
      listColumns: ["id", "tipo", "titulo", "prioridad", "origen", "leida_en", "creada_en"],
    },
    /** Las preferencias de notificación de un usuario, por canal (la configuración de su campana). */
    preferencias: {
      name: "notificaciones.preferencia",
      singular: "preferencia",
      plural: "preferencias",
      table: "notificaciones_preferencias",
      exposed: false,
      administrable: false,
      security: true,
      schema: {
        columns: {
          id: { type: "string", pk: true, length: 40 },
          iusuario: { type: "string", length: 120, nullable: false },
          iempresa: { type: "string", length: 120, nullable: true },
          canal: { type: "string", length: 40, nullable: false },
          origenes: { type: "json", nullable: true },
          bactivo: { type: "bool", default: true },
          fhcre: { type: "datetime", nullable: false },
          fhmod: { type: "datetime", nullable: true },
        },
      },
      listColumns: ["id", "iusuario", "canal", "origenes", "bactivo", "fhmod"],
    },
  },
  irregularPaths: {
    bandeja: {
      method: "GET",
      path: "notificaciones/bandeja",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET notificaciones/bandeja`: las últimas de la sesión (propias y para todos) y cuántas no ha leído. */
        bandeja(this: ClientPlugin): Promise<Bandeja> {
          return this.call<Bandeja>("bandeja");
        },
      },
    },
    leer: {
      method: "POST",
      path: "notificaciones/leer",
      security: "protected",
      zod: ZLeer,
      returns: "json",
      ops: {
        /** `POST notificaciones/leer`: marca leídas unas (`ids`) o todas (`todas: true`). */
        leer(this: ClientPlugin, input: LeerInput): Promise<{ marcadas: number }> {
          return this.call<{ marcadas: number }>("leer", input);
        },
      },
    },
    notificar: {
      method: "POST",
      path: "notificaciones/notificar",
      security: "protected",
      zod: ZNotificar,
      returns: "json",
      ops: {
        /** `POST notificaciones/notificar`: crea una por destinatario (`*` = todos). */
        notificar(this: ClientPlugin, input: NotificarInput): Promise<Notificacion[]> {
          return this.call<Notificacion[]>("notificar", input);
        },
      },
    },
    suscribir: {
      method: "POST",
      path: "notificaciones/suscribir",
      security: "protected",
      zod: ZSuscribir,
      returns: "json",
      ops: {
        /** `POST notificaciones/suscribir`: guarda la suscripción de push de este navegador/dispositivo. */
        suscribir(this: ClientPlugin, input: SuscribirInput): Promise<SuscripcionPush> {
          return this.call<SuscripcionPush>("suscribir", input);
        },
      },
    },
    desuscribir: {
      method: "POST",
      path: "notificaciones/desuscribir",
      security: "protected",
      zod: ZDesuscribir,
      returns: "json",
      ops: {
        /** `POST notificaciones/desuscribir`: da de baja la suscripción de ese `endpoint`. */
        desuscribir(this: ClientPlugin, input: { endpoint: string }): Promise<{ bajas: number }> {
          return this.call<{ bajas: number }>("desuscribir", input);
        },
      },
    },
    /* ── La campana (avisos por usuario) ─────────────────────────────────────────────── */

    avisos: {
      method: "GET",
      path: "notificaciones/avisos",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET notificaciones/avisos?cursor=&limite=&noLeidas=1`: la campana, los más recientes primero. */
        avisos(this: ClientPlugin, filtro?: FiltroAvisos): Promise<PaginaAvisos> {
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
      path: "notificaciones/avisos/contador",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET notificaciones/avisos/contador`: cuántas no leídas tiene la sesión. */
        contadorAvisos(this: ClientPlugin): Promise<{ noLeidas: number }> {
          return this.call<{ noLeidas: number }>("contadorAvisos");
        },
      },
    },
    resumenAvisos: {
      method: "GET",
      path: "notificaciones/avisos/resumen",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET notificaciones/avisos/resumen`: el conteo y las perdidas (para cuando se conecta). */
        resumenAvisos(this: ClientPlugin, limite?: number): Promise<ResumenAvisos> {
          return this.call<ResumenAvisos>("resumenAvisos", limite ? { limite } : {});
        },
      },
    },
    leerAvisos: {
      method: "POST",
      path: "notificaciones/avisos/leer",
      security: "protected",
      zod: ZLeerAvisos,
      returns: "json",
      ops: {
        /** `POST notificaciones/avisos/leer`: marca leídos unos avisos (`ids`). */
        leerAvisos(this: ClientPlugin, input: { ids: string[] }): Promise<{ marcadas: number }> {
          return this.call<{ marcadas: number }>("leerAvisos", input);
        },
      },
    },
    leerTodasAvisos: {
      method: "POST",
      path: "notificaciones/avisos/leer-todas",
      security: "protected",
      returns: "json",
      ops: {
        /** `POST notificaciones/avisos/leer-todas`: marca leídos todos los avisos de la sesión. */
        leerTodasAvisos(this: ClientPlugin): Promise<{ marcadas: number }> {
          return this.call<{ marcadas: number }>("leerTodasAvisos", {});
        },
      },
    },
    crearAviso: {
      method: "POST",
      path: "notificaciones/avisos",
      security: true,
      zod: ZCrearAviso,
      returns: "json",
      ops: {
        /** `POST notificaciones/avisos`: crea un aviso (lo usan los servicios internos). */
        crearAviso(this: ClientPlugin, input: CrearAvisoInput): Promise<Aviso> {
          return this.call<Aviso>("crearAviso", input);
        },
      },
    },
    preferencias: {
      method: "GET",
      path: "notificaciones/preferencias",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET notificaciones/preferencias`: las preferencias de la sesión por canal (lo guardado manda). */
        preferencias(this: ClientPlugin): Promise<PreferenciasAviso> {
          return this.call<PreferenciasAviso>("preferencias");
        },
      },
    },
    guardarPreferencia: {
      method: "PUT",
      path: "notificaciones/preferencias/{canal}",
      security: "protected",
      zod: ZPreferenciaAviso,
      returns: "json",
      ops: {
        /** `PUT notificaciones/preferencias/{canal}`: guarda la preferencia de un canal. */
        guardarPreferencia(this: ClientPlugin, canal: string, input: PreferenciaInput): Promise<PreferenciaAviso> {
          return this.call<PreferenciaAviso>("guardarPreferencia", input, { canal });
        },
      },
    },
    borrarPreferencia: {
      method: "DELETE",
      path: "notificaciones/preferencias/{canal}",
      security: "protected",
      returns: "json",
      ops: {
        /** `DELETE notificaciones/preferencias/{canal}`: borra la preferencia de un canal. */
        borrarPreferencia(this: ClientPlugin, canal: string): Promise<{ borradas: number }> {
          return this.call<{ borradas: number }>("borrarPreferencia", {}, { canal });
        },
      },
    },
  },
};
