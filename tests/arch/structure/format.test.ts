/**
 * Las REGLAS DE FORMATO del autor (11-dic-2026), las tres obligatorias, fallan solas:
 *
 *   1. una sentencia por línea (la más importante);
 *   2. un type por línea (el type no se reparte en varias líneas);
 *   3. `type` en vez de `interface`.
 *
 * El detector vive en el repo (`agents/scripts/check-format.mjs`): la regla se rompe donde
 * se escribe el código, así que el detector se queda aquí. Esta prueba barre TODO el repo
 * (src, tools, tests y labs) y falla si hay una sola violación.
 *
 * Fuente de las reglas: `ESTANDARES-FORMATO.md` (repo `dsh-agentes`).
 */
import { assertEquals } from "@std/assert";
import { analyzeRepo } from "../../../agents/scripts/check-format.mjs";

/** La raíz del repo (el detector barre el repo entero). */
const ROOT = new URL("../../..", import.meta.url).pathname;

Deno.test("formato: una sentencia por línea, un type por línea y type (nunca interface)", () => {
  const res = analyzeRepo(ROOT);
  const detail = res.violaciones.map((v) => `${v.archivo}:${v.linea} [${v.regla}] ${v.detalle}`);
  assertEquals(detail, [], `el repo rompe las reglas de formato:\n${detail.join("\n")}`);
});
