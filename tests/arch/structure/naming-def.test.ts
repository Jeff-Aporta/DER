/**
 * Guardián de la NOMENCLATURA de los plugins: el `name`, el `singular`, el `plural` y la `table` de un plugin (y de cada
 * una de sus entidades) se DEFINEN dentro de su propio JSON (el `client.ts` del plugin), como LITERALES.
 *
 * - Ningún `client.ts` de plugin usa un identificador importado para el nombre, el singular, el plural o la tabla.
 * - Ningún otro archivo de `src/` define una CONSTANTE con el nombre, el singular, el plural o la tabla de un plugin:
 *   quien los necesita los lee DEL DEF (`def.name`, `def.entities.<clave>.table`, `def.plural`, …).
 *
 * Fuera de este guardián (no son `PluginDef`): las tablas del motor del navegador (`__secuencias`, `__caducidad`,
 * `__meta`) y la de las migraciones del servidor (`sis_migracion_estado`).
 */
import { assert, assertEquals } from "@std/assert";
import { descubrirPlugins, read, listFiles, relativa, ROOT } from "../../../tools/audit-der/lib.mjs";
import { join } from "node:path";

/** Los plugins del repo (cada carpeta con un `index.ts`). */
const PLUGINS = descubrirPlugins(ROOT);

/** Los identificadores que delatan una constante de nomenclatura (`NOMBRE_APPS`, `TABLA_VOZ_APP`, …). */
const PATTERN_NAME = /^(NOMBRE|SINGULAR|PLURAL|TABLA|ESPACIO|ENTIDAD|AMBITO)_/;

/** El bloque del `PluginDef` de un `client.ts` (del `export const …: PluginDef = {` al `};` que lo cierra). */
function bloqueDef(text: string): string {
  const inicio = /export\s+const\s+[A-Za-z_$][\w$]*\s*:\s*PluginDef\s*=\s*\{/.exec(text);
  if (!inicio) return "";
  const end = text.indexOf("\n};", inicio.index);
  return text.slice(inicio.index, end === -1 ? text.length : end);
}

/** Los valores de la nomenclatura que el def declara como literales (el nombre, el singular, el plural y la tabla). */
function literalesOf(bloque: string): string[] {
  const salida: string[] = [];
  for (const m of bloque.matchAll(/^\s*(?:name|singular|plural|table):\s*["'`]([^"'`]*)["'`]/gm)) salida.push(m[1]!);
  return salida;
}

/** El nombre normalizado de un identificador (para compararlo con un valor). */
function normalize(text: string): string { return text.toLowerCase().replace(/[^a-z0-9]+/g, "_"); }

Deno.test("nomenclatura: el def de cada plugin declara su nombre, su singular, su plural y su tabla como literales", () => {
  assert(PLUGINS.length > 0, "no se encontró ningún plugin en src/03-plugins");
  let conDef = 0;
  for (const p of PLUGINS) {
    const bloque = bloqueDef(read(join(p.dir, "client.ts")));
    if (bloque === "") continue;
    conDef++;
    for (const m of bloque.matchAll(/^\s*(name|singular|plural|table):\s*([^\n]+)$/gm)) {
      const value = m[2]!.trim().replace(/,$/, "").trim();
      assert(/^["'`]/.test(value), `${p.rel}: el ${m[1]} del def es "${value}": la nomenclatura va como literal en el propio def`);
    }
  }
  assert(conDef > 0, "no se encontró ningún PluginDef en src/03-plugins");
});

Deno.test("nomenclatura: ninguna constante de src/ define el nombre, el singular, el plural o la tabla de un plugin", () => {
  const values = new Set<string>();
  for (const p of PLUGINS) {
    for (const v of literalesOf(bloqueDef(read(join(p.dir, "client.ts"))))) values.add(v);
  }
  assert(values.size > 0, "no se encontró ninguna nomenclatura declarada en los defs");
  const fichas: string[] = [];
  for (const f of listFiles(join(ROOT, "src"), [".ts"])) {
    const text = read(f);
    for (const m of text.matchAll(/(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*["'`]([^"'`]*)["'`]/g)) {
      const name = m[1]!;
      const value = m[2]!;
      if (!values.has(value)) continue;
      const ofDef = PATTERN_NAME.test(name) || normalize(name) === normalize(value);
      if (!ofDef) continue;
      fichas.push(`${relativa(ROOT, f)}: la constante '${name}' define "${value}" (la nomenclatura de un plugin vive en su propio def)`);
    }
  }
  assertEquals(fichas, [], "hay constantes con la nomenclatura de un plugin fuera de su def");
});
