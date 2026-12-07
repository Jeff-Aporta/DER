import { limpiar } from "./ayuda-prueba.mjs";
import { assertEquals } from "@std/assert";
import { detectar } from "./detector-undefined-opcional.mjs";

Deno.test("undefined-opcional: marca las props opcionales con `| undefined`", async () => {
  const raiz = await Deno.makeTempDir();
  const fichero = `${raiz}/a.ts`;
  await Deno.writeTextFile(fichero, "export type A = { a?: string | undefined; b?: number };\n");
  const r = detectar({ raiz, ficheros: [fichero] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].detalle.includes("undefined"), true);
  await limpiar(raiz);
});

Deno.test("undefined-opcional: no marca una prop opcional sin `| undefined`", async () => {
  const raiz = await Deno.makeTempDir();
  const fichero = `${raiz}/a.ts`;
  await Deno.writeTextFile(fichero, "export type A = { a?: string };\n");
  const r = detectar({ raiz, ficheros: [fichero] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});
