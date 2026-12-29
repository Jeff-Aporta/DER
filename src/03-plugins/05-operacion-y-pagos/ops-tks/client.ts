/**
 * Plugin de tiquetes (tks): EL tiquete transversal de DER. Un solo concepto para el trabajo que resuelve una persona
 * y para el trabajo que pide un negocio:
 *
 *   ops_tks_flujos   (iempresa flujo, nombre descripcion, pasos, bactivo, fhcre, fhact)
 *   ops_tks_tipos    (iempresa tipo, nombre descripcion, estados cierran, campos bactivo, fhcre, fhact)
 *   ops_tks          (id iempresa, tipo estado, flujo paso fhsla, titulo contenido, jtodo datos, prioridad fcha, fchaFin bfinalizado, fhcre fhact, bactivo iusuario, iusuarioAsignado jasignados, ichat, iexterno)
 *   ops_tks_eventos  (id iempresa, itk clase, estadoAnterior estado, iusuario texto, datos, adjuntos, fhcre)
 *
 * El CRUD lo da el core (`POST tk`, `GET tk/{id}`, `PUT tk/{id}`, `DELETE tk/{id}`, `GET tks`, `GET tks?q=`); el plugin
 * solo anade los PROCEDIMIENTOS: el tablero de lo que ve la sesion, el catalogo de tipos, los FLUJOS (la maquina de
 * estados que declara la app: los pasos, el SLA y la asignacion), el historial, la asignacion, la adopcion, el cambio de
 * estado, el comentario, la consulta por conversacion y la clasificacion de reportes.
 *
 * ```ts
 * const tks = createClient(tksPlugin, { baseUrl: "/api", headers: auth.headers });
 * const tk = await tks.controllers.tks.post({ titulo: "Arreglar el login", contenido: "#42" });
 * await tks.mis();
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { cleanQuery } from "@Jeff-Aporta/DER/src/00-common/utiles.ts";
import { administrable, exposed, listar, mayus, nonNullable, pk, security, virtual } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { PulsarAccion, ChatTks, Clasificacion, ClasificarInput, ComentarInput, EstadoInput, EventoTk, FilaTablero, FlujoFila, FlujoInput, ListaFiltros, PaginaTks, TableroInput, Tk, TransicionInput, TipoTkFila, TipoTkInput, VencidoTk, VistaTablero } from "./schemas.ts";
import { ZPulsarAccion, ZAsignar, ZClasificar, ZComentar, ZEstado, ZFlujoCatalogoTk, ZTableroInput, ZTransicion, ZTipoCatalogoTk } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/clasificacion.ts";
export * from "./fns/flujos.ts";

/** JSON transversal de tiquetes: la entidad `tks` (con su CRUD del core) y los procedimientos del tablero. */
export const tksPlugin: PluginDef = {
  name: "tks",
  description: "EL tiquete transversal de DER: un solo concepto para el trabajo que resuelve una persona (tablero) y el que pide un negocio (pedidos, solicitudes). Trae estados, responsables, historial, catálogo de tipos por empresa y flujos con SLA.",
  groups: {
    tablero: { name: "Tablero", description: "Los tiquetes y el historial de eventos de cada uno." },
    catalogo: { name: "Catálogo", description: "Lo declarativo por empresa: los tipos de tiquete y los flujos (máquina de estados)." },
  },
  singular: "tks",
  plural: "tks/s",
  // %tk -> tk/{id} (un tiquete, con su llave)
  alias: { tk: "@tks#singular/{id}" },
  entities: {
    tks: {
      name: "@name.tk",
      description: "El tiquete: un trabajo con estado, prioridad, responsables y, si lo gobierna un flujo, paso y SLA. El CRUD lo da el core; la baja es lógica.",
      groups: ["tablero"],
      singular: "tk",
      plural: "@plural",
      table: "ops_tks",
      exposed,
      administrable,
      security,
      schema: {
        description: "Tabla de tiquetes; el `id` es el número legible (secuencia en base 36, MAYÚSCULAS, 6 dígitos).",
        columns: {
          id: { type: "string", pk, length: 40, sequence: { name: "ops_tks_id", start: 1, increment: 1, base: 36, as: "string", mayus, pattern: "{n:6}" }, listar, description: "Llave del tiquete y su número legible: secuencia base 36 en MAYÚSCULAS con relleno a 6 dígitos (000001, 00000A)." },
          iempresa: { type: "string", length: 40, listar, description: "Empresa dueña del tiquete cuando el consumidor aísla por empresa; limita qué filas ve la sesión." },
          tipo: { type: "string", length: 40, nonNullable, default: "GENERAL", listar, description: "Tipo del catálogo de la empresa, en MAYÚSCULAS; `GENERAL` por defecto." },
          estado: { type: "string", length: 40, nonNullable, default: "POR_HACER", listar, description: "Columna del tablero donde está el tiquete (MAYÚSCULAS con guion bajo); `POR_HACER` por defecto." },
          flujo: { type: "string", length: 40, listar, description: "Clave del flujo (máquina de estados) que gobierna el tiquete, si tiene uno." },
          paso: { type: "string", length: 40, listar, description: "Paso del flujo en el que está ahora el tiquete." },
          fhsla: { type: "datetime", listar, description: "Fecha y hora en que vence el SLA del paso actual." },
          titulo: { type: "string", length: 300, listar, description: "Asunto del tiquete." },
          contenido: { type: "text", description: "Cuerpo del tiquete en texto (html o md)." },
          jtodo: { type: "json", description: "Lista JSON de pendientes del tiquete: cada uno con `hecho`, `contenido` y `jedit`." },
          datos: { type: "json", description: "Campos propios del tipo en JSON; se validan contra los campos que declara el catálogo." },
          prioridad: { type: "string", length: 40, nonNullable, default: "MEDIA", listar, description: "Prioridad: BAJA, MEDIA, ALTA o URGENTE; `MEDIA` por defecto." },
          fcha: { type: "datetime", description: "Fecha de negocio del tiquete (cuándo ocurre o empieza)." },
          fchaFin: { type: "datetime", description: "Fecha de negocio de fin (hasta cuándo)." },
          bfinalizado: { type: "bool", default: false, listar, description: "Indica si el tiquete está cerrado; si la configuración declara estados de cierre, lo decide el estado." },
          fhcre: { type: "datetime", listar, description: "Fecha y hora de creación del tiquete." },
          fhact: { type: "datetime", description: "Fecha y hora del último cambio del tiquete." },
          bactivo: { type: "bool", default: true, listar, description: "Baja lógica: false cuando está archivado; la fila nunca se borra." },
          iusuario: { type: "string", length: 120, listar, description: "Usuario de la sesión que creó el tiquete." },
          iusuarioAsignado: { type: "string", length: 120, listar, description: "Usuario responsable del tiquete." },
          jasignados: { type: "json", description: "JSON con a quién se asigna: `usuarios`, `roles` y `grupos` (`*` en grupos significa todos); decide quién lo ve." },
          ichat: { type: "string", length: 40, listar, description: "Conversación del bot a la que pertenece el tiquete." },
          iexterno: { type: "string", length: 200, listar, description: "Id externo que hace idempotente el alta (el bot puede repetirla sin duplicar)." },
          nrevision: { type: "int", default: 1, listar, description: "Revisión de la fila: sube en cada cambio y sirve para saber si otra persona movió el tiquete (el conflicto responde 409)." },
          qtotalmensajes: { type: "int", virtual, description: "Total de mensajes del tiquete; virtual, se calcula si está el plugin de mensajes." },
          qcalificacion: { type: "float", virtual, description: "Calificación del tiquete; virtual, se calcula si está el plugin de calificaciones." },
        },
      },
    },
    flujos: {
      name: "@name.flujo",
      description: "Un flujo: la máquina de estados que declara la app para una empresa, con sus pasos en orden (inicio, intermedios, fin).",
      groups: ["catalogo"],
      singular: "@singular/flujo",
      plural: "@plural/flujos",
      table: "ops_tks_flujos",
      exposed: false,
      administrable: false,
      security,
      schema: {
        description: "Flujos por empresa; cada paso lleva clave, etiqueta, SLA en minutos, asignación y siguientes permitidos.",
        columns: {
          iempresa: { type: "string", pk, length: 40, listar, description: "Empresa dueña del flujo." },
          flujo: { type: "string", pk, length: 40, listar, description: "Clave del flujo dentro de la empresa." },
          nombre: { type: "string", length: 160, nonNullable, listar, description: "Nombre legible del flujo." },
          descripcion: { type: "text", description: "Texto que explica para qué sirve el flujo." },
          pasos: { type: "json", description: "Lista JSON de pasos en orden: `clave`, `etiqueta`, `slaMin`, `asignacion`, `siguientes` y `final`; el primero es el inicio y el último el fin." },
          bactivo: { type: "bool", default: true, listar, description: "Indica si el flujo está activo." },
          fhcre: { type: "datetime", listar, description: "Fecha y hora de creación del flujo." },
          fhact: { type: "datetime", description: "Fecha y hora del último cambio del flujo." },
        },
      },
    },
    tipos: {
      name: "@name.tipo",
      description: "Un tipo de tiquete del catálogo declarativo de la empresa: qué estados usa, cuáles cierran y qué campos propios lleva.",
      groups: ["catalogo"],
      singular: "@singular/tipo",
      plural: "@plural/tipos",
      table: "ops_tks_tipos",
      exposed: false,
      administrable: false,
      security,
      schema: {
        description: "Catálogo de tipos por empresa; un tipo nuevo se declara sin tocar código.",
        columns: {
          iempresa: { type: "string", pk, length: 40, listar, description: "Empresa dueña del tipo." },
          tipo: { type: "string", pk, length: 40, listar, description: "Clave del tipo dentro de la empresa (la que usa `tks.tipo`)." },
          nombre: { type: "string", length: 160, nonNullable, listar, description: "Nombre legible del tipo." },
          descripcion: { type: "text", description: "Texto que explica para qué sirve el tipo." },
          estados: { type: "json", description: "Lista JSON de los estados que admite el tipo." },
          cierran: { type: "json", description: "Lista JSON de los estados del tipo que cierran el tiquete." },
          campos: { type: "json", description: "Lista JSON de los campos propios del tipo (clave, etiqueta, tipo, requerido, opciones) que validan `datos`." },
          bactivo: { type: "bool", default: true, listar, description: "Indica si el tipo está activo." },
          fhcre: { type: "datetime", listar, description: "Fecha y hora de creación del tipo." },
          fhact: { type: "datetime", description: "Fecha y hora del último cambio del tipo." },
        },
      },
    },
    tableros: {
      name: "@name.tablero",
      description: "Un tablero: la vista que junta uno o varios flujos (las columnas con la misma clave se unen), con lo que se ve en la tarjeta y sus filtros.",
      groups: ["tablero"],
      singular: "@singular/tablero",
      plural: "@plural/tableros",
      table: "ops_tks_tableros",
      exposed: false,
      administrable: false,
      security,
      schema: {
        description: "Tableros por empresa; cada uno junta sus flujos (de ahí salen sus columnas).",
        columns: {
          iempresa: { type: "string", pk, length: 40, listar, description: "Empresa dueña del tablero." },
          tablero: { type: "string", pk, length: 40, listar, description: "Clave del tablero dentro de la empresa." },
          nombre: { type: "string", length: 160, nonNullable, listar, description: "Nombre legible del tablero." },
          icono: { type: "string", length: 80, listar, description: "Icono del tablero (el del kit: `mdi:...`)." },
          flujos: { type: "json", description: "Lista JSON de los flujos que forman el tablero (de sus pasos salen las columnas)." },
          tarjeta: { type: "json", description: "JSON de la tarjeta: qué se ve del tiquete (titulo, subtitulo, datos, items, pago y reloj)." },
          filtros: { type: "json", description: "Lista JSON de los filtros del tablero." },
          bactivo: { type: "bool", default: true, listar, description: "Indica si el tablero está activo." },
          fhcre: { type: "datetime", listar, description: "Fecha y hora de creación del tablero." },
          fhact: { type: "datetime", description: "Fecha y hora del último cambio del tablero." },
        },
      },
    },
    eventos: {
      name: "@name.evento",
      description: "Un evento del historial de un tiquete: alta, asignación, adopción, cambio de estado, comentario, actualización o archivo.",
      groups: ["tablero"],
      singular: "@singular/evento",
      plural: "@plural/eventos",
      table: "ops_tks_eventos",
      exposed: false,
      administrable: false,
      security,
      schema: {
        description: "Historial de eventos de los tiquetes, con actor, fecha, nota y adjuntos.",
        columns: {
          id: { type: "string", pk, length: 40, listar, description: "Id del evento." },
          iempresa: { type: "string", length: 40, listar, description: "Empresa del tiquete al que pertenece el evento." },
          itk: { type: "string", length: 40, nonNullable, listar, description: "Id del tiquete al que pertenece el evento." },
          clase: { type: "string", length: 40, nonNullable, listar, description: "Clase del evento: creado, asignado, adoptado, estado, comentario, actualizado o archivado." },
          estadoAnterior: { type: "string", length: 40, description: "Estado del tiquete antes del evento, cuando el evento lo cambia." },
          estado: { type: "string", length: 40, listar, description: "Estado del tiquete después del evento." },
          iusuario: { type: "string", length: 120, description: "Usuario que provocó el evento." },
          texto: { type: "text", description: "Nota o comentario del evento." },
          datos: { type: "json", description: "Datos adicionales del evento en JSON." },
          adjuntos: { type: "json", description: "Lista JSON de adjuntos (ids) del evento." },
          fhcre: { type: "datetime", nonNullable, listar, description: "Fecha y hora del evento." },
        },
      },
    },
  },
  irregularPaths: {
    mis: {
      description: "`GET tks/s/mis`: los tiquetes que la sesión puede ver (los que creó o los asignados a ella por usuario, rol o grupo).",
      method: "GET",
      path: "@plural/mis",
      security: "protected",
      returns: "json",
      action: {
        /** `GET tks/s/mis`: los tks que la sesion puede ver (creador, asignados por usuario, rol o grupo). */
        fn: function mis(this: ClientPlugin, filtros?: ListaFiltros): Promise<PaginaTks> {
          return this.call<PaginaTks>("mis", cleanQuery(filtros));
        },
      },
    },
    catalogo: {
      description: "`GET tks/s/catalogo`: los tipos de la empresa con sus estados y sus campos.",
      method: "GET",
      path: "@plural/catalogo",
      security: "protected",
      returns: "json",
      action: {
        /** `GET tks/s/catalogo`: los tipos de la empresa con sus estados y sus campos (lo declarativo). */
        fn: function catalogo(this: ClientPlugin): Promise<TipoTkFila[]> {
          return this.call<TipoTkFila[]>("catalogo");
        },
      },
    },
    tipo: {
      description: "`PUT tks/s/catalogo/{tipo}`: define o cambia un tipo de la empresa sin tocar código.",
      method: "PUT",
      path: "$catalogo/{tipo}",
      security: "protected",
      zod: ZTipoCatalogoTk,
      returns: "json",
      action: {
        /** `PUT tks/s/catalogo/{tipo}`: define o cambia un tipo de la empresa sin tocar codigo. */
        fn: function tipo(this: ClientPlugin, tipo: string, input: TipoTkInput): Promise<TipoTkFila> {
          return this.call<TipoTkFila>("tipo", input, { tipo });
        },
      },
    },
    flujos: {
      description: "`GET tks/s/flujos`: los flujos de la empresa con sus pasos.",
      method: "GET",
      path: "@flujos#plural",
      security: "protected",
      returns: "json",
      action: {
        /** `GET tks/s/flujos`: los flujos de la empresa con sus pasos (la maquina de estados que declaro la app). */
        fn: function flujos(this: ClientPlugin): Promise<FlujoFila[]> {
          return this.call<FlujoFila[]>("flujos");
        },
      },
    },
    flujo: {
      description: "`PUT tks/s/flujos/{flujo}`: define o cambia un flujo con sus pasos en orden.",
      method: "PUT",
      path: "@flujos#plural/{flujo}",
      security: "protected",
      zod: ZFlujoCatalogoTk,
      returns: "json",
      action: {
        /** `PUT tks/s/flujos/{flujo}`: define o cambia un flujo (los pasos, en orden) sin tocar codigo. */
        fn: function flujo(this: ClientPlugin, flujo: string, input: FlujoInput): Promise<FlujoFila> {
          return this.call<FlujoFila>("flujo", input, { flujo });
        },
      },
    },
    transicion: {
      description: "`POST tks/{id}/transicion`: avanza el tiquete a un paso que su flujo permite; renueva el SLA y anota el evento.",
      method: "POST",
      path: "%tk/transicion",
      security: "protected",
      zod: ZTransicion,
      returns: "json",
      action: {
        /** `POST tks/{id}/transicion`: avanza el tiquete al paso siguiente de su flujo (la transicion la valida el flujo). */
        fn: function transicion(this: ClientPlugin, id: string, input: TransicionInput): Promise<Tk> {
          return this.call<Tk>("transicion", input, { id });
        },
      },
    },
    vencidos: {
      description: "`GET tks/s/vencidos`: los tiquetes que pasaron el SLA de su paso.",
      method: "GET",
      path: "@plural/vencidos",
      security: "protected",
      returns: "json",
      action: {
        /** `GET tks/s/vencidos`: los tiquetes que han pasado el SLA de su paso. */
        fn: function vencidos(this: ClientPlugin): Promise<VencidoTk[]> {
          return this.call<VencidoTk[]>("vencidos");
        },
      },
    },
    historial: {
      description: "`GET tks/{id}/historial`: el tiquete con sus eventos en orden de llegada.",
      method: "GET",
      path: "%tk/historial",
      security: "protected",
      returns: "json",
      action: {
        /** `GET tks/{id}/historial`: los eventos del tk (alta asignacion, estado comentario, baja), en orden de llegada. */
        fn: function historial(this: ClientPlugin, id: string): Promise<{ tk: Tk; eventos: EventoTk[] }> {
          return this.call<{ tk: Tk; eventos: EventoTk[] }>("historial", undefined, { id });
        },
      },
    },
    asignacion: {
      description: "`POST tks/{id}/asignacion`: le pone responsable y lo pasa a `ASIGNADO` si estaba en `POR_HACER`.",
      method: "POST",
      path: "%tk/asignacion",
      security: "protected",
      zod: ZAsignar,
      returns: "json",
      action: {
        /** `POST tks/{id}/asignacion`: le pone responsable y lo pasa a `ASIGNADO` si estaba en `POR_HACER`. */
        fn: function asignacion(this: ClientPlugin, id: string, input: { iusuarioAsignado: string; nota?: string | null}): Promise<Tk> {
          return this.call<Tk>("asignacion", input, { id });
        },
      },
    },
    adopcion: {
      description: "`POST tks/{id}/adopcion`: el usuario de la sesión toma el tiquete (sin responsable o ya suyo).",
      method: "POST",
      path: "%tk/adopcion",
      security: "protected",
      returns: "json",
      action: {
        /** `POST tks/{id}/adopcion`: el usuario de la sesion toma el tk (sin responsable o ya suyo). */
        fn: function adopcion(this: ClientPlugin, id: string): Promise<Tk> {
          return this.call<Tk>("adopcion", undefined, { id });
        },
      },
    },
    estado: {
      description: "`POST tks/{id}/estado`: mueve el tiquete por la máquina de estados y deja el comentario en el historial.",
      method: "POST",
      path: "%tk/estado",
      security: "protected",
      zod: ZEstado,
      returns: "json",
      action: {
        /** `POST tks/{id}/estado`: mueve el tk por la maquina de estados y deja el comentario en el historial. */
        fn: function estado(this: ClientPlugin, id: string, input: EstadoInput): Promise<Tk> {
          return this.call<Tk>("estado", input, { id });
        },
      },
    },
    comentario: {
      description: "`POST tks/{id}/comentario`: agrega un comentario al historial del tiquete.",
      method: "POST",
      path: "%tk/comentario",
      security: "protected",
      zod: ZComentar,
      returns: "json",
      action: {
        /** `POST tks/{id}/comentario`: agrega un comentario al historial. */
        fn: function comentario(this: ClientPlugin, id: string, input: ComentarInput): Promise<{ evento: EventoTk }> {
          return this.call<{ evento: EventoTk }>("comentario", input, { id });
        },
      },
    },
    chat: {
      description: "`GET tks/s/chat?ichat=`: los tiquetes de esa conversación, el más reciente primero.",
      method: "GET",
      path: "@plural/chat",
      security: "protected",
      returns: "json",
      action: {
        /** `GET tks/s/chat?ichat=`: los tks de esa conversacion, el mas reciente primero. */
        fn: function chat(this: ClientPlugin, ichat: string): Promise<ChatTks> {
          return this.call<ChatTks>("chat", { ichat });
        },
      },
    },
    accion: {
      description: "`POST tks/{id}/accion`: corre la acción de botón que se pulsa en la tarjeta (la pieza repetible del paso).",
      method: "POST",
      path: "%tk/accion",
      security: "protected",
      zod: ZPulsarAccion,
      returns: "json",
      action: {
        /** `POST tks/{id}/accion`: corre la acción de boton del paso en el que esta el tiquete. */
        fn: function accion(this: ClientPlugin, id: string, input: PulsarAccion): Promise<Tk> {
          return this.call<Tk>("accion", input, { id });
        },
      },
    },
    tableros: {
      description: "`GET tks/s/tableros`: los tableros de la empresa (los que junta sus flujos).",
      method: "GET",
      path: "@plural/tableros",
      security: "protected",
      returns: "json",
      action: {
        /** `GET tks/s/tableros`: los tableros de la empresa con sus flujos y su tarjeta. */
        fn: function tableros(this: ClientPlugin): Promise<FilaTablero[]> {
          return this.call<FilaTablero[]>("tableros");
        },
      },
    },
    tablero: {
      description: "`GET tks/s/tablero/{tablero}`: el tablero con sus columnas unidas, los tiquetes que ve la sesión y lo que puede hacer con cada uno.",
      method: "GET",
      path: "@plural/tablero/{tablero}",
      security: "protected",
      returns: "json",
      action: {
        /** `GET tks/s/tablero/{tablero}`: la vista del tablero (columnas, tiquetes y permisos por tarjeta). */
        fn: function tablero(this: ClientPlugin, tablero: string): Promise<VistaTablero> {
          return this.call<VistaTablero>("tablero", undefined, { tablero });
        },
      },
    },
    definirTablero: {
      description: "`PUT tks/s/tableros/{tablero}`: define o cambia un tablero (sus flujos y su tarjeta) sin tocar código.",
      method: "PUT",
      path: "@plural/tableros/{tablero}",
      security: "protected",
      zod: ZTableroInput,
      returns: "json",
      action: {
        /** `PUT tks/s/tableros/{tablero}`: define o cambia un tablero (declarativo: sin codigo). */
        fn: function definirTablero(this: ClientPlugin, tablero: string, input: TableroInput): Promise<FilaTablero> {
          return this.call<FilaTablero>("definirTablero", input, { tablero });
        },
      },
    },
    clasificar: {
      description: "`POST tks/s/clasificar`: decide si el texto es un TIQUETE o un ERROR del sistema y crea lo que corresponda (lo llama el bot).",
      method: "POST",
      path: "@plural/clasificar",
      security: "protected",
      zod: ZClasificar,
      returns: "json",
      action: {
        /** `POST tks/s/clasificar`: decide TIQUETE vs ERROR del sistema y crea lo que corresponda (el bot la llama). */
        fn: function clasificar(this: ClientPlugin, input: ClasificarInput): Promise<Clasificacion> {
          return this.call<Clasificacion>("clasificar", input);
        },
      },
    },
  },
};
