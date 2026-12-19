/**
 * Guardian BLOQUEANTE de `sql-crudo`: en los plugins NO hay SQL crudo (texto que se inyecta sin Kysely).
 *
 * En los plugins la consulta se arma con KYSELY: los identificadores van citados (`sql.id`, `sql.table`, `ref`) y
 * con el caso del motor, y los valores viajan como parámetros. Un `sql.raw("...")`, un SQL quemado en un texto o
 * una tabla pegada en el SQL rompen con el `IdentifierCase` (pg/msql) y son inyección si el nombre viene de la config.
 *
 * El detector `sql-crudo` (agents/scripts/auditoria/) es el que informa; esta prueba es la que BLOQUEA.
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../agents/scripts/auditoria/detector-sql-crudo.ts";
import { escanearRepo } from "../../agents/scripts/auditoria/lib.ts";

const ROOT = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");

Deno.test("sql-crudo: los plugins no tienen SQL crudo (bloqueante)", () => {
  const ctx = escanearRepo(ROOT, ["src"]);
  const r = detectar(ctx);
  const lista = r.hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
  assertEquals(lista, [], `SQL crudo en los plugins (arma la consulta con Kysely):\n${lista.join("\n")}`);
});
