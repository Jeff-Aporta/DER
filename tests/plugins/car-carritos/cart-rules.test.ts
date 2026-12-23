/**
 * Pruebas de las REGLAS del plugin de carrito (que se pueden probar solas): el descuento de una promocion (porcentaje,
 * monto fijo y su tope), las transiciones de estado, los estados que el plugin declara y los permisos que publica.
 */
import { assertEquals } from "@std/assert";
import { CART_ACTIONS, CART_STATES, MCP_CART } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/car-carritos/index.ts";
import { discountOfPromotions, validTransition } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/car-carritos/index.ts";

Deno.test("carrito: una promocion por porcentaje se aplica al total de la linea", () => {
  assertEquals(discountOfPromotions([{ nombre: "Diez", porcentaje: 10 }], 10000), 1000);
  assertEquals(discountOfPromotions([{ nombre: "Veinte", porcentaje: 20 }], 5000), 1000);
});

Deno.test("carrito: una promocion de monto fijo se resta del total de la linea", () => {
  assertEquals(discountOfPromotions([{ nombre: "Temporada", monto: 2000 }], 24000), 2000);
});

Deno.test("carrito: el descuento nunca deja la linea en negativo (se corta en el total)", () => {
  assertEquals(discountOfPromotions([{ nombre: "Todo", porcentaje: 100 }], 10000), 10000);
  assertEquals(discountOfPromotions([{ nombre: "Exceso", monto: 999999 }], 5000), 5000);
});

Deno.test("carrito: las promociones se suman (dos promociones sobre la misma linea)", () => {
  assertEquals(discountOfPromotions([{ nombre: "A", porcentaje: 10 }, { nombre: "B", monto: 500 }], 10000), 1500);
});

Deno.test("carrito: sin promociones el descuento es cero", () => {
  assertEquals(discountOfPromotions([], 10000), 0);
});

Deno.test("carrito: las transiciones son abierto a confirmado y de confirmado a cobrado, y ninguna mas", () => {
  assertEquals(validTransition("abierto", "confirmado"), true);
  assertEquals(validTransition("confirmado", "cobrado"), true);
  assertEquals(validTransition("abierto", "cobrado"), false);
  assertEquals(validTransition("cobrado", "confirmado"), false);
  assertEquals(validTransition("cobrado", "cobrado"), false);
});

Deno.test("carrito: los estados del carrito son abierto, confirmado y cobrado", () => {
  assertEquals([...CART_STATES], ["abierto", "confirmado", "cobrado"]);
});

Deno.test("carrito: el plugin declara sus permisos (ver, editar, confirmar y cobrar)", () => {
  const keys = CART_ACTIONS.map((a) => a.clave);
  assertEquals(keys, ["carrito.ver", "carrito.editar", "carrito.confirmar", "carrito.cobrar"]);
});

Deno.test("carrito: el MCP del plugin publica los procedimientos del carrito", () => {
  const procedures = MCP_CART.procedimientos;
  if (!Array.isArray(procedures)) throw new Error("El MCP del plugin no declara sus procedimientos");
  assertEquals(procedures.includes("confirmCart"), true);
  assertEquals(procedures.includes("chargeCart"), true);
  assertEquals(procedures.includes("searchProducts"), true);
});
