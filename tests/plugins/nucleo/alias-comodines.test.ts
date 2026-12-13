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
 *   C10 el barrido de 01-sistema (sis-apps) resuelve EXACTAMENTE las mismas URLs que antes.
 */
import { assert, assertEquals, assertThrows } from "@std/assert";
import { pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { ambitoDe, resuelveEntity, resuelvePaths } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { resuelveTokens } from "@Jeff-Aporta/DER/src/02-controllers/fns/comodines.ts";
import { appsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";
import { embeddings } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";

/** Un plugin de prueba con una entidad, un path irregular y un alias. */
function pluginDePrueba(nombre: string): PluginDef {
  return {
    name: nombre,
    singular: nombre,
    plural: nombre,
    alias: { rol: `@usuarios#plural/{irol}` },
    entities: {
      usuarios: {
        name: `@name.usuario`,
        singular: `@singular/usuario`,
        plural: `@plural/usuarios`,
        table: `prueba_${nombre}`,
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
  const ambito = ambitoDe(pluginDePrueba("pruebacomodines"));
  assertEquals(resuelveTokens(ambito, "@usuarios#plural"), "pruebacomodines/usuarios");
  assertEquals(resuelveTokens(ambito, "@usuarios#singular"), "pruebacomodines/usuario");
  assertEquals(resuelveTokens(ambito, "@usuarios#name"), "pruebacomodines.usuario");
  assertEquals(resuelveTokens(ambito, "@usuarios#plural/perfil"), "pruebacomodines/usuarios/perfil");
});

Deno.test("C2 `$<clave>` se expande al `path` RESUELTO del path irregular", () => {
  const ambito = ambitoDe(pluginDePrueba("pruebacomodines2"));
  assertEquals(resuelveTokens(ambito, "$roles"), "pruebacomodines2/usuarios");
  assertEquals(resuelveTokens(ambito, "$detalle"), "pruebacomodines2/usuarios");
});

Deno.test("C3 `%<clave>` se expande al valor RESUELTO del alias", () => {
  const ambito = ambitoDe(pluginDePrueba("pruebacomodines3"));
  assertEquals(resuelveTokens(ambito, "%rol"), "pruebacomodines3/usuarios/{irol}");
  assertEquals(resuelveTokens(ambito, "%rol/matriz"), "pruebacomodines3/usuarios/{irol}/matriz");
});

Deno.test("C4 una entidad citada SIN SELECTOR falla al cargar (y el mensaje dice plugin, ruta y token)", () => {
  const sinSelector: PluginDef = {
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
  const error = assertThrows(() => createClient(sinSelector, { baseUrl: "/api" }), Error);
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
  const otro = pluginDePrueba("pruebaotroplugin");
  const ambito = ambitoDe(otro);
  assertThrows(() => resuelveTokens(ambito, "@ajenos#plural"), Error, "pruebaotroplugin");
  assertThrows(() => resuelveTokens(ambito, "%ajeno"), Error, "pruebaotroplugin");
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
  const cicloEntidad: PluginDef = {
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
  assertThrows(() => createClient(cicloEntidad, { baseUrl: "/api" }), Error, "ciclo");
});

Deno.test("C9 el piloto (dat-embeddings): las rutas que cuelgan de la entidad usan su alias y las URLs no cambian", () => {
  const ambito = ambitoDe(embeddings);
  const rutas = resuelvePaths(embeddings.irregularPaths, ambito)!;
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
  for (const [nombre, ruta] of Object.entries(esperadas)) {
    assertEquals(rutas[nombre]?.path, ruta, `la ruta "${nombre}" cambió`);
  }
  // la entidad "usuarios" se cita con su alias y su selector
  const entidad = resuelveEntity(embeddings.entities!["usuarios"]!, ambito);
  assertEquals(entidad.plural, "embeddings/s/usuarios");
  assertEquals(entidad.singular, "embeddings/usuario");
});

Deno.test("C10 el barrido de 01-sistema (sis-apps): las rutas que cuelgan de la entidad usan su alias y las URLs no cambian", () => {
  const ambito = ambitoDe(appsPlugin);
  const rutas = resuelvePaths(appsPlugin.irregularPaths, ambito)!;
  const esperadas: Record<string, string> = {
    publica: "apps/{iapp}/publica",
    listarApps: "apps",
    crearApp: "apps",
    cambiarApp: "apps/{iapp}",
    cambiarAppCuerpo: "apps",
  };
  for (const [nombre, ruta] of Object.entries(esperadas)) {
    assertEquals(rutas[nombre]?.path, ruta, `la ruta "${nombre}" cambió`);
  }
  // la entidad "apps" se cita con su alias y su selector
  const entidad = resuelveEntity(appsPlugin.entities!["apps"]!, ambito);
  assertEquals(entidad.plural, "apps");
  assertEquals(entidad.singular, "app");
  assertEquals(resuelveTokens(ambito, "@apps#plural/{iapp}/publica"), "apps/{iapp}/publica");
});
