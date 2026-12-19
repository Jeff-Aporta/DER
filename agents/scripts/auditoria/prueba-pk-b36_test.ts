import { assertEquals } from "@std/assert";
import { detectar } from "./detector-pk-b36.ts";
import { entidadFalsa, pluginFalso } from "./ayuda-prueba.ts";
import type { ColumnDef } from "../../../src/00-common/schemas.ts";
import type { EntidadAuditada } from "./schemas.ts";

/** Un plugin con una entidad y las columnas que se le pasen. */
const plugin = (columnas: Record<string, Partial<ColumnDef>>, extra: Partial<EntidadAuditada> = {}) =>
  pluginFalso({
    nombre: "x",
    rel: "src/03-plugins/01-sistema/x",
    def: {
      name: "x",
      entities: { cosas: { ...entidadFalsa("cosas", { columnas }), ...extra } },
    },
  });

Deno.test("pk-b36: una pk numérica expuesta en una URL es un hallazgo", () => {
  const r = detectar({ raiz: "/tmp", cargados: [plugin({ id: { type: "int", pk: true, autoincrement: true } })] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0]!.mensaje.includes("b36"), true);
});

Deno.test("pk-b36: una pk b36 (texto) no es un hallazgo", () => {
  const r = detectar({ raiz: "/tmp", cargados: [plugin({ id: { type: "string", pk: true, b36: true } })] });
  assertEquals(r.hallazgos.length, 0);
});

Deno.test("pk-b36: una pk numérica de una entidad NO expuesta no es un hallazgo", () => {
  const r = detectar({
    raiz: "/tmp",
    cargados: [plugin({ id: { type: "int", pk: true, autoincrement: true } }, { exposed: false })],
  });
  assertEquals(r.hallazgos.length, 0);
});

Deno.test("pk-b36: una pk numérica con rutas que llevan las pks es un hallazgo aunque no esté expuesta", () => {
  const r = detectar({
    raiz: "/tmp",
    cargados: [plugin({ id: { type: "int", pk: true, autoincrement: true } }, {
      exposed: false,
      paths: { detalle: { method: "GET", path: "detalle", pks: true } },
    })],
  });
  assertEquals(r.hallazgos.length, 1);
});

Deno.test("pk-b36: una clave de negocio (texto, la pone la entidad) no es un hallazgo", () => {
  const r = detectar({ raiz: "/tmp", cargados: [plugin({ clave: { type: "string", pk: true } })] });
  assertEquals(r.hallazgos.length, 0);
});

Deno.test("pk-b36: una pk compuesta no es un id de fila: no es un hallazgo", () => {
  const r = detectar({ raiz: "/tmp", cargados: [plugin({ a: { type: "string", pk: true }, b: { type: "int", pk: true } })] });
  assertEquals(r.hallazgos.length, 0);
});

Deno.test("pk-b36: con `expose` sin las rutas de pk, el id no sale: no es un hallazgo", () => {
  const r = detectar({
    raiz: "/tmp",
    cargados: [plugin({ id: { type: "int", pk: true, autoincrement: true } }, { expose: ["list", "query", "doc"] })],
  });
  assertEquals(r.hallazgos.length, 0);
});
