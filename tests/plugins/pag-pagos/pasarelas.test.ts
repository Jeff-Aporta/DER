/**
 * Pruebas de las PASARELAS compartidas y su REPARTO por empresa (caja negra sobre el router real):
 *
 * - el CRUD de pasarelas, cuentas y valores de fabrica (con sus permisos `pasarelas.ver` y `pasarelas.administrar`);
 * - las llaves se guardan CIFRADAS: nunca vuelven en la respuesta, solo sale su mascara;
 * - el reparto se guarda ENTERO y sus pesos tienen que sumar el 100 %: 99,99 % y 100,01 % dan 422 y no guardan nada;
 * - una pasarela de efectivo no se borra, y tampoco una con enlaces vivos;
 * - el resumen dice el total cobrado y, por cuenta, lo recibido, los cobros y los porcentajes (real y pedido).
 */
import { assertEquals, assertStringIncludes } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { pagosServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
import type { RepartoGuardado, ResumenPagos } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** La configuracion de la prueba: el secreto de cifrado de las llaves y el proveedor simulado que aprueba. */
const CFG = {
  cifrado: { secreto: "secreto-de-pruebas-para-cifrar-las-llaves" },
  cuentas: { riogo24: { banco: "nequi", numero: "3001234567", tipo: "ahorro", titular: "Rio Go 24" } },
  proveedores: { simulado: { regla: "aprueba" } },
  proveedorTarjeta: "simulado",
};

/** Sesion sin JWT: `x-usuario` dice quien es y `x-app` en que app actua. */
function sesionDe(req: Request): { id: string; claims: Record<string, unknown> } | null {
  const usuario = req.headers.get("x-usuario");
  if (!usuario) return null;
  return { id: usuario, claims: { iapp: req.headers.get("x-app") ?? "" } };
}

/** La cabecera de una peticion: quien es y en que app. */
const como = (usuario: string, iapp = "riogo24") => ({ "x-usuario": usuario, "x-app": iapp });

/** API de pagos sobre SQLite en memoria, con la puerta de permisos del consumidor (`carla` no puede). */
async function montar() {
  registry.secure(null);
  const db = sqliteDatabase();
  const pagos = createServer(pagosServer, { db, cfg: CFG });
  const router = createRouter([], { basePath: "/api", plugins: [pagos] });
  registry.secure({
    extract: sesionDe,
    permissions: (info, action) => {
      if (info?.id === "carla") return { allowed: false, value: false, reason: `Sin permiso: ${action}` };
      return { allowed: true, value: true };
    },
  });
  await router.seed();
  const cerrar = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar };
}

/** Crea una pasarela y falla el test si la respuesta no es 200. */
async function crearPasarela(router: Awaited<ReturnType<typeof montar>>["router"], cuerpo: Record<string, unknown>): Promise<Record<string, unknown>> {
  const r = await call(router, "POST", "pagos/pasarela", { body: cuerpo, headers: como("ana") });
  assertEquals(r.status, 201, JSON.stringify(r.data));
  return r.data as Record<string, unknown>;
}

Deno.test("pasarelas: el CRUD guarda las llaves cifradas y solo devuelve la mascara", async () => {
  const { router, cerrar } = await montar();
  try {
    const creada = await crearPasarela(router, { metodo: "transferencia", proveedor: "manual", nombre: "Nequi de la casa", llaves: { publica: "pub_1234", secreta: "sec_5678" } });
    assertEquals(creada["metodo"], "transferencia");
    assertEquals(creada["llaves"], undefined, "las llaves no se devuelven");
    assertStringIncludes(String(creada["mascara"]), "5678");
    const lista = await call(router, "GET", "pagos/s/pasarelas", { headers: como("ana") });
    assertEquals(lista.status, 200);
    assertEquals((lista.data as unknown[]).length, 1);
    const una = await call(router, "GET", `pagos/pasarela/${String(creada["ipasarela"])}`, { headers: como("ana") });
    assertEquals(una.status, 200);
    assertEquals((una.data as Record<string, unknown>)["llaves"], undefined);
  } finally {
    await cerrar();
  }
});

Deno.test("pasarelas: sin el permiso `pasarelas.ver` no se ven y sin el de administrar no se crean", async () => {
  const { router, cerrar } = await montar();
  try {
    const lista = await call(router, "GET", "pagos/s/pasarelas", { headers: como("carla") });
    assertEquals(lista.status, 403);
    const crea = await call(router, "POST", "pagos/pasarela", { body: { metodo: "efectivo", proveedor: "manual", nombre: "Efectivo" }, headers: como("carla") });
    assertEquals(crea.status, 403);
  } finally {
    await cerrar();
  }
});

Deno.test("reparto: 99,99 % y 100,01 % dan 422 y no guardan nada", async () => {
  const { router, cerrar } = await montar();
  try {
    const a = await crearPasarela(router, { metodo: "transferencia", proveedor: "manual", nombre: "Cuenta A" });
    const b = await crearPasarela(router, { metodo: "transferencia", proveedor: "manual", nombre: "Cuenta B" });
    const repartos = [{ ipasarela: a["ipasarela"], peso_bp: 5000 }, { ipasarela: b["ipasarela"], peso_bp: 4999 }];
    const corto = await call(router, "POST", "pagos/s/reparto", { body: { iempresa: "empresa-1", repartos: repartos }, headers: como("ana") });
    assertEquals(corto.status, 422);
    const largo = await call(router, "POST", "pagos/s/reparto", { body: { iempresa: "empresa-1", repartos: [{ ipasarela: a["ipasarela"], peso_bp: 5001 }, { ipasarela: b["ipasarela"], peso_bp: 5000 }] }, headers: como("ana") });
    assertEquals(largo.status, 422);
    const guardados = await call(router, "GET", "pagos/s/repartos", { headers: como("ana") });
    assertEquals(guardados.status, 200);
    assertEquals((guardados.data as unknown[]).length, 0, "no se guarda nada si los pesos no suman el 100 %");
  } finally {
    await cerrar();
  }
});

Deno.test("reparto: guardado entero, con el 100 % de los pesos", async () => {
  const { router, cerrar } = await montar();
  try {
    const a = await crearPasarela(router, { metodo: "transferencia", proveedor: "manual", nombre: "Cuenta A" });
    const b = await crearPasarela(router, { metodo: "transferencia", proveedor: "manual", nombre: "Cuenta B" });
    const guardado = await call(router, "POST", "pagos/s/reparto", { body: { iempresa: "empresa-1", repartos: [{ ipasarela: a["ipasarela"], peso_bp: 7000 }, { ipasarela: b["ipasarela"], peso_bp: 3000 }] }, headers: como("ana") });
    assertEquals(guardado.status, 200, JSON.stringify(guardado.data));
    const reparto = guardado.data as RepartoGuardado;
    assertEquals(reparto.repartos.length, 2);
    assertEquals(reparto.repartos.find((r) => r.ipasarela === a["ipasarela"])?.peso_bp, 7000);
    // el reparto se guarda entero: si se manda otra vez sin una pasarela, esa ya no esta
    const otro = await call(router, "POST", "pagos/s/reparto", { body: { iempresa: "empresa-1", repartos: [{ ipasarela: a["ipasarela"], peso_bp: 10000 }] }, headers: como("ana") });
    assertEquals(otro.status, 200, JSON.stringify(otro.data));
    const guardados = await call(router, "GET", "pagos/s/repartos", { headers: como("ana") });
    assertEquals((guardados.data as unknown[]).length, 1);
  } finally {
    await cerrar();
  }
});

Deno.test("pasarelas: el efectivo no se borra y una pasarela con enlaces vivos tampoco", async () => {
  const { router, cerrar } = await montar();
  try {
    const efectivo = await crearPasarela(router, { metodo: "efectivo", proveedor: "manual", nombre: "Efectivo" });
    const conEnlace = await crearPasarela(router, { metodo: "transferencia", proveedor: "manual", nombre: "Cuenta con enlace" });
    const libre = await crearPasarela(router, { metodo: "transferencia", proveedor: "manual", nombre: "Cuenta libre" });
    const intento = await call(router, "POST", "pagos/intento", { body: { metodo: "transferencia", monto: 10000, iempresa: "empresa-1", ipasarela: conEnlace["ipasarela"] }, headers: como("ana") });
    assertEquals(intento.status, 200, JSON.stringify(intento.data));
    assertEquals((intento.data as Record<string, unknown>)["estado"], "pendiente", "el enlace sigue vivo");
    const borraEfectivo = await call(router, "DELETE", `pagos/pasarela/${String(efectivo["ipasarela"])}`, { headers: como("ana") });
    assertEquals(borraEfectivo.status, 409);
    const borraConEnlace = await call(router, "DELETE", `pagos/pasarela/${String(conEnlace["ipasarela"])}`, { headers: como("ana") });
    assertEquals(borraConEnlace.status, 409);
    const borraLibre = await call(router, "DELETE", `pagos/pasarela/${String(libre["ipasarela"])}`, { headers: como("ana") });
    assertEquals(borraLibre.status, 200, JSON.stringify(borraLibre.data));
  } finally {
    await cerrar();
  }
});

Deno.test("resumen: el total cobrado y, por cuenta, lo recibido y los porcentajes", async () => {
  const { router, cerrar } = await montar();
  try {
    const pasarela = await crearPasarela(router, { metodo: "linea", proveedor: "simulado", nombre: "Tarjeta" });
    const intento = await call(router, "POST", "pagos/intento", { body: { metodo: "tarjeta", monto: 25000, iempresa: "empresa-1", ipasarela: pasarela["ipasarela"] }, headers: como("ana") });
    assertEquals(intento.status, 200, JSON.stringify(intento.data));
    await call(router, "POST", "pagos/s/reparto", { body: { iempresa: "empresa-1", repartos: [{ ipasarela: pasarela["ipasarela"], peso_bp: 10000 }] }, headers: como("ana") });
    const resumen = await call(router, "GET", "pagos/s/resumen?iempresa=empresa-1", { headers: como("ana") });
    assertEquals(resumen.status, 200, JSON.stringify(resumen.data));
    const datos = resumen.data as ResumenPagos;
    assertEquals(datos.total, 25000);
    assertEquals(datos.cobros, 1);
    assertEquals(datos.cuentas.length, 1);
    const cuenta = datos.cuentas[0];
    assertEquals(cuenta?.recibido, 25000);
    assertEquals(cuenta?.cobros, 1);
    assertEquals(cuenta?.pct_real, 100);
    assertEquals(cuenta?.pct_pedido, 100);
    assertEquals(cuenta?.nombre, "Tarjeta");
  } finally {
    await cerrar();
  }
});

Deno.test("cuentas: una cuenta necesita el numero de la cuenta o la llave Bre-B", async () => {
  const { router, cerrar } = await montar();
  try {
    const pasarela = await crearPasarela(router, { metodo: "transferencia", proveedor: "manual", nombre: "Cuenta A" });
    const sinDatos = await call(router, "POST", "pagos/cuenta", { body: { ipasarela: pasarela["ipasarela"], banco: "nequi" }, headers: como("ana") });
    assertEquals(sinDatos.status, 400);
    const conLlave = await call(router, "POST", "pagos/cuenta", { body: { ipasarela: pasarela["ipasarela"], banco: "nequi", breb_tipo: "llave", breb_valor: "llave-de-prueba" }, headers: como("ana") });
    assertEquals(conLlave.status, 201, JSON.stringify(conLlave.data));
    assertEquals((conLlave.data as Record<string, unknown>)["metodo"], "transferencia");
  } finally {
    await cerrar();
  }
});

Deno.test("valores de fabrica: uno por proveedor, con su comision y su documentacion", async () => {
  const { router, cerrar } = await montar();
  try {
    const valor = await call(router, "POST", "pagos/valor", { body: { proveedor: "wompi", pct_bp: 350, iva_bp: 190, fijo: 0, url_doc: "https://ejemplo.local/wompi" }, headers: como("ana") });
    assertEquals(valor.status, 201, JSON.stringify(valor.data));
    assertEquals((valor.data as Record<string, unknown>)["pct_bp"], 350);
    const lista = await call(router, "GET", "pagos/s/valores", { headers: como("ana") });
    assertEquals(lista.status, 200);
    assertEquals((lista.data as unknown[]).length, 1);
  } finally {
    await cerrar();
  }
});
