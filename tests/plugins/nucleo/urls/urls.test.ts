/**
 * urls.test.ts — las URLs RESUELTAS de todos los plugins del repo NO cambian con el refactor de los COMODINES.
 *
 * El fichero dorado (`urls-doradas.json`) es la foto de la LÍNEA BASE (la urls de cada plugin con el motor
 * anterior): se volca con `deno task urls:dump` y se compara aquí. Es la prueba de que los comodines sólo
 * compactan el MAPPING: la URL servida es la misma, byte a byte.
 */
import { assertEquals } from "@std/assert";
import { DORADO, fotoCon, motorOf, textOf } from "../../../../tools/dump-urls.ts";

Deno.test("urls: las rutas resueltas de todos los plugins son las de la línea base", async () => {
  const motor = await motorOf();
  const foto = await fotoCon(motor);
  const dorado = await Deno.readTextFile(DORADO);
  assertEquals(textOf(foto), dorado, "las URLs resueltas de algún plugin han cambiado");
});
