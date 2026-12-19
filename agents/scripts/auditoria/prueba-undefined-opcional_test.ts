import { limpiar } from "./ayuda-prueba.ts";
import { assertEquals } from "@std/assert";
import { detectar } from "./detector-undefined-opcional.ts";
import EJEMPLOS from "./ejemplos-undefined-opcional.json" with { type: "json" };

Deno.test("undefined-opcional: marca las props opcionales con `| undefined`", async () => {
  const raiz = await Deno.makeTempDir();
  const fichero = `${raiz}/a.ts`;
  await Deno.writeTextFile(fichero, EJEMPLOS.conUndefined);
  const r = detectar({ raiz, ficheros: [fichero] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0]!.detalle.includes("undefined"), true);
  await limpiar(raiz);
});

Deno.test("undefined-opcional: no marca una prop opcional sin `| undefined`", async () => {
  const raiz = await Deno.makeTempDir();
  const fichero = `${raiz}/a.ts`;
  await Deno.writeTextFile(fichero, EJEMPLOS.sinUndefined);
  const r = detectar({ raiz, ficheros: [fichero] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});

Deno.test("undefined-opcional: el `undefined` de un genérico no es hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const fichero = `${raiz}/a.ts`;
  await Deno.writeTextFile(fichero, EJEMPLOS.enGenerico);
  const r = detectar({ raiz, ficheros: [fichero] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});

Deno.test("undefined-opcional: un comentario que explica la regla no es hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const fichero = `${raiz}/a.ts`;
  await Deno.writeTextFile(fichero, EJEMPLOS.enComentario);
  const r = detectar({ raiz, ficheros: [fichero] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});
