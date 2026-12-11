/**
 * Guardian BLOQUEANTE de `ops`: las rutas ya NO declaran `ops`; declaran su `action` principal y, si la misma url tiene
 * otras formas, sus `variant` (con sus ajustes en `cfgVariants`).
 *
 * El detector (`tools/detectar-ops.mjs`) comprueba además que la acción de cada ruta sea la de SU clave (si no, declara
 * su `nombre`: el nombre público no cambia) y que los `cfgVariants` hablen de las variantes declaradas.
 *
 * `node tools/detectar-ops.mjs` lo corre suelto (mismo resultado).
 */
import { assertEquals } from "@std/assert";
import { detectarOps } from "../../tools/detectar-ops.mjs";

/** Las carpetas donde no puede quedar un `ops:` de ruta. */
const CARPETAS = ["src", "agents", "docs", "tests", "labs"];

Deno.test("sin-ops: ninguna ruta declara `ops` (bloqueante)", () => {
  const problemas = detectarOps(CARPETAS);
  const lista = problemas.map((p) => `${p.fichero}:${p.linea} · ${p.detalle}`);
  assertEquals(lista, [], `rutas con \`ops\` o con la acción mal declarada:\n${lista.join("\n")}`);
});
