/**
 * fns/siembra.ts (plugin `tks`) — la SIEMBRA del plugin: crea sus tablas (y les suma las columnas nuevas), arma las
 * columnas virtuales (los mensajes y la calificacion) y deja los tipos y los flujos que declara la configuracion.
 *
 * El `server.ts` solo cablea: llama a esta función desde su `seed`.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { findController } from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
import type { ComputedHelpers, ComputedSql, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { calificacionDeTk, mensajesDeTk } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/computed.ts";
import { definirFlujo } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/flujos.ts";
import { migraReportesATks } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/migracion.ts";
import { configDe } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/normas.ts";
import { fuenteTks } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/servidor.ts";
import { definirTipo } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/tablero.ts";

/** Crea sus tablas (y les suma columnas nuevas) y siembra los tipos y los flujos declarados en la configuracion. */
export async function siembraTks(p: ServerPlugin): Promise<void> {
  const ct = p.controllers["tks"]!;
  const computed: Record<string, ComputedSql> = { ...(ct.config.computed ?? {}) };
  const mensajes = findController("mensajes");
  if (mensajes && mensajes.db === ct.db) computed["qtotalmensajes"] = (h: ComputedHelpers) => mensajesDeTk(h, mensajes.table);
  const calificaciones = findController("calificaciones");
  if (calificaciones && calificaciones.db === ct.db) computed["qcalificacion"] = (h: ComputedHelpers) => calificacionDeTk(h, calificaciones.table);
  ct.config.computed = computed;
  for (const c of p.list) {
    await c.seed();
    await c.syncSchema();
  }
  const cfg = configDe(p.cfg);
  for (const t of cfg.tipos ?? []) await definirTipo(fuenteTks(p), cfg, t.iempresa, t.tipo, { nombre: t.nombre, descripcion: t.descripcion, estados: t.estados, cierran: t.cierran, campos: t.campos, bactivo: t.bactivo });
  for (const f of cfg.flujos ?? []) await definirFlujo(fuenteTks(p), f.iempresa, f.flujo, { nombre: f.nombre, descripcion: f.descripcion, pasos: f.pasos, bactivo: f.bactivo });
  // los reportes del plugin eliminado (si los hay) son tiquetes: se copian y su tabla vieja se borra
  await migraReportesATks(p);
}
