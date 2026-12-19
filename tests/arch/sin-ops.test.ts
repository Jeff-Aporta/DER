/**
 * Guardian BLOQUEANTE de `ops`: las rutas ya NO declaran `ops`; declaran su `action` principal y, si la misma url tiene
 * otras formas, sus `variant` (con sus ajustes en `cfgVariants`).
 *
 * El detector (`agents/scripts/codemods/detectar-ops.ts`) comprueba además que la acción de cada ruta sea la de SU clave (si no, declara
 * su `nombre`: el nombre público no cambia) y que los `cfgVariants` hablen de las variantes declaradas.
 *
 * `node agents/scripts/codemods/detectar-ops.ts` lo corre suelto (mismo resultado).
 */
import { assertEquals } from "@std/assert";
import { detectarOps } from "../../agents/scripts/codemods/detectar-ops.ts";

/** Las carpetas donde no puede quedar un `ops:` de ruta. */
const CARPETAS = ["src", "agents", "docs", "tests"];

Deno.test("sin-ops: ninguna ruta declara `ops` (bloqueante)", () => {
  const problemas = detectarOps(CARPETAS);
  const lista = problemas.map((p) => `${p.fichero}:${p.linea} · ${p.detalle}`);
  assertEquals(lista, [], `rutas con \`ops\` o con la acción mal declarada:\n${lista.join("\n")}`);
});
