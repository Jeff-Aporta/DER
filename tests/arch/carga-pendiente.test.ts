/**
 * carga-pendiente.test.ts — QUÉ garantiza: una medida de tiempo solo queda pendiente con el equipo muy cargado; con carga
 * normal se exige.
 */
import { assert, assertEquals } from "@std/assert";
import { cpuLoad, HIGH_LOAD, pendingByLoad } from "@Jeff-Aporta/DER/tests/_load.ts";

Deno.test("carga: con el equipo libre la medida se exige; muy cargado queda PENDIENTE y dice cuánto", async () => {
  assertEquals(pendingByLoad(0), "");
  assertEquals(pendingByLoad(HIGH_LOAD - 0.01), "");
  assertEquals(pendingByLoad(0.92), " — PENDIENTE: equipo cargado al 92 %");
  const load = await cpuLoad(50);
  assert(load >= 0 && load <= 1, `carga fuera de rango: ${load}`);
});
