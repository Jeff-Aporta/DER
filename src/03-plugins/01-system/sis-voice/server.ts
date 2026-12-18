/**
 * Plugin de voz (server): la configuracion de voz por app y la sintesis.
 *
 * DER no conoce ningun motor de voz: el consumidor lo aporta (`services.motor`) y
 * DER solo guarda la configuracion, la pide y, si el consumidor tambien da un
 * almacen (`services.guardar`), deja el audio guardado con su caducidad para que
 * se pueda escuchar despues (por ejemplo, en la conversacion del CRM).
 *
 * ```ts
 * const voz = createServer(voiceServer, { db, cfg: { vidaDias: 30 }, services: { motor, guardar } });
 * await voz.configDe("chat-assistant");        // la voz de esa app
 * const a = await voz.sintetizar({ texto: "Hola", iapp: "chat-assistant" });
 * ```
 *
 * Este fichero es SOLO cableado: la logica vive en `fns/` (la pura en `fns/logic.ts` y el puente con el server en
 * `fns/context.ts`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { voicePlugin } from "./client.ts";
import { configDe, configure, routeConfig, routeSaveConfig, routeSynthesize, routeVoices, synthesize, voices } from "./fns/context.ts";
import { RENAMES_VOICE } from "./schemas.ts";
import type { ChangesVoice, VoiceApp } from "./schemas.ts";
import { MCP_VOICE, ZVoiceConfig } from "./schemas.ts";

export * from "./client.ts";

/** JSON del server de voz: la entidad `voz_app` mas las acciones. */
export const voiceServer: ServerPluginDef = Obj.insert(voicePlugin, {
  renombres: RENAMES_VOICE,
  mcp: MCP_VOICE,
  cfg: ZVoiceConfig,
  setup(this: ServerPlugin) {
    /** La voz de una app (la suya o la de por defecto). */
    this["configDe"] = (iapp: string): Promise<VoiceApp> => configDe(this, iapp);

    /** Guarda (o cambia) la voz de una app. */
    this["configurar"] = (iapp: string, changes: ChangesVoice): Promise<VoiceApp> => configure(this, iapp, changes);

    /** Sintetiza el texto con la voz de la app. */
    this["sintetizar"] = (input: unknown) => synthesize(this, input);

    /** Las voces que el motor tiene (para el panel de administracion). */
    this["voces"] = () => voices(this);
  },
  irregularPaths: {
    config: {
      handler(this: ServerPlugin, i: ExtraRouteInput) { return routeConfig(this, i); },
    },
    guardarConfig: {
      handler(this: ServerPlugin, i: ExtraRouteInput) { return routeSaveConfig(this, i); },
    },
    voces: {
      handler(this: ServerPlugin) { return routeVoices(this); },
    },
    sintetizar: {
      handler(this: ServerPlugin, i: ExtraRouteInput) { return routeSynthesize(this, i); },
    },
  },
  /** Crea sus tablas (y les suma columnas nuevas) en cualquier motor. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `voiceServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const vozServer = voiceServer;
