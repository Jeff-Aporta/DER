/**
 * Guardian BLOQUEANTE de `undefined-opcional`: en TODO el repo (src, tests, tools y labs) ninguna prop
 * opcional declara `| undefined`.
 *
 * Una prop opcional `campo?: Tipo` ya significa "puede no venir"; el `| undefined` sobra y además permite
 * asignar `undefined` explícito. El detector `undefined-opcional` (tools/audit-der/) es el que informa;
 * esta prueba es la que BLOQUEA: si aparece un `?: Tipo | undefined`, el gate se pone en rojo.
 *
 * El codemod que lo arregla es `tools/codemod-optional-undefined.mjs` (`--aplicar`).
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../../tools/audit-der/detectors/detector-optional-undefined.mjs";
import { escanearRepo } from "../../../tools/audit-der/lib.mjs";

const ROOT = new URL("../../..", import.meta.url).pathname.replace(/\/$/, "");
/** Las carpetas donde no puede quedar un `?: Tipo | undefined`. */
const FOLDERS = ["src", "tests", "tools", "labs"];

Deno.test("undefined-opcional: ninguna prop opcional declara `| undefined` (bloqueante)", () => {
  const ctx = escanearRepo(ROOT, FOLDERS);
  const r = detectar(ctx);
  const list = r.hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
  assertEquals(list, [], `props opcionales con '| undefined' (arregla con el codemod):\n${list.join("\n")}`);
});
