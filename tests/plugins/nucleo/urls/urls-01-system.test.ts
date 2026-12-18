/**
 * urls-01-system.test.ts — las URLs RESUELTAS de los plugins del dominio 01-system NO cambian con el refactor de
 * los COMODINES.
 *
 * Compara plugin a plugin (los de `src/03-plugins/01-system/`) contra la foto dorada de la LÍNEA BASE
 * (`tests/plugins/urls-doradas.json`): es la prueba de que el barrido del dominio sólo compacta el MAPPING (la URL
 * servida es la misma, byte a byte). La prueba global (`tests/plugins/nucleo/urls/urls.test.ts`) cubre todo el repo; ésta es la
 * del dominio, y tarda menos.
 */
import { assert, assertEquals } from "@std/assert";
import { DORADO, fotoCon, motorOf } from "../../../../tools/dump-urls.ts";

/** Los plugins del dominio 01-system (los que declaran un `PluginDef`: el websocket no tiene rutas HTTP). */
const DOMAIN = ["apps", "errores", "mcp", "vistas", "voz"];

Deno.test("urls-01-system: las rutas resueltas de los plugins del dominio son las de la línea base", async () => {
  const motor = await motorOf();
  const foto = await fotoCon(motor);
  const dorado = JSON.parse(await Deno.readTextFile(DORADO)) as Record<string, unknown>;
  for (const plugin of DOMAIN) {
    const fotoPlugin = foto[plugin];
    assert(fotoPlugin !== undefined, `el plugin "${plugin}" no está en la foto`);
    assertEquals(fotoPlugin, dorado[plugin], `las URLs resueltas del plugin "${plugin}" han cambiado`);
  }
});
