/**
 * Plugin de atención conversacional omnicanal: el JSON TRANSVERSAL. WhatsApp y Telegram con canales del negocio,
 * clientes finales, chats (id + código de 4 dígitos), mensajes con archivos, opciones, cobro y ubicación, modo auto/entrenamiento con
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
import { cleanQuery } from "@Jeff-Aporta/DER/src/00-common/utiles.ts";
import { nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { CANALES_ATENCION, COLUMNAS_ARCHIVO, COLUMNAS_COBRO, COLUMNAS_CONTACTO, COLUMNAS_ENTREGA, COLUMNAS_FUENTE, COLUMNAS_MENSAJE_ATENCION, COLUMNAS_OPCION, COLUMNAS_PROPUESTA, COLUMNAS_REACCION_ATENCION, COLUMNAS_TEXTO, COLUMNAS_UBICACION } from "./contrato/index.ts";
import type { CAPACIDADES, MensajeAtencion } from "./contrato/index.ts";
import type { CalificacionAtencion, CalificarAtencionInput, ChatAtencion, Entrenamiento, EnviarAtencionInput, ModoInput, ReintentarInput, ReintentoResultado, ResolverPropuestaInput, ResolverResultado, VentanaChat, VistaCalificacion } from "./schemas.ts";
import { CLASES_ENTRENAMIENTO, ESTADO_CHAT_ABIERTO, ESTADOS_CHAT, MODOS, MODO_POR_DEFECTO, ZCalificarAtencion, ZEnviarAtencion, ZModo, ZReintentar, ZResolverPropuesta } from "./schemas.ts";

export * from "./contrato/index.ts";
export * from "./schemas.ts";
export * from "./fns/logica.ts";

/** JSON transversal de atención: sus entidades (no publicadas por CRUD) y sus rutas. */
export const atencionPlugin: PluginDef = {
  name: "atencion",
  description: "Atención conversacional omnicanal (WhatsApp, Telegram, Messenger e Instagram): canales del negocio, clientes finales, chats con código de 4 dígitos, mensajes con archivos, opciones, cobro y ubicación, modo auto o entrenamiento con propuestas, y calificación del cliente por mensaje. Aísla por empresa (`iempresa`).",
  groups: {
    conversacion: { name: "Conversación", description: "Canales, clientes, chats y mensajes que componen la atención." },
    entrenamiento: { name: "Entrenamiento", description: "Propuestas del bot y ejemplos de corrección con los que se mejora su contrato." },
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
          iexterno: { type: "string", length: 120, nonNullable, description: "Identificador del cliente en el canal (número de WhatsApp o id en la red)." },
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
          fhventana: { type: "datetime", description: "Hasta cuándo está abierta la ventana de servicio del canal (24 h por defecto, tras el último mensaje del cliente); solo importa en los canales con ventana y fuera de ella no se puede escribir." },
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
      description: "Un mensaje del chat, entrante o saliente, o una propuesta del bot (estado `propuesta`). Lo que lleva está en sus tablas de detalle.",
      groups: ["conversacion"],
      schema: {
        description: "Cabecera de los mensajes: chat, dirección, origen, texto, estado y horas. Todo lo demás cuelga de ella y se borra con ella.",
        columns: COLUMNAS_MENSAJE_ATENCION,
        relations: {
          archivos: { kind: "many", target: "atencion.mensajearchivo", on: { id: "imensaje" }, description: "Los archivos que lleva." },
          opciones: { kind: "many", target: "atencion.mensajeopcion", on: { id: "imensaje" }, description: "Las opciones entre las que elige el cliente." },
          cobro: { kind: "one", target: "atencion.mensajecobro", on: { id: "imensaje" }, description: "El cobro que lleva." },
          ubicacion: { kind: "one", target: "atencion.mensajeubicacion", on: { id: "imensaje" }, description: "La ubicación que comparte." },
          contactos: { kind: "many", target: "atencion.mensajecontacto", on: { id: "imensaje" }, description: "Los contactos que comparte." },
          reaccion: { kind: "one", target: "atencion.mensajereaccion", on: { id: "imensaje" }, description: "La reacción que es." },
          entregas: { kind: "many", target: "atencion.mensajeentrega", on: { id: "imensaje" }, description: "Sus envíos al canal." },
          propuesta: { kind: "one", target: "atencion.mensajepropuesta", on: { id: "imensaje" }, description: "De dónde salió, si lo propuso el bot." },
          textos: { kind: "many", target: "atencion.mensajetexto", on: { id: "imensaje" }, description: "Los textos sacados de él." },
          fuentes: { kind: "many", target: "atencion.mensajefuente", on: { id: "imensaje" }, description: "De dónde salen sus datos." },
        },
      },
    },
    archivos: {
      ...BASE_OCULTA,
      name: "@name.mensajearchivo",
      singular: "@singular/mensajearchivo",
      plural: "@plural/mensajearchivos",
      table: "com_atencion_mensaje_archivos",
      description: "Un archivo que lleva un mensaje, por su identificador en el almacén.",
      groups: ["conversacion"],
      schema: { description: "Tabla de archivos de un mensaje, en su orden.", columns: COLUMNAS_ARCHIVO },
    },
    opciones: {
      ...BASE_OCULTA,
      name: "@name.mensajeopcion",
      singular: "@singular/mensajeopcion",
      plural: "@plural/mensajeopciones",
      table: "com_atencion_mensaje_opciones",
      description: "Una opción entre las que elige el cliente.",
      groups: ["conversacion"],
      schema: { description: "Tabla de opciones de un mensaje, con la que eligió el cliente.", columns: COLUMNAS_OPCION },
    },
    cobros: {
      ...BASE_OCULTA,
      name: "@name.mensajecobro",
      singular: "@singular/mensajecobro",
      plural: "@plural/mensajecobros",
      table: "com_atencion_mensaje_cobro",
      description: "El cobro que lleva un mensaje; hay uno como mucho.",
      groups: ["conversacion"],
      schema: { description: "Tabla de cobros: pedido, valor, quién asume la comisión y su estado.", columns: COLUMNAS_COBRO },
    },
    ubicaciones: {
      ...BASE_OCULTA,
      name: "@name.mensajeubicacion",
      singular: "@singular/mensajeubicacion",
      plural: "@plural/mensajeubicaciones",
      table: "com_atencion_mensaje_ubicacion",
      description: "La ubicación que comparte un mensaje; hay una como mucho.",
      groups: ["conversacion"],
      schema: { description: "Tabla de ubicaciones compartidas.", columns: COLUMNAS_UBICACION },
    },
    contactos: {
      ...BASE_OCULTA,
      name: "@name.mensajecontacto",
      singular: "@singular/mensajecontacto",
      plural: "@plural/mensajecontactos",
      table: "com_atencion_mensaje_contactos",
      description: "Un contacto que comparte un mensaje.",
      groups: ["conversacion"],
      schema: { description: "Tabla de contactos compartidos, en su orden.", columns: COLUMNAS_CONTACTO },
    },
    reacciones: {
      ...BASE_OCULTA,
      name: "@name.mensajereaccion",
      singular: "@singular/mensajereaccion",
      plural: "@plural/mensajereacciones",
      table: "com_atencion_mensaje_reaccion",
      description: "La reacción que es un mensaje: a cuál y con qué emoji.",
      groups: ["conversacion"],
      schema: { description: "Tabla de reacciones: una fila por mensaje que reacciona a otro.", columns: COLUMNAS_REACCION_ATENCION },
    },
    entregas: {
      ...BASE_OCULTA,
      name: "@name.mensajeentrega",
      singular: "@singular/mensajeentrega",
      plural: "@plural/mensajeentregas",
      table: "com_atencion_mensaje_entregas",
      description: "Un envío al canal: qué parte, en qué intento, con qué identificador y cómo va.",
      groups: ["conversacion"],
      schema: { description: "Tabla de entregas: una fila por envío; el estado del mensaje es el del menos avanzado.", columns: COLUMNAS_ENTREGA },
    },
    propuestas: {
      ...BASE_OCULTA,
      name: "@name.mensajepropuesta",
      singular: "@singular/mensajepropuesta",
      plural: "@plural/mensajepropuestas",
      table: "com_atencion_mensaje_propuesta",
      description: "De dónde salió una respuesta del bot y qué se decidió con ella.",
      groups: ["entrenamiento"],
      schema: { description: "Tabla de propuestas: motivo, modelo, tiempo y desenlace.", columns: COLUMNAS_PROPUESTA },
    },
    textos: {
      ...BASE_OCULTA,
      name: "@name.mensajetexto",
      singular: "@singular/mensajetexto",
      plural: "@plural/mensajetextos",
      table: "com_atencion_mensaje_textos",
      description: "Un texto sacado de un mensaje: su transcripción o una traducción.",
      groups: ["conversacion"],
      schema: { description: "Tabla de textos derivados; cada fila es también su sitio en la cola de trabajo.", columns: COLUMNAS_TEXTO },
    },
    fuentes: {
      ...BASE_OCULTA,
      name: "@name.mensajefuente",
      singular: "@singular/mensajefuente",
      plural: "@plural/mensajefuentes",
      table: "com_atencion_mensaje_fuentes",
      description: "De dónde sale un dato de una propuesta: tabla y fila, o documento.",
      groups: ["entrenamiento"],
      schema: { description: "Tabla de fuentes de una propuesta, en su orden.", columns: COLUMNAS_FUENTE },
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
        description: "Tabla de entrenamientos: ejemplos guardados al resolver propuestas, para mejorar el contrato del bot.",
        columns: {
          id: { type: "string", pk, length: 40, description: "Identificador del entrenamiento." },
          iempresa: { type: "string", length: 40, nonNullable, description: "Empresa dueña del ejemplo." },
          ichat: { type: "string", length: 40, nonNullable, description: "Chat del que salió el ejemplo." },
          iborrador: { type: "string", length: 40, nonNullable, description: "Propuesta (mensaje) que originó el ejemplo." },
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
      description: "Devuelve lo que admite cada canal y sus topes: largo del texto, archivos por clase, opciones y lo demás.",
      security: "protected",
      returns: "json",
      action: {
        /** `GET atencion/s/capacidades`: lo que admite cada canal y sus topes. */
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
          return this.call<ChatAtencion[]>("chats", cleanQuery(query));
        },
      },
    },
    mensajes: {
      method: "GET",
      path: "@mensajes#plural",
      description: "Lista la conversación de un chat (`ichat`) en orden cronológico (la hora del canal y, a igualdad, el id), con `limite` y `antes` (id de un mensaje) para paginar. No trae propuestas.",
      security: "protected",
      returns: "json",
      action: {
        /** `GET atencion/s/mensajes?ichat=&limite=&antes=`: la conversación en orden cronológico. */
        fn: function mensajes(this: ClientPlugin, query: { ichat: string; limite?: number; antes?: string }): Promise<MensajeAtencion[]> {
          return this.call<MensajeAtencion[]>("mensajes", cleanQuery(query));
        },
      },
    },
    enviar: {
      method: "POST",
      path: "@plural/enviar",
      description: "Un humano envía un mensaje: texto, archivos, opciones, cobro, ubicación, contactos o reacción, si caben en el canal y la ventana de 24 h del canal está abierta.",
      security: "protected",
      zod: ZEnviarAtencion,
      returns: "json",
      action: {
        /** `POST atencion/s/enviar`: un humano envía lo que cabe en el canal, con la ventana del canal abierta. */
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
          return this.call<VentanaChat[]>("ventanas", cleanQuery(query));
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
    propuestas: {
      method: "GET",
      path: "@plural/propuestas",
      description: "Lista las propuestas del bot que esperan decisión (modo entrenamiento), de todos los chats o de uno (`ichat`). Cada una es un mensaje con estado `propuesta`.",
      security: "protected",
      returns: "json",
      action: {
        /** `GET atencion/s/propuestas?ichat=`: lo que el bot propuso y espera decisión (modo entrenamiento). */
        fn: function propuestas(this: ClientPlugin, query?: { ichat?: string }): Promise<MensajeAtencion[]> {
          return this.call<MensajeAtencion[]>("propuestas", cleanQuery(query));
        },
      },
    },
    resolver: {
      method: "POST",
      path: "@plural/propuestas/resolver",
      description: "Resuelve una propuesta: `enviar` tal cual, `corregir` (envía el texto corregido y guarda el ejemplo), `reportar` (error de redacción con contexto) o `descartar`.",
      security: "protected",
      zod: ZResolverPropuesta,
      returns: "json",
      action: {
        /** `POST atencion/s/propuestas/resolver`: `enviar` tal cual, `corregir` (envía el texto corregido y guarda el ejemplo), `reportar` (error de redacción con contexto) o `descartar`. */
        fn: function resolver(this: ClientPlugin, input: ResolverPropuestaInput): Promise<ResolverResultado> {
          return this.call<ResolverResultado>("resolver", input);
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
          return this.call<Entrenamiento[]>("entrenamientos", cleanQuery(query));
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
          return this.call<VistaCalificacion>("calificacion", cleanQuery(query));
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
