/**
 * Pruebas de caja negra del plugin de carrito sobre el router real: agregar, modificar y quitar lineas, los totales que
 * calcula el server, la promocion del catalogo, el precio que manda (el del catalogo, no el de quien llama), los tres
 * estados del carrito (abierto, confirmado y cobrado), el aislamiento por app y el aviso en vivo.
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { DetalleCarrito, EventoCarrito, ProductoCarrito, PromocionCarrito } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/car-carritos/index.ts";
import { crearCarritos } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/car-carritos/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** El catalogo de prueba (lo que el consumidor responde): dos productos y una promocion. */
const CATALOGO: ProductoCarrito[] = [
  { id: "itm_1", nombre: "Empanada de carne", precio: 12000 },
  { id: "itm_2", nombre: "Jugo de mora", precio: 5000 },
];

/** Las promociones de prueba: el jugo lleva un 10 % y la empanada, un descuento fijo de 2.000. */
const PROMOCIONES: Record<string, PromocionCarrito[]> = {
  itm_1: [{ nombre: "Descuento de temporada", monto: 2000 }],
  itm_2: [{ nombre: "Diez de la empanada", porcentaje: 10 }],
};

/** La sesion de prueba: `x-usuario` dice quien es y `x-app` en que app actua. */
function sesionDe(req: Request): { id: string; claims: Record<string, unknown> } | null {
  const usuario = req.headers.get("x-usuario");
  if (!usuario) return null;
  return { id: usuario, claims: { iapp: req.headers.get("x-app") ?? "" } };
}

/** La cabecera de una peticion: quien es y en que app. */
const como = (usuario: string, iapp: string) => ({ "x-usuario": usuario, "x-app": iapp });

/** API de carrito sobre SQLite en memoria, con el catalogo, las promociones y la sala de avisos (el WebSocket). */
async function montar() {
  registry.secure(null);
  const db = sqliteDatabase();
  const eventos: EventoCarrito[] = [];
  const avisos: { tipo: string; datos: Record<string, unknown> }[] = [];
  const carritos = crearCarritos({
    db,
    cfg: { moneda: "COP" },
    services: {
      producto: (_iapp: string, iproducto: string) => CATALOGO.find((p) => p.id === iproducto) ?? null,
      busqueda: (_iapp: string, q: string) => CATALOGO.filter((p) => p.nombre.toLowerCase().includes(q.toLowerCase())),
      promociones: (_iapp: string, iproducto: string) => PROMOCIONES[iproducto] ?? [],
      sala: { publicar: (d: { tipo: string; datos: Record<string, unknown> }) => avisos.push(d) },
      alCambio: (evento: EventoCarrito) => eventos.push(evento),
    },
  });
  const router = createRouter([], { basePath: "/api", plugins: [carritos] });
  registry.secure({
    extract: sesionDe,
    permissions: () => ({ allowed: true, value: true }),
  });
  await router.seed();
  const cerrar = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar, eventos, avisos };
}

/** Agrega una linea al carrito y falla el test si la respuesta no es 200. */
async function agregar(router: Awaited<ReturnType<typeof montar>>["router"], cuerpo: Record<string, unknown>, iapp = "riogo24"): Promise<DetalleCarrito> {
  const r = await call(router, "POST", "carrito/s/agregar", { body: cuerpo, headers: como("ana", iapp) });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  return r.data as DetalleCarrito;
}

Deno.test("carrito: agregar una linea deja el carrito abierto con sus totales calculados por el server", async () => {
  const { router, cerrar } = await montar();
  const detalle = await agregar(router, { ichat: "chat_1", iproducto: "itm_1", cantidad: 2, notas: "sin cebolla" });
  assertEquals(detalle.carrito.estado, "abierto");
  assertEquals(detalle.carrito.ichat, "chat_1");
  assertEquals(detalle.carrito.subtotal, 24000);
  assertEquals(detalle.carrito.descuento, 2000);
  assertEquals(detalle.carrito.total, 22000);
  assertEquals(detalle.lineas.length, 1);
  assertEquals(detalle.lineas[0]?.nombre, "Empanada de carne");
  assertEquals(detalle.lineas[0]?.cantidad, 2);
  assertEquals(detalle.lineas[0]?.precio, 12000);
  assertEquals(detalle.lineas[0]?.descuento, 2000);
  assertEquals(detalle.lineas[0]?.total, 22000);
  assertEquals(detalle.lineas[0]?.notas, "sin cebolla");
  await cerrar();
});

Deno.test("carrito: el precio y el nombre los manda el catalogo, no quien llama", async () => {
  const { router, cerrar } = await montar();
  const detalle = await agregar(router, { ichat: "chat_2", iproducto: "itm_1", cantidad: 1, nombre: "Precio falso", precio: 1 });
  assertEquals(detalle.lineas[0]?.precio, 12000);
  assertEquals(detalle.lineas[0]?.nombre, "Empanada de carne");
  assertEquals(detalle.carrito.total, 10000);
  await cerrar();
});

Deno.test("carrito: la promocion del catalogo se descuenta de la linea (porcentaje y monto fijo)", async () => {
  const { router, cerrar } = await montar();
  const detalle = await agregar(router, { ichat: "chat_3", iproducto: "itm_2", cantidad: 2 });
  assertEquals(detalle.lineas[0]?.precio, 5000);
  assertEquals(detalle.lineas[0]?.descuento, 1000);
  assertEquals(detalle.lineas[0]?.total, 9000);
  assertEquals(detalle.carrito.subtotal, 10000);
  assertEquals(detalle.carrito.total, 9000);
  await cerrar();
});

Deno.test("carrito: el mismo carrito se acumula linea a linea (la conversacion manda)", async () => {
  const { router, cerrar } = await montar();
  await agregar(router, { ichat: "chat_4", iproducto: "itm_1", cantidad: 1 });
  const detalle = await agregar(router, { ichat: "chat_4", iproducto: "itm_2", cantidad: 1 });
  assertEquals(detalle.lineas.length, 2);
  assertEquals(detalle.carrito.subtotal, 17000);
  assertEquals(detalle.carrito.descuento, 2500);
  assertEquals(detalle.carrito.total, 14500);
  await cerrar();
});

Deno.test("carrito: modificar y quitar lineas recalcula los totales", async () => {
  const { router, cerrar } = await montar();
  const detalle = await agregar(router, { ichat: "chat_5", iproducto: "itm_1", cantidad: 2 });
  const linea = detalle.lineas[0];
  assert(linea);
  const mod = await call(router, "POST", "carrito/s/modificar", { body: { id: linea.id, cantidad: 3 }, headers: como("ana", "riogo24") });
  assertEquals(mod.status, 200, JSON.stringify(mod.data));
  assertEquals((mod.data as DetalleCarrito).carrito.subtotal, 36000);
  assertEquals((mod.data as DetalleCarrito).carrito.total, 34000);
  const quito = await call(router, "POST", "carrito/s/quitar", { body: { id: linea.id }, headers: como("ana", "riogo24") });
  assertEquals(quito.status, 200, JSON.stringify(quito.data));
  assertEquals((quito.data as DetalleCarrito).lineas.length, 0);
  assertEquals((quito.data as DetalleCarrito).carrito.total, 0);
  await cerrar();
});

Deno.test("carrito: el carrito va de abierto a confirmado a cobrado, y no vuelve atras", async () => {
  const { router, cerrar } = await montar();
  const detalle = await agregar(router, { ichat: "chat_6", iproducto: "itm_1", cantidad: 1 });
  const id = detalle.carrito.id;
  const confirmar = await call(router, "POST", "carrito/s/confirmar", { body: { id }, headers: como("ana", "riogo24") });
  assertEquals(confirmar.status, 200, JSON.stringify(confirmar.data));
  assertEquals((confirmar.data as { estado: string }).estado, "confirmado");
  const cobrar = await call(router, "POST", "carrito/s/cobrar", { body: { id }, headers: como("ana", "riogo24") });
  assertEquals(cobrar.status, 200, JSON.stringify(cobrar.data));
  assertEquals((cobrar.data as { estado: string }).estado, "cobrado");
  const otra = await call(router, "POST", "carrito/s/cobrar", { body: { id }, headers: como("ana", "riogo24") });
  assertEquals(otra.status, 400, JSON.stringify(otra.data));
  await cerrar();
});

Deno.test("carrito: un carrito confirmado ya no se edita", async () => {
  const { router, cerrar } = await montar();
  const detalle = await agregar(router, { ichat: "chat_7", iproducto: "itm_1", cantidad: 1 });
  const linea = detalle.lineas[0];
  assert(linea);
  await call(router, "POST", "carrito/s/confirmar", { body: { id: detalle.carrito.id }, headers: como("ana", "riogo24") });
  const mod = await call(router, "POST", "carrito/s/modificar", { body: { id: linea.id, cantidad: 5 }, headers: como("ana", "riogo24") });
  assertEquals(mod.status, 400, JSON.stringify(mod.data));
  await cerrar();
});

Deno.test("carrito: un carrito de otra app no existe (el aislamiento por iapp)", async () => {
  const { router, cerrar } = await montar();
  const detalle = await agregar(router, { ichat: "chat_8", iproducto: "itm_1", cantidad: 1 }, "riogo24");
  const otro = await call(router, "GET", "carrito?ichat=chat_8", { headers: como("ana", "otra-app") });
  assertEquals(otro.status, 404, JSON.stringify(otro.data));
  const cobro = await call(router, "POST", "carrito/s/cobrar", { body: { id: detalle.carrito.id }, headers: como("ana", "otra-app") });
  assertEquals(cobro.status, 404, JSON.stringify(cobro.data));
  await cerrar();
});

Deno.test("carrito: cada cambio se avisa en vivo (el WebSocket) y al consumidor", async () => {
  const { router, cerrar, eventos, avisos } = await montar();
  await agregar(router, { ichat: "chat_9", iproducto: "itm_1", cantidad: 1 });
  assertEquals(eventos.length, 1);
  assertEquals(eventos[0]?.tipo, "agregada");
  assertEquals(eventos[0]?.ichat, "chat_9");
  assertEquals(avisos.length, 1);
  assertEquals(avisos[0]?.tipo, "carrito");
  await cerrar();
});

Deno.test("carrito: la consulta de productos trae el precio y las promociones del catalogo", async () => {
  const { router, cerrar } = await montar();
  const r = await call(router, "GET", "carrito/s/productos?q=empanada", { headers: como("ana", "riogo24") });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  const productos = r.data as ProductoCarrito[];
  assertEquals(productos.length, 1);
  assertEquals(productos[0]?.precio, 12000);
  assertEquals(productos[0]?.promociones?.length, 1);
  assertEquals(productos[0]?.promociones?.[0]?.nombre, "Descuento de temporada");
  await cerrar();
});

Deno.test("carrito: la consulta devuelve el carrito de la conversacion con sus lineas", async () => {
  const { router, cerrar } = await montar();
  await agregar(router, { ichat: "chat_10", iproducto: "itm_1", cantidad: 1 });
  const r = await call(router, "GET", "carrito?ichat=chat_10", { headers: como("ana", "riogo24") });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  const detalle = r.data as DetalleCarrito;
  assertEquals(detalle.carrito.ichat, "chat_10");
  assertEquals(detalle.lineas.length, 1);
  await cerrar();
});
