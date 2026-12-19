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
import { descubrirPlugins, leer, listarFicheros, relativa, RAIZ } from "../../agents/scripts/auditoria/lib.ts";
import { join } from "node:path";

/** Los plugins del repo (cada carpeta con un `index.ts`). */
const PLUGINS = descubrirPlugins(RAIZ);

/** Los identificadores que delatan una constante de nomenclatura (`NOMBRE_APPS`, `TABLA_VOZ_APP`, …). */
const PATRON_NOMBRE = /^(NOMBRE|SINGULAR|PLURAL|TABLA|ESPACIO|ENTIDAD|AMBITO)_/;

/** El bloque del `PluginDef` de un `client.ts` (del `export const …: PluginDef = {` al `};` que lo cierra). */
function bloqueDef(texto: string): string {
  const inicio = /export\s+const\s+[A-Za-z_$][\w$]*\s*:\s*PluginDef\s*=\s*\{/.exec(texto);
  if (!inicio) return "";
  const fin = texto.indexOf("\n};", inicio.index);
  return texto.slice(inicio.index, fin === -1 ? texto.length : fin);
}

/** Los valores de la nomenclatura que el def declara como literales (el nombre, el singular, el plural y la tabla). */
function literalesDe(bloque: string): string[] {
  const salida: string[] = [];
  for (const m of bloque.matchAll(/^\s*(?:name|singular|plural|table):\s*["'`]([^"'`]*)["'`]/gm)) salida.push(m[1]!);
  return salida;
}

/** El nombre normalizado de un identificador (para compararlo con un valor). */
function normaliza(texto: string): string { return texto.toLowerCase().replace(/[^a-z0-9]+/g, "_"); }

Deno.test("nomenclatura: el def de cada plugin declara su nombre, su singular, su plural y su tabla como literales", () => {
  assert(PLUGINS.length > 0, "no se encontró ningún plugin en src/03-plugins");
  let conDef = 0;
  for (const p of PLUGINS) {
    const bloque = bloqueDef(leer(join(p.dir, "client.ts")));
    if (bloque === "") continue;
    conDef++;
    for (const m of bloque.matchAll(/^\s*(name|singular|plural|table):\s*([^\n]+)$/gm)) {
      const valor = m[2]!.trim().replace(/,$/, "").trim();
      assert(/^["'`]/.test(valor), `${p.rel}: el ${m[1]} del def es "${valor}": la nomenclatura va como literal en el propio def`);
    }
  }
  assert(conDef > 0, "no se encontró ningún PluginDef en src/03-plugins");
});

Deno.test("nomenclatura: ninguna constante de src/ define el nombre, el singular, el plural o la tabla de un plugin", () => {
  const valores = new Set<string>();
  for (const p of PLUGINS) {
    for (const v of literalesDe(bloqueDef(leer(join(p.dir, "client.ts"))))) valores.add(v);
  }
  assert(valores.size > 0, "no se encontró ninguna nomenclatura declarada en los defs");
  const fichas: string[] = [];
  for (const f of listarFicheros(join(RAIZ, "src"), [".ts"])) {
    const texto = leer(f);
    for (const m of texto.matchAll(/(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*["'`]([^"'`]*)["'`]/g)) {
      const nombre = m[1]!;
      const valor = m[2]!;
      if (!valores.has(valor)) continue;
      const delDef = PATRON_NOMBRE.test(nombre) || normaliza(nombre) === normaliza(valor);
      if (!delDef) continue;
      fichas.push(`${relativa(RAIZ, f)}: la constante '${nombre}' define "${valor}" (la nomenclatura de un plugin vive en su propio def)`);
    }
  }
  assertEquals(fichas, [], "hay constantes con la nomenclatura de un plugin fuera de su def");
});
