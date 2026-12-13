/**
 * fns/migracion.ts (plugin `tks`) — las MIGRACIONES de lo que se CONSOLIDÓ aquí: los reportes viejos (el plugin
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
import { existeTabla } from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { MigracionDatos } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ctrl } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { Tk } from "../schemas.ts";
import { ESTADO_REPORTE_VIEJO, ESTADOS_TK_VIEJOS, TABLAS_REPORTES_VIEJAS } from "../schemas.ts";
import { fuenteTks } from "./servidor.ts";

/** El estado viejo de un tiquete, al estado del tablero. */
function estadoNuevo(v: unknown): string {
  const s = String(v ?? "").trim().toUpperCase();
  return ESTADOS_TK_VIEJOS[s.toLowerCase()] ?? (s || "POR_HACER");
}

/** Las migraciones de datos de la entidad `tks` (las de sus tablas viejas). */
export const MIGRACION_TKS: readonly MigracionDatos[] = [
  {
    de: "tiquetes_tiquetes",
    a: "ops_tks",
    copiar: (f) => ({
      id: f["id"],
      iempresa: f["iempresa"] ?? null,
      tipo: String(f["tipo"] ?? "general").toUpperCase(),
      estado: estadoNuevo(f["estado"]),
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
      estado: estadoNuevo(f["estado"]),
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
export const MIGRACION_TIPOS: readonly MigracionDatos[] = [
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
export const MIGRACION_EVENTOS: readonly MigracionDatos[] = [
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
];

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
