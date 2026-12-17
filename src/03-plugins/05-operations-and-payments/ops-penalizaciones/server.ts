/**
 * Plugin de penalizaciones (server): dos vectores por ámbito, el de la IP y el GLOBAL. Decide el de la IP; sin IP, o si en
 * una hora llegan 10 fallos entre todos (señal de fuerza bruta), decide el global. Un intento rechazado por estar
 * penalizado no cuenta.
 *
 * Aquí NO hay lógica: la lógica vive en `fns.ts` (qué vector decide, cuántos minutos tocan y cómo se anotan los intentos);
 * este fichero CABLEA (el controller de la tabla y los verbos).
 *
 * ```ts
 * const multas = createServer(penaltiesServer, { db, cfg: {} });
 * const v = await multas.verificar({ ambito: "errores", ip });
 * if (v.penalizado) throw new HttpError(429, "Espera");
 * if (malo) await multas.fallo({ ambito: "errores", ip }); else await multas.acierto({ ambito: "errores", ip });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/penalizaciones.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { controllerOf } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ctrl } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { penaltiesPlugin } from "./client.ts";
import { anotaFallo, idVectorGlobal, idVectorIp, intentosDe, vectorActivo, veredicto } from "./fns.ts";
import { RENOMBRES_PENALIZACIONES } from "./schemas.ts";
import type { Intento, PenaltiesConfig, Veredicto } from "./schemas.ts";
import { ZPenaltiesConfig, MCP_PENALIZACIONES } from "./schemas.ts";

export * from "./client.ts";

/** JSON del server de penalizaciones: `penaltiesPlugin` + el MCP + los verbos. */
export const penaltiesServer: ServerPluginDef = Obj.insert(penaltiesPlugin, {
  renombres: RENOMBRES_PENALIZACIONES,
  mcp: MCP_PENALIZACIONES,
  cfg: ZPenaltiesConfig,
  /** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): la tabla de vectores, de solo lectura. */
  setup(this: ServerPlugin) {
    /** ¿Este intento está penalizado ahora? */
    this["verificar"] = async (i: Intento): Promise<Veredicto> => {
      const ahora = Date.now();
      const cfg = this.cfg as PenaltiesConfig;
      const tabla = controllerOf(ctrl(this, "penalizaciones"));
      const global = await intentosDe(tabla, idVectorGlobal(i));
      const vector = vectorActivo(i.ip, global, cfg, ahora);
      return veredicto(vector, vector === "global" ? global : await intentosDe(tabla, idVectorIp(i)), cfg, ahora);
    };
    /** Registra un intento fallido en el vector de la IP (si la hay) y en el global. */
    this["fallo"] = async (i: Intento): Promise<void> => {
      const ahora = Date.now();
      const cfg = this.cfg as PenaltiesConfig;
      const tabla = controllerOf(ctrl(this, "penalizaciones"));
      await anotaFallo(tabla, idVectorGlobal(i), ahora, cfg.maxIntentos);
      if (i.ip) await anotaFallo(tabla, idVectorIp(i), ahora, cfg.maxIntentos);
    };
    /** Un acierto limpia el vector de esa IP; el global se vacía solo con su ventana. */
    this["acierto"] = async (i: Intento): Promise<void> => {
      if (!i.ip) return;
      const tabla = controllerOf(ctrl(this, "penalizaciones"));
      await tabla.delete({ id: idVectorIp(i) }).catch(() => null);
    };
  },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `penaltiesServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const penalizacionesServer = penaltiesServer;
