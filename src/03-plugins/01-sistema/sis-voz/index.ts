/**
 * Plugin de voz: el JSON TRANSVERSAL con la voz de cada app y la sintesis de notas de voz.
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
 */
import { administrable, exposed, nonNullable, pk, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { AppConfig, ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { type GuardarVoz, type Sintetizar, type VozApp, ZGuardarVoz, ZSintetizar } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/lu.ts";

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
 * const voz = createClient(vozPlugin, { baseUrl: "/api", headers: auth.headers });
 * await voz.controllers.voz_app.post({ iapp: "chat-assistant", voz: "serena", perfil: "rapido" });
 * const a = await voz.sintetizar({ texto: "Hola", iapp: "chat-assistant" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
 */
export const vozPlugin: PluginDef = {
  name: "voz",
  singular: "voz",
  plural: "voz",
  mcp: { entidades: ["voz_app"], procedimientos: ["config", "guardarConfig", "sintetizar", "voces"] },
  entities: {
    voz_app: {
      name: "@name.app",
      singular: "@singular/app",
      plural: "@plural/apps",
      table: "sis_voz_app",
      exposed,
      administrable,
      security,
      schema: {
        columns: {
          iapp: { type: "string", pk, length: 60 },
          motor: { type: "string", nonNullable, length: 20 },
          voz: { type: "string", nonNullable, length: 60 },
          perfil: { type: "string", nonNullable, length: 20 },
          idioma: { type: "string", nonNullable, length: 10 },
          tono: { type: "string", length: 40 },
          activa: { type: "bool", nonNullable },
        },
      },
    },
  },
  irregularPaths: {
    config: {
      method: "GET",
      path: "voz/config",
      security: "protected",
      returns: "json",
      ops: {
        /** §GET voz/config?iapp=§: la voz de esa app (o la de por defecto). */
        config(this: ClientPlugin, query: { iapp: string }): Promise<AppConfig<VozApp>> {
          return this.call<AppConfig<VozApp>>("config", query);
        },
      },
    },
    guardarConfig: {
      method: "POST",
      path: "voz/config",
      security: "protected",
      zod: ZGuardarVoz,
      returns: "json",
      ops: {
        /** §POST voz/config§: cambia la voz de una app (motor, voz, perfil, idioma, tono, activa). */
        guardarConfig(this: ClientPlugin, input: GuardarVoz): Promise<AppConfig<VozApp>> {
          return this.call<AppConfig<VozApp>>("guardarConfig", input);
        },
      },
    },
    sintetizar: {
      method: "POST",
      path: "voz/sintetizar",
      security: "protected",
      zod: ZSintetizar,
      ops: {
        /** §POST voz/sintetizar§: sintetiza el texto; devuelve el audio binario (OGG/Opus). */
        sintetizar(this: ClientPlugin, input: Sintetizar): Promise<Uint8Array> {
          return this.call<Uint8Array>("sintetizar", input);
        },
      },
    },
    voces: {
      method: "GET",
      path: "voz/voces",
      security: "protected",
      returns: "json",
      ops: {
        /** §GET voz/voces§: las voces que el motor tiene (para el selector del panel). */
        voces(this: ClientPlugin): Promise<{ clave: string; nombre: string; genero?: string}[]> {
          return this.call<{ clave: string; nombre: string; genero?: string}[]>("voces");
        },
      },
    },
  },
};
