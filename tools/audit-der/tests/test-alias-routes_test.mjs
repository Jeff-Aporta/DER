import { assertEquals } from "@std/assert";
import { detectar } from "../detectors/detector-alias-routes.mjs";
import { pluginFalso } from "../test-helper.mjs";

Deno.test("alias-rutas: avisa de las rutas que repiten un prefijo literal", () => {
  const def = {
    name: "x",
    entities: {},
    irregularPaths: {
      avisos: { method: "GET", path: "campana/avisos" },
      contador: { method: "GET", path: "campana/avisos/contador" },
      resumen: { method: "GET", path: "campana/avisos/resumen" },
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].mensaje.includes("campana/avisos"), true);
});

Deno.test("alias-rutas: con alias no hay prefijos repetidos que avisar", () => {
  const def = {
    name: "x",
    entities: {},
    irregularPaths: {
      avisos: { method: "GET", path: "campana/avisos", alias: "avisos" },
      contador: { method: "GET", path: "%avisos/contador" },
      resumen: { method: "GET", path: "%avisos/resumen" },
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 0);
});

Deno.test("alias-rutas: avisa de un alias declarado y sin usar", () => {
  const def = {
    name: "x",
    entities: {},
    irregularPaths: {
      avisos: { method: "GET", path: "campana/avisos", alias: "avisos" },
      contador: { method: "GET", path: "campana/contador" },
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  const alias = r.hallazgos.filter((h) => h.mensaje.includes("no lo usa ninguna otra ruta"));
  assertEquals(alias.length, 1);
  assertEquals(alias[0].detalle.includes("alias=avisos"), true);
});
