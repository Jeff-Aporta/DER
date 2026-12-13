/**
 * alias-rutas.test.ts — el ALIAS DE RUTA del JSON de un plugin: una ruta declara `alias` detrás de su `path` y las
 * demás rutas del MISMO plugin escriben su path como `%<alias>/…` (los alias se citan con `%`).
 *
 * El QUÉ:
 *   B1 una ruta declara su alias y las demás lo usan (`%<alias>/…`): la URL servida es la misma que si el prefijo se escribiera a mano;
 *   B2 el alias es HERMÉTICO: el de un plugin no existe en otro (y el motor lo dice al cargar);
 *   B3 un alias repetido en el plugin falla al cargar (y el error dice dónde está cada `alias:`);
 *   B4 un token que no existe falla al cargar;
 *   B5 un ciclo de alias falla al cargar;
 *   B6 el piloto (com-notificaciones): la campana se sirve en las MISMAS rutas que antes.
 */
import { assert, assertEquals, assertThrows } from "@std/assert";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { ambitoDe, resuelvePaths } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { createRouter } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { notificacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";
import { crearNotificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Un plugin de prueba: una ruta con su alias y otra que lo usa. */
function pluginConAlias(nombre: string): PluginDef {
  return {
    name: nombre,
    singular: nombre,
    plural: nombre,
    irregularPaths: {
      avisos: { method: "GET", path: `${nombre}/avisos`, alias: "avisos" },
      contador: { method: "GET", path: "%avisos/contador" },
      resumen: { method: "GET", path: "%avisos/resumen" },
    },
  };
}

/** Un `fetch` que anota las URLs pedidas y responde un JSON vacío. */
function fetchQueAnota(pedidas: string[]): typeof fetch {
  return ((url: RequestInfo | URL) => {
    pedidas.push(String(url));
    return Promise.resolve(new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
  }) as typeof fetch;
}

Deno.test("B1 una ruta declara su alias y las demás lo usan: la URL es la misma que a mano", async () => {
  const pedidas: string[] = [];
  const plugin = createClient(pluginConAlias("pruebacampana"), { baseUrl: "/api", fetch: fetchQueAnota(pedidas) });
  await plugin.call("contador");
  await plugin.call("resumen");
  assertEquals(pedidas, ["/api/pruebacampana/avisos/contador", "/api/pruebacampana/avisos/resumen"]);
});

Deno.test("B2 el alias es hermético: el de un plugin no existe en otro", () => {
  const conAlias = pluginConAlias("pruebahermetica");
  const sinAlias: PluginDef = {
    name: "pruebasinalias",
    singular: "pruebasinalias",
    plural: "pruebasinalias",
    irregularPaths: { contador: { method: "GET", path: "%avisos/contador" } },
  };
  assertEquals(resuelvePaths(conAlias.irregularPaths, ambitoDe(conAlias))!["contador"]!.path, "pruebahermetica/avisos/contador");
  assertThrows(() => createClient(sinAlias, { baseUrl: "/api" }), Error, "pruebasinalias");
});

Deno.test("B3 un alias repetido en el plugin falla al cargar (y el error dice dónde)", () => {
  const repetido: PluginDef = {
    name: "pruebarepetida",
    singular: "pruebarepetida",
    plural: "pruebarepetida",
    irregularPaths: {
      avisos: { method: "GET", path: "pruebarepetida/avisos", alias: "avisos" },
      otros: { method: "GET", path: "pruebarepetida/otros", alias: "avisos" },
    },
  };
  assertThrows(() => createClient(repetido, { baseUrl: "/api" }), Error, "pruebarepetida");
  assertThrows(() => createClient(repetido, { baseUrl: "/api" }), Error, "irregularPaths.avisos");
  assertThrows(() => createClient(repetido, { baseUrl: "/api" }), Error, "irregularPaths.otros");
});

Deno.test("B4 un token que no existe falla al cargar", () => {
  const inexistente: PluginDef = {
    name: "pruebAINexistente",
    singular: "pruebAINexistente",
    plural: "pruebAINexistente",
    irregularPaths: { contador: { method: "GET", path: "@noExiste/contador" } },
  };
  assertThrows(() => createClient(inexistente, { baseUrl: "/api" }), Error, "@noExiste");
});

Deno.test("B5 un ciclo de alias falla al cargar", () => {
  const ciclo: PluginDef = {
    name: "pruebaciclo",
    singular: "pruebaciclo",
    plural: "pruebaciclo",
    irregularPaths: {
      uno: { method: "GET", path: "%dos/x", alias: "uno" },
      dos: { method: "GET", path: "%uno/y", alias: "dos" },
    },
  };
  assertThrows(() => createClient(ciclo, { baseUrl: "/api" }), Error, "ciclo");
});

Deno.test("B6 el piloto (com-notificaciones): la campana se sirve en las mismas rutas", () => {
  const ambito = ambitoDe(notificacionesPlugin);
  const rutas = resuelvePaths(notificacionesPlugin.irregularPaths, ambito)!;
  const esperadas: Record<string, string> = {
    avisos: "notificaciones/avisos",
    contadorAvisos: "notificaciones/avisos/contador",
    resumenAvisos: "notificaciones/avisos/resumen",
    digestAvisos: "notificaciones/avisos/digest",
    leerAvisos: "notificaciones/avisos/leer",
    leerTodasAvisos: "notificaciones/avisos/leer-todas",
    marcarEstado: "notificaciones/avisos/estado",
    crearAviso: "notificaciones/avisos",
  };
  for (const [nombre, ruta] of Object.entries(esperadas)) {
    assertEquals(rutas[nombre]?.path, ruta, `la ruta "${nombre}" cambió`);
  }
  // la campana se cita con `$<clave>` (el path irregular que la declara) y sólo vale dentro del plugin
  assertEquals(rutas["contadorAvisos"]?.path, "notificaciones/avisos/contador");
  assert(ambito.irregulares["avisos"] !== undefined, "la ruta \"avisos\" no es un path irregular del plugin");
});

Deno.test("B7 el servidor sirve la campana en las rutas resueltas (el alias no cambia la URL)", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const notif = crearNotificaciones({ db });
  const router = createRouter([], { basePath: "/api", plugins: [notif] });
  registry.secure({
    extract: (req) => {
      const usuario = req.headers.get("x-usuario");
      return usuario ? { id: usuario, claims: { roles: [], grupos: [] } } : null;
    },
  });
  await router.seed();
  const r = await call(router, "GET", "notificaciones/avisos/contador", { headers: { "x-usuario": "ana" } });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  registry.secure(null);
  await db.destroy();
});
