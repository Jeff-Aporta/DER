import { assertEquals } from "@std/assert";
import { detectar } from "../detectors/detector-name-uniqueness.mjs";
import { entidadFalsa, pluginFalso } from "../test-helper.mjs";

Deno.test("unicidad-nombres: el mismo plural en dos plugins es un hallazgo", () => {
  const def = (nombre) => ({
    name: nombre,
    entities: { mensajes: entidadFalsa("mensajes", { singular: "mensaje", plural: "mensajes" }) },
  });
  const r = detectar({
    raiz: "/tmp",
    cargados: [
      pluginFalso({ nombre: "a", rel: "src/03-plugins/03-communication/a", def: def("a") }),
      pluginFalso({ nombre: "b", rel: "src/03-plugins/03-communication/b", def: def("b") }),
    ],
  });
  assertEquals(r.hallazgos.length, 2);
});

Deno.test("unicidad-nombres: nombres distintos no dan hallazgos", () => {
  const def = (clave, singular, plural) => ({
    name: clave,
    entities: { [clave]: entidadFalsa(clave, { singular, plural }) },
  });
  const r = detectar({
    raiz: "/tmp",
    cargados: [
      pluginFalso({
        nombre: "a",
        rel: "src/03-plugins/03-communication/a",
        def: def("a", "mensaje", "mensajes"),
      }),
      pluginFalso({
        nombre: "b",
        rel: "src/03-plugins/03-communication/b",
        def: def("b", "reaccion", "reacciones"),
      }),
    ],
  });
  assertEquals(r.hallazgos.length, 0);
});
