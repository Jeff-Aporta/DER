/**
 * fns/triggers.ts (plugin `errores`) — el sistema de TRIGGERS: el consumidor engancha sus propios ganchos a los eventos del
 * ciclo de vida del error (`creado` y `listo`).
 *
 * Aquí NO hay nada de una máquina concreta: ni rutas locales, ni repos, ni comandos. El trigger lo pone el consumidor y
 * decide qué hace (avisar a un chat, abrir un tiquete, lanzar su agente…). Un trigger que falla NUNCA rompe el reporte.
 *
 * LA ATENCIÓN DE LOS REPORTES (el admin de la API) NO ESTÁ AQUÍ: la hace el plugin `disparadores`, que agrupa lo nuevo
 * en tandas (ventana de 15 min) y lo entrega al agente. Aquí sólo quedan los ganchos de un evento concreto.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import type { CtxTrigger, ErrorsConfig, EventTrigger } from "../schemas.ts";

/**
 * Dispara los triggers del `cfg` para un evento. UN TRIGGER QUE FALLA NUNCA ROMPE EL REPORTE: se registra y sigue.
 * Devuelve cuántos corrieron (para las pruebas).
 */
export async function triggerTriggers(cfg: ErrorsConfig, event: EventTrigger, extra: Partial<CtxTrigger> = {}): Promise<number> {
  const list = cfg.triggers ?? [];
  if (!list.length) return 0;
  const ctx: CtxTrigger = { ...extra, evento: event, app: extra.app ?? cfg.app ?? "app", cfg, ahora: new Date() };
  let corridos = 0;
  for (const t of list) {
    if (!t.en.includes(event)) continue;
    try {
      if (t.cuando && !(await t.cuando(event, ctx))) continue;
      await t.ejecutar(event, ctx);
      corridos++;
    } catch (err) {
      console.error(`[errores] trigger "${t.nombre}" (${event})`, err instanceof Error ? err.message : String(err));
    }
  }
  return corridos;
}
/** @deprecated Renombrado a `triggerTriggers` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const dispararTriggers = triggerTriggers;

