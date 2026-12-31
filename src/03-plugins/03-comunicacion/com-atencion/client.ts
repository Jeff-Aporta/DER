/**
 * Plugin de atención conversacional omnicanal: el JSON TRANSVERSAL. WhatsApp y Telegram con canales del negocio,
 * clientes finales, chats (id + código de 4 dígitos), mensajes de todos los tipos, modo auto/entrenamiento con
 * borradores y ejemplos de entrenamiento, y calificación del cliente final por mensaje. Reutilizable: aislamiento por
 * `iempresa` (cualquier inquilino); la sesión la aporta el consumidor con `services.contexto`.
 *
 *   com_atencion_canales          (id, iempresa, canal, icuenta, nombre, cuenta, modo, bactivo, jdata, fhcre)  ← (canal, icuenta) único: una cuenta, una empresa
 *   com_atencion_clientes         (id, iempresa, icanal, iexterno, nombre, username, idioma, jetiquetas, icontacto, jdata, fhprimero, fhultimo)
 *   com_atencion_chats            (id, iempresa, icanal, icliente, modo, codigo, estado, fhventana, fhultimo, fhcre)
 *   com_atencion_mensajes         (id, iempresa, ichat, direccion, origen, iusuario, tipo, texto, jcontenido, ireply, iexterno, estado, error, motivo_fallo, intentos, fhintento, fhcre)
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
import { limpioAtencion } from "./fns/logica.ts";
import type { Borrador, CAPACIDADES, CalificacionAtencion, CalificarAtencionInput, ChatAtencion, Entrenamiento, EnviarAtencionInput, MensajeAtencion, ModoInput, ReintentarInput, ReintentoResultado, ResolverBorradorInput, VentanaChat, VistaCalificacion } from "./schemas.ts";
import { CANALES_ATENCION, CLASES_ENTRENAMIENTO, DIRECCIONES, ESTADO_BORRADOR_PENDIENTE, ESTADO_CHAT_ABIERTO, ESTADO_MENSAJE_RECIBIDO, ESTADOS_BORRADOR, ESTADOS_CHAT, MODOS, MODO_POR_DEFECTO, MOTIVOS_FALLO, ORIGENES, TIPO_MENSAJE_POR_DEFECTO, TIPOS_MENSAJE, ZCalificarAtencion, ZEnviarAtencion, ZModo, ZReintentar, ZResolverBorrador } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/logica.ts";

/** JSON transversal de atención: siete entidades (no publicadas por CRUD) y sus rutas. */
export const atencionPlugin: PluginDef = {
  name: "atencion",
  description: "Atención conversacional omnicanal (WhatsApp y Telegram): canales del negocio, clientes finales, chats con código de 4 dígitos, mensajes de todos los tipos, modo auto o entrenamiento con borradores, y calificación del cliente por mensaje. Aísla por empresa (`iempresa`).",
  groups: {
    conversacion: { name: "Conversación", description: "Canales, clientes, chats y mensajes que componen la atención." },
    entrenamiento: { name: "Entrenamiento", description: "Borradores del bot y ejemplos de corrección con los que se mejora su contrato." },
    calificacion: { name: "Calificación", description: "Calificación del servicio que da el cliente final a cada mensaje." },
  },
  singular: "atencion",
  plural: "atencion/s",
  entities: {
    canales: {
      ...BASE_OCULTA,
      name: "@name.canal",
      singular: "@singular/canal",
      plural: "@plural/canales",
      table: "com_atencion_canales",
      description: "Una cuenta del negocio que atiende (WhatsApp, Telegram, Messenger o Instagram); la cuenta pertenece a una sola empresa.",
      groups: ["conversacion"],
      schema: {
        description: "Tabla de canales: una fila por cuenta del negocio; (`canal`, `icuenta`) es único, de modo que una cuenta pertenece a una sola empresa.",
        columns: {
          id: { type: "string", pk, length: 40, description: "Identificador del canal." },
          iempresa: { type: "string", length: 40, nonNullable, description: "Empresa dueña del canal (aislamiento por inquilino)." },
          canal: { type: "string", enum: CANALES_ATENCION, nonNullable, description: "Tipo de canal: `whatsapp`, `telegram`, `messenger` o `instagram`." },
          icuenta: { type: "string", length: 120, nonNullable, description: "Identificador de la cuenta en el proveedor del canal; con `canal` es único." },
          nombre: { type: "string", length: 160, nonNullable, description: "Nombre visible del canal." },
          cuenta: { type: "string", length: 160, description: "Número o usuario legible de la cuenta (opcional)." },
          modo: { type: "string", enum: MODOS, default: MODO_POR_DEFECTO, description: "Modo por defecto de los chats del canal: `auto` o `entrenamiento` (por defecto `entrenamiento`)." },
          bactivo: { type: "bool", default: true, description: "Si el canal está activo (por defecto sí)." },
          jdata: { type: "json", description: "Datos propios del canal en JSON." },
          fhcre: { type: "datetime", nonNullable, description: "Fecha y hora en que se registró el canal." },
        },
      },
    },
    clientes: {
      ...BASE_OCULTA,
      name: "@name.cliente",
      singular: "@singular/cliente",
      plural: "@plural/clientes",
      table: "com_atencion_clientes",
      description: "Un cliente final que escribe por un canal, identificado por su id externo en ese canal.",
      groups: ["conversacion"],
      schema: {
        description: "Tabla de clientes finales: una fila por cliente y canal, con su primer y último contacto.",
        columns: {
          id: { type: "string", pk, length: 40, description: "Identificador del cliente." },
          iempresa: { type: "string", length: 40, nonNullable, description: "Empresa dueña del cliente." },
          icanal: { type: "string", length: 40, nonNullable, description: "Canal por el que escribe el cliente." },
          iexterno: { type: "string", length: 120, nonNullable, description: "Identificador del cliente en el canal (número de WhatsApp o id de Telegram)." },
          nombre: { type: "string", length: 160, description: "Nombre del cliente, si el canal lo informa." },
          username: { type: "string", length: 120, description: "Nombre de usuario del cliente, si el canal lo tiene." },
          idioma: { type: "string", length: 20, description: "Idioma del cliente, si el canal lo informa." },
          jetiquetas: { type: "json", description: "Lista JSON de etiquetas asignadas al cliente." },
          icontacto: { type: "string", length: 40, description: "Contacto del CRM al que se vinculó el cliente." },
          jdata: { type: "json", description: "Datos propios del cliente en JSON." },
          fhprimero: { type: "datetime", nonNullable, description: "Fecha y hora del primer mensaje del cliente." },
          fhultimo: { type: "datetime", nonNullable, description: "Fecha y hora del último mensaje del cliente." },
        },
      },
    },
    chats: {
      ...BASE_OCULTA,
      name: "@name.chat",
      singular: "@singular/chat",
      plural: "@plural/chats",
      table: "com_atencion_chats",
      description: "Una conversación entre un cliente y un canal, con su código de 4 dígitos y su modo.",
      groups: ["conversacion"],
      schema: {
        description: "Tabla de chats: una fila por cliente y canal, con el estado, el modo y la ventana de servicio del canal.",
        columns: {
          id: { type: "string", pk, length: 40, description: "Identificador del chat." },
          iempresa: { type: "string", length: 40, nonNullable, description: "Empresa dueña del chat." },
          icanal: { type: "string", length: 40, nonNullable, description: "Canal en el que ocurre el chat." },
          icliente: { type: "string", length: 40, nonNullable, description: "Cliente que conversa." },
          modo: { type: "string", enum: MODOS, description: "Modo del chat: `auto` o `entrenamiento`; vacío hereda el del canal." },
          codigo: { type: "string", length: 4, nonNullable, description: "Código de 4 dígitos que, con el id del chat, permite al cliente final calificar sin sesión." },
          estado: { type: "string", enum: ESTADOS_CHAT, default: ESTADO_CHAT_ABIERTO, description: "Estado del chat: `abierto` (por defecto) o `cerrado`." },
          fhventana: { type: "datetime", description: "Hasta cuándo está abierta la ventana de servicio del canal (24 h por defecto, tras el último mensaje del cliente); solo importa en los canales con ventana y, fuera de ella, en WhatsApp solo se envían plantillas." },
          fhultimo: { type: "datetime", nonNullable, description: "Fecha y hora del último mensaje del chat." },
          fhcre: { type: "datetime", nonNullable, description: "Fecha y hora en que se abrió el chat." },
        },
      },
    },
    mensajes: {
      ...BASE_OCULTA,
      name: "@name.mensaje",
      singular: "@singular/mensaje",
      plural: "@plural/mensajes",
      table: "com_atencion_mensajes",
      description: "Un mensaje del chat, entrante o saliente, de cualquiera de los tipos que admite el canal.",
      groups: ["conversacion"],
      schema: {
        description: "Tabla de mensajes: la conversación completa, con su dirección, origen, tipo y contenido.",
        columns: {
          id: { type: "string", pk, length: 40, description: "Identificador del mensaje." },
          iempresa: { type: "string", length: 40, nonNullable, description: "Empresa dueña del mensaje." },
          ichat: { type: "string", length: 40, nonNullable, description: "Chat al que pertenece el mensaje." },
          direccion: { type: "string", enum: DIRECCIONES, nonNullable, description: "Sentido del mensaje: `entrante` (del cliente) o `saliente`." },
          origen: { type: "string", enum: ORIGENES, nonNullable, description: "Quién lo originó: `cliente`, `usuario` (humano) o `bot`." },
          iusuario: { type: "string", length: 120, description: "Usuario humano que lo envió, si el origen es `usuario`." },
          tipo: { type: "string", enum: TIPOS_MENSAJE, default: TIPO_MENSAJE_POR_DEFECTO, description: "Tipo de mensaje (texto, imagen, audio, plantilla, botones y otros que admite el canal); por defecto texto." },
          texto: { type: "text", description: "Texto del mensaje." },
          jcontenido: { type: "json", description: "Contenido propio del tipo en JSON (media, botones, ubicación y similares)." },
          ireply: { type: "string", length: 40, description: "Mensaje al que responde, si cita otro." },
          iexterno: { type: "string", length: 200, description: "Identificador del mensaje en el canal (wamid o message_id); da idempotencia a los entrantes." },
          estado: { type: "string", length: 20, default: ESTADO_MENSAJE_RECIBIDO, description: "Estado del mensaje: `recibido` (entrante) o, si sale, `pendiente`, `enviado`, `entregado`, `leido`, `sin_confirmar` (se cortó la conexión y pudo haber llegado) o `fallido` (no salió)." },
          error: { type: "text", description: "Detalle del error si la entrega falló." },
          motivo_fallo: { type: "string", length: 30, enum: MOTIVOS_FALLO, description: "Por qué no salió: `rechazado`, `ventana_cerrada`, `destinatario_invalido`, `conexion` o `interrumpido`." },
          intentos: { type: "int", description: "Cuántas veces se ha intentado enviar (vacío en los entrantes)." },
          fhintento: { type: "datetime", description: "Fecha y hora del último intento de envío." },
          fhcre: { type: "datetime", nonNullable, description: "Fecha y hora del mensaje." },
        },
      },
    },
    borradores: {
      ...BASE_OCULTA,
      name: "@name.borrador",
      singular: "@singular/borrador",
      plural: "@plural/borradores",
      table: "com_atencion_borradores",
      description: "Una respuesta propuesta por el bot que espera decisión humana (modo entrenamiento).",
      groups: ["entrenamiento"],
      schema: {
        description: "Tabla de borradores: lo que el bot propuso y cómo se resolvió (enviado, corregido, reportado o descartado).",
        columns: {
          id: { type: "string", pk, length: 40, description: "Identificador del borrador." },
          iempresa: { type: "string", length: 40, nonNullable, description: "Empresa dueña del borrador." },
          ichat: { type: "string", length: 40, nonNullable, description: "Chat al que iría la respuesta." },
          tipo: { type: "string", enum: TIPOS_MENSAJE, default: TIPO_MENSAJE_POR_DEFECTO, description: "Tipo de mensaje propuesto; por defecto texto." },
          texto: { type: "text", description: "Texto propuesto por el bot." },
          jcontenido: { type: "json", description: "Contenido propio del tipo en JSON." },
          estado: { type: "string", enum: ESTADOS_BORRADOR, default: ESTADO_BORRADOR_PENDIENTE, description: "Estado: `pendiente` (por defecto), `enviado`, `corregido`, `reportado` o `descartado`." },
          iusuario: { type: "string", length: 120, description: "Usuario que resolvió el borrador." },
          fhcre: { type: "datetime", nonNullable, description: "Fecha y hora en que el bot propuso el borrador." },
          fhresuelto: { type: "datetime", description: "Fecha y hora en que se resolvió." },
        },
      },
    },
    entrenamientos: {
      ...BASE_OCULTA,
      name: "@name.entrenamiento",
      singular: "@singular/entrenamiento",
      plural: "@plural/entrenamientos",
      table: "com_atencion_entrenamientos",
      description: "Un ejemplo de entrenamiento: una corrección o un error de redacción del bot, con su contexto.",
      groups: ["entrenamiento"],
      schema: {
        description: "Tabla de entrenamientos: ejemplos guardados al resolver borradores, para mejorar el contrato del bot.",
        columns: {
          id: { type: "string", pk, length: 40, description: "Identificador del entrenamiento." },
          iempresa: { type: "string", length: 40, nonNullable, description: "Empresa dueña del ejemplo." },
          ichat: { type: "string", length: 40, nonNullable, description: "Chat del que salió el ejemplo." },
          iborrador: { type: "string", length: 40, nonNullable, description: "Borrador que originó el ejemplo." },
          clase: { type: "string", enum: CLASES_ENTRENAMIENTO, nonNullable, description: "Clase: `correccion` (se envió el texto corregido) o `error_redaccion` (se reportó el error)." },
          propuesto: { type: "text", description: "Texto que había propuesto el bot." },
          corregido: { type: "text", description: "Texto corregido por el humano (en las correcciones)." },
          motivo: { type: "text", description: "Motivo de la corrección o del error reportado." },
          jcontexto: { type: "json", description: "Contexto de la conversación en JSON al momento de resolver." },
          iusuario: { type: "string", length: 120, nonNullable, description: "Usuario que corrigió o reportó." },
          fhcre: { type: "datetime", nonNullable, description: "Fecha y hora del ejemplo." },
        },
      },
    },
    calificaciones: {
      ...BASE_OCULTA,
      name: "@name.calificacion",
      singular: "@singular/calificacion",
      plural: "@plural/calificaciones",
      table: "com_atencion_calificaciones",
      description: "La calificación que el cliente final da a un mensaje; hay una por mensaje.",
      groups: ["calificacion"],
      schema: {
        description: "Tabla de calificaciones: una fila por mensaje calificado (la nueva reemplaza a la previa).",
        columns: {
          id: { type: "string", pk, length: 40, description: "Identificador de la calificación." },
          iempresa: { type: "string", length: 40, nonNullable, description: "Empresa dueña de la calificación." },
          ichat: { type: "string", length: 40, nonNullable, description: "Chat del mensaje calificado." },
          imensaje: { type: "string", length: 40, nonNullable, description: "Mensaje calificado." },
          valor: { type: "int", nonNullable, description: "Nota de 1 a 5." },
          jmotivos: { type: "json", description: "Lista JSON de motivos de la nota." },
          comentario: { type: "text", description: "Comentario libre del cliente." },
          fhcre: { type: "datetime", nonNullable, description: "Fecha y hora de la calificación." },
        },
      },
    },
  },
  irregularPaths: {
    capacidades: {
      method: "GET",
      path: "@plural/capacidades",
      description: "Devuelve la matriz canal por tipo de mensaje: qué tipos admite cada canal.",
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
      description: "Lista los chats de la empresa activa, el más reciente primero (`limite` opcional).",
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
      description: "Lista la conversación de un chat (`ichat`) en orden cronológico, con `limite` y `antes` para paginar.",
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
      description: "Un humano envía un mensaje de cualquier tipo que el canal permita; en WhatsApp, con la ventana de 24 h cerrada solo se admite una plantilla.",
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
    ventanas: {
      method: "GET",
      path: "@chats#plural/ventanas",
      description: "Hasta cuándo se le puede contestar a cada chat (`ichats` separados por comas): `fhcliente`, `fhvence` y `vencida`. La ventana son 24 h desde lo último que escribió el cliente.",
      security: "protected",
      returns: "json",
      action: {
        /** `GET atencion/s/chats/ventanas?ichats=a,b`: cuándo escribió cada cliente y cuándo vence su ventana. */
        fn: function ventanas(this: ClientPlugin, query: { ichats: string }): Promise<VentanaChat[]> {
          return this.call<VentanaChat[]>("ventanas", limpioAtencion(query));
        },
      },
    },
    reintentar: {
      method: "POST",
      path: "@mensajes#plural/reintentar",
      description: "Vuelve a mandar un mensaje `fallido` o `sin_confirmar` sin crear otro: suma `intentos` y actualiza `fhintento`. Dos reintentos a la vez producen un solo envío; si no puede salir, responde el motivo.",
      security: "protected",
      zod: ZReintentar,
      returns: "json",
      action: {
        /** `POST atencion/s/mensajes/reintentar`: vuelve a mandar el mismo mensaje (`reintentado: false` si ya no hacía falta). */
        fn: function reintentar(this: ClientPlugin, input: ReintentarInput): Promise<ReintentoResultado> {
          return this.call<ReintentoResultado>("reintentar", input);
        },
      },
    },
    borradores: {
      method: "GET",
      path: "@borradores#plural",
      description: "Lista los borradores que el bot propuso y esperan decisión (modo entrenamiento), de todos los chats o de uno (`ichat`).",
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
      description: "Resuelve un borrador: `enviar` tal cual, `corregir` (envía el texto corregido y guarda el ejemplo), `reportar` (error de redacción con contexto) o `descartar`.",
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
      description: "Cambia el modo `auto` o `entrenamiento` de un chat o de un canal; en un chat, `null` hereda el del canal. Devuelve cuántos registros actualizó.",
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
      description: "Lista las correcciones y errores reportados, para mejorar el contrato del bot (`limite` opcional).",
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
      description: "Ruta pública para el cliente final: dado el `ichat` y el `codigo`, devuelve los mensajes calificables y el plazo para calificar.",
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
      description: "Ruta pública: el cliente califica un mensaje (1 a 5, con motivos) dentro del plazo; una calificación por mensaje, la nueva reemplaza a la previa.",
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
