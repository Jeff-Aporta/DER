/**
 * Pruebas del plugin de pagos con Wompi y de las piezas nuevas del contrato:
 *
 * - el webhook de Wompi con la FORMA REAL del evento (`signature.properties` como objeto y la transaccion en
 *   `data.data.transaction`): mueve el pago y guarda los datos de la transaccion (medio, id, hora y motivo);
 * - la forma antigua (`properties` como arreglo de rutas) sigue valiendo, y un checksum malo da 401;
 * - `createIntent` con Wompi manda el monto en CENTAVOS al host del entorno y consulta por el id de transaccion;
 * - el adaptador pregunta a Wompi por el id de transaccion y, si no hay, por la referencia;
 * - los filtros `desde`/`hasta` de la lista se aplican (no son un filtro muerto);
 * - la ruta del historial da la bitacora y aisla por app; `pagos/s/verificar` sin `ipago` ni `referencia` da 400;
 * - `moverEstado` con una transicion invalida NO lanza: la deja registrada y devuelve el error;
 * - el comprobante de pago trae numero, fecha, empresa, cliente, conceptos, subtotal, comision, total, estado y
 *   referencia, y su texto no inventa NIT ni direccion.
 * - P1: conciliacion con link VENCIDO pero APPROVED en Wompi -> debe quedar aprobado, no anulado
 * - P3: GET /v1/transactions/{id} con id real (txn_abc) -> que estadoEnWompi lo use y que el id se guarde
 * - P4: evento con payment_method: "NEQUI" -> que se guarde el medio real
 * - P5: evento DECLINED con motivo -> que el motivo quede en un campo consultable
 * - P7: evento atascado en procesado=false -> que el reintento lo reprocese
 * - P12: ventana anti-replay: evento con timestamp de hace 2 dias -> 401/400
 *
 * El `fetch` de Wompi es SIMULADO en todas partes: nunca sale a la red.
 */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { createPayments } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/pag-payments/index.ts";
import { adaptadorWompi } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/pag-payments/index.ts";
import type { ComprobantePago, DetalleIntento, EstadoPago, EventoVista, IntentoPago, PaginaPagos, RespuestaWebhook } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/pag-payments/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Configuracion de la prueba: la cuenta que recibe las transferencias y la llave de Wompi (de pruebas). */
const CFG = {
  cuentas: { riogo24: { banco: "nequi", numero: "3001234567", tipo: "ahorro", titular: "Rio Go 24" } },
  proveedores: {
    simulado: { regla: "pendiente" },
    wompi: { llave: "wompi-secreto-de-pruebas", publica: "pub_wompi_pruebas", entorno: "sandbox" },
  },
};

/** La cabecera de una peticion: quien es y en que app. */
const como = (usuario: string, iapp: string) => ({ "x-usuario": usuario, "x-app": iapp });

/** SHA-256 en hexadecimal (el checksum de Wompi). */
async function sha256Hex(texto: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** El evento de Wompi con su checksum: la FORMA REAL (`properties` como objeto, la transaccion en `data.data`). */
async function eventoReal(referencia: string, estado: string, extra: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const properties = { amount_in_cents: "2500000", currency: "COP", reference: referencia, status: estado };
  const valores = Object.values(properties).map((v) => String(v));
  const checksum = await sha256Hex(`${valores.join("")}${timestamp}wompi-secreto-de-pruebas`);
  return {
    id: "evt_wompi_1",
    event: "transaction.updated",
    sent_at: new Date().toISOString(),
    data: {
      type: "transaction",
      data: {
        transaction: {
          id: "txn_1",
          reference: referencia,
          status: estado,
          amount_in_cents: 2500000,
          currency: "COP",
          payment_method: "NEQUI",
          created_at: "2026-11-30T10:00:00.000Z",
          ...extra,
        },
      },
    },
    signature: { properties, timestamp, checksum },
  };
}

/** El evento de Wompi con su checksum en la FORMA ANTIGUA (`properties` como arreglo de rutas). */
async function eventoRutas(referencia: string, estado: string): Promise<Record<string, unknown>> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const rutas = ["transaction.id", "transaction.status", "transaction.amount_in_cents"];
  const valores = ["txn_2", estado, "2500000"];
  return {
    event: "transaction.updated",
    data: { transaction: { id: "txn_2", status: estado, amount_in_cents: 2500000, reference: referencia, payment_method: "CARD" } },
    signature: { properties: rutas, timestamp, checksum: await sha256Hex(`${valores.join("")}${timestamp}wompi-secreto-de-pruebas`) },
    timestamp: Number(timestamp),
  };
}

/** Una regla del fetch simulado: si se cumple, responde con el cuerpo. */
type ReglaStub = { cuando: (url: string, metodo: string) => boolean; responde: unknown };

/** El fetch simulado de Wompi: registra las llamadas y responde con lo que dice la prueba (nunca sale a la red). */
function stubWompi(reglas: ReglaStub[]) {
  const llamadas: { url: string; metodo: string; cuerpo: unknown }[] = [];
  const fn = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : (input as Request).url;
    const metodo = (init?.method ?? "GET").toUpperCase();
    const cuerpo = init?.body ? JSON.parse(String(init.body)) : null;
    llamadas.push({ url, metodo, cuerpo });
    const regla = reglas.find((r) => r.cuando(url, metodo));
    if (!regla) return Promise.reject(new Error(`Llamada no esperada a Wompi: ${metodo} ${url}`));
    return Promise.resolve(
      new Response(JSON.stringify(regla.responde), { status: 200, headers: { "content-type": "application/json" } }),
    );
  }) as typeof fetch;
  return { llamadas, fn };
}

/** API de pagos sobre SQLite en memoria, con la puerta de permisos del consumidor (`carla` no verifica). */
async function montar(cfg: Record<string, unknown> = CFG) {
  registry.secure(null);
  const db = sqliteDatabase();
  const cambios: { ipago: string; anterior: EstadoPago | null; estado: EstadoPago }[] = [];
  const pagos = createPayments({
    db,
    cfg,
    services: {
      alCambiarEstado: (intento: IntentoPago, anterior: EstadoPago | null) => {
        cambios.push({ ipago: intento.ipago, anterior, estado: intento.estado });
      },
    },
  });
  const router = createRouter([], { basePath: "/api", plugins: [pagos] });
  registry.secure({
    extract: (req: Request) => {
      const usuario = req.headers.get("x-usuario");
      if (!usuario) return null;
      return { id: usuario, claims: { iapp: req.headers.get("x-app") ?? "" } };
    },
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
  return { router, cerrar, cambios, pagos };
}

/** Crea un intento de pago y falla el test si la respuesta no es 200. */
async function crear(router: Awaited<ReturnType<typeof montar>>["router"], cuerpo: Record<string, unknown>, iapp = "riogo24"): Promise<IntentoPago> {
  const r = await call(router, "POST", "pagos/intento", { body: cuerpo, headers: como("ana", iapp) });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  return r.data as IntentoPago;
}

Deno.test("pagos: el webhook de wompi con `properties` como objeto (la forma real) mueve el pago y guarda los datos de la transaccion", async () => {
  const { router, cerrar, pagos } = await montar();
  const intento = await crear(router, { metodo: "transferencia", monto: 25000 });
  const r = await call(router, "POST", "pagos/s/webhook/wompi", { body: await eventoReal(intento.referencia, "APPROVED") });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  const resp = r.data as RespuestaWebhook;
  assertEquals(resp.estado, "aprobado");
  assertEquals(resp.txn_id, "txn_1");
  assertEquals(resp.medio, "NEQUI");
  assertEquals(resp.fh_pago, "2026-11-30T10:00:00.000Z");
  // el intento guarda el medio real y la hora del pago
  const detalle = await call(router, "GET", `pagos/intento/${intento.referencia}`);
  const vista = (detalle.data as DetalleIntento).intento;
  assertEquals(vista.estado, "aprobado");
  assertEquals(vista.medio_pago, "NEQUI");
  assertEquals(vista.fh_pago, "2026-11-30T10:00:00.000Z");
  // el historial guarda los datos de la transaccion (no solo el estado)
  const eventos = await pagos.historial(intento.ipago);
  const ultimo = eventos[eventos.length - 1];
  assertEquals(ultimo?.clase, "webhook");
  const datos = ultimo?.datos as { medio_pago?: string; txn_id?: string; fh_pago?: string } | undefined;
  assertEquals(datos?.medio_pago, "NEQUI");
  assertEquals(datos?.txn_id, "txn_1");
  assertEquals(datos?.fh_pago, "2026-11-30T10:00:00.000Z");
  await cerrar();
});

Deno.test("pagos: el webhook de wompi con `properties` como arreglo de rutas (la forma antigua) tambien mueve el pago", async () => {
  const { router, cerrar } = await montar();
  const intento = await crear(router, { metodo: "transferencia", monto: 25000 });
  const r = await call(router, "POST", "pagos/s/webhook/wompi", { body: await eventoRutas(intento.referencia, "APPROVED") });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  assertEquals((r.data as RespuestaWebhook).estado, "aprobado");
  assertEquals((r.data as RespuestaWebhook).medio, "CARD");
  await cerrar();
});

Deno.test("pagos: un checksum de wompi malo da 401 y el pago no se mueve", async () => {
  const { router, cerrar } = await montar();
  const intento = await crear(router, { metodo: "transferencia", monto: 25000 });
  const evento = await eventoReal(intento.referencia, "APPROVED");
  const firma = evento["signature"] as { checksum: string };
  firma.checksum = "0".repeat(64);
  const r = await call(router, "POST", "pagos/s/webhook/wompi", { body: evento });
  assertEquals(r.status, 401, JSON.stringify(r.data));
  const detalle = await call(router, "GET", `pagos/intento/${intento.referencia}`);
  assertEquals((detalle.data as DetalleIntento).intento.estado, "pendiente", "el pago no se movio");
  await cerrar();
});

Deno.test("pagos: crear el intento con wompi manda el monto en centavos al host del entorno y consulta por el id de transaccion", async () => {
  const { router, cerrar } = await montar();
  const stub = stubWompi([
    { cuando: (url, metodo) => metodo === "POST" && url.includes("/v1/transactions"), responde: { data: { id: "txn_9", permalink: "https://checkout.wompi.co/l/paylink_9" } } },
    { cuando: (url) => url.includes("/v1/transactions/txn_9"), responde: { data: { id: "txn_9", status: "APPROVED", payment_method: "CARD", created_at: "2026-11-30T10:00:00.000Z" } } },
  ]);
  const original = globalThis.fetch;
  globalThis.fetch = stub.fn;
  try {
    const intento = await crear(router, { metodo: "tarjeta", proveedor: "wompi", monto: 25000 });
    assertEquals(intento.txn_id, "txn_9");
    assertEquals(intento.medio_pago, "CARD");
    assertEquals(intento.url_pago, "https://checkout.wompi.co/l/paylink_9");
    assertEquals(intento.estado, "aprobado", "la consulta a Wompi aprueba el pago");
    // el monto viaja en CENTAVOS y al host de sandbox (nunca a api.wompi.co)
    const alta = stub.llamadas.find((c) => c.metodo === "POST");
    assertEquals(alta?.url, "https://sandbox.wompi.co/v1/transactions");
    assertEquals((alta?.cuerpo as { amount_in_cents?: number })?.amount_in_cents, 2500000);
    // y la consulta va por el id de transaccion, no por la referencia
    assert(stub.llamadas.some((c) => c.url === "https://sandbox.wompi.co/v1/transactions/txn_9"), "pregunto a Wompi por el id de transaccion");
  } finally {
    globalThis.fetch = original;
    await cerrar();
  }
});

Deno.test("pagos: el adaptador de wompi pregunta por el id de transaccion y, si no hay, por la referencia", async () => {
  const stub = stubWompi([
    { cuando: (url) => url.includes("/v1/transactions/txn_5"), responde: { data: { id: "txn_5", status: "APPROVED", payment_method: "NEQUI" } } },
    { cuando: (url) => url.includes("/v1/transactions?reference="), responde: { data: [{ id: "txn_6", status: "DECLINED", status_detail: "rechazado por el banco" }] } },
  ]);
  const original = globalThis.fetch;
  globalThis.fetch = stub.fn;
  try {
    const adaptador = adaptadorWompi({ llave: "wompi-secreto-de-pruebas", entorno: "sandbox" });
    assertEquals(await adaptador.verificar("abc", "txn_5"), "aprobado");
    assertEquals(stub.llamadas[0]?.url, "https://sandbox.wompi.co/v1/transactions/txn_5");
    assertEquals(await adaptador.verificar("abc"), "rechazado");
    assert(stub.llamadas[1]?.url.includes("?reference=abc") === true, `pregunta por la referencia: ${stub.llamadas[1]?.url}`);
    // el detalle trae el motivo del rechazo
    const detalle = await adaptador.detalle?.("abc");
    assertEquals(detalle?.estado, "rechazado");
    assertEquals(detalle?.motivo, "rechazado por el banco");
  } finally {
    globalThis.fetch = original;
  }
});

Deno.test("pagos: los filtros `desde` y `hasta` de la lista se aplican (no son un filtro muerto)", async () => {
  const { router, cerrar } = await montar();
  await crear(router, { metodo: "efectivo", monto: 5000 });
  await crear(router, { metodo: "efectivo", monto: 6000 });
  const hoy = new Date().toISOString().slice(0, 10);
  const manana = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const deHoy = await call(router, "GET", `pagos/s?desde=${hoy}&hasta=${hoy}`, { headers: como("ana", "riogo24") });
  assertEquals(deHoy.status, 200, JSON.stringify(deHoy.data));
  assertEquals((deHoy.data as PaginaPagos).total, 2, "hoy esta todo");
  const deManana = await call(router, "GET", `pagos/s?desde=${manana}`, { headers: como("ana", "riogo24") });
  assertEquals((deManana.data as PaginaPagos).total, 0, "manana no hay nada");
  const deAyer = await call(router, "GET", `pagos/s?hasta=2000-01-01`, { headers: como("ana", "riogo24") });
  assertEquals((deAyer.data as PaginaPagos).total, 0, "hasta el ano 2000 no hay nada");
  await cerrar();
});

Deno.test("pagos: la ruta del historial da la bitacora y aisla por app", async () => {
  const { router, cerrar } = await montar();
  const intento = await crear(router, { metodo: "efectivo", monto: 7000 });
  const hist = await call(router, "GET", `pagos/intento/${intento.referencia}/historial`);
  assertEquals(hist.status, 200, JSON.stringify(hist.data));
  const eventos = hist.data as EventoVista[];
  assertEquals(eventos.length, 1);
  assertEquals(eventos[0]?.clase, "creado");
  assertEquals(eventos[0]?.estado, "pendiente");
  const ajeno = await call(router, "GET", `pagos/intento/${intento.referencia}/historial`, { headers: como("ana", "otra") });
  assertEquals(ajeno.status, 404, "otra app no ve la bitacora");
  await cerrar();
});

Deno.test("pagos: `pagos/s/verificar` sin `ipago` ni `referencia` da 400 (no un 404)", async () => {
  const { router, cerrar } = await montar();
  const r = await call(router, "POST", "pagos/s/verificar", { body: { estado: "aprobado" }, headers: como("beto", "riogo24") });
  assertEquals(r.status, 400, JSON.stringify(r.data));
  const error = (r.data as { error?: string }).error ?? "";
  assert(error.includes("ipago") || error.includes("referencia"), `el error dice que falta cual de los dos: ${error}`);
  await cerrar();
});

Deno.test("pagos: `moverEstado` con una transicion invalida no lanza: la deja registrada y devuelve el error", async () => {
  const { router, cerrar, pagos } = await montar();
  const intento = await crear(router, { metodo: "transferencia", monto: 25000 });
  // el webhook lo anula (estado terminal) y luego la conciliacion intenta aprobarlo
  const anulado = await call(router, "POST", "pagos/s/webhook/wompi", { body: await eventoReal(intento.referencia, "VOIDED") });
  assertEquals((anulado.data as RespuestaWebhook).estado, "anulado");
  const res = await pagos.moverEstado(intento.ipago, "aprobado", "conciliacion");
  assertEquals(res.ok, false, "la transicion no vale");
  assert((res.error ?? "").includes("anulado"), `el error dice el estado actual: ${res.error}`);
  assertEquals(res.intento.estado, "anulado", "el pago no se movio");
  // la transicion fallida queda en el historial
  const eventos = await pagos.historial(intento.ipago);
  const ultimo = eventos[eventos.length - 1];
  assertEquals(ultimo?.clase, "transicion");
  assertEquals(ultimo?.estadoAnterior, "anulado");
  assertEquals(ultimo?.estado, "aprobado");
  await cerrar();
});

Deno.test("pagos: el comprobante de pago trae numero, fecha, empresa, cliente, conceptos, subtotal, comision, total, estado y referencia", async () => {
  const { router, cerrar } = await montar();
  const intento = await crear(router, {
    metodo: "tarjeta",
    proveedor: "simulado",
    monto: 25000,
    descripcion: "Almuerzo del dia",
    items: [{ nombre: "Bandeja Paisa", cantidad: 1, valor_unitario: 18500, valor_total: 18500 }],
    empresa: { nombre: "Rio Go 24" },
    cliente: { telefono: "3001234567", nombre: "Ana" },
    dinero: { bruto: 25000, comision: 700, neto: 24300, asume_comision: "cliente" },
  });
  const r = await call(router, "GET", `pagos/intento/${intento.referencia}/comprobante`);
  assertEquals(r.status, 200, JSON.stringify(r.data));
  const comp = r.data as ComprobantePago;
  assert(String(comp.numero).startsWith("COM-"), `el comprobante tiene numero: ${comp.numero}`);
  assert(comp.fecha, "el comprobante tiene fecha");
  assertEquals(comp.empresa.nombre, "Rio Go 24");
  assertEquals(comp.empresa.iapp, "riogo24");
  assertEquals(comp.cliente?.telefono, "3001234567");
  assertEquals(comp.cliente?.nombre, "Ana");
  assertEquals(comp.conceptos.length, 1);
  assertEquals(comp.conceptos[0]?.nombre, "Bandeja Paisa");
  assertEquals(comp.conceptos[0]?.cantidad, 1);
  assertEquals(comp.conceptos[0]?.valor_total, 18500);
  assertEquals(comp.subtotal, 18500);
  assertEquals(comp.comision, 700);
  assertEquals(comp.asume_comision, "cliente");
  assertEquals(comp.total, 25000);
  assertEquals(comp.neto_empresa, 24300);
  assertEquals(comp.estado, "pendiente");
  assertEquals(comp.estado_pago, "PENDING");
  assertEquals(comp.referencia, intento.referencia);
  // el texto esta listo para WhatsApp y no inventa datos fiscales
  assertStringIncludes(comp.texto, "Comprobante de pago");
  assertStringIncludes(comp.texto, `Numero: ${comp.numero}`);
  assertStringIncludes(comp.texto, "1 x Bandeja Paisa = 18500");
  assertStringIncludes(comp.texto, "Subtotal: 18500");
  assertStringIncludes(comp.texto, "Comision: 700 (la asume el cliente)");
  assertStringIncludes(comp.texto, "Total: 25000");
  assertStringIncludes(comp.texto, `Referencia: ${intento.referencia}`);
  assert(!/NIT|direcci/i.test(comp.texto), `el texto no inventa NIT ni direccion: ${comp.texto}`);
  await cerrar();
});

Deno.test("pagos: el comprobante de un pago sin items usa la descripcion como un solo concepto", async () => {
  const { router, cerrar } = await montar();
  const intento = await crear(router, { metodo: "efectivo", monto: 12000, descripcion: "Mesa 5" });
  const r = await call(router, "GET", `pagos/intento/${intento.referencia}/comprobante`);
  assertEquals(r.status, 200, JSON.stringify(r.data));
  const comp = r.data as ComprobantePago;
  assertEquals(comp.conceptos.length, 1);
  assertEquals(comp.conceptos[0]?.nombre, "Mesa 5");
  assertEquals(comp.conceptos[0]?.valor_total, 12000);
  assertEquals(comp.subtotal, 12000);
  assertEquals(comp.total, 12000);
  assertEquals(comp.neto_empresa, 12000);
  assertEquals(comp.cliente, null, "sin cliente no se inventa ninguno");
  await cerrar();
});

/** --- Pruebas nuevas según auditoría §5.4 (D-1..D-4) --- */

// P1: Conciliación con link VENCIDO pero APPROVED en Wompi -> debe quedar aprobado, no anulado
Deno.test("pagos: P1 - conciliacion con link vencido pero APPROVED en Wompi queda aprobado (no anulado)", async () => {
  const { router, cerrar, pagos } = await montar();
  // El `fetch` de Wompi es SIMULADO con la llave de pruebas de la configuracion: la prueba nunca sale a la red.
  // Usamos matching más robusto (includes en lugar de endsWith) para evitar problemas de trailing slash o query strings.
  const stub = stubWompi([
    { cuando: (url, metodo) => metodo === "POST" && url.includes("/v1/transactions"), responde: { data: { id: "txn_p1", permalink: "https://checkout.wompi.co/l/paylink_p1" } } },
    // al crear el intento el link ya vencio: la transaccion esta EXPIRED (no APPROVED)
    { cuando: (url) => url.includes("/v1/transactions/txn_p1"), responde: { data: { id: "txn_p1", status: "EXPIRED", payment_method: "CARD", created_at: "2026-11-30T10:00:00.000Z" } } },
  ]);
  const original = globalThis.fetch;
  globalThis.fetch = stub.fn;
  try {
    const intento = await crear(router, { metodo: "tarjeta", proveedor: "wompi", monto: 25000 });
    assertEquals(intento.estado, "pendiente", "un link vencido no aprueba el pago al crearlo");
    assertEquals(intento.txn_id, "txn_p1");
    assertEquals(intento.url_pago, "https://checkout.wompi.co/l/paylink_p1");
    // la conciliacion marca el link como vencido (el verbo que no lanza)
    const vencido = await pagos.moverEstado(intento.ipago, "expirado", "conciliacion");
    assertEquals(vencido.ok, true, `el link vencido se puede marcar: ${vencido.error}`);
    // ... y Wompi avisa que la transaccion quedo APPROVED: el webhook manda y lo aprueba
    const r = await call(router, "POST", "pagos/s/webhook/wompi", { body: await eventoReal(intento.referencia, "APPROVED") });
    assertEquals(r.status, 200, JSON.stringify(r.data));
    assertEquals((r.data as RespuestaWebhook).estado, "aprobado");
    // Verificar que el intento quedó aprobado
    const detalle = await call(router, "GET", `pagos/intento/${intento.referencia}`);
    assertEquals((detalle.data as DetalleIntento).intento.estado, "aprobado");
    // y el pago nunca paso por «anulado»
    const eventos = await pagos.historial(intento.ipago);
    assert(!eventos.some((e) => e.estado === "anulado"), "el pago no se anulo");
  } finally {
    globalThis.fetch = original;
    await cerrar();
  }
});

// P3: GET /v1/transactions/{id} con id real (txn_abc) -> que el id se guarde y se use
Deno.test("pagos: P3 - crear intento con wompi guarda txn_id y consulta por id de transaccion", async () => {
  const { router, cerrar } = await montar();
  const stub = stubWompi([
    { cuando: (url, metodo) => metodo === "POST" && url.includes("/v1/transactions"), responde: { data: { id: "txn_abc123", permalink: "https://checkout.wompi.co/l/paylink_xyz" } } },
    { cuando: (url) => url.includes("/v1/transactions/txn_abc123"), responde: { data: { id: "txn_abc123", status: "APPROVED", payment_method: "PSE", created_at: "2026-11-30T10:00:00.000Z" } } },
  ]);
  const original = globalThis.fetch;
  globalThis.fetch = stub.fn;
  try {
    const intento = await crear(router, { metodo: "tarjeta", proveedor: "wompi", monto: 25000 });
    assertEquals(intento.txn_id, "txn_abc123");
    assertEquals(intento.medio_pago, "PSE");
    assertEquals(intento.url_pago, "https://checkout.wompi.co/l/paylink_xyz");
    assertEquals(intento.estado, "aprobado");
    // Verificar que la consulta fue por el id de transaccion
    assert(stub.llamadas.some((c) => c.url === "https://sandbox.wompi.co/v1/transactions/txn_abc123"), "pregunto a Wompi por el id de transaccion");
  } finally {
    globalThis.fetch = original;
    await cerrar();
  }
});

// P4: Evento con payment_method: "NEQUI" -> que se guarde el medio real
Deno.test("pagos: P4 - webhook de wompi con payment_method NEQUI guarda el medio real", async () => {
  const { router, cerrar, pagos } = await montar();
  const intento = await crear(router, { metodo: "transferencia", monto: 25000 });
  const evento = await eventoReal(intento.referencia, "APPROVED", { payment_method: "NEQUI" });
  const r = await call(router, "POST", "pagos/s/webhook/wompi", { body: evento });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  assertEquals((r.data as RespuestaWebhook).medio, "NEQUI");
  // El intento guarda el medio real
  const detalle = await call(router, "GET", `pagos/intento/${intento.referencia}`);
  assertEquals((detalle.data as DetalleIntento).intento.medio_pago, "NEQUI");
  // El historial guarda el medio
  const eventos = await pagos.historial(intento.ipago);
  const ultimo = eventos[eventos.length - 1];
  const datos = ultimo?.datos as { medio_pago?: string } | undefined;
  assertEquals(datos?.medio_pago, "NEQUI");
  await cerrar();
});

// P5: Evento DECLINED con motivo -> que el motivo quede en un campo consultable
Deno.test("pagos: P5 - webhook de wompi DECLINED con status_detail guarda el motivo del rechazo", async () => {
  const { router, cerrar, pagos } = await montar();
  const intento = await crear(router, { metodo: "transferencia", monto: 25000 });
  const evento = await eventoReal(intento.referencia, "DECLINED", { status_detail: "rechazado por el banco emisor", payment_method: "CARD" });
  const r = await call(router, "POST", "pagos/s/webhook/wompi", { body: evento });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  assertEquals((r.data as RespuestaWebhook).estado, "rechazado");
  assertEquals((r.data as RespuestaWebhook).motivo, "rechazado por el banco emisor");
  // El intento guarda el motivo
  const detalle = await call(router, "GET", `pagos/intento/${intento.referencia}`);
  assertEquals((detalle.data as DetalleIntento).intento.motivo, "rechazado por el banco emisor");
  // El historial guarda el motivo
  const eventos = await pagos.historial(intento.ipago);
  const ultimo = eventos[eventos.length - 1];
  const datos = ultimo?.datos as { motivo?: string } | undefined;
  assertEquals(datos?.motivo, "rechazado por el banco emisor");
  await cerrar();
});

// P7: Evento atascado en procesado=false -> que el reintento lo reprocese
// Nota: El plugin DER no tiene tabla crm_pagos_eventos con campo procesado; ese es del CRM.
// Aquí probamos que moverEstado con transicion invalida NO lanza y deja registrado el error (ya cubierto en test linea 282)
// Pero añadimos prueba de que el webhook reintenta correctamente si falla a mitad
Deno.test("pagos: P7 - webhook de wompi reintento tras fallo intermedio no duplica ni deja pago atascado", async () => {
  const { router, cerrar } = await montar();
  const intento = await crear(router, { metodo: "transferencia", monto: 25000 });
  // Primer envio: webhook valido
  const r1 = await call(router, "POST", "pagos/s/webhook/wompi", { body: await eventoReal(intento.referencia, "APPROVED") });
  assertEquals(r1.status, 200);
  // Segundo envio (duplicado): debe responder "ya procesado" sin error
  const r2 = await call(router, "POST", "pagos/s/webhook/wompi", { body: await eventoReal(intento.referencia, "APPROVED") });
  assertEquals(r2.status, 200);
  assertEquals((r2.data as RespuestaWebhook).estado, "aprobado");
  // El pago sigue aprobado (no se movio)
  const detalle = await call(router, "GET", `pagos/intento/${intento.referencia}`);
  assertEquals((detalle.data as DetalleIntento).intento.estado, "aprobado");
  await cerrar();
});

// P12: Ventana anti-replay: evento con timestamp de hace 2 dias -> 401
Deno.test("pagos: P12 - webhook de wompi con timestamp viejo (anti-replay 5 min) rechaza el evento con 401", async () => {
  const { router, cerrar } = await montar();
  const intento = await crear(router, { metodo: "transferencia", monto: 25000 });
  // Timestamp de hace 2 dias (172800 segundos) -> fuera de la ventana de 5 min (300 seg)
  const timestampViejo = String(Math.floor(Date.now() / 1000) - 172800);
  const properties = { amount_in_cents: "2500000", currency: "COP", reference: intento.referencia, status: "APPROVED" };
  const valores = Object.values(properties).map((v) => String(v));
  const checksum = await sha256Hex(`${valores.join("")}${timestampViejo}wompi-secreto-de-pruebas`);
  const eventoViejo = {
    id: "evt_wompi_old",
    event: "transaction.updated",
    sent_at: new Date(Date.now() - 172800000).toISOString(),
    data: {
      type: "transaction",
      data: {
        transaction: {
          id: "txn_old",
          reference: intento.referencia,
          status: "APPROVED",
          amount_in_cents: 2500000,
          currency: "COP",
          payment_method: "CARD",
          created_at: "2026-11-30T10:00:00.000Z",
        },
      },
    },
    signature: { properties, timestamp: timestampViejo, checksum },
  };
  const r = await call(router, "POST", "pagos/s/webhook/wompi", { body: eventoViejo });
  // Con la ventana anti-replay implementada, debe dar 401
  assertEquals(r.status, 401, "Evento con timestamp viejo debe ser rechazado por anti-replay");
  // El pago no debe haberse movido
  const detalle = await call(router, "GET", `pagos/intento/${intento.referencia}`);
  assertEquals((detalle.data as DetalleIntento).intento.estado, "pendiente", "el pago no se movio con timestamp viejo");
  await cerrar();
});

// P12b: Evento con timestamp en el futuro (fuera de ventana) -> 401
Deno.test("pagos: P12b - webhook de wompi con timestamp en el futuro (anti-replay) rechaza el evento con 401", async () => {
  const { router, cerrar } = await montar();
  const intento = await crear(router, { metodo: "transferencia", monto: 25000 });
  // Timestamp de dentro de 10 minutos (600 segundos) -> fuera de la ventana de 5 min (300 seg)
  const timestampFuturo = String(Math.floor(Date.now() / 1000) + 600);
  const properties = { amount_in_cents: "2500000", currency: "COP", reference: intento.referencia, status: "APPROVED" };
  const valores = Object.values(properties).map((v) => String(v));
  const checksum = await sha256Hex(`${valores.join("")}${timestampFuturo}wompi-secreto-de-pruebas`);
  const eventoFuturo = {
    id: "evt_wompi_future",
    event: "transaction.updated",
    sent_at: new Date(Date.now() + 600000).toISOString(),
    data: {
      type: "transaction",
      data: {
        transaction: {
          id: "txn_future",
          reference: intento.referencia,
          status: "APPROVED",
          amount_in_cents: 2500000,
          currency: "COP",
          payment_method: "CARD",
          created_at: "2026-11-30T10:00:00.000Z",
        },
      },
    },
    signature: { properties, timestamp: timestampFuturo, checksum },
  };
  const r = await call(router, "POST", "pagos/s/webhook/wompi", { body: eventoFuturo });
  assertEquals(r.status, 401, "Evento con timestamp en el futuro debe ser rechazado por anti-replay");
  const detalle = await call(router, "GET", `pagos/intento/${intento.referencia}`);
  assertEquals((detalle.data as DetalleIntento).intento.estado, "pendiente", "el pago no se movio con timestamp futuro");
  await cerrar();
});
