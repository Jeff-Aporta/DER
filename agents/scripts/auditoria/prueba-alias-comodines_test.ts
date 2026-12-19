/**
 * Prueba del detector `alias-comodines`: avisa de los prefijos de ruta que se pueden compactar con un COMODÍN
 * (`@ # $ %`) y no avisa de los plugins que ya los usan.
 */
import { assertEquals } from "@std/assert";
import { detectar } from "./detector-alias-comodines.ts";
import { limpiar, pluginFalso } from "./ayuda-prueba.ts";

/**
 * El contexto de la prueba: un plugin de mentira con su `index.ts` en disco (el detector lee el fuente para
 * situar la línea del `path`).
 *
 * @param {any} def la `PluginDef`
 * @param {string} texto el `index.ts` de mentira
 * @returns {Promise<{raiz: string, cargados: any[]}>}
 */
async function contexto(def: unknown, texto: string) {
  const raiz = await Deno.makeTempDir();
  const rel = "src/03-plugins/01-sistema/x";
  await Deno.mkdir(`${raiz}/${rel}`, { recursive: true });
  await Deno.writeTextFile(`${raiz}/${rel}/index.ts`, texto);
  return { raiz, cargados: [pluginFalso({ rel, def })] };
}

Deno.test("alias-comodines: avisa del prefijo literal del plugin", async () => {
  const def = {
    name: "x",
    singular: "x",
    plural: "x",
    irregularPaths: { salud: { method: "GET", path: "x/salud" } },
  };
  const ctx = await contexto(def, '    salud: { method: "GET", path: "x/salud" },\n');
  const r = detectar(ctx);
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0]!.mensaje.includes("@plural/salud"), true);
  await limpiar(ctx.raiz);
});

Deno.test("alias-comodines: avisa del prefijo literal de una entidad", async () => {
  const def = {
    name: "x",
    singular: "x",
    plural: "x",
    entities: { cosas: { name: "@name.cosa", singular: "@singular/cosa", plural: "@plural/cosas" } },
    irregularPaths: { perfil: { method: "GET", path: "x/cosas/perfil" } },
  };
  const ctx = await contexto(def, '    perfil: { method: "GET", path: "x/cosas/perfil" },\n');
  const r = detectar(ctx);
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0]!.mensaje.includes("@cosas#plural/perfil"), true);
  await limpiar(ctx.raiz);
});

Deno.test("alias-comodines: avisa de dos rutas que sirven la misma URL", async () => {
  const def = {
    name: "x",
    singular: "x",
    plural: "x",
    irregularPaths: {
      uno: { method: "GET", path: "x/cosa" },
      otro: { method: "POST", path: "x/cosa" },
    },
  };
  const ctx = await contexto(def, '    uno: { method: "GET", path: "x/cosa" },\n    otro: { method: "POST", path: "x/cosa" },\n');
  const r = detectar(ctx);
  // la canónica se compacta con el espacio de nombres y la repetida se cita con `$`
  assertEquals(r.hallazgos.length, 2);
  assertEquals(r.hallazgos.some((h) => h.mensaje.includes("$uno")), true);
  await limpiar(ctx.raiz);
});

Deno.test("alias-comodines: avisa de un prefijo repetido sin entidad (tabla de alias)", async () => {
  const def = {
    name: "x",
    singular: "x",
    plural: "x",
    irregularPaths: {
      uno: { method: "GET", path: "campana/avisos" },
      otro: { method: "GET", path: "campana/avisos/contador" },
    },
  };
  const ctx = await contexto(def, '    uno: { method: "GET", path: "campana/avisos" },\n    otro: { method: "GET", path: "campana/avisos/contador" },\n');
  const r = detectar(ctx);
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0]!.mensaje.includes('alias "campana"'), true);
  await limpiar(ctx.raiz);
});

Deno.test("alias-comodines: un plugin que ya usa los comodines no tiene hallazgos", async () => {
  const def = {
    name: "x",
    singular: "x",
    plural: "x",
    entities: { cosas: { name: "@name.cosa", singular: "@singular/cosa", plural: "@plural/cosas" } },
    irregularPaths: {
      uno: { method: "GET", path: "@cosas#plural" },
      otro: { method: "POST", path: "$uno" },
      salud: { method: "GET", path: "@plural/salud" },
    },
  };
  const ctx = await contexto(def, '    uno: { method: "GET", path: "@cosas#plural" },\n    otro: { method: "POST", path: "$uno" },\n    salud: { method: "GET", path: "@plural/salud" },\n');
  const r = detectar(ctx);
  assertEquals(r.hallazgos.length, 0);
  await limpiar(ctx.raiz);
});
