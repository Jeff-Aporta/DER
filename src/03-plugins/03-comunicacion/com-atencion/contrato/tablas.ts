/**
 * contrato/tablas.ts (plugin de atención) — LAS COLUMNAS del mensaje: su cabecera y lo que cuelga de ella. De aquí salen
 * a la vez la tabla (`client.ts`) y el Zod del contrato (`contrato/index.ts`): una columna se escribe una sola vez.
 *
 * Todo detalle lleva `imensaje` y se borra con su mensaje. El orden de una lista es su columna `orden` (desde 1).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { nonNullable, pk, virtual } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ColumnDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Versión de la forma del mensaje: sube cuando un cambio la rompe, y trae su migración. */
export const VERSION_MENSAJE = 1;

/** Tipos de mensaje: salen de su contenido (`tipoDe`) y sirven para filtrar. `eleccion` es la respuesta a unas opciones. */
export const TIPOS_MENSAJE = ["texto", "imagen", "audio", "video", "documento", "sticker", "opciones", "eleccion", "cobro", "ubicacion", "contacto", "reaccion"] as const;

/** Quién originó un mensaje. */
export const ORIGENES = ["cliente", "usuario", "bot"] as const;

/** Dirección de un mensaje: entra del canal o sale hacia él. */
export const DIRECCIONES = ["entrante", "saliente"] as const;

/** Estado de una propuesta del bot: tiene la forma de un mensaje y no se le ha enviado a nadie. */
export const ESTADO_PROPUESTA = "propuesta";

/** Estados de un mensaje, del que menos avanzó al que más. `recibido` es el de los entrantes. */
export const ESTADOS_MENSAJE = ["propuesta", "recibido", "fallido", "sin_confirmar", "pendiente", "enviado", "entregado", "leido"] as const;

/** Por qué no salió un mensaje. `conexion` e `interrumpido` dejan el mensaje `sin_confirmar`; el resto, `fallido`. */
export const MOTIVOS_FALLO = ["rechazado", "ventana_cerrada", "destinatario_invalido", "conexion", "interrumpido"] as const;

/** Clases de archivo que lleva un mensaje. */
export const CLASES_ARCHIVO = ["imagen", "audio", "video", "documento", "sticker"] as const;

/** Quién asume la comisión de un cobro. */
export const ASUMEN_COMISION = ["empresa", "cliente"] as const;

/** Estados de un cobro. */
export const ESTADOS_COBRO = ["pendiente", "pagado", "rechazado", "vencido", "anulado"] as const;

/** Qué pasó con una propuesta. */
export const DESENLACES = ["pendiente", "enviado", "corregido", "reportado", "descartado"] as const;

/** Clases de texto que se sacan de un mensaje. */
export const CLASES_TEXTO = ["transcripcion", "traduccion"] as const;

const imensaje = { type: "string", length: 40, nonNullable, description: "Mensaje al que pertenece; se borra con él." } as const;
const iempresa = { type: "string", length: 40, nonNullable, description: "Empresa dueña (aislamiento por inquilino)." } as const;
const orden = { type: "int", nonNullable, description: "Posición en la lista, desde 1." } as const;

/** La cabecera del mensaje. */
export const COLUMNAS_MENSAJE_ATENCION = {
  id: { type: "string", pk, length: 40, description: "Identificador del mensaje." },
  iempresa,
  ichat: { type: "string", length: 40, nonNullable, description: "Chat al que pertenece el mensaje." },
  v: { type: "int", nonNullable, default: VERSION_MENSAJE, description: "Versión de la forma del mensaje." },
  direccion: { type: "string", enum: DIRECCIONES, nonNullable, description: "Sentido del mensaje: `entrante` (del cliente) o `saliente`." },
  origen: { type: "string", enum: ORIGENES, nonNullable, description: "Quién lo originó: `cliente`, `usuario` (humano) o `bot`." },
  iusuario: { type: "string", length: 120, description: "Usuario humano que lo envió, si el origen es `usuario`." },
  tipo: { type: "string", enum: TIPOS_MENSAJE, nonNullable, default: "texto", description: "Qué es el mensaje, según su contenido (texto, imagen, opciones, cobro…)." },
  texto: { type: "text", description: "Texto del mensaje." },
  ireply: { type: "string", length: 40, description: "Mensaje al que responde, si cita otro." },
  estado: { type: "string", enum: ESTADOS_MENSAJE, nonNullable, default: "recibido", description: "Estado: `propuesta`, `recibido` (entrante) o el menos avanzado de sus entregas (`fallido`, `sin_confirmar`, `pendiente`, `enviado`, `entregado`, `leido`)." },
  intentos: { type: "int", description: "Cuántas veces se ha intentado enviar (vacío en los entrantes)." },
  fhintento: { type: "datetime", description: "Fecha y hora del último intento de envío." },
  fhenvio: { type: "datetime", description: "Hora en que el canal registró el mensaje; vacía si no llegó a salir." },
  fhcre: { type: "datetime", nonNullable, description: "Hora en que se creó aquí." },
  hora: { type: "datetime", virtual, description: "Hora por la que se ordena: `fhenvio` o, si no hay, `fhcre`." },
  jcrudo: { type: "json", description: "Lo que mandó el canal y no tiene columna: se conserva tal cual y nadie lo consulta." },
} as const satisfies Record<string, ColumnDef>;

/** Los archivos del mensaje. */
export const COLUMNAS_ARCHIVO = {
  imensaje: { ...imensaje, pk },
  orden: { ...orden, pk },
  iarchivo: { type: "string", length: 40, nonNullable, description: "Identificador del archivo en el almacén; nunca una URL." },
  clase: { type: "string", enum: CLASES_ARCHIVO, nonNullable, description: "Clase: `imagen`, `audio`, `video`, `documento` o `sticker`." },
  pie: { type: "text", description: "Texto que acompaña al archivo." },
  segundos: { type: "int", description: "Duración en segundos (audio y video)." },
  nombre: { type: "string", length: 255, description: "Nombre con el que se envió." },
  mime: { type: "string", length: 120, description: "Tipo MIME." },
  bytes: { type: "bigint", description: "Tamaño en bytes." },
} as const satisfies Record<string, ColumnDef>;

/** Las opciones entre las que elige el cliente. */
export const COLUMNAS_OPCION = {
  imensaje: { ...imensaje, pk },
  orden: { ...orden, pk },
  titulo: { type: "string", length: 200, nonNullable, description: "Lo que se lee en la opción." },
  descripcion: { type: "string", length: 200, description: "Detalle bajo el título." },
  seccion: { type: "string", length: 80, description: "Grupo al que pertenece dentro de una lista." },
  elegida: { type: "bool", nonNullable, default: false, description: "Si es la que eligió el cliente." },
  irespuesta: { type: "string", length: 40, description: "Mensaje del cliente que la eligió." },
  via: { type: "string", length: 20, description: "Cómo la eligió (botón, texto…)." },
  fheleccion: { type: "datetime", description: "Cuándo la eligió." },
} as const satisfies Record<string, ColumnDef>;

/** El cobro que lleva el mensaje. */
export const COLUMNAS_COBRO = {
  imensaje: { ...imensaje, pk },
  ipedido: { type: "string", length: 60, nonNullable, description: "Pedido que se cobra." },
  valor: { type: "decimal", precision: 14, scale: 2, nonNullable, description: "Valor que paga el cliente." },
  moneda: { type: "string", length: 3, nonNullable, description: "Moneda (ISO 4217)." },
  asume: { type: "string", enum: ASUMEN_COMISION, nonNullable, description: "Quién asume la comisión: `empresa` o `cliente`." },
  estado: { type: "string", enum: ESTADOS_COBRO, nonNullable, default: "pendiente", description: "Estado del cobro." },
  enlace: { type: "string", length: 500, description: "Enlace de pago, cuando ya se creó." },
} as const satisfies Record<string, ColumnDef>;

/** La ubicación compartida. */
export const COLUMNAS_UBICACION = {
  imensaje: { ...imensaje, pk },
  lat: { type: "float", nonNullable, description: "Latitud." },
  lng: { type: "float", nonNullable, description: "Longitud." },
  nombre: { type: "string", length: 200, description: "Nombre del lugar." },
  direccion: { type: "string", length: 300, description: "Dirección del lugar." },
} as const satisfies Record<string, ColumnDef>;

/** Los contactos compartidos. */
export const COLUMNAS_CONTACTO = {
  imensaje: { ...imensaje, pk },
  orden: { ...orden, pk },
  nombre: { type: "string", length: 160, nonNullable, description: "Nombre del contacto." },
  telefono: { type: "string", length: 40, nonNullable, description: "Teléfono del contacto." },
} as const satisfies Record<string, ColumnDef>;

/** La reacción: el mensaje ES una reacción a otro. */
export const COLUMNAS_REACCION_ATENCION = {
  imensaje: { ...imensaje, pk },
  idestino: { type: "string", length: 40, nonNullable, description: "Mensaje al que se reacciona." },
  emoji: { type: "string", length: 40, nonNullable, description: "Emoji de la reacción." },
} as const satisfies Record<string, ColumnDef>;

/** Cada envío al canal. En un entrante, la fila que guarda el identificador con el que llegó. */
export const COLUMNAS_ENTREGA = {
  imensaje: { ...imensaje, pk },
  orden: { type: "int", pk, nonNullable, description: "Qué parte del mensaje es, desde 1 (un mensaje puede salir en varios envíos)." },
  intento: { type: "int", pk, nonNullable, description: "En qué intento se mandó, desde 1." },
  iempresa,
  iexterno: { type: "string", length: 200, description: "Identificador en el canal (wamid o message_id)." },
  estado: { type: "string", enum: ESTADOS_MENSAJE, nonNullable, description: "Estado de este envío." },
  motivo: { type: "string", length: 30, enum: MOTIVOS_FALLO, description: "Por qué no salió." },
  error: { type: "text", description: "Detalle del error." },
  fhenviado: { type: "datetime", description: "Hora del canal en que salió." },
  fhentregado: { type: "datetime", description: "Hora del canal en que llegó." },
  fhleido: { type: "datetime", description: "Hora del canal en que se leyó." },
} as const satisfies Record<string, ColumnDef>;

/** De dónde viene una propuesta y cómo terminó. */
export const COLUMNAS_PROPUESTA = {
  imensaje: { ...imensaje, pk },
  motivo: { type: "text", description: "Por qué se propone." },
  modelo: { type: "string", length: 120, description: "Modelo que la redactó." },
  ms: { type: "int", description: "Cuánto tardó, en milisegundos." },
  desenlace: { type: "string", enum: DESENLACES, nonNullable, default: "pendiente", description: "Qué pasó con ella: `pendiente`, `enviado`, `corregido`, `reportado` o `descartado`." },
  iusuario: { type: "string", length: 120, description: "Quién la usó o la descartó." },
  ienviado: { type: "string", length: 40, description: "Mensaje que se envió a partir de ella." },
  fhresuelto: { type: "datetime", description: "Cuándo se resolvió." },
} as const satisfies Record<string, ColumnDef>;

/** De dónde sale cada dato de una propuesta. */
export const COLUMNAS_FUENTE = {
  imensaje: { ...imensaje, pk },
  orden: { ...orden, pk },
  dato: { type: "string", length: 300, nonNullable, description: "Dato que respalda." },
  origen: { type: "string", length: 80, nonNullable, description: "Tabla o documento del que sale." },
  iorigen: { type: "string", length: 200, description: "Fila o parte del documento." },
} as const satisfies Record<string, ColumnDef>;

/** Los textos que se sacan del mensaje: su transcripción y sus traducciones. */
export const COLUMNAS_TEXTO = {
  id: { type: "string", pk, length: 100, description: "Identificador: el mensaje y la clase." },
  iempresa,
  ichat: { type: "string", length: 60, nonNullable, description: "Chat del mensaje." },
  imensaje: { ...imensaje, length: 60 },
  clase: { type: "string", length: 20, enum: CLASES_TEXTO, nonNullable, description: "Clase: `transcripcion` o `traduccion`." },
  idioma: { type: "string", length: 40, description: "Idioma del texto." },
  texto: { type: "text", description: "El texto." },
  motor: { type: "string", length: 160, description: "Quién lo sacó." },
  estado: { type: "string", length: 20, nonNullable, default: "pendiente", description: "Estado del trabajo que lo produce." },
  error: { type: "text", description: "Detalle del último fallo." },
  ms: { type: "int", default: 0, description: "Cuánto tardó, en milisegundos." },
  intentos: { type: "int", default: 0, description: "Cuántas veces se ha intentado." },
  proximo: { type: "datetime", description: "Cuándo se vuelve a intentar; vacío si ya no toca." },
  fhcre: { type: "datetime", nonNullable, description: "Cuándo se creó." },
  fhact: { type: "datetime", nonNullable, description: "Último cambio." },
} as const satisfies Record<string, ColumnDef>;
