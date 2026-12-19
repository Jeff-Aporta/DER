/**
 * Las REGLAS DE FORMATO del autor (11-dic-2026), las tres obligatorias, fallan solas:
 *
 *   1. una sentencia por línea (la más importante);
 *   2. un type por línea (el type no se reparte en varias líneas);
 *   3. `type` en vez de `interface`.
 *
 * El detector vive en el repo (`agents/scripts/formato/check-formato.mjs`): la regla se rompe donde
 * se escribe el código, así que el detector se queda aquí. Esta prueba barre TODO el repo
 * (src, tools, tests y labs) y falla si hay una sola violación.
 *
 * Fuente de las reglas: `ESTANDARES-FORMATO.md` (repo `dsh-agentes`).
 */
import { assertEquals } from "@std/assert";
import { analizarRepo } from "../../agents/scripts/formato/check-formato.mjs";

/** La raíz del repo (el detector barre el repo entero). */
const RAIZ = new URL("../../", import.meta.url).pathname;

Deno.test("formato: una sentencia por línea, un type por línea y type (nunca interface)", () => {
  const res = analizarRepo(RAIZ);
  const detalle = res.violaciones.map((v) => `${v.archivo}:${v.linea} [${v.regla}] ${v.detalle}`);
  assertEquals(detalle, [], `el repo rompe las reglas de formato:\n${detalle.join("\n")}`);
});
