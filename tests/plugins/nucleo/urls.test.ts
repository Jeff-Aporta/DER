/**
 * urls.test.ts — las URLs RESUELTAS de todos los plugins del repo NO cambian con el refactor de los COMODINES.
 *
 * El fichero dorado (`urls-doradas.json`) es la foto de la LÍNEA BASE (la urls de cada plugin con el motor
 * anterior): se volca con `deno task urls:volcar` y se compara aquí. Es la prueba de que los comodines sólo
 * compactan el MAPPING: la URL servida es la misma, byte a byte.
 */
import { assertEquals } from "@std/assert";
import { DORADO, fotoCon, motorDe, textoDe } from "../../../agents/scripts/datos/volcar-urls.ts";

Deno.test("urls: las rutas resueltas de todos los plugins son las de la línea base", async () => {
  const motor = await motorDe();
  const foto = await fotoCon(motor);
  const dorado = await Deno.readTextFile(DORADO);
  assertEquals(textoDe(foto), dorado, "las URLs resueltas de algún plugin han cambiado");
});
