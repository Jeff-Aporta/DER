/**
 * `agents/scripts/datos/renombrar-tablas.ts` — la herramienta GLOBAL de renombres de tabla.
 *
 * DER renombra sus tablas cuando cambia el prefijo de dominio (`id_`, `com_`, `pag_`, `ops_`, `dat_`, `sis_`). Esta
 * herramienta aplica esos renombres en una base que ya existe: `ALTER TABLE vieja RENAME TO nueva`, sólo si la vieja
 * está y la nueva no. Es IDEMPOTENTE (se puede correr las veces que haga falta) y nunca pisa una tabla que ya existe.
 *
 * El mapa por defecto es el que DECLARA CADA PLUGIN (su `def`: `renombres`), el mismo que aplica el seed. Se puede
 * pasar otro con `--mapa=archivo.json` (un objeto `{ "vieja": "nueva", ... }`).
 *
 * ```bash
 * deno task tablas:renombrar -- --sqlite=datos/api.sqlite
 * deno task tablas:renombrar -- --pg=postgres://user:pass@host:5432/mi_base
 * deno task tablas:renombrar -- --mapa=mi_mapa.json --sqlite=datos/api.sqlite --simular
 * ```
 *
 * OJO: esto renombra tablas; NO migra los datos de los plugins que se CONSOLIDARON (tiquetes → tks, permissions →
 * permisos). Eso lo hace el seed del servidor (`router.seed()`), que es quien conoce el esquema nuevo.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md
 */
import { readFileSync } from "node:fs";
import { aplicarRenombres } from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
import type { RenombreTabla } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Argumentos } from "../construccion/schemas.ts";
import { RENOMBRES_IDENTITY } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { RENOMBRES_PERMISOS } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
import { RENOMBRES_APPS } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";
import { RENOMBRES_ERRORES } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/index.ts";
import { RENOMBRES_VOZ } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/index.ts";
import { RENOMBRES_TKS } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
import { RENOMBRES_PENALIZACIONES } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/index.ts";
import { RENOMBRES_PAGOS } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
import { RENOMBRES_MENSAJES } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/index.ts";
import { RENOMBRES_REACCIONES } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";
import { RENOMBRES_CALIFICACIONES } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/index.ts";
import { RENOMBRES_NOTIFICACIONES } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";
import { RENOMBRES_ATENCION } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
import { RENOMBRES_ARCHIVOS } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";
import { RENOMBRES_EMBEDDINGS } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";
import { pgDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pg.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";

function argumentos(argv: string[]): Argumentos {
  const valor = (prefijo: string): string | undefined => {
    const hit = argv.find((a) => a.startsWith(prefijo + "="));
    return hit ? hit.slice(prefijo.length + 1) : undefined;
  };
  const sqlite = valor("--sqlite");
  const pg = valor("--pg");
  const mapa = valor("--mapa");
  return { simular: argv.includes("--simular"), ...(sqlite === undefined ? {} : { sqlite }), ...(pg === undefined ? {} : { pg }), ...(mapa === undefined ? {} : { mapa }) };
}

/** El mapa por defecto: el que declara cada plugin (el mismo que aplica el seed). */
function mapaPorDefecto(): RenombreTabla[] {
  return [
    ...RENOMBRES_IDENTITY,
    ...RENOMBRES_PERMISOS,
    ...RENOMBRES_APPS,
    ...RENOMBRES_ERRORES,
    ...RENOMBRES_VOZ,
    ...RENOMBRES_TKS,
    ...RENOMBRES_PENALIZACIONES,
    ...RENOMBRES_PAGOS,
    ...RENOMBRES_MENSAJES,
    ...RENOMBRES_REACCIONES,
    ...RENOMBRES_CALIFICACIONES,
    ...RENOMBRES_NOTIFICACIONES,
    ...RENOMBRES_ATENCION,
    ...RENOMBRES_ARCHIVOS,
    ...RENOMBRES_EMBEDDINGS,
  ];
}

/** El mapa que se pide por línea de comandos (o el de por defecto). */
function mapaDe(ruta: string | undefined): RenombreTabla[] {
  if (!ruta) return mapaPorDefecto();
  const crudo = JSON.parse(readFileSync(ruta, "utf-8")) as Record<string, string>;
  return Object.entries(crudo).map(([de, a]) => ({ de, a }));
}

/** Cómo se conecta: por SQLite (un archivo) o por PostgreSQL (una URL). */
async function conectar(args: Argumentos): Promise<{ kysely: any; cerrar(): Promise<void> }> {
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
export async function renombrar(args: Argumentos): Promise<string[]> {
  const renombres = mapaDe(args.mapa);
  if (!renombres.length) throw new Error("El mapa de renombres está vacío");
  const db = await conectar(args);
  try {
    if (args.simular) {
      const { existeTabla } = await import("@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts");
      const plan: string[] = [];
      for (const r of renombres) {
        if (r.de === r.a) continue;
        if (!(await existeTabla(db.kysely, r.de))) continue;
        if (await existeTabla(db.kysely, r.a)) continue;
        plan.push(`${r.de} -> ${r.a}`);
      }
      return plan;
    }
    return await aplicarRenombres(db.kysely, renombres);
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
