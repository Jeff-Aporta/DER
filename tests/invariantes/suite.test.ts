/**
 * Pruebas de la SUITE DE SALUD de DER (`agents/salud/der.json`): el contrato que el runner de consistencia del kit
 * ISWC consume (contexto `consistencia`).
 *
 * Lo que se comprueba (el QUÉ, no el CÓMO):
 *
 * - La suite declara UN caso por cada caso base del catálogo de invariantes de DER.
 * - Cada caso se comprueba con el INSPECTOR (el comando de la suite) y con su temporizador de reconfirmación
 *   (1 min y 2 min: el protocolo de detectar → reconfirmar → reconfirmar → reportar).
 * - La suite declara el ADMIN de destino (a quién se avisa cuando un caso se confirma) y el intervalo de la ronda.
 */
import { assert, assertEquals } from "@std/assert";
import { CASOS, adminDe } from "../../agents/scripts/auditoria/invariantes.ts";

/** La suite de DER (la que consume el runner de consistencia). */
const SUITE = JSON.parse(await Deno.readTextFile(new URL("../../agents/salud/der.json", import.meta.url))) as {
  app: string;
  api: string;
  admin: string;
  intervaloMin: number;
  checks: {
    caso: string;
    descripcion: string;
    tipo: string;
    comando: string;
    criterio: string;
    intervaloMin: number;
    timeoutMs: number;
    reconfirmacion: { cadaMin: number; holguraMin: number };
  }[];
};

Deno.test("suite de DER: declara un caso por cada caso base del catálogo", () => {
  const delCatalogo = CASOS.map((caso) => caso.caso).sort();
  const deLaSuite = SUITE.checks.map((check) => check.caso).sort();
  assertEquals(deLaSuite, delCatalogo);
  assertEquals(SUITE.checks.length, 10);
});

Deno.test("suite de DER: cada caso se comprueba con el inspector y con su reconfirmación de 1 min y 2 min", () => {
  for (const check of SUITE.checks) {
    assertEquals(check.tipo, "comando");
    assertEquals(check.comando, `deno run -A agents/scripts/auditoria/invariantes.ts --caso ${check.caso}`);
    assertEquals(check.intervaloMin, 30);
    assertEquals(check.timeoutMs, 60000);
    assertEquals(check.reconfirmacion.cadaMin, 1);
    assertEquals(check.reconfirmacion.holguraMin, 2);
    assert(check.descripcion.length > 0);
    assert(check.criterio.length > 0);
  }
});

Deno.test("suite de DER: el admin de destino está declarado (a quién se avisa)", () => {
  assert(SUITE.admin.length > 0);
  assertEquals(SUITE.app, "der");
  assertEquals(SUITE.api, "der");
  assertEquals(SUITE.intervaloMin, 30);
  assertEquals(adminDe("agents/salud/der.json"), SUITE.admin);
});

Deno.test("suite de DER: el inspector y la suite declaran el mismo catálogo", () => {
  for (const caso of CASOS) {
    const check = SUITE.checks.find((c) => c.caso === caso.caso);
    assert(check);
    assertEquals(check.comando.endsWith(caso.caso), true);
  }
});
