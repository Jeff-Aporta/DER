/**
 * Tipos y Zod del plugin de voz: la configuracion de como habla cada app y la
 * peticion de sintesis.
 *
 * La voz es una parte de la CONFIGURACION de la app (no un parametro suelto): por
 * eso se puede cambiar en cualquier momento desde el panel de administracion y
 * todos los bots (WhatsApp, Telegram, el CRM) usan la misma.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
 */
import { z } from "zod";

import type { McpPluginDef, RenombreTabla } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Los perfiles de generacion: "rapido" (texto en vivo) y "video" (texto con tono). */
export const PERFILES_VOZ = ["rapido", "video"] as const;

/** Como habla una app: el motor, la voz y el perfil de velocidad. */
export const ZVozApp = z.strictObject({
  /** Que motor sintetiza (lo implementa el consumidor: DER no quema ningun motor). */
  motor: z.string().trim().min(1).max(40),
  /** Clave de la voz (por ejemplo "aiden" o "serena"); la cataloga el consumidor. */
  voz: z.string().trim().min(1).max(60),
  /**
   * Perfil de generacion: "rapido" para respuestas en vivo (sin tono) y
   * "video" para texto con tono (risas, susurros). El motor decide que perfil usa.
   */
  perfil: z.enum(PERFILES_VOZ).default("rapido"),
  /** Idioma hint (el motor puede usarlo para elegir voz). */
  idioma: z.string().min(2).max(10).default("es"),
  /** Direccion actoral opcional ("suave", "alegre", "serio"...). */
  tono: z.string().max(40).nullish(),
  /** Si esta activa: con false la app responde solo por texto. */
  activa: z.boolean().default(true),
});

/** Configuracion ya validada de la voz de una app. */
export type VozApp = z.infer<typeof ZVozApp>;

/** Zod estricto de la configuracion de voz por app. */
export const ZVozConfig = z.strictObject({
  /** La voz por defecto cuando una app no tiene la suya (la declara el consumidor: es dato de la app). */
  porDefecto: ZVozApp,
  /**
   * Vida del audio guardado, en dias. Por defecto 30 dias: a los 30 dias el
   * almacen (R2) lo borra y el plugin de archivos tambien lo suelta.
   */
  vidaDias: z.number().int().positive().max(365).default(30),
  /** Si las notas de voz se guardan para poder escucharlas en el CRM. */
  guardar: z.boolean().default(true),
});

/** Configuracion ya validada. */
export type VozConfig = z.infer<typeof ZVozConfig>;

/** Zod de lo que se puede cambiar de la voz de una app. */
export const ZGuardarVoz = z.strictObject({
  iapp: z.string().min(1).max(60),
  motor: z.string().trim().min(1).max(40).optional(),
  voz: z.string().min(1).max(60).optional(),
  perfil: z.enum(PERFILES_VOZ).optional(),
  idioma: z.string().min(2).max(10).optional(),
  tono: z.string().max(40).nullish(),
  activa: z.boolean().optional(),
});

/** Lo que se puede cambiar de la voz de una app. */
export type GuardarVoz = z.infer<typeof ZGuardarVoz>;

/** Los cambios de la voz de una app (lo que llega en el cuerpo, sin la `iapp`: esa va en la ruta). */
export type CambiosVoz = Omit<GuardarVoz, "iapp">;

/** Peticion de sintesis. */
export const ZSintetizar = z.strictObject({
  /** Que dice. */
  texto: z.string().min(1).max(4000),
  /** Que app lo pide (de ahi sale la voz). */
  iapp: z.string().min(1).max(60),
  /** Idioma opcional; si no, el de la app. */
  idioma: z.string().min(2).max(10).optional(),
  /** Direccion actoral opcional. */
  tono: z.string().max(40).optional(),
  /** Si se guarda el audio (por defecto, si la configuracion lo dice). */
  guardar: z.boolean().optional(),
  /** A que fila se adjunta (por ejemplo un mensaje del CRM). */
  origin: z.string().min(1).max(60).optional(),
  idorigin: z.string().min(1).max(120).optional(),
});

/** Peticion ya validada. */
export type Sintetizar = z.infer<typeof ZSintetizar>;

/** Una voz del catalogo del motor (la que ofrece el consumidor). */
export type VozCatalogo = { clave: string; nombre: string; genero?: string };

/**
 * Contrato del motor de voz: lo implementa el consumidor (el que tiene el motor
 * TTS). DER no conoce ningun motor: solo llama a este contrato.
 */
export type MotorVoz = { sintetizar(peticion: { texto: string; voz: string; perfil: "rapido" | "video"; idioma: string; tono?: string}): Promise<Uint8Array>; voces?(): Promise<VozCatalogo[]> };

/** Un audio ya sintetizado. */
export type AudioSintetizado = { bytes: Uint8Array; mime: string; duracionSeg: number | null; voz: string; perfil: "rapido" | "video" };

/** El archivo guardado por el consumidor (la clave y, si la tiene, su URL). */
export type ArchivoGuardado = { clave: string; url?: string };

/** Lo que se le pasa al guardador del consumidor cuando el audio se guarda. */
export type DatosGuardado = { bytes: Uint8Array; mime: string; nombre: string; origin?: string; idorigin?: string };

/** El guardador del consumidor (lo aporta en `services.guardar`): guarda el audio y devuelve su clave. */
export type GuardadorVoz = (datos: DatosGuardado) => Promise<ArchivoGuardado | void>;

/** El resultado de sintetizar: el audio y, si se guardo, donde quedo. */
export type ResultadoSintesis = AudioSintetizado & { guardado?: ArchivoGuardado };

/** La fila de configuracion de voz de una app, como la guarda la tabla. */
export type FilaVoz = { iapp: string; motor: string; voz: string; perfil: string; idioma: string; tono: string | null; activa: boolean };

/** El MIME del audio sintetizado (OGG/Opus). */
export const MIME_AUDIO_VOZ = "audio/ogg";

/** El prefijo del nombre del archivo de audio guardado. */
export const PREFIJO_ARCHIVO_VOZ = "nota-";

/** La extension del archivo de audio guardado. */
export const SUFIJO_ARCHIVO_VOZ = ".ogg";

/** La cabecera con el tipo del contenido de la respuesta. */
export const CABECERA_CONTENIDO = "content-type";

/** La cabecera con la voz que se uso. */
export const CABECERA_VOZ = "x-voz";

/** La cabecera con el perfil de generacion que se uso. */
export const CABECERA_PERFIL = "x-perfil";

/** La cabecera que evita que el navegador ejecute el audio. */
export const CABECERA_OPCIONES = "x-content-type-options";

/** El valor de la cabecera que evita que el navegador ejecute el audio. */
export const VALOR_NOSNIFF = "nosniff";

/** La cabecera con la URL del archivo guardado. */
export const CABECERA_ARCHIVO_URL = "x-archivo-url";

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_VOZ: McpPluginDef = {
  entidades: true,
  acciones: [],
  procedimientos: ["config", "guardarConfig", "sintetizar", "voces"],
  descripciones: {
    config: "La configuracion de voz de la app (motor, modelo y voz por defecto).",
    guardarConfig: "Guarda la configuracion de voz de una app (motor, voz, perfil, idioma, tono).",
    sintetizar: "Sintetiza un texto con la voz de la app y devuelve el audio.",
    voces: "Las voces disponibles en el motor de voz.",
  },
  fichas: {
    guardarConfig: { resumen: "Cambiar la voz de la app {iapp}" },
  },
  sinHerramienta: {
    sintetizar: "Devuelve un audio binario: lo reproduce la pantalla, no cabe en una conversación.",
  },
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENOMBRES_VOZ: readonly RenombreTabla[] = [
  { de: "voz_app", a: "sis_voz_app" },
];
