/**
 * colisiones.test.ts — el GENERADOR de paths: el SINGULAR (las acciones sobre UNO) y el PLURAL (las acciones en LOTE)
 * no pueden vivir en el mismo espacio.
 *
 * El QUÉ:
 *   C1 el singular y el plural IGUALES abortan al cargar el plugin: el error dice el plugin, la entidad, las dos rutas
 *      en choque y la corrección sugerida (`plural: "<x>/s"`); nunca se corrige en silencio;
 *   C2 con el comodín "/s" declarado en el JSON del plugin, el plugin carga y las rutas de lote cuelgan de "<x>/s";
 *   C3 sin colisión el plural va SIN "/s" (el motor no lo añade por su cuenta).
 */
import { assert, assertEquals, assertThrows } from "@std/assert";
import { pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";

/** Un plugin de prueba: una entidad con su singular y su plural (del espacio de nombres del plugin). */
function pluginDePrueba(nombre: string, singular: string, plural: string): PluginDef {
  return {
    name: nombre,
    singular,
    plural,
    entities: {
      cosas: {
        name: `@name.cos${nombre}`,
        singular: "@singular/cosa",
        plural: "@plural/cosas",
        table: `prueba_${nombre}`,
        exposed: false,
        administrable: false,
        schema: { columns: { id: { type: "string", pk } } },
      },
    },
  };
}

Deno.test("C1 el singular y el plural iguales abortan al cargar el plugin (con la corrección sugerida)", () => {
  const def = pluginDePrueba("colision", "colision", "colision");
  const error = assertThrows(() => createClient(def, { baseUrl: "/api" }), Error);
  const mensaje = error.message;
  assert(mensaje.includes('"colision"'), `el error nombra el plugin: ${mensaje}`);
  assert(mensaje.includes('"cosas"'), `el error nombra la entidad: ${mensaje}`);
  assert(mensaje.includes("POST colision/cosa"), `el error dice la ruta de uno: ${mensaje}`);
  assert(mensaje.includes("GET colision/cosas"), `el error dice la ruta de lote: ${mensaje}`);
  assert(mensaje.includes('plural: "colision/s"'), `el error sugiere el comodín "/s": ${mensaje}`);
});

Deno.test("C2 el comodín /s del JSON del plugin resuelve: las rutas de lote cuelgan de <x>/s", () => {
  const def = pluginDePrueba("colision", "colision", "colision/s");
  const plugin = createClient(def, { baseUrl: "/api" });
  const entidad = plugin.controllers["cosas"]?.entity;
  assertEquals(entidad?.singularPath.join("/"), "colision/cosa");
  assertEquals(entidad?.pluralPath.join("/"), "colision/s/cosas");
});

Deno.test("C3 sin colisión el plural va sin /s (el motor no lo añade por su cuenta)", () => {
  const def = pluginDePrueba("sinc", "cosa", "cosas");
  const plugin = createClient(def, { baseUrl: "/api" });
  const entidad = plugin.controllers["cosas"]?.entity;
  assertEquals(entidad?.singularPath.join("/"), "cosa/cosa");
  assertEquals(entidad?.pluralPath.join("/"), "cosas/cosas");
});
