/**
 * Los FILTROS Y EL ORDEN DECLARADOS: cada columna declara en su definición si se filtra (`filtra`, con qué control) y
 * si se ordena (`ordena`). El cliente manda `filtros: [{columna, operador, valor, activo}]` y `orden: [{columna, dir}]`
 * y el servidor los traduce a la consulta (con parámetros): lo que no está declarado se rechaza con 400.
 *
 * Lo que se comprueba, en SQLite y en PostgreSQL (el mismo resultado):
 * - cada control filtra como dice (texto, select, rango, fecha, si-no),
 * - el orden declarado ordena,
 * - un filtro inactivo no filtra,
 * - una columna o un operador no declarados se rechazan,
 * - un valor con comillas o SQL dentro se trata como texto,
 * - sin filtros la consulta es la de antes.
 */
import { assertEquals, assertRejects } from "@std/assert";
import { autoincrement, nonNullable, ordena, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { Database } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { createRouter, ServerController, ValidationError } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { pgliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pglite.ts";
import { defineEntity, defineSchema, encodeQuery, pojoOf } from "@Jeff-Aporta/DER/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

const ItemSchema = defineSchema({
  columns: {
    id: { type: "int", pk, autoincrement },
    nombre: { type: "string", length: 60, nonNullable, filtra: "texto", ordena },
    categoria: { type: "string", length: 20, filtra: "select", ordena },
    precio: { type: "int", filtra: "rango", ordena },
    fecha: { type: "date", filtra: "fecha" },
    activo: { type: "bool", filtra: "si-no", ordena },
    interno: { type: "string", length: 40 },
  },
});
class Item extends pojoOf(ItemSchema) {}
const ItemEntity = defineEntity({ pojo: Item, name: "filtros.item", singular: "item", plural: "items" });

const ENGINES: [string, () => Database][] = [["sqlite", () => sqliteDatabase()], ["pg", () => pgliteDatabase()]];

async function setup(make: () => Database) {
  const db = make();
  const items = new ServerController(ItemEntity, { db, table: "items" });
  await db.seed();
  await items.postList([
    { nombre: "Café 100%", categoria: "bebidas", precio: 3000, fecha: "2024-02-29", activo: true },
    { nombre: "Té verde", categoria: "bebidas", precio: 1500, fecha: "2024-03-01", activo: false },
    { nombre: "Pan de bono", categoria: "panaderia", precio: 800, fecha: "2024-03-02", activo: true },
  ]);
  return { db, items };
}

const nombres = (xs: Item[]) => xs.map((x) => x.nombre);

for (const [name, make] of ENGINES) {
  Deno.test(`[${name}] filtros declarados: cada control filtra por la consulta`, async () => {
    const { db, items } = await setup(make);
    try {
      const q = async (filtros: { columna: string; operador: string; valor: unknown }[]) => nombres(await items.query({ filtros: filtros as never }));
      assertEquals(await q([{ columna: "nombre", operador: "contains", valor: "é" }]), ["Café 100%", "Té verde"]);
      assertEquals(await q([{ columna: "categoria", operador: "eq", valor: "bebidas" }]), ["Café 100%", "Té verde"]);
      assertEquals(await q([{ columna: "categoria", operador: "in", valor: ["panaderia"] }]), ["Pan de bono"]);
      assertEquals(await q([{ columna: "precio", operador: "between", valor: [900, 2000] }]), ["Té verde"]);
      assertEquals(await q([{ columna: "precio", operador: "gte", valor: 1500 }]), ["Café 100%", "Té verde"]);
      assertEquals(await q([{ columna: "fecha", operador: "between", valor: ["2024-03-01", "2024-03-02"] }]), ["Té verde", "Pan de bono"]);
      assertEquals(await q([{ columna: "activo", operador: "eq", valor: false }]), ["Té verde"]);
    } finally {
      await db.destroy();
    }
  });

  Deno.test(`[${name}] orden declarado: la columna ordena en la dirección que se pide`, async () => {
    const { db, items } = await setup(make);
    try {
      const asc = await items.query({ orden: [{ columna: "precio", dir: "asc" }] });
      assertEquals(nombres(asc), ["Pan de bono", "Té verde", "Café 100%"]);
      const desc = await items.query({ orden: [{ columna: "precio", dir: "desc" }] });
      assertEquals(nombres(desc), ["Café 100%", "Té verde", "Pan de bono"]);
    } finally {
      await db.destroy();
    }
  });

  Deno.test(`[${name}] filtros declarados: uno inactivo no filtra y los de más se acumulan`, async () => {
    const { db, items } = await setup(make);
    try {
      const inactivo = await items.query({ filtros: [{ columna: "categoria", operador: "eq", valor: "bebidas", activo: false }] });
      assertEquals(nombres(inactivo), ["Café 100%", "Té verde", "Pan de bono"]);
      const dos = await items.query({ filtros: [{ columna: "categoria", operador: "eq", valor: "bebidas" }, { columna: "activo", operador: "eq", valor: true }] });
      assertEquals(nombres(dos), ["Café 100%"]);
    } finally {
      await db.destroy();
    }
  });

  Deno.test(`[${name}] filtros declarados: lo que no está declarado se rechaza`, async () => {
    const { db, items } = await setup(make);
    try {
      await assertRejects(
        () => items.query({ filtros: [{ columna: "interno", operador: "eq", valor: "x" }] }),
        ValidationError,
        "no declara filtro",
      );
      await assertRejects(
        () => items.query({ filtros: [{ columna: "precio", operador: "contains", valor: "1" }] }),
        ValidationError,
        "no lo admite el control",
      );
      await assertRejects(
        () => items.query({ orden: [{ columna: "interno", dir: "asc" }] }),
        ValidationError,
        "no declara orden",
      );
      await assertRejects(
        () => items.query({ filtros: [{ columna: "noexiste", operador: "eq", valor: "x" }] }),
        ValidationError,
        "no es una columna",
      );
    } finally {
      await db.destroy();
    }
  });

  Deno.test(`[${name}] filtros declarados: un valor con comillas o SQL dentro se trata como texto`, async () => {
    const { db, items } = await setup(make);
    try {
      const nasty = "'; drop table items; --";
      await items.post({ nombre: nasty, categoria: "bebidas", precio: 100 });
      const hallada = await items.query({ filtros: [{ columna: "nombre", operador: "eq", valor: nasty }] });
      assertEquals(nombres(hallada), [nasty]);
      const porTexto = await items.query({ filtros: [{ columna: "nombre", operador: "contains", valor: "drop table" }] });
      assertEquals(nombres(porTexto), [nasty]);
      assertEquals((await items.list()).length, 4);
    } finally {
      await db.destroy();
    }
  });

  Deno.test(`[${name}] filtros declarados: sin filtros la consulta es la de antes`, async () => {
    const { db, items } = await setup(make);
    try {
      assertEquals(nombres(await items.query({})), ["Café 100%", "Té verde", "Pan de bono"]);
      const crudo = await items.query({ where: { categoria: "bebidas" }, orderBy: "-precio" });
      const declarado = await items.query({ filtros: [{ columna: "categoria", operador: "eq", valor: "bebidas" }], orden: [{ columna: "precio", dir: "desc" }] });
      assertEquals(nombres(crudo), nombres(declarado));
    } finally {
      await db.destroy();
    }
  });
}

Deno.test("filtros declarados: por HTTP, una columna no declarada es un 400", async () => {
  const db = sqliteDatabase(":memory:");
  const items = new ServerController(ItemEntity, { db, table: "items" });
  await db.seed();
  await items.post({ nombre: "Café", categoria: "bebidas", precio: 3000 });
  const router = createRouter([items], { basePath: "/api" });
  try {
    const bueno = await call(router, "GET", `/items?q=${encodeQuery({ filtros: [{ columna: "categoria", operador: "eq", valor: "bebidas" }] })}`);
    assertEquals(bueno.status, 200);
    assertEquals((bueno.data as { nombre: string }[]).length, 1);
    const malo = await call(router, "GET", `/items?q=${encodeQuery({ filtros: [{ columna: "interno", operador: "eq", valor: "x" }] })}`);
    assertEquals(malo.status, 400);
    const operador = await call(router, "GET", `/items?q=${encodeQuery({ filtros: [{ columna: "precio", operador: "contains", valor: "1" }] })}`);
    assertEquals(operador.status, 400);
  } finally {
    await db.destroy();
  }
});
