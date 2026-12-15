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
import type { AdaptadorLanzarAgente, CursorDisparador, Disparador, LanzarAgentePeticion, ResultadoDisparador } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/index.ts";
import { disparadoresPlugin, disparadoresServer, nuevosDesde, tocaEntregar } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/index.ts";
import { erroresPlugin, erroresServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/index.ts";
import { penalizacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/index.ts";
import { SECRET } from "@Jeff-Aporta/DER/tests/_util.ts";

const CODIGO = "codigo-de-prueba";
const NOMBRE = "errores-al-agente";
const MS_MINUTO = 60_000;

/** API con errores, penalizaciones y disparadores (el disparador mira la tabla de errores). */
async function montar(opciones: { sinAdaptador?: boolean; ventanaMin?: number } = {}) {
  registry.secure(null);
  const db = sqliteDatabase();
  const llamadas: LanzarAgentePeticion[] = [];
  const adaptador: AdaptadorLanzarAgente = (p) => {
    llamadas.push(p);
    return { ok: true, salida: "hecho" };
  };
  const multas = createServer(penalizacionesServer, { db, cfg: {} });
  const errores = createServer(erroresServer, { db, cfg: { secret: SECRET, codigo: CODIGO }, services: { penalizaciones: multas } });
  const listaDisparadores: Disparador[] = [
    {
      nombre: NOMBRE,
      entidad: "errores",
      filtro: { estado: "abierto" },
      ventanaMin: opciones.ventanaMin ?? 15,
      accion: {
        tipo: "lanzar-agente",
        instrucciones: "Atiende los errores de la tanda",
        modelo: "modelo-del-consumidor",
        comando: "comando-del-consumidor",
      },
      alResolver: async (lote) => { await borrarErrores(lote.registros); },
    },
  ];
  const disparadores = createServer(disparadoresServer, {
    db,
    cfg: { disparadores: listaDisparadores },
    services: opciones.sinAdaptador ? {} : { agente: adaptador },
  });
  const router = createRouter([], { basePath: "/api", plugins: [errores, multas, disparadores] });
  await router.seed();
  const cliente = createClient(erroresPlugin, {
    baseUrl: "http://t/api",
    fetch: (input, init) => router.fetch(new Request(input, init)),
  });
  const tablaErrores = errores.controllers["errores"]!;
  /** Borra los errores atendidos: el gancho «alResolver» del consumidor. */
  async function borrarErrores(registros: unknown[]): Promise<void> {
    const ids = (registros as { ierror: string }[]).map((r) => ({ ierror: r.ierror }));
    if (ids.length) await tablaErrores.deleteList(ids);
  }
  /** Ejecuta los disparadores (el verbo del plugin: lo que programa el host). */
  const ejecutar = async (): Promise<ResultadoDisparador[]> => {
    return (await disparadores["ejecutar"]()) as ResultadoDisparador[];
  };
  /** El cursor guardado del disparador (la tabla del plugin). */
  const cursores = async (): Promise<CursorDisparador[]> => {
    const tabla = disparadores.controllers["disparadores"]!;
    const filas = await tabla.query({});
    return filas.map((f) => f.toJSON() as unknown as CursorDisparador);
  };
  const cerrar = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cliente, disparadores, db, llamadas, ejecutar, cursores, tablaErrores, cerrar };
}

/** Reporta un error (el flujo real del plugin de errores). */
async function reportar(cliente: ClientPlugin, titulo: string): Promise<string> {
  const r = (await cliente["reportarError"]({ titulo, descripcion: "no guarda", codigo: CODIGO })) as { ierror: string };
  return r.ierror;
}

/** Reporta un error con la llave pública del día (así reporta el sistema de salud de ISWC). */
async function reportarConLlave(cliente: ClientPlugin, titulo: string): Promise<string> {
  const llave = await cliente["llaveReportes"]();
  const r = (await cliente["reportarError"]({ titulo, descripcion: "no guarda", llave: llave.llave })) as { ierror: string };
  return r.ierror;
}

Deno.test("disparadores: la ventana agrupa (dos llegadas dentro de la ventana NO son dos entregas)", () => {
  const ahora = new Date("2026-12-11T10:00:00Z");
  const hace5 = new Date(ahora.getTime() - 5 * MS_MINUTO).toISOString();
  const hace20 = new Date(ahora.getTime() - 20 * MS_MINUTO).toISOString();
  // sin nuevos no se entrega nada
  assertEquals(tocaEntregar({ hayNuevos: false, ultimaEntrega: hace20, armado: hace20, ventanaMin: 15, ahora, primeraInmediata: true }), false);
  // la ventana aún no se ha cumplido
  assertEquals(tocaEntregar({ hayNuevos: true, ultimaEntrega: hace5, armado: hace5, ventanaMin: 15, ahora, primeraInmediata: true }), false);
  // la ventana se ha cumplido
  assertEquals(tocaEntregar({ hayNuevos: true, ultimaEntrega: hace20, armado: hace20, ventanaMin: 15, ahora, primeraInmediata: true }), true);
  // la primera tanda: inmediata si el consumidor lo permite; si no, espera a la ventana desde que se armó
  assertEquals(tocaEntregar({ hayNuevos: true, ultimaEntrega: null, armado: hace20, ventanaMin: 15, ahora, primeraInmediata: true }), true);
  assertEquals(tocaEntregar({ hayNuevos: true, ultimaEntrega: null, armado: hace20, ventanaMin: 15, ahora, primeraInmediata: false }), true);
  assertEquals(tocaEntregar({ hayNuevos: true, ultimaEntrega: null, armado: hace5, ventanaMin: 15, ahora, primeraInmediata: false }), false);
});

Deno.test("disparadores: sólo cuentan los registros que van después del cursor", () => {
  const registros = [{ ierror: 1 }, { ierror: 2 }, { ierror: 3 }];
  const cursor = { nombre: "x", entidad: "errores", ultimo_id: "1", ultima_fecha: null, ultima_entrega: null, entregas: 1, fhcre: "" };
  assertEquals(nuevosDesde(registros, cursor, "ierror"), [{ ierror: 2 }, { ierror: 3 }]);
  assertEquals(nuevosDesde(registros, null, "ierror"), registros);
});

Deno.test("disparadores: con una pk en base 36 los ids se comparan por su número (el texto no ordena)", () => {
  const registros = [{ ierror: "9" }, { ierror: "a" }, { ierror: "10" }];
  const cursor = { nombre: "x", entidad: "errores", ultimo_id: "9", ultima_fecha: null, ultima_entrega: null, entregas: 1, fhcre: "" };
  assertEquals(nuevosDesde(registros, cursor, "ierror", { b36: true }), [{ ierror: "a" }, { ierror: "10" }]);
  assertEquals(nuevosDesde(registros, null, "ierror", { b36: true }), registros);
});

Deno.test("disparadores: sin registros nuevos no se entrega nada", async () => {
  const { ejecutar, llamadas, cerrar } = await montar();
  try {
    const r = await ejecutar();
    assertEquals(r.length, 1);
    assertEquals(r[0]?.estado, "sin-nuevos");
    assertEquals(llamadas.length, 0);
  } finally {
    await cerrar();
  }
});

Deno.test("disparadores: la tanda entrega lo nuevo; dentro de la ventana no hay dos entregas; al resolver borra el error", async () => {
  const { cliente, ejecutar, llamadas, cursores, cerrar } = await montar();
  try {
    // el disparador se arma: su cursor empieza en el final de la tabla de errores
    assertEquals((await ejecutar())[0]?.estado, "sin-nuevos");
    const idError = await reportar(cliente, "Fallo de prueba");
    // lo nuevo entra en la tanda (la primera es inmediata)
    const primero = await ejecutar();
    assertEquals(primero[0]?.estado, "entregado");
    assertEquals(primero[0]?.nuevos, 1);
    assertEquals(llamadas.length, 1);
    // el agente recibe las instrucciones del consumidor y el contexto (la tanda)
    assertEquals(llamadas[0]?.instrucciones, "Atiende los errores de la tanda");
    assertEquals(llamadas[0]?.modelo, "modelo-del-consumidor");
    assertEquals(llamadas[0]?.comando, "comando-del-consumidor");
    const contexto = llamadas[0]?.contexto as { registros: { ierror: string }[] };
    assertEquals(contexto.registros.map((r) => r.ierror), [idError]);
    // al resolver, el consumidor borra el error atendido
    const errores = (await cursores())[0];
    assertEquals(errores?.ultimo_id, String(idError));
    // otro error dentro de la ventana NO se entrega (espera a la ventana)
    await reportar(cliente, "Segundo fallo");
    const esperando = await ejecutar();
    assertEquals(esperando[0]?.estado, "en-espera");
    assertEquals(llamadas.length, 1);
  } finally {
    await cerrar();
  }
});

Deno.test("disparadores: el cursor persiste (sobrevive a que el plugin se monte otra vez)", async () => {
  const { db, cliente, ejecutar, cursores, cerrar } = await montar();
  try {
    await ejecutar();
    const idError = await reportar(cliente, "Fallo de prueba");
    await ejecutar();
    const guardados = await cursores();
    assertEquals(guardados.length, 1);
    assertEquals(guardados[0]?.ultimo_id, String(idError));
    assertEquals(guardados[0]?.entregas, 1);
    // el mismo estado, con el plugin montado otra vez (la memoria no cuenta: la base sí)
    const otro = createServer(disparadoresServer, { db, cfg: { disparadores: [] } });
    const filas = await otro.controllers["disparadores"]!.query({});
    assertEquals(filas.map((f) => f.toJSON().ultimo_id), [String(idError)]);
  } finally {
    await cerrar();
  }
});

Deno.test("disparadores: la tool «lanzar-agente» sin adaptador falla con un mensaje claro", async () => {
  const { cliente, ejecutar, cerrar } = await montar({ sinAdaptador: true });
  try {
    await ejecutar();
    await reportar(cliente, "Fallo de prueba");
    const r = await ejecutar();
    assertEquals(r[0]?.estado, "error");
    assert((r[0]?.detalle ?? "").includes("adaptador"), `mensaje poco claro: ${r[0]?.detalle}`);
  } finally {
    await cerrar();
  }
});

Deno.test("disparadores: la atención de reportes de punta a punta (el reporte entra, la tanda lo lleva al agente y al resolver se borra)", async () => {
  const { cliente, ejecutar, llamadas, cursores, tablaErrores, cerrar } = await montar();
  try {
    await ejecutar();
    const ids: string[] = [];
    ids.push(await reportarConLlave(cliente, "Inconsistencia confirmada"));
    for (let i = 0; i < 11; i++) ids.push(await reportar(cliente, `Fallo ${i}`));
    const r = await ejecutar();
    assertEquals(r[0]?.estado, "entregado");
    assertEquals(r[0]?.nuevos, 12);
    assertEquals(ids.length, 12, "el primer reporte entra por la llave del día, como el sistema de salud de ISWC");
    const contexto = llamadas[0]?.contexto as { registros: { ierror: string }[] };
    assertEquals(contexto.registros.map((x) => x.ierror), ids, "la tanda lleva todos los reportes nuevos, en orden (los ids en base 36 se ordenan por su número)");
    assertEquals((await cursores())[0]?.ultimo_id, ids[ids.length - 1], "el cursor queda en el último id entregado");
    assertEquals(llamadas.length, 1, "una sola entrega: el lote lo agrupa la ventana, no el consumidor");
    const quedan = await tablaErrores.query({});
    assertEquals(quedan.length, 0, "al resolver, el consumidor borra los errores atendidos");
  } finally {
    await cerrar();
  }
});

Deno.test("disparadores: el cliente del plugin pide la ejecución y el estado por HTTP", async () => {
  const { router, cerrar } = await montar();
  try {
    const cliente = createClient(disparadoresPlugin, {
      baseUrl: "http://t/api",
      fetch: (input, init) => router.fetch(new Request(input, init)),
    });
    const estado = await cliente["estadoDisparadores"]();
    assertEquals(Array.isArray(estado), true);
    const r = await cliente["ejecutarDisparadores"]();
    assertEquals(r.resultados.length, 1);
  } finally {
    await cerrar();
  }
});
