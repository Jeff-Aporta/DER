import { assertEquals } from "@std/assert";
import { limpiar } from "./ayuda-prueba.ts";
import { detectar } from "./detector-exports-muertos.ts";

/** Monta un repo DER de mentira con su árbol de consumidores de mentira. */
async function escenario(ficheros: Record<string, string>) {
  const raiz = await Deno.makeTempDir();
  const raizVPS = await Deno.makeTempDir();
  await Deno.mkdir(`${raiz}/src`);
  for (const [rel, texto] of Object.entries(ficheros)) {
    // Las rutas que empiezan por `consumidor/` viven en el árbol de repos (fuera de DER).
    const base = rel.startsWith("consumidor/") ? raizVPS : raiz;
    const ruta = `${base}/${rel.replace(/^consumidor\//, "")}`;
    await Deno.mkdir(ruta.slice(0, ruta.lastIndexOf("/")), { recursive: true });
    await Deno.writeTextFile(ruta, texto);
  }
  return { raiz, raizVPS };
}

Deno.test("exports-muertos: un export que nadie importa es un hallazgo", async () => {
  const { raiz, raizVPS } = await escenario({ "src/vacio.ts": "export const MUERTO = 1;\n" });
  const r = detectar({ raiz, raizVPS });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0]!.detalle, "MUERTO");
  await limpiar(raiz);
  await limpiar(raizVPS);
});

Deno.test("exports-muertos: un export que se importa en otro fichero no es hallazgo", async () => {
  const { raiz, raizVPS } = await escenario({
    "src/vivo.ts": "export const VIVO = 1;\n",
    "src/otro.ts": 'import { VIVO } from "./vivo.ts";\nconsole.log(VIVO);\n',
  });
  const r = detectar({ raiz, raizVPS });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
  await limpiar(raizVPS);
});

Deno.test("exports-muertos: un export que solo se usa en su fichero pierde el export (no se borra)", async () => {
  const { raiz, raizVPS } = await escenario({
    "src/propio.ts": "export const PROPIO = 1;\nconsole.log(PROPIO);\n",
  });
  const r = detectar({ raiz, raizVPS });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0]!.uso, "propio");
  await limpiar(raiz);
  await limpiar(raizVPS);
});

Deno.test("exports-muertos: un export que importa un repo de fuera NO es hallazgo", async () => {
  const { raiz, raizVPS } = await escenario({
    "src/publico.ts": "export const PUBLICO = 1;\n",
    "consumidor/app.ts":
      'import { PUBLICO } from "@Jeff-Aporta/DER/src/publico.ts";\nconsole.log(PUBLICO);\n',
  });
  const r = detectar({ raiz, raizVPS });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
  await limpiar(raizVPS);
});

Deno.test("exports-muertos: un import de espacio de nombres consume toda la superficie del módulo", async () => {
  const { raiz, raizVPS } = await escenario({
    "src/modulo.ts": "export const UNO = 1;\nexport const DOS = 2;\n",
    "src/usa.ts": 'import * as mod from "./modulo.ts";\nconsole.log(Object.keys(mod));\n',
  });
  const r = detectar({ raiz, raizVPS });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
  await limpiar(raizVPS);
});

Deno.test("exports-muertos: un reexport de un símbolo que nadie importa también es un hallazgo", async () => {
  const { raiz, raizVPS } = await escenario({
    "src/origen.ts": "export const REEXPORTADO = 1;\n",
    "index.ts": 'export { REEXPORTADO } from "./src/origen.ts";\n',
  });
  const r = detectar({ raiz, raizVPS });
  assertEquals(r.hallazgos.length, 2);
  assertEquals(r.hallazgos.filter((h) => h.uso === "reexport").length, 1);
  await limpiar(raiz);
  await limpiar(raizVPS);
});
