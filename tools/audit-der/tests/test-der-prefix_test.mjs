import { assertEquals } from "@std/assert";
import { detectar } from "../detectors/detector-der-prefix.mjs";
import { entidadFalsa, pluginFalso } from "../test-helper.mjs";

Deno.test("prefijo-der: marca el nombre con prefijo `der_`", () => {
  const def = {
    name: "x",
    entities: {
      mensajes: entidadFalsa("mensajes", {
        name: "der_canal.mensaje",
        singular: "mensaje",
        plural: "mensajes",
      }),
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].detalle.includes("name"), true);
});

Deno.test("prefijo-der: sin prefijo no hay hallazgos", () => {
  const def = {
    name: "x",
    entities: {
      mensajes: entidadFalsa("mensajes", { name: "canal.mensaje", singular: "mensaje", plural: "mensajes" }),
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 0);
});
