/**
 * alias-comodines.test.ts — la GRAMÁTICA de los comodines (`@ # $ %`): cómo se expanden y qué falla al cargar.
 *
 * El QUÉ:
 *   C1 `@<clave>#<attr>` se expande al atributo RESUELTO de la entidad (`@usuarios#plural` → `embeddings/s/usuarios`);
 *   C2 `$<clave>` se expande al `path` RESUELTO del path irregular (`$roles` → `permisos/s/roles`);
 *   C3 `%<clave>` se expande al valor RESUELTO del alias (`%rol` → `permisos/s/roles/{irol}`);
 *   C4 una entidad citada SIN SELECTOR falla al cargar (con plugin, ruta y token en el mensaje);
 *   C5 un selector desconocido falla al cargar;
 *   C6 HERMÉTICO: la entidad (y el alias) de otro plugin no existen en éste;
 *   C7 una colisión (la clave de una entidad igual a un alias, o a un token reservado) falla al cargar;
 *   C8 un ciclo de comodines falla al cargar (`$a` → `$b` → `$a`);
 *   C9 el piloto (dat-embeddings) resuelve EXACTAMENTE las mismas URLs que antes.
 *   C10 el barrido de 01-system (sis-apps) resuelve EXACTAMENTE las mismas URLs que antes.
 */
import { assert, assertEquals, assertThrows } from "@std/assert";
import { pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { scopeOf, resolvesEntity, resolvesPaths } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { resolvesTokens } from "@Jeff-Aporta/DER/src/02-controllers/fns/wildcards.ts";
import { appsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-apps/index.ts";
import { embeddings } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-embeddings/index.ts";

/** Un plugin de prueba con una entidad, un path irregular y un alias. */
function pluginOfPrueba(name: string): PluginDef {
  return {
    name: name,
    singular: name,
    plural: name,
    alias: { rol: `@usuarios#plural/{irol}` },
    entities: {
      usuarios: {
        name: `@name.usuario`,
        singular: `@singular/usuario`,
        plural: `@plural/usuarios`,
        table: `prueba_${name}`,
        exposed: false,
        administrable: false,
        schema: { columns: { id: { type: "string", pk } } },
      },
    },
    irregularPaths: {
      roles: { method: "GET", path: "@usuarios#plural" },
      detalle: { method: "GET", path: "$roles" },
    },
  };
}

Deno.test("C1 `@<clave>#<attr>` se expande al atributo RESUELTO de la entidad", () => {
  const scope = scopeOf(pluginOfPrueba("pruebacomodines"));
  assertEquals(resolvesTokens(scope, "@usuarios#plural"), "pruebacomodines/usuarios");
  assertEquals(resolvesTokens(scope, "@usuarios#singular"), "pruebacomodines/usuario");
  assertEquals(resolvesTokens(scope, "@usuarios#name"), "pruebacomodines.usuario");
  assertEquals(resolvesTokens(scope, "@usuarios#plural/perfil"), "pruebacomodines/usuarios/perfil");
});

Deno.test("C2 `$<clave>` se expande al `path` RESUELTO del path irregular", () => {
  const scope = scopeOf(pluginOfPrueba("pruebacomodines2"));
  assertEquals(resolvesTokens(scope, "$roles"), "pruebacomodines2/usuarios");
  assertEquals(resolvesTokens(scope, "$detalle"), "pruebacomodines2/usuarios");
});

Deno.test("C3 `%<clave>` se expande al valor RESUELTO del alias", () => {
  const scope = scopeOf(pluginOfPrueba("pruebacomodines3"));
  assertEquals(resolvesTokens(scope, "%rol"), "pruebacomodines3/usuarios/{irol}");
  assertEquals(resolvesTokens(scope, "%rol/matriz"), "pruebacomodines3/usuarios/{irol}/matriz");
});

Deno.test("C4 una entidad citada SIN SELECTOR falla al cargar (y el mensaje dice plugin, ruta y token)", () => {
  const withoutSelector: PluginDef = {
    name: "pruebasinselector",
    singular: "pruebasinselector",
    plural: "pruebasinselector",
    entities: {
      usuarios: {
        name: "@name.usuario",
        singular: "@singular/usuario",
        plural: "@plural/usuarios",
        table: "prueba_sinselector",
        exposed: false,
        administrable: false,
        schema: { columns: { id: { type: "string", pk } } },
      },
    },
    irregularPaths: { perfil: { method: "GET", path: "@usuarios/perfil" } },
  };
  const error = assertThrows(() => createClient(withoutSelector, { baseUrl: "/api" }), Error);
  assert(error.message.includes("pruebasinselector"), "el error no nombra el plugin");
  assert(error.message.includes("irregularPaths"), "el error no nombra la ruta");
  assert(error.message.includes("@usuarios"), "el error no nombra el token");
  assert(error.message.includes("#singular"), "el error no dice el selector que falta");
});

Deno.test("C5 un selector desconocido falla al cargar", () => {
  const selectorMalo: PluginDef = {
    name: "pruebaselectormalo",
    singular: "pruebaselectormalo",
    plural: "pruebaselectormalo",
    entities: {
      usuarios: {
        name: "@name.usuario",
        singular: "@singular/usuario",
        plural: "@plural/usuarios",
        table: "prueba_selectormalo",
        exposed: false,
        administrable: false,
        schema: { columns: { id: { type: "string", pk } } },
      },
    },
    irregularPaths: { perfil: { method: "GET", path: "@usuarios#otro" } },
  };
  const error = assertThrows(() => createClient(selectorMalo, { baseUrl: "/api" }), Error);
  assert(error.message.includes("pruebaselectormalo"), "el error no nombra el plugin");
  assert(error.message.includes("#otro"), "el error no nombra el selector");
});

Deno.test("C6 HERMÉTICO: la entidad y el alias de otro plugin no existen en éste", () => {
  const other = pluginOfPrueba("pruebaotroplugin");
  const scope = scopeOf(other);
  assertThrows(() => resolvesTokens(scope, "@ajenos#plural"), Error, "pruebaotroplugin");
  assertThrows(() => resolvesTokens(scope, "%ajeno"), Error, "pruebaotroplugin");
});

Deno.test("C7 una colisión (la clave de una entidad igual a un alias, o a un token reservado) falla al cargar", () => {
  const colision: PluginDef = {
    name: "pruebacolision",
    singular: "pruebacolision",
    plural: "pruebacolision",
    alias: { usuarios: "@plural/usuarios" },
    entities: {
      usuarios: {
        name: "@name.usuario",
        singular: "@singular/usuario",
        plural: "@plural/usuarios",
        table: "prueba_colision",
        exposed: false,
        administrable: false,
        schema: { columns: { id: { type: "string", pk } } },
      },
    },
  };
  assertThrows(() => createClient(colision, { baseUrl: "/api" }), Error, "pruebacolision");
  const reservada: PluginDef = {
    name: "pruebareservada",
    singular: "pruebareservada",
    plural: "pruebareservada",
    entities: {
      plural: {
        name: "@name.cosa",
        singular: "@singular/cosa",
        plural: "@plural/cosas",
        table: "prueba_reservada",
        exposed: false,
        administrable: false,
        schema: { columns: { id: { type: "string", pk } } },
      },
    },
  };
  assertThrows(() => createClient(reservada, { baseUrl: "/api" }), Error, "pruebareservada");
});

Deno.test("C8 un ciclo de comodines falla al cargar", () => {
  const ciclo: PluginDef = {
    name: "pruebaciclicomodines",
    singular: "pruebaciclicomodines",
    plural: "pruebaciclicomodines",
    irregularPaths: {
      uno: { method: "GET", path: "$dos" },
      dos: { method: "GET", path: "$uno" },
    },
  };
  const error = assertThrows(() => createClient(ciclo, { baseUrl: "/api" }), Error);
  assert(error.message.includes("ciclo"), "el error no dice que hay un ciclo");
  const cicloEntity: PluginDef = {
    name: "pruebacicloentidad",
    singular: "pruebacicloentidad",
    plural: "pruebacicloentidad",
    entities: {
      uno: {
        name: "@name.uno",
        singular: "@singular/uno",
        plural: "@dos#plural",
        table: "prueba_cicloentidad",
        exposed: false,
        administrable: false,
        schema: { columns: { id: { type: "string", pk } } },
      },
      dos: {
        name: "@name.dos",
        singular: "@singular/dos",
        plural: "@uno#plural",
        table: "prueba_cicloentidad2",
        exposed: false,
        administrable: false,
        schema: { columns: { id: { type: "string", pk } } },
      },
    },
  };
  assertThrows(() => createClient(cicloEntity, { baseUrl: "/api" }), Error, "ciclo");
});

Deno.test("C9 el piloto (dat-embeddings): las rutas que cuelgan de la entidad usan su alias y las URLs no cambian", () => {
  const scope = scopeOf(embeddings);
  const routes = resolvesPaths(embeddings.irregularPaths, scope)!;
  const esperadas: Record<string, string> = {
    embeber: "embeddings/s/embeber",
    buscar: "embeddings/s/buscar",
    estadisticas: "embeddings/s/estadisticas",
    purgar: "embeddings/s/purgar",
    reglas: "embeddings/s/reglas",
    alimentar: "embeddings/s/alimentar",
    perfil: "embeddings/s/usuarios/perfil",
    similares: "embeddings/s/usuarios/similares",
  };
  for (const [name, route] of Object.entries(esperadas)) {
    assertEquals(routes[name]?.path, route, `la ruta "${name}" cambió`);
  }
  // la entidad "usuarios" se cita con su alias y su selector
  const entity = resolvesEntity(embeddings.entities!["usuarios"]!, scope);
  assertEquals(entity.plural, "embeddings/s/usuarios");
  assertEquals(entity.singular, "embeddings/usuario");
});

Deno.test("C10 el barrido de 01-system (sis-apps): las rutas que cuelgan de la entidad usan su alias y las URLs no cambian", () => {
  const scope = scopeOf(appsPlugin);
  const routes = resolvesPaths(appsPlugin.irregularPaths, scope)!;
  const esperadas: Record<string, string> = {
    publica: "apps/{iapp}/publica",
    listarApps: "apps",
    crearApp: "apps",
    cambiarApp: "apps/{iapp}",
    cambiarAppCuerpo: "apps",
  };
  for (const [name, route] of Object.entries(esperadas)) {
    assertEquals(routes[name]?.path, route, `la ruta "${name}" cambió`);
  }
  // la entidad "apps" se cita con su alias y su selector
  const entity = resolvesEntity(appsPlugin.entities!["apps"]!, scope);
  assertEquals(entity.plural, "apps");
  assertEquals(entity.singular, "app");
  assertEquals(resolvesTokens(scope, "@apps#plural/{iapp}/publica"), "apps/{iapp}/publica");
});
