/**
 * urls-comunicacion.test.ts — las URLs RESUELTAS de los plugins del dominio COMUNICACIÓN no cambian con el refactor
 * de los COMODINES.
 *
 * Es la prueba de dominio que pide el encargo (comparar la tabla de rutas antes/después por plugin): la foto dorada
 * (`tests/plugins/urls-doradas.json`) es la LÍNEA BASE y aquí se compara plugin a plugin, sólo los del dominio.
 * El detector `alias-comodines` (bloqueante) es el que vigila que no quede ni un prefijo literal.
 */
import { assertEquals } from "@std/assert";
import { DORADO, fotoCon, motorDe } from "../../tools/volcar-urls.ts";

/** Los plugins del dominio COMUNICACIÓN (los que se comprueban aquí). */
const DOMINIO = ["atencion", "calificaciones", "mensajes", "notificaciones", "reacciones"];

Deno.test("urls-comunicacion: las rutas resueltas de los plugins de comunicación son las de la línea base", async () => {
  const motor = await motorDe();
  const actual: Record<string, Record<string, unknown>> = await fotoCon(motor);
  const dorado: Record<string, Record<string, unknown>> = JSON.parse(await Deno.readTextFile(DORADO));
  for (const nombre of DOMINIO) {
    assertEquals(actual[nombre], dorado[nombre], `las URLs del plugin "${nombre}" han cambiado`);
  }
});
