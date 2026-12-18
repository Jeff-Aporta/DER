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
import { pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { scopeOf, resolvesEntity } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { resolvesTokens } from "@Jeff-Aporta/DER/src/02-controllers/fns/wildcards.ts";
import * as rootdshagentesjobworktreesidiomadersrc03pluginsclient from "@Jeff-Aporta/DER/src/03-plugins/client.ts";

/** Un plugin de prueba: una entidad mínima con su singular y su plural. */
function pluginOfPrueba(name: string, singular: string, plural = singular, alias?: Record<string, string>): PluginDef {
  return {
    name: name,
    singular,
    plural,
    ...(alias === undefined ? {} : { alias }),
    entities: {
      cosas: {
        name: `@name.cos${name}`,
        singular: `@singular/cosa${name}`,
        plural: `@plural/cosas${name}`,
        table: `prueba_${name}`,
        exposed: false,
        administrable: false,
        schema: { columns: { id: { type: "string", pk } } },
      },
    },
  };
}

/** Los plugins del repo (los que exportan una `PluginDef`). */
function pluginsOfRepo(): PluginDef[] {
  const salida: PluginDef[] = [];
  for (const [key, value] of Object.entries(rootdshagentesjobworktreesidiomadersrc03pluginsclient as Record<string, unknown>)) {
    if (!key.endsWith("Plugin") && key !== "identity") continue;
    const def = value as PluginDef;
    if (def && typeof def === "object" && typeof def.name === "string" && "entities" in def) salida.push(def);
  }
  return salida;
}

Deno.test("A1 los tokens @name, @singular y @plural se resuelven con el ámbito del plugin", () => {
  const def = pluginOfPrueba("pruebaalias", "pruebas");
  const scope = scopeOf(def);
  assertEquals(scope.name, "pruebaalias");
  assertEquals(scope.singular, "pruebas");
  assertEquals(scope.plural, "pruebas");
  assertEquals(resolvesTokens(scope, "@name/cosas"), "pruebaalias/cosas");
  assertEquals(resolvesTokens(scope, "@singular/cosa"), "pruebas/cosa");
  assertEquals(resolvesTokens(scope, "@plural/cosas"), "pruebas/cosas");
  const entity = resolvesEntity(def.entities!["cosas"]!, scope);
  assertEquals(entity.name, "pruebaalias.cospruebaalias");
  assertEquals(entity.singular, "pruebas/cosapruebaalias");
  assertEquals(entity.plural, "pruebas/cosaspruebaalias");
});

Deno.test("A2 un alias con nombre resuelve a su ruta (y no cambia la ruta escrita a mano)", () => {
  const def = pluginOfPrueba("pruebarol", "pruebaroles", "pruebaroles", { rol: "@plural/roles/{irol}" });
  const scope = scopeOf(def);
  assertEquals(resolvesTokens(scope, "%rol"), "pruebaroles/roles/{irol}");
  assertEquals(resolvesTokens(scope, "%rol/matriz"), "pruebaroles/roles/{irol}/matriz");
});

Deno.test("A3 los alias son herméticos: cada plugin resuelve los suyos", () => {
  const a = pluginOfPrueba("pruebauno", "pruebasuno", "pruebasuno", { rol: "@plural/roles/{irol}" });
  const b = pluginOfPrueba("pruebados", "pruebasdos", "pruebasdos", { rol: "@plural/roles/{otro}" });
  assertEquals(resolvesTokens(scopeOf(a), "%rol"), "pruebasuno/roles/{irol}");
  assertEquals(resolvesTokens(scopeOf(b), "%rol"), "pruebasdos/roles/{otro}");
  // el alias de un plugin NO existe en el otro: lo dice el error, con el nombre del plugin
  assertThrows(() => resolvesTokens(scopeOf(a), "%otroAlias"), Error, "pruebauno");
});

Deno.test("A4 dos plugins con el mismo singular abortan al registrarse", () => {
  const a = pluginOfPrueba("pruebacompartea", "pruebacomparte", "pruebacomparte/s");
  const b = pluginOfPrueba("pruebacomparteb", "pruebacomparte", "pruebacomparte/s");
  createClient(a, { baseUrl: "/api" });
  assertThrows(() => createClient(b, { baseUrl: "/api" }), Error, "comparten la ruta");
  // el MISMO plugin dos veces no aborta (el client y el server del mismo plugin conviven)
  createClient(a, { baseUrl: "/api" });
});

Deno.test("A5 los plugins del repo: singular y plural sin `_` ni `-`, y únicos entre plugins", () => {
  const vistos = new Map<string, string>();
  for (const def of pluginsOfRepo()) {
    const scope = scopeOf(def);
    const routes = [scope.singular, scope.plural];
    for (const ent of Object.values(def.entities ?? {})) {
      const r = resolvesEntity(ent, scope);
      if (r.singular) routes.push(r.singular);
      if (r.plural) routes.push(r.plural);
    }
    for (const route of routes) {
      for (const seg of route.split("/")) assert(!/[_-]/.test(seg), `"${route}" (${def.name}) lleva "_" o "-"`);
      const previa = vistos.get(route);
      if (previa) assert(previa === def.name, `la ruta "${route}" la usan "${previa}" y "${def.name}"`);
      else vistos.set(route, def.name);
    }
  }
});
