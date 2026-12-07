/**
 * Guardian BLOQUEANTE de `undefined-opcional`: en TODO el repo (src, tests, tools y labs) ninguna prop
 * opcional declara `| undefined`.
 *
 * Una prop opcional `campo?: Tipo` ya significa "puede no venir"; el `| undefined` sobra y además permite
 * asignar `undefined` explícito. El detector `undefined-opcional` (tools/auditar-der/) es el que informa;
 * esta prueba es la que BLOQUEA: si aparece un `?: Tipo | undefined`, el gate se pone en rojo.
 *
 * El codemod que lo arregla es `tools/codemod-undefined-opcional.mjs` (`--aplicar`).
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../tools/auditar-der/detector-undefined-opcional.mjs";
import { escanearRepo } from "../../tools/auditar-der/lib.mjs";

const ROOT = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
/** Las carpetas donde no puede quedar un `?: Tipo | undefined`. */
const CARPETAS = ["src", "tests", "tools", "labs"];

Deno.test("undefined-opcional: ninguna prop opcional declara `| undefined` (bloqueante)", () => {
  const ctx = escanearRepo(ROOT, CARPETAS);
  const r = detectar(ctx);
  const lista = r.hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
  assertEquals(lista, [], `props opcionales con '| undefined' (arregla con el codemod):\n${lista.join("\n")}`);
});
