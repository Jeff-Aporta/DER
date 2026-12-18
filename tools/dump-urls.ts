/**
 * Vuelca las URLs RESUELTAS de todos los plugins del repo (la foto de sus rutas): la prueba de que un refactor de
 * los COMODINES no cambia ninguna URL servida.
 *
 *   deno task urls:dump                    → escribe `tests/plugins/nucleo/urls/urls-doradas.json`
 *   deno task urls:check                 → compara con el fichero dorado (falla si cambia una URL)
 *   deno run -A tools/dump-urls.ts <ruta-del-motor>  → con otro motor (para la línea base)
 *
 * El motor se importa por ruta (argumento): así la misma herramienta sirve para volcar la LÍNEA BASE (el motor
 * anterior, en su worktree) y para comprobar el árbol actual.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 */
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Foto, FotoPlugin, Motor, RoutesPlugin } from "./schemas.ts";

/** El fichero dorado (las URLs de la línea base). */
export const DORADO = new URL("../tests/plugins/nucleo/urls/urls-doradas.json", import.meta.url);

/** ¿Es el motor de comodines? */
function esMotor(value: unknown): value is Motor {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v["scopeOf"] === "function" && typeof v["resolvesEntity"] === "function" && typeof v["resolvesPaths"] === "function";
}

/** El `PluginDef` que exporta un módulo de plugin (el JSON transversal). */
function defOfModule(mod: Record<string, unknown>): PluginDef | null {
  for (const value of Object.values(mod)) {
    if (!value || typeof value !== "object") continue;
    const v = value as PluginDef;
    if (typeof v.name !== "string") continue;
    if (v.entities === undefined && v.irregularPaths === undefined && v.rootPaths === undefined) continue;
    return v;
  }
  return null;
}

/** Las carpetas de plugin del repo (las que tienen `index.ts`). */
async function foldersOfPlugin(): Promise<string[]> {
  const salida: string[] = [];
  for (const domain of await Array.fromAsync(Deno.readDir(new URL("../src/03-plugins", import.meta.url)))) {
    if (!domain.isDirectory) continue;
    for (const plugin of await Array.fromAsync(Deno.readDir(new URL(`../src/03-plugins/${domain.name}`, import.meta.url)))) {
      if (!plugin.isDirectory) continue;
      const url = new URL(`../src/03-plugins/${domain.name}/${plugin.name}/index.ts`, import.meta.url);
      try {
        await Deno.stat(url);
      } catch {
        continue;
      }
      salida.push(`${domain.name}/${plugin.name}`);
    }
  }
  return salida.sort();
}

/** La foto de un plugin (sus rutas resueltas). */
function fotoOf(def: PluginDef, motor: Motor): FotoPlugin {
  const scope = motor.scopeOf(def);
  const entities: FotoPlugin["entidades"] = {};
  for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
    const r = motor.resolvesEntity(entidad, scope, `entities.${clave}`);
    const attrs: { name?: string; singular?: string; plural?: string } = {};
    if (r.name !== undefined) attrs.name = r.name;
    if (r.singular !== undefined) attrs.singular = r.singular;
    if (r.plural !== undefined) attrs.plural = r.plural;
    entities[clave] = attrs;
  }
  const routes: RoutesPlugin = {};
  const irregulares = motor.resolvesPaths(def.irregularPaths, scope) ?? {};
  for (const [clave, r] of Object.entries(irregulares)) routes[`irregularPaths.${clave}`] = r.path;
  const ofRoot = motor.resolvesPaths(def.rootPaths, scope) ?? {};
  for (const [clave, r] of Object.entries(ofRoot)) routes[`rootPaths.${clave}`] = r.path;
  for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
    const r = motor.resolvesEntity(entidad, scope, `entities.${clave}`);
    for (const [nombre, p] of Object.entries(r.paths ?? {})) routes[`entities.${clave}.paths.${nombre}`] = p.path;
    for (const [nombre, ep] of Object.entries(r.endpoints ?? {})) {
      if (ep.path !== undefined) routes[`entities.${clave}.endpoints.${nombre}`] = ep.path;
    }
  }
  return { singular: scope.singular, plural: scope.plural, entidades: entities, rutas: routes };
}

/** La foto de todos los plugins del repo. */
async function fotoOfRepo(motor: Motor): Promise<Foto> {
  const foto: Foto = {};
  for (const folder of await foldersOfPlugin()) {
    const mod = await import(new URL(`../src/03-plugins/${folder}/index.ts`, import.meta.url).href);
    const def = defOfModule(mod as Record<string, unknown>);
    if (!def) continue;
    foto[def.name] = fotoOf(def, motor);
  }
  return foto;
}

/** El texto de la foto (JSON con las claves ordenadas: la comparación es estable). */
export function textOf(foto: Foto): string {
  const ordena = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(ordena);
    if (value && typeof value === "object") {
      const salida: Record<string, unknown> = {};
      for (const key of Object.keys(value as Record<string, unknown>).sort()) salida[key] = ordena((value as Record<string, unknown>)[key]);
      return salida;
    }
    return value;
  };
  return `${JSON.stringify(ordena(foto), null, 2)}\n`;
}

/** La foto del repo con el motor que se le pase (el del árbol, por defecto). */
export async function fotoCon(motor: Motor): Promise<Foto> { return await fotoOfRepo(motor); }

/** El motor de comodines de una ruta (el del árbol, por defecto). */
export async function motorOf(route?: string): Promise<Motor> {
  const rutaMotor = route ?? "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
  const module: unknown = await import(rutaMotor);
  if (!esMotor(module)) throw new Error(`"${rutaMotor}" no es el motor de comodines`);
  return module;
}

if (import.meta.main) {
  const rutaMotor = Deno.args.find((a) => a.startsWith("@Jeff-Aporta/"));
  const motor = await motorOf(rutaMotor);
  const foto = await fotoOfRepo(motor);
  if (Deno.args.includes("--escribir")) {
    await Deno.writeTextFile(DORADO, textOf(foto));
    console.log(`[urls] ${Object.keys(foto).length} plugins · escrito ${DORADO.pathname}`);
  } else {
    const dorado = await Deno.readTextFile(DORADO);
    const actual = textOf(foto);
    if (dorado === actual) {
      console.log(`[urls] ${Object.keys(foto).length} plugins · las URLs son las mismas`);
    } else {
      const linesD = dorado.split("\n");
      const linesA = actual.split("\n");
      const changes: string[] = [];
      for (let i = 0; i < Math.max(linesD.length, linesA.length); i++) {
        if (linesD[i] !== linesA[i]) changes.push(`  línea ${i + 1}: antes ${JSON.stringify(linesD[i])} · ahora ${JSON.stringify(linesA[i])}`);
      }
      console.error(`[urls] las URLs CAMBIARON (${changes.length} diferencias):\n${changes.slice(0, 40).join("\n")}`);
      Deno.exit(1);
    }
  }
}
