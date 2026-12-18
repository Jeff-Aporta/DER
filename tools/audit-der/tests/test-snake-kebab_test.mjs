import { assertEquals } from "@std/assert";
import { detectar } from "../detectors/detector-snake-kebab.mjs";
import { entidadFalsa, pluginFalso } from "../test-helper.mjs";

Deno.test("snake-kebab: marca el singular con `_`", () => {
  const def = {
    name: "x",
    entities: {
      apps: entidadFalsa("apps", { singular: "apps_app", plural: "apps" }),
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].detalle.includes("singular"), true);
});

Deno.test("snake-kebab: singular y plural en palabras no dan hallazgos", () => {
  const def = {
    name: "x",
    entities: {
      apps: entidadFalsa("apps", { singular: "app", plural: "apps" }),
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 0);
});
