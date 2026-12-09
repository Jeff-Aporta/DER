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
import { administrable, exposed, listar, mayus, nonNullable, pk, security, virtual } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ChatTks, Clasificacion, ClasificarInput, ComentarInput, EstadoInput, EventoTk, FlujoFila, FlujoInput, ListaFiltros, PaginaTks, Tk, TransicionInput, TipoTkFila, TipoTkInput, VencidoTk } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts";
import { ESTADO_TK_POR_DEFECTO, PRIORIDAD_TK_POR_DEFECTO, TIPO_TK_POR_DEFECTO, ZAsignar, ZClasificar, ZComentar, ZEstado, ZFlujoCatalogoTk, ZTransicion, ZTipoCatalogoTk } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts";
import { limpiarFiltros } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/normas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/clasificacion.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/flujos.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/normas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/tablero.ts";

/** JSON transversal de tiquetes: la entidad `tks` (con su CRUD del core) y los procedimientos del tablero. */
export const tksPlugin: PluginDef = {
  name: "tks",
  singular: "tks",
  plural: "tks",
  // @tk -> tk/{id} (un tiquete, con su llave)
  alias: { tk: "tk/{id}" },
  entities: {
    tks: {
      name: "@name.tk",
      singular: "tk",
      plural: "@plural",
      table: "ops_tks",
      exposed,
      administrable,
      security,
      schema: {
        columns: {
          id: { type: "string", pk, length: 40, sequence: { name: "ops_tks_id", start: 1, increment: 1, base: 36, as: "string", mayus, pattern: "{n:6}" }, listar },
          iempresa: { type: "string", length: 40, listar },
          tipo: { type: "string", length: 40, nonNullable, default: TIPO_TK_POR_DEFECTO, listar },
          estado: { type: "string", length: 40, nonNullable, default: ESTADO_TK_POR_DEFECTO, listar },
          flujo: { type: "string", length: 40, listar },
          paso: { type: "string", length: 40, listar },
          fhsla: { type: "datetime", listar },
          titulo: { type: "string", length: 300, listar },
          contenido: { type: "text" },
          jtodo: { type: "json" },
          datos: { type: "json" },
          prioridad: { type: "string", length: 40, nonNullable, default: PRIORIDAD_TK_POR_DEFECTO, listar },
          fcha: { type: "datetime" },
          fchaFin: { type: "datetime" },
          bfinalizado: { type: "bool", default: false, listar },
          fhcre: { type: "datetime", listar },
          fhact: { type: "datetime" },
          bactivo: { type: "bool", default: true, listar },
          iusuario: { type: "string", length: 120, listar },
          iusuarioAsignado: { type: "string", length: 120, listar },
          jasignados: { type: "json" },
          ichat: { type: "string", length: 40, listar },
          iexterno: { type: "string", length: 200, listar },
          qtotalmensajes: { type: "int", virtual },
          qcalificacion: { type: "float", virtual },
        },
      },
    },
    flujos: {
      name: "@name.flujo",
      singular: "@singular/flujo",
      plural: "@plural/flujos",
      table: "ops_tks_flujos",
      exposed: false,
      administrable: false,
      security,
      schema: {
        columns: {
          iempresa: { type: "string", pk, length: 40, listar },
          flujo: { type: "string", pk, length: 40, listar },
          nombre: { type: "string", length: 160, nonNullable, listar },
          descripcion: { type: "text" },
          pasos: { type: "json" },
          bactivo: { type: "bool", default: true, listar },
          fhcre: { type: "datetime", listar },
          fhact: { type: "datetime" },
        },
      },
    },
    tipos: {
      name: "@name.tipo",
      singular: "@singular/tipo",
      plural: "@plural/tipos",
      table: "ops_tks_tipos",
      exposed: false,
      administrable: false,
      security,
      schema: {
        columns: {
          iempresa: { type: "string", pk, length: 40, listar },
          tipo: { type: "string", pk, length: 40, listar },
          nombre: { type: "string", length: 160, nonNullable, listar },
          descripcion: { type: "text" },
          estados: { type: "json" },
          cierran: { type: "json" },
          campos: { type: "json" },
          bactivo: { type: "bool", default: true, listar },
          fhcre: { type: "datetime", listar },
          fhact: { type: "datetime" },
        },
      },
    },
    eventos: {
      name: "@name.evento",
      singular: "@singular/evento",
      plural: "@plural/eventos",
      table: "ops_tks_eventos",
      exposed: false,
      administrable: false,
      security,
      schema: {
        columns: {
          id: { type: "string", pk, length: 40, listar },
          iempresa: { type: "string", length: 40, listar },
          itk: { type: "string", length: 40, nonNullable, listar },
          clase: { type: "string", length: 40, nonNullable, listar },
          estadoAnterior: { type: "string", length: 40 },
          estado: { type: "string", length: 40, listar },
          iusuario: { type: "string", length: 120 },
          texto: { type: "text" },
          datos: { type: "json" },
          adjuntos: { type: "json" },
          fhcre: { type: "datetime", nonNullable, listar },
        },
      },
    },
  },
  irregularPaths: {
    mis: {
      method: "GET",
      path: "tks/mis",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET tks/mis`: los tks que la sesion puede ver (creador, asignados por usuario, rol o grupo). */
        mis(this: ClientPlugin, filtros?: ListaFiltros): Promise<PaginaTks> {
          return this.call<PaginaTks>("mis", limpiarFiltros(filtros));
        },
      },
    },
    catalogo: {
      method: "GET",
      path: "tks/catalogo",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET tks/catalogo`: los tipos de la empresa con sus estados y sus campos (lo declarativo). */
        catalogo(this: ClientPlugin): Promise<TipoTkFila[]> {
          return this.call<TipoTkFila[]>("catalogo");
        },
      },
    },
    tipo: {
      method: "PUT",
      path: "tks/catalogo/{tipo}",
      security: "protected",
      zod: ZTipoCatalogoTk,
      returns: "json",
      ops: {
        /** `PUT tks/catalogo/{tipo}`: define o cambia un tipo de la empresa sin tocar codigo. */
        tipo(this: ClientPlugin, tipo: string, input: TipoTkInput): Promise<TipoTkFila> {
          return this.call<TipoTkFila>("tipo", input, { tipo });
        },
      },
    },
    flujos: {
      method: "GET",
      path: "tks/flujos",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET tks/flujos`: los flujos de la empresa con sus pasos (la maquina de estados que declaro la app). */
        flujos(this: ClientPlugin): Promise<FlujoFila[]> {
          return this.call<FlujoFila[]>("flujos");
        },
      },
    },
    flujo: {
      method: "PUT",
      path: "tks/flujos/{flujo}",
      security: "protected",
      zod: ZFlujoCatalogoTk,
      returns: "json",
      ops: {
        /** `PUT tks/flujos/{flujo}`: define o cambia un flujo (los pasos, en orden) sin tocar codigo. */
        flujo(this: ClientPlugin, flujo: string, input: FlujoInput): Promise<FlujoFila> {
          return this.call<FlujoFila>("flujo", input, { flujo });
        },
      },
    },
    transicion: {
      method: "POST",
      path: "@tk/transicion",
      security: "protected",
      zod: ZTransicion,
      returns: "json",
      ops: {
        /** `POST tks/{id}/transicion`: avanza el tiquete al paso siguiente de su flujo (la transicion la valida el flujo). */
        transicion(this: ClientPlugin, id: string, input: TransicionInput): Promise<Tk> {
          return this.call<Tk>("transicion", input, { id });
        },
      },
    },
    vencidos: {
      method: "GET",
      path: "tks/vencidos",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET tks/vencidos`: los tiquetes que han pasado el SLA de su paso. */
        vencidos(this: ClientPlugin): Promise<VencidoTk[]> {
          return this.call<VencidoTk[]>("vencidos");
        },
      },
    },
    historial: {
      method: "GET",
      path: "@tk/historial",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET tks/{id}/historial`: los eventos del tk (alta asignacion, estado comentario, baja), en orden de llegada. */
        historial(this: ClientPlugin, id: string): Promise<{ tk: Tk; eventos: EventoTk[] }> {
          return this.call<{ tk: Tk; eventos: EventoTk[] }>("historial", undefined, { id });
        },
      },
    },
    asignacion: {
      method: "POST",
      path: "@tk/asignacion",
      security: "protected",
      zod: ZAsignar,
      returns: "json",
      ops: {
        /** `POST tks/{id}/asignacion`: le pone responsable y lo pasa a `ASIGNADO` si estaba en `POR_HACER`. */
        asignacion(this: ClientPlugin, id: string, input: { iusuarioAsignado: string; nota?: string | null}): Promise<Tk> {
          return this.call<Tk>("asignacion", input, { id });
        },
      },
    },
    adopcion: {
      method: "POST",
      path: "@tk/adopcion",
      security: "protected",
      returns: "json",
      ops: {
        /** `POST tks/{id}/adopcion`: el usuario de la sesion toma el tk (sin responsable o ya suyo). */
        adopcion(this: ClientPlugin, id: string): Promise<Tk> {
          return this.call<Tk>("adopcion", undefined, { id });
        },
      },
    },
    estado: {
      method: "POST",
      path: "@tk/estado",
      security: "protected",
      zod: ZEstado,
      returns: "json",
      ops: {
        /** `POST tks/{id}/estado`: mueve el tk por la maquina de estados y deja el comentario en el historial. */
        estado(this: ClientPlugin, id: string, input: EstadoInput): Promise<Tk> {
          return this.call<Tk>("estado", input, { id });
        },
      },
    },
    comentario: {
      method: "POST",
      path: "@tk/comentario",
      security: "protected",
      zod: ZComentar,
      returns: "json",
      ops: {
        /** `POST tks/{id}/comentario`: agrega un comentario al historial. */
        comentario(this: ClientPlugin, id: string, input: ComentarInput): Promise<{ evento: EventoTk }> {
          return this.call<{ evento: EventoTk }>("comentario", input, { id });
        },
      },
    },
    chat: {
      method: "GET",
      path: "tks/chat",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET tks/chat?ichat=`: los tks de esa conversacion, el mas reciente primero. */
        chat(this: ClientPlugin, ichat: string): Promise<ChatTks> {
          return this.call<ChatTks>("chat", { ichat });
        },
      },
    },
    clasificar: {
      method: "POST",
      path: "tks/clasificar",
      security: "protected",
      zod: ZClasificar,
      returns: "json",
      ops: {
        /** `POST tks/clasificar`: decide TIQUETE vs ERROR del sistema y crea lo que corresponda (el bot la llama). */
        clasificar(this: ClientPlugin, input: ClasificarInput): Promise<Clasificacion> {
          return this.call<Clasificacion>("clasificar", input);
        },
      },
    },
  },
};
