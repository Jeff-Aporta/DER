/**
 * OpenRouter como proveedor de los asistentes: SOLO modelos gratis (`:free`), nunca otros, y el cupo gratis que le queda a cada llave.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/asistente.md
 */
import { ZLlaveOpenRouter } from "@Jeff-Aporta/DER/src/02-controllers/asistente/schemas.ts";
import type { ProveedorIA } from "@Jeff-Aporta/DER/src/02-controllers/asistente/schemas.ts";

const BASE = "https://openrouter.ai/api/v1";

/** OpenRouter, solo con modelos gratis. */
export const openRouter: ProveedorIA = {
  id: "openrouter",
  nombre: "OpenRouter",
  baseURL: BASE,
  compat: { thinkingFormat: "openrouter" },
  modelos: ["nvidia/nemotron-3.5-super-vl:free", "nvidia/nemotron-3-ultra-550b-a55b:free", "google/gemma-4-31b-it:free"],
  permite: (modelo) => modelo.endsWith(":free"),
  /** Una llave que ya no vale tiene 0; si no se pudo preguntar, casi nada: se prueba la ultima. */
  async cupo(llave, pide = fetch) {
    try {
      const r = await pide(`${BASE}/key`, { headers: { authorization: `Bearer ${llave}` }, signal: AbortSignal.timeout(10_000) });
      if (r.status === 401 || r.status === 403) return 0;
      return ZLlaveOpenRouter.parse(await r.json()).data.free_model_daily_requests.remaining;
    } catch {
      return 0.5;
    }
  },
};
