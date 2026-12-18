/**
 * Plugin de voz: el JSON TRANSVERSAL con la voz de cada app y la sintesis de notas de voz.
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
 */
import { administrable, exposed, nonNullable, pk, security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { AppConfig, ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { SaveVoice, Synthesize, VoiceApp, VoiceCatalog } from "./schemas.ts";
import { ZSaveVoice, ZSynthesize } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/logic.ts";

/**
 * Plugin de voz: el JSON TRANSVERSAL. La configuracion de como habla cada app y
 * la sintesis de las notas de voz.
 *
 * La voz no es un parametro suelto: es parte de la CONFIGURACION de la app
 * (`voz_app`), asi que se puede cambiar en cualquier momento desde el panel de
 * administracion y todos los bots usan la misma. El motor de sintesis lo pone el
 * consumidor (DER no conoce ningun TTS).
 *
 *   voz_app (iapp, motor, voz, perfil, idioma, tono, activa)
 *
 * ```ts
 * const voz = createClient(voicePlugin, { baseUrl: "/api", headers: auth.headers });
 * await voz.controllers.voz_app.post({ iapp: "chat-assistant", voz: "serena", perfil: "rapido" });
 * const a = await voz.sintetizar({ texto: "Hola", iapp: "chat-assistant" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
 */
export const voicePlugin: PluginDef = {
  name: "voz",
  description: "Configuración de cómo habla cada app (motor, voz, perfil, idioma y tono) y síntesis de notas de voz. El motor de síntesis lo pone el consumidor.",
  singular: "voz",
  plural: "voz/s",
  entities: {
    voz_app: {
      name: "@name.app",
      singular: "@singular/app",
      plural: "@plural/apps",
      table: "sis_voz_app",
      description: "La voz de una app: con qué motor, voz y perfil habla, y si está activa.",
      exposed,
      administrable,
      security,
      schema: {
        description: "Tabla de voces por app: una fila por app con su configuración de síntesis.",
        columns: {
          iapp: { type: "string", pk, length: 60, description: "App a la que pertenece esta voz." },
          motor: { type: "string", nonNullable, length: 20, description: "Motor que sintetiza la voz; lo implementa el consumidor." },
          voz: { type: "string", nonNullable, length: 60, description: "Clave de la voz dentro del catálogo del motor." },
          perfil: { type: "string", nonNullable, length: 20, description: "Perfil de generación: `rapido` (respuestas en vivo, sin tono) o `video` (texto con tono)." },
          idioma: { type: "string", nonNullable, length: 10, description: "Idioma de referencia (por ejemplo `es`) que el motor puede usar para elegir voz." },
          tono: { type: "string", length: 40, description: "Dirección actoral opcional, como suave, alegre o serio." },
          activa: { type: "bool", nonNullable, description: "Si la voz está activa; en false la app responde solo por texto." },
        },
      },
    },
  },
  irregularPaths: {
    config: {
      method: "GET",
      path: "@plural/config",
      description: "Devuelve la voz de la app indicada en `iapp`, o la de por defecto si no tiene la suya.",
      security: "protected",
      returns: "json",
      action: {
        /** §GET voz/s/config?iapp=§: la voz de esa app (o la de por defecto). */
        fn: function config(this: ClientPlugin, query: { iapp: string }): Promise<AppConfig<VoiceApp>> {
          return this.call<AppConfig<VoiceApp>>("config", query);
        },
      },
    },
    guardarConfig: {
      method: "POST",
      path: "$config",
      description: "Cambia la voz de una app (motor, voz, perfil, idioma, tono y si está activa).",
      security: "protected",
      zod: ZSaveVoice,
      returns: "json",
      action: {
        /** §POST voz/s/config§: cambia la voz de una app (motor, voz, perfil, idioma, tono, activa). */
        fn: function guardarConfig(this: ClientPlugin, input: SaveVoice): Promise<AppConfig<VoiceApp>> {
          return this.call<AppConfig<VoiceApp>>("guardarConfig", input);
        },
      },
    },
    sintetizar: {
      method: "POST",
      path: "@plural/sintetizar",
      description: "Sintetiza el texto con la voz de la app y devuelve el audio binario (OGG/Opus).",
      security: "protected",
      zod: ZSynthesize,
      action: {
        /** §POST voz/s/sintetizar§: sintetiza el texto; devuelve el audio binario (OGG/Opus). */
        fn: function sintetizar(this: ClientPlugin, input: Synthesize): Promise<Uint8Array> {
          return this.call<Uint8Array>("sintetizar", input);
        },
      },
    },
    voces: {
      method: "GET",
      path: "@plural/voces",
      description: "Lista las voces que tiene el motor, para el selector del panel de administración.",
      security: "protected",
      returns: "json",
      action: {
        /** §GET voz/s/voces§: las voces que el motor tiene (para el selector del panel). */
        fn: function voces(this: ClientPlugin): Promise<VoiceCatalog[]> {
          return this.call<VoiceCatalog[]>("voces");
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `voicePlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const vozPlugin = voicePlugin;
