/**
 * Vuelca las URLs RESUELTAS de todos los plugins del repo (la foto de sus rutas): la prueba de que un refactor de
 * los COMODINES no cambia ninguna URL servida.
 *
 *   deno task urls:volcar                    → escribe `tests/plugins/nucleo/urls-doradas.json`
 *   deno task urls:comprobar                 → compara con el fichero dorado (falla si cambia una URL)
 *   deno run -A tools/volcar-urls.ts <ruta-del-motor>  → con otro motor (para la línea base)
 *
 * El motor se importa por ruta (argumento): así la misma herramienta sirve para volcar la LÍNEA BASE (el motor
 * anterior, en su worktree) y para comprobar el árbol actual.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 */
import type { AmbitoAlias, IrregularPath, PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Lo que el motor de comodines tiene que saber para volcar las URLs. */
type Motor = {
  ambitoDe(def: PluginDef): AmbitoAlias;
  resuelveEntity(e: PluginEntity, ambito: AmbitoAlias, origen?: string): PluginEntity;
  resuelvePaths<T extends IrregularPath>(paths: Record<string, T> | undefined, ambito: AmbitoAlias, origen?: string): Record<string, T> | undefined;
};

/** Las rutas de un plugin (por origen): las irregulares, las de raíz, las de las entidades y sus endpoints. */
type RutasPlugin = Record<string, string>;

/** La foto de un plugin: su espacio de nombres, sus entidades y sus rutas resueltas. */
type FotoPlugin = { singular: string; plural: string; entidades: Record<string, { name?: string; singular?: string; plural?: string }>; rutas: RutasPlugin };

/** La foto de todos los plugins del repo (por nombre de plugin). */
type Foto = Record<string, FotoPlugin>;

/** El fichero dorado (las URLs de la línea base). */
export const DORADO = new URL("../tests/plugins/nucleo/urls-doradas.json", import.meta.url);

/** ¿Es el motor de comodines? */
function esMotor(valor: unknown): valor is Motor {
  if (!valor || typeof valor !== "object") return false;
  const v = valor as Record<string, unknown>;
  return typeof v["ambitoDe"] === "function" && typeof v["resuelveEntity"] === "function" && typeof v["resuelvePaths"] === "function";
}

/** El `PluginDef` que exporta un módulo de plugin (el JSON transversal). */
function defDelModulo(mod: Record<string, unknown>): PluginDef | null {
  for (const valor of Object.values(mod)) {
    if (!valor || typeof valor !== "object") continue;
    const v = valor as PluginDef;
    if (typeof v.name !== "string") continue;
    if (v.entities === undefined && v.irregularPaths === undefined && v.rootPaths === undefined) continue;
    return v;
  }
  return null;
}

/** Las carpetas de plugin del repo (las que tienen `index.ts`). */
async function carpetasDePlugin(): Promise<string[]> {
  const salida: string[] = [];
  for (const dominio of await Array.fromAsync(Deno.readDir(new URL("../src/03-plugins", import.meta.url)))) {
    if (!dominio.isDirectory) continue;
    for (const plugin of await Array.fromAsync(Deno.readDir(new URL(`../src/03-plugins/${dominio.name}`, import.meta.url)))) {
      if (!plugin.isDirectory) continue;
      const url = new URL(`../src/03-plugins/${dominio.name}/${plugin.name}/index.ts`, import.meta.url);
      try {
        await Deno.stat(url);
      } catch {
        continue;
      }
      salida.push(`${dominio.name}/${plugin.name}`);
    }
  }
  return salida.sort();
}

/** La foto de un plugin (sus rutas resueltas). */
function fotoDe(def: PluginDef, motor: Motor): FotoPlugin {
  const ambito = motor.ambitoDe(def);
  const entidades: FotoPlugin["entidades"] = {};
  for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
    const r = motor.resuelveEntity(entidad, ambito, `entities.${clave}`);
    const attrs: { name?: string; singular?: string; plural?: string } = {};
    if (r.name !== undefined) attrs.name = r.name;
    if (r.singular !== undefined) attrs.singular = r.singular;
    if (r.plural !== undefined) attrs.plural = r.plural;
    entidades[clave] = attrs;
  }
  const rutas: RutasPlugin = {};
  const irregulares = motor.resuelvePaths(def.irregularPaths, ambito) ?? {};
  for (const [clave, r] of Object.entries(irregulares)) rutas[`irregularPaths.${clave}`] = r.path;
  const deRaiz = motor.resuelvePaths(def.rootPaths, ambito) ?? {};
  for (const [clave, r] of Object.entries(deRaiz)) rutas[`rootPaths.${clave}`] = r.path;
  for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
    const r = motor.resuelveEntity(entidad, ambito, `entities.${clave}`);
    for (const [nombre, p] of Object.entries(r.paths ?? {})) rutas[`entities.${clave}.paths.${nombre}`] = p.path;
    for (const [nombre, ep] of Object.entries(r.endpoints ?? {})) {
      if (ep.path !== undefined) rutas[`entities.${clave}.endpoints.${nombre}`] = ep.path;
    }
  }
  return { singular: ambito.singular, plural: ambito.plural, entidades, rutas };
}

/** La foto de todos los plugins del repo. */
async function fotoDeRepo(motor: Motor): Promise<Foto> {
  const foto: Foto = {};
  for (const carpeta of await carpetasDePlugin()) {
    const mod = await import(new URL(`../src/03-plugins/${carpeta}/index.ts`, import.meta.url).href);
    const def = defDelModulo(mod as Record<string, unknown>);
    if (!def) continue;
    foto[def.name] = fotoDe(def, motor);
  }
  return foto;
}

/** El texto de la foto (JSON con las claves ordenadas: la comparación es estable). */
export function textoDe(foto: Foto): string {
  const ordena = (valor: unknown): unknown => {
    if (Array.isArray(valor)) return valor.map(ordena);
    if (valor && typeof valor === "object") {
      const salida: Record<string, unknown> = {};
      for (const clave of Object.keys(valor as Record<string, unknown>).sort()) salida[clave] = ordena((valor as Record<string, unknown>)[clave]);
      return salida;
    }
    return valor;
  };
  return `${JSON.stringify(ordena(foto), null, 2)}\n`;
}

/** La foto del repo con el motor que se le pase (el del árbol, por defecto). */
export async function fotoCon(motor: Motor): Promise<Foto> { return await fotoDeRepo(motor); }

/** El motor de comodines de una ruta (el del árbol, por defecto). */
export async function motorDe(ruta?: string): Promise<Motor> {
  const rutaMotor = ruta ?? "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
  const modulo: unknown = await import(rutaMotor);
  if (!esMotor(modulo)) throw new Error(`"${rutaMotor}" no es el motor de comodines`);
  return modulo;
}

if (import.meta.main) {
  const rutaMotor = Deno.args.find((a) => a.startsWith("@Jeff-Aporta/"));
  const motor = await motorDe(rutaMotor);
  const foto = await fotoDeRepo(motor);
  if (Deno.args.includes("--escribir")) {
    await Deno.writeTextFile(DORADO, textoDe(foto));
    console.log(`[urls] ${Object.keys(foto).length} plugins · escrito ${DORADO.pathname}`);
  } else {
    const dorado = await Deno.readTextFile(DORADO);
    const actual = textoDe(foto);
    if (dorado === actual) {
      console.log(`[urls] ${Object.keys(foto).length} plugins · las URLs son las mismas`);
    } else {
      const lineasD = dorado.split("\n");
      const lineasA = actual.split("\n");
      const cambios: string[] = [];
      for (let i = 0; i < Math.max(lineasD.length, lineasA.length); i++) {
        if (lineasD[i] !== lineasA[i]) cambios.push(`  línea ${i + 1}: antes ${JSON.stringify(lineasD[i])} · ahora ${JSON.stringify(lineasA[i])}`);
      }
      console.error(`[urls] las URLs CAMBIARON (${cambios.length} diferencias):\n${cambios.slice(0, 40).join("\n")}`);
      Deno.exit(1);
    }
  }
}
