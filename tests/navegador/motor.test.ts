/**
 * MOTOR DE NAVEGADOR: CRUD por entidad, consultas (filtros, orden y paginación), secuencias con el formato del
 * servidor, caducidad con purga, aislamiento por base y migración del schema.
 *
 * Las pruebas usan un IndexedDB falso en memoria (el doble propio) y, para el respaldo, un `localStorage` de mentira.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
import { assertEquals, assertRejects } from "@std/assert";
import { pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { MotorNavegador } from "@Jeff-Aporta/DER/src/02-controllers/navegador/motor.ts";
import { defineSchema } from "@Jeff-Aporta/DER/src/01-objects/meta.ts";
import { FabricaIndexedDbFalsa, LocalStorageFalso } from "@Jeff-Aporta/DER/tests/navegador/doble-indexeddb.ts";

/** Instala el doble de IndexedDB y el de `localStorage` (y los devuelve para poder limpiarlos). */
function instalarDobles(): { fabrica: FabricaIndexedDbFalsa; local: LocalStorageFalso } {
  const fabrica = new FabricaIndexedDbFalsa();
  const local = new LocalStorageFalso();
  // `defineProperty` y no una asignación: en Deno `localStorage` es un getter (la asignación se pierde en silencio)
  Object.defineProperty(globalThis, "indexedDB", { value: fabrica, configurable: true, writable: true });
  Object.defineProperty(globalThis, "localStorage", { value: local, configurable: true, writable: true });
  return { fabrica, local };
}

const FacturaSchema = defineSchema({
  columns: {
    ifactura: { type: "int", pk, sequence: { name: "seq_factura", start: 1000 } },
    numero: { type: "string", length: 20, sequence: { name: "seq_factura_numero", pattern: "FAC-{n:5}" } },
    iempresa: { type: "string", length: 20, nonNullable: true },
    consecutivo: { type: "int", sequence: { scope: ["iempresa"] } },
    codigo: { type: "string", length: 10, sequence: { scope: ["iempresa"], pattern: "E-{n:3}", start: 1 } },
    total: { type: "decimal" },
  },
});

const CodigoSchema = defineSchema({
  columns: {
    codigo: { type: "string", pk, length: 20, sequence: { base: 36, start: 35 } },
    iempresa: { type: "string", length: 20, nonNullable: true },
    folio: { type: "string", length: 20, sequence: { scope: ["iempresa"], base: 16, pattern: "F-{n:3}" } },
    numero: { type: "string", length: 20, sequence: { as: "string", start: 7 } },
  },
});

const PedidoSchema = defineSchema({
  columns: {
    numero: { type: "string", pk, length: 20, sequence: { base: 36, pattern: "P-{n:4}" } },
    cliente: { type: "string", length: 80, nonNullable: true },
    total: { type: "decimal" },
    fhcre: { type: "datetime" },
  },
});

const B36Schema = defineSchema({
  columns: {
    id: { type: "string", pk, b36: true, length: 20 },
    nombre: { type: "string", length: 40 },
  },
});

const facturas = { plural: "facturas", singular: "factura", schema: FacturaSchema };
const codigos = { plural: "codigos", singular: "codigo", schema: CodigoSchema };
const pedidos = { plural: "pedidos", singular: "pedido", schema: PedidoSchema };
const b36 = { plural: "tickets", singular: "ticket", schema: B36Schema };

Deno.test("motor: inserta, lee, cambia y borra (CRUD por entidad)", async () => {
  instalarDobles();
  const motor = new MotorNavegador({ base: "crud", entidades: [pedidos], almacen: "indexeddb" });
  await motor.abrir();
  const alta = await motor.insertar("pedidos", { cliente: "Ana", total: 10 });
  assertEquals(alta["numero"], "P-0001");
  assertEquals(alta["cliente"], "Ana");
  assertEquals((await motor.obtener("pedidos", "P-0001"))?.["cliente"], "Ana");
  const cambiada = await motor.actualizar("pedidos", "P-0001", { total: 12 });
  assertEquals(cambiada?.["total"], 12);
  assertEquals(await motor.eliminar("pedidos", "P-0001"), true);
  assertEquals(await motor.eliminar("pedidos", "P-0001"), false);
  assertEquals(await motor.obtener("pedidos", "P-0001"), null);
});

Deno.test("motor: la consulta filtra, ordena y pagina (lo de query.ts)", async () => {
  instalarDobles();
  const motor = new MotorNavegador({ base: "consulta", entidades: [facturas], almacen: "indexeddb" });
  await motor.abrir();
  await motor.insertarVarios("facturas", [
    { iempresa: "A", total: 30 },
    { iempresa: "A", total: 10 },
    { iempresa: "B", total: 20 },
  ]);
  const todas = await motor.consultar("facturas", {});
  assertEquals(todas.length, 3);
  assertEquals((await motor.consultar("facturas", { where: { iempresa: "A" } })).length, 2);
  assertEquals((await motor.consultar("facturas", { where: { total: { gte: 20 } } })).length, 2);
  assertEquals((await motor.consultar("facturas", { where: { iempresa: { in: ["A", "B"] } } })).length, 3);
  assertEquals((await motor.consultar("facturas", { where: { $or: [{ iempresa: "A" }, { total: 20 }] } })).length, 3);
  const ordenadas = await motor.consultar("facturas", { orderBy: ["-total"] });
  assertEquals(ordenadas.map((f) => f["total"]), [30, 20, 10]);
  const pagina = await motor.consultar("facturas", { orderBy: ["total"], page: 2, pageSize: 2 });
  assertEquals(pagina.map((f) => f["total"]), [30]);
  const elegidas = await motor.consultar("facturas", { select: ["iempresa"], where: { iempresa: "B" } });
  assertEquals(Object.keys(elegidas[0] ?? {}), ["iempresa"]);
});

Deno.test("motor: secuencias idénticas al servidor (global con inicio, con formato y por ámbito)", async () => {
  instalarDobles();
  const motor = new MotorNavegador({ base: "secuencias", entidades: [facturas], almacen: "indexeddb" });
  await motor.abrir();
  const [a1, a2, b1] = await motor.insertarVarios("facturas", [{ iempresa: "A", total: 10 }, { iempresa: "A" }, { iempresa: "B" }]);
  assertEquals([a1?.["ifactura"], a2?.["ifactura"], b1?.["ifactura"]], [1000, 1001, 1002]);
  assertEquals([a1?.["numero"], a2?.["numero"], b1?.["numero"]], ["FAC-00001", "FAC-00002", "FAC-00003"]);
  assertEquals([a1?.["consecutivo"], a2?.["consecutivo"], b1?.["consecutivo"]], [1, 2, 1]);
  assertEquals([a1?.["codigo"], a2?.["codigo"], b1?.["codigo"]], ["E-001", "E-002", "E-001"]);
  // un valor explícito se respeta; la secuencia sigue su curso
  const manual = await motor.insertar("facturas", { ifactura: 5000, iempresa: "B", consecutivo: 7 });
  assertEquals([manual["ifactura"], manual["consecutivo"]], [5000, 7]);
  assertEquals((await motor.insertar("facturas", { iempresa: "B" }))["consecutivo"], 8);
  assertEquals((await motor.insertar("facturas", { iempresa: "C" }))["ifactura"], 1004);
});

Deno.test("motor: secuencias en base 2..36 (pk en base 36, ámbito en base 16 con patrón, quemada como texto)", async () => {
  instalarDobles();
  const motor = new MotorNavegador({ base: "bases", entidades: [codigos], almacen: "indexeddb" });
  await motor.abrir();
  const [a, b, c] = await motor.insertarVarios("codigos", [{ iempresa: "A" }, { iempresa: "A" }, { iempresa: "B" }]);
  assertEquals([a?.["codigo"], b?.["codigo"], c?.["codigo"]], ["z", "10", "11"]);
  assertEquals([a?.["folio"], b?.["folio"], c?.["folio"]], ["F-001", "F-002", "F-001"]);
  assertEquals([a?.["numero"], b?.["numero"], typeof c?.["numero"]], ["7", "8", "string"]);
  // el máximo del ámbito se lee en su base: tras F-00f (15) sigue F-010 (16)
  for (let i = 0; i < 13; i++) await motor.insertar("codigos", { iempresa: "A" });
  assertEquals((await motor.insertar("codigos", { iempresa: "A" }))["folio"], "F-010");
});

Deno.test("motor: la pk b36 se genera en base 36 como texto (el mismo id que el servidor)", async () => {
  instalarDobles();
  const motor = new MotorNavegador({ base: "b36", entidades: [b36], almacen: "indexeddb" });
  await motor.abrir();
  const ids: string[] = [];
  for (let i = 0; i < 11; i++) ids.push(String((await motor.insertar("tickets", { nombre: `t${i}` }))["id"]));
  assertEquals(ids, ["1", "2", "3", "4", "5", "6", "7", "8", "9", "a", "b"]);
  const fila = await motor.obtener("tickets", "a");
  assertEquals(fila?.["nombre"], "t9");
});

Deno.test("motor: el contador de la secuencia sobrevive a una recarga (no se repite un consecutivo)", async () => {
  instalarDobles();
  const primero = new MotorNavegador({ base: "recarga", entidades: [pedidos], almacen: "indexeddb" });
  await primero.abrir();
  await primero.insertar("pedidos", { cliente: "Ana" });
  primero.cerrar();
  const segundo = new MotorNavegador({ base: "recarga", entidades: [pedidos], almacen: "indexeddb" });
  await segundo.abrir();
  const fila = await segundo.insertar("pedidos", { cliente: "Beto" });
  assertEquals(fila["numero"], "P-0002");
});

Deno.test("motor: la caducidad por tabla purga las filas vencidas", async () => {
  instalarDobles();
  let ahora = 1_000_000;
  const motor = new MotorNavegador({
    base: "caducidad",
    entidades: [pedidos],
    almacen: "indexeddb",
    caducidad: { tablas: { pedidos: 15 * 60 * 1000 } },
    ahora: () => ahora,
  });
  await motor.abrir();
  await motor.insertar("pedidos", { cliente: "Ana" });
  assertEquals((await motor.listar("pedidos")).length, 1);
  ahora += 15 * 60 * 1000 + 1;
  assertEquals((await motor.listar("pedidos")).length, 0);
  assertEquals(await motor.purgar(), 1);
  assertEquals(await motor.purgar(), 0);
});

Deno.test("motor: la caducidad por fila (la que decide la fila) manda sobre la de la tabla", async () => {
  instalarDobles();
  let ahora = 1_000_000;
  const motor = new MotorNavegador({
    base: "caducidad-fila",
    entidades: [pedidos],
    almacen: "indexeddb",
    caducidad: { tablas: { pedidos: 60_000 }, porFila: (_tabla, fila) => (fila["cliente"] === "Ana" ? ahora + 1000 : null) },
    ahora: () => ahora,
  });
  await motor.abrir();
  await motor.insertar("pedidos", { cliente: "Ana" });
  await motor.insertar("pedidos", { cliente: "Beto" });
  ahora += 2000;
  assertEquals((await motor.listar("pedidos")).length, 1);
  ahora += 60_000;
  assertEquals((await motor.listar("pedidos")).length, 0);
});

Deno.test("motor: la consulta inválida es un error (columna que no existe, operador desconocido, page)", async () => {
  instalarDobles();
  const motor = new MotorNavegador({ base: "consulta-invalida", entidades: [facturas], almacen: "indexeddb" });
  await motor.abrir();
  await assertRejects(() => motor.consultar("facturas", { where: { inexistente: "A" } }), Error, "inexistente");
  await assertRejects(() => motor.consultar("facturas", { where: { total: { raro: 1 } } }), Error, "raro");
  await assertRejects(() => motor.consultar("facturas", { select: ["inexistente"] }), Error, "inexistente");
  await assertRejects(() => motor.consultar("facturas", { page: 0 }), Error, "page");
});

Deno.test("motor: limpiar vacía la tabla (las filas y su caducidad)", async () => {
  instalarDobles();
  const motor = new MotorNavegador({ base: "limpiar", entidades: [pedidos], almacen: "indexeddb", caducidad: { tablas: { pedidos: 60_000 } } });
  await motor.abrir();
  await motor.insertarVarios("pedidos", [{ cliente: "Ana" }, { cliente: "Beto" }]);
  assertEquals((await motor.listar("pedidos")).length, 2);
  assertEquals(await motor.limpiar("pedidos"), 2);
  assertEquals((await motor.listar("pedidos")).length, 0);
  assertEquals(await motor.limpiar("pedidos"), 0);
});

Deno.test("motor: dos bases no se pisan (el namespace de cada app)", async () => {
  instalarDobles();
  const uno = new MotorNavegador({ base: "app-uno", entidades: [pedidos], almacen: "indexeddb" });
  const otro = new MotorNavegador({ base: "app-dos", entidades: [pedidos], almacen: "indexeddb" });
  await uno.abrir();
  await otro.abrir();
  await uno.insertar("pedidos", { cliente: "Ana" });
  assertEquals((await uno.listar("pedidos")).length, 1);
  assertEquals((await otro.listar("pedidos")).length, 0);
  assertEquals((await otro.insertar("pedidos", { cliente: "Beto" }))["numero"], "P-0001");
});

Deno.test("motor: al cambiar el schema las filas viejas ganan las columnas nuevas", async () => {
  instalarDobles();
  const antes = new MotorNavegador({ base: "migracion", entidades: [{ plural: "pedidos", singular: "pedido", schema: PedidoSchema }], almacen: "indexeddb" });
  await antes.abrir();
  await antes.insertar("pedidos", { cliente: "Ana" });
  antes.cerrar();
  const despues = new MotorNavegador({
    base: "migracion",
    entidades: [{
      plural: "pedidos",
      singular: "pedido",
      schema: defineSchema({
        columns: {
          numero: { type: "string", pk, length: 20, sequence: { base: 36, pattern: "P-{n:4}" } },
          cliente: { type: "string", length: 80, nonNullable: true },
          total: { type: "decimal" },
          fhcre: { type: "datetime" },
          notas: { type: "string", length: 200 },
        },
      }),
    }],
    almacen: "indexeddb",
    version: 2,
  });
  await despues.abrir();
  const fila = await despues.obtener("pedidos", "P-0001");
  assertEquals(fila?.["notas"], null);
  assertEquals(fila?.["cliente"], "Ana");
});

Deno.test("motor: sin IndexedDB el motor funciona con localStorage (el respaldo)", async () => {
  instalarDobles();
  Object.defineProperty(globalThis, "indexedDB", { value: undefined, configurable: true, writable: true });
  const motor = new MotorNavegador({ base: "respaldo", entidades: [pedidos], almacen: "auto" });
  await motor.abrir();
  assertEquals(motor.almacen.tipo, "localstorage");
  const fila = await motor.insertar("pedidos", { cliente: "Ana" });
  assertEquals(fila["numero"], "P-0001");
  assertEquals((await motor.listar("pedidos")).length, 1);
  const segundo = new MotorNavegador({ base: "respaldo", entidades: [pedidos], almacen: "localstorage" });
  await segundo.abrir();
  assertEquals((await segundo.listar("pedidos")).length, 1);
  assertEquals((await segundo.insertar("pedidos", { cliente: "Beto" }))["numero"], "P-0002");
});

Deno.test("motor: la entidad que no existe da un error claro", async () => {
  instalarDobles();
  const motor = new MotorNavegador({ base: "error", entidades: [pedidos], almacen: "indexeddb" });
  await motor.abrir();
  await assertRejects(() => motor.insertar("clientes", {}), Error, "clientes");
});

Deno.test("motor: una operación que falla no deja nada a medias (es atómica)", async () => {
  instalarDobles();
  const motor = new MotorNavegador({ base: "atomica", entidades: [pedidos], almacen: "indexeddb" });
  await motor.abrir();
  await motor.insertar("pedidos", { cliente: "Ana", total: 10 });
  // el cambio con una columna que no existe falla: la fila sigue como estaba
  await assertRejects(() => motor.actualizar("pedidos", "P-0001", { inventada: 1 }), Error, "inventada");
  const fila = await motor.obtener("pedidos", "P-0001");
  assertEquals(fila?.["cliente"], "Ana");
  assertEquals(fila?.["total"], 10);
  assertEquals((await motor.listar("pedidos")).length, 1);
  // una transacción que falla a medias no deja la fila escrita (se aborta)
  await assertRejects(
    () =>
      motor.almacen.transaccion(["pedidos"], async (ctx) => {
        await ctx.put("pedidos", "P-0002", { cliente: "Beto" });
        throw new Error("boom");
      }),
    Error,
    "boom",
  );
  assertEquals((await motor.listar("pedidos")).length, 1);
  assertEquals(await motor.obtener("pedidos", "P-0002"), null);
});
