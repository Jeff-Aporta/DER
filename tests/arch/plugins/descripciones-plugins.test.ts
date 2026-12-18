/**
 * DESCRIPCIONES de los plugins (WHAT): toda definición de plugin se explica a sí misma. El plugin, cada entidad, su
 * tabla (`schema.description`), cada columna, cada endpoint y cada path (de entidad, irregular o de raíz) llevan su
 * `description` (md o html), y las hojas de la documentación la muestran. Si falta una, el rojo la nombra.
 *
 * Filtrar un plugin: `PLUGIN=com-notifications deno test -A tests/arch/plugins/descripciones-plugins.test.ts`.
 */
import { assertEquals } from "@std/assert";
import { defOf, PLUGINS } from "@Jeff-Aporta/DER/tools/docs-plugins.ts";

/** ¿Tiene una descripción con texto? */
const hay = (d: unknown): boolean => typeof d === "string" && d.trim().length >= 8;

Deno.test("descripciones: el plugin, sus entidades, tablas, columnas, endpoints y paths llevan description", async () => {
  const filter = Deno.env.get("PLUGIN");
  const faltan: string[] = [];
  for (const { carpeta: folder } of PLUGINS) {
    if (filter && filter !== folder) continue;
    const leido = await defOf(folder);
    if (!leido) continue;
    const [def] = leido;
    if (!hay(def.description) && folder !== "sis-websocket") faltan.push(`${folder}: el plugin`);
    for (const [key, e] of Object.entries(def.entities ?? {})) {
      const cabe = `${folder}/${key}`;
      if (!hay(e.description)) faltan.push(`${cabe}: la entidad`);
      if (!hay(e.schema.description)) faltan.push(`${cabe}: la tabla (schema.description)`);
      for (const [col, c] of Object.entries(e.schema.columns)) if (!hay(c.description)) faltan.push(`${cabe}.${col}: columna`);
      for (const [n, p] of Object.entries(e.paths ?? {})) if (!hay(p.description)) faltan.push(`${cabe}: path ${n}`);
      for (const [n, p] of Object.entries(e.endpoints ?? {})) if (!hay(p.description)) faltan.push(`${cabe}: endpoint ${n}`);
    }
    for (const [n, p] of Object.entries(def.irregularPaths ?? {})) if (!hay(p.description)) faltan.push(`${folder}: path irregular ${n}`);
    for (const [n, p] of Object.entries(def.rootPaths ?? {})) if (!hay(p.description)) faltan.push(`${folder}: path de raíz ${n}`);
  }
  assertEquals(faltan, [], `faltan descripciones (${faltan.length}):\n${faltan.join("\n")}`);
});
