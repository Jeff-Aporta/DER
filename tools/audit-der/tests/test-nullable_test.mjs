import { assertEquals } from "@std/assert";
import { detectar } from "../detectors/detector-nullable.mjs";
import { entidadFalsa, pluginFalso } from "../test-helper.mjs";

Deno.test("nullable: marca la columna que declara `nullable`", () => {
  const def = {
    name: "x",
    entities: {
      apps: entidadFalsa("apps", {
        singular: "app",
        plural: "apps",
        columnas: { nombre: { type: "string", nullable: false }, iapp: { type: "string" } },
      }),
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].mensaje.includes("nombre"), true);
});

Deno.test("nullable: una columna sin `nullable` no da hallazgos", () => {
  const def = {
    name: "x",
    entities: {
      apps: entidadFalsa("apps", {
        singular: "app",
        plural: "apps",
        columnas: { nombre: { type: "string" } },
      }),
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 0);
});
