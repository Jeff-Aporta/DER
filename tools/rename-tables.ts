/**
 * `tools/rename-tables.ts` — la herramienta GLOBAL de renombres de tabla.
 *
 * DER renombra sus tablas cuando cambia el prefijo de dominio (`id_`, `com_`, `pag_`, `ops_`, `dat_`, `sis_`). Esta
 * herramienta aplica esos renombres en una base que ya existe: `ALTER TABLE vieja RENAME TO nueva`, sólo si la vieja
 * está y la nueva no. Es IDEMPOTENTE (se puede correr las veces que haga falta) y nunca pisa una tabla que ya existe.
 *
 * El mapa por defecto es el que DECLARA CADA PLUGIN (su `def`: `renombres`), el mismo que aplica el seed. Se puede
 * pasar otro con `--mapa=archivo.json` (un objeto `{ "vieja": "nueva", ... }`).
 *
 * ```bash
 * deno task tables:rename -- --sqlite=datos/api.sqlite
 * deno task tables:rename -- --pg=postgres://user:pass@host:5432/mi_base
 * deno task tables:rename -- --mapa=mi_mapa.json --sqlite=datos/api.sqlite --simular
 * ```
 *
 * OJO: esto renombra tablas; NO migra los datos de los plugins que se CONSOLIDARON (tiquetes → tks, permissions →
 * permisos). Eso lo hace el seed del servidor (`router.seed()`), que es quien conoce el esquema nuevo.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md
 */
import { readFileSync } from "node:fs";
import { applyRenames } from "@Jeff-Aporta/DER/src/02-controllers/server/migrations.ts";
import type { TableRename } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Args } from "./schemas.ts";
import { RENAMES_IDENTITY } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { RENAMES_PERMISSIONS } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/index.ts";
import { RENAMES_APPS } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-apps/index.ts";
import { RENAMES_ERRORS } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-errors/index.ts";
import { RENAMES_VOICE } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-voice/index.ts";
import { RENAMES_TKS } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";
import { RENAMES_PENALTIES } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-penalizaciones/index.ts";
import { RENAMES_PAYMENTS } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/pag-payments/index.ts";
import { RENAMES_MESSAGES } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-messages/index.ts";
import { RENAMES_REACTIONS } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-reactions/index.ts";
import { RENAMES_RATINGS } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-ratings/index.ts";
import { RENAMES_NOTIFICATIONS } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-notifications/index.ts";
import { RENAMES_ATTENTION } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-attention/index.ts";
import { RENAMES_FILES } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/index.ts";
import { RENAMES_EMBEDDINGS } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-embeddings/index.ts";
import { pgDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pg.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";

function argumentos(argv: string[]): Args {
  const value = (prefix: string): string | undefined => {
    const hit = argv.find((a) => a.startsWith(prefix + "="));
    return hit ? hit.slice(prefix.length + 1) : undefined;
  };
  const sqlite = value("--sqlite");
  const pg = value("--pg");
  const map = value("--mapa");
  return { simular: argv.includes("--simular"), ...(sqlite === undefined ? {} : { sqlite }), ...(pg === undefined ? {} : { pg }), ...(map === undefined ? {} : { mapa: map }) };
}

/** El mapa por defecto: el que declara cada plugin (el mismo que aplica el seed). */
function mapPorDefault(): TableRename[] {
  return [
    ...RENAMES_IDENTITY,
    ...RENAMES_PERMISSIONS,
    ...RENAMES_APPS,
    ...RENAMES_ERRORS,
    ...RENAMES_VOICE,
    ...RENAMES_TKS,
    ...RENAMES_PENALTIES,
    ...RENAMES_PAYMENTS,
    ...RENAMES_MESSAGES,
    ...RENAMES_REACTIONS,
    ...RENAMES_RATINGS,
    ...RENAMES_NOTIFICATIONS,
    ...RENAMES_ATTENTION,
    ...RENAMES_FILES,
    ...RENAMES_EMBEDDINGS,
  ];
}

/** El mapa que se pide por línea de comandos (o el de por defecto). */
function mapOf(route: string | undefined): TableRename[] {
  if (!route) return mapPorDefault();
  const crudo = JSON.parse(readFileSync(route, "utf-8")) as Record<string, string>;
  return Object.entries(crudo).map(([of, a]) => ({ de: of, a }));
}

/** Cómo se conecta: por SQLite (un archivo) o por PostgreSQL (una URL). */
async function conectar(args: Args): Promise<{ kysely: any; cerrar(): Promise<void> }> {
  if (args.pg) {
    const { Pool } = await import("pg");
    const db = await pgDatabase(() => new Pool({ connectionString: args.pg }));
    return { kysely: db.kysely, cerrar: () => db.destroy() };
  }
  if (args.sqlite) {
    const db = sqliteDatabase(args.sqlite);
    return { kysely: db.kysely, cerrar: () => db.destroy() };
  }
  throw new Error("Falta la conexión: usa --sqlite=<archivo.sqlite> o --pg=<url>");
}

/** La herramienta: renombra las tablas de la base y dice qué hizo. */
export async function renombrar(args: Args): Promise<string[]> {
  const renames = mapOf(args.mapa);
  if (!renames.length) throw new Error("El mapa de renombres está vacío");
  const db = await conectar(args);
  try {
    if (args.simular) {
      const { existsTable } = await import("@Jeff-Aporta/DER/src/02-controllers/server/migrations.ts");
      const plan: string[] = [];
      for (const r of renames) {
        if (r.de === r.a) continue;
        if (!(await existsTable(db.kysely, r.de))) continue;
        if (await existsTable(db.kysely, r.a)) continue;
        plan.push(`${r.de} -> ${r.a}`);
      }
      return plan;
    }
    return await applyRenames(db.kysely, renames);
  } finally {
    await db.cerrar();
  }
}

if (import.meta.main) {
  const args = argumentos(Deno.args);
  try {
    const renombradas = await renombrar(args);
    console.log(renombradas.length ? `Tablas renombradas:\n  ${renombradas.join("\n  ")}` : "No habia nada que renombrar (ya estaba al dia).");
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    Deno.exit(1);
  }
}
