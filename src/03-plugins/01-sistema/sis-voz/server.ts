/**
 * Plugin de voz (server): la configuracion de voz por app y la sintesis.
 *
 * DER no conoce ningun motor de voz: el consumidor lo aporta (`services.motor`) y
 * DER solo guarda la configuracion, la pide y, si el consumidor tambien da un
 * almacen (`services.guardar`), deja el audio guardado con su caducidad para que
 * se pueda escuchar despues (por ejemplo, en la conversacion del CRM).
 *
 * ```ts
 * const voz = createServer(vozServer, { db, cfg: { vidaDias: 30 }, services: { motor, guardar } });
 * await voz.configDe("chat-assistant");        // la voz de esa app
 * const a = await voz.sintetizar({ texto: "Hola", iapp: "chat-assistant" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
 */
import { HttpError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { AppConfig } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { z } from "zod";
import type { ExtraRouteInput, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { vozPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/index.ts";
import { aConfig, fusionaVoz } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/lu.ts";
import { type AudioSintetizado, type FilaVoz, type GuardarVoz, type MotorVoz, type Sintetizar, type VozApp, type VozConfig, ZGuardarVoz, ZSintetizar, ZVozConfig, MCP_VOZ } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/index.ts";

/** Valida con un Zod y lanza 400 con el detalle. */
function validado<T>(zod: z.ZodType<T>, v: unknown): T {
  const r = zod.safeParse(v);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

/** El motor de voz que puso el consumidor (o 503). */
function motorDe(p: ServerPlugin): MotorVoz {
  const m = (p.services as { motor?: MotorVoz } | undefined)?.motor;
  if (!m) throw new HttpError(503, "El motor de voz no esta disponible");
  return m;
}

/** JSON del server de voz: la entidad `voz_app` mas las ops. */
export const vozServer: ServerPluginDef = Obj.insert(vozPlugin, {
  mcp: MCP_VOZ,
  cfg: ZVozConfig,
  setup(this: ServerPlugin) {
    const cfg = (): VozConfig => this.cfg as VozConfig;

    /** La voz de una app (la suya o la de por defecto). */
    this["configDe"] = async (iapp: string): Promise<VozApp> => {
      const fila = await this.controllers["voz_app"]!.get({ iapp });
      return aConfig(fila as FilaVoz | undefined, cfg().porDefecto);
    };

    /** Guarda (o cambia) la voz de una app. */
    this["configurar"] = async (iapp: string, cambios: Partial<VozApp>): Promise<VozApp> => {
      const previa = await this["configDe"]!(iapp);
      const nueva = fusionaVoz(previa, cambios);
      const ctrl = this.controllers["voz_app"]!;
      const pojo = ctrl.pojo({
        iapp,
        motor: nueva.motor,
        voz: nueva.voz,
        perfil: nueva.perfil,
        idioma: nueva.idioma,
        tono: nueva.tono ?? null,
        activa: nueva.activa,
      });
      const existe = await ctrl.get({ iapp });
      if (existe) await ctrl.put(pojo);
      else await ctrl.post(pojo);
      return nueva;
    };

    /** Sintetiza el texto con la voz de la app. */
    this["sintetizar"] = async (entrada: unknown): Promise<AudioSintetizado & { guardado?: { clave: string; url?: string} }> => {
      const d = validado<Sintetizar>(ZSintetizar, entrada);
      const voz = await this["configDe"]!(d.iapp);
      if (!voz.activa) throw new HttpError(409, "La voz de esta app esta desactivada");

      const motor = motorDe(this);
      const bytes = await motor.sintetizar({
        texto: d.texto,
        voz: voz.voz,
        perfil: voz.perfil,
        idioma: d.idioma ?? voz.idioma,
        tono: d.tono ?? voz.tono ?? undefined,
      });

      const resultado: AudioSintetizado & { guardado?: { clave: string; url?: string} } = {
        bytes,
        mime: "audio/ogg",
        duracionSeg: null,
        voz: voz.voz,
        perfil: voz.perfil,
      };

      const guardar = (this.services as {
        guardar?: (datos: {
          bytes: Uint8Array;
          mime: string;
          nombre: string;
          origin?: string;
          idorigin?: string;
        }) => Promise<{ clave: string; url?: string} | void>;
      } | undefined)?.guardar;
      const quiereGuardar = d.guardar ?? cfg().guardar;
      if (guardar && quiereGuardar) {
        const g = await guardar({
          bytes,
          mime: resultado.mime,
          nombre: "nota-" + d.iapp + ".ogg",
          origin: d.origin,
          idorigin: d.idorigin,
        });
        if (g) resultado.guardado = { clave: g.clave, url: g.url };
      }
      return resultado;
    };

    /** Las voces que el motor tiene (para el panel de administracion). */
    this["voces"] = async (): Promise<{ clave: string; nombre: string; genero?: string}[]> => {
      const motor = motorDe(this);
      return (await motor.voces?.()) ?? [];
    };
  },
  irregularPaths: {
    config: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<AppConfig<VozApp>> {
        const iapp = i.query.get("iapp") ?? "";
        if (!iapp) throw new ValidationError("Falta iapp");
        return { iapp, config: await this["configDe"]!(iapp) };
      },
    },
    guardarConfig: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<AppConfig<VozApp>> {
        const d = validado<GuardarVoz>(ZGuardarVoz, i.body);
        const { iapp, ...cambios } = d;
        return { iapp, config: await this["configurar"]!(iapp, cambios) };
      },
    },
    voces: {
      async handler(this: ServerPlugin) {
        return { voces: await this["voces"]!() };
      },
    },
    sintetizar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput) {
        const a = await this["sintetizar"]!(i.body);
        const headers = new Headers({
          "content-type": a.mime,
          "x-voz": a.voz,
          "x-perfil": a.perfil,
          "x-content-type-options": "nosniff",
        });
        if (a.guardado?.url) headers.set("x-archivo-url", a.guardado.url);
        return new Response(a.bytes as unknown as BodyInit, { status: 200, headers });
      },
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
