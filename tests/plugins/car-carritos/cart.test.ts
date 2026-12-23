/**
 * Pruebas de caja negra del plugin de carrito sobre el router real: agregar, modificar y quitar lineas, los totales que
 * calcula el server, la promocion del catalogo, el precio que manda (el del catalogo, no el de quien llama), los tres
 * estados del carrito (abierto, confirmado y cobrado), el aislamiento por app y el aviso en vivo.
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { CartDetail, CartEvent, CatalogProduct, CatalogPromotion } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/car-carritos/index.ts";
import { createCartServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/car-carritos/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** El catalogo de prueba (lo que el consumidor responde): dos productos y una promocion. */
const CATALOG: CatalogProduct[] = [
  { id: "itm_1", nombre: "Empanada de carne", precio: 12000 },
  { id: "itm_2", nombre: "Jugo de mora", precio: 5000 },
];

/** Las promociones de prueba: el jugo lleva un 10 % y la empanada, un descuento fijo de 2.000. */
const PROMOTIONS: Record<string, CatalogPromotion[]> = {
  itm_1: [{ nombre: "Descuento de temporada", monto: 2000 }],
  itm_2: [{ nombre: "Diez de la empanada", porcentaje: 10 }],
};

/** La sesion de prueba: `x-usuario` dice quien es y `x-app` en que app actua. */
function sessionOf(req: Request): { id: string; claims: Record<string, unknown> } | null {
  const user = req.headers.get("x-usuario");
  if (!user) return null;
  return { id: user, claims: { iapp: req.headers.get("x-app") ?? "" } };
}

/** La cabecera de una peticion: quien es y en que app. */
const asUser = (user: string, iapp: string) => ({ "x-usuario": user, "x-app": iapp });

/** API de carrito sobre SQLite en memoria, con el catalogo, las promociones y la sala de avisos (el WebSocket). */
async function mount() {
  registry.secure(null);
  const db = sqliteDatabase();
  const events: CartEvent[] = [];
  const notices: { tipo: string; datos: Record<string, unknown> }[] = [];
  const cart = createCartServer({
    db,
    cfg: { moneda: "COP" },
    services: {
      producto: (_iapp: string, iproducto: string) => CATALOG.find((p) => p.id === iproducto) ?? null,
      busqueda: (_iapp: string, q: string) => CATALOG.filter((p) => p.nombre.toLowerCase().includes(q.toLowerCase())),
      promociones: (_iapp: string, iproducto: string) => PROMOTIONS[iproducto] ?? [],
      sala: { publicar: (d: { tipo: string; datos: Record<string, unknown> }) => notices.push(d) },
      alCambio: (evento: CartEvent) => events.push(evento),
    },
  });
  const router = createRouter([], { basePath: "/api", plugins: [cart] });
  registry.secure({
    extract: sessionOf,
    permissions: () => ({ allowed: true, value: true }),
  });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, close, events, notices };
}

/** Agrega una linea al carrito y falla el test si la respuesta no es 200. */
async function addLine(router: Awaited<ReturnType<typeof mount>>["router"], body: Record<string, unknown>, iapp = "riogo24"): Promise<CartDetail> {
  const r = await call(router, "POST", "carrito/s/agregar", { body, headers: asUser("ana", iapp) });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  return r.data as CartDetail;
}

Deno.test("carrito: agregar una linea deja el carrito abierto con sus totales calculados por el server", async () => {
  const { router, close } = await mount();
  const detail = await addLine(router, { ichat: "chat_1", iproducto: "itm_1", cantidad: 2, notas: "sin cebolla" });
  assertEquals(detail.carrito.estado, "abierto");
  assertEquals(detail.carrito.ichat, "chat_1");
  assertEquals(detail.carrito.subtotal, 24000);
  assertEquals(detail.carrito.descuento, 2000);
  assertEquals(detail.carrito.total, 22000);
  assertEquals(detail.lineas.length, 1);
  assertEquals(detail.lineas[0]?.nombre, "Empanada de carne");
  assertEquals(detail.lineas[0]?.cantidad, 2);
  assertEquals(detail.lineas[0]?.precio, 12000);
  assertEquals(detail.lineas[0]?.descuento, 2000);
  assertEquals(detail.lineas[0]?.total, 22000);
  assertEquals(detail.lineas[0]?.notas, "sin cebolla");
  await close();
});

Deno.test("carrito: el precio y el nombre los manda el catalogo, no quien llama", async () => {
  const { router, close } = await mount();
  const detail = await addLine(router, { ichat: "chat_2", iproducto: "itm_1", cantidad: 1, nombre: "Precio falso", precio: 1 });
  assertEquals(detail.lineas[0]?.precio, 12000);
  assertEquals(detail.lineas[0]?.nombre, "Empanada de carne");
  assertEquals(detail.carrito.total, 10000);
  await close();
});

Deno.test("carrito: la promocion del catalogo se descuenta de la linea (porcentaje y monto fijo)", async () => {
  const { router, close } = await mount();
  const detail = await addLine(router, { ichat: "chat_3", iproducto: "itm_2", cantidad: 2 });
  assertEquals(detail.lineas[0]?.precio, 5000);
  assertEquals(detail.lineas[0]?.descuento, 1000);
  assertEquals(detail.lineas[0]?.total, 9000);
  assertEquals(detail.carrito.subtotal, 10000);
  assertEquals(detail.carrito.total, 9000);
  await close();
});

Deno.test("carrito: el mismo carrito se acumula linea a linea (la conversacion manda)", async () => {
  const { router, close } = await mount();
  await addLine(router, { ichat: "chat_4", iproducto: "itm_1", cantidad: 1 });
  const detail = await addLine(router, { ichat: "chat_4", iproducto: "itm_2", cantidad: 1 });
  assertEquals(detail.lineas.length, 2);
  assertEquals(detail.carrito.subtotal, 17000);
  assertEquals(detail.carrito.descuento, 2500);
  assertEquals(detail.carrito.total, 14500);
  await close();
});

Deno.test("carrito: modificar y quitar lineas recalcula los totales", async () => {
  const { router, close } = await mount();
  const detail = await addLine(router, { ichat: "chat_5", iproducto: "itm_1", cantidad: 2 });
  const line = detail.lineas[0];
  assert(line);
  const modified = await call(router, "POST", "carrito/s/modificar", { body: { id: line.id, cantidad: 3 }, headers: asUser("ana", "riogo24") });
  assertEquals(modified.status, 200, JSON.stringify(modified.data));
  assertEquals((modified.data as CartDetail).carrito.subtotal, 36000);
  assertEquals((modified.data as CartDetail).carrito.total, 34000);
  const removed = await call(router, "POST", "carrito/s/quitar", { body: { id: line.id }, headers: asUser("ana", "riogo24") });
  assertEquals(removed.status, 200, JSON.stringify(removed.data));
  assertEquals((removed.data as CartDetail).lineas.length, 0);
  assertEquals((removed.data as CartDetail).carrito.total, 0);
  await close();
});

Deno.test("carrito: el carrito va de abierto a confirmado a cobrado, y no vuelve atras", async () => {
  const { router, close } = await mount();
  const detail = await addLine(router, { ichat: "chat_6", iproducto: "itm_1", cantidad: 1 });
  const id = detail.carrito.id;
  const confirmed = await call(router, "POST", "carrito/s/confirmar", { body: { id }, headers: asUser("ana", "riogo24") });
  assertEquals(confirmed.status, 200, JSON.stringify(confirmed.data));
  assertEquals((confirmed.data as { estado: string }).estado, "confirmado");
  const charged = await call(router, "POST", "carrito/s/cobrar", { body: { id }, headers: asUser("ana", "riogo24") });
  assertEquals(charged.status, 200, JSON.stringify(charged.data));
  assertEquals((charged.data as { estado: string }).estado, "cobrado");
  const again = await call(router, "POST", "carrito/s/cobrar", { body: { id }, headers: asUser("ana", "riogo24") });
  assertEquals(again.status, 400, JSON.stringify(again.data));
  await close();
});

Deno.test("carrito: un carrito confirmado ya no se edita", async () => {
  const { router, close } = await mount();
  const detail = await addLine(router, { ichat: "chat_7", iproducto: "itm_1", cantidad: 1 });
  const line = detail.lineas[0];
  assert(line);
  await call(router, "POST", "carrito/s/confirmar", { body: { id: detail.carrito.id }, headers: asUser("ana", "riogo24") });
  const modified = await call(router, "POST", "carrito/s/modificar", { body: { id: line.id, cantidad: 5 }, headers: asUser("ana", "riogo24") });
  assertEquals(modified.status, 400, JSON.stringify(modified.data));
  await close();
});

Deno.test("carrito: un carrito de otra app no existe (el aislamiento por iapp)", async () => {
  const { router, close } = await mount();
  const detail = await addLine(router, { ichat: "chat_8", iproducto: "itm_1", cantidad: 1 }, "riogo24");
  const other = await call(router, "GET", "carrito?ichat=chat_8", { headers: asUser("ana", "otra-app") });
  assertEquals(other.status, 404, JSON.stringify(other.data));
  const charge = await call(router, "POST", "carrito/s/cobrar", { body: { id: detail.carrito.id }, headers: asUser("ana", "otra-app") });
  assertEquals(charge.status, 404, JSON.stringify(charge.data));
  await close();
});

Deno.test("carrito: cada cambio se avisa en vivo (el WebSocket) y al consumidor", async () => {
  const { router, close, events, notices } = await mount();
  await addLine(router, { ichat: "chat_9", iproducto: "itm_1", cantidad: 1 });
  assertEquals(events.length, 1);
  assertEquals(events[0]?.tipo, "agregada");
  assertEquals(events[0]?.ichat, "chat_9");
  assertEquals(notices.length, 1);
  assertEquals(notices[0]?.tipo, "carrito");
  await close();
});

Deno.test("carrito: la consulta de productos trae el precio y las promociones del catalogo", async () => {
  const { router, close } = await mount();
  const r = await call(router, "GET", "carrito/s/productos?q=empanada", { headers: asUser("ana", "riogo24") });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  const products = r.data as CatalogProduct[];
  assertEquals(products.length, 1);
  assertEquals(products[0]?.precio, 12000);
  assertEquals(products[0]?.promociones?.length, 1);
  assertEquals(products[0]?.promociones?.[0]?.nombre, "Descuento de temporada");
  await close();
});

Deno.test("carrito: la consulta devuelve el carrito de la conversacion con sus lineas", async () => {
  const { router, close } = await mount();
  await addLine(router, { ichat: "chat_10", iproducto: "itm_1", cantidad: 1 });
  const r = await call(router, "GET", "carrito?ichat=chat_10", { headers: asUser("ana", "riogo24") });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  const detail = r.data as CartDetail;
  assertEquals(detail.carrito.ichat, "chat_10");
  assertEquals(detail.lineas.length, 1);
  await close();
});
