/**
 * Controllers en bases y motores DISTINTOS que se relacionan por POJOs:
 *   SQLite  → pedidos, pedido_lineas, categorias
 *   PGlite  → productos (PostgreSQL)
 * Lectura: lo de la misma base en un SQL anidado; lo de otra base por join de aplicación (IN en lote).
 * Filtros por relación cross-db, escritura propagada en la base de cada controller y seed propagado.
 */
import { assert, assertEquals } from "@std/assert";
import { createRouter, ServerController, sql } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { pgliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pglite.ts";
import type { Linea, Producto } from "@Jeff-Aporta/DER/agents/labs/examples/domain.ts";
import { CategoriaEntity, LineaEntity, PedidoEntity, ProductoEntity } from "@Jeff-Aporta/DER/agents/labs/examples/domain.ts";

function setup() {
  const lite = sqliteDatabase();
  const pg = pgliteDatabase();
  const productos = new ServerController(ProductoEntity, {
    db: pg,
    table: "productos",
    identifierCase: "lower",
    computed: { total: "{precio} * {stock}" },
  });
  const categorias = new ServerController(CategoriaEntity, {
    db: lite,
    table: "categorias",
    setPropagation: () => ({ productos: true }), // escribe sus productos en la OTRA base
  });
  const lineas = new ServerController(LineaEntity, { db: lite, table: "pedido_lineas" });
  const pedidos = new ServerController(PedidoEntity, {
    db: lite,
    table: "pedidos",
    getPropagation: () => ({ lineas: { producto: { categoria: true } } }), // SQLite → PG → SQLite
    setPropagation: () => ({ lineas: true }),
  });
  return { lite, pg, productos, categorias, lineas, pedidos };
}

Deno.test("multi-db: seed propagado crea cada tabla en SU base y motor", async () => {
  const { lite, pg, pedidos } = setup();
  try {
    await lite.seed(); // pedidos → lineas → producto (PG) → categoria (SQLite)
    const liteTables = (await sql<{ name: string }>`select name from sqlite_master where type = 'table' order by name`
      .execute(lite.kysely)).rows.map((r) => r.name).filter((n) => !n.startsWith("sqlite_"));
    // la pk b36 de `pedidos` usa su secuencia: la tabla `_sequences` también está
    assertEquals(liteTables, ["_sequences", "categorias", "pedido_lineas", "pedidos"]);
    const pgTables = (await sql<{ tablename: string }>`select tablename from pg_tables where schemaname = 'public'`
      .execute(pg.kysely)).rows.map((r) => r.tablename);
    assertEquals(pgTables, ["productos"]);
    assert(pedidos.propagationControllers().some((c) => c.db === pg));
  } finally {
    await lite.destroy();
    await pg.destroy();
  }
});

Deno.test("multi-db: escritura propagada a otra base, lectura anidada mixta y filtros cross-db", async () => {
  const { lite, pg, productos, categorias, lineas, pedidos } = setup();
  try {
    await lite.seed();
    // categoría (SQLite) con sus productos (PG) en un solo post
    const beb = await categorias.post({
      nombre: "Bebidas",
      productos: [{ nombre: "Café", precio: 3.5, stock: 10 }, { nombre: "Té", precio: 2 }],
    });
    const [cafe, te] = beb.productos as Producto[];
    assertEquals([cafe?.icategoria, te?.icategoria], [beb.icategoria, beb.icategoria]);
    assertEquals((await productos.list()).length, 2);

    const p = await pedidos.post({
      cliente: "Ana",
      lineas: [{ ilinea: 1, iproducto: cafe?.iproducto, cantidad: 2 }, { ilinea: 2, iproducto: te?.iproducto, cantidad: 1 }],
    });
    // get: lineas (SQL anidado en SQLite) → producto (join en PG) → categoria (join de vuelta en SQLite)
    const got = (await pedidos.get({ ipedido: p.ipedido }))!;
    assertEquals(got.lineas.map((l: Linea) => l.producto?.nombre), ["Café", "Té"]);
    assertEquals(got.lineas[0]?.producto?.categoria?.nombre, "Bebidas");
    assertEquals(got.lineas[0]?.producto?.total, 35); // la columna calculada sale del SQL de PG

    // filtros por relación que cruzan bases (en ambos sentidos)
    await pedidos.post({ cliente: "Beto", lineas: [{ ilinea: 1, iproducto: te?.iproducto, cantidad: 5 }] });
    const conCafe = await pedidos.query({ where: { lineas: { producto: { nombre: { contains: "caf" } } } } });
    assertEquals(conCafe.map((x) => x.cliente), ["Ana"]);
    const deBebidas = await productos.query({ where: { categoria: { nombre: "Bebidas" } }, orderBy: "nombre" });
    assertEquals(deBebidas.map((x) => x.nombre), ["Café", "Té"]);
    assertEquals((await productos.query({ where: { categoria: { nombre: "Nada" } } })).length, 0);
    // include cross-db en query (no sólo en get)
    const ls = await lineas.query({ include: { producto: true }, orderBy: ["ipedido", "ilinea"] });
    assertEquals(ls.map((l) => l.producto?.nombre), ["Café", "Té", "Té"]);

    // delete propagado: borra los productos en PG
    await categorias.delete({ icategoria: beb.icategoria });
    assertEquals((await productos.list()).length, 0);
  } finally {
    await lite.destroy();
    await pg.destroy();
  }
});

Deno.test("multi-db: un mismo Router sirve controllers de bases distintas", async () => {
  const { lite, pg, productos, categorias, lineas, pedidos } = setup();
  try {
    const router = createRouter([categorias, productos, lineas, pedidos], { basePath: "/api" });
    await router.seed();
    const post = (path: string, body: unknown) =>
      router.fetch(new Request(`http://t/api/${path}`, { method: "POST", body: JSON.stringify(body) }));
    const cat = await (await post("categoria", { nombre: "Comidas", productos: [{ nombre: "Arepa", precio: 1 }] })).json();
    const prod = cat.productos[0];
    const ped = await (await post("pedido", { cliente: "Caro", lineas: [{ ilinea: 1, iproducto: prod.iproducto, cantidad: 3 }] }))
      .json();
    const got = await (await router.fetch(new Request(`http://t/api/pedido/${ped.ipedido}`))).json();
    assertEquals(got.lineas[0].producto.categoria.nombre, "Comidas");
  } finally {
    await lite.destroy();
    await pg.destroy();
  }
});

Deno.test("multi-db: un controller sirve a otra base por ctx.exec (inquilinos) también en escrituras en lote", async () => {
  const plantilla = sqliteDatabase();
  const inquilino = sqliteDatabase();
  const categorias = new ServerController(CategoriaEntity, { db: plantilla, table: "categorias_inq" });
  try {
    await categorias.seed({ exec: inquilino.kysely });
    await categorias.postList([categorias.pojo({ nombre: "A" }), categorias.pojo({ nombre: "B" })], { exec: inquilino.kysely });
    await categorias.post(categorias.pojo({ nombre: "C" }), { exec: inquilino.kysely });
    const enInquilino = await sql<{ n: number }>`select count(*) as n from categorias_inq`.execute(inquilino.kysely);
    assertEquals(Number(enInquilino.rows[0]?.n), 3);
    const enPlantilla = await sql<{ n: number }>`select count(*) as n from sqlite_master where name = 'categorias_inq'`.execute(plantilla.kysely);
    assertEquals(Number(enPlantilla.rows[0]?.n), 0);
    await inquilino.transaction(async (tx) => {
      await categorias.postList([categorias.pojo({ nombre: "D" })], tx);
    });
    const total = await sql<{ n: number }>`select count(*) as n from categorias_inq`.execute(inquilino.kysely);
    assertEquals(Number(total.rows[0]?.n), 4);
  } finally {
    await plantilla.destroy();
    await inquilino.destroy();
  }
});
