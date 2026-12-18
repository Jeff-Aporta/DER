/** Columnas del grid derivadas del schema del contrato + JSON de UI, filas con id sintético y etiquetas de relaciones. */
import { assert, assertEquals } from "@std/assert";
import { aplanar, columnsOf, labelRow, rowGrid, includeOf, ROW_ID } from "../src/js/core/grid-model.ts";
import { valueStat } from "../src/js/core/stats.ts";
import { fijarCore } from "../src/js/core/der.ts";
import { entityOf, coreOfContract, schemaOf } from "./fixtures/contract.schemas.ts";

const PRODUCTO = schemaOf("productos");
const INVENTARIO = schemaOf("inventarios");

Deno.test("columnas: tipos de celda, columna de etiqueta por relación one (FK oculta), personalización y orden del JSON", () => {
  const cols = columnsOf(PRODUCTO, { grid: { columnas: { precio_base: { header: "Precio", type: "currency" } }, ocultar: ["sku"], orden: ["nombre"] } }, (target) => (target === "categoria" ? "categoria" : null));
  assertEquals(cols[0]!.field, "nombre");
  const price = cols.find((c) => c.field === "precio_base")!;
  assertEquals(price.header, "Precio");
  assertEquals(price.type, "currency");
  assertEquals(cols.find((c) => c.field === "sku")!.hide, true);
  assertEquals(cols.find((c) => c.field === "id_categoria")!.hide, true, "la FK se oculta cuando hay etiqueta");
  assert(cols.some((c) => c.field === "categoria"));
  assertEquals(cols.find((c) => c.field === "id_producto")!.decimals, 0);
  // sin entidad destino resuelta no se agrega la columna de etiqueta
  assert(!columnsOf(PRODUCTO, {}, () => null).some((c) => c.field === "categoria"));
  assertEquals(includeOf(INVENTARIO, { grid: { include: { sede: false } } }), { sede: false, producto: true });
});

Deno.test("filas: id sintético con pks compuestas, etiqueta de relación incluida y aplanado de rutas", () => {
  const inventario = entityOf("inventarios")!;
  const producto = entityOf("productos")!;
  const row = rowGrid(inventario, { id_sede: 1, id_producto: 7, stock_actual: 3, sede: { id_sede: 1, nombre: "Bogotá" } }, (target, rel) => (target === "sede" ? String(rel["nombre"]) : ""));
  assertEquals(row[ROW_ID], "1/7");
  assertEquals(row["sede"], "Bogotá");
  assertEquals(row["producto"], "");
  assertEquals(labelRow(producto, { etiqueta: "{sku} · {nombre}" }, { sku: "A", nombre: "B" }), "A · B");
  assertEquals(labelRow(producto, {}, { id_producto: 9, sku: "A", nombre: "B" }), "A (9)");
  assertEquals(aplanar({ a: { b: 2 } }, [{ field: "a.b" }])["a.b"], 2);
});

Deno.test("stats: consulta Obj.getValue sobre el resultado con formato", async () => {
  // el `Obj.getValue` del núcleo lo aporta el módulo que sirve el API (aquí, el del contrato)
  fijarCore(await coreOfContract());
  const data = { celdas: [{ nivel: "detalle", total: 1 }, { nivel: "total", total: 1234.5 }], sedes: ["a", "b"] };
  assertEquals(valueStat({ label: "x", consulta: { celdas: { "[nivel=total]": { total: true } } }, formato: "entero" }, data), "1.235");
  assertEquals(valueStat({ label: "x", consulta: { sedes: true }, formato: "entero" }, data), "2");
  assertEquals(valueStat({ label: "x", consulta: { nada: true } }, data), "—");
});
