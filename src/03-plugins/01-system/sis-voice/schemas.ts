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

import type { McpPluginDef, TableRename } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Los perfiles de generacion: "rapido" (texto en vivo) y "video" (texto con tono). */
export const PROFILES_VOICE = ["rapido", "video"] as const
/** @deprecated Renombrado a `PROFILES_VOICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PERFILES_VOZ = PROFILES_VOICE;
;

/** Como habla una app: el motor, la voz y el perfil de velocidad. */
export const ZVoiceApp = z.strictObject({
  /** Que motor sintetiza (lo implementa el consumidor: DER no quema ningun motor). */
  motor: z.string().trim().min(1).max(40),
  /** Clave de la voz (por ejemplo "aiden" o "serena"); la cataloga el consumidor. */
  voz: z.string().trim().min(1).max(60),
  /**
   * Perfil de generacion: "rapido" para respuestas en vivo (sin tono) y
   * "video" para texto con tono (risas, susurros). El motor decide que perfil usa.
   */
  perfil: z.enum(PROFILES_VOICE).default("rapido"),
  /** Idioma hint (el motor puede usarlo para elegir voz). */
  idioma: z.string().min(2).max(10).default("es"),
  /** Direccion actoral opcional ("suave", "alegre", "serio"...). */
  tono: z.string().max(40).nullish(),
  /** Si esta activa: con false la app responde solo por texto. */
  activa: z.boolean().default(true),
})
/** @deprecated Renombrado a `ZVoiceApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZVozApp = ZVoiceApp;
;

/** Configuracion ya validada de la voz de una app. */
export type VoiceApp = z.infer<typeof ZVoiceApp>;
/** @deprecated Renombrado a `VoiceApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VozApp = VoiceApp;


/** Zod estricto de la configuracion de voz por app. */
export const ZVoiceConfig = z.strictObject({
  /** La voz por defecto cuando una app no tiene la suya (la declara el consumidor: es dato de la app). */
  porDefecto: ZVoiceApp,
  /**
   * Vida del audio guardado, en dias. Por defecto 30 dias: a los 30 dias el
   * almacen (R2) lo borra y el plugin de archivos tambien lo suelta.
   */
  vidaDias: z.number().int().positive().max(365).default(30),
  /** Si las notas de voz se guardan para poder escucharlas en el CRM. */
  guardar: z.boolean().default(true),
})
/** @deprecated Renombrado a `ZVoiceConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZVozConfig = ZVoiceConfig;
;

/** Configuracion ya validada. */
export type VoiceConfig = z.infer<typeof ZVoiceConfig>;
/** @deprecated Renombrado a `VoiceConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VozConfig = VoiceConfig;


/** Zod de lo que se puede cambiar de la voz de una app. */
export const ZSaveVoice = z.strictObject({
  iapp: z.string().min(1).max(60),
  motor: z.string().trim().min(1).max(40).optional(),
  voz: z.string().min(1).max(60).optional(),
  perfil: z.enum(PROFILES_VOICE).optional(),
  idioma: z.string().min(2).max(10).optional(),
  tono: z.string().max(40).nullish(),
  activa: z.boolean().optional(),
})
/** @deprecated Renombrado a `ZSaveVoice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZGuardarVoz = ZSaveVoice;
;

/** Lo que se puede cambiar de la voz de una app. */
export type SaveVoice = z.infer<typeof ZSaveVoice>;
/** @deprecated Renombrado a `SaveVoice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type GuardarVoz = SaveVoice;


/** Los cambios de la voz de una app (lo que llega en el cuerpo, sin la `iapp`: esa va en la ruta). */
export type ChangesVoice = Omit<SaveVoice, "iapp">;
/** @deprecated Renombrado a `ChangesVoice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CambiosVoz = ChangesVoice;


/** Peticion de sintesis. */
export const ZSynthesize = z.strictObject({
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
})
/** @deprecated Renombrado a `ZSynthesize` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZSintetizar = ZSynthesize;
;

/** Peticion ya validada. */
export type Synthesize = z.infer<typeof ZSynthesize>;
/** @deprecated Renombrado a `Synthesize` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Sintetizar = Synthesize;


/** Una voz del catalogo del motor (la que ofrece el consumidor). */
export type VoiceCatalog = { clave: string; nombre: string; genero?: string };
/** @deprecated Renombrado a `VoiceCatalog` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VozCatalogo = VoiceCatalog;


/**
 * Contrato del motor de voz: lo implementa el consumidor (el que tiene el motor
 * TTS). DER no conoce ningun motor: solo llama a este contrato.
 */
export type MotorVoice = { sintetizar(request: { texto: string; voz: string; perfil: "rapido" | "video"; idioma: string; tono?: string}): Promise<Uint8Array>; voces?(): Promise<VoiceCatalog[]> };
/** @deprecated Renombrado a `MotorVoice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MotorVoz = MotorVoice;


/** Un audio ya sintetizado. */
export type AudioSynthesized = { bytes: Uint8Array; mime: string; duracionSeg: number | null; voz: string; perfil: "rapido" | "video" };
/** @deprecated Renombrado a `AudioSynthesized` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AudioSintetizado = AudioSynthesized;


/** El archivo guardado por el consumidor (la clave y, si la tiene, su URL). */
export type FileSave = { clave: string; url?: string };
/** @deprecated Renombrado a `FileSave` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ArchivoGuardado = FileSave;


/** Lo que se le pasa al guardador del consumidor cuando el audio se guarda. */
export type DatosGuardado = { bytes: Uint8Array; mime: string; nombre: string; origin?: string; idorigin?: string };

/** El guardador del consumidor (lo aporta en `services.guardar`): guarda el audio y devuelve su clave. */
export type KeeperVoice = (data: DatosGuardado) => Promise<FileSave | void>;
/** @deprecated Renombrado a `KeeperVoice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type GuardadorVoz = KeeperVoice;


/** El resultado de sintetizar: el audio y, si se guardo, donde quedo. */
export type ResultSynthesis = AudioSynthesized & { guardado?: FileSave };
/** @deprecated Renombrado a `ResultSynthesis` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResultadoSintesis = ResultSynthesis;


/** La fila de configuracion de voz de una app, como la guarda la tabla. */
export type RowVoice = { iapp: string; motor: string; voz: string; perfil: string; idioma: string; tono: string | null; activa: boolean };
/** @deprecated Renombrado a `RowVoice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaVoz = RowVoice;


/** El MIME del audio sintetizado (OGG/Opus). */
export const MIME_AUDIO_VOICE = "audio/ogg"
/** @deprecated Renombrado a `MIME_AUDIO_VOICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MIME_AUDIO_VOZ = MIME_AUDIO_VOICE;
;

/** El prefijo del nombre del archivo de audio guardado. */
export const PREFIX_FILE_VOICE = "nota-"
/** @deprecated Renombrado a `PREFIX_FILE_VOICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PREFIJO_ARCHIVO_VOZ = PREFIX_FILE_VOICE;
;

/** La extension del archivo de audio guardado. */
export const SUFIJO_FILE_VOICE = ".ogg"
/** @deprecated Renombrado a `SUFIJO_FILE_VOICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SUFIJO_ARCHIVO_VOZ = SUFIJO_FILE_VOICE;
;

/** La cabecera con el tipo del contenido de la respuesta. */
export const HEADER_CONTENT = "content-type"
/** @deprecated Renombrado a `HEADER_CONTENT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_CONTENIDO = HEADER_CONTENT;
;

/** La cabecera con la voz que se uso. */
export const HEADER_VOICE = "x-voz"
/** @deprecated Renombrado a `HEADER_VOICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_VOZ = HEADER_VOICE;
;

/** La cabecera con el perfil de generacion que se uso. */
export const HEADER_PROFILE = "x-perfil"
/** @deprecated Renombrado a `HEADER_PROFILE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_PERFIL = HEADER_PROFILE;
;

/** La cabecera que evita que el navegador ejecute el audio. */
export const HEADER_OPTIONS = "x-content-type-options"
/** @deprecated Renombrado a `HEADER_OPTIONS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_OPCIONES = HEADER_OPTIONS;
;

/** El valor de la cabecera que evita que el navegador ejecute el audio. */
export const VALUE_NOSNIFF = "nosniff"
/** @deprecated Renombrado a `VALUE_NOSNIFF` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VALOR_NOSNIFF = VALUE_NOSNIFF;
;

/** La cabecera con la URL del archivo guardado. */
export const HEADER_FILE_URL = "x-archivo-url"
/** @deprecated Renombrado a `HEADER_FILE_URL` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_ARCHIVO_URL = HEADER_FILE_URL;
;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_VOICE: McpPluginDef = {
  entidades: true,
  acciones: [],
  procedimientos: ["config", "guardarConfig", "sintetizar", "voces"],
  descripciones: {
    config: "La configuracion de voz de la app (motor, modelo y voz por defecto).",
    guardarConfig: "Guarda la configuracion de voz de una app (motor, voz, perfil, idioma, tono).",
    sintetizar: "Sintetiza un texto con la voz de la app y devuelve el audio.",
    voces: "Las voces disponibles en el motor de voz.",
  },
}
/** @deprecated Renombrado a `MCP_VOICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_VOZ = MCP_VOICE;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_VOICE: readonly TableRename[] = [
  { de: "voz_app", a: "sis_voz_app" },
]
/** @deprecated Renombrado a `RENAMES_VOICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_VOZ = RENAMES_VOICE;
;
