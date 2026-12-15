/**
 * alias.test.ts — los alias `@` de los plugins: resolución local (hermética) y unicidad de singular/plural.
 *
 * El QUÉ:
 *   A1 los tokens `@name`, `@singular` y `@plural` se resuelven con el ámbito del propio plugin;
 *   A2 un alias con nombre (declarado en `alias`) se resuelve a su ruta, y el resultado es el MISMO texto que
 *      se escribió a mano (el alias no cambia la ruta servida);
 *   A3 los alias son HERMÉTICOS: dos plugins con el mismo nombre de alias resuelven el suyo, no el del otro;
 *   A4 registrar dos plugins que comparten singular (o plural) ABORTA, y el mismo plugin dos veces no;
 *   A5 todos los plugins del repo: el singular y el plural no llevan `_` ni `-`, y son únicos entre plugins.
 */
import { assert, assertEquals, assertThrows } from "@std/assert";
import { pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { ambitoDe, resuelveEntity } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { resuelveTokens } from "@Jeff-Aporta/DER/src/02-controllers/fns/comodines.ts";
import * as plugins from "@Jeff-Aporta/DER/src/03-plugins/client.ts";

/** Un plugin de prueba: una entidad mínima con su singular y su plural. */
function pluginDePrueba(nombre: string, singular: string, plural = singular, alias?: Record<string, string>): PluginDef {
  return {
    name: nombre,
    singular,
    plural,
    ...(alias === undefined ? {} : { alias }),
    entities: {
      cosas: {
        name: `@name.cos${nombre}`,
        singular: `@singular/cosa${nombre}`,
        plural: `@plural/cosas${nombre}`,
        table: `prueba_${nombre}`,
        exposed: false,
        administrable: false,
        schema: { columns: { id: { type: "string", pk } } },
      },
    },
  };
}

/** Los plugins del repo (los que exportan una `PluginDef`). */
function pluginsDelRepo(): PluginDef[] {
  const salida: PluginDef[] = [];
  for (const [clave, valor] of Object.entries(plugins as Record<string, unknown>)) {
    if (!clave.endsWith("Plugin") && clave !== "identity") continue;
    const def = valor as PluginDef;
    if (def && typeof def === "object" && typeof def.name === "string" && "entities" in def) salida.push(def);
  }
  return salida;
}

Deno.test("A1 los tokens @name, @singular y @plural se resuelven con el ámbito del plugin", () => {
  const def = pluginDePrueba("pruebaalias", "pruebas");
  const ambito = ambitoDe(def);
  assertEquals(ambito.name, "pruebaalias");
  assertEquals(ambito.singular, "pruebas");
  assertEquals(ambito.plural, "pruebas");
  assertEquals(resuelveTokens(ambito, "@name/cosas"), "pruebaalias/cosas");
  assertEquals(resuelveTokens(ambito, "@singular/cosa"), "pruebas/cosa");
  assertEquals(resuelveTokens(ambito, "@plural/cosas"), "pruebas/cosas");
  const entidad = resuelveEntity(def.entities!["cosas"]!, ambito);
  assertEquals(entidad.name, "pruebaalias.cospruebaalias");
  assertEquals(entidad.singular, "pruebas/cosapruebaalias");
  assertEquals(entidad.plural, "pruebas/cosaspruebaalias");
});

Deno.test("A2 un alias con nombre resuelve a su ruta (y no cambia la ruta escrita a mano)", () => {
  const def = pluginDePrueba("pruebarol", "pruebaroles", "pruebaroles", { rol: "@plural/roles/{irol}" });
  const ambito = ambitoDe(def);
  assertEquals(resuelveTokens(ambito, "%rol"), "pruebaroles/roles/{irol}");
  assertEquals(resuelveTokens(ambito, "%rol/matriz"), "pruebaroles/roles/{irol}/matriz");
});

Deno.test("A3 los alias son herméticos: cada plugin resuelve los suyos", () => {
  const a = pluginDePrueba("pruebauno", "pruebasuno", "pruebasuno", { rol: "@plural/roles/{irol}" });
  const b = pluginDePrueba("pruebados", "pruebasdos", "pruebasdos", { rol: "@plural/roles/{otro}" });
  assertEquals(resuelveTokens(ambitoDe(a), "%rol"), "pruebasuno/roles/{irol}");
  assertEquals(resuelveTokens(ambitoDe(b), "%rol"), "pruebasdos/roles/{otro}");
  // el alias de un plugin NO existe en el otro: lo dice el error, con el nombre del plugin
  assertThrows(() => resuelveTokens(ambitoDe(a), "%otroAlias"), Error, "pruebauno");
});

Deno.test("A4 dos plugins con el mismo singular abortan al registrarse", () => {
  const a = pluginDePrueba("pruebacompartea", "pruebacomparte", "pruebacomparte/s");
  const b = pluginDePrueba("pruebacomparteb", "pruebacomparte", "pruebacomparte/s");
  createClient(a, { baseUrl: "/api" });
  assertThrows(() => createClient(b, { baseUrl: "/api" }), Error, "comparten la ruta");
  // el MISMO plugin dos veces no aborta (el client y el server del mismo plugin conviven)
  createClient(a, { baseUrl: "/api" });
});

Deno.test("A5 los plugins del repo: singular y plural sin `_` ni `-`, y únicos entre plugins", () => {
  const vistos = new Map<string, string>();
  for (const def of pluginsDelRepo()) {
    const ambito = ambitoDe(def);
    const rutas = [ambito.singular, ambito.plural];
    for (const ent of Object.values(def.entities ?? {})) {
      const r = resuelveEntity(ent, ambito);
      if (r.singular) rutas.push(r.singular);
      if (r.plural) rutas.push(r.plural);
    }
    for (const ruta of rutas) {
      for (const seg of ruta.split("/")) assert(!/[_-]/.test(seg), `"${ruta}" (${def.name}) lleva "_" o "-"`);
      const previa = vistos.get(ruta);
      if (previa) assert(previa === def.name, `la ruta "${ruta}" la usan "${previa}" y "${def.name}"`);
      else vistos.set(ruta, def.name);
    }
  }
});
