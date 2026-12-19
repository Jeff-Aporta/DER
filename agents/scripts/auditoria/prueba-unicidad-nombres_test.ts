import { assertEquals } from "@std/assert";
import { detectar } from "./detector-unicidad-nombres.ts";
import { entidadFalsa, pluginFalso } from "./ayuda-prueba.ts";

Deno.test("unicidad-nombres: el mismo plural en dos plugins es un hallazgo", () => {
  const def = (nombre: string) => ({
    name: nombre,
    entities: { mensajes: entidadFalsa("mensajes", { singular: "mensaje", plural: "mensajes" }) },
  });
  const r = detectar({
    raiz: "/tmp",
    cargados: [
      pluginFalso({ nombre: "a", rel: "src/03-plugins/03-comunicacion/a", def: def("a") }),
      pluginFalso({ nombre: "b", rel: "src/03-plugins/03-comunicacion/b", def: def("b") }),
    ],
  });
  assertEquals(r.hallazgos.length, 2);
});

Deno.test("unicidad-nombres: nombres distintos no dan hallazgos", () => {
  const def = (clave: string, singular: string, plural: string) => ({
    name: clave,
    entities: { [clave]: entidadFalsa(clave, { singular, plural }) },
  });
  const r = detectar({
    raiz: "/tmp",
    cargados: [
      pluginFalso({
        nombre: "a",
        rel: "src/03-plugins/03-comunicacion/a",
        def: def("a", "mensaje", "mensajes"),
      }),
      pluginFalso({
        nombre: "b",
        rel: "src/03-plugins/03-comunicacion/b",
        def: def("b", "reaccion", "reacciones"),
      }),
    ],
  });
  assertEquals(r.hallazgos.length, 0);
});
