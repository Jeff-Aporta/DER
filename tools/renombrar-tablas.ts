/**
 * `tools/renombrar-tablas.ts` — la herramienta GLOBAL de renombres de tabla.
 *
 * DER renombra sus tablas cuando cambia el prefijo de dominio (`id_`, `com_`, `pag_`, `ops_`, `dat_`, `sis_`). Esta
 * herramienta aplica esos renombres en una base que ya existe: `ALTER TABLE vieja RENAME TO nueva`, sólo si la vieja
 * está y la nueva no. Es IDEMPOTENTE (se puede correr las veces que haga falta) y nunca pisa una tabla que ya existe.
 *
 * El mapa vive en `tools/renombres.json` (el mismo que usa el seed: `RENOMBRES_TABLA`). Se puede pasar otro con
 * `--mapa=archivo.json` (un objeto `{ "vieja": "nueva", ... }`).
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
import type { RenombreTabla } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { pgDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pg.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";

/** Los argumentos de la línea de comandos: `--sqlite=`, `--pg=`, `--mapa=` y `--simular`. */
type Argumentos = { sqlite?: string | undefined; pg?: string | undefined; mapa?: string | undefined; simular: boolean };

function argumentos(argv: string[]): Argumentos {
  const valor = (prefijo: string): string | undefined => {
    const hit = argv.find((a) => a.startsWith(prefijo + "="));
    return hit ? hit.slice(prefijo.length + 1) : undefined;
  };
  return { sqlite: valor("--sqlite"), pg: valor("--pg"), mapa: valor("--mapa"), simular: argv.includes("--simular") };
}

/** El mapa por defecto: el del core (el mismo que el seed). */
function mapaPorDefecto(): RenombreTabla[] {
  const ruta = new URL("./renombres.json", import.meta.url);
  try {
    const crudo = JSON.parse(readFileSync(ruta, "utf-8")) as Record<string, string>;
    return Object.entries(crudo).map(([de, a]) => ({ de, a }));
  } catch {
    return [];
  }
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
