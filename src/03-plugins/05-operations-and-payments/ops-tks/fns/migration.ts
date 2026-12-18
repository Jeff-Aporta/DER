/**
 * fns/migration.ts (plugin `tks`) — las MIGRACIONES de lo que se CONSOLIDÓ aquí: los reportes viejos (el plugin
 * `ops-reportes`, eliminado) y los tiquetes de antes (`tiquetes_*` y `tks_tks`). Sus filas se copian al esquema de
 * `ops_tks` (con su flujo, su historial y su SLA) y sus tablas se borran. El mapa lo declara el plugin (su entidad
 * `tks`): el núcleo no conoce las tablas de nadie, sólo ejecuta lo que el plugin le dice.
 *
 * La copia es idempotente: si la tabla vieja no existe, no hace nada; si existe, copia sus filas al esquema nuevo
 * y la borra. La tabla nueva NUNCA se pisa.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { sql } from "kysely";
import { existsTable } from "@Jeff-Aporta/DER/src/02-controllers/server/migrations.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { DataMigration } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ctrl } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { Tk } from "../schemas.ts";
import { STATE_REPORT_OLD, STATES_TK_OLD, TABLES_REPORTS_OLD } from "../schemas.ts";
import { sourceTks } from "./server.ts";

/** El estado viejo de un tiquete, al estado del tablero. */
function stateNew(v: unknown): string {
  const s = String(v ?? "").trim().toUpperCase();
  return STATES_TK_OLD[s.toLowerCase()] ?? (s || "POR_HACER");
}

/** Las migraciones de datos de la entidad `tks` (las de sus tablas viejas). */
export const MIGRACION_TKS: readonly DataMigration[] = [
  {
    de: "tiquetes_tiquetes",
    a: "ops_tks",
    copiar: (f) => ({
      id: f["id"],
      iempresa: f["iempresa"] ?? null,
      tipo: String(f["tipo"] ?? "general").toUpperCase(),
      estado: stateNew(f["estado"]),
      titulo: f["titulo"] ?? null,
      contenido: f["descripcion"] ?? null,
      jtodo: null,
      datos: f["datos"] ?? null,
      prioridad: String(f["prioridad"] ?? "media").toUpperCase(),
      fcha: f["fcha"] ?? null,
      fchaFin: f["fchaFin"] ?? null,
      bfinalizado: f["estado"] === "cerrado" || f["estado"] === "cancelado" || f["estado"] === "entregado",
      fhcre: f["fhcre"] ?? null,
      fhact: f["fhact"] ?? null,
      bactivo: f["bactivo"] !== false,
      iusuario: f["iusuarioCreador"] ?? null,
      iusuarioAsignado: f["iusuarioAsignado"] ?? null,
      jasignados: null,
      ichat: f["ichat"] ?? null,
      iexterno: f["iexterno"] ?? null,
    }),
  },
  {
    de: "tks_tks",
    a: "ops_tks",
    copiar: (f) => ({
      id: f["itk"],
      iempresa: null,
      tipo: "GENERAL",
      estado: stateNew(f["estado"]),
      titulo: f["proposito"] ?? null,
      contenido: f["requerimiento"] ?? null,
      jtodo: f["jtodo"] ?? null,
      datos: null,
      prioridad: "MEDIA",
      fcha: null,
      fchaFin: null,
      bfinalizado: f["bfinalizado"] === true,
      fhcre: f["fhcre"] ?? null,
      fhact: null,
      bactivo: f["bactivo"] !== false,
      iusuario: f["iusuario"] ?? null,
      iusuarioAsignado: null,
      jasignados: f["jasignados"] ?? null,
      ichat: null,
      iexterno: null,
    }),
  },
];

/** Las migraciones de datos de la entidad `tipos` (los tipos de tiquete de antes). */
export const MIGRACION_TIPOS: readonly DataMigration[] = [
  {
    de: "tiquetes_tipos",
    a: "ops_tks_tipos",
    copiar: (f) => ({
      iempresa: f["iempresa"],
      tipo: f["tipo"],
      nombre: f["nombre"],
      descripcion: f["descripcion"] ?? null,
      estados: f["estados"] ?? null,
      cierran: f["cierran"] ?? null,
      campos: f["campos"] ?? null,
      bactivo: f["bactivo"] !== false,
      fhcre: f["fhcre"] ?? null,
      fhact: f["fhact"] ?? null,
    }),
  },
];

/** Las migraciones de datos de la entidad `eventos` (el historial de los tiquetes de antes). */
export const MIGRACION_EVENTS: readonly DataMigration[] = [
  {
    de: "tiquetes_eventos",
    a: "ops_tks_eventos",
    copiar: (f) => ({
      id: f["id"],
      iempresa: f["iempresa"] ?? null,
      itk: f["itiquete"],
      clase: f["clase"],
      estadoAnterior: f["estadoAnterior"] ?? null,
      estado: f["estado"] ?? null,
      iusuario: f["iusuario"] ?? null,
      texto: f["texto"] ?? null,
      datos: f["datos"] ?? null,
      fhcre: f["fhcre"] ?? null,
    }),
  },
]
/** @deprecated Renombrado a `MIGRACION_EVENTS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MIGRACION_EVENTOS = MIGRACION_EVENTS;
;

/** El texto de un dato de la fila vieja (null si no hay). */
function text(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return String(v);
}

/** El tiquete que sale de un reporte viejo (el detalle del reporte queda en `datos`). */
function ticketOfReport(f: Record<string, unknown>, ahora: string): Partial<Tk> {
  const stateOld = String(f["estado"] ?? "pendiente").trim().toLowerCase();
  const state = STATE_REPORT_OLD[stateOld] ?? "POR_HACER";
  const reason = String(f["motivo"] ?? "");
  return {
    id: String(f["id"] ?? ""),
    iempresa: f["iempresa"] === null || f["iempresa"] === undefined ? null : String(f["iempresa"]),
    estado: state,
    titulo: reason.slice(0, 300),
    contenido: reason,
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
    bfinalizado: state === "FINALIZADO" || state === "CANCELADO",
    fhcre: text(f["fhcre"]) ?? ahora,
    fhact: text(f["fhcierre"]),
    bactivo: true,
    iusuario: f["autor"] === null || f["autor"] === undefined ? null : String(f["autor"]),
  };
}

/** Copia los reportes viejos a tiquetes (y borra la tabla vieja). Devuelve cuantos se copiaron. */
export async function migraReportsATks(p: ServerPlugin): Promise<number> {
  const tks = ctrl(p, "tks");
  const exec = tks.db.kysely;
  const source = sourceTks(p);
  let copiadas = 0;
  for (const table of TABLES_REPORTS_OLD) {
    if (!(await existsTable(exec, table))) continue;
    const { rows } = await sql<Record<string, unknown>>`select * from ${sql.table(table)}`.execute(exec);
    for (const f of rows) {
      const ticket = ticketOfReport(f, source.ahora());
      if (!ticket.id) continue;
      await source.crearTque(ticketOfReport(f, source.ahora()));
      copiadas++;
    }
    await sql`drop table ${sql.table(table)}`.execute(exec);
  }
  return copiadas;
}
/** @deprecated Renombrado a `migraReportsATks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const migraReportesATks = migraReportsATks;

