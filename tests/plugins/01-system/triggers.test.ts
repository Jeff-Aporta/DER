/**
 * Disparadores: la TANDA (lo nuevo agrupado por ventana), la PERSISTENCIA del cursor, la tool «lanzar-agente» (sin
 * adaptador falla con un mensaje claro) y el ejemplo de consumo: errores → tanda de 15 min → lanzar-agente → al
 * resolver borra el error.
 */
import { assert, assertEquals } from "@std/assert";
import type { ClientPlugin } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createClient } from "@Jeff-Aporta/DER/src/03-plugins/client.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { AdapterLanzarAgente, CursorTrigger, Disparador, LaunchAgentRequest, ResultTrigger } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-triggers/index.ts";
import { triggersPlugin, triggersServer, newDesde, touchesDeliver } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-triggers/index.ts";
import { errorsPlugin, errorsServer } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-errors/index.ts";
import { penaltiesServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-penalizaciones/index.ts";
import { SECRET } from "@Jeff-Aporta/DER/tests/_util.ts";

const CODE = "codigo-de-prueba";
const NAME = "errores-al-agente";
const MS_MINUTE = 60_000;

/** API con errores, penalizaciones y disparadores (el disparador mira la tabla de errores). */
async function mount(options: { sinAdaptador?: boolean; ventanaMin?: number } = {}) {
  registry.secure(null);
  const db = sqliteDatabase();
  const calls: LaunchAgentRequest[] = [];
  const adapter: AdapterLanzarAgente = (p) => {
    calls.push(p);
    return { ok: true, salida: "hecho" };
  };
  const multas = createServer(penaltiesServer, { db, cfg: {} });
  const errors = createServer(errorsServer, { db, cfg: { secret: SECRET, codigo: CODE }, services: { penalizaciones: multas } });
  const listTriggers: Disparador[] = [
    {
      nombre: NAME,
      entidad: "errores",
      filtro: { estado: "abierto" },
      ventanaMin: options.ventanaMin ?? 15,
      accion: {
        tipo: "lanzar-agente",
        instrucciones: "Atiende los errores de la tanda",
        modelo: "modelo-del-consumidor",
        comando: "comando-del-consumidor",
      },
      alResolver: async (batch) => { await deleteErrors(batch.registros); },
    },
  ];
  const triggers = createServer(triggersServer, {
    db,
    cfg: { disparadores: listTriggers },
    services: options.sinAdaptador ? {} : { agente: adapter },
  });
  const router = createRouter([], { basePath: "/api", plugins: [errors, multas, triggers] });
  await router.seed();
  const client = createClient(errorsPlugin, {
    baseUrl: "http://t/api",
    fetch: (input, init) => router.fetch(new Request(input, init)),
  });
  const tableErrors = errors.controllers["errores"]!;
  /** Borra los errores atendidos: el gancho «alResolver» del consumidor. */
  async function deleteErrors(records: unknown[]): Promise<void> {
    const ids = (records as { ierror: string }[]).map((r) => ({ ierror: r.ierror }));
    if (ids.length) await tableErrors.deleteList(ids);
  }
  /** Ejecuta los disparadores (el verbo del plugin: lo que programa el host). */
  const execute = async (): Promise<ResultTrigger[]> => {
    return (await triggers["ejecutar"]()) as ResultTrigger[];
  };
  /** El cursor guardado del disparador (la tabla del plugin). */
  const cursores = async (): Promise<CursorTrigger[]> => {
    const table = triggers.controllers["disparadores"]!;
    const rows = await table.query({});
    return rows.map((f) => f.toJSON() as unknown as CursorTrigger);
  };
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cliente: client, disparadores: triggers, db, llamadas: calls, ejecutar: execute, cursores, tablaErrores: tableErrors, cerrar: close };
}

/** Reporta un error (el flujo real del plugin de errores). */
async function report(client: ClientPlugin, title: string): Promise<string> {
  const r = (await client["reportarError"]({ titulo: title, descripcion: "no guarda", codigo: CODE })) as { ierror: string };
  return r.ierror;
}

/** Reporta un error con la llave pública del día (así reporta el sistema de salud de ISWC). */
async function reportConLlave(client: ClientPlugin, title: string): Promise<string> {
  const llave = await client["llaveReportes"]();
  const r = (await client["reportarError"]({ titulo: title, descripcion: "no guarda", llave: llave.llave })) as { ierror: string };
  return r.ierror;
}

Deno.test("disparadores: la ventana agrupa (dos llegadas dentro de la ventana NO son dos entregas)", () => {
  const ahora = new Date("2026-12-11T10:00:00Z");
  const hace5 = new Date(ahora.getTime() - 5 * MS_MINUTE).toISOString();
  const hace20 = new Date(ahora.getTime() - 20 * MS_MINUTE).toISOString();
  // sin nuevos no se entrega nada
  assertEquals(touchesDeliver({ hayNuevos: false, ultimaEntrega: hace20, armado: hace20, ventanaMin: 15, ahora, primeraInmediata: true }), false);
  // la ventana aún no se ha cumplido
  assertEquals(touchesDeliver({ hayNuevos: true, ultimaEntrega: hace5, armado: hace5, ventanaMin: 15, ahora, primeraInmediata: true }), false);
  // la ventana se ha cumplido
  assertEquals(touchesDeliver({ hayNuevos: true, ultimaEntrega: hace20, armado: hace20, ventanaMin: 15, ahora, primeraInmediata: true }), true);
  // la primera tanda: inmediata si el consumidor lo permite; si no, espera a la ventana desde que se armó
  assertEquals(touchesDeliver({ hayNuevos: true, ultimaEntrega: null, armado: hace20, ventanaMin: 15, ahora, primeraInmediata: true }), true);
  assertEquals(touchesDeliver({ hayNuevos: true, ultimaEntrega: null, armado: hace20, ventanaMin: 15, ahora, primeraInmediata: false }), true);
  assertEquals(touchesDeliver({ hayNuevos: true, ultimaEntrega: null, armado: hace5, ventanaMin: 15, ahora, primeraInmediata: false }), false);
});

Deno.test("disparadores: sólo cuentan los registros que van después del cursor", () => {
  const records = [{ ierror: 1 }, { ierror: 2 }, { ierror: 3 }];
  const cursor = { nombre: "x", entidad: "errores", ultimo_id: "1", ultima_fecha: null, ultima_entrega: null, entregas: 1, fhcre: "" };
  assertEquals(newDesde(records, cursor, "ierror"), [{ ierror: 2 }, { ierror: 3 }]);
  assertEquals(newDesde(records, null, "ierror"), records);
});

Deno.test("disparadores: con una pk en base 36 los ids se comparan por su número (el texto no ordena)", () => {
  const records = [{ ierror: "9" }, { ierror: "a" }, { ierror: "10" }];
  const cursor = { nombre: "x", entidad: "errores", ultimo_id: "9", ultima_fecha: null, ultima_entrega: null, entregas: 1, fhcre: "" };
  assertEquals(newDesde(records, cursor, "ierror", { b36: true }), [{ ierror: "a" }, { ierror: "10" }]);
  assertEquals(newDesde(records, null, "ierror", { b36: true }), records);
});

Deno.test("disparadores: sin registros nuevos no se entrega nada", async () => {
  const { ejecutar: execute, llamadas: calls, cerrar: close } = await mount();
  try {
    const r = await execute();
    assertEquals(r.length, 1);
    assertEquals(r[0]?.estado, "sin-nuevos");
    assertEquals(calls.length, 0);
  } finally {
    await close();
  }
});

Deno.test("disparadores: la tanda entrega lo nuevo; dentro de la ventana no hay dos entregas; al resolver borra el error", async () => {
  const { cliente: client, ejecutar: execute, llamadas: calls, cursores, cerrar: close } = await mount();
  try {
    // el disparador se arma: su cursor empieza en el final de la tabla de errores
    assertEquals((await execute())[0]?.estado, "sin-nuevos");
    const idError = await report(client, "Fallo de prueba");
    // lo nuevo entra en la tanda (la primera es inmediata)
    const primero = await execute();
    assertEquals(primero[0]?.estado, "entregado");
    assertEquals(primero[0]?.nuevos, 1);
    assertEquals(calls.length, 1);
    // el agente recibe las instrucciones del consumidor y el contexto (la tanda)
    assertEquals(calls[0]?.instrucciones, "Atiende los errores de la tanda");
    assertEquals(calls[0]?.modelo, "modelo-del-consumidor");
    assertEquals(calls[0]?.comando, "comando-del-consumidor");
    const context = calls[0]?.contexto as { registros: { ierror: string }[] };
    assertEquals(context.registros.map((r) => r.ierror), [idError]);
    // al resolver, el consumidor borra el error atendido
    const errors = (await cursores())[0];
    assertEquals(errors?.ultimo_id, String(idError));
    // otro error dentro de la ventana NO se entrega (espera a la ventana)
    await report(client, "Segundo fallo");
    const esperando = await execute();
    assertEquals(esperando[0]?.estado, "en-espera");
    assertEquals(calls.length, 1);
  } finally {
    await close();
  }
});

Deno.test("disparadores: el cursor persiste (sobrevive a que el plugin se monte otra vez)", async () => {
  const { db, cliente: client, ejecutar: execute, cursores, cerrar: close } = await mount();
  try {
    await execute();
    const idError = await report(client, "Fallo de prueba");
    await execute();
    const guardados = await cursores();
    assertEquals(guardados.length, 1);
    assertEquals(guardados[0]?.ultimo_id, String(idError));
    assertEquals(guardados[0]?.entregas, 1);
    // el mismo estado, con el plugin montado otra vez (la memoria no cuenta: la base sí)
    const other = createServer(triggersServer, { db, cfg: { disparadores: [] } });
    const rows = await other.controllers["disparadores"]!.query({});
    assertEquals(rows.map((f) => f.toJSON().ultimo_id), [String(idError)]);
  } finally {
    await close();
  }
});

Deno.test("disparadores: la tool «lanzar-agente» sin adaptador falla con un mensaje claro", async () => {
  const { cliente: client, ejecutar: execute, cerrar: close } = await mount({ sinAdaptador: true });
  try {
    await execute();
    await report(client, "Fallo de prueba");
    const r = await execute();
    assertEquals(r[0]?.estado, "error");
    assert((r[0]?.detalle ?? "").includes("adaptador"), `mensaje poco claro: ${r[0]?.detalle}`);
  } finally {
    await close();
  }
});

Deno.test("disparadores: la atención de reportes de punta a punta (el reporte entra, la tanda lo lleva al agente y al resolver se borra)", async () => {
  const { cliente: client, ejecutar: execute, llamadas: calls, cursores, tablaErrores: tableErrors, cerrar: close } = await mount();
  try {
    await execute();
    const ids: string[] = [];
    ids.push(await reportConLlave(client, "Inconsistencia confirmada"));
    for (let i = 0; i < 11; i++) ids.push(await report(client, `Fallo ${i}`));
    const r = await execute();
    assertEquals(r[0]?.estado, "entregado");
    assertEquals(r[0]?.nuevos, 12);
    assertEquals(ids.length, 12, "el primer reporte entra por la llave del día, como el sistema de salud de ISWC");
    const context = calls[0]?.contexto as { registros: { ierror: string }[] };
    assertEquals(context.registros.map((x) => x.ierror), ids, "la tanda lleva todos los reportes nuevos, en orden (los ids en base 36 se ordenan por su número)");
    assertEquals((await cursores())[0]?.ultimo_id, ids[ids.length - 1], "el cursor queda en el último id entregado");
    assertEquals(calls.length, 1, "una sola entrega: el lote lo agrupa la ventana, no el consumidor");
    const quedan = await tableErrors.query({});
    assertEquals(quedan.length, 0, "al resolver, el consumidor borra los errores atendidos");
  } finally {
    await close();
  }
});

Deno.test("disparadores: el cliente del plugin pide la ejecución y el estado por HTTP", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const client = createClient(triggersPlugin, {
      baseUrl: "http://t/api",
      fetch: (input, init) => router.fetch(new Request(input, init)),
    });
    const state = await client["estadoDisparadores"]();
    assertEquals(Array.isArray(state), true);
    const r = await client["ejecutarDisparadores"]();
    assertEquals(r.resultados.length, 1);
  } finally {
    await close();
  }
});
