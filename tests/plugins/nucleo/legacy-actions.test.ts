/**
 * La doble lectura de las acciones (migración de idioma, 11-dic-2026): el loader acepta el nombre
 * VIEJO de una acción y el cliente lo expone con los dos nombres durante el periodo de gracia.
 */
import { assert, assertEquals } from "@std/assert";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { ACCIONES_LEGACY, findPath } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";

/** Un plugin de prueba: una acción con el nombre nuevo (el de la migración). */
const defPrueba: PluginDef = {
  name: "prueba",
  singular: "prueba",
  plural: "pruebas",
  irregularPaths: {
    createIntent: {
      method: "POST",
      path: "intentos",
      security: "public",
      returns: "json",
      action: {
        fn: function createIntent(this: { call: (name: string) => unknown }) {
          return this.call("createIntent");
        },
      },
    },
  },
};

Deno.test("acciones: el loader acepta el nombre viejo de la acción (doble lectura)", () => {
  const entities = new Map();
  const nuevo = findPath(defPrueba, "createIntent", entities);
  const viejo = findPath(defPrueba, "crearIntento", entities);
  assert(nuevo, "la acción nueva se encuentra");
  assert(viejo, "la acción vieja se encuentra (doble lectura)");
  assertEquals(viejo.path.path, nuevo.path.path);
});

Deno.test("acciones: el cliente expone el método con el nombre viejo y con el nuevo", () => {
  const plugin = createClient(defPrueba, { baseUrl: "http://t/api" });
  assertEquals(typeof plugin["createIntent"], "function");
  assertEquals(typeof plugin["crearIntento"], "function");
});

Deno.test("acciones: la tabla de nombres viejos cubre las claves migradas del plan", () => {
  assert(ACCIONES_LEGACY["subirArchivo"] !== undefined, "subirArchivo tiene nombre nuevo");
  assert(ACCIONES_LEGACY["abrirError"] !== undefined, "abrirError tiene nombre nuevo");
  assert(ACCIONES_LEGACY["crearIntento"] !== undefined, "crearIntento tiene nombre nuevo");
});
