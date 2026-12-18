import { assertEquals } from "@std/assert";
import { detectar } from "../detectors/detector-redundant-plural-s.mjs";
import { pluginFalso } from "../test-helper.mjs";

Deno.test("plural-s-redundante: avisa del /s que sobra (el singular ya es distinto)", () => {
  const def = { name: "x", singular: "cosa", plural: "cosas/s", entities: {} };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].mensaje.includes("cosas/s"), true);
});

Deno.test("plural-s-redundante: el /s que hace falta (singular == plural) no se avisa", () => {
  const def = { name: "x", singular: "embeddings", plural: "embeddings/s", entities: {} };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 0);
});

Deno.test("plural-s-redundante: un plural sin /s no se avisa", () => {
  const def = { name: "x", singular: "cosa", plural: "cosas", entities: {} };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 0);
});
