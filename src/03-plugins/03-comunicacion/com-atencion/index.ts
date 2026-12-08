/**
 * Plugin de atención conversacional omnicanal: el JSON TRANSVERSAL. WhatsApp y Telegram con canales del negocio,
 * clientes finales, chats (id + código de 4 dígitos), mensajes de todos los tipos, modo auto/entrenamiento con
 * borradores y ejemplos de entrenamiento, y calificación del cliente final por mensaje. Reutilizable: aislamiento por
 * `iempresa` (cualquier inquilino); la sesión la aporta el consumidor con `services.contexto`.
 *
 *   com_atencion_canales          (id, iempresa, canal, icuenta, nombre, cuenta, modo, bactivo, jdata, fhcre)  ← (canal, icuenta) único: una cuenta, una empresa
 *   com_atencion_clientes         (id, iempresa, icanal, iexterno, nombre, username, idioma, jetiquetas, icontacto, jdata, fhprimero, fhultimo)
 *   com_atencion_chats            (id, iempresa, icanal, icliente, modo, codigo, estado, fhventana, fhultimo, fhcre)
 *   com_atencion_mensajes         (id, iempresa, ichat, direccion, origen, iusuario, tipo, texto, jcontenido, ireply, iexterno, estado, error, fhcre)
 *   com_atencion_borradores       (id, iempresa, ichat, tipo, texto, jcontenido, estado, iusuario, fhcre, fhresuelto)
 *   com_atencion_entrenamientos   (id, iempresa, ichat, iborrador, clase, propuesto, corregido, motivo, jcontexto, iusuario, fhcre)
 *   com_atencion_calificaciones   (id, iempresa, ichat, imensaje, valor, jmotivos, comentario, fhcre)
 *
 * Las entidades NO se publican por CRUD (`exposed: false`): sus rutas viven en el espacio `atencion/` y los
 * procedimientos (los chats, los mensajes, el envío, los borradores, el modo, los entrenamientos y la calificación)
 * son los que se hablan en HTTP.
 *
 * Rutas `protected` (la empresa sale de `services.contexto`) y dos públicas del cliente final (`atencion/calificacion`
 * y `atencion/calificar`, protegidas por id de chat + código de 4 dígitos y por el plazo configurable).
 *
 * ```ts
 * const at = createClient(atencionPlugin, { baseUrl: "/api", headers: auth.headers });
 * const { mensajes } = await at.mensajes({ ichat });
 * await at.enviar({ ichat, texto: "Hola" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { nonNullable, pk, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { limpioAtencion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/lu.ts";
import { type Borrador, type CalificacionAtencion, type CalificarAtencionInput, CANALES_ATENCION, type ChatAtencion, type Entrenamiento, type EnviarAtencionInput, type MensajeAtencion, MODOS, type ModoInput, ORIGENES, type ResolverBorradorInput, TIPOS_MENSAJE, type VistaCalificacion, ZCalificarAtencion, ZEnviarAtencion, ZModo, ZResolverBorrador, type CAPACIDADES } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/lu.ts";

const base = { exposed: false, administrable: false, security } as const;

/** JSON transversal de atención: siete entidades (no publicadas por CRUD) y sus rutas. */
export const atencionPlugin: PluginDef = {
  name: "atencion",
  singular: "atencion",
  plural: "atencion",
  mcp: { entidades: [], procedimientos: ["capacidades", "chats", "mensajes", "enviar", "borradores", "resolver", "modo", "entrenamientos", "calificacion", "calificar"] },
  entities: {
    canales: {
      ...base,
      name: "@name.canal",
      singular: "@singular/canal",
      plural: "@plural/canales",
      table: "com_atencion_canales",
      schema: {
        columns: {
          id: { type: "string", pk, length: 40 },
          iempresa: { type: "string", length: 40, nonNullable },
          canal: { type: "string", enum: CANALES_ATENCION, nonNullable },
          icuenta: { type: "string", length: 120, nonNullable },
          nombre: { type: "string", length: 160, nonNullable },
          cuenta: { type: "string", length: 160 },
          modo: { type: "string", enum: MODOS, default: "entrenamiento" },
          bactivo: { type: "bool", default: true },
          jdata: { type: "json" },
          fhcre: { type: "datetime", nonNullable },
        },
      },
    },
    clientes: {
      ...base,
      name: "@name.cliente",
      singular: "@singular/cliente",
      plural: "@plural/clientes",
      table: "com_atencion_clientes",
      schema: {
        columns: {
          id: { type: "string", pk, length: 40 },
          iempresa: { type: "string", length: 40, nonNullable },
          icanal: { type: "string", length: 40, nonNullable },
          iexterno: { type: "string", length: 120, nonNullable },
          nombre: { type: "string", length: 160 },
          username: { type: "string", length: 120 },
          idioma: { type: "string", length: 20 },
          jetiquetas: { type: "json" },
          icontacto: { type: "string", length: 40 },
          jdata: { type: "json" },
          fhprimero: { type: "datetime", nonNullable },
          fhultimo: { type: "datetime", nonNullable },
        },
      },
    },
    chats: {
      ...base,
      name: "@name.chat",
      singular: "@singular/chat",
      plural: "@plural/chats",
      table: "com_atencion_chats",
      schema: {
        columns: {
          id: { type: "string", pk, length: 40 },
          iempresa: { type: "string", length: 40, nonNullable },
          icanal: { type: "string", length: 40, nonNullable },
          icliente: { type: "string", length: 40, nonNullable },
          modo: { type: "string", enum: MODOS },
          codigo: { type: "string", length: 4, nonNullable },
          estado: { type: "string", enum: ["abierto", "cerrado"], default: "abierto" },
          fhventana: { type: "datetime" },
          fhultimo: { type: "datetime", nonNullable },
          fhcre: { type: "datetime", nonNullable },
        },
      },
    },
    mensajes: {
      ...base,
      name: "@name.mensaje",
      singular: "@singular/mensaje",
      plural: "@plural/mensajes",
      table: "com_atencion_mensajes",
      schema: {
        columns: {
          id: { type: "string", pk, length: 40 },
          iempresa: { type: "string", length: 40, nonNullable },
          ichat: { type: "string", length: 40, nonNullable },
          direccion: { type: "string", enum: ["entrante", "saliente"], nonNullable },
          origen: { type: "string", enum: ORIGENES, nonNullable },
          iusuario: { type: "string", length: 120 },
          tipo: { type: "string", enum: TIPOS_MENSAJE, default: "texto" },
          texto: { type: "text" },
          jcontenido: { type: "json" },
          ireply: { type: "string", length: 40 },
          iexterno: { type: "string", length: 200 },
          estado: { type: "string", length: 20, default: "recibido" },
          error: { type: "text" },
          fhcre: { type: "datetime", nonNullable },
        },
      },
    },
    borradores: {
      ...base,
      name: "@name.borrador",
      singular: "@singular/borrador",
      plural: "@plural/borradores",
      table: "com_atencion_borradores",
      schema: {
        columns: {
          id: { type: "string", pk, length: 40 },
          iempresa: { type: "string", length: 40, nonNullable },
          ichat: { type: "string", length: 40, nonNullable },
          tipo: { type: "string", enum: TIPOS_MENSAJE, default: "texto" },
          texto: { type: "text" },
          jcontenido: { type: "json" },
          estado: { type: "string", enum: ["pendiente", "enviado", "corregido", "reportado", "descartado"], default: "pendiente" },
          iusuario: { type: "string", length: 120 },
          fhcre: { type: "datetime", nonNullable },
          fhresuelto: { type: "datetime" },
        },
      },
    },
    entrenamientos: {
      ...base,
      name: "@name.entrenamiento",
      singular: "@singular/entrenamiento",
      plural: "@plural/entrenamientos",
      table: "com_atencion_entrenamientos",
      schema: {
        columns: {
          id: { type: "string", pk, length: 40 },
          iempresa: { type: "string", length: 40, nonNullable },
          ichat: { type: "string", length: 40, nonNullable },
          iborrador: { type: "string", length: 40, nonNullable },
          clase: { type: "string", enum: ["correccion", "error_redaccion"], nonNullable },
          propuesto: { type: "text" },
          corregido: { type: "text" },
          motivo: { type: "text" },
          jcontexto: { type: "json" },
          iusuario: { type: "string", length: 120, nonNullable },
          fhcre: { type: "datetime", nonNullable },
        },
      },
    },
    calificaciones: {
      ...base,
      name: "@name.calificacion",
      singular: "@singular/calificacion",
      plural: "@plural/calificaciones",
      table: "com_atencion_calificaciones",
      schema: {
        columns: {
          id: { type: "string", pk, length: 40 },
          iempresa: { type: "string", length: 40, nonNullable },
          ichat: { type: "string", length: 40, nonNullable },
          imensaje: { type: "string", length: 40, nonNullable },
          valor: { type: "int", nonNullable },
          jmotivos: { type: "json" },
          comentario: { type: "text" },
          fhcre: { type: "datetime", nonNullable },
        },
      },
    },
  },
  irregularPaths: {
    capacidades: {
      method: "GET",
      path: "atencion/capacidades",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET atencion/capacidades`: la matriz canal × tipo de mensaje que permite cada canal. */
        capacidades(this: ClientPlugin): Promise<typeof CAPACIDADES> {
          return this.call<typeof CAPACIDADES>("capacidades");
        },
      },
    },
    chats: {
      method: "GET",
      path: "atencion/chats",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET atencion/chats?limite=`: los chats de la empresa activa, el más reciente primero. */
        chats(this: ClientPlugin, query?: { limite?: number }): Promise<ChatAtencion[]> {
          return this.call<ChatAtencion[]>("chats", limpioAtencion(query));
        },
      },
    },
    mensajes: {
      method: "GET",
      path: "atencion/mensajes",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET atencion/mensajes?ichat=&limite=&antes=`: la conversación en orden cronológico. */
        mensajes(this: ClientPlugin, query: { ichat: string; limite?: number; antes?: string }): Promise<MensajeAtencion[]> {
          return this.call<MensajeAtencion[]>("mensajes", limpioAtencion(query));
        },
      },
    },
    enviar: {
      method: "POST",
      path: "atencion/enviar",
      security: "protected",
      zod: ZEnviarAtencion,
      returns: "json",
      ops: {
        /** `POST atencion/enviar`: un humano envía cualquier tipo que el canal permita (en WhatsApp, fuera de las 24 h, solo plantilla). */
        enviar(this: ClientPlugin, input: EnviarAtencionInput): Promise<MensajeAtencion> {
          return this.call<MensajeAtencion>("enviar", input);
        },
      },
    },
    borradores: {
      method: "GET",
      path: "atencion/borradores",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET atencion/borradores?ichat=`: lo que el bot propuso y espera decisión (modo entrenamiento). */
        borradores(this: ClientPlugin, query?: { ichat?: string }): Promise<Borrador[]> {
          return this.call<Borrador[]>("borradores", limpioAtencion(query));
        },
      },
    },
    resolver: {
      method: "POST",
      path: "atencion/borradores/resolver",
      security: "protected",
      zod: ZResolverBorrador,
      returns: "json",
      ops: {
        /** `POST atencion/borradores/resolver`: `enviar` tal cual, `corregir` (envía el texto corregido y guarda el ejemplo), `reportar` (error de redacción con contexto) o `descartar`. */
        resolver(this: ClientPlugin, input: ResolverBorradorInput): Promise<{ borrador: Borrador; mensaje: MensajeAtencion | null; entrenamiento: Entrenamiento | null }> {
          return this.call("resolver", input);
        },
      },
    },
    modo: {
      method: "POST",
      path: "atencion/modo",
      security: "protected",
      zod: ZModo,
      returns: "json",
      ops: {
        /** `POST atencion/modo`: `auto` o `entrenamiento` por chat o por canal (`modo: null` en un chat hereda el del canal). */
        modo(this: ClientPlugin, input: ModoInput): Promise<{ actualizados: number }> {
          return this.call<{ actualizados: number }>("modo", input);
        },
      },
    },
    entrenamientos: {
      method: "GET",
      path: "atencion/entrenamientos",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET atencion/entrenamientos?limite=`: correcciones y errores reportados (para mejorar el contrato del bot). */
        entrenamientos(this: ClientPlugin, query?: { limite?: number }): Promise<Entrenamiento[]> {
          return this.call<Entrenamiento[]>("entrenamientos", limpioAtencion(query));
        },
      },
    },
    calificacion: {
      method: "GET",
      path: "atencion/calificacion",
      security: "public",
      returns: "json",
      ops: {
        /** `GET atencion/calificacion?ichat=&codigo=`: PÚBLICA, para el cliente final: mensajes calificables y su plazo. */
        calificacion(this: ClientPlugin, query: { ichat: string; codigo: string }): Promise<VistaCalificacion> {
          return this.call<VistaCalificacion>("calificacion", limpioAtencion(query));
        },
      },
    },
    calificar: {
      method: "POST",
      path: "atencion/calificar",
      security: "public",
      zod: ZCalificarAtencion,
      returns: "json",
      ops: {
        /** `POST atencion/calificar`: PÚBLICA: califica un mensaje (1 a 5, motivos) dentro del plazo; una por mensaje (se reemplaza). */
        calificar(this: ClientPlugin, input: CalificarAtencionInput): Promise<CalificacionAtencion> {
          return this.call<CalificacionAtencion>("calificar", input);
        },
      },
    },
  },
};
