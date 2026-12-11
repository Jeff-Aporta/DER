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
 * y `atencion/s/calificar`, protegidas por id de chat + código de 4 dígitos y por el plazo configurable).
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
import { nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { limpioAtencion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/fns/logica.ts";
import type { Borrador, CAPACIDADES, CalificacionAtencion, CalificarAtencionInput, ChatAtencion, Entrenamiento, EnviarAtencionInput, MensajeAtencion, ModoInput, ResolverBorradorInput, VistaCalificacion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/schemas.ts";
import { CANALES_ATENCION, CLASES_ENTRENAMIENTO, DIRECCIONES, ESTADO_BORRADOR_PENDIENTE, ESTADO_CHAT_ABIERTO, ESTADO_MENSAJE_RECIBIDO, ESTADOS_BORRADOR, ESTADOS_CHAT, MODOS, MODO_POR_DEFECTO, ORIGENES, TIPO_MENSAJE_POR_DEFECTO, TIPOS_MENSAJE, ZCalificarAtencion, ZEnviarAtencion, ZModo, ZResolverBorrador } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/fns/logica.ts";

/** JSON transversal de atención: siete entidades (no publicadas por CRUD) y sus rutas. */
export const atencionPlugin: PluginDef = {
  name: "atencion",
  singular: "atencion",
  plural: "atencion/s",
  entities: {
    canales: {
      ...BASE_OCULTA,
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
          modo: { type: "string", enum: MODOS, default: MODO_POR_DEFECTO },
          bactivo: { type: "bool", default: true },
          jdata: { type: "json" },
          fhcre: { type: "datetime", nonNullable },
        },
      },
    },
    clientes: {
      ...BASE_OCULTA,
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
      ...BASE_OCULTA,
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
          estado: { type: "string", enum: ESTADOS_CHAT, default: ESTADO_CHAT_ABIERTO },
          fhventana: { type: "datetime" },
          fhultimo: { type: "datetime", nonNullable },
          fhcre: { type: "datetime", nonNullable },
        },
      },
    },
    mensajes: {
      ...BASE_OCULTA,
      name: "@name.mensaje",
      singular: "@singular/mensaje",
      plural: "@plural/mensajes",
      table: "com_atencion_mensajes",
      schema: {
        columns: {
          id: { type: "string", pk, length: 40 },
          iempresa: { type: "string", length: 40, nonNullable },
          ichat: { type: "string", length: 40, nonNullable },
          direccion: { type: "string", enum: DIRECCIONES, nonNullable },
          origen: { type: "string", enum: ORIGENES, nonNullable },
          iusuario: { type: "string", length: 120 },
          tipo: { type: "string", enum: TIPOS_MENSAJE, default: TIPO_MENSAJE_POR_DEFECTO },
          texto: { type: "text" },
          jcontenido: { type: "json" },
          ireply: { type: "string", length: 40 },
          iexterno: { type: "string", length: 200 },
          estado: { type: "string", length: 20, default: ESTADO_MENSAJE_RECIBIDO },
          error: { type: "text" },
          fhcre: { type: "datetime", nonNullable },
        },
      },
    },
    borradores: {
      ...BASE_OCULTA,
      name: "@name.borrador",
      singular: "@singular/borrador",
      plural: "@plural/borradores",
      table: "com_atencion_borradores",
      schema: {
        columns: {
          id: { type: "string", pk, length: 40 },
          iempresa: { type: "string", length: 40, nonNullable },
          ichat: { type: "string", length: 40, nonNullable },
          tipo: { type: "string", enum: TIPOS_MENSAJE, default: TIPO_MENSAJE_POR_DEFECTO },
          texto: { type: "text" },
          jcontenido: { type: "json" },
          estado: { type: "string", enum: ESTADOS_BORRADOR, default: ESTADO_BORRADOR_PENDIENTE },
          iusuario: { type: "string", length: 120 },
          fhcre: { type: "datetime", nonNullable },
          fhresuelto: { type: "datetime" },
        },
      },
    },
    entrenamientos: {
      ...BASE_OCULTA,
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
          clase: { type: "string", enum: CLASES_ENTRENAMIENTO, nonNullable },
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
      ...BASE_OCULTA,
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
      path: "@plural/capacidades",
      security: "protected",
      returns: "json",
      action: {
        /** `GET atencion/s/capacidades`: la matriz canal × tipo de mensaje que permite cada canal. */
        fn: function capacidades(this: ClientPlugin): Promise<typeof CAPACIDADES> {
          return this.call<typeof CAPACIDADES>("capacidades");
        },
      },
    },
    chats: {
      method: "GET",
      path: "@chats#plural",
      security: "protected",
      returns: "json",
      action: {
        /** `GET atencion/s/chats?limite=`: los chats de la empresa activa, el más reciente primero. */
        fn: function chats(this: ClientPlugin, query?: { limite?: number }): Promise<ChatAtencion[]> {
          return this.call<ChatAtencion[]>("chats", limpioAtencion(query));
        },
      },
    },
    mensajes: {
      method: "GET",
      path: "@mensajes#plural",
      security: "protected",
      returns: "json",
      action: {
        /** `GET atencion/s/mensajes?ichat=&limite=&antes=`: la conversación en orden cronológico. */
        fn: function mensajes(this: ClientPlugin, query: { ichat: string; limite?: number; antes?: string }): Promise<MensajeAtencion[]> {
          return this.call<MensajeAtencion[]>("mensajes", limpioAtencion(query));
        },
      },
    },
    enviar: {
      method: "POST",
      path: "@plural/enviar",
      security: "protected",
      zod: ZEnviarAtencion,
      returns: "json",
      action: {
        /** `POST atencion/s/enviar`: un humano envía cualquier tipo que el canal permita (en WhatsApp, fuera de las 24 h, solo plantilla). */
        fn: function enviar(this: ClientPlugin, input: EnviarAtencionInput): Promise<MensajeAtencion> {
          return this.call<MensajeAtencion>("enviar", input);
        },
      },
    },
    borradores: {
      method: "GET",
      path: "@borradores#plural",
      security: "protected",
      returns: "json",
      action: {
        /** `GET atencion/s/borradores?ichat=`: lo que el bot propuso y espera decisión (modo entrenamiento). */
        fn: function borradores(this: ClientPlugin, query?: { ichat?: string }): Promise<Borrador[]> {
          return this.call<Borrador[]>("borradores", limpioAtencion(query));
        },
      },
    },
    resolver: {
      method: "POST",
      path: "@borradores#plural/resolver",
      security: "protected",
      zod: ZResolverBorrador,
      returns: "json",
      action: {
        /** `POST atencion/s/borradores/resolver`: `enviar` tal cual, `corregir` (envía el texto corregido y guarda el ejemplo), `reportar` (error de redacción con contexto) o `descartar`. */
        fn: function resolver(this: ClientPlugin, input: ResolverBorradorInput): Promise<{ borrador: Borrador; mensaje: MensajeAtencion | null; entrenamiento: Entrenamiento | null }> {
          return this.call("resolver", input);
        },
      },
    },
    modo: {
      method: "POST",
      path: "@plural/modo",
      security: "protected",
      zod: ZModo,
      returns: "json",
      action: {
        /** `POST atencion/s/modo`: `auto` o `entrenamiento` por chat o por canal (`modo: null` en un chat hereda el del canal). */
        fn: function modo(this: ClientPlugin, input: ModoInput): Promise<{ actualizados: number }> {
          return this.call<{ actualizados: number }>("modo", input);
        },
      },
    },
    entrenamientos: {
      method: "GET",
      path: "@entrenamientos#plural",
      security: "protected",
      returns: "json",
      action: {
        /** `GET atencion/s/entrenamientos?limite=`: correcciones y errores reportados (para mejorar el contrato del bot). */
        fn: function entrenamientos(this: ClientPlugin, query?: { limite?: number }): Promise<Entrenamiento[]> {
          return this.call<Entrenamiento[]>("entrenamientos", limpioAtencion(query));
        },
      },
    },
    calificacion: {
      method: "GET",
      path: "@calificaciones#singular",
      security: "public",
      returns: "json",
      action: {
        /** `GET atencion/calificacion?ichat=&codigo=`: PÚBLICA, para el cliente final: mensajes calificables y su plazo. */
        fn: function calificacion(this: ClientPlugin, query: { ichat: string; codigo: string }): Promise<VistaCalificacion> {
          return this.call<VistaCalificacion>("calificacion", limpioAtencion(query));
        },
      },
    },
    calificar: {
      method: "POST",
      path: "@plural/calificar",
      security: "public",
      zod: ZCalificarAtencion,
      returns: "json",
      action: {
        /** `POST atencion/s/calificar`: PÚBLICA: califica un mensaje (1 a 5, motivos) dentro del plazo; una por mensaje (se reemplaza). */
        fn: function calificar(this: ClientPlugin, input: CalificarAtencionInput): Promise<CalificacionAtencion> {
          return this.call<CalificacionAtencion>("calificar", input);
        },
      },
    },
  },
};
