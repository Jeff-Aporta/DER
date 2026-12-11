/**
 * fns/migracion.ts (plugin `tks`) — la MIGRACION de los reportes viejos (el plugin `ops-reportes`, eliminado): sus
 * filas eran observaciones que alguien hacia sobre cualquier cosa y que un humano atendia. Ahora son TIQUETES: el
 * trabajo que pide un humano es un tk (con su flujo, su historial y su SLA), y el fallo del sistema es un error
 * (lo lleva el plugin `sis-errores`).
 *
 * La copia es idempotente: si la tabla vieja no existe, no hace nada; si existe, copia sus filas al esquema nuevo
 * (con su tipo por defecto y el detalle del reporte en `datos`) y la borra. La tabla nueva NUNCA se pisa.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { sql } from "kysely";
import { existeTabla } from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import type { Tk } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts";
import { ESTADO_REPORTE_VIEJO, TABLAS_REPORTES_VIEJAS } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts";
import { fuenteTks } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/servidor.ts";

/** El texto de un dato de la fila vieja (null si no hay). */
function texto(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return String(v);
}

/** El tiquete que sale de un reporte viejo (el detalle del reporte queda en `datos`). */
function tiqueDeReporte(f: Record<string, unknown>, ahora: string): Partial<Tk> {
  const estadoViejo = String(f["estado"] ?? "pendiente").trim().toLowerCase();
  const estado = ESTADO_REPORTE_VIEJO[estadoViejo] ?? "POR_HACER";
  const motivo = String(f["motivo"] ?? "");
  return {
    id: String(f["id"] ?? ""),
    iempresa: f["iempresa"] === null || f["iempresa"] === undefined ? null : String(f["iempresa"]),
    estado,
    titulo: motivo.slice(0, 300),
    contenido: motivo,
    datos: {
      origen: "reportes",
      origin: f["origin"] ?? null,
      idorigin: f["idorigin"] ?? null,
      ambito: f["ambito"] ?? null,
      tipo: f["tipo"] ?? null,
      severidad: f["severidad"] ?? null,
      correccion: f["correccion"] ?? null,
      resultado: f["resultado"] ?? null,
      javance: f["javance"] ?? null,
    },
    prioridad: "MEDIA",
    bfinalizado: estado === "FINALIZADO" || estado === "CANCELADO",
    fhcre: texto(f["fhcre"]) ?? ahora,
    fhact: texto(f["fhcierre"]),
    bactivo: true,
    iusuario: f["autor"] === null || f["autor"] === undefined ? null : String(f["autor"]),
  };
}

/** Copia los reportes viejos a tiquetes (y borra la tabla vieja). Devuelve cuantos se copiaron. */
export async function migraReportesATks(p: ServerPlugin): Promise<number> {
  const tks = ctrl(p, "tks");
  const exec = tks.db.kysely;
  const fuente = fuenteTks(p);
  let copiadas = 0;
  for (const tabla of TABLAS_REPORTES_VIEJAS) {
    if (!(await existeTabla(exec, tabla))) continue;
    const { rows } = await sql<Record<string, unknown>>`select * from ${sql.table(tabla)}`.execute(exec);
    for (const f of rows) {
      const tique = tiqueDeReporte(f, fuente.ahora());
      if (!tique.id) continue;
      await fuente.crearTque(tiqueDeReporte(f, fuente.ahora()));
      copiadas++;
    }
    await sql`drop table ${sql.table(tabla)}`.execute(exec);
  }
  return copiadas;
}
