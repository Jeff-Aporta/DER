/**
 * fns/triggers.ts (plugin `errores`) — el sistema de TRIGGERS: el consumidor engancha sus propios ganchos a los eventos del
 * ciclo de vida del error (`creado`, `listo`, `umbral` y `medianoche`).
 *
 * Aquí NO hay nada de una máquina concreta: ni rutas locales, ni repos, ni comandos. El trigger lo pone el consumidor y
 * decide qué hace (avisar a un chat, abrir un tiquete, lanzar su agente…). Un trigger que falla NUNCA rompe el reporte.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import type { ColaOperaciones, CtxTrigger, ErroresConfig, EventoTrigger } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";
import { TIPO_MANUAL, TIPO_SISTEMA } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";

/**
 * Dispara los triggers del `cfg` para un evento. UN TRIGGER QUE FALLA NUNCA ROMPE EL REPORTE: se registra y sigue.
 * Devuelve cuántos corrieron (para las pruebas).
 */
export async function dispararTriggers(cfg: ErroresConfig, cola: ColaOperaciones, evento: EventoTrigger, extra: Partial<CtxTrigger> = {}): Promise<number> {
  const lista = cfg.triggers ?? [];
  if (!lista.length) return 0;
  const ctx: CtxTrigger = { ...extra, evento, app: extra.app ?? cfg.app ?? "app", cfg, ahora: new Date(), cola };
  let corridos = 0;
  for (const t of lista) {
    if (!t.en.includes(evento)) continue;
    try {
      if (t.cuando && !(await t.cuando(evento, ctx))) continue;
      await t.ejecutar(evento, ctx);
      corridos++;
    } catch (err) {
      console.error(`[errores] trigger "${t.nombre}" (${evento})`, err instanceof Error ? err.message : String(err));
    }
  }
  return corridos;
}

/** Dispara el evento `umbral` si los errores abiertos de `sistema`/`manual` llegan al umbral del `cfg`. */
export async function disparaUmbral(cfg: ErroresConfig, cola: ColaOperaciones): Promise<void> {
  if (!cfg.triggers?.length) return;
  const pendientes = await cola.pendientes([TIPO_SISTEMA, TIPO_MANUAL]);
  if (pendientes.length < cfg.umbral) return;
  await dispararTriggers(cfg, cola, "umbral", { pendientes: pendientes.length, errores: pendientes });
}
