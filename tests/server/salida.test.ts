/**
 * La SALIDA validada: el Zod derivado de las columnas y las relaciones contrasta la fila que armó el SQL.
 *
 * QUÉ se comprueba (no el CÓMO):
 * - Una fila con un dato que no cumple el Zod se detecta con el nombre de su campo.
 * - En modo `aviso` (producción) se registra el campo y la fila, sin su contenido, y la respuesta sigue.
 * - Una consulta con relaciones hace UNA lectura SQL (no una por fila).
 * - Los tipos salen correctos desde SQL: booleanos, números, fechas ISO y las listas vacías como `[]`.
 * - Un campo que no está en el schema es un fallo (el Zod de la salida es estricto).
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { DatabaseSync } from "node:sqlite";
import { sql } from "kysely";
import type { SqliteDatabase } from "kysely";
import { autoincrement, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { SalidaInvalidaError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { zodSalida } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Database } from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { defineEntity, defineSchema, pojoOf } from "@Jeff-Aporta/DER/index.ts";

// ------------------------------------------------------------------ dominio de prueba

const CategoriaSchema = defineSchema({
  columns: {
    idcategoria: { type: "int", pk, autoincrement },
    nombre: { type: "string" },
    precio: { type: "float" },
  },
});
const EtiquetaSchema = defineSchema({
  columns: {
    idetiqueta: { type: "int", pk, autoincrement },
    idproducto: { type: "int" },
    texto: { type: "string" },
  },
});
const ProductoSchema = defineSchema({
  columns: {
    idproducto: { type: "int", pk, autoincrement },
    nombre: { type: "string" },
    precio: { type: "float" },
    idcategoria: { type: "int" },
    activo: { type: "bool" },
    creado: { type: "datetime" },
  },
  relations: {
    categoria: { kind: "one", target: "salida.categoria", on: { idcategoria: "idcategoria" } },
    etiquetas: { kind: "many", target: "salida.etiqueta", on: { idproducto: "idproducto" } },
  },
});
class Categoria extends pojoOf(CategoriaSchema) {}
class Etiqueta extends pojoOf(EtiquetaSchema) {}
class Producto extends pojoOf(ProductoSchema) {
  declare categoria: Categoria | null;
  declare etiquetas: Etiqueta[];
}
const CategoriaEntity = defineEntity({ pojo: Categoria, name: "salida.categoria", singular: "categoria", plural: "categorias" });
const EtiquetaEntity = defineEntity({ pojo: Etiqueta, name: "salida.etiqueta", singular: "etiqueta", plural: "etiquetas" });
const ProductoEntity = defineEntity({ pojo: Producto, name: "salida.producto", singular: "producto", plural: "productos" });

/** SQLite en memoria que cuenta las sentencias que se preparan (una lectura SQL = un `prepare`). */
function sqliteContado(): { db: Database; sentencias: string[] } {
  const interno = new DatabaseSync(":memory:");
  const sentencias: string[] = [];
  const fuente: SqliteDatabase = {
    close: () => interno.close(),
    prepare(consulta: string) {
      sentencias.push(consulta);
      const st = interno.prepare(consulta);
      const args = (p: ReadonlyArray<unknown>) => p as never[];
      return {
        reader: st.columns().length > 0,
        all: (p) => st.all(...args(p)),
        run: (p) => {
          const r = st.run(...args(p));
          return { changes: r.changes, lastInsertRowid: r.lastInsertRowid };
        },
        iterate: (p) => st.iterate(...args(p)) as IterableIterator<unknown>,
      };
    },
  };
  return { db: sqliteDatabase(fuente), sentencias };
}

/** La escena: un producto con precio, una categoría y dos etiquetas. */
async function escena(validarSalida?: "estricto" | "aviso" | "off") {
  const { db, sentencias } = sqliteContado();
  const categorias = new ServerController(CategoriaEntity, { db, table: "categorias" });
  const etiquetas = new ServerController(EtiquetaEntity, { db, table: "etiquetas" });
  const avisos: { campo: string; ruta: string; fila: string; entidad: string }[] = [];
  const productos = new ServerController(ProductoEntity, {
    db,
    table: "productos",
    ...(validarSalida ? { validarSalida } : {}),
    onSalidaInvalida: (a) => avisos.push({ campo: a.campo, ruta: a.ruta, fila: a.fila, entidad: a.entidad }),
  });
  await db.seed();
  const categoria = await categorias.post({ nombre: "Bebidas" });
  const producto = await productos.post({ nombre: "Café", precio: 12.5, activo: true, creado: new Date("2026-01-02T03:04:05Z"), idcategoria: categoria.idcategoria });
  await etiquetas.post({ idproducto: producto.idproducto, texto: "fuerte" });
  await etiquetas.post({ idproducto: producto.idproducto, texto: "caliente" });
  const sinNada = await productos.post({ nombre: "Té", precio: 3, activo: false });
  return { db, categorias, productos, producto, sinNada, categoria, sentencias, avisos };
}

/** La pk del producto (obligatoria en las pruebas). */
function num(v: number | null | undefined): number {
  if (v === null || v === undefined) throw new Error("falta la pk del producto");
  return v;
}

/** Un valor que NO puede ser el precio: lo escribe el SQL, no DER (así el dato llega roto al controller). */
async function precioRoto(db: Database, idproducto: number): Promise<void> {
  await sql`update productos set precio = 'mucho' where idproducto = ${idproducto}`.execute(db.kysely);
}

// ------------------------------------------------------------------ pruebas

Deno.test("salida: una fila que no cumple el Zod se detecta con el nombre de su campo", async () => {
  const { db, productos, producto } = await escena("estricto");
  await precioRoto(db, num(producto.idproducto));
  const err = await assertRejects(() => productos.query({}), SalidaInvalidaError);
  assert(err.message.includes("precio"), `el error debe nombrar el campo: ${err.message}`);
});

Deno.test("salida: el Zod de la salida es estricto (un campo que no está en el schema es un fallo)", () => {
  const r = zodSalida(ProductoSchema).safeParse({ idproducto: 1, nombre: "Café", inventado: 1 });
  assertEquals(r.success, false);
  const claves = r.success ? [] : r.error.issues.flatMap((i) => ("keys" in i ? i.keys : []));
  assertEquals(claves, ["inventado"]);
});

Deno.test("salida: una relación 1:n que llega como objeto es un fallo", () => {
  const r = zodSalida(ProductoSchema).safeParse({ idproducto: 1, etiquetas: { texto: "fuerte" } });
  assertEquals(r.success, false);
});

Deno.test("salida: una entidad SIN relaciones también valida su salida", async () => {
  const { db, categorias, categoria } = await escena("estricto");
  await sql`update categorias set precio = 'mucho' where idcategoria = ${categoria.idcategoria}`.execute(db.kysely);
  const err = await assertRejects(() => categorias.query({}), SalidaInvalidaError);
  assert(err.message.includes("precio"), `el error debe nombrar el campo: ${err.message}`);
});

Deno.test("salida: los tipos salen correctos desde SQL (booleano, número, fecha ISO y lista vacía)", async () => {
  const { productos } = await escena("estricto");
  const filas = await productos.query({ include: { etiquetas: true, categoria: true } });
  const con = filas.find((f) => f.nombre === "Café");
  const sin = filas.find((f) => f.nombre === "Té");
  assert(con, "debe haber un producto");
  assert(sin, "debe haber un producto");
  const datos = con.toJSON() as Record<string, unknown>;
  assertEquals(datos["activo"], true);
  assertEquals(datos["precio"], 12.5);
  assertEquals(typeof datos["creado"], "string");
  assert(String(datos["creado"]).endsWith("Z"), `la fecha debe ser ISO: ${String(datos["creado"])}`);
  assertEquals((datos["categoria"] as Record<string, unknown>)["nombre"], "Bebidas");
  assertEquals((datos["etiquetas"] as unknown[]).length, 2);
  const vacio = sin.toJSON() as Record<string, unknown>;
  assertEquals(vacio["activo"], false);
  assertEquals(vacio["etiquetas"], []);
  assertEquals(vacio["categoria"], null);
});

Deno.test("salida: una consulta con relaciones hace UNA lectura SQL (no una por fila)", async () => {
  const { productos, sentencias } = await escena("estricto");
  const antes = sentencias.length;
  await productos.query({ include: { etiquetas: true, categoria: true } });
  assertEquals(sentencias.length - antes, 1);
});

Deno.test("salida: en modo aviso se registra el campo y la fila, sin su contenido, y la respuesta sigue", async () => {
  const { db, productos, producto, avisos } = await escena("aviso");
  await precioRoto(db, num(producto.idproducto));
  const original = console.error;
  const registrado: string[] = [];
  console.error = (...args: unknown[]) => registrado.push(args.map((a) => String(a)).join(" "));
  try {
    const filas = await productos.query({});
    assertEquals(filas.length, 2);
  } finally {
    console.error = original;
  }
  assertEquals(avisos.length, 1);
  assertEquals(avisos[0]?.campo, "precio");
  assertEquals(avisos[0]?.fila, `idproducto=${num(producto.idproducto)}`);
  assertEquals(registrado.length, 1);
  assert(!registrado[0]?.includes("Café"), `el registro no debe llevar el contenido de la fila: ${registrado[0]}`);
});

Deno.test("salida: el modo off no valida", async () => {
  const { db, productos, producto } = await escena("off");
  await precioRoto(db, num(producto.idproducto));
  const filas = await productos.query({});
  assertEquals(filas.length, 2);
});
