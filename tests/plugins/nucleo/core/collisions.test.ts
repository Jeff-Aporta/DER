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
import { pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";

/** Un plugin de prueba: una entidad con su singular y su plural (del espacio de nombres del plugin). */
function pluginOfPrueba(name: string, singular: string, plural: string): PluginDef {
  return {
    name: name,
    singular,
    plural,
    entities: {
      cosas: {
        name: `@name.cos${name}`,
        singular: "@singular/cosa",
        plural: "@plural/cosas",
        table: `prueba_${name}`,
        exposed: false,
        administrable: false,
        schema: { columns: { id: { type: "string", pk } } },
      },
    },
  };
}

Deno.test("C1 el singular y el plural iguales abortan al cargar el plugin (con la corrección sugerida)", () => {
  const def = pluginOfPrueba("colision", "colision", "colision");
  const error = assertThrows(() => createClient(def, { baseUrl: "/api" }), Error);
  const message = error.message;
  assert(message.includes('"colision"'), `el error nombra el plugin: ${message}`);
  assert(message.includes('"cosas"'), `el error nombra la entidad: ${message}`);
  assert(message.includes("POST colision/cosa"), `el error dice la ruta de uno: ${message}`);
  assert(message.includes("GET colision/cosas"), `el error dice la ruta de lote: ${message}`);
  assert(message.includes('plural: "colision/s"'), `el error sugiere el comodín "/s": ${message}`);
});

Deno.test("C2 el comodín /s del JSON del plugin resuelve: las rutas de lote cuelgan de <x>/s", () => {
  const def = pluginOfPrueba("colision", "colision", "colision/s");
  const plugin = createClient(def, { baseUrl: "/api" });
  const entity = plugin.controllers["cosas"]?.entity;
  assertEquals(entity?.singularPath.join("/"), "colision/cosa");
  assertEquals(entity?.pluralPath.join("/"), "colision/s/cosas");
});

Deno.test("C3 sin colisión el plural va sin /s (el motor no lo añade por su cuenta)", () => {
  const def = pluginOfPrueba("sinc", "cosa", "cosas");
  const plugin = createClient(def, { baseUrl: "/api" });
  const entity = plugin.controllers["cosas"]?.entity;
  assertEquals(entity?.singularPath.join("/"), "cosa/cosa");
  assertEquals(entity?.pluralPath.join("/"), "cosas/cosas");
});
