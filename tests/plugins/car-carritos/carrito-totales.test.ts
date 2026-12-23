/**
 * Pruebas de las REGLAS del plugin de carrito (que se pueden probar solas): el descuento de una promocion (porcentaje,
 * monto fijo y su tope), las transiciones de estado, los estados que el plugin declara y los permisos que publica.
 */
import { assertEquals } from "@std/assert";
import { ACCIONES_CARRITO, ESTADOS_CARRITO, MCP_CARRITO } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/car-carritos/index.ts";
import { descuentoDePromocion, transicionValida } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/car-carritos/index.ts";

Deno.test("carrito: una promocion por porcentaje se aplica al total de la linea", () => {
  assertEquals(descuentoDePromocion([{ nombre: "Diez", porcentaje: 10 }], 10000), 1000);
  assertEquals(descuentoDePromocion([{ nombre: "Veinte", porcentaje: 20 }], 5000), 1000);
});

Deno.test("carrito: una promocion de monto fijo se resta del total de la linea", () => {
  assertEquals(descuentoDePromocion([{ nombre: "Temporada", monto: 2000 }], 24000), 2000);
});

Deno.test("carrito: el descuento nunca deja la linea en negativo (se corta en el total)", () => {
  assertEquals(descuentoDePromocion([{ nombre: "Todo", porcentaje: 100 }], 10000), 10000);
  assertEquals(descuentoDePromocion([{ nombre: "Exceso", monto: 999999 }], 5000), 5000);
});

Deno.test("carrito: las promociones se suman (dos promociones sobre la misma linea)", () => {
  assertEquals(descuentoDePromocion([{ nombre: "A", porcentaje: 10 }, { nombre: "B", monto: 500 }], 10000), 1500);
});

Deno.test("carrito: sin promociones el descuento es cero", () => {
  assertEquals(descuentoDePromocion([], 10000), 0);
});

Deno.test("carrito: las transiciones son abierto a confirmado y de confirmado a cobrado, y ninguna mas", () => {
  assertEquals(transicionValida("abierto", "confirmado"), true);
  assertEquals(transicionValida("confirmado", "cobrado"), true);
  assertEquals(transicionValida("abierto", "cobrado"), false);
  assertEquals(transicionValida("cobrado", "confirmado"), false);
  assertEquals(transicionValida("cobrado", "cobrado"), false);
});

Deno.test("carrito: los estados del carrito son abierto, confirmado y cobrado", () => {
  assertEquals([...ESTADOS_CARRITO], ["abierto", "confirmado", "cobrado"]);
});

Deno.test("carrito: el plugin declara sus permisos (ver, editar, confirmar y cobrar)", () => {
  const claves = ACCIONES_CARRITO.map((a) => a.clave);
  assertEquals(claves, ["carrito.ver", "carrito.editar", "carrito.confirmar", "carrito.cobrar"]);
});

Deno.test("carrito: el MCP del plugin publica los procedimientos del carrito", () => {
  const procedimientos = MCP_CARRITO.procedimientos;
  if (!Array.isArray(procedimientos)) throw new Error("El MCP del plugin no declara sus procedimientos");
  assertEquals(procedimientos.includes("confirmarCarrito"), true);
  assertEquals(procedimientos.includes("cobrarCarrito"), true);
  assertEquals(procedimientos.includes("buscarProductos"), true);
});
