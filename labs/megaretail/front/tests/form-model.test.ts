/** Generador de formularios: derivación desde el schema del contrato, personalización por JSON (Obj.insert), valores y fechas. */
import { assert, assertEquals, assertMatch } from "@std/assert";
import * as rootdshagentesjobworktreesidiomaderlabsmegaretailfrontsrcjscoreformmodel from "../src/js/core/form-model.ts";
import { applyUi, fieldsVisible, bodyOf, isoALocal, localAIso, modeloOfSchema, template } from "../src/js/core/form-model.ts";
import { fijarCore } from "../src/js/core/der.ts";
import { coreOfContract, schemaOf } from "./fixtures/contract.schemas.ts";

// el `Obj.insert` del núcleo lo aporta el módulo que sirve el API (aquí, el del contrato)
fijarCore(await coreOfContract());

const PRODUCTO = schemaOf("productos");
const VENTA = schemaOf("ventas");

Deno.test("modelo base: tipos → controles, pk autoincrement oculta al crear, enum → select, relación one → selector", () => {
  const m = modeloOfSchema(PRODUCTO, "crear");
  assertEquals(m.orden.slice(0, 5), ["id_producto", "id_categoria", "sku", "nombre", "precio_base"]);
  assertEquals(m.campos["id_producto"]!.oculto, true);
  assertEquals(m.campos["id_categoria"]!.control, "relacion");
  assertEquals(m.campos["id_categoria"]!.relacion, { entidad: "categoria", kind: "one", local: "id_categoria", remoto: "id_categoria" });
  assertEquals(m.campos["id_categoria"]!.label, "Categoria");
  assertEquals(m.campos["precio_base"]!.control, "numero");
  assertEquals(m.campos["precio_base"]!.requerido, true);
  assertEquals(m.campos["sku"]!.max, 40);
  // relaciones many: selector múltiple, oculto por defecto (el JSON lo puede mostrar)
  assertEquals(m.campos["proveedores"]!.relacion?.kind, "many");
  assertEquals(m.campos["proveedores"]!.oculto, true);
  const v = modeloOfSchema(VENTA, "editar");
  assertEquals(v.campos["estado"]!.control, "select");
  assertEquals(v.campos["estado"]!.opciones, [{ value: "Completada", label: "Completada" }, { value: "Anulada", label: "Anulada" }]);
  assertEquals(v.campos["estado"]!.valor, "Completada");
  assertEquals(v.campos["fecha_venta"]!.control, "fechahora");
  assertEquals(v.campos["id_venta"]!.soloLectura, true);
  assertEquals(v.campos["consecutivo"]!.soloLectura, true);
  assertEquals(modeloOfSchema(VENTA, "crear").campos["consecutivo"]!.oculto, true);
});

Deno.test("JSON de UI: Obj.insert convierte a radio, oculta con valor por defecto, agrega campos extra y ordena", () => {
  const base = modeloOfSchema(VENTA, "crear");
  const m = applyUi(base, { campos: { estado: { control: "radio", label: "Estado de la venta" }, total_venta: { oculto: true, valor: 0 }, nota: { control: "textarea", label: "Nota interna" } }, orden: ["id_cliente", "estado"] });
  assertEquals(m.campos["estado"]!.control, "radio");
  assertEquals(m.campos["estado"]!.label, "Estado de la venta");
  assertEquals(m.campos["estado"]!.opciones?.length, 2, "lo no mencionado se conserva");
  assertEquals(m.campos["total_venta"]!.oculto, true);
  assertEquals(m.campos["nota"]!.extra, true);
  assertEquals(m.orden.slice(0, 2), ["id_cliente", "estado"]);
  assert(m.orden.includes("nota"));
  const visible = fieldsVisible(m).map((c) => c.nombre);
  assert(!visible.includes("total_venta"));
  assert(!visible.includes("id_venta"));
  // el base no se muta
  assertEquals(base.campos["estado"]!.control, "select");
});

Deno.test("cuerpo: valores de controles → API (números, fechas locales → ISO UTC, ocultos con valor, listas)", () => {
  const m = applyUi(modeloOfSchema(PRODUCTO, "crear"), { campos: { proveedores: { oculto: false } } });
  const body = bodyOf(m, { id_categoria: "3", sku: "X-1", nombre: "Cosa", precio_base: "1500.5", proveedores: [1, 2] }, "crear");
  assertEquals(body, { id_categoria: 3, sku: "X-1", nombre: "Cosa", precio_base: 1500.5, proveedores: [1, 2] });
  // la validación ya no es del front: el API valida y responde 400 con el mensaje
  assert(!("validarConZod" in rootdshagentesjobworktreesidiomaderlabsmegaretailfrontsrcjscoreformmodel), "el front no valida con el Zod de la entidad");
  const v = applyUi(modeloOfSchema(VENTA, "editar"), { campos: { total_venta: { oculto: true, valor: 0 } } });
  const ed = bodyOf(v, { id_venta: 7, estado: "Anulada", fecha_venta: "2026-02-01T10:30" }, "editar");
  assertEquals(ed["total_venta"], 0);
  assertEquals(ed["estado"], "Anulada");
  assertMatch(String(ed["fecha_venta"]), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/);
  assertEquals(localAIso(""), null);
  assertEquals(localAIso("2024-02-29T10:00:00Z"), "2024-02-29T10:00:00.000Z");
  assertEquals(isoALocal(null), "");
  assertEquals(localAIso(isoALocal("2024-02-29T10:00:00.000Z")), "2024-02-29T10:00:00.000Z");
  assertEquals(template("{sku} · {nombre} ({categoria.nombre})", { sku: "A", nombre: "B", categoria: { nombre: "C" } }), "A · B (C)");
});

Deno.test("flujos: el schema JSON de un flujo (sin pk) también genera formulario, con listas anidadas", () => {
  const schema = { columns: { id_sede: { type: "int", nullable: false }, cantidad: { type: "int", nullable: false, default: 1 } }, relations: { sede: { kind: "one", target: "sede", on: { id_sede: "id_sede" } } } } as const;
  const m = applyUi(modeloOfSchema(schema, "crear"), { campos: { items: { control: "lista", label: "Carrito", schema: { columns: { id_producto: { type: "int" } } } } } });
  assertEquals(m.campos["id_sede"]!.control, "relacion");
  assertEquals(m.campos["cantidad"]!.valor, 1);
  assertEquals(m.campos["items"]!.control, "lista");
  const body = bodyOf(m, { id_sede: 1, items: [{ id_producto: 2, cantidad: 1 }] }, "crear");
  assertEquals(body, { id_sede: 1, cantidad: 1, items: [{ id_producto: 2, cantidad: 1 }] });
});
