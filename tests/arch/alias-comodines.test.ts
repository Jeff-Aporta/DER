/**
 * Guardian BLOQUEANTE de `alias-comodines`: en los plugins del repo ningún `path` repite, A MANO, un prefijo que
 * ya existe como COMODÍN (el del plugin, el de una entidad o el de un alias) y ningún path repite la URL de otro.
 *
 * La gramática (`@ # $ %`) está en `agents/specs/foundation/50-plugins.md`; el detector
 * (`agents/scripts/auditoria/detector-alias-comodines.ts`) es el que informa; esta prueba es la que BLOQUEA: si queda un
 * prefijo que se puede compactar, el gate se pone en rojo.
 *
 * Los comodines son OPCIONALES (un path literal y extenso sigue siendo válido): el detector señala lo que se puede
 * compactar SIN cambiar la URL servida (lo comprueba `tests/plugins/nucleo/urls.test.ts`).
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../agents/scripts/auditoria/detector-alias-comodines.ts";
import { cargarPlugins, escanearRepo } from "../../agents/scripts/auditoria/lib.ts";

const ROOT = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");

Deno.test("alias-comodines: ningún path repite un prefijo que hay como comodín (bloqueante)", async () => {
  const base = escanearRepo(ROOT, ["src"]);
  const ctx = { raiz: base.raiz, cargados: await cargarPlugins(base) };
  const r = detectar(ctx);
  const lista = r.hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
  assertEquals(lista, [], `prefijos que se pueden compactar con un comodín:\n${lista.join("\n")}`);
});
