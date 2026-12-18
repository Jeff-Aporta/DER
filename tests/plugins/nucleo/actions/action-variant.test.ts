/**
 * La `action` de una ruta (y sus `variant`): el nombre público en el cliente, la herencia del zod y el override por
 * variante. También el Zod de la ruta (`ZRuta`): la acción es obligatoria si la ruta declara operaciones y las claves de
 * `cfgVariants` son las de `variant`.
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { z } from "zod";
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { defineRoute, ZRoute } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";

/** Las peticiones que hizo el cliente (para ver el body que salió). */
function clientOf(def: PluginDef) {
  const requests: { url: string; body: unknown }[] = [];
  const fetchFn: typeof fetch = (input, init) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ url, body });
    return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }));
  };
  return { plugin: createClient(def, { baseUrl: "http://t/api", fetch: fetchFn }), peticiones: requests };
}

const ZCosa = z.object({ nombre: z.string().min(1) });
const ZBatch = z.object({ lote: z.array(z.string().min(1)).min(1) });

/** Un plugin de prueba: una ruta con acción, una variante que hereda el zod y otra que lo sobrescribe. */
const defPrueba: PluginDef = {
  name: "prueba",
  singular: "prueba",
  plural: "pruebas",
  irregularPaths: {
    cosas: {
      method: "POST",
      path: "cosas",
      security: "public",
      zod: ZCosa,
      returns: "json",
      action: {
        fn: function cosas(this: { call: (n: string, b?: unknown) => Promise<unknown> }, input: unknown): Promise<unknown> {
          return this.call("cosas", input);
        },
      },
      variant: {
        /** La misma url, pero en lote: su zod es el suyo. */
        porLote: function porBatch(this: { call: (n: string, b?: unknown) => Promise<unknown> }, input: unknown): Promise<unknown> {
          return this.call("cosas", input);
        },
        /** La misma url, sin cuerpo válido: hereda el zod de la ruta (y lo rechaza). */
        resumen: function summary(this: { call: (n: string, b?: unknown) => Promise<unknown> }): Promise<unknown> {
          return this.call("cosas", { nombre: "" });
        },
      },
      cfgVariants: {
        porLote: { zod: ZBatch },
      },
    },
  },
};

Deno.test("action: el cliente expone la acción con el nombre de la clave de la ruta y sus variantes con el suyo", () => {
  const { plugin } = clientOf(defPrueba);
  assertEquals(typeof plugin["cosas"], "function", "la acción queda como método con el nombre de la ruta");
  assertEquals(typeof plugin["porLote"], "function", "la variante queda como método con su nombre");
  assertEquals(typeof plugin["resumen"], "function");
});

Deno.test("action: la variante hereda el zod de la ruta y la que lo sobrescribe usa el suyo", async () => {
  const { plugin, peticiones: requests } = clientOf(defPrueba);
  // la variante sin cfg hereda el zod de la ruta: un cuerpo que no cumple NO sale
  await assertRejects(() => plugin["resumen"](), ValidationError);
  assertEquals(requests.length, 0, "no sale ninguna petición cuando el zod falla");
  // la variante con cfg propio valida con el suyo (el de la ruta no sirve: exige `nombre`)
  await assertRejects(() => plugin["porLote"]({ nombre: "x" }), ValidationError);
  assertEquals(requests.length, 0, "el zod de la variante manda en su propia acción");
  await plugin["porLote"]({ lote: ["a"] });
  assertEquals(requests[0]?.body, { lote: ["a"] }, "sale el cuerpo validado con el zod de la variante");
});

Deno.test("action: la acción principal valida con el zod de la ruta", async () => {
  const { plugin, peticiones: requests } = clientOf(defPrueba);
  await assertRejects(() => plugin["cosas"]({ nombre: "" }), ValidationError);
  assertEquals(requests.length, 0);
  await plugin["cosas"]({ nombre: "ok" });
  assertEquals(requests[0]?.url, "http://t/api/cosas");
});

Deno.test("ZRuta: la acción es obligatoria si la ruta declara operaciones y los cfg son los de las variantes", () => {
  const ok = ZRoute.safeParse({ method: "GET", path: "x", action: { fn: () => 1 }, variant: { a: () => 1 }, cfgVariants: { a: { returns: "json" } } });
  assert(ok.success, "una ruta con acción, variante y su cfg es válida");
  const withoutAction = ZRoute.safeParse({ method: "GET", path: "x", variant: { a: () => 1 } });
  assert(!withoutAction.success, "una ruta con variantes y sin acción no vale");
  const cfgAjeno = ZRoute.safeParse({ method: "GET", path: "x", action: { fn: () => 1 }, variant: { a: () => 1 }, cfgVariants: { b: { returns: "json" } } });
  assert(!cfgAjeno.success, "un cfg de una variante que no existe no vale");
  const withoutVariants = ZRoute.safeParse({ method: "GET", path: "x", action: { fn: () => 1 } });
  assert(withoutVariants.success, "una ruta con sólo su acción es válida");
});

Deno.test("defineRuta: el cfg de una variante que no existe NO compila", () => {
  const fn = (): void => {};
  // detector-ops: ignorar (ejemplos deliberados: no compilan)
  // @ts-expect-error el cfg habla de una variante que no existe
  defineRoute({ method: "GET", path: "x", action: { fn }, variant: { a: fn }, cfgVariants: { b: { returns: "json" } } });
  // @ts-expect-error una ruta con variantes necesita su acción
  defineRoute({ method: "GET", path: "x", variant: { a: fn } });
  const buena = defineRoute({ method: "GET", path: "x", action: { fn }, variant: { a: fn }, cfgVariants: { a: { returns: "json" } } });
  assertEquals(buena.variant?.["a"], fn);
});
