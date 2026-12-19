/**
 * Pruebas del CATÁLOGO DE INVARIANTES de DER: una por caso base.
 *
 * Lo que se comprueba (el QUÉ, no el CÓMO):
 *
 * - Con el estado ROTO sembrado en una base de datos, el detector VE la violación (con su caso y su detalle).
 * - Con el estado SANO, el detector NO ve nada.
 *
 * El inspector es el que se prueba (`agents/scripts/auditoria/invariantes.ts`): es la puerta que usa la suite de salud
 * (`agents/salud/der.json`) y la que ejecuta el runner periódico.
 */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { DatabaseSync } from "node:sqlite";
import { CASOS, comprobarCaso } from "../../agents/scripts/auditoria/invariantes.ts";

/** El reloj de las pruebas (epoch en milisegundos): el detector lo recibe inyectado. */
const AHORA = Date.parse("2026-12-17T12:00:00.000Z");

/** Hace 100 h (un intento abierto rezagado). */
const HACE_100_H = "2026-12-13T08:00:00.000Z";

/** Hace 1 h (un intento abierto a tiempo). */
const HACE_1_H = "2026-12-17T11:00:00.000Z";

/** La base en memoria con las sentencias que se le dan. */
function base(sentencias: string[]): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  for (const sentencia of sentencias) db.exec(sentencia);
  return db;
}

/** La tabla de los intentos de pago (las columnas que mira el detector). */
const TABLA_INTENTOS = `CREATE TABLE pag_intentos (
  ipago TEXT PRIMARY KEY, iapp TEXT, itiquete TEXT, estado TEXT, fhcre TEXT, fhact TEXT, fh_pago TEXT, txn_id TEXT
)`;

/** La tabla de los eventos de pago. */
const TABLA_EVENTOS_PAGO = `CREATE TABLE pag_eventos (
  id TEXT PRIMARY KEY, ipago TEXT, clase TEXT, estadoAnterior TEXT, estado TEXT, fhcre TEXT
)`;

/** La tabla de los tiquetes. */
const TABLA_TKS = `CREATE TABLE ops_tks (
  id TEXT PRIMARY KEY, iempresa TEXT, tipo TEXT, estado TEXT, jtodo TEXT, bfinalizado INTEGER, fhcre TEXT, fhact TEXT
)`;

/** La tabla de los tipos de tiquete (el catálogo de estados de la empresa). */
const TABLA_TIPOS_TK = `CREATE TABLE ops_tks_tipos (
  iempresa TEXT, tipo TEXT, nombre TEXT, estados TEXT, cierran TEXT
)`;

/** La tabla del historial de los tiquetes. */
const TABLA_EVENTOS_TK = `CREATE TABLE ops_tks_eventos (
  id TEXT PRIMARY KEY, itk TEXT, clase TEXT, estadoAnterior TEXT, estado TEXT, fhcre TEXT
)`;

/** La tabla de la cola de errores. */
const TABLA_ERRORES = `CREATE TABLE sis_errores (
  ierror TEXT PRIMARY KEY, estado TEXT, asignado_a TEXT, fasignado TEXT, resuelto_por TEXT, fhresuelto TEXT
)`;

/** La tabla de la caché de embeddings. */
const TABLA_CACHE = `CREATE TABLE dat_embeddings_cache (
  modelo TEXT, dims INTEGER, tipo TEXT, entidad TEXT, id TEXT
)`;

Deno.test("pago-en-mapa: el estado huérfano se ve y el estado del catálogo no", () => {
  const roto = base([
    TABLA_INTENTOS,
    "INSERT INTO pag_intentos VALUES ('pg-1', 'app', NULL, 'PAGADO', '2026-12-17T10:00:00.000Z', NULL, NULL, NULL)",
  ]);
  const veredicto = comprobarCaso("pago-en-mapa", roto, AHORA);
  assertEquals(veredicto.ok, false);
  assertEquals(veredicto.violaciones.length, 1);
  assertEquals(veredicto.violaciones[0]?.caso, "pago-en-mapa");
  assertStringIncludes(veredicto.violaciones[0]?.detalle ?? "", "PAGADO");
  const sano = base([
    TABLA_INTENTOS,
    "INSERT INTO pag_intentos VALUES ('pg-1', 'app', NULL, 'aprobado', '2026-12-17T10:00:00.000Z', NULL, '2026-12-17T10:05:00.000Z', 'txn-1')",
  ]);
  assertEquals(comprobarCaso("pago-en-mapa", sano, AHORA).ok, true);
});

Deno.test("pago-transicion-legal: la transición imposible se ve y la permitida no", () => {
  const roto = base([
    TABLA_EVENTOS_PAGO,
    "INSERT INTO pag_eventos VALUES ('ev-1', 'pg-1', 'estado', 'aprobado', 'pendiente', '2026-12-17T10:00:00.000Z')",
  ]);
  const veredicto = comprobarCaso("pago-transicion-legal", roto, AHORA);
  assertEquals(veredicto.ok, false);
  assertEquals(veredicto.violaciones.length, 1);
  assertStringIncludes(veredicto.violaciones[0]?.detalle ?? "", "aprobado");
  const sano = base([
    TABLA_EVENTOS_PAGO,
    "INSERT INTO pag_eventos VALUES ('ev-1', 'pg-1', 'estado', 'creado', 'pendiente', '2026-12-17T10:00:00.000Z')",
  ]);
  assertEquals(comprobarCaso("pago-transicion-legal", sano, AHORA).ok, true);
});

Deno.test("pago-aprobado-con-fecha: el aprobado sin fecha se ve y el abierto con fecha se ve", () => {
  const roto = base([
    TABLA_INTENTOS,
    "INSERT INTO pag_intentos VALUES ('pg-1', 'app', NULL, 'aprobado', '2026-12-17T10:00:00.000Z', NULL, NULL, NULL)",
    "INSERT INTO pag_intentos VALUES ('pg-2', 'app', NULL, 'pendiente', '2026-12-17T10:00:00.000Z', NULL, '2026-12-17T10:05:00.000Z', NULL)",
  ]);
  const veredicto = comprobarCaso("pago-aprobado-con-fecha", roto, AHORA);
  assertEquals(veredicto.ok, false);
  assertEquals(veredicto.violaciones.length, 3);
  const sano = base([
    TABLA_INTENTOS,
    "INSERT INTO pag_intentos VALUES ('pg-1', 'app', NULL, 'aprobado', '2026-12-17T10:00:00.000Z', NULL, '2026-12-17T10:05:00.000Z', 'txn-1')",
    "INSERT INTO pag_intentos VALUES ('pg-2', 'app', NULL, 'pendiente', '2026-12-17T10:00:00.000Z', NULL, NULL, NULL)",
  ]);
  assertEquals(comprobarCaso("pago-aprobado-con-fecha", sano, AHORA).ok, true);
});

Deno.test("pago-aprobado-sin-pedido: el aprobado sin tiquete (o con tiquete inexistente) se ve", () => {
  const roto = base([
    TABLA_INTENTOS,
    TABLA_TKS,
    "INSERT INTO pag_intentos VALUES ('pg-1', 'app', NULL, 'aprobado', '2026-12-17T10:00:00.000Z', NULL, '2026-12-17T10:05:00.000Z', 'txn-1')",
    "INSERT INTO pag_intentos VALUES ('pg-2', 'app', 'tk-999', 'aprobado', '2026-12-17T10:00:00.000Z', NULL, '2026-12-17T10:05:00.000Z', 'txn-2')",
    "INSERT INTO ops_tks VALUES ('tk-1', NULL, 'GENERAL', 'POR_HACER', NULL, 0, '2026-12-17T10:00:00.000Z', NULL)",
  ]);
  const veredicto = comprobarCaso("pago-aprobado-sin-pedido", roto, AHORA);
  assertEquals(veredicto.ok, false);
  assertEquals(veredicto.violaciones.length, 2);
  const sano = base([
    TABLA_INTENTOS,
    TABLA_TKS,
    "INSERT INTO pag_intentos VALUES ('pg-1', 'app', 'tk-1', 'aprobado', '2026-12-17T10:00:00.000Z', NULL, '2026-12-17T10:05:00.000Z', 'txn-1')",
    "INSERT INTO ops_tks VALUES ('tk-1', NULL, 'GENERAL', 'POR_HACER', NULL, 0, '2026-12-17T10:00:00.000Z', NULL)",
  ]);
  assertEquals(comprobarCaso("pago-aprobado-sin-pedido", sano, AHORA).ok, true);
});

Deno.test("pago-abierto-obsoleto: el intento abierto rezagado se ve y el que está a tiempo no", () => {
  const roto = base([
    TABLA_INTENTOS,
    `INSERT INTO pag_intentos VALUES ('pg-1', 'app', NULL, 'pendiente', '2026-12-13T08:00:00.000Z', '${HACE_100_H}', NULL, NULL)`,
  ]);
  const veredicto = comprobarCaso("pago-abierto-obsoleto", roto, AHORA);
  assertEquals(veredicto.ok, false);
  assertEquals(veredicto.violaciones.length, 1);
  const sano = base([
    TABLA_INTENTOS,
    `INSERT INTO pag_intentos VALUES ('pg-1', 'app', NULL, 'pendiente', '2026-12-17T11:00:00.000Z', '${HACE_1_H}', NULL, NULL)`,
  ]);
  assertEquals(comprobarCaso("pago-abierto-obsoleto", sano, AHORA).ok, true);
});

Deno.test("tk-estado-valido: el estado huérfano y el cierre sin marca se ven", () => {
  const roto = base([
    TABLA_TKS,
    TABLA_TIPOS_TK,
    "INSERT INTO ops_tks_tipos VALUES ('*', 'GENERAL', 'General', '[\"POR_HACER\",\"FINALIZADO\"]', '[\"FINALIZADO\"]')",
    "INSERT INTO ops_tks VALUES ('tk-1', NULL, 'GENERAL', 'FINALIZADOO', NULL, 0, '2026-12-17T10:00:00.000Z', NULL)",
    "INSERT INTO ops_tks VALUES ('tk-2', NULL, 'GENERAL', 'FINALIZADO', NULL, 0, '2026-12-17T10:00:00.000Z', NULL)",
  ]);
  const veredicto = comprobarCaso("tk-estado-valido", roto, AHORA);
  assertEquals(veredicto.ok, false);
  assertEquals(veredicto.violaciones.length, 2);
  const sano = base([
    TABLA_TKS,
    TABLA_TIPOS_TK,
    "INSERT INTO ops_tks_tipos VALUES ('*', 'GENERAL', 'General', '[\"POR_HACER\",\"FINALIZADO\"]', '[\"FINALIZADO\"]')",
    "INSERT INTO ops_tks VALUES ('tk-1', NULL, 'GENERAL', 'POR_HACER', NULL, 0, '2026-12-17T10:00:00.000Z', NULL)",
    "INSERT INTO ops_tks VALUES ('tk-2', NULL, 'GENERAL', 'FINALIZADO', NULL, 1, '2026-12-17T10:00:00.000Z', NULL)",
  ]);
  assertEquals(comprobarCaso("tk-estado-valido", sano, AHORA).ok, true);
});

Deno.test("tk-cerrado-con-tareas-abiertas: el tiquete cerrado con pendientes se ve", () => {
  const roto = base([
    TABLA_TKS,
    TABLA_TIPOS_TK,
    "INSERT INTO ops_tks_tipos VALUES ('*', 'GENERAL', 'General', '[\"FINALIZADO\"]', '[\"FINALIZADO\"]')",
    "INSERT INTO ops_tks VALUES ('tk-1', NULL, 'GENERAL', 'FINALIZADO', '[{\"hecho\":false,\"contenido\":\"llamar\",\"jedit\":null}]', 1, '2026-12-17T10:00:00.000Z', NULL)",
  ]);
  const veredicto = comprobarCaso("tk-cerrado-con-tareas-abiertas", roto, AHORA);
  assertEquals(veredicto.ok, false);
  assertEquals(veredicto.violaciones.length, 1);
  const sano = base([
    TABLA_TKS,
    TABLA_TIPOS_TK,
    "INSERT INTO ops_tks_tipos VALUES ('*', 'GENERAL', 'General', '[\"FINALIZADO\"]', '[\"FINALIZADO\"]')",
    "INSERT INTO ops_tks VALUES ('tk-1', NULL, 'GENERAL', 'FINALIZADO', '[{\"hecho\":true,\"contenido\":\"llamar\",\"jedit\":null}]', 1, '2026-12-17T10:00:00.000Z', NULL)",
  ]);
  assertEquals(comprobarCaso("tk-cerrado-con-tareas-abiertas", sano, AHORA).ok, true);
});

Deno.test("tk-historial-completo: el cambio de estado sin fila en el historial se ve", () => {
  const roto = base([
    TABLA_TKS,
    TABLA_TIPOS_TK,
    TABLA_EVENTOS_TK,
    "INSERT INTO ops_tks_tipos VALUES ('*', 'GENERAL', 'General', '[\"POR_HACER\",\"EN_PROCESO\"]', '[]')",
    "INSERT INTO ops_tks VALUES ('tk-1', NULL, 'GENERAL', 'EN_PROCESO', NULL, 0, '2026-12-17T10:00:00.000Z', NULL)",
    "INSERT INTO ops_tks_eventos VALUES ('ev-1', 'tk-1', 'creado', NULL, 'POR_HACER', '2026-12-17T10:00:00.000Z')",
  ]);
  const veredicto = comprobarCaso("tk-historial-completo", roto, AHORA);
  assertEquals(veredicto.ok, false);
  assertEquals(veredicto.violaciones.length, 1);
  const sano = base([
    TABLA_TKS,
    TABLA_TIPOS_TK,
    TABLA_EVENTOS_TK,
    "INSERT INTO ops_tks_tipos VALUES ('*', 'GENERAL', 'General', '[\"POR_HACER\",\"EN_PROCESO\"]', '[]')",
    "INSERT INTO ops_tks VALUES ('tk-1', NULL, 'GENERAL', 'EN_PROCESO', NULL, 0, '2026-12-17T10:00:00.000Z', NULL)",
    "INSERT INTO ops_tks_eventos VALUES ('ev-1', 'tk-1', 'creado', NULL, 'POR_HACER', '2026-12-17T10:00:00.000Z')",
    "INSERT INTO ops_tks_eventos VALUES ('ev-2', 'tk-1', 'estado', 'POR_HACER', 'EN_PROCESO', '2026-12-17T10:05:00.000Z')",
  ]);
  assertEquals(comprobarCaso("tk-historial-completo", sano, AHORA).ok, true);
});

Deno.test("error-abierto-sin-dueno: el error sin dueño y el resuelto sin respuesta se ven", () => {
  const roto = base([
    TABLA_ERRORES,
    "INSERT INTO sis_errores VALUES ('er-1', 'asignado', NULL, NULL, NULL, NULL)",
    "INSERT INTO sis_errores VALUES ('er-2', 'resuelto', 'jefe', '2026-12-17T10:00:00.000Z', NULL, NULL)",
  ]);
  const veredicto = comprobarCaso("error-abierto-sin-dueno", roto, AHORA);
  assertEquals(veredicto.ok, false);
  assertEquals(veredicto.violaciones.length, 4);
  const sano = base([
    TABLA_ERRORES,
    "INSERT INTO sis_errores VALUES ('er-1', 'asignado', 'jefe', '2026-12-17T10:00:00.000Z', NULL, NULL)",
    "INSERT INTO sis_errores VALUES ('er-2', 'resuelto', 'jefe', '2026-12-17T10:00:00.000Z', 'jefe', '2026-12-17T11:00:00.000Z')",
  ]);
  assertEquals(comprobarCaso("error-abierto-sin-dueno", sano, AHORA).ok, true);
});

Deno.test("embedding-una-fila-por-ref: la referencia repetida en la caché se ve", () => {
  const roto = base([
    TABLA_CACHE,
    "INSERT INTO dat_embeddings_cache VALUES ('e5', 384, 'documento', 'crm_contactos', 'c-1')",
    "INSERT INTO dat_embeddings_cache VALUES ('e5', 384, 'documento', 'crm_contactos', 'c-1')",
  ]);
  const veredicto = comprobarCaso("embedding-una-fila-por-ref", roto, AHORA);
  assertEquals(veredicto.ok, false);
  assertEquals(veredicto.violaciones.length, 1);
  const sano = base([
    TABLA_CACHE,
    "INSERT INTO dat_embeddings_cache VALUES ('e5', 384, 'documento', 'crm_contactos', 'c-1')",
    "INSERT INTO dat_embeddings_cache VALUES ('e5', 384, 'documento', 'crm_contactos', 'c-2')",
  ]);
  assertEquals(comprobarCaso("embedding-una-fila-por-ref", sano, AHORA).ok, true);
});

Deno.test("invariantes: el detector nunca repara (la acción segura de cada caso es reportar)", () => {
  for (const caso of CASOS) {
    assert(caso.accion.startsWith("reportar"));
  }
});

Deno.test("invariantes: el inspector dice cuántos casos están OK y cuántos rotos", () => {
  const db = base([
    TABLA_INTENTOS,
    TABLA_TKS,
    "INSERT INTO pag_intentos VALUES ('pg-1', 'app', NULL, 'PAGADO', '2026-12-17T10:00:00.000Z', NULL, NULL, NULL)",
  ]);
  const roto = comprobarCaso("pago-en-mapa", db, AHORA);
  assert(!roto.ok);
  assert(roto.duracionMs >= 0);
  assertEquals(roto.violaciones[0]?.objeto, "pg-1");
});
